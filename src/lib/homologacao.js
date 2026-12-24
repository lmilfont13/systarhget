import { supabase } from './supabase';
import { invalidar } from './dados';
import { formatarDataBr, normalizarTexto, soDigitos } from './mandabem';

export const TIPOS_HOMOLOGACAO = [
  'Homologação (PD)',
  'Homologação (DSJC)',
  'Homologação (APT)',
  'Homologação (TC)',
];

export const TIPOS_ADMISSAO = ['CLT', 'Temporário', 'Intermitente', 'Autônomo'];

export const TIPOS_CONTRATACAO = [...TIPOS_HOMOLOGACAO, ...TIPOS_ADMISSAO];

export const STATUS_PERMITIDOS = ['pendente', 'apto', 'homologado', 'remoto', 'cancelado'];

export function ehHomologacao(tipoContratacao = '') {
  const s = String(tipoContratacao || '').trim();
  return TIPOS_HOMOLOGACAO.includes(s) || /^homologa/i.test(s);
}

export function categoriaProcesso(tipoContratacao = '') {
  return ehHomologacao(tipoContratacao) ? 'homologacao' : 'admissao';
}

export const DOCUMENTOS_HOMOLOGACAO_CHECKLIST = [
  {
    id: 'termo_desligamento',
    label: 'Termo de Desligamento (PD / Aviso Prévio / TC)',
    tipos: TIPOS_HOMOLOGACAO,
    categoria: 'Rescisão & Formalização',
    baseLegal: 'Arts. 477 e 487 da CLT',
    prazoLegal: 'Na comunicação do desligamento',
    bloqueiaInicio: true,
  },
  {
    id: 'agendamento_homologacao',
    label: 'Agendamento de Homologação',
    tipos: TIPOS_HOMOLOGACAO,
    categoria: 'Rescisão & Formalização',
    baseLegal: 'Art. 477, § 6º da CLT (prazo 10 dias)',
    prazoLegal: 'Assinado antes da homologação',
    bloqueiaInicio: false,
  },
  {
    id: 'termo_convenio',
    label: 'Termo de Convênio (Hapvida / SulAmérica — ou sem convênio)',
    tipos: TIPOS_HOMOLOGACAO,
    categoria: 'Benefícios & Ativos',
    baseLegal: 'Art. 30 da Lei 9.656/1998',
    prazoLegal: 'Na demissão (marcar se não possuir)',
    bloqueiaInicio: false,
  },
  {
    id: 'aso_dm',
    label: 'ASO Demissional (DM)',
    tipos: TIPOS_HOMOLOGACAO,
    categoria: 'Saúde Ocupacional (SST)',
    baseLegal: 'Art. 168 da CLT / NR-7 (dispensa 90/135 dias) / eSocial S-2220',
    prazoLegal: 'Até 10 dias do desligamento; antes da homologação',
    bloqueiaInicio: true,
  },
  {
    id: 'devolucao_ativos',
    label: 'Termo de Devolução de Ativos (Uniformes / EPIs / Celular / Crachá)',
    tipos: TIPOS_HOMOLOGACAO,
    categoria: 'Benefícios & Ativos',
    baseLegal: 'Art. 462, § 1º da CLT / Controle Patrimonial',
    prazoLegal: 'Até o ato da homologação',
    bloqueiaInicio: false,
  },
  {
    id: 'entrevista_desligamento',
    label: 'Entrevista de Desligamento (Forms)',
    tipos: TIPOS_HOMOLOGACAO,
    categoria: 'Rescisão & Formalização',
    baseLegal: 'Procedimento RH Trade (forms.office.com/r/wLHYQHEKjn)',
    prazoLegal: 'Obrigatória (ou marcar NÃO ACEITO)',
    bloqueiaInicio: false,
  },
  {
    id: 'folha_ponto',
    label: 'Folha de Ponto (Tratada, Fechada e Assinada)',
    tipos: TIPOS_HOMOLOGACAO,
    categoria: 'Jornada & Financeiro',
    baseLegal: 'Art. 74 da CLT / Portaria MTP 671/2021',
    prazoLegal: 'Fechada pelo gestor, extraída pelo DP Ponto e assinada',
    bloqueiaInicio: true,
  },
  {
    id: 'espelho_saldo',
    label: 'Espelho de Saldo (Deslocamento / KM / Prestação de Contas)',
    tipos: TIPOS_HOMOLOGACAO,
    categoria: 'Jornada & Financeiro',
    baseLegal: 'Conferência Financeiro BKO (Verbas 378 / 612 / T59)',
    prazoLegal: 'Enviado pelo BKO (ou confirmação "sem saldo")',
    bloqueiaInicio: false,
  },
  {
    id: 'trct',
    label: 'TRCT (Termo de Rescisão do Contrato de Trabalho)',
    tipos: TIPOS_HOMOLOGACAO,
    categoria: 'Rescisão & Formalização',
    baseLegal: 'Art. 477 da CLT / Portaria MTP 671/2021 / eSocial S-2299',
    prazoLegal: 'Até 10 dias corridos do término',
    bloqueiaInicio: true,
  },
  {
    id: 'sd',
    label: 'SD (Guia de Seguro-Desemprego)',
    tipos: ['Homologação (DSJC)', 'Homologação (APT)'],
    categoria: 'Benefícios & Ativos',
    baseLegal: 'Lei 7.998/1990 (prazo 7 a 120 dias)',
    prazoLegal: 'Entregue na homologação (somente DSJC/APT)',
    bloqueiaInicio: true,
  },
];

export const DOCUMENTOS_ADMISSAO_CHECKLIST = [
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

export const DOCUMENTOS_CHECKLIST = [
  ...DOCUMENTOS_HOMOLOGACAO_CHECKLIST,
  ...DOCUMENTOS_ADMISSAO_CHECKLIST,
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

function parseIsoParaDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return null;
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

function parseBrParaDate(br) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(br || ''));
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}

function extrairDataDesligamentoDate(item) {
  const direta = parseIsoParaDate(item?.data_desligamento);
  if (direta) return direta;
  const obs = String(item?.observacoes || '');
  const mObs =
    /(?:desligamento|demiss[aã]o|\bpd\b|\btc\b|\bapt\b|\bdsjc\b)\s*(?:em|no\s+dia|:)?\s*(\d{2}\/\d{2}\/\d{4})/i.exec(
      obs,
    ) || /\bem\s+(\d{2}\/\d{2}\/\d{4})/i.exec(obs);
  if (mObs) return parseBrParaDate(mObs[1]);
  return null;
}

function dateParaIso(dt) {
  if (!dt) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function calcularDiasVinculo(item) {
  const admissao = parseIsoParaDate(item?.data_admissao);
  if (!admissao) return null;

  let termino = extrairDataDesligamentoDate(item);
  if (!termino) termino = parseIsoParaDate(item?.data_homologacao);
  if (!termino) {
    const agora = new Date();
    termino = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  }

  const diff = Math.round((termino.getTime() - admissao.getTime()) / 86400_000);
  return diff >= 0 ? diff : null;
}

/**
 * Calcula o prazo fatal legal de 10 dias corridos após o término do contrato (Art. 477, § 6º CLT).
 */
export function calcularPrazoClt10Dias(item, referencia = new Date()) {
  if (!ehHomologacao(item?.tipo_contratacao) || item?.status === 'cancelado') {
    return null;
  }
  const dtDesl = extrairDataDesligamentoDate(item);
  if (!dtDesl) return null;

  const dtLimite = new Date(dtDesl.getFullYear(), dtDesl.getMonth(), dtDesl.getDate() + 10);
  const hoje = new Date(referencia.getFullYear(), referencia.getMonth(), referencia.getDate());
  const diasRestantesClt = Math.round((dtLimite.getTime() - hoje.getTime()) / 86400_000);
  const encerrado = item?.status === 'homologado' || item?.status === 'remoto';

  return {
    dataDesligamento: dateParaIso(dtDesl),
    dataLimiteClt: dateParaIso(dtLimite),
    diasRestantesClt,
    vencido: !encerrado && diasRestantesClt < 0,
    urgente: !encerrado && diasRestantesClt >= 0 && diasRestantesClt <= 2,
    encerrado,
  };
}

function explicarMotivoDocumento(doc, recebido, dispensado, item, diasVinculo) {
  if (recebido) {
    if (doc.id === 'termo_convenio' || doc.id === 'espelho_saldo') {
      return 'Confirmado nos e-mails (anexo ou dispensa/sem saldo) ou marcado manualmente.';
    }
    return 'Localizado nos e-mails/anexos da thread ou marcado manualmente.';
  }

  if (dispensado) {
    return `Dispensado pela NR-7: vínculo de ${diasVinculo} dia(s) (admissão em ${formatarDataBr(item.data_admissao)} — limite de 135 dias para grau de risco 1 e 2; conferir se grau 3/4 exige após 90 dias).`;
  }

  if (!ehHomologacao(item?.tipo_contratacao)) {
    if (doc.bloqueiaInicio) {
      return `Obrigatório antes do início (${doc.baseLegal}) — não localizado nos e-mails nem no cadastro.`;
    }
    return 'Não localizado nos e-mails consultados nem preenchido no cadastro de funcionários.';
  }

  const obsNorm = normalizarTexto(item?.observacoes || '');
  switch (doc.id) {
    case 'trct':
      if (item?.status === 'remoto') {
        return 'Não localizado na caixa consultada. Em homologação remota (Teams), o TRCT costuma ser enviado pelo DP próximo à data ou diretamente ao colaborador.';
      }
      if (/trct/.test(obsNorm) && /(pendent|nao recebid|nao cheg|falta|aguard)/.test(obsNorm)) {
        return 'Sinalizado como pendente de assinatura/envio na última mensagem da thread; ainda não chegou Kit Rescisório na caixa.';
      }
      return 'Nenhum anexo TRCT / Kit Rescisório localizado nos e-mails consultados.';

    case 'sd':
      if (diasVinculo !== null && diasVinculo < 180) {
        return `Não localizado nos e-mails. Vínculo de ${diasVinculo} dia(s) — confirmar com o DP se há emissão de guia SD ou se vem junto ao Kit Rescisório.`;
      }
      if (item?.status === 'remoto') {
        return 'Não localizado nos e-mails. Em homologação remota (DSJC/APT), a guia de SD costuma vir junto ao TRCT no Kit Rescisório.';
      }
      return 'Nenhuma guia de Seguro-Desemprego (*_Seguro_Desemprego.pdf) localizada nos e-mails consultados.';

    case 'aso_dm':
      if (/(encaminhamento|guia)/.test(obsNorm)) {
        return 'Consta apenas guia/encaminhamento nos e-mails — sem comprovante do exame demissional realizado.';
      }
      if (diasVinculo !== null && diasVinculo > 135) {
        return `Obrigatório pela NR-7 (vínculo de ${diasVinculo} dias, acima de 135 dias) e não localizado nos e-mails.`;
      }
      return 'ASO Demissional não localizado nos e-mails (informe a data de admissão para checar dispensa NR-7 de até 135 dias).';

    case 'espelho_saldo':
      if (/(nao recebid|pendent|falta)/.test(obsNorm) && /saldo/.test(obsNorm)) {
        return 'Sinalizado como não recebido do Financeiro BKO na última mensagem da thread.';
      }
      return 'Planilha de saldo ou confirmação "sem saldo" do Financeiro BKO não localizada nos e-mails.';

    case 'folha_ponto':
      return 'Folha de ponto fechada/assinada não localizada nos e-mails (aguardando fechamento do gestor ou envio pelo DP Ponto).';

    case 'termo_convenio':
      return 'Termo de exclusão Hapvida/SulAmérica ou declaração "não possui convênio" não localizada nos e-mails.';

    case 'devolucao_ativos':
      return 'Termo de devolução de uniformes/EPIs/celular não localizado ou com itens pendentes de entrega.';

    case 'entrevista_desligamento':
      return 'Sem confirmação de preenchimento do formulário de entrevista de desligamento (Forms).';

    case 'agendamento_homologacao':
      return 'Protocolo de agendamento de homologação assinado não localizado nos e-mails.';

    case 'termo_desligamento':
      return 'Carta de PD / Aviso Prévio / Comunicado de TC não localizado nos e-mails.';

    default:
      return 'Não localizado nos e-mails consultados.';
  }
}

/**
 * Confronta os documentos exigidos pela legislação trabalhista / kit rescisório com os recebidos,
 * explicando o motivo de cada parecer e aplicando dispensa automática do ASO DM pela NR-7 (<= 135 dias).
 */
export function confrontarDocumentosLegais(entregues = [], tipoContratacao = 'CLT', item = null) {
  const set = new Set(Array.isArray(entregues) ? entregues : []);
  const obrigatorios = documentosObrigatorios(tipoContratacao);
  const contexto = item || { tipo_contratacao: tipoContratacao };
  const diasVinculo = ehHomologacao(tipoContratacao) ? calcularDiasVinculo(contexto) : null;

  const itens = obrigatorios.map((doc) => {
    const recebido = set.has(doc.id);
    const dispensado = !recebido && doc.id === 'aso_dm' && diasVinculo !== null && diasVinculo <= 135;
    const statusConferencia = recebido
      ? 'conforme'
      : dispensado
        ? 'dispensado'
        : doc.bloqueiaInicio
          ? 'bloqueio'
          : 'pendente';
    const motivo = explicarMotivoDocumento(doc, recebido, dispensado, contexto, diasVinculo);
    return { ...doc, recebido, dispensado, statusConferencia, motivo };
  });

  const totalRecebidos = itens.filter((i) => i.recebido).length;
  const dispensados = itens.filter((i) => i.dispensado);
  const totalAtendidos = itens.filter((i) => i.recebido || i.dispensado).length;
  const faltantes = itens.filter((i) => !i.recebido && !i.dispensado);
  const bloqueiosAtivos = faltantes.filter((i) => i.bloqueiaInicio);
  const percentualConformidade =
    itens.length > 0 ? Math.round((totalAtendidos / itens.length) * 100) : 100;

  return {
    categoria: categoriaProcesso(tipoContratacao),
    itens,
    totalObrigatorios: itens.length,
    totalRecebidos,
    totalAtendidos,
    dispensados,
    diasVinculo,
    faltantes,
    bloqueiosAtivos,
    percentualConformidade,
    conforme: faltantes.length === 0,
  };
}

function buscarExtraTolerante(extras, chaves = []) {
  if (!extras || typeof extras !== 'object') return '';
  const mapa = new Map();
  for (const [k, v] of Object.entries(extras)) {
    mapa.set(normalizarTexto(k), v);
  }
  for (const chave of chaves) {
    const val = mapa.get(normalizarTexto(chave));
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return '';
}

function normalizarDataFlexivel(valor) {
  if (valor === null || valor === undefined || valor === '') return '';
  if (typeof valor === 'number' && Number.isFinite(valor) && valor > 20000 && valor < 80000) {
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(valor) * 86400_000);
    return dt.toISOString().slice(0, 10);
  }
  const s = String(valor).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const br = parseBrParaDate(s);
  if (br) return dateParaIso(br);
  if (/^\d{5}$/.test(s)) {
    const num = Number(s);
    if (num > 20000 && num < 80000) {
      const dt = new Date(Date.UTC(1899, 11, 30) + num * 86400_000);
      return dt.toISOString().slice(0, 10);
    }
  }
  return '';
}

/**
 * Lê campos normalizados da raiz de `funcionarios` e de `dados_extras` (JSONB),
 * suportando datas em ISO, DD/MM/AAAA ou serial numérico do Excel.
 */
export function extrairDadosFuncionario(func) {
  if (!func) {
    return {
      cpf: '',
      rg: '',
      ctps: '',
      cidade: '',
      empresaCdc: '',
      dataAdmissao: '',
      cargo: '',
      telefone: '',
      empresaId: null,
      desligado: false,
      statusTexto: '',
    };
  }
  const extras = func.dados_extras || {};
  const cpf = String(func.cpf || buscarExtraTolerante(extras, ['CPF']) || '').trim();
  const rg = String(func.rg || buscarExtraTolerante(extras, ['RG']) || '').trim();
  const ctps = String(
    func.ctps ||
      buscarExtraTolerante(extras, [
        'CTPS',
        'Número Carteira Profissional',
        'Numero Carteira Profissional',
        'CTPS Digital',
      ]) ||
      '',
  ).trim();

  const cidadeRaw = String(
    buscarExtraTolerante(extras, ['Cidade do Candidato', 'Cidade']) || '',
  ).trim();
  const ufRaw = String(buscarExtraTolerante(extras, ['UF']) || '').trim();
  const cidade = cidadeRaw
    ? (ufRaw && !cidadeRaw.toUpperCase().includes(`-${ufRaw.toUpperCase()}`) && !cidadeRaw.toUpperCase().includes(`/${ufRaw.toUpperCase()}`)
      ? `${cidadeRaw.toUpperCase()}-${ufRaw.toUpperCase()}`
      : cidadeRaw.toUpperCase())
    : '';

  const empresaCdc = String(
    buscarExtraTolerante(extras, ['NC FUNCIONARIO', 'CDC', 'Cdc', 'Cdc Superior', 'Empresa', 'Cliente']) || '',
  ).trim();

  const dataAdmissao = normalizarDataFlexivel(
    func.data_admissao ||
      buscarExtraTolerante(extras, ['Data Início', 'Data Inicio', 'Data de Admissão', 'Data Admissão', 'Data Admissao']),
  );

  const cargo = String(func.cargo || buscarExtraTolerante(extras, ['Cargo']) || '').trim();
  const telefone = String(
    func.telefone || buscarExtraTolerante(extras, ['Telefone', 'Celular', 'WhatsApp']) || '',
  ).trim();
  const statusTexto = String(buscarExtraTolerante(extras, ['Status']) || '').trim();
  const desligado = statusTexto.toLowerCase().includes('desligad');

  return {
    cpf,
    rg,
    ctps,
    cidade,
    empresaCdc,
    dataAdmissao,
    cargo,
    telefone,
    empresaId: func.empresa_id || null,
    desligado,
    statusTexto,
  };
}

/**
 * Cruza candidato/colaborador com a tabela funcionarios lendo `dados_extras` (CPF/RG/CTPS)
 * e aproveita documentos já cadastrados apenas para fluxos de admissão.
 */
export function cruzarComCadastro(candidato, funcionarios = []) {
  const cpfCand = soDigitos(candidato?.cpf);
  let func = null;
  if (cpfCand.length === 11) {
    func = funcionarios.find((f) => soDigitos(extrairDadosFuncionario(f).cpf) === cpfCand) || null;
  }
  if (!func && candidato?.candidato_nome) {
    const nomeNorm = normalizarTexto(candidato.candidato_nome);
    const matches = funcionarios.filter((f) => normalizarTexto(f.nome) === nomeNorm);
    if (matches.length === 1) func = matches[0];
  }

  const dadosFuncionario = extrairDadosFuncionario(func);

  if (ehHomologacao(candidato?.tipo_contratacao)) {
    return { funcionario: func, dadosFuncionario, docsDoCadastro: [] };
  }

  const docsDoCadastro = [];
  if (func) {
    if (soDigitos(dadosFuncionario.cpf).length === 11) docsDoCadastro.push('cpf');
    if (dadosFuncionario.rg.length >= 4) docsDoCadastro.push('rg');
    if (dadosFuncionario.ctps.length >= 3) docsDoCadastro.push('ctps');
  }

  return { funcionario: func, dadosFuncionario, docsDoCadastro };
}

/**
 * Preenche apenas campos vazios do candidato/homologação com os dados já cadastrados em `funcionarios`.
 */
export function enriquecerComCadastro(candidato, funcionario, empresas = []) {
  if (!candidato || !funcionario) return candidato;
  const dados = extrairDadosFuncionario(funcionario);
  const emp = empresas.find((e) => e.id === dados.empresaId) || null;

  return {
    ...candidato,
    funcionario_id: candidato.funcionario_id || funcionario.id || null,
    cpf: soDigitos(candidato.cpf).length === 11 ? candidato.cpf : (dados.cpf || candidato.cpf || ''),
    cidade: candidato.cidade || dados.cidade || '',
    data_admissao: candidato.data_admissao || dados.dataAdmissao || null,
    cargo:
      candidato.cargo && candidato.cargo !== 'PROMOTOR'
        ? candidato.cargo
        : (dados.cargo || candidato.cargo || 'PROMOTOR'),
    telefone: candidato.telefone || dados.telefone || '',
    empresa_id: candidato.empresa_id || dados.empresaId || null,
    empresa_nome: candidato.empresa_nome || emp?.nome || dados.empresaCdc || '',
  };
}

/**
 * Calcula semáforo de prontidão para homologação com base nos documentos faltantes e datas.
 */
export function avaliarSemaforoHomologacao(item, referencia = new Date()) {
  if (item?.status === 'cancelado') {
    return { nivel: 'cancelado', label: 'Cancelado', faltantes: [], diasRestantes: null };
  }
  if (item?.status === 'homologado') {
    return { nivel: 'concluido', label: 'Homologado', faltantes: [], diasRestantes: null };
  }
  if (item?.status === 'remoto') {
    return { nivel: 'remoto', label: 'Homologação Remota', faltantes: [], diasRestantes: null };
  }
  const faltantes = confrontarDocumentosLegais(
    item?.documentos_entregues,
    item?.tipo_contratacao,
    item,
  ).faltantes;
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

const SEPARADOR_COMUNICACAO = '──────────────────────────────────';
const ASSINATURA_TARHGET = [
  'Atenciosamente,',
  'Tarhget Log Consultoria e Serviços LTDA',
  'Fortaleza/CE',
];

function formatarCpfExibicao(cpf) {
  const bruto = String(cpf || '').trim();
  const dig = soDigitos(bruto);
  if (dig.length === 11) {
    return `${dig.slice(0, 3)}.${dig.slice(3, 6)}.${dig.slice(6, 9)}-${dig.slice(9)}`;
  }
  return bruto;
}

function montarBlocoDadosColaborador(
  item,
  { incluirDatasCompletas = false, incluirPrazoClt = true } = {},
) {
  const nome = item?.candidato_nome || 'Colaborador';
  const cliente = String(item?.empresa_nome || '').trim();
  const matricula = String(item?.matricula || '').trim();
  const cpfFmt = formatarCpfExibicao(item?.cpf);
  const cidade = String(item?.cidade || '').trim();
  const modalidade = String(item?.tipo_contratacao || '').trim();
  const local =
    String(item?.local_homologacao || '').trim() ||
    (item?.status === 'remoto' ? 'TEAMS' : '');
  const dtAdm = item?.data_admissao ? formatarDataBr(item.data_admissao) : '';
  const dtDmDate = extrairDataDesligamentoDate(item);
  const dtDm = dtDmDate ? formatarDataBr(dateParaIso(dtDmDate)) : '';
  const dtHom = item?.data_homologacao ? formatarDataBr(item.data_homologacao) : '';
  const dtLimite = item?.data_limite_docs ? formatarDataBr(item.data_limite_docs) : '';
  const prazoClt = incluirPrazoClt ? calcularPrazoClt10Dias(item) : null;

  const linhas = [
    SEPARADOR_COMUNICACAO,
    'DADOS DO COLABORADOR',
    `• Colaborador: ${nome}`,
    ...(cliente ? [`• Cliente: ${cliente}`] : []),
    ...(matricula ? [`• Matrícula: ${matricula}`] : []),
    ...(cpfFmt ? [`• CPF: ${cpfFmt}`] : []),
    ...(cidade ? [`• Cidade: ${cidade}`] : []),
    ...(modalidade ? [`• Modalidade: ${modalidade}`] : []),
    ...(incluirDatasCompletas && dtAdm ? [`• Admissão: ${dtAdm}`] : []),
    ...(incluirDatasCompletas && dtDm ? [`• Desligamento: ${dtDm}`] : []),
    `• Homologação: ${dtHom || 'A agendar'}${local ? ` (${local})` : ''}`,
    ...(prazoClt?.dataLimiteClt
      ? [`• Prazo legal CLT (10d): ${formatarDataBr(prazoClt.dataLimiteClt)}`]
      : []),
    ...(dtLimite ? [`• Limite de documentos: ${dtLimite}`] : []),
    SEPARADOR_COMUNICACAO,
  ];
  return linhas.join('\n');
}

export function gerarMensagemCobrancaDocs(item) {
  const conf = confrontarDocumentosLegais(
    item?.documentos_entregues,
    item?.tipo_contratacao,
    item,
  );
  const recebidos = conf.itens.filter((d) => d.recebido);
  const dispensados = conf.itens.filter((d) => d.dispensado);
  const faltantes = conf.faltantes;
  const nome = item?.candidato_nome || 'Candidato';
  const empresa = String(item?.empresa_nome || '').trim();
  const cpfFmt = formatarCpfExibicao(item?.cpf);

  if (ehHomologacao(item?.tipo_contratacao)) {
    const dataHomol = item?.data_homologacao ? formatarDataBr(item.data_homologacao) : 'A agendar';
    const local =
      String(item?.local_homologacao || '').trim() ||
      (item?.status === 'remoto' ? 'Teams' : '');

    const listaRecebidos = [
      ...recebidos.map((d) => `• ${d.label}`),
      ...dispensados.map((d) => `• ${d.label} (Dispensado NR-7 — ${conf.diasVinculo}d)`),
    ];

    const blocoStatusDocs = faltantes.length > 0
      ? ['*❌ Documentos pendentes:*', ...faltantes.map((d) => `• ${d.label}`)]
      : ['*✅ Situação documental:* Nenhuma pendência (documentação completa).'];

    return [
      '*Resumo de Homologação*',
      `• Colaborador: ${nome}`,
      ...(empresa ? [`• Cliente: ${empresa}`] : []),
      ...(cpfFmt ? [`• CPF: ${cpfFmt}`] : []),
      `• Modalidade: ${item?.tipo_contratacao}`,
      `• Homologação: ${dataHomol}${local ? ` (${local})` : ''}`,
      '',
      '*✔️ Documentos recebidos / conferidos:*',
      ...(listaRecebidos.length > 0 ? listaRecebidos : ['• Nenhum documento registrado ainda.']),
      '',
      ...blocoStatusDocs,
      ...(item?.ressalva_pos_homologacao
        ? ['', `*⚠️ Ressalva:* ${item.ressalva_pos_homologacao}`]
        : []),
      ...(item?.observacoes ? ['', `*📝 Observações:* ${item.observacoes}`] : []),
    ].join('\n');
  }

  const prazo = item?.data_limite_docs || item?.data_homologacao;
  if (faltantes.length === 0) {
    return [
      '*Documentação Completa*',
      `• Colaborador: ${nome}`,
      ...(empresa ? [`• Empresa: ${empresa}`] : []),
      ...(prazo ? [`• Homologação: ${formatarDataBr(prazo)}`] : []),
      '',
      'Todos os documentos obrigatórios foram recebidos e conferidos, sem pendências.',
    ].join('\n');
  }

  return [
    '*Pendência de Documentos*',
    `• Colaborador: ${nome}`,
    ...(empresa ? [`• Empresa: ${empresa}`] : []),
    ...(prazo ? [`• Prazo limite: ${formatarDataBr(prazo)}`] : []),
    '',
    '*❌ Documentos pendentes:*',
    ...faltantes.map((d) => `• ${d.label}`),
  ].join('\n');
}

/**
 * Gera assunto e corpo de e-mail padronizado para conferência/cobrança de documentos.
 */
export function gerarEmailCobrancaDocs(item) {
  const conf = confrontarDocumentosLegais(item?.documentos_entregues, item?.tipo_contratacao, item);
  const recebidos = conf.itens.filter((d) => d.recebido);
  const dispensados = conf.itens.filter((d) => d.dispensado);
  const faltantes = conf.faltantes;
  const nome = item?.candidato_nome || 'Candidato';
  const empresa = item?.empresa_nome ? ` - ${item.empresa_nome}` : '';
  const dataHomol = item?.data_homologacao ? formatarDataBr(item.data_homologacao) : '';
  const dataLimite = item?.data_limite_docs ? formatarDataBr(item.data_limite_docs) : '';

  if (ehHomologacao(item?.tipo_contratacao)) {
    const assunto = `${item.tipo_contratacao} — ${nome}${empresa}${dataHomol ? ` (${dataHomol})` : ''} | Tarhget Fortaleza`;
    const cabecalho = montarBlocoDadosColaborador(item, {
      incluirDatasCompletas: false,
      incluirPrazoClt: true,
    });

    const listaRecebidos = [
      ...recebidos.map((d) => `• ${d.label}`),
      ...dispensados.map((d) => `• ${d.label} (Dispensado pela NR-7 — ${conf.diasVinculo} dias de vínculo)`),
    ];

    const blocoSituacao = faltantes.length > 0
      ? [
          '❌ DOCUMENTOS PENDENTES',
          ...faltantes.map((d) => `• ${d.label}`),
        ]
      : [
          '✅ SITUAÇÃO DOCUMENTAL',
          '• Nenhuma pendência (documentação completa).',
        ];

    const fechamento = faltantes.length > 0
      ? 'Reforçamos o cumprimento do prazo legal de 10 dias corridos do término do contrato (Art. 477, § 6º da CLT). Agradecemos o retorno com urgência para concluirmos a homologação sem pendências.'
      : item?.status === 'homologado'
        ? 'Toda a documentação foi conferida e a homologação encontra-se concluída, sem pendências documentais.'
        : item?.status === 'remoto'
          ? 'Toda a documentação obrigatória foi conferida para a homologação remota, sem pendências no momento.'
          : 'Toda a documentação obrigatória foi recebida e conferida, estando o processo apto para a homologação sem pendências.';

    const corpo = [
      'Prezados(as),',
      '',
      'Segue abaixo o status atualizado da conferência de documentos para homologação:',
      '',
      cabecalho,
      '',
      '✔️ DOCUMENTOS RECEBIDOS / CONFERIDOS',
      ...(listaRecebidos.length > 0
        ? listaRecebidos
        : ['• Nenhum documento recebido/conferido até o momento.']),
      '',
      ...blocoSituacao,
      ...(item?.observacoes ? ['', '📝 OBSERVAÇÕES', item.observacoes] : []),
      ...(item?.ressalva_pos_homologacao
        ? ['', '⚠️ RESSALVAS / PONTOS DE ATENÇÃO', `• ${item.ressalva_pos_homologacao}`]
        : []),
      '',
      fechamento,
      '',
      ...ASSINATURA_TARHGET,
    ].join('\n');

    return { assunto, corpo, faltantes, recebidos };
  }

  const assunto = faltantes.length > 0
    ? `Pendência de Documentos para Homologação: ${nome}${empresa}${dataHomol ? ` (${dataHomol})` : ''}`
    : `Documentação Conferida para Admissão: ${nome}${empresa}${dataHomol ? ` (${dataHomol})` : ''}`;

  const blocoDados = [
    SEPARADOR_COMUNICACAO,
    'DADOS DO COLABORADOR',
    `• Colaborador: ${nome}`,
    ...(item?.empresa_nome ? [`• Empresa: ${item.empresa_nome}`] : []),
    ...(formatarCpfExibicao(item?.cpf) ? [`• CPF: ${formatarCpfExibicao(item?.cpf)}`] : []),
    ...(dataHomol ? [`• Data da homologação: ${dataHomol}`] : []),
    ...(dataLimite ? [`• Prazo limite para envio: ${dataLimite}`] : []),
    SEPARADOR_COMUNICACAO,
  ].join('\n');

  const corpo = faltantes.length > 0
    ? [
        'Prezados(as),',
        '',
        'Solicitamos o envio dos documentos pendentes abaixo, necessários para a conclusão do processo de contratação/homologação:',
        '',
        blocoDados,
        '',
        '❌ DOCUMENTOS PENDENTES',
        ...faltantes.map((d) => `• ${d.label}`),
        '',
        'Agradecemos o retorno com urgência para evitarmos atrasos na homologação.',
        '',
        ...ASSINATURA_TARHGET,
      ].join('\n')
    : [
        'Prezados(as),',
        '',
        'Confirmamos que todos os documentos obrigatórios abaixo foram recebidos e conferidos:',
        '',
        blocoDados,
        '',
        '✅ SITUAÇÃO DOCUMENTAL',
        '• Nenhuma pendência (documentação completa).',
        '',
        ...ASSINATURA_TARHGET,
      ].join('\n');

  return { assunto, corpo, faltantes, recebidos };
}

export const SETORES_COBRANCA = [
  {
    id: 'dp_ponto',
    nome: 'DP Ponto',
    email: 'dpponto.trade@gpssa.com.br',
    docs: ['folha_ponto'],
  },
  {
    id: 'financeiro_bko',
    nome: 'Financeiro BKO',
    email: 'financeiro.bko@gtrademark.com.br',
    docs: ['espelho_saldo'],
  },
  {
    id: 'homologacao_trade',
    nome: 'Homologação Trade',
    email: 'homologacaotrade@gpssa.com.br',
    docs: ['trct', 'sd'],
  },
  {
    id: 'rh_atende',
    nome: 'RH Atende',
    email: '',
    docs: [
      'termo_desligamento',
      'agendamento_homologacao',
      'termo_convenio',
      'aso_dm',
      'devolucao_ativos',
      'entrevista_desligamento',
    ],
  },
];

/**
 * Agrupa documentos faltantes de processos de Homologação por setor responsável
 * para cobrança em lote.
 */
export function gerarCobrancasPorSetor(lista = [], { incluirRemotos = false, emailsSetores = {} } = {}) {
  const elegiveis = (Array.isArray(lista) ? lista : []).filter((item) => {
    if (!ehHomologacao(item?.tipo_contratacao)) return false;
    if (item?.status === 'homologado' || item?.status === 'cancelado') return false;
    if (item?.status === 'remoto' && !incluirRemotos) return false;
    return true;
  });

  const saida = [];
  for (const setor of SETORES_COBRANCA) {
    const linhas = [];
    for (const item of elegiveis) {
      const conf = confrontarDocumentosLegais(
        item?.documentos_entregues,
        item?.tipo_contratacao,
        item,
      );
      const pendDoSetor = conf.faltantes.filter((d) => setor.docs.includes(d.id));
      if (pendDoSetor.length > 0) {
        linhas.push({
          id: item.id,
          nome: item.candidato_nome,
          cpf: formatarCpfExibicao(item.cpf) || '—',
          empresa: item.empresa_nome || '—',
          matricula: item.matricula || '—',
          dataHomologacao: item.data_homologacao ? formatarDataBr(item.data_homologacao) : 'A agendar',
          prazoClt: calcularPrazoClt10Dias(item),
          docs: pendDoSetor.map((d) => d.label),
          status: item.status,
        });
      }
    }

    if (linhas.length === 0) continue;

    const unico = linhas.length === 1 ? linhas[0] : null;
    const assunto = unico
      ? `Pendência de Homologação — ${setor.nome} | ${unico.nome}${
          unico.empresa && unico.empresa !== '—' ? ` (${unico.empresa})` : ''
        } | Tarhget Fortaleza`
      : `Pendências de Homologação — ${setor.nome} (${linhas.length} colaboradores) | Tarhget Fortaleza`;

    const introducao = unico
      ? `Para concluirmos a homologação abaixo dentro do prazo legal (Art. 477, § 6º da CLT), solicitamos o envio ${
          unico.docs.length === 1 ? 'do documento pendente' : 'dos documentos pendentes'
        }:`
      : 'Para concluirmos as homologações abaixo dentro do prazo legal (Art. 477, § 6º da CLT), solicitamos o envio dos documentos pendentes:';

    const blocos = linhas.map((l, idx) => {
      const titulo = unico ? l.nome : `${idx + 1}. ${l.nome}`;
      const campos = [
        titulo,
        `• Cliente: ${l.empresa}`,
        ...(l.matricula && l.matricula !== '—' ? [`• Matrícula: ${l.matricula}`] : []),
        ...(l.cpf && l.cpf !== '—' ? [`• CPF: ${l.cpf}`] : []),
        `• Homologação: ${l.dataHomologacao}`,
        ...(l.prazoClt?.dataLimiteClt
          ? [`• Prazo legal CLT (10d): ${formatarDataBr(l.prazoClt.dataLimiteClt)}`]
          : []),
        '• Pendente:',
        ...l.docs.map((doc) => `  - ${doc}`),
      ];
      return campos.join('\n');
    });

    const corpo = [
      `Prezados(as) do time ${setor.nome},`,
      '',
      introducao,
      '',
      SEPARADOR_COMUNICACAO,
      blocos.join(`\n\n${SEPARADOR_COMUNICACAO}\n`),
      SEPARADOR_COMUNICACAO,
      '',
      'Agradecemos o retorno prioritário.',
      '',
      ...ASSINATURA_TARHGET,
    ].join('\n');

    const emailConfigurado =
      emailsSetores && Object.prototype.hasOwnProperty.call(emailsSetores, setor.id)
        ? String(emailsSetores[setor.id] || '').trim()
        : setor.email;

    saida.push({
      id: setor.id,
      nome: setor.nome,
      email: emailConfigurado,
      totalItens: linhas.length,
      itens: linhas,
      assunto,
      corpo,
    });
  }
  return saida;
}

const REGEX_EMAIL_SIMPLES = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function ehEmailReal(email) {
  const limpo = String(email || '').trim().toLowerCase();
  if (!limpo || !REGEX_EMAIL_SIMPLES.test(limpo)) return false;
  if (/@docflow\.local$/i.test(limpo)) return false;
  return true;
}

/**
 * Sugere destinatários válidos a partir de e-mail origem, Tomadores, Empresas e Setores configurados.
 */
export function sugerirDestinatariosEmail(
  item,
  { empresas = [], tomadores = [], emailsSetores = {} } = {},
) {
  const vistos = new Set();
  const sugestoes = [];
  const adicionar = (label, email, origem) => {
    const limpo = String(email || '').trim().toLowerCase();
    if (!ehEmailReal(limpo) || vistos.has(limpo)) return;
    vistos.add(limpo);
    sugestoes.push({ label, email: limpo, origem });
  };

  if (ehEmailReal(item?.email_origem)) {
    adicionar('Origem da thread', item.email_origem, 'thread');
  }

  const empNorm = normalizarTexto(item?.empresa_nome || '');
  if (empNorm) {
    for (const t of Array.isArray(tomadores) ? tomadores : []) {
      const cliNorm = normalizarTexto(t?.cliente || '');
      const lblNorm = normalizarTexto(t?.label || '');
      const match =
        (cliNorm && (empNorm.includes(cliNorm) || cliNorm.includes(empNorm))) ||
        (lblNorm && lblNorm.includes(empNorm));
      if (match && ehEmailReal(t?.email)) {
        adicionar(t.cliente || t.label || 'Tomador', t.email, 'tomador');
      }
    }
  }

  for (const e of Array.isArray(empresas) ? empresas : []) {
    const mesmoId = item?.empresa_id && e?.id === item.empresa_id;
    const eNorm = normalizarTexto(e?.nome || '');
    const mesmoNome = empNorm && eNorm && (empNorm.includes(eNorm) || eNorm.includes(empNorm));
    if ((mesmoId || mesmoNome) && ehEmailReal(e?.email_responsavel)) {
      adicionar(e.nome || 'Empresa', e.email_responsavel, 'empresa');
    }
  }

  for (const setor of SETORES_COBRANCA) {
    const emailSetor =
      emailsSetores && Object.prototype.hasOwnProperty.call(emailsSetores, setor.id)
        ? emailsSetores[setor.id]
        : setor.email;
    if (ehEmailReal(emailSetor)) {
      adicionar(setor.nome, emailSetor, 'setor');
    }
  }

  return sugestoes;
}

/**
 * Converte texto livre de ativos devolvidos (ex.: "3 polos G, 1 bota 42, Galaxy A13 IMEI 123456789012345")
 * em itens estruturados compatíveis com `public.estoque`.
 */
export function parsearAtivosParaEstoque(ativosTexto, item = {}) {
  const bruto = String(ativosTexto || '').trim();
  if (!bruto) return [];
  const partes = bruto
    .split(/[,;\n]+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2);

  return partes.map((parte) => {
    const norm = normalizarTexto(parte);
    const qtdMatch = /^(\d{1,2})\s*(?:x\s*)?(.*)$/i.exec(parte);
    const quantidade = qtdMatch ? Math.max(1, Math.min(50, Number(qtdMatch[1]) || 1)) : 1;
    const descBase = (qtdMatch && qtdMatch[2].trim() ? qtdMatch[2].trim() : parte).trim();

    const imeiMatch = /imei\s*[:#-]?\s*(\d{10,17})/i.exec(parte);
    const imei = imeiMatch ? imeiMatch[1] : '';

    let tipo = 'Outro';
    if (/(celular|smartphone|galaxy|motorola|iphone|redmi|xiaomi|aparelho|\bimei\b)/.test(norm)) {
      tipo = 'Celular';
    } else if (/(\bchip\b|\bsim\b|vivo|claro|tim\b)/.test(norm)) {
      tipo = 'Chip';
    } else if (/(bota|epi|luva|capacete|oculos|protetor|colete)/.test(norm)) {
      tipo = 'EPI';
    } else if (/(polo|camisa|camiseta|uniforme|calca|jaqueta|avental|cracha)/.test(norm)) {
      tipo = 'Uniforme';
    }

    let tamanho = '';
    if (tipo === 'Uniforme' || tipo === 'EPI') {
      const tamMatch = /\b(PP|P|M|G|GG|XG|XXG|\d{2})\b/.exec(descBase.toUpperCase());
      if (tamMatch) tamanho = tamMatch[1];
    }

    const modelo = tipo === 'Celular' ? descBase.replace(/imei\s*[:#-]?\s*\d{10,17}/i, '').trim() : '';

    return {
      nomeNovo: descBase.toUpperCase(),
      tipo,
      tamanho,
      modelo,
      empresa: item?.empresa_nome || '',
      imei,
      detalhes: `Devolvido na homologação de ${item?.candidato_nome || 'colaborador'}`,
      quantidade,
    };
  });
}

/**
 * Gera e-mail de entrega de kit / fechamento de homologação no padrão organizado da Tarhget Fortaleza.
 */
export function gerarEmailEntregaTarhget(item) {
  const conf = confrontarDocumentosLegais(item?.documentos_entregues, item?.tipo_contratacao, item);
  const recebidos = conf.itens.filter((d) => d.recebido);
  const dispensados = conf.itens.filter((d) => d.dispensado);
  const faltantes = conf.faltantes;

  const cliente = String(item?.empresa_nome || '').trim();
  const nome = item?.candidato_nome || 'Colaborador';
  const assunto = `${item?.tipo_contratacao || 'Homologação'} — ${nome}${cliente ? ` | ${cliente}` : ''} | Tarhget Fortaleza`;

  const blocoDados = montarBlocoDadosColaborador(item, {
    incluirDatasCompletas: true,
    incluirPrazoClt: false,
  });

  const listaAnexo = recebidos.length
    ? recebidos.map((d) => {
        if (d.id === 'devolucao_ativos' && item?.ativos_info) {
          return `• ${d.label}\n  Ativos devolvidos: ${item.ativos_info}`;
        }
        if (d.id === 'entrevista_desligamento') {
          return '• Entrevista de Desligamento (Realizado)\n  Link: https://forms.office.com/r/wLHYQHEKjn';
        }
        return `• ${d.label}`;
      })
    : ['• Nenhum documento registrado até o momento.'];

  if (dispensados.length > 0) {
    for (const d of dispensados) {
      listaAnexo.push(`• ${d.label} (Dispensado pela NR-7 — ${conf.diasVinculo} dias de vínculo)`);
    }
  }

  const temAtivosPendentes = Boolean(
    item?.ativos_info && !recebidos.some((d) => d.id === 'devolucao_ativos'),
  );

  const blocoSituacao = faltantes.length > 0 || temAtivosPendentes
    ? [
        '❌ PENDÊNCIAS PARA HOMOLOGAÇÃO',
        ...faltantes.map((d) => `• ${d.label}`),
        ...(temAtivosPendentes ? [`• Devolução de ativos: ${item.ativos_info}`] : []),
      ]
    : [
        '✅ SITUAÇÃO DOCUMENTAL',
        '• Nenhuma pendência documental.',
      ];

  const corpo = [
    'Prezados(as),',
    '',
    'Seguem os dados e o resumo atualizado da documentação de homologação:',
    '',
    blocoDados,
    '',
    '✔️ DOCUMENTOS EM ANEXO / CONFERIDOS',
    ...listaAnexo,
    '',
    ...blocoSituacao,
    ...(item?.ressalva_pos_homologacao
      ? ['', '⚠️ RESSALVAS / PONTOS DE ATENÇÃO', `• ${item.ressalva_pos_homologacao}`]
      : []),
    '',
    ...ASSINATURA_TARHGET,
  ].join('\n');

  return { assunto, corpo, faltantes, recebidos };
}

/**
 * Lista homologações não canceladas agendadas entre hoje e os próximos `diasJanela` dias.
 */
export function filtrarProximasHomologacoes(lista = [], referencia = new Date(), diasJanela = 7) {
  const hoje = new Date(referencia.getFullYear(), referencia.getMonth(), referencia.getDate());
  const out = [];
  for (const item of Array.isArray(lista) ? lista : []) {
    if (item?.status === 'cancelado') continue;
    const dt = parseIsoParaDate(item?.data_homologacao);
    if (!dt) continue;
    const diasAte = Math.round((dt.getTime() - hoje.getTime()) / 86400_000);
    if (diasAte >= 0 && diasAte <= diasJanela) {
      out.push({ ...item, diasAte });
    }
  }
  return out.sort((a, b) => a.diasAte - b.diasAte);
}

function escaparCsv(valor) {
  const s = String(valor ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""');
  return `"${s}"`;
}

/**
 * Gera CSV UTF-8 com BOM separado por ";" compatível com Microsoft Excel (PT-BR).
 */
export function gerarCsvHomologacoes(lista = []) {
  const cabecalho = [
    'Cliente',
    'Matrícula',
    'Colaborador',
    'CPF',
    'Cidade',
    'Modalidade',
    'Admissão',
    'Desligamento',
    'Prazo 10d CLT',
    'Homologação',
    'Local',
    'Status',
    'Docs Atendidos',
    'Pendências',
    'Ativos / Logística Reversa',
    'Ressalvas Pós-Homologação',
  ];

  const linhas = (Array.isArray(lista) ? lista : []).map((item) => {
    const conf = confrontarDocumentosLegais(item?.documentos_entregues, item?.tipo_contratacao, item);
    const prazoClt = calcularPrazoClt10Dias(item);
    const statusLabel =
      item?.status === 'homologado'
        ? 'Feita'
        : item?.status === 'remoto'
          ? 'Remota'
          : item?.status === 'cancelado'
            ? 'Cancelado'
            : item?.status === 'apto'
              ? 'Apto'
              : 'Pendente';
    return [
      item?.empresa_nome || '',
      item?.matricula || '',
      item?.candidato_nome || '',
      item?.cpf || '',
      item?.cidade || '',
      item?.tipo_contratacao || '',
      item?.data_admissao ? formatarDataBr(item.data_admissao) : '',
      prazoClt?.dataDesligamento ? formatarDataBr(prazoClt.dataDesligamento) : '',
      prazoClt?.dataLimiteClt ? formatarDataBr(prazoClt.dataLimiteClt) : '',
      item?.data_homologacao ? formatarDataBr(item.data_homologacao) : '',
      item?.local_homologacao || (item?.status === 'remoto' ? 'TEAMS' : ''),
      statusLabel,
      `${conf.totalAtendidos}/${conf.totalObrigatorios}`,
      conf.faltantes.map((d) => d.label).join(', '),
      item?.ativos_info || '',
      item?.ressalva_pos_homologacao || '',
    ]
      .map(escaparCsv)
      .join(';');
  });

  return `\uFEFF${[cabecalho.map(escaparCsv).join(';'), ...linhas].join('\r\n')}`;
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
  const statusValido = STATUS_PERMITIDOS.includes(item.status) ? item.status : 'pendente';
  const payload = {
    ...(item.id ? { id: item.id } : {}),
    candidato_nome: String(item.candidato_nome || '').trim(),
    cpf: String(item.cpf || '').trim(),
    telefone: String(item.telefone || '').trim(),
    matricula: String(item.matricula || '').trim(),
    cidade: String(item.cidade || '').trim(),
    local_homologacao: String(item.local_homologacao || '').trim(),
    email_origem: String(item.email_origem || '').trim(),
    email_message_id: String(item.email_message_id || '').trim(),
    funcionario_id: item.funcionario_id || null,
    empresa_id: item.empresa_id || null,
    empresa_nome: String(item.empresa_nome || '').trim(),
    cargo: String(item.cargo || 'PROMOTOR').trim(),
    tipo_contratacao: String(item.tipo_contratacao || 'CLT').trim(),
    data_admissao: item.data_admissao || null,
    data_desligamento: item.data_desligamento || null,
    data_limite_docs: item.data_limite_docs || null,
    data_homologacao: item.data_homologacao || null,
    documentos_entregues: Array.isArray(item.documentos_entregues) ? item.documentos_entregues : [],
    ativos_info: String(item.ativos_info || '').trim(),
    ressalva_pos_homologacao: String(item.ressalva_pos_homologacao || '').trim(),
    observacoes: String(item.observacoes || '').trim(),
    status: statusValido,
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

export const CC_PADRAO_HOMOLOGACAO = 'luciano.milfont@tarhgetfortaleza.com.br';

export async function listarCobrancasBanco() {
  const { data, error } = await supabase
    .from('homologacao_cobrancas')
    .select('*')
    .order('enviado_em', { ascending: false })
    .limit(200);
  if (error) throw error;
  return data || [];
}

export async function listarSyncLogsBanco() {
  const { data, error } = await supabase
    .from('homologacao_sync_logs')
    .select('*')
    .order('executado_em', { ascending: false })
    .limit(10);
  if (error) throw error;
  return data || [];
}

export async function enviarEmailHomologacaoDireto(payload) {
  const { data, error } = await supabase.functions.invoke('enviar-email-homologacao', {
    body: payload,
  });
  if (error) throw new Error(error.message || 'Falha ao chamar envio de e-mail.');
  if (data?.erro) throw new Error(data.erro);
  return data;
}

export async function executarAutomacaoHomologacao(modo = 'apenas_boletim') {
  const { data, error } = await supabase.functions.invoke('sincronizar-homologacoes-cron', {
    body: { modo },
  });
  if (error) throw new Error(error.message || 'Falha ao executar automação.');
  if (data?.erro) throw new Error(data.erro);
  return data;
}

/**
 * Avalia o histórico de cobranças de um registro para exibir badge "Cobrado",
 * alerta anti-duplicação (< 24h) e sinalização de follow-up (+24h sem conclusão).
 */
export function avaliarStatusCobranca(item, cobrancas = [], referencia = new Date()) {
  const lista = Array.isArray(cobrancas) ? cobrancas : [];
  const historico = lista
    .filter((c) => item?.id && c?.contratacao_id === item.id)
    .sort((a, b) => (Date.parse(b.enviado_em) || 0) - (Date.parse(a.enviado_em) || 0));

  const ultimaCobranca = historico[0] || null;
  if (!ultimaCobranca) {
    return {
      ultimaCobranca: null,
      historico: [],
      horasDesdeCobranca: null,
      recente24h: false,
      precisaFollowUp: false,
    };
  }

  const tsEnvio = Date.parse(ultimaCobranca.enviado_em);
  const horasDesdeCobranca = Number.isNaN(tsEnvio)
    ? null
    : Math.max(0, (referencia.getTime() - tsEnvio) / 3600_000);
  const recente24h = horasDesdeCobranca !== null && horasDesdeCobranca < 24;
  const encerrado = ['homologado', 'remoto', 'cancelado'].includes(item?.status);
  const precisaFollowUp = horasDesdeCobranca !== null && horasDesdeCobranca >= 24 && !encerrado;

  return {
    ultimaCobranca,
    historico,
    horasDesdeCobranca,
    recente24h,
    precisaFollowUp,
  };
}

export const CONFIG_HOMOLOGACAO_PADRAO = {
  id: 'padrao',
  setores_emails: {
    dp_ponto: 'dpponto.trade@gpssa.com.br',
    financeiro_bko: 'financeiro.bko@gtrademark.com.br',
    homologacao_trade: 'homologacaotrade@gpssa.com.br',
    rh_atende: '',
  },
  cc_padrao: CC_PADRAO_HOMOLOGACAO,
  boletim_emails: 'vanessa.freitas@tarhgetfortaleza.com.br',
  boletim_por_email: true,
};

export async function carregarConfigHomologacao() {
  const { data, error } = await supabase
    .from('homologacao_config')
    .select('*')
    .eq('id', 'padrao')
    .maybeSingle();
  if (error) throw error;
  if (!data) return CONFIG_HOMOLOGACAO_PADRAO;
  return {
    ...CONFIG_HOMOLOGACAO_PADRAO,
    ...data,
    setores_emails: {
      ...CONFIG_HOMOLOGACAO_PADRAO.setores_emails,
      ...(data.setores_emails || {}),
    },
  };
}

export async function salvarConfigHomologacao(cfg) {
  const payload = {
    id: 'padrao',
    setores_emails: {
      ...CONFIG_HOMOLOGACAO_PADRAO.setores_emails,
      ...(cfg?.setores_emails || {}),
    },
    cc_padrao: String(cfg?.cc_padrao || '').trim(),
    boletim_emails: String(cfg?.boletim_emails || '').trim(),
    boletim_por_email: cfg?.boletim_por_email !== false,
    atualizado_em: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from('homologacao_config')
    .upsert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function listarTomadoresReembolsoBanco() {
  const { data, error } = await supabase
    .from('tomadores_reembolso')
    .select('id, label, cliente, email, contato')
    .order('label', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function cadastrarFuncionarioDeContratacao(item) {
  const [cidadeParte, ufParte] = String(item?.cidade || '').split(/[-/]/).map((s) => s.trim());
  const dadosExtras = {
    ...(item?.cpf ? { CPF: item.cpf } : {}),
    ...(cidadeParte ? { 'Cidade do Candidato': cidadeParte } : {}),
    ...(ufParte ? { UF: ufParte } : {}),
    ...(item?.empresa_nome ? { Empresa: item.empresa_nome } : {}),
    ...(item?.matricula ? { Matrícula: item.matricula } : {}),
    ...(item?.telefone ? { Telefone: item.telefone } : {}),
  };

  const { data: funcionario, error: errFunc } = await supabase
    .from('funcionarios')
    .insert({
      nome: String(item?.candidato_nome || '').trim(),
      empresa_id: item?.empresa_id || null,
      cargo: String(item?.cargo || 'PROMOTOR').trim(),
      data_admissao: item?.data_admissao || null,
      dados_extras: dadosExtras,
    })
    .select()
    .single();
  if (errFunc) throw errFunc;

  invalidar('funcionarios');

  let contratacao = item;
  if (item?.id && funcionario?.id) {
    contratacao = await salvarContratacaoBanco({
      ...item,
      funcionario_id: funcionario.id,
    });
  }
  return { funcionario, contratacao };
}

export async function marcarFuncionarioDesligado(funcionario, item) {
  if (!funcionario?.id) throw new Error('Funcionário não vinculado.');
  const dtDesl = item?.data_desligamento || item?.data_homologacao || dateParaIso(new Date());
  const novosExtras = {
    ...(funcionario.dados_extras || {}),
    Status: 'Desligado',
    'Data Desligamento': formatarDataBr(dtDesl),
    ...(item?.tipo_contratacao ? { 'Modalidade Desligamento': item.tipo_contratacao } : {}),
  };
  const { data, error } = await supabase
    .from('funcionarios')
    .update({ dados_extras: novosExtras })
    .eq('id', funcionario.id)
    .select()
    .single();
  if (error) throw error;
  invalidar('funcionarios');
  return data;
}

export async function devolverAtivosAoEstoque(item, itensParsed = [], usuarioEmail = '') {
  const validos = (Array.isArray(itensParsed) ? itensParsed : []).filter((it) =>
    String(it?.nomeNovo || '').trim(),
  );
  if (validos.length === 0) throw new Error('Nenhum item válido para devolver ao estoque.');

  const linhasEstoque = [];
  for (const it of validos) {
    const qtd = Math.max(1, Number(it.quantidade) || 1);
    for (let i = 0; i < qtd; i += 1) {
      linhasEstoque.push({
        nomeNovo: String(it.nomeNovo).toUpperCase().trim(),
        tipo: String(it.tipo || 'Outro').trim(),
        tamanho: it.tamanho ? String(it.tamanho).toUpperCase().trim() : null,
        modelo: it.modelo ? String(it.modelo).trim() : null,
        empresa: it.empresa ? String(it.empresa).trim() : (item?.empresa_nome || null),
        imei: it.imei ? String(it.imei).trim() : null,
        detalhes:
          String(it.detalhes || '').trim() ||
          `Devolvido na homologação de ${item?.candidato_nome || 'colaborador'}`,
        tipoAssociacao: 'ESTOQUE',
        nomeAssociacao: 'DEVOLUÇÃO HOMOLOGAÇÃO',
      });
    }
  }

  const { error: errEst } = await supabase.from('estoque').insert(linhasEstoque);
  if (errEst) throw errEst;

  const { error: errMov } = await supabase.from('movimentacoes').insert({
    usuario_nome: usuarioEmail || 'Systarhget',
    acao: 'DEVOLUCAO_HOMOLOGACAO',
    item_nome: validos.map((i) => `${i.quantidade || 1}x ${i.nomeNovo}`).join(', ').slice(0, 200),
    quantidade: linhasEstoque.length,
    coligada_destino: 'ESTOQUE',
    cliente_destino: item?.empresa_nome || null,
    detalhes_auditoria: `Devolução de ${item?.candidato_nome || 'colaborador'} (CPF: ${item?.cpf || '—'})`,
  });
  if (errMov) console.error('movimentacoes log erro:', errMov);

  return { totalUnidades: linhasEstoque.length };
}

export async function criarSolicitacaoLogisticaReversa(item, usuarioId = null) {
  // ATENÇÃO: solicitacoes_correios.promotor_id é bigint — sempre enviar null para UUID de funcionarios.
  const payload = {
    user_id: usuarioId || null,
    promotor_id: null,
    promotor_nome: String(item?.candidato_nome || '').trim(),
    cpf: String(item?.cpf || '').trim() || null,
    material: String(item?.ativos_info || 'Ativos / Uniformes').trim(),
    modalidade: 'Logística Reversa',
  };
  const { data, error } = await supabase
    .from('solicitacoes_correios')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function listarSolicitacoesCorreiosBanco() {
  const { data, error } = await supabase
    .from('solicitacoes_correios')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return data || [];
}

export async function excluirSolicitacaoCorreiosBanco(id) {
  const { error } = await supabase.from('solicitacoes_correios').delete().eq('id', id);
  if (error) throw error;
}

export const TIPOS_EXAME = [
  'Admissional',
  'Demissional',
  'Periódico',
  'Retorno ao Trabalho',
  'Mudança de Função',
];

export const STATUS_EXAME = [
  { id: 'solicitar', label: 'Solicitar', dot: 'bg-amber-500' },
  { id: 'encaminhado', label: 'Encaminhado', dot: 'bg-sky-500' },
  { id: 'agendado', label: 'Agendado', dot: 'bg-indigo-500' },
  { id: 'faltou', label: 'Faltou', dot: 'bg-rose-500' },
  { id: 'realizado', label: 'Realizado', dot: 'bg-emerald-500' },
  { id: 'dispensado', label: 'Dispensado NR-7', dot: 'bg-slate-400' },
  { id: 'cancelado', label: 'Cancelado', dot: 'bg-slate-300' },
];

export function filaDoProcesso(item) {
  const tipo = String(item?.tipo_contratacao || '').trim();
  if (tipo === 'Homologação (PD)') return 'pd';
  if (ehHomologacao(tipo)) return 'desligamento';
  return 'admissao';
}

function tsDataIsoAsc(iso) {
  const dt = parseIsoParaDate(iso);
  return dt ? dt.getTime() : Number.POSITIVE_INFINITY;
}

/**
 * Ordena automaticamente os processos por urgência:
 * 0. CLT 10d vencido -> 1. CLT urgente / semáforo vermelho -> 2. Pendentes/Aptos
 * 3. Encerrados com ressalva -> 4. Encerrados sem ressalva -> 5. Cancelados.
 */
export function ordenarPorUrgencia(lista = [], referencia = new Date()) {
  const itens = Array.isArray(lista) ? [...lista] : [];
  return itens
    .map((item) => {
      const status = item?.status || 'pendente';
      const encerrado = status === 'homologado' || status === 'remoto';
      const temRessalva = Boolean(String(item?.ressalva_pos_homologacao || '').trim());
      const prazoClt = calcularPrazoClt10Dias(item, referencia);
      const sem = avaliarSemaforoHomologacao(item, referencia);

      let grupo = 2;
      let sub = tsDataIsoAsc(item?.data_homologacao || item?.data_limite_docs || item?.data_admissao);

      if (status === 'cancelado') {
        grupo = 5;
        sub = 0;
      } else if (encerrado && !temRessalva) {
        grupo = 4;
        const dtHom = parseIsoParaDate(item?.data_homologacao);
        sub = dtHom ? -dtHom.getTime() : 0;
      } else if (encerrado && temRessalva) {
        grupo = 3;
        const dtHom = parseIsoParaDate(item?.data_homologacao);
        sub = dtHom ? -dtHom.getTime() : 0;
      } else if (prazoClt?.vencido) {
        grupo = 0;
        sub = prazoClt.diasRestantesClt;
      } else if (prazoClt?.urgente || sem.nivel === 'vermelho') {
        grupo = 1;
        sub = prazoClt?.urgente
          ? prazoClt.diasRestantesClt
          : (sem.diasRestantes ?? 999);
      }
      return { item, grupo, sub };
    })
    .sort((a, b) => {
      if (a.grupo !== b.grupo) return a.grupo - b.grupo;
      if (a.sub !== b.sub) return a.sub - b.sub;
      return String(a.item?.candidato_nome || '').localeCompare(
        String(b.item?.candidato_nome || ''),
        'pt-BR',
      );
    })
    .map((x) => x.item);
}

/**
 * Ordena a fila de exames médicos (ASO) por prioridade operacional.
 */
export function ordenarExamesPorUrgencia(exames = [], referencia = new Date()) {
  const hoje = new Date(referencia.getFullYear(), referencia.getMonth(), referencia.getDate()).getTime();
  const pesoStatus = {
    faltou: 0,
    solicitar: 1,
    encaminhado: 2,
    agendado: 3,
    realizado: 4,
    dispensado: 5,
    cancelado: 6,
  };
  return (Array.isArray(exames) ? [...exames] : []).sort((a, b) => {
    const pa = pesoStatus[a?.status] ?? 3;
    const pb = pesoStatus[b?.status] ?? 3;
    if (pa !== pb) return pa - pb;

    if (a?.status === 'agendado' && b?.status === 'agendado') {
      const ta = tsDataIsoAsc(a?.data_agendamento);
      const tb = tsDataIsoAsc(b?.data_agendamento);
      const aVenc = ta < hoje;
      const bVenc = tb < hoje;
      if (aVenc !== bVenc) return aVenc ? -1 : 1;
      if (ta !== tb) return ta - tb;
    } else if (a?.status === 'realizado' && b?.status === 'realizado') {
      const ra = parseIsoParaDate(a?.data_realizacao)?.getTime() || 0;
      const rb = parseIsoParaDate(b?.data_realizacao)?.getTime() || 0;
      if (ra !== rb) return rb - ra;
    }

    return String(a?.colaborador_nome || '').localeCompare(
      String(b?.colaborador_nome || ''),
      'pt-BR',
    );
  });
}

export function gerarMensagemWhatsAppExame(exame) {
  const nome = exame?.colaborador_nome || 'Colaborador(a)';
  const tipo = exame?.tipo_exame || 'ASO';
  const dataAg = exame?.data_agendamento ? formatarDataBr(exame.data_agendamento) : '';
  const horario = String(exame?.horario || '').trim();
  const clinica = String(exame?.clinica_nome || '').trim();
  const endereco = String(exame?.clinica_endereco || '').trim();

  if (exame?.status === 'realizado') {
    const dtReal = exame?.data_realizacao ? formatarDataBr(exame.data_realizacao) : '';
    return [
      `*ASO ${tipo} — Realizado*`,
      `• Colaborador: ${nome}`,
      ...(dtReal ? [`• Data: ${dtReal}`] : []),
      ...(exame?.resultado ? [`• Resultado: ${exame.resultado}`] : []),
    ].join('\n');
  }

  if (exame?.status === 'dispensado') {
    return [
      `*ASO ${tipo} — Dispensado (NR-7)*`,
      `• Colaborador: ${nome}`,
      'Dispensado conforme regra de prazo da NR-7 (vínculo dentro do período de validade do último exame).',
    ].join('\n');
  }

  const cabecalho = exame?.status === 'faltou'
    ? `*Reagendamento de Exame Médico (ASO ${tipo})*`
    : `*Lembrete de Exame Médico (ASO ${tipo})*`;

  const intro = exame?.status === 'faltou'
    ? `Olá, ${nome}. Identificamos sua ausência no exame médico. Por favor, nos confirme a melhor data/horário para reagendarmos:`
    : `Olá, ${nome}! Seguem as informações do seu exame ocupacional (${tipo}):`;

  return [
    cabecalho,
    intro,
    '',
    ...(clinica ? [`• Clínica: ${clinica}`] : []),
    ...(endereco ? [`• Endereço: ${endereco}`] : []),
    ...(dataAg ? [`• Data: ${dataAg}${horario ? ` às ${horario}` : ''}`] : []),
    '',
    'Lembre-se de levar *documento oficial com foto*. Após realizar o exame, por favor nos confirme por aqui ou envie o comprovante.',
  ].join('\n');
}

export function gerarEmailCobrancaExame(exame) {
  const nome = exame?.colaborador_nome || 'Colaborador(a)';
  const tipo = exame?.tipo_exame || 'Demissional';
  const empresa = String(exame?.empresa_nome || '').trim();
  const cpfFmt = formatarCpfExibicao(exame?.cpf);
  const dataAg = exame?.data_agendamento ? formatarDataBr(exame.data_agendamento) : '';
  const horario = String(exame?.horario || '').trim();
  const clinica = String(exame?.clinica_nome || '').trim();
  const endereco = String(exame?.clinica_endereco || '').trim();
  const statusObj = STATUS_EXAME.find((s) => s.id === exame?.status);
  const statusLabel = statusObj?.label || exame?.status || 'Solicitar';

  const assunto = `ASO ${tipo} (${statusLabel}) — ${nome}${empresa ? ` | ${empresa}` : ''} | Tarhget Fortaleza`;

  const fechamento =
    exame?.status === 'realizado'
      ? 'O exame consta como realizado. Solicitamos o envio do ASO assinado caso ainda não tenha sido anexado.'
      : exame?.status === 'dispensado'
        ? 'O exame consta como dispensado pela NR-7. Favor registrar a dispensa no processo caso aplicável.'
        : exame?.status === 'faltou'
          ? 'O colaborador não compareceu ao exame agendado. Solicitamos novo encaminhamento/reagendamento com prioridade.'
          : 'Agradecemos o retorno com a confirmação do agendamento ou envio do ASO realizado para seguirmos com o processo sem atrasos.';

  const corpo = [
    'Prezados(as),',
    '',
    `Segue atualização / solicitação referente ao exame médico ocupacional (ASO ${tipo}):`,
    '',
    SEPARADOR_COMUNICACAO,
    'DADOS DO EXAME',
    `• Colaborador: ${nome}`,
    ...(empresa ? [`• Cliente: ${empresa}`] : []),
    ...(cpfFmt ? [`• CPF: ${cpfFmt}`] : []),
    `• Tipo de exame: ${tipo}`,
    `• Situação: ${statusLabel}`,
    ...(clinica ? [`• Clínica: ${clinica}`] : []),
    ...(endereco ? [`• Endereço: ${endereco}`] : []),
    ...(dataAg ? [`• Agendamento: ${dataAg}${horario ? ` às ${horario}` : ''}`] : []),
    ...(exame?.resultado ? [`• Resultado: ${exame.resultado}`] : []),
    SEPARADOR_COMUNICACAO,
    ...(exame?.observacoes ? ['', '📝 OBSERVAÇÕES', exame.observacoes] : []),
    '',
    fechamento,
    '',
    ...ASSINATURA_TARHGET,
  ].join('\n');

  return { assunto, corpo };
}

export async function listarExamesBanco() {
  const { data, error } = await supabase
    .from('exames_medicos')
    .select('*')
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function salvarExameBanco(exame) {
  const statusValido = STATUS_EXAME.some((s) => s.id === exame?.status) ? exame.status : 'solicitar';
  const tipoValido = TIPOS_EXAME.includes(exame?.tipo_exame) ? exame.tipo_exame : 'Demissional';
  const payload = {
    ...(exame?.id ? { id: exame.id } : {}),
    contratacao_id: exame?.contratacao_id || null,
    funcionario_id: exame?.funcionario_id || null,
    empresa_id: exame?.empresa_id || null,
    colaborador_nome: String(exame?.colaborador_nome || '').trim(),
    cpf: String(exame?.cpf || '').trim() || null,
    telefone: String(exame?.telefone || '').trim() || null,
    empresa_nome: String(exame?.empresa_nome || '').trim() || null,
    tipo_exame: tipoValido,
    status: statusValido,
    clinica_nome: String(exame?.clinica_nome || '').trim() || null,
    clinica_endereco: String(exame?.clinica_endereco || '').trim() || null,
    data_agendamento: exame?.data_agendamento || null,
    horario: String(exame?.horario || '').trim() || null,
    data_realizacao: exame?.data_realizacao || null,
    resultado: String(exame?.resultado || '').trim() || null,
    email_origem: String(exame?.email_origem || '').trim() || null,
    email_message_id: String(exame?.email_message_id || '').trim() || null,
    observacoes: String(exame?.observacoes || '').trim() || null,
    atualizado_em: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('exames_medicos')
    .upsert(payload)
    .select()
    .single();
  if (error) throw error;

  let contratacaoAtualizada = null;
  if (data?.status === 'realizado' && data?.contratacao_id) {
    const { data: cont } = await supabase
      .from('contratacoes_homologacao')
      .select('*')
      .eq('id', data.contratacao_id)
      .maybeSingle();
    if (cont) {
      const isHom = ehHomologacao(cont.tipo_contratacao);
      const docId =
        data.tipo_exame === 'Demissional' && isHom
          ? 'aso_dm'
          : data.tipo_exame === 'Admissional' && !isHom
            ? 'aso'
            : '';
      const docsAtuais = Array.isArray(cont.documentos_entregues) ? cont.documentos_entregues : [];
      if (docId && !docsAtuais.includes(docId)) {
        const novosDocs = [...docsAtuais, docId];
        const { data: contUpd } = await supabase
          .from('contratacoes_homologacao')
          .update({ documentos_entregues: novosDocs, atualizado_em: new Date().toISOString() })
          .eq('id', cont.id)
          .select()
          .single();
        if (contUpd) contratacaoAtualizada = contUpd;
      }
    }
  }

  return { exame: data, contratacaoAtualizada };
}

export async function excluirExameBanco(id) {
  const { error } = await supabase.from('exames_medicos').delete().eq('id', id);
  if (error) throw error;
}

export const CATEGORIAS_ASSUNTO = [
  { id: 'pd', label: 'PD', badgeClass: 'bg-violet-50 text-violet-700 ring-violet-200' },
  { id: 'desligamento', label: 'Desligamentos', badgeClass: 'bg-rose-50 text-rose-700 ring-rose-200' },
  { id: 'exame_aso', label: 'Exames (ASO)', badgeClass: 'bg-sky-50 text-sky-700 ring-sky-200' },
  { id: 'admissao', label: 'Admissões', badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  { id: 'ativos', label: 'Ativos', badgeClass: 'bg-amber-50 text-amber-800 ring-amber-200' },
  { id: 'ressalva', label: 'Ressalvas', badgeClass: 'bg-orange-50 text-orange-800 ring-orange-200' },
  { id: 'despesa', label: 'Despesas', badgeClass: 'bg-teal-50 text-teal-800 ring-teal-200' },
  { id: 'triagem', label: 'Triagem', badgeClass: 'bg-slate-100 text-slate-600 ring-slate-200' },
];

export async function listarEmailsMonitoradosBanco() {
  const { data, error } = await supabase
    .from('emails_monitorados')
    .select('*')
    .order('ultima_data', { ascending: false, nullsFirst: false })
    .order('analisado_em', { ascending: false })
    .limit(200);
  if (error) throw error;
  return data || [];
}

export async function alternarMonitoramentoEmailBanco(id, monitorando) {
  const { data, error } = await supabase
    .from('emails_monitorados')
    .update({ monitorando: Boolean(monitorando), atualizado_em: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function excluirEmailMonitoradoBanco(id) {
  const { error } = await supabase.from('emails_monitorados').delete().eq('id', id);
  if (error) throw error;
}

export async function desligarMonitoramentoDaContratacao(item) {
  if (item?.id) {
    await supabase
      .from('contratacoes_homologacao')
      .update({ monitorando: false, atualizado_em: new Date().toISOString() })
      .eq('id', item.id);
  }
  if (item?.email_message_id) {
    await supabase
      .from('emails_monitorados')
      .update({ monitorando: false, atualizado_em: new Date().toISOString() })
      .eq('email_message_id', item.email_message_id);
  }
}

/**
 * Agrega KPIs, distribuição por modalidade/cliente e gargalos por setor
 * para geração de Resumo & Infográfico Executivo para Diretoria.
 */
export function montarDadosInfograficoDiretoria(
  itens = [],
  exames = [],
  { titulo = 'Resumo Executivo — Homologações & Pessoas', subtitulo = '', referencia = new Date() } = {},
) {
  const lista = (Array.isArray(itens) ? itens : []).filter((i) => i?.status !== 'cancelado');
  const totalPessoas = lista.length;
  const feitas = lista.filter((i) => i?.status === 'homologado').length;
  const remotas = lista.filter((i) => i?.status === 'remoto').length;
  const concluidas = feitas + remotas;
  const pendentes = totalPessoas - concluidas;
  const ressalvas = lista.filter((i) => Boolean(String(i?.ressalva_pos_homologacao || '').trim())).length;

  let cltCriticos = 0;
  let somaPct = 0;

  const modCounts = new Map([
    ['PD', 0],
    ['DSJC', 0],
    ['APT', 0],
    ['TC', 0],
    ['Admissão', 0],
  ]);
  const cliCounts = new Map();
  const setorPend = new Map([
    ['DP Ponto', 0],
    ['Financeiro BKO', 0],
    ['Homologação Trade', 0],
    ['RH / ASO', 0],
  ]);

  const pessoas = lista.map((item) => {
    const conf = confrontarDocumentosLegais(item?.documentos_entregues, item?.tipo_contratacao, item);
    const prazoClt = calcularPrazoClt10Dias(item, referencia);
    const encerrado = item?.status === 'homologado' || item?.status === 'remoto';
    if (!encerrado && prazoClt && (prazoClt.vencido || prazoClt.urgente)) {
      cltCriticos += 1;
    }
    somaPct += conf.percentualConformidade;

    const tipoStr = String(item?.tipo_contratacao || '');
    let mod = 'Admissão';
    if (tipoStr === 'Homologação (PD)') mod = 'PD';
    else if (tipoStr === 'Homologação (DSJC)') mod = 'DSJC';
    else if (tipoStr === 'Homologação (APT)') mod = 'APT';
    else if (tipoStr === 'Homologação (TC)') mod = 'TC';
    else if (ehHomologacao(tipoStr)) mod = 'TC';
    modCounts.set(mod, (modCounts.get(mod) || 0) + 1);

    const cli = String(item?.empresa_nome || 'Não informado').trim() || 'Não informado';
    const cur = cliCounts.get(cli) || { label: cli, total: 0, pendentes: 0 };
    cur.total += 1;
    if (!encerrado) cur.pendentes += 1;
    cliCounts.set(cli, cur);

    if (!encerrado && ehHomologacao(tipoStr)) {
      const idsFalt = new Set(conf.faltantes.map((d) => d.id));
      if (idsFalt.has('folha_ponto')) setorPend.set('DP Ponto', (setorPend.get('DP Ponto') || 0) + 1);
      if (idsFalt.has('espelho_saldo')) setorPend.set('Financeiro BKO', (setorPend.get('Financeiro BKO') || 0) + 1);
      if (idsFalt.has('trct') || idsFalt.has('sd')) {
        setorPend.set('Homologação Trade', (setorPend.get('Homologação Trade') || 0) + 1);
      }
      if (
        idsFalt.has('termo_desligamento') ||
        idsFalt.has('agendamento_homologacao') ||
        idsFalt.has('termo_convenio') ||
        idsFalt.has('aso_dm') ||
        idsFalt.has('devolucao_ativos') ||
        idsFalt.has('entrevista_desligamento')
      ) {
        setorPend.set('RH / ASO', (setorPend.get('RH / ASO') || 0) + 1);
      }
    }

    return {
      id: item?.id,
      nome: item?.candidato_nome || '—',
      empresa: cli,
      modalidade: mod,
      status: item?.status || 'pendente',
      dataHomologacao: item?.data_homologacao ? formatarDataBr(item.data_homologacao) : 'A agendar',
      prazoClt: prazoClt?.dataLimiteClt ? formatarDataBr(prazoClt.dataLimiteClt) : '—',
      cltVencido: Boolean(prazoClt?.vencido),
      cltUrgente: Boolean(prazoClt?.urgente),
      pctDocs: conf.percentualConformidade,
      docsResumo: `${conf.totalAtendidos}/${conf.totalObrigatorios}`,
      faltantes: conf.faltantes.length,
      ressalva: String(item?.ressalva_pos_homologacao || '').trim(),
    };
  });

  const examesAbertos = (Array.isArray(exames) ? exames : []).filter((e) =>
    ['solicitar', 'encaminhado', 'agendado', 'faltou'].includes(e?.status),
  ).length;

  const coresModalidade = {
    PD: '#6d28d9',
    DSJC: '#be123c',
    APT: '#0f766e',
    TC: '#0369a1',
    Admissão: '#15803d',
  };

  const porModalidade = [...modCounts.entries()]
    .filter(([, count]) => count > 0)
    .map(([label, count]) => ({
      label,
      count,
      cor: coresModalidade[label] || '#475569',
      pct: totalPessoas > 0 ? Math.round((count / totalPessoas) * 100) : 0,
    }));

  const porCliente = [...cliCounts.values()]
    .sort((a, b) => b.total - a.total)
    .slice(0, 6)
    .map((c) => ({
      ...c,
      concluidas: c.total - c.pendentes,
      pct: totalPessoas > 0 ? Math.round((c.total / totalPessoas) * 100) : 0,
    }));

  const maxSetor = Math.max(1, ...setorPend.values());
  const gargalosPorSetor = [...setorPend.entries()].map(([label, count]) => ({
    label,
    count,
    pct: Math.round((count / maxSetor) * 100),
  }));

  const taxaConclusaoPct = totalPessoas > 0 ? Math.round((concluidas / totalPessoas) * 100) : 100;
  const conformidadeMediaPct = totalPessoas > 0 ? Math.round(somaPct / totalPessoas) : 100;

  const destaques = [];
  destaques.push(
    totalPessoas === 0
      ? 'Nenhum registro ativo neste recorte para análise executiva.'
      : `Taxa de conclusão em ${taxaConclusaoPct}% (${feitas} presencial, ${remotas} remota) com ${conformidadeMediaPct}% de conformidade documental média.`,
  );

  const maiorGargalo = [...gargalosPorSetor].sort((a, b) => b.count - a.count)[0];
  if (maiorGargalo && maiorGargalo.count > 0) {
    destaques.push(
      `Principal gargalo operacional: ${maiorGargalo.label} concentra ${maiorGargalo.count} pendência(s) aguardando retorno.`,
    );
  } else if (totalPessoas > 0) {
    destaques.push('Nenhum gargalo de setor em aberto — fluxo documental 100% desimpedido.');
  }

  if (cltCriticos > 0) {
    destaques.push(
      `Atenção prioritária: ${cltCriticos} colaborador(es) com prazo legal CLT (10 dias) vencido ou em vencimento imediato.`,
    );
  } else if (examesAbertos > 0) {
    destaques.push(
      `${examesAbertos} exame(s) médico(s) (ASO) em andamento aguardando agendamento ou emissão de resultado.`,
    );
  } else if (porCliente[0]) {
    destaques.push(
      `Maior volume concentrado em ${porCliente[0].label} (${porCliente[0].total} registro(s), ${porCliente[0].pct}% do total).`,
    );
  }

  const dia = String(referencia.getDate()).padStart(2, '0');
  const mes = String(referencia.getMonth() + 1).padStart(2, '0');
  const ano = referencia.getFullYear();

  return {
    titulo,
    subtitulo: subtitulo || `Posição consolidada em ${dia}/${mes}/${ano}`,
    dataGeracao: `${dia}/${mes}/${ano}`,
    kpis: {
      totalPessoas,
      feitas,
      remotas,
      concluidas,
      pendentes,
      taxaConclusaoPct,
      cltCriticos,
      conformidadeMediaPct,
      examesAbertos,
      ressalvas,
    },
    destaques,
    porModalidade,
    porCliente,
    gargalosPorSetor,
    pessoas,
  };
}

export function gerarTextoResumoDiretoria(dados) {
  const k = dados?.kpis || {
    totalPessoas: 0,
    concluidas: 0,
    pendentes: 0,
    cltCriticos: 0,
    conformidadeMediaPct: 100,
    examesAbertos: 0,
    ressalvas: 0,
  };
  const assunto = `${dados?.titulo || 'Resumo Executivo'} — ${dados?.dataGeracao || ''} | Tarhget Fortaleza`;

  const linhasMod = (dados?.porModalidade || []).map((m) => `• ${m.label}: ${m.count} (${m.pct}%)`);
  const linhasCli = (dados?.porCliente || []).map(
    (c) => `• ${c.label}: ${c.total} pessoa(s) (${c.pendentes} pendente(s))`,
  );
  const linhasGarg = (dados?.gargalosPorSetor || [])
    .filter((g) => g.count > 0)
    .map((g) => `• ${g.label}: ${g.count} pendência(s)`);
  const linhasPessoas = (dados?.pessoas || []).slice(0, 25).map((p) => {
    const st = p.status === 'homologado' ? 'Concluída' : p.status === 'remoto' ? 'Remota' : 'Pendente';
    const alertaClt = p.cltVencido ? ' [CLT VENCIDO]' : p.cltUrgente ? ' [CLT URGENTE]' : '';
    return `• ${p.nome} (${p.empresa} · ${p.modalidade}) — ${st} · ${p.docsResumo} docs · Homol.: ${p.dataHomologacao}${alertaClt}`;
  });

  const corpoEmail = [
    'Prezados(as) da Diretoria,',
    '',
    `Segue o resumo executivo atualizado — ${dados?.subtitulo || dados?.dataGeracao || ''}:`,
    '',
    SEPARADOR_COMUNICACAO,
    'INDICADORES PRINCIPAIS',
    `• Total de pessoas: ${k.totalPessoas}`,
    `• Concluídas / Remotas: ${k.concluidas}`,
    `• Pendentes em andamento: ${k.pendentes}`,
    `• Prazo CLT 10d crítico/vencido: ${k.cltCriticos}`,
    `• Conformidade documental média: ${k.conformidadeMediaPct}%`,
    ...(k.examesAbertos > 0 ? [`• Exames ASO em aberto: ${k.examesAbertos}`] : []),
    ...(k.ressalvas > 0 ? [`• Ressalvas pós-homologação: ${k.ressalvas}`] : []),
    SEPARADOR_COMUNICACAO,
    ...(linhasMod.length > 0 ? ['', 'DISTRIBUIÇÃO POR MODALIDADE', ...linhasMod] : []),
    ...(linhasCli.length > 0 ? ['', 'VOLUME POR CLIENTE / PROJETO', ...linhasCli] : []),
    ...(linhasGarg.length > 0 ? ['', 'GARGALOS POR SETOR', ...linhasGarg] : []),
    ...(linhasPessoas.length > 0 ? ['', 'DETALHAMENTO DA EQUIPE', ...linhasPessoas] : []),
    '',
    'Segue em anexo o infográfico executivo completo em PDF.',
    '',
    ...ASSINATURA_TARHGET,
  ].join('\n');

  const resumoWhatsApp = [
    `*${dados?.titulo || 'Resumo Executivo'}* (${dados?.dataGeracao || ''})`,
    `• Total: *${k.totalPessoas}* | Concluídas: *${k.concluidas}* | Pendentes: *${k.pendentes}*`,
    `• CLT 10d crítico: *${k.cltCriticos}* | Conformidade: *${k.conformidadeMediaPct}%*`,
    ...(k.examesAbertos > 0 ? [`• ASOs em aberto: *${k.examesAbertos}*`] : []),
    ...(linhasMod.length > 0 ? ['', '*Modalidades:*', ...linhasMod] : []),
    ...(linhasGarg.length > 0 ? ['', '*Gargalos:*', ...linhasGarg] : []),
  ].join('\n');

  return { assunto, corpoEmail, resumoWhatsApp };
}

export function montarLinkWhatsApp(telefone, texto) {
  let num = soDigitos(telefone);
  if (num.length < 10) return null;
  if (num.length === 10 || num.length === 11) {
    num = `55${num}`;
  }
  return `https://wa.me/${num}?text=${encodeURIComponent(String(texto || ''))}`;
}

export function extrairMesCompetencia(item) {
  const ref = item?.data_homologacao || item?.data_desligamento || item?.criado_em || '';
  const m = /^(\d{4}-\d{2})/.exec(String(ref));
  return m ? m[1] : '';
}

export function filtrarPorPeriodoCompetencia(lista, periodo = 'todos', referencia = new Date()) {
  if (!periodo || periodo === 'todos') return [...(lista || [])];
  if (periodo === 'mes_atual') {
    const mesAtual = `${referencia.getFullYear()}-${String(referencia.getMonth() + 1).padStart(2, '0')}`;
    return (lista || []).filter((item) => extrairMesCompetencia(item) === mesAtual);
  }
  if (periodo === '30d') {
    const limite = referencia.getTime() - 30 * 86400_000;
    return (lista || []).filter((item) => {
      const ref = item?.data_homologacao || item?.data_desligamento || item?.criado_em || '';
      if (!ref) return false;
      const ms = Date.parse(String(ref).length === 10 ? `${ref}T12:00:00` : String(ref));
      if (Number.isNaN(ms)) return false;
      return ms >= limite;
    });
  }
  return (lista || []).filter((item) => extrairMesCompetencia(item) === periodo);
}

export function encontrarExameVinculado(item, exames = []) {
  if (!item || !Array.isArray(exames) || exames.length === 0) return null;
  if (item.id) {
    const porId = exames.find((ex) => ex.contratacao_id && ex.contratacao_id === item.id);
    if (porId) return porId;
  }
  const cpfItem = soDigitos(item.cpf);
  if (cpfItem.length === 11) {
    const porCpf = exames.find((ex) => soDigitos(ex.cpf) === cpfItem);
    if (porCpf) return porCpf;
  }
  const nomeItem = normalizarTexto(item.candidato_nome);
  if (nomeItem.length >= 6) {
    const porNome = exames.find((ex) => normalizarTexto(ex.colaborador_nome) === nomeItem);
    if (porNome) return porNome;
  }
  return null;
}

export function obterTelefoneColaborador(item, funcionarios = []) {
  const direto = String(item?.telefone || '').trim();
  if (soDigitos(direto).length >= 10) return direto;
  const { funcionario } = cruzarComCadastro(item, funcionarios);
  if (!funcionario) return '';
  const extras = funcionario.dados_extras || {};
  const candidato =
    funcionario.telefone ||
    extras.Telefone ||
    extras.Celular ||
    extras.WhatsApp ||
    extras.Whatsapp ||
    extras.telefone ||
    extras.celular ||
    '';
  return String(candidato || '').trim();
}
