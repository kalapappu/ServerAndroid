import { GoogleGenAI } from '@google/genai';

export type AiTextProvider =
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'github'
  | 'mistral'
  | 'nvidia'
  | 'cloudflare';

export const AUTO_FALLBACK_ORDER: AiTextProvider[] = [
  'gemini',
  'groq',
  'openrouter',
  'github',
  'mistral',
  'nvidia',
  'cloudflare',
];

export interface ProviderDefaultMeta {
  id: AiTextProvider;
  label: string;
  defaultModel: string;
  fallbackModels: string[];
}

export const PROVIDER_META: Record<AiTextProvider, ProviderDefaultMeta> = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: '',
    fallbackModels: [],
  },
  groq: {
    id: 'groq',
    label: 'Groq (Free Fast Llama)',
    defaultModel: '',
    fallbackModels: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter (Free Router)',
    defaultModel: '',
    fallbackModels: ['openrouter/free'],
  },
  github: {
    id: 'github',
    label: 'GitHub Models (Free GPT-4o Mini)',
    defaultModel: '',
    fallbackModels: ['openai/gpt-4o-mini', 'meta/llama-3.3-70b-instruct'],
  },
  mistral: {
    id: 'mistral',
    label: 'Mistral AI (Free Tier)',
    defaultModel: '',
    fallbackModels: ['mistral-small-latest'],
  },
  nvidia: {
    id: 'nvidia',
    label: 'NVIDIA NIM (Free Credits)',
    defaultModel: '',
    fallbackModels: [],
  },
  cloudflare: {
    id: 'cloudflare',
    label: 'Cloudflare Workers AI Text',
    defaultModel: '',
    fallbackModels: [
      '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      '@cf/meta/llama-3.1-8b-instruct-fast',
    ],
  },
};

type SavedModelResolver = (provider: AiTextProvider) => string | undefined;
let savedModelResolver: SavedModelResolver | null = null;

export function setSavedModelResolver(fn: SavedModelResolver): void {
  savedModelResolver = fn;
}

export function getSavedModelForProvider(provider: AiTextProvider): string | undefined {
  const val = savedModelResolver ? savedModelResolver(provider) : undefined;
  const clean = (val || '').trim();
  if (!clean || clean === 'auto' || clean === 'manual') return undefined;
  return clean;
}

export function isValidAiTextProvider(val: string | undefined | null): val is AiTextProvider {
  return Boolean(val && val in PROVIDER_META);
}

export function isProviderConfigured(provider: AiTextProvider): boolean {
  switch (provider) {
    case 'gemini':
      return Boolean(process.env.GEMINI_API_KEY?.trim());
    case 'groq':
      return Boolean(process.env.GROQ_API_KEY?.trim());
    case 'openrouter':
      return Boolean(process.env.OPENROUTER_API_KEY?.trim());
    case 'github':
      return Boolean(process.env.GITHUB_MODELS_TOKEN?.trim());
    case 'mistral':
      return Boolean(process.env.MISTRAL_API_KEY?.trim());
    case 'nvidia':
      return Boolean(process.env.NVIDIA_API_KEY?.trim());
    case 'cloudflare':
      return Boolean(
        process.env.CLOUDFLARE_ACCOUNT_ID?.trim() && process.env.CLOUDFLARE_API_TOKEN?.trim()
      );
    default:
      return false;
  }
}

// ============================================================================
// Live Auto-Model Discovery (6-hour in-memory cache per provider)
// Automatically pulls current official models from each provider's own site
// so retired models never break the software.
// ============================================================================

interface CachedModelList {
  models: string[];
  fetchedAt: number;
  live: boolean;
}

const MODEL_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const liveModelCache = new Map<AiTextProvider, CachedModelList>();

async function fetchJsonWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 5500
): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...options, signal: controller.signal });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function dedupePreserve(list: string[], max = 12): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const clean = (raw || '').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

function scoreGeminiTextModel(id: string): number {
  const lower = id.toLowerCase();
  const verMatch = lower.match(/^gemini-(\d+(?:\.\d+)?)/);
  const ver = verMatch ? parseFloat(verMatch[1]) : 0;
  let score = ver * 100;
  // Prefer fast stable flash models first, then flash-lite, then pro; demote exp/preview slightly
  if (lower.includes('flash') && !lower.includes('lite')) score += 25;
  else if (lower.includes('flash-lite') || lower.includes('lite')) score += 18;
  else if (lower.includes('pro')) score += 8;
  if (lower.includes('preview')) score -= 6;
  if (lower.includes('exp') || lower.includes('thinking')) score -= 12;
  return score;
}

let cachedGeminiImageModels: { models: string[]; fetchedAt: number } | null = null;

export async function discoverLiveGeminiImageModels(forceRefresh = false): Promise<string[]> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return [];
  if (!forceRefresh && cachedGeminiImageModels && Date.now() - cachedGeminiImageModels.fetchedAt < MODEL_CACHE_TTL_MS) {
    return cachedGeminiImageModels.models;
  }
  const data = (await fetchJsonWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
  )) as { models?: Array<{ name?: string; supportedGenerationMethods?: string[] }> } | null;

  if (data?.models && Array.isArray(data.models)) {
    const imageIds = data.models
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => (m.name || '').replace(/^models\//, '').trim())
      .filter((id) => id.startsWith('gemini-') && /image|nano-banana/i.test(id) && !/-latest$/i.test(id))
      .sort((a, b) => scoreGeminiTextModel(b) - scoreGeminiTextModel(a));
    if (imageIds.length > 0) {
      const deduped = dedupePreserve(imageIds, 8);
      cachedGeminiImageModels = { models: deduped, fetchedAt: Date.now() };
      return deduped;
    }
  }
  return cachedGeminiImageModels?.models || [];
}

async function discoverLiveModelsForProvider(provider: AiTextProvider): Promise<CachedModelList> {
  const defaults = PROVIDER_META[provider].fallbackModels;

  if (provider === 'gemini') {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return { models: [...defaults], fetchedAt: Date.now(), live: false };
    const data = (await fetchJsonWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    )) as { models?: Array<{ name?: string; supportedGenerationMethods?: string[] }> } | null;

    if (data?.models && Array.isArray(data.models)) {
      // Dynamic live discovery: no rigid hardcoded defaults — always rank active live Gemini models
      // returned by Google's API for this key on the current date (newest stable Flash first).
      const badPattern = /embed|imagen|veo|aqa|tts|audio|robotics|image|vision|bisect|gemma-2|computer-use|-latest$/i;
      const liveIds = data.models
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => (m.name || '').replace(/^models\//, '').trim())
        .filter((id) => id.startsWith('gemini-') && !badPattern.test(id))
        .sort((a, b) => scoreGeminiTextModel(b) - scoreGeminiTextModel(a));

      if (liveIds.length > 0) {
        return {
          models: dedupePreserve(liveIds, 16),
          fetchedAt: Date.now(),
          live: true,
        };
      }
    }
    return { models: [...defaults], fetchedAt: Date.now(), live: false };
  }

  if (provider === 'groq') {
    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) return { models: [...defaults], fetchedAt: Date.now(), live: false };
    const data = (await fetchJsonWithTimeout('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
    })) as { data?: Array<{ id?: string; active?: boolean }> } | null;

    if (data?.data && Array.isArray(data.data)) {
      const badPattern = /whisper|tts|guard|orpheus|playai|distil-whisper|allam|compound-beta/i;
      const liveIds = data.data
        .filter((m) => m.active !== false && m.id && !badPattern.test(m.id))
        .map((m) => m.id!.trim());
      if (liveIds.length > 0) {
        const preferred = defaults.filter((d) => liveIds.includes(d));
        const llamaModels = liveIds.filter((id) => /llama|qwen|mixtral/i.test(id));
        return {
          models: dedupePreserve([...preferred, ...llamaModels, ...liveIds], 10),
          fetchedAt: Date.now(),
          live: true,
        };
      }
    }
    return { models: [...defaults], fetchedAt: Date.now(), live: false };
  }

  if (provider === 'openrouter') {
    // Public catalog endpoint — returns real-time live :free models directly from OpenRouter
    const data = (await fetchJsonWithTimeout('https://openrouter.ai/api/v1/models')) as {
      data?: Array<{ id?: string; pricing?: { prompt?: string; completion?: string } }>;
    } | null;

    if (data?.data && Array.isArray(data.data)) {
      const freeIds = data.data
        .filter(
          (m) =>
            m.id &&
            (m.id.endsWith(':free') ||
              (m.pricing?.prompt === '0' && m.pricing?.completion === '0'))
        )
        .map((m) => m.id!.trim())
        .filter((id) => !/embed|vision-only|guard/i.test(id));

      if (freeIds.length > 0) {
        const preferred = defaults.filter((d) => d === 'openrouter/free' || freeIds.includes(d));
        const topFree = freeIds.filter((id) =>
          /gemini|llama|qwen|deepseek|mistral/i.test(id)
        );
        return {
          models: dedupePreserve(['openrouter/free', ...preferred, ...topFree, ...freeIds], 12),
          fetchedAt: Date.now(),
          live: true,
        };
      }
    }
    return { models: [...defaults], fetchedAt: Date.now(), live: false };
  }

  if (provider === 'github') {
    const token = process.env.GITHUB_MODELS_TOKEN?.trim();
    if (!token) return { models: [...defaults], fetchedAt: Date.now(), live: false };
    const data = (await fetchJsonWithTimeout('https://models.github.ai/catalog/models', {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
      },
    })) as Array<{ id?: string; supported_output_modalities?: string[] }> | null;

    if (Array.isArray(data)) {
      const liveIds = data
        .filter(
          (m) =>
            m.id &&
            (!m.supported_output_modalities || m.supported_output_modalities.includes('text')) &&
            !/embed/i.test(m.id)
        )
        .map((m) => m.id!.trim());
      if (liveIds.length > 0) {
        const preferred = defaults.filter((d) => liveIds.includes(d));
        const good = liveIds.filter((id) => /gpt-4|llama|mistral|deepseek/i.test(id));
        return {
          models: dedupePreserve([...preferred, ...good, ...liveIds], 10),
          fetchedAt: Date.now(),
          live: true,
        };
      }
    }
    return { models: [...defaults], fetchedAt: Date.now(), live: false };
  }

  if (provider === 'mistral') {
    const apiKey = process.env.MISTRAL_API_KEY?.trim();
    if (!apiKey) return { models: [...defaults], fetchedAt: Date.now(), live: false };
    const data = (await fetchJsonWithTimeout('https://api.mistral.ai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
    })) as { data?: Array<{ id?: string; capabilities?: { completion_chat?: boolean } }> } | null;

    if (data?.data && Array.isArray(data.data)) {
      const badPattern = /embed|moderation|ocr|voxtral|codestral-mamba/i;
      const liveIds = data.data
        .filter(
          (m) =>
            m.id &&
            !badPattern.test(m.id) &&
            (m.capabilities?.completion_chat !== false)
        )
        .map((m) => m.id!.trim());
      if (liveIds.length > 0) {
        const preferred = defaults.filter((d) => liveIds.includes(d));
        const latest = liveIds.filter((id) => id.endsWith('-latest'));
        return {
          models: dedupePreserve([...preferred, ...latest, ...liveIds], 10),
          fetchedAt: Date.now(),
          live: true,
        };
      }
    }
    return { models: [...defaults], fetchedAt: Date.now(), live: false };
  }

  if (provider === 'nvidia') {
    const apiKey = process.env.NVIDIA_API_KEY?.trim();
    if (!apiKey) return { models: [...defaults], fetchedAt: Date.now(), live: false };
    const data = (await fetchJsonWithTimeout('https://integrate.api.nvidia.com/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
    })) as { data?: Array<{ id?: string }> } | null;

    if (data?.data && Array.isArray(data.data)) {
      const liveIds = data.data
        .map((m) => (m.id || '').trim())
        .filter((id) => Boolean(id) && /instruct|chat/i.test(id) && !/embed|rerank|reward|guard/i.test(id));
      if (liveIds.length > 0) {
        const preferred = defaults.filter((d) => liveIds.includes(d));
        const llama = liveIds.filter((id) => /llama-3\.3|llama-3\.1|qwen2\.5|mistral/i.test(id));
        return {
          models: dedupePreserve([...preferred, ...llama, ...liveIds], 10),
          fetchedAt: Date.now(),
          live: true,
        };
      }
    }
    return { models: [...defaults], fetchedAt: Date.now(), live: false };
  }

  if (provider === 'cloudflare') {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
    if (!accountId || !apiToken) {
      return { models: [...defaults], fetchedAt: Date.now(), live: false };
    }
    const data = (await fetchJsonWithTimeout(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
        accountId
      )}/ai/models/search?task=Text%20Generation&per_page=25`,
      { headers: { Authorization: `Bearer ${apiToken}` } }
    )) as { result?: Array<{ name?: string }> } | null;

    if (data?.result && Array.isArray(data.result)) {
      const liveIds = data.result
        .map((m) => (m.name || '').trim())
        .filter((id) => id.startsWith('@cf/') && /llama|mistral|qwen/i.test(id));
      if (liveIds.length > 0) {
        const preferred = defaults.filter((d) => liveIds.includes(d));
        return {
          models: dedupePreserve([...preferred, ...liveIds], 10),
          fetchedAt: Date.now(),
          live: true,
        };
      }
    }
    return { models: [...defaults], fetchedAt: Date.now(), live: false };
  }

  return { models: [...defaults], fetchedAt: Date.now(), live: false };
}

export async function getLiveModelsForProvider(
  provider: AiTextProvider,
  forceRefresh = false
): Promise<CachedModelList> {
  const existing = liveModelCache.get(provider);
  if (!forceRefresh && existing && Date.now() - existing.fetchedAt < MODEL_CACHE_TTL_MS) {
    return existing;
  }
  const fresh = await discoverLiveModelsForProvider(provider);
  liveModelCache.set(provider, fresh);
  return fresh;
}

export function clearLiveModelCache(provider?: AiTextProvider): void {
  if (provider) {
    liveModelCache.delete(provider);
    if (provider === 'gemini') cachedGeminiImageModels = null;
  } else {
    liveModelCache.clear();
    cachedGeminiImageModels = null;
  }
}

export async function getAllProvidersLiveModels(forceRefresh = false): Promise<
  Record<
    AiTextProvider,
    {
      configured: boolean;
      label: string;
      defaultModel: string;
      models: string[];
      live: boolean;
    }
  >
> {
  const results = await Promise.all(
    AUTO_FALLBACK_ORDER.map(async (provider) => {
      const configured = isProviderConfigured(provider);
      const info =
        configured || provider === 'openrouter'
          ? await getLiveModelsForProvider(provider, forceRefresh)
          : {
              models: [...PROVIDER_META[provider].fallbackModels],
              fetchedAt: Date.now(),
              live: false,
            };
      return [
        provider,
        {
          configured,
          label: PROVIDER_META[provider].label,
          defaultModel: info.models[0] || PROVIDER_META[provider].defaultModel,
          models: info.models,
          live: info.live,
        },
      ] as const;
    })
  );
  return Object.fromEntries(results) as Record<
    AiTextProvider,
    {
      configured: boolean;
      label: string;
      defaultModel: string;
      models: string[];
      live: boolean;
    }
  >;
}

// ============================================================================
// Provider Runners
// ============================================================================

async function runGeminiText(
  requestedModel: string | undefined,
  systemPrompt: string,
  userPrompt: string
): Promise<{ text: string; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }
  const ai = new GoogleGenAI({ apiKey });
  const live = await getLiveModelsForProvider('gemini');
  const req = (requestedModel || getSavedModelForProvider('gemini') || '').trim();

  // User's manual/selected model always goes FIRST (no hardcoded allowlist blocking it),
  // followed by up to 5 live-fetched models from Google's current API catalog.
  const candidates = dedupePreserve(
    [
      ...(req && req !== 'auto' && req !== 'manual' ? [req] : []),
      ...live.models.filter((m) => !/-latest$/i.test(m)).slice(0, 5),
      ...PROVIDER_META.gemini.fallbackModels,
    ],
    8
  );

  if (candidates.length === 0) {
    throw new Error('Gemini live models fetch nahi ho sake. API key check karein ya Settings mein Manual Model ID save karein.');
  }

  let lastErr: Error = new Error('Gemini request failed.');
  for (const candidate of candidates) {
    try {
      const resp = await ai.models.generateContent({
        model: candidate,
        contents: `${systemPrompt}\n\n${userPrompt}`,
      });
      const text = resp.text?.trim();
      if (text) return { text, model: candidate };
      lastErr = new Error(`Gemini returned empty output on ${candidate}.`);
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      const msg = lastErr.message.toLowerCase();
      if (
        msg.includes('404') ||
        msg.includes('not_found') ||
        msg.includes('not found') ||
        msg.includes('429') ||
        msg.includes('quota') ||
        msg.includes('overloaded') ||
        msg.includes('503')
      ) {
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr;
}

const OPENAI_COMPAT_ENDPOINTS: Record<
  Exclude<AiTextProvider, 'gemini' | 'cloudflare'>,
  { url: string; fallbackUrl?: string; envVar: string; extraHeaders?: Record<string, string> }
> = {
  groq: {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    envVar: 'GROQ_API_KEY',
  },
  openrouter: {
    url: 'https://openrouter.ai/api/v1/chat/completions',
    envVar: 'OPENROUTER_API_KEY',
    extraHeaders: {
      'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
      'X-Title': 'Pappu Only Etsy',
    },
  },
  github: {
    url: 'https://models.github.ai/inference/chat/completions',
    fallbackUrl: 'https://models.inference.ai.azure.com/chat/completions',
    envVar: 'GITHUB_MODELS_TOKEN',
  },
  mistral: {
    url: 'https://api.mistral.ai/v1/chat/completions',
    envVar: 'MISTRAL_API_KEY',
  },
  nvidia: {
    url: 'https://integrate.api.nvidia.com/v1/chat/completions',
    envVar: 'NVIDIA_API_KEY',
  },
};

async function runOpenAiCompatProvider(
  provider: Exclude<AiTextProvider, 'gemini' | 'cloudflare'>,
  requestedModel: string | undefined,
  systemPrompt: string,
  userPrompt: string
): Promise<{ text: string; model: string }> {
  const cfg = OPENAI_COMPAT_ENDPOINTS[provider];
  const apiKey = process.env[cfg.envVar]?.trim();
  if (!apiKey) {
    throw new Error(`${cfg.envVar} is not configured.`);
  }

  const live = await getLiveModelsForProvider(provider);
  const req = (requestedModel || getSavedModelForProvider(provider) || '').trim();

  // Always try the user's explicit/saved manual model FIRST (never silently overwrite it),
  // then auto-fallback through live-discovered models from the provider's current API.
  const candidates = dedupePreserve(
    [
      ...(req && req !== 'auto' && req !== 'manual' ? [req] : []),
      ...live.models.slice(0, 5),
      ...PROVIDER_META[provider].fallbackModels,
    ],
    6
  );

  if (candidates.length === 0) {
    throw new Error(`${PROVIDER_META[provider].label}: koi live model nahi mila. Settings mein Manual Model ID save karein.`);
  }

  const urls = cfg.fallbackUrl ? [cfg.url, cfg.fallbackUrl] : [cfg.url];
  let lastError = `${PROVIDER_META[provider].label} request failed.`;

  for (const endpoint of urls) {
    for (const candidateModel of candidates) {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          ...(cfg.extraHeaders || {}),
        },
        body: JSON.stringify({
          model: candidateModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.5,
        }),
      });

      if (!resp.ok) {
        const errText = await resp.text();
        lastError = `${PROVIDER_META[provider].label} (${resp.status}) on ${candidateModel}: ${errText.slice(0, 200)}`;
        if ([400, 404, 422, 429, 500, 502, 503].includes(resp.status)) {
          continue;
        }
        throw new Error(lastError);
      }

      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        error?: { message?: string };
      };
      if (data.error?.message) {
        lastError = `${PROVIDER_META[provider].label} error: ${data.error.message}`;
        continue;
      }
      const content = data.choices?.[0]?.message?.content?.trim();
      if (content) {
        return { text: content, model: candidateModel };
      }
      lastError = `${PROVIDER_META[provider].label} returned empty output on ${candidateModel}.`;
    }
  }

  throw new Error(lastError);
}

async function runCloudflareTextProvider(
  requestedModel: string | undefined,
  systemPrompt: string,
  userPrompt: string
): Promise<{ text: string; model: string }> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !apiToken) {
    throw new Error('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are not configured.');
  }

  const live = await getLiveModelsForProvider('cloudflare');
  const req = (requestedModel || getSavedModelForProvider('cloudflare') || '').trim();
  const candidates = dedupePreserve(
    [
      ...(req && req !== 'auto' && req !== 'manual' ? [req] : []),
      ...live.models.slice(0, 5),
      ...PROVIDER_META.cloudflare.fallbackModels,
    ],
    6
  );

  if (candidates.length === 0) {
    throw new Error('Cloudflare AI: koi live model nahi mila. Settings mein Manual Model ID save karein.');
  }

  let lastError = 'Cloudflare Workers AI Text request failed.';
  for (const candidateModel of candidates) {
    const resp = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
        accountId
      )}/ai/run/${candidateModel}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          max_tokens: 2048,
        }),
      }
    );

    if (!resp.ok) {
      const errText = await resp.text();
      lastError = `Cloudflare AI (${resp.status}) on ${candidateModel}: ${errText.slice(0, 200)}`;
      if ([400, 404, 429, 500, 502, 503].includes(resp.status)) {
        continue;
      }
      throw new Error(lastError);
    }

    const data = (await resp.json()) as {
      success?: boolean;
      result?: {
        response?: string;
        choices?: Array<{ message?: { content?: string } }>;
      };
      errors?: Array<{ message?: string }>;
    };

    const content =
      data.result?.response?.trim() ||
      data.result?.choices?.[0]?.message?.content?.trim() ||
      '';
    if (content) {
      return { text: content, model: candidateModel };
    }
    lastError =
      data.errors?.[0]?.message || `Cloudflare AI returned empty output on ${candidateModel}.`;
  }

  throw new Error(lastError);
}

export async function runSingleProviderText(
  provider: AiTextProvider,
  model: string | undefined,
  systemPrompt: string,
  userPrompt: string
): Promise<{ text: string; provider: AiTextProvider; model: string }> {
  // 'auto' = koi fixed default nahi — server live official list se khud uthata hai.
  const autoModel = model === 'auto' ? undefined : model;
  if (provider === 'gemini') {
    const res = await runGeminiText(autoModel, systemPrompt, userPrompt);
    return { ...res, provider: 'gemini' };
  }
  if (provider === 'cloudflare') {
    const res = await runCloudflareTextProvider(autoModel, systemPrompt, userPrompt);
    return { ...res, provider: 'cloudflare' };
  }
  const res = await runOpenAiCompatProvider(provider, autoModel, systemPrompt, userPrompt);
  return { ...res, provider };
}

export async function runAiWithAutoFallback(options: {
  preferredProvider?: AiTextProvider;
  preferredModel?: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<{
  text: string;
  provider: AiTextProvider;
  model: string;
  attempted: string[];
}> {
  const preferred =
    options.preferredProvider && isValidAiTextProvider(options.preferredProvider)
      ? options.preferredProvider
      : 'gemini';

  const chain: AiTextProvider[] = [
    preferred,
    ...AUTO_FALLBACK_ORDER.filter((p) => p !== preferred),
  ].filter((p) => isProviderConfigured(p));

  if (chain.length === 0) {
    throw new Error(
      'Koi AI API key save nahi hai. Settings -> API Keys mein Gemini, Groq, OpenRouter, GitHub, Mistral, NVIDIA, ya Cloudflare key add karein (100% FREE tiers available).'
    );
  }

  const attempted: string[] = [];
  let lastError = 'All configured AI providers failed.';

  for (const provider of chain) {
    const modelForProvider =
      provider === preferred && options.preferredModel && options.preferredModel !== 'auto'
        ? options.preferredModel
        : getSavedModelForProvider(provider);
    try {
      const result = await runSingleProviderText(
        provider,
        modelForProvider,
        options.systemPrompt,
        options.userPrompt
      );
      attempted.push(`${provider}:${result.model} (OK)`);
      return {
        text: result.text,
        provider: result.provider,
        model: result.model,
        attempted,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      attempted.push(`${provider} (failed: ${msg.slice(0, 90)})`);
      lastError = msg;
    }
  }

  throw new Error(`AI generation failed across providers. Last error: ${lastError}`);
}
