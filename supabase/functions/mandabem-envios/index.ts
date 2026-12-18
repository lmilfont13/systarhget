// Busca envios/etiquetas gerados na plataforma Manda Bem (mandabem.com.br/ws/envios)
// para conferência com o cadastro de promotores e faturamento por empresa.
// As credenciais ficam nos Secrets do Supabase (nunca no navegador).
import { CORS, papelDe, resposta, usuarioDaRequisicao } from './comum.ts';

const ENDPOINT_ENVIOS = 'https://mandabem.com.br/ws/envios';
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;

function paraNumero(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v ?? '').trim();
  if (!s) return 0;
  // Aceita "24,50", "1.234,50" ou "24.50"
  const normalizado = s.includes(',')
    ? s.replace(/\./g, '').replace(',', '.')
    : s;
  const n = Number(normalizado.replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function texto(v: unknown, max = 200): string {
  return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function extrairLista(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  if (!payload || typeof payload !== 'object') return [];
  const p = payload as Record<string, unknown>;
  const res = (p.resultado && typeof p.resultado === 'object' ? p.resultado : p) as Record<string, unknown>;

  for (const chave of ['envios', 'etiquetas', 'dados', 'itens', 'postagens', 'lista']) {
    if (Array.isArray(res[chave])) return res[chave] as Record<string, unknown>[];
    if (Array.isArray(p[chave])) return p[chave] as Record<string, unknown>[];
  }
  return [];
}

function normalizarEnvio(item: Record<string, unknown>, indice: number) {
  const destinatarioObj =
    item.destinatario && typeof item.destinatario === 'object'
      ? (item.destinatario as Record<string, unknown>)
      : null;

  const nomeDestinatario = destinatarioObj
    ? texto(destinatarioObj.nome ?? destinatarioObj.destinatario)
    : texto(item.destinatario ?? item.nome_destinatario ?? item.nome);

  const cpf = texto(
    item.cpf ??
      item.cpf_cnpj ??
      item.documento ??
      destinatarioObj?.cpf ??
      destinatarioObj?.cpf_cnpj ??
      '',
    20,
  );

  const rastreio = texto(
    item.rastreio ??
      item.codigo_rastreio ??
      item.rastreamento ??
      item.etiqueta ??
      item.objeto ??
      '',
    60,
  );

  const valor = paraNumero(
    item.valor ??
      item.valor_frete ??
      item.valor_envio ??
      item.preco ??
      item.total ??
      0,
  );

  return {
    id: texto(item.id ?? item.envio_id ?? item.ref_id ?? `mb-${indice + 1}`, 80),
    ref_id: texto(item.ref_id ?? item.referencia ?? '', 80),
    rastreio,
    servico: texto(item.forma_envio ?? item.servico ?? item.modalidade ?? '', 60),
    status: texto(item.status ?? item.situacao ?? '', 80),
    data: texto(item.date_geracao ?? item.data_postagem ?? item.data ?? item.criado_em ?? item.created_at ?? '', 40).slice(0, 10),
    destinatario: nomeDestinatario,
    cpf,
    cep: texto(item.cep ?? destinatarioObj?.cep ?? '', 12),
    cidade: texto(item.cidade ?? destinatarioObj?.cidade ?? '', 80),
    estado: texto(item.estado ?? item.uf ?? destinatarioObj?.estado ?? destinatarioObj?.uf ?? '', 10),
    valor,
    raw: item,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resposta({ erro: 'Método não permitido.' }, 405);

  const user = await usuarioDaRequisicao(req);
  if (!user) return resposta({ erro: 'Entre na sua conta.' }, 401);
  if (papelDe(user) !== 'admin') return resposta({ erro: 'Sem permissão.' }, 403);

  const plataformaId = Deno.env.get('MANDABEM_PLATAFORMA_ID')?.trim();
  const plataformaChave = Deno.env.get('MANDABEM_PLATAFORMA_CHAVE')?.trim();
  if (!plataformaId || !plataformaChave) {
    return resposta(
      {
        erro: 'Credenciais da Manda Bem não configuradas no servidor (MANDABEM_PLATAFORMA_ID e MANDABEM_PLATAFORMA_CHAVE).',
        config_pendente: true,
      },
      503,
    );
  }

  let startDate = '';
  let endDate = '';
  try {
    const corpo = await req.json();
    startDate = String(corpo.start_date || '').trim();
    endDate = String(corpo.end_date || '').trim();
  } catch {
    return resposta({ erro: 'Dados inválidos.' }, 400);
  }

  if (!DATA_RE.test(startDate) || !DATA_RE.test(endDate)) {
    return resposta({ erro: 'Informe start_date e end_date no formato YYYY-MM-DD.' }, 400);
  }
  if (startDate > endDate) {
    return resposta({ erro: 'A data inicial não pode ser maior que a data final.' }, 400);
  }

  try {
    const form = new URLSearchParams({
      plataforma_id: plataformaId,
      plataforma_chave: plataformaChave,
      start_date: startDate,
      end_date: endDate,
    });

    const resp = await fetch(ENDPOINT_ENVIOS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });

    const bruto = await resp.text();
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(bruto);
    } catch {
      console.error('mandabem-envios resposta não-JSON:', resp.status, bruto.slice(0, 300));
      return resposta({ erro: 'A Manda Bem retornou uma resposta inesperada.' }, 502);
    }

    const resObj = (json?.resultado && typeof json.resultado === 'object'
      ? json.resultado
      : json) as Record<string, unknown>;
    const sucessoFlag = resObj?.sucesso;
    if (sucessoFlag === false || sucessoFlag === 'false') {
      const msg = texto(resObj.mensagem ?? resObj.erro ?? 'Falha ao consultar envios na Manda Bem.');
      return resposta({ erro: msg }, 502);
    }

    const listaBruta = extrairLista(json);
    const envios = listaBruta.map(normalizarEnvio);

    return resposta({
      envios,
      total: envios.length,
      periodo: { start_date: startDate, end_date: endDate },
    });
  } catch (e) {
    console.error('mandabem-envios erro:', e);
    return resposta({ erro: 'Não consegui conectar com a Manda Bem agora.' }, 502);
  }
});
