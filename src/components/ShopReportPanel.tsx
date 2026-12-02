import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, Settings, Wallet } from 'lucide-react';
import type { ServerConfigStatus } from '../types';
import { downloadPhase1Csv } from './ResearchPhase1';

// ============================================================================
// PHASE 3 — Shop Report tab: connected Etsy shop revenue/fees/net + date
// range + CSV. OAuth not connected -> clear connect message. No other
// feature touched.
// ============================================================================

interface ShopReportPanelProps {
  config: ServerConfigStatus | null;
  onOpenSettings: () => void;
}

interface DailyRow {
  date: string;
  orders: number;
  gross: number;
  fees: number;
  net: number;
}

interface ShopReport {
  connected: boolean;
  shopName?: string;
  currency?: string;
  from?: string;
  to?: string;
  summary?: {
    orders: number;
    gross: number;
    shipping: number;
    tax: number;
    discount: number;
    fees: number;
    feesEstimated: boolean;
    net: number;
  };
  daily?: DailyRow[];
  receiptsFetched?: number;
  ledgerOk?: boolean;
  capped?: boolean;
  message?: string;
  error?: string;
}

function toDateInput(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ShopReportPanel({ config, onOpenSettings }: ShopReportPanelProps) {
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return toDateInput(d);
  });
  const [to, setTo] = useState(() => toDateInput(new Date()));
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<ShopReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/shop/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to }),
      });
      const data = (await resp.json()) as ShopReport;
      if (!resp.ok) {
        throw new Error(data.error || 'Shop report failed.');
      }
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shop report failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (config?.etsyShopConnected) {
      load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config?.etsyShopConnected]);

  if (!config?.etsyShopConnected) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
        <div className="mx-auto w-11 h-11 rounded-full bg-slate-100 flex items-center justify-center">
          <Wallet className="w-5 h-5 text-slate-500" />
        </div>
        <h3 className="font-display text-base font-semibold text-slate-900">No shop data yet</h3>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Connect Etsy Shop in Settings to view live revenue/fees.
        </p>
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 whitespace-nowrap"
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Open Settings &amp; Connect Shop</span>
        </button>
      </div>
    );
  }

  const s = report?.summary;
  const cur = report?.currency || 'USD';

  const exportCsv = () => {
    if (!report?.connected || !report.summary) return;
    downloadPhase1Csv(
      `shop-report-${report.from}-to-${report.to}.csv`,
      ['Date', 'Orders', `Gross (${cur})`, `Etsy Fees (${cur})`, `Net (${cur})`],
      [
        ...(report.daily || []).map((d): string[] => [
          d.date,
          String(d.orders),
          d.gross.toFixed(2),
          d.fees.toFixed(2),
          d.net.toFixed(2),
        ]),
        ['TOTAL', String(report.summary.orders), report.summary.gross.toFixed(2), report.summary.fees.toFixed(2), report.summary.net.toFixed(2)],
      ]
    );
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-orange-700" />
              <span>Shop Revenue &amp; Fees{report?.shopName ? ` — ${report.shopName}` : ''}</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">Live OAuth receipts + payment-ledger fees, date-range summary.</p>
          </div>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!report?.connected}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">From</span>
            <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="mt-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">To</span>
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="mt-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" />
          </label>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Loading...' : 'Load Report'}</span>
          </button>
        </div>

        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">{error}</div>}
        {report && !report.connected && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {report.message || 'Connect Etsy Shop in Settings to view live revenue/fees.'}
          </div>
        )}
      </div>

      {report?.connected && s && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: `Gross Sales (${cur})`, value: `$${s.gross.toFixed(2)}` },
              { label: `Etsy Fees (${cur})${s.feesEstimated ? ' — Estimated' : ''}`, value: `$${s.fees.toFixed(2)}` },
              { label: `Net Amount (${cur})`, value: `$${s.net.toFixed(2)}` },
              { label: 'Orders', value: String(s.orders) },
              { label: `Shipping Collected (${cur})`, value: `$${s.shipping.toFixed(2)}` },
              { label: `Tax Collected (${cur})`, value: `$${s.tax.toFixed(2)}` },
              { label: `Discounts (${cur})`, value: `$${s.discount.toFixed(2)}` },
              { label: 'Avg Order Value', value: s.orders > 0 ? `$${(s.gross / s.orders).toFixed(2)}` : 'Data unavailable' },
            ].map((m) => (
              <div key={m.label} className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-semibold text-slate-500">{m.label}</div>
                <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">{m.value}</div>
              </div>
            ))}
          </div>
          {!report.ledgerOk && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900">
              Ledger fees unreadable (permissions/scope) — fees shown as estimate (20¢/order + 9.5% of sales). Receipts totals are live.
              {report.capped ? ' Range capped at 500 receipts — shorten the range for exact totals.' : ''}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="font-display text-sm font-semibold text-slate-900">Daily Summary ({report.from} → {report.to})</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-6">Date</th>
                    <th className="py-3 px-4 text-right">Orders</th>
                    <th className="py-3 px-4 text-right">Gross</th>
                    <th className="py-3 px-4 text-right">Fees</th>
                    <th className="py-3 px-6 text-right">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {(report.daily || []).map((d) => (
                    <tr key={d.date} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-6 font-mono text-slate-900">{d.date}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{d.orders}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">${d.gross.toFixed(2)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">${d.fees.toFixed(2)}</td>
                      <td className="py-2.5 px-6 text-right font-mono tabular-nums font-semibold">${d.net.toFixed(2)}</td>
                    </tr>
                  ))}
                  {(report.daily || []).length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 px-6 text-center text-xs text-slate-500">
                        No receipts in this range — try a wider date range.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
