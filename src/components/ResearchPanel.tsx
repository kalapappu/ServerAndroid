import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookmarkPlus,
  Calendar,
  Check,
  Chrome,
  Copy,
  Download,
  ExternalLink,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  Store,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type {
  AiProvider,
  EtsyMarketListing,
  NicheResearchResult,
  ServerConfigStatus,
  ShopAnalysisResult,
  TrendingSnapshot,
  WatchlistAlert,
  WatchlistItem,
} from '../types';
import {
  ListingAuditPanel,
  ScoreCardPanel,
  SeasonalCalendarPanel,
  TagInsightsPanel,
  TrendingNichesPanel,
  buildPhase1ScoreCard,
} from './ResearchPhase1';
import {
  CompetitorListingPanel,
  LibraryPanel,
  ProductSeekerPanel,
  ReviewInsightsPanel,
  saveLibraryItem,
} from './ResearchPhase2';

interface ResearchPanelProps {
  config: ServerConfigStatus | null;
  onSendToListing: (payload: { keyword: string; seedTags: string[]; avgPrice?: number }) => void;
}

type ResearchSubTab = 'niche' | 'trending' | 'scorecard' | 'tags' | 'audit' | 'seasonal' | 'batch' | 'shop' | 'complisting' | 'reviews' | 'seeker' | 'library' | 'planner' | 'bridge';

// Last niche research result survives tab switches + page refresh (PC/mobile).
// Without this, Score Card / Tag Insights go empty the moment this panel remounts.
const LAST_NICHE_KEY = 'pappu:lastNicheResult';

function loadLastNicheResult(): NicheResearchResult | null {
  try {
    const raw = localStorage.getItem(LAST_NICHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NicheResearchResult;
    if (!parsed || typeof parsed.keyword !== 'string' || !Array.isArray(parsed.listings)) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface BatchKeywordRow {
  keyword: string;
  typeLabel: 'Digital' | 'Physical' | 'Unknown';
  totalFound: number;
  avgPrice: number;
  sweetSpot: string;
  trend: string;
  topTags: string[];
  source: string;
  // PHASE 2: sortable Score Card estimates
  demandLabel: string;
  difficultyLabel: string;
  difficultyScore: number | null;
  opportunityLabel: string;
  opportunityScore: number | null;
}

type BatchSortKey = 'keyword' | 'totalFound' | 'avgPrice' | 'difficultyScore' | 'opportunityScore';

interface TrendingWeekRow {
  keyword: string;
  runs: number;
  latestScore: number;
  avgPrice: number;
  totalFound: number;
  lastDate: string;
}

// ============================================================================
// B5: Excel-Ready UTF-8 BOM CSV Helper (proper RFC4180 quoting)
// ============================================================================
function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadExcelCsv(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM so Microsoft Excel opens Unicode cleanly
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

function getListingTypeLabel(item: EtsyMarketListing): 'Digital' | 'Physical' | 'Unknown' {
  if (item.source === 'etsy_api') {
    if (item.isDigital === true) return 'Digital';
    if (item.isDigital === false) return 'Physical';
  }
  return 'Unknown';
}

function sortDigitalFirst<T extends { typeRank: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.typeRank - b.typeRank);
}

// ============================================================================
// B4 #5: Pure Frontend Date Math Occasion Calendar (List By = -45 days)
// ============================================================================
function getNthWeekdayOfMonth(year: number, monthIndex0: number, weekday0Sun: number, nth: number): Date {
  const first = new Date(year, monthIndex0, 1);
  const offset = (weekday0Sun - first.getDay() + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  return new Date(year, monthIndex0, day);
}

interface OccasionRow {
  name: string;
  date: Date | null;
  listBy: Date | null;
  daysUntilListBy: number | null;
  isDueSoon: boolean;
  note?: string;
}

function buildOccasionCalendar(): OccasionRow[] {
  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const y = todayMid.getFullYear();

  const fixedSpecs: Array<{ name: string; buildDate: (yr: number) => Date }> = [
    { name: 'New Year', buildDate: (yr) => new Date(yr, 0, 1) },
    { name: "Valentine's Day", buildDate: (yr) => new Date(yr, 1, 14) },
    { name: "Mother's Day (2nd Sun May)", buildDate: (yr) => getNthWeekdayOfMonth(yr, 4, 0, 2) },
    { name: 'Wedding Season Peak', buildDate: (yr) => new Date(yr, 5, 1) },
    { name: "Father's Day (3rd Sun Jun)", buildDate: (yr) => getNthWeekdayOfMonth(yr, 5, 0, 3) },
    { name: 'Back-to-School', buildDate: (yr) => new Date(yr, 7, 1) },
    { name: 'Halloween', buildDate: (yr) => new Date(yr, 9, 31) },
    { name: 'US Thanksgiving (4th Thu Nov)', buildDate: (yr) => getNthWeekdayOfMonth(yr, 10, 4, 4) },
    { name: 'Christmas', buildDate: (yr) => new Date(yr, 11, 25) },
  ];

  const datedRows: OccasionRow[] = fixedSpecs.map((spec) => {
    let dt = spec.buildDate(y);
    if (dt.getTime() < todayMid.getTime()) {
      dt = spec.buildDate(y + 1);
    }
    const listBy = new Date(dt.getTime() - 45 * 24 * 60 * 60 * 1000);
    const daysUntilListBy = Math.round((listBy.getTime() - todayMid.getTime()) / (24 * 60 * 60 * 1000));
    const isDueSoon = daysUntilListBy <= 30;
    return { name: spec.name, date: dt, listBy, daysUntilListBy, isDueSoon };
  });

  datedRows.sort((a, b) => (a.date?.getTime() || 0) - (b.date?.getTime() || 0));

  // Honest Islamic calendar rows — never invent Eid dates!
  datedRows.push(
    {
      name: 'Eid al-Fitr',
      date: null,
      listBy: null,
      daysUntilListBy: null,
      isDueSoon: false,
      note: 'Check the Islamic calendar (list 45 days before Ramadan ends)',
    },
    {
      name: 'Eid al-Adha',
      date: null,
      listBy: null,
      daysUntilListBy: null,
      isDueSoon: false,
      note: 'Check the Islamic calendar (list 45 days before Dhul-Hijjah)',
    }
  );

  return datedRows;
}

export function ResearchPanel({ config, onSendToListing }: ResearchPanelProps) {
  const [subTab, setSubTab] = useState<ResearchSubTab>('niche');

  // Niche research state
  const [keyword, setKeyword] = useState(() => loadLastNicheResult()?.keyword ?? '');
  const [mode, setMode] = useState<'auto' | 'etsy_api' | 'web_grounding'>('auto');
  const [aiProvider, setAiProvider] = useState<AiProvider>('gemini');
  const [loadingNiche, setLoadingNiche] = useState(false);
  const [nicheError, setNicheError] = useState<string | null>(null);
  const [nicheResult, setNicheResult] = useState<NicheResearchResult | null>(() => loadLastNicheResult());
  const [onlyNewWinners30d, setOnlyNewWinners30d] = useState(false);

  // Persist every new result so Score Card / Tag Insights survive remount + refresh.
  useEffect(() => {
    if (!nicheResult) return;
    try {
      localStorage.setItem(LAST_NICHE_KEY, JSON.stringify(nicheResult));
    } catch {
      // Storage full/blocked — in-memory result still works for this session.
    }
  }, [nicheResult]);

  // Batch Keyword Analyzer state
  const [batchInput, setBatchInput] = useState(
    'digital daily planner ipad\nminimalist botanical tote bag\npersonalized ceramic coffee mug'
  );
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState('');
  const [batchRows, setBatchRows] = useState<BatchKeywordRow[]>([]);
  const [batchError, setBatchError] = useState<string | null>(null);
  // PHASE 2: sortable batch table + competitor-listing deep link from Library
  const [batchSortKey, setBatchSortKey] = useState<BatchSortKey>('opportunityScore');
  const [batchSortDir, setBatchSortDir] = useState<'asc' | 'desc'>('desc');
  const [listingInitialUrl, setListingInitialUrl] = useState('');

  // Shop spy state
  const [shopQuery, setShopQuery] = useState('');
  const [loadingShop, setLoadingShop] = useState(false);
  const [shopError, setShopError] = useState<string | null>(null);
  const [shopResult, setShopResult] = useState<ShopAnalysisResult | null>(null);

  // Snapshots & Watchlist state
  const [snapshots, setSnapshots] = useState<TrendingSnapshot[]>([]);
  const [trendingThisWeek, setTrendingThisWeek] = useState<TrendingWeekRow[]>([]);
  const [watchlistItems, setWatchlistItems] = useState<WatchlistItem[]>([]);
  const [watchlistAlerts, setWatchlistAlerts] = useState<WatchlistAlert[]>([]);
  const [watchInput, setWatchInput] = useState('');
  const [watchType, setWatchType] = useState<'keyword' | 'shop'>('keyword');
  const [checkingWatchId, setCheckingWatchId] = useState<string | null>(null);
  const [watchFeedback, setWatchFeedback] = useState<string | null>(null);

  // Chrome bridge state
  const [bridgeItems, setBridgeItems] = useState<EtsyMarketListing[]>([]);
  const [loadingBridge, setLoadingBridge] = useState(false);
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);

  // PHASE 1: Trending Niches 1-click analyze state (reuses existing /api/research/niche)
  const [analyzingNiche, setAnalyzingNiche] = useState<string | null>(null);

  const handleAnalyzeTrendingNiche = async (niche: string) => {
    const clean = niche.trim();
    if (!clean || analyzingNiche) return;
    setAnalyzingNiche(clean);
    setKeyword(clean);
    setOnlyNewWinners30d(false);
    setNicheError(null);
    setLoadingNiche(true);
    try {
      const resp = await fetch('/api/research/niche', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: clean, mode, limit: 20, provider: aiProvider }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Research request failed.');
      }
      setNicheResult(data as NicheResearchResult);
      setSubTab('scorecard');
      loadSnapshotsAndWatchlist();
    } catch (err) {
      setNicheError(err instanceof Error ? err.message : 'Unable to complete niche research.');
      setSubTab('niche');
    } finally {
      setLoadingNiche(false);
      setAnalyzingNiche(null);
    }
  };

  const occasionRows = useMemo(() => buildOccasionCalendar(), []);

  const loadBridgeItems = async () => {
    setLoadingBridge(true);
    try {
      const resp = await fetch('/api/bridge/items');
      const data = await resp.json();
      if (Array.isArray(data.items)) {
        setBridgeItems(data.items);
      }
    } catch {
      // Ignore transient fetch error
    } finally {
      setLoadingBridge(false);
    }
  };

  const loadSnapshotsAndWatchlist = async () => {
    try {
      const [snapResp, wlResp] = await Promise.all([
        fetch('/api/research/snapshots'),
        fetch('/api/watchlist'),
      ]);
      if (snapResp.ok) {
        const sData = await snapResp.json();
        if (Array.isArray(sData.snapshots)) setSnapshots(sData.snapshots);
        if (Array.isArray(sData.trendingThisWeek)) setTrendingThisWeek(sData.trendingThisWeek);
      }
      if (wlResp.ok) {
        const wData = await wlResp.json();
        if (Array.isArray(wData.items)) setWatchlistItems(wData.items);
        if (Array.isArray(wData.alerts)) setWatchlistAlerts(wData.alerts);
      }
    } catch {
      // Non-fatal
    }
  };

  useEffect(() => {
    loadBridgeItems();
    loadSnapshotsAndWatchlist();
  }, []);

  const handleNicheSearch = async (e?: React.FormEvent, overrideKeyword?: string) => {
    e?.preventDefault();
    const kw = (overrideKeyword ?? keyword).trim();
    if (!kw) return;
    setKeyword(kw);
    setLoadingNiche(true);
    setNicheError(null);
    setOnlyNewWinners30d(false);
    try {
      const resp = await fetch('/api/research/niche', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: kw, mode, limit: 20, provider: aiProvider }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Research request failed.');
      }
      setNicheResult(data as NicheResearchResult);
      loadSnapshotsAndWatchlist();
    } catch (err) {
      setNicheError(err instanceof Error ? err.message : 'Unable to complete niche research.');
    } finally {
      setLoadingNiche(false);
    }
  };

  const handleBatchAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    const keywords = batchInput
      .split(/[\n,]+/)
      .map((k) => k.trim())
      .filter(Boolean)
      .slice(0, 10);
    if (!keywords.length) return;
    setBatchRunning(true);
    setBatchError(null);
    setBatchRows([]);
    try {
      const out: BatchKeywordRow[] = [];
      for (let i = 0; i < keywords.length; i++) {
        const kw = keywords[i];
        setBatchProgress(`Scanning ${i + 1}/${keywords.length}: "${kw}"...`);
        try {
          const resp = await fetch('/api/research/niche', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ keyword: kw, mode, limit: 12, provider: aiProvider }),
          });
          if (!resp.ok) continue;
          const res = (await resp.json()) as NicheResearchResult;
          const digitalCount = res.listings.filter((l) => l.source === 'etsy_api' && l.isDigital === true).length;
          const physicalCount = res.listings.filter((l) => l.source === 'etsy_api' && l.isDigital === false).length;
          const typeLabel: 'Digital' | 'Physical' | 'Unknown' =
            res.source !== 'etsy_api'
              ? 'Unknown'
              : digitalCount > 0 && digitalCount >= physicalCount
                ? 'Digital'
                : physicalCount > 0
                  ? 'Physical'
                  : 'Unknown';
          out.push({
            keyword: res.keyword,
            typeLabel,
            totalFound: res.totalFound,
            avgPrice: res.avgPrice,
            sweetSpot: res.priceSweetSpot ? res.priceSweetSpot.bandLabel : '—',
            trend: res.trendDirection ? `${res.trendDirection} (AI-est)` : '—',
            topTags: res.topTags.slice(0, 5).map((t) => t.tag),
            source: res.source === 'etsy_api' ? 'Etsy API' : 'AI Web',
            ...(() => {
              const card = buildPhase1ScoreCard(res);
              return {
                demandLabel: card.demandLabel,
                difficultyLabel: card.difficultyLabel,
                difficultyScore: card.difficultyScore,
                opportunityLabel: card.opportunityLabel,
                opportunityScore: card.opportunityScore,
              };
            })(),
          });
          setBatchRows([...out]);
        } catch {
          // Continue remaining keywords
        }
      }
      loadSnapshotsAndWatchlist();
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : 'Batch analysis failed.');
    } finally {
      setBatchRunning(false);
      setBatchProgress('');
    }
  };

  const handleShopSearch = async (e?: React.FormEvent, overrideShop?: string) => {
    e?.preventDefault();
    const sq = (overrideShop ?? shopQuery).trim();
    if (!sq) return;
    setShopQuery(sq);
    setLoadingShop(true);
    setShopError(null);
    try {
      const resp = await fetch('/api/research/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopName: sq, provider: aiProvider }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Shop analysis failed.');
      }
      setShopResult(data as ShopAnalysisResult);
    } catch (err) {
      setShopError(err instanceof Error ? err.message : 'Unable to analyze Etsy shop.');
    } finally {
      setLoadingShop(false);
    }
  };

  const handleAddToWatchlist = async (type: 'keyword' | 'shop', target: string) => {
    const clean = target.trim();
    if (!clean) return;
    setWatchFeedback(null);
    try {
      const resp = await fetch('/api/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, target: clean }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setWatchFeedback(data.error || 'Could not add to watchlist.');
        return;
      }
      if (Array.isArray(data.items)) setWatchlistItems(data.items);
      setWatchInput('');
      setWatchFeedback(
        data.duplicate
          ? `"${clean}" pehle se Watchlist mein hai.`
          : `"${clean}" Watchlist mein add ho gaya! Manual "Check" button se track karein.`
      );
    } catch {
      setWatchFeedback('Watchlist request failed.');
    }
  };

  const handleRemoveWatch = async (id: string) => {
    const resp = await fetch(`/api/watchlist/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data.items)) setWatchlistItems(data.items);
    }
  };

  const handleManualCheckWatch = async (id?: string) => {
    setCheckingWatchId(id || 'all');
    setWatchFeedback(null);
    try {
      const resp = await fetch('/api/watchlist/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(id ? { id } : {}),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setWatchFeedback(data.error || 'Check failed.');
        return;
      }
      if (Array.isArray(data.items)) setWatchlistItems(data.items);
      if (Array.isArray(data.alerts)) setWatchlistAlerts(data.alerts);
      const alertCount = Array.isArray(data.newAlerts) ? data.newAlerts.length : 0;
      setWatchFeedback(
        alertCount > 0
          ? `Check complete: ${alertCount} naye alerts detect hue (Telegram/WhatsApp par bhi bhej diye gaye)!`
          : `Check complete (${data.checkedCount} item${data.checkedCount > 1 ? 's' : ''}) — koi major change nahi.`
      );
      loadSnapshotsAndWatchlist();
    } finally {
      setCheckingWatchId(null);
    }
  };

  const handleClearBridge = async () => {
    await fetch('/api/bridge/items', { method: 'DELETE' });
    setBridgeItems([]);
  };

  const handleCopyBridgeEndpoint = () => {
    const endpoint = `${(config?.appUrl || window.location.origin).replace(/\/$/, '')}/api/bridge/ingest`;
    navigator.clipboard.writeText(endpoint);
    setCopiedEndpoint(true);
    setTimeout(() => setCopiedEndpoint(false), 1500);
  };

  // B4 #3: New Winners (last 30 days) — only shown when listings have creation timestamps (Etsy API)
  const hasListingDates = Boolean(
    nicheResult?.listings.some((l) => typeof l.createdAtSec === 'number' && l.createdAtSec > 0)
  );
  const displayedNicheListings = useMemo(() => {
    if (!nicheResult) return [];
    if (!onlyNewWinners30d || !hasListingDates) return nicheResult.listings;
    const cutoffSec = Math.floor(Date.now() / 1000) - 30 * 24 * 60 * 60;
    return nicheResult.listings
      .filter((l) => typeof l.createdAtSec === 'number' && l.createdAtSec >= cutoffSec)
      .sort((a, b) => (b.favorites || 0) - (a.favorites || 0));
  }, [nicheResult, onlyNewWinners30d, hasListingDates]);

  // B5: 3 Excel-Ready CSV Exports (Type column + Digital sorted first)
  const exportNicheCsv = () => {
    if (!nicheResult) return;
    const prepared = displayedNicheListings.map((item) => {
      const typeLabel = getListingTypeLabel(item);
      const typeRank = typeLabel === 'Digital' ? 0 : typeLabel === 'Physical' ? 1 : 2;
      return { item, typeLabel, typeRank };
    });
    const sorted = sortDigitalFirst(prepared);
    downloadExcelCsv(
      `niche-${nicheResult.keyword.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`,
      ['Type', 'Title', 'Shop', 'Price', 'Currency', 'Favorites', 'Est. Sales (Estimated)', 'Tags', 'URL', 'Source'],
      sorted.map(({ item, typeLabel }) => [
        typeLabel,
        item.title,
        item.shopName,
        item.price > 0 ? item.price.toFixed(2) : '',
        item.currency,
        item.favorites > 0 ? item.favorites : '',
        item.estSales ? `~${item.estSales}` : '',
        item.tags.join(', '),
        item.url,
        item.source,
      ])
    );
  };

  // PHASE 2: CSV now includes Score Card estimate columns (sorted view)
  const exportBatchCsv = () => {
    const rows = sortedBatchRows.length ? sortedBatchRows : batchRows;
    if (!rows.length) return;
    const prepared = rows.map((row) => ({
      row,
      typeRank: row.typeLabel === 'Digital' ? 0 : row.typeLabel === 'Physical' ? 1 : 2,
    }));
    const sorted = sortDigitalFirst(prepared);
    downloadExcelCsv(
      `batch-keywords-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Type', 'Keyword', 'Listings Found', 'Avg Price (USD)', 'Price Sweet Spot', 'Demand (Estimated)', 'Difficulty (Estimated)', 'Opportunity (Estimated)', 'Demand Trend', 'Top Tags', 'Source'],
      sorted.map(({ row }) => [
        row.typeLabel,
        row.keyword,
        row.totalFound,
        row.avgPrice.toFixed(2),
        row.sweetSpot,
        row.demandLabel,
        row.difficultyLabel,
        row.opportunityLabel,
        row.trend,
        row.topTags.join(', '),
        row.source,
      ])
    );
  };

  // PHASE 2: sortable batch view (click a column header to sort)
  const sortedBatchRows = useMemo(() => {
    const dir = batchSortDir === 'asc' ? 1 : -1;
    const val = (r: BatchKeywordRow): number | string => {
      switch (batchSortKey) {
        case 'keyword':
          return r.keyword.toLowerCase();
        case 'totalFound':
          return r.totalFound;
        case 'avgPrice':
          return r.avgPrice;
        case 'difficultyScore':
          return r.difficultyScore ?? -1;
        case 'opportunityScore':
        default:
          return r.opportunityScore ?? -1;
      }
    };
    return [...batchRows].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      if (typeof va === 'string' || typeof vb === 'string') {
        return String(va).localeCompare(String(vb)) * dir;
      }
      return ((va as number) - (vb as number)) * dir;
    });
  }, [batchRows, batchSortKey, batchSortDir]);

  const toggleBatchSort = (key: BatchSortKey) => {
    if (key === batchSortKey) {
      setBatchSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setBatchSortKey(key);
      setBatchSortDir(key === 'keyword' ? 'asc' : 'desc');
    }
  };

  // PHASE 2: competitor shop assortment (price range, top tags, best listings) from existing data
  const shopAssortment = useMemo(() => {
    if (!shopResult || shopResult.recentListings.length === 0) return null;
    const prices = shopResult.recentListings.map((l) => l.price).filter((p) => p > 0);
    const priceRange = prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null;
    const tagCounts = new Map<string, number>();
    for (const l of shopResult.recentListings) {
      for (const t of l.tags || []) {
        const clean = t.trim().toLowerCase();
        if (clean.length >= 2) tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
      }
    }
    const topShopTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag, count]) => ({ tag, count }));
    const bestListings = [...shopResult.recentListings]
      .sort((a, b) => b.favorites + (b.estSales || 0) * 2 - (a.favorites + (a.estSales || 0) * 2))
      .slice(0, 5);
    return { priceRange, topShopTags, bestListings };
  }, [shopResult]);

  const exportShopCsv = () => {
    if (!shopResult) return;
    if (shopResult.recentListings.length > 0) {
      const prepared = shopResult.recentListings.map((item) => {
        const typeLabel = getListingTypeLabel(item);
        const typeRank = typeLabel === 'Digital' ? 0 : typeLabel === 'Physical' ? 1 : 2;
        return { item, typeLabel, typeRank };
      });
      const sorted = sortDigitalFirst(prepared);
      downloadExcelCsv(
        `shop-${shopResult.shopName.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`,
        ['Type', 'Shop', 'Listing Title', 'Price', 'Currency', 'Favorites', 'Est. Sales (Estimated)', 'Tags', 'URL'],
        sorted.map(({ item, typeLabel }) => [
          typeLabel,
          shopResult.shopName,
          item.title,
          item.price > 0 ? item.price.toFixed(2) : '',
          item.currency,
          item.favorites > 0 ? item.favorites : '',
          item.estSales ? `~${item.estSales}` : '',
          item.tags.join(', '),
          item.url,
        ])
      );
    } else {
      downloadExcelCsv(
        `shop-${shopResult.shopName.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`,
        ['Type', 'Shop', 'Sales', 'Estimated Sales', 'Active Listings', 'Rating', 'Reviews', 'Top Keywords', 'URL'],
        [
          [
            'Unknown',
            shopResult.shopName,
            shopResult.salesCount ?? '',
            shopResult.estimatedSales ? `~${shopResult.estimatedSales}` : '',
            shopResult.listingActiveCount ?? '',
            shopResult.reviewAverage ?? '',
            shopResult.reviewCount ?? '',
            shopResult.topKeywords.join(', '),
            shopResult.url,
          ],
        ]
      );
    }
  };

  const quickKeywords = [
    'minimalist botanical tote bag',
    'digital daily planner ipad',
    'personalized ceramic coffee mug',
    'amber glass soy candle gift',
  ];

  const unreadAlertsCount = watchlistAlerts.filter((a) => !a.read).length;

  return (
    <div className="space-y-6">
      {/* Sub-navigation segmented bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex w-full overflow-x-auto items-center gap-1 p-1 bg-slate-200/70 rounded-lg whitespace-nowrap" style={{ WebkitOverflowScrolling: 'touch' }}>
          <button
            type="button"
            onClick={() => setSubTab('niche')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'niche' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Niche &amp; Tag Research
          </button>
          {/* PHASE 1 sub-buttons (horizontal, no dropdown) */}
          <button
            type="button"
            onClick={() => setSubTab('trending')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'trending' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Trending Niches
          </button>
          <button
            type="button"
            onClick={() => setSubTab('scorecard')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'scorecard' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Score Card
          </button>
          <button
            type="button"
            onClick={() => setSubTab('tags')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'tags' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tag Insights
          </button>
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'audit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Listing Audit
          </button>
          <button
            type="button"
            onClick={() => setSubTab('seasonal')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'seasonal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Seasonal Calendar
          </button>
          {/* PHASE 2 sub-buttons (horizontal, no dropdown) */}
          <button
            type="button"
            onClick={() => setSubTab('complisting')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'complisting' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Listing Analyser
          </button>
          <button
            type="button"
            onClick={() => setSubTab('reviews')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'reviews' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Review Insights
          </button>
          <button
            type="button"
            onClick={() => setSubTab('seeker')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'seeker' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Product Seeker
          </button>
          <button
            type="button"
            onClick={() => setSubTab('library')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'library' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Library
          </button>
          <button
            type="button"
            onClick={() => setSubTab('batch')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
              subTab === 'batch' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Batch Keywords</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('shop')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'shop' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Competitor Shop Spy
          </button>
          <button
            type="button"
            onClick={() => setSubTab('planner')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
              subTab === 'planner' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Planner, Trends &amp; Watchlist</span>
            {unreadAlertsCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-red-600 text-white">
                {unreadAlertsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('bridge')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'bridge' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Chrome Bridge ({bridgeItems.length})
          </button>
        </div>

        <div className="text-xs text-slate-500">
          Etsy API Keystring:{' '}
          <span className={config?.etsyKeystring ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
            {config?.etsyKeystring ? 'Configured (Live API Ready)' : 'Not Set (Using Free AI Web Research)'}
          </span>
        </div>
      </div>

      {/* TAB 1: NICHE RESEARCH */}
      {subTab === 'niche' && (
        <div className="space-y-6">
          <form onSubmit={handleNicheSearch} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="Enter exact 2-4 word Etsy niche (e.g. ceramic coffee mug, printable planner)"
                  className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-600/15"
                />
              </div>

              <div className="md:col-span-3">
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as 'auto' | 'etsy_api' | 'web_grounding')}
                  aria-label="Data source mode"
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:border-cyan-600"
                >
                  <option value="auto">Auto (Etsy API → Web Search)</option>
                  <option value="etsy_api">Etsy Open API v3 Only</option>
                  <option value="web_grounding">Live Web Search Grounding</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  value={aiProvider}
                  onChange={(e) => setAiProvider(e.target.value as AiProvider)}
                  aria-label="Research AI Agent"
                  title="Recommended: Gemini (Live Google Search). Auto-shifts to next saved free AI if limit reached."
                  className="w-full px-2.5 py-2.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:border-cyan-600"
                >
                  <option value="gemini">Gemini ★ Live Search</option>
                  <option value="groq">Groq (Fast AI Est.)</option>
                  <option value="mistral">Mistral AI (Est.)</option>
                  <option value="nvidia">NVIDIA NIM (Est.)</option>
                  <option value="openrouter">OpenRouter (Est.)</option>
                  <option value="github">GitHub Models (Est.)</option>
                  <option value="cloudflare">Cloudflare AI (Est.)</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={loadingNiche}
                  className="w-full h-full min-h-[42px] px-4 py-2.5 bg-orange-700 text-white text-sm font-semibold rounded-lg hover:bg-orange-800 transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {loadingNiche ? 'Scanning...' : 'Run Research'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                Smart Default: <strong className="text-slate-700">Gemini (Live Google Search)</strong> · Auto-shifts to
                next saved free AI on limit · Tip: 1 exact niche par 1 baar deep search karein &amp; CSV/Watchlist save
                karein.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
              <span>Quick ideas:</span>
              {quickKeywords.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setKeyword(q)}
                  className="text-slate-700 hover:text-cyan-600 underline decoration-slate-300 underline-offset-4 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>

            {nicheError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                {nicheError}
              </div>
            )}
          </form>

          {loadingNiche && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 animate-pulse">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-16 bg-slate-100 rounded-lg" />
                ))}
              </div>
              <div className="h-44 bg-slate-100 rounded-lg" />
            </div>
          )}

          {!loadingNiche && !nicheResult && (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Start with a live Etsy keyword scan
              </h3>
              <p className="mt-1.5 text-sm text-slate-500 max-w-lg mx-auto">
                Extract live listing prices, $5 Price Sweet Spots, estimated sales, demand trends, and recurring
                20-character tags before drafting listings.
              </p>
            </div>
          )}

          {!loadingNiche && nicheResult && (
            <div className="space-y-6">
              {/* Metrics Row */}
              <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                <div className="p-5">
                  <div className="text-xs text-slate-500">Estimated Listings</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {nicheResult.totalFound.toLocaleString()}
                  </div>
                  <div className="mt-1 text-xs">
                    {nicheResult.source === 'etsy_api' ? (
                      <span className="font-semibold text-emerald-700">Live Etsy Open API v3 Data</span>
                    ) : nicheResult.usedLiveWebSearch ? (
                      <span className="font-semibold text-emerald-700">
                        Live Google Search ({nicheResult.aiProviderUsed || 'gemini'})
                      </span>
                    ) : (
                      <span className="font-semibold text-amber-700">
                        AI Market Estimate ({nicheResult.aiProviderUsed || 'backup AI'} · Live Web Search off/quota)
                      </span>
                    )}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500">Average Retail Price</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    ${nicheResult.avgPrice.toFixed(2)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                    Range ${nicheResult.minPrice.toFixed(2)} – ${nicheResult.maxPrice.toFixed(2)}
                  </div>
                  {nicheResult.priceSweetSpot && (
                    <div className="mt-1.5 text-[11px] font-semibold text-cyan-700">
                      Sweet Spot: {nicheResult.priceSweetSpot.bandLabel} ({nicheResult.priceSweetSpot.favoritesShare}% share)
                    </div>
                  )}
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500">
                    {nicheResult.source === 'web_grounding' && nicheResult.trendDirection
                      ? 'Demand Trend (AI-estimated)'
                      : 'Extracted Winning Tags'}
                  </div>
                  {nicheResult.source === 'web_grounding' && nicheResult.trendDirection ? (
                    <>
                      <div className="mt-1 inline-flex items-center gap-1.5 font-mono text-lg font-bold capitalize">
                        {nicheResult.trendDirection === 'rising' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600">
                            <ArrowUpRight className="w-5 h-5" /> Rising
                          </span>
                        ) : nicheResult.trendDirection === 'falling' ? (
                          <span className="inline-flex items-center gap-1 text-red-600">
                            <ArrowDownRight className="w-5 h-5" /> Falling
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-600">
                            <ArrowRight className="w-5 h-5" /> Flat
                          </span>
                        )}
                      </div>
                      {nicheResult.trendNote && (
                        <div className="mt-1 text-[11px] text-slate-500 line-clamp-2">{nicheResult.trendNote}</div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                        {nicheResult.topTags.length}
                      </div>
                      <div className="mt-1 text-xs text-slate-500">Strictly ≤ 20 chars each</div>
                    </>
                  )}
                </div>
                <div className="p-5 flex flex-col justify-between gap-2">
                  <div className="text-xs text-slate-500">Actions</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onSendToListing({
                          keyword: nicheResult.keyword,
                          seedTags: nicheResult.topTags.slice(0, 13).map((t) => t.tag),
                          avgPrice: nicheResult.avgPrice,
                        })
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Build SEO</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddToWatchlist('keyword', nicheResult.keyword)}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      title="Add keyword to Watchlist"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      <span>Watch</span>
                    </button>
                  </div>
                </div>
              </div>

              {watchFeedback && (
                <div className="rounded-lg border border-cyan-300 bg-cyan-50 px-4 py-2 text-xs font-medium text-cyan-900">
                  {watchFeedback}
                </div>
              )}

              {/* Insights & Winning Tag Table */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-slate-900">Market Positioning</h3>
                    <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{nicheResult.competitionSummary}</p>
                  </div>
                  {nicheResult.marketInsights.length > 0 && (
                    <ul className="space-y-2 pt-3 border-t border-slate-100 text-sm text-slate-700 list-disc pl-4">
                      {nicheResult.marketInsights.map((insight, i) => (
                        <li key={i}>{insight}</li>
                      ))}
                    </ul>
                  )}
                  {nicheResult.groundingSources && nicheResult.groundingSources.length > 0 && (
                    <div className="pt-3 border-t border-slate-100">
                      <div className="text-xs font-semibold text-slate-600 mb-2">Live Web Sources</div>
                      <div className="space-y-1.5">
                        {nicheResult.groundingSources.map((src, idx) => (
                          <a
                            key={idx}
                            href={src.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-between text-xs text-cyan-700 hover:underline truncate"
                          >
                            <span className="truncate">{src.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0 ml-2" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="font-display text-sm font-semibold text-slate-900">Top Recurring Etsy Tags</h3>
                      <p className="text-xs text-slate-500">Sorted by listing frequency · Ready for 13-tag SEO slot</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        navigator.clipboard.writeText(
                          nicheResult.topTags
                            .slice(0, 13)
                            .map((t) => t.tag)
                            .join(', ')
                        )
                      }
                      className="text-xs font-semibold text-slate-700 hover:text-cyan-700 whitespace-nowrap"
                    >
                      Copy Top 13
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 divide-y divide-slate-100">
                    {nicheResult.topTags.slice(0, 16).map((t) => (
                      <div key={t.tag} className="py-2 flex items-center justify-between text-sm">
                        <span className="font-mono text-slate-800 truncate">{t.tag}</span>
                        <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0 ml-3">
                          {t.tag.length}/20 chars · {t.count}x
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Listings Data Grid */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      Observed Active Listings ({displayedNicheListings.length})
                    </h3>
                    {hasListingDates && (
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={onlyNewWinners30d}
                          onChange={(e) => setOnlyNewWinners30d(e.target.checked)}
                          className="rounded border-slate-300"
                        />
                        <span>New Winners (Last 30 Days)</span>
                      </label>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      Updated {new Date(nicheResult.fetchedAt).toLocaleTimeString()}
                    </span>
                    <button
                      type="button"
                      onClick={exportNicheCsv}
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
                        <th className="py-3 px-6">Listing Title</th>
                        <th className="py-3 px-3">Type</th>
                        <th className="py-3 px-4">Shop</th>
                        <th className="py-3 px-4 text-right">Price</th>
                        <th className="py-3 px-4 text-right">Favorites</th>
                        <th className="py-3 px-4 text-right">Est. Sales</th>
                        <th className="py-3 px-6 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {displayedNicheListings.map((item) => {
                        const typeLabel = getListingTypeLabel(item);
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3 px-6 max-w-md">
                              <div className="font-medium text-slate-900 truncate" title={item.title}>
                                {item.title}
                              </div>
                              <div className="mt-0.5 text-xs text-slate-500 truncate">
                                {item.tags.slice(0, 4).join(' · ') || 'No tags listed'}
                                {item.badges?.length ? ` · ${item.badges.join(' / ')}` : ''}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-xs font-semibold whitespace-nowrap">
                              <span
                                className={
                                  typeLabel === 'Digital'
                                    ? 'text-cyan-700'
                                    : typeLabel === 'Physical'
                                      ? 'text-amber-700'
                                      : 'text-slate-500'
                                }
                              >
                                {typeLabel}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{item.shopName}</td>
                            <td className="py-3 px-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                              {item.price > 0 ? `$${item.price.toFixed(2)}` : '—'}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                              {item.favorites > 0 ? item.favorites.toLocaleString() : '—'}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                              {item.estSales ? (
                                <span title="Estimated from favorites × 0.4">
                                  ~{item.estSales.toLocaleString()}{' '}
                                  <span className="text-[10px] font-sans text-slate-500">Estimated</span>
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-3 px-6 text-right whitespace-nowrap">
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700 hover:underline"
                              >
                                <span>Open</span>
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </a>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PHASE 1: TRENDING NICHES */}
      {subTab === 'trending' && (
        <TrendingNichesPanel
          onAnalyze={handleAnalyzeTrendingNiche}
          analyzingNiche={analyzingNiche || (loadingNiche ? keyword : null)}
          onSendToSeo={(niche) =>
            onSendToListing({
              keyword: niche,
              seedTags: niche.split(/\s+/).filter(Boolean),
            })
          }
          aiProvider={aiProvider}
        />
      )}

      {/* PHASE 1: KEYWORD SCORE CARD */}
      {subTab === 'scorecard' && (
        <ScoreCardPanel
          nicheResult={nicheResult}
          onGoNiche={() => setSubTab('niche')}
          onBuildSeo={() => {
            if (!nicheResult) return;
            onSendToListing({
              keyword: nicheResult.keyword,
              seedTags: nicheResult.topTags.slice(0, 13).map((t) => t.tag),
              avgPrice: nicheResult.avgPrice,
            });
          }}
        />
      )}

      {/* PHASE 1: TAG INSIGHTS */}
      {subTab === 'tags' && <TagInsightsPanel nicheResult={nicheResult} onGoNiche={() => setSubTab('niche')} />}

      {/* PHASE 1: LISTING AUDIT */}
      {subTab === 'audit' && <ListingAuditPanel defaultRefPrice={nicheResult ? nicheResult.avgPrice : null} />}

      {/* PHASE 1: SEASONAL CALENDAR */}
      {subTab === 'seasonal' && <SeasonalCalendarPanel />}

      {/* PHASE 2: COMPETITOR LISTING ANALYSER */}
      {subTab === 'complisting' && (
        <CompetitorListingPanel
          initialUrl={listingInitialUrl}
          aiProvider={aiProvider}
          defaultRefPrice={nicheResult ? nicheResult.avgPrice : null}
          defaultKeyword={nicheResult ? nicheResult.keyword : keyword}
          marketAvgFav={nicheResult ? nicheResult.avgFavorites : null}
          onSendToSeo={(kw, seedTags, avgPrice) => onSendToListing({ keyword: kw, seedTags, avgPrice })}
        />
      )}

      {/* PHASE 2: AI REVIEW INSIGHTS */}
      {subTab === 'reviews' && <ReviewInsightsPanel aiProvider={aiProvider} />}

      {/* PHASE 2: PRODUCT SEEKER & TOP LISTINGS */}
      {subTab === 'seeker' && (
        <ProductSeekerPanel
          aiProvider={aiProvider}
          mode={mode}
          onSendToListing={(payload) => onSendToListing(payload)}
        />
      )}

      {/* PHASE 2: LIBRARY (localStorage) */}
      {subTab === 'library' && (
        <LibraryPanel
          onReopenKeyword={(kw) => {
            setSubTab('niche');
            handleNicheSearch(undefined, kw);
          }}
          onReopenShop={(shop) => {
            setSubTab('shop');
            handleShopSearch(undefined, shop);
          }}
          onReopenListing={(u) => {
            setListingInitialUrl(u);
            setSubTab('complisting');
          }}
          onAnalyzeTrending={(niche) => handleAnalyzeTrendingNiche(niche)}
          onSendToSeo={(kw, seedTags, avgPrice) => onSendToListing({ keyword: kw, seedTags, avgPrice })}
          currentKeywordInfo={
            nicheResult
              ? {
                  keyword: nicheResult.keyword,
                  seedTags: nicheResult.topTags.slice(0, 13).map((t) => t.tag),
                  avgPrice: nicheResult.avgPrice,
                }
              : null
          }
          currentShopName={shopResult ? shopResult.shopName : null}
        />
      )}

      {/* TAB 2: BATCH KEYWORD ANALYZER (B5 CSV EXPORT INCLUDED) */}
      {subTab === 'batch' && (
        <div className="space-y-6">
          <form onSubmit={handleBatchAnalyze} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Batch Keyword Analyzer (Up to 10 Keywords)
                </h3>
                <p className="text-xs text-slate-500">
                  Har line par 1 Etsy keyword likhein — app sabki competition, average price, aur $5 Sweet Spot compare karegi.
                </p>
              </div>
              {batchRows.length > 0 && (
                <button
                  type="button"
                  onClick={exportBatchCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              )}
            </div>

            <textarea
              rows={4}
              value={batchInput}
              onChange={(e) => setBatchInput(e.target.value)}
              placeholder={'digital daily planner ipad\nminimalist wall art printable\npersonalized ceramic coffee mug'}
              className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500">{batchProgress || '100% Free sources (Etsy API or AI Web).'}</span>
              <button
                type="submit"
                disabled={batchRunning}
                className="px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60 whitespace-nowrap"
              >
                {batchRunning ? 'Running Batch...' : 'Analyze Batch Keywords'}
              </button>
            </div>

            {batchError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800">
                {batchError}
              </div>
            )}
          </form>

          {batchRows.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-5">
                        <button type="button" onClick={() => toggleBatchSort('keyword')} title="Sort by keyword" className="hover:text-slate-900">
                          Keyword {batchSortKey === 'keyword' ? (batchSortDir === 'asc' ? '▲' : '▼') : ''}
                        </button>
                      </th>
                      <th className="py-3 px-3">Type</th>
                      <th className="py-3 px-4 text-right">
                        <button type="button" onClick={() => toggleBatchSort('totalFound')} title="Sort by listings found" className="hover:text-slate-900">
                          Listings {batchSortKey === 'totalFound' ? (batchSortDir === 'asc' ? '▲' : '▼') : ''}
                        </button>
                      </th>
                      <th className="py-3 px-4 text-right">
                        <button type="button" onClick={() => toggleBatchSort('avgPrice')} title="Sort by average price" className="hover:text-slate-900">
                          Avg Price {batchSortKey === 'avgPrice' ? (batchSortDir === 'asc' ? '▲' : '▼') : ''}
                        </button>
                      </th>
                      <th className="py-3 px-4">Demand (Est.)</th>
                      <th className="py-3 px-4">
                        <button type="button" onClick={() => toggleBatchSort('difficultyScore')} title="Sort by difficulty" className="hover:text-slate-900">
                          Difficulty (Est.) {batchSortKey === 'difficultyScore' ? (batchSortDir === 'asc' ? '▲' : '▼') : ''}
                        </button>
                      </th>
                      <th className="py-3 px-4">
                        <button type="button" onClick={() => toggleBatchSort('opportunityScore')} title="Sort by opportunity" className="hover:text-slate-900">
                          Opportunity (Est.) {batchSortKey === 'opportunityScore' ? (batchSortDir === 'asc' ? '▲' : '▼') : ''}
                        </button>
                      </th>
                      <th className="py-3 px-4">Trend</th>
                      <th className="py-3 px-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {sortedBatchRows.map((row) => (
                      <tr key={row.keyword} className="hover:bg-slate-50/70">
                        <td className="py-3 px-5 font-medium text-slate-900">
                          {row.keyword}
                          <div className="text-[10px] font-normal text-slate-500">{row.source}</div>
                        </td>
                        <td className="py-3 px-3 text-xs font-semibold text-slate-700">{row.typeLabel}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {row.totalFound.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          ${row.avgPrice.toFixed(2)}
                          <div className="text-[10px] text-cyan-700">{row.sweetSpot}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">{row.demandLabel}</td>
                        <td className="py-3 px-4 text-xs text-slate-700">{row.difficultyLabel}</td>
                        <td className="py-3 px-4 text-xs font-semibold text-slate-800">{row.opportunityLabel}</td>
                        <td className="py-3 px-4 text-xs text-slate-600 capitalize">{row.trend}</td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              onSendToListing({
                                keyword: row.keyword,
                                seedTags: row.topTags,
                                avgPrice: row.avgPrice,
                              })
                            }
                            className="text-xs font-semibold text-cyan-700 hover:underline"
                          >
                            Build SEO →
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: COMPETITOR SHOP SPY */}
      {subTab === 'shop' && (
        <div className="space-y-6">
          <form onSubmit={handleShopSearch} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-9 relative">
                <Store className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={shopQuery}
                  onChange={(e) => setShopQuery(e.target.value)}
                  placeholder="Enter exact Etsy shop name (e.g. CaitlynMinimalist, PlannerKate1)"
                  className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-600/15"
                />
              </div>
              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={loadingShop}
                  className="w-full h-full min-h-[42px] px-4 py-2.5 bg-orange-700 text-white text-sm font-semibold rounded-lg hover:bg-orange-800 transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {loadingShop ? 'Inspecting...' : 'Analyze Shop'}
                </button>
              </div>
            </div>
            {shopError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                {shopError}
              </div>
            )}
          </form>

          {shopResult && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="text-xs text-slate-500">
                    {shopResult.source === 'etsy_api' ? 'Etsy Open API v3' : 'Live Web Search'} · Shop Profile
                  </div>
                  <h3 className="mt-1 font-display text-xl font-bold text-slate-900">{shopResult.shopName}</h3>
                  <p className="mt-1 text-sm text-slate-600 max-w-2xl">{shopResult.summary}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAddToWatchlist('shop', shopResult.shopName)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>Watch Shop</span>
                  </button>
                  <button
                    type="button"
                    onClick={exportShopCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                  <a
                    href={shopResult.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <span>Visit Etsy Shop</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <div className="text-xs text-slate-500">Total Sales</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                    {shopResult.salesCount !== null ? (
                      shopResult.salesCount.toLocaleString()
                    ) : shopResult.estimatedSales ? (
                      <span title="Estimated from reviewCount × 7">
                        ~{shopResult.estimatedSales.toLocaleString()}{' '}
                        <span className="text-[11px] font-sans text-slate-500">Estimated</span>
                      </span>
                    ) : (
                      '—'
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Active Listings</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                    {shopResult.listingActiveCount !== null ? shopResult.listingActiveCount.toLocaleString() : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Average Rating</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                    {shopResult.reviewAverage !== null ? `${shopResult.reviewAverage} / 5.0` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Reviews</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                    {shopResult.reviewCount !== null ? shopResult.reviewCount.toLocaleString() : '—'}
                  </div>
                </div>
              </div>

              {/* PHASE 2: Assortment — price range, top tags, best listings */}
              {shopAssortment && (
                <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <div className="text-xs font-semibold text-slate-600">Shop Price Range</div>
                    <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {shopAssortment.priceRange
                        ? `$${shopAssortment.priceRange.min.toFixed(2)} – $${shopAssortment.priceRange.max.toFixed(2)}`
                        : 'Data unavailable'}
                    </div>
                    <div className="text-[11px] text-slate-500">Across {shopResult.recentListings.length} observed listings</div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-600">Top Shop Tags</div>
                    <div className="mt-1 text-xs text-slate-700 font-mono">
                      {shopAssortment.topShopTags.length
                        ? shopAssortment.topShopTags.slice(0, 6).map((t) => t.tag).join(' · ')
                        : 'Data unavailable'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-600">Best Listings (by favorites + est. sales)</div>
                    <ul className="mt-1 space-y-1 text-xs text-slate-700">
                      {shopAssortment.bestListings.map((l) => (
                        <li key={l.id} className="truncate" title={l.title}>
                          ★ {l.title.slice(0, 55)} — ${l.price.toFixed(2)} · {l.favorites > 0 ? `${l.favorites.toLocaleString()} fav` : 'fav: n/a'}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (shopResult) {
                      saveLibraryItem('shop', shopResult.shopName, { shopName: shopResult.shopName });
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Save Shop</span>
                </button>
              </div>

              {shopResult.topKeywords.length > 0 && (
                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
                  <div className="text-sm text-slate-700">
                    <span className="font-semibold text-slate-900 mr-2">Core Keywords:</span>
                    <span className="font-mono text-xs text-slate-600">{shopResult.topKeywords.join(' · ')}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onSendToListing({
                        keyword: shopResult.topKeywords[0] || shopResult.shopName,
                        seedTags: shopResult.topKeywords,
                      })
                    }
                    className="text-xs font-semibold text-cyan-700 hover:underline whitespace-nowrap"
                  >
                    Use Keywords in SEO Builder →
                  </button>
                </div>
              )}

              {shopResult.recentListings.length > 0 && (
                <div className="pt-4 border-t border-slate-100 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-4">Recent Listing</th>
                        <th className="py-2 px-3">Type</th>
                        <th className="py-2 px-3 text-right">Price</th>
                        <th className="py-2 px-3 text-right">Favorites</th>
                        <th className="py-2 pl-3 text-right">Est. Sales</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {shopResult.recentListings.map((l) => (
                        <tr key={l.id}>
                          <td className="py-2 pr-4 font-medium text-slate-900 max-w-md truncate">{l.title}</td>
                          <td className="py-2 px-3 font-semibold text-slate-600">{getListingTypeLabel(l)}</td>
                          <td className="py-2 px-3 text-right font-mono">${l.price.toFixed(2)}</td>
                          <td className="py-2 px-3 text-right font-mono">
                            {l.favorites > 0 ? l.favorites.toLocaleString() : '—'}
                          </td>
                          <td className="py-2 pl-3 text-right font-mono">
                            {l.estSales ? `~${l.estSales} Estimated` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: OCCASION CALENDAR + TRENDING THIS WEEK + WATCHLIST & ALERTS (B4 #5, #6, #7) */}
      {subTab === 'planner' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Occasion Calendar */}
            <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-cyan-600" />
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Etsy Occasion Calendar (List 45 Days Early)
                  </h3>
                </div>
                <span className="text-[11px] text-slate-500">Pure Date Math</span>
              </div>
              <p className="text-xs text-slate-500">
                Etsy SEO ko index hone mein 30–45 din lagte hain. Jo rows highlight hain unki listings agle 30 dino mein
                lagani chahiye.
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Occasion</th>
                      <th className="py-2 px-2">Next Date</th>
                      <th className="py-2 pl-2 text-right">List By (-45d)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {occasionRows.map((row) => (
                      <tr
                        key={row.name}
                        className={row.isDueSoon ? 'bg-amber-500/10 font-semibold' : ''}
                      >
                        <td className="py-2.5 pr-3 text-slate-900">
                          {row.name}
                          {row.isDueSoon && (
                            <span className="ml-2 px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-500 text-slate-950">
                              DUE SOON
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 font-mono text-slate-600 whitespace-nowrap">
                          {row.date ? row.date.toLocaleDateString() : 'Islamic Calendar'}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono text-slate-800 whitespace-nowrap">
                          {row.listBy
                            ? `${row.listBy.toLocaleDateString()}`
                            : row.note || 'Check Islamic calendar'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Trending This Week (User's Own Research History) */}
            <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-cyan-600" />
                  <h3 className="font-display text-sm font-semibold text-slate-900">Trending This Week</h3>
                </div>
                <span className="text-[11px] text-slate-500">
                  {snapshots.length} saved snapshots (60d / max 500)
                </span>
              </div>
              <p className="text-xs text-slate-500">
                <strong>Note:</strong> Ye data sirf aapki apni pichle 7 dino ki Research history se aggregate hua hai
                (ye koi scraped Etsy feed nahi hai).
              </p>

              {trendingThisWeek.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  Pichle 7 dino mein abhi koi niche research run nahi hui. Niche Research chalayein to snapshots yahan save
                  honge!
                </div>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {trendingThisWeek.map((t) => (
                    <div key={t.keyword} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{t.keyword}</div>
                        <div className="text-slate-500 font-mono">
                          Avg ${t.avgPrice.toFixed(2)} · {t.totalFound.toLocaleString()} listings · {t.runs} run
                          {t.runs > 1 ? 's' : ''}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="px-2 py-0.5 rounded font-mono font-bold bg-cyan-600/15 text-cyan-700">
                          Score {t.latestScore}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Watchlist & Manual Alerts */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-500" />
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Keyword &amp; Shop Watchlist ({watchlistItems.length}/40)
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Manual Check only (no background scraping). Price ≥15% ya Opportunity Score +10 change par alert yahan +
                  Telegram/WhatsApp par aata hai. Bot commands: <code>/watch &lt;keyword&gt;</code> &amp;{' '}
                  <code>/watchlist</code>.
                </p>
              </div>
              {watchlistItems.length > 0 && (
                <button
                  type="button"
                  disabled={Boolean(checkingWatchId)}
                  onClick={() => handleManualCheckWatch()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-cyan-600 text-white text-xs font-semibold rounded-lg hover:bg-cyan-700 disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingWatchId === 'all' ? 'animate-spin' : ''}`} />
                  <span>{checkingWatchId === 'all' ? 'Checking...' : 'Check Watchlist Now'}</span>
                </button>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddToWatchlist(watchType, watchInput);
              }}
              className="flex flex-wrap gap-2"
            >
              <select
                value={watchType}
                onChange={(e) => setWatchType(e.target.value as 'keyword' | 'shop')}
                className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                <option value="keyword">Keyword</option>
                <option value="shop">Etsy Shop</option>
              </select>
              <input
                type="text"
                value={watchInput}
                onChange={(e) => setWatchInput(e.target.value)}
                placeholder={watchType === 'keyword' ? 'e.g. ceramic coffee mug' : 'e.g. CaitlynMinimalist'}
                className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 whitespace-nowrap"
              >
                + Add to Watchlist
              </button>
            </form>

            {watchFeedback && (
              <div className="rounded-lg border border-cyan-300 bg-cyan-50 px-3.5 py-2 text-xs font-medium text-cyan-900">
                {watchFeedback}
              </div>
            )}

            {watchlistAlerts.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 space-y-1.5">
                <div className="text-xs font-bold text-amber-900">Recent Watchlist Alerts</div>
                {watchlistAlerts.slice(0, 6).map((a) => (
                  <div key={a.id} className="text-xs text-amber-800 flex items-center justify-between gap-2">
                    <span>
                      <strong>[{a.type.toUpperCase()}] {a.target}:</strong> {a.message}
                    </span>
                    <span className="font-mono text-[10px] text-amber-700 shrink-0">
                      {new Date(a.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {watchlistItems.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                Abhi Watchlist khali hai. Upar koi keyword ya competitor shop add karein.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {watchlistItems.map((item) => (
                  <div key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="px-1.5 py-0.5 mr-2 rounded bg-slate-100 font-bold text-[10px] uppercase text-slate-700">
                        {item.type}
                      </span>
                      <span className="font-semibold text-slate-900">{item.target}</span>
                      <span className="ml-2 font-mono text-slate-500">
                        {item.type === 'keyword'
                          ? item.lastAvgPrice
                            ? `Avg $${item.lastAvgPrice.toFixed(2)} · Score ${item.lastOpportunityScore ?? '—'}`
                            : 'Not checked yet'
                          : item.lastSalesSignal
                            ? `Sales signal ~${item.lastSalesSignal.toLocaleString()}`
                            : 'Not checked yet'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={Boolean(checkingWatchId)}
                        onClick={() => handleManualCheckWatch(item.id)}
                        className="px-2.5 py-1 rounded border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {checkingWatchId === item.id ? 'Checking...' : 'Check'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveWatch(item.id)}
                        className="text-slate-400 hover:text-red-600"
                        title="Remove from watchlist"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 5: CHROME HUMAN-SPEED BRIDGE */}
      {subTab === 'bridge' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-xs text-slate-500 mb-1.5">
                <Chrome className="w-4 h-4 text-cyan-600" />
                <span>Residential IP · Natural Human-Speed Pacing · Login or Logged-Out</span>
              </div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Human-Speed Browser Sync Feed
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Receive real-time Etsy search captures (Bestseller, Star Seller, and In X Carts signals) pushed from
                your human-paced browser session directly into this workspace.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleCopyBridgeEndpoint}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-orange-700 text-white text-sm font-semibold rounded-lg hover:bg-orange-800 transition-colors whitespace-nowrap"
              >
                {copiedEndpoint ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedEndpoint ? 'Endpoint Copied' : 'Copy Sync Endpoint'}</span>
              </button>
              <button
                type="button"
                onClick={loadBridgeItems}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 border border-slate-300 bg-white text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${loadingBridge ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Captured Browser Listings ({bridgeItems.length})
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Endpoint: {(config?.appUrl || window.location.origin) + '/api/bridge/ingest'}
                </p>
              </div>
              {bridgeItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearBridge}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:underline whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Captured</span>
                </button>
              )}
            </div>

            {bridgeItems.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm text-slate-600">
                  No browser captures received yet. Install the Chrome Bridge ZIP, open any Etsy search or product page,
                  and click <span className="font-semibold text-slate-900">Capture Page at Human Speed</span>.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-6">Captured Listing</th>
                      <th className="py-3 px-4">Badges &amp; Cart Signal</th>
                      <th className="py-3 px-4 text-right">Price</th>
                      <th className="py-3 px-6 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {bridgeItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-6 max-w-md">
                          <div className="font-medium text-slate-900 truncate">{item.title}</div>
                          <div className="text-xs text-slate-500">{item.shopName}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {[...(item.badges || []), item.inCarts].filter(Boolean).join(' · ') || 'Organic Listing'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                          {item.price > 0 ? `$${item.price.toFixed(2)}` : '—'}
                        </td>
                        <td className="py-3 px-6 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              onSendToListing({
                                keyword: item.title.slice(0, 60),
                                seedTags: item.tags,
                                avgPrice: item.price || undefined,
                              })
                            }
                            className="text-xs font-semibold text-cyan-700 hover:underline"
                          >
                            Clone SEO →
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
