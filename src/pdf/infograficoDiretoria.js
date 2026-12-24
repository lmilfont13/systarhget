import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const A4_W = 841.89; // paisagem
const A4_H = 595.28;
const M = 32;

const BORDO = rgb(0.45, 0.11, 0.14);
const TINTA = rgb(0.09, 0.11, 0.16);
const CINZA = rgb(0.4, 0.45, 0.52);
const BORDA = rgb(0.88, 0.9, 0.93);
const FUNDO_CARD = rgb(0.97, 0.98, 0.99);
const VERDE = rgb(0.06, 0.55, 0.35);
const AMBAR = rgb(0.76, 0.45, 0.05);
const ROSE = rgb(0.78, 0.16, 0.24);
const AZUL = rgb(0.18, 0.42, 0.78);
const VIOLETA = rgb(0.42, 0.28, 0.72);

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

function uint8ParaBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export async function gerarInfograficoPdfBytes(dados) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const k = dados?.kpis || {
    totalPessoas: 0,
    concluidas: 0,
    pendentes: 0,
    cltCriticos: 0,
    conformidadeMediaPct: 100,
    examesAbertos: 0,
    ressalvas: 0,
  };

  // === PÁGINA 1: INFOGRÁFICO EXECUTIVO ===
  const p1 = pdf.addPage([A4_W, A4_H]);

  // Cabeçalho bordô Tarhget
  p1.drawRectangle({ x: 0, y: A4_H - 78, width: A4_W, height: 78, color: BORDO });
  p1.drawText('TARHGET LOG CONSULTORIA E SERVICOS LTDA', {
    x: M,
    y: A4_H - 28,
    size: 10,
    font: bold,
    color: rgb(0.95, 0.85, 0.85),
  });
  p1.drawText(cortar(dados?.titulo || 'Resumo Executivo - Homologacoes', 64), {
    x: M,
    y: A4_H - 50,
    size: 18,
    font: bold,
    color: rgb(1, 1, 1),
  });
  p1.drawText(cortar(dados?.subtitulo || `Gerado em ${dados?.dataGeracao || ''}`, 90), {
    x: M,
    y: A4_H - 66,
    size: 9,
    font,
    color: rgb(0.95, 0.88, 0.88),
  });

  // 5 cards de KPI
  const cards = [
    { label: 'TOTAL PESSOAS', val: String(k.totalPessoas), cor: TINTA },
    { label: 'CONCLUIDAS', val: String(k.concluidas), cor: VERDE },
    { label: 'PENDENTES', val: String(k.pendentes), cor: AMBAR },
    { label: 'CLT 10D CRITICO', val: String(k.cltCriticos), cor: k.cltCriticos > 0 ? ROSE : VERDE },
    { label: 'ASOS EM ABERTO', val: String(k.examesAbertos), cor: AZUL },
  ];
  const gap = 12;
  const cardW = (A4_W - M * 2 - gap * 4) / 5;
  const cardY = A4_H - 166;
  const cardH = 68;

  cards.forEach((c, idx) => {
    const cx = M + idx * (cardW + gap);
    p1.drawRectangle({
      x: cx,
      y: cardY,
      width: cardW,
      height: cardH,
      color: FUNDO_CARD,
      borderColor: BORDA,
      borderWidth: 0.8,
    });
    p1.drawRectangle({ x: cx, y: cardY + cardH - 4, width: cardW, height: 4, color: c.cor });
    p1.drawText(c.label, { x: cx + 12, y: cardY + cardH - 22, size: 7.5, font: bold, color: CINZA });
    p1.drawText(c.val, { x: cx + 12, y: cardY + 18, size: 24, font: bold, color: c.cor });
  });

  // Barra de conformidade documental média
  const barY = cardY - 46;
  const barW = A4_W - M * 2;
  p1.drawText(`Conformidade Documental Media: ${k.conformidadeMediaPct}%`, {
    x: M,
    y: barY + 20,
    size: 10,
    font: bold,
    color: TINTA,
  });
  if (k.ressalvas > 0) {
    p1.drawText(`Ressalvas pos-homologacao: ${k.ressalvas}`, {
      x: A4_W - M - 165,
      y: barY + 20,
      size: 9,
      font: bold,
      color: AMBAR,
    });
  }
  p1.drawRectangle({ x: M, y: barY, width: barW, height: 14, color: rgb(0.91, 0.93, 0.95) });
  const fillW = Math.max(4, Math.round((Math.min(100, Math.max(0, k.conformidadeMediaPct)) / 100) * barW));
  p1.drawRectangle({
    x: M,
    y: barY,
    width: fillW,
    height: 14,
    color: k.conformidadeMediaPct >= 80 ? VERDE : k.conformidadeMediaPct >= 50 ? AMBAR : ROSE,
  });

  // 3 gráficos de barras horizontais lado a lado
  const chartY = 66;
  const chartH = barY - chartY - 26;
  const chartGap = 16;
  const chartW = (A4_W - M * 2 - chartGap * 2) / 3;

  const desenharGrafico = (x, titulo, itens, corBarra, labelExtra) => {
    p1.drawRectangle({
      x,
      y: chartY,
      width: chartW,
      height: chartH,
      color: rgb(1, 1, 1),
      borderColor: BORDA,
      borderWidth: 0.8,
    });
    p1.drawText(titulo, { x: x + 14, y: chartY + chartH - 22, size: 9.5, font: bold, color: TINTA });
    p1.drawLine({
      start: { x: x + 14, y: chartY + chartH - 30 },
      end: { x: x + chartW - 14, y: chartY + chartH - 30 },
      thickness: 0.6,
      color: BORDA,
    });

    if (!itens || itens.length === 0) {
      p1.drawText('Sem dados neste filtro.', { x: x + 14, y: chartY + chartH - 54, size: 8.5, font, color: CINZA });
      return;
    }

    const maxVal = Math.max(1, ...itens.map((it) => Number(it.count ?? it.total) || 0));
    let ry = chartY + chartH - 52;
    const innerW = chartW - 28;
    for (const it of itens.slice(0, 6)) {
      if (ry < chartY + 18) break;
      const val = Number(it.count ?? it.total) || 0;
      const pct = val / maxVal;
      p1.drawText(cortar(it.label, 24), { x: x + 14, y: ry + 12, size: 8, font: bold, color: TINTA });
      const extraTxt = labelExtra(it);
      p1.drawText(extraTxt, { x: x + chartW - 14 - extraTxt.length * 4.2, y: ry + 12, size: 7.8, font, color: CINZA });
      p1.drawRectangle({ x: x + 14, y: ry, width: innerW, height: 8, color: rgb(0.93, 0.94, 0.96) });
      p1.drawRectangle({ x: x + 14, y: ry, width: Math.max(3, Math.round(pct * innerW)), height: 8, color: corBarra });
      ry -= 36;
    }
  };

  desenharGrafico(
    M,
    'Por Modalidade',
    dados?.porModalidade || [],
    VIOLETA,
    (it) => `${it.count} (${it.pct}%)`,
  );
  desenharGrafico(
    M + chartW + chartGap,
    'Volume por Cliente',
    dados?.porCliente || [],
    AZUL,
    (it) => `${it.total} (${it.pendentes} pend.)`,
  );
  desenharGrafico(
    M + (chartW + chartGap) * 2,
    'Gargalos por Setor',
    dados?.gargalosPorSetor || [],
    ROSE,
    (it) => `${it.count} pend.`,
  );

  p1.drawText('Tarhget Log Consultoria e Servicos LTDA  -  Fortaleza/CE  -  Infografico Executivo', {
    x: M,
    y: 26,
    size: 8,
    font,
    color: CINZA,
  });

  // === PÁGINA 2+: LISTA DE PESSOAS ===
  const pessoas = Array.isArray(dados?.pessoas) ? dados.pessoas : [];
  if (pessoas.length > 0) {
    const cols = [
      { label: 'Colaborador', x: M, w: 225 },
      { label: 'Cliente', x: M + 225, w: 135 },
      { label: 'Modal.', x: M + 360, w: 62 },
      { label: 'Homolog.', x: M + 422, w: 72 },
      { label: 'Prazo CLT', x: M + 494, w: 78 },
      { label: 'Docs', x: M + 572, w: 50 },
      { label: 'Status / Ressalva', x: M + 622, w: 155 },
    ];

    const desenharHeaderTabela = (pg, num) => {
      pg.drawRectangle({ x: 0, y: A4_H - 52, width: A4_W, height: 52, color: BORDO });
      pg.drawText(cortar(`${dados?.titulo || 'Resumo Executivo'} - Lista de Pessoas`, 68), {
        x: M,
        y: A4_H - 26,
        size: 13,
        font: bold,
        color: rgb(1, 1, 1),
      });
      pg.drawText(`Pagina ${num}  -  Emitido em ${dados?.dataGeracao || ''}`, {
        x: M,
        y: A4_H - 42,
        size: 8,
        font,
        color: rgb(0.95, 0.88, 0.88),
      });
      const hy = A4_H - 76;
      pg.drawRectangle({ x: M, y: hy - 6, width: A4_W - M * 2, height: 18, color: rgb(0.94, 0.95, 0.97) });
      for (const c of cols) {
        pg.drawText(c.label, { x: c.x + 4, y: hy, size: 7.5, font: bold, color: CINZA });
      }
      return hy - 22;
    };

    let pagNum = 2;
    let pg = pdf.addPage([A4_W, A4_H]);
    let y = desenharHeaderTabela(pg, pagNum);

    for (const p of pessoas) {
      if (y < 42) {
        pagNum += 1;
        pg = pdf.addPage([A4_W, A4_H]);
        y = desenharHeaderTabela(pg, pagNum);
      }
      const stTxt = p.status === 'homologado' ? 'Feita' : p.status === 'remoto' ? 'Remota' : 'Pendente';
      const corLinha = p.status === 'homologado'
        ? rgb(0.96, 0.99, 0.97)
        : p.status === 'remoto'
          ? rgb(0.96, 0.97, 1)
          : rgb(1, 1, 1);

      pg.drawRectangle({
        x: M,
        y: y - 7,
        width: A4_W - M * 2,
        height: 20,
        color: corLinha,
        borderColor: BORDA,
        borderWidth: 0.4,
      });
      pg.drawText(cortar(p.nome, 39), { x: cols[0].x + 4, y, size: 7.5, font: bold, color: TINTA });
      pg.drawText(cortar(p.empresa, 24), { x: cols[1].x + 4, y, size: 7.2, font, color: TINTA });
      pg.drawText(cortar(p.modalidade, 10), { x: cols[2].x + 4, y, size: 7.2, font, color: CINZA });
      pg.drawText(cortar(p.dataHomologacao, 12), { x: cols[3].x + 4, y, size: 7.2, font, color: TINTA });
      pg.drawText(cortar(p.prazoClt, 12), {
        x: cols[4].x + 4,
        y,
        size: 7.2,
        font: p.cltVencido || p.cltUrgente ? bold : font,
        color: p.cltVencido ? ROSE : p.cltUrgente ? AMBAR : CINZA,
      });
      pg.drawText(p.docsResumo, { x: cols[5].x + 4, y, size: 7.2, font: bold, color: TINTA });
      pg.drawText(
        cortar(p.ressalva ? `${stTxt} - ${p.ressalva}` : stTxt, 32),
        {
          x: cols[6].x + 4,
          y,
          size: 7.2,
          font: bold,
          color: p.status === 'homologado' ? VERDE : p.status === 'remoto' ? AZUL : AMBAR,
        },
      );
      y -= 21;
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

function retanguloArredondado(ctx, x, y, w, h, r) {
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

export async function baixarInfograficoPng(dados, nomeArquivo = 'infografico-diretoria-tarhget.png') {
  const W = 1600;
  const H = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Fundo
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, W, H);

  // Header bordô Tarhget
  ctx.fillStyle = '#731c24';
  ctx.fillRect(0, 0, W, 140);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('TARHGET LOG CONSULTORIA E SERVIÇOS LTDA', 64, 48);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 36px system-ui, -apple-system, sans-serif';
  ctx.fillText(String(dados?.titulo || 'Resumo Executivo').slice(0, 58), 64, 92);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '400 19px system-ui, -apple-system, sans-serif';
  ctx.fillText(String(dados?.subtitulo || '').slice(0, 88), 64, 122);

  const k = dados?.kpis || {
    totalPessoas: 0,
    concluidas: 0,
    pendentes: 0,
    cltCriticos: 0,
    conformidadeMediaPct: 100,
    examesAbertos: 0,
  };

  // 5 KPI cards
  const kpis = [
    { label: 'TOTAL PESSOAS', val: k.totalPessoas, cor: '#0f172a' },
    { label: 'CONCLUÍDAS', val: k.concluidas, cor: '#059669' },
    { label: 'PENDENTES', val: k.pendentes, cor: '#d97706' },
    { label: 'CLT 10D CRÍTICO', val: k.cltCriticos, cor: k.cltCriticos > 0 ? '#e11d48' : '#059669' },
    { label: 'ASOS EM ABERTO', val: k.examesAbertos, cor: '#2563eb' },
  ];
  const gap = 22;
  const cw = (W - 128 - gap * 4) / 5;
  kpis.forEach((c, idx) => {
    const x = 64 + idx * (cw + gap);
    const y = 176;
    ctx.fillStyle = '#ffffff';
    retanguloArredondado(ctx, x, y, cw, 126, 14);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = c.cor;
    ctx.fillRect(x + 1, y + 1, cw - 2, 7);
    ctx.fillStyle = '#64748b';
    ctx.font = '700 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(c.label, x + 22, y + 40);
    ctx.fillStyle = c.cor;
    ctx.font = '700 48px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(c.val), x + 22, y + 100);
  });

  // Barra de conformidade
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Conformidade documental média: ${k.conformidadeMediaPct}%`, 64, 352);
  ctx.fillStyle = '#e2e8f0';
  retanguloArredondado(ctx, 64, 368, W - 128, 22, 11);
  ctx.fill();
  const fw = Math.max(12, Math.round((Math.min(100, Math.max(0, k.conformidadeMediaPct)) / 100) * (W - 128)));
  ctx.fillStyle = k.conformidadeMediaPct >= 80 ? '#059669' : k.conformidadeMediaPct >= 50 ? '#d97706' : '#e11d48';
  retanguloArredondado(ctx, 64, 368, fw, 22, 11);
  ctx.fill();

  // 3 gráficos de barras horizontais
  const drawChart = (x, titulo, itens, cor, fmt) => {
    const ch = 285;
    const width = (W - 128 - 48) / 3;
    ctx.fillStyle = '#ffffff';
    retanguloArredondado(ctx, x, 424, width, ch, 14);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(titulo, x + 24, 462);

    const maxVal = Math.max(1, ...(itens || []).map((i) => Number(i.count ?? i.total) || 0));
    let y = 498;
    for (const it of (itens || []).slice(0, 4)) {
      const val = Number(it.count ?? it.total) || 0;
      ctx.fillStyle = '#334155';
      ctx.font = '600 15px system-ui, -apple-system, sans-serif';
      ctx.fillText(String(it.label).slice(0, 22), x + 24, y);
      const txt = fmt(it);
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'right';
      ctx.fillText(txt, x + width - 24, y);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#f1f5f9';
      retanguloArredondado(ctx, x + 24, y + 8, width - 48, 12, 6);
      ctx.fill();
      ctx.fillStyle = cor;
      retanguloArredondado(ctx, x + 24, y + 8, Math.max(6, Math.round((val / maxVal) * (width - 48))), 12, 6);
      ctx.fill();
      y += 50;
    }
  };
  const cw3 = (W - 128 - 48) / 3;
  drawChart(64, 'Por Modalidade', dados?.porModalidade || [], '#7c3aed', (i) => `${i.count} (${i.pct}%)`);
  drawChart(64 + cw3 + 24, 'Por Cliente', dados?.porCliente || [], '#2563eb', (i) => `${i.total} (${i.pendentes} pend.)`);
  drawChart(64 + (cw3 + 24) * 2, 'Gargalos por Setor', dados?.gargalosPorSetor || [], '#e11d48', (i) => `${i.count}`);

  // Resumo rápido de pessoas no rodapé
  ctx.fillStyle = '#ffffff';
  retanguloArredondado(ctx, 64, 738, W - 128, 196, 14);
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('Resumo da Equipe (principais registros)', 88, 774);

  const pessoas = (dados?.pessoas || []).slice(0, 6);
  pessoas.forEach((p, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const px = 88 + col * 720;
    const py = 812 + row * 38;
    const dotCor = p.status === 'homologado' ? '#059669' : p.status === 'remoto' ? '#4f46e5' : '#d97706';
    ctx.fillStyle = dotCor;
    ctx.beginPath();
    ctx.arc(px + 6, py - 5, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${String(p.nome).slice(0, 32)} · ${String(p.empresa).slice(0, 16)}`, px + 20, py);
    ctx.fillStyle = '#64748b';
    ctx.font = '400 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${p.modalidade} · ${p.docsResumo} · ${p.dataHomologacao}`, px + 440, py);
  });

  ctx.fillStyle = '#64748b';
  ctx.font = '400 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Fortaleza/CE · Infográfico Executivo gerado em ${dados?.dataGeracao || ''}`, 64, 968);

  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
