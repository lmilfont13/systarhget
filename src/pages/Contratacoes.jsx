import { useEffect, useMemo, useState } from 'react';
import {
  Mail, Plus, Trash2, CheckCircle2, AlertTriangle, Copy, ClipboardPaste,
  UserCheck, Search, Sparkles, X, Save, Calendar,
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
} from '../lib/mandabem';
import {
  avaliarSemaforoHomologacao,
  cruzarComCadastro,
  DOCUMENTOS_CHECKLIST,
  documentosObrigatorios,
  excluirContratacaoBanco,
  gerarMensagemCobrancaDocs,
  listarContratacoesBanco,
  salvarContratacaoBanco,
  TIPOS_CONTRATACAO,
} from '../lib/homologacao';
import { PageHeader, Panel, Button } from '../components/ui';

const SEMAFORO_ESTILO = {
  concluido: 'border-slate-200 bg-slate-100 text-slate-700',
  verde: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  amarelo: 'border-amber-200 bg-amber-50 text-amber-800',
  vermelho: 'border-rose-200 bg-rose-50 text-rose-700',
};

function candidatoEmBranco() {
  return {
    candidato_nome: '',
    cpf: '',
    telefone: '',
    empresa_nome: '',
    cargo: 'PROMOTOR',
    tipo_contratacao: 'CLT',
    data_admissao: '',
    data_limite_docs: '',
    data_homologacao: '',
    documentos_entregues: [],
    observacoes: '',
    status: 'pendente',
  };
}

export default function Contratacoes() {
  const [lista, setLista] = useState([]);
  const [funcionarios, setFuncionarios] = useState([]);
  const [empresas, setEmpresas] = useState([]);
  const [carregando, setCarregando] = useState(true);

  const periodoInicial = useMemo(() => calcularPeriodoAtalho('15d'), []);
  const [startDateBr, setStartDateBr] = useState(periodoInicial.inicio);
  const [endDateBr, setEndDateBr] = useState(periodoInicial.fim);
  const [atalhoAtivo, setAtalhoAtivo] = useState('15d');
  const [caixaEmail, setCaixaEmail] = useState('vanessa.freitas@tarhgetfortaleza.com.br');
  const [consultandoEmail, setConsultandoEmail] = useState(false);
  const [avisoOutlook, setAvisoOutlook] = useState(false);

  const [busca, setBusca] = useState('');
  const [filtroSemaforo, setFiltroSemaforo] = useState('todos');

  // Modal colar texto de e-mail
  const [modalTexto, setModalTexto] = useState(false);
  const [textoEmail, setTextoEmail] = useState('');
  const [analisandoTexto, setAnalisandoTexto] = useState(false);

  // Modal novo candidato manual
  const [modalNovo, setModalNovo] = useState(false);
  const [novoForm, setNovoForm] = useState(candidatoEmBranco);

  useEffect(() => {
    Promise.all([listarContratacoesBanco(), listarFuncionarios(), listarEmpresas()])
      .then(([conts, funcs, emps]) => {
        setLista(conts);
        setFuncionarios(funcs || []);
        setEmpresas(emps || []);
      })
      .catch((err) => {
        console.error('Erro ao carregar contratações:', err);
        toast.error('Não consegui carregar os dados de contratações.');
      })
      .finally(() => setCarregando(false));
  }, []);

  async function importarCandidatosExtraidos(candidatos = []) {
    if (candidatos.length === 0) {
      toast.info('Nenhum candidato de contratação encontrado.');
      return;
    }

    let salvos = 0;
    for (const c of candidatos) {
      // Evita duplicar se já existe pelo mesmo email_message_id + nome
      const jaExiste = lista.some(
        (x) =>
          (c.email_message_id && x.email_message_id === c.email_message_id && normalizarTexto(x.candidato_nome) === normalizarTexto(c.candidato_nome)) ||
          (c.cpf && x.cpf && x.cpf.replace(/\D/g, '') === c.cpf.replace(/\D/g, '') && x.status !== 'homologado'),
      );
      if (jaExiste) continue;

      const { funcionario, docsDoCadastro } = cruzarComCadastro(c, funcionarios);
      const emp = empresas.find((e) => normalizarTexto(e.nome) === normalizarTexto(c.empresa_nome));
      const docsUnidos = [...new Set([...(c.documentos_entregues || []), ...docsDoCadastro])];

      const salvo = await salvarContratacaoBanco({
        ...c,
        funcionario_id: funcionario?.id || null,
        empresa_id: emp?.id || funcionario?.empresa_id || null,
        empresa_nome: c.empresa_nome || emp?.nome || '',
        documentos_entregues: docsUnidos,
      });
      setLista((prev) => [salvo, ...prev]);
      salvos += 1;
    }
    toast.success(`${salvos} candidato(s) importado(s) e cruzado(s) com o cadastro!`);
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
    try {
      const { data, error } = await supabase.functions.invoke('consultar-emails-outlook', {
        body: {
          modo: 'outlook',
          data_inicial,
          data_final,
          caixa_email: caixaEmail.trim(),
        },
      });
      if (error) {
        let msg = error.message || 'Erro ao consultar Outlook.';
        let configPendente = false;
        try {
          const ctx = await error.context?.json?.();
          if (ctx?.erro) msg = ctx.erro;
          if (ctx?.config_pendente) configPendente = true;
        } catch {
          // segue
        }
        if (configPendente) setAvisoOutlook(true);
        toast.error(msg);
        return;
      }
      if (data?.erro) {
        if (data.config_pendente) setAvisoOutlook(true);
        toast.error(data.erro);
        return;
      }
      await importarCandidatosExtraidos(data?.candidatos || []);
    } catch (err) {
      console.error('Erro ao consultar Outlook:', err);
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
      const docsUnidos = [...new Set([...(novoForm.documentos_entregues || []), ...docsDoCadastro])];
      const salvo = await salvarContratacaoBanco({
        ...novoForm,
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
      item.status === 'homologado' ? 'homologado' : aval.faltantes.length === 0 ? 'apto' : 'pendente';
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

  const filtrados = useMemo(() => {
    const q = normalizarTexto(busca);
    return lista.filter((item) => {
      const av = avaliarSemaforoHomologacao(item);
      if (filtroSemaforo !== 'todos' && av.nivel !== filtroSemaforo) return false;
      if (!q) return true;
      return normalizarTexto([item.candidato_nome, item.cpf, item.empresa_nome, item.cargo].join(' ')).includes(q);
    });
  }, [lista, busca, filtroSemaforo]);

  const resumo = useMemo(() => {
    let aptos = 0;
    let pendentes = 0;
    let criticos = 0;
    for (const item of lista) {
      const av = avaliarSemaforoHomologacao(item);
      if (av.nivel === 'verde' || av.nivel === 'concluido') aptos += 1;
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
            <div className="min-w-[240px] flex-1 max-w-sm">
              <label className="mb-1 block text-xs font-medium text-slate-600">Caixa de e-mail</label>
              <input
                type="email"
                value={caixaEmail}
                onChange={(e) => setCaixaEmail(e.target.value)}
                placeholder="vanessa.freitas@tarhgetfortaleza.com.br"
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
              />
            </div>
            <Button onClick={consultarEmailsOutlook} disabled={consultandoEmail}>
              <Sparkles className={`h-4 w-4 ${consultandoEmail ? 'animate-spin' : ''}`} />
              {consultandoEmail ? 'Lendo e-mails...' : 'Consultar E-mails'}
            </Button>
          </div>
        </div>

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

      {/* Painel de cards clicáveis para filtrar rápido */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setFiltroSemaforo('todos')}
          className={`panel p-4 text-left transition-all ${filtroSemaforo === 'todos' ? 'ring-2 ring-brand-600' : 'hover:border-slate-300'}`}
        >
          <p className="text-xs font-medium text-slate-500">Total em processo</p>
          <p className="mt-1 text-2xl font-semibold text-ink tabular-nums">{resumo.total}</p>
        </button>
        <button
          type="button"
          onClick={() => setFiltroSemaforo('verde')}
          className={`panel p-4 text-left transition-all ${filtroSemaforo === 'verde' ? 'ring-2 ring-emerald-600' : 'hover:border-slate-300'}`}
        >
          <p className="text-xs font-medium text-slate-500">Aptos p/ Homologação</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700 tabular-nums">{resumo.aptos}</p>
        </button>
        <button
          type="button"
          onClick={() => setFiltroSemaforo('amarelo')}
          className={`panel p-4 text-left transition-all ${filtroSemaforo === 'amarelo' ? 'ring-2 ring-amber-600' : 'hover:border-slate-300'}`}
        >
          <p className="text-xs font-medium text-slate-500">Faltando documentos</p>
          <p className="mt-1 text-2xl font-semibold text-amber-700 tabular-nums">{resumo.pendentes}</p>
        </button>
        <button
          type="button"
          onClick={() => setFiltroSemaforo('vermelho')}
          className={`panel p-4 text-left transition-all ${filtroSemaforo === 'vermelho' ? 'ring-2 ring-rose-600' : 'hover:border-slate-300'}`}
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
            value={filtroSemaforo}
            onChange={(e) => setFiltroSemaforo(e.target.value)}
            className="h-9 rounded-lg border border-line bg-white px-3 text-sm text-ink"
          >
            <option value="todos">Todos os status</option>
            <option value="vermelho">Urgentes / Vencidos</option>
            <option value="amarelo">Faltando documentos</option>
            <option value="verde">Aptos para homologação</option>
            <option value="concluido">Já homologados</option>
          </select>
        </div>

        {carregando ? (
          <p className="p-6 text-sm text-slate-500">Carregando...</p>
        ) : filtrados.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">
            Nenhum candidato nesta visualização. Use <strong>Consultar E-mails</strong>, <strong>Colar E-mail</strong> ou <strong>Novo Candidato</strong>.
          </p>
        ) : (
          <div className="divide-y divide-line-soft">
            {filtrados.map((item) => {
              const av = avaliarSemaforoHomologacao(item);
              const obrigatorios = documentosObrigatorios(item.tipo_contratacao);
              const entreguesSet = new Set(item.documentos_entregues || []);

              return (
                <div key={item.id} className="space-y-3 p-5">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-ink">{item.candidato_nome}</h3>
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${SEMAFORO_ESTILO[av.nivel]}`}>
                          {av.label}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {item.tipo_contratacao}
                        </span>
                        {item.funcionario_id && (
                          <span className="rounded bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">
                            No cadastro
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {[
                          item.cpf ? `CPF: ${item.cpf}` : null,
                          item.empresa_nome || null,
                          item.cargo || null,
                          item.email_origem ? `E-mail: ${item.email_origem}` : null,
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1.5 text-xs">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        <span className="text-slate-500">Homologação:</span>
                        <input
                          type="date"
                          value={item.data_homologacao || ''}
                          onChange={(e) => atualizarItem(item, { data_homologacao: e.target.value || null })}
                          className="h-7 rounded border border-line bg-white px-2 text-xs text-ink"
                        />
                      </div>
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="text-slate-500">Limite docs:</span>
                        <input
                          type="date"
                          value={item.data_limite_docs || ''}
                          onChange={(e) => atualizarItem(item, { data_limite_docs: e.target.value || null })}
                          className="h-7 rounded border border-line bg-white px-2 text-xs text-ink"
                        />
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => copiarCobranca(item)}>
                        <Copy className="h-3.5 w-3.5" />
                        Copiar cobrança
                      </Button>
                      {item.status !== 'homologado' && (
                        <Button
                          size="sm"
                          onClick={() => atualizarItem(item, { status: 'homologado' })}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Marcar Homologado
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => remover(item.id)}
                        className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="Remover"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Checklist interativo de documentos */}
                  <div className="flex flex-wrap gap-1.5">
                    {obrigatorios.map((doc) => {
                      const ok = entreguesSet.has(doc.id);
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => toggleDocumento(item, doc.id)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                            ok
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100/70'
                          }`}
                        >
                          <span>{ok ? '✓' : '✕'}</span>
                          <span>{doc.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {(item.data_admissao || item.observacoes) && (
                    <p className="text-xs text-slate-500">
                      {item.data_admissao ? `Admissão prevista: ${formatarDataBr(item.data_admissao)}. ` : ''}
                      {item.observacoes}
                    </p>
                  )}
                </div>
              );
            })}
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
                <label className="mb-1 block text-xs font-medium text-slate-600">Tipo de contratação</label>
                <select
                  value={novoForm.tipo_contratacao}
                  onChange={(e) => setNovoForm((p) => ({ ...p, tipo_contratacao: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  {TIPOS_CONTRATACAO.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Data de Homologação</label>
                <input
                  type="date"
                  value={novoForm.data_homologacao}
                  onChange={(e) => setNovoForm((p) => ({ ...p, data_homologacao: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Limite de Documentos</label>
                <input
                  type="date"
                  value={novoForm.data_limite_docs}
                  onChange={(e) => setNovoForm((p) => ({ ...p, data_limite_docs: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Admissão Prevista</label>
                <input
                  type="date"
                  value={novoForm.data_admissao}
                  onChange={(e) => setNovoForm((p) => ({ ...p, data_admissao: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-line px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <p className="mb-1.5 text-xs font-medium text-slate-600">Documentos já entregues (opcional)</p>
                <div className="flex flex-wrap gap-1.5">
                  {DOCUMENTOS_CHECKLIST.map((d) => {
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
    </div>
  );
}
