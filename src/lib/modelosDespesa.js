import { supabase } from './supabase';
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

/** Converte "DEZEMBRO-26" em { start_date: "2026-12-01", end_date: "2026-12-31" }. */
export function intervaloDaCompetencia(competencia, referencia = new Date()) {
  const [mesStr, anoStr] = String(competencia || '').toUpperCase().trim().split('-');
  const idxMes = MESES_PT.indexOf(mesStr);
  const mes = idxMes >= 0 ? idxMes : referencia.getMonth();
  const ano = anoStr && anoStr.length === 2 ? Number(`20${anoStr}`) : referencia.getFullYear();
  const ini = new Date(ano, mes, 1);
  const fim = new Date(ano, mes + 1, 0);
  const fmt = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { start_date: fmt(ini), end_date: fmt(fim) };
}

/**
 * Substitui variáveis dinâmicas na descrição do modelo:
 * {COMPETENCIA}, {MES}, {ANO}, {ANO2}, {DATA}, {CLIENTE}, {CIDADE}, {PROMOTOR}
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
  const promotor = String(contexto.promotor || '').trim();

  return String(texto ?? '')
    .replace(/\{COMPETENCIA\}/gi, comp)
    .replace(/\{MES\}/gi, mes)
    .replace(/\{ANO\}/gi, ano4)
    .replace(/\{ANO2\}/gi, ano2)
    .replace(/\{DATA\}/gi, data)
    .replace(/\{CLIENTE\}/gi, cliente)
    .replace(/\{CIDADE\}/gi, cidade)
    .replace(/\{PROMOTOR\}/gi, promotor);
}

/**
 * Atualiza a descrição de uma linha de despesa quando um promotor é vinculado/alterado.
 */
export function aplicarPromotorNaDescricao(descricaoAtual, nomePromotor, templateDescricao = '', contexto = {}) {
  const nome = String(nomePromotor || '').trim();
  if (templateDescricao && /\{PROMOTOR\}/i.test(templateDescricao)) {
    return resolverVariaveisModelo(templateDescricao, { ...contexto, promotor: nome });
  }
  // Remove sufixo anterior "- Colaborador: ..." ou "Colaborador: ..." se houver
  const base = String(descricaoAtual || '')
    .replace(/\s*-?\s*Colaborador:\s*.*$/i, '')
    .trim();
  if (!nome) return base;
  return base ? `${base} - Colaborador: ${nome}` : `Colaborador: ${nome}`;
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

function mapearModeloDoBanco(row) {
  return {
    id: row.id,
    nome: row.nome,
    cliente: row.cliente || '',
    cidade: row.cidade || 'FORTALEZA',
    tomadorId: row.tomador_id || '',
    job: row.job || 'REEMBOLSO',
    descricao: row.descricao || '',
    tipoDespesa: TIPOS_DESPESA_SPAR.includes(row.tipo_despesa) ? row.tipo_despesa : 'Outras despesas',
    qtd: Number(row.qtd) || 1,
    valorUnit: Number(row.valor_unit) || 0,
  };
}

function mapearModeloParaBanco(m) {
  return {
    id: m.id,
    nome: m.nome,
    cliente: m.cliente || '',
    cidade: m.cidade || 'FORTALEZA',
    tomador_id: m.tomadorId || '',
    job: m.job || 'REEMBOLSO',
    descricao: m.descricao || '',
    tipo_despesa: m.tipoDespesa || 'Outras despesas',
    qtd: Number(m.qtd) || 1,
    valor_unit: Number(m.valorUnit) || 0,
  };
}

function mapearTomadorDoBanco(row) {
  return {
    id: row.id,
    label: row.label,
    cliente: row.cliente || '',
    cidade: row.cidade || 'FORTALEZA',
    gestor: row.gestor || '',
    razaoSocial: row.razao_social || '',
    cnpj: row.cnpj || '',
    endereco: row.endereco || '',
    contato: row.contato || '',
    telefone: row.telefone || '',
    email: row.email || '',
    sparEmpresa: row.spar_empresa || 'temporarios',
    documentoPadrao: row.documento_padrao || 'spar',
  };
}

export async function listarModelosBanco() {
  const { data, error } = await supabase
    .from('modelos_reembolso')
    .select('*')
    .order('criado_em', { ascending: true });
  if (error) throw error;
  const lista = (data || []).map(mapearModeloDoBanco);
  salvarModelosDespesa(lista);
  return lista;
}

export async function salvarModeloBanco(modelo) {
  const payload = mapearModeloParaBanco(modelo);
  const { data, error } = await supabase
    .from('modelos_reembolso')
    .upsert(payload, { onConflict: 'id' })
    .select()
    .single();
  if (error) throw error;
  return mapearModeloDoBanco(data);
}

export async function excluirModeloBanco(id) {
  const { error } = await supabase
    .from('modelos_reembolso')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function listarTomadoresBanco() {
  const { data, error } = await supabase
    .from('tomadores_reembolso')
    .select('*')
    .order('criado_em', { ascending: true });
  if (error) throw error;
  return (data || []).map(mapearTomadorDoBanco);
}

export async function salvarTomadorBanco(tomador) {
  const payload = {
    id: tomador.id,
    label: tomador.label,
    cliente: tomador.cliente || '',
    cidade: tomador.cidade || 'FORTALEZA',
    gestor: tomador.gestor || '',
    razao_social: tomador.razaoSocial || '',
    cnpj: tomador.cnpj || '',
    endereco: tomador.endereco || '',
    contato: tomador.contato || '',
    telefone: tomador.telefone || '',
    email: tomador.email || '',
    spar_empresa: tomador.sparEmpresa || 'temporarios',
    documento_padrao: tomador.documentoPadrao || 'spar',
  };
  const { data, error } = await supabase
    .from('tomadores_reembolso')
    .upsert(payload, { onConflict: 'id' })
    .select()
    .single();
  if (error) throw error;
  return mapearTomadorDoBanco(data);
}

export async function excluirTomadorBanco(id) {
  const { error } = await supabase
    .from('tomadores_reembolso')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function obterProximoNumeroReciboBanco(numeroBase = 5394) {
  const { data, error } = await supabase
    .from('reembolsos_emitidos')
    .select('numero')
    .order('numero', { ascending: false })
    .limit(1);
  if (error) throw error;
  const maior = Number(data?.[0]?.numero) || 0;
  return String(Math.max(maior, numeroBase) + 1).padStart(7, '0');
}

export async function listarHistoricoReembolsosBanco(limite = 25) {
  const { data, error } = await supabase
    .from('reembolsos_emitidos')
    .select('*')
    .order('criado_em', { ascending: false })
    .limit(limite);
  if (error) throw error;
  return data || [];
}

export async function registrarEmissaoReembolsoBanco({
  numeroFormatado,
  cliente,
  competencia,
  documentoTipo,
  tomadorRazao,
  total,
  itens,
  dados,
}) {
  const num = Number(String(numeroFormatado || '').replace(/\D/g, '')) || 0;
  const { data, error } = await supabase
    .from('reembolsos_emitidos')
    .insert({
      numero: num,
      numero_formatado: String(numeroFormatado || String(num).padStart(7, '0')),
      cliente: String(cliente || ''),
      competencia: String(competencia || ''),
      documento_tipo: String(documentoTipo || 'recibo'),
      tomador_razao: String(tomadorRazao || ''),
      total: Number(total) || 0,
      itens: itens || [],
      dados: dados || {},
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}
