import { supabase } from './supabase';
import {
  avaliarSituacaoDespesa,
  enviarCobrancaDespesaEmail,
  gerarMensagemCobrancaDespesa,
} from './despesas';
import {
  calcularPrazoClt10Dias,
  CC_PADRAO_HOMOLOGACAO,
  confrontarDocumentosLegais,
  enviarEmailHomologacaoDireto,
  gerarEmailCobrancaDocs,
} from './homologacao';
import { normalizarTexto } from './mandabem';

export const CONFIG_REGUA_PADRAO = {
  id: 'padrao',
  ativa: true,
  modo: 'aprovar', // 'aprovar' | 'automatico'
  dias_antes: 2,
  dias_apos_cobranca: 1,
  dias_escalonamento: [5, 10],
  cc_escalonamento: CC_PADRAO_HOMOLOGACAO || '',
  follow_up_homologacao_ativo: true,
  homologacao_dias_clt: 3,
  clientes_automaticos: [],
};

function normalizarListaClientesAuto(lista) {
  if (!Array.isArray(lista)) return [];
  return lista.map((c) => normalizarTexto(c)).filter(Boolean);
}

function clienteEhAutomatico(nomeCliente, config) {
  if (!config) return false;
  if (config.modo === 'automatico') return true;
  const alvo = normalizarTexto(nomeCliente);
  if (!alvo) return false;
  return normalizarListaClientesAuto(config.clientes_automaticos).includes(alvo);
}

function combinarCc(...partes) {
  const tokens = [];
  const vistos = new Set();
  for (const p of partes) {
    for (const em of String(p || '').split(/[,;]+/)) {
      const limpo = em.trim();
      const key = limpo.toLowerCase();
      if (limpo && !vistos.has(key)) {
        vistos.add(key);
        tokens.push(limpo);
      }
    }
  }
  return tokens.join(', ');
}

/**
 * Avalia em qual etapa da régua de cobrança uma despesa se encontra.
 * Retorna null quando não deve haver disparo (ex.: recebida, cancelada ou fora das faixas).
 */
export function avaliarEtapaReguaDespesa(despesa, config = CONFIG_REGUA_PADRAO, referencia = new Date()) {
  if (!despesa || despesa.direcao === 'a_pagar') return null;
  if (despesa.status === 'recebido' || despesa.status === 'cancelado') return null;

  const cfg = { ...CONFIG_REGUA_PADRAO, ...(config || {}) };
  const av = avaliarSituacaoDespesa(despesa, referencia);
  if (!av.dataReferencia) return null;

  const diasAntes = Math.max(0, Number(cfg.dias_antes ?? 2));
  const diasApos = Math.max(1, Number(cfg.dias_apos_cobranca ?? 1));
  const escalonamentos = (Array.isArray(cfg.dias_escalonamento) ? cfg.dias_escalonamento : [5, 10])
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n > diasApos)
    .sort((a, b) => b - a);

  if (!av.vencida) {
    if (av.diasAteVencimento !== null && av.diasAteVencimento >= 0 && av.diasAteVencimento <= diasAntes) {
      return {
        etapa: `D-${diasAntes}`,
        label: av.diasAteVencimento === 0 ? 'Vence hoje' : `Lembrete D-${av.diasAteVencimento}`,
        escalonar: false,
        diasAtraso: 0,
      };
    }
    return null;
  }

  // Vencida: checa do maior escalonamento para o menor
  for (const d of escalonamentos) {
    if (av.diasAtraso >= d) {
      return {
        etapa: `D+${d}`,
        label: `Escalonamento D+${d}`,
        escalonar: true,
        diasAtraso: av.diasAtraso,
      };
    }
  }

  if (av.diasAtraso >= diasApos) {
    return {
      etapa: `D+${diasApos}`,
      label: `Cobrança D+${diasApos}`,
      escalonar: false,
      diasAtraso: av.diasAtraso,
    };
  }

  return null;
}

/**
 * Monta os disparos candidatos da régua (despesas + follow-up CLT de homologações)
 * respeitando freio inteligente, histórico recente e modo automático/aprovação.
 */
export function gerarDisparosRegua({
  despesas = [],
  homologacoes = [],
  config = CONFIG_REGUA_PADRAO,
  filaExistente = [],
  cobrancasRecentes = [],
  referencia = new Date(),
} = {}) {
  const cfg = { ...CONFIG_REGUA_PADRAO, ...(config || {}) };
  if (!cfg.ativa) return [];

  const jaNaFilaDesp = new Set(
    (filaExistente || [])
      .filter((f) => f.origem === 'despesa' && f.despesa_id && (f.status === 'pendente' || f.status === 'enviado'))
      .map((f) => `${f.despesa_id}::${f.etapa}`),
  );

  const agoraMs = referencia.getTime();
  const cobrancasHomol24h = new Set(
    (cobrancasRecentes || [])
      .filter((c) => {
        if (!c.contratacao_id) return false;
        const ts = Date.parse(c.enviado_em || c.criado_em || '');
        return !Number.isNaN(ts) && agoraMs - ts < 24 * 3600_000;
      })
      .map((c) => c.contratacao_id),
  );

  const jaPendenteHomol = new Set(
    (filaExistente || [])
      .filter((f) => f.origem === 'homologacao' && f.contratacao_id && f.status === 'pendente')
      .map((f) => f.contratacao_id),
  );

  const disparos = [];

  for (const d of despesas || []) {
    const step = avaliarEtapaReguaDespesa(d, cfg, referencia);
    if (!step) continue;
    if (jaNaFilaDesp.has(`${d.id}::${step.etapa}`)) continue;

    const msg = gerarMensagemCobrancaDespesa(d, referencia);
    const cliente = d.empresa_nome || d.tomador_razao || 'Cliente';
    const cc = step.escalonar
      ? combinarCc(CC_PADRAO_HOMOLOGACAO, cfg.cc_escalonamento)
      : CC_PADRAO_HOMOLOGACAO;
    const assunto = step.escalonar ? `[ESCALONAMENTO ${step.etapa}] ${msg.assunto}` : msg.assunto;
    const para = String(d.contato_email || '').trim();
    const autoEnviar = Boolean(para) && clienteEhAutomatico(cliente, cfg);

    disparos.push({
      origem: 'despesa',
      despesa_id: d.id,
      contratacao_id: null,
      etapa: step.etapa,
      cliente,
      para,
      cc,
      assunto,
      corpo: msg.corpoEmail,
      autoEnviar,
    });
  }

  if (cfg.follow_up_homologacao_ativo) {
    const limiteClt = Math.max(0, Number(cfg.homologacao_dias_clt ?? 3));
    for (const h of homologacoes || []) {
      if (!h || !['pendente', 'apto'].includes(h.status)) continue;
      if (cobrancasHomol24h.has(h.id) || jaPendenteHomol.has(h.id)) continue;
      const prazo = calcularPrazoClt10Dias(h, referencia);
      if (!prazo || prazo.diasRestantesClt > limiteClt) continue;
      const conf = confrontarDocumentosLegais(h.documentos_entregues, h.tipo_contratacao, h);
      if (conf.faltantes.length === 0) continue;

      const email = gerarEmailCobrancaDocs(h);
      const etapa = prazo.vencido ? 'CLT_VENCIDO' : `CLT_D${prazo.diasRestantesClt}`;
      const cliente = h.empresa_nome || 'Homologação';
      const para = '';
      disparos.push({
        origem: 'homologacao',
        despesa_id: null,
        contratacao_id: h.id,
        etapa,
        cliente,
        para,
        cc: combinarCc(CC_PADRAO_HOMOLOGACAO, cfg.cc_escalonamento),
        assunto: email.assunto,
        corpo: email.corpo,
        autoEnviar: false,
      });
    }
  }

  return disparos;
}

export async function carregarConfigReguaBanco() {
  const { data, error } = await supabase
    .from('regua_cobranca_config')
    .select('*')
    .eq('id', 'padrao')
    .maybeSingle();
  if (error) throw error;
  return data ? { ...CONFIG_REGUA_PADRAO, ...data } : { ...CONFIG_REGUA_PADRAO };
}

export async function salvarConfigReguaBanco(patch) {
  const payload = {
    id: 'padrao',
    ativa: Boolean(patch.ativa),
    modo: patch.modo === 'automatico' ? 'automatico' : 'aprovar',
    dias_antes: Math.max(0, Math.min(30, Number(patch.dias_antes) || 0)),
    dias_apos_cobranca: Math.max(1, Math.min(30, Number(patch.dias_apos_cobranca) || 1)),
    dias_escalonamento: Array.isArray(patch.dias_escalonamento)
      ? patch.dias_escalonamento.map((n) => Math.max(1, Number(n) || 5)).filter(Boolean)
      : [5, 10],
    cc_escalonamento: String(patch.cc_escalonamento || '').trim(),
    follow_up_homologacao_ativo: Boolean(patch.follow_up_homologacao_ativo),
    homologacao_dias_clt: Math.max(0, Math.min(10, Number(patch.homologacao_dias_clt) || 3)),
    clientes_automaticos: Array.isArray(patch.clientes_automaticos) ? patch.clientes_automaticos : [],
    atualizado_em: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from('regua_cobranca_config')
    .upsert(payload, { onConflict: 'id' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function listarFilaReguaBanco() {
  const { data, error } = await supabase
    .from('regua_cobranca_fila')
    .select('*')
    .order('criado_em', { ascending: false })
    .limit(200);
  if (error) throw error;
  return data || [];
}

export async function atualizarItemFilaReguaBanco(id, patch) {
  const { data, error } = await supabase
    .from('regua_cobranca_fila')
    .update({ ...patch, atualizado_em: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function enviarItemFilaReguaBanco(item, overrides = {}) {
  const para = String(overrides.para ?? item.para ?? '').trim();
  const cc = String(overrides.cc ?? item.cc ?? '').trim();
  const assunto = String(overrides.assunto ?? item.assunto ?? '').trim();
  const corpo = String(overrides.corpo ?? item.corpo ?? '').trim();

  if (!para) {
    throw new Error('Informe o e-mail do destinatário antes de enviar.');
  }

  try {
    if (item.origem === 'despesa' && item.despesa_id) {
      await enviarCobrancaDespesaEmail({
        despesaIds: [item.despesa_id],
        para,
        cc,
        assunto,
        corpo,
      });
    } else {
      await enviarEmailHomologacaoDireto({
        contratacaoIds: item.contratacao_id ? [item.contratacao_id] : [],
        para,
        cc,
        assunto,
        corpo,
        tipo: 'regua_cobranca',
      });
    }

    return await atualizarItemFilaReguaBanco(item.id, {
      para,
      cc,
      assunto,
      corpo,
      status: 'enviado',
      erro: null,
      enviado_em: new Date().toISOString(),
    });
  } catch (err) {
    await atualizarItemFilaReguaBanco(item.id, {
      status: 'erro',
      erro: err instanceof Error ? err.message.slice(0, 300) : 'Falha ao enviar',
    }).catch(() => {});
    throw err;
  }
}

export async function executarReguaAgoraBanco() {
  const { data, error } = await supabase.functions.invoke('sincronizar-homologacoes-cron', {
    body: { modo: 'regua_cobranca' },
  });
  if (error) throw new Error(error.message || 'Falha ao executar a régua.');
  if (data?.erro) throw new Error(data.erro);
  return data;
}
