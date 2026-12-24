import { describe, expect, it } from 'vitest';
import {
  avaliarSituacaoDespesa,
  calcularResumoDespesas,
  encontrarDespesaCorrespondente,
  extrairCompetenciaDespesa,
  gerarCobrancaLoteDespesasPorCliente,
  gerarCsvDespesas,
  gerarMensagemCobrancaDespesa,
  mesclarDespesaExtraida,
  montarLinkWhatsApp,
  ordenarDespesasPorUrgencia,
} from './despesas';

const REF = new Date(2026, 11, 24, 10, 0, 0); // 24/12/2026

describe('montarLinkWhatsApp', () => {
  it('adiciona 55 para números brasileiros de 10 ou 11 dígitos', () => {
    const link = montarLinkWhatsApp('(85) 99999-1234', 'Olá teste');
    expect(link).toBe('https://wa.me/5585999991234?text=Ol%C3%A1%20teste');
  });

  it('mantém DDI quando já tem 12+ dígitos e retorna null para inválidos', () => {
    expect(montarLinkWhatsApp('+55 85 98888-7777', 'Oi')).toContain('https://wa.me/5585988887777');
    expect(montarLinkWhatsApp('12345', 'Oi')).toBeNull();
    expect(montarLinkWhatsApp('', 'Oi')).toBeNull();
  });
});

describe('avaliarSituacaoDespesa', () => {
  it('identifica vencida, vence hoje, vence em breve, programada e recebida', () => {
    const venc = avaliarSituacaoDespesa({ status: 'lancado', data_vencimento: '2026-12-20' }, REF);
    expect(venc.situacao).toBe('vencida');
    expect(venc.vencida).toBe(true);
    expect(venc.diasAtraso).toBe(4);

    const hoje = avaliarSituacaoDespesa({ status: 'lancado', data_vencimento: '2026-12-24' }, REF);
    expect(hoje.situacao).toBe('vence_hoje');
    expect(hoje.diasAteVencimento).toBe(0);

    const breve = avaliarSituacaoDespesa({ status: 'programado', data_programada: '2026-12-29' }, REF);
    expect(breve.situacao).toBe('vence_breve');
    expect(breve.diasAteVencimento).toBe(5);

    const prog = avaliarSituacaoDespesa({ status: 'programado', data_programada: '2027-01-10' }, REF);
    expect(prog.situacao).toBe('programada');

    const rec = avaliarSituacaoDespesa({ status: 'recebido', data_vencimento: '2026-12-01' }, REF);
    expect(rec.situacao).toBe('recebida');
    expect(rec.vencida).toBe(false);
  });

  it('usa data_programada como referência quando status é programado', () => {
    const av = avaliarSituacaoDespesa(
      { status: 'programado', data_vencimento: '2026-12-10', data_programada: '2026-12-28' },
      REF,
    );
    expect(av.vencida).toBe(false);
    expect(av.situacao).toBe('vence_breve');
    expect(av.dataReferencia).toBe('2026-12-28');
  });
});

describe('ordenarDespesasPorUrgencia e calcularResumoDespesas', () => {
  const lista = [
    { id: '1', status: 'recebido', valor: 500, valor_recebido: 500, data_vencimento: '2026-12-10' },
    { id: '2', status: 'lancado', valor: 300, data_vencimento: '2026-12-22' }, // 2d atraso
    { id: '3', status: 'lancado', valor: 1000, data_vencimento: '2026-12-15' }, // 9d atraso
    { id: '4', status: 'programado', valor: 200, data_programada: '2026-12-26' }, // vence em 2d
    { id: '5', status: 'cancelado', valor: 999, data_vencimento: '2026-12-01' },
  ];

  it('ordena mais atrasadas primeiro e concluídas/canceladas por último', () => {
    const ord = ordenarDespesasPorUrgencia(lista, REF);
    expect(ord.map((x) => x.id)).toEqual(['3', '2', '4', '1', '5']);
  });

  it('calcula totais corretos ignorando canceladas', () => {
    const r = calcularResumoDespesas(lista, REF);
    expect(r.vencido).toBe(1300);
    expect(r.qtdVencido).toBe(2);
    expect(r.vence7d).toBe(200);
    expect(r.qtdVence7d).toBe(1);
    expect(r.programado).toBe(200);
    expect(r.lancado).toBe(1300);
    expect(r.recebido).toBe(500);
    expect(r.aberto).toBe(1500);
    expect(r.taxaRecebimentoPct).toBe(25);
  });
});

describe('mensagens de cobrança e CSV', () => {
  it('gera cobrança individual com dias de atraso e assinatura Tarhget', () => {
    const msg = gerarMensagemCobrancaDespesa({
      titulo: 'Armazenamento MPDV',
      empresa_nome: 'WELLA',
      numero_documento: '0005395',
      competencia: 'DEZEMBRO-26',
      valor: 380,
      status: 'lancado',
      data_vencimento: '2026-12-19',
      contato_nome: 'Monique',
    }, REF);

    expect(msg.assunto).toContain('Cobrança em atraso (5d)');
    expect(msg.corpoEmail).toContain('Prezado(a) Monique');
    expect(msg.corpoEmail).toContain('0005395');
    expect(msg.corpoEmail).toContain('Tarhget Log Consultoria e Serviços LTDA');
    expect(msg.textoWhatsApp).toContain('WELLA');
  });

  it('agrupa cobrança em lote apenas de vencidos a_receber por cliente', () => {
    const lotes = gerarCobrancaLoteDespesasPorCliente([
      { id: '1', direcao: 'a_receber', empresa_nome: 'WELLA', titulo: 'Item A', valor: 300, status: 'lancado', data_vencimento: '2026-12-15', contato_email: 'a@wella.com', contato_telefone: '85999990000' },
      { id: '2', direcao: 'a_receber', empresa_nome: 'WELLA', titulo: 'Item B', valor: 100, status: 'lancado', data_vencimento: '2026-12-20' },
      { id: '3', direcao: 'a_pagar', empresa_nome: 'WELLA', titulo: 'Pagar', valor: 50, status: 'lancado', data_vencimento: '2026-12-10' },
      { id: '4', direcao: 'a_receber', empresa_nome: 'TIROLEZ', titulo: 'Futuro', valor: 450, status: 'lancado', data_vencimento: '2026-12-30' },
    ], REF);

    expect(lotes).toHaveLength(1);
    expect(lotes[0].cliente).toBe('WELLA');
    expect(lotes[0].total).toBe(400);
    expect(lotes[0].email).toBe('a@wella.com');
    expect(lotes[0].itens).toHaveLength(2);
  });

  it('gera CSV com BOM e extrai competência YYYY-MM', () => {
    const csv = gerarCsvDespesas([{ titulo: 'Frete', direcao: 'a_receber', status: 'lancado', valor: 125.5, data_vencimento: '2026-12-15' }]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('125,50');
    expect(extrairCompetenciaDespesa({ data_vencimento: '2026-12-15' })).toBe('2026-12');
  });
});

describe('merge inteligente de despesas vindas de e-mail', () => {
  it('casa e-mail de programação com recibo emitido em Reembolsos pelo nº do documento', () => {
    const existentes = [
      {
        id: 'd1',
        titulo: 'Armazenamento MPDV',
        empresa_nome: 'WELLA',
        numero_documento: '0005395',
        valor: 380,
        status: 'lancado',
        data_programada: null,
        contato_email: '',
      },
    ];
    const extraida = {
      titulo: 'RES: Recibo 5395 Wella',
      empresa_nome: 'WELLA',
      numero_documento: '5395',
      valor: 380,
      status: 'programado',
      data_programada: '2027-01-05',
      contato_email: 'financeiro@wella.com',
    };

    const match = encontrarDespesaCorrespondente(extraida, existentes);
    expect(match?.id).toBe('d1');

    const merged = mesclarDespesaExtraida(match, extraida);
    expect(merged.status).toBe('programado');
    expect(merged.data_programada).toBe('2027-01-05');
    expect(merged.contato_email).toBe('financeiro@wella.com');
  });

  it('casa por cliente + valor + competência e nunca rebaixa recebido para lancado', () => {
    const existentes = [
      {
        id: 'd2',
        empresa_nome: 'TIROLEZ',
        competencia: 'DEZEMBRO-26',
        valor: 450,
        valor_recebido: 450,
        status: 'recebido',
        data_recebimento: '2026-12-20',
      },
    ];
    const extraida = {
      empresa_nome: 'Tirolez',
      competencia: 'DEZEMBRO-26',
      valor: 450,
      status: 'lancado',
      observacoes: 'E-mail antigo de envio',
    };
    const match = encontrarDespesaCorrespondente(extraida, existentes);
    expect(match?.id).toBe('d2');

    const merged = mesclarDespesaExtraida(match, extraida);
    expect(merged.status).toBe('recebido');
    expect(merged.valor_recebido).toBe(450);
    expect(merged.data_recebimento).toBe('2026-12-20');
  });

  it('mantém sempre a data_programada mais recente e não mescla competências diferentes', () => {
    const atual = {
      id: 'd3',
      empresa_nome: 'EVER (IRWIN)',
      numero_documento: '0005392',
      competencia: 'DEZEMBRO-26',
      valor: 0,
      status: 'programado',
      data_programada: '2026-12-28',
    };
    const antiga = {
      empresa_nome: 'EVER (IRWIN)',
      numero_documento: '0005392',
      competencia: 'DEZEMBRO-26',
      valor: 600,
      status: 'programado',
      data_programada: '2026-11-30',
    };
    const merged = mesclarDespesaExtraida(atual, antiga);
    expect(merged.data_programada).toBe('2026-12-28');
    expect(merged.valor).toBe(600);

    const outroMes = {
      empresa_nome: 'EVER (IRWIN)',
      numero_documento: '0005392',
      competencia: 'NOVEMBRO-26',
      valor: 600,
      status: 'programado',
      data_programada: '2026-11-30',
    };
    expect(encontrarDespesaCorrespondente(outroMes, [atual])).toBeNull();

    const lancada = {
      id: 'd4',
      empresa_nome: 'WELLA',
      valor: 380,
      status: 'lancado',
      data_programada: null,
    };
    const prog = mesclarDespesaExtraida(lancada, {
      status: 'lancado',
      data_programada: '2027-01-05',
    });
    expect(prog.status).toBe('programado');
    expect(prog.data_programada).toBe('2027-01-05');
  });
});
