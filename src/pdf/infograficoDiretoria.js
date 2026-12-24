import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const A4_W = 841.89; // paisagem
const A4_H = 595.28;
const M = 28;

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
const BORDA = rgb(0.86, 0.88, 0.91);
const VERDE = rgb(0.04, 0.52, 0.36);
const INDIGO = rgb(0.31, 0.27, 0.82);
const AMBAR = rgb(0.78, 0.46, 0.04);
const ROSE = rgb(0.76, 0.12, 0.24);
const AZUL = rgb(0.09, 0.38, 0.72);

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

function hexParaRgb(hex) {
  const clean = String(hex || '#475569').replace('#', '');
  if (clean.length !== 6) return rgb(0.28, 0.33, 0.41);
  return rgb(
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  );
}

function uint8ParaBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/** Desenha um arco vetorial suave (gauge / donut) via pequenos segmentos no pdf-lib. */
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

export async function gerarInfograficoPdfBytes(dados) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const k = dados?.kpis || {
    totalPessoas: 0,
    feitas: 0,
    remotas: 0,
    concluidas: 0,
    pendentes: 0,
    taxaConclusaoPct: 100,
    cltCriticos: 0,
    conformidadeMediaPct: 100,
    examesAbertos: 0,
    ressalvas: 0,
  };
  const feitas = k.feitas ?? k.concluidas ?? 0;
  const remotas = k.remotas ?? 0;
  const taxaPct = k.taxaConclusaoPct ?? (k.totalPessoas > 0 ? Math.round((k.concluidas / k.totalPessoas) * 100) : 100);
  const destaques = Array.isArray(dados?.destaques) ? dados.destaques : [];

  // === PÁGINA 1: PAINEL EDITORIAL MICHELIN ===
  const p1 = pdf.addPage([A4_W, A4_H]);
  p1.drawRectangle({ x: 0, y: 0, width: A4_W, height: A4_H, color: FUNDO });

  // Masthead bordô-carvão com faixa lateral e filete dourado
  const headH = 92;
  p1.drawRectangle({ x: 0, y: A4_H - headH, width: A4_W, height: headH, color: BORDO_ESCURO });
  p1.drawRectangle({ x: 0, y: A4_H - headH, width: 260, height: headH, color: BORDO });
  p1.drawRectangle({ x: 0, y: A4_H - headH, width: A4_W, height: 3, color: DOURADO });

  p1.drawText('TARHGET  -  RELATORIO EXECUTIVO DIRETORIA', {
    x: M,
    y: A4_H - 25,
    size: 7.5,
    font: bold,
    color: DOURADO,
  });
  p1.drawText(cortar(dados?.titulo || 'Resumo Executivo - Homologacoes', 52), {
    x: M,
    y: A4_H - 52,
    size: 19,
    font: bold,
    color: BRANCO,
  });
  p1.drawText(cortar(dados?.subtitulo || `Posicao em ${dados?.dataGeracao || ''}`, 78), {
    x: M,
    y: A4_H - 72,
    size: 9,
    font,
    color: rgb(0.92, 0.86, 0.84),
  });

  // Gauge circular de Prontidão no canto direito do cabeçalho
  const gcx = A4_W - 76;
  const gcy = A4_H - 45;
  desenharArcoPdf(p1, gcx, gcy, 29, 0, Math.PI * 2, 5.5, rgb(0.32, 0.14, 0.18));
  const angPront = (Math.min(100, Math.max(0, taxaPct)) / 100) * Math.PI * 2;
  if (angPront > 0.05) {
    desenharArcoPdf(
      p1,
      gcx,
      gcy,
      29,
      Math.PI / 2,
      Math.PI / 2 - angPront,
      5.5,
      taxaPct >= 80 ? rgb(0.2, 0.83, 0.6) : DOURADO,
    );
  }
  const taxaTxt = `${taxaPct}%`;
  p1.drawText(taxaTxt, {
    x: gcx - taxaTxt.length * 4.2,
    y: gcy - 3,
    size: 13,
    font: bold,
    color: BRANCO,
  });
  p1.drawText('PRONTIDAO', {
    x: gcx - 21,
    y: gcy - 14,
    size: 5.5,
    font: bold,
    color: DOURADO,
  });

  // Faixa "Destaques Executivos"
  const destY = A4_H - headH - 64;
  const destH = 52;
  p1.drawRectangle({
    x: M,
    y: destY,
    width: A4_W - M * 2,
    height: destH,
    color: MARFIM,
    borderColor: rgb(0.9, 0.84, 0.75),
    borderWidth: 0.7,
  });
  p1.drawRectangle({ x: M, y: destY, width: 3.5, height: destH, color: DOURADO });
  p1.drawText('DESTAQUES EXECUTIVOS', {
    x: M + 12,
    y: destY + destH - 13,
    size: 6.8,
    font: bold,
    color: BORDO,
  });
  let dy = destY + destH - 25;
  for (const ins of destaques.slice(0, 3)) {
    p1.drawCircle({ x: M + 15, y: dy + 2.5, size: 1.8, color: DOURADO });
    p1.drawText(cortar(ins, 128), { x: M + 22, y: dy, size: 7.4, font, color: TINTA });
    dy -= 11;
  }

  // 5 Cards de KPI elevados
  const kpiGap = 11;
  const kpiW = (A4_W - M * 2 - kpiGap * 4) / 5;
  const kpiH = 66;
  const kpiY = destY - kpiH - 12;

  const kpiDefs = [
    {
      label: 'TOTAL NO ESCOPO',
      val: String(k.totalPessoas),
      sub: `${k.conformidadeMediaPct}% docs em media`,
      cor: TINTA,
    },
    {
      label: 'CONCLUIDAS',
      val: String(k.concluidas),
      sub: `${feitas} presenc. - ${remotas} remota(s)`,
      cor: VERDE,
    },
    {
      label: 'EM ANDAMENTO',
      val: String(k.pendentes),
      sub: k.ressalvas > 0 ? `${k.ressalvas} com ressalva` : 'Sem ressalvas',
      cor: AMBAR,
    },
    {
      label: 'RISCO CLT (10D)',
      val: String(k.cltCriticos),
      sub: k.cltCriticos > 0 ? 'Acao imediata' : 'Dentro do prazo',
      cor: k.cltCriticos > 0 ? ROSE : VERDE,
    },
    {
      label: 'ASOS EM ABERTO',
      val: String(k.examesAbertos),
      sub: k.examesAbertos > 0 ? 'Aguardando clinica' : 'Fila zerada',
      cor: AZUL,
    },
  ];

  kpiDefs.forEach((c, idx) => {
    const cx = M + idx * (kpiW + kpiGap);
    p1.drawRectangle({ x: cx, y: kpiY, width: kpiW, height: kpiH, color: BRANCO, borderColor: BORDA, borderWidth: 0.7 });
    p1.drawRectangle({ x: cx, y: kpiY + kpiH - 3.5, width: kpiW, height: 3.5, color: c.cor });
    p1.drawText(c.label, { x: cx + 11, y: kpiY + kpiH - 17, size: 6.5, font: bold, color: CINZA });
    p1.drawText(c.val, { x: cx + 11, y: kpiY + 23, size: 22, font: bold, color: c.cor });
    p1.drawText(cortar(c.sub, 28), { x: cx + 11, y: kpiY + 9, size: 6.6, font, color: CINZA });
  });

  // Barra de Pipeline segmentada
  const pipeY = kpiY - 38;
  const pipeW = A4_W - M * 2;
  p1.drawText('PIPELINE DE STATUS DA OPERACAO', { x: M, y: pipeY + 19, size: 6.8, font: bold, color: CINZA });
  const emDiaPend = Math.max(0, k.pendentes - k.cltCriticos);
  const segs = [
    { label: 'Presenciais', val: feitas, cor: VERDE },
    { label: 'Remotas', val: remotas, cor: INDIGO },
    { label: 'Em andamento', val: emDiaPend, cor: AMBAR },
    { label: 'CLT critico', val: k.cltCriticos, cor: ROSE },
  ];
  const somaSeg = Math.max(1, segs.reduce((a, s) => a + s.val, 0));
  p1.drawRectangle({ x: M, y: pipeY + 2, width: pipeW, height: 11, color: CINZA_CLARO });
  let sx = M;
  let legX = A4_W - M;
  for (const s of [...segs].reverse()) {
    const lbl = `${s.label} (${s.val})`;
    legX -= lbl.length * 3.8 + 14;
    p1.drawText(lbl, { x: legX + 8, y: pipeY + 19, size: 6.6, font, color: CINZA });
    p1.drawRectangle({ x: legX, y: pipeY + 19.5, width: 5.5, height: 5.5, color: s.cor });
  }
  for (const s of segs) {
    if (s.val <= 0) continue;
    const sw = (s.val / somaSeg) * pipeW;
    p1.drawRectangle({ x: sx, y: pipeY + 2, width: Math.max(2, sw), height: 11, color: s.cor });
    sx += sw;
  }

  // 3 Painéis Gráficos distintos
  const gY = 42;
  const gH = pipeY - gY - 14;
  const gGap = 13;
  const gW = (A4_W - M * 2 - gGap * 2) / 3;

  // Painel 1: Gráfico DONUT (Por Modalidade)
  const x1 = M;
  p1.drawRectangle({ x: x1, y: gY, width: gW, height: gH, color: BRANCO, borderColor: BORDA, borderWidth: 0.7 });
  p1.drawText('DISTRIBUICAO POR MODALIDADE', { x: x1 + 14, y: gY + gH - 20, size: 7.5, font: bold, color: TINTA });
  p1.drawLine({ start: { x: x1 + 14, y: gY + gH - 27 }, end: { x: x1 + gW - 14, y: gY + gH - 27 }, thickness: 0.6, color: BORDA });

  const mods = dados?.porModalidade || [];
  const dcx = x1 + gW / 2;
  const dcy = gY + gH - 102;
  if (mods.length === 0) {
    desenharArcoPdf(p1, dcx, dcy, 44, 0, Math.PI * 2, 16, CINZA_CLARO);
    p1.drawText('Sem dados', { x: dcx - 22, y: dcy - 3, size: 8, font, color: CINZA });
  } else {
    let ang = Math.PI / 2;
    const totalMod = Math.max(1, mods.reduce((a, m) => a + m.count, 0));
    for (const m of mods) {
      const span = (m.count / totalMod) * Math.PI * 2;
      desenharArcoPdf(p1, dcx, dcy, 44, ang, ang - Math.max(0.06, span - 0.03), 16, hexParaRgb(m.cor));
      ang -= span;
    }
    const totStr = String(k.totalPessoas);
    p1.drawText(totStr, { x: dcx - totStr.length * 5.2, y: dcy - 2, size: 17, font: bold, color: TINTA });
    p1.drawText('TOTAL', { x: dcx - 11.5, y: dcy - 13, size: 5.8, font: bold, color: CINZA });

    let ly = gY + gH - 178;
    for (const m of mods.slice(0, 5)) {
      if (ly < gY + 12) break;
      p1.drawRectangle({ x: x1 + 16, y: ly + 1, width: 7, height: 7, color: hexParaRgb(m.cor) });
      p1.drawText(m.label, { x: x1 + 28, y: ly + 1, size: 7.8, font: bold, color: TINTA });
      const valTxt = `${m.count}  (${m.pct}%)`;
      p1.drawText(valTxt, { x: x1 + gW - 16 - valTxt.length * 3.9, y: ly + 1, size: 7.4, font, color: CINZA });
      ly -= 16;
    }
  }

  // Painel 2: Barras Empilhadas Bicolores (Por Cliente)
  const x2 = M + gW + gGap;
  p1.drawRectangle({ x: x2, y: gY, width: gW, height: gH, color: BRANCO, borderColor: BORDA, borderWidth: 0.7 });
  p1.drawText('STATUS POR CLIENTE / PROJETO', { x: x2 + 14, y: gY + gH - 20, size: 7.5, font: bold, color: TINTA });
  p1.drawText('Concluida', { x: x2 + gW - 94, y: gY + gH - 20, size: 6.2, font, color: VERDE });
  p1.drawText('Pendente', { x: x2 + gW - 46, y: gY + gH - 20, size: 6.2, font, color: AMBAR });
  p1.drawLine({ start: { x: x2 + 14, y: gY + gH - 27 }, end: { x: x2 + gW - 14, y: gY + gH - 27 }, thickness: 0.6, color: BORDA });

  const clis = dados?.porCliente || [];
  if (clis.length === 0) {
    p1.drawText('Sem clientes neste filtro.', { x: x2 + 14, y: gY + gH - 52, size: 8, font, color: CINZA });
  } else {
    const maxCli = Math.max(1, ...clis.map((c) => c.total));
    const innerW = gW - 28;
    let cy = gY + gH - 48;
    for (const c of clis.slice(0, 6)) {
      if (cy < gY + 14) break;
      const conc = c.concluidas ?? Math.max(0, c.total - c.pendentes);
      p1.drawText(cortar(c.label, 24), { x: x2 + 14, y: cy + 11, size: 7.6, font: bold, color: TINTA });
      const info = `${conc} ok / ${c.pendentes} p.`;
      p1.drawText(info, { x: x2 + gW - 14 - info.length * 3.5, y: cy + 11, size: 6.8, font, color: CINZA });
      p1.drawRectangle({ x: x2 + 14, y: cy, width: innerW, height: 8.5, color: CINZA_CLARO });
      const totW = (c.total / maxCli) * innerW;
      const okW = c.total > 0 ? (conc / c.total) * totW : 0;
      const pW = totW - okW;
      if (okW > 0.5) p1.drawRectangle({ x: x2 + 14, y: cy, width: okW, height: 8.5, color: VERDE });
      if (pW > 0.5) p1.drawRectangle({ x: x2 + 14 + okW, y: cy, width: pW, height: 8.5, color: AMBAR });
      cy -= 34;
    }
  }

  // Painel 3: Radar de Gargalos por Setor com severidade
  const x3 = M + (gW + gGap) * 2;
  p1.drawRectangle({ x: x3, y: gY, width: gW, height: gH, color: BRANCO, borderColor: BORDA, borderWidth: 0.7 });
  p1.drawText('RADAR DE GARGALOS POR SETOR', { x: x3 + 14, y: gY + gH - 20, size: 7.5, font: bold, color: TINTA });
  p1.drawLine({ start: { x: x3 + 14, y: gY + gH - 27 }, end: { x: x3 + gW - 14, y: gY + gH - 27 }, thickness: 0.6, color: BORDA });

  const setores = dados?.gargalosPorSetor || [];
  const maxSet = Math.max(1, ...setores.map((s) => s.count));
  let sy = gY + gH - 54;
  const sInnerW = gW - 28;
  for (const s of setores) {
    if (sy < gY + 14) break;
    const crit = s.count >= 3;
    const aten = s.count > 0 && s.count < 3;
    const tagTxt = crit ? 'CRITICO' : aten ? 'ATENCAO' : 'EM DIA';
    const tagCor = crit ? ROSE : aten ? AMBAR : VERDE;
    const tagBg = crit ? rgb(0.99, 0.92, 0.94) : aten ? rgb(0.99, 0.96, 0.89) : rgb(0.91, 0.98, 0.95);

    p1.drawText(cortar(s.label, 20), { x: x3 + 14, y: sy + 14, size: 8, font: bold, color: TINTA });
    p1.drawRectangle({ x: x3 + gW - 68, y: sy + 12, width: 54, height: 11, color: tagBg });
    p1.drawText(tagTxt, { x: x3 + gW - 58, y: sy + 15, size: 5.8, font: bold, color: tagCor });

    p1.drawRectangle({ x: x3 + 14, y: sy, width: sInnerW - 24, height: 8, color: CINZA_CLARO });
    if (s.count > 0) {
      p1.drawRectangle({
        x: x3 + 14,
        y: sy,
        width: Math.max(4, (s.count / maxSet) * (sInnerW - 24)),
        height: 8,
        color: tagCor,
      });
    }
    p1.drawText(String(s.count), { x: x3 + gW - 26, y: sy + 1, size: 8.5, font: bold, color: tagCor });
    sy -= 48;
  }

  // Rodapé editorial
  p1.drawLine({ start: { x: M, y: 26 }, end: { x: A4_W - M, y: 26 }, thickness: 0.5, color: BORDA });
  p1.drawText('Tarhget Log Consultoria e Servicos LTDA  -  Fortaleza/CE  -  Documento Executivo Confidencial', {
    x: M,
    y: 14,
    size: 7,
    font,
    color: CINZA,
  });
  p1.drawText(`Pagina 1  -  ${dados?.dataGeracao || ''}`, {
    x: A4_W - M - 75,
    y: 14,
    size: 7,
    font,
    color: CINZA,
  });

  // === PÁGINA 2+: QUADRO DETALHADO DA EQUIPE ===
  const pessoas = Array.isArray(dados?.pessoas) ? dados.pessoas : [];
  if (pessoas.length > 0) {
    const cols = [
      { label: 'Colaborador', x: M, w: 220 },
      { label: 'Cliente', x: M + 220, w: 128 },
      { label: 'Modal.', x: M + 348, w: 54 },
      { label: 'Homolog.', x: M + 402, w: 68 },
      { label: 'Prazo CLT', x: M + 470, w: 74 },
      { label: 'Docs', x: M + 544, w: 92 },
      { label: 'Status / Ressalva', x: M + 636, w: 150 },
    ];

    const desenharHeaderP2 = (pg, num) => {
      pg.drawRectangle({ x: 0, y: 0, width: A4_W, height: A4_H, color: FUNDO });
      pg.drawRectangle({ x: 0, y: A4_H - 54, width: A4_W, height: 54, color: BORDO_ESCURO });
      pg.drawRectangle({ x: 0, y: A4_H - 54, width: A4_W, height: 2.5, color: DOURADO });
      pg.drawText(cortar(`${dados?.titulo || 'Resumo Executivo'} - Quadro de Pessoas`, 68), {
        x: M,
        y: A4_H - 27,
        size: 13.5,
        font: bold,
        color: BRANCO,
      });
      pg.drawText(`Total: ${pessoas.length} registro(s)  -  Pagina ${num}  -  Emitido em ${dados?.dataGeracao || ''}`, {
        x: M,
        y: A4_H - 42,
        size: 7.8,
        font,
        color: DOURADO,
      });

      const hy = A4_H - 78;
      pg.drawRectangle({ x: M, y: hy - 6, width: A4_W - M * 2, height: 19, color: rgb(0.92, 0.93, 0.95) });
      for (const c of cols) {
        pg.drawText(c.label.toUpperCase(), { x: c.x + 5, y: hy, size: 6.5, font: bold, color: CINZA });
      }
      return hy - 24;
    };

    let pagNum = 2;
    let pg = pdf.addPage([A4_W, A4_H]);
    let y = desenharHeaderP2(pg, pagNum);

    for (const p of pessoas) {
      if (y < 42) {
        pagNum += 1;
        pg = pdf.addPage([A4_W, A4_H]);
        y = desenharHeaderP2(pg, pagNum);
      }

      const stTxt = p.status === 'homologado' ? 'Concluida' : p.status === 'remoto' ? 'Remota' : 'Pendente';
      const stCor = p.status === 'homologado' ? VERDE : p.status === 'remoto' ? INDIGO : AMBAR;

      pg.drawRectangle({
        x: M,
        y: y - 7,
        width: A4_W - M * 2,
        height: 22,
        color: BRANCO,
        borderColor: BORDA,
        borderWidth: 0.4,
      });
      pg.drawRectangle({ x: M, y: y - 7, width: 2.5, height: 22, color: stCor });

      pg.drawText(cortar(p.nome, 36), { x: cols[0].x + 7, y: y + 1, size: 7.4, font: bold, color: TINTA });
      pg.drawText(cortar(p.empresa, 22), { x: cols[1].x + 5, y: y + 1, size: 7.2, font, color: TINTA });
      pg.drawText(cortar(p.modalidade, 9), { x: cols[2].x + 5, y: y + 1, size: 7.2, font: bold, color: CINZA });
      pg.drawText(cortar(p.dataHomologacao, 11), { x: cols[3].x + 5, y: y + 1, size: 7.2, font, color: TINTA });
      pg.drawText(cortar(p.prazoClt, 12), {
        x: cols[4].x + 5,
        y: y + 1,
        size: 7.2,
        font: p.cltVencido || p.cltUrgente ? bold : font,
        color: p.cltVencido ? ROSE : p.cltUrgente ? AMBAR : CINZA,
      });

      // Mini barra documental
      const pctDocs = Math.min(100, Math.max(0, Number(p.pctDocs) || 0));
      pg.drawRectangle({ x: cols[5].x + 5, y: y + 1.5, width: 42, height: 5.5, color: CINZA_CLARO });
      pg.drawRectangle({
        x: cols[5].x + 5,
        y: y + 1.5,
        width: Math.max(2, (pctDocs / 100) * 42),
        height: 5.5,
        color: pctDocs >= 100 ? VERDE : pctDocs >= 60 ? AMBAR : ROSE,
      });
      pg.drawText(p.docsResumo, { x: cols[5].x + 52, y: y + 1, size: 6.8, font: bold, color: TINTA });

      pg.drawText(cortar(p.ressalva ? `${stTxt} - ${p.ressalva}` : stTxt, 30), {
        x: cols[6].x + 5,
        y: y + 1,
        size: 7,
        font: bold,
        color: stCor,
      });

      y -= 23.5;
    }
  }

  return await pdf.save();
}

export async function gerarInfograficoPdfBase64(dados) {
  const bytes = await gerarInfograficoPdfBytes(dados);
  return uint8ParaBase64(bytes);
}

export async function baixarInfograficoPdf(dados, nomeArquivo = 'infografico-diretoria-tarhget.pdf') {
  const bytes = await gerarInfograficoPdfBytes(dados);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function retArredondado(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function iniciais(nome) {
  const partes = String(nome || '?').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

export async function baixarInfograficoPng(dados, nomeArquivo = 'infografico-diretoria-tarhget.png') {
  const W = 2000;
  const H = 1280;
  const PAD = 72;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Fundo
  ctx.fillStyle = '#f8f9fb';
  ctx.fillRect(0, 0, W, H);

  // Header editorial com gradiente bordô-carvão
  const grad = ctx.createLinearGradient(0, 0, W, 200);
  grad.addColorStop(0, '#6b1822');
  grad.addColorStop(0.45, '#420f17');
  grad.addColorStop(1, '#26080d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, 206);

  // Filete dourado champanhe
  ctx.fillStyle = '#d4a373';
  ctx.fillRect(0, 202, W, 5);

  ctx.fillStyle = '#d4a373';
  ctx.font = '700 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('TARHGET  ·  RELATÓRIO EXECUTIVO DIRETORIA', PAD, 58);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 44px system-ui, -apple-system, sans-serif';
  ctx.fillText(String(dados?.titulo || 'Resumo Executivo').slice(0, 52), PAD, 118);
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.font = '400 21px system-ui, -apple-system, sans-serif';
  ctx.fillText(String(dados?.subtitulo || '').slice(0, 84), PAD, 158);

  const k = dados?.kpis || {
    totalPessoas: 0,
    feitas: 0,
    remotas: 0,
    concluidas: 0,
    pendentes: 0,
    taxaConclusaoPct: 100,
    cltCriticos: 0,
    conformidadeMediaPct: 100,
    examesAbertos: 0,
    ressalvas: 0,
  };
  const feitas = k.feitas ?? k.concluidas ?? 0;
  const remotas = k.remotas ?? 0;
  const taxaPct = k.taxaConclusaoPct ?? (k.totalPessoas > 0 ? Math.round((k.concluidas / k.totalPessoas) * 100) : 100);

  // Gauge circular de Prontidão
  const gx = W - 155;
  const gy = 104;
  ctx.beginPath();
  ctx.arc(gx, gy, 62, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 12;
  ctx.stroke();
  if (taxaPct > 0) {
    ctx.beginPath();
    ctx.arc(gx, gy, 62, -Math.PI / 2, -Math.PI / 2 + (Math.min(100, taxaPct) / 100) * Math.PI * 2);
    ctx.strokeStyle = taxaPct >= 80 ? '#34d399' : '#d4a373';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '700 32px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${taxaPct}%`, gx, gy + 8);
  ctx.fillStyle = '#d4a373';
  ctx.font = '700 11px system-ui, -apple-system, sans-serif';
  ctx.fillText('PRONTIDÃO', gx, gy + 29);
  ctx.textAlign = 'left';

  // Faixa Destaques Executivos
  const destY = 236;
  const destH = 104;
  ctx.fillStyle = '#fdf8f3';
  retArredondado(ctx, PAD, destY, W - PAD * 2, destH, 12);
  ctx.fill();
  ctx.strokeStyle = '#ead9c6';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#d4a373';
  ctx.fillRect(PAD, destY + 2, 6, destH - 4);
  ctx.fillStyle = '#6b1822';
  ctx.font = '700 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('DESTAQUES EXECUTIVOS', PAD + 26, destY + 28);
  (dados?.destaques || []).slice(0, 3).forEach((ins, i) => {
    const iy = destY + 53 + i * 22;
    ctx.fillStyle = '#d4a373';
    ctx.beginPath();
    ctx.arc(PAD + 30, iy - 5, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.font = '500 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(ins).slice(0, 125), PAD + 44, iy);
  });

  // 5 KPI cards elevados
  const kY = 364;
  const kH = 148;
  const kGap = 22;
  const kW = (W - PAD * 2 - kGap * 4) / 5;
  const kpiDefs = [
    { label: 'TOTAL NO ESCOPO', val: k.totalPessoas, sub: `${k.conformidadeMediaPct}% docs em média`, cor: '#0f172a' },
    { label: 'CONCLUÍDAS', val: k.concluidas, sub: `${feitas} presenc. · ${remotas} remota(s)`, cor: '#059669' },
    { label: 'EM ANDAMENTO', val: k.pendentes, sub: k.ressalvas > 0 ? `${k.ressalvas} com ressalva` : 'Sem ressalvas', cor: '#d97706' },
    { label: 'RISCO CLT (10D)', val: k.cltCriticos, sub: k.cltCriticos > 0 ? 'Ação imediata' : 'Dentro do prazo', cor: k.cltCriticos > 0 ? '#e11d48' : '#059669' },
    { label: 'ASOS EM ABERTO', val: k.examesAbertos, sub: k.examesAbertos > 0 ? 'Aguardando clínica' : 'Fila zerada', cor: '#0369a1' },
  ];
  kpiDefs.forEach((c, i) => {
    const x = PAD + i * (kW + kGap);
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.05)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#ffffff';
    retArredondado(ctx, x, kY, kW, kH, 14);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.2;
    retArredondado(ctx, x, kY, kW, kH, 14);
    ctx.stroke();

    ctx.fillStyle = c.cor;
    ctx.fillRect(x + 1, kY + 1, kW - 2, 6);
    ctx.fillStyle = '#64748b';
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(c.label, x + 22, kY + 38);
    ctx.fillStyle = c.cor;
    ctx.font = '700 50px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(c.val), x + 22, kY + 98);
    ctx.fillStyle = '#64748b';
    ctx.font = '400 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(c.sub, x + 22, kY + 128);
  });

  // Pipeline segmentado
  const pipeY = 538;
  ctx.fillStyle = '#475569';
  ctx.font = '700 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('PIPELINE DE STATUS DA OPERAÇÃO', PAD, pipeY + 14);
  const segs = [
    { label: 'Presenciais', val: feitas, cor: '#059669' },
    { label: 'Remotas', val: remotas, cor: '#4f46e5' },
    { label: 'Em andamento', val: Math.max(0, k.pendentes - k.cltCriticos), cor: '#d97706' },
    { label: 'CLT crítico', val: k.cltCriticos, cor: '#e11d48' },
  ];
  let lx = W - PAD;
  ctx.font = '600 13px system-ui, -apple-system, sans-serif';
  for (const s of [...segs].reverse()) {
    const txt = `${s.label} (${s.val})`;
    const tw = ctx.measureText(txt).width;
    lx -= tw + 26;
    ctx.fillStyle = s.cor;
    retArredondado(ctx, lx, pipeY + 3, 12, 12, 3);
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.fillText(txt, lx + 18, pipeY + 14);
    lx -= 12;
  }
  const barW = W - PAD * 2;
  ctx.fillStyle = '#e2e8f0';
  retArredondado(ctx, PAD, pipeY + 26, barW, 20, 10);
  ctx.fill();
  ctx.save();
  retArredondado(ctx, PAD, pipeY + 26, barW, 20, 10);
  ctx.clip();
  const somaSeg = Math.max(1, segs.reduce((a, s) => a + s.val, 0));
  let bx = PAD;
  for (const s of segs) {
    if (s.val <= 0) continue;
    const sw = (s.val / somaSeg) * barW;
    ctx.fillStyle = s.cor;
    ctx.fillRect(bx, pipeY + 26, sw, 20);
    bx += sw;
  }
  ctx.restore();

  // 3 Painéis gráficos
  const cY = 610;
  const cH = 340;
  const cGap = 24;
  const cW = (W - PAD * 2 - cGap * 2) / 3;

  const drawCard = (x, title) => {
    ctx.fillStyle = '#ffffff';
    retArredondado(ctx, x, cY, cW, cH, 16);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(title, x + 26, cY + 36);
    ctx.strokeStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.moveTo(x + 26, cY + 52);
    ctx.lineTo(x + cW - 26, cY + 52);
    ctx.stroke();
  };

  // Card 1: Donut Modalidades
  drawCard(PAD, 'DISTRIBUIÇÃO POR MODALIDADE');
  const mods = dados?.porModalidade || [];
  const dcx = PAD + 146;
  const dcy = cY + 196;
  if (mods.length === 0) {
    ctx.beginPath();
    ctx.arc(dcx, dcy, 80, 0, Math.PI * 2);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 30;
    ctx.stroke();
  } else {
    let ang = -Math.PI / 2;
    const totM = Math.max(1, mods.reduce((a, m) => a + m.count, 0));
    for (const m of mods) {
      const span = (m.count / totM) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(dcx, dcy, 80, ang, ang + Math.max(0.05, span - 0.025));
      ctx.strokeStyle = m.cor || '#475569';
      ctx.lineWidth = 30;
      ctx.stroke();
      ang += span;
    }
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 36px system-ui, -apple-system, sans-serif';
  ctx.fillText(String(k.totalPessoas), dcx, dcy + 6);
  ctx.fillStyle = '#64748b';
  ctx.font = '700 11px system-ui, -apple-system, sans-serif';
  ctx.fillText('PESSOAS', dcx, dcy + 26);
  ctx.textAlign = 'left';

  let mly = cY + 108;
  for (const m of mods.slice(0, 5)) {
    ctx.fillStyle = m.cor || '#475569';
    retArredondado(ctx, PAD + 286, mly - 11, 14, 14, 4);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(m.label, PAD + 310, mly + 2);
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'right';
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${m.count} (${m.pct}%)`, PAD + cW - 26, mly + 2);
    ctx.textAlign = 'left';
    mly += 42;
  }

  // Card 2: Barras empilhadas por Cliente
  const cx2 = PAD + cW + cGap;
  drawCard(cx2, 'STATUS POR CLIENTE / PROJETO');
  const clis = dados?.porCliente || [];
  const maxCli = Math.max(1, ...clis.map((c) => c.total));
  let cy2 = cY + 90;
  for (const c of clis.slice(0, 5)) {
    const conc = c.concluidas ?? Math.max(0, c.total - c.pendentes);
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(c.label).slice(0, 26), cx2 + 26, cy2);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748b';
    ctx.font = '500 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${conc} ok · ${c.pendentes} p.`, cx2 + cW - 26, cy2);
    ctx.textAlign = 'left';

    const iw = cW - 52;
    ctx.fillStyle = '#f1f5f9';
    retArredondado(ctx, cx2 + 26, cy2 + 9, iw, 13, 6.5);
    ctx.fill();
    const tw = (c.total / maxCli) * iw;
    const okw = c.total > 0 ? (conc / c.total) * tw : 0;
    ctx.save();
    retArredondado(ctx, cx2 + 26, cy2 + 9, Math.max(6, tw), 13, 6.5);
    ctx.clip();
    if (okw > 0) {
      ctx.fillStyle = '#059669';
      ctx.fillRect(cx2 + 26, cy2 + 9, okw, 13);
    }
    if (tw - okw > 0) {
      ctx.fillStyle = '#d97706';
      ctx.fillRect(cx2 + 26 + okw, cy2 + 9, tw - okw, 13);
    }
    ctx.restore();
    cy2 += 48;
  }

  // Card 3: Radar de Gargalos por Setor
  const cx3 = PAD + (cW + cGap) * 2;
  drawCard(cx3, 'RADAR DE GARGALOS POR SETOR');
  const sets = dados?.gargalosPorSetor || [];
  const maxS = Math.max(1, ...sets.map((s) => s.count));
  let sy3 = cY + 94;
  for (const s of sets) {
    const crit = s.count >= 3;
    const aten = s.count > 0 && s.count < 3;
    const cor = crit ? '#e11d48' : aten ? '#d97706' : '#059669';
    const bg = crit ? '#ffe4e6' : aten ? '#fef3c7' : '#d1fae5';
    const badge = crit ? 'CRÍTICO' : aten ? 'ATENÇÃO' : 'EM DIA';

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(s.label, cx3 + 26, sy3);

    ctx.fillStyle = bg;
    retArredondado(ctx, cx3 + cW - 118, sy3 - 17, 92, 24, 12);
    ctx.fill();
    ctx.fillStyle = cor;
    ctx.textAlign = 'center';
    ctx.font = '700 11px system-ui, -apple-system, sans-serif';
    ctx.fillText(badge, cx3 + cW - 72, sy3 - 1);
    ctx.textAlign = 'left';

    const iw = cW - 102;
    ctx.fillStyle = '#f1f5f9';
    retArredondado(ctx, cx3 + 26, sy3 + 12, iw, 11, 5.5);
    ctx.fill();
    if (s.count > 0) {
      ctx.fillStyle = cor;
      retArredondado(ctx, cx3 + 26, sy3 + 12, Math.max(8, (s.count / maxS) * iw), 11, 5.5);
      ctx.fill();
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = cor;
    ctx.font = '700 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(s.count), cx3 + cW - 26, sy3 + 24);
    ctx.textAlign = 'left';
    sy3 += 62;
  }

  // Quadro da Equipe em 2 colunas com avatares de iniciais e mini barras
  const qY = 978;
  const qH = 236;
  ctx.fillStyle = '#ffffff';
  retArredondado(ctx, PAD, qY, W - PAD * 2, qH, 16);
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('QUADRO RESUMIDO DA EQUIPE', PAD + 26, qY + 34);

  const pessoas = (dados?.pessoas || []).slice(0, 6);
  pessoas.forEach((p, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const px = PAD + 28 + col * 912;
    const py = qY + 62 + row * 56;
    const stCor = p.status === 'homologado' ? '#059669' : p.status === 'remoto' ? '#4f46e5' : '#d97706';
    const stBg = p.status === 'homologado' ? '#d1fae5' : p.status === 'remoto' ? '#e0e7ff' : '#fef3c7';
    const stLbl = p.status === 'homologado' ? 'Concluída' : p.status === 'remoto' ? 'Remota' : 'Pendente';

    // Avatar
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.arc(px + 20, py + 14, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.textAlign = 'center';
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(iniciais(p.nome), px + 20, py + 19);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(p.nome).slice(0, 32), px + 54, py + 11);
    ctx.fillStyle = '#64748b';
    ctx.font = '400 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${String(p.empresa).slice(0, 18)} · ${p.modalidade} · ${p.dataHomologacao}`, px + 54, py + 30);

    // Mini barra docs
    const pctD = Math.min(100, Math.max(0, Number(p.pctDocs) || 0));
    ctx.fillStyle = '#e2e8f0';
    retArredondado(ctx, px + 545, py + 10, 96, 9, 4.5);
    ctx.fill();
    ctx.fillStyle = pctD >= 100 ? '#059669' : pctD >= 60 ? '#d97706' : '#e11d48';
    retArredondado(ctx, px + 545, py + 10, Math.max(6, (pctD / 100) * 96), 9, 4.5);
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.font = '600 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(p.docsResumo, px + 652, py + 19);

    // Status pill
    ctx.fillStyle = stBg;
    retArredondado(ctx, px + 738, py + 1, 108, 26, 13);
    ctx.fill();
    ctx.fillStyle = stCor;
    ctx.textAlign = 'center';
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(stLbl, px + 792, py + 18);
    ctx.textAlign = 'left';
  });

  // Rodapé editorial
  ctx.fillStyle = '#64748b';
  ctx.font = '400 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Tarhget Log Consultoria e Serviços LTDA  ·  Fortaleza/CE  ·  Documento Executivo Confidencial  ·  ${dados?.dataGeracao || ''}`,
    PAD,
    1248,
  );

  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
