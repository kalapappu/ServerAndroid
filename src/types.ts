export type WorkspaceTab = 'research' | 'listing' | 'mockups' | 'packs' | 'automation' | 'report' | 'assistant' | 'settings';

export type AiProvider =
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'github'
  | 'mistral'
  | 'nvidia'
  | 'cloudflare';

export interface ProviderModelPref {
  mode: string;
  manualModel: string;
}

export interface UserWorkspaceSettings {
  etsyShopName: string;
  etsyCountry: string;
  currency: string;
  defaultProvider: AiProvider;
  defaultGeminiModel: string;
  defaultOpenRouterModel: string;
  customGeminiModel: string;
  customOpenRouterModel: string;
  providerModels?: Partial<Record<AiProvider, ProviderModelPref>>;
  defaultTargetMargin: number;
}

export type ShopSafetyProfile = 'new_shop' | 'established_shop';

export interface LicenseSession {
  key: string;
  deviceId: string;
  valid: boolean;
  status: string;
  plan: string;
  customer: string;
  maxSeats: number;
  maxShops?: number;
  expiresAt: string | null;
  verifiedAt: string;
}

export interface PublicEtsyShop {
  shopId: string;
  shopName: string;
  connectedAt: string;
  locked: boolean;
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

export interface EtsyQueueItem {
  id: string;
  shopId: string;
  shopName: string;
  title: string;
  description: string;
  tags: string[];
  price: number;
  quantity: number;
  publishMode: 'draft' | 'active';
  listingType?: 'physical' | 'download';
  taxonomyId?: number;
  whoMade?: 'i_did' | 'someone_else' | 'collective';
  whenMade?: 'made_to_order' | '2020_2026' | '2010_2019' | 'before_2007';
  categoryNotice?: string;
  status: 'pending_confirm' | 'queued' | 'publishing' | 'completed' | 'paused' | 'failed' | 'cancelled';
  trademarkWarnings: string[];
  createdAt: string;
  scheduledFor?: string;
  completedAt?: string;
  etsyListingId?: string;
  error?: string;
  sourceChannel: 'app' | 'telegram' | 'whatsapp' | 'console';
  media?: DraftMediaBundle;
  mediaUploadSummary?: string;
}

export interface EtsyRestrictionAlert {
  id: string;
  shopId: string;
  shopName: string;
  code: string;
  message: string;
  timestamp: string;
  resolved?: boolean;
}

export interface ShopBindingInfo {
  shopId: string;
  shopName: string;
  boundAt: string;
}

export interface EtsySafetyState {
  maxShops: number;
  licensePlan: string;
  lockedShops: PublicEtsyShop[];
  activeShopId: string | null;
  shopBinding?: ShopBindingInfo | null;
  queue: EtsyQueueItem[];
  alerts: EtsyRestrictionAlert[];
}

export interface ServerConfigStatus {
  gemini: boolean;
  groq?: boolean;
  openrouter: boolean;
  github?: boolean;
  mistral?: boolean;
  nvidia?: boolean;
  cloudflareText?: boolean;
  etsyKeystring: boolean;
  etsyOAuth: boolean;
  etsyShopConnected?: boolean;
  etsyShopName?: string | null;
  etsyLockedShopCount?: number;
  etsyMaxShops?: number;
  etsyActiveAlerts?: number;
  telegram: boolean;
  telegramConnected?: boolean;
  telegramBotUsername?: string | null;
  telegramError?: string | null;
  whatsappCloud: boolean;
  keyvaultConfigured: boolean;
  bridgeSecretRequired: boolean;
  appUrl: string;
}

export interface ProviderModelsInfo {
  configured: boolean;
  label: string;
  defaultModel: string;
  models: string[];
  live: boolean;
}

export interface EtsyMarketListing {
  id: string;
  title: string;
  price: number;
  currency: string;
  favorites: number;
  views: number;
  tags: string[];
  shopName: string;
  url: string;
  source: 'etsy_api' | 'web_grounding' | 'chrome_bridge';
  badges?: string[];
  inCarts?: string;
  capturedAt?: string;
  isDigital?: boolean | null;
  createdAtSec?: number | null;
  estSales?: number | null;
}

export interface TagFrequency {
  tag: string;
  count: number;
}

export interface PriceSweetSpot {
  bandLabel: string;
  min: number;
  max: number;
  favoritesShare: number;
  listingCount: number;
}

export interface NicheResearchResult {
  keyword: string;
  source: 'etsy_api' | 'web_grounding';
  totalFound: number;
  avgPrice: number;
  minPrice: number;
  maxPrice: number;
  avgFavorites: number;
  priceSweetSpot?: PriceSweetSpot | null;
  trendDirection?: 'rising' | 'flat' | 'falling' | null;
  trendNote?: string | null;
  competitionSummary: string;
  marketInsights: string[];
  topTags: TagFrequency[];
  listings: EtsyMarketListing[];
  groundingSources?: Array<{ title: string; uri: string }>;
  aiProviderUsed?: AiProvider;
  aiModelUsed?: string;
  usedLiveWebSearch?: boolean;
  fetchedAt: string;
}

export interface ShopAnalysisResult {
  shopName: string;
  source: 'etsy_api' | 'web_grounding';
  salesCount: number | null;
  estimatedSales?: number | null;
  listingActiveCount: number | null;
  reviewAverage: number | null;
  reviewCount: number | null;
  currency: string;
  url: string;
  summary: string;
  topKeywords: string[];
  recentListings: EtsyMarketListing[];
  groundingSources?: Array<{ title: string; uri: string }>;
  aiProviderUsed?: AiProvider;
  aiModelUsed?: string;
  usedLiveWebSearch?: boolean;
}

export interface TrendingSnapshot {
  id: string;
  keyword: string;
  date: string;
  avgPrice: number;
  totalFound: number;
  opportunityScore: number;
  source: 'etsy_api' | 'web_grounding';
}

export interface WatchlistItem {
  id: string;
  type: 'keyword' | 'shop';
  target: string;
  addedAt: string;
  lastCheckedAt?: string | null;
  lastAvgPrice?: number | null;
  lastOpportunityScore?: number | null;
  lastSalesSignal?: number | null;
  lastTotalFound?: number | null;
  lastSource?: string | null;
}

export interface WatchlistAlert {
  id: string;
  watchlistId: string;
  type: 'keyword' | 'shop';
  target: string;
  message: string;
  createdAt: string;
  read?: boolean;
}

export interface GeneratedListing {
  title: string;
  tags: string[];
  description: string;
  materials: string[];
  categoryPath: string;
  suggestedPrice: number;
  pricingRationale: string;
  faq: Array<{ question: string; answer: string }>;
  provider: AiProvider;
  model: string;
}

export interface MockupRender {
  id: string;
  sceneId: string;
  sceneName: string;
  dataUrl: string;
  createdAt: string;
}

export interface LaunchPack {
  id: string;
  name: string;
  keyword: string;
  productType: string;
  status: 'draft' | 'ready' | 'pushed';
  listing: GeneratedListing;
  costOfGoods: number;
  shippingCost: number;
  targetPrice: number;
  mockups: MockupRender[];
  createdAt: string;
  updatedAt: string;
}

export interface CommandLogEntry {
  id: string;
  channel: 'console' | 'telegram' | 'whatsapp' | 'universal';
  command: string;
  reply: string;
  timestamp: string;
  ok: boolean;
}

export interface AiMockupStatus {
  dailyCap: number;
  todayUsed: number;
  remaining: number;
  providers: {
    cloudflare: boolean;
    pollinations: boolean;
    leonardo: boolean;
    nanoBanana: boolean;
    studioCompositor: boolean;
  };
}

export interface MediaAssetRecord {
  id: string;
  slot: 'thumbnail' | 'mockup' | 'video';
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec?: number;
  url: string;
  uploadedAt: string;
}

export interface DraftMediaBundle {
  thumbnail?: MediaAssetRecord | null;
  mockups: MediaAssetRecord[];
  video?: MediaAssetRecord | null;
}

export interface ApiKeyStatusEntry {
  configured: boolean;
  masked: string;
}

export interface ApiKeysStatusResponse {
  setupCompleted: boolean;
  envFilePath?: string;
  telegramConnected: boolean;
  telegramBotUsername: string | null;
  telegramError: string | null;
  keys: {
    GEMINI_API_KEY: ApiKeyStatusEntry;
    GROQ_API_KEY: ApiKeyStatusEntry;
    OPENROUTER_API_KEY: ApiKeyStatusEntry;
    GITHUB_MODELS_TOKEN: ApiKeyStatusEntry;
    MISTRAL_API_KEY: ApiKeyStatusEntry;
    NVIDIA_API_KEY: ApiKeyStatusEntry;
    CLOUDFLARE_ACCOUNT_ID: ApiKeyStatusEntry;
    CLOUDFLARE_API_TOKEN: ApiKeyStatusEntry;
    TELEGRAM_BOT_TOKEN: ApiKeyStatusEntry;
    TELEGRAM_ALLOWED_CHAT_ID: ApiKeyStatusEntry;
    ETSY_API_KEYSTRING: ApiKeyStatusEntry;
    ETSY_SHARED_SECRET: ApiKeyStatusEntry;
    POLLINATIONS_API_KEY: ApiKeyStatusEntry;
    LEONARDO_API_KEY: ApiKeyStatusEntry;
  };
}

export interface AiMockupGenerateResponse {
  ok: boolean;
  provider: string;
  providerId: 'cloudflare' | 'puter' | 'pollinations' | 'leonardo' | 'nano_banana' | 'studio_compositor' | 'prompt_fallback';
  messageRomanUrdu: string;
  imageDataUrl?: string;
  sceneId?: string;
  useClientCompositor?: boolean;
  promptUsed: string;
  fallbackPrompt?: string;
  todayUsed: number;
  dailyCap: number;
  attempts: string[];
}

export type MockupTemplateCategory = 'Digital Art' | 'Physical Products';

export type MockupTemplateSubgroup =
  | 'Wall Art and Prints'
  | 'Digital Products'
  | 'Physical Products'
  | 'Custom';

export type MockupTemplateSurfaceKind = 'fabric_paper' | 'glass_frame' | 'screen';

export type MockupOfflineBackdropType =
  | 'wall_frame_sofa'
  | 'wall_frame_bed'
  | 'wall_frame_nursery'
  | 'gallery_wall_3'
  | 'desk_leaning_frame'
  | 'console_frame'
  | 'kitchen_frame'
  | 'closeup_frame'
  | 'poster_hanger'
  | 'canvas_wall'
  | 'open_planner'
  | 'tablet_desk'
  | 'phone_hand'
  | 'laptop_desk'
  | 'wedding_flatlay'
  | 'shelf_card'
  | 'sticker_flatlay'
  | 'clipboard_sheet'
  | 'notebook_bookmark'
  | 'whats_included_bg'
  | 'tshirt_folded'
  | 'tshirt_hanger'
  | 'hoodie_flatlay'
  | 'mug_counter'
  | 'mug_desk'
  | 'tote_chair'
  | 'pillow_sofa'
  | 'tumbler_outdoor'
  | 'phone_case_marble'
  | 'laptop_sticker'
  | 'cap_wood'
  | 'necklace_card'
  | 'candle_label'
  | 'card_envelope'
  | 'wooden_sign'
  | 'generic_studio';

export interface MockupTemplatePlacement {
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  skewX: number;
  skewY: number;
  opacity: number;
  blendMode: GlobalCompositeOperation;
  glassSheen: boolean;
  flipScene: boolean;
}

export interface MockupTemplateOfflineStyle {
  backdropType: MockupOfflineBackdropType;
  wallTop: string;
  wallBottom: string;
  surfaceColor: string;
  frameColor: string;
  accentColor: string;
}

export interface MockupTemplate {
  id: string;
  number?: number;
  name: string;
  category: MockupTemplateCategory;
  subgroup: MockupTemplateSubgroup;
  productType: string;
  scenePrompt: string;
  surfaceKind: MockupTemplateSurfaceKind;
  isBuiltIn: boolean;
  placement: MockupTemplatePlacement;
  offlineStyle: MockupTemplateOfflineStyle;
  aiSceneUrl?: string | null;
  updatedAt?: string;
}

export interface MockupTemplatesStoreState {
  customTemplates: MockupTemplate[];
  builtInOverrides: Record<string, Partial<MockupTemplate>>;
}
