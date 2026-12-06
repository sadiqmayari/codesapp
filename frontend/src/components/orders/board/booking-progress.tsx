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
import { celebrate } from '@/components/motion/celebrate';

// Booking / bulk-cancel progress UIs, moved out of orders/fulfillment/page.tsx
// (move only, no behaviour change).

const ADVANCED_BOOKED = [
  'in_transit',
  'out_for_delivery',
  'delivered',
  'attempted',
  'failed',
  'returned',
  'picked_up',
  'ready_for_pickup',
];
/**
 * Minimized bulk-book progress — a slim fixed bar shown after the full modal is
 * closed while booking is still running in the background. Polls booking-progress
 * itself, shows a live count + fill bar, reopens the modal on click, fires onDone
 * once when the batch finishes, and auto-hides shortly after a clean completion.
 */
export function BookingProgressBar({
  gids,
  meta,
  onOpen,
  onDismiss,
  onDone,
}: {
  gids: string[];
  meta: Record<string, { orderName: string; courier?: CourierType }>;
  onOpen: () => void;
  onDismiss: () => void;
  onDone: () => void;
}) {
  const [rows, setRows] = useState<Record<string, BookingProgressRow>>({});
  const startedRef = useRef(Date.now());
  const doneFiredRef = useRef(false);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const CEILING_MS = 2_400_000; // 40-min hard stop, matches the modal's ceiling
    let fails = 0;
    const poll = async () => {
      try {
        const res = await bookingProgress(gids);
        if (!alive) return;
        const map: Record<string, BookingProgressRow> = {};
        for (const r of res.rows) map[r.orderGid] = r;
        setRows(map);
        const pending = gids.some((g) => classifyProgress(map[g]) === 'pending');
        if (pending && Date.now() - startedRef.current < CEILING_MS) {
          timer = setTimeout(poll, 2500);
        } else if (!pending && !doneFiredRef.current) {
          doneFiredRef.current = true;
          onDone();
        }
        fails = 0;
      } catch {
        // Stop after ~1 minute of straight failures instead of polling forever;
        // the rows on the board still show the real outcome after a refresh.
        fails += 1;
        if (alive && fails < 18 && Date.now() - startedRef.current < CEILING_MS) {
          timer = setTimeout(poll, 3500);
        }
      }
    };
    poll();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gids]);

  const states = gids.map((g) => classifyProgress(rows[g]));
  const total = gids.length;
  const booked = states.filter((s) => s === 'booked').length;
  const failed = states.filter((s) => s === 'failed').length;
  const pending = states.filter((s) => s === 'pending').length;
  const done = pending === 0;
  const pct = total ? Math.round(((booked + failed) / total) * 100) : 0;

  // Auto-hide a few seconds after a clean finish; keep the bar if anything failed
  // so the user can open Details.
  useEffect(() => {
    if (!done || failed > 0) return;
    const t = setTimeout(onDismiss, 6000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, failed]);

  return (
    <div className="animate-rise fixed bottom-20 md:bottom-4 right-4 z-[70] w-72 rounded-xl border border-line bg-surface shadow-lg">
      <button onClick={onOpen} className="block w-full px-3 pt-3 text-left">
        <div className="flex items-center justify-between text-xs font-medium text-gray-700">
          <span className="inline-flex items-center gap-1.5">
            {done ? (
              <CheckCircle2 size={14} className="text-green-600" />
            ) : (
              <Loader2 size={14} className="animate-spin text-muted" />
            )}
            {done ? 'Booking complete' : 'Booking parcels…'}
          </span>
          <span className="tabular-nums text-muted">
            {booked + failed}/{total}
          </span>
        </div>
      </button>
      <div className="px-3 pb-1 pt-2">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
          <div
            className={cn('h-full rounded-full transition-all', done ? 'bg-green-500' : 'bg-brand-600')}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <div className="flex items-center justify-between px-3 pb-2 text-xs text-muted">
        <span>
          {booked} booked
          {failed ? ` · ${failed} failed` : ''}
          {pending ? ` · ${pending} left` : ''}
        </span>
        <span className="flex items-center gap-2">
          <button onClick={onOpen} className="font-medium text-blue-700 hover:underline">
            Details
          </button>
          <button
            onClick={onDismiss}
            title="Dismiss"
            className="text-muted hover:text-gray-600"
          >
            <X size={13} />
          </button>
        </span>
      </div>
    </div>
  );
}

function classifyProgress(
  row?: BookingProgressRow,
): 'pending' | 'booked' | 'failed' {
  if (!row) return 'pending'; // shipment row not created yet → queued
  if (row.trackingNumber) return 'booked'; // courier accepted it
  if (row.status && ADVANCED_BOOKED.includes(row.status)) return 'booked'; // webhook advanced it
  // address_issue = booking blocked; a synthetic pre-flight row carries `error`
  // (order already fulfilled/cancelled, no address, …) with no status/tracking.
  if (row.status === 'address_issue' || row.error) return 'failed';
  return 'pending'; // 'booked' status w/o a tracking number = still in the lane
}

/** Live per-order ticker for a bulk-book batch. Polls booking-progress every 2s
 *  (parallel per-courier lanes update each row as they book), shows booked /
 *  in-progress / failed, and offers a one-click retry of the failures. */
export function BulkBookProgressModal({
  gids,
  meta,
  onRetry,
  onClose,
}: {
  gids: string[];
  meta: Record<string, { orderName: string; courier?: CourierType }>;
  onRetry: (failedGids: string[]) => Promise<void>;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Record<string, BookingProgressRow>>({});
  const [retrying, setRetrying] = useState(false);
  // Bumped on retry to restart the (self-terminating) poll loop.
  const [nonce, setNonce] = useState(0);
  const startedRef = useRef(Date.now());
  const [elapsed, setElapsed] = useState(0); // seconds since this batch started

  // A booking that never even creates a shipment row (order already
  // fulfilled/cancelled, no address, order not found) is a PRE-FLIGHT failure.
  // The backend surfaces the real reason as a synthetic row within a poll or two,
  // but as a safety net we also give up on an eternally row-less order after this
  // grace window (scaled a little by batch size, since bulk creates rows serially).
  const STALL_MS = Math.min(180_000, Math.max(45_000, gids.length * 4000));

  // How long to keep polling before giving up. Each courier books 3 parcels at
  // once, each shard throttled ~6s apart, so a courier of N parcels drains in
  // ~(N/3) × 8s. Scale the ceiling to the biggest courier (8s per 3-parcel step
  // + a 90s buffer), floor 5 min, cap 40 min. Harmless if generous: the loop
  // stops the instant nothing is pending.
  const courierMax = (() => {
    const counts: Record<string, number> = {};
    for (const g of gids) {
      const c = meta[g]?.courier ?? '?';
      counts[c] = (counts[c] ?? 0) + 1;
    }
    return Math.max(1, ...Object.values(counts));
  })();
  const POLL_CEILING_MS = Math.min(
    2_400_000,
    Math.max(300_000, Math.ceil(courierMax / 3) * 8_000 + 90_000),
  );

  // 1s ticker for the elapsed timer (restarts with the poll loop on retry).
  useEffect(() => {
    const id = setInterval(
      () => setElapsed(Math.max(0, Math.floor((Date.now() - startedRef.current) / 1000))),
      1000,
    );
    return () => clearInterval(id);
  }, [nonce]);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let fails = 0;
    const poll = async () => {
      try {
        const res = await bookingProgress(gids);
        if (!alive) return;
        const map: Record<string, BookingProgressRow> = {};
        for (const r of res.rows) map[r.orderGid] = r;
        setRows(map);
        const pending = gids.some((g) => classifyProgress(map[g]) === 'pending');
        // Keep polling while anything is genuinely in a courier lane, up to the
        // batch-scaled ceiling (a big throttled batch can take 10-15+ min).
        if (pending && Date.now() - startedRef.current < POLL_CEILING_MS) {
          timer = setTimeout(poll, 2000);
        }
        fails = 0;
      } catch {
        fails += 1;
        if (alive && fails < 20 && Date.now() - startedRef.current < POLL_CEILING_MS) {
          timer = setTimeout(poll, 3000);
        }
      }
    };
    poll();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
    // Re-runs on retry (nonce bump) to restart the loop after it self-terminated.
  }, [gids, nonce]);

  const elapsedMs = elapsed * 1000;
  const view = gids.map((g) => {
    const row = rows[g];
    let state = classifyProgress(row);
    // Safety net: a row-less order still "queued" past the grace window → treat as
    // failed so it can't spin forever (the backend usually already reported why).
    const stalled = state === 'pending' && !row && elapsedMs > STALL_MS;
    if (stalled) state = 'failed';
    return {
      gid: g,
      name: meta[g]?.orderName ?? row?.orderName ?? g,
      courier: row?.courier ?? meta[g]?.courier,
      state,
      error:
        row?.error ??
        (stalled
          ? 'Couldn’t start — the order may already be fulfilled or cancelled. Open the order to check.'
          : null),
      tracking: row?.trackingNumber ?? null,
      hasRow: !!row,
    };
  });
  const booked = view.filter((v) => v.state === 'booked').length;
  const failed = view.filter((v) => v.state === 'failed');
  const pending = view.filter((v) => v.state === 'pending').length;
  const done = pending === 0;

  // Estimated time remaining. Each courier now books LANE_PARALLELISM(=3) parcels
  // at once (sharded serial lanes), each shard serial + throttled ~6s/order. So a
  // courier with N pending drains in ≈ (N / 3) × (6s throttle + per-request time),
  // and the batch finishes when its BIGGEST courier drains. We measure the real
  // per-order pace from progress so far ((elapsed × effectiveLanes) / resolved,
  // which already folds in throttle + request time); before there's data, fall
  // back to ~7s (6s throttle + ~1s request).
  const LANE_PARALLELISM = 3;
  const pendingByCourier: Record<string, number> = {};
  for (const v of view) {
    if (v.state === 'pending') {
      const c = v.courier ?? '?';
      pendingByCourier[c] = (pendingByCourier[c] ?? 0) + 1;
    }
  }
  const maxPendingCourier = Math.max(0, ...Object.values(pendingByCourier));
  const couriers = Math.max(1, new Set(view.map((v) => v.courier ?? '?')).size);
  const effectiveLanes = couriers * LANE_PARALLELISM;
  const resolved = booked + failed.length;
  const perOrderSec =
    resolved >= effectiveLanes && elapsed > 0
      ? (elapsed * effectiveLanes) / resolved
      : 7;
  const remainingSec = Math.min(
    2400,
    Math.ceil((maxPendingCourier / LANE_PARALLELISM) * perOrderSec),
  );
  const fmtClock = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <Modal open title="Booking progress" onClose={onClose}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="inline-flex items-center gap-1 text-green-700">
            <CheckCircle2 size={15} /> {booked} booked
          </span>
          {failed.length > 0 && (
            <span className="inline-flex items-center gap-1 text-red-600">
              <XCircle size={15} /> {failed.length} failed
            </span>
          )}
          {pending > 0 && (
            <span className="inline-flex items-center gap-1 text-muted">
              <Loader2 size={14} className="animate-spin" /> {pending} in progress
            </span>
          )}
          <span
            className="ml-auto inline-flex items-center gap-1 font-mono tabular-nums text-muted"
            title={`Elapsed ${fmtClock(elapsed)}`}
          >
            <Clock size={13} />
            {done
              ? fmtClock(elapsed)
              : remainingSec > 0
                ? `~${fmtClock(remainingSec)} left`
                : 'finishing…'}
          </span>
        </div>
        {!done && (
          <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-700">
            You can close this window and keep working — booking runs in the
            background across all couriers at once. The orders board updates on its
            own, and reopening the batch will show the latest progress.
          </p>
        )}
        <div className="max-h-80 divide-y divide-line overflow-y-auto rounded-lg border border-line">
          {view.map((v) => (
            <div key={v.gid} className="flex items-start gap-2 px-3 py-2 text-sm">
              <span className="mt-0.5 shrink-0">
                {v.state === 'booked' ? (
                  <CheckCircle2 size={16} className="text-green-600" />
                ) : v.state === 'failed' ? (
                  <XCircle size={16} className="text-red-500" />
                ) : (
                  <Loader2 size={15} className="animate-spin text-muted" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-ink">
                    {v.name}
                  </span>
                  {v.courier && (
                    <span className="shrink-0 text-xs text-muted">
                      {COURIER_LABELS[v.courier]}
                    </span>
                  )}
                </div>
                {v.state === 'failed' && v.error && (
                  <p className="mt-0.5 text-xs text-red-500">{v.error}</p>
                )}
                {v.state === 'booked' && v.tracking && (
                  <p className="mt-0.5 text-xs text-muted">
                    Tracking {v.tracking}
                  </p>
                )}
                {v.state === 'pending' && (
                  <p className="mt-0.5 text-xs text-muted">
                    {v.hasRow ? 'Booking…' : 'Queued…'}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-xs text-muted">
            {done ? 'All done.' : 'Booking in parallel per courier…'}
          </span>
          <div className="flex items-center gap-2">
            {failed.length > 0 && (
              <button
                type="button"
                disabled={retrying || pending > 0}
                onClick={async () => {
                  setRetrying(true);
                  try {
                    await onRetry(failed.map((f) => f.gid));
                    startedRef.current = Date.now();
                    setElapsed(0);
                    setRows({});
                    setNonce((n) => n + 1);
                  } finally {
                    setRetrying(false);
                  }
                }}
                className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-sunken disabled:opacity-50"
              >
                {retrying ? 'Retrying…' : `Retry ${failed.length} failed`}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-brand-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
            >
              {done ? 'Done' : 'Close'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Live counters for a bulk-cancel batch. Polls bulk-cancel/progress ~1.5s
 *  until the batch reports finished, then lets the user close (which refreshes
 *  the board). Closing early is fine — the batch keeps running server-side. */
export function BulkCancelProgressModal({
  batchId,
  mode,
  total,
  onClose,
}: {
  batchId: string;
  mode: BulkCancelMode;
  total: number;
  onClose: () => void;
}) {
  const [p, setP] = useState({
    processed: 0,
    succeeded: 0,
    skipped: 0,
    failed: 0,
    finished: false,
    errors: [] as string[],
  });

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let fails = 0;
    const poll = async () => {
      try {
        const res = await bulkCancelProgress(batchId);
        if (!alive) return;
        setP({
          processed: res.processed,
          succeeded: res.succeeded,
          skipped: res.skipped,
          failed: res.failed,
          finished: res.finished,
          errors: res.errors ?? [],
        });
        if (!res.finished) timer = setTimeout(poll, 1500);
        fails = 0;
      } catch {
        fails += 1;
        if (!alive) return;
        if (fails < 24) {
          timer = setTimeout(poll, 2500);
        } else {
          // Lost contact: stop and say so — the job keeps running on the server.
          setP((prev) => ({
            ...prev,
            finished: true,
            errors: [...prev.errors, 'Lost contact with the server — refresh the board to see the result.'],
          }));
        }
      }
    };
    poll();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [batchId]);

  const title = mode === 'cancel' ? 'Cancelling orders' : 'Cancelling bookings';
  const pctDone = total ? Math.round((p.processed / total) * 100) : 0;

  return (
    <Modal open title={title} onClose={onClose}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="inline-flex items-center gap-1 text-green-700">
            <CheckCircle2 size={15} /> {p.succeeded} done
          </span>
          {mode === 'unbook' && p.skipped > 0 && (
            <span className="inline-flex items-center gap-1 text-muted">
              <Ban size={14} /> {p.skipped} skipped
            </span>
          )}
          {p.failed > 0 && (
            <span className="inline-flex items-center gap-1 text-red-600">
              <XCircle size={15} /> {p.failed} failed
            </span>
          )}
          <span className="ml-auto font-mono tabular-nums text-muted">
            {p.processed}/{total}
          </span>
        </div>

        <div className="h-2 overflow-hidden rounded-full bg-gray-100">
          <div
            className={cn(
              'h-full rounded-full transition-all',
              mode === 'cancel' ? 'bg-red-500' : 'bg-amber-500',
            )}
            style={{ width: `${pctDone}%` }}
          />
        </div>

        {!p.finished && (
          <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-700">
            You can close this window and keep working — this runs in the
            background. The orders board updates on its own.
          </p>
        )}

        {p.errors.length > 0 && (
          <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-red-100 bg-red-50/40 p-2 text-xs text-red-700">
            {p.errors.map((e, i) => (
              <div key={i} className="break-words">
                {e}
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end">
          <button
            onClick={onClose}
            className={cn(
              'rounded-lg px-4 py-1.5 text-sm font-medium',
              p.finished
                ? 'bg-gray-800 text-white hover:bg-gray-900'
                : 'border border-gray-300 text-gray-700 hover:bg-sunken',
            )}
          >
            {p.finished ? 'Done' : 'Close'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
