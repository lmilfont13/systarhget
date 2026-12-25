import { useState, useEffect, useMemo, useDeferredValue } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FileText, Users, Building2, Search, BarChart3, CalendarDays,
  FileSignature, ArrowUpRight, AlertTriangle, ClipboardCheck, Clock, Wallet,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { listarFuncionarios, listarEmpresas } from '../lib/dados';
import {
  calcularPrazoClt10Dias,
  filtrarProximasHomologacoes,
  listarContratacoesBanco,
  listarExamesBanco,
} from '../lib/homologacao';
import { calcularResumoDespesas, listarDespesasBanco, salvarDespesaBanco } from '../lib/despesas';
import { contarPendentes } from '../lib/pedidos';
import { montarFilaMeuDia } from '../lib/meuDia';
import { toast } from 'sonner';
import MesaMeuDia from '../components/MesaMeuDia';
import { formatarDataBr, formatarMoeda } from '../lib/mandabem';
import { teclaMod, abrirBuscaRapida } from '../lib/atalhos';
import { cn } from '../lib/cn';
import { useContagem } from '../lib/useContagem';
import { PageHeader, Panel, Button, Skeleton, EmptyState } from '../components/ui';


const normalizar = (str) =>
  String(str || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const fmt = new Intl.NumberFormat('pt-BR');
const DIAS_GRAFICO = 30;
const fmtDia = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });
const chaveDia = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function Stat({ label, value, hint, loading, tone = 'default', to, className, ordem = 0 }) {
  const Comp = to ? Link : 'div';
  const contado = useContagem(loading ? 0 : value);
  return (
    <Comp
      to={to}
      className={cn(
        'panel surgir flex flex-col gap-2 p-5',
        to && 'hover:border-slate-300',
        className,
      )}
      style={{ '--atraso': `${ordem * 70}ms` }}
    >
      <p className="text-sm text-slate-500">{label}</p>
      {loading ? (
        <Skeleton className="h-8 w-16" />
      ) : (
        <p className={cn('text-[2rem] font-semibold leading-none tracking-tight tabular-nums', tone === 'alert' && value > 0 ? 'text-signal-600' : 'text-ink')}>
          {fmt.format(contado)}
        </p>
      )}
      {hint && <p className="text-xs text-slate-400">{hint}</p>}
    </Comp>
  );
}

function Bar({ label, value, total, muted, ordem = 0 }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div className="grid grid-cols-[minmax(0,10rem)_1fr_4.5rem] items-center gap-4">
      <p className={cn('truncate text-sm', muted ? 'text-slate-400' : 'text-slate-700')} title={label}>{label}</p>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
        <div
          className={cn('crescer-x h-full rounded-full transition-[width] duration-700 ease-out', muted ? 'bg-slate-300' : 'bg-brand-500')}
          style={{ width: `${pct}%`, '--atraso': `${250 + ordem * 60}ms` }}
        />
      </div>
      <p className="text-right text-sm tabular-nums">
        <span className="font-medium text-ink">{fmt.format(value)}</span>
        <span className="ml-1.5 text-slate-400">{pct}%</span>
      </p>
    </div>
  );
}

const ATALHOS = [
  { to: '/documentos', icon: FileText, label: 'Gerar documentos', desc: 'Cartas e notas em PDF, uma a uma ou em lote' },
  { to: '/contratacoes', icon: ClipboardCheck, label: 'Contratações / Homologações', desc: 'E-mails IMAP, prazos CLT 10d e cobranças' },
  { to: '/despesas', icon: Wallet, label: 'Controle de Despesas', desc: 'Lançados, programados, recebidos e cobrança de atrasos' },
  { to: '/funcionarios', icon: Users, label: 'Funcionários', desc: 'Cadastro e vínculo com empresas' },
  { to: '/templates', icon: FileSignature, label: 'Templates', desc: 'Modelos de PDF e posição dos campos' },
  { to: '/empresas', icon: Building2, label: 'Empresas', desc: 'Agências, clientes e carimbos' },
];

export default function Dashboard() {
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [totalTemplates, setTotalTemplates] = useState(0);
  const [totalDocsGerados, setTotalDocsGerados] = useState(0);
  const [funcionarios, setFuncionarios] = useState([]);
  const [empresas, setEmpresas] = useState([]);
  const [cartasRecentes, setCartasRecentes] = useState([]);
  const [homologacoes, setHomologacoes] = useState([]);
  const [exames, setExames] = useState([]);
  const [despesas, setDespesas] = useState([]);
  const [pedidosPendentes, setPedidosPendentes] = useState(0);
  const [baixandoDespesaId, setBaixandoDespesaId] = useState(null);
  const [dashSearch, setDashSearch] = useState('');
  const deferredSearch = useDeferredValue(dashSearch);

  useEffect(() => {
    let cancelled = false;
    async function loadData() {
      try {
        const inicio = new Date();
        inicio.setDate(inicio.getDate() - DIAS_GRAFICO);
        const [fData, pData, eData, cData, rData, hData, exData, despData, pedPendentes] = await Promise.all([
          // Mesmo cache das outras telas: voltar ao Painel é imediato
          listarFuncionarios().then((data) => ({ data })),
          supabase.from('pdf_templates').select('id', { count: 'exact', head: true }),
          listarEmpresas().then((data) => ({ data })),
          supabase.from('cartas_geradas').select('id', { count: 'exact', head: true }),
          supabase.from('cartas_geradas').select('criado_em').gte('criado_em', inicio.toISOString()),
          listarContratacoesBanco().catch(() => []),
          listarExamesBanco().catch(() => []),
          listarDespesasBanco().catch(() => []),
          contarPendentes().catch(() => 0),
        ]);
        if (cancelled) return;
        const firstError = [fData, pData, eData, cData, rData].find((r) => r.error)?.error;
        if (firstError) throw firstError;
        setFuncionarios(fData.data || []);
        setTotalTemplates(pData.count || 0);
        setEmpresas(eData.data || []);
        setTotalDocsGerados(cData.count || 0);
        setCartasRecentes(rData.data || []);
        setHomologacoes(hData || []);
        setExames(exData || []);
        setDespesas(despData || []);
        setPedidosPendentes(pedPendentes || 0);
      } catch (error) {
        console.error('Erro ao carregar dashboard:', error);
        if (!cancelled) setLoadError('Não foi possível carregar os dados. Verifique a conexão e recarregue a página.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    loadData();
    return () => { cancelled = true; };
  }, []);

  // Cálculos derivados memorizados: não refazem a cada tecla digitada na busca
  const enriched = useMemo(
    () =>
      funcionarios
        .map((f) => ({ ...f, _busca: normalizar(`${f.nome} ${f.dados_extras?.CPF ?? ''} ${f.dados_extras?.Empresa ?? ''} ${f.cargo ?? ''}`) }))
        .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR')),
    [funcionarios],
  );

  const total = enriched.length;
  const semEmpresa = useMemo(() => enriched.filter((f) => !f.empresa_id).length, [enriched]);


  const porEmpresa = useMemo(() => {
    const counts = new Map();
    for (const f of enriched) if (f.empresa_id) counts.set(f.empresa_id, (counts.get(f.empresa_id) || 0) + 1);
    return empresas
      .map((emp) => ({ id: emp.id, nome: emp.nome, total: counts.get(emp.id) || 0 }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [empresas, enriched]);

  const filtrados = useMemo(() => {
    const q = normalizar(deferredSearch);
    return q ? enriched.filter((f) => f._busca.includes(q)) : enriched;
  }, [enriched, deferredSearch]);

  const emissoes = useMemo(() => {
    const dias = [];
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    for (let i = DIAS_GRAFICO - 1; i >= 0; i--) {
      const d = new Date(hoje);
      d.setDate(hoje.getDate() - i);
      dias.push({ chave: chaveDia(d), data: d, total: 0 });
    }
    const porChave = new Map(dias.map((d) => [d.chave, d]));
    for (const c of cartasRecentes) {
      const dia = porChave.get(chaveDia(new Date(c.criado_em)));
      if (dia) dia.total += 1;
    }
    return dias;
  }, [cartasRecentes]);
  const totalPeriodo = emissoes.reduce((acc, d) => acc + d.total, 0);
  const maxDia = Math.max(1, ...emissoes.map((d) => d.total));

  const resumoHomolog = useMemo(() => {
    const ativos = homologacoes.filter((h) => h.status !== 'cancelado');
    const proximas = filtrarProximasHomologacoes(ativos, new Date(), 7);
    const pendentes = ativos.filter((h) => h.status === 'pendente' || h.status === 'apto');
    const ressalvas = ativos.filter((h) => String(h.ressalva_pos_homologacao || '').trim().length > 0);
    const alertasClt = pendentes
      .map((h) => ({ item: h, prazo: calcularPrazoClt10Dias(h) }))
      .filter((x) => x.prazo && (x.prazo.vencido || x.prazo.urgente))
      .sort((a, b) => a.prazo.diasRestantesClt - b.prazo.diasRestantesClt);
    const examesAbertos = exames.filter((e) =>
      ['solicitar', 'encaminhado', 'agendado', 'faltou'].includes(e.status),
    ).length;
    return { proximas, pendentes: pendentes.length, ressalvas: ressalvas.length, alertasClt, examesAbertos };
  }, [homologacoes, exames]);

  const resumoDespesas = calcularResumoDespesas(despesas.filter((d) => d.direcao !== 'a_pagar'));
  const filaMeuDia = montarFilaMeuDia({
    homologacoes,
    exames,
    despesas,
    pedidosPendentes,
  });

  async function darBaixaDespesaRapida(despesa) {
    if (!despesa?.id) return;
    setBaixandoDespesaId(despesa.id);
    const agora = new Date();
    const hoje = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
    try {
      const atualizada = await salvarDespesaBanco({
        ...despesa,
        status: 'recebido',
        data_recebimento: hoje,
        valor_recebido: Number(despesa.valor_recebido) > 0 ? despesa.valor_recebido : despesa.valor,
      });
      setDespesas((prev) => prev.map((d) => (d.id === atualizada.id ? atualizada : d)));
      toast.success(`Baixa registrada: ${despesa.titulo}`);
    } catch (err) {
      toast.error(err.message || 'Não consegui registrar a baixa da despesa.');
    } finally {
      setBaixandoDespesaId(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="Painel"
        description="Quem está cadastrado, onde está alocado e o que foi emitido no último mês."
        actions={
          <Button as={Link} to="/funcionarios" variant="secondary">
            <Users className="h-4 w-4" aria-hidden="true" />
            Ver funcionários
          </Button>
        }
      />

      {loadError && (
        <div role="alert" className="mb-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {loadError}
        </div>
      )}

      {/* Indicadores */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <Stat ordem={0} label="Promotores" value={total} loading={isLoading} to="/funcionarios" />
        <Stat ordem={1} label="Empresas" value={empresas.length} loading={isLoading} to="/empresas" />
        <Stat ordem={2} label="Templates" value={totalTemplates} loading={isLoading} to="/templates" />
        <Stat ordem={3} label="Documentos emitidos" value={totalDocsGerados} loading={isLoading} to="/historico" />
        <Stat
          ordem={4}
          label="Sem empresa"
          value={semEmpresa}
          loading={isLoading}
          tone="alert"
          hint={!isLoading && semEmpresa > 0 ? 'Precisam de vínculo' : undefined}
          to="/funcionarios"
          className="col-span-2 lg:col-span-1"
        />
      </div>

      {/* Mesa de Decisões — Meu Dia */}
      {!isLoading && (
        <MesaMeuDia
          fila={filaMeuDia}
          onDarBaixaDespesa={darBaixaDespesaRapida}
          baixandoId={baixandoDespesaId}
        />
      )}

      {/* Homologações & Prazos CLT */}
      {!isLoading && (
        <Panel
          title="Homologações & Prazos CLT"
          icon={ClipboardCheck}
          className="mt-6"
          actions={
            <div className="flex items-center gap-2">
              {resumoHomolog.examesAbertos > 0 && (
                <Link
                  to="/contratacoes?fila=exames&examesStatus=abertos"
                  className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 ring-1 ring-inset ring-sky-200 hover:bg-sky-100"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                  {resumoHomolog.examesAbertos} ASO em aberto
                </Link>
              )}
              <Button as={Link} to="/contratacoes?aba=atencao" size="sm" variant="secondary">
                Abrir módulo
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          }
          bodyClassName="p-5"
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Link to="/contratacoes?aba=atencao&proximas=1" className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 hover:border-indigo-300">
              <p className="text-xs font-medium text-indigo-800">Próximas (7d)</p>
              <p className="mt-1 text-2xl font-semibold text-indigo-950 tabular-nums">{resumoHomolog.proximas.length}</p>
            </Link>
            <Link to="/contratacoes?aba=atencao&urgente=1" className="rounded-lg border border-rose-200 bg-rose-50/70 p-3 hover:border-rose-300">
              <p className="text-xs font-medium text-rose-800">CLT 10d urgente/vencido</p>
              <p className="mt-1 text-2xl font-semibold text-rose-900 tabular-nums">{resumoHomolog.alertasClt.length}</p>
            </Link>
            <Link to="/contratacoes?aba=atencao" className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 hover:border-amber-300">
              <p className="text-xs font-medium text-amber-800">Pendências abertas</p>
              <p className="mt-1 text-2xl font-semibold text-amber-900 tabular-nums">{resumoHomolog.pendentes}</p>
            </Link>
            <Link to="/contratacoes?aba=atencao" className="rounded-lg border border-slate-200 bg-slate-50 p-3 hover:border-slate-300">
              <p className="text-xs font-medium text-slate-700">Ressalvas abertas</p>
              <p className="mt-1 text-2xl font-semibold text-ink tabular-nums">{resumoHomolog.ressalvas}</p>
            </Link>
          </div>

          {(resumoHomolog.alertasClt.length > 0 || resumoHomolog.proximas.length > 0) && (
            <div className="mt-4 divide-y divide-line-soft rounded-lg border border-line-soft">
              {resumoHomolog.alertasClt.slice(0, 4).map(({ item, prazo }) => (
                <Link
                  key={`clt-${item.id}`}
                  to={`/contratacoes?abrir=${encodeURIComponent(item.id)}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs hover:bg-slate-50"
                >
                  <span className="inline-flex items-center gap-2 font-medium text-ink">
                    <Clock className="h-3.5 w-3.5 text-rose-600" />
                    {item.candidato_nome}
                    {item.empresa_nome && <span className="text-slate-400">({item.empresa_nome})</span>}
                  </span>
                  <span className={`rounded px-2 py-0.5 font-semibold ${prazo.vencido ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-900'}`}>
                    {prazo.vencido
                      ? `CLT 10d vencido (${formatarDataBr(prazo.dataLimiteClt)})`
                      : `CLT 10d: ${prazo.diasRestantesClt === 0 ? 'vence hoje' : `${prazo.diasRestantesClt}d`}`}
                  </span>
                </Link>
              ))}
              {resumoHomolog.proximas.slice(0, 4).map((h) => (
                <Link
                  key={`prox-${h.id}`}
                  to={`/contratacoes?abrir=${encodeURIComponent(h.id)}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs hover:bg-slate-50"
                >
                  <span className="inline-flex items-center gap-2 font-medium text-ink">
                    <CalendarDays className="h-3.5 w-3.5 text-indigo-600" />
                    {h.candidato_nome}
                    {h.empresa_nome && <span className="text-slate-400">({h.empresa_nome})</span>}
                  </span>
                  <span className="rounded bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-800">
                    {h.diasAte === 0 ? 'Hoje' : h.diasAte === 1 ? 'Amanhã' : formatarDataBr(h.data_homologacao)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Panel>
      )}

      {/* Controle de Despesas */}
      {!isLoading && (
        <Panel
          title="Controle de Despesas (A receber)"
          icon={Wallet}
          className="mt-6"
          actions={
            <Button as={Link} to="/despesas" size="sm" variant="secondary">
              Abrir Despesas
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          }
          bodyClassName="p-5"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Link
              to="/despesas?filtro=vencidas"
              className="rounded-lg border border-rose-200 bg-rose-50/70 p-3.5 hover:border-rose-300"
            >
              <p className="text-xs font-medium text-rose-800">Em atraso</p>
              <p className="mt-1 text-2xl font-semibold text-rose-900 tabular-nums">
                {formatarMoeda(resumoDespesas.vencido)}
              </p>
              <p className="mt-0.5 text-[11px] text-rose-700 tabular-nums">
                {resumoDespesas.qtdVencido} item(ns)
              </p>
            </Link>
            <Link
              to="/despesas?filtro=vence_7d"
              className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 hover:border-amber-300"
            >
              <p className="text-xs font-medium text-amber-800">A vencer (7d)</p>
              <p className="mt-1 text-2xl font-semibold text-amber-900 tabular-nums">
                {formatarMoeda(resumoDespesas.vence7d)}
              </p>
              <p className="mt-0.5 text-[11px] text-amber-700 tabular-nums">
                {resumoDespesas.qtdVence7d} item(ns)
              </p>
            </Link>
            <Link
              to="/despesas?filtro=recebido"
              className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5 hover:border-emerald-300"
            >
              <p className="text-xs font-medium text-emerald-800">
                Recebido ({resumoDespesas.taxaRecebimentoPct}%)
              </p>
              <p className="mt-1 text-2xl font-semibold text-emerald-950 tabular-nums">
                {formatarMoeda(resumoDespesas.recebido)}
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-700 tabular-nums">
                {resumoDespesas.qtdRecebido} item(ns)
              </p>
            </Link>
          </div>
        </Panel>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* Por empresa */}
        <Panel title="Promotores por empresa" icon={BarChart3} className="lg:col-span-3" bodyClassName="space-y-4 p-5">
          {isLoading ? (
            [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-5" />)
          ) : porEmpresa.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="Nenhuma empresa cadastrada"
              description="Cadastre uma empresa para vincular os promotores."
              action={<Button as={Link} to="/empresas" size="sm">Cadastrar empresa</Button>}
            />
          ) : (
            <>
              {porEmpresa.map((emp, i) => <Bar key={emp.id} ordem={i} label={emp.nome} value={emp.total} total={total} />)}
              {semEmpresa > 0 && (
                <div className="border-t border-line-soft pt-4">
                  <Bar label="Sem vínculo" value={semEmpresa} total={total} muted ordem={porEmpresa.length} />
                </div>
              )}
            </>
          )}
        </Panel>

        {/* Emissões */}
        <Panel
          title="Documentos emitidos"
          icon={CalendarDays}
          meta={!isLoading && `${fmt.format(totalPeriodo)} nos últimos ${DIAS_GRAFICO} dias`}
          className="lg:col-span-2"
          bodyClassName="flex flex-col justify-end p-5"
        >
          {isLoading ? (
            <Skeleton className="h-36" />
          ) : totalPeriodo === 0 ? (
            <EmptyState
              icon={FileText}
              title="Nenhum documento no período"
              description="As cartas emitidas aparecem aqui, dia a dia."
              action={<Button as={Link} to="/documentos" size="sm">Gerar documento</Button>}
              className="py-6"
            />
          ) : (
            <figure>
              <div className="flex h-36 items-end gap-[3px]" role="img" aria-label={`${totalPeriodo} documentos emitidos nos últimos ${DIAS_GRAFICO} dias`}>
                {emissoes.map((d, i) => (
                  <div key={d.chave} className="group relative flex h-full flex-1 items-end">
                    <div
                      className={cn('crescer-y w-full rounded-t-[3px] transition-colors', d.total > 0 ? 'bg-brand-500 group-hover:bg-brand-700' : 'bg-slate-100')}
                      style={{ height: d.total > 0 ? `${Math.max(6, (d.total / maxDia) * 100)}%` : '3px', '--atraso': `${300 + i * 18}ms` }}
                    />
                    <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs text-white group-hover:block">
                      {fmtDia.format(d.data)}: {d.total}
                    </span>
                  </div>
                ))}
              </div>
              <figcaption className="mt-2 flex justify-between text-xs text-slate-400">
                <span>{fmtDia.format(emissoes[0].data)}</span>
                <span>Hoje</span>
              </figcaption>
            </figure>
          )}
        </Panel>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Diretório */}
        <Panel
          title="Diretório de promotores"
          className="lg:col-span-2"
          actions={
            <label className="relative block w-44 sm:w-64">
              <span className="sr-only">Buscar promotor</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={dashSearch}
                onChange={(e) => setDashSearch(e.target.value)}
                placeholder="Nome, CPF, empresa…"
                className="h-9 w-full border bg-white pl-9 pr-3 text-sm text-ink"
              />
            </label>
          }
        >
          {isLoading ? (
            <div className="space-y-3 p-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : filtrados.length === 0 ? (
            <EmptyState
              icon={Search}
              title={dashSearch ? 'Ninguém encontrado' : 'Nenhum promotor cadastrado'}
              description={dashSearch ? 'Confira a grafia ou busque pelo CPF.' : 'Cadastre o primeiro promotor para começar.'}
            />
          ) : (
            <>
              <ul className="max-h-[22rem] divide-y divide-line-soft overflow-y-auto">
                {filtrados.slice(0, 200).map((func) => (
                  <li key={func.id}>
                    <button
                      type="button"
                      onClick={() => navigate('/funcionarios')}
                      className="group flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-slate-50"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                        {String(func.nome || '?').trim().charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink group-hover:text-brand-700">{func.nome}</span>
                        <span className="block truncate text-xs text-slate-500">{func.cargo || 'Cargo não informado'}</span>
                      </span>
                      <span className="hidden w-36 text-right text-sm tabular-nums text-slate-500 sm:block">
                        {func.dados_extras?.CPF || '—'}
                      </span>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-brand-600" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="border-t border-line-soft px-5 py-2.5 text-xs text-slate-500">
                {filtrados.length > 200
                  ? `Mostrando 200 de ${fmt.format(filtrados.length)} — refine a busca para ver os demais`
                  : `${fmt.format(filtrados.length)} de ${fmt.format(total)} promotores`}
              </p>
            </>
          )}
        </Panel>

        {/* Atalhos */}
        <Panel title="Atalhos" bodyClassName="p-2">
          <button
            type="button"
            onClick={abrirBuscaRapida}
            className="group mb-1 flex w-full items-center gap-3 rounded-lg border border-brand-100 bg-brand-50 p-3 text-left hover:border-brand-200"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Search className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-brand-900">Busca rápida</span>
              <span className="block text-xs leading-relaxed text-brand-700">Digite o nome do promotor e gere a carta direto</span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-brand-700">
              <span className="kbd">{teclaMod}</span><span className="kbd">K</span>
            </span>
          </button>
          <ul>
            {ATALHOS.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="group flex items-start gap-3 rounded-lg p-3 hover:bg-slate-50">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                    <item.icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink group-hover:text-brand-700">{item.label}</span>
                    <span className="block text-xs leading-relaxed text-slate-500">{item.desc}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
