import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFRadioGroup,
  PDFTextField,
} from 'pdf-lib';
import { supabase } from './supabase';
import { formatarMoeda } from './mandabem';

const LIMITE_ARQUIVO_BYTES = 5 * 1024 * 1024; // 5 MB

export const VARIAVEIS_ANEXO = [
  { chave: '{DATA}', label: 'Data de emissão' },
  { chave: '{COMPETENCIA}', label: 'Competência' },
  { chave: '{CLIENTE}', label: 'Cliente / Job' },
  { chave: '{CIDADE}', label: 'Cidade' },
  { chave: '{TOTAL}', label: 'Valor Total (R$)' },
  { chave: '{DESCRICAO}', label: 'Descrição das despesas' },
  { chave: '{NUMERO_RECIBO}', label: 'Nº do Recibo' },
  { chave: '{TOMADOR_RAZAO}', label: 'Razão Social (Tomador)' },
  { chave: '{TOMADOR_CNPJ}', label: 'CNPJ (Tomador)' },
  { chave: '{TOMADOR_CONTATO}', label: 'Contato (Tomador)' },
  { chave: '{TARHGET_NOME}', label: 'TARHGET LOG CONSULTORIA E SERVIÇOS LTDA' },
  { chave: '{TARHGET_CNPJ}', label: '28.037.608/0001-00' },
];

export function detectarTipoArquivo(nomeArquivo = '', mime = '') {
  const n = nomeArquivo.toLowerCase();
  if (n.endsWith('.pdf') || mime === 'application/pdf') return 'pdf';
  if (
    n.endsWith('.xlsx') ||
    n.endsWith('.xls') ||
    n.endsWith('.csv') ||
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    mime === 'text/csv'
  ) {
    return 'excel';
  }
  return null;
}

export function base64ParaUint8Array(base64) {
  const limpo = String(base64 || '').includes(',') ? String(base64).split(',')[1] : String(base64 || '');
  const bin = atob(limpo);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function lerArquivoParaBase64(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('Selecione um arquivo.'));
    if (file.size > LIMITE_ARQUIVO_BYTES) {
      return reject(new Error('O arquivo deve ter no máximo 5 MB.'));
    }
    const tipo = detectarTipoArquivo(file.name, file.type);
    if (!tipo) {
      return reject(new Error('Formato não suportado. Envie um arquivo PDF ou Excel (.xlsx, .xls, .csv).'));
    }
    const reader = new FileReader();
    reader.onload = () => resolve({ dataUrl: String(reader.result || ''), tipo });
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Extrai campos preenchíveis (AcroForm) de um PDF em bytes.
 */
export async function extrairCamposPdfAnexo(pdfBytes) {
  const pdf = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const form = pdf.getForm();
  return form.getFields().map((f) => {
    let type = 'text';
    if (f instanceof PDFCheckBox) type = 'checkbox';
    else if (f instanceof PDFRadioGroup) type = 'radio';
    else if (f instanceof PDFDropdown) type = 'dropdown';
    return { name: f.getName(), type };
  });
}

export function resolverValorAnexo(expressao, contexto = {}) {
  const mapa = {
    '{DATA}': contexto.dataEmissao || '',
    '{COMPETENCIA}': contexto.competencia || '',
    '{CLIENTE}': contexto.cliente || '',
    '{CIDADE}': contexto.cidade || '',
    '{TOTAL}': formatarMoeda(contexto.totalGeral || 0),
    '{DESCRICAO}': contexto.descricaoResumo || '',
    '{NUMERO_RECIBO}': contexto.numeroRecibo || '',
    '{TOMADOR_RAZAO}': contexto.tomadorRazaoSocial || '',
    '{TOMADOR_CNPJ}': contexto.tomadorCnpj || '',
    '{TOMADOR_CONTATO}': contexto.tomadorContato || '',
    '{TARHGET_NOME}': 'TARHGET LOG CONSULTORIA E SERVIÇOS LTDA',
    '{TARHGET_CNPJ}': '28.037.608/0001-00',
  };
  let out = String(expressao ?? '');
  for (const [k, v] of Object.entries(mapa)) {
    out = out.replaceAll(k, String(v));
  }
  return out;
}

/**
 * Preenche os campos AcroForm de um PDF anexado usando os valores fornecidos.
 */
export async function preencherPdfAnexo(pdfBytes, valoresPorCampo = {}, { achatar = false } = {}) {
  const pdf = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const form = pdf.getForm();

  for (const field of form.getFields()) {
    const nome = field.getName();
    if (!(nome in valoresPorCampo)) continue;
    const val = valoresPorCampo[nome];
    if (val === undefined || val === null) continue;

    try {
      if (field instanceof PDFTextField) {
        field.setText(String(val));
      } else if (field instanceof PDFCheckBox) {
        if (val === true || val === 'true' || val === '1' || val === 'X' || val === 'sim') {
          field.check();
        } else {
          field.uncheck();
        }
      } else if (field instanceof PDFDropdown || field instanceof PDFRadioGroup) {
        if (String(val)) field.select(String(val));
      }
    } catch {
      // ignora campo incompatível para não interromper os demais
    }
  }

  if (achatar) {
    try {
      form.flatten();
    } catch {
      // ignora se algum campo não suportar flatten
    }
  }

  return pdf.save();
}

const CAMPOS_LEVES = 'id, nome, empresa, tipo_arquivo, nome_arquivo, campos_pdf, mapeamento, observacao, criado_em';

export async function listarAnexosBanco() {
  const { data, error } = await supabase
    .from('modelos_anexos_reembolso')
    .select(CAMPOS_LEVES)
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function baixarArquivoAnexoBanco(id) {
  const { data, error } = await supabase
    .from('modelos_anexos_reembolso')
    .select('arquivo_base64, nome_arquivo')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data;
}

export async function salvarAnexoBanco({ nome, empresa, tipo_arquivo, nome_arquivo, arquivo_base64, campos_pdf, observacao }) {
  const { data, error } = await supabase
    .from('modelos_anexos_reembolso')
    .insert({
      nome: nome.trim(),
      empresa: (empresa || '').trim(),
      tipo_arquivo,
      nome_arquivo,
      arquivo_base64,
      campos_pdf: campos_pdf || [],
      mapeamento: {},
      observacao: (observacao || '').trim(),
    })
    .select(CAMPOS_LEVES)
    .single();
  if (error) throw error;
  return data;
}

export async function salvarMapeamentoAnexoBanco(id, mapeamento) {
  const { error } = await supabase
    .from('modelos_anexos_reembolso')
    .update({ mapeamento })
    .eq('id', id);
  if (error) throw error;
}

export async function excluirAnexoBanco(id) {
  const { error } = await supabase
    .from('modelos_anexos_reembolso')
    .delete()
    .eq('id', id);
  if (error) throw error;
}
