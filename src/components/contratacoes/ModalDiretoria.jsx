import { BarChart3, Copy, FileDown, ImageDown, Loader2, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { baixarInfograficoPdf, baixarInfograficoPng } from '../../pdf/infograficoDiretoria';
import InfograficoDiretoriaPreview from '../InfograficoDiretoriaPreview';
import { Button } from '../ui';

export default function ModalDiretoria({
  modalDiretoria,
  setModalDiretoria,
  enviandoDiretoria,
  onEnviarEmail,
}) {
  if (!modalDiretoria) return null;
  const d = modalDiretoria.dados;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]">
      <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-line bg-[#f8f9fb] shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line-soft bg-white/95 px-6 py-3.5 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-4 w-4 text-[#6b1822]" />
            <span className="text-sm font-semibold text-ink">
              Prévia do Infográfico Executivo
            </span>
            <span className="hidden rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200 sm:inline-flex">
              Padrão Diretoria
            </span>
          </div>
          <button
            type="button"
            onClick={() => setModalDiretoria(null)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <InfograficoDiretoriaPreview dados={d} />

          <div className="space-y-3 rounded-xl border border-line-soft bg-slate-50/70 p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Para (Diretoria)</label>
                <input
                  type="text"
                  value={modalDiretoria.para}
                  onChange={(e) => setModalDiretoria((p) => ({ ...p, para: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">CC</label>
                <input
                  type="text"
                  value={modalDiretoria.cc}
                  onChange={(e) => setModalDiretoria((p) => ({ ...p, cc: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Assunto</label>
              <input
                type="text"
                value={modalDiretoria.assunto}
                onChange={(e) => setModalDiretoria((p) => ({ ...p, assunto: e.target.value }))}
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Mensagem executiva</label>
              <textarea
                rows={6}
                value={modalDiretoria.corpo}
                onChange={(e) => setModalDiretoria((p) => ({ ...p, corpo: e.target.value }))}
                className="w-full rounded-lg border border-line bg-white p-3 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-soft pt-4">
            <Button
              variant="secondary"
              onClick={async () => {
                await baixarInfograficoPdf(d);
                toast.success('Infográfico PDF baixado!');
              }}
            >
              <FileDown className="h-4 w-4" />
              Baixar PDF
            </Button>
            <Button
              variant="secondary"
              onClick={async () => {
                await baixarInfograficoPng(d);
                toast.success('Infográfico PNG (WhatsApp) baixado!');
              }}
            >
              <ImageDown className="h-4 w-4" />
              Baixar PNG
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                navigator.clipboard.writeText(modalDiretoria.resumoWhatsApp).then(
                  () => toast.success('Resumo executivo copiado para WhatsApp!'),
                  () => toast.error('Não consegui copiar.'),
                );
              }}
            >
              <Copy className="h-4 w-4" />
              Copiar WhatsApp
            </Button>
            <Button disabled={enviandoDiretoria} onClick={onEnviarEmail}>
              {enviandoDiretoria ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {enviandoDiretoria ? 'Gerando PDF e enviando...' : 'Enviar E-mail c/ PDF'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
