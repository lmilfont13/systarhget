import { describe, expect, it } from 'vitest';
import {
  avaliarEtapaReguaDespesa,
  CONFIG_REGUA_PADRAO,
  gerarDisparosRegua,
} from './reguaCobranca';

const REF = new Date(2026, 11, 25, 9, 0, 0); // 25/12/2026

describe('avaliarEtapaReguaDespesa', () => {
  it('retorna null para despesas pagas, canceladas ou a pagar', () => {
    expect(avaliarEtapaReguaDespesa({ status: 'recebido', data_vencimento: '2026-12-01' }, CONFIG_REGUA_PADRAO, REF)).toBeNull();
    expect(avaliarEtapaReguaDespesa({ status: 'cancelado', data_vencimento: '2026-12-01' }, CONFIG_REGUA_PADRAO, REF)).toBeNull();
    expect(avaliarEtapaReguaDespesa({ direcao: 'a_pagar', status: 'lancado', data_vencimento: '2026-12-01' }, CONFIG_REGUA_PADRAO, REF)).toBeNull();
  });

  it('classifica D-2, D+1, D+5 e D+10 corretamente', () => {
    expect(
      avaliarEtapaReguaDespesa({ status: 'lancado', data_vencimento: '2026-12-27' }, CONFIG_REGUA_PADRAO, REF)?.etapa,
    ).toBe('D-2');
    expect(
      avaliarEtapaReguaDespesa({ status: 'lancado', data_vencimento: '2026-12-24' }, CONFIG_REGUA_PADRAO, REF)?.etapa,
    ).toBe('D+1');
    const d5 = avaliarEtapaReguaDespesa({ status: 'lancado', data_vencimento: '2026-12-19' }, CONFIG_REGUA_PADRAO, REF);
    expect(d5?.etapa).toBe('D+5');
    expect(d5?.escalonar).toBe(true);
    const d10 = avaliarEtapaReguaDespesa({ status: 'lancado', data_vencimento: '2026-12-10' }, CONFIG_REGUA_PADRAO, REF);
    expect(d10?.etapa).toBe('D+10');
    expect(d10?.escalonar).toBe(true);
  });
});

describe('gerarDisparosRegua', () => {
  it('respeita clientes automáticos, duplicidades na fila e follow-up CLT', () => {
    const config = {
      ...CONFIG_REGUA_PADRAO,
      modo: 'aprovar',
      clientes_automaticos: ['WELLA'],
      cc_escalonamento: 'diretoria@tarhget.com.br',
    };
    const despesas = [
      { id: 'd1', direcao: 'a_receber', status: 'lancado', empresa_nome: 'WELLA', titulo: 'Armazenamento', valor: 380, data_vencimento: '2026-12-20', contato_email: 'fin@wella.com' },
      { id: 'd2', direcao: 'a_receber', status: 'lancado', empresa_nome: 'TIROLEZ', titulo: 'Logística', valor: 450, data_vencimento: '2026-12-24', contato_email: 'fin@tirolez.com' },
      { id: 'd3', direcao: 'a_receber', status: 'lancado', empresa_nome: 'SANOFI', titulo: 'Já na fila', valor: 200, data_vencimento: '2026-12-24', contato_email: 'fin@sanofi.com' },
      { id: 'd4', direcao: 'a_receber', status: 'recebido', empresa_nome: 'WELLA', titulo: 'Pago', valor: 100, data_vencimento: '2026-12-01' },
    ];
    const homologacoes = [
      {
        id: 'h1',
        candidato_nome: 'Joao Teste',
        empresa_nome: 'SANOFI',
        tipo_contratacao: 'Homologação (PD)',
        status: 'pendente',
        data_desligamento: '2026-12-17', // limite 27/12 -> 2d restantes <= 3
        documentos_entregues: [],
      },
      {
        id: 'h2',
        candidato_nome: 'Maria Cobrada',
        empresa_nome: 'KENVUE',
        tipo_contratacao: 'Homologação (PD)',
        status: 'pendente',
        data_desligamento: '2026-12-16',
        documentos_entregues: [],
      },
    ];
    const filaExistente = [
      { origem: 'despesa', despesa_id: 'd3', etapa: 'D+1', status: 'pendente' },
    ];
    const cobrancasRecentes = [
      { contratacao_id: 'h2', enviado_em: '2026-12-25T05:00:00Z' },
    ];

    const res = gerarDisparosRegua({
      despesas,
      homologacoes,
      config,
      filaExistente,
      cobrancasRecentes,
      referencia: REF,
    });

    expect(res).toHaveLength(3);
    const wella = res.find((r) => r.despesa_id === 'd1');
    expect(wella?.autoEnviar).toBe(true);
    expect(wella?.etapa).toBe('D+5');
    expect(wella?.cc).toContain('diretoria@tarhget.com.br');

    const tirolez = res.find((r) => r.despesa_id === 'd2');
    expect(tirolez?.autoEnviar).toBe(false);
    expect(tirolez?.etapa).toBe('D+1');

    const hom = res.find((r) => r.contratacao_id === 'h1');
    expect(hom?.origem).toBe('homologacao');
    expect(hom?.etapa).toBe('CLT_D2');
  });
});
