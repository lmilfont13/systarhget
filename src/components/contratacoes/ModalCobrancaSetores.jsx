import { AlertTriangle, Copy, ExternalLink, Loader2, Send, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { avaliarStatusCobranca, CC_PADRAO_HOMOLOGACAO } from '../../lib/homologacao';
import { Button } from '../ui';

export default function ModalCobrancaSetores({
  aberto,
  onClose,
  incluirRemotosLote,
  setIncluirRemotosLote,
  cobrancasPorSetor,
  setorSelecionado,
  setSetorAtivoId,
  rascunhosSetor,
  setRascunhosSetor,
  configHomolog,
  cobrancas,
  enviandoSetor,
  enviandoTodosSetores,
  onEnviarSetor,
  onEnviarTodos,
}) {
  if (!aberto) return null;

  const elegiveis = cobrancasPorSetor.filter((s) => {
    const ed = rascunhosSetor[s.id];
    const paraSetor = (ed?.para ?? s.email ?? '').trim();
    const temRecente = s.itens.some((it) => avaliarStatusCobranca(it, cobrancas).recente24h);
    return Boolean(paraSetor) && !temRecente;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-brand-600" />
            <h3 className="text-base font-semibold text-ink">Cobrança em Lote por Setor</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={incluirRemotosLote}
                onChange={(e) => {
                  setIncluirRemotosLote(e.target.checked);
                  setRascunhosSetor({});
                }}
                className="rounded border-line"
              />
              Incluir homologações marcadas como <strong>Remota</strong> na cobrança
            </label>
            {elegiveis.length >= 2 && (
              <Button
                size="sm"
                disabled={enviandoTodosSetores || enviandoSetor}
                onClick={() => onEnviarTodos(elegiveis)}
              >
                {enviandoTodosSetores ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                {enviandoTodosSetores ? 'Enviando...' : `Enviar todos elegíveis (${elegiveis.length})`}
              </Button>
            )}
          </div>

          {!setorSelecionado ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
              Nenhuma pendência de setor em aberto no momento!
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {cobrancasPorSetor.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSetorAtivoId(s.id)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      setorSelecionado.id === s.id
                        ? 'border-brand-600 bg-brand-600 text-white'
                        : 'border-line bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {s.nome} ({s.totalItens})
                  </button>
                ))}
              </div>

              {(() => {
                const edit = rascunhosSetor[setorSelecionado.id] || {
                  para: setorSelecionado.email,
                  cc: configHomolog.cc_padrao || CC_PADRAO_HOMOLOGACAO,
                  assunto: setorSelecionado.assunto,
                  corpo: setorSelecionado.corpo,
                };
                const recentesSetor = setorSelecionado.itens.filter(
                  (it) => avaliarStatusCobranca(it, cobrancas).recente24h,
                );
                const atualizarCampo = (campo, valor) =>
                  setRascunhosSetor((prev) => ({
                    ...prev,
                    [setorSelecionado.id]: { ...edit, [campo]: valor },
                  }));
                return (
                  <div className="space-y-3">
                    {recentesSetor.length > 0 && (
                      <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        <span>
                          Atenção: <strong>{recentesSetor.length}</strong> colaborador(es) deste lote já receberam cobrança nas últimas 24h. Confirme antes de reenviar.
                        </span>
                      </div>
                    )}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">Para (e-mail do setor)</label>
                        <input
                          type="text"
                          value={edit.para}
                          onChange={(e) => atualizarCampo('para', e.target.value)}
                          placeholder="setor@empresa.com.br"
                          className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">CC (opcional)</label>
                        <input
                          type="text"
                          value={edit.cc || ''}
                          onChange={(e) => atualizarCampo('cc', e.target.value)}
                          placeholder="copia@tarhgetfortaleza.com.br"
                          className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Assunto</label>
                      <input
                        type="text"
                        value={edit.assunto}
                        onChange={(e) => atualizarCampo('assunto', e.target.value)}
                        className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Corpo do E-mail</label>
                      <textarea
                        rows={11}
                        value={edit.corpo}
                        onChange={(e) => atualizarCampo('corpo', e.target.value)}
                        className="w-full rounded-lg border border-line p-3 text-sm focus:border-brand focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-soft pt-3">
                      <Button variant="secondary" onClick={onClose}>Fechar</Button>
                      <Button
                        variant="secondary"
                        onClick={() => {
                          const texto = `Assunto: ${edit.assunto}\n\n${edit.corpo}`;
                          navigator.clipboard.writeText(texto).then(
                            () => toast.success(`E-mail de ${setorSelecionado.nome} copiado!`),
                            () => toast.error('Não consegui copiar.'),
                          );
                        }}
                      >
                        <Copy className="h-4 w-4" />
                        Copiar
                      </Button>
                      <a
                        href={`mailto:${encodeURIComponent(edit.para || '')}?${edit.cc ? `cc=${encodeURIComponent(edit.cc)}&` : ''}subject=${encodeURIComponent(edit.assunto)}&body=${encodeURIComponent(edit.corpo)}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <ExternalLink className="h-4 w-4" />
                        Abrir no E-mail
                      </a>
                      <Button
                        disabled={enviandoSetor}
                        onClick={() => onEnviarSetor(setorSelecionado, edit)}
                      >
                        {enviandoSetor ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                        {enviandoSetor ? 'Enviando...' : 'Enviar Agora'}
                      </Button>
                    </div>
                  </div>
                );
              })()}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
