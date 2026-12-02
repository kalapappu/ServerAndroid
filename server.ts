import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

if (process.env.PAPPU_ENV_PATH && fs.existsSync(process.env.PAPPU_ENV_PATH)) {
  dotenv.config({ path: process.env.PAPPU_ENV_PATH, override: true });
} else {
  dotenv.config();
}
import type {
  AiProvider,
  CommandLogEntry,
  DraftMediaBundle,
  EtsyMarketListing,
  EtsyQueueItem,
  EtsyRestrictionAlert,
  GeneratedListing,
  LaunchPack,
  MediaAssetRecord,
  MockupTemplatesStoreState,
  NicheResearchResult,
  PriceSweetSpot,
  PublicEtsyShop,
  ShopAnalysisResult,
  ShopSafetyProfile,
  TagFrequency,
  TrendingSnapshot,
  WatchlistAlert,
  WatchlistItem,
} from './src/types.ts';
import {
  clearLiveModelCache,
  getAllProvidersLiveModels,
  getLiveModelsForProvider,
  getSavedModelForProvider,
  isProviderConfigured,
  isValidAiTextProvider,
  PROVIDER_META,
  runAiWithAutoFallback,
  setSavedModelResolver,
} from './server/aiProviders.ts';
import { generateUserManualPdfBuffer } from './server/manualPdf.ts';
import { generateClientCatalogPdfBuffer } from './server/catalogPdf.ts';
import {
  generateBlankTemplateScene,
  generateMockup,
  getConfiguredMockupProviders,
  parseDesignImageDataUrl,
  parseMockupCommandArgs,
  type DesignImageInput,
  type MockupGenerationMode,
} from './server/mockupEngine.ts';

// If launched as a child of Electron Desktop, immediately self-exit if Electron closes or crashes
// (guarantees zero lingering background processes / zero Windows Task Manager "End Task" issues!)
if (process.env.PAPPU_ELECTRON_PARENT === '1') {
  try {
    process.stdin.resume();
    process.stdin.on('end', () => process.exit(0));
    process.stdin.on('close', () => process.exit(0));
  } catch {
    // Ignore
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_KEYVAULT_URL =
  'https://script.google.com/macros/s/AKfycbzMgkZGfRpF-45hOSPr0O31TLf8frCg-06-J_qobSEm4cwooCar3WpIUlOwQD1vTA8DXA/exec';

const KEYVAULT_VERIFY_URL = (process.env.KEYVAULT_VERIFY_URL || DEFAULT_KEYVAULT_URL).trim();

function resolveAppDataDir(): string {
  if (process.env.PAPPU_DATA_DIR) {
    return path.resolve(process.env.PAPPU_DATA_DIR);
  }
  const appData = process.env.APPDATA;
  if (process.platform === 'win32' && appData) {
    return path.join(appData, 'Pappu Only Etsy', 'data');
  }
  return path.resolve(__dirname, 'data');
}

const DATA_DIR = resolveAppDataDir();
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const LEGACY_STORE_PATH = path.resolve(__dirname, 'data', 'store.json');

// One-time safe migration: if an existing install had data/store.json inside install folder and new AppData is empty, copy once
(() => {
  try {
    if (
      path.resolve(LEGACY_STORE_PATH) !== path.resolve(STORE_PATH) &&
      fs.existsSync(LEGACY_STORE_PATH) &&
      !fs.existsSync(STORE_PATH)
    ) {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.copyFileSync(LEGACY_STORE_PATH, STORE_PATH);
    }
  } catch {
    // Non-fatal migration guard
  }
})();

function getLicenseMirrorPath(): string {
  const appData = process.env.APPDATA;
  if (process.platform === 'win32' && appData) {
    return path.join(appData, 'Pappu Only Etsy', 'license.json');
  }
  return path.join(path.dirname(DATA_DIR), 'pappu-license-mirror.json');
}

let cachedMachineDeviceId: string | null = null;
function getMachineDeviceId(): string {
  if (cachedMachineDeviceId) return cachedMachineDeviceId;
  try {
    const ifaces = os.networkInterfaces();
    let firstMac = '';
    for (const entries of Object.values(ifaces)) {
      if (!entries) continue;
      for (const entry of entries) {
        if (!entry.internal && entry.mac && entry.mac !== '00:00:00:00:00:00') {
          firstMac = entry.mac;
          break;
        }
      }
      if (firstMac) break;
    }
    const raw = `${os.hostname()}|${firstMac}|${os.platform()}|${os.arch()}`;
    const hex = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16).toUpperCase();
    cachedMachineDeviceId = `PC-${hex}`;
  } catch {
    const fallbackHex = crypto
      .createHash('sha256')
      .update(`${os.hostname()}|${process.platform}|${process.arch}`)
      .digest('hex')
      .slice(0, 16)
      .toUpperCase();
    cachedMachineDeviceId = `PC-${fallbackHex}`;
  }
  return cachedMachineDeviceId;
}

function saveLicenseMirror(rec: ActiveLicenseRecord): void {
  try {
    const mirrorPath = getLicenseMirrorPath();
    const dir = path.dirname(mirrorPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(mirrorPath, JSON.stringify(rec, null, 2), 'utf8');
  } catch {
    // Best-effort mirror
  }
}

function deleteLicenseMirror(): void {
  try {
    const mirrorPath = getLicenseMirrorPath();
    if (fs.existsSync(mirrorPath)) {
      fs.unlinkSync(mirrorPath);
    }
  } catch {
    // Ignore
  }
}

function isLicenseExpired(expiresAt?: string | null): boolean {
  if (!expiresAt) return false;
  const trimmed = String(expiresAt).trim();
  if (!trimmed) return false;
  // Treat date-only YYYY-MM-DD as valid through the end of that day (23:59:59.999)
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnlyMatch) {
    const endOfDay = new Date(
      Number(dateOnlyMatch[1]),
      Number(dateOnlyMatch[2]) - 1,
      Number(dateOnlyMatch[3]),
      23,
      59,
      59,
      999
    ).getTime();
    return endOfDay < Date.now();
  }
  const ts = Date.parse(trimmed);
  return Number.isFinite(ts) && ts < Date.now();
}

function restoreLicenseFromMirrorIfNeeded(store: AppStore): ActiveLicenseRecord | undefined {
  if (store.activeLicense?.key) {
    return store.activeLicense;
  }
  try {
    const mirrorPath = getLicenseMirrorPath();
    if (!fs.existsSync(mirrorPath)) return undefined;
    const raw = fs.readFileSync(mirrorPath, 'utf8');
    const rec = JSON.parse(raw) as ActiveLicenseRecord;
    if (!rec?.key) return undefined;
    if (isLicenseExpired(rec.expiresAt)) {
      deleteLicenseMirror();
      return undefined;
    }
    store.activeLicense = rec;
    saveStore(store);
    return rec;
  } catch {
    return undefined;
  }
}

function sweepStuckPublishingQueueItems(): void {
  try {
    const st = ensureStore();
    let changed = false;
    for (const item of st.etsyQueue) {
      if (item.status === 'publishing') {
        item.status = 'failed';
        item.error =
          'Server restart ke doran publish adhoora reh gaya. Etsy par check karein — agar listing nahi bani to pack se dobara queue karein.';
        changed = true;
      }
    }
    if (changed) {
      saveStore(st);
    }
  } catch {
    // Non-fatal startup sweep
  }
}

const MEDIA_DIR = path.join(DATA_DIR, 'media');
const TEMPLATE_SCENES_DIR = path.join(DATA_DIR, 'template-scenes');

interface WhatsAppQrSettings {
  mode: 'self_and_allowed' | 'all_incoming';
  allowedNumbers: string;
  provider: AiProvider;
}

interface LockedEtsyShopRecord {
  shopId: string;
  shopName: string;
  accessToken?: string;
  refreshToken?: string;
  tokenExpiresAt?: string;
  connectedAt: string;
  lockHash: string;
  safetyProfile: ShopSafetyProfile;
  dailyCap: number;
  minDelaySec: number;
  maxDelaySec: number;
  publishMode: 'draft' | 'active';
  disclaimerAccepted: boolean;
  disclaimerAcceptedAt?: string;
  todayDate: string;
  todayCount: number;
  pausedReason?: string | null;
}

interface ActiveLicenseRecord {
  key: string;
  deviceId?: string;
  status?: string;
  plan: string;
  customer: string;
  maxSeats: number;
  maxShops: number;
  expiresAt?: string | null;
  verifiedAt: string;
}

const PERMANENT_SHOP_LOCK_ERROR =
  'Ye license sirf pehli wali shop ke liye hai. Shop tabdeel nahi ho sakti — nayi shop ke liye nayi license key lein (WhatsApp +92 316 1146799).';

interface PermanentShopBindingRecord {
  licenseKey: string;
  shopId: string;
  shopName: string;
  boundAt: string;
  lockHash: string;
}

interface ProviderModelPref {
  mode: string;
  manualModel: string;
}

interface AppStore {
  packs: LaunchPack[];
  bridgeItems: EtsyMarketListing[];
  commandLogs: CommandLogEntry[];
  waQrSettings?: WhatsAppQrSettings;
  activeLicense?: ActiveLicenseRecord;
  keysSetupCompleted?: boolean;
  stagedMedia?: DraftMediaBundle;
  etsyShops: LockedEtsyShopRecord[];
  activeEtsyShopId?: string | null;
  shopBinding?: PermanentShopBindingRecord | null;
  shopBindingsByKey?: Record<string, PermanentShopBindingRecord>;
  providerModelPrefs?: Partial<Record<AiProvider, ProviderModelPref>>;
  etsyQueue: EtsyQueueItem[];
  etsyAlerts: EtsyRestrictionAlert[];
  trendingSnapshots?: TrendingSnapshot[];
  watchlist?: WatchlistItem[];
  watchlistAlerts?: WatchlistAlert[];
  lastTelegramChatId?: string | null;
  mockupQuota?: { date: string; count: number };
  aiMockupDailyCap?: number;
  mockupTemplatesState?: MockupTemplatesStoreState;
  etsyOAuth?: {
    accessToken?: string;
    refreshToken?: string;
    tokenExpiresAt?: string;
    shopId?: string;
    shopName?: string;
    connectedAt?: string;
    pendingState?: string;
    pendingVerifier?: string;
    pendingStates?: Record<string, { verifier: string; createdAt: number }>;
  };
}

const MANAGED_ENV_KEYS = [
  'GEMINI_API_KEY',
  'GROQ_API_KEY',
  'OPENROUTER_API_KEY',
  'GITHUB_MODELS_TOKEN',
  'MISTRAL_API_KEY',
  'NVIDIA_API_KEY',
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_ALLOWED_CHAT_ID',
  'ETSY_API_KEYSTRING',
  'ETSY_SHARED_SECRET',
  'POLLINATIONS_API_KEY',
  'LEONARDO_API_KEY',
] as const;

type ManagedEnvKey = (typeof MANAGED_ENV_KEYS)[number];

function maskSecretValue(val: string | undefined): string {
  const clean = String(val || '').trim();
  if (!clean || clean === 'MY_GEMINI_API_KEY') return '';
  if (clean.length <= 8) return `${clean.slice(0, 2)}••••`;
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

function getManagedEnvFilePath(): string {
  if (process.env.PAPPU_ENV_PATH) {
    return path.resolve(process.env.PAPPU_ENV_PATH);
  }
  return path.resolve(DATA_DIR, 'user-keys.env');
}

// Also load saved user-keys.env on boot if present (non-Electron dev/local fallback)
(() => {
  try {
    const fallbackEnv = path.resolve(DATA_DIR, 'user-keys.env');
    if (!process.env.PAPPU_ENV_PATH && fs.existsSync(fallbackEnv)) {
      dotenv.config({ path: fallbackEnv, override: false });
    }
  } catch {
    // Ignore
  }
})();

function persistManagedKeysToEnvFile(updates: Partial<Record<ManagedEnvKey, string>>): string {
  const envPath = getManagedEnvFilePath();
  const dir = path.dirname(envPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  let lines: string[] = [];
  if (fs.existsSync(envPath)) {
    lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  } else {
    lines = [
      '# Pappu Only Etsy — Saved API Keys',
      '# Managed automatically by Pappu Only Etsy API Keys Setup Wizard',
      '',
    ];
  }

  for (const [k, rawVal] of Object.entries(updates)) {
    const cleanVal = String(rawVal ?? '').replace(/[\r\n]/g, '').trim();
    const prefix = `${k}=`;
    const idx = lines.findIndex((l) => l.trim().startsWith(prefix));
    if (idx >= 0) {
      lines[idx] = `${k}=${cleanVal}`;
    } else {
      lines.push(`${k}=${cleanVal}`);
    }
  }

  fs.writeFileSync(envPath, lines.join('\n').trimEnd() + '\n', 'utf8');
  return envPath;
}

function ensureMediaDir(): void {
  if (!fs.existsSync(MEDIA_DIR)) {
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
  }
}

function ensureTemplateScenesDir(): void {
  if (!fs.existsSync(TEMPLATE_SCENES_DIR)) {
    fs.mkdirSync(TEMPLATE_SCENES_DIR, { recursive: true });
  }
}

function getEmptyMediaBundle(): DraftMediaBundle {
  return { thumbnail: null, mockups: [], video: null };
}

function normalizeMediaBundle(raw?: DraftMediaBundle): DraftMediaBundle {
  return {
    thumbnail: raw?.thumbnail || null,
    mockups: Array.isArray(raw?.mockups) ? raw.mockups.slice(0, 4) : [],
    video: raw?.video || null,
  };
}

function countBundleMedia(bundle?: DraftMediaBundle | null): { hasAny: boolean; summary: string } {
  if (!bundle) return { hasAny: false, summary: 'No media attached' };
  const parts: string[] = [];
  if (bundle.thumbnail) parts.push('1 Thumbnail (Rank #1)');
  if (bundle.mockups?.length) parts.push(`${bundle.mockups.length} Mockup${bundle.mockups.length > 1 ? 's' : ''}`);
  if (bundle.video) {
    const dur = bundle.video.durationSec ? ` (${Math.round(bundle.video.durationSec)}s)` : '';
    parts.push(`1 Video${dur}`);
  }
  return {
    hasAny: parts.length > 0,
    summary: parts.length > 0 ? parts.join(' + ') : 'No media attached',
  };
}

function saveMediaBufferToVault(params: {
  buffer: Buffer;
  slot: 'thumbnail' | 'mockup' | 'video';
  originalName: string;
  mimeType: string;
  durationSec?: number;
}): MediaAssetRecord {
  ensureMediaDir();
  const extMap: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'video/mp4': '.mp4',
    'video/quicktime': '.mov',
    'video/webm': '.webm',
  };
  const cleanMime = String(params.mimeType || '').split(';')[0].trim().toLowerCase();
  const origExt = path.extname(params.originalName || '').toLowerCase().replace(/[^a-z0-9.]/g, '');
  const ext = extMap[cleanMime] || (origExt && origExt.length <= 5 ? origExt : params.slot === 'video' ? '.mp4' : '.jpg');
  const id = `med-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const filename = `${params.slot}-${id}${ext}`;
  const fullPath = path.join(MEDIA_DIR, filename);
  fs.writeFileSync(fullPath, params.buffer);

  return {
    id,
    slot: params.slot,
    filename,
    originalName: params.originalName || filename,
    mimeType: cleanMime || (params.slot === 'video' ? 'video/mp4' : 'image/jpeg'),
    sizeBytes: params.buffer.length,
    durationSec: params.durationSec,
    url: `/api/media/file/${encodeURIComponent(filename)}`,
    uploadedAt: new Date().toISOString(),
  };
}

function stageMediaAssetInStore(record: MediaAssetRecord): DraftMediaBundle {
  const store = ensureStore();
  const bundle = normalizeMediaBundle(store.stagedMedia);
  if (record.slot === 'thumbnail') {
    bundle.thumbnail = record;
  } else if (record.slot === 'video') {
    bundle.video = record;
  } else {
    bundle.mockups = [...bundle.mockups, record].slice(0, 4);
  }
  store.stagedMedia = bundle;
  saveStore(store);
  return bundle;
}

function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function resolveLicenseShopEntitlement(
  rawCustomer: string,
  rawPlan: string,
  rawMaxSeats: number
): { maxShops: number; cleanCustomer: string } {
  const customerStr = String(rawCustomer || '').trim();
  const planStr = String(rawPlan || '').trim();
  const seats = Number(rawMaxSeats) > 0 ? Math.floor(Number(rawMaxSeats)) : 1;

  // Priority 1: Explicit [3SHOPS] / [5SHOPS] / [10SHOPS] tag in Customer Name (1 PC lock + multi-shop!)
  const customerTagMatch = customerStr.match(/\[(\d{1,2})\s*SHOPS?\]/i);
  const cleanCustomer = customerStr.replace(/\s*\[\d{1,2}\s*SHOPS?\]\s*/gi, ' ').trim();
  if (customerTagMatch) {
    const n = Math.min(25, Math.max(1, Number(customerTagMatch[1]) || 1));
    return { maxShops: n, cleanCustomer };
  }

  // Priority 2: Explicit Agency-3 / Corporate-5 / 5SHOPS inside Plan name
  const planMatch = planStr.match(/(?:agency|corporate|multi|shops?)[\s_-]*(\d{1,2})|(\d{1,2})\s*shops?/i);
  if (planMatch) {
    const n = Math.min(25, Math.max(1, Number(planMatch[1] || planMatch[2]) || 1));
    return { maxShops: n, cleanCustomer };
  }

  // Priority 3: Fallback to Max Devices / Seats (default 1 = Single Locked Shop)
  return { maxShops: Math.min(25, Math.max(1, seats)), cleanCustomer };
}

function computeShopLockHash(licenseKey: string, shopId: string, shopName: string): string {
  const secretSalt = 'PAPPU-ONLY-ETSY-SHOP-LOCK-V1-SSSOFT';
  return crypto
    .createHmac('sha256', secretSalt)
    .update(`${licenseKey.toUpperCase()}::${shopId}::${shopName.toLowerCase()}`)
    .digest('hex');
}

const TRADEMARK_RISK_TERMS = [
  'disney', 'mickey mouse', 'minnie mouse', 'marvel', 'avengers', 'spiderman', 'spider-man',
  'batman', 'superman', 'harry potter', 'hogwarts', 'star wars', 'pokemon', 'pikachu',
  'sanrio', 'hello kitty', 'barbie', 'lego', 'nike', 'adidas', 'jordan', 'gucci',
  'louis vuitton', 'chanel', 'prada', 'dior', 'versace', 'balenciaga', 'rolex',
  'supreme', 'taylor swift', 'nfl', 'nba', 'fifa', 'coca cola', 'starbucks', 'apple',
  'iphone', 'playstation', 'nintendo', 'mario', 'zelda', 'bluey', 'cocomelon', 'peppa pig',
];

function scanTrademarkRisk(text: string): string[] {
  const lower = text.toLowerCase();
  const hits: string[] = [];
  for (const term of TRADEMARK_RISK_TERMS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`\\b${escaped}\\b`, 'i');
    if (rx.test(lower)) {
      hits.push(term.toUpperCase());
    }
  }
  return Array.from(new Set(hits));
}

function ensureShopDailyCounter(shop: LockedEtsyShopRecord): void {
  const today = getTodayDateKey();
  if (shop.todayDate !== today) {
    shop.todayDate = today;
    shop.todayCount = 0;
  }
}

function sanitizeShopForClient(shop: LockedEtsyShopRecord): PublicEtsyShop {
  ensureShopDailyCounter(shop);
  return {
    shopId: shop.shopId,
    shopName: shop.shopName,
    connectedAt: shop.connectedAt,
    locked: true,
    safetyProfile: shop.safetyProfile,
    dailyCap: shop.dailyCap,
    minDelaySec: shop.minDelaySec,
    maxDelaySec: shop.maxDelaySec,
    publishMode: shop.publishMode,
    disclaimerAccepted: Boolean(shop.disclaimerAccepted),
    disclaimerAcceptedAt: shop.disclaimerAcceptedAt,
    todayDate: shop.todayDate,
    todayCount: shop.todayCount,
    pausedReason: shop.pausedReason || null,
  };
}

function getActiveLockedShop(store: AppStore): LockedEtsyShopRecord | null {
  if (!store.etsyShops.length) return null;
  const found = store.etsyShops.find((s) => s.shopId === store.activeEtsyShopId);
  return found || store.etsyShops[0];
}

function ensureStore(): AppStore {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      const initial: AppStore = {
        packs: [],
        bridgeItems: [],
        commandLogs: [],
        etsyShops: [],
        activeEtsyShopId: null,
        etsyQueue: [],
        etsyAlerts: [],
      };
      fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AppStore>;
    const shops: LockedEtsyShopRecord[] = Array.isArray(parsed.etsyShops) ? parsed.etsyShops : [];

    // Seamless one-time migration if legacy single etsyOAuth existed before multi-shop lock
    if (shops.length === 0 && parsed.etsyOAuth?.shopId && parsed.etsyOAuth?.accessToken) {
      const licKey = parsed.activeLicense?.key || 'LOCAL-LICENSE';
      shops.push({
        shopId: parsed.etsyOAuth.shopId,
        shopName: parsed.etsyOAuth.shopName || `Shop-${parsed.etsyOAuth.shopId}`,
        accessToken: parsed.etsyOAuth.accessToken,
        refreshToken: parsed.etsyOAuth.refreshToken,
        connectedAt: parsed.etsyOAuth.connectedAt || new Date().toISOString(),
        lockHash: computeShopLockHash(licKey, parsed.etsyOAuth.shopId, parsed.etsyOAuth.shopName || ''),
        safetyProfile: 'new_shop',
        dailyCap: 12,
        minDelaySec: 180,
        maxDelaySec: 360,
        publishMode: 'draft',
        disclaimerAccepted: false,
        todayDate: getTodayDateKey(),
        todayCount: 0,
        pausedReason: null,
      });
    }

    // Permanent 1-License = 1-Shop auto-bind ONLY for already-verified real OAuth connected shops
    let shopBinding: PermanentShopBindingRecord | null = parsed.shopBinding || null;
    if (!shopBinding && shops.length > 0) {
      const verifiedShops = shops.filter(
        (s) => Boolean(s.accessToken) && Boolean(s.shopId) && !s.shopId.startsWith('user-')
      );
      const targetActive =
        verifiedShops.find((s) => s.shopId === parsed.activeEtsyShopId) || verifiedShops[0];
      if (targetActive) {
        const licKey = parsed.activeLicense?.key || 'LOCAL-LICENSE';
        shopBinding = {
          licenseKey: licKey,
          shopId: targetActive.shopId,
          shopName: targetActive.shopName,
          boundAt: targetActive.connectedAt || new Date().toISOString(),
          lockHash:
            targetActive.lockHash ||
            computeShopLockHash(licKey, targetActive.shopId, targetActive.shopName),
        };
      }
    }

    const shopBindingsByKey: Record<string, PermanentShopBindingRecord> =
      parsed.shopBindingsByKey && typeof parsed.shopBindingsByKey === 'object'
        ? { ...parsed.shopBindingsByKey }
        : {};
    if (shopBinding?.licenseKey) {
      shopBindingsByKey[shopBinding.licenseKey.toUpperCase()] = shopBinding;
    }

    return {
      packs: Array.isArray(parsed.packs) ? parsed.packs : [],
      bridgeItems: Array.isArray(parsed.bridgeItems) ? parsed.bridgeItems : [],
      commandLogs: Array.isArray(parsed.commandLogs) ? parsed.commandLogs : [],
      waQrSettings: parsed.waQrSettings,
      activeLicense: parsed.activeLicense,
      keysSetupCompleted: parsed.keysSetupCompleted,
      stagedMedia: parsed.stagedMedia,
      etsyShops: shops,
      activeEtsyShopId: shopBinding?.shopId || parsed.activeEtsyShopId || (shops[0]?.shopId ?? null),
      shopBinding,
      shopBindingsByKey,
      providerModelPrefs:
        parsed.providerModelPrefs && typeof parsed.providerModelPrefs === 'object'
          ? parsed.providerModelPrefs
          : {},
      etsyQueue: Array.isArray(parsed.etsyQueue) ? parsed.etsyQueue : [],
      etsyAlerts: Array.isArray(parsed.etsyAlerts) ? parsed.etsyAlerts : [],
      trendingSnapshots: Array.isArray(parsed.trendingSnapshots) ? parsed.trendingSnapshots : [],
      watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : [],
      watchlistAlerts: Array.isArray(parsed.watchlistAlerts) ? parsed.watchlistAlerts : [],
      lastTelegramChatId: parsed.lastTelegramChatId || null,
      mockupQuota: parsed.mockupQuota,
      aiMockupDailyCap:
        typeof parsed.aiMockupDailyCap === 'number' && Number.isFinite(parsed.aiMockupDailyCap)
          ? Math.max(1, Math.min(200, Math.round(parsed.aiMockupDailyCap)))
          : undefined,
      mockupTemplatesState: parsed.mockupTemplatesState,
      etsyOAuth: parsed.etsyOAuth,
    };
  } catch {
    return {
      packs: [],
      bridgeItems: [],
      commandLogs: [],
      etsyShops: [],
      activeEtsyShopId: null,
      etsyQueue: [],
      etsyAlerts: [],
    };
  }
}

function saveStore(store: AppStore): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
}

const DEFAULT_AI_MOCKUP_DAILY_CAP = Math.max(1, Math.min(200, Number(process.env.AI_MOCKUP_DAILY_CAP) || 20));

function getAiMockupUsageToday(store: AppStore): { date: string; count: number; dailyCap: number } {
  const today = getTodayDateKey();
  const count = store.mockupQuota?.date === today ? Math.max(0, Number(store.mockupQuota.count) || 0) : 0;
  const dailyCap =
    typeof store.aiMockupDailyCap === 'number' && Number.isFinite(store.aiMockupDailyCap)
      ? Math.max(1, Math.min(200, Math.round(store.aiMockupDailyCap)))
      : DEFAULT_AI_MOCKUP_DAILY_CAP;
  return { date: today, count, dailyCap };
}

async function runManagedMockupGeneration(params: {
  product: string;
  scene: string;
  designImage?: DesignImageInput;
  mode?: MockupGenerationMode;
}) {
  const store = ensureStore();
  const usage = getAiMockupUsageToday(store);
  const aiQuotaExceeded = usage.count >= usage.dailyCap;

  const result = await generateMockup({
    product: params.product,
    scene: params.scene,
    designImage: params.designImage,
    mode: params.mode || 'auto',
    aiQuotaExceeded,
    rootDir: __dirname,
    todayUsed: usage.count,
    dailyCap: usage.dailyCap,
  });

  let finalUsed = usage.count;
  if (result.consumedAiQuota) {
    const fresh = ensureStore();
    const today = getTodayDateKey();
    const prev = fresh.mockupQuota?.date === today ? Number(fresh.mockupQuota.count) || 0 : 0;
    fresh.mockupQuota = { date: today, count: prev + 1 };
    saveStore(fresh);
    finalUsed = prev + 1;
  }

  return {
    ...result,
    todayUsed: finalUsed,
    dailyCap: usage.dailyCap,
  };
}

async function sendTelegramPhotoBuffer(
  botToken: string,
  chatId: string,
  imageBuffer: Buffer,
  mimeType: string,
  caption: string
): Promise<boolean> {
  try {
    const ext = mimeType.includes('png') ? 'png' : 'jpg';
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append('caption', caption.slice(0, 1000));
    form.append('photo', new Blob([new Uint8Array(imageBuffer)], { type: mimeType }), `pappu-mockup.${ext}`);
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
      method: 'POST',
      body: form,
    });
    return resp.ok;
  } catch (err) {
    console.error('Telegram sendPhoto failed:', err);
    return false;
  }
}

async function downloadTelegramPhoto(
  botToken: string,
  photoSizes?: Array<{ file_id?: string }>
): Promise<DesignImageInput | undefined> {
  if (!Array.isArray(photoSizes) || !photoSizes.length) return undefined;
  const best = photoSizes[photoSizes.length - 1];
  if (!best?.file_id) return undefined;
  try {
    const fileMetaResp = await fetch(
      `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(best.file_id)}`
    );
    if (!fileMetaResp.ok) return undefined;
    const meta = (await fileMetaResp.json()) as { ok?: boolean; result?: { file_path?: string } };
    const filePath = meta?.result?.file_path;
    if (!meta?.ok || !filePath) return undefined;
    const fileResp = await fetch(`https://api.telegram.org/file/bot${botToken}/${filePath}`);
    if (!fileResp.ok) return undefined;
    const buf = Buffer.from(await fileResp.arrayBuffer());
    const mimeType = filePath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
    return { base64: buf.toString('base64'), mimeType };
  } catch {
    return undefined;
  }
}

function logCommandHistory(channel: CommandLogEntry['channel'], command: string, reply: string, ok: boolean): void {
  const store = ensureStore();
  store.commandLogs.unshift({
    id: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    channel,
    command: command.slice(0, 240),
    reply: reply.slice(0, 1000),
    timestamp: new Date().toISOString(),
    ok,
  });
  store.commandLogs = store.commandLogs.slice(0, 60);
  saveStore(store);
}

async function broadcastPlainAlertToUserChannels(alertText: string): Promise<void> {
  const store = ensureStore();
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const targetChatId = process.env.TELEGRAM_ALLOWED_CHAT_ID?.trim() || store.lastTelegramChatId || '';
  if (botToken && targetChatId) {
    try {
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: targetChatId, text: alertText.slice(0, 4000) }),
      });
    } catch {
      // Non-fatal
    }
  }

  if (waQrRuntime.status === 'connected' && waQrRuntime.socket) {
    try {
      const sock = waQrRuntime.socket;
      const ownDigits = (sock.user?.id || '').split(':')[0].replace(/\D/g, '');
      const allowedList = (store.waQrSettings?.allowedNumbers || '')
        .split(/[\s,;]+/)
        .map((n) => n.replace(/\D/g, ''))
        .filter((n) => n.length >= 7);
      const targets = new Set<string>();
      if (ownDigits) targets.add(`${ownDigits}@s.whatsapp.net`);
      for (const num of allowedList) targets.add(`${num}@s.whatsapp.net`);
      for (const jid of targets) {
        const sent = await sock.sendMessage(jid, { text: alertText });
        trackSentWaMessageId(sent?.key?.id);
      }
    } catch {
      // Non-fatal
    }
  }
}

async function broadcastEtsyRestrictionAlert(alert: EtsyRestrictionAlert): Promise<void> {
  const store = ensureStore();
  const alertText = [
    `[ETSY RESTRICTION / SAFETY ALERT]`,
    `Shop: ${alert.shopName} (ID: ${alert.shopId})`,
    `Code: ${alert.code}`,
    `Reason: ${alert.message}`,
    ``,
    `Aapki Etsy Queue ko safety ke liye AUTOMATICALLY PAUSE kar diya gaya hai.`,
    `Pehle apna Etsy Seller Dashboard check karein, phir Settings se Resume karein.`,
    `Support: WhatsApp +92 316 1146799`,
  ].join('\n');

  // 1. Alert User via Telegram Bot if configured
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const targetChatId = process.env.TELEGRAM_ALLOWED_CHAT_ID?.trim() || store.lastTelegramChatId || '';
  if (botToken && targetChatId) {
    try {
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: targetChatId, text: alertText.slice(0, 4000) }),
      });
    } catch {
      // Non-fatal
    }
  }

  // 2. Alert User via Built-in WhatsApp QR Bot if connected
  if (waQrRuntime.status === 'connected' && waQrRuntime.socket) {
    try {
      const sock = waQrRuntime.socket;
      const ownDigits = (sock.user?.id || '').split(':')[0].replace(/\D/g, '');
      const allowedList = (store.waQrSettings?.allowedNumbers || '')
        .split(/[\s,;]+/)
        .map((n) => n.replace(/\D/g, ''))
        .filter((n) => n.length >= 7);
      const targets = new Set<string>();
      if (ownDigits) targets.add(`${ownDigits}@s.whatsapp.net`);
      for (const num of allowedList) targets.add(`${num}@s.whatsapp.net`);
      for (const jid of targets) {
        const sent = await sock.sendMessage(jid, { text: alertText });
        trackSentWaMessageId(sent?.key?.id);
      }
    } catch {
      // Non-fatal
    }
  }

  // 3. Optional Owner Alert Webhook (if configured by admin in .env)
  const ownerWebhook = process.env.OWNER_ALERT_WEBHOOK_URL?.trim();
  if (ownerWebhook) {
    try {
      await fetch(ownerWebhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'ETSY_RESTRICTION_ALERT',
          licenseKey: store.activeLicense?.key || 'UNBOUND',
          customer: store.activeLicense?.customer || '',
          alert,
        }),
      });
    } catch {
      // Non-fatal
    }
  }
}

const FALLBACK_ETSY_TAGS = [
  'handmade gift',
  'custom gift idea',
  'unique etsy gift',
  'gift for her',
  'gift for him',
  'minimalist style',
  'thoughtful gift',
  'everyday essential',
  'artisan crafted',
  'small shop find',
  'trending gift',
  'ready to gift',
  'personalized gift',
  'home decor gift',
  'boutique quality',
];

function enforceExact13EtsyTags(rawTags: unknown[], title = '', fallbackSeeds: string[] = []): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  const pushCandidate = (candidate: string) => {
    if (out.length >= 13) return;
    const norm = normalizeTag(candidate);
    if (norm.length >= 2 && norm.length <= 20 && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  };

  for (const raw of rawTags || []) {
    pushCandidate(String(raw || ''));
    if (out.length >= 13) return out;
  }

  for (const seed of fallbackSeeds || []) {
    pushCandidate(String(seed || ''));
    if (out.length >= 13) return out;
  }

  // Derive clean 2-word and 1-word phrases from the listing title if still under 13
  const titleWords = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['the', 'and', 'for', 'with', 'from', 'your', 'this', 'that'].includes(w));

  for (let i = 0; i < titleWords.length - 1 && out.length < 13; i++) {
    pushCandidate(`${titleWords[i]} ${titleWords[i + 1]}`);
  }
  for (const w of titleWords) {
    if (out.length >= 13) break;
    pushCandidate(`${w} gift`);
    pushCandidate(w);
  }

  for (const fb of FALLBACK_ETSY_TAGS) {
    if (out.length >= 13) break;
    pushCandidate(fb);
  }

  let idx = 1;
  while (out.length < 13) {
    pushCandidate(`etsy gift ${idx++}`);
  }
  return out.slice(0, 13);
}

function inferEtsyListingDefaults(input: {
  listingType?: unknown;
  taxonomyId?: unknown;
  whoMade?: unknown;
  whenMade?: unknown;
  productType?: unknown;
  categoryPath?: unknown;
  title?: unknown;
}): {
  listingType: 'physical' | 'download';
  taxonomyId?: number;
  whoMade: 'i_did' | 'someone_else' | 'collective';
  whenMade: 'made_to_order' | '2020_2026' | '2010_2019' | 'before_2007';
  categoryNotice?: string;
} {
  const hint = `${String(input.productType || '')} ${String(input.categoryPath || '')} ${String(input.title || '')}`.toLowerCase();
  const inferredDigital = /\b(digital|download|printable|svg|pdf|planner|template|png|instant download|clipart|ebook)\b/i.test(hint);

  const rawType = String(input.listingType || '').trim().toLowerCase();
  const listingType: 'physical' | 'download' =
    rawType === 'download' || rawType === 'digital'
      ? 'download'
      : rawType === 'physical'
        ? 'physical'
        : inferredDigital
          ? 'download'
          : 'physical';

  const rawWho = String(input.whoMade || '').trim();
  const whoMade: 'i_did' | 'someone_else' | 'collective' =
    rawWho === 'someone_else' || rawWho === 'collective' || rawWho === 'i_did' ? rawWho : 'i_did';

  const rawWhen = String(input.whenMade || '').trim();
  const whenMade: 'made_to_order' | '2020_2026' | '2010_2019' | 'before_2007' =
    rawWhen === 'made_to_order' || rawWhen === '2020_2026' || rawWhen === '2010_2019' || rawWhen === 'before_2007'
      ? rawWhen
      : listingType === 'download'
        ? '2020_2026'
        : 'made_to_order';

  const parsedTax = Number(input.taxonomyId);
  const taxonomyId = Number.isInteger(parsedTax) && parsedTax > 0 ? parsedTax : undefined;
  const categoryNotice = taxonomyId
    ? undefined
    : 'No Etsy Taxonomy ID set — queued safely as DRAFT so you can confirm the exact Etsy category in Seller Dashboard before publishing.';

  return { listingType, taxonomyId, whoMade, whenMade, categoryNotice };
}

interface EtsyTaxonomyNode {
  id: number;
  name: string;
  children?: EtsyTaxonomyNode[];
}

interface FlattenedEtsyTaxonomy {
  id: number;
  path: string;
  tokens: string[];
  isLeaf: boolean;
}

let cachedEtsyTaxonomies: { fetchedAt: number; items: FlattenedEtsyTaxonomy[] } | null = null;

function flattenEtsyTaxonomyNodes(nodes: EtsyTaxonomyNode[], parentPath = ''): FlattenedEtsyTaxonomy[] {
  const out: FlattenedEtsyTaxonomy[] = [];
  for (const node of nodes) {
    if (!node || !Number.isInteger(node.id) || node.id <= 0) continue;
    const currentPath = parentPath ? `${parentPath} ${node.name}` : node.name;
    const children = Array.isArray(node.children) ? node.children : [];
    const isLeaf = children.length === 0;
    const tokens = currentPath
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    out.push({ id: node.id, path: currentPath, tokens, isLeaf });
    if (children.length > 0) {
      out.push(...flattenEtsyTaxonomyNodes(children, currentPath));
    }
  }
  return out;
}

async function refreshEtsyShopAccessToken(
  shop: LockedEtsyShopRecord
): Promise<{ ok: boolean; accessToken?: string; error?: string }> {
  const clientId = process.env.ETSY_API_KEYSTRING?.trim();
  const store = ensureStore();
  const storedShop = store.etsyShops.find((s) => s.shopId === shop.shopId);
  const refreshToken =
    shop.refreshToken ||
    storedShop?.refreshToken ||
    (store.etsyOAuth?.shopId === shop.shopId ? store.etsyOAuth.refreshToken : undefined);

  if (!clientId) {
    return { ok: false, error: 'ETSY_API_KEYSTRING missing hai — token refresh nahi ho saka.' };
  }
  if (!refreshToken) {
    return {
      ok: false,
      error: 'Etsy refresh token missing hai. Settings -> Connect Etsy Account se dobara login karein.',
    };
  }

  try {
    const resp = await fetch('https://api.etsy.com/v3/public/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        client_id: clientId,
        refresh_token: refreshToken,
      }),
    });
    const raw = await resp.text();
    const parsed = safeJsonParse<{
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    }>(raw);

    if (!resp.ok || !parsed?.access_token) {
      const errMsg = parsed?.error_description || parsed?.error || raw.slice(0, 200) || `HTTP ${resp.status}`;
      return {
        ok: false,
        error: `Etsy OAuth token refresh failed (${errMsg}). Settings -> Connect Etsy Account se dobara login karein.`,
      };
    }

    const nextAccessToken = parsed.access_token;
    const nextRefreshToken = parsed.refresh_token || refreshToken;
    const expiresInSec = Number(parsed.expires_in) > 120 ? Number(parsed.expires_in) : 3600;
    const nextExpiresAt = new Date(Date.now() + (expiresInSec - 120) * 1000).toISOString();

    shop.accessToken = nextAccessToken;
    shop.refreshToken = nextRefreshToken;
    shop.tokenExpiresAt = nextExpiresAt;

    const freshStore = ensureStore();
    const idx = freshStore.etsyShops.findIndex((s) => s.shopId === shop.shopId);
    if (idx >= 0) {
      freshStore.etsyShops[idx].accessToken = nextAccessToken;
      freshStore.etsyShops[idx].refreshToken = nextRefreshToken;
      freshStore.etsyShops[idx].tokenExpiresAt = nextExpiresAt;
    }
    if (freshStore.etsyOAuth && (!freshStore.etsyOAuth.shopId || freshStore.etsyOAuth.shopId === shop.shopId)) {
      freshStore.etsyOAuth.accessToken = nextAccessToken;
      freshStore.etsyOAuth.refreshToken = nextRefreshToken;
      freshStore.etsyOAuth.tokenExpiresAt = nextExpiresAt;
    }
    saveStore(freshStore);

    return { ok: true, accessToken: nextAccessToken };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Etsy OAuth refresh network error: ${err.message}` : 'Etsy OAuth refresh failed.',
    };
  }
}

async function fetchEtsyAuthorized(
  shop: LockedEtsyShopRecord,
  url: string,
  buildInit: (accessToken: string) => RequestInit
): Promise<{ resp: globalThis.Response; refreshFailed?: boolean; refreshError?: string }> {
  // Proactively refresh if token expiry timestamp is already reached (never double-refresh)
  let preRefreshTried = false;
  const expMs = shop.tokenExpiresAt ? Date.parse(shop.tokenExpiresAt) : NaN;
  if (Number.isFinite(expMs) && expMs <= Date.now() && shop.refreshToken) {
    preRefreshTried = true;
    const preRefresh = await refreshEtsyShopAccessToken(shop);
    if (!preRefresh.ok || !preRefresh.accessToken) {
      return {
        resp: new Response(JSON.stringify({ error: preRefresh.error || 'Etsy OAuth token expired and refresh failed.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
        refreshFailed: true,
        refreshError: preRefresh.error,
      };
    }
  }

  let resp = await fetch(url, buildInit(shop.accessToken || ''));
  if (resp.status === 401 && !preRefreshTried) {
    const refreshed = await refreshEtsyShopAccessToken(shop);
    if (!refreshed.ok || !refreshed.accessToken) {
      return { resp, refreshFailed: true, refreshError: refreshed.error };
    }
    resp = await fetch(url, buildInit(refreshed.accessToken));
  }
  return { resp };
}

function classifyEtsyApiError(
  status: number,
  msg: string,
  refreshFailed?: boolean
): { restricted: boolean; code: string; error: string } {
  const isRestriction =
    Boolean(refreshFailed) ||
    status === 401 ||
    status === 403 ||
    status === 429 ||
    /suspend|restrict|ban|limit|policy|forbidden|revoked|unauthorized/i.test(msg);
  return {
    restricted: isRestriction,
    code: `HTTP_${status}`,
    error: msg,
  };
}

async function resolveEtsyTaxonomyIdForItem(
  etsyHeaders: Record<string, string>,
  item: EtsyQueueItem,
  resolvedMeta: ReturnType<typeof inferEtsyListingDefaults>
): Promise<{ ok: true; taxonomyId: number; explicit: boolean } | { ok: false; code: string; error: string }> {
  if (resolvedMeta.taxonomyId && Number.isInteger(resolvedMeta.taxonomyId) && resolvedMeta.taxonomyId > 0) {
    return { ok: true, taxonomyId: resolvedMeta.taxonomyId, explicit: true };
  }

  try {
    const now = Date.now();
    if (!cachedEtsyTaxonomies || now - cachedEtsyTaxonomies.fetchedAt > 24 * 60 * 60 * 1000) {
      const resp = await fetch('https://openapi.etsy.com/v3/application/seller-taxonomy/nodes', {
        headers: etsyHeaders,
      });
      if (resp.ok) {
        const data = (await resp.json()) as { results?: EtsyTaxonomyNode[] };
        const flattened = flattenEtsyTaxonomyNodes(data.results || []);
        if (flattened.length > 0) {
          cachedEtsyTaxonomies = { fetchedAt: now, items: flattened };
        }
      }
    }

    if (cachedEtsyTaxonomies && cachedEtsyTaxonomies.items.length > 0) {
      const queryText = `${item.title} ${(item.tags || []).join(' ')} ${resolvedMeta.listingType === 'download' ? 'digital printable template' : ''}`.toLowerCase();
      const queryTokens = Array.from(
        new Set(
          queryText
            .replace(/[^a-z0-9\s]+/g, ' ')
            .split(/\s+/)
            .filter((t) => t.length >= 3)
        )
      );

      let best: { id: number; score: number } | null = null;
      for (const node of cachedEtsyTaxonomies.items) {
        let score = 0;
        for (const qt of queryTokens) {
          if (node.tokens.includes(qt)) score += 3;
          else if (node.path.toLowerCase().includes(qt)) score += 1;
        }
        if (score > 0 && node.isLeaf) score += 2;
        if (score > 0 && (!best || score > best.score)) {
          best = { id: node.id, score };
        }
      }

      if (best && best.score >= 3) {
        return { ok: true, taxonomyId: best.id, explicit: false };
      }
    }
  } catch {
    // Fall through to explicit validation error below
  }

  return {
    ok: false,
    code: 'MISSING_TAXONOMY_ID',
    error:
      'Valid Etsy Taxonomy ID (category) required hai. Listing Builder / Queue mein exact Etsy Category Taxonomy ID enter karein (silent fallback disabled for shop safety).',
  };
}

async function pushListingToEtsyApi(
  shop: LockedEtsyShopRecord,
  item: EtsyQueueItem
): Promise<{
  ok: boolean;
  listingId?: string;
  mediaUploadSummary?: string;
  restricted?: boolean;
  code?: string;
  error?: string;
}> {
  const etsyHeaders = getEtsyHeaders();
  if (!etsyHeaders || !shop.accessToken) {
    return {
      ok: false,
      code: 'ETSY_NOT_CONNECTED',
      error: 'Etsy API Keystring ya OAuth access token missing hai. Settings -> Connect Etsy Account karein.',
    };
  }

  const resolvedMeta = inferEtsyListingDefaults({
    listingType: item.listingType,
    taxonomyId: item.taxonomyId,
    whoMade: item.whoMade,
    whenMade: item.whenMade,
    title: item.title,
  });
  const validatedTags = enforceExact13EtsyTags(item.tags, item.title);
  // Safety: only promote to active after media uploads if seller explicitly set a valid taxonomy_id and publishMode === 'active'
  const wantsActivePublish = Boolean(resolvedMeta.taxonomyId) && item.publishMode === 'active';

  try {
    // 1. Validate / resolve Etsy taxonomy_id (no silent hardcoded ?? 1 fallback)
    const taxonomyResolution = await resolveEtsyTaxonomyIdForItem(etsyHeaders, item, resolvedMeta);
    if (!taxonomyResolution.ok) {
      return {
        ok: false,
        restricted: false,
        code: taxonomyResolution.code,
        error: taxonomyResolution.error,
      };
    }

    // 2. For physical listings, Etsy Open API v3 requires a valid shipping_profile_id
    let shippingProfileId: number | undefined;
    if (resolvedMeta.listingType === 'physical') {
      const shipCall = await fetchEtsyAuthorized(
        shop,
        `https://openapi.etsy.com/v3/application/shops/${shop.shopId}/shipping-profiles`,
        (token) => ({
          method: 'GET',
          headers: {
            ...etsyHeaders,
            Authorization: `Bearer ${token}`,
          },
        })
      );

      const shipRaw = await shipCall.resp.text();
      const shipParsed = safeJsonParse<{
        results?: Array<{ shipping_profile_id?: number }>;
        error?: string;
        error_description?: string;
      }>(shipRaw);

      if (!shipCall.resp.ok) {
        const msg =
          shipCall.refreshError ||
          shipParsed?.error_description ||
          shipParsed?.error ||
          shipRaw.slice(0, 240) ||
          `HTTP ${shipCall.resp.status}`;
        const classified = classifyEtsyApiError(shipCall.resp.status, msg, shipCall.refreshFailed);
        return { ok: false, ...classified };
      }

      const firstValidProfile = (shipParsed?.results || []).find(
        (p) => Number.isInteger(p?.shipping_profile_id) && Number(p.shipping_profile_id) > 0
      );
      if (!firstValidProfile?.shipping_profile_id) {
        return {
          ok: false,
          restricted: false,
          code: 'MISSING_SHIPPING_PROFILE',
          error:
            'Physical listing ke liye aapki Etsy shop mein kam az kam 1 Shipping Profile zaroori hai. Etsy Seller Dashboard -> Settings -> Shipping settings mein Shipping Profile banayein aur dobara queue karein.',
        };
      }
      shippingProfileId = firstValidProfile.shipping_profile_id;
    }

    // 3. ALWAYS create the listing first as "draft" so all images & video upload cleanly before activation
    const createPayload: Record<string, unknown> = {
      quantity: Math.max(1, item.quantity || 5),
      title: item.title.slice(0, 140),
      description: item.description.slice(0, 5000),
      price: Number(item.price.toFixed(2)),
      who_made: resolvedMeta.whoMade,
      when_made: resolvedMeta.whenMade,
      taxonomy_id: taxonomyResolution.taxonomyId,
      tags: validatedTags,
      type: resolvedMeta.listingType,
      should_auto_renew: false,
      state: 'draft',
    };
    if (shippingProfileId) {
      createPayload.shipping_profile_id = shippingProfileId;
    }

    const createBody = JSON.stringify(createPayload);
    const createCall = await fetchEtsyAuthorized(
      shop,
      `https://openapi.etsy.com/v3/application/shops/${shop.shopId}/listings`,
      (token) => ({
        method: 'POST',
        headers: {
          ...etsyHeaders,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: createBody,
      })
    );

    const raw = await createCall.resp.text();
    const parsed = safeJsonParse<{ listing_id?: number; error?: string; error_description?: string }>(raw);

    if (!createCall.resp.ok) {
      const msg =
        createCall.refreshError ||
        parsed?.error_description ||
        parsed?.error ||
        raw.slice(0, 240) ||
        `HTTP ${createCall.resp.status}`;
      const classified = classifyEtsyApiError(createCall.resp.status, msg, createCall.refreshFailed);
      return { ok: false, ...classified };
    }

    const listingId = parsed?.listing_id ? String(parsed.listing_id) : `etsy-${Date.now()}`;
    const uploadNotes: string[] = [];

    // 4. Upload user's attached 1 Thumbnail (Rank #1) + up to 4 Mockups (Rank #2-5) + 8-sec Video via Official Etsy API v3
    if (item.media && parsed?.listing_id) {
      const orderedImages: Array<{ asset: MediaAssetRecord; rank: number }> = [];
      if (item.media.thumbnail) {
        orderedImages.push({ asset: item.media.thumbnail, rank: 1 });
      }
      (item.media.mockups || []).slice(0, 4).forEach((m, idx) => {
        orderedImages.push({ asset: m, rank: orderedImages.length > 0 && item.media?.thumbnail ? idx + 2 : idx + 1 });
      });

      let imgOk = 0;
      for (const entry of orderedImages) {
        try {
          const fp = path.join(MEDIA_DIR, path.basename(entry.asset.filename));
          if (!fs.existsSync(fp)) continue;
          const fileBuf = fs.readFileSync(fp);
          const imgCall = await fetchEtsyAuthorized(
            shop,
            `https://openapi.etsy.com/v3/application/shops/${shop.shopId}/listings/${listingId}/images`,
            (token) => {
              const fd = new FormData();
              fd.append(
                'image',
                new Blob([new Uint8Array(fileBuf)], { type: entry.asset.mimeType || 'image/jpeg' }),
                entry.asset.originalName || entry.asset.filename
              );
              fd.append('rank', String(entry.rank));
              return {
                method: 'POST',
                headers: {
                  ...etsyHeaders,
                  Authorization: `Bearer ${token}`,
                },
                body: fd,
              };
            }
          );
          if (imgCall.resp.ok) imgOk += 1;
        } catch {
          // Continue uploading remaining images cleanly
        }
      }
      if (orderedImages.length > 0) {
        uploadNotes.push(`${imgOk}/${orderedImages.length} images uploaded`);
      }

      if (item.media.video) {
        try {
          const vfp = path.join(MEDIA_DIR, path.basename(item.media.video.filename));
          if (fs.existsSync(vfp)) {
            const vBuf = fs.readFileSync(vfp);
            const videoName = item.media.video.originalName || item.media.video.filename;
            const videoMime = item.media.video.mimeType || 'video/mp4';
            const vidCall = await fetchEtsyAuthorized(
              shop,
              `https://openapi.etsy.com/v3/application/shops/${shop.shopId}/listings/${listingId}/videos`,
              (token) => {
                const vfd = new FormData();
                vfd.append('video', new Blob([new Uint8Array(vBuf)], { type: videoMime }), videoName);
                vfd.append('name', videoName);
                return {
                  method: 'POST',
                  headers: {
                    ...etsyHeaders,
                    Authorization: `Bearer ${token}`,
                  },
                  body: vfd,
                };
              }
            );
            uploadNotes.push(vidCall.resp.ok ? '1 video uploaded' : 'video upload skipped by Etsy');
          }
        } catch {
          uploadNotes.push('video upload failed');
        }
      }
    }

    // 5. ONLY AFTER media uploads complete, promote draft -> active via PATCH when publishMode === 'active'
    if (wantsActivePublish && parsed?.listing_id) {
      const patchCall = await fetchEtsyAuthorized(
        shop,
        `https://openapi.etsy.com/v3/application/shops/${shop.shopId}/listings/${listingId}`,
        (token) => ({
          method: 'PATCH',
          headers: {
            ...etsyHeaders,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ state: 'active' }),
        })
      );

      if (patchCall.resp.ok) {
        uploadNotes.push('published active');
      } else {
        const patchRaw = await patchCall.resp.text();
        const patchParsed = safeJsonParse<{ error?: string; error_description?: string }>(patchRaw);
        const patchMsg =
          patchCall.refreshError ||
          patchParsed?.error_description ||
          patchParsed?.error ||
          patchRaw.slice(0, 220) ||
          `HTTP ${patchCall.resp.status}`;
        const classified = classifyEtsyApiError(patchCall.resp.status, patchMsg, patchCall.refreshFailed);
        return {
          ok: false,
          listingId,
          mediaUploadSummary: uploadNotes.length > 0 ? uploadNotes.join(' · ') : undefined,
          restricted: classified.restricted,
          code: classified.code,
          error: `Draft listing #${listingId} ban gayi hai, magar Active publish fail hua: ${classified.error}`,
        };
      }
    }

    return {
      ok: true,
      listingId,
      mediaUploadSummary: uploadNotes.length > 0 ? uploadNotes.join(' · ') : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: err instanceof Error ? err.message : 'Etsy API network request failed.',
    };
  }
}

let etsyWorkerRunning = false;
function startEtsyQueueWorker(): void {
  setInterval(async () => {
    if (etsyWorkerRunning) return;
    etsyWorkerRunning = true;
    try {
      const store = ensureStore();
      const now = Date.now();
      const nextIdx = store.etsyQueue.findIndex((q) => {
        if (q.status !== 'queued') return false;
        const dueAt = q.scheduledFor ? Date.parse(q.scheduledFor) : 0;
        return Number.isNaN(dueAt) || dueAt <= now;
      });
      if (nextIdx === -1) return;

      const item = store.etsyQueue[nextIdx];
      const shop = store.etsyShops.find((s) => s.shopId === item.shopId);
      if (!shop) {
        item.status = 'failed';
        item.error = 'Locked Etsy shop not found.';
        saveStore(store);
        return;
      }

      if (store.shopBinding && store.shopBinding.shopId !== item.shopId) {
        item.status = 'paused';
        item.error = PERMANENT_SHOP_LOCK_ERROR;
        saveStore(store);
        return;
      }

      if (shop.pausedReason) {
        item.status = 'paused';
        item.error = `Paused: ${shop.pausedReason}`;
        saveStore(store);
        return;
      }

      ensureShopDailyCounter(shop);
      const hardCap = shop.safetyProfile === 'established_shop' ? Math.min(25, shop.dailyCap) : Math.min(12, shop.dailyCap);
      if (shop.todayCount >= hardCap) {
        item.status = 'paused';
        item.error = `Daily safety limit reached (${shop.todayCount}/${hardCap}). Kal dubara resume karein.`;
        saveStore(store);
        return;
      }

      item.status = 'publishing';
      saveStore(store);

      const res = await pushListingToEtsyApi(shop, item);
      const freshStore = ensureStore();
      const freshItem = freshStore.etsyQueue.find((q) => q.id === item.id);
      const freshShop = freshStore.etsyShops.find((s) => s.shopId === item.shopId);
      if (!freshItem || !freshShop) return;

      if (res.ok) {
        ensureShopDailyCounter(freshShop);
        freshShop.todayCount += 1;
        freshItem.status = 'completed';
        freshItem.etsyListingId = res.listingId;
        freshItem.mediaUploadSummary = res.mediaUploadSummary;
        freshItem.completedAt = new Date().toISOString();
        freshItem.error = undefined;
        saveStore(freshStore);
      } else if (res.restricted) {
        const alert: EtsyRestrictionAlert = {
          id: `alert-${Date.now()}`,
          shopId: freshShop.shopId,
          shopName: freshShop.shopName,
          code: res.code || 'ETSY_RESTRICTED',
          message: res.error || 'Etsy API returned a restriction or rate limit error.',
          timestamp: new Date().toISOString(),
          resolved: false,
        };
        freshShop.pausedReason = `${alert.code}: ${alert.message}`;
        freshItem.status = 'paused';
        freshItem.error = freshShop.pausedReason;
        // Pause all other queued items for this shop immediately
        for (const q of freshStore.etsyQueue) {
          if (q.shopId === freshShop.shopId && q.status === 'queued') {
            q.status = 'paused';
            q.error = 'Auto-paused due to Etsy restriction alert.';
          }
        }
        freshStore.etsyAlerts.unshift(alert);
        freshStore.etsyAlerts = freshStore.etsyAlerts.slice(0, 30);
        saveStore(freshStore);
        await broadcastEtsyRestrictionAlert(alert);
      } else {
        freshItem.status = 'failed';
        freshItem.error = res.error || 'Etsy listing request failed.';
        saveStore(freshStore);
      }
    } catch (err) {
      console.error('Etsy queue worker error:', err);
    } finally {
      etsyWorkerRunning = false;
    }
  }, 10_000);
}

const telegramRuntime = {
  active: false,
  username: null as string | null,
  error: null as string | null,
};

function formatFriendlyAiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    return 'Gemini free-tier rate limit reached right now. Wait 30–60 seconds and retry, or add a free OPENROUTER_API_KEY in Secrets.';
  }
  if (/503|UNAVAILABLE|high demand/i.test(raw)) {
    return 'Gemini server is temporarily busy (high demand). Please retry in a few seconds.';
  }
  if (/401|403|API_KEY_INVALID|PERMISSION_DENIED/i.test(raw)) {
    return 'Gemini API key issue detected. Check GEMINI_API_KEY in Settings -> Secrets.';
  }
  return raw.slice(0, 260);
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in Settings -> Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateGeminiResearchWithFallback(
  prompt: string,
  preferredProvider: AiProvider = 'gemini',
  requestedModel?: string
): Promise<{
  response: { text: string; candidates?: Array<{ groundingMetadata?: { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> } }> };
  usedSearch: boolean;
  model: string;
  provider: AiProvider;
}> {
  // When Gemini is selected (default for Live Web Research), dynamically fetch current live Gemini models
  // (plus any saved/manual Gemini model first) — ZERO hardcoded model lock-in!
  if (preferredProvider === 'gemini' && isProviderConfigured('gemini')) {
    const ai = getGeminiClient();
    const live = await getLiveModelsForProvider('gemini');
    const savedOrReq = (requestedModel && requestedModel !== 'auto' && requestedModel !== 'manual'
      ? requestedModel
      : getSavedModelForProvider('gemini') || ''
    ).trim();

    const candidateModels = Array.from(
      new Set([
        ...(savedOrReq ? [savedOrReq] : []),
        ...live.models.filter((m) => !/-latest$/i.test(m)).slice(0, 5),
      ])
    );

    const attempts: Array<{ model: string; useSearch: boolean }> = [];
    for (let i = 0; i < candidateModels.length; i++) {
      const m = candidateModels[i];
      if (i === 0) {
        attempts.push({ model: m, useSearch: true });
      }
      attempts.push({ model: m, useSearch: false });
    }

    for (const attempt of attempts) {
      try {
        const response = await ai.models.generateContent({
          model: attempt.model,
          contents: prompt,
          config: attempt.useSearch
            ? { tools: [{ googleSearch: {} }] }
            : { responseMimeType: 'application/json' },
        });
        if (response.text?.trim()) {
          return {
            response: {
              text: response.text,
              candidates: response.candidates as Array<{ groundingMetadata?: { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> } }>,
            },
            usedSearch: attempt.useSearch,
            model: attempt.model,
            provider: 'gemini',
          };
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/404|429|503|400|NOT_FOUND|not found|RESOURCE_EXHAUSTED|UNAVAILABLE|quota|high demand|not supported/i.test(msg)) {
          break;
        }
      }
    }
  }

  // Automatic 7-provider free fallback chain (respects user-chosen agent & saved models first, then auto-shifts on limit/error)
  const fallback = await runAiWithAutoFallback({
    preferredProvider: preferredProvider === 'gemini' ? 'groq' : preferredProvider,
    preferredModel: preferredProvider === 'gemini' ? undefined : requestedModel,
    systemPrompt: 'You are an expert Etsy marketplace research analyst. Return strictly valid JSON only.',
    userPrompt: prompt,
  });
  return {
    response: { text: fallback.text },
    usedSearch: false,
    model: fallback.model,
    provider: fallback.provider,
  };
}

function getEtsyHeaders(): Record<string, string> | null {
  const keystring = process.env.ETSY_API_KEYSTRING?.trim();
  if (!keystring) return null;
  const sharedSecret = process.env.ETSY_SHARED_SECRET?.trim();
  return {
    'x-api-key': sharedSecret ? `${keystring}:${sharedSecret}` : keystring,
    Accept: 'application/json',
  };
}

function normalizeTag(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (cleaned.length <= 20) return cleaned;
  const words = cleaned.split(' ');
  let out = '';
  for (const w of words) {
    const candidate = out ? `${out} ${w}` : w;
    if (candidate.length <= 20) out = candidate;
    else break;
  }
  return out || cleaned.slice(0, 20).trim();
}

function computeTopTags(listings: EtsyMarketListing[]): TagFrequency[] {
  const counts = new Map<string, number>();
  for (const item of listings) {
    for (const rawTag of item.tags || []) {
      const t = normalizeTag(rawTag);
      if (t.length >= 2) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 26);
}

function safeJsonParse<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    const match = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (match?.[1]) {
      try {
        return JSON.parse(match[1].trim()) as T;
      } catch {
        return null;
      }
    }
    const firstBrace = raw.indexOf('{');
    const lastBrace = raw.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(raw.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function computeEstimatedListingSales(favorites: number): number | null {
  if (!Number.isFinite(favorites) || favorites <= 0) return null;
  return Math.max(1, Math.round(favorites * 0.4));
}

function computePriceSweetSpot(listings: EtsyMarketListing[]): PriceSweetSpot | null {
  const priced = listings.filter((l) => Number.isFinite(l.price) && l.price > 0);
  if (priced.length < 3) return null;

  const bands = new Map<number, { min: number; max: number; favSum: number; count: number }>();
  let totalFavs = 0;

  for (const item of priced) {
    const bucketMin = Math.floor(item.price / 5) * 5;
    const bucketMax = bucketMin + 5;
    const fav = item.favorites > 0 ? item.favorites : 0;
    totalFavs += fav;
    const existing = bands.get(bucketMin) || { min: bucketMin, max: bucketMax, favSum: 0, count: 0 };
    existing.favSum += fav;
    existing.count += 1;
    bands.set(bucketMin, existing);
  }

  let best: { min: number; max: number; favSum: number; count: number } | null = null;
  for (const band of bands.values()) {
    if (!best) {
      best = band;
      continue;
    }
    if (totalFavs > 0) {
      if (band.favSum > best.favSum || (band.favSum === best.favSum && band.count > best.count)) {
        best = band;
      }
    } else if (band.count > best.count) {
      best = band;
    }
  }

  if (!best) return null;
  const favoritesShare =
    totalFavs > 0
      ? Math.round((best.favSum / totalFavs) * 100)
      : Math.round((best.count / priced.length) * 100);

  return {
    bandLabel: `$${best.min}–$${best.max}`,
    min: best.min,
    max: best.max,
    favoritesShare,
    listingCount: best.count,
  };
}

function computeOpportunityScore(totalFound: number, avgPrice: number, avgFavorites: number): number {
  let score = 55;
  if (totalFound > 0 && totalFound <= 3000) score += 22;
  else if (totalFound <= 12000) score += 14;
  else if (totalFound <= 35000) score += 4;
  else if (totalFound > 80000) score -= 18;
  else score -= 8;

  if (avgPrice >= 15 && avgPrice <= 55) score += 10;
  else if (avgPrice > 55) score += 6;
  else if (avgPrice > 0 && avgPrice < 6) score -= 6;

  if (avgFavorites >= 150) score += 13;
  else if (avgFavorites >= 40) score += 8;
  else if (avgFavorites >= 10) score += 4;

  return Math.max(5, Math.min(99, Math.round(score)));
}

function recordTrendingSnapshot(result: NicheResearchResult): number {
  const score = computeOpportunityScore(result.totalFound, result.avgPrice, result.avgFavorites);
  try {
    const store = ensureStore();
    const cutoffMs = Date.now() - 60 * 24 * 60 * 60 * 1000;
    const prev = Array.isArray(store.trendingSnapshots) ? store.trendingSnapshots : [];
    const pruned = prev.filter((s) => {
      const ts = Date.parse(s.date);
      return Number.isNaN(ts) || ts >= cutoffMs;
    });
    const entry: TrendingSnapshot = {
      id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      keyword: result.keyword.trim(),
      date: new Date().toISOString(),
      avgPrice: result.avgPrice,
      totalFound: result.totalFound,
      opportunityScore: score,
      source: result.source,
    };
    store.trendingSnapshots = [entry, ...pruned].slice(0, 500);
    saveStore(store);
  } catch {
    // Non-fatal
  }
  return score;
}

async function runEtsyNicheResearch(
  keyword: string,
  mode: 'auto' | 'etsy_api' | 'web_grounding' = 'auto',
  limit = 20,
  preferredProvider: AiProvider = 'gemini'
): Promise<NicheResearchResult> {
  const cleanKeyword = keyword.trim();
  const etsyHeaders = getEtsyHeaders();

  if (mode === 'etsy_api' && !etsyHeaders) {
    throw new Error('ETSY_API_KEYSTRING is not set in Settings -> Secrets. Switch mode to Auto or Live Web Search.');
  }

  if ((mode === 'auto' || mode === 'etsy_api') && etsyHeaders) {
    const url = new URL('https://openapi.etsy.com/v3/application/listings/active');
    url.searchParams.set('keywords', cleanKeyword);
    url.searchParams.set('limit', String(Math.min(Math.max(limit, 5), 40)));
    url.searchParams.set('sort_on', 'score');
    url.searchParams.set('sort_order', 'desc');

    const resp = await fetch(url.toString(), { headers: etsyHeaders });
    if (resp.ok) {
      const payload = (await resp.json()) as {
        count?: number;
        results?: Array<{
          listing_id: number;
          title: string;
          price?: { amount?: number; divisor?: number; currency_code?: string };
          num_favorers?: number;
          views?: number;
          tags?: string[];
          url?: string;
          shop_id?: number;
          is_digital?: boolean;
          listing_type?: string;
          creation_timestamp?: number;
          original_creation_timestamp?: number;
        }>;
      };

      const rows: EtsyMarketListing[] = (payload.results || []).map((r) => {
        const divisor = r.price?.divisor || 100;
        const priceVal = r.price?.amount ? Number((r.price.amount / divisor).toFixed(2)) : 0;
        const favs = Number(r.num_favorers || 0);
        const isDigital =
          typeof r.is_digital === 'boolean'
            ? r.is_digital
            : r.listing_type === 'download'
              ? true
              : r.listing_type === 'physical'
                ? false
                : null;
        const createdAtSec =
          typeof r.original_creation_timestamp === 'number'
            ? r.original_creation_timestamp
            : typeof r.creation_timestamp === 'number'
              ? r.creation_timestamp
              : null;
        return {
          id: String(r.listing_id),
          title: r.title || 'Untitled Etsy Listing',
          price: priceVal,
          currency: r.price?.currency_code || 'USD',
          favorites: favs,
          views: Number(r.views || 0),
          tags: Array.isArray(r.tags) ? r.tags : [],
          shopName: r.shop_id ? `Shop #${r.shop_id}` : 'Etsy Seller',
          url: r.url || `https://www.etsy.com/listing/${r.listing_id}`,
          source: 'etsy_api',
          isDigital,
          createdAtSec,
          estSales: computeEstimatedListingSales(favs),
        };
      });

      const prices = rows.map((r) => r.price).filter((p) => p > 0);
      const avgPrice = prices.length ? Number((prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2)) : 0;
      const minPrice = prices.length ? Math.min(...prices) : 0;
      const maxPrice = prices.length ? Math.max(...prices) : 0;
      const avgFavorites = rows.length
        ? Math.round(rows.reduce((a, b) => a + b.favorites, 0) / rows.length)
        : 0;
      const topTags = computeTopTags(rows);
      const priceSweetSpot = computePriceSweetSpot(rows);

      const totalFound = Number(payload.count || rows.length);
      const compLabel =
        totalFound > 50000
          ? 'High volume — target long-tail sub-niches with specific personalization angles.'
          : totalFound > 8000
            ? 'Moderate competition — strong buyer demand; differentiate on studio photography and bundles.'
            : 'Focused niche — lower listing saturation with room to rank quickly using exact-match tags.';

      const result: NicheResearchResult = {
        keyword: cleanKeyword,
        source: 'etsy_api',
        totalFound,
        avgPrice,
        minPrice,
        maxPrice,
        avgFavorites,
        priceSweetSpot,
        trendDirection: null,
        trendNote: null,
        competitionSummary: compLabel,
        marketInsights: [
          `Live Etsy Open API v3 returned ${totalFound.toLocaleString()} active listings for "${cleanKeyword}".`,
          `Observed pricing spans $${minPrice.toFixed(2)} to $${maxPrice.toFixed(2)} with a sample mean of $${avgPrice.toFixed(2)}${priceSweetSpot ? ` (Sweet Spot: ${priceSweetSpot.bandLabel})` : ''}.`,
          `Top recurring tags across leading listings: ${topTags
            .slice(0, 5)
            .map((t) => t.tag)
            .join(', ') || 'N/A'}.`,
        ],
        topTags,
        listings: rows,
        fetchedAt: new Date().toISOString(),
      };
      recordTrendingSnapshot(result);
      return result;
    } else if (mode === 'etsy_api') {
      const errBody = await resp.text();
      throw new Error(`Etsy Open API error (${resp.status}): ${errBody.slice(0, 220)}`);
    }
  }

  // Free-tier resilient AI analysis (Gemini Search -> 7-provider auto fallback)
  const prompt = `Analyze Etsy marketplace listings, pricing, demand trend, and SEO tags for the keyword "${cleanKeyword}".
Return ONLY a valid JSON object (no markdown commentary) with this exact structure:
{
  "totalEstimatedListings": number,
  "avgPrice": number,
  "minPrice": number,
  "maxPrice": number,
  "trendDirection": "rising" | "flat" | "falling",
  "trendNote": "1 short factual sentence explaining why buyer demand appears rising, flat, or falling",
  "competitionSummary": "1 concise sentence on Etsy competition & positioning",
  "marketInsights": ["3 concrete insights for Etsy sellers in this niche"],
  "topTags": ["13 real Etsy SEO tags each strictly <= 20 characters"],
  "listings": [
    {
      "title": "realistic Etsy listing title for this niche",
      "price": number,
      "currency": "USD",
      "shopName": "shop name if found else Etsy Shop",
      "url": "https://www.etsy.com/search?q=${encodeURIComponent(cleanKeyword)}",
      "tags": ["3 to 6 relevant <=20 char tags"],
      "badges": ["optional e.g. Bestseller or Star Seller"]
    }
  ]
}
Include 6 to 10 listings with realistic USD pricing.`;

  const { response, usedSearch, model: aiModelUsed, provider: aiProviderUsed } =
    await generateGeminiResearchWithFallback(prompt, preferredProvider);

  const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const groundingSources = groundingChunks
    .map((c) => c.web)
    .filter((w): w is { uri?: string; title?: string } => Boolean(w?.uri))
    .map((w) => ({ title: w.title || w.uri || 'Source', uri: w.uri || '' }))
    .slice(0, 8);

  const parsed = safeJsonParse<{
    totalEstimatedListings?: number;
    avgPrice?: number;
    minPrice?: number;
    maxPrice?: number;
    trendDirection?: string;
    trendNote?: string;
    competitionSummary?: string;
    marketInsights?: string[];
    topTags?: string[];
    listings?: Array<{
      title?: string;
      price?: number;
      currency?: string;
      shopName?: string;
      url?: string;
      tags?: string[];
      badges?: string[];
    }>;
  }>(response.text || '');

  if (!parsed) {
    throw new Error('Could not parse live web market analysis response. Please retry.');
  }

  const listings: EtsyMarketListing[] = (parsed.listings || []).map((item, idx) => ({
    id: `web-${Date.now()}-${idx}`,
    title: item.title || `${cleanKeyword} Listing ${idx + 1}`,
    price: Number(item.price || parsed.avgPrice || 0),
    currency: item.currency || 'USD',
    favorites: 0,
    views: 0,
    tags: Array.isArray(item.tags) ? item.tags.map(normalizeTag).filter(Boolean) : [],
    shopName: item.shopName || 'Etsy Seller',
    url: item.url || `https://www.etsy.com/search?q=${encodeURIComponent(cleanKeyword)}`,
    source: 'web_grounding',
    badges: Array.isArray(item.badges) ? item.badges : [],
    isDigital: null,
    createdAtSec: null,
    estSales: null,
  }));

  const tagMap = new Map<string, number>();
  for (const t of parsed.topTags || []) {
    const clean = normalizeTag(t);
    if (clean) tagMap.set(clean, (tagMap.get(clean) || 0) + 3);
  }
  for (const item of listings) {
    for (const t of item.tags) {
      if (t) tagMap.set(t, (tagMap.get(t) || 0) + 1);
    }
  }
  const topTags: TagFrequency[] = Array.from(tagMap.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);

  const validPrices = listings.map((l) => l.price).filter((p) => p > 0);
  const avgPrice =
    Number(parsed.avgPrice) ||
    (validPrices.length ? Number((validPrices.reduce((a, b) => a + b, 0) / validPrices.length).toFixed(2)) : 0);
  const minPrice = Number(parsed.minPrice) || (validPrices.length ? Math.min(...validPrices) : 0);
  const maxPrice = Number(parsed.maxPrice) || (validPrices.length ? Math.max(...validPrices) : 0);
  const priceSweetSpot = computePriceSweetSpot(listings);

  const rawTrend = String(parsed.trendDirection || '').toLowerCase();
  const trendDirection: 'rising' | 'flat' | 'falling' =
    rawTrend === 'rising' ? 'rising' : rawTrend === 'falling' ? 'falling' : 'flat';

  const result: NicheResearchResult = {
    keyword: cleanKeyword,
    source: 'web_grounding',
    totalFound: Number(parsed.totalEstimatedListings || listings.length),
    avgPrice,
    minPrice,
    maxPrice,
    avgFavorites: 0,
    priceSweetSpot,
    trendDirection,
    trendNote: parsed.trendNote ? String(parsed.trendNote).slice(0, 220) : null,
    competitionSummary:
      parsed.competitionSummary || 'Live web search analysis completed. Connect ETSY_API_KEYSTRING for exact API counts.',
    marketInsights: Array.isArray(parsed.marketInsights) ? parsed.marketInsights.slice(0, 4) : [],
    topTags,
    listings,
    groundingSources,
    aiProviderUsed,
    aiModelUsed,
    usedLiveWebSearch: usedSearch,
    fetchedAt: new Date().toISOString(),
  };
  recordTrendingSnapshot(result);
  return result;
}

async function runShopAnalysis(shopName: string, preferredProvider: AiProvider = 'gemini'): Promise<ShopAnalysisResult> {
  const cleanShop = shopName.trim().replace(/^@/, '');
  const etsyHeaders = getEtsyHeaders();

  if (etsyHeaders) {
    const shopUrl = new URL('https://openapi.etsy.com/v3/application/shops');
    shopUrl.searchParams.set('shop_name', cleanShop);
    const resp = await fetch(shopUrl.toString(), { headers: etsyHeaders });
    if (resp.ok) {
      const data = (await resp.json()) as {
        results?: Array<{
          shop_id: number;
          shop_name: string;
          transaction_sold_count?: number;
          listing_active_count?: number;
          review_average?: number;
          review_count?: number;
          currency_code?: string;
          url?: string;
          title?: string;
        }>;
      };
      const shop = data.results?.[0];
      if (shop) {
        let recentListings: EtsyMarketListing[] = [];
        try {
          const listResp = await fetch(
            `https://openapi.etsy.com/v3/application/shops/${shop.shop_id}/listings/active?limit=12`,
            { headers: etsyHeaders }
          );
          if (listResp.ok) {
            const listJson = (await listResp.json()) as {
              results?: Array<{
                listing_id: number;
                title: string;
                price?: { amount?: number; divisor?: number; currency_code?: string };
                num_favorers?: number;
                views?: number;
                tags?: string[];
                url?: string;
                is_digital?: boolean;
                listing_type?: string;
                creation_timestamp?: number;
                original_creation_timestamp?: number;
              }>;
            };
            recentListings = (listJson.results || []).map((r) => {
              const favs = Number(r.num_favorers || 0);
              const isDigital =
                typeof r.is_digital === 'boolean'
                  ? r.is_digital
                  : r.listing_type === 'download'
                    ? true
                    : r.listing_type === 'physical'
                      ? false
                      : null;
              const createdAtSec =
                typeof r.original_creation_timestamp === 'number'
                  ? r.original_creation_timestamp
                  : typeof r.creation_timestamp === 'number'
                    ? r.creation_timestamp
                    : null;
              return {
                id: String(r.listing_id),
                title: r.title,
                price: r.price?.amount ? Number((r.price.amount / (r.price.divisor || 100)).toFixed(2)) : 0,
                currency: r.price?.currency_code || shop.currency_code || 'USD',
                favorites: favs,
                views: Number(r.views || 0),
                tags: r.tags || [],
                shopName: shop.shop_name,
                url: r.url || `https://www.etsy.com/listing/${r.listing_id}`,
                source: 'etsy_api',
                isDigital,
                createdAtSec,
                estSales: computeEstimatedListingSales(favs),
              };
            });
          }
        } catch {
          // Optional listings fetch
        }

        const topTags = computeTopTags(recentListings).slice(0, 12).map((t) => t.tag);
        const salesCount = typeof shop.transaction_sold_count === 'number' ? shop.transaction_sold_count : null;
        const reviewCount = typeof shop.review_count === 'number' ? shop.review_count : null;
        const estimatedSales =
          salesCount === null && reviewCount !== null && reviewCount > 0
            ? Math.max(1, Math.round(reviewCount * 7))
            : null;
        return {
          shopName: shop.shop_name,
          source: 'etsy_api',
          salesCount,
          estimatedSales,
          listingActiveCount: typeof shop.listing_active_count === 'number' ? shop.listing_active_count : null,
          reviewAverage: typeof shop.review_average === 'number' ? Number(shop.review_average.toFixed(2)) : null,
          reviewCount,
          currency: shop.currency_code || 'USD',
          url: shop.url || `https://www.etsy.com/shop/${shop.shop_name}`,
          summary: shop.title || `Verified Etsy shop "${shop.shop_name}" fetched via Etsy Open API v3.`,
          topKeywords: topTags,
          recentListings,
        };
      }
    }
  }

  // Fallback to free-tier resilient AI analysis
  const shopPrompt = `Research the Etsy shop "${cleanShop}" and its product positioning.
Return ONLY valid JSON:
{
  "shopName": "${cleanShop}",
  "salesCount": number or null,
  "listingActiveCount": number or null,
  "reviewAverage": number or null,
  "reviewCount": number or null,
  "summary": "2 sentence summary of what this Etsy shop sells and its positioning",
  "topKeywords": ["up to 10 core product keywords <= 20 chars"],
  "url": "https://www.etsy.com/shop/${cleanShop}"
}`;
  const { response, usedSearch, model: aiModelUsed, provider: aiProviderUsed } =
    await generateGeminiResearchWithFallback(shopPrompt, preferredProvider);

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const groundingSources = chunks
    .map((c) => c.web)
    .filter((w): w is { uri?: string; title?: string } => Boolean(w?.uri))
    .map((w) => ({ title: w.title || w.uri || 'Source', uri: w.uri || '' }))
    .slice(0, 6);

  const parsed = safeJsonParse<Partial<ShopAnalysisResult>>(response.text || '') || {};
  const salesCount = typeof parsed.salesCount === 'number' ? parsed.salesCount : null;
  const reviewCount = typeof parsed.reviewCount === 'number' ? parsed.reviewCount : null;
  const estimatedSales =
    salesCount === null && reviewCount !== null && reviewCount > 0
      ? Math.max(1, Math.round(reviewCount * 7))
      : null;
  return {
    shopName: parsed.shopName || cleanShop,
    source: 'web_grounding',
    salesCount,
    estimatedSales,
    listingActiveCount: typeof parsed.listingActiveCount === 'number' ? parsed.listingActiveCount : null,
    reviewAverage: typeof parsed.reviewAverage === 'number' ? parsed.reviewAverage : null,
    reviewCount,
    currency: 'USD',
    url: parsed.url || `https://www.etsy.com/shop/${encodeURIComponent(cleanShop)}`,
    summary:
      parsed.summary ||
      (usedSearch
        ? 'Shop profile researched via live web search.'
        : 'Shop profile analyzed via AI market estimate (live web search not active).'),
    topKeywords: Array.isArray(parsed.topKeywords) ? parsed.topKeywords.map(normalizeTag).filter(Boolean) : [],
    recentListings: [],
    groundingSources,
    aiProviderUsed,
    aiModelUsed,
    usedLiveWebSearch: usedSearch,
  };
}

async function generateEtsyListing(params: {
  productIdea: string;
  productType: string;
  targetAudience?: string;
  seedTags?: string[];
  avgMarketPrice?: number;
  provider: AiProvider;
  model: string;
}): Promise<GeneratedListing> {
  const { productIdea, productType, targetAudience, seedTags = [], avgMarketPrice, provider, model } = params;

  const systemPrompt = `You are a senior Etsy SEO strategist and conversion copywriter.
Follow strict Etsy marketplace rules:
1. Title MUST be <= 140 characters, front-loaded with primary buyer search phrase, natural readable separators.
2. Tags MUST contain EXACTLY 13 unique multi-word buyer search phrases, EVERY SINGLE TAG strictly <= 20 characters (including spaces).
3. Description must have an engaging hook, bullet features/sizing/specs, personalization/digital-or-shipping instructions, and a clear gift angle.
4. Pricing must reflect Etsy 6.5% transaction fee + payment processing + sustainable margin.`;

  const userPrompt = `Create a complete, high-converting Etsy listing pack:
- Product Idea: ${productIdea}
- Product Format: ${productType}
- Target Buyer: ${targetAudience || 'Gift buyers and everyday shoppers on Etsy'}
- Reference Winning Tags (incorporate best ones if relevant): ${seedTags.slice(0, 13).join(', ') || 'None provided'}
- Observed Market Average Price: ${avgMarketPrice ? `$${avgMarketPrice.toFixed(2)}` : 'Estimate realistic Etsy retail price in USD'}

Return ONLY valid JSON with keys:
title (string, <=140 chars),
tags (array of exactly 13 strings, each <=20 chars),
description (string),
materials (array of 3-6 strings),
categoryPath (string),
suggestedPrice (number in USD),
pricingRationale (string),
faq (array of 3 objects with question and answer).`;

  let parsed: Partial<GeneratedListing> | null = null;
  let usedProvider: AiProvider = isValidAiTextProvider(provider) ? provider : 'gemini';
  const cleanRequestedModel = (model || '').trim();
  const explicitModel =
    cleanRequestedModel && cleanRequestedModel !== 'auto' && cleanRequestedModel !== 'manual'
      ? cleanRequestedModel
      : undefined;
  let usedModel = explicitModel || getSavedModelForProvider(usedProvider) || '';

  // Try structured Gemini first if Gemini is preferred & configured; honors user Manual Model ID first,
  // then auto-fetched live Gemini models (no hardcoded allowlist!), then seamlessly falls back to all 7 providers.
  let geminiSucceeded = false;
  if (usedProvider === 'gemini' && isProviderConfigured('gemini')) {
    try {
      const liveGemini = await getLiveModelsForProvider('gemini');
      const savedGemini = getSavedModelForProvider('gemini');
      const fallbackOrder = Array.from(
        new Set(
          [
            ...(explicitModel ? [explicitModel] : []),
            ...(savedGemini ? [savedGemini] : []),
            ...liveGemini.models.filter((m) => !/-latest$/i.test(m)).slice(0, 5),
          ].filter(Boolean)
        )
      );
      const ai = getGeminiClient();
      const listingConfig = {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Etsy SEO title max 140 characters' },
            tags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Exactly 13 Etsy tags each strictly max 20 characters',
            },
            description: { type: Type.STRING },
            materials: { type: Type.ARRAY, items: { type: Type.STRING } },
            categoryPath: { type: Type.STRING },
            suggestedPrice: { type: Type.NUMBER },
            pricingRationale: { type: Type.STRING },
            faq: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  answer: { type: Type.STRING },
                },
              },
            },
          },
          required: ['title', 'tags', 'description', 'materials', 'categoryPath', 'suggestedPrice', 'pricingRationale', 'faq'],
        },
      };

      for (const candidateModel of fallbackOrder) {
        try {
          const response = await ai.models.generateContent({
            model: candidateModel,
            contents: userPrompt,
            config: listingConfig,
          });
          const responseText = response.text || '';
          const candidateParsed = safeJsonParse<Partial<GeneratedListing>>(responseText);
          if (candidateParsed?.title) {
            parsed = candidateParsed;
            usedProvider = 'gemini';
            usedModel = candidateModel;
            geminiSucceeded = true;
            break;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (!/404|429|503|NOT_FOUND|not found|RESOURCE_EXHAUSTED|UNAVAILABLE|quota|high demand/i.test(msg)) {
            break;
          }
        }
      }
    } catch {
      // Fall through cleanly to 7-provider auto-fallback chain
    }
  }

  if (!geminiSucceeded) {
    const aiResult = await runAiWithAutoFallback({
      preferredProvider: usedProvider,
      preferredModel: explicitModel,
      systemPrompt,
      userPrompt,
    });
    usedProvider = aiResult.provider;
    usedModel = aiResult.model;
    parsed = safeJsonParse<Partial<GeneratedListing>>(aiResult.text);
    if (!parsed) {
      throw new Error(`${PROVIDER_META[usedProvider].label} returned non-JSON output. Please retry or switch provider.`);
    }
  }

  // Strictly enforce Etsy limits (title <= 140 chars, exact 13 unique tags <= 20 chars)
  const cleanTitle = String(parsed?.title || productIdea).trim().slice(0, 140);
  const cleanTags = enforceExact13EtsyTags([...(parsed?.tags || []), ...seedTags], cleanTitle, [productIdea, productType]);

  return {
    title: cleanTitle,
    tags: cleanTags,
    description: String(parsed?.description || '').trim(),
    materials: Array.isArray(parsed?.materials) ? parsed.materials.map(String).slice(0, 13) : [],
    categoryPath: String(parsed?.categoryPath || productType),
    suggestedPrice: Number(parsed?.suggestedPrice || avgMarketPrice || 24.99),
    pricingRationale: String(parsed?.pricingRationale || 'Priced competitively for Etsy search conversion.'),
    faq: Array.isArray(parsed?.faq)
      ? parsed.faq
          .filter((f) => f && f.question && f.answer)
          .map((f) => ({ question: String(f.question), answer: String(f.answer) }))
          .slice(0, 5)
      : [],
    provider: usedProvider,
    model: usedModel,
  };
}

function calculateEtsyProfitReply(price: number, cost: number, shipping: number, isRomanUrdu: boolean): string {
  const listingFee = 0.2;
  const transactionFee = price * 0.065;
  const paymentFee = price * 0.03 + 0.25;
  const totalFees = listingFee + transactionFee + paymentFee;
  const net = price - cost - shipping - totalFees;
  const margin = (net / price) * 100;

  if (isRomanUrdu) {
    return [
      `Etsy Profit Hisab (Sale $${price.toFixed(2)})`,
      `Cost + Shipping: $${(cost + shipping).toFixed(2)}`,
      `Etsy Fees (Listing + 6.5% + Payment): $${totalFees.toFixed(2)}`,
      `Aapka Net Profit: $${net.toFixed(2)} (${margin.toFixed(1)}% margin)`,
    ].join('\n');
  }
  return [
    `Etsy Profit Breakdown (Sale $${price.toFixed(2)})`,
    `COGS + Shipping: $${(cost + shipping).toFixed(2)}`,
    `Etsy Fees (Listing + 6.5% + Payment): $${totalFees.toFixed(2)}`,
    `Net Profit: $${net.toFixed(2)} (${margin.toFixed(1)}% margin)`,
  ].join('\n');
}

function buildHelpReply(isRomanUrdu: boolean): string {
  if (isRomanUrdu) {
    return [
      'Pappu Only Etsy — Smart AI Assistant',
      'Aap slash commands ya seedhi Roman Urdu / English dono mein baat kar sakte hain:',
      '',
      'Research & SEO Commands:',
      '/niche <keyword> — Market prices & competition',
      '/tags <keyword> — 13 winning <=20-char Etsy tags',
      '/listing <product> — Full SEO title, 13 tags & price',
      '/shop <shop_name> — Competitor Etsy shop report',
      '/watch <keyword> — Keyword ya shop ko Watchlist mein add karein',
      '/watchlist — Apni Watchlist & recent alerts dekhein',
      '/profit <sale> <cost> [ship] — Net profit after Etsy fees',
      '/mockup <product> | <scene> — AI Mockup photo (ya apni photo + caption "/mockup mug" bhejein!)',
      '/aiimage <prompt> — AI Image Studio ke liye ready image prompt',
      '',
      'Human-Speed Etsy Queue, Media & Locked Shop Commands:',
      '[Photo/Video] + /media — Apna 1 Thumbnail + 4 Mockups + 8s Video next Draft ke liye attach karein',
      '/media status (ya /media clear) — Attached photos/video dekhein ya clear karein',
      '/shops — Aapki locked Etsy shop & daily safety quota',
      '/use <number> — Bound shop confirm karein (1 License = 1 Shop Lock)',
      '/quota — Aaj ka listing count (12/25 cap) & safety alert status',
      '/queue <product> <price> — Safe Draft Queue preview (attached media + YES se confirm)',
      '',
      'Ya aam baat ki tarah likhein:',
      '• "ceramic mug ke tags do"',
      '• "tote bag ki SEO listing banao"',
      '• "29.99 sale 9.50 cost 4 shipping profit batao"',
    ].join('\n');
  }
  return [
    'Pappu Only Etsy — Smart Command Center',
    'Use slash commands OR chat naturally in English / Roman Urdu:',
    '',
    '/niche <keyword> — Etsy market prices, sweet spot & top tags',
    '/tags <keyword> — 13 verified <=20-char Etsy tags',
    '/shop <shop_name> — Competitor Etsy shop metrics',
    '/watch <keyword> — Add keyword (or shop:<name>) to Watchlist',
    '/watchlist — View saved Watchlist & alerts',
    '/listing <product idea> — SEO title + 13 tags + price',
    '/profit <sale> <cost> [ship] — Net profit after Etsy fees',
    '/mockup <product> | <scene> — AI Mockup photo (or send photo + caption "/mockup t-shirt")',
    '/aiimage <prompt> — Ready image prompt for the AI Image Studio',
    '',
    'Etsy Safety Queue, Media & Locked Shop Commands:',
    '[Photo/Video] + /media — Stage 1 Thumbnail + 4 Mockups + 8s Video for next Draft',
    '/media status | /media clear — Check or clear staged listing media',
    '/shops — View locked Etsy shop & daily quota',
    '/use <number> — Confirm bound shop (1 License = 1 Shop permanently)',
    '/quota — Check today safety limit (12/25) & alert status',
    '/queue <product> <price> — Preview (with staged media) & reply YES to queue',
  ].join('\n');
}

function detectRomanUrdu(text: string): boolean {
  return /\b(salam|assalam|kaise|kaisay|kya|kia|batao|banao|nikalo|chahiye|chayeah|karo|kero|mein|main|ke|ki|ka|hay|hai|hain|haan|nahi|yaar|bhai|kitna|munafa|fayda|bechna|madad|samjho|likho|do|dein)\b/i.test(
    text
  );
}

interface SmartIntentResult {
  action: 'niche' | 'tags' | 'listing' | 'shop' | 'profit' | 'help' | 'chat';
  query?: string;
  price?: number;
  cost?: number;
  shipping?: number;
  lang: 'roman_urdu' | 'english';
  chatReply?: string;
}

async function routeNaturalMessage(input: string, provider: AiProvider): Promise<SmartIntentResult> {
  const isRu = detectRomanUrdu(input);

  // Instant zero-API handling for greetings / help
  if (/^(salam|assalam[a-z\s]*|hi|hello|hey|aoa|aslam[a-z\s]*|kya hal[a-z\s?]*|kia hal[a-z\s?]*|madad|commands?)$/i.test(input)) {
    return { action: 'help', lang: isRu ? 'roman_urdu' : 'english' };
  }

  // Instant math handling for natural profit queries containing numbers
  if (/\b(profit|munafa|fayda|margin|fees?|hisab)\b/i.test(input)) {
    const matches = input.match(/\d+(?:\.\d+)?/g)?.map(Number) || [];
    if (matches.length >= 2) {
      return {
        action: 'profit',
        price: matches[0],
        cost: matches[1],
        shipping: matches[2] ?? 0,
        lang: isRu ? 'roman_urdu' : 'english',
      };
    }
  }

  const routerPrompt = `You are Pappu Only Etsy Smart Assistant. The user sent a message via Telegram or console:
"${input}"

Decide the user's intent and return ONLY valid JSON:
{
  "action": "niche" | "tags" | "listing" | "shop" | "profit" | "help" | "chat",
  "query": "clean English Etsy product keyword, niche, or shop name if action is niche/tags/listing/shop",
  "price": number or null,
  "cost": number or null,
  "shipping": number or null,
  "lang": "roman_urdu" or "english",
  "chatReply": "If action is chat, write a helpful, concise, friendly practical Etsy answer in the SAME language as the user (Roman Urdu if they wrote Roman Urdu/Urdu, English if English). Keep under 120 words."
}

Rules:
- If user asks for tags/keywords for a product -> action "tags", query = clean English Etsy product phrase.
- If user asks to create/write an Etsy listing/SEO/title/description -> action "listing", query = clean English Etsy product phrase.
- If user asks about market/niche/price/competition/demand for a product -> action "niche", query = clean English Etsy product phrase.
- If user asks to inspect/spy on an Etsy shop name -> action "shop", query = shop name.
- If user asks profit/fees with numbers -> action "profit" with price, cost, shipping.
- If user asks general Etsy advice, tips, shipping, digital products, or casual chat -> action "chat" with a direct helpful chatReply in their exact language.`;

  const aiRes = await runAiWithAutoFallback({
    preferredProvider: isValidAiTextProvider(provider) ? provider : 'gemini',
    systemPrompt: 'Return strictly valid JSON only.',
    userPrompt: routerPrompt,
  });
  const parsed = safeJsonParse<Partial<SmartIntentResult>>(aiRes.text);
  if (parsed?.action) {
    return {
      action: parsed.action,
      query: parsed.query,
      price: parsed.price ?? undefined,
      cost: parsed.cost ?? undefined,
      shipping: parsed.shipping ?? undefined,
      lang: parsed.lang === 'roman_urdu' || isRu ? 'roman_urdu' : 'english',
      chatReply: parsed.chatReply,
    };
  }
  throw new Error('Could not understand message. Please try again or type /help.');
}

async function executeAutomationCommand(
  rawText: string,
  channel: CommandLogEntry['channel'],
  provider: AiProvider = 'gemini'
): Promise<{ ok: boolean; reply: string }> {
  const input = rawText.trim();
  const [rawCmd, ...rest] = input.split(/\s+/);
  const cmd = (rawCmd || '').toLowerCase().replace(/@[a-z0-9_]+$/i, '');
  const arg = rest.join(' ').trim();

  let reply = '';
  let ok = true;

  try {
    let action: SmartIntentResult['action'] | null = null;
    let query = arg;
    let lang: 'roman_urdu' | 'english' = detectRomanUrdu(input) ? 'roman_urdu' : 'english';
    let profitNums: { price?: number; cost?: number; shipping?: number } = {};
    let chatReply: string | undefined;

    if (!input || cmd === '/help' || cmd === 'help' || cmd === '/start') {
      action = 'help';
    } else if (cmd === '/shops' || cmd === 'shops') {
      const st = ensureStore();
      const maxShops = st.activeLicense?.maxShops || 1;
      if (!st.etsyShops.length) {
        reply = `Abhi koi Etsy Shop connected nahi hai (License Slots: 0/${maxShops}).\nSettings -> Official Etsy Account Login (OAuth v3) se apni Etsy shop connect karein.\n(AI Research, SEO Builder, Tags & Profit bina Etsy connect kiye bhi 100% chalte hain!)`;
      } else {
        const lines = st.etsyShops.map((s, idx) => {
          ensureShopDailyCounter(s);
          const activeMark = s.shopId === (st.activeEtsyShopId || st.etsyShops[0].shopId) ? ' [ACTIVE]' : '';
          const modeLabel = s.safetyProfile === 'established_shop' ? 'Old Shop' : 'New Shop';
          const pauseLabel = s.pausedReason ? ' | PAUSED ALERT' : '';
          return `${idx + 1}. ${s.shopName}${activeMark} — Today: ${s.todayCount}/${s.dailyCap} (${modeLabel}, ${s.publishMode.toUpperCase()})${pauseLabel}`;
        });
        reply = [
          `Locked Etsy Shops (${st.etsyShops.length}/${maxShops} License Slots):`,
          ...lines,
          st.etsyShops.length > 1 ? '\nSwitch karne ke liye likhein: /use 2' : '\n(1-Shop Lock Active — Multi-Shop ke liye Agency/Corporate License upgrade karein.)',
        ].join('\n');
      }
      saveStore(st);
    } else if (cmd === '/use' || cmd === '/switch') {
      const st = ensureStore();
      const rawNum = Number(arg);
      const idx = rawNum - 1;
      if (!st.etsyShops.length) {
        throw new Error('Koi Etsy Shop abhi locked/connected nahi hai. Pehle Settings se connect karein.');
      }
      if (!arg.trim() || !Number.isInteger(rawNum) || idx < 0 || idx >= st.etsyShops.length) {
        throw new Error(`Valid shop number likhein (1 se ${st.etsyShops.length} tak, poora number). Check: /shops`);
      }
      const targetShop = st.etsyShops[idx];
      if (st.shopBinding && st.shopBinding.shopId !== targetShop.shopId) {
        reply = PERMANENT_SHOP_LOCK_ERROR;
      } else {
        st.activeEtsyShopId = targetShop.shopId;
        saveStore(st);
        ensureShopDailyCounter(targetShop);
        reply = `Active Bound Etsy Shop: [${targetShop.shopName}]\nDaily Quota: ${targetShop.todayCount}/${targetShop.dailyCap} (${targetShop.publishMode.toUpperCase()} Mode)\nAb aapki /queue commands isi shop par apply hongi.`;
      }
    } else if (cmd === '/quota' || cmd === '/safety') {
      const st = ensureStore();
      const shop = getActiveLockedShop(st);
      const maxShops = st.activeLicense?.maxShops || 1;
      if (!shop) {
        reply = `Etsy Safety Status: Koi shop connected nahi (Slots: 0/${maxShops}).\nDefault New Shop Cap: 12/day | Established Shop Cap: max 25/day.`;
      } else {
        ensureShopDailyCounter(shop);
        const queuedCount = st.etsyQueue.filter((q) => q.shopId === shop.shopId && q.status === 'queued').length;
        const openAlerts = st.etsyAlerts.filter((a) => a.shopId === shop.shopId && !a.resolved).length;
        reply = [
          `[Shop: ${shop.shopName}] Etsy Safety Status`,
          `Profile: ${shop.safetyProfile === 'established_shop' ? 'Established Shop (Max 25/day)' : 'New Shop Safe Mode (Max 12/day)'}`,
          `Today's Count: ${shop.todayCount} / ${shop.dailyCap}`,
          `Queued Pending: ${queuedCount} | Human Delay: ${Math.round(shop.minDelaySec / 60)}–${Math.round(shop.maxDelaySec / 60)} min`,
          `Publish Mode: ${shop.publishMode.toUpperCase()} (Draft recommended)`,
          shop.pausedReason ? `ALERT PAUSED: ${shop.pausedReason}` : `Queue Status: Healthy (${openAlerts} unresolved alerts)`,
        ].join('\n');
      }
      saveStore(st);
    } else if (cmd === '/queue') {
      if (!arg) throw new Error('Usage: /queue handmade ceramic mug 24.99');
      const st = ensureStore();
      const shop = getActiveLockedShop(st);
      if (!shop) {
        throw new Error('Pehle Settings -> Connect Etsy Account se apni Etsy shop lock/connect karein, phir /queue chalayein.');
      }
      if (st.shopBinding && st.shopBinding.shopId !== shop.shopId) {
        throw new Error(PERMANENT_SHOP_LOCK_ERROR);
      }
      if (shop.pausedReason) {
        throw new Error(`AHTIYAT: Shop [${shop.shopName}] ki queue PAUSED hai (${shop.pausedReason}). Pehle Etsy Dashboard check karein aur Settings se Resume karein.`);
      }
      ensureShopDailyCounter(shop);
      const hardCap = shop.safetyProfile === 'established_shop' ? Math.min(25, shop.dailyCap) : Math.min(12, shop.dailyCap);
      const pendingOrQueuedToday = st.etsyQueue.filter(
        (q) => q.shopId === shop.shopId && (q.status === 'queued' || q.status === 'publishing')
      ).length;
      if (shop.todayCount + pendingOrQueuedToday >= hardCap) {
        throw new Error(
          `Daily Safety Cap Reached (${shop.todayCount + pendingOrQueuedToday}/${hardCap}) for [${shop.shopName}]. Aapke account ki safety ke liye aaj aur listings nahi lag sakti — kal dubara try karein.`
        );
      }

      const parts = arg.split(/\s+/);
      const maybePrice = Number(parts[parts.length - 1]);
      let price = 0;
      let productIdea = arg;
      if (parts.length > 1 && !Number.isNaN(maybePrice) && maybePrice > 0) {
        price = maybePrice;
        productIdea = parts.slice(0, -1).join(' ');
      }

      const safeProvider: AiProvider = isValidAiTextProvider(provider) ? provider : 'gemini';
      const generated = await generateEtsyListing({
        productIdea,
        productType: 'Etsy Product',
        provider: safeProvider,
        model: PROVIDER_META[safeProvider].defaultModel,
      });
      const finalPrice = price > 0 ? price : generated.suggestedPrice || 24.99;
      const tmWarnings = scanTrademarkRisk(`${generated.title} ${generated.tags.join(' ')} ${generated.description}`);

      // Cancel any older unconfirmed preview from this channel
      for (const q of st.etsyQueue) {
        if (q.status === 'pending_confirm' && q.sourceChannel === (channel === 'universal' ? 'console' : channel)) {
          q.status = 'cancelled';
        }
      }

      const inferredMeta = inferEtsyListingDefaults({
        title: generated.title,
        categoryPath: generated.categoryPath,
        productType: productIdea,
      });
      const enforcedTags = enforceExact13EtsyTags(generated.tags, generated.title, [productIdea]);
      const safePublishMode = inferredMeta.taxonomyId ? shop.publishMode : 'draft';

      const stagedBundle = normalizeMediaBundle(st.stagedMedia);
      const stagedInfo = countBundleMedia(stagedBundle);

      const pendingItem: EtsyQueueItem = {
        id: `eq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        shopId: shop.shopId,
        shopName: shop.shopName,
        title: generated.title,
        description: generated.description,
        tags: enforcedTags,
        price: Number(finalPrice.toFixed(2)),
        quantity: 5,
        publishMode: safePublishMode,
        listingType: inferredMeta.listingType,
        taxonomyId: inferredMeta.taxonomyId,
        whoMade: inferredMeta.whoMade,
        whenMade: inferredMeta.whenMade,
        categoryNotice: inferredMeta.categoryNotice,
        media: stagedInfo.hasAny ? stagedBundle : undefined,
        status: 'pending_confirm',
        trademarkWarnings: tmWarnings,
        createdAt: new Date().toISOString(),
        sourceChannel: channel === 'universal' ? 'console' : channel,
      };
      st.etsyQueue.unshift(pendingItem);
      st.etsyQueue = st.etsyQueue.slice(0, 100);
      saveStore(st);

      reply = [
        `[Shop: ${shop.shopName}] Human-Speed Queue Preview`,
        `Title: ${pendingItem.title}`,
        `Price: $${pendingItem.price.toFixed(2)} | Type: ${pendingItem.listingType?.toUpperCase()} | Mode: ${pendingItem.publishMode.toUpperCase()}`,
        `13 Tags: ${pendingItem.tags.join(', ')}`,
        `Attached Media: ${stagedInfo.summary}`,
        `Today Quota: ${shop.todayCount}/${hardCap} | Random Delay: ${Math.round(shop.minDelaySec / 60)}–${Math.round(shop.maxDelaySec / 60)} min`,
        inferredMeta.categoryNotice ? `Note: ${inferredMeta.categoryNotice}` : '',
        tmWarnings.length ? `\nAHTIYAT — TRADEMARK WARNING: [${tmWarnings.join(', ')}] detect hue hain! Inhein use karne se Etsy shop ban ho sakti hai.` : '',
        `\nConfirm karke queue mein dalne ke liye reply karein: YES\nCancel karne ke liye reply karein: NO`,
      ]
        .filter(Boolean)
        .join('\n');
    } else if (cmd === '/media' || cmd === 'media') {
      const st = ensureStore();
      const sub = arg.trim().toLowerCase();
      if (sub === 'clear' || sub === 'reset') {
        st.stagedMedia = getEmptyMediaBundle();
        saveStore(st);
        reply = 'Draft Media staging clear ho gayi! Ab nayi photos/video attach kar sakte hain.';
      } else {
        const info = countBundleMedia(normalizeMediaBundle(st.stagedMedia));
        reply = [
          `Current Draft Media Staging: ${info.summary}`,
          '• Apni 1st photo bhejein caption "/media" ke saath -> Thumbnail (Rank #1) banegi.',
          '• Agli 4 photos bhejein caption "/media" ke saath -> 4 Mockups (Rank #2-#5) banenge.',
          '• Apni 8-sec MP4 video bhejein caption "/media" ke saath -> Product Video attach hogi.',
          '• Clear karne ke liye likhein: /media clear',
        ].join('\n');
      }
    } else if (cmd === 'yes' || cmd === '/yes' || cmd === 'confirm' || cmd === 'no' || cmd === '/no' || cmd === 'cancel') {
      const st = ensureStore();
      const src = channel === 'universal' ? 'console' : channel;
      const pending = st.etsyQueue.find((q) => q.status === 'pending_confirm' && q.sourceChannel === src) || st.etsyQueue.find((q) => q.status === 'pending_confirm');
      if (!pending) {
        reply = 'Abhi koi pending Etsy queue preview confirmation ke liye nahi hai. Nayi listing queue karne ke liye likhein: /queue ceramic mug 24.99';
      } else if (cmd === 'no' || cmd === '/no' || cmd === 'cancel') {
        pending.status = 'cancelled';
        saveStore(st);
        reply = `Cancelled: "${pending.title.slice(0, 60)}..." queue mein nahi dala gaya.`;
      } else {
        const shop = st.etsyShops.find((s) => s.shopId === pending.shopId);
        if (!shop) throw new Error('Locked Etsy shop not found.');
        ensureShopDailyCounter(shop);
        const hardCap = shop.safetyProfile === 'established_shop' ? Math.min(25, shop.dailyCap) : Math.min(12, shop.dailyCap);
        if (shop.todayCount >= hardCap) {
          pending.status = 'cancelled';
          saveStore(st);
          throw new Error(`Daily cap (${hardCap}/day) poora ho chuka hai — cancel kar diya gaya.`);
        }
        const activeQueued = st.etsyQueue.filter((q) => q.shopId === shop.shopId && q.status === 'queued');
        const lastScheduledMs = activeQueued.reduce((max, q) => Math.max(max, q.scheduledFor ? Date.parse(q.scheduledFor) : 0), Date.now());
        const delaySec = Math.floor(shop.minDelaySec + Math.random() * Math.max(30, shop.maxDelaySec - shop.minDelaySec));
        pending.status = 'queued';
        pending.scheduledFor = new Date(Math.max(Date.now(), lastScheduledMs) + delaySec * 1000).toISOString();
        const mediaNote = pending.media ? countBundleMedia(pending.media).summary : null;
        if (pending.media) {
          st.stagedMedia = getEmptyMediaBundle();
        }
        saveStore(st);
        reply = [
          `[Shop: ${shop.shopName}] Queued at Human Speed!`,
          `Title: ${pending.title.slice(0, 90)}`,
          `Mode: ${pending.publishMode.toUpperCase()} | Scheduled in ~${Math.max(1, Math.round(delaySec / 60))} min`,
          mediaNote ? `Attached Media: ${mediaNote}` : '',
          `Quota: ${shop.todayCount}/${hardCap} used today.`,
        ]
          .filter(Boolean)
          .join('\n');
      }
    } else if (cmd === '/watch' || cmd === 'watch') {
      if (!arg) throw new Error('Usage: /watch handmade ceramic mug  (ya shop ke liye: /watch shop:ShopName)');
      const st = ensureStore();
      const list = Array.isArray(st.watchlist) ? st.watchlist : [];
      if (list.length >= 40) {
        throw new Error('Watchlist limit (40 items) poori ho chuki hai. Research -> Watchlist se purane items delete karein.');
      }
      const isShop = /^shop:/i.test(arg.trim());
      const target = isShop ? arg.trim().replace(/^shop:/i, '').trim() : arg.trim();
      const type: 'keyword' | 'shop' = isShop ? 'shop' : 'keyword';
      const exists = list.find((w) => w.type === type && w.target.toLowerCase() === target.toLowerCase());
      if (exists) {
        reply = `"${target}" (${type}) pehle se aapki Watchlist mein mojood hai! Total items: ${list.length}/40.`;
      } else {
        const item: WatchlistItem = {
          id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type,
          target,
          addedAt: new Date().toISOString(),
        };
        st.watchlist = [item, ...list].slice(0, 40);
        saveStore(st);
        reply = `Watchlist mein add ho gaya: [${type.toUpperCase()}] "${target}" (${st.watchlist.length}/40).\nApp ke Research -> Watchlist tab se manual "Check" button dabayein — price >=15% ya score +10 change par Telegram/WhatsApp alert aayega.`;
      }
    } else if (cmd === '/watchlist' || cmd === 'watchlist') {
      const st = ensureStore();
      const list = Array.isArray(st.watchlist) ? st.watchlist : [];
      const alerts = Array.isArray(st.watchlistAlerts) ? st.watchlistAlerts.slice(0, 5) : [];
      if (!list.length) {
        reply = 'Aapki Watchlist abhi khali hai (0/40). Add karne ke liye likhein: /watch handmade ceramic mug';
      } else {
        const rows = list.slice(0, 20).map((w, idx) => {
          const stat =
            w.type === 'keyword'
              ? w.lastAvgPrice
                ? `Avg $${w.lastAvgPrice.toFixed(2)}, Score ${w.lastOpportunityScore ?? '—'}`
                : 'Not checked yet'
              : w.lastSalesSignal
                ? `Sales signal ~${w.lastSalesSignal}`
                : 'Not checked yet';
          return `${idx + 1}. [${w.type.toUpperCase()}] ${w.target} — ${stat}`;
        });
        const alertLines = alerts.length
          ? ['', 'Recent Alerts:', ...alerts.map((a) => `• ${a.target}: ${a.message}`)]
          : [];
        reply = [`Watchlist (${list.length}/40):`, ...rows, ...alertLines].join('\n');
      }
    } else if (cmd === '/niche' || cmd === 'niche') {
      if (!arg) throw new Error('Usage: /niche handmade ceramic mug');
      action = 'niche';
    } else if (cmd === '/tags' || cmd === 'tags') {
      if (!arg) throw new Error('Usage: /tags digital planner');
      action = 'tags';
    } else if (cmd === '/shop' || cmd === 'shop') {
      if (!arg) throw new Error('Usage: /shop CompetitorShopName');
      action = 'shop';
    } else if (cmd === '/listing' || cmd === 'listing') {
      if (!arg) throw new Error('Usage: /listing minimalist botanical tote bag');
      action = 'listing';
    } else if (cmd === '/mockup' || cmd === 'mockup') {
      const parsed = parseMockupCommandArgs(arg);
      const mRes = await runManagedMockupGeneration({
        product: parsed.product,
        scene: parsed.scene,
        mode: 'auto',
      });
      reply = [
        mRes.messageRomanUrdu,
        `Product: ${parsed.product} | Scene: ${parsed.scene}`,
        mRes.fallbackPrompt ? `\nReady-to-Paste Prompt:\n${mRes.fallbackPrompt}` : 'Tip: Telegram ya WhatsApp par /mockup bhejein toh direct HD Photo wapas milti hai, ya Mockup Studio tab mein preview dekhein!',
      ].join('\n');
    } else if (cmd === '/aiimage' || cmd === 'aiimage') {
      // PHASE 4: manual command only — returns the cleaned prompt + short note (no auto-generation).
      if (!arg) throw new Error('Usage: /aiimage cute soy candle logo with leaves');
      const cleaned = arg.trim().replace(/\s+/g, ' ').slice(0, 500);
      reply = [
        'AI Image Studio — ready prompt:',
        '',
        cleaned,
        '',
        'App mein Mockup Studio -> AI Studio card se "AI Image Studio" button dabayein, ye prompt paste karein, Art Style/Shape aur How many chunein, Generate dabayein.',
      ].join('\n');
    } else if (cmd === '/profit' || cmd === 'profit') {
      const nums = arg.split(/\s+/).map(Number);
      profitNums = { price: nums[0], cost: nums[1] ?? 0, shipping: nums[2] ?? 0 };
      action = 'profit';
    } else {
      // Smart natural language understanding (Roman Urdu + English normal chat!)
      const routed = await routeNaturalMessage(input, provider);
      action = routed.action;
      query = (routed.query || input).trim();
      lang = routed.lang;
      profitNums = { price: routed.price, cost: routed.cost, shipping: routed.shipping };
      chatReply = routed.chatReply;
    }

    const isRu = lang === 'roman_urdu';

    if (reply) {
      // Already handled by deterministic Etsy shop/queue/watchlist command above
    } else if (action === 'help') {
      reply = buildHelpReply(isRu);
    } else if (action === 'niche') {
      const res = await runEtsyNicheResearch(query, 'auto', 15);
      const topTags = res.topTags
        .slice(0, 10)
        .map((t) => t.tag)
        .join(', ');
      const sweetSpotLine = res.priceSweetSpot
        ? `Price Sweet Spot: ${res.priceSweetSpot.bandLabel} (${res.priceSweetSpot.favoritesShare}% share · ${res.priceSweetSpot.listingCount} listings)`
        : '';
      reply = isRu
        ? [
            `Etsy Niche Report: "${res.keyword}"`,
            `Estimated Listings: ${res.totalFound.toLocaleString()}`,
            `Price Range: $${res.minPrice.toFixed(2)} – $${res.maxPrice.toFixed(2)} (Avg $${res.avgPrice.toFixed(2)})`,
            sweetSpotLine,
            `Market Summary: ${res.competitionSummary}`,
            `Top Verified Tags (<=20 chars): ${topTags || 'N/A'}`,
          ]
            .filter(Boolean)
            .join('\n')
        : [
            `Etsy Niche Report: ${res.keyword} (${res.source === 'etsy_api' ? 'Etsy Live API' : 'Live Analysis'})`,
            `Listings Found: ${res.totalFound.toLocaleString()}`,
            `Price Band: $${res.minPrice.toFixed(2)} – $${res.maxPrice.toFixed(2)} (Avg $${res.avgPrice.toFixed(2)})`,
            sweetSpotLine,
            `Summary: ${res.competitionSummary}`,
            `Top Tags: ${topTags || 'N/A'}`,
          ]
            .filter(Boolean)
            .join('\n');
    } else if (action === 'tags') {
      const res = await runEtsyNicheResearch(query, 'auto', 18);
      const tags = res.topTags
        .map((t) => t.tag)
        .filter((t) => t.length <= 20)
        .slice(0, 13);
      reply = isRu
        ? [
            `Etsy Winning Tags — "${res.keyword}" (${tags.length}/13 verified <=20 chars):`,
            tags.join(', '),
          ].join('\n')
        : [
            `Winning Etsy Tags for "${res.keyword}" (${tags.length}/13 verified <=20 chars):`,
            tags.join(', '),
          ].join('\n');
    } else if (action === 'shop') {
      const shop = await runShopAnalysis(query);
      const salesText =
        shop.salesCount !== null
          ? shop.salesCount.toLocaleString()
          : shop.estimatedSales
            ? `~${shop.estimatedSales.toLocaleString()} (Estimated)`
            : 'N/A';
      reply = [
        `Etsy Shop Spy: ${shop.shopName} (${shop.source === 'etsy_api' ? 'Etsy Live API' : 'Market Analysis'})`,
        `Sales: ${salesText} | Active Listings: ${shop.listingActiveCount !== null ? shop.listingActiveCount.toLocaleString() : 'N/A'}`,
        `Rating: ${shop.reviewAverage !== null ? `${shop.reviewAverage}/5 (${shop.reviewCount ?? 0} reviews)` : 'N/A'}`,
        `Positioning: ${shop.summary}`,
        shop.topKeywords.length ? `Top Keywords: ${shop.topKeywords.slice(0, 8).join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    } else if (action === 'listing') {
      const safeProvider: AiProvider = isValidAiTextProvider(provider) ? provider : 'gemini';
      const listing = await generateEtsyListing({
        productIdea: query,
        productType: 'Etsy Product',
        provider: safeProvider,
        model: PROVIDER_META[safeProvider].defaultModel,
      });
      reply = isRu
        ? [
            `SEO Listing Ready (${listing.model})`,
            `Title (${listing.title.length}/140 chars): ${listing.title}`,
            `Suggested Price: $${listing.suggestedPrice.toFixed(2)}`,
            `13 Verified Tags (sab <=20 chars): ${listing.tags.join(', ')}`,
            listing.materials.length ? `Materials: ${listing.materials.slice(0, 5).join(', ')}` : '',
          ]
            .filter(Boolean)
            .join('\n')
        : [
            `SEO Listing Ready (${listing.provider} / ${listing.model})`,
            `Title (${listing.title.length}/140): ${listing.title}`,
            `Suggested Price: $${listing.suggestedPrice.toFixed(2)}`,
            `13 Verified Tags (<=20 chars): ${listing.tags.join(', ')}`,
            listing.materials.length ? `Materials: ${listing.materials.slice(0, 5).join(', ')}` : '',
          ]
            .filter(Boolean)
            .join('\n');
    } else if (action === 'profit') {
      const price = profitNums.price;
      const cost = typeof profitNums.cost === 'number' && Number.isFinite(profitNums.cost) ? profitNums.cost : 0;
      const shipping =
        typeof profitNums.shipping === 'number' && Number.isFinite(profitNums.shipping) ? profitNums.shipping : 0;
      if (!price || !Number.isFinite(price)) {
        throw new Error(
          isRu
            ? 'Sahi format likhein: /profit 29.99 9.50 4 (ya "29.99 sale 9.50 cost 4 shipping profit batao")'
            : 'Usage: /profit <sale_price> <cost> [shipping] e.g. /profit 29.99 9.50 4.00'
        );
      }
      reply = calculateEtsyProfitReply(price, cost, shipping, isRu);
    } else {
      reply =
        chatReply?.trim() ||
        (isRu
          ? 'Main aapki Etsy mein madad ke liye hazir hoon! Koi product name bhejein ya /help likhein.'
          : 'I am ready to help with your Etsy shop! Send a product idea or /help to see commands.');
    }
  } catch (err) {
    ok = false;
    reply = `Error: ${err instanceof Error ? err.message : String(err)}`;
  }

  const store = ensureStore();
  store.commandLogs.unshift({
    id: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    channel,
    command: input,
    reply,
    timestamp: new Date().toISOString(),
    ok,
  });
  store.commandLogs = store.commandLogs.slice(0, 60);
  saveStore(store);

  return { ok, reply };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Allow Chrome Extension Bridge requests to /api/bridge/*
  app.use('/api/bridge', (req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, x-bridge-secret');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // 1. KeyVault License Verification Proxy (supports BOTH PC-bound keys AND unbound keys cleanly!)
  app.post('/api/license/verify', async (req: Request, res: Response) => {
    try {
      const key = String(req.body?.key || '').trim().toUpperCase();
      const requestedDevice = String(req.body?.device || '').trim();
      const machineId = getMachineDeviceId();

      if (!key) {
        res.status(400).json({ valid: false, reason: 'Please enter your license key.' });
        return;
      }

      type KeyVaultResp = {
        valid?: boolean;
        status?: string;
        plan?: string;
        customer?: string;
        maxSeats?: number;
        expiresAt?: string | null;
        reason?: string;
        error?: string;
      };

      const callKeyVault = async (deviceParam: string): Promise<KeyVaultResp | null> => {
        const verifyUrl = new URL(KEYVAULT_VERIFY_URL);
        verifyUrl.searchParams.set('key', key);
        if (deviceParam) {
          verifyUrl.searchParams.set('device', deviceParam);
        }
        const kvResp = await fetch(verifyUrl.toString(), {
          method: 'GET',
          redirect: 'follow',
          headers: { Accept: 'application/json' },
        });
        const rawText = await kvResp.text();
        return safeJsonParse<KeyVaultResp>(rawText);
      };

      // Primary check with exact user/session device (blank => unbound check, non-blank => bound check)
      let verifiedDevice = requestedDevice;
      let data = await callKeyVault(requestedDevice);

      if (!data) {
        res.status(502).json({
          valid: false,
          reason: 'KeyVault verification endpoint returned an unexpected response.',
        });
        return;
      }

      // Smart fallback for unbound vs hardware-bound keys:
      // - If form auto-filled PC-... but seller issued an UNBOUND key -> retry without device param
      // - If user left Device ID blank but seller issued a PC-bound key -> retry with this PC's real Machine-ID
      // (A key bound to a DIFFERENT PC still fails both checks and stays 100% blocked;
      //  expired/revoked/disabled/not-found keys are never retried.)
      const reasonText = `${data.reason || ''} ${data.error || ''}`.toLowerCase();
      const isHardRejection = /\b(expired|revoked|suspended|disabled|banned|not found)\b/i.test(reasonText);

      if (!data.valid && !isHardRejection) {
        const fallbackDevice = requestedDevice ? '' : machineId;
        const retryData = await callKeyVault(fallbackDevice);
        if (retryData && retryData.valid) {
          data = retryData;
          verifiedDevice = fallbackDevice;
        }
      }

      const rawSeats = Number(data.maxSeats || 1);
      const { maxShops, cleanCustomer } = resolveLicenseShopEntitlement(
        data.customer || '',
        data.plan || 'standard',
        rawSeats
      );

      if (Boolean(data.valid)) {
        const st = ensureStore();
        st.activeLicense = {
          key,
          deviceId: verifiedDevice,
          status: data.status || 'active',
          plan: data.plan || 'standard',
          customer: cleanCustomer,
          maxSeats: rawSeats,
          maxShops,
          expiresAt: data.expiresAt ?? null,
          verifiedAt: new Date().toISOString(),
        };
        // Restore permanent 1-License = 1-Shop binding for this license key (prevents Switch License bypass)
        const keyUpper = key.toUpperCase();
        const existingBindingForKey = st.shopBindingsByKey?.[keyUpper] || null;
        if (existingBindingForKey) {
          st.shopBinding = existingBindingForKey;
          st.activeEtsyShopId = existingBindingForKey.shopId;
        } else if (st.shopBinding && st.shopBinding.licenseKey.toUpperCase() !== keyUpper) {
          // Switching to a genuinely different license key starts unbound for that new key
          st.shopBinding = null;
        }
        saveStore(st);
        saveLicenseMirror(st.activeLicense);
      } else {
        const st = ensureStore();
        if (st.activeLicense?.key?.toUpperCase() === key) {
          delete st.activeLicense;
          saveStore(st);
          deleteLicenseMirror();
        }
      }

      res.json({
        valid: Boolean(data.valid),
        deviceId: verifiedDevice,
        machineId,
        status: data.status || (data.valid ? 'active' : 'invalid'),
        plan: data.plan || 'standard',
        customer: cleanCustomer,
        maxSeats: rawSeats,
        maxShops,
        expiresAt: data.expiresAt ?? null,
        reason: data.reason || data.error || (data.valid ? 'License verified' : 'Invalid license key'),
      });
    } catch (err) {
      res.status(500).json({
        valid: false,
        reason: err instanceof Error ? err.message : 'License verification request failed.',
      });
    }
  });

  // 1b. Persistent Disk-Backed License Session Restore (with AppData Mirror auto-restore after reinstall!)
  app.get('/api/license/session', (_req: Request, res: Response) => {
    const st = ensureStore();
    const rec = restoreLicenseFromMirrorIfNeeded(st);
    if (!rec?.key) {
      res.json({ active: false, session: null });
      return;
    }
    if (isLicenseExpired(rec.expiresAt)) {
      delete st.activeLicense;
      saveStore(st);
      deleteLicenseMirror();
      res.json({ active: false, session: null });
      return;
    }
    res.json({
      active: true,
      session: {
        key: rec.key,
        deviceId: rec.deviceId ?? '',
        valid: true,
        status: rec.status || 'active',
        plan: rec.plan || 'standard',
        customer: rec.customer || 'Active License',
        maxSeats: rec.maxSeats || 1,
        maxShops: rec.maxShops || 1,
        expiresAt: rec.expiresAt ?? null,
        verifiedAt: rec.verifiedAt,
      },
    });
  });

  app.post('/api/license/clear', (_req: Request, res: Response) => {
    const st = ensureStore();
    // Preserve the permanent 1-License = 1-Shop binding per license key so re-activating
    // the same key cannot bypass the shop lock and bind a second Etsy shop.
    if (st.shopBinding?.licenseKey) {
      if (!st.shopBindingsByKey) st.shopBindingsByKey = {};
      st.shopBindingsByKey[st.shopBinding.licenseKey.toUpperCase()] = st.shopBinding;
    } else if (st.activeLicense?.key && st.shopBinding) {
      if (!st.shopBindingsByKey) st.shopBindingsByKey = {};
      st.shopBindingsByKey[st.activeLicense.key.toUpperCase()] = {
        ...st.shopBinding,
        licenseKey: st.activeLicense.key,
      };
    }
    delete st.activeLicense;
    st.shopBinding = null;
    saveStore(st);
    deleteLicenseMirror();
    res.json({ ok: true });
  });

  // 1c. Live API Keys Manager (1-Time Setup Wizard + Anytime Settings Edit — ZERO Uninstall / ZERO Restart!)
  app.get('/api/keys/status', (_req: Request, res: Response) => {
    const st = ensureStore();
    const keys: Record<string, { configured: boolean; masked: string }> = {};
    for (const k of MANAGED_ENV_KEYS) {
      const val = process.env[k]?.trim();
      const configured = Boolean(val && val !== 'MY_GEMINI_API_KEY');
      keys[k] = {
        configured,
        masked: configured ? maskSecretValue(val) : '',
      };
    }
    res.json({
      setupCompleted: Boolean(st.keysSetupCompleted),
      envFilePath: getManagedEnvFilePath(),
      telegramConnected: telegramRuntime.active,
      telegramBotUsername: telegramRuntime.username,
      telegramError: telegramRuntime.error,
      keys,
    });
  });

  app.post('/api/keys/save', (req: Request, res: Response) => {
    try {
      const incoming = (req.body?.keys && typeof req.body.keys === 'object' ? req.body.keys : {}) as Record<string, unknown>;
      const clearKeys = Array.isArray(req.body?.clearKeys) ? req.body.clearKeys.map(String) : [];
      const markSetupCompleted = req.body?.markSetupCompleted !== false;

      const updatesToPersist: Partial<Record<ManagedEnvKey, string>> = {};
      let telegramChanged = false;

      for (const k of MANAGED_ENV_KEYS) {
        if (clearKeys.includes(k)) {
          if (k === 'TELEGRAM_BOT_TOKEN' || k === 'TELEGRAM_ALLOWED_CHAT_ID') telegramChanged = true;
          delete process.env[k];
          updatesToPersist[k] = '';
          continue;
        }
        if (typeof incoming[k] === 'string') {
          const clean = incoming[k].replace(/[\r\n]/g, '').trim();
          if (clean.length > 0) {
            if ((k === 'TELEGRAM_BOT_TOKEN' || k === 'TELEGRAM_ALLOWED_CHAT_ID') && process.env[k] !== clean) {
              telegramChanged = true;
            }
            process.env[k] = clean;
            updatesToPersist[k] = clean;
          }
        }
      }

      let savedPath = getManagedEnvFilePath();
      if (Object.keys(updatesToPersist).length > 0) {
        savedPath = persistManagedKeysToEnvFile(updatesToPersist);
        clearLiveModelCache();
      }

      const st = ensureStore();
      if (markSetupCompleted) {
        st.keysSetupCompleted = true;
        saveStore(st);
      }

      // Live hot-reload Telegram Long Polling with ZERO app restart!
      if (telegramChanged) {
        restartTelegramPollingLive();
      }

      res.json({
        ok: true,
        savedCount: Object.keys(updatesToPersist).length,
        savedPath,
        setupCompleted: Boolean(st.keysSetupCompleted),
        telegramRestarted: telegramChanged,
        messageRomanUrdu:
          Object.keys(updatesToPersist).length > 0
            ? 'API Keys save aur LIVE active ho gayi hain! App band ya restart karne ki zaroorat nahi.'
            : 'Setup saved! Aap baad mein kabhi bhi Settings -> API Keys Manager se keys add kar sakte hain.',
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save API keys.',
      });
    }
  });

  // 1d. Listing Media Vault (1 Thumbnail + 4 Mockups + 8-Sec Video before Draft Listing!)
  app.get('/api/media/staging', (_req: Request, res: Response) => {
    const st = ensureStore();
    const bundle = normalizeMediaBundle(st.stagedMedia);
    res.json({
      ok: true,
      bundle,
      summary: countBundleMedia(bundle).summary,
    });
  });

  app.post(
    '/api/media/upload',
    express.raw({ type: '*/*', limit: '105mb' }),
    (req: Request, res: Response) => {
      try {
        const rawSlot = String(req.query.slot || 'mockup').toLowerCase();
        const slot: 'thumbnail' | 'mockup' | 'video' =
          rawSlot === 'thumbnail' ? 'thumbnail' : rawSlot === 'video' ? 'video' : 'mockup';
        const originalName = String(req.query.filename || `${slot}-${Date.now()}`).slice(0, 120);
        const mimeType = String(req.query.mimeType || req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        const durationSec = req.query.durationSec ? Number(req.query.durationSec) : undefined;

        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from([]);
        if (!buf.length) {
          res.status(400).json({ ok: false, error: 'Empty file received. Please pick a valid image or video file.' });
          return;
        }

        if (slot === 'video') {
          if (buf.length > 100 * 1024 * 1024) {
            res.status(413).json({ ok: false, error: 'Etsy video max size 100 MB hai. Chhoti 5–15 sec MP4 video upload karein.' });
            return;
          }
          if (!mimeType.startsWith('video/')) {
            res.status(400).json({ ok: false, error: 'Sirf MP4 / MOV / WebM video file allowed hai.' });
            return;
          }
        } else {
          if (buf.length > 20 * 1024 * 1024) {
            res.status(413).json({ ok: false, error: 'Image max size 20 MB hai.' });
            return;
          }
          if (!mimeType.startsWith('image/')) {
            res.status(400).json({ ok: false, error: 'Sirf JPG / PNG / WebP image file allowed hai.' });
            return;
          }
        }

        const record = saveMediaBufferToVault({
          buffer: buf,
          slot,
          originalName,
          mimeType,
          durationSec: Number.isFinite(durationSec) ? durationSec : undefined,
        });
        const bundle = stageMediaAssetInStore(record);
        res.json({
          ok: true,
          asset: record,
          bundle,
          summary: countBundleMedia(bundle).summary,
        });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Media upload failed.',
        });
      }
    }
  );

  app.delete('/api/media/staging', (req: Request, res: Response) => {
    const st = ensureStore();
    const slot = String(req.query.slot || 'all').toLowerCase();
    const id = String(req.query.id || '').trim();
    const bundle = normalizeMediaBundle(st.stagedMedia);
    if (slot === 'thumbnail') {
      bundle.thumbnail = null;
    } else if (slot === 'video') {
      bundle.video = null;
    } else if (slot === 'mockup' && id) {
      bundle.mockups = bundle.mockups.filter((m) => m.id !== id);
    } else {
      bundle.thumbnail = null;
      bundle.mockups = [];
      bundle.video = null;
    }
    st.stagedMedia = bundle;
    saveStore(st);
    res.json({ ok: true, bundle, summary: countBundleMedia(bundle).summary });
  });

  app.get('/api/media/file/:filename', (req: Request, res: Response) => {
    const safeName = path.basename(String(req.params.filename || ''));
    const fullPath = path.join(MEDIA_DIR, safeName);
    if (!safeName || !fs.existsSync(fullPath)) {
      res.status(404).send('Media file not found');
      return;
    }
    res.sendFile(fullPath);
  });

  // 2. Configuration Readiness Status (booleans only — never exposes secret values)
  app.get('/api/config/status', (req: Request, res: Response) => {
    const inferredOrigin = `${req.protocol}://${req.get('host')}`;
    const envUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL' ? process.env.APP_URL : inferredOrigin;
    const store = ensureStore();
    const activeShop = getActiveLockedShop(store);
    const openAlerts = store.etsyAlerts.filter((a) => !a.resolved).length;
    res.json({
      gemini: isProviderConfigured('gemini'),
      groq: isProviderConfigured('groq'),
      openrouter: isProviderConfigured('openrouter'),
      github: isProviderConfigured('github'),
      mistral: isProviderConfigured('mistral'),
      nvidia: isProviderConfigured('nvidia'),
      cloudflareText: isProviderConfigured('cloudflare'),
      etsyKeystring: Boolean(process.env.ETSY_API_KEYSTRING?.trim()),
      etsyOAuth: Boolean(process.env.ETSY_API_KEYSTRING?.trim() && (process.env.ETSY_REDIRECT_URI?.trim() || envUrl)),
      etsyShopConnected: Boolean(activeShop?.accessToken && activeShop?.shopId),
      etsyShopName: activeShop?.shopName || store.etsyOAuth?.shopName || null,
      etsyLockedShopCount: store.etsyShops.length,
      etsyMaxShops: store.activeLicense?.maxShops || 1,
      etsyActiveAlerts: openAlerts,
      telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
      telegramConnected: telegramRuntime.active,
      telegramBotUsername: telegramRuntime.username,
      telegramError: telegramRuntime.error,
      whatsappCloud: Boolean(process.env.WHATSAPP_ACCESS_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()),
      keyvaultConfigured: Boolean(KEYVAULT_VERIFY_URL),
      bridgeSecretRequired: Boolean(process.env.BRIDGE_WEBHOOK_SECRET?.trim()),
      appUrl: envUrl.replace(/\/$/, ''),
    });
  });

  // Wire persistent PC-disk saved model resolver so every AI call honors user's saved Manual/Selected Model IDs
  setSavedModelResolver((provider) => {
    const st = ensureStore();
    const pref = st.providerModelPrefs?.[provider];
    if (!pref) return undefined;
    if (pref.mode === 'manual') {
      const m = (pref.manualModel || '').trim();
      return m || undefined;
    }
    if (pref.mode && pref.mode !== 'auto') {
      return pref.mode.trim();
    }
    return undefined;
  });

  // 2b. Live Auto-Discovered AI Models Catalog (6-hour cache per provider)
  app.get('/api/ai/models', async (req: Request, res: Response) => {
    try {
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const providers = await getAllProvidersLiveModels(forceRefresh);
      const st = ensureStore();
      res.json({ ok: true, providers, savedPrefs: st.providerModelPrefs || {} });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to fetch AI models.' });
    }
  });

  // 2c. Persistent Per-Provider Model Preferences (Auto Live Fetch OR Manual Model Name + Save)
  app.get('/api/ai/model-prefs', (_req: Request, res: Response) => {
    const st = ensureStore();
    res.json({ ok: true, prefs: st.providerModelPrefs || {} });
  });

  app.post('/api/ai/model-prefs', (req: Request, res: Response) => {
    const st = ensureStore();
    const incoming = req.body?.prefs && typeof req.body.prefs === 'object' ? req.body.prefs : req.body;
    const nextPrefs: Partial<Record<AiProvider, ProviderModelPref>> = { ...(st.providerModelPrefs || {}) };

    if (typeof req.body?.provider === 'string' && isValidAiTextProvider(req.body.provider)) {
      const p = req.body.provider as AiProvider;
      const mode = typeof req.body.mode === 'string' && req.body.mode.trim() ? req.body.mode.trim().slice(0, 140) : 'auto';
      const manualModel = typeof req.body.manualModel === 'string' ? req.body.manualModel.trim().slice(0, 140) : '';
      nextPrefs[p] = { mode, manualModel };
    } else if (incoming && typeof incoming === 'object') {
      for (const [key, val] of Object.entries(incoming as Record<string, unknown>)) {
        if (!isValidAiTextProvider(key) || !val || typeof val !== 'object') continue;
        const v = val as { mode?: unknown; manualModel?: unknown };
        const mode = typeof v.mode === 'string' && v.mode.trim() ? v.mode.trim().slice(0, 140) : 'auto';
        const manualModel = typeof v.manualModel === 'string' ? v.manualModel.trim().slice(0, 140) : '';
        nextPrefs[key as AiProvider] = { mode, manualModel };
      }
    }

    st.providerModelPrefs = nextPrefs;
    saveStore(st);
    res.json({ ok: true, prefs: nextPrefs });
  });

  // 3. Etsy Niche & Tag Research (Etsy API v3 + Live Gemini Web Grounding + 7-Provider Fallback)
  app.post('/api/research/niche', async (req: Request, res: Response) => {
    try {
      const keyword = String(req.body?.keyword || '').trim();
      const mode = (req.body?.mode || 'auto') as 'auto' | 'etsy_api' | 'web_grounding';
      const limit = Number(req.body?.limit || 20);
      const preferredProvider: AiProvider = isValidAiTextProvider(req.body?.provider) ? req.body.provider : 'gemini';
      if (!keyword) {
        res.status(400).json({ error: 'Enter a keyword to research.' });
        return;
      }
      const result = await runEtsyNicheResearch(keyword, mode, limit, preferredProvider);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Research request failed.' });
    }
  });

  // 3b. Trending Snapshots (User's own research history — 60 days, max 500 + 7-day aggregation)
  app.get('/api/research/snapshots', (_req: Request, res: Response) => {
    const store = ensureStore();
    const snapshots = Array.isArray(store.trendingSnapshots) ? store.trendingSnapshots : [];
    const weekCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const weekAgg = new Map<
      string,
      {
        keyword: string;
        runs: number;
        latestScore: number;
        avgPrice: number;
        totalFound: number;
        lastDate: string;
      }
    >();
    for (const snap of snapshots) {
      const ts = Date.parse(snap.date);
      if (!Number.isNaN(ts) && ts < weekCutoff) continue;
      const key = snap.keyword.toLowerCase();
      const existing = weekAgg.get(key);
      if (!existing) {
        weekAgg.set(key, {
          keyword: snap.keyword,
          runs: 1,
          latestScore: snap.opportunityScore,
          avgPrice: snap.avgPrice,
          totalFound: snap.totalFound,
          lastDate: snap.date,
        });
      } else {
        existing.runs += 1;
        if (Date.parse(snap.date) > Date.parse(existing.lastDate)) {
          existing.latestScore = snap.opportunityScore;
          existing.avgPrice = snap.avgPrice;
          existing.totalFound = snap.totalFound;
          existing.lastDate = snap.date;
        }
      }
    }
    const trendingThisWeek = Array.from(weekAgg.values())
      .sort((a, b) => b.latestScore - a.latestScore || b.runs - a.runs)
      .slice(0, 15);
    res.json({ ok: true, snapshots: snapshots.slice(0, 100), trendingThisWeek });
  });

  // 3b2. Live Top-10 Trending Niches (SPEC 1 priority: 1. Etsy API -> 2. Live Web Search -> 3. AI estimate)
  app.post('/api/research/trending', async (req: Request, res: Response) => {
    try {
      const preferredProvider = isValidAiTextProvider(req.body?.provider) ? req.body.provider : 'gemini';
      const year = new Date().getFullYear();

      const parseNichesPayload = (rawText: string) => {
        let parsed = safeJsonParse<unknown>(rawText);
        if (!parsed) {
          const arrStart = rawText.indexOf('[');
          const arrEnd = rawText.lastIndexOf(']');
          if (arrStart >= 0 && arrEnd > arrStart) {
            parsed = safeJsonParse<unknown>(rawText.slice(arrStart, arrEnd + 1));
          }
        }
        const arr = Array.isArray(parsed)
          ? parsed
          : parsed && typeof parsed === 'object' && Array.isArray((parsed as { niches?: unknown[] }).niches)
            ? (parsed as { niches: unknown[] }).niches
            : [];
        return arr
          .filter((n): n is Record<string, unknown> => Boolean(n && typeof n === 'object' && typeof (n as { niche?: unknown }).niche === 'string' && String((n as { niche?: unknown }).niche).trim()))
          .slice(0, 10)
          .map((n) => ({
            niche: String(n.niche).trim(),
            reason: String(n.reason || '').trim().slice(0, 140),
            estimatedDemand: String(n.estimatedDemand || 'Medium').trim(),
            priceRange: String(n.priceRange || '').trim(),
          }));
      };

      // Priority 1: Official Etsy Open API v3 live active listings scan (when ETSY_API_KEYSTRING is configured)
      const etsyHeaders = getEtsyHeaders();
      if (etsyHeaders) {
        try {
          const seedBuckets = ['personalized gift', 'digital download printable', 'handmade home decor', 'custom jewelry'];
          const bucketResults: Array<{ niche: string; reason: string; estimatedDemand: string; priceRange: string }> = [];
          const seenNiche = new Set<string>();

          for (const q of seedBuckets) {
            const url = `https://openapi.etsy.com/v3/application/listings/active?keywords=${encodeURIComponent(q)}&limit=12&sort_on=score&sort_order=desc`;
            const resp = await fetch(url, { headers: etsyHeaders });
            if (!resp.ok) continue;
            const data = (await resp.json()) as {
              results?: Array<{
                title?: string;
                tags?: string[];
                num_favorers?: number;
                views?: number;
                price?: { amount?: number; divisor?: number };
              }>;
            };
            const items = Array.isArray(data.results) ? data.results : [];
            const tagStats = new Map<string, { count: number; favs: number; prices: number[] }>();
            for (const item of items) {
              const price = item.price?.amount && item.price?.divisor ? item.price.amount / item.price.divisor : 0;
              const favs = Number(item.num_favorers || 0);
              for (const rawTag of (item.tags || []).slice(0, 6)) {
                const t = rawTag.trim().toLowerCase();
                if (t.length < 4 || t.length > 28) continue;
                const cur = tagStats.get(t) || { count: 0, favs: 0, prices: [] };
                cur.count += 1;
                cur.favs += favs;
                if (price > 0) cur.prices.push(price);
                tagStats.set(t, cur);
              }
            }
            const topTags = Array.from(tagStats.entries())
              .sort((a, b) => b[1].favs - a[1].favs || b[1].count - a[1].count)
              .slice(0, 3);
            for (const [tag, stat] of topTags) {
              if (seenNiche.has(tag) || bucketResults.length >= 10) continue;
              seenNiche.add(tag);
              const minP = stat.prices.length ? Math.min(...stat.prices) : 12;
              const maxP = stat.prices.length ? Math.max(...stat.prices) : 45;
              const avgFavs = Math.round(stat.favs / Math.max(1, stat.count));
              bucketResults.push({
                niche: tag.replace(/\b\w/g, (c) => c.toUpperCase()),
                reason: `${stat.count} live Etsy hits · avg ${avgFavs} favs in ${q}`,
                estimatedDemand: avgFavs >= 200 ? 'Very High' : avgFavs >= 60 ? 'High' : 'Medium',
                priceRange: `$${Math.max(1, Math.round(minP))} - $${Math.max(5, Math.round(maxP))}`,
              });
            }
          }

          if (bucketResults.length >= 4) {
            res.json({
              ok: true,
              source: 'etsy_api',
              sourceLabel: 'Etsy API (live)',
              providerUsed: 'etsy_api',
              modelUsed: 'etsy-v3-active',
              niches: bucketResults.slice(0, 10),
            });
            return;
          }
        } catch {
          // Fall through to Priority 2 (Live Web Search)
        }
      }

      const trendingPrompt =
        'List the current top 10 trending product niches to sell on Etsy in ' +
        year +
        '. Mix digital + physical goods. Reply ONLY as a valid JSON array of exactly 10 objects: [{"niche":"...","reason":"... (max 12 words)","estimatedDemand":"Very High|High|Medium|Low","priceRange":"$X - $Y"}]. No extra text.';

      // Priority 2: Gemini Live Google Search Grounding (when Gemini is configured)
      if (preferredProvider === 'gemini' && isProviderConfigured('gemini')) {
        const resG = await generateGeminiResearchWithFallback(trendingPrompt, 'gemini');
        const niches = parseNichesPayload(resG.response.text || '');
        if (niches.length > 0) {
          res.json({
            ok: true,
            source: resG.usedSearch ? 'web_grounding' : 'ai_estimate',
            sourceLabel: resG.usedSearch ? 'Live Web Search (grounded)' : 'AI Market Estimate (live)',
            providerUsed: resG.provider,
            modelUsed: resG.model,
            niches,
          });
          return;
        }
      }

      // Priority 3: 7-Provider AI Market Estimate
      const out = await runAiWithAutoFallback({
        preferredProvider,
        systemPrompt: 'You are an Etsy market analyst. Reply with ONLY valid JSON, no markdown fences, no extra text.',
        userPrompt: trendingPrompt,
      });
      const niches = parseNichesPayload(out.text || '');
      if (!niches.length) throw new Error('Trending list samajh nahi ayi. Dobara try karein.');
      res.json({
        ok: true,
        source: 'ai_estimate',
        sourceLabel: 'AI Market Estimate (live)',
        providerUsed: out.provider,
        modelUsed: out.model,
        niches,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Trending list nahi mil saki.' });
    }
  });

  // 3c. Manual Watchlist & Alerts (max 40 items — manual Check only, zero background scraping)
  app.get('/api/watchlist', (_req: Request, res: Response) => {
    const store = ensureStore();
    res.json({
      ok: true,
      items: Array.isArray(store.watchlist) ? store.watchlist : [],
      alerts: Array.isArray(store.watchlistAlerts) ? store.watchlistAlerts.slice(0, 50) : [],
    });
  });

  app.post('/api/watchlist', (req: Request, res: Response) => {
    const type: 'keyword' | 'shop' = req.body?.type === 'shop' ? 'shop' : 'keyword';
    const target = String(req.body?.target || '').trim();
    if (!target) {
      res.status(400).json({ error: 'Enter a keyword or shop name to watch.' });
      return;
    }
    const store = ensureStore();
    const list = Array.isArray(store.watchlist) ? store.watchlist : [];
    if (list.length >= 40) {
      res.status(400).json({ error: 'Watchlist max limit (40 items) reached. Remove an older item first.' });
      return;
    }
    const existing = list.find((w) => w.type === type && w.target.toLowerCase() === target.toLowerCase());
    if (existing) {
      res.json({ ok: true, item: existing, items: list, duplicate: true });
      return;
    }
    const item: WatchlistItem = {
      id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      target,
      addedAt: new Date().toISOString(),
    };
    store.watchlist = [item, ...list].slice(0, 40);
    saveStore(store);
    res.json({ ok: true, item, items: store.watchlist });
  });

  app.delete('/api/watchlist/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const store = ensureStore();
    store.watchlist = (store.watchlist || []).filter((w) => w.id !== id);
    saveStore(store);
    res.json({ ok: true, items: store.watchlist });
  });

  app.post('/api/watchlist/alerts/read', (_req: Request, res: Response) => {
    const store = ensureStore();
    for (const a of store.watchlistAlerts || []) {
      a.read = true;
    }
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/watchlist/check', async (req: Request, res: Response) => {
    try {
      const targetId = req.body?.id ? String(req.body.id).trim() : '';
      const store = ensureStore();
      const allItems = Array.isArray(store.watchlist) ? store.watchlist : [];
      const toCheck = targetId ? allItems.filter((w) => w.id === targetId) : allItems.slice(0, 10);
      if (!toCheck.length) {
        res.status(400).json({ error: 'No watchlist items found to check.' });
        return;
      }

      const newAlerts: WatchlistAlert[] = [];
      for (const item of toCheck) {
        try {
          if (item.type === 'keyword') {
            const research = await runEtsyNicheResearch(item.target, 'auto', 15);
            const score = computeOpportunityScore(
              research.totalFound,
              research.avgPrice,
              research.avgFavorites
            );
            const prevPrice = item.lastAvgPrice;
            const prevScore = item.lastOpportunityScore;

            if (typeof prevPrice === 'number' && prevPrice > 0 && research.avgPrice > 0) {
              const pct = ((research.avgPrice - prevPrice) / prevPrice) * 100;
              if (Math.abs(pct) >= 15) {
                const msg = `Avg price moved ${pct > 0 ? '+' : ''}${pct.toFixed(1)}% ($${prevPrice.toFixed(2)} -> $${research.avgPrice.toFixed(2)})`;
                newAlerts.push({
                  id: `wla-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  watchlistId: item.id,
                  type: 'keyword',
                  target: item.target,
                  message: msg,
                  createdAt: new Date().toISOString(),
                  read: false,
                });
              }
            }
            if (typeof prevScore === 'number' && score - prevScore >= 10) {
              const msg = `Opportunity score jumped +${score - prevScore} (${prevScore} -> ${score})`;
              newAlerts.push({
                id: `wla-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                watchlistId: item.id,
                type: 'keyword',
                target: item.target,
                message: msg,
                createdAt: new Date().toISOString(),
                read: false,
              });
            }

            item.lastAvgPrice = research.avgPrice;
            item.lastOpportunityScore = score;
            item.lastTotalFound = research.totalFound;
            item.lastSource = research.source;
            item.lastCheckedAt = new Date().toISOString();
          } else {
            const shopRes = await runShopAnalysis(item.target);
            const salesSignal =
              shopRes.salesCount ?? shopRes.estimatedSales ?? (shopRes.reviewCount ? shopRes.reviewCount * 7 : null);
            const prevSignal = item.lastSalesSignal;
            if (typeof prevSignal === 'number' && prevSignal > 0 && typeof salesSignal === 'number' && salesSignal > 0) {
              const pct = ((salesSignal - prevSignal) / prevSignal) * 100;
              if (Math.abs(pct) >= 15) {
                const msg = `Shop sales signal moved ${pct > 0 ? '+' : ''}${pct.toFixed(1)}% (${prevSignal.toLocaleString()} -> ${salesSignal.toLocaleString()})`;
                newAlerts.push({
                  id: `wla-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  watchlistId: item.id,
                  type: 'shop',
                  target: item.target,
                  message: msg,
                  createdAt: new Date().toISOString(),
                  read: false,
                });
              }
            }
            item.lastSalesSignal = salesSignal;
            item.lastSource = shopRes.source;
            item.lastCheckedAt = new Date().toISOString();
          }
        } catch {
          // Continue checking remaining items
        }
      }

      const freshStore = ensureStore();
      // Merge updated items back cleanly
      const updatedMap = new Map(toCheck.map((i) => [i.id, i]));
      freshStore.watchlist = (freshStore.watchlist || []).map((w) => updatedMap.get(w.id) || w);
      if (newAlerts.length > 0) {
        freshStore.watchlistAlerts = [...newAlerts, ...(freshStore.watchlistAlerts || [])].slice(0, 80);
      }
      saveStore(freshStore);

      if (newAlerts.length > 0) {
        const alertMsg = [
          '[PAPPU ONLY ETSY — WATCHLIST ALERT]',
          ...newAlerts.map((a) => `• [${a.type.toUpperCase()}] ${a.target}: ${a.message}`),
        ].join('\n');
        await broadcastPlainAlertToUserChannels(alertMsg);
      }

      res.json({
        ok: true,
        checkedCount: toCheck.length,
        newAlerts,
        items: freshStore.watchlist,
        alerts: (freshStore.watchlistAlerts || []).slice(0, 50),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Watchlist check failed.' });
    }
  });

  // 4. Competitor Shop Spy
  app.post('/api/research/shop', async (req: Request, res: Response) => {
    try {
      const shopName = String(req.body?.shopName || '').trim();
      const preferredProvider: AiProvider = isValidAiTextProvider(req.body?.provider) ? req.body.provider : 'gemini';
      if (!shopName) {
        res.status(400).json({ error: 'Enter an Etsy shop name.' });
        return;
      }
      const result = await runShopAnalysis(shopName, preferredProvider);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Shop analysis failed.' });
    }
  });

  // 4b. PHASE 2: Competitor Listing lookup (Etsy API single listing -> AI web estimate -> manual)
  app.post('/api/research/listing', async (req: Request, res: Response) => {
    try {
      const url = String(req.body?.url || '').trim();
      const directId = String(req.body?.listingId || '').trim();
      const preferredProvider: AiProvider = isValidAiTextProvider(req.body?.provider) ? req.body.provider : 'gemini';
      const idMatch = url.match(/listing\/(\d+)/i) || directId.match(/(\d{6,})/);
      const listingId = idMatch ? idMatch[1] : '';
      if (!listingId) {
        res.status(400).json({
          error: 'Could not find an Etsy listing ID in that URL. Paste a full etsy.com/listing/... link, or use manual entry below.',
        });
        return;
      }
      const etsyHeaders = getEtsyHeaders();
      if (etsyHeaders) {
        try {
          const lResp = await fetch(`https://openapi.etsy.com/v3/application/listings/${listingId}`, {
            headers: etsyHeaders,
          });
          if (lResp.ok) {
            const r = (await lResp.json()) as {
              listing_id: number;
              title?: string;
              price?: { amount?: number; divisor?: number; currency_code?: string };
              num_favorers?: number;
              views?: number;
              tags?: string[];
              url?: string;
              shop_id?: number;
              is_digital?: boolean;
              listing_type?: string;
              creation_timestamp?: number;
              original_creation_timestamp?: number;
            };
            let shopName = r.shop_id ? `Shop #${r.shop_id}` : 'Etsy Seller';
            try {
              if (r.shop_id) {
                const sResp = await fetch(`https://openapi.etsy.com/v3/application/shops/${r.shop_id}`, {
                  headers: etsyHeaders,
                });
                if (sResp.ok) {
                  const sJson = (await sResp.json()) as { shop_name?: string };
                  if (sJson.shop_name) shopName = sJson.shop_name;
                }
              }
            } catch {
              // Keep numeric fallback shop name
            }
            const divisor = r.price?.divisor || 100;
            const favs = Number(r.num_favorers || 0);
            res.json({
              listing: {
                id: String(r.listing_id),
                title: r.title || 'Untitled Etsy Listing',
                price: r.price?.amount ? Number((r.price.amount / divisor).toFixed(2)) : 0,
                currency: r.price?.currency_code || 'USD',
                favorites: favs,
                views: Number(r.views || 0),
                tags: Array.isArray(r.tags) ? r.tags : [],
                shopName,
                url: r.url || url || `https://www.etsy.com/listing/${listingId}`,
              },
              source: 'etsy_api',
            });
            return;
          }
        } catch {
          // Fall through to AI estimate below
        }
      }
      // Gemini Live Search fallback (labeled estimate — never exact)
      try {
        const pageUrl = url || `https://www.etsy.com/listing/${listingId}`;
        const prompt = `Find the public Etsy listing at this URL: ${pageUrl}\nReturn ONLY a valid JSON object (no markdown commentary) with this exact structure:\n{"title": string, "shopName": string, "price": number, "currency": "USD", "favorites": number, "views": number, "tags": ["up to 13 real tags, each <= 20 chars"], "url": "${pageUrl}"}\nUse values visible on the page; use 0 for numbers you cannot verify and an empty array for unknown tags. Never invent reviews or sales figures.`;
        const { response, usedSearch, model, provider } = await generateGeminiResearchWithFallback(
          prompt,
          preferredProvider
        );
        const parsed = safeJsonParse<{
          title?: string;
          shopName?: string;
          price?: number;
          currency?: string;
          favorites?: number;
          views?: number;
          tags?: string[];
          url?: string;
        }>(response.text || '');
        if (parsed && parsed.title) {
          res.json({
            listing: {
              id: listingId,
              title: parsed.title,
              shopName: parsed.shopName || 'Etsy Seller',
              price: Number(parsed.price || 0),
              currency: parsed.currency || 'USD',
              favorites: Number(parsed.favorites || 0),
              views: Number(parsed.views || 0),
              tags: Array.isArray(parsed.tags) ? parsed.tags.map(normalizeTag).filter(Boolean) : [],
              url: parsed.url || pageUrl,
            },
            source: 'web_grounding',
            usedLiveWebSearch: usedSearch,
            aiProviderUsed: provider,
            aiModelUsed: model,
          });
          return;
        }
      } catch {
        // Fall through to manual hint below
      }
      res.json({
        needsManual: true,
        listingId,
        message:
          'Auto-load unavailable (no Etsy API key, or the listing is not publicly reachable). Use manual entry below — paste title, price and tags from the Etsy page.',
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Listing lookup failed.' });
    }
  });

  // 4c. PHASE 2: AI Review Insights (pasted reviews -> praise / complaints / improvements)
  app.post('/api/research/review-insights', async (req: Request, res: Response) => {
    try {
      const reviews = String(req.body?.reviews || '').slice(0, 12000).trim();
      const context = String(req.body?.context || '').trim().slice(0, 200);
      const preferredProvider: AiProvider = isValidAiTextProvider(req.body?.provider) ? req.body.provider : 'gemini';
      if (reviews.length < 20) {
        res.status(400).json({ error: 'Paste at least 2–3 reviews first.' });
        return;
      }
      // Offline keyword-frequency heuristic (always available, zero API cost)
      const buildHeuristic = () => {
        const sentences = reviews
          .split(/[\n.!?]+/)
          .map((s) => s.trim())
          .filter((s) => s.length > 12)
          .slice(0, 200);
        const praiseWords = ['love', 'loved', 'great', 'perfect', 'beautiful', 'amazing', 'excellent', 'fast', 'quick', 'quality', 'gorgeous', 'stunning', 'easy', 'highly recommend', 'exactly', 'wonderful', 'fantastic', 'happy', 'pleased'];
        const complaintWords = ['late', 'slow', 'broken', 'damaged', 'poor', 'disappoint', 'wrong', 'missing', 'never arrived', 'bad', 'cheap', 'small', 'different', 'issue', 'problem', 'refund', 'return', 'not as', 'flimsy'];
        const praise: string[] = [];
        const complaints: string[] = [];
        for (const s of sentences) {
          const low = s.toLowerCase();
          if (complaintWords.some((w) => low.includes(w))) {
            if (complaints.length < 8) complaints.push(s.length > 140 ? s.slice(0, 140) + '…' : s);
          } else if (praiseWords.some((w) => low.includes(w))) {
            if (praise.length < 8) praise.push(s.length > 140 ? s.slice(0, 140) + '…' : s);
          }
        }
        const freq = new Map<string, number>();
        for (const s of sentences) {
          for (const w of s.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/)) {
            if (w.length >= 5 && !['about', 'their', 'there', 'would', 'which', 'these', 'those', 'with', 'from', 'have', 'this', 'that', 'item', 'order', 'etsy'].includes(w)) {
              freq.set(w, (freq.get(w) || 0) + 1);
            }
          }
        }
        const topWords = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([w]) => w);
        const improvements: string[] = [];
        if (complaints.length > 0) improvements.push(`Fix the most repeated complaint first: "${complaints[0].slice(0, 80)}".`);
        if (topWords.length > 0) improvements.push(`Buyers repeat these words: ${topWords.join(', ')} — use them in the title and first image.`);
        improvements.push('Add an unboxing photo and a size-chart image — "different than expected" reviews drop fast.');
        if (praise.length > 0) improvements.push(`Quote your strength ("${praise[0].slice(0, 70)}") in the first 2 lines of the description.`);
        return {
          summary: `${sentences.length} review lines scanned (offline analysis): ${praise.length} praise signals, ${complaints.length} complaint signals.`,
          praise: praise.slice(0, 6),
          complaints: complaints.slice(0, 5),
          improvements: improvements.slice(0, 4),
        };
      };
      // AI structuring when a provider is configured
      try {
        const prompt = `Analyze these Etsy product reviews${context ? ` for "${context}"` : ''} and return ONLY a valid JSON object (no markdown commentary) with this exact structure:\n{"summary": "2-sentence overview", "praise": ["3 to 6 short common-praise points"], "complaints": ["0 to 5 short common-complaint points"], "improvements": ["2 to 5 concrete actions the seller should take"]}\nREVIEWS:\n${reviews}`;
        const { response, model, provider } = await generateGeminiResearchWithFallback(prompt, preferredProvider);
        const parsed = safeJsonParse<{
          summary?: string;
          praise?: string[];
          complaints?: string[];
          improvements?: string[];
        }>(response.text || '');
        if (parsed && (parsed.summary || (parsed.praise && parsed.praise.length) || (parsed.complaints && parsed.complaints.length))) {
          res.json({
            summary: parsed.summary || 'AI review analysis complete.',
            praise: Array.isArray(parsed.praise) ? parsed.praise.map(String).slice(0, 8) : [],
            complaints: Array.isArray(parsed.complaints) ? parsed.complaints.map(String).slice(0, 8) : [],
            improvements: Array.isArray(parsed.improvements) ? parsed.improvements.map(String).slice(0, 8) : [],
            source: 'ai',
            aiProviderUsed: provider,
            aiModelUsed: model,
          });
          return;
        }
      } catch {
        // Fall through to heuristic below
      }
      const h = buildHeuristic();
      res.json({ ...h, source: 'heuristic', note: 'AI unavailable — offline keyword-frequency analysis shown.' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Review analysis failed.' });
    }
  });

  // 4d. PHASE 3: AI Brand Builder (names, tagline, palette, style guide)
  app.post('/api/brand/generate', async (req: Request, res: Response) => {
    try {
      const niche = String(req.body?.niche || '').trim().slice(0, 120);
      const vibe = String(req.body?.vibe || 'Minimalist').trim().slice(0, 40) || 'Minimalist';
      const buyer = String(req.body?.buyer || '').trim().slice(0, 120);
      const preferredProvider: AiProvider = isValidAiTextProvider(req.body?.provider) ? req.body.provider : 'gemini';
      if (!niche) {
        res.status(400).json({ error: 'Apni niche likhein (e.g. soy candles).' });
        return;
      }
      const VIBE_PALETTES: Record<string, Array<{ name: string; hex: string }>> = {
        minimalist: [
          { name: 'Warm White', hex: '#FAF7F2' },
          { name: 'Oat Beige', hex: '#E8DFD3' },
          { name: 'Stone', hex: '#A8A29E' },
          { name: 'Charcoal', hex: '#292524' },
          { name: 'Clay Accent', hex: '#C4704F' },
        ],
        boho: [
          { name: 'Cream', hex: '#F5EFE6' },
          { name: 'Terracotta', hex: '#C67B5C' },
          { name: 'Sage', hex: '#9CAF88' },
          { name: 'Sand', hex: '#D9BE8C' },
          { name: 'Espresso', hex: '#4E342E' },
        ],
        luxury: [
          { name: 'Ivory', hex: '#FFFFF0' },
          { name: 'Champagne Gold', hex: '#D4AF37' },
          { name: 'Noir', hex: '#0A0A0A' },
          { name: 'Taupe', hex: '#8B7D6B' },
          { name: 'Blush', hex: '#E8C4C4' },
        ],
        playful: [
          { name: 'Coral Pop', hex: '#FF6F61' },
          { name: 'Teal', hex: '#2AA5A0' },
          { name: 'Sunny', hex: '#FFC93C' },
          { name: 'Cloud', hex: '#F6F6F6' },
          { name: 'Berry', hex: '#6C3483' },
        ],
        vintage: [
          { name: 'Mustard', hex: '#D9A441' },
          { name: 'Burgundy', hex: '#722F37' },
          { name: 'Faded Denim', hex: '#6B7B8A' },
          { name: 'Parchment', hex: '#EFE6D5' },
          { name: 'Walnut', hex: '#5C4033' },
        ],
        modern: [
          { name: 'Navy', hex: '#1B2A4A' },
          { name: 'Electric Blue', hex: '#2563EB' },
          { name: 'Light Gray', hex: '#E5E7EB' },
          { name: 'White', hex: '#FFFFFF' },
          { name: 'Lime Accent', hex: '#A3E635' },
        ],
      };
      const vibeKey = vibe.toLowerCase();
      const paletteKey = Object.keys(VIBE_PALETTES).find((k) => vibeKey.includes(k)) || 'minimalist';
      const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
      const titleNiche = cap(niche);
      const heuristic = {
        names: [
          `${titleNiche} & Co.`,
          `The ${titleNiche} Studio`,
          `${titleNiche} Nest`,
          `Luxe ${titleNiche}`,
          `Little ${titleNiche} Co.`,
          `${titleNiche} Haus`,
        ],
        tagline: `Handmade ${niche} crafted for ${buyer || 'thoughtful gifters'} — small-batch, gift-ready, made to love.`,
        palette: VIBE_PALETTES[paletteKey],
        styleGuide: [
          `Photography: bright natural light, ${vibe.toLowerCase()} props, 1 hero + lifestyle + scale + packaging shots.`,
          `Titles always start with "${niche}" + top buyer word (personalized, gift, handmade).`,
          `Tags: reuse the same 5 core ${niche} tags across listings for shop cohesion.`,
          `Packaging: thank-you card in brand palette + care instructions = 5-star reviews.`,
          `Banner + icon use the same accent color so the shop looks like one brand.`,
          buyer ? `Speak to ${buyer} in descriptions (their occasion, their words).` : 'Name the buyer occasion in line 1 of every description.',
        ],
      };
      try {
        const prompt = `Create a compact Etsy shop brand kit for a ${vibe} shop selling "${niche}"${buyer ? ` to ${buyer}` : ''}. Return ONLY a valid JSON object (no markdown commentary) with this exact structure:\n{"names": ["4 to 6 short memorable shop names"], "tagline": "1 sentence under 90 chars", "palette": [{"name": "color name", "hex": "#RRGGBB"} — exactly 5 colors fitting ${vibe} style], "styleGuide": ["5 to 7 short actionable branding rules"]}`;
        const { response, model, provider } = await generateGeminiResearchWithFallback(prompt, preferredProvider);
        const parsed = safeJsonParse<{
          names?: string[];
          tagline?: string;
          palette?: Array<{ name?: string; hex?: string }>;
          styleGuide?: string[];
        }>(response.text || '');
        const hexOk = (h: string) => /^#[0-9A-Fa-f]{6}$/.test(h.trim());
        if (parsed && Array.isArray(parsed.names) && parsed.names.length >= 3) {
          res.json({
            names: parsed.names.map(String).slice(0, 6),
            tagline: String(parsed.tagline || heuristic.tagline).slice(0, 140),
            palette: (Array.isArray(parsed.palette) ? parsed.palette : [])
              .filter((p) => p && hexOk(String(p.hex || '')))
              .slice(0, 5)
              .map((p) => ({ name: String(p.name || 'Tone'), hex: String(p.hex).toUpperCase() })),
            styleGuide: (Array.isArray(parsed.styleGuide) ? parsed.styleGuide : []).map(String).slice(0, 7),
            source: 'ai',
            aiProviderUsed: provider,
            aiModelUsed: model,
          });
          return;
        }
      } catch {
        // Fall through to heuristic below
      }
      res.json({ ...heuristic, source: 'heuristic', note: 'AI unavailable — offline brand kit shown.' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Brand generation failed.' });
    }
  });

  // 4e. PHASE 3: Connected Shop Revenue/Fees Report (OAuth receipts + payment ledger)
  app.post('/api/shop/report', async (req: Request, res: Response) => {
    try {
      const store = ensureStore();
      const shop = getActiveLockedShop(store);
      if (!shop || !shop.accessToken) {
        res.json({ connected: false, message: 'Connect Etsy Shop in Settings to view live revenue/fees.' });
        return;
      }
      const dayStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const today = new Date();
      const defTo = dayStr(today);
      const past = new Date(today.getTime() - 29 * 24 * 60 * 60 * 1000);
      const defFrom = dayStr(past);
      const fromStr = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.from || '')) ? String(req.body.from) : defFrom;
      const toStr = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.to || '')) ? String(req.body.to) : defTo;
      const fromSec = Math.floor(new Date(`${fromStr}T00:00:00`).getTime() / 1000);
      const toSec = Math.floor(new Date(`${toStr}T23:59:59`).getTime() / 1000);
      if (!Number.isFinite(fromSec) || !Number.isFinite(toSec) || fromSec > toSec || toSec - fromSec > 366 * 86400) {
        res.status(400).json({ error: 'Invalid date range (max 12 months, from must be before to).' });
        return;
      }
      const etsyHeaders = getEtsyHeaders() || {};
      const buildInit = (token: string): RequestInit => ({
        method: 'GET',
        headers: { ...etsyHeaders, Authorization: `Bearer ${token}` },
      });
      const money = (m: { amount?: number; divisor?: number } | null | undefined) =>
        m && typeof m.amount === 'number' ? m.amount / (m.divisor || 100) : 0;

      // --- Receipts (paginated, capped for quota safety) ---
      type ReceiptRow = {
        receipt_id?: number;
        created_timestamp?: number;
        currency_code?: string;
        grandtotal?: { amount?: number; divisor?: number; currency_code?: string };
        subtotal?: { amount?: number; divisor?: number };
        total_tax_cost?: { amount?: number; divisor?: number };
        total_shipping_cost?: { amount?: number; divisor?: number };
        discount_amt?: { amount?: number; divisor?: number };
        total_vat_cost?: { amount?: number; divisor?: number };
      };
      const receipts: ReceiptRow[] = [];
      let capped = false;
      for (let offset = 0; offset < 500; offset += 100) {
        const u = `https://openapi.etsy.com/v3/application/shops/${shop.shopId}/receipts?min_created=${fromSec}&max_created=${toSec}&limit=100&offset=${offset}&sort_on=created&sort_order=asc`;
        const { resp: rResp, refreshError } = await fetchEtsyAuthorized(shop, u, buildInit);
        const raw = await rResp.text();
        const parsed = safeJsonParse<{ results?: ReceiptRow[]; error?: string; error_description?: string }>(raw);
        if (!rResp.ok) {
          const msg = refreshError || parsed?.error_description || parsed?.error || raw.slice(0, 240) || `HTTP ${rResp.status}`;
          res.status(rResp.status === 401 || rResp.status === 403 ? 401 : 500).json({
            connected: false,
            error: `Etsy receipts unreadable (${msg}). Settings -> Connect Etsy Account se dobara login karein.`,
          });
          return;
        }
        const batch = Array.isArray(parsed?.results) ? parsed!.results! : [];
        receipts.push(...batch);
        if (batch.length < 100) break;
        if (offset + 100 >= 500) capped = true;
      }

      let currency = 'USD';
      const daily = new Map<string, { orders: number; gross: number; fees: number }>();
      let gross = 0;
      let shipping = 0;
      let tax = 0;
      let discount = 0;
      for (const r of receipts) {
        const g = money(r.grandtotal);
        gross += g;
        shipping += money(r.total_shipping_cost);
        tax += money(r.total_tax_cost) + money(r.total_vat_cost);
        discount += money(r.discount_amt);
        const cur = r.grandtotal?.currency_code || r.currency_code;
        if (cur) currency = cur;
        const d = new Date((Number(r.created_timestamp) || toSec) * 1000);
        const key = dayStr(d);
        const row = daily.get(key) || { orders: 0, gross: 0, fees: 0 };
        row.orders += 1;
        row.gross += g;
        daily.set(key, row);
      }

      // --- Payment ledger fees (real Etsy fees; estimate fallback) ---
      let fees = 0;
      let ledgerOk = false;
      try {
        for (let offset = 0; offset < 500; offset += 100) {
          const u = `https://openapi.etsy.com/v3/application/shops/${shop.shopId}/payment-account/ledger-entries?min_created=${fromSec}&max_created=${toSec}&limit=100&offset=${offset}`;
          const { resp: lResp } = await fetchEtsyAuthorized(shop, u, buildInit);
          if (!lResp.ok) break;
          const lRaw = await lResp.text();
          const lParsed = safeJsonParse<{
            results?: Array<{
              amount?: { amount?: number; divisor?: number };
              description?: string;
              create_timestamp?: number;
            }>;
          }>(lRaw);
          const entries = Array.isArray(lParsed?.results) ? lParsed!.results! : [];
          let matchedAny = false;
          for (const en of entries) {
            const amt = money(en.amount);
            const desc = String(en.description || '');
            // Real Etsy fee debits only (skip payouts, deposits, taxes, shipping labels)
            if (amt < 0 && /fee|commission|processing/i.test(desc) && !/payout|deposit|withdraw|transfer|tax|shipping label/i.test(desc)) {
              fees += -amt;
              matchedAny = true;
              const d = new Date((Number(en.create_timestamp) || toSec) * 1000);
              const key = dayStr(d);
              const row = daily.get(key) || { orders: 0, gross: 0, fees: 0 };
              row.fees += -amt;
              daily.set(key, row);
            }
          }
          if (matchedAny) ledgerOk = true;
          if (entries.length < 100) break;
        }
      } catch {
        // Fall through to estimate below
      }
      let feesEstimated = false;
      if (!ledgerOk) {
        fees = receipts.length * 0.2 + gross * 0.095;
        feesEstimated = true;
        for (const [key, row] of daily) {
          row.fees = row.orders * 0.2 + row.gross * 0.095;
          daily.set(key, row);
        }
      }

      const net = gross - fees;
      const dailyRows = Array.from(daily.entries())
        .sort((a, b) => (a[0] < b[0] ? -1 : 1))
        .map(([date, r]) => ({ date, orders: r.orders, gross: Number(r.gross.toFixed(2)), fees: Number(r.fees.toFixed(2)), net: Number((r.gross - r.fees).toFixed(2)) }));

      res.json({
        connected: true,
        shopName: shop.shopName,
        currency,
        from: fromStr,
        to: toStr,
        summary: {
          orders: receipts.length,
          gross: Number(gross.toFixed(2)),
          shipping: Number(shipping.toFixed(2)),
          tax: Number(tax.toFixed(2)),
          discount: Number(discount.toFixed(2)),
          fees: Number(fees.toFixed(2)),
          feesEstimated,
          net: Number(net.toFixed(2)),
        },
        daily: dailyRows,
        receiptsFetched: receipts.length,
        ledgerOk,
        capped,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Shop report failed.' });
    }
  });

  // 5. Chrome Extension Human-Speed Bridge Ingest
  app.get('/api/bridge/items', (_req: Request, res: Response) => {
    const store = ensureStore();
    res.json({ items: store.bridgeItems });
  });

  app.post('/api/bridge/ingest', (req: Request, res: Response) => {
    const requiredSecret = process.env.BRIDGE_WEBHOOK_SECRET?.trim();
    if (requiredSecret && req.headers['x-bridge-secret'] !== requiredSecret) {
      res.status(401).json({ error: 'Invalid x-bridge-secret header.' });
      return;
    }

    const incoming = Array.isArray(req.body?.items) ? req.body.items : req.body?.item ? [req.body.item] : [];
    if (!incoming.length) {
      res.status(400).json({ error: 'No items provided.' });
      return;
    }

    const store = ensureStore();
    const normalized: EtsyMarketListing[] = incoming.map((raw: Record<string, unknown>, idx: number) => ({
      id: String(raw.id || `bridge-${Date.now()}-${idx}`),
      title: String(raw.title || 'Captured Etsy Listing').trim(),
      price: Number(raw.price || 0),
      currency: String(raw.currency || 'USD'),
      favorites: Number(raw.favorites || 0),
      views: Number(raw.views || 0),
      tags: Array.isArray(raw.tags) ? raw.tags.map((t) => normalizeTag(String(t))).filter(Boolean) : [],
      shopName: String(raw.shopName || 'Captured Shop'),
      url: String(raw.url || 'https://www.etsy.com'),
      source: 'chrome_bridge',
      badges: Array.isArray(raw.badges) ? raw.badges.map(String) : [],
      inCarts: raw.inCarts ? String(raw.inCarts) : undefined,
      capturedAt: new Date().toISOString(),
      isDigital: null,
      estSales: computeEstimatedListingSales(Number(raw.favorites || 0)),
    }));

    const existingUrls = new Set(store.bridgeItems.map((i) => i.url));
    const uniqueNew = normalized.filter((n) => !existingUrls.has(n.url));
    store.bridgeItems = [...uniqueNew, ...store.bridgeItems].slice(0, 150);
    saveStore(store);

    res.json({ ok: true, added: uniqueNew.length, total: store.bridgeItems.length });
  });

  app.delete('/api/bridge/items', (_req: Request, res: Response) => {
    const store = ensureStore();
    store.bridgeItems = [];
    saveStore(store);
    res.json({ ok: true });
  });

  // 6. Multi-AI SEO Listing Generator (All 7 Free AI Providers + Automatic Fallback)
  app.post('/api/ai/listing', async (req: Request, res: Response) => {
    try {
      const productIdea = String(req.body?.productIdea || '').trim();
      const productType = String(req.body?.productType || 'Physical Product').trim();
      const targetAudience = String(req.body?.targetAudience || '').trim();
      const seedTags = Array.isArray(req.body?.seedTags) ? req.body.seedTags.map(String) : [];
      const avgMarketPrice = req.body?.avgMarketPrice ? Number(req.body.avgMarketPrice) : undefined;
      const rawProvider = String(req.body?.provider || 'gemini').trim().toLowerCase();
      const provider: AiProvider = isValidAiTextProvider(rawProvider) ? rawProvider : 'gemini';
      const model = String(req.body?.model || '').trim();

      if (!productIdea) {
        res.status(400).json({ error: 'Provide a product idea or keyword.' });
        return;
      }

      const listing = await generateEtsyListing({
        productIdea,
        productType,
        targetAudience,
        seedTags,
        avgMarketPrice,
        provider,
        model,
      });

      res.json(listing);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Listing generation failed.' });
    }
  });

  // 7. Launch Packs CRUD
  app.get('/api/packs', (_req: Request, res: Response) => {
    const store = ensureStore();
    res.json({ packs: store.packs });
  });

  app.post('/api/packs', (req: Request, res: Response) => {
    const body = req.body as Partial<LaunchPack>;
    if (!body?.listing?.title) {
      res.status(400).json({ error: 'Launch pack requires a generated listing.' });
      return;
    }
    const now = new Date().toISOString();
    const sanitizedListing: GeneratedListing = {
      ...body.listing,
      title: String(body.listing.title).trim().slice(0, 140),
      tags: enforceExact13EtsyTags(
        Array.isArray(body.listing.tags) ? body.listing.tags : [],
        String(body.listing.title),
        [String(body.keyword || ''), String(body.productType || '')]
      ),
    };
    const pack: LaunchPack = {
      id: body.id || `pack-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: body.name || sanitizedListing.title.slice(0, 60),
      keyword: body.keyword || '',
      productType: body.productType || 'Physical Product',
      status: body.status || 'draft',
      listing: sanitizedListing,
      costOfGoods: Number(body.costOfGoods ?? 8),
      shippingCost: Number(body.shippingCost ?? 4),
      targetPrice: Number(body.targetPrice ?? sanitizedListing.suggestedPrice ?? 24.99),
      mockups: Array.isArray(body.mockups) ? body.mockups : [],
      createdAt: body.createdAt || now,
      updatedAt: now,
    };

    const store = ensureStore();
    const idx = store.packs.findIndex((p) => p.id === pack.id);
    if (idx >= 0) {
      store.packs[idx] = pack;
    } else {
      store.packs.unshift(pack);
    }
    saveStore(store);
    res.json({ ok: true, pack });
  });

  app.delete('/api/packs/:id', (req: Request, res: Response) => {
    const store = ensureStore();
    store.packs = store.packs.filter((p) => p.id !== req.params.id);
    saveStore(store);
    res.json({ ok: true });
  });

  // 8. Official Etsy Open API v3 OAuth PKCE (Ready for when user opens their Etsy Shop)
  app.get('/api/etsy/oauth/url', (req: Request, res: Response) => {
    const clientId = process.env.ETSY_API_KEYSTRING?.trim();
    if (!clientId) {
      res.status(400).json({ error: 'ETSY_API_KEYSTRING is not configured in Settings -> Secrets.' });
      return;
    }
    const inferredOrigin = `${req.protocol}://${req.get('host')}`;
    const redirectUri =
      process.env.ETSY_REDIRECT_URI?.trim() ||
      `${(process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL' ? process.env.APP_URL : inferredOrigin).replace(/\/$/, '')}/api/etsy/oauth/callback`;

    const state = crypto.randomBytes(16).toString('hex');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

    const store = ensureStore();
    const now = Date.now();
    const prevStates = store.etsyOAuth?.pendingStates || {};
    const freshStates: Record<string, { verifier: string; createdAt: number }> = {};
    for (const [k, v] of Object.entries(prevStates)) {
      if (v && typeof v.verifier === 'string' && now - Number(v.createdAt || 0) < 15 * 60 * 1000) {
        freshStates[k] = v;
      }
    }
    freshStates[state] = { verifier: codeVerifier, createdAt: now };

    store.etsyOAuth = {
      ...(store.etsyOAuth || {}),
      pendingState: state,
      pendingVerifier: codeVerifier,
      pendingStates: freshStates,
    };
    saveStore(store);

    const authUrl = new URL('https://www.etsy.com/oauth/connect');
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('scope', 'listings_r listings_w shops_r transactions_r');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');

    res.json({ url: authUrl.toString(), redirectUri });
  });

  const escapeHtmlText = (raw: string): string =>
    String(raw || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  app.get('/api/etsy/oauth/callback', async (req: Request, res: Response) => {
    try {
      const code = String(req.query.code || '');
      const state = String(req.query.state || '');
      const clientId = process.env.ETSY_API_KEYSTRING?.trim();
      const store = ensureStore();

      const matchedEntry = state ? store.etsyOAuth?.pendingStates?.[state] : undefined;
      const matchedVerifier =
        matchedEntry?.verifier ||
        (state && store.etsyOAuth?.pendingState === state ? store.etsyOAuth?.pendingVerifier : undefined);

      if (!code || !clientId || !matchedVerifier) {
        res.status(400).send('Invalid OAuth callback state or missing code.');
        return;
      }

      if (store.etsyOAuth?.pendingStates && state) {
        delete store.etsyOAuth.pendingStates[state];
      }

      const inferredOrigin = `${req.protocol}://${req.get('host')}`;
      const redirectUri =
        process.env.ETSY_REDIRECT_URI?.trim() ||
        `${(process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL' ? process.env.APP_URL : inferredOrigin).replace(/\/$/, '')}/api/etsy/oauth/callback`;

      const tokenResp = await fetch('https://api.etsy.com/v3/public/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          client_id: clientId,
          redirect_uri: redirectUri,
          code,
          code_verifier: matchedVerifier,
        }),
      });

      if (!tokenResp.ok) {
        const errText = await tokenResp.text();
        res.status(400).send(`Etsy OAuth exchange failed: ${escapeHtmlText(errText)}`);
        return;
      }

      const tokens = (await tokenResp.json()) as {
        access_token: string;
        refresh_token?: string;
        expires_in?: number;
      };
      const expiresInSec = Number(tokens.expires_in) > 120 ? Number(tokens.expires_in) : 3600;
      const tokenExpiresAt = new Date(Date.now() + (expiresInSec - 120) * 1000).toISOString();
      const userId = tokens.access_token.split('.')[0];
      let shopId = '';
      let shopName = '';

      const etsyHeaders = getEtsyHeaders();
      let shopLookupError = '';
      if (etsyHeaders && userId) {
        const shopResp = await fetch(`https://openapi.etsy.com/v3/application/users/${userId}/shops`, {
          headers: { ...etsyHeaders, Authorization: `Bearer ${tokens.access_token}` },
        });
        if (shopResp.ok) {
          const shopData = (await shopResp.json()) as { shop_id?: number; shop_name?: string };
          shopId = shopData.shop_id ? String(shopData.shop_id) : '';
          shopName = (shopData.shop_name || '').trim();
        } else {
          shopLookupError = `Etsy API returned HTTP ${shopResp.status}`;
        }
      }

      // SAFETY: NEVER bind license to a fake/placeholder shop if Etsy didn't verify a real active shop!
      if (!shopId || !shopName) {
        res.status(400).send(
          `<html><body style="font-family:sans-serif;padding:40px;max-width:560px;margin:auto;text-align:center;background:#090d16;color:#f8fafc;">
            <h2 style="color:#fbbf24;">Etsy Shop Verify Nahi Ho Saki — License Safe Hai!</h2>
            <p style="font-size:14px;line-height:1.6;">Etsy ne koi verified active shop return nahi ki${shopLookupError ? ` (${escapeHtmlText(shopLookupError)})` : ''}. Aapki license par <strong>koi shop bind nahi hui</strong>. Settings -> Step 1 mein apni Etsy API Keystring / Shared Secret check karein aur dubara Connect karein.</p>
          </body></html>`
        );
        return;
      }

      const resolvedShopId = shopId;
      const resolvedShopName = shopName;
      const licKey = store.activeLicense?.key || 'LOCAL-LICENSE';
      const licKeyUpper = licKey.toUpperCase();

      // Check both active shopBinding and per-key permanent map
      const existingKeyBinding = store.shopBinding || store.shopBindingsByKey?.[licKeyUpper] || null;
      if (existingKeyBinding && existingKeyBinding.shopId !== resolvedShopId) {
        store.shopBinding = existingKeyBinding;
        saveStore(store);
        res.status(403).send(
          `<html><body style="font-family:sans-serif;padding:40px;max-width:560px;margin:auto;text-align:center;background:#090d16;color:#f8fafc;">
            <h2 style="color:#f87171;">Permanent Single-Shop Lock Active</h2>
            <p style="font-size:15px;line-height:1.6;">${escapeHtmlText(PERMANENT_SHOP_LOCK_ERROR)}</p>
            <p style="font-size:13px;color:#94a3b8;">Bound Shop: <strong>${escapeHtmlText(existingKeyBinding.shopName)}</strong></p>
          </body></html>`
        );
        return;
      }

      const existingIdx = store.etsyShops.findIndex((s) => s.shopId === resolvedShopId);
      if (existingIdx >= 0) {
        // Re-authenticating the SAME bound shop is always permitted
        store.etsyShops[existingIdx].accessToken = tokens.access_token;
        store.etsyShops[existingIdx].refreshToken = tokens.refresh_token;
        store.etsyShops[existingIdx].tokenExpiresAt = tokenExpiresAt;
        store.etsyShops[existingIdx].shopName = resolvedShopName;
        store.activeEtsyShopId = resolvedShopId;
      } else {
        store.etsyShops.push({
          shopId: resolvedShopId,
          shopName: resolvedShopName,
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          tokenExpiresAt,
          connectedAt: new Date().toISOString(),
          lockHash: computeShopLockHash(licKey, resolvedShopId, resolvedShopName),
          safetyProfile: 'new_shop',
          dailyCap: 12,
          minDelaySec: 180,
          maxDelaySec: 360,
          publishMode: 'draft',
          disclaimerAccepted: false,
          todayDate: getTodayDateKey(),
          todayCount: 0,
          pausedReason: null,
        });
        store.activeEtsyShopId = resolvedShopId;
      }

      if (!store.shopBinding) {
        store.shopBinding = {
          licenseKey: licKey,
          shopId: resolvedShopId,
          shopName: resolvedShopName,
          boundAt: new Date().toISOString(),
          lockHash: computeShopLockHash(licKey, resolvedShopId, resolvedShopName),
        };
      }
      if (!store.shopBindingsByKey) store.shopBindingsByKey = {};
      store.shopBindingsByKey[licKeyUpper] = store.shopBinding;

      store.etsyOAuth = {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        tokenExpiresAt,
        shopId: resolvedShopId,
        shopName: resolvedShopName,
        connectedAt: new Date().toISOString(),
        pendingStates: store.etsyOAuth?.pendingStates,
      };
      saveStore(store);

      res.send(
        `<html><body style="font-family:sans-serif;padding:40px;text-align:center;background:#090d16;color:#f8fafc;"><h2 style="color:#22d3ee;">Pappu Only Etsy — Shop Connected &amp; Permanently Bound</h2><p>Bound Shop (1 License = 1 Shop): <strong>${escapeHtmlText(resolvedShopName)}</strong></p><p style="color:#fbbf24;font-size:13px;">Default Safety Mode Active: Max 12 Listings/Day (Draft-First, Human-Speed Delay).</p><script>if(window.opener){window.opener.postMessage({type:'ETSY_OAUTH_DONE'},window.location.origin);}setTimeout(()=>window.close(),1800);</script></body></html>`
      );
    } catch (err) {
      res.status(500).send(escapeHtmlText(err instanceof Error ? err.message : 'OAuth error'));
    }
  });

  // 8B. Etsy Shop Lock, Anti-Ban Safety Profile (12/25), Human-Speed Queue & Alerts API
  app.get('/api/etsy/safety-state', (_req: Request, res: Response) => {
    const store = ensureStore();
    const lockedShops = store.etsyShops.map((s) => sanitizeShopForClient(s));
    saveStore(store);
    res.json({
      maxShops: 1,
      licensePlan: store.activeLicense?.plan || 'Standard',
      lockedShops,
      activeShopId: store.shopBinding?.shopId || store.activeEtsyShopId || (lockedShops[0]?.shopId ?? null),
      shopBinding: store.shopBinding
        ? {
            shopId: store.shopBinding.shopId,
            shopName: store.shopBinding.shopName,
            boundAt: store.shopBinding.boundAt,
          }
        : null,
      queue: store.etsyQueue.slice(0, 40),
      alerts: store.etsyAlerts.slice(0, 20),
    });
  });

  app.post('/api/etsy/shops/select', (req: Request, res: Response) => {
    const shopId = String(req.body?.shopId || '').trim();
    const store = ensureStore();
    if (store.shopBinding && store.shopBinding.shopId !== shopId) {
      res.status(403).json({ error: PERMANENT_SHOP_LOCK_ERROR });
      return;
    }
    const found = store.etsyShops.find((s) => s.shopId === shopId);
    if (!found) {
      res.status(404).json({ error: 'Selected locked Etsy shop not found.' });
      return;
    }
    store.activeEtsyShopId = found.shopId;
    saveStore(store);
    res.json({ ok: true, activeShopId: found.shopId, shop: sanitizeShopForClient(found) });
  });

  app.post('/api/etsy/shops/safety', (req: Request, res: Response) => {
    const store = ensureStore();
    const shopId = String(req.body?.shopId || store.activeEtsyShopId || '').trim();
    const shop = store.etsyShops.find((s) => s.shopId === shopId) || getActiveLockedShop(store);
    if (!shop) {
      res.status(400).json({ error: 'No Etsy shop connected yet. Connect your Etsy shop via OAuth first.' });
      return;
    }

    const nextProfile: ShopSafetyProfile =
      req.body?.safetyProfile === 'established_shop' ? 'established_shop' : 'new_shop';
    const nextPublishMode: 'draft' | 'active' = req.body?.publishMode === 'active' ? 'active' : 'draft';
    const disclaimerAccepted = Boolean(req.body?.disclaimerAccepted);
    const maxAllowedCap = nextProfile === 'established_shop' ? 25 : 12;
    const requestedCap = Number(req.body?.dailyCap || maxAllowedCap);
    const clampedCap = Math.min(maxAllowedCap, Math.max(1, Math.floor(requestedCap)));

    // Mandatory Liability Disclaimer check before unlocking >12/day, Established Mode, or Direct Active Publish
    if ((nextProfile === 'established_shop' || clampedCap > 12 || nextPublishMode === 'active') && !disclaimerAccepted) {
      res.status(400).json({
        error:
          'AHTIYAT: 12/day se zyada listings, Established Shop Mode, ya Direct Publish ON karne ke liye red Disclaimer checkbox tick karna zaroori hai.',
      });
      return;
    }

    shop.safetyProfile = nextProfile;
    shop.dailyCap = clampedCap;
    shop.publishMode = nextPublishMode;
    shop.minDelaySec = nextProfile === 'established_shop' ? 120 : 180;
    shop.maxDelaySec = nextProfile === 'established_shop' ? 240 : 360;
    if (disclaimerAccepted && !shop.disclaimerAccepted) {
      shop.disclaimerAccepted = true;
      shop.disclaimerAcceptedAt = new Date().toISOString();
    } else if (!disclaimerAccepted && nextProfile === 'new_shop' && nextPublishMode === 'draft') {
      shop.disclaimerAccepted = false;
    }

    saveStore(store);
    res.json({ ok: true, shop: sanitizeShopForClient(shop) });
  });

  app.post('/api/etsy/queue/add', (req: Request, res: Response) => {
    const store = ensureStore();
    const shopId = String(req.body?.shopId || store.activeEtsyShopId || '').trim();
    const shop = store.etsyShops.find((s) => s.shopId === shopId) || getActiveLockedShop(store);
    if (!shop) {
      res.status(400).json({
        error: 'Pehle Settings -> Official Etsy Account Login (OAuth v3) se apni Etsy shop connect & lock karein.',
      });
      return;
    }
    if (store.shopBinding && store.shopBinding.shopId !== shop.shopId) {
      res.status(403).json({ error: PERMANENT_SHOP_LOCK_ERROR });
      return;
    }

    if (shop.pausedReason) {
      res.status(423).json({
        error: `Shop [${shop.shopName}] ki queue safety alert ki wajah se PAUSED hai: ${shop.pausedReason}`,
      });
      return;
    }

    ensureShopDailyCounter(shop);
    const hardCap = shop.safetyProfile === 'established_shop' ? Math.min(25, shop.dailyCap) : Math.min(12, shop.dailyCap);
    const activeQueuedCount = store.etsyQueue.filter(
      (q) => q.shopId === shop.shopId && (q.status === 'queued' || q.status === 'publishing')
    ).length;

    if (shop.todayCount + activeQueuedCount >= hardCap) {
      res.status(429).json({
        error: `Daily Safety Cap Reached (${shop.todayCount + activeQueuedCount}/${hardCap}) for ${shop.shopName}. Aapke Etsy account ko safe rakhne ke liye aaj aur listings queue nahi ki ja saktin.`,
      });
      return;
    }

    const title = String(req.body?.title || '').trim().slice(0, 140);
    const description = String(req.body?.description || '').trim().slice(0, 5000);
    const rawTags = Array.isArray(req.body?.tags) ? req.body.tags : [];
    const price = Number(req.body?.price || 0);
    const quantity = Math.max(1, Math.min(999, Math.floor(Number(req.body?.quantity || 5))));

    if (!title || price <= 0) {
      res.status(400).json({ error: 'Valid listing title and price (> 0) are required.' });
      return;
    }

    const tags = enforceExact13EtsyTags(rawTags, title, [
      String(req.body?.productType || ''),
      String(req.body?.categoryPath || ''),
    ]);
    const listingMeta = inferEtsyListingDefaults({
      listingType: req.body?.listingType,
      taxonomyId: req.body?.taxonomyId,
      whoMade: req.body?.whoMade,
      whenMade: req.body?.whenMade,
      productType: req.body?.productType,
      categoryPath: req.body?.categoryPath,
      title,
    });
    // Safety: keep draft-only if exact Etsy taxonomyId was not supplied
    const effectivePublishMode: 'draft' | 'active' = listingMeta.taxonomyId ? shop.publishMode : 'draft';

    const trademarkWarnings = scanTrademarkRisk(`${title} ${tags.join(' ')} ${description}`);
    const existingQueued = store.etsyQueue.filter((q) => q.shopId === shop.shopId && q.status === 'queued');
    const lastDueMs = existingQueued.reduce(
      (max, q) => Math.max(max, q.scheduledFor ? Date.parse(q.scheduledFor) : 0),
      Date.now()
    );
    const delaySec = Math.floor(shop.minDelaySec + Math.random() * Math.max(30, shop.maxDelaySec - shop.minDelaySec));

    const stagedBundle = normalizeMediaBundle(store.stagedMedia);
    const hasStaged = countBundleMedia(stagedBundle).hasAny;
    const attachMedia = req.body?.useStagedMedia !== false && hasStaged ? stagedBundle : undefined;

    const item: EtsyQueueItem = {
      id: `eq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shopId: shop.shopId,
      shopName: shop.shopName,
      title,
      description: description || title,
      tags,
      price: Number(price.toFixed(2)),
      quantity,
      publishMode: effectivePublishMode,
      listingType: listingMeta.listingType,
      taxonomyId: listingMeta.taxonomyId,
      whoMade: listingMeta.whoMade,
      whenMade: listingMeta.whenMade,
      categoryNotice: listingMeta.categoryNotice,
      media: attachMedia,
      status: 'queued',
      trademarkWarnings,
      createdAt: new Date().toISOString(),
      scheduledFor: new Date(Math.max(Date.now(), lastDueMs) + delaySec * 1000).toISOString(),
      sourceChannel: 'app',
    };

    store.etsyQueue.unshift(item);
    store.etsyQueue = store.etsyQueue.slice(0, 100);
    if (attachMedia) {
      store.stagedMedia = getEmptyMediaBundle();
    }
    saveStore(store);

    res.json({
      ok: true,
      item,
      mediaSummary: attachMedia ? countBundleMedia(attachMedia).summary : null,
      delayMinutes: Math.max(1, Math.round(delaySec / 60)),
      todayUsed: shop.todayCount,
      dailyCap: hardCap,
      trademarkWarnings,
      categoryNotice: listingMeta.categoryNotice || null,
    });
  });

  app.post('/api/etsy/queue/cancel', (req: Request, res: Response) => {
    const id = String(req.body?.id || '').trim();
    const store = ensureStore();
    const item = store.etsyQueue.find((q) => q.id === id);
    if (item && (item.status === 'queued' || item.status === 'pending_confirm' || item.status === 'paused')) {
      item.status = 'cancelled';
      saveStore(store);
    }
    res.json({ ok: true });
  });

  app.post('/api/etsy/queue/resume', (req: Request, res: Response) => {
    const shopId = String(req.body?.shopId || '').trim();
    const store = ensureStore();
    const shop = store.etsyShops.find((s) => s.shopId === shopId) || getActiveLockedShop(store);
    let resumedCount = 0;
    let stillPausedCount = 0;
    let hardCap = 12;
    let todayUsed = 0;

    if (shop) {
      shop.pausedReason = null;
      for (const a of store.etsyAlerts) {
        if (a.shopId === shop.shopId) a.resolved = true;
      }

      ensureShopDailyCounter(shop);
      hardCap = shop.safetyProfile === 'established_shop' ? Math.min(25, shop.dailyCap) : Math.min(12, shop.dailyCap);
      todayUsed = shop.todayCount;

      const alreadyQueued = store.etsyQueue.filter(
        (q) => q.shopId === shop.shopId && (q.status === 'queued' || q.status === 'publishing')
      );
      let remainingSlots = Math.max(0, hardCap - shop.todayCount - alreadyQueued.length);
      let cursorMs = alreadyQueued.reduce(
        (max, q) => Math.max(max, q.scheduledFor ? Date.parse(q.scheduledFor) : 0),
        Date.now()
      );

      // Resume paused items in FIFO order (oldest first) while strictly respecting daily cap & human-speed spacing
      const pausedItems = store.etsyQueue
        .filter((q) => q.shopId === shop.shopId && q.status === 'paused')
        .sort((a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || ''));

      for (const q of pausedItems) {
        if (remainingSlots > 0) {
          const delaySec = Math.floor(
            shop.minDelaySec + Math.random() * Math.max(30, shop.maxDelaySec - shop.minDelaySec)
          );
          cursorMs = Math.max(Date.now(), cursorMs) + delaySec * 1000;
          q.status = 'queued';
          q.scheduledFor = new Date(cursorMs).toISOString();
          q.error = undefined;
          remainingSlots -= 1;
          resumedCount += 1;
        } else {
          q.error = `Daily safety limit (${hardCap}/day) full for today — kal dubara resume karein.`;
          stillPausedCount += 1;
        }
      }

      saveStore(store);
    }
    res.json({ ok: true, resumedCount, stillPausedCount, dailyCap: hardCap, todayUsed });
  });

  app.post('/api/etsy/alerts/resolve', (req: Request, res: Response) => {
    const id = String(req.body?.id || '').trim();
    const store = ensureStore();
    for (const a of store.etsyAlerts) {
      if (!id || a.id === id) a.resolved = true;
    }
    saveStore(store);
    res.json({ ok: true });
  });

  // 9. Command Center & Telegram / WhatsApp / Universal Webhooks
  app.get('/api/commands/logs', (_req: Request, res: Response) => {
    const store = ensureStore();
    res.json({ logs: store.commandLogs });
  });

  app.post('/api/commands/execute', async (req: Request, res: Response) => {
    const command = String(req.body?.command || '').trim();
    const rawProvider = String(req.body?.provider || 'gemini').trim().toLowerCase();
    const provider: AiProvider = isValidAiTextProvider(rawProvider) ? rawProvider : 'gemini';
    const result = await executeAutomationCommand(command, 'console', provider);
    res.json(result);
  });

  // 9B. AI Mockup Generator API (Auto Fallback: Cloudflare FLUX -> Pollinations -> Leonardo -> Nano Banana -> Studio Compositor -> Prompt)
  app.get('/api/mockup/status', (_req: Request, res: Response) => {
    const store = ensureStore();
    const usage = getAiMockupUsageToday(store);
    res.json({
      dailyCap: usage.dailyCap,
      todayUsed: usage.count,
      remaining: Math.max(0, usage.dailyCap - usage.count),
      providers: getConfiguredMockupProviders(),
    });
  });

  app.post('/api/mockup/generate', async (req: Request, res: Response) => {
    try {
      const product = String(req.body?.product || '').trim();
      const scene = String(req.body?.scene || '').trim();
      if (!product && !scene) {
        res.status(400).json({ ok: false, error: 'Product ya scene likhna zaroori hai (e.g. ceramic mug, wooden table).' });
        return;
      }
      const modeRaw = String(req.body?.mode || 'auto').toLowerCase();
      const mode: MockupGenerationMode =
        modeRaw === 'free' ? 'free' : modeRaw === 'api' ? 'api' : 'auto';
      const designImage = parseDesignImageDataUrl(req.body?.designImage);

      const result = await runManagedMockupGeneration({
        product: product || 'handmade Etsy product',
        scene: scene || 'sunlit wooden studio table, warm editorial natural light',
        designImage,
        mode,
      });

      res.json({
        ok: result.ok,
        provider: result.provider,
        providerId: result.providerId,
        messageRomanUrdu: result.messageRomanUrdu,
        imageDataUrl: result.imageDataUrl,
        sceneId: result.sceneId,
        useClientCompositor: result.useClientCompositor,
        promptUsed: result.promptUsed,
        fallbackPrompt: result.fallbackPrompt,
        todayUsed: result.todayUsed,
        dailyCap: result.dailyCap,
        attempts: result.attempts,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Mockup generation failed.',
      });
    }
  });

  // Live UI Daily AI Mockup Quota Limit (1–200, persists in store.json, zero restart needed!)
  app.post('/api/mockup/quota-cap', (req: Request, res: Response) => {
    const rawCap = Number(req.body?.dailyCap);
    if (!Number.isFinite(rawCap) || rawCap < 1 || rawCap > 200) {
      res.status(400).json({ ok: false, error: 'Daily AI Mockup Limit 1 se 200 ke darmiyan honi chahiye.' });
      return;
    }
    const clamped = Math.max(1, Math.min(200, Math.round(rawCap)));
    const store = ensureStore();
    store.aiMockupDailyCap = clamped;
    saveStore(store);
    const usage = getAiMockupUsageToday(store);
    res.json({
      ok: true,
      dailyCap: usage.dailyCap,
      todayUsed: usage.count,
      remaining: Math.max(0, usage.dailyCap - usage.count),
    });
  });

  // 9C. Ready-Made & Custom Mockup Templates Persistence (saved in store.json + local blank scene cache)
  app.get('/api/mockup/templates', (_req: Request, res: Response) => {
    const store = ensureStore();
    const state: MockupTemplatesStoreState = {
      customTemplates: Array.isArray(store.mockupTemplatesState?.customTemplates)
        ? store.mockupTemplatesState!.customTemplates
        : [],
      builtInOverrides:
        store.mockupTemplatesState?.builtInOverrides && typeof store.mockupTemplatesState.builtInOverrides === 'object'
          ? store.mockupTemplatesState.builtInOverrides
          : {},
    };
    res.json({ ok: true, state });
  });

  app.put('/api/mockup/templates', (req: Request, res: Response) => {
    try {
      const incoming = req.body?.state as Partial<MockupTemplatesStoreState> | undefined;
      if (!incoming || typeof incoming !== 'object') {
        res.status(400).json({ ok: false, error: 'Invalid templates payload.' });
        return;
      }
      const customTemplates = Array.isArray(incoming.customTemplates) ? incoming.customTemplates.slice(0, 150) : [];
      const builtInOverrides =
        incoming.builtInOverrides && typeof incoming.builtInOverrides === 'object' ? incoming.builtInOverrides : {};

      const store = ensureStore();
      store.mockupTemplatesState = {
        customTemplates,
        builtInOverrides,
      };
      saveStore(store);
      res.json({ ok: true, state: store.mockupTemplatesState });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save templates.',
      });
    }
  });

  app.post('/api/mockup/templates/generate-scene', async (req: Request, res: Response) => {
    try {
      const templateId = String(req.body?.templateId || 'tpl').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'tpl';
      const scenePrompt = String(req.body?.scenePrompt || '').trim();
      const productType = String(req.body?.productType || '').trim();
      const category = String(req.body?.category || 'Digital Art').trim();
      if (!scenePrompt) {
        res.status(400).json({ ok: false, error: 'Scene prompt likhna zaroori hai.' });
        return;
      }

      const store = ensureStore();
      const usage = getAiMockupUsageToday(store);
      const aiQuotaExceeded = usage.count >= usage.dailyCap;

      const gen = await generateBlankTemplateScene({
        scenePrompt,
        productType,
        category,
        aiQuotaExceeded,
        todayUsed: usage.count,
        dailyCap: usage.dailyCap,
      });

      if (!gen.ok || !gen.imageBuffer || !gen.mimeType) {
        res.json({
          ok: false,
          messageRomanUrdu: gen.messageRomanUrdu,
          attempts: gen.attempts,
          todayUsed: usage.count,
          dailyCap: usage.dailyCap,
        });
        return;
      }

      ensureTemplateScenesDir();
      const ext = gen.mimeType.includes('png') ? 'png' : 'jpg';
      const filename = `${templateId}-${Date.now()}.${ext}`;
      fs.writeFileSync(path.join(TEMPLATE_SCENES_DIR, filename), gen.imageBuffer);
      const aiSceneUrl = `/api/mockup/template-scene/${encodeURIComponent(filename)}`;

      let finalUsed = usage.count;
      if (gen.consumedAiQuota) {
        const fresh = ensureStore();
        const today = getTodayDateKey();
        const prev = fresh.mockupQuota?.date === today ? Number(fresh.mockupQuota.count) || 0 : 0;
        fresh.mockupQuota = { date: today, count: prev + 1 };
        saveStore(fresh);
        finalUsed = prev + 1;
      }

      res.json({
        ok: true,
        aiSceneUrl,
        provider: gen.provider,
        providerId: gen.providerId,
        promptUsed: gen.promptUsed,
        messageRomanUrdu: gen.messageRomanUrdu,
        attempts: gen.attempts,
        todayUsed: finalUsed,
        dailyCap: usage.dailyCap,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Blank scene generation failed.',
      });
    }
  });

  app.get('/api/mockup/template-scene/:filename', (req: Request, res: Response) => {
    const rawName = path.basename(String(req.params.filename || ''));
    if (!rawName || !/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      res.status(400).json({ ok: false, error: 'Invalid filename' });
      return;
    }
    const fullPath = path.join(TEMPLATE_SCENES_DIR, rawName);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ ok: false, error: 'Cached blank scene not found' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(fullPath);
  });

  // Real Telegram Bot Webhook (Full parity with Polling: Text + /media /thumb /video + Photo+Caption /mockup)
  app.post('/api/webhooks/telegram', async (req: Request, res: Response) => {
    try {
      const msg = req.body?.message;
      const chatId = msg?.chat?.id ? String(msg.chat.id) : '';
      const rawText = typeof msg?.text === 'string' ? msg.text.trim() : '';
      const rawCaption = typeof msg?.caption === 'string' ? msg.caption.trim() : '';
      const text = rawText || rawCaption;
      const hasPhoto = Array.isArray(msg?.photo) && msg.photo.length > 0;
      const hasVideo = Boolean(msg?.video?.file_id);
      const allowedChat = process.env.TELEGRAM_ALLOWED_CHAT_ID?.trim();
      const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();

      if (!chatId || !text) {
        res.json({ ok: true });
        return;
      }
      if (allowedChat && chatId !== allowedChat) {
        res.json({ ok: true, ignored: true });
        return;
      }

      const st = ensureStore();
      if (st.lastTelegramChatId !== chatId) {
        st.lastTelegramChatId = chatId;
        saveStore(st);
      }

      const [firstTok, ...restTok] = text.split(/\s+/);
      const normCmd = (firstTok || '').toLowerCase().replace(/@[a-z0-9_]+$/i, '');

      // Photo/Video staging parity with Telegram Polling (/media, /thumb, /video)
      if (
        botToken &&
        (hasPhoto || hasVideo) &&
        (normCmd === '/media' || normCmd === '/thumb' || normCmd === '/video' || normCmd === 'media')
      ) {
        const fileId = hasVideo
          ? msg?.video?.file_id || ''
          : msg?.photo?.[msg.photo.length - 1]?.file_id || '';
        const dl = fileId ? await downloadTelegramFileById(botToken, fileId) : null;
        if (dl) {
          const stNow = ensureStore();
          const curBundle = normalizeMediaBundle(stNow.stagedMedia);
          const slot: 'thumbnail' | 'mockup' | 'video' =
            hasVideo || normCmd === '/video'
              ? 'video'
              : normCmd === '/thumb' || !curBundle.thumbnail
                ? 'thumbnail'
                : 'mockup';
          const rec = saveMediaBufferToVault({
            buffer: dl.buffer,
            slot,
            originalName: dl.filename,
            mimeType: msg?.video?.mime_type || dl.mimeType,
            durationSec: msg?.video?.duration,
          });
          const updated = stageMediaAssetInStore(rec);
          const summary = countBundleMedia(updated).summary;
          const replyText = [
            `Attached to Next Draft (${slot.toUpperCase()})!`,
            `Staged Media: ${summary}`,
            `Aur photos/video bhejein ya draft queue karein: /queue <product> <price>`,
          ].join('\n');
          await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, text: replyText }),
          });
          logCommandHistory('telegram', `[${hasVideo ? 'Video' : 'Photo'}] ${text}`, replyText, true);
          res.json({ ok: true });
          return;
        }
      }

      if ((normCmd === '/mockup' || normCmd === 'mockup') && botToken) {
        const parsed = parseMockupCommandArgs(restTok.join(' '));
        const designImg = hasPhoto ? await downloadTelegramPhoto(botToken, msg.photo) : undefined;
        const mRes = await runManagedMockupGeneration({
          product: parsed.product,
          scene: parsed.scene,
          designImage: designImg,
          mode: 'auto',
        });
        const caption = [
          mRes.messageRomanUrdu,
          `Product: ${parsed.product} | Scene: ${parsed.scene}`,
        ].join('\n');

        let sentPhoto = false;
        if (mRes.imageBuffer && mRes.mimeType) {
          sentPhoto = await sendTelegramPhotoBuffer(botToken, chatId, mRes.imageBuffer, mRes.mimeType, caption);
        }
        if (!sentPhoto) {
          const fallbackMsg = [
            caption,
            mRes.fallbackPrompt ? `\nReady-to-Paste Prompt:\n${mRes.fallbackPrompt}` : '',
          ]
            .filter(Boolean)
            .join('\n');
          await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, text: fallbackMsg.slice(0, 4000) }),
          });
        }
        logCommandHistory('telegram', hasPhoto ? `[Photo] ${text}` : text, caption, true);
        res.json({ ok: true });
        return;
      }

      const result = await executeAutomationCommand(text, 'telegram', 'gemini');

      if (botToken) {
        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: result.reply.slice(0, 4000),
          }),
        });
      }

      res.json({ ok: true });
    } catch (err) {
      console.error('Telegram webhook error:', err);
      res.json({ ok: false });
    }
  });

  // Real Meta WhatsApp Cloud API Webhook Verification + Incoming Messages
  app.get('/api/webhooks/whatsapp', (req: Request, res: Response) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const expected = process.env.WHATSAPP_VERIFY_TOKEN || 'pappu_verify_token';

    if (mode === 'subscribe' && token === expected) {
      res.status(200).send(String(challenge || ''));
    } else {
      res.sendStatus(403);
    }
  });

  app.post('/api/webhooks/whatsapp', async (req: Request, res: Response) => {
    try {
      const entry = req.body?.entry?.[0];
      const change = entry?.changes?.[0]?.value;
      const incoming = change?.messages?.[0];
      const from = incoming?.from ? String(incoming.from) : '';
      const text = incoming?.text?.body ? String(incoming.text.body).trim() : '';

      if (!from || !text) {
        res.sendStatus(200);
        return;
      }

      const waToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
      const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
      const [firstTok, ...restTok] = text.split(/\s+/);
      const normCmd = (firstTok || '').toLowerCase();

      // WhatsApp Cloud /mockup parity: generate mockup image, upload via Meta Media API, and send image message
      if ((normCmd === '/mockup' || normCmd === 'mockup') && waToken && phoneId) {
        const parsed = parseMockupCommandArgs(restTok.join(' '));
        const mRes = await runManagedMockupGeneration({
          product: parsed.product,
          scene: parsed.scene,
          mode: 'auto',
        });
        const caption = [
          mRes.messageRomanUrdu,
          `Product: ${parsed.product} | Scene: ${parsed.scene}`,
        ].join('\n');

        let sentImage = false;
        if (mRes.imageBuffer && mRes.mimeType) {
          try {
            const form = new FormData();
            form.append('messaging_product', 'whatsapp');
            form.append(
              'file',
              new Blob([new Uint8Array(mRes.imageBuffer)], { type: mRes.mimeType }),
              `mockup.${mRes.mimeType.includes('png') ? 'png' : 'jpg'}`
            );
            const upResp = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/media`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${waToken}` },
              body: form,
            });
            if (upResp.ok) {
              const upData = (await upResp.json()) as { id?: string };
              if (upData?.id) {
                const msgResp = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
                  method: 'POST',
                  headers: {
                    Authorization: `Bearer ${waToken}`,
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify({
                    messaging_product: 'whatsapp',
                    to: from,
                    type: 'image',
                    image: { id: upData.id, caption: caption.slice(0, 1000) },
                  }),
                });
                sentImage = msgResp.ok;
              }
            }
          } catch {
            // Fall through to text fallback below
          }
        }

        if (!sentImage) {
          const fallbackBody = [
            caption,
            mRes.fallbackPrompt ? `\nReady-to-Paste Prompt:\n${mRes.fallbackPrompt}` : '',
          ]
            .filter(Boolean)
            .join('\n');
          await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${waToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: from,
              type: 'text',
              text: { body: fallbackBody.slice(0, 4000) },
            }),
          });
        }
        logCommandHistory('whatsapp', text, caption, true);
        res.sendStatus(200);
        return;
      }

      const result = await executeAutomationCommand(text, 'whatsapp', 'gemini');

      if (waToken && phoneId) {
        await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${waToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: from,
            type: 'text',
            text: { body: result.reply.slice(0, 4000) },
          }),
        });
      }

      res.sendStatus(200);
    } catch (err) {
      console.error('WhatsApp webhook error:', err);
      res.sendStatus(200);
    }
  });

  // Universal Command Webhook (used by Personal WhatsApp QR Baileys Bridge or custom automations)
  app.post('/api/webhooks/command', async (req: Request, res: Response) => {
    const requiredSecret = process.env.BRIDGE_WEBHOOK_SECRET?.trim();
    if (requiredSecret && req.headers['x-bridge-secret'] !== requiredSecret) {
      res.status(401).json({ ok: false, error: 'Unauthorized bridge secret.' });
      return;
    }
    const text = String(req.body?.text || req.body?.command || '').trim();
    const provider: AiProvider = isValidAiTextProvider(req.body?.provider) ? req.body.provider : 'gemini';
    const result = await executeAutomationCommand(text, 'universal', provider);
    res.json(result);
  });

  // Built-in WhatsApp QR Scan Bot Routes (No Meta API needed — runs directly via Baileys)
  app.get('/api/whatsapp-qr/status', (_req: Request, res: Response) => {
    res.json({
      status: waQrRuntime.status,
      qrDataUrl: waQrRuntime.qrDataUrl,
      pairingCode: waQrRuntime.pairingCode,
      pairingCodeAt: waQrRuntime.pairingCodeAt,
      connectedPhone: waQrRuntime.connectedPhone,
      connectedName: waQrRuntime.connectedName,
      lastError: waQrRuntime.lastError,
      settings: getWaQrSettings(),
    });
  });

  app.post('/api/whatsapp-qr/connect', async (req: Request, res: Response) => {
    try {
      const resetSession = Boolean(req.body?.resetSession);
      await startWhatsAppQrSession(resetSession);
      res.json({
        ok: true,
        status: waQrRuntime.status,
        qrDataUrl: waQrRuntime.qrDataUrl,
        pairingCode: waQrRuntime.pairingCode,
      pairingCodeAt: waQrRuntime.pairingCodeAt,
        connectedPhone: waQrRuntime.connectedPhone,
        connectedName: waQrRuntime.connectedName,
        lastError: waQrRuntime.lastError,
      });
    } catch (err) {
      waQrRuntime.status = 'error';
      waQrRuntime.lastError = err instanceof Error ? err.message : String(err);
      res.status(500).json({ ok: false, error: waQrRuntime.lastError });
    }
  });

  // Pairing code login (QR ke baghair): hamesha fresh session se start karta hai taa-ke stale session block na kare.
  app.post('/api/whatsapp-qr/pairing-code', async (req: Request, res: Response) => {
    try {
      const phone = normalizePhoneDigits(req.body?.phone || '');
      if (phone.length < 9 || phone.length > 15) {
        res.status(400).json({ ok: false, error: 'Sahi mobile number likhein (country code ke saath, misal 923001234567).' });
        return;
      }
      if (waQrRuntime.status === 'connected') {
        res.status(400).json({ ok: false, error: 'WhatsApp pehle se connected hai.' });
        return;
      }

      // Always reset stale auth state before requesting a fresh pairing code
      waQrRuntime.reconnectAttempts = 0;
      await startWhatsAppQrSession(true);
      await new Promise((r) => setTimeout(r, 1800));

      const sock = waQrRuntime.socket;
      if (!sock) throw new Error('Session start nahi ho saki. Dobara try karein.');

      let code: string | null = null;
      let lastErr = '';
      for (let i = 0; i < 8; i++) {
        const cur = waQrRuntime.socket;
        if (!cur) throw new Error('Session band ho gayi. Dobara Get Code dabayein.');
        try {
          code = await cur.requestPairingCode(phone);
          break;
        } catch (e) {
          lastErr = e instanceof Error ? e.message : String(e);
          await new Promise((r) => setTimeout(r, 2500));
        }
      }
      if (!code) throw new Error(lastErr || 'Code nahi mil saka. Dobara try karein.');
      waQrRuntime.pairingCode = code;
      waQrRuntime.pairingCodeAt = Date.now();
      waQrRuntime.status = 'qr';
      waQrRuntime.lastError = null;
      res.json({ ok: true, pairingCode: code, pairingCodeAt: waQrRuntime.pairingCodeAt, status: waQrRuntime.status });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/whatsapp-qr/disconnect', async (req: Request, res: Response) => {
    try {
      const clearSession = Boolean(req.body?.clearSession);
      await stopWhatsAppQrSession(clearSession);
      res.json({ ok: true, status: waQrRuntime.status });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/whatsapp-qr/settings', (req: Request, res: Response) => {
    const store = ensureStore();
    const current = getWaQrSettings();
    const mode = req.body?.mode === 'all_incoming' ? 'all_incoming' : 'self_and_allowed';
    const allowedNumbers = typeof req.body?.allowedNumbers === 'string'
      ? req.body.allowedNumbers.slice(0, 300)
      : current.allowedNumbers;
    const provider: AiProvider = isValidAiTextProvider(req.body?.provider) ? req.body.provider : 'gemini';
    store.waQrSettings = { mode, allowedNumbers, provider };
    saveStore(store);
    res.json({ ok: true, settings: store.waQrSettings });
  });

  // Dynamic Buyer User Manual PDF route (Midnight Cover + New Logo + All Free API Guides + Etsy Keystring + 41-Template Gallery)
  app.get('/api/user-manual/pdf', async (_req: Request, res: Response) => {
    try {
      const baseDirs = [
        path.resolve(__dirname, 'public'),
        path.resolve(process.cwd(), 'public'),
        process.env.PAPPU_DIST_DIR ? path.resolve(process.env.PAPPU_DIST_DIR) : '',
      ].filter(Boolean);
      const pdfBuf = await generateUserManualPdfBuffer(baseDirs);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="Pappu-Only-Etsy-User-Manual.pdf"');
      res.setHeader('Content-Length', String(pdfBuf.length));
      res.send(pdfBuf);
    } catch (err) {
      res.status(500).send(`Failed to generate User Manual PDF: ${err instanceof Error ? err.message : String(err)}`);
    }
  });

  // Dynamic Client Marketing Catalog PDF route (5-Page Midnight Dark Executive Brochure with New Theme-Matched Logo)
  app.get('/api/client-catalog/pdf', async (_req: Request, res: Response) => {
    try {
      const baseDirs = [
        path.resolve(__dirname, 'public'),
        path.resolve(process.cwd(), 'public'),
        process.env.PAPPU_DIST_DIR ? path.resolve(process.env.PAPPU_DIST_DIR) : '',
      ].filter(Boolean);
      const pdfBuf = await generateClientCatalogPdfBuffer(baseDirs);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="Pappu-Only-Etsy-Client-Catalog.pdf"');
      res.setHeader('Content-Length', String(pdfBuf.length));
      res.send(pdfBuf);
    } catch (err) {
      res.status(500).send(`Failed to generate Client Catalog PDF: ${err instanceof Error ? err.message : String(err)}`);
    }
  });

  // Fast healthcheck endpoint for startup probes + Hardware Machine ID for Activation Gate
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      status: 'up',
      uptimeSec: Math.floor(process.uptime()),
      machineId: getMachineDeviceId(),
    });
  });

  // Vite dev middleware or production static files
  const isProd = process.env.NODE_ENV === 'production';
  let viteServer: { close: () => Promise<void> } | null = null;
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : undefined,
        ws: disableHmr ? false : undefined,
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });
    viteServer = vite;
    app.use(vite.middlewares);
  } else {
    const distDir = process.env.PAPPU_DIST_DIR
      ? path.resolve(process.env.PAPPU_DIST_DIR)
      : (fs.existsSync(path.resolve(__dirname, 'dist'))
        ? path.resolve(__dirname, 'dist')
        : path.resolve(process.cwd(), 'dist'));
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const getCliArg = (flag: string): string | undefined => {
    const idx = process.argv.indexOf(flag);
    if (idx !== -1 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('--')) {
      return process.argv[idx + 1];
    }
    const prefixed = process.argv.find((arg) => arg.startsWith(`${flag}=`));
    return prefixed ? prefixed.slice(flag.length + 1) : undefined;
  };

  const cliPort = Number(getCliArg('--port'));
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const safeEnvPort = envPort && envPort !== nginxPort ? envPort : 0;
  const PORT = (Number.isFinite(cliPort) && cliPort > 0 ? cliPort : safeEnvPort) || 3000;
  const HOST = getCliArg('--host') || process.env.PAPPU_HOST || '0.0.0.0';

  const httpServer = app.listen(PORT, HOST, () => {
    console.log(`Pappu Only Etsy server listening on http://${HOST}:${PORT}`);
    // Boot-time safety: restore AppData license mirror if needed & sweep any stuck mid-publish queue items
    restoreLicenseFromMirrorIfNeeded(ensureStore());
    sweepStuckPublishingQueueItems();
    startTelegramPolling();
    startEtsyQueueWorker();
    // Auto-resume WhatsApp QR session if buyer previously scanned QR on this PC
    if (fs.existsSync(path.join(WA_QR_AUTH_DIR, 'creds.json'))) {
      startWhatsAppQrSession(false).catch((err) => {
        console.error('WhatsApp QR auto-resume error:', err);
      });
    }
  });

  const shutdown = () => {
    httpServer.close(() => {
      if (viteServer) {
        viteServer.close().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

// ============================================================================
// Built-in WhatsApp QR Scan Bot (Baileys — Shares exact engine with Telegram)
// ============================================================================
const WA_QR_AUTH_DIR = path.join(DATA_DIR, 'wa-qr-auth');
const sentWaMessageIds = new Set<string>();
function trackSentWaMessageId(id?: string | null) {
  if (!id) return;
  sentWaMessageIds.add(id);
  while (sentWaMessageIds.size > 300) {
    const first = sentWaMessageIds.values().next().value;
    if (!first) break;
    sentWaMessageIds.delete(first);
  }
}
const waQrRuntime: {
  status: 'disconnected' | 'connecting' | 'qr' | 'connected' | 'error';
  qrDataUrl: string | null;
  pairingCode: string | null;
  pairingCodeAt: number | null;
  connectedPhone: string | null;
  connectedName: string | null;
  lastError: string | null;
  socket: any;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  reconnectAttempts: number;
} = {
  status: 'disconnected',
  qrDataUrl: null,
  pairingCode: null,
  pairingCodeAt: null,
  connectedPhone: null,
  connectedName: null,
  lastError: null,
  socket: null,
  reconnectTimer: null,
  reconnectAttempts: 0,
};

function getWaQrSettings(): WhatsAppQrSettings {
  const store = ensureStore();
  return {
    mode: store.waQrSettings?.mode === 'all_incoming' ? 'all_incoming' : 'self_and_allowed',
    allowedNumbers: store.waQrSettings?.allowedNumbers || '',
    provider: isValidAiTextProvider(store.waQrSettings?.provider) ? store.waQrSettings.provider : 'gemini',
  };
}

function normalizePhoneDigits(val: string): string {
  return String(val || '').replace(/\D+/g, '');
}

async function stopWhatsAppQrSession(clearSession = false) {
  if (waQrRuntime.reconnectTimer) {
    clearTimeout(waQrRuntime.reconnectTimer);
    waQrRuntime.reconnectTimer = null;
  }
  const sock = waQrRuntime.socket;
  waQrRuntime.socket = null;
  if (sock) {
    try {
      if (clearSession) await sock.logout().catch(() => undefined);
      sock.end(undefined);
    } catch {
      // Ignore socket close error
    }
  }
  if (clearSession && fs.existsSync(WA_QR_AUTH_DIR)) {
    fs.rmSync(WA_QR_AUTH_DIR, { recursive: true, force: true });
  }
  waQrRuntime.status = 'disconnected';
  waQrRuntime.qrDataUrl = null;
  waQrRuntime.pairingCode = null;
  waQrRuntime.pairingCodeAt = null;
  waQrRuntime.connectedPhone = null;
  waQrRuntime.connectedName = null;
  waQrRuntime.lastError = null;
}

async function startWhatsAppQrSession(resetSession = false) {
  if (resetSession) {
    await stopWhatsAppQrSession(true);
  } else if (waQrRuntime.socket && (waQrRuntime.status === 'connecting' || waQrRuntime.status === 'qr' || waQrRuntime.status === 'connected')) {
    return;
  } else {
    await stopWhatsAppQrSession(false);
  }

  waQrRuntime.status = 'connecting';
  waQrRuntime.qrDataUrl = null;
  // pairingCode YAHAN clear nahi — reconnect par purana code laga rehta hai.
  waQrRuntime.lastError = null;

  if (!fs.existsSync(WA_QR_AUTH_DIR)) {
    fs.mkdirSync(WA_QR_AUTH_DIR, { recursive: true });
  }

  const [baileysMod, QRCodeMod, pinoMod] = await Promise.all([
    import('@whiskeysockets/baileys'),
    import('qrcode'),
    import('pino'),
  ]);

  const makeWASocket = baileysMod.default;
  const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, downloadMediaMessage } = baileysMod;
  const QRCode = QRCodeMod.default || QRCodeMod;
  const pino = pinoMod.default || pinoMod;

  const { state, saveCreds } = await useMultiFileAuthState(WA_QR_AUTH_DIR);
  let version: [number, number, number] | undefined;
  try {
    const latest = await fetchLatestBaileysVersion();
    version = latest.version;
  } catch {
    // Use bundled version fallback if offline check fails
  }

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: ['Pappu Only Etsy', 'Desktop', '1.0.0'],
    printQRInTerminal: false,
    syncFullHistory: false,
  });

  waQrRuntime.socket = sock;

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update: any) => {
    if (waQrRuntime.socket !== sock) return;
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      try {
        waQrRuntime.qrDataUrl = await QRCode.toDataURL(qr, { width: 280, margin: 2 });
        // Keep any active pairingCode intact across QR ticks so linking by phone number is never interrupted
        waQrRuntime.status = 'qr';
        waQrRuntime.lastError = null;
      } catch (err) {
        waQrRuntime.lastError = err instanceof Error ? err.message : 'Failed to render QR code';
      }
    }

    if (connection === 'open') {
      const rawId = sock.user?.id || '';
      const digits = normalizePhoneDigits(rawId.split(':')[0] || rawId.split('@')[0] || '');
      waQrRuntime.status = 'connected';
      waQrRuntime.qrDataUrl = null;
      waQrRuntime.pairingCode = null;
      waQrRuntime.pairingCodeAt = null;
      waQrRuntime.reconnectAttempts = 0;
      waQrRuntime.connectedPhone = digits ? `+${digits}` : 'Connected';
      waQrRuntime.connectedName = sock.user?.name || 'WhatsApp Linked';
      waQrRuntime.lastError = null;
      console.log(`WhatsApp QR Bot connected as ${waQrRuntime.connectedPhone}`);
    }

    if (connection === 'close') {
      const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
      const loggedOut =
        statusCode === DisconnectReason.loggedOut ||
        statusCode === 401 ||
        statusCode === 403 ||
        statusCode === DisconnectReason.badSession;
      const sessionConflict = statusCode === 440 || statusCode === DisconnectReason.connectionReplaced;
      waQrRuntime.socket = null;
      waQrRuntime.qrDataUrl = null;
      waQrRuntime.pairingCode = null;
      waQrRuntime.pairingCodeAt = null;

      if (loggedOut) {
        if (fs.existsSync(WA_QR_AUTH_DIR)) {
          fs.rmSync(WA_QR_AUTH_DIR, { recursive: true, force: true });
        }
        waQrRuntime.reconnectAttempts = 0;
        waQrRuntime.status = 'disconnected';
        waQrRuntime.connectedPhone = null;
        waQrRuntime.connectedName = null;
        waQrRuntime.lastError = 'WhatsApp session logged out or expired. Click Connect or Get Code to link again.';
      } else if (sessionConflict) {
        waQrRuntime.reconnectAttempts = 0;
        waQrRuntime.status = 'disconnected';
        waQrRuntime.lastError = 'WhatsApp session replaced by another device/window. Click Connect to reconnect.';
      } else if (waQrRuntime.reconnectAttempts >= 5) {
        waQrRuntime.reconnectAttempts = 0;
        waQrRuntime.status = 'disconnected';
        waQrRuntime.lastError = 'WhatsApp reconnect ruk gaya (5 retries ke baad). Dobara Connect dabayein.';
      } else {
        waQrRuntime.reconnectAttempts += 1;
        const delayMs = Math.min(30_000, 3000 * Math.pow(2, waQrRuntime.reconnectAttempts - 1));
        waQrRuntime.status = 'connecting';
        waQrRuntime.reconnectTimer = setTimeout(() => {
          startWhatsAppQrSession(false).catch(() => undefined);
        }, delayMs);
      }
    }
  });

  sock.ev.on('messages.upsert', async (event: any) => {
    if (waQrRuntime.socket !== sock || event?.type !== 'notify') return;
    const messages = Array.isArray(event.messages) ? event.messages : [];
    const settings = getWaQrSettings();
    const selfDigits = normalizePhoneDigits((sock.user?.id || '').split(':')[0] || '');
    const allowedSet = new Set(
      settings.allowedNumbers
        .split(/[\s,;]+/)
        .map((n) => normalizePhoneDigits(n))
        .filter(Boolean)
    );

    for (const msg of messages) {
      const msgId = msg?.key?.id || '';
      if (msgId && sentWaMessageIds.has(msgId)) continue;

      const remoteJid: string = msg?.key?.remoteJid || '';
      if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') continue;

      const hasWaImage = Boolean(msg?.message?.imageMessage);
      const hasWaVideo = Boolean(msg?.message?.videoMessage);
      const text: string = (
        msg?.message?.conversation ||
        msg?.message?.extendedTextMessage?.text ||
        msg?.message?.imageMessage?.caption ||
        msg?.message?.videoMessage?.caption ||
        ''
      ).trim();
      if (!text) continue;

      const remoteDigits = normalizePhoneDigits(remoteJid.split('@')[0] || '');
      const isFromMe = Boolean(msg?.key?.fromMe);
      const isSelfChat = Boolean(selfDigits && remoteDigits === selfDigits);

      // Ignore bot's own outgoing chats to other people (only allow Self-Chat when fromMe=true)
      if (isFromMe && !isSelfChat) continue;

      if (settings.mode === 'self_and_allowed') {
        const isAllowedSender = isSelfChat || (remoteDigits && allowedSet.has(remoteDigits));
        if (!isAllowedSender) continue;
      }

      try {
        // Gentle natural delay (1.2s) for WhatsApp safety
        await new Promise((r) => setTimeout(r, 1200));

        const [firstTok, ...restTok] = text.split(/\s+/);
        const normCmd = (firstTok || '').toLowerCase();

        // User sends Photo or 8-sec Video with caption /media, /thumb, or /video -> stages for next Draft!
        if ((hasWaImage || hasWaVideo) && (normCmd === '/media' || normCmd === '/thumb' || normCmd === '/video' || normCmd === 'media')) {
          if (typeof downloadMediaMessage === 'function') {
            const rawBuf = (await downloadMediaMessage(msg, 'buffer', {})) as Buffer;
            if (rawBuf && rawBuf.length > 500) {
              const stNow = ensureStore();
              const curBundle = normalizeMediaBundle(stNow.stagedMedia);
              const isVid = hasWaVideo || normCmd === '/video';
              const slot: 'thumbnail' | 'mockup' | 'video' = isVid
                ? 'video'
                : normCmd === '/thumb' || !curBundle.thumbnail
                  ? 'thumbnail'
                  : 'mockup';
              const mime = isVid
                ? String(msg?.message?.videoMessage?.mimetype || 'video/mp4').split(';')[0]
                : String(msg?.message?.imageMessage?.mimetype || 'image/jpeg').split(';')[0];
              const dur = isVid ? Number(msg?.message?.videoMessage?.seconds || 0) || undefined : undefined;
              const rec = saveMediaBufferToVault({
                buffer: rawBuf,
                slot,
                originalName: `whatsapp-${slot}-${Date.now()}.${isVid ? 'mp4' : 'jpg'}`,
                mimeType: mime,
                durationSec: dur,
              });
              const updated = stageMediaAssetInStore(rec);
              const summary = countBundleMedia(updated).summary;
              const replyText = [
                `Attached to Next Draft (${slot.toUpperCase()})!`,
                `Staged Media: ${summary}`,
                `Ab aur photos/video bhejein ya seedha likhein: /queue <product> <price>`,
              ].join('\n');
              const sent = await sock.sendMessage(remoteJid, { text: replyText });
              trackSentWaMessageId(sent?.key?.id);
              logCommandHistory('whatsapp', `[${isVid ? 'Video' : 'Photo'}] ${text}`, replyText, true);
              continue;
            }
          }
        }

        if (normCmd === '/mockup' || normCmd === 'mockup') {
          const parsed = parseMockupCommandArgs(restTok.join(' '));
          let designImg: DesignImageInput | undefined;
          if (hasWaImage && typeof downloadMediaMessage === 'function') {
            try {
              const rawBuf = (await downloadMediaMessage(msg, 'buffer', {})) as Buffer;
              if (rawBuf && rawBuf.length > 500) {
                const waMime = String(msg?.message?.imageMessage?.mimetype || 'image/jpeg').split(';')[0];
                designImg = { base64: rawBuf.toString('base64'), mimeType: waMime };
              }
            } catch {
              // Proceed without design image if media download fails
            }
          }

          const mRes = await runManagedMockupGeneration({
            product: parsed.product,
            scene: parsed.scene,
            designImage: designImg,
            mode: 'auto',
          });
          const caption = [
            mRes.messageRomanUrdu,
            `Product: ${parsed.product} | Scene: ${parsed.scene}`,
          ].join('\n');

          let sent: any;
          if (mRes.imageBuffer) {
            sent = await sock.sendMessage(remoteJid, {
              image: mRes.imageBuffer,
              caption: caption.slice(0, 1000),
            });
          } else {
            const fallbackText = [
              caption,
              mRes.fallbackPrompt ? `\nReady-to-Paste Prompt:\n${mRes.fallbackPrompt}` : '',
            ]
              .filter(Boolean)
              .join('\n');
            sent = await sock.sendMessage(remoteJid, { text: fallbackText.slice(0, 4000) });
          }

          trackSentWaMessageId(sent?.key?.id);
          logCommandHistory('whatsapp', hasWaImage ? `[Photo] ${text}` : text, caption, true);
          continue;
        }

        const result = await executeAutomationCommand(text, 'whatsapp', settings.provider);
        const sent = await sock.sendMessage(remoteJid, { text: result.reply.slice(0, 4000) });
        trackSentWaMessageId(sent?.key?.id);
      } catch (err) {
        console.error('WhatsApp QR reply error:', err);
      }
    }
  });
}

let telegramPollGeneration = 0;
let telegramPollTimer: ReturnType<typeof setTimeout> | null = null;

function restartTelegramPollingLive() {
  telegramPollGeneration += 1;
  if (telegramPollTimer) {
    clearTimeout(telegramPollTimer);
    telegramPollTimer = null;
  }
  telegramRuntime.active = false;
  telegramRuntime.username = null;
  telegramRuntime.error = null;
  startTelegramPolling();
}

async function downloadTelegramFileById(
  botToken: string,
  fileId: string
): Promise<{ buffer: Buffer; mimeType: string; filename: string } | null> {
  try {
    const infoResp = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`);
    if (!infoResp.ok) return null;
    const infoData = (await infoResp.json()) as { ok?: boolean; result?: { file_path?: string } };
    const filePath = infoData?.result?.file_path;
    if (!filePath) return null;
    const dlResp = await fetch(`https://api.telegram.org/file/bot${botToken}/${filePath}`);
    if (!dlResp.ok) return null;
    const buf = Buffer.from(await dlResp.arrayBuffer());
    const ext = path.extname(filePath).toLowerCase();
    const mimeType =
      ext === '.mp4'
        ? 'video/mp4'
        : ext === '.mov'
          ? 'video/quicktime'
          : ext === '.png'
            ? 'image/png'
            : ext === '.webp'
              ? 'image/webp'
              : 'image/jpeg';
    return { buffer: buf, mimeType, filename: path.basename(filePath) };
  } catch {
    return null;
  }
}

function startTelegramPolling() {
  const myGen = ++telegramPollGeneration;
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const mode = (process.env.TELEGRAM_MODE || 'polling').trim().toLowerCase();
  if (!botToken || mode === 'webhook') {
    return;
  }

  let offset = 0;

  const poll = async () => {
    if (myGen !== telegramPollGeneration) return;
    const allowedChat = process.env.TELEGRAM_ALLOWED_CHAT_ID?.trim();
    try {
      const url = `https://api.telegram.org/bot${botToken}/getUpdates?timeout=25&offset=${offset}`;
      const resp = await fetch(url);
      if (myGen !== telegramPollGeneration) return;
      if (resp.ok) {
        const data = (await resp.json()) as {
          ok?: boolean;
          result?: Array<{
            update_id: number;
            message?: {
              chat?: { id?: number | string };
              text?: string;
              caption?: string;
              photo?: Array<{ file_id?: string }>;
              video?: { file_id?: string; duration?: number; mime_type?: string };
            };
          }>;
        };
        if (data.ok && Array.isArray(data.result)) {
          for (const update of data.result) {
            offset = Math.max(offset, update.update_id + 1);
            const msg = update.message;
            const chatId = msg?.chat?.id ? String(msg.chat.id) : '';
            const text = (
              (typeof msg?.text === 'string' ? msg.text : '') ||
              (typeof msg?.caption === 'string' ? msg.caption : '')
            ).trim();
            const hasPhoto = Array.isArray(msg?.photo) && msg.photo.length > 0;
            const hasVideo = Boolean(msg?.video?.file_id);
            if (!chatId || !text) continue;
            if (allowedChat && chatId !== allowedChat) continue;

            const st = ensureStore();
            if (st.lastTelegramChatId !== chatId) {
              st.lastTelegramChatId = chatId;
              saveStore(st);
            }

            const [firstTok, ...restTok] = text.split(/\s+/);
            const normCmd = (firstTok || '').toLowerCase().replace(/@[a-z0-9_]+$/i, '');

            // User sends Photo or 8-sec Video with caption /media, /thumb, or /video -> stages for next Draft!
            if ((hasPhoto || hasVideo) && (normCmd === '/media' || normCmd === '/thumb' || normCmd === '/video' || normCmd === 'media')) {
              const fileId = hasVideo
                ? msg?.video?.file_id || ''
                : msg?.photo?.[msg.photo.length - 1]?.file_id || '';
              const dl = fileId ? await downloadTelegramFileById(botToken, fileId) : null;
              if (dl) {
                const stNow = ensureStore();
                const curBundle = normalizeMediaBundle(stNow.stagedMedia);
                const slot: 'thumbnail' | 'mockup' | 'video' = hasVideo || normCmd === '/video'
                  ? 'video'
                  : normCmd === '/thumb' || !curBundle.thumbnail
                    ? 'thumbnail'
                    : 'mockup';
                const rec = saveMediaBufferToVault({
                  buffer: dl.buffer,
                  slot,
                  originalName: dl.filename,
                  mimeType: msg?.video?.mime_type || dl.mimeType,
                  durationSec: msg?.video?.duration,
                });
                const updated = stageMediaAssetInStore(rec);
                const summary = countBundleMedia(updated).summary;
                const replyText = [
                  `Attached to Next Draft (${slot.toUpperCase()})!`,
                  `Staged Media: ${summary}`,
                  `Aur photos/video bhejein ya draft queue karein: /queue <product> <price>`,
                ].join('\n');
                await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ chat_id: chatId, text: replyText }),
                });
                logCommandHistory('telegram', `[${hasVideo ? 'Video' : 'Photo'}] ${text}`, replyText, true);
                continue;
              }
            }

            if (normCmd === '/mockup' || normCmd === 'mockup') {
              const parsed = parseMockupCommandArgs(restTok.join(' '));
              const designImg = hasPhoto ? await downloadTelegramPhoto(botToken, msg?.photo) : undefined;
              const mRes = await runManagedMockupGeneration({
                product: parsed.product,
                scene: parsed.scene,
                designImage: designImg,
                mode: 'auto',
              });
              const caption = [
                mRes.messageRomanUrdu,
                `Product: ${parsed.product} | Scene: ${parsed.scene}`,
              ].join('\n');

              let sentPhoto = false;
              if (mRes.imageBuffer && mRes.mimeType) {
                sentPhoto = await sendTelegramPhotoBuffer(botToken, chatId, mRes.imageBuffer, mRes.mimeType, caption);
              }
              if (!sentPhoto) {
                const fallbackMsg = [
                  caption,
                  mRes.fallbackPrompt ? `\nReady-to-Paste Prompt:\n${mRes.fallbackPrompt}` : '',
                ]
                  .filter(Boolean)
                  .join('\n');
                await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ chat_id: chatId, text: fallbackMsg.slice(0, 4000) }),
                });
              }
              logCommandHistory('telegram', hasPhoto ? `[Photo] ${text}` : text, caption, true);
              continue;
            }

            const result = await executeAutomationCommand(text, 'telegram', 'gemini');
            await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: chatId,
                text: result.reply.slice(0, 4000),
              }),
            });
          }
        }
      }
    } catch {
      // Retry quietly after short backoff
      await new Promise((r) => setTimeout(r, 3000));
    }
    if (myGen === telegramPollGeneration) {
      telegramPollTimer = setTimeout(poll, 500);
    }
  };

  // Verify bot token via getMe and clear any old webhook so Long Polling works immediately
  fetch(`https://api.telegram.org/bot${botToken}/getMe`)
    .then((r) => r.json() as Promise<{ ok?: boolean; result?: { username?: string }; description?: string }>)
    .then((me) => {
      if (myGen !== telegramPollGeneration) return;
      if (!me.ok) {
        telegramRuntime.active = false;
        telegramRuntime.username = null;
        telegramRuntime.error = me.description || 'Invalid Telegram Bot Token';
        console.error('Telegram token verification failed:', telegramRuntime.error);
        return;
      }
      telegramRuntime.username = me.result?.username || null;
      telegramRuntime.error = null;
      return fetch(`https://api.telegram.org/bot${botToken}/deleteWebhook`)
        .catch(() => undefined)
        .finally(() => {
          if (myGen !== telegramPollGeneration) return;
          telegramRuntime.active = true;
          console.log(`Telegram Long Polling active as @${telegramRuntime.username || 'bot'}`);
          poll();
        });
    })
    .catch((err) => {
      if (myGen !== telegramPollGeneration) return;
      telegramRuntime.active = false;
      telegramRuntime.error = err instanceof Error ? err.message : 'Telegram network error';
      console.error('Telegram startup error:', telegramRuntime.error);
    });
}

createServer().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
