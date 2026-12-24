// Extração e consolidação de Despesas / Reembolsos / Comprovantes via IA (Anthropic).
// 2-tier routing: Haiku (rápido) para texto e Sonnet para PDFs/prints ou retry.
import type { AnexoBinario } from './imap.ts';

const MODELO_IA_RAPIDO = 'claude-haiku-5-5';
const MODELO_IA_COMPLEXO = 'claude-sonnet-5-5';

export interface DespesaExtraida {
  titulo: string;
  categoria: string;
  direcao: 'a_receber' | 'a_pagar';
  empresa_nome: string;
  tomador_razao: string;
  contato_nome: string;
  contato_email: string;
  contato_telefone: string;
  competencia: string;
  numero_documento: string;
  valor: number;
  valor_recebido: number;
  data_lancamento: string;
  data_vencimento: string;
  data_programada: string;
  data_recebimento: string;
  status: 'lancado' | 'programado' | 'recebido' | 'contestada' | 'cancelado';
  forma_pagamento: string;
  observacoes: string;
  email_message_id?: string;
  email_origem?: string;
}

const CATEGORIAS_VALIDAS = [
  'Reembolso',
  'Armazenamento',
  'Frete / Correios',
  'KM / Deslocamento',
  'Exame / ASO',
  'Uniforme / EPI',
  'Administrativo',
  'Outros',
];

const STATUS_VALIDOS = ['lancado', 'programado', 'recebido', 'contestada', 'cancelado'] as const;
const RANK_STATUS: Record<string, number> = {
  lancado: 1,
  contestada: 2,
  programado: 3,
  recebido: 4,
  cancelado: 5,
};

const REGEX_RETRY_SONNET_DESPESA = /(reembolso|\bnd\s*\d|nota\s+de\s+d[eé]bito|recibo|boleto|fatura|comprovante|pagamento|programad|armazenamento|frete|correio|\bpix\b|\bted\b)/i;

const PROMPT_SISTEMA_DESPESAS = `Você é o analista financeiro da Tarhget Log Consultoria e Serviços LTDA (Fortaleza/CE).
Analise a conversa de e-mail (e eventuais anexos PDF/imagem/planilha) e extraia TODOS os lançamentos financeiros relevantes:
reembolsos, notas de débito (ND), recibos, NFS-e / NF-e, armazenamento, fretes/Correios/Manda Bem, KM/deslocamento, exames ASO cobrados, boletos, faturas, programações de pagamento e comprovantes de pagamento (PIX/TED/depósito).

REGRAS IMPORTANTES:
1. Retorne SOMENTE um JSON válido no formato:
{"despesas": [ { ... } ]}
Se a conversa NÃO tratar de valor/cobrança/despesa/reembolso/pagamento concreto (ex.: propaganda, convite, discussão sem documento/valor), retorne {"despesas": []}.

2. Campos de cada item em "despesas":
- "titulo": resumo objetivo (ex.: "Armazenamento MPDV Dezembro-26" ou "Reembolso Frete Correios Wella").
- "categoria": exatamente um destes valores: ${CATEGORIAS_VALIDAS.join(' | ')}.
- "direcao":
  * "a_receber" quando a Tarhget está cobrando ou pedindo reembolso a um cliente/agência (SPAR, Ever, Wella, Tirolez, Sanofi, Pop Trade, Kenvue, M. Dias, Hertz, Dux, GPS, etc.).
  * "a_pagar" quando a Tarhget deve pagar um fornecedor, clínica, Correios, Manda Bem, aluguel, cartão ou serviço.
- "empresa_nome": nome curto do cliente/projeto ou fornecedor (ex.: "WELLA", "TIROLEZ", "SANOFI", "CORREIOS").
- "tomador_razao": razão social se mencionada.
- "contato_nome": nome do contato financeiro/gestor no e-mail.
- "contato_email": e-mail do contato/cliente (se aparecer no remetente/destinatário/assinatura).
- "contato_telefone": telefone/WhatsApp se mencionado.
- "competencia": formato "MES-AA" se identificado (ex.: "DEZEMBRO-26", "NOVEMBRO-26").
- "numero_documento": apenas o número principal de ND, Recibo, NF ou Fatura (ex.: "0005395", "ND 5395" -> "0005395").
- "valor": número decimal (ex.: "R$ 1.234,56" -> 1234.56). Se houver valor apenas no comprovante, use esse valor.
- "valor_recebido": número decimal se já foi pago/recebido; senão 0.
- "data_lancamento": YYYY-MM-DD (data do envio/emissão).
- "data_vencimento": YYYY-MM-DD (vencimento informado).
- "data_programada": YYYY-MM-DD (se o cliente disser "programado para DD/MM", "previsto dia X", "agendado para").
- "data_recebimento": YYYY-MM-DD (se pago/comprovante anexado/confirmado PIX ou TED).
- "status":
  * "recebido" quando houver comprovante de pagamento, confirmação de PIX/TED/depósito ou "pago/liquidado".
  * "programado" quando houver data confirmada de pagamento futuro ("programado", "agendado", "previsão confirmada").
  * "contestada" quando o cliente pedir correção, recusar ou questionar o valor/documento.
  * "lancado" quando o recibo/ND/cobrança foi enviado ou recebido e ainda aguarda programação/pagamento.
- "forma_pagamento": "PIX" | "Boleto" | "TED / Transferência" | "Depósito" | "Cartão" | "Outro" (ou "").
- "observacoes": detalhes úteis curtos (ex.: banco, linha digitável parcial, motivo de conferência).

3. Converta datas DD/MM/AAAA para YYYY-MM-DD. Se faltar o ano, assuma o ano da data do e-mail.`;

function normalizarTextoLocal(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function soDigitos(s: string): string {
  return String(s || '').replace(/\D/g, '');
}

function normalizarNumero(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, v);
  const raw = String(v || '').trim().replace(/[R$\s]/g, '');
  if (!raw) return 0;
  if (raw.includes(',') && raw.includes('.')) {
    return Math.max(0, Number(raw.replace(/\./g, '').replace(',', '.')) || 0);
  }
  if (raw.includes(',')) {
    return Math.max(0, Number(raw.replace(',', '.')) || 0);
  }
  return Math.max(0, Number(raw) || 0);
}

function normalizarDataIso(v: unknown): string {
  const s = String(v || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

function sanitizarTextoJson(texto: string, maxLen = 20000): string {
  const s = String(texto || '').slice(0, maxLen).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += s[i] + s[i + 1];
        i += 1;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      continue;
    }
    out += s[i];
  }
  return out;
}

export async function extrairDespesasComIA(
  texto: string,
  apiKey: string,
  anexosBinarios: AnexoBinario[] = [],
  opcoes: { assunto?: string; complexo?: boolean } = {},
): Promise<DespesaExtraida[]> {
  const usarSonnet = Boolean(
    opcoes.complexo ||
    anexosBinarios.length > 0 ||
    texto.length > 9000,
  );
  const modeloInicial = usarSonnet ? MODELO_IA_COMPLEXO : MODELO_IA_RAPIDO;
  const workspaceId = Deno.env.get('ANTHROPIC_WORKSPACE_ID')?.trim() || '';

  const contentBlocks: Record<string, unknown>[] = [];
  for (const bin of anexosBinarios.slice(0, 2)) {
    if (bin.mediaType === 'application/pdf') {
      contentBlocks.push({
        type: 'document',
        source: {
          type: 'base64',
          media_type: 'application/pdf',
          data: bin.dataBase64,
        },
      });
    } else if (bin.mediaType === 'image/png' || bin.mediaType === 'image/jpeg') {
      contentBlocks.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: bin.mediaType,
          data: bin.dataBase64,
        },
      });
    }
  }
  contentBlocks.push({ type: 'text', text: sanitizarTextoJson(texto, 20000) });

  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': '2023-06-01',
  };
  if (workspaceId) headers['anthropic-workspace-id'] = workspaceId;

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: modeloInicial,
      max_tokens: 1800,
      system: PROMPT_SISTEMA_DESPESAS,
      messages: [{ role: 'user', content: contentBlocks }],
    }),
    signal: AbortSignal.timeout(45_000),
  });

  if (!r.ok) {
    const errTxt = (await r.text()).slice(0, 280);
    if (anexosBinarios.length > 0 && r.status === 400) {
      return await extrairDespesasComIA(texto, apiKey, [], { ...opcoes, complexo: true });
    }
    throw new Error(`Anthropic HTTP ${r.status}: ${errTxt}`);
  }

  const respJson = await r.json();
  const bruto = (Array.isArray(respJson?.content) ? respJson.content : [])
    .filter((b: { type?: string }) => b?.type === 'text')
    .map((b: { text?: string }) => String(b.text || ''))
    .join('\n')
    .trim();

  const match = /\{[\s\S]*\}/.exec(bruto);
  if (!match) return [];

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(match[0]);
  } catch {
    return [];
  }

  const lista = Array.isArray(parsed?.despesas) ? parsed.despesas : [];
  if (
    modeloInicial === MODELO_IA_RAPIDO &&
    !opcoes.complexo &&
    lista.length === 0 &&
    REGEX_RETRY_SONNET_DESPESA.test(opcoes.assunto || '') &&
    texto.trim().length >= 100
  ) {
    return await extrairDespesasComIA(texto, apiKey, anexosBinarios, { ...opcoes, complexo: true });
  }

  return lista
    .filter((d: Record<string, unknown>) => String(d?.titulo || '').trim().length >= 3)
    .map((d: Record<string, unknown>) => {
      const catRaw = String(d.categoria || '').trim();
      const categoria = CATEGORIAS_VALIDAS.includes(catRaw) ? catRaw : 'Reembolso';
      const stRaw = String(d.status || '').trim().toLowerCase();
      const status = (STATUS_VALIDOS as readonly string[]).includes(stRaw)
        ? (stRaw as DespesaExtraida['status'])
        : 'lancado';
      const valor = normalizarNumero(d.valor);
      const valorRecebidoBruto = normalizarNumero(d.valor_recebido);
      return {
        titulo: String(d.titulo || '').trim().slice(0, 140),
        categoria,
        direcao: d.direcao === 'a_pagar' ? 'a_pagar' : 'a_receber',
        empresa_nome: String(d.empresa_nome || '').trim().slice(0, 100),
        tomador_razao: String(d.tomador_razao || '').trim().slice(0, 160),
        contato_nome: String(d.contato_nome || '').trim().slice(0, 100),
        contato_email: String(d.contato_email || '').trim().slice(0, 140),
        contato_telefone: String(d.contato_telefone || '').trim().slice(0, 40),
        competencia: String(d.competencia || '').trim().toUpperCase().slice(0, 30),
        numero_documento: String(d.numero_documento || '').trim().slice(0, 40),
        valor,
        valor_recebido: status === 'recebido' ? (valorRecebidoBruto > 0 ? valorRecebidoBruto : valor) : valorRecebidoBruto,
        data_lancamento: normalizarDataIso(d.data_lancamento),
        data_vencimento: normalizarDataIso(d.data_vencimento),
        data_programada: normalizarDataIso(d.data_programada),
        data_recebimento: normalizarDataIso(d.data_recebimento),
        status,
        forma_pagamento: String(d.forma_pagamento || '').trim().slice(0, 40),
        observacoes: String(d.observacoes || '').trim().slice(0, 400),
      };
    });
}

export function consolidarDespesas(lista: DespesaExtraida[]): DespesaExtraida[] {
  const mapa = new Map<string, DespesaExtraida>();

  for (const d of lista) {
    const docDig = soDigitos(d.numero_documento);
    const empNorm = normalizarTextoLocal(d.empresa_nome);
    const compNorm = normalizarTextoLocal(d.competencia);
    const chave = docDig.length >= 3
      ? `doc-${docDig}-${empNorm}`
      : `val-${empNorm}-${Math.round(d.valor * 100)}-${compNorm || normalizarTextoLocal(d.titulo).slice(0, 24)}`;

    const ex = mapa.get(chave);
    if (!ex) {
      mapa.set(chave, { ...d });
      continue;
    }

    const statusFinal = (RANK_STATUS[d.status] || 1) >= (RANK_STATUS[ex.status] || 1)
      ? d.status
      : ex.status;
    const obsPartes = [...new Set([ex.observacoes, d.observacoes].map((s) => s.trim()).filter(Boolean))];
    mapa.set(chave, {
      ...ex,
      titulo: ex.titulo.length >= d.titulo.length ? ex.titulo : d.titulo,
      tomador_razao: ex.tomador_razao || d.tomador_razao,
      contato_nome: ex.contato_nome || d.contato_nome,
      contato_email: ex.contato_email || d.contato_email,
      contato_telefone: ex.contato_telefone || d.contato_telefone,
      competencia: ex.competencia || d.competencia,
      numero_documento: ex.numero_documento || d.numero_documento,
      valor: Math.max(ex.valor, d.valor),
      valor_recebido: Math.max(ex.valor_recebido, d.valor_recebido),
      data_lancamento: ex.data_lancamento || d.data_lancamento,
      data_vencimento: ex.data_vencimento || d.data_vencimento,
      data_programada: d.data_programada || ex.data_programada,
      data_recebimento: d.data_recebimento || ex.data_recebimento,
      status: statusFinal,
      forma_pagamento: d.forma_pagamento || ex.forma_pagamento,
      observacoes: obsPartes.join(' | ').slice(0, 450),
      email_message_id: d.email_message_id || ex.email_message_id,
      email_origem: d.email_origem || ex.email_origem,
    });
  }

  return [...mapa.values()];
}
