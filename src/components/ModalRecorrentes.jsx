import { useEffect, useState } from 'react';
import { X, Plus, Trash2, CheckCircle2, Loader2, Repeat, Save } from 'lucide-react';
import { toast } from 'sonner';
import { competenciaPorOffset } from '../lib/modelosDespesa';
import {
  emitirLoteRecorrenteBanco,
  excluirRecorrenteBanco,
  listarRecorrentesBanco,
  montarLoteMensalRecorrente,
  salvarRecorrenteBanco,
} from '../lib/recorrentes';
import { CATEGORIAS_DESPESA, FORMAS_PAGAMENTO } from '../lib/despesas';
import { formatarDataBr, formatarMoeda } from '../lib/mandabem';
import { Button } from './ui';

function recorrenteEmBranco() {
  return {
    nome: '',
    titulo_modelo: '',
    categoria: 'Armazenamento',
    direcao: 'a_receber',
    empresa_nome: '',
    contato_nome: '',
    contato_email: '',
    contato_telefone: '',
    valor: '',
    dia_vencimento: 15,
    forma_pagamento: 'PIX',
    ativo: true,
    observacoes: '',
  };
}

export default function ModalRecorrentes({ despesas = [], onClose, onGeradas }) {
  const [aba, setAba] = useState('lote'); // 'lote' | 'cadastro'
  const [recorrentes, setRecorrentes] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [competencia, setCompetencia] = useState(() => competenciaPorOffset(0));
  const [selecionados, setSelecionados] = useState({});
  const [emitindo, setEmitindo] = useState(false);

  const [form, setForm] = useState(recorrenteEmBranco);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let cancelado = false;
    listarRecorrentesBanco()
      .then((list) => {
        if (!cancelado) setRecorrentes(list);
      })
      .catch(() => toast.error('Erro ao carregar despesas recorrentes.'))
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });
    return () => { cancelado = true; };
  }, []);

  const opcoesComp = [
    competenciaPorOffset(-1),
    competenciaPorOffset(0),
    competenciaPorOffset(1),
    competenciaPorOffset(2),
  ];

  const itensLote = montarLoteMensalRecorrente(recorrentes, competencia, despesas);
  const marcados = itensLote.filter((it) => selecionados[it.recorrenteId] ?? !it.jaGerada);

  async function emitirLote() {
    if (marcados.length === 0) {
      toast.info('Selecione ao menos um item para gerar.');
      return;
    }
    setEmitindo(true);
    try {
      const criados = await emitirLoteRecorrenteBanco(marcados);
      toast.success(`${criados.length} lançamento(s) mensal(is) criado(s) para ${competencia}!`);
      onGeradas?.(criados);
      onClose?.();
    } catch (err) {
      toast.error(err.message || 'Falha ao emitir lote mensal.');
    } finally {
      setEmitindo(false);
    }
  }

  async function salvarCadastro(e) {
    e.preventDefault();
    if (!form.nome.trim() || !form.empresa_nome.trim()) {
      toast.error('Informe o nome do modelo e o cliente/fornecedor.');
      return;
    }
    setSalvando(true);
    try {
      const salvo = await salvarRecorrenteBanco({
        ...form,
        titulo_modelo: form.titulo_modelo.trim() || form.nome.trim(),
      });
      setRecorrentes((prev) => {
        const existe = prev.some((r) => r.id === salvo.id);
        return existe ? prev.map((r) => (r.id === salvo.id ? salvo : r)) : [...prev, salvo];
      });
      setForm(recorrenteEmBranco());
      toast.success('Recorrência salva!');
    } catch (err) {
      toast.error(err.message || 'Erro ao salvar recorrência.');
    } finally {
      setSalvando(false);
    }
  }

  async function excluirCadastro(rec) {
    if (!window.confirm(`Excluir o modelo recorrente "${rec.nome}"?`)) return;
    try {
      await excluirRecorrenteBanco(rec.id);
      setRecorrentes((prev) => prev.filter((r) => r.id !== rec.id));
      toast.success('Recorrência excluída.');
    } catch {
      toast.error('Não consegui excluir a recorrência.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-line-soft px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
              <Repeat className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-ink">Faturamento Recorrente Mensal</h3>
              <p className="text-xs text-slate-500">
                Gere o lote de despesas fixas do mês em 1 clique, sem duplicar o que já foi lançado.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 border-b border-line-soft bg-slate-50/70 px-6 py-2">
          <button
            type="button"
            onClick={() => setAba('lote')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${aba === 'lote' ? 'bg-white text-ink shadow-sm ring-1 ring-line-soft' : 'text-slate-500 hover:text-ink'}`}
          >
            Gerar Lote do Mês
          </button>
          <button
            type="button"
            onClick={() => setAba('cadastro')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${aba === 'cadastro' ? 'bg-white text-ink shadow-sm ring-1 ring-line-soft' : 'text-slate-500 hover:text-ink'}`}
          >
            Cadastro de Recorrentes ({recorrentes.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {carregando ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            </div>
          ) : aba === 'lote' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-medium text-slate-600">Competência:</span>
                  <select
                    value={competencia}
                    onChange={(e) => {
                      setCompetencia(e.target.value);
                      setSelecionados({});
                    }}
                    className="h-9 rounded-lg border border-line bg-white px-3 text-xs font-medium text-ink"
                  >
                    {opcoesComp.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <p className="text-xs text-slate-500">
                  Total selecionado: <strong className="text-ink tabular-nums">
                    {formatarMoeda(marcados.reduce((acc, it) => acc + (Number(it.payload.valor) || 0), 0))}
                  </strong>
                </p>
              </div>

              {itensLote.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  Nenhuma despesa recorrente ativa. Cadastre na aba ao lado.
                </p>
              ) : (
                <ul className="divide-y divide-line-soft rounded-xl border border-line-soft">
                  {itensLote.map((it) => {
                    const checked = selecionados[it.recorrenteId] ?? !it.jaGerada;
                    return (
                      <li key={it.recorrenteId} className={`flex items-center gap-3 px-4 py-3 ${it.jaGerada ? 'bg-slate-50/70' : ''}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => setSelecionados((p) => ({ ...p, [it.recorrenteId]: e.target.checked }))}
                          className="rounded border-line"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-xs font-semibold text-ink">{it.payload.titulo}</p>
                            {it.jaGerada && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" />
                                Já lançada
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {it.payload.empresa_nome} · Venc.: {formatarDataBr(it.payload.data_vencimento)} · {it.payload.categoria}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold text-ink tabular-nums">
                          {formatarMoeda(it.payload.valor)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              <form onSubmit={salvarCadastro} className="rounded-xl border border-line bg-slate-50/50 p-4 space-y-3 text-xs">
                <p className="font-semibold text-ink flex items-center gap-1.5">
                  <Plus className="h-3.5 w-3.5" />
                  {form.id ? 'Editar recorrência' : 'Nova despesa recorrente'}
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="Nome interno (ex.: Wella — Armazenamento)"
                    value={form.nome}
                    onChange={(e) => setForm((p) => ({ ...p, nome: e.target.value }))}
                    className="h-9 rounded-lg border border-line bg-white px-3"
                  />
                  <input
                    type="text"
                    placeholder="Cliente / Fornecedor"
                    value={form.empresa_nome}
                    onChange={(e) => setForm((p) => ({ ...p, empresa_nome: e.target.value }))}
                    className="h-9 rounded-lg border border-line bg-white px-3"
                  />
                  <input
                    type="text"
                    placeholder="Título modelo (use {COMPETENCIA}, {MES}, {ANO})"
                    value={form.titulo_modelo}
                    onChange={(e) => setForm((p) => ({ ...p, titulo_modelo: e.target.value }))}
                    className="h-9 rounded-lg border border-line bg-white px-3 sm:col-span-2"
                  />
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Valor (R$)"
                    value={form.valor}
                    onChange={(e) => setForm((p) => ({ ...p, valor: e.target.value }))}
                    className="h-9 rounded-lg border border-line bg-white px-3 tabular-nums"
                  />
                  <input
                    type="number"
                    min={1}
                    max={28}
                    placeholder="Dia vencimento (1-28)"
                    value={form.dia_vencimento}
                    onChange={(e) => setForm((p) => ({ ...p, dia_vencimento: Number(e.target.value) }))}
                    className="h-9 rounded-lg border border-line bg-white px-3 tabular-nums"
                  />
                  <select
                    value={form.categoria}
                    onChange={(e) => setForm((p) => ({ ...p, categoria: e.target.value }))}
                    className="h-9 rounded-lg border border-line bg-white px-3"
                  >
                    {CATEGORIAS_DESPESA.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select
                    value={form.forma_pagamento}
                    onChange={(e) => setForm((p) => ({ ...p, forma_pagamento: e.target.value }))}
                    className="h-9 rounded-lg border border-line bg-white px-3"
                  >
                    {FORMAS_PAGAMENTO.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                  <input
                    type="email"
                    placeholder="E-mail de cobrança (opcional)"
                    value={form.contato_email}
                    onChange={(e) => setForm((p) => ({ ...p, contato_email: e.target.value }))}
                    className="h-9 rounded-lg border border-line bg-white px-3 sm:col-span-2"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  {form.id && (
                    <Button type="button" size="sm" variant="secondary" onClick={() => setForm(recorrenteEmBranco())}>
                      Cancelar edição
                    </Button>
                  )}
                  <Button type="submit" size="sm" disabled={salvando}>
                    <Save className="h-3.5 w-3.5" />
                    {salvando ? 'Salvando...' : 'Salvar modelo'}
                  </Button>
                </div>
              </form>

              <ul className="divide-y divide-line-soft rounded-xl border border-line-soft">
                {recorrentes.map((rec) => (
                  <li key={rec.id} className="flex items-center justify-between gap-2 px-4 py-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">{rec.nome}</p>
                      <p className="text-[11px] text-slate-500">
                        {rec.empresa_nome} · Dia {rec.dia_vencimento} · {formatarMoeda(Number(rec.valor) || 0)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setForm(rec)}
                        className="rounded-lg px-2 py-1 text-[11px] font-medium text-brand-700 hover:bg-brand-50"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => excluirCadastro(rec)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {aba === 'lote' && (
          <div className="flex justify-end gap-2 border-t border-line-soft bg-slate-50/70 px-6 py-3.5">
            <Button variant="secondary" onClick={onClose}>Cancelar</Button>
            <Button disabled={emitindo || marcados.length === 0} onClick={emitirLote}>
              {emitindo ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {emitindo ? 'Emitindo...' : `Emitir lote (${marcados.length})`}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
