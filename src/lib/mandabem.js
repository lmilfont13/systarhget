import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export function soDigitos(v) {
  return String(v ?? '').replace(/\D/g, '');
}

export function normalizarTexto(v) {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatarMoeda(valor) {
  const n = Number(valor) || 0;
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Converte "YYYY-MM-DD" (ou "YYYY-MM-DD HH:MM:SS") para "DD/MM/AAAA". */
export function formatarDataBr(valor) {
  const s = String(valor ?? '').trim().slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return String(valor ?? '').trim();
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/** Converte "DD/MM/AAAA" para "YYYY-MM-DD" (ou "" se inválida). */
export function dataBrParaIso(valor) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(valor ?? '').trim());
  if (!m) return '';
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  const ano = Number(m[3]);
  const d = new Date(ano, mes - 1, dia);
  if (d.getFullYear() !== ano || d.getMonth() !== mes - 1 || d.getDate() !== dia) return '';
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** Aplica máscara DD/MM/AAAA enquanto o usuário digita. */
export function mascaraDataBr(valor) {
  const d = soDigitos(valor).slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

function paraBr(date) {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/** Retorna { inicio, fim } em DD/MM/AAAA para atalhos de período. */
export function calcularPeriodoAtalho(tipo, referencia = new Date()) {
  const hoje = new Date(referencia.getFullYear(), referencia.getMonth(), referencia.getDate());
  if (tipo === '7d' || tipo === '15d' || tipo === '30d') {
    const dias = tipo === '7d' ? 6 : tipo === '15d' ? 14 : 29;
    const ini = new Date(hoje);
    ini.setDate(ini.getDate() - dias);
    return { inicio: paraBr(ini), fim: paraBr(hoje) };
  }
  if (tipo === 'mes_atual') {
    const ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    return { inicio: paraBr(ini), fim: paraBr(hoje) };
  }
  if (tipo === 'mes_anterior') {
    const ini = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
    const fim = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
    return { inicio: paraBr(ini), fim: paraBr(fim) };
  }
  return { inicio: paraBr(hoje), fim: paraBr(hoje) };
}

/**
 * Tenta encontrar o promotor (funcionário) correspondente a um envio da Manda Bem.
 * Ordem: CPF exato -> Nome exato -> Tokens do nome (quando único).
 */
export function casarPromotor(envio, funcionarios = []) {
  const cpfEnvio = soDigitos(envio?.cpf);
  if (cpfEnvio.length === 11) {
    const porCpf = funcionarios.find((f) => soDigitos(f.cpf) === cpfEnvio);
    if (porCpf) return { promotor: porCpf, confianca: 'cpf' };
  }

  const nomeEnvio = normalizarTexto(envio?.destinatario);
  if (!nomeEnvio) return { promotor: null, confianca: 'nao_encontrado' };

  const exato = funcionarios.filter((f) => normalizarTexto(f.nome) === nomeEnvio);
  if (exato.length === 1) return { promotor: exato[0], confianca: 'nome' };

  const tokensEnvio = nomeEnvio.split(' ').filter((t) => t.length >= 2);
  if (tokensEnvio.length >= 2) {
    const parciais = funcionarios.filter((f) => {
      const tokensFunc = normalizarTexto(f.nome).split(' ').filter((t) => t.length >= 2);
      if (tokensFunc.length < 2) return false;
      const envioNoFunc = tokensEnvio.every((t) => tokensFunc.includes(t));
      const funcNoEnvio = tokensFunc.every((t) => tokensEnvio.includes(t));
      return envioNoFunc || funcNoEnvio;
    });
    if (parciais.length === 1) return { promotor: parciais[0], confianca: 'nome_parcial' };
  }

  return { promotor: null, confianca: 'nao_encontrado' };
}

/**
 * Monta a lista de conferência cruzando envios com funcionários e empresas.
 */
export function conciliarEnvios(envios = [], funcionarios = []) {
  return envios.map((envio, idx) => {
    const { promotor, confianca } = casarPromotor(envio, funcionarios);
    const valorMandaBem = Number(envio?.valor) || 0;
    return {
      uid: String(envio?.id || envio?.rastreio || `env-${idx}`),
      envio,
      promotorId: promotor?.id || '',
      empresaId: promotor?.empresa_id || '',
      confianca,
      valorMandaBem,
      valorCobrado: valorMandaBem,
      incluir: true,
      observacao: '',
    };
  });
}

/**
 * Agrupa os itens marcados para inclusão por empresa.
 */
export function resumirPorEmpresa(itens = [], empresas = []) {
  const mapaEmpresas = new Map(empresas.map((e) => [e.id, e]));
  const grupos = new Map();

  for (const item of itens) {
    if (!item.incluir) continue;
    const chave = item.empresaId || '__sem_empresa__';
    if (!grupos.has(chave)) {
      const emp = item.empresaId ? mapaEmpresas.get(item.empresaId) : null;
      grupos.set(chave, {
        empresaId: item.empresaId || '',
        empresaNome: emp?.nome || 'Sem empresa vinculada',
        empresaCnpj: emp?.cnpj || '',
        quantidade: 0,
        totalMandaBem: 0,
        totalCobrado: 0,
        itens: [],
      });
    }
    const g = grupos.get(chave);
    g.quantidade += 1;
    g.totalMandaBem += Number(item.valorMandaBem) || 0;
    g.totalCobrado += Number(item.valorCobrado) || 0;
    g.itens.push(item);
  }

  return [...grupos.values()].sort((a, b) => {
    if (!a.empresaId) return 1;
    if (!b.empresaId) return -1;
    return a.empresaNome.localeCompare(b.empresaNome, 'pt-BR');
  });
}

function escaparCsv(valor) {
  const s = String(valor ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

/**
 * Gera CSV compatível com Excel PT-BR (BOM UTF-8 + separador ";").
 */
export function gerarCsvEnvios(itens = [], empresas = [], funcionarios = []) {
  const mapaEmp = new Map(empresas.map((e) => [e.id, e]));
  const mapaFunc = new Map(funcionarios.map((f) => [f.id, f]));

  const cabecalho = [
    'Empresa',
    'Promotor',
    'CPF',
    'Conta',
    'CDC',
    'Destinatário (Manda Bem)',
    'Data',
    'Serviço',
    'Rastreio',
    'CEP',
    'Cidade/UF',
    'Valor Manda Bem',
    'Valor Cobrado',
    'Status',
    'Observação',
  ];

  const linhas = itens
    .filter((i) => i.incluir)
    .map((item) => {
      const emp = mapaEmp.get(item.empresaId);
      const func = mapaFunc.get(item.promotorId);
      const e = item.envio || {};
      const cidadeUf = [e.cidade, e.estado].filter(Boolean).join('/');
      return [
        emp?.nome || 'Sem empresa',
        func?.nome || 'Não vinculado',
        func?.cpf || e.cpf || '',
        func?.conta || '',
        func?.cdc || '',
        e.destinatario || '',
        formatarDataBr(e.data || ''),
        e.servico || '',
        e.rastreio || '',
        e.cep || '',
        cidadeUf,
        (Number(item.valorMandaBem) || 0).toFixed(2).replace('.', ','),
        (Number(item.valorCobrado) || 0).toFixed(2).replace('.', ','),
        e.status || '',
        item.observacao || '',
      ]
        .map(escaparCsv)
        .join(';');
    });

  return '\uFEFF' + [cabecalho.map(escaparCsv).join(';'), ...linhas].join('\r\n');
}

function textoPdf(v, max = 80) {
  return String(v ?? '')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/**
 * Gera um PDF de conferência / fatura de envios para uma empresa usando pdf-lib.
 */
export async function gerarPdfFaturaEmpresa({ empresa, itens = [], funcionarios = [], periodo }) {
  const mapaFunc = new Map(funcionarios.map((f) => [f.id, f]));
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const largura = 595.28; // A4
  const altura = 841.89;
  const margem = 40;
  let page = pdf.addPage([largura, altura]);
  let y = altura - 48;

  const corPrimaria = rgb(0.42, 0.11, 0.18);
  const corTexto = rgb(0.12, 0.14, 0.18);
  const corSuave = rgb(0.45, 0.48, 0.54);
  const corLinha = rgb(0.86, 0.88, 0.91);

  const desenharCabecalho = () => {
    page.drawText('TARHGET - CONFERENCIA DE ENVIOS (MANDA BEM)', {
      x: margem,
      y,
      size: 13,
      font: fontBold,
      color: corPrimaria,
    });
    y -= 18;
    page.drawText(`Empresa: ${textoPdf(empresa?.nome || 'Sem empresa vinculada', 70)}`, {
      x: margem,
      y,
      size: 10.5,
      font: fontBold,
      color: corTexto,
    });
    y -= 14;
    const sub = [
      empresa?.cnpj ? `CNPJ: ${textoPdf(empresa.cnpj, 24)}` : null,
      periodo?.start_date && periodo?.end_date ? `Periodo: ${periodo.start_date} a ${periodo.end_date}` : null,
      `Emitido em: ${new Date().toLocaleDateString('pt-BR')}`,
    ]
      .filter(Boolean)
      .join('   |   ');
    page.drawText(sub, { x: margem, y, size: 8.5, font, color: corSuave });
    y -= 14;
    page.drawLine({ start: { x: margem, y }, end: { x: largura - margem, y }, thickness: 1, color: corPrimaria });
    y -= 18;

    // Cabeçalho da tabela
    page.drawText('Data', { x: margem, y, size: 8.2, font: fontBold, color: corTexto });
    page.drawText('Promotor', { x: margem + 58, y, size: 8.2, font: fontBold, color: corTexto });
    page.drawText('Conta / CDC', { x: margem + 195, y, size: 8.2, font: fontBold, color: corTexto });
    page.drawText('Rastreio / Servico', { x: margem + 275, y, size: 8.2, font: fontBold, color: corTexto });
    page.drawText('Situacao', { x: margem + 390, y, size: 8.2, font: fontBold, color: corTexto });
    page.drawText('Valor', { x: largura - margem - 48, y, size: 8.2, font: fontBold, color: corTexto });
    y -= 6;
    page.drawLine({ start: { x: margem, y }, end: { x: largura - margem, y }, thickness: 0.6, color: corLinha });
    y -= 13;
  };

  desenharCabecalho();

  let totalCobrado = 0;
  for (const item of itens) {
    if (y < 72) {
      page = pdf.addPage([largura, altura]);
      y = altura - 48;
      desenharCabecalho();
    }
    const func = mapaFunc.get(item.promotorId);
    const e = item.envio || {};
    const valor = Number(item.valorCobrado) || 0;
    totalCobrado += valor;

    const contaCdc = [func?.conta, func?.cdc].filter(Boolean).join(' / ') || '-';
    const rastreioServ = [e.rastreio, e.servico].filter(Boolean).join(' - ') || '-';
    const situacao = /entregue/i.test(e.status || '') ? 'Entregue' : (e.status || '-');

    page.drawText(textoPdf(formatarDataBr(e.data || '-'), 12), { x: margem, y, size: 8, font, color: corTexto });
    page.drawText(textoPdf(func?.nome || e.destinatario || 'Nao vinculado', 25), {
      x: margem + 58,
      y,
      size: 8,
      font,
      color: corTexto,
    });
    page.drawText(textoPdf(contaCdc, 14), { x: margem + 195, y, size: 8, font, color: corSuave });
    page.drawText(textoPdf(rastreioServ, 21), { x: margem + 275, y, size: 8, font, color: corTexto });
    page.drawText(textoPdf(situacao, 16), { x: margem + 390, y, size: 8, font, color: corTexto });
    page.drawText(formatarMoeda(valor), { x: largura - margem - 52, y, size: 8, font: fontBold, color: corTexto });

    y -= 6;
    page.drawLine({ start: { x: margem, y }, end: { x: largura - margem, y }, thickness: 0.4, color: corLinha });
    y -= 12;
  }

  y -= 8;
  page.drawText(`Total de envios: ${itens.length}`, { x: margem, y, size: 9.5, font: fontBold, color: corTexto });
  page.drawText(`Total a cobrar: ${formatarMoeda(totalCobrado)}`, {
    x: largura - margem - 150,
    y,
    size: 10.5,
    font: fontBold,
    color: corPrimaria,
  });

  return pdf.save();
}

/**
 * Gera envios fictícios baseados nos funcionários já cadastrados para testar
 * o fluxo de conferência antes de configurar as credenciais da Manda Bem.
 */
export function criarEnviosExemplo(funcionarios = []) {
  const amostra = funcionarios.slice(0, 3);
  const hoje = new Date().toISOString().slice(0, 10);
  const itens = amostra.map((f, idx) => ({
    id: `DEMO-${1001 + idx}`,
    ref_id: `REF-${1001 + idx}`,
    rastreio: `BR${800123450 + idx}SP`,
    servico: idx % 2 === 0 ? 'PACMINI' : 'SEDEX',
    status: 'Postado',
    data: hoje,
    destinatario: f.nome,
    cpf: f.cpf || '',
    cep: '01310100',
    cidade: 'São Paulo',
    estado: 'SP',
    valor: idx % 2 === 0 ? 18.9 : 32.4,
  }));

  itens.push({
    id: 'DEMO-9999',
    ref_id: 'REF-9999',
    rastreio: 'BR800129999SP',
    servico: 'PAC',
    status: 'Postado',
    data: hoje,
    destinatario: 'DESTINATARIO SEM CADASTRO EXATO',
    cpf: '',
    cep: '20040020',
    cidade: 'Rio de Janeiro',
    estado: 'RJ',
    valor: 24.5,
  });

  return itens;
}
