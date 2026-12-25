import { normalizarTexto, soDigitos } from './mandabem';

const STOPWORDS_EMPRESA = new Set([
  'ltda', 'eireli', 'epp', 'me', 'sa', 's/a', 'cia',
  'comercio', 'servicos', 'servico', 'consultoria', 'logistica', 'log',
  'industria', 'distribuicao', 'distribuidora', 'brasil', 'grupo',
  'empresa', 'para', 'por', 'com', 'sem', 'dos', 'das', 'del',
]);

function decodificarEntidadesXml(texto) {
  return String(texto || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parsearValorNumerico(bruto) {
  if (typeof bruto === 'number' && Number.isFinite(bruto)) return bruto;
  let s = String(bruto || '').trim();
  if (!s) return NaN;

  let negativo = false;
  if (/^\(.*\)$/.test(s)) {
    negativo = true;
    s = s.slice(1, -1);
  }
  if (/[-\u2212]/.test(s) || /\bD\b$/i.test(s)) {
    negativo = true;
  }
  if (/\bC\b$/i.test(s) && !s.startsWith('-')) {
    negativo = false;
  }

  s = s.replace(/[R$€\s]/g, '').replace(/[DCdc]$/i, '').replace(/[\u2212]/g, '-').replace(/^\+/, '');
  if (s.startsWith('-')) {
    negativo = true;
    s = s.slice(1);
  }

  s = s.replace(/[^\d.,]/g, '');
  if (!s) return NaN;

  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    const partes = s.split(',');
    if (partes.length === 2 && partes[1].length <= 2) {
      s = s.replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  }

  const num = Number(s);
  if (!Number.isFinite(num)) return NaN;
  return negativo ? -Math.abs(num) : num;
}

function parsearDataExtrato(bruto) {
  const s = String(bruto || '').trim();
  if (!s) return '';

  // OFX YYYYMMDD...
  const ofx = /^(\d{4})(\d{2})(\d{2})/.exec(s);
  if (ofx) return `${ofx[1]}-${ofx[2]}-${ofx[3]}`;

  // ISO YYYY-MM-DD
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  // BR DD/MM/YYYY ou DD-MM-YYYY
  const br = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/.exec(s);
  if (br) {
    const dia = String(Number(br[1])).padStart(2, '0');
    const mes = String(Number(br[2])).padStart(2, '0');
    const ano = br[3].length === 2 ? `20${br[3]}` : br[3];
    return `${ano}-${mes}-${dia}`;
  }

  return '';
}

function lerTagOfx(bloco, tag) {
  const xmlRe = new RegExp(`<${tag}>\\s*([^<]*?)\\s*</${tag}>`, 'i');
  const mXml = xmlRe.exec(bloco);
  if (mXml) return decodificarEntidadesXml(mXml[1].trim());

  const sgmlRe = new RegExp(`<${tag}>\\s*([^\\r\\n<]+)`, 'i');
  const mSgml = sgmlRe.exec(bloco);
  if (mSgml) return decodificarEntidadesXml(mSgml[1].trim());

  return '';
}

/**
 * Faz o parse de extratos OFX 1.x (SGML) e OFX 2.x (XML).
 */
export function parsearOfx(conteudo) {
  const texto = String(conteudo || '');
  const blocos = [];
  const re = /<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>|<\/BANKTRANLIST>|<\/CCSTMTRS>|$))/gi;
  let m;
  while ((m = re.exec(texto)) !== null) {
    blocos.push(m[1]);
  }

  const transacoes = [];
  for (let i = 0; i < blocos.length; i += 1) {
    const b = blocos[i];
    const data = parsearDataExtrato(lerTagOfx(b, 'DTPOSTED'));
    const valor = parsearValorNumerico(lerTagOfx(b, 'TRNAMT'));
    if (!Number.isFinite(valor) || valor === 0) continue;

    const memo = lerTagOfx(b, 'MEMO');
    const name = lerTagOfx(b, 'NAME');
    const descricao = [name, memo]
      .filter(Boolean)
      .filter((v, idx, arr) => idx === 0 || normalizarTexto(v) !== normalizarTexto(arr[0]))
      .join(' — ')
      .trim() || 'Lançamento bancário';
    const fitid = lerTagOfx(b, 'FITID') || `ofx-${data || 'semdata'}-${i}`;
    const tipo = lerTagOfx(b, 'TRNTYPE') || (valor > 0 ? 'CREDIT' : 'DEBIT');

    transacoes.push({ id: fitid, data, valor, descricao, tipo });
  }

  return transacoes;
}

function dividirLinhaCsv(linha, separador) {
  const celulas = [];
  let atual = '';
  let emAspas = false;
  for (let i = 0; i < linha.length; i += 1) {
    const ch = linha[i];
    if (ch === '"') {
      if (emAspas && linha[i + 1] === '"') {
        atual += '"';
        i += 1;
      } else {
        emAspas = !emAspas;
      }
    } else if (ch === separador && !emAspas) {
      celulas.push(atual.trim());
      atual = '';
    } else {
      atual += ch;
    }
  }
  celulas.push(atual.trim());
  return celulas;
}

/**
 * Faz o parse de extratos bancários CSV (detecta `;` vs `,`, cabeçalho, aspas e formatos BR/US).
 */
export function parsearCsvExtrato(conteudo) {
  const limpo = String(conteudo || '').replace(/^\uFEFF/, '');
  const linhas = limpo.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (linhas.length === 0) return [];

  const amostra = linhas.slice(0, 8).join('\n');
  const qtdPontoVirg = (amostra.match(/;/g) || []).length;
  const qtdVirg = (amostra.match(/,/g) || []).length;
  const sep = qtdPontoVirg >= qtdVirg ? ';' : ',';

  let idxCab = -1;
  let colData = -1;
  let colDesc = -1;
  let colValor = -1;
  let colCredito = -1;
  let colDebito = -1;
  let colId = -1;
  let colTipo = -1;

  for (let i = 0; i < Math.min(linhas.length, 15); i += 1) {
    const cols = dividirLinhaCsv(linhas[i], sep).map((c) => normalizarTexto(c));
    const cData = cols.findIndex((c) => /^(data|dt|date|lancamento)/.test(c) || c.includes('data'));
    const cDesc = cols.findIndex((c) => /(descr|histor|memo|detalh|lancament|favor|title)/.test(c));
    const cVal = cols.findIndex((c) => /^(valor|value|amount|quantia)/.test(c));
    const cCred = cols.findIndex((c) => /(credito|entrada)/.test(c));
    const cDeb = cols.findIndex((c) => /(debito|saida)/.test(c));
    if (cData >= 0 && (cVal >= 0 || cCred >= 0 || cDeb >= 0)) {
      idxCab = i;
      colData = cData;
      colDesc = cDesc >= 0 ? cDesc : cols.findIndex((_, idx) => idx !== cData && idx !== cVal);
      colValor = cVal;
      colCredito = cCred;
      colDebito = cDeb;
      colId = cols.findIndex((c) => /(^id$|fitid|doc|numero|ref|identif)/.test(c));
      colTipo = cols.findIndex((c) => /(tipo|natureza|d\/c)/.test(c));
      break;
    }
  }

  const inicio = idxCab >= 0 ? idxCab + 1 : 0;
  const transacoes = [];

  for (let i = inicio; i < linhas.length; i += 1) {
    const cols = dividirLinhaCsv(linhas[i], sep);
    if (cols.length < 2) continue;

    let data;
    let descricao;
    let valor = NaN;
    let tipo = '';
    let id;

    if (idxCab >= 0) {
      data = parsearDataExtrato(cols[colData]);
      if (!data) continue;
      descricao = (colDesc >= 0 ? cols[colDesc] : '') || 'Lançamento bancário';
      if (colValor >= 0 && cols[colValor]) {
        valor = parsearValorNumerico(cols[colValor]);
      } else {
        const cred = colCredito >= 0 ? parsearValorNumerico(cols[colCredito]) : NaN;
        const deb = colDebito >= 0 ? parsearValorNumerico(cols[colDebito]) : NaN;
        if (Number.isFinite(cred) && cred !== 0) valor = Math.abs(cred);
        else if (Number.isFinite(deb) && deb !== 0) valor = -Math.abs(deb);
      }
      if (colTipo >= 0 && cols[colTipo]) {
        const tNorm = normalizarTexto(cols[colTipo]);
        if (/^(d|deb|debito|saida)/.test(tNorm) && valor > 0) valor = -valor;
        tipo = cols[colTipo];
      }
      id = colId >= 0 && cols[colId] ? cols[colId] : `csv-${data}-${i}`;
    } else {
      data = parsearDataExtrato(cols[0]);
      if (!data) continue;
      descricao = cols[1] || 'Lançamento bancário';
      valor = parsearValorNumerico(cols[2] ?? cols[cols.length - 1]);
      id = `csv-${data}-${i}`;
    }

    if (!Number.isFinite(valor) || valor === 0) continue;
    transacoes.push({
      id,
      data,
      valor,
      descricao: String(descricao).trim(),
      tipo: tipo || (valor > 0 ? 'CREDIT' : 'DEBIT'),
    });
  }

  return transacoes;
}

const REGEX_LINHA_SALDO =
  /\b(saldo\s+(anterior|atual|final|do\s+dia|disponivel|bloqueado|total)|sdo\s+(ant|atual|disp)|subtotal|total\s+(geral|entradas|saidas|creditos|debitos))\b/i;

/**
 * Normaliza transações vindas de extração de PDF / IA, alinhando sinal ao tipo
 * (CREDIT positivo, DEBIT negativo), convertendo datas e filtrando linhas de saldo.
 */
export function normalizarTransacoesExtrato(lista = []) {
  if (!Array.isArray(lista)) return [];
  const out = [];
  for (let i = 0; i < lista.length; i += 1) {
    const item = lista[i];
    if (!item || typeof item !== 'object') continue;
    const descricao = String(item.descricao || '').replace(/\s+/g, ' ').trim();
    const descNorm = normalizarTexto(descricao);
    if (REGEX_LINHA_SALDO.test(descNorm)) continue;

    let valor = parsearValorNumerico(item.valor);
    if (!Number.isFinite(valor) || valor === 0) continue;

    const tipoRaw = String(item.tipo || '').trim().toUpperCase();
    const ehDebito = tipoRaw === 'DEBIT' || tipoRaw === 'D' || tipoRaw === 'DEBITO' || valor < 0;
    const tipo = ehDebito ? 'DEBIT' : 'CREDIT';
    valor = ehDebito ? -Math.abs(valor) : Math.abs(valor);

    const data = parsearDataExtrato(item.data);
    const id = String(item.id || '').trim() || `pdf-${data || 'semdata'}-${i}`;

    out.push({
      id,
      data,
      valor,
      descricao: descricao || 'Movimentação bancária',
      tipo,
    });
  }
  return out;
}

/**
 * Detecta automaticamente o formato do extrato bancário (OFX mesmo em `.txt`, ou CSV).
 */
export function parsearExtratoBancario(nomeArquivo = '', conteudo = '') {
  const texto = String(conteudo || '');
  const nome = String(nomeArquivo || '').toLowerCase();
  if (nome.endsWith('.ofx') || /<OFX>|<STMTTRN>/i.test(texto)) {
    return parsearOfx(texto);
  }
  return parsearCsvExtrato(texto);
}

function tokensEmpresa(despesa) {
  const bruto = `${despesa?.empresa_nome || ''} ${despesa?.tomador_razao || ''}`;
  return [...new Set(
    normalizarTexto(bruto)
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !STOPWORDS_EMPRESA.has(t)),
  )];
}

function diffDiasAbs(isoA, isoB) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(isoA || '')) || !/^\d{4}-\d{2}-\d{2}/.test(String(isoB || ''))) {
    return 9999;
  }
  const [ya, ma, da] = String(isoA).slice(0, 10).split('-').map(Number);
  const [yb, mb, db] = String(isoB).slice(0, 10).split('-').map(Number);
  return Math.abs(Math.round((Date.UTC(ya, ma - 1, da) - Date.UTC(yb, mb - 1, db)) / 86400_000));
}

/**
 * Casa transações do extrato bancário com despesas em aberto (matching 1-para-1 guloso).
 */
export function conciliarExtratoComDespesas(
  transacoes = [],
  despesas = [],
  { direcao = 'a_receber', tolerancia = 0.05 } = {},
) {
  const abertas = (despesas || []).filter((d) => {
    if (!d) return false;
    if (d.status === 'recebido' || d.status === 'cancelado') return false;
    const dirDesp = d.direcao === 'a_pagar' ? 'a_pagar' : 'a_receber';
    if (dirDesp !== direcao) return false;
    return (Number(d.valor) || 0) > 0;
  });

  const txsFiltradas = (transacoes || []).filter((t) => {
    if (!t || !Number.isFinite(t.valor) || t.valor === 0) return false;
    return direcao === 'a_receber' ? t.valor > 0 : t.valor < 0;
  });

  const candidatos = [];

  for (let ti = 0; ti < txsFiltradas.length; ti += 1) {
    const tx = txsFiltradas[ti];
    const valorTx = Math.abs(tx.valor);
    const descNorm = normalizarTexto(tx.descricao);
    const descDig = soDigitos(tx.descricao);

    const compativeis = abertas.filter((d) => Math.abs((Number(d.valor) || 0) - valorTx) <= tolerancia);
    if (compativeis.length === 0) continue;

    for (const d of compativeis) {
      let score = 0;
      const motivos = [];

      const docDig = soDigitos(d.numero_documento);
      const docSemZeros = docDig.replace(/^0+/, '') || docDig;
      if (docSemZeros.length >= 3 && (descDig.includes(docSemZeros) || descNorm.includes(docSemZeros))) {
        score += 50;
        motivos.push(`Doc. ${d.numero_documento}`);
      }

      const tokens = tokensEmpresa(d);
      const tokenHit = tokens.find((tok) => descNorm.includes(tok));
      if (tokenHit) {
        score += 30;
        motivos.push(`Cliente (${tokenHit.toUpperCase()})`);
      }

      if (compativeis.length === 1) {
        score += 20;
        motivos.push('Valor único em aberto');
      }

      const refData = d.data_programada || d.data_vencimento || d.data_lancamento || '';
      const diffDias = diffDiasAbs(tx.data, refData);

      candidatos.push({
        txIdx: ti,
        tx,
        despesa: d,
        score,
        diffDias,
        motivos: motivos.length > 0 ? motivos : ['Valor exato'],
      });
    }
  }

  candidatos.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.diffDias - b.diffDias;
  });

  const txsUsadas = new Set();
  const despUsadas = new Set();
  const conciliados = [];

  for (const c of candidatos) {
    if (txsUsadas.has(c.txIdx) || despUsadas.has(c.despesa.id)) continue;
    txsUsadas.add(c.txIdx);
    despUsadas.add(c.despesa.id);
    conciliados.push({
      transacao: c.tx,
      despesa: c.despesa,
      score: c.score,
      confianca: c.score >= 20 ? 'alta' : 'media',
      motivos: c.motivos,
    });
  }

  const semMatch = txsFiltradas.filter((_, idx) => !txsUsadas.has(idx));
  const totalValorSugerido = conciliados.reduce((acc, item) => acc + Math.abs(item.transacao.valor), 0);

  return {
    conciliados,
    semMatch,
    totalTransacoes: txsFiltradas.length,
    totalValorSugerido,
  };
}
