import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
} from 'lucide-react';
import type { ApiKeysStatusResponse } from '../types';

interface ApiKeysWizardProps {
  mode: 'wizard' | 'settings';
  onComplete?: () => void;
  onKeysUpdated?: () => void;
}

type KeyName = keyof ApiKeysStatusResponse['keys'];

interface KeyFieldSpec {
  key: KeyName;
  label: string;
  placeholder: string;
  secret?: boolean;
}

interface KeyGroupSpec {
  id: string;
  title: string;
  subtitle: string;
  required: boolean;
  badgeText: string;
  icon: React.ComponentType<{ className?: string }>;
  fields: KeyFieldSpec[];
  steps: string[];
}

const KEY_GROUPS: KeyGroupSpec[] = [
  {
    id: 'gemini',
    title: 'Google Gemini AI (Research, 13-Tag SEO & Smart Chat)',
    subtitle: '100% FREE tier — Auto-fallback #1. Live Gemini models automatically fetch hotay hain.',
    required: true,
    badgeText: 'STEP 1 · FREE PRIMARY',
    icon: Sparkles,
    fields: [
      {
        key: 'GEMINI_API_KEY',
        label: 'Gemini API Key',
        placeholder: 'AIzaSy... (bina space ke paste karein)',
        secret: true,
      },
    ],
    steps: [
      '1. Browser mein kholein: aistudio.google.com/apikey (apne Gmail se login karein).',
      '2. "Create API Key" button click karein aur key copy kar lein.',
      '3. Yahan paste karke Save dabayein — foran active ho jayegi!',
    ],
  },
  {
    id: 'cloudflare',
    title: 'Cloudflare Workers AI (FLUX Mockups + Free Llama 3.3 Text Backup)',
    subtitle: 'Rozana ~100–170 photorealistic AI mockups FREE + Auto-fallback #7 text AI!',
    required: false,
    badgeText: 'OPTIONAL · FREE (~150/DAY)',
    icon: Cloud,
    fields: [
      {
        key: 'CLOUDFLARE_ACCOUNT_ID',
        label: 'Cloudflare Account ID',
        placeholder: 'e.g. a1b2c3d4e5f6... (32-char ID)',
        secret: false,
      },
      {
        key: 'CLOUDFLARE_API_TOKEN',
        label: 'Cloudflare API Token',
        placeholder: 'Workers AI Read/Run token paste karein',
        secret: true,
      },
    ],
    steps: [
      '1. dash.cloudflare.com par free account banayein (bina credit card) -> left menu mein "AI" -> "Workers AI" kholein.',
      '2. Right side par "Use REST API" click karein -> wahan "Account ID" aur "Create a Workers AI API Token" mil jayega.',
      '3. Account ID pehle box mein aur API Token doosre box mein paste karein — ye Mockups + Text dono mein kaam aayega!',
    ],
  },
  {
    id: 'groq',
    title: 'Groq AI (Ultra-Fast Free Llama 3.3 — Backup #2)',
    subtitle: '100% FREE high-speed backup — agar Gemini busy ho to Groq foran SEO & Research chalata hai.',
    required: false,
    badgeText: 'OPTIONAL · FREE FAST',
    icon: Sparkles,
    fields: [
      {
        key: 'GROQ_API_KEY',
        label: 'Groq API Key',
        placeholder: 'gsk_... (console.groq.com)',
        secret: true,
      },
    ],
    steps: [
      '1. Browser mein kholein: console.groq.com aur Google/GitHub se free login karein.',
      '2. Left menu mein "API Keys" -> "Create API Key" click karein aur gsk_... key copy karein.',
      '3. Yahan paste karke Save dabayein — live models Groq ki site se khud update ho jayenge!',
    ],
  },
  {
    id: 'openrouter',
    title: 'OpenRouter Backup AI (Auto Free Router — Backup #3)',
    subtitle: 'Auto-discovers live :free models directly from OpenRouter catalog.',
    required: false,
    badgeText: 'OPTIONAL · FREE BACKUP',
    icon: KeyRound,
    fields: [
      {
        key: 'OPENROUTER_API_KEY',
        label: 'OpenRouter API Key',
        placeholder: 'sk-or-v1-...',
        secret: true,
      },
    ],
    steps: [
      '1. openrouter.ai par free account banayein -> Keys page kholein.',
      '2. "Create Key" click karein aur key copy karke yahan paste karein.',
      '3. Iske baghair bhi software Gemini / Groq ke saath 100% chalta hai!',
    ],
  },
  {
    id: 'github',
    title: 'GitHub Models (Free GPT-4o Mini — Backup #4)',
    subtitle: 'Apne free GitHub account se free GPT-4o Mini & Llama models chalayein.',
    required: false,
    badgeText: 'OPTIONAL · FREE GPT-4o MINI',
    icon: KeyRound,
    fields: [
      {
        key: 'GITHUB_MODELS_TOKEN',
        label: 'GitHub Personal Access Token',
        placeholder: 'github_pat_... ya ghp_...',
        secret: true,
      },
    ],
    steps: [
      '1. Browser mein kholein: github.com/settings/tokens (apne free GitHub account se login karein).',
      '2. "Generate new token" -> Fine-grained token banayein aur "Models: Read" permission allow karein.',
      '3. Token copy karke yahan paste karein aur Save dabayein!',
    ],
  },
  {
    id: 'mistral',
    title: 'Mistral AI (Free Tier — Backup #5)',
    subtitle: 'European fast AI backup (mistral-small-latest + live models) — 100% free tier.',
    required: false,
    badgeText: 'OPTIONAL · FREE BACKUP',
    icon: KeyRound,
    fields: [
      {
        key: 'MISTRAL_API_KEY',
        label: 'Mistral API Key',
        placeholder: 'console.mistral.ai API key',
        secret: true,
      },
    ],
    steps: [
      '1. Browser mein kholein: console.mistral.ai aur free Experiment plan activate karein.',
      '2. Left sidebar mein "API Keys" -> "Create new key" click karein.',
      '3. Key copy karke yahan paste karein — blank chhod dein to automatically skip rahega.',
    ],
  },
  {
    id: 'nvidia',
    title: 'NVIDIA NIM (Free Developer Credits — Backup #6)',
    subtitle: 'Free Llama 3.3 70B & Instruct models NVIDIA build platform se.',
    required: false,
    badgeText: 'OPTIONAL · FREE CREDITS',
    icon: KeyRound,
    fields: [
      {
        key: 'NVIDIA_API_KEY',
        label: 'NVIDIA NIM API Key',
        placeholder: 'nvapi-... (build.nvidia.com)',
        secret: true,
      },
    ],
    steps: [
      '1. Browser mein kholein: build.nvidia.com aur free NVIDIA account banayein.',
      '2. Kisi bhi model page par "Get API Key" click karein (nvapi-... key milegi).',
      '3. Yahan paste karke Save dabayein — live models NVIDIA ki site se khud fetch honge!',
    ],
  },
  {
    id: 'etsy',
    title: 'Official Etsy Open API v3 (Live Draft + Images + Video Push)',
    subtitle: 'Direct apni Etsy shop par Human-Speed Drafts, 4 Mockups, 1 Thumbnail & 8s Video upload ke liye.',
    required: false,
    badgeText: 'OPTIONAL · FREE',
    icon: Store,
    fields: [
      {
        key: 'ETSY_API_KEYSTRING',
        label: 'Etsy API Keystring',
        placeholder: 'developers.etsy.com App Keystring',
        secret: true,
      },
      {
        key: 'ETSY_SHARED_SECRET',
        label: 'Etsy Shared Secret',
        placeholder: 'developers.etsy.com Shared Secret',
        secret: true,
      },
    ],
    steps: [
      '1. developers.etsy.com par apne Etsy account se login karein -> "Create a New App" click karein.',
      '2. App approve hone par Keystring aur Shared Secret copy karke in dono boxes mein paste karein.',
      '3. Iske baghair bhi aap poora Research, SEO, Mockups & Launch Packs (Copy Listing) 100% use kar sakte hain!',
    ],
  },
  {
    id: 'telegram',
    title: 'Telegram Mobile Bot (Phone Se Poora Control)',
    subtitle: 'Koi server ya webhook NAHI chahiye — token daalte hi live connect ho jata hai!',
    required: false,
    badgeText: 'OPTIONAL · FREE (NO SERVER)',
    icon: Bot,
    fields: [
      {
        key: 'TELEGRAM_BOT_TOKEN',
        label: 'Telegram Bot Token',
        placeholder: 'e.g. 7483920145:AAH8xK2...',
        secret: true,
      },
      {
        key: 'TELEGRAM_ALLOWED_CHAT_ID',
        label: 'Your Chat ID (Privacy Lock · Optional)',
        placeholder: 'e.g. 619283745 (@userinfobot se lein)',
        secret: false,
      },
    ],
    steps: [
      '1. Telegram par @BotFather search karein -> /newbot bhejein -> apna koi bhi naam aur username (e.g. ali_etsy_bot) rakhein.',
      '2. BotFather jo HTTP API Token dega woh "Telegram Bot Token" box mein paste karein.',
      '3. Privacy ke liye @userinfobot par Start dabayein aur apna numeric Id doosre box mein daalein. Koi server/domain set nahi karna!',
    ],
  },
  {
    id: 'extra_mockups',
    title: 'Extra AI Mockup Providers (Pollinations & Leonardo)',
    subtitle: 'Pollinations bina key ke bhi FREE chalta hai! Leonardo optional high-end studio backup hai.',
    required: false,
    badgeText: 'OPTIONAL · EXTRA MOCKUPS',
    icon: ShieldCheck,
    fields: [
      {
        key: 'POLLINATIONS_API_KEY',
        label: 'Pollinations API Key (Optional)',
        placeholder: 'Blank chhod dein — bina key bhi FREE chalta hai',
        secret: true,
      },
      {
        key: 'LEONARDO_API_KEY',
        label: 'Leonardo.ai API Key (Optional)',
        placeholder: 'cloud.leonardo.ai API key (optional)',
        secret: true,
      },
    ],
    steps: [
      '1. Pollinations.ai bina kisi key ke bhi 100% FREE mockup banata hai (free me 768px + chhota logo + 45 sec gap) — key se HD + tez + bina logo, is liye optional hai.',
      '2. Leonardo.ai ke liye cloud.leonardo.ai -> API Access se key copy karke paste kar sakte hain.',
      '3. Dono blank chhod dein tab bhi AI Mockup + Built-in Studio 100% chalega!',
    ],
  },
];

export function ApiKeysWizard({ mode, onComplete, onKeysUpdated }: ApiKeysWizardProps) {
  const [status, setStatus] = useState<ApiKeysStatusResponse | null>(null);
  const [inputs, setInputs] = useState<Partial<Record<KeyName, string>>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [openHelp, setOpenHelp] = useState<Record<string, boolean>>({ gemini: true, cloudflare: true, telegram: true });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadStatus = async () => {
    try {
      const resp = await fetch('/api/keys/status');
      if (resp.ok) {
        const data = (await resp.json()) as ApiKeysStatusResponse;
        setStatus(data);
      }
    } catch {
      // Ignore transient error
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleSave = async (skipOnly = false) => {
    setSaving(true);
    setFeedback(null);
    try {
      const payloadKeys: Record<string, string> = {};
      if (!skipOnly) {
        for (const [k, v] of Object.entries(inputs)) {
          const clean = String(v || '').trim();
          if (clean) payloadKeys[k] = clean;
        }
      }

      const resp = await fetch('/api/keys/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keys: payloadKeys,
          markSetupCompleted: true,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Could not save API keys.');
      }

      setInputs({});
      await loadStatus();
      onKeysUpdated?.();
      window.dispatchEvent(new Event('pappu-keys-updated'));

      if (mode === 'wizard') {
        onComplete?.();
      } else {
        setFeedback({
          type: 'ok',
          text:
            data.messageRomanUrdu ||
            'API Keys save aur LIVE active ho gayi hain! App uninstall ya restart karne ki zaroorat nahi.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save API keys.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClearSingleKey = async (keyName: KeyName) => {
    setSaving(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/keys/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearKeys: [keyName], markSetupCompleted: true }),
      });
      if (resp.ok) {
        await loadStatus();
        onKeysUpdated?.();
        window.dispatchEvent(new Event('pappu-keys-updated'));
        setFeedback({ type: 'ok', text: `${keyName} remove kar di gayi hai.` });
      }
    } finally {
      setSaving(false);
    }
  };

  const content = (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-orange-700" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              {mode === 'wizard'
                ? '1-Time API Keys Setup (Optional Keys Baad Mein Bhi Daal Sakte Hain)'
                : 'Live API Keys Manager (Bina Uninstall / Bina Restart Update Karein)'}
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Apni keys ek hi dafa yahan paste karein — spaces khud clean ho jayengi aur keys{' '}
            <strong className="text-slate-900">foran LIVE active</strong> ho jayengi! Optional keys blank chhod dein tab bhi software 100% chalega.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {mode === 'wizard' && (
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={saving}
              className="px-3.5 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              Skip for Now (Baad mein daalein)
            </button>
          )}
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            <span>{mode === 'wizard' ? 'Save Keys & Launch App' : 'Save & Activate Live'}</span>
            {mode === 'wizard' && !saving && <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Live Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-lg px-4 py-2.5 text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Telegram Live Connection Banner */}
      {status?.telegramConnected && status.telegramBotUsername && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800 flex items-center justify-between gap-2">
          <span>
            <strong>Telegram Bot LIVE Connected:</strong> @{status.telegramBotUsername} (Automatic Long Polling — No Server Needed!)
          </span>
          <span className="font-semibold">ACTIVE ✓</span>
        </div>
      )}
      {status?.telegramError && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-800">
          <strong>Telegram Note:</strong> {status.telegramError}
        </div>
      )}

      {/* Logins First: Puter.com (Zero API Key Needed) */}
      <div className="rounded-xl border border-cyan-500/30 bg-cyan-50/60 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-cyan-600 text-white">
              NO API KEY NEEDED · LOGIN ONLY
            </span>
            <h3 className="text-sm font-semibold text-slate-900">Puter.com AI Mockup Generator</h3>
          </div>
          <p className="text-xs text-slate-600">
            Mockup Studio ke AI Mockup Generator dropdown mein <strong>Puter.com</strong> select karein aur sirf 1-click free login karein (Auto Sasta, FREE FLUX, Nano Banana, Flash — sirf free/saste models, koi API key nahi chahiye!).
          </p>
        </div>
      </div>

      {/* Key Groups Grid */}
      <div className="space-y-4">
        {KEY_GROUPS.map((group) => {
          const Icon = group.icon;
          const isHelpOpen = Boolean(openHelp[group.id]);
          const allConfigured = group.fields.every((f) => status?.keys[f.key]?.configured);
          const someConfigured = group.fields.some((f) => status?.keys[f.key]?.configured);

          return (
            <div
              key={group.id}
              className={`rounded-xl border p-4 space-y-3 ${
                group.required
                  ? 'border-orange-200 bg-orange-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      group.required ? 'bg-orange-100 text-orange-700' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">{group.title}</h3>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                          group.required
                            ? 'bg-orange-700 text-white'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {group.badgeText}
                      </span>
                      {allConfigured ? (
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-800">
                          Saved ✓
                        </span>
                      ) : someConfigured ? (
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-100 text-amber-800">
                          Partially Saved
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">{group.subtitle}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setOpenHelp((prev) => ({ ...prev, [group.id]: !prev[group.id] }))}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-700 hover:text-orange-800"
                >
                  <span>3-Step Guide</span>
                  {isHelpOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>

              {isHelpOpen && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-700 space-y-1">
                  {group.steps.map((step) => (
                    <p key={step}>{step}</p>
                  ))}
                </div>
              )}

              <div
                className={`grid grid-cols-1 ${group.fields.length > 1 ? 'sm:grid-cols-2' : ''} gap-3`}
              >
                {group.fields.map((field) => {
                  const stEntry = status?.keys[field.key];
                  const isRevealed = Boolean(revealed[field.key]);
                  const val = inputs[field.key] ?? '';
                  return (
                    <div key={field.key}>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="text-xs font-semibold text-slate-700">{field.label}</label>
                        {stEntry?.configured && (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-mono text-emerald-700">
                              Saved: {stEntry.masked}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleClearSingleKey(field.key)}
                              title={`Remove ${field.label}`}
                              className="text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          type={field.secret && !isRevealed ? 'password' : 'text'}
                          value={val}
                          onChange={(e) =>
                            setInputs((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          placeholder={
                            stEntry?.configured
                              ? `Already saved (${stEntry.masked}) — paste new to replace`
                              : field.placeholder
                          }
                          autoComplete="off"
                          spellCheck={false}
                          className="w-full px-3 py-2 pr-9 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600"
                        />
                        {field.secret && (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealed((prev) => ({ ...prev, [field.key]: !prev[field.key] }))
                            }
                            aria-label="Toggle visibility"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                          >
                            {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
        <p className="text-[11px] text-slate-500">
          100% Private: Tamam keys sirf aapke apne PC par save hoti hain. Baad mein kabhi bhi{' '}
          <strong>Settings → Live API Keys Manager</strong> (ya <strong>Ctrl+K</strong>) se update kar sakte hain!
        </p>
        <div className="flex items-center gap-2">
          {mode === 'wizard' && (
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={saving}
              className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50"
            >
              Skip Optional &amp; Open App
            </button>
          )}
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>{mode === 'wizard' ? 'Save Keys & Launch Pappu Only Etsy' : 'Save & Activate Live'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (mode === 'wizard') {
    return (
      <div className="min-h-screen bg-[#FAF9F6] text-slate-900 py-8 px-4 sm:px-6 overflow-y-auto">
        <div className="max-w-4xl mx-auto">
          <div className="mb-5 flex items-center justify-between gap-4 bg-slate-900 text-white rounded-xl px-5 py-4">
            <div className="flex items-center gap-3">
              <img
                src="/assets/pappu-logo.png"
                alt="Pappu Only Etsy"
                className="w-11 h-11 rounded-lg object-cover border border-orange-500/40"
              />
              <div>
                <div className="text-xs font-semibold text-orange-400 uppercase tracking-wider">
                  License Activated ✓ · Final Step
                </div>
                <h1 className="font-display text-lg font-bold">Pappu Only Etsy — Quick API Keys Setup</h1>
              </div>
            </div>
            <span className="hidden sm:inline-block text-xs text-slate-300">
              S S Soft Automation Technologies
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">{content}</div>
        </div>
      </div>
    );
  }

  return <div className="bg-white border border-slate-200 rounded-xl p-6">{content}</div>;
}
