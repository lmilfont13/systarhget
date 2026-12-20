import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Mail, Plus, Trash2, CheckCircle2, AlertTriangle, Copy, ClipboardPaste,
  UserCheck, Search, Sparkles, X, Save, Calendar, ChevronDown, ChevronUp, ExternalLink, Send,
  Scale, ShieldAlert, ShieldCheck, Loader2, Laptop, FileDown, FileSpreadsheet, Users, Clock, Package,
  History, MessageCircle, RefreshCw, UserPlus, UserX, FileText, Truck,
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
  avaliarSemaforoHomologacao,
  avaliarStatusCobranca,
  cadastrarFuncionarioDeContratacao,
  calcularPrazoClt10Dias,
  carregarConfigHomologacao,
  categoriaProcesso,
  CC_PADRAO_HOMOLOGACAO,
  CONFIG_HOMOLOGACAO_PADRAO,
  confrontarDocumentosLegais,
  criarSolicitacaoLogisticaReversa,
  cruzarComCadastro,
  devolverAtivosAoEstoque,
  DOCUMENTOS_ADMISSAO_CHECKLIST,
  DOCUMENTOS_HOMOLOGACAO_CHECKLIST,
  documentosObrigatorios,
  ehHomologacao,
  enriquecerComCadastro,
  enviarEmailHomologacaoDireto,
  excluirContratacaoBanco,
  executarAutomacaoHomologacao,
  filtrarProximasHomologacoes,
  gerarCobrancasPorSetor,
  gerarCsvHomologacoes,
  gerarEmailCobrancaDocs,
  gerarEmailEntregaTarhget,
  gerarMensagemCobrancaDocs,
  listarCobrancasBanco,
  listarContratacoesBanco,
  listarSyncLogsBanco,
  listarTomadoresReembolsoBanco,
  marcarFuncionarioDesligado,
  parsearAtivosParaEstoque,
  PROIBICOES_LEGAIS_ADMISSAO,
  salvarContratacaoBanco,
  sugerirDestinatariosEmail,
  TIPOS_ADMISSAO,
  TIPOS_HOMOLOGACAO,
} from '../lib/homologacao';
import { baixarPdfHomologacoes } from '../pdf/homologacoesPdf';
import { PageHeader, Panel, Button } from '../components/ui';

const SEMAFORO_ESTILO = {
  concluido: 'border-slate-200 bg-slate-100 text-slate-700',
  remoto: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  cancelado: 'border-slate-200 bg-slate-100 text-slate-500 line-through',
  verde: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  amarelo: 'border-amber-200 bg-amber-50 text-amber-800',
  vermelho: 'border-rose-200 bg-rose-50 text-rose-700',
};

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

function PainelDetalhesHomologacao({ item, onSalvar }) {
  const [matricula, setMatricula] = useState(item.matricula || '');
  const [cidade, setCidade] = useState(item.cidade || '');
  const [localHom, setLocalHom] = useState(item.local_homologacao || '');
  const [dataDesl, setDataDesl] = useState(item.data_desligamento || '');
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
        data_desligamento: dataDesl || null,
        ativos_info: ativos.trim(),
        ressalva_pos_homologacao: ressalva.trim(),
      });
      toast.success('Detalhes da homologação atualizados!');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-line bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink">
          <Package className="h-4 w-4 text-brand-600" />
          Dados da Homologação, Ativos / Logística Reversa &amp; Ressalvas
        </div>
        <Button size="sm" onClick={salvar} disabled={salvando}>
          <Save className="h-3.5 w-3.5" />
          {salvando ? 'Salvando...' : 'Salvar detalhes'}
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Matrícula</label>
          <input
            type="text"
            value={matricula}
            onChange={(e) => setMatricula(e.target.value)}
            placeholder="Ex.: 008428"
            className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Cidade / UF</label>
          <input
            type="text"
            value={cidade}
            onChange={(e) => setCidade(e.target.value)}
            placeholder="Ex.: FORTALEZA-CE"
            className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Local</label>
          <input
            type="text"
            value={localHom}
            onChange={(e) => setLocalHom(e.target.value)}
            placeholder="TARHGET / TEAMS"
            className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Data Desligamento (CLT 10d)</label>
          <InputDataBr
            value={dataDesl}
            onChange={(iso) => setDataDesl(iso)}
            className="h-8 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">
            Ativos / Devolução / Código Logística Reversa
          </label>
          <textarea
            rows={2}
            value={ativos}
            onChange={(e) => setAtivos(e.target.value)}
            placeholder="Ex.: 3 polos, 1 bota 42, Galaxy A13 IMEI ..., código reverso pendente"
            className="w-full rounded-md border border-line bg-white p-2 text-xs text-ink"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-amber-800">
            Ressalva Pós-Homologação (mantém alerta mesmo após Feita/Remota)
          </label>
          <textarea
            rows={2}
            value={ressalva}
            onChange={(e) => setRessalva(e.target.value)}
            placeholder="Ex.: Falta depósito rescisório, ressalva KM R$ 234,00, nome cortado no SD..."
            className="w-full rounded-md border border-amber-300 bg-amber-50/40 p-2 text-xs text-ink"
          />
        </div>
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

export default function Contratacoes() {
  const [lista, setLista] = useState([]);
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
  const [filtroSemaforo, setFiltroSemaforo] = useState('todos');
  const [filtroFluxo, setFiltroFluxo] = useState('todos');
  const [resultadoAssunto, setResultadoAssunto] = useState(null);

  // Modal colar texto de e-mail
  const [modalTexto, setModalTexto] = useState(false);
  const [textoEmail, setTextoEmail] = useState('');
  const [analisandoTexto, setAnalisandoTexto] = useState(false);

  // Modal novo candidato manual
  const [modalNovo, setModalNovo] = useState(false);
  const [novoForm, setNovoForm] = useState(candidatoEmBranco);

  // Linha expandida para editar checklist de documentos
  const [expandidoId, setExpandidoId] = useState(null);

  // Modal e-mail modelado de cobrança
  const [modalEmail, setModalEmail] = useState(null);

  // Modal guia legal (CLT / eSocial / Lei 6.019)
  const [modalGuiaLegal, setModalGuiaLegal] = useState(false);

  // Modal cobrança em lote por setor
  const [modalSetores, setModalSetores] = useState(false);
  const [setorAtivoId, setSetorAtivoId] = useState('');
  const [incluirRemotosLote, setIncluirRemotosLote] = useState(false);
  const [rascunhosSetor, setRascunhosSetor] = useState({});

  // Sinalizador ao vivo da busca de e-mails (SSE)
  const [buscaProgresso, setBuscaProgresso] = useState(null);

  useEffect(() => {
    Promise.all([
      listarContratacoesBanco(),
      listarFuncionarios(),
      listarEmpresas(),
      listarCobrancasBanco().catch(() => []),
      listarSyncLogsBanco().catch(() => []),
      listarTomadoresReembolsoBanco().catch(() => []),
      carregarConfigHomologacao().catch(() => CONFIG_HOMOLOGACAO_PADRAO),
    ])
      .then(([conts, funcs, emps, cobs, logs, toms, cfg]) => {
        setLista(conts);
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
        const idsAfetados = await importarCandidatosExtraidos(resultadoFinal.candidatos || []);
        if (assuntoBusca) {
          setResultadoAssunto({ termo: assuntoBusca, ids: idsAfetados });
          setFiltroSemaforo('todos');
          setFiltroFluxo('todos');
          setBusca('');
        } else {
          setResultadoAssunto(null);
        }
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
      } else {
        toast.warning(res?.aviso || 'Boletim gerado, mas nenhum canal respondeu.');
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
  const filtrados = lista.filter((item) => {
    if (resultadoAssunto && !resultadoAssunto.ids.includes(item.id)) {
      return false;
    }
    if (filtroFluxo !== 'todos' && categoriaProcesso(item.tipo_contratacao) !== filtroFluxo) {
      return false;
    }
    if (filtroSemaforo === 'ressalva') {
      if (!String(item.ressalva_pos_homologacao || '').trim()) return false;
    } else {
      const av = avaliarSemaforoHomologacao(item);
      if (filtroSemaforo === 'ok') {
        if (!['verde', 'concluido', 'remoto'].includes(av.nivel)) return false;
      } else if (filtroSemaforo !== 'todos' && av.nivel !== filtroSemaforo) {
        return false;
      }
    }
    if (!qBusca) return true;
    return normalizarTexto([item.candidato_nome, item.cpf, item.empresa_nome, item.cargo, item.cidade, item.matricula].join(' ')).includes(qBusca);
  });

  const resumo = useMemo(() => {
    let aptos = 0;
    let pendentes = 0;
    let criticos = 0;
    for (const item of lista) {
      const av = avaliarSemaforoHomologacao(item);
      if (av.nivel === 'cancelado') continue;
      if (av.nivel === 'verde' || av.nivel === 'concluido' || av.nivel === 'remoto') aptos += 1;
      else if (av.nivel === 'vermelho') criticos += 1;
      else pendentes += 1;
    }
    return { total: lista.length, aptos, pendentes, criticos };
  }, [lista]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contratações e Homologação"
        description="Consulte os e-mails do Outlook, controle datas de homologação e cruze os documentos obrigatórios para saber o que falta."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setRascunhosSetor({});
                setModalSetores(true);
              }}
            >
              <Users className="h-4 w-4" />
              Cobrar por Setor
              {cobrancasPorSetor.length > 0 && (
                <span className="ml-1 rounded-full bg-brand-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {cobrancasPorSetor.reduce((acc, s) => acc + s.totalItens, 0)}
                </span>
              )}
            </Button>
            <Button variant="secondary" onClick={exportarCsv} title="Exportar planilha Excel (CSV)">
              <FileSpreadsheet className="h-4 w-4" />
              Excel
            </Button>
            <Button variant="secondary" onClick={exportarPdf} title="Exportar relatório PDF">
              <FileDown className="h-4 w-4" />
              PDF
            </Button>
            <Button variant="secondary" onClick={() => setModalGuiaLegal(true)}>
              <Scale className="h-4 w-4" />
              Base Legal
            </Button>
            <Button variant="secondary" onClick={() => setModalTexto(true)}>
              <ClipboardPaste className="h-4 w-4" />
              Colar E-mail
            </Button>
            <Button variant="secondary" onClick={() => setModalNovo(true)}>
              <Plus className="h-4 w-4" />
              Novo Candidato
            </Button>
          </div>
        }
      />

      {/* Barra de status de automação (pg_cron + WhatsApp) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50/80 via-white to-white px-4 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-0.5 font-semibold text-white">
            <RefreshCw className="h-3 w-3" />
            Auto-Sync Ativo (Seg–Sáb 08h e 14h)
          </span>
          {syncLogs.length > 0 ? (
            <span className="text-slate-600">
              Última execução:{' '}
              <strong className="text-ink tabular-nums">
                {formatarDataHoraCurta(syncLogs[0].executado_em)}
              </strong>{' '}
              — {syncLogs[0].resumo || (syncLogs[0].erro ? `Erro: ${syncLogs[0].erro}` : 'OK')}
            </span>
          ) : (
            <span className="text-slate-500">
              Aguardando a próxima execução automática (08h00 com boletim WhatsApp / 14h00 apenas sync).
            </span>
          )}
        </div>
        <Button
          size="sm"
          variant="secondary"
          disabled={enviandoBoletim}
          onClick={dispararBoletimWhatsApp}
        >
          {enviandoBoletim ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
          )}
          {enviandoBoletim ? 'Enviando...' : 'Enviar Boletim (WhatsApp + E-mail)'}
        </Button>
      </div>

      {/* Barra de consulta de e-mail com período */}
      <Panel title="Consultar E-mails por Período (Hostinger / IMAP)" icon={Mail}>
        <div className="space-y-3 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Período rápido:</span>
            {[
              ['7d', 'Últimos 7 dias'],
              ['15d', 'Últimos 15 dias'],
              ['30d', 'Últimos 30 dias'],
              ['mes_atual', 'Mês atual'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => aplicarAtalho(id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  atalhoAtivo === id
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-line bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Data inicial (DD/MM/AAAA)</label>
              <input
                type="text"
                maxLength={10}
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
                maxLength={10}
                value={endDateBr}
                onChange={(e) => {
                  setEndDateBr(mascaraDataBr(e.target.value));
                  setAtalhoAtivo('');
                }}
                className="h-9 w-36 rounded-lg border border-line bg-white px-3 text-sm text-ink tabular-nums"
              />
            </div>
            <div className="min-w-[220px] flex-1 max-w-xs">
              <label className="mb-1 block text-xs font-medium text-slate-600">Caixa de e-mail</label>
              <input
                type="email"
                value={caixaEmail}
                onChange={(e) => setCaixaEmail(e.target.value)}
                placeholder="vanessa.freitas@tarhgetfortaleza.com.br"
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
              />
            </div>
            <div className="min-w-[220px] flex-1 max-w-xs">
              <label className="mb-1 block text-xs font-medium text-slate-600">Assunto / Funcionário (opcional)</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={filtroAssunto}
                  onChange={(e) => setFiltroAssunto(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !consultandoEmail) consultarEmailsOutlook();
                  }}
                  placeholder="Ex.: Mirna, Joana, Kit Rescisório..."
                  className="h-9 w-full rounded-lg border border-line bg-white pl-8 pr-7 text-sm text-ink"
                />
                {filtroAssunto && (
                  <button
                    type="button"
                    onClick={() => {
                      setFiltroAssunto('');
                      setResultadoAssunto(null);
                    }}
                    className="absolute right-2 top-2.5 rounded text-slate-400 hover:text-ink"
                    title="Limpar filtro de assunto"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            <Button onClick={consultarEmailsOutlook} disabled={consultandoEmail}>
              <Sparkles className={`h-4 w-4 ${consultandoEmail ? 'animate-spin' : ''}`} />
              {consultandoEmail ? 'Lendo e-mails...' : 'Consultar E-mails'}
            </Button>
          </div>
        </div>

        {/* Sinalizador de progresso ao vivo (SaaS) */}
        {buscaProgresso && (
          <div
            className={`mx-5 mb-5 rounded-xl border p-4 shadow-sm transition-all ${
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
          <div className="mx-5 mb-5 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="space-y-1 text-xs">
              <p className="text-sm font-semibold">Conectar e-mail IMAP (Hostinger) no Supabase</p>
              <p>
                O servidor <code className="rounded bg-amber-100 px-1">imap.hostinger.com</code> e a caixa{' '}
                <code className="rounded bg-amber-100 px-1">{caixaEmail}</code> já estão prontos. Falta apenas cadastrar o Secret{' '}
                <code className="rounded bg-amber-100 px-1">IMAP_PASS</code> (a senha do e-mail da Vanessa) no Supabase em{' '}
                <strong>Edge Functions &gt; Secrets</strong>. Enquanto isso, você já pode usar{' '}
                <strong>Colar E-mail</strong> acima para extrair candidatos e documentos com IA na hora!
              </p>
            </div>
          </div>
        )}
      </Panel>

      {/* Mini-agenda da semana */}
      {proximasHomologacoes.length > 0 && (
        <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50/80 via-white to-white p-4 shadow-sm">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-indigo-800">
            <Calendar className="h-4 w-4" />
            Próximas Homologações (próximos 7 dias)
          </div>
          <div className="flex flex-wrap gap-2">
            {proximasHomologacoes.map((ph) => {
              const quando =
                ph.diasAte === 0 ? 'Hoje' : ph.diasAte === 1 ? 'Amanhã' : formatarDataBr(ph.data_homologacao).slice(0, 5);
              const isRem = ph.status === 'remoto' || /teams|online|remot/i.test(ph.local_homologacao || '');
              return (
                <button
                  key={ph.id}
                  type="button"
                  onClick={() => {
                    setResultadoAssunto(null);
                    setFiltroSemaforo('todos');
                    setFiltroFluxo('todos');
                    setExpandidoId(ph.id);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-left text-xs shadow-xs transition-colors hover:border-indigo-300 hover:bg-indigo-50/40"
                >
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      ph.diasAte === 0
                        ? 'bg-rose-600 text-white'
                        : ph.diasAte === 1
                          ? 'bg-amber-500 text-white'
                          : 'bg-indigo-100 text-indigo-800'
                    }`}
                  >
                    {quando}
                  </span>
                  <span className="font-semibold text-ink">{ph.candidato_nome}</span>
                  {ph.empresa_nome && <span className="text-slate-500">({ph.empresa_nome})</span>}
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      isRem ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {isRem ? 'Teams' : ph.local_homologacao || 'Presencial'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Painel de cards clicáveis para filtrar rápido */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setFiltroSemaforo('todos');
            setResultadoAssunto(null);
          }}
          className={`panel p-4 text-left transition-all ${filtroSemaforo === 'todos' && !resultadoAssunto ? 'ring-2 ring-brand-600' : 'hover:border-slate-300'}`}
        >
          <p className="text-xs font-medium text-slate-500">Total em processo</p>
          <p className="mt-1 text-2xl font-semibold text-ink tabular-nums">{resumo.total}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setFiltroSemaforo('ok');
            setResultadoAssunto(null);
          }}
          className={`panel p-4 text-left transition-all ${filtroSemaforo === 'ok' && !resultadoAssunto ? 'ring-2 ring-emerald-600' : 'hover:border-slate-300'}`}
        >
          <p className="text-xs font-medium text-slate-500">Aptos / Feitas / Remotas</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700 tabular-nums">{resumo.aptos}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setFiltroSemaforo('amarelo');
            setResultadoAssunto(null);
          }}
          className={`panel p-4 text-left transition-all ${filtroSemaforo === 'amarelo' && !resultadoAssunto ? 'ring-2 ring-amber-600' : 'hover:border-slate-300'}`}
        >
          <p className="text-xs font-medium text-slate-500">Faltando documentos</p>
          <p className="mt-1 text-2xl font-semibold text-amber-700 tabular-nums">{resumo.pendentes}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setFiltroSemaforo('vermelho');
            setResultadoAssunto(null);
          }}
          className={`panel p-4 text-left transition-all ${filtroSemaforo === 'vermelho' && !resultadoAssunto ? 'ring-2 ring-rose-600' : 'hover:border-slate-300'}`}
        >
          <p className="text-xs font-medium text-slate-500">Urgente / Prazo vencido</p>
          <p className="mt-1 text-2xl font-semibold text-rose-700 tabular-nums">{resumo.criticos}</p>
        </button>
      </div>

      {/* Lista de candidatos e cruzamento de documentos */}
      <Panel title="Acompanhamento de Documentos e Homologação" icon={UserCheck}>
        <div className="flex flex-wrap items-center gap-3 border-b border-line-soft px-5 py-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar candidato, CPF ou empresa..."
              className="h-9 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-sm text-ink"
            />
          </div>
          <select
            value={filtroFluxo}
            onChange={(e) => setFiltroFluxo(e.target.value)}
            className="h-9 rounded-lg border border-line bg-white px-3 text-sm text-ink"
          >
            <option value="todos">Todos os fluxos</option>
            <option value="homologacao">Homologação / Desligamento</option>
            <option value="admissao">Admissão</option>
          </select>
          <select
            value={filtroSemaforo}
            onChange={(e) => setFiltroSemaforo(e.target.value)}
            className="h-9 rounded-lg border border-line bg-white px-3 text-sm text-ink"
          >
            <option value="todos">Todos os status</option>
            <option value="ok">Aptos / Feitas / Remotas</option>
            <option value="vermelho">Urgentes / Vencidos</option>
            <option value="amarelo">Faltando documentos</option>
            <option value="verde">Aptos para homologação</option>
            <option value="remoto">Homologação remota</option>
            <option value="concluido">Já homologados</option>
            <option value="ressalva">Com ressalva aberta</option>
            <option value="cancelado">Cancelados</option>
          </select>
        </div>

        {resultadoAssunto && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-200 bg-sky-50 px-5 py-2.5 text-xs text-sky-900">
            <span>
              Exibindo apenas o resultado da busca por assunto:{' '}
              <strong>&quot;{resultadoAssunto.termo}&quot;</strong> ({filtrados.length} registro(s))
            </span>
            <button
              type="button"
              onClick={() => {
                setResultadoAssunto(null);
                setFiltroAssunto('');
              }}
              className="rounded-md border border-sky-300 bg-white px-2.5 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-100"
            >
              Mostrar todos
            </button>
          </div>
        )}

        {carregando ? (
          <p className="p-6 text-sm text-slate-500">Carregando...</p>
        ) : filtrados.length === 0 ? (
          resultadoAssunto ? (
            <div className="flex flex-wrap items-center justify-between gap-3 p-6 text-sm text-slate-600">
              <span>
                Nenhum resultado encontrado para o assunto{' '}
                <strong>&quot;{resultadoAssunto.termo}&quot;</strong> no período consultado.
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setResultadoAssunto(null);
                  setFiltroAssunto('');
                }}
              >
                Mostrar todos
              </Button>
            </div>
          ) : (
            <p className="p-6 text-sm text-slate-500">
              Nenhum candidato nesta visualização. Use <strong>Consultar E-mails</strong>, <strong>Colar E-mail</strong> ou <strong>Novo Candidato</strong>.
            </p>
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line-soft bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Candidato / Empresa</th>
                  <th className="px-4 py-3 font-semibold">Data Homologação</th>
                  <th className="px-4 py-3 font-semibold">Homologação feita?</th>
                  <th className="px-4 py-3 font-semibold">Falta algo?</th>
                  <th className="px-4 py-3 text-right font-semibold">Cobrar / Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {filtrados.map((item) => {
                  const av = avaliarSemaforoHomologacao(item);
                  const conf = confrontarDocumentosLegais(item.documentos_entregues, item.tipo_contratacao, item);
                  const prazoClt = calcularPrazoClt10Dias(item);
                  const statusCob = avaliarStatusCobranca(item, cobrancas);
                  const isHom = ehHomologacao(item.tipo_contratacao);
                  const feita = item.status === 'homologado';
                  const remoto = item.status === 'remoto';
                  const cancelado = item.status === 'cancelado';
                  const pendenteStatus = !feita && !remoto && !cancelado;
                  const temRessalva = Boolean(String(item.ressalva_pos_homologacao || '').trim());
                  const aberto = expandidoId === item.id;

                  return (
                    <Fragment key={item.id}>
                      <tr className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-ink">{item.candidato_nome}</span>
                            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${SEMAFORO_ESTILO[av.nivel]}`}>
                              {av.label}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                              {item.tipo_contratacao}
                            </span>
                            {temRessalva && (
                              <span
                                className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900"
                                title={item.ressalva_pos_homologacao}
                              >
                                <AlertTriangle className="h-3 w-3" />
                                Ressalva aberta
                              </span>
                            )}
                            {statusCob.precisaFollowUp ? (
                              <span
                                className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
                                title={`Último envio em ${formatarDataHoraCurta(statusCob.ultimaCobranca.enviado_em)} para ${statusCob.ultimaCobranca.para}`}
                              >
                                <Clock className="h-3 w-3" />
                                Follow-up (+24h)
                              </span>
                            ) : statusCob.ultimaCobranca ? (
                              <span
                                className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-800 tabular-nums"
                                title={`Último envio para ${statusCob.ultimaCobranca.para}`}
                              >
                                <Mail className="h-3 w-3" />
                                Cobrado {formatarDataHoraCurta(statusCob.ultimaCobranca.enviado_em)}
                              </span>
                            ) : null}
                            {item.funcionario_id && (
                              <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700">
                                No cadastro
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {[
                              item.empresa_nome || null,
                              item.cidade || null,
                              item.matricula ? `Mat.: ${item.matricula}` : null,
                              item.cpf ? `CPF: ${item.cpf}` : null,
                            ]
                              .filter(Boolean)
                              .join(' • ') || 'Sem empresa vinculada'}
                          </p>
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5 text-xs">
                              <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <InputDataBr
                                value={item.data_homologacao || ''}
                                onChange={(iso) => atualizarItem(item, { data_homologacao: iso || null })}
                                className="h-7 w-28 rounded border border-line bg-white px-2 text-xs text-ink"
                              />
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                              <span>Limite docs:</span>
                              <InputDataBr
                                value={item.data_limite_docs || ''}
                                onChange={(iso) => atualizarItem(item, { data_limite_docs: iso || null })}
                                className="h-6 w-24 rounded border border-line bg-white px-1.5 text-[11px] text-ink"
                              />
                            </div>
                            {prazoClt && (
                              <div
                                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  prazoClt.vencido
                                    ? 'bg-rose-100 text-rose-800'
                                    : prazoClt.urgente
                                      ? 'bg-amber-100 text-amber-900'
                                      : prazoClt.encerrado
                                        ? 'bg-slate-100 text-slate-600'
                                        : 'bg-sky-50 text-sky-800'
                                }`}
                                title={`Prazo legal de 10 dias corridos do desligamento (${formatarDataBr(prazoClt.dataDesligamento)}) — Art. 477, § 6º CLT`}
                              >
                                <Clock className="h-3 w-3" />
                                {prazoClt.vencido
                                  ? `CLT 10d vencido (${formatarDataBr(prazoClt.dataLimiteClt)})`
                                  : prazoClt.encerrado
                                    ? `CLT 10d: ${formatarDataBr(prazoClt.dataLimiteClt)}`
                                    : `CLT 10d: ${formatarDataBr(prazoClt.dataLimiteClt)} • ${prazoClt.diasRestantesClt === 0 ? 'hoje' : `${prazoClt.diasRestantesClt}d`}`}
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top">
                          {cancelado ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-500">
                                Cancelado
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  atualizarItem(item, { status: conf.conforme ? 'apto' : 'pendente' })
                                }
                                className="text-[11px] font-medium text-slate-500 hover:text-ink hover:underline"
                              >
                                Reabrir
                              </button>
                            </div>
                          ) : (
                            <div
                              className="inline-flex rounded-lg border border-line bg-slate-50 p-0.5"
                              role="group"
                              aria-label="Status da homologação"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  atualizarItem(item, { status: conf.conforme ? 'apto' : 'pendente' })
                                }
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                                  pendenteStatus
                                    ? 'bg-amber-500 text-white shadow-sm'
                                    : 'text-slate-600 hover:bg-white'
                                }`}
                                title="Marcar como pendente"
                              >
                                Pendente
                              </button>
                              <button
                                type="button"
                                onClick={() => atualizarItem(item, { status: 'homologado' })}
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                                  feita
                                    ? 'bg-emerald-600 text-white shadow-sm'
                                    : 'text-slate-600 hover:bg-white'
                                }`}
                                title="Marcar homologação como feita"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Feita
                              </button>
                              <button
                                type="button"
                                onClick={() => atualizarItem(item, { status: 'remoto' })}
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                                  remoto
                                    ? 'bg-indigo-600 text-white shadow-sm'
                                    : 'text-slate-600 hover:bg-white'
                                }`}
                                title="Marcar homologação como remota (sem pendência)"
                              >
                                <Laptop className="h-3 w-3" />
                                Remota
                              </button>
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top max-w-xs">
                          {feita ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Homologação concluída
                              </span>
                              {temRessalva && (
                                <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-900">
                                  ⚠️ {item.ressalva_pos_homologacao}
                                </p>
                              )}
                            </div>
                          ) : remoto ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                                <Laptop className="h-3.5 w-3.5" />
                                Remota — Sem pendência
                              </span>
                              <p className="text-[11px] text-slate-500">
                                Conduzida remotamente (Teams / online)
                              </p>
                              {temRessalva && (
                                <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-900">
                                  ⚠️ {item.ressalva_pos_homologacao}
                                </p>
                              )}
                            </div>
                          ) : cancelado ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500">
                              Processo cancelado
                            </span>
                          ) : conf.conforme ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Conforme pela Lei (100%)
                            </span>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                                  Faltam {conf.faltantes.length} de {conf.totalObrigatorios}
                                </span>
                                {conf.bloqueiosAtivos.length > 0 && (
                                  <span
                                    className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white"
                                    title="Sem estes documentos a legislação impede o início das atividades (eSocial / NR-7)"
                                  >
                                    <ShieldAlert className="h-3 w-3" />
                                    {conf.bloqueiosAtivos.length} bloqueio(s) legal(is)
                                  </span>
                                )}
                              </div>
                              <p className="text-xs leading-relaxed text-rose-700">
                                {conf.faltantes.map((d) => d.label).join(', ')}
                              </p>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandidoId(aberto ? null : item.id)}
                            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
                          >
                            {aberto ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                            {aberto
                              ? 'Ocultar conferência legal'
                              : (feita || remoto)
                                ? `Ver conferência (${conf.totalAtendidos}/${conf.totalObrigatorios})`
                                : `Confrontar Lei × Recebidos (${conf.totalAtendidos}/${conf.totalObrigatorios})`}
                          </button>
                        </td>

                        <td className="px-4 py-3 text-right align-top">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <Button size="sm" onClick={() => abrirModalEmail(item)}>
                              <Send className="h-3.5 w-3.5" />
                              Cobrar E-mail
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => copiarCobranca(item)} title="Copiar mensagem rápida para WhatsApp">
                              <Copy className="h-3.5 w-3.5" />
                              WhatsApp
                            </Button>
                            <button
                              type="button"
                              onClick={() => remover(item.id)}
                              className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Remover"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {aberto && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={5} className="px-4 py-4">
                            <div className="rounded-xl border border-line bg-white overflow-hidden">
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft bg-slate-50 px-4 py-2.5">
                                <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                                  <Scale className="h-4 w-4 text-brand-600" />
                                  {isHom
                                    ? `Conferência Kit Rescisório / Homologação (${item.tipo_contratacao})`
                                    : `Conferência Legal de Admissão (${item.tipo_contratacao}): Exigido na Lei × Recebido`}
                                </div>
                                <span className="text-xs text-slate-500">
                                  {conf.totalAtendidos} de {conf.totalObrigatorios} atendidos
                                  {conf.dispensados.length > 0 ? ` (${conf.dispensados.length} dispensado NR-7)` : ''}{' '}
                                  ({conf.percentualConformidade}%)
                                </span>
                              </div>
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                  <thead className="border-b border-line-soft text-[11px] uppercase text-slate-500">
                                    <tr>
                                      <th className="px-4 py-2 font-semibold">Documento Exigido</th>
                                      <th className="px-4 py-2 font-semibold">Base Legal &amp; Prazo</th>
                                      <th className="px-4 py-2 font-semibold">Recebido da Empresa / E-mail</th>
                                      <th className="px-4 py-2 font-semibold">Parecer &amp; Motivo</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-line-soft">
                                    {conf.itens.map((doc) => (
                                      <tr
                                        key={doc.id}
                                        className={
                                          doc.recebido
                                            ? 'bg-white'
                                            : doc.dispensado
                                              ? 'bg-sky-50/40'
                                              : 'bg-rose-50/30'
                                        }
                                      >
                                        <td className="px-4 py-2 font-medium text-ink align-top">{doc.label}</td>
                                        <td className="px-4 py-2 text-slate-600 align-top">
                                          <div className="font-medium">{doc.baseLegal}</div>
                                          <div className="text-[11px] text-slate-400">{doc.prazoLegal}</div>
                                        </td>
                                        <td className="px-4 py-2 align-top">
                                          <button
                                            type="button"
                                            onClick={() => toggleDocumento(item, doc.id)}
                                            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                                              doc.recebido
                                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                                : doc.dispensado
                                                  ? 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
                                                  : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                            }`}
                                          >
                                            <span>
                                              {doc.recebido
                                                ? '✓ Recebido'
                                                : doc.dispensado
                                                  ? 'Dispensado (NR-7)'
                                                  : '✕ Não enviado'}
                                            </span>
                                          </button>
                                        </td>
                                        <td className="px-4 py-2 align-top max-w-sm">
                                          {doc.statusConferencia === 'conforme' ? (
                                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                              <CheckCircle2 className="h-3.5 w-3.5" /> Conforme
                                            </span>
                                          ) : doc.statusConferencia === 'dispensado' ? (
                                            <span className="inline-flex items-center gap-1 font-medium text-sky-700">
                                              <ShieldCheck className="h-3.5 w-3.5" /> Dispensado (NR-7)
                                            </span>
                                          ) : doc.statusConferencia === 'bloqueio' ? (
                                            <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                                              <ShieldAlert className="h-3.5 w-3.5" />{' '}
                                              {isHom ? 'Bloqueia homologação' : 'Bloqueia início'}
                                            </span>
                                          ) : (
                                            <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                                              <AlertTriangle className="h-3.5 w-3.5" /> Pendente
                                            </span>
                                          )}
                                          <p className="mt-1 text-[11px] leading-snug text-slate-600">
                                            {doc.motivo}
                                          </p>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                            {(item.data_admissao || item.observacoes || item.email_origem) && (
                              <p className="mt-2.5 text-xs text-slate-500">
                                {item.data_admissao
                                  ? `${isHom ? 'Admissão' : 'Admissão prevista'}: ${formatarDataBr(item.data_admissao)}. `
                                  : ''}
                                {item.email_origem ? `E-mail origem: ${item.email_origem}. ` : ''}
                                {item.observacoes}
                              </p>
                            )}
                            <PainelDetalhesHomologacao key={item.id} item={item} onSalvar={atualizarItem} />
                            {(() => {
                              const { funcionario: funcCad, dadosFuncionario: dFunc } = cruzarComCadastro(item, funcionarios);
                              const temAtivos = Boolean(String(item.ativos_info || '').trim());
                              return (
                                <div className="mt-3 rounded-xl border border-line bg-white p-3.5">
                                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-ink">
                                      Integrações com Cadastros &amp; Operação
                                    </span>
                                    {funcCad && dFunc.desligado && (
                                      <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                        <UserX className="h-3 w-3" />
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
                                          Puxar dados do cadastro
                                        </Button>
                                        {(feita || remoto) && !dFunc.desligado && (
                                          <Button
                                            size="sm"
                                            variant="secondary"
                                            disabled={acaoIntegracaoId === `desl-${item.id}`}
                                            onClick={() => desligarNoCadastro(item, funcCad)}
                                          >
                                            <UserX className="h-3.5 w-3.5 text-rose-600" />
                                            Marcar Desligado no Cadastro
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
                                        <FileText className="h-3.5 w-3.5 text-brand-600" />
                                        Gerar Documento / Termo
                                      </Link>
                                    )}

                                    {temAtivos && (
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
                                          Logística Reversa (Correios)
                                        </Button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              );
                            })()}
                            {statusCob.historico.length > 0 && (
                              <div className="mt-3 rounded-xl border border-line bg-white p-3.5">
                                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-ink">
                                  <History className="h-3.5 w-3.5 text-brand-600" />
                                  Histórico de Envios / Cobranças ({statusCob.historico.length})
                                </div>
                                <div className="space-y-1.5 text-[11px]">
                                  {statusCob.historico.slice(0, 5).map((h) => (
                                    <div
                                      key={h.id}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line-soft bg-slate-50/70 px-2.5 py-1.5"
                                    >
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 uppercase">
                                          {h.tipo === 'lote_setor'
                                            ? h.setor || 'Lote setor'
                                            : h.tipo === 'entrega'
                                              ? 'Entrega kit'
                                              : 'Cobrança'}
                                        </span>
                                        <span className="font-medium text-ink">{h.para}</span>
                                        {h.cc && <span className="text-slate-400">CC: {h.cc}</span>}
                                      </div>
                                      <span className="text-slate-500 tabular-nums">
                                        {formatarDataHoraCurta(h.enviado_em)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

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
              {modalEmail.item && ehHomologacao(modalEmail.item.tipo_contratacao) && (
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
