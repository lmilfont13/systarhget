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
  /\b(saldo\s+(anterior|atual|final|do\s+dia|disponivel|bloqueado|total|inicial|em\s+conta|cc)|sdo\s+(ant|atual|disp)|subtotal|total\s+(geral|entradas|saidas|creditos|debitos|do\s+mes|periodo)|limite\s+(de\s+credito|disponivel|cheque))\b/i;

const REGEX_DEBITO_DESC =
  /\b(pix\s+env\w*|pix\s+debit[oa]?|pix\s+trans\w*|ted\s+env\w*|doc\s+enviad[oa]?|transferencia\s+enviad[oa]?|transf\.?\s+enviad[oa]?|pagamento|pagto|pgto|boleto\s+pago|tarifa|debito|saque|compra|iof|juros|anuidade|mensalidade|fatura(\s+cartao)?|aplicacao|cobranca|imposto|darf|das|fgts|inss)\b/i;

const REGEX_CREDITO_DESC =
  /\b(pix\s+rec\w*|pix\s+cred\w*|ted\s+rec\w*|doc\s+recebid[oa]?|transferencia\s+recebid[oa]?|transf\.?\s+recebid[oa]?|reembolso\s+receb\w*|deposito|credito|resgate|estorno|devolucao|recebimento|rendimento)\b/i;

/**
 * Verifica se a despesa já possui carimbo persistido de conciliação via extrato bancário.
 */
export function foiConciliadaNoExtrato(despesa) {
  return /conciliado\s+via\s+extrato/i.test(String(despesa?.observacoes || ''));
}

/**
 * Retorna a origem da baixa de uma despesa:
 * - 'extrato' se status === 'recebido' e possui carimbo de extrato bancário
 * - 'manual' se status === 'recebido' sem carimbo de extrato bancário
 * - null para despesas em aberto ou canceladas
 */
export function origemBaixaDespesa(despesa) {
  if (despesa?.status !== 'recebido') return null;
  return foiConciliadaNoExtrato(despesa) ? 'extrato' : 'manual';
}

/**
 * Extrai o primeiro trecho "Conciliado via extrato..." das observações da despesa.
 */
export function extrairInfoConciliacaoExtrato(despesa) {
  const obs = String(despesa?.observacoes || '');
  const m = /conciliado\s+via\s+extrato[^|]*/i.exec(obs);
  return m ? m[0].trim() : '';
}

const MESES_CAB_PDF = {
  janeiro: 1, jan: 1, fevereiro: 2, fev: 2, marco: 3, mar: 3, abril: 4, abr: 4,
  maio: 5, mai: 5, junho: 6, jun: 6, julho: 7, jul: 7, agosto: 8, ago: 8,
  setembro: 9, set: 9, outubro: 10, out: 10, novembro: 11, nov: 11, dezembro: 12, dez: 12,
};

function inferirAnoExtrato(texto, referencia = new Date()) {
  const amostra = String(texto || '').slice(0, 2500);
  const fullDate = /\b\d{1,2}\/\d{1,2}\/(20\d{2})\b/.exec(amostra);
  if (fullDate) return Number(fullDate[1]);

  const mmYyyy = /\b(?:0?[1-9]|1[0-2])\/(20\d{2})\b/.exec(amostra);
  if (mmYyyy) return Number(mmYyyy[1]);

  const mesAno = /\b(janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\s*(?:de\s+|\/|-|\s)\s*(20\d{2})\b/i.exec(amostra);
  if (mesAno) {
    const key = normalizarTexto(mesAno[1]);
    if (MESES_CAB_PDF[key]) return Number(mesAno[2]);
  }

  return referencia.getFullYear();
}

function extrairDataInicioLinha(linha, anoPadrao) {
  // ISO YYYY-MM-DD
  const iso = /^(20\d{2})-(\d{2})-(\d{2})\b/.exec(linha);
  if (iso) return { data: `${iso[1]}-${iso[2]}-${iso[3]}`, resto: linha.slice(iso[0].length).trim() };

  // DD/MM/YYYY ou DD/MM/AA
  const brFull = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/.exec(linha);
  if (brFull) {
    const dia = Number(brFull[1]);
    const mes = Number(brFull[2]);
    if (dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12) {
      const ano = brFull[3].length === 2 ? `20${brFull[3]}` : brFull[3];
      return {
        data: `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`,
        resto: linha.slice(brFull[0].length).trim(),
      };
    }
  }

  // DD/MM (sem ano) ou "15 dez"
  const brShort = /^(\d{1,2})\/(\d{1,2})\b/.exec(linha);
  if (brShort) {
    const dia = Number(brShort[1]);
    const mes = Number(brShort[2]);
    if (dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12) {
      return {
        data: `${anoPadrao}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`,
        resto: linha.slice(brShort[0].length).trim(),
      };
    }
  }

  const textual = /^(\d{1,2})\s+(?:de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*(?:\s+(?:de\s+)?(20\d{2}))?\b/i.exec(linha);
  if (textual) {
    const dia = Number(textual[1]);
    const mes = MESES_CAB_PDF[normalizarTexto(textual[2])];
    const ano = textual[3] ? Number(textual[3]) : anoPadrao;
    if (dia >= 1 && dia <= 31 && mes) {
      return {
        data: `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`,
        resto: linha.slice(textual[0].length).trim(),
      };
    }
  }

  return null;
}

const REGEX_MOEDA_LINHA =
  /(?:([+-]|\u2212)\s*)?(?:R\$\s*)?(\(\s*\d{1,3}(?:\.\d{3})*,\d{2}\s*\)|\(\s*\d+\.\d{2}\s*\)|\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}|\d+\.\d{2})(?:\s*([DC]))?(?![\d.,])/gi;

function extrairValoresDaLinha(texto) {
  const achados = [];
  REGEX_MOEDA_LINHA.lastIndex = 0;
  let m;
  while ((m = REGEX_MOEDA_LINHA.exec(texto)) !== null) {
    const bruto = m[0].trim();
    const sinalPrefix = (m[1] || '').replace('\u2212', '-');
    const corpo = m[2].trim();
    const sufixoDC = (m[3] || '').toUpperCase();

    let valor = parsearValorNumerico(corpo);
    if (!Number.isFinite(valor) || valor === 0) continue;

    let sinalExplicito = null;
    if (corpo.startsWith('(') || sinalPrefix === '-' || sufixoDC === 'D') {
      valor = -Math.abs(valor);
      sinalExplicito = 'DEBIT';
    } else if (sinalPrefix === '+' || sufixoDC === 'C') {
      valor = Math.abs(valor);
      sinalExplicito = 'CREDIT';
    }

    achados.push({
      raw: bruto,
      index: m.index,
      end: m.index + m[0].length,
      valor,
      sinalExplicito,
    });
  }
  return achados;
}

const REGEX_RUIDO_PDF =
  /^(pagina\s+\d+|emitido\s+em|ouvidoria|sac\b|central\s+de\s+atendimento|cnpj\s*:?\s*\d|extrato\s+gerado|nao\s+se\s+preocupe|tem\s+alguma\s+duvida|nu\s+pagamentos|nu\s+financeira|cpf\/cnpj|agencia\s+\d)/i;

const REGEX_SECAO_ENTRADAS = /\btotal\s+(?:de\s+)?entradas\b/i;
const REGEX_SECAO_SAIDAS = /\btotal\s+(?:de\s+)?saidas\b/i;
const REGEX_SO_MOEDA = /^\s*(?:[+-]|\u2212)?\s*(?:R\$\s*)?(?:\(\s*[\d.,]+\s*\)|[\d.,]+)(?:\s*[DC])?\s*$/i;

function extrairDataEmQualquerPosicao(linha, anoPadrao) {
  const mText = /\b(\d{1,2})\s+(?:de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*(?:\s+(?:de\s+)?(20\d{2}))?\b/i.exec(linha);
  if (mText) {
    const dia = Number(mText[1]);
    const mes = MESES_CAB_PDF[normalizarTexto(mText[2])];
    const ano = mText[3] ? Number(mText[3]) : anoPadrao;
    if (dia >= 1 && dia <= 31 && mes) {
      return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
  }
  const mBr = /\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/.exec(linha);
  if (mBr) {
    const dia = Number(mBr[1]);
    const mes = Number(mBr[2]);
    if (dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12) {
      return `${mBr[3]}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
  }
  return '';
}

/**
 * Faz o parse local de texto extraído de extratos bancários brasileiros em PDF
 * (Itaú, Bradesco, Santander, BB, Caixa, Inter, Nubank PJ/PF, Sicoob, Cora etc.).
 * Suporta tanto linhas com data individual quanto blocos agrupados por data.
 */
export function parsearTextoExtratoPdf(texto, referencia = new Date()) {
  const bruto = String(texto || '')
    .replace(/\u00A0/g, ' ')
    .replace(/(\d)\s+,\s*(\d{2})\b/g, '$1,$2');
  if (!bruto.trim()) return [];

  const anoPadrao = inferirAnoExtrato(bruto, referencia);
  const linhas = bruto
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const transacoes = [];
  let dataAtual = '';
  let secaoTipo = null; // 'CREDIT' | 'DEBIT' | null
  let pularProxValorSozinho = false;

  const registrarTransacao = (dataUso, corpoBruto, valores, tipoDefault) => {
    // Se houver 2+ colunas de moeda (ex.: Valor + Saldo), pega a penúltima (valor da transação)
    const escolhido = valores.length >= 2 ? valores[valores.length - 2] : valores[0];

    let descricao = corpoBruto.slice(0, escolhido.index).trim();
    if (!descricao) {
      descricao = corpoBruto.slice(escolhido.end).trim();
    }
    descricao = descricao.replace(/\s+[-–—|]+$/, '').replace(/^[-–—|]+\s+/, '').trim();
    if (!descricao) descricao = 'Movimentação bancária';

    const descNorm = normalizarTexto(descricao);
    if (REGEX_LINHA_SALDO.test(descNorm)) return false;

    const ehCredDesc = REGEX_CREDITO_DESC.test(descNorm) && !REGEX_DEBITO_DESC.test(descNorm);
    const ehDebDesc = REGEX_DEBITO_DESC.test(descNorm) && !REGEX_CREDITO_DESC.test(descNorm);

    let valor = escolhido.valor;
    let tipo = escolhido.sinalExplicito;
    // Prioridade: sinal explícito (+/- ou C/D) > palavra-chave explícita ("Recebida"/"Enviada") > seção > sinal numérico
    if (!tipo) {
      if (ehCredDesc) {
        tipo = 'CREDIT';
        valor = Math.abs(valor);
      } else if (ehDebDesc) {
        tipo = 'DEBIT';
        valor = -Math.abs(valor);
      } else if (tipoDefault === 'DEBIT') {
        tipo = 'DEBIT';
        valor = -Math.abs(valor);
      } else if (tipoDefault === 'CREDIT') {
        tipo = 'CREDIT';
        valor = Math.abs(valor);
      } else {
        tipo = valor < 0 ? 'DEBIT' : 'CREDIT';
      }
    }

    if (valor === 0) return false;

    transacoes.push({
      id: `pdf-${dataUso || 'semdata'}-${transacoes.length}`,
      data: dataUso,
      valor,
      descricao: descricao.slice(0, 180),
      tipo,
    });
    return true;
  };

  for (let i = 0; i < linhas.length; i += 1) {
    const linha = linhas[i];
    const cab = extrairDataInicioLinha(linha, anoPadrao);

    if (cab) {
      dataAtual = cab.data;
      secaoTipo = null;
      pularProxValorSozinho = false;
      const resto = cab.resto;
      const restoNorm = normalizarTexto(resto);

      if (!resto) continue;
      if (REGEX_SECAO_ENTRADAS.test(restoNorm)) {
        secaoTipo = 'CREDIT';
        if (extrairValoresDaLinha(resto).length === 0) pularProxValorSozinho = true;
        continue;
      }
      if (REGEX_SECAO_SAIDAS.test(restoNorm)) {
        secaoTipo = 'DEBIT';
        if (extrairValoresDaLinha(resto).length === 0) pularProxValorSozinho = true;
        continue;
      }
      if (REGEX_LINHA_SALDO.test(restoNorm)) {
        secaoTipo = null;
        if (extrairValoresDaLinha(resto).length === 0) pularProxValorSozinho = true;
        continue;
      }

      let corpo = resto;
      let valores = extrairValoresDaLinha(corpo);

      // Suporte a linha de continuação (quando o valor está na linha seguinte)
      if (valores.length === 0 && i + 1 < linhas.length) {
        const prox = linhas[i + 1];
        if (!extrairDataInicioLinha(prox, anoPadrao) && !REGEX_LINHA_SALDO.test(normalizarTexto(prox))) {
          if (extrairValoresDaLinha(prox).length > 0) {
            corpo = `${corpo} ${prox}`.trim();
            valores = extrairValoresDaLinha(corpo);
            i += 1;
          }
        }
      }

      if (valores.length > 0) {
        registrarTransacao(dataAtual, corpo, valores, null);
      }
      continue;
    }

    // Linhas sem data inicial (formato agrupado por data, ex.: Nubank PJ/PF, Inter, Cora)
    if (pularProxValorSozinho && REGEX_SO_MOEDA.test(linha)) {
      pularProxValorSozinho = false;
      continue;
    }
    pularProxValorSozinho = false;

    const linhaNorm = normalizarTexto(linha);
    if (REGEX_SECAO_ENTRADAS.test(linhaNorm)) {
      const dtMeio = extrairDataEmQualquerPosicao(linha, anoPadrao);
      if (dtMeio) dataAtual = dtMeio;
      secaoTipo = 'CREDIT';
      if (extrairValoresDaLinha(linha).length === 0) pularProxValorSozinho = true;
      continue;
    }
    if (REGEX_SECAO_SAIDAS.test(linhaNorm)) {
      const dtMeio = extrairDataEmQualquerPosicao(linha, anoPadrao);
      if (dtMeio) dataAtual = dtMeio;
      secaoTipo = 'DEBIT';
      if (extrairValoresDaLinha(linha).length === 0) pularProxValorSozinho = true;
      continue;
    }
    if (REGEX_LINHA_SALDO.test(linhaNorm)) {
      secaoTipo = null;
      if (extrairValoresDaLinha(linha).length === 0) pularProxValorSozinho = true;
      continue;
    }
    if (REGEX_RUIDO_PDF.test(linhaNorm)) {
      continue;
    }

    const ehExplicita = REGEX_CREDITO_DESC.test(linhaNorm) || REGEX_DEBITO_DESC.test(linhaNorm);
    const valoresSemData = extrairValoresDaLinha(linha);

    if (valoresSemData.length > 0 && (dataAtual || ehExplicita)) {
      registrarTransacao(dataAtual, linha, valoresSemData, secaoTipo);
      continue;
    }

    // Movimentações quebradas em 2 ou 3 linhas (ex.: Nubank "Transferência Recebida" / descrição / valor)
    if (valoresSemData.length === 0 && ehExplicita) {
      const partes = [linha];
      let achouOffset = 0;
      for (let off = 1; off <= 2 && i + off < linhas.length; off += 1) {
        const prox = linhas[i + off];
        if (extrairDataInicioLinha(prox, anoPadrao)) break;
        const proxNorm = normalizarTexto(prox);
        if (
          REGEX_SECAO_ENTRADAS.test(proxNorm) ||
          REGEX_SECAO_SAIDAS.test(proxNorm) ||
          REGEX_LINHA_SALDO.test(proxNorm) ||
          REGEX_RUIDO_PDF.test(proxNorm)
        ) {
          break;
        }
        if (REGEX_CREDITO_DESC.test(proxNorm) || REGEX_DEBITO_DESC.test(proxNorm)) {
          // Se a própria linha de continuação trouxer valor, só interrompe se for outro lançamento explícito sem valor
          if (extrairValoresDaLinha(prox).length === 0) break;
        }
        partes.push(prox);
        if (extrairValoresDaLinha(prox).length > 0) {
          achouOffset = off;
          break;
        }
      }
      if (achouOffset > 0) {
        const merged = partes.join(' ').trim();
        const valsMerged = extrairValoresDaLinha(merged);
        if (valsMerged.length > 0) {
          registrarTransacao(dataAtual, merged, valsMerged, secaoTipo);
          i += achouOffset;
          continue;
        }
      }
    }

    // Se a próxima linha for apenas o valor monetário (quebra de linha do Nubank), mescla e registra
    if (
      valoresSemData.length === 0 &&
      i + 1 < linhas.length &&
      REGEX_SO_MOEDA.test(linhas[i + 1]) &&
      (dataAtual || ehExplicita)
    ) {
      const prox = linhas[i + 1];
      if (extrairValoresDaLinha(prox).length > 0) {
        const merged = `${linha} ${prox}`.trim();
        registrarTransacao(dataAtual, merged, extrairValoresDaLinha(merged), secaoTipo);
        i += 1;
        continue;
      }
    }

    if (dataAtual && transacoes.length > 0 && transacoes[transacoes.length - 1].data === dataAtual) {
      // Anexa continuação da descrição (CNPJ, banco, agência/conta)
      const ultima = transacoes[transacoes.length - 1];
      if (ultima.descricao.length < 180) {
        ultima.descricao = `${ultima.descricao} ${linha}`.replace(/\s+/g, ' ').trim().slice(0, 180);
      }
    }
  }

  return transacoes;
}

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
 * Casa transações do extrato bancário com despesas em aberto (`conciliados`)
 * e também identifica transações que já correspondem a despesas liquidadas (`jaConciliados`).
 */
function buscarMelhorCombinacao(valorTx, pool, tolerancia, refDataTx) {
  const alvoCents = Math.round(valorTx * 100);
  const tolCents = Math.round(tolerancia * 100);

  const candidatos = pool
    .map((d) => ({ d, cents: Math.round((Number(d.valor) || 0) * 100) }))
    .filter((x) => x.cents > 0 && x.cents < alvoCents - tolCents)
    .sort((a, b) => b.cents - a.cents)
    .slice(0, 28);

  if (candidatos.length < 2) return null;

  const n = candidatos.length;
  // Soma de sufixo para poda rápida
  const sufixoMax = new Array(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    sufixoMax[i] = sufixoMax[i + 1] + candidatos[i].cents;
  }

  let melhor = null;
  const atual = [];

  const avaliar = () => {
    const k = atual.length;
    const empresas = new Set(
      atual.map((d) => normalizarTexto(d.empresa_nome || d.tomador_razao || '')).filter(Boolean),
    );
    const todasMesmoCliente = empresas.size === 1;

    const progs = new Set(
      atual.map((d) => String(d.data_programada || '').slice(0, 10)).filter(Boolean),
    );
    const todasMesmaProg = progs.size === 1 && atual.every((d) => Boolean(d.data_programada));

    let score = 0;
    const labels = atual.map((d) => (d.numero_documento ? `ND ${d.numero_documento.replace(/^0+/, '') || d.numero_documento}` : (d.titulo || '').slice(0, 18)));
    const motivos = [`Soma de ${k} lançamentos (${labels.join(' + ')})`];
    if (todasMesmoCliente) {
      score += 30;
      motivos.push('Mesmo cliente');
    }
    if (todasMesmaProg) {
      score += 20;
      motivos.push('Mesma programação');
    }
    const bonusTamanho = k === 2 ? 12 : k === 3 ? 6 : 0;
    const rankScore = score + bonusTamanho;

    let minDiff = 9999;
    for (const d of atual) {
      const diff = diffDiasAbs(refDataTx, d.data_programada || d.data_vencimento || d.data_lancamento || '');
      if (diff < minDiff) minDiff = diff;
    }

    if (
      !melhor ||
      rankScore > melhor.rankScore ||
      (rankScore === melhor.rankScore && minDiff < melhor.minDiff)
    ) {
      melhor = {
        despesas: [...atual],
        score,
        rankScore,
        minDiff,
        motivos,
      };
    }
  };

  const dfs = (startIdx, soma) => {
    if (atual.length >= 2 && Math.abs(soma - alvoCents) <= tolCents) {
      avaliar();
    }
    if (atual.length === 4 || startIdx >= n) return;
    if (soma + sufixoMax[startIdx] < alvoCents - tolCents) return;

    for (let i = startIdx; i < n; i += 1) {
      const c = candidatos[i];
      if (soma + c.cents > alvoCents + tolCents) continue;
      atual.push(c.d);
      dfs(i + 1, soma + c.cents);
      atual.pop();
    }
  };

  dfs(0, 0);
  return melhor;
}

function conciliarDirecao(
  transacoes = [],
  despesas = [],
  { direcao = 'a_receber', tolerancia = 0.05 } = {},
) {
  const abertasTodas = (despesas || []).filter((d) => {
    if (!d) return false;
    if (d.status === 'recebido' || d.status === 'cancelado') return false;
    const dirDesp = d.direcao === 'a_pagar' ? 'a_pagar' : 'a_receber';
    return dirDesp === direcao;
  });

  const abertas = abertasTodas.filter((d) => (Number(d.valor) || 0) > 0);
  const abertasZeradas = abertasTodas.filter((d) => (Number(d.valor) || 0) === 0);

  const recebidas = (despesas || []).filter((d) => {
    if (!d || d.status !== 'recebido') return false;
    const dirDesp = d.direcao === 'a_pagar' ? 'a_pagar' : 'a_receber';
    if (dirDesp !== direcao) return false;
    return (Number(d.valor_recebido) || Number(d.valor) || 0) > 0;
  });

  const txsFiltradas = (transacoes || []).filter((t) => {
    if (!t || !Number.isFinite(t.valor) || t.valor === 0) return false;
    return direcao === 'a_receber' ? t.valor > 0 : t.valor < 0;
  });

  const pontuarCandidato = (tx, d, valorAlvo, qtdCompativeis, incluirProximidadeData = false) => {
    const descNorm = normalizarTexto(tx.descricao);
    const descDig = soDigitos(tx.descricao);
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

    if (qtdCompativeis === 1) {
      score += 20;
      motivos.push(incluirProximidadeData ? 'Valor único confirmado' : 'Valor único em aberto');
    }

    const refData = incluirProximidadeData
      ? (d.data_recebimento || d.data_programada || d.data_vencimento || d.data_lancamento || '')
      : (d.data_programada || d.data_vencimento || d.data_lancamento || '');
    const diffDias = diffDiasAbs(tx.data, refData);

    if (incluirProximidadeData && diffDias <= 5) {
      score += 15;
      motivos.push('Data próxima');
    }

    return {
      score,
      diffDias,
      valorAlvo,
      motivos: motivos.length > 0 ? motivos : ['Valor exato'],
    };
  };

  // Passada 1: despesas em aberto (1-para-1, prontas para baixa)
  const candidatos = [];
  for (let ti = 0; ti < txsFiltradas.length; ti += 1) {
    const tx = txsFiltradas[ti];
    const valorTx = Math.abs(tx.valor);
    const compativeis = abertas.filter((d) => Math.abs((Number(d.valor) || 0) - valorTx) <= tolerancia);
    if (compativeis.length === 0) continue;

    for (const d of compativeis) {
      const p = pontuarCandidato(tx, d, Number(d.valor) || 0, compativeis.length, false);
      candidatos.push({
        txIdx: ti,
        tx,
        despesa: d,
        score: p.score,
        diffDias: p.diffDias,
        motivos: p.motivos,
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
      despesas: [c.despesa],
      ehLote: false,
      score: c.score,
      confianca: c.score >= 20 ? 'alta' : 'media',
      motivos: c.motivos,
    });
  }

  // Passada 1.5: combinação (lote de 2 a 4 despesas em aberto somando o valor da transação)
  for (let ti = 0; ti < txsFiltradas.length; ti += 1) {
    if (txsUsadas.has(ti)) continue;
    const tx = txsFiltradas[ti];
    const pool = abertas.filter((d) => !despUsadas.has(d.id));
    const combo = buscarMelhorCombinacao(Math.abs(tx.valor), pool, tolerancia, tx.data);
    if (!combo) continue;

    txsUsadas.add(ti);
    for (const d of combo.despesas) {
      despUsadas.add(d.id);
    }
    conciliados.push({
      transacao: tx,
      despesa: combo.despesas[0],
      despesas: combo.despesas,
      ehLote: true,
      score: combo.score,
      confianca: combo.score >= 20 ? 'alta' : 'media',
      motivos: combo.motivos,
    });
  }

  // Passada 1.6: despesas em aberto com valor === 0 cujo número de documento (>= 4 dígitos) aparece na descrição
  if (abertasZeradas.length > 0) {
    for (let ti = 0; ti < txsFiltradas.length; ti += 1) {
      if (txsUsadas.has(ti)) continue;
      const tx = txsFiltradas[ti];
      const descNorm = normalizarTexto(tx.descricao);
      const descDig = soDigitos(tx.descricao);
      const hit = abertasZeradas.find((d) => {
        if (despUsadas.has(d.id)) return false;
        const docDig = soDigitos(d.numero_documento);
        const docSemZeros = docDig.replace(/^0+/, '') || docDig;
        return docSemZeros.length >= 4 && (descDig.includes(docSemZeros) || descNorm.includes(docSemZeros));
      });
      if (!hit) continue;
      txsUsadas.add(ti);
      despUsadas.add(hit.id);
      conciliados.push({
        transacao: tx,
        despesa: hit,
        despesas: [hit],
        ehLote: false,
        score: 35,
        confianca: 'media',
        motivos: [`Doc. ${hit.numero_documento} (valor em aberto zerado)`],
      });
    }
  }

  // Passada 2: transações restantes vs despesas já recebidas/conciliadas
  const candRecebidas = [];
  for (let ti = 0; ti < txsFiltradas.length; ti += 1) {
    if (txsUsadas.has(ti)) continue;
    const tx = txsFiltradas[ti];
    const valorTx = Math.abs(tx.valor);
    const compativeis = recebidas.filter((d) => {
      const valRec = Number(d.valor_recebido) || Number(d.valor) || 0;
      return Math.abs(valRec - valorTx) <= tolerancia;
    });
    if (compativeis.length === 0) continue;

    for (const d of compativeis) {
      const valRec = Number(d.valor_recebido) || Number(d.valor) || 0;
      const p = pontuarCandidato(tx, d, valRec, compativeis.length, true);
      candRecebidas.push({
        txIdx: ti,
        tx,
        despesa: d,
        score: p.score,
        diffDias: p.diffDias,
        motivos: p.motivos,
      });
    }
  }

  candRecebidas.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.diffDias - b.diffDias;
  });

  const recUsadas = new Set();
  const jaConciliados = [];

  for (const c of candRecebidas) {
    if (txsUsadas.has(c.txIdx) || recUsadas.has(c.despesa.id)) continue;
    txsUsadas.add(c.txIdx);
    recUsadas.add(c.despesa.id);
    jaConciliados.push({
      transacao: c.tx,
      despesa: c.despesa,
      score: c.score,
      confianca: c.score >= 20 ? 'alta' : 'media',
      motivos: c.motivos,
      jaRecebido: true,
    });
  }

  const semMatch = txsFiltradas.filter((_, idx) => !txsUsadas.has(idx));
  const totalValorSugerido = conciliados.reduce((acc, item) => acc + Math.abs(item.transacao.valor), 0);
  const totalValorJaConciliado = jaConciliados.reduce((acc, item) => acc + Math.abs(item.transacao.valor), 0);

  return {
    conciliados,
    jaConciliados,
    semMatch,
    totalTransacoes: txsFiltradas.length,
    totalValorSugerido,
    totalValorJaConciliado,
  };
}

/**
 * Casa transações do extrato bancário com despesas em aberto (`conciliados`)
 * — incluindo lotes de 2 a 4 despesas e despesas zeradas por documento —
 * e também identifica transações que já correspondem a despesas liquidadas (`jaConciliados`).
 * Suporta `direcao`: `'a_receber'`, `'a_pagar'` ou `'todos'`.
 */
export function conciliarExtratoComDespesas(
  transacoes = [],
  despesas = [],
  { direcao = 'a_receber', tolerancia = 0.05 } = {},
) {
  if (direcao !== 'todos') {
    return conciliarDirecao(transacoes, despesas, { direcao, tolerancia });
  }

  const ordemTx = new Map();
  (transacoes || []).forEach((tx, idx) => {
    if (tx && !ordemTx.has(tx)) ordemTx.set(tx, idx);
  });
  const porOrdemTx = (a, b) => (ordemTx.get(a.transacao || a) ?? 999999) - (ordemTx.get(b.transacao || b) ?? 999999);

  const rec = conciliarDirecao(transacoes, despesas, { direcao: 'a_receber', tolerancia });
  const pag = conciliarDirecao(transacoes, despesas, { direcao: 'a_pagar', tolerancia });

  const conciliados = [...rec.conciliados, ...pag.conciliados].sort(porOrdemTx);
  const jaConciliados = [...rec.jaConciliados, ...pag.jaConciliados].sort(porOrdemTx);
  const semMatch = [...rec.semMatch, ...pag.semMatch].sort(porOrdemTx);

  return {
    conciliados,
    jaConciliados,
    semMatch,
    totalTransacoes: rec.totalTransacoes + pag.totalTransacoes,
    totalValorSugerido: rec.totalValorSugerido + pag.totalValorSugerido,
    totalValorJaConciliado: rec.totalValorJaConciliado + pag.totalValorJaConciliado,
  };
}
