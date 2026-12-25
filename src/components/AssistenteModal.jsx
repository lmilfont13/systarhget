import { useEffect, useRef, useState } from 'react';
import { X, Sparkles, Send, Copy, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';

const SUGESTOES = [
  'Quem está nos devendo mais de R$ 300 e há quantos dias?',
  'Quais homologações estão com prazo CLT crítico ou vencido?',
  'Quais promotores estão com uniforme ou celular sem devolução?',
  'Monte um resumo executivo da semana pronto para WhatsApp da diretoria.',
];

export default function AssistenteModal({ onClose }) {
  const [mensagens, setMensagens] = useState([]);
  const [pergunta, setPergunta] = useState('');
  const [carregando, setCarregando] = useState(false);
  const inputRef = useRef(null);
  const fimRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mensagens, carregando]);

  async function enviarPergunta(textoOverride) {
    const q = String(textoOverride ?? pergunta).trim();
    if (!q || carregando) return;
    setPergunta('');
    const novas = [...mensagens, { role: 'user', content: q }];
    setMensagens(novas);
    setCarregando(true);
    try {
      const { data, error } = await supabase.functions.invoke('assistente-systarhget', {
        body: {
          pergunta: q,
          historico: mensagens.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        },
      });
      if (error || data?.erro) {
        throw new Error(data?.erro || error?.message || 'Falha ao consultar o assistente.');
      }
      setMensagens((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.resposta || 'Não encontrei informações suficientes.',
          meta: `${data.provedor === 'gemini' ? 'Gemini' : 'Claude'} · ${data.modelo || ''}${data.fallbackUsado ? ' (fallback)' : ''}`,
        },
      ]);
    } catch (err) {
      toast.error(err.message || 'Erro no assistente.');
      setMensagens((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Não consegui responder agora: ${err.message || 'erro desconhecido'}`,
          erro: true,
        },
      ]);
    } finally {
      setCarregando(false);
    }
  }

  async function copiar(texto) {
    await navigator.clipboard.writeText(texto).catch(() => {});
    toast.success('Resposta copiada!');
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Assistente Systarhget">
      <div className="absolute inset-0 bg-ink/35 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative flex h-[min(82vh,640px)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-line-soft px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-ink">Pergunte ao Systarhget</h2>
              <p className="text-[11px] text-slate-500">Conectado aos dados reais (Despesas, Homologações, ASO e Estoque)</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {mensagens.length > 0 && (
              <button
                type="button"
                onClick={() => setMensagens([])}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
                title="Limpar conversa"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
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

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {mensagens.length === 0 ? (
            <div className="space-y-4 py-4">
              <p className="text-xs text-slate-500 text-center">
                Escolha uma pergunta rápida ou escreva o que precisa consultar:
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SUGESTOES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => enviarPergunta(s)}
                    className="rounded-xl border border-line bg-slate-50/70 p-3 text-left text-xs text-ink hover:border-brand-300 hover:bg-brand-50/40 transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            mensagens.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-brand-600 text-white'
                      : m.erro
                        ? 'border border-rose-200 bg-rose-50 text-rose-800'
                        : 'border border-line-soft bg-slate-50 text-ink'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{m.content}</div>
                  {m.role === 'assistant' && !m.erro && (
                    <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-200/70 pt-1.5 text-[10px] text-slate-400">
                      <span>{m.meta}</span>
                      <button
                        type="button"
                        onClick={() => copiar(m.content)}
                        className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-ink"
                      >
                        <Copy className="h-3 w-3" />
                        Copiar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {carregando && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
              Consultando dados do Systarhget...
            </div>
          )}
          <div ref={fimRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            enviarPergunta();
          }}
          className="flex items-center gap-2 border-t border-line-soft bg-white px-4 py-3"
        >
          <input
            ref={inputRef}
            type="text"
            value={pergunta}
            onChange={(e) => setPergunta(e.target.value)}
            placeholder="Ex.: Quanto a Wella tem em aberto? Quais ASOs faltam?"
            className="h-10 flex-1 rounded-xl border border-line bg-slate-50/70 px-3.5 text-xs text-ink outline-none focus:border-brand-400 focus:bg-white"
          />
          <button
            type="submit"
            disabled={carregando || !pergunta.trim()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50"
            aria-label="Enviar"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
