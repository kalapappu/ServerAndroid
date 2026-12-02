import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { LicenseSession } from '../types';

interface ActivationGateProps {
  onActivated: (session: LicenseSession) => void;
}

export function ActivationGate({ onActivated }: ActivationGateProps) {
  const [licenseKey, setLicenseKey] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.machineId && typeof d.machineId === 'string') {
          setDeviceId((prev) => (prev.trim() ? prev : d.machineId));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedKey = licenseKey.trim().toUpperCase();
    const cleanedDevice = deviceId.trim();
    if (!cleanedKey) {
      setError('Enter your SOFT-XXXXX-XXXXX-XXXXX-XXXXX license key.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const resp = await fetch('/api/license/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: cleanedKey, device: cleanedDevice }),
      });
      const data = await resp.json();

      if (!resp.ok || !data.valid) {
        setError(data.reason || 'License key verification failed.');
        return;
      }

      const session: LicenseSession = {
        key: cleanedKey,
        deviceId: typeof data.deviceId === 'string' ? data.deviceId : cleanedDevice,
        valid: true,
        status: data.status || 'active',
        plan: data.plan || 'standard',
        customer: data.customer || 'Licensed Seller',
        maxSeats: Number(data.maxSeats || 1),
        expiresAt: data.expiresAt || null,
        verifiedAt: new Date().toISOString(),
      };
      onActivated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach KeyVault verification server.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-slate-900 flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <img
              src="/assets/pappu-logo.png"
              alt="Pappu Only Etsy"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
            />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              Pappu Only Etsy
            </span>
          </div>
          <div className="text-xs text-slate-500 whitespace-nowrap shrink-0">
            Etsy Automation Studio · KeyVault Licensed
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          {/* Left: KeyVault Verification Form */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-3">
                <KeyRound className="w-4 h-4 text-orange-700" />
                <span>License Activation</span>
                <span aria-hidden="true">·</span>
                <span>KeyVault Live Check</span>
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 headline-balance">
                Activate Pappu Only Etsy
              </h1>
              <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                Enter your issued KeyVault license key to unlock live Etsy market research, multi-AI SEO listings,
                photorealistic mockup studio, and Telegram/WhatsApp command control.
              </p>

              <form onSubmit={handleSubmit} className="mt-7 space-y-5">
                <div>
                  <label htmlFor="kv-key" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    License Key
                  </label>
                  <input
                    id="kv-key"
                    type="text"
                    value={licenseKey}
                    onChange={(e) => setLicenseKey(e.target.value.toUpperCase())}
                    placeholder="SOFT-XXXXX-XXXXX-XXXXX-XXXXX"
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tracking-wider text-slate-900 placeholder:text-slate-400 focus:border-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-600/15"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="kv-device" className="block text-xs font-semibold text-slate-700">
                      Device ID (Optional)
                    </label>
                    <span className="text-xs text-slate-500">Leave blank for unbound keys</span>
                  </div>
                  <input
                    id="kv-device"
                    type="text"
                    value={deviceId}
                    onChange={(e) => setDeviceId(e.target.value)}
                    placeholder="Only required if key is locked to a specific device"
                    autoComplete="off"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-600/15"
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-start gap-2.5"
                  >
                    <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-orange-700 px-5 py-3 text-sm font-semibold text-white hover:bg-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 focus-visible:ring-offset-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  <span>{loading ? 'Verifying with KeyVault...' : 'Verify & Unlock Studio'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>

            <div className="mt-8 pt-5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Verified server-side via Google Apps Script</span>
              </span>
              <span className="font-mono tabular-nums">HMAC-SHA256</span>
            </div>
          </section>

          {/* Right: Workflow Overview */}
          <aside className="lg:col-span-6 bg-slate-900 text-slate-100 rounded-xl p-8 flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-slate-400 mb-3">
                Complete Etsy Workflow · Works Before &amp; After Shop Launch
              </div>
              <h2 className="font-display text-xl font-semibold text-white tracking-wide headline-balance">
                Research, SEO copy, photorealistic mockups, and mobile command control in one workspace.
              </h2>

              <ol className="mt-7 space-y-5">
                <li className="border-b border-slate-800 pb-4">
                  <div className="text-sm font-semibold text-white">01. Dual-Mode Etsy Research &amp; Human-Speed Bridge</div>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                    Query live Etsy Open API v3 with your Keystring, run live web search grounding, or sync webpage
                    badges via the downloadable Chrome human-speed extension.
                  </p>
                </li>
                <li className="border-b border-slate-800 pb-4">
                  <div className="text-sm font-semibold text-white">02. Multi-AI SEO Listing Studio</div>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                    Switch freely between Gemini and OpenRouter free or paid models to generate 140-char titles,
                    exact 13 validated tags, descriptions, and Etsy fee profit margins.
                  </p>
                </li>
                <li className="border-b border-slate-800 pb-4">
                  <div className="text-sm font-semibold text-white">03. Studio Mockup Compositor</div>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                    Composite uploaded PNG/SVG designs or custom typography onto 6 studio-lit blank scenes with real
                    fabric multiply blending and 2000px Etsy PNG export.
                  </p>
                </li>
                <li>
                  <div className="text-sm font-semibold text-white">04. Telegram &amp; WhatsApp Commands</div>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                    Trigger live research and listings from Telegram, WhatsApp Cloud API, or the included local
                    personal WhatsApp QR bridge script.
                  </p>
                </li>
              </ol>
            </div>

            <div className="mt-8 pt-5 border-t border-slate-800 flex items-center gap-2 text-xs text-slate-400">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>All provider credentials stay server-side in AI Studio Secrets.</span>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
