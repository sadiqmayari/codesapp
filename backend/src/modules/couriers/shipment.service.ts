import { wooAdminUrl } from '../integrations/commerce/woo-order';
import { createHash } from 'crypto';
import { TicketHooksService } from '../../common/services/ticket-hooks.service';
import { OrderAttributionService } from '../../common/services/order-attribution.service';
import { localParts, localTimeToInstant } from '../attendance/schedule';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { CourierType, ShipmentStatus, Prisma, Shipment } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { JobQueueService } from '../../common/services/job-queue.service';
import { CourierRegistryService } from './courier-registry.service';
import { CityMappingService } from './city-mapping.service';
import { CityCanonicalizerService } from './city-canonicalizer.service';
import { ShopifyFulfillmentClient } from './shopify-fulfillment-client.service';
import { ShopifyService } from '../integrations/shopify/shopify.service';
import { AddressQualityService } from './address-quality.service';
import { AddressIssueNotifier } from './address-issue-notifier.service';
import {
  COURIER_BOOKING_QUEUE,
  COURIER_BULK_CANCEL_QUEUE,
  COURIER_RTO_RECEIVE_QUEUE,
  COURIER_DISPLAY_NAME,
  SHIPMENT_STATUS_TO_SHOPIFY_EVENT,
  courierTrackingUrl,
} from './couriers.constants';
import { CourierOpsService } from './courier-ops.service';
import { InboxGateway } from '../inbox/inbox.gateway';
import { AgentActivityService } from '../../common/services/agent-activity.service';
import { classifySearch, likeContains } from '../../common/utils/search';
import {
  formatLineItemsSummary,
  SummaryLineItem,
} from '../../common/utils/line-items-summary';
import { liveLines } from '../../common/utils/order-lines';
import { codToCollect } from '../../common/utils/order-advance';
import { RECEIVABLE_STATUSES, notReturnReason } from './return-rules';
export { RECEIVABLE_STATUSES, notReturnReason } from './return-rules';
import { SharedStateService } from '../../common/services/shared-state.service';

const LANE_COUNTS_TTL_MS = 15_000;
type LaneCountsResult = {
  toBook: { total: number; confirmed: number; awaiting: number };
  inFlight: { total: number; outForDelivery: number };
  needsAttention: { total: number; addressIssue: number; returned: number; failed: number; shipperAdvice: number };
  delivered: { total: number };
};

// Local contact tag added when a parcel is returned (RTO) — a visible marker in
// the inbox + contacts that this customer didn't receive the package and it
// came back. Same literal the Shopify CUSTOMER gets (CUSTOMER_BLACKLIST_TAG).
const RETURN_BLACKLIST_TAG = 'black list';

interface BookJobPayload {
  shipmentId: number;
  /** Intra-lane pacing: after this booking completes, hold the (per-courier
   *  serial-keyed) worker slot for this long so the NEXT booking on the SAME
   *  courier can't start yet. Bulk lanes set 10s; single manual bookings omit it. */
  throttleMs?: number;
}

interface RtoReceiveJobPayload {
  companyId: number;
  trackingNumbers: string[];
  // Manually-added parcels (damaged barcode → resolved by order number) carry a
  // shipment id instead of a scannable tracking number.
  shipmentIds?: number[];
  userId?: number;
  // Optional backdate (ISO) for the whole batch — the day the parcels physically
  // came back. Serialized as a string because the job payload is JSON.
  receivedAtIso?: string;
}

/** Shape returned by the scan/manual parcel lookups (tracking + order number). */
export interface ParcelLookupResult {
  shipmentId: number;
  orderName: string | null;
  tracking: string | null;
  courier: CourierType;
  status: ShipmentStatus;
  customerName: string | null;
  receivedAt: Date | null;
  /** When the courier said delivered (a delivered parcel is NOT a return). */
  deliveredAt: Date | null;
  /** When the COD was settled by a courier statement. */
  codSettledAt: Date | null;
  /** False when this parcel can't be received as a return (delivered, or a
   *  booking cancelled before pickup). The scan page shows `notReturnReason`. */
  receivable: boolean;
  notReturnReason: string | null;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// Per-courier lane pacing for bulk booking: consecutive bookings on the SAME
// courier are spaced by this so a batch never hammers one courier's API.
// Different couriers run in parallel (different serial keys) and are unaffected.
const LANE_THROTTLE_MS = 6_000;

// How many parallel lanes each courier gets. A courier's bookings are sharded
// across this many serial keys, so up to LANE_PARALLELISM of them book at once
// (each shard still serial + throttled internally). This is what turns a big
// single-courier batch from a strict single file into N-wide — the dominant fix
// for "170 bookings took ~45 min to get tracking IDs". Keep ≤ the booking
// worker's concurrency (6) so one courier can't starve the others.
const LANE_PARALLELISM = 3;

// The serial key for the booking queue. Jobs sharing a key run one-at-a-time
// (a lane); different keys run in parallel. Sharded PER COURIER (by shipment id)
// so each courier runs LANE_PARALLELISM lanes concurrently instead of one.
function bookLaneKey(
  companyId: number,
  courier: CourierType,
  shipmentId: number,
): string {
  const shard = Math.abs(shipmentId) % LANE_PARALLELISM;
  return `book-lane:${companyId}:${courier}:${shard}`;
}

/**
 * PERMANENT = a data/state problem the tenant must fix (bad city/address/phone,
 * no courier for the city, order already fulfilled/cancelled). Retrying just
 * fails again, so we surface it immediately and do NOT retry. Everything else
 * (network blip, courier/Shopify 5xx/429/timeout, or an unrecognized error) is
 * treated as TRANSIENT and retried with backoff — never silently drop a booking.
 */
function isPermanentBookingError(err: unknown): boolean {
  const m = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return /incomplete shipping|need name|no courier configured|no courier serves|city .*(not|unmapped|unknown|unserviceable|serviceable)|unmapped city|no open fulfillment|already has an active|already fulfilled|has no shipping address|not found|invalid (phone|address|city|number)|out of (service|delivery) area|no active .*credential|not configured|missing credential|invalid (api )?(key|token)|unauthor|authentication failed|bearer token|rejected by tcs|do not retry|invalid cod|pickup details not configured/.test(
    m,
  );
}

/** Pull a per-parcel label URL out of a courier's booking response (Leopards
 *  returns `slip_link`, top-level or inside packet_list). Best-effort. */
function extractSlipLink(raw: unknown): string | null {
  const r = raw as any;
  const link = r?.slip_link ?? r?.packet_list?.[0]?.slip_link ?? null;
  return typeof link === 'string' && /^https?:\/\//i.test(link) ? link : null;
}

// Two flavours of bulk cancel:
//  - 'unbook'  = undo the booking (cancel at courier + unfulfill in Shopify +
//                free the order back to To-book). The Shopify ORDER stays alive.
//                Operates on shipment ids (only booked orders have one).
//  - 'cancel'  = fully cancel the ORDER (cancel courier booking if any, then
//                orderCancel + archive in Shopify + archive locally). Operates
//                on order GIDs so it works whether or not the order was booked.
type BulkCancelMode = 'unbook' | 'cancel';

interface BulkCancelJobPayload {
  companyId: number;
  batchId: string;
  mode: BulkCancelMode;
  orderGids: string[];
}

export interface BulkCancelProgress {
  batchId: string;
  mode: BulkCancelMode;
  total: number;
  processed: number;
  succeeded: number;
  // 'unbook' only: selected orders that had no cancellable booking (not an error).
  skipped: number;
  failed: number;
  finished: boolean;
  startedAt: number;
  finishedAt: number | null;
  errors: string[];
}

// Order-state slices + any shipment status (the Orders board's status chips).
export type QueueStatus =
  | 'unfulfilled'
  | 'fulfilled'
  | 'all'
  | 'archived'
  // Workload LANES (the Orders board's four top-level buckets). Each expands to
  // the set of shipment statuses a dispatcher treats the same way, so one lane =
  // one query instead of the operator clicking four separate status chips.
  | 'in_flight'
  | 'needs_attention'
  // Virtual sub-bucket of 'attempted': parcels the courier is awaiting shipper
  // advice on (shipment.shipper_advice_required_at set). Not a ShipmentStatus —
  // resolved to status='attempted' + the advice filter in buildQueueWhere.
  | 'shipper_advice'
  | ShipmentStatus;

/** Ordering for the queue. `oldest` is the board default — in a dispatch queue
 *  the longest-waiting order is almost always the most urgent one. */
export type QueueSort = 'oldest' | 'newest' | 'value';

// Statuses that count toward courier payments: delivered (receivable) + still
// in the pipeline (with courier). Returned/cancelled are excluded (dead).
/** One parcel a courier's statement short-paid (see `courierShortfalls`). */
export interface ShortfallItem {
  invoiceId: number;
  courier: CourierType;
  invoiceNumber: string | null;
  statementDate: string | null;
  orderName: string | null;
  trackingNumber: string | null;
  expectedCod: number;
  paidCod: number;
  shortfall: number;
  currency: string | null;
  /** Set once a finance user clears it (disputed / recovered / written-off). */
  resolution?: 'disputed' | 'recovered' | 'written_off' | null;
  resolvedAt?: string | null;
  note?: string | null;
}

const PAYMENT_ACTIVE_STATUSES: ShipmentStatus[] = [
  'delivered',
  'booked',
  'in_transit',
  'out_for_delivery',
  'picked_up',
  'ready_for_pickup',
  'attempted',
  'failed',
  // NOTE: 'address_issue' is intentionally NOT here. An address-issue parcel is a
  // PRE-booking hold (flagged before any courier booking — no tracking), so it is
  // not "with a courier" and must never appear in courier/prepaid payments.
];

// A parcel is DEAD for COD-payment purposes once it's been received back (RTO),
// its shipment is cancelled, or its Shopify order was cancelled/voided — it owes
// no COD and must drop out of the courier pending-payments view. Returns are
// intentionally kept at status='failed' (Failed is the terminal tab), so status
// alone can't exclude them — these timestamp markers can. NOT applied to prepaid
// reconciliation: a prepaid gateway payout still needs reconciling even if the
// parcel later returns. Requires the query to expose `o` (shopify_orders); the
// LEFT JOIN makes `o.cancelled_at IS NULL` true for parcels with no order mirror.
const PAYMENT_DEAD_EXCLUSION = Prisma.sql`s.received_at IS NULL AND s.cancelled_at IS NULL AND o.cancelled_at IS NULL`;

// Prepaid classification (Bank Deposit vs Card Payments) is GATEWAY-first and
// tenant-agnostic — never a hardcoded provider name. A gateway whose name matches
// this pattern is an OFFLINE method (cash/manual/bank deposit/COD): the money is
// settled out-of-band (already in the bank for a paid order). Anything NOT matching
// is treated as a REAL online payment gateway (PayFast, Stripe, etc.) whose payout
// settles later and needs reconciliation.
//
// IMPORTANT: match the offline *phrases*, not the bare word "bank". Online
// gateways describe their funding sources in the gateway name — e.g. PayFast is
// stored as "PAYFAST(Pay via Debit/Credit/Wallet/Bank Account)". A bare "bank"
// token matched the "Bank Account" in that label and wrongly dumped every PayFast
// order into the Bank Deposit card. "bank deposit"/"bank transfer" are still
// caught (via `deposit`/`transfer`), so real offline methods are unaffected.
const OFFLINE_GATEWAY_REGEXP =
  'cod|cash on delivery|manual|bank deposit|bank transfer|deposit|money order|offline|transfer|cheque';

// The ShipmentStatus values the board filters by (orders whose shipment has it).
const SHIPMENT_STATUS_VALUES: readonly string[] = [
  'booked',
  'in_transit',
  'out_for_delivery',
  'picked_up',
  'ready_for_pickup',
  'delivered',
  'attempted',
  'failed',
  'address_issue',
  'returned',
  'cancelled',
  // Virtual: attempted parcels flagged as awaiting shipper advice (its own tab).
  'shipper_advice',
];

/**
 * Workload lanes → the shipment statuses they cover. `in_flight` is everything
 * physically with the courier; `needs_attention` is every state where a human
 * has to intervene. Splitting these across separate chips (as the board used to)
 * meant a parcel could sit unworked simply because nobody opened that tab today.
 */
const LANE_STATUS_GROUPS: Record<string, ShipmentStatus[]> = {
  in_flight: [
    'booked',
    'ready_for_pickup',
    'in_transit',
    'picked_up',
    'out_for_delivery',
  ],
  needs_attention: ['attempted', 'failed', 'address_issue', 'returned'],
};

export interface BookShipmentParams {
  companyId: number;
  shopifyOrderName: string;
  /** The order's GID when the caller knows it — picks the right store when the
   *  same number exists in two. */
  shopifyOrderGid?: string;
  courierType?: CourierType;
  createdByUserId?: number;
  /** Agent explicitly accepted an address-issue warning and wants to book anyway. */
  overrideAddressIssue?: boolean;
  /** Bulk lanes pass 10s so consecutive same-courier bookings are throttled;
   *  single manual bookings omit it (book immediately). */
  throttleMs?: number;
}

/** Every field of a parcel's courier leg — cleared when a cancelled row is
 *  reused for a new booking or an address hold, so nothing of the old
 *  consignment (tracking, slip, loadsheet, advice) leaks into the new one. */
const COURIER_LEG_RESET: Prisma.ShipmentUncheckedUpdateInput = {
  courier_tracking_number: null,
  courier_ref: null,
  courier_credential_id: null,
  courier_city_code: null,
  courier_slip_link: null,
  shopify_fulfillment_gid: null,
  booked_at: null,
  cancelled_at: null,
  loadsheet_batch_id: null,
  payment_at_dispatch: null,
  raw_last_webhook: Prisma.DbNull,
  last_courier_status_raw: null,
  last_status_reason: null,
  shipper_advice_status: null,
  shipper_advice_remarks: null,
  shipper_advice_at: null,
  shipper_advice_required_at: null,
  shipper_advice_required_raw: null,
  attempted_at: null,
  failed_at: null,
  packed_by_user_id: null,
  packed_at: null,
};

@Injectable()
export class ShipmentService implements OnModuleInit {
  private readonly logger = new Logger(ShipmentService.name);

  // Per-order bulk-book PRE-FLIGHT failures (order not found / already fulfilled
  // or cancelled / no shipping address / no courier for city). These throw INSIDE
  // `bookShipment` BEFORE any shipment row is created, so the live progress modal
  // — which polls shipment rows — would otherwise show them "Queued…" forever.
  // Keyed `${companyId}:${gid}`, kept in memory (the app is single-process; the
  // whole job poller / node-cache / sockets already assume that) and merged into
  // `bookingProgress` so the modal can resolve them to a real failure + reason.
  // Cleared when the order later books successfully; pruned by age on write.
  private readonly bulkPreflightErrors = new Map<
    string,
    { error: string; at: number }
  >();
  private static readonly PREFLIGHT_TTL_MS = 30 * 60 * 1000;

  private preflightKey(companyId: number, gid: string): string {
    return `${companyId}:${gid}`;
  }

  private prunePreflightErrors(): void {
    const cutoff = Date.now() - ShipmentService.PREFLIGHT_TTL_MS;
    for (const [k, v] of this.bulkPreflightErrors) {
      if (v.at < cutoff) this.bulkPreflightErrors.delete(k);
    }
  }

  // Live progress for a bulk-cancel batch, keyed by a server-issued batchId.
  // Kept in SharedStateService (Redis in prod), NOT an in-process Map: the web
  // container creates the batch and answers the modal's polls, but the WORKER
  // container runs the job — an in-memory map left the bar stuck at 0 even
  // though every cancel succeeded (Nov-2026). `errors` keeps a short sample.
  private static readonly BULK_CANCEL_TTL_S = 30 * 60;

  private bulkCancelKey(batchId: string): string {
    return `bulk-cancel:${batchId}`;
  }

  // ─── Booking conflict lock ────────────────────────────────────────────────
  // Two agents clicking "Book" on the SAME order at the same time used to both
  // create a consignment (the old check-then-upsert was non-atomic). Defence in
  // depth: (1) an in-process per-order mutex serialises concurrent attempts in
  // this (single) Node process; (2) `claimShipment` makes the DB write atomic so
  // even a cross-process race can only ever produce ONE booking; (3) socket
  // `order.locked`/`order.unlocked` events grey out the Book button on every
  // other screen the instant someone starts, so a second agent doesn't even try.

  // Per-order promise-chain mutex, keyed `${companyId}:${gid}`. Mirrors
  // AiAgentService.withOrderLock. Single-process only — same assumption the job
  // poller / node-cache / sockets already make.
  private readonly bookChains = new Map<string, Promise<void>>();

  private async withBookLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.bookChains.get(key) ?? Promise.resolve();
    let release!: () => void;
    const done = new Promise<void>((res) => (release = res));
    const tail = prev.then(() => done);
    this.bookChains.set(key, tail);
    await prev.catch(() => undefined); // wait our turn
    try {
      return await fn();
    } finally {
      release();
      if (this.bookChains.get(key) === tail) this.bookChains.delete(key);
    }
  }

  // userId → display name for the "Being booked by {name}…" lock label. 5-min
  // in-memory cache (single process); never throws.
  private readonly actorNameCache = new Map<number, { name: string; at: number }>();

  private async actorName(userId?: number): Promise<string> {
    if (!userId) return '';
    const hit = this.actorNameCache.get(userId);
    if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.name;
    const u = await this.prisma.user
      .findUnique({ where: { id: userId }, select: { name: true } })
      .catch(() => null);
    const name = u?.name ?? '';
    this.actorNameCache.set(userId, { name, at: Date.now() });
    return name;
  }

  // Non-throwing socket emits — a socket hiccup must NEVER block a booking.
  private emitOrderLocked(
    companyId: number,
    orderGid: string,
    byUserId?: number,
    byName?: string,
  ): void {
    try {
      this.gateway.emitToCompany(companyId, 'order.locked', {
        orderGid,
        byUserId: byUserId ?? null,
        byName: byName ?? '',
        at: Date.now(),
      });
    } catch {
      /* best-effort */
    }
  }

  private emitOrderUnlocked(companyId: number, orderGid: string): void {
    try {
      this.gateway.emitToCompany(companyId, 'order.unlocked', { orderGid });
    } catch {
      /* best-effort */
    }
  }

  /**
   * Atomically claim the single shipment row for an order. Winner creates (or
   * re-uses a stale cancelled/returned leftover) and returns the row; a
   * concurrent loser gets a 409 ConflictException — never a silent second
   * booking. The `@@unique([company_id, shopify_order_gid])` constraint is the
   * backstop: when no row exists, `SELECT … FOR UPDATE` locks nothing, so the
   * loser's INSERT trips P2002, which we translate to the same 409.
   */
  private async claimShipment(args: {
    companyId: number;
    gid: string;
    orderName: string;
    storeId?: number;
    courierType: CourierType;
    destinationCity: string;
    destinationAddress: string;
    addressIssueReason: string | null;
    createdByUserId?: number;
  }): Promise<Shipment> {
    const status: ShipmentStatus = args.addressIssueReason
      ? 'address_issue'
      : 'booked';
    const claimed = await this.claimShipmentTx(args, status);
    if (status === 'booked' && args.courierType !== 'manual' && args.createdByUserId) {
      void this.attribution.record(
        args.companyId,
        args.createdByUserId,
        'booked',
        { gid: args.gid, name: args.orderName },
        { force: true },
      );
    }
    return claimed;
  }

  private async claimShipmentTx(
    args: Parameters<ShipmentService['claimShipment']>[0],
    status: ShipmentStatus,
  ): Promise<Shipment> {
    // A leftover CANCELLED row (fulfilment cancelled in Shopify / reconcile saw
    // the order go unfulfilled) still carries the previous consignment number.
    // Re-using it as-is made the booking job skip the courier call (it treats a
    // tracking number as "already booked") — the OLD consignment, with the old
    // items/COD/address, went out again after an edit. Release that consignment
    // at the courier first (best-effort, outside the row lock — never blocks).
    await this.releaseStaleConsignment(args.companyId, args.gid);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ id: number; status: string }[]>`
          SELECT id, status FROM shipments
          WHERE company_id = ${args.companyId}
            AND shopify_order_gid = ${args.gid}
          FOR UPDATE`;
        const existing = rows[0];
        if (existing && !['cancelled', 'returned'].includes(existing.status)) {
          throw new ConflictException(
            `Order ${args.orderName} is already being booked by someone else.`,
          );
        }
        if (existing) {
          // Leftover cancelled/returned row (cancel-booking DELETES the row, so
          // this is a Shopify-side cancel or an RTO). A RETURNED row keeps its
          // previous leg (RTO/settlement history). A CANCELLED row never completed
          // a delivery, so its courier leg is cleared → the job books a NEW
          // consignment with the order's current items, COD and address.
          const freshLeg: Prisma.ShipmentUncheckedUpdateInput =
            existing.status === 'cancelled'
              ? {
                  ...COURIER_LEG_RESET,
                  destination_city: args.destinationCity,
                  destination_address: args.destinationAddress,
                  created_by_user_id: args.createdByUserId,
                }
              : {};
          return tx.shipment.update({
            where: { id: existing.id },
            data: {
              ...freshLeg,
              courier_type: args.courierType,
              status,
              address_issue_reason: args.addressIssueReason,
              address_issue_notified_at: args.addressIssueReason ? new Date() : null,
              booking_error: null,
            },
          });
        }
        return tx.shipment.create({
          data: {
            company_id: args.companyId,
            shopify_order_gid: args.gid,
            shopify_order_name: args.orderName,
            shopify_store_id: args.storeId,
            courier_type: args.courierType,
            destination_city: args.destinationCity,
            destination_address: args.destinationAddress,
            status,
            address_issue_reason: args.addressIssueReason,
            address_issue_notified_at: args.addressIssueReason ? new Date() : null,
            created_by_user_id: args.createdByUserId,
          },
        });
      });
    } catch (err) {
      // Lost the INSERT race against a concurrent booking → the other agent won.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException(
          `Order ${args.orderName} is already being booked by someone else.`,
        );
      }
      throw err;
    }
  }

  /**
   * Best-effort cancel, at the courier, of the consignment still recorded on a
   * CANCELLED shipment row about to be re-booked. Never throws — a courier that
   * already dropped it (or was never told) just answers not-ok and we move on.
   */
  private async releaseStaleConsignment(companyId: number, gid: string): Promise<void> {
    try {
      const row = await this.prisma.shipment.findUnique({
        where: { company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: gid } },
        select: { id: true, status: true, courier_type: true, courier_tracking_number: true },
      });
      if (!row || row.status !== 'cancelled' || !row.courier_tracking_number) return;
      if (row.courier_type === 'manual') return;
      const adapter = this.registry.getAdapter(row.courier_type);
      if (!adapter.cancelShipment) return;
      const creds = await this.registry
        .requireCredentials(companyId, row.courier_type)
        .then((c) => c.creds)
        .catch(() => null);
      if (!creds) return;
      const r = await adapter
        .cancelShipment(creds, row.courier_tracking_number)
        .catch(() => ({ ok: false, raw: null }));
      this.logger.log(
        `Re-book of shipment ${row.id}: released old ${row.courier_type} consignment ${row.courier_tracking_number} (courier ok=${r.ok})`,
      );
    } catch (e) {
      this.logger.warn(
        `releaseStaleConsignment failed (company ${companyId}, ${gid}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  constructor(
    private readonly ticketHooks: TicketHooksService,
    private readonly prisma: PrismaService,
    private readonly jobQueue: JobQueueService,
    private readonly registry: CourierRegistryService,
    private readonly cityMapping: CityMappingService,
    private readonly cityCanonicalizer: CityCanonicalizerService,
    private readonly shopify: ShopifyFulfillmentClient,
    private readonly shopifyService: ShopifyService,
    private readonly addressQuality: AddressQualityService,
    private readonly addressIssueNotifier: AddressIssueNotifier,
    private readonly ops: CourierOpsService,
    private readonly agentActivity: AgentActivityService,
    private readonly gateway: InboxGateway,
    private readonly sharedState: SharedStateService,
    private readonly attribution: OrderAttributionService,
  ) {}

  onModuleInit(): void {
    // Courier booking = an external API call + a Shopify fulfillment write;
    // give it the same generous lease Shopify's own worker uses.
    // Concurrency 6 so a single courier's LANE_PARALLELISM(=3) lanes can all run
    // at once with headroom for a second courier / manual bookings. Per-courier
    // pacing (LANE_PARALLELISM lanes + the 6s intra-lane throttle) comes from the
    // job's serial_key + throttleMs, NOT this number. Lease 180s comfortably
    // exceeds one booking's pipeline (~15s) + the throttle it holds its slot for.
    this.jobQueue.registerWorker(
      COURIER_BOOKING_QUEUE,
      (p) => this.processBookingJob(p as BookJobPayload),
      6,
      180,
    );
    this.logger.log('Registered courier-booking worker (concurrency=6, lease=180s)');

    // Bulk booking no longer has its own fan-out worker: `bulkBook` now RESERVES
    // every selected order synchronously (atomic claim, so the orders leave the
    // To-book lane instantly and can't be grabbed by another agent) and enqueues
    // the SAME per-shipment COURIER_BOOKING_QUEUE job single booking uses. The old
    // courier-bulk-book queue is retired — any pre-deploy pending rows there have
    // no worker and can be purged (DELETE FROM jobs WHERE queue_name='courier-bulk-book').

    // Bulk cancel (unbook / full cancel) = another fan-out orchestrator; each
    // order hits the courier + Shopify Admin API, so keep it to one run per
    // tenant (concurrency 1) with a long lease for large selections.
    this.jobQueue.registerWorker(
      COURIER_BULK_CANCEL_QUEUE,
      (p) => this.processBulkCancelJob(p as BulkCancelJobPayload),
      1,
      600,
    );
    this.logger.log('Registered courier-bulk-cancel worker (concurrency=1, lease=600s)');

    // RTO receive (barcode scan) = a fan-out of confirmReceived over scanned
    // tracking numbers; each parcel hits the courier + Shopify Admin API, so keep
    // it to one run per tenant (concurrency 1) with a long lease. The scanner UI
    // is fire-and-forget — it enqueues here and the board updates as this drains.
    this.jobQueue.registerWorker(
      COURIER_RTO_RECEIVE_QUEUE,
      (p) => this.processRtoReceiveJob(p as RtoReceiveJobPayload),
      1,
      600,
    );
    this.logger.log('Registered courier-rto-receive worker (concurrency=1, lease=600s)');
  }

  /**
   * Bulk-book many selected orders. RESERVES every order UP FRONT (one atomic
   * `createMany`) so the instant the agent clicks, all of them leave the To-book
   * lane on EVERY screen and none can be grabbed by a second agent while the
   * batch processes — then enqueues the SAME per-shipment COURIER_BOOKING_QUEUE
   * job a single booking uses (per-courier lanes + throttle). The courier API
   * call + Shopify fulfillment happen in that worker; per-order failures surface
   * as that order's shipment status (booked / address_issue / booking_error).
   *
   * Only orders with NO existing shipment row are reserved (the To-book lane
   * already shows only those); an order that already has ANY row is left to the
   * single Book button (its claim path preserves a prior leg's tracking/RTO).
   */
  async bulkBook(
    companyId: number,
    orderGids: string[],
    opts: {
      courierType?: CourierType;
      courierByGid?: Record<string, CourierType>;
      createdByUserId?: number;
      overrideAddressIssue?: boolean;
    } = {},
  ): Promise<{ queued: number }> {
    const unique = Array.from(new Set(orderGids.filter(Boolean))).slice(0, 500);
    if (!unique.length) {
      throw new BadRequestException('No orders selected.');
    }

    const byName = await this.actorName(opts.createdByUserId);

    // Batch mirror lookup (one query) — name/store/address for all selected.
    const mirrors = await this.prisma.shopifyOrder.findMany({
      where: { company_id: companyId, shopify_order_gid: { in: unique } },
      select: {
        shopify_order_gid: true,
        order_name: true,
        shopify_store_id: true,
        city: true,
        address1: true,
        address2: true,
        cancelled_at: true,
        fulfillment_status: true,
      },
    });
    const mirrorByGid = new Map(mirrors.map((m) => [m.shopify_order_gid, m]));

    // Orders that already have ANY shipment row are skipped (handled by single
    // Book). The To-book lane excludes them anyway — this is just defensive.
    const existing = await this.prisma.shipment.findMany({
      where: { company_id: companyId, shopify_order_gid: { in: unique } },
      select: { shopify_order_gid: true },
    });
    const alreadyHasRow = new Set(existing.map((s) => s.shopify_order_gid));

    // Resolve a city-suggested courier at most once per distinct city, and
    // validate each distinct explicit courier's bookability once.
    const courierByCity = new Map<string, CourierType | undefined>();
    const bookableCache = new Map<CourierType, boolean>();
    const isBookable = async (c: CourierType): Promise<boolean> => {
      const hit = bookableCache.get(c);
      if (hit !== undefined) return hit;
      const ok = await this.registry.isBookable(companyId, c);
      bookableCache.set(c, ok);
      return ok;
    };

    const toCreate: Prisma.ShipmentCreateManyInput[] = [];
    for (const gid of unique) {
      if (alreadyHasRow.has(gid)) continue;
      const key = this.preflightKey(companyId, gid);
      const m = mirrorByGid.get(gid);
      if (!m?.order_name) {
        this.prunePreflightErrors();
        this.bulkPreflightErrors.set(key, {
          error: 'Order not found in the local mirror — try Refresh, then re-book.',
          at: Date.now(),
        });
        continue;
      }
      // Same gates as single Book, checked BEFORE a consignment exists: a
      // cancelled or already-fulfilled order must never reach the courier.
      const preflight = m.cancelled_at
        ? 'Order is cancelled in Shopify — not booked.'
        : /^fulfilled$/i.test(m.fulfillment_status ?? '')
          ? 'Order is already fulfilled in Shopify — not booked.'
          : null;
      if (preflight) {
        this.prunePreflightErrors();
        this.bulkPreflightErrors.set(key, { error: preflight, at: Date.now() });
        continue;
      }
      const city = m.city || '';
      // Courier precedence: batch-wide override → per-row override → city suggestion.
      let courierType = opts.courierType ?? opts.courierByGid?.[gid];
      if (!courierType) {
        const ck = city.toLowerCase().trim();
        if (!courierByCity.has(ck)) {
          const sugg = await this.listCouriersForCity(companyId, city);
          courierByCity.set(ck, sugg[0]?.courierType);
        }
        courierType = courierByCity.get(ck);
      }
      if (!courierType) {
        this.prunePreflightErrors();
        this.bulkPreflightErrors.set(key, {
          error: `No courier configured for city "${city}". Pick one manually or add a city mapping.`,
          at: Date.now(),
        });
        continue;
      }
      if (!(await isBookable(courierType))) {
        this.prunePreflightErrors();
        this.bulkPreflightErrors.set(key, {
          error: `${courierType} is turned off for new bookings.`,
          at: Date.now(),
        });
        continue;
      }

      // Same address gate single-book applies — low-quality addresses are held
      // as address_issue (no courier job) instead of booked.
      let addressIssueReason: string | null = null;
      if (!opts.overrideAddressIssue) {
        const assessment = await this.addressQuality.assess(
          companyId,
          m.address1 || '',
          city,
        );
        if (!assessment.ok) addressIssueReason = assessment.reason;
      }

      this.bulkPreflightErrors.delete(key); // a row will now exist to poll
      toCreate.push({
        company_id: companyId,
        shopify_order_gid: gid,
        shopify_order_name: m.order_name,
        shopify_store_id: m.shopify_store_id ?? undefined,
        courier_type: courierType,
        destination_city: city,
        destination_address: [m.address1, m.address2].filter(Boolean).join(', '),
        status: addressIssueReason ? 'address_issue' : 'booked',
        address_issue_reason: addressIssueReason,
        address_issue_notified_at: addressIssueReason ? new Date() : null,
        created_by_user_id: opts.createdByUserId,
      });
    }

    if (!toCreate.length) return { queued: 0 };

    // Atomic reservation. `skipDuplicates` + the @@unique([company_id,
    // shopify_order_gid]) make two concurrent bulk runs race-safe (the loser's
    // dupes are skipped, never a second row).
    await this.prisma.shipment.createMany({ data: toCreate, skipDuplicates: true });

    // Re-read to get the reserved rows' ids, then enqueue a per-shipment booking
    // job for each (address_issue rows just notify — same as single book).
    const reservedGids = toCreate.map((r) => r.shopify_order_gid as string);
    const reserved = await this.prisma.shipment.findMany({
      where: { company_id: companyId, shopify_order_gid: { in: reservedGids } },
      select: { id: true, shopify_order_gid: true, courier_type: true, status: true },
    });
    for (const s of reserved) {
      if (s.status === 'booked' && opts.createdByUserId) {
        void this.attribution.record(companyId, opts.createdByUserId, 'booked', { gid: s.shopify_order_gid }, { force: true });
      }
      this.emitOrderLocked(companyId, s.shopify_order_gid, opts.createdByUserId, byName);
      if (s.status === 'address_issue') {
        void this.addressIssueNotifier.notify(s.id);
        continue;
      }
      await this.jobQueue.enqueue(
        COURIER_BOOKING_QUEUE,
        { shipmentId: s.id, throttleMs: LANE_THROTTLE_MS } satisfies BookJobPayload,
        {
          maxAttempts: 3,
          serialKey: bookLaneKey(companyId, s.courier_type, s.id),
        },
      );
    }

    // Reserved orders have left To-book — refresh every open board.
    this.gateway.emitOrdersChanged(companyId);
    return { queued: reserved.length };
  }

  /**
   * Live progress for a bulk-book batch: given the order GIDs the client
   * submitted, return each one's current shipment state so the UI can show a
   * per-order ticker (queued → booking → booked ✓ / failed ✗). A GID with no
   * shipment row yet is still being created (queued). Tenant-scoped.
   */
  async bookingProgress(companyId: number, orderGids: string[]) {
    const gids = Array.from(new Set(orderGids.filter(Boolean))).slice(0, 500);
    if (!gids.length) return { rows: [] as unknown[] };
    const ships = await this.prisma.shipment.findMany({
      where: { company_id: companyId, shopify_order_gid: { in: gids } },
      select: {
        id: true,
        shopify_order_gid: true,
        shopify_order_name: true,
        courier_type: true,
        status: true,
        courier_tracking_number: true,
        booking_error: true,
        address_issue_reason: true,
      },
    });
    const rows = ships.map((s) => ({
      shipmentId: s.id as number | null,
      orderGid: s.shopify_order_gid,
      orderName: s.shopify_order_name as string | null,
      courier: s.courier_type as CourierType | null,
      status: s.status as ShipmentStatus | null,
      trackingNumber: s.courier_tracking_number as string | null,
      error:
        s.booking_error ??
        (s.status === 'address_issue' ? s.address_issue_reason : null),
    }));

    // Merge PRE-FLIGHT failures for any requested order that produced NO shipment
    // row (e.g. already fulfilled/cancelled, no address). Without this the modal
    // shows them "Queued…" forever because there's nothing in `shipments` to poll.
    const haveRow = new Set(rows.map((r) => r.orderGid));
    for (const gid of gids) {
      if (haveRow.has(gid)) continue;
      const pf = this.bulkPreflightErrors.get(this.preflightKey(companyId, gid));
      if (!pf) continue;
      rows.push({
        shipmentId: null,
        orderGid: gid,
        orderName: null,
        courier: null,
        // No real shipment status — flag it failed via `error`; the frontend
        // classifies any row carrying an `error` (and no tracking) as failed.
        status: null,
        trackingNumber: null,
        error: pf.error,
      });
    }
    return { rows };
  }

  /**
   * Enqueue a bulk cancel. `mode` picks the flavour:
   *  - 'unbook' cancels the BOOKING for the given shipment ids (order stays alive,
   *    drops back to To-book).
   *  - 'cancel' fully cancels + archives the ORDER for the given order GIDs.
   * Returns a batchId the client polls via `getBulkCancelProgress`.
   */
  async bulkCancel(
    companyId: number,
    mode: BulkCancelMode,
    ids: { orderGids?: string[] },
    userId?: number,
  ): Promise<{ batchId: string; queued: number }> {
    const orderGids = Array.from(new Set((ids.orderGids ?? []).filter(Boolean))).slice(0, 500);
    if (!orderGids.length) throw new BadRequestException('No orders selected.');

    // Attribute a full order-cancel to the agent (Agent Performance report).
    // 'unbook' only returns a parcel to To-book — that's not an order cancel.
    if (mode === 'cancel' && userId) {
      const named = await this.prisma.shopifyOrder.findMany({
        where: { company_id: companyId, shopify_order_gid: { in: orderGids } },
        select: { shopify_order_gid: true, order_name: true },
      });
      const nameByGid = new Map(named.map((o) => [o.shopify_order_gid, o.order_name]));
      for (const gid of orderGids) {
        void this.agentActivity.record(companyId, userId, 'order_cancelled', {
          orderGid: gid,
          orderName: nameByGid.get(gid) ?? null,
        });
      }
    }

    const batchId = `bulkcancel-${companyId}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    await this.sharedState.set(this.bulkCancelKey(batchId), {
      batchId,
      mode,
      total: orderGids.length,
      processed: 0,
      succeeded: 0,
      skipped: 0,
      failed: 0,
      finished: false,
      startedAt: Date.now(),
      finishedAt: null,
      errors: [],
    } satisfies BulkCancelProgress, ShipmentService.BULK_CANCEL_TTL_S);

    await this.jobQueue.enqueue(
      COURIER_BULK_CANCEL_QUEUE,
      { companyId, batchId, mode, orderGids } satisfies BulkCancelJobPayload,
      { maxAttempts: 1 }, // per-order outcomes are recorded; no whole-batch retry
    );
    return { batchId, queued: orderGids.length };
  }

  /** Live counters for a bulk-cancel batch (polled by the client). */
  async getBulkCancelProgress(companyId: number, batchId: string): Promise<BulkCancelProgress> {
    const b = batchId ? await this.sharedState.get<BulkCancelProgress>(this.bulkCancelKey(batchId)) : null;
    // batchId embeds the company; guard against cross-tenant polling.
    if (!b || !batchId.startsWith(`bulkcancel-${companyId}-`)) {
      throw new NotFoundException('Unknown or expired batch.');
    }
    return b;
  }

  private async processBulkCancelJob(payload: BulkCancelJobPayload): Promise<void> {
    const key = this.bulkCancelKey(payload.batchId);
    // Seed from the shared record; if it expired/never reached us, rebuild one so
    // the modal still gets counters.
    const batch: BulkCancelProgress = (await this.sharedState.get<BulkCancelProgress>(key)) ?? {
      batchId: payload.batchId,
      mode: payload.mode,
      total: payload.orderGids.length,
      processed: 0,
      succeeded: 0,
      skipped: 0,
      failed: 0,
      finished: false,
      startedAt: Date.now(),
      finishedAt: null,
      errors: [],
    };
    const save = () => this.sharedState.set(key, batch, ShipmentService.BULK_CANCEL_TTL_S);
    const done = async (outcome: 'ok' | 'skip' | 'fail', err?: string) => {
      batch.processed++;
      if (outcome === 'ok') batch.succeeded++;
      else if (outcome === 'skip') batch.skipped++;
      else {
        batch.failed++;
        if (err && batch.errors.length < 20) batch.errors.push(err);
      }
      await save();
    };

    for (const gid of payload.orderGids) {
      try {
        if (payload.mode === 'unbook') {
          const shipment = await this.prisma.shipment.findFirst({
            where: { company_id: payload.companyId, shopify_order_gid: gid },
            select: { id: true, status: true, shopify_order_name: true },
          });
          // Nothing booked (or already in a terminal state) → nothing to unbook.
          if (
            !shipment ||
            ['delivered', 'returned', 'cancelled'].includes(shipment.status)
          ) {
            await done('skip');
            continue;
          }
          await this.ops.cancelBooking(payload.companyId, shipment.id);
          await done('ok');
        } else {
          await this.cancelOrderFully(payload.companyId, gid);
          await done('ok');
        }
      } catch (err) {
        await done('fail', `${gid}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    batch.finished = true;
    batch.finishedAt = Date.now();
    await save();
    // Boards refresh as soon as the batch lands (the worker's emit reaches the
    // browsers through the Redis socket adapter).
    this.notifyOrdersChanged(payload.companyId);
    this.logger.log(
      `Bulk cancel (${payload.mode}) complete (company ${payload.companyId}): ` +
        `succeeded=${batch.succeeded} skipped=${batch.skipped} ` +
        `failed=${batch.failed} of ${batch.total}`,
    );
  }

  /**
   * Fully cancel an ORDER: if it was booked, cancel the parcel at the courier
   * and mark the shipment cancelled; then cancel + archive the Shopify order
   * (and the local mirror). Deliberately does NOT blacklist the customer — this
   * is a plain cancellation, not an RTO/return. Every step is best-effort.
   */
  private async cancelOrderFully(companyId: number, orderGid: string): Promise<void> {
    const shipment = await this.prisma.shipment.findFirst({
      where: { company_id: companyId, shopify_order_gid: orderGid },
    });

    // Fail closed. A delivered order is never cancelled from here (its COD is
    // collected), and a parcel the courier already has can't be called back by a
    // cancel — the order stays as it is and the batch reports why.
    if (shipment && shipment.status === 'delivered') {
      throw new ConflictException(`${shipment.shopify_order_name ?? 'Order'} was delivered, so it can't be cancelled.`);
    }
    const PRE_PICKUP: ShipmentStatus[] = ['booked', 'ready_for_pickup', 'address_issue'];
    if (
      shipment &&
      shipment.courier_type !== 'manual' &&
      shipment.courier_tracking_number &&
      !shipment.received_at &&
      !['returned', 'cancelled', 'failed'].includes(shipment.status) &&
      !PRE_PICKUP.includes(shipment.status)
    ) {
      throw new ConflictException(
        `${shipment.shopify_order_name ?? 'Order'} is already with the courier (${shipment.status.replace(/_/g, ' ')}). Post a "Return to shipper" advice instead.`,
      );
    }

    // Cancel the parcel at the courier while it's still cancellable. `manual`
    // fulfilments have no courier booking / adapter — skip (getAdapter would throw).
    if (
      shipment &&
      shipment.courier_type !== 'manual' &&
      PRE_PICKUP.includes(shipment.status) &&
      shipment.courier_tracking_number
    ) {
      const adapter = this.registry.getAdapter(shipment.courier_type);
      if (adapter.cancelShipment) {
        const creds = await this.registry
          .requireCredentials(companyId, shipment.courier_type)
          .then((c) => c.creds)
          .catch(() => null);
        if (creds) {
          const r = await adapter
            .cancelShipment(creds, shipment.courier_tracking_number)
            .catch(() => ({ ok: false, raw: null }));
          if (!r.ok) {
            throw new ConflictException(
              `${shipment.shopify_order_name ?? 'Order'}: the courier did not accept the cancel, so the order was kept. Cancel it on the courier's portal first.`,
            );
          }
        }
      }
    }

    // A cancelled order earns no booking / packing / dispatch commission.
    if (shipment) {
      for (const kind of ['booked', 'packed', 'dispatched'] as const) {
        await this.attribution.remove(companyId, orderGid, kind);
      }
    }

    // Mark our shipment cancelled (kept as a record, not deleted).
    if (shipment && shipment.status !== 'cancelled') {
      await this.prisma.shipment
        .update({
          where: { id: shipment.id },
          data: { status: 'cancelled', cancelled_at: shipment.cancelled_at ?? new Date() },
        })
        .catch(() => undefined);
    }

    // Cancel + archive the Shopify order and the local mirror (no blacklist).
    await this.shopifyService.processOrderReturn(companyId, orderGid);
  }

  async listCouriersForCity(
    companyId: number,
    city: string,
  ): Promise<{ courierType: CourierType; cityCode: string; isDefault: boolean }[]> {
    // Offering couriers for a city = only the ones enabled for new bookings.
    const active = await this.registry.getBookableCouriers(companyId);
    return this.cityMapping.suggestCourier(companyId, city, active);
  }

  /**
   * Full tracking checkpoint history for a shipment — powers the in-app tracking
   * timeline where the courier's public page can't be embedded in an iframe
   * (Leopards). `supported:false` tells the UI to fall back to the embedded
   * portal page / "open in new tab" link (couriers whose page embeds fine).
   */
  async getTrackingHistory(companyId: number, shipmentId: number) {
    const shipment = await this.prisma.shipment.findFirst({
      where: { id: shipmentId, company_id: companyId },
      select: { courier_type: true, courier_tracking_number: true, status: true },
    });
    if (!shipment) throw new NotFoundException('Shipment not found.');
    const base = {
      courier: shipment.courier_type,
      trackingNumber: shipment.courier_tracking_number,
      status: shipment.status,
    };
    // `manual` has no courier adapter — there's no portal to query a history from.
    if (shipment.courier_type === 'manual') {
      return { ...base, supported: false, checkpoints: [] };
    }
    const adapter = this.registry.getAdapter(shipment.courier_type);
    if (!adapter?.queryTrackingHistory || !shipment.courier_tracking_number) {
      return { ...base, supported: false, checkpoints: [] };
    }
    const creds = await this.registry
      .getCredentials(companyId, shipment.courier_type)
      .catch(() => null);
    if (!creds) return { ...base, supported: false, checkpoints: [] };
    const checkpoints = await adapter
      .queryTrackingHistory(creds, shipment.courier_tracking_number)
      .catch(() => []);
    return { ...base, supported: true, checkpoints };
  }

  /**
   * Shared WHERE for the Orders board (queue list + select-all ids). Order-state
   * slices filter the mirror directly; a shipment-state (ShipmentStatus) resolves
   * to the orders whose CodesApp shipment has that status. Shipment-state views
   * do NOT force cancelled_at/archived_at null — a 'returned' order IS cancelled
   * + archived, yet must still appear under the Returned chip.
   */
  private async buildQueueWhere(
    companyId: number,
    search: string,
    status: QueueStatus,
    confirmation?: 'confirmed' | 'unconfirmed',
    courier?: CourierType,
    dateRange?: { from?: Date; to?: Date },
    // Multi-Store: restrict to orders from one connected store (the board's
    // "All stores" filter). `shopify_store_id` is a direct column on the order.
    store?: number,
  ): Promise<Prisma.ShopifyOrderWhereInput> {
    const storeClause: Prisma.ShopifyOrderWhereInput = store
      ? { shopify_store_id: store }
      : {};
    // Search matches order #, customer, phone, city — AND a courier tracking
    // number (so scanning/typing an AWB from a parcel label finds its order; the
    // Scan-to-find button decodes exactly this). Tracking lives on shipments, so
    // resolve matching orders' gids and fold them into the OR.
    let searchClause: Prisma.ShopifyOrderWhereInput = {};
    if (search) {
      // Search & filter conventions: classifySearch decides the extra
      // normalised matches. Phone = last 10 national digits, so 0300…, +92300…,
      // 92300… and "0300 123-4567" all hit the same order (the mirror stores
      // whatever Shopify sent). The raw text still ORs against every field.
      const cs = classifySearch(search);
      const or: Prisma.ShopifyOrderWhereInput[] = [
        { order_name: { contains: search } },
        { customer_name: { contains: search } },
        { phone: { contains: search } },
        { city: { contains: search } },
      ];
      if (cs.kind === 'phone' && cs.phoneTail && cs.phoneTail !== search) {
        or.push({ phone: { contains: cs.phoneTail } });
      }
      // Tracking numbers: >=4 chars (a 1-3 char prefix matches thousands of
      // AWBs), newest first, generous cap (was 100 and silently dropped hits).
      const trackHits =
        search.length >= 4
          ? await this.prisma.shipment.findMany({
              where: { company_id: companyId, courier_tracking_number: { contains: search } },
              select: { shopify_order_gid: true },
              orderBy: { id: 'desc' },
              take: 1000,
            })
          : [];
      if (trackHits.length) {
        or.push({
          shopify_order_gid: {
            in: [...new Set(trackHits.map((t) => t.shopify_order_gid))],
          },
        });
      }
      searchClause = { OR: or };
    }

    // Optional order-date window (the time-period selector). Filters the ORDERS
    // by shopify_created_at, applied on both the order-state and shipment-state
    // branches below.
    const dateClause: Prisma.ShopifyOrderWhereInput =
      dateRange && (dateRange.from || dateRange.to)
        ? {
            shopify_created_at: {
              ...(dateRange.from ? { gte: dateRange.from } : {}),
              ...(dateRange.to ? { lte: dateRange.to } : {}),
            },
          }
        : {};

    // Optional confirmation slice (To-book sub-tabs). Confirmed = the order was
    // manually confirmed OR the customer's confirmation-template reply was
    // 'confirmed'; unconfirmed = everything else (awaiting / no WhatsApp / none).
    const confirmationClause = await this.buildConfirmationClause(companyId, confirmation);

    if (SHIPMENT_STATUS_VALUES.includes(status) || LANE_STATUS_GROUPS[status]) {
      // A couple of tabs group two internal statuses: the Booked tab shows both
      // freshly-booked ('booked') and courier-confirmed ('ready_for_pickup')
      // parcels; the In transit tab absorbs the retired 'picked_up' (a pick is
      // just the first in-transit hop). Everything else is a 1:1 status match.
      const statusGroup: Partial<Record<string, ShipmentStatus[]>> = {
        booked: ['booked', 'ready_for_pickup'],
        in_transit: ['in_transit', 'picked_up'],
        // The Shipper-advice tab is the advice-flagged slice of 'attempted'.
        shipper_advice: ['attempted'],
        ...LANE_STATUS_GROUPS,
      };
      const statuses = statusGroup[status] ?? [status as ShipmentStatus];
      // Split 'attempted' from its advice-flagged slice (separate tabs):
      //   attempted       → only parcels NOT awaiting advice
      //   shipper_advice  → only parcels awaiting advice
      const adviceClause =
        status === 'shipper_advice'
          ? { shipper_advice_required_at: { not: null } }
          : status === 'attempted'
            ? { shipper_advice_required_at: null }
            : {};
      const hideArchivedEarly = [
        'delivered',
        'returned',
        'failed',
        'attempted',
        'shipper_advice',
        'needs_attention',
      ].includes(status);
      const gids = await this.resolveShipmentStatusGids(companyId, {
        statuses,
        adviceClause,
        courier,
        search: !!search,
        hideArchived: hideArchivedEarly,
        store,
        dateRange,
      });
      // Terminal-outcome tabs are actionable worklists: once the order is
      // closed (archived) the parcel's lifecycle is done and it belongs under
      // the Archived tab, not still cluttering these. Delivered is terminal too
      // — a delivered order whose Shopify order is archived is fully closed, so
      // it lives in Archived only (leaving Delivered = still-open delivered).
      // (Returned had 1493 rows of which ~1167 were already archived/received;
      // Delivered had ~8.3k archived of ~9.1k.)  Only the IN-FLIGHT tabs
      // (booked/in_transit/out_for_delivery/picked_up/ready_for_pickup) stay a
      // full record — those are open by definition anyway.
      // Terminal-outcome + attention worklists hide archived orders (the parcel
      // lifecycle is done); in-flight lanes stay a full record.
      const hideArchived = hideArchivedEarly;
      return {
        company_id: companyId,
        // A Shopify-cancelled order is closed — it shouldn't clutter ANY parcel
        // worklist (the order-state tabs already exclude it; the shipment-status
        // branch previously missed this, so cancelled returns/fails lingered).
        // EXCEPTION: while SEARCHING, span all states so a specific order is
        // findable by number/name even if cancelled/archived.
        ...(search ? {} : { cancelled_at: null }),
        ...(hideArchived && !search ? { archived_at: null } : {}),
        ...dateClause,
        ...storeClause,
        // AND (never spread): the status gid set, the confirmation gid set and
        // the search OR all key on shopify_order_gid / OR — spreading let the
        // later one silently overwrite the earlier.
        AND: [
          // No matches → an impossible filter (empty result), not "all".
          { shopify_order_gid: gids.length ? { in: gids } : { in: ['__none__'] } },
          searchClause,
          confirmationClause,
        ],
      };
    }

    // While searching, relax the archived exclusion so a specific order is
    // findable regardless of tab (e.g. a voided + archived order).
    const statusFilter: Prisma.ShopifyOrderWhereInput =
      status === 'archived'
        ? { archived_at: { not: null } }
        : status === 'unfulfilled'
          ? { fulfillment_status: 'unfulfilled', ...(search ? {} : { archived_at: null }) }
          : status === 'fulfilled'
            ? { fulfillment_status: { not: 'unfulfilled' }, ...(search ? {} : { archived_at: null }) }
            : search
              ? {}
              : { archived_at: null };

    // Courier filter on order-state tabs: the queue reads ORDERS (not shipments),
    // so resolve the orders that have a shipment on this courier and restrict to
    // them. An order with no shipment can't match a courier filter (by design).
    const courierClause: Prisma.ShopifyOrderWhereInput = {};
    if (courier) {
      const cs = await this.prisma.shipment.findMany({
        where: { company_id: companyId, courier_type: courier },
        select: { shopify_order_gid: true },
        take: 50000,
      });
      const cgids = cs.map((s) => s.shopify_order_gid);
      courierClause.shopify_order_gid = cgids.length ? { in: cgids } : { in: ['__none__'] };
    }

    // An order with an OPEN address_issue shipment belongs to the Address issue
    // tab ONLY — exclude it from To-book so a flagged wrong-address order stops
    // double-listing under Unfulfilled (all / confirmed / awaiting sub-tabs)
    // until it's resolved. Resolution releases it automatically: Resolve & book
    // flips the shipment to 'booked' (drops out of this set), Revert deletes the
    // shipment row. Top-level NOT so it never collides with the courier/
    // confirmation clauses, which both key on `shopify_order_gid`. Scoped to
    // 'unfulfilled' only — other tabs are unaffected.
    const addressIssueExclusion: Prisma.ShopifyOrderWhereInput = {};
    if (status === 'unfulfilled') {
      const flagged = await this.prisma.shipment.findMany({
        where: { company_id: companyId, status: 'address_issue' },
        select: { shopify_order_gid: true },
        take: 50000,
      });
      if (flagged.length) {
        addressIssueExclusion.NOT = {
          shopify_order_gid: { in: flagged.map((s) => s.shopify_order_gid) },
        };
      }
    }

    return {
      company_id: companyId,
      // While searching, include cancelled orders so a specific order (e.g. a
      // voided/returned one) is findable by number regardless of tab.
      ...(search ? {} : { cancelled_at: null }),
      ...statusFilter,
      ...dateClause,
      ...storeClause,
      // AND (never spread): courier + confirmation both key on
      // shopify_order_gid — spreading made the To-book Confirmed/Awaiting
      // sub-tab silently DROP the courier filter.
      AND: [courierClause, addressIssueExclusion, searchClause, confirmationClause],
    };
  }

  /**
   * Order gids for a shipment-status tab, with the ORDER-side filters
   * (cancelled / archived / store / date) applied in the same SQL via EXISTS,
   * so the list is only the orders that can actually appear. It used to fetch
   * every shipment of that status capped at 20,000 with no ORDER BY (Delivered
   * is ~9k and growing), so past the cap an arbitrary subset vanished from rows
   * AND counts. Falls back to the plain Prisma lookup if the raw query fails.
   */
  private async resolveShipmentStatusGids(
    companyId: number,
    o: {
      statuses: ShipmentStatus[];
      adviceClause: Prisma.ShipmentWhereInput;
      courier?: CourierType;
      search: boolean;
      hideArchived: boolean;
      store?: number;
      dateRange?: { from?: Date; to?: Date };
    },
  ): Promise<string[]> {
    const sc: Prisma.Sql[] = [
      Prisma.sql`s.company_id = ${companyId}`,
      Prisma.sql`s.status IN (${Prisma.join(o.statuses)})`,
    ];
    if ('shipper_advice_required_at' in o.adviceClause) {
      sc.push(
        o.adviceClause.shipper_advice_required_at === null
          ? Prisma.sql`s.shipper_advice_required_at IS NULL`
          : Prisma.sql`s.shipper_advice_required_at IS NOT NULL`,
      );
    }
    if (o.courier) sc.push(Prisma.sql`s.courier_type = ${o.courier}`);
    const oc: Prisma.Sql[] = [
      Prisma.sql`o.company_id = s.company_id`,
      Prisma.sql`o.shopify_order_gid = s.shopify_order_gid`,
    ];
    if (!o.search) oc.push(Prisma.sql`o.cancelled_at IS NULL`);
    if (o.hideArchived && !o.search) oc.push(Prisma.sql`o.archived_at IS NULL`);
    if (o.store) oc.push(Prisma.sql`o.shopify_store_id = ${o.store}`);
    if (o.dateRange?.from) oc.push(Prisma.sql`o.shopify_created_at >= ${o.dateRange.from}`);
    if (o.dateRange?.to) oc.push(Prisma.sql`o.shopify_created_at <= ${o.dateRange.to}`);
    try {
      const rows = await this.prisma.$queryRaw<{ g: string }[]>(Prisma.sql`
        SELECT s.shopify_order_gid AS g
        FROM shipments s
        WHERE ${Prisma.join(sc, ' AND ')}
          AND EXISTS (SELECT 1 FROM shopify_orders o WHERE ${Prisma.join(oc, ' AND ')})
        ORDER BY s.id DESC
        LIMIT 60000
      `);
      if (rows.length >= 60000) {
        this.logger.warn(`queue gid set truncated at 60000 (company ${companyId}, ${o.statuses.join(',')})`);
      }
      return rows.map((r) => r.g);
    } catch (e) {
      this.logger.warn(
        `resolveShipmentStatusGids raw query failed, falling back: ${e instanceof Error ? e.message : e}`,
      );
      const ships = await this.prisma.shipment.findMany({
        where: {
          company_id: companyId,
          status: { in: o.statuses },
          ...o.adviceClause,
          ...(o.courier ? { courier_type: o.courier } : {}),
        },
        select: { shopify_order_gid: true },
        orderBy: { id: 'desc' },
        take: 20000,
      });
      return ships.map((s) => s.shopify_order_gid);
    }
  }

  /** gid IN/NOT-IN the set of confirmed orders (manual_confirmed_at set OR a
   *  'confirmed' confirmation message). Empty clause when no confirmation slice. */
  private async buildConfirmationClause(
    companyId: number,
    confirmation?: 'confirmed' | 'unconfirmed',
  ): Promise<Prisma.ShopifyOrderWhereInput> {
    if (!confirmation) return {};
    const [manual, replied, paid] = await Promise.all([
      this.prisma.shopifyOrder.findMany({
        where: { company_id: companyId, manual_confirmed_at: { not: null } },
        select: { shopify_order_gid: true },
        take: 50000,
      }),
      this.prisma.shopifyOrderMessage.findMany({
        where: { company_id: companyId, status: 'confirmed' },
        select: { shopify_order_gid: true },
        take: 50000,
      }),
      // Prepaid (paid) orders are confirmed-by-default — nothing to confirm.
      // The row badge already treats them as 'confirmed'; the sub-tab filter
      // must agree or a paid order shows a Confirmed badge under Awaiting.
      this.prisma.shopifyOrder.findMany({
        where: { company_id: companyId, financial_status: 'paid' },
        select: { shopify_order_gid: true },
        take: 50000,
      }),
    ]);
    const confirmedGids = Array.from(
      new Set([
        ...manual.map((r) => r.shopify_order_gid),
        ...replied.map((r) => r.shopify_order_gid).filter((g): g is string => !!g),
        ...paid.map((r) => r.shopify_order_gid),
      ]),
    );
    if (confirmation === 'confirmed') {
      return { shopify_order_gid: confirmedGids.length ? { in: confirmedGids } : { in: ['__none__'] } };
    }
    return confirmedGids.length ? { shopify_order_gid: { notIn: confirmedGids } } : {};
  }

  /**
   * The fulfilment QUEUE — unfulfilled Shopify orders from the local mirror,
   * enriched with a suggested courier (per city, memoized so 50 rows don't fan
   * out to hundreds of queries) and any shipment already booked for the order.
   * Reads the mirror only; no Shopify call. Feeds Phase C bulk fulfilment.
   */
  /**
   * Live counts for the Orders board's four workload lanes, honouring the same
   * search / courier / date filters as the board itself.
   *
   * WHY: the board previously showed eleven status chips with NO counts, so the
   * only way to find where the day's work sat was to click each one in turn.
   * Each figure below reuses `buildQueueWhere`, so a lane count and the rows you
   * get when you open that lane can never disagree.
   */
  /**
   * Lane counts = 10 heavy COUNTs (shipment-status lanes resolve big gid
   * lists). They are asked for by every open Orders board, dashboard and
   * navbar bell on every `orders.changed` ping, so identical requests share
   * ONE in-flight query and a 15 s result cache (per process).
   */
  private readonly laneCountsInFlight = new Map<string, Promise<LaneCountsResult>>();
  private readonly laneCountsCache = new Map<string, { at: number; value: LaneCountsResult }>();

  async laneCounts(
    companyId: number,
    opts: {
      search?: string;
      courier?: CourierType;
      from?: Date;
      to?: Date;
      store?: number;
    } = {},
  ): Promise<LaneCountsResult> {
    const key = [
      companyId,
      (opts.search ?? '').trim(),
      opts.courier ?? '',
      opts.from?.getTime() ?? '',
      opts.to?.getTime() ?? '',
      opts.store ?? '',
    ].join('|');
    const hit = this.laneCountsCache.get(key);
    if (hit && Date.now() - hit.at < LANE_COUNTS_TTL_MS) return hit.value;
    const running = this.laneCountsInFlight.get(key);
    if (running) return running;
    const p = this.computeLaneCounts(companyId, opts)
      .then((value) => {
        this.laneCountsCache.set(key, { at: Date.now(), value });
        if (this.laneCountsCache.size > 500) {
          const cutoff = Date.now() - LANE_COUNTS_TTL_MS;
          for (const [k, v] of this.laneCountsCache) if (v.at < cutoff) this.laneCountsCache.delete(k);
        }
        return value;
      })
      .finally(() => this.laneCountsInFlight.delete(key));
    this.laneCountsInFlight.set(key, p);
    return p;
  }

  private async computeLaneCounts(
    companyId: number,
    opts: {
      search?: string;
      courier?: CourierType;
      from?: Date;
      to?: Date;
      store?: number;
    },
  ) {
    const search = (opts.search ?? '').trim();
    const range = { from: opts.from, to: opts.to };
    const countFor = async (
      status: QueueStatus,
      confirmation?: 'confirmed' | 'unconfirmed',
    ) =>
      this.prisma.shopifyOrder.count({
        where: await this.buildQueueWhere(
          companyId,
          search,
          status,
          confirmation,
          opts.courier,
          range,
          opts.store,
        ),
      });

    const [
      toBook,
      toBookConfirmed,
      inFlight,
      outForDelivery,
      needsAttention,
      addressIssue,
      returned,
      failed,
      shipperAdvice,
      delivered,
    ] = await Promise.all([
      countFor('unfulfilled'),
      countFor('unfulfilled', 'confirmed'),
      countFor('in_flight'),
      countFor('out_for_delivery'),
      countFor('needs_attention'),
      countFor('address_issue'),
      countFor('returned'),
      countFor('failed'),
      countFor('shipper_advice'),
      countFor('delivered'),
    ]);

    return {
      toBook: {
        total: toBook,
        confirmed: toBookConfirmed,
        awaiting: Math.max(0, toBook - toBookConfirmed),
      },
      inFlight: { total: inFlight, outForDelivery },
      needsAttention: {
        total: needsAttention,
        addressIssue,
        returned,
        failed,
        shipperAdvice,
      },
      delivered: { total: delivered },
    };
  }

  async listFulfillmentQueue(
    companyId: number,
    opts: {
      search?: string;
      page?: number;
      pageSize?: number;
      // Which slice to show. Order-state: 'unfulfilled' (default) = to book;
      // 'fulfilled' = shipped/record; 'all' = every open order; 'archived'.
      // Shipment-state (a ShipmentStatus, e.g. 'booked'/'in_transit'/'delivered'
      // /'returned'): orders whose CodesApp shipment has that status — the
      // Orders board's status chips. `includeFulfilled` is a back-compat alias.
      status?: QueueStatus;
      includeFulfilled?: boolean;
      // To-book sub-tab: only confirmed / only unconfirmed orders.
      confirmation?: 'confirmed' | 'unconfirmed';
      // Restrict to orders booked with a specific courier (Orders-board filter).
      courier?: CourierType;
      // Order-date window (time-period selector).
      from?: Date;
      to?: Date;
      // Restrict to exactly these order GIDs (the "Show selected" view) — ANDed
      // with every other filter above, so a selected row that no longer matches
      // the active tab/filters simply drops out rather than showing stale data.
      gids?: string[];
      // Row ordering. Defaults to 'oldest' — the board is a worklist, and the
      // order that has waited longest is the one that needs booking first.
      sort?: QueueSort;
      // Multi-Store: restrict to one connected store ("All stores" filter).
      store?: number;
    } = {},
  ) {
    const page = Math.max(1, Math.floor(opts.page ?? 1));
    const pageSize = Math.min(200, Math.max(1, Math.floor(opts.pageSize ?? 50)));
    const search = (opts.search ?? '').trim();
    const status = opts.status ?? (opts.includeFulfilled ? 'all' : 'unfulfilled');
    const baseWhere = await this.buildQueueWhere(
      companyId,
      search,
      status,
      opts.confirmation,
      opts.courier,
      { from: opts.from, to: opts.to },
      opts.store,
    );
    const where: Prisma.ShopifyOrderWhereInput =
      opts.gids && opts.gids.length
        ? { AND: [baseWhere, { shopify_order_gid: { in: opts.gids } }] }
        : opts.gids && opts.gids.length === 0
          ? { ...baseWhere, shopify_order_gid: { in: ['__none__'] } }
          : baseWhere;

    // Shop domain (once) for building a clickable Shopify-admin order link.
    const shopDomain = (
      await this.prisma.shopifyOrderConfig
        .findFirst({ where: { company_id: companyId }, select: { shop_domain: true } })
        .catch(() => null)
    )?.shop_domain?.replace(/^https?:\/\//, '').replace(/\/+$/, '') || null;

    // Multi-Store: label + domain per connected store, so each row shows its
    // store pill and links to the CORRECT store's admin (not always primary).
    const storeRows = await this.prisma.shopifyStore
      .findMany({
        where: { company_id: companyId, status: 'active' },
        orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
        select: { id: true, label: true, shop_domain: true, base_url: true },
      })
      .catch(() => []);
    const storeById = new Map(
      storeRows.map((s) => [
        s.id,
        {
          label: s.label || s.shop_domain || s.base_url || 'Store',
          domain: (s.shop_domain || '').replace(/^https?:\/\//, '').replace(/\/+$/, '') || null,
          baseUrl: s.base_url,
        },
      ]),
    );
    const multiStore = storeRows.length > 1;

    // Unique `id` tie-breaker: equal timestamps / equal totals used to make
    // OFFSET paging skip or repeat rows between pages.
    const orderBy: Prisma.ShopifyOrderOrderByWithRelationInput[] =
      opts.sort === 'newest'
        ? [{ shopify_created_at: 'desc' }, { id: 'desc' }]
        : opts.sort === 'value'
          ? [{ total_price: 'desc' }, { id: 'asc' }]
          : [{ shopify_created_at: 'asc' }, { id: 'asc' }];

    const [total, pageRows] = await Promise.all([
      this.prisma.shopifyOrder.count({ where }),
      this.prisma.shopifyOrder.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    // Exact order number ranks FIRST: "1001" also substring-matches #11001 /
    // #10012, which could push the one the agent meant off page 1.
    let rows = pageRows;
    const sq = classifySearch(search);
    if (page === 1 && sq.kind === 'order' && sq.orderNo) {
      const exact = await this.prisma.shopifyOrder.findMany({
        where: { AND: [where, { order_name: { in: [`#${sq.orderNo}`, sq.orderNo] } }] },
        orderBy: { id: 'desc' },
        take: 5,
      });
      if (exact.length) {
        const ids = new Set(exact.map((e) => e.id));
        rows = [...exact, ...pageRows.filter((r) => !ids.has(r.id))].slice(0, Math.max(pageSize, exact.length));
      }
    }

    // Existing shipments for this page's orders (so the UI shows "already
    // booked" and disables re-selection).
    const gids = rows.map((r) => r.shopify_order_gid);
    const shipments = gids.length
      ? await this.prisma.shipment.findMany({
          where: { company_id: companyId, shopify_order_gid: { in: gids } },
          select: {
            id: true,
            shopify_order_gid: true,
            status: true,
            courier_type: true,
            courier_tracking_number: true,
            last_status_reason: true,
            shipper_advice_status: true,
            shipper_advice_required_at: true,
            shipper_advice_required_raw: true,
            courier_slip_link: true,
          },
        })
      : [];
    const shipmentByGid = new Map(shipments.map((s) => [s.shopify_order_gid, s]));

    // Confirmation state per order (for the soft "not confirmed" flag). Truth =
    // the customer's own reply to the WhatsApp confirmation template
    // (shopify_order_messages.status: confirmed|pending|undeliverable|cancelled),
    // overridden to 'confirmed' when an agent manually confirmed the order.
    const orderMsgs = gids.length
      ? await this.prisma.shopifyOrderMessage.findMany({
          where: { company_id: companyId, shopify_order_gid: { in: gids } },
          select: { shopify_order_gid: true, status: true, updated_at: true },
          orderBy: { updated_at: 'desc' },
        })
      : [];
    const msgStatusByGid = new Map<string, string>();
    for (const m of orderMsgs) {
      // findMany is newest-first; keep the first (latest) per gid.
      if (!msgStatusByGid.has(m.shopify_order_gid)) {
        msgStatusByGid.set(m.shopify_order_gid, m.status);
      }
    }

    // Lifetime order count per customer phone (for the Customer popover's
    // "N orders"). One grouped count over this page's distinct phones.
    const phones = Array.from(
      new Set(rows.map((r) => r.phone).filter((p): p is string => !!p)),
    );
    const phoneCounts = phones.length
      ? await this.prisma.shopifyOrder.groupBy({
          by: ['phone'],
          where: { company_id: companyId, phone: { in: phones } },
          _count: { _all: true },
        })
      : [];
    const ordersByPhone = new Map(
      phoneCounts.map((c) => [c.phone, c._count._all]),
    );

    // Assigned agent names for this page.
    const userIds = Array.from(
      new Set(rows.map((r) => r.assigned_user_id).filter((v): v is number => v != null)),
    );
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds }, company_id: companyId },
          select: { id: true, name: true },
        })
      : [];
    const userById = new Map(users.map((u) => [u.id, u.name]));

    // Suggested courier, memoized per distinct city (suggestCourier is
    // query-heavy; the queue commonly repeats cities). Bookable set only, so a
    // deactivated courier is never suggested nor offered in the row/bulk picker.
    const active = await this.registry.getBookableCouriers(companyId);
    const suggestionCache = new Map<
      string,
      { courierType: CourierType; cityCode: string }[]
    >();
    // Full ranked list of couriers serving the city (default first). Top = the
    // suggestion; the rest let the UI offer a per-row/bulk courier override.
    const suggestFor = async (city: string | null) => {
      const key = (city ?? '').toLowerCase().trim();
      if (!key) return [];
      if (suggestionCache.has(key)) return suggestionCache.get(key)!;
      const s = await this.cityMapping.suggestCourier(companyId, city ?? '', active);
      const list = s.map((x) => ({ courierType: x.courierType, cityCode: x.cityCode }));
      suggestionCache.set(key, list);
      return list;
    };

    const out = [];
    for (const r of rows) {
      const serving = await suggestFor(r.city);
      const suggestion = serving[0] ?? null;
      const ship = shipmentByGid.get(r.shopify_order_gid) ?? null;
      const numericOrderId = r.shopify_order_gid.split('/').pop();
      const st = r.shopify_store_id != null ? storeById.get(r.shopify_store_id) ?? null : null;
      const rowDomain = st?.domain || shopDomain;
      out.push({
        orderGid: r.shopify_order_gid,
        orderName: r.order_name,
        // Clickable deep-link to the order in THIS order's store admin.
        adminUrl: r.shopify_order_gid.startsWith('woo://')
          ? wooAdminUrl(st?.baseUrl, r.shopify_order_gid)
          : rowDomain && numericOrderId
            ? `https://${rowDomain}/admin/orders/${numericOrderId}`
            : null,
        // Multi-Store identity for the row pill (null unless the tenant has >1).
        storeId: r.shopify_store_id ?? null,
        storeLabel: multiStore ? st?.label ?? null : null,
        customerName: r.customer_name,
        phone: r.phone,
        email: r.email,
        // Lifetime orders this customer (by phone) has placed — Customer popover.
        customerOrdersCount: r.phone ? ordersByPhone.get(r.phone) ?? 1 : null,
        city: r.city,
        address: [r.address1, r.address2].filter(Boolean).join(', ') || null,
        totalPrice: r.total_price == null ? null : Number(r.total_price),
        totalOutstanding: r.total_outstanding == null ? null : Number(r.total_outstanding),
        // Advance (partial payment) kept by CodesApp; totalOutstanding is the balance.
        advanceAmount: r.advance_amount == null ? null : Number(r.advance_amount),
        currency: r.currency,
        courierInvoiceNumber: r.courier_invoice_number ?? null,
        items: (r.line_items as unknown) ?? [],
        itemsSummary: r.line_items_summary,
        financialStatus: r.financial_status,
        fulfillmentStatus: r.fulfillment_status,
        // 'confirmed' | 'no_response' | 'pending' | 'undeliverable' |
        // 'cancelled' | 'none'. Manual confirm wins; then the agent's
        // "no response" marker; then PREPAID orders are confirmed by default
        // (paid up front → nothing to confirm); else the customer's
        // confirmation-template reply; else 'none' (never attempted).
        confirmationStatus: r.manual_confirmed_at
          ? 'confirmed'
          : r.no_response_at
          ? 'no_response'
          : (r.financial_status ?? '').toLowerCase() === 'paid'
          ? 'confirmed'
          : (msgStatusByGid.get(r.shopify_order_gid) ?? 'none'),
        archived: r.archived_at != null,
        createdAt: r.shopify_created_at,
        suggestedCourier: suggestion?.courierType ?? null,
        suggestedCityCode: suggestion?.cityCode ?? null,
        // Every courier serving this city (default first) — the UI's per-row and
        // bulk courier override picks from here.
        availableCouriers: serving.map((s) => s.courierType),
        // No mapping for this city on any active courier → booking will refuse;
        // surface it so the agent can add a mapping or pick manually.
        needsCityMapping: !suggestion,
        shipment: ship
          ? {
              id: ship.id,
              status: ship.status,
              courierType: ship.courier_type,
              trackingNumber: ship.courier_tracking_number,
              // Public courier-portal tracking page for this parcel (so the
              // board can open it in a popup). Null when there's no tracking
              // number yet or the courier has no public tracking URL.
              trackingUrl: ship.courier_tracking_number
                ? courierTrackingUrl(ship.courier_type, ship.courier_tracking_number) ?? null
                : null,
              // Why the parcel is attempted/failed (courier reason) + the advice
              // already sent, so the board can show it and gate the advice action.
              lastStatusReason: ship.last_status_reason,
              shipperAdviceStatus: ship.shipper_advice_status,
              // Courier is awaiting shipper advice on this attempted parcel
              // (drives the amber row badge + the Shipper-advice tab). The raw
              // triggering status is shown so the operator sees WHY.
              shipperAdviceRequiredAt: ship.shipper_advice_required_at
                ? ship.shipper_advice_required_at.toISOString()
                : null,
              shipperAdviceRequiredRaw: ship.shipper_advice_required_raw,
              slipLink: ship.courier_slip_link,
            }
          : null,
        assignedUserId: r.assigned_user_id,
        assignedName: r.assigned_user_id ? userById.get(r.assigned_user_id) ?? null : null,
      });
    }
    return { rows: out, total, page, pageSize, multiStore };
  }

  /**
   * All order GIDs matching a queue filter (for "select all N across pages").
   * Lean — GIDs only, capped. The caller's bulk action validates eligibility.
   */
  async listQueueIds(
    companyId: number,
    opts: {
      search?: string;
      status?: QueueStatus;
      confirmation?: 'confirmed' | 'unconfirmed';
      courier?: CourierType;
      from?: Date;
      to?: Date;
      store?: number;
    } = {},
  ): Promise<string[]> {
    const search = (opts.search ?? '').trim();
    const status = opts.status ?? 'unfulfilled';
    const where = await this.buildQueueWhere(
      companyId,
      search,
      status,
      opts.confirmation,
      opts.courier,
      { from: opts.from, to: opts.to },
      opts.store,
    );
    const rows = await this.prisma.shopifyOrder.findMany({
      where,
      select: { shopify_order_gid: true },
      take: 5000,
    });
    return rows.map((r) => r.shopify_order_gid);
  }

  /**
   * Per-courier delivery performance over a date range (by order date). Reads
   * the ORDERS mirror — the `tracking_company` + `delivery_status` captured
   * from Shopify fulfillments/* webhooks — so it covers EVERY order (including
   * ones fulfilled outside CodesApp), not just app-booked shipments. Courier =
   * the store's `tracking_company` label. Also a per-city breakdown so the
   * tenant can see which courier delivers best where.
   */
  async courierPerformance(companyId: number, from: Date, to: Date, store?: number) {
    const storeClause = store ? Prisma.sql`AND o.shopify_store_id = ${store}` : Prisma.empty;
    const n = (v: bigint | number | null): number => (v == null ? 0 : Number(v));
    // Performance reads the SHIPMENTS table — the SAME authoritative source as
    // the Courier-payments tab (kept current by the courier status-sync +
    // webhooks) — so the two never disagree. (It used to read the orders mirror's
    // delivery_status, which the status-sync can't refresh for parcels with no
    // Shopify fulfilment link, making performance lag payments.) Joined to the
    // orders mirror only for the order date + destination city. Cancelled parcels
    // are excluded; a RETURN is the shipment reaching 'returned' (courier RTO),
    // a FAILED is a failed/attempted delivery, everything else in-flight is
    // in-progress. Grouped by the real courier, so Rocket bookings routed to a
    // sub-carrier still count under the courier the shipment was booked with.
    const DELIVERED = `(s.status = 'delivered')`;
    // RETURN = physically returned to us (human-confirmed receipt). A received
    // RTO is cancelled + archived on Shopify, which mirrors back and overwrites
    // the shipment status to 'cancelled' — so `received_at` (NOT the status) is
    // the only durable signal that a parcel actually came back. This is the
    // figure the Return column/rate is built on.
    const RECEIVED = `(s.received_at IS NOT NULL)`;
    // Failed-delivery family + courier-confirmed hand-backs still OUT (not yet
    // physically received). received_at IS NULL keeps these disjoint from
    // RECEIVED. These + RECEIVED together = all failures (the Fail column).
    // NOTE: 'address_issue' is deliberately EXCLUDED — it's a pre-dispatch admin
    // flag (bad/incomplete address), never booked with a courier and never
    // fulfilled in Shopify, so it's not a courier delivery failure or an RTO.
    const FAILED_PENDING = `(s.received_at IS NULL AND s.status IN ('failed','attempted'))`;
    const RETURNED_PENDING = `(s.received_at IS NULL AND s.status = 'returned')`;
    const INPROG = `(s.received_at IS NULL AND s.status IN ('booked','in_transit','out_for_delivery','picked_up','ready_for_pickup'))`;
    // Keep received RTOs even though they end up status='cancelled'; drop
    // genuinely-voided parcels (cancelled, never physically received) AND
    // never-dispatched address_issue parcels (unfulfilled — not a courier
    // outcome), so neither skews the per-courier delivery/fail rates.
    const POP = Prisma.raw(
      `((s.status <> 'cancelled' AND s.status <> 'address_issue') OR s.received_at IS NOT NULL)`,
    );
    const label = (courier: string) =>
      COURIER_DISPLAY_NAME[courier as CourierType] ?? courier;

    type Agg = {
      courier: string;
      total: bigint | number;
      delivered: bigint | number;
      received: bigint | number;
      failed_pending: bigint | number;
      returned_pending: bigint | number;
      in_progress: bigint | number;
      avg_lead_hours: number | null;
    };
    const rows = await this.prisma.$queryRaw<Agg[]>(Prisma.sql`
      SELECT s.courier_type AS courier,
        COUNT(*) AS total,
        SUM(${Prisma.raw(DELIVERED)}) AS delivered,
        SUM(${Prisma.raw(RECEIVED)}) AS received,
        SUM(${Prisma.raw(FAILED_PENDING)}) AS failed_pending,
        SUM(${Prisma.raw(RETURNED_PENDING)}) AS returned_pending,
        SUM(${Prisma.raw(INPROG)}) AS in_progress,
        AVG(CASE WHEN ${Prisma.raw(DELIVERED)} AND s.delivered_at IS NOT NULL AND o.shopify_created_at IS NOT NULL
              THEN TIMESTAMPDIFF(HOUR, o.shopify_created_at, s.delivered_at) END) AS avg_lead_hours
      FROM shipments s
      JOIN shopify_orders o
        ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
      WHERE s.company_id = ${companyId} AND ${POP}
        AND o.shopify_created_at BETWEEN ${from} AND ${to}
        ${storeClause}
      GROUP BY s.courier_type
    `);

    const couriers = rows.map((r) => {
      const delivered = n(r.delivered);
      const received = n(r.received); // physically returned (the Return column)
      const failedPending = n(r.failed_pending);
      const returnedPending = n(r.returned_pending);
      const total = n(r.total);
      // All failures = still-out failed/returned parcels + physically-received
      // RTOs. Keeps the Fail count whole (received returns ARE failures) even
      // after the Shopify cancel flips their status to 'cancelled'.
      const failed = failedPending + returnedPending + received;
      // Delivery / fail rates over RESOLVED parcels (in-progress excluded).
      const resolved = delivered + failed;
      return {
        courier: label(r.courier),
        courierType: r.courier, // raw enum value, for the parcel drill-down
        total,
        delivered,
        failed,
        // Return column = ONLY physically-returned parcels, as requested.
        returned: received,
        returnedReceived: received,
        inProgress: n(r.in_progress),
        deliveryRate: resolved ? delivered / resolved : null,
        failRate: resolved ? failed / resolved : null,
        // Return rate = physically-returned ÷ total handed to the courier in
        // the period.
        returnRate: total ? received / total : null,
        avgLeadDays: r.avg_lead_hours != null ? Number(r.avg_lead_hours) / 24 : null,
      };
    });

    type CityAgg = {
      city: string | null;
      courier: string;
      total: bigint | number;
      delivered: bigint | number;
      returned: bigint | number;
      failed: bigint | number;
    };
    const cityRows = await this.prisma.$queryRaw<CityAgg[]>(Prisma.sql`
      SELECT o.city AS city, s.courier_type AS courier,
        COUNT(*) AS total,
        SUM(${Prisma.raw(DELIVERED)}) AS delivered,
        SUM(${Prisma.raw(RECEIVED)}) AS returned,
        SUM(${Prisma.raw(FAILED_PENDING)} + ${Prisma.raw(RETURNED_PENDING)}) AS failed
      FROM shipments s
      JOIN shopify_orders o
        ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
      WHERE s.company_id = ${companyId} AND ${POP}
        AND o.city IS NOT NULL AND o.city <> ''
        AND o.shopify_created_at BETWEEN ${from} AND ${to}
        ${storeClause}
      GROUP BY o.city, s.courier_type
    `);
    // City is customer-typed free text ("North Karachi", "karachi pakistan",
    // "saddar karachi", typos, mixed casing), so grouping by the raw string
    // splinters one real city into dozens of near-duplicate rows. Resolve every
    // raw city onto a CANONICAL Pakistani city (the seeded courier city list)
    // via CityCanonicalizerService, then group by that — the display label is
    // the canonical Title-cased name. Unresolved cities keep their cleaned text.
    const canon = await this.cityCanonicalizer.canonicalizeMany(
      cityRows.map((c) => (c.city as string).trim()),
    );
    const byCity = new Map<
      string,
      {
        city: string;
        total: number;
        couriers: Map<
          string,
          { courier: string; total: number; delivered: number; returned: number; failed: number }
        >;
      }
    >();
    for (const c of cityRows) {
      const raw = (c.city as string).trim();
      const resolved = canon.get(raw);
      const key = resolved?.key || raw.toLowerCase();
      if (!key) continue;
      let entry = byCity.get(key);
      if (!entry) {
        entry = { city: resolved?.display || raw, total: 0, couriers: new Map() };
        byCity.set(key, entry);
      }
      const delivered = n(c.delivered);
      const returned = n(c.returned);
      const failed = n(c.failed);
      const total = n(c.total);
      entry.total += total;
      const cl = label(c.courier);
      const cur = entry.couriers.get(cl);
      if (cur) {
        cur.total += total;
        cur.delivered += delivered;
        cur.returned += returned;
        cur.failed += failed;
      } else {
        entry.couriers.set(cl, { courier: cl, total, delivered, returned, failed });
      }
    }
    const cities = Array.from(byCity.values())
      .map((e) => ({
        city: e.city,
        total: e.total,
        couriers: Array.from(e.couriers.values()).map((c) => {
          const res = c.delivered + c.returned + c.failed;
          return {
            courier: c.courier,
            total: c.total,
            delivered: c.delivered,
            returned: c.returned,
            failed: c.failed,
            deliveryRate: res ? c.delivered / res : null,
          };
        }),
      }))
      .sort((a, b) => b.total - a.total);

    return { couriers, cities };
  }

  /**
   * Drill-down behind a courier scorecard cell: the actual parcels in a given
   * bucket (received / in-return / delivered) for one courier over the same
   * window as courierPerformance. Reuses the EXACT bucket SQL fragments above so
   * the list always matches the scorecard counts. `courier` is the raw
   * courier_type enum value (e.g. 'rocket'), as returned in each perf row's
   * `courierType`.
   */
  async courierPerformanceParcels(
    companyId: number,
    opts: { courier: string; bucket: 'received' | 'in_return' | 'delivered'; from: Date; to: Date; store?: number },
  ) {
    const RECEIVED = `(s.received_at IS NOT NULL)`;
    // 'address_issue' is EXCLUDED — never-dispatched, unfulfilled orders are not
    // "in return" (matches courierPerformance's FAILED_PENDING / POP).
    const IN_RETURN = `(s.received_at IS NULL AND s.status IN ('failed','attempted','returned'))`;
    const DELIVERED = `(s.status = 'delivered')`;
    const POP = `((s.status <> 'cancelled' AND s.status <> 'address_issue') OR s.received_at IS NOT NULL)`;
    const bucketSql =
      opts.bucket === 'received' ? RECEIVED : opts.bucket === 'delivered' ? DELIVERED : IN_RETURN;
    type Row = {
      order_name: string | null;
      tracking: string | null;
      status: string | null;
      received_at: Date | null;
      delivered_at: Date | null;
      customer_name: string | null;
      city: string | null;
      total_price: Prisma.Decimal | number | null;
      currency: string | null;
    };
    const rows = await this.prisma.$queryRaw<Row[]>(Prisma.sql`
      SELECT s.shopify_order_name AS order_name,
        s.courier_tracking_number AS tracking,
        s.status AS status,
        s.received_at AS received_at,
        s.delivered_at AS delivered_at,
        o.customer_name AS customer_name,
        o.city AS city,
        o.total_price AS total_price,
        o.currency AS currency
      FROM shipments s
      JOIN shopify_orders o
        ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
      WHERE s.company_id = ${companyId} AND ${Prisma.raw(POP)}
        AND s.courier_type = ${opts.courier}
        AND ${Prisma.raw(bucketSql)}
        AND o.shopify_created_at BETWEEN ${opts.from} AND ${opts.to}
        ${opts.store ? Prisma.sql`AND o.shopify_store_id = ${opts.store}` : Prisma.empty}
      ORDER BY COALESCE(s.received_at, s.delivered_at, s.booked_at) DESC
      LIMIT 1000
    `);
    return rows.map((r) => ({
      orderName: r.order_name || '',
      tracking: r.tracking || null,
      status: r.status || null,
      receivedAt: r.received_at ? r.received_at.toISOString() : null,
      deliveredAt: r.delivered_at ? r.delivered_at.toISOString() : null,
      customerName: r.customer_name || null,
      city: r.city || null,
      amount: r.total_price == null ? null : Number(r.total_price),
      currency: r.currency || null,
    }));
  }

  /**
   * The Shipments list — server-side filtered + paginated. Was previously a
   * flat `take: 200` with the status tabs filtered client-side; with thousands
   * of shipments that meant the tabs (and Refresh) only ever saw the 200
   * newest-by-created_at rows, so most statuses looked empty. Filtering +
   * paging on the server fixes that. `needsAttention` = an unmappable courier
   * status on a still-booked row, or a booking error.
   */
  /**
   * Staging summary for the Dispatch tab's "ready to manifest" lane: per courier,
   * how many booked/ready parcels are waiting for a loadsheet, how many already
   * carry a courier tracking number (so are actually manifestable now), and the
   * age of the OLDEST one — so a parcel stranded in staging for weeks surfaces
   * instead of sitting there silently. Same worklist as
   * listShipments({ loadsheetPending: true }), aggregated.
   */
  async loadsheetStagingSummary(companyId: number) {
    const rows = await this.prisma.$queryRaw<
      Array<{
        courier: CourierType;
        total: bigint | number;
        with_tracking: bigint | number;
        oldest: Date | null;
      }>
    >(Prisma.sql`
      SELECT courier_type AS courier,
        COUNT(*) AS total,
        SUM(CASE WHEN courier_tracking_number IS NOT NULL
                  AND courier_tracking_number <> '' THEN 1 ELSE 0 END) AS with_tracking,
        MIN(created_at) AS oldest
      FROM shipments
      WHERE company_id = ${companyId}
        AND status IN ('booked', 'ready_for_pickup')
        AND loadsheet_batch_id IS NULL
        AND is_replacement = 0
      GROUP BY courier_type
    `);
    const n = (v: bigint | number | null): number => (v == null ? 0 : Number(v));
    const now = Date.now();
    const couriers = rows.map((r) => ({
      courier: r.courier,
      total: n(r.total),
      withTracking: n(r.with_tracking),
      oldestDays: r.oldest
        ? Math.floor((now - new Date(r.oldest).getTime()) / 86_400_000)
        : null,
    }));
    return {
      couriers,
      totals: {
        total: couriers.reduce((a, c) => a + c.total, 0),
        withTracking: couriers.reduce((a, c) => a + c.withTracking, 0),
      },
    };
  }

  async listShipments(
    companyId: number,
    filters: {
      status?: ShipmentStatus;
      courierType?: CourierType;
      needsAttention?: boolean;
      // Only booked shipments not yet on a loadsheet — the Shipments tab's
      // worklist ("generate a loadsheet for these").
      loadsheetPending?: boolean;
      // Shipment-date window (time-period selector).
      from?: Date;
      to?: Date;
      page?: number;
      pageSize?: number;
      // Multi-Store: one connected store (shipments carry shopify_store_id).
      store?: number;
      // Order # / tracking / city.
      search?: string;
    } = {},
  ) {
    const page = Math.max(1, Math.floor(filters.page ?? 1));
    const pageSize = Math.min(200, Math.max(1, Math.floor(filters.pageSize ?? 50)));
    const sq = classifySearch(filters.search);
    const searchOr: Prisma.ShipmentWhereInput[] = sq.raw
      ? [
          { shopify_order_name: { contains: sq.orderNo ?? sq.raw } },
          { courier_tracking_number: { contains: sq.raw } },
          { destination_city: { contains: sq.raw } },
        ]
      : [];
    const where: Prisma.ShipmentWhereInput = {
      company_id: companyId,
      ...(filters.store ? { shopify_store_id: filters.store } : {}),
      ...(searchOr.length ? { AND: [{ OR: searchOr }] } : {}),
      // Replacements live on their own Dispatch board, never the normal worklist.
      is_replacement: false,
      ...(filters.courierType ? { courier_type: filters.courierType } : {}),
      ...(filters.from || filters.to
        ? {
            created_at: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lte: filters.to } : {}),
            },
          }
        : {}),
      ...(filters.loadsheetPending
        ? // Loadsheet worklist: booked OR ready_for_pickup (both are still
          // pre-dispatch and manifestable), not yet on a loadsheet.
          { status: { in: ['booked', 'ready_for_pickup'] }, loadsheet_batch_id: null }
        : filters.needsAttention
        ? {
            OR: [
              { booking_error: { not: null } },
              {
                AND: [
                  { last_courier_status_raw: { not: null } },
                  { status: 'booked' },
                ],
              },
            ],
          }
        : filters.status
          ? { status: filters.status }
          : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.shipment.count({ where }),
      this.prisma.shipment.findMany({
        where,
        orderBy: { created_at: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    // Enrich with order-mirror fields (customer name + items summary + a city
    // fallback) so the Shipments table can show the same columns as the Orders
    // board. One extra query keyed by this page's order gids.
    const gids = rows.map((r) => r.shopify_order_gid);
    const orders = gids.length
      ? await this.prisma.shopifyOrder.findMany({
          where: { company_id: companyId, shopify_order_gid: { in: gids } },
          select: {
            shopify_order_gid: true,
            customer_name: true,
            phone: true,
            city: true,
            line_items_summary: true,
            total_price: true,
            total_outstanding: true,
            currency: true,
          },
        })
      : [];
    const byGid = new Map(orders.map((o) => [o.shopify_order_gid, o]));
    const enriched = rows.map((r) => {
      const o = byGid.get(r.shopify_order_gid);
      return {
        ...r,
        customer_name: o?.customer_name ?? null,
        phone: o?.phone ?? null,
        order_city: o?.city ?? r.destination_city ?? null,
        items_summary: o?.line_items_summary ?? null,
        total_price: o?.total_price == null ? null : Number(o.total_price),
        total_outstanding: o?.total_outstanding == null ? null : Number(o.total_outstanding),
        currency: o?.currency ?? null,
      };
    });
    return { rows: enriched, total, page, pageSize };
  }

  async getShipment(companyId: number, id: number) {
    const row = await this.prisma.shipment.findFirst({
      where: { id, company_id: companyId },
    });
    if (!row) throw new NotFoundException('Shipment not found');
    return row;
  }

  /**
   * Courier pending payments, split into two buckets per courier:
   *  - RECEIVABLE: COD owed NOW = delivered, unsettled parcels that still carry
   *    an outstanding balance (>0). Count matches the amount (already-settled /
   *    prepaid delivered parcels have 0 balance and drop out).
   *  - WITH COURIER (in transit): parcels still out (booked/in_transit/out for
   *    delivery/attempted/failed/…) — not collectable yet; shown as a count +
   *    the COD expected once they deliver. Returned/cancelled are excluded.
   * Everything is scoped to `courier_settled_at IS NULL` (unreconciled).
   */
  async courierPendingPayments(companyId: number, store?: number) {
    const storeClause = store ? Prisma.sql`AND o.shopify_store_id = ${store}` : Prisma.empty;
    const n = (v: bigint | number | string | null): number =>
      v == null ? 0 : Number(v);
    // Aging is measured from delivery (falling back to the row's last update if
    // a courier never sent a delivered_at). Buckets: 0-15 / 16-30 / 31-60 / 60+.
    const ageDays = Prisma.sql`DATEDIFF(NOW(), COALESCE(s.delivered_at, s.updated_at))`;
    const receivableRow = Prisma.sql`s.status = 'delivered' AND COALESCE(o.total_outstanding,0) > 0`;
    const rows = await this.prisma.$queryRaw<
      Array<{
        courier: CourierType;
        receivable: string | number | null;
        receivable_count: bigint | number;
        age_0_15: string | number | null;
        age_16_30: string | number | null;
        age_31_60: string | number | null;
        age_60_plus: string | number | null;
        oldest_days: bigint | number | null;
        in_transit_count: bigint | number;
        in_transit_expected: string | number | null;
        currency: string | null;
      }>
    >(Prisma.sql`
      SELECT s.courier_type AS courier,
        SUM(CASE WHEN ${receivableRow}
              THEN o.total_outstanding ELSE 0 END) AS receivable,
        SUM(CASE WHEN ${receivableRow}
              THEN 1 ELSE 0 END) AS receivable_count,
        SUM(CASE WHEN ${receivableRow} AND ${ageDays} <= 15
              THEN o.total_outstanding ELSE 0 END) AS age_0_15,
        SUM(CASE WHEN ${receivableRow} AND ${ageDays} BETWEEN 16 AND 30
              THEN o.total_outstanding ELSE 0 END) AS age_16_30,
        SUM(CASE WHEN ${receivableRow} AND ${ageDays} BETWEEN 31 AND 60
              THEN o.total_outstanding ELSE 0 END) AS age_31_60,
        SUM(CASE WHEN ${receivableRow} AND ${ageDays} > 60
              THEN o.total_outstanding ELSE 0 END) AS age_60_plus,
        MAX(CASE WHEN ${receivableRow} THEN ${ageDays} END) AS oldest_days,
        SUM(CASE WHEN s.status <> 'delivered' THEN 1 ELSE 0 END) AS in_transit_count,
        SUM(CASE WHEN s.status <> 'delivered' THEN COALESCE(o.total_outstanding,0) ELSE 0 END) AS in_transit_expected,
        MAX(o.currency) AS currency
      FROM shipments s
      LEFT JOIN shopify_orders o
        ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
      WHERE s.company_id = ${companyId}
        AND s.courier_settled_at IS NULL
        AND s.status IN (${Prisma.join(PAYMENT_ACTIVE_STATUSES)})
        AND ${PAYMENT_DEAD_EXCLUSION}
        ${storeClause}
      GROUP BY s.courier_type
    `);
    const couriers = rows
      .map((r) => ({
        courier: r.courier,
        receivable: n(r.receivable),
        receivableCount: n(r.receivable_count),
        // Receivable split by how long it has been owed — the lens the panel
        // previously had no way to show at all.
        aging: {
          d0_15: n(r.age_0_15),
          d16_30: n(r.age_16_30),
          d31_60: n(r.age_31_60),
          d60plus: n(r.age_60_plus),
        },
        oldestDays: r.oldest_days == null ? null : n(r.oldest_days),
        inTransitCount: n(r.in_transit_count),
        inTransitExpected: n(r.in_transit_expected),
        currency: r.currency,
      }))
      // Drop couriers with nothing outstanding and nothing in transit.
      .filter((c) => c.receivableCount > 0 || c.inTransitCount > 0);
    const currency = couriers.find((c) => c.currency)?.currency ?? null;

    // Delivered parcels that owe nothing (prepaid, or already paid in Shopify)
    // are never stamped settled — correctly excluded from every figure above,
    // but they accumulate forever, so the panel surfaces them as housekeeping.
    const unstampedRows = await this.prisma.$queryRaw<Array<{ c: bigint | number }>>(
      Prisma.sql`
        SELECT COUNT(*) AS c
        FROM shipments s
        LEFT JOIN shopify_orders o
          ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
        WHERE s.company_id = ${companyId}
          AND s.status = 'delivered'
          AND s.courier_settled_at IS NULL
          AND COALESCE(o.total_outstanding,0) = 0
          ${storeClause}
      `,
    );

    const sumAging = (k: 'd0_15' | 'd16_30' | 'd31_60' | 'd60plus') =>
      couriers.reduce((acc, c) => acc + c.aging[k], 0);

    return {
      couriers,
      totals: {
        receivable: couriers.reduce((s, c) => s + c.receivable, 0),
        receivableCount: couriers.reduce((s, c) => s + c.receivableCount, 0),
        inTransitCount: couriers.reduce((s, c) => s + c.inTransitCount, 0),
        inTransitExpected: couriers.reduce((s, c) => s + c.inTransitExpected, 0),
        aging: {
          d0_15: sumAging('d0_15'),
          d16_30: sumAging('d16_30'),
          d31_60: sumAging('d31_60'),
          d60plus: sumAging('d60plus'),
        },
        oldestDays: couriers.reduce<number | null>(
          (acc, c) =>
            c.oldestDays == null ? acc : acc == null ? c.oldestDays : Math.max(acc, c.oldestDays),
          null,
        ),
      },
      unstampedCount: n(unstampedRows[0]?.c ?? 0),
      currency,
    };
  }

  /**
   * Housekeeping: stamp every delivered parcel that owes nothing as settled.
   *
   * These are prepaid (or Shopify-paid) orders with no COD to remit. They never
   * appear in the receivable, but without this they stay unsettled forever. Done
   * as one JOINed UPDATE because the zero-balance test lives on the orders
   * mirror, which `updateMany` cannot reach.
   */
  async settleZeroValueDelivered(companyId: number): Promise<{ settled: number }> {
    const settled = await this.prisma.$executeRaw(Prisma.sql`
      UPDATE shipments s
      JOIN shopify_orders o
        ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
      SET s.courier_settled_at = NOW()
      WHERE s.company_id = ${companyId}
        AND s.status = 'delivered'
        AND s.courier_settled_at IS NULL
        AND COALESCE(o.total_outstanding,0) = 0
    `);
    return { settled };
  }

  /**
   * Standing list of COD shortfalls — parcels where the courier's own statement
   * paid LESS than the order says was owed.
   *
   * Reconciling already computes this per line (`codMismatch`), but it was only
   * ever shown once, inside the apply dialog, and then discarded. The reconciled
   * lines are persisted on `courier_invoices.lines`, so the standing list is a
   * read over data we already store — no new table and no migration.
   *
   * Only APPLIED statements count: a parsed-but-unapplied upload is a draft, and
   * its discrepancies aren't real losses yet.
   */
  async courierShortfalls(companyId: number, opts: { includeResolved?: boolean } = {}) {
    // EVERY applied statement, in id-keyed batches of 200 (it used to read only
    // the latest 200, so shortfalls on older statements silently vanished from
    // the list AND the headline totals). Only mismatched lines are kept.
    const select = {
      id: true,
      courier_type: true,
      invoice_number: true,
      report_date: true,
      created_at: true,
      currency: true,
      lines: true,
    } as const;
    const invoices: Array<Prisma.CourierInvoiceGetPayload<{ select: typeof select }>> = [];
    for (let cursor: number | undefined; ; ) {
      const batch = await this.prisma.courierInvoice.findMany({
        where: { company_id: companyId, status: 'applied', ...(cursor ? { id: { lt: cursor } } : {}) },
        orderBy: { id: 'desc' },
        take: 200,
        select,
      });
      invoices.push(...batch);
      if (batch.length < 200) break;
      cursor = batch[batch.length - 1].id;
    }

    const items: ShortfallItem[] = [];
    // Cleared lines hidden by the default view (so the UI can say "N cleared
    // hidden" instead of the false "No shortfalls found").
    let resolvedHidden = 0;
    for (const inv of invoices) {
      const lines = Array.isArray(inv.lines)
        ? (inv.lines as unknown as Array<Record<string, unknown>>)
        : [];
      for (const l of lines) {
        if (l.codMismatch !== true) continue;
        const expected = Number(l.expectedCod);
        const paid = Number(l.codAmount);
        if (!Number.isFinite(expected) || !Number.isFinite(paid)) continue;
        const shortfall = expected - paid;
        // Only UNDER-payments are a loss. An overpayment is the courier's
        // problem to reclaim, and mixing the two would net away real shortfalls.
        if (shortfall <= 0.5) continue;
        const resolution =
          typeof l.shortfallResolution === 'string'
            ? (l.shortfallResolution as ShortfallItem['resolution'])
            : null;
        // Resolved ("cleared") lines drop off the standing list unless asked for.
        if (resolution && !opts.includeResolved) {
          resolvedHidden++;
          continue;
        }
        items.push({
          invoiceId: inv.id,
          courier: inv.courier_type,
          invoiceNumber: inv.invoice_number,
          statementDate: (inv.report_date ?? inv.created_at).toISOString(),
          orderName: typeof l.orderName === 'string' ? l.orderName : null,
          trackingNumber:
            typeof l.trackingNumber === 'string' ? l.trackingNumber : null,
          expectedCod: expected,
          paidCod: paid,
          shortfall,
          currency: inv.currency,
          resolution,
          resolvedAt:
            typeof l.shortfallResolvedAt === 'string' ? l.shortfallResolvedAt : null,
          note: typeof l.shortfallNote === 'string' ? l.shortfallNote : null,
        });
      }
    }

    items.sort((a, b) => b.shortfall - a.shortfall);

    // Rollups + headline totals always reflect only UNRESOLVED (still-owed)
    // shortfalls, even when resolved rows are included for display.
    const active = items.filter((i) => !i.resolution);
    const byCourier = new Map<
      CourierType,
      { courier: CourierType; count: number; total: number }
    >();
    for (const it of active) {
      const row = byCourier.get(it.courier) ?? {
        courier: it.courier,
        count: 0,
        total: 0,
      };
      row.count += 1;
      row.total += it.shortfall;
      byCourier.set(it.courier, row);
    }

    return {
      items: items.slice(0, 500),
      truncated: items.length > 500,
      resolvedHidden,
      couriers: Array.from(byCourier.values()).sort((a, b) => b.total - a.total),
      totals: {
        count: active.length,
        total: active.reduce((n2, i) => n2 + i.shortfall, 0),
      },
      currency: invoices.find((i) => i.currency)?.currency ?? null,
    };
  }

  /**
   * "Clear" a short-paid line from the Shortfalls list — stamp a resolution
   * (disputed / recovered / written_off) onto the matching line inside
   * `courier_invoices.lines` JSON. Mirrors CourierInvoiceService.setAdjustment's
   * read-modify-write; `resolution: null` reopens it (idempotent). Never touches
   * settlement/apply state. Matched by trackingNumber (falls back to orderName).
   */
  async resolveShortfall(
    companyId: number,
    params: {
      invoiceId: number;
      trackingNumber?: string | null;
      orderName?: string | null;
      resolution: 'disputed' | 'recovered' | 'written_off' | null;
      note?: string | null;
      userId?: number | null;
    },
  ) {
    const inv = await this.prisma.courierInvoice.findFirst({
      where: { id: params.invoiceId, company_id: companyId },
      select: { id: true, lines: true },
    });
    if (!inv) throw new NotFoundException('Statement not found');
    const lines = Array.isArray(inv.lines)
      ? (inv.lines as unknown as Array<Record<string, unknown>>)
      : [];
    const track = (params.trackingNumber ?? '').trim();
    const order = (params.orderName ?? '').trim();
    let matched = 0;
    const next = lines.map((l) => {
      const lt = typeof l.trackingNumber === 'string' ? l.trackingNumber.trim() : '';
      const lo = typeof l.orderName === 'string' ? l.orderName.trim() : '';
      const isMatch = track ? lt === track : order ? lo === order : false;
      if (!isMatch || l.codMismatch !== true) return l;
      matched += 1;
      if (params.resolution == null) {
        // Reopen — strip the resolution markers.
        const {
          shortfallResolution: _r,
          shortfallResolvedAt: _a,
          shortfallResolvedBy: _b,
          shortfallNote: _n,
          ...rest
        } = l;
        return rest;
      }
      return {
        ...l,
        shortfallResolution: params.resolution,
        shortfallResolvedAt: new Date().toISOString(),
        shortfallResolvedBy: params.userId ?? null,
        shortfallNote: params.note?.trim() || null,
      };
    });
    if (!matched) throw new NotFoundException('Shortfall line not found on this statement');
    await this.prisma.courierInvoice.update({
      where: { id: inv.id },
      data: { lines: next as unknown as Prisma.InputJsonValue },
    });
    return { ok: true, resolved: matched };
  }

  /**
   * Drill-down list for one courier, per bucket:
   *  - 'receivable': delivered + unsettled + outstanding COD > 0 (money owed
   *    now), biggest first — these carry the Mark-paid checkboxes.
   *  - 'transit': still with the courier (non-delivered active statuses),
   *    most-recent first — a read-only tracking list with expected COD.
   * Joined to the mirror for the order's outstanding balance, tenant-scoped.
   */
  async listPendingPayments(
    companyId: number,
    opts: {
      courierType?: CourierType;
      bucket?: 'receivable' | 'transit';
      page?: number;
      pageSize?: number;
      /** 'oldest' chases the longest-owed money first; 'value' the biggest. */
      sort?: 'value' | 'oldest';
      /** Order # / tracking / phone (any format) / city. */
      search?: string;
      /** Multi-Store: restrict to one connected store. */
      store?: number;
    } = {},
  ) {
    const page = Math.max(1, Math.floor(opts.page ?? 1));
    const pageSize = Math.min(200, Math.max(1, Math.floor(opts.pageSize ?? 50)));
    const bucket = opts.bucket ?? 'receivable';
    const n = (v: bigint | number | string | null): number =>
      v == null ? 0 : Number(v);

    const bucketClause =
      bucket === 'receivable'
        ? Prisma.sql`s.status = 'delivered' AND COALESCE(o.total_outstanding,0) > 0`
        : Prisma.sql`s.status <> 'delivered' AND s.status IN (${Prisma.join(
            PAYMENT_ACTIVE_STATUSES,
          )})`;
    const courierClause = opts.courierType
      ? Prisma.sql`AND s.courier_type = ${opts.courierType}`
      : Prisma.empty;
    const storeClause = opts.store
      ? Prisma.sql`AND o.shopify_store_id = ${opts.store}`
      : Prisma.empty;
    // Search & filter conventions: escaped LIKE; phone matched on the last 10
    // digits so 0300… / +92300… / 92300… all hit.
    const sq = classifySearch(opts.search);
    let searchClause: Prisma.Sql = Prisma.empty;
    if (sq.raw) {
      const like = likeContains(sq.raw);
      const parts: Prisma.Sql[] = [
        Prisma.sql`s.shopify_order_name LIKE ${likeContains(sq.orderNo ?? sq.raw)}`,
        Prisma.sql`s.courier_tracking_number LIKE ${like}`,
        Prisma.sql`o.phone LIKE ${like}`,
        Prisma.sql`s.destination_city LIKE ${like}`,
        Prisma.sql`o.customer_name LIKE ${like}`,
      ];
      if (sq.kind === 'phone' && sq.phoneTail) parts.push(Prisma.sql`o.phone LIKE ${likeContains(sq.phoneTail)}`);
      searchClause = Prisma.sql`AND (${Prisma.join(parts, ' OR ')})`;
    }
    const orderBy =
      bucket === 'receivable'
        ? opts.sort === 'oldest'
          ? Prisma.sql`COALESCE(s.delivered_at, s.updated_at) ASC`
          : Prisma.sql`o.total_outstanding DESC`
        : // transit: 'oldest' = longest in transit (by booked date); 'value' =
          // highest expected COD. Default (no sort) keeps most-recently-updated.
          opts.sort === 'oldest'
          ? Prisma.sql`COALESCE(s.booked_at, s.updated_at) ASC`
          : opts.sort === 'value'
            ? Prisma.sql`o.total_outstanding DESC`
            : Prisma.sql`s.updated_at DESC`;

    const where = Prisma.sql`
      FROM shipments s
      LEFT JOIN shopify_orders o
        ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
      WHERE s.company_id = ${companyId}
        AND s.courier_settled_at IS NULL
        AND s.is_replacement = 0
        AND ${PAYMENT_DEAD_EXCLUSION}
        ${courierClause}
        ${storeClause}
        ${searchClause}
        AND (${bucketClause})
    `;

    const countRows = await this.prisma.$queryRaw<Array<{ c: bigint | number }>>(
      Prisma.sql`SELECT COUNT(*) AS c ${where}`,
    );
    const total = n(countRows[0]?.c ?? 0);

    const rows = await this.prisma.$queryRaw<
      Array<{
        id: number;
        shopify_order_name: string | null;
        courier_type: CourierType;
        destination_city: string | null;
        status: ShipmentStatus;
        delivered_at: Date | null;
        booked_at: Date | null;
        courier_tracking_number: string | null;
        phone: string | null;
        total_outstanding: string | number | null;
        currency: string | null;
      }>
    >(Prisma.sql`
      SELECT s.id, s.shopify_order_name, s.courier_type, s.destination_city,
        s.status, s.delivered_at, s.booked_at, s.courier_tracking_number,
        o.phone, o.total_outstanding, o.currency
      ${where}
      ORDER BY ${orderBy}, s.id ASC
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
    `);

    const out = rows.map((r) => ({
      shipmentId: r.id,
      orderName: r.shopify_order_name,
      courier: r.courier_type,
      city: r.destination_city,
      status: r.status,
      phone: r.phone,
      receivable: n(r.total_outstanding),
      currency: r.currency,
      deliveredAt: r.delivered_at,
      bookedAt: r.booked_at,
      tracking: r.courier_tracking_number,
    }));
    return { rows: out, total, page, pageSize };
  }

  /**
   * Mark courier COD as remitted/reconciled — clears the shipments from pending
   * payments. Either an explicit set of shipment ids, or "all delivered
   * unsettled for a courier" (batch reconciliation). Tenant-scoped.
   */
  async settlePayments(
    companyId: number,
    opts: { shipmentIds?: number[]; courierType?: CourierType },
  ): Promise<{ settled: number }> {
    const ids = (opts.shipmentIds ?? []).filter((v) => Number.isFinite(v));
    if (!ids.length && !opts.courierType) {
      throw new BadRequestException(
        'Provide shipmentIds or a courierType to settle.',
      );
    }
    const res = await this.prisma.shipment.updateMany({
      where: {
        company_id: companyId,
        status: 'delivered',
        courier_settled_at: null,
        ...(ids.length ? { id: { in: ids } } : {}),
        ...(opts.courierType ? { courier_type: opts.courierType } : {}),
      },
      data: { courier_settled_at: new Date() },
    });
    return { settled: res.count };
  }

  /**
   * Prepaid (non-COD) payment summary, split into two informational cards. Both
   * count only orders that already carry a captured `payment_gateway` (post-deploy
   * — pre-deploy rows are null and deliberately excluded, so no tenant sees wrong
   * data), are marked PAID in Shopify, and have a live shipment.
   *
   *  - BANK DEPOSIT: an OFFLINE gateway (manual/bank/cash/COD name) that's already
   *    paid → the money is in the bank; purely informational (no settle action).
   *    Bounded to still-open orders (archived_at null) so delivered ones age out.
   *  - CARD PAYMENTS: a REAL online gateway (PayFast/Stripe/…) that's paid but
   *    whose payout hasn't been reconciled yet (`gateway_reconciled_at` null).
   *    Needs the tenant to confirm the gateway paid out → then it drops off.
   *
   * Each returns a delivered vs with-courier (in-transit) split + order-value
   * totals. Deterministic + tenant-agnostic (gateway-regex, never a provider name).
   */
  async prepaidPaymentSummary(companyId: number) {
    const n = (v: bigint | number | string | null): number =>
      v == null ? 0 : Number(v);
    const bucketSql = (extra: Prisma.Sql) => Prisma.sql`
      SELECT
        SUM(CASE WHEN s.status = 'delivered' THEN 1 ELSE 0 END) AS delivered_count,
        SUM(CASE WHEN s.status = 'delivered' THEN COALESCE(o.total_price,0) ELSE 0 END) AS delivered_value,
        SUM(CASE WHEN s.status <> 'delivered' THEN 1 ELSE 0 END) AS transit_count,
        SUM(CASE WHEN s.status <> 'delivered' THEN COALESCE(o.total_price,0) ELSE 0 END) AS transit_value,
        MAX(o.currency) AS currency
      FROM shipments s
      JOIN shopify_orders o
        ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
      WHERE s.company_id = ${companyId}
        AND s.status IN (${Prisma.join(PAYMENT_ACTIVE_STATUSES)})
        AND o.payment_gateway IS NOT NULL
        AND LOWER(o.financial_status) = 'paid'
        ${extra}
    `;
    type Row = {
      delivered_count: bigint | number | null;
      delivered_value: string | number | null;
      transit_count: bigint | number | null;
      transit_value: string | number | null;
      currency: string | null;
    };
    const [bankRows, cardRows] = await Promise.all([
      this.prisma.$queryRaw<Row[]>(
        bucketSql(Prisma.sql`
          AND LOWER(o.payment_gateway) REGEXP ${OFFLINE_GATEWAY_REGEXP}
          AND o.archived_at IS NULL`),
      ),
      this.prisma.$queryRaw<Row[]>(
        bucketSql(Prisma.sql`
          AND LOWER(o.payment_gateway) NOT REGEXP ${OFFLINE_GATEWAY_REGEXP}
          AND o.gateway_reconciled_at IS NULL`),
      ),
    ]);
    const shape = (r: Row | undefined) => ({
      deliveredCount: n(r?.delivered_count ?? 0),
      deliveredValue: n(r?.delivered_value ?? 0),
      inTransitCount: n(r?.transit_count ?? 0),
      inTransitValue: n(r?.transit_value ?? 0),
      currency: r?.currency ?? null,
    });
    return { bankDeposit: shape(bankRows[0]), cardPayments: shape(cardRows[0]) };
  }

  /**
   * Drill-down list for one prepaid card (bank | card). Same paid-prepaid + live-
   * shipment scope as the summary; card rows carry the order name so the tenant can
   * pick / paste order numbers to reconcile. Delivered first, then newest.
   */
  async listPrepaidPayments(
    companyId: number,
    opts: {
      bucket: 'bank' | 'card';
      page?: number;
      pageSize?: number;
    },
  ) {
    const page = Math.max(1, Math.floor(opts.page ?? 1));
    const pageSize = Math.min(200, Math.max(1, Math.floor(opts.pageSize ?? 50)));
    const n = (v: bigint | number | string | null): number =>
      v == null ? 0 : Number(v);
    const gatewayClause =
      opts.bucket === 'bank'
        ? Prisma.sql`AND LOWER(o.payment_gateway) REGEXP ${OFFLINE_GATEWAY_REGEXP} AND o.archived_at IS NULL`
        : Prisma.sql`AND LOWER(o.payment_gateway) NOT REGEXP ${OFFLINE_GATEWAY_REGEXP} AND o.gateway_reconciled_at IS NULL`;
    const where = Prisma.sql`
      FROM shipments s
      JOIN shopify_orders o
        ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
      WHERE s.company_id = ${companyId}
        AND s.status IN (${Prisma.join(PAYMENT_ACTIVE_STATUSES)})
        AND o.payment_gateway IS NOT NULL
        AND LOWER(o.financial_status) = 'paid'
        ${gatewayClause}
    `;
    const countRows = await this.prisma.$queryRaw<Array<{ c: bigint | number }>>(
      Prisma.sql`SELECT COUNT(*) AS c ${where}`,
    );
    const total = n(countRows[0]?.c ?? 0);
    const rows = await this.prisma.$queryRaw<
      Array<{
        id: number;
        shopify_order_name: string | null;
        order_number: string | null;
        courier_type: CourierType;
        destination_city: string | null;
        status: ShipmentStatus;
        delivered_at: Date | null;
        phone: string | null;
        payment_gateway: string | null;
        total_price: string | number | null;
        currency: string | null;
        statement_number: string | null;
        statement_date: Date | null;
      }>
    >(Prisma.sql`
      SELECT s.id, s.shopify_order_name, o.order_number, s.courier_type,
        s.destination_city, s.status, s.delivered_at, o.phone,
        o.payment_gateway, o.total_price, o.currency,
        (SELECT ci.invoice_number FROM courier_invoices ci
          WHERE ci.id = s.courier_invoice_id AND ci.company_id = s.company_id) AS statement_number,
        (SELECT ci.report_date FROM courier_invoices ci
          WHERE ci.id = s.courier_invoice_id AND ci.company_id = s.company_id) AS statement_date
      ${where}
      ORDER BY (s.status = 'delivered') DESC, s.updated_at DESC
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
    `);
    const out = rows.map((r) => ({
      shipmentId: r.id,
      orderName: r.shopify_order_name,
      orderNumber: r.order_number,
      courier: r.courier_type,
      city: r.destination_city,
      status: r.status,
      phone: r.phone,
      gateway: r.payment_gateway,
      value: n(r.total_price),
      currency: r.currency,
      deliveredAt: r.delivered_at,
      // Courier statement that confirmed delivery of this prepaid parcel.
      statementNumber: r.statement_number,
      statementDate: r.statement_date,
    }));
    return { rows: out, total, page, pageSize };
  }

  /**
   * Reconcile Card-Payments orders — mark that the gateway's payout has landed, so
   * they drop off the Card Payments card. Targets orders either by their shipment
   * ids (checkbox selection) OR by order name/number (comma-separated paste). Only
   * touches CARD (non-offline, unreconciled, paid) orders — a stray COD/bank number
   * can never be flipped. Sets `gateway_reconciled_at`. Tenant-scoped.
   */
  async reconcileCardPayments(
    companyId: number,
    opts: { shipmentIds?: number[]; orderNumbers?: string[] },
  ): Promise<{ reconciled: number }> {
    const ids = (opts.shipmentIds ?? []).filter((v) => Number.isFinite(v));
    // Normalize pasted order refs: strip a leading '#' and surrounding space; drop
    // blanks. Match against BOTH order_name (e.g. '#33409') and order_number ('33409').
    const refs = (opts.orderNumbers ?? [])
      .map((r) => String(r).trim().replace(/^#/, ''))
      .filter(Boolean);
    if (!ids.length && !refs.length) {
      throw new BadRequestException(
        'Select orders or paste order numbers to reconcile.',
      );
    }

    // Resolve the target order gids from the two selectors, constrained to the
    // reconcilable Card-Payments set (never a COD/bank or already-reconciled order).
    const gidRows = await this.prisma.$queryRaw<Array<{ gid: string }>>(Prisma.sql`
      SELECT DISTINCT o.shopify_order_gid AS gid
      FROM shopify_orders o
      JOIN shipments s
        ON s.company_id = o.company_id AND s.shopify_order_gid = o.shopify_order_gid
      WHERE o.company_id = ${companyId}
        AND o.payment_gateway IS NOT NULL
        AND LOWER(o.financial_status) = 'paid'
        AND LOWER(o.payment_gateway) NOT REGEXP ${OFFLINE_GATEWAY_REGEXP}
        AND o.gateway_reconciled_at IS NULL
        AND s.status IN (${Prisma.join(PAYMENT_ACTIVE_STATUSES)})
        AND (
          ${ids.length ? Prisma.sql`s.id IN (${Prisma.join(ids)})` : Prisma.sql`FALSE`}
          OR ${
            refs.length
              ? Prisma.sql`REPLACE(o.order_name,'#','') IN (${Prisma.join(refs)}) OR o.order_number IN (${Prisma.join(refs)})`
              : Prisma.sql`FALSE`
          }
        )
    `);
    const gids = gidRows.map((r) => r.gid);
    if (!gids.length) return { reconciled: 0 };
    const res = await this.prisma.shopifyOrder.updateMany({
      where: {
        company_id: companyId,
        shopify_order_gid: { in: gids },
        gateway_reconciled_at: null,
      },
      data: { gateway_reconciled_at: new Date() },
    });
    return { reconciled: res.count };
  }

  /**
   * Creates the Shipment row and queues the booking job. Runs
   * AddressQualityService first: an address-issue finding is advisory — it
   * sets the row to `address_issue` (customer reconfirm sent) UNLESS the
   * agent already overrode it, mirroring the fact that the tenant's own
   * manual "Wrong Address" judgment call wasn't a strict formula either.
   */
  async bookShipment(params: BookShipmentParams) {
    // Multi-Store: resolve which store this order belongs to from the mirror so
    // the Shopify lookup/fulfillment targets the right store (not primary).
    const bookStoreRow = await this.resolveOrderStore(
      params.companyId,
      params.shopifyOrderName,
      params.shopifyOrderGid,
    );
    const order = await this.shopify.getOrderForBooking(
      params.companyId,
      params.shopifyOrderName,
      bookStoreRow?.shopify_store_id,
    );
    if (!order) {
      throw new BadRequestException(
        `Order ${params.shopifyOrderName} was not found in the store.`,
      );
    }
    if (!order.shipping) {
      throw new BadRequestException('Order has no shipping address.');
    }
    if (!order.fulfillmentOrderId) {
      throw new BadRequestException(
        'Order has no open fulfillment order (already fulfilled or cancelled?).',
      );
    }

    // Real-time cross-screen lock: the instant one agent starts booking this
    // order, grey out the Book button on every other screen so a second agent
    // doesn't even try. The ATOMIC claim below is the real guard; this is UX.
    const gid = order.orderGid;
    const byName = await this.actorName(params.createdByUserId);
    this.emitOrderLocked(params.companyId, gid, params.createdByUserId, byName);

    try {
      // CodesApp's `shopify_orders` mirror is the SOURCE OF TRUTH for the address:
      // it holds the webhook-captured details and any agent correction (which also
      // writes back to Shopify). Shopify's PII gating means its live shipping
      // address is often empty, and a stale live value must never win over a
      // correction made here. So the mirror wins; live Shopify is only a fallback.
      const mirror = await this.prisma.shopifyOrder.findUnique({
        where: {
          company_id_shopify_order_gid: {
            company_id: params.companyId,
            shopify_order_gid: gid,
          },
        },
        select: { city: true, address1: true, address2: true },
      });
      const shipCity = mirror?.city || order.shipping.city || '';
      const shipAddress1 = mirror?.address1 || order.shipping.address1 || '';
      const shipAddress2 = mirror?.address2 || order.shipping.address2 || undefined;

      let courierType = params.courierType;
      if (!courierType) {
        const suggestions = await this.listCouriersForCity(
          params.companyId,
          shipCity,
        );
        courierType = suggestions[0]?.courierType;
        if (!courierType) {
          throw new BadRequestException(
            `No courier configured for city "${shipCity}". Choose one manually or add a city mapping in Settings > Courier.`,
          );
        }
      }

      // Hard-guard: never book a NEW shipment on a deactivated courier (its
      // credentials stay usable for existing orders, but it's off for new work).
      if (!(await this.registry.isBookable(params.companyId, courierType))) {
        throw new BadRequestException(
          `${courierType} is turned off for new bookings. Re-activate it in Settings → Courier, or pick another courier.`,
        );
      }

      let addressIssueReason: string | null = null;
      if (!params.overrideAddressIssue) {
        const assessment = await this.addressQuality.assess(
          params.companyId,
          shipAddress1,
          shipCity,
        );
        if (!assessment.ok) addressIssueReason = assessment.reason;
      }

      // ATOMIC claim — serialized per-order in this process (withBookLock) AND
      // guaranteed single-winner at the DB (claimShipment). A concurrent second
      // booking gets a 409 ConflictException instead of a silent second parcel.
      const shipment = await this.withBookLock(
        `${params.companyId}:${gid}`,
        () =>
          this.claimShipment({
            companyId: params.companyId,
            gid,
            orderName: order.orderName,
            // Multi-Store: stamp which store this parcel's order belongs to, so
            // the booking worker fulfils/tags on the RIGHT store (not primary).
            storeId: bookStoreRow?.shopify_store_id ?? undefined,
            courierType,
            destinationCity: shipCity,
            destinationAddress: [shipAddress1, shipAddress2]
              .filter(Boolean)
              .join(', '),
            addressIssueReason,
            createdByUserId: params.createdByUserId,
          }),
      );

      if (addressIssueReason) {
        // Advisory stop — the agent sees the reason in the UI and can either
        // resolve it or override. No booking job is queued; booking resumes
        // via `resolveAddressIssue`. Meanwhile ask the customer to confirm
        // their address (non-blocking, never throws).
        void this.addressIssueNotifier.notify(shipment.id);
        // Tell every screen the board changed (the order leaves To-book).
        this.gateway.emitOrdersChanged(params.companyId);
        return shipment;
      }

      await this.jobQueue.enqueue(
        COURIER_BOOKING_QUEUE,
        {
          shipmentId: shipment.id,
          throttleMs: params.throttleMs,
        } satisfies BookJobPayload,
        {
          maxAttempts: 3,
          // LANE_PARALLELISM serial lanes per courier (sharded by shipment id):
          // same-courier bookings run a few at a time, different couriers in
          // parallel. The per-lane throttle still paces each shard's API calls.
          serialKey: bookLaneKey(params.companyId, courierType, shipment.id),
        },
      );
      // The order is now 'booked' — every other open board refetches and drops
      // it from To-book (so no one re-books it).
      this.gateway.emitOrdersChanged(params.companyId);
      return shipment;
    } finally {
      this.emitOrderUnlocked(params.companyId, gid);
    }
  }

  /**
   * Manual fulfilment — fulfil an order in Shopify WITHOUT booking a courier
   * (Shopify's "fulfill manually": self/hand delivery, pickup, etc.). Creates a
   * `manual` shipment row so the order leaves the To-book lane, marks the order
   * fulfilled in Shopify (optional tracking + customer-notification toggle), and
   * tags it "Manual". Reuses the same atomic claim + cross-screen lock as
   * bookShipment so two agents can't double-fulfil; NO courier API is touched.
   */
  async manualFulfill(params: {
    companyId: number;
    shopifyOrderName: string;
    trackingNumber?: string | null;
    notifyCustomer?: boolean;
    markPaid?: boolean;
    createdByUserId?: number;
    shopifyOrderGid?: string;
  }): Promise<Shipment> {
    const storeRow = await this.resolveOrderStore(
      params.companyId,
      params.shopifyOrderName,
      params.shopifyOrderGid,
    );
    const order = await this.shopify.getOrderForBooking(
      params.companyId,
      params.shopifyOrderName,
      storeRow?.shopify_store_id,
    );
    if (!order) {
      throw new BadRequestException(
        `Order ${params.shopifyOrderName} was not found in the store.`,
      );
    }
    if (!order.fulfillmentOrderId) {
      throw new BadRequestException(
        'Order has no open fulfillment order (already fulfilled or cancelled?).',
      );
    }

    const gid = order.orderGid;
    const byName = await this.actorName(params.createdByUserId);
    this.emitOrderLocked(params.companyId, gid, params.createdByUserId, byName);
    try {
      const mirror = await this.prisma.shopifyOrder.findUnique({
        where: {
          company_id_shopify_order_gid: {
            company_id: params.companyId,
            shopify_order_gid: gid,
          },
        },
        select: { city: true, address1: true, address2: true },
      });
      const shipCity = mirror?.city || order.shipping?.city || '';
      const shipAddress1 = mirror?.address1 || order.shipping?.address1 || '';
      const shipAddress2 = mirror?.address2 || order.shipping?.address2 || undefined;
      const tracking = (params.trackingNumber ?? '').trim() || null;

      const shipment = await this.withBookLock(`${params.companyId}:${gid}`, () =>
        this.claimShipment({
          companyId: params.companyId,
          gid,
          orderName: order.orderName,
          storeId: storeRow?.shopify_store_id ?? undefined,
          courierType: 'manual',
          destinationCity: shipCity,
          destinationAddress: [shipAddress1, shipAddress2].filter(Boolean).join(', '),
          addressIssueReason: null,
          createdByUserId: params.createdByUserId,
        }),
      );

      // Fulfil in Shopify — no courier booking. Tracking is optional; the
      // customer email only fires when the agent asked for it.
      const storeId = storeRow?.shopify_store_id ?? shipment.shopify_store_id ?? undefined;
      const { fulfillmentId, errors } = await this.shopify.createFulfillment(
        params.companyId,
        order.fulfillmentOrderId,
        tracking || '',
        COURIER_DISPLAY_NAME.manual,
        undefined,
        storeId,
        params.notifyCustomer ?? false,
      );
      if (errors.length) {
        this.logger.warn(
          `manual fulfillmentCreate userErrors (shipment ${shipment.id}): ${errors.join('; ')}`,
        );
      }
      if (!fulfillmentId) {
        // Shopify refused: undo the claim so the order goes back to To book,
        // instead of showing delivered + settled while Shopify is unfulfilled.
        await this.prisma.shipment
          .deleteMany({ where: { id: shipment.id, company_id: params.companyId, courier_type: 'manual' } })
          .catch(() => undefined);
        await this.attribution.remove(params.companyId, gid, 'booked').catch(() => undefined);
        throw new BadRequestException(
          `The store did not fulfil the order: ${errors.join('; ').slice(0, 300) || 'no fulfilment returned'}`,
        );
      }
      // A manual fulfilment has NO courier adapter, so nothing will ever advance
      // it from 'booked' — it would otherwise sit forever in the Booked dispatch
      // lane AND courier pending-payments (both key on 'booked'). It's already
      // fulfilled in Shopify with no courier leg to track or settle, so close it
      // immediately: 'delivered' (terminal — leaves the in-flight lanes) +
      // courier_settled_at (a manual/self-delivery is never courier-settled, so
      // this drops it out of courier pending-payments regardless of COD amount).
      const now = new Date();
      const updated = await this.prisma.shipment.update({
        where: { id: shipment.id },
        data: {
          status: 'delivered',
          courier_tracking_number: tracking,
          booked_at: now,
          delivered_at: now,
          courier_settled_at: now,
          shopify_fulfillment_gid: fulfillmentId ?? undefined,
        },
      });

      // Tag the order so it's visibly a manual fulfilment (best-effort).
      await this.shopify
        .tagOrder(params.companyId, gid, [COURIER_DISPLAY_NAME.manual], [], storeId)
        .catch(() => undefined);

      // Optionally capture the COD payment (cash collected on hand/self
      // delivery) — best-effort: a mark-paid failure never fails the fulfilment.
      if (params.markPaid) {
        await this.shopifyService
          .markOrderPaid(params.companyId, gid)
          .catch((e: unknown) =>
            this.logger.warn(
              `manualFulfill: markOrderPaid failed for ${gid} (company ${params.companyId}): ${
                e instanceof Error ? e.message : String(e)
              }`,
            ),
          );
      }

      this.gateway.emitOrdersChanged(params.companyId);
      return updated;
    } finally {
      this.emitOrderUnlocked(params.companyId, gid);
    }
  }

  /**
   * Standalone "mark as paid" for a COD order — resolves the order by name/number
   * and records the full outstanding payment in Shopify (cash collected, manual
   * settlement, etc.). Used by the order drawer's Payment card so a manually-
   * fulfilled order (never courier-settled) can still be marked paid.
   */
  async markOrderPaidByName(
    companyId: number,
    shopifyOrderName: string,
    shopifyOrderGid?: string,
  ): Promise<{ ok: boolean; alreadyPaid: boolean; error?: string }> {
    let row: { shopify_order_gid: string } | null = null;
    if (shopifyOrderGid) {
      row = await this.prisma.shopifyOrder.findUnique({
        where: {
          company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: shopifyOrderGid },
        },
        select: { shopify_order_gid: true },
      });
    } else {
      const digits = (shopifyOrderName || '').replace(/[^0-9]/g, '');
      const rows = digits
        ? await this.prisma.shopifyOrder.findMany({
            where: {
              company_id: companyId,
              OR: [
                { order_number: digits },
                { order_name: `#${digits}` },
                { order_name: digits },
              ],
            },
            select: { shopify_order_gid: true, shopify_store_id: true },
            take: 5,
          })
        : [];
      // The same number in two stores: never guess which one gets paid.
      if (new Set(rows.map((r) => r.shopify_store_id ?? 0)).size > 1) {
        throw new ConflictException({
          message: `Order ${shopifyOrderName} exists in more than one store — open it from the order itself.`,
          code: 'AMBIGUOUS_ORDER',
        });
      }
      row = rows[0] ?? null;
    }
    if (!row?.shopify_order_gid) {
      throw new BadRequestException(`Order ${shopifyOrderName} was not found.`);
    }
    const res = await this.shopifyService.markOrderPaid(companyId, row.shopify_order_gid);
    if (!res.ok) {
      throw new BadRequestException(res.error || 'Could not mark the order as paid.');
    }
    this.gateway.emitOrdersChanged(companyId);
    return res;
  }

  /**
   * Clear an address_issue WITHOUT booking — returns the order to "To book" so
   * the agent re-books deliberately (pick courier + Book), the safe flow.
   * The address_issue bucket holds both genuine bad-address flags AND reverted
   * booking FAILURES (e.g. a courier rejected the phone number); auto-re-booking
   * with the same stuck courier would just fail again, so we drop the shipment
   * row entirely. Safe: an address_issue parcel never reached the courier (no
   * tracking) and was never fulfilled in Shopify, so there's nothing to undo.
   */
  async revertAddressIssue(companyId: number, shipmentId: number) {
    const shipment = await this.getShipment(companyId, shipmentId);
    if (shipment.status !== 'address_issue') {
      throw new BadRequestException('Shipment is not in an address_issue state.');
    }
    if (shipment.courier_tracking_number) {
      throw new BadRequestException(
        'This parcel is already booked with the courier — cancel the booking instead.',
      );
    }
    await this.prisma.shipment.delete({ where: { id: shipment.id } });
    // Never reached a courier → the reservation's booking credit goes too.
    await this.attribution.remove(companyId, shipment.shopify_order_gid, 'booked');
    return { reverted: true };
  }

  /** Agent resolves an address_issue row — either the customer confirmed
   *  the address, or the agent is overriding the flag — and booking proceeds. */
  async resolveAddressIssue(
    companyId: number,
    shipmentId: number,
    courierType?: CourierType,
    userId?: number,
  ) {
    const shipment = await this.getShipment(companyId, shipmentId);
    if (shipment.status !== 'address_issue') {
      throw new BadRequestException('Shipment is not in an address_issue state.');
    }
    // The agent can pick a courier from the row's dropdown (same as an unbooked
    // parcel) and Book directly — no revert-to-To-book round-trip. If they chose
    // a different courier, switch to it and null the resolved city code so the
    // booking pipeline re-resolves it for the new courier.
    const changingCourier = !!courierType && courierType !== shipment.courier_type;
    // Hard-guard: resolving an address issue books the parcel, so the chosen
    // courier must be enabled for new bookings.
    const bookCt = changingCourier ? courierType! : shipment.courier_type;
    if (!(await this.registry.isBookable(companyId, bookCt))) {
      throw new BadRequestException(
        `${bookCt} is turned off for new bookings. Re-activate it in Settings → Courier, or switch courier first.`,
      );
    }
    await this.prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        status: 'booked',
        address_confirmed_at: new Date(),
        ...(changingCourier
          ? { courier_type: courierType!, courier_city_code: null }
          : {}),
      },
    });
    // Whoever resolves + books it gets the booking credit (was nobody).
    if (userId) {
      void this.attribution.record(
        companyId,
        userId,
        'booked',
        { gid: shipment.shopify_order_gid, name: shipment.shopify_order_name },
        { force: true },
      );
    }
    await this.jobQueue.enqueue(
      COURIER_BOOKING_QUEUE,
      { shipmentId: shipment.id } satisfies BookJobPayload,
      {
        maxAttempts: 3,
        serialKey: bookLaneKey(companyId, bookCt, shipment.id),
      },
    );
  }

  /**
   * Agent manually flags an order's address as wrong. Creates/updates the
   * shipment in `address_issue` (so it leaves To-book, shows the reason, and the
   * customer gets the address-confirm template) WITHOUT booking. The agent then
   * corrects the address (Edit address) and clicks Resolve & book. Never books a
   * parcel; refuses if the order is already actively booked/in-flight.
   */
  async markWrongAddress(
    companyId: number,
    orderGid: string,
    reason?: string,
    courierType?: CourierType,
  ) {
    const orderRow = await this.prisma.shopifyOrder.findUnique({
      where: {
        company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: orderGid },
      },
      select: { order_name: true, city: true },
    });
    if (!orderRow) throw new NotFoundException('Order not found.');

    const existing = await this.prisma.shipment.findUnique({
      where: {
        company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: orderGid },
      },
    });
    // Only an order that never reached a courier (no row, an address hold, or
    // a cancelled booking) can be put on an address hold. A parcel that is with
    // the courier, came back, or was delivered keeps its real status.
    if (
      existing &&
      existing.status !== 'address_issue' &&
      existing.status !== 'cancelled'
    ) {
      throw new BadRequestException(
        `Order ${orderRow.order_name ?? orderGid} already has a parcel (${existing.status}). ` +
          (existing.courier_tracking_number ? 'Cancel the booking first.' : 'Open the order to fix it.'),
      );
    }
    if (existing?.received_at) {
      throw new BadRequestException('This parcel was already received back.');
    }

    // Need a courier for the shipment row; the real one is picked at Resolve
    // time. Prefer an explicit choice → the city's suggestion → any active courier.
    let ct = courierType ?? existing?.courier_type ?? undefined;
    if (!ct) {
      const suggestions = await this.listCouriersForCity(companyId, orderRow.city ?? '');
      ct = suggestions[0]?.courierType;
    }
    if (!ct) {
      const active = await this.registry.getBookableCouriers(companyId);
      ct = active[0];
    }
    if (!ct) {
      throw new BadRequestException('Configure a courier first (Settings → Courier).');
    }

    const reasonText = (reason && reason.trim()) || 'Address flagged as incorrect by agent.';
    const shipment = await this.prisma.shipment.upsert({
      where: {
        company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: orderGid },
      },
      create: {
        company_id: companyId,
        shopify_order_gid: orderGid,
        shopify_order_name: orderRow.order_name,
        courier_type: ct,
        status: 'address_issue',
        address_issue_reason: reasonText,
        address_issue_notified_at: new Date(),
      },
      update: {
        // A cancelled booking's old consignment must not survive into the hold.
        ...(existing?.status === 'cancelled' ? COURIER_LEG_RESET : {}),
        status: 'address_issue',
        address_issue_reason: reasonText,
        address_issue_notified_at: new Date(),
        booking_error: null,
      },
    });
    void this.addressIssueNotifier.notify(shipment.id);
    return shipment;
  }

  /**
   * A parcel came back (RTO). The tenant's return handling: mark the shipment
   * returned, BLACKLIST the customer (`contacts.status='blocked'`), and CANCEL +
   * ARCHIVE the order in Shopify. Runs from the manual "Mark received" action
   * and from the auto path (a courier webhook mapping to `returned`). Idempotent:
   * a shipment already `returned` skips the Shopify cancel/archive re-run (auto
   * webhook redeliveries are harmless) but still ensures the blacklist applied.
   * All destructive steps are best-effort/non-throwing so one failing step
   * (e.g. Shopify already-cancelled) never blocks the others.
   */
  /**
   * Which store an order number belongs to. With a GID it's exact; by number
   * alone, the same number in two stores is refused (409 AMBIGUOUS_ORDER)
   * instead of silently picking one — booking / fulfilling the wrong store's
   * order ships the wrong parcel.
   */
  private async resolveOrderStore(
    companyId: number,
    orderName: string,
    orderGid?: string,
  ): Promise<{ shopify_store_id: number | null } | null> {
    if (orderGid) {
      return this.prisma.shopifyOrder.findUnique({
        where: { company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: orderGid } },
        select: { shopify_store_id: true },
      });
    }
    const digits = (orderName || '').replace(/[^0-9]/g, '');
    if (!digits) return null;
    const rows = await this.prisma.shopifyOrder.findMany({
      where: {
        company_id: companyId,
        OR: [{ order_number: digits }, { order_name: `#${digits}` }, { order_name: digits }],
      },
      select: { shopify_store_id: true },
      take: 5,
    });
    if (new Set(rows.map((r) => r.shopify_store_id ?? 0)).size > 1) {
      throw new ConflictException({
        message: `Order ${orderName} exists in more than one store — open it from the order itself.`,
        code: 'AMBIGUOUS_ORDER',
      });
    }
    return rows[0] ?? null;
  }

  /** Order reference for a shipment (audit trail). Null when not found. */
  async shipmentOrderRef(
    companyId: number,
    shipmentId: number,
  ): Promise<{ gid: string; courier: string; tracking: string | null } | null> {
    const s = await this.prisma.shipment.findFirst({
      where: { id: shipmentId, company_id: companyId },
      select: { shopify_order_gid: true, courier_type: true, courier_tracking_number: true },
    });
    return s
      ? { gid: s.shopify_order_gid, courier: s.courier_type, tracking: s.courier_tracking_number }
      : null;
  }

  /** Order GIDs of a set of shipments (audit trail for bulk actions). */
  async orderGidsForShipments(companyId: number, shipmentIds: number[]): Promise<string[]> {
    const rows = await this.prisma.shipment.findMany({
      where: { company_id: companyId, id: { in: shipmentIds.slice(0, 2000) } },
      select: { shopify_order_gid: true },
    });
    return [...new Set(rows.map((r) => r.shopify_order_gid))];
  }

  /** Refresh every open Orders board for a tenant (socket `orders.changed`).
   *  Used by paths outside this service that move an order between lanes. */
  notifyOrdersChanged(companyId: number): void {
    try {
      this.gateway.emitOrdersChanged(companyId);
    } catch {
      /* a socket failure never blocks a status change */
    }
  }

  /**
   * Early-warning blacklist on a FAILED delivery — TAG ONLY. The moment a
   * courier reports the first 'failed' status (NOT attempted, NOT a return), add
   * the "black list" tag to the linked contact AND the Shopify customer, so
   * agents are warned immediately without waiting for the parcel to physically
   * come back. Deliberately lighter than processReturn: it does NOT block the
   * contact, cancel the order or archive it — those stay with the human
   * mark-received step. Idempotent (skips if already tagged) and never throws.
   */
  async tagBlacklistOnFailed(
    companyId: number,
    shipmentId: number,
  ): Promise<void> {
    try {
      const shipment = await this.prisma.shipment.findFirst({
        where: { id: shipmentId, company_id: companyId },
        select: { id: true, contact_id: true, shopify_order_gid: true },
      });
      if (!shipment) return;

      const order = await this.prisma.shopifyOrder.findUnique({
        where: {
          company_id_shopify_order_gid: {
            company_id: companyId,
            shopify_order_gid: shipment.shopify_order_gid,
          },
        },
        select: { phone: true, email: true },
      });
      let identPhone = order?.phone ?? null;
      let identEmail = order?.email ?? null;

      // Resolve the contact (linked, else by phone last-10) and add the tag —
      // WITHOUT changing status (no block on a first failure).
      let contactId = shipment.contact_id ?? null;
      if (!contactId) {
        const last10 = (identPhone ?? '').replace(/\D/g, '').slice(-10);
        if (last10.length >= 7) {
          const contact = await this.prisma.contact.findFirst({
            where: { company_id: companyId, phone: { contains: last10 }, deleted_at: null },
            select: { id: true },
          });
          contactId = contact?.id ?? null;
        }
      }
      if (contactId) {
        const c = await this.prisma.contact.findUnique({
          where: { id: contactId },
          select: { tags: true, phone: true, email: true },
        });
        if (!identPhone) identPhone = c?.phone ?? null;
        if (!identEmail) identEmail = c?.email ?? null;
        const existing = Array.isArray(c?.tags)
          ? (c!.tags as unknown[]).map((t) => String(t))
          : [];
        const already = existing.some(
          (t) => t.toLowerCase() === RETURN_BLACKLIST_TAG.toLowerCase(),
        );
        if (!already) {
          await this.prisma.contact.update({
            where: { id: contactId },
            data: { tags: [...existing, RETURN_BLACKLIST_TAG] },
          });
          try {
            this.gateway.emitToCompany(companyId, 'contact.updated', { contactId, change: 'tagged' });
          } catch { /* best-effort */ }
        }
      }

      // Push the tag to the Shopify customer (best-effort, idempotent).
      void this.shopifyService
        .blacklistShopifyCustomer(companyId, {
          phone: identPhone,
          email: identEmail,
        })
        .catch(() => undefined);
    } catch (err) {
      this.logger.warn(
        `tagBlacklistOnFailed skipped for shipment ${shipmentId} (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  async processReturn(
    companyId: number,
    shipmentId: number,
    source: 'manual' | 'auto',
    userId?: number,
    // Optional backdate for a MANUAL receipt — the day the parcel physically
    // came back, which may be earlier than when it's being scanned/confirmed.
    // The returns-received history groups strictly by `received_at`, so this is
    // what files the parcel under the chosen day. Ignored for the auto path.
    receivedAt?: Date,
    opts: { force?: boolean } = {},
  ): Promise<{
    blacklisted: boolean;
    cancelled: boolean;
    archived: boolean;
    alreadyProcessed: boolean;
  }> {
    const shipment = await this.prisma.shipment.findFirst({
      where: { id: shipmentId, company_id: companyId },
    });
    if (!shipment) throw new NotFoundException('Shipment not found.');

    // A MANUAL receipt must be a real return. A delivered parcel (often with its
    // COD already paid) or a booking cancelled before pickup is refused unless an
    // owner/admin confirms with `force` — on 2026-10-31 two delivered, paid Rocket
    // parcels were scanned into a returns batch, which blocked the customers and
    // marked the paid orders failed.
    if (source === 'manual' && !opts.force) {
      const reason = notReturnReason(shipment);
      if (reason) throw new ConflictException({ message: reason, code: 'NOT_A_RETURN' });
    }

    const alreadyProcessed =
      (shipment.status === 'failed' || shipment.status === 'returned') &&
      shipment.cancelled_at != null;

    // Mark the shipment FAILED (failed delivery) and record when we processed the
    // receipt. A MANUAL receipt (per-row button / bulk box / barcode scan) also
    // stamps the human-confirmed `received_at` — the physical "it's back in our
    // hands" fact, distinct from a courier status. The AUTO path (a courier
    // status promoting to returned) never stamps it: nothing was physically
    // confirmed. ('returned' rows from before this change stay valid; nothing new
    // is written to 'returned' from here.)
    // The FIRST manual receipt is claimed atomically (`received_at IS NULL`), so
    // a double-click or a scan racing a bulk receive runs the one-time side
    // effects (restock, ticket event, attribution) exactly once.
    let firstReceive = false;
    if (source === 'manual' && shipment.received_at == null) {
      const claim = await this.prisma.shipment.updateMany({
        where: { id: shipment.id, company_id: companyId, received_at: null },
        data: {
          status: 'failed',
          cancelled_at: shipment.cancelled_at ?? new Date(),
          received_at: receivedAt ?? new Date(),
          received_by_user_id: userId ?? null,
        },
      });
      firstReceive = claim.count === 1;
    } else {
      await this.prisma.shipment.update({
        where: { id: shipment.id },
        data: {
          status: 'failed',
          cancelled_at: shipment.cancelled_at ?? new Date(),
        },
      });
    }

    if (firstReceive && userId) {
      void this.attribution.record(
        companyId,
        userId,
        'returned_received',
        { gid: shipment.shopify_order_gid, name: shipment.shopify_order_name },
        { at: receivedAt ?? new Date() },
      );
    }

    // Inventory module: a PHYSICALLY received return (manual receipt) restocks
    // its line items + pushes to Shopify. Enqueued on the shopify queue so there
    // is no CouriersModule→ShopifyService import; the handler is idempotent per
    // shipment (ref="return:{id}") and self-gates on inventory_enabled +
    // inventory_restock_returns, so a no-op is cheap and safe.
    if (firstReceive) {
      await this.jobQueue
        .enqueue(
          'inventory',
          { kind: 'restockReturn', companyId, shipmentId: shipment.id },
          { dedupKey: `inv2-restock:${shipment.id}` },
        )
        .catch(() => undefined);
    }

    // Blacklist the customer — by linked contact, else matched on the mirror
    // order's phone (last 10 digits, tolerant of +country-code formatting).
    // Locally: set contacts.status='blocked' AND add the "black list" tag (so
    // agents see the returned/not-received customer at a glance in the inbox +
    // contacts). Remotely: push the same "black list" tag onto the Shopify
    // CUSTOMER (best-effort). Both are idempotent.
    // A ticket replacement coming back (e.g. the collected item of an exchange)
    // goes on the ticket's timeline — and must NOT blacklist the customer.
    if (shipment.is_replacement && firstReceive) {
      await this.ticketHooks.onReplacementReturned(companyId, shipment);
    }
    // A ticket replacement coming back is an EXCHANGE pickup or a refused
    // re-send — never a reason to blacklist the customer, and its suffixed
    // `gid#R1` is not a Shopify order to cancel. Stop here for replacements.
    if (shipment.is_replacement) {
      this.logger.log(
        `Replacement return processed (${source}) shipment ${shipment.id} ${shipment.shopify_order_name ?? ''}: no blacklist, no Shopify cancel`,
      );
      return { blacklisted: false, cancelled: false, archived: false, alreadyProcessed };
    }
    let blacklisted = false;
    // Resolved from the linked contact or the mirror order — also used to find
    // the Shopify customer to tag.
    let identPhone: string | null = null;
    let identEmail: string | null = null;
    try {
      const order = await this.prisma.shopifyOrder.findUnique({
        where: {
          company_id_shopify_order_gid: {
            company_id: companyId,
            shopify_order_gid: shipment.shopify_order_gid,
          },
        },
        select: { phone: true, email: true },
      });
      identPhone = order?.phone ?? null;
      identEmail = order?.email ?? null;

      let contactId = shipment.contact_id ?? null;
      if (!contactId) {
        const digits = (identPhone ?? '').replace(/\D/g, '');
        const last10 = digits.slice(-10);
        if (last10.length >= 7) {
          const contact = await this.prisma.contact.findFirst({
            where: { company_id: companyId, phone: { contains: last10 }, deleted_at: null },
            select: { id: true },
          });
          contactId = contact?.id ?? null;
        }
      }
      if (contactId) {
        const c = await this.prisma.contact.findUnique({
          where: { id: contactId },
          select: { tags: true, phone: true, email: true },
        });
        if (!identPhone) identPhone = c?.phone ?? null;
        if (!identEmail) identEmail = c?.email ?? null;
        const existing = Array.isArray(c?.tags)
          ? (c!.tags as unknown[]).map((t) => String(t))
          : [];
        const tags = existing.some(
          (t) => t.toLowerCase() === RETURN_BLACKLIST_TAG.toLowerCase(),
        )
          ? existing
          : [...existing, RETURN_BLACKLIST_TAG];
        await this.prisma.contact.update({
          where: { id: contactId },
          data: { status: 'blocked', tags },
        });
        blacklisted = true;
        try {
          this.gateway.emitToCompany(companyId, 'contact.updated', { contactId, change: 'blocked' });
        } catch { /* best-effort */ }
      }
    } catch (err) {
      this.logger.warn(
        `processReturn: blacklist failed for shipment ${shipment.id} (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    // Push the "black list" tag to the Shopify customer (best-effort, matched by
    // phone/email). Never blocks the return handling.
    void this.shopifyService
      .blacklistShopifyCustomer(companyId, {
        phone: identPhone,
        email: identEmail,
      })
      .catch(() => undefined);

    // Cancel + archive the Shopify order (skip the heavy re-run if already done).
    let cancelled = false;
    let archived = false;
    // A Shopify cancel that failed earlier (throttle, network) is retried on the
    // next receive of the same parcel: "already processed" only skips the work
    // when the mirror order is actually cancelled.
    let needsShopifyCancel = !alreadyProcessed;
    if (alreadyProcessed) {
      const mirror = await this.prisma.shopifyOrder
        .findUnique({
          where: {
            company_id_shopify_order_gid: {
              company_id: companyId,
              shopify_order_gid: shipment.shopify_order_gid,
            },
          },
          select: { cancelled_at: true, financial_status: true },
        })
        .catch(() => null);
      const paid = /^paid$/i.test(mirror?.financial_status ?? '');
      needsShopifyCancel = !!mirror && mirror.cancelled_at == null && !paid;
    }
    if (needsShopifyCancel) {
      // BEFORE cancelling, mark the delivery FAILED in Shopify too — push a
      // FAILURE fulfillment event so the order's fulfillment reflects the failed
      // delivery, matching the shipment's 'failed' status here. Best-effort and
      // non-throwing: a missing/closed fulfillment must not block the cancel.
      await this.pushFailedToShopify(companyId, shipment).catch(() => undefined);
      try {
        // When CodesApp restocks returns itself (inventory module + "restock
        // returns" on), Shopify must NOT restock on cancel too — that counted
        // every returned unit twice. CodesApp restocks on PHYSICAL receipt.
        const ownsRestock = await this.shopifyService
          .ownsReturnRestock(companyId)
          .catch(() => false);
        const r = await this.shopifyService.processOrderReturn(
          companyId,
          shipment.shopify_order_gid,
          { restock: !ownsRestock },
        );
        cancelled = r.cancelled;
        archived = r.archived;
      } catch (err) {
        this.logger.warn(
          `processReturn: Shopify cancel/archive failed for ${shipment.shopify_order_gid} (company ${companyId}): ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    this.logger.log(
      `Return processed (${source}) shipment ${shipment.id} order ${shipment.shopify_order_name ?? shipment.shopify_order_gid}: blacklisted=${blacklisted} cancelled=${cancelled} archived=${archived}${alreadyProcessed ? ' (already processed)' : ''}`,
    );
    return { blacklisted, cancelled, archived, alreadyProcessed };
  }

  /**
   * Push a FAILURE fulfillment event to Shopify for a returned/undelivered
   * parcel, so the order's fulfillment shows the failed delivery — mirrors the
   * status-sync's own event push (and the invoice service's delivered push).
   * Resolves the fulfillment GID (backfilling it if missing) and is entirely
   * best-effort: an order with no fulfillment simply has nothing to attach to.
   */
  private async pushFailedToShopify(
    companyId: number,
    shipment: {
      id: number;
      shopify_order_gid: string;
      shopify_fulfillment_gid: string | null;
      shopify_store_id?: number | null;
    },
  ): Promise<void> {
    const event = SHIPMENT_STATUS_TO_SHOPIFY_EVENT['failed'];
    if (!event) return;
    let gid = shipment.shopify_fulfillment_gid;
    if (!gid) {
      gid = await this.shopify
        .getFulfillmentGid(companyId, shipment.shopify_order_gid, shipment.shopify_store_id)
        .catch(() => null);
      if (gid) {
        await this.prisma.shipment
          .update({ where: { id: shipment.id }, data: { shopify_fulfillment_gid: gid } })
          .catch(() => undefined);
      }
    }
    if (!gid) return; // no fulfillment on the order — nothing to attach an event to
    await this.shopify
      .createFulfillmentEvent(companyId, gid, event, undefined, shipment.shopify_store_id)
      .catch(() => undefined);
  }

  /**
   * Bulk "mark received" (RTO) for many parcels at once — by shipment ids OR by
   * order numbers (with or without a leading '#'). Only failed/attempted/returned
   * shipments are received; anything else is skipped, and order numbers with no
   * matching shipment are reported as not-found. Each parcel runs the full return
   * automation (blacklist + Shopify cancel/archive) via processReturn.
   */
  async bulkReceive(
    companyId: number,
    params: {
      shipmentIds?: number[];
      orderNames?: string[];
      userId?: number;
      receivedAt?: Date;
      /** Multi-Store: scope order-name matching to one store. */
      store?: number;
    },
  ): Promise<{ received: number; skipped: number; notFound: string[]; ambiguous?: string[] }> {
    // A physically-returned parcel can be received from ANY in-flight state —
    // the courier status often lags the parcel arriving back in hand (e.g. an
    // 'out_for_delivery' RTO). Only a delivered or already-cancelled parcel can't
    // be received here.
    const RECEIVABLE = RECEIVABLE_STATUSES;

    let shipments: { id: number; status: ShipmentStatus; shopify_order_name: string | null }[] = [];
    let requested: string[] = [];
    // Order numbers that match parcels in MORE THAN ONE store (no store given).
    // Receiving both would RTO the wrong store's parcel, so they're skipped.
    const ambiguous: string[] = [];

    if (params.shipmentIds?.length) {
      const ids = [...new Set(params.shipmentIds.filter((n) => Number.isFinite(n)))];
      shipments = await this.prisma.shipment.findMany({
        where: { company_id: companyId, id: { in: ids } },
        select: { id: true, status: true, shopify_order_name: true },
      });
    } else if (params.orderNames?.length) {
      // Normalize to Shopify's stored "#NNNN" form.
      requested = [
        ...new Set(
          params.orderNames
            .map((n) => (n || '').trim())
            .filter(Boolean)
            .map((n) => `#${n.replace(/^#+/, '')}`),
        ),
      ];
      const byName = await this.prisma.shipment.findMany({
        where: {
          company_id: companyId,
          shopify_order_name: { in: requested },
          ...(params.store ? { shopify_store_id: params.store } : {}),
        },
        select: { id: true, status: true, shopify_order_name: true, shopify_store_id: true },
      });
      const storesByName = new Map<string, Set<number | null>>();
      for (const s of byName) {
        const k = s.shopify_order_name ?? '';
        if (!storesByName.has(k)) storesByName.set(k, new Set());
        storesByName.get(k)!.add(s.shopify_store_id);
      }
      for (const [name, set] of storesByName) if (set.size > 1) ambiguous.push(name);
      shipments = byName.filter((s) => !ambiguous.includes(s.shopify_order_name ?? ''));
    }

    const foundNames = new Set(shipments.map((s) => s.shopify_order_name));
    const notFound = requested.filter((n) => !foundNames.has(n) && !ambiguous.includes(n));

    let received = 0;
    let skipped = 0;
    for (const s of shipments) {
      if (!RECEIVABLE.includes(s.status)) {
        skipped++;
        continue;
      }
      try {
        await this.processReturn(companyId, s.id, 'manual', params.userId, params.receivedAt);
        received++;
      } catch {
        skipped++;
      }
    }
    return { received, skipped: skipped + ambiguous.length, notFound, ambiguous };
  }

  /**
   * Look up a shipment by its courier tracking (AWB/CN) number, tenant-scoped —
   * the barcode-scan receive flow calls this on each decode to resolve a scanned
   * label to an order before it's added to the pileup list. Returns null when no
   * shipment carries that tracking number (the UI flags it "not found — verify").
   */
  async lookupByTracking(
    companyId: number,
    trackingNumber: string,
  ): Promise<ParcelLookupResult | null> {
    const tn = (trackingNumber || '').trim();
    if (!tn) return null;
    return this.resolveParcel({
      company_id: companyId,
      courier_tracking_number: tn,
    });
  }

  /**
   * Resolve an ORDER NUMBER (e.g. "#40412" or "40412") to its shipment — the
   * fallback for the return scanner when a parcel's AWB barcode/QR is damaged
   * and can't be scanned. Matches the order name with or without the leading
   * '#'; picks the most recent shipment for that order.
   */
  async lookupByOrder(
    companyId: number,
    orderNo: string,
  ): Promise<ParcelLookupResult | null> {
    const raw = (orderNo || '').trim();
    if (!raw) return null;
    const digits = raw.replace(/[^0-9]/g, '');
    if (!digits) return null;
    return this.resolveParcel({
      company_id: companyId,
      shopify_order_name: { in: [`#${digits}`, digits] },
    });
  }

  /**
   * "Needs review" — parcels whose records disagree in a way that costs money
   * and that no rule could settle automatically (owner/admin, read-only):
   *  - paid_then_received: delivered + COD paid by the courier, then received as
   *    a return (customer blocked, order marked failed) — was the scan wrong, or
   *    did the courier pay for a parcel it brought back?
   *  - received_then_delivered: received back, later flipped to delivered/settled
   *    by a courier statement.
   *  - short_paid_marked_paid: statement paid less than the COD but the order is
   *    marked fully paid.
   * Each row carries the facts needed to decide; fixes are done by a person
   * (unblock the customer from the contact, claim from the courier, …).
   */
  async needsReview(companyId: number) {
    type Row = {
      kind: 'paid_then_received' | 'received_then_delivered' | 'short_paid_marked_paid';
      shipmentId: number | null;
      orderName: string | null;
      courier: string | null;
      tracking: string | null;
      deliveredAt: Date | null;
      receivedAt: Date | null;
      settledAt: Date | null;
      statement: string | null;
      amount: number | null;
      shortBy: number | null;
      contactId: number | null;
      contactBlocked: boolean;
      receivedBy: string | null;
    };
    const rows: Row[] = [];
    const ships = await this.prisma.shipment.findMany({
      where: {
        company_id: companyId,
        is_replacement: false,
        received_at: { not: null },
        OR: [
          { delivered_at: { not: null }, courier_settled_at: { not: null } },
          { status: 'delivered' },
        ],
      },
      select: {
        id: true,
        status: true,
        shopify_order_gid: true,
        shopify_order_name: true,
        courier_type: true,
        courier_tracking_number: true,
        delivered_at: true,
        received_at: true,
        courier_settled_at: true,
        contact_id: true,
        received_by_user_id: true,
        courier_invoice_id: true,
      },
      orderBy: { received_at: 'desc' },
      take: 300,
    });
    const gids = ships.map((s) => s.shopify_order_gid);
    const [orders, invoices, users] = await Promise.all([
      gids.length
        ? this.prisma.shopifyOrder.findMany({
            where: { company_id: companyId, shopify_order_gid: { in: gids } },
            select: { shopify_order_gid: true, total_price: true, phone: true },
          })
        : [],
      this.prisma.courierInvoice.findMany({
        where: { company_id: companyId, id: { in: ships.map((s) => s.courier_invoice_id).filter((x): x is number => x != null) } },
        select: { id: true, invoice_number: true },
      }),
      this.prisma.user.findMany({
        where: { company_id: companyId, id: { in: ships.map((s) => s.received_by_user_id).filter((x): x is number => x != null) } },
        select: { id: true, name: true },
      }),
    ]);
    const orderBy = new Map(orders.map((o) => [o.shopify_order_gid, o]));
    const invBy = new Map(invoices.map((i) => [i.id, i.invoice_number]));
    const userBy = new Map(users.map((u) => [u.id, u.name]));
    for (const s of ships) {
      const paidThenReceived =
        !!s.delivered_at && !!s.courier_settled_at && !!s.received_at &&
        s.delivered_at < s.received_at && s.courier_settled_at < s.received_at;
      const flipped = s.status === 'delivered';
      if (!paidThenReceived && !flipped) continue;
      const o = orderBy.get(s.shopify_order_gid);
      rows.push({
        kind: flipped ? 'received_then_delivered' : 'paid_then_received',
        shipmentId: s.id,
        orderName: s.shopify_order_name,
        courier: s.courier_type,
        tracking: s.courier_tracking_number,
        deliveredAt: s.delivered_at,
        receivedAt: s.received_at,
        settledAt: s.courier_settled_at,
        statement: s.courier_invoice_id ? invBy.get(s.courier_invoice_id) ?? null : null,
        amount: o?.total_price != null ? Number(o.total_price) : null,
        shortBy: null,
        contactId: s.contact_id,
        contactBlocked: false,
        receivedBy: s.received_by_user_id ? userBy.get(s.received_by_user_id) ?? null : null,
      });
    }

    // Short-paid statement lines whose order is now marked fully paid.
    const short = await this.prisma.$queryRaw<
      Array<{ invoice_number: string | null; courier_type: string; orderName: string | null; expectedCod: number | null; codAmount: number | null; trackingNumber: string | null; shipmentId: number | null }>
    >`
      SELECT ci.invoice_number, ci.courier_type, j.orderName, j.expectedCod, j.codAmount, j.trackingNumber, j.shipmentId
        FROM courier_invoices ci
        CROSS JOIN JSON_TABLE(ci.\`lines\`, '$[*]' COLUMNS(
          codMismatch VARCHAR(5) PATH '$.codMismatch',
          codAmount DOUBLE PATH '$.codAmount',
          expectedCod DOUBLE PATH '$.expectedCod',
          orderName VARCHAR(64) PATH '$.orderName',
          trackingNumber VARCHAR(64) PATH '$.trackingNumber',
          shipmentId INT PATH '$.shipmentId'
        )) j
        JOIN shopify_orders o ON o.company_id = ci.company_id AND o.order_name = j.orderName
       WHERE ci.company_id = ${companyId} AND ci.status = 'applied' AND ci.is_rollup = 0
         AND j.codMismatch = 'true' AND j.codAmount > 0 AND j.codAmount < j.expectedCod - 0.5
         AND o.total_outstanding <= 0.5
       ORDER BY ci.id DESC
       LIMIT 200`.catch(() => []);
    for (const r of short) {
      rows.push({
        kind: 'short_paid_marked_paid',
        shipmentId: r.shipmentId != null ? Number(r.shipmentId) : null,
        orderName: r.orderName,
        courier: r.courier_type,
        tracking: r.trackingNumber,
        deliveredAt: null,
        receivedAt: null,
        settledAt: null,
        statement: r.invoice_number,
        amount: r.expectedCod != null ? Number(r.expectedCod) : null,
        shortBy: r.expectedCod != null && r.codAmount != null ? Math.round((Number(r.expectedCod) - Number(r.codAmount)) * 100) / 100 : null,
        contactId: null,
        contactBlocked: false,
        receivedBy: null,
      });
    }

    // Is the customer still blocked? (by linked contact)
    const cids = [...new Set(rows.map((r) => r.contactId).filter((x): x is number => x != null))];
    if (cids.length) {
      const blocked = await this.prisma.contact.findMany({
        where: { company_id: companyId, id: { in: cids }, status: 'blocked' },
        select: { id: true },
      });
      const set = new Set(blocked.map((b) => b.id));
      for (const r of rows) r.contactBlocked = r.contactId != null && set.has(r.contactId);
    }
    return { rows };
  }

  // ── Pack station ─────────────────────────────────────────────────────────
  /** Resolve a scanned code (tracking number or order number) to a parcel +
   *  its items, for the pack-station checklist. */
  async packLookup(companyId: number, code: string) {
    const raw = (code || '').trim();
    if (!raw) throw new BadRequestException('Scan or type a tracking or order number');
    const digits = raw.replace(/^#/, '');
    // A typed order number that matches parcels of two different orders (same
    // number in two stores) is refused — packing the wrong order is worse.
    if (/^\d+$/.test(digits)) {
      const byName = await this.prisma.shipment.findMany({
        where: {
          company_id: companyId,
          is_replacement: false,
          shopify_order_name: { in: [`#${digits}`, digits] },
          courier_tracking_number: { not: raw },
        },
        select: { shopify_order_gid: true },
        take: 5,
      });
      if (new Set(byName.map((r) => r.shopify_order_gid)).size > 1) {
        throw new ConflictException({
          message: `Order #${digits} exists in more than one store — scan the tracking label instead.`,
          code: 'AMBIGUOUS_ORDER',
        });
      }
    }
    const shipment = await this.prisma.shipment.findFirst({
      where: {
        company_id: companyId,
        OR: [
          { courier_tracking_number: raw },
          ...(/^\d+$/.test(digits) ? [{ shopify_order_name: { in: [`#${digits}`, digits] } }] : []),
        ],
      },
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        shopify_order_gid: true,
        shopify_order_name: true,
        courier_type: true,
        courier_tracking_number: true,
        status: true,
        packed_at: true,
        packed_by_user_id: true,
      },
    });
    if (!shipment) throw new NotFoundException(`No booked parcel found for "${raw}"`);
    const gid = shipment.shopify_order_gid.replace(/#R\d+$/, '');
    const order = await this.prisma.shopifyOrder.findUnique({
      where: { company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: gid } },
      select: { customer_name: true, city: true, total_outstanding: true, line_items: true, shopify_store_id: true },
    });
    const rawItems = Array.isArray(order?.line_items) ? (order!.line_items as Array<Record<string, unknown>>) : [];
    // Inventory: shelf + item code so the packer walks straight to it.
    const gids = rawItems.map((it) => String(it?.variantId ?? '')).filter((g) => g.startsWith('gid://'));
    const inv = gids.length
      ? await this.prisma.inventoryVariant
          .findMany({
            where: { company_id: companyId, shopify_variant_gid: { in: gids }, ...(order?.shopify_store_id ? { shopify_store_id: order.shopify_store_id } : {}) },
            select: { shopify_variant_gid: true, item: { select: { shelf_location: true, item_code: true } } },
          })
          .catch(() => [])
      : [];
    const invBy = new Map(inv.map((r) => [r.shopify_variant_gid, r.item]));
    const items = rawItems
      .map((it) => {
        const v = (it?.variantTitle ?? it?.variant_title ?? null) as string | null;
        const info = invBy.get(String(it?.variantId ?? ''));
        return {
          title: String(it?.title ?? it?.name ?? 'Item').trim() || 'Item',
          variant: v && String(v).trim() && !/default title/i.test(String(v)) ? String(v).trim() : null,
          sku: (it?.sku as string | null) ?? null,
          quantity: Number(it?.quantity ?? it?.qty ?? 1) || 1,
          shelf: info?.shelf_location ?? null,
          itemCode: info?.item_code ?? null,
        };
      })
      // walk the shelves in order
      .sort((a, b) => (a.shelf ?? '\uffff').localeCompare(b.shelf ?? '\uffff', undefined, { numeric: true }));
    const packedBy = shipment.packed_by_user_id
      ? await this.prisma.user.findUnique({ where: { id: shipment.packed_by_user_id }, select: { name: true } })
      : null;
    return {
      shipmentId: shipment.id,
      orderName: shipment.shopify_order_name,
      tracking: shipment.courier_tracking_number,
      courier: shipment.courier_type,
      status: shipment.status,
      customerName: order?.customer_name ?? null,
      city: order?.city ?? null,
      cod: order?.total_outstanding != null ? Number(order.total_outstanding) : null,
      items,
      packedAt: shipment.packed_at?.toISOString() ?? null,
      packedBy: packedBy?.name ?? null,
    };
  }

  /** Mark a parcel packed by this user (idempotent; a re-pack by someone else moves the credit). */
  async markPacked(companyId: number, userId: number, shipmentId: number) {
    const s = await this.prisma.shipment.findFirst({
      where: { id: shipmentId, company_id: companyId },
      select: {
        id: true,
        status: true,
        packed_by_user_id: true,
        shopify_order_gid: true,
        shopify_order_name: true,
        courier_tracking_number: true,
        received_at: true,
      },
    });
    if (!s) throw new NotFoundException('Shipment not found');
    if (['cancelled', 'returned', 'failed', 'delivered', 'address_issue'].includes(s.status) || s.received_at) {
      throw new BadRequestException(
        s.status === 'address_issue'
          ? 'This order has an address problem and was never booked — fix it before packing.'
          : `This parcel is ${s.status}, so it cannot be packed.`,
      );
    }
    if (!s.courier_tracking_number) {
      throw new BadRequestException('This parcel has no tracking number yet — book it first.');
    }
    const now = new Date();
    // First packer keeps the credit; a second scan by someone else is a no-op
    // (it used to move the "packed" credit to whoever scanned last).
    if (s.packed_by_user_id == null) {
      const claimed = await this.prisma.shipment.updateMany({
        where: { id: s.id, packed_by_user_id: null },
        data: { packed_by_user_id: userId, packed_at: now },
      });
      if (claimed.count !== 1) return { ok: true, ...(await this.packStats(companyId, userId)) };
      void this.attribution.record(
        companyId,
        userId,
        'packed',
        { gid: s.shopify_order_gid, name: s.shopify_order_name },
        { force: true, at: now },
      );
      try {
        this.gateway.emitOrdersChanged(companyId);
      } catch {
        /* never block packing */
      }
    }
    return { ok: true, ...(await this.packStats(companyId, userId)) };
  }

  /** The packer's own counters: today (tenant clock) + this month. */
  async packStats(companyId: number, userId: number) {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
    const tz = c?.timezone ?? null;
    const { dateStr } = localParts(new Date(), tz);
    const dayStart = localTimeToInstant(dateStr, '00:00', tz);
    const monthStart = localTimeToInstant(`${dateStr.slice(0, 7)}-01`, '00:00', tz);
    const [today, month] = await Promise.all([
      this.prisma.orderAttribution.count({ where: { company_id: companyId, user_id: userId, kind: 'packed', at: { gte: dayStart } } }),
      this.prisma.orderAttribution.count({ where: { company_id: companyId, user_id: userId, kind: 'packed', at: { gte: monthStart } } }),
    ]);
    return { packedToday: today, packedThisMonth: month };
  }

  /** Shared parcel resolver for the tracking + order-number lookups. */
  private async resolveParcel(
    where: Prisma.ShipmentWhereInput,
  ): Promise<ParcelLookupResult | null> {
    const shipment = await this.prisma.shipment.findFirst({
      where,
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        company_id: true,
        shopify_order_gid: true,
        shopify_order_name: true,
        courier_type: true,
        courier_tracking_number: true,
        status: true,
        received_at: true,
        delivered_at: true,
        courier_settled_at: true,
      },
    });
    if (!shipment) return null;
    const order = await this.prisma.shopifyOrder.findUnique({
      where: {
        company_id_shopify_order_gid: {
          company_id: shipment.company_id,
          shopify_order_gid: shipment.shopify_order_gid,
        },
      },
      select: { customer_name: true },
    });
    return {
      shipmentId: shipment.id,
      orderName: shipment.shopify_order_name,
      tracking: shipment.courier_tracking_number,
      courier: shipment.courier_type,
      status: shipment.status,
      customerName: order?.customer_name ?? null,
      receivedAt: shipment.received_at,
      deliveredAt: shipment.delivered_at,
      codSettledAt: shipment.courier_settled_at,
      receivable: notReturnReason(shipment) == null,
      notReturnReason: notReturnReason(shipment),
    };
  }

  /**
   * Unified RTO receive — the ONE receiving implementation behind the per-row
   * "Mark received" button, the bulk-receive box, and the barcode scanner.
   * Resolves parcels by shipment id OR tracking (AWB/CN) number, tenant-scoped,
   * then runs the full return automation per parcel (mark returned + stamp the
   * human-confirmed received_at + blacklist + Shopify cancel/archive) via
   * processReturn. Idempotent (a re-scan of an already-received parcel is a
   * cheap no-op). Tracking numbers that resolve to no shipment are reported.
   */
  async confirmReceived(
    companyId: number,
    params: {
      shipmentIds?: number[];
      trackingNumbers?: string[];
      userId?: number;
      receivedAt?: Date;
    },
  ): Promise<{ received: number; failed: number; notFound: string[] }> {
    const ids = new Set<number>(
      (params.shipmentIds ?? []).filter((n) => Number.isFinite(n)),
    );
    const notFound: string[] = [];

    const trackings = [
      ...new Set((params.trackingNumbers ?? []).map((t) => (t || '').trim()).filter(Boolean)),
    ];
    if (trackings.length) {
      const found = await this.prisma.shipment.findMany({
        where: { company_id: companyId, courier_tracking_number: { in: trackings } },
        select: { id: true, courier_tracking_number: true },
      });
      const foundTns = new Set(found.map((s) => s.courier_tracking_number));
      for (const s of found) ids.add(s.id);
      for (const t of trackings) if (!foundTns.has(t)) notFound.push(t);
    }

    let received = 0;
    let failed = 0;
    for (const id of ids) {
      try {
        await this.processReturn(companyId, id, 'manual', params.userId, params.receivedAt);
        received++;
      } catch (err) {
        failed++;
        this.logger.warn(
          `confirmReceived: shipment ${id} (company ${companyId}) failed: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
    return { received, failed, notFound };
  }

  /**
   * Enqueue a barcode-scan RTO receive batch. The scanner UI is fire-and-forget:
   * it returns immediately and this drains on the courier-rto-receive queue,
   * running confirmReceived (courier cancel + Shopify cancel/archive per parcel)
   * off the request path. Returns the count queued.
   */
  async enqueueRtoReceive(
    companyId: number,
    input: { trackingNumbers?: string[]; shipmentIds?: number[]; receivedAt?: Date },
    userId?: number,
  ): Promise<{
    queued: number;
    refused: { shipmentId: number; tracking: string | null; orderName: string | null; reason: string }[];
    notFound: string[];
  }> {
    const tns = [
      ...new Set((input.trackingNumbers ?? []).map((t) => (t || '').trim()).filter(Boolean)),
    ].slice(0, 500);
    const sids = [
      ...new Set((input.shipmentIds ?? []).filter((n) => Number.isFinite(n))),
    ].slice(0, 500);
    if (!tns.length && !sids.length)
      throw new BadRequestException('No parcels scanned or added.');

    // Refuse what isn't a return BEFORE queueing (the worker re-checks too), so
    // the scanner shows the operator which parcels were left out and why.
    const rows = await this.prisma.shipment.findMany({
      where: {
        company_id: companyId,
        OR: [
          ...(tns.length ? [{ courier_tracking_number: { in: tns } }] : []),
          ...(sids.length ? [{ id: { in: sids } }] : []),
        ],
      },
      select: {
        id: true,
        courier_tracking_number: true,
        shopify_order_name: true,
        status: true,
        received_at: true,
        delivered_at: true,
        courier_settled_at: true,
      },
    });
    const refused: { shipmentId: number; tracking: string | null; orderName: string | null; reason: string }[] = [];
    const okIds = new Set<number>();
    for (const r of rows) {
      const reason = notReturnReason(r);
      if (reason) refused.push({ shipmentId: r.id, tracking: r.courier_tracking_number, orderName: r.shopify_order_name, reason });
      else okIds.add(r.id);
    }
    const foundTns = new Set(rows.map((r) => r.courier_tracking_number));
    const notFound = tns.filter((t) => !foundTns.has(t));
    if (!okIds.size) {
      return { queued: 0, refused, notFound };
    }
    await this.jobQueue.enqueue(
      COURIER_RTO_RECEIVE_QUEUE,
      {
        companyId,
        trackingNumbers: [],
        shipmentIds: [...okIds],
        userId,
        receivedAtIso: input.receivedAt?.toISOString(),
      } satisfies RtoReceiveJobPayload,
      {
        maxAttempts: 1, // per-parcel outcomes captured in confirmReceived; no whole-batch retry
        // A double-clicked Confirm must not queue the same batch twice.
        // Hashed: jobs.dedup_key is VARCHAR(128) — the raw id list overflowed it
        // on big scan batches (Prisma "value too long" → "Something went wrong").
        dedupKey: `rto-receive:${companyId}:${createHash('sha1')
          .update([...okIds].sort((a, b) => a - b).join(','))
          .digest('hex')}`,
      },
    );
    return { queued: okIds.size, refused, notFound };
  }

  private async processRtoReceiveJob(payload: RtoReceiveJobPayload): Promise<void> {
    const receivedAt = payload.receivedAtIso
      ? new Date(payload.receivedAtIso)
      : undefined;
    const res = await this.confirmReceived(payload.companyId, {
      trackingNumbers: payload.trackingNumbers,
      shipmentIds: payload.shipmentIds,
      userId: payload.userId,
      receivedAt: receivedAt && !Number.isNaN(receivedAt.getTime()) ? receivedAt : undefined,
    });
    const total =
      payload.trackingNumbers.length + (payload.shipmentIds?.length ?? 0);
    this.logger.log(
      `RTO scan receive (company ${payload.companyId}): received=${res.received} failed=${res.failed} notFound=${res.notFound.length} of ${total}`,
    );
  }

  private async processBookingJob(payload: BookJobPayload): Promise<void> {
    const shipment = await this.prisma.shipment.findUnique({
      where: { id: payload.shipmentId },
    });
    if (!shipment) return;
    // A late webhook may already have advanced the parcel to a terminal state —
    // don't (re)book a cancelled/returned order.
    if (['cancelled', 'returned'].includes(shipment.status)) return;

    try {
      await this.runBookingPipeline(shipment);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const permanent = isPermanentBookingError(err);
      // Re-read the tracking number: if the courier step succeeded (tracking
      // persisted) but a LATER step failed, the parcel IS real — keep it 'booked'
      // and only record the error. Only a booking that never reached the courier
      // (no tracking number) reverts to address_issue so it resurfaces in the
      // needs-attention worklist.
      const fresh = await this.prisma.shipment.findUnique({
        where: { id: shipment.id },
        select: { status: true, courier_tracking_number: true },
      });
      const gotTracking = !!fresh?.courier_tracking_number;
      const revert =
        !gotTracking && fresh?.status === 'booked'
          ? { status: 'address_issue' as const }
          : {};
      await this.prisma.shipment.update({
        where: { id: shipment.id },
        data: {
          ...revert,
          booking_error: message,
          address_issue_reason:
            shipment.address_issue_reason ??
            (gotTracking ? undefined : 'Booking failed — see booking error.'),
        },
      });
      // Permanent (bad data / already-fulfilled) → surface now, do NOT retry.
      // Transient (network / courier / Shopify hiccup) → rethrow so the queue
      // backs off and retries (maxAttempts).
      if (!permanent) throw err;
    } finally {
      // Per-courier lane pacing: hold this (serial-keyed) slot for throttleMs so
      // the NEXT booking on the SAME courier can't start yet. Different couriers
      // use different serial keys and book in parallel — unaffected.
      if (payload.throttleMs && payload.throttleMs > 0) {
        await sleep(payload.throttleMs);
      }
    }
  }

  /**
   * The book → fulfill → tag pipeline, made IDEMPOTENT so any retry / re-claim
   * never double-books:
   *  - Phase A (book at courier) runs only if we have no tracking number yet, and
   *    persists the tracking number IMMEDIATELY (before Shopify) so a later
   *    failure + retry resumes from Phase B instead of booking a second parcel.
   *  - Phase B (Shopify fulfill) runs only if we have no fulfillment GID yet.
   *  - Phase C (tag) is best-effort (tag-add is idempotent) and never fails the job.
   */
  private async runBookingPipeline(shipment: Shipment): Promise<void> {
    // Multi-Store: use the shipment's stamped store, falling back to the mirror
    // order's store for legacy shipments created before the stamp existed (their
    // shopify_store_id is NULL). Without this, a secondary-store order books the
    // courier but fails to fulfil ("no open fulfillment") because the primary
    // store doesn't own that order.
    let storeId: number | null | undefined = shipment.shopify_store_id;
    if (storeId == null) {
      const mirrorStore = await this.prisma.shopifyOrder
        .findUnique({
          where: {
            company_id_shopify_order_gid: {
              company_id: shipment.company_id,
              shopify_order_gid: shipment.shopify_order_gid,
            },
          },
          select: { shopify_store_id: true },
        })
        .catch(() => null);
      storeId = mirrorStore?.shopify_store_id ?? undefined;
      // Backfill the shipment row so later status/tracking pushes use it too.
      if (storeId != null) {
        await this.prisma.shipment
          .update({ where: { id: shipment.id }, data: { shopify_store_id: storeId } })
          .catch(() => undefined);
      }
    }
    const order = await this.shopify.getOrderForBooking(
      shipment.company_id,
      shipment.shopify_order_name || '',
      storeId,
    );

    let trackingNumber = shipment.courier_tracking_number ?? null;
    let cityCode = shipment.courier_city_code ?? null;

    // ---- Phase A: book at the courier (skip if already booked) ----
    if (!trackingNumber) {
      // Fall back to the local mirror for any shipping field the LIVE Shopify
      // order leaves empty. Mirror is the source of truth (agent corrections +
      // webhook data) and the COD-amount source; live Shopify is only a fallback.
      const mirror = await this.prisma.shopifyOrder.findUnique({
        where: {
          company_id_shopify_order_gid: {
            company_id: shipment.company_id,
            shopify_order_gid: shipment.shopify_order_gid,
          },
        },
        select: {
          total_outstanding: true,
          total_price: true,
          advance_amount: true,
          email: true,
          line_items: true,
          customer_name: true,
          phone: true,
          city: true,
          address1: true,
          address2: true,
        },
      });
      // Live Shopify is the authority for WHAT is in the parcel (items + COD): the
      // mirror can lag an order edit. Only trust it when the lookup (by order
      // number) really returned THIS order — a Woo order or another store's order
      // of the same number must never leak into the slip.
      const liveOrder =
        order && order.orderGid === shipment.shopify_order_gid ? order : null;
      // Never fall back to a mismatched order's shipping (same number, other store).
      const live = liveOrder?.shipping;
      const dest = {
        // Shipping name first (that's what an agent corrects); mirror next.
        name: (liveOrder?.shipping?.name || mirror?.customer_name || live?.name || '').trim(),
        phone: (mirror?.phone || live?.phone || '').trim(),
        city: (mirror?.city || live?.city || '').trim(),
        address1: (mirror?.address1 || live?.address1 || '').trim(),
        address2: (mirror?.address2 || live?.address2 || undefined) ?? undefined,
      };
      if (!dest.name || !dest.phone || !dest.city || !dest.address1) {
        throw new Error(
          `Incomplete shipping details for booking — need name, phone, city and street address. ` +
            `Missing: ${[
              !dest.name && 'name',
              !dest.phone && 'phone',
              !dest.city && 'city',
              !dest.address1 && 'address',
            ]
              .filter(Boolean)
              .join(', ')}.`,
        );
      }

      // DEX takes a free-text city + address (no city codes) — a mapping row is
      // optional there; every other courier must resolve a code.
      cityCode =
        shipment.courier_type === 'dex'
          ? ((await this.cityMapping.resolve(shipment.company_id, 'dex', dest.city)) ?? dest.city)
          : await this.cityMapping.requireCode(
              shipment.company_id,
              shipment.courier_type,
              dest.city,
            );
      const { credentialId, creds } = await this.registry.requireCredentials(
        shipment.company_id,
        shipment.courier_type,
      );
      const adapter = this.registry.getAdapter(shipment.courier_type);
      // COD must come from THIS order — live Shopify, else our mirror. When
      // neither knows it, stop: booking a parcel with COD 0 gives it away free.
      let codAmount: number;
      if (liveOrder?.totalOutstanding != null) codAmount = liveOrder.totalOutstanding;
      else if (mirror?.total_outstanding != null) codAmount = Number(mirror.total_outstanding);
      else {
        throw new Error(
          'COD amount unknown: the order could not be read from Shopify and has no saved outstanding amount. Refresh the order, then book again.',
        );
      }
      const totalPrice =
        liveOrder?.currentTotal != null
          ? liveOrder.currentTotal
          : mirror?.total_price != null
            ? Number(mirror.total_price)
            : undefined;
      // Advance orders: the courier collects total - advance (Shopify only
      // records the advance on Plus, so its live outstanding may be the full total).
      codAmount = codToCollect(codAmount, totalPrice, mirror?.advance_amount != null ? Number(mirror.advance_amount) : null) ?? codAmount;
      // Total units across the order's line items (mirror stores the raw JSON —
      // Prisma may hand it back already-parsed or as a string).
      let totalQuantity: number | undefined;
      // Build the courier's item description from the line_items JSON (which
      // carries variantTitle) rather than the stored summary string — so even
      // orders synced before the variant fix still send "2x Serum - 120ml".
      // Falls back to the stored summary, then to empty. Sent UNCAPPED — only
      // Trax documents a field limit (190 chars), which its adapter enforces;
      // PostEx/Leopards/Rocket document none, so they get the full description.
      let itemsDescription = liveOrder?.lineItemsSummary ?? '';
      // Structured lines for couriers that take items[] (RapidXpk).
      let items: Array<{ sku?: string; name: string; qty: number }> | undefined;
      try {
        const mirrorLi: unknown =
          typeof mirror?.line_items === 'string'
            ? JSON.parse(mirror.line_items)
            : mirror?.line_items;
        // Live current lines win; the mirror (current lines only) is the fallback.
        const rawLi: unknown = liveOrder?.lines.length
          ? liveOrder.lines
          : Array.isArray(mirrorLi)
            ? liveLines(mirrorLi as Array<Record<string, unknown>>)
            : mirrorLi;
        // The mirror disagreed with Shopify (stale after an edit) → heal it so the
        // board, pick list and labels match what we're about to book.
        if (
          liveOrder?.lines.length &&
          formatLineItemsSummary(liveOrder.lines) !==
            formatLineItemsSummary(
              Array.isArray(mirrorLi) ? liveLines(mirrorLi as SummaryLineItem[]) : [],
            )
        ) {
          void this.shopifyService
            .refreshOrderMirror(shipment.company_id, shipment.shopify_order_gid)
            .catch((e: unknown) =>
              this.logger.warn(
                `Mirror heal at booking failed (${shipment.shopify_order_name}): ${
                  e instanceof Error ? e.message : String(e)
                }`,
              ),
            );
        }
        if (Array.isArray(rawLi)) {
          const sum = (rawLi as Array<{ quantity?: number }>).reduce(
            (s, li) => s + (Number(li?.quantity) || 0),
            0,
          );
          if (sum > 0) totalQuantity = sum;
          const desc = formatLineItemsSummary(rawLi as SummaryLineItem[]);
          if (desc) itemsDescription = desc;
          items = (rawLi as Array<Record<string, unknown>>)
            .map((li) => {
              const title = String(li?.title ?? li?.name ?? '').trim();
              const variant = String(li?.variantTitle ?? li?.variant_title ?? '').trim();
              const sku = String(li?.sku ?? '').trim();
              const name = variant && variant !== 'Default Title' ? `${title} - ${variant}` : title;
              return { ...(sku ? { sku } : {}), name, qty: Number(li?.quantity) || 1 };
            })
            .filter((li) => li.name);
          if (!items.length) items = undefined;
        }
      } catch {
        // Malformed line_items JSON → fall back to the stored summary + default (1).
      }

      const result = await adapter.bookShipment(creds, {
        companyId: shipment.company_id,
        shopifyOrderName: order?.orderName || shipment.shopify_order_name || '',
        destination: {
          name: dest.name,
          phone: dest.phone,
          city: dest.city,
          cityCode,
          address1: dest.address1,
          address2: dest.address2,
        },
        codAmount,
        itemsDescription,
        pieces: 1,
        email: mirror?.email ?? undefined,
        totalPrice,
        totalQuantity,
        items,
      });

      trackingNumber = result.trackingNumber;
      const slipLink = extractSlipLink(result.raw);
      // PERSIST THE TRACKING NUMBER NOW — before Shopify. This is the double-book
      // guard: if Shopify (or the process) dies next, the retry sees this tracking
      // number and skips Phase A instead of booking a second parcel.
      await this.prisma.shipment.update({
        where: { id: shipment.id },
        data: {
          status: 'booked',
          courier_credential_id: credentialId,
          courier_tracking_number: trackingNumber,
          courier_ref: result.courierRef ?? null,
          courier_city_code: cityCode,
          courier_slip_link: slipLink ?? undefined,
          booked_at: new Date(),
          // Snapshot the address the courier actually got, so labels/loadsheets
          // (which prefer this snapshot) print the same destination.
          destination_city: dest.city,
          destination_address: [dest.address1, dest.address2].filter(Boolean).join(', '),
          // RapidXpk: keep the booking reply (carries external_id + tracking_url,
          // which its label + loadsheet print). Later webhooks overwrite it with
          // the same-shaped order body.
          ...(shipment.courier_type === 'rapidxpk' && result.raw && typeof result.raw === 'object'
            ? { raw_last_webhook: result.raw as object }
            : {}),
        },
      });
    }

    // ---- Phase B: fulfill in Shopify (skip if already fulfilled) ----
    const courierName = COURIER_DISPLAY_NAME[shipment.courier_type];
    // Only ever act on THIS order in Shopify (never a same-number order of
    // another store).
    const ownOrder = order && order.orderGid === shipment.shopify_order_gid ? order : null;
    if (!shipment.shopify_fulfillment_gid) {
      if (!ownOrder?.fulfillmentOrderId) {
        // Parcel IS booked at the courier, but Shopify has no open fulfillment
        // order (already fulfilled/closed elsewhere). Not a courier failure —
        // record it and stop; the status-sync keeps Shopify's tracking in step.
        await this.prisma.shipment.update({
          where: { id: shipment.id },
          data: {
            booking_error:
              'Booked at courier; the store had no open fulfillment to attach (already fulfilled/closed).',
          },
        });
        return;
      }
      const trackingUrl =
        courierTrackingUrl(shipment.courier_type, trackingNumber || '') || undefined;
      const { fulfillmentId, errors } = await this.shopify.createFulfillment(
        shipment.company_id,
        ownOrder.fulfillmentOrderId,
        trackingNumber || '',
        courierName,
        trackingUrl,
        storeId,
      );
      if (errors.length) {
        this.logger.warn(
          `fulfillmentCreate userErrors (shipment ${shipment.id}): ${errors.join('; ')}`,
        );
      }
      if (fulfillmentId) {
        await this.prisma.shipment.update({
          where: { id: shipment.id },
          data: { shopify_fulfillment_gid: fulfillmentId },
        });
      } else {
        // Booked at the courier but Shopify refused the fulfilment: keep the
        // error visible on the parcel (it used to be cleared below, so the order
        // looked fulfilled while Shopify still showed it unfulfilled).
        await this.prisma.shipment.update({
          where: { id: shipment.id },
          data: {
            booking_error: `Booked at courier, but the store fulfilment failed: ${
              errors.join('; ').slice(0, 300) || 'no fulfilment returned'
            }`,
          },
        });
        return;
      }
    }

    // ---- Phase C: tag the order (best-effort; tag-add is idempotent) ----
    if (ownOrder?.orderGid) {
      await this.shopify
        .tagOrder(shipment.company_id, ownOrder.orderGid, [courierName], [shipment.courier_type], storeId)
        .catch((e: unknown) =>
          this.logger.warn(
            `tagOrder failed (shipment ${shipment.id}): ${
              e instanceof Error ? e.message : String(e)
            }`,
          ),
        );
    }

    // Full success → clear any prior booking error AND the stale
    // 'Booking failed — see booking error.' reason a failed earlier attempt
    // wrote to address_issue_reason (else the now-booked parcel keeps showing the
    // ⚠ "Booking failed" warning even though it has a tracking number). Guard the
    // status write so a late retry can't regress a parcel a webhook already
    // advanced (in_transit/delivered/…): only a still-pre-transit row is
    // (re)affirmed 'booked'.
    await this.prisma.shipment.updateMany({
      where: { id: shipment.id, status: { in: ['booked', 'address_issue'] } },
      data: {
        status: 'booked',
        booking_error: null,
        address_issue_reason: null,
      },
    });
  }
}
