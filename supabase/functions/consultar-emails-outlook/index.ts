// Consulta e-mails no Microsoft 365 / Outlook (via Microsoft Graph API)
// ou analisa texto de e-mail colado, extraindo candidatos, datas de homologação
// e documentos entregues usando IA (Anthropic).
import { CORS, papelDe, resposta, usuarioDaRequisicao } from './comum.ts';

const MODELO_IA = 'claude-sonnet-4-5';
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

const PROMPT_SISTEMA = `Você lê e-mails de RH, operações e agências sobre contratação de candidatos/promotores, admissão, homologação e envio de documentos.
Extraia cada candidato citado no e-mail. Responda SOMENTE com JSON válido no formato:
{"candidatos":[{"candidato_nome":"","cpf":"","telefone":"","empresa_nome":"","cargo":"PROMOTOR","tipo_contratacao":"CLT","data_admissao":"","data_limite_docs":"","data_homologacao":"","documentos_entregues":[],"observacoes":""}]}

Regras:
- Datas sempre no formato YYYY-MM-DD (ou "" se não informada).
- "tipo_contratacao": use um de "CLT", "Temporário", "Intermitente" ou "Autônomo" (padrão "CLT").
- "documentos_entregues": inclua APENAS códigos desta lista que o e-mail ou lista de anexos comprove que foram enviados/entregues: ${CODIGOS_DOCS.join(', ')}.
- Se não houver nenhum candidato no texto, devolva {"candidatos":[]}.`;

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

async function obterTokenGraph(tenantId: string, clientId: string, clientSecret: string): Promise<string> {
  const form = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials',
  });
  const resp = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  const json = await resp.json();
  if (!resp.ok || !json?.access_token) {
    throw new Error(json?.error_description || 'Falha na autenticação Microsoft 365.');
  }
  return String(json.access_token);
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

  // Modo Microsoft 365 / Outlook via Microsoft Graph API
  const tenantId = Deno.env.get('OUTLOOK_TENANT_ID')?.trim();
  const clientId = Deno.env.get('OUTLOOK_CLIENT_ID')?.trim();
  const clientSecret = Deno.env.get('OUTLOOK_CLIENT_SECRET')?.trim();
  const caixaBody = String(body.caixa_email || '').trim();
  const userEmail = caixaBody || Deno.env.get('OUTLOOK_USER_EMAIL')?.trim();

  if (!tenantId || !clientId || !clientSecret || !userEmail) {
    return resposta(
      {
        erro: 'Credenciais do Microsoft 365 / Outlook não configuradas (OUTLOOK_TENANT_ID, OUTLOOK_CLIENT_ID, OUTLOOK_CLIENT_SECRET, OUTLOOK_USER_EMAIL).',
        config_pendente: true,
      },
      503,
    );
  }

  try {
    const token = await obterTokenGraph(tenantId, clientId, clientSecret);
    const dias = Math.min(60, Math.max(1, Number(body.dias) || 15));
    const desde = new Date(Date.now() - dias * 86400_000).toISOString();

    const url =
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(userEmail)}/messages` +
      `?$top=20&$select=id,subject,receivedDateTime,from,body,hasAttachments` +
      `&$expand=attachments($select=name)` +
      `&$filter=receivedDateTime ge ${desde}` +
      `&$orderby=receivedDateTime desc`;

    const msgResp = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const msgJson = await msgResp.json();
    if (!msgResp.ok) {
      return resposta({ erro: msgJson?.error?.message || 'Erro ao ler caixa do Outlook.' }, 502);
    }

    const mensagens = Array.isArray(msgJson?.value) ? msgJson.value : [];
    const palavrasChave = /(contrata|admiss|homolog|document|promotor|aso|ctps|candidato)/i;
    const relevantes = mensagens.filter((m: Record<string, unknown>) => {
      const subj = String(m.subject || '');
      const corpo = limparHtml(String((m.body as Record<string, unknown>)?.content || ''));
      return palavrasChave.test(subj) || palavrasChave.test(corpo);
    });

    const encontrados: Record<string, unknown>[] = [];
    for (const m of relevantes.slice(0, 8)) {
      const remetente = String(((m.from as Record<string, unknown>)?.emailAddress as Record<string, unknown>)?.address || '');
      const assunto = String(m.subject || '');
      const anexos = Array.isArray(m.attachments)
        ? m.attachments.map((a: Record<string, unknown>) => String(a.name || '')).filter(Boolean)
        : [];
      const textoMsg = [
        `Assunto: ${assunto}`,
        `De: ${remetente}`,
        `Data: ${String(m.receivedDateTime || '')}`,
        anexos.length > 0 ? `Anexos: ${anexos.join(', ')}` : '',
        `Corpo: ${limparHtml(String((m.body as Record<string, unknown>)?.content || ''))}`,
      ]
        .filter(Boolean)
        .join('\n');

      const extraidos = await extrairComIA(textoMsg, anthropicKey);
      for (const c of extraidos) {
        encontrados.push({
          ...c,
          email_message_id: String(m.id || ''),
          email_origem: `${assunto} (${remetente})`,
        });
      }
    }

    return resposta({
      candidatos: encontrados,
      total_emails: relevantes.length,
    });
  } catch (e) {
    console.error('consultar-emails-outlook graph:', e);
    return resposta({ erro: 'Não consegui consultar os e-mails do Outlook agora.' }, 502);
  }
});
