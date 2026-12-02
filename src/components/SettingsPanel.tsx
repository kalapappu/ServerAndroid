import React, { useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, Check, ExternalLink, Lock, LogOut, RefreshCw, Save, ShieldAlert, ShieldCheck, Store } from 'lucide-react';
import type {
  AiProvider,
  EtsySafetyState,
  LicenseSession,
  ProviderModelsInfo,
  ServerConfigStatus,
  ShopSafetyProfile,
  UserWorkspaceSettings,
} from '../types';
import { ApiKeysWizard } from './ApiKeysWizard';

interface SettingsPanelProps {
  settings: UserWorkspaceSettings;
  onSaveSettings: (next: UserWorkspaceSettings) => void;
  license: LicenseSession;
  config: ServerConfigStatus | null;
  onSwitchLicense: () => void;
  onOpenAutomation?: () => void;
  onKeysUpdated?: () => void;
}

export function SettingsPanel({
  settings,
  onSaveSettings,
  license,
  config,
  onSwitchLicense,
  onOpenAutomation,
  onKeysUpdated,
}: SettingsPanelProps) {
  const [draft, setDraft] = useState<UserWorkspaceSettings>(settings);
  const [saved, setSaved] = useState(false);
  const [oauthUrl, setOauthUrl] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [loadingOauth, setLoadingOauth] = useState(false);
  const [liveModelsMap, setLiveModelsMap] = useState<Partial<Record<AiProvider, ProviderModelsInfo>>>({});
  const [syncingModels, setSyncingModels] = useState(false);
  const [savedProviderToast, setSavedProviderToast] = useState<AiProvider | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const syncAllLiveModels = async (force = false) => {
    setSyncingModels(true);
    try {
      const resp = await fetch(`/api/ai/models${force ? '?refresh=1' : ''}`);
      if (!resp.ok) return;
      const data = await resp.json();
      if (data?.providers) {
        setLiveModelsMap(data.providers as Partial<Record<AiProvider, ProviderModelsInfo>>);
      }
    } catch {
      // Ignore transient error
    } finally {
      setSyncingModels(false);
    }
  };

  useEffect(() => {
    syncAllLiveModels(false);
    const onKeys = () => syncAllLiveModels(true);
    window.addEventListener('pappu-keys-updated', onKeys);
    return () => window.removeEventListener('pappu-keys-updated', onKeys);
  }, []);

  // Etsy Shop Lock & Anti-Ban Safety State
  const [safetyState, setSafetyState] = useState<EtsySafetyState | null>(null);
  const [safetyProfileDraft, setSafetyProfileDraft] = useState<ShopSafetyProfile>('new_shop');
  const [dailyCapDraft, setDailyCapDraft] = useState<number>(12);
  const [publishModeDraft, setPublishModeDraft] = useState<'draft' | 'active'>('draft');
  const [disclaimerChecked, setDisclaimerChecked] = useState(false);
  const [safetyBusy, setSafetyBusy] = useState(false);
  const [safetyFeedback, setSafetyFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadSafetyState = async (): Promise<EtsySafetyState | null> => {
    try {
      const resp = await fetch('/api/etsy/safety-state');
      if (!resp.ok) return null;
      const data = (await resp.json()) as EtsySafetyState;
      setSafetyState(data);
      const active =
        data.lockedShops.find((s) => s.shopId === data.activeShopId) || data.lockedShops[0] || null;
      if (active) {
        setSafetyProfileDraft(active.safetyProfile);
        setDailyCapDraft(active.dailyCap);
        setPublishModeDraft(active.publishMode);
        setDisclaimerChecked(Boolean(active.disclaimerAccepted));
      }
      return data;
    } catch {
      // Ignore transient error
      return null;
    }
  };

  useEffect(() => {
    loadSafetyState();
  }, []);

  // Auto-refresh Etsy OAuth status in Electron & web (handles external browser where window.opener is null)
  useEffect(() => {
    const refreshAfterOAuth = async () => {
      const data = await loadSafetyState();
      onKeysUpdated?.();
      if (oauthUrl && data && data.lockedShops.length > 0) {
        setOauthUrl(null);
        setOauthError(null);
        setSafetyFeedback({
          type: 'ok',
          text: `Etsy shop connected: ${data.lockedShops[0].shopName}`,
        });
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'ETSY_OAUTH_DONE') {
        void refreshAfterOAuth();
      }
    };

    const handleWindowFocus = () => {
      if (oauthUrl || !config?.etsyShopConnected) {
        void refreshAfterOAuth();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && oauthUrl) {
        void refreshAfterOAuth();
      }
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    let pollTimer: number | null = null;
    if (oauthUrl) {
      pollTimer = window.setInterval(() => {
        void refreshAfterOAuth();
      }, 3000);
    }

    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
    };
  }, [oauthUrl, config?.etsyShopConnected]);

  const handleSelectShop = async (shopId: string) => {
    setSafetyBusy(true);
    setSafetyFeedback(null);
    try {
      const resp = await fetch('/api/etsy/shops/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopId }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setSafetyFeedback({
          type: 'err',
          text: data.error || 'Shop tabdeel nahi ho sakti — 1 License = 1 Shop Lock active hai.',
        });
        return;
      }
      await loadSafetyState();
    } finally {
      setSafetyBusy(false);
    }
  };

  const handleSaveSafetyRules = async () => {
    setSafetyBusy(true);
    setSafetyFeedback(null);
    try {
      const resp = await fetch('/api/etsy/shops/safety', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: safetyState?.activeShopId,
          safetyProfile: safetyProfileDraft,
          dailyCap: dailyCapDraft,
          publishMode: publishModeDraft,
          disclaimerAccepted: disclaimerChecked,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setSafetyFeedback({ type: 'err', text: data.error || 'Could not save Etsy safety settings.' });
        return;
      }
      setSafetyFeedback({ type: 'ok', text: 'Etsy Anti-Ban Safety settings saved!' });
      await loadSafetyState();
    } finally {
      setSafetyBusy(false);
    }
  };

  const handleResumeQueue = async (shopId: string) => {
    setSafetyBusy(true);
    try {
      await fetch('/api/etsy/queue/resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopId }),
      });
      await loadSafetyState();
    } finally {
      setSafetyBusy(false);
    }
  };

  const activeLockedShop =
    safetyState?.lockedShops.find((s) => s.shopId === safetyState.activeShopId) ||
    safetyState?.lockedShops[0] ||
    null;
  const unresolvedAlerts = (safetyState?.alerts || []).filter((a) => !a.resolved);
  const maxShopsAllowed = safetyState?.maxShops || license.maxShops || Math.max(1, license.maxSeats || 1);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(draft);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  const handleConnectEtsy = async () => {
    setLoadingOauth(true);
    setOauthError(null);
    try {
      const resp = await fetch('/api/etsy/oauth/url');
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not generate Etsy authorization link.');
      setOauthUrl(data.url);
    } catch (err) {
      setOauthError(err instanceof Error ? err.message : 'Etsy OAuth link failed.');
    } finally {
      setLoadingOauth(false);
    }
  };

  const maskedKey =
    license.key.length > 10 ? `${license.key.slice(0, 10)}-•••••-${license.key.slice(-5)}` : license.key;

  const readinessRows = [
    {
      label: 'KeyVault License Server',
      secret: 'KEYVAULT_VERIFY_URL',
      active: Boolean(config?.keyvaultConfigured),
    },
    {
      label: 'Gemini AI (Free & Paid · Primary)',
      secret: 'GEMINI_API_KEY',
      active: Boolean(config?.gemini),
    },
    {
      label: 'Groq AI (Free Ultra-Fast Llama 3.3)',
      secret: 'GROQ_API_KEY',
      active: Boolean(config?.groq),
    },
    {
      label: 'OpenRouter AI (Auto Free & Paid)',
      secret: 'OPENROUTER_API_KEY',
      active: Boolean(config?.openrouter),
    },
    {
      label: 'GitHub Models (Free GPT-4o Mini)',
      secret: 'GITHUB_MODELS_TOKEN',
      active: Boolean(config?.github),
    },
    {
      label: 'Mistral AI (Free Tier)',
      secret: 'MISTRAL_API_KEY',
      active: Boolean(config?.mistral),
    },
    {
      label: 'NVIDIA NIM (Free Credits)',
      secret: 'NVIDIA_API_KEY',
      active: Boolean(config?.nvidia),
    },
    {
      label: 'Cloudflare AI (FLUX Mockups + Free Llama Text)',
      secret: 'CLOUDFLARE_API_TOKEN',
      active: Boolean(config?.cloudflareText),
    },
    {
      label: 'Etsy Open API v3 Keystring',
      secret: 'ETSY_API_KEYSTRING',
      active: Boolean(config?.etsyKeystring),
    },
    {
      label: 'Telegram Bot Commands',
      secret: 'TELEGRAM_BOT_TOKEN',
      active: Boolean(config?.telegram),
    },
    {
      label: 'WhatsApp Cloud API Webhook',
      secret: 'WHATSAPP_ACCESS_TOKEN',
      active: Boolean(config?.whatsappCloud),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Step 1 — API Keys (Add/Update anytime without uninstall or restart) */}
      <div className="space-y-2">
        <div className="text-xs font-bold uppercase tracking-wider text-cyan-600">Step 1 — API Keys</div>
        <ApiKeysWizard mode="settings" onKeysUpdated={onKeysUpdated} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Etsy Account Profile & Default AI Preferences */}
        <form onSubmit={handleSave} className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Etsy Account &amp; Workspace Preferences
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Saved locally for this user profile across Research, SEO Builder, and Mockup Studio.
              </p>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 transition-colors whitespace-nowrap"
            >
              {saved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              <span>{saved ? 'Saved' : 'Save Settings'}</span>
            </button>
          </div>

          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Store className="w-4 h-4 text-orange-700" />
              <span>Etsy Seller Account Details</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Etsy Shop Name (Optional before shop launch)
                </label>
                <input
                  type="text"
                  value={draft.etsyShopName}
                  onChange={(e) => setDraft({ ...draft, etsyShopName: e.target.value })}
                  placeholder="e.g. PappuCraftStudio"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Primary Target Market</label>
                <select
                  value={draft.etsyCountry}
                  onChange={(e) => setDraft({ ...draft, etsyCountry: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  <option value="United States">United States (USD)</option>
                  <option value="United Kingdom">United Kingdom (GBP)</option>
                  <option value="Canada">Canada (CAD)</option>
                  <option value="European Union">European Union (EUR)</option>
                  <option value="Australia">Australia (AUD)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Store Currency</label>
                <select
                  value={draft.currency}
                  onChange={(e) => setDraft({ ...draft, currency: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  <option value="USD">USD ($)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="CAD">CAD ($)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Target Net Margin (%)</label>
                <input
                  type="number"
                  min={5}
                  max={90}
                  value={draft.defaultTargetMargin}
                  onChange={(e) => setDraft({ ...draft, defaultTargetMargin: Number(e.target.value) || 30 })}
                  className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900"
                />
              </div>
            </div>
          </div>

          {/* Step 2 — Etsy Shop Connection & Safety */}
          <div className="pt-5 border-t border-slate-100 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-600">
              Step 2 — Etsy Shop Connection &amp; Safety
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Official Etsy Account Login (OAuth v3)</h3>
                <p className="text-xs text-slate-500">
                  Connect your Etsy account safely via OAuth once your seller shop is live.
                </p>
              </div>
              <button
                type="button"
                onClick={handleConnectEtsy}
                disabled={loadingOauth || !config?.etsyKeystring}
                className="px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                {loadingOauth ? 'Preparing...' : 'Connect Etsy Account'}
              </button>
            </div>
            {oauthError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800">
                {oauthError}
              </div>
            )}
            {oauthUrl && (
              <div className="text-xs flex items-center justify-between pt-2">
                <span className="text-slate-600">Authorization URL ready:</span>
                <a
                  href={oauthUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-orange-700 hover:underline"
                >
                  <span>Open Etsy Login</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>

          {/* Etsy Shop Lock & Anti-Ban Safety Center */}
          <div className="pt-5 border-t border-slate-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-red-600 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Etsy Shop Lock &amp; Anti-Ban Safety Center
                </h3>
              </div>
              <span className="text-xs font-mono font-semibold text-slate-700">
                Locked Slots: {safetyState?.lockedShops.length ?? 0} / {maxShopsAllowed}
              </span>
            </div>

            {unresolvedAlerts.length > 0 && (
              <div className="rounded-lg border-2 border-red-500 bg-red-50 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-red-700">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>ETSY RESTRICTION / API ALERT — QUEUE AUTO-PAUSED</span>
                  </div>
                  {activeLockedShop && (
                    <button
                      type="button"
                      disabled={safetyBusy}
                      onClick={() => handleResumeQueue(activeLockedShop.shopId)}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-red-700 text-white rounded hover:bg-red-800 whitespace-nowrap"
                    >
                      Resume After Checking Etsy
                    </button>
                  )}
                </div>
                {unresolvedAlerts.slice(0, 3).map((al) => (
                  <div key={al.id} className="text-xs text-red-800 font-mono">
                    [{al.shopName}] {al.code}: {al.message}
                  </div>
                ))}
              </div>
            )}

            <p className="text-xs text-slate-600 leading-relaxed">
              <strong>Permanent 1-License = 1-Shop Lock:</strong> Bina Etsy connect kiye aap saare AI Research, SEO
              Builder, 13 Tags aur Bot tools freely use kar sakte hain. <strong>Etsy Keystring aap abhi chhor kar baad
              mein kabhi bhi Step 1 mein daal ya change kar sakte hain.</strong> Ghalat keystring ya manual shop name
              likhne se koi shop bind nahi hoti — shop sirf tab bind hogi jab aapki asli Etsy shop OAuth se
              successfully connect aur verify ho jaye.
              {safetyState?.shopBinding ? (
                <span className="block mt-1 font-semibold text-emerald-700">
                  Permanently Bound Shop: {safetyState.shopBinding.shopName}
                </span>
              ) : (
                <span className="block mt-1 font-semibold text-amber-700">
                  Status: Abhi koi shop bind nahi hai (Unbound — pehli verified OAuth connection par bind hogi)
                </span>
              )}
            </p>

            {safetyState && safetyState.lockedShops.length > 0 ? (
              <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Active Bound Etsy Shop
                    </label>
                    <select
                      value={activeLockedShop?.shopId || ''}
                      onChange={(e) => handleSelectShop(e.target.value)}
                      disabled={safetyBusy || safetyState.lockedShops.length <= 1}
                      className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-900"
                    >
                      {safetyState.lockedShops.map((s) => (
                        <option key={s.shopId} value={s.shopId}>
                          {s.shopName} (Today: {s.todayCount}/{s.dailyCap})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Shop Age / Safety Profile</label>
                    <select
                      value={safetyProfileDraft}
                      onChange={(e) => {
                        const next = e.target.value as ShopSafetyProfile;
                        setSafetyProfileDraft(next);
                        setDailyCapDraft(next === 'established_shop' ? 25 : Math.min(12, dailyCapDraft || 12));
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                    >
                      <option value="new_shop">New Shop Safe Mode (Max 12/day · 3–6 min delay)</option>
                      <option value="established_shop">Established / Old Shop (Max 25/day · 2–4 min delay)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Daily Listing Cap (Max {safetyProfileDraft === 'established_shop' ? '25' : '12'}/day)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={safetyProfileDraft === 'established_shop' ? 25 : 12}
                      value={dailyCapDraft}
                      onChange={(e) => setDailyCapDraft(Number(e.target.value) || 1)}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Queue Publish Mode</label>
                    <select
                      value={publishModeDraft}
                      onChange={(e) => setPublishModeDraft(e.target.value as 'draft' | 'active')}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                    >
                      <option value="draft">Draft-First Mode (Recommended — Safe)</option>
                      <option value="active">Direct Active Publish (Shop Risk)</option>
                    </select>
                  </div>
                </div>

                {/* RED AHTIYAT & LEGAL DISCLAIMER */}
                <div className="rounded-lg border-2 border-red-400 bg-red-50 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs font-bold text-red-700">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>AHTIYAT &amp; LEGAL DISCLAIMER (ZAROORI PARHEIN)</span>
                  </div>
                  <p className="text-xs text-red-800 leading-relaxed">
                    Nayi Etsy shop (0–3 months) ke liye rozana <strong>max 12 listings</strong> aur{' '}
                    <strong>Draft-First Mode</strong> hi safe hai. Agar user khud 12 se zyada daily listings (13–25),
                    Direct Publish, trademarked words, ya Etsy policy violation ki wajah se account restrict ya banned
                    karwa leta hai, toh <strong>S S Soft Automation Technologies</strong> iski zimmedar NAHI hogi —
                    poori zimmedari user ki apni hogi.
                  </p>
                  <label className="flex items-start gap-2 text-xs font-semibold text-red-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={disclaimerChecked}
                      onChange={(e) => setDisclaimerChecked(e.target.checked)}
                      className="mt-0.5 rounded border-red-400 text-red-700"
                    />
                    <span>
                      Main tasdeeq karta hoon ke meri Etsy shop ki policy safety aur 12/day se zyada listings ki
                      zimmedari meri apni hai.
                    </span>
                  </label>
                </div>

                {safetyFeedback && (
                  <div
                    className={`rounded-lg px-3 py-2 text-xs font-medium border ${
                      safetyFeedback.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-300 text-red-800'
                    }`}
                  >
                    {safetyFeedback.text}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-slate-500">
                    Today Used: {activeLockedShop?.todayCount ?? 0} / {activeLockedShop?.dailyCap ?? 12}
                  </span>
                  <button
                    type="button"
                    disabled={safetyBusy}
                    onClick={handleSaveSafetyRules}
                    className="px-3.5 py-2 bg-red-700 text-white text-xs font-semibold rounded-lg hover:bg-red-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    Save Safety Rules
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-red-200 bg-red-50/70 p-3.5 text-xs text-red-800 leading-relaxed">
                <strong className="text-red-900">Ahtiyat Note:</strong> Abhi koi Etsy Shop connect nahi hai. Default
                safety cap <strong>New Shop = Max 12/day (3–6 min human delay)</strong> aur{' '}
                <strong>Established Shop = Max 25/day</strong> set rahega. 12 se zyada listings ya Etsy violation par{' '}
                <strong>S S Soft Automation Technologies</strong> zimmedar nahi hogi.
              </div>
            )}
          </div>

          {/* Step 3 — Default AI Provider & Live Auto-Fetch + Manual Model Save for EVERY Provider */}
          <div className="pt-5 border-t border-slate-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-600">
                  Step 3 — Default AI Provider &amp; Live Models (All 7 APIs)
                </div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Auto-Fetch Current Live Models + Persistent Manual Model Save
                </h3>
              </div>
              <button
                type="button"
                onClick={() => syncAllLiveModels(true)}
                disabled={syncingModels}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-cyan-300 bg-cyan-50 text-cyan-800 hover:bg-cyan-100 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingModels ? 'animate-spin' : ''}`} />
                <span>{syncingModels ? 'Fetching Live...' : 'Auto-Fetch All Live Models'}</span>
              </button>
            </div>
            <p className="text-xs text-slate-500">
              <strong>Auto (Live Fetch)</strong> har API ki official site se current date ke chalne wale models khud uthata hai (koi fixed purana default nahi). Agar aap apna <strong>Manual Model Name</strong> likh kar Save karein to wo hamesha PC disk par save rahega aur pehle try hoga.
            </p>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Primary Provider</label>
              <select
                value={draft.defaultProvider}
                onChange={(e) =>
                  setDraft({ ...draft, defaultProvider: e.target.value as AiProvider })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                <option value="gemini">Google Gemini (Live Auto-Fetch)</option>
                <option value="groq">Groq (Free Fast Llama)</option>
                <option value="openrouter">OpenRouter (Auto Free &amp; Paid)</option>
                <option value="github">GitHub Models (Free)</option>
                <option value="mistral">Mistral AI (Free Tier)</option>
                <option value="nvidia">NVIDIA NIM (Free Credits)</option>
                <option value="cloudflare">Cloudflare Workers AI Text (Free)</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  { id: 'gemini' as AiProvider, name: 'Google Gemini', placeholder: 'e.g. live Gemini model ID' },
                  { id: 'groq' as AiProvider, name: 'Groq', placeholder: 'e.g. llama-3.3-70b-versatile' },
                  { id: 'openrouter' as AiProvider, name: 'OpenRouter', placeholder: 'e.g. openrouter/free or model:free' },
                  { id: 'github' as AiProvider, name: 'GitHub Models', placeholder: 'e.g. openai/gpt-4o-mini' },
                  { id: 'mistral' as AiProvider, name: 'Mistral AI', placeholder: 'e.g. mistral-small-latest' },
                  { id: 'nvidia' as AiProvider, name: 'NVIDIA NIM', placeholder: 'e.g. live NVIDIA model ID' },
                  { id: 'cloudflare' as AiProvider, name: 'Cloudflare Workers AI', placeholder: 'e.g. @cf/meta/llama-3.3-70b-instruct-fp8-fast' },
                ] as const
              ).map((prov) => {
                const liveInfo = liveModelsMap[prov.id];
                const liveList = liveInfo?.models || [];
                const savedPref = draft.providerModels?.[prov.id] || {
                  mode:
                    prov.id === 'gemini'
                      ? draft.defaultGeminiModel || 'auto'
                      : prov.id === 'openrouter'
                        ? draft.defaultOpenRouterModel || 'auto'
                        : 'auto',
                  manualModel:
                    prov.id === 'gemini'
                      ? draft.customGeminiModel || ''
                      : prov.id === 'openrouter'
                        ? draft.customOpenRouterModel || ''
                        : '',
                };
                const selectVal =
                  savedPref.mode === 'manual'
                    ? 'manual'
                    : savedPref.mode === 'auto'
                      ? 'auto'
                      : liveList.includes(savedPref.mode)
                        ? savedPref.mode
                        : savedPref.mode
                          ? 'manual'
                          : 'auto';

                const updateProvPref = (nextMode: string, nextManual: string) => {
                  const nextMap = {
                    ...(draft.providerModels || {}),
                    [prov.id]: { mode: nextMode, manualModel: nextManual },
                  };
                  setDraft({
                    ...draft,
                    providerModels: nextMap,
                    ...(prov.id === 'gemini'
                      ? { defaultGeminiModel: nextMode, customGeminiModel: nextManual }
                      : {}),
                    ...(prov.id === 'openrouter'
                      ? { defaultOpenRouterModel: nextMode, customOpenRouterModel: nextManual }
                      : {}),
                  });
                };

                const saveSingleProvider = () => {
                  const nextMap = {
                    ...(draft.providerModels || {}),
                    [prov.id]: { mode: savedPref.mode, manualModel: (savedPref.manualModel || '').trim() },
                  };
                  const nextDraft: UserWorkspaceSettings = {
                    ...draft,
                    providerModels: nextMap,
                    ...(prov.id === 'gemini'
                      ? { defaultGeminiModel: savedPref.mode, customGeminiModel: (savedPref.manualModel || '').trim() }
                      : {}),
                    ...(prov.id === 'openrouter'
                      ? { defaultOpenRouterModel: savedPref.mode, customOpenRouterModel: (savedPref.manualModel || '').trim() }
                      : {}),
                  };
                  setDraft(nextDraft);
                  onSaveSettings(nextDraft);
                  setSavedProviderToast(prov.id);
                  setTimeout(() => setSavedProviderToast((cur) => (cur === prov.id ? null : cur)), 1800);
                };

                return (
                  <div
                    key={prov.id}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">{prov.name}</span>
                      <span
                        className={`text-[10px] font-medium ${
                          liveInfo?.live
                            ? 'text-emerald-700'
                            : liveInfo?.configured
                              ? 'text-amber-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {liveInfo?.live
                          ? `Live (${liveList.length})`
                          : liveInfo?.configured
                            ? 'Key Set'
                            : 'No Key'}
                      </span>
                    </div>

                    <select
                      value={selectVal}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateProvPref(val, savedPref.manualModel || '');
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900"
                    >
                      <option value="auto">Auto (Live Fetch — current working model)</option>
                      {liveList.map((mId) => (
                        <option key={mId} value={mId}>
                          {mId}
                        </option>
                      ))}
                      <option value="manual">Manual Model Name (khud likhein)...</option>
                    </select>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={savedPref.manualModel || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateProvPref(val.trim() ? 'manual' : 'auto', val);
                        }}
                        placeholder={`Manual: ${prov.placeholder}`}
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={saveSingleProvider}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 shrink-0"
                      >
                        {savedProviderToast === prov.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span>Saved</span>
                          </>
                        ) : (
                          <>
                            <Save className="w-3 h-3" />
                            <span>Save</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </form>

        {/* Right: License Details & Server Provider Status */}
        <aside className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <img
                src="/assets/pappu-logo.png"
                alt="Pappu Only Etsy"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-full object-cover border border-slate-200 shrink-0"
              />
              <div className="min-w-0">
                <div className="font-display text-sm font-bold text-slate-900">Pappu Only Etsy</div>
                <div className="text-xs text-slate-500">KeyVault Licensed Distribution</div>
              </div>
            </div>

            <dl className="divide-y divide-slate-100 text-xs pt-2">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Licensed User</dt>
                <dd className="font-semibold text-slate-900">{license.customer || 'Verified User'}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">License Key</dt>
                <dd className="font-mono text-slate-800">{maskedKey}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Plan &amp; Seats</dt>
                <dd className="capitalize text-slate-900 font-medium">
                  {license.plan} · {license.maxSeats} seat{license.maxSeats > 1 ? 's' : ''}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Expiration</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  {license.expiresAt ? new Date(license.expiresAt).toLocaleDateString() : 'Lifetime'}
                </dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={onSwitchLicense}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Deactivate / Switch License Key</span>
            </button>

            <a
              href="/api/user-manual/pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-cyan-600 text-white hover:bg-cyan-700 transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Download User Manual (PDF)</span>
            </a>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Server-Managed Credentials Status</span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              API credentials are managed securely on the backend via environment Secrets so customer browsers never
              expose private keys.
            </p>
            <div className="divide-y divide-slate-100 pt-1">
              {readinessRows.map((row) => (
                <div key={row.secret} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 truncate">{row.label}</div>
                    <div className="font-mono text-[11px] text-slate-400 truncate">{row.secret}</div>
                  </div>
                  <span
                    className={`font-semibold shrink-0 ${row.active ? 'text-emerald-700' : 'text-amber-700'}`}
                  >
                    {row.active ? 'Active' : 'Optional'}
                  </span>
                </div>
              ))}
              <div className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-slate-800 truncate">WhatsApp QR Scan Bot (Built-in)</div>
                  <div className="font-mono text-[11px] text-slate-400 truncate">NO API KEY NEEDED · LINKED DEVICE</div>
                </div>
                {onOpenAutomation ? (
                  <button
                    type="button"
                    onClick={onOpenAutomation}
                    className="font-semibold shrink-0 text-emerald-700 hover:underline whitespace-nowrap"
                  >
                    Open QR Scan →
                  </button>
                ) : (
                  <span className="font-semibold shrink-0 text-emerald-700">Ready</span>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
