import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Mail, Plus, Trash2, CheckCircle2, AlertTriangle, Copy, ClipboardPaste,
  Search, Sparkles, X, Save, Calendar, ChevronRight, ExternalLink, Send,
  Scale, ShieldCheck, Loader2, Laptop, FileDown, FileSpreadsheet, Users, Package,
  History, MessageCircle, RefreshCw, UserPlus, UserX, FileText, Truck, MoreHorizontal, SlidersHorizontal,
  Stethoscope, BarChart3, ImageDown, Bell, BellOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import { listarEmpresas, listarFuncionarios } from '../lib/dados';
import {
  calcularPeriodoAtalho,
  dataBrParaIso,
  formatarDataBr,
  mascaraDataBr,
  normalizarTexto,
  soDigitos,
} from '../lib/mandabem';
import {
  alternarMonitoramentoEmailBanco,
  avaliarSemaforoHomologacao,
  avaliarStatusCobranca,
  cadastrarFuncionarioDeContratacao,
  calcularPrazoClt10Dias,
  carregarConfigHomologacao,
  CATEGORIAS_ASSUNTO,
  categoriaProcesso,
  CC_PADRAO_HOMOLOGACAO,
  CONFIG_HOMOLOGACAO_PADRAO,
  confrontarDocumentosLegais,
  criarSolicitacaoLogisticaReversa,
  cruzarComCadastro,
  desligarMonitoramentoDaContratacao,
  devolverAtivosAoEstoque,
  DOCUMENTOS_ADMISSAO_CHECKLIST,
  DOCUMENTOS_HOMOLOGACAO_CHECKLIST,
  documentosObrigatorios,
  ehHomologacao,
  enriquecerComCadastro,
  enviarEmailHomologacaoDireto,
  excluirContratacaoBanco,
  excluirEmailMonitoradoBanco,
  excluirExameBanco,
  executarAutomacaoHomologacao,
  filaDoProcesso,
  filtrarProximasHomologacoes,
  gerarCobrancasPorSetor,
  gerarCsvHomologacoes,
  gerarEmailCobrancaDocs,
  gerarEmailCobrancaExame,
  gerarEmailEntregaTarhget,
  gerarMensagemCobrancaDocs,
  gerarMensagemWhatsAppExame,
  gerarTextoResumoDiretoria,
  listarCobrancasBanco,
  listarContratacoesBanco,
  listarEmailsMonitoradosBanco,
  listarExamesBanco,
  listarSyncLogsBanco,
  listarTomadoresReembolsoBanco,
  marcarFuncionarioDesligado,
  montarDadosInfograficoDiretoria,
  ordenarExamesPorUrgencia,
  ordenarPorUrgencia,
  parsearAtivosParaEstoque,
  PROIBICOES_LEGAIS_ADMISSAO,
  salvarContratacaoBanco,
  salvarExameBanco,
  STATUS_EXAME,
  sugerirDestinatariosEmail,
  TIPOS_ADMISSAO,
  TIPOS_EXAME,
  TIPOS_HOMOLOGACAO,
} from '../lib/homologacao';
import { baixarPdfHomologacoes } from '../pdf/homologacoesPdf';
import {
  baixarInfograficoPdf,
  baixarInfograficoPng,
  gerarInfograficoPdfBase64,
} from '../pdf/infograficoDiretoria';
import { PageHeader, Panel, Button } from '../components/ui';

const RANK_STATUS = {
  pendente: 1,
  apto: 2,
  remoto: 3,
  homologado: 4,
  cancelado: 5,
};

function formatarDataHoraCurta(isoStr) {
  if (!isoStr) return '';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '';
  const dia = String(dt.getDate()).padStart(2, '0');
  const mes = String(dt.getMonth() + 1).padStart(2, '0');
  const hora = String(dt.getHours()).padStart(2, '0');
  const min = String(dt.getMinutes()).padStart(2, '0');
  return `${dia}/${mes} ${hora}:${min}`;
}

function formatarCpfLista(cpf) {
  const bruto = String(cpf || '').trim();
  const dig = soDigitos(bruto);
  if (dig.length === 11) {
    return `${dig.slice(0, 3)}.${dig.slice(3, 6)}.${dig.slice(6, 9)}-${dig.slice(9)}`;
  }
  return bruto;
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
        const mascarado = mascaraDataBr(e.target.value);
        if (mascarado === '') {
          setRascunho(null);
          onChange('');
          return;
        }
        if (mascarado.length === 10) {
          const iso = dataBrParaIso(mascarado);
          if (iso) {
            setRascunho(null);
            onChange(iso);
            return;
          }
        }
        setRascunho(mascarado);
      }}
      onBlur={() => setRascunho(null)}
      className={`tabular-nums ${className}`}
    />
  );
}

function PainelDetalhesHomologacao({ item, onSalvar, extraAtivosAcoes = null }) {
  const [matricula, setMatricula] = useState(item.matricula || '');
  const [cidade, setCidade] = useState(item.cidade || '');
  const [localHom, setLocalHom] = useState(item.local_homologacao || '');
  const [dataDesl, setDataDesl] = useState(item.data_desligamento || '');
  const [dataHom, setDataHom] = useState(item.data_homologacao || '');
  const [dataLimite, setDataLimite] = useState(item.data_limite_docs || '');
  const [ativos, setAtivos] = useState(item.ativos_info || '');
  const [ressalva, setRessalva] = useState(item.ressalva_pos_homologacao || '');
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    setSalvando(true);
    try {
      await onSalvar(item, {
        matricula: matricula.trim(),
        cidade: cidade.trim(),
        local_homologacao: localHom.trim(),
        data_homologacao: dataHom || null,
        data_desligamento: dataDesl || null,
        data_limite_docs: dataLimite || null,
        ativos_info: ativos.trim(),
        ressalva_pos_homologacao: ressalva.trim(),
      });
      toast.success('Detalhes atualizados!');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Data da homologação</label>
          <InputDataBr
            value={dataHom}
            onChange={(iso) => setDataHom(iso)}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Data de desligamento (CLT 10d)</label>
          <InputDataBr
            value={dataDesl}
            onChange={(iso) => setDataDesl(iso)}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Limite de documentos</label>
          <InputDataBr
            value={dataLimite}
            onChange={(iso) => setDataLimite(iso)}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Local</label>
          <input
            type="text"
            value={localHom}
            onChange={(e) => setLocalHom(e.target.value)}
            placeholder="TARHGET / TEAMS"
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Matrícula</label>
          <input
            type="text"
            value={matricula}
            onChange={(e) => setMatricula(e.target.value)}
            placeholder="Ex.: 008428"
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Cidade / UF</label>
          <input
            type="text"
            value={cidade}
            onChange={(e) => setCidade(e.target.value)}
            placeholder="Ex.: FORTALEZA-CE"
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
      </div>

      <div>
        <label className="mb-1 block text-[11px] font-medium text-slate-600">
          Ativos / devolução / logística reversa
        </label>
        <textarea
          rows={2}
          value={ativos}
          onChange={(e) => setAtivos(e.target.value)}
          placeholder="Ex.: 3 polos G, 1 bota 42, Galaxy A13 IMEI ..."
          className="w-full rounded-lg border border-line bg-white p-2.5 text-xs text-ink"
        />
        {extraAtivosAcoes && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {extraAtivosAcoes}
          </div>
        )}
      </div>

      <div>
        <label className="mb-1 block text-[11px] font-medium text-amber-800">
          Ressalva pós-homologação
        </label>
        <textarea
          rows={2}
          value={ressalva}
          onChange={(e) => setRessalva(e.target.value)}
          placeholder="Ex.: Falta depósito, KM pendente, nome cortado no SD..."
          className="w-full rounded-lg border border-amber-200 bg-amber-50/40 p-2.5 text-xs text-ink"
        />
      </div>

      <div className="flex justify-end pt-2">
        <Button size="sm" onClick={salvar} disabled={salvando}>
          <Save className="h-3.5 w-3.5" />
          {salvando ? 'Salvando...' : 'Salvar alterações'}
        </Button>
      </div>
    </div>
  );
}

function candidatoEmBranco() {
  return {
    candidato_nome: '',
    cpf: '',
    telefone: '',
    matricula: '',
    cidade: '',
    local_homologacao: '',
    empresa_nome: '',
    cargo: 'PROMOTOR',
    tipo_contratacao: 'Homologação (PD)',
    data_admissao: '',
    data_desligamento: '',
    data_limite_docs: '',
    data_homologacao: '',
    documentos_entregues: [],
    ativos_info: '',
    ressalva_pos_homologacao: '',
    observacoes: '',
    status: 'pendente',
  };
}

function exameEmBranco() {
  return {
    colaborador_nome: '',
    cpf: '',
    telefone: '',
    empresa_nome: '',
    tipo_exame: 'Demissional',
    status: 'solicitar',
    clinica_nome: '',
    clinica_endereco: '',
    data_agendamento: '',
    horario: '',
    data_realizacao: '',
    resultado: '',
    observacoes: '',
  };
}

const RANK_STATUS_EXAME = {
  solicitar: 1,
  encaminhado: 2,
  agendado: 3,
  faltou: 4,
  realizado: 5,
  dispensado: 6,
  cancelado: 7,
};

function PainelExameAso({ exame, onSalvar, onExcluir, onWhatsApp, onEmail }) {
  const [form, setForm] = useState({
    colaborador_nome: exame.colaborador_nome || '',
    cpf: exame.cpf || '',
    telefone: exame.telefone || '',
    empresa_nome: exame.empresa_nome || '',
    tipo_exame: exame.tipo_exame || 'Demissional',
    status: exame.status || 'solicitar',
    clinica_nome: exame.clinica_nome || '',
    clinica_endereco: exame.clinica_endereco || '',
    data_agendamento: exame.data_agendamento || '',
    horario: exame.horario || '',
    data_realizacao: exame.data_realizacao || '',
    resultado: exame.resultado || '',
    observacoes: exame.observacoes || '',
  });
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    if (!form.colaborador_nome.trim()) {
      toast.error('Informe o nome do colaborador.');
      return;
    }
    setSalvando(true);
    try {
      await onSalvar({ ...exame, ...form });
      toast.success('Exame ASO salvo!');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3.5 py-2.5">
        <span className="text-xs font-medium text-slate-600">Situação do ASO</span>
        <select
          value={form.status}
          onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
          className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink"
        >
          {STATUS_EXAME.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Colaborador</label>
          <input
            type="text"
            value={form.colaborador_nome}
            onChange={(e) => setForm((p) => ({ ...p, colaborador_nome: e.target.value }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Tipo de exame</label>
          <select
            value={form.tipo_exame}
            onChange={(e) => setForm((p) => ({ ...p, tipo_exame: e.target.value }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          >
            {TIPOS_EXAME.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Cliente / Empresa</label>
          <input
            type="text"
            value={form.empresa_nome}
            onChange={(e) => setForm((p) => ({ ...p, empresa_nome: e.target.value }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">CPF</label>
          <input
            type="text"
            value={form.cpf}
            onChange={(e) => setForm((p) => ({ ...p, cpf: e.target.value }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Telefone / WhatsApp</label>
          <input
            type="text"
            value={form.telefone}
            onChange={(e) => setForm((p) => ({ ...p, telefone: e.target.value }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Clínica</label>
          <input
            type="text"
            value={form.clinica_nome}
            onChange={(e) => setForm((p) => ({ ...p, clinica_nome: e.target.value }))}
            placeholder="Nome da clínica credenciada"
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Endereço da clínica</label>
          <input
            type="text"
            value={form.clinica_endereco}
            onChange={(e) => setForm((p) => ({ ...p, clinica_endereco: e.target.value }))}
            placeholder="Rua, número, bairro"
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Data agendada</label>
          <InputDataBr
            value={form.data_agendamento}
            onChange={(iso) => setForm((p) => ({ ...p, data_agendamento: iso }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Horário</label>
          <input
            type="text"
            value={form.horario}
            onChange={(e) => setForm((p) => ({ ...p, horario: e.target.value }))}
            placeholder="Ex.: 08:30"
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink tabular-nums"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Data de realização</label>
          <InputDataBr
            value={form.data_realizacao}
            onChange={(iso) => setForm((p) => ({ ...p, data_realizacao: iso }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Resultado</label>
          <select
            value={form.resultado}
            onChange={(e) => setForm((p) => ({ ...p, resultado: e.target.value }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          >
            <option value="">Não informado</option>
            <option value="Apto">Apto</option>
            <option value="Apto com restrições">Apto com restrições</option>
            <option value="Inapto">Inapto</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Observações</label>
          <textarea
            rows={2}
            value={form.observacoes}
            onChange={(e) => setForm((p) => ({ ...p, observacoes: e.target.value }))}
            className="w-full rounded-lg border border-line bg-white p-2.5 text-xs text-ink"
          />
        </div>
      </div>

      {exame.email_origem && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          Origem: {exame.email_origem}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3">
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => onWhatsApp({ ...exame, ...form })}>
            <Copy className="h-3.5 w-3.5" />
            WhatsApp
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onEmail({ ...exame, ...form })}>
            <Send className="h-3.5 w-3.5" />
            E-mail
          </Button>
          <button
            type="button"
            onClick={() => onExcluir(exame)}
            className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
            title="Excluir exame"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
        <Button size="sm" onClick={salvar} disabled={salvando}>
          <Save className="h-3.5 w-3.5" />
          {salvando ? 'Salvando...' : 'Salvar exame'}
        </Button>
      </div>
    </div>
  );
}

export default function Contratacoes() {
  const [lista, setLista] = useState([]);
  const [exames, setExames] = useState([]);
  const [emailsMonitorados, setEmailsMonitorados] = useState([]);
  const [funcionarios, setFuncionarios] = useState([]);
  const [empresas, setEmpresas] = useState([]);
  const [tomadores, setTomadores] = useState([]);
  const [configHomolog, setConfigHomolog] = useState(CONFIG_HOMOLOGACAO_PADRAO);
  const [cobrancas, setCobrancas] = useState([]);
  const [syncLogs, setSyncLogs] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [enviandoEmail, setEnviandoEmail] = useState(false);
  const [enviandoSetor, setEnviandoSetor] = useState(false);
  const [enviandoBoletim, setEnviandoBoletim] = useState(false);
  const [modalEstoque, setModalEstoque] = useState(null);
  const [salvandoEstoque, setSalvandoEstoque] = useState(false);
  const [acaoIntegracaoId, setAcaoIntegracaoId] = useState(null);

  const periodoInicial = useMemo(() => calcularPeriodoAtalho('15d'), []);
  const [startDateBr, setStartDateBr] = useState(periodoInicial.inicio);
  const [endDateBr, setEndDateBr] = useState(periodoInicial.fim);
  const [atalhoAtivo, setAtalhoAtivo] = useState('15d');
  const [caixaEmail, setCaixaEmail] = useState('vanessa.freitas@tarhgetfortaleza.com.br');
  const [filtroAssunto, setFiltroAssunto] = useState('');
  const [consultandoEmail, setConsultandoEmail] = useState(false);
  const [avisoOutlook, setAvisoOutlook] = useState(false);

  const [busca, setBusca] = useState('');
  const [abaLista, setAbaLista] = useState('todas');
  const [filaAtiva, setFilaAtiva] = useState('todos');
  const [categoriaEmailFiltro, setCategoriaEmailFiltro] = useState('todas');
  const [filtroCliente, setFiltroCliente] = useState('todos');
  const [filtroFluxo, setFiltroFluxo] = useState('todos');
  const [resultadoAssunto, setResultadoAssunto] = useState(null);
  const [mostrarOpcoesEmail, setMostrarOpcoesEmail] = useState(false);
  const [forcarReanalise, setForcarReanalise] = useState(false);
  const [painelSyncAberto, setPainelSyncAberto] = useState(false);
  const [menuMaisAberto, setMenuMaisAberto] = useState(false);
  const [statusMenuId, setStatusMenuId] = useState(null);
  const [statusExameMenuId, setStatusExameMenuId] = useState(null);
  const menuMaisRef = useRef(null);
  const assuntoInputRef = useRef(null);

  // Modal colar texto de e-mail
  const [modalTexto, setModalTexto] = useState(false);
  const [textoEmail, setTextoEmail] = useState('');
  const [analisandoTexto, setAnalisandoTexto] = useState(false);

  // Modal novo candidato manual
  const [modalNovo, setModalNovo] = useState(false);
  const [novoForm, setNovoForm] = useState(candidatoEmBranco);

  // Modal novo exame ASO manual
  const [modalNovoExame, setModalNovoExame] = useState(false);
  const [novoExameForm, setNovoExameForm] = useState(exameEmBranco);

  // Gaveta lateral de detalhes
  const [selecionadoId, setSelecionadoId] = useState(null);
  const [exameSelecionadoId, setExameSelecionadoId] = useState(null);
  const [abaDetalhe, setAbaDetalhe] = useState('checklist');

  // Modal e-mail modelado de cobrança
  const [modalEmail, setModalEmail] = useState(null);

  // Modal guia legal (CLT / eSocial / Lei 6.019)
  const [modalGuiaLegal, setModalGuiaLegal] = useState(false);

  // Modal cobrança em lote por setor
  const [modalSetores, setModalSetores] = useState(false);
  const [setorAtivoId, setSetorAtivoId] = useState('');
  const [incluirRemotosLote, setIncluirRemotosLote] = useState(false);
  const [rascunhosSetor, setRascunhosSetor] = useState({});
  const [enviandoTodosSetores, setEnviandoTodosSetores] = useState(false);

  // Modal Resumo & Infográfico p/ Diretoria
  const [modalDiretoria, setModalDiretoria] = useState(null);
  const [enviandoDiretoria, setEnviandoDiretoria] = useState(false);

  // Modal Encerramento em Cascata (1 clique)
  const [modalEncerramento, setModalEncerramento] = useState(null);
  const [executandoEncerramento, setExecutandoEncerramento] = useState(false);

  // Sinalizador ao vivo da busca de e-mails (SSE)
  const [buscaProgresso, setBuscaProgresso] = useState(null);
  const [emailsNaoExtraidos, setEmailsNaoExtraidos] = useState([]);
  const [triagemAberta, setTriagemAberta] = useState(true);

  useEffect(() => {
    if (!menuMaisAberto) return undefined;
    const fecharFora = (ev) => {
      if (!menuMaisRef.current?.contains(ev.target)) setMenuMaisAberto(false);
    };
    document.addEventListener('mousedown', fecharFora);
    return () => document.removeEventListener('mousedown', fecharFora);
  }, [menuMaisAberto]);

  useEffect(() => {
    if (!statusMenuId && !statusExameMenuId) return undefined;
    const fecharStatus = () => {
      setStatusMenuId(null);
      setStatusExameMenuId(null);
    };
    document.addEventListener('click', fecharStatus);
    return () => document.removeEventListener('click', fecharStatus);
  }, [statusMenuId, statusExameMenuId]);

  useEffect(() => {
    if (!selecionadoId && !exameSelecionadoId) return undefined;
    const onKeyDown = (ev) => {
      if (ev.key === 'Escape') {
        setSelecionadoId(null);
        setExameSelecionadoId(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selecionadoId, exameSelecionadoId]);

  useEffect(() => {
    Promise.all([
      listarContratacoesBanco(),
      listarExamesBanco().catch(() => []),
      listarEmailsMonitoradosBanco().catch(() => []),
      listarFuncionarios(),
      listarEmpresas(),
      listarCobrancasBanco().catch(() => []),
      listarSyncLogsBanco().catch(() => []),
      listarTomadoresReembolsoBanco().catch(() => []),
      carregarConfigHomologacao().catch(() => CONFIG_HOMOLOGACAO_PADRAO),
    ])
      .then(([conts, exs, ems, funcs, emps, cobs, logs, toms, cfg]) => {
        setLista(conts);
        setExames(exs || []);
        setEmailsMonitorados(ems || []);
        setFuncionarios(funcs || []);
        setEmpresas(emps || []);
        setCobrancas(cobs || []);
        setSyncLogs(logs || []);
        setTomadores(toms || []);
        if (cfg) setConfigHomolog(cfg);
      })
      .catch((err) => {
        console.error('Erro ao carregar contratações:', err);
        toast.error('Não consegui carregar os dados de contratações.');
      })
      .finally(() => setCarregando(false));
  }, []);

  async function importarCandidatosExtraidos(candidatos = []) {
    if (candidatos.length === 0) {
      toast.info('Nenhum candidato ou homologação encontrado.');
      return [];
    }

    let novos = 0;
    let atualizados = 0;
    const idsAfetados = [];
    const listaAtual = [...lista];

    for (const c of candidatos) {
      const cat = categoriaProcesso(c.tipo_contratacao);
      const cpfDig = soDigitos(c.cpf);
      const nomeNorm = normalizarTexto(c.candidato_nome);

      // Corresponde por CPF (11 dígitos) ou nome normalizado mesmo se o registro antigo
      // ainda estiver gravado como legado 'CLT' (permitindo upgrade para 'Homologação (...)').
      const idxExistente = listaAtual.findIndex((x) => {
        const mesmaCategoria = categoriaProcesso(x.tipo_contratacao) === cat;
        const legadoClt = x.tipo_contratacao === 'CLT' && cat === 'homologacao';
        if (!mesmaCategoria && !legadoClt) return false;
        const xCpf = soDigitos(x.cpf);
        if (cpfDig.length === 11 && xCpf.length === 11 && xCpf === cpfDig) return true;
        return Boolean(nomeNorm) && normalizarTexto(x.candidato_nome) === nomeNorm;
      });

      const { funcionario, docsDoCadastro } = cruzarComCadastro(c, funcionarios);
      const emp = empresas.find((e) => normalizarTexto(e.nome) === normalizarTexto(c.empresa_nome));
      const cEnr = funcionario ? enriquecerComCadastro(c, funcionario, empresas) : c;

      if (idxExistente >= 0) {
        const atual = listaAtual[idxExistente];
        const tipoFinal =
          atual.tipo_contratacao === 'CLT' && ehHomologacao(cEnr.tipo_contratacao)
            ? cEnr.tipo_contratacao
            : (atual.tipo_contratacao || cEnr.tipo_contratacao);
        const permitidosTipoFinal = new Set(documentosObrigatorios(tipoFinal).map((d) => d.id));
        const docsUnidos = [
          ...new Set([
            ...(Array.isArray(atual.documentos_entregues) ? atual.documentos_entregues : []),
            ...(Array.isArray(cEnr.documentos_entregues) ? cEnr.documentos_entregues : []),
            ...docsDoCadastro,
          ]),
        ].filter((id) => permitidosTipoFinal.has(id));

        const statusEntrada = cEnr.status || 'pendente';
        const statusMerged =
          (RANK_STATUS[statusEntrada] || 1) >= (RANK_STATUS[atual.status] || 1)
            ? statusEntrada
            : atual.status;
        const obsPartes = [atual.observacoes, cEnr.observacoes]
          .map((s) => String(s || '').trim())
          .filter(Boolean);
        const obsUnicas = [...new Set(obsPartes)].join(' | ').slice(0, 600);

        const ressalvaPartes = [atual.ressalva_pos_homologacao, cEnr.ressalva_pos_homologacao]
          .map((s) => String(s || '').trim())
          .filter(Boolean);
        const ressalvaFinal = [...new Set(ressalvaPartes)].join(' | ').slice(0, 400);

        const salvo = await salvarContratacaoBanco({
          ...atual,
          tipo_contratacao: tipoFinal,
          cpf: soDigitos(atual.cpf).length === 11 ? atual.cpf : (cEnr.cpf || atual.cpf),
          telefone: atual.telefone || cEnr.telefone || '',
          matricula: atual.matricula || cEnr.matricula || '',
          cidade: atual.cidade || cEnr.cidade || '',
          local_homologacao: cEnr.local_homologacao || atual.local_homologacao || '',
          email_origem: cEnr.email_origem || atual.email_origem || '',
          email_message_id: cEnr.email_message_id || atual.email_message_id || '',
          funcionario_id: atual.funcionario_id || funcionario?.id || null,
          empresa_id: atual.empresa_id || emp?.id || cEnr.empresa_id || funcionario?.empresa_id || null,
          empresa_nome:
            (ehHomologacao(tipoFinal) && /tarhget/i.test(atual.empresa_nome || '') && cEnr.empresa_nome)
              ? cEnr.empresa_nome
              : (atual.empresa_nome || cEnr.empresa_nome || emp?.nome || ''),
          cargo: atual.cargo && atual.cargo !== 'PROMOTOR' ? atual.cargo : (cEnr.cargo || atual.cargo),
          data_admissao: atual.data_admissao || cEnr.data_admissao || null,
          data_desligamento: atual.data_desligamento || cEnr.data_desligamento || null,
          data_limite_docs: atual.data_limite_docs || cEnr.data_limite_docs || null,
          data_homologacao: cEnr.data_homologacao || atual.data_homologacao || null,
          documentos_entregues: docsUnidos,
          ativos_info:
            (cEnr.ativos_info && cEnr.ativos_info.length > (atual.ativos_info || '').length)
              ? cEnr.ativos_info
              : (atual.ativos_info || cEnr.ativos_info || ''),
          ressalva_pos_homologacao: ressalvaFinal,
          observacoes: obsUnicas,
          status: statusMerged,
        });
        listaAtual[idxExistente] = salvo;
        setLista((prev) => prev.map((x) => (x.id === salvo.id ? salvo : x)));
        if (salvo?.id && !idsAfetados.includes(salvo.id)) idsAfetados.push(salvo.id);
        atualizados += 1;
        continue;
      }

      const docsUnidos = [...new Set([...(cEnr.documentos_entregues || []), ...docsDoCadastro])];
      const salvo = await salvarContratacaoBanco({
        ...cEnr,
        funcionario_id: funcionario?.id || null,
        empresa_id: emp?.id || cEnr.empresa_id || funcionario?.empresa_id || null,
        empresa_nome: cEnr.empresa_nome || emp?.nome || '',
        documentos_entregues: docsUnidos,
        status: cEnr.status || 'pendente',
      });
      listaAtual.unshift(salvo);
      setLista((prev) => [salvo, ...prev]);
      if (salvo?.id && !idsAfetados.includes(salvo.id)) idsAfetados.push(salvo.id);
      novos += 1;
    }

    toast.success(`${novos} novo(s) e ${atualizados} atualizado(s) a partir dos e-mails!`);
    return idsAfetados;
  }

  async function importarExamesExtraidos(examesExtraidos = []) {
    if (!Array.isArray(examesExtraidos) || examesExtraidos.length === 0) return;
    let novos = 0;
    let atualizados = 0;
    const atuais = [...exames];

    for (const ex of examesExtraidos) {
      const cpfDig = soDigitos(ex.cpf);
      const nomeNorm = normalizarTexto(ex.colaborador_nome);
      const tipoNorm = normalizarTexto(ex.tipo_exame);
      const prefHom = ex.tipo_exame === 'Demissional';

      const contMatch = lista.find((row) => {
        if (ehHomologacao(row.tipo_contratacao) !== prefHom) return false;
        const rCpf = soDigitos(row.cpf);
        if (cpfDig.length === 11 && rCpf.length === 11 && cpfDig === rCpf) return true;
        return Boolean(nomeNorm) && normalizarTexto(row.candidato_nome) === nomeNorm;
      }) || lista.find((row) => {
        const rCpf = soDigitos(row.cpf);
        if (cpfDig.length === 11 && rCpf.length === 11 && cpfDig === rCpf) return true;
        return Boolean(nomeNorm) && normalizarTexto(row.candidato_nome) === nomeNorm;
      }) || null;

      const idx = atuais.findIndex((row) => {
        if (normalizarTexto(row.tipo_exame) !== tipoNorm) return false;
        const rCpf = soDigitos(row.cpf);
        if (cpfDig.length === 11 && rCpf.length === 11 && cpfDig === rCpf) return true;
        return Boolean(nomeNorm) && normalizarTexto(row.colaborador_nome) === nomeNorm;
      });

      if (idx >= 0) {
        const cur = atuais[idx];
        const statusMerged = (RANK_STATUS_EXAME[ex.status] || 1) > (RANK_STATUS_EXAME[cur.status] || 1)
          ? ex.status
          : cur.status;
        const { exame: salvo, contratacaoAtualizada } = await salvarExameBanco({
          ...cur,
          contratacao_id: cur.contratacao_id || contMatch?.id || null,
          funcionario_id: cur.funcionario_id || contMatch?.funcionario_id || null,
          empresa_id: cur.empresa_id || contMatch?.empresa_id || null,
          cpf: soDigitos(cur.cpf).length === 11 ? cur.cpf : (ex.cpf || cur.cpf),
          telefone: cur.telefone || ex.telefone || '',
          empresa_nome: cur.empresa_nome || ex.empresa_nome || '',
          status: statusMerged,
          clinica_nome: ex.clinica_nome || cur.clinica_nome || '',
          clinica_endereco: ex.clinica_endereco || cur.clinica_endereco || '',
          data_agendamento: ex.data_agendamento || cur.data_agendamento || null,
          horario: ex.horario || cur.horario || '',
          data_realizacao: ex.data_realizacao || cur.data_realizacao || null,
          resultado: ex.resultado || cur.resultado || '',
          observacoes: [...new Set([cur.observacoes, ex.observacoes].map((s) => String(s || '').trim()).filter(Boolean))].join(' | ').slice(0, 500),
        });
        atuais[idx] = salvo;
        setExames((prev) => prev.map((x) => (x.id === salvo.id ? salvo : x)));
        if (contratacaoAtualizada) {
          setLista((prev) => prev.map((x) => (x.id === contratacaoAtualizada.id ? contratacaoAtualizada : x)));
        }
        atualizados += 1;
      } else {
        const { exame: salvo, contratacaoAtualizada } = await salvarExameBanco({
          ...ex,
          contratacao_id: contMatch?.id || null,
          funcionario_id: contMatch?.funcionario_id || null,
          empresa_id: contMatch?.empresa_id || null,
        });
        atuais.unshift(salvo);
        setExames((prev) => [salvo, ...prev]);
        if (contratacaoAtualizada) {
          setLista((prev) => prev.map((x) => (x.id === contratacaoAtualizada.id ? contratacaoAtualizada : x)));
        }
        novos += 1;
      }
    }

    toast.info(`Exames (ASO): ${novos} novo(s) e ${atualizados} atualizado(s).`);
  }

  async function salvarExameEditado(exameAtualizado) {
    try {
      const { exame: salvo, contratacaoAtualizada } = await salvarExameBanco(exameAtualizado);
      setExames((prev) => {
        const existe = prev.some((x) => x.id === salvo.id);
        return existe ? prev.map((x) => (x.id === salvo.id ? salvo : x)) : [salvo, ...prev];
      });
      if (contratacaoAtualizada) {
        setLista((prev) => prev.map((x) => (x.id === contratacaoAtualizada.id ? contratacaoAtualizada : x)));
        toast.info('ASO marcado automaticamente como entregue na homologação vinculada!');
      }
      return salvo;
    } catch (err) {
      console.error('Erro ao salvar exame:', err);
      toast.error('Não consegui salvar o exame ASO.');
      throw err;
    }
  }

  async function salvarNovoExameManual() {
    if (!novoExameForm.colaborador_nome.trim()) {
      toast.error('Informe o nome do colaborador.');
      return;
    }
    try {
      const salvo = await salvarExameEditado(novoExameForm);
      setNovoExameForm(exameEmBranco());
      setModalNovoExame(false);
      setFilaAtiva('exames');
      setExameSelecionadoId(salvo.id);
      toast.success('Exame ASO cadastrado!');
    } catch {
      // toast já exibido
    }
  }

  async function excluirExame(exame) {
    if (!window.confirm(`Excluir o exame ASO de ${exame.colaborador_nome}?`)) return;
    try {
      await excluirExameBanco(exame.id);
      setExames((prev) => prev.filter((x) => x.id !== exame.id));
      if (exameSelecionadoId === exame.id) setExameSelecionadoId(null);
      toast.success('Exame removido.');
    } catch {
      toast.error('Não consegui remover o exame.');
    }
  }

  function copiarWhatsAppExame(exame) {
    const msg = gerarMensagemWhatsAppExame(exame);
    navigator.clipboard.writeText(msg).then(
      () => toast.success('Lembrete de ASO copiado para WhatsApp!'),
      () => toast.error('Não consegui copiar.'),
    );
  }

  function abrirModalEmailExame(exame) {
    const modelo = gerarEmailCobrancaExame(exame);
    const sugestoes = sugerirDestinatariosEmail(
      { empresa_nome: exame.empresa_nome, email_origem: exame.email_origem },
      { empresas, tomadores, emailsSetores: configHomolog.setores_emails },
    );
    const paraInicial =
      exame.email_origem && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(exame.email_origem.trim())
        ? exame.email_origem.trim()
        : (sugestoes[0]?.email || '');
    setModalEmail({
      tipoEmail: 'exame',
      exame,
      item: exame.contratacao_id ? lista.find((x) => x.id === exame.contratacao_id) || null : null,
      aba: 'cobranca',
      candidato: `${exame.colaborador_nome} (ASO ${exame.tipo_exame})`,
      para: paraInicial,
      cc: configHomolog.cc_padrao || CC_PADRAO_HOMOLOGACAO,
      sugestoes,
      assunto: modelo.assunto,
      corpo: modelo.corpo,
      cobranca: modelo,
      entrega: modelo,
    });
  }

  async function abrirOuCriarExameDoProcesso(item) {
    const cpfDig = soDigitos(item.cpf);
    const nomeNorm = normalizarTexto(item.candidato_nome);
    const tipoExame = ehHomologacao(item.tipo_contratacao) ? 'Demissional' : 'Admissional';

    const existente = exames.find((e) => e.contratacao_id === item.id) ||
      exames.find((e) => {
        if (e.tipo_exame !== tipoExame) return false;
        const rCpf = soDigitos(e.cpf);
        if (cpfDig.length === 11 && rCpf.length === 11 && cpfDig === rCpf) return true;
        return Boolean(nomeNorm) && normalizarTexto(e.colaborador_nome) === nomeNorm;
      });

    if (existente) {
      setSelecionadoId(null);
      setExameSelecionadoId(existente.id);
      return;
    }

    const conf = confrontarDocumentosLegais(item.documentos_entregues, item.tipo_contratacao, item);
    const dispensadoNr7 = tipoExame === 'Demissional' && conf.diasVinculo !== null && conf.diasVinculo <= 135;

    try {
      const salvo = await salvarExameEditado({
        contratacao_id: item.id,
        funcionario_id: item.funcionario_id || null,
        empresa_id: item.empresa_id || null,
        colaborador_nome: item.candidato_nome,
        cpf: item.cpf || '',
        telefone: item.telefone || '',
        empresa_nome: item.empresa_nome || '',
        tipo_exame: tipoExame,
        status: dispensadoNr7 ? 'dispensado' : 'solicitar',
        observacoes: dispensadoNr7
          ? `Dispensado automaticamente pela NR-7 (vínculo de ${conf.diasVinculo} dia(s)).`
          : '',
      });
      setSelecionadoId(null);
      setExameSelecionadoId(salvo.id);
      toast.success(dispensadoNr7 ? 'ASO criado como Dispensado (NR-7)!' : 'ASO criado na fila de Exames!');
    } catch {
      // toast já exibido
    }
  }

  function aplicarAtalho(id) {
    const { inicio, fim } = calcularPeriodoAtalho(id);
    setStartDateBr(inicio);
    setEndDateBr(fim);
    setAtalhoAtivo(id);
  }

  async function consultarEmailsOutlook() {
    const data_inicial = dataBrParaIso(startDateBr);
    const data_final = dataBrParaIso(endDateBr);
    if (!data_inicial || !data_final) {
      toast.error('Informe a data inicial e a data final no formato DD/MM/AAAA.');
      return;
    }
    if (data_inicial > data_final) {
      toast.error('A data inicial não pode ser maior que a data final.');
      return;
    }
    setConsultandoEmail(true);
    setAvisoOutlook(false);
    const assuntoBusca = filtroAssunto.trim();
    if (!assuntoBusca) {
      setResultadoAssunto(null);
    }
    setBuscaProgresso({
      etapa: 'conectando',
      progresso: 6,
      titulo: 'Iniciando conexão segura',
      detalhe: assuntoBusca
        ? `Filtrando assunto "${assuntoBusca}" em ${caixaEmail.trim() || 'IMAP'}...`
        : `Preparando leitura da caixa ${caixaEmail.trim() || 'IMAP'}...`,
      totalPeriodo: 0,
      relevantes: 0,
      analisados: 0,
      totalAnalisar: 0,
      candidatosEncontrados: 0,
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
          modo: 'outlook',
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
        if (errData?.config_pendente) setAvisoOutlook(true);
        const msg = errData?.erro || `Erro ao consultar e-mails (${resp.status}).`;
        setBuscaProgresso({ etapa: 'erro', progresso: 0, titulo: 'Falha na busca', detalhe: msg });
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
              setBuscaProgresso({
                etapa: 'erro',
                progresso: 0,
                titulo: 'Falha na leitura IMAP',
                detalhe: evt.erro || 'Erro desconhecido.',
              });
              toast.error(evt.erro || 'Falha ao consultar e-mails.');
              return;
            }
            setBuscaProgresso((prev) => ({ ...(prev || {}), ...evt }));
            if (evt.etapa === 'concluido') {
              resultadoFinal = evt;
            }
          } catch {
            // ignora evento malformado
          }
        }
      }

      if (resultadoFinal) {
        const cands = resultadoFinal.candidatos || [];
        const exs = Array.isArray(resultadoFinal.exames) ? resultadoFinal.exames : [];
        const pulados = Number(resultadoFinal.pulados_cache) || 0;
        if (cands.length === 0 && exs.length === 0 && pulados > 0) {
          toast.info(`Nenhuma novidade nos e-mails (${pulados} conversa(s) já estavam atualizadas).`);
        } else {
          const idsAfetados = await importarCandidatosExtraidos(cands);
          if (exs.length > 0) {
            await importarExamesExtraidos(exs);
          }
          if (assuntoBusca) {
            setResultadoAssunto({ termo: assuntoBusca, ids: idsAfetados });
            setAbaLista('todas');
            setFiltroFluxo('todos');
            setFilaAtiva('todos');
            setBusca('');
          } else {
            setResultadoAssunto(null);
          }
        }
        const naoExt = Array.isArray(resultadoFinal.emails_nao_extraidos)
          ? resultadoFinal.emails_nao_extraidos
          : [];
        setEmailsNaoExtraidos(naoExt);
        if (naoExt.length > 0) setTriagemAberta(true);
        listarEmailsMonitoradosBanco()
          .then((ems) => setEmailsMonitorados(ems || []))
          .catch(() => {});
      }
    } catch (err) {
      console.error('Erro ao consultar Outlook:', err);
      setBuscaProgresso({
        etapa: 'erro',
        progresso: 0,
        titulo: 'Falha de conexão',
        detalhe: 'Não consegui manter a conexão com o servidor de e-mails.',
      });
      toast.error('Falha na consulta ao Outlook.');
    } finally {
      setConsultandoEmail(false);
    }
  }

  async function analisarTextoColado() {
    if (textoEmail.trim().length < 10) {
      toast.error('Cole o texto do e-mail primeiro.');
      return;
    }
    setAnalisandoTexto(true);
    try {
      const { data, error } = await supabase.functions.invoke('consultar-emails-outlook', {
        body: { modo: 'analisar_texto', texto: textoEmail },
      });
      if (error || data?.erro) {
        toast.error(data?.erro || error?.message || 'Não consegui analisar o e-mail.');
        return;
      }
      await importarCandidatosExtraidos(data?.candidatos || []);
      if (Array.isArray(data?.exames) && data.exames.length > 0) {
        await importarExamesExtraidos(data.exames);
      }
      setTextoEmail('');
      setModalTexto(false);
    } catch (err) {
      console.error('Erro ao analisar texto:', err);
      toast.error('Falha ao analisar o texto.');
    } finally {
      setAnalisandoTexto(false);
    }
  }

  async function salvarNovoManual() {
    if (!novoForm.candidato_nome.trim()) {
      toast.error('Informe o nome do candidato.');
      return;
    }
    try {
      const { funcionario, docsDoCadastro } = cruzarComCadastro(novoForm, funcionarios);
      const baseEnr = funcionario ? enriquecerComCadastro(novoForm, funcionario, empresas) : novoForm;
      const docsUnidos = [...new Set([...(baseEnr.documentos_entregues || []), ...docsDoCadastro])];
      const salvo = await salvarContratacaoBanco({
        ...baseEnr,
        funcionario_id: funcionario?.id || null,
        documentos_entregues: docsUnidos,
      });
      setLista((prev) => [salvo, ...prev]);
      setNovoForm(candidatoEmBranco());
      setModalNovo(false);
      toast.success('Candidato adicionado para acompanhamento!');
    } catch (err) {
      console.error('Erro ao salvar candidato:', err);
      toast.error('Não consegui salvar o candidato.');
    }
  }

  async function atualizarItem(item, patch) {
    const atualizado = { ...item, ...patch };
    setLista((prev) => prev.map((x) => (x.id === item.id ? atualizado : x)));
    try {
      await salvarContratacaoBanco(atualizado);
    } catch (err) {
      console.error('Erro ao atualizar contratação:', err);
      toast.error('Não consegui salvar a alteração no banco.');
    }
  }

  async function toggleDocumento(item, docId) {
    const atuais = new Set(Array.isArray(item.documentos_entregues) ? item.documentos_entregues : []);
    if (atuais.has(docId)) atuais.delete(docId);
    else atuais.add(docId);
    const novaLista = [...atuais];
    const aval = avaliarSemaforoHomologacao({ ...item, documentos_entregues: novaLista });
    const novoStatus =
      item.status === 'homologado' || item.status === 'remoto' || item.status === 'cancelado'
        ? item.status
        : aval.faltantes.length === 0
          ? 'apto'
          : 'pendente';
    await atualizarItem(item, { documentos_entregues: novaLista, status: novoStatus });
  }

  async function remover(id) {
    try {
      await excluirContratacaoBanco(id);
      setLista((prev) => prev.filter((x) => x.id !== id));
      toast.success('Registro removido.');
    } catch {
      toast.error('Não consegui remover.');
    }
  }

  function copiarCobranca(item) {
    const msg = gerarMensagemCobrancaDocs(item);
    navigator.clipboard.writeText(msg).then(
      () => toast.success('Mensagem com documentos faltantes copiada!'),
      () => toast.error('Não consegui copiar.'),
    );
  }

  function abrirModalEmail(item, abaInicial = 'cobranca') {
    const cobranca = gerarEmailCobrancaDocs(item);
    const entrega = gerarEmailEntregaTarhget(item);
    const selecionado = abaInicial === 'entrega' ? entrega : cobranca;
    const sugestoes = sugerirDestinatariosEmail(item, {
      empresas,
      tomadores,
      emailsSetores: configHomolog.setores_emails,
    });
    const paraInicial =
      item.email_origem && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(item.email_origem.trim())
        ? item.email_origem.trim()
        : (sugestoes[0]?.email || '');
    setModalEmail({
      item,
      aba: abaInicial,
      candidato: item.candidato_nome,
      para: paraInicial,
      cc: configHomolog.cc_padrao || CC_PADRAO_HOMOLOGACAO,
      sugestoes,
      assunto: selecionado.assunto,
      corpo: selecionado.corpo,
      cobranca,
      entrega,
    });
  }

  async function vincularOuCadastrarFuncionario(item) {
    setAcaoIntegracaoId(`cad-${item.id}`);
    try {
      const { funcionario } = await cadastrarFuncionarioDeContratacao(item);
      setFuncionarios((prev) => [funcionario, ...prev]);
      setLista((prev) => prev.map((x) => (x.id === item.id ? { ...x, funcionario_id: funcionario.id } : x)));
      toast.success(`${funcionario.nome} cadastrado em Funcionários e vinculado!`);
    } catch (err) {
      console.error('Erro ao cadastrar funcionário:', err);
      toast.error(err.message || 'Não consegui cadastrar em Funcionários.');
    } finally {
      setAcaoIntegracaoId(null);
    }
  }

  async function sincronizarDadosDoCadastro(item, func) {
    setAcaoIntegracaoId(`sync-${item.id}`);
    try {
      const enriquecido = enriquecerComCadastro(item, func, empresas);
      const salvo = await salvarContratacaoBanco(enriquecido);
      setLista((prev) => prev.map((x) => (x.id === item.id ? salvo : x)));
      toast.success('Dados puxados do cadastro de Funcionários!');
    } catch (err) {
      console.error('Erro ao sincronizar com cadastro:', err);
      toast.error('Não consegui atualizar os dados pelo cadastro.');
    } finally {
      setAcaoIntegracaoId(null);
    }
  }

  async function desligarNoCadastro(item, func) {
    if (!window.confirm(`Marcar ${func.nome} como "Desligado" no cadastro de Funcionários?`)) return;
    setAcaoIntegracaoId(`desl-${item.id}`);
    try {
      const atualizado = await marcarFuncionarioDesligado(func, item);
      setFuncionarios((prev) => prev.map((f) => (f.id === atualizado.id ? atualizado : f)));
      toast.success(`${func.nome} marcado como desligado no cadastro.`);
    } catch (err) {
      console.error('Erro ao marcar desligado:', err);
      toast.error(err.message || 'Não consegui atualizar o status no cadastro.');
    } finally {
      setAcaoIntegracaoId(null);
    }
  }

  function abrirModalDevolucaoEstoque(item) {
    const parsed = parsearAtivosParaEstoque(item.ativos_info, item);
    setModalEstoque({ item, itens: parsed.length > 0 ? parsed : [{ nomeNovo: item.ativos_info || '', tipo: 'Outro', tamanho: '', modelo: '', empresa: item.empresa_nome || '', imei: '', detalhes: `Devolvido na homologação de ${item.candidato_nome}`, quantidade: 1 }] });
  }

  async function confirmarDevolucaoEstoque() {
    if (!modalEstoque) return;
    setSalvandoEstoque(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const res = await devolverAtivosAoEstoque(
        modalEstoque.item,
        modalEstoque.itens,
        userData?.user?.email || '',
      );
      toast.success(`${res.totalUnidades} unidade(s) registrada(s) no Estoque e em Movimentações!`);
      setModalEstoque(null);
    } catch (err) {
      console.error('Erro ao devolver ativos ao estoque:', err);
      toast.error(err.message || 'Falha ao registrar devolução no Estoque.');
    } finally {
      setSalvandoEstoque(false);
    }
  }

  async function gerarLogisticaReversa(item) {
    setAcaoIntegracaoId(`rev-${item.id}`);
    try {
      const { data: userData } = await supabase.auth.getUser();
      await criarSolicitacaoLogisticaReversa(item, userData?.user?.id || null);
      toast.success('Solicitação de Logística Reversa enviada para a tela de Envios (Correios)!');
    } catch (err) {
      console.error('Erro ao criar logística reversa:', err);
      toast.error(err.message || 'Falha ao gerar solicitação de Correios.');
    } finally {
      setAcaoIntegracaoId(null);
    }
  }

  async function enviarEmailIndividualDireto() {
    if (!modalEmail?.para?.trim()) {
      toast.error('Informe ao menos um destinatário no campo "Para".');
      return;
    }
    setEnviandoEmail(true);
    try {
      await enviarEmailHomologacaoDireto({
        para: modalEmail.para.trim(),
        cc: (modalEmail.cc || '').trim(),
        assunto: modalEmail.assunto,
        corpo: modalEmail.corpo,
        tipo: modalEmail.aba === 'entrega' ? 'entrega' : 'cobranca',
        contratacao_id: modalEmail.item?.id || null,
      });
      const atualizadas = await listarCobrancasBanco().catch(() => cobrancas);
      setCobrancas(atualizadas);
      toast.success('E-mail enviado diretamente via Hostinger SMTP e registrado no histórico!');
      setModalEmail(null);
    } catch (err) {
      console.error('Erro ao enviar e-mail SMTP:', err);
      toast.error(err.message || 'Falha ao enviar e-mail.');
    } finally {
      setEnviandoEmail(false);
    }
  }

  async function enviarEmailSetorDireto(setor, edit) {
    if (!edit?.para?.trim()) {
      toast.error('Informe o e-mail do setor no campo "Para".');
      return;
    }
    setEnviandoSetor(true);
    try {
      await enviarEmailHomologacaoDireto({
        para: edit.para.trim(),
        cc: (edit.cc || '').trim(),
        assunto: edit.assunto,
        corpo: edit.corpo,
        tipo: 'lote_setor',
        setor: setor.nome,
        contratacao_ids: setor.itens.map((i) => i.id).filter(Boolean),
      });
      const atualizadas = await listarCobrancasBanco().catch(() => cobrancas);
      setCobrancas(atualizadas);
      toast.success(`Cobrança enviada para ${setor.nome} via SMTP e registrada no histórico!`);
      setModalSetores(false);
    } catch (err) {
      console.error('Erro ao enviar cobrança em lote SMTP:', err);
      toast.error(err.message || 'Falha ao enviar e-mail para o setor.');
    } finally {
      setEnviandoSetor(false);
    }
  }

  async function enviarTodosSetoresElegiveis(elegiveis) {
    if (!Array.isArray(elegiveis) || elegiveis.length === 0) return;
    setEnviandoTodosSetores(true);
    let ok = 0;
    const falhas = [];
    try {
      for (const setor of elegiveis) {
        const edit = rascunhosSetor[setor.id] || {
          para: setor.email,
          cc: configHomolog.cc_padrao || CC_PADRAO_HOMOLOGACAO,
          assunto: setor.assunto,
          corpo: setor.corpo,
        };
        try {
          await enviarEmailHomologacaoDireto({
            para: edit.para.trim(),
            cc: (edit.cc || '').trim(),
            assunto: edit.assunto,
            corpo: edit.corpo,
            tipo: 'lote_setor',
            setor: setor.nome,
            contratacao_ids: setor.itens.map((i) => i.id).filter(Boolean),
          });
          ok += 1;
        } catch (err) {
          falhas.push(`${setor.nome}: ${err.message || 'falha'}`);
        }
      }
      const atualizadas = await listarCobrancasBanco().catch(() => cobrancas);
      setCobrancas(atualizadas);
      if (ok > 0) {
        toast.success(`${ok} setor(es) cobrado(s) com sucesso em 1 clique!`);
      }
      if (falhas.length > 0) {
        toast.warning(`Falha em: ${falhas.join(' | ')}`, { duration: 8000 });
      }
      if (falhas.length === 0) setModalSetores(false);
    } finally {
      setEnviandoTodosSetores(false);
    }
  }

  async function alternarMonitoramentoEmail(em) {
    const novoValor = !em.monitorando;
    setEmailsMonitorados((prev) =>
      prev.map((x) => (x.id === em.id ? { ...x, monitorando: novoValor } : x)),
    );
    try {
      await alternarMonitoramentoEmailBanco(em.id, novoValor);
      toast.success(novoValor ? 'Monitoramento ativado!' : 'Monitoramento desligado (ignorado nas próximas leituras).');
    } catch {
      setEmailsMonitorados((prev) =>
        prev.map((x) => (x.id === em.id ? { ...x, monitorando: em.monitorando } : x)),
      );
      toast.error('Não consegui atualizar o monitoramento.');
    }
  }

  async function removerEmailMonitorado(em) {
    if (!window.confirm(`Remover "${em.assunto}" da lista de e-mails?`)) return;
    try {
      await excluirEmailMonitoradoBanco(em.id);
      setEmailsMonitorados((prev) => prev.filter((x) => x.id !== em.id));
      toast.success('E-mail removido.');
    } catch {
      toast.error('Não consegui remover o e-mail.');
    }
  }

  function abrirModalDiretoria() {
    const itensBase = filaAtiva === 'exames' || filaAtiva === 'emails'
      ? lista.filter((item) => filtroCliente === 'todos' || String(item.empresa_nome || '').trim() === filtroCliente)
      : filtrados;
    const rotuloFila =
      filaAtiva === 'pd'
        ? 'Pedidos de Demissão (PD)'
        : filaAtiva === 'desligamento'
          ? 'Desligamentos'
          : filaAtiva === 'admissao'
            ? 'Admissões'
            : 'Homologações & Desligamentos';
    const titulo = filtroCliente !== 'todos'
      ? `${rotuloFila} — ${filtroCliente}`
      : rotuloFila;
    const examesBase = filtroCliente !== 'todos'
      ? exames.filter((e) => String(e.empresa_nome || '').trim() === filtroCliente)
      : exames;
    const dados = montarDadosInfograficoDiretoria(itensBase, examesBase, { titulo });
    const texto = gerarTextoResumoDiretoria(dados);
    setModalDiretoria({
      dados,
      resumoWhatsApp: texto.resumoWhatsApp,
      para: configHomolog.boletim_emails || 'vanessa.freitas@tarhgetfortaleza.com.br',
      cc: configHomolog.cc_padrao || CC_PADRAO_HOMOLOGACAO,
      assunto: texto.assunto,
      corpo: texto.corpoEmail,
    });
  }

  async function enviarResumoDiretoriaEmail() {
    if (!modalDiretoria?.para?.trim()) {
      toast.error('Informe o destinatário da diretoria.');
      return;
    }
    setEnviandoDiretoria(true);
    try {
      const pdfBase64 = await gerarInfograficoPdfBase64(modalDiretoria.dados);
      await enviarEmailHomologacaoDireto({
        para: modalDiretoria.para.trim(),
        cc: (modalDiretoria.cc || '').trim(),
        assunto: modalDiretoria.assunto,
        corpo: modalDiretoria.corpo,
        tipo: 'diretoria',
        anexo_pdf_base64: pdfBase64,
        anexo_nome: `infografico-diretoria-${String(modalDiretoria.dados.dataGeracao || '').replace(/\//g, '-')}.pdf`,
      });
      const atualizadas = await listarCobrancasBanco().catch(() => cobrancas);
      setCobrancas(atualizadas);
      toast.success('Resumo & Infográfico PDF enviados à diretoria!');
      setModalDiretoria(null);
    } catch (err) {
      console.error('Erro ao enviar resumo diretoria:', err);
      toast.error(err.message || 'Falha ao enviar resumo para a diretoria.');
    } finally {
      setEnviandoDiretoria(false);
    }
  }

  function abrirEncerramentoCascata(item, statusAlvo = 'homologado') {
    const { funcionario: funcCad, dadosFuncionario: dFunc } = cruzarComCadastro(item, funcionarios);
    setModalEncerramento({
      item,
      funcCad,
      statusAlvo,
      desligarFunc: Boolean(funcCad && !dFunc.desligado),
      desligarMonitor: true,
      abrirEstoque: Boolean(String(item.ativos_info || '').trim()),
      abrirEmailKit: true,
    });
  }

  async function confirmarEncerramentoCascata() {
    if (!modalEncerramento) return;
    setExecutandoEncerramento(true);
    const { item, funcCad, statusAlvo, desligarFunc, desligarMonitor, abrirEstoque, abrirEmailKit } = modalEncerramento;
    try {
      await atualizarItem(item, {
        status: statusAlvo,
        ...(desligarMonitor ? { monitorando: false } : {}),
      });
      if (desligarFunc && funcCad) {
        const atual = await marcarFuncionarioDesligado(funcCad, item);
        setFuncionarios((prev) => prev.map((f) => (f.id === atual.id ? atual : f)));
      }
      if (desligarMonitor) {
        await desligarMonitoramentoDaContratacao(item);
        if (item.email_message_id) {
          setEmailsMonitorados((prev) =>
            prev.map((e) => (e.email_message_id === item.email_message_id ? { ...e, monitorando: false } : e)),
          );
        }
      }
      toast.success(`Processo concluído em cascata (${statusAlvo === 'remoto' ? 'Remota' : 'Feita'})!`);
      const itemAtual = { ...item, status: statusAlvo, monitorando: desligarMonitor ? false : item.monitorando };
      setModalEncerramento(null);
      setSelecionadoId(null);
      if (abrirEstoque && String(item.ativos_info || '').trim()) {
        abrirModalDevolucaoEstoque(itemAtual);
      } else if (abrirEmailKit) {
        abrirModalEmail(itemAtual, 'entrega');
      }
    } catch (err) {
      console.error('Erro no encerramento em cascata:', err);
      toast.error(err.message || 'Falha em uma das etapas do encerramento.');
    } finally {
      setExecutandoEncerramento(false);
    }
  }

  async function dispararBoletimWhatsApp() {
    setEnviandoBoletim(true);
    try {
      const res = await executarAutomacaoHomologacao('apenas_boletim');
      const logs = await listarSyncLogsBanco().catch(() => syncLogs);
      setSyncLogs(logs);
      const partes = [
        res?.whatsapp_enviado ? `WhatsApp (${res.canal_whatsapp}) OK` : 'WhatsApp não enviado',
        res?.email_boletim_enviado ? 'E-mail SMTP OK' : 'E-mail não enviado',
      ];
      if (res?.whatsapp_enviado || res?.email_boletim_enviado) {
        toast.success(`Boletim disparado — ${partes.join(' • ')}`);
        if (res?.aviso) {
          toast.warning(res.aviso, { duration: 8000 });
        }
      } else {
        toast.warning(res?.aviso || 'Boletim gerado, mas nenhum canal respondeu.', { duration: 8000 });
      }
    } catch (err) {
      console.error('Erro ao enviar boletim:', err);
      toast.error(err.message || 'Falha ao enviar boletim.');
    } finally {
      setEnviandoBoletim(false);
    }
  }

  function trocarAbaModalEmail(novaAba) {
    setModalEmail((prev) => {
      if (!prev) return prev;
      const modelo = novaAba === 'entrega' ? prev.entrega : prev.cobranca;
      return {
        ...prev,
        aba: novaAba,
        assunto: modelo.assunto,
        corpo: modelo.corpo,
      };
    });
  }

  function exportarCsv() {
    const csv = gerarCsvHomologacoes(filtrados);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'relatorio-homologacoes-tarhget.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success('Planilha CSV (Excel) exportada!');
  }

  async function exportarPdf() {
    try {
      await baixarPdfHomologacoes(filtrados);
      toast.success('Relatório PDF exportado!');
    } catch (err) {
      console.error('Erro ao exportar PDF:', err);
      toast.error('Não consegui gerar o relatório PDF.');
    }
  }

  const cobrancasPorSetor = useMemo(
    () =>
      gerarCobrancasPorSetor(lista, {
        incluirRemotos: incluirRemotosLote,
        emailsSetores: configHomolog.setores_emails,
      }),
    [lista, incluirRemotosLote, configHomolog.setores_emails],
  );

  const proximasHomologacoes = useMemo(
    () => filtrarProximasHomologacoes(lista, new Date(), 7),
    [lista],
  );

  const setorSelecionado = useMemo(() => {
    if (cobrancasPorSetor.length === 0) return null;
    return cobrancasPorSetor.find((s) => s.id === setorAtivoId) || cobrancasPorSetor[0];
  }, [cobrancasPorSetor, setorAtivoId]);

  const qBusca = normalizarTexto(busca);
  const temAdmissao = lista.some((i) => categoriaProcesso(i.tipo_contratacao) === 'admissao');
  const hojeAmanha = proximasHomologacoes.filter((p) => p.diasAte <= 1);
  const itemSelecionado = selecionadoId ? lista.find((x) => x.id === selecionadoId) || null : null;

  const contagens = {
    todas: lista.length,
    atencao: 0,
    urgentes: 0,
    concluidas: 0,
  };
  for (const item of lista) {
    const av = avaliarSemaforoHomologacao(item);
    const temRes = Boolean(String(item.ressalva_pos_homologacao || '').trim());
    const encerrado = item.status === 'homologado' || item.status === 'remoto';
    if (encerrado && !temRes) {
      contagens.concluidas += 1;
    } else if (item.status !== 'cancelado') {
      contagens.atencao += 1;
      if (!encerrado && av.nivel === 'vermelho') contagens.urgentes += 1;
    }
  }

  const empresasDisponiveis = [...new Set(
    lista.map((i) => String(i.empresa_nome || '').trim()).filter(Boolean),
  )].sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const contagensFila = useMemo(() => {
    const c = {
      todos: lista.length,
      pd: 0,
      desligamento: 0,
      admissao: 0,
      exames: exames.length,
      examesAbertos: 0,
      emails: emailsMonitorados.length,
      emailsMonitorando: 0,
    };
    for (const it of lista) {
      const f = filaDoProcesso(it);
      c[f] += 1;
    }
    for (const ex of exames) {
      if (['solicitar', 'encaminhado', 'agendado', 'faltou'].includes(ex.status)) {
        c.examesAbertos += 1;
      }
    }
    for (const em of emailsMonitorados) {
      if (em.monitorando) c.emailsMonitorando += 1;
    }
    return c;
  }, [lista, exames, emailsMonitorados]);

  const filtrados = ordenarPorUrgencia(
    lista.filter((item) => {
      if (resultadoAssunto && !resultadoAssunto.ids.includes(item.id)) {
        return false;
      }
      if (filaAtiva !== 'todos' && filaAtiva !== 'exames' && filaAtiva !== 'emails' && filaDoProcesso(item) !== filaAtiva) {
        return false;
      }
      if (filtroCliente !== 'todos' && String(item.empresa_nome || '').trim() !== filtroCliente) {
        return false;
      }
      if (filtroFluxo !== 'todos' && categoriaProcesso(item.tipo_contratacao) !== filtroFluxo) {
        return false;
      }
      const temRes = Boolean(String(item.ressalva_pos_homologacao || '').trim());
      const encerrado = item.status === 'homologado' || item.status === 'remoto';
      if (abaLista === 'atencao') {
        if (item.status === 'cancelado' || (encerrado && !temRes)) return false;
      } else if (abaLista === 'concluidas') {
        if (!encerrado || temRes) return false;
      }
      if (!qBusca) return true;
      return normalizarTexto([item.candidato_nome, item.cpf, item.empresa_nome, item.cargo, item.cidade, item.matricula].join(' ')).includes(qBusca);
    }),
  );

  const emailsFiltrados = emailsMonitorados.filter((em) => {
    if (categoriaEmailFiltro !== 'todas' && em.categoria !== categoriaEmailFiltro) return false;
    if (!qBusca) return true;
    return normalizarTexto([em.assunto, em.remetente, em.empresa_nome, em.trecho].join(' ')).includes(qBusca);
  });

  const examesFiltrados = ordenarExamesPorUrgencia(
    exames.filter((ex) => {
      if (filtroCliente !== 'todos' && String(ex.empresa_nome || '').trim() !== filtroCliente) return false;
      if (!qBusca) return true;
      return normalizarTexto([ex.colaborador_nome, ex.cpf, ex.empresa_nome, ex.clinica_nome, ex.tipo_exame].join(' ')).includes(qBusca);
    }),
  );

  const exameSelecionado = exameSelecionadoId ? exames.find((x) => x.id === exameSelecionadoId) || null : null;

  function abrirGaveta(id, aba = 'checklist') {
    setExameSelecionadoId(null);
    setSelecionadoId(id);
    setAbaDetalhe(aba);
    setStatusMenuId(null);
  }

  function limparFiltros({ focarAssunto = false } = {}) {
    setBusca('');
    setAbaLista('todas');
    setFilaAtiva('todos');
    setCategoriaEmailFiltro('todas');
    setFiltroCliente('todos');
    setFiltroFluxo('todos');
    setFiltroAssunto('');
    setResultadoAssunto(null);
    setEmailsNaoExtraidos([]);
    if (!consultandoEmail) setBuscaProgresso(null);
    if (focarAssunto) {
      setPainelSyncAberto(true);
      setTimeout(() => assuntoInputRef.current?.focus(), 0);
    }
  }

  const temFiltroAtivo = Boolean(
    busca.trim() ||
      abaLista !== 'todas' ||
      filaAtiva !== 'todos' ||
      categoriaEmailFiltro !== 'todas' ||
      filtroCliente !== 'todos' ||
      filtroFluxo !== 'todos' ||
      filtroAssunto.trim() ||
      resultadoAssunto ||
      (!consultandoEmail && buscaProgresso),
  );

  const exibirPainelSync = painelSyncAberto || consultandoEmail || Boolean(buscaProgresso) || avisoOutlook;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Homologações"
        description="Acompanhamento de documentos e prazos."
        actions={
          <div className="flex items-center gap-2">
            {filaAtiva === 'exames' ? (
              <Button onClick={() => setModalNovoExame(true)}>
                <Plus className="h-4 w-4" />
                Novo exame
              </Button>
            ) : (
              <Button
                onClick={() => {
                  setPainelSyncAberto((v) => {
                    const proximo = !v;
                    if (proximo) setTimeout(() => assuntoInputRef.current?.focus(), 0);
                    return proximo;
                  });
                }}
              >
                <Sparkles className={`h-4 w-4 ${consultandoEmail ? 'animate-spin' : ''}`} />
                {consultandoEmail ? 'Sincronizando...' : 'Sincronizar E-mails'}
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                setRascunhosSetor({});
                setModalSetores(true);
              }}
            >
              <Users className="h-4 w-4" />
              Cobrar Setores
              {cobrancasPorSetor.length > 0 && (
                <span className="ml-0.5 rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-ink tabular-nums">
                  {cobrancasPorSetor.reduce((acc, s) => acc + s.totalItens, 0)}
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
                <div className="absolute right-0 top-full z-40 mt-1.5 w-72 overflow-hidden rounded-xl border border-line bg-white shadow-xl">
                  <div className="p-1.5 text-sm">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuMaisAberto(false);
                        setModalNovo(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink hover:bg-slate-50"
                    >
                      <Plus className="h-4 w-4 text-slate-500" />
                      Novo cadastro manual
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuMaisAberto(false);
                        setModalNovoExame(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink hover:bg-slate-50"
                    >
                      <Stethoscope className="h-4 w-4 text-sky-600" />
                      Novo exame ASO
                    </button>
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
                      disabled={enviandoBoletim}
                      onClick={() => {
                        setMenuMaisAberto(false);
                        dispararBoletimWhatsApp();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink hover:bg-slate-50 disabled:opacity-60"
                    >
                      <MessageCircle className="h-4 w-4 text-emerald-600" />
                      {enviandoBoletim ? 'Enviando boletim...' : 'Enviar boletim agora'}
                    </button>
                    <div className="my-1 border-t border-line-soft" />
                    <button
                      type="button"
                      onClick={() => {
                        setMenuMaisAberto(false);
                        exportarCsv();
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
                        exportarPdf();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink hover:bg-slate-50"
                    >
                      <FileDown className="h-4 w-4 text-slate-500" />
                      Exportar PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuMaisAberto(false);
                        setModalGuiaLegal(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink hover:bg-slate-50"
                    >
                      <Scale className="h-4 w-4 text-slate-500" />
                      Base Legal (CLT / NR-7)
                    </button>
                  </div>
                  <div className="border-t border-line-soft bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600">
                    <div className="flex items-center gap-1.5 font-medium text-emerald-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Auto-sync Seg–Sáb 08h e 14h
                    </div>
                    {syncLogs.length > 0 && (
                      <p className="mt-0.5 text-slate-500">
                        Último: {formatarDataHoraCurta(syncLogs[0].executado_em)}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        }
      />

      {/* Popover / card retrátil de sincronização IMAP */}
      {exibirPainelSync && (
      <div className="rounded-xl border border-line bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1">
            <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              ref={assuntoInputRef}
              type="text"
              value={filtroAssunto}
              onChange={(e) => setFiltroAssunto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !consultandoEmail) consultarEmailsOutlook();
              }}
              placeholder="Assunto ou colaborador (deixe vazio para todos)..."
              className="h-9 w-full rounded-lg border border-line bg-white pl-9 pr-8 text-sm text-ink"
            />
            {filtroAssunto && (
              <button
                type="button"
                onClick={() => {
                  setFiltroAssunto('');
                  setResultadoAssunto(null);
                }}
                className="absolute right-2.5 top-2.5 rounded text-slate-400 hover:text-ink"
                title="Limpar filtro"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <select
            value={atalhoAtivo || 'custom'}
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'custom') {
                setAtalhoAtivo('');
                setMostrarOpcoesEmail(true);
              } else {
                aplicarAtalho(val);
              }
            }}
            className="h-9 rounded-lg border border-line bg-white px-3 text-xs text-ink"
            aria-label="Período de busca"
          >
            <option value="7d">Últimos 7 dias</option>
            <option value="15d">Últimos 15 dias</option>
            <option value="30d">Últimos 30 dias</option>
            <option value="mes_atual">Mês atual</option>
            <option value="custom">Personalizado</option>
          </select>

          <Button size="sm" onClick={consultarEmailsOutlook} disabled={consultandoEmail}>
            <Sparkles className={`h-3.5 w-3.5 ${consultandoEmail ? 'animate-spin' : ''}`} />
            {consultandoEmail ? 'Buscando...' : 'Buscar'}
          </Button>

          <button
            type="button"
            onClick={() => setMostrarOpcoesEmail((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-ink"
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
              title="Fechar"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {mostrarOpcoesEmail && (
          <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-line-soft pt-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">Data inicial</label>
              <input
                type="text"
                maxLength={10}
                value={startDateBr}
                onChange={(e) => {
                  setStartDateBr(mascaraDataBr(e.target.value));
                  setAtalhoAtivo('');
                }}
                placeholder="DD/MM/AAAA"
                className="h-8 w-32 rounded-lg border border-line bg-white px-2.5 text-xs text-ink tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">Data final</label>
              <input
                type="text"
                maxLength={10}
                value={endDateBr}
                onChange={(e) => {
                  setEndDateBr(mascaraDataBr(e.target.value));
                  setAtalhoAtivo('');
                }}
                placeholder="DD/MM/AAAA"
                className="h-8 w-32 rounded-lg border border-line bg-white px-2.5 text-xs text-ink tabular-nums"
              />
            </div>
            <div className="min-w-[240px] flex-1 max-w-sm">
              <label className="mb-1 block text-[11px] font-medium text-slate-600">Caixa de e-mail (IMAP)</label>
              <input
                type="email"
                value={caixaEmail}
                onChange={(e) => setCaixaEmail(e.target.value)}
                placeholder="vanessa.freitas@tarhgetfortaleza.com.br"
                className="h-8 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
              />
            </div>
            {syncLogs.length > 0 && (
              <span className="pb-1.5 text-[11px] text-slate-500">
                Auto-sync: <strong className="text-slate-700">{formatarDataHoraCurta(syncLogs[0].executado_em)}</strong>
              </span>
            )}
            <label className="flex w-full cursor-pointer items-center gap-2 pt-1 text-[11px] text-slate-600">
              <input
                type="checkbox"
                checked={forcarReanalise}
                onChange={(e) => setForcarReanalise(e.target.checked)}
                className="rounded border-line"
              />
              Reanalisar conversas já sincronizadas (ignora cache)
            </label>
          </div>
        )}

        {/* Sinalizador de progresso ao vivo (SSE) */}
        {buscaProgresso && (
          <div
            className={`mt-3 rounded-xl border p-4 shadow-sm transition-all ${
              buscaProgresso.etapa === 'erro'
                ? 'border-rose-200 bg-rose-50/70'
                : buscaProgresso.etapa === 'concluido'
                  ? 'border-emerald-200 bg-gradient-to-r from-emerald-50/90 to-white'
                  : 'border-sky-200 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {buscaProgresso.etapa === 'erro' ? (
                  <AlertTriangle className="h-5 w-5 text-rose-600" />
                ) : buscaProgresso.etapa === 'concluido' ? (
                  <ShieldCheck className="h-5 w-5 text-emerald-600" />
                ) : (
                  <span className="relative flex h-3 w-3">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-400" />
                  </span>
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                        buscaProgresso.etapa === 'erro'
                          ? 'bg-rose-100 text-rose-700'
                          : buscaProgresso.etapa === 'concluido'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                      }`}
                    >
                      {buscaProgresso.etapa === 'erro'
                        ? 'Erro'
                        : buscaProgresso.etapa === 'concluido'
                          ? 'Concluído'
                          : 'Ao vivo'}
                    </span>
                    <h4
                      className={`text-sm font-semibold ${
                        buscaProgresso.etapa === 'erro'
                          ? 'text-rose-900'
                          : buscaProgresso.etapa === 'concluido'
                            ? 'text-emerald-950'
                            : 'text-white'
                      }`}
                    >
                      {buscaProgresso.titulo}
                    </h4>
                  </div>
                  <p
                    className={`mt-0.5 text-xs ${
                      buscaProgresso.etapa === 'erro'
                        ? 'text-rose-700'
                        : buscaProgresso.etapa === 'concluido'
                          ? 'text-emerald-800'
                          : 'text-slate-300'
                    }`}
                  >
                    {buscaProgresso.detalhe}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span
                  className={`text-lg font-bold tabular-nums ${
                    buscaProgresso.etapa === 'erro'
                      ? 'text-rose-700'
                      : buscaProgresso.etapa === 'concluido'
                        ? 'text-emerald-700'
                        : 'text-emerald-300'
                  }`}
                >
                  {buscaProgresso.progresso || 0}%
                </span>
                {!consultandoEmail && (
                  <button
                    type="button"
                    onClick={() => setBuscaProgresso(null)}
                    className={`rounded-md p-1 transition-colors ${
                      buscaProgresso.etapa === 'concluido'
                        ? 'text-emerald-700 hover:bg-emerald-100'
                        : 'text-rose-700 hover:bg-rose-100'
                    }`}
                    title="Fechar painel de progresso"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Barra de progresso */}
            {buscaProgresso.etapa !== 'erro' && (
              <div className="mt-3 space-y-3">
                <div
                  className={`h-2 w-full overflow-hidden rounded-full ${
                    buscaProgresso.etapa === 'concluido' ? 'bg-emerald-100' : 'bg-slate-700'
                  }`}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-500 ease-out ${
                      buscaProgresso.etapa === 'concluido'
                        ? 'bg-emerald-500'
                        : 'bg-gradient-to-r from-emerald-400 via-sky-400 to-emerald-300'
                    }`}
                    style={{ width: `${Math.max(4, buscaProgresso.progresso || 0)}%` }}
                  />
                </div>

                {/* Stepper + Métricas */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: 'conectando', label: '1. Conexão IMAP', min: 5 },
                      { id: 'baixando', label: '2. Varredura do Período', min: 20 },
                      { id: 'analisando_ia', label: '3. Leitura IA', min: 52 },
                      { id: 'concluido', label: '4. Conferência Legal', min: 100 },
                    ].map((st) => {
                      const atingido = (buscaProgresso.progresso || 0) >= st.min;
                      return (
                        <span
                          key={st.id}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                            atingido
                              ? buscaProgresso.etapa === 'concluido'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-emerald-500/20 text-emerald-200'
                              : buscaProgresso.etapa === 'concluido'
                                ? 'bg-slate-100 text-slate-500'
                                : 'bg-slate-700/70 text-slate-400'
                          }`}
                        >
                          {atingido ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Loader2 className="h-3 w-3 animate-spin opacity-60" />
                          )}
                          {st.label}
                        </span>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 tabular-nums ${
                        buscaProgresso.etapa === 'concluido'
                          ? 'bg-white text-slate-700 border border-emerald-200'
                          : 'bg-slate-700/80 text-slate-200'
                      }`}
                    >
                      No período: <strong>{buscaProgresso.totalPeriodo ?? 0}</strong>
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 tabular-nums ${
                        buscaProgresso.etapa === 'concluido'
                          ? 'bg-white text-slate-700 border border-emerald-200'
                          : 'bg-slate-700/80 text-slate-200'
                      }`}
                    >
                      Relevantes RH: <strong>{buscaProgresso.relevantes ?? 0}</strong>
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 tabular-nums ${
                        buscaProgresso.etapa === 'concluido'
                          ? 'bg-white text-slate-700 border border-emerald-200'
                          : 'bg-slate-700/80 text-slate-200'
                      }`}
                    >
                      Analisados:{' '}
                      <strong>
                        {buscaProgresso.analisados ?? 0}/{buscaProgresso.totalAnalisar ?? 0}
                      </strong>
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 tabular-nums ${
                        buscaProgresso.etapa === 'concluido'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-500/25 text-emerald-200'
                      }`}
                    >
                      Candidatos: <strong>{buscaProgresso.candidatosEncontrados ?? 0}</strong>
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {avisoOutlook && (
          <div className="mt-3 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">Configurar senha IMAP no Supabase</p>
              <p className="mt-0.5">
                Cadastre o Secret <code className="rounded bg-amber-100 px-1">IMAP_PASS</code> em{' '}
                <strong>Edge Functions &gt; Secrets</strong>. Enquanto isso, use <strong>Mais → Colar texto de e-mail</strong>.
              </p>
            </div>
          </div>
        )}
      </div>
      )}

      {/* Radar do Dia + Resumo Diretoria */}
      {!carregando && (lista.length > 0 || exames.length > 0 || emailsMonitorados.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-soft bg-slate-50/70 px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${contagens.urgentes > 0 ? 'bg-rose-500' : 'bg-emerald-500'}`} />
              CLT crítico: <strong className="text-ink tabular-nums">{contagens.urgentes}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              Hoje/Amanhã: <strong className="text-ink tabular-nums">{hojeAmanha.length}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Stethoscope className="h-3.5 w-3.5 text-sky-500" />
              ASOs abertos: <strong className="text-ink tabular-nums">{contagensFila.examesAbertos}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Bell className="h-3.5 w-3.5 text-slate-400" />
              Monitorando: <strong className="text-ink tabular-nums">{contagensFila.emailsMonitorando}</strong>
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={abrirModalDiretoria}>
            <BarChart3 className="h-3.5 w-3.5 text-brand-700" />
            Resumo Diretoria
          </Button>
        </div>
      )}

      {/* Lembrete sutil de hoje / amanhã */}
      {hojeAmanha.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <Calendar className="h-3.5 w-3.5 text-slate-400" />
            Hoje / Amanhã:
          </span>
          {hojeAmanha.map((ph) => {
            const isRem = ph.status === 'remoto' || /teams|online|remot/i.test(ph.local_homologacao || '');
            return (
              <button
                key={ph.id}
                type="button"
                onClick={() => abrirGaveta(ph.id, 'checklist')}
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-ink transition-colors hover:bg-slate-200/70"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${ph.diasAte === 0 ? 'bg-rose-500' : 'bg-amber-500'}`} />
                <span className="font-medium">{ph.candidato_nome}</span>
                <span className="text-slate-500">{isRem ? 'Teams' : ph.local_homologacao || 'Presencial'}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Filas discretas */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { id: 'todos', label: 'Todos', count: contagensFila.todos },
          { id: 'pd', label: 'PD', count: contagensFila.pd },
          { id: 'desligamento', label: 'Desligamentos', count: contagensFila.desligamento },
          {
            id: 'exames',
            label: 'Exames (ASO)',
            count: contagensFila.exames,
            alerta: contagensFila.examesAbertos > 0,
          },
          { id: 'admissao', label: 'Admissões', count: contagensFila.admissao },
          {
            id: 'emails',
            label: 'E-mails',
            count: contagensFila.emails,
            alerta: contagensFila.emailsMonitorando > 0,
          },
        ].map((f) => {
          const ativa = filaAtiva === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFilaAtiva(f.id);
                setResultadoAssunto(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                ativa
                  ? 'bg-ink text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-ink'
              }`}
            >
              {f.alerta && !ativa && <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />}
              <span>{f.label}</span>
              <span className={`tabular-nums ${ativa ? 'text-slate-300' : 'text-slate-400'}`}>
                {f.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Triagem de e-mails relevantes sem extração automática */}
      {emailsNaoExtraidos.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/50">
          <div className="flex items-center justify-between gap-3 px-4 py-2.5">
            <button
              type="button"
              onClick={() => setTriagemAberta((v) => !v)}
              className="flex items-center gap-2 text-left text-xs font-semibold text-amber-900"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                E-mails relevantes sem extração automática ({emailsNaoExtraidos.length})
              </span>
              <span className="font-normal text-amber-700">
                {triagemAberta ? '· recolher' : '· expandir'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setEmailsNaoExtraidos([])}
              className="rounded p-1 text-amber-700 hover:bg-amber-100"
              title="Dispensar todos"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {triagemAberta && (
            <ul className="divide-y divide-amber-200/70 border-t border-amber-200/70 bg-white/80 rounded-b-xl">
              {emailsNaoExtraidos.map((em, idx) => {
                const dtMatch = /(\d{2})\/(\d{2})\/(\d{4})/.exec(em.assunto || '');
                const dtIso = dtMatch ? `${dtMatch[3]}-${dtMatch[2]}-${dtMatch[1]}` : '';
                return (
                  <li key={`${em.assunto}-${idx}`} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-xs">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-medium text-ink">{em.assunto || 'Sem assunto'}</p>
                      <p className="text-[11px] text-slate-500">
                        {[em.remetente || null, em.data ? formatarDataHoraCurta(em.data) || em.data : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {Array.isArray(em.anexos) && em.anexos.length > 0 && (
                        <p className="text-[11px] text-slate-600">
                          Anexos: {em.anexos.join(', ')}
                        </p>
                      )}
                      {em.trecho && (
                        <p className="line-clamp-2 whitespace-pre-line text-[11px] text-slate-500">
                          {em.trecho}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setTextoEmail(
                            `Assunto: ${em.assunto || ''}\n${
                              em.anexos?.length ? `Anexos: ${em.anexos.join(', ')}\n` : ''
                            }\n${em.trecho || ''}`,
                          );
                          setModalTexto(true);
                        }}
                      >
                        <ClipboardPaste className="h-3.5 w-3.5" />
                        Colar / analisar
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setNovoForm({
                            ...candidatoEmBranco(),
                            data_desligamento: dtIso,
                            observacoes: em.assunto || '',
                          });
                          setModalNovo(true);
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Cadastrar manual
                      </Button>
                      <button
                        type="button"
                        onClick={() =>
                          setEmailsNaoExtraidos((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
                        title="Dispensar"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Lista minimalista com 3 abas underline */}
      <Panel bodyClassName="p-0">
        {filaAtiva === 'emails' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'todas', label: 'Todas' },
                  ...CATEGORIAS_ASSUNTO,
                ].map((cat) => {
                  const ativa = categoriaEmailFiltro === cat.id;
                  const qtd = cat.id === 'todas'
                    ? emailsMonitorados.length
                    : emailsMonitorados.filter((e) => e.categoria === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoriaEmailFiltro(cat.id)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        ativa
                          ? 'bg-ink text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                      }`}
                    >
                      {cat.label} <span className="tabular-nums opacity-70">{qtd}</span>
                    </button>
                  );
                })}
              </div>
              <div className="relative w-52 sm:w-64">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Filtrar assunto ou remetente..."
                  className="h-8 w-full rounded-lg border border-transparent bg-slate-100/80 pl-8 pr-7 text-xs text-ink placeholder:text-slate-400 focus:border-line focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {emailsFiltrados.length === 0 ? (
              <div className="p-8 text-sm text-slate-500">
                Nenhum e-mail classificado nesta categoria ainda. Clique em <strong>Sincronizar E-mails</strong> para atualizar.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line-soft text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-5 py-2.5">Assunto &amp; Categoria</th>
                      <th className="px-5 py-2.5">Data / Anexos</th>
                      <th className="px-5 py-2.5">Monitorar</th>
                      <th className="px-5 py-2.5 text-right"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-soft">
                    {emailsFiltrados.map((em) => {
                      const cat = CATEGORIAS_ASSUNTO.find((c) => c.id === em.categoria) || CATEGORIAS_ASSUNTO[CATEGORIAS_ASSUNTO.length - 1];
                      const anexosArr = Array.isArray(em.anexos) ? em.anexos : [];
                      const dtMatch = /(\d{2})\/(\d{2})\/(\d{4})/.exec(em.assunto || '');
                      const dtIso = dtMatch ? `${dtMatch[3]}-${dtMatch[2]}-${dtMatch[1]}` : '';
                      return (
                        <tr key={em.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 align-middle">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${cat.badgeClass}`}>
                                {cat.label}
                              </span>
                              <span className="font-medium text-ink">{em.assunto}</span>
                              {em.total_extraidos > 0 && (
                                <span className="text-[11px] text-emerald-700">
                                  · {em.total_extraidos} extraído(s)
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-xs text-slate-500 max-w-xl">
                              {[em.empresa_nome || null, em.remetente || null].filter(Boolean).join(' · ') || '—'}
                            </p>
                          </td>
                          <td className="px-5 py-3 align-middle text-xs text-slate-500 tabular-nums">
                            <div>{em.ultima_data ? formatarDataHoraCurta(em.ultima_data) : '—'}</div>
                            {anexosArr.length > 0 && (
                              <div className="mt-0.5 text-[11px] text-slate-400">
                                {anexosArr.length} anexo(s)
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-3 align-middle">
                            <button
                              type="button"
                              onClick={() => alternarMonitoramentoEmail(em)}
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition-colors ${
                                em.monitorando
                                  ? 'bg-emerald-50 text-emerald-700 ring-emerald-200 hover:bg-emerald-100'
                                  : 'bg-slate-100 text-slate-500 ring-slate-200 hover:bg-slate-200/70'
                              }`}
                              title={em.monitorando ? 'Clique para parar de monitorar nas próximas leituras' : 'Clique para voltar a monitorar'}
                            >
                              {em.monitorando ? <Bell className="h-3 w-3" /> : <BellOff className="h-3 w-3" />}
                              {em.monitorando ? 'ON' : 'OFF'}
                            </button>
                          </td>
                          <td className="px-5 py-3 text-right align-middle">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setTextoEmail(`Assunto: ${em.assunto || ''}\n${anexosArr.length ? `Anexos: ${anexosArr.join(', ')}\n` : ''}\n${em.trecho || ''}`);
                                  setModalTexto(true);
                                }}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
                                title="Reanalisar texto com IA"
                              >
                                <ClipboardPaste className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setNovoForm({
                                    ...candidatoEmBranco(),
                                    empresa_nome: em.empresa_nome || '',
                                    data_desligamento: dtIso,
                                    observacoes: em.assunto || '',
                                  });
                                  setModalNovo(true);
                                }}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
                                title="Cadastrar manual"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removerEmailMonitorado(em)}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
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
          </>
        ) : filaAtiva === 'exames' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-2.5">
              <span className="inline-flex items-center gap-2 text-sm font-medium text-ink">
                <Stethoscope className="h-4 w-4 text-sky-600" />
                Exames Médicos (ASO)
                <span className="text-xs font-normal text-slate-400 tabular-nums">
                  {examesFiltrados.length}
                </span>
              </span>
              <div className="flex items-center gap-2">
                <div className="relative w-52 sm:w-64">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Buscar colaborador, clínica ou CPF..."
                    className="h-8 w-full rounded-lg border border-transparent bg-slate-100/80 pl-8 pr-7 text-xs text-ink placeholder:text-slate-400 focus:border-line focus:bg-white focus:outline-none"
                  />
                  {busca && (
                    <button
                      type="button"
                      onClick={() => setBusca('')}
                      className="absolute right-2 top-2 rounded text-slate-400 hover:text-ink"
                      title="Limpar busca"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <Button size="sm" variant="secondary" onClick={() => setModalNovoExame(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  Novo
                </Button>
              </div>
            </div>

            {carregando ? (
              <p className="p-8 text-sm text-slate-400">Carregando...</p>
            ) : examesFiltrados.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 p-8 text-sm text-slate-500">
                <span>Nenhum exame médico (ASO) registrado nesta visualização.</span>
                <Button size="sm" variant="secondary" onClick={() => setModalNovoExame(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  Cadastrar exame
                </Button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line-soft text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-5 py-2.5">Colaborador</th>
                      <th className="px-5 py-2.5">Clínica &amp; Data</th>
                      <th className="px-5 py-2.5">Situação</th>
                      <th className="px-5 py-2.5 text-right"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-soft">
                    {examesFiltrados.map((ex) => {
                      const st = STATUS_EXAME.find((s) => s.id === ex.status) || STATUS_EXAME[0];
                      const menuAberto = statusExameMenuId === ex.id;
                      const dataFmt = ex.status === 'realizado' && ex.data_realizacao
                        ? formatarDataBr(ex.data_realizacao)
                        : ex.data_agendamento
                          ? `${formatarDataBr(ex.data_agendamento)}${ex.horario ? ` · ${ex.horario}` : ''}`
                          : 'A agendar';
                      return (
                        <tr
                          key={ex.id}
                          onClick={() => {
                            setSelecionadoId(null);
                            setExameSelecionadoId(ex.id);
                          }}
                          className={`group cursor-pointer transition-colors ${
                            exameSelecionadoId === ex.id ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <td className="px-5 py-3.5 align-middle">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-ink">{ex.colaborador_nome}</span>
                              {ex.resultado && (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
                                  {ex.resultado}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {[ex.empresa_nome || null, ex.tipo_exame].filter(Boolean).join(' · ')}
                            </p>
                          </td>
                          <td className="px-5 py-3.5 align-middle">
                            <div className={`text-xs tabular-nums ${ex.data_agendamento || ex.data_realizacao ? 'text-slate-700' : 'text-slate-400'}`}>
                              {dataFmt}
                            </div>
                            {ex.clinica_nome && (
                              <div className="mt-0.5 truncate text-[11px] text-slate-500 max-w-[220px]">
                                {ex.clinica_nome}
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-3.5 align-middle">
                            <div className="relative inline-block" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => setStatusExameMenuId(menuAberto ? null : ex.id)}
                                className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-inset ring-line transition-colors hover:bg-slate-50"
                                aria-haspopup="menu"
                                aria-expanded={menuAberto}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                                {st.label}
                              </button>
                              {menuAberto && (
                                <div className="absolute left-0 top-full z-30 mt-1 w-40 overflow-hidden rounded-lg border border-line bg-white p-1 shadow-lg">
                                  {STATUS_EXAME.map((opt) => (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => {
                                        setStatusExameMenuId(null);
                                        salvarExameEditado({ ...ex, status: opt.id });
                                      }}
                                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                                    >
                                      <span className={`h-1.5 w-1.5 rounded-full ${opt.dot}`} />
                                      {opt.label}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-right align-middle" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => copiarWhatsAppExame(ex)}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
                                title="Copiar lembrete WhatsApp"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => abrirModalEmailExame(ex)}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
                                title="Enviar e-mail"
                              >
                                <Send className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelecionadoId(null);
                                  setExameSelecionadoId(ex.id);
                                }}
                                className="rounded-md p-1 text-slate-300 group-hover:text-slate-500"
                                title="Abrir detalhes"
                              >
                                <ChevronRight className="h-4 w-4" />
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
          </>
        ) : (
        <>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5">
          <div className="flex items-center gap-6" role="tablist" aria-label="Filtrar homologações">
            {[
              { id: 'atencao', label: 'Atenção', count: contagens.atencao, alerta: contagens.urgentes > 0 },
              { id: 'concluidas', label: 'Concluídas', count: contagens.concluidas },
              { id: 'todas', label: 'Todas', count: contagens.todas },
            ].map((tab) => {
              const ativa = abaLista === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={ativa}
                  onClick={() => {
                    setAbaLista(tab.id);
                    setResultadoAssunto(null);
                  }}
                  className={`relative inline-flex items-center gap-1.5 py-3.5 text-sm font-medium transition-colors ${
                    ativa ? 'text-ink' : 'text-slate-400 hover:text-slate-700'
                  }`}
                >
                  {tab.alerta && <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />}
                  <span>{tab.label}</span>
                  <span className={`text-xs tabular-nums ${ativa ? 'text-slate-500' : 'text-slate-400'}`}>
                    {tab.count}
                  </span>
                  {ativa && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-ink" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 py-2">
            {empresasDisponiveis.length > 1 && (
              <select
                value={filtroCliente}
                onChange={(e) => setFiltroCliente(e.target.value)}
                className="h-8 max-w-[180px] rounded-lg border border-line bg-white px-2 text-xs text-slate-600"
                aria-label="Filtrar por cliente"
              >
                <option value="todos">Todos os clientes</option>
                {empresasDisponiveis.map((emp) => (
                  <option key={emp} value={emp}>{emp}</option>
                ))}
              </select>
            )}
            {temAdmissao && (
              <select
                value={filtroFluxo}
                onChange={(e) => setFiltroFluxo(e.target.value)}
                className="h-8 rounded-lg border border-line bg-white px-2 text-xs text-slate-600"
              >
                <option value="todos">Todos</option>
                <option value="homologacao">Homologações</option>
                <option value="admissao">Admissões</option>
              </select>
            )}
            <div className="relative w-52 sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar nome, empresa ou CPF..."
                className="h-8 w-full rounded-lg border border-transparent bg-slate-100/80 pl-8 pr-7 text-xs text-ink placeholder:text-slate-400 focus:border-line focus:bg-white focus:outline-none"
              />
              {busca && (
                <button
                  type="button"
                  onClick={() => setBusca('')}
                  className="absolute right-2 top-2 rounded text-slate-400 hover:text-ink"
                  title="Limpar busca"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {temFiltroAtivo && (
              <button
                type="button"
                onClick={() => limparFiltros()}
                className="text-xs font-medium text-slate-500 hover:text-ink"
              >
                Limpar
              </button>
            )}
          </div>
        </div>

        {resultadoAssunto && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 bg-sky-50/70 px-5 py-2 text-xs text-sky-900">
            <span>
              Filtrado pelo e-mail: <strong>&quot;{resultadoAssunto.termo}&quot;</strong> ({filtrados.length})
            </span>
            <button
              type="button"
              onClick={() => limparFiltros({ focarAssunto: true })}
              className="font-semibold text-sky-800 hover:underline"
            >
              Limpar e ver todas
            </button>
          </div>
        )}

        {carregando ? (
          <p className="p-8 text-sm text-slate-400">Carregando...</p>
        ) : filtrados.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 p-8 text-sm text-slate-500">
            <span>
              {resultadoAssunto
                ? `Nenhum resultado para "${resultadoAssunto.termo}".`
                : 'Nenhum registro nesta visualização.'}
            </span>
            {temFiltroAtivo && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => limparFiltros({ focarAssunto: true })}
              >
                Limpar filtros
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line-soft text-[11px] font-medium uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-2.5">Colaborador</th>
                  <th className="px-5 py-2.5">Homologação</th>
                  <th className="px-5 py-2.5">Situação</th>
                  <th className="px-5 py-2.5 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {filtrados.map((item) => {
                  const conf = confrontarDocumentosLegais(item.documentos_entregues, item.tipo_contratacao, item);
                  const prazoClt = calcularPrazoClt10Dias(item);
                  const statusCob = avaliarStatusCobranca(item, cobrancas);
                  const feita = item.status === 'homologado';
                  const remoto = item.status === 'remoto';
                  const cancelado = item.status === 'cancelado';
                  const pendenteStatus = !feita && !remoto && !cancelado;
                  const temRessalva = Boolean(String(item.ressalva_pos_homologacao || '').trim());
                  const tipoCurto = String(item.tipo_contratacao || '').replace(/^Homologação \((.*)\)$/, '$1');
                  const menuAberto = statusMenuId === item.id;
                  const statusDot = feita
                    ? 'bg-emerald-500'
                    : remoto
                      ? 'bg-indigo-500'
                      : cancelado
                        ? 'bg-slate-400'
                        : 'bg-amber-500';
                  const statusTexto = feita
                    ? 'Feita'
                    : remoto
                      ? 'Remota'
                      : cancelado
                        ? 'Cancelado'
                        : 'Pendente';

                  return (
                    <tr
                      key={item.id}
                      onClick={() => abrirGaveta(item.id, 'checklist')}
                      className={`group cursor-pointer transition-colors ${
                        selecionadoId === item.id ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      {/* Colaborador */}
                      <td className="px-5 py-3.5 align-middle">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-ink">{item.candidato_nome}</span>
                          {temRessalva && (
                            <span
                              className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200"
                              title={item.ressalva_pos_homologacao}
                            >
                              Ressalva
                            </span>
                          )}
                          {statusCob.precisaFollowUp && (
                            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
                              Follow-up +24h
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {[item.empresa_nome || null, tipoCurto || null].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </td>

                      {/* Data como texto limpo */}
                      <td className="px-5 py-3.5 align-middle">
                        <div className={`text-xs tabular-nums ${item.data_homologacao ? 'text-slate-700' : 'text-slate-400'}`}>
                          {item.data_homologacao ? formatarDataBr(item.data_homologacao) : 'A agendar'}
                        </div>
                        {prazoClt && !prazoClt.encerrado && (prazoClt.vencido || prazoClt.urgente) && (
                          <div className={`mt-0.5 text-[11px] font-medium ${prazoClt.vencido ? 'text-rose-600' : 'text-amber-700'}`}>
                            {prazoClt.vencido
                              ? 'CLT vencido'
                              : `CLT ${prazoClt.diasRestantesClt === 0 ? 'hoje' : `${prazoClt.diasRestantesClt}d`}`}
                          </div>
                        )}
                      </td>

                      {/* 1 pílula minimalista de status + contagem */}
                      <td className="px-5 py-3.5 align-middle">
                        <div className="flex items-center gap-2.5">
                          <div className="relative" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => setStatusMenuId(menuAberto ? null : item.id)}
                              className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-inset ring-line transition-colors hover:bg-slate-50"
                              aria-haspopup="menu"
                              aria-expanded={menuAberto}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${statusDot}`} />
                              {statusTexto}
                            </button>
                            {menuAberto && (
                              <div className="absolute left-0 top-full z-30 mt-1 w-36 overflow-hidden rounded-lg border border-line bg-white p-1 shadow-lg">
                                {[
                                  { val: conf.conforme ? 'apto' : 'pendente', label: 'Pendente', dot: 'bg-amber-500' },
                                  { val: 'homologado', label: 'Feita', dot: 'bg-emerald-500' },
                                  { val: 'remoto', label: 'Remota', dot: 'bg-indigo-500' },
                                ].map((opt) => (
                                  <button
                                    key={opt.label}
                                    type="button"
                                    onClick={() => {
                                      setStatusMenuId(null);
                                      atualizarItem(item, { status: opt.val });
                                    }}
                                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                                  >
                                    <span className={`h-1.5 w-1.5 rounded-full ${opt.dot}`} />
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <span
                            className={`text-xs tabular-nums ${
                              pendenteStatus && conf.faltantes.length > 0 ? 'font-medium text-rose-600' : 'text-slate-400'
                            }`}
                            title={`${conf.totalAtendidos} de ${conf.totalObrigatorios} documentos atendidos`}
                          >
                            {conf.totalAtendidos}/{conf.totalObrigatorios}
                          </span>
                        </div>
                      </td>

                      {/* Ação discreta: Cobrar em pendentes + seta para abrir gaveta */}
                      <td className="px-5 py-3.5 text-right align-middle" onClick={(e) => e.stopPropagation()}>
                        {pendenteStatus ? (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button size="sm" onClick={() => abrirModalEmail(item)}>
                              Cobrar
                            </Button>
                            <button
                              type="button"
                              onClick={() => abrirGaveta(item.id, 'checklist')}
                              className="rounded-md p-1 text-slate-300 transition-colors hover:bg-slate-100 hover:text-ink group-hover:text-slate-500"
                              title="Abrir detalhes"
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => abrirModalEmail(item)}
                              className="rounded-md p-1.5 text-slate-400 opacity-0 transition-opacity hover:bg-slate-100 hover:text-ink group-hover:opacity-100"
                              title="Enviar e-mail"
                            >
                              <Send className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => copiarCobranca(item)}
                              className="rounded-md p-1.5 text-slate-400 opacity-0 transition-opacity hover:bg-slate-100 hover:text-ink group-hover:opacity-100"
                              title="Copiar resumo WhatsApp"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => abrirGaveta(item.id, 'checklist')}
                              className="rounded-md p-1 text-slate-300 group-hover:text-slate-500"
                              title="Abrir detalhes"
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </>
        )}
      </Panel>

      {/* Gaveta Lateral (Drawer) */}
      {itemSelecionado && (() => {
        const item = itemSelecionado;
        const conf = confrontarDocumentosLegais(item.documentos_entregues, item.tipo_contratacao, item);
        const statusCob = avaliarStatusCobranca(item, cobrancas);
        const isHom = ehHomologacao(item.tipo_contratacao);
        const feita = item.status === 'homologado';
        const remoto = item.status === 'remoto';
        const cancelado = item.status === 'cancelado';
        const pendenteStatus = !feita && !remoto && !cancelado;
        const tipoCurto = String(item.tipo_contratacao || '').replace(/^Homologação \((.*)\)$/, '$1');
        const cpfFmt = formatarCpfLista(item.cpf);
        const { funcionario: funcCad, dadosFuncionario: dFunc } = cruzarComCadastro(item, funcionarios);

        return (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div
              className="fixed inset-0 bg-slate-950/25 backdrop-blur-[1px]"
              onClick={() => setSelecionadoId(null)}
            />
            <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
              {/* Cabeçalho fixo */}
              <div className="border-b border-line-soft px-6 pt-5 pb-0">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-semibold text-ink">{item.candidato_nome}</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {[item.empresa_nome || null, tipoCurto || null, cpfFmt ? `CPF ${cpfFmt}` : null]
                        .filter(Boolean)
                        .join(' · ') || 'Sem detalhes cadastrados'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelecionadoId(null)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
                    title="Fechar (Esc)"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  {cancelado ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => atualizarItem(item, { status: conf.conforme ? 'apto' : 'pendente' })}
                    >
                      Reabrir processo
                    </Button>
                  ) : (
                    <div className="inline-flex rounded-lg border border-line bg-slate-50 p-0.5">
                      <button
                        type="button"
                        onClick={() => atualizarItem(item, { status: conf.conforme ? 'apto' : 'pendente' })}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                          pendenteStatus ? 'bg-white text-ink shadow-sm' : 'text-slate-500 hover:text-ink'
                        }`}
                      >
                        Pendente
                      </button>
                      <button
                        type="button"
                        onClick={() => atualizarItem(item, { status: 'homologado' })}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                          feita ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-500 hover:text-ink'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Feita
                      </button>
                      <button
                        type="button"
                        onClick={() => atualizarItem(item, { status: 'remoto' })}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                          remoto ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-500 hover:text-ink'
                        }`}
                      >
                        <Laptop className="h-3.5 w-3.5" />
                        Remota
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5">
                    {pendenteStatus && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => abrirEncerramentoCascata(item, 'homologado')}
                        title="Concluir homologação e ações em 1 clique"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Concluir 1 clique
                      </Button>
                    )}
                    <Button size="sm" onClick={() => abrirModalEmail(item)}>
                      <Send className="h-3.5 w-3.5" />
                      E-mail
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => copiarCobranca(item)}>
                      <Copy className="h-3.5 w-3.5" />
                      WhatsApp
                    </Button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Remover ${item.candidato_nome}?`)) {
                          remover(item.id);
                          setSelecionadoId(null);
                        }
                      }}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Excluir registro"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* 3 Abas underline */}
                <div className="mt-4 flex items-center gap-6">
                  {[
                    { id: 'checklist', label: `Documentos (${conf.totalAtendidos}/${conf.totalObrigatorios})` },
                    { id: 'dados', label: 'Dados & Ativos' },
                    {
                      id: 'acoes',
                      label: `Cadastro & Histórico${statusCob.historico.length > 0 ? ` (${statusCob.historico.length})` : ''}`,
                    },
                  ].map((t) => {
                    const ativa = abaDetalhe === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setAbaDetalhe(t.id)}
                        className={`relative py-2.5 text-xs font-medium transition-colors ${
                          ativa ? 'text-ink' : 'text-slate-400 hover:text-slate-700'
                        }`}
                      >
                        {t.label}
                        {ativa && <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-ink" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Corpo rolável */}
              <div className="flex-1 overflow-y-auto px-6 py-5">
                {abaDetalhe === 'checklist' && (
                  <div className="space-y-4">
                    {item.ressalva_pos_homologacao && (
                      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        <span>{item.ressalva_pos_homologacao}</span>
                      </div>
                    )}

                    <ul className="divide-y divide-line-soft">
                      {conf.itens.map((doc) => (
                        <li key={doc.id} className="flex items-start gap-3 py-3">
                          <button
                            type="button"
                            onClick={() => toggleDocumento(item, doc.id)}
                            className={`mt-0.5 inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              doc.recebido
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100'
                                : doc.dispensado
                                  ? 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200 hover:bg-sky-100'
                                  : 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200 hover:bg-rose-100'
                            }`}
                          >
                            {doc.recebido ? '✓ OK' : doc.dispensado ? 'NR-7' : 'Pendente'}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-medium text-ink">{doc.label}</span>
                              {doc.statusConferencia === 'bloqueio' && (
                                <span className="text-[10px] font-semibold text-rose-600">
                                  · {isHom ? 'Bloqueia homologação' : 'Bloqueia início'}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">{doc.motivo}</p>
                            <p className="mt-0.5 text-[11px] text-slate-400">{doc.baseLegal}</p>
                          </div>
                        </li>
                      ))}
                    </ul>

                    {(item.data_admissao || item.observacoes || item.email_origem) && (
                      <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500 space-y-1">
                        {item.data_admissao && <p>Admissão: {formatarDataBr(item.data_admissao)}</p>}
                        {item.email_origem && <p>Origem: {item.email_origem}</p>}
                        {item.observacoes && <p>{item.observacoes}</p>}
                      </div>
                    )}
                  </div>
                )}

                {abaDetalhe === 'dados' && (
                  <PainelDetalhesHomologacao
                    key={item.id}
                    item={item}
                    onSalvar={atualizarItem}
                    extraAtivosAcoes={
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => abrirOuCriarExameDoProcesso(item)}
                        >
                          <Stethoscope className="h-3.5 w-3.5 text-sky-600" />
                          Agendar / ver Exame ASO
                        </Button>
                        {String(item.ativos_info || '').trim() && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => abrirModalDevolucaoEstoque(item)}
                            >
                              <Package className="h-3.5 w-3.5 text-emerald-600" />
                              Devolver ao Estoque
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={acaoIntegracaoId === `rev-${item.id}`}
                              onClick={() => gerarLogisticaReversa(item)}
                            >
                              <Truck className="h-3.5 w-3.5 text-indigo-600" />
                              Logística Reversa
                            </Button>
                          </>
                        )}
                      </>
                    }
                  />
                )}

                {abaDetalhe === 'acoes' && (
                  <div className="space-y-5">
                    <div className="rounded-xl border border-line p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <span className="text-xs font-semibold text-ink">Integração com Cadastros</span>
                        {funcCad && dFunc.desligado && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                            Desligado no cadastro
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {!item.funcionario_id && !funcCad ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={acaoIntegracaoId === `cad-${item.id}`}
                            onClick={() => vincularOuCadastrarFuncionario(item)}
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            Cadastrar em Funcionários
                          </Button>
                        ) : funcCad ? (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={acaoIntegracaoId === `sync-${item.id}`}
                              onClick={() => sincronizarDadosDoCadastro(item, funcCad)}
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              Puxar dados
                            </Button>
                            {(feita || remoto) && !dFunc.desligado && (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={acaoIntegracaoId === `desl-${item.id}`}
                                onClick={() => desligarNoCadastro(item, funcCad)}
                              >
                                <UserX className="h-3.5 w-3.5 text-rose-600" />
                                Marcar desligado
                              </Button>
                            )}
                          </>
                        ) : null}

                        {(item.funcionario_id || funcCad?.id) && (
                          <Link
                            to={`/documentos?func=${item.funcionario_id || funcCad.id}${
                              item.empresa_id || funcCad?.empresa_id
                                ? `&emp=${item.empresa_id || funcCad.empresa_id}`
                                : ''
                            }`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <FileText className="h-3.5 w-3.5 text-slate-500" />
                            Gerar documento
                          </Link>
                        )}
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-ink">
                        <History className="h-3.5 w-3.5 text-slate-400" />
                        Histórico de cobranças ({statusCob.historico.length})
                      </h3>
                      {statusCob.historico.length === 0 ? (
                        <p className="text-xs text-slate-400">Nenhuma cobrança enviada ainda.</p>
                      ) : (
                        <ul className="divide-y divide-line-soft rounded-xl border border-line">
                          {statusCob.historico.slice(0, 10).map((h) => (
                            <li key={h.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                              <div className="min-w-0 truncate">
                                <span className="font-medium text-ink">{h.para}</span>
                                <span className="ml-1.5 text-slate-400">
                                  · {h.tipo === 'lote_setor' ? h.setor || 'Setor' : h.tipo === 'entrega' ? 'Entrega' : 'Cobrança'}
                                </span>
                              </div>
                              <span className="shrink-0 tabular-nums text-slate-400">
                                {formatarDataHoraCurta(h.enviado_em)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </aside>
          </div>
        );
      })()}

      {/* Gaveta Lateral Exame ASO */}
      {exameSelecionado && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-950/25 backdrop-blur-[1px]"
            onClick={() => setExameSelecionadoId(null)}
          />
          <aside className="relative z-10 flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-line-soft px-6 py-5">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sky-700">
                  <Stethoscope className="h-3.5 w-3.5" />
                  Exame ASO · {exameSelecionado.tipo_exame}
                </span>
                <h2 className="mt-0.5 truncate text-lg font-semibold text-ink">
                  {exameSelecionado.colaborador_nome}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setExameSelecionadoId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
                title="Fechar (Esc)"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-5">
              <PainelExameAso
                key={exameSelecionado.id}
                exame={exameSelecionado}
                onSalvar={salvarExameEditado}
                onExcluir={excluirExame}
                onWhatsApp={copiarWhatsAppExame}
                onEmail={abrirModalEmailExame}
              />
            </div>
          </aside>
        </div>
      )}

      {/* Modal Novo Exame ASO */}
      {modalNovoExame && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
              <h3 className="text-base font-semibold text-ink">Novo Exame Médico (ASO)</h3>
              <button type="button" onClick={() => setModalNovoExame(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600">Colaborador</label>
                <input
                  type="text"
                  value={novoExameForm.colaborador_nome}
                  onChange={(e) => setNovoExameForm((p) => ({ ...p, colaborador_nome: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Tipo de exame</label>
                <select
                  value={novoExameForm.tipo_exame}
                  onChange={(e) => setNovoExameForm((p) => ({ ...p, tipo_exame: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  {TIPOS_EXAME.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Situação</label>
                <select
                  value={novoExameForm.status}
                  onChange={(e) => setNovoExameForm((p) => ({ ...p, status: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  {STATUS_EXAME.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">CPF</label>
                <input
                  type="text"
                  value={novoExameForm.cpf}
                  onChange={(e) => setNovoExameForm((p) => ({ ...p, cpf: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Cliente / Empresa</label>
                <input
                  type="text"
                  value={novoExameForm.empresa_nome}
                  onChange={(e) => setNovoExameForm((p) => ({ ...p, empresa_nome: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600">Clínica</label>
                <input
                  type="text"
                  value={novoExameForm.clinica_nome}
                  onChange={(e) => setNovoExameForm((p) => ({ ...p, clinica_nome: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Data agendada</label>
                <InputDataBr
                  value={novoExameForm.data_agendamento}
                  onChange={(iso) => setNovoExameForm((p) => ({ ...p, data_agendamento: iso }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Horário</label>
                <input
                  type="text"
                  value={novoExameForm.horario}
                  onChange={(e) => setNovoExameForm((p) => ({ ...p, horario: e.target.value }))}
                  placeholder="08:30"
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-line-soft px-5 py-4">
              <Button variant="secondary" onClick={() => setModalNovoExame(false)}>Cancelar</Button>
              <Button onClick={salvarNovoExameManual}>
                <Save className="h-4 w-4" />
                Salvar Exame
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Colar E-mail */}
      {modalTexto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
              <h3 className="text-base font-semibold text-ink">Extrair Contratação e Documentos de E-mail</h3>
              <button type="button" onClick={() => setModalTexto(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3 p-5">
              <p className="text-xs text-slate-600">
                Cole o conteúdo do e-mail (assunto, corpo e lista de anexos/documentos). A IA extrai o candidato, datas e cruza os documentos faltantes.
              </p>
              <textarea
                rows={8}
                value={textoEmail}
                onChange={(e) => setTextoEmail(e.target.value)}
                placeholder="Cole aqui o texto do e-mail de contratação / homologação..."
                className="w-full rounded-lg border border-line bg-white p-3 text-xs text-ink"
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-line-soft px-5 py-4">
              <Button variant="secondary" onClick={() => setModalTexto(false)}>Cancelar</Button>
              <Button disabled={analisandoTexto} onClick={analisarTextoColado}>
                <Sparkles className="h-4 w-4" />
                {analisandoTexto ? 'Extraindo...' : 'Analisar e Cruzar'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Novo Candidato */}
      {modalNovo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
              <h3 className="text-base font-semibold text-ink">Novo Candidato / Homologação</h3>
              <button type="button" onClick={() => setModalNovo(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600">Nome completo</label>
                <input
                  type="text"
                  value={novoForm.candidato_nome}
                  onChange={(e) => setNovoForm((p) => ({ ...p, candidato_nome: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">CPF</label>
                <input
                  type="text"
                  value={novoForm.cpf}
                  onChange={(e) => setNovoForm((p) => ({ ...p, cpf: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Empresa / Cliente</label>
                <input
                  type="text"
                  value={novoForm.empresa_nome}
                  onChange={(e) => setNovoForm((p) => ({ ...p, empresa_nome: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Tipo de processo</label>
                <select
                  value={novoForm.tipo_contratacao}
                  onChange={(e) => {
                    const novoTipo = e.target.value;
                    const permitidos = new Set(documentosObrigatorios(novoTipo).map((d) => d.id));
                    setNovoForm((p) => ({
                      ...p,
                      tipo_contratacao: novoTipo,
                      documentos_entregues: p.documentos_entregues.filter((id) => permitidos.has(id)),
                    }));
                  }}
                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <optgroup label="Homologação / Desligamento">
                    {TIPOS_HOMOLOGACAO.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Admissão / Contratação">
                    {TIPOS_ADMISSAO.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </optgroup>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Data de Homologação (DD/MM/AAAA)</label>
                <InputDataBr
                  value={novoForm.data_homologacao}
                  onChange={(iso) => setNovoForm((p) => ({ ...p, data_homologacao: iso }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Limite de Documentos (DD/MM/AAAA)</label>
                <InputDataBr
                  value={novoForm.data_limite_docs}
                  onChange={(iso) => setNovoForm((p) => ({ ...p, data_limite_docs: iso }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Admissão Prevista (DD/MM/AAAA)</label>
                <InputDataBr
                  value={novoForm.data_admissao}
                  onChange={(iso) => setNovoForm((p) => ({ ...p, data_admissao: iso }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <p className="mb-1.5 text-xs font-medium text-slate-600">Documentos já entregues (opcional)</p>
                <div className="flex flex-wrap gap-1.5">
                  {documentosObrigatorios(novoForm.tipo_contratacao).map((d) => {
                    const marcado = novoForm.documentos_entregues.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() =>
                          setNovoForm((p) => ({
                            ...p,
                            documentos_entregues: marcado
                              ? p.documentos_entregues.filter((x) => x !== d.id)
                              : [...p.documentos_entregues, d.id],
                          }))
                        }
                        className={`rounded border px-2 py-1 text-xs ${
                          marcado ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-line bg-white text-slate-600'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-line-soft px-5 py-4">
              <Button variant="secondary" onClick={() => setModalNovo(false)}>Cancelar</Button>
              <Button onClick={salvarNovoManual}>
                <Save className="h-4 w-4" />
                Salvar Candidato
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal E-mail Modelado (Cobrança / Entrega Padrão Tarhget) */}
      {modalEmail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-line bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
              <h3 className="text-base font-semibold text-ink">
                E-mail — {modalEmail.candidato}
              </h3>
              <button
                type="button"
                onClick={() => setModalEmail(null)}
                className="text-slate-400 hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3 p-5">
              {modalEmail.tipoEmail !== 'exame' && modalEmail.item && ehHomologacao(modalEmail.item.tipo_contratacao) && (
                <div className="inline-flex rounded-lg border border-line bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => trocarAbaModalEmail('cobranca')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      modalEmail.aba === 'cobranca'
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    Cobrança de Pendências
                  </button>
                  <button
                    type="button"
                    onClick={() => trocarAbaModalEmail('entrega')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      modalEmail.aba === 'entrega'
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    Entrega de Kit (Padrão Tarhget)
                  </button>
                </div>
              )}
              {(() => {
                const sc = modalEmail.item ? avaliarStatusCobranca(modalEmail.item, cobrancas) : null;
                if (!sc?.recente24h) return null;
                return (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      Atenção: já houve um envio para este colaborador em{' '}
                      <strong>{formatarDataHoraCurta(sc.ultimaCobranca.enviado_em)}</strong> ({sc.ultimaCobranca.para}).
                      Confirme antes de reenviar para evitar duplicidade.
                    </span>
                  </div>
                );
              })()}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Para (e-mail — separe múltiplos com vírgula)</label>
                  <input
                    type="text"
                    value={modalEmail.para}
                    onChange={(e) => setModalEmail({ ...modalEmail, para: e.target.value })}
                    placeholder="email@empresa.com.br"
                    className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">CC (opcional)</label>
                  <input
                    type="text"
                    value={modalEmail.cc || ''}
                    onChange={(e) => setModalEmail({ ...modalEmail, cc: e.target.value })}
                    placeholder="copia@tarhgetfortaleza.com.br"
                    className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                  />
                </div>
              </div>
              {Array.isArray(modalEmail.sugestoes) && modalEmail.sugestoes.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Sugestões:</span>
                  {modalEmail.sugestoes.map((s) => (
                    <button
                      key={`${s.origem}-${s.email}`}
                      type="button"
                      onClick={() => setModalEmail((prev) => ({ ...prev, para: s.email }))}
                      className="rounded-full border border-line bg-slate-50 px-2.5 py-0.5 text-[11px] text-slate-700 hover:border-brand-400 hover:bg-brand-50"
                      title={s.email}
                    >
                      {s.label}: <span className="text-slate-500">{s.email}</span>
                    </button>
                  ))}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Assunto</label>
                <input
                  type="text"
                  value={modalEmail.assunto}
                  onChange={(e) => setModalEmail({ ...modalEmail, assunto: e.target.value })}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Corpo do E-mail</label>
                <textarea
                  rows={12}
                  value={modalEmail.corpo}
                  onChange={(e) => setModalEmail({ ...modalEmail, corpo: e.target.value })}
                  className="w-full rounded-lg border border-line p-3 text-sm focus:border-brand focus:outline-none"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-soft px-5 py-4">
              <Button variant="secondary" onClick={() => setModalEmail(null)}>Fechar</Button>
              <Button
                variant="secondary"
                onClick={() => {
                  const texto = `Assunto: ${modalEmail.assunto}\n\n${modalEmail.corpo}`;
                  navigator.clipboard.writeText(texto).then(
                    () => toast.success('Assunto e corpo do e-mail copiados!'),
                    () => toast.error('Não consegui copiar.'),
                  );
                }}
              >
                <Copy className="h-4 w-4" />
                Copiar Assunto e Corpo
              </Button>
              <a
                href={`mailto:${encodeURIComponent(modalEmail.para || '')}?${modalEmail.cc ? `cc=${encodeURIComponent(modalEmail.cc)}&` : ''}subject=${encodeURIComponent(modalEmail.assunto)}&body=${encodeURIComponent(modalEmail.corpo)}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <ExternalLink className="h-4 w-4" />
                Abrir no E-mail
              </a>
              <Button disabled={enviandoEmail} onClick={enviarEmailIndividualDireto}>
                {enviandoEmail ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {enviandoEmail ? 'Enviando...' : 'Enviar Agora'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cobrança em Lote por Setor */}
      {modalSetores && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-brand-600" />
                <h3 className="text-base font-semibold text-ink">Cobrança em Lote por Setor</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalSetores(false)}
                className="text-slate-400 hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={incluirRemotosLote}
                    onChange={(e) => {
                      setIncluirRemotosLote(e.target.checked);
                      setRascunhosSetor({});
                    }}
                    className="rounded border-line"
                  />
                  Incluir homologações marcadas como <strong>Remota</strong> na cobrança
                </label>
                {(() => {
                  const elegiveis = cobrancasPorSetor.filter((s) => {
                    const ed = rascunhosSetor[s.id];
                    const paraSetor = (ed?.para ?? s.email ?? '').trim();
                    const temRecente = s.itens.some((it) => avaliarStatusCobranca(it, cobrancas).recente24h);
                    return Boolean(paraSetor) && !temRecente;
                  });
                  if (elegiveis.length < 2) return null;
                  return (
                    <Button
                      size="sm"
                      disabled={enviandoTodosSetores || enviandoSetor}
                      onClick={() => enviarTodosSetoresElegiveis(elegiveis)}
                    >
                      {enviandoTodosSetores ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                      {enviandoTodosSetores ? 'Enviando...' : `Enviar todos elegíveis (${elegiveis.length})`}
                    </Button>
                  );
                })()}
              </div>

              {!setorSelecionado ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                  Nenhuma pendência de setor em aberto no momento!
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {cobrancasPorSetor.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSetorAtivoId(s.id)}
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          setorSelecionado.id === s.id
                            ? 'border-brand-600 bg-brand-600 text-white'
                            : 'border-line bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {s.nome} ({s.totalItens})
                      </button>
                    ))}
                  </div>

                  {(() => {
                    const edit = rascunhosSetor[setorSelecionado.id] || {
                      para: setorSelecionado.email,
                      cc: configHomolog.cc_padrao || CC_PADRAO_HOMOLOGACAO,
                      assunto: setorSelecionado.assunto,
                      corpo: setorSelecionado.corpo,
                    };
                    const recentesSetor = setorSelecionado.itens.filter(
                      (it) => avaliarStatusCobranca(it, cobrancas).recente24h,
                    );
                    const atualizarCampo = (campo, valor) =>
                      setRascunhosSetor((prev) => ({
                        ...prev,
                        [setorSelecionado.id]: { ...edit, [campo]: valor },
                      }));
                    return (
                      <div className="space-y-3">
                        {recentesSetor.length > 0 && (
                          <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                            <span>
                              Atenção: <strong>{recentesSetor.length}</strong> colaborador(es) deste lote já receberam cobrança nas últimas 24h. Confirme antes de reenviar.
                            </span>
                          </div>
                        )}
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-xs font-medium text-slate-600">Para (e-mail do setor)</label>
                            <input
                              type="text"
                              value={edit.para}
                              onChange={(e) => atualizarCampo('para', e.target.value)}
                              placeholder="setor@empresa.com.br"
                              className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-medium text-slate-600">CC (opcional)</label>
                            <input
                              type="text"
                              value={edit.cc || ''}
                              onChange={(e) => atualizarCampo('cc', e.target.value)}
                              placeholder="copia@tarhgetfortaleza.com.br"
                              className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">Assunto</label>
                          <input
                            type="text"
                            value={edit.assunto}
                            onChange={(e) => atualizarCampo('assunto', e.target.value)}
                            className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">Corpo do E-mail</label>
                          <textarea
                            rows={11}
                            value={edit.corpo}
                            onChange={(e) => atualizarCampo('corpo', e.target.value)}
                            className="w-full rounded-lg border border-line p-3 text-sm focus:border-brand focus:outline-none"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-soft pt-3">
                          <Button variant="secondary" onClick={() => setModalSetores(false)}>Fechar</Button>
                          <Button
                            variant="secondary"
                            onClick={() => {
                              const texto = `Assunto: ${edit.assunto}\n\n${edit.corpo}`;
                              navigator.clipboard.writeText(texto).then(
                                () => toast.success(`E-mail de ${setorSelecionado.nome} copiado!`),
                                () => toast.error('Não consegui copiar.'),
                              );
                            }}
                          >
                            <Copy className="h-4 w-4" />
                            Copiar
                          </Button>
                          <a
                            href={`mailto:${encodeURIComponent(edit.para || '')}?${edit.cc ? `cc=${encodeURIComponent(edit.cc)}&` : ''}subject=${encodeURIComponent(edit.assunto)}&body=${encodeURIComponent(edit.corpo)}`}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <ExternalLink className="h-4 w-4" />
                            Abrir no E-mail
                          </a>
                          <Button
                            disabled={enviandoSetor}
                            onClick={() => enviarEmailSetorDireto(setorSelecionado, edit)}
                          >
                            {enviandoSetor ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                            {enviandoSetor ? 'Enviando...' : 'Enviar Agora'}
                          </Button>
                        </div>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Devolução de Ativos ao Estoque */}
      {modalEstoque && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
              <div className="flex items-center gap-2">
                <Package className="h-5 w-5 text-emerald-600" />
                <h3 className="text-base font-semibold text-ink">
                  Devolver Ativos ao Estoque — {modalEstoque.item.candidato_nome}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalEstoque(null)}
                className="text-slate-400 hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3 p-5">
              <p className="text-xs text-slate-600">
                Revise os itens extraídos de <strong>&quot;{modalEstoque.item.ativos_info}&quot;</strong> antes de lançar a entrada no Estoque e em Movimentações.
              </p>
              {modalEstoque.itens.map((it, idx) => (
                <div key={idx} className="grid grid-cols-1 gap-2 rounded-lg border border-line-soft bg-slate-50 p-3 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <label className="mb-0.5 block text-[10px] font-medium text-slate-500">Item</label>
                    <input
                      type="text"
                      value={it.nomeNovo}
                      onChange={(e) =>
                        setModalEstoque((prev) => ({
                          ...prev,
                          itens: prev.itens.map((row, i) => (i === idx ? { ...row, nomeNovo: e.target.value } : row)),
                        }))
                      }
                      className="h-8 w-full rounded border border-line bg-white px-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-0.5 block text-[10px] font-medium text-slate-500">Tipo</label>
                    <select
                      value={it.tipo}
                      onChange={(e) =>
                        setModalEstoque((prev) => ({
                          ...prev,
                          itens: prev.itens.map((row, i) => (i === idx ? { ...row, tipo: e.target.value } : row)),
                        }))
                      }
                      className="h-8 w-full rounded border border-line bg-white px-2 text-xs"
                    >
                      {['Uniforme', 'Celular', 'EPI', 'Chip', 'Ferramenta', 'Outro'].map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-0.5 block text-[10px] font-medium text-slate-500">Tam. / Qtd</label>
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={it.tamanho}
                        placeholder="Tam."
                        onChange={(e) =>
                          setModalEstoque((prev) => ({
                            ...prev,
                            itens: prev.itens.map((row, i) => (i === idx ? { ...row, tamanho: e.target.value } : row)),
                          }))
                        }
                        className="h-8 w-12 rounded border border-line bg-white px-1.5 text-xs"
                      />
                      <input
                        type="number"
                        min={1}
                        value={it.quantidade}
                        onChange={(e) =>
                          setModalEstoque((prev) => ({
                            ...prev,
                            itens: prev.itens.map((row, i) => (i === idx ? { ...row, quantidade: Number(e.target.value) || 1 } : row)),
                          }))
                        }
                        className="h-8 w-12 rounded border border-line bg-white px-1.5 text-xs"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-0.5 block text-[10px] font-medium text-slate-500">IMEI</label>
                    <input
                      type="text"
                      value={it.imei}
                      placeholder="Opcional"
                      onChange={(e) =>
                        setModalEstoque((prev) => ({
                          ...prev,
                          itens: prev.itens.map((row, i) => (i === idx ? { ...row, imei: e.target.value } : row)),
                        }))
                      }
                      className="h-8 w-full rounded border border-line bg-white px-2 text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 border-t border-line-soft px-5 py-4">
              <Button variant="secondary" onClick={() => setModalEstoque(null)}>Cancelar</Button>
              <Button disabled={salvandoEstoque} onClick={confirmarDevolucaoEstoque}>
                {salvandoEstoque ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {salvandoEstoque ? 'Lançando...' : 'Confirmar Devolução'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Resumo & Infográfico p/ Diretoria */}
      {modalDiretoria && (() => {
        const d = modalDiretoria.dados;
        const k = d.kpis;
        const maxMod = Math.max(1, ...d.porModalidade.map((m) => m.count));
        const maxCli = Math.max(1, ...d.porCliente.map((c) => c.total));
        const maxSet = Math.max(1, ...d.gargalosPorSetor.map((g) => g.count));
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-line bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-line-soft bg-[#731c24] px-6 py-4 text-white">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-200">
                    Resumo &amp; Infográfico Executivo
                  </p>
                  <h3 className="text-lg font-semibold">{d.titulo}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setModalDiretoria(null)}
                  className="rounded-lg p-1.5 text-rose-100 hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-5 p-6">
                {/* 5 KPIs */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {[
                    { label: 'Total pessoas', val: k.totalPessoas, cor: 'text-ink' },
                    { label: 'Concluídas', val: k.concluidas, cor: 'text-emerald-700' },
                    { label: 'Pendentes', val: k.pendentes, cor: 'text-amber-700' },
                    { label: 'CLT crítico', val: k.cltCriticos, cor: k.cltCriticos > 0 ? 'text-rose-600' : 'text-emerald-700' },
                    { label: 'ASOs abertos', val: k.examesAbertos, cor: 'text-sky-700' },
                  ].map((card) => (
                    <div key={card.label} className="rounded-xl border border-line-soft bg-slate-50/70 p-3">
                      <p className="text-[11px] font-medium text-slate-500">{card.label}</p>
                      <p className={`mt-1 text-2xl font-bold tabular-nums ${card.cor}`}>{card.val}</p>
                    </div>
                  ))}
                </div>

                {/* Conformidade média */}
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-ink">Conformidade documental média</span>
                    <span className="font-semibold tabular-nums text-slate-700">{k.conformidadeMediaPct}%</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${
                        k.conformidadeMediaPct >= 80
                          ? 'bg-emerald-500'
                          : k.conformidadeMediaPct >= 50
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                      }`}
                      style={{ width: `${Math.max(3, k.conformidadeMediaPct)}%` }}
                    />
                  </div>
                </div>

                {/* 3 gráficos */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="rounded-xl border border-line p-4">
                    <h4 className="mb-3 text-xs font-semibold text-ink">Por Modalidade</h4>
                    <div className="space-y-2.5 text-xs">
                      {d.porModalidade.length === 0 ? (
                        <p className="text-slate-400">Sem dados.</p>
                      ) : d.porModalidade.map((m) => (
                        <div key={m.label}>
                          <div className="mb-1 flex justify-between">
                            <span className="font-medium text-slate-700">{m.label}</span>
                            <span className="tabular-nums text-slate-500">{m.count} ({m.pct}%)</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-violet-600" style={{ width: `${(m.count / maxMod) * 100}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-xl border border-line p-4">
                    <h4 className="mb-3 text-xs font-semibold text-ink">Por Cliente</h4>
                    <div className="space-y-2.5 text-xs">
                      {d.porCliente.length === 0 ? (
                        <p className="text-slate-400">Sem dados.</p>
                      ) : d.porCliente.map((c) => (
                        <div key={c.label}>
                          <div className="mb-1 flex justify-between gap-2">
                            <span className="truncate font-medium text-slate-700">{c.label}</span>
                            <span className="shrink-0 tabular-nums text-slate-500">{c.total} ({c.pendentes} p.)</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-blue-600" style={{ width: `${(c.total / maxCli) * 100}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-xl border border-line p-4">
                    <h4 className="mb-3 text-xs font-semibold text-ink">Gargalos por Setor</h4>
                    <div className="space-y-2.5 text-xs">
                      {d.gargalosPorSetor.map((g) => (
                        <div key={g.label}>
                          <div className="mb-1 flex justify-between">
                            <span className="font-medium text-slate-700">{g.label}</span>
                            <span className="tabular-nums text-slate-500">{g.count} pend.</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-rose-500" style={{ width: `${(g.count / maxSet) * 100}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Envio por e-mail SMTP */}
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

                {/* Ações 1 clique */}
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
                  <Button disabled={enviandoDiretoria} onClick={enviarResumoDiretoriaEmail}>
                    {enviandoDiretoria ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {enviandoDiretoria ? 'Gerando PDF e enviando...' : 'Enviar E-mail c/ PDF'}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Encerramento em Cascata (1 clique) */}
      {modalEncerramento && (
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
              <Button disabled={executandoEncerramento} onClick={confirmarEncerramentoCascata}>
                {executandoEncerramento ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                {executandoEncerramento ? 'Executando...' : 'Confirmar tudo'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Guia Legal de Homologação (CLT / eSocial / Lei 6.019) */}
      {modalGuiaLegal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-line bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
              <div className="flex items-center gap-2">
                <Scale className="h-5 w-5 text-brand-600" />
                <h3 className="text-base font-semibold text-ink">
                  Base Legal para Homologação e Admissão (CLT, eSocial, NR-7 e Lei 6.019/74)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalGuiaLegal(false)}
                className="text-slate-400 hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-5 text-xs">
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-3.5 text-sky-950">
                <p className="font-semibold">Prazos críticos do eSocial e Medicina do Trabalho:</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  <li>
                    <strong>eSocial (S-2190 / S-2200):</strong> envio obrigatório até <strong>1 dia antes do início</strong> das atividades (CLT). Temporários (Categoria 106): até o 5º dia útil ou S-2190 antes do início.
                  </li>
                  <li>
                    <strong>ASO Admissional (Art. 168 CLT / NR-7 / S-2220):</strong> deve estar <strong>Apto antes</strong> de o colaborador assumir o posto.
                  </li>
                  <li>
                    <strong>Temporário (Lei nº 6.019/1974 + Decreto 10.854/2021):</strong> exige contrato escrito com motivo justificador (substituição transitória ou acréscimo extraordinário) e CNPJ da tomadora.
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  1. Kit Rescisório &amp; Homologação (Tarhget / CLT Art. 477 / NR-7 / Lei 7.998)
                </h4>
                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full text-left">
                    <thead className="border-b border-line-soft bg-slate-50 text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Documento</th>
                        <th className="px-3 py-2 font-semibold">Base Legal</th>
                        <th className="px-3 py-2 font-semibold">Prazo</th>
                        <th className="px-3 py-2 font-semibold">Modalidades</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-soft">
                      {DOCUMENTOS_HOMOLOGACAO_CHECKLIST.map((d) => (
                        <tr key={d.id}>
                          <td className="px-3 py-2 font-medium text-ink">
                            {d.label}
                            {d.bloqueiaInicio && (
                              <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                                Bloqueia homologação
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{d.baseLegal}</td>
                          <td className="px-3 py-2 text-slate-500">{d.prazoLegal}</td>
                          <td className="px-3 py-2 text-slate-500">
                            {d.tipos.map((t) => t.replace(/^Homologação \((.*)\)$/, '$1')).join(', ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  2. Admissão / Contratação (CLT / eSocial / Lei 6.019)
                </h4>
                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full text-left">
                    <thead className="border-b border-line-soft bg-slate-50 text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Documento</th>
                        <th className="px-3 py-2 font-semibold">Base Legal</th>
                        <th className="px-3 py-2 font-semibold">Prazo</th>
                        <th className="px-3 py-2 font-semibold">Regimes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-soft">
                      {DOCUMENTOS_ADMISSAO_CHECKLIST.map((d) => (
                        <tr key={d.id}>
                          <td className="px-3 py-2 font-medium text-ink">
                            {d.label}
                            {d.bloqueiaInicio && (
                              <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                                Bloqueia início
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{d.baseLegal}</td>
                          <td className="px-3 py-2 text-slate-500">{d.prazoLegal}</td>
                          <td className="px-3 py-2 text-slate-500">{d.tipos.join(', ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-3.5 text-rose-900">
                <p className="font-semibold">O que a Lei proíbe exigir (Lei nº 9.029/1995 e CLT):</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  {PROIBICOES_LEGAIS_ADMISSAO.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="flex justify-end border-t border-line-soft px-5 py-3">
              <Button variant="secondary" onClick={() => setModalGuiaLegal(false)}>Fechar</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
