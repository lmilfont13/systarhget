// Consulta e-mails via IMAP (Hostinger / Outlook Windows) varrendo INBOX e Sent,
// agrupa threads por assunto normalizado e extrai candidatos/colaboradores, datas de
// homologação, status e documentos entregues usando IA (Anthropic).
import { clienteServico, CORS, papelDe, resposta, usuarioDaRequisicao } from './comum.ts';
import { buscarEmailsImap, type AnexoBinario, type MensagemImap } from './imap.ts';
import { consolidarDespesas, extrairDespesasComIA, type DespesaExtraida } from './despesas_ia.ts';
import { chamarIaComFallback, obterConfigIa } from './ia_client.ts';

const CONCORRENCIA_IA = 5;
const REGEX_ASSUNTO_COMPLEXO = /(blitz|equipe|lote|kit\s+rescis|kits\s+rescis)/i;
const REGEX_RETRY_SONNET = /(blitz|equipe|deslig|rescis|admiss|exame|aso)/i;

async function mapearComConcorrencia<T, R>(
  itens: T[],
  limite: number,
  fn: (item: T, idx: number) => Promise<R>,
): Promise<R[]> {
  if (itens.length === 0) return [];
  const resultados = new Array<R>(itens.length);
  let proximo = 0;
  const workers = Array.from({ length: Math.min(limite, itens.length) }, async () => {
    while (proximo < itens.length) {
      const idx = proximo;
      proximo += 1;
      resultados[idx] = await fn(itens[idx], idx);
    }
  });
  await Promise.all(workers);
  return resultados;
}

type CategoriaAssunto = 'pd' | 'desligamento' | 'exame_aso' | 'admissao' | 'ativos' | 'ressalva' | 'despesa' | 'triagem';

function classificarCategoriaAssunto(
  assunto: string,
  candidatos: CandidatoExtraido[] = [],
  exames: ExameExtraido[] = [],
): CategoriaAssunto {
  const s = normalizarTexto(assunto);
  if (
    candidatos.some((c) => c.tipo_contratacao === 'Homologação (PD)') ||
    /\bpd\b|pedido\s+de\s+demiss/.test(s)
  ) {
    return 'pd';
  }
  if (
    candidatos.some((c) => ehHomologacaoTipo(c.tipo_contratacao)) ||
    /deslig|rescis|demiss|blitz|equipe|dsjc|djc|apt|\btc\b|trct|homolog/.test(s)
  ) {
    return 'desligamento';
  }
  if (
    exames.length > 0 ||
    /\baso\b|exame|clinica|encaminhamento|periodico|medicina\s+do\s+trabalho|\bsst\b/.test(s)
  ) {
    return 'exame_aso';
  }
  if (
    candidatos.some((c) => !ehHomologacaoTipo(c.tipo_contratacao)) ||
    /admiss|contrata|novos?\s+admitid/.test(s)
  ) {
    return 'admissao';
  }
  if (/ativo|uniforme|devolucao|logistica\s+reversa|celular|imei|cracha/.test(s)) {
    return 'ativos';
  }
  if (
    candidatos.some((c) => Boolean(String(c.ressalva_pos_homologacao || '').trim())) ||
    /ressalva|divergencia|\b158\b|\bmte\b/.test(s)
  ) {
    return 'ressalva';
  }
  return 'triagem';
}

interface EstadoSyncBanco {
  cursorInboxUid: number;
  cursorSentUid: number;
  monitorados: Map<string, { id: string; monitorando: boolean; email_message_id: string | null }>;
  idsSincronizados: Set<string>;
}

async function lerEstadoSync(caixaEmail: string): Promise<EstadoSyncBanco> {
  const monitorados = new Map<string, { id: string; monitorando: boolean; email_message_id: string | null }>();
  let cursorInboxUid = 0;
  let cursorSentUid = 0;
  const idsSincronizados = await buscarIdsThreadsJaSincronizadas();

  try {
    const db = clienteServico();
    const [{ data: cursorRow }, { data: monRows }] = await Promise.all([
      db
        .from('imap_sync_cursor')
        .select('ultimo_uid_inbox, ultimo_uid_sent')
        .eq('caixa_email', caixaEmail.toLowerCase())
        .maybeSingle(),
      db
        .from('emails_monitorados')
        .select('id, thread_chave, monitorando, email_message_id')
        .limit(1000),
    ]);

    if (cursorRow) {
      cursorInboxUid = Number((cursorRow as { ultimo_uid_inbox?: number }).ultimo_uid_inbox) || 0;
      cursorSentUid = Number((cursorRow as { ultimo_uid_sent?: number }).ultimo_uid_sent) || 0;
    }

    for (const r of monRows || []) {
      const row = r as { id: string; thread_chave: string; monitorando: boolean; email_message_id: string | null };
      if (!row.thread_chave) continue;
      monitorados.set(row.thread_chave, {
        id: row.id,
        monitorando: row.monitorando !== false,
        email_message_id: row.email_message_id || null,
      });
      if (row.email_message_id) idsSincronizados.add(row.email_message_id);
    }
  } catch (err) {
    console.warn('consultar-emails-outlook lerEstadoSync erro:', err);
  }

  return { cursorInboxUid, cursorSentUid, monitorados, idsSincronizados };
}

async function atualizarCursorSync(caixaEmail: string, maxUidInbox: number, maxUidSent: number, antInbox: number, antSent: number) {
  const novoInbox = Math.max(antInbox, maxUidInbox || 0);
  const novoSent = Math.max(antSent, maxUidSent || 0);
  if (novoInbox <= 0 && novoSent <= 0) return;
  try {
    await clienteServico()
      .from('imap_sync_cursor')
      .upsert(
        {
          caixa_email: caixaEmail.toLowerCase(),
          ultimo_uid_inbox: novoInbox,
          ultimo_uid_sent: novoSent,
          ultima_sync_em: new Date().toISOString(),
        },
        { onConflict: 'caixa_email' },
      );
  } catch (err) {
    console.warn('consultar-emails-outlook atualizarCursorSync erro:', err);
  }
}

async function salvarEmailMonitorado(
  th: {
    chave: string;
    assunto: string;
    idReferencia: string;
    ultimoRemetente: string;
    ultimaDataStr: string;
    anexosNomes: string[];
    trechoResumo: string;
    totalMensagens: number;
  },
  extraidos: { candidatos: CandidatoExtraido[]; exames: ExameExtraido[] },
  maxUidInbox: number,
  maxUidSent: number,
  existente?: { monitorando: boolean },
) {
  try {
    const categoria = classificarCategoriaAssunto(th.assunto, extraidos.candidatos, extraidos.exames);
    const empresaNome =
      extraidos.candidatos.find((c) => c.empresa_nome)?.empresa_nome ||
      extraidos.exames.find((e) => e.empresa_nome)?.empresa_nome ||
      null;
    const dtParsed = th.ultimaDataStr ? Date.parse(th.ultimaDataStr) : NaN;
    const ultimaDataIso = Number.isNaN(dtParsed) ? null : new Date(dtParsed).toISOString();

    await clienteServico()
      .from('emails_monitorados')
      .upsert(
        {
          thread_chave: th.chave,
          email_message_id: th.idReferencia,
          assunto: th.assunto || 'Sem assunto',
          remetente: th.ultimoRemetente || null,
          ultima_data: ultimaDataIso,
          categoria,
          empresa_nome: empresaNome,
          monitorando: existente ? existente.monitorando : true,
          total_mensagens: th.totalMensagens || 1,
          total_extraidos: extraidos.candidatos.length + extraidos.exames.length,
          anexos: th.anexosNomes || [],
          trecho: th.trechoResumo || null,
          ultimo_uid_inbox: maxUidInbox || 0,
          ultimo_uid_sent: maxUidSent || 0,
          analisado_em: new Date().toISOString(),
          atualizado_em: new Date().toISOString(),
        },
        { onConflict: 'thread_chave' },
      );
  } catch (err) {
    console.warn('consultar-emails-outlook salvarEmailMonitorado erro:', err);
  }
}

async function buscarIdsThreadsJaSincronizadas(): Promise<Set<string>> {
  const ids = new Set<string>();
  try {
    const db = clienteServico();
    const [{ data: conts }, { data: exs }] = await Promise.all([
      db.from('contratacoes_homologacao').select('email_message_id').not('email_message_id', 'is', null),
      db.from('exames_medicos').select('email_message_id').not('email_message_id', 'is', null),
    ]);
    for (const r of conts || []) {
      const id = String((r as { email_message_id?: string }).email_message_id || '').trim();
      if (id) ids.add(id);
    }
    for (const r of exs || []) {
      const id = String((r as { email_message_id?: string }).email_message_id || '').trim();
      if (id) ids.add(id);
    }
  } catch (err) {
    console.warn('consultar-emails-outlook cache incremental indisponível:', err);
  }
  return ids;
}

const TIPOS_HOMOLOGACAO = [
  'Homologação (PD)',
  'Homologação (DSJC)',
  'Homologação (APT)',
  'Homologação (TC)',
];
const TIPOS_ADMISSAO = ['CLT', 'Temporário', 'Intermitente', 'Autônomo'];
const TIPOS_VALIDOS = [...TIPOS_HOMOLOGACAO, ...TIPOS_ADMISSAO];
const STATUS_VALIDOS = ['pendente', 'apto', 'homologado', 'remoto', 'cancelado'];

const TIPOS_EXAME_VALIDOS = [
  'Admissional',
  'Demissional',
  'Periódico',
  'Retorno ao Trabalho',
  'Mudança de Função',
];
const STATUS_EXAME_VALIDOS = [
  'solicitar',
  'encaminhado',
  'agendado',
  'realizado',
  'faltou',
  'dispensado',
  'cancelado',
];

const CODIGOS_DOCS_HOMOLOGACAO = [
  'termo_desligamento',
  'agendamento_homologacao',
  'termo_convenio',
  'aso_dm',
  'devolucao_ativos',
  'entrevista_desligamento',
  'folha_ponto',
  'espelho_saldo',
  'trct',
  'sd',
];

const CODIGOS_DOCS_ADMISSAO = [
  'rg',
  'cpf',
  'titulo_eleitor',
  'comprovante_residencia',
  'pis',
  'ctps',
  'certidao',
  'reservista',
  'aso',
  'contrato_trabalho',
  'foto_3x4',
  'dados_bancarios',
  'escolaridade',
];

const CODIGOS_DOCS = [...CODIGOS_DOCS_HOMOLOGACAO, ...CODIGOS_DOCS_ADMISSAO];

const PROMPT_SISTEMA = `Você é um analista sênior de RH e Homologação da Tarhget Log Consultoria e Serviços LTDA (Fortaleza/CE).
Você recebe uma thread cronológica de e-mails (com mensagens [RECEBIDO] da GPS/POP/Seven/Evertrade/DP/BKO e [ENVIADO PELA TARHGET]), incluindo a lista real de nomes de arquivos anexados em cada e-mail, OU um texto de e-mail colado.

Extraia cada colaborador/candidato citado E qualquer exame médico/ASO (admissional, demissional, periódico, retorno ao trabalho ou mudança de função) citado na thread, respondendo SOMENTE com JSON válido no formato:
{"candidatos":[{"candidato_nome":"","cpf":"","telefone":"","matricula":"","cidade":"","local_homologacao":"","empresa_nome":"","cargo":"PROMOTOR","tipo_contratacao":"Homologação (PD)","data_admissao":"","data_desligamento":"","data_limite_docs":"","data_homologacao":"","documentos_entregues":[],"status":"pendente","ativos_info":"","ressalva_pos_homologacao":"","observacoes":""}],"exames":[{"colaborador_nome":"","cpf":"","telefone":"","empresa_nome":"","tipo_exame":"Demissional","status":"encaminhado","clinica_nome":"","clinica_endereco":"","data_agendamento":"","horario":"","data_realizacao":"","resultado":"","observacoes":""}]}

### 1. CLASSIFICAÇÃO OBRIGATÓRIA DE "tipo_contratacao"
Use EXATAMENTE um dos valores abaixo:
- **Homologação / Desligamento** (quando citar PD, Pedido de Demissão, DSJC, Demissão Sem Justa Causa, API, Aviso Prévio Indenizado, APT, Aviso Prévio Trabalhado, TC, Término de Contrato, DM, Demissão, Desligamento, Rescisão, KIT RESCISÓRIO, TRCT):
  - "Homologação (PD)" — Pedido de Demissão
  - "Homologação (DSJC)" — Demissão Sem Justa Causa / Aviso Prévio Indenizado
  - "Homologação (APT)" — Aviso Prévio Trabalhado / encerramento APT
  - "Homologação (TC)" — Término de Contrato Determinado / Temporário / Ferista
- **Admissão / Contratação** (quando citar NOVOS ADMITIDOS, contratação, candidato aprovado, admissão):
  - "CLT", "Temporário", "Intermitente" ou "Autônomo"

### 2. CÓDIGOS VÁLIDOS DE "documentos_entregues"
Inclua APENAS códigos que estejam COMPROVADOS pelo corpo da thread ou pelos nomes dos anexos.

**Para Homologação / Desligamento** (use apenas estes 10 códigos):
- "termo_desligamento" — Carta de PD, Aviso Prévio Trabalhado/Indenizado, Comunicado de Término de Contrato (TC) ou anexo como "PD_...", "TEMP TERMOS", "TCDETERMINADO".
- "agendamento_homologacao" — Protocolo/Agenda de Homologação (ex: "Agenda de Homologação.docx", "Agendamento Homologação.docx", ou listado em "✔️ Documentos anexo").
- "termo_convenio" — Termo de exclusão Hapvida/SulAmérica assinado/enviado, OU quando o e-mail confirmar explicitamente que o colaborador "não possui convênio" / "não possui convênios".
- "aso_dm" — Exame Demissional (ASO DM) REALIZADO/anexado ou confirmado em "✔️ Documentos anexo". ATENÇÃO: mero *encaminhamento/guia* para clínica NÃO comprova exame realizado (não marque aso_dm se ainda só foi enviado o encaminhamento e não há confirmação de realização!).
- "devolucao_ativos" — Termo de Devolução de Ativos (uniformes, EPIs, bota, crachá, celular/IMEI/chip) anexado ou listado em "✔️ Documentos anexo".
- "entrevista_desligamento" — Entrevista de desligamento realizada/preenchida (link forms.office.com/r/wLHYQHEKjn marcado como "Realizado" ou "preenchido").
- "folha_ponto" — Folha de ponto extraída/enviada pelo DP Ponto (anexo PDF com nome do colaborador e período) ou listada em "✔️ Documentos anexo".
- "espelho_saldo" — Planilha/espelho de saldo enviada pelo Financeiro BKO (anexo .xlsx de saldo) OU confirmação explícita de "não há saldo a ser considerado" / "sem saldo", ou listado em "✔️ Documentos anexo".
- "trct" — TRCT anexado (ex: "*_TRCT.pdf", "Documentos_Rescisorios_*.pdf", "*_trct.pdf") ou listado em "✔️ Documentos anexo".
- "sd" — Guia de Seguro-Desemprego anexada (ex: "*_Seguro_Desemprego.pdf") ou listada em "✔️ Documentos anexo". (NÃO se aplica a PD nem TC.)

**Para Admissão / Contratação** (use apenas estes 13 códigos):
${CODIGOS_DOCS_ADMISSAO.join(', ')}

### 3. REGRAS DE LEITURA DE THREADS E "status"
- Leia a thread em ordem cronológica. O **último e-mail [ENVIADO PELA TARHGET]** que contenha "✔️ Documentos anexo" / "❌ Documentos Pendentes" é a fonte MAIS ATUALIZADA do estado documental (mas mantenha documentos que comprovadamente chegaram em e-mails posteriores da GPS/DP/BKO!).
- Datas sempre em "YYYY-MM-DD" (ou "" se não informada). Nunca confunda data de admissão com data de homologação ("DT HOM", "agendada para DD/MM/AAAA", "homologação será em...").
- Em "status", use EXATAMENTE um de:
  - "cancelado" — se a thread confirmar cancelamento do desligamento/processo.
  - "homologado" — se a thread confirmar que a homologação foi realizada/concluída (ex: "homologação realizada hoje", termos assinados finais inclusive via Gov.br, ou kit final assinado com pendências = 0).
  - "remoto" — se a thread confirmar que a homologação será/é conduzida remotamente (ex: TEAMS, Microsoft Teams, homologação remota, homologação online, homologação digital, reside em outro município, modalidade remota por recesso), exceto se já constar concluída/assinada como "homologado".
  - "apto" — se todos os documentos aplicáveis já constarem como recebidos/conferidos, aguardando apenas data/assinatura final presencial.
  - "pendente" — caso contrário (padrão).
- Em e-mails consolidados ("KIT RESCISÓRIO", "KITS RESCISORIOS", "DOCUMENTOS RESCISÓRIOS"), extraia TODOS os colaboradores da tabela/anexos (mesmo que o nome não esteja no assunto), marcando "trct" e/ou "sd" conforme os anexos correspondentes ao CPF/nome de cada um.
- Em "observacoes", escreva um resumo objetivo em 1–2 frases: cliente/projeto, cidade (se remota via Teams ou presencial na Tarhget), data de desligamento, pendências críticas (ex: falta espelho de saldo, ASO DM só encaminhado, ressalva de KM, falta código de logística reversa).
- Leia também os blocos "[CONTEÚDO DO ANEXO *.docx]:" quando presentes para extrair data/hora/local (Presencial "TARHGET" vs remota "TEAMS"), matrícula e CPF.
- "matricula": número de matrícula do colaborador (ex: "008428") ou "".
- "cidade": cidade/UF do colaborador (ex: "FORTALEZA-CE", "ITAPIPOCA-CE") ou "".
- "local_homologacao": "TARHGET" (presencial), "TEAMS" (remota Microsoft Teams), "ONLINE" ou "".
- "data_desligamento": data do desligamento/PD/TC/término do aviso no formato "YYYY-MM-DD" (ou "").
- "ativos_info": resumo objetivo de uniformes, EPIs, crachá, celular/IMEI/chip ou logística reversa devolvidos ou pendentes (ou "").
- "ressalva_pos_homologacao": se houver ressalva no TRCT, divergência de pagamento rescisório/KM ou nome cortado no Seguro-Desemprego, descreva em 1 frase; senão "".
- Não inclua nomes de remetentes, assinaturas, supervisores ou analistas de RH como candidatos. Se não houver nenhum candidato/colaborador nem exame, devolva {"candidatos":[],"exames":[]}.

### 4. REGRAS PARA "exames" (ASO / Medicina do Trabalho / SST)
- Registre em "exames" sempre que a thread mencionar solicitação, guia/encaminhamento para clínica, agendamento, falta, dispensa ou resultado de ASO (Admissional, Demissional, Periódico, Retorno ao Trabalho ou Mudança de Função).
- "tipo_exame": exatamente um de "Admissional", "Demissional", "Periódico", "Retorno ao Trabalho", "Mudança de Função".
- "status": "solicitar" (pedido ainda sem guia) | "encaminhado" (guia/encaminhamento enviado à clínica ou colaborador) | "agendado" (com data/hora confirmadas) | "faltou" (não compareceu) | "realizado" (ASO concluído/anexado/Apto/Inapto) | "dispensado" (dispensa NR-7) | "cancelado".
- Datas em "YYYY-MM-DD" (ou ""); "horario" no formato "HH:MM" (ou ""); "resultado": "Apto", "Inapto", "Apto com restrições" ou "".
- ATENÇÃO: mero encaminhamento/guia de exame demissional/admissional entra como status "encaminhado" (NÃO marque "realizado" nem inclua "aso_dm"/"aso" em documentos_entregues até haver confirmação de realização ou anexo do ASO!).

### 5. LISTAS EM LOTE, ENCAMINHADOS E ANEXOS (BLITZ / EQUIPE / PLANILHAS / IMAGENS)
- E-mails com assunto de equipe ou lote (ex.: "BLITZ", "EQUIPE", "ENCERRAMENTO", "DESLIGAMENTO", "RESCISÃO", "KITS") e e-mails encaminhados ("ENC:", "FW:") frequentemente trazem tabelas no corpo, blocos "[CONTEÚDO DA PLANILHA ...]", "[CONTEÚDO DO ANEXO ...]", PDFs ou prints/imagens anexadas.
- Extraia **TODOS** os colaboradores encontrados na tabela, planilha, PDF ou imagem — não omita nenhum nome!
- Quando o assunto informar cliente e data (ex.: "M.DIAS DESLIGAMENTO BLITZ 24/12/2026"), aplique essa empresa em "empresa_nome" e essa data em "data_desligamento" para cada colaborador da lista que não trouxer outra data específica.
- Para desligamentos em lote/blitz/temporários sem indicação explícita de justa/sem justa causa, classifique como "Homologação (TC)" (use "Homologação (DSJC)" se indicar demissão sem justa causa / API, ou "Homologação (PD)" se indicar pedido de demissão).`;

interface CandidatoExtraido {
  candidato_nome: string;
  cpf: string;
  telefone: string;
  matricula: string;
  cidade: string;
  local_homologacao: string;
  empresa_nome: string;
  cargo: string;
  tipo_contratacao: string;
  data_admissao: string;
  data_desligamento: string;
  data_limite_docs: string;
  data_homologacao: string;
  documentos_entregues: string[];
  status: string;
  ativos_info: string;
  ressalva_pos_homologacao: string;
  observacoes: string;
  email_message_id?: string;
  email_origem?: string;
}

interface ExameExtraido {
  colaborador_nome: string;
  cpf: string;
  telefone: string;
  empresa_nome: string;
  tipo_exame: string;
  status: string;
  clinica_nome: string;
  clinica_endereco: string;
  data_agendamento: string;
  horario: string;
  data_realizacao: string;
  resultado: string;
  observacoes: string;
  email_message_id?: string;
  email_origem?: string;
}

const RANK_STATUS: Record<string, number> = {
  pendente: 1,
  apto: 2,
  remoto: 3,
  homologado: 4,
  cancelado: 5,
};

const RANK_STATUS_EXAME: Record<string, number> = {
  solicitar: 1,
  encaminhado: 2,
  agendado: 3,
  faltou: 4,
  realizado: 5,
  dispensado: 6,
  cancelado: 7,
};

function limparHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/t[dh]>/gi, ' | ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizarTexto(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function soDigitos(s: string): string {
  return String(s || '').replace(/\D/g, '');
}

function ehHomologacaoTipo(tipo: string): boolean {
  return TIPOS_HOMOLOGACAO.includes(tipo) || /^homologa/i.test(tipo);
}

function normalizarAssuntoThread(assunto: string): string {
  let s = String(assunto || '').trim();
  // Remove prefixos repetidos de resposta/encaminhamento/urgência
  for (let i = 0; i < 6; i += 1) {
    s = s.replace(/^\s*(re|res|enc|fw|fwd|urgente)\s*[:!\-]+\s*/i, '');
  }
  return normalizarTexto(s).replace(/[:\-_]+/g, ' ').replace(/\s+/g, ' ').trim() || 'sem-assunto';
}

function cortarCitacaoEmail(corpo: string, preservarEncaminhado = false): string {
  const texto = String(corpo || '').trim();
  if (preservarEncaminhado) return texto;

  const sepRe = /\r?\n_{5,}\r?\n|\r?\nDe:\s|\r?\nEnviad[ao]\s+em:\s/i;
  const m = sepRe.exec(texto);
  if (!m) return texto;

  const topo = texto.slice(0, m.index).trim();
  if (topo.length < 350) return texto;

  const resto = texto.slice(m.index);
  const idxAnexo = resto.search(/\n?\[CONTEÚDO (?:DO ANEXO|DA PLANILHA)\s/i);
  if (idxAnexo >= 0) {
    return `${topo}\n\n${resto.slice(idxAnexo).trim()}`;
  }
  return topo;
}

function agruparEmThreads(mensagens: MensagemImap[]): {
  chave: string;
  assunto: string;
  idReferencia: string;
  remetenteResumo: string;
  ultimoRemetente: string;
  ultimaDataStr: string;
  anexosNomes: string[];
  trechoResumo: string;
  totalMensagens: number;
  anexosBinarios: AnexoBinario[];
  texto: string;
}[] {
  const mapa = new Map<string, MensagemImap[]>();
  for (const m of mensagens) {
    const chave = normalizarAssuntoThread(m.subject);
    const lista = mapa.get(chave) || [];
    lista.push(m);
    mapa.set(chave, lista);
  }

  const threads: {
    chave: string;
    assunto: string;
    idReferencia: string;
    remetenteResumo: string;
    ultimoRemetente: string;
    ultimaDataStr: string;
    anexosNomes: string[];
    trechoResumo: string;
    totalMensagens: number;
    anexosBinarios: AnexoBinario[];
    texto: string;
    ultimaData: number;
  }[] = [];

  for (const [chave, msgs] of mapa.entries()) {
    const ordenadas = [...msgs].sort((a, b) => {
      const ta = Date.parse(a.date) || 0;
      const tb = Date.parse(b.date) || 0;
      return ta - tb;
    });

    const ultima = ordenadas[ordenadas.length - 1];
    const anexosSet = new Set<string>();
    const anexosBinarios: AnexoBinario[] = [];
    let primeiroTrecho = '';

    for (let i = ordenadas.length - 1; i >= 0; i -= 1) {
      const msg = ordenadas[i];
      for (const nome of msg.attachments) anexosSet.add(nome);
      if (Array.isArray(msg.anexosBinarios)) {
        for (const bin of msg.anexosBinarios) {
          if (anexosBinarios.length >= 2) break;
          anexosBinarios.push(bin);
        }
      }
    }

    const blocos = ordenadas.map((m, idx) => {
      const marcador = m.pasta === 'SENT' ? '[ENVIADO PELA TARHGET]' : '[RECEBIDO]';
      const ehEncaminhado = /^\s*(enc|fw|fwd)\s*[:\-]/i.test(m.subject);
      const preservar = ordenadas.length === 1 || idx === 0 || ehEncaminhado;
      const corpoLimpo = cortarCitacaoEmail(limparHtml(m.body), preservar).slice(0, 6000);
      if (!primeiroTrecho && corpoLimpo) primeiroTrecho = corpoLimpo;
      const anexosStr = m.attachments.length > 0 ? `Anexos: [${m.attachments.join(', ')}]` : 'Anexos: []';
      return [
        `${marcador} Data: ${m.date}`,
        `De: ${m.from}${m.to ? ` | Para: ${m.to}` : ''}`,
        `Assunto: ${m.subject}`,
        anexosStr,
        `Corpo:\n${corpoLimpo}`,
      ].join('\n');
    });

    const textoConsolidado = `THREAD: ${ultima.subject}\n${'='.repeat(50)}\n${blocos.join('\n\n---\n\n')}`;
    threads.push({
      chave,
      assunto: ultima.subject || 'Sem assunto',
      idReferencia: `thread-${chave.slice(0, 48)}-${ultima.id}`,
      remetenteResumo: `${ultima.subject} (${ordenadas.length} msg)`,
      ultimoRemetente: ultima.from || '',
      ultimaDataStr: ultima.date || '',
      anexosNomes: [...anexosSet],
      trechoResumo: primeiroTrecho.slice(0, 700),
      totalMensagens: ordenadas.length,
      anexosBinarios,
      texto: textoConsolidado.slice(0, 20000),
      ultimaData: Date.parse(ultima.date) || 0,
    });
  }

  return threads.sort((a, b) => b.ultimaData - a.ultimaData);
}

function consolidarCandidatos(lista: CandidatoExtraido[]): CandidatoExtraido[] {
  const mapa = new Map<string, CandidatoExtraido>();

  for (const cand of lista) {
    const cat = ehHomologacaoTipo(cand.tipo_contratacao) ? 'hom' : 'adm';
    const cpfDig = soDigitos(cand.cpf);
    const chave = cpfDig.length === 11
      ? `${cat}-cpf-${cpfDig}`
      : `${cat}-nome-${normalizarTexto(cand.candidato_nome)}`;

    const existente = mapa.get(chave);
    if (!existente) {
      mapa.set(chave, {
        ...cand,
        documentos_entregues: [...new Set(cand.documentos_entregues)],
      });
      continue;
    }

    const docsUnidos = [...new Set([...existente.documentos_entregues, ...cand.documentos_entregues])];
    const statusFinal =
      (RANK_STATUS[cand.status] || 1) >= (RANK_STATUS[existente.status] || 1)
        ? cand.status
        : existente.status;

    const obsPartes = [existente.observacoes, cand.observacoes]
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    const obsUnicas = [...new Set(obsPartes)];

    const ressalvaPartes = [existente.ressalva_pos_homologacao, cand.ressalva_pos_homologacao]
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    const ressalvaFinal = [...new Set(ressalvaPartes)].join(' | ').slice(0, 400);

    mapa.set(chave, {
      ...existente,
      candidato_nome:
        cand.candidato_nome.length > existente.candidato_nome.length
          ? cand.candidato_nome
          : existente.candidato_nome,
      cpf: soDigitos(existente.cpf).length === 11 ? existente.cpf : (cand.cpf || existente.cpf),
      telefone: existente.telefone || cand.telefone,
      matricula: existente.matricula || cand.matricula,
      cidade: existente.cidade || cand.cidade,
      local_homologacao: cand.local_homologacao || existente.local_homologacao,
      empresa_nome: existente.empresa_nome || cand.empresa_nome,
      cargo: existente.cargo && existente.cargo !== 'PROMOTOR' ? existente.cargo : (cand.cargo || existente.cargo),
      tipo_contratacao: existente.tipo_contratacao || cand.tipo_contratacao,
      data_admissao: existente.data_admissao || cand.data_admissao,
      data_desligamento: existente.data_desligamento || cand.data_desligamento,
      data_limite_docs: existente.data_limite_docs || cand.data_limite_docs,
      data_homologacao: cand.data_homologacao || existente.data_homologacao,
      documentos_entregues: docsUnidos,
      status: statusFinal,
      ativos_info:
        cand.ativos_info.length > existente.ativos_info.length
          ? cand.ativos_info
          : existente.ativos_info,
      ressalva_pos_homologacao: ressalvaFinal,
      observacoes: obsUnicas.join(' | ').slice(0, 600),
      email_message_id: existente.email_message_id || cand.email_message_id,
      email_origem: existente.email_origem || cand.email_origem,
    });
  }

  return [...mapa.values()];
}

function consolidarExames(lista: ExameExtraido[]): ExameExtraido[] {
  const mapa = new Map<string, ExameExtraido>();

  for (const ex of lista) {
    const cpfDig = soDigitos(ex.cpf);
    const tipoNorm = normalizarTexto(ex.tipo_exame);
    const chave = cpfDig.length === 11
      ? `ex-cpf-${cpfDig}-${tipoNorm}`
      : `ex-nome-${normalizarTexto(ex.colaborador_nome)}-${tipoNorm}`;

    const existente = mapa.get(chave);
    if (!existente) {
      mapa.set(chave, { ...ex });
      continue;
    }

    const statusFinal =
      (RANK_STATUS_EXAME[ex.status] || 1) >= (RANK_STATUS_EXAME[existente.status] || 1)
        ? ex.status
        : existente.status;
    const obsUnicas = [
      ...new Set([existente.observacoes, ex.observacoes].map((s) => String(s || '').trim()).filter(Boolean)),
    ];

    mapa.set(chave, {
      ...existente,
      colaborador_nome:
        ex.colaborador_nome.length > existente.colaborador_nome.length
          ? ex.colaborador_nome
          : existente.colaborador_nome,
      cpf: soDigitos(existente.cpf).length === 11 ? existente.cpf : (ex.cpf || existente.cpf),
      telefone: existente.telefone || ex.telefone,
      empresa_nome: existente.empresa_nome || ex.empresa_nome,
      status: statusFinal,
      clinica_nome: ex.clinica_nome || existente.clinica_nome,
      clinica_endereco: ex.clinica_endereco || existente.clinica_endereco,
      data_agendamento: ex.data_agendamento || existente.data_agendamento,
      horario: ex.horario || existente.horario,
      data_realizacao: ex.data_realizacao || existente.data_realizacao,
      resultado: ex.resultado || existente.resultado,
      observacoes: obsUnicas.join(' | ').slice(0, 500),
      email_message_id: existente.email_message_id || ex.email_message_id,
      email_origem: existente.email_origem || ex.email_origem,
    });
  }

  return [...mapa.values()];
}

async function extrairComIA(
  texto: string,
  _apiKey = '',
  anexosBinarios: AnexoBinario[] = [],
  opcoes: { complexo?: boolean; assunto?: string } = {},
): Promise<{ candidatos: CandidatoExtraido[]; exames: ExameExtraido[] }> {
  const usarComplexo =
    anexosBinarios.length > 0 ||
    Boolean(opcoes.complexo) ||
    texto.length > 8000 ||
    REGEX_ASSUNTO_COMPLEXO.test(opcoes.assunto || '');

  const resIa = await chamarIaComFallback({
    systemPrompt: PROMPT_SISTEMA,
    texto,
    anexosBinarios,
    complexo: usarComplexo,
    maxTokens: 6000,
    responseJsonGemini: true,
  });

  const bruto = resIa.texto
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const match = /\{[\s\S]*\}/.exec(bruto);
  if (!match) {
    console.warn('consultar-emails-outlook IA sem JSON:', bruto.slice(0, 200));
    return { candidatos: [], exames: [] };
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(match[0]);
  } catch (parseErr) {
    console.warn('consultar-emails-outlook JSON inválido:', parseErr, match[0].slice(0, 200));
    return { candidatos: [], exames: [] };
  }
  const lista = Array.isArray(parsed?.candidatos) ? parsed.candidatos : [];
  const listaExames = Array.isArray(parsed?.exames) ? parsed.exames : [];

  // Fallback automático para modelo complexo se o rápido não extraiu nada de um assunto relevante
  if (
    !usarComplexo &&
    lista.length === 0 &&
    listaExames.length === 0 &&
    REGEX_RETRY_SONNET.test(opcoes.assunto || '') &&
    texto.trim().length >= 120
  ) {
    return await extrairComIA(texto, _apiKey, anexosBinarios, { ...opcoes, complexo: true });
  }

  const candidatos: CandidatoExtraido[] = lista
    .filter((c: Record<string, unknown>) => String(c?.candidato_nome || '').trim().length >= 2)
    .map((c: Record<string, unknown>) => {
      const tipoBruto = String(c.tipo_contratacao || '').trim();
      const tipo = TIPOS_VALIDOS.includes(tipoBruto) ? tipoBruto : 'Homologação (PD)';
      const statusBruto = String(c.status || '').trim().toLowerCase();
      const status = STATUS_VALIDOS.includes(statusBruto) ? statusBruto : 'pendente';
      const codigosPermitidos = ehHomologacaoTipo(tipo) ? CODIGOS_DOCS_HOMOLOGACAO : CODIGOS_DOCS_ADMISSAO;

      return {
        candidato_nome: String(c.candidato_nome || '').trim(),
        cpf: String(c.cpf || '').trim(),
        telefone: String(c.telefone || '').trim(),
        matricula: String(c.matricula || '').trim(),
        cidade: String(c.cidade || '').trim(),
        local_homologacao: String(c.local_homologacao || '').trim(),
        empresa_nome: String(c.empresa_nome || '').trim(),
        cargo: String(c.cargo || 'PROMOTOR').trim() || 'PROMOTOR',
        tipo_contratacao: tipo,
        data_admissao: /^\d{4}-\d{2}-\d{2}$/.test(String(c.data_admissao || '')) ? String(c.data_admissao) : '',
        data_desligamento: /^\d{4}-\d{2}-\d{2}$/.test(String(c.data_desligamento || '')) ? String(c.data_desligamento) : '',
        data_limite_docs: /^\d{4}-\d{2}-\d{2}$/.test(String(c.data_limite_docs || '')) ? String(c.data_limite_docs) : '',
        data_homologacao: /^\d{4}-\d{2}-\d{2}$/.test(String(c.data_homologacao || '')) ? String(c.data_homologacao) : '',
        documentos_entregues: Array.isArray(c.documentos_entregues)
          ? [...new Set(c.documentos_entregues.map(String).filter((d) => codigosPermitidos.includes(d) && CODIGOS_DOCS.includes(d)))]
          : [],
        status,
        ativos_info: String(c.ativos_info || '').trim(),
        ressalva_pos_homologacao: String(c.ressalva_pos_homologacao || '').trim(),
        observacoes: String(c.observacoes || '').trim(),
      };
    });

  const exames: ExameExtraido[] = listaExames
    .filter((e: Record<string, unknown>) => String(e?.colaborador_nome || '').trim().length >= 2)
    .map((e: Record<string, unknown>) => {
      const tipoBruto = String(e.tipo_exame || '').trim();
      const tipo_exame = TIPOS_EXAME_VALIDOS.includes(tipoBruto) ? tipoBruto : 'Demissional';
      const statusBruto = String(e.status || '').trim().toLowerCase();
      const status = STATUS_EXAME_VALIDOS.includes(statusBruto) ? statusBruto : 'encaminhado';
      return {
        colaborador_nome: String(e.colaborador_nome || '').trim(),
        cpf: String(e.cpf || '').trim(),
        telefone: String(e.telefone || '').trim(),
        empresa_nome: String(e.empresa_nome || '').trim(),
        tipo_exame,
        status,
        clinica_nome: String(e.clinica_nome || '').trim(),
        clinica_endereco: String(e.clinica_endereco || '').trim(),
        data_agendamento: /^\d{4}-\d{2}-\d{2}$/.test(String(e.data_agendamento || '')) ? String(e.data_agendamento) : '',
        horario: String(e.horario || '').trim(),
        data_realizacao: /^\d{4}-\d{2}-\d{2}$/.test(String(e.data_realizacao || '')) ? String(e.data_realizacao) : '',
        resultado: String(e.resultado || '').trim(),
        observacoes: String(e.observacoes || '').trim(),
      };
    });

  return { candidatos, exames };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resposta({ erro: 'Método não permitido.' }, 405);

  const user = await usuarioDaRequisicao(req);
  if (!user) return resposta({ erro: 'Entre na sua conta.' }, 401);
  if (papelDe(user) !== 'admin') return resposta({ erro: 'Sem permissão.' }, 403);

  const cfgIa = obterConfigIa();
  if (!cfgIa.disponivel) {
    return resposta({ erro: 'Nenhum provedor de IA configurado no Supabase (ANTHROPIC_API_KEY ou GEMINI_API_KEY).' }, 503);
  }
  const anthropicKey = cfgIa.anthropicKey;

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return resposta({ erro: 'Dados inválidos.' }, 400);
  }

  const modo = String(body.modo || 'outlook');

  if (modo === 'analisar_texto') {
    const texto = String(body.texto || '').trim();
    if (texto.length < 10) {
      return resposta({ erro: 'Cole o conteúdo do e-mail com pelo menos 10 caracteres.' }, 400);
    }
    try {
      const extraidos = await extrairComIA(texto, anthropicKey);
      const candidatos = consolidarCandidatos(extraidos.candidatos);
      const exames = consolidarExames(extraidos.exames);
      return resposta({ candidatos, exames, total_emails: 1 });
    } catch (e) {
      console.error('consultar-emails-outlook analisar_texto:', e);
      return resposta({ erro: 'Não consegui extrair os dados do texto agora.' }, 502);
    }
  }

  if (modo === 'analisar_texto_despesa') {
    const texto = String(body.texto || '').trim();
    if (texto.length < 10) {
      return resposta({ erro: 'Cole o conteúdo do e-mail com pelo menos 10 caracteres.' }, 400);
    }
    try {
      const brutas = await extrairDespesasComIA(texto, anthropicKey, [], { complexo: texto.length > 6000 });
      const despesas = consolidarDespesas(brutas);
      return resposta({ despesas, total_emails: 1 });
    } catch (e) {
      console.error('consultar-emails-outlook analisar_texto_despesa:', e);
      return resposta({ erro: 'Não consegui extrair as despesas do texto agora.' }, 502);
    }
  }

  if (modo === 'ler_extrato_pdf') {
    const textoExtrato = String(body.texto_extrato || '').trim().slice(0, 35_000);
    const arquivoBase64 = String(body.arquivo_base64 || '')
      .replace(/^data:application\/pdf;base64,/i, '')
      .replace(/\s+/g, '')
      .trim();
    const nomeArquivo = String(body.nome_arquivo || 'extrato.pdf').trim().slice(0, 120) || 'extrato.pdf';
    const temTexto = textoExtrato.length >= 40;
    const temPdf = arquivoBase64.length >= 100;

    if (!temTexto && !temPdf) {
      return resposta({ erro: 'Envie o texto extraído ou o arquivo PDF do extrato.' }, 400);
    }
    if (temPdf && !temTexto && arquivoBase64.length > 7_000_000) {
      return resposta({ erro: 'O extrato PDF excede o limite de 5 MB.' }, 400);
    }

    const promptExtrato = `Especialista em conciliação bancária brasileira.
Extraia TODAS as movimentações (entradas e saídas) individuais do extrato bancário.

Retorne SOMENTE JSON compacto válido no formato:
{"t":[["YYYY-MM-DD","descricao",123.45]]}

REGRAS:
1. Elemento 0: data YYYY-MM-DD (converta DD/MM/AAAA; se faltar ano, use o do cabeçalho).
2. Elemento 1: descrição fiel (favorecido/pagador, PIX/TED/DOC, nº ND/recibo).
3. Elemento 2: valor decimal. Entradas POSITIVAS (ex.: 600.00). Saídas NEGATIVAS (ex.: -149.90).
4. IGNORE linhas de cabeçalho, rodapé, limite, SALDO ANTERIOR/ATUAL/FINAL/DO DIA, SUBTOTAL e TOTAL.
5. Sem movimentações legíveis, retorne {"t":[]}.`;

    const tentarParseJsonTruncado = (raw: string): Record<string, unknown> | null => {
      const limpo = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
      const ini = limpo.indexOf('{');
      if (ini < 0) return null;
      const corpo = limpo.slice(ini);
      try {
        return JSON.parse(corpo);
      } catch {
        // Recupera JSON truncado no meio de um array "t":[ [...], [...]
        const idxArray = corpo.indexOf('[');
        if (idxArray < 0) return null;
        const ultFecha = Math.max(corpo.lastIndexOf(']'), corpo.lastIndexOf('}'));
        if (ultFecha <= idxArray) return null;
        const reparado = `${corpo.slice(0, ultFecha + 1).replace(/,\s*$/, '')}]}`;
        try {
          return JSON.parse(reparado);
        } catch {
          return null;
        }
      }
    };

    try {
      const resIa = await chamarIaComFallback({
        systemPrompt: promptExtrato,
        texto: temTexto
          ? `Extrato bancário "${nomeArquivo}" (texto extraído):\n\n${textoExtrato}`
          : `Extraia todas as movimentações financeiras do extrato bancário "${nomeArquivo}".`,
        anexosBinarios: temTexto
          ? []
          : [{
              filename: nomeArquivo,
              mediaType: 'application/pdf',
              dataBase64: arquivoBase64,
            }],
        complexo: !temTexto || textoExtrato.length > 10_000,
        maxTokens: 12_000,
        responseJsonGemini: true,
        timeoutMs: 90_000,
        permitirFallbackSemAnexo: false,
      });

      const parsed = tentarParseJsonTruncado(resIa.texto);
      if (!parsed) {
        return resposta({ erro: 'A IA não retornou transações em formato JSON válido. Tente usar um arquivo OFX/CSV ou um PDF menor.' }, 502);
      }

      const listaCompacta = Array.isArray(parsed.t) ? parsed.t : null;
      const listaObj = Array.isArray(parsed.transacoes) ? parsed.transacoes : [];
      const regexSaldo = /\b(saldo\s+(anterior|atual|final|do\s+dia|disponivel|bloqueado|total)|sdo\s+(ant|atual|disp)|subtotal|total\s+(geral|entradas|saidas|creditos|debitos))\b/i;

      const parseData = (v: unknown): string => {
        const s = String(v || '').trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
        const br = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/.exec(s);
        if (br) {
          const ano = br[3].length === 2 ? `20${br[3]}` : br[3];
          return `${ano}-${String(Number(br[2])).padStart(2, '0')}-${String(Number(br[1])).padStart(2, '0')}`;
        }
        return '';
      };

      const parseVal = (v: unknown): number => {
        if (typeof v === 'number' && Number.isFinite(v)) return v;
        let s = String(v || '').trim().replace(/[R$\s]/g, '');
        if (!s) return NaN;
        if (s.includes(',') && s.includes('.')) {
          s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
        } else if (s.includes(',')) {
          s = s.replace(',', '.');
        }
        return Number(s);
      };

      const normalizarLinha = (dataRaw: unknown, descRaw: unknown, valRaw: unknown, tipoRaw: unknown, idRaw: unknown, idx: number) => {
        const descricao = String(descRaw || '').replace(/\s+/g, ' ').trim();
        const data = parseData(dataRaw);
        let valor = parseVal(valRaw);
        if (!Number.isFinite(valor) || valor === 0) return null;
        if (regexSaldo.test(normalizarTexto(descricao))) return null;

        const tStr = String(tipoRaw || '').trim().toUpperCase();
        const tipo = tStr === 'DEBIT' || tStr === 'D' || tStr === 'DEBITO' || valor < 0 ? 'DEBIT' : 'CREDIT';
        valor = tipo === 'DEBIT' ? -Math.abs(valor) : Math.abs(valor);
        const id = String(idRaw || '').trim() || `pdf-${data || 'semdata'}-${idx}`;
        return { id, data, descricao: descricao || 'Movimentação bancária', valor, tipo };
      };

      const transacoes = (listaCompacta
        ? listaCompacta.map((arr, idx) =>
            Array.isArray(arr) ? normalizarLinha(arr[0], arr[1], arr[2], arr[3], arr[4], idx) : null,
          )
        : listaObj.map((raw, idx) => {
            const item = (raw || {}) as Record<string, unknown>;
            return normalizarLinha(item.data, item.descricao, item.valor, item.tipo, item.id, idx);
          })
      ).filter((x): x is { id: string; data: string; descricao: string; valor: number; tipo: string } => x !== null);

      return resposta({
        transacoes,
        provedor: resIa.provedor,
        modelo: resIa.modelo,
        fallbackUsado: resIa.fallbackUsado,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'erro desconhecido';
      console.error('consultar-emails-outlook ler_extrato_pdf:', msg);
      if (/credit balance|billing|quota|resource_exhausted/i.test(msg)) {
        return resposta({ erro: 'Créditos ou cota da IA esgotados. Recarregue ou configure GEMINI_API_KEY no Supabase.' }, 503);
      }
      if (/timeout|abort/i.test(msg)) {
        return resposta({ erro: 'O extrato PDF é muito longo e excedeu o tempo limite da IA. Exporte em OFX/CSV ou divida o PDF por semana.' }, 504);
      }
      return resposta({ erro: `Falha ao ler extrato PDF: ${msg.slice(0, 220)}` }, 502);
    }
  }

  // Modo IMAP (Hostinger / Outlook Windows)
  const imapHost = Deno.env.get('IMAP_HOST')?.trim() || 'imap.hostinger.com';
  const imapPort = Number(Deno.env.get('IMAP_PORT') || 993);
  const imapUser = String(body.caixa_email || '').trim() || Deno.env.get('IMAP_USER')?.trim() || '';
  const imapPass = Deno.env.get('IMAP_PASS')?.trim() || '';

  if (!imapUser || !imapPass) {
    return resposta(
      {
        erro: 'Credenciais IMAP não configuradas no Supabase (IMAP_USER e IMAP_PASS).',
        config_pendente: true,
      },
      503,
    );
  }

  const dias = Math.min(60, Math.max(1, Number(body.dias) || 15));
  const dataInicial = String(body.data_inicial || '').trim();
  const dataFinal = String(body.data_final || '').trim();
  const assunto = String(body.assunto || '').trim();
  const forcar = body.forcar === true;
  const usarStream = body.stream === true;
  const prefixoFiltro = assunto
    ? `Filtro de assunto solicitado pelo usuário: "${assunto}". Extraia e retorne APENAS o(s) colaborador(es) diretamente ligados a este assunto/filtro.\n\n`
    : '';

  if (!usarStream) {
    try {
      const estado = await lerEstadoSync(imapUser);
      const usarCursor = !assunto && !forcar && estado.cursorInboxUid > 0;
      const resultadoImap = await buscarEmailsImap({
        host: imapHost,
        port: imapPort,
        user: imapUser,
        pass: imapPass,
        dataInicial,
        dataFinal,
        assunto,
        dias,
        cursorInboxUid: usarCursor ? estado.cursorInboxUid : 0,
        cursorSentUid: usarCursor ? estado.cursorSentUid : 0,
      });
      const mensagens = resultadoImap.mensagens;

      const todasThreads = agruparEmThreads(mensagens);
      let ignoradosNaoMonitorados = 0;
      let puladosCache = 0;
      const filtradasCache = !assunto && !forcar
        ? todasThreads.filter((th) => {
            const mon = estado.monitorados.get(th.chave);
            if (mon && mon.monitorando === false) {
              ignoradosNaoMonitorados += 1;
              return false;
            }
            if (estado.idsSincronizados.has(th.idReferencia)) {
              puladosCache += 1;
              return false;
            }
            return true;
          })
        : todasThreads;
      const threads = filtradasCache.slice(0, 35);

      const bruto: CandidatoExtraido[] = [];
      const examesBrutos: ExameExtraido[] = [];
      const emailsNaoExtraidos: {
        assunto: string;
        data: string;
        remetente: string;
        anexos: string[];
        trecho: string;
      }[] = [];

      const resultados = await mapearComConcorrencia(threads, CONCORRENCIA_IA, async (th) => {
        const extraidos = await extrairComIA(`${prefixoFiltro}${th.texto}`, anthropicKey, th.anexosBinarios, {
          assunto: th.assunto,
        });
        await salvarEmailMonitorado(
          th,
          extraidos,
          resultadoImap.maxUidInbox,
          resultadoImap.maxUidSent,
          estado.monitorados.get(th.chave),
        );
        return { th, extraidos };
      });

      if (!assunto) {
        await atualizarCursorSync(
          imapUser,
          resultadoImap.maxUidInbox,
          resultadoImap.maxUidSent,
          estado.cursorInboxUid,
          estado.cursorSentUid,
        );
      }

      for (const { th, extraidos } of resultados) {
        for (const c of extraidos.candidatos) {
          bruto.push({
            ...c,
            email_message_id: th.idReferencia,
            email_origem: th.remetenteResumo,
          });
        }
        for (const ex of extraidos.exames) {
          examesBrutos.push({
            ...ex,
            email_message_id: th.idReferencia,
            email_origem: th.remetenteResumo,
          });
        }
        if (extraidos.candidatos.length === 0 && extraidos.exames.length === 0) {
          emailsNaoExtraidos.push({
            assunto: th.assunto,
            data: th.ultimaDataStr,
            remetente: th.ultimoRemetente,
            anexos: th.anexosNomes,
            trecho: th.trechoResumo,
          });
        }
      }

      const consolidados = consolidarCandidatos(bruto);
      const examesConsolidados = consolidarExames(examesBrutos);
      return resposta({
        candidatos: consolidados,
        exames: examesConsolidados,
        emails_nao_extraidos: emailsNaoExtraidos,
        pulados_cache: puladosCache,
        ignorados_nao_monitorados: ignoradosNaoMonitorados,
        modo_incremental: resultadoImap.modoIncremental,
        total_emails: mensagens.length,
        total_threads: threads.length,
      });
    } catch (e) {
      console.error('consultar-emails-outlook imap:', e);
      return resposta(
        { erro: `Não consegui ler os e-mails via IMAP (${imapHost}): ${e instanceof Error ? e.message : 'erro desconhecido'}` },
        502,
      );
    }
  }

  // Modo Despesas (IMAP + IA financeiro com cursor separado)
  if (modo === 'despesas') {
    const cursorKeyDesp = `${imapUser.toLowerCase()}::despesas`;
    const encoder = new TextEncoder();
    const streamDesp = new ReadableStream({
      async start(controller) {
        const enviar = (payload: Record<string, unknown>) => {
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
          } catch {
            // stream fechado
          }
        };
        try {
          let totalPeriodo = 0;
          let totalRelevantes = 0;
          const db = clienteServico();
          const [{ data: cursorRow }, { data: monRows }] = await Promise.all([
            db
              .from('imap_sync_cursor')
              .select('ultimo_uid_inbox, ultimo_uid_sent')
              .eq('caixa_email', cursorKeyDesp)
              .maybeSingle(),
            db
              .from('emails_monitorados')
              .select('thread_chave, monitorando, email_message_id')
              .eq('categoria', 'despesa')
              .limit(1000),
          ]);
          const cursorInboxUid = Number((cursorRow as { ultimo_uid_inbox?: number } | null)?.ultimo_uid_inbox) || 0;
          const cursorSentUid = Number((cursorRow as { ultimo_uid_sent?: number } | null)?.ultimo_uid_sent) || 0;
          const monDesp = new Map<string, { monitorando: boolean }>();
          const idsJa = new Set<string>();
          for (const r of monRows || []) {
            const row = r as { thread_chave: string; monitorando: boolean; email_message_id: string | null };
            monDesp.set(row.thread_chave, { monitorando: row.monitorando !== false });
            if (row.email_message_id) idsJa.add(row.email_message_id);
          }

          const usarCursor = !assunto && !forcar && cursorInboxUid > 0;
          const resultadoImap = await buscarEmailsImap({
            host: imapHost,
            port: imapPort,
            user: imapUser,
            pass: imapPass,
            dataInicial,
            dataFinal,
            assunto,
            dias,
            cursorInboxUid: usarCursor ? cursorInboxUid : 0,
            cursorSentUid: usarCursor ? cursorSentUid : 0,
            escopo: 'despesas',
            onProgress: (info) => {
              if (info.totalPeriodo !== undefined) totalPeriodo = info.totalPeriodo;
              if (info.relevantes !== undefined) totalRelevantes = info.relevantes;
              if (info.etapa === 'conectando') {
                enviar({
                  etapa: 'conectando',
                  progresso: 10,
                  titulo: 'Conectando à caixa de e-mail',
                  detalhe: usarCursor
                    ? `Modo incremental financeiro em ${imapUser}...`
                    : `Varrendo e-mails financeiros em ${imapUser}...`,
                });
              } else if (info.etapa === 'buscando_periodo') {
                enviar({
                  etapa: 'buscando_periodo',
                  progresso: 24,
                  titulo: usarCursor ? 'Buscando novos e-mails financeiros' : 'Filtrando assuntos financeiros',
                  detalhe: assunto
                    ? `Filtrando "${assunto}"...`
                    : 'Reembolsos, NDs, recibos, boletos, faturas, programações e comprovantes...',
                });
              } else if (info.etapa === 'baixando') {
                const frac = info.totalLote ? (info.baixados || 0) / info.totalLote : 1;
                enviar({
                  etapa: 'baixando',
                  progresso: Math.min(50, 26 + Math.round(frac * 24)),
                  titulo: 'Baixando mensagens e comprovantes',
                  detalhe: `${info.totalPeriodo || 0} no período • ${info.relevantes || 0} financeiro(s). Lendo ${info.baixados || 0}/${info.totalLote || 0}...`,
                  totalPeriodo: info.totalPeriodo || 0,
                  relevantes: info.relevantes || 0,
                });
              }
            },
          });

          const todasThreads = agruparEmThreads(resultadoImap.mensagens);
          let puladosCache = 0;
          const filtradas = !assunto && !forcar
            ? todasThreads.filter((th) => {
                const m = monDesp.get(th.chave);
                if (m && m.monitorando === false) return false;
                if (idsJa.has(th.idReferencia)) {
                  puladosCache += 1;
                  return false;
                }
                return true;
              })
            : todasThreads;
          const threads = filtradas.slice(0, 35);

          enviar({
            etapa: 'filtrando',
            progresso: 54,
            titulo: 'Conversas financeiras agrupadas',
            detalhe: `${threads.length} conversa(s) para analisar (${puladosCache} já sincronizada(s)).`,
            totalPeriodo: totalPeriodo || resultadoImap.mensagens.length,
            relevantes: totalRelevantes || resultadoImap.mensagens.length,
            totalAnalisar: threads.length,
            analisados: 0,
            despesasEncontradas: 0,
          });

          const brutas: DespesaExtraida[] = [];
          let analisados = 0;
          let falhasIa = 0;
          let erroFatalIa = '';
          const regexErroFatal = /credit balance|billing|quota|resource_exhausted|api[_\s-]?key[_\s-]?invalid|\b401\b|\b402\b|\b403\b|invalid x-api-key|nenhum provedor/i;

          await mapearComConcorrencia(threads, CONCORRENCIA_IA, async (th) => {
            if (erroFatalIa) return;
            let listaD: DespesaExtraida[] = [];
            try {
              listaD = await extrairDespesasComIA(
                `${prefixoFiltro}${th.texto}`,
                anthropicKey,
                th.anexosBinarios,
                { assunto: th.assunto },
              );
            } catch (threadErr) {
              falhasIa += 1;
              const msgErr = threadErr instanceof Error ? threadErr.message : String(threadErr);
              console.warn('consultar-emails-outlook despesa thread erro:', th.assunto, msgErr);
              if (regexErroFatal.test(msgErr)) {
                erroFatalIa = /credit balance|billing|quota|resource_exhausted/i.test(msgErr)
                  ? `Créditos/cota da IA esgotados (${msgErr.slice(0, 160)}). Recarregue ou configure GEMINI_API_KEY como fallback.`
                  : `Falha de autenticação/permissão na IA: ${msgErr.slice(0, 180)}`;
              }
              return;
            }
            for (const d of listaD) {
              brutas.push({
                ...d,
                email_message_id: th.idReferencia,
                email_origem: th.remetenteResumo,
              });
            }
            const dtParsed = th.ultimaDataStr ? Date.parse(th.ultimaDataStr) : NaN;
            await db.from('emails_monitorados').upsert(
              {
                thread_chave: `desp::${th.chave}`,
                email_message_id: th.idReferencia,
                assunto: th.assunto || 'Sem assunto',
                remetente: th.ultimoRemetente || null,
                ultima_data: Number.isNaN(dtParsed) ? null : new Date(dtParsed).toISOString(),
                categoria: 'despesa',
                empresa_nome: listaD.find((x) => x.empresa_nome)?.empresa_nome || null,
                monitorando: monDesp.get(`desp::${th.chave}`)?.monitorando ?? true,
                total_mensagens: th.totalMensagens || 1,
                total_extraidos: listaD.length,
                anexos: th.anexosNomes || [],
                trecho: th.trechoResumo || null,
                ultimo_uid_inbox: resultadoImap.maxUidInbox || 0,
                ultimo_uid_sent: resultadoImap.maxUidSent || 0,
                analisado_em: new Date().toISOString(),
                atualizado_em: new Date().toISOString(),
              },
              { onConflict: 'thread_chave' },
            );
            analisados += 1;
            enviar({
              etapa: 'analisando_ia',
              progresso: Math.min(94, 56 + Math.round((analisados / Math.max(1, threads.length)) * 38)),
              titulo: `Analisando e-mails financeiros (${analisados}/${threads.length})`,
              detalhe: th.assunto,
              totalPeriodo: totalPeriodo || resultadoImap.mensagens.length,
              relevantes: totalRelevantes || resultadoImap.mensagens.length,
              totalAnalisar: threads.length,
              analisados,
              despesasEncontradas: brutas.length,
            });
          });

          if (erroFatalIa || (threads.length > 0 && falhasIa === threads.length)) {
            enviar({
              etapa: 'erro',
              progresso: 0,
              erro: erroFatalIa || `Todas as ${threads.length} conversa(s) financeiras falharam na análise da IA. Cursor não avançado.`,
            });
            return;
          }

          if (!assunto) {
            await atualizarCursorSync(
              cursorKeyDesp,
              resultadoImap.maxUidInbox,
              resultadoImap.maxUidSent,
              cursorInboxUid,
              cursorSentUid,
            );
          }

          const consolidadas = consolidarDespesas(brutas);
          enviar({
            etapa: 'concluido',
            progresso: 100,
            titulo: resultadoImap.modoIncremental ? 'Leitura incremental de despesas concluída' : 'Leitura de despesas concluída',
            detalhe: `${consolidadas.length} lançamento(s) identificado(s) em ${threads.length} conversa(s)${puladosCache > 0 ? ` • ${puladosCache} já sincronizada(s)` : ''}.`,
            totalPeriodo: totalPeriodo || resultadoImap.mensagens.length,
            relevantes: totalRelevantes || resultadoImap.mensagens.length,
            totalAnalisar: threads.length,
            analisados: threads.length,
            despesasEncontradas: consolidadas.length,
            despesas: consolidadas,
            pulados_cache: puladosCache,
            modo_incremental: resultadoImap.modoIncremental,
            total_emails: resultadoImap.mensagens.length,
            total_threads: threads.length,
          });
        } catch (e) {
          console.error('consultar-emails-outlook despesas:', e);
          enviar({
            etapa: 'erro',
            progresso: 0,
            erro: `Falha ao ler e-mails de despesas (${imapHost}): ${e instanceof Error ? e.message : 'erro desconhecido'}`,
          });
        } finally {
          try {
            controller.close();
          } catch {
            // ja fechado
          }
        }
      },
    });
    return new Response(streamDesp, {
      headers: {
        ...CORS,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
      },
    });
  }

  // Modo SSE com progresso em tempo real
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const enviar = (payload: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          // stream fechado pelo cliente
        }
      };

      try {
        let totalPeriodo = 0;
        let totalRelevantes = 0;
        const estado = await lerEstadoSync(imapUser);
        const usarCursor = !assunto && !forcar && estado.cursorInboxUid > 0;
        const resultadoImap = await buscarEmailsImap({
          host: imapHost,
          port: imapPort,
          user: imapUser,
          pass: imapPass,
          dataInicial,
          dataFinal,
          assunto,
          dias,
          cursorInboxUid: usarCursor ? estado.cursorInboxUid : 0,
          cursorSentUid: usarCursor ? estado.cursorSentUid : 0,
          onProgress: (info) => {
            if (info.totalPeriodo !== undefined) totalPeriodo = info.totalPeriodo;
            if (info.relevantes !== undefined) totalRelevantes = info.relevantes;
            if (info.etapa === 'conectando') {
              enviar({
                etapa: 'conectando',
                progresso: 10,
                titulo: 'Conectando ao servidor de e-mail',
                detalhe: usarCursor
                  ? `Modo incremental ativo em ${imapUser} (apenas e-mails novos)...`
                  : `Autenticando em ${imapUser} (INBOX + Enviados)...`,
              });
            } else if (info.etapa === 'buscando_periodo') {
              enviar({
                etapa: 'buscando_periodo',
                progresso: 22,
                titulo: usarCursor ? 'Buscando apenas e-mails novos' : 'Varrendo INBOX e Enviados',
                detalhe: assunto
                  ? `Buscando e-mails com assunto "${assunto}" no período...`
                  : usarCursor
                    ? `Verificando mensagens após UID #${estado.cursorInboxUid}...`
                    : 'Filtrando cabeçalhos do período (PD, TC, APT, DSJC, Kits Rescisórios e Admissões)...',
              });
            } else if (info.etapa === 'baixando') {
              const frac = info.totalLote ? (info.baixados || 0) / info.totalLote : 1;
              enviar({
                etapa: 'baixando',
                progresso: Math.min(50, 25 + Math.round(frac * 25)),
                titulo: 'Baixando mensagens em lote',
                detalhe: `${info.totalPeriodo || 0} novo(s)/no período • ${info.relevantes || 0} relevante(s). Lendo ${info.baixados || 0} de ${info.totalLote || 0}...`,
                totalPeriodo: info.totalPeriodo || 0,
                relevantes: info.relevantes || 0,
              });
            }
          },
        });
        const mensagens = resultadoImap.mensagens;

        const todasThreads = agruparEmThreads(mensagens);
        let ignoradosNaoMonitorados = 0;
        let puladosCache = 0;
        const filtradasCache = !assunto && !forcar
          ? todasThreads.filter((th) => {
              const mon = estado.monitorados.get(th.chave);
              if (mon && mon.monitorando === false) {
                ignoradosNaoMonitorados += 1;
                return false;
              }
              if (estado.idsSincronizados.has(th.idReferencia)) {
                puladosCache += 1;
                return false;
              }
              return true;
            })
          : todasThreads;
        const threads = filtradasCache.slice(0, 35);

        enviar({
          etapa: 'filtrando',
          progresso: 54,
          titulo: resultadoImap.modoIncremental ? 'Novos e-mails recebidos' : 'Threads consolidadas (INBOX + Enviados)',
          detalhe: puladosCache > 0 || ignoradosNaoMonitorados > 0
            ? `${threads.length} nova(s)/atualizada(s) • ${puladosCache} já sincronizada(s) • ${ignoradosNaoMonitorados} não monitorada(s).`
            : `${threads.length} conversa(s) agrupada(s) a partir de ${mensagens.length} e-mail(s).`,
          totalPeriodo: totalPeriodo || mensagens.length,
          relevantes: totalRelevantes || mensagens.length,
          totalAnalisar: threads.length,
          analisados: 0,
          candidatosEncontrados: 0,
        });

        const encontradosBrutos: CandidatoExtraido[] = [];
        const examesBrutos: ExameExtraido[] = [];
        const emailsNaoExtraidos: {
          assunto: string;
          data: string;
          remetente: string;
          anexos: string[];
          trecho: string;
        }[] = [];

        let analisados = 0;
        await mapearComConcorrencia(threads, CONCORRENCIA_IA, async (th) => {
          const extraidos = await extrairComIA(`${prefixoFiltro}${th.texto}`, anthropicKey, th.anexosBinarios, {
            assunto: th.assunto,
          });
          await salvarEmailMonitorado(
            th,
            extraidos,
            resultadoImap.maxUidInbox,
            resultadoImap.maxUidSent,
            estado.monitorados.get(th.chave),
          );
          for (const c of extraidos.candidatos) {
            encontradosBrutos.push({
              ...c,
              email_message_id: th.idReferencia,
              email_origem: th.remetenteResumo,
            });
          }
          for (const ex of extraidos.exames) {
            examesBrutos.push({
              ...ex,
              email_message_id: th.idReferencia,
              email_origem: th.remetenteResumo,
            });
          }
          if (extraidos.candidatos.length === 0 && extraidos.exames.length === 0) {
            emailsNaoExtraidos.push({
              assunto: th.assunto,
              data: th.ultimaDataStr,
              remetente: th.ultimoRemetente,
              anexos: th.anexosNomes,
              trecho: th.trechoResumo,
            });
          }
          analisados += 1;
          const progressoAtual = 56 + Math.round((analisados / Math.max(1, threads.length)) * 38);
          enviar({
            etapa: 'analisando_ia',
            progresso: Math.min(94, progressoAtual),
            titulo: `Analisando conversas em paralelo (${analisados}/${threads.length})`,
            detalhe: th.assunto,
            totalPeriodo: totalPeriodo || mensagens.length,
            relevantes: totalRelevantes || mensagens.length,
            totalAnalisar: threads.length,
            analisados,
            candidatosEncontrados: encontradosBrutos.length,
            examesEncontrados: examesBrutos.length,
          });
        });

        if (!assunto) {
          await atualizarCursorSync(
            imapUser,
            resultadoImap.maxUidInbox,
            resultadoImap.maxUidSent,
            estado.cursorInboxUid,
            estado.cursorSentUid,
          );
        }

        const consolidados = consolidarCandidatos(encontradosBrutos);
        const examesConsolidados = consolidarExames(examesBrutos);
        const sufixoCache = puladosCache > 0 ? ` • ${puladosCache} já sincronizada(s)` : '';
        const sufixoIgn = ignoradosNaoMonitorados > 0 ? ` • ${ignoradosNaoMonitorados} não monitorada(s)` : '';
        const sufixoTriagem = emailsNaoExtraidos.length > 0
          ? ` • ${emailsNaoExtraidos.length} e-mail(s) para triagem manual.`
          : '';

        enviar({
          etapa: 'concluido',
          progresso: 100,
          titulo: resultadoImap.modoIncremental ? 'Leitura incremental concluída' : 'Busca e conferência concluídas',
          detalhe: assunto
            ? `${consolidados.length} colaborador(es) e ${examesConsolidados.length} exame(s) para "${assunto}" (${threads.length} conversa(s))${sufixoTriagem}`
            : `${consolidados.length} colaborador(es) e ${examesConsolidados.length} exame(s) de ${threads.length} conversa(s)${sufixoCache}${sufixoIgn}${sufixoTriagem}`,
          totalPeriodo: totalPeriodo || mensagens.length,
          relevantes: totalRelevantes || mensagens.length,
          totalAnalisar: threads.length,
          analisados: threads.length,
          candidatosEncontrados: consolidados.length,
          examesEncontrados: examesConsolidados.length,
          candidatos: consolidados,
          exames: examesConsolidados,
          emails_nao_extraidos: emailsNaoExtraidos,
          pulados_cache: puladosCache,
          ignorados_nao_monitorados: ignoradosNaoMonitorados,
          modo_incremental: resultadoImap.modoIncremental,
          total_emails: mensagens.length,
          total_threads: threads.length,
        });
      } catch (e) {
        console.error('consultar-emails-outlook stream:', e);
        enviar({
          etapa: 'erro',
          progresso: 0,
          erro: `Não consegui ler os e-mails via IMAP (${imapHost}): ${e instanceof Error ? e.message : 'erro desconhecido'}`,
        });
      } finally {
        try {
          controller.close();
        } catch {
          // ja fechado
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      ...CORS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
    },
  });
});
