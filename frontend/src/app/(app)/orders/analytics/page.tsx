'use client';

import { useDesign } from '@/lib/design';
import { GROSS_HELP, NET_HELP, SalesBreakdownRows, type SalesBreakdown } from '@/components/ui/sales-breakdown';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, TrendingUp, TrendingDown } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { apiFetch, ApiError } from '@/lib/api';
import { SALES_BASIS_HINT, SalesBasisToggle, useSalesBasis } from '@/lib/sales-basis';
import { storeColor } from '@/lib/store-colors';
import { StorePill } from '@/components/store-pill';
import { useToast } from '@/components/toast';
import {
  cn,
  zonedTodayRange,
  zonedYesterdayRange,
  zonedMonthRange,
  zonedStartOfDay,
} from '@/lib/utils';
import { CountUp } from '@/components/motion/count-up';

interface Kpi {
  value: number;
  prev: number | null;
  deltaPct: number | null;
}
interface CourierRow {
  courier: string;
  courierName: string;
  delivered: number;
  failed: number;
  inTransit: number;
  deliveredAmount: number;
  codOutstanding: number;
}
interface AgentRow {
  userId: number;
  name: string;
  orders: number;
  amount: number;
  currency: string | null;
}
interface TrendRow {
  bucket: string;
  orders: number;
  sales: number;
  gross?: number;
  net?: number;
  delivered: number;
}
interface StoreSplitRow {
  storeId: number;
  label: string;
  isPrimary: boolean;
  orders: number;
  sales: number;
  gross?: number;
  net?: number;
  shipped: number;
  delivered: number;
  deliveryRate: number | null;
  codOutstanding: number;
}
interface OrdersAnalytics {
  range: { granularity: 'hour' | 'day'; spanDays: number };
  currency: string | null;
  salesBreakdown?: SalesBreakdown;
  kpis: {
    gross?: Kpi;
    net?: Kpi;
    sales: Kpi;
    salesActive: Kpi;
    deliveredAmount: Kpi;
    failedAmount: Kpi;
    orders: Kpi;
    ordersNet: Kpi;
    delivered: Kpi;
  };
  delivery: {
    shipped: number;
    delivered: number;
    failed: number;
    deliveryRate: number | null;
    codOutstanding: number;
    codCollected: number;
  };
  byCourier: CourierRow[];
  byAgent: AgentRow[];
  trend: TrendRow[];
  // Multi-Store additions.
  multiStore?: boolean;
  storeId?: number | null;
  storeSplit?: StoreSplitRow[];
}

type PresetKey = 'today' | 'yesterday' | 'month' | 'last_month' | 'custom';

const PRESETS: { key: PresetKey; label: string; compareLabel: string }[] = [
  { key: 'today', label: 'Today', compareLabel: 'vs yesterday' },
  { key: 'yesterday', label: 'Yesterday', compareLabel: 'vs prev day' },
  { key: 'month', label: 'This month', compareLabel: 'vs last month' },
  { key: 'last_month', label: 'Last month', compareLabel: 'vs prev month' },
  { key: 'custom', label: 'Custom', compareLabel: 'vs prev period' },
];

function ymd(d: Date): string {
  // yyyy-mm-dd for the <input type=date> defaults (browser-local is fine here).
  return d.toISOString().slice(0, 10);
}

export default function OrdersAnalyticsPage() {
  const toast = useToast();
  const isNew = useDesign() === 'new';
  const [preset, setPreset] = useState<PresetKey>('month');
  const [customFrom, setCustomFrom] = useState(() =>
    ymd(new Date(Date.now() - 7 * 86_400_000)),
  );
  const [customTo, setCustomTo] = useState(() => ymd(new Date()));
  const [data, setData] = useState<OrdersAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  // Multi-Store: filter the board to one store (or 'all'). Only shown when >1.
  const [stores, setStores] = useState<{ id: number; label: string; isPrimary: boolean }[]>([]);
  const [storeFilter, setStoreFilter] = useState<number | 'all'>('all');
  const [basis] = useSalesBasis();

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ id: number; label: string; isPrimary: boolean }[]>('/shopify/stores')
      .then((rows) => {
        if (!cancelled) setStores(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setStores([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const compareLabel =
    PRESETS.find((p) => p.key === preset)?.compareLabel ?? 'vs prev period';

  const params = useMemo(() => {
    switch (preset) {
      case 'today':
        return zonedTodayRange();
      case 'yesterday':
        return zonedYesterdayRange();
      case 'month':
        return zonedMonthRange(0);
      case 'last_month':
        return zonedMonthRange(-1);
      case 'custom': {
        const from = zonedStartOfDay(new Date(customFrom + 'T12:00:00Z'));
        const toStart = zonedStartOfDay(new Date(customTo + 'T12:00:00Z'));
        const to = new Date(toStart.getTime() + 86_400_000 - 1); // end of that day
        return { from: from.toISOString(), to: to.toISOString() };
      }
    }
  }, [preset, customFrom, customTo]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiFetch<OrdersAnalytics>('/analytics/orders', {
        params: {
          ...params,
          compare: 'true',
          basis,
          ...(storeFilter === 'all' ? {} : { storeId: String(storeFilter) }),
        },
      });
      setData(d);
    } catch (e) {
      toast.error(
        e instanceof ApiError ? e.userMessage : 'Failed to load orders analytics',
      );
    } finally {
      setLoading(false);
    }
  }, [params, storeFilter, basis, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const cur = data?.currency ?? null;
  const money = (amt: number) =>
    `${cur ? cur + ' ' : ''}${amt.toLocaleString(undefined, {
      maximumFractionDigits: 0,
    })}`;

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto" data-nkm={isNew ? 'report' : undefined}>
      <div className="mb-4">
        <Link
          href="/orders/fulfillment"
          className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700"
        >
          <ArrowLeft className="w-4 h-4" /> Orders
        </Link>
      </div>

      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <h1 className="text-2xl font-bold text-gray-900">Orders analytics</h1>
        <div className="flex flex-wrap items-center gap-3">
          <SalesBasisToggle />
          {/* Multi-Store: scope the whole board to one store (only when >1). */}
          {stores.length > 1 && (
            <div className="flex flex-wrap bg-white border border-gray-200 rounded-lg overflow-hidden">
              <button
                onClick={() => setStoreFilter('all')}
                className={cn(
                  'px-3 py-1.5 text-sm whitespace-nowrap',
                  storeFilter === 'all'
                    ? 'bg-gray-900 text-white'
                    : 'text-gray-600 hover:bg-gray-50',
                )}
              >
                All stores
              </button>
              {stores.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setStoreFilter(s.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 text-sm whitespace-nowrap',
                    storeFilter === s.id
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-600 hover:bg-gray-50',
                  )}
                >
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    style={{ background: storeColor(s.id).solid }}
                  />
                  {s.label}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap bg-white border border-gray-200 rounded-lg overflow-hidden">
            {PRESETS.map((p) => (
              <button
                key={p.key}
                onClick={() => setPreset(p.key)}
                className={cn(
                  'px-3 py-1.5 text-sm whitespace-nowrap',
                  preset === p.key
                    ? 'bg-green-600 text-white'
                    : 'text-gray-600 hover:bg-gray-50',
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {preset === 'custom' && (
        <div className="flex flex-wrap items-end gap-3 mb-4">
          <label className="text-sm">
            <span className="block text-xs text-gray-500 mb-1">From</span>
            <input
              type="date"
              value={customFrom}
              max={customTo}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
            />
          </label>
          <label className="text-sm">
            <span className="block text-xs text-gray-500 mb-1">To</span>
            <input
              type="date"
              value={customTo}
              min={customFrom}
              onChange={(e) => setCustomTo(e.target.value)}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
            />
          </label>
        </div>
      )}

      {loading && !data ? (
        <div className="p-10 flex justify-center">
          <div className="w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : !data ? (
        <p className="text-sm text-gray-400 py-10 text-center">No data.</p>
      ) : (
        <div className={cn(loading && 'opacity-60 pointer-events-none')}>
          {data.kpis.orders.value === 0 && (
            <div className="mb-4 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-500">
              No orders fall in this period yet. Orders are counted by their order
              date in your timezone
              {preset === 'today' ? ' — today has only just begun.' : '.'}
            </div>
          )}

          {/* Money KPIs — Gross + Net (single definition), breakdown below */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
            <KpiCard
              label="Gross sales"
              help={GROSS_HELP}
              kpi={data.kpis.gross ?? data.kpis.sales}
              fmt={money}
              compareLabel={compareLabel}
            />
            <KpiCard
              label="Net sales"
              help={NET_HELP}
              kpi={data.kpis.net ?? data.kpis.salesActive}
              fmt={money}
              compareLabel={compareLabel}
              tone="green"
            />
            <KpiCard
              label="Delivered value"
              kpi={data.kpis.deliveredAmount}
              fmt={money}
              compareLabel={compareLabel}
              tone="green"
            />
            <KpiCard
              label="Returned value"
              kpi={data.kpis.failedAmount}
              fmt={money}
              compareLabel={compareLabel}
              tone="red"
              invertDelta
            />
          </div>

          {basis === 'ship' && data.salesBreakdown?.basis === 'ship' ? (
            <details className="mb-4 rounded-xl border border-gray-200 bg-white p-4" open>
              <summary className="cursor-pointer text-sm font-semibold text-gray-700">How shipped sales become net</summary>
              <p className="mt-1 text-xs text-gray-500">{SALES_BASIS_HINT.ship}</p>
              <dl className="mt-3 max-w-xl divide-y divide-gray-100 text-sm">
                {[
                  [`Shipped sales (${(data.salesBreakdown.shippedOrders ?? 0).toLocaleString()} orders, before discount)`, (data.salesBreakdown.shippedNet ?? 0) + (data.salesBreakdown.discounts ?? 0), ''],
                  ['− Discounts', data.salesBreakdown.discounts ?? 0, 'text-gray-600'],
                  [`− Returns received (${(data.salesBreakdown.returnsParcels ?? 0).toLocaleString()} parcels)`, data.salesBreakdown.returnsReceived ?? 0, 'text-gray-600'],
                  ['Net sales', (data.kpis.net ?? data.kpis.salesActive).value, 'font-bold text-gray-900'],
                ].map(([label, v, cls]) => (
                  <div key={String(label)} className="flex justify-between gap-4 py-1.5">
                    <dt className={String(cls)}>{label}</dt>
                    <dd className={`tabular-nums ${cls}`}>{money(Number(v))}</dd>
                  </div>
                ))}
              </dl>
              {data.salesBreakdown.rtoRate != null && (
                <p className="mt-2 text-xs text-gray-500">Returns received ÷ orders shipped this period: {data.salesBreakdown.rtoRate}%</p>
              )}
            </details>
          ) : data.salesBreakdown && (
            <details className="mb-4 rounded-xl border border-gray-200 bg-white p-4" open>
              <summary className="cursor-pointer text-sm font-semibold text-gray-700">How Gross becomes Net</summary>
              <SalesBreakdownRows b={data.salesBreakdown} fmt={money} className="mt-3 max-w-xl" />
            </details>
          )}

          {/* Count KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
            <KpiCard
              label="Total orders"
              kpi={data.kpis.orders}
              fmt={(v) => v.toLocaleString()}
              compareLabel={compareLabel}
            />
            <KpiCard
              label="Orders (excl. cancelled/failed)"
              kpi={data.kpis.ordersNet}
              fmt={(v) => v.toLocaleString()}
              compareLabel={compareLabel}
            />
            <KpiCard
              label="Delivered orders"
              kpi={data.kpis.delivered}
              fmt={(v) => v.toLocaleString()}
              compareLabel={compareLabel}
              tone="green"
            />
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <p className="text-sm text-gray-500">Delivery rate</p>
              <p className="text-3xl font-bold text-green-600 mt-2">
                {data.delivery.deliveryRate == null
                  ? '—'
                  : `${data.delivery.deliveryRate}%`}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                {data.delivery.delivered.toLocaleString()} of{' '}
                {data.delivery.shipped.toLocaleString()} shipped
              </p>
            </div>
          </div>

          {/* COD */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <p className="text-sm text-gray-500">COD outstanding</p>
              <p className="text-2xl font-bold text-amber-600 mt-2">
                {money(data.delivery.codOutstanding)}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                delivered, not yet settled by courier
              </p>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <p className="text-sm text-gray-500">COD collected</p>
              <p className="text-2xl font-bold text-gray-900 mt-2">
                {money(data.delivery.codCollected)}
              </p>
              <p className="text-xs text-gray-400 mt-1">settled by courier</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <p className="text-sm text-gray-500">Failed deliveries</p>
              <p className="text-2xl font-bold text-red-600 mt-2">
                {data.delivery.failed.toLocaleString()}
              </p>
              <p className="text-xs text-gray-400 mt-1">parcels in this period</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <p className="text-sm text-gray-500">Shipped</p>
              <p className="text-2xl font-bold text-gray-900 mt-2">
                {data.delivery.shipped.toLocaleString()}
              </p>
              <p className="text-xs text-gray-400 mt-1">parcels booked</p>
            </div>
          </div>

          {/* Trend */}
          <Card title="Gross, net sales & orders">
            {data.trend.length === 0 ? (
              <p className="text-sm text-gray-400 py-6 text-center">
                No orders in this period.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={data.trend} margin={{ left: 8, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                  <XAxis
                    dataKey="bucket"
                    tick={{ fontSize: 10 }}
                    tickFormatter={(b: string) =>
                      data.range.granularity === 'hour' ? b.slice(11) : b.slice(5)
                    }
                  />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 11 }}
                    allowDecimals={false}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 11 }}
                    allowDecimals={false}
                  />
                  <Tooltip
                    formatter={(v: number, name: string) =>
                      name === 'orders' ? v.toLocaleString() : money(v)
                    }
                  />
                  <Bar
                    yAxisId="left"
                    dataKey={(r: TrendRow) => r.gross ?? r.sales}
                    name="Gross sales"
                    fill={isNew ? 'var(--nk-quiet)' : '#94a3b8'}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey={(r: TrendRow) => r.net ?? r.sales}
                    name="Net sales"
                    fill={isNew ? 'var(--nf-go)' : '#16a34a'}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    yAxisId="right"
                    dataKey="orders"
                    name="orders"
                    fill={isNew ? 'var(--nf-ink)' : '#3b82f6'}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Card>

          {/* Multi-Store: per-store split (side by side). Totals reconcile to
              the combined KPIs above. Only for tenants with >1 store. */}
          {data.multiStore && data.storeSplit && data.storeSplit.length > 0 && (
            <Card title="By store" className="mt-4">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-500 border-b border-gray-200">
                      <th className="py-2 pr-2">Store</th>
                      <th className="py-2 px-2 text-right">Orders</th>
                      <th className="py-2 px-2 text-right">Net sales</th>
                      <th className="py-2 px-2 text-right">Delivered</th>
                      <th className="py-2 px-2 text-right">Delivery rate</th>
                      <th className="py-2 pl-2 text-right">COD due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const maxSales = Math.max(
                        1,
                        ...data.storeSplit.map((s) => s.net ?? s.sales),
                      );
                      return data.storeSplit.map((s) => (
                        <tr
                          key={s.storeId}
                          className="border-b border-gray-100 last:border-0"
                        >
                          <td className="py-2 pr-2">
                            <StorePill storeId={s.storeId} label={s.label} />
                          </td>
                          <td className="py-2 px-2 text-right font-medium text-gray-800 tabular-nums">
                            {s.orders.toLocaleString()}
                          </td>
                          <td className="py-2 px-2 text-right text-gray-800 tabular-nums">
                            <div title={s.gross != null ? `Gross ${money(s.gross)}` : undefined}>{money(s.net ?? s.sales)}</div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.round(((s.net ?? s.sales) / maxSales) * 100)}%`,
                                  background: storeColor(s.storeId).solid,
                                }}
                              />
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right text-green-700 tabular-nums">
                            {s.delivered.toLocaleString()}
                          </td>
                          <td className="py-2 px-2 text-right text-gray-700 tabular-nums">
                            {s.deliveryRate == null ? '—' : `${s.deliveryRate}%`}
                          </td>
                          <td className="py-2 pl-2 text-right text-gray-700 tabular-nums">
                            {money(s.codOutstanding)}
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
            {/* By courier */}
            <Card title="By courier">
              {data.byCourier.length === 0 ? (
                <p className="text-sm text-gray-400 py-6 text-center">
                  No shipments in this period.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-gray-500 border-b border-gray-200">
                        <th className="py-2 pr-2">Courier</th>
                        <th className="py-2 px-2 text-right">Delivered</th>
                        <th className="py-2 px-2 text-right">Failed</th>
                        <th className="py-2 px-2 text-right">In transit</th>
                        <th className="py-2 pl-2 text-right">COD due</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.byCourier.map((c) => (
                        <tr
                          key={c.courier}
                          className="border-b border-gray-100 last:border-0"
                        >
                          <td className="py-2 pr-2 font-medium text-gray-800">
                            {c.courierName}
                          </td>
                          <td className="py-2 px-2 text-right text-green-700">
                            {c.delivered.toLocaleString()}
                          </td>
                          <td className="py-2 px-2 text-right text-red-600">
                            {c.failed.toLocaleString()}
                          </td>
                          <td className="py-2 px-2 text-right text-gray-600">
                            {c.inTransit.toLocaleString()}
                          </td>
                          <td className="py-2 pl-2 text-right text-gray-700">
                            {money(c.codOutstanding)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* By agent */}
            <Card title="Orders created by agents">
              {data.byAgent.length === 0 ? (
                <p className="text-sm text-gray-400 py-6 text-center">
                  No agent-created orders in this period.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-gray-500 border-b border-gray-200">
                        <th className="py-2 pr-2">Agent</th>
                        <th className="py-2 px-2 text-right">Orders</th>
                        <th className="py-2 pl-2 text-right" title="Net sales of the orders the agent created (after discounts, minus cancelled and returned)">Net sales</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.byAgent.map((a) => (
                        <tr
                          key={a.userId}
                          className="border-b border-gray-100 last:border-0"
                        >
                          <td className="py-2 pr-2 font-medium text-gray-800">
                            {a.name}
                          </td>
                          <td className="py-2 px-2 text-right">
                            {a.orders.toLocaleString()}
                          </td>
                          <td className="py-2 pl-2 text-right text-gray-700">
                            {a.amount > 0
                              ? `${a.currency ? a.currency + ' ' : ''}${a.amount.toLocaleString(
                                  undefined,
                                  { maximumFractionDigits: 0 },
                                )}`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="text-xs text-gray-400 mt-3">
                    Net sales = after discounts, minus cancelled and returned orders, from the live order record.
                  </p>
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiCard({
  label,
  kpi,
  fmt,
  compareLabel,
  tone,
  invertDelta,
  help,
}: {
  help?: string;
  label: string;
  kpi: Kpi;
  fmt: (v: number) => string;
  compareLabel: string;
  tone?: 'green' | 'red';
  invertDelta?: boolean;
}) {
  const valueColor =
    tone === 'green'
      ? 'text-green-600'
      : tone === 'red'
        ? 'text-red-600'
        : 'text-gray-900';
  return (
    <div className="enter bg-white border border-gray-200 rounded-xl p-5" title={help}>
      <p className="text-sm text-gray-500">{label}</p>
      <p className={cn('text-2xl font-bold mt-2', valueColor)}>
        <CountUp value={fmt(kpi.value)} />
      </p>
      <Delta
        deltaPct={kpi.deltaPct}
        prev={kpi.prev}
        fmt={fmt}
        compareLabel={compareLabel}
        invert={invertDelta}
      />
    </div>
  );
}

function Delta({
  deltaPct,
  prev,
  fmt,
  compareLabel,
  invert,
}: {
  deltaPct: number | null;
  prev: number | null;
  fmt: (v: number) => string;
  compareLabel: string;
  invert?: boolean;
}) {
  if (deltaPct == null) {
    return (
      <p className="text-xs text-gray-400 mt-1">
        {prev != null ? `${compareLabel} ${fmt(prev)}` : compareLabel}
      </p>
    );
  }
  const up = deltaPct >= 0;
  // For "bad" metrics (failed amount), an increase is red, a decrease green.
  const good = invert ? !up : up;
  const color = deltaPct === 0 ? 'text-gray-400' : good ? 'text-green-600' : 'text-red-600';
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <div className={cn('flex flex-wrap items-center gap-1 mt-1 text-xs', color)}>
      <Icon className="w-3.5 h-3.5" />
      <span className="font-medium">
        {up ? '+' : ''}
        {deltaPct}%
      </span>
      <span className="text-gray-400">
        {compareLabel}
        {prev != null ? ` (${fmt(prev)})` : ''}
      </span>
    </div>
  );
}

function Card({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('bg-white border border-gray-200 rounded-xl p-5', className)}>
      <h3 className="text-sm font-semibold text-gray-700 mb-4">{title}</h3>
      {children}
    </div>
  );
}
