import { supabase } from './supabase';
import { montarLinkWhatsApp } from './homologacao';

export const TIPOS_LINK_MAGICO = [
  {
    id: 'termo_ativos',
    label: 'Termo de Uniformes / EPIs / Ativos',
    tituloPadrao: 'Assinatura de Termo de Devolução / Recebimento de Ativos',
    descricaoPadrao: 'Confira os itens listados abaixo e assine com o dedo na tela para confirmar.',
  },
  {
    id: 'foto_aso',
    label: 'Envio de Foto do ASO',
    tituloPadrao: 'Envio do Comprovante de Exame Médico (ASO)',
    descricaoPadrao: 'Tire uma foto nítida do seu ASO assinado pela clínica ou envie o arquivo PDF/imagem.',
  },
  {
    id: 'recebimento_kit',
    label: 'Confirmação de Recebimento (Kit / Correios)',
    tituloPadrao: 'Confirmação de Recebimento de Kit / Materiais',
    descricaoPadrao: 'Confirme o recebimento do kit recebido pelos Correios ou presencialmente assinando abaixo.',
  },
];

export function gerarTokenSeguro() {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function montarUrlLinkMagico(token) {
  const base = typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : 'https://systarhget.vercel.app';
  return `${base}/acao/${encodeURIComponent(String(token || ''))}`;
}

export function gerarMensagemWhatsAppLinkMagico(link, url) {
  const nome = String(link?.colaborador_nome || '').trim().split(' ')[0] || 'Olá';
  const tipoObj = TIPOS_LINK_MAGICO.find((t) => t.id === link?.tipo);
  const acao = link?.tipo === 'foto_aso'
    ? 'enviar a foto do seu *ASO realizado*'
    : link?.tipo === 'recebimento_kit'
      ? 'confirmar o *recebimento do seu kit*'
      : 'assinar na tela o *Termo de Uniformes / Ativos*';

  return [
    `Olá, ${nome}! Tudo bem?`,
    '',
    `A *Tarhget Log* precisa que você finalize um envio rápido pelo celular para ${acao}:`,
    ...(tipoObj ? [`• *${link?.titulo || tipoObj.label}*`] : []),
    '',
    `Acesse o link seguro (não precisa senha):`,
    url,
    '',
    'Obrigado!',
    'Tarhget Log — Fortaleza/CE',
  ].join('\n');
}

export async function criarLinkMagicoBanco(payload) {
  const token = gerarTokenSeguro();
  const registro = {
    token,
    tipo: TIPOS_LINK_MAGICO.some((t) => t.id === payload.tipo) ? payload.tipo : 'termo_ativos',
    colaborador_nome: String(payload.colaborador_nome || '').trim(),
    cpf: payload.cpf ? String(payload.cpf).trim() : null,
    telefone: payload.telefone ? String(payload.telefone).trim() : null,
    empresa_nome: payload.empresa_nome ? String(payload.empresa_nome).trim() : null,
    contratacao_id: payload.contratacao_id || null,
    exame_id: payload.exame_id || null,
    funcionario_id: payload.funcionario_id || null,
    titulo: String(payload.titulo || 'Confirmação de Documento').trim(),
    descricao: String(payload.descricao || '').trim(),
    itens_lista: Array.isArray(payload.itens_lista) ? payload.itens_lista : [],
    status: 'pendente',
  };

  const { data, error } = await supabase
    .from('promotor_links_magicos')
    .insert(registro)
    .select()
    .single();
  if (error) throw error;

  const url = montarUrlLinkMagico(data.token);
  const whatsappTexto = gerarMensagemWhatsAppLinkMagico(data, url);
  const whatsappUrl = montarLinkWhatsApp(data.telefone, whatsappTexto);
  return { link: data, url, whatsappTexto, whatsappUrl };
}

export async function listarLinksMagicosBanco({ contratacaoId = null, exameId = null } = {}) {
  let query = supabase
    .from('promotor_links_magicos')
    .select('*')
    .order('criado_em', { ascending: false })
    .limit(50);

  if (contratacaoId) query = query.eq('contratacao_id', contratacaoId);
  if (exameId) query = query.eq('exame_id', exameId);

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function cancelarLinkMagicoBanco(id) {
  const { data, error } = await supabase
    .from('promotor_links_magicos')
    .update({ status: 'cancelado', atualizado_em: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}
