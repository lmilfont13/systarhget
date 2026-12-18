import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  detectarTipoArquivo,
  extrairCamposPdfAnexo,
  preencherPdfAnexo,
  resolverValorAnexo,
} from './modelosAnexos';

describe('modelosAnexos', () => {
  it('detecta arquivos PDF e Excel corretamente', () => {
    expect(detectarTipoArquivo('modelo.pdf', 'application/pdf')).toBe('pdf');
    expect(detectarTipoArquivo('planilha.xlsx', '')).toBe('excel');
    expect(detectarTipoArquivo('dados.csv', '')).toBe('excel');
    expect(detectarTipoArquivo('foto.png', 'image/png')).toBeNull();
  });

  it('extrai e preenche campos AcroForm de um PDF anexado', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 400]);
    const form = doc.getForm();
    const campoNome = form.createTextField('SOLICITANTE');
    campoNome.addToPage(page, { x: 20, y: 300, width: 200, height: 20 });
    const campoTotal = form.createTextField('TOTAL');
    campoTotal.addToPage(page, { x: 20, y: 260, width: 100, height: 20 });
    const bytesOriginal = await doc.save();

    const campos = await extrairCamposPdfAnexo(bytesOriginal);
    expect(campos.map((c) => c.name)).toEqual(['SOLICITANTE', 'TOTAL']);

    const bytesPreenchido = await preencherPdfAnexo(bytesOriginal, {
      SOLICITANTE: resolverValorAnexo('{TARHGET_NOME}', {}),
      TOTAL: resolverValorAnexo('{TOTAL}', { totalGeral: 380 }),
    });
    const docFinal = await PDFDocument.load(bytesPreenchido);
    expect(docFinal.getForm().getTextField('SOLICITANTE').getText()).toBe(
      'TARHGET LOG CONSULTORIA E SERVIÇOS LTDA',
    );
    expect(docFinal.getForm().getTextField('TOTAL').getText()).toContain('380,00');
  });
});
