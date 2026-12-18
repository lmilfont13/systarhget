import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  FileText, Plus, Trash2, Download, Building2, Receipt, Files, Sparkles,
  Settings2, Edit2, X, Save, BookmarkPlus, Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { listarEmpresas } from '../lib/dados';
import { formatarMoeda, mascaraDataBr, normalizarTexto } from '../lib/mandabem';
import {
  carregarModelosDespesa,
  carregarTomadoresSalvos,
  competenciaPorOffset,
  excluirModeloBanco,
  listarModelosBanco,
  listarTomadoresBanco,
  resolverVariaveisModelo,
  salvarModeloBanco,
  salvarModelosDespesa,
  salvarTomadorBanco,
  salvarTomadorPersonalizado,
} from '../lib/modelosDespesa';
import { PageHeader, Panel, Button } from '../components/ui';
import ModelosAnexadosPanel from '../components/ModelosAnexadosPanel';
import {
  gerarPdfFormularioSpar,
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

const VARIAVEIS_DICA = ['{COMPETENCIA}', '{MES}', '{ANO}', '{DATA}', '{CLIENTE}'];

export default function Reembolsos() {
  const location = useLocation();
  const stInicial = location.state?.origemEnvios ? location.state : null;
  const [empresas, setEmpresas] = useState([]);
  const [tomadores, setTomadores] = useState(carregarTomadoresSalvos);
  const [modelos, setModelos] = useState(carregarModelosDespesa);

  const [numeroRecibo, setNumeroRecibo] = useState(proximoNumeroRecibo);
  const [dataEmissao, setDataEmissao] = useState(hojeBr);
  const [vencimento, setVencimento] = useState('');
  const [cliente, setCliente] = useState(() => stInicial?.cliente || 'WELLA');
  const [cidade, setCidade] = useState('FORTALEZA');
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

  const [sparEmpresa, setSparEmpresa] = useState('temporarios');
  const [gestor, setGestor] = useState('');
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

  // Modal de gerenciamento de modelos
  const [modalModelos, setModalModelos] = useState(false);
  const [editModelo, setEditModelo] = useState(modeloEmBranco);
  const nomeModeloRef = useRef(null);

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

    listarModelosBanco()
      .then((lista) => {
        if (lista.length > 0) setModelos(lista);
      })
      .catch(() => {});

    listarTomadoresBanco()
      .then((lista) => {
        if (lista.length > 0) setTomadores(lista);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (stInicial) {
      toast.success('Dados dos envios carregados para emissão do recibo e formulário SPAR.');
    }
  }, [stInicial]);

  const totalGeral = useMemo(
    () => itens.reduce((acc, i) => acc + (Number(i.qtd) || 0) * (Number(i.valorUnit) || 0), 0),
    [itens],
  );

  function selecionarTomadorPorId(id) {
    const padrao = tomadores.find((t) => t.id === id);
    if (padrao) {
      setTomadorRazaoSocial(padrao.razaoSocial || '');
      setTomadorCnpj(padrao.cnpj || '');
      setTomadorEndereco(padrao.endereco || '');
      setTomadorContato(padrao.contato || '');
      setTomadorTelefone(padrao.telefone || '');
      setTomadorEmail(padrao.email || '');
      if (padrao.sparEmpresa) setSparEmpresa(padrao.sparEmpresa);
      return true;
    }
    const emp = empresas.find((e) => e.id === id);
    if (emp) {
      setTomadorRazaoSocial(emp.nome || '');
      setTomadorCnpj(emp.cnpj || '');
      setTomadorEndereco(emp.endereco || '');
      setCliente(emp.nome || '');
      return true;
    }
    return false;
  }

  async function salvarTomadorAtual() {
    if (!tomadorRazaoSocial.trim()) {
      toast.error('Preencha a Razão Social para salvar nos tomadores rápidos.');
      return;
    }
    const label = [tomadorRazaoSocial.trim(), tomadorContato.trim()].filter(Boolean).join(' — ');
    const novo = {
      id: `custom-${Date.now()}`,
      label,
      razaoSocial: tomadorRazaoSocial.trim(),
      cnpj: tomadorCnpj.trim(),
      endereco: tomadorEndereco.trim(),
      contato: tomadorContato.trim(),
      telefone: tomadorTelefone.trim(),
      email: tomadorEmail.trim(),
      sparEmpresa,
    };
    try {
      const salvo = await salvarTomadorBanco(novo);
      setTomadores((prev) => [...prev.filter((t) => t.id !== salvo.id), salvo]);
      toast.success('Tomador salvo no banco para todos os computadores!');
    } catch (err) {
      console.error('Erro ao salvar tomador no banco:', err);
      const atualizados = salvarTomadorPersonalizado(novo);
      setTomadores(atualizados);
      toast.success('Tomador salvo localmente.');
    }
  }

  function alterarCompetencia(novaComp) {
    setCompetencia(novaComp);
    // Atualiza automaticamente a descrição de itens que vieram de modelos com variáveis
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

  function aplicarModelo(modelo) {
    const cli = modelo.cliente || cliente;
    const cid = modelo.cidade || cidade;
    if (modelo.cliente) setCliente(modelo.cliente);
    if (modelo.cidade) setCidade(modelo.cidade);
    if (modelo.tomadorId) selecionarTomadorPorId(modelo.tomadorId);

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
    toast.success(`Modelo "${modelo.nome}" aplicado!`);
  }

  function atualizarItem(uid, patch) {
    setItens((prev) =>
      prev.map((i) => {
        if (i.uid !== uid) return i;
        // Se o usuário editou a descrição manualmente, desvincula do template automático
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

      if (qual === 'recibo' || qual === 'ambos') {
        const bytesRecibo = await gerarPdfReciboTarhget(dados);
        baixarPdf(bytesRecibo, `recibo-tarhget-${numeroRecibo}-${slug}.pdf`);
        registrarNumeroRecibo(numeroRecibo);
        setNumeroRecibo(proximoNumeroRecibo());
      }
      if (qual === 'spar' || qual === 'ambos') {
        const bytesSpar = await gerarPdfFormularioSpar(dados);
        baixarPdf(bytesSpar, `formulario-spar-${slug}.pdf`);
      }

      toast.success(
        qual === 'ambos'
          ? 'Recibo Tarhget e Formulário SPAR gerados!'
          : qual === 'recibo'
            ? 'Recibo Tarhget gerado!'
            : 'Formulário SPAR gerado!',
      );
    } catch (err) {
      console.error('Erro ao gerar PDF de reembolso:', err);
      toast.error('Não consegui gerar o PDF. Verifique os dados preenchidos.');
    } finally {
      setGerando(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reembolsos e Recibos"
        description="Use os modelos rápidos para preencher cliente, tomador e competência em 1 clique e gere os dois PDFs."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" disabled={gerando} onClick={() => emitir('recibo')}>
              <Receipt className="h-4 w-4" />
              Baixar Recibo Tarhget
            </Button>
            <Button variant="secondary" disabled={gerando} onClick={() => emitir('spar')}>
              <FileText className="h-4 w-4" />
              Baixar Formulário SPAR
            </Button>
            <Button disabled={gerando} onClick={() => emitir('ambos')}>
              <Files className="h-4 w-4" />
              Baixar os 2 PDFs
            </Button>
          </div>
        }
      />

      {/* Emissão Rápida (1 clique) */}
      <Panel
        title="Emissão Rápida (1 clique)"
        icon={Zap}
        actions={
          <Button size="sm" variant="secondary" onClick={() => setModalModelos(true)}>
            <Settings2 className="h-3.5 w-3.5" />
            Gerenciar modelos ({modelos.length})
          </Button>
        }
      >
        <div className="space-y-3 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Competência rápida:</span>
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
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Modelos salvos:</span>
            {modelos.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => aplicarModelo(m)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-medium text-ink shadow-xs hover:border-brand-300 hover:bg-brand-50/40"
              >
                <Sparkles className="h-3.5 w-3.5 text-brand-600" />
                <span>{m.nome}</span>
                {m.valorUnit > 0 && (
                  <span className="text-slate-400">({formatarMoeda(m.qtd * m.valorUnit)})</span>
                )}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setEditModelo(modeloEmBranco());
                setModalModelos(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-500 hover:border-brand-400 hover:text-brand-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Novo modelo
            </button>
          </div>
        </div>
      </Panel>

      {/* Dados do Job e Tomador */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel title="Identificação do Recibo e Job" icon={Receipt}>
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Nº do Recibo</label>
              <input
                type="text"
                value={numeroRecibo}
                onChange={(e) => setNumeroRecibo(e.target.value)}
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm font-medium text-ink tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Data da Emissão (DD/MM/AAAA)</label>
              <input
                type="text"
                maxLength={10}
                value={dataEmissao}
                onChange={(e) => setDataEmissao(mascaraDataBr(e.target.value))}
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Cliente / Job (ex: WELLA, TIROLEZ)</label>
              <input
                type="text"
                value={cliente}
                onChange={(e) => setCliente(e.target.value)}
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Cidade</label>
              <input
                type="text"
                value={cidade}
                onChange={(e) => setCidade(e.target.value)}
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Competência (ex: DEZEMBRO-26)</label>
              <input
                type="text"
                value={competencia}
                onChange={(e) => alterarCompetencia(e.target.value)}
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Vencimento (opcional)</label>
              <input
                type="text"
                maxLength={10}
                placeholder="DD/MM/AAAA"
                value={vencimento}
                onChange={(e) => setVencimento(mascaraDataBr(e.target.value))}
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink tabular-nums"
              />
            </div>
          </div>
        </Panel>

        <Panel
          title="Tomador / Empresa Destinatária"
          icon={Building2}
          actions={
            <Button size="sm" variant="ghost" onClick={salvarTomadorAtual} title="Salvar dados atuais na lista rápida">
              <BookmarkPlus className="h-3.5 w-3.5" />
              Salvar tomador
            </Button>
          }
        >
          <div className="space-y-3 p-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Preencher rápido de um cadastro</label>
              <select
                defaultValue=""
                onChange={(e) => selecionarTomadorPorId(e.target.value)}
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
              >
                <option value="">-- Escolher tomador ou empresa --</option>
                <optgroup label="Tomadores rápidos">
                  {tomadores.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </optgroup>
                {empresas.length > 0 && (
                  <optgroup label="Empresas do sistema">
                    {empresas.map((emp) => (
                      <option key={emp.id} value={emp.id}>{emp.nome}</option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Razão Social</label>
                <input
                  type="text"
                  value={tomadorRazaoSocial}
                  onChange={(e) => setTomadorRazaoSocial(e.target.value)}
                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">CNPJ</label>
                <input
                  type="text"
                  value={tomadorCnpj}
                  onChange={(e) => setTomadorCnpj(e.target.value)}
                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Endereço / Bairro / Estado</label>
              <input
                type="text"
                value={tomadorEndereco}
                onChange={(e) => setTomadorEndereco(e.target.value)}
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Contato / Responsável</label>
                <input
                  type="text"
                  value={tomadorContato}
                  onChange={(e) => setTomadorContato(e.target.value)}
                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Telefone</label>
                <input
                  type="text"
                  value={tomadorTelefone}
                  onChange={(e) => setTomadorTelefone(e.target.value)}
                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">E-mail</label>
                <input
                  type="text"
                  value={tomadorEmail}
                  onChange={(e) => setTomadorEmail(e.target.value)}
                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
                />
              </div>
            </div>
          </div>
        </Panel>
      </div>

      {/* Opções do Formulário SPAR */}
      <Panel title="Opções do Formulário SPAR Brasil" icon={FileText}>
        <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-3">
          <div>
            <p className="mb-2 text-xs font-medium text-slate-600">Empresa SPAR</p>
            <div className="flex flex-col gap-1.5 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="sparEmpresa"
                  checked={sparEmpresa === 'ltda'}
                  onChange={() => setSparEmpresa('ltda')}
                />
                Spar Brasil Serviços Ltda
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="sparEmpresa"
                  checked={sparEmpresa === 'temporarios'}
                  onChange={() => setSparEmpresa('temporarios')}
                />
                Spar Brasil Serviços Temporários
              </label>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-slate-600">Tipo de Custo</p>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {[
                ['administrativo', 'Administrativo'],
                ['faturadoOrcamento', 'Faturado em orçamento'],
                ['clienteFaturavel', 'Cliente Faturável'],
                ['clienteNaoFaturavel', 'Cliente Não-Faturável'],
              ].map(([chave, rotulo]) => (
                <label key={chave} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={Boolean(tiposCusto[chave])}
                    onChange={(e) => setTiposCusto((p) => ({ ...p, [chave]: e.target.checked }))}
                  />
                  {rotulo}
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Gestor (SPAR)</label>
              <input
                type="text"
                value={gestor}
                onChange={(e) => setGestor(e.target.value)}
                placeholder="Opcional"
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Adiantamento (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={importanciaAdiantada}
                onChange={(e) => setImportanciaAdiantada(Number(e.target.value) || 0)}
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink tabular-nums"
              />
            </div>
          </div>
        </div>
      </Panel>

      {/* Itens / Despesas */}
      <Panel
        title="Despesas para Reembolso"
        icon={Sparkles}
        meta={`Total: ${formatarMoeda(totalGeral)}`}
        actions={
          <Button size="sm" onClick={() => setItens((p) => [...p, criarItemVazio()])}>
            <Plus className="h-3.5 w-3.5" />
            Adicionar linha
          </Button>
        }
      >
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
                        placeholder="Descreva a despesa ou clique em um modelo acima..."
                        className="w-full rounded-md border border-line bg-white p-2 text-xs text-ink"
                      />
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

        <div className="flex items-center justify-between border-t border-line-soft bg-slate-50/60 px-5 py-3">
          <span className="text-xs text-slate-500">
            Dados fixos da Tarhget (CNPJ, endereço, Nubank e carimbo) já são incluídos automaticamente nos PDFs.
          </span>
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-ink">
              Total: <span className="text-brand-700">{formatarMoeda(totalGeral)}</span>
            </span>
            <Button size="sm" disabled={gerando} onClick={() => emitir('ambos')}>
              <Download className="h-3.5 w-3.5" />
              Emitir os 2 PDFs
            </Button>
          </div>
        </div>
      </Panel>

      {/* Modelos Anexados (PDF / Excel) */}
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

      {/* Modal de Gerenciar Modelos de Despesa */}
      {modalModelos && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
              <h2 className="text-base font-semibold text-ink">Gerenciar Modelos de Despesas</h2>
              <button
                type="button"
                onClick={() => setModalModelos(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-2">
              {/* Lista de modelos */}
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

              {/* Formulário do modelo */}
              <div className="space-y-3 rounded-lg border border-line bg-slate-50/60 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {editModelo.id ? 'Editar modelo' : 'Novo modelo'}
                </p>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Nome do botão (ex: Colgate — Armazenamento)</label>
                  <input
                    ref={nomeModeloRef}
                    type="text"
                    value={editModelo.nome}
                    onChange={(e) => setEditModelo((p) => ({ ...p, nome: e.target.value }))}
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
                  <label className="mb-1 block text-xs font-medium text-slate-600">Tomador padrão (opcional)</label>
                  <select
                    value={editModelo.tomadorId}
                    onChange={(e) => setEditModelo((p) => ({ ...p, tomadorId: e.target.value }))}
                    className="h-8 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
                  >
                    <option value="">-- Manter tomador atual --</option>
                    {tomadores.map((t) => (
                      <option key={t.id} value={t.id}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-600">Descrição (aceita variáveis automáticas)</label>
                  </div>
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
