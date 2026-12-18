import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  FileText, Plus, Trash2, Download, Building2, Receipt, Files, Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { listarEmpresas } from '../lib/dados';
import { formatarMoeda, mascaraDataBr, normalizarTexto } from '../lib/mandabem';
import { PageHeader, Panel, Button } from '../components/ui';
import {
  gerarPdfFormularioSpar,
  gerarPdfReciboTarhget,
  TIPOS_DESPESA_SPAR,
  TOMADORES_PADRAO,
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

function competenciaAtual() {
  const meses = [
    'JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO',
    'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO',
  ];
  const d = new Date();
  return `${meses[d.getMonth()]}-${String(d.getFullYear()).slice(-2)}`;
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
    tipoDespesa: 'Outras despesas',
    qtd: 1,
    valorUnit: 0,
  };
}

export default function Reembolsos() {
  const location = useLocation();
  const stInicial = location.state?.origemEnvios ? location.state : null;
  const [empresas, setEmpresas] = useState([]);

  const [numeroRecibo, setNumeroRecibo] = useState(proximoNumeroRecibo);
  const [dataEmissao, setDataEmissao] = useState(hojeBr);
  const [vencimento, setVencimento] = useState('');
  const [cliente, setCliente] = useState(() => stInicial?.cliente || 'WELLA');
  const [cidade, setCidade] = useState('FORTALEZA');
  const [competencia, setCompetencia] = useState(() => stInicial?.competencia || competenciaAtual());

  const [tomadorRazaoSocial, setTomadorRazaoSocial] = useState(
    () => stInicial?.tomadorRazaoSocial || TOMADORES_PADRAO[0].razaoSocial,
  );
  const [tomadorCnpj, setTomadorCnpj] = useState(
    () => stInicial?.tomadorCnpj || TOMADORES_PADRAO[0].cnpj,
  );
  const [tomadorEndereco, setTomadorEndereco] = useState(TOMADORES_PADRAO[0].endereco);
  const [tomadorContato, setTomadorContato] = useState(TOMADORES_PADRAO[0].contato);
  const [tomadorTelefone, setTomadorTelefone] = useState(TOMADORES_PADRAO[0].telefone);
  const [tomadorEmail, setTomadorEmail] = useState(TOMADORES_PADRAO[0].email);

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

  useEffect(() => {
    listarEmpresas()
      .then((lista) => {
        const ord = [...(lista || [])].sort((a, b) =>
          String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR', { sensitivity: 'base' }),
        );
        setEmpresas(ord);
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

  function selecionarTomadorPadrao(id) {
    const padrao = TOMADORES_PADRAO.find((t) => t.id === id);
    if (padrao) {
      setTomadorRazaoSocial(padrao.razaoSocial);
      setTomadorCnpj(padrao.cnpj);
      setTomadorEndereco(padrao.endereco);
      setTomadorContato(padrao.contato);
      setTomadorTelefone(padrao.telefone);
      setTomadorEmail(padrao.email);
      setSparEmpresa(padrao.sparEmpresa);
      return;
    }
    const emp = empresas.find((e) => e.id === id);
    if (emp) {
      setTomadorRazaoSocial(emp.nome || '');
      setTomadorCnpj(emp.cnpj || '');
      setTomadorEndereco(emp.endereco || '');
      setCliente(emp.nome || '');
    }
  }

  function aplicarModeloDespesa(modelo) {
    const mapa = {
      armazenamento: {
        job: 'ARMAZENAMENTO',
        descricao: `ARMAZENAMENTO MPDV ${competencia}`,
        tipoDespesa: 'Outras despesas',
        qtd: 1,
        valorUnit: 380,
      },
      logistica: {
        job: 'ARMAZENAMENTO',
        descricao:
          'Serviço de Armazenamento Exclusivo e Logística Fracionada: Locação de 03 estruturas metálicas verticalizadas de uso estritamente exclusivo. Inclui gestão operacional do estoque com triagem, recebimento, organização manual por SKU e controle de enxoval fracionado.',
        tipoDespesa: 'Outras despesas',
        qtd: 3,
        valorUnit: 150,
      },
      correios: {
        job: 'ENVIOS CORREIOS',
        descricao: `Envios de materiais / cartas para promotores - ${competencia}`,
        tipoDespesa: 'Outras despesas',
        qtd: 1,
        valorUnit: 0,
      },
    };
    const m = mapa[modelo];
    if (!m) return;
    setItens((prev) => {
      if (prev.length === 1 && !prev[0].descricao && !prev[0].valorUnit) {
        return [{ ...prev[0], ...m }];
      }
      return [...prev, { ...criarItemVazio(), ...m }];
    });
  }

  function atualizarItem(uid, patch) {
    setItens((prev) => prev.map((i) => (i.uid === uid ? { ...i, ...patch } : i)));
  }

  function removerItem(uid) {
    setItens((prev) => (prev.length > 1 ? prev.filter((i) => i.uid !== uid) : prev));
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
        description="Preencha os dados uma única vez e gere o Recibo de Reembolso Tarhget e o Formulário SPAR Brasil prontos para enviar."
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
                onChange={(e) => setCompetencia(e.target.value)}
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

        <Panel title="Tomador / Empresa Destinatária" icon={Building2}>
          <div className="space-y-3 p-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Preencher rápido de um cadastro</label>
              <select
                defaultValue=""
                onChange={(e) => selecionarTomadorPadrao(e.target.value)}
                className="h-9 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
              >
                <option value="">-- Escolher tomador ou empresa --</option>
                <optgroup label="Contatos frequentes (SPAR / Ever)">
                  {TOMADORES_PADRAO.map((t) => (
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
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => aplicarModeloDespesa('armazenamento')}>
              + Armazenamento MPDV
            </Button>
            <Button size="sm" variant="ghost" onClick={() => aplicarModeloDespesa('logistica')}>
              + Logística Fracionada
            </Button>
            <Button size="sm" variant="ghost" onClick={() => aplicarModeloDespesa('correios')}>
              + Envios Correios
            </Button>
            <Button size="sm" onClick={() => setItens((p) => [...p, criarItemVazio()])}>
              <Plus className="h-3.5 w-3.5" />
              Adicionar linha
            </Button>
          </div>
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
                        placeholder="Descreva a despesa..."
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
    </div>
  );
}
