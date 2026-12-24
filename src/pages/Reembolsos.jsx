import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  FileText, Plus, Trash2, Download, Building2, Receipt, Files, Sparkles,
  Settings2, Edit2, X, Save, BookmarkPlus, ChevronDown, ChevronUp, Check, Search, Zap, Truck, History,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import { listarEmpresas, listarFuncionarios } from '../lib/dados';
import {
  conciliarEnvios,
  formatarDataBr,
  formatarMoeda,
  mascaraDataBr,
  normalizarTexto,
  soDigitos,
} from '../lib/mandabem';
import {
  aplicarPromotorNaDescricao,
  carregarModelosDespesa,
  carregarTomadoresSalvos,
  competenciaPorOffset,
  excluirModeloBanco,
  excluirTomadorBanco,
  intervaloDaCompetencia,
  listarHistoricoReembolsosBanco,
  listarModelosBanco,
  listarTomadoresBanco,
  obterProximoNumeroReciboBanco,
  registrarEmissaoReembolsoBanco,
  resolverVariaveisModelo,
  salvarModeloBanco,
  salvarModelosDespesa,
  salvarTomadorBanco,
  salvarTomadorPersonalizado,
} from '../lib/modelosDespesa';
import { criarDespesaDeReembolsoBanco } from '../lib/despesas';
import { PageHeader, Panel, Button } from '../components/ui';
import ModelosAnexadosPanel from '../components/ModelosAnexadosPanel';
import {
  gerarPdfFormularioSpar,
  gerarPdfNotaDebito,
  gerarPdfReciboTarhget,
  TIPOS_DESPESA_SPAR,
} from '../pdf/reembolsosPdf';

const ULTIMO_RECIBO_KEY = 'systarhget:ultimo-numero-recibo';

function proximoNumeroRecibo() {
  try {
    const salvo = localStorage.getItem(ULTIMO_RECIBO_KEY);
    if (salvo) return String(Number(salvo) + 1).padStart(7, '0');
  } catch {
    // ignora
  }
  return '0005393';
}

function registrarNumeroRecibo(num) {
  try {
    const n = Number(String(num).replace(/\D/g, ''));
    if (Number.isFinite(n) && n > 0) localStorage.setItem(ULTIMO_RECIBO_KEY, String(n));
  } catch {
    // ignora
  }
}

function hojeBr() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function baixarPdf(bytes, nomeArquivo) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function criarItemVazio() {
  return {
    uid: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    data: hojeBr(),
    job: 'REEMBOLSO',
    descricao: '',
    templateDescricao: '',
    promotorId: '',
    tipoDespesa: 'Outras despesas',
    qtd: 1,
    valorUnit: 0,
  };
}

function modeloEmBranco() {
  return {
    id: '',
    nome: '',
    cliente: '',
    cidade: 'FORTALEZA',
    tomadorId: '',
    job: 'ARMAZENAMENTO',
    descricao: '',
    tipoDespesa: 'Outras despesas',
    qtd: 1,
    valorUnit: 0,
  };
}

const VARIAVEIS_DICA = ['{COMPETENCIA}', '{MES}', '{ANO}', '{DATA}', '{CLIENTE}', '{PROMOTOR}'];

export default function Reembolsos() {
  const location = useLocation();
  const stInicial = location.state?.origemEnvios ? location.state : null;
  const [empresas, setEmpresas] = useState([]);
  const [funcionarios, setFuncionarios] = useState([]);
  const [tomadores, setTomadores] = useState(carregarTomadoresSalvos);
  const [modelos, setModelos] = useState(carregarModelosDespesa);
  const [clienteAtivoId, setClienteAtivoId] = useState(() => (stInicial ? '' : tomadores[0]?.id || ''));
  const [mostrarCabecalho, setMostrarCabecalho] = useState(false);
  const [mostrarAnexos, setMostrarAnexos] = useState(false);
  const [mostrarHistorico, setMostrarHistorico] = useState(false);
  const [historico, setHistorico] = useState([]);
  const [buscaCliente, setBuscaCliente] = useState('');
  const [somenteEmpresaMb, setSomenteEmpresaMb] = useState(false);

  const [numeroRecibo, setNumeroRecibo] = useState(proximoNumeroRecibo);
  const [dataEmissao, setDataEmissao] = useState(hojeBr);
  const [vencimento, setVencimento] = useState('');
  const [cliente, setCliente] = useState(() => stInicial?.cliente || tomadores[0]?.cliente || 'WELLA');
  const [cidade, setCidade] = useState(() => tomadores[0]?.cidade || 'FORTALEZA');
  const [competencia, setCompetencia] = useState(() => stInicial?.competencia || competenciaPorOffset(0));

  const [tomadorRazaoSocial, setTomadorRazaoSocial] = useState(
    () => stInicial?.tomadorRazaoSocial || tomadores[0]?.razaoSocial || '',
  );
  const [tomadorCnpj, setTomadorCnpj] = useState(
    () => stInicial?.tomadorCnpj || tomadores[0]?.cnpj || '',
  );
  const [tomadorEndereco, setTomadorEndereco] = useState(tomadores[0]?.endereco || '');
  const [tomadorContato, setTomadorContato] = useState(tomadores[0]?.contato || '');
  const [tomadorTelefone, setTomadorTelefone] = useState(tomadores[0]?.telefone || '');
  const [tomadorEmail, setTomadorEmail] = useState(tomadores[0]?.email || '');

  const [sparEmpresa, setSparEmpresa] = useState(() => tomadores[0]?.sparEmpresa || 'temporarios');
  const [documentoPadrao, setDocumentoPadrao] = useState(() => tomadores[0]?.documentoPadrao || 'spar');
  const [gestor, setGestor] = useState(() => tomadores[0]?.gestor || '');
  const [importanciaAdiantada, setImportanciaAdiantada] = useState(0);
  const [tiposCusto, setTiposCusto] = useState({
    administrativo: true,
    faturadoOrcamento: true,
    clienteFaturavel: true,
    clienteNaoFaturavel: false,
  });

  const [itens, setItens] = useState(() =>
    Array.isArray(stInicial?.itens) && stInicial.itens.length > 0
      ? stInicial.itens.map((i, idx) => ({ ...criarItemVazio(), ...i, uid: `env-${idx}-${Date.now()}` }))
      : [criarItemVazio()],
  );
  const [gerando, setGerando] = useState(false);

  // Modal de gerenciamento de modelos de despesa
  const [modalModelos, setModalModelos] = useState(false);
  const [editModelo, setEditModelo] = useState(modeloEmBranco);
  const nomeModeloRef = useRef(null);

  // Busca integrada da Manda Bem direto no Reembolsos
  const [modalMandaBem, setModalMandaBem] = useState(false);
  const [buscandoMandaBem, setBuscandoMandaBem] = useState(false);
  const [enviosMandaBem, setEnviosMandaBem] = useState([]);
  const [cepOrigemMb, setCepOrigemMb] = useState(() => {
    try {
      const s = JSON.parse(localStorage.getItem('systarhget:mandabem-origem') || '{}');
      return String(s.cepOrigem || '');
    } catch {
      return '';
    }
  });

  useEffect(() => {
    if (!modalModelos) return undefined;
    const t = setTimeout(() => nomeModeloRef.current?.focus(), 30);
    return () => clearTimeout(t);
  }, [modalModelos]);

  useEffect(() => {
    listarEmpresas()
      .then((lista) => {
        const ord = [...(lista || [])].sort((a, b) =>
          String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR', { sensitivity: 'base' }),
        );
        setEmpresas(ord);
      })
      .catch(() => {});

    listarFuncionarios()
      .then((lista) => {
        const ord = [...(lista || [])].sort((a, b) =>
          String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR', { sensitivity: 'base' }),
        );
        setFuncionarios(ord);
      })
      .catch(() => {});

    listarModelosBanco()
      .then((lista) => {
        if (lista.length > 0) setModelos(lista);
      })
      .catch(() => {});

    listarTomadoresBanco()
      .then((lista) => {
        if (lista.length > 0) {
          setTomadores(lista);
          if (stInicial?.cliente) {
            const q = normalizarTexto(stInicial.cliente);
            const match = lista.find(
              (t) =>
                normalizarTexto(t.cliente) === q ||
                normalizarTexto(t.razaoSocial).includes(q) ||
                q.includes(normalizarTexto(t.cliente || '___')),
            );
            if (match) {
              setClienteAtivoId(match.id);
              setDocumentoPadrao(match.documentoPadrao || 'spar');
              setCidade(match.cidade || 'FORTALEZA');
              setTomadorEndereco(match.endereco || '');
              setTomadorContato(match.contato || '');
              setTomadorTelefone(match.telefone || '');
              setTomadorEmail(match.email || '');
            }
          }
        }
      })
      .catch(() => {});

    obterProximoNumeroReciboBanco()
      .then((num) => setNumeroRecibo(num))
      .catch(() => {});

    listarHistoricoReembolsosBanco()
      .then((lista) => setHistorico(lista))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (stInicial) {
      toast.success('Dados dos envios carregados para emissão do recibo e formulário SPAR.');
    }
  }, [stInicial]);

  const tomadoresFiltrados = useMemo(() => {
    const q = normalizarTexto(buscaCliente);
    const ordenados = [...tomadores].sort((a, b) =>
      String(a.cliente || a.razaoSocial || '').localeCompare(
        String(b.cliente || b.razaoSocial || ''),
        'pt-BR',
        { sensitivity: 'base' },
      ),
    );
    if (!q) return ordenados;
    return ordenados.filter((t) =>
      normalizarTexto([t.cliente, t.razaoSocial, t.contato, t.cnpj, t.label].join(' ')).includes(q),
    );
  }, [tomadores, buscaCliente]);

  const modelosDoCliente = useMemo(() => {
    const proprios = modelos.filter((m) => clienteAtivoId && m.tomadorId === clienteAtivoId);
    const gerais = modelos.filter((m) => !m.tomadorId);
    return [...proprios, ...gerais];
  }, [modelos, clienteAtivoId]);

  const modelosOutros = useMemo(() => {
    return modelos
      .filter((m) => m.tomadorId && m.tomadorId !== clienteAtivoId)
      .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR', { sensitivity: 'base' }));
  }, [modelos, clienteAtivoId]);

  const totalGeral = useMemo(
    () => itens.reduce((acc, i) => acc + (Number(i.qtd) || 0) * (Number(i.valorUnit) || 0), 0),
    [itens],
  );

  function selecionarClienteCabecalho(id, { atualizarDespesa = true } = {}) {
    const t = tomadores.find((x) => x.id === id);
    if (t) {
      const novoCliente = t.cliente || cliente;
      const novaCidade = t.cidade || 'FORTALEZA';
      setClienteAtivoId(t.id);
      setCliente(novoCliente);
      setCidade(novaCidade);
      setGestor(t.gestor || '');
      setTomadorRazaoSocial(t.razaoSocial || '');
      setTomadorCnpj(t.cnpj || '');
      setTomadorEndereco(t.endereco || '');
      setTomadorContato(t.contato || '');
      setTomadorTelefone(t.telefone || '');
      setTomadorEmail(t.email || '');
      if (t.sparEmpresa) setSparEmpresa(t.sparEmpresa);
      setDocumentoPadrao(t.documentoPadrao || 'spar');

      // Se não há despesas preenchidas ainda e existe um modelo vinculado a este cliente, aplica automático
      if (atualizarDespesa) {
        const modeloVinculado = modelos.find((m) => m.tomadorId === t.id);
        const vazio = itens.length === 1 && !itens[0].descricao && !itens[0].valorUnit;
        if (modeloVinculado && vazio) {
          setItens([
            {
              ...itens[0],
              job: modeloVinculado.job || 'REEMBOLSO',
              descricao: resolverVariaveisModelo(modeloVinculado.descricao, {
                competencia,
                data: dataEmissao,
                cliente: novoCliente,
                cidade: novaCidade,
              }),
              templateDescricao: modeloVinculado.descricao,
              tipoDespesa: modeloVinculado.tipoDespesa || 'Outras despesas',
              qtd: Number(modeloVinculado.qtd) || 1,
              valorUnit: Number(modeloVinculado.valorUnit) || 0,
            },
          ]);
        }
      }
      return true;
    }

    const emp = empresas.find((e) => e.id === id);
    if (emp) {
      setClienteAtivoId('');
      setTomadorRazaoSocial(emp.nome || '');
      setTomadorCnpj(emp.cnpj || '');
      setTomadorEndereco(emp.endereco || '');
      setCliente(emp.nome || '');
      return true;
    }
    return false;
  }

  async function salvarClienteAtual(comoNovo = false) {
    if (!tomadorRazaoSocial.trim() && !cliente.trim()) {
      toast.error('Preencha pelo menos o Cliente ou a Razão Social.');
      return;
    }
    const label = [cliente.trim() || tomadorRazaoSocial.trim(), tomadorContato.split('|')[0]?.trim()]
      .filter(Boolean)
      .join(' — ');
    const novo = {
      id: !comoNovo && clienteAtivoId ? clienteAtivoId : `cli-${Date.now()}`,
      label,
      cliente: cliente.trim(),
      cidade: cidade.trim() || 'FORTALEZA',
      gestor: gestor.trim(),
      razaoSocial: tomadorRazaoSocial.trim(),
      cnpj: tomadorCnpj.trim(),
      endereco: tomadorEndereco.trim(),
      contato: tomadorContato.trim(),
      telefone: tomadorTelefone.trim(),
      email: tomadorEmail.trim(),
      sparEmpresa,
      documentoPadrao,
    };
    try {
      const salvo = await salvarTomadorBanco(novo);
      setTomadores((prev) => {
        const existe = prev.some((t) => t.id === salvo.id);
        return existe ? prev.map((t) => (t.id === salvo.id ? salvo : t)) : [...prev, salvo];
      });
      setClienteAtivoId(salvo.id);
      toast.success(comoNovo ? 'Novo cliente salvo no banco!' : 'Dados do cliente atualizados no banco!');
    } catch (err) {
      console.error('Erro ao salvar cliente no banco:', err);
      const atualizados = salvarTomadorPersonalizado(novo);
      setTomadores(atualizados);
      setClienteAtivoId(novo.id);
      toast.success('Cliente salvo localmente.');
    }
  }

  async function removerCliente(id) {
    if (tomadores.length <= 1) {
      toast.error('Mantenha pelo menos um cliente cadastrado.');
      return;
    }
    try {
      await excluirTomadorBanco(id);
      const restantes = tomadores.filter((t) => t.id !== id);
      setTomadores(restantes);
      if (clienteAtivoId === id && restantes[0]) {
        selecionarClienteCabecalho(restantes[0].id, { atualizarDespesa: false });
      }
      toast.success('Cliente removido.');
    } catch (err) {
      console.error('Erro ao remover cliente:', err);
      toast.error('Não consegui remover o cliente.');
    }
  }

  function alterarCompetencia(novaComp) {
    setCompetencia(novaComp);
    setItens((prev) =>
      prev.map((item) => {
        if (!item.templateDescricao) return item;
        return {
          ...item,
          descricao: resolverVariaveisModelo(item.templateDescricao, {
            competencia: novaComp,
            data: item.data || dataEmissao,
            cliente,
            cidade,
          }),
        };
      }),
    );
  }

  async function buscarEnviosMandaBemNaTela() {
    const { start_date, end_date } = intervaloDaCompetencia(competencia);
    const cepLimpo = soDigitos(cepOrigemMb).slice(0, 8);
    if (cepLimpo) {
      try {
        const atual = JSON.parse(localStorage.getItem('systarhget:mandabem-origem') || '{}');
        localStorage.setItem('systarhget:mandabem-origem', JSON.stringify({ ...atual, cepOrigem: cepLimpo }));
      } catch {
        // ignora
      }
    }

    setModalMandaBem(true);
    setBuscandoMandaBem(true);
    try {
      const { data, error } = await supabase.functions.invoke('mandabem-envios', {
        body: {
          start_date,
          end_date,
          cep_origem: cepLimpo,
          peso: '0.3',
          altura: '2',
          largura: '16',
          comprimento: '24',
        },
      });
      if (error || data?.erro) {
        toast.error(data?.erro || error?.message || 'Não consegui consultar a Manda Bem.');
        return;
      }
      const lista = Array.isArray(data?.envios) ? data.envios : [];
      const conciliados = conciliarEnvios(lista, funcionarios);
      const qCli = normalizarTexto(cliente);
      const qRazao = normalizarTexto(tomadorRazaoSocial);
      let qtdBate = 0;
      const marcados = conciliados.map((item) => {
        const emp = empresas.find((e) => e.id === item.empresaId);
        const empNorm = normalizarTexto(emp?.nome || '');
        const bate =
          Boolean(empNorm) &&
          ((qCli && (empNorm.includes(qCli) || qCli.includes(empNorm))) ||
            (qRazao && (empNorm.includes(qRazao) || qRazao.includes(empNorm))));
        if (bate) qtdBate += 1;
        return { ...item, _bateCliente: bate };
      });
      const comFiltro = qtdBate > 0;
      setSomenteEmpresaMb(comFiltro);
      setEnviosMandaBem(
        comFiltro ? marcados.map((i) => ({ ...i, incluir: i._bateCliente })) : marcados,
      );
      if (conciliados.length === 0) {
        toast.info(`Nenhum envio encontrado na Manda Bem em ${competencia}.`);
      } else if (comFiltro) {
        toast.success(`${qtdBate} envio(s) encontrado(s) para ${cliente || 'este cliente'} (de ${conciliados.length} no período).`);
      }
    } catch (err) {
      console.error('Erro ao buscar Manda Bem em Reembolsos:', err);
      toast.error('Falha ao consultar Manda Bem.');
    } finally {
      setBuscandoMandaBem(false);
    }
  }

  function incluirEnviosMandaBemNasDespesas() {
    const escolhidos = enviosMandaBem.filter((i) => i.incluir);
    if (escolhidos.length === 0) {
      toast.error('Marque pelo menos um envio para incluir.');
      return;
    }
    const novasLinhas = escolhidos.map((i) => {
      const e = i.envio || {};
      const func = funcionarios.find((f) => f.id === i.promotorId);
      const dataBr = formatarDataBr(e.data) || dataEmissao;
      const servico = e.servico || 'Correios';
      const rastreio = e.rastreio ? `rastreio: ${e.rastreio}` : '';
      const destino = [e.cidade, e.estado].filter(Boolean).join('/');
      const nomePromotor = func?.nome || e.destinatario || '';
      const desc = `${servico} ${dataBr} ${rastreio} ref. ao envio para o colaborador${destino ? ` de ${destino}` : ''}${nomePromotor ? ` : ${nomePromotor}` : ''}`
        .replace(/\s+/g, ' ')
        .trim();
      return {
        ...criarItemVazio(),
        data: dataBr,
        job: 'ENVIOS CORREIOS',
        descricao: desc,
        promotorId: i.promotorId || '',
        tipoDespesa: 'Outras despesas',
        qtd: 1,
        valorUnit: Number((Number(i.valorCobrado) || 0).toFixed(2)),
      };
    });

    setItens((prev) => {
      const vazio = prev.length === 1 && !prev[0].descricao && !prev[0].valorUnit;
      return vazio ? novasLinhas : [...prev, ...novasLinhas];
    });
    setModalMandaBem(false);
    toast.success(`${novasLinhas.length} envio(s) incluído(s) nas despesas!`);
  }

  function aplicarModelo(modelo) {
    if (modelo.id === 'envios-correios') {
      buscarEnviosMandaBemNaTela();
      return;
    }
    const cli = modelo.cliente || cliente;
    const cid = modelo.cidade || cidade;
    if (modelo.tomadorId) {
      selecionarClienteCabecalho(modelo.tomadorId, { atualizarDespesa: false });
    }
    if (modelo.cliente) setCliente(modelo.cliente);
    if (modelo.cidade) setCidade(modelo.cidade);

    const descResolvida = resolverVariaveisModelo(modelo.descricao, {
      competencia,
      data: dataEmissao,
      cliente: cli,
      cidade: cid,
    });

    const novoItem = {
      job: modelo.job || 'REEMBOLSO',
      descricao: descResolvida,
      templateDescricao: modelo.descricao,
      tipoDespesa: modelo.tipoDespesa || 'Outras despesas',
      qtd: Number(modelo.qtd) || 1,
      valorUnit: Number(modelo.valorUnit) || 0,
    };

    setItens((prev) => {
      if (prev.length === 1 && !prev[0].descricao && !prev[0].valorUnit) {
        return [{ ...prev[0], ...novoItem }];
      }
      return [...prev, { ...criarItemVazio(), ...novoItem }];
    });
    toast.success(`Despesa "${modelo.nome}" adicionada!`);
  }

  function atualizarItem(uid, patch) {
    setItens((prev) =>
      prev.map((i) => {
        if (i.uid !== uid) return i;
        const limpaTemplate = 'descricao' in patch && !('templateDescricao' in patch) ? { templateDescricao: '' } : {};
        return { ...i, ...patch, ...limpaTemplate };
      }),
    );
  }

  function removerItem(uid) {
    setItens((prev) => (prev.length > 1 ? prev.filter((i) => i.uid !== uid) : prev));
  }

  async function salvarModeloModal() {
    if (!editModelo.nome.trim() || !editModelo.descricao.trim()) {
      toast.error('Informe o nome do modelo e a descrição da despesa.');
      return;
    }
    const registro = {
      ...editModelo,
      id: editModelo.id || `mod-${Date.now()}`,
      nome: editModelo.nome.trim(),
      cliente: editModelo.cliente.trim(),
      cidade: editModelo.cidade.trim() || 'FORTALEZA',
      job: editModelo.job.trim() || 'REEMBOLSO',
      qtd: Number(editModelo.qtd) || 1,
      valorUnit: Number(editModelo.valorUnit) || 0,
    };
    try {
      const salvo = await salvarModeloBanco(registro);
      const lista = editModelo.id
        ? modelos.map((m) => (m.id === salvo.id ? salvo : m))
        : [...modelos, salvo];
      setModelos(lista);
      salvarModelosDespesa(lista);
      setEditModelo(modeloEmBranco());
      toast.success('Modelo salvo no banco para todos os computadores!');
    } catch (err) {
      console.error('Erro ao salvar modelo no banco:', err);
      toast.error('Não consegui salvar no banco agora.');
    }
  }

  async function excluirModelo(id) {
    try {
      await excluirModeloBanco(id);
      const lista = modelos.filter((m) => m.id !== id);
      setModelos(lista);
      salvarModelosDespesa(lista);
      if (editModelo.id === id) setEditModelo(modeloEmBranco());
      toast.success('Modelo removido.');
    } catch (err) {
      console.error('Erro ao excluir modelo no banco:', err);
      toast.error('Não consegui remover o modelo agora.');
    }
  }

  function montarPayload() {
    return {
      numeroRecibo,
      dataEmissao,
      vencimento,
      cliente,
      cidade,
      competencia,
      tomadorRazaoSocial,
      tomadorCnpj,
      tomadorEndereco,
      tomadorContato,
      tomadorTelefone,
      tomadorEmail,
      sparEmpresa,
      gestor,
      importanciaAdiantada,
      tiposCusto,
      itens,
    };
  }

  async function emitir(qual) {
    if (itens.every((i) => !i.descricao.trim())) {
      toast.error('Preencha ao menos uma descrição de despesa.');
      return;
    }
    setGerando(true);
    try {
      const dados = montarPayload();
      const slug = normalizarTexto(cliente || 'cliente').replace(/\s+/g, '-') || 'reembolso';

      if (qual === 'recibo' || qual === 'combo') {
        const bytesRecibo = await gerarPdfReciboTarhget(dados);
        baixarPdf(bytesRecibo, `recibo-tarhget-${numeroRecibo}-${slug}.pdf`);
      }
      if (qual === 'spar' || (qual === 'combo' && documentoPadrao === 'spar')) {
        const bytesSpar = await gerarPdfFormularioSpar(dados);
        baixarPdf(bytesSpar, `formulario-spar-${slug}.pdf`);
      }
      if (qual === 'nd' || (qual === 'combo' && documentoPadrao === 'nd')) {
        const bytesNd = await gerarPdfNotaDebito(dados);
        baixarPdf(bytesNd, `nota-debito-${numeroRecibo}-${slug}.pdf`);
      }

      if (qual !== 'spar') {
        registrarNumeroRecibo(numeroRecibo);
        registrarEmissaoReembolsoBanco({
          numeroFormatado: numeroRecibo,
          cliente,
          competencia,
          documentoTipo: qual === 'combo' ? documentoPadrao : qual,
          tomadorRazao: tomadorRazaoSocial,
          total: totalGeral,
          itens,
          dados,
        })
          .then((reg) => {
            setHistorico((prev) => [reg, ...prev]);
            criarDespesaDeReembolsoBanco(reg, dados, tomadores).catch(() => {});
            return obterProximoNumeroReciboBanco();
          })
          .then((prox) => setNumeroRecibo(prox))
          .catch(() => setNumeroRecibo(proximoNumeroRecibo()));
      }

      toast.success(
        qual === 'combo'
          ? documentoPadrao === 'nd'
            ? 'Recibo Tarhget + Nota de Débito gerados!'
            : documentoPadrao === 'spar'
              ? 'Recibo Tarhget + Formulário SPAR gerados!'
              : 'Recibo Tarhget gerado!'
          : qual === 'recibo'
            ? 'Modelo 1 (Recibo Tarhget) gerado!'
            : qual === 'nd'
              ? 'Modelo 3 (Nota de Débito) gerado!'
              : 'Modelo 2 (Formulário SPAR) gerado!',
      );
    } catch (err) {
      console.error('Erro ao gerar PDF de reembolso:', err);
      toast.error('Não consegui gerar o PDF. Verifique os dados preenchidos.');
    } finally {
      setGerando(false);
    }
  }

  async function emissaoRelampago(t, modelo) {
    if (!t || !modelo) return;
    selecionarClienteCabecalho(t.id, { atualizarDespesa: false });
    const novoCliente = t.cliente || cliente;
    const novaCidade = t.cidade || 'FORTALEZA';
    const itemPronto = {
      ...criarItemVazio(),
      job: modelo.job || 'REEMBOLSO',
      descricao: resolverVariaveisModelo(modelo.descricao, {
        competencia,
        data: dataEmissao,
        cliente: novoCliente,
        cidade: novaCidade,
      }),
      templateDescricao: modelo.descricao,
      tipoDespesa: modelo.tipoDespesa || 'Outras despesas',
      qtd: Number(modelo.qtd) || 1,
      valorUnit: Number(modelo.valorUnit) || 0,
    };
    setItens([itemPronto]);

    setGerando(true);
    try {
      const docPadrao = t.documentoPadrao || 'spar';
      const slug = normalizarTexto(novoCliente || 'cliente').replace(/\s+/g, '-') || 'reembolso';
      const dados = {
        numeroRecibo,
        dataEmissao,
        vencimento,
        cliente: novoCliente,
        cidade: novaCidade,
        competencia,
        tomadorRazaoSocial: t.razaoSocial || '',
        tomadorCnpj: t.cnpj || '',
        tomadorEndereco: t.endereco || '',
        tomadorContato: t.contato || '',
        tomadorTelefone: t.telefone || '',
        tomadorEmail: t.email || '',
        sparEmpresa: t.sparEmpresa || 'temporarios',
        gestor: t.gestor || '',
        importanciaAdiantada,
        tiposCusto,
        itens: [itemPronto],
      };

      const bytesRecibo = await gerarPdfReciboTarhget(dados);
      baixarPdf(bytesRecibo, `recibo-tarhget-${numeroRecibo}-${slug}.pdf`);
      registrarNumeroRecibo(numeroRecibo);

      if (docPadrao === 'spar') {
        const bytesSpar = await gerarPdfFormularioSpar(dados);
        baixarPdf(bytesSpar, `formulario-spar-${slug}.pdf`);
      } else if (docPadrao === 'nd') {
        const bytesNd = await gerarPdfNotaDebito(dados);
        baixarPdf(bytesNd, `nota-debito-${numeroRecibo}-${slug}.pdf`);
      }

      registrarEmissaoReembolsoBanco({
        numeroFormatado: numeroRecibo,
        cliente: novoCliente,
        competencia,
        documentoTipo: docPadrao,
        tomadorRazao: t.razaoSocial || '',
        total: itemPronto.qtd * itemPronto.valorUnit,
        itens: [itemPronto],
        dados,
      })
        .then((reg) => {
          setHistorico((prev) => [reg, ...prev]);
          criarDespesaDeReembolsoBanco(reg, dados, tomadores).catch(() => {});
          return obterProximoNumeroReciboBanco();
        })
        .then((prox) => setNumeroRecibo(prox))
        .catch(() => setNumeroRecibo(proximoNumeroRecibo()));

      toast.success(`Emissão relâmpago concluída para ${novoCliente}!`);
    } catch (err) {
      console.error('Erro na emissão relâmpago:', err);
      toast.error('Não consegui gerar a emissão relâmpago.');
    } finally {
      setGerando(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reembolsos e Recibos"
        description="O Recibo Tarhget é padrão para todos; ao escolher o cliente, o sistema já identifica o 2º documento vinculado (SPAR ou Nota de Débito)."
        actions={
          <Button disabled={gerando} onClick={() => emitir('combo')}>
            <Files className="h-4 w-4" />
            {documentoPadrao === 'nd'
              ? 'Emitir Recibo + Nota de Débito'
              : documentoPadrao === 'spar'
                ? 'Emitir Recibo + Formulário SPAR'
                : 'Emitir Recibo Tarhget'}
          </Button>
        }
      />

      {/* PASSO 1: Escolher Cliente (troca apenas os dados do cabeçalho) */}
      <Panel
        title="1. Escolha o Cliente (preenche o cabeçalho)"
        icon={Building2}
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setMostrarCabecalho((v) => !v)}
            >
              {mostrarCabecalho ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {mostrarCabecalho ? 'Ocultar cabeçalho' : 'Ver / editar cabeçalho'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setClienteAtivoId('');
                setCliente('');
                setTomadorRazaoSocial('');
                setTomadorCnpj('');
                setTomadorEndereco('');
                setTomadorContato('');
                setTomadorTelefone('');
                setTomadorEmail('');
                setGestor('');
                setMostrarCabecalho(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Novo cliente
            </Button>
          </div>
        }
      >
        <div className="space-y-4 p-5">
          {tomadores.length > 4 && (
            <div className="relative max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={buscaCliente}
                onChange={(e) => setBuscaCliente(e.target.value)}
                placeholder="Buscar cliente, razão social, contato ou CNPJ..."
                className="h-8 w-full rounded-lg border border-line bg-white pl-8 pr-3 text-xs text-ink"
              />
            </div>
          )}

          {/* Cards dos clientes cadastrados */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {tomadoresFiltrados.map((t) => {
              const ativo = clienteAtivoId === t.id;
              const modeloPadrao = modelos.find((m) => m.tomadorId === t.id && Number(m.valorUnit) > 0);
              return (
                <div
                  key={t.id}
                  onClick={() => selecionarClienteCabecalho(t.id)}
                  className={`group relative cursor-pointer rounded-xl border p-3.5 transition-all ${
                    ativo
                      ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-600'
                      : 'border-line bg-white hover:border-brand-300 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {ativo && <Check className="h-3.5 w-3.5 shrink-0 text-brand-700" />}
                        <span className="truncate text-sm font-semibold text-ink">
                          {t.cliente || t.razaoSocial}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-600">{t.razaoSocial}</p>
                      <p className="truncate text-[11px] text-slate-400">
                        {[t.contato, t.cnpj].filter(Boolean).join(' • ')}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="inline-block rounded border border-line bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          {t.documentoPadrao === 'nd'
                            ? 'Recibo + Nota de Débito'
                            : t.documentoPadrao === 'recibo'
                              ? 'Somente Recibo Tarhget'
                              : 'Recibo + Formulário SPAR'}
                        </span>
                        {modeloPadrao && (
                          <button
                            type="button"
                            disabled={gerando}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              emissaoRelampago(t, modeloPadrao);
                            }}
                            title={`Emissão relâmpago: ${modeloPadrao.nome} (${formatarMoeda((modeloPadrao.qtd || 1) * modeloPadrao.valorUnit)})`}
                            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <Zap className="h-2.5 w-2.5" />
                            Relâmpago {formatarMoeda((modeloPadrao.qtd || 1) * modeloPadrao.valorUnit)}
                          </button>
                        )}
                      </div>
                    </div>
                    {tomadores.length > 1 && (
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          removerCliente(t.id);
                        }}
                        className="rounded p-1 text-slate-300 opacity-0 transition-opacity hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100"
                        title="Remover cliente"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Resumo compacto do cabeçalho ativo */}
          {!mostrarCabecalho && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-soft bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600">
              <span>
                <strong>Cabeçalho ativo:</strong> {cliente || '-'} ({cidade}) •{' '}
                {tomadorRazaoSocial || 'Sem razão social'} {tomadorCnpj ? `• CNPJ ${tomadorCnpj}` : ''} •{' '}
                {tomadorContato || 'Sem contato'} • Recibo Nº <strong>{numeroRecibo}</strong> ({dataEmissao})
              </span>
              <button
                type="button"
                onClick={() => setMostrarCabecalho(true)}
                className="font-medium text-brand-700 hover:underline"
              >
                Editar dados
              </button>
            </div>
          )}

          {/* Campos detalhados do cabeçalho (expandível) */}
          {mostrarCabecalho && (
            <div className="space-y-4 rounded-xl border border-line bg-slate-50/50 p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Nº do Recibo</label>
                  <input
                    type="text"
                    value={numeroRecibo}
                    onChange={(e) => setNumeroRecibo(e.target.value)}
                    className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs font-medium text-ink tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Data Emissão</label>
                  <input
                    type="text"
                    maxLength={10}
                    value={dataEmissao}
                    onChange={(e) => setDataEmissao(mascaraDataBr(e.target.value))}
                    className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Vencimento</label>
                  <input
                    type="text"
                    maxLength={10}
                    placeholder="DD/MM/AAAA"
                    value={vencimento}
                    onChange={(e) => setVencimento(mascaraDataBr(e.target.value))}
                    className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Cliente / Marca</label>
                  <input
                    type="text"
                    value={cliente}
                    onChange={(e) => setCliente(e.target.value)}
                    className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Cidade</label>
                  <input
                    type="text"
                    value={cidade}
                    onChange={(e) => setCidade(e.target.value)}
                    className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Gestor (SPAR)</label>
                  <input
                    type="text"
                    value={gestor}
                    onChange={(e) => setGestor(e.target.value)}
                    className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Razão Social (Tomador)</label>
                  <input
                    type="text"
                    value={tomadorRazaoSocial}
                    onChange={(e) => setTomadorRazaoSocial(e.target.value)}
                    className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">CNPJ</label>
                  <input
                    type="text"
                    value={tomadorCnpj}
                    onChange={(e) => setTomadorCnpj(e.target.value)}
                    className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Endereço / Bairro / Estado</label>
                  <input
                    type="text"
                    value={tomadorEndereco}
                    onChange={(e) => setTomadorEndereco(e.target.value)}
                    className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Contato / Responsável</label>
                  <input
                    type="text"
                    value={tomadorContato}
                    onChange={(e) => setTomadorContato(e.target.value)}
                    className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Telefone</label>
                  <input
                    type="text"
                    value={tomadorTelefone}
                    onChange={(e) => setTomadorTelefone(e.target.value)}
                    className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">E-mail</label>
                  <input
                    type="text"
                    value={tomadorEmail}
                    onChange={(e) => setTomadorEmail(e.target.value)}
                    className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Documento vinculado</label>
                  <select
                    value={documentoPadrao}
                    onChange={(e) => setDocumentoPadrao(e.target.value)}
                    className="h-8 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
                  >
                    <option value="spar">Recibo Tarhget + Formulário SPAR</option>
                    <option value="nd">Recibo Tarhget + Nota de Débito</option>
                    <option value="recibo">Somente Recibo Tarhget</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Empresa SPAR (quando usar SPAR)</label>
                  <select
                    value={sparEmpresa}
                    onChange={(e) => setSparEmpresa(e.target.value)}
                    className="h-8 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
                  >
                    <option value="temporarios">Spar Brasil Serviços Temporários</option>
                    <option value="ltda">Spar Brasil Serviços Ltda</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-medium text-slate-500">Tipo de Custo (SPAR):</span>
                  {[
                    ['administrativo', 'Administrativo'],
                    ['faturadoOrcamento', 'Faturado em orçamento'],
                    ['clienteFaturavel', 'Cliente Faturável'],
                    ['clienteNaoFaturavel', 'Não-Faturável'],
                  ].map(([chave, rotulo]) => (
                    <label key={chave} className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={Boolean(tiposCusto[chave])}
                        onChange={(e) => setTiposCusto((p) => ({ ...p, [chave]: e.target.checked }))}
                      />
                      {rotulo}
                    </label>
                  ))}
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500">Adiant.:</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={importanciaAdiantada}
                      onChange={(e) => setImportanciaAdiantada(Number(e.target.value) || 0)}
                      className="h-7 w-20 rounded border border-line bg-white px-2 text-xs text-ink tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {clienteAtivoId && (
                    <Button size="sm" variant="secondary" onClick={() => salvarClienteAtual(false)}>
                      <Save className="h-3.5 w-3.5" />
                      Atualizar cliente
                    </Button>
                  )}
                  <Button size="sm" onClick={() => salvarClienteAtual(true)}>
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    Salvar como novo cliente
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </Panel>

      {/* PASSO 2: Competência e Despesas */}
      <Panel
        title="2. Competência e Despesas"
        icon={Sparkles}
        meta={`Total: ${formatarMoeda(totalGeral)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={buscarEnviosMandaBemNaTela}>
              <Truck className="h-3.5 w-3.5" />
              Puxar Correios (Manda Bem)
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setModalModelos(true)}>
              <Settings2 className="h-3.5 w-3.5" />
              Gerenciar despesas padrão ({modelos.length})
            </Button>
            <Button size="sm" onClick={() => setItens((p) => [...p, criarItemVazio()])}>
              <Plus className="h-3.5 w-3.5" />
              Adicionar linha
            </Button>
          </div>
        }
      >
        <div className="space-y-3 border-b border-line-soft bg-slate-50/40 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Competência:</span>
            {[
              [-1, 'Mês anterior'],
              [0, 'Mês atual'],
              [1, 'Próximo mês'],
            ].map(([offset, label]) => {
              const comp = competenciaPorOffset(offset);
              const ativo = competencia === comp;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => alterarCompetencia(comp)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    ativo
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-line bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label} ({comp})
                </button>
              );
            })}
            <input
              type="text"
              value={competencia}
              onChange={(e) => alterarCompetencia(e.target.value)}
              className="h-7 w-32 rounded-md border border-line bg-white px-2 text-xs text-ink"
              title="Editar competência manualmente"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">
              {cliente ? `Despesas de ${cliente} & gerais:` : 'Despesas rápidas:'}
            </span>
            {modelosDoCliente.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => aplicarModelo(m)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1 text-xs font-medium text-ink shadow-xs hover:border-brand-300 hover:bg-brand-50/40"
              >
                <Sparkles className="h-3 w-3 text-brand-600" />
                <span>{m.nome}</span>
                {m.valorUnit > 0 && (
                  <span className="text-slate-400">({formatarMoeda(m.qtd * m.valorUnit)})</span>
                )}
              </button>
            ))}
            {modelosOutros.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const mod = modelos.find((m) => m.id === e.target.value);
                  if (mod) aplicarModelo(mod);
                }}
                className="h-7 rounded-lg border border-line bg-white px-2.5 text-xs text-slate-600"
              >
                <option value="">+ Outra empresa...</option>
                {modelosOutros.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nome}{m.valorUnit > 0 ? ` (${formatarMoeda(m.qtd * m.valorUnit)})` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line-soft bg-slate-50/70 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-4 py-3 w-32">Data</th>
                <th className="px-4 py-3 w-40">Job</th>
                <th className="px-4 py-3 min-w-[260px]">Descrição da Despesa</th>
                <th className="px-4 py-3 w-44">Tipo (SPAR)</th>
                <th className="px-4 py-3 w-20 text-right">Qtd</th>
                <th className="px-4 py-3 w-28 text-right">Valor Unit.</th>
                <th className="px-4 py-3 w-28 text-right">Subtotal</th>
                <th className="px-4 py-3 w-12"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {itens.map((item) => {
                const sub = (Number(item.qtd) || 0) * (Number(item.valorUnit) || 0);
                return (
                  <tr key={item.uid} className="align-top">
                    <td className="px-4 py-3">
                      <input
                        type="text"
                        maxLength={10}
                        value={item.data}
                        onChange={(e) => atualizarItem(item.uid, { data: mascaraDataBr(e.target.value) })}
                        className="h-8 w-28 rounded-md border border-line bg-white px-2 text-xs text-ink tabular-nums"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="text"
                        value={item.job}
                        onChange={(e) => atualizarItem(item.uid, { job: e.target.value })}
                        className="h-8 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <textarea
                        rows={2}
                        value={item.descricao}
                        onChange={(e) => atualizarItem(item.uid, { descricao: e.target.value })}
                        placeholder="Descreva a despesa ou clique em uma despesa rápida acima..."
                        className="w-full rounded-md border border-line bg-white p-2 text-xs text-ink"
                      />
                      <div className="mt-1.5 flex items-center gap-2">
                        <span className="shrink-0 text-[11px] text-slate-500">Promotor:</span>
                        <select
                          value={item.promotorId || ''}
                          onChange={(e) => {
                            const pid = e.target.value;
                            const func = funcionarios.find((f) => f.id === pid);
                            const novaDesc = aplicarPromotorNaDescricao(
                              item.descricao,
                              func?.nome || '',
                              item.templateDescricao,
                              {
                                competencia,
                                data: item.data || dataEmissao,
                                cliente,
                                cidade,
                              },
                            );
                            atualizarItem(item.uid, {
                              promotorId: pid,
                              descricao: novaDesc,
                              templateDescricao: item.templateDescricao || '',
                            });
                          }}
                          className="h-7 w-full rounded border border-line bg-slate-50 px-2 text-[11px] text-ink"
                        >
                          <option value="">-- Não vincular promotor (opcional) --</option>
                          {funcionarios.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.nome}{f.cpf ? ` (${f.cpf})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={item.tipoDespesa}
                        onChange={(e) => atualizarItem(item.uid, { tipoDespesa: e.target.value })}
                        className="h-8 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
                      >
                        {TIPOS_DESPESA_SPAR.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min="1"
                        value={item.qtd}
                        onChange={(e) => atualizarItem(item.uid, { qtd: Number(e.target.value) || 1 })}
                        className="h-8 w-16 rounded-md border border-line bg-white px-2 text-right text-xs text-ink tabular-nums"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={item.valorUnit}
                        onChange={(e) => atualizarItem(item.uid, { valorUnit: Number(e.target.value) || 0 })}
                        className="h-8 w-24 rounded-md border border-line bg-white px-2 text-right text-xs text-ink tabular-nums"
                      />
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-ink tabular-nums">
                      {formatarMoeda(sub)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => removerItem(item.uid)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="Remover linha"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* PASSO 3: Escolher Modelo de Recibo e Emitir */}
      <Panel title="3. Escolha o Modelo de Recibo e Emita" icon={Files}>
        <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col justify-between rounded-xl border border-line bg-white p-4">
            <div>
              <span className="inline-block rounded bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                Modelo 1
              </span>
              <h3 className="mt-2 text-sm font-semibold text-ink">Recibo de Reembolso (Tarhget)</h3>
              <p className="mt-1 text-xs text-slate-500">
                Recibo oficial Tarhget com Nº {numeroRecibo}, dados bancários Nubank, tomador e carimbo.
              </p>
            </div>
            <Button className="mt-4 w-full" variant="secondary" disabled={gerando} onClick={() => emitir('recibo')}>
              <Receipt className="h-4 w-4" />
              Baixar Recibo
            </Button>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-line bg-white p-4">
            <div>
              <span className="inline-block rounded bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                Modelo 2
              </span>
              <h3 className="mt-2 text-sm font-semibold text-ink">Formulário SPAR Brasil (Planilha)</h3>
              <p className="mt-1 text-xs text-slate-500">
                Formulário de Reembolso SPAR com grade, resumo por categoria e carimbo.
              </p>
            </div>
            <Button className="mt-4 w-full" variant="secondary" disabled={gerando} onClick={() => emitir('spar')}>
              <FileText className="h-4 w-4" />
              Baixar SPAR
            </Button>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-line bg-white p-4">
            <div>
              <span className="inline-block rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                Modelo 3
              </span>
              <h3 className="mt-2 text-sm font-semibold text-ink">Nota de Débito (POP / Geral)</h3>
              <p className="mt-1 text-xs text-slate-500">
                Layout Nota de Débito Nº {numeroRecibo} com tabela de datas/envios, Nubank e carimbo.
              </p>
            </div>
            <Button className="mt-4 w-full" variant="secondary" disabled={gerando} onClick={() => emitir('nd')}>
              <FileText className="h-4 w-4" />
              Baixar Nota de Débito
            </Button>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-brand-200 bg-brand-50/40 p-4">
            <div>
              <span className="inline-block rounded bg-brand-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                Padrão de {cliente || 'Cliente'}
              </span>
              <h3 className="mt-2 text-sm font-semibold text-ink">
                {documentoPadrao === 'nd'
                  ? 'Recibo + Nota de Débito'
                  : documentoPadrao === 'spar'
                    ? 'Recibo + Formulário SPAR'
                    : 'Somente Recibo Tarhget'}
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Emissão automática vinculada ao cliente <strong>{cliente || 'atual'}</strong> ({formatarMoeda(totalGeral)}).
              </p>
            </div>
            <Button className="mt-4 w-full" disabled={gerando} onClick={() => emitir('combo')}>
              <Download className="h-4 w-4" />
              {documentoPadrao === 'recibo' ? 'Baixar Recibo (PDF)' : 'Baixar os 2 PDFs'}
            </Button>
          </div>
        </div>
      </Panel>

      {/* Histórico de Recibos / NDs Emitidos + Arquivos Anexados */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-6">
          <button
            type="button"
            onClick={() => setMostrarHistorico((v) => !v)}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 hover:text-ink"
          >
            <History className="h-4 w-4" />
            {mostrarHistorico
              ? `Ocultar histórico de emissões (${historico.length})`
              : `Histórico de recibos / NDs emitidos (${historico.length})`}
          </button>

          <button
            type="button"
            onClick={() => setMostrarAnexos((v) => !v)}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-ink"
          >
            {mostrarAnexos ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            {mostrarAnexos ? 'Ocultar arquivos modelo anexados (PDF / Excel)' : 'Abrir arquivos modelo anexados (PDF / Excel)'}
          </button>
        </div>

        {mostrarHistorico && (
          <Panel title="Histórico de Recibos / NDs Emitidos" icon={History} meta={`Últimos ${historico.length}`}>
            {historico.length === 0 ? (
              <p className="p-5 text-xs text-slate-500">Nenhuma emissão registrada no banco ainda.</p>
            ) : (
              <div className="divide-y divide-line-soft">
                {historico.map((h) => (
                  <div key={h.id} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-xs">
                      <span className="font-semibold text-ink">Nº {h.numero_formatado}</span>
                      <span className="mx-2 text-slate-300">•</span>
                      <span className="font-medium text-ink">{h.cliente || h.tomador_razao}</span>
                      <span className="mx-2 text-slate-300">•</span>
                      <span className="text-slate-500">{h.competencia}</span>
                      <span className="mx-2 text-slate-300">•</span>
                      <span className="font-semibold text-brand-700">{formatarMoeda(h.total)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          const d = h.dados || {};
                          if (d.cliente) setCliente(d.cliente);
                          if (d.competencia) setCompetencia(d.competencia);
                          if (d.tomadorRazaoSocial) setTomadorRazaoSocial(d.tomadorRazaoSocial);
                          if (d.tomadorCnpj) setTomadorCnpj(d.tomadorCnpj);
                          if (Array.isArray(h.itens) && h.itens.length > 0) {
                            setItens(h.itens.map((it, idx) => ({ ...criarItemVazio(), ...it, uid: `hist-${idx}-${Date.now()}` })));
                          }
                          toast.success(`Dados da emissão Nº ${h.numero_formatado} carregados na tela.`);
                        }}
                      >
                        Carregar
                      </Button>
                      <Button
                        size="sm"
                        onClick={async () => {
                          const d = { ...(h.dados || {}), itens: h.itens || [], numeroRecibo: h.numero_formatado };
                          const slug = normalizarTexto(h.cliente || 'cliente').replace(/\s+/g, '-') || 'reembolso';
                          const b1 = await gerarPdfReciboTarhget(d);
                          baixarPdf(b1, `recibo-tarhget-${h.numero_formatado}-${slug}.pdf`);
                          if (h.documento_tipo === 'nd') {
                            const b2 = await gerarPdfNotaDebito(d);
                            baixarPdf(b2, `nota-debito-${h.numero_formatado}-${slug}.pdf`);
                          } else if (h.documento_tipo === 'spar') {
                            const b2 = await gerarPdfFormularioSpar(d);
                            baixarPdf(b2, `formulario-spar-${slug}.pdf`);
                          }
                          toast.success(`PDF(s) da emissão Nº ${h.numero_formatado} reemitidos!`);
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Reemitir PDF
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        )}

        {mostrarAnexos && (
          <ModelosAnexadosPanel
            contextoAtual={{
              dataEmissao,
              competencia,
              cliente,
              cidade,
              totalGeral,
              descricaoResumo: itens.map((i) => i.descricao).filter(Boolean).join(' | '),
              numeroRecibo,
              tomadorRazaoSocial,
              tomadorCnpj,
              tomadorContato,
            }}
          />
        )}
      </div>

      {/* Modal de Busca Direta na Manda Bem */}
      {modalMandaBem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Envios na Manda Bem — Competência {competencia}
                </h2>
                <p className="text-xs text-slate-500">
                  Marque os envios que deseja incluir no recibo/fatura de <strong>{cliente || 'cliente'}</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMandaBem(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line-soft bg-slate-50/70 px-5 py-3">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">CEP de origem (para cotar R$)</label>
                  <input
                    type="text"
                    maxLength={8}
                    placeholder="00000000"
                    value={cepOrigemMb}
                    onChange={(e) => setCepOrigemMb(soDigitos(e.target.value).slice(0, 8))}
                    className="h-8 w-32 rounded-md border border-line bg-white px-2.5 text-xs text-ink tabular-nums"
                  />
                </div>
                <Button size="sm" variant="secondary" disabled={buscandoMandaBem} onClick={buscarEnviosMandaBemNaTela}>
                  {buscandoMandaBem ? 'Consultando Manda Bem...' : 'Atualizar / Recotar valores'}
                </Button>
              </div>
              {enviosMandaBem.some((x) => x._bateCliente) && (
                <button
                  type="button"
                  onClick={() => setSomenteEmpresaMb((v) => !v)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${
                    somenteEmpresaMb
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-line bg-white text-slate-600'
                  }`}
                >
                  {somenteEmpresaMb
                    ? `Mostrando somente ${cliente} (ver todos: ${enviosMandaBem.length})`
                    : `Filtrar somente ${cliente}`}
                </button>
              )}
            </div>

            <div className="p-5">
              {buscandoMandaBem ? (
                <p className="py-8 text-center text-sm text-slate-500">Consultando envios na Manda Bem...</p>
              ) : enviosMandaBem.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Nenhum envio encontrado na Manda Bem para {competencia}.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-line-soft bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-3 py-2 w-10">Usar</th>
                        <th className="px-3 py-2">Data / Rastreio</th>
                        <th className="px-3 py-2">Destinatário / Promotor</th>
                        <th className="px-3 py-2">Empresa</th>
                        <th className="px-3 py-2 text-right w-28">Valor (R$)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-soft">
                      {(somenteEmpresaMb
                        ? enviosMandaBem.filter((x) => x._bateCliente)
                        : enviosMandaBem
                      ).map((item) => {
                        const e = item.envio || {};
                        const emp = empresas.find((x) => x.id === item.empresaId);
                        return (
                          <tr key={item.uid}>
                            <td className="px-3 py-2">
                              <input
                                type="checkbox"
                                checked={item.incluir}
                                onChange={(ev) =>
                                  setEnviosMandaBem((prev) =>
                                    prev.map((x) => (x.uid === item.uid ? { ...x, incluir: ev.target.checked } : x)),
                                  )
                                }
                              />
                            </td>
                            <td className="px-3 py-2">
                              <div className="font-semibold text-ink">{e.rastreio || e.id}</div>
                              <div className="text-slate-500">
                                {formatarDataBr(e.data)} • {e.servico}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <div className="font-medium text-ink">{e.destinatario}</div>
                              <select
                                value={item.promotorId}
                                onChange={(ev) => {
                                  const pid = ev.target.value;
                                  const f = funcionarios.find((x) => x.id === pid);
                                  setEnviosMandaBem((prev) =>
                                    prev.map((x) =>
                                      x.uid === item.uid
                                        ? { ...x, promotorId: pid, empresaId: f?.empresa_id || x.empresaId }
                                        : x,
                                    ),
                                  );
                                }}
                                className="mt-1 h-7 w-full rounded border border-line bg-white px-1.5 text-[11px]"
                              >
                                <option value="">-- Sem promotor vinculado --</option>
                                {funcionarios.map((f) => (
                                  <option key={f.id} value={f.id}>{f.nome}</option>
                                ))}
                              </select>
                            </td>
                            <td className="px-3 py-2 text-slate-600">{emp?.nome || '-'}</td>
                            <td className="px-3 py-2 text-right">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={item.valorCobrado}
                                onChange={(ev) =>
                                  setEnviosMandaBem((prev) =>
                                    prev.map((x) =>
                                      x.uid === item.uid
                                        ? { ...x, valorCobrado: Number(ev.target.value) || 0 }
                                        : x,
                                    ),
                                  )
                                }
                                className="h-7 w-24 rounded border border-line bg-white px-2 text-right font-medium tabular-nums"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-line-soft px-5 py-4">
              <Button variant="secondary" onClick={() => setModalMandaBem(false)}>
                Cancelar
              </Button>
              <Button disabled={enviosMandaBem.length === 0} onClick={incluirEnviosMandaBemNasDespesas}>
                <Plus className="h-4 w-4" />
                Incluir selecionados nas despesas
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Gerenciar Modelos de Despesa */}
      {modalModelos && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
              <h2 className="text-base font-semibold text-ink">Gerenciar Despesas Padrão</h2>
              <button
                type="button"
                onClick={() => setModalModelos(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Modelos salvos</p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditModelo(modeloEmBranco());
                      setTimeout(() => nomeModeloRef.current?.focus(), 0);
                    }}
                    className="text-xs font-medium text-brand-700 hover:underline"
                  >
                    + Novo modelo
                  </button>
                </div>
                <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                  {modelos.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-lg border p-3 text-xs ${
                        editModelo.id === m.id ? 'border-brand-400 bg-brand-50/40' : 'border-line bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-ink">{m.nome}</p>
                          <p className="text-slate-500">
                            {[m.cliente || 'Cliente livre', m.job, formatarMoeda((m.qtd || 1) * (m.valorUnit || 0))].join(' • ')}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditModelo({ ...m })}
                            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-ink"
                            title="Editar"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => excluirModelo(m.id)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Excluir"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3 rounded-lg border border-line bg-slate-50/60 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {editModelo.id ? 'Editar modelo' : 'Novo modelo'}
                </p>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Nome do botão</label>
                  <input
                    ref={nomeModeloRef}
                    type="text"
                    value={editModelo.nome}
                    onChange={(e) => setEditModelo((p) => ({ ...p, nome: e.target.value }))}
                    placeholder="Ex: Wella — Armazenamento MPDV"
                    className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Cliente / Marca</label>
                    <input
                      type="text"
                      value={editModelo.cliente}
                      onChange={(e) => setEditModelo((p) => ({ ...p, cliente: e.target.value }))}
                      placeholder="Ex: WELLA"
                      className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Job</label>
                    <input
                      type="text"
                      value={editModelo.job}
                      onChange={(e) => setEditModelo((p) => ({ ...p, job: e.target.value }))}
                      className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Cliente/Cabeçalho vinculado</label>
                  <select
                    value={editModelo.tomadorId}
                    onChange={(e) => setEditModelo((p) => ({ ...p, tomadorId: e.target.value }))}
                    className="h-8 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
                  >
                    <option value="">-- Manter cabeçalho atual --</option>
                    {tomadores.map((t) => (
                      <option key={t.id} value={t.id}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Descrição (com variáveis automáticas)</label>
                  <div className="mb-1.5 flex flex-wrap gap-1">
                    {VARIAVEIS_DICA.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setEditModelo((p) => ({ ...p, descricao: `${p.descricao}${p.descricao ? ' ' : ''}${v}` }))}
                        className="rounded border border-brand-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-brand-700 hover:bg-brand-50"
                      >
                        +{v}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={3}
                    value={editModelo.descricao}
                    onChange={(e) => setEditModelo((p) => ({ ...p, descricao: e.target.value }))}
                    placeholder="Ex: ARMAZENAMENTO MPDV {COMPETENCIA}"
                    className="w-full rounded-md border border-line bg-white p-2 text-xs text-ink"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Tipo (SPAR)</label>
                    <select
                      value={editModelo.tipoDespesa}
                      onChange={(e) => setEditModelo((p) => ({ ...p, tipoDespesa: e.target.value }))}
                      className="h-8 w-full rounded-md border border-line bg-white px-1.5 text-xs text-ink"
                    >
                      {TIPOS_DESPESA_SPAR.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Qtd</label>
                    <input
                      type="number"
                      min="1"
                      value={editModelo.qtd}
                      onChange={(e) => setEditModelo((p) => ({ ...p, qtd: Number(e.target.value) || 1 }))}
                      className="h-8 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Valor Unit.</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={editModelo.valorUnit}
                      onChange={(e) => setEditModelo((p) => ({ ...p, valorUnit: Number(e.target.value) || 0 }))}
                      className="h-8 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button size="sm" onClick={salvarModeloModal}>
                    <Save className="h-3.5 w-3.5" />
                    Salvar modelo
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
