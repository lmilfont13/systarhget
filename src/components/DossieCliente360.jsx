import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  Building2,
  Users,
  ClipboardCheck,
  Stethoscope,
  Package,
  Truck,
  Wallet,
  Clock,
  ArrowUpRight,
  Loader2,
} from 'lucide-react';
import { listarFuncionarios } from '../lib/dados';
import {
  listarContratacoesBanco,
  listarExamesBanco,
  listarSolicitacoesCorreiosBanco,
} from '../lib/homologacao';
import { listarDespesasBanco } from '../lib/despesas';
import { listarEstoqueBanco } from '../lib/estoqueHomologacao';
import { montarDossieCliente360 } from '../lib/cliente360';
import { formatarDataBr, formatarMoeda } from '../lib/mandabem';
import { Button } from './ui';

export default function DossieCliente360({ empresa, onClose }) {
  const [carregando, setCarregando] = useState(true);
  const [dossie, setDossie] = useState(null);

  useEffect(() => {
    if (!empresa) return undefined;
    let cancelado = false;
    Promise.all([
      listarFuncionarios().catch(() => []),
      listarContratacoesBanco().catch(() => []),
      listarExamesBanco().catch(() => []),
      listarEstoqueBanco().catch(() => []),
      listarDespesasBanco().catch(() => []),
      listarSolicitacoesCorreiosBanco().catch(() => []),
    ])
      .then(([funcionarios, homologacoes, exames, estoque, despesas, solicitacoesCorreios]) => {
        if (cancelado) return;
        setDossie(
          montarDossieCliente360(empresa, {
            funcionarios,
            homologacoes,
            exames,
            estoque,
            despesas,
            solicitacoesCorreios,
          }),
        );
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });
    return () => { cancelado = true; };
  }, [empresa]);

  if (!empresa) return null;

  const prazo = dossie?.financeiro?.prazoMedio;
  const corPrazo =
    prazo?.status === 'atrasado'
      ? 'bg-rose-50 text-rose-800 border-rose-200'
      : prazo?.status === 'no_prazo' || prazo?.status === 'antecipado'
        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
        : 'bg-slate-50 text-slate-600 border-line-soft';

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-slate-950/25 backdrop-blur-[1px]" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-line-soft px-6 py-5">
          <div className="flex items-center gap-3 min-w-0">
            {empresa.logo_url ? (
              <img src={empresa.logo_url} alt="" className="h-10 w-10 rounded-lg border border-line object-contain p-1 bg-white" />
            ) : (
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                <Building2 className="h-5 w-5" />
              </span>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Dossiê 360º do Cliente</p>
              <h2 className="truncate text-lg font-semibold text-ink">{empresa.nome}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {carregando || !dossie ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
              <p className="mt-2 text-xs">Consolidando indicadores do cliente...</p>
            </div>
          ) : (
            <>
              {/* KPIs Operacionais */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-line-soft bg-slate-50/50 p-3.5">
                  <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Users className="h-3.5 w-3.5 text-brand-600" />
                    Promotores ativos
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-ink tabular-nums">{dossie.pessoas.ativos}</p>
                  <p className="text-[10px] text-slate-400">{dossie.pessoas.total} no histórico</p>
                </div>
                <div className="rounded-xl border border-line-soft bg-slate-50/50 p-3.5">
                  <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <ClipboardCheck className="h-3.5 w-3.5 text-rose-600" />
                    Homologações abertas
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-ink tabular-nums">{dossie.homologacoes.abertas}</p>
                  {dossie.homologacoes.criticas > 0 ? (
                    <p className="text-[10px] font-medium text-rose-700">{dossie.homologacoes.criticas} CLT crítico(s)</p>
                  ) : (
                    <p className="text-[10px] text-slate-400">{dossie.homologacoes.total} total</p>
                  )}
                </div>
                <div className="rounded-xl border border-line-soft bg-slate-50/50 p-3.5">
                  <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Stethoscope className="h-3.5 w-3.5 text-sky-600" />
                    Exames ASO abertos
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-ink tabular-nums">{dossie.exames.abertos}</p>
                </div>
                <div className="rounded-xl border border-line-soft bg-slate-50/50 p-3.5">
                  <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Package className="h-3.5 w-3.5 text-amber-600" />
                    Ativos com equipe
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-ink tabular-nums">{dossie.estoque.totalItens}</p>
                </div>
                <div className="rounded-xl border border-line-soft bg-slate-50/50 p-3.5 col-span-2 sm:col-span-2">
                  <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Truck className="h-3.5 w-3.5 text-indigo-600" />
                    Solicitações Correios / Reversa
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-ink tabular-nums">{dossie.correios.totalSolicitacoes}</p>
                </div>
              </div>

              {/* Bloco Financeiro */}
              <div className="rounded-2xl border border-line p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                    <Wallet className="h-4 w-4 text-brand-700" />
                    Saúde Financeira (A receber)
                  </h3>
                  <Button as={Link} to="/despesas" size="sm" variant="secondary">
                    Ver Despesas
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-slate-500">Faturado</p>
                    <p className="mt-0.5 text-base font-semibold text-ink tabular-nums">
                      {formatarMoeda(dossie.financeiro.faturado)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-emerald-50/70 p-3">
                    <p className="text-emerald-800">Recebido</p>
                    <p className="mt-0.5 text-base font-semibold text-emerald-950 tabular-nums">
                      {formatarMoeda(dossie.financeiro.recebido)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-rose-50/70 p-3">
                    <p className="text-rose-800">Em atraso</p>
                    <p className="mt-0.5 text-base font-semibold text-rose-900 tabular-nums">
                      {formatarMoeda(dossie.financeiro.emAtraso)}
                    </p>
                  </div>
                </div>
                <div className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${corPrazo}`}>
                  <Clock className="h-4 w-4 shrink-0" />
                  <span>
                    <strong>{prazo.resumoTexto}</strong>
                    {prazo.amostra > 0 ? ` (${prazo.amostra} pagamento(s) analisado(s))` : ''}
                  </span>
                </div>
              </div>

              {/* Homologações abertas */}
              {dossie.homologacoes.lista.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Homologações em aberto</h3>
                    <Link to="/contratacoes" className="text-xs font-medium text-brand-700 hover:underline">Abrir módulo</Link>
                  </div>
                  <ul className="divide-y divide-line-soft rounded-xl border border-line-soft">
                    {dossie.homologacoes.lista.map((h) => (
                      <li key={h.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                        <Link to={`/contratacoes?abrir=${encodeURIComponent(h.id)}`} className="font-medium text-ink hover:text-brand-700">
                          {h.candidato_nome}
                        </Link>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {h.data_homologacao ? formatarDataBr(h.data_homologacao) : 'A agendar'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Ativos em posse */}
              {dossie.estoque.lista.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Ativos em posse da equipe</h3>
                  <ul className="divide-y divide-line-soft rounded-xl border border-line-soft">
                    {dossie.estoque.lista.map((it) => (
                      <li key={it.id} className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs">
                        <span className="font-medium text-ink">
                          {it.nomeNovo || it.tipo}{it.tamanho ? ` (${it.tamanho})` : ''}
                        </span>
                        <span className="truncate text-[11px] text-slate-500">{it.nomeAssociacao || '—'}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Últimas despesas */}
              {dossie.financeiro.ultimas.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Lançamentos financeiros recentes</h3>
                  <ul className="divide-y divide-line-soft rounded-xl border border-line-soft">
                    {dossie.financeiro.ultimas.map((d) => (
                      <li key={d.id} className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs">
                        <Link to={`/despesas?abrir=${encodeURIComponent(d.id)}`} className="truncate font-medium text-ink hover:text-brand-700">
                          {d.titulo}
                        </Link>
                        <span className="shrink-0 font-semibold tabular-nums text-ink">
                          {formatarMoeda(Number(d.valor) || 0)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
