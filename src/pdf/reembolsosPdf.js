import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { DEFAULT_CARIMBO } from './defaultCarimbo';
import { formatarMoeda } from '../lib/mandabem';

export const TIPOS_DESPESA_SPAR = [
  'Combustível',
  'Estacionamento',
  'Material de trabalho',
  'Outras despesas',
  'Pedágio',
  'Refeições',
  'Táxi',
];

export const TOMADORES_PADRAO = [
  {
    id: 'sb-monique',
    label: 'WELLA — Monique Alves (SB Serviços Temp.)',
    cliente: 'WELLA',
    cidade: 'FORTALEZA',
    gestor: '',
    razaoSocial: 'SB SERVICOS TEMP. LTDA',
    cnpj: '02.859.937/0001-42',
    endereco: 'Av. Brig. Faria Lima, 2369 Conj 1102 Sala 02 - Jardim Paulistano - São Paulo/SP CEP: 01452-922',
    contato: 'Monique Alves | Analista sênior',
    telefone: '',
    email: 'nsantana@evertrade.com.br',
    sparEmpresa: 'temporarios',
    documentoPadrao: 'spar',
  },
  {
    id: 'sb-thiago',
    label: 'TIROLEZ — Thiago Favacho (SB Serviços Temp.)',
    cliente: 'TIROLEZ',
    cidade: 'FORTALEZA',
    gestor: '',
    razaoSocial: 'SB SERVICOS TEMP. LTDA',
    cnpj: '02.859.937/0001-42',
    endereco: 'Ever Promo Sb Serviços Temp. LTDA - Av. Brig. Faria Lima, 2369 Conj 1102 Sala 02 - Jardim Paulistano - São Paulo/SP CEP: 01452-922',
    contato: 'Thiago Favacho | Analista Operacional',
    telefone: '11 9 3498-0779',
    email: 'trozario@evertrade.com.br',
    sparEmpresa: 'temporarios',
    documentoPadrao: 'spar',
  },
  {
    id: 'pop-trade',
    label: 'POP TRADE — Barbara Carvalho',
    cliente: 'POP TRADE',
    cidade: 'SAO PAULO',
    gestor: '',
    razaoSocial: 'POP TRADE MARKETING E CONSULTORIA LTDA',
    cnpj: '07.272.350/0001-56',
    endereco: 'Rua Luis Correa de Melo, 92 - Andar 26 Vila Cruzeiro - São Paulo/SP CEP: 04726-220',
    contato: 'Barbara Carvalho | RH Atende',
    telefone: '21 97482-6253',
    email: '',
    sparEmpresa: 'temporarios',
    documentoPadrao: 'nd',
  },
];

function txt(v, max = 200) {
  return String(v ?? '')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function quebrarLinhas(texto, maxChars) {
  const limpo = txt(texto, 1000);
  if (!limpo) return [''];
  const palavras = limpo.split(' ');
  const linhas = [];
  let atual = '';
  for (const p of palavras) {
    const prox = atual ? `${atual} ${p}` : p;
    if (prox.length <= maxChars) {
      atual = prox;
    } else {
      if (atual) linhas.push(atual);
      atual = p.length > maxChars ? p.slice(0, maxChars) : p;
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

async function embutirCarimbo(pdf) {
  try {
    const base64 = DEFAULT_CARIMBO.split(',')[1];
    if (!base64) return null;
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return await pdf.embedPng(bytes);
  } catch {
    return null;
  }
}

/**
 * Gera o PDF no modelo "RECIBO DE REEMBOLSO DE DESPESAS EXTRAS" (layout Tarhget).
 */
export async function gerarPdfReciboTarhget(dados) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fontSerifBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const carimboImg = await embutirCarimbo(pdf);

  const W = 595.28;
  const H = 841.89;
  const M = 36;
  const page = pdf.addPage([W, H]);

  const vinho = rgb(0.45, 0.11, 0.15);
  const azulEscuro = rgb(0.08, 0.2, 0.42);
  const vermelho = rgb(0.75, 0.12, 0.12);
  const texto = rgb(0.12, 0.14, 0.18);
  const suave = rgb(0.38, 0.42, 0.48);
  const fundoSuave = rgb(0.96, 0.96, 0.97);
  const fundoCreme = rgb(0.97, 0.96, 0.88);
  const borda = rgb(0.72, 0.75, 0.8);

  // Marca TARHGET oficial (círculo + T serifado vetorial + wordmark serifado)
  const cx = M + 52;
  const cy = H - 62;
  page.drawCircle({ x: cx, y: cy, size: 22, borderColor: vinho, borderWidth: 2 });
  page.drawText('T', { x: cx - 10, y: cy - 11, size: 30, font: fontSerifBold, color: vinho });
  page.drawText('TARHGET', { x: M + 8, y: H - 104, size: 18, font: fontSerifBold, color: vinho });
  page.drawText('Rua Livio Barreto, N 30 - Joaquim Tavora', { x: M, y: H - 122, size: 8, font, color: texto });
  page.drawText('Fortaleza/CE - CEP: 60.130-110', { x: M, y: H - 133, size: 8, font, color: texto });
  page.drawText('Contato: Luciano.milfont@tarhgetfortaleza.com.br', { x: M, y: H - 144, size: 8, font, color: texto });

  // Bloco direito do cabeçalho
  const boxX = 232;
  const boxW = W - M - boxX;
  page.drawRectangle({ x: boxX, y: H - 150, width: boxW, height: 114, color: fundoSuave });

  page.drawText('RECIBO DE REEMBOLSO DE DESPESAS EXTRAS', {
    x: boxX + 16,
    y: H - 54,
    size: 11,
    font: fontBold,
    color: azulEscuro,
  });
  page.drawText(`N ${txt(dados.numeroRecibo || '0000001', 20)}`, {
    x: boxX + 112,
    y: H - 69,
    size: 10.5,
    font: fontBold,
    color: vermelho,
  });
  page.drawText(`DATA DA EMISSAO: ${txt(dados.dataEmissao || '', 20)}`, {
    x: boxX + 68,
    y: H - 84,
    size: 10,
    font: fontBold,
    color: vermelho,
  });
  page.drawText('TARHGET LOG CONSULTORIA E SERVICOS LTDA', {
    x: boxX + 12,
    y: H - 102,
    size: 8.2,
    font: fontBold,
    color: suave,
  });
  page.drawText('C.N.P.J. 28.037.608/0001-00 | INSCR. EST.: Isento', {
    x: boxX + 12,
    y: H - 113,
    size: 7.8,
    font,
    color: suave,
  });
  page.drawText('INSCR. MUNIC.: 0471974-3 | NATUREZA DA OP.: 17.02 / 821130001', {
    x: boxX + 12,
    y: H - 124,
    size: 7.8,
    font,
    color: suave,
  });
  page.drawText('DADOS PARA PAGAMENTO:', {
    x: boxX + 12,
    y: H - 137,
    size: 8.2,
    font: fontBold,
    color: texto,
  });
  page.drawText('BANCO: NUBANK | AGENCIA: 0001 | CONTA CORRENTE: 854654457-5', {
    x: boxX + 12,
    y: H - 147,
    size: 7.5,
    font: fontBold,
    color: texto,
  });

  // Faixa JOB / COMPETÊNCIA
  let y = H - 178;
  page.drawRectangle({ x: M, y: y - 8, width: W - M * 2, height: 24, color: fundoCreme });
  const faixaJob = txt(
    `JOB - ${dados.cliente || 'CLIENTE'} - ${dados.cidade || 'FORTALEZA'} | COMPETENCIA ${dados.competencia || ''}`,
    90,
  ).toUpperCase();
  page.drawText(faixaJob, { x: M + 48, y, size: 10.5, font: fontBold, color: texto });

  // Bloco Tomador (3 colunas)
  y -= 28;
  page.drawText('RAZAO SOCIAL:', { x: M, y, size: 8.5, font: fontBold, color: texto });
  page.drawText('BAIRRO / ESTADO:', { x: M + 150, y, size: 8.5, font: fontBold, color: texto });
  page.drawText('CONTATO/RESPONSAVEL:', { x: M + 350, y, size: 8.5, font: fontBold, color: texto });

  const col1 = [txt(dados.tomadorRazaoSocial, 32), dados.tomadorCnpj ? `CNPJ: ${txt(dados.tomadorCnpj, 24)}` : ''];
  const col2 = quebrarLinhas(dados.tomadorEndereco, 34).slice(0, 4);
  const col3 = [
    txt(dados.tomadorContato, 34),
    dados.tomadorTelefone ? `Contato: ${txt(dados.tomadorTelefone, 24)}` : '',
    dados.tomadorEmail ? `E-mail: ${txt(dados.tomadorEmail, 34)}` : '',
  ].filter(Boolean);

  for (let i = 0; i < 4; i += 1) {
    const yy = y - 13 - i * 11;
    if (col1[i]) page.drawText(col1[i], { x: M, y: yy, size: 8, font, color: texto });
    if (col2[i]) page.drawText(col2[i], { x: M + 150, y: yy, size: 8, font, color: texto });
    if (col3[i]) page.drawText(col3[i], { x: M + 350, y: yy, size: 8, font, color: texto });
  }

  // Faixa de separação
  y -= 66;
  page.drawRectangle({ x: M, y, width: W - M * 2, height: 14, color: fundoCreme });

  // Cabeçalho tabela de itens
  y -= 18;
  page.drawRectangle({ x: M, y: y - 6, width: W - M * 2, height: 22, color: fundoSuave });
  page.drawText('QTD', { x: M + 8, y, size: 8.5, font: fontBold, color: texto });
  page.drawText('DESCRICAO DA DESPESA', { x: M + 80, y, size: 8.5, font: fontBold, color: texto });
  page.drawText('VALOR UNIT.', { x: W - M - 135, y, size: 8.5, font: fontBold, color: texto });
  page.drawText('V. TOTAL', { x: W - M - 60, y, size: 8.5, font: fontBold, color: texto });

  y -= 24;
  let totalGeral = 0;
  const itens = Array.isArray(dados.itens) && dados.itens.length > 0 ? dados.itens : [];

  for (const item of itens) {
    const qtd = Number(item.qtd) || 1;
    const unit = Number(item.valorUnit) || 0;
    const subtotal = qtd * unit;
    totalGeral += subtotal;

    const linhasDesc = quebrarLinhas(item.descricao || item.job || 'Despesa operacional', 52);
    page.drawText(String(qtd), { x: M + 14, y, size: 9, font, color: texto });
    page.drawText(formatarMoeda(unit), { x: W - M - 135, y, size: 9, font, color: texto });
    page.drawText(formatarMoeda(subtotal), { x: W - M - 64, y, size: 9, font: fontBold, color: texto });

    for (let li = 0; li < linhasDesc.length; li += 1) {
      page.drawText(linhasDesc[li], {
        x: M + 48,
        y: y - li * 12,
        size: 9,
        font: li === 0 ? fontBold : font,
        color: texto,
      });
    }

    y -= Math.max(22, linhasDesc.length * 12 + 10);
    page.drawLine({ start: { x: M, y: y + 6 }, end: { x: W - M, y: y + 6 }, thickness: 0.7, color: borda });
    if (y < 230) break;
  }

  // Total e vencimento
  const rodapeY = 205;
  page.drawLine({ start: { x: M, y: rodapeY + 26 }, end: { x: W - M, y: rodapeY + 26 }, thickness: 0.6, color: borda });
  page.drawText('Recibo para fins exclusivos de comprovacao e reembolso de despesas operacionais.', {
    x: M,
    y: rodapeY + 8,
    size: 8,
    font,
    color: suave,
  });

  page.drawRectangle({ x: W - M - 165, y: rodapeY, width: 165, height: 22, color: fundoSuave });
  page.drawText('TOTAL', { x: W - M - 155, y: rodapeY + 7, size: 9.5, font: fontBold, color: texto });
  page.drawText(formatarMoeda(totalGeral), { x: W - M - 72, y: rodapeY + 7, size: 10.5, font: fontBold, color: texto });

  page.drawRectangle({ x: M, y: rodapeY - 34, width: W - M * 2, height: 22, color: fundoCreme });
  const venc = dados.vencimento ? txt(dados.vencimento, 20) : '____/____/_______';
  page.drawText(`VENCIMENTO / DATA DO REEMBOLSO:   ${venc}`, {
    x: M + 150,
    y: rodapeY - 26,
    size: 9.5,
    font: fontBold,
    color: texto,
  });

  // Recibo e Carimbo
  page.drawText('RECIBO DE REEMBOLSO', { x: M, y: rodapeY - 62, size: 8.5, font: fontBold, color: texto });
  page.drawText('Declaro(amos) que recebemos a importancia', { x: M, y: rodapeY - 82, size: 9.5, font, color: texto });
  page.drawText('descrita neste recibo referente ao reembolso das', { x: M, y: rodapeY - 95, size: 9.5, font, color: texto });
  page.drawText('despesas listadas.', { x: M, y: rodapeY - 108, size: 9.5, font, color: texto });

  page.drawText('CARIMBO E ASSINATURA DO RECEBEDOR', { x: W - M - 210, y: rodapeY - 62, size: 8.5, font: fontBold, color: texto });
  if (carimboImg) {
    page.drawImage(carimboImg, {
      x: W - M - 195,
      y: rodapeY - 148,
      width: 160,
      height: 80,
    });
  }

  return pdf.save();
}

/**
 * Gera o PDF no modelo "FORMULÁRIO DE REEMBOLSO DE DESPESAS E PRESTAÇÃO DE CONTAS" (layout SPAR Brasil).
 */
export async function gerarPdfFormularioSpar(dados) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fontObliqueBold = await pdf.embedFont(StandardFonts.HelveticaBoldOblique);
  const carimboImg = await embutirCarimbo(pdf);

  const W = 595.28;
  const H = 841.89;
  const M = 30;
  const larguraUtil = W - M * 2;
  const page = pdf.addPage([W, H]);

  const azulSpar = rgb(0.08, 0.22, 0.48);
  const azulLogo = rgb(0.11, 0.27, 0.58);
  const texto = rgb(0.1, 0.12, 0.16);
  const branco = rgb(1, 1, 1);
  const cinza = rgb(0.93, 0.94, 0.96);

  const desenharCaixa = (x, yBottom, w, h, fill) => {
    if (fill) {
      page.drawRectangle({ x, y: yBottom, width: w, height: h, color: fill });
    }
    page.drawLine({ start: { x, y: yBottom }, end: { x: x + w, y: yBottom }, thickness: 0.75, color: texto });
    page.drawLine({ start: { x, y: yBottom + h }, end: { x: x + w, y: yBottom + h }, thickness: 0.75, color: texto });
    page.drawLine({ start: { x, y: yBottom }, end: { x, y: yBottom + h }, thickness: 0.75, color: texto });
    page.drawLine({ start: { x: x + w, y: yBottom }, end: { x: x + w, y: yBottom + h }, thickness: 0.75, color: texto });
  };

  // Cabeçalho principal
  let y = H - 30;
  desenharCaixa(M, y - 34, larguraUtil, 34, azulSpar);
  page.drawRectangle({ x: M + 4, y: y - 30, width: 82, height: 26, color: branco });
  page.drawText('SPAR', { x: M + 12, y: y - 19, size: 16, font: fontObliqueBold, color: azulLogo });
  page.drawText('BRASIL', { x: M + 13, y: y - 27, size: 6.5, font: fontObliqueBold, color: azulLogo });
  page.drawText('FORMULARIO DE REEMBOLSO DE DESPESAS E PRESTACAO DE CONTAS', {
    x: M + 98,
    y: y - 21,
    size: 10.5,
    font: fontBold,
    color: branco,
  });

  // Faixa Empresa / Tipo de Custo
  y -= 42;
  const meio = M + 205;
  desenharCaixa(M, y - 16, 205, 16, azulSpar);
  desenharCaixa(meio, y - 16, larguraUtil - 205, 16, azulSpar);
  page.drawText('Empresa', { x: M + 80, y: y - 11, size: 8.5, font: fontBold, color: branco });
  page.drawText('Tipo de Custo', { x: meio + 125, y: y - 11, size: 8.5, font: fontBold, color: branco });

  y -= 16;
  desenharCaixa(M, y - 18, 205, 18);
  desenharCaixa(meio, y - 18, larguraUtil - 205, 18);

  const empMarca = dados.sparEmpresa === 'ltda' ? 'ltda' : 'temporarios';
  const check = (ativo) => (ativo ? '[X]' : '[ ]');
  page.drawText(`${check(empMarca === 'ltda')} Spar Brasil Servicos Ltda`, { x: M + 6, y: y - 12, size: 6.2, font, color: texto });
  page.drawText(`${check(empMarca === 'temporarios')} Spar Brasil Servicos Temp.`, { x: M + 104, y: y - 12, size: 6.2, font, color: texto });

  const tiposCusto = dados.tiposCusto || {
    administrativo: true,
    faturadoOrcamento: true,
    clienteFaturavel: true,
    clienteNaoFaturavel: false,
  };
  page.drawText(`${check(tiposCusto.administrativo)} Administrativo`, { x: meio + 6, y: y - 12, size: 6.2, font, color: texto });
  page.drawText(`${check(tiposCusto.faturadoOrcamento)} Faturado orc.`, { x: meio + 84, y: y - 12, size: 6.2, font, color: texto });
  page.drawText(`${check(tiposCusto.clienteFaturavel)} Cliente Faturavel`, { x: meio + 162, y: y - 12, size: 6.2, font, color: texto });
  page.drawText(`${check(tiposCusto.clienteNaoFaturavel)} Nao-Faturavel`, { x: meio + 250, y: y - 12, size: 6.2, font, color: texto });

  // Solicitante / CPF / Função / Data / Gestor
  y -= 24;
  const linhaCampo = (rotulo1, val1, rotulo2, val2, yy) => {
    desenharCaixa(M, yy - 14, 74, 14);
    desenharCaixa(M + 74, yy - 14, 170, 14);
    desenharCaixa(M + 244, yy - 14, 74, 14);
    desenharCaixa(M + 318, yy - 14, larguraUtil - 318, 14);
    page.drawText(rotulo1, { x: M + 4, y: yy - 10, size: 6.8, font: fontBold, color: texto });
    page.drawText(txt(val1, 42), { x: M + 78, y: yy - 10, size: 6.8, font, color: texto });
    page.drawText(rotulo2, { x: M + 248, y: yy - 10, size: 6.8, font: fontBold, color: texto });
    page.drawText(txt(val2, 42), { x: M + 322, y: yy - 10, size: 6.8, font, color: texto });
  };

  linhaCampo('SOLICITANTE', 'TARHGET LOG CONSULTORIA E SERVICOS LTDA', 'CPF / CNPJ', '28.037.608/0001-00', y);
  linhaCampo('FUNCAO', 'COLIGADA', 'DATA', dados.dataEmissao || '', y - 14);
  linhaCampo('GESTOR', dados.gestor || '', '', '', y - 28);

  // Tabela de despesas
  y -= 48;
  const cols = [
    { label: 'DATA', x: M, w: 54 },
    { label: 'CLIENTE', x: M + 54, w: 58 },
    { label: 'JOB', x: M + 112, w: 74 },
    { label: 'DESCRICAO DA DESPESA', x: M + 186, w: 196 },
    { label: 'TIPO DE DESPESA', x: M + 382, w: 85 },
    { label: 'TOTAL', x: M + 467, w: larguraUtil - 467 },
  ];

  for (const c of cols) {
    desenharCaixa(c.x, y - 16, c.w, 16, azulSpar);
    page.drawText(c.label, { x: c.x + 4, y: y - 11, size: 6.8, font: fontBold, color: branco });
  }
  y -= 16;

  const itens = Array.isArray(dados.itens) ? dados.itens : [];
  const totaisPorTipo = new Map(TIPOS_DESPESA_SPAR.map((t) => [t, 0]));
  let totalGeral = 0;

  // Renderiza os itens + completa com linhas em branco até fechar a altura fixa da tabela
  const minimoLinhas = 10;
  const totalLinhas = Math.max(minimoLinhas, itens.length);

  for (let i = 0; i < totalLinhas; i += 1) {
    const item = itens[i];
    const descLinhas = item ? quebrarLinhas(item.descricao || '', 44) : [''];
    const altLinha = item ? Math.max(18, descLinhas.length * 10 + 8) : 16;
    if (y - altLinha < 210) break;

    for (const c of cols) {
      desenharCaixa(c.x, y - altLinha, c.w, altLinha);
    }

    if (item) {
      const subtotal = (Number(item.qtd) || 1) * (Number(item.valorUnit) || 0);
      totalGeral += subtotal;
      const tipo = TIPOS_DESPESA_SPAR.includes(item.tipoDespesa) ? item.tipoDespesa : 'Outras despesas';
      totaisPorTipo.set(tipo, (totaisPorTipo.get(tipo) || 0) + subtotal);

      page.drawText(txt(item.data || dados.dataEmissao || '', 12), { x: cols[0].x + 4, y: y - 11, size: 6.8, font, color: texto });
      page.drawText(txt(dados.cliente || '', 14), { x: cols[1].x + 4, y: y - 11, size: 6.8, font, color: texto });
      page.drawText(txt(item.job || dados.job || 'REEMBOLSO', 16), { x: cols[2].x + 4, y: y - 11, size: 6.8, font, color: texto });
      for (let li = 0; li < descLinhas.length; li += 1) {
        page.drawText(descLinhas[li], { x: cols[3].x + 4, y: y - 11 - li * 10, size: 6.8, font, color: texto });
      }
      page.drawText(txt(tipo, 20), { x: cols[4].x + 4, y: y - 11, size: 6.8, font, color: texto });
      page.drawText(formatarMoeda(subtotal), { x: cols[5].x + 4, y: y - 11, size: 7, font: fontBold, color: texto });
    }
    y -= altLinha;
  }

  // Linha TOTAL
  desenharCaixa(M, y - 16, larguraUtil, 16, azulSpar);
  page.drawText('TOTAL', { x: cols[4].x + 14, y: y - 11, size: 8, font: fontBold, color: branco });
  page.drawText(formatarMoeda(totalGeral), { x: cols[5].x + 4, y: y - 11, size: 8, font: fontBold, color: branco });

  // Rodapé em 3 colunas (Assinatura | Resumo por Tipo | Resumo + Logo SPAR)
  const fy = y - 24;
  const colEsqW = 165;
  const colMidW = 155;
  const colDirW = larguraUtil - colEsqW - colMidW;

  // Esquerda: Carimbo + Solicitante + Gestor
  desenharCaixa(M, fy - 140, colEsqW, 140);
  if (carimboImg) {
    page.drawImage(carimboImg, { x: M + 28, y: fy - 58, width: 108, height: 54 });
  }
  page.drawText('TARHGET LOG CONSULTORIA E SERVICOS LTDA', { x: M + 8, y: fy - 66, size: 6.2, font: fontBold, color: texto });
  page.drawText('Solicitante', { x: M + 65, y: fy - 76, size: 6, font, color: texto });
  page.drawLine({ start: { x: M + 20, y: fy - 96 }, end: { x: M + colEsqW - 20, y: fy - 96 }, thickness: 0.6, color: texto });
  page.drawText('GESTOR', { x: M + 68, y: fy - 105, size: 6, font, color: texto });
  page.drawText('Declaro que as despesas acima foram incorridas a servico da empresa', {
    x: M + 6,
    y: fy - 134,
    size: 4.8,
    font,
    color: texto,
  });

  // Centro: Tabela Tipo de Despesa
  const mx = M + colEsqW;
  desenharCaixa(mx, fy - 20, colMidW, 20, azulSpar);
  page.drawText('TIPO DE DESPESA', { x: mx + 10, y: fy - 13, size: 7, font: fontBold, color: branco });
  page.drawText('VALOR', { x: mx + 115, y: fy - 13, size: 7, font: fontBold, color: branco });

  TIPOS_DESPESA_SPAR.forEach((tipo, idx) => {
    const ry = fy - 20 - (idx + 1) * 17;
    desenharCaixa(mx, ry, 98, 17);
    desenharCaixa(mx + 98, ry, colMidW - 98, 17);
    page.drawText(txt(tipo, 22), { x: mx + 4, y: ry + 5, size: 6.8, font, color: texto });
    const v = totaisPorTipo.get(tipo) || 0;
    page.drawText(v > 0 ? formatarMoeda(v) : 'R$  -', { x: mx + 102, y: ry + 5, size: 6.8, font: v > 0 ? fontBold : font, color: texto });
  });

  // Direita: Resumo + Logo SPAR
  const dx = mx + colMidW;
  desenharCaixa(dx, fy - 14, colDirW, 14, azulSpar);
  page.drawText('Resumo', { x: dx + 85, y: fy - 10, size: 7.5, font: fontBold, color: branco });

  const adiantado = Number(dados.importanciaAdiantada) || 0;
  const saldo = totalGeral - adiantado;
  const linhasResumo = [
    ['Reembolso', formatarMoeda(totalGeral)],
    ['Importancia adiantada', adiantado > 0 ? formatarMoeda(adiantado) : ''],
    ['A MEU FAVOR:', saldo >= 0 ? formatarMoeda(saldo) : ''],
    ['A FAVOR DA EMPRESA:', saldo < 0 ? formatarMoeda(Math.abs(saldo)) : ''],
  ];
  linhasResumo.forEach(([rot, val], idx) => {
    const ry = fy - 14 - (idx + 1) * 16;
    desenharCaixa(dx, ry, 105, 16, cinza);
    desenharCaixa(dx + 105, ry, colDirW - 105, 16);
    page.drawText(rot, { x: dx + 6, y: ry + 5, size: 6.8, font: fontBold, color: texto });
    if (val) page.drawText(val, { x: dx + 112, y: ry + 5, size: 7.2, font: fontBold, color: texto });
  });

  desenharCaixa(dx, fy - 140, colDirW, 62);
  page.drawText('SPAR', { x: dx + 38, y: fy - 114, size: 34, font: fontObliqueBold, color: azulLogo });
  page.drawText('BRASIL', { x: dx + 40, y: fy - 128, size: 11, font: fontObliqueBold, color: azulLogo });

  return pdf.save();
}

/**
 * Gera o PDF no modelo "NOTA DE DÉBITO" (padrão POP / Geral).
 */
export async function gerarPdfNotaDebito(dados) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const carimboImg = await embutirCarimbo(pdf);

  const W = 595.28;
  const H = 841.89;
  const M = 42;
  const larguraUtil = W - M * 2;
  const page = pdf.addPage([W, H]);

  const preto = rgb(0.08, 0.09, 0.11);
  const branco = rgb(1, 1, 1);
  const amarelo = rgb(0.98, 0.78, 0.12);
  const texto = rgb(0.12, 0.14, 0.18);

  const caixa = (x, yBottom, w, h, fill, esp = 0.75) => {
    if (fill) page.drawRectangle({ x, y: yBottom, width: w, height: h, color: fill });
    page.drawLine({ start: { x, y: yBottom }, end: { x: x + w, y: yBottom }, thickness: esp, color: preto });
    page.drawLine({ start: { x, y: yBottom + h }, end: { x: x + w, y: yBottom + h }, thickness: esp, color: preto });
    page.drawLine({ start: { x, y: yBottom }, end: { x, y: yBottom + h }, thickness: esp, color: preto });
    page.drawLine({ start: { x: x + w, y: yBottom }, end: { x: x + w, y: yBottom + h }, thickness: esp, color: preto });
  };

  // Moldura externa
  caixa(M - 10, 145, larguraUtil + 20, H - 185, null, 1.4);

  // Cabeçalho: Carimbo à esquerda + NOTA DE DÉBITO à direita
  let y = H - 55;
  if (carimboImg) {
    page.drawImage(carimboImg, { x: M + 18, y: y - 72, width: 150, height: 75 });
  }

  page.drawText('NOTA DE DEBITO', { x: W - M - 160, y: y - 16, size: 11, font: fontBold, color: preto });
  page.drawText('NUMERO', { x: W - M - 185, y: y - 46, size: 8.5, font, color: texto });
  caixa(W - M - 100, y - 50, 96, 15);
  page.drawText(txt(dados.numeroRecibo || '001', 16), { x: W - M - 64, y: y - 46, size: 8.5, font: fontBold, color: texto });

  page.drawText('DATA DE EMISSAO', { x: W - M - 185, y: y - 66, size: 8.5, font, color: texto });
  caixa(W - M - 100, y - 70, 96, 15);
  page.drawText(txt(dados.dataEmissao || '', 14), { x: W - M - 78, y: y - 66, size: 8.5, font, color: texto });

  // Dados do Tomador
  y -= 92;
  const linhaSub = (rot, val, x, yy, wCampo) => {
    page.drawText(rot, { x, y: yy, size: 8, font: fontBold, color: texto });
    const startX = x + 68;
    page.drawLine({ start: { x: startX, y: yy - 2 }, end: { x: x + wCampo, y: yy - 2 }, thickness: 0.6, color: preto });
    page.drawText(txt(val, 52), { x: startX + 3, y: yy, size: 8, font, color: texto });
  };

  linhaSub('Razao Social:', dados.tomadorRazaoSocial, M, y, larguraUtil);
  y -= 16;
  linhaSub('Endereco:', dados.tomadorEndereco, M, y, 290);
  linhaSub('Cidade:', dados.cidade, M + 305, y, larguraUtil - 305);
  y -= 16;
  linhaSub('CNPJ:', dados.tomadorCnpj, M, y, 290);
  linhaSub('Inscricao Est:', 'ISENTA', M + 305, y, larguraUtil - 305);

  // Tabela preta + amarela: DATA | DESCRICAO DA DESPESA | VALOR
  y -= 26;
  const colDataW = 68;
  const colValW = 86;
  const colDescW = larguraUtil - colDataW - colValW;

  caixa(M, y - 16, colDataW, 16, preto);
  caixa(M + colDataW, y - 16, colDescW, 16, preto);
  caixa(M + colDataW + colDescW, y - 16, colValW, 16, preto);
  page.drawText('DATA', { x: M + 18, y: y - 11, size: 8, font: fontBold, color: branco });
  page.drawText('DESCRICAO DA DESPESA', { x: M + colDataW + 115, y: y - 11, size: 8, font: fontBold, color: branco });
  page.drawText('VALOR', { x: M + colDataW + colDescW + 26, y: y - 11, size: 8, font: fontBold, color: branco });
  y -= 16;

  const itens = Array.isArray(dados.itens) ? dados.itens : [];
  const totalLinhas = Math.max(14, itens.length);
  let totalGeral = 0;

  for (let i = 0; i < totalLinhas; i += 1) {
    const item = itens[i];
    const descLinhas = item ? quebrarLinhas(item.descricao || '', 62) : [''];
    const altLinha = item ? Math.max(16, descLinhas.length * 10 + 6) : 16;
    if (y - altLinha < 305) break;

    caixa(M, y - altLinha, colDataW, altLinha);
    caixa(M + colDataW, y - altLinha, colDescW, altLinha);
    caixa(M + colDataW + colDescW, y - altLinha, colValW, altLinha);

    if (item) {
      const sub = (Number(item.qtd) || 1) * (Number(item.valorUnit) || 0);
      totalGeral += sub;
      page.drawText(txt(item.data || dados.dataEmissao || '', 12), { x: M + 8, y: y - 11, size: 7.8, font, color: texto });
      for (let li = 0; li < descLinhas.length; li += 1) {
        page.drawText(descLinhas[li], { x: M + colDataW + 6, y: y - 11 - li * 10, size: 7.8, font: fontBold, color: texto });
      }
      page.drawText(formatarMoeda(sub), { x: M + colDataW + colDescW + 10, y: y - 11, size: 8, font: fontBold, color: texto });
    }
    y -= altLinha;
  }

  // Linha TOTAL amarela
  caixa(M, y - 16, colDataW + colDescW, 16, amarelo);
  caixa(M + colDataW + colDescW, y - 16, colValW, 16, amarelo);
  page.drawText('TOTAL', { x: M + colDataW + 145, y: y - 11, size: 8.5, font: fontBold, color: preto });
  page.drawText(formatarMoeda(totalGeral), { x: M + colDataW + colDescW + 10, y: y - 11, size: 8.5, font: fontBold, color: preto });

  // Observações + Dados Bancários + Carimbo
  const obsY = 278;
  page.drawText('OBSERVACOES', { x: M + 8, y: obsY, size: 7.5, font: fontBold, color: preto });
  caixa(M, obsY - 56, larguraUtil, 52, null, 1.4);
  page.drawText('DADOS BANCARIOS PARA DEPOSITO / PIX:', { x: M + 6, y: obsY - 16, size: 7.5, font: fontBold, color: preto });
  page.drawText('BANCO: NUBANK  |  AGENCIA: 0001  |  CONTA CORRENTE: 854654457-5', { x: M + 6, y: obsY - 29, size: 7.5, font: fontBold, color: texto });
  page.drawText('TARHGET LOG CONSULTORIA E SERVICOS LTDA  |  CNPJ: 28.037.608/0001-00', { x: M + 6, y: obsY - 42, size: 7.2, font, color: texto });

  page.drawText('Recebi (emos) do Fornecedor informado, os comprovantes constantes na NOTA DE DEBITO', {
    x: M,
    y: obsY - 70,
    size: 7.5,
    font: fontBold,
    color: preto,
  });
  if (carimboImg) {
    page.drawImage(carimboImg, { x: M + 6, y: 152, width: 132, height: 66 });
  }
  page.drawText('ASSINATURA E CARIMBO DA AFILIADA', { x: M - 8, y: 134, size: 7.2, font: fontBold, color: preto });

  return pdf.save();
}
