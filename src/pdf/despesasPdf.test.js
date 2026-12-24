import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { gerarPdfDespesasBytes, montarDadosPdfDespesas } from './despesasPdf';

const REF = new Date(2026, 11, 24, 10, 0, 0);

describe('despesasPdf', () => {
  it('agrega clientes, categorias, prioridades em atraso e totais corretamente', () => {
    const lista = [
      { id: '1', titulo: 'Armazenamento MPDV', categoria: 'Armazenamento', empresa_nome: 'WELLA', numero_documento: '5391', valor: 380, status: 'lancado', data_vencimento: '2026-12-10' },
      { id: '2', titulo: 'Frete Correios', categoria: 'Frete / Correios', empresa_nome: 'WELLA', numero_documento: '5386', valor: 120, valor_recebido: 120, status: 'recebido', data_recebimento: '2026-12-20' },
      { id: '3', titulo: 'Reserva de Sala', categoria: 'Administrativo', empresa_nome: 'PANASONIC', numero_documento: '5388', valor: 650, status: 'programado', data_programada: '2026-12-29' },
      { id: '4', titulo: 'Cancelado', categoria: 'Outros', empresa_nome: 'TIROLEZ', valor: 999, status: 'cancelado', data_vencimento: '2026-12-01' },
    ];

    const dados = montarDadosPdfDespesas(lista, { referencia: REF });
    expect(dados.resumo.totalValido).toBe(1150);
    expect(dados.resumo.recebido).toBe(120);
    expect(dados.resumo.vencido).toBe(380);
    expect(dados.porCliente.map((c) => c.label)).toEqual(['PANASONIC', 'WELLA']);
    expect(dados.porCliente.find((c) => c.label === 'WELLA')?.total).toBe(500);
    expect(dados.alertasAtraso).toHaveLength(1);
    expect(dados.alertasAtraso[0].diasAtraso).toBe(14);
  });

  it('gera PDF válido de 1 página para lista vazia e multipágina para 22 itens com acentos', async () => {
    const vazio = await gerarPdfDespesasBytes([], { referencia: REF });
    expect(String.fromCharCode(...vazio.slice(0, 5))).toBe('%PDF-');
    const docVazio = await PDFDocument.load(vazio);
    expect(docVazio.getPageCount()).toBe(1);

    const muitos = Array.from({ length: 22 }, (_, i) => ({
      id: `d-${i}`,
      titulo: `Cobrança ND — Armazenamento & Prestação #${i + 1}`,
      categoria: i % 2 === 0 ? 'Armazenamento' : 'Reembolso',
      empresa_nome: i % 3 === 0 ? 'WELLA' : i % 3 === 1 ? 'TIROLEZ' : 'YPÊ',
      numero_documento: String(5370 + i),
      competencia: 'DEZEMBRO-26',
      valor: 250 + i * 35,
      valor_recebido: i % 4 === 0 ? 250 + i * 35 : 0,
      status: i % 4 === 0 ? 'recebido' : i % 3 === 0 ? 'programado' : 'lancado',
      data_vencimento: i % 2 === 0 ? '2026-12-10' : '2026-12-28',
      data_programada: i % 3 === 0 ? '2027-01-05' : null,
      data_recebimento: i % 4 === 0 ? '2026-12-22' : null,
      total_cobrancas: i % 5 === 0 ? 2 : 0,
    }));

    const bytes = await gerarPdfDespesasBytes(muitos, {
      titulo: 'Controle Geral — Dezembro/26',
      referencia: REF,
    });
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(3);
  });
});
