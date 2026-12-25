import { calcularPrazoClt10Dias, extrairDadosFuncionario } from './homologacao';
import { avaliarSituacaoDespesa } from './despesas';
import { normalizarTexto } from './mandabem';

function parseIsoUtc(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(String(iso))) return null;
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function nomeCorresponde(alvo, empresaNomeNorm) {
  const n = normalizarTexto(alvo);
  if (!n || !empresaNomeNorm) return false;
  if (n === empresaNomeNorm) return true;
  if (empresaNomeNorm.length >= 4 && n.includes(empresaNomeNorm)) return true;
  if (n.length >= 4 && empresaNomeNorm.includes(n)) return true;
  return false;
}

/**
 * Calcula o prazo médio real de pagamento (data_recebimento - data_vencimento)
 * para despesas `a_receber` liquidadas.
 */
export function calcularPrazoMedioPagamento(despesas = []) {
  const diffs = [];
  for (const d of despesas || []) {
    if (!d || d.direcao === 'a_pagar' || d.status !== 'recebido') continue;
    const msRec = parseIsoUtc(d.data_recebimento);
    const msVenc = parseIsoUtc(d.data_vencimento);
    if (msRec === null || msVenc === null) continue;
    diffs.push(Math.round((msRec - msVenc) / 86400_000));
  }

  if (diffs.length === 0) {
    return {
      mediaDias: null,
      amostra: 0,
      status: 'sem_dados',
      resumoTexto: 'Sem pagamentos liquidados com vencimento para cálculo',
    };
  }

  const mediaDias = Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length);
  if (mediaDias < 0) {
    return {
      mediaDias,
      amostra: diffs.length,
      status: 'antecipado',
      resumoTexto: `Paga em média ${Math.abs(mediaDias)} dia(s) antes do vencimento`,
    };
  }
  if (mediaDias <= 2) {
    return {
      mediaDias,
      amostra: diffs.length,
      status: 'no_prazo',
      resumoTexto: mediaDias === 0
        ? 'Paga em média no vencimento'
        : `Paga em média com ${mediaDias} dia(s) após o vencimento (no prazo)`,
    };
  }
  return {
    mediaDias,
    amostra: diffs.length,
    status: 'atrasado',
    resumoTexto: `Paga em média com ${mediaDias} dia(s) de atraso`,
  };
}

/**
 * Consolida a visão 360º de um cliente (empresa) cruzando pessoas, homologações,
 * exames ASO, ativos em estoque, solicitações de Correios e financeiro.
 */
export function montarDossieCliente360(
  empresa,
  {
    funcionarios = [],
    homologacoes = [],
    exames = [],
    estoque = [],
    despesas = [],
    solicitacoesCorreios = [],
    referencia = new Date(),
  } = {},
) {
  const empId = empresa?.id || null;
  const empNorm = normalizarTexto(empresa?.nome || '');

  const funcsEmpresa = (funcionarios || []).filter((f) => {
    if (!f) return false;
    if (empId && f.empresa_id === empId) return true;
    const d = extrairDadosFuncionario(f);
    return nomeCorresponde(d.empresaCdc, empNorm);
  });
  const promotoresAtivos = funcsEmpresa.filter((f) => !extrairDadosFuncionario(f).desligado);
  const promotoresNomes = new Set(funcsEmpresa.map((f) => normalizarTexto(f.nome)).filter(Boolean));

  const homolEmpresa = (homologacoes || []).filter((h) => {
    if (!h || h.status === 'cancelado') return false;
    if (empId && h.empresa_id === empId) return true;
    return nomeCorresponde(h.empresa_nome, empNorm);
  });
  const homolAbertas = homolEmpresa.filter((h) => h.status === 'pendente' || h.status === 'apto');
  const homolCriticas = homolAbertas.filter((h) => {
    const p = calcularPrazoClt10Dias(h, referencia);
    return p && (p.vencido || p.urgente);
  });

  const examesEmpresa = (exames || []).filter((ex) => {
    if (!ex) return false;
    if (empId && ex.empresa_id === empId) return true;
    return nomeCorresponde(ex.empresa_nome, empNorm);
  });
  const examesAbertos = examesEmpresa.filter((ex) =>
    ['solicitar', 'encaminhado', 'agendado', 'faltou'].includes(ex.status),
  );

  const estoqueEmpresa = (estoque || []).filter((it) => {
    if (!it) return false;
    if (String(it.tipoAssociacao || '').trim().toUpperCase() === 'ESTOQUE') return false;
    if (nomeCorresponde(it.empresa, empNorm)) return true;
    const assocNorm = normalizarTexto(it.nomeAssociacao || '');
    return assocNorm && promotoresNomes.has(assocNorm);
  });

  const correiosEmpresa = (solicitacoesCorreios || []).filter((sc) => {
    const pNorm = normalizarTexto(sc?.promotor_nome || '');
    return pNorm && promotoresNomes.has(pNorm);
  });

  const despEmpresa = (despesas || []).filter((d) => {
    if (!d || d.status === 'cancelado' || d.direcao === 'a_pagar') return false;
    return nomeCorresponde(d.empresa_nome, empNorm) || nomeCorresponde(d.tomador_razao, empNorm);
  });

  let faturado = 0;
  let recebido = 0;
  let emAtraso = 0;
  let emAberto = 0;
  for (const d of despEmpresa) {
    const val = Number(d.valor) || 0;
    faturado += val;
    if (d.status === 'recebido') {
      recebido += Number(d.valor_recebido) || val;
    } else {
      emAberto += val;
      if (avaliarSituacaoDespesa(d, referencia).vencida) {
        emAtraso += val;
      }
    }
  }

  const prazoMedio = calcularPrazoMedioPagamento(despEmpresa);

  return {
    empresa,
    pessoas: {
      total: funcsEmpresa.length,
      ativos: promotoresAtivos.length,
      lista: promotoresAtivos.slice(0, 10),
    },
    homologacoes: {
      total: homolEmpresa.length,
      abertas: homolAbertas.length,
      criticas: homolCriticas.length,
      lista: homolAbertas.slice(0, 8),
    },
    exames: {
      total: examesEmpresa.length,
      abertos: examesAbertos.length,
    },
    estoque: {
      totalItens: estoqueEmpresa.length,
      lista: estoqueEmpresa.slice(0, 12),
    },
    correios: {
      totalSolicitacoes: correiosEmpresa.length,
    },
    financeiro: {
      faturado,
      recebido,
      emAberto,
      emAtraso,
      qtdLancamentos: despEmpresa.length,
      prazoMedio,
      ultimas: despEmpresa.slice(0, 8),
    },
  };
}
