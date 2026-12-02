import React, { useEffect, useState } from 'react';
import { Check, Copy, MessageSquare, QrCode, RefreshCw, Send, Terminal } from 'lucide-react';
import type { AiProvider, CommandLogEntry, ServerConfigStatus } from '../types';

interface AutomationPanelProps {
  config: ServerConfigStatus | null;
}

interface WhatsAppQrState {
  status: 'disconnected' | 'connecting' | 'qr' | 'connected' | 'error';
  qrDataUrl: string | null;
  pairingCode: string | null;
  pairingCodeAt: number | null;
  connectedPhone: string | null;
  connectedName: string | null;
  lastError: string | null;
  settings: {
    mode: 'self_and_allowed' | 'all_incoming';
    allowedNumbers: string;
    provider: AiProvider;
  };
}

export function AutomationPanel({ config }: AutomationPanelProps) {
  const [commandInput, setCommandInput] = useState('/niche ceramic coffee mug');
  const [provider, setProvider] = useState<AiProvider>('gemini');
  const [userPickedProvider, setUserPickedProvider] = useState(false);

  // Smart Tab 5 Default: prefer Groq (fastest <1s bot reply) -> Mistral -> NVIDIA -> OpenRouter -> Gemini
  useEffect(() => {
    if (userPickedProvider || !config) return;
    if (config.groq) setProvider('groq');
    else if (config.mistral) setProvider('mistral');
    else if (config.nvidia) setProvider('nvidia');
    else if (config.openrouter) setProvider('openrouter');
    else if (config.gemini) setProvider('gemini');
    else if (config.github) setProvider('github');
    else if (config.cloudflareText) setProvider('cloudflare');
  }, [
    userPickedProvider,
    config?.groq,
    config?.mistral,
    config?.nvidia,
    config?.openrouter,
    config?.gemini,
    config?.github,
    config?.cloudflareText,
  ]);
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState<CommandLogEntry[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // WhatsApp QR Scan Bot state
  const [waQr, setWaQr] = useState<WhatsAppQrState>({
    status: 'disconnected',
    qrDataUrl: null,
    pairingCode: null,
    pairingCodeAt: null,
    connectedPhone: null,
    connectedName: null,
    lastError: null,
    settings: { mode: 'self_and_allowed', allowedNumbers: '', provider: 'gemini' },
  });
  const [waBusy, setWaBusy] = useState(false);
  const [waAllowedDraft, setWaAllowedDraft] = useState('');
  const [waModeDraft, setWaModeDraft] = useState<'self_and_allowed' | 'all_incoming'>('self_and_allowed');
  const [waSavedFeedback, setWaSavedFeedback] = useState(false);
  const [waPhoneDraft, setWaPhoneDraft] = useState('');
  const [waPairBusy, setWaPairBusy] = useState(false);
  const [waPairError, setWaPairError] = useState<string | null>(null);

  const loadLogs = async () => {
    try {
      const resp = await fetch('/api/commands/logs');
      const data = await resp.json();
      if (Array.isArray(data.logs)) setLogs(data.logs);
    } catch {
      // Ignore transient error
    }
  };

  const loadWaQrStatus = async (syncDrafts = false) => {
    try {
      const resp = await fetch('/api/whatsapp-qr/status');
      if (!resp.ok) return;
      const data = (await resp.json()) as WhatsAppQrState;
      setWaQr(data);
      if (syncDrafts && data.settings) {
        setWaModeDraft(data.settings.mode);
        setWaAllowedDraft(data.settings.allowedNumbers || '');
      }
    } catch {
      // Ignore transient error
    }
  };

  useEffect(() => {
    loadLogs();
    loadWaQrStatus(true);
  }, []);

  useEffect(() => {
    const intervalMs = waQr.status === 'connecting' || waQr.status === 'qr' ? 2500 : 8000;
    const timer = setInterval(() => {
      loadWaQrStatus(false);
      loadLogs();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [waQr.status]);

  const handleWaConnect = async (resetSession = false) => {
    setWaBusy(true);
    try {
      await fetch('/api/whatsapp-qr/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resetSession }),
      });
      await loadWaQrStatus(false);
    } finally {
      setWaBusy(false);
    }
  };

  const handleWaPairingCode = async () => {
    setWaPairError(null);
    const phone = waPhoneDraft.replace(/\D+/g, '');
    if (phone.length < 9 || phone.length > 15) {
      setWaPairError('Sahi mobile number likhein (country code ke saath, misal 923001234567).');
      return;
    }
    setWaPairBusy(true);
    try {
      const resp = await fetch('/api/whatsapp-qr/pairing-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setWaPairError(data.error || 'Code nahi mil saka. Dobara try karein.');
        return;
      }
      await loadWaQrStatus(false);
    } catch (err) {
      setWaPairError(err instanceof Error ? err.message : 'Code request failed. Dobara try karein.');
    } finally {
      setWaPairBusy(false);
    }
  };

  const handleWaDisconnect = async (clearSession = false) => {
    setWaBusy(true);
    try {
      await fetch('/api/whatsapp-qr/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearSession }),
      });
      await loadWaQrStatus(false);
    } finally {
      setWaBusy(false);
    }
  };

  const handleSaveWaRules = async () => {
    setWaBusy(true);
    try {
      await fetch('/api/whatsapp-qr/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: waModeDraft,
          allowedNumbers: waAllowedDraft,
          provider,
        }),
      });
      await loadWaQrStatus(false);
      setWaSavedFeedback(true);
      setTimeout(() => setWaSavedFeedback(false), 1800);
    } finally {
      setWaBusy(false);
    }
  };

  const runCommand = async (cmdText: string) => {
    const clean = cmdText.trim();
    if (!clean) return;
    setRunning(true);
    try {
      await fetch('/api/commands/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: clean, provider }),
      });
      await loadLogs();
    } finally {
      setRunning(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runCommand(commandInput);
  };

  const baseUrl = (config?.appUrl || window.location.origin).replace(/\/$/, '');
  const telegramWebhookUrl = `${baseUrl}/api/webhooks/telegram`;
  const whatsappCloudWebhookUrl = `${baseUrl}/api/webhooks/whatsapp`;
  const universalWebhookUrl = `${baseUrl}/api/webhooks/command`;

  const copyValue = (id: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const quickCommands = [
    '/help',
    '/shops',
    '/quota',
    '/niche minimalist tote bag',
    '/watch ceramic coffee mug',
    '/watchlist',
    '/tags digital planner ipad',
    '/mockup ceramic mug | sunlit wooden table',
    '/queue ceramic mug 24.99',
    '29.99 sale 9.50 cost 4 shipping profit batao',
  ];

  const secretReadinessRows = [
    {
      envKey: 'KEYVAULT_VERIFY_URL',
      purpose: 'License activation verification (Google Apps Script)',
      active: Boolean(config?.keyvaultConfigured),
    },
    {
      envKey: 'GEMINI_API_KEY',
      purpose: 'Primary Gemini AI + live web search grounding',
      active: Boolean(config?.gemini),
    },
    {
      envKey: 'GROQ_API_KEY',
      purpose: 'Groq Free Llama ultra-fast fallback AI',
      active: Boolean(config?.groq),
    },
    {
      envKey: 'OPENROUTER_API_KEY',
      purpose: 'OpenRouter :free & paid LLM models',
      active: Boolean(config?.openrouter),
    },
    {
      envKey: 'GITHUB_MODELS_TOKEN',
      purpose: 'GitHub Models free GPT-4o / Llama backup AI',
      active: Boolean(config?.github),
    },
    {
      envKey: 'MISTRAL_API_KEY',
      purpose: 'Mistral AI free tier fallback engine',
      active: Boolean(config?.mistral),
    },
    {
      envKey: 'NVIDIA_API_KEY',
      purpose: 'NVIDIA NIM free inference backup AI',
      active: Boolean(config?.nvidia),
    },
    {
      envKey: 'CLOUDFLARE_API_TOKEN',
      purpose: 'Cloudflare Workers AI free text & FLUX mockups',
      active: Boolean(config?.cloudflareText),
    },
    {
      envKey: 'ETSY_API_KEYSTRING',
      purpose: 'Etsy Open API v3 live listings, tags & shop stats',
      active: Boolean(config?.etsyKeystring),
    },
    {
      envKey: 'TELEGRAM_BOT_TOKEN',
      purpose: 'Official Telegram Bot instant phone command replies',
      active: Boolean(config?.telegram),
    },
    {
      envKey: 'WHATSAPP_ACCESS_TOKEN',
      purpose: 'Official Meta WhatsApp Cloud API webhook replies',
      active: Boolean(config?.whatsappCloud),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top 2-Column Split: Live Command Console + Mobile Webhooks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Interactive Command Runner */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                <Terminal className="w-4 h-4 text-orange-700" />
                <span>Shared Engine for Telegram, WhatsApp &amp; Console</span>
              </div>
              <h2 className="font-display text-base font-semibold text-slate-900">Live Command Console</h2>
            </div>

            <div className="flex flex-col items-end gap-0.5">
              <select
                value={provider}
                onChange={(e) => {
                  setUserPickedProvider(true);
                  setProvider(e.target.value as AiProvider);
                }}
                aria-label="Bot AI Provider"
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-900"
              >
                <option value="groq">Groq (Recommended · Fastest Bot)</option>
                <option value="gemini">Gemini (Live Web)</option>
                <option value="openrouter">OpenRouter (Free)</option>
                <option value="mistral">Mistral AI (Free Tier)</option>
                <option value="nvidia">NVIDIA NIM (Free Credits)</option>
                <option value="github">GitHub Models (Optional)</option>
                <option value="cloudflare">Cloudflare Text</option>
              </select>
              <span className="text-[10px] text-slate-500">Auto-shifts on limit</span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder='Type /niche, /tags, /listing OR Roman Urdu like "ceramic mug ke tags do"'
              className="flex-1 px-3.5 py-2.5 font-mono text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600"
            />
            <button
              type="submit"
              disabled={running}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-orange-700 text-white text-sm font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60 whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              <span>{running ? 'Running...' : 'Run'}</span>
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
            <span>Try command:</span>
            {quickCommands.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => {
                  setCommandInput(cmd);
                  runCommand(cmd);
                }}
                className="font-mono text-slate-700 hover:text-orange-700 underline decoration-slate-300 underline-offset-4"
              >
                {cmd}
              </button>
            ))}
          </div>

          {/* Command History Feed */}
          <div className="pt-4 border-t border-slate-100 space-y-3 max-h-[420px] overflow-y-auto">
            {logs.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500">
                Run any slash command above to test the exact reply your Telegram or WhatsApp bot will send.
              </div>
            ) : (
              logs.map((entry) => (
                <div key={entry.id} className="border border-slate-200 rounded-lg p-4 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900">{entry.command}</span>
                    <span className="font-mono tabular-nums">
                      {entry.channel} · {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {entry.reply}
                  </pre>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Right: Telegram + WhatsApp Cloud + Personal WhatsApp QR Bridge */}
        <aside className="lg:col-span-5 space-y-5">
          {/* Telegram */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900">01. Telegram Smart Bot</h3>
              <span className={`text-xs font-medium ${config?.telegram ? 'text-emerald-700' : 'text-amber-700'}`}>
                {config?.telegramConnected && config?.telegramBotUsername
                  ? `@${config.telegramBotUsername} Live`
                  : config?.telegram
                    ? 'Token Configured'
                    : 'Add Token in Secrets'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Understands slash commands AND normal Roman Urdu / English chat. Auto Long Polling runs on PC without hosting. Optional webhook URL:
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-[11px] text-slate-800 truncate">
                {telegramWebhookUrl}
              </code>
              <button
                type="button"
                onClick={() => copyValue('tg', telegramWebhookUrl)}
                className="p-2 border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 shrink-0"
                aria-label="Copy Telegram webhook URL"
              >
                {copiedId === 'tg' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* 02. Built-in WhatsApp QR Scan Bot */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-emerald-700 shrink-0" />
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  02. WhatsApp QR Scan Bot
                </h3>
              </div>
              <span
                className={`text-xs font-medium whitespace-nowrap ${
                  waQr.status === 'connected'
                    ? 'text-emerald-700'
                    : waQr.status === 'qr' || waQr.status === 'connecting'
                      ? 'text-orange-700'
                      : 'text-slate-500'
                }`}
              >
                {waQr.status === 'connected'
                  ? `Connected (${waQr.connectedPhone})`
                  : waQr.status === 'qr'
                    ? 'Scan QR Now'
                    : waQr.status === 'connecting'
                      ? 'Starting...'
                      : 'Disconnected'}
              </span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              No Meta API needed. Scan QR with WhatsApp (Linked Devices) to send the exact same Roman Urdu &amp; English
              commands as Telegram directly from WhatsApp.
            </p>

            {waQr.lastError && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {waQr.lastError}
              </div>
            )}

            {waQr.status === 'qr' && waQr.qrDataUrl && (
              <div className="flex flex-col items-center gap-2 p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <img
                  src={waQr.qrDataUrl}
                  alt="Scan WhatsApp QR Code"
                  className="w-52 h-52 rounded-md bg-white p-2 border border-slate-200"
                />
                <span className="text-xs text-slate-600 text-center">
                  WhatsApp → Linked Devices → Link a Device → Scan this QR
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {waQr.status === 'connected' ? (
                <>
                  <button
                    type="button"
                    disabled={waBusy}
                    onClick={() => handleWaDisconnect(false)}
                    className="px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Pause Bot
                  </button>
                  <button
                    type="button"
                    disabled={waBusy}
                    onClick={() => handleWaDisconnect(true)}
                    className="px-3.5 py-2 text-xs font-semibold border border-rose-300 rounded-lg text-rose-700 hover:bg-rose-50 whitespace-nowrap"
                  >
                    Logout &amp; Switch Number
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={waBusy}
                    onClick={() => handleWaConnect(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>{waQr.status === 'qr' ? 'Refresh QR' : 'Connect via QR Scan'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={waBusy}
                    onClick={() => handleWaConnect(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>New QR</span>
                  </button>
                </>
              )}
            </div>

            {waQr.status !== 'connected' && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="text-xs font-semibold text-slate-800">
                  QR ke baghair — Code se connect
                </div>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    value={waPhoneDraft}
                    onChange={(e) => setWaPhoneDraft(e.target.value)}
                    placeholder="923001234567"
                    className="flex-1 min-w-0 px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900"
                  />
                  <button
                    type="button"
                    disabled={waBusy || waPairBusy}
                    onClick={handleWaPairingCode}
                    className="px-3.5 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    {waPairBusy ? 'Code...' : 'Get Code'}
                  </button>
                </div>
                {waPairError && (
                  <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2.5 py-1.5">
                    {waPairError}
                  </div>
                )}
                {waQr.pairingCode ? (
                  <div className="flex flex-col items-center gap-1 p-3 bg-white border border-slate-200 rounded-md">
                    <span className="text-2xl font-mono font-bold tracking-[0.2em] text-slate-900">
                      {waQr.pairingCode}
                    </span>
                    <span className="text-[11px] text-slate-600 text-center">
                      Phone par WhatsApp → Settings → Linked Devices → Link with phone number → ye code likhein (agar expire ho jaye to Get Code dobara dabayein)
                    </span>
                  </div>
                ) : (
                  <span className="block text-[11px] text-slate-500">
                    Number likhein aur Get Code dabayein — fresh 8-digit WhatsApp link code mil jayega.
                  </span>
                )}
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Reply Mode</label>
                  <select
                    value={waModeDraft}
                    onChange={(e) => setWaModeDraft(e.target.value as 'self_and_allowed' | 'all_incoming')}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                  >
                    <option value="self_and_allowed">Self-Chat &amp; Allowed Numbers (Safe)</option>
                    <option value="all_incoming">All Incoming Chats</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Allowed Command Numbers
                  </label>
                  <input
                    type="text"
                    value={waAllowedDraft}
                    onChange={(e) => setWaAllowedDraft(e.target.value)}
                    placeholder="923161146799, 92300..."
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  Tip: Message yourself on WhatsApp to command the bot privately.
                </span>
                <button
                  type="button"
                  disabled={waBusy}
                  onClick={handleSaveWaRules}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-md text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  {waSavedFeedback ? 'Saved' : 'Save Rules'}
                </button>
              </div>
            </div>
          </div>

          {/* 03. WhatsApp Official Cloud API */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">03. WhatsApp Cloud API Webhook</h3>
              <span className={`text-xs font-medium ${config?.whatsappCloud ? 'text-emerald-700' : 'text-slate-500'}`}>
                {config?.whatsappCloud ? 'Active' : 'Optional Meta API'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Official 24/7 Meta webhook. Add <span className="font-mono">WHATSAPP_ACCESS_TOKEN</span> and{' '}
              <span className="font-mono">WHATSAPP_PHONE_NUMBER_ID</span> in Secrets and verify with this callback URL:
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-[11px] text-slate-800 truncate">
                {whatsappCloudWebhookUrl}
              </code>
              <button
                type="button"
                onClick={() => copyValue('wa', whatsappCloudWebhookUrl)}
                className="p-2 border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 shrink-0"
                aria-label="Copy WhatsApp webhook URL"
              >
                {copiedId === 'wa' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* 04. Universal Command Endpoint (Custom Automations) */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3.5">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <MessageSquare className="w-4 h-4 text-orange-700" />
              <span>Universal JSON Command Webhook</span>
            </div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              04. Universal Command Endpoint
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Point any external bridge, Make.com, or Zapier workflow to this POST endpoint with{' '}
              <span className="font-mono">{'{"command":"/niche ceramic mug"}'}</span> to execute Etsy commands remotely.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-[11px] text-slate-800 truncate">
                {universalWebhookUrl}
              </code>
              <button
                type="button"
                onClick={() => copyValue('uni', universalWebhookUrl)}
                className="p-2 border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 shrink-0"
                aria-label="Copy Universal command URL"
              >
                {copiedId === 'uni' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Read-Only Server Environment Readiness Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">Server Secrets Readiness</h3>
            <p className="text-xs text-slate-500">
              Manage keys anytime inside Settings → API Keys Setup Wizard (or press Ctrl+K in the Windows Desktop App)
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 sm:px-6">Secret Variable</th>
                <th className="py-3 px-3 sm:px-4">Role in Workflow</th>
                <th className="py-3 px-4 sm:px-6 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {secretReadinessRows.map((row) => (
                <tr key={row.envKey}>
                  <td className="py-3 px-4 sm:px-6 font-mono text-[11px] sm:text-xs font-semibold text-slate-900 break-all sm:whitespace-nowrap">
                    {row.envKey}
                  </td>
                  <td className="py-3 px-3 sm:px-4 text-xs text-slate-600">{row.purpose}</td>
                  <td className="py-3 px-4 sm:px-6 text-right text-xs font-semibold whitespace-nowrap">
                    <span className={row.active ? 'text-emerald-700' : 'text-amber-700'}>
                      {row.active ? 'Configured' : 'Not Configured'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
