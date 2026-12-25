import { describe, expect, it } from 'vitest';
import { montarLoteMensalRecorrente } from './recorrentes';

const REF = new Date(2026, 11, 25, 10, 0, 0);

describe('montarLoteMensalRecorrente', () => {
  it('resolve variáveis dinâmicas, calcula vencimento e detecta itens já gerados', () => {
    const recorrentes = [
      {
        id: 'r1',
        nome: 'Wella Armazenamento',
        titulo_modelo: 'Armazenamento MPDV {COMPETENCIA}',
        empresa_nome: 'WELLA',
        valor: 380,
        dia_vencimento: 15,
        ativo: true,
      },
      {
        id: 'r2',
        nome: 'Tirolez Logística',
        titulo_modelo: 'Logística ({MES}/{ANO})',
        empresa_nome: 'TIROLEZ',
        valor: 450,
        dia_vencimento: 20,
        ativo: true,
      },
      {
        id: 'r3',
        nome: 'Inativo',
        titulo_modelo: 'Teste',
        empresa_nome: 'OUTRA',
        valor: 100,
        ativo: false,
      },
    ];
    const existentes = [
      {
        id: 'd1',
        empresa_nome: 'WELLA',
        competencia: 'JANEIRO-27',
        titulo: 'Armazenamento MPDV JANEIRO-27',
        valor: 380,
        status: 'lancado',
      },
    ];

    const lote = montarLoteMensalRecorrente(recorrentes, 'JANEIRO-27', existentes, REF);
    expect(lote).toHaveLength(2);
    expect(lote[0].jaGerada).toBe(true);
    expect(lote[0].payload.data_vencimento).toBe('2027-01-15');
    expect(lote[1].jaGerada).toBe(false);
    expect(lote[1].payload.titulo).toBe('Logística (JANEIRO/2027)');
    expect(lote[1].payload.data_vencimento).toBe('2027-01-20');
  });
});
