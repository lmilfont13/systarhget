// Cliente IMAP mínimo (somente leitura via EXAMINE) sobre Deno.connectTls.
// Sem dependências externas, compatível com Supabase Edge Runtime.

const MESES_IMAP = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function escaparImap(str: string): string {
  return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function decodificarHeaderMime(texto: string): string {
  return texto.replace(/=\?([^?]+)\?([BQ])\?([^?]+)\?=/gi, (_, charset, enc, dados) => {
    try {
      if (enc.toUpperCase() === 'B') {
        const bin = atob(dados);
        const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
        return new TextDecoder(charset).decode(bytes);
      }
      const qp = dados.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (_m: string, h: string) =>
        String.fromCharCode(parseInt(h, 16)),
      );
      return qp;
    } catch {
      return dados;
    }
  });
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
    this.buffer += this.decoder.decode(buf.subarray(0, n));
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

    const okRe = new RegExp(`^${tag} (OK|NO|BAD)`, 'm');
    let tentativas = 0;
    while (!okRe.test(this.buffer) && tentativas < 200) {
      tentativas += 1;
      if (!(await this.lerChunk())) break;
    }

    const match = okRe.exec(this.buffer);
    if (!match) {
      const tudo = this.buffer;
      this.buffer = '';
      return tudo;
    }
    const fimLinha = this.buffer.indexOf('\r\n', match.index);
    const corte = fimLinha >= 0 ? fimLinha + 2 : this.buffer.length;
    const resposta = this.buffer.slice(0, corte);
    this.buffer = this.buffer.slice(corte);

    if (match[1] !== 'OK') {
      throw new Error(`IMAP ${cmd.split(' ')[0]} falhou: ${resposta.slice(match.index, corte).trim()}`);
    }
    return resposta;
  }
}

function paraDataImap(date: Date): string {
  return `${String(date.getDate()).padStart(2, '0')}-${MESES_IMAP[date.getMonth()]}-${date.getFullYear()}`;
}

export async function buscarEmailsImap({
  host,
  port,
  user,
  pass,
  dataInicial,
  dataFinal,
  dias = 15,
  limite = 25,
  onProgress,
}: {
  host: string;
  port: number;
  user: string;
  pass: string;
  dataInicial?: string;
  dataFinal?: string;
  dias?: number;
  limite?: number;
  onProgress?: (info: { etapa: string; totalPeriodo?: number; baixados?: number; totalLote?: number }) => void;
}) {
  onProgress?.({ etapa: 'conectando' });
  const conn = await Deno.connectTls({ hostname: host, port });
  const imap = new LeitorImap(conn);

  try {
    await imap.lerGreeting();
    await imap.comando(`LOGIN ${escaparImap(user)} ${escaparImap(pass)}`);
    await imap.comando('EXAMINE INBOX');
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

    const searchResp = await imap.comando(`SEARCH ${criterioBusca}`);

    const linhaSearch = searchResp.split(/\r?\n/).find((l) => l.startsWith('* SEARCH'));
    const ids = linhaSearch
      ? linhaSearch
          .replace('* SEARCH', '')
          .trim()
          .split(/\s+/)
          .filter((x) => /^\d+$/.test(x))
      : [];

    const recentes = ids.slice(-limite).reverse();
    const mensagens: { id: string; subject: string; from: string; date: string; body: string }[] = [];
    onProgress?.({ etapa: 'baixando', totalPeriodo: ids.length, baixados: 0, totalLote: recentes.length });

    let idx = 0;
    for (const seq of recentes) {
      idx += 1;
      try {
        const raw = await imap.comando(
          `FETCH ${seq} (UID BODY.PEEK[HEADER.FIELDS (SUBJECT FROM DATE)] BODY.PEEK[TEXT]<0.8000>)`,
        );
        const uidMatch = /UID\s+(\d+)/i.exec(raw);
        const subjMatch = /^Subject:\s*(.+)$/im.exec(raw);
        const fromMatch = /^From:\s*(.+)$/im.exec(raw);
        const dateMatch = /^Date:\s*(.+)$/im.exec(raw);

        mensagens.push({
          id: uidMatch ? uidMatch[1] : seq,
          subject: decodificarHeaderMime((subjMatch?.[1] || '').trim()),
          from: decodificarHeaderMime((fromMatch?.[1] || '').trim()),
          date: (dateMatch?.[1] || '').trim(),
          body: raw.slice(0, 8000),
        });
      } catch {
        // ignora falha pontual em uma mensagem
      }
      if (idx % 3 === 0 || idx === recentes.length) {
        onProgress?.({ etapa: 'baixando', totalPeriodo: ids.length, baixados: idx, totalLote: recentes.length });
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
