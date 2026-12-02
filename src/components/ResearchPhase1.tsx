import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Download, Search, Sparkles, TrendingUp } from 'lucide-react';
import type { AiProvider, NicheResearchResult } from '../types';

// ============================================================================
// PHASE 1 — Research upgrade: Trending Niches, Score Card, Tag Insights,
// Listing Audit, Seasonal Calendar + CSV exports.
// Frontend-only (zero new API cost except re-using the existing
// /api/research/niche endpoint via "Analyze Niche"). No existing feature touched.
// ============================================================================

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadPhase1Csv(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const lines = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ----------------------------------------------------------------------------
// 1. Trending Niches (curated zero-cost list + 1-click live Analyze)
// ----------------------------------------------------------------------------

export type TrendingCategory = 'Digital' | 'Print-on-Demand' | 'Handmade' | 'Seasonal';

export interface TrendingNicheItem {
  niche: string;
  category: TrendingCategory;
  reason: string;
  estimatedDemand: 'Very High' | 'High' | 'Medium' | 'Low';
  priceRange: string;
}

const TRENDING_CATEGORIES: TrendingCategory[] = ['Digital', 'Print-on-Demand', 'Handmade', 'Seasonal'];

export const TRENDING_NICHES: TrendingNicheItem[] = [
  // Digital
  { niche: 'printable boho wall art set', category: 'Digital', reason: 'Home-decor refresh demand stays high; low delivery cost, bundle-friendly.', estimatedDemand: 'Very High', priceRange: '$4 – $12' },
  { niche: 'digital planner goodnotes ipad', category: 'Digital', reason: 'Back-to-school + New-Year resolution buyers return every year.', estimatedDemand: 'Very High', priceRange: '$5 – $18' },
  { niche: 'wedding invitation template canva', category: 'Digital', reason: 'Wedding season peaks Mar–Sep; couples want instant editable suites.', estimatedDemand: 'High', priceRange: '$6 – $20' },
  { niche: 'baby milestone cards printable', category: 'Digital', reason: 'Gifting + new-parent niche with year-round demand.', estimatedDemand: 'High', priceRange: '$3 – $10' },
  // Print-on-Demand
  { niche: 'embroidered crewneck sweatshirt custom', category: 'Print-on-Demand', reason: 'Personalized apparel dominates fall/winter; high gift intent.', estimatedDemand: 'Very High', priceRange: '$28 – $55' },
  { niche: 'funny cat t-shirt vintage', category: 'Print-on-Demand', reason: 'Evergreen pet-humor buyers; test many design variants cheaply.', estimatedDemand: 'High', priceRange: '$16 – $28' },
  { niche: 'custom pet portrait sweatshirt', category: 'Print-on-Demand', reason: 'Pet memorial + gift buyers pay premium for likeness art.', estimatedDemand: 'High', priceRange: '$30 – $60' },
  { niche: 'retro baseball cap embroidered', category: 'Print-on-Demand', reason: 'Low-price accessory with broad age appeal.', estimatedDemand: 'Medium', priceRange: '$18 – $32' },
  // Handmade
  { niche: 'soy candle amber jar handmade', category: 'Handmade', reason: 'Cozy-season gifting; scent bundles lift average order value.', estimatedDemand: 'High', priceRange: '$12 – $28' },
  { niche: 'handmade ceramic coffee mug', category: 'Handmade', reason: 'Kitchen + gift niche; personalization wins the click.', estimatedDemand: 'High', priceRange: '$18 – $42' },
  { niche: 'macrame wall hanging boho', category: 'Handmade', reason: 'Boho decor buyers; texture photos drive favorites.', estimatedDemand: 'Medium', priceRange: '$25 – $70' },
  { niche: 'birthstone necklace handmade', category: 'Handmade', reason: 'Birthday/anniversary gifts; tiny personalization, big margin.', estimatedDemand: 'Medium', priceRange: '$20 – $55' },
  // Seasonal
  { niche: 'christmas ornament personalized', category: 'Seasonal', reason: 'Q4 gift rush; upload by early Oct to catch Etsy indexing.', estimatedDemand: 'Very High', priceRange: '$10 – $30' },
  { niche: 'halloween porch sign wooden', category: 'Seasonal', reason: 'Fall decor spike Aug–Oct; rustic porch photos convert well.', estimatedDemand: 'High', priceRange: '$22 – $48' },
  { niche: 'valentine sweatshirt embroidered', category: 'Seasonal', reason: 'Jan–Feb couples/galentine wave; pink-red palettes trend.', estimatedDemand: 'High', priceRange: '$26 – $48' },
  { niche: 'easter basket tag personalized', category: 'Seasonal', reason: 'Small-ticket spring add-on; bundles with nursery decor.', estimatedDemand: 'Medium', priceRange: '$4 – $12' },
];

export interface LiveTrendingNiche {
  niche: string;
  reason: string;
  estimatedDemand: string;
  priceRange: string;
}

export function TrendingNichesPanel(props: {
  onAnalyze: (niche: string) => void;
  analyzingNiche: string | null;
  onSendToSeo: (niche: string) => void;
  aiProvider: AiProvider;
}) {
  const [manual, setManual] = useState('');
  const [niches, setNiches] = useState<LiveTrendingNiche[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState('');

  const loadTrending = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const resp = await fetch('/api/research/trending', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: props.aiProvider }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || 'Trending list nahi mil saki.');
      setNiches(Array.isArray(data.niches) ? data.niches : []);
      setSourceLabel(typeof data.sourceLabel === 'string' ? data.sourceLabel : '');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Trending list nahi mil saki.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTrending();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exportTrendingCsv = () => {
    downloadPhase1Csv(
      'trending-niches-live.csv',
      ['Niche', 'Trend Reason', 'Estimated Demand', 'Price Range (USD)'],
      niches.map((i) => [i.niche, i.reason, i.estimatedDemand, i.priceRange])
    );
  };

  const submitManual = (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = manual.trim();
    if (clean) props.onAnalyze(clean);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-1.5">
          <Search className="w-4 h-4 text-orange-700" />
          <span>Niche Research (Manual)</span>
        </h3>
        <p className="text-xs text-slate-500">
          Apna lafz likhein aur <strong>Analyze Niche</strong> dabayein — live research chalegi (Etsy API connected ho to asal data, warna Live Web Search / AI estimate).
        </p>
        <form onSubmit={submitManual} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="e.g. morocco art"
            className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600"
          />
          <button
            type="submit"
            disabled={!manual.trim() || props.analyzingNiche !== null}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-orange-700 text-white text-sm font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60 whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>{props.analyzingNiche ? 'Analyzing...' : 'Analyze Niche'}</span>
          </button>
        </form>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-cyan-600" />
              <span>Live Top-10 Trending Niches</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {sourceLabel ? <strong>{sourceLabel}</strong> : 'Live generate hoti hai — koi purani list nahi.'} Kisi bhi niche par <strong>Analyze Niche</strong> dabayein.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={loadTrending}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <span>{loading ? 'Loading...' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              onClick={exportTrendingCsv}
              disabled={!niches.length}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {loadError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {loadError} <button type="button" onClick={loadTrending} className="font-bold underline">Dobara try karein</button>
          </div>
        )}

        {!loading && !loadError && niches.length === 0 && (
          <p className="text-xs text-slate-500">Koi niche nahi mili. Refresh dabayein ya uper manual analyzer use karein.</p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {niches.map((item) => {
            const busy = props.analyzingNiche !== null;
            const active = props.analyzingNiche === item.niche;
            return (
              <div key={item.niche} className="border border-slate-200 rounded-lg p-4 space-y-2 bg-slate-50/50">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">{item.niche}</span>
                  <span className="text-[11px] font-semibold text-cyan-700 bg-cyan-50 border border-cyan-200 rounded px-1.5 py-0.5 whitespace-nowrap">{item.estimatedDemand}</span>
                </div>
                <p className="text-xs text-slate-600">{item.reason}</p>
                <p className="text-[11px] text-slate-500">Price: {item.priceRange || '—'}</p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => props.onAnalyze(item.niche)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    <span>{active ? 'Analyzing...' : 'Analyze Niche'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onSendToSeo(item.niche)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-300 text-xs font-semibold text-slate-800 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Send to SEO</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function buildPhase1ScoreCard(result: NicheResearchResult): Phase1ScoreCard {
  const total = Number(result.totalFound || 0);
  const demandLabel =
    total <= 0 ? 'Data unavailable' : total >= 40000 ? 'Very High (Estimated)' : total >= 10000 ? 'High (Estimated)' : total >= 2500 ? 'Medium (Estimated)' : 'Low (Estimated)';
  const competitionLabel =
    total <= 0 ? 'Data unavailable' : total >= 40000 ? 'High' : total >= 8000 ? 'Moderate' : 'Low';

  let difficultyScore: number | null = null;
  if (total > 0) {
    const raw = 18 + Math.log10(total + 1) * 14 - ((result.avgFavorites || 0) > 200 ? 8 : 0);
    difficultyScore = Math.max(5, Math.min(97, Math.round(raw)));
  }
  const difficultyLabel =
    difficultyScore === null
      ? 'Data unavailable'
      : `${difficultyScore >= 70 ? 'High' : difficultyScore >= 40 ? 'Medium' : 'Low'} (${difficultyScore}/100, Estimated)`;

  let opportunityScore: number | null = null;
  if (total > 0) {
    const raw = 88 - Math.log10(total + 1) * 11 + ((result.avgFavorites || 0) > 150 ? 8 : 0) + (result.priceSweetSpot ? 5 : 0);
    opportunityScore = Math.max(5, Math.min(97, Math.round(raw)));
  }
  const opportunityLabel =
    opportunityScore === null
      ? 'Data unavailable'
      : `${opportunityScore >= 70 ? 'High' : opportunityScore >= 45 ? 'Medium' : 'Low'} (${opportunityScore}/100, Estimated)`;

  const views = (result.listings || []).map((l) => Number(l.views || 0)).filter((v) => v > 0);
  const avgViewsLabel = views.length
    ? `~${Math.round(views.reduce((a, b) => a + b, 0) / views.length).toLocaleString()}`
    : 'Data unavailable';

  const favs = (result.listings || []).map((l) => Number(l.favorites || 0)).filter((v) => v > 0);
  const avgFavoritesLabel = favs.length
    ? `~${Math.round(favs.reduce((a, b) => a + b, 0) / (result.listings.length || 1)).toLocaleString()}`
    : result.avgFavorites > 0
      ? `~${Number(result.avgFavorites).toLocaleString()}`
      : 'Data unavailable';

  const ageSecs = (result.listings || [])
    .map((l) => (typeof l.createdAtSec === 'number' && l.createdAtSec > 0 ? l.createdAtSec : null))
    .filter((v): v is number => v !== null);
  const avgAgeLabel = ageSecs.length
    ? `~${Math.round(ageSecs.reduce((a, sec) => a + (Date.now() / 1000 - sec) / 86400, 0) / ageSecs.length).toLocaleString()} days`
    : 'Data unavailable';

  const known = (result.listings || []).filter((l) => l.source === 'etsy_api' && typeof l.isDigital === 'boolean');
  let categoryMixLabel = 'Data unavailable';
  if (known.length > 0) {
    const d = known.filter((l) => l.isDigital === true).length;
    const pct = Math.round((d / known.length) * 100);
    categoryMixLabel = `Digital ~${pct}% · Physical ~${100 - pct}% (sample of ${known.length})`;
  }

  return {
    demandLabel,
    competitionLabel,
    difficultyLabel,
    difficultyScore,
    opportunityLabel,
    opportunityScore,
    avgPrice: Number(result.avgPrice || 0),
    priceRangeLabel: `$${Number(result.minPrice || 0).toFixed(2)} – $${Number(result.maxPrice || 0).toFixed(2)}`,
    avgViewsLabel,
    avgFavoritesLabel,
    avgAgeLabel,
    categoryMixLabel,
    relatedKeywords: (result.topTags || []).slice(0, 10).map((t) => t.tag),
  };
}

export function ScoreCardPanel(props: {
  nicheResult: NicheResearchResult | null;
  onGoNiche: () => void;
  onBuildSeo: () => void;
}) {
  const card = useMemo(() => (props.nicheResult ? buildPhase1ScoreCard(props.nicheResult) : null), [props.nicheResult]);

  if (!props.nicheResult || !card) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
        <h3 className="font-display text-base font-semibold text-slate-900">No Score Card yet</h3>
        <p className="text-sm text-slate-500 max-w-lg mx-auto">
          Pehle <strong>Niche &amp; Tag Research</strong> mein koi keyword run karein — phir Score Card yahan automatically ban jayega.
        </p>
        <button
          type="button"
          onClick={props.onGoNiche}
          className="px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 whitespace-nowrap"
        >
          Go to Niche Research
        </button>
      </div>
    );
  }

  const rows: Array<[string, string]> = [
    ['Demand (Estimated)', card.demandLabel],
    ['Competition', card.competitionLabel],
    ['Difficulty (Estimated)', card.difficultyLabel],
    ['Opportunity (Estimated)', card.opportunityLabel],
    ['Average Price', card.avgPrice > 0 ? `$${card.avgPrice.toFixed(2)} (${card.priceRangeLabel})` : 'Data unavailable'],
    ['Average Views', card.avgViewsLabel],
    ['Average Favorites', card.avgFavoritesLabel],
    ['Average Listing Age', card.avgAgeLabel],
    ['Top Categories', card.categoryMixLabel],
    ['Related Keywords', card.relatedKeywords.length ? card.relatedKeywords.join(', ') : 'Data unavailable'],
  ];

  const exportScoreCsv = () => {
    downloadPhase1Csv(
      `score-card-${props.nicheResult!.keyword.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`,
      ['Metric', 'Value'],
      [
        ['Keyword', props.nicheResult!.keyword],
        ['Data Source', props.nicheResult!.source === 'etsy_api' ? 'Etsy API (live)' : 'AI estimate (no exact search volume)'],
        ...rows,
      ]
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900">Keyword Score Card — {props.nicheResult.keyword}</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Demand, Difficulty &amp; Opportunity are <strong>estimates only</strong> — never exact search volume.
            Source: {props.nicheResult.source === 'etsy_api' ? 'Live Etsy API' : 'AI Web estimate'}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportScoreCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={props.onBuildSeo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Build SEO</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'Demand (Estimated)', value: card.demandLabel },
          { label: 'Competition', value: card.competitionLabel },
          { label: 'Difficulty (Estimated)', value: card.difficultyLabel },
          { label: 'Opportunity (Estimated)', value: card.opportunityLabel },
          { label: 'Average Price', value: card.avgPrice > 0 ? `$${card.avgPrice.toFixed(2)}` : 'Data unavailable' },
          { label: 'Average Views', value: card.avgViewsLabel },
          { label: 'Average Favorites', value: card.avgFavoritesLabel },
          { label: 'Average Listing Age', value: card.avgAgeLabel },
          { label: 'Top Categories', value: card.categoryMixLabel },
          { label: 'Related Keywords', value: card.relatedKeywords.slice(0, 5).join(', ') || 'Data unavailable' },
        ].map((m) => (
          <div key={m.label} className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60">
            <div className="text-[11px] font-semibold text-slate-500">{m.label}</div>
            <div className="mt-1 text-sm font-semibold text-slate-900 break-words">{m.value}</div>
          </div>
        ))}
      </div>

      {card.relatedKeywords.length > 5 && (
        <div className="text-xs text-slate-600">
          <span className="font-semibold text-slate-900">More related: </span>
          {card.relatedKeywords.slice(5).join(', ')}
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// 3. Tag Insights
// ----------------------------------------------------------------------------

export interface Phase1TagInsight {
  tag: string;
  count: number;
  listingsWithTag: number;
  avgPrice: string;
  totalFavorites: number;
  avgViews: string;
  related: string[];
}

export function computePhase1TagInsights(result: NicheResearchResult): Phase1TagInsight[] {
  const listings = result.listings || [];
  return (result.topTags || []).slice(0, 20).map((t) => {
    const needle = t.tag.toLowerCase();
    const withTag = listings.filter((l) => (l.tags || []).some((x) => x.toLowerCase() === needle));
    const prices = withTag.map((l) => Number(l.price || 0)).filter((p) => p > 0);
    const views = withTag.map((l) => Number(l.views || 0)).filter((v) => v > 0);
    const co = new Map<string, number>();
    for (const l of withTag) {
      for (const x of l.tags || []) {
        if (x.toLowerCase() === needle) continue;
        co.set(x, (co.get(x) || 0) + 1);
      }
    }
    const related = Array.from(co.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([tag]) => tag);
    return {
      tag: t.tag,
      count: t.count,
      listingsWithTag: withTag.length,
      avgPrice: prices.length ? `$${(prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2)}` : 'Data unavailable',
      totalFavorites: withTag.reduce((a, l) => a + Number(l.favorites || 0), 0),
      avgViews: views.length ? `~${Math.round(views.reduce((a, b) => a + b, 0) / views.length).toLocaleString()}` : 'Data unavailable',
      related,
    };
  });
}

export function TagInsightsPanel(props: { nicheResult: NicheResearchResult | null; onGoNiche: () => void }) {
  const rows = useMemo(() => (props.nicheResult ? computePhase1TagInsights(props.nicheResult) : []), [props.nicheResult]);

  if (!props.nicheResult) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
        <h3 className="font-display text-base font-semibold text-slate-900">No Tag Insights yet</h3>
        <p className="text-sm text-slate-500 max-w-lg mx-auto">Pehle Niche Research run karein — tag competition aur related tags yahan show honge.</p>
        <button
          type="button"
          onClick={props.onGoNiche}
          className="px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 whitespace-nowrap"
        >
          Go to Niche Research
        </button>
      </div>
    );
  }

  const exportTagsCsv = () => {
    downloadPhase1Csv(
      `tag-insights-${props.nicheResult!.keyword.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`,
      ['Tag', 'Tag Competition (count)', 'Listings With Tag', 'Avg Price (USD)', 'Total Favorites', 'Avg Views', 'Related Tags'],
      rows.map((r) => [r.tag, r.count, r.listingsWithTag, r.avgPrice, r.totalFavorites, r.avgViews, r.related.join(' | ')]),
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900">Tag Insights — {props.nicheResult.keyword}</h3>
          <p className="text-xs text-slate-500">Competition = kitni listings mein tag repeat hua · Estimates where marked.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(rows.slice(0, 13).map((r) => r.tag).join(', '))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy Top 13</span>
          </button>
          <button
            type="button"
            onClick={exportTagsCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-3 px-6">Tag</th>
              <th className="py-3 px-4 text-right">Competition</th>
              <th className="py-3 px-4 text-right">Avg Price</th>
              <th className="py-3 px-4 text-right">Views / Favorites</th>
              <th className="py-3 px-6">Related Tags</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {rows.map((r) => (
              <tr key={r.tag} className="hover:bg-slate-50/70">
                <td className="py-2.5 px-6 font-mono text-slate-900">{r.tag}</td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.count}x ({r.listingsWithTag} listings)</td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.avgPrice}</td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                  {r.avgViews} · {r.totalFavorites.toLocaleString()} fav
                </td>
                <td className="py-2.5 px-6 text-xs text-slate-600">{r.related.join(' · ') || 'Data unavailable'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// 4. Listing Audit (A–F grade + actionable fixes)
// ----------------------------------------------------------------------------

export interface Phase1AuditCheck {
  label: string;
  pass: boolean;
  detail: string;
  fix: string;
}

export interface Phase1AuditResult {
  grade: string;
  score: number;
  passed: number;
  total: number;
  checks: Phase1AuditCheck[];
}

export function runPhase1Audit(input: {
  title: string;
  tags: string[];
  description: string;
  price: number | null;
  mainKeyword: string;
  imageCount: number | null;
  refAvgPrice: number | null;
}): Phase1AuditResult {
  const checks: Phase1AuditCheck[] = [];
  const title = (input.title || '').trim();
  const mainKw = (input.mainKeyword || '').trim().toLowerCase();

  checks.push({
    label: 'Title length (max 140 chars)',
    pass: title.length > 0 && title.length <= 140,
    detail: title.length === 0 ? 'Data unavailable — title empty' : `${title.length}/140 chars`,
    fix: title.length > 140 ? `Shorten title by ${title.length - 140} chars; keep main keyword at front.` : title.length === 0 ? 'Add a keyword-rich title (under 140 chars).' : 'OK — title length is within limit.',
  });

  const tags = (input.tags || []).map((t) => t.trim()).filter(Boolean);
  checks.push({
    label: '13 tags used',
    pass: tags.length === 13,
    detail: `${tags.length}/13 tags`,
    fix: tags.length === 13 ? 'OK — all 13 tag slots filled.' : tags.length < 13 ? `Add ${13 - tags.length} more tags (Etsy allows 13).` : `Remove ${tags.length - 13} tags; keep the 13 strongest.`,
  });

  const tooLong = tags.filter((t) => t.length > 20);
  checks.push({
    label: 'Each tag ≤ 20 chars',
    pass: tags.length > 0 && tooLong.length === 0,
    detail: tags.length === 0 ? 'Data unavailable — no tags entered' : tooLong.length === 0 ? 'All tags within 20 chars' : `${tooLong.length} tag(s) too long: ${tooLong.slice(0, 3).join(' | ')}`,
    fix: tooLong.length === 0 ? (tags.length === 0 ? 'Add tags (each max 20 characters).' : 'OK — tag lengths are valid.') : 'Shorten or split long tags so each is ≤ 20 characters.',
  });

  const startsWithKw = mainKw.length > 0 && title.toLowerCase().startsWith(mainKw);
  checks.push({
    label: 'Main keyword at start of title',
    pass: startsWithKw,
    detail: !mainKw ? 'Data unavailable — main keyword empty' : startsWithKw ? `Title starts with "${input.mainKeyword.trim()}"` : 'Main keyword is not at the start of the title',
    fix: !mainKw ? 'Enter your main keyword first.' : startsWithKw ? 'OK — front-loaded keyword helps click-through.' : 'Move the main keyword to the very start of the title.',
  });

  if (input.price !== null && input.refAvgPrice !== null && input.refAvgPrice > 0) {
    const ratio = input.price / input.refAvgPrice;
    const pass = ratio >= 0.5 && ratio <= 1.8;
    checks.push({
      label: 'Price vs market average',
      pass,
      detail: `$${input.price.toFixed(2)} vs market ~$${input.refAvgPrice.toFixed(2)} (${Math.round(ratio * 100)}%)`,
      fix: pass ? 'OK — price sits in a healthy band.' : ratio < 0.5 ? 'Price looks very low — check margins before raising volume.' : 'Price is far above market — justify with premium photos/bundles or test closer to average.',
    });
  } else {
    checks.push({
      label: 'Price vs market average',
      pass: false,
      detail: 'Data unavailable — enter your price and market average',
      fix: 'Enter listing price + market average (Score Card avg price) to compare.',
    });
  }

  const desc = (input.description || '').trim();
  const descHasKw = mainKw.length > 0 && desc.toLowerCase().includes(mainKw);
  const descPass = desc.length >= 120 && (mainKw.length === 0 || descHasKw);
  checks.push({
    label: 'Description keywords',
    pass: descPass,
    detail: desc.length === 0 ? 'Data unavailable — description empty' : `${desc.length} chars${mainKw ? (descHasKw ? ' · contains main keyword' : ' · missing main keyword') : ''}`,
    fix: desc.length === 0 ? 'Write at least 120 chars description with the main keyword in first 2 lines.' : !descHasKw && mainKw ? 'Add the main keyword naturally in the first 2 lines.' : desc.length < 120 ? 'Expand description to 120+ chars (materials, size, personalization, gifting).' : 'OK — description covers the keyword.',
  });

  const img = input.imageCount;
  checks.push({
    label: 'Image count (aim 7–10)',
    pass: img !== null && img >= 7 && img <= 10,
    detail: img === null ? 'Data unavailable — image count empty' : `${img}/10 images`,
    fix: img === null ? 'Enter how many listing images you have (Etsy allows 10).' : img >= 7 ? 'OK — strong visual coverage.' : `Add ${7 - img} more images (lifestyle, scale, packaging, personalization).`,
  });

  const passed = checks.filter((c) => c.pass).length;
  const score = Math.round((passed / checks.length) * 100);
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';
  return { grade, score, passed, total: checks.length, checks };
}

export function ListingAuditPanel(props: { defaultRefPrice: number | null }) {
  const [title, setTitle] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [mainKeyword, setMainKeyword] = useState('');
  const [imageCount, setImageCount] = useState('7');
  const [refAvg, setRefAvg] = useState(props.defaultRefPrice && props.defaultRefPrice > 0 ? String(props.defaultRefPrice.toFixed(2)) : '');
  const [result, setResult] = useState<Phase1AuditResult | null>(null);

  const runAudit = () => {
    const tags = tagsRaw.split(/[\n,]+/).map((t) => t.trim()).filter(Boolean);
    const parsedPrice = price.trim() === '' ? null : Number(price);
    const parsedImg = imageCount.trim() === '' ? null : Number(imageCount);
    const parsedRef = refAvg.trim() === '' ? null : Number(refAvg);
    setResult(
      runPhase1Audit({
        title,
        tags,
        description,
        price: Number.isFinite(parsedPrice as number) ? (parsedPrice as number) : null,
        mainKeyword,
        imageCount: Number.isFinite(parsedImg as number) ? (parsedImg as number) : null,
        refAvgPrice: Number.isFinite(parsedRef as number) ? (parsedRef as number) : null,
      })
    );
  };

  const exportAuditCsv = () => {
    if (!result) return;
    downloadPhase1Csv(
      `listing-audit-grade-${result.grade}-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Check', 'Status', 'Detail', 'Fix'],
      [
        ['Overall Grade', result.grade, `${result.score}/100 (${result.passed}/${result.total} passed)`, ''],
        ...result.checks.map((c): string[] => [c.label, c.pass ? 'PASS' : 'FIX', c.detail, c.fix]),
      ]
    );
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900">Listing Audit — A–F Grade</h3>
          <p className="text-xs text-slate-500 mt-0.5">Paste any listing (yours or competitor) — checks title, tags, keyword placement, price, description &amp; images.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Listing title</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Personalized Ceramic Coffee Mug ..." className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Main keyword</span>
            <input value={mainKeyword} onChange={(e) => setMainKeyword(e.target.value)} placeholder="e.g. ceramic coffee mug" className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" />
          </label>
          <label className="block md:col-span-2">
            <span className="text-xs font-semibold text-slate-600">Tags (comma or line separated — 13 needed)</span>
            <textarea value={tagsRaw} onChange={(e) => setTagsRaw(e.target.value)} rows={3} placeholder="tag one, tag two, ..." className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900" />
          </label>
          <label className="block md:col-span-2">
            <span className="text-xs font-semibold text-slate-600">Description</span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Paste listing description..." className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Your price (USD)</span>
            <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="24.99" className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Market avg price (USD)</span>
            <input value={refAvg} onChange={(e) => setRefAvg(e.target.value)} inputMode="decimal" placeholder="e.g. 22.50" className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Image count (0–10)</span>
            <input value={imageCount} onChange={(e) => setImageCount(e.target.value)} inputMode="numeric" placeholder="7" className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900" />
          </label>
          <div className="flex items-end">
            <button type="button" onClick={runAudit} className="w-full px-4 py-2 bg-orange-700 text-white text-sm font-semibold rounded-lg hover:bg-orange-800 whitespace-nowrap">
              Run Audit
            </button>
          </div>
        </div>
      </div>

      {result && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className={`w-14 h-14 rounded-xl flex items-center justify-center font-display text-2xl font-bold ${result.grade === 'A' ? 'bg-emerald-100 text-emerald-700' : result.grade === 'B' ? 'bg-cyan-100 text-cyan-700' : result.grade === 'C' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                {result.grade}
              </div>
              <div>
                <div className="font-semibold text-slate-900 text-sm">Score {result.score}/100 · {result.passed}/{result.total} checks passed</div>
                <div className="text-xs text-slate-500">Fix the red rows below to lift the grade.</div>
              </div>
            </div>
            <button type="button" onClick={exportAuditCsv} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap">
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {result.checks.map((c) => (
              <div key={c.label} className="py-3 flex items-start gap-3">
                <span className={`mt-0.5 shrink-0 px-2 py-0.5 rounded text-[10px] font-bold ${c.pass ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                  {c.pass ? 'PASS' : 'FIX'}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900">{c.label}</div>
                  <div className="text-xs text-slate-600">{c.detail}</div>
                  {!c.pass && <div className="text-xs text-slate-700 mt-0.5">→ {c.fix}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// 5. Seasonal Calendar (static, zero API cost)
// ----------------------------------------------------------------------------

export interface SeasonalMonthRow {
  month: string;
  peakDates: string;
  uploadBy: string;
  ideas: string[];
}

export const SEASONAL_CALENDAR: SeasonalMonthRow[] = [
  { month: 'January', peakDates: 'Jan 1 (New Year) · mid-Jan winter sales', uploadBy: 'Upload by Nov 20', ideas: ['new year goal planner', 'winter candle gift set', 'valentine sweatshirt early'] },
  { month: 'February', peakDates: 'Feb 14 (Valentine’s Day)', uploadBy: 'Upload by Dec 28', ideas: ['valentine sweatshirt', 'couples mug personalized', 'galentine printable card'] },
  { month: 'March', peakDates: 'Spring refresh · St. Patrick’s (Mar 17)', uploadBy: 'Upload by Jan 20', ideas: ['easter basket tag', 'spring floral wall art', 'garden mug'] },
  { month: 'April', peakDates: 'Easter (movable) · wedding bookings open', uploadBy: 'Upload by Feb 15', ideas: ['wedding invitation suite', 'bridesmaid proposal box', 'nursery milestone cards'] },
  { month: 'May', peakDates: 'Mother’s Day (2nd Sun May)', uploadBy: 'Upload by Mar 25', ideas: ['birth flower necklace', 'mom mug personalized', 'family portrait printable'] },
  { month: 'June', peakDates: 'Father’s Day (3rd Sun Jun) · weddings peak', uploadBy: 'Upload by Apr 25', ideas: ['dad baseball cap', 'groomsmen gift tumbler', 'beach tote bag'] },
  { month: 'July', peakDates: 'Summer weddings · 4th of July (US)', uploadBy: 'Upload by May 25', ideas: ['pool party invitation', 'summer t-shirt retro', 'holiday countdown printable'] },
  { month: 'August', peakDates: 'Back-to-School', uploadBy: 'Upload by Jun 20', ideas: ['teacher appreciation mug', 'school planner printable', 'halloween decor early'] },
  { month: 'September', peakDates: 'Fall decor wave · Halloween prep', uploadBy: 'Upload by Jul 25', ideas: ['halloween porch sign', 'fall candle set', 'thanksgiving table card'] },
  { month: 'October', peakDates: 'Halloween (Oct 31) · Christmas early birds', uploadBy: 'Upload by Aug 25', ideas: ['christmas ornament personalized', 'holiday wall art bundle', 'stocking tag'] },
  { month: 'November', peakDates: 'Thanksgiving (4th Thu Nov) · Black Friday', uploadBy: 'Upload by Sep 25', ideas: ['christmas gift mug', 'new year planner 2027', 'holiday sweatshirt'] },
  { month: 'December', peakDates: 'Christmas (Dec 25) · New Year (Jan 1)', uploadBy: 'Upload by Oct 25', ideas: ['last-minute gift card printable', 'wedding invite early', 'valentine decor early'] },
];

export function SeasonalCalendarPanel() {
  const exportSeasonalCsv = () => {
    downloadPhase1Csv(
      'etsy-seasonal-calendar.csv',
      ['Month', 'Peak Dates', 'Upload By (45-day rule)', 'Top Product Ideas'],
      SEASONAL_CALENDAR.map((m) => [m.month, m.peakDates, m.uploadBy, m.ideas.join(' | ')]),
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900">Seasonal Selling Calendar (Jan–Dec)</h3>
          <p className="text-xs text-slate-500">Static guide · zero API cost · Etsy SEO needs ~45 days to index, so upload early.</p>
        </div>
        <button type="button" onClick={exportSeasonalCsv} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap">
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-3 px-6">Month</th>
              <th className="py-3 px-4">Peak Dates</th>
              <th className="py-3 px-4">Upload By</th>
              <th className="py-3 px-6">Top Product Ideas</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {SEASONAL_CALENDAR.map((m) => (
              <tr key={m.month} className="hover:bg-slate-50/70">
                <td className="py-3 px-6 font-semibold text-slate-900 whitespace-nowrap">{m.month}</td>
                <td className="py-3 px-4 text-xs text-slate-600">{m.peakDates}</td>
                <td className="py-3 px-4 text-xs font-mono text-cyan-700 whitespace-nowrap">{m.uploadBy}</td>
                <td className="py-3 px-6 text-xs text-slate-700">{m.ideas.join(' · ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Phase1Stub() {
  return null;
}
