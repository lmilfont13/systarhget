import { describe, expect, it } from 'vitest';
import {
  conciliarExtratoComDespesas,
  extrairInfoConciliacaoExtrato,
  foiConciliadaNoExtrato,
  normalizarTransacoesExtrato,
  origemBaixaDespesa,
  parsearCsvExtrato,
  parsearExtratoBancario,
  parsearOfx,
  parsearTextoExtratoPdf,
} from './conciliacaoExtrato';

const OFX_SGML = `
OFXHEADER:100
DATA:OFXSGML
<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261228120000[-3:BRT]
<TRNAMT>600.00
<FITID>20261228001
<MEMO>PIX RECEBIDO EVER IRWIN ND 5392
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261228130000[-3:BRT]
<TRNAMT>-149.90
<FITID>20261228002
<NAME>CORREIOS
<MEMO>CORREIOS FRETE
</STMTTRN>
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

const OFX_XML = `<?xml version="1.0" encoding="UTF-8"?>
<OFX>
  <BANKTRANLIST>
    <STMTTRN>
      <TRNTYPE>CREDIT</TRNTYPE>
      <DTPOSTED>20261229</DTPOSTED>
      <TRNAMT>380.00</TRNAMT>
      <FITID>XML-01</FITID>
      <NAME>WELLA &amp; CIA</NAME>
      <MEMO>TED RECIBO 0005395</MEMO>
    </STMTTRN>
  </BANKTRANLIST>
</OFX>`;

describe('parsearOfx', () => {
  it('interpreta OFX 1.x SGML sem tags de fechamento', () => {
    const txs = parsearOfx(OFX_SGML);
    expect(txs).toHaveLength(2);
    expect(txs[0]).toEqual({
      id: '20261228001',
      data: '2026-12-28',
      valor: 600,
      descricao: 'PIX RECEBIDO EVER IRWIN ND 5392',
      tipo: 'CREDIT',
    });
    expect(txs[1].valor).toBe(-149.9);
    expect(txs[1].descricao).toContain('CORREIOS');
  });

  it('interpreta OFX 2.x XML e entidades HTML', () => {
    const txs = parsearOfx(OFX_XML);
    expect(txs).toHaveLength(1);
    expect(txs[0].id).toBe('XML-01');
    expect(txs[0].data).toBe('2026-12-29');
    expect(txs[0].valor).toBe(380);
    expect(txs[0].descricao).toContain('WELLA & CIA');
  });
});

describe('parsearCsvExtrato', () => {
  it('detecta separador ponto e vírgula, aspas e moeda BR', () => {
    const csv = `\uFEFFData;Histórico;Valor;ID
28/12/2026;"PIX RECEBIDO; WELLA";R$ 1.234,56;TX1
29/12/2026;TARIFA BANCARIA;-15,90;TX2`;
    const txs = parsearCsvExtrato(csv);
    expect(txs).toHaveLength(2);
    expect(txs[0]).toEqual({
      id: 'TX1',
      data: '2026-12-28',
      valor: 1234.56,
      descricao: 'PIX RECEBIDO; WELLA',
      tipo: 'CREDIT',
    });
    expect(txs[1].valor).toBe(-15.9);
  });

  it('detecta formato vírgula e moeda US', () => {
    const csv = `Date,Description,Amount
2026-12-30,"TED TIROLEZ 450",450.00
2026-12-30,"FORNECEDOR XYZ",-200.50`;
    const txs = parsearCsvExtrato(csv);
    expect(txs).toHaveLength(2);
    expect(txs[0].valor).toBe(450);
    expect(txs[1].valor).toBe(-200.5);
  });
});

describe('parsearExtratoBancario', () => {
  it('detecta OFX mesmo quando enviado com extensão .txt', () => {
    const txs = parsearExtratoBancario('extrato.txt', OFX_SGML);
    expect(txs).toHaveLength(2);
  });
});

describe('parsearTextoExtratoPdf', () => {
  it('interpreta linhas Itaú/Bradesco com coluna de saldo acumulado', () => {
    const texto = `
Extrato Mensal - Periodo: 01/12/2026 a 31/12/2026
01/12/2026 SALDO ANTERIOR 5.000,00
05/12/2026 PIX RECEBIDO WELLA ND 5395 380,00 5.380,00
06/12/2026 PAGAMENTO BOLETO CORREIOS -149,90 5.230,10
07/12/2026 SALDO ATUAL 5.230,10
`;
    const txs = parsearTextoExtratoPdf(texto);
    expect(txs).toHaveLength(2);
    expect(txs[0].data).toBe('2026-12-05');
    expect(txs[0].valor).toBe(380);
    expect(txs[0].tipo).toBe('CREDIT');
    expect(txs[0].descricao).toContain('WELLA');
    expect(txs[1].valor).toBe(-149.9);
    expect(txs[1].tipo).toBe('DEBIT');
  });

  it('interpreta linhas BB/Caixa com sufixo C/D e datas curtas DD/MM', () => {
    const texto = `
Banco do Brasil - DEZEMBRO 2026
10/12 TED RECEBIDA TIROLEZ 450,00 C
11/12 TARIFA MENSALIDADE 45,90 D
12/12 SALDO DO DIA 1.200,00 C
`;
    const txs = parsearTextoExtratoPdf(texto);
    expect(txs).toHaveLength(2);
    expect(txs[0]).toMatchObject({ data: '2026-12-10', valor: 450, tipo: 'CREDIT' });
    expect(txs[1]).toMatchObject({ data: '2026-12-11', valor: -45.9, tipo: 'DEBIT' });
  });

  it('interpreta linhas Inter/Nubank com + R$ e - R$ e continuação de linha', () => {
    const texto = `
Extrato Cora 2026
15/12/2026 PIX RECEBIDO EVER IRWIN + R$ 600,00
16/12/2026 PIX ENVIADO FORNECEDOR
- R$ 210,50
TOTAL ENTRADAS 600,00
`;
    const txs = parsearTextoExtratoPdf(texto);
    expect(txs).toHaveLength(2);
    expect(txs[0]).toMatchObject({ data: '2026-12-15', valor: 600, tipo: 'CREDIT' });
    expect(txs[1]).toMatchObject({ data: '2026-12-16', valor: -210.5, tipo: 'DEBIT' });
  });
  it('interpreta extrato agrupado por data estilo Nubank PJ (Total de entradas / saídas)', () => {
    const texto = `
Saldo do dia 3.935,99
23 DEZ 2026 Total de entradas + 7.045,00
Transferência Recebida TOP SERVICE SERVICOS E SISTEMA - 00.973.749 7.045,00
/0001-15 - ITAÚ UNIBANCO S.A. (0341) Agência:
8139 Conta: 1579-9
Total de saídas - 200,00
Pagamento efetuado ENERGIA 200,00
`;
    const txs = parsearTextoExtratoPdf(texto);
    expect(txs).toHaveLength(2);
    expect(txs[0].data).toBe('2026-12-23');
    expect(txs[0].valor).toBe(7045);
    expect(txs[0].tipo).toBe('CREDIT');
    expect(txs[0].descricao).toContain('TOP SERVICE');
    expect(txs[0].descricao).toContain('ITAÚ UNIBANCO');
    expect(txs[1].data).toBe('2026-12-23');
    expect(txs[1].valor).toBe(-200);
    expect(txs[1].tipo).toBe('DEBIT');
  });

  it('suporta valor na linha seguinte, NBSP e prioriza "Transferência Recebida" sobre seção anterior', () => {
    const texto = `
Total de saídas 23 DEZ 2026 - 500,00
Transferência Recebida TOP SERVICE SERVICOS E SISTEMA - 00.973.749
7.045,00\u00A0
`;
    const txs = parsearTextoExtratoPdf(texto);
    expect(txs).toHaveLength(1);
    expect(txs[0].data).toBe('2026-12-23');
    expect(txs[0].valor).toBe(7045);
    expect(txs[0].tipo).toBe('CREDIT');
    expect(txs[0].descricao).toContain('TOP SERVICE');
  });

  it('normaliza decimal fragmentado, ignora total em linha seguinte e une movimento Nubank em 3 linhas', () => {
    const texto = `
23 DEZ 2026 Total de entradas
+ 7.045 ,00
Transferência Recebida
TOP SERVICE SERVICOS E SISTEMA - 00.973.749/0001-15
7.045 ,00
Total de saídas
- 505,60
Pagamento de boleto efetuado
OPEN HOUSE COWORKING
505,60
`;
    const txs = parsearTextoExtratoPdf(texto);
    expect(txs).toHaveLength(2);
    expect(txs[0]).toMatchObject({ data: '2026-12-23', valor: 7045, tipo: 'CREDIT' });
    expect(txs[0].descricao).toContain('TOP SERVICE');
    expect(txs[1]).toMatchObject({ data: '2026-12-23', valor: -505.6, tipo: 'DEBIT' });
    expect(txs[1].descricao).toContain('OPEN HOUSE');
  });
});

describe('normalizarTransacoesExtrato', () => {
  it('normaliza créditos/débitos da IA, alinha sinal pelo tipo e ignora linhas de saldo', () => {
    const brutas = [
      { data: '28/12/2026', descricao: 'PIX RECEBIDO WELLA 5395', valor: '380,00', tipo: 'CREDIT' },
      { data: '2026-12-28', descricao: 'BOLETO CORREIOS', valor: 150, tipo: 'DEBIT' },
      { data: '2026-12-28', descricao: 'SALDO ANTERIOR', valor: 5000, tipo: 'CREDIT' },
      { data: '2026-12-28', descricao: 'Saldo do dia', valor: 5230, tipo: 'CREDIT' },
      { data: '2026-12-28', descricao: 'LANCAMENTO ZERO', valor: 0, tipo: 'CREDIT' },
    ];
    const txs = normalizarTransacoesExtrato(brutas);
    expect(txs).toHaveLength(2);
    expect(txs[0]).toEqual({
      id: 'pdf-2026-12-28-0',
      data: '2026-12-28',
      valor: 380,
      descricao: 'PIX RECEBIDO WELLA 5395',
      tipo: 'CREDIT',
    });
    expect(txs[1].valor).toBe(-150);
    expect(txs[1].tipo).toBe('DEBIT');

    const res = conciliarExtratoComDespesas(
      txs,
      [{ id: 'd1', direcao: 'a_receber', status: 'lancado', empresa_nome: 'WELLA', numero_documento: '0005395', valor: 380 }],
      { direcao: 'a_receber' },
    );
    expect(res.conciliados).toHaveLength(1);
    expect(res.conciliados[0].confianca).toBe('alta');
  });
});

describe('conciliarExtratoComDespesas', () => {
  it('prioriza match por documento e cliente com confiança alta e evita match duplicado', () => {
    const txs = [
      { id: 't1', data: '2026-12-28', valor: 380, descricao: 'PIX WELLA RECIBO 5395', tipo: 'CREDIT' },
      { id: 't2', data: '2026-12-28', valor: 380, descricao: 'DEPOSITO NAO IDENTIFICADO', tipo: 'CREDIT' },
      { id: 't3', data: '2026-12-29', valor: 999, descricao: 'OUTRO CREDITO', tipo: 'CREDIT' },
      { id: 't4', data: '2026-12-28', valor: -150, descricao: 'DEBITO CORREIOS', tipo: 'DEBIT' },
    ];
    const despesas = [
      { id: 'd1', direcao: 'a_receber', status: 'lancado', empresa_nome: 'WELLA', numero_documento: '0005395', valor: 380, data_vencimento: '2026-12-28' },
      { id: 'd2', direcao: 'a_receber', status: 'programado', empresa_nome: 'TIROLEZ', numero_documento: '0005400', valor: 380, data_programada: '2026-12-30' },
      { id: 'd3', direcao: 'a_receber', status: 'recebido', empresa_nome: 'WELLA', numero_documento: '0005395', valor: 380 },
      { id: 'd4', direcao: 'a_pagar', status: 'lancado', empresa_nome: 'CORREIOS', valor: 150 },
    ];

    const res = conciliarExtratoComDespesas(txs, despesas, { direcao: 'a_receber' });
    expect(res.totalTransacoes).toBe(3);
    expect(res.conciliados).toHaveLength(2);
    expect(res.semMatch).toHaveLength(1);
    expect(res.semMatch[0].id).toBe('t3');

    const matchWella = res.conciliados.find((m) => m.transacao.id === 't1');
    expect(matchWella?.despesa.id).toBe('d1');
    expect(matchWella?.confianca).toBe('alta');
    expect(matchWella?.score).toBe(80); // doc (+50) + cliente (+30)

    const matchTirolez = res.conciliados.find((m) => m.transacao.id === 't2');
    expect(matchTirolez?.despesa.id).toBe('d2');
    expect(matchTirolez?.confianca).toBe('media'); // valor ambíguo (score 0)
    expect(res.totalValorSugerido).toBe(760);

    const resPagar = conciliarExtratoComDespesas(txs, despesas, { direcao: 'a_pagar' });
    expect(resPagar.conciliados).toHaveLength(1);
    expect(resPagar.conciliados[0].despesa.id).toBe('d4');
    expect(resPagar.conciliados[0].confianca).toBe('alta');
  });

  it('reconhece despesa já recebida como jaConciliados sem duplicar baixa', () => {
    const txs = [
      { id: 'nub-1', data: '2026-12-23', valor: 7045, descricao: 'Transferência Recebida TOP SERVICE SERVICOS E SISTEMA', tipo: 'CREDIT' },
    ];
    const despesas = [
      {
        id: 'nd-5384',
        direcao: 'a_receber',
        status: 'recebido',
        empresa_nome: 'GPS / TRADE TALENTOS',
        numero_documento: '0005384',
        titulo: 'ND 5384 - Comissão de Base',
        valor: 7045,
        valor_recebido: 7045,
        data_recebimento: '2026-12-24',
      },
    ];
    const res = conciliarExtratoComDespesas(txs, despesas, { direcao: 'a_receber' });
    expect(res.conciliados).toHaveLength(0);
    expect(res.semMatch).toHaveLength(0);
    expect(res.jaConciliados).toHaveLength(1);
    expect(res.jaConciliados[0].despesa.id).toBe('nd-5384');
    expect(res.jaConciliados[0].jaRecebido).toBe(true);
    expect(res.totalValorJaConciliado).toBe(7045);
  });

  it('reconcilia créditos e débitos juntos em direcao="todos", incluindo jaConciliados', () => {
    const txs = [
      { id: 't-in-1', data: '2026-12-23', valor: 7045, descricao: 'Transferência Recebida TOP SERVICE', tipo: 'CREDIT' },
      { id: 't-out-1', data: '2026-12-10', valor: -505.6, descricao: 'Pagamento de boleto OPEN HOUSE', tipo: 'DEBIT' },
      { id: 't-out-2', data: '2026-12-11', valor: -99.9, descricao: 'TARIFA AVULSA', tipo: 'DEBIT' },
    ];
    const despesas = [
      { id: 'nd-5384', direcao: 'a_receber', status: 'recebido', empresa_nome: 'GPS', numero_documento: '0005384', valor: 7045, valor_recebido: 7045, data_recebimento: '2026-12-24' },
      { id: 'oh-3912', direcao: 'a_pagar', status: 'lancado', empresa_nome: 'OPEN HOUSE COWORKING', numero_documento: '3912', valor: 505.6, data_vencimento: '2026-12-10' },
    ];
    const res = conciliarExtratoComDespesas(txs, despesas, { direcao: 'todos' });
    expect(res.totalTransacoes).toBe(3);
    expect(res.conciliados).toHaveLength(1);
    expect(res.conciliados[0].despesa.id).toBe('oh-3912');
    expect(res.jaConciliados).toHaveLength(1);
    expect(res.jaConciliados[0].despesa.id).toBe('nd-5384');
    expect(res.semMatch).toHaveLength(1);
    expect(res.semMatch[0].id).toBe('t-out-2');
    expect(res.totalValorSugerido).toBeCloseTo(505.6, 2);
    expect(res.totalValorJaConciliado).toBeCloseTo(7045, 2);
  });

  it('reconhece lote de 2 e 4 despesas abertas somando uma única transferência', () => {
    const despesas = [
      { id: 's1', direcao: 'a_receber', status: 'programado', empresa_nome: 'SHERWIN WILLIAMS', numero_documento: '5371', valor: 180, data_programada: '2026-12-07' },
      { id: 's2', direcao: 'a_receber', status: 'programado', empresa_nome: 'SHERWIN WILLIAMS', numero_documento: '5360', valor: 108.4, data_programada: '2026-12-07' },
      { id: 't1', direcao: 'a_receber', status: 'programado', empresa_nome: 'TIROLEZ', numero_documento: '5367', valor: 600, data_programada: '2026-12-07' },
      { id: 'w1', direcao: 'a_receber', status: 'programado', empresa_nome: 'WELLA', numero_documento: '5372', valor: 25, data_programada: '2026-12-07' },
    ];

    const res2 = conciliarExtratoComDespesas(
      [{ id: 'pix-sw', data: '2026-12-08', valor: 288.4, descricao: 'PIX RECEBIDO EVER', tipo: 'CREDIT' }],
      despesas,
      { direcao: 'a_receber' },
    );
    expect(res2.conciliados).toHaveLength(1);
    expect(res2.conciliados[0].ehLote).toBe(true);
    expect(res2.conciliados[0].despesas.map((d) => d.id).sort()).toEqual(['s1', 's2']);
    expect(res2.conciliados[0].confianca).toBe('alta');

    const res4 = conciliarExtratoComDespesas(
      [{ id: 'pix-4', data: '2026-12-08', valor: 913.4, descricao: 'TED RECEBIDA EVER', tipo: 'CREDIT' }],
      despesas,
      { direcao: 'a_receber' },
    );
    expect(res4.conciliados).toHaveLength(1);
    expect(res4.conciliados[0].ehLote).toBe(true);
    expect(res4.conciliados[0].despesas).toHaveLength(4);
    expect(res4.conciliados[0].confianca).toBe('alta');
  });

  it('associa despesa em aberto com valor zerado quando número de documento aparece na descrição', () => {
    const txs = [
      { id: 'tx-z', data: '2026-12-28', valor: 450, descricao: 'PIX RECEBIDO TIROLEZ ND 5392', tipo: 'CREDIT' },
    ];
    const despesas = [
      { id: 'nd-5392', direcao: 'a_receber', status: 'lancado', empresa_nome: 'TIROLEZ', numero_documento: '0005392', valor: 0 },
    ];
    const res = conciliarExtratoComDespesas(txs, despesas, { direcao: 'a_receber' });
    expect(res.conciliados).toHaveLength(1);
    expect(res.conciliados[0].despesa.id).toBe('nd-5392');
    expect(res.conciliados[0].ehLote).toBe(false);
    expect(res.conciliados[0].confianca).toBe('media');
    expect(res.conciliados[0].motivos[0]).toContain('valor em aberto zerado');
  });

  it('identifica carimbo persistido via foiConciliadaNoExtrato', () => {
    expect(foiConciliadaNoExtrato({ observacoes: 'Conciliado via extrato (nubank.pdf) em 23/12/2026 | Nota' })).toBe(true);
    expect(foiConciliadaNoExtrato({ observacoes: 'Pago via PIX sem registro' })).toBe(false);
    expect(foiConciliadaNoExtrato(null)).toBe(false);
  });

  it('classifica origemBaixaDespesa e extrai detalhes da conciliação no extrato', () => {
    const comExtrato = {
      status: 'recebido',
      observacoes: 'Conciliado via extrato (nubank.pdf) em 23/12/2026 | Chamado 1944880',
    };
    const manual = { status: 'recebido', observacoes: 'Baixado pelo financeiro' };
    const abertaComCarimboAntigo = { status: 'lancado', observacoes: comExtrato.observacoes };
    const cancelada = { status: 'cancelado', observacoes: '' };

    expect(origemBaixaDespesa(comExtrato)).toBe('extrato');
    expect(origemBaixaDespesa(manual)).toBe('manual');
    expect(origemBaixaDespesa(abertaComCarimboAntigo)).toBeNull();
    expect(origemBaixaDespesa(cancelada)).toBeNull();
    expect(origemBaixaDespesa(null)).toBeNull();

    expect(extrairInfoConciliacaoExtrato(comExtrato)).toBe('Conciliado via extrato (nubank.pdf) em 23/12/2026');
    expect(extrairInfoConciliacaoExtrato({
      observacoes: 'Nota inicial | Conciliado via extrato em lote (extrato.pdf, R$ 913,40) em 08/12/2026 | Final',
    })).toBe('Conciliado via extrato em lote (extrato.pdf, R$ 913,40) em 08/12/2026');
    expect(extrairInfoConciliacaoExtrato(manual)).toBe('');
  });
});
