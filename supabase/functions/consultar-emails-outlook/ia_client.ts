// Cliente Multi-IA com fallback automático entre Anthropic (Claude) e Google Gemini.
// Lê IA_PROVIDER ('anthropic' | 'gemini'), ANTHROPIC_API_KEY, ANTHROPIC_WORKSPACE_ID e GEMINI_API_KEY.
import type { AnexoBinario } from './imap.ts';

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

export function sanitizarTextoJson(texto: string, maxLen = 20000): string {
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
    if (code >= 0xdc00 && code <= 0xdfff) {
      continue;
    }
    out += s[i];
  }
  return out;
}

export function obterConfigIa(): ConfigIa {
  const anthropicKey = Deno.env.get('ANTHROPIC_API_KEY')?.trim() || '';
  const anthropicWorkspaceId = Deno.env.get('ANTHROPIC_WORKSPACE_ID')?.trim() || '';
  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim() || '';
  const pref = (Deno.env.get('IA_PROVIDER')?.trim().toLowerCase() || '');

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

  return {
    anthropicKey,
    anthropicWorkspaceId,
    geminiKey,
    primario,
    secundario,
    disponivel: primario !== null,
  };
}

function deveAcionarFallback(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  return REGEX_ERRO_FALLBACK.test(msg);
}

async function chamarAnthropic({
  cfg,
  systemPrompt,
  texto,
  anexosBinarios,
  complexo,
  maxTokens,
  timeoutMs = 45_000,
  permitirFallbackSemAnexo = true,
}: {
  cfg: ConfigIa;
  systemPrompt: string;
  texto: string;
  anexosBinarios: AnexoBinario[];
  complexo: boolean;
  maxTokens: number;
  timeoutMs?: number;
  permitirFallbackSemAnexo?: boolean;
}): Promise<{ texto: string; modelo: string }> {
  const modelo = complexo ? MODELO_ANTHROPIC_COMPLEXO : MODELO_ANTHROPIC_RAPIDO;
  const textoLimpo = sanitizarTextoJson(texto, 20000);

  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-api-key': cfg.anthropicKey,
    'anthropic-version': '2023-06-01',
  };
  if (cfg.anthropicWorkspaceId) headers['anthropic-workspace-id'] = cfg.anthropicWorkspaceId;

  const enviar = async (bins: AnexoBinario[]) => {
    const contentBlocks: Record<string, unknown>[] = [];
    for (const bin of bins.slice(0, 2)) {
      if (bin.mediaType === 'application/pdf') {
        contentBlocks.push({
          type: 'document',
          source: { type: 'base64', media_type: 'application/pdf', data: bin.dataBase64 },
        });
      } else if (bin.mediaType === 'image/png' || bin.mediaType === 'image/jpeg') {
        contentBlocks.push({
          type: 'image',
          source: { type: 'base64', media_type: bin.mediaType, data: bin.dataBase64 },
        });
      }
    }
    contentBlocks.push({ type: 'text', text: textoLimpo });

    return await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: modelo,
        max_tokens: maxTokens,
        system: systemPrompt,
        messages: [{ role: 'user', content: contentBlocks }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  };

  let resp = await enviar(anexosBinarios);
  if (!resp.ok && resp.status === 400 && anexosBinarios.length > 1) {
    console.warn(`ia_client anthropic retry 1 anexo (400): ${(await resp.text()).slice(0, 160)}`);
    resp = await enviar([anexosBinarios[0]]);
  }
  if (permitirFallbackSemAnexo && !resp.ok && resp.status === 400 && anexosBinarios.length > 0) {
    console.warn(`ia_client anthropic retry texto (400): ${(await resp.text()).slice(0, 160)}`);
    resp = await enviar([]);
  }

  if (!resp.ok) {
    const errTxt = (await resp.text()).slice(0, 280);
    throw new Error(`Anthropic HTTP ${resp.status}: ${errTxt}`);
  }

  const json = await resp.json();
  const bruto = (Array.isArray(json?.content) ? json.content : [])
    .filter((b: { type?: string }) => b?.type === 'text')
    .map((b: { text?: string }) => String(b.text || ''))
    .join('\n')
    .trim();

  return { texto: bruto, modelo };
}

async function chamarGemini({
  cfg,
  systemPrompt,
  texto,
  anexosBinarios,
  complexo,
  maxTokens,
  responseJsonGemini,
  timeoutMs = 45_000,
  permitirFallbackSemAnexo = true,
}: {
  cfg: ConfigIa;
  systemPrompt: string;
  texto: string;
  anexosBinarios: AnexoBinario[];
  complexo: boolean;
  maxTokens: number;
  responseJsonGemini: boolean;
  timeoutMs?: number;
  permitirFallbackSemAnexo?: boolean;
}): Promise<{ texto: string; modelo: string }> {
  const modelo = complexo ? MODELO_GEMINI_COMPLEXO : MODELO_GEMINI_RAPIDO;
  const textoLimpo = sanitizarTextoJson(texto, 20000);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${encodeURIComponent(cfg.geminiKey)}`;

  const enviar = async (bins: AnexoBinario[]) => {
    const parts: Record<string, unknown>[] = [];
    for (const bin of bins.slice(0, 2)) {
      if (bin.mediaType === 'application/pdf' || bin.mediaType === 'image/png' || bin.mediaType === 'image/jpeg') {
        parts.push({
          inlineData: {
            mimeType: bin.mediaType,
            data: bin.dataBase64,
          },
        });
      }
    }
    parts.push({ text: textoLimpo });

    const generationConfig: Record<string, unknown> = {
      maxOutputTokens: maxTokens,
    };
    if (responseJsonGemini) {
      generationConfig.responseMimeType = 'application/json';
    }

    return await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts }],
        generationConfig,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  };

  let resp = await enviar(anexosBinarios);
  if (!resp.ok && resp.status === 400 && anexosBinarios.length > 1) {
    console.warn(`ia_client gemini retry 1 anexo (400): ${(await resp.text()).slice(0, 160)}`);
    resp = await enviar([anexosBinarios[0]]);
  }
  if (permitirFallbackSemAnexo && !resp.ok && resp.status === 400 && anexosBinarios.length > 0) {
    console.warn(`ia_client gemini retry texto (400): ${(await resp.text()).slice(0, 160)}`);
    resp = await enviar([]);
  }

  if (!resp.ok) {
    const errTxt = (await resp.text()).slice(0, 280);
    throw new Error(`Gemini HTTP ${resp.status}: ${errTxt}`);
  }

  const json = await resp.json();
  const parts = Array.isArray(json?.candidates?.[0]?.content?.parts)
    ? json.candidates[0].content.parts
    : [];
  const bruto = parts
    .map((p: { text?: string }) => String(p?.text || ''))
    .join('\n')
    .trim();

  return { texto: bruto, modelo };
}

export async function chamarIaComFallback({
  systemPrompt,
  texto,
  anexosBinarios = [],
  complexo = false,
  maxTokens = 2000,
  responseJsonGemini = true,
  timeoutMs = 45_000,
  permitirFallbackSemAnexo = true,
}: {
  systemPrompt: string;
  texto: string;
  anexosBinarios?: AnexoBinario[];
  complexo?: boolean;
  maxTokens?: number;
  responseJsonGemini?: boolean;
  timeoutMs?: number;
  permitirFallbackSemAnexo?: boolean;
}): Promise<ResultadoIa> {
  const cfg = obterConfigIa();
  if (!cfg.disponivel || !cfg.primario) {
    throw new Error('Nenhum provedor de IA configurado (defina ANTHROPIC_API_KEY e/ou GEMINI_API_KEY no Supabase).');
  }

  const executar = async (provedor: ProvedorIa) => {
    if (provedor === 'anthropic') {
      return await chamarAnthropic({
        cfg,
        systemPrompt,
        texto,
        anexosBinarios,
        complexo,
        maxTokens,
        timeoutMs,
        permitirFallbackSemAnexo,
      });
    }
    return await chamarGemini({
      cfg,
      systemPrompt,
      texto,
      anexosBinarios,
      complexo,
      maxTokens,
      responseJsonGemini,
      timeoutMs,
      permitirFallbackSemAnexo,
    });
  };

  try {
    const res = await executar(cfg.primario);
    return { ...res, provedor: cfg.primario, fallbackUsado: false };
  } catch (errPrimario) {
    if (cfg.secundario && deveAcionarFallback(errPrimario)) {
      console.warn(
        `ia_client fallback ${cfg.primario} -> ${cfg.secundario}:`,
        errPrimario instanceof Error ? errPrimario.message.slice(0, 200) : String(errPrimario),
      );
      try {
        const resSec = await executar(cfg.secundario);
        return { ...resSec, provedor: cfg.secundario, fallbackUsado: true };
      } catch (errSecundario) {
        const m1 = errPrimario instanceof Error ? errPrimario.message : String(errPrimario);
        const m2 = errSecundario instanceof Error ? errSecundario.message : String(errSecundario);
        throw new Error(`${cfg.primario}: ${m1} | Fallback ${cfg.secundario}: ${m2}`);
      }
    }
    throw errPrimario;
  }
}
