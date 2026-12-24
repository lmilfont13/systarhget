import { supabase } from './supabase';
import { enviarEmailHomologacaoDireto } from './homologacao';
import { dataBrParaIso, formatarDataBr, formatarMoeda, normalizarTexto, soDigitos } from './mandabem';

export const CATEGORIAS_DESPESA = [
  'Reembolso',
  'Armazenamento',
  'Frete / Correios',
  'KM / Deslocamento',
  'Exame / ASO',
  'Uniforme / EPI',
  'Administrativo',
  'Outros',
];

export const FORMAS_PAGAMENTO = [
  'PIX',
  'Boleto',
  'TED / Transferência',
  'Depósito',
  'Cartão',
  'Outro',
];

export const STATUS_DESPESA = [
  {
    id: 'lancado',
    label: 'Lançado',
    dot: 'bg-slate-400',
    badgeClass: 'bg-slate-100 text-slate-700 ring-slate-200',
  },
  {
    id: 'programado',
    label: 'Programado',
    dot: 'bg-sky-500',
    badgeClass: 'bg-sky-50 text-sky-700 ring-sky-200',
  },
  {
    id: 'recebido',
    label: 'Recebido',
    dot: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  },
  {
    id: 'contestada',
    label: 'Em conferência',
    dot: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-800 ring-amber-200',
  },
  {
    id: 'cancelado',
    label: 'Cancelado',
    dot: 'bg-slate-300',
    badgeClass: 'bg-slate-100 text-slate-400 ring-slate-200',
  },
];

const RANK_SITUACAO = {
  vencida: 1,
  vence_hoje: 2,
  vence_breve: 3,
  contestada: 4,
  programada: 5,
  lancada: 6,
  recebida: 7,
  cancelada: 8,
};

function isoHojeLocal(referencia = new Date()) {
  const y = referencia.getFullYear();
  const m = String(referencia.getMonth() + 1).padStart(2, '0');
  const d = String(referencia.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoUtc(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(String(iso))) return null;
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function somarDiasIso(iso, dias) {
  const ms = parseIsoUtc(iso);
  if (ms === null) return '';
  const dt = new Date(ms + dias * 86400_000);
  return dt.toISOString().slice(0, 10);
}

export function montarLinkWhatsApp(telefone, texto) {
  let num = soDigitos(telefone);
  if (num.length < 10) return null;
  if (num.length === 10 || num.length === 11) {
    num = `55${num}`;
  }
  return `https://wa.me/${num}?text=${encodeURIComponent(String(texto || ''))}`;
}

export function extrairCompetenciaDespesa(despesa) {
  const base = despesa?.data_vencimento || despesa?.data_programada || despesa?.data_lancamento || despesa?.criado_em || '';
  const m = /^(\d{4}-\d{2})/.exec(String(base));
  return m ? m[1] : '';
}

export function avaliarSituacaoDespesa(despesa, referencia = new Date()) {
  const status = String(despesa?.status || 'lancado');
  const dataReferencia = status === 'programado'
    ? String(despesa?.data_programada || despesa?.data_vencimento || '').slice(0, 10)
    : String(despesa?.data_vencimento || '').slice(0, 10);

  if (status === 'recebido') {
    return { situacao: 'recebida', vencida: false, diasAtraso: 0, diasAteVencimento: null, dataReferencia };
  }
  if (status === 'cancelado') {
    return { situacao: 'cancelada', vencida: false, diasAtraso: 0, diasAteVencimento: null, dataReferencia };
  }
  if (status === 'contestada') {
    const hojeMs = parseIsoUtc(isoHojeLocal(referencia));
    const refMs = parseIsoUtc(dataReferencia);
    const diff = refMs !== null && hojeMs !== null ? Math.round((refMs - hojeMs) / 86400_000) : null;
    return {
      situacao: 'contestada',
      vencida: diff !== null && diff < 0,
      diasAtraso: diff !== null && diff < 0 ? Math.abs(diff) : 0,
      diasAteVencimento: diff,
      dataReferencia,
    };
  }

  const hojeMs = parseIsoUtc(isoHojeLocal(referencia));
  const refMs = parseIsoUtc(dataReferencia);
  if (refMs === null || hojeMs === null) {
    return {
      situacao: status === 'programado' ? 'programada' : 'lancada',
      vencida: false,
      diasAtraso: 0,
      diasAteVencimento: null,
      dataReferencia: '',
    };
  }

  const diff = Math.round((refMs - hojeMs) / 86400_000);
  if (diff < 0) {
    return {
      situacao: 'vencida',
      vencida: true,
      diasAtraso: Math.abs(diff),
      diasAteVencimento: diff,
      dataReferencia,
    };
  }
  if (diff === 0) {
    return { situacao: 'vence_hoje', vencida: false, diasAtraso: 0, diasAteVencimento: 0, dataReferencia };
  }
  if (diff <= 7) {
    return { situacao: 'vence_breve', vencida: false, diasAtraso: 0, diasAteVencimento: diff, dataReferencia };
  }
  return {
    situacao: status === 'programado' ? 'programada' : 'lancada',
    vencida: false,
    diasAtraso: 0,
    diasAteVencimento: diff,
    dataReferencia,
  };
}

export function ordenarDespesasPorUrgencia(lista, referencia = new Date()) {
  return [...(lista || [])].sort((a, b) => {
    const av = avaliarSituacaoDespesa(a, referencia);
    const bv = avaliarSituacaoDespesa(b, referencia);
    const ra = RANK_SITUACAO[av.situacao] ?? 99;
    const rb = RANK_SITUACAO[bv.situacao] ?? 99;
    if (ra !== rb) return ra - rb;
    if (av.situacao === 'vencida') {
      if (av.diasAtraso !== bv.diasAtraso) return bv.diasAtraso - av.diasAtraso;
    } else if (av.diasAteVencimento !== null && bv.diasAteVencimento !== null) {
      if (av.diasAteVencimento !== bv.diasAteVencimento) return av.diasAteVencimento - bv.diasAteVencimento;
    }
    return (Number(b.valor) || 0) - (Number(a.valor) || 0);
  });
}

export function calcularResumoDespesas(lista, referencia = new Date()) {
  const resumo = {
    vencido: 0,
    qtdVencido: 0,
    vence7d: 0,
    qtdVence7d: 0,
    programado: 0,
    qtdProgramado: 0,
    lancado: 0,
    qtdLancado: 0,
    recebido: 0,
    qtdRecebido: 0,
    contestada: 0,
    qtdContestada: 0,
    aberto: 0,
    qtdAberto: 0,
    totalValido: 0,
    taxaRecebimentoPct: 0,
  };

  for (const d of lista || []) {
    if (d.status === 'cancelado') continue;
    const valor = Number(d.valor) || 0;
    const valorRecebido = Number(d.valor_recebido) || valor;
    resumo.totalValido += valor;

    if (d.status === 'recebido') {
      resumo.recebido += valorRecebido;
      resumo.qtdRecebido += 1;
      continue;
    }

    const av = avaliarSituacaoDespesa(d, referencia);
    resumo.aberto += valor;
    resumo.qtdAberto += 1;

    if (d.status === 'contestada') {
      resumo.contestada += valor;
      resumo.qtdContestada += 1;
    } else if (d.status === 'programado') {
      resumo.programado += valor;
      resumo.qtdProgramado += 1;
    } else {
      resumo.lancado += valor;
      resumo.qtdLancado += 1;
    }

    if (av.vencida) {
      resumo.vencido += valor;
      resumo.qtdVencido += 1;
    } else if (av.diasAteVencimento !== null && av.diasAteVencimento >= 0 && av.diasAteVencimento <= 7) {
      resumo.vence7d += valor;
      resumo.qtdVence7d += 1;
    }
  }

  resumo.taxaRecebimentoPct = resumo.totalValido > 0
    ? Math.round((resumo.recebido / resumo.totalValido) * 100)
    : 0;

  return resumo;
}

export function gerarMensagemCobrancaDespesa(despesa, referencia = new Date()) {
  const av = avaliarSituacaoDespesa(despesa, referencia);
  const valorFmt = formatarMoeda(Number(despesa?.valor) || 0);
  const vencFmt = av.dataReferencia ? formatarDataBr(av.dataReferencia) : 'a confirmar';
  const docStr = despesa?.numero_documento ? `Doc. ${despesa.numero_documento}` : '';
  const compStr = despesa?.competencia ? `Competência: ${despesa.competencia}` : '';
  const clienteStr = despesa?.empresa_nome || despesa?.tomador_razao || 'Cliente';
  const nomeContato = String(despesa?.contato_nome || '').trim();
  const saudacao = nomeContato ? `Prezado(a) ${nomeContato},` : 'Prezados(as),';

  const statusLinha = av.vencida
    ? `consta em aberto com vencimento em ${vencFmt} (${av.diasAtraso} dia(s) de atraso)`
    : av.situacao === 'vence_hoje'
      ? `vence hoje (${vencFmt})`
      : `possui vencimento previsto para ${vencFmt}`;

  const assunto = av.vencida
    ? `Cobrança em atraso (${av.diasAtraso}d) — ${clienteStr}${docStr ? ` · ${docStr}` : ''} · ${valorFmt}`
    : `Lembrete de pagamento — ${clienteStr}${docStr ? ` · ${docStr}` : ''} · ${valorFmt}`;

  const detalhes = [
    `• Descrição: ${despesa?.titulo || 'Despesa / Reembolso'}`,
    `• Cliente: ${clienteStr}`,
    docStr ? `• Documento: ${docStr}` : null,
    compStr ? `• ${compStr}` : null,
    `• Valor: ${valorFmt}`,
    `• Vencimento: ${vencFmt}${av.vencida ? ` (em atraso há ${av.diasAtraso} dia(s))` : ''}`,
    despesa?.forma_pagamento ? `• Forma: ${despesa.forma_pagamento}` : null,
  ].filter(Boolean);

  const corpoEmail = [
    saudacao,
    '',
    `Identificamos que o lançamento abaixo ${statusLinha}:`,
    '',
    '──────────────────────────────────',
    ...detalhes,
    '──────────────────────────────────',
    '',
    av.vencida
      ? 'Solicitamos, por gentileza, a previsão de pagamento ou o envio do comprovante para darmos baixa em nosso controle financeiro.'
      : 'Caso o pagamento já esteja programado ou efetuado, pedimos apenas a confirmação da data/comprovante para atualização do nosso controle.',
    '',
    'Atenciosamente,',
    'Tarhget Log Consultoria e Serviços LTDA — Fortaleza/CE',
  ].join('\n');

  const textoWhatsApp = [
    `Olá${nomeContato ? `, ${nomeContato}` : ''}! Tudo bem?`,
    '',
    `Passando para verificar o lançamento abaixo da *Tarhget Log*, que ${statusLinha}:`,
    '',
    `• *${despesa?.titulo || 'Despesa / Reembolso'}*`,
    `• Cliente: ${clienteStr}`,
    docStr ? `• ${docStr}` : null,
    `• Valor: *${valorFmt}*`,
    `• Vencimento: ${vencFmt}`,
    '',
    av.vencida
      ? 'Consegue nos informar a previsão de pagamento ou enviar o comprovante para baixa?'
      : 'Se já estiver programado ou pago, pode nos confirmar por aqui?',
    '',
    'Obrigado!',
    'Tarhget Log — Fortaleza/CE',
  ].filter((x) => x !== null).join('\n');

  return { assunto, corpoEmail, textoWhatsApp };
}

export function gerarCobrancaLoteDespesasPorCliente(lista, referencia = new Date()) {
  const grupos = new Map();

  for (const d of lista || []) {
    if (d.direcao === 'a_pagar') continue;
    if (d.status === 'recebido' || d.status === 'cancelado') continue;
    const av = avaliarSituacaoDespesa(d, referencia);
    if (!av.vencida) continue;

    const cliente = String(d.empresa_nome || d.tomador_razao || 'Sem cliente').trim();
    const chave = normalizarTexto(cliente) || 'sem-cliente';
    if (!grupos.has(chave)) {
      grupos.set(chave, {
        id: chave,
        cliente,
        tomadorRazao: d.tomador_razao || cliente,
        email: '',
        telefone: '',
        contatoNome: '',
        total: 0,
        itens: [],
      });
    }
    const g = grupos.get(chave);
    g.itens.push({ ...d, _av: av });
    g.total += Number(d.valor) || 0;
    if (!g.email && d.contato_email) g.email = String(d.contato_email).trim();
    if (!g.telefone && d.contato_telefone) g.telefone = String(d.contato_telefone).trim();
    if (!g.contatoNome && d.contato_nome) g.contatoNome = String(d.contato_nome).trim();
  }

  return [...grupos.values()]
    .map((g) => {
      const ordenados = g.itens.sort((a, b) => b._av.diasAtraso - a._av.diasAtraso);
      const totalFmt = formatarMoeda(g.total);
      const saudacao = g.contatoNome ? `Prezado(a) ${g.contatoNome},` : 'Prezados(as),';
      const assunto = `Cobrança consolidada em atraso — ${g.cliente} (${ordenados.length} item(ns) · ${totalFmt})`;

      const linhasItens = ordenados.map((it, idx) => {
        const doc = it.numero_documento ? ` | Doc. ${it.numero_documento}` : '';
        const venc = it._av.dataReferencia ? formatarDataBr(it._av.dataReferencia) : '—';
        return `${idx + 1}. ${it.titulo}${doc} | Venc.: ${venc} (${it._av.diasAtraso}d atraso) | ${formatarMoeda(Number(it.valor) || 0)}`;
      });

      const corpoEmail = [
        saudacao,
        '',
        `Seguem abaixo os lançamentos em aberto com vencimento expirado referentes a ${g.cliente}:`,
        '',
        ...linhasItens,
        '',
        `Total em atraso: ${totalFmt}`,
        '',
        'Solicitamos, por gentileza, a confirmação da previsão de pagamento ou o envio dos comprovantes para atualização do nosso controle financeiro.',
        '',
        'Atenciosamente,',
        'Tarhget Log Consultoria e Serviços LTDA — Fortaleza/CE',
      ].join('\n');

      const textoWhatsApp = [
        `Olá${g.contatoNome ? `, ${g.contatoNome}` : ''}! Tudo bem?`,
        '',
        `Seguem os lançamentos em atraso da *Tarhget Log* referentes a *${g.cliente}*:`,
        '',
        ...ordenados.map(
          (it) => `• ${it.titulo}${it.numero_documento ? ` (Doc. ${it.numero_documento})` : ''} — ${formatarMoeda(Number(it.valor) || 0)} (${it._av.diasAtraso}d atraso)`,
        ),
        '',
        `*Total em atraso: ${totalFmt}*`,
        '',
        'Consegue nos confirmar a previsão de pagamento ou enviar os comprovantes?',
        '',
        'Obrigado!',
        'Tarhget Log — Fortaleza/CE',
      ].join('\n');

      return {
        ...g,
        itens: ordenados,
        assunto,
        corpoEmail,
        textoWhatsApp,
      };
    })
    .sort((a, b) => b.total - a.total);
}

export function gerarCsvDespesas(lista) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const cab = [
    'Título',
    'Direção',
    'Categoria',
    'Cliente',
    'Tomador',
    'Documento',
    'Competência',
    'Valor (R$)',
    'Valor Recebido (R$)',
    'Status',
    'Lançamento',
    'Vencimento',
    'Programado',
    'Recebimento',
    'Forma Pgto',
    'E-mail',
    'Telefone',
    'Cobranças',
    'Observações',
  ];
  const linhas = (lista || []).map((d) => {
    const st = STATUS_DESPESA.find((s) => s.id === d.status)?.label || d.status;
    return [
      d.titulo,
      d.direcao === 'a_pagar' ? 'A pagar' : 'A receber',
      d.categoria,
      d.empresa_nome,
      d.tomador_razao,
      d.numero_documento,
      d.competencia,
      (Number(d.valor) || 0).toFixed(2).replace('.', ','),
      (Number(d.valor_recebido) || 0).toFixed(2).replace('.', ','),
      st,
      d.data_lancamento ? formatarDataBr(d.data_lancamento) : '',
      d.data_vencimento ? formatarDataBr(d.data_vencimento) : '',
      d.data_programada ? formatarDataBr(d.data_programada) : '',
      d.data_recebimento ? formatarDataBr(d.data_recebimento) : '',
      d.forma_pagamento,
      d.contato_email,
      d.contato_telefone,
      d.total_cobrancas || 0,
      d.observacoes,
    ].map(esc).join(';');
  });
  return `\uFEFF${[cab.map(esc).join(';'), ...linhas].join('\r\n')}`;
}

export async function listarDespesasBanco() {
  const { data, error } = await supabase
    .from('controle_despesas')
    .select('*')
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function salvarDespesaBanco(payload) {
  const limpo = {
    titulo: String(payload.titulo || '').trim(),
    categoria: String(payload.categoria || 'Reembolso').trim(),
    direcao: payload.direcao === 'a_pagar' ? 'a_pagar' : 'a_receber',
    empresa_nome: String(payload.empresa_nome || '').trim(),
    tomador_id: payload.tomador_id || null,
    tomador_razao: String(payload.tomador_razao || '').trim(),
    contato_nome: String(payload.contato_nome || '').trim(),
    contato_email: String(payload.contato_email || '').trim(),
    contato_telefone: String(payload.contato_telefone || '').trim(),
    competencia: String(payload.competencia || '').trim(),
    numero_documento: String(payload.numero_documento || '').trim(),
    reembolso_id: payload.reembolso_id || null,
    valor: Number(payload.valor) || 0,
    valor_recebido: Number(payload.valor_recebido) || 0,
    data_lancamento: payload.data_lancamento || isoHojeLocal(),
    data_vencimento: payload.data_vencimento || null,
    data_programada: payload.data_programada || null,
    data_recebimento: payload.data_recebimento || null,
    status: STATUS_DESPESA.some((s) => s.id === payload.status) ? payload.status : 'lancado',
    forma_pagamento: String(payload.forma_pagamento || '').trim(),
    observacoes: String(payload.observacoes || '').trim(),
    email_message_id: payload.email_message_id ? String(payload.email_message_id).trim() : null,
    email_origem: payload.email_origem ? String(payload.email_origem).trim() : null,
    atualizado_em: new Date().toISOString(),
  };

  if (payload.id) {
    const { data, error } = await supabase
      .from('controle_despesas')
      .update(limpo)
      .eq('id', payload.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from('controle_despesas')
    .insert(limpo)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function excluirDespesaBanco(id) {
  const { error } = await supabase
    .from('controle_despesas')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function listarCobrancasDespesaBanco(despesaId) {
  const { data, error } = await supabase
    .from('despesa_cobrancas')
    .select('*')
    .eq('despesa_id', despesaId)
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function registrarCobrancaDespesaBanco({ despesa_id, canal, para, cc, assunto, mensagem }) {
  const { data: userResp } = await supabase.auth.getUser().catch(() => ({ data: {} }));
  const enviado_por = userResp?.user?.email || null;

  const { data, error } = await supabase
    .from('despesa_cobrancas')
    .insert({
      despesa_id,
      canal: canal === 'whatsapp' ? 'whatsapp' : 'email',
      para: String(para || '').trim(),
      cc: cc ? String(cc).trim() : null,
      assunto: assunto ? String(assunto).trim() : null,
      mensagem: String(mensagem || '').trim(),
      enviado_por,
    })
    .select()
    .single();
  if (error) throw error;

  const { data: atual } = await supabase
    .from('controle_despesas')
    .select('total_cobrancas')
    .eq('id', despesa_id)
    .maybeSingle();

  await supabase
    .from('controle_despesas')
    .update({
      ultima_cobranca_em: new Date().toISOString(),
      total_cobrancas: (Number(atual?.total_cobrancas) || 0) + 1,
      atualizado_em: new Date().toISOString(),
    })
    .eq('id', despesa_id);

  return data;
}

export async function enviarCobrancaDespesaEmail({ despesaIds, para, cc, assunto, corpo }) {
  const res = await enviarEmailHomologacaoDireto({
    para,
    cc,
    assunto,
    corpo,
    tipo: 'cobranca_despesa',
  });

  for (const despesa_id of despesaIds || []) {
    await registrarCobrancaDespesaBanco({
      despesa_id,
      canal: 'email',
      para,
      cc,
      assunto,
      mensagem: corpo,
    }).catch(() => {});
  }

  return res;
}

export async function criarDespesaDeReembolsoBanco(reg, dados = {}, tomadores = []) {
  if (!reg?.id) return null;

  const emissaoIso = dataBrParaIso(dados.dataEmissao || '') || String(reg.criado_em || '').slice(0, 10) || isoHojeLocal();
  const vencimentoIso = dataBrParaIso(dados.vencimento || '') || somarDiasIso(emissaoIso, 15);
  const tomadorMatch = (tomadores || []).find(
    (t) =>
      (t.razaoSocial && normalizarTexto(t.razaoSocial) === normalizarTexto(reg.tomador_razao || dados.tomadorRazaoSocial)) ||
      (t.cliente && normalizarTexto(t.cliente) === normalizarTexto(reg.cliente || dados.cliente)),
  );

  const itens = Array.isArray(dados.itens) ? dados.itens : Array.isArray(reg.itens) ? reg.itens : [];
  const primeiraDesc = String(itens[0]?.descricao || '').trim();
  const numDoc = reg.numero_formatado || dados.numeroRecibo || '';
  const titulo = primeiraDesc
    ? `${primeiraDesc.slice(0, 72)}${itens.length > 1 ? ` (+${itens.length - 1})` : ''}`
    : `Reembolso ${reg.cliente || ''} ${numDoc ? `nº ${numDoc}` : ''}`.trim();

  const payload = {
    titulo,
    categoria: 'Reembolso',
    direcao: 'a_receber',
    empresa_nome: String(reg.cliente || dados.cliente || tomadorMatch?.cliente || '').trim(),
    tomador_id: tomadorMatch?.id || null,
    tomador_razao: String(reg.tomador_razao || dados.tomadorRazaoSocial || tomadorMatch?.razaoSocial || '').trim(),
    contato_nome: String(dados.tomadorContato || tomadorMatch?.contato || dados.gestor || '').trim(),
    contato_email: String(dados.tomadorEmail || tomadorMatch?.email || '').trim(),
    contato_telefone: String(dados.tomadorTelefone || tomadorMatch?.telefone || '').trim(),
    competencia: String(reg.competencia || dados.competencia || '').trim(),
    numero_documento: String(numDoc).trim(),
    reembolso_id: reg.id,
    valor: Number(reg.total) || 0,
    valor_recebido: 0,
    data_lancamento: emissaoIso,
    data_vencimento: vencimentoIso,
    data_programada: null,
    data_recebimento: null,
    status: 'lancado',
    forma_pagamento: '',
    observacoes: `Importado de Reembolsos (${String(reg.documento_tipo || 'recibo').toUpperCase()})`,
    atualizado_em: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('controle_despesas')
    .upsert(payload, { onConflict: 'reembolso_id', ignoreDuplicates: true })
    .select()
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function importarReembolsosParaDespesasBanco(tomadores = []) {
  const [{ data: reembolsos, error: errR }, { data: existentes, error: errE }] = await Promise.all([
    supabase.from('reembolsos_emitidos').select('*').order('criado_em', { ascending: false }).limit(200),
    supabase.from('controle_despesas').select('reembolso_id').not('reembolso_id', 'is', null),
  ]);
  if (errR) throw errR;
  if (errE) throw errE;

  const jaExistem = new Set((existentes || []).map((x) => x.reembolso_id));
  let importados = 0;
  let ignorados = 0;

  for (const reg of reembolsos || []) {
    if (jaExistem.has(reg.id)) {
      ignorados += 1;
      continue;
    }
    const criado = await criarDespesaDeReembolsoBanco(reg, reg.dados || {}, tomadores);
    if (criado) importados += 1;
    else ignorados += 1;
  }

  return { importados, ignorados };
}

const RANK_MERGE_DESPESA = {
  lancado: 1,
  contestada: 2,
  programado: 3,
  recebido: 4,
  cancelado: 5,
};

function normalizarNumeroDoc(num) {
  const dig = soDigitos(num);
  return dig.replace(/^0+/, '') || dig;
}

function escolherDataMaisRecente(a, b) {
  const da = /^\d{4}-\d{2}-\d{2}/.test(String(a || '')) ? String(a).slice(0, 10) : '';
  const db = /^\d{4}-\d{2}-\d{2}/.test(String(b || '')) ? String(b).slice(0, 10) : '';
  if (!da) return db || null;
  if (!db) return da || null;
  return da >= db ? da : db;
}

export function encontrarDespesaCorrespondente(extraida, existentes = []) {
  if (!extraida || !Array.isArray(existentes) || existentes.length === 0) return null;
  const docExt = normalizarNumeroDoc(extraida.numero_documento);
  const docExtDig = soDigitos(extraida.numero_documento);
  const empExt = normalizarTexto(extraida.empresa_nome);
  const compExt = normalizarTexto(extraida.competencia);
  const valExt = Number(extraida.valor) || 0;

  const competenciasCompativeis = (row) => {
    const rComp = normalizarTexto(row.competencia);
    return !compExt || !rComp || compExt === rComp;
  };

  // 1) Mesmo e-mail thread e valor/competência compatível
  if (extraida.email_message_id) {
    const porEmail = existentes.find((row) => {
      if (!row.email_message_id || row.email_message_id !== extraida.email_message_id) return false;
      if (!competenciasCompativeis(row)) return false;
      const valRow = Number(row.valor) || 0;
      return valExt === 0 || valRow === 0 || Math.abs(valRow - valExt) <= 0.05;
    });
    if (porEmail) return porEmail;
  }

  // 2) Mesmo número de documento / recibo / ND (mesma competência quando ambas informadas)
  if (docExtDig.length >= 3) {
    const porDoc = existentes.find((row) => {
      if (!competenciasCompativeis(row)) return false;
      const rDig = soDigitos(row.numero_documento);
      if (rDig.length < 3) return false;
      const rDoc = normalizarNumeroDoc(row.numero_documento);
      if (docExt !== rDoc) return false;
      const rEmp = normalizarTexto(row.empresa_nome);
      const valRow = Number(row.valor) || 0;
      return !empExt || !rEmp || empExt === rEmp || (valExt > 0 && Math.abs(valRow - valExt) <= 0.05);
    });
    if (porDoc) return porDoc;
  }

  // 3) Mesmo cliente + valor aproximado + mesma competência ou vencimento próximo (<= 35d)
  if (empExt && valExt > 0) {
    const porClienteValor = existentes.find((row) => {
      if (!competenciasCompativeis(row)) return false;
      if (normalizarTexto(row.empresa_nome) !== empExt) return false;
      const valRow = Number(row.valor) || 0;
      if (Math.abs(valRow - valExt) > 0.05) return false;
      const rComp = normalizarTexto(row.competencia);
      if (compExt && rComp && compExt === rComp) return true;
      const msA = parseIsoUtc(extraida.data_vencimento);
      const msB = parseIsoUtc(row.data_vencimento);
      if (msA !== null && msB !== null && Math.abs(msA - msB) <= 35 * 86400_000) return true;
      return false;
    });
    if (porClienteValor) return porClienteValor;
  }

  return null;
}

export function mesclarDespesaExtraida(atual, extraida) {
  const rankAtual = RANK_MERGE_DESPESA[atual?.status || 'lancado'] || 1;
  const rankNovo = RANK_MERGE_DESPESA[extraida?.status || 'lancado'] || 1;
  let statusFinal = rankNovo > rankAtual ? extraida.status : atual.status;

  const dataProgFinal = escolherDataMaisRecente(atual?.data_programada, extraida?.data_programada);
  const dataRecFinal = escolherDataMaisRecente(atual?.data_recebimento, extraida?.data_recebimento);
  if (dataProgFinal && statusFinal === 'lancado') {
    statusFinal = 'programado';
  }

  const obsAtual = String(atual?.observacoes || '').trim();
  const obsNova = String(extraida?.observacoes || '').trim();
  const obsUnidas = [...new Set([obsAtual, obsNova].filter(Boolean))].join(' | ').slice(0, 500);

  const valAtual = Number(atual?.valor) || 0;
  const valNovo = Number(extraida?.valor) || 0;
  const valRecAtual = Number(atual?.valor_recebido) || 0;
  const valRecNovo = Number(extraida?.valor_recebido) || 0;

  return {
    ...atual,
    status: statusFinal,
    tomador_razao: atual.tomador_razao || extraida.tomador_razao || '',
    contato_nome: atual.contato_nome || extraida.contato_nome || '',
    contato_email: atual.contato_email || extraida.contato_email || '',
    contato_telefone: atual.contato_telefone || extraida.contato_telefone || '',
    competencia: atual.competencia || extraida.competencia || '',
    numero_documento: atual.numero_documento || extraida.numero_documento || '',
    valor: valAtual > 0 ? valAtual : valNovo,
    valor_recebido: valRecAtual > 0
      ? valRecAtual
      : (valRecNovo > 0 ? valRecNovo : (statusFinal === 'recebido' ? (valAtual || valNovo) : 0)),
    data_vencimento: atual.data_vencimento || extraida.data_vencimento || null,
    data_programada: dataProgFinal,
    data_recebimento: dataRecFinal,
    forma_pagamento: atual.forma_pagamento || extraida.forma_pagamento || '',
    observacoes: obsUnidas,
    email_message_id: extraida.email_message_id || atual.email_message_id || null,
    email_origem: extraida.email_origem || atual.email_origem || null,
  };
}

export async function importarDespesasExtraidasBanco(extraidas = [], existentes = []) {
  const listaAtual = [...(existentes || [])];
  let novos = 0;
  let atualizados = 0;
  const idsAfetados = [];

  for (const ext of extraidas || []) {
    const match = encontrarDespesaCorrespondente(ext, listaAtual);
    if (match) {
      const merged = mesclarDespesaExtraida(match, ext);
      const mudou =
        merged.status !== match.status ||
        (Number(merged.valor) || 0) !== (Number(match.valor) || 0) ||
        merged.data_programada !== match.data_programada ||
        merged.data_recebimento !== match.data_recebimento ||
        merged.valor_recebido !== match.valor_recebido ||
        merged.contato_email !== match.contato_email ||
        merged.data_vencimento !== match.data_vencimento ||
        merged.observacoes !== match.observacoes ||
        merged.email_message_id !== match.email_message_id;
      if (mudou) {
        const salvo = await salvarDespesaBanco(merged);
        const idx = listaAtual.findIndex((x) => x.id === salvo.id);
        if (idx >= 0) listaAtual[idx] = salvo;
        idsAfetados.push(salvo.id);
        atualizados += 1;
      }
    } else {
      const salvo = await salvarDespesaBanco(ext);
      listaAtual.unshift(salvo);
      idsAfetados.push(salvo.id);
      novos += 1;
    }
  }

  return { novos, atualizados, idsAfetados, atualizadaLista: listaAtual };
}
