import { describe, expect, it } from 'vitest';
import {
  buscarItensEstoqueDoPromotor,
  formatarAtivosDeEstoque,
} from './estoqueHomologacao';

describe('buscarItensEstoqueDoPromotor e formatarAtivosDeEstoque', () => {
  const itens = [
    { id: 1, nomeNovo: 'CAMISA POLO', tamanho: 'G', tipo: 'Uniforme', tipoAssociacao: 'PROMOTOR', nomeAssociacao: 'MARIA SILVA SOUZA' },
    { id: 2, nomeNovo: 'CAMISA POLO', tamanho: 'G', tipo: 'Uniforme', tipoAssociacao: 'PROMOTOR', nomeAssociacao: 'MARIA SOUZA' },
    { id: 3, nomeNovo: 'CELULAR', modelo: 'GALAXY A13', imei: '352967123456789', tipo: 'Celular', tipoAssociacao: 'PROMOTOR', nomeAssociacao: 'OUTRO NOME', detalhes: 'Entregue CPF 123.456.789-01' },
    { id: 4, nomeNovo: 'CAMISA POLO', tamanho: 'M', tipo: 'Uniforme', tipoAssociacao: 'ESTOQUE', nomeAssociacao: 'MARIA SILVA SOUZA' },
    { id: 5, nomeNovo: 'COLETE', tamanho: 'GG', tipo: 'EPI', tipoAssociacao: 'PROMOTOR', nomeAssociacao: 'JOAO PEDRO' },
  ];

  it('encontra itens por nome exato, tokens significativos ou CPF e ignora ESTOQUE', () => {
    const achados = buscarItensEstoqueDoPromotor(itens, {
      candidato_nome: 'Maria Silva Souza',
      cpf: '12345678901',
    });
    expect(achados.map((i) => i.id)).toEqual([1, 2, 3]);
  });

  it('agrupa e formata o resumo para ativos_info', () => {
    const achados = buscarItensEstoqueDoPromotor(itens, {
      candidato_nome: 'Maria Silva Souza',
      cpf: '12345678901',
    });
    const resumo = formatarAtivosDeEstoque(achados);
    expect(resumo).toContain('2x CAMISA POLO (G)');
    expect(resumo).toContain('1x CELULAR (GALAXY A13, IMEI 352967123456789)');
  });
});
