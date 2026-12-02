import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Palette, Save, Search, Sparkles, Wand2 } from 'lucide-react';
import { downloadPhase1Csv } from './ResearchPhase1';
import { saveLibraryItem } from './ResearchPhase2';

// ============================================================================
// PHASE 3 — Mockup Studio sub-tools: AI Brand Builder, Logo & Banner Design
// (Etsy 500x500 + 3360x840, Cloudflare/Puter free generator, HD PNG),
// Make Products. Existing studio code untouched; new section only.
// ============================================================================

type StudioToolTab = 'brand' | 'logo' | 'products';

// --- Minimal Puter.com client (same pattern as MockupStudioPanel, no coupling) ---

interface PuterSdk {
  auth?: {
    isSignedIn: () => boolean;
    signIn: () => Promise<unknown>;
  };
  ai?: {
    txt2img: (
      prompt: string,
      options?: { model?: string; testMode?: boolean }
    ) => Promise<HTMLImageElement | string | { src?: string; url?: string }>;
  };
}

// Puter.com image models — LIVE catalog (api.puter.com, Dec 2026) se verified.
// SDXL Base+Lightning retired (catalog me likhe hain, runtime par deprecated). ZINDA + saste:
// workers-ai FLUX.1 Schnell (~3 credit) -> Banana/Flash refill (~1000/mo) par.
// 'auto' = FREE Schnell pehle (rukta nahi).
const PUTER_MODELS = [
  { id: 'auto', label: 'Auto Sasta (FREE FLUX → Nano Banana)' },
  { id: 'workers-ai:black-forest-labs/flux.1-schnell', label: 'FREE FLUX.1 Schnell (~3 credit)' },
  { id: 'google/gemini-nano-banana-2.1', label: 'Nano Banana 2.1 (fast + cheap)' },
] as const;

const PUTER_AUTO_ORDER: readonly string[] = [
  'workers-ai:black-forest-labs/flux.1-schnell',
  'google/gemini-nano-banana-2.1',
];

async function puterGenerateWithFallback(
  ai: NonNullable<PuterSdk['ai']>,
  prompt: string,
  selectedId: string,
): Promise<string> {
  const order = selectedId === 'auto' ? [...PUTER_AUTO_ORDER] : [selectedId];
  let lastErr: unknown = null;
  for (const model of order) {
    try {
      const raw = await ai.txt2img(prompt, { model, testMode: false });
      return await resolvePuterImageToDataUrl(raw);
    } catch (e) {
      lastErr = e;
    }
  }
  // Puter.js aksar Error ki jagah saada object {message, code} reject karta hai —
  // is liye har shape se asal message nikalo taake andaza lagana na pare.
  if (lastErr instanceof Error && lastErr.message) {
    throw lastErr;
  }
  if (typeof lastErr === 'object' && lastErr !== null && 'message' in lastErr) {
    const m = (lastErr as { message?: unknown }).message;
    if (typeof m === 'string' && m.trim()) throw new Error(m);
  }
  if (typeof lastErr === 'string' && lastErr.trim()) {
    throw new Error(lastErr);
  }
  throw new Error('Puter image generation fail ho gayi (login, quota ya network check karein).');
}

function getPuterSdk(): PuterSdk | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { puter?: PuterSdk }).puter;
}

async function resolvePuterImageToDataUrl(
  output: HTMLImageElement | string | { src?: string; url?: string }
): Promise<string> {
  if (typeof output === 'string') return output;
  const src =
    output instanceof HTMLImageElement
      ? output.src
      : typeof output === 'object' && output
        ? output.src || output.url || ''
        : '';
  if (!src) throw new Error('Puter did not return an image.');
  if (src.startsWith('data:image/')) return src;
  if (output instanceof HTMLImageElement) {
    try {
      if (!output.complete || output.naturalWidth === 0) {
        await new Promise<void>((resolve, reject) => {
          output.onload = () => resolve();
          output.onerror = () => reject(new Error('Image load error'));
        });
      }
      if (output.naturalWidth > 0 && output.naturalHeight > 0) {
        const c = document.createElement('canvas');
        c.width = output.naturalWidth;
        c.height = output.naturalHeight;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(output, 0, 0);
          return c.toDataURL('image/png');
        }
      }
    } catch {
      // Cross-origin — return direct src (still previews fine)
    }
  }
  return src;
}

function downloadDataUrl(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

// ----------------------------------------------------------------------------
// 1. AI Brand Builder
// ----------------------------------------------------------------------------

interface BrandKit {
  names: string[];
  tagline: string;
  palette: Array<{ name: string; hex: string }>;
  styleGuide: string[];
  source: 'ai' | 'heuristic';
}

function BrandBuilder() {
  const [niche, setNiche] = useState('');
  const [vibe, setVibe] = useState('Minimalist');
  const [buyer, setBuyer] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kit, setKit] = useState<BrandKit | null>(null);
  const [savedTick, setSavedTick] = useState(false);
  const [copied, setCopied] = useState(false);

  const generate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!niche.trim()) {
      setError('Apni niche likhein (e.g. soy candles, printable planners).');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/brand/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ niche: niche.trim(), vibe, buyer: buyer.trim(), provider: 'gemini' }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Brand generation failed.');
      setKit({
        names: Array.isArray(data.names) ? data.names.map(String).slice(0, 6) : [],
        tagline: String(data.tagline || ''),
        palette: Array.isArray(data.palette) ? data.palette.slice(0, 5).map((p: { name?: string; hex?: string }) => ({ name: String(p.name || 'Tone'), hex: String(p.hex || '#CCCCCC') })) : [],
        styleGuide: Array.isArray(data.styleGuide) ? data.styleGuide.map(String).slice(0, 7) : [],
        source: data.source === 'ai' ? 'ai' : 'heuristic',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Brand generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const kitText = useMemo(() => {
    if (!kit) return '';
    return [
      `Shop names: ${kit.names.join(' | ')}`,
      `Tagline: ${kit.tagline}`,
      `Palette: ${kit.palette.map((p) => `${p.name} ${p.hex}`).join(' · ')}`,
      'Style guide:',
      ...kit.styleGuide.map((s) => `- ${s}`),
    ].join('\n');
  }, [kit]);

  return (
    <div className="space-y-4">
      <form onSubmit={generate} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Your niche</span>
          <input value={niche} onChange={(e) => setNiche(e.target.value)} placeholder="e.g. soy candles" className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Brand vibe</span>
          <select value={vibe} onChange={(e) => setVibe(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-800">
            {['Minimalist', 'Boho', 'Luxury', 'Playful', 'Vintage', 'Modern'].map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Target buyer (optional)</span>
          <input value={buyer} onChange={(e) => setBuyer(e.target.value)} placeholder="e.g. new moms, USA" className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" />
        </label>
        <div className="sm:col-span-3">
          <button type="submit" disabled={loading} className="px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60 whitespace-nowrap">
            {loading ? 'Building brand...' : 'Generate Brand Kit'}
          </button>
        </div>
      </form>
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">{error}</div>}

      {kit && (
        <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
          <div>
            <div className="text-xs font-bold text-slate-900">SHOP NAME IDEAS <span className="font-normal text-slate-500">({kit.source === 'ai' ? 'AI' : 'offline'})</span></div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {kit.names.map((n) => (
                <span key={n} className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-xs font-semibold text-slate-800">{n}</span>
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900">TAGLINE</div>
            <div className="text-sm text-slate-700 italic">“{kit.tagline}”</div>
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1"><Palette className="w-3.5 h-3.5" /> BRAND PALETTE</div>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {kit.palette.map((p) => (
                <span key={p.hex + p.name} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-mono text-slate-700" title={p.name}>
                  <span className="w-4 h-4 rounded border border-slate-300 inline-block" style={{ backgroundColor: p.hex }} />
                  {p.hex}
                </span>
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900">STYLE GUIDE</div>
            <ul className="mt-1 space-y-1 text-xs text-slate-700 list-disc pl-4">
              {kit.styleGuide.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { navigator.clipboard.writeText(kitText); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-white whitespace-nowrap">
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied!' : 'Copy Kit'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const ok = saveLibraryItem('report', `Brand kit — ${niche.trim().slice(0, 50)}`, { kind2: 'brand', text: kitText, niche: niche.trim(), vibe });
                if (ok) { setSavedTick(true); setTimeout(() => setSavedTick(false), 1500); }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savedTick ? 'Saved to Library!' : 'Save to Library'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// 2. Logo & Banner Design (Etsy presets, Cloudflare/Puter free, HD PNG)
// ----------------------------------------------------------------------------

type LogoPreset = 'icon' | 'banner';
const PRESETS: Record<LogoPreset, { label: string; w: number; h: number }> = {
  icon: { label: 'Shop Icon 500×500px', w: 500, h: 500 },
  banner: { label: 'Etsy Big Banner 3360×840px', w: 3360, h: 840 },
};

async function resizeCover(dataUrl: string, w: number, h: number): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('Image load failed'));
    im.src = dataUrl;
  });
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  return c.toDataURL('image/png');
}

function LogoBanner() {
  const [preset, setPreset] = useState<LogoPreset>('icon');
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('Minimalist flat vector');
  const [provider, setProvider] = useState<'cloudflare' | 'puter'>('cloudflare');
  const [puterModel, setPuterModel] = useState<string>(PUTER_MODELS[0].id); // 'auto'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [finalPng, setFinalPng] = useState<string | null>(null);

  const generate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!prompt.trim()) {
      setError('Logo/banner prompt likhein (e.g. cute candle logo with leaves).');
      return;
    }
    setLoading(true);
    setError(null);
    setPreview(null);
    setFinalPng(null);
    const fullPrompt =
      preset === 'icon'
        ? `Square Etsy shop icon logo of ${prompt.trim()}, ${style}, centered emblem, clean solid background, flat vector logo, no photo, no watermark, no text clutter`
        : `Wide panoramic Etsy shop banner of ${prompt.trim()}, ${style}, airy composition with empty space on the left for shop name text, no watermark`;
    try {
      let dataUrl: string;
      if (provider === 'puter') {
        const puter = getPuterSdk();
        if (!puter?.auth || !puter?.ai) throw new Error('Puter.js SDK load nahi hua — internet check karein ya Cloudflare chunein.');
        if (!puter.auth.isSignedIn()) {
          try {
            await puter.auth.signIn();
          } catch {
            throw new Error('Puter login zaroori hai — cancel hone par wapas try karein.');
          }
          if (!puter.auth.isSignedIn()) throw new Error('Puter login poori nahi hui.');
        }
        dataUrl = await puterGenerateWithFallback(puter.ai, fullPrompt, puterModel);
      } else {
        const resp = await fetch('/api/mockup/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ product: fullPrompt, scene: preset === 'icon' ? 'centered logo on clean solid background' : 'wide panoramic banner composition', mode: 'free' }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.imageDataUrl) throw new Error(data.error || 'AI image generation failed.');
        dataUrl = String(data.imageDataUrl);
      }
      setPreview(dataUrl);
      try {
        const sized = await resizeCover(dataUrl, PRESETS[preset].w, PRESETS[preset].h);
        setFinalPng(sized);
      } catch {
        setError('Exact-size resize fail hua (image host CORS) — neeche original download use karein.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo/banner generation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={generate} className="space-y-3">
        <div className="flex w-full overflow-x-auto items-center gap-1 p-1 bg-slate-200/70 rounded-lg whitespace-nowrap" style={{ WebkitOverflowScrolling: 'touch' }}>
          {(Object.keys(PRESETS) as LogoPreset[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPreset(p)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${preset === p ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {PRESETS[p].label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block sm:col-span-2">
            <span className="text-xs font-semibold text-slate-700">Logo / banner prompt</span>
            <input value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="e.g. cute soy candle logo with eucalyptus leaves" className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">Style</span>
            <select value={style} onChange={(e) => setStyle(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-800">
              {['Minimalist flat vector', 'Boho hand-drawn', 'Luxury gold line-art', 'Watercolor soft', 'Vintage badge', 'Modern geometric'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">Free generator</span>
            <select value={provider} onChange={(e) => setProvider(e.target.value as 'cloudflare' | 'puter')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-800">
              <option value="cloudflare">Cloudflare (server, free)</option>
              <option value="puter">Puter.com (your account)</option>
            </select>
          </label>
          {provider === 'puter' && (
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">Puter model</span>
              <select value={puterModel} onChange={(e) => setPuterModel(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-800">
                {PUTER_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <button type="submit" disabled={loading} className="px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60 whitespace-nowrap">
          {loading ? 'Generating...' : `Generate ${PRESETS[preset].label}`}
        </button>
      </form>
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">{error}</div>}

      {preview && (
        <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
          <div className="text-xs font-bold text-slate-900">PREVIEW {finalPng ? `(exact ${PRESETS[preset].label})` : '(original size)'}</div>
          <img src={finalPng || preview} alt="Logo/banner preview" className="max-h-64 rounded-lg border border-slate-200 bg-white object-contain" />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (finalPng) downloadDataUrl(finalPng, `pappu-${preset}-${PRESETS[preset].w}x${PRESETS[preset].h}-${Date.now()}.png`);
                else if (preview) downloadDataUrl(preview, `pappu-${preset}-original-${Date.now()}.png`);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download HD PNG</span>
            </button>
            <button
              type="button"
              onClick={() => {
                saveLibraryItem('idea', `Logo/banner recipe — ${preset} (${PRESETS[preset].label})`, { text: `Preset: ${PRESETS[preset].label}\nStyle: ${style}\nPrompt: ${prompt.trim()}`, kind2: 'logo-banner' });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-white whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save recipe</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// 3. Make Products (niche -> sellable ideas + ready AI design prompts)
// ----------------------------------------------------------------------------

function MakeProducts() {
  const [niche, setNiche] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ideas, setIdeas] = useState<string[]>([]);
  const [designPrompts, setDesignPrompts] = useState<string[]>([]);
  const [context, setContext] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [savedTick, setSavedTick] = useState<string | null>(null);

  const generate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!niche.trim()) {
      setError('Niche likhein (e.g. printable wall art, soy candles).');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/research/niche', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: niche.trim(), mode: 'auto', limit: 20, provider: 'gemini' }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Product research failed.');
      const tags: string[] = Array.isArray(data.topTags) ? data.topTags.slice(0, 6).map((t: { tag?: string }) => String(t.tag || '')).filter(Boolean) : [];
      const avg = Number(data.avgPrice || 0);
      const k = niche.trim();
      const out: string[] = [];
      if (tags[0]) out.push(`Bundle bestseller: "${tags[0]} + ${tags[1] || 'gift set'}" combo listing`);
      if (tags[0]) out.push(`Personalized angle: "${tags[0]} custom/personalized" variant`);
      if (avg > 0) out.push(`Price ladder: entry $${(avg * 0.85).toFixed(2)} + premium bundle $${(avg * 1.6).toFixed(2)}`);
      if (tags[2]) out.push(`Sub-niche spin: "${tags[2]}" focused micro-collection (5–7 listings)`);
      out.push(`Seasonal twin: "${k}" holiday/gifting edition`);
      const prompts = out.slice(0, 5).map((idea, i) => {
        const tagBit = tags[i % Math.max(tags.length, 1)] || k;
        return `Etsy product design for "${k}" — ${idea}. Style: clean commercial ${tagBit} artwork, soft studio lighting, trending 2026 Etsy aesthetic, ultra high resolution, no watermark, no text errors.`;
      });
      setIdeas(out.slice(0, 5));
      setDesignPrompts(prompts);
      setContext(`Avg $${avg > 0 ? avg.toFixed(2) : 'n/a'} · top tags: ${tags.slice(0, 4).join(', ') || 'n/a'}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Product idea generation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={generate} className="flex flex-wrap items-end gap-3">
        <label className="block flex-1 min-w-[220px]">
          <span className="text-xs font-semibold text-slate-700">Enter a niche</span>
          <div className="relative mt-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input value={niche} onChange={(e) => setNiche(e.target.value)} placeholder="e.g. printable wall art" className="w-full pl-10 pr-4 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" />
          </div>
        </label>
        <button type="submit" disabled={loading} className="px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60 whitespace-nowrap">
          {loading ? 'Making...' : 'Make Products'}
        </button>
      </form>
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">{error}</div>}
      {context && <div className="text-[11px] text-slate-500">Market context: {context} (live research)</div>}

      {ideas.length > 0 && (
        <div className="space-y-3">
          {ideas.map((idea, i) => (
            <div key={i} className="border border-slate-200 rounded-xl p-4 space-y-2 bg-slate-50/50">
              <div className="text-sm font-semibold text-slate-900">{i + 1}. {idea}</div>
              <div className="rounded-lg bg-white border border-slate-200 p-2.5 text-[11px] font-mono text-slate-700 leading-relaxed">{designPrompts[i]}</div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => { navigator.clipboard.writeText(designPrompts[i]); setCopiedIdx(i); setTimeout(() => setCopiedIdx(null), 1500); }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-orange-700 hover:text-orange-800"
                >
                  {copiedIdx === i ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedIdx === i ? 'Copied!' : 'Copy design prompt'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    saveLibraryItem('idea', idea.slice(0, 80), { text: `${idea}\nDesign prompt: ${designPrompts[i]}`, keyword: niche.trim() });
                    setSavedTick(idea);
                    setTimeout(() => setSavedTick(null), 1500);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700 hover:underline"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savedTick === idea ? 'Saved!' : 'Save idea'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// Panel shell with 3 clean sub-tools
// ----------------------------------------------------------------------------

export function StudioToolsPanel() {
  const [tool, setTool] = useState<StudioToolTab>('brand');
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
          <Wand2 className="w-4 h-4 text-orange-700" />
          <span>Studio Tools — Brand, Logo &amp; Products</span>
        </h3>
        <div className="flex w-full overflow-x-auto items-center gap-1 p-1 bg-slate-200/70 rounded-lg whitespace-nowrap" style={{ WebkitOverflowScrolling: 'touch' }}>
          {(
            [
              { id: 'brand', label: 'AI Brand Builder' },
              { id: 'logo', label: 'Logo & Banner Design' },
              { id: 'products', label: 'Make Products' },
            ] as Array<{ id: StudioToolTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTool(t.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${tool === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-slate-500 -mt-2">
        {tool === 'brand' && 'Shop name, tagline, palette aur style guide — 1 click mein, Library mein save karein.'}
        {tool === 'logo' && 'Etsy Shop Icon (500×500) aur Big Banner (3360×840) — free generator se, exact size HD PNG download.'}
        {tool === 'products' && 'Niche likhein — sellable ideas + copy-paste AI design prompts tayyar.'}
      </p>
      {tool === 'brand' && <BrandBuilder />}
      {tool === 'logo' && <LogoBanner />}
      {tool === 'products' && <MakeProducts />}
      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
        <Sparkles className="w-3.5 h-3.5 text-slate-400" />
        <span>Tip: Brand Builder aur Make Products ki har item Library (Research tab) mein save hoti hai.</span>
      </div>
    </div>
  );
}
