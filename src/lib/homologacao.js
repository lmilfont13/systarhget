import { supabase } from './supabase';
import { formatarDataBr, normalizarTexto, soDigitos } from './mandabem';

export const TIPOS_CONTRATACAO = ['CLT', 'Temporário', 'Intermitente', 'Autônomo'];

export const DOCUMENTOS_CHECKLIST = [
  { id: 'rg', label: 'RG (Identidade)', tipos: ['CLT', 'Temporário', 'Intermitente', 'Autônomo'] },
  { id: 'cpf', label: 'CPF', tipos: ['CLT', 'Temporário', 'Intermitente', 'Autônomo'] },
  { id: 'comprovante_residencia', label: 'Comprovante de Residência', tipos: ['CLT', 'Temporário', 'Intermitente', 'Autônomo'] },
  { id: 'dados_bancarios', label: 'Dados Bancários', tipos: ['CLT', 'Temporário', 'Intermitente', 'Autônomo'] },
  { id: 'pis', label: 'PIS / PASEP / NIT', tipos: ['CLT', 'Temporário', 'Intermitente', 'Autônomo'] },
  { id: 'ctps', label: 'CTPS Digital', tipos: ['CLT', 'Temporário', 'Intermitente'] },
  { id: 'titulo_eleitor', label: 'Título de Eleitor', tipos: ['CLT', 'Temporário', 'Intermitente'] },
  { id: 'certidao', label: 'Certidão (Nasc./Casam.)', tipos: ['CLT', 'Temporário', 'Intermitente'] },
  { id: 'aso', label: 'ASO Admissional', tipos: ['CLT', 'Temporário', 'Intermitente'] },
  { id: 'foto_3x4', label: 'Foto 3x4', tipos: ['CLT', 'Temporário', 'Intermitente'] },
  { id: 'escolaridade', label: 'Comprov. Escolaridade', tipos: ['CLT', 'Temporário'] },
  { id: 'reservista', label: 'Reservista (se masc.)', tipos: ['CLT'] },
];

export function documentosObrigatorios(tipoContratacao = 'CLT') {
  const tipo = TIPOS_CONTRATACAO.includes(tipoContratacao) ? tipoContratacao : 'CLT';
  return DOCUMENTOS_CHECKLIST.filter((d) => d.tipos.includes(tipo));
}

export function documentosFaltantes(entregues = [], tipoContratacao = 'CLT') {
  const set = new Set(Array.isArray(entregues) ? entregues : []);
  return documentosObrigatorios(tipoContratacao).filter((d) => !set.has(d.id));
}

/**
 * Cruza candidato com a tabela funcionarios e aproveita dados já cadastrados.
 */
export function cruzarComCadastro(candidato, funcionarios = []) {
  const cpfCand = soDigitos(candidato?.cpf);
  let func = null;
  if (cpfCand.length === 11) {
    func = funcionarios.find((f) => soDigitos(f.cpf) === cpfCand) || null;
  }
  if (!func && candidato?.candidato_nome) {
    const nomeNorm = normalizarTexto(candidato.candidato_nome);
    const matches = funcionarios.filter((f) => normalizarTexto(f.nome) === nomeNorm);
    if (matches.length === 1) func = matches[0];
  }

  const docsDoCadastro = [];
  if (func) {
    if (soDigitos(func.cpf).length === 11) docsDoCadastro.push('cpf');
    if (String(func.rg || '').trim().length >= 4) docsDoCadastro.push('rg');
    if (String(func.ctps || '').trim().length >= 3) docsDoCadastro.push('ctps');
  }

  return { funcionario: func, docsDoCadastro };
}

/**
 * Calcula semáforo de prontidão para homologação com base nos documentos faltantes e datas.
 */
export function avaliarSemaforoHomologacao(item, referencia = new Date()) {
  if (item?.status === 'homologado') {
    return { nivel: 'concluido', label: 'Homologado', faltantes: [], diasRestantes: null };
  }
  const faltantes = documentosFaltantes(item?.documentos_entregues, item?.tipo_contratacao);
  const alvoStr = item?.data_limite_docs || item?.data_homologacao || item?.data_admissao || '';
  let diasRestantes = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(alvoStr)) {
    const [y, m, d] = alvoStr.split('-').map(Number);
    const alvo = new Date(y, m - 1, d);
    const hoje = new Date(referencia.getFullYear(), referencia.getMonth(), referencia.getDate());
    diasRestantes = Math.round((alvo.getTime() - hoje.getTime()) / 86400_000);
  }

  if (faltantes.length === 0) {
    return { nivel: 'verde', label: 'Apto p/ Homologação', faltantes, diasRestantes };
  }
  if (diasRestantes !== null && diasRestantes <= 2) {
    return {
      nivel: 'vermelho',
      label: diasRestantes < 0 ? 'Prazo vencido' : 'Urgente (<= 2 dias)',
      faltantes,
      diasRestantes,
    };
  }
  return { nivel: 'amarelo', label: `Faltam ${faltantes.length} doc(s)`, faltantes, diasRestantes };
}

export function gerarMensagemCobrancaDocs(item) {
  const faltantes = documentosFaltantes(item?.documentos_entregues, item?.tipo_contratacao);
  const nome = item?.candidato_nome || 'Candidato';
  const empresa = item?.empresa_nome ? ` (${item.empresa_nome})` : '';
  if (faltantes.length === 0) {
    return `Olá! Todos os documentos de ${nome}${empresa} já foram conferidos e estão completos para homologação.`;
  }
  const prazo = item?.data_limite_docs || item?.data_homologacao;
  const linhaPrazo = prazo ? `\nPrazo limite: ${formatarDataBr(prazo)}.` : '';
  return (
    `Olá! Para concluirmos a homologação de ${nome}${empresa}, ainda faltam os seguintes documentos:\n` +
    faltantes.map((d) => `- ${d.label}`).join('\n') +
    linhaPrazo
  );
}

/**
 * Gera assunto e corpo de e-mail modelado para cobrança de documentos faltantes.
 */
export function gerarEmailCobrancaDocs(item) {
  const faltantes = documentosFaltantes(item?.documentos_entregues, item?.tipo_contratacao);
  const nome = item?.candidato_nome || 'Candidato';
  const empresa = item?.empresa_nome ? ` - ${item.empresa_nome}` : '';
  const dataHomol = item?.data_homologacao ? formatarDataBr(item.data_homologacao) : '';
  const dataLimite = item?.data_limite_docs ? formatarDataBr(item.data_limite_docs) : '';

  const assunto = `Pendência de Documentos para Homologação: ${nome}${empresa}${dataHomol ? ` (${dataHomol})` : ''}`;

  const listaDocs =
    faltantes.length > 0
      ? faltantes.map((d) => `  • ${d.label}`).join('\n')
      : '  • Nenhum documento pendente.';

  const blocoPrazos = [
    dataHomol ? `Data da homologação: ${dataHomol}` : null,
    dataLimite ? `Prazo limite para envio dos documentos: ${dataLimite}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const corpo = [
    'Prezados(as),',
    '',
    `Solicitamos o envio dos documentos pendentes abaixo referentes ao(à) colaborador(a) ${nome}${empresa}, necessários para a conclusão do processo de contratação/homologação:`,
    '',
    listaDocs,
    ...(blocoPrazos ? ['', blocoPrazos] : []),
    '',
    'Agradecemos o retorno com urgência para evitarmos atrasos na homologação.',
    '',
    'Atenciosamente,',
    'Tarhget Log Consultoria e Serviços LTDA',
    'Fortaleza/CE',
  ].join('\n');

  return { assunto, corpo, faltantes };
}

export async function listarContratacoesBanco() {
  const { data, error } = await supabase
    .from('contratacoes_homologacao')
    .select('*')
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function salvarContratacaoBanco(item) {
  const payload = {
    ...(item.id ? { id: item.id } : {}),
    candidato_nome: String(item.candidato_nome || '').trim(),
    cpf: String(item.cpf || '').trim(),
    telefone: String(item.telefone || '').trim(),
    email_origem: String(item.email_origem || '').trim(),
    email_message_id: String(item.email_message_id || '').trim(),
    funcionario_id: item.funcionario_id || null,
    empresa_id: item.empresa_id || null,
    empresa_nome: String(item.empresa_nome || '').trim(),
    cargo: String(item.cargo || 'PROMOTOR').trim(),
    tipo_contratacao: String(item.tipo_contratacao || 'CLT').trim(),
    data_admissao: item.data_admissao || null,
    data_limite_docs: item.data_limite_docs || null,
    data_homologacao: item.data_homologacao || null,
    documentos_entregues: Array.isArray(item.documentos_entregues) ? item.documentos_entregues : [],
    observacoes: String(item.observacoes || '').trim(),
    status: item.status || 'pendente',
    atualizado_em: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from('contratacoes_homologacao')
    .upsert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function excluirContratacaoBanco(id) {
  const { error } = await supabase.from('contratacoes_homologacao').delete().eq('id', id);
  if (error) throw error;
}
