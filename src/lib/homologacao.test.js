import { describe, expect, it } from 'vitest';
import {
  avaliarSemaforoHomologacao,
  confrontarDocumentosLegais,
  cruzarComCadastro,
  documentosFaltantes,
  documentosObrigatorios,
  gerarEmailCobrancaDocs,
  gerarMensagemCobrancaDocs,
} from './homologacao';

const funcionarios = [
  { id: 'f1', nome: 'Maria José da Silva', cpf: '123.456.789-00', rg: '1234567', ctps: '99887' },
];

describe('homologacao', () => {
  it('identifica documentos faltantes conforme tipo de contratação', () => {
    const obgAutonomo = documentosObrigatorios('Autônomo');
    expect(obgAutonomo.map((d) => d.id)).toEqual([
      'rg',
      'cpf',
      'comprovante_residencia',
      'dados_bancarios',
      'pis',
    ]);
    const faltam = documentosFaltantes(['rg', 'cpf'], 'Autônomo');
    expect(faltam.map((d) => d.id)).toEqual(['comprovante_residencia', 'dados_bancarios', 'pis']);
  });

  it('cruza candidato com cadastro funcionarios e aproveita RG/CPF/CTPS', () => {
    const res = cruzarComCadastro({ candidato_nome: 'MARIA JOSE DA SILVA' }, funcionarios);
    expect(res.funcionario?.id).toBe('f1');
    expect(res.docsDoCadastro).toEqual(['cpf', 'rg', 'ctps']);
  });

  it('avalia semáforo como vermelho quando faltam docs e prazo <= 2 dias', () => {
    const hoje = new Date(2026, 11, 20);
    const av = avaliarSemaforoHomologacao(
      {
        tipo_contratacao: 'Autônomo',
        documentos_entregues: ['rg'],
        data_homologacao: '2026-12-21',
      },
      hoje,
    );
    expect(av.nivel).toBe('vermelho');
    expect(av.diasRestantes).toBe(1);
  });

  it('gera mensagem de cobrança listando apenas documentos faltantes', () => {
    const msg = gerarMensagemCobrancaDocs({
      candidato_nome: 'Carlos',
      empresa_nome: 'WELLA',
      tipo_contratacao: 'Autônomo',
      documentos_entregues: ['rg', 'cpf', 'comprovante_residencia'],
      data_homologacao: '2026-12-22',
    });
    expect(msg).toContain('Dados Bancários');
    expect(msg).toContain('PIS / PASEP / NIT');
    expect(msg).toContain('22/12/2026');
  });

  it('gera modelo de e-mail completo para cobrança de documentos faltantes', () => {
    const email = gerarEmailCobrancaDocs({
      candidato_nome: 'Mirna Dierle',
      empresa_nome: 'M. Dias Branco',
      tipo_contratacao: 'Autônomo',
      documentos_entregues: ['rg', 'cpf'],
      data_homologacao: '2026-12-22',
    });
    expect(email.assunto).toContain('Mirna Dierle');
    expect(email.assunto).toContain('22/12/2026');
    expect(email.corpo).toContain('Comprovante de Residência');
    expect(email.corpo).toContain('Tarhget Log');
  });

  it('confronta documentos recebidos com a exigência legal e destaca bloqueios de início', () => {
    const conf = confrontarDocumentosLegais(['rg', 'cpf'], 'CLT');
    expect(conf.totalRecebidos).toBe(2);
    expect(conf.conforme).toBe(false);
    expect(conf.bloqueiosAtivos.map((b) => b.id)).toContain('aso');
    expect(conf.bloqueiosAtivos.map((b) => b.id)).toContain('ctps');
    expect(conf.itens.find((i) => i.id === 'aso')?.baseLegal).toContain('NR-7');
  });
});
