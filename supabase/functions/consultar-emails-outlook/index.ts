// Consulta e-mails via IMAP (Hostinger / Outlook Windows)
// ou analisa texto de e-mail colado, extraindo candidatos, datas de homologação
// e documentos entregues usando IA (Anthropic).
import { CORS, papelDe, resposta, usuarioDaRequisicao } from './comum.ts';
import { buscarEmailsImap } from './imap.ts';

const MODELO_IA = 'claude-sonnet-5-5';
const CODIGOS_DOCS = [
  'rg',
  'cpf',
  'titulo_eleitor',
  'comprovante_residencia',
  'pis',
  'ctps',
  'certidao',
  'reservista',
  'aso',
  'foto_3x4',
  'dados_bancarios',
  'escolaridade',
];

const PROMPT_SISTEMA = `Você lê e-mails de RH, operações e agências sobre contratação de candidatos/promotores, admissão, homologação, desligamento/PD (Pedido de Demissão/Desligamento) e envio de documentos.
Extraia cada candidato/colaborador citado no e-mail. Responda SOMENTE com JSON válido no formato:
{"candidatos":[{"candidato_nome":"","cpf":"","telefone":"","empresa_nome":"","cargo":"PROMOTOR","tipo_contratacao":"CLT","data_admissao":"","data_limite_docs":"","data_homologacao":"","documentos_entregues":[],"observacoes":""}]}

Regras:
- Datas sempre no formato YYYY-MM-DD (ou "" se não informada). Se o assunto tiver data tipo "14-12-26 PD ...", considere como data de homologação/PD se aplicável.
- "tipo_contratacao": use um de "CLT", "Temporário", "Intermitente" ou "Autônomo" (padrão "CLT").
- "documentos_entregues": inclua APENAS códigos desta lista que o e-mail ou lista de anexos comprove que foram enviados/entregues: ${CODIGOS_DOCS.join(', ')}.
- Em "observacoes", resuma em 1 frase se é Contratação/Admissão ou Homologação/PD e o projeto (ex: "PD / Homologação - Projeto M. Dias Branco (Blitz)").
- Se não houver nenhum candidato/colaborador no texto, devolva {"candidatos":[]}.`;

function limparHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function extrairComIA(texto: string, apiKey: string) {
  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODELO_IA,
      max_tokens: 1800,
      system: PROMPT_SISTEMA,
      messages: [{ role: 'user', content: texto.slice(0, 12000) }],
    }),
  });

  if (!resp.ok) {
    const errTxt = await resp.text();
    throw new Error(`Anthropic ${resp.status}: ${errTxt.slice(0, 200)}`);
  }

  const data = await resp.json();
  const bruto = String(data?.content?.[0]?.text || '').trim();
  const match = /\{[\s\S]*\}/.exec(bruto);
  if (!match) return [];
  const parsed = JSON.parse(match[0]);
  const lista = Array.isArray(parsed?.candidatos) ? parsed.candidatos : [];
  return lista
    .filter((c: Record<string, unknown>) => String(c?.candidato_nome || '').trim().length >= 2)
    .map((c: Record<string, unknown>) => ({
      candidato_nome: String(c.candidato_nome || '').trim(),
      cpf: String(c.cpf || '').trim(),
      telefone: String(c.telefone || '').trim(),
      empresa_nome: String(c.empresa_nome || '').trim(),
      cargo: String(c.cargo || 'PROMOTOR').trim() || 'PROMOTOR',
      tipo_contratacao: ['CLT', 'Temporário', 'Intermitente', 'Autônomo'].includes(String(c.tipo_contratacao))
        ? String(c.tipo_contratacao)
        : 'CLT',
      data_admissao: /^\d{4}-\d{2}-\d{2}$/.test(String(c.data_admissao || '')) ? String(c.data_admissao) : '',
      data_limite_docs: /^\d{4}-\d{2}-\d{2}$/.test(String(c.data_limite_docs || '')) ? String(c.data_limite_docs) : '',
      data_homologacao: /^\d{4}-\d{2}-\d{2}$/.test(String(c.data_homologacao || '')) ? String(c.data_homologacao) : '',
      documentos_entregues: Array.isArray(c.documentos_entregues)
        ? c.documentos_entregues.filter((d) => CODIGOS_DOCS.includes(String(d)))
        : [],
      observacoes: String(c.observacoes || '').trim(),
    }));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resposta({ erro: 'Método não permitido.' }, 405);

  const user = await usuarioDaRequisicao(req);
  if (!user) return resposta({ erro: 'Entre na sua conta.' }, 401);
  if (papelDe(user) !== 'admin') return resposta({ erro: 'Sem permissão.' }, 403);

  const anthropicKey = Deno.env.get('ANTHROPIC_API_KEY')?.trim();
  if (!anthropicKey) {
    return resposta({ erro: 'ANTHROPIC_API_KEY não configurada no Supabase.' }, 503);
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return resposta({ erro: 'Dados inválidos.' }, 400);
  }

  const modo = String(body.modo || 'outlook');

  if (modo === 'analisar_texto') {
    const texto = String(body.texto || '').trim();
    if (texto.length < 10) {
      return resposta({ erro: 'Cole o conteúdo do e-mail com pelo menos 10 caracteres.' }, 400);
    }
    try {
      const candidatos = await extrairComIA(texto, anthropicKey);
      return resposta({ candidatos, total_emails: 1 });
    } catch (e) {
      console.error('consultar-emails-outlook analisar_texto:', e);
      return resposta({ erro: 'Não consegui extrair os dados do texto agora.' }, 502);
    }
  }

  // Modo IMAP (Hostinger / Outlook Windows)
  const imapHost = Deno.env.get('IMAP_HOST')?.trim() || 'imap.hostinger.com';
  const imapPort = Number(Deno.env.get('IMAP_PORT') || 993);
  const imapUser = String(body.caixa_email || '').trim() || Deno.env.get('IMAP_USER')?.trim() || '';
  const imapPass = Deno.env.get('IMAP_PASS')?.trim() || '';

  if (!imapUser || !imapPass) {
    return resposta(
      {
        erro: 'Credenciais IMAP não configuradas no Supabase (IMAP_USER e IMAP_PASS).',
        config_pendente: true,
      },
      503,
    );
  }

  try {
    const dias = Math.min(60, Math.max(1, Number(body.dias) || 15));
    const dataInicial = String(body.data_inicial || '').trim();
    const dataFinal = String(body.data_final || '').trim();
    const mensagens = await buscarEmailsImap({
      host: imapHost,
      port: imapPort,
      user: imapUser,
      pass: imapPass,
      dataInicial,
      dataFinal,
      dias,
      limite: 25,
    });

    const palavrasChave = /(contrata|admiss|homolog|document|promotor|aso|ctps|candidato|\bpd\b|projeto|deslig|rescis|demiss|exame|ficha|blitz)/i;
    const relevantes = mensagens.filter((m) => palavrasChave.test(m.subject) || palavrasChave.test(m.body));

    const encontrados: Record<string, unknown>[] = [];
    for (const m of relevantes.slice(0, 12)) {
      const textoMsg = [
        `Assunto: ${m.subject}`,
        `De: ${m.from}`,
        `Data: ${m.date}`,
        `Corpo: ${limparHtml(m.body)}`,
      ].join('\n');

      const extraidos = await extrairComIA(textoMsg, anthropicKey);
      for (const c of extraidos) {
        encontrados.push({
          ...c,
          email_message_id: `imap-${m.id}`,
          email_origem: `${m.subject} (${m.from})`,
        });
      }
    }

    return resposta({
      candidatos: encontrados,
      total_emails: relevantes.length,
    });
  } catch (e) {
    console.error('consultar-emails-outlook imap:', e);
    return resposta({ erro: `Não consegui ler os e-mails via IMAP (${imapHost}): ${e instanceof Error ? e.message : 'erro desconhecido'}` }, 502);
  }
});
