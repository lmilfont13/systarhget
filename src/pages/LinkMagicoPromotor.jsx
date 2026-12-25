import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Camera,
  Eraser,
  ShieldCheck,
  Send,
  FileText,
} from 'lucide-react';
import { BrandMark, Wordmark } from '../components/ui';

const BASE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/link-magico-promotor`;
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

async function comprimirImagemOuLerPdf(file) {
  if (file.type === 'application/pdf') {
    if (file.size > 2 * 1024 * 1024) {
      throw new Error('O PDF deve ter no máximo 2 MB.');
    }
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ dataUrl: String(reader.result || ''), nome: file.name });
      reader.onerror = () => reject(new Error('Não consegui ler o PDF.'));
      reader.readAsDataURL(file);
    });
  }

  // Comprime imagem via canvas para ficar leve no celular
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não consegui ler a imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve({ dataUrl: String(reader.result || ''), nome: file.name });
      img.onload = () => {
        const maxDim = 1400;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.78), nome: file.name });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export default function LinkMagicoPromotor() {
  const { token } = useParams();
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [link, setLink] = useState(null);
  const [concluido, setConcluido] = useState(false);

  const canvasRef = useRef(null);
  const desenhandoRef = useRef(false);
  const [temAssinatura, setTemAssinatura] = useState(false);
  const [comprovante, setComprovante] = useState(null);
  const [obs, setObs] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState('');

  useEffect(() => {
    let cancelado = false;
    fetch(`${BASE_URL}?token=${encodeURIComponent(token || '')}`, {
      method: 'GET',
      headers: { apikey: ANON_KEY },
    })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (cancelado) return;
        if (!r.ok || !data.link) {
          setErro(data.erro || 'Link inválido ou expirado.');
          return;
        }
        setLink(data.link);
        if (data.link.status === 'concluido') setConcluido(true);
      })
      .catch(() => {
        if (!cancelado) setErro('Não consegui conectar ao servidor. Tente novamente.');
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });
    return () => { cancelado = true; };
  }, [token]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      const pt = e.touches?.[0] || e;
      return {
        x: ((pt.clientX - rect.left) / rect.width) * canvas.width,
        y: ((pt.clientY - rect.top) / rect.height) * canvas.height,
      };
    };

    const down = (e) => {
      e.preventDefault();
      const ctx = canvas.getContext('2d');
      const { x, y } = getPos(e);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      desenhandoRef.current = true;
    };

    const move = (e) => {
      if (!desenhandoRef.current) return;
      e.preventDefault();
      const ctx = canvas.getContext('2d');
      const { x, y } = getPos(e);
      ctx.lineTo(x, y);
      ctx.stroke();
      setTemAssinatura(true);
    };

    const up = () => {
      desenhandoRef.current = false;
    };

    canvas.addEventListener('pointerdown', down, { passive: false });
    canvas.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    canvas.addEventListener('touchstart', down, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', up);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      canvas.removeEventListener('touchstart', down);
      canvas.removeEventListener('touchmove', move);
      canvas.removeEventListener('touchend', up);
    };
  }, [link, concluido]);

  function limparAssinatura() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    setTemAssinatura(false);
  }

  async function selecionarArquivo(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErroEnvio('');
    try {
      const res = await comprimirImagemOuLerPdf(file);
      setComprovante(res);
    } catch (err) {
      setErroEnvio(err.message || 'Arquivo inválido.');
    }
  }

  async function enviar() {
    setErroEnvio('');
    const precisaAssinatura = link.tipo === 'termo_ativos';
    const precisaArquivo = link.tipo === 'foto_aso';
    if (precisaAssinatura && !temAssinatura) {
      setErroEnvio('Desenhe sua assinatura na área abaixo.');
      return;
    }
    if (precisaArquivo && !comprovante) {
      setErroEnvio('Envie a foto ou PDF do seu ASO.');
      return;
    }
    if (link.tipo === 'recebimento_kit' && !temAssinatura && !comprovante) {
      setErroEnvio('Assine na tela ou envie uma foto do comprovante.');
      return;
    }

    const assinaturaBase64 = temAssinatura && canvasRef.current
      ? canvasRef.current.toDataURL('image/png')
      : '';

    setEnviando(true);
    try {
      const r = await fetch(BASE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: ANON_KEY,
        },
        body: JSON.stringify({
          acao: 'concluir',
          token,
          assinatura_base64: assinaturaBase64,
          comprovante_base64: comprovante?.dataUrl || '',
          comprovante_nome: comprovante?.nome || '',
          observacao_promotor: obs.trim(),
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok) {
        setErroEnvio(data.erro || 'Não consegui enviar sua confirmação. Tente novamente.');
        return;
      }
      setLink(data.link || link);
      setConcluido(true);
    } catch {
      setErroEnvio('Sem conexão com o servidor. Tente novamente.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="min-h-dvh bg-paper px-4 py-8">
      <div className="mx-auto max-w-lg space-y-5">
        <div className="flex items-center justify-center gap-2.5 text-ink">
          <BrandMark className="text-brand-600" />
          <Wordmark className="text-ink" />
        </div>

        <div className="rounded-2xl border border-line bg-white p-6 shadow-sm">
          {carregando ? (
            <div className="flex flex-col items-center py-12 text-slate-500">
              <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
              <p className="mt-3 text-sm">Carregando solicitação...</p>
            </div>
          ) : erro ? (
            <div className="flex flex-col items-center py-10 text-center">
              <AlertTriangle className="h-10 w-10 text-amber-500" />
              <h1 className="mt-3 text-lg font-semibold text-ink">Link indisponível</h1>
              <p className="mt-1 text-sm text-slate-500">{erro}</p>
            </div>
          ) : concluido ? (
            <div className="flex flex-col items-center py-10 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-8 w-8" />
              </span>
              <h1 className="mt-4 text-xl font-semibold text-ink">Confirmado com sucesso!</h1>
              <p className="mt-2 text-sm text-slate-600">
                Obrigado, <strong>{link?.colaborador_nome}</strong>. Sua confirmação já foi registrada automaticamente na Tarhget Log.
              </p>
              <p className="mt-4 text-xs text-slate-400">Você já pode fechar esta página.</p>
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Envio seguro · sem senha
                </span>
                <h1 className="mt-3 text-lg font-semibold text-ink">{link?.titulo}</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Olá, <strong>{link?.colaborador_nome}</strong>
                  {link?.empresa_nome ? ` (${link.empresa_nome})` : ''}. {link?.descricao}
                </p>
              </div>

              {Array.isArray(link?.itens_lista) && link.itens_lista.length > 0 && (
                <div className="rounded-xl border border-line-soft bg-slate-50 p-3.5 text-xs">
                  <p className="mb-1.5 font-semibold text-slate-700">Itens / informações conferidos:</p>
                  <ul className="list-disc space-y-1 pl-4 text-slate-700">
                    {link.itens_lista.map((it, idx) => (
                      <li key={idx}>{String(it)}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(link?.tipo === 'foto_aso' || link?.tipo === 'recebimento_kit') && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {link.tipo === 'foto_aso'
                      ? 'Foto ou PDF do ASO realizado *'
                      : 'Foto do comprovante / kit (opcional)'}
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center hover:border-brand-300">
                    {comprovante ? (
                      <div className="space-y-2">
                        {comprovante.dataUrl.startsWith('data:image/') ? (
                          <img
                            src={comprovante.dataUrl}
                            alt="Prévia"
                            className="mx-auto max-h-48 rounded-lg border border-line object-contain"
                          />
                        ) : (
                          <FileText className="mx-auto h-10 w-10 text-brand-600" />
                        )}
                        <p className="text-xs font-medium text-emerald-700">
                          {comprovante.nome} (pronto para envio)
                        </p>
                      </div>
                    ) : (
                      <>
                        <Camera className="h-7 w-7 text-slate-400" />
                        <span className="mt-2 text-xs font-medium text-ink">
                          Tirar foto ou escolher arquivo
                        </span>
                        <span className="mt-0.5 text-[11px] text-slate-400">JPG, PNG ou PDF (até 2 MB)</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      capture="environment"
                      className="hidden"
                      onChange={selecionarArquivo}
                    />
                  </label>
                </div>
              )}

              {(link?.tipo === 'termo_ativos' || link?.tipo === 'recebimento_kit') && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      Sua assinatura {link.tipo === 'termo_ativos' ? '*' : '(opcional se anexou foto)'}
                    </label>
                    <button
                      type="button"
                      onClick={limparAssinatura}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-ink"
                    >
                      <Eraser className="h-3.5 w-3.5" />
                      Limpar
                    </button>
                  </div>
                  <div className="overflow-hidden rounded-xl border border-line bg-slate-50/40">
                    <canvas
                      ref={canvasRef}
                      width={600}
                      height={220}
                      className="h-44 w-full touch-none cursor-crosshair bg-white"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">Assine com o dedo na tela (ou mouse).</p>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Observação (opcional)</label>
                <textarea
                  rows={2}
                  value={obs}
                  onChange={(e) => setObs(e.target.value)}
                  placeholder="Algum detalhe importante?"
                  className="w-full rounded-xl border border-line p-2.5 text-xs text-ink"
                />
              </div>

              {erroEnvio && (
                <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {erroEnvio}
                </p>
              )}

              <button
                type="button"
                disabled={enviando}
                onClick={enviar}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
              >
                {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {enviando ? 'Enviando...' : 'Confirmar e Enviar'}
              </button>
            </div>
          )}
        </div>

        <p className="text-center text-[11px] text-slate-400">
          Tarhget Log Consultoria e Serviços LTDA — Fortaleza/CE
        </p>
      </div>
    </div>
  );
}
