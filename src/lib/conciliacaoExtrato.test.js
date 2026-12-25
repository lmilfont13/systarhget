import { describe, expect, it } from 'vitest';
import {
  conciliarExtratoComDespesas,
  normalizarTransacoesExtrato,
  parsearCsvExtrato,
  parsearExtratoBancario,
  parsearOfx,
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
});
