import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  avaliarSituacaoDespesa,
  calcularResumoDespesas,
  ordenarDespesasPorUrgencia,
} from '../lib/despesas';
import { origemBaixaDespesa } from '../lib/conciliacaoExtrato';
import { formatarDataBr, formatarMoeda } from '../lib/mandabem';

const A4_W = 841.89; // paisagem
const A4_H = 595.28;
const M = 28;
const CW = A4_W - M * 2;

// Paleta Editorial Michelin: bordô-carvão + champanhe dourado + marfim + semântica sóbria
const BORDO_ESCURO = rgb(0.18, 0.04, 0.07);
const BORDO = rgb(0.42, 0.09, 0.13);
const DOURADO = rgb(0.83, 0.64, 0.45);
const MARFIM = rgb(0.99, 0.97, 0.94);
const FUNDO = rgb(0.97, 0.975, 0.985);
const BRANCO = rgb(1, 1, 1);
const TINTA = rgb(0.08, 0.1, 0.15);
const CINZA = rgb(0.39, 0.44, 0.51);
const CINZA_CLARO = rgb(0.91, 0.925, 0.945);
const ZEBRA = rgb(0.975, 0.98, 0.988);
const BORDA = rgb(0.86, 0.88, 0.91);
const VERDE = rgb(0.04, 0.52, 0.36);
const VERDE_FUNDO = rgb(0.92, 0.97, 0.94);
const AZUL = rgb(0.09, 0.38, 0.72);
const AZUL_FUNDO = rgb(0.92, 0.95, 0.99);
const AMBAR = rgb(0.72, 0.42, 0.03);
const AMBAR_FUNDO = rgb(0.99, 0.96, 0.89);
const ROSE = rgb(0.76, 0.12, 0.24);
const ROSE_FUNDO = rgb(0.99, 0.93, 0.94);
const SLATE = rgb(0.38, 0.44, 0.52);
const SLATE_FUNDO = rgb(0.94, 0.95, 0.965);

function winAnsi(txt) {
  return String(txt ?? '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\u2022\u00B7]/g, '-')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cortar(txt, max) {
  const s = winAnsi(txt);
  return s.length <= max ? s : `${s.slice(0, Math.max(0, max - 3))}...`;
}

function fmtMoedaPdf(valor) {
  return winAnsi(formatarMoeda(Number(valor) || 0));
}

function desenharArcoPdf(page, cx, cy, raio, angIniRad, angFimRad, espessura, cor) {
  const passos = Math.max(12, Math.round(Math.abs(angFimRad - angIniRad) * 28));
  let px = cx + Math.cos(angIniRad) * raio;
  let py = cy + Math.sin(angIniRad) * raio;
  for (let i = 1; i <= passos; i += 1) {
    const t = i / passos;
    const ang = angIniRad + (angFimRad - angIniRad) * t;
    const nx = cx + Math.cos(ang) * raio;
    const ny = cy + Math.sin(ang) * raio;
    page.drawLine({
      start: { x: px, y: py },
      end: { x: nx, y: ny },
      thickness: espessura,
      color: cor,
      lineCap: 1,
    });
    px = nx;
    py = ny;
  }
}

function estiloSituacao(av, status, item = null) {
  if (status === 'recebido') {
    if (origemBaixaDespesa(item) === 'extrato') {
      return { label: 'Concil. Extrato', cor: VERDE, fundo: VERDE_FUNDO };
    }
    return { label: 'Baixa Manual', cor: AMBAR, fundo: AMBAR_FUNDO };
  }
  if (status === 'cancelado') {
    return { label: 'Cancelado', cor: SLATE, fundo: SLATE_FUNDO };
  }
  if (av.vencida) {
    return { label: `Vencida ${av.diasAtraso}d`, cor: ROSE, fundo: ROSE_FUNDO };
  }
  if (av.situacao === 'vence_hoje') {
    return { label: 'Vence hoje', cor: AMBAR, fundo: AMBAR_FUNDO };
  }
  if (av.situacao === 'vence_breve') {
    return { label: `Vence ${av.diasAteVencimento}d`, cor: AMBAR, fundo: AMBAR_FUNDO };
  }
  if (status === 'contestada') {
    return { label: 'Conferencia', cor: AMBAR, fundo: AMBAR_FUNDO };
  }
  if (status === 'programado') {
    return { label: 'Programado', cor: AZUL, fundo: AZUL_FUNDO };
  }
  return { label: 'Lancado', cor: SLATE, fundo: SLATE_FUNDO };
}

export function montarDadosPdfDespesas(
  lista = [],
  {
    titulo = 'Controle Financeiro de Despesas',
    subtitulo = '',
    referencia = new Date(),
  } = {},
) {
  const ordenadas = ordenarDespesasPorUrgencia(lista, referencia);
  const resumo = calcularResumoDespesas(ordenadas, referencia);

  const mapaClientes = new Map();
  const mapaCategorias = new Map();
  const alertasAtraso = [];

  for (const d of ordenadas) {
    if (d.status === 'cancelado') continue;
    const valor = Number(d.valor) || 0;
    const valorRec = d.status === 'recebido' ? (Number(d.valor_recebido) || valor) : 0;
    const av = avaliarSituacaoDespesa(d, referencia);

    const cli = String(d.empresa_nome || d.tomador_razao || 'Sem cliente').trim() || 'Sem cliente';
    const curCli = mapaClientes.get(cli) || { label: cli, total: 0, recebido: 0, vencido: 0, aberto: 0, qtd: 0 };
    curCli.total += valor;
    curCli.qtd += 1;
    if (d.status === 'recebido') {
      curCli.recebido += valorRec;
    } else {
      curCli.aberto += valor;
      if (av.vencida) curCli.vencido += valor;
    }
    mapaClientes.set(cli, curCli);

    const cat = String(d.categoria || 'Outros').trim() || 'Outros';
    const curCat = mapaCategorias.get(cat) || { label: cat, total: 0, qtd: 0 };
    curCat.total += valor;
    curCat.qtd += 1;
    mapaCategorias.set(cat, curCat);

    if (d.status !== 'recebido' && av.vencida) {
      alertasAtraso.push({
        id: d.id,
        cliente: cli,
        titulo: d.titulo || 'Despesa',
        numero_documento: d.numero_documento || '',
        valor,
        diasAtraso: av.diasAtraso,
        dataVencimento: av.dataReferencia ? formatarDataBr(av.dataReferencia) : '-',
      });
    }
  }

  const porCliente = [...mapaClientes.values()]
    .sort((a, b) => b.total - a.total)
    .slice(0, 8);
  const porCategoria = [...mapaCategorias.values()]
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  alertasAtraso.sort((a, b) => b.diasAtraso - a.diasAtraso || b.valor - a.valor);

  const d = String(referencia.getDate()).padStart(2, '0');
  const m = String(referencia.getMonth() + 1).padStart(2, '0');
  const y = referencia.getFullYear();
  const dataGeracao = `${d}/${m}/${y}`;

  const itensOrdenados = ordenadas.map((item) => {
    const av = avaliarSituacaoDespesa(item, referencia);
    const st = estiloSituacao(av, item.status, item);
    return { item, av, st };
  });

  return {
    titulo,
    subtitulo: subtitulo || `Emitido em ${dataGeracao} - ${ordenadas.length} lancamento(s)`,
    dataGeracao,
    resumo,
    porCliente,
    porCategoria,
    alertasAtraso: alertasAtraso.slice(0, 5),
    itensOrdenados,
  };
}

function desenharRodape(page, font, paginaAtual, totalPaginas, dataGeracao) {
  page.drawLine({
    start: { x: M, y: 26 },
    end: { x: A4_W - M, y: 26 },
    thickness: 0.6,
    color: BORDA,
  });
  page.drawText(
    `Tarhget Log Consultoria e Servicos LTDA - Fortaleza/CE  |  Relatorio Controle de Despesas (${dataGeracao})`,
    { x: M, y: 14, size: 7, font, color: CINZA },
  );
  const txtPag = `Pagina ${paginaAtual} / ${totalPaginas}`;
  const wPag = font.widthOfTextAtSize(txtPag, 7);
  page.drawText(txtPag, { x: A4_W - M - wPag, y: 14, size: 7, font, color: CINZA });
}

function desenharCardKpi(page, font, bold, x, y, w, h, label, valor, sub, corTopo, corValor = TINTA) {
  page.drawRectangle({ x, y, width: w, height: h, color: BRANCO, borderColor: BORDA, borderWidth: 0.7 });
  page.drawRectangle({ x, y: y + h - 3, width: w, height: 3, color: corTopo });
  page.drawText(winAnsi(label).toUpperCase(), { x: x + 11, y: y + h - 16, size: 7, font: bold, color: CINZA });
  page.drawText(cortar(valor, 22), { x: x + 11, y: y + h - 38, size: 15, font: bold, color: corValor });
  page.drawText(cortar(sub, 30), { x: x + 11, y: y + 10, size: 7.5, font, color: CINZA });
}

export async function gerarPdfDespesasBytes(lista, opcoes = {}) {
  const dados = montarDadosPdfDespesas(lista, opcoes);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const r = dados.resumo;

  // === PÁGINA 1: PAINEL EXECUTIVO ===
  const p1 = pdf.addPage([A4_W, A4_H]);
  p1.drawRectangle({ x: 0, y: 0, width: A4_W, height: A4_H, color: FUNDO });

  // Masthead editorial
  const headH = 90;
  p1.drawRectangle({ x: 0, y: A4_H - headH, width: A4_W, height: headH, color: BORDO_ESCURO });
  p1.drawRectangle({ x: 0, y: A4_H - headH, width: 250, height: headH, color: BORDO });
  p1.drawRectangle({ x: 0, y: A4_H - headH, width: A4_W, height: 3, color: DOURADO });

  p1.drawText('TARHGET  -  CONTROLE FINANCEIRO & COBRANCA', {
    x: M,
    y: A4_H - 25,
    size: 7.5,
    font: bold,
    color: DOURADO,
  });
  p1.drawText(cortar(dados.titulo, 52), {
    x: M,
    y: A4_H - 50,
    size: 20,
    font: bold,
    color: MARFIM,
  });
  p1.drawText(cortar(dados.subtitulo, 86), {
    x: M,
    y: A4_H - 70,
    size: 9,
    font,
    color: rgb(0.9, 0.85, 0.83),
  });

  // Gauge circular de recebimento
  const gcx = A4_W - M - 48;
  const gcy = A4_H - 45;
  const gRaio = 28;
  desenharArcoPdf(p1, gcx, gcy, gRaio, 0, Math.PI * 2, 6, rgb(0.32, 0.14, 0.18));
  if (r.taxaRecebimentoPct > 0) {
    const ang = (Math.min(100, r.taxaRecebimentoPct) / 100) * Math.PI * 2;
    desenharArcoPdf(p1, gcx, gcy, gRaio, Math.PI / 2, Math.PI / 2 - ang, 6, DOURADO);
  }
  const txtPct = `${r.taxaRecebimentoPct}%`;
  const wPct = bold.widthOfTextAtSize(txtPct, 12);
  p1.drawText(txtPct, { x: gcx - wPct / 2, y: gcy - 3, size: 12, font: bold, color: MARFIM });
  const lblGauge = 'RECEBIDO';
  const wLbl = bold.widthOfTextAtSize(lblGauge, 5.5);
  p1.drawText(lblGauge, { x: gcx - wLbl / 2, y: gcy - 12, size: 5.5, font: bold, color: DOURADO });

  // 5 KPI Cards
  const kpiY = A4_H - headH - 80;
  const kpiH = 64;
  const gap = 10;
  const kpiW = (CW - gap * 4) / 5;
  desenharCardKpi(
    p1, font, bold, M, kpiY, kpiW, kpiH,
    'Total Valido', fmtMoedaPdf(r.totalValido),
    `${dados.itensOrdenados.filter((x) => x.item.status !== 'cancelado').length} lancamento(s) ativo(s)`,
    BORDO,
  );
  desenharCardKpi(
    p1, font, bold, M + (kpiW + gap), kpiY, kpiW, kpiH,
    'Em Atraso', fmtMoedaPdf(r.vencido),
    `${r.qtdVencido} item(ns) p/ cobrar`,
    r.qtdVencido > 0 ? ROSE : VERDE,
    r.qtdVencido > 0 ? ROSE : VERDE,
  );
  desenharCardKpi(
    p1, font, bold, M + (kpiW + gap) * 2, kpiY, kpiW, kpiH,
    'A Vencer (7d)', fmtMoedaPdf(r.vence7d),
    `${r.qtdVence7d} item(ns) no radar`,
    AMBAR,
    r.qtdVence7d > 0 ? AMBAR : TINTA,
  );
  desenharCardKpi(
    p1, font, bold, M + (kpiW + gap) * 3, kpiY, kpiW, kpiH,
    'Aberto (Lanc./Prog.)', fmtMoedaPdf(r.aberto),
    `Prog.: ${fmtMoedaPdf(r.programado)}`,
    AZUL,
  );
  desenharCardKpi(
    p1, font, bold, M + (kpiW + gap) * 4, kpiY, kpiW, kpiH,
    'Recebido', fmtMoedaPdf(r.recebido),
    `${r.qtdRecebido} quitado(s) (${r.taxaRecebimentoPct}%)`,
    VERDE,
    VERDE,
  );

  // Barra de Pipeline Financeiro
  const pipY = kpiY - 62;
  const pipH = 48;
  p1.drawRectangle({ x: M, y: pipY, width: CW, height: pipH, color: BRANCO, borderColor: BORDA, borderWidth: 0.7 });
  p1.drawText('PIPELINE FINANCEIRO (COMPOSICAO DO VALOR TOTAL)', {
    x: M + 12,
    y: pipY + pipH - 14,
    size: 7.5,
    font: bold,
    color: TINTA,
  });

  const barX = M + 12;
  const barY = pipY + 14;
  const barW = CW - 24;
  const barH = 12;
  p1.drawRectangle({ x: barX, y: barY, width: barW, height: barH, color: CINZA_CLARO });

  const lancadoNoPrazo = Math.max(0, r.aberto - r.vencido - r.programado);
  const segs = [
    { label: 'Recebido', valor: r.recebido, cor: VERDE },
    { label: 'Programado', valor: r.programado, cor: AZUL },
    { label: 'Lancado no prazo', valor: lancadoNoPrazo, cor: SLATE },
    { label: 'Em atraso', valor: r.vencido, cor: ROSE },
  ];
  const baseTotal = Math.max(1, segs.reduce((acc, s) => acc + s.valor, 0));
  let curX = barX;
  for (const s of segs) {
    if (s.valor <= 0) continue;
    const sw = (s.valor / baseTotal) * barW;
    p1.drawRectangle({ x: curX, y: barY, width: sw, height: barH, color: s.cor });
    curX += sw;
  }

  let legX = M + 320;
  for (const s of segs) {
    p1.drawRectangle({ x: legX, y: pipY + pipH - 14, width: 7, height: 7, color: s.cor });
    const txt = `${s.label}: ${fmtMoedaPdf(s.valor)}`;
    p1.drawText(txt, { x: legX + 10, y: pipY + pipH - 13.5, size: 6.8, font, color: CINZA });
    legX += font.widthOfTextAtSize(txt, 6.8) + 22;
  }

  // Painéis Inferiores: Volume por Cliente (esq) | Categorias + Prioridades de Cobrança (dir)
  const botTop = pipY - 14;
  const botH = botTop - 38;
  const leftW = CW * 0.56;
  const rightX = M + leftW + 12;
  const rightW = CW - leftW - 12;

  // Painel Esquerdo: Clientes
  p1.drawRectangle({ x: M, y: 38, width: leftW, height: botH, color: BRANCO, borderColor: BORDA, borderWidth: 0.7 });
  p1.drawRectangle({ x: M, y: botTop - 3, width: leftW, height: 3, color: BORDO });
  p1.drawText('VOLUME POR CLIENTE / PROJETO', { x: M + 14, y: botTop - 19, size: 8.5, font: bold, color: TINTA });
  p1.drawText('Verde = Recebido   |   Vermelho = Vencido   |   Azul = A vencer/Lanc.', {
    x: M + 14,
    y: botTop - 31,
    size: 6.8,
    font,
    color: CINZA,
  });

  if (dados.porCliente.length === 0) {
    p1.drawText('Nenhum lancamento ativo para exibir.', { x: M + 14, y: botTop - 60, size: 9, font, color: CINZA });
  } else {
    const maxCli = Math.max(1, ...dados.porCliente.map((c) => c.total));
    const rowStep = Math.min(34, (botH - 54) / Math.max(1, dados.porCliente.length));
    dados.porCliente.forEach((cli, idx) => {
      const ry = botTop - 52 - idx * rowStep;
      p1.drawText(cortar(cli.label, 24), { x: M + 14, y: ry + 4, size: 8, font: bold, color: TINTA });
      const valStr = `${fmtMoedaPdf(cli.total)} (${cli.qtd})`;
      const wVal = font.widthOfTextAtSize(valStr, 7.5);
      p1.drawText(valStr, { x: M + leftW - 14 - wVal, y: ry + 4, size: 7.5, font: bold, color: TINTA });

      const cBarX = M + 132;
      const cBarW = leftW - 146 - Math.max(wVal, 84) - 8;
      if (cBarW > 40) {
        p1.drawRectangle({ x: cBarX, y: ry + 2, width: cBarW, height: 10, color: CINZA_CLARO });
        const totalW = (cli.total / maxCli) * cBarW;
        let bx = cBarX;
        if (cli.recebido > 0 && cli.total > 0) {
          const w = (cli.recebido / cli.total) * totalW;
          p1.drawRectangle({ x: bx, y: ry + 2, width: w, height: 10, color: VERDE });
          bx += w;
        }
        if (cli.vencido > 0 && cli.total > 0) {
          const w = (cli.vencido / cli.total) * totalW;
          p1.drawRectangle({ x: bx, y: ry + 2, width: w, height: 10, color: ROSE });
          bx += w;
        }
        const rest = Math.max(0, cli.aberto - cli.vencido);
        if (rest > 0 && cli.total > 0) {
          const w = (rest / cli.total) * totalW;
          p1.drawRectangle({ x: bx, y: ry + 2, width: w, height: 10, color: AZUL });
        }
      }
      if (idx < dados.porCliente.length - 1) {
        p1.drawLine({
          start: { x: M + 14, y: ry - 6 },
          end: { x: M + leftW - 14, y: ry - 6 },
          thickness: 0.4,
          color: CINZA_CLARO,
        });
      }
    });
  }

  // Painel Direito Superior: Categorias
  const catH = Math.round(botH * 0.48);
  const catY = botTop - catH;
  p1.drawRectangle({ x: rightX, y: catY, width: rightW, height: catH, color: BRANCO, borderColor: BORDA, borderWidth: 0.7 });
  p1.drawRectangle({ x: rightX, y: botTop - 3, width: rightW, height: 3, color: DOURADO });
  p1.drawText('DISTRIBUICAO POR CATEGORIA', { x: rightX + 14, y: botTop - 19, size: 8.5, font: bold, color: TINTA });

  if (dados.porCategoria.length === 0) {
    p1.drawText('Sem dados de categoria.', { x: rightX + 14, y: botTop - 44, size: 8, font, color: CINZA });
  } else {
    const maxCat = Math.max(1, ...dados.porCategoria.map((c) => c.total));
    const cStep = Math.min(22, (catH - 36) / Math.max(1, dados.porCategoria.length));
    dados.porCategoria.forEach((c, idx) => {
      const cy = botTop - 38 - idx * cStep;
      p1.drawText(cortar(c.label, 18), { x: rightX + 14, y: cy + 2, size: 7.5, font, color: TINTA });
      const cbX = rightX + 108;
      const cbW = rightW - 210;
      if (cbW > 30) {
        p1.drawRectangle({ x: cbX, y: cy + 2, width: cbW, height: 7, color: CINZA_CLARO });
        p1.drawRectangle({ x: cbX, y: cy + 2, width: (c.total / maxCat) * cbW, height: 7, color: BORDO });
      }
      const txt = fmtMoedaPdf(c.total);
      const wt = font.widthOfTextAtSize(txt, 7.2);
      p1.drawText(txt, { x: rightX + rightW - 14 - wt, y: cy + 2, size: 7.2, font: bold, color: TINTA });
    });
  }

  // Painel Direito Inferior: Prioridades de Cobrança (Em Atraso)
  const atrH = botH - catH - 10;
  p1.drawRectangle({ x: rightX, y: 38, width: rightW, height: atrH, color: BRANCO, borderColor: BORDA, borderWidth: 0.7 });
  p1.drawRectangle({ x: rightX, y: 38 + atrH - 3, width: rightW, height: 3, color: ROSE });
  p1.drawText('PRIORIDADES DE COBRANCA (EM ATRASO)', {
    x: rightX + 14,
    y: 38 + atrH - 18,
    size: 8.5,
    font: bold,
    color: ROSE,
  });

  if (dados.alertasAtraso.length === 0) {
    p1.drawRectangle({ x: rightX + 14, y: 38 + atrH - 64, width: rightW - 28, height: 34, color: VERDE_FUNDO });
    p1.drawText('Nenhuma cobranca em atraso neste relatorio.', {
      x: rightX + 24,
      y: 38 + atrH - 50,
      size: 8,
      font: bold,
      color: VERDE,
    });
  } else {
    const aStep = Math.min(25, (atrH - 32) / Math.max(1, dados.alertasAtraso.length));
    dados.alertasAtraso.forEach((al, idx) => {
      const ay = 38 + atrH - 36 - idx * aStep;
      const docTag = al.numero_documento ? ` #${al.numero_documento}` : '';
      p1.drawText(cortar(`${al.cliente}${docTag} - ${al.titulo}`, 36), {
        x: rightX + 14,
        y: ay + 2,
        size: 7.2,
        font: bold,
        color: TINTA,
      });
      const dir = `${fmtMoedaPdf(al.valor)} (${al.diasAtraso}d)`;
      const wd = bold.widthOfTextAtSize(dir, 7.2);
      p1.drawText(dir, { x: rightX + rightW - 14 - wd, y: ay + 2, size: 7.2, font: bold, color: ROSE });
      if (idx < dados.alertasAtraso.length - 1) {
        p1.drawLine({
          start: { x: rightX + 14, y: ay - 4 },
          end: { x: rightX + rightW - 14, y: ay - 4 },
          thickness: 0.4,
          color: CINZA_CLARO,
        });
      }
    });
  }

  // === PÁGINAS 2+: RELAÇÃO ANALÍTICA COMPLETA ===
  const cols = [
    { key: 'doc', label: 'DOC.', w: 56 },
    { key: 'cliente', label: 'CLIENTE', w: 94 },
    { key: 'desc', label: 'DESCRICAO / CATEGORIA', w: 196 },
    { key: 'comp', label: 'COMP.', w: 66 },
    { key: 'data', label: 'VENC. / PROG.', w: 86 },
    { key: 'status', label: 'SITUACAO', w: 78 },
    { key: 'valor', label: 'VALOR (R$)', w: 76, align: 'right' },
    { key: 'rec', label: 'RECEBIDO', w: 76, align: 'right' },
    { key: 'cobr', label: 'COBR.', w: CW - (56 + 94 + 196 + 66 + 86 + 78 + 76 + 76), align: 'right' },
  ];

  const abrirPaginaTabela = () => {
    const page = pdf.addPage([A4_W, A4_H]);
    page.drawRectangle({ x: 0, y: 0, width: A4_W, height: A4_H, color: FUNDO });
    page.drawRectangle({ x: 0, y: A4_H - 48, width: A4_W, height: 48, color: BORDO_ESCURO });
    page.drawRectangle({ x: 0, y: A4_H - 48, width: A4_W, height: 2.5, color: DOURADO });
    page.drawText('RELACAO ANALITICA DE DESPESAS & LANCAMENTOS', {
      x: M,
      y: A4_H - 28,
      size: 12,
      font: bold,
      color: MARFIM,
    });
    const subDir = `${dados.itensOrdenados.length} item(ns) - ${dados.dataGeracao}`;
    const ws = font.widthOfTextAtSize(subDir, 8);
    page.drawText(subDir, { x: A4_W - M - ws, y: A4_H - 27, size: 8, font, color: DOURADO });

    const thY = A4_H - 72;
    page.drawRectangle({ x: M, y: thY, width: CW, height: 20, color: BORDO });
    let cx = M;
    for (const c of cols) {
      const tx = c.align === 'right'
        ? cx + c.w - 6 - bold.widthOfTextAtSize(c.label, 6.8)
        : cx + 6;
      page.drawText(c.label, { x: tx, y: thY + 7, size: 6.8, font: bold, color: MARFIM });
      cx += c.w;
    }
    return { page, y: thY - 2 };
  };

  if (dados.itensOrdenados.length > 0) {
    let { page, y } = abrirPaginaTabela();
    const rowH = 26;

    dados.itensOrdenados.forEach(({ item, av, st }, idx) => {
      if (y - rowH < 52) {
        ({ page, y } = abrirPaginaTabela());
      }
      const ry = y - rowH;
      page.drawRectangle({
        x: M,
        y: ry,
        width: CW,
        height: rowH,
        color: idx % 2 === 0 ? BRANCO : ZEBRA,
        borderColor: CINZA_CLARO,
        borderWidth: 0.4,
      });

      const dataLinha1 = item.status === 'recebido'
        ? (item.data_recebimento ? `Pg ${formatarDataBr(item.data_recebimento)}` : 'Quitado')
        : (item.data_vencimento ? formatarDataBr(item.data_vencimento) : 'Sem venc.');
      const dataLinha2 = item.data_programada ? `Prog ${formatarDataBr(item.data_programada)}` : '';
      const valorRec = item.status === 'recebido'
        ? (Number(item.valor_recebido) || Number(item.valor) || 0)
        : (Number(item.valor_recebido) || 0);

      let cx = M;
      // DOC
      page.drawText(cortar(item.numero_documento || '-', 10), { x: cx + 6, y: ry + 10, size: 7.2, font, color: CINZA });
      cx += cols[0].w;
      // CLIENTE
      page.drawText(cortar(item.empresa_nome || item.tomador_razao || '-', 17), { x: cx + 6, y: ry + 10, size: 7.2, font: bold, color: TINTA });
      cx += cols[1].w;
      // DESC / CATEGORIA
      page.drawText(cortar(item.titulo || '-', 38), { x: cx + 6, y: ry + 14, size: 7.2, font: bold, color: TINTA });
      page.drawText(cortar(item.categoria || 'Outros', 28), { x: cx + 6, y: ry + 5, size: 6.3, font, color: CINZA });
      cx += cols[2].w;
      // COMP
      page.drawText(cortar(item.competencia || '-', 11), { x: cx + 6, y: ry + 10, size: 6.8, font, color: CINZA });
      cx += cols[3].w;
      // DATA
      page.drawText(dataLinha1, {
        x: cx + 6,
        y: dataLinha2 ? ry + 14 : ry + 10,
        size: 6.9,
        font: av.vencida && item.status !== 'recebido' ? bold : font,
        color: av.vencida && item.status !== 'recebido' ? ROSE : TINTA,
      });
      if (dataLinha2) {
        page.drawText(dataLinha2, { x: cx + 6, y: ry + 5, size: 6.2, font, color: AZUL });
      }
      cx += cols[4].w;
      // SITUACAO (badge)
      page.drawRectangle({ x: cx + 5, y: ry + 6, width: cols[5].w - 10, height: 14, color: st.fundo });
      const wSt = bold.widthOfTextAtSize(st.label, 6.4);
      page.drawText(st.label, { x: cx + (cols[5].w - wSt) / 2, y: ry + 10.5, size: 6.4, font: bold, color: st.cor });
      cx += cols[5].w;
      // VALOR
      const txtVal = fmtMoedaPdf(item.valor);
      page.drawText(txtVal, {
        x: cx + cols[6].w - 6 - bold.widthOfTextAtSize(txtVal, 7.2),
        y: ry + 10,
        size: 7.2,
        font: bold,
        color: TINTA,
      });
      cx += cols[6].w;
      // RECEBIDO
      const txtRec = valorRec > 0 ? fmtMoedaPdf(valorRec) : '-';
      page.drawText(txtRec, {
        x: cx + cols[7].w - 6 - font.widthOfTextAtSize(txtRec, 7.0),
        y: ry + 10,
        size: 7.0,
        font: valorRec > 0 ? bold : font,
        color: valorRec > 0 ? VERDE : CINZA,
      });
      cx += cols[7].w;
      // COBRANCAS
      const txtCob = item.total_cobrancas > 0 ? `${item.total_cobrancas}x` : '-';
      page.drawText(txtCob, {
        x: cx + cols[8].w - 6 - font.widthOfTextAtSize(txtCob, 7.0),
        y: ry + 10,
        size: 7.0,
        font: item.total_cobrancas > 0 ? bold : font,
        color: item.total_cobrancas > 0 ? AMBAR : CINZA,
      });

      y -= rowH;
    });

    // Faixa de Totais Consolidados
    if (y - 34 < 34) {
      ({ page, y } = abrirPaginaTabela());
    }
    const totY = y - 34;
    page.drawRectangle({ x: M, y: totY, width: CW, height: 28, color: BORDO_ESCURO });
    page.drawRectangle({ x: M, y: totY + 26, width: CW, height: 2, color: DOURADO });
    const resumoTotais = [
      { label: 'TOTAL VALIDO', val: fmtMoedaPdf(r.totalValido), cor: MARFIM },
      { label: 'RECEBIDO', val: fmtMoedaPdf(r.recebido), cor: rgb(0.55, 0.93, 0.75) },
      { label: 'SALDO EM ABERTO', val: fmtMoedaPdf(r.aberto), cor: DOURADO },
      { label: 'EM ATRASO', val: fmtMoedaPdf(r.vencido), cor: rgb(0.99, 0.65, 0.71) },
    ];
    const tW = CW / resumoTotais.length;
    resumoTotais.forEach((t, i) => {
      const tx = M + i * tW + 14;
      page.drawText(t.label, { x: tx, y: totY + 17, size: 6.2, font: bold, color: rgb(0.84, 0.78, 0.76) });
      page.drawText(t.val, { x: tx, y: totY + 6, size: 10, font: bold, color: t.cor });
    });
  }

  // Numeração de rodapé em todas as páginas
  const paginas = pdf.getPages();
  paginas.forEach((pg, i) => {
    desenharRodape(pg, font, i + 1, paginas.length, dados.dataGeracao);
  });

  return pdf.save();
}

export async function baixarPdfDespesas(lista, opcoes = {}) {
  const bytes = await gerarPdfDespesasBytes(lista, opcoes);
  const agora = new Date();
  const dataSlug = `${String(agora.getDate()).padStart(2, '0')}-${String(agora.getMonth() + 1).padStart(2, '0')}-${agora.getFullYear()}`;
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `controle-despesas-tarhget-${dataSlug}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
