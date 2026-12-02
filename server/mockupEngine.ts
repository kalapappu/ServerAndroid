import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { GoogleGenAI } from '@google/genai';
import { discoverLiveGeminiImageModels } from './aiProviders.ts';

const execFileAsync = promisify(execFile);

export type MockupProviderId =
  | 'cloudflare'
  | 'pollinations'
  | 'leonardo'
  | 'nano_banana'
  | 'studio_compositor'
  | 'prompt_fallback';

export type MockupGenerationMode = 'auto' | 'free' | 'api';

export interface DesignImageInput {
  base64: string;
  mimeType: string;
}

export interface MockupGenerateResult {
  ok: boolean;
  provider: string;
  providerId: MockupProviderId;
  consumedAiQuota: boolean;
  messageRomanUrdu: string;
  imageBuffer?: Buffer;
  mimeType?: string;
  imageDataUrl?: string;
  sceneId?: string;
  useClientCompositor?: boolean;
  promptUsed: string;
  fallbackPrompt?: string;
  attempts: string[];
}

interface BuiltinSceneSpec {
  id: string;
  name: string;
  fileName: string;
  keywords: RegExp;
  printArea: { x: number; y: number; w: number; h: number };
  blend: 'Multiply' | 'Over';
}

const BUILTIN_SCENES: BuiltinSceneSpec[] = [
  {
    id: 'tshirt-flatlay',
    name: 'Heavyweight Cotton Tee',
    fileName: 'mockup_tshirt_flatlay_1795179933237.jpg',
    keywords: /\b(t-?shirt|tee|shirt|hoodie|sweatshirt|apparel|clothing|merch|cotton)\b/i,
    printArea: { x: 0.305, y: 0.275, w: 0.39, h: 0.43 },
    blend: 'Multiply',
  },
  {
    id: 'ceramic-mug',
    name: 'Matte Ceramic Mug (11oz)',
    fileName: 'mockup_ceramic_mug_1795179930531.jpg',
    keywords: /\b(mug|cup|coffee|tea|ceramic|tumbler|drinkware)\b/i,
    printArea: { x: 0.385, y: 0.4, w: 0.23, h: 0.25 },
    blend: 'Multiply',
  },
  {
    id: 'framed-wall-art',
    name: 'Oak Framed Wall Print',
    fileName: 'mockup_framed_art_1795179932940.jpg',
    keywords: /\b(frame|poster|wall art|print|artwork|painting|canvas print|living room)\b/i,
    printArea: { x: 0.399, y: 0.207, w: 0.202, h: 0.425 },
    blend: 'Multiply',
  },
  {
    id: 'canvas-tote',
    name: 'Natural Heavy Canvas Tote',
    fileName: 'mockup_canvas_tote_1795179948145.jpg',
    keywords: /\b(tote|bag|pouch|canvas bag|handbag|shopper)\b/i,
    printArea: { x: 0.32, y: 0.45, w: 0.36, h: 0.34 },
    blend: 'Multiply',
  },
  {
    id: 'ipad-planner',
    name: 'Tablet Digital Planner',
    fileName: 'mockup_ipad_planner_1795179944563.jpg',
    keywords: /\b(ipad|tablet|planner|digital|printable|ebook|pdf|template|notion|goodnotes)\b/i,
    printArea: { x: 0.283, y: 0.289, w: 0.434, h: 0.422 },
    blend: 'Over',
  },
  {
    id: 'candle-jar',
    name: 'Amber Apothecary Candle',
    fileName: 'mockup_candle_jar_1795179933100.jpg',
    keywords: /\b(candle|jar|soy|scent|fragrance|bottle|label|apothecary|skincare)\b/i,
    printArea: { x: 0.33, y: 0.455, w: 0.34, h: 0.245 },
    blend: 'Multiply',
  },
];

export function matchBuiltinScene(product: string, scene: string): BuiltinSceneSpec {
  const combined = `${product} ${scene}`.toLowerCase();
  for (const s of BUILTIN_SCENES) {
    if (s.keywords.test(combined)) return s;
  }
  return BUILTIN_SCENES[1]; // Default crisp Ceramic Mug studio scene
}

export function parseDesignImageDataUrl(raw?: string | null): DesignImageInput | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  const dataUriMatch = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (dataUriMatch) {
    return {
      mimeType: dataUriMatch[1].toLowerCase(),
      base64: dataUriMatch[2].replace(/\s+/g, ''),
    };
  }
  return undefined;
}

export function parseMockupCommandArgs(rawArg: string): { product: string; scene: string } {
  const cleaned = rawArg.trim();
  if (!cleaned) {
    return { product: 'minimalist ceramic coffee mug', scene: 'warm sunlit wooden cafe table' };
  }
  if (cleaned.includes('|')) {
    const [p, ...s] = cleaned.split('|');
    return {
      product: p.trim() || 'handmade ceramic mug',
      scene: s.join(' ').trim() || 'sunlit minimalist studio table, soft natural shadows',
    };
  }
  const onSplit = cleaned.split(/\s+(?:on|in|at|with)\s+/i);
  if (onSplit.length >= 2 && onSplit[0].trim().length >= 2) {
    return {
      product: onSplit[0].trim(),
      scene: onSplit.slice(1).join(' ').trim(),
    };
  }
  const words = cleaned.split(/\s+/);
  if (words.length <= 3) {
    return {
      product: cleaned,
      scene: 'bright aesthetic Etsy studio lifestyle background, natural window light',
    };
  }
  const splitAt = Math.min(3, Math.ceil(words.length / 2));
  return {
    product: words.slice(0, splitAt).join(' '),
    scene: words.slice(splitAt).join(' '),
  };
}

export function buildEtsyMockupPrompt(product: string, scene: string, hasDesignImage: boolean): string {
  const cleanProduct = product.trim() || 'handmade ceramic coffee mug';
  const cleanScene = scene.trim() || 'warm sunlit wooden table in a cozy minimalist home';
  const designClause = hasDesignImage
    ? 'Place the exact uploaded artwork/design naturally onto the product surface preserving realistic fabric/ceramic texture, lighting, and perspective without distorting the artwork.'
    : 'Clean, premium, bestseller-ready product presentation with crisp focus and tasteful minimalist aesthetic.';
  return [
    `Commercial Etsy bestseller product mockup photography of ${cleanProduct}`,
    `placed in ${cleanScene}.`,
    designClause,
    'Shot on 50mm lens, soft natural daylight, shallow depth of field, ultra-realistic studio textures, warm editorial color grading, no text overlays, no watermarks, no logos in corners.',
  ].join(' ');
}

export function getConfiguredMockupProviders() {
  const cfAcc = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const cfTok = process.env.CLOUDFLARE_API_TOKEN?.trim();
  const leoKey = process.env.LEONARDO_API_KEY?.trim();
  const gemKey = process.env.GEMINI_API_KEY?.trim();
  return {
    cloudflare: Boolean(cfAcc && cfTok),
    pollinations: true, // Always available FREE (optional POLLINATIONS_API_KEY speeds it up)
    leonardo: Boolean(leoKey),
    nanoBanana: Boolean(gemKey && gemKey !== 'MY_GEMINI_API_KEY'),
    studioCompositor: true, // Always available 100% FREE offline
  };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isLikelyValidPhotoBuffer(buf: Buffer, mimeType: string): boolean {
  if (!buf || buf.length < 10_000) return false;
  if (!/^image\/(jpeg|jpg|png|webp)/i.test(mimeType)) return false;
  // Reject HTML / XML / JSON error payloads disguised with wrong headers
  const head = buf.subarray(0, 64).toString('utf8').trim().toLowerCase();
  if (head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('{') || head.startsWith('<svg')) {
    return false;
  }
  return true;
}

// 1. Cloudflare Workers AI — FLUX.1 Schnell (~100-170 FREE images/day, zero watermark!)
async function tryCloudflareFlux(prompt: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !apiToken) {
    throw new Error('CLOUDFLARE_NOT_CONFIGURED');
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`;
  const resp = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt: prompt.slice(0, 1800), // schnell schema: max 2048 chars
        steps: 6,
      }),
    },
    25_000
  );

  if (!resp.ok) {
    let cfMsg = `Cloudflare HTTP ${resp.status}`;
    try {
      const errJson = (await resp.json()) as { errors?: Array<{ message?: string }> };
      if (errJson?.errors?.[0]?.message) {
        cfMsg = `Cloudflare HTTP ${resp.status}: ${errJson.errors[0].message}`;
      }
    } catch {
      // Keep status error
    }
    throw new Error(cfMsg);
  }

  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  if (ct.startsWith('image/')) {
    const buf = Buffer.from(await resp.arrayBuffer());
    const mime = ct.split(';')[0];
    if (!isLikelyValidPhotoBuffer(buf, mime)) throw new Error('Cloudflare returned invalid image payload');
    return { buffer: buf, mimeType: mime };
  }

  const json = (await resp.json()) as { success?: boolean; result?: { image?: string }; errors?: Array<{ message?: string }> };
  const b64 = json?.result?.image;
  if (!b64) {
    throw new Error(json?.errors?.[0]?.message || 'Cloudflare returned no image data');
  }
  const buf = Buffer.from(b64, 'base64');
  const mime = buf[0] === 0x89 && buf[1] === 0x50 ? 'image/png' : 'image/jpeg';
  if (!isLikelyValidPhotoBuffer(buf, mime)) throw new Error('Cloudflare image too small or invalid');
  return { buffer: buf, mimeType: mime };
}

// 2. Pollinations.ai — 100% FREE (optional POLLINATIONS_API_KEY for faster priority)
async function tryPollinations(prompt: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const apiKey = process.env.POLLINATIONS_API_KEY?.trim();
  const seed = Math.floor(100_000 + Math.random() * 899_999);
  const encoded = encodeURIComponent(prompt.slice(0, 750));

  // Classic docs (2026): bina key = image.pollinations.ai, sirf width/height/seed, max 768x768, chhota logo lagta hai.
  // Key wali nayi API (gen.pollinations.ai) model + nologo support karti hai.
  const urls = apiKey
    ? [
        `https://gen.pollinations.ai/image/${encoded}?model=black-forest-labs/flux.1-schnell&width=1024&height=1024&nologo=true&enhance=true&seed=${seed}`,
        `https://gen.pollinations.ai/image/${encoded}?model=flux&width=1024&height=1024&nologo=true&enhance=true&seed=${seed}`,
        `https://image.pollinations.ai/prompt/${encoded}?width=768&height=768&seed=${seed}`,
      ]
    : [
        `https://image.pollinations.ai/prompt/${encoded}?width=768&height=768&seed=${seed}`,
      ];

  let lastErr = 'Pollinations unavailable';
  for (const url of urls) {
    try {
      const headers: Record<string, string> = {
        Accept: 'image/jpeg,image/png,image/webp,*/*',
        'User-Agent': 'PappuOnlyEtsy/1.0',
      };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      const resp = await fetchWithTimeout(url, { method: 'GET', headers }, 26_000);
      if (!resp.ok) {
        lastErr = `Pollinations HTTP ${resp.status}`;
        continue;
      }
      const ct = (resp.headers.get('content-type') || '').toLowerCase().split(';')[0];
      const buf = Buffer.from(await resp.arrayBuffer());
      // Reject small placeholder/watermark banners (< 18 KB for 1024x1024 photo is suspicious)
      if (!isLikelyValidPhotoBuffer(buf, ct) || buf.length < 18_000) {
        lastErr = `Pollinations returned small/non-photo output (${buf.length} bytes, ${ct})`;
        continue;
      }
      return { buffer: buf, mimeType: ct };
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(lastErr);
}

// 3. Leonardo.ai Official REST API (optional LEONARDO_API_KEY)
async function tryLeonardo(prompt: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const apiKey = process.env.LEONARDO_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('LEONARDO_NOT_CONFIGURED');
  }

  const createResp = await fetchWithTimeout(
    'https://cloud.leonardo.ai/api/rest/v1/generations',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        prompt: prompt.slice(0, 950),
        modelId: 'b24e16ff-06e3-43eb-8d33-4416c2d75876', // Leonardo Lightning XL
        width: 1024,
        height: 1024,
        num_images: 1,
      }),
    },
    14_000
  );

  if (!createResp.ok) {
    throw new Error(`Leonardo create HTTP ${createResp.status}`);
  }

  const createJson = (await createResp.json()) as { sdGenerationJob?: { generationId?: string } };
  const genId = createJson?.sdGenerationJob?.generationId;
  if (!genId) throw new Error('Leonardo returned no generationId');

  // Poll up to 24 seconds (12 * 2s)
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const pollResp = await fetchWithTimeout(
      `https://cloud.leonardo.ai/api/rest/v1/generations/${genId}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
      },
      10_000
    );
    if (!pollResp.ok) continue;
    const pollJson = (await pollResp.json()) as {
      generations_by_pk?: {
        status?: string;
        generated_images?: Array<{ url?: string }>;
      };
    };
    const status = pollJson?.generations_by_pk?.status;
    if (status === 'FAILED') throw new Error('Leonardo generation FAILED');
    const imgUrl = pollJson?.generations_by_pk?.generated_images?.[0]?.url;
    if (status === 'COMPLETE' && imgUrl) {
      const imgResp = await fetchWithTimeout(imgUrl, { method: 'GET' }, 14_000);
      if (!imgResp.ok) throw new Error(`Leonardo image download HTTP ${imgResp.status}`);
      const mime = (imgResp.headers.get('content-type') || 'image/jpeg').split(';')[0];
      const buf = Buffer.from(await imgResp.arrayBuffer());
      if (!isLikelyValidPhotoBuffer(buf, mime)) throw new Error('Leonardo image invalid');
      return { buffer: buf, mimeType: mime };
    }
  }
  throw new Error('Leonardo generation timed out');
}

// 4. Optional Gemini Native Image Generation (auto-discovers live Gemini image models from Google API)
async function tryNanoBanana(
  prompt: string,
  designImage?: DesignImageInput
): Promise<{ buffer: Buffer; mimeType: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const parts: Array<{ text?: string; inlineData?: { data: string; mimeType: string } }> = [];
  if (designImage?.base64) {
    parts.push({
      inlineData: {
        data: designImage.base64,
        mimeType: designImage.mimeType || 'image/png',
      },
    });
  }
  parts.push({ text: prompt });

  const envImageModel = process.env.GEMINI_IMAGE_MODEL?.trim();
  const liveImageModels = await discoverLiveGeminiImageModels();
  const candidates = Array.from(
    new Set(
      [
        ...(envImageModel ? [envImageModel] : []),
        ...liveImageModels,
        'gemini-3.1-flash-lite-image',
      ].filter(Boolean)
    )
  );

  let lastErr = 'Gemini Image returned no image part';
  for (const modelId of candidates) {
    try {
      const response = await ai.models.generateContent({
        model: modelId,
        contents: { parts },
        config: {
          imageConfig: {
            aspectRatio: '1:1',
          },
        },
      });

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType || 'image/png';
          const buf = Buffer.from(part.inlineData.data, 'base64');
          if (isLikelyValidPhotoBuffer(buf, mime)) {
            return { buffer: buf, mimeType: mime };
          }
        }
      }
      lastErr = `${modelId} returned no image part`;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
      if (!/404|429|503|NOT_FOUND|not found|RESOURCE_EXHAUSTED|UNAVAILABLE|quota|not supported/i.test(lastErr)) {
        break;
      }
    }
  }
  throw new Error(lastErr);
}

// 5. Built-in Offline Studio Mockup Compositor (100% FREE, zero external API needed!)
function resolveStudioScenePath(fileName: string, rootDir: string): string | null {
  const candidates = [
    process.env.PAPPU_DIST_DIR ? path.join(path.resolve(process.env.PAPPU_DIST_DIR), 'mockups', fileName) : '',
    path.join(rootDir, 'public', 'mockups', fileName),
    path.join(rootDir, 'dist', 'mockups', fileName),
    path.join(rootDir, '..', 'public', 'mockups', fileName),
    path.join(rootDir, '..', 'dist', 'mockups', fileName),
    path.join(process.cwd(), 'public', 'mockups', fileName),
    path.join(process.cwd(), 'dist', 'mockups', fileName),
    path.join(rootDir, 'src', 'assets', 'images', fileName),
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

async function tryStudioCompositor(
  product: string,
  scene: string,
  rootDir: string,
  designImage?: DesignImageInput
): Promise<{ buffer: Buffer; mimeType: string; sceneSpec: BuiltinSceneSpec; compositedServerSide: boolean }> {
  const sceneSpec = matchBuiltinScene(product, scene);
  const basePath = resolveStudioScenePath(sceneSpec.fileName, rootDir);
  if (!basePath) {
    throw new Error('Builtin studio scene asset not found');
  }

  // If user uploaded/sent a design image, try fast ImageMagick compositing if installed (Linux/macOS/Windows IM)
  if (designImage?.base64) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pappu-mck-'));
    try {
      const ext = designImage.mimeType.includes('png') ? 'png' : 'jpg';
      const artPath = path.join(tmpDir, `art.${ext}`);
      const outPath = path.join(tmpDir, 'out.jpg');
      fs.writeFileSync(artPath, Buffer.from(designImage.base64, 'base64'));

      // Inspect base image dimensions
      const { stdout: dimsOut } = await execFileAsync('identify', ['-format', '%w %h', basePath], { timeout: 4000 });
      const [bw, bh] = dimsOut.trim().split(/\s+/).map(Number);
      if (bw > 0 && bh > 0) {
        const boxW = Math.max(80, Math.round(sceneSpec.printArea.w * bw));
        const boxH = Math.max(80, Math.round(sceneSpec.printArea.h * bh));
        const offX = Math.round(sceneSpec.printArea.x * bw);
        const offY = Math.round(sceneSpec.printArea.y * bh);

        await execFileAsync(
          'convert',
          [
            basePath,
            '(',
            artPath,
            '-resize',
            `${boxW}x${boxH}`,
            ')',
            '-gravity',
            'NorthWest',
            '-geometry',
            `+${offX}+${offY}`,
            '-compose',
            sceneSpec.blend,
            '-composite',
            '-quality',
            '90',
            outPath,
          ],
          { timeout: 8000 }
        );
        if (fs.existsSync(outPath)) {
          const outBuf = fs.readFileSync(outPath);
          if (outBuf.length > 10_000) {
            return { buffer: outBuf, mimeType: 'image/jpeg', sceneSpec, compositedServerSide: true };
          }
        }
      }
    } catch {
      // ImageMagick not installed (e.g. clean Windows PC) — cleanly return studio blank + client canvas signal
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  const baseBuf = fs.readFileSync(basePath);
  return { buffer: baseBuf, mimeType: 'image/jpeg', sceneSpec, compositedServerSide: false };
}

export async function generateMockup(params: {
  product: string;
  scene: string;
  designImage?: DesignImageInput;
  mode?: MockupGenerationMode;
  aiQuotaExceeded: boolean;
  rootDir: string;
  todayUsed: number;
  dailyCap: number;
}): Promise<MockupGenerateResult> {
  const { product, scene, designImage, mode = 'auto', aiQuotaExceeded, rootDir, todayUsed, dailyCap } = params;
  const promptUsed = buildEtsyMockupPrompt(product, scene, Boolean(designImage));
  const attempts: string[] = [];

  const finishSuccess = (
    providerId: MockupProviderId,
    provider: string,
    buffer: Buffer,
    mimeType: string,
    consumedAiQuota: boolean,
    extra?: Partial<MockupGenerateResult>
  ): MockupGenerateResult => {
    const newUsed = consumedAiQuota ? todayUsed + 1 : todayUsed;
    const quotaText = consumedAiQuota
      ? `AI Quota: ${newUsed}/${dailyCap} aaj`
      : `Built-in Studio (Unlimited FREE · AI Quota: ${todayUsed}/${dailyCap})`;
    return {
      ok: true,
      provider,
      providerId,
      consumedAiQuota,
      messageRomanUrdu: `Mockup tayyar hai! Provider: ${provider} · ${quotaText}.`,
      imageBuffer: buffer,
      mimeType,
      imageDataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`,
      promptUsed,
      attempts,
      ...extra,
    };
  };

  if (!aiQuotaExceeded) {
    // When user sends an actual design photo + mode allows API, try Nano Banana first if configured so their exact logo is blended photorealistically!
    if (designImage && mode !== 'free') {
      try {
        const res = await tryNanoBanana(promptUsed, designImage);
        return finishSuccess('nano_banana', 'Nano Banana AI (Design Blend)', res.buffer, res.mimeType, true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg !== 'GEMINI_NOT_CONFIGURED') attempts.push(`Nano Banana skipped: ${msg.slice(0, 90)}`);
      }
    }

    // Provider Chain Order based on selected mode (Auto / Free / API — NEVER uses Pollinations in 'api' mode!)
    const providerOrder: Array<'cloudflare' | 'pollinations' | 'leonardo' | 'nano_banana'> =
      mode === 'free'
        ? ['cloudflare', 'pollinations']
        : mode === 'api'
          ? ['cloudflare', 'leonardo', 'nano_banana']
          : ['cloudflare', 'leonardo', 'nano_banana', 'pollinations'];

    for (const p of providerOrder) {
      if (p === 'nano_banana' && designImage && mode !== 'free') continue; // Already tried above
      try {
        if (p === 'cloudflare') {
          const res = await tryCloudflareFlux(promptUsed);
          return finishSuccess('cloudflare', 'Cloudflare FLUX.1 Schnell (FREE · Zero Watermark)', res.buffer, res.mimeType, true);
        }
        if (p === 'pollinations') {
          const res = await tryPollinations(promptUsed);
          const label = process.env.POLLINATIONS_API_KEY?.trim()
            ? 'Pollinations AI Flux (API Key)'
            : 'Pollinations AI (FREE Backup · 768px)';
          return finishSuccess('pollinations', label, res.buffer, res.mimeType, true);
        }
        if (p === 'leonardo') {
          const res = await tryLeonardo(promptUsed);
          return finishSuccess('leonardo', 'Leonardo.ai Studio API', res.buffer, res.mimeType, true);
        }
        if (p === 'nano_banana') {
          const res = await tryNanoBanana(promptUsed, designImage);
          return finishSuccess('nano_banana', 'Nano Banana AI (Gemini Image)', res.buffer, res.mimeType, true);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg === 'CLOUDFLARE_NOT_CONFIGURED') {
          attempts.push('Cloudflare FLUX: Account ID / API Token abhi save nahi (Settings -> API Keys mein daalein)');
        } else if (!msg.endsWith('_NOT_CONFIGURED')) {
          attempts.push(`${p}: ${msg.slice(0, 120)}`);
        }
      }
    }
  } else {
    attempts.push(`Daily AI mockup limit reached (${todayUsed}/${dailyCap}) — switching to FREE Studio Compositor.`);
  }

  // Fallback Tier: Built-in Studio Mockup Compositor (100% FREE, Unlimited, Offline-Safe!)
  try {
    const studio = await tryStudioCompositor(product, scene, rootDir, designImage);
    const cfConfigured = Boolean(process.env.CLOUDFLARE_ACCOUNT_ID?.trim() && process.env.CLOUDFLARE_API_TOKEN?.trim());
    const reasonPrefix = aiQuotaExceeded
      ? `Aaj ka AI quota (${dailyCap}/${dailyCap}) poora ho gaya hai, is liye `
      : mode === 'api' && !cfConfigured
        ? 'Cloudflare Account ID / API Token abhi Settings -> API Keys mein save nahi hai (Pollinations skip kiya gaya), is liye '
        : 'AI cloud providers abhi available nahi thay, is liye ';
    return {
      ok: true,
      provider: `Built-in Studio Compositor (${studio.sceneSpec.name})`,
      providerId: 'studio_compositor',
      consumedAiQuota: false,
      messageRomanUrdu: `${reasonPrefix}Built-in FREE Studio Compositor (${studio.sceneSpec.name}) use kiya gaya hai!`,
      imageBuffer: studio.buffer,
      mimeType: studio.mimeType,
      imageDataUrl: `data:${studio.mimeType};base64,${studio.buffer.toString('base64')}`,
      sceneId: studio.sceneSpec.id,
      useClientCompositor: !studio.compositedServerSide,
      promptUsed,
      attempts,
    };
  } catch (err) {
    attempts.push(`studio_compositor: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Final Safety Net: Ready-to-Paste Pro Prompt + Roman Urdu Guidance
  return {
    ok: true,
    provider: 'Pro Prompt Fallback (Canva / Leonardo / Midjourney)',
    providerId: 'prompt_fallback',
    consumedAiQuota: false,
    messageRomanUrdu:
      'Abhi saare automatic mockup providers busy ya offline hain. Neeche diya gaya ready-to-paste Etsy Pro Prompt copy karke Canva Magic Media, Leonardo.ai ya Ideogram mein paste karein — 10 second mein HD mockup ban jayega!',
    promptUsed,
    fallbackPrompt: promptUsed,
    attempts,
  };
}

export function buildBlankTemplateScenePrompt(scenePrompt: string, productType: string, category: string): string {
  const cleanScene = scenePrompt.trim() || 'minimalist modern studio mockup background';
  const cleanProduct = productType.trim() || (category === 'Digital Art' ? 'empty wall frame' : 'blank product');
  return [
    `Commercial Etsy mockup template photography: ${cleanScene}.`,
    `Product focus: ${cleanProduct}.`,
    'CRITICAL: Leave the main print/display surface completely BLANK, EMPTY, PLAIN SOLID WHITE or NEUTRAL with ZERO artwork, ZERO text, ZERO graphics, ZERO logos, ZERO watermarks inside the frame, screen, or product area so a designer can overlay artwork cleanly.',
    'Front-facing balanced composition, soft natural studio daylight, crisp realistic shadows and textures, editorial interior photography, 50mm lens.',
  ].join(' ');
}

export async function generateBlankTemplateScene(params: {
  scenePrompt: string;
  productType: string;
  category: string;
  aiQuotaExceeded: boolean;
  todayUsed: number;
  dailyCap: number;
}): Promise<{
  ok: boolean;
  provider?: string;
  providerId?: MockupProviderId;
  consumedAiQuota: boolean;
  imageBuffer?: Buffer;
  mimeType?: string;
  promptUsed: string;
  messageRomanUrdu: string;
  attempts: string[];
}> {
  const { scenePrompt, productType, category, aiQuotaExceeded, todayUsed, dailyCap } = params;
  const promptUsed = buildBlankTemplateScenePrompt(scenePrompt, productType, category);
  const attempts: string[] = [];

  if (aiQuotaExceeded) {
    return {
      ok: false,
      consumedAiQuota: false,
      promptUsed,
      messageRomanUrdu: `Aaj ka AI Mockup Quota (${todayUsed}/${dailyCap}) poora ho gaya hai. Upar "Daily Limit" box se limit badha lein ya Offline HTML5+JSON Studio unlimited FREE use karein!`,
      attempts: [`Daily quota reached (${todayUsed}/${dailyCap})`],
    };
  }

  // Strictly NO Pollinations for Blank Template Scenes — Cloudflare FLUX first, then optional Leonardo / Nano Banana
  const providers: Array<'cloudflare' | 'leonardo' | 'nano_banana'> = ['cloudflare', 'leonardo', 'nano_banana'];
  for (const p of providers) {
    try {
      if (p === 'cloudflare') {
        const res = await tryCloudflareFlux(promptUsed);
        return {
          ok: true,
          provider: 'Cloudflare FLUX.1 Schnell (FREE · Zero Watermark)',
          providerId: 'cloudflare',
          consumedAiQuota: true,
          imageBuffer: res.buffer,
          mimeType: res.mimeType,
          promptUsed,
          messageRomanUrdu: `Blank Scene tayyar aur local cache mein save ho gaya! Provider: Cloudflare FLUX.1 Schnell · AI Quota: ${todayUsed + 1}/${dailyCap} aaj.`,
          attempts,
        };
      }
      if (p === 'leonardo') {
        const res = await tryLeonardo(promptUsed);
        return {
          ok: true,
          provider: 'Leonardo.ai Studio API',
          providerId: 'leonardo',
          consumedAiQuota: true,
          imageBuffer: res.buffer,
          mimeType: res.mimeType,
          promptUsed,
          messageRomanUrdu: `Blank Scene tayyar aur local cache mein save ho gaya! Provider: Leonardo.ai Studio API · AI Quota: ${todayUsed + 1}/${dailyCap} aaj.`,
          attempts,
        };
      }
      if (p === 'nano_banana') {
        const res = await tryNanoBanana(promptUsed);
        return {
          ok: true,
          provider: 'Nano Banana AI',
          providerId: 'nano_banana',
          consumedAiQuota: true,
          imageBuffer: res.buffer,
          mimeType: res.mimeType,
          promptUsed,
          messageRomanUrdu: `Blank Scene tayyar aur local cache mein save ho gaya! Provider: Nano Banana AI · AI Quota: ${todayUsed + 1}/${dailyCap} aaj.`,
          attempts,
        };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'CLOUDFLARE_NOT_CONFIGURED') {
        attempts.push('Cloudflare FLUX: Account ID / API Token abhi API Keys mein save nahi hai');
      } else if (!msg.endsWith('_NOT_CONFIGURED')) {
        attempts.push(`${p}: ${msg.slice(0, 120)}`);
      }
    }
  }

  return {
    ok: false,
    consumedAiQuota: false,
    promptUsed,
    messageRomanUrdu:
      'Cloudflare FLUX key abhi save nahi ya temporarily busy hai. Top bar -> API Keys mein apni FREE Cloudflare Account ID + API Token save karein — tab tak Offline HTML5+JSON Studio 100% FREE chal raha hai!',
    attempts,
  };
}

