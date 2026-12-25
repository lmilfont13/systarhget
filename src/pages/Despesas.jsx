import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus, Search, X, Save, Trash2, CheckCircle2, Calendar,
  Send, Copy, MoreHorizontal, FileSpreadsheet, FileDown, Download, Wallet, MessageCircle,
  Users, History, ExternalLink, RefreshCw, ArrowDownLeft, ArrowUpRight,
  Sparkles, Mail, ClipboardPaste, SlidersHorizontal, Loader2, ShieldCheck, AlertTriangle, Clock, Repeat, UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import { listarEmpresas } from '../lib/dados';
import { listarTomadoresBanco } from '../lib/modelosDespesa';
import { CC_PADRAO_HOMOLOGACAO } from '../lib/homologacao';
import { baixarPdfDespesas } from '../pdf/despesasPdf';
import {
  calcularPeriodoAtalho,
  dataBrParaIso,
  formatarDataBr,
  formatarMoeda,
  mascaraDataBr,
  normalizarTexto,
} from '../lib/mandabem';
import {
  avaliarSituacaoDespesa,
  calcularResumoDespesas,
  CATEGORIAS_DESPESA,
  enviarCobrancaDespesaEmail,
  excluirDespesaBanco,
  extrairCompetenciaDespesa,
  FORMAS_PAGAMENTO,
  gerarCobrancaLoteDespesasPorCliente,
  gerarCsvDespesas,
  gerarMensagemCobrancaDespesa,
  importarDespesasExtraidasBanco,
  importarReembolsosParaDespesasBanco,
  listarCobrancasDespesaBanco,
  listarDespesasBanco,
  montarLinkWhatsApp,
  ordenarDespesasPorUrgencia,
  registrarCobrancaDespesaBanco,
  salvarDespesaBanco,
  STATUS_DESPESA,
} from '../lib/despesas';
import { PageHeader, Panel, Button } from '../components/ui';
import ModalConciliarExtrato from '../components/ModalConciliarExtrato';
import { extrairInfoConciliacaoExtrato, origemBaixaDespesa } from '../lib/conciliacaoExtrato';
import ModalReguaCobranca from '../components/ModalReguaCobranca';
import ModalRecorrentes from '../components/ModalRecorrentes';
import { listarFilaReguaBanco } from '../lib/reguaCobranca';

function hojeIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatarDataHoraCurta(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const d = String(dt.getDate()).padStart(2, '0');
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const h = String(dt.getHours()).padStart(2, '0');
  const min = String(dt.getMinutes()).padStart(2, '0');
  return `${d}/${m} ${h}:${min}`;
}

function rotuloMes(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [ano, mes] = ym.split('-');
  const nomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  return `${nomes[Number(mes) - 1] || mes}/${ano}`;
}

function despesaEmBranco() {
  return {
    titulo: '',
    categoria: 'Reembolso',
    direcao: 'a_receber',
    empresa_nome: '',
    tomador_id: '',
    tomador_razao: '',
    contato_nome: '',
    contato_email: '',
    contato_telefone: '',
    competencia: '',
    numero_documento: '',
    valor: '',
    valor_recebido: '',
    data_lancamento: hojeIso(),
    data_vencimento: '',
    data_programada: '',
    data_recebimento: '',
    status: 'lancado',
    forma_pagamento: '',
    observacoes: '',
  };
}

function InputDataBr({ value, onChange, className = '', placeholder = 'DD/MM/AAAA' }) {
  const [rascunho, setRascunho] = useState(null);
  const texto = rascunho ?? (value ? formatarDataBr(value) : '');
  return (
    <input
      type="text"
      inputMode="numeric"
      maxLength={10}
      placeholder={placeholder}
      value={texto}
      onChange={(e) => {
        const masc = mascaraDataBr(e.target.value);
        if (masc === '') {
          setRascunho(null);
          onChange('');
          return;
        }
        if (masc.length === 10) {
          const iso = dataBrParaIso(masc);
          if (iso) {
            setRascunho(null);
            onChange(iso);
            return;
          }
        }
        setRascunho(masc);
      }}
      onBlur={() => setRascunho(null)}
      className={`tabular-nums ${className}`}
    />
  );
}

function badgeSituacao(av, status) {
  if (status === 'recebido') {
    return { label: 'Recebido', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' };
  }
  if (status === 'cancelado') {
    return { label: 'Cancelado', cls: 'bg-slate-100 text-slate-400 ring-slate-200' };
  }
  if (av.vencida) {
    return {
      label: `Vencida · ${av.diasAtraso}d`,
      cls: 'bg-rose-50 text-rose-700 ring-rose-200',
    };
  }
  if (av.situacao === 'vence_hoje') {
    return { label: 'Vence hoje', cls: 'bg-amber-50 text-amber-800 ring-amber-200' };
  }
  if (av.situacao === 'vence_breve') {
    return {
      label: `Vence em ${av.diasAteVencimento}d`,
      cls: 'bg-amber-50 text-amber-700 ring-amber-200',
    };
  }
  if (status === 'contestada') {
    return { label: 'Em conferência', cls: 'bg-amber-50 text-amber-800 ring-amber-200' };
  }
  if (status === 'programado') {
    return { label: 'Programado', cls: 'bg-sky-50 text-sky-700 ring-sky-200' };
  }
  return { label: 'Lançado', cls: 'bg-slate-100 text-slate-700 ring-slate-200' };
}

export default function Despesas() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [despesas, setDespesas] = useState([]);
  const [tomadores, setTomadores] = useState([]);
  const [empresas, setEmpresas] = useState([]);
  const [carregando, setCarregando] = useState(true);

  const [filaAtiva, setFilaAtiva] = useState('abertas');
  const [filtroDirecao, setFiltroDirecao] = useState('a_receber');
  const [filtroCliente, setFiltroCliente] = useState('todos');
  const [filtroMes, setFiltroMes] = useState('todos');
  const [busca, setBusca] = useState('');

  const [statusMenuId, setStatusMenuId] = useState(null);
  const [menuMaisAberto, setMenuMaisAberto] = useState(false);
  const menuMaisRef = useRef(null);

  const [selecionadaId, setSelecionadaId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [historicoCobrancas, setHistoricoCobrancas] = useState([]);
  const [carregandoHist, setCarregandoHist] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const [modalNovo, setModalNovo] = useState(false);
  const [novoForm, setNovoForm] = useState(despesaEmBranco);

  const [modalProgramar, setModalProgramar] = useState(null);
  const [dataProgInput, setDataProgInput] = useState(hojeIso);

  const [modalCobrar, setModalCobrar] = useState(null);
  const [enviandoEmail, setEnviandoEmail] = useState(false);

  const [modalLote, setModalLote] = useState(false);
  const [loteAtivoId, setLoteAtivoId] = useState('');
  const [rascunhosLote, setRascunhosLote] = useState({});
  const [enviandoLote, setEnviandoLote] = useState(false);
  const [importando, setImportando] = useState(false);
  const [exportandoPdf, setExportandoPdf] = useState(false);

  // Sincronização IMAP + IA de Despesas
  const periodoInicial = calcularPeriodoAtalho('30d');
  const [painelSyncAberto, setPainelSyncAberto] = useState(false);
  const [mostrarOpcoesEmail, setMostrarOpcoesEmail] = useState(false);
  const [consultandoEmail, setConsultandoEmail] = useState(false);
  const [buscaProgresso, setBuscaProgresso] = useState(null);
  const [filtroAssuntoEmail, setFiltroAssuntoEmail] = useState('');
  const [atalhoPeriodo, setAtalhoPeriodo] = useState('30d');
  const [startDateBr, setStartDateBr] = useState(periodoInicial.inicio);
  const [endDateBr, setEndDateBr] = useState(periodoInicial.fim);
  const [caixaEmail, setCaixaEmail] = useState('vanessa.freitas@tarhgetfortaleza.com.br');
  const [forcarReanalise, setForcarReanalise] = useState(false);
  const assuntoEmailRef = useRef(null);

  // Modal colar texto de e-mail financeiro
  const [modalTexto, setModalTexto] = useState(false);
  const [textoEmail, setTextoEmail] = useState('');
  const [analisandoTexto, setAnalisandoTexto] = useState(false);

  // Modal conciliação de extrato OFX / CSV
  const [modalConciliar, setModalConciliar] = useState(false);

  // Modal régua automática de cobrança & faturamento recorrente
  const [modalRegua, setModalRegua] = useState(false);
  const [reguaPendentes, setReguaPendentes] = useState(0);
  const [modalRecorrentes, setModalRecorrentes] = useState(false);

  async function carregarTudo() {
    setCarregando(true);
    try {
      const [dList, tList, eList] = await Promise.all([
        listarDespesasBanco(),
        listarTomadoresBanco().catch(() => []),
        listarEmpresas().catch(() => []),
      ]);
      setDespesas(dList);
      setTomadores(tList);
      setEmpresas(eList || []);
    } catch (err) {
      console.error('Erro ao carregar despesas:', err);
      toast.error('Não consegui carregar as despesas.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    let cancelado = false;
    Promise.all([
      listarDespesasBanco(),
      listarTomadoresBanco().catch(() => []),
      listarEmpresas().catch(() => []),
      listarFilaReguaBanco().catch(() => []),
    ])
      .then(([dList, tList, eList, filaList]) => {
        if (cancelado) return;
        setDespesas(dList);
        setTomadores(tList);
        setEmpresas(eList || []);
        setReguaPendentes((filaList || []).filter((i) => i.status === 'pendente').length);
      })
      .catch((err) => {
        console.error('Erro ao carregar despesas:', err);
        if (!cancelado) toast.error('Não consegui carregar as despesas.');
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });
    return () => { cancelado = true; };
  }, []);

  useEffect(() => {
    const filtroUrl = searchParams.get('filtro');
    const abrirUrl = searchParams.get('abrir');
    const novoUrl = searchParams.get('novo');
    if (!filtroUrl && !abrirUrl && novoUrl !== '1') return undefined;

    let cancelado = false;
    queueMicrotask(() => {
      if (cancelado) return;
      const next = new URLSearchParams(searchParams);
      let limpou = false;
      if (filtroUrl && ['abertas', 'vencidas', 'vence_7d', 'lancado', 'programado', 'recebido', 'todas'].includes(filtroUrl)) {
        setFilaAtiva(filtroUrl);
        next.delete('filtro');
        limpou = true;
      }
      if (novoUrl === '1') {
        setModalNovo(true);
        next.delete('novo');
        limpou = true;
      }
      if (abrirUrl && despesas.length > 0) {
        const alvo = despesas.find((d) => d.id === abrirUrl);
        if (alvo) {
          abrirGaveta(alvo);
          next.delete('abrir');
          limpou = true;
        }
      }
      if (limpou) {
        setSearchParams(next, { replace: true });
      }
    });
    return () => { cancelado = true; };
  }, [searchParams, despesas, setSearchParams]);

  useEffect(() => {
    if (!menuMaisAberto) return undefined;
    const fechar = (ev) => {
      if (!menuMaisRef.current?.contains(ev.target)) setMenuMaisAberto(false);
    };
    window.addEventListener('mousedown', fechar);
    return () => window.removeEventListener('mousedown', fechar);
  }, [menuMaisAberto]);

  function abrirGaveta(item) {
    setStatusMenuId(null);
    setSelecionadaId(item.id);
    setEditForm({
      ...item,
      valor: item.valor ?? '',
      valor_recebido: item.valor_recebido ?? '',
      data_lancamento: item.data_lancamento || '',
      data_vencimento: item.data_vencimento || '',
      data_programada: item.data_programada || '',
      data_recebimento: item.data_recebimento || '',
    });
    setCarregandoHist(true);
    listarCobrancasDespesaBanco(item.id)
      .then((h) => setHistoricoCobrancas(h))
      .catch(() => setHistoricoCobrancas([]))
      .finally(() => setCarregandoHist(false));
  }

  function aplicarPresetTomador(setter, tomadorId) {
    const t = tomadores.find((x) => x.id === tomadorId);
    if (!t) return;
    setter((prev) => ({
      ...prev,
      tomador_id: t.id,
      empresa_nome: prev.empresa_nome || t.cliente || t.label || '',
      tomador_razao: t.razaoSocial || '',
      contato_nome: t.contato || t.gestor || '',
      contato_email: t.email || '',
      contato_telefone: t.telefone || '',
    }));
  }

  async function salvarNovaDespesa(e) {
    e.preventDefault();
    if (!novoForm.titulo.trim()) {
      toast.error('Informe a descrição da despesa.');
      return;
    }
    setSalvando(true);
    try {
      const criado = await salvarDespesaBanco(novoForm);
      setDespesas((prev) => [criado, ...prev]);
      setModalNovo(false);
      setNovoForm(despesaEmBranco());
      toast.success('Despesa lançada com sucesso!');
    } catch (err) {
      toast.error(err.message || 'Erro ao salvar despesa.');
    } finally {
      setSalvando(false);
    }
  }

  async function salvarEdicaoGaveta(e) {
    e?.preventDefault();
    if (!editForm?.titulo?.trim()) {
      toast.error('Informe a descrição da despesa.');
      return;
    }
    setSalvando(true);
    try {
      const atualizado = await salvarDespesaBanco(editForm);
      setDespesas((prev) => prev.map((d) => (d.id === atualizado.id ? atualizado : d)));
      setEditForm({
        ...atualizado,
        valor: atualizado.valor ?? '',
        valor_recebido: atualizado.valor_recebido ?? '',
      });
      toast.success('Alterações salvas!');
    } catch (err) {
      toast.error(err.message || 'Erro ao atualizar despesa.');
    } finally {
      setSalvando(false);
    }
  }

  async function excluirDespesa(item) {
    if (!window.confirm(`Excluir o lançamento "${item.titulo}"?`)) return;
    try {
      await excluirDespesaBanco(item.id);
      setDespesas((prev) => prev.filter((d) => d.id !== item.id));
      if (selecionadaId === item.id) {
        setSelecionadaId(null);
        setEditForm(null);
      }
      toast.success('Lançamento excluído.');
    } catch {
      toast.error('Não consegui excluir o lançamento.');
    }
  }

  async function alterarStatusRapido(item, novoStatus) {
    setStatusMenuId(null);
    if (novoStatus === 'programado' && !item.data_programada) {
      setDataProgInput(item.data_vencimento || hojeIso());
      setModalProgramar(item);
      return;
    }
    const patch = { ...item, status: novoStatus };
    if (novoStatus === 'recebido') {
      patch.data_recebimento = item.data_recebimento || hojeIso();
      patch.valor_recebido = Number(item.valor_recebido) > 0 ? item.valor_recebido : item.valor;
    }
    try {
      const atual = await salvarDespesaBanco(patch);
      setDespesas((prev) => prev.map((d) => (d.id === atual.id ? atual : d)));
      if (selecionadaId === atual.id) setEditForm(atual);
      toast.success(
        novoStatus === 'recebido'
          ? 'Marcado como recebido hoje!'
          : `Status atualizado para ${STATUS_DESPESA.find((s) => s.id === novoStatus)?.label || novoStatus}.`,
      );
    } catch (err) {
      toast.error(err.message || 'Erro ao atualizar status.');
    }
  }

  async function confirmarProgramacao() {
    if (!modalProgramar || !dataProgInput) {
      toast.error('Informe a data programada.');
      return;
    }
    try {
      const atual = await salvarDespesaBanco({
        ...modalProgramar,
        status: 'programado',
        data_programada: dataProgInput,
      });
      setDespesas((prev) => prev.map((d) => (d.id === atual.id ? atual : d)));
      if (selecionadaId === atual.id) setEditForm(atual);
      setModalProgramar(null);
      toast.success(`Programado para ${formatarDataBr(dataProgInput)}!`);
    } catch (err) {
      toast.error(err.message || 'Falha ao programar data.');
    }
  }

  function abrirModalCobrar(item) {
    const msg = gerarMensagemCobrancaDespesa(item);
    setModalCobrar({
      item,
      para: item.contato_email || '',
      cc: CC_PADRAO_HOMOLOGACAO,
      assunto: msg.assunto,
      corpo: msg.corpoEmail,
      whatsapp: msg.textoWhatsApp,
      telefone: item.contato_telefone || '',
    });
  }

  async function enviarCobrancaIndividualEmail() {
    if (!modalCobrar?.para?.trim()) {
      toast.error('Informe o e-mail do destinatário.');
      return;
    }
    setEnviandoEmail(true);
    try {
      await enviarCobrancaDespesaEmail({
        despesaIds: [modalCobrar.item.id],
        para: modalCobrar.para.trim(),
        cc: (modalCobrar.cc || '').trim(),
        assunto: modalCobrar.assunto,
        corpo: modalCobrar.corpo,
      });
      const rec = await listarDespesasBanco();
      setDespesas(rec);
      if (selecionadaId === modalCobrar.item.id) {
        const hist = await listarCobrancasDespesaBanco(modalCobrar.item.id).catch(() => []);
        setHistoricoCobrancas(hist);
      }
      toast.success('Cobrança enviada via SMTP e registrada no histórico!');
      setModalCobrar(null);
    } catch (err) {
      toast.error(err.message || 'Falha ao enviar cobrança por e-mail.');
    } finally {
      setEnviandoEmail(false);
    }
  }

  async function acionarWhatsAppDespesa(item, telefone, texto) {
    const link = montarLinkWhatsApp(telefone, texto);
    if (link) {
      window.open(link, '_blank', 'noopener,noreferrer');
      toast.success('WhatsApp aberto com a mensagem pronta!');
    } else {
      await navigator.clipboard.writeText(texto).catch(() => {});
      toast.warning('Sem telefone cadastrado — mensagem copiada para colar no WhatsApp.');
    }
    try {
      await registrarCobrancaDespesaBanco({
        despesa_id: item.id,
        canal: 'whatsapp',
        para: telefone || item.empresa_nome || 'WhatsApp',
        mensagem: texto,
      });
      const rec = await listarDespesasBanco();
      setDespesas(rec);
      if (selecionadaId === item.id) {
        const hist = await listarCobrancasDespesaBanco(item.id).catch(() => []);
        setHistoricoCobrancas(hist);
      }
    } catch {
      // não interrompe UX
    }
  }

  async function enviarCobrancaLoteCliente(grupo) {
    const rasc = rascunhosLote[grupo.id] || {
      para: grupo.email,
      cc: CC_PADRAO_HOMOLOGACAO,
      assunto: grupo.assunto,
      corpo: grupo.corpoEmail,
    };
    if (!rasc.para?.trim()) {
      toast.error(`Informe o e-mail de cobrança para ${grupo.cliente}.`);
      return;
    }
    setEnviandoLote(true);
    try {
      await enviarCobrancaDespesaEmail({
        despesaIds: grupo.itens.map((i) => i.id),
        para: rasc.para.trim(),
        cc: (rasc.cc || '').trim(),
        assunto: rasc.assunto,
        corpo: rasc.corpo,
      });
      setDespesas(await listarDespesasBanco());
      toast.success(`Cobrança consolidada enviada para ${grupo.cliente}!`);
    } catch (err) {
      toast.error(err.message || 'Falha ao enviar cobrança em lote.');
    } finally {
      setEnviandoLote(false);
    }
  }

  async function cobrarTodosClientesElegiveis(elegiveis) {
    if (!elegiveis.length) return;
    setEnviandoLote(true);
    let ok = 0;
    const falhas = [];
    try {
      for (const g of elegiveis) {
        const rasc = rascunhosLote[g.id] || {
          para: g.email,
          cc: CC_PADRAO_HOMOLOGACAO,
          assunto: g.assunto,
          corpo: g.corpoEmail,
        };
        try {
          await enviarCobrancaDespesaEmail({
            despesaIds: g.itens.map((i) => i.id),
            para: rasc.para.trim(),
            cc: (rasc.cc || '').trim(),
            assunto: rasc.assunto,
            corpo: rasc.corpo,
          });
          ok += 1;
        } catch (err) {
          falhas.push(`${g.cliente}: ${err.message || 'falha'}`);
        }
      }
      setDespesas(await listarDespesasBanco());
      if (ok > 0) toast.success(`${ok} cliente(s) cobrado(s) com sucesso!`);
      if (falhas.length > 0) toast.warning(`Falha em: ${falhas.join(' | ')}`, { duration: 8000 });
      if (falhas.length === 0) setModalLote(false);
    } finally {
      setEnviandoLote(false);
    }
  }

  function aplicarAtalhoPeriodo(id) {
    const p = calcularPeriodoAtalho(id);
    setStartDateBr(p.inicio);
    setEndDateBr(p.fim);
    setAtalhoPeriodo(id);
  }

  async function sincronizarEmailsDespesas(opcoes = {}) {
    const syncRapido = opcoes?.syncRapido === true;
    const data_inicial = dataBrParaIso(startDateBr);
    const data_final = dataBrParaIso(endDateBr);
    if (!data_inicial || !data_final) {
      toast.error('Informe as datas no formato DD/MM/AAAA.');
      return;
    }
    setConsultandoEmail(true);
    const assuntoBusca = syncRapido ? '' : filtroAssuntoEmail.trim();
    setBuscaProgresso({
      etapa: 'conectando',
      progresso: 8,
      titulo: 'Conectando à caixa de e-mail',
      detalhe: assuntoBusca
        ? `Filtrando "${assuntoBusca}"...`
        : `Buscando novos e-mails financeiros em ${caixaEmail.trim() || 'IMAP'}...`,
      totalPeriodo: 0,
      relevantes: 0,
      analisados: 0,
      totalAnalisar: 0,
      despesasEncontradas: 0,
    });

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token || import.meta.env.VITE_SUPABASE_ANON_KEY;
      const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/consultar-emails-outlook`;

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({
          modo: 'despesas',
          data_inicial,
          data_final,
          caixa_email: caixaEmail.trim(),
          assunto: assuntoBusca,
          forcar: forcarReanalise,
          stream: true,
        }),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok || !contentType.includes('text/event-stream')) {
        const errData = await resp.json().catch(() => ({}));
        const msg = errData?.erro || `Erro ao sincronizar e-mails (${resp.status}).`;
        setBuscaProgresso({ etapa: 'erro', progresso: 0, titulo: 'Falha na sincronização', detalhe: msg });
        toast.error(msg);
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let resultadoFinal = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const partes = buffer.split('\n\n');
        buffer = partes.pop() || '';
        for (const bloco of partes) {
          const linha = bloco.split('\n').find((l) => l.startsWith('data:'));
          if (!linha) continue;
          try {
            const evt = JSON.parse(linha.slice(5).trim());
            if (evt.etapa === 'erro') {
              setBuscaProgresso({ etapa: 'erro', progresso: 0, titulo: 'Falha na leitura IMAP', detalhe: evt.erro || 'Erro.' });
              toast.error(evt.erro || 'Falha ao ler e-mails financeiros.');
              return;
            }
            setBuscaProgresso((prev) => ({ ...(prev || {}), ...evt }));
            if (evt.etapa === 'concluido') resultadoFinal = evt;
          } catch {
            // ignora bloco inválido
          }
        }
      }

      if (resultadoFinal) {
        const extraidas = Array.isArray(resultadoFinal.despesas) ? resultadoFinal.despesas : [];
        if (extraidas.length === 0) {
          const pulados = Number(resultadoFinal.pulados_cache) || 0;
          toast.info(
            pulados > 0
              ? `Nenhuma novidade financeira (${pulados} conversa(s) já estavam atualizadas).`
              : 'Nenhuma despesa ou comprovante encontrado neste período.',
          );
        } else {
          const resMerge = await importarDespesasExtraidasBanco(extraidas, despesas);
          setDespesas(resMerge.atualizadaLista);
          toast.success(
            `Despesas sincronizadas: ${resMerge.novos} nova(s) e ${resMerge.atualizados} atualizada(s)!`,
          );
        }
      }
    } catch (err) {
      console.error('Erro ao sincronizar e-mails de despesas:', err);
      setBuscaProgresso({ etapa: 'erro', progresso: 0, titulo: 'Falha de conexão', detalhe: 'Não consegui concluir a leitura IMAP.' });
      toast.error('Falha na sincronização de e-mails.');
    } finally {
      setConsultandoEmail(false);
    }
  }

  async function analisarTextoDespesaColado() {
    if (textoEmail.trim().length < 10) {
      toast.error('Cole o conteúdo do e-mail primeiro.');
      return;
    }
    setAnalisandoTexto(true);
    try {
      const { data, error } = await supabase.functions.invoke('consultar-emails-outlook', {
        body: { modo: 'analisar_texto_despesa', texto: textoEmail },
      });
      if (error || data?.erro) {
        toast.error(data?.erro || error?.message || 'Não consegui extrair despesas do texto.');
        return;
      }
      const extraidas = Array.isArray(data?.despesas) ? data.despesas : [];
      if (extraidas.length === 0) {
        toast.info('Nenhum valor/despesa identificado nesse texto.');
        return;
      }
      const resMerge = await importarDespesasExtraidasBanco(extraidas, despesas);
      setDespesas(resMerge.atualizadaLista);
      setTextoEmail('');
      setModalTexto(false);
      toast.success(`Extraído: ${resMerge.novos} nova(s) e ${resMerge.atualizados} atualizada(s)!`);
    } catch (err) {
      toast.error(err.message || 'Falha ao analisar o texto.');
    } finally {
      setAnalisandoTexto(false);
    }
  }

  async function importarReembolsos() {
    setImportando(true);
    try {
      const res = await importarReembolsosParaDespesasBanco(tomadores);
      setDespesas(await listarDespesasBanco());
      if (res.importados > 0) {
        toast.success(`${res.importados} reembolso(s) importado(s)!`);
      } else {
        toast.info('Todos os reembolsos emitidos já estavam no controle.');
      }
    } catch (err) {
      toast.error(err.message || 'Não consegui importar os reembolsos.');
    } finally {
      setImportando(false);
    }
  }

  async function exportarPdf(listaAlvo, subtitulo = '') {
    if (!listaAlvo || listaAlvo.length === 0) {
      toast.info('Não há lançamentos para gerar o PDF.');
      return;
    }
    setExportandoPdf(true);
    try {
      await baixarPdfDespesas(listaAlvo, {
        titulo: 'Controle Financeiro de Despesas',
        subtitulo,
      });
      toast.success('Relatório PDF executivo baixado!');
    } catch (err) {
      console.error('Erro ao gerar PDF de despesas:', err);
      toast.error('Não consegui gerar o relatório PDF.');
    } finally {
      setExportandoPdf(false);
    }
  }

  function exportarCsv(lista) {
    const csv = gerarCsvDespesas(lista);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'controle-despesas-tarhget.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success('Planilha CSV exportada!');
  }

  // Derivados sem useMemo manual conflitando com React Compiler
  const baseDirecao = despesas.filter(
    (d) => filtroDirecao === 'tudo' || d.direcao === filtroDirecao,
  );
  const baseDirecaoMes = baseDirecao.filter(
    (d) => filtroMes === 'todos' || extrairCompetenciaDespesa(d) === filtroMes,
  );
  const resumo = calcularResumoDespesas(baseDirecaoMes);
  const qtdConciliadas = baseDirecaoMes.filter((d) => origemBaixaDespesa(d) === 'extrato').length;
  const qtdManuais = baseDirecaoMes.filter((d) => origemBaixaDespesa(d) === 'manual').length;
  const lotesVencidos = gerarCobrancaLoteDespesasPorCliente(despesas);
  const grupoAtivo = lotesVencidos.find((g) => g.id === loteAtivoId) || lotesVencidos[0] || null;
  const elegiveisLote = lotesVencidos.filter((g) => {
    const r = rascunhosLote[g.id];
    const email = r ? r.para : g.email;
    return Boolean(String(email || '').trim());
  });

  const clientesDisponiveis = [
    ...new Set(despesas.map((d) => String(d.empresa_nome || '').trim()).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const mesesDisponiveis = [
    ...new Set(despesas.map((d) => extrairCompetenciaDespesa(d)).filter(Boolean)),
  ].sort((a, b) => b.localeCompare(a));

  const qBusca = normalizarTexto(busca);
  const filtradas = ordenarDespesasPorUrgencia(
    baseDirecaoMes.filter((d) => {
      if (filtroCliente !== 'todos' && String(d.empresa_nome || '').trim() !== filtroCliente) return false;
      const av = avaliarSituacaoDespesa(d);
      if (filaAtiva === 'abertas') {
        if (d.status === 'recebido' || d.status === 'cancelado') return false;
      } else if (filaAtiva === 'vencidas') {
        if (!av.vencida || d.status === 'recebido' || d.status === 'cancelado') return false;
      } else if (filaAtiva === 'vence_7d') {
        if (d.status === 'recebido' || d.status === 'cancelado') return false;
        if (av.vencida || av.diasAteVencimento === null || av.diasAteVencimento > 7) return false;
      } else if (filaAtiva === 'lancado') {
        if (d.status !== 'lancado') return false;
      } else if (filaAtiva === 'programado') {
        if (d.status !== 'programado') return false;
      } else if (filaAtiva === 'recebido') {
        if (d.status !== 'recebido') return false;
      } else if (filaAtiva === 'conciliadas') {
        if (origemBaixaDespesa(d) !== 'extrato') return false;
      } else if (filaAtiva === 'manuais') {
        if (origemBaixaDespesa(d) !== 'manual') return false;
      }
      if (!qBusca) return true;
      return normalizarTexto(
        [d.titulo, d.empresa_nome, d.tomador_razao, d.numero_documento, d.competencia, d.categoria].join(' '),
      ).includes(qBusca);
    }),
  );

  const temFiltro = Boolean(
    busca.trim() || filaAtiva !== 'abertas' || filtroCliente !== 'todos' || filtroMes !== 'todos' || filtroDirecao !== 'a_receber',
  );

  const limparFiltros = () => {
    setBusca('');
    setFilaAtiva('abertas');
    setFiltroCliente('todos');
    setFiltroMes('todos');
    setFiltroDirecao('a_receber');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Controle de Despesas"
        description="Acompanhe lançados, programados, recebidos e cobre pagamentos em atraso em 1 clique."
        className="pb-4"
        actions={
          <>
            <div className="inline-flex items-center gap-1">
              <Button
                disabled={consultandoEmail}
                onClick={() => sincronizarEmailsDespesas({ syncRapido: true })}
                title="Ler e-mails financeiros novos (reembolsos, NDs, programações e comprovantes)"
              >
                <Sparkles className={`h-4 w-4 ${consultandoEmail ? 'animate-spin' : ''}`} />
                {consultandoEmail ? 'Sincronizando...' : 'Sincronizar E-mails'}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setPainelSyncAberto((v) => {
                    const prox = !v;
                    if (prox) setTimeout(() => assuntoEmailRef.current?.focus(), 0);
                    return prox;
                  });
                }}
                title="Busca avançada por assunto, período ou reanálise"
                aria-label="Busca avançada de e-mails financeiros"
              >
                <Search className="h-4 w-4" />
              </Button>
            </div>
            <Button variant="secondary" onClick={() => setModalNovo(true)}>
              <Plus className="h-4 w-4" />
              Nova despesa
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setRascunhosLote({});
                setModalLote(true);
              }}
            >
              <Users className="h-4 w-4" />
              Cobrar Vencidas
              {lotesVencidos.length > 0 && (
                <span className="ml-0.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 tabular-nums">
                  {lotesVencidos.reduce((acc, g) => acc + g.itens.length, 0)}
                </span>
              )}
            </Button>
            <div className="relative" ref={menuMaisRef}>
              <Button
                variant="secondary"
                onClick={() => setMenuMaisAberto((v) => !v)}
                aria-expanded={menuMaisAberto}
                title="Mais ações"
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
              {menuMaisAberto && (
                <div className="absolute right-0 top-full z-40 mt-1.5 w-64 overflow-hidden rounded-xl border border-line bg-white p-1.5 shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuMaisAberto(false);
                      setModalTexto(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink hover:bg-slate-50"
                  >
                    <ClipboardPaste className="h-4 w-4 text-slate-500" />
                    Colar texto de e-mail
                  </button>
                  <button
                    type="button"
                    disabled={importando}
                    onClick={() => {
                      setMenuMaisAberto(false);
                      importarReembolsos();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink hover:bg-slate-50 disabled:opacity-60"
                  >
                    <Download className="h-4 w-4 text-slate-500" />
                    {importando ? 'Importando...' : 'Importar de Reembolsos'}
                  </button>
                  <button
                    type="button"
                    disabled={exportandoPdf}
                    onClick={() => {
                      setMenuMaisAberto(false);
                      exportarPdf(despesas, `Relatorio completo - ${despesas.length} lancamento(s)`);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink hover:bg-slate-50 disabled:opacity-60"
                  >
                    <FileDown className="h-4 w-4 text-slate-500" />
                    Exportar PDF completo (todos)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuMaisAberto(false);
                      exportarCsv(filtradas);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink hover:bg-slate-50"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-slate-500" />
                    Exportar Excel (CSV)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuMaisAberto(false);
                      carregarTudo();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink hover:bg-slate-50"
                  >
                    <RefreshCw className="h-4 w-4 text-slate-500" />
                    Atualizar lista
                  </button>
                </div>
              )}
            </div>
          </>
        }
      />

      {/* Barra secundária de ferramentas financeiras */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line-soft pb-4">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setModalConciliar(true)}
          title="Conciliar extrato bancário (PDF, OFX ou CSV) e dar baixa em lote"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Conciliar Extrato (PDF / OFX / CSV)
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setModalRecorrentes(true)}
          title="Gerar lote mensal de despesas fixas/recorrentes"
        >
          <Repeat className="h-3.5 w-3.5" />
          Lote Mensal
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setModalRegua(true)}
          title="Régua automática de cobrança e follow-up"
        >
          <Clock className="h-3.5 w-3.5" />
          Régua Automática
          {reguaPendentes > 0 && (
            <span className="ml-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 tabular-nums">
              {reguaPendentes}
            </span>
          )}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={exportandoPdf}
          onClick={() => {
            const alvo = filtradas.length > 0 ? filtradas : despesas;
            const descFiltro = [
              filtroDirecao === 'a_receber' ? 'A receber' : filtroDirecao === 'a_pagar' ? 'A pagar' : 'A receber e pagar',
              filtroCliente !== 'todos' ? filtroCliente : '',
              filtroMes !== 'todos' ? rotuloMes(filtroMes) : '',
            ].filter(Boolean).join(' - ');
            exportarPdf(alvo, `${descFiltro} (${alvo.length} lancamento(s))`);
          }}
          title="Baixar relatório executivo em PDF com painel e tabela completa"
        >
          {exportandoPdf ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
          Exportar PDF
        </Button>
      </div>

      {/* Painel retrátil de busca/sincronização de e-mails financeiros */}
      {(painelSyncAberto || consultandoEmail || buscaProgresso) && (
        <div className="rounded-xl border border-line bg-white p-3.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                ref={assuntoEmailRef}
                type="text"
                value={filtroAssuntoEmail}
                onChange={(e) => setFiltroAssuntoEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !consultandoEmail) sincronizarEmailsDespesas();
                }}
                placeholder="Assunto, cliente ou nº ND/Recibo (vazio = todos financeiros)..."
                className="h-9 w-full rounded-lg border border-line bg-white pl-9 pr-8 text-xs text-ink"
              />
              {filtroAssuntoEmail && (
                <button
                  type="button"
                  onClick={() => setFiltroAssuntoEmail('')}
                  className="absolute right-2.5 top-2.5 rounded text-slate-400 hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <select
              value={atalhoPeriodo || 'custom'}
              onChange={(e) => {
                if (e.target.value === 'custom') {
                  setAtalhoPeriodo('');
                  setMostrarOpcoesEmail(true);
                } else {
                  aplicarAtalhoPeriodo(e.target.value);
                }
              }}
              className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
            >
              <option value="7d">Últimos 7 dias</option>
              <option value="15d">Últimos 15 dias</option>
              <option value="30d">Últimos 30 dias</option>
              <option value="mes_atual">Mês atual</option>
              <option value="custom">Personalizado</option>
            </select>

            <Button size="sm" onClick={() => sincronizarEmailsDespesas()} disabled={consultandoEmail}>
              <Sparkles className={`h-3.5 w-3.5 ${consultandoEmail ? 'animate-spin' : ''}`} />
              {consultandoEmail ? 'Lendo...' : 'Buscar'}
            </Button>

            <button
              type="button"
              onClick={() => setMostrarOpcoesEmail((v) => !v)}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-ink"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Opções
            </button>

            {!consultandoEmail && (
              <button
                type="button"
                onClick={() => {
                  setPainelSyncAberto(false);
                  if (buscaProgresso?.etapa !== 'erro') setBuscaProgresso(null);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {mostrarOpcoesEmail && (
            <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-line-soft pt-3 text-xs">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Data inicial</label>
                <InputDataBr
                  value={dataBrParaIso(startDateBr)}
                  onChange={(iso) => {
                    setStartDateBr(iso ? formatarDataBr(iso) : '');
                    setAtalhoPeriodo('');
                  }}
                  className="h-8 w-32 rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Data final</label>
                <InputDataBr
                  value={dataBrParaIso(endDateBr)}
                  onChange={(iso) => {
                    setEndDateBr(iso ? formatarDataBr(iso) : '');
                    setAtalhoPeriodo('');
                  }}
                  className="h-8 w-32 rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
                />
              </div>
              <div className="min-w-[220px] flex-1 max-w-sm">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Caixa IMAP</label>
                <input
                  type="email"
                  value={caixaEmail}
                  onChange={(e) => setCaixaEmail(e.target.value)}
                  className="h-8 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
                />
              </div>
              <label className="flex w-full cursor-pointer items-center gap-2 pt-1 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  checked={forcarReanalise}
                  onChange={(e) => setForcarReanalise(e.target.checked)}
                  className="rounded border-line"
                />
                Reanalisar conversas financeiras já sincronizadas (ignora cache)
              </label>
            </div>
          )}

          {buscaProgresso && (
            <div
              className={`mt-3 rounded-xl border p-3.5 text-xs ${
                buscaProgresso.etapa === 'erro'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : buscaProgresso.etapa === 'concluido'
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                    : 'border-slate-700 bg-slate-900 text-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {buscaProgresso.etapa === 'erro' ? (
                    <AlertTriangle className="h-4 w-4 text-rose-600" />
                  ) : buscaProgresso.etapa === 'concluido' ? (
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                  )}
                  <span className="font-semibold">{buscaProgresso.titulo}</span>
                </div>
                <span className="font-bold tabular-nums">{buscaProgresso.progresso || 0}%</span>
              </div>
              <p className="mt-1 opacity-85">{buscaProgresso.detalhe}</p>
              {buscaProgresso.etapa !== 'erro' && (
                <>
                  <div className={`mt-2 h-1.5 overflow-hidden rounded-full ${buscaProgresso.etapa === 'concluido' ? 'bg-emerald-100' : 'bg-slate-700'}`}>
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${buscaProgresso.etapa === 'concluido' ? 'bg-emerald-500' : 'bg-emerald-400'}`}
                      style={{ width: `${Math.max(4, buscaProgresso.progresso || 0)}%` }}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] tabular-nums opacity-90">
                    <span>No período: <strong>{buscaProgresso.totalPeriodo ?? 0}</strong></span>
                    <span>· Financeiros: <strong>{buscaProgresso.relevantes ?? 0}</strong></span>
                    <span>· Analisados: <strong>{buscaProgresso.analisados ?? 0}/{buscaProgresso.totalAnalisar ?? 0}</strong></span>
                    <span>· Despesas: <strong>{buscaProgresso.despesasEncontradas ?? 0}</strong></span>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Radar Financeiro clicável */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          {
            id: 'vencidas',
            label: 'Em atraso',
            valor: resumo.vencido,
            qtd: resumo.qtdVencido,
            tone: resumo.qtdVencido > 0 ? 'border-rose-200 bg-rose-50/70 text-rose-800' : 'border-line-soft bg-white text-ink',
            dot: resumo.qtdVencido > 0 ? 'bg-rose-500' : 'bg-emerald-500',
          },
          {
            id: 'vence_7d',
            label: 'Vence em 7d',
            valor: resumo.vence7d,
            qtd: resumo.qtdVence7d,
            tone: resumo.qtdVence7d > 0 ? 'border-amber-200 bg-amber-50/60 text-amber-900' : 'border-line-soft bg-white text-ink',
            dot: 'bg-amber-500',
          },
          {
            id: 'programado',
            label: 'Programado',
            valor: resumo.programado,
            qtd: resumo.qtdProgramado,
            tone: 'border-line-soft bg-white text-ink',
            dot: 'bg-sky-500',
          },
          {
            id: 'lancado',
            label: 'Lançado',
            valor: resumo.lancado,
            qtd: resumo.qtdLancado,
            tone: 'border-line-soft bg-white text-ink',
            dot: 'bg-slate-400',
          },
          {
            id: 'recebido',
            label: `Recebido (${resumo.taxaRecebimentoPct}%)`,
            valor: resumo.recebido,
            qtd: resumo.qtdRecebido,
            tone: 'border-emerald-200/80 bg-emerald-50/40 text-emerald-900',
            dot: 'bg-emerald-500',
            extra: resumo.qtdRecebido > 0 ? (
              <p className="mt-1 text-[11px] font-medium tabular-nums">
                <span className="text-emerald-700">{qtdConciliadas} extrato</span>
                {' · '}
                <span className="text-amber-700">{qtdManuais} manual</span>
              </p>
            ) : null,
          },
        ].map((card) => {
          const ativa = filaAtiva === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setFilaAtiva(ativa ? 'abertas' : card.id)}
              className={`rounded-xl border p-4 text-left transition-all hover:border-slate-300 ${card.tone} ${
                ativa ? 'ring-2 ring-ink/15' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className={`h-2 w-2 rounded-full ${card.dot}`} />
                  {card.label}
                </span>
                <span className="tabular-nums text-[11px] opacity-70">{card.qtd}</span>
              </div>
              <p className="mt-2 text-xl font-semibold tracking-tight tabular-nums">
                {formatarMoeda(card.valor)}
              </p>
              {card.extra}
            </button>
          );
        })}
      </div>

      {/* Filas + barra de filtros */}
      <Panel bodyClassName="p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'abertas', label: 'Em aberto', count: resumo.qtdAberto },
              { id: 'vencidas', label: 'Vencidas', count: resumo.qtdVencido, alerta: resumo.qtdVencido > 0 },
              { id: 'lancado', label: 'Lançadas', count: resumo.qtdLancado },
              { id: 'programado', label: 'Programadas', count: resumo.qtdProgramado },
              { id: 'recebido', label: 'Recebidas', count: resumo.qtdRecebido },
              { id: 'conciliadas', label: 'Conciliadas', count: qtdConciliadas },
              { id: 'manuais', label: 'Manuais', count: qtdManuais },
              { id: 'todas', label: 'Todas', count: baseDirecaoMes.length },
            ].map((f) => {
              const ativa = filaAtiva === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilaAtiva(f.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    ativa
                      ? 'bg-ink text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-ink'
                  }`}
                >
                  {f.alerta && !ativa && <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />}
                  {f.label}
                  <span className={`tabular-nums ${ativa ? 'text-slate-300' : 'text-slate-400'}`}>{f.count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filtroDirecao}
              onChange={(e) => setFiltroDirecao(e.target.value)}
              className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
              aria-label="Direção"
            >
              <option value="a_receber">A receber</option>
              <option value="a_pagar">A pagar</option>
              <option value="tudo">Tudo</option>
            </select>

            <select
              value={filtroCliente}
              onChange={(e) => setFiltroCliente(e.target.value)}
              className="h-8 max-w-[170px] rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
              aria-label="Cliente"
            >
              <option value="todos">Todos os clientes</option>
              {clientesDisponiveis.map((cli) => (
                <option key={cli} value={cli}>{cli}</option>
              ))}
            </select>

            <select
              value={filtroMes}
              onChange={(e) => setFiltroMes(e.target.value)}
              className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
              aria-label="Mês"
            >
              <option value="todos">Todos os meses</option>
              {mesesDisponiveis.map((m) => (
                <option key={m} value={m}>{rotuloMes(m)}</option>
              ))}
            </select>

            <div className="relative w-48 sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar descrição, doc..."
                className="h-8 w-full rounded-lg border border-transparent bg-slate-100/80 pl-8 pr-7 text-xs text-ink placeholder:text-slate-400 focus:border-line focus:bg-white focus:outline-none"
              />
              {busca && (
                <button
                  type="button"
                  onClick={() => setBusca('')}
                  className="absolute right-2 top-2 rounded text-slate-400 hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {temFiltro && (
              <button
                type="button"
                onClick={limparFiltros}
                className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-ink"
              >
                Limpar
              </button>
            )}
          </div>
        </div>

        {carregando ? (
          <p className="p-8 text-sm text-slate-400">Carregando lançamentos...</p>
        ) : filtradas.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 p-8 text-sm text-slate-500">
            <span>Nenhum lançamento encontrado neste filtro.</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={importarReembolsos} disabled={importando}>
                <Download className="h-3.5 w-3.5" />
                Importar de Reembolsos
              </Button>
              <Button size="sm" onClick={() => setModalNovo(true)}>
                <Plus className="h-3.5 w-3.5" />
                Nova despesa
              </Button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line-soft text-[11px] font-medium uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-2.5">Descrição / Cliente</th>
                  <th className="px-4 py-2.5">Valor</th>
                  <th className="px-4 py-2.5">Vencimento / Programado</th>
                  <th className="px-4 py-2.5">Situação</th>
                  <th className="px-5 py-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {filtradas.map((d) => {
                  const av = avaliarSituacaoDespesa(d);
                  const badge = badgeSituacao(av, d.status);
                  const stDef = STATUS_DESPESA.find((s) => s.id === d.status) || STATUS_DESPESA[0];
                  const menuAberto = statusMenuId === d.id;
                  const podeCobrar = d.direcao === 'a_receber' && d.status !== 'recebido' && d.status !== 'cancelado';

                  return (
                    <tr
                      key={d.id}
                      onClick={() => abrirGaveta(d)}
                      className={`group cursor-pointer transition-colors ${
                        selecionadaId === d.id ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="px-5 py-3.5 align-middle">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                              d.direcao === 'a_pagar' ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'
                            }`}
                            title={d.direcao === 'a_pagar' ? 'A pagar' : 'A receber'}
                          >
                            {d.direcao === 'a_pagar' ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownLeft className="h-3 w-3" />}
                          </span>
                          <span className="font-medium text-ink">{d.titulo}</span>
                          {d.numero_documento && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 tabular-nums">
                              #{d.numero_documento}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 pl-7 text-xs text-slate-500">
                          {[d.empresa_nome || null, d.categoria || null, d.competencia || null]
                            .filter(Boolean)
                            .join(' · ')}
                          {d.total_cobrancas > 0 && (
                            <span className="ml-2 text-amber-700">
                              · Cobrado {d.total_cobrancas}x
                              {d.ultima_cobranca_em ? ` (${formatarDataHoraCurta(d.ultima_cobranca_em)})` : ''}
                            </span>
                          )}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 align-middle">
                        <div className="font-semibold text-ink tabular-nums">
                          {formatarMoeda(Number(d.valor) || 0)}
                        </div>
                        {d.status === 'recebido' && Number(d.valor_recebido) > 0 && Number(d.valor_recebido) !== Number(d.valor) && (
                          <div className="text-[11px] text-emerald-700 tabular-nums">
                            Rec.: {formatarMoeda(Number(d.valor_recebido))}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-middle text-xs tabular-nums">
                        {d.status === 'recebido' ? (
                          <span className="text-emerald-700">
                            Pago em {d.data_recebimento ? formatarDataBr(d.data_recebimento) : '—'}
                          </span>
                        ) : (
                          <>
                            <div className={av.vencida ? 'font-semibold text-rose-700' : 'text-slate-700'}>
                              {d.data_vencimento ? `Venc. ${formatarDataBr(d.data_vencimento)}` : 'Sem vencimento'}
                            </div>
                            {d.data_programada && (
                              <div className="mt-0.5 text-[11px] text-sky-700">
                                Prog. {formatarDataBr(d.data_programada)}
                              </div>
                            )}
                          </>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-middle">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <div className="relative inline-block" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => setStatusMenuId(menuAberto ? null : d.id)}
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition-colors ${badge.cls}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${stDef.dot}`} />
                              {badge.label}
                            </button>
                            {menuAberto && (
                              <div className="absolute left-0 top-full z-30 mt-1 w-44 overflow-hidden rounded-lg border border-line bg-white p-1 shadow-lg">
                                {STATUS_DESPESA.map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => alterarStatusRapido(d, opt.id)}
                                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                                  >
                                    <span className={`h-1.5 w-1.5 rounded-full ${opt.dot}`} />
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          {(() => {
                            const origemBaixa = origemBaixaDespesa(d);
                            if (origemBaixa === 'extrato') {
                              return (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200"
                                  title={extrairInfoConciliacaoExtrato(d) || 'Conciliado com o extrato bancário'}
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Conciliado no extrato
                                </span>
                              );
                            }
                            if (origemBaixa === 'manual') {
                              return (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200"
                                  title="Baixa manual — ainda não conciliado com o extrato bancário"
                                >
                                  <UserCheck className="h-3 w-3" />
                                  Marcado manualmente
                                </span>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-right align-middle" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {d.status !== 'recebido' && d.status !== 'cancelado' && (
                            <button
                              type="button"
                              onClick={() => alterarStatusRapido(d, 'recebido')}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100"
                              title="Marcar como recebido hoje"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Receber
                            </button>
                          )}
                          {podeCobrar && (
                            <button
                              type="button"
                              onClick={() => abrirModalCobrar(d)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium ring-1 ring-inset ${
                                av.vencida
                                  ? 'bg-rose-600 text-white ring-rose-600 hover:bg-rose-700'
                                  : 'bg-white text-slate-700 ring-line hover:bg-slate-50'
                              }`}
                              title="Cobrar por e-mail ou WhatsApp"
                            >
                              <Send className="h-3 w-3" />
                              Cobrar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => excluirDespesa(d)}
                            className="rounded-md p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-600"
                            title="Excluir"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Gaveta lateral de edição + histórico de cobranças */}
      {selecionadaId && editForm && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-ink/25"
            onClick={() => {
              setSelecionadaId(null);
              setEditForm(null);
            }}
          />
          <aside className="relative flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-line-soft px-6 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Detalhes do lançamento
                </p>
                <h2 className="truncate text-base font-semibold text-ink">{editForm.titulo}</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelecionadaId(null);
                  setEditForm(null);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              <form id="form-edit-despesa" onSubmit={salvarEdicaoGaveta} className="space-y-4">
                {editForm.status === 'recebido' && (() => {
                  const origemEdit = origemBaixaDespesa(editForm);
                  if (origemEdit === 'extrato') {
                    const info = extrairInfoConciliacaoExtrato(editForm);
                    return (
                      <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <div className="min-w-0">
                          <p className="font-semibold">Conciliado no extrato bancário</p>
                          {info && <p className="mt-0.5 text-[11px] text-emerald-800/90">{info}</p>}
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                      <div className="flex items-center gap-2">
                        <UserCheck className="h-4 w-4 shrink-0 text-amber-700" />
                        <span className="font-semibold">Marcado manualmente (não conciliado no extrato)</span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSelecionadaId(null);
                          setEditForm(null);
                          setModalConciliar(true);
                        }}
                      >
                        Conciliar extrato
                      </Button>
                    </div>
                  );
                })()}
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Descrição</label>
                  <input
                    value={editForm.titulo}
                    onChange={(e) => setEditForm((p) => ({ ...p, titulo: e.target.value }))}
                    className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Direção</label>
                    <select
                      value={editForm.direcao}
                      onChange={(e) => setEditForm((p) => ({ ...p, direcao: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
                    >
                      <option value="a_receber">A receber (Cliente)</option>
                      <option value="a_pagar">A pagar (Custo)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Categoria</label>
                    <select
                      value={editForm.categoria}
                      onChange={(e) => setEditForm((p) => ({ ...p, categoria: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
                    >
                      {CATEGORIAS_DESPESA.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Cliente / Projeto</label>
                    <input
                      list="despesas-empresas-list"
                      value={editForm.empresa_nome || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, empresa_nome: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Nº Documento</label>
                    <input
                      value={editForm.numero_documento || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, numero_documento: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Valor (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.valor}
                      onChange={(e) => setEditForm((p) => ({ ...p, valor: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Valor recebido</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.valor_recebido}
                      onChange={(e) => setEditForm((p) => ({ ...p, valor_recebido: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Status</label>
                    <select
                      value={editForm.status}
                      onChange={(e) => setEditForm((p) => ({ ...p, status: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-line bg-white px-2 text-xs text-ink"
                    >
                      {STATUS_DESPESA.map((s) => (
                        <option key={s.id} value={s.id}>{s.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Data Lançamento</label>
                    <InputDataBr
                      value={editForm.data_lancamento}
                      onChange={(v) => setEditForm((p) => ({ ...p, data_lancamento: v }))}
                      className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Vencimento</label>
                    <InputDataBr
                      value={editForm.data_vencimento}
                      onChange={(v) => setEditForm((p) => ({ ...p, data_vencimento: v }))}
                      className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Data Programada</label>
                    <InputDataBr
                      value={editForm.data_programada}
                      onChange={(v) => setEditForm((p) => ({ ...p, data_programada: v }))}
                      className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Data Recebimento</label>
                    <InputDataBr
                      value={editForm.data_recebimento}
                      onChange={(v) => setEditForm((p) => ({ ...p, data_recebimento: v }))}
                      className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Forma de Pagamento</label>
                    <select
                      value={editForm.forma_pagamento || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, forma_pagamento: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
                    >
                      <option value="">Selecionar...</option>
                      {FORMAS_PAGAMENTO.map((fp) => (
                        <option key={fp} value={fp}>{fp}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Competência</label>
                    <input
                      value={editForm.competencia || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, competencia: e.target.value }))}
                      placeholder="DEZEMBRO-26"
                      className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Contato (nome)</label>
                    <input
                      value={editForm.contato_nome || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, contato_nome: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Telefone / WhatsApp</label>
                    <input
                      value={editForm.contato_telefone || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, contato_telefone: e.target.value }))}
                      placeholder="(85) 99999-9999"
                      className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">E-mail de cobrança</label>
                  <input
                    type="email"
                    value={editForm.contato_email || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, contato_email: e.target.value }))}
                    className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Observações</label>
                  <textarea
                    rows={2}
                    value={editForm.observacoes || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, observacoes: e.target.value }))}
                    className="w-full rounded-lg border border-line bg-white p-2.5 text-xs text-ink"
                  />
                </div>
                {editForm.email_origem && (
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                    Origem do e-mail: {editForm.email_origem}
                  </p>
                )}
              </form>

              <div className="border-t border-line-soft pt-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <History className="h-3.5 w-3.5 text-slate-400" />
                  Histórico de Cobranças ({historicoCobrancas.length})
                </div>
                {carregandoHist ? (
                  <p className="text-xs text-slate-400">Carregando...</p>
                ) : historicoCobrancas.length === 0 ? (
                  <p className="text-xs text-slate-400">Nenhuma cobrança registrada ainda.</p>
                ) : (
                  <ul className="space-y-2">
                    {historicoCobrancas.map((hc) => (
                      <li key={hc.id} className="rounded-lg border border-line-soft bg-slate-50 p-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium uppercase text-slate-700">
                            {hc.canal === 'whatsapp' ? 'WhatsApp' : 'E-mail SMTP'}
                          </span>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {formatarDataHoraCurta(hc.criado_em)}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">Para: {hc.para}</p>
                        {hc.assunto && <p className="mt-0.5 text-[11px] font-medium text-slate-600">{hc.assunto}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft bg-slate-50/70 px-6 py-3.5">
              <div className="flex items-center gap-2">
                {editForm.direcao === 'a_receber' && editForm.status !== 'recebido' && (
                  <Button size="sm" variant="secondary" onClick={() => abrirModalCobrar(editForm)}>
                    <Send className="h-3.5 w-3.5" />
                    Cobrar
                  </Button>
                )}
              </div>
              <Button size="sm" type="submit" form="form-edit-despesa" disabled={salvando}>
                <Save className="h-3.5 w-3.5" />
                {salvando ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </aside>
        </div>
      )}

      {/* Modal Nova Despesa */}
      {modalNovo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-line bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-line-soft px-6 py-4">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-brand-700" />
                <h3 className="text-base font-semibold text-ink">Nova Despesa / Lançamento</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalNovo(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={salvarNovaDespesa} className="space-y-4 px-6 py-5">
              {tomadores.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Preencher rápido a partir de Tomador / Cliente
                  </label>
                  <select
                    value={novoForm.tomador_id}
                    onChange={(e) => aplicarPresetTomador(setNovoForm, e.target.value)}
                    className="h-9 w-full rounded-lg border border-line bg-slate-50 px-3 text-xs text-ink"
                  >
                    <option value="">Selecionar cliente/tomador salvo...</option>
                    {tomadores.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label} {t.cliente ? `(${t.cliente})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Descrição *</label>
                <input
                  autoFocus
                  value={novoForm.titulo}
                  onChange={(e) => setNovoForm((p) => ({ ...p, titulo: e.target.value }))}
                  placeholder="Ex.: Armazenamento MPDV Dezembro/26"
                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Direção</label>
                  <select
                    value={novoForm.direcao}
                    onChange={(e) => setNovoForm((p) => ({ ...p, direcao: e.target.value }))}
                    className="h-9 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
                  >
                    <option value="a_receber">A receber</option>
                    <option value="a_pagar">A pagar</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Categoria</label>
                  <select
                    value={novoForm.categoria}
                    onChange={(e) => setNovoForm((p) => ({ ...p, categoria: e.target.value }))}
                    className="h-9 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
                  >
                    {CATEGORIAS_DESPESA.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Valor (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={novoForm.valor}
                    onChange={(e) => setNovoForm((p) => ({ ...p, valor: e.target.value }))}
                    placeholder="0,00"
                    className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Cliente</label>
                  <input
                    list="despesas-empresas-list"
                    value={novoForm.empresa_nome}
                    onChange={(e) => setNovoForm((p) => ({ ...p, empresa_nome: e.target.value }))}
                    placeholder="WELLA, SANOFI..."
                    className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Nº Documento / Recibo</label>
                  <input
                    value={novoForm.numero_documento}
                    onChange={(e) => setNovoForm((p) => ({ ...p, numero_documento: e.target.value }))}
                    placeholder="0005400"
                    className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Vencimento</label>
                  <InputDataBr
                    value={novoForm.data_vencimento}
                    onChange={(v) => setNovoForm((p) => ({ ...p, data_vencimento: v }))}
                    className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Programado para</label>
                  <InputDataBr
                    value={novoForm.data_programada}
                    onChange={(v) => setNovoForm((p) => ({ ...p, data_programada: v }))}
                    className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Status inicial</label>
                  <select
                    value={novoForm.status}
                    onChange={(e) => setNovoForm((p) => ({ ...p, status: e.target.value }))}
                    className="h-9 w-full rounded-lg border border-line bg-white px-2 text-xs text-ink"
                  >
                    {STATUS_DESPESA.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">E-mail para cobrança</label>
                  <input
                    type="email"
                    value={novoForm.contato_email}
                    onChange={(e) => setNovoForm((p) => ({ ...p, contato_email: e.target.value }))}
                    className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">WhatsApp / Telefone</label>
                  <input
                    value={novoForm.contato_telefone}
                    onChange={(e) => setNovoForm((p) => ({ ...p, contato_telefone: e.target.value }))}
                    placeholder="(85) 99999-9999"
                    className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-line-soft pt-4">
                <Button variant="secondary" type="button" onClick={() => setModalNovo(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={salvando}>
                  <Save className="h-4 w-4" />
                  {salvando ? 'Salvando...' : 'Lançar despesa'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal rápido de data programada */}
      {modalProgramar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-line bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Calendar className="h-4 w-4 text-sky-600" />
              Programar pagamento
            </div>
            <p className="mt-1 text-xs text-slate-500">{modalProgramar.titulo}</p>
            <div className="mt-4">
              <label className="mb-1 block text-xs font-medium text-slate-600">Data programada</label>
              <InputDataBr
                value={dataProgInput}
                onChange={setDataProgInput}
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setModalProgramar(null)}>Cancelar</Button>
              <Button size="sm" onClick={confirmarProgramacao}>Confirmar</Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cobrança Individual */}
      {modalCobrar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl border border-line bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-line-soft px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-ink">Cobrar Pagamento</h3>
                <p className="text-xs text-slate-500">{modalCobrar.item.titulo}</p>
              </div>
              <button
                type="button"
                onClick={() => setModalCobrar(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto px-6 py-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Para (e-mail)</label>
                  <input
                    value={modalCobrar.para}
                    onChange={(e) => setModalCobrar((p) => ({ ...p, para: e.target.value }))}
                    placeholder="financeiro@cliente.com.br"
                    className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">CC</label>
                  <input
                    value={modalCobrar.cc}
                    onChange={(e) => setModalCobrar((p) => ({ ...p, cc: e.target.value }))}
                    className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Assunto</label>
                <input
                  value={modalCobrar.assunto}
                  onChange={(e) => setModalCobrar((p) => ({ ...p, assunto: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Mensagem</label>
                <textarea
                  rows={10}
                  value={modalCobrar.corpo}
                  onChange={(e) => setModalCobrar((p) => ({ ...p, corpo: e.target.value }))}
                  className="w-full rounded-lg border border-line bg-slate-50/60 p-3 font-mono text-xs text-ink"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft bg-slate-50/70 px-6 py-3.5">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => acionarWhatsAppDespesa(modalCobrar.item, modalCobrar.telefone, modalCobrar.whatsapp)}
                >
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                  WhatsApp
                  <ExternalLink className="h-3 w-3 opacity-60" />
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    navigator.clipboard.writeText(modalCobrar.corpo).catch(() => {});
                    toast.success('Mensagem copiada!');
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copiar
                </Button>
              </div>
              <Button size="sm" onClick={enviarCobrancaIndividualEmail} disabled={enviandoEmail}>
                <Send className="h-3.5 w-3.5" />
                {enviandoEmail ? 'Enviando...' : 'Enviar E-mail (SMTP)'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cobrança em Lote de Vencidas por Cliente */}
      {modalLote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl border border-line bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-line-soft px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-ink">Cobrar Vencidas por Cliente</h3>
                <p className="text-xs text-slate-500">
                  Agrupamento automático dos lançamentos a receber em atraso.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalLote(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {lotesVencidos.length === 0 ? (
              <div className="p-8 text-center text-sm text-emerald-700">
                <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
                Nenhum lançamento a receber em atraso no momento!
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5 border-b border-line-soft px-6 py-3">
                  {lotesVencidos.map((g) => {
                    const ativo = grupoAtivo?.id === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setLoteAtivoId(g.id)}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                          ativo ? 'bg-ink text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                        }`}
                      >
                        {g.cliente} · {g.itens.length} ({formatarMoeda(g.total)})
                      </button>
                    );
                  })}
                </div>

                {grupoAtivo && (() => {
                  const rasc = rascunhosLote[grupoAtivo.id] || {
                    para: grupoAtivo.email,
                    cc: CC_PADRAO_HOMOLOGACAO,
                    assunto: grupoAtivo.assunto,
                    corpo: grupoAtivo.corpoEmail,
                  };
                  const atualizarRasc = (patch) =>
                    setRascunhosLote((prev) => ({
                      ...prev,
                      [grupoAtivo.id]: { ...rasc, ...patch },
                    }));
                  return (
                    <div className="space-y-3 overflow-y-auto px-6 py-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">Para (e-mail)</label>
                          <input
                            value={rasc.para}
                            onChange={(e) => atualizarRasc({ para: e.target.value })}
                            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">CC</label>
                          <input
                            value={rasc.cc}
                            onChange={(e) => atualizarRasc({ cc: e.target.value })}
                            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">Assunto</label>
                        <input
                          value={rasc.assunto}
                          onChange={(e) => atualizarRasc({ assunto: e.target.value })}
                          className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">Mensagem consolidada</label>
                        <textarea
                          rows={9}
                          value={rasc.corpo}
                          onChange={(e) => atualizarRasc({ corpo: e.target.value })}
                          className="w-full rounded-lg border border-line bg-slate-50/60 p-3 font-mono text-xs text-ink"
                        />
                      </div>
                    </div>
                  );
                })()}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft bg-slate-50/70 px-6 py-3.5">
                  <div className="flex items-center gap-2">
                    {grupoAtivo && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => acionarWhatsAppDespesa(grupoAtivo.itens[0], grupoAtivo.telefone, grupoAtivo.textoWhatsApp)}
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                        WhatsApp
                      </Button>
                    )}
                    {elegiveisLote.length > 1 && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={enviandoLote}
                        onClick={() => cobrarTodosClientesElegiveis(elegiveisLote)}
                      >
                        <Send className="h-3.5 w-3.5" />
                        Cobrar todos elegíveis ({elegiveisLote.length})
                      </Button>
                    )}
                  </div>
                  {grupoAtivo && (
                    <Button size="sm" disabled={enviandoLote} onClick={() => enviarCobrancaLoteCliente(grupoAtivo)}>
                      <Send className="h-3.5 w-3.5" />
                      {enviandoLote ? 'Enviando...' : `Enviar para ${grupoAtivo.cliente}`}
                    </Button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal Colar Texto de E-mail Financeiro */}
      {modalTexto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-line bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-line-soft px-6 py-4">
              <div className="flex items-center gap-2">
                <ClipboardPaste className="h-4 w-4 text-brand-700" />
                <h3 className="text-base font-semibold text-ink">Colar E-mail de Despesa / Comprovante</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalTexto(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 px-6 py-4">
              <p className="text-xs text-slate-500">
                Cole um e-mail de cobrança, programação de pagamento ou comprovante PIX/TED. A IA extrai e já atualiza o lançamento correspondente (sem duplicar).
              </p>
              <textarea
                rows={8}
                autoFocus
                value={textoEmail}
                onChange={(e) => setTextoEmail(e.target.value)}
                placeholder="Ex.: Boa tarde, o recibo 0005395 da Wella no valor de R$ 380,00 foi programado para pagamento dia 05/01/2027..."
                className="w-full rounded-lg border border-line bg-slate-50/60 p-3 text-xs text-ink"
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-line-soft px-6 py-3.5">
              <Button variant="secondary" onClick={() => setModalTexto(false)}>Cancelar</Button>
              <Button disabled={analisandoTexto} onClick={analisarTextoDespesaColado}>
                {analisandoTexto ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {analisandoTexto ? 'Analisando...' : 'Extrair e atualizar'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <datalist id="despesas-empresas-list">
        {[...new Set([...empresas.map((e) => e.nome), ...clientesDisponiveis])].filter(Boolean).map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      {modalConciliar && (
        <ModalConciliarExtrato
          despesas={despesas}
          onClose={() => setModalConciliar(false)}
          onConciliado={(atualizadas) => {
            const mapa = new Map((atualizadas || []).map((d) => [d.id, d]));
            setDespesas((prev) => prev.map((d) => mapa.get(d.id) || d));
          }}
        />
      )}

      {modalRegua && (
        <ModalReguaCobranca
          clientesDisponiveis={clientesDisponiveis}
          onClose={() => setModalRegua(false)}
          onAtualizado={(qtd) => setReguaPendentes(qtd)}
        />
      )}

      {modalRecorrentes && (
        <ModalRecorrentes
          despesas={despesas}
          onClose={() => setModalRecorrentes(false)}
          onGeradas={(criadas) => {
            if (criadas?.length) {
              setDespesas((prev) => [...criadas, ...prev]);
            }
          }}
        />
      )}
    </div>
  );
}
