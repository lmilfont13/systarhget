import { useEffect, useState } from 'react';
import {
  X,
  Send,
  Settings,
  History,
  CheckCircle2,
  XCircle,
  Loader2,
  Play,
  ShieldCheck,
  Clock,
  Save,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  atualizarItemFilaReguaBanco,
  carregarConfigReguaBanco,
  CONFIG_REGUA_PADRAO,
  enviarItemFilaReguaBanco,
  executarReguaAgoraBanco,
  listarFilaReguaBanco,
  salvarConfigReguaBanco,
} from '../lib/reguaCobranca';
import { Button } from './ui';

function formatarDataHoraCurta(iso) {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

export default function ModalReguaCobranca({ clientesDisponiveis = [], onClose, onAtualizado }) {
  const [aba, setAba] = useState('fila'); // 'fila' | 'config' | 'historico'
  const [carregando, setCarregando] = useState(true);
  const [executando, setExecutando] = useState(false);
  const [salvandoCfg, setSalvandoCfg] = useState(false);
  const [enviandoId, setEnviandoId] = useState(null);
  const [fila, setFila] = useState([]);
  const [config, setConfig] = useState(CONFIG_REGUA_PADRAO);
  const [rascunhosPara, setRascunhosPara] = useState({});
  const [escTexto, setEscTexto] = useState('5, 10');

  useEffect(() => {
    let cancelado = false;
    Promise.all([
      listarFilaReguaBanco().catch(() => []),
      carregarConfigReguaBanco().catch(() => CONFIG_REGUA_PADRAO),
    ])
      .then(([fList, cfg]) => {
        if (cancelado) return;
        setFila(fList);
        setConfig(cfg);
        setEscTexto((cfg.dias_escalonamento || [5, 10]).join(', '));
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });
    return () => { cancelado = true; };
  }, []);

  const pendentes = fila.filter((it) => it.status === 'pendente' || it.status === 'erro');
  const historico = fila.filter((it) => it.status !== 'pendente' && it.status !== 'erro');

  async function recarregar() {
    const fList = await listarFilaReguaBanco().catch(() => []);
    setFila(fList);
    onAtualizado?.(fList.filter((i) => i.status === 'pendente').length);
  }

  async function rodarAgora() {
    setExecutando(true);
    try {
      const res = await executarReguaAgoraBanco();
      toast.success(res?.resumo || 'Régua executada com sucesso!');
      await recarregar();
    } catch (err) {
      toast.error(err.message || 'Falha ao executar a régua.');
    } finally {
      setExecutando(false);
    }
  }

  async function aprovarEnviar(item) {
    const para = String(rascunhosPara[item.id] ?? item.para ?? '').trim();
    if (!para) {
      toast.error('Informe o e-mail do destinatário para enviar.');
      return;
    }
    setEnviandoId(item.id);
    try {
      await enviarItemFilaReguaBanco(item, { para });
      toast.success(`Disparo enviado para ${para}!`);
      await recarregar();
    } catch (err) {
      toast.error(err.message || 'Erro ao enviar cobrança.');
      await recarregar();
    } finally {
      setEnviandoId(null);
    }
  }

  async function ignorar(item) {
    try {
      await atualizarItemFilaReguaBanco(item.id, { status: 'ignorado' });
      toast.info('Item ignorado.');
      await recarregar();
    } catch {
      toast.error('Não consegui atualizar o item.');
    }
  }

  async function aprovarTodosElegiveis() {
    const elegiveis = pendentes.filter((it) => String(rascunhosPara[it.id] ?? it.para ?? '').trim());
    if (elegiveis.length === 0) {
      toast.info('Nenhum item pendente possui e-mail preenchido.');
      return;
    }
    setExecutando(true);
    let ok = 0;
    try {
      for (const it of elegiveis) {
        try {
          await enviarItemFilaReguaBanco(it, { para: String(rascunhosPara[it.id] ?? it.para ?? '').trim() });
          ok += 1;
        } catch {
          // segue para os demais
        }
      }
      toast.success(`${ok} disparo(s) enviado(s)!`);
      await recarregar();
    } finally {
      setExecutando(false);
    }
  }

  async function salvarConfig() {
    setSalvandoCfg(true);
    try {
      const esc = escTexto
        .split(/[,;\s]+/)
        .map((n) => Number(n))
        .filter((n) => Number.isFinite(n) && n >= 1);
      const salvo = await salvarConfigReguaBanco({
        ...config,
        dias_escalonamento: esc.length > 0 ? esc : [5, 10],
      });
      setConfig(salvo);
      setEscTexto((salvo.dias_escalonamento || [5, 10]).join(', '));
      toast.success('Configuração da régua salva!');
    } catch (err) {
      toast.error(err.message || 'Falha ao salvar configuração.');
    } finally {
      setSalvandoCfg(false);
    }
  }

  function alternarClienteAuto(nome) {
    setConfig((prev) => {
      const atuais = Array.isArray(prev.clientes_automaticos) ? prev.clientes_automaticos : [];
      const existe = atuais.includes(nome);
      return {
        ...prev,
        clientes_automaticos: existe ? atuais.filter((c) => c !== nome) : [...atuais, nome],
      };
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-line-soft px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <Clock className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-ink">Régua Automática de Cobrança</h3>
              <p className="text-xs text-slate-500">
                Roda nos dias úteis às 09h (BRT) com freio inteligente ao receber pagamento.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" disabled={executando} onClick={rodarAgora}>
              {executando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Executar agora
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
              aria-label="Fechar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Abas */}
        <div className="flex items-center gap-1 border-b border-line-soft bg-slate-50/70 px-6 py-2">
          {[
            { id: 'fila', label: `Fila de Aprovação (${pendentes.length})`, icon: Send },
            { id: 'config', label: 'Configuração', icon: Settings },
            { id: 'historico', label: `Histórico (${historico.length})`, icon: History },
          ].map((t) => {
            const Icon = t.icon;
            const ativa = aba === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setAba(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  ativa ? 'bg-white text-ink shadow-sm ring-1 ring-line-soft' : 'text-slate-500 hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {carregando ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            </div>
          ) : aba === 'fila' ? (
            pendentes.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50/40 px-6 py-10 text-center">
                <ShieldCheck className="h-8 w-8 text-emerald-600" />
                <p className="mt-2 text-sm font-semibold text-emerald-950">Fila zerada</p>
                <p className="mt-1 text-xs text-emerald-800/80">
                  Clique em &quot;Executar agora&quot; para gerar lembretes D-2, cobranças D+1/D+5/D+10 ou follow-ups CLT.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {pendentes.length > 1 && (
                  <div className="flex justify-end">
                    <Button size="sm" disabled={executando} onClick={aprovarTodosElegiveis}>
                      <Send className="h-3.5 w-3.5" />
                      Aprovar e enviar todos com e-mail
                    </Button>
                  </div>
                )}
                {pendentes.map((it) => (
                  <div key={it.id} className="rounded-xl border border-line bg-white p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${
                          it.origem === 'homologacao'
                            ? 'bg-indigo-50 text-indigo-700 ring-indigo-200'
                            : it.etapa.startsWith('D+')
                              ? 'bg-rose-50 text-rose-700 ring-rose-200'
                              : 'bg-amber-50 text-amber-800 ring-amber-200'
                        }`}>
                          {it.etapa}
                        </span>
                        <span className="text-xs font-semibold text-ink">{it.cliente || 'Cliente'}</span>
                        {it.status === 'erro' && (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-medium text-rose-800">
                            Erro: {it.erro || 'falha'}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400 tabular-nums">{formatarDataHoraCurta(it.criado_em)}</span>
                    </div>
                    <p className="text-xs font-medium text-slate-700">{it.assunto}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        placeholder="E-mail destinatário (Para)"
                        value={rascunhosPara[it.id] ?? it.para ?? ''}
                        onChange={(e) => setRascunhosPara((p) => ({ ...p, [it.id]: e.target.value }))}
                        className="h-8 min-w-[220px] flex-1 rounded-lg border border-line px-2.5 text-xs text-ink"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => ignorar(it)}
                      >
                        <XCircle className="h-3.5 w-3.5 text-slate-400" />
                        Ignorar
                      </Button>
                      <Button
                        size="sm"
                        disabled={enviandoId === it.id}
                        onClick={() => aprovarEnviar(it)}
                      >
                        {enviandoId === it.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        Enviar
                      </Button>
                    </div>
                    <details className="text-[11px] text-slate-500">
                      <summary className="cursor-pointer hover:text-ink">Ver mensagem completa</summary>
                      <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-[11px] text-slate-700">
                        {it.corpo}
                      </pre>
                    </details>
                  </div>
                ))}
              </div>
            )
          ) : aba === 'config' ? (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line p-3">
                  <input
                    type="checkbox"
                    checked={Boolean(config.ativa)}
                    onChange={(e) => setConfig((p) => ({ ...p, ativa: e.target.checked }))}
                    className="rounded border-line"
                  />
                  <span>
                    <span className="block font-semibold text-ink">Régua ativa</span>
                    <span className="text-[11px] text-slate-500">Avaliar despesas diariamente às 09h</span>
                  </span>
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line p-3">
                  <input
                    type="checkbox"
                    checked={Boolean(config.follow_up_homologacao_ativo)}
                    onChange={(e) => setConfig((p) => ({ ...p, follow_up_homologacao_ativo: e.target.checked }))}
                    className="rounded border-line"
                  />
                  <span>
                    <span className="block font-semibold text-ink">Follow-up CLT automático</span>
                    <span className="text-[11px] text-slate-500">Enfileirar homologações próximas do limite</span>
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block font-medium text-slate-600">Lembrete (D-)</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={config.dias_antes ?? 2}
                    onChange={(e) => setConfig((p) => ({ ...p, dias_antes: Number(e.target.value) }))}
                    className="h-9 w-full rounded-lg border border-line px-3 tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-600">Cobrança (D+)</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={config.dias_apos_cobranca ?? 1}
                    onChange={(e) => setConfig((p) => ({ ...p, dias_apos_cobranca: Number(e.target.value) }))}
                    className="h-9 w-full rounded-lg border border-line px-3 tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-600">Escalonar (D+)</label>
                  <input
                    type="text"
                    value={escTexto}
                    onChange={(e) => setEscTexto(e.target.value)}
                    placeholder="5, 10"
                    className="h-9 w-full rounded-lg border border-line px-3 tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-600">Alerta CLT (d)</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={config.homologacao_dias_clt ?? 3}
                    onChange={(e) => setConfig((p) => ({ ...p, homologacao_dias_clt: Number(e.target.value) }))}
                    className="h-9 w-full rounded-lg border border-line px-3 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-600">Modo de operação</label>
                  <select
                    value={config.modo || 'aprovar'}
                    onChange={(e) => setConfig((p) => ({ ...p, modo: e.target.value }))}
                    className="h-9 w-full rounded-lg border border-line bg-white px-3"
                  >
                    <option value="aprovar">Seguro — Aprovar em 1 clique na fila</option>
                    <option value="automatico">Piloto automático — Disparar todos por SMTP</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-600">CC de Escalonamento (D+5 / D+10)</label>
                  <input
                    type="text"
                    value={config.cc_escalonamento || ''}
                    onChange={(e) => setConfig((p) => ({ ...p, cc_escalonamento: e.target.value }))}
                    placeholder="diretoria@tarhgetfortaleza.com.br"
                    className="h-9 w-full rounded-lg border border-line px-3"
                  />
                </div>
              </div>

              {config.modo === 'aprovar' && clientesDisponiveis.length > 0 && (
                <div>
                  <p className="mb-2 font-medium text-slate-600">
                    Clientes liberados para envio 100% automático (opcional):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {clientesDisponiveis.map((cli) => {
                      const ativo = (config.clientes_automaticos || []).includes(cli);
                      return (
                        <button
                          key={cli}
                          type="button"
                          onClick={() => alternarClienteAuto(cli)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset transition-colors ${
                            ativo
                              ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                              : 'bg-slate-50 text-slate-600 ring-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {ativo ? '✓ ' : ''}{cli}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <Button disabled={salvandoCfg} onClick={salvarConfig}>
                  {salvandoCfg ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Salvar configuração
                </Button>
              </div>
            </div>
          ) : (
            historico.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">Nenhum disparo no histórico ainda.</p>
            ) : (
              <ul className="divide-y divide-line-soft rounded-xl border border-line-soft">
                {historico.map((it) => (
                  <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink">
                        <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {it.etapa}
                        </span>
                        {it.assunto}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {it.cliente} {it.para ? `· ${it.para}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        it.status === 'enviado'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}>
                        {it.status === 'enviado' && <CheckCircle2 className="h-3 w-3" />}
                        {it.status}
                      </span>
                      <span className="text-[11px] tabular-nums text-slate-400">
                        {formatarDataHoraCurta(it.enviado_em || it.atualizado_em)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )
          )}
        </div>
      </div>
    </div>
  );
}
