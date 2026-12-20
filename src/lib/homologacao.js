import { supabase } from './supabase';
import { formatarDataBr, normalizarTexto, soDigitos } from './mandabem';

export const TIPOS_CONTRATACAO = ['CLT', 'Temporário', 'Intermitente', 'Autônomo'];

export const DOCUMENTOS_CHECKLIST = [
  {
    id: 'rg',
    label: 'RG / CIN / CNH (Foto)',
    tipos: ['CLT', 'Temporário', 'Intermitente', 'Autônomo'],
    categoria: 'Identificação & eSocial',
    baseLegal: 'Art. 41 da CLT / eSocial S-2200',
    prazoLegal: 'Antes do início (eSocial)',
    bloqueiaInicio: false,
  },
  {
    id: 'cpf',
    label: 'CPF',
    tipos: ['CLT', 'Temporário', 'Intermitente', 'Autônomo'],
    categoria: 'Identificação & eSocial',
    baseLegal: 'Art. 41 da CLT / eSocial S-2190 e S-2200',
    prazoLegal: 'Até 1 dia antes do início',
    bloqueiaInicio: true,
  },
  {
    id: 'comprovante_residencia',
    label: 'Comprovante de Residência',
    tipos: ['CLT', 'Temporário', 'Intermitente', 'Autônomo'],
    categoria: 'Identificação & eSocial',
    baseLegal: 'Art. 41 da CLT / Lei 7.418/1985 (VT)',
    prazoLegal: 'Na admissão',
    bloqueiaInicio: false,
  },
  {
    id: 'dados_bancarios',
    label: 'Dados Bancários',
    tipos: ['CLT', 'Temporário', 'Intermitente', 'Autônomo'],
    categoria: 'Contratual & Benefícios',
    baseLegal: 'Arts. 464 e 465 da CLT',
    prazoLegal: 'Antes da 1ª folha',
    bloqueiaInicio: false,
  },
  {
    id: 'pis',
    label: 'PIS / PASEP / NIT',
    tipos: ['CLT', 'Temporário', 'Intermitente', 'Autônomo'],
    categoria: 'Identificação & eSocial',
    baseLegal: 'Lei 7.998/1990 / eSocial S-2200',
    prazoLegal: 'Até 1 dia antes do início',
    bloqueiaInicio: false,
  },
  {
    id: 'ctps',
    label: 'CTPS Digital',
    tipos: ['CLT', 'Temporário', 'Intermitente'],
    categoria: 'Identificação & eSocial',
    baseLegal: 'Art. 29 da CLT / Lei 13.874/2019 / Portaria MTP 671/2021',
    prazoLegal: 'Registro eSocial antes; anotação 5 dias úteis',
    bloqueiaInicio: true,
  },
  {
    id: 'titulo_eleitor',
    label: 'Título de Eleitor',
    tipos: ['CLT', 'Temporário', 'Intermitente'],
    categoria: 'Identificação & eSocial',
    baseLegal: 'Lei 4.737/1965 (Código Eleitoral)',
    prazoLegal: 'Na admissão',
    bloqueiaInicio: false,
  },
  {
    id: 'certidao',
    label: 'Certidão (Nasc./Casam.)',
    tipos: ['CLT', 'Temporário', 'Intermitente'],
    categoria: 'Identificação & eSocial',
    baseLegal: 'Art. 41 da CLT / eSocial S-2200 (estado civil)',
    prazoLegal: 'Na admissão',
    bloqueiaInicio: false,
  },
  {
    id: 'aso',
    label: 'ASO Admissional (Apto)',
    tipos: ['CLT', 'Temporário', 'Intermitente'],
    categoria: 'Saúde Ocupacional (SST)',
    baseLegal: 'Art. 168 da CLT / NR-7 / eSocial S-2220',
    prazoLegal: 'Obrigatório ANTES de assumir atividades',
    bloqueiaInicio: true,
  },
  {
    id: 'contrato_trabalho',
    label: 'Contrato / Termo Temporário',
    tipos: ['CLT', 'Temporário', 'Intermitente'],
    categoria: 'Contratual & Benefícios',
    baseLegal: 'Portaria MTP 671/2021 / Lei 6.019/1974 (Temp. Cat. 106)',
    prazoLegal: 'Assinado antes do início + motivo justificador',
    bloqueiaInicio: true,
  },
  {
    id: 'foto_3x4',
    label: 'Foto 3x4 (Prontuário/Crachá)',
    tipos: ['CLT', 'Temporário', 'Intermitente'],
    categoria: 'Contratual & Benefícios',
    baseLegal: 'Prática de RH / Identificação em PDV',
    prazoLegal: 'Na admissão',
    bloqueiaInicio: false,
  },
  {
    id: 'escolaridade',
    label: 'Comprov. Escolaridade',
    tipos: ['CLT', 'Temporário'],
    categoria: 'Contratual & Benefícios',
    baseLegal: 'Portaria MTP 671/2021 / eSocial S-2200',
    prazoLegal: 'Quando exigido pelo cargo',
    bloqueiaInicio: false,
  },
  {
    id: 'reservista',
    label: 'Reservista (se masc. 18–45)',
    tipos: ['CLT', 'Temporário'],
    categoria: 'Identificação & eSocial',
    baseLegal: 'Lei 4.375/1964 (Serviço Militar)',
    prazoLegal: 'Na admissão (homens 18–45 anos)',
    bloqueiaInicio: false,
  },
];

export const PROIBICOES_LEGAIS_ADMISSAO = [
  'Teste, exame ou atestado de gravidez ou esterilização (Lei nº 9.029/1995).',
  'Exame de HIV ou certidão negativa de crédito (SPC/Serasa).',
  'Antecedentes criminais genéricos (salvo exceções legais específicas).',
  'Retenção física da CTPS ou documentos originais (Art. 29 da CLT / Lei 5.553/1968).',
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
 * Confronta os documentos exigidos pela legislação trabalhista com os recebidos da empresa.
 */
export function confrontarDocumentosLegais(entregues = [], tipoContratacao = 'CLT') {
  const set = new Set(Array.isArray(entregues) ? entregues : []);
  const obrigatorios = documentosObrigatorios(tipoContratacao);
  const itens = obrigatorios.map((doc) => {
    const recebido = set.has(doc.id);
    const statusConferencia = recebido ? 'conforme' : doc.bloqueiaInicio ? 'bloqueio' : 'pendente';
    return { ...doc, recebido, statusConferencia };
  });
  const totalRecebidos = itens.filter((i) => i.recebido).length;
  const faltantes = itens.filter((i) => !i.recebido);
  const bloqueiosAtivos = faltantes.filter((i) => i.bloqueiaInicio);
  const percentualConformidade =
    itens.length > 0 ? Math.round((totalRecebidos / itens.length) * 100) : 100;

  return {
    itens,
    totalObrigatorios: itens.length,
    totalRecebidos,
    faltantes,
    bloqueiosAtivos,
    percentualConformidade,
    conforme: faltantes.length === 0,
  };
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
