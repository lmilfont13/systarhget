import { useEffect, useState } from 'react';
import {
  Paperclip, Upload, Download, FileSpreadsheet, FileText, Trash2,
  Wand2, X, Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Panel, Button } from './ui';
import {
  baixarArquivoAnexoBanco,
  base64ParaUint8Array,
  excluirAnexoBanco,
  extrairCamposPdfAnexo,
  lerArquivoParaBase64,
  listarAnexosBanco,
  preencherPdfAnexo,
  resolverValorAnexo,
  salvarAnexoBanco,
  salvarMapeamentoAnexoBanco,
  VARIAVEIS_ANEXO,
} from '../lib/modelosAnexos';

function baixarBytes(bytes, nomeArquivo, mime) {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function ModelosAnexadosPanel({ contextoAtual }) {
  const [anexos, setAnexos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState(false);

  const [nome, setNome] = useState('');
  const [empresa, setEmpresa] = useState('');
  const [observacao, setObservacao] = useState('');
  const [arquivo, setArquivo] = useState(null);

  const [modalPreencher, setModalPreencher] = useState(null); // anexo selecionado
  const [valoresMapeamento, setValoresMapeamento] = useState({});
  const [gerandoPdf, setGerandoPdf] = useState(false);

  useEffect(() => {
    listarAnexosBanco()
      .then((lista) => setAnexos(lista))
      .catch((err) => console.error('Erro ao listar anexos:', err))
      .finally(() => setCarregando(false));
  }, []);

  async function handleAnexar(e) {
    e.preventDefault();
    if (!nome.trim()) {
      toast.error('Informe um nome para identificar o modelo.');
      return;
    }
    if (!arquivo) {
      toast.error('Selecione um arquivo PDF ou Excel.');
      return;
    }

    setEnviando(true);
    try {
      const { dataUrl, tipo } = await lerArquivoParaBase64(arquivo);
      let camposPdf = [];
      if (tipo === 'pdf') {
        try {
          camposPdf = await extrairCamposPdfAnexo(base64ParaUint8Array(dataUrl));
        } catch {
          camposPdf = [];
        }
      }

      const salvo = await salvarAnexoBanco({
        nome,
        empresa,
        tipo_arquivo: tipo,
        nome_arquivo: arquivo.name,
        arquivo_base64: dataUrl,
        campos_pdf: camposPdf,
        observacao,
      });

      setAnexos((prev) => [salvo, ...prev]);
      setNome('');
      setEmpresa('');
      setObservacao('');
      setArquivo(null);
      e.target.reset();

      if (tipo === 'pdf' && camposPdf.length > 0) {
        toast.success(`Modelo salvo! ${camposPdf.length} campo(s) preenchível(is) detectado(s).`);
      } else {
        toast.success('Modelo anexado e salvo no banco para todos os computadores!');
      }
    } catch (err) {
      console.error('Erro ao anexar modelo:', err);
      toast.error(err.message || 'Não consegui salvar o arquivo.');
    } finally {
      setEnviando(false);
    }
  }

  async function handleBaixarOriginal(anexo) {
    try {
      const { arquivo_base64, nome_arquivo } = await baixarArquivoAnexoBanco(anexo.id);
      const bytes = base64ParaUint8Array(arquivo_base64);
      const mime = anexo.tipo_arquivo === 'pdf' ? 'application/pdf' : 'application/octet-stream';
      baixarBytes(bytes, nome_arquivo || `${anexo.nome}.${anexo.tipo_arquivo}`, mime);
      toast.success('Arquivo baixado.');
    } catch (err) {
      console.error('Erro ao baixar anexo:', err);
      toast.error('Não consegui baixar o arquivo.');
    }
  }

  function abrirPreenchimento(anexo) {
    const campos = Array.isArray(anexo.campos_pdf) ? anexo.campos_pdf : [];
    const mapSalvo = anexo.mapeamento || {};
    const iniciais = {};
    for (const c of campos) {
      iniciais[c.name] = mapSalvo[c.name] ?? '';
    }
    setValoresMapeamento(iniciais);
    setModalPreencher(anexo);
  }

  async function handleGerarPdfPreenchido() {
    if (!modalPreencher) return;
    setGerandoPdf(true);
    try {
      await salvarMapeamentoAnexoBanco(modalPreencher.id, valoresMapeamento);
      setAnexos((prev) =>
        prev.map((a) => (a.id === modalPreencher.id ? { ...a, mapeamento: valoresMapeamento } : a)),
      );

      const { arquivo_base64, nome_arquivo } = await baixarArquivoAnexoBanco(modalPreencher.id);
      const bytesOriginais = base64ParaUint8Array(arquivo_base64);

      const valoresResolvidos = {};
      for (const [campo, expr] of Object.entries(valoresMapeamento)) {
        valoresResolvidos[campo] = resolverValorAnexo(expr, contextoAtual);
      }

      const bytesFinal = await preencherPdfAnexo(bytesOriginais, valoresResolvidos, { achatar: false });
      const baseNome = (nome_arquivo || modalPreencher.nome).replace(/\.pdf$/i, '');
      baixarBytes(bytesFinal, `${baseNome}-preenchido.pdf`, 'application/pdf');
      toast.success('PDF preenchido gerado e mapeamento salvo!');
      setModalPreenchimento(null);
    } catch (err) {
      console.error('Erro ao preencher PDF anexado:', err);
      toast.error('Não consegui preencher este PDF.');
    } finally {
      setGerandoPdf(false);
    }
  }

  function setModalPreenchimento(val) {
    setModalPreencher(val);
  }

  async function handleExcluir(id) {
    try {
      await excluirAnexoBanco(id);
      setAnexos((prev) => prev.filter((a) => a.id !== id));
      toast.success('Modelo anexado removido.');
    } catch (err) {
      console.error('Erro ao excluir anexo:', err);
      toast.error('Não consegui excluir o modelo.');
    }
  }

  return (
    <Panel
      title="Modelos Anexados (PDF / Planilha Excel)"
      icon={Paperclip}
      meta={`${anexos.length} arquivo(s) salvo(s)`}
    >
      <div className="space-y-5 p-5">
        {/* Formulário de upload */}
        <form onSubmit={handleAnexar} className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-slate-50/70 p-4 md:grid-cols-12 md:items-end">
          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-medium text-slate-600">Nome do modelo</label>
            <input
              type="text"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex: Formulário SPAR / Planilha Wella"
              className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600">Empresa</label>
            <input
              type="text"
              value={empresa}
              onChange={(e) => setEmpresa(e.target.value)}
              placeholder="Ex: SPAR, WELLA..."
              className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
            />
          </div>
          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-medium text-slate-600">Arquivo (PDF ou Excel até 5 MB)</label>
            <input
              type="file"
              accept=".pdf,.xlsx,.xls,.csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              onChange={(e) => setArquivo(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-600 file:mr-2 file:rounded-md file:border file:border-line file:bg-white file:px-2.5 file:py-1.5 file:text-xs file:font-medium file:text-ink hover:file:bg-slate-50"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600">Observação (opcional)</label>
            <input
              type="text"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Opcional"
              className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
            />
          </div>
          <div className="md:col-span-2">
            <Button type="submit" size="sm" className="w-full" disabled={enviando}>
              {enviando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              {enviando ? 'Salvando...' : 'Anexar modelo'}
            </Button>
          </div>
        </form>

        {/* Lista de modelos anexados */}
        {carregando ? (
          <p className="text-xs text-slate-400">Carregando modelos anexados...</p>
        ) : anexos.length === 0 ? (
          <p className="text-xs text-slate-500">
            Nenhum arquivo anexado ainda. Suba seus modelos em PDF ou planilha Excel acima para acessá-los de qualquer computador.
          </p>
        ) : (
          <div className="divide-y divide-line-soft rounded-lg border border-line">
            {anexos.map((a) => {
              const campos = Array.isArray(a.campos_pdf) ? a.campos_pdf : [];
              const ehPdf = a.tipo_arquivo === 'pdf';
              return (
                <div key={a.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    {ehPdf ? (
                      <FileText className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                    ) : (
                      <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-ink">{a.nome}</span>
                        {a.empresa && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {a.empresa}
                          </span>
                        )}
                        <span className="rounded border border-line px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-500">
                          {ehPdf ? (campos.length > 0 ? `PDF • ${campos.length} campos` : 'PDF') : 'EXCEL'}
                        </span>
                      </div>
                      <p className="truncate text-xs text-slate-500">
                        {a.nome_arquivo}{a.observacao ? ` — ${a.observacao}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {ehPdf && campos.length > 0 && (
                      <Button size="sm" onClick={() => abrirPreenchimento(a)}>
                        <Wand2 className="h-3.5 w-3.5" />
                        Preencher PDF
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => handleBaixarOriginal(a)}>
                      <Download className="h-3.5 w-3.5" />
                      Baixar
                    </Button>
                    <button
                      type="button"
                      onClick={() => handleExcluir(a.id)}
                      className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Excluir anexo"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal de preenchimento de PDF AcroForm */}
      {modalPreencher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-ink">Preencher PDF: {modalPreencher.nome}</h3>
                <p className="text-xs text-slate-500">
                  Vincule os campos às variáveis da tela ou digite valores fixos. O mapeamento fica salvo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalPreencher(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 p-5">
              {(modalPreencher.campos_pdf || []).map((campo) => (
                <div key={campo.name} className="grid grid-cols-1 gap-2 rounded-lg border border-line-soft p-3 sm:grid-cols-12 sm:items-center">
                  <div className="sm:col-span-4">
                    <p className="truncate text-xs font-semibold text-ink" title={campo.name}>
                      {campo.name}
                    </p>
                    <p className="text-[10px] text-slate-400">{campo.type}</p>
                  </div>
                  <div className="sm:col-span-4">
                    <input
                      type="text"
                      value={valoresMapeamento[campo.name] ?? ''}
                      onChange={(e) =>
                        setValoresMapeamento((p) => ({ ...p, [campo.name]: e.target.value }))
                      }
                      placeholder="Valor ou {VARIAVEL}"
                      className="h-8 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <select
                      value=""
                      onChange={(e) => {
                        if (!e.target.value) return;
                        setValoresMapeamento((p) => ({ ...p, [campo.name]: e.target.value }));
                      }}
                      className="h-8 w-full rounded-md border border-line bg-slate-50 px-2 text-xs text-slate-700"
                    >
                      <option value="">Usar dado da tela...</option>
                      {VARIAVEIS_ANEXO.map((v) => (
                        <option key={v.chave} value={v.chave}>
                          {v.label} ({v.chave})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-line-soft px-5 py-4">
              <Button variant="secondary" onClick={() => setModalPreencher(null)}>
                Cancelar
              </Button>
              <Button disabled={gerandoPdf} onClick={handleGerarPdfPreenchido}>
                <Download className="h-4 w-4" />
                {gerandoPdf ? 'Gerando...' : 'Salvar mapeamento e Baixar PDF'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}
