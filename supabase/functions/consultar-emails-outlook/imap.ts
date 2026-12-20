// Cliente IMAP mínimo (somente leitura via EXAMINE) sobre Deno.connectTls.
// Sem dependências externas, compatível com Supabase Edge Runtime.
// Lê INBOX e Sent, filtra ruído financeiro/marketing pelo assunto, decodifica MIME
// (quoted-printable/base64 + RFC 2047) e extrai nomes de anexos via BODYSTRUCTURE.

const MESES_IMAP = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface MensagemImap {
  id: string;
  pasta: 'INBOX' | 'SENT';
  subject: string;
  from: string;
  to: string;
  date: string;
  attachments: string[];
  body: string;
}

const REGEX_ASSUNTO_RELEVANTE =
  /(homolog|deslig|rescis|demiss|kit\s+rescis|kits\s+rescis|documentos?\s+rescis|\bpd\b|\bapt\b|\btc\b|\bdsjc\b|\bdm\b|trct|aviso\s+pr[eé]vio|folha\s+de\s+ponto|espelho\s+de\s+saldo|novos?\s+admitid|admiss|contrata|candidat|promotor|\baso\b)/i;

const REGEX_ASSUNTO_RUIDO =
  /(\bnd\s*\d|\bnd5|nota\s+de\s+d[eé]bito|reserva\s+de\s+sala|armazenamento|taxa\s+de\s+comiss|undelivered|n[aã]o\s+[eé]\s+poss[ií]vel\s+entregar|atacad[aã]o|instagram|riachuelo|portal\s+gps360|open\s+house\s+coworking|fastrh|fechamento\s+correio|verbas\s+iniciais|cota[cç][aã]o|fatura\s+cart[aã]o|nova\s+candidatura:\s*banco\s+de\s+talentos|reforma\s+tribut)/i;

const REGEX_IMAGEM_ASSINATURA =
  /^(image\d*\.(png|jpe?g|gif|bmp)|image\.png|outlook-[a-z0-9]+\.(png|jpe?g|gif)|assinatura.*\.(png|jpe?g|gif))$/i;

const REGEX_REACAO_AUTOMATICA = /^\[(like|heart|thumbsup|clap|smile)\]\s+.*reacted to your message/i;

function escaparImap(str: string): string {
  return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function decodificarBytes(bytes: Uint8Array, charset = 'utf-8'): string {
  const norm = charset.toLowerCase().trim().replace(/['"]/g, '');
  try {
    return new TextDecoder(norm).decode(bytes);
  } catch {
    try {
      return new TextDecoder('iso-8859-1').decode(bytes);
    } catch {
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
  }
}

function decodificarQuotedPrintableBytes(texto: string): Uint8Array {
  const limpo = texto.replace(/=\r?\n/g, '');
  const out: number[] = [];
  for (let i = 0; i < limpo.length; i += 1) {
    if (limpo[i] === '=' && i + 2 < limpo.length && /^[0-9A-Fa-f]{2}$/.test(limpo.slice(i + 1, i + 3))) {
      out.push(parseInt(limpo.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      out.push(limpo.charCodeAt(i) & 0xff);
    }
  }
  return new Uint8Array(out);
}

function decodificarBase64Bytes(texto: string): Uint8Array {
  const limpo = texto.replace(/[^A-Za-z0-9+/=]/g, '');
  const bin = atob(limpo);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function decodificarHeaderMime(texto: string): string {
  // Unfold RFC 5322 continuation lines and remove whitespace strictly between adjacent encoded words
  const unfolded = texto.replace(/\r?\n[ \t]+/g, ' ').replace(/(\?=)[ \t]+(=\?)/g, '$1$2');
  return unfolded
    .replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_, charset, enc, dados) => {
      try {
        if (enc.toUpperCase() === 'B') {
          return decodificarBytes(decodificarBase64Bytes(dados), charset);
        }
        const qp = dados.replace(/_/g, ' ');
        return decodificarBytes(decodificarQuotedPrintableBytes(qp), charset);
      } catch {
        return dados;
      }
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function extrairAnexosDeBodyStructure(raw: string): string[] {
  const encontrados = new Set<string>();
  const re = /\(\s*"(?:FILENAME|NAME)"\s+"((?:\\.|[^"\\])+)"/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const bruto = m[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    const nome = decodificarHeaderMime(bruto).replace(/[\r\n]+/g, ' ').trim();
    if (!nome || nome.length < 3) continue;
    if (REGEX_IMAGEM_ASSINATURA.test(nome)) continue;
    encontrados.add(nome);
  }
  // Fallback caso o servidor use literal ou filename*= no corpo bruto
  const reDisp = /filename\*?=(?:UTF-8''|")?([^";\r\n]+)"?/gi;
  while ((m = reDisp.exec(raw)) !== null) {
    let nome = m[1].trim();
    try {
      if (/%[0-9A-Fa-f]{2}/.test(nome)) nome = decodeURIComponent(nome);
    } catch {
      // ignora
    }
    nome = decodificarHeaderMime(nome).replace(/[\r\n]+/g, ' ').trim();
    if (!nome || nome.length < 3) continue;
    if (REGEX_IMAGEM_ASSINATURA.test(nome)) continue;
    if (/\.(pdf|docx?|xlsx?|csv|jpe?g|png|mp4|zip)$/i.test(nome)) {
      encontrados.add(nome);
    }
  }
  return [...encontrados];
}

function limparHtmlBasico(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodificarParte(headers: string, body: string): string {
  const cteMatch = /Content-Transfer-Encoding:\s*([^\r\n;]+)/i.exec(headers);
  const charsetMatch = /charset=["']?([^"';\r\n\s]+)["']?/i.exec(headers);
  const cte = (cteMatch?.[1] || '').trim().toLowerCase();
  const charset = (charsetMatch?.[1] || 'utf-8').trim();

  try {
    if (cte === 'quoted-printable') {
      return decodificarBytes(decodificarQuotedPrintableBytes(body), charset);
    }
    if (cte === 'base64') {
      const compacto = body.replace(/\s+/g, '');
      // Evita tentar decodificar lixo muito curto ou cortado de forma inválida
      if (compacto.length >= 4) {
        const ajustado = compacto.slice(0, Math.floor(compacto.length / 4) * 4);
        return decodificarBytes(decodificarBase64Bytes(ajustado), charset);
      }
    }
  } catch {
    // fallback para texto bruto
  }
  return body;
}

export function decodificarTextoMime(raw: string): string {
  // Remove envelope IMAP inicial/final caso presente
  const bodySectionStart = raw.indexOf('BODY[TEXT]');
  const corpoBase = bodySectionStart >= 0 ? raw.slice(raw.indexOf('\r\n', bodySectionStart) + 2) : raw;

  // Tenta extrair partes MIME por boundary
  const boundaryRe = /^--([^\r\n]{4,120})\r?\n/gm;
  const limites: { idx: number; nome: string }[] = [];
  let bm: RegExpExecArray | null;
  while ((bm = boundaryRe.exec(corpoBase)) !== null) {
    const b = bm[1].trim();
    if (b.endsWith('--')) continue;
    limites.push({ idx: bm.index + bm[0].length, nome: b });
  }

  const textosPlanos: string[] = [];
  const textosHtml: string[] = [];

  if (limites.length > 0) {
    for (let i = 0; i < limites.length; i += 1) {
      const inicio = limites[i].idx;
      const proxBoundary = corpoBase.indexOf(`--${limites[i].nome}`, inicio);
      const fim = proxBoundary >= 0 ? proxBoundary : corpoBase.length;
      const trecho = corpoBase.slice(inicio, fim);
      const sepMatch = /\r?\n\r?\n/.exec(trecho);
      if (!sepMatch) continue;
      const partHeaders = trecho.slice(0, sepMatch.index);
      const partBody = trecho.slice(sepMatch.index + sepMatch[0].length);
      if (/Content-Disposition:\s*attachment/i.test(partHeaders)) continue;

      if (/Content-Type:\s*text\/plain/i.test(partHeaders)) {
        const dec = decodificarParte(partHeaders, partBody).trim();
        if (dec) textosPlanos.push(dec);
      } else if (/Content-Type:\s*text\/html/i.test(partHeaders)) {
        const dec = limparHtmlBasico(decodificarParte(partHeaders, partBody));
        if (dec) textosHtml.push(dec);
      }
    }
  }

  if (textosPlanos.length > 0) {
    return textosPlanos.join('\n\n').slice(0, 12000);
  }
  if (textosHtml.length > 0) {
    return textosHtml.join('\n\n').slice(0, 12000);
  }

  // Fallback para e-mail não-multipart ou quoted-printable solto
  const fallback = /=[0-9A-F]{2}/i.test(corpoBase)
    ? decodificarBytes(decodificarQuotedPrintableBytes(corpoBase), 'utf-8')
    : corpoBase;
  return limparHtmlBasico(fallback).slice(0, 12000);
}

class LeitorImap {
  private conn: Deno.TlsConn;
  private decoder = new TextDecoder('utf-8', { fatal: false });
  private encoder = new TextEncoder();
  private buffer = '';
  private tagNum = 0;

  constructor(conn: Deno.TlsConn) {
    this.conn = conn;
  }

  private async lerChunk(): Promise<boolean> {
    const buf = new Uint8Array(8192);
    const n = await this.conn.read(buf);
    if (n === null) return false;
    this.buffer += this.decoder.decode(buf.subarray(0, n), { stream: true });
    return true;
  }

  async lerGreeting() {
    while (!this.buffer.includes('\r\n')) {
      if (!(await this.lerChunk())) break;
    }
    const idx = this.buffer.indexOf('\r\n');
    const line = idx >= 0 ? this.buffer.slice(0, idx) : this.buffer;
    this.buffer = idx >= 0 ? this.buffer.slice(idx + 2) : '';
    return line;
  }

  async comando(cmd: string): Promise<string> {
    this.tagNum += 1;
    const tag = `A${String(this.tagNum).padStart(4, '0')}`;
    await this.conn.write(this.encoder.encode(`${tag} ${cmd}\r\n`));

    const okRe = new RegExp(`(?:^|\\r?\\n)${tag} (OK|NO|BAD)`);
    let tentativas = 0;
    while (!okRe.test(this.buffer) && tentativas < 600) {
      tentativas += 1;
      if (!(await this.lerChunk())) break;
    }

    const match = okRe.exec(this.buffer);
    if (!match) {
      const tudo = this.buffer;
      this.buffer = '';
      return tudo;
    }
    const statusPos = match.index + (match[0].startsWith('\r\n') ? 2 : match[0].startsWith('\n') ? 1 : 0);
    const fimLinha = this.buffer.indexOf('\r\n', statusPos);
    const corte = fimLinha >= 0 ? fimLinha + 2 : this.buffer.length;
    const resposta = this.buffer.slice(0, corte);
    this.buffer = this.buffer.slice(corte);

    if (match[1] !== 'OK') {
      throw new Error(`IMAP ${cmd.split(' ')[0]} falhou: ${resposta.slice(statusPos, corte).trim()}`);
    }
    return resposta;
  }
}

function paraDataImap(date: Date): string {
  return `${String(date.getDate()).padStart(2, '0')}-${MESES_IMAP[date.getMonth()]}-${date.getFullYear()}`;
}

function extrairHeader(bloco: string, nome: string): string {
  const re = new RegExp(`^${nome}:\\s*([\\s\\S]*?)(?=\\r?\\n[^ \\t]|$)`, 'im');
  const m = re.exec(bloco);
  return m ? decodificarHeaderMime(m[1]) : '';
}

function parsearCabecalhosBatch(raw: string): { seq: string; uid: string; subject: string; from: string; to: string; date: string }[] {
  const itens: { seq: string; uid: string; subject: string; from: string; to: string; date: string }[] = [];
  const blocos = raw.split(/(?=^\*\s+\d+\s+FETCH\s+)/im);
  for (const bloco of blocos) {
    const head = /^\*\s+(\d+)\s+FETCH\s+\(([\s\S]*)/i.exec(bloco);
    if (!head) continue;
    const seq = head[1];
    const uidMatch = /UID\s+(\d+)/i.exec(bloco);
    const headerStart = bloco.indexOf('\r\n');
    const headerBody = headerStart >= 0 ? bloco.slice(headerStart + 2) : bloco;
    itens.push({
      seq,
      uid: uidMatch ? uidMatch[1] : seq,
      subject: extrairHeader(headerBody, 'Subject'),
      from: extrairHeader(headerBody, 'From'),
      to: extrairHeader(headerBody, 'To'),
      date: extrairHeader(headerBody, 'Date'),
    });
  }
  return itens;
}

const REGEX_DEVOLUCAO = /(undelivered|n[aã]o\s+[eé]\s+poss[ií]vel\s+entregar)/i;

function normalizarParaBusca(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function assuntoEhRelevante(subject: string, termosAssunto: string[]): boolean {
  if (!subject) return false;
  if (termosAssunto.length > 0) {
    if (REGEX_DEVOLUCAO.test(subject)) return false;
    const norm = normalizarParaBusca(subject);
    return termosAssunto.every((t) => norm.includes(t));
  }
  if (REGEX_ASSUNTO_RUIDO.test(subject)) return false;
  return REGEX_ASSUNTO_RELEVANTE.test(subject);
}

function timestampDeData(dateStr: string): number {
  const t = Date.parse(dateStr);
  return Number.isNaN(t) ? 0 : t;
}

async function varrerPastaCabecalhos(
  imap: LeitorImap,
  nomePastaImap: string,
  pasta: 'INBOX' | 'SENT',
  criterioBusca: string,
  limiteCabecalhos: number,
  termosAssunto: string[] = [],
): Promise<{ total: number; relevantes: { pastaImap: string; pasta: 'INBOX' | 'SENT'; seq: string; uid: string; subject: string; from: string; to: string; date: string }[] }> {
  await imap.comando(`EXAMINE ${escaparImap(nomePastaImap)}`);
  const searchResp = await imap.comando(`SEARCH ${criterioBusca}`);
  const linhaSearch = searchResp.split(/\r?\n/).find((l) => l.startsWith('* SEARCH'));
  const ids = linhaSearch
    ? linhaSearch
        .replace('* SEARCH', '')
        .trim()
        .split(/\s+/)
        .filter((x) => /^\d+$/.test(x))
    : [];

  const recentes = ids.slice(-limiteCabecalhos);
  const relevantes: { pastaImap: string; pasta: 'INBOX' | 'SENT'; seq: string; uid: string; subject: string; from: string; to: string; date: string }[] = [];

  for (let i = 0; i < recentes.length; i += 50) {
    const lote = recentes.slice(i, i + 50);
    if (lote.length === 0) continue;
    try {
      const raw = await imap.comando(
        `FETCH ${lote.join(',')} (UID BODY.PEEK[HEADER.FIELDS (SUBJECT FROM TO DATE)])`,
      );
      const parsed = parsearCabecalhosBatch(raw);
      for (const h of parsed) {
        if (assuntoEhRelevante(h.subject, termosAssunto)) {
          relevantes.push({ ...h, pastaImap: nomePastaImap, pasta });
        }
      }
    } catch {
      // ignora falha pontual no lote
    }
  }

  return { total: ids.length, relevantes };
}

export async function buscarEmailsImap({
  host,
  port,
  user,
  pass,
  dataInicial,
  dataFinal,
  assunto,
  dias = 15,
  limite = 80,
  onProgress,
}: {
  host: string;
  port: number;
  user: string;
  pass: string;
  dataInicial?: string;
  dataFinal?: string;
  assunto?: string;
  dias?: number;
  limite?: number;
  onProgress?: (info: { etapa: string; totalPeriodo?: number; relevantes?: number; baixados?: number; totalLote?: number }) => void;
}): Promise<MensagemImap[]> {
  onProgress?.({ etapa: 'conectando' });
  const conn = await Deno.connectTls({ hostname: host, port });
  const imap = new LeitorImap(conn);

  try {
    await imap.lerGreeting();
    await imap.comando(`LOGIN ${escaparImap(user)} ${escaparImap(pass)}`);
    onProgress?.({ etapa: 'buscando_periodo' });

    let criterioBusca = '';
    if (dataInicial && /^\d{4}-\d{2}-\d{2}$/.test(dataInicial)) {
      const [y1, m1, d1] = dataInicial.split('-').map(Number);
      const ini = new Date(y1, m1 - 1, d1);
      criterioBusca = `SINCE ${paraDataImap(ini)}`;
      if (dataFinal && /^\d{4}-\d{2}-\d{2}$/.test(dataFinal)) {
        const [y2, m2, d2] = dataFinal.split('-').map(Number);
        // BEFORE em IMAP é exclusivo, então somamos +1 dia
        const fim = new Date(y2, m2 - 1, d2 + 1);
        criterioBusca += ` BEFORE ${paraDataImap(fim)}`;
      }
    } else {
      const desde = new Date(Date.now() - dias * 86400_000);
      criterioBusca = `SINCE ${paraDataImap(desde)}`;
    }

    const termosAssunto = normalizarParaBusca(assunto || '')
      .split(/\s+/)
      .filter(Boolean);
    const limiteCabInbox = termosAssunto.length > 0 ? 400 : 180;
    const limiteCabSent = termosAssunto.length > 0 ? 200 : 100;

    const inboxRes = await varrerPastaCabecalhos(
      imap,
      'INBOX',
      'INBOX',
      criterioBusca,
      limiteCabInbox,
      termosAssunto,
    );

    let sentRes: { total: number; relevantes: typeof inboxRes.relevantes } = { total: 0, relevantes: [] };
    try {
      sentRes = await varrerPastaCabecalhos(
        imap,
        'INBOX.Sent',
        'SENT',
        criterioBusca,
        limiteCabSent,
        termosAssunto,
      );
    } catch {
      try {
        sentRes = await varrerPastaCabecalhos(
          imap,
          'Sent',
          'SENT',
          criterioBusca,
          limiteCabSent,
          termosAssunto,
        );
      } catch {
        // pasta Sent opcional
      }
    }

    const totalPeriodo = inboxRes.total + sentRes.total;
    // Reserva espaço dedicado para INBOX.Sent (fechamentos enviados pela Tarhget) + INBOX
    const limiteSent = Math.min(30, Math.floor(limite * 0.4));
    const limiteInbox = Math.max(0, limite - limiteSent);
    const sentSelecionados = [...sentRes.relevantes]
      .sort((a, b) => timestampDeData(b.date) - timestampDeData(a.date))
      .slice(0, limiteSent);
    const inboxSelecionados = [...inboxRes.relevantes]
      .sort((a, b) => timestampDeData(b.date) - timestampDeData(a.date))
      .slice(0, limiteInbox);
    const candidatosCabecalho = [...sentSelecionados, ...inboxSelecionados]
      .sort((a, b) => timestampDeData(b.date) - timestampDeData(a.date));

    onProgress?.({
      etapa: 'baixando',
      totalPeriodo,
      relevantes: inboxRes.relevantes.length + sentRes.relevantes.length,
      baixados: 0,
      totalLote: candidatosCabecalho.length,
    });

    const mensagens: MensagemImap[] = [];
    const porPasta = new Map<string, typeof candidatosCabecalho>();
    for (const item of candidatosCabecalho) {
      const arr = porPasta.get(item.pastaImap) || [];
      arr.push(item);
      porPasta.set(item.pastaImap, arr);
    }

    let idx = 0;
    for (const [pastaImap, itens] of porPasta.entries()) {
      await imap.comando(`EXAMINE ${escaparImap(pastaImap)}`);
      for (const h of itens) {
        idx += 1;
        try {
          const raw = await imap.comando(
            `FETCH ${h.seq} (UID BODYSTRUCTURE BODY.PEEK[TEXT]<0.16000>)`,
          );
          const attachments = extrairAnexosDeBodyStructure(raw);
          const body = decodificarTextoMime(raw);
          if (attachments.length === 0 && REGEX_REACAO_AUTOMATICA.test(body.trim())) {
            continue;
          }

          mensagens.push({
            id: `${h.pasta.toLowerCase()}-${h.uid}`,
            pasta: h.pasta,
            subject: h.subject,
            from: h.from,
            to: h.to,
            date: h.date,
            attachments,
            body,
          });
        } catch {
          // ignora falha pontual em uma mensagem
        }
        if (idx % 3 === 0 || idx === candidatosCabecalho.length) {
          onProgress?.({
            etapa: 'baixando',
            totalPeriodo,
            relevantes: inboxRes.relevantes.length + sentRes.relevantes.length,
            baixados: idx,
            totalLote: candidatosCabecalho.length,
          });
        }
      }
    }

    try {
      await imap.comando('LOGOUT');
    } catch {
      // ignora erro no logout
    }
    return mensagens;
  } finally {
    try {
      conn.close();
    } catch {
      // ignora
    }
  }
}
