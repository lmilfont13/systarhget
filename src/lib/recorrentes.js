import { supabase } from './supabase';
import { resolverVariaveisModelo } from './modelosDespesa';
import { salvarDespesaBanco } from './despesas';
import { normalizarTexto } from './mandabem';

const MESES_PT = [
  'JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO',
  'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO',
];

function calcularDataVencimentoDaCompetencia(competencia, diaVencimento, referencia = new Date()) {
  const [mesRaw, anoRaw] = String(competencia || '').toUpperCase().trim().split('-');
  const idxMes = MESES_PT.indexOf(mesRaw);
  const mes = idxMes >= 0 ? idxMes : referencia.getMonth();
  const ano = anoRaw && anoRaw.length === 2
    ? Number(`20${anoRaw}`)
    : anoRaw && anoRaw.length === 4
      ? Number(anoRaw)
      : referencia.getFullYear();

  const ultimoDia = new Date(ano, mes + 1, 0).getDate();
  const dia = Math.max(1, Math.min(ultimoDia, Number(diaVencimento) || 15));
  return `${ano}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function isoHoje(referencia = new Date()) {
  return `${referencia.getFullYear()}-${String(referencia.getMonth() + 1).padStart(2, '0')}-${String(referencia.getDate()).padStart(2, '0')}`;
}

/**
 * Resolve modelos recorrentes ativos para uma competência ("DEZEMBRO-26")
 * e sinaliza quais já foram gerados em `controle_despesas`.
 */
export function montarLoteMensalRecorrente(
  recorrentes = [],
  competencia,
  despesasExistentes = [],
  referencia = new Date(),
) {
  const compNorm = normalizarTexto(competencia);
  const lancamentoIso = isoHoje(referencia);

  return (recorrentes || [])
    .filter((r) => r && r.ativo !== false)
    .map((rec) => {
      const titulo = resolverVariaveisModelo(rec.titulo_modelo || rec.nome, {
        competencia,
        cliente: rec.empresa_nome,
      });
      const dataVencimento = calcularDataVencimentoDaCompetencia(
        competencia,
        rec.dia_vencimento || 15,
        referencia,
      );
      const valor = Number(rec.valor) || 0;
      const empNorm = normalizarTexto(rec.empresa_nome);
      const titNorm = normalizarTexto(titulo);

      const jaGerada = (despesasExistentes || []).some((d) => {
        if (!d || d.status === 'cancelado') return false;
        if (normalizarTexto(d.empresa_nome) !== empNorm) return false;
        if (compNorm && normalizarTexto(d.competencia) !== compNorm) return false;
        const mesmoTitulo = normalizarTexto(d.titulo) === titNorm;
        const mesmoValor = valor > 0 && Math.abs((Number(d.valor) || 0) - valor) <= 0.05;
        return mesmoTitulo || mesmoValor;
      });

      return {
        recorrenteId: rec.id,
        nome: rec.nome,
        jaGerada,
        payload: {
          titulo,
          categoria: rec.categoria || 'Armazenamento',
          direcao: rec.direcao === 'a_pagar' ? 'a_pagar' : 'a_receber',
          empresa_nome: rec.empresa_nome || '',
          tomador_id: rec.tomador_id || null,
          tomador_razao: rec.tomador_razao || '',
          contato_nome: rec.contato_nome || '',
          contato_email: rec.contato_email || '',
          contato_telefone: rec.contato_telefone || '',
          competencia: String(competencia || '').toUpperCase().trim(),
          valor,
          valor_recebido: 0,
          data_lancamento: lancamentoIso,
          data_vencimento: dataVencimento,
          status: 'lancado',
          forma_pagamento: rec.forma_pagamento || 'PIX',
          observacoes: rec.observacoes || `Gerado via Lote Mensal (${rec.nome})`,
        },
      };
    });
}

export async function listarRecorrentesBanco() {
  const { data, error } = await supabase
    .from('despesas_recorrentes')
    .select('*')
    .order('empresa_nome', { ascending: true })
    .order('nome', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function salvarRecorrenteBanco(rec) {
  const limpo = {
    nome: String(rec.nome || '').trim(),
    titulo_modelo: String(rec.titulo_modelo || rec.nome || '').trim(),
    categoria: String(rec.categoria || 'Armazenamento').trim(),
    direcao: rec.direcao === 'a_pagar' ? 'a_pagar' : 'a_receber',
    empresa_nome: String(rec.empresa_nome || '').trim(),
    tomador_id: rec.tomador_id || null,
    tomador_razao: String(rec.tomador_razao || '').trim(),
    contato_nome: String(rec.contato_nome || '').trim(),
    contato_email: String(rec.contato_email || '').trim(),
    contato_telefone: String(rec.contato_telefone || '').trim(),
    valor: Number(rec.valor) || 0,
    dia_vencimento: Math.max(1, Math.min(28, Number(rec.dia_vencimento) || 15)),
    forma_pagamento: String(rec.forma_pagamento || 'PIX').trim(),
    ativo: rec.ativo !== false,
    observacoes: String(rec.observacoes || '').trim(),
    atualizado_em: new Date().toISOString(),
  };

  if (rec.id) {
    const { data, error } = await supabase
      .from('despesas_recorrentes')
      .update(limpo)
      .eq('id', rec.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from('despesas_recorrentes')
    .insert(limpo)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function excluirRecorrenteBanco(id) {
  const { error } = await supabase
    .from('despesas_recorrentes')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function emitirLoteRecorrenteBanco(itensSelecionados = []) {
  const criados = [];
  for (const it of itensSelecionados) {
    const salvo = await salvarDespesaBanco(it.payload || it);
    criados.push(salvo);
  }
  return criados;
}
