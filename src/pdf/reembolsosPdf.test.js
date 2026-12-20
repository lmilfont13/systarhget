import { describe, expect, it } from 'vitest';
import { gerarPdfFormularioSpar, gerarPdfNotaDebito, gerarPdfReciboTarhget } from './reembolsosPdf';

const exemplo = {
  numeroRecibo: '0005393',
  dataEmissao: '18/12/2026',
  vencimento: '28/12/2026',
  cliente: 'WELLA',
  cidade: 'FORTALEZA',
  competencia: 'DEZEMBRO-26',
  tomadorRazaoSocial: 'SB SERVICOS TEMP. LTDA',
  tomadorCnpj: '02.859.937/0001-42',
  tomadorEndereco: 'Av. Brig. Faria Lima, 2369 - Sao Paulo/SP',
  tomadorContato: 'Monique Alves',
  tomadorEmail: 'nsantana@evertrade.com.br',
  sparEmpresa: 'temporarios',
  gestor: 'Monique Alves',
  itens: [
    {
      data: '01/12/2026',
      job: 'ARMAZENAMENTO',
      descricao: 'ARMAZENAMENTO MPDV DEZEMBRO-26',
      tipoDespesa: 'Outras despesas',
      qtd: 1,
      valorUnit: 380,
    },
  ],
};

describe('reembolsosPdf', () => {
  it('gera PDF do Recibo de Reembolso Tarhget', async () => {
    const bytes = await gerarPdfReciboTarhget(exemplo);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(1000);
  });

  it('gera PDF do Formulário de Reembolso SPAR Brasil', async () => {
    const bytes = await gerarPdfFormularioSpar(exemplo);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(1000);
  });

  it('gera PDF da Nota de Débito (POP / Geral)', async () => {
    const bytes = await gerarPdfNotaDebito(exemplo);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
