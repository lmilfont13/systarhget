// Boletim diário de homologações via WhatsApp (Cloud API Meta ou CallMeBot).
// Espelha supabase/functions/processar-solicitacao/whatsapp.ts.

export interface RegistroHomologacao {
  id: string;
  candidato_nome: string;
  empresa_nome?: string | null;
  tipo_contratacao?: string | null;
  data_desligamento?: string | null;
  data_homologacao?: string | null;
  local_homologacao?: string | null;
  documentos_entregues?: string[] | null;
  ressalva_pos_homologacao?: string | null;
  status?: string | null;
}

export interface InfoSync {
  novos: number;
  atualizados: number;
  total_emails: number;
}

export interface ConfigAviso {
  token?: string;
  phoneId?: string;
  destino?: string;
  telegramToken?: string;
  telegramChatId?: string;
  fone?: string;
  chave?: string;
}

export interface DespesasResumoBoletim {
  qtdVencidas: number;
  totalVencido: number;
  qtdVence7d: number;
  totalVence7d: number;
  qtdRecebidasMes?: number;
  totalRecebidoMes?: number;
  qtdProgramadas?: number;
  totalProgramado?: number;
}

export interface ExameResumoDiretoria {
  status?: string | null;
}

export interface DespesaResumoDiretoria {
  direcao?: string | null;
  status?: string | null;
  valor?: number | string | null;
  valor_recebido?: number | string | null;
  data_vencimento?: string | null;
  data_programada?: string | null;
  data_recebimento?: string | null;
}

export function canalDeAviso(c: ConfigAviso): 'cloud' | 'telegram' | 'callmebot' | 'nenhum' {
  if (c.token && c.phoneId && c.destino) return 'cloud';
  if (c.telegramToken && c.telegramChatId) return 'telegram';
  if (c.fone && c.chave) return 'callmebot';
  return 'nenhum';
}

function configDoAmbiente(): ConfigAviso {
  return {
    token: Deno.env.get('WHATSAPP_TOKEN')?.trim(),
    phoneId: Deno.env.get('WHATSAPP_PHONE_ID')?.trim(),
    destino: Deno.env.get('WHATSAPP_DESTINO')?.trim(),
    telegramToken: Deno.env.get('TELEGRAM_BOT_TOKEN')?.trim(),
    telegramChatId: Deno.env.get('TELEGRAM_CHAT_ID')?.trim(),
    fone: Deno.env.get('CALLMEBOT_PHONE')?.trim(),
    chave: Deno.env.get('CALLMEBOT_APIKEY')?.trim(),
  };
}

function fmtMoeda(valor: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(valor) || 0);
}

function dataHojeBrt(): string {
  const agoraBrt = new Date(Date.now() - 3 * 3600_000);
  return agoraBrt.toISOString().slice(0, 10);
}

function somarDiasIso(iso: string, dias: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + dias));
  return dt.toISOString().slice(0, 10);
}

function diffDiasIso(a: string, b: string): number {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400_000);
}

function formatarDataBr(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function montarBoletimHomologacoes(
  registros: RegistroHomologacao[],
  syncInfo?: InfoSync,
  despesasResumo?: DespesasResumoBoletim,
): string {
  const hoje = dataHojeBrt();
  const amanha = somarDiasIso(hoje, 1);

  const ativos = registros.filter((r) => r.status !== 'cancelado');
  const pendentes = ativos.filter((r) => r.status === 'pendente' || r.status === 'apto');
  const comRessalva = ativos.filter((r) => String(r.ressalva_pos_homologacao || '').trim().length > 0);

  const agendaHojeAmanha = ativos
    .filter((r) => r.data_homologacao === hoje || r.data_homologacao === amanha)
    .sort((a, b) => String(a.data_homologacao).localeCompare(String(b.data_homologacao)));

  const alertasClt = pendentes
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(String(r.data_desligamento || '')))
    .map((r) => {
      const limite = somarDiasIso(String(r.data_desligamento), 10);
      const restante = diffDiasIso(hoje, limite);
      return { r, limite, restante };
    })
    .filter((item) => item.restante <= 2)
    .sort((a, b) => a.restante - b.restante);

  const separador = '────────────────────────';
  const linhas: string[] = [
    `📋 *Boletim Homologações Tarhget*`,
    `Data: ${formatarDataBr(hoje)}`,
    separador,
  ];

  if (syncInfo) {
    linhas.push(
      `🔄 *Sincronização:*`,
      `• Novos: ${syncInfo.novos}`,
      `• Atualizados: ${syncInfo.atualizados}`,
      `• E-mails lidos: ${syncInfo.total_emails}`,
      '',
    );
  }

  linhas.push(
    '📊 *Resumo Geral:*',
    `• Pendências abertas: *${pendentes.length}*`,
    `• Ressalvas abertas: *${comRessalva.length}*`,
  );

  if (agendaHojeAmanha.length > 0) {
    linhas.push('', '🗓 *AGENDA (HOJE / AMANHÃ)*');
    for (const r of agendaHojeAmanha.slice(0, 8)) {
      const diaLabel = r.data_homologacao === hoje ? 'HOJE' : 'AMANHÃ';
      const mod = r.status === 'remoto' || /teams|online/i.test(String(r.local_homologacao || ''))
        ? 'Teams'
        : 'Presencial';
      const emp = r.empresa_nome ? ` (${r.empresa_nome})` : '';
      linhas.push(`• ${diaLabel} — ${r.candidato_nome}${emp} [${mod}]`);
    }
  } else {
    linhas.push('', '🗓 *AGENDA (HOJE / AMANHÃ)*', '• Nenhuma homologação agendada.');
  }

  if (alertasClt.length > 0) {
    linhas.push('', '⚠️ *PRAZO LEGAL CLT (10 DIAS)*');
    for (const item of alertasClt.slice(0, 6)) {
      const statusPrazo = item.restante < 0
        ? `VENCIDO há ${Math.abs(item.restante)}d`
        : item.restante === 0
          ? 'VENCE HOJE'
          : `Vence em ${item.restante}d`;
      linhas.push(`• ${item.r.candidato_nome}`);
      linhas.push(`  ${statusPrazo} (${formatarDataBr(item.limite)})`);
    }
  }

  if (comRessalva.length > 0) {
    linhas.push('', '📝 *RESSALVAS ABERTAS*');
    for (const r of comRessalva.slice(0, 5)) {
      linhas.push(`• ${r.candidato_nome}`);
      linhas.push(`  ${String(r.ressalva_pos_homologacao).slice(0, 120)}`);
    }
  }

  if (despesasResumo && (despesasResumo.qtdVencidas > 0 || despesasResumo.qtdVence7d > 0)) {
    linhas.push('', '💰 *DESPESAS / COBRANÇA*');
    if (despesasResumo.qtdVencidas > 0) {
      linhas.push(`• Em atraso: *${despesasResumo.qtdVencidas}* (${fmtMoeda(despesasResumo.totalVencido)})`);
    }
    if (despesasResumo.qtdVence7d > 0) {
      linhas.push(`• A vencer (7d): *${despesasResumo.qtdVence7d}* (${fmtMoeda(despesasResumo.totalVence7d)})`);
    }
  }

  const site = Deno.env.get('SITE_URL')?.trim();
  if (site) {
    linhas.push('', separador, `🔗 Painel: ${site.replace(/\/$/, '')}/contratacoes`);
  }

  return linhas.join('\n');
}

export function resumirDespesasParaBoletim(despesas: DespesaResumoDiretoria[]): DespesasResumoBoletim {
  const hoje = dataHojeBrt();
  const mesAtual = hoje.slice(0, 7);
  let qtdVencidas = 0;
  let totalVencido = 0;
  let qtdVence7d = 0;
  let totalVence7d = 0;
  let qtdRecebidasMes = 0;
  let totalRecebidoMes = 0;
  let qtdProgramadas = 0;
  let totalProgramado = 0;

  for (const d of despesas) {
    if (d.status === 'cancelado') continue;
    const valor = Number(d.valor) || 0;
    const valorRecebido = Number(d.valor_recebido) || valor;
    if (d.status === 'recebido') {
      if (String(d.data_recebimento || '').startsWith(mesAtual)) {
        qtdRecebidasMes += 1;
        totalRecebidoMes += valorRecebido;
      }
      continue;
    }
    if (d.direcao === 'a_pagar') continue;
    if (d.status === 'programado') {
      qtdProgramadas += 1;
      totalProgramado += valor;
    }
    const refData = d.status === 'programado'
      ? (d.data_programada || d.data_vencimento || '')
      : (d.data_vencimento || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(refData)) {
      const diff = diffDiasIso(hoje, refData);
      if (diff < 0) {
        qtdVencidas += 1;
        totalVencido += valor;
      } else if (diff <= 7) {
        qtdVence7d += 1;
        totalVence7d += valor;
      }
    }
  }

  return {
    qtdVencidas,
    totalVencido,
    qtdVence7d,
    totalVence7d,
    qtdRecebidasMes,
    totalRecebidoMes,
    qtdProgramadas,
    totalProgramado,
  };
}

export function montarBoletimDiretoriaSemanal(
  registros: RegistroHomologacao[],
  exames: ExameResumoDiretoria[],
  despesas: DespesaResumoDiretoria[],
): string {
  const hoje = dataHojeBrt();
  const ativos = registros.filter((r) => r.status !== 'cancelado');
  const concluidos = ativos.filter((r) => r.status === 'homologado' || r.status === 'remoto');
  const pendentes = ativos.filter((r) => r.status === 'pendente' || r.status === 'apto');
  const remotos = ativos.filter((r) => r.status === 'remoto');
  const comRessalva = ativos.filter((r) => String(r.ressalva_pos_homologacao || '').trim().length > 0);
  const taxaPct = ativos.length > 0 ? Math.round((concluidos.length / ativos.length) * 100) : 0;

  const alertasClt = pendentes
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(String(r.data_desligamento || '')))
    .map((r) => {
      const limite = somarDiasIso(String(r.data_desligamento), 10);
      return { r, limite, restante: diffDiasIso(hoje, limite) };
    })
    .filter((x) => x.restante <= 2)
    .sort((a, b) => a.restante - b.restante);

  const examesAbertos = exames.filter((e) =>
    ['solicitar', 'encaminhado', 'agendado', 'faltou'].includes(String(e.status || '')),
  ).length;
  const fin = resumirDespesasParaBoletim(despesas);

  const separador = '────────────────────────────';
  const linhas: string[] = [
    `📊 *Resumo Executivo Semanal — Tarhget Log*`,
    `Data: ${formatarDataBr(hoje)}`,
    separador,
    '',
    `👥 *HOMOLOGAÇÕES & DESLIGAMENTOS*`,
    `• Taxa de conclusão: *${taxaPct}%* (${concluidos.length}/${ativos.length})`,
    `• Concluídas presenciais: ${concluidos.length - remotos.length} | Remotas: ${remotos.length}`,
    `• Pendentes abertas: ${pendentes.length}`,
    `• Ressalvas pós-homologação: ${comRessalva.length}`,
    `• Exames médicos (ASO) em aberto: ${examesAbertos}`,
  ];

  if (alertasClt.length > 0) {
    linhas.push('', `⚠️ *ALERTAS CLT (10 DIAS) — ${alertasClt.length}*`);
    for (const a of alertasClt.slice(0, 8)) {
      const st = a.restante < 0
        ? `Vencido há ${Math.abs(a.restante)}d`
        : a.restante === 0
          ? 'Vence HOJE'
          : `Vence em ${a.restante}d`;
      linhas.push(`• ${a.r.candidato_nome} (${a.r.empresa_nome || '—'}) — ${st}`);
    }
  }

  linhas.push(
    '',
    `💰 *CONTROLE DE DESPESAS (A RECEBER)*`,
    `• Recebido no mês: *${fmtMoeda(fin.totalRecebidoMes || 0)}* (${fin.qtdRecebidasMes || 0} item(ns))`,
    `• Programado: *${fmtMoeda(fin.totalProgramado || 0)}* (${fin.qtdProgramadas || 0} item(ns))`,
    `• A vencer (7d): *${fmtMoeda(fin.totalVence7d)}* (${fin.qtdVence7d} item(ns))`,
    `• Em atraso: *${fmtMoeda(fin.totalVencido)}* (${fin.qtdVencidas} item(ns))`,
  );

  const site = Deno.env.get('SITE_URL')?.trim();
  if (site) {
    const base = site.replace(/\/$/, '');
    linhas.push('', separador, `Painel Homologações: ${base}/contratacoes`, `Painel Despesas: ${base}/despesas`);
  }

  linhas.push('', 'Atenciosamente,', 'Tarhget Log Consultoria e Serviços LTDA — Fortaleza/CE');
  return linhas.join('\n');
}

async function enviarPelaCloudApi(c: ConfigAviso, mensagem: string) {
  const url = `https://graph.facebook.com/v21.0/${c.phoneId}/messages`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${c.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: c.destino,
      type: 'text',
      text: { preview_url: false, body: mensagem },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) {
    throw new Error(`cloud api ${r.status}: ${(await r.text()).slice(0, 300)}`);
  }
}

function compactarParaCallMeBot(mensagem: string): string {
  const compacto = String(mensagem || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '')
    .replace(/─+/g, '---')
    .replace(/•/g, '-')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((l) => l.trimEnd())
    .join('\n')
    .trim();
  if (compacto.length <= 550) return compacto;
  return `${compacto.slice(0, 540).trimEnd()}\n...(resumido)`;
}

async function enviarPeloCallMeBot(c: ConfigAviso, mensagem: string): Promise<string> {
  const texto = compactarParaCallMeBot(mensagem);
  const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(c.fone!)}`
    + `&text=${encodeURIComponent(texto)}&apikey=${encodeURIComponent(c.chave!)}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  const corpo = (await r.text()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const trechoStatus = corpo.length > 260 ? corpo.slice(-260) : corpo;
  if (!r.ok) {
    throw new Error(`callmebot ${r.status}: ${trechoStatus}`);
  }
  const confirmado = /message\s+queued|queued\s+to\s+be\s+sent|message\s+sent/i.test(corpo);
  const erroExplicito = /\b(error|invalid|not\s+found|not\s+registered|full|expired|limit|blocked|wait)\b/i.test(corpo);
  if (!confirmado || (erroExplicito && !/queued/i.test(corpo))) {
    throw new Error(`callmebot recusou: ${trechoStatus || 'resposta vazia'}`);
  }
  return trechoStatus;
}

async function enviarPeloTelegram(c: ConfigAviso, mensagem: string): Promise<string> {
  const texto = String(mensagem || '').replace(/\*/g, '').slice(0, 4000);
  const url = `https://api.telegram.org/bot${encodeURIComponent(c.telegramToken!)}/sendMessage`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: c.telegramChatId,
      text: texto,
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) {
    throw new Error(`telegram ${r.status}: ${(await r.text()).slice(0, 300)}`);
  }
  return 'telegram ok';
}

export async function enviarBoletimWhatsApp(
  mensagem: string,
): Promise<{ enviado: boolean; canal: 'cloud' | 'telegram' | 'callmebot' | 'nenhum'; erro?: string; detalhe?: string }> {
  const c = configDoAmbiente();
  const canal = canalDeAviso(c);
  if (canal === 'nenhum') {
    return { enviado: false, canal, erro: 'Nenhum canal de alerta (WhatsApp/Telegram) configurado.' };
  }
  try {
    let detalhe = 'ok';
    if (canal === 'cloud') await enviarPelaCloudApi(c, mensagem);
    else if (canal === 'telegram') detalhe = await enviarPeloTelegram(c, mensagem);
    else detalhe = await enviarPeloCallMeBot(c, mensagem);
    return { enviado: true, canal, detalhe };
  } catch (e) {
    return {
      enviado: false,
      canal,
      erro: e instanceof Error ? e.message : 'erro desconhecido',
    };
  }
}
