import { AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';

function iniciaisNome(nome) {
  const partes = String(nome || '?').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

function AnelProntidaoSvg({ pct }) {
  const r = 34;
  const circ = 2 * Math.PI * r;
  const val = Math.min(100, Math.max(0, Number(pct) || 0));
  const offset = circ * (1 - val / 100);
  const cor = val >= 80 ? '#34d399' : '#d4a373';
  return (
    <div className="relative flex h-20 w-20 shrink-0 items-center justify-center">
      <svg className="h-20 w-20 -rotate-90" viewBox="0 0 84 84" aria-label={`Prontidão ${val}%`}>
        <circle cx="42" cy="42" r={r} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="7" />
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke={cor}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-base font-bold tabular-nums text-white">{val}%</span>
        <span className="mt-0.5 text-[8px] font-semibold uppercase tracking-wider text-[#d4a373]">
          Prontidão
        </span>
      </div>
    </div>
  );
}

function DonutModalidadesSvg({ modalidades = [], total = 0 }) {
  const r = 42;
  const circ = 2 * Math.PI * r;
  const soma = Math.max(1, modalidades.reduce((a, m) => a + m.count, 0));

  const segmentos = modalidades.reduce(
    (acc, m) => {
      const len = (m.count / soma) * circ;
      acc.itens.push({ ...m, len, dashOffset: -acc.acumulado });
      acc.acumulado += len;
      return acc;
    },
    { acumulado: 0, itens: [] },
  ).itens;

  return (
    <div className="flex items-center gap-4">
      <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
        <svg className="h-28 w-28 -rotate-90" viewBox="0 0 112 112" role="img" aria-label="Distribuição por modalidade">
          <circle cx="56" cy="56" r={r} fill="none" stroke="#f1f5f9" strokeWidth="16" />
          {segmentos.map((s) => (
            <circle
              key={s.label}
              cx="56"
              cy="56"
              r={r}
              fill="none"
              stroke={s.cor || '#475569'}
              strokeWidth="16"
              strokeDasharray={`${Math.max(2, s.len - 2)} ${circ}`}
              strokeDashoffset={s.dashOffset}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
          <span className="text-xl font-bold tabular-nums text-ink">{total}</span>
          <span className="mt-0.5 text-[8px] font-semibold uppercase tracking-wider text-slate-400">
            Total
          </span>
        </div>
      </div>

      <div className="min-w-0 flex-1 space-y-2 text-xs">
        {modalidades.length === 0 ? (
          <p className="text-slate-400">Sem dados.</p>
        ) : (
          modalidades.map((m) => (
            <div key={m.label} className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <span
                  className="h-2.5 w-2.5 rounded-[3px]"
                  style={{ backgroundColor: m.cor || '#475569' }}
                />
                {m.label}
              </span>
              <span className="tabular-nums text-slate-500">
                <strong className="text-ink">{m.count}</strong> · {m.pct}%
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function InfograficoDiretoriaPreview({ dados }) {
  const k = dados?.kpis || {
    totalPessoas: 0,
    feitas: 0,
    remotas: 0,
    concluidas: 0,
    pendentes: 0,
    taxaConclusaoPct: 100,
    cltCriticos: 0,
    conformidadeMediaPct: 100,
    examesAbertos: 0,
    ressalvas: 0,
  };
  const feitas = k.feitas ?? k.concluidas ?? 0;
  const remotas = k.remotas ?? 0;
  const taxaPct =
    k.taxaConclusaoPct ?? (k.totalPessoas > 0 ? Math.round((k.concluidas / k.totalPessoas) * 100) : 100);
  const emAndamento = Math.max(0, k.pendentes - k.cltCriticos);
  const pipeline = [
    { label: 'Presenciais', val: feitas, className: 'bg-emerald-600' },
    { label: 'Remotas', val: remotas, className: 'bg-indigo-600' },
    { label: 'Em andamento', val: emAndamento, className: 'bg-amber-500' },
    { label: 'CLT crítico', val: k.cltCriticos, className: 'bg-rose-600' },
  ];
  const somaPipe = Math.max(1, pipeline.reduce((a, s) => a + s.val, 0));

  const clis = dados?.porCliente || [];
  const maxCli = Math.max(1, ...clis.map((c) => c.total));
  const setores = dados?.gargalosPorSetor || [];
  const maxSet = Math.max(1, ...setores.map((s) => s.count));
  const pessoas = (dados?.pessoas || []).slice(0, 8);
  const destaques = Array.isArray(dados?.destaques) ? dados.destaques : [];

  return (
    <div className="space-y-4">
      {/* Masthead Editorial */}
      <div
        className="relative overflow-hidden rounded-2xl px-6 py-5 text-white shadow-sm"
        style={{
          background: 'linear-gradient(125deg, #6b1822 0%, #420f17 50%, #26080d 100%)',
        }}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d4a373]">
              Tarhget · Relatório Executivo Diretoria
            </p>
            <h4 className="mt-1 truncate text-xl font-bold tracking-tight">{dados?.titulo}</h4>
            <p className="mt-0.5 text-xs text-rose-100/80">{dados?.subtitulo}</p>
          </div>
          <AnelProntidaoSvg pct={taxaPct} />
        </div>
        <div className="absolute inset-x-0 bottom-0 h-[3px] bg-[#d4a373]" />
      </div>

      {/* Destaques Executivos */}
      {destaques.length > 0 && (
        <div className="rounded-xl border border-[#ead9c6] bg-[#fdf8f3] p-3.5 pl-4 shadow-[inset_4px_0_0_0_#d4a373]">
          <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#6b1822]">
            <Sparkles className="h-3 w-3 text-[#d4a373]" />
            Destaques Executivos
          </p>
          <ul className="space-y-1 text-xs text-slate-700">
            {destaques.map((ins, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#d4a373]" />
                <span>{ins}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 5 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          {
            label: 'Total no escopo',
            val: k.totalPessoas,
            sub: `${k.conformidadeMediaPct}% docs em média`,
            cor: 'text-ink',
            bar: 'bg-slate-900',
          },
          {
            label: 'Concluídas',
            val: k.concluidas,
            sub: `${feitas} presenc. · ${remotas} rem.`,
            cor: 'text-emerald-700',
            bar: 'bg-emerald-600',
          },
          {
            label: 'Em andamento',
            val: k.pendentes,
            sub: k.ressalvas > 0 ? `${k.ressalvas} com ressalva` : 'Sem ressalvas',
            cor: 'text-amber-700',
            bar: 'bg-amber-500',
          },
          {
            label: 'Risco CLT (10d)',
            val: k.cltCriticos,
            sub: k.cltCriticos > 0 ? 'Ação imediata' : 'Dentro do prazo',
            cor: k.cltCriticos > 0 ? 'text-rose-600' : 'text-emerald-700',
            bar: k.cltCriticos > 0 ? 'bg-rose-600' : 'bg-emerald-600',
          },
          {
            label: 'ASOs em aberto',
            val: k.examesAbertos,
            sub: k.examesAbertos > 0 ? 'Em acompanhamento' : 'Fila zerada',
            cor: 'text-sky-700',
            bar: 'bg-sky-600',
          },
        ].map((card) => (
          <div
            key={card.label}
            className="relative overflow-hidden rounded-xl border border-line bg-white p-3 shadow-xs"
          >
            <div className={`absolute inset-x-0 top-0 h-[3px] ${card.bar}`} />
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              {card.label}
            </p>
            <p className={`mt-1 text-2xl font-bold leading-none tabular-nums ${card.cor}`}>
              {card.val}
            </p>
            <p className="mt-1.5 text-[10px] text-slate-400">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Pipeline segmentado */}
      <div className="rounded-xl border border-line bg-white p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold uppercase tracking-wide text-slate-500">
            Pipeline de Status
          </span>
          <div className="flex flex-wrap items-center gap-3 text-slate-600">
            {pipeline.map((s) => (
              <span key={s.label} className="inline-flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-[2px] ${s.className}`} />
                {s.label} <strong className="tabular-nums text-ink">{s.val}</strong>
              </span>
            ))}
          </div>
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
          {pipeline.map((s) =>
            s.val > 0 ? (
              <div
                key={s.label}
                className={`${s.className} h-full transition-all`}
                style={{ width: `${(s.val / somaPipe) * 100}%` }}
                title={`${s.label}: ${s.val}`}
              />
            ) : null,
          )}
        </div>
      </div>

      {/* 3 Painéis Gráficos distintos */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-line bg-white p-4">
          <h5 className="mb-3 border-b border-line-soft pb-2 text-[11px] font-bold uppercase tracking-wider text-ink">
            Por Modalidade
          </h5>
          <DonutModalidadesSvg modalidades={dados?.porModalidade || []} total={k.totalPessoas} />
        </div>

        <div className="rounded-xl border border-line bg-white p-4">
          <div className="mb-3 flex items-center justify-between border-b border-line-soft pb-2">
            <h5 className="text-[11px] font-bold uppercase tracking-wider text-ink">Por Cliente</h5>
            <span className="text-[10px] text-slate-400">
              <span className="text-emerald-600">■ ok</span> · <span className="text-amber-600">■ pend.</span>
            </span>
          </div>
          <div className="space-y-3 text-xs">
            {clis.length === 0 ? (
              <p className="text-slate-400">Sem dados.</p>
            ) : (
              clis.slice(0, 5).map((c) => {
                const conc = c.concluidas ?? Math.max(0, c.total - c.pendentes);
                const totW = (c.total / maxCli) * 100;
                const okPct = c.total > 0 ? (conc / c.total) * 100 : 0;
                return (
                  <div key={c.label}>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-slate-700">{c.label}</span>
                      <span className="shrink-0 tabular-nums text-[11px] text-slate-500">
                        {conc} ok / {c.pendentes} p.
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${Math.max(4, totW)}%` }}>
                        <div className="h-full bg-emerald-600" style={{ width: `${okPct}%` }} />
                        <div className="h-full bg-amber-500" style={{ width: `${100 - okPct}%` }} />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="rounded-xl border border-line bg-white p-4">
          <h5 className="mb-3 border-b border-line-soft pb-2 text-[11px] font-bold uppercase tracking-wider text-ink">
            Radar de Gargalos
          </h5>
          <div className="space-y-3 text-xs">
            {setores.map((s) => {
              const crit = s.count >= 3;
              const aten = s.count > 0 && s.count < 3;
              return (
                <div key={s.label}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-700">{s.label}</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        crit
                          ? 'bg-rose-50 text-rose-700'
                          : aten
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {crit || aten ? (
                        <AlertTriangle className="h-2.5 w-2.5" />
                      ) : (
                        <CheckCircle2 className="h-2.5 w-2.5" />
                      )}
                      {crit ? 'Crítico' : aten ? 'Atenção' : 'Em dia'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${
                          crit ? 'bg-rose-500' : aten ? 'bg-amber-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: s.count > 0 ? `${Math.max(8, (s.count / maxSet) * 100)}%` : '0%' }}
                      />
                    </div>
                    <span className="w-5 text-right text-xs font-bold tabular-nums text-slate-700">
                      {s.count}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Quadro resumido da equipe */}
      {pessoas.length > 0 && (
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h5 className="text-[11px] font-bold uppercase tracking-wider text-ink">
              Quadro Resumido da Equipe
            </h5>
            <span className="text-[11px] text-slate-400">
              {dados.pessoas.length > 8
                ? `Mostrando 8 de ${dados.pessoas.length} (completo no PDF)`
                : `${dados.pessoas.length} registro(s)`}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {pessoas.map((p, idx) => {
              const stLbl =
                p.status === 'homologado' ? 'Concluída' : p.status === 'remoto' ? 'Remota' : 'Pendente';
              const stCls =
                p.status === 'homologado'
                  ? 'bg-emerald-50 text-emerald-700'
                  : p.status === 'remoto'
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'bg-amber-50 text-amber-800';
              const pctD = Math.min(100, Math.max(0, Number(p.pctDocs) || 0));
              return (
                <div
                  key={p.id || idx}
                  className="flex items-center gap-3 rounded-lg border border-line-soft bg-slate-50/40 px-3 py-2"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200/80 text-[11px] font-bold text-slate-700">
                    {iniciaisNome(p.nome)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink">{p.nome}</p>
                    <p className="truncate text-[10px] text-slate-500">
                      {p.empresa} · {p.modalidade} · {p.dataHomologacao}
                      {p.cltVencido ? ' · CLT vencido' : p.cltUrgente ? ' · CLT urgente' : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <div className="hidden w-12 overflow-hidden rounded-full bg-slate-200 h-1.5 sm:block">
                      <div
                        className={`h-full rounded-full ${
                          pctD >= 100 ? 'bg-emerald-500' : pctD >= 60 ? 'bg-amber-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.max(6, pctD)}%` }}
                      />
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${stCls}`}>
                      {stLbl}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
