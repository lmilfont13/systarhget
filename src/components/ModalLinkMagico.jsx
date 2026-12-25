import { useState } from 'react';
import { X, Link2, Copy, MessageCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { criarLinkMagicoBanco, TIPOS_LINK_MAGICO } from '../lib/linksMagicos';
import { Button } from './ui';

export default function ModalLinkMagico({
  tipoInicial = 'termo_ativos',
  colaborador_nome = '',
  cpf = '',
  telefone = '',
  empresa_nome = '',
  contratacao_id = null,
  exame_id = null,
  funcionario_id = null,
  itens_lista = [],
  onClose,
}) {
  const tipoObj = TIPOS_LINK_MAGICO.find((t) => t.id === tipoInicial) || TIPOS_LINK_MAGICO[0];
  const [tipo, setTipo] = useState(tipoObj.id);
  const [titulo, setTitulo] = useState(tipoObj.tituloPadrao);
  const [descricao, setDescricao] = useState(tipoObj.descricaoPadrao);
  const [fone, setFone] = useState(telefone || '');
  const [gerando, setGerando] = useState(false);
  const [resultado, setResultado] = useState(null);

  function trocarTipo(novoId) {
    const obj = TIPOS_LINK_MAGICO.find((t) => t.id === novoId) || TIPOS_LINK_MAGICO[0];
    setTipo(novoId);
    setTitulo(obj.tituloPadrao);
    setDescricao(obj.descricaoPadrao);
  }

  async function gerar() {
    if (!colaborador_nome.trim()) {
      toast.error('Nome do colaborador não informado.');
      return;
    }
    setGerando(true);
    try {
      const res = await criarLinkMagicoBanco({
        tipo,
        colaborador_nome,
        cpf,
        telefone: fone,
        empresa_nome,
        contratacao_id,
        exame_id,
        funcionario_id,
        titulo,
        descricao,
        itens_lista,
      });
      setResultado(res);
      toast.success('Link mágico gerado com validade de 15 dias!');
    } catch (err) {
      toast.error(err.message || 'Falha ao gerar link mágico.');
    } finally {
      setGerando(false);
    }
  }

  async function copiar(texto, label) {
    await navigator.clipboard.writeText(texto).catch(() => {});
    toast.success(`${label} copiado!`);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-line bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-line-soft px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Link2 className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-ink">Link Mágico para o Promotor</h3>
              <p className="text-xs text-slate-500">{colaborador_nome || 'Colaborador'}</p>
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

        <div className="space-y-4 px-6 py-4 text-xs">
          {!resultado ? (
            <>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Tipo de ação</label>
                <select
                  value={tipo}
                  onChange={(e) => trocarTipo(e.target.value)}
                  className="h-9 w-full rounded-lg border border-line bg-white px-3"
                >
                  {TIPOS_LINK_MAGICO.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Título</label>
                <input
                  type="text"
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  className="h-9 w-full rounded-lg border border-line px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Instrução ao promotor</label>
                <textarea
                  rows={2}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  className="w-full rounded-lg border border-line p-2.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">WhatsApp do promotor</label>
                <input
                  type="text"
                  value={fone}
                  onChange={(e) => setFone(e.target.value)}
                  placeholder="(85) 99999-9999"
                  className="h-9 w-full rounded-lg border border-line px-3 tabular-nums"
                />
              </div>
              {itens_lista.length > 0 && (
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="font-medium text-slate-600 mb-1">Itens exibidos no termo:</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-slate-600">
                    {itens_lista.slice(0, 8).map((it, i) => <li key={i}>{String(it)}</li>)}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                <div>
                  <p className="font-semibold">Link pronto para enviar!</p>
                  <p className="text-[11px] opacity-85">Quando o promotor concluir, o Systarhget dá baixa automaticamente.</p>
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-line bg-slate-50 p-2.5">
                <input
                  type="text"
                  readOnly
                  value={resultado.url}
                  className="flex-1 bg-transparent text-xs text-ink outline-none"
                />
                <Button size="sm" variant="secondary" onClick={() => copiar(resultado.url, 'Link')}>
                  <Copy className="h-3.5 w-3.5" />
                  Copiar
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {resultado.whatsappUrl ? (
                  <Button
                    className="flex-1"
                    onClick={() => window.open(resultado.whatsappUrl, '_blank', 'noopener,noreferrer')}
                  >
                    <MessageCircle className="h-4 w-4" />
                    Enviar no WhatsApp
                  </Button>
                ) : (
                  <Button
                    className="flex-1"
                    variant="secondary"
                    onClick={() => copiar(resultado.whatsappTexto, 'Mensagem')}
                  >
                    <Copy className="h-4 w-4" />
                    Copiar mensagem WhatsApp
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-line-soft bg-slate-50/70 px-6 py-3.5">
          <Button variant="secondary" onClick={onClose}>
            {resultado ? 'Fechar' : 'Cancelar'}
          </Button>
          {!resultado && (
            <Button disabled={gerando} onClick={gerar}>
              {gerando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
              {gerando ? 'Gerando...' : 'Gerar Link Mágico'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
