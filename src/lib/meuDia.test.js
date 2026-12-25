import { describe, expect, it } from 'vitest';
import { montarFilaMeuDia } from './meuDia';

const REF = new Date(2026, 11, 24, 9, 0, 0); // 24/12/2026

describe('montarFilaMeuDia', () => {
  it('retorna fila vazia quando não há pendências', () => {
    const res = montarFilaMeuDia({
      homologacoes: [{ id: 'h1', status: 'homologado', tipo_contratacao: 'Homologação (PD)', data_desligamento: '2026-12-01' }],
      exames: [{ id: 'e1', status: 'realizado', tipo_exame: 'Demissional' }],
      despesas: [{ id: 'd1', direcao: 'a_receber', status: 'recebido', valor: 500, data_vencimento: '2026-12-01' }],
      pedidosPendentes: 0,
      referencia: REF,
    });
    expect(res.itens).toHaveLength(0);
    expect(res.contadores).toEqual({ criticos: 0, urgentes: 0, atencao: 0, total: 0 });
  });

  it('classifica prioridades corretamente e evita duplicar homologação já emitida por CLT', () => {
    const res = montarFilaMeuDia({
      homologacoes: [
        {
          id: 'h-clt-venc',
          candidato_nome: 'Maria CLT Vencido',
          empresa_nome: 'SANOFI',
          tipo_contratacao: 'Homologação (PD)',
          status: 'pendente',
          data_desligamento: '2026-12-10', // limite 20/12 -> vencido 4d
          data_homologacao: '2026-12-24', // também hoje -> não deve duplicar!
          documentos_entregues: [],
        },
        {
          id: 'h-hoje',
          candidato_nome: 'João Agenda Hoje',
          empresa_nome: 'KENVUE',
          tipo_contratacao: 'Homologação (PD)',
          status: 'pendente',
          data_desligamento: '2026-12-20', // limite 30/12 -> 6d restantes
          data_homologacao: '2026-12-24', // hoje -> p2
          documentos_entregues: [],
        },
        {
          id: 'h-clt-urg',
          candidato_nome: 'Ana CLT Urgente',
          empresa_nome: 'WELLA',
          tipo_contratacao: 'Homologação (APT)',
          status: 'pendente',
          data_desligamento: '2026-12-16', // limite 26/12 -> 2d restantes -> p2
          documentos_entregues: [],
        },
      ],
      despesas: [
        {
          id: 'd-venc-menor',
          titulo: 'Frete Menor',
          direcao: 'a_receber',
          status: 'lancado',
          valor: 200,
          data_vencimento: '2026-12-20', // 4d atraso
        },
        {
          id: 'd-venc-maior-atraso',
          titulo: 'ND 5392',
          direcao: 'a_receber',
          status: 'lancado',
          valor: 800,
          data_vencimento: '2026-12-14', // 10d atraso
        },
        {
          id: 'd-pagar-ignorar',
          titulo: 'Conta Pagar',
          direcao: 'a_pagar',
          status: 'lancado',
          valor: 999,
          data_vencimento: '2026-12-01',
        },
        {
          id: 'd-breve',
          titulo: 'Reembolso Wella',
          direcao: 'a_receber',
          status: 'programado',
          valor: 380,
          data_programada: '2026-12-27', // 3d
        },
        {
          id: 'd-longe',
          titulo: 'Reembolso Futuro',
          direcao: 'a_receber',
          status: 'lancado',
          valor: 500,
          data_vencimento: '2027-01-10',
        },
      ],
      exames: [
        {
          id: 'ex-faltou',
          colaborador_nome: 'Pedro Faltou',
          tipo_exame: 'Demissional',
          status: 'faltou',
        },
        {
          id: 'ex-solicitar',
          colaborador_nome: 'Carla Solicitar',
          tipo_exame: 'Admissional',
          status: 'solicitar',
        },
      ],
      pedidosPendentes: 3,
      referencia: REF,
    });

    const ids = res.itens.map((i) => i.id);
    expect(ids).toContain('homol-clt-h-clt-venc');
    expect(ids).not.toContain('homol-agenda-h-clt-venc');
    expect(ids).toContain('homol-agenda-h-hoje');
    expect(ids).toContain('homol-clt-h-clt-urg');
    expect(ids).toContain('desp-venc-d-venc-maior-atraso');
    expect(ids).toContain('desp-venc-d-venc-menor');
    expect(ids).not.toContain('desp-venc-d-pagar-ignorar');
    expect(ids).toContain('desp-breve-d-breve');
    expect(ids).not.toContain('desp-breve-d-longe');
    expect(ids).toContain('pedidos-carta-pendentes');
    expect(ids).toContain('exame-aso-ex-faltou');
    expect(ids).toContain('exame-aso-ex-solicitar');

    // Ordem: p1 (criticos), depois p2 (urgentes), depois p3 (atencao)
    expect(res.contadores).toEqual({
      criticos: 3,
      urgentes: 5,
      atencao: 1,
      total: 9,
    });

    const idxMaiorAtraso = ids.indexOf('desp-venc-d-venc-maior-atraso');
    const idxMenorAtraso = ids.indexOf('desp-venc-d-venc-menor');
    expect(idxMaiorAtraso).toBeLessThan(idxMenorAtraso);
    expect(res.itens[res.itens.length - 1].id).toBe('exame-aso-ex-solicitar');
  });
});
