import { useRef, useState } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowDownLeft,
  ArrowUpRight,
  Sparkles,
  Search,
  Layers,
  Link2,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  conciliarExtratoComDespesas,
  foiConciliadaNoExtrato,
  normalizarTransacoesExtrato,
  origemBaixaDespesa,
  parsearExtratoBancario,
  parsearTextoExtratoPdf,
} from '../lib/conciliacaoExtrato';
import { extrairTextoPdfLocal } from '../lib/extrairTextoPdfLocal';
import { supabase } from '../lib/supabase';
import { salvarDespesaBanco } from '../lib/despesas';
import { formatarDataBr, formatarMoeda } from '../lib/mandabem';
import { Button } from './ui';

function adicionarCarimboExtrato(observacoesAtuais, carimbo) {
  const atual = String(observacoesAtuais || '').trim();
  if (!atual) return carimbo;
  if (/conciliado\s+via\s+extrato/i.test(atual)) return atual;
  return `${carimbo} | ${atual}`.slice(0, 1500);
}

async function lerArquivoExtrato(file) {
  const buf = await file.arrayBuffer();
  const utf8 = new TextDecoder('utf-8').decode(buf);
  if (utf8.includes('\uFFFD')) {
    return new TextDecoder('iso-8859-1').decode(buf);
  }
  return utf8;
}

async function lerArquivoBase64(file) {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não consegui ler o arquivo PDF.'));
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.readAsDataURL(file);
  });
}

export default function ModalConciliarExtrato({ despesas = [], onClose, onConciliado }) {
  const inputRef = useRef(null);
  const [arrastando, setArrastando] = useState(false);
  const [lendoArquivo, setLendoArquivo] = useState(false);
  const [etapaLeitura, setEtapaLeitura] = useState('');
  const [erroLeitura, setErroLeitura] = useState('');
  const [nomeArquivo, setNomeArquivo] = useState('');
  const [origemLeitura, setOrigemLeitura] = useState('');
  const [ultimoArquivoPdf, setUltimoArquivoPdf] = useState(null);
  const [ultimoTextoPdf, setUltimoTextoPdf] = useState('');
  const [buscaSemMatch, setBuscaSemMatch] = useState('');
  const [transacoes, setTransacoes] = useState([]);
  const [direcao, setDirecao] = useState('todos');
  const [selecionadas, setSelecionadas] = useState({});
  const [confirmarJaConciliados, setConfirmarJaConciliados] = useState({});
  const [overrides, setOverrides] = useState({});
  const [vinculosManuais, setVinculosManuais] = useState({});
  const [confirmando, setConfirmando] = useState(false);

  const qtdCreditos = transacoes.filter((t) => Number(t.valor) > 0).length;
  const qtdDebitos = transacoes.filter((t) => Number(t.valor) < 0).length;

  const resReceber = transacoes.length > 0
    ? conciliarExtratoComDespesas(transacoes, despesas, { direcao: 'a_receber' })
    : null;
  const resPagar = transacoes.length > 0
    ? conciliarExtratoComDespesas(transacoes, despesas, { direcao: 'a_pagar' })
    : null;
  const matchesReceber = resReceber ? resReceber.conciliados.length + (resReceber.jaConciliados || []).length : 0;
  const matchesPagar = resPagar ? resPagar.conciliados.length + (resPagar.jaConciliados || []).length : 0;

  const resultado = conciliarExtratoComDespesas(transacoes, despesas, { direcao });
  const qtdJaNoExtrato = (resultado.jaConciliados || []).filter((it) => foiConciliadaNoExtrato(it.despesa)).length;
  const qtdJaManuais = (resultado.jaConciliados || []).length - qtdJaNoExtrato;
  const idsMatchedJa = new Set((resultado.jaConciliados || []).map((it) => it.despesa.id));
  const manuaisSemExtrato = (despesas || []).filter((d) => {
    if (origemBaixaDespesa(d) !== 'manual') return false;
    if (idsMatchedJa.has(d.id)) return false;
    if (direcao !== 'todos') {
      const dirDesp = d.direcao === 'a_pagar' ? 'a_pagar' : 'a_receber';
      if (dirDesp !== direcao) return false;
    }
    return true;
  });

  function opcoesAbertasPorDirecao(dirTx) {
    return (despesas || []).filter(
      (d) => d.status !== 'recebido' && d.status !== 'cancelado' && (d.direcao === 'a_pagar' ? 'a_pagar' : 'a_receber') === dirTx,
    );
  }

  function opcoesVinculoManual(tx) {
    const dirTx = Number(tx.valor) > 0 ? 'a_receber' : 'a_pagar';
    const mesmaDirecao = (despesas || []).filter(
      (d) => d.status !== 'cancelado' && (d.direcao === 'a_pagar' ? 'a_pagar' : 'a_receber') === dirTx,
    );
    const abertas = mesmaDirecao.filter((d) => d.status !== 'recebido');
    const recebidasSemExtrato = mesmaDirecao.filter((d) => d.status === 'recebido' && !foiConciliadaNoExtrato(d));
    return { abertas, recebidasSemExtrato };
  }

  function inicializarSelecoes(txs, dir) {
    const res = conciliarExtratoComDespesas(txs, despesas, { direcao: dir });
    const proxSel = {};
    const proxOv = {};
    for (const item of res.conciliados) {
      proxSel[item.transacao.id] = item.confianca === 'alta';
      proxOv[item.transacao.id] = item.despesa.id;
    }
    const proxJa = {};
    for (const item of (res.jaConciliados || [])) {
      if (!foiConciliadaNoExtrato(item.despesa)) {
        proxJa[item.transacao.id] = true;
      }
    }
    setSelecionadas(proxSel);
    setOverrides(proxOv);
    setConfirmarJaConciliados(proxJa);
    setVinculosManuais({});
  }

  async function analisarPdfComIa(file, textoLocal = '', { enviarPdfOriginal = false } = {}) {
    setErroLeitura('');
    setLendoArquivo(true);
    const usarBinario = enviarPdfOriginal || textoLocal.length < 80;
    setEtapaLeitura(
      usarBinario
        ? 'Analisando PDF original do extrato com IA...'
        : 'Analisando texto do extrato com IA...',
    );
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) {
        const msg = 'Sessão expirada. Entre novamente na sua conta para ler PDFs com IA.';
        setErroLeitura(msg);
        toast.error(msg);
        return;
      }

      const payload = usarBinario
        ? { modo: 'ler_extrato_pdf', arquivo_base64: await lerArquivoBase64(file), nome_arquivo: file.name }
        : { modo: 'ler_extrato_pdf', texto_extrato: textoLocal.slice(0, 35_000), nome_arquivo: file.name };

      const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/consultar-emails-outlook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify(payload),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || data?.erro) {
        const msg = data?.erro || `Erro HTTP ${resp.status} ao analisar o extrato PDF.`;
        setErroLeitura(msg);
        toast.error(msg);
        return;
      }

      const txs = normalizarTransacoesExtrato(data?.transacoes || []);
      if (txs.length === 0) {
        const msg = 'Nenhuma movimentação encontrada no PDF. Se possível, exporte o extrato em OFX ou CSV.';
        setErroLeitura(msg);
        toast.error(msg);
        return;
      }

      setNomeArquivo(file.name);
      setOrigemLeitura('ia');
      setTransacoes(txs);
      setBuscaSemMatch('');
      inicializarSelecoes(txs, direcao);
      toast.success(`${txs.length} lançamento(s) extraído(s) do PDF "${file.name}" via IA!`);
    } catch (err) {
      console.error('Erro ao ler extrato PDF:', err);
      const msg = err instanceof Error ? err.message : 'Não consegui processar o extrato PDF.';
      setErroLeitura(msg);
      toast.error(msg);
    } finally {
      setLendoArquivo(false);
      setEtapaLeitura('');
    }
  }

  async function processarArquivo(file) {
    if (!file) return;
    setErroLeitura('');
    setBuscaSemMatch('');
    setOrigemLeitura('');
    const nome = String(file.name || '').toLowerCase();
    const ehPdf = nome.endsWith('.pdf') || file.type === 'application/pdf';

    if (ehPdf) {
      if (file.size > 5 * 1024 * 1024) {
        const msg = 'O extrato PDF deve ter no máximo 5 MB.';
        setErroLeitura(msg);
        toast.error(msg);
        return;
      }
      setUltimoArquivoPdf(file);
      setLendoArquivo(true);
      setEtapaLeitura('Extraindo texto do PDF no navegador...');
      try {
        // 1) Tentativa 100% local via pdfjs-dist (instantâneo e sem custo/erro de servidor)
        const { texto } = await extrairTextoPdfLocal(file);
        setUltimoTextoPdf(texto || '');
        const txsLocais = texto ? parsearTextoExtratoPdf(texto) : [];
        const moedasNoTexto = texto ? (texto.match(/\d,\d{2}\b/g) || []).length : 0;
        const parseSuspeito = moedasNoTexto >= 6 && txsLocais.length < Math.max(2, Math.floor(moedasNoTexto / 5));

        if (txsLocais.length > 0 && !parseSuspeito) {
          setNomeArquivo(file.name);
          setOrigemLeitura('local');
          setTransacoes(txsLocais);
          inicializarSelecoes(txsLocais, direcao);
          toast.success(`${txsLocais.length} lançamento(s) lido(s) do PDF "${file.name}" localmente!`);
          return;
        }

        // 2) Fallback inteligente via Edge Function (texto estruturado ou PDF escaneado)
        await analisarPdfComIa(file, texto || '', { enviarPdfOriginal: false });
      } catch (err) {
        console.error('Erro ao ler extrato PDF:', err);
        const msg = err instanceof Error ? err.message : 'Não consegui processar o extrato PDF.';
        setErroLeitura(msg);
        toast.error(msg);
      } finally {
        setLendoArquivo(false);
        setEtapaLeitura('');
      }
      return;
    }

    setUltimoArquivoPdf(null);
    setUltimoTextoPdf('');
    try {
      const conteudo = await lerArquivoExtrato(file);
      const txs = parsearExtratoBancario(file.name, conteudo);
      if (txs.length === 0) {
        const msg = 'Nenhuma transação encontrada no arquivo. Verifique se é um extrato PDF, OFX ou CSV válido.';
        setErroLeitura(msg);
        toast.error(msg);
        return;
      }
      setNomeArquivo(file.name);
      setOrigemLeitura('local');
      setTransacoes(txs);
      inicializarSelecoes(txs, direcao);
      toast.success(`${txs.length} lançamento(s) lido(s) de "${file.name}" (100% local no navegador).`);
    } catch (err) {
      console.error('Erro ao ler extrato:', err);
      const msg = 'Não consegui ler o arquivo de extrato.';
      setErroLeitura(msg);
      toast.error(msg);
    }
  }

  function trocarDirecao(novaDir) {
    setDirecao(novaDir);
    if (transacoes.length > 0) {
      inicializarSelecoes(transacoes, novaDir);
    }
  }

  const linhasAbertasSelecionadas = resultado.conciliados
    .filter((item) => selecionadas[item.transacao.id])
    .map((item) => {
      if (item.ehLote) {
        return { tipo: 'lote', transacao: item.transacao, despesas: item.despesas || [item.despesa] };
      }
      const despId = overrides[item.transacao.id] || item.despesa.id;
      const desp = (despesas || []).find((d) => d.id === despId) || item.despesa;
      return { tipo: 'unica', transacao: item.transacao, despesa: desp };
    });

  const linhasJaSelecionadas = (resultado.jaConciliados || [])
    .filter((item) => !foiConciliadaNoExtrato(item.despesa) && confirmarJaConciliados[item.transacao.id])
    .map((item) => ({ tipo: 'ja', transacao: item.transacao, despesa: item.despesa }));

  const linhasManuaisSelecionadas = resultado.semMatch
    .filter((tx) => Boolean(vinculosManuais[tx.id]))
    .map((tx) => {
      const desp = (despesas || []).find((d) => d.id === vinculosManuais[tx.id]);
      if (!desp) return null;
      return {
        tipo: desp.status === 'recebido' ? 'ja' : 'unica',
        transacao: tx,
        despesa: desp,
      };
    })
    .filter(Boolean);

  const todasAcoes = [
    ...linhasAbertasSelecionadas,
    ...linhasJaSelecionadas,
    ...linhasManuaisSelecionadas,
  ];

  const idsDespesasMarcadas = new Set();
  let temDuplicata = false;
  let totalAcoes = 0;
  for (const acao of todasAcoes) {
    if (acao.tipo === 'lote') {
      for (const d of acao.despesas) {
        if (idsDespesasMarcadas.has(d.id)) temDuplicata = true;
        idsDespesasMarcadas.add(d.id);
        totalAcoes += 1;
      }
    } else {
      if (idsDespesasMarcadas.has(acao.despesa.id)) temDuplicata = true;
      idsDespesasMarcadas.add(acao.despesa.id);
      totalAcoes += 1;
    }
  }

  async function confirmarConciliacaoEmLote() {
    if (totalAcoes === 0) return;
    if (temDuplicata) {
      toast.error('Há duas transações apontando para a mesma despesa. Ajuste a seleção antes de confirmar.');
      return;
    }

    setConfirmando(true);
    const atualizadas = [];
    const falhas = [];
    const hoje = new Date();
    const hojeIso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    const origemArq = nomeArquivo || 'OFX/CSV';

    try {
      for (const acao of todasAcoes) {
        const { transacao } = acao;
        const dataRef = transacao.data || hojeIso;
        const dataRefBr = formatarDataBr(dataRef);
        const valorTx = Math.abs(transacao.valor);

        if (acao.tipo === 'lote') {
          const carimboLote = `Conciliado via extrato em lote (${origemArq}, ${formatarMoeda(valorTx)}) em ${dataRefBr}`;
          for (const d of acao.despesas) {
            try {
              const salvo = await salvarDespesaBanco({
                ...d,
                status: 'recebido',
                data_recebimento: dataRef,
                valor_recebido: Number(d.valor) || 0,
                observacoes: adicionarCarimboExtrato(d.observacoes, carimboLote),
              });
              atualizadas.push(salvo);
            } catch (err) {
              falhas.push(`${d.titulo}: ${err.message || 'falha'}`);
            }
          }
          continue;
        }

        const { despesa } = acao;
        const carimbo = `Conciliado via extrato (${origemArq}) em ${dataRefBr}`;
        try {
          if (acao.tipo === 'ja') {
            const salvo = await salvarDespesaBanco({
              ...despesa,
              status: 'recebido',
              data_recebimento: despesa.data_recebimento || dataRef,
              valor_recebido: (Number(despesa.valor_recebido) || 0) > 0 ? Number(despesa.valor_recebido) : valorTx,
              observacoes: adicionarCarimboExtrato(despesa.observacoes, carimbo),
            });
            atualizadas.push(salvo);
          } else {
            const valorAtual = Number(despesa.valor) || 0;
            const salvo = await salvarDespesaBanco({
              ...despesa,
              status: 'recebido',
              data_recebimento: dataRef,
              valor: valorAtual === 0 ? valorTx : valorAtual,
              valor_recebido: valorTx || valorAtual,
              observacoes: adicionarCarimboExtrato(despesa.observacoes, carimbo),
            });
            atualizadas.push(salvo);
          }
        } catch (err) {
          falhas.push(`${despesa.titulo}: ${err.message || 'falha'}`);
        }
      }

      if (atualizadas.length > 0) {
        toast.success(`${atualizadas.length} lançamento(s) conciliado(s) com o extrato!`);
        onConciliado?.(atualizadas);
      }
      if (falhas.length > 0) {
        toast.warning(`Falha em: ${falhas.join(' | ')}`, { duration: 8000 });
      } else {
        onClose?.();
      }
    } finally {
      setConfirmando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between border-b border-line-soft px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-ink">Conciliar Extrato Bancário (PDF / OFX / CSV)</h3>
              <p className="text-xs text-slate-500">
                OFX, CSV e PDFs digitais rodam localmente no navegador; PDFs escaneados ou incomuns usam fallback via IA.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Corpo */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Toggle direção + upload */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap rounded-xl border border-line bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => trocarDirecao('todos')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  direcao === 'todos' ? 'bg-white text-ink shadow-sm' : 'text-slate-500 hover:text-ink'
                }`}
              >
                Todos {transacoes.length > 0 ? `(${transacoes.length})` : ''}
              </button>
              <button
                type="button"
                onClick={() => trocarDirecao('a_receber')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  direcao === 'a_receber' ? 'bg-white text-ink shadow-sm' : 'text-slate-500 hover:text-ink'
                }`}
              >
                <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" />
                Recebimentos {transacoes.length > 0 ? `(${qtdCreditos})` : '(Créditos)'}
                {matchesReceber > 0 && (
                  <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 tabular-nums">
                    {matchesReceber}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => trocarDirecao('a_pagar')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  direcao === 'a_pagar' ? 'bg-white text-ink shadow-sm' : 'text-slate-500 hover:text-ink'
                }`}
              >
                <ArrowUpRight className="h-3.5 w-3.5 text-rose-600" />
                Pagamentos {transacoes.length > 0 ? `(${qtdDebitos})` : '(Débitos)'}
                {matchesPagar > 0 && (
                  <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800 tabular-nums">
                    {matchesPagar}
                  </span>
                )}
              </button>
            </div>

            {nomeArquivo && (
              <div className="flex flex-wrap items-center gap-2">
                {ultimoArquivoPdf && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={lendoArquivo}
                    onClick={() => analisarPdfComIa(ultimoArquivoPdf, ultimoTextoPdf, { enviarPdfOriginal: true })}
                    title="Envia o PDF original diretamente para a IA caso algum lançamento não tenha sido reconhecido"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-brand-600" />
                    Reanalisar com IA
                  </Button>
                )}
                <Button size="sm" variant="secondary" disabled={lendoArquivo} onClick={() => inputRef.current?.click()}>
                  {lendoArquivo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  {lendoArquivo ? 'Lendo PDF...' : 'Trocar arquivo'}
                </Button>
              </div>
            )}
          </div>

          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.ofx,.csv,.txt"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) processarArquivo(f);
              e.target.value = '';
            }}
          />

          {erroLeitura && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Não consegui ler o extrato</p>
                <p className="mt-0.5 break-words">{erroLeitura}</p>
              </div>
            </div>
          )}

          {lendoArquivo ? (
            <div className="flex w-full flex-col items-center justify-center rounded-2xl border border-brand-200 bg-brand-50/40 px-6 py-12 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-brand-600" />
              <p className="mt-3 text-sm font-semibold text-ink">{etapaLeitura || 'Lendo extrato PDF...'}</p>
              <p className="mt-1 text-xs text-slate-500">
                Identificando créditos, débitos, datas e descrições.
              </p>
            </div>
          ) : transacoes.length === 0 ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setArrastando(true);
              }}
              onDragLeave={() => setArrastando(false)}
              onDrop={(e) => {
                e.preventDefault();
                setArrastando(false);
                const f = e.dataTransfer?.files?.[0];
                if (f) processarArquivo(f);
              }}
              className={`flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
                arrastando
                  ? 'border-brand-500 bg-brand-50/50'
                  : 'border-slate-200 bg-slate-50/50 hover:border-brand-300 hover:bg-slate-50'
              }`}
            >
              <Upload className="h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-ink">
                Arraste seu extrato aqui ou clique para selecionar
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Aceita arquivos <strong>.pdf</strong> (até 5 MB), <strong>.ofx</strong>, <strong>.csv</strong> ou <strong>.txt</strong> (Itaú, Bradesco, Santander, BB, Inter, Nubank, Sicoob, Cora…)
              </p>
            </button>
          ) : (
            <>
              {/* Resumo */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-line-soft bg-slate-50/60 p-3">
                  <p className="text-[11px] text-slate-500">Transações</p>
                  <p className="mt-0.5 text-lg font-semibold text-ink tabular-nums">{resultado.totalTransacoes}</p>
                  {origemLeitura && (
                    <p className="text-[10px] text-slate-400">
                      Leitura: {origemLeitura === 'ia' ? 'IA (PDF)' : 'Local'}
                    </p>
                  )}
                </div>
                <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-3">
                  <p className="text-[11px] text-brand-800">Prontas p/ baixa</p>
                  <p className="mt-0.5 text-lg font-semibold text-brand-950 tabular-nums">{resultado.conciliados.length}</p>
                  {resultado.totalValorSugerido > 0 && (
                    <p className="text-[10px] text-brand-700 tabular-nums">{formatarMoeda(resultado.totalValorSugerido)}</p>
                  )}
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                  <p className="text-[11px] text-emerald-800">Já pagas / recebidas</p>
                  <p className="mt-0.5 text-lg font-semibold text-emerald-950 tabular-nums">{(resultado.jaConciliados || []).length}</p>
                  {resultado.totalValorJaConciliado > 0 && (
                    <p className="text-[10px] text-emerald-700 tabular-nums">{formatarMoeda(resultado.totalValorJaConciliado)}</p>
                  )}
                  {(resultado.jaConciliados || []).length > 0 && (
                    <p className="mt-0.5 text-[10px] font-medium tabular-nums">
                      <span className="text-emerald-700">{qtdJaNoExtrato} no extrato</span>
                      {' · '}
                      <span className="text-amber-700">{qtdJaManuais} manual(is)</span>
                    </p>
                  )}
                </div>
                <div className="rounded-xl border border-line-soft bg-white p-3">
                  <p className="text-[11px] text-slate-500">Sem match</p>
                  <p className="mt-0.5 text-lg font-semibold text-slate-700 tabular-nums">{resultado.semMatch.length}</p>
                </div>
              </div>

              {resultado.conciliados.length === 0 && (resultado.jaConciliados || []).length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-xs text-amber-900">
                  <div className="flex items-center gap-2 font-medium">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    Nenhuma despesa coincidiu automaticamente com os valores deste extrato.
                  </div>
                  <p className="mt-1 opacity-85">
                    Você pode vincular manualmente qualquer transação abaixo, alternar o filtro acima ou clicar em <strong>Reanalisar com IA</strong> para reler o PDF original.
                  </p>
                </div>
              ) : null}

              {resultado.conciliados.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-line-soft">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-line-soft bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="w-10 px-3 py-2.5">
                          <input
                            type="checkbox"
                            aria-label="Selecionar todas"
                            checked={
                              resultado.conciliados.length > 0 &&
                              resultado.conciliados.every((it) => selecionadas[it.transacao.id])
                            }
                            onChange={(e) => {
                              const marcar = e.target.checked;
                              const prox = {};
                              for (const it of resultado.conciliados) {
                                prox[it.transacao.id] = marcar;
                              }
                              setSelecionadas(prox);
                            }}
                            className="rounded border-line"
                          />
                        </th>
                        <th className="px-3 py-2.5">Transação no extrato</th>
                        <th className="px-3 py-2.5 text-right">Valor</th>
                        <th className="px-3 py-2.5">Confiança</th>
                        <th className="px-3 py-2.5">Despesa vinculada</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-soft">
                      {resultado.conciliados.map((item) => {
                        const tx = item.transacao;
                        const marcada = Boolean(selecionadas[tx.id]);
                        const despEscolhida = overrides[tx.id] || item.despesa.id;
                        const dirTx = Number(tx.valor) > 0 ? 'a_receber' : 'a_pagar';
                        const opcoesAbertas = opcoesAbertasPorDirecao(dirTx);

                        return (
                          <tr key={tx.id} className={marcada ? 'bg-emerald-50/25' : 'bg-white'}>
                            <td className="px-3 py-2.5 align-top">
                              <input
                                type="checkbox"
                                checked={marcada}
                                onChange={(e) =>
                                  setSelecionadas((prev) => ({ ...prev, [tx.id]: e.target.checked }))
                                }
                                className="mt-1 rounded border-line"
                              />
                            </td>
                            <td className="px-3 py-2.5 align-top">
                              <p className="font-medium text-ink">
                                <span
                                  className={`mr-1.5 inline-flex items-center rounded px-1 py-0.5 text-[9px] font-semibold ${
                                    dirTx === 'a_pagar' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                                  }`}
                                >
                                  {dirTx === 'a_pagar' ? 'Saída' : 'Entrada'}
                                </span>
                                {tx.descricao}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                                {tx.data ? formatarDataBr(tx.data) : 'Sem data'}
                                {item.motivos?.length ? ` · ${item.motivos.join(', ')}` : ''}
                              </p>
                            </td>
                            <td className="px-3 py-2.5 align-top text-right font-semibold text-ink tabular-nums whitespace-nowrap">
                              {formatarMoeda(Math.abs(tx.valor))}
                            </td>
                            <td className="px-3 py-2.5 align-top whitespace-nowrap">
                              <div className="flex flex-col items-start gap-1">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${
                                    item.confianca === 'alta'
                                      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                                      : 'bg-amber-50 text-amber-800 ring-amber-200'
                                  }`}
                                >
                                  {item.confianca === 'alta' ? (
                                    <CheckCircle2 className="h-3 w-3" />
                                  ) : (
                                    <AlertCircle className="h-3 w-3" />
                                  )}
                                  {item.confianca === 'alta' ? 'Alta' : 'Média'}
                                </span>
                                {item.ehLote && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">
                                    <Layers className="h-3 w-3" />
                                    Lote ({item.despesas.length} NDs)
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 align-top min-w-[260px]">
                              {item.ehLote ? (
                                <ul className="space-y-1 rounded-lg border border-indigo-100 bg-indigo-50/40 p-2 text-[11px]">
                                  {item.despesas.map((d) => (
                                    <li key={d.id} className="flex items-center justify-between gap-2">
                                      <span className="truncate text-ink">
                                        {d.empresa_nome ? <strong>{d.empresa_nome}</strong> : null}
                                        {d.empresa_nome ? ' — ' : ''}
                                        {d.titulo}
                                        {d.numero_documento ? ` (Doc. ${d.numero_documento})` : ''}
                                      </span>
                                      <span className="shrink-0 font-semibold tabular-nums text-indigo-900">
                                        {formatarMoeda(Number(d.valor) || 0)}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <select
                                  value={despEscolhida}
                                  onChange={(e) =>
                                    setOverrides((prev) => ({ ...prev, [tx.id]: e.target.value }))
                                  }
                                  className="h-8 w-full rounded-lg border border-line bg-white px-2 text-xs text-ink"
                                >
                                  {opcoesAbertas.map((d) => (
                                    <option key={d.id} value={d.id}>
                                      {d.empresa_nome ? `${d.empresa_nome} — ` : ''}
                                      {d.titulo}
                                      {d.numero_documento ? ` (Doc. ${d.numero_documento})` : ''}
                                      {` · ${formatarMoeda(Number(d.valor) || 0)}`}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {(resultado.jaConciliados || []).length > 0 && (
                <div className="overflow-hidden rounded-xl border border-emerald-200 bg-emerald-50/25">
                  <div className="flex items-center justify-between border-b border-emerald-200/80 bg-emerald-50/80 px-4 py-2.5 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      Já recebidas / pagas e encontradas no extrato ({resultado.jaConciliados.length})
                    </span>
                    <span className="font-semibold text-emerald-800 tabular-nums">
                      {formatarMoeda(resultado.totalValorJaConciliado)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-emerald-100 bg-white/60 text-[10px] uppercase tracking-wider text-emerald-800/80">
                        <tr>
                          <th className="w-10 px-3 py-2"></th>
                          <th className="px-3 py-2">Transação no extrato</th>
                          <th className="px-3 py-2 text-right">Valor</th>
                          <th className="px-3 py-2">Lançamento confirmado</th>
                          <th className="px-4 py-2 text-right">Situação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-emerald-100/80">
                        {resultado.jaConciliados.map((item) => {
                          const jaCarimbada = foiConciliadaNoExtrato(item.despesa);
                          const marcarRegistro = Boolean(confirmarJaConciliados[item.transacao.id]);
                          return (
                            <tr key={`ja-${item.transacao.id}`} className="bg-white/70">
                              <td className="px-3 py-2.5 align-top">
                                {!jaCarimbada ? (
                                  <input
                                    type="checkbox"
                                    checked={marcarRegistro}
                                    onChange={(e) =>
                                      setConfirmarJaConciliados((prev) => ({
                                        ...prev,
                                        [item.transacao.id]: e.target.checked,
                                      }))
                                    }
                                    title="Registrar no extrato"
                                    aria-label={`Registrar no extrato: ${item.despesa.titulo}`}
                                    className="mt-1 rounded border-emerald-300"
                                  />
                                ) : (
                                  <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600" />
                                )}
                              </td>
                              <td className="px-3 py-2.5 align-top">
                                <p className="font-medium text-ink">{item.transacao.descricao}</p>
                                <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                                  {item.transacao.data ? formatarDataBr(item.transacao.data) : 'Sem data'}
                                  {item.motivos?.length ? ` · ${item.motivos.join(', ')}` : ''}
                                </p>
                              </td>
                              <td className="px-3 py-2.5 align-top text-right font-semibold text-emerald-900 tabular-nums whitespace-nowrap">
                                {formatarMoeda(Math.abs(item.transacao.valor))}
                              </td>
                              <td className="px-3 py-2.5 align-top">
                                <p className="font-medium text-ink">
                                  {item.despesa.empresa_nome ? `${item.despesa.empresa_nome} — ` : ''}
                                  {item.despesa.titulo}
                                </p>
                                {item.despesa.numero_documento && (
                                  <p className="mt-0.5 text-[11px] text-slate-400">
                                    Doc. {item.despesa.numero_documento}
                                  </p>
                                )}
                              </td>
                              <td className="px-4 py-2.5 align-top text-right whitespace-nowrap">
                                {jaCarimbada ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                    <CheckCircle2 className="h-3 w-3" />
                                    Conciliado no extrato
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                                    <UserCheck className="h-3 w-3" />
                                    Marcado manualmente → Conciliar
                                    {item.despesa.data_recebimento ? ` · ${formatarDataBr(item.despesa.data_recebimento)}` : ''}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {manuaisSemExtrato.length > 0 && (
                <details className="rounded-xl border border-amber-200 bg-amber-50/40 px-4 py-2.5 text-xs">
                  <summary className="cursor-pointer inline-flex items-center gap-1.5 font-semibold text-amber-900">
                    <UserCheck className="h-3.5 w-3.5 text-amber-700" />
                    Marcados manualmente sem correspondência neste extrato ({manuaisSemExtrato.length})
                  </summary>
                  <p className="mt-1.5 text-[11px] text-amber-800/90">
                    Estes lançamentos foram baixados manualmente e não foram encontrados automaticamente neste extrato. Se foram pagos com outro valor ou descrição, vincule-os na seção abaixo.
                  </p>
                  <ul className="mt-2 max-h-44 divide-y divide-amber-200/70 overflow-y-auto rounded-lg border border-amber-200/70 bg-white/80">
                    {manuaisSemExtrato.map((d) => (
                      <li key={`man-${d.id}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-ink">
                            {d.empresa_nome ? `${d.empresa_nome} — ` : ''}
                            {d.titulo}
                            {d.numero_documento ? (
                              <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                                Doc. {d.numero_documento}
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[10px] text-slate-400 tabular-nums">
                            {d.data_recebimento ? `Pago em ${formatarDataBr(d.data_recebimento)}` : 'Sem data de pagamento'}
                          </p>
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums text-amber-900">
                          {formatarMoeda(Number(d.valor_recebido) || Number(d.valor) || 0)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {resultado.semMatch.length > 0 && (() => {
                const q = buscaSemMatch.trim().toLowerCase();
                const semMatchFiltradas = q
                  ? resultado.semMatch.filter((tx) =>
                      `${tx.descricao} ${tx.data} ${Math.abs(tx.valor).toFixed(2)} ${formatarMoeda(Math.abs(tx.valor))}`
                        .toLowerCase()
                        .includes(q),
                    )
                  : resultado.semMatch;
                const abrirAuto = resultado.conciliados.length === 0 && (resultado.jaConciliados || []).length === 0;
                return (
                  <details open={abrirAuto} className="rounded-xl border border-line-soft bg-slate-50/50 px-4 py-2.5 text-xs">
                    <summary className="cursor-pointer font-medium text-slate-600">
                      Ver {resultado.semMatch.length} transação(ões) sem correspondência (vincular manualmente)
                    </summary>
                    <div className="relative mt-2">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={buscaSemMatch}
                        onChange={(e) => setBuscaSemMatch(e.target.value)}
                        placeholder="Filtrar transações por nome, valor ou data..."
                        className="h-8 w-full rounded-lg border border-line bg-white pl-8 pr-3 text-xs text-ink"
                      />
                    </div>
                    <ul className="mt-2 max-h-64 divide-y divide-line-soft overflow-y-auto">
                      {semMatchFiltradas.map((tx) => {
                        const vinculoAtual = vinculosManuais[tx.id] || '';
                        const { abertas, recebidasSemExtrato } = opcoesVinculoManual(tx);
                        const ehSaida = Number(tx.valor) < 0;
                        return (
                          <li
                            key={tx.id}
                            className={`flex flex-col gap-1.5 py-2 sm:flex-row sm:items-center sm:justify-between ${
                              vinculoAtual ? 'rounded-lg bg-emerald-50/60 px-2' : ''
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5 text-slate-700">
                                <span
                                  className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-semibold ${
                                    ehSaida ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                                  }`}
                                >
                                  {ehSaida ? 'Saída' : 'Entrada'}
                                </span>
                                <span className="shrink-0 tabular-nums text-slate-400">
                                  {tx.data ? `${formatarDataBr(tx.data)} · ` : ''}
                                </span>
                                <span className="truncate">{tx.descricao}</span>
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-semibold tabular-nums text-slate-800 whitespace-nowrap">
                                {formatarMoeda(Math.abs(tx.valor))}
                              </span>
                              <div className="relative flex items-center gap-1">
                                <Link2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <select
                                  value={vinculoAtual}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setVinculosManuais((prev) => {
                                      const next = { ...prev };
                                      if (val) next[tx.id] = val;
                                      else delete next[tx.id];
                                      return next;
                                    });
                                  }}
                                  className={`h-7 max-w-[210px] rounded-md border px-2 text-[11px] ${
                                    vinculoAtual
                                      ? 'border-emerald-300 bg-white text-emerald-900 font-medium'
                                      : 'border-line bg-white text-slate-600'
                                  }`}
                                >
                                  <option value="">Vincular a lançamento...</option>
                                  {abertas.length > 0 && (
                                    <optgroup label="Em aberto">
                                      {abertas.map((d) => (
                                        <option key={d.id} value={d.id}>
                                          {d.empresa_nome ? `${d.empresa_nome} — ` : ''}
                                          {d.titulo}
                                          {d.numero_documento ? ` (Doc. ${d.numero_documento})` : ''}
                                          {` · ${formatarMoeda(Number(d.valor) || 0)}`}
                                        </option>
                                      ))}
                                    </optgroup>
                                  )}
                                  {recebidasSemExtrato.length > 0 && (
                                    <optgroup label="Já recebidas / pagas (registrar extrato)">
                                      {recebidasSemExtrato.map((d) => (
                                        <option key={d.id} value={d.id}>
                                          {d.empresa_nome ? `${d.empresa_nome} — ` : ''}
                                          {d.titulo}
                                          {d.numero_documento ? ` (Doc. ${d.numero_documento})` : ''}
                                          {` · ${formatarMoeda(Number(d.valor_recebido) || Number(d.valor) || 0)}`}
                                        </option>
                                      ))}
                                    </optgroup>
                                  )}
                                </select>
                                {vinculoAtual && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setVinculosManuais((prev) => {
                                        const next = { ...prev };
                                        delete next[tx.id];
                                        return next;
                                      })
                                    }
                                    className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-ink"
                                    title="Desvincular"
                                    aria-label="Desvincular"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                      {semMatchFiltradas.length === 0 && (
                        <li className="py-2 text-center text-slate-400">Nenhuma transação encontrada para &quot;{buscaSemMatch}&quot;.</li>
                      )}
                    </ul>
                  </details>
                );
              })()}

              {ultimoTextoPdf && (() => {
                const linhasDiag = ultimoTextoPdf.split(/\r?\n/).filter(Boolean);
                return (
                  <details className="rounded-xl border border-line-soft bg-white px-4 py-2 text-[11px] text-slate-500">
                    <summary className="cursor-pointer font-medium">
                      Diagnóstico da leitura do PDF ({linhasDiag.length} linha(s) · origem: {origemLeitura === 'ia' ? 'IA' : 'local'})
                    </summary>
                    <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2.5 font-mono text-[10px] text-slate-600">
                      {linhasDiag.slice(0, 40).join('\n')}
                      {linhasDiag.length > 40 ? `\n... (+${linhasDiag.length - 40} linha(s))` : ''}
                    </pre>
                  </details>
                );
              })()}
            </>
          )}
        </div>

        {/* Rodapé */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft bg-slate-50/70 px-6 py-3.5">
          <p className="text-xs text-slate-500">
            {nomeArquivo ? (
              <>Arquivo: <strong className="text-ink">{nomeArquivo}</strong></>
            ) : (
              'Selecione um arquivo PDF, OFX ou CSV para iniciar'
            )}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose}>Cancelar</Button>
            <Button
              disabled={confirmando || totalAcoes === 0}
              onClick={confirmarConciliacaoEmLote}
            >
              {confirmando ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {confirmando
                ? 'Conciliando...'
                : `Confirmar conciliação (${totalAcoes})`}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
