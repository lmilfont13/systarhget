// Sincronização automática de e-mails IMAP + IA + merge em contratacoes_homologacao
// + disparo opcional de boletim diário no WhatsApp.
// Autenticação dupla: header x-cron-secret (pg_cron) OU JWT admin (botão manual).
import { clienteServico, CORS, papelDe, resposta, usuarioDaRequisicao } from './comum.ts';
import { buscarEmailsImap, type AnexoBinario, type MensagemImap } from './imap.ts';
import { consolidarDespesas, extrairDespesasComIA, type DespesaExtraida } from './despesas_ia.ts';
import { chamarIaComFallback, obterConfigIa } from './ia_client.ts';
import { enviarEmailSmtp, parsearEmails } from './smtp.ts';
import {
  enviarBoletimWhatsApp,
  montarBoletimDiretoriaSemanal,
  montarBoletimHomologacoes,
  resumirDespesasParaBoletim,
  type DespesaResumoDiretoria,
  type ExameResumoDiretoria,
} from './whatsapp.ts';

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

type CategoriaAssunto = 'pd' | 'desligamento' | 'exame_aso' | 'admissao' | 'ativos' | 'ressalva' | 'triagem';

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
    console.warn('sincronizar-homologacoes-cron lerEstadoSync erro:', err);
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
    console.warn('sincronizar-homologacoes-cron atualizarCursorSync erro:', err);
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
    console.warn('sincronizar-homologacoes-cron salvarEmailMonitorado erro:', err);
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
    console.warn('sincronizar-homologacoes-cron cache incremental indisponível:', err);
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
Você recebe uma thread cronológica de e-mails (com mensagens [RECEBIDO] da GPS/POP/Seven/Evertrade/DP/BKO e [ENVIADO PELA TARHGET]), incluindo a lista real de nomes de arquivos anexados em cada e-mail.

Extraia cada colaborador/candidato citado E qualquer exame médico/ASO citado na thread, respondendo SOMENTE com JSON válido no formato:
{"candidatos":[{"candidato_nome":"","cpf":"","telefone":"","matricula":"","cidade":"","local_homologacao":"","empresa_nome":"","cargo":"PROMOTOR","tipo_contratacao":"Homologação (PD)","data_admissao":"","data_desligamento":"","data_limite_docs":"","data_homologacao":"","documentos_entregues":[],"status":"pendente","ativos_info":"","ressalva_pos_homologacao":"","observacoes":""}],"exames":[{"colaborador_nome":"","cpf":"","telefone":"","empresa_nome":"","tipo_exame":"Demissional","status":"encaminhado","clinica_nome":"","clinica_endereco":"","data_agendamento":"","horario":"","data_realizacao":"","resultado":"","observacoes":""}]}

### 1. CLASSIFICAÇÃO OBRIGATÓRIA DE "tipo_contratacao"
Use EXATAMENTE um dos valores abaixo:
- **Homologação / Desligamento**: "Homologação (PD)", "Homologação (DSJC)", "Homologação (APT)", "Homologação (TC)"
- **Admissão / Contratação**: "CLT", "Temporário", "Intermitente" ou "Autônomo"

### 2. CÓDIGOS VÁLIDOS DE "documentos_entregues"
Inclua APENAS códigos COMPROVADOS pelo corpo da thread ou pelos nomes dos anexos.
- **Homologação / Desligamento**: ${CODIGOS_DOCS_HOMOLOGACAO.join(', ')}. (Nota: mero encaminhamento de ASO DM NÃO comprova realização; "não possui convênio" comprova termo_convenio; "sem saldo" comprova espelho_saldo; sd não se aplica a PD/TC.)
- **Admissão / Contratação**: ${CODIGOS_DOCS_ADMISSAO.join(', ')}.

### 3. REGRAS DE THREAD E "status"
- Leia em ordem cronológica; o último [ENVIADO PELA TARHGET] com ✔️/❌ é a referência mais atualizada (mas mantenha documentos comprovados em e-mails posteriores).
- Datas sempre em "YYYY-MM-DD" (ou "").
- status: "cancelado" | "homologado" | "remoto" (Teams/online/outro município) | "apto" | "pendente".
- Em e-mails consolidados ("KIT RESCISÓRIO", "DOCUMENTOS RESCISÓRIOS"), extraia TODOS os colaboradores da tabela/anexos.
- Leia blocos "[CONTEÚDO DO ANEXO *.docx]:" para data/hora/local (TARHGET vs TEAMS), matrícula e CPF.
- Não inclua nomes de remetentes, assinaturas, supervisores ou analistas de RH. Se não houver candidato/colaborador nem exame, devolva {"candidatos":[],"exames":[]}.

### 4. REGRAS PARA "exames" (ASO / SST)
- Registre em "exames" qualquer solicitação, guia/encaminhamento para clínica, agendamento, falta, dispensa ou resultado de ASO (Admissional, Demissional, Periódico, Retorno ao Trabalho ou Mudança de Função).
- status: "solicitar" | "encaminhado" | "agendado" | "faltou" | "realizado" | "dispensado" | "cancelado".
- Datas em "YYYY-MM-DD" (ou ""); horario "HH:MM" (ou ""); resultado: "Apto", "Inapto", "Apto com restrições" ou "".
- Mero encaminhamento/guia entra como "encaminhado" (não marque "realizado" nem "aso_dm"/"aso" até haver confirmação de realização ou anexo do ASO).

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

function agruparEmThreads(mensagens: MensagemImap[]) {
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
    const ordenadas = [...msgs].sort((a, b) => (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0));
    const ultima = ordenadas[ordenadas.length - 1];
    const anexosSet = new Set<string>();
    const anexosBinarios: AnexoBinario[] = [];
    let primeiroTrecho = '';

    for (let i = ordenadas.length - 1; i >= 0; i -= 1) {
      for (const nome of ordenadas[i].attachments) anexosSet.add(nome);
      const bins = ordenadas[i].anexosBinarios;
      if (Array.isArray(bins)) {
        for (const bin of bins) {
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
      texto: `THREAD: ${ultima.subject}\n${'='.repeat(50)}\n${blocos.join('\n\n---\n\n')}`.slice(0, 20000),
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

    const obsUnicas = [...new Set([existente.observacoes, cand.observacoes].map((s) => s.trim()).filter(Boolean))];
    const ressalvaUnica = [...new Set([existente.ressalva_pos_homologacao, cand.ressalva_pos_homologacao].map((s) => s.trim()).filter(Boolean))];

    mapa.set(chave, {
      ...existente,
      candidato_nome: cand.candidato_nome.length > existente.candidato_nome.length ? cand.candidato_nome : existente.candidato_nome,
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
      ativos_info: cand.ativos_info.length > existente.ativos_info.length ? cand.ativos_info : existente.ativos_info,
      ressalva_pos_homologacao: ressalvaUnica.join(' | ').slice(0, 400),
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
    console.warn('sincronizar-homologacoes-cron IA sem JSON:', bruto.slice(0, 200));
    return { candidatos: [], exames: [] };
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(match[0]);
  } catch (parseErr) {
    console.warn('sincronizar-homologacoes-cron JSON inválido:', parseErr, match[0].slice(0, 200));
    return { candidatos: [], exames: [] };
  }
  const lista = Array.isArray(parsed?.candidatos) ? parsed.candidatos : [];
  const listaExames = Array.isArray(parsed?.exames) ? parsed.exames : [];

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

function compararConjuntos(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((item) => setA.has(item));
}

async function salvarMergeNoBanco(candidatos: CandidatoExtraido[]) {
  const db = clienteServico();
  const { data: existentes, error } = await db
    .from('contratacoes_homologacao')
    .select('*');
  if (error) throw error;

  const listaAtual = (existentes || []) as Record<string, unknown>[];
  let novos = 0;
  let atualizados = 0;

  for (const cand of candidatos) {
    const cpfDig = soDigitos(cand.cpf);
    const nomeNorm = normalizarTexto(cand.candidato_nome);
    const ehHom = ehHomologacaoTipo(cand.tipo_contratacao);

    const encontrado = listaAtual.find((row) => {
      const rowCpf = soDigitos(String(row.cpf || ''));
      const rowNome = normalizarTexto(String(row.candidato_nome || ''));
      const rowHom = ehHomologacaoTipo(String(row.tipo_contratacao || ''));
      const mesmaCat = rowHom === ehHom || (!rowHom && ehHom && String(row.tipo_contratacao || '') === 'CLT');
      if (!mesmaCat) return false;
      if (cpfDig.length === 11 && rowCpf.length === 11 && cpfDig === rowCpf) return true;
      return Boolean(nomeNorm && rowNome && nomeNorm === rowNome);
    });

    if (!encontrado) {
      const payload = {
        candidato_nome: cand.candidato_nome,
        cpf: cand.cpf || null,
        telefone: cand.telefone || null,
        matricula: cand.matricula || null,
        cidade: cand.cidade || null,
        local_homologacao: cand.local_homologacao || null,
        empresa_nome: cand.empresa_nome || null,
        cargo: cand.cargo || 'PROMOTOR',
        tipo_contratacao: cand.tipo_contratacao || 'Homologação (PD)',
        data_admissao: cand.data_admissao || null,
        data_desligamento: cand.data_desligamento || null,
        data_limite_docs: cand.data_limite_docs || null,
        data_homologacao: cand.data_homologacao || null,
        documentos_entregues: cand.documentos_entregues,
        status: cand.status || 'pendente',
        ativos_info: cand.ativos_info || null,
        ressalva_pos_homologacao: cand.ressalva_pos_homologacao || null,
        observacoes: cand.observacoes || null,
        email_message_id: cand.email_message_id || null,
        email_origem: cand.email_origem || null,
      };
      const { data: inserido, error: errIns } = await db
        .from('contratacoes_homologacao')
        .insert(payload)
        .select()
        .single();
      if (errIns) {
        console.error('sync insert erro:', errIns);
        continue;
      }
      if (inserido) listaAtual.push(inserido as Record<string, unknown>);
      novos += 1;
      continue;
    }

    const docsAtuais = Array.isArray(encontrado.documentos_entregues)
      ? encontrado.documentos_entregues.map(String)
      : [];
    const docsUnidos = [...new Set([...docsAtuais, ...cand.documentos_entregues])];

    const statusAtual = String(encontrado.status || 'pendente');
    const statusNovo = (RANK_STATUS[cand.status] || 1) > (RANK_STATUS[statusAtual] || 1)
      ? cand.status
      : statusAtual;

    const tipoAtual = String(encontrado.tipo_contratacao || '');
    const tipoNovo = !ehHomologacaoTipo(tipoAtual) && ehHom ? cand.tipo_contratacao : tipoAtual;

    const patch: Record<string, unknown> = {};
    if (!compararConjuntos(docsAtuais, docsUnidos)) patch.documentos_entregues = docsUnidos;
    if (statusNovo !== statusAtual) patch.status = statusNovo;
    if (tipoNovo !== tipoAtual) patch.tipo_contratacao = tipoNovo;

    const camposTexto = [
      'cpf',
      'telefone',
      'matricula',
      'cidade',
      'local_homologacao',
      'empresa_nome',
      'data_admissao',
      'data_desligamento',
      'data_limite_docs',
      'data_homologacao',
      'ativos_info',
      'ressalva_pos_homologacao',
    ] as const;

    for (const campo of camposTexto) {
      const valAtual = String(encontrado[campo] || '').trim();
      const valCand = String(cand[campo] || '').trim();
      if (!valAtual && valCand) patch[campo] = valCand;
    }

    if (Object.keys(patch).length > 0) {
      patch.atualizado_em = new Date().toISOString();
      const { error: errUpd } = await db
        .from('contratacoes_homologacao')
        .update(patch)
        .eq('id', encontrado.id);
      if (errUpd) {
        console.error('sync update erro:', errUpd);
        continue;
      }
      Object.assign(encontrado, patch);
      atualizados += 1;
    }
  }

  return { novos, atualizados };
}

async function salvarMergeExamesNoBanco(exames: ExameExtraido[]) {
  if (exames.length === 0) return { novos: 0, atualizados: 0 };
  const db = clienteServico();
  const [{ data: existentes, error: errEx }, { data: contratacoes }] = await Promise.all([
    db.from('exames_medicos').select('*'),
    db.from('contratacoes_homologacao').select('id, candidato_nome, cpf, tipo_contratacao, documentos_entregues, funcionario_id, empresa_id'),
  ]);
  if (errEx) throw errEx;

  const listaAtual = (existentes || []) as Record<string, unknown>[];
  const listaCont = (contratacoes || []) as Record<string, unknown>[];
  let novos = 0;
  let atualizados = 0;

  const localizarContratacao = (ex: ExameExtraido) => {
    const cpfDig = soDigitos(ex.cpf);
    const nomeNorm = normalizarTexto(ex.colaborador_nome);
    const prefHom = ex.tipo_exame === 'Demissional';
    const candidatas = listaCont.filter((row) => {
      const rCpf = soDigitos(String(row.cpf || ''));
      const rNome = normalizarTexto(String(row.candidato_nome || ''));
      if (cpfDig.length === 11 && rCpf.length === 11 && cpfDig === rCpf) return true;
      return Boolean(nomeNorm && rNome && nomeNorm === rNome);
    });
    if (candidatas.length === 0) return null;
    return candidatas.find((row) => ehHomologacaoTipo(String(row.tipo_contratacao || '')) === prefHom) || candidatas[0];
  };

  const marcarAsoNaContratacao = async (contratacao: Record<string, unknown> | null, tipoExame: string) => {
    if (!contratacao?.id) return;
    const isHom = ehHomologacaoTipo(String(contratacao.tipo_contratacao || ''));
    const docId = tipoExame === 'Demissional' && isHom
      ? 'aso_dm'
      : tipoExame === 'Admissional' && !isHom
        ? 'aso'
        : '';
    if (!docId) return;
    const docsAtuais = Array.isArray(contratacao.documentos_entregues)
      ? contratacao.documentos_entregues.map(String)
      : [];
    if (docsAtuais.includes(docId)) return;
    const docsNovos = [...docsAtuais, docId];
    const { error: errDoc } = await db
      .from('contratacoes_homologacao')
      .update({ documentos_entregues: docsNovos, atualizado_em: new Date().toISOString() })
      .eq('id', contratacao.id);
    if (!errDoc) contratacao.documentos_entregues = docsNovos;
  };

  for (const ex of exames) {
    const cpfDig = soDigitos(ex.cpf);
    const nomeNorm = normalizarTexto(ex.colaborador_nome);
    const tipoNorm = normalizarTexto(ex.tipo_exame);
    const cont = localizarContratacao(ex);

    const encontrado = listaAtual.find((row) => {
      if (normalizarTexto(String(row.tipo_exame || '')) !== tipoNorm) return false;
      const rowCpf = soDigitos(String(row.cpf || ''));
      const rowNome = normalizarTexto(String(row.colaborador_nome || ''));
      if (cpfDig.length === 11 && rowCpf.length === 11 && cpfDig === rowCpf) return true;
      return Boolean(nomeNorm && rowNome && nomeNorm === rowNome);
    });

    if (!encontrado) {
      const payload = {
        contratacao_id: cont?.id || null,
        funcionario_id: cont?.funcionario_id || null,
        empresa_id: cont?.empresa_id || null,
        colaborador_nome: ex.colaborador_nome,
        cpf: ex.cpf || null,
        telefone: ex.telefone || null,
        empresa_nome: ex.empresa_nome || null,
        tipo_exame: ex.tipo_exame,
        status: ex.status,
        clinica_nome: ex.clinica_nome || null,
        clinica_endereco: ex.clinica_endereco || null,
        data_agendamento: ex.data_agendamento || null,
        horario: ex.horario || null,
        data_realizacao: ex.data_realizacao || null,
        resultado: ex.resultado || null,
        email_origem: ex.email_origem || null,
        email_message_id: ex.email_message_id || null,
        observacoes: ex.observacoes || null,
      };
      const { data: inserido, error: errIns } = await db
        .from('exames_medicos')
        .insert(payload)
        .select()
        .single();
      if (errIns) {
        console.error('sync exame insert erro:', errIns);
        continue;
      }
      if (inserido) listaAtual.push(inserido as Record<string, unknown>);
      if (ex.status === 'realizado') await marcarAsoNaContratacao(cont, ex.tipo_exame);
      novos += 1;
      continue;
    }

    const statusAtual = String(encontrado.status || 'solicitar');
    const statusNovo = (RANK_STATUS_EXAME[ex.status] || 1) > (RANK_STATUS_EXAME[statusAtual] || 1)
      ? ex.status
      : statusAtual;

    const patch: Record<string, unknown> = {};
    if (statusNovo !== statusAtual) patch.status = statusNovo;
    if (!encontrado.contratacao_id && cont?.id) patch.contratacao_id = cont.id;
    if (!encontrado.funcionario_id && cont?.funcionario_id) patch.funcionario_id = cont.funcionario_id;
    if (!encontrado.empresa_id && cont?.empresa_id) patch.empresa_id = cont.empresa_id;

    for (const campo of [
      'cpf',
      'telefone',
      'empresa_nome',
      'clinica_nome',
      'clinica_endereco',
      'data_agendamento',
      'horario',
      'data_realizacao',
      'resultado',
      'observacoes',
    ] as const) {
      const atualVal = String(encontrado[campo] || '').trim();
      const novoVal = String(ex[campo] || '').trim();
      if (!atualVal && novoVal) patch[campo] = novoVal;
    }

    if (Object.keys(patch).length > 0) {
      patch.atualizado_em = new Date().toISOString();
      const { error: errUpd } = await db
        .from('exames_medicos')
        .update(patch)
        .eq('id', encontrado.id);
      if (errUpd) {
        console.error('sync exame update erro:', errUpd);
        continue;
      }
      Object.assign(encontrado, patch);
      atualizados += 1;
    }

    if (statusNovo === 'realizado') {
      await marcarAsoNaContratacao(cont, ex.tipo_exame);
    }
  }

  return { novos, atualizados };
}

const RANK_STATUS_DESPESA: Record<string, number> = {
  lancado: 1,
  contestada: 2,
  programado: 3,
  recebido: 4,
  cancelado: 5,
};

async function salvarMergeDespesasNoBanco(despesas: DespesaExtraida[]): Promise<{ novos: number; atualizados: number }> {
  if (despesas.length === 0) return { novos: 0, atualizados: 0 };
  const db = clienteServico();
  const { data: atuaisData, error } = await db
    .from('controle_despesas')
    .select('*')
    .limit(500);
  if (error) {
    console.error('sync despesas select erro:', error);
    return { novos: 0, atualizados: 0 };
  }
  const atuais = (atuaisData || []) as Record<string, unknown>[];
  let novos = 0;
  let atualizados = 0;

  for (const d of despesas) {
    const docDig = soDigitos(d.numero_documento);
    const empNorm = normalizarTexto(d.empresa_nome);
    const compNorm = normalizarTexto(d.competencia);

    const encontrada = atuais.find((row) => {
      const rCompNorm = normalizarTexto(String(row.competencia || ''));
      if (compNorm && rCompNorm && compNorm !== rCompNorm) return false;
      if (d.email_message_id && row.email_message_id && row.email_message_id === d.email_message_id) {
        if (Math.abs((Number(row.valor) || 0) - d.valor) <= 0.05 || !d.valor) return true;
      }
      const rDocDig = soDigitos(String(row.numero_documento || ''));
      const rEmpNorm = normalizarTexto(String(row.empresa_nome || ''));
      if (docDig.length >= 3 && rDocDig.length >= 3 && (docDig === rDocDig || docDig.replace(/^0+/, '') === rDocDig.replace(/^0+/, ''))) {
        if (!empNorm || !rEmpNorm || empNorm === rEmpNorm || Math.abs((Number(row.valor) || 0) - d.valor) <= 0.05) {
          return true;
        }
      }
      if (empNorm && rEmpNorm && empNorm === rEmpNorm && d.valor > 0 && Math.abs((Number(row.valor) || 0) - d.valor) <= 0.05) {
        if (compNorm && rCompNorm && compNorm === rCompNorm) return true;
      }
      return false;
    });

    if (encontrada) {
      const rankAtual = RANK_STATUS_DESPESA[String(encontrada.status || 'lancado')] || 1;
      const rankNovo = RANK_STATUS_DESPESA[d.status] || 1;
      const patch: Record<string, unknown> = {};
      if (rankNovo > rankAtual) patch.status = d.status;
      for (const campo of [
        'tomador_razao',
        'contato_nome',
        'contato_email',
        'contato_telefone',
        'competencia',
        'numero_documento',
        'data_vencimento',
        'forma_pagamento',
        'email_message_id',
        'email_origem',
      ] as const) {
        const atualVal = String(encontrada[campo] || '').trim();
        const novoVal = String(d[campo] || '').trim();
        if (!atualVal && novoVal) patch[campo] = novoVal;
      }
      const progAtual = String(encontrada.data_programada || '').trim();
      const progNova = String(d.data_programada || '').trim();
      if (progNova && (!progAtual || progNova > progAtual)) {
        patch.data_programada = progNova;
        if (String(patch.status || encontrada.status) === 'lancado') patch.status = 'programado';
      }
      const recAtual = String(encontrada.data_recebimento || '').trim();
      const recNova = String(d.data_recebimento || '').trim();
      if (recNova && (!recAtual || recNova > recAtual)) {
        patch.data_recebimento = recNova;
      }
      if ((Number(encontrada.valor_recebido) || 0) === 0 && d.valor_recebido > 0) {
        patch.valor_recebido = d.valor_recebido;
      }
      if ((Number(encontrada.valor) || 0) === 0 && d.valor > 0) {
        patch.valor = d.valor;
      }
      if (Object.keys(patch).length > 0) {
        patch.atualizado_em = new Date().toISOString();
        const { error: errUpd } = await db
          .from('controle_despesas')
          .update(patch)
          .eq('id', encontrada.id);
        if (!errUpd) {
          Object.assign(encontrada, patch);
          atualizados += 1;
        }
      }
    } else {
      const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
      const { data: inserida, error: errIns } = await db
        .from('controle_despesas')
        .insert({
          titulo: d.titulo,
          categoria: d.categoria,
          direcao: d.direcao,
          empresa_nome: d.empresa_nome,
          tomador_razao: d.tomador_razao,
          contato_nome: d.contato_nome,
          contato_email: d.contato_email,
          contato_telefone: d.contato_telefone,
          competencia: d.competencia,
          numero_documento: d.numero_documento,
          valor: d.valor,
          valor_recebido: d.valor_recebido,
          data_lancamento: d.data_lancamento || hoje,
          data_vencimento: d.data_vencimento || null,
          data_programada: d.data_programada || null,
          data_recebimento: d.data_recebimento || null,
          status: d.status,
          forma_pagamento: d.forma_pagamento,
          observacoes: d.observacoes,
          email_message_id: d.email_message_id || null,
          email_origem: d.email_origem || null,
        })
        .select()
        .single();
      if (!errIns && inserida) {
        atuais.unshift(inserida as Record<string, unknown>);
        novos += 1;
      }
    }
  }
  return { novos, atualizados };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resposta({ erro: 'Método não permitido.' }, 405);

  const cronSecretEnv = Deno.env.get('CRON_SECRET')?.trim() || '';
  const cronSecretHeader = req.headers.get('x-cron-secret')?.trim() || '';
  const autenticadoViaCron = Boolean(cronSecretEnv && cronSecretHeader && cronSecretHeader === cronSecretEnv);

  if (!autenticadoViaCron) {
    const user = await usuarioDaRequisicao(req);
    if (!user) return resposta({ erro: 'Entre na sua conta ou informe x-cron-secret válido.' }, 401);
    if (papelDe(user) !== 'admin') return resposta({ erro: 'Sem permissão.' }, 403);
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const modoRaw = String(body.modo || 'sync_e_boletim');
  const modo = ['sync_e_boletim', 'apenas_sync', 'apenas_boletim', 'boletim_diretoria', 'regua_cobranca'].includes(modoRaw)
    ? modoRaw
    : 'sync_e_boletim';
  const dias = Math.min(30, Math.max(1, Number(body.dias) || 15));
  const forcar = body.forcar === true;
  const origem = autenticadoViaCron
    ? (modo === 'regua_cobranca' ? 'regua_cobranca' : 'cron')
    : (modo === 'regua_cobranca' ? 'regua_cobranca' : modo === 'boletim_diretoria' ? 'diretoria' : (modo === 'apenas_boletim' ? 'boletim' : 'manual'));

  const db = clienteServico();
  let novos = 0;
  let atualizados = 0;
  let examesNovos = 0;
  let examesAtualizados = 0;
  let despesasNovas = 0;
  let despesasAtualizadas = 0;
  let totalEmails = 0;
  let puladosCache = 0;
  let whatsappEnviado = false;
  let emailBoletimEnviado = false;
  let previa = '';
  let canalWhatsapp = 'nenhum';
  let avisoErro = '';

  try {
    if (modo === 'regua_cobranca') {
      const [{ data: cfgRegua }, { data: despesasRows }, { data: homolRows }, { data: filaRows }, { data: cfgHomol }, { data: cobRows }] =
        await Promise.all([
          db.from('regua_cobranca_config').select('*').eq('id', 'padrao').maybeSingle(),
          db.from('controle_despesas').select('*').limit(1000),
          db.from('contratacoes_homologacao').select('*').limit(500),
          db.from('regua_cobranca_fila').select('*').limit(1000),
          db.from('homologacao_config').select('*').eq('id', 'padrao').maybeSingle(),
          db.from('homologacao_cobrancas').select('contratacao_id, enviado_em').order('enviado_em', { ascending: false }).limit(500),
        ]);

      const cfg = cfgRegua || {
        ativa: true,
        modo: 'aprovar',
        dias_antes: 2,
        dias_apos_cobranca: 1,
        dias_escalonamento: [5, 10],
        cc_escalonamento: '',
        follow_up_homologacao_ativo: true,
        homologacao_dias_clt: 3,
        clientes_automaticos: [],
      };
      const despesasLista = (despesasRows || []) as Record<string, unknown>[];
      const homolLista = (homolRows || []) as Record<string, unknown>[];
      const filaLista = (filaRows || []) as Record<string, unknown>[];

      // Freio inteligente: cancela itens pendentes cujas despesas/homologações já foram encerradas
      const despById = new Map(despesasLista.map((d) => [String(d.id), d]));
      const homolById = new Map(homolLista.map((h) => [String(h.id), h]));
      let canceladosFreio = 0;
      for (const f of filaLista) {
        if (f.status !== 'pendente') continue;
        if (f.origem === 'despesa' && f.despesa_id) {
          const d = despById.get(String(f.despesa_id));
          if (!d || d.status === 'recebido' || d.status === 'cancelado') {
            await db.from('regua_cobranca_fila').update({ status: 'cancelado', atualizado_em: new Date().toISOString() }).eq('id', f.id);
            canceladosFreio += 1;
          }
        } else if (f.origem === 'homologacao' && f.contratacao_id) {
          const h = homolById.get(String(f.contratacao_id));
          if (!h || ['homologado', 'remoto', 'cancelado'].includes(String(h.status || ''))) {
            await db.from('regua_cobranca_fila').update({ status: 'cancelado', atualizado_em: new Date().toISOString() }).eq('id', f.id);
            canceladosFreio += 1;
          }
        }
      }

      const jaNaFilaDesp = new Set(
        filaLista
          .filter((f) => f.origem === 'despesa' && f.despesa_id && ['pendente', 'enviado'].includes(String(f.status || '')))
          .map((f) => `${f.despesa_id}::${f.etapa}`),
      );
      const jaPendenteHomol = new Set(
        filaLista
          .filter((f) => f.origem === 'homologacao' && f.contratacao_id && f.status === 'pendente')
          .map((f) => String(f.contratacao_id)),
      );
      const cobrancas24h = new Set(
        ((cobRows || []) as Record<string, unknown>[])
          .filter((c) => c.contratacao_id && Date.now() - (Date.parse(String(c.enviado_em || '')) || 0) < 24 * 3600_000)
          .map((c) => String(c.contratacao_id)),
      );

      let geradosFila = 0;
      let enviadosAuto = 0;
      let falhasAuto = 0;
      const hojeBrt = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
      const [hY, hM, hD] = hojeBrt.split('-').map(Number);
      const hojeMs = Date.UTC(hY, hM - 1, hD);
      const fmtBr = (iso: string) => {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
        return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
      };
      const fmtBrl = (v: number) =>
        new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
      const normSet = new Set(
        (Array.isArray(cfg.clientes_automaticos) ? cfg.clientes_automaticos : [])
          .map((x: unknown) => normalizarTexto(String(x || '')))
          .filter(Boolean),
      );
      const smtpHost = Deno.env.get('SMTP_HOST')?.trim() || 'smtp.hostinger.com';
      const smtpPort = Number(Deno.env.get('SMTP_PORT') || 465);
      const smtpUser = Deno.env.get('SMTP_USER')?.trim() || Deno.env.get('IMAP_USER')?.trim() || '';
      const smtpPass = Deno.env.get('SMTP_PASS')?.trim() || Deno.env.get('IMAP_PASS')?.trim() || '';
      const ccPadrao = String(cfgHomol?.cc_padrao || 'vanessa.freitas@tarhgetfortaleza.com.br').trim();
      const ccEsc = String(cfg.cc_escalonamento || '').trim();
      const juntarCc = (...partes: string[]) => {
        const out: string[] = [];
        const seen = new Set<string>();
        for (const p of partes) {
          for (const em of String(p || '').split(/[,;]+/)) {
            const t = em.trim();
            if (t && !seen.has(t.toLowerCase())) {
              seen.add(t.toLowerCase());
              out.push(t);
            }
          }
        }
        return out.join(', ');
      };

      if (cfg.ativa !== false) {
        const diasAntes = Math.max(0, Number(cfg.dias_antes ?? 2));
        const diasApos = Math.max(1, Number(cfg.dias_apos_cobranca ?? 1));
        const escList = (Array.isArray(cfg.dias_escalonamento) ? cfg.dias_escalonamento : [5, 10])
          .map((n: unknown) => Number(n))
          .filter((n: number) => Number.isFinite(n) && n > diasApos)
          .sort((a: number, b: number) => b - a);

        for (const d of despesasLista) {
          if (d.direcao === 'a_pagar' || d.status === 'recebido' || d.status === 'cancelado') continue;
          const refData = String(d.status === 'programado' ? (d.data_programada || d.data_vencimento || '') : (d.data_vencimento || '')).slice(0, 10);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(refData)) continue;
          const [ry, rm, rd] = refData.split('-').map(Number);
          const diff = Math.round((Date.UTC(ry, rm - 1, rd) - hojeMs) / 86400_000);

          let etapa = '';
          let escalonar = false;
          if (diff >= 0 && diff <= diasAntes) {
            etapa = `D-${diasAntes}`;
          } else if (diff < 0) {
            const atraso = Math.abs(diff);
            const hitEsc = escList.find((x: number) => atraso >= x);
            if (hitEsc) {
              etapa = `D+${hitEsc}`;
              escalonar = true;
            } else if (atraso >= diasApos) {
              etapa = `D+${diasApos}`;
            }
          }
          if (!etapa || jaNaFilaDesp.has(`${d.id}::${etapa}`)) continue;

          const cliente = String(d.empresa_nome || d.tomador_razao || 'Cliente').trim();
          const valFmt = fmtBrl(Number(d.valor) || 0);
          const docStr = d.numero_documento ? ` · Doc. ${d.numero_documento}` : '';
          const atraso = diff < 0 ? Math.abs(diff) : 0;
          const assuntoBase = atraso > 0
            ? `Cobrança em atraso (${atraso}d) — ${cliente}${docStr} · ${valFmt}`
            : `Lembrete de pagamento — ${cliente}${docStr} · ${valFmt}`;
          const assunto = escalonar ? `[ESCALONAMENTO ${etapa}] ${assuntoBase}` : assuntoBase;
          const corpo = [
            d.contato_nome ? `Prezado(a) ${d.contato_nome},` : 'Prezados(as),',
            '',
            atraso > 0
              ? `Identificamos que o lançamento abaixo consta em aberto com vencimento em ${fmtBr(refData)} (${atraso} dia(s) de atraso):`
              : `Passando para confirmar a previsão de pagamento do lançamento abaixo, com vencimento em ${fmtBr(refData)}:`,
            '',
            `• Descrição: ${d.titulo || 'Despesa / Reembolso'}`,
            `• Cliente: ${cliente}`,
            ...(d.numero_documento ? [`• Documento: ${d.numero_documento}`] : []),
            `• Valor: ${valFmt}`,
            `• Vencimento: ${fmtBr(refData)}`,
            '',
            atraso > 0
              ? 'Solicitamos, por gentileza, a previsão de pagamento ou envio do comprovante para baixa em nosso controle.'
              : 'Caso já esteja programado ou pago, pedimos apenas a confirmação por e-mail.',
            '',
            'Atenciosamente,',
            'Tarhget Log Consultoria e Serviços LTDA — Fortaleza/CE',
          ].join('\n');
          const para = String(d.contato_email || '').trim();
          const cc = escalonar ? juntarCc(ccPadrao, ccEsc) : ccPadrao;
          const auto = Boolean(para) && (cfg.modo === 'automatico' || normSet.has(normalizarTexto(cliente)));

          if (auto && smtpUser && smtpPass) {
            try {
              const paraArr = parsearEmails(para);
              const ccArr = parsearEmails(cc);
              await enviarEmailSmtp({ host: smtpHost, port: smtpPort, user: smtpUser, pass: smtpPass, para: paraArr, cc: ccArr, assunto, corpo });
              await db.from('regua_cobranca_fila').insert({
                origem: 'despesa', despesa_id: d.id, etapa, cliente, para, cc, assunto, corpo,
                status: 'enviado', enviado_em: new Date().toISOString(),
              });
              await db.from('despesa_cobrancas').insert({
                despesa_id: d.id, canal: 'email', para, cc, assunto, mensagem: corpo, enviado_por: 'regua-automatica',
              });
              await db.from('controle_despesas').update({
                ultima_cobranca_em: new Date().toISOString(),
                total_cobrancas: (Number(d.total_cobrancas) || 0) + 1,
                atualizado_em: new Date().toISOString(),
              }).eq('id', d.id);
              enviadosAuto += 1;
            } catch (errSmtp) {
              falhasAuto += 1;
              await db.from('regua_cobranca_fila').insert({
                origem: 'despesa', despesa_id: d.id, etapa, cliente, para, cc, assunto, corpo,
                status: 'erro', erro: errSmtp instanceof Error ? errSmtp.message.slice(0, 300) : 'Falha SMTP',
              });
            }
          } else {
            await db.from('regua_cobranca_fila').insert({
              origem: 'despesa', despesa_id: d.id, etapa, cliente, para, cc, assunto, corpo, status: 'pendente',
            });
            geradosFila += 1;
          }
          jaNaFilaDesp.add(`${d.id}::${etapa}`);
        }

        if (cfg.follow_up_homologacao_ativo !== false) {
          const limClt = Math.max(0, Number(cfg.homologacao_dias_clt ?? 3));
          for (const h of homolLista) {
            if (!['pendente', 'apto'].includes(String(h.status || ''))) continue;
            if (cobrancas24h.has(String(h.id)) || jaPendenteHomol.has(String(h.id))) continue;
            const dtDesl = String(h.data_desligamento || '').slice(0, 10);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dtDesl)) continue;
            const [dy, dm, dd] = dtDesl.split('-').map(Number);
            const limMs = Date.UTC(dy, dm - 1, dd + 10);
            const diasRest = Math.round((limMs - hojeMs) / 86400_000);
            if (diasRest > limClt) continue;
            const etapa = diasRest < 0 ? 'CLT_VENCIDO' : `CLT_D${diasRest}`;
            const cliente = String(h.empresa_nome || 'Homologação');
            const assunto = `Follow-up urgente CLT (${diasRest < 0 ? 'VENCIDO' : `${diasRest}d`}) — ${h.candidato_nome || 'Colaborador'}`;
            const corpo = [
              'Prezados(as),',
              '',
              `Seguimos acompanhando a homologação de ${h.candidato_nome || 'colaborador'} (${cliente}) com prazo legal CLT (10d) ${diasRest < 0 ? `vencido há ${Math.abs(diasRest)} dia(s)` : `em ${diasRest} dia(s)`}.`,
              'Por gentileza, nos retornem com os documentos pendentes para evitarmos multa do Art. 477 da CLT.',
              '',
              'Atenciosamente,',
              'Tarhget Log Consultoria e Serviços LTDA — Fortaleza/CE',
            ].join('\n');
            await db.from('regua_cobranca_fila').insert({
              origem: 'homologacao', contratacao_id: h.id, etapa, cliente, para: '',
              cc: juntarCc(ccPadrao, ccEsc), assunto, corpo, status: 'pendente',
            });
            geradosFila += 1;
            jaPendenteHomol.add(String(h.id));
          }
        }
      }

      const resumoRegua = `Régua: ${geradosFila} na fila, ${enviadosAuto} enviado(s) automático(s), ${canceladosFreio} cancelado(s) pelo freio${falhasAuto > 0 ? `, ${falhasAuto} erro(s)` : ''}.`;
      await db.from('homologacao_sync_logs').insert({
        origem: 'regua_cobranca',
        novos: geradosFila,
        atualizados: enviadosAuto,
        total_emails: enviadosAuto,
        whatsapp_enviado: false,
        email_boletim_enviado: enviadosAuto > 0,
        resumo: resumoRegua,
      });

      return resposta({
        ok: true,
        modo,
        gerados_fila: geradosFila,
        enviados_auto: enviadosAuto,
        cancelados_freio: canceladosFreio,
        falhas_auto: falhasAuto,
        resumo: resumoRegua,
      });
    }

    if (modo !== 'apenas_boletim' && modo !== 'boletim_diretoria') {
      const cfgIa = obterConfigIa();
      const anthropicKey = cfgIa.anthropicKey;
      const imapHost = Deno.env.get('IMAP_HOST')?.trim() || 'imap.hostinger.com';
      const imapPort = Number(Deno.env.get('IMAP_PORT') || 993);
      const imapUser = Deno.env.get('IMAP_USER')?.trim() || '';
      const imapPass = Deno.env.get('IMAP_PASS')?.trim() || '';

      if (!cfgIa.disponivel || !imapUser || !imapPass) {
        throw new Error('Secrets IMAP_USER/IMAP_PASS ou IA (ANTHROPIC_API_KEY / GEMINI_API_KEY) ausentes.');
      }

      const estado = await lerEstadoSync(imapUser);
      const usarCursor = !forcar && estado.cursorInboxUid > 0;
      const resultadoImap = await buscarEmailsImap({
        host: imapHost,
        port: imapPort,
        user: imapUser,
        pass: imapPass,
        dias,
        cursorInboxUid: usarCursor ? estado.cursorInboxUid : 0,
        cursorSentUid: usarCursor ? estado.cursorSentUid : 0,
      });
      const mensagens = resultadoImap.mensagens;
      totalEmails = mensagens.length;

      const todasThreads = agruparEmThreads(mensagens);
      const filtradasCache = !forcar
        ? todasThreads.filter((th) => {
            const mon = estado.monitorados.get(th.chave);
            if (mon && mon.monitorando === false) return false;
            if (estado.idsSincronizados.has(th.idReferencia)) return false;
            return true;
          })
        : todasThreads;
      puladosCache = todasThreads.length - filtradasCache.length;
      const threads = filtradasCache.slice(0, 25);

      const extraidosBrutos: CandidatoExtraido[] = [];
      const examesBrutos: ExameExtraido[] = [];

      const resultados = await mapearComConcorrencia(threads, CONCORRENCIA_IA, async (th) => {
        const extraidos = await extrairComIA(th.texto, anthropicKey, th.anexosBinarios, {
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

      await atualizarCursorSync(
        imapUser,
        resultadoImap.maxUidInbox,
        resultadoImap.maxUidSent,
        estado.cursorInboxUid,
        estado.cursorSentUid,
      );

      for (const { th, extraidos } of resultados) {
        for (const c of extraidos.candidatos) {
          extraidosBrutos.push({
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
      }

      const consolidados = consolidarCandidatos(extraidosBrutos);
      const merge = await salvarMergeNoBanco(consolidados);
      novos = merge.novos;
      atualizados = merge.atualizados;

      const examesConsolidados = consolidarExames(examesBrutos);
      const mergeExames = await salvarMergeExamesNoBanco(examesConsolidados);
      examesNovos = mergeExames.novos;
      examesAtualizados = mergeExames.atualizados;

      // Passada incremental separada para e-mails financeiros (Despesas)
      try {
        const cursorKeyDesp = `${imapUser.toLowerCase()}::despesas`;
        const { data: cRowDesp } = await db
          .from('imap_sync_cursor')
          .select('ultimo_uid_inbox, ultimo_uid_sent')
          .eq('caixa_email', cursorKeyDesp)
          .maybeSingle();
        const curDespIn = Number((cRowDesp as { ultimo_uid_inbox?: number } | null)?.ultimo_uid_inbox) || 0;
        const curDespSent = Number((cRowDesp as { ultimo_uid_sent?: number } | null)?.ultimo_uid_sent) || 0;
        const usarCurDesp = !forcar && curDespIn > 0;
        const resImapDesp = await buscarEmailsImap({
          host: imapHost,
          port: imapPort,
          user: imapUser,
          pass: imapPass,
          dias,
          cursorInboxUid: usarCurDesp ? curDespIn : 0,
          cursorSentUid: usarCurDesp ? curDespSent : 0,
          escopo: 'despesas',
          limite: 35,
        });
        const threadsDesp = agruparEmThreads(resImapDesp.mensagens).slice(0, 20);
        const despBrutas: DespesaExtraida[] = [];
        let falhasDespIa = 0;
        let erroFatalDesp = false;
        const regexErroFatal = /credit balance|billing|quota|resource_exhausted|api[_\s-]?key[_\s-]?invalid|\b401\b|\b402\b|\b403\b|invalid x-api-key|nenhum provedor/i;

        await mapearComConcorrencia(threadsDesp, CONCORRENCIA_IA, async (th) => {
          if (erroFatalDesp) return;
          let listaD: DespesaExtraida[] = [];
          try {
            listaD = await extrairDespesasComIA(th.texto, anthropicKey, th.anexosBinarios, { assunto: th.assunto });
          } catch (threadErr) {
            falhasDespIa += 1;
            const msgErr = threadErr instanceof Error ? threadErr.message : String(threadErr);
            console.warn('sincronizar-homologacoes-cron despesa thread erro:', th.assunto, msgErr);
            if (regexErroFatal.test(msgErr)) erroFatalDesp = true;
            return;
          }
          for (const d of listaD) {
            despBrutas.push({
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
              monitorando: true,
              total_mensagens: th.totalMensagens || 1,
              total_extraidos: listaD.length,
              anexos: th.anexosNomes || [],
              trecho: th.trechoResumo || null,
              ultimo_uid_inbox: resImapDesp.maxUidInbox || 0,
              ultimo_uid_sent: resImapDesp.maxUidSent || 0,
              analisado_em: new Date().toISOString(),
              atualizado_em: new Date().toISOString(),
            },
            { onConflict: 'thread_chave' },
          );
        });
        if (!erroFatalDesp && !(threadsDesp.length > 0 && falhasDespIa === threadsDesp.length)) {
          await atualizarCursorSync(cursorKeyDesp, resImapDesp.maxUidInbox, resImapDesp.maxUidSent, curDespIn, curDespSent);
          const despCons = consolidarDespesas(despBrutas);
          const mergeDesp = await salvarMergeDespesasNoBanco(despCons);
          despesasNovas = mergeDesp.novos;
          despesasAtualizadas = mergeDesp.atualizados;
        } else {
          console.warn('sincronizar-homologacoes-cron: cursor despesas não avançado devido a erro fatal/billing na IA.');
        }
      } catch (despErr) {
        console.warn('sincronizar-homologacoes-cron despesas pass erro:', despErr);
      }
    }

    if (modo === 'sync_e_boletim' || modo === 'apenas_boletim' || modo === 'boletim_diretoria') {
      const [{ data: registros, error: errReg }, { data: cfg }, { data: despesasRows }, { data: examesRows }] =
        await Promise.all([
          db
            .from('contratacoes_homologacao')
            .select('*')
            .order('data_homologacao', { ascending: true }),
          db
            .from('homologacao_config')
            .select('*')
            .eq('id', 'padrao')
            .maybeSingle(),
          db
            .from('controle_despesas')
            .select('direcao, status, valor, valor_recebido, data_vencimento, data_programada, data_recebimento'),
          modo === 'boletim_diretoria'
            ? db.from('exames_medicos').select('status')
            : Promise.resolve({ data: [] }),
        ]);
      if (errReg) throw errReg;

      const despesasResumo = resumirDespesasParaBoletim((despesasRows || []) as DespesaResumoDiretoria[]);

      previa = modo === 'boletim_diretoria'
        ? montarBoletimDiretoriaSemanal(
            (registros || []) as Record<string, unknown>[] as never[],
            (examesRows || []) as ExameResumoDiretoria[],
            (despesasRows || []) as DespesaResumoDiretoria[],
          )
        : montarBoletimHomologacoes(
            (registros || []) as Record<string, unknown>[] as never[],
            modo === 'apenas_boletim' ? undefined : { novos, atualizados, total_emails: totalEmails },
            despesasResumo,
          );

      const avisos: string[] = [];
      const envioWa = await enviarBoletimWhatsApp(previa);
      whatsappEnviado = envioWa.enviado;
      canalWhatsapp = envioWa.canal;
      if (envioWa.erro) avisos.push(`Alerta (${envioWa.canal}): ${envioWa.erro}`);

      const enviarPorEmail = cfg?.boletim_por_email !== false;
      const destinatariosRaw = String(cfg?.boletim_emails || 'vanessa.freitas@tarhgetfortaleza.com.br').trim();
      if (enviarPorEmail && destinatariosRaw) {
        const smtpHost = Deno.env.get('SMTP_HOST')?.trim() || 'smtp.hostinger.com';
        const smtpPort = Number(Deno.env.get('SMTP_PORT') || 465);
        const smtpUser = Deno.env.get('SMTP_USER')?.trim() || Deno.env.get('IMAP_USER')?.trim() || '';
        const smtpPass = Deno.env.get('SMTP_PASS')?.trim() || Deno.env.get('IMAP_PASS')?.trim() || '';
        if (smtpUser && smtpPass) {
          try {
            const paraBoletim = parsearEmails(destinatariosRaw);
            if (paraBoletim.length > 0) {
              const agoraBrt = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
              const [y, m, d] = agoraBrt.split('-');
              const assuntoEmail = modo === 'boletim_diretoria'
                ? `Resumo Executivo Semanal — Homologações & Despesas Tarhget (${d}/${m}/${y})`
                : `Boletim Diário de Homologações Tarhget — ${d}/${m}/${y}`;
              await enviarEmailSmtp({
                host: smtpHost,
                port: smtpPort,
                user: smtpUser,
                pass: smtpPass,
                para: paraBoletim,
                assunto: assuntoEmail,
                corpo: previa,
              });
              emailBoletimEnviado = true;
            }
          } catch (smtpErr) {
            const errTxt = smtpErr instanceof Error ? smtpErr.message : 'erro SMTP';
            console.error('boletim smtp erro:', smtpErr);
            avisos.push(`E-mail SMTP: ${errTxt}`);
          }
        } else {
          avisos.push('E-mail SMTP: credenciais ausentes.');
        }
      }

      if (avisos.length > 0) avisoErro = avisos.join(' | ');
    }

    const resumo = modo === 'boletim_diretoria'
      ? `Diretoria semanal: ${whatsappEnviado ? `Alerta (${canalWhatsapp}) OK` : 'Alerta não enviado'} • ${
          emailBoletimEnviado ? 'E-mail SMTP OK' : 'E-mail não enviado'
        }.`
      : modo === 'apenas_boletim'
        ? `Boletim: ${whatsappEnviado ? `Alerta (${canalWhatsapp}) OK` : 'Alerta não enviado'} • ${
            emailBoletimEnviado ? 'E-mail SMTP OK' : 'E-mail não enviado'
          }.`
        : `${novos} novo(s), ${atualizados} atualizado(s)${
            examesNovos + examesAtualizados > 0
              ? `, ${examesNovos} exame(s) novo(s)/${examesAtualizados} atual.`
              : ''
          }${
            despesasNovas + despesasAtualizadas > 0
              ? `, ${despesasNovas} despesa(s) nova(s)/${despesasAtualizadas} atual.`
              : ''
          } de ${totalEmails} e-mail(s)${
            modo === 'sync_e_boletim'
              ? ` • ${whatsappEnviado ? `Alerta (${canalWhatsapp}) OK` : 'Alerta não enviado'} • ${
                  emailBoletimEnviado ? 'E-mail SMTP OK' : 'E-mail não enviado'
                }`
              : ''
          }.`;

    const { data: log } = await db
      .from('homologacao_sync_logs')
      .insert({
        origem,
        novos,
        atualizados,
        total_emails: totalEmails,
        whatsapp_enviado: whatsappEnviado,
        email_boletim_enviado: emailBoletimEnviado,
        resumo,
        erro: avisoErro || null,
      })
      .select()
      .single();

    return resposta({
      ok: true,
      modo,
      novos,
      atualizados,
      exames_novos: examesNovos,
      exames_atualizados: examesAtualizados,
      despesas_novas: despesasNovas,
      despesas_atualizadas: despesasAtualizadas,
      pulados_cache: puladosCache,
      total_emails: totalEmails,
      whatsapp_enviado: whatsappEnviado,
      email_boletim_enviado: emailBoletimEnviado,
      canal_whatsapp: canalWhatsapp,
      previa,
      aviso: avisoErro || null,
      log: log || null,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'erro desconhecido';
    console.error('sincronizar-homologacoes-cron:', e);

    await db.from('homologacao_sync_logs').insert({
      origem,
      novos,
      atualizados,
      total_emails: totalEmails,
      whatsapp_enviado: whatsappEnviado,
      email_boletim_enviado: emailBoletimEnviado,
      resumo: `Falha na execução (${modo})`,
      erro: msg.slice(0, 500),
    });

    return resposta({ ok: false, erro: msg }, 500);
  }
});
