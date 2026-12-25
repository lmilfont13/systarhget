// Cliente Multi-IA standalone para o Assistente Interno (Anthropic ↔ Gemini).
export type ProvedorIa = 'anthropic' | 'gemini';

export interface ConfigIa {
  anthropicKey: string;
  anthropicWorkspaceId: string;
  geminiKey: string;
  primario: ProvedorIa | null;
  secundario: ProvedorIa | null;
  disponivel: boolean;
}

export interface ResultadoIa {
  texto: string;
  provedor: ProvedorIa;
  modelo: string;
  fallbackUsado: boolean;
}

const MODELO_ANTHROPIC_RAPIDO = 'claude-haiku-5-5';
const MODELO_ANTHROPIC_COMPLEXO = 'claude-sonnet-5-5';
const MODELO_GEMINI_RAPIDO = 'gemini-2.5-flash';
const MODELO_GEMINI_COMPLEXO = 'gemini-2.5-pro';

const REGEX_ERRO_FALLBACK =
  /credit balance|billing|quota|resource_exhausted|rate[_\s-]?limit|overloaded|api[_\s-]?key[_\s-]?invalid|invalid x-api-key|\b(401|402|403|408|429|500|502|503|504|529)\b|timeout|timed out|abort|fetch failed|network/i;

export function sanitizarTextoJson(texto: string, maxLen = 28000): string {
  const s = String(texto || '')
    .slice(0, maxLen)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += s[i] + s[i + 1];
        i += 1;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    out += s[i];
  }
  return out;
}

export function obterConfigIa(): ConfigIa {
  const anthropicKey = Deno.env.get('ANTHROPIC_API_KEY')?.trim() || '';
  const anthropicWorkspaceId = Deno.env.get('ANTHROPIC_WORKSPACE_ID')?.trim() || '';
  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim() || '';
  const pref = Deno.env.get('IA_PROVIDER')?.trim().toLowerCase() || '';

  let primario: ProvedorIa | null = null;
  let secundario: ProvedorIa | null = null;

  if (pref === 'gemini') {
    if (geminiKey) primario = 'gemini';
    else if (anthropicKey) primario = 'anthropic';
  } else {
    if (anthropicKey) primario = 'anthropic';
    else if (geminiKey) primario = 'gemini';
  }

  if (primario === 'anthropic' && geminiKey) secundario = 'gemini';
  if (primario === 'gemini' && anthropicKey) secundario = 'anthropic';

  return { anthropicKey, anthropicWorkspaceId, geminiKey, primario, secundario, disponivel: primario !== null };
}

async function chamarAnthropic(cfg: ConfigIa, systemPrompt: string, texto: string, complexo: boolean, maxTokens: number) {
  const modelo = complexo ? MODELO_ANTHROPIC_COMPLEXO : MODELO_ANTHROPIC_RAPIDO;
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-api-key': cfg.anthropicKey,
    'anthropic-version': '2023-06-01',
  };
  if (cfg.anthropicWorkspaceId) headers['anthropic-workspace-id'] = cfg.anthropicWorkspaceId;

  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: modelo,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: 'user', content: sanitizarTextoJson(texto) }],
    }),
    signal: AbortSignal.timeout(45_000),
  });

  if (!resp.ok) throw new Error(`Anthropic HTTP ${resp.status}: ${(await resp.text()).slice(0, 220)}`);
  const json = await resp.json();
  const bruto = (Array.isArray(json?.content) ? json.content : [])
    .filter((b: { type?: string }) => b?.type === 'text')
    .map((b: { text?: string }) => String(b.text || ''))
    .join('\n')
    .trim();
  return { texto: bruto, modelo };
}

async function chamarGemini(cfg: ConfigIa, systemPrompt: string, texto: string, complexo: boolean, maxTokens: number) {
  const modelo = complexo ? MODELO_GEMINI_COMPLEXO : MODELO_GEMINI_RAPIDO;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${encodeURIComponent(cfg.geminiKey)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: sanitizarTextoJson(texto) }] }],
      generationConfig: { maxOutputTokens: maxTokens },
    }),
    signal: AbortSignal.timeout(45_000),
  });

  if (!resp.ok) throw new Error(`Gemini HTTP ${resp.status}: ${(await resp.text()).slice(0, 220)}`);
  const json = await resp.json();
  const parts = Array.isArray(json?.candidates?.[0]?.content?.parts) ? json.candidates[0].content.parts : [];
  return { texto: parts.map((p: { text?: string }) => String(p?.text || '')).join('\n').trim(), modelo };
}

export async function chamarIaComFallback({
  systemPrompt,
  texto,
  complexo = false,
  maxTokens = 1600,
}: {
  systemPrompt: string;
  texto: string;
  complexo?: boolean;
  maxTokens?: number;
}): Promise<ResultadoIa> {
  const cfg = obterConfigIa();
  if (!cfg.disponivel || !cfg.primario) {
    throw new Error('Nenhum provedor de IA configurado (ANTHROPIC_API_KEY ou GEMINI_API_KEY).');
  }
  const exec = (p: ProvedorIa) =>
    p === 'anthropic'
      ? chamarAnthropic(cfg, systemPrompt, texto, complexo, maxTokens)
      : chamarGemini(cfg, systemPrompt, texto, complexo, maxTokens);

  try {
    return { ...(await exec(cfg.primario)), provedor: cfg.primario, fallbackUsado: false };
  } catch (err1) {
    const msg1 = err1 instanceof Error ? err1.message : String(err1);
    if (cfg.secundario && REGEX_ERRO_FALLBACK.test(msg1)) {
      const res2 = await exec(cfg.secundario);
      return { ...res2, provedor: cfg.secundario, fallbackUsado: true };
    }
    throw err1;
  }
}
