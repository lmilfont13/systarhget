import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Truck, Download, FileText, RefreshCw, AlertTriangle, CheckCircle2,
  Building2, Search, Sparkles, ChevronDown, X, Receipt, Trash2, Package,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import { listarEmpresas, listarFuncionarios } from '../lib/dados';
import {
  excluirSolicitacaoCorreiosBanco,
  listarSolicitacoesCorreiosBanco,
} from '../lib/homologacao';
import { PageHeader, Panel, Button } from '../components/ui';
import {
  calcularPeriodoAtalho,
  conciliarEnvios,
  criarEnviosExemplo,
  dataBrParaIso,
  formatarDataBr,
  formatarMoeda,
  gerarCsvEnvios,
  gerarPdfFaturaEmpresa,
  mascaraDataBr,
  normalizarTexto,
  resumirPorEmpresa,
  soDigitos,
} from '../lib/mandabem';

const ORIGEM_STORAGE_KEY = 'systarhget:mandabem-origem';

function lerConfigOrigem() {
  try {
    const salvo = JSON.parse(localStorage.getItem(ORIGEM_STORAGE_KEY) || '{}');
    return {
      cepOrigem: String(salvo.cepOrigem || ''),
      peso: String(salvo.peso || '0.3'),
      altura: String(salvo.altura || '2'),
      largura: String(salvo.largura || '16'),
      comprimento: String(salvo.comprimento || '24'),
    };
  } catch {
    return { cepOrigem: '', peso: '0.3', altura: '2', largura: '16', comprimento: '24' };
  }
}

const ATALHOS_PERIODO = [
  { id: '7d', label: 'Últimos 7 dias' },
  { id: '15d', label: 'Últimos 15 dias' },
  { id: '30d', label: 'Últimos 30 dias' },
  { id: 'mes_atual', label: 'Mês atual' },
  { id: 'mes_anterior', label: 'Mês anterior' },
];

function SeletorPromotor({ value, funcionarios, onChange }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [pos, setPos] = useState({ top: 0, left: 0, width: 260 });
  const btnRef = useRef(null);
  const boxRef = useRef(null);
  const inputRef = useRef(null);

  const selecionado = useMemo(
    () => funcionarios.find((f) => f.id === value) || null,
    [funcionarios, value],
  );

  const filtrados = useMemo(() => {
    const q = normalizarTexto(busca);
    const dig = soDigitos(busca);
    if (!q && !dig) return funcionarios;
    return funcionarios.filter((f) => {
      const nomeMatch = q && normalizarTexto(f.nome).includes(q);
      const cpfMatch = dig && soDigitos(f.cpf).includes(dig);
      return nomeMatch || cpfMatch;
    });
  }, [funcionarios, busca]);

  useEffect(() => {
    if (!aberto) return undefined;
    const atualizarPos = () => {
      const rect = btnRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPos({
        top: rect.bottom + 4,
        left: rect.left,
        width: Math.max(rect.width, 280),
      });
    };
    atualizarPos();
    const timer = setTimeout(() => inputRef.current?.focus(), 0);

    const onMouseDown = (ev) => {
      if (boxRef.current?.contains(ev.target) || btnRef.current?.contains(ev.target)) return;
      setAberto(false);
    };
    const onKeyDown = (ev) => {
      if (ev.key === 'Escape') setAberto(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', atualizarPos, true);
    window.addEventListener('resize', atualizarPos);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', atualizarPos, true);
      window.removeEventListener('resize', atualizarPos);
    };
  }, [aberto]);

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => {
          setBusca('');
          setAberto((v) => !v);
        }}
        className="flex h-8 w-full items-center justify-between gap-2 rounded-md border border-line bg-white px-2.5 text-left text-xs text-ink hover:border-slate-300"
      >
        <span className={selecionado ? 'truncate font-medium' : 'truncate text-slate-400'}>
          {selecionado
            ? `${selecionado.nome}${selecionado.cpf ? ` (${selecionado.cpf})` : ''}`
            : '-- Selecionar promotor --'}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      </button>

      {aberto && (
        <div
          ref={boxRef}
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width, zIndex: 60 }}
          className="rounded-lg border border-line bg-white shadow-lg"
        >
          <div className="flex items-center gap-1.5 border-b border-line-soft px-2.5 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              ref={inputRef}
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome ou CPF..."
              className="w-full bg-transparent text-xs text-ink outline-none placeholder:text-slate-400"
            />
            {busca && (
              <button
                type="button"
                onClick={() => setBusca('')}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Limpar busca"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto py-1 text-xs">
            <button
              type="button"
              onClick={() => {
                onChange('');
                setAberto(false);
              }}
              className="flex w-full items-center px-3 py-1.5 text-left text-slate-500 hover:bg-slate-50"
            >
              -- Limpar seleção --
            </button>
            {filtrados.length === 0 ? (
              <div className="px-3 py-3 text-center text-slate-400">
                Nenhum promotor encontrado.
              </div>
            ) : (
              filtrados.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    onChange(f.id);
                    setAberto(false);
                  }}
                  className={`flex w-full flex-col px-3 py-1.5 text-left hover:bg-brand-50 ${
                    f.id === value ? 'bg-brand-50 font-semibold text-brand-700' : 'text-ink'
                  }`}
                >
                  <span className="truncate">{f.nome}</span>
                  {f.cpf && <span className="text-[10px] text-slate-400">CPF: {f.cpf}</span>}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function baixarArquivo(conteudo, nomeArquivo, tipoMime) {
  const blob = new Blob([conteudo], { type: tipoMime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const BADGE_CONFIANCA = {
  cpf: { label: 'CPF', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  nome: { label: 'Nome', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  nome_parcial: { label: 'Nome parcial', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  manual: { label: 'Manual', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
  nao_encontrado: { label: 'Não vinculado', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export default function Envios() {
  const navigate = useNavigate();
  const periodoInicial = useMemo(() => calcularPeriodoAtalho('15d'), []);
  const [startDateBr, setStartDateBr] = useState(periodoInicial.inicio);
  const [endDateBr, setEndDateBr] = useState(periodoInicial.fim);
  const [atalhoAtivo, setAtalhoAtivo] = useState('15d');
  const [configOrigem, setConfigOrigem] = useState(lerConfigOrigem);
  const [funcionarios, setFuncionarios] = useState([]);
  const [empresas, setEmpresas] = useState([]);
  const [solicitacoesCorreios, setSolicitacoesCorreios] = useState([]);
  const [itens, setItens] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [carregandoCadastros, setCarregandoCadastros] = useState(true);
  const [avisoConfig, setAvisoConfig] = useState(false);
  const [modoDemo, setModoDemo] = useState(false);

  const [busca, setBusca] = useState('');
  const [filtroVinculo, setFiltroVinculo] = useState('todos'); // todos | pendentes | vinculados
  const [filtroEmpresa, setFiltroEmpresa] = useState('');

  useEffect(() => {
    let ativo = true;
    Promise.all([
      listarFuncionarios(),
      listarEmpresas(),
      listarSolicitacoesCorreiosBanco().catch(() => []),
    ])
      .then(([funcs, emps, correios]) => {
        if (!ativo) return;
        const funcsOrdenados = [...(funcs || [])].sort((a, b) =>
          String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR', { sensitivity: 'base' }),
        );
        const empsOrdenadas = [...(emps || [])].sort((a, b) =>
          String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR', { sensitivity: 'base' }),
        );
        setFuncionarios(funcsOrdenados);
        setEmpresas(empsOrdenadas);
        setSolicitacoesCorreios(correios || []);
      })
      .catch((err) => {
        console.error('Erro ao carregar cadastros:', err);
        toast.error('Não consegui carregar funcionários e empresas.');
      })
      .finally(() => {
        if (ativo) setCarregandoCadastros(false);
      });
    return () => {
      ativo = false;
    };
  }, []);

  async function removerSolicitacaoCorreios(id) {
    try {
      await excluirSolicitacaoCorreiosBanco(id);
      setSolicitacoesCorreios((prev) => prev.filter((s) => s.id !== id));
      toast.success('Solicitação de correios concluída/removida.');
    } catch (err) {
      console.error('Erro ao remover solicitação de correios:', err);
      toast.error('Não consegui remover a solicitação.');
    }
  }

  const mapaFuncionarios = useMemo(
    () => new Map(funcionarios.map((f) => [f.id, f])),
    [funcionarios],
  );
  const mapaEmpresas = useMemo(
    () => new Map(empresas.map((e) => [e.id, e])),
    [empresas],
  );

  function atualizarConfigOrigem(campo, valor) {
    setConfigOrigem((prev) => {
      const proximo = { ...prev, [campo]: valor };
      try {
        localStorage.setItem(ORIGEM_STORAGE_KEY, JSON.stringify(proximo));
      } catch {
        // ignora erro de storage
      }
      return proximo;
    });
  }

  function aplicarAtalho(id) {
    const { inicio, fim } = calcularPeriodoAtalho(id);
    setStartDateBr(inicio);
    setEndDateBr(fim);
    setAtalhoAtivo(id);
  }

  async function puxarMandaBem() {
    const startDate = dataBrParaIso(startDateBr);
    const endDate = dataBrParaIso(endDateBr);
    if (!startDate || !endDate) {
      toast.error('Informe as datas no formato DD/MM/AAAA.');
      return;
    }
    if (startDate > endDate) {
      toast.error('A data inicial não pode ser maior que a data final.');
      return;
    }

    const cepLimpo = soDigitos(configOrigem.cepOrigem);
    if (cepLimpo && cepLimpo.length !== 8) {
      toast.error('O CEP de origem deve ter 8 dígitos.');
      return;
    }

    setCarregando(true);
    setAvisoConfig(false);
    setModoDemo(false);

    try {
      const { data, error } = await supabase.functions.invoke('mandabem-envios', {
        body: {
          start_date: startDate,
          end_date: endDate,
          cep_origem: cepLimpo,
          peso: configOrigem.peso,
          altura: configOrigem.altura,
          largura: configOrigem.largura,
          comprimento: configOrigem.comprimento,
        },
      });

      if (error) {
        let msg = error.message || 'Erro ao consultar Manda Bem.';
        let configPendente = false;
        try {
          const ctx = await error.context?.json?.();
          if (ctx?.erro) msg = ctx.erro;
          if (ctx?.config_pendente) configPendente = true;
        } catch {
          // segue com a mensagem padrão
        }
        if (configPendente) setAvisoConfig(true);
        toast.error(msg);
        return;
      }

      if (data?.erro) {
        if (data.config_pendente) setAvisoConfig(true);
        toast.error(data.erro);
        return;
      }

      const lista = Array.isArray(data?.envios) ? data.envios : [];
      const conciliados = conciliarEnvios(lista, funcionarios);
      setItens(conciliados);

      if (conciliados.length === 0) {
        toast.info('Nenhum envio encontrado na Manda Bem para este período.');
      } else {
        const pendentes = conciliados.filter((i) => !i.promotorId).length;
        toast.success(
          `${conciliados.length} envio(s) carregado(s). ${
            pendentes > 0 ? `${pendentes} precisa(m) de vínculo manual.` : 'Todos vinculados!'
          }`,
        );
      }
    } catch (err) {
      console.error('Erro ao puxar envios:', err);
      toast.error('Falha na comunicação com o servidor.');
    } finally {
      setCarregando(false);
    }
  }

  function carregarExemplo() {
    if (funcionarios.length === 0) {
      toast.info('Cadastre ao menos um funcionário primeiro para testar o cruzamento.');
    }
    const exemplo = criarEnviosExemplo(funcionarios);
    setItens(conciliarEnvios(exemplo, funcionarios));
    setModoDemo(true);
    toast.success('Envios de demonstração carregados para conferência.');
  }

  function atualizarItem(uid, patch) {
    setItens((prev) => prev.map((item) => (item.uid === uid ? { ...item, ...patch } : item)));
  }

  function trocarPromotor(uid, promotorId) {
    const func = mapaFuncionarios.get(promotorId);
    atualizarItem(uid, {
      promotorId,
      empresaId: func?.empresa_id || '',
      confianca: promotorId ? 'manual' : 'nao_encontrado',
    });
  }

  const itensFiltrados = useMemo(() => {
    const q = normalizarTexto(busca);
    return itens.filter((item) => {
      if (filtroVinculo === 'pendentes' && item.promotorId) return false;
      if (filtroVinculo === 'vinculados' && !item.promotorId) return false;
      if (filtroEmpresa && item.empresaId !== filtroEmpresa) return false;
      if (!q) return true;
      const func = mapaFuncionarios.get(item.promotorId);
      const emp = mapaEmpresas.get(item.empresaId);
      const alvo = normalizarTexto(
        [
          item.envio?.destinatario,
          item.envio?.rastreio,
          item.envio?.servico,
          func?.nome,
          func?.cpf,
          emp?.nome,
        ].join(' '),
      );
      return alvo.includes(q);
    });
  }, [itens, busca, filtroVinculo, filtroEmpresa, mapaFuncionarios, mapaEmpresas]);

  const totais = useMemo(() => {
    let totalMandaBem = 0;
    let totalCobrado = 0;
    let vinculados = 0;
    let selecionados = 0;

    for (const i of itens) {
      if (i.promotorId) vinculados += 1;
      if (i.incluir) {
        selecionados += 1;
        totalMandaBem += Number(i.valorMandaBem) || 0;
        totalCobrado += Number(i.valorCobrado) || 0;
      }
    }
    return {
      total: itens.length,
      vinculados,
      pendentes: itens.length - vinculados,
      selecionados,
      totalMandaBem,
      totalCobrado,
    };
  }, [itens]);

  const resumoEmpresas = useMemo(
    () => resumirPorEmpresa(itens, empresas),
    [itens, empresas],
  );

  function exportarCsvGeral() {
    const selecionados = itens.filter((i) => i.incluir);
    if (selecionados.length === 0) {
      toast.error('Marque pelo menos um envio para exportar.');
      return;
    }
    const ini = dataBrParaIso(startDateBr) || startDateBr.replace(/\//g, '-');
    const fim = dataBrParaIso(endDateBr) || endDateBr.replace(/\//g, '-');
    const csv = gerarCsvEnvios(selecionados, empresas, funcionarios);
    baixarArquivo(csv, `envios-mandabem-${ini}-a-${fim}.csv`, 'text/csv;charset=utf-8;');
    toast.success('CSV geral baixado.');
  }

  function exportarCsvEmpresa(grupo) {
    const ini = dataBrParaIso(startDateBr) || startDateBr.replace(/\//g, '-');
    const fim = dataBrParaIso(endDateBr) || endDateBr.replace(/\//g, '-');
    const csv = gerarCsvEnvios(grupo.itens, empresas, funcionarios);
    const slug = normalizarTexto(grupo.empresaNome).replace(/\s+/g, '-') || 'sem-empresa';
    baixarArquivo(csv, `envios-${slug}-${ini}-a-${fim}.csv`, 'text/csv;charset=utf-8;');
    toast.success(`CSV de ${grupo.empresaNome} baixado.`);
  }

  function abrirReembolsoEmpresa(grupo) {
    const emp = mapaEmpresas.get(grupo.empresaId);
    const itensIndividuais = grupo.itens.map((i) => {
      const e = i.envio || {};
      const func = mapaFuncionarios.get(i.promotorId);
      const dataBr = formatarDataBr(e.data) || endDateBr;
      const servico = e.servico || 'Correios';
      const rastreio = e.rastreio ? `rastreio: ${e.rastreio}` : '';
      const destino = [e.cidade, e.estado].filter(Boolean).join('/');
      const nomePromotor = func?.nome || e.destinatario || '';
      const desc = `${servico} ${dataBr} ${rastreio} ref. ao envio para o colaborador${destino ? ` de ${destino}` : ''}${nomePromotor ? ` : ${nomePromotor}` : ''}`.replace(/\s+/g, ' ').trim();
      return {
        data: dataBr,
        job: 'ENVIOS CORREIOS',
        descricao: desc,
        tipoDespesa: 'Outras despesas',
        qtd: 1,
        valorUnit: Number((Number(i.valorCobrado) || 0).toFixed(2)),
      };
    });

    navigate('/reembolsos', {
      state: {
        origemEnvios: true,
        cliente: grupo.empresaNome,
        tomadorRazaoSocial: emp?.nome || grupo.empresaNome,
        tomadorCnpj: emp?.cnpj || grupo.empresaCnpj || '',
        itens: itensIndividuais,
      },
    });
  }

  async function exportarPdfEmpresa(grupo) {
    try {
      const emp = mapaEmpresas.get(grupo.empresaId) || { nome: grupo.empresaNome, cnpj: grupo.empresaCnpj };
      const bytes = await gerarPdfFaturaEmpresa({
        empresa: emp,
        itens: grupo.itens,
        funcionarios,
        periodo: { start_date: startDateBr, end_date: endDateBr },
      });
      const ini = dataBrParaIso(startDateBr) || startDateBr.replace(/\//g, '-');
      const fim = dataBrParaIso(endDateBr) || endDateBr.replace(/\//g, '-');
      const slug = normalizarTexto(grupo.empresaNome).replace(/\s+/g, '-') || 'sem-empresa';
      baixarArquivo(bytes, `fatura-envios-${slug}-${ini}-a-${fim}.pdf`, 'application/pdf');
      toast.success(`PDF de ${grupo.empresaNome} gerado.`);
    } catch (err) {
      console.error('Erro ao gerar PDF:', err);
      toast.error('Não consegui gerar o PDF desta empresa.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Envios (Manda Bem)"
        description="Puxe os envios da Manda Bem via API, cruze com os promotores cadastrados, confira os valores e gere os relatórios por empresa."
        actions={
          itens.length > 0 && (
            <Button variant="secondary" onClick={exportarCsvGeral}>
              <Download className="h-4 w-4" />
              Exportar CSV Geral
            </Button>
          )
        }
      />

      {/* Filtros de busca na API */}
      <Panel title="Consultar envios na Manda Bem" icon={Truck}>
        <div className="space-y-4 p-5">
          {/* Atalhos rápidos de período */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Período rápido:</span>
            {ATALHOS_PERIODO.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => aplicarAtalho(a.id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  atalhoAtivo === a.id
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-line bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Data inicial (DD/MM/AAAA)</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                placeholder="DD/MM/AAAA"
                value={startDateBr}
                onChange={(e) => {
                  setStartDateBr(mascaraDataBr(e.target.value));
                  setAtalhoAtivo('');
                }}
                className="h-9 w-36 rounded-lg border border-line bg-white px-3 text-sm text-ink tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Data final (DD/MM/AAAA)</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                placeholder="DD/MM/AAAA"
                value={endDateBr}
                onChange={(e) => {
                  setEndDateBr(mascaraDataBr(e.target.value));
                  setAtalhoAtivo('');
                }}
                className="h-9 w-36 rounded-lg border border-line bg-white px-3 text-sm text-ink tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">CEP de origem (cotar valor)</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={9}
                placeholder="00000000"
                value={configOrigem.cepOrigem}
                onChange={(e) => atualizarConfigOrigem('cepOrigem', soDigitos(e.target.value).slice(0, 8))}
                className="h-9 w-32 rounded-lg border border-line bg-white px-3 text-sm text-ink tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Peso (kg)</label>
              <input
                type="text"
                value={configOrigem.peso}
                onChange={(e) => atualizarConfigOrigem('peso', e.target.value)}
                className="h-9 w-20 rounded-lg border border-line bg-white px-2.5 text-sm text-ink tabular-nums"
              />
            </div>

            <div className="flex items-end gap-1.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Alt (cm)</label>
                <input
                  type="text"
                  value={configOrigem.altura}
                  onChange={(e) => atualizarConfigOrigem('altura', e.target.value)}
                  className="h-9 w-16 rounded-lg border border-line bg-white px-2 text-sm text-ink tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Larg</label>
                <input
                  type="text"
                  value={configOrigem.largura}
                  onChange={(e) => atualizarConfigOrigem('largura', e.target.value)}
                  className="h-9 w-16 rounded-lg border border-line bg-white px-2 text-sm text-ink tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Comp</label>
                <input
                  type="text"
                  value={configOrigem.comprimento}
                  onChange={(e) => atualizarConfigOrigem('comprimento', e.target.value)}
                  className="h-9 w-16 rounded-lg border border-line bg-white px-2 text-sm text-ink tabular-nums"
                />
              </div>
            </div>

            <Button onClick={puxarMandaBem} disabled={carregando || carregandoCadastros}>
              <RefreshCw className={`h-4 w-4 ${carregando ? 'animate-spin' : ''}`} />
              {carregando ? 'Puxando da API...' : 'Puxar da Manda Bem'}
            </Button>

            <Button variant="ghost" onClick={carregarExemplo} disabled={carregandoCadastros}>
              <Sparkles className="h-4 w-4" />
              Testar com exemplo
            </Button>

            {modoDemo && (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
                Modo demonstração (dados fictícios)
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Informe o <strong>CEP de origem</strong> (8 dígitos) para consultar automaticamente o valor do frete pela API da Manda Bem (<code className="text-[11px]">/ws/valor_envio</code>) usando o serviço e o CEP de destino de cada envio.
          </p>
        </div>

        {avisoConfig && (
          <div className="mx-5 mb-5 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="space-y-1">
              <p className="font-semibold">Credenciais da Manda Bem ainda não configuradas no Supabase</p>
              <p className="text-amber-800">
                Configure os Secrets <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-xs">MANDABEM_PLATAFORMA_ID</code> e{' '}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-xs">MANDABEM_PLATAFORMA_CHAVE</code> na Edge Function{' '}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-xs">mandabem-envios</code>. Enquanto isso, você pode clicar em{' '}
                <strong>Testar com exemplo</strong> para validar a conferência e os PDFs.
              </p>
            </div>
          </div>
        )}
      </Panel>

      {/* Cards de resumo */}
      {itens.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="panel p-4">
            <p className="text-xs font-medium text-slate-500">Envios carregados</p>
            <p className="mt-1 text-2xl font-semibold text-ink tabular-nums">{totais.total}</p>
            <p className="mt-0.5 text-xs text-slate-500">{totais.selecionados} incluído(s) no relatório</p>
          </div>
          <div className="panel p-4">
            <p className="text-xs font-medium text-slate-500">Vínculo com promotores</p>
            <p className="mt-1 text-2xl font-semibold text-ink tabular-nums">
              {totais.vinculados} <span className="text-sm font-normal text-slate-400">/ {totais.total}</span>
            </p>
            <p className={`mt-0.5 text-xs ${totais.pendentes > 0 ? 'font-medium text-rose-600' : 'text-emerald-600'}`}>
              {totais.pendentes > 0 ? `${totais.pendentes} sem promotor vinculado` : 'Todos vinculados'}
            </p>
          </div>
          <div className="panel p-4">
            <p className="text-xs font-medium text-slate-500">Total Manda Bem</p>
            <p className="mt-1 text-2xl font-semibold text-ink tabular-nums">{formatarMoeda(totais.totalMandaBem)}</p>
            <p className="mt-0.5 text-xs text-slate-500">Soma dos envios marcados</p>
          </div>
          <div className="panel p-4">
            <p className="text-xs font-medium text-slate-500">Total Conferido (Empresas)</p>
            <p className="mt-1 text-2xl font-semibold text-brand-700 tabular-nums">{formatarMoeda(totais.totalCobrado)}</p>
            <p className="mt-0.5 text-xs text-slate-500">Valor final para cobrança</p>
          </div>
        </div>
      )}

      {/* Resumo por empresa para envio */}
      {resumoEmpresas.length > 0 && (
        <Panel
          title="Fechamento por Empresa"
          icon={Building2}
          meta={`${resumoEmpresas.length} grupo(s)`}
        >
          <div className="divide-y divide-line-soft">
            {resumoEmpresas.map((grupo) => (
              <div
                key={grupo.empresaId || 'sem-empresa'}
                className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">{grupo.empresaNome}</span>
                    {!grupo.empresaId && (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
                        Vincule o promotor/empresa abaixo
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {grupo.quantidade} envio(s) • Manda Bem: {formatarMoeda(grupo.totalMandaBem)} •{' '}
                    <strong className="text-ink">A cobrar: {formatarMoeda(grupo.totalCobrado)}</strong>
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => exportarCsvEmpresa(grupo)}>
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => exportarPdfEmpresa(grupo)}>
                    <FileText className="h-3.5 w-3.5" />
                    Baixar PDF
                  </Button>
                  <Button size="sm" onClick={() => abrirReembolsoEmpresa(grupo)}>
                    <Receipt className="h-3.5 w-3.5" />
                    Gerar Recibo / Fatura
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* Tabela de conferência */}
      {itens.length > 0 && (
        <Panel title="Conferência de Envios e Promotores" icon={CheckCircle2}>
          <div className="flex flex-wrap items-center gap-3 border-b border-line-soft px-5 py-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por destinatário, promotor ou rastreio..."
                className="h-9 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-sm text-ink"
              />
            </div>

            <select
              value={filtroVinculo}
              onChange={(e) => setFiltroVinculo(e.target.value)}
              className="h-9 rounded-lg border border-line bg-white px-3 text-sm text-ink"
            >
              <option value="todos">Todos os vínculos</option>
              <option value="pendentes">Somente sem promotor</option>
              <option value="vinculados">Somente vinculados</option>
            </select>

            <select
              value={filtroEmpresa}
              onChange={(e) => setFiltroEmpresa(e.target.value)}
              className="h-9 rounded-lg border border-line bg-white px-3 text-sm text-ink"
            >
              <option value="">Todas as empresas</option>
              {empresas.map((e) => (
                <option key={e.id} value={e.id}>{e.nome}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line-soft bg-slate-50/70 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-3 w-10">Incluir</th>
                  <th className="px-4 py-3">Envio / Rastreio</th>
                  <th className="px-4 py-3">Destinatário (Manda Bem)</th>
                  <th className="px-4 py-3 min-w-[230px]">Promotor (Sistema)</th>
                  <th className="px-4 py-3 min-w-[190px]">Empresa / Conta / CDC</th>
                  <th className="px-4 py-3 text-right">Manda Bem</th>
                  <th className="px-4 py-3 text-right w-32">Valor Cobrado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {itensFiltrados.map((item) => {
                  const e = item.envio || {};
                  const func = mapaFuncionarios.get(item.promotorId);
                  const badge = BADGE_CONFIANCA[item.confianca] || BADGE_CONFIANCA.nao_encontrado;

                  return (
                    <tr key={item.uid} className={!item.incluir ? 'bg-slate-50/60 opacity-60' : 'hover:bg-slate-50/50'}>
                      <td className="px-4 py-3 align-top">
                        <input
                          type="checkbox"
                          checked={item.incluir}
                          onChange={(ev) => atualizarItem(item.uid, { incluir: ev.target.checked })}
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600"
                        />
                      </td>

                      <td className="px-4 py-3 align-top">
                        <div className="font-medium text-ink">{e.rastreio || e.id}</div>
                        <div className="text-xs text-slate-500">
                          {[e.servico, formatarDataBr(e.data)].filter(Boolean).join(' • ')}
                        </div>
                        {e.status && (
                          <span
                            className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                              /entregue/i.test(e.status)
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-slate-200 bg-slate-50 text-slate-600'
                            }`}
                          >
                            {/entregue/i.test(e.status) ? 'Entregue' : e.status}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top">
                        <div className="font-medium text-ink">{e.destinatario || '-'}</div>
                        <div className="text-xs text-slate-500">
                          {[e.cpf ? `CPF ${e.cpf}` : null, e.cidade && e.estado ? `${e.cidade}/${e.estado}` : e.cep]
                            .filter(Boolean)
                            .join(' • ')}
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top">
                        <SeletorPromotor
                          value={item.promotorId}
                          funcionarios={funcionarios}
                          onChange={(novoId) => trocarPromotor(item.uid, novoId)}
                        />
                        <div className="mt-1 flex items-center gap-1.5">
                          <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top">
                        <select
                          value={item.empresaId}
                          onChange={(ev) => atualizarItem(item.uid, { empresaId: ev.target.value })}
                          className="h-8 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
                        >
                          <option value="">-- Sem empresa --</option>
                          {empresas.map((emp) => (
                            <option key={emp.id} value={emp.id}>{emp.nome}</option>
                          ))}
                        </select>
                        {func && (func.conta || func.cdc) && (
                          <div className="mt-1 text-[11px] text-slate-500">
                            {[func.conta ? `Conta: ${func.conta}` : null, func.cdc ? `CDC: ${func.cdc}` : null]
                              .filter(Boolean)
                              .join(' • ')}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right align-top tabular-nums text-slate-600">
                        {formatarMoeda(item.valorMandaBem)}
                      </td>

                      <td className="px-4 py-3 text-right align-top">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.valorCobrado}
                          onChange={(ev) =>
                            atualizarItem(item.uid, { valorCobrado: Number(ev.target.value) || 0 })
                          }
                          className="h-8 w-24 rounded-md border border-line bg-white px-2 text-right text-xs font-medium text-ink tabular-nums"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {solicitacoesCorreios.length > 0 && (
        <Panel
          title={`Solicitações de Logística Reversa / Correios (${solicitacoesCorreios.length})`}
          icon={Package}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line-soft bg-slate-50/70 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Colaborador / CPF</th>
                  <th className="px-4 py-2.5 font-semibold">Material / Ativos</th>
                  <th className="px-4 py-2.5 font-semibold">Modalidade</th>
                  <th className="px-4 py-2.5 font-semibold">Data</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {solicitacoesCorreios.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/50">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-ink">{s.promotor_nome || '—'}</div>
                      {s.cpf && <div className="text-[11px] text-slate-500">CPF: {s.cpf}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{s.material || '—'}</td>
                    <td className="px-4 py-2.5">
                      <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                        {s.modalidade || 'Correios'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-slate-500">
                      {s.created_at ? formatarDataBr(String(s.created_at).slice(0, 10)) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => removerSolicitacaoCorreios(s.id)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                        title="Concluir e remover solicitação"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Concluir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
