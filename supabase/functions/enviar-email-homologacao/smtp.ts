// Cliente SMTP mínimo sobre Deno.connectTls (Hostinger smtp.hostinger.com:465).
// Sem dependências externas, compatível com Supabase Edge Runtime.

const REGEX_EMAIL_VALIDO = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function base64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function quebrarBase64(b64: string): string {
  return b64.match(/.{1,76}/g)?.join('\r\n') || '';
}

function sanitizarLinhaHeader(valor: string): string {
  return String(valor || '').replace(/[\r\n]+/g, ' ').trim();
}

export function parsearEmails(raw: string | undefined | null): string[] {
  const texto = String(raw || '');
  if (/[\r\n]/.test(texto)) {
    throw new Error('Endereço de e-mail inválido (quebra de linha não permitida).');
  }
  const vistos = new Set<string>();
  for (const parte of texto.split(/[,;]+/)) {
    const limpo = parte.trim();
    if (!limpo) continue;
    const matchAngulo = /<([^<>]+)>/.exec(limpo);
    const addr = (matchAngulo ? matchAngulo[1] : limpo).trim();
    if (!REGEX_EMAIL_VALIDO.test(addr)) {
      throw new Error(`Endereço de e-mail inválido: ${addr}`);
    }
    vistos.add(addr.toLowerCase());
  }
  return [...vistos];
}

function codificarSubjectRfc2047(assunto: string): string {
  const limpo = sanitizarLinhaHeader(assunto);
  if (/^[\x20-\x7E]*$/.test(limpo) && limpo.length <= 70) return limpo;
  return `=?UTF-8?B?${base64Utf8(limpo)}?=`;
}

class SessaoSmtp {
  private conn: Deno.TlsConn;
  private encoder = new TextEncoder();
  private decoder = new TextDecoder('utf-8', { fatal: false });
  private buffer = '';

  constructor(conn: Deno.TlsConn) {
    this.conn = conn;
  }

  async lerResposta(): Promise<{ codigo: number; texto: string }> {
    const linhas: string[] = [];
    while (true) {
      while (!this.buffer.includes('\n')) {
        const buf = new Uint8Array(4096);
        const n = await this.conn.read(buf);
        if (n === null) {
          throw new Error('Conexão SMTP encerrada inesperadamente.');
        }
        this.buffer += this.decoder.decode(buf.subarray(0, n), { stream: true });
      }
      const idx = this.buffer.indexOf('\n');
      const linha = this.buffer.slice(0, idx).replace(/\r$/, '');
      this.buffer = this.buffer.slice(idx + 1);
      linhas.push(linha);
      if (/^\d{3} /.test(linha) || /^\d{3}$/.test(linha)) {
        const codigo = Number(linha.slice(0, 3));
        return { codigo, texto: linhas.join('\n') };
      }
    }
  }

  async enviarLinha(linha: string, codigosEsperados: number[]): Promise<{ codigo: number; texto: string }> {
    await this.conn.write(this.encoder.encode(`${linha}\r\n`));
    const resp = await this.lerResposta();
    if (!codigosEsperados.includes(resp.codigo)) {
      throw new Error(`SMTP erro ${resp.codigo}: ${resp.texto.slice(0, 240)}`);
    }
    return resp;
  }

  async escreverBruto(conteudo: string): Promise<void> {
    const bytes = this.encoder.encode(conteudo);
    let offset = 0;
    while (offset < bytes.length) {
      const escritos = await this.conn.write(bytes.subarray(offset));
      offset += escritos;
    }
  }
}

export interface AnexoSmtp {
  filename: string;
  contentType: string;
  contentBase64: string;
}

export interface ParamsEnvioSmtp {
  host: string;
  port: number;
  user: string;
  pass: string;
  para: string[];
  cc?: string[];
  assunto: string;
  corpo: string;
  replyTo?: string;
  anexos?: AnexoSmtp[];
}

export async function enviarEmailSmtp(params: ParamsEnvioSmtp): Promise<{ messageId: string; destinatarios: string[] }> {
  const { host, port, user, pass, para, cc = [], assunto, corpo, replyTo, anexos = [] } = params;
  if (!para.length) throw new Error('Informe ao menos um destinatário.');

  const fromAddr = parsearEmails(user)[0];
  if (!fromAddr) throw new Error('Remetente SMTP inválido.');

  const dominio = fromAddr.split('@')[1] || 'tarhgetfortaleza.com.br';
  const destinatarios = [...new Set([...para, ...cc])];
  const messageId = `<${crypto.randomUUID()}@${dominio}>`;
  const dataRfc = new Date().toUTCString().replace('GMT', '+0000');

  const corpoNormalizado = String(corpo || '').replace(/\r?\n/g, '\r\n');
  const corpoBase64 = quebrarBase64(base64Utf8(corpoNormalizado));

  const anexosValidos = anexos.filter((a) => a && a.filename && a.contentBase64);
  let headers: string[];
  let bodyMime: string;

  if (anexosValidos.length > 0) {
    const boundary = `----=_Part_${crypto.randomUUID().replace(/-/g, '')}`;
    headers = [
      `From: ${codificarSubjectRfc2047('Tarhget Homologação')} <${fromAddr}>`,
      `To: ${para.join(', ')}`,
      ...(cc.length > 0 ? [`Cc: ${cc.join(', ')}`] : []),
      ...(replyTo ? [`Reply-To: ${parsearEmails(replyTo).join(', ')}`] : []),
      `Date: ${dataRfc}`,
      `Message-ID: ${messageId}`,
      `Subject: ${codificarSubjectRfc2047(assunto)}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
    ];

    const partes: string[] = [
      [
        `--${boundary}`,
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: base64',
        '',
        corpoBase64,
      ].join('\r\n'),
    ];

    for (const anexo of anexosValidos) {
      const nomeLimpo = sanitizarLinhaHeader(anexo.filename).replace(/"/g, '');
      const b64Limpo = anexo.contentBase64.replace(/[^A-Za-z0-9+/=]/g, '');
      partes.push(
        [
          `--${boundary}`,
          `Content-Type: ${anexo.contentType || 'application/octet-stream'}; name="${nomeLimpo}"`,
          `Content-Disposition: attachment; filename="${nomeLimpo}"`,
          'Content-Transfer-Encoding: base64',
          '',
          quebrarBase64(b64Limpo),
        ].join('\r\n'),
      );
    }
    partes.push(`--${boundary}--`);
    bodyMime = partes.join('\r\n');
  } else {
    headers = [
      `From: ${codificarSubjectRfc2047('Tarhget Homologação')} <${fromAddr}>`,
      `To: ${para.join(', ')}`,
      ...(cc.length > 0 ? [`Cc: ${cc.join(', ')}`] : []),
      ...(replyTo ? [`Reply-To: ${parsearEmails(replyTo).join(', ')}`] : []),
      `Date: ${dataRfc}`,
      `Message-ID: ${messageId}`,
      `Subject: ${codificarSubjectRfc2047(assunto)}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
    ];
    bodyMime = corpoBase64;
  }

  const payload = `${headers.join('\r\n')}\r\n\r\n${bodyMime}\r\n.\r\n`;

  const conn = await Deno.connectTls({ hostname: host, port });
  const smtp = new SessaoSmtp(conn);

  try {
    const greeting = await smtp.lerResposta();
    if (greeting.codigo !== 220) {
      throw new Error(`SMTP saudação inválida (${greeting.codigo}): ${greeting.texto.slice(0, 180)}`);
    }

    await smtp.enviarLinha(`EHLO ${dominio}`, [250]);
    await smtp.enviarLinha('AUTH LOGIN', [334]);
    await smtp.enviarLinha(base64Utf8(user), [334]);
    await smtp.enviarLinha(base64Utf8(pass), [235]);
    await smtp.enviarLinha(`MAIL FROM:<${fromAddr}>`, [250]);

    for (const rcpt of destinatarios) {
      await smtp.enviarLinha(`RCPT TO:<${rcpt}>`, [250, 251]);
    }

    await smtp.enviarLinha('DATA', [354]);
    await smtp.escreverBruto(payload);
    const dataResp = await smtp.lerResposta();
    if (dataResp.codigo !== 250) {
      throw new Error(`SMTP envio rejeitado (${dataResp.codigo}): ${dataResp.texto.slice(0, 240)}`);
    }

    try {
      await smtp.enviarLinha('QUIT', [221]);
    } catch {
      // ignora erro no QUIT após confirmação 250
    }

    return { messageId, destinatarios };
  } finally {
    try {
      conn.close();
    } catch {
      // ignora
    }
  }
}
