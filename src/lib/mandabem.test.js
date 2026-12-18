import { describe, expect, it } from 'vitest';
import {
  calcularPeriodoAtalho,
  casarPromotor,
  conciliarEnvios,
  dataBrParaIso,
  formatarDataBr,
  gerarCsvEnvios,
  gerarPdfFaturaEmpresa,
  mascaraDataBr,
  resumirPorEmpresa,
} from './mandabem';

const funcionarios = [
  { id: 'f1', nome: 'Maria José da Silva', cpf: '123.456.789-00', empresa_id: 'e1', conta: 'COLGATE', cdc: '101' },
  { id: 'f2', nome: 'João Pedro Santos', cpf: '999.888.777-66', empresa_id: 'e2', conta: 'NESTLE', cdc: '202' },
];

const empresas = [
  { id: 'e1', nome: 'Agência Alpha', cnpj: '11.111.111/0001-11' },
  { id: 'e2', nome: 'Agência Beta', cnpj: '22.222.222/0001-22' },
];

describe('mandabem', () => {
  it('casa promotor por CPF mesmo com formatação diferente', () => {
    const res = casarPromotor({ destinatario: 'Outro Nome', cpf: '12345678900' }, funcionarios);
    expect(res.promotor?.id).toBe('f1');
    expect(res.confianca).toBe('cpf');
  });

  it('casa promotor por nome normalizado sem acento e caixa', () => {
    const res = casarPromotor({ destinatario: 'MARIA JOSE DA SILVA' }, funcionarios);
    expect(res.promotor?.id).toBe('f1');
    expect(res.confianca).toBe('nome');
  });

  it('casa promotor por nome parcial quando único', () => {
    const res = casarPromotor({ destinatario: 'Joao Santos' }, funcionarios);
    expect(res.promotor?.id).toBe('f2');
    expect(res.confianca).toBe('nome_parcial');
  });

  it('retorna nao_encontrado quando não bate', () => {
    const res = casarPromotor({ destinatario: 'Fulano Desconhecido' }, funcionarios);
    expect(res.promotor).toBeNull();
    expect(res.confianca).toBe('nao_encontrado');
  });

  it('concilia e resume por empresa corretamente', () => {
    const envios = [
      { id: '1', destinatario: 'Maria José da Silva', valor: 20.5 },
      { id: '2', destinatario: 'Desconhecido', valor: 15 },
    ];
    const itens = conciliarEnvios(envios, funcionarios);
    expect(itens).toHaveLength(2);
    expect(itens[0].empresaId).toBe('e1');
    expect(itens[1].empresaId).toBe('');

    const resumo = resumirPorEmpresa(itens, empresas);
    expect(resumo).toHaveLength(2);
    expect(resumo[0].empresaNome).toBe('Agência Alpha');
    expect(resumo[0].totalCobrado).toBe(20.5);
    expect(resumo[1].empresaId).toBe('');
    expect(resumo[1].totalCobrado).toBe(15);
  });

  it('gera CSV com BOM e valores formatados', () => {
    const itens = conciliarEnvios(
      [{ id: '1', destinatario: 'Maria José da Silva', valor: 24.5, rastreio: 'BR123SP', servico: 'PAC' }],
      funcionarios,
    );
    const csv = gerarCsvEnvios(itens, empresas, funcionarios);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Agência Alpha');
    expect(csv).toContain('24,50');
    expect(csv).toContain('BR123SP');
  });

  it('gera PDF de fatura por empresa válido', async () => {
    const itens = conciliarEnvios(
      [{ id: '1', destinatario: 'Maria José da Silva', valor: 24.5, rastreio: 'BR123SP', servico: 'PAC', data: '2026-12-18' }],
      funcionarios,
    );
    const bytes = await gerarPdfFaturaEmpresa({
      empresa: empresas[0],
      itens,
      funcionarios,
      periodo: { start_date: '2026-12-01', end_date: '2026-12-18' },
    });
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(500);
  });

  it('converte e mascara datas no padrão brasileiro', () => {
    expect(formatarDataBr('2026-11-19 12:54:08')).toBe('19/11/2026');
    expect(dataBrParaIso('19/11/2026')).toBe('2026-11-19');
    expect(dataBrParaIso('31/02/2026')).toBe('');
    expect(mascaraDataBr('18122026')).toBe('18/12/2026');
  });

  it('calcula atalhos de período corretamente', () => {
    const ref = new Date(2026, 11, 18); // 18/12/2026
    expect(calcularPeriodoAtalho('15d', ref)).toEqual({ inicio: '04/12/2026', fim: '18/12/2026' });
    expect(calcularPeriodoAtalho('mes_atual', ref)).toEqual({ inicio: '01/12/2026', fim: '18/12/2026' });
    expect(calcularPeriodoAtalho('mes_anterior', ref)).toEqual({ inicio: '01/11/2026', fim: '30/11/2026' });
  });
});
