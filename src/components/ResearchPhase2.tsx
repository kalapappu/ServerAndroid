import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookmarkPlus,
  Download,
  ExternalLink,
  Filter,
  Save,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { AiProvider, EtsyMarketListing, NicheResearchResult } from '../types';
import { downloadPhase1Csv } from './ResearchPhase1';

// ============================================================================
// PHASE 2 — Competitor Listing Analyser, AI Review Insights, Product Seeker,
// Library (localStorage). Frontend panels + tiny additive server endpoints
// (/api/research/listing, /api/research/review-insights). No existing
// feature touched.
// ============================================================================

// ----------------------------------------------------------------------------
// Library store (localStorage, max 100 items)
// ----------------------------------------------------------------------------

export type LibraryKind = 'keyword' | 'shop' | 'listing' | 'research' | 'trending' | 'idea' | 'report';

export interface LibraryItem {
  id: string;
  kind: LibraryKind;
  title: string;
  subtitle?: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

const LIB_KEY = 'pappu_etsy_library_v1';
const LIB_MAX = 100;
export const LIBRARY_UPDATED_EVENT = 'pappu:library-updated';

function notifyLibraryUpdated() {
  try {
    window.dispatchEvent(new CustomEvent(LIBRARY_UPDATED_EVENT));
  } catch {
    // Ignore (non-browser test env)
  }
}

export function loadLibrary(): LibraryItem[] {
  try {
    const raw = localStorage.getItem(LIB_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LibraryItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((i) => i && typeof i.id === 'string' && typeof i.title === 'string').slice(0, LIB_MAX);
  } catch {
    return [];
  }
}

export function saveLibraryItem(
  kind: LibraryKind,
  title: string,
  payload: Record<string, unknown>,
  subtitle?: string
): LibraryItem | null {
  try {
    const clean = title.trim();
    if (!clean) return null;
    const items = loadLibrary();
    const dup = items.find((i) => i.kind === kind && i.title.toLowerCase() === clean.toLowerCase());
    if (dup) return dup;
    const item: LibraryItem = {
      id: `lib-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind,
      title: clean,
      subtitle: subtitle?.trim() || undefined,
      payload,
      createdAt: new Date().toISOString(),
    };
    localStorage.setItem(LIB_KEY, JSON.stringify([item, ...items].slice(0, LIB_MAX)));
    notifyLibraryUpdated();
    return item;
  } catch {
    return null;
  }
}

export function deleteLibraryItem(id: string): LibraryItem[] {
  try {
    const next = loadLibrary().filter((i) => i.id !== id);
    localStorage.setItem(LIB_KEY, JSON.stringify(next));
    notifyLibraryUpdated();
    return next;
  } catch {
    return loadLibrary();
  }
}

// ----------------------------------------------------------------------------
// Shared small UI helpers
// ----------------------------------------------------------------------------

function SectionHead(props: { title: string; hint?: string; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="font-display text-sm font-semibold text-slate-900">{props.title}</h3>
        {props.hint && <p className="text-xs text-slate-500 mt-0.5">{props.hint}</p>}
      </div>
      {props.right && <div className="flex flex-wrap gap-2">{props.right}</div>}
    </div>
  );
}

function asNum(v: unknown): number | null {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

// ----------------------------------------------------------------------------
// Competitor Listing Analyser
// ----------------------------------------------------------------------------

export interface CompetitorListingData {
  id: string;
  title: string;
  shopName: string;
  price: number;
  currency: string;
  favorites: number;
  views: number;
  tags: string[];
  url: string;
}

interface CompareRow {
  label: string;
  value: string;
  status: 'good' | 'warn' | 'bad' | 'neutral';
  fix: string;
}

function buildListingComparison(
  l: CompetitorListingData,
  refAvgPrice: number | null,
  marketAvgFav: number | null,
  mainKeyword: string
): CompareRow[] {
  const rows: CompareRow[] = [];
  const kw = mainKeyword.trim().toLowerCase();

  rows.push({
    label: 'Title',
    value: `${l.title.length}/140 chars${kw && l.title.toLowerCase().startsWith(kw) ? ' · keyword first' : kw ? ' · keyword NOT first' : ''}`,
    status: l.title.length === 0 ? 'bad' : l.title.length <= 140 && (!kw || l.title.toLowerCase().startsWith(kw)) ? 'good' : 'warn',
    fix: l.title.length > 140 ? 'Title over 140 chars — trim filler words.' : kw && !l.title.toLowerCase().startsWith(kw) ? 'Beat them: put the main keyword at the very start of YOUR title.' : 'Title structure is solid — mirror its keyword order.',
  });

  const priceNote =
    refAvgPrice !== null && refAvgPrice > 0 && l.price > 0
      ? `${l.currency} ${l.price.toFixed(2)} vs market ~${refAvgPrice.toFixed(2)} (${Math.round((l.price / refAvgPrice) * 100)}%)`
      : l.price > 0
        ? `${l.currency} ${l.price.toFixed(2)} (market avg unavailable)`
        : 'Data unavailable';
  const ratio = refAvgPrice && refAvgPrice > 0 && l.price > 0 ? l.price / refAvgPrice : null;
  rows.push({
    label: 'Price',
    value: priceNote,
    status: ratio === null ? 'neutral' : ratio >= 0.85 && ratio <= 1.25 ? 'good' : ratio < 0.85 ? 'warn' : 'bad',
    fix: ratio === null ? 'Enter market average to judge their pricing.' : ratio < 0.85 ? 'They undercut the market — compete on bundles/photos, not a price war.' : ratio > 1.25 ? 'Priced well above market — an opening to undercut with equal quality.' : 'Priced at market — differentiate with images + personalization.',
  });

  rows.push({
    label: 'Favorites',
    value: l.favorites > 0 ? `~${l.favorites.toLocaleString()}${marketAvgFav !== null && marketAvgFav > 0 ? ` (market avg ~${Math.round(marketAvgFav).toLocaleString()})` : ''}` : 'Data unavailable',
    status: l.favorites <= 0 || marketAvgFav === null ? 'neutral' : l.favorites >= marketAvgFav * 1.5 ? 'bad' : l.favorites <= marketAvgFav * 0.5 ? 'good' : 'neutral',
    fix: l.favorites <= 0 ? 'No favorite signal — check their reviews/photos manually.' : marketAvgFav !== null && l.favorites >= marketAvgFav * 1.5 ? 'Strong listing — study their photos + first 3 tags before cloning the angle.' : 'Beatable engagement — your listing can outrank with better CTR.',
  });

  rows.push({
    label: 'Views',
    value: l.views > 0 ? `~${l.views.toLocaleString()}` : 'Data unavailable',
    status: 'neutral',
    fix: 'Views are rarely public — use favorites + reviews as the real signal.',
  });

  const longTags = l.tags.filter((t) => t.length > 20);
  rows.push({
    label: 'Tags',
    value: l.tags.length === 0 ? 'Data unavailable' : `${l.tags.length}/13 tags${longTags.length ? ` · ${longTags.length} over 20 chars` : ' · all ≤ 20 chars'}`,
    status: l.tags.length === 0 ? 'neutral' : l.tags.length >= 10 && longTags.length === 0 ? 'good' : 'warn',
    fix: l.tags.length === 0 ? 'Tags hidden — pull them via Niche Research on this keyword.' : 'Copy their best 3–5 tags into YOUR 13-tag set (≤ 20 chars each).',
  });

  return rows;
}

export function CompetitorListingPanel(props: {
  initialUrl: string;
  aiProvider: AiProvider;
  defaultRefPrice: number | null;
  defaultKeyword: string;
  marketAvgFav: number | null;
  onSendToSeo: (keyword: string, seedTags: string[], avgPrice?: number) => void;
}) {
  const [url, setUrl] = useState(props.initialUrl || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoNote, setAutoNote] = useState<string | null>(null);
  const [listing, setListing] = useState<CompetitorListingData | null>(null);
  const [manualMode, setManualMode] = useState(false);
  const [mTitle, setMTitle] = useState('');
  const [mShop, setMShop] = useState('');
  const [mPrice, setMPrice] = useState('');
  const [mViews, setMViews] = useState('');
  const [mFav, setMFav] = useState('');
  const [mTags, setMTags] = useState('');
  const [refAvg, setRefAvg] = useState(props.defaultRefPrice && props.defaultRefPrice > 0 ? String(props.defaultRefPrice.toFixed(2)) : '');
  const [mainKeyword, setMainKeyword] = useState(props.defaultKeyword || '');
  const [savedTick, setSavedTick] = useState(false);
  const lastInitial = useRef('');

  const analyze = async (targetUrl: string) => {
    const clean = targetUrl.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setAutoNote(null);
    try {
      const resp = await fetch('/api/research/listing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: clean, provider: props.aiProvider }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Listing lookup failed.');
      }
      if (data.needsManual) {
        setListing(null);
        setManualMode(true);
        setAutoNote(data.message || 'Auto-load unavailable — use manual entry below.');
        return;
      }
      const l = data.listing as CompetitorListingData;
      setListing({
        id: String(l.id || 'listing'),
        title: String(l.title || 'Untitled listing'),
        shopName: String(l.shopName || 'Etsy Seller'),
        price: Number(l.price || 0),
        currency: String(l.currency || 'USD'),
        favorites: Number(l.favorites || 0),
        views: Number(l.views || 0),
        tags: Array.isArray(l.tags) ? l.tags.map(String) : [],
        url: String(l.url || clean),
      });
      setManualMode(false);
      if (data.source === 'web_grounding') {
        setAutoNote('AI web estimate — verify price/tags on the live Etsy page before acting.');
      }
    } catch (err) {
      setManualMode(true);
      setAutoNote(err instanceof Error ? err.message : 'Auto-load failed — manual entry works without any API.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (props.initialUrl && props.initialUrl !== lastInitial.current) {
      lastInitial.current = props.initialUrl;
      setUrl(props.initialUrl);
      analyze(props.initialUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.initialUrl]);

  const useManual = () => {
    const tags = mTags.split(/[\n,]+/).map((t) => t.trim()).filter(Boolean);
    if (!mTitle.trim() && tags.length === 0 && !mPrice.trim()) {
      setError('Manual entry: title, price ya tags mein se kuch to bharein.');
      return;
    }
    setError(null);
    setListing({
      id: 'manual',
      title: mTitle.trim() || 'Manual listing',
      shopName: mShop.trim() || 'Competitor shop',
      price: asNum(mPrice) ?? 0,
      currency: 'USD',
      favorites: asNum(mFav) ?? 0,
      views: asNum(mViews) ?? 0,
      tags,
      url: url.trim() || 'https://www.etsy.com',
    });
  };

  const refNum = asNum(refAvg);
  const rows = useMemo(
    () => (listing ? buildListingComparison(listing, refNum, props.marketAvgFav, mainKeyword) : []),
    [listing, refAvg, props.marketAvgFav, mainKeyword]
  );

  const exportCsv = () => {
    if (!listing) return;
    downloadPhase1Csv(
      `competitor-listing-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Field', 'Value'],
      [
        ['Listing URL', listing.url],
        ['Title', listing.title],
        ['Shop', listing.shopName],
        ['Price', listing.price > 0 ? `${listing.currency} ${listing.price.toFixed(2)}` : 'Data unavailable'],
        ['Favorites', listing.favorites > 0 ? listing.favorites : 'Data unavailable'],
        ['Views', listing.views > 0 ? listing.views : 'Data unavailable'],
        ['Tags', listing.tags.join(' | ') || 'Data unavailable'],
        ...rows.map((r): string[] => [`Compare: ${r.label}`, `${r.value} — ${r.fix}`]),
      ]
    );
  };

  const saveToLibrary = () => {
    if (!listing) return;
    const ok = saveLibraryItem('listing', listing.title.slice(0, 80), { url: listing.url, title: listing.title, price: listing.price, tags: listing.tags, shopName: listing.shopName }, listing.shopName);
    if (ok) {
      setSavedTick(true);
      setTimeout(() => setSavedTick(false), 1500);
    }
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          analyze(url);
        }}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-3"
      >
        <SectionHead title="Competitor Listing Analyser" hint="Paste any etsy.com/listing/... URL. Etsy API if connected, else AI web estimate, else manual entry — always works." />
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.etsy.com/listing/123456789/..."
            className="md:col-span-9 w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900"
          />
          <button type="submit" disabled={loading} className="md:col-span-3 px-4 py-2.5 bg-orange-700 text-white text-sm font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60 whitespace-nowrap">
            {loading ? 'Analyzing...' : 'Analyze Listing'}
          </button>
        </div>
        {autoNote && <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900">{autoNote}</div>}
        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">{error}</div>}
      </form>

      {(manualMode || !listing) && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <SectionHead title="Manual entry (no API needed)" hint="Etsy page se copy-paste karein — title, price, tags. Views/favorites agar nazar aayein to likhein, warna khaali chhorein." />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block"><span className="text-xs font-semibold text-slate-600">Title</span>
              <input value={mTitle} onChange={(e) => setMTitle(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" /></label>
            <label className="block"><span className="text-xs font-semibold text-slate-600">Shop name</span>
              <input value={mShop} onChange={(e) => setMShop(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" /></label>
            <label className="block"><span className="text-xs font-semibold text-slate-600">Price (USD)</span>
              <input value={mPrice} onChange={(e) => setMPrice(e.target.value)} inputMode="decimal" className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900" /></label>
            <label className="block"><span className="text-xs font-semibold text-slate-600">Tags (comma separated)</span>
              <input value={mTags} onChange={(e) => setMTags(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900" /></label>
            <label className="block"><span className="text-xs font-semibold text-slate-600">Favorites (if visible)</span>
              <input value={mFav} onChange={(e) => setMFav(e.target.value)} inputMode="numeric" className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900" /></label>
            <label className="block"><span className="text-xs font-semibold text-slate-600">Views (if visible)</span>
              <input value={mViews} onChange={(e) => setMViews(e.target.value)} inputMode="numeric" className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900" /></label>
          </div>
          <button type="button" onClick={useManual} className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 whitespace-nowrap">Compare Manual Entry</button>
        </div>
      )}

      {listing && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs text-slate-500">{listing.shopName}</div>
              <h3 className="font-display text-base font-semibold text-slate-900">{listing.title}</h3>
              <div className="mt-1 text-sm font-mono text-slate-700">
                {listing.price > 0 ? `${listing.currency} ${listing.price.toFixed(2)}` : 'Price: Data unavailable'} ·{' '}
                {listing.favorites > 0 ? `${listing.favorites.toLocaleString()} favorites` : 'favorites: Data unavailable'} ·{' '}
                {listing.views > 0 ? `${listing.views.toLocaleString()} views` : 'views: Data unavailable'}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap">
                <Download className="w-3.5 h-3.5" /><span>Export CSV</span>
              </button>
              <button type="button" onClick={saveToLibrary} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap">
                <BookmarkPlus className="w-3.5 h-3.5" /><span>{savedTick ? 'Saved!' : 'Save'}</span>
              </button>
              <a href={listing.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap">
                <span>Open on Etsy</span><ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block"><span className="text-xs font-semibold text-slate-600">Market avg price (USD) — compare against</span>
              <input value={refAvg} onChange={(e) => setRefAvg(e.target.value)} inputMode="decimal" className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900" /></label>
            <label className="block"><span className="text-xs font-semibold text-slate-600">Your main keyword</span>
              <input value={mainKeyword} onChange={(e) => setMainKeyword(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" /></label>
          </div>

          <div className="divide-y divide-slate-100">
            {rows.map((r) => (
              <div key={r.label} className="py-3 flex items-start gap-3">
                <span className={`mt-0.5 shrink-0 px-2 py-0.5 rounded text-[10px] font-bold ${r.status === 'good' ? 'bg-emerald-100 text-emerald-700' : r.status === 'warn' ? 'bg-amber-100 text-amber-700' : r.status === 'bad' ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}`}>
                  {r.label.toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="text-sm text-slate-900">{r.value}</div>
                  <div className="text-xs text-slate-600 mt-0.5">→ {r.fix}</div>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => props.onSendToSeo(mainKeyword.trim() || listing.title.slice(0, 60), listing.tags.slice(0, 13), listing.price || undefined)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" /><span>Beat it — Build SEO</span>
          </button>
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// AI Review Insights (AI endpoint + offline heuristic fallback)
// ----------------------------------------------------------------------------

export interface ReviewInsights {
  summary: string;
  praise: string[];
  complaints: string[];
  improvements: string[];
  source: 'ai' | 'heuristic';
}

const PRAISE_WORDS = ['love', 'loved', 'great', 'perfect', 'beautiful', 'amazing', 'excellent', 'fast', 'quick', 'quality', 'gorgeous', 'stunning', 'easy', 'highly recommend', 'exactly', 'better than', 'wonderful', 'fantastic', 'happy', 'pleased'];
const COMPLAINT_WORDS = ['late', 'slow', 'broken', 'damaged', 'poor', 'disappoint', 'wrong', 'missing', 'never arrived', 'bad', 'cheap', 'small', 'different', 'issue', 'problem', 'refund', 'return', 'not as', 'flimsy', 'smell'];

export function computeReviewHeuristic(reviewsText: string): ReviewInsights {
  const sentences = reviewsText.split(/[\n.!?]+/).map((s) => s.trim()).filter((s) => s.length > 12).slice(0, 200);
  const praise: string[] = [];
  const complaints: string[] = [];
  for (const s of sentences) {
    const low = s.toLowerCase();
    if (COMPLAINT_WORDS.some((w) => low.includes(w))) {
      if (complaints.length < 8) complaints.push(s.length > 140 ? s.slice(0, 140) + '…' : s);
    } else if (PRAISE_WORDS.some((w) => low.includes(w))) {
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
  if (complaints.length > 0) improvements.push(`Top complaint theme ko fix karein first — most repeated issue: "${complaints[0].slice(0, 80)}".`);
  if (topWords.length > 0) improvements.push(`Buyers repeat these words: ${topWords.join(', ')} — inhein title + first image text mein use karein.`);
  improvements.push('Unboxing photo + size-chart image add karein — "different than expected" reviews kam hote hain.');
  if (praise.length > 0) improvements.push(`Strong point ("${praise[0].slice(0, 70)}") ko description ki pehli 2 lines mein quote karein.`);
  return {
    summary: `${sentences.length} review lines scanned (offline analysis): ${praise.length} praise signals, ${complaints.length} complaint signals.`,
    praise: praise.slice(0, 6),
    complaints: complaints.slice(0, 5),
    improvements: improvements.slice(0, 4),
    source: 'heuristic',
  };
}

export function ReviewInsightsPanel(props: { aiProvider: AiProvider }) {
  const [reviewsText, setReviewsText] = useState('');
  const [contextName, setContextName] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ReviewInsights | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [savedTick, setSavedTick] = useState(false);

  const analyze = async () => {
    if (reviewsText.trim().length < 20) {
      setNote('Pehle reviews paste karein (kam az kam 2–3 reviews).');
      return;
    }
    setLoading(true);
    setNote(null);
    try {
      const resp = await fetch('/api/research/review-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviews: reviewsText.slice(0, 12000), context: contextName.trim(), provider: props.aiProvider }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Review analysis failed.');
      setResult({
        summary: String(data.summary || ''),
        praise: Array.isArray(data.praise) ? data.praise.map(String) : [],
        complaints: Array.isArray(data.complaints) ? data.complaints.map(String) : [],
        improvements: Array.isArray(data.improvements) ? data.improvements.map(String) : [],
        source: data.source === 'ai' ? 'ai' : 'heuristic',
      });
      if (data.source !== 'ai') setNote(data.note || 'AI unavailable — offline keyword analysis shown.');
    } catch {
      setResult(computeReviewHeuristic(reviewsText));
      setNote('Server unreachable — offline keyword analysis shown (paste reviews still works 100%).');
    } finally {
      setLoading(false);
    }
  };

  const exportCsv = () => {
    if (!result) return;
    downloadPhase1Csv(
      `review-insights-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Section', 'Point'],
      [
        ['Summary', result.summary],
        ...result.praise.map((p): string[] => ['Praise', p]),
        ...result.complaints.map((p): string[] => ['Complaint', p]),
        ...result.improvements.map((p): string[] => ['Improvement', p]),
      ]
    );
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <SectionHead title="AI Review Insights" hint="Competitor ya apni reviews paste karein — praise, complaints aur improvement points alag-alag. Bina Etsy API ke bhi kaam karta hai." />
        <label className="block">
          <span className="text-xs font-semibold text-slate-600">Shop / product name (optional)</span>
          <input value={contextName} onChange={(e) => setContextName(e.target.value)} placeholder="e.g. CaitlynMinimalist — gold necklace" className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-slate-600">Paste Reviews (one per line ya paragraphs)</span>
          <textarea value={reviewsText} onChange={(e) => setReviewsText(e.target.value)} rows={6} placeholder={'Love it! Fast shipping and perfect quality...\nArrived late and smaller than expected...\nBeautiful packaging, my daughter wears it daily...'} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={analyze} disabled={loading} className="px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60 whitespace-nowrap">
            {loading ? 'Analyzing...' : 'Analyze Reviews'}
          </button>
          {result && (
            <>
              <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap">
                <Download className="w-3.5 h-3.5" /><span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const ok = saveLibraryItem('report', `Review insights — ${(contextName.trim() || 'pasted reviews').slice(0, 60)}`, { kind2: 'reviews', summary: result.summary, praise: result.praise, complaints: result.complaints, improvements: result.improvements });
                  if (ok) { setSavedTick(true); setTimeout(() => setSavedTick(false), 1500); }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" /><span>{savedTick ? 'Saved!' : 'Save to Library'}</span>
              </button>
            </>
          )}
        </div>
        {note && <div className="rounded-lg border border-cyan-300 bg-cyan-50 px-4 py-2 text-xs text-cyan-900">{note}</div>}
      </div>

      {result && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="text-sm text-slate-700">{result.summary} <span className="text-[11px] text-slate-500">({result.source === 'ai' ? 'AI analysis' : 'offline analysis'})</span></div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="border border-emerald-200 bg-emerald-50/60 rounded-xl p-4">
              <div className="text-xs font-bold text-emerald-800">COMMON PRAISE ({result.praise.length})</div>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                {result.praise.length ? result.praise.map((p, i) => <li key={i}>{p}</li>) : <li>No clear praise found.</li>}
              </ul>
            </div>
            <div className="border border-red-200 bg-red-50/60 rounded-xl p-4">
              <div className="text-xs font-bold text-red-800">COMPLAINTS ({result.complaints.length})</div>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                {result.complaints.length ? result.complaints.map((p, i) => <li key={i}>{p}</li>) : <li>No complaints detected — great sign.</li>}
              </ul>
            </div>
            <div className="border border-cyan-200 bg-cyan-50/60 rounded-xl p-4">
              <div className="text-xs font-bold text-cyan-800">IMPROVEMENT POINTS ({result.improvements.length})</div>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                {result.improvements.map((p, i) => <li key={i}>{p}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// Product Seeker & Top Etsy Listings
// ----------------------------------------------------------------------------

export function ProductSeekerPanel(props: {
  aiProvider: AiProvider;
  mode: 'auto' | 'etsy_api' | 'web_grounding';
  onSendToListing: (payload: { keyword: string; seedTags: string[]; avgPrice?: number }) => void;
}) {
  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState<'any' | 'digital' | 'physical'>('any');
  const [maxPrice, setMaxPrice] = useState('');
  const [sortBy, setSortBy] = useState<'favorites' | 'sales' | 'priceAsc' | 'priceDesc'>('favorites');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NicheResearchResult | null>(null);
  const [savedTick, setSavedTick] = useState(false);

  const find = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!keyword.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/research/niche', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: keyword.trim(), mode: props.mode, limit: 20, provider: props.aiProvider }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Seeker request failed.');
      setResult(data as NicheResearchResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Seeker request failed.');
    } finally {
      setLoading(false);
    }
  };

  const filtered = useMemo(() => {
    if (!result) return [];
    const cap = maxPrice.trim() === '' ? null : Number(maxPrice);
    let rows = result.listings.filter((l) => {
      if (category === 'digital' && l.isDigital === false) return false;
      if (category === 'physical' && l.isDigital === true) return false;
      if (cap !== null && Number.isFinite(cap) && l.price > 0 && l.price > cap) return false;
      return true;
    });
    const by: Record<string, (a: EtsyMarketListing, b: EtsyMarketListing) => number> = {
      favorites: (a, b) => b.favorites - a.favorites,
      sales: (a, b) => (b.estSales || 0) - (a.estSales || 0),
      priceAsc: (a, b) => (a.price || 9999) - (b.price || 9999),
      priceDesc: (a, b) => (b.price || 0) - (a.price || 0),
    };
    return [...rows].sort(by[sortBy]).slice(0, 10);
  }, [result, category, maxPrice, sortBy]);

  const ideas = useMemo(() => {
    if (!result) return [];
    const tags = (result.topTags || []).slice(0, 5).map((t) => t.tag);
    const out: string[] = [];
    if (tags.length >= 2) out.push(`Bundle idea: "${tags[0]} + ${tags[1]}" combo listing — bundles lift order value over single listings.`);
    if (result.avgPrice > 0) out.push(`Price gap: market avg $${result.avgPrice.toFixed(2)} — test $${(result.avgPrice * 0.9).toFixed(2)} entry + $${(result.avgPrice * 1.4).toFixed(2)} premium bundle.`);
    if (tags.length >= 1) out.push(`Personalization angle: "${tags[0]} personalized" — custom variants win clicks in this niche.`);
    const weak = (result.listings || []).filter((l) => l.favorites < 20).length;
    if (weak > 0) out.push(`${weak} low-favorite listings spotted — easy-entry designs can outrank them with better photos.`);
    return out.slice(0, 4);
  }, [result]);

  const exportCsv = () => {
    if (!result) return;
    downloadPhase1Csv(
      `product-seeker-${result.keyword.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`,
      ['Title', 'Shop', 'Price (USD)', 'Favorites', 'Est. Sales (Estimated)', 'Views', 'Tags', 'URL'],
      filtered.map((l) => [l.title, l.shopName, l.price > 0 ? l.price.toFixed(2) : '', l.favorites > 0 ? l.favorites : '', l.estSales ? `~${l.estSales}` : '', l.views > 0 ? l.views : '', l.tags.join(' | '), l.url])
    );
  };

  return (
    <div className="space-y-5">
      <form onSubmit={find} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <SectionHead title="Product Seeker & Top Etsy Listings" hint="Keyword + category filter se opportunities dhoondein — top listings price, views, favorites ke saath." />
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="e.g. ceramic coffee mug" className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" />
          </div>
          <select value={category} onChange={(e) => setCategory(e.target.value as 'any' | 'digital' | 'physical')} aria-label="Category filter" className="md:col-span-2 px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-800">
            <option value="any">Any category</option>
            <option value="digital">Digital</option>
            <option value="physical">Physical</option>
          </select>
          <input value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} inputMode="decimal" placeholder="Max price $" aria-label="Max price filter" className="md:col-span-2 px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900" />
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'favorites' | 'sales' | 'priceAsc' | 'priceDesc')} aria-label="Sort top listings" className="md:col-span-3 px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-800">
            <option value="favorites">Sort: Most favorites</option>
            <option value="sales">Sort: Est. sales</option>
            <option value="priceAsc">Sort: Price low → high</option>
            <option value="priceDesc">Sort: Price high → low</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={loading} className="px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60 whitespace-nowrap">
            {loading ? 'Seeking...' : 'Find Opportunities'}
          </button>
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500"><Filter className="w-3.5 h-3.5" /> Filters apply on live results — zero extra API cost.</span>
        </div>
        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">{error}</div>}
      </form>

      {result && (
        <div className="space-y-5">
          {ideas.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
              <div className="text-xs font-bold text-slate-900">PRODUCT IDEAS — {result.keyword}</div>
              <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                {ideas.map((idea, i) => (
                  <li key={i} className="flex items-start justify-between gap-2">
                    <span>{idea}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const ok = saveLibraryItem('idea', idea.slice(0, 80), { text: idea, keyword: result.keyword });
                        if (ok) { setSavedTick(true); setTimeout(() => setSavedTick(false), 1500); }
                      }}
                      className="shrink-0 text-cyan-700 hover:underline font-semibold"
                    >
                      Save
                    </button>
                  </li>
                ))}
              </ul>
              {savedTick && <div className="text-[11px] text-emerald-700 font-semibold">Saved to Library!</div>}
            </div>
          )}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">Top Listings ({filtered.length})</h3>
                <p className="text-xs text-slate-500">Avg ${result.avgPrice.toFixed(2)} · {result.totalFound.toLocaleString()} listings · {result.source === 'etsy_api' ? 'Etsy API' : 'AI estimate'}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap">
                  <Download className="w-3.5 h-3.5" /><span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => props.onSendToListing({ keyword: result.keyword, seedTags: result.topTags.slice(0, 13).map((t) => t.tag), avgPrice: result.avgPrice })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" /><span>Build SEO</span>
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-6">Listing</th>
                    <th className="py-3 px-4 text-right">Price</th>
                    <th className="py-3 px-4 text-right">Favorites</th>
                    <th className="py-3 px-4 text-right">Est. Sales</th>
                    <th className="py-3 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-6 max-w-md">
                        <div className="font-medium text-slate-900 truncate">{l.title}</div>
                        <div className="text-xs text-slate-500 truncate">{l.shopName} · {l.tags.slice(0, 3).join(' · ')}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{l.price > 0 ? `$${l.price.toFixed(2)}` : '—'}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{l.favorites > 0 ? l.favorites.toLocaleString() : '—'}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{l.estSales ? `~${l.estSales}` : '—'}</td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <a href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700 hover:underline">
                          <span>Open</span><ArrowUpRight className="w-3.5 h-3.5" />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// Library tab (localStorage)
// ----------------------------------------------------------------------------

const KIND_LABEL: Record<LibraryKind, string> = {
  keyword: 'Keyword',
  shop: 'Shop',
  listing: 'Listing',
  research: 'Research',
  trending: 'Trending',
  idea: 'Idea',
  report: 'Report',
};

export function LibraryPanel(props: {
  onReopenKeyword: (keyword: string) => void;
  onReopenShop: (shopName: string) => void;
  onReopenListing: (url: string) => void;
  onAnalyzeTrending: (niche: string) => void;
  onSendToSeo: (keyword: string, seedTags: string[], avgPrice?: number) => void;
  currentKeywordInfo: { keyword: string; seedTags: string[]; avgPrice?: number } | null;
  currentShopName: string | null;
}) {
  const [items, setItems] = useState<LibraryItem[]>(() => loadLibrary());
  const [filter, setFilter] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    const reload = () => setItems(loadLibrary());
    window.addEventListener(LIBRARY_UPDATED_EVENT, reload);
    return () => window.removeEventListener(LIBRARY_UPDATED_EVENT, reload);
  }, []);

  const visible = useMemo(() => {
    const f = filter.trim().toLowerCase();
    if (!f) return items;
    return items.filter((i) => `${i.title} ${i.subtitle || ''}`.toLowerCase().includes(f));
  }, [items, filter]);

  const keywords = visible.filter((i) => i.kind === 'keyword' || i.kind === 'research' || i.kind === 'trending');
  const competitors = visible.filter((i) => i.kind === 'shop' || i.kind === 'listing');
  const saved = visible.filter((i) => i.kind === 'idea' || i.kind === 'report');

  const reopen = (item: LibraryItem) => {
    const p = item.payload as Record<string, string>;
    if (item.kind === 'shop') props.onReopenShop(String(p.shopName || item.title));
    else if (item.kind === 'listing') props.onReopenListing(String(p.url || ''));
    else if (item.kind === 'trending') props.onAnalyzeTrending(String(p.niche || item.title));
    else props.onReopenKeyword(String(p.keyword || item.title));
  };

  const exportLibraryCsv = () => {
    downloadPhase1Csv(
      `library-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Type', 'Title', 'Detail', 'Saved At'],
      items.map((i) => [KIND_LABEL[i.kind] || i.kind, i.title, i.subtitle || JSON.stringify(i.payload).slice(0, 200), i.createdAt])
    );
  };

  const remove = (id: string) => setItems(deleteLibraryItem(id));

  const row = (item: LibraryItem) => (
    <div key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <span className="px-1.5 py-0.5 mr-2 rounded bg-slate-100 font-bold text-[10px] uppercase text-slate-700">{KIND_LABEL[item.kind] || item.kind}</span>
        <span className="font-semibold text-slate-900 text-xs">{item.title}</span>
        {item.subtitle && <span className="ml-2 text-[11px] text-slate-500">{item.subtitle}</span>}
        {expandedId === item.id && (item.kind === 'idea' || item.kind === 'report') && (
          <div className="mt-1.5 rounded-lg bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-700 whitespace-pre-wrap max-w-2xl">
            {String((item.payload as Record<string, unknown>).text || (item.payload as Record<string, unknown>).summary || JSON.stringify(item.payload, null, 2)).slice(0, 1500)}
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {(item.kind === 'idea' || item.kind === 'report') && (
          <button type="button" onClick={() => setExpandedId((v) => (v === item.id ? null : item.id))} className="text-[11px] font-semibold text-slate-600 hover:underline">
            {expandedId === item.id ? 'Hide' : 'View'}
          </button>
        )}
        <button type="button" onClick={() => reopen(item)} className="text-[11px] font-semibold text-cyan-700 hover:underline">Re-open</button>
        <button type="button" onClick={() => remove(item.id)} className="text-slate-400 hover:text-red-600" title="Delete saved item">
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <SectionHead
          title={`Library (${items.length}/100)`}
          hint="Sab kuch is browser mein saved rehta hai (localStorage). Keywords Research/SEO mein dobara khulteen hain, competitors dobara compare hote hain."
          right={
            <>
              {props.currentKeywordInfo && (
                <button
                  type="button"
                  onClick={() => { saveLibraryItem('keyword', props.currentKeywordInfo!.keyword, { keyword: props.currentKeywordInfo!.keyword, seedTags: props.currentKeywordInfo!.seedTags, avgPrice: props.currentKeywordInfo!.avgPrice }); setItems(loadLibrary()); }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" /><span>Save current keyword</span>
                </button>
              )}
              {props.currentShopName && (
                <button
                  type="button"
                  onClick={() => { saveLibraryItem('shop', props.currentShopName!, { shopName: props.currentShopName }); setItems(loadLibrary()); }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" /><span>Save current shop</span>
                </button>
              )}
              {items.length > 0 && (
                <button type="button" onClick={exportLibraryCsv} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap">
                  <Download className="w-3.5 h-3.5" /><span>Export CSV</span>
                </button>
              )}
            </>
          }
        />
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search saved items..." className="w-full pl-10 pr-4 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" />
        </div>

        {items.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
            Library khaali hai. Research chalane ke baad <strong>Save</strong> dabayein — keywords, shops, listings, ideas aur reports yahan save honge.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <section className="border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-bold text-slate-900">KEYWORD SAVED LIST ({keywords.length})</div>
              <div className="divide-y divide-slate-100">{keywords.length ? keywords.map(row) : <div className="py-3 text-[11px] text-slate-500">No saved keywords.</div>}</div>
            </section>
            <section className="border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-bold text-slate-900">SAVED COMPETITORS ({competitors.length})</div>
              <div className="divide-y divide-slate-100">{competitors.length ? competitors.map(row) : <div className="py-3 text-[11px] text-slate-500">No saved competitors.</div>}</div>
            </section>
            <section className="border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-bold text-slate-900">SAVED IDEAS &amp; REPORTS ({saved.length})</div>
              <div className="divide-y divide-slate-100">{saved.length ? saved.map(row) : <div className="py-3 text-[11px] text-slate-500">No saved ideas/reports.</div>}</div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

