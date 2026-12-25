import {
  calcularPrazoClt10Dias,
  confrontarDocumentosLegais,
  filtrarProximasHomologacoes,
} from './homologacao';
import { avaliarSituacaoDespesa } from './despesas';
import { formatarDataBr, formatarMoeda } from './mandabem';

function isoHojeLocal(referencia = new Date()) {
  const y = referencia.getFullYear();
  const m = String(referencia.getMonth() + 1).padStart(2, '0');
  const d = String(referencia.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function diasAteIso(iso, referencia = new Date()) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(String(iso))) return null;
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  const alvo = Date.UTC(y, m - 1, d);
  const hoje = Date.UTC(referencia.getFullYear(), referencia.getMonth(), referencia.getDate());
  return Math.round((alvo - hoje) / 86400_000);
}

/**
 * Consolida pendências críticas, urgentes e de atenção de todos os módulos
 * em uma fila única de decisões ("Meu Dia").
 */
export function montarFilaMeuDia({
  homologacoes = [],
  exames = [],
  despesas = [],
  pedidosPendentes = 0,
  referencia = new Date(),
} = {}) {
  const itens = [];
  const homolEmitidos = new Set();

  // 1) Homologações: prazo CLT 10d e agenda hoje/amanhã
  const homolAtivas = (homologacoes || []).filter((h) => h && h.status !== 'cancelado');
  const homolAbertas = homolAtivas.filter((h) => h.status === 'pendente' || h.status === 'apto');

  for (const h of homolAbertas) {
    const prazo = calcularPrazoClt10Dias(h, referencia);
    if (!prazo) continue;
    if (!prazo.vencido && prazo.diasRestantesClt > 2) continue;

    const conf = confrontarDocumentosLegais(h.documentos_entregues, h.tipo_contratacao, h);
    const critico = prazo.vencido || prazo.diasRestantesClt === 0;
    const diasAtraso = prazo.vencido ? Math.abs(prazo.diasRestantesClt) : 0;

    itens.push({
      id: `homol-clt-${h.id}`,
      tipo: 'homologacao_clt',
      prioridade: critico ? 1 : 2,
      titulo: h.candidato_nome || 'Colaborador',
      subtitulo: [
        h.empresa_nome || null,
        h.tipo_contratacao || null,
        conf.faltantes.length > 0 ? `Faltam ${conf.faltantes.length} doc(s)` : 'Docs completos',
      ].filter(Boolean).join(' · '),
      badge: prazo.vencido
        ? `CLT vencido (${diasAtraso}d)`
        : prazo.diasRestantesClt === 0
          ? 'CLT vence hoje'
          : `CLT em ${prazo.diasRestantesClt}d`,
      meta: prazo.dataLimiteClt ? `Limite legal: ${formatarDataBr(prazo.dataLimiteClt)}` : '',
      rota: `/contratacoes?abrir=${encodeURIComponent(h.id)}`,
      ordenacao: prazo.diasRestantesClt,
      valorOrdenacao: 0,
      registro: h,
    });
    homolEmitidos.add(h.id);
  }

  const proximas = filtrarProximasHomologacoes(homolAtivas, referencia, 1);
  for (const h of proximas) {
    if (homolEmitidos.has(h.id)) continue;
    const conf = confrontarDocumentosLegais(h.documentos_entregues, h.tipo_contratacao, h);
    itens.push({
      id: `homol-agenda-${h.id}`,
      tipo: 'homologacao_agenda',
      prioridade: 2,
      titulo: h.candidato_nome || 'Colaborador',
      subtitulo: [
        h.empresa_nome || null,
        h.local_homologacao || (h.status === 'remoto' ? 'Teams / Remota' : null),
        conf.faltantes.length > 0 ? `Faltam ${conf.faltantes.length} doc(s)` : 'Pronto',
      ].filter(Boolean).join(' · '),
      badge: h.diasAte === 0 ? 'Homologação hoje' : 'Homologação amanhã',
      meta: h.data_homologacao ? formatarDataBr(h.data_homologacao) : '',
      rota: `/contratacoes?abrir=${encodeURIComponent(h.id)}`,
      ordenacao: h.diasAte ?? 1,
      valorOrdenacao: 0,
      registro: h,
    });
  }

  // 2) Despesas a receber: vencidas (p1) e vencendo em até 3 dias (p2)
  const despVencidas = [];
  const despBreve = [];

  for (const d of despesas || []) {
    if (!d || d.direcao === 'a_pagar') continue;
    if (d.status === 'recebido' || d.status === 'cancelado') continue;
    const av = avaliarSituacaoDespesa(d, referencia);
    const valor = Number(d.valor) || 0;
    const doc = d.numero_documento ? `Doc. ${d.numero_documento}` : '';

    if (av.vencida) {
      despVencidas.push({
        id: `desp-venc-${d.id}`,
        tipo: 'despesa_vencida',
        prioridade: 1,
        titulo: d.titulo || 'Despesa a receber',
        subtitulo: [d.empresa_nome || d.tomador_razao || null, doc || null, formatarMoeda(valor)]
          .filter(Boolean)
          .join(' · '),
        badge: `Atraso ${av.diasAtraso}d`,
        meta: av.dataReferencia ? `Venceu ${formatarDataBr(av.dataReferencia)}` : '',
        rota: `/despesas?abrir=${encodeURIComponent(d.id)}`,
        ordenacao: -av.diasAtraso,
        valorOrdenacao: valor,
        registro: d,
      });
    } else if (av.diasAteVencimento !== null && av.diasAteVencimento >= 0 && av.diasAteVencimento <= 3) {
      despBreve.push({
        id: `desp-breve-${d.id}`,
        tipo: 'despesa_vence_breve',
        prioridade: 2,
        titulo: d.titulo || 'Despesa a receber',
        subtitulo: [d.empresa_nome || d.tomador_razao || null, doc || null, formatarMoeda(valor)]
          .filter(Boolean)
          .join(' · '),
        badge: av.diasAteVencimento === 0 ? 'Vence hoje' : `Vence em ${av.diasAteVencimento}d`,
        meta: av.dataReferencia ? `Previsão: ${formatarDataBr(av.dataReferencia)}` : '',
        rota: `/despesas?abrir=${encodeURIComponent(d.id)}`,
        ordenacao: av.diasAteVencimento,
        valorOrdenacao: valor,
        registro: d,
      });
    }
  }

  despVencidas.sort((a, b) => {
    if (a.ordenacao !== b.ordenacao) return a.ordenacao - b.ordenacao;
    return b.valorOrdenacao - a.valorOrdenacao;
  });
  despBreve.sort((a, b) => {
    if (a.ordenacao !== b.ordenacao) return a.ordenacao - b.ordenacao;
    return b.valorOrdenacao - a.valorOrdenacao;
  });

  itens.push(...despVencidas, ...despBreve);

  // 3) Pedidos de carta pendentes (1 card consolidado)
  const qtdPedidos = Number(pedidosPendentes) || 0;
  if (qtdPedidos > 0) {
    itens.push({
      id: 'pedidos-carta-pendentes',
      tipo: 'pedidos_carta',
      prioridade: 2,
      titulo: `${qtdPedidos} pedido(s) de carta aguardando revisão`,
      subtitulo: 'Solicitações enviadas pelos supervisores no portal /pedir',
      badge: 'Fila de cartas',
      meta: `Posição em ${formatarDataBr(isoHojeLocal(referencia))}`,
      rota: '/solicitacoes',
      ordenacao: 0,
      valorOrdenacao: qtdPedidos,
      registro: { count: qtdPedidos },
    });
  }

  // 4) Exames ASO em aberto
  const statusAbertos = new Set(['solicitar', 'encaminhado', 'agendado', 'faltou']);
  for (const ex of exames || []) {
    if (!ex || !statusAbertos.has(ex.status)) continue;
    const diasAg = diasAteIso(ex.data_agendamento, referencia);
    const urgente = ex.status === 'faltou' || (diasAg !== null && diasAg <= 1);
    const badge = ex.status === 'faltou'
      ? 'ASO faltou'
      : diasAg === 0
        ? 'ASO hoje'
        : diasAg === 1
          ? 'ASO amanhã'
          : ex.status === 'agendado'
            ? 'ASO agendado'
            : ex.status === 'encaminhado'
              ? 'ASO encaminhado'
              : 'Solicitar ASO';

    itens.push({
      id: `exame-aso-${ex.id}`,
      tipo: 'exame_aso',
      prioridade: urgente ? 2 : 3,
      titulo: ex.colaborador_nome || 'Colaborador',
      subtitulo: [
        ex.empresa_nome || null,
        `ASO ${ex.tipo_exame || 'Demissional'}`,
        ex.clinica_nome || null,
      ].filter(Boolean).join(' · '),
      badge,
      meta: ex.data_agendamento
        ? `${formatarDataBr(ex.data_agendamento)}${ex.horario ? ` às ${ex.horario}` : ''}`
        : 'Sem agendamento',
      rota: `/contratacoes?fila=exames&exame=${encodeURIComponent(ex.id)}`,
      ordenacao: ex.status === 'faltou' ? -10 : (diasAg ?? 99),
      valorOrdenacao: 0,
      registro: ex,
    });
  }

  // Ordenação final: prioridade asc, depois urgência interna e valor desc
  const rankTipo = {
    homologacao_clt: 1,
    despesa_vencida: 2,
    homologacao_agenda: 3,
    despesa_vence_breve: 4,
    pedidos_carta: 5,
    exame_aso: 6,
  };

  itens.sort((a, b) => {
    if (a.prioridade !== b.prioridade) return a.prioridade - b.prioridade;
    if (a.tipo === 'despesa_vencida' && b.tipo === 'despesa_vencida') {
      if (a.ordenacao !== b.ordenacao) return a.ordenacao - b.ordenacao;
      return b.valorOrdenacao - a.valorOrdenacao;
    }
    if (a.tipo === b.tipo) {
      if (a.ordenacao !== b.ordenacao) return a.ordenacao - b.ordenacao;
      return b.valorOrdenacao - a.valorOrdenacao;
    }
    return (rankTipo[a.tipo] ?? 9) - (rankTipo[b.tipo] ?? 9);
  });

  const criticos = itens.filter((i) => i.prioridade === 1).length;
  const urgentes = itens.filter((i) => i.prioridade === 2).length;
  const atencao = itens.filter((i) => i.prioridade === 3).length;

  return {
    itens,
    contadores: {
      criticos,
      urgentes,
      atencao,
      total: itens.length,
    },
  };
}
