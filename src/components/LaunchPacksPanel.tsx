import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Image as ImageIcon, Pencil, Store, Trash2 } from 'lucide-react';
import type { EtsySafetyState, LaunchPack, ServerConfigStatus } from '../types';

interface LaunchPacksPanelProps {
  packs: LaunchPack[];
  config: ServerConfigStatus | null;
  onRefreshConfig?: () => void;
  onEditPack: (pack: LaunchPack) => void;
  onOpenMockupsForPack: (pack: LaunchPack) => void;
  onDeletePack: (id: string) => Promise<void>;
  onCreateNew: () => void;
}

export function LaunchPacksPanel({
  packs,
  config,
  onRefreshConfig,
  onEditPack,
  onOpenMockupsForPack,
  onDeletePack,
  onCreateNew,
}: LaunchPacksPanelProps) {
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [oauthUrl, setOauthUrl] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [oauthConnectedShop, setOauthConnectedShop] = useState<string | null>(null);
  const [loadingOauth, setLoadingOauth] = useState(false);

  useEffect(() => {
    const syncEtsyOAuthStatus = async () => {
      try {
        const resp = await fetch('/api/etsy/safety-state');
        if (resp.ok) {
          const data = (await resp.json()) as EtsySafetyState;
          if (data.lockedShops && data.lockedShops.length > 0) {
            const active =
              data.lockedShops.find((s) => s.shopId === data.activeShopId) || data.lockedShops[0];
            setOauthConnectedShop(active.shopName);
            if (oauthUrl) {
              setOauthUrl(null);
              setOauthError(null);
            }
          }
        }
      } catch {
        // Ignore transient poll errors
      }
      onRefreshConfig?.();
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'ETSY_OAUTH_DONE') {
        void syncEtsyOAuthStatus();
      }
    };

    const handleFocus = () => {
      if (oauthUrl || !config?.etsyShopConnected) {
        void syncEtsyOAuthStatus();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && oauthUrl) {
        void syncEtsyOAuthStatus();
      }
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    let pollTimer: number | null = null;
    if (oauthUrl) {
      pollTimer = window.setInterval(() => {
        void syncEtsyOAuthStatus();
      }, 3000);
    }

    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
    };
  }, [oauthUrl, config?.etsyShopConnected]);

  const filtered = packs.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.listing.title.toLowerCase().includes(search.toLowerCase()) ||
      p.listing.tags.some((t) => t.toLowerCase().includes(search.toLowerCase()))
  );

  const handleCopyFullListing = (pack: LaunchPack) => {
    const formatted = [
      `TITLE:\n${pack.listing.title}`,
      `\nPRICE: $${pack.targetPrice.toFixed(2)}`,
      `\n13 TAGS:\n${pack.listing.tags.join(', ')}`,
      `\nMATERIALS:\n${pack.listing.materials.join(', ')}`,
      `\nDESCRIPTION:\n${pack.listing.description}`,
    ].join('\n');
    navigator.clipboard.writeText(formatted);
    setCopiedId(pack.id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handlePrepareEtsyOAuth = async () => {
    setLoadingOauth(true);
    setOauthError(null);
    try {
      const resp = await fetch('/api/etsy/oauth/url');
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Unable to generate Etsy OAuth link.');
      setOauthUrl(data.url);
    } catch (err) {
      setOauthError(err instanceof Error ? err.message : 'Etsy OAuth preparation failed.');
    } finally {
      setLoadingOauth(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex-1 min-w-[240px] max-w-md">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter saved launch packs by title or tag..."
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600"
          />
        </div>

        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 whitespace-nowrap"
        >
          <span>New Listing Pack</span>
        </button>
      </div>

      {/* Saved Packs List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <h3 className="font-display text-base font-semibold text-slate-900">
            {packs.length === 0 ? 'No Launch Packs saved yet' : 'No packs match your filter'}
          </h3>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            Generate a listing in the SEO Builder and attach photorealistic mockups to keep ready-to-publish Etsy
            product packs organized in one place.
          </p>
          {packs.length === 0 && (
            <button
              type="button"
              onClick={onCreateNew}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800"
            >
              <span>Create First Launch Pack</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((pack) => {
            const fees = 0.2 + pack.targetPrice * 0.065 + (pack.targetPrice * 0.03 + 0.25);
            const net = pack.targetPrice - pack.costOfGoods - pack.shippingCost - fees;
            return (
              <article
                key={pack.id}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row gap-6 justify-between"
              >
                <div className="flex-1 min-w-0 space-y-3">
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                    <span className="capitalize font-medium text-slate-800">{pack.status}</span>
                    <span aria-hidden="true">·</span>
                    <span>{pack.productType}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{pack.listing.tags.length} tags</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{pack.mockups.length} mockups</span>
                  </div>

                  <h3 className="font-display text-base font-semibold text-slate-900 leading-snug">
                    {pack.listing.title}
                  </h3>

                  <div className="text-xs font-mono text-slate-600 truncate">
                    {pack.listing.tags.join(' · ')}
                  </div>

                  <div className="flex flex-wrap items-center gap-6 pt-2 text-xs">
                    <div>
                      <span className="text-slate-500 mr-1.5">Retail:</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        ${pack.targetPrice.toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 mr-1.5">Est. Net Profit:</span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          net >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        ${net.toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 mr-1.5">Updated:</span>
                      <span className="font-mono text-slate-700 tabular-nums">
                        {new Date(pack.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Mockup Preview Strip + Actions */}
                <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4 shrink-0">
                  {pack.mockups.length > 0 ? (
                    <div className="flex items-center gap-2">
                      {pack.mockups.slice(0, 3).map((m) => (
                        <img
                          key={m.id}
                          src={m.dataUrl}
                          alt={m.sceneName}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-lg object-cover border border-slate-200"
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400">No mockups attached yet</div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onEditPack(pack)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit SEO</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMockupsForPack(pack)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Add Mockup</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyFullListing(pack)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
                    >
                      {copiedId === pack.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === pack.id ? 'Copied' : 'Copy Listing'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePack(pack.id)}
                      aria-label="Delete Launch Pack"
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Post-Shop Official Etsy OAuth Readiness */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
              <Store className="w-4 h-4 text-orange-700" />
              <span>Official Etsy Open API v3 · PKCE OAuth 2.0</span>
            </div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Connect Etsy Shop (Ready Once Your Shop Is Open)
            </h3>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              Your Etsy Keystring already powers live market research without a shop. Once you create your seller shop
              on Etsy, generate an official OAuth link below to authorize direct draft listing uploads safely.
            </p>
          </div>

          <button
            type="button"
            onClick={handlePrepareEtsyOAuth}
            disabled={loadingOauth || !config?.etsyKeystring}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <span>{loadingOauth ? 'Preparing Link...' : 'Generate Etsy OAuth Link'}</span>
          </button>
        </div>

        {oauthError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">{oauthError}</div>
        )}

        {(oauthConnectedShop || config?.etsyShopName) && !oauthUrl && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0 text-emerald-700" />
            <span>
              Etsy Shop Connected: <strong>{oauthConnectedShop || config?.etsyShopName}</strong>
            </span>
          </div>
        )}

        {oauthUrl && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-slate-600">
              Official Etsy OAuth PKCE authorization link generated (auto-refreshes once approved):
            </span>
            <a
              href={oauthUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-orange-700 hover:underline whitespace-nowrap"
            >
              <span>Authorize Pappu Only Etsy on Etsy.com</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </section>
    </div>
  );
}
