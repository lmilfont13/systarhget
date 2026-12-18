import { TIPOS_DESPESA_SPAR, TOMADORES_PADRAO } from '../pdf/reembolsosPdf';

const MODELOS_STORAGE_KEY = 'systarhget:modelos-despesa:v1';
const TOMADORES_STORAGE_KEY = 'systarhget:tomadores-reembolso:v1';

const MESES_PT = [
  'JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO',
  'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO',
];

export const MODELOS_INICIAIS = [
  {
    id: 'wella-armazenamento',
    nome: 'Wella — Armazenamento MPDV',
    cliente: 'WELLA',
    cidade: 'FORTALEZA',
    tomadorId: 'sb-monique',
    job: 'ARMAZENAMENTO',
    descricao: 'ARMAZENAMENTO MPDV {COMPETENCIA}',
    tipoDespesa: 'Outras despesas',
    qtd: 1,
    valorUnit: 380,
  },
  {
    id: 'tirolez-logistica',
    nome: 'Tirolez — Logística Fracionada',
    cliente: 'TIROLEZ',
    cidade: 'FORTALEZA',
    tomadorId: 'sb-thiago',
    job: 'ARMAZENAMENTO',
    descricao:
      'Serviço de Armazenamento Exclusivo e Logística Fracionada ({COMPETENCIA}): Locação de 03 estruturas metálicas verticalizadas de uso estritamente exclusivo. Inclui gestão operacional do estoque com triagem, recebimento, organização manual por SKU e controle de enxoval fracionado.',
    tipoDespesa: 'Outras despesas',
    qtd: 3,
    valorUnit: 150,
  },
  {
    id: 'envios-correios',
    nome: 'Envios Correios / Manda Bem',
    cliente: '',
    cidade: 'FORTALEZA',
    tomadorId: '',
    job: 'ENVIOS CORREIOS',
    descricao: 'Envios de materiais / cartas para promotores - {COMPETENCIA}',
    tipoDespesa: 'Outras despesas',
    qtd: 1,
    valorUnit: 0,
  },
];

export function competenciaPorOffset(offset = 0, referencia = new Date()) {
  const d = new Date(referencia.getFullYear(), referencia.getMonth() + offset, 1);
  return `${MESES_PT[d.getMonth()]}-${String(d.getFullYear()).slice(-2)}`;
}

/**
 * Substitui variáveis dinâmicas na descrição do modelo:
 * {COMPETENCIA}, {MES}, {ANO}, {ANO2}, {DATA}, {CLIENTE}, {CIDADE}
 */
export function resolverVariaveisModelo(texto, contexto = {}) {
  const comp = String(contexto.competencia || competenciaPorOffset(0)).trim();
  const [mesPart, anoPart] = comp.split('-');
  const agora = new Date();
  const mes = mesPart || MESES_PT[agora.getMonth()];
  const ano2 = anoPart || String(agora.getFullYear()).slice(-2);
  const ano4 = ano2.length === 2 ? `20${ano2}` : String(agora.getFullYear());
  const data = String(contexto.data || '').trim();
  const cliente = String(contexto.cliente || '').trim();
  const cidade = String(contexto.cidade || '').trim();

  return String(texto ?? '')
    .replace(/\{COMPETENCIA\}/gi, comp)
    .replace(/\{MES\}/gi, mes)
    .replace(/\{ANO\}/gi, ano4)
    .replace(/\{ANO2\}/gi, ano2)
    .replace(/\{DATA\}/gi, data)
    .replace(/\{CLIENTE\}/gi, cliente)
    .replace(/\{CIDADE\}/gi, cidade);
}

export function carregarModelosDespesa() {
  try {
    const bruto = localStorage.getItem(MODELOS_STORAGE_KEY);
    if (!bruto) return MODELOS_INICIAIS;
    const lista = JSON.parse(bruto);
    if (!Array.isArray(lista) || lista.length === 0) return MODELOS_INICIAIS;
    return lista.map((m) => ({
      ...m,
      tipoDespesa: TIPOS_DESPESA_SPAR.includes(m.tipoDespesa) ? m.tipoDespesa : 'Outras despesas',
    }));
  } catch {
    return MODELOS_INICIAIS;
  }
}

export function salvarModelosDespesa(lista) {
  try {
    localStorage.setItem(MODELOS_STORAGE_KEY, JSON.stringify(lista));
  } catch {
    // ignora falha de storage
  }
}

export function carregarTomadoresSalvos() {
  try {
    const bruto = localStorage.getItem(TOMADORES_STORAGE_KEY);
    if (!bruto) return TOMADORES_PADRAO;
    const extras = JSON.parse(bruto);
    if (!Array.isArray(extras)) return TOMADORES_PADRAO;
    const idsPadrao = new Set(TOMADORES_PADRAO.map((t) => t.id));
    return [...TOMADORES_PADRAO, ...extras.filter((e) => e && e.id && !idsPadrao.has(e.id))];
  } catch {
    return TOMADORES_PADRAO;
  }
}

export function salvarTomadorPersonalizado(novo) {
  const atuais = carregarTomadoresSalvos();
  const idsPadrao = new Set(TOMADORES_PADRAO.map((t) => t.id));
  const extras = atuais.filter((t) => !idsPadrao.has(t.id));
  const atualizado = [...extras.filter((t) => t.id !== novo.id), novo];
  try {
    localStorage.setItem(TOMADORES_STORAGE_KEY, JSON.stringify(atualizado));
  } catch {
    // ignora
  }
  return [...TOMADORES_PADRAO, ...atualizado];
}
