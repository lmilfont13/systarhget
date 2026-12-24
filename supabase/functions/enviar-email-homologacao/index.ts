// Envia e-mails de cobrança/entrega de homologação diretamente via Hostinger SMTP
// e registra cada envio em public.homologacao_cobrancas para histórico e follow-up.
import { clienteServico, CORS, papelDe, resposta, usuarioDaRequisicao } from './comum.ts';
import { enviarEmailSmtp, parsearEmails } from './smtp.ts';

const TIPOS_VALIDOS = ['cobranca', 'entrega', 'lote_setor', 'diretoria', 'cobranca_despesa'] as const;
type TipoCobranca = (typeof TIPOS_VALIDOS)[number];

const REGEX_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resposta({ erro: 'Método não permitido.' }, 405);

  const user = await usuarioDaRequisicao(req);
  if (!user) return resposta({ erro: 'Entre na sua conta.' }, 401);
  if (papelDe(user) !== 'admin') return resposta({ erro: 'Sem permissão.' }, 403);

  const smtpHost = Deno.env.get('SMTP_HOST')?.trim() || 'smtp.hostinger.com';
  const smtpPort = Number(Deno.env.get('SMTP_PORT') || 465);
  const smtpUser = Deno.env.get('SMTP_USER')?.trim() || Deno.env.get('IMAP_USER')?.trim() || '';
  const smtpPass = Deno.env.get('SMTP_PASS')?.trim() || Deno.env.get('IMAP_PASS')?.trim() || '';

  if (!smtpUser || !smtpPass) {
    return resposta(
      { erro: 'Credenciais SMTP não configuradas no Supabase (IMAP_USER/IMAP_PASS).' },
      503,
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return resposta({ erro: 'Corpo da requisição inválido.' }, 400);
  }

  let para: string[];
  let cc: string[];
  try {
    para = parsearEmails(String(body.para || ''));
    cc = parsearEmails(String(body.cc || ''));
  } catch (e) {
    return resposta({ erro: e instanceof Error ? e.message : 'E-mail inválido.' }, 400);
  }

  if (para.length === 0) {
    return resposta({ erro: 'Informe ao menos um destinatário no campo "Para".' }, 400);
  }

  const assunto = String(body.assunto || '').replace(/[\r\n]+/g, ' ').trim();
  const corpo = String(body.corpo || '').trim();
  if (!assunto || !corpo) {
    return resposta({ erro: 'Assunto e mensagem são obrigatórios.' }, 400);
  }

  const tipoBruto = String(body.tipo || 'cobranca').trim();
  const tipo: TipoCobranca = (TIPOS_VALIDOS as readonly string[]).includes(tipoBruto)
    ? (tipoBruto as TipoCobranca)
    : 'cobranca';
  const setor = String(body.setor || '').trim() || null;

  const idsBrutos = Array.isArray(body.contratacao_ids)
    ? body.contratacao_ids.map(String).filter((id) => REGEX_UUID.test(id))
    : [];
  const idUnico = typeof body.contratacao_id === 'string' && REGEX_UUID.test(body.contratacao_id)
    ? body.contratacao_id
    : null;
  const idsFinais = idsBrutos.length > 0 ? [...new Set(idsBrutos)] : (idUnico ? [idUnico] : []);

  const anexoPdfBase64 = typeof body.anexo_pdf_base64 === 'string'
    ? body.anexo_pdf_base64.replace(/[^A-Za-z0-9+/=]/g, '')
    : '';
  const anexoNome = String(body.anexo_nome || 'resumo-diretoria-tarhget.pdf')
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .slice(0, 80) || 'resumo-diretoria-tarhget.pdf';
  if (anexoPdfBase64.length > 4_000_000) {
    return resposta({ erro: 'Anexo PDF excede o limite permitido (~3 MB).' }, 400);
  }
  const anexos = anexoPdfBase64.length > 100
    ? [{ filename: anexoNome.endsWith('.pdf') ? anexoNome : `${anexoNome}.pdf`, contentType: 'application/pdf', contentBase64: anexoPdfBase64 }]
    : undefined;

  try {
    const envio = await enviarEmailSmtp({
      host: smtpHost,
      port: smtpPort,
      user: smtpUser,
      pass: smtpPass,
      para,
      cc,
      assunto,
      corpo,
      ...(anexos ? { anexos } : {}),
    });

    const enviadoPor = user.email || smtpUser;
    const linhasLog = idsFinais.length > 0
      ? idsFinais.map((contratacao_id) => ({
          contratacao_id,
          setor,
          tipo,
          para: para.join(', '),
          cc: cc.length > 0 ? cc.join(', ') : null,
          assunto,
          corpo,
          enviado_por: enviadoPor,
        }))
      : [{
          contratacao_id: null,
          setor,
          tipo,
          para: para.join(', '),
          cc: cc.length > 0 ? cc.join(', ') : null,
          assunto,
          corpo,
          enviado_por: enviadoPor,
        }];

    const { data: cobrancas, error: errDb } = await clienteServico()
      .from('homologacao_cobrancas')
      .insert(linhasLog)
      .select();

    if (errDb) {
      console.error('enviar-email-homologacao log db:', errDb);
    }

    return resposta({
      ok: true,
      message_id: envio.messageId,
      enviados: envio.destinatarios.length,
      cobrancas: cobrancas || [],
    });
  } catch (e) {
    console.error('enviar-email-homologacao smtp:', e);
    return resposta(
      {
        erro: `Falha ao enviar e-mail via SMTP (${smtpHost}): ${
          e instanceof Error ? e.message : 'erro desconhecido'
        }`,
      },
      502,
    );
  }
});
