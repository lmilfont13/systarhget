import { CheckCircle2, Loader2, X } from 'lucide-react';
import { Button } from '../ui';

export default function ModalEncerramentoCascata({
  modalEncerramento,
  setModalEncerramento,
  executandoEncerramento,
  onConfirmar,
}) {
  if (!modalEncerramento) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl border border-line bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
          <h3 className="text-base font-semibold text-ink">
            Concluir em 1 clique — {modalEncerramento.item.candidato_nome}
          </h3>
          <button
            type="button"
            onClick={() => setModalEncerramento(null)}
            className="text-slate-400 hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-3 p-5 text-xs text-slate-700">
          <div className="flex gap-2">
            {['homologado', 'remoto'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setModalEncerramento((p) => ({ ...p, statusAlvo: st }))}
                className={`flex-1 rounded-lg border px-3 py-2 font-medium ${
                  modalEncerramento.statusAlvo === st
                    ? 'border-ink bg-ink text-white'
                    : 'border-line bg-white text-slate-600'
                }`}
              >
                {st === 'homologado' ? 'Concluída (Feita)' : 'Homologação Remota'}
              </button>
            ))}
          </div>
          {modalEncerramento.funcCad && (
            <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
              <input
                type="checkbox"
                checked={modalEncerramento.desligarFunc}
                onChange={(e) => setModalEncerramento((p) => ({ ...p, desligarFunc: e.target.checked }))}
              />
              Marcar como <strong>Desligado</strong> em Funcionários
            </label>
          )}
          <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
            <input
              type="checkbox"
              checked={modalEncerramento.desligarMonitor}
              onChange={(e) => setModalEncerramento((p) => ({ ...p, desligarMonitor: e.target.checked }))}
            />
            Desligar monitoramento desta conversa nas próximas leituras
          </label>
          {String(modalEncerramento.item.ativos_info || '').trim() && (
            <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
              <input
                type="checkbox"
                checked={modalEncerramento.abrirEstoque}
                onChange={(e) => setModalEncerramento((p) => ({ ...p, abrirEstoque: e.target.checked }))}
              />
              Abrir devolução de ativos ao Estoque
            </label>
          )}
          <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
            <input
              type="checkbox"
              checked={modalEncerramento.abrirEmailKit}
              onChange={(e) => setModalEncerramento((p) => ({ ...p, abrirEmailKit: e.target.checked }))}
            />
            Abrir E-mail de Entrega de Kit pronto para envio
          </label>
        </div>
        <div className="flex justify-end gap-2 border-t border-line-soft px-5 py-4">
          <Button variant="secondary" onClick={() => setModalEncerramento(null)}>Cancelar</Button>
          <Button disabled={executandoEncerramento} onClick={onConfirmar}>
            {executandoEncerramento ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            {executandoEncerramento ? 'Executando...' : 'Confirmar tudo'}
          </Button>
        </div>
      </div>
    </div>
  );
}
