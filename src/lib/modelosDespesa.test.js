import { describe, expect, it } from 'vitest';
import {
  aplicarPromotorNaDescricao,
  competenciaPorOffset,
  intervaloDaCompetencia,
  resolverVariaveisModelo,
} from './modelosDespesa';

describe('modelosDespesa', () => {
  it('calcula competência por offset de mês', () => {
    const ref = new Date(2026, 11, 18); // Dezembro 2026
    expect(competenciaPorOffset(0, ref)).toBe('DEZEMBRO-26');
    expect(competenciaPorOffset(1, ref)).toBe('JANEIRO-27');
    expect(competenciaPorOffset(-1, ref)).toBe('NOVEMBRO-26');
  });

  it('calcula intervalo de datas da competência', () => {
    expect(intervaloDaCompetencia('NOVEMBRO-26')).toEqual({
      start_date: '2026-11-01',
      end_date: '2026-11-30',
    });
    expect(intervaloDaCompetencia('DEZEMBRO-26')).toEqual({
      start_date: '2026-12-01',
      end_date: '2026-12-31',
    });
  });

  it('substitui variáveis dinâmicas na descrição do modelo', () => {
    const texto = resolverVariaveisModelo(
      'ARMAZENAMENTO {CLIENTE} - {COMPETENCIA} ({MES}/{ANO}) em {DATA}',
      {
        competencia: 'JANEIRO-27',
        data: '05/01/2027',
        cliente: 'WELLA',
        cidade: 'FORTALEZA',
      },
    );
    expect(texto).toBe('ARMAZENAMENTO WELLA - JANEIRO-27 (JANEIRO/2027) em 05/01/2027');
  });

  it('vincula e atualiza o nome do promotor na descrição sem duplicar', () => {
    const d1 = aplicarPromotorNaDescricao('18/12/26 Bota CA 40016 - Colaborador:', 'JOSE IGOR');
    expect(d1).toBe('18/12/26 Bota CA 40016 - Colaborador: JOSE IGOR');
    const d2 = aplicarPromotorNaDescricao(d1, 'MARIA SILVA');
    expect(d2).toBe('18/12/26 Bota CA 40016 - Colaborador: MARIA SILVA');
  });
});
