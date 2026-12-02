import React, { useEffect, useState } from 'react';
import { Check, Copy, Image as ImageIcon, Plus, RefreshCw, Save, Sparkles, X } from 'lucide-react';
import type {
  AiProvider,
  GeneratedListing,
  LaunchPack,
  ProviderModelsInfo,
  ServerConfigStatus,
  UserWorkspaceSettings,
} from '../types';
import { ListingMediaUploader } from './ListingMediaUploader';

interface ListingBuilderPanelProps {
  config: ServerConfigStatus | null;
  defaultSettings?: UserWorkspaceSettings;
  initialSeed?: { keyword: string; seedTags: string[]; avgPrice?: number } | null;
  editingPack?: LaunchPack | null;
  onPackSaved: (pack: LaunchPack) => void;
  onOpenMockupStudio: (pack: LaunchPack) => void;
}

const PROVIDER_LIST: Array<{ id: AiProvider; short: string; defaultModel: string; fallbackModels: string[] }> = [
  { id: 'gemini', short: 'Gemini', defaultModel: '', fallbackModels: [] },
  { id: 'groq', short: 'Groq', defaultModel: '', fallbackModels: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'] },
  { id: 'openrouter', short: 'OpenRouter', defaultModel: '', fallbackModels: ['openrouter/free'] },
  { id: 'github', short: 'GitHub', defaultModel: '', fallbackModels: ['openai/gpt-4o-mini', 'meta/llama-3.3-70b-instruct'] },
  { id: 'mistral', short: 'Mistral', defaultModel: '', fallbackModels: ['mistral-small-latest'] },
  { id: 'nvidia', short: 'NVIDIA', defaultModel: '', fallbackModels: [] },
  {
    id: 'cloudflare',
    short: 'Cloudflare',
    defaultModel: '',
    fallbackModels: ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct-fast'],
  },
];

// SPEC 6: dropdown me SIRF model ID nahi — provider tag + ek lafz kaam (misal "llama-3.3-70b-versatile — Groq · damdar").
function modelRoleLabel(modelId: string): string {
  const id = modelId.toLowerCase();
  if (id.includes('free')) return 'muft-auto';
  if (id.includes('image')) return 'tasveer';
  if (id.includes('lite') || id.includes('mini') || id.includes('8b') || id.includes('instant') || id.includes('small')) return 'tez-sasta';
  if (id.includes('pro') || id.includes('70b') || id.includes('large') || id.includes('medium') || id.includes('24b')) return 'damdar';
  if (id.includes('flash')) return 'tez';
  return 'live';
}

export function ListingBuilderPanel({
  config,
  defaultSettings,
  initialSeed,
  editingPack,
  onPackSaved,
  onOpenMockupStudio,
}: ListingBuilderPanelProps) {
  const [provider, setProvider] = useState<AiProvider>(defaultSettings?.defaultProvider || 'gemini');
  const [userPickedProvider, setUserPickedProvider] = useState(false);

  // Respect user's saved defaultProvider whenever it has a key configured; only fallback if unconfigured
  useEffect(() => {
    if (userPickedProvider || !config) return;
    const savedPref = defaultSettings?.defaultProvider || 'gemini';
    const hasKey = (p: AiProvider): boolean => {
      if (p === 'gemini') return Boolean(config.gemini);
      if (p === 'groq') return Boolean(config.groq);
      if (p === 'openrouter') return Boolean(config.openrouter);
      if (p === 'github') return Boolean(config.github);
      if (p === 'mistral') return Boolean(config.mistral);
      if (p === 'nvidia') return Boolean(config.nvidia);
      if (p === 'cloudflare') return Boolean(config.cloudflareText);
      return false;
    };
    if (hasKey(savedPref)) {
      setProvider(savedPref);
      return;
    }
    const order: AiProvider[] = ['gemini', 'groq', 'openrouter', 'github', 'mistral', 'nvidia', 'cloudflare'];
    const firstReady = order.find((p) => hasKey(p));
    if (firstReady) setProvider(firstReady);
  }, [
    userPickedProvider,
    defaultSettings?.defaultProvider,
    config?.mistral,
    config?.nvidia,
    config?.groq,
    config?.openrouter,
    config?.gemini,
    config?.github,
    config?.cloudflareText,
  ]);

  const [selectedModels, setSelectedModels] = useState<Record<AiProvider, string>>(() => ({
    gemini: defaultSettings?.providerModels?.gemini?.mode || defaultSettings?.defaultGeminiModel || 'auto',
    groq: defaultSettings?.providerModels?.groq?.mode || 'auto',
    openrouter: defaultSettings?.providerModels?.openrouter?.mode || defaultSettings?.defaultOpenRouterModel || 'auto',
    github: defaultSettings?.providerModels?.github?.mode || 'auto',
    mistral: defaultSettings?.providerModels?.mistral?.mode || 'auto',
    nvidia: defaultSettings?.providerModels?.nvidia?.mode || 'auto',
    cloudflare: defaultSettings?.providerModels?.cloudflare?.mode || 'auto',
  }));
  const [liveModelsMap, setLiveModelsMap] = useState<Partial<Record<AiProvider, ProviderModelsInfo>>>({});
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [savingModelPref, setSavingModelPref] = useState(false);
  const [savedModelPrefToast, setSavedModelPrefToast] = useState(false);
  const [customModelIds, setCustomModelIds] = useState<Record<AiProvider, string>>(() => ({
    gemini: defaultSettings?.providerModels?.gemini?.manualModel ?? defaultSettings?.customGeminiModel ?? '',
    groq: defaultSettings?.providerModels?.groq?.manualModel ?? '',
    openrouter: defaultSettings?.providerModels?.openrouter?.manualModel ?? defaultSettings?.customOpenRouterModel ?? '',
    github: defaultSettings?.providerModels?.github?.manualModel ?? '',
    mistral: defaultSettings?.providerModels?.mistral?.manualModel ?? '',
    nvidia: defaultSettings?.providerModels?.nvidia?.manualModel ?? '',
    cloudflare: defaultSettings?.providerModels?.cloudflare?.manualModel ?? '',
  }));

  const applySavedPrefsMap = (prefs: Partial<Record<AiProvider, { mode?: string; manualModel?: string }>>) => {
    setSelectedModels((prev) => {
      const next = { ...prev };
      for (const p of PROVIDER_LIST) {
        const entry = prefs[p.id];
        if (entry?.mode) next[p.id] = entry.mode;
      }
      return next;
    });
    setCustomModelIds((prev) => {
      const next = { ...prev };
      for (const p of PROVIDER_LIST) {
        const entry = prefs[p.id];
        if (typeof entry?.manualModel === 'string') next[p.id] = entry.manualModel;
      }
      return next;
    });
  };

  const persistProviderModelPref = async (targetProvider: AiProvider, modeVal: string, manualVal: string) => {
    setSavingModelPref(true);
    try {
      const cleanManual = manualVal.trim();
      await fetch('/api/ai/model-prefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: targetProvider, mode: modeVal, manualModel: cleanManual }),
      });
      try {
        const raw = localStorage.getItem('pappu_etsy_settings_v1');
        const parsed = raw ? JSON.parse(raw) : {};
        const nextMap = {
          ...(parsed.providerModels || {}),
          [targetProvider]: { mode: modeVal, manualModel: cleanManual },
        };
        const updated = {
          ...parsed,
          providerModels: nextMap,
          ...(targetProvider === 'gemini'
            ? { defaultGeminiModel: modeVal, customGeminiModel: cleanManual }
            : {}),
          ...(targetProvider === 'openrouter'
            ? { defaultOpenRouterModel: modeVal, customOpenRouterModel: cleanManual }
            : {}),
        };
        localStorage.setItem('pappu_etsy_settings_v1', JSON.stringify(updated));
      } catch {
        // Ignore storage error
      }
      setSavedModelPrefToast(true);
      setTimeout(() => setSavedModelPrefToast(false), 1800);
    } finally {
      setSavingModelPref(false);
    }
  };

  const fetchLiveModels = async (force = false) => {
    setRefreshingModels(true);
    try {
      const resp = await fetch(`/api/ai/models${force ? '?refresh=1' : ''}`);
      if (!resp.ok) return;
      const data = await resp.json();
      if (data?.providers) {
        setLiveModelsMap(data.providers as Partial<Record<AiProvider, ProviderModelsInfo>>);
      }
      if (!force && data?.savedPrefs && typeof data.savedPrefs === 'object') {
        applySavedPrefsMap(data.savedPrefs);
      }
    } catch {
      // Keep built-in safe defaults
    } finally {
      setRefreshingModels(false);
    }
  };

  useEffect(() => {
    fetchLiveModels(false);
    const onKeys = () => fetchLiveModels(true);
    const onPrefs = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (detail && typeof detail === 'object') applySavedPrefsMap(detail);
    };
    window.addEventListener('pappu-keys-updated', onKeys);
    window.addEventListener('pappu-model-prefs-updated', onPrefs);
    return () => {
      window.removeEventListener('pappu-keys-updated', onKeys);
      window.removeEventListener('pappu-model-prefs-updated', onPrefs);
    };
  }, []);

  const [productIdea, setProductIdea] = useState('');
  const [productType, setProductType] = useState('Print-on-Demand Apparel / Merch');
  const [targetAudience, setTargetAudience] = useState('Gift buyers, minimalist lifestyle shoppers');
  const [seedTagsText, setSeedTagsText] = useState('');

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listing, setListing] = useState<GeneratedListing | null>(null);

  // Editable pricing & profit math
  const [targetPrice, setTargetPrice] = useState(28.99);
  const [costOfGoods, setCostOfGoods] = useState(9.5);
  const [shippingCost, setShippingCost] = useState(4.25);
  const [newTagInput, setNewTagInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Dynamic Etsy API metadata (auto-synced with productType, editable before queueing)
  const [etsyListingType, setEtsyListingType] = useState<'physical' | 'download'>('physical');
  const [etsyWhoMade, setEtsyWhoMade] = useState<'i_did' | 'someone_else' | 'collective'>('i_did');
  const [etsyWhenMade, setEtsyWhenMade] = useState<'made_to_order' | '2020_2026' | '2010_2019' | 'before_2007'>('made_to_order');
  const [etsyTaxonomyId, setEtsyTaxonomyId] = useState('');

  useEffect(() => {
    const isDigital = /digital|printable|download/i.test(productType);
    setEtsyListingType(isDigital ? 'download' : 'physical');
    setEtsyWhenMade(isDigital ? '2020_2026' : 'made_to_order');
  }, [productType]);

  useEffect(() => {
    if (initialSeed) {
      setProductIdea(initialSeed.keyword);
      setSeedTagsText(initialSeed.seedTags.join(', '));
      if (initialSeed.avgPrice && initialSeed.avgPrice > 0) {
        setTargetPrice(Number(initialSeed.avgPrice.toFixed(2)));
      }
    }
  }, [initialSeed]);

  useEffect(() => {
    if (editingPack) {
      setProductIdea(editingPack.keyword || editingPack.name);
      setProductType(editingPack.productType);
      setListing(editingPack.listing);
      setTargetPrice(editingPack.targetPrice);
      setCostOfGoods(editingPack.costOfGoods);
      setShippingCost(editingPack.shippingCost);
    }
  }, [editingPack]);

  const currentMeta = PROVIDER_LIST.find((p) => p.id === provider) || PROVIDER_LIST[0];
  const currentLiveInfo = liveModelsMap[provider];
  const currentModelOptions = Array.from(
    new Set([
      ...(currentLiveInfo?.models || []),
      ...currentMeta.fallbackModels,
    ])
  );
  const selectedModelForProvider = selectedModels[provider] || 'auto';
  const customIdForProvider = (customModelIds[provider] || '').trim();
  // auto = server live official list se khud uthata hai (koi fixed default nahi).
  // manual = user ka likha model ID pehle try hota hai, phir live + backup.
  const activeModel =
    selectedModelForProvider === 'manual'
      ? customIdForProvider || undefined
      : selectedModelForProvider === 'auto'
        ? undefined
        : selectedModelForProvider;

  const isProviderReady = (id: AiProvider): boolean => {
    if (id === 'gemini') return Boolean(config?.gemini);
    if (id === 'groq') return Boolean(config?.groq);
    if (id === 'openrouter') return Boolean(config?.openrouter);
    if (id === 'github') return Boolean(config?.github);
    if (id === 'mistral') return Boolean(config?.mistral);
    if (id === 'nvidia') return Boolean(config?.nvidia);
    if (id === 'cloudflare') return Boolean(config?.cloudflareText);
    return false;
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productIdea.trim()) {
      setError('Enter a product idea or keyword first.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const seedTags = seedTagsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const resp = await fetch('/api/ai/listing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productIdea: productIdea.trim(),
          productType,
          targetAudience,
          seedTags,
          avgMarketPrice: targetPrice,
          provider,
          model: activeModel,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to generate Etsy SEO listing.');
      }
      const generated = data as GeneratedListing;
      setListing(generated);
      if (generated.suggestedPrice > 0) {
        setTargetPrice(Number(generated.suggestedPrice.toFixed(2)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Listing generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleAddTag = () => {
    if (!listing) return;
    const cleaned = newTagInput.trim().toLowerCase().slice(0, 20);
    if (!cleaned || listing.tags.includes(cleaned) || listing.tags.length >= 13) return;
    setListing({ ...listing, tags: [...listing.tags, cleaned] });
    setNewTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    if (!listing) return;
    setListing({ ...listing, tags: listing.tags.filter((t) => t !== tagToRemove) });
  };

  const handleSavePack = async (openMockupsAfter = false) => {
    if (!listing) return;
    setSaving(true);
    try {
      const payload = {
        id: editingPack?.id,
        name: listing.title.slice(0, 64),
        keyword: productIdea.trim(),
        productType,
        status: 'ready' as const,
        listing,
        costOfGoods,
        shippingCost,
        targetPrice,
        mockups: editingPack?.mockups || [],
      };
      const resp = await fetch('/api/packs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Save failed');
      onPackSaved(data.pack as LaunchPack);
      setSavedFeedback(true);
      setTimeout(() => setSavedFeedback(false), 2000);
      if (openMockupsAfter) {
        onOpenMockupStudio(data.pack as LaunchPack);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save Launch Pack.');
    } finally {
      setSaving(false);
    }
  };

  const [queueing, setQueueing] = useState(false);
  const [queueBanner, setQueueBanner] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const handleQueueToEtsy = async () => {
    if (!listing) return;
    setQueueing(true);
    setQueueBanner(null);
    try {
      const parsedTax = Number(etsyTaxonomyId.trim());
      const resp = await fetch('/api/etsy/queue/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: listing.title,
          description: listing.description,
          tags: listing.tags,
          price: targetPrice || listing.suggestedPrice || 24.99,
          quantity: 5,
          productType,
          categoryPath: listing.categoryPath,
          listingType: etsyListingType,
          whoMade: etsyWhoMade,
          whenMade: etsyWhenMade,
          taxonomyId: Number.isInteger(parsedTax) && parsedTax > 0 ? parsedTax : undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setQueueBanner({ type: 'err', text: data.error || 'Could not queue listing to Etsy.' });
        return;
      }
      if (Array.isArray(data.item?.tags) && data.item.tags.length === 13) {
        setListing((prev) => (prev ? { ...prev, tags: data.item.tags } : prev));
      }
      const tmList: string[] = Array.isArray(data.trademarkWarnings) ? data.trademarkWarnings : [];
      const catNote = data.categoryNotice ? ` · ${data.categoryNotice}` : '';
      if (tmList.length > 0) {
        setQueueBanner({
          type: 'warn',
          text: `Queued (~${data.delayMinutes} min human delay, Today ${data.todayUsed}/${data.dailyCap}) — AHTIYAT: Trademark terms detected [${tmList.join(', ')}]! Cancel from Settings if unintended.${catNote}`,
        });
      } else {
        setQueueBanner({
          type: 'ok',
          text: `Queued at Human Speed (~${data.delayMinutes} min delay) as ${data.item?.publishMode?.toUpperCase() || 'DRAFT'} (${data.item?.listingType?.toUpperCase() || etsyListingType.toUpperCase()}) · Quota: ${data.todayUsed}/${data.dailyCap} today.${catNote}`,
        });
      }
    } catch (err) {
      setQueueBanner({ type: 'err', text: err instanceof Error ? err.message : 'Queue request failed.' });
    } finally {
      setQueueing(false);
    }
  };

  const copyText = (field: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1500);
  };

  // Real Etsy seller fee breakdown
  const listingFee = 0.2;
  const transactionFee = targetPrice * 0.065;
  const paymentFee = targetPrice * 0.03 + 0.25;
  const totalEtsyFees = listingFee + transactionFee + paymentFee;
  const netProfit = targetPrice - costOfGoods - shippingCost - totalEtsyFees;
  const profitMargin = targetPrice > 0 ? (netProfit / targetPrice) * 100 : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Configuration & Brief */}
      <form onSubmit={handleGenerate} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">AI Provider &amp; Product Brief</h2>
          <p className="mt-1 text-xs text-slate-500">
            Supports both free-tier and paid keys configured in Settings → Secrets.
          </p>
        </div>

        {/* 7-Provider Switcher + Live Auto-Discovered Model Picker */}
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-1.5 bg-slate-100 rounded-lg">
            {PROVIDER_LIST.map((p) => {
              const ready = isProviderReady(p.id);
              const active = provider === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setUserPickedProvider(true);
                    setProvider(p.id);
                  }}
                  className={`py-1.5 px-2 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap flex items-center justify-center gap-1 ${
                    active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>{p.short}</span>
                  <span className={`w-1.5 h-1.5 rounded-full ${ready ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                </button>
              );
            })}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-700">
                {currentMeta.short} Model{' '}
                {currentLiveInfo?.live ? (
                  <span className="text-[10px] font-normal text-emerald-600">· Live from official site</span>
                ) : null}
              </label>
              <button
                type="button"
                onClick={() => fetchLiveModels(true)}
                disabled={refreshingModels}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-700 hover:underline disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${refreshingModels ? 'animate-spin' : ''}`} />
                <span>Sync Models</span>
              </button>
            </div>
            <select
              value={
                selectedModelForProvider === 'manual'
                  ? 'manual'
                  : selectedModelForProvider === 'auto'
                    ? 'auto'
                    : currentModelOptions.includes(selectedModelForProvider)
                      ? selectedModelForProvider
                      : 'auto'
              }
              onChange={(e) => {
                const nextMode = e.target.value;
                setSelectedModels((prev) => ({ ...prev, [provider]: nextMode }));
                if (nextMode !== 'manual') {
                  void persistProviderModelPref(provider, nextMode, customModelIds[provider] || '');
                }
              }}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              <option value="auto">Auto (live se khud — recommended)</option>
              {currentModelOptions.map((mId) => (
                <option key={mId} value={mId}>
                  {mId} — {currentMeta.short} · {modelRoleLabel(mId)}
                </option>
              ))}
              <option value="manual">Manual Model ID (khud likhein)...</option>
            </select>
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-700">
                Manual Model Name ({currentMeta.short} — Save karein taa-ke bar bar update na karna pare):
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={customModelIds[provider] || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomModelIds((prev) => ({ ...prev, [provider]: val }));
                    setSelectedModels((prev) => ({ ...prev, [provider]: val.trim() ? 'manual' : 'auto' }));
                  }}
                  placeholder={
                    provider === 'openrouter'
                      ? 'e.g. openrouter/free or model:free'
                      : provider === 'gemini'
                        ? 'e.g. live Gemini model ID'
                        : provider === 'cloudflare'
                          ? 'e.g. @cf/meta/llama-3.3-70b-instruct-fp8-fast'
                          : 'e.g. model-id yahan likhein'
                  }
                  className="flex-1 min-w-0 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900"
                />
                <button
                  type="button"
                  disabled={savingModelPref}
                  onClick={() =>
                    persistProviderModelPref(
                      provider,
                      (customModelIds[provider] || '').trim() ? 'manual' : selectedModelForProvider,
                      customModelIds[provider] || ''
                    )
                  }
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 shrink-0"
                >
                  {savedModelPrefToast ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Auto = official live list se khud uthta hai, model purana hone par software change nahi karna parta. Manual = aapka likha ID pehle try hota hai.{' '}
              {currentLiveInfo?.live ? (
                <span className="text-emerald-600">Live list connected ✓</span>
              ) : (
                <span>Live list na mile to backup list chalti hai.</span>
              )}
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Product Idea / Primary Keyword</label>
            <input
              type="text"
              value={productIdea}
              onChange={(e) => setProductIdea(e.target.value)}
              placeholder="e.g. Heavyweight minimalist botanical cotton tote bag"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-600/15"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Product Format</label>
            <select
              value={productType}
              onChange={(e) => setProductType(e.target.value)}
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              <option>Print-on-Demand Apparel / Merch</option>
              <option>Digital Download / Printable</option>
              <option>Framed Wall Art / Poster</option>
              <option>Ceramic Drinkware / Mug</option>
              <option>Handmade Candle / Home Decor</option>
              <option>Personalized Gift Item</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Target Buyer Persona</label>
            <input
              type="text"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Reference Winning Tags (Comma Separated)
            </label>
            <textarea
              rows={2}
              value={seedTagsText}
              onChange={(e) => setSeedTagsText(e.target.value)}
              placeholder="Optional — auto-filled when sent from Niche Research"
              className="w-full px-3.5 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900"
            />
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">{error}</div>
        )}

        <button
          type="submit"
          disabled={generating}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 bg-orange-700 text-white text-sm font-semibold rounded-lg hover:bg-orange-800 transition-colors disabled:opacity-60 whitespace-nowrap"
        >
          <Sparkles className="w-4 h-4" />
          <span>{generating ? 'Generating Etsy SEO Pack...' : 'Generate Complete SEO Listing'}</span>
        </button>
      </form>

      {/* Right: Editable Listing Output + Profit Math */}
      <div className="lg:col-span-7 space-y-6">
        {!listing ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <h3 className="font-display text-base font-semibold text-slate-900">Ready to draft your Etsy listing</h3>
            <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
              Generate an Etsy-compliant 140-character SEO title, exact 13 validated tags, buyer description, and net
              profit margin breakdown.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="text-xs text-slate-500">
                Generated with <span className="font-mono text-slate-800">{listing.provider} / {listing.model}</span>
                <span aria-hidden="true"> · </span>
                <span>{listing.categoryPath}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSavePack(false)}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  {savedFeedback ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{savedFeedback ? 'Saved' : 'Save Launch Pack'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleQueueToEtsy}
                  disabled={queueing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-emerald-700 bg-emerald-700 text-white rounded-lg text-xs font-semibold hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
                >
                  <span>{queueing ? 'Queueing...' : 'Queue to Etsy (Human-Speed)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSavePack(true)}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white rounded-lg text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Save &amp; Create Mockups</span>
                </button>
              </div>
            </div>

            {queueBanner && (
              <div
                className={`rounded-lg px-4 py-2.5 text-xs font-medium border ${
                  queueBanner.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : queueBanner.type === 'warn'
                      ? 'bg-red-50 border-red-400 text-red-800'
                      : 'bg-red-50 border-red-300 text-red-800'
                }`}
              >
                {queueBanner.text}
              </div>
            )}

            {/* Dynamic Etsy API Queue Metadata */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Listing Type</label>
                <select
                  value={etsyListingType}
                  onChange={(e) => setEtsyListingType(e.target.value as 'physical' | 'download')}
                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                >
                  <option value="physical">Physical Item</option>
                  <option value="download">Digital Download</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Who Made</label>
                <select
                  value={etsyWhoMade}
                  onChange={(e) => setEtsyWhoMade(e.target.value as 'i_did' | 'someone_else' | 'collective')}
                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                >
                  <option value="i_did">I did</option>
                  <option value="collective">A member of my shop</option>
                  <option value="someone_else">Another company/person</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">When Made</label>
                <select
                  value={etsyWhenMade}
                  onChange={(e) =>
                    setEtsyWhenMade(e.target.value as 'made_to_order' | '2020_2026' | '2010_2019' | 'before_2007')
                  }
                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                >
                  <option value="made_to_order">Made to Order</option>
                  <option value="2020_2026">2020–2026</option>
                  <option value="2010_2019">2010–2019</option>
                  <option value="before_2007">Vintage (Before 2007)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Taxonomy ID <span className="font-normal text-slate-400">(Optional)</span>
                </label>
                <input
                  type="number"
                  min={1}
                  value={etsyTaxonomyId}
                  onChange={(e) => setEtsyTaxonomyId(e.target.value)}
                  placeholder="Blank = Draft safe"
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900"
                />
              </div>
            </div>

            {/* User Media Upload: 1 Thumbnail (Rank #1) + 4 Mockups (Rank #2-#5) + 8-Sec Video */}
            <ListingMediaUploader />

            {/* SEO Title */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">Etsy SEO Title</label>
                <div className="flex items-center gap-3 text-xs">
                  <span
                    className={`font-mono tabular-nums ${
                      listing.title.length > 140 ? 'text-red-600 font-semibold' : 'text-slate-500'
                    }`}
                  >
                    {listing.title.length} / 140 chars
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('title', listing.title)}
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-orange-700"
                  >
                    {copiedField === 'title' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>Copy</span>
                  </button>
                </div>
              </div>
              <textarea
                rows={2}
                value={listing.title}
                onChange={(e) => setListing({ ...listing, title: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm font-medium border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600"
              />
            </div>

            {/* 13 Validated Tags */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-700">
                  13 Etsy Search Tags ({listing.tags.length}/13 · strictly ≤ 20 chars)
                </span>
                <button
                  type="button"
                  onClick={() => copyText('tags', listing.tags.join(', '))}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-orange-700"
                >
                  {copiedField === 'tags' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Copy Comma List</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {listing.tags.map((tag) => (
                  <div
                    key={tag}
                    className="flex items-center justify-between px-3 py-1.5 border border-slate-200 rounded-md bg-slate-50 text-xs"
                  >
                    <span className="font-mono text-slate-800 truncate">{tag}</span>
                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      <span
                        className={`font-mono tabular-nums ${tag.length > 20 ? 'text-red-600' : 'text-slate-400'}`}
                      >
                        {tag.length}/20
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        aria-label={`Remove tag ${tag}`}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {listing.tags.length < 13 && (
                <div className="mt-2.5 flex gap-2">
                  <input
                    type="text"
                    maxLength={20}
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTag();
                      }
                    }}
                    placeholder="Add tag (max 20 chars)"
                    className="flex-1 px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                  />
                  <button
                    type="button"
                    onClick={handleAddTag}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-md hover:bg-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              )}
            </div>

            {/* Description */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">Buyer-Focused Description</label>
                <button
                  type="button"
                  onClick={() => copyText('desc', listing.description)}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-orange-700"
                >
                  {copiedField === 'desc' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Copy</span>
                </button>
              </div>
              <textarea
                rows={7}
                value={listing.description}
                onChange={(e) => setListing({ ...listing, description: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600"
              />
            </div>

            {/* Etsy Fee & Net Profit Calculator */}
            <div className="pt-5 border-t border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-slate-900">Etsy Fee &amp; Margin Calculator</h3>
                <span className="text-xs text-slate-500">{listing.pricingRationale}</span>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Retail Price ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={targetPrice}
                    onChange={(e) => setTargetPrice(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono text-sm tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Product Cost ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={costOfGoods}
                    onChange={(e) => setCostOfGoods(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono text-sm tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Shipping Cost ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={shippingCost}
                    onChange={(e) => setShippingCost(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono text-sm tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <div className="text-slate-500">Etsy Fees (6.5% + Pay)</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    ${totalEtsyFees.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Total Cost Basis</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    ${(costOfGoods + shippingCost + totalEtsyFees).toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Net Profit / Order</div>
                  <div
                    className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                      netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    ${netProfit.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Net Margin</div>
                  <div
                    className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                      profitMargin >= 25 ? 'text-emerald-700' : profitMargin >= 10 ? 'text-amber-700' : 'text-red-700'
                    }`}
                  >
                    {profitMargin.toFixed(1)}%
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
