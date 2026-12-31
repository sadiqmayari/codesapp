'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight, Download, Receipt } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Skeleton, SkeletonCards } from '@/components/ui/skeleton';
import { cn, zonedMonthString } from '@/lib/utils';
import {
  downloadPnlCsv,
  getCostsToCheck,
  getPnlCash,
  getPnlMonths,
  getPnlReport,
  monthLabel,
  shiftMonth,
  type CostsToCheck,
  type PnlCash,
  type PnlMode,
  type PnlMonth,
  type PnlReport,
} from '@/lib/pnl';
import { CostsToCheckCard, CoverageCallout, KpiTiles, MonthsTable, ProjectionNote, Statement, Waterfall } from '@/components/pnl/profit-view';
import { CashView } from '@/components/pnl/cash-view';
import { LineSheet } from '@/components/pnl/line-sheet';
import { useDesign } from '@/lib/design';
import { PnlNew } from '@/components/new/money/pnl-new';

type View = 'profit' | 'cash';
const MODE_KEY = 'ca_pnl_mode';
const MODES: Array<{ id: PnlMode; label: string }> = [
  { id: 'shipped', label: 'Shipped only' },
  { id: 'with_unfulfilled', label: 'Shipped + unfulfilled' },
];
interface StoreRow { id: number; label: string | null; shop_domain?: string | null }

function PnlPage() {
  const sp = useSearchParams();
  const toast = useToast();
  const isNew = useDesign() === 'new';
  const thisMonth = zonedMonthString();
  const [view, setView] = useState<View>(sp.get('view') === 'cash' ? 'cash' : 'profit');
  const [month, setMonth] = useState<string>(/^\d{4}-\d{2}$/.test(sp.get('month') ?? '') ? sp.get('month')! : thisMonth);
  const [store, setStore] = useState<number | null>(Number(sp.get('store')) || null);
  const urlMode = sp.get('mode');
  const [mode, setModeState] = useState<PnlMode>(urlMode === 'with_unfulfilled' ? 'with_unfulfilled' : 'shipped');
  // No ?mode= in the link → use this device's last choice.
  useEffect(() => {
    if (urlMode) return;
    try {
      if (window.localStorage.getItem(MODE_KEY) === 'with_unfulfilled') setModeState('with_unfulfilled');
    } catch {
      /* private mode */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setMode = (m: PnlMode) => {
    setModeState(m);
    try {
      window.localStorage.setItem(MODE_KEY, m);
    } catch {
      /* private mode */
    }
  };
  const [stores, setStores] = useState<StoreRow[]>([]);
  const [report, setReport] = useState<PnlReport | null>(null);
  const [cash, setCash] = useState<PnlCash | null>(null);
  const [months, setMonths] = useState<PnlMonth[] | null>(null);
  const [costs, setCosts] = useState<CostsToCheck | null>(null);
  const [loading, setLoading] = useState(true);
  const [line, setLine] = useState<{ key: string; label: string } | null>(null);
  const [exporting, setExporting] = useState(false);

  const query = useMemo(() => ({ month, storeId: store, mode }), [month, store, mode]);

  // Keep the URL shareable without a navigation.
  useEffect(() => {
    const p = new URLSearchParams();
    if (view === 'cash') p.set('view', 'cash');
    if (month !== thisMonth) p.set('month', month);
    if (store) p.set('store', String(store));
    if (view === 'profit' && mode === 'with_unfulfilled') p.set('mode', mode);
    const qs = p.toString();
    window.history.replaceState(null, '', `/pnl${qs ? `?${qs}` : ''}`);
  }, [view, month, store, mode, thisMonth]);

  useEffect(() => {
    apiFetch<StoreRow[]>('/shopify/stores').then(setStores).catch(() => undefined);
    getCostsToCheck().then(setCosts).catch(() => undefined);
  }, []);

  const seq = useRef(0);
  const loadedAt = useRef(0);
  /** quiet = refresh behind what is on screen (no skeleton, no error toast). */
  const load = useCallback(async (quiet = false) => {
    const id = ++seq.current;
    const alive = () => id === seq.current;
    if (!quiet) setLoading(true);
    try {
      if (view === 'cash') {
        const c = await getPnlCash(query);
        if (alive()) setCash(c);
      } else {
        const r = await getPnlReport(query);
        if (alive()) setReport(r);
      }
      if (alive()) loadedAt.current = Date.now();
    } catch (e) {
      if (alive() && !quiet) toast.error(e instanceof ApiError ? e.userMessage : 'Could not load the profit & loss');
    } finally {
      if (alive()) setLoading(false);
    }
    // The statement is on screen now; the six-month table follows on its own.
    if (view === 'cash' || !alive()) return;
    const m = await getPnlMonths({ month: query.month, storeId: query.storeId, count: 6 }).catch(() => null);
    if (alive() && (m || !quiet)) setMonths(m?.months ?? null);
  }, [view, query, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  // The table belongs to one store: don't show another store's months while the new ones load.
  useEffect(() => {
    setMonths(null);
  }, [store]);

  // Back on this tab after a change elsewhere (a statement, payroll, a cost): show the new figures.
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === 'visible' && loadedAt.current && Date.now() - loadedAt.current > 30_000) void load(true);
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [load]);

  const currency = (view === 'cash' ? cash?.currency : report?.currency) ?? 'PKR';
  const ready =
    view === 'cash'
      ? !!cash && cash.period.month === month
      : !!report && report.period.month === month && (report.mode ?? 'shipped') === mode;

  if (isNew)
    return (
      <div className="nk-page nkm-pnl">
        <div className="nk-head">
          <div>
            <h1>Profit and loss</h1>
            <p>
              {view === 'cash'
                ? 'Money that reached the bank and money that left it.'
                : mode === 'with_unfulfilled'
                  ? 'A forecast: shipped sales plus orders not shipped yet.'
                  : 'What you sold, what it cost, what you kept.'}
            </p>
          </div>
        </div>
        <div className="nkm-bar">
          <div className="nk-seg" role="group" aria-label="View">
            {(['profit', 'cash'] as View[]).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} style={{ minHeight: 44 }}>
                {v === 'profit' ? 'Profit' : 'Cash'}
              </button>
            ))}
          </div>
          <div className="nkm-step">
            <button type="button" aria-label="Previous month" className="nkm-ib" onClick={() => setMonth((m) => shiftMonth(m, -1))}>
              <ChevronLeft className="h-5 w-5" />
            </button>
            <span>{monthLabel(month)}</span>
            <button type="button" aria-label="Next month" className="nkm-ib" disabled={month >= thisMonth} onClick={() => setMonth((m) => shiftMonth(m, 1))}>
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
          {view === 'profit' && (
            <div className="nk-seg" role="group" aria-label="Which orders count">
              {MODES.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={mode === x.id}
                  className={x.id === 'with_unfulfilled' ? 'nkm-seg-plus' : undefined}
                  onClick={() => setMode(x.id)}
                  style={{ minHeight: 44 }}
                >
                  {x.id === 'shipped' ? 'Shipped only' : 'Add not shipped yet'}
                </button>
              ))}
            </div>
          )}
          {stores.length > 1 && (
            <select aria-label="Store" value={store ?? ''} onChange={(e) => setStore(Number(e.target.value) || null)} className="nkm-field">
              <option value="">All stores</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>{s.label || s.shop_domain || `Store ${s.id}`}</option>
              ))}
            </select>
          )}
          <Link href="/pnl/expenses" className="nkm-btn">
            <Receipt className="h-4 w-4" /> Bills
          </Link>
          {view === 'profit' && (
            <button
              type="button"
              className="nkm-btn"
              disabled={exporting}
              onClick={() => {
                setExporting(true);
                downloadPnlCsv(query)
                  .catch(() => toast.error('Export failed'))
                  .finally(() => setExporting(false));
              }}
            >
              <Download className="h-4 w-4" /> {exporting ? 'Saving' : 'Save as CSV'}
            </button>
          )}
        </div>

        {!ready || loading ? (
          <>
            <div className="nk-card"><div className="nk-skel" style={{ height: 120 }} /></div>
            <div className="nk-card"><div className="nk-skel" style={{ height: 320 }} /></div>
          </>
        ) : view === 'cash' && cash ? (
          <CashView c={cash} />
        ) : report ? (
          <>
            <PnlNew r={report} months={months} onLine={(key, label) => setLine({ key, label })} />
            <ProjectionNote r={report} />
            <CoverageCallout r={report} expensesHref="/pnl/expenses" />
            <CostsToCheckCard data={costs} currency={currency} />
          </>
        ) : null}

        <LineSheet line={line} query={query} currency={currency} onClose={() => setLine(null)} />
      </div>
    );

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ink">Profit &amp; loss</h1>
          <p className="mt-1 text-sm text-muted">
            {view === 'cash'
              ? 'Money that reached the bank and money that left it.'
              : mode === 'with_unfulfilled'
                ? 'Projection: shipped sales plus orders placed this month that aren’t shipped yet, minus returns and every cost.'
                : 'Shipped sales minus returns, product cost, ads, delivery, fees, payroll and expenses. Click a line to see what’s behind it.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="View" className="inline-flex rounded-lg bg-sunken p-0.5">
            {(['profit', 'cash'] as View[]).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn('rounded-md px-3 py-1.5 text-sm font-semibold', view === v ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}
              >
                {v === 'profit' ? 'Profit' : 'Cash view'}
              </button>
            ))}
          </div>
          {view === 'profit' && (
            <div role="group" aria-label="Which orders count" className="inline-flex rounded-lg bg-sunken p-0.5">
              {MODES.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={mode === x.id}
                  onClick={() => setMode(x.id)}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-sm font-semibold',
                    mode === x.id ? (x.id === 'with_unfulfilled' ? 'bg-violet-600 text-white shadow-sm' : 'bg-surface text-ink shadow-sm') : 'text-muted hover:text-ink',
                  )}
                >
                  {x.label}
                </button>
              ))}
            </div>
          )}
          <div className="inline-flex items-center rounded-lg border border-line bg-surface">
            <button type="button" aria-label="Previous month" onClick={() => setMonth((m) => shiftMonth(m, -1))} className="p-2 text-muted hover:text-ink">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[130px] text-center text-sm font-semibold">{monthLabel(month)}</span>
            <button
              type="button"
              aria-label="Next month"
              disabled={month >= thisMonth}
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
              className="p-2 text-muted hover:text-ink disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          {stores.length > 1 && (
            <select
              aria-label="Store"
              value={store ?? ''}
              onChange={(e) => setStore(Number(e.target.value) || null)}
              className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold"
            >
              <option value="">All stores</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>{s.label || s.shop_domain || `Store ${s.id}`}</option>
              ))}
            </select>
          )}
          <Link href="/pnl/expenses" className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-sunken">
            <Receipt className="h-4 w-4" /> Expenses
          </Link>
          {view === 'profit' && (
            <Button
              variant="primary"
              loading={exporting}
              onClick={() => {
                setExporting(true);
                downloadPnlCsv(query)
                  .catch(() => toast.error('Export failed'))
                  .finally(() => setExporting(false));
              }}
            >
              <Download className="h-4 w-4" /> Export
            </Button>
          )}
        </div>
      </div>

      {!ready || loading ? (
        <div className="flex flex-col gap-5">
          <SkeletonCards count={4} />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      ) : view === 'cash' && cash ? (
        <CashView c={cash} />
      ) : report ? (
        <>
          <KpiTiles r={report} />
          <ProjectionNote r={report} />
          <CoverageCallout r={report} expensesHref="/pnl/expenses" />
          <div className="flex flex-wrap items-start gap-5">
            <div className="min-w-0 flex-[3_1_560px]">
              <Statement r={report} onLine={(key, label) => setLine({ key, label })} />
            </div>
            <div className="min-w-0 flex-[2_1_380px]">
              <Waterfall r={report} />
            </div>
          </div>
          <CostsToCheckCard data={costs} currency={currency} />
          <MonthsTable months={months} currency={currency} />
        </>
      ) : null}

      <LineSheet line={line} query={query} currency={currency} onClose={() => setLine(null)} />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PnlPage />
    </Suspense>
  );
}
