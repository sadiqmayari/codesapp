'use client';
import { SkeletonRows } from '@/components/ui/skeleton';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTenantCouriers } from '@/lib/use-tenant-couriers';
import {
  Loader2,
  RefreshCw,
  Truck,
  Copy,
  Store,
  AlertTriangle,
  FileText,
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Download,
  Eye,
  Pencil,
  Archive,
  ArchiveRestore,
  Wallet,
  Check,
  ExternalLink,
  MapPinOff,
  Package,
  Landmark,
  CreditCard,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronDown,
  Ban,
  Trash2,
  Upload,
  X,
  ScanLine,
  BarChart3,
  Users,
  RotateCcw,
  Lock,
  ListChecks,
  ArrowDownUp,
  Rows3,
  Send,
  Phone,
  PhoneOff,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { EditItemsModal } from '@/components/orders/edit-items-modal';
import CreateOrderModal from '@/components/inbox/create-order-modal';
import OrderTrackingModal from '@/components/inbox/order-tracking-modal';
import type { ContactOrder } from '@/lib/contact-orders';
import { InvoiceImportPanel } from '@/components/orders/invoice-import-panel';
import { CourierPaymentsBoard } from '@/components/orders/courier-payments-board';
import { ReplacementsBoard } from '@/components/couriers/replacements-board';
import { ImportLoadsheet } from '@/components/couriers/import-loadsheet';
import { CourierInvoiceModal } from '@/components/orders/courier-invoice-modal';
import { CourierInvoiceViewModal } from '@/components/orders/courier-invoice-view-modal';
import { PayfastSettlementModal } from '@/components/orders/payfast-settlement-modal';
import { PayfastStatementViewModal } from '@/components/orders/payfast-statement-view-modal';
import {
  listPayfastSettlements,
  payfastStatementPdf,
  deletePayfastSettlement,
  type PayfastSettlement,
} from '@/lib/payfast';
import { OrderNameButton, OrderDetailDrawer } from '@/components/orders/order-detail-view';
import { RowMenu, type RowMenuItem } from '@/components/orders/board/row-menu';
import { EmptyState, NoResults } from '@/components/ui/empty-state';
import { ItemsPopover, CustomerPopover } from '@/components/orders/queue-popovers';
import { OrdersKpiStrip } from '@/components/orders/orders-kpi-strip';
import ScanToFind from '@/components/orders/scan-to-find';
import { OrdersHeaderActions } from '@/components/orders/board/header-slot';
import {
  PipelineLanes,
  StatusChips,
  FilterChip,
  PeriodChip,
  ShortcutsHint,
} from '@/components/orders/board/toolbar';
import SavedViews from '@/components/orders/saved-views';
import { EditAddressModal } from '@/components/orders/edit-address-modal';
import { logOrderContact } from '@/lib/agents-report';
import { ApiError, apiFetch } from '@/lib/api';
import { StorePill } from '@/components/store-pill';
import { fmtDate, fmtDateTime, fmtTime, cn } from '@/lib/utils';
import { useToast } from '@/components/toast';
import { useAuth } from '@/context/auth-context';
import { useSocket } from '@/context/socket-context';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { FloatingAtRect } from '@/components/ui/popover';
import { Modal, ConfirmDialog } from '@/components/ui/modal';
import { PeriodSelect } from '@/components/orders/period-select';
import { periodRange, PeriodKey, PERIOD_OPTIONS } from '@/lib/date-period';
import {
  loadsheetStaging,
  listShipments,
  listLoadsheets,
  generateLoadsheet,
  revertAddressIssue,
  resolveAddressIssue,
  markShipmentReceived,
  sendShipperAdvice,
  bulkShipperAdvice,
  cancelBooking,
  generateLabels,
  downloadSlips,
  loadsheetPicklist,
  combinedPicklist,
  loadsheetFetchPdf,
  retryLoadsheet,
  deleteLoadsheet,
  loadsheetDispatchList,
  loadsheetSlips,
  rebuildManifest,
  generateLoadsheetsForSelection,
  loadsheetReadiness,
  bookShipment,
  fulfillmentLaneCounts,
  listFulfillmentQueue,
  importShopifyOrders,
  reconcileShopifyOrders,
  bulkBookShipments,
  bookingProgress,
  bulkCancelShipments,
  bulkCancelProgress,
  listCourierInvoices,
  setCourierInvoiceErpPosted,
  deleteCourierInvoice,
  createMonthlyRollup,
  type CourierInvoice,
  type BulkCancelMode,
  type BookingProgressRow,
  getCourierPerformance,
  getCourierPerformanceParcels,
  getCourierPendingPayments,
  stampZeroValueDelivered,
  getCourierShortfalls,
  resolveShortfall,
  listPendingPayments,
  settlePayments,
  getPrepaidPayments,
  listPrepaidPayments,
  reconcileCardPayments,
  getQueueIds,
  listFulfillmentQueueByGids,
  archiveOrders,
  markOrderConfirmed,
  markOrderNoResponse,
  markWrongAddress,
  resendConfirmation,
  bulkReceiveShipments,
  syncCourierStatuses,
  getTrackingHistory,
  COURIER_TYPES,
  COURIER_LABELS,
  type TrackingCheckpoint,
  STATUS_LABELS,
  type Shipment,
  type ShipmentStatus,
  type CourierType,
  type LoadsheetBatch,
  type QueueOrder,
  type StagingSummary,
  type ReceivableAging,
  type ShortfallsResult,
  type CourierShortfall,
  type ShortfallResolution,
  type QueueStatusFilter,
  type QueueSort,
  type LaneCounts,
  type CourierPerformance,
  type CourierPerfCity,
  type CourierPerfRow,
  type CourierPerfParcel,
  type CourierPerfBucket,
  type PendingPaymentsSummary,
  type PendingPaymentRow,
  type PrepaidPaymentsSummary,
  type PrepaidPaymentRow,
} from '@/lib/couriers';
import { useDesign } from '@/lib/design';
import { StoreFilterSelect, useStoreFilter } from '@/components/orders/store-filter';
import { CourierPerfNew } from '@/components/new/orders/courier-perf-new';

// Courier performance panel + drill-down, moved out of orders/fulfillment/page.tsx
// (move only, no behaviour change).

// ── Courier performance (aggregation over the shipments lifecycle) ──

const PERF_RANGES: Array<[string, number]> = [
  ['7 days', 7],
  ['30 days', 30],
  ['90 days', 90],
];

function pct(v: number | null): string {
  return v == null ? '—' : `${Math.round(v * 100)}%`;
}

// Colour a metric by how good it is. Higher-is-better for delivery; lower for
// returns/fails/lead time. Returns a { text, bar } class pair.
function perfTone(kind: 'delivery' | 'return' | 'fail' | 'speed', v: number | null) {
  if (v == null) return { text: 'text-gray-400', bar: 'bg-gray-300' };
  if (kind === 'delivery') {
    if (v >= 0.92) return { text: 'text-green-700', bar: 'bg-green-600' };
    if (v >= 0.85) return { text: 'text-amber-700', bar: 'bg-amber-500' };
    return { text: 'text-rose-700', bar: 'bg-rose-500' };
  }
  if (kind === 'return') {
    // Physically-returned rate (received back ÷ total handed over) — a subset of
    // all failures, so it runs lower than the fail rate.
    if (v <= 0.05) return { text: 'text-green-700', bar: 'bg-green-600' };
    if (v <= 0.12) return { text: 'text-amber-700', bar: 'bg-amber-500' };
    return { text: 'text-rose-700', bar: 'bg-rose-500' };
  }
  if (kind === 'fail') {
    if (v <= 0.05) return { text: 'text-green-700', bar: 'bg-green-600' };
    if (v <= 0.1) return { text: 'text-amber-700', bar: 'bg-amber-500' };
    return { text: 'text-rose-700', bar: 'bg-rose-500' };
  }
  // speed: days, lower better (v is days)
  if (v <= 4) return { text: 'text-sky-700', bar: 'bg-sky-500' };
  if (v <= 5.5) return { text: 'text-amber-700', bar: 'bg-amber-500' };
  return { text: 'text-rose-700', bar: 'bg-rose-500' };
}

/**
 * Routing opportunities: cities where the courier you use MOST has a materially
 * lower delivery rate than a better courier that also has enough volume there.
 * Computed entirely from the city breakdown the performance query already
 * returns — the whole point of measuring couriers is to route better, so this
 * turns the numbers into the specific swap to make.
 */
export interface RoutingOpportunity {
  city: string;
  fromCourier: string;
  fromRate: number;
  fromVolume: number;
  toCourier: string;
  toRate: number;
  gap: number;
  avoidable: number; // rough parcels/window the gap costs
}

function findRoutingOpportunities(
  cities: CourierPerfCity[],
): RoutingOpportunity[] {
  const MIN_VOL = 15; // enough shipments for a rate to be trustworthy
  const MIN_GAP = 0.05; // at least 5 delivery points to be worth switching
  const ops: RoutingOpportunity[] = [];
  for (const city of cities) {
    const eligible = city.couriers.filter(
      (c) => c.deliveryRate != null && c.delivered + c.returned + c.failed >= MIN_VOL,
    );
    if (eligible.length < 2) continue;
    // The courier carrying the most volume here = the current de-facto default.
    const current = eligible.slice().sort((a, b) => b.total - a.total)[0];
    const best = eligible
      .slice()
      .sort((a, b) => (b.deliveryRate ?? 0) - (a.deliveryRate ?? 0))[0];
    if (best.courier === current.courier) continue;
    const gap = (best.deliveryRate ?? 0) - (current.deliveryRate ?? 0);
    if (gap < MIN_GAP) continue;
    ops.push({
      city: city.city,
      fromCourier: current.courier,
      fromRate: current.deliveryRate ?? 0,
      fromVolume: current.total,
      toCourier: best.courier,
      toRate: best.deliveryRate ?? 0,
      gap,
      avoidable: Math.round(current.total * gap),
    });
  }
  // Biggest avoidable loss first — that's where a routing change pays most.
  return ops.sort((a, b) => b.avoidable - a.avoidable).slice(0, 8);
}

export function CourierPerformancePanel({ toast }: { toast: ReturnType<typeof useToast> }) {
  const storeFilter = useStoreFilter();
  const { storeId } = storeFilter;
  const design = useDesign();
  const [data, setData] = useState<CourierPerformance | null>(null);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(30);
  const [cityQuery, setCityQuery] = useState('');
  // Bumped by the Refresh button — re-runs the fetch even when the range is
  // unchanged (clicking the active range wouldn't otherwise refetch).
  const [reloadKey, setReloadKey] = useState(0);
  // Scorecard cell drill-down (received / in-return / delivered parcels).
  const [drill, setDrill] = useState<{
    courierType: string;
    courierName: string;
    bucket: CourierPerfBucket;
  } | null>(null);
  const fromIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    getCourierPerformance({ from, store: storeId })
      .then((d) => !cancelled && setData(d))
      .catch((e) => {
        if (!cancelled) {
          toast.error(e instanceof ApiError ? e.userMessage : 'Failed to load performance');
          setData({ couriers: [], cities: [] });
        }
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [days, reloadKey, storeId, toast]);

  // Rank couriers: delivery rate first, speed as the tie-break. This is the
  // order the scorecard shows, so "best overall" is unambiguous.
  const ranked = (data?.couriers ?? [])
    .slice()
    .sort((a, b) => {
      const dr = (b.deliveryRate ?? 0) - (a.deliveryRate ?? 0);
      if (Math.abs(dr) > 0.005) return dr;
      return (a.avgLeadDays ?? 99) - (b.avgLeadDays ?? 99);
    });

  // Best-in-class per metric (across couriers with data), for highlighting.
  const withData = ranked.filter((c) => c.deliveryRate != null);
  const bestDelivery = Math.max(...withData.map((c) => c.deliveryRate ?? 0), 0);
  const bestSpeed = Math.min(
    ...withData.filter((c) => c.avgLeadDays != null).map((c) => c.avgLeadDays as number),
    99,
  );
  const maxLead = Math.max(
    ...withData.filter((c) => c.avgLeadDays != null).map((c) => c.avgLeadDays as number),
    1,
  );

  const opportunities = findRoutingOpportunities(data?.cities ?? []);

  const q = cityQuery.trim().toLowerCase();
  const visibleCities = data
    ? q
      ? data.cities.filter((c) => c.city.toLowerCase().includes(q))
      : data.cities.slice(0, 60)
    : [];

  const failRate = (c: CourierPerfRow) => c.failRate;

  const drillModal = drill ? (
    <CourierParcelsModal
      courierType={drill.courierType}
      courierName={drill.courierName}
      bucket={drill.bucket}
      from={fromIso}
      storeId={storeId}
      onClose={() => setDrill(null)}
      toast={toast}
    />
  ) : null;

  if (design === 'new') {
    return (
      <>
        {drillModal}
        <CourierPerfNew
          data={data}
          ranked={ranked}
          loading={loading}
          days={days}
          setDays={setDays}
          onRefresh={() => setReloadKey((k) => k + 1)}
          storeSelect={<StoreFilterSelect {...storeFilter} />}
          opportunities={opportunities}
          cities={visibleCities}
          cityQuery={cityQuery}
          setCityQuery={setCityQuery}
          onDrill={(c, bucket) => setDrill({ courierType: c.courierType, courierName: c.courier, bucket })}
        />
      </>
    );
  }

  return (
    <div className="space-y-5">
      {drillModal}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600">
          Delivery performance by courier — orders placed in the window, from
          courier tracking (covers every order).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <StoreFilterSelect {...storeFilter} />
          <div className="flex overflow-hidden rounded-lg border border-line bg-surface">
            {PERF_RANGES.map(([label, d]) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={cn(
                  'px-3 py-1 text-xs',
                  days === d ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-sunken',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            onClick={() => setReloadKey((k) => k + 1)}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-gray-600 hover:bg-sunken disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-muted">
          <Loader2 className="animate-spin" size={22} />
        </div>
      ) : !data || withData.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center text-sm text-muted">
          No delivery data in this window yet. It builds up as couriers send
          tracking updates for your parcels.
        </div>
      ) : (
        <>
          {/* ── Ranked scorecard ─────────────────────────────────────── */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
              Courier scorecard — ranked by delivery rate
            </p>
            <div className="overflow-hidden rounded-xl border border-line bg-surface">
              {/* desktop header */}
              <div className="hidden grid-cols-[190px_1fr] border-b border-line bg-sunken text-[10.5px] font-semibold uppercase tracking-wide text-muted sm:grid">
                <span className="px-4 py-2.5">Courier</span>
                <div className="grid grid-cols-3">
                  <span className="border-l border-line px-3 py-2.5">Delivery rate</span>
                  <span className="border-l border-line px-3 py-2.5">Speed</span>
                  <span className="border-l border-line px-3 py-2.5">Fail / RTO rate</span>
                </div>
              </div>
              {ranked.map((c, i) => {
                const isBestOverall = i === 0 && withData.length > 1;
                const fr = failRate(c);
                const dTone = perfTone('delivery', c.deliveryRate);
                const fTone = perfTone('fail', fr);
                const sTone = perfTone('speed', c.avgLeadDays);
                const isFastest =
                  c.avgLeadDays != null && Math.abs(c.avgLeadDays - bestSpeed) < 0.05;
                const isBestDeliv =
                  c.deliveryRate != null && Math.abs(c.deliveryRate - bestDelivery) < 0.005;
                return (
                  <div
                    key={c.courier}
                    className="grid grid-cols-1 border-b border-line last:border-b-0 sm:grid-cols-[190px_1fr]"
                  >
                    <div className="flex items-center gap-2.5 border-b border-line px-4 py-3 sm:border-b-0 sm:border-r">
                      <span className="w-4 shrink-0 text-center font-bold text-muted">
                        {i + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-ink">
                          {c.courier}
                        </span>
                        <span className="block text-xs text-muted">
                          {c.total.toLocaleString()} orders
                        </span>
                      </span>
                      {isBestOverall && (
                        <span className="ml-auto rounded-full bg-green-50 px-2 py-0.5 text-xs font-bold text-green-700">
                          Best overall
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3">
                      <ScoreCell
                        num={pct(c.deliveryRate)}
                        tone={dTone}
                        width={(c.deliveryRate ?? 0) * 100}
                        cap={`${c.delivered.toLocaleString()} delivered`}
                        best={isBestDeliv}
                        onCap={
                          c.delivered > 0
                            ? () =>
                                setDrill({
                                  courierType: c.courierType,
                                  courierName: c.courier,
                                  bucket: 'delivered',
                                })
                            : undefined
                        }
                      />
                      <ScoreCell
                        num={c.avgLeadDays == null ? '—' : `${c.avgLeadDays.toFixed(1)}d`}
                        tone={sTone}
                        width={c.avgLeadDays == null ? 0 : (1 - (c.avgLeadDays - 2) / (maxLead - 1)) * 100}
                        cap={isFastest ? 'fastest' : 'order → delivery'}
                        best={isFastest}
                      />
                      <FailCell
                        rate={fr}
                        tone={fTone}
                        failed={c.failed}
                        received={c.returnedReceived}
                        onDrill={(bucket) =>
                          setDrill({
                            courierType: c.courierType,
                            courierName: c.courier,
                            bucket,
                          })
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-muted">
              Rates are over resolved parcels (delivered + failed); in-progress
              excluded. Fail / RTO = every parcel that didn&rsquo;t deliver; its
              bar is split into the portion physically received back (solid —
              counted even once cancelled &amp; archived) and the portion still
              in return (faded). Speed = average order-to-delivery.
            </p>
          </div>

          {/* ── Routing opportunities ────────────────────────────────── */}
          {opportunities.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                Routing opportunities — where a better courier is available
              </p>
              <div className="space-y-2">
                {opportunities.map((o) => {
                  const hot = o.gap >= 0.08;
                  return (
                    <div
                      key={o.city}
                      className={cn(
                        'flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-surface px-4 py-3',
                        hot ? 'border-l-[3px] border-l-rose-500' : 'border-l-[3px] border-l-amber-500',
                      )}
                    >
                      <span className="min-w-[100px] font-semibold text-ink">
                        {o.city}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                          {o.fromCourier} {pct(o.fromRate)}
                        </span>
                        <span className="text-muted">→</span>
                        <span className="inline-flex items-center rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-green-700">
                          {o.toCourier} {pct(o.toRate)}
                        </span>
                      </span>
                      <span className="flex-1" />
                      <span className="text-right text-xs text-gray-600">
                        <span className="text-sm font-bold text-rose-600">
                          ~{o.avoidable.toLocaleString()}
                        </span>{' '}
                        avoidable · {o.fromVolume.toLocaleString()} on {o.fromCourier}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="mt-1.5 text-xs text-muted">
                The courier carrying the most volume in a city, where another
                courier with ≥15 parcels delivers at least 5 points better. Change
                the default in Settings → Courier · city mapping.
              </p>
            </div>
          )}

          {/* ── Best courier by city ─────────────────────────────────── */}
          {data.cities.length > 0 && (
            <div>
              <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Best courier by city
                </p>
                <div className="relative w-full sm:w-64">
                  <Search
                    size={14}
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
                  />
                  <input
                    value={cityQuery}
                    onChange={(e) => setCityQuery(e.target.value)}
                    placeholder="Search any city…"
                    className="w-full rounded-lg border border-line py-1.5 pl-8 pr-3 text-xs focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500"
                  />
                </div>
              </div>

              {/* Phone: city cards. */}
              <div className="space-y-2 sm:hidden">
                {visibleCities.length === 0 ? (
                  <p className="rounded-xl border border-line bg-surface p-6 text-center text-xs text-muted">
                    No city matches &ldquo;{cityQuery.trim()}&rdquo; in this window.
                  </p>
                ) : (
                  visibleCities.map((city) => (
                    <div key={city.city} className="enter rounded-xl border border-line bg-surface p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-ink">{city.city}</span>
                        <span className="text-xs text-muted">
                          {city.total.toLocaleString()} shipments
                        </span>
                      </div>
                      <CityCourierChips city={city} />
                    </div>
                  ))
                )}
              </div>

              {/* Desktop: city table. */}
              <div className="hidden overflow-hidden rounded-xl border border-line bg-surface sm:block">
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="bg-sunken text-left text-xs text-muted">
                      <tr>
                        <th className="px-4 py-2 font-medium">City</th>
                        <th className="px-4 py-2 text-right font-medium">Shipments</th>
                        <th className="px-4 py-2 font-medium">By courier (delivery rate)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {visibleCities.length === 0 && (
                        <tr>
                          <td colSpan={3} className="px-4 py-8 text-center text-xs text-muted">
                            No city matches &ldquo;{cityQuery.trim()}&rdquo; in this window.
                          </td>
                        </tr>
                      )}
                      {visibleCities.map((city) => (
                        <tr key={city.city} className="hover:bg-sunken">
                          <td className="px-4 py-2 font-medium text-ink">
                            {city.city}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums text-muted">
                            {city.total.toLocaleString()}
                          </td>
                          <td className="px-4 py-2">
                            <CityCourierChips city={city} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              {!q && data.cities.length > 60 && (
                <p className="mt-1.5 text-xs text-muted">
                  Showing the 60 busiest cities. Search to find any other.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// One metric cell in the scorecard: number, a proportion bar, a caption.
const PERF_BUCKET_LABEL: Record<CourierPerfBucket, string> = {
  received: 'Received back',
  in_return: 'In return',
  delivered: 'Delivered',
};

// Drill-down list behind a courier scorecard cell: the actual parcels in the
// clicked bucket (received / in-return / delivered) for one courier.
function CourierParcelsModal({
  courierType,
  courierName,
  bucket,
  from,
  storeId,
  onClose,
  toast,
}: {
  courierType: string;
  courierName: string;
  bucket: CourierPerfBucket;
  from: string;
  storeId: number | null;
  onClose: () => void;
  toast: ReturnType<typeof useToast>;
}) {
  const [rows, setRows] = useState<CourierPerfParcel[] | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number | 'all'>(50);

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    setPage(1);
    getCourierPerformanceParcels({ courier: courierType, bucket, from, store: storeId })
      .then((r) => !cancelled && setRows(r))
      .catch((e) => {
        if (!cancelled) {
          toast.error(e instanceof ApiError ? e.userMessage : 'Failed to load parcels');
          setRows([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [courierType, bucket, from, storeId, toast]);

  const fmtAmt = (p: CourierPerfParcel) =>
    p.amount == null ? '—' : `${p.currency || 'PKR'} ${Math.round(p.amount).toLocaleString()}`;

  const total = rows?.length ?? 0;
  const lastPage = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(total / pageSize));
  // All parcels are already loaded (the backend returns the full bucket in one
  // call, capped at 1000), so paging/export are pure client-side slicing.
  const pageRows =
    rows == null
      ? []
      : pageSize === 'all'
        ? rows
        : rows.slice((page - 1) * pageSize, page * pageSize);

  // Export EVERY loaded parcel (not just the visible page) to CSV.
  const exportRows = () => {
    if (!rows || !rows.length) return;
    const head =
      'Order,Tracking,Status,Customer,City,ReceivedAt,DeliveredAt,Amount,Currency\n';
    const body = rows
      .map((p) =>
        [
          p.orderName ?? '',
          p.tracking ?? '',
          p.status ?? '',
          p.customerName ?? '',
          p.city ?? '',
          p.receivedAt ? fmtDate(p.receivedAt) : '',
          p.deliveredAt ? fmtDate(p.deliveredAt) : '',
          p.amount ?? '',
          p.currency ?? '',
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(','),
      )
      .join('\n');
    const url = URL.createObjectURL(
      new Blob([head + body], { type: 'text/csv;charset=utf-8;' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `${courierType}-${bucket}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`${courierName} · ${PERF_BUCKET_LABEL[bucket]}`}
    >
      <div className="overflow-auto">
        {rows == null ? (
          <div className="flex items-center justify-center py-12 text-muted">
            <Loader2 className="animate-spin" size={20} />
          </div>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">No parcels in this bucket.</p>
        ) : (
          <>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted">{total.toLocaleString()} parcels</p>
              <button
                onClick={exportRows}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-300 bg-surface px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-sunken"
              >
                <Download size={14} /> Export CSV
              </button>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-surface text-[10.5px] uppercase tracking-wide text-muted">
                <tr className="border-b border-line">
                  <th className="py-2 pr-3 font-semibold">Order</th>
                  <th className="py-2 pr-3 font-semibold">Tracking</th>
                  <th className="py-2 pr-3 font-semibold">Customer</th>
                  <th className="py-2 pr-3 font-semibold">City</th>
                  <th className="py-2 pr-0 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((p, idx) => (
                  <tr key={`${p.orderName}-${idx}`} className="border-b border-gray-50 align-top">
                    <td className="py-2 pr-3">
                      <Link
                        href={`/orders/${encodeURIComponent(p.orderName.replace(/^#/, ''))}`}
                        className="font-medium text-blue-600 hover:underline"
                      >
                        {p.orderName || '—'}
                      </Link>
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-gray-600">{p.tracking || '—'}</td>
                    <td className="py-2 pr-3 text-gray-700">{p.customerName || '—'}</td>
                    <td className="py-2 pr-3 text-gray-600">{p.city || '—'}</td>
                    <td className="py-2 pr-0 text-right tabular-nums text-gray-700">{fmtAmt(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
              <div className="flex items-center gap-2">
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPage(1);
                    setPageSize(e.target.value === 'all' ? 'all' : Number(e.target.value));
                  }}
                  className="rounded-lg border border-line px-2 py-1 text-sm"
                >
                  {[25, 50, 100, 200].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                  <option value="all">All</option>
                </select>
                <span className="text-xs text-muted">
                  {pageSize === 'all'
                    ? `${total.toLocaleString()} of ${total.toLocaleString()}`
                    : `${(total === 0 ? 0 : (page - 1) * pageSize + 1).toLocaleString()}–${Math.min(
                        page * pageSize,
                        total,
                      ).toLocaleString()} of ${total.toLocaleString()}`}
                </span>
              </div>
              {pageSize !== 'all' && total > pageSize && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                    className="rounded-lg border border-line p-1.5 disabled:opacity-40"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="text-xs">
                    Page {page} of {lastPage}
                  </span>
                  <button
                    onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
                    disabled={page >= lastPage}
                    className="rounded-lg border border-line p-1.5 disabled:opacity-40"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function ScoreCell({
  num,
  tone,
  width,
  cap,
  best,
  onCap,
}: {
  num: string;
  tone: { text: string; bar: string };
  width: number;
  cap: string;
  best?: boolean;
  /** When set, the caption becomes a button that opens the parcel drill-down. */
  onCap?: () => void;
}) {
  return (
    <div className="flex flex-col justify-center gap-1.5 border-l border-line px-3 py-3 first:border-l-0 sm:first:border-l">
      <span className="flex items-baseline gap-1.5">
        <span className={cn('text-base font-bold tabular-nums', tone.text)}>
          {num}
        </span>
        {best && (
          <span className="rounded bg-green-50 px-1 text-[9px] font-bold uppercase tracking-wide text-green-700">
            best
          </span>
        )}
      </span>
      <span className="h-1 overflow-hidden rounded-full bg-gray-100">
        <span
          className={cn('block h-full rounded-full', tone.bar)}
          style={{ width: `${Math.max(2, Math.min(100, width))}%` }}
        />
      </span>
      {onCap ? (
        <button
          type="button"
          onClick={onCap}
          className="self-start text-[10.5px] text-blue-600 underline decoration-dotted underline-offset-2 hover:text-blue-700"
        >
          {cap}
        </button>
      ) : (
        <span className="text-[10.5px] text-muted">{cap}</span>
      )}
    </div>
  );
}

// The Fail / RTO cell: a single failure rate whose bar is split into the
// physically-RETURNED slice (solid) and the still-out slice (faded), so
// "received back" reads as a part of failures rather than a rival metric.
function FailCell({
  rate,
  tone,
  failed,
  received,
  onDrill,
}: {
  rate: number | null;
  tone: { text: string; bar: string };
  failed: number;
  received: number;
  /** Opens the parcel drill-down for the clicked bucket. */
  onDrill?: (bucket: CourierPerfBucket) => void;
}) {
  const stillOut = Math.max(0, failed - received);
  // Total filled width represents the fail rate (same *4 visual scaling as
  // before); split proportionally between received and still-out.
  const filled = Math.min(100, (rate ?? 0) * 100 * 4);
  const recvW = failed > 0 ? filled * (received / failed) : 0;
  const outW = failed > 0 ? filled * (stillOut / failed) : 0;
  return (
    <div className="flex flex-col justify-center gap-1.5 border-l border-line px-3 py-3 first:border-l-0 sm:first:border-l">
      <span className={cn('text-base font-bold tabular-nums', tone.text)}>
        {pct(rate)}
      </span>
      <span className="flex h-1 overflow-hidden rounded-full bg-gray-100">
        {received > 0 && (
          <span
            className={cn('block h-full', tone.bar)}
            style={{ width: `${Math.max(2, recvW)}%` }}
            title={`${received} received back`}
          />
        )}
        {stillOut > 0 && (
          <span
            className={cn('block h-full opacity-40', tone.bar)}
            style={{ width: `${Math.max(2, outW)}%` }}
            title={`${stillOut} still in return`}
          />
        )}
      </span>
      <span className="text-[10.5px] text-muted">
        {failed.toLocaleString()} failed
        {failed > 0 && (
          <>
            {' — '}
            {received > 0 && onDrill ? (
              <button
                type="button"
                onClick={() => onDrill('received')}
                className="text-blue-600 underline decoration-dotted underline-offset-2 hover:text-blue-700"
              >
                {received.toLocaleString()} received
              </button>
            ) : (
              <span className="text-muted">{received.toLocaleString()} received</span>
            )}
            {', '}
            {stillOut > 0 && onDrill ? (
              <button
                type="button"
                onClick={() => onDrill('in_return')}
                className="text-blue-600 underline decoration-dotted underline-offset-2 hover:text-blue-700"
              >
                {stillOut.toLocaleString()} in return
              </button>
            ) : (
              `${stillOut.toLocaleString()} in return`
            )}
          </>
        )}
      </span>
    </div>
  );
}

// The per-courier delivery-rate chips for a city — best marked green, the
// highest-volume laggard marked rose when it's clearly beatable.
function CityCourierChips({ city }: { city: CourierPerfCity }) {
  const eligible = city.couriers.filter(
    (c) => c.deliveryRate != null && c.delivered + c.returned + c.failed >= 3,
  );
  const best = eligible.slice().sort((a, b) => (b.deliveryRate ?? 0) - (a.deliveryRate ?? 0))[0];
  const current = eligible.slice().sort((a, b) => b.total - a.total)[0];
  const worstIsCurrent =
    best && current && best.courier !== current.courier &&
    (best.deliveryRate ?? 0) - (current.deliveryRate ?? 0) >= 0.05;
  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      {city.couriers
        .slice()
        .sort((a, b) => b.total - a.total)
        .map((c) => {
          const isBest = best && c.courier === best.courier;
          const isLaggard = worstIsCurrent && current && c.courier === current.courier;
          return (
            <span
              key={c.courier}
              className={cn(
                'rounded-full px-2 py-0.5 text-xs',
                isBest
                  ? 'bg-green-100 font-medium text-green-800'
                  : isLaggard
                    ? 'bg-rose-50 text-rose-700'
                    : 'bg-gray-100 text-gray-600',
              )}
              title={`${c.delivered} delivered / ${c.returned} returned / ${c.failed} failed of ${c.total}`}
            >
              {c.courier} {pct(c.deliveryRate)}
            </span>
          );
        })}
    </div>
  );
}
