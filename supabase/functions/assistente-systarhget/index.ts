// Assistente de IA Interno ("Pergunte ao Systarhget" — Ctrl + J)
// Admin-only, lê snapshot real e compacto do banco e responde com Anthropic ↔ Gemini fallback.
import { clienteServico, CORS, papelDe, resposta, usuarioDaRequisicao } from './comum.ts';
import { chamarIaComFallback, obterConfigIa } from './ia_client.ts';

const SYSTEM_PROMPT = `Você é o Assistente Executivo do Systarhget (Tarhget Log Consultoria e Serviços LTDA — Fortaleza/CE).
Você recebe um snapshot atualizado diretamente do banco de dados (despesas, homologações, exames ASO, estoque em posse de promotores, funcionários, empresas, pedidos de carta, fila da régua de cobrança e links mágicos).

Regras:
1. Responda SEMPRE em português do Brasil, de forma objetiva, executiva e acionável (use listas curtas e negrito para números/valores).
2. Cite SOMENTE dados que aparecem no snapshot. Nunca invente valores, nomes ou datas. Se algo não estiver no snapshot, diga claramente.
3. Ao calcular atrasos, compare com a "data_hoje" fornecida.
4. Quando o usuário pedir resumo para WhatsApp ou Diretoria, entregue um texto pronto para copiar e colar.`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resposta({ erro: 'Método não permitido.' }, 405);

  const user = await usuarioDaRequisicao(req);
  if (!user) return resposta({ erro: 'Entre na sua conta.' }, 401);
  if (papelDe(user) !== 'admin') return resposta({ erro: 'Sem permissão.' }, 403);

  if (!obterConfigIa().disponivel) {
    return resposta({ erro: 'Nenhum provedor de IA configurado no Supabase.' }, 503);
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return resposta({ erro: 'Corpo inválido.' }, 400);
  }

  const pergunta = String(body.pergunta || '').trim();
  if (pergunta.length < 2) {
    return resposta({ erro: 'Digite uma pergunta.' }, 400);
  }

  const historico = Array.isArray(body.historico) ? body.historico.slice(-6) : [];

  try {
    const db = clienteServico();
    const hojeIso = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

    const [
      { data: despesas },
      { data: homologacoes },
      { data: exames },
      { data: estoque },
      { count: totalFuncionarios },
      { data: empresas },
      { count: pedidosPendentes },
      { count: filaReguaPendente },
      { count: linksPendentes },
    ] = await Promise.all([
      db
        .from('controle_despesas')
        .select('titulo, direcao, empresa_nome, numero_documento, competencia, valor, valor_recebido, status, data_vencimento, data_programada, data_recebimento, total_cobrancas')
        .order('data_vencimento', { ascending: true, nullsFirst: false })
        .limit(80),
      db
        .from('contratacoes_homologacao')
        .select('candidato_nome, empresa_nome, tipo_contratacao, status, data_desligamento, data_homologacao, local_homologacao, ativos_info, ressalva_pos_homologacao')
        .order('data_homologacao', { ascending: true, nullsFirst: false })
        .limit(60),
      db
        .from('exames_medicos')
        .select('colaborador_nome, empresa_nome, tipo_exame, status, clinica_nome, data_agendamento, horario, resultado')
        .limit(50),
      db
        .from('estoque')
        .select('nomeNovo, tipo, tamanho, modelo, empresa, imei, tipoAssociacao, nomeAssociacao')
        .neq('tipoAssociacao', 'ESTOQUE')
        .limit(100),
      db.from('funcionarios').select('id', { count: 'exact', head: true }),
      db.from('empresas').select('nome').limit(50),
      db.from('solicitacoes').select('id', { count: 'exact', head: true }).in('status', ['recebida', 'processando', 'revisao', 'erro']),
      db.from('regua_cobranca_fila').select('id', { count: 'exact', head: true }).eq('status', 'pendente'),
      db.from('promotor_links_magicos').select('id', { count: 'exact', head: true }).eq('status', 'pendente'),
    ]);

    const snapshot = {
      data_hoje: hojeIso,
      totais: {
        funcionarios: totalFuncionarios || 0,
        empresas: (empresas || []).length,
        pedidos_carta_pendentes: pedidosPendentes || 0,
        regua_cobranca_pendentes: filaReguaPendente || 0,
        links_magicos_pendentes: linksPendentes || 0,
      },
      empresas: (empresas || []).map((e) => (e as { nome: string }).nome),
      despesas: despesas || [],
      homologacoes: homologacoes || [],
      exames_aso: exames || [],
      estoque_com_promotores: estoque || [],
    };

    const contextoHist = historico.length > 0
      ? `\n\nHISTÓRICO RECENTE:\n${historico.map((m) => `${m.role === 'assistant' ? 'Assistente' : 'Usuário'}: ${String(m.content || '').slice(0, 500)}`).join('\n')}`
      : '';

    const textoPrompt = `SNAPSHOT DO BANCO (JSON):\n${JSON.stringify(snapshot)}${contextoHist}\n\nPERGUNTA DO USUÁRIO:\n${pergunta}`;
    const complexo = /(resumo|relatorio|diretoria|analise|compar|tendencia|todos|whatsapp)/i.test(pergunta);

    const resIa = await chamarIaComFallback({
      systemPrompt: SYSTEM_PROMPT,
      texto: textoPrompt,
      complexo,
      maxTokens: 1600,
    });

    return resposta({
      resposta: resIa.texto,
      provedor: resIa.provedor,
      modelo: resIa.modelo,
      fallbackUsado: resIa.fallbackUsado,
    });
  } catch (err) {
    console.error('assistente-systarhget erro:', err);
    return resposta({ erro: err instanceof Error ? err.message : 'Falha ao consultar o assistente.' }, 502);
  }
});
