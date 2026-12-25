// Endpoint público autenticado por token único para autoatendimento do promotor:
// assinatura de termo de ativos, envio de foto do ASO ou confirmação de recebimento de kit.
import { clienteServico, CORS, resposta } from './comum.ts';

const MAX_BASE64_LEN = 3_000_000; // ~2.2 MB binário

function camposPublicos(row: Record<string, unknown>) {
  return {
    id: row.id,
    tipo: row.tipo,
    colaborador_nome: row.colaborador_nome,
    empresa_nome: row.empresa_nome,
    titulo: row.titulo,
    descricao: row.descricao,
    itens_lista: Array.isArray(row.itens_lista) ? row.itens_lista : [],
    status: row.status,
    concluido_em: row.concluido_em,
    expira_em: row.expira_em,
    comprovante_nome: row.comprovante_nome,
  };
}

function estaExpirado(row: Record<string, unknown>): boolean {
  const exp = Date.parse(String(row.expira_em || ''));
  return !Number.isNaN(exp) && exp < Date.now();
}

function ehHomologacaoTipo(tipo: string): boolean {
  return /^homologa/i.test(String(tipo || '').trim());
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const db = clienteServico();
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const token = String(url.searchParams.get('token') || '').trim();
    if (token.length < 16) {
      return resposta({ erro: 'Link inválido.' }, 404);
    }
    const { data, error } = await db
      .from('promotor_links_magicos')
      .select('*')
      .eq('token', token)
      .maybeSingle();
    if (error || !data) {
      return resposta({ erro: 'Link não encontrado.' }, 404);
    }
    if (data.status === 'pendente' && estaExpirado(data)) {
      await db.from('promotor_links_magicos').update({ status: 'expirado', atualizado_em: new Date().toISOString() }).eq('id', data.id);
      return resposta({ erro: 'Este link expirou. Solicite um novo link à Tarhget.', status: 'expirado' }, 410);
    }
    if (data.status === 'cancelado') {
      return resposta({ erro: 'Este link foi cancelado pela equipe.', status: 'cancelado' }, 410);
    }
    return resposta({ link: camposPublicos(data) });
  }

  if (req.method !== 'POST') {
    return resposta({ erro: 'Método não permitido.' }, 405);
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return resposta({ erro: 'Corpo inválido.' }, 400);
  }

  const acao = String(body.acao || 'consultar');
  const token = String(body.token || '').trim();
  if (token.length < 16) {
    return resposta({ erro: 'Link inválido.' }, 404);
  }

  const { data: link, error } = await db
    .from('promotor_links_magicos')
    .select('*')
    .eq('token', token)
    .maybeSingle();

  if (error || !link) {
    return resposta({ erro: 'Link não encontrado.' }, 404);
  }

  if (acao === 'consultar') {
    if (link.status === 'pendente' && estaExpirado(link)) {
      await db.from('promotor_links_magicos').update({ status: 'expirado', atualizado_em: new Date().toISOString() }).eq('id', link.id);
      return resposta({ erro: 'Este link expirou.', status: 'expirado' }, 410);
    }
    return resposta({ link: camposPublicos(link) });
  }

  if (acao !== 'concluir') {
    return resposta({ erro: 'Ação inválida.' }, 400);
  }

  if (link.status === 'concluido') {
    return resposta({ ok: true, ja_concluido: true, link: camposPublicos(link) });
  }
  if (link.status !== 'pendente' || estaExpirado(link)) {
    return resposta({ erro: 'Este link não está mais disponível (expirado ou cancelado).' }, 410);
  }

  const assinatura = typeof body.assinatura_base64 === 'string' ? body.assinatura_base64.trim() : '';
  const comprovante = typeof body.comprovante_base64 === 'string' ? body.comprovante_base64.trim() : '';
  const comprovanteNome = String(body.comprovante_nome || '').trim().slice(0, 120);
  const obs = String(body.observacao_promotor || '').trim().slice(0, 500);

  if (assinatura.length > MAX_BASE64_LEN || comprovante.length > MAX_BASE64_LEN) {
    return resposta({ erro: 'Arquivo/assinatura excede o limite máximo (~2 MB).' }, 400);
  }

  if (link.tipo === 'termo_ativos' && !assinatura) {
    return resposta({ erro: 'Desenhe sua assinatura na tela para confirmar.' }, 400);
  }
  if (link.tipo === 'foto_aso' && !comprovante) {
    return resposta({ erro: 'Envie a foto ou arquivo PDF do ASO.' }, 400);
  }
  if (link.tipo === 'recebimento_kit' && !assinatura && !comprovante) {
    return resposta({ erro: 'Assine na tela ou anexe foto do comprovante.' }, 400);
  }

  const agoraIso = new Date().toISOString();
  const hojeIso = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const { data: atualizado, error: errUpd } = await db
    .from('promotor_links_magicos')
    .update({
      status: 'concluido',
      assinatura_base64: assinatura || null,
      comprovante_base64: comprovante || null,
      comprovante_nome: comprovanteNome || null,
      observacao_promotor: obs || null,
      concluido_em: agoraIso,
      atualizado_em: agoraIso,
    })
    .eq('id', link.id)
    .select()
    .single();

  if (errUpd) {
    return resposta({ erro: 'Não consegui registrar sua confirmação agora.' }, 500);
  }

  // Baixa automática nos registros vinculados
  try {
    if (link.tipo === 'foto_aso' && link.exame_id) {
      await db.from('exames_medicos').update({
        status: 'realizado',
        data_realizacao: hojeIso,
        observacoes: [obs, 'Comprovante enviado pelo promotor via Link Mágico'].filter(Boolean).join(' | '),
        atualizado_em: agoraIso,
      }).eq('id', link.exame_id);
    }

    if (link.contratacao_id) {
      const { data: cont } = await db
        .from('contratacoes_homologacao')
        .select('id, tipo_contratacao, documentos_entregues, observacoes')
        .eq('id', link.contratacao_id)
        .maybeSingle();

      if (cont) {
        const docsAtuais = Array.isArray(cont.documentos_entregues)
          ? cont.documentos_entregues.map(String)
          : [];
        const docAdicionar = link.tipo === 'termo_ativos'
          ? 'devolucao_ativos'
          : link.tipo === 'foto_aso'
            ? (ehHomologacaoTipo(String(cont.tipo_contratacao || '')) ? 'aso_dm' : 'aso')
            : '';

        const patch: Record<string, unknown> = { atualizado_em: agoraIso };
        if (docAdicionar && !docsAtuais.includes(docAdicionar)) {
          patch.documentos_entregues = [...docsAtuais, docAdicionar];
        }
        if (link.tipo === 'recebimento_kit') {
          const nota = `Kit confirmado pelo promotor via Link Mágico em ${hojeIso}${obs ? ` (${obs})` : ''}.`;
          patch.observacoes = [String(cont.observacoes || '').trim(), nota].filter(Boolean).join(' | ').slice(0, 600);
        }
        if (Object.keys(patch).length > 1) {
          await db.from('contratacoes_homologacao').update(patch).eq('id', cont.id);
        }
      }
    }
  } catch (syncErr) {
    console.warn('link-magico-promotor auto-update erro:', syncErr);
  }

  return resposta({ ok: true, link: camposPublicos(atualizado) });
});
