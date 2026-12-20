import { supabase } from './supabase';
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

/**
 * Cruza candidato/colaborador com a tabela funcionarios e aproveita dados já cadastrados
 * apenas para fluxos de admissão.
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

  if (ehHomologacao(candidato?.tipo_contratacao)) {
    return { funcionario: func, docsDoCadastro: [] };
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

export function gerarMensagemCobrancaDocs(item) {
  const faltantes = confrontarDocumentosLegais(
    item?.documentos_entregues,
    item?.tipo_contratacao,
    item,
  ).faltantes;
  const nome = item?.candidato_nome || 'Candidato';
  const empresa = item?.empresa_nome ? ` (${item.empresa_nome})` : '';

  if (ehHomologacao(item?.tipo_contratacao)) {
    const set = new Set(Array.isArray(item?.documentos_entregues) ? item.documentos_entregues : []);
    const recebidos = documentosObrigatorios(item?.tipo_contratacao).filter((d) => set.has(d.id));
    const dataHomol = item?.data_homologacao ? ` | Homologação: ${formatarDataBr(item.data_homologacao)}` : '';
    const blocoRecebidos = recebidos.length
      ? recebidos.map((d) => `- ${d.label}`).join('\n')
      : '- Nenhum documento registrado ainda';
    const blocoFaltantes = faltantes.length
      ? faltantes.map((d) => `- ${d.label}`).join('\n')
      : '- 0 (Documentação completa)';
    return [
      `Resumo de Homologação — ${nome}${empresa}${dataHomol}`,
      `Modalidade: ${item?.tipo_contratacao}`,
      '',
      '✔️ Documentos já recebidos / conferidos:',
      blocoRecebidos,
      '',
      '❌ Documentos Pendentes de Entrega / Assinatura na Homologação:',
      blocoFaltantes,
      ...(item?.observacoes ? ['', `Obs.: ${item.observacoes}`] : []),
    ].join('\n');
  }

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
 * Para processos de Homologação/Desligamento, usa o padrão exato da Tarhget Fortaleza.
 */
export function gerarEmailCobrancaDocs(item) {
  const conf = confrontarDocumentosLegais(item?.documentos_entregues, item?.tipo_contratacao, item);
  const recebidos = conf.itens.filter((d) => d.recebido);
  const faltantes = conf.faltantes;
  const nome = item?.candidato_nome || 'Candidato';
  const empresa = item?.empresa_nome ? ` - ${item.empresa_nome}` : '';
  const dataHomol = item?.data_homologacao ? formatarDataBr(item.data_homologacao) : '';
  const dataLimite = item?.data_limite_docs ? formatarDataBr(item.data_limite_docs) : '';

  if (ehHomologacao(item?.tipo_contratacao)) {
    const assunto = `${item.tipo_contratacao} — ${nome}${empresa}${dataHomol ? ` (${dataHomol})` : ''} | Tarhget Fortaleza`;
    const cabecalho = [
      `Cliente: ${item?.empresa_nome || 'Não informado'}`,
      `Colaborador: ${nome}`,
      `CPF: ${item?.cpf || 'Não informado'}`,
      `Modalidade: ${item?.tipo_contratacao}`,
      `Data da Homologação: ${dataHomol || 'A agendar'}`,
      ...(dataLimite ? [`Prazo limite para envio dos documentos: ${dataLimite}`] : []),
    ].join('\n');

    const listaRecebidos = recebidos.length
      ? recebidos.map((d) => `• ${d.label}`).join('\n')
      : '• Nenhum documento recebido/conferido até o momento.';

    const listaPendentes = faltantes.length
      ? faltantes.map((d) => `• ${d.label}`).join('\n')
      : '• 0 (Documentação completa)';

    const corpo = [
      'Prezados(as),',
      '',
      'Segue abaixo o status atualizado da conferência de documentos para homologação:',
      '',
      cabecalho,
      '',
      '✔️ Documentos já recebidos / conferidos:',
      listaRecebidos,
      '',
      '❌ Documentos Pendentes de Entrega / Assinatura na Homologação:',
      listaPendentes,
      ...(item?.observacoes ? ['', `Observações: ${item.observacoes}`] : []),
      '',
      'Reforçamos o cumprimento do prazo legal de 10 dias corridos do término do contrato (Art. 477, § 6º da CLT). Agradecemos o retorno com urgência para concluirmos a homologação sem pendências.',
      '',
      'Atenciosamente,',
      'Tarhget Log Consultoria e Serviços LTDA — Fortaleza/CE',
    ].join('\n');

    return { assunto, corpo, faltantes, recebidos };
  }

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
export function gerarCobrancasPorSetor(lista = [], { incluirRemotos = false } = {}) {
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
          cpf: item.cpf || '—',
          empresa: item.empresa_nome || '—',
          matricula: item.matricula || '—',
          dataHomologacao: item.data_homologacao ? formatarDataBr(item.data_homologacao) : 'A agendar',
          docs: pendDoSetor.map((d) => d.label),
          status: item.status,
        });
      }
    }

    if (linhas.length === 0) continue;

    const assunto = `Cobrança de Pendências — ${setor.nome} (${linhas.length} colaborador(es)) | Tarhget Fortaleza`;
    const corpo = [
      `Prezados(as) do time ${setor.nome},`,
      '',
      'Para concluirmos as homologações abaixo dentro do prazo legal (Art. 477, § 6º da CLT), solicitamos o envio com urgência das seguintes pendências:',
      '',
      ...linhas.map(
        (l, idx) =>
          `${idx + 1}. ${l.nome} | ${l.empresa} | Mat.: ${l.matricula} | CPF: ${l.cpf} | Homologação: ${l.dataHomologacao}\n   Pendência(s): ${l.docs.join(', ')}`,
      ),
      '',
      'Agradecemos o retorno prioritário.',
      '',
      'Atenciosamente,',
      'Tarhget Log Consultoria e Serviços LTDA — Fortaleza/CE',
    ].join('\n');

    saida.push({
      id: setor.id,
      nome: setor.nome,
      email: setor.email,
      totalItens: linhas.length,
      itens: linhas,
      assunto,
      corpo,
    });
  }
  return saida;
}

/**
 * Gera e-mail de entrega de kit / fechamento de homologação no padrão oficial da Tarhget Fortaleza.
 */
export function gerarEmailEntregaTarhget(item) {
  const conf = confrontarDocumentosLegais(item?.documentos_entregues, item?.tipo_contratacao, item);
  const recebidos = conf.itens.filter((d) => d.recebido);
  const dispensados = conf.itens.filter((d) => d.dispensado);
  const faltantes = conf.faltantes;

  const cliente = item?.empresa_nome || '—';
  const matricula = item?.matricula || '—';
  const nome = item?.candidato_nome || '—';
  const cpf = item?.cpf || '—';
  const cidade = item?.cidade || '—';
  const dtAdm = item?.data_admissao ? formatarDataBr(item.data_admissao) : '—';
  const dtDmDate = extrairDataDesligamentoDate(item);
  const dtDm = dtDmDate ? formatarDataBr(dateParaIso(dtDmDate)) : '—';
  const dtHom = item?.data_homologacao ? formatarDataBr(item.data_homologacao) : '—';
  const local =
    item?.local_homologacao ||
    (item?.status === 'remoto' ? 'TEAMS' : 'TARHGET');

  const assunto = `${item?.tipo_contratacao || 'Homologação'} — ${nome} | ${cliente} | Tarhget Fortaleza`;

  const cabecalhoTabela = [
    'CLIENTE | MATRÍCULA | COLABORADOR | CPF | CIDADE | DT ADM | DT DM | DT HOM | LOCAL',
    `${cliente} | ${matricula} | ${nome} | ${cpf} | ${cidade} | ${dtAdm} | ${dtDm} | ${dtHom} | ${local}`,
  ].join('\n');

  const listaAnexo = recebidos.length
    ? recebidos.map((d) => {
        if (d.id === 'devolucao_ativos' && item?.ativos_info) {
          return `• ${d.label}: ${item.ativos_info}`;
        }
        if (d.id === 'entrevista_desligamento') {
          return `• Entrevista de desligamento: https://forms.office.com/r/wLHYQHEKjn (Realizado)`;
        }
        return `• ${d.label}`;
      })
    : ['• Nenhum documento registrado até o momento.'];

  if (dispensados.length > 0) {
    for (const d of dispensados) {
      listaAnexo.push(`• ${d.label}: Dispensado pela NR-7 (${conf.diasVinculo} dias de vínculo)`);
    }
  }

  const listaPendentes = faltantes.length
    ? faltantes.map((d) => `• ${d.label}`)
    : ['• 0'];

  const corpo = [
    'Prezados(as),',
    '',
    'Seguem os dados e o status atualizado da documentação de homologação:',
    '',
    cabecalhoTabela,
    '',
    '✔️ Documentos anexo:',
    ...listaAnexo,
    '',
    '❌ Documentos Pendentes de Assinatura e Ativos para Devolução na Homologação:',
    ...listaPendentes,
    ...(item?.ativos_info && !recebidos.some((d) => d.id === 'devolucao_ativos')
      ? ['', `Ativos / Devolução pendente: ${item.ativos_info}`]
      : []),
    ...(item?.ressalva_pos_homologacao
      ? ['', `⚠️ Ressalvas / Pontos de Atenção:\n• ${item.ressalva_pos_homologacao}`]
      : []),
    '',
    'Atenciosamente,',
    'Tarhget Log Consultoria e Serviços LTDA',
    'Fortaleza/CE',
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
