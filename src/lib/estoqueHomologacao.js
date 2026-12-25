import { supabase } from './supabase';
import { normalizarTexto, soDigitos } from './mandabem';

const CONECTIVOS = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);

function tokensSignificativos(nome) {
  return normalizarTexto(nome)
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !CONECTIVOS.has(t));
}

/**
 * Localiza itens de estoque atualmente em posse de um colaborador/candidato.
 * Ignora itens já devolvidos/parados em estoque (tipoAssociacao === 'ESTOQUE').
 */
export function buscarItensEstoqueDoPromotor(itensEstoque = [], candidato = null) {
  if (!candidato || !Array.isArray(itensEstoque) || itensEstoque.length === 0) return [];

  const nomeCandNorm = normalizarTexto(candidato.candidato_nome || candidato.nome || '');
  const tokensCand = tokensSignificativos(nomeCandNorm);
  const cpfDig = soDigitos(candidato.cpf);

  return itensEstoque.filter((item) => {
    if (!item) return false;
    const tipoAssoc = String(item.tipoAssociacao || '').trim().toUpperCase();
    if (tipoAssoc === 'ESTOQUE') return false;

    const nomeAssocNorm = normalizarTexto(item.nomeAssociacao || '');
    const detalhesDig = soDigitos(item.detalhes || '');

    if (cpfDig.length === 11 && detalhesDig.includes(cpfDig)) {
      return true;
    }

    if (!nomeAssocNorm || !nomeCandNorm) return false;
    if (nomeAssocNorm === nomeCandNorm) return true;

    const tokensAssoc = tokensSignificativos(nomeAssocNorm);
    if (tokensCand.length >= 2 && tokensAssoc.length >= 2) {
      const setAssoc = new Set(tokensAssoc);
      const setCand = new Set(tokensCand);
      const todosAssocNoCand = tokensAssoc.every((t) => setCand.has(t));
      const todosCandNoAssoc = tokensCand.every((t) => setAssoc.has(t));
      if (todosAssocNoCand || todosCandNoAssoc) return true;
    }

    return false;
  });
}

/**
 * Agrupa itens de estoque iguais (nome + tamanho + modelo) e formata resumo legível para `ativos_info`.
 * Ex.: "3x CAMISA POLO (G), 1x CELULAR GALAXY A13 (IMEI 352967...)"
 */
export function formatarAtivosDeEstoque(itens = []) {
  if (!Array.isArray(itens) || itens.length === 0) return '';

  const mapa = new Map();
  for (const it of itens) {
    const nome = String(it?.nomeNovo || it?.tipo || 'ITEM').trim().toUpperCase();
    const tamanho = String(it?.tamanho || '').trim().toUpperCase();
    const modelo = String(it?.modelo || '').trim();
    const imei = String(it?.imei || '').trim();
    const chave = `${nome}|${tamanho}|${modelo}|${imei}`;
    const cur = mapa.get(chave);
    if (cur) {
      cur.qtd += 1;
    } else {
      mapa.set(chave, { nome, tamanho, modelo, imei, qtd: 1 });
    }
  }

  return [...mapa.values()]
    .map((g) => {
      const extras = [
        g.tamanho || null,
        g.modelo || null,
        g.imei ? `IMEI ${g.imei}` : null,
      ].filter(Boolean);
      const sufixo = extras.length > 0 ? ` (${extras.join(', ')})` : '';
      return `${g.qtd}x ${g.nome}${sufixo}`;
    })
    .join(', ');
}

export async function listarEstoqueBanco() {
  const { data, error } = await supabase
    .from('estoque')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}
