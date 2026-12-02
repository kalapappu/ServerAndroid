/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Bot,
  FolderKanban,
  Image as ImageIcon,
  KeyRound,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Search,
  Settings,
  Sparkles,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import type {
  LaunchPack,
  LicenseSession,
  MockupRender,
  ServerConfigStatus,
  UserWorkspaceSettings,
  WorkspaceTab,
} from './types';
import { ActivationGate } from './components/ActivationGate';
import { ResearchPanel } from './components/ResearchPanel';
import { ListingBuilderPanel } from './components/ListingBuilderPanel';
import { MockupStudioPanel } from './components/MockupStudioPanel';
import { LaunchPacksPanel } from './components/LaunchPacksPanel';
import { AutomationPanel } from './components/AutomationPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { ShopReportPanel } from './components/ShopReportPanel';
import { AiAssistantTabPanel } from './components/AiStudioPhase4';
import { ApiKeysWizard } from './components/ApiKeysWizard';

const LICENSE_STORAGE_KEY = 'pappu_etsy_keyvault_session_v1';
const SETTINGS_STORAGE_KEY = 'pappu_etsy_settings_v1';
const THEME_STORAGE_KEY = 'pappu_etsy_theme_v1';

const DEFAULT_SETTINGS: UserWorkspaceSettings = {
  etsyShopName: '',
  etsyCountry: 'United States',
  currency: 'USD',
  defaultProvider: 'gemini',
  defaultGeminiModel: 'auto',
  defaultOpenRouterModel: 'auto',
  customGeminiModel: '',
  customOpenRouterModel: '',
  providerModels: {},
  defaultTargetMargin: 35,
};

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'research', label: '1 · Hunting & Research', subtitle: 'Sweet Spot · Watchlist · CSV', icon: Search },
  { id: 'listing', label: '2 · Keyword & SEO', subtitle: '7 Free AI · 13-Tag Optimizer', icon: Sparkles },
  { id: 'mockups', label: '3 · Design & Mockups', subtitle: '35 Templates · Puter · 3D', icon: ImageIcon },
  { id: 'packs', label: '4 · Draft, Optimize & Publish', subtitle: 'Launch Packs · Safe Queue', icon: FolderKanban },
  { id: 'automation', label: '5 · Bot & Webhooks', subtitle: 'Telegram & WhatsApp Auto', icon: Bot },
  { id: 'report', label: '6 · Shop Report', subtitle: 'Revenue · Fees · Net', icon: Wallet },
  { id: 'assistant', label: 'AI Chat Assistant', subtitle: 'Chat · Help', icon: MessageCircle },
  { id: 'settings', label: 'Settings & Keys', subtitle: 'All API Keys · Shop Lock · PDF', icon: Settings },
];

function isLicenseExpired(expiresAt?: string | null): boolean {
  if (!expiresAt) return false;
  const trimmed = String(expiresAt).trim();
  if (!trimmed) return false;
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

export default function App() {
  const [license, setLicense] = useState<LicenseSession | null>(() => {
    try {
      const raw = localStorage.getItem(LICENSE_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as LicenseSession;
      if (parsed?.valid && parsed?.key) {
        if (isLicenseExpired(parsed.expiresAt)) {
          localStorage.removeItem(LICENSE_STORAGE_KEY);
          return null;
        }
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  });

  const [settings, setSettings] = useState<UserWorkspaceSettings>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return DEFAULT_SETTINGS;
      const merged = { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<UserWorkspaceSettings>) };
      if (!merged.defaultOpenRouterModel) merged.defaultOpenRouterModel = 'auto';
      if (!merged.defaultGeminiModel) merged.defaultGeminiModel = 'auto';
      if (typeof merged.customGeminiModel !== 'string') merged.customGeminiModel = '';
      if (typeof merged.customOpenRouterModel !== 'string') merged.customOpenRouterModel = '';
      if (!merged.providerModels || typeof merged.providerModels !== 'object') {
        merged.providerModels = {};
      }
      if (!merged.providerModels.gemini && (merged.defaultGeminiModel !== 'auto' || merged.customGeminiModel)) {
        merged.providerModels.gemini = {
          mode: merged.defaultGeminiModel || 'auto',
          manualModel: merged.customGeminiModel || '',
        };
      }
      if (
        !merged.providerModels.openrouter &&
        (merged.defaultOpenRouterModel !== 'auto' || merged.customOpenRouterModel)
      ) {
        merged.providerModels.openrouter = {
          mode: merged.defaultOpenRouterModel || 'auto',
          manualModel: merged.customOpenRouterModel || '',
        };
      }
      return merged;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
      return 'dark';
    } catch {
      return 'dark';
    }
  });
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('research');
  const [mountedTabs, setMountedTabs] = useState<WorkspaceTab[]>(['research']);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Keep every opened tab mounted in memory so SEO, Research, Mockups & Queue run simultaneously in parallel
  useEffect(() => {
    setMountedTabs((prev) => (prev.includes(activeTab) ? prev : [...prev, activeTab]));
  }, [activeTab]);
  const [config, setConfig] = useState<ServerConfigStatus | null>(null);
  const [packs, setPacks] = useState<LaunchPack[]>([]);
  const [restoringLicense, setRestoringLicense] = useState<boolean>(() => !license);
  const [showKeysWizard, setShowKeysWizard] = useState(false);

  // Auto-restore verified license from PC disk (fixes 2-time License Key prompt on port change / Ctrl+Shift+R!)
  useEffect(() => {
    if (license) {
      setRestoringLicense(false);
      return;
    }
    let cancelled = false;
    fetch('/api/license/session')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.active && data?.session?.valid && data?.session?.key) {
          localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(data.session));
          setLicense(data.session as LicenseSession);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setRestoringLicense(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Listen for Electron menu Ctrl+K ("Open API Keys Setup Screen")
  useEffect(() => {
    const onOpenKeys = () => setActiveTab('settings');
    const onOpenAiWorkspace = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode?: 'image' | 'chat' }>).detail;
      if (detail?.mode === 'chat') {
        setActiveTab('assistant');
      } else if (detail?.mode === 'image') {
        setActiveTab('mockups');
      }
    };
    window.addEventListener('pappu:open-api-keys', onOpenKeys);
    window.addEventListener('pappu:open-ai-workspace', onOpenAiWorkspace);
    return () => {
      window.removeEventListener('pappu:open-api-keys', onOpenKeys);
      window.removeEventListener('pappu:open-ai-workspace', onOpenAiWorkspace);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  // Cross-tab workflow handoff state
  const [listingSeed, setListingSeed] = useState<{ keyword: string; seedTags: string[]; avgPrice?: number } | null>(
    null
  );
  const [editingPack, setEditingPack] = useState<LaunchPack | null>(null);
  const [activeMockupPackId, setActiveMockupPackId] = useState<string | null>(null);

  const loadWorkspaceData = async () => {
    try {
      const [cfgResp, packsResp] = await Promise.all([fetch('/api/config/status'), fetch('/api/packs')]);
      if (cfgResp.ok) {
        setConfig((await cfgResp.json()) as ServerConfigStatus);
      }
      if (packsResp.ok) {
        const pData = await packsResp.json();
        if (Array.isArray(pData.packs)) setPacks(pData.packs);
      }
    } catch {
      // Ignore transient network errors
    }
  };

  useEffect(() => {
    if (!license) return;
    loadWorkspaceData();

    fetch('/api/license/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: license.key, device: license.deviceId }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (!data) return;
        if (data.valid === false || isLicenseExpired(data.expiresAt)) {
          localStorage.removeItem(LICENSE_STORAGE_KEY);
          setLicense(null);
          return;
        }
        if (data.valid === true) {
          setLicense((prev) => {
            if (!prev) return prev;
            const nextSession: LicenseSession = {
              ...prev,
              valid: true,
              deviceId: typeof data.deviceId === 'string' ? data.deviceId : prev.deviceId,
              status: data.status || prev.status,
              plan: data.plan || prev.plan,
              customer: data.customer || prev.customer,
              maxSeats: Number.isFinite(Number(data.maxSeats)) ? Number(data.maxSeats) : prev.maxSeats,
              maxShops: Number.isFinite(Number(data.maxShops)) ? Number(data.maxShops) : prev.maxShops,
              expiresAt: data.expiresAt !== undefined ? data.expiresAt : prev.expiresAt,
              verifiedAt: new Date().toISOString(),
            };
            try {
              localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(nextSession));
            } catch {
              // Ignore storage quota error
            }
            return nextSession;
          });
        }
      })
      .catch(() => {
        // Keep cached verified session if temporarily offline
      });
  }, [license?.key]);

  const handleActivated = (session: LicenseSession) => {
    localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(session));
    setLicense(session);
    // Open 1-Time API Keys Setup Wizard right after fresh license activation if not completed yet
    fetch('/api/keys/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && !data.setupCompleted) {
          setShowKeysWizard(true);
        }
      })
      .catch(() => undefined);
  };

  const handleLockLicense = () => {
    localStorage.removeItem(LICENSE_STORAGE_KEY);
    fetch('/api/license/clear', { method: 'POST' }).catch(() => undefined);
    setShowKeysWizard(false);
    setLicense(null);
  };

  // Sync persisted PC-disk model preferences on startup so manual models survive cache clears/restarts
  useEffect(() => {
    fetch('/api/ai/model-prefs')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.ok && data.prefs && typeof data.prefs === 'object' && Object.keys(data.prefs).length > 0) {
          setSettings((prev) => {
            const nextProviderModels = { ...(prev.providerModels || {}), ...data.prefs };
            const next: UserWorkspaceSettings = {
              ...prev,
              providerModels: nextProviderModels,
              defaultGeminiModel: nextProviderModels.gemini?.mode || prev.defaultGeminiModel || 'auto',
              customGeminiModel: nextProviderModels.gemini?.manualModel ?? prev.customGeminiModel ?? '',
              defaultOpenRouterModel: nextProviderModels.openrouter?.mode || prev.defaultOpenRouterModel || 'auto',
              customOpenRouterModel: nextProviderModels.openrouter?.manualModel ?? prev.customOpenRouterModel ?? '',
            };
            try {
              localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
            } catch {
              // Ignore storage quota error
            }
            return next;
          });
        }
      })
      .catch(() => undefined);
  }, []);

  const handleSaveSettings = (next: UserWorkspaceSettings) => {
    const providerModels = { ...(next.providerModels || {}) };
    if (next.defaultGeminiModel || next.customGeminiModel) {
      providerModels.gemini = {
        mode: next.defaultGeminiModel || 'auto',
        manualModel: (next.customGeminiModel || '').trim(),
      };
    }
    if (next.defaultOpenRouterModel || next.customOpenRouterModel) {
      providerModels.openrouter = {
        mode: next.defaultOpenRouterModel || 'auto',
        manualModel: (next.customOpenRouterModel || '').trim(),
      };
    }
    const normalized: UserWorkspaceSettings = {
      ...next,
      providerModels,
      defaultGeminiModel: providerModels.gemini?.mode || 'auto',
      customGeminiModel: providerModels.gemini?.manualModel || '',
      defaultOpenRouterModel: providerModels.openrouter?.mode || 'auto',
      customOpenRouterModel: providerModels.openrouter?.manualModel || '',
    };
    setSettings(normalized);
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    fetch('/api/ai/model-prefs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefs: providerModels }),
    })
      .then(() => window.dispatchEvent(new CustomEvent('pappu-model-prefs-updated', { detail: providerModels })))
      .catch(() => undefined);
  };

  const handlePackSaved = (saved: LaunchPack) => {
    setPacks((prev) => {
      const exists = prev.some((p) => p.id === saved.id);
      return exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev];
    });
    setEditingPack(saved);
  };

  const handleAttachMockupToPack = async (packId: string, render: MockupRender) => {
    const target = packs.find((p) => p.id === packId);
    if (!target) return;
    const updated: LaunchPack = {
      ...target,
      mockups: [render, ...target.mockups].slice(0, 10),
    };
    const resp = await fetch('/api/packs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    });
    if (resp.ok) {
      const data = await resp.json();
      handlePackSaved(data.pack as LaunchPack);
    }
  };

  const handleDeletePack = async (id: string) => {
    await fetch(`/api/packs/${encodeURIComponent(id)}`, { method: 'DELETE' });
    setPacks((prev) => prev.filter((p) => p.id !== id));
    if (editingPack?.id === id) setEditingPack(null);
  };

  if (restoringLicense) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="text-sm font-semibold text-slate-800">Restoring Pappu Only Etsy Workspace...</div>
          <div className="text-xs text-slate-500">Checking saved license on this PC</div>
        </div>
      </div>
    );
  }

  if (!license) {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle Day and Dark mode"
          className="fixed top-4 right-4 z-50 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-600" />}
          <span>{theme === 'dark' ? 'Day Mode' : 'Dark Mode'}</span>
        </button>
        <ActivationGate onActivated={handleActivated} />
      </div>
    );
  }

  if (showKeysWizard) {
    return (
      <ApiKeysWizard
        mode="wizard"
        onKeysUpdated={loadWorkspaceData}
        onComplete={() => {
          setShowKeysWizard(false);
          loadWorkspaceData();
        }}
      />
    );
  }

  const currentNav = NAV_ITEMS.find((item) => item.id === activeTab) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-slate-900 flex">
      {/* Desktop Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200">
          <img
            src="/assets/pappu-logo.png"
            alt="Pappu Only Etsy"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
          />
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
            Pappu Only Etsy
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1" aria-label="Primary Workspace Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-left transition-colors ${
                  active
                    ? 'bg-orange-50 text-orange-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-orange-700' : 'text-slate-400'}`} />
                <div className="min-w-0">
                  <div className="text-sm leading-tight truncate">{item.label}</div>
                  <div className="text-[11px] font-normal text-slate-500 truncate">{item.subtitle}</div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Active License Footer */}
        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <KeyRound className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="truncate">{license.customer || 'Active License'}</span>
            </div>
            <div className="text-[11px] text-slate-500 capitalize">
              {license.plan} Plan ·{' '}
              {license.expiresAt ? `Exp ${new Date(license.expiresAt).toLocaleDateString()}` : 'Lifetime'}
            </div>
          </div>

          <button
            type="button"
            onClick={handleLockLicense}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Switch License Key</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/assets/pappu-logo.png"
                  alt="Pappu Only Etsy"
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                />
                <span className="font-display text-sm font-bold text-slate-900 truncate">Pappu Only Etsy</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-lg text-left ${
                      active ? 'bg-orange-50 text-orange-800 font-semibold' : 'text-slate-700'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-sm">{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleLockLicense}
                className="w-full py-2.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
              >
                Switch License Key
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">Pappu Only Etsy</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 truncate">{currentNav.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
              {settings.etsyShopName ? (
                <>
                  <span className="font-medium text-slate-700">{settings.etsyShopName}</span>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              <span className="font-mono tabular-nums">{packs.length} Launch Packs</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{license.plan} License</span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              title="Add or update Gemini, Cloudflare, Telegram & Etsy API keys anytime"
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5 text-orange-700" />
              <span className="hidden sm:inline">API Keys</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to Day Mode' : 'Switch to Dark Mode'}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-slate-600" />
              )}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Day' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingPack(null);
                setActiveTab('listing');
              }}
              className="px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 transition-colors whitespace-nowrap shrink-0"
            >
              New SEO Listing
            </button>
          </div>
        </header>

        {/* Top Series-Wise Quick Navigation Bar (1-Click Direct Switch + Parallel Multi-Tasking Tabs) */}
        <div className="bg-white border-b border-slate-200 px-4 lg:px-6 py-2 shrink-0 overflow-x-auto">
          <nav
            className="flex items-center gap-1.5 min-w-max max-w-[1360px] mx-auto"
            aria-label="Top Series Workflow Navigation"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const isAliveInBg = !active && mountedTabs.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={`${item.label} — ${item.subtitle}${isAliveInBg ? ' (Running live in background)' : ''}`}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap border ${
                    active
                      ? 'bg-orange-50 text-orange-800 border-orange-200 shadow-xs'
                      : 'bg-slate-50/70 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-orange-700' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                  {isAliveInBg && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                      aria-label="Active in background"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Keep-Alive Parallel Panel Viewport (All opened tabs stay running simultaneously!) */}
        <main className="flex-1 p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
          {mountedTabs.includes('research') && (
            <div className={activeTab === 'research' ? 'block' : 'hidden'}>
              <ResearchPanel
                config={config}
                onSendToListing={(seed) => {
                  setEditingPack(null);
                  setListingSeed(seed);
                  setActiveTab('listing');
                }}
              />
            </div>
          )}

          {mountedTabs.includes('listing') && (
            <div className={activeTab === 'listing' ? 'block' : 'hidden'}>
              <ListingBuilderPanel
                config={config}
                defaultSettings={settings}
                initialSeed={listingSeed}
                editingPack={editingPack}
                onPackSaved={handlePackSaved}
                onOpenMockupStudio={(pack) => {
                  setActiveMockupPackId(pack.id);
                  setActiveTab('mockups');
                }}
              />
            </div>
          )}

          {mountedTabs.includes('mockups') && (
            <div className={activeTab === 'mockups' ? 'block' : 'hidden'}>
              <MockupStudioPanel
                packs={packs}
                activePackId={activeMockupPackId}
                onAttachMockupToPack={handleAttachMockupToPack}
              />
            </div>
          )}

          {mountedTabs.includes('packs') && (
            <div className={activeTab === 'packs' ? 'block' : 'hidden'}>
              <LaunchPacksPanel
                packs={packs}
                config={config}
                onRefreshConfig={loadWorkspaceData}
                onEditPack={(pack) => {
                  setEditingPack(pack);
                  setActiveTab('listing');
                }}
                onOpenMockupsForPack={(pack) => {
                  setActiveMockupPackId(pack.id);
                  setActiveTab('mockups');
                }}
                onDeletePack={handleDeletePack}
                onCreateNew={() => {
                  setEditingPack(null);
                  setActiveTab('listing');
                }}
              />
            </div>
          )}

          {mountedTabs.includes('automation') && (
            <div className={activeTab === 'automation' ? 'block' : 'hidden'}>
              <AutomationPanel config={config} />
            </div>
          )}

          {mountedTabs.includes('report') && (
            <div className={activeTab === 'report' ? 'block' : 'hidden'}>
              <ShopReportPanel config={config} onOpenSettings={() => setActiveTab('settings')} />
            </div>
          )}

          {mountedTabs.includes('assistant') && (
            <div className={activeTab === 'assistant' ? 'block' : 'hidden'}>
              <AiAssistantTabPanel />
            </div>
          )}

          {mountedTabs.includes('settings') && (
            <div className={activeTab === 'settings' ? 'block' : 'hidden'}>
              <SettingsPanel
                settings={settings}
                onSaveSettings={handleSaveSettings}
                license={license}
                config={config}
                onSwitchLicense={handleLockLicense}
                onOpenAutomation={() => setActiveTab('automation')}
                onKeysUpdated={loadWorkspaceData}
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
