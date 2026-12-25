import { describe, expect, it } from 'vitest';
import {
  calcularPrazoMedioPagamento,
  montarDossieCliente360,
} from './cliente360';

const REF = new Date(2026, 11, 25, 10, 0, 0);

describe('calcularPrazoMedioPagamento', () => {
  it('retorna sem_dados quando não há pagamentos com vencimento', () => {
    expect(calcularPrazoMedioPagamento([{ status: 'lancado', valor: 100 }]).status).toBe('sem_dados');
  });

  it('calcula atraso médio real corretamente', () => {
    const res = calcularPrazoMedioPagamento([
      { direcao: 'a_receber', status: 'recebido', data_vencimento: '2026-12-10', data_recebimento: '2026-12-20' }, // +10
      { direcao: 'a_receber', status: 'recebido', data_vencimento: '2026-12-10', data_recebimento: '2026-12-22' }, // +12
      { direcao: 'a_pagar', status: 'recebido', data_vencimento: '2026-12-10', data_recebimento: '2026-12-01' }, // ignorar
    ]);
    expect(res.mediaDias).toBe(11);
    expect(res.amostra).toBe(2);
    expect(res.status).toBe('atrasado');
    expect(res.resumoTexto).toContain('11 dia(s) de atraso');
  });
});

describe('montarDossieCliente360', () => {
  it('agrega pessoas, homologações, exames, estoque, correios e financeiro por empresa', () => {
    const dossie = montarDossieCliente360(
      { id: 'emp-1', nome: 'WELLA' },
      {
        funcionarios: [
          { id: 'f1', empresa_id: 'emp-1', nome: 'Ana Souza', dados_extras: {} },
          { id: 'f2', empresa_id: 'emp-1', nome: 'Beto Lima', dados_extras: { Status: 'Desligado' } },
          { id: 'f3', empresa_id: 'emp-2', nome: 'Outra Empresa', dados_extras: {} },
        ],
        homologacoes: [
          { id: 'h1', empresa_id: 'emp-1', empresa_nome: 'WELLA', tipo_contratacao: 'Homologação (PD)', status: 'pendente', data_desligamento: '2026-12-15' },
        ],
        exames: [
          { id: 'e1', empresa_nome: 'WELLA', status: 'agendado' },
          { id: 'e2', empresa_nome: 'WELLA', status: 'realizado' },
        ],
        estoque: [
          { id: 1, empresa: 'WELLA', tipoAssociacao: 'PROMOTOR', nomeAssociacao: 'ANA SOUZA', nomeNovo: 'POLO' },
          { id: 2, empresa: 'WELLA', tipoAssociacao: 'ESTOQUE', nomeAssociacao: 'DEVOLUÇÃO', nomeNovo: 'COLETE' },
        ],
        despesas: [
          { id: 'd1', direcao: 'a_receber', empresa_nome: 'WELLA', status: 'recebido', valor: 380, valor_recebido: 380, data_vencimento: '2026-12-10', data_recebimento: '2026-12-12' },
          { id: 'd2', direcao: 'a_receber', empresa_nome: 'WELLA', status: 'lancado', valor: 200, data_vencimento: '2026-12-20' },
        ],
        solicitacoesCorreios: [
          { id: 10, promotor_nome: 'Ana Souza' },
          { id: 11, promotor_nome: 'Outra Pessoa' },
        ],
        referencia: REF,
      },
    );

    expect(dossie.pessoas.total).toBe(2);
    expect(dossie.pessoas.ativos).toBe(1);
    expect(dossie.homologacoes.abertas).toBe(1);
    expect(dossie.homologacoes.criticas).toBe(1);
    expect(dossie.exames.abertos).toBe(1);
    expect(dossie.estoque.totalItens).toBe(1);
    expect(dossie.correios.totalSolicitacoes).toBe(1);
    expect(dossie.financeiro.faturado).toBe(580);
    expect(dossie.financeiro.recebido).toBe(380);
    expect(dossie.financeiro.emAtraso).toBe(200);
    expect(dossie.financeiro.prazoMedio.mediaDias).toBe(2);
  });
});
