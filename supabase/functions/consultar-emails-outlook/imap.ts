// Cliente IMAP mínimo (somente leitura via EXAMINE) sobre Deno.connectTls.
// Sem dependências externas, compatível com Supabase Edge Runtime.
// Lê INBOX e Sent, filtra ruído financeiro/marketing pelo assunto, decodifica MIME
// (quoted-printable/base64 + RFC 2047), extrai texto de anexos (.docx, .xlsx, .csv, .txt)
// e coleta PDFs/imagens relevantes (prints de tabela) para análise multimodal.

const MESES_IMAP = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface AnexoBinario {
  filename: string;
  mediaType: 'application/pdf' | 'image/png' | 'image/jpeg';
  dataBase64: string;
}

export interface MensagemImap {
  id: string;
  pasta: 'INBOX' | 'SENT';
  subject: string;
  from: string;
  to: string;
  date: string;
  attachments: string[];
  body: string;
  anexosBinarios?: AnexoBinario[];
}

const REGEX_ASSUNTO_RELEVANTE =
  /(homolog|deslig|rescis|demiss|blitz|equipe|encerramento|t[eé]rmino|dispensa|kit\s+rescis|kits\s+rescis|documentos?\s+rescis|\bpd\b|\bapt\b|\btc\b|\bdsjc\b|\bdjc\b|\bdm\b|\bapi\b|trct|aviso\s+pr[eé]vio|folha\s+de\s+ponto|espelho\s+de\s+saldo|novos?\s+admitid|admiss|contrata|candidat|promotor|repositor|demonstrador|agend|\baso\b|exame|cl[ií]nica|encaminhamento|peri[oó]dico|admissional|demissional|retorno\s+ao\s+trabalho|mudan[cç]a\s+de\s+fun[cç][aã]o|medicina\s+do\s+trabalho|\bsst\b|experi[eê]ncia|log[ií]stica\s+reversa|devolu[cç][aã]o)/i;

const REGEX_ASSUNTO_LOTE = /(blitz|equipe|deslig|rescis|kit|admiss|exame|aso|lista|rela[cç])/i;

const REGEX_ASSUNTO_RUIDO =
  /(\bnd\s*\d|\bnd5|nota\s+de\s+d[eé]bito|reserva\s+de\s+sala|armazenamento|taxa\s+de\s+comiss|undelivered|n[aã]o\s+[eé]\s+poss[ií]vel\s+entregar|atacad[aã]o|instagram|riachuelo|portal\s+gps360|open\s+house\s+coworking|fastrh|fechamento\s+correio|verbas\s+iniciais|cota[cç][aã]o|fatura\s+cart[aã]o|nova\s+candidatura:\s*banco\s+de\s+talentos|reforma\s+tribut)/i;

const REGEX_IMAGEM_ASSINATURA =
  /^(image\d*\.(png|jpe?g|gif|bmp)|image\.png|outlook-[a-z0-9]+\.(png|jpe?g|gif)|assinatura.*\.(png|jpe?g|gif))$/i;

const REGEX_NOME_ASSINATURA = /^assinatura/i;

const REGEX_REACAO_AUTOMATICA = /^\[(like|heart|thumbsup|clap|smile)\]\s+.*reacted to your message/i;

const REGEX_DOCX_RELEVANTE =
  /(agend|homolog|dsjc|termo|tcdet|\bpd\b|aviso|deslig|blitz|equipe|rescis|demiss|lista|rela[cç]|exame|aso|admiss|contrata)/i;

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
    if (/\.(pdf|docx?|xlsx?|csv|txt|jpe?g|png|mp4|zip)$/i.test(nome)) {
      encontrados.add(nome);
    }
  }
  return [...encontrados];
}

function limparHtmlBasico(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/t[dh]>/gi, ' | ')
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
    .replace(/ *\n */g, '\n')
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

function decodificarTextoPorEncoding(raw: string, encoding: string, charset: string): string {
  const enc = (encoding || '').toUpperCase().trim();
  try {
    if (enc === 'QUOTED-PRINTABLE') {
      return decodificarBytes(decodificarQuotedPrintableBytes(raw), charset || 'utf-8');
    }
    if (enc === 'BASE64') {
      const compacto = raw.replace(/\s+/g, '');
      if (compacto.length >= 4) {
        const ajustado = compacto.slice(0, Math.floor(compacto.length / 4) * 4);
        return decodificarBytes(decodificarBase64Bytes(ajustado), charset || 'utf-8');
      }
    }
  } catch {
    // fallback
  }
  return raw;
}

export function decodificarTextoMime(raw: string): string {
  const bodySectionStart = raw.indexOf('BODY[TEXT]');
  const corpoBase = bodySectionStart >= 0 ? raw.slice(raw.indexOf('\r\n', bodySectionStart) + 2) : raw;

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
    return textosPlanos.join('\n\n').slice(0, 24000);
  }
  if (textosHtml.length > 0) {
    return textosHtml.join('\n\n').slice(0, 24000);
  }

  const fallback = /=[0-9A-F]{2}/i.test(corpoBase)
    ? decodificarBytes(decodificarQuotedPrintableBytes(corpoBase), 'utf-8')
    : corpoBase;
  return limparHtmlBasico(fallback).slice(0, 24000);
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
    const buf = new Uint8Array(32768);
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
    while (!okRe.test(this.buffer) && tentativas < 2000) {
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

function extrairHeader(blocoUnfolded: string, nome: string): string {
  const re = new RegExp(`^${nome}:[ \\t]*(.*)$`, 'im');
  const m = re.exec(blocoUnfolded);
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
    const unfolded = headerBody.replace(/\r?\n[ \t]+/g, ' ');
    itens.push({
      seq,
      uid: uidMatch ? uidMatch[1] : seq,
      subject: extrairHeader(unfolded, 'Subject'),
      from: extrairHeader(unfolded, 'From'),
      to: extrairHeader(unfolded, 'To'),
      date: extrairHeader(unfolded, 'Date'),
    });
  }
  return itens;
}

type SexpNode = string | SexpNode[];

interface ParteTexto {
  partNum: string;
  subtype: string;
  encoding: string;
  charset: string;
}

interface ParteArquivo {
  partNum: string;
  filename: string;
  encoding: string;
  charset: string;
  size: number;
  mediaType: string;
}

interface PartesMapeadas {
  textParts: ParteTexto[];
  docxParts: ParteArquivo[];
  xlsxParts: ParteArquivo[];
  csvParts: ParteArquivo[];
  binaryParts: ParteArquivo[];
}

function parsearSexp(src: string, start = 0): [SexpNode, number] {
  let i = start;
  while (i < src.length && /\s/.test(src[i])) i += 1;
  if (i >= src.length) return ['', i];
  if (src[i] === '(') {
    const arr: SexpNode[] = [];
    i += 1;
    while (i < src.length) {
      while (i < src.length && /\s/.test(src[i])) i += 1;
      if (src[i] === ')') return [arr, i + 1];
      const [node, next] = parsearSexp(src, i);
      arr.push(node);
      i = next;
    }
    return [arr, i];
  }
  if (src[i] === '"') {
    let s = '';
    i += 1;
    while (i < src.length && src[i] !== '"') {
      if (src[i] === '\\' && i + 1 < src.length) {
        s += src[i + 1];
        i += 2;
      } else {
        s += src[i];
        i += 1;
      }
    }
    return [s, i + 1];
  }
  if (src[i] === '{') {
    const endBrace = src.indexOf('}', i);
    if (endBrace > i) {
      const len = Number(src.slice(i + 1, endBrace));
      const litStart = src.indexOf('\r\n', endBrace);
      if (litStart >= 0 && Number.isFinite(len)) {
        const s = src.slice(litStart + 2, litStart + 2 + len);
        return [s, litStart + 2 + len];
      }
    }
  }
  let tok = '';
  while (i < src.length && !/[\s()]/.test(src[i])) {
    tok += src[i];
    i += 1;
  }
  return [tok, i];
}

function buscarParamSexp(node: SexpNode | undefined, chave: string): string {
  if (!Array.isArray(node)) return '';
  for (let i = 0; i + 1 < node.length; i += 2) {
    if (typeof node[i] === 'string' && node[i].toUpperCase() === chave && typeof node[i + 1] === 'string') {
      return node[i + 1];
    }
  }
  return '';
}

function coletarPartes(node: SexpNode, partNum: string, out: PartesMapeadas) {
  if (!Array.isArray(node) || node.length === 0) return;
  if (Array.isArray(node[0])) {
    let idx = 0;
    for (const child of node) {
      if (!Array.isArray(child)) break;
      idx += 1;
      const nextPart = partNum ? `${partNum}.${idx}` : `${idx}`;
      coletarPartes(child, nextPart, out);
    }
    return;
  }

  const type = typeof node[0] === 'string' ? node[0].toUpperCase() : '';
  const subtype = typeof node[1] === 'string' ? node[1].toUpperCase() : '';
  const params = node[2];
  const encoding = typeof node[5] === 'string' ? node[5].toUpperCase() : '';
  const size = typeof node[6] === 'string' ? Number(node[6]) || 0 : 0;
  const charset = buscarParamSexp(params, 'CHARSET') || 'utf-8';
  const num = partNum || '1';

  let disposition = '';
  let filename = buscarParamSexp(params, 'NAME');
  for (let i = 6; i < node.length; i += 1) {
    const el = node[i];
    if (Array.isArray(el) && el.length >= 1 && typeof el[0] === 'string') {
      const tag = el[0].toUpperCase();
      if (tag === 'ATTACHMENT' || tag === 'INLINE') {
        disposition = tag;
        if (!filename && el.length >= 2) {
          filename = buscarParamSexp(el[1], 'FILENAME');
        }
      }
    }
  }
  filename = decodificarHeaderMime(filename);
  const mediaType = `${type}/${subtype}`.toLowerCase();

  if (type === 'TEXT' && (subtype === 'PLAIN' || subtype === 'HTML') && disposition !== 'ATTACHMENT' && !filename) {
    out.textParts.push({ partNum: num, subtype, encoding, charset });
    return;
  }

  if (filename && /\.docx$/i.test(filename) && REGEX_DOCX_RELEVANTE.test(filename)) {
    if (size === 0 || size <= 400_000) {
      out.docxParts.push({ partNum: num, filename, encoding, charset, size, mediaType });
    }
    return;
  }

  if (filename && /\.xlsx$/i.test(filename)) {
    if (size === 0 || size <= 550_000) {
      out.xlsxParts.push({ partNum: num, filename, encoding, charset, size, mediaType });
    }
    return;
  }

  if (
    filename &&
    (/\.(csv|txt)$/i.test(filename) || (type === 'TEXT' && subtype === 'CSV'))
  ) {
    if (size === 0 || size <= 200_000) {
      out.csvParts.push({ partNum: num, filename, encoding, charset, size, mediaType });
    }
    return;
  }

  if (
    (filename && /\.pdf$/i.test(filename)) ||
    mediaType === 'application/pdf'
  ) {
    if (size === 0 || size <= 1_600_000) {
      out.binaryParts.push({
        partNum: num,
        filename: filename || `anexo-${num}.pdf`,
        encoding,
        charset,
        size,
        mediaType: 'application/pdf',
      });
    }
    return;
  }

  if (mediaType === 'image/png' || mediaType === 'image/jpeg' || mediaType === 'image/jpg') {
    const nome = filename || `imagem-${num}.${mediaType === 'image/png' ? 'png' : 'jpg'}`;
    if (!REGEX_NOME_ASSINATURA.test(nome) && size >= 35_000 && size <= 1_200_000) {
      out.binaryParts.push({
        partNum: num,
        filename: nome,
        encoding,
        charset,
        size,
        mediaType: mediaType === 'image/png' ? 'image/png' : 'image/jpeg',
      });
    }
  }
}

function mapearPartesDeBodyStructure(raw: string): PartesMapeadas {
  const vazio: PartesMapeadas = {
    textParts: [],
    docxParts: [],
    xlsxParts: [],
    csvParts: [],
    binaryParts: [],
  };
  const m = /BODYSTRUCTURE\s*\(/i.exec(raw);
  if (!m) return vazio;
  const openIdx = raw.indexOf('(', m.index);
  if (openIdx < 0) return vazio;
  try {
    const [tree] = parsearSexp(raw, openIdx);
    coletarPartes(tree, '', vazio);
    return {
      textParts: vazio.textParts,
      docxParts: vazio.docxParts.slice(0, 3),
      xlsxParts: vazio.xlsxParts.slice(0, 2),
      csvParts: vazio.csvParts.slice(0, 2),
      binaryParts: vazio.binaryParts.slice(0, 2),
    };
  } catch {
    return vazio;
  }
}

function decodificarXmlEntidades(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function descomprimirEntradaZip(slice: Uint8Array, compression: number): Promise<string> {
  const decoder = new TextDecoder('utf-8', { fatal: false });
  if (compression === 0) return decoder.decode(slice);
  if (compression === 8) {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([slice]).stream().pipeThrough(ds);
    const buf = await new Response(stream).arrayBuffer();
    return decoder.decode(new Uint8Array(buf));
  }
  return '';
}

async function lerEntradasZip(
  zipBytes: Uint8Array,
  filtro: (nome: string) => boolean,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let offset = 0;

  while (offset + 30 <= zipBytes.byteLength) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) break;
    const compression = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const name = decoder.decode(zipBytes.subarray(nameStart, nameStart + nameLen));

    if (compSize === 0) break;
    if (dataStart + compSize <= zipBytes.byteLength && filtro(name)) {
      try {
        const xml = await descomprimirEntradaZip(
          zipBytes.subarray(dataStart, dataStart + compSize),
          compression,
        );
        if (xml) out.set(name, xml);
      } catch {
        // ignora entrada corrompida
      }
    }
    offset = dataStart + compSize;
  }
  return out;
}

async function extrairTextoDocxZip(zipBytes: Uint8Array): Promise<string> {
  const entradas = await lerEntradasZip(zipBytes, (n) => n === 'word/document.xml');
  const xmlText = entradas.get('word/document.xml');
  if (!xmlText) return '';
  const textos: string[] = [];
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
  let tm: RegExpExecArray | null;
  while ((tm = re.exec(xmlText)) !== null) {
    textos.push(tm[1]);
  }
  return decodificarXmlEntidades(textos.join(' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2500);
}

async function extrairTextoXlsxZip(zipBytes: Uint8Array): Promise<string> {
  const entradas = await lerEntradasZip(
    zipBytes,
    (n) => n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/i.test(n),
  );

  const sharedStrings: string[] = [];
  const ssXml = entradas.get('xl/sharedStrings.xml');
  if (ssXml) {
    const siRe = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
    let si: RegExpExecArray | null;
    while ((si = siRe.exec(ssXml)) !== null) {
      const partes: string[] = [];
      const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
      let tm: RegExpExecArray | null;
      while ((tm = tRe.exec(si[1])) !== null) {
        partes.push(tm[1]);
      }
      sharedStrings.push(decodificarXmlEntidades(partes.join('')).replace(/\s+/g, ' ').trim());
    }
  }

  const sheetNames = [...entradas.keys()]
    .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(n))
    .sort((a, b) => {
      const na = Number(/sheet(\d+)\.xml/i.exec(a)?.[1] || 0);
      const nb = Number(/sheet(\d+)\.xml/i.exec(b)?.[1] || 0);
      return na - nb;
    })
    .slice(0, 3);

  const linhasSaida: string[] = [];
  for (const sName of sheetNames) {
    const sheetXml = entradas.get(sName) || '';
    const rowRe = /<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g;
    let rm: RegExpExecArray | null;
    let adicionouCabecalho = false;
    while ((rm = rowRe.exec(sheetXml)) !== null) {
      const celulas: string[] = [];
      const cRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
      let cm: RegExpExecArray | null;
      while ((cm = cRe.exec(rm[1])) !== null) {
        const attrs = cm[1];
        const inner = cm[2];
        const tipoMatch = /\bt="([^"]+)"/.exec(attrs);
        const tipo = tipoMatch ? tipoMatch[1] : '';
        let val = '';
        if (tipo === 's') {
          const vm = /<v>(\d+)<\/v>/.exec(inner);
          if (vm) val = sharedStrings[Number(vm[1])] || '';
        } else if (tipo === 'inlineStr') {
          const partes: string[] = [];
          const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
          let tm: RegExpExecArray | null;
          while ((tm = tRe.exec(inner)) !== null) partes.push(tm[1]);
          val = decodificarXmlEntidades(partes.join(''));
        } else {
          const vm = /<v>([\s\S]*?)<\/v>/.exec(inner);
          if (vm) val = decodificarXmlEntidades(vm[1]);
        }
        const limpo = val.replace(/\s+/g, ' ').trim();
        if (limpo) celulas.push(limpo);
      }
      if (celulas.length > 0) {
        if (!adicionouCabecalho && sheetNames.length > 1) {
          linhasSaida.push(`[Aba ${sName.replace(/^xl\/worksheets\/|\.xml$/gi, '')}]`);
          adicionouCabecalho = true;
        }
        linhasSaida.push(celulas.join(' | '));
      }
      if (linhasSaida.join('\n').length >= 4500) break;
    }
    if (linhasSaida.join('\n').length >= 4500) break;
  }

  return linhasSaida.join('\n').slice(0, 4500).trim();
}

function extrairPayloadImap(raw: string): string {
  const lit = /\{(\d+)\}\r\n/.exec(raw);
  if (lit) {
    const len = Number(lit[1]);
    const start = lit.index + lit[0].length;
    if (Number.isFinite(len) && len > 0 && start + len <= raw.length) {
      return raw.slice(start, start + len);
    }
    const end = raw.lastIndexOf(')');
    return end > start ? raw.slice(start, end) : raw.slice(start);
  }
  return raw;
}

const REGEX_DEVOLUCAO = /(undelivered|n[aã]o\s+[eé]\s+poss[ií]vel\s+entregar)/i;

function normalizarParaBusca(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.\-_/:,;]+/g, ' ')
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
  limite = 120,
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
    const limiteCabInbox = termosAssunto.length > 0 ? 500 : 350;
    const limiteCabSent = termosAssunto.length > 0 ? 250 : 180;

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
    const limiteSent = Math.min(40, Math.floor(limite * 0.35));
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
            `FETCH ${h.seq} (UID BODYSTRUCTURE BODY.PEEK[TEXT]<0.48000>)`,
          );
          const attachments = extrairAnexosDeBodyStructure(raw);
          const partes = mapearPartesDeBodyStructure(raw);
          let body = decodificarTextoMime(raw);

          // Fallback direto nas partes TEXT/PLAIN e TEXT/HTML quando o corpo vier vazio ou truncado
          if (body.trim().length < 150 || raw.length >= 47000) {
            const plainParts = partes.textParts.filter((p) => p.subtype === 'PLAIN');
            const htmlParts = partes.textParts.filter((p) => p.subtype === 'HTML');
            const preferidas = plainParts.length > 0 ? plainParts : htmlParts;
            const trechos: string[] = [];
            for (const tp of preferidas.slice(0, 2)) {
              try {
                const partRaw = await imap.comando(`FETCH ${h.seq} (BODY.PEEK[${tp.partNum}]<0.65000>)`);
                const payload = extrairPayloadImap(partRaw);
                const dec = decodificarTextoPorEncoding(payload, tp.encoding, tp.charset);
                const limpo = tp.subtype === 'HTML' ? limparHtmlBasico(dec) : dec.trim();
                if (limpo) trechos.push(limpo);
              } catch {
                // ignora falha pontual na parte de texto
              }
            }
            const combinado = trechos.join('\n\n').slice(0, 24000);
            if (combinado.length > body.trim().length) {
              body = combinado;
            }
          }

          if (attachments.length === 0 && REGEX_REACAO_AUTOMATICA.test(body.trim())) {
            continue;
          }

          let extraiuPlanilhaOuDocx = false;

          // Leitura automática de .docx relevantes
          for (const dp of partes.docxParts) {
            try {
              const partRaw = await imap.comando(`FETCH ${h.seq} (BODY.PEEK[${dp.partNum}])`);
              const payload = extrairPayloadImap(partRaw);
              if (dp.encoding === 'BASE64' && payload.length <= 420_000) {
                const zipBytes = decodificarBase64Bytes(payload);
                const textoDocx = await extrairTextoDocxZip(zipBytes);
                if (textoDocx.length >= 15) {
                  body += `\n\n[CONTEÚDO DO ANEXO ${dp.filename}]:\n${textoDocx}`;
                  extraiuPlanilhaOuDocx = true;
                }
              }
            } catch {
              // ignora falha pontual na leitura de anexo .docx
            }
          }

          // Leitura automática de planilhas .xlsx
          for (const xp of partes.xlsxParts) {
            try {
              const partRaw = await imap.comando(`FETCH ${h.seq} (BODY.PEEK[${xp.partNum}])`);
              const payload = extrairPayloadImap(partRaw);
              if (xp.encoding === 'BASE64' && payload.length <= 580_000) {
                const zipBytes = decodificarBase64Bytes(payload);
                const textoXlsx = await extrairTextoXlsxZip(zipBytes);
                if (textoXlsx.length >= 10) {
                  body += `\n\n[CONTEÚDO DA PLANILHA ${xp.filename}]:\n${textoXlsx}`;
                  extraiuPlanilhaOuDocx = true;
                }
              }
            } catch {
              // ignora falha pontual na leitura de planilha .xlsx
            }
          }

          // Leitura automática de .csv / .txt
          for (const cp of partes.csvParts) {
            try {
              const partRaw = await imap.comando(`FETCH ${h.seq} (BODY.PEEK[${cp.partNum}])`);
              const payload = extrairPayloadImap(partRaw);
              const textoCsv = decodificarTextoPorEncoding(payload, cp.encoding, cp.charset)
                .trim()
                .slice(0, 3500);
              if (textoCsv.length >= 10) {
                body += `\n\n[CONTEÚDO DO ANEXO ${cp.filename}]:\n${textoCsv}`;
                extraiuPlanilhaOuDocx = true;
              }
            } catch {
              // ignora falha pontual na leitura de .csv/.txt
            }
          }

          // Coleta seletiva de PDFs e prints de tabela para leitura multimodal pela IA
          const anexosBinarios: AnexoBinario[] = [];
          const precisaBinario =
            !extraiuPlanilhaOuDocx ||
            body.trim().length < 1500 ||
            REGEX_ASSUNTO_LOTE.test(h.subject);
          if (precisaBinario && partes.binaryParts.length > 0) {
            for (const bp of partes.binaryParts) {
              try {
                const partRaw = await imap.comando(`FETCH ${h.seq} (BODY.PEEK[${bp.partNum}])`);
                const payload = extrairPayloadImap(partRaw);
                if (bp.encoding === 'BASE64') {
                  const dataBase64 = payload.replace(/[^A-Za-z0-9+/=]/g, '');
                  if (dataBase64.length >= 100 && dataBase64.length <= 2_200_000) {
                    anexosBinarios.push({
                      filename: bp.filename,
                      mediaType: bp.mediaType as AnexoBinario['mediaType'],
                      dataBase64,
                    });
                  }
                }
              } catch {
                // ignora falha pontual no download de anexo binário
              }
            }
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
            ...(anexosBinarios.length > 0 ? { anexosBinarios } : {}),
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
