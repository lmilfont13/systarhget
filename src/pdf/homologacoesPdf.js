import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { formatarDataBr } from '../lib/mandabem';
import { calcularPrazoClt10Dias, confrontarDocumentosLegais } from '../lib/homologacao';

const LARGURA = 841.89; // A4 paisagem
const ALTURA = 595.28;
const MARGEM = 32;

function limparWinAnsi(texto) {
  return String(texto ?? '')
    .replace(/\u2714\uFE0F|\u2714|\u2713/g, 'OK')
    .replace(/\u274C|\u2715/g, 'X')
    .replace(/\u26A0\uFE0F|\u26A0/g, '!')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\u2022\u00B7]/g, '-')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cortarTexto(texto, maxChars) {
  const limpo = limparWinAnsi(texto);
  if (limpo.length <= maxChars) return limpo;
  return `${limpo.slice(0, Math.max(0, maxChars - 3))}...`;
}

function statusRotulo(status) {
  if (status === 'homologado') return 'Feita';
  if (status === 'remoto') return 'Remota';
  if (status === 'cancelado') return 'Cancelado';
  if (status === 'apto') return 'Apto';
  return 'Pendente';
}

export async function gerarPdfHomologacoesBytes(itens = []) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const lista = Array.isArray(itens) ? itens : [];
  const feitas = lista.filter((i) => i.status === 'homologado').length;
  const remotas = lista.filter((i) => i.status === 'remoto').length;
  const pendentes = lista.filter((i) => !['homologado', 'remoto', 'cancelado'].includes(i.status)).length;
  const comRessalva = lista.filter((i) => String(i.ressalva_pos_homologacao || '').trim().length > 0).length;

  const agora = new Date();
  const emissao = `${String(agora.getDate()).padStart(2, '0')}/${String(agora.getMonth() + 1).padStart(2, '0')}/${agora.getFullYear()} ${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;

  const colunas = [
    { label: 'Colaborador / CPF', x: MARGEM, w: 185 },
    { label: 'Cliente / Modalidade', x: MARGEM + 185, w: 120 },
    { label: 'Desl. / Prazo CLT', x: MARGEM + 305, w: 92 },
    { label: 'Homolog. / Local', x: MARGEM + 397, w: 92 },
    { label: 'Status', x: MARGEM + 489, w: 58 },
    { label: 'Docs', x: MARGEM + 547, w: 42 },
    { label: 'Pendencias / Ressalvas', x: MARGEM + 589, w: 188 },
  ];

  const desenharCabecalhoPagina = (page, numeroPagina) => {
    page.drawRectangle({
      x: 0,
      y: ALTURA - 58,
      width: LARGURA,
      height: 58,
      color: rgb(0.45, 0.11, 0.14),
    });
    page.drawText('TARHGET LOG CONSULTORIA E SERVICOS LTDA', {
      x: MARGEM,
      y: ALTURA - 25,
      size: 13,
      font: bold,
      color: rgb(1, 1, 1),
    });
    page.drawText(limparWinAnsi(`Relatorio de Homologacoes e Contratacoes  -  Emitido em ${emissao}  -  Pagina ${numeroPagina}`), {
      x: MARGEM,
      y: ALTURA - 43,
      size: 8.5,
      font,
      color: rgb(0.95, 0.88, 0.88),
    });

    const resumoTxt = `Total: ${lista.length}   |   Feitas: ${feitas}   |   Remotas: ${remotas}   |   Pendentes: ${pendentes}   |   Com Ressalva: ${comRessalva}`;
    page.drawText(limparWinAnsi(resumoTxt), {
      x: MARGEM,
      y: ALTURA - 78,
      size: 9,
      font: bold,
      color: rgb(0.18, 0.22, 0.28),
    });

    // Cabeçalho da tabela
    const yHead = ALTURA - 102;
    page.drawRectangle({
      x: MARGEM,
      y: yHead - 6,
      width: LARGURA - MARGEM * 2,
      height: 20,
      color: rgb(0.94, 0.95, 0.97),
    });
    for (const c of colunas) {
      page.drawText(limparWinAnsi(c.label), {
        x: c.x + 3,
        y: yHead,
        size: 7.5,
        font: bold,
        color: rgb(0.25, 0.29, 0.35),
      });
    }
    return yHead - 22;
  };

  let paginaNum = 1;
  let page = pdf.addPage([LARGURA, ALTURA]);
  let y = desenharCabecalhoPagina(page, paginaNum);

  for (const item of lista) {
    if (y < 48) {
      paginaNum += 1;
      page = pdf.addPage([LARGURA, ALTURA]);
      y = desenharCabecalhoPagina(page, paginaNum);
    }

    const conf = confrontarDocumentosLegais(item?.documentos_entregues, item?.tipo_contratacao, item);
    const prazoClt = calcularPrazoClt10Dias(item);
    const st = statusRotulo(item?.status);

    const corLinha = item?.status === 'homologado'
      ? rgb(0.96, 0.99, 0.97)
      : item?.status === 'remoto'
        ? rgb(0.96, 0.97, 1)
        : rgb(1, 1, 1);

    page.drawRectangle({
      x: MARGEM,
      y: y - 14,
      width: LARGURA - MARGEM * 2,
      height: 28,
      color: corLinha,
      borderColor: rgb(0.88, 0.9, 0.92),
      borderWidth: 0.4,
    });

    // Colaborador / CPF
    page.drawText(cortarTexto(item?.candidato_nome || '-', 34), {
      x: colunas[0].x + 3,
      y: y + 2,
      size: 7.5,
      font: bold,
      color: rgb(0.1, 0.12, 0.16),
    });
    page.drawText(cortarTexto(`CPF: ${item?.cpf || '-'} ${item?.matricula ? `| Mat: ${item.matricula}` : ''}`, 36), {
      x: colunas[0].x + 3,
      y: y - 9,
      size: 6.8,
      font,
      color: rgb(0.38, 0.42, 0.48),
    });

    // Cliente / Modalidade
    page.drawText(cortarTexto(item?.empresa_nome || '-', 22), {
      x: colunas[1].x + 3,
      y: y + 2,
      size: 7.3,
      font,
      color: rgb(0.15, 0.18, 0.22),
    });
    page.drawText(cortarTexto(item?.tipo_contratacao || '-', 24), {
      x: colunas[1].x + 3,
      y: y - 9,
      size: 6.8,
      font,
      color: rgb(0.38, 0.42, 0.48),
    });

    // Desligamento / Prazo CLT
    page.drawText(cortarTexto(prazoClt?.dataDesligamento ? formatarDataBr(prazoClt.dataDesligamento) : '-', 16), {
      x: colunas[2].x + 3,
      y: y + 2,
      size: 7.2,
      font,
      color: rgb(0.15, 0.18, 0.22),
    });
    page.drawText(cortarTexto(prazoClt?.dataLimiteClt ? `CLT: ${formatarDataBr(prazoClt.dataLimiteClt)}` : '-', 18), {
      x: colunas[2].x + 3,
      y: y - 9,
      size: 6.6,
      font,
      color: prazoClt?.vencido ? rgb(0.75, 0.12, 0.18) : rgb(0.38, 0.42, 0.48),
    });

    // Homologação / Local
    page.drawText(cortarTexto(item?.data_homologacao ? formatarDataBr(item.data_homologacao) : '-', 16), {
      x: colunas[3].x + 3,
      y: y + 2,
      size: 7.2,
      font,
      color: rgb(0.15, 0.18, 0.22),
    });
    const localStr = item?.local_homologacao || (item?.status === 'remoto' ? 'TEAMS' : '-');
    page.drawText(cortarTexto(localStr, 18), {
      x: colunas[3].x + 3,
      y: y - 9,
      size: 6.6,
      font,
      color: rgb(0.38, 0.42, 0.48),
    });

    // Status
    page.drawText(st, {
      x: colunas[4].x + 3,
      y: y - 2,
      size: 7.3,
      font: bold,
      color:
        item?.status === 'homologado'
          ? rgb(0.05, 0.5, 0.3)
          : item?.status === 'remoto'
            ? rgb(0.28, 0.26, 0.72)
            : rgb(0.65, 0.32, 0.05),
    });

    // Docs
    page.drawText(`${conf.totalAtendidos}/${conf.totalObrigatorios}`, {
      x: colunas[5].x + 3,
      y: y - 2,
      size: 7.2,
      font: bold,
      color: rgb(0.2, 0.24, 0.3),
    });

    // Pendências / Ressalvas
    const pendTxt = item?.status === 'homologado'
      ? 'Concluida'
      : item?.status === 'remoto'
        ? 'Remota (sem pendencia)'
        : conf.faltantes.length > 0
          ? conf.faltantes.map((d) => d.label.split(' (')[0]).join(', ')
          : 'Completa';
    page.drawText(cortarTexto(pendTxt, 40), {
      x: colunas[6].x + 3,
      y: y + 2,
      size: 6.8,
      font,
      color: rgb(0.2, 0.24, 0.3),
    });
    if (item?.ressalva_pos_homologacao) {
      page.drawText(cortarTexto(`Ressalva: ${item.ressalva_pos_homologacao}`, 42), {
        x: colunas[6].x + 3,
        y: y - 9,
        size: 6.4,
        font: bold,
        color: rgb(0.7, 0.32, 0.04),
      });
    }

    y -= 30;
  }

  return await pdf.save();
}

export async function baixarPdfHomologacoes(itens = [], nomeArquivo = 'relatorio-homologacoes-tarhget.pdf') {
  const bytes = await gerarPdfHomologacoesBytes(itens);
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
