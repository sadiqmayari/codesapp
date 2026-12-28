import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CourierType, ShipmentStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { JobQueueService } from '../../common/services/job-queue.service';
import { CacheService } from '../../common/services/cache.service';
import { CourierRegistryService } from './courier-registry.service';
import { ShopifyService } from '../integrations/shopify/shopify.service';
import { ShipmentService } from './shipment.service';
import { CourierOpsService } from './courier-ops.service';
import { ShipmentTrackingService } from './shipment-tracking.service';
import { CourierChangeCursor } from './adapters/courier-adapter.interface';
import { ShopifyFulfillmentClient } from './shopify-fulfillment-client.service';
import { SHIPMENT_STATUS_TO_SHOPIFY_EVENT } from './couriers.constants';
import { isReturnedToShipper } from './adapters/return-status.util';
import { canMoveStatus } from './status-rank';
import { resolveShipperAdviceRequired } from './shipper-advice.util';
import { planExternalBookings } from './external-bookings.util';
import {
  CourierAdapter,
  UnmappedCourierStatusError,
} from './adapters/courier-adapter.interface';
import { runsBackground } from '../../common/utils/process-role';
import { SharedStateService } from '../../common/services/shared-state.service';
import { FeatureService } from '../../common/services/feature.service';

const SYNC_QUEUE = 'courier-status-sync';

// Per-tenant courier-sync cadence bounds. The sync re-polls couriers AND detects
// shipper-advice-required parcels, so the cadence is the tenant's "how often do
// we check for shipper advice / delivery updates" knob (Settings → Courier).
export const DEFAULT_SYNC_INTERVAL_MIN = 240; // 4h — the pre-schedule behaviour
export const MIN_SYNC_INTERVAL_MIN = 30; // floor — don't hammer courier APIs
export const MAX_SYNC_INTERVAL_MIN = 1440; // 24h ceiling
// How often the in-process scheduler wakes to enqueue any DUE tenants. This is
// the resolution of the per-tenant cadence (a tenant set to 30m is checked on
// the next ≤10m tick). Mirrors JobQueueService's own setInterval poller model;
// safe because the app runs as a single process/container.
const SCHEDULER_TICK_MS = 10 * 60 * 1000;

// Non-terminal shipment statuses — the ones worth re-checking. Delivered /
// returned / cancelled are terminal and left alone.
const NON_TERMINAL: ShipmentStatus[] = [
  'booked',
  'in_transit',
  'out_for_delivery',
  'picked_up',
  'ready_for_pickup',
  'attempted',
  'address_issue',
];

// 'failed' is re-polled too, but ONLY when recently updated: the tenant models
// return-in-motion legs as 'failed' (Failed tab) and those must keep tracking so
// they promote to 'returned' on physical arrival. A genuinely-dead parcel
// (lost / case-closed) stops churning courier APIs once it's older than this.
const FAILED_REPOLL_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000; // 60 days

interface SyncJob {
  kind: 'sync';
  companyId: number;
}

/**
 * Keeps shipment statuses fresh by pulling the courier's OWN tracking API for
 * every non-terminal shipment — the fix for parcels that get stuck (e.g. at
 * 'booked') because the courier→Shopify tracking sync never ran. Two phases:
 *  1. Enrich missing tracking numbers from Shopify (our shipments often lack
 *     them; Shopify's fulfillment carries them). This also yields Shopify's own
 *     displayStatus as a fallback for couriers with no pull API.
 *  2. Pull the current status from the courier (Trax/PostEx) by tracking number,
 *     map it, and update the shipment (+ the orders mirror for delivered).
 * Runs as a background job (courier-status-sync queue). Never throws per-parcel.
 */
@Injectable()
export class CourierStatusSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CourierStatusSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobQueue: JobQueueService,
    private readonly cache: CacheService,
    private readonly sharedState: SharedStateService,
    private readonly registry: CourierRegistryService,
    private readonly shopify: ShopifyService,
    private readonly shopifyFulfillment: ShopifyFulfillmentClient,
    private readonly shipments: ShipmentService,
    private readonly courierOps: CourierOpsService,
    private readonly tracking: ShipmentTrackingService,
    private readonly feature: FeatureService,
  ) {}

  private schedulerTimer?: ReturnType<typeof setInterval>;

  onModuleInit(): void {
    this.jobQueue.registerWorker(
      SYNC_QUEUE,
      (p) => this.runSync((p as SyncJob).companyId),
      1, // one sync per tenant at a time (each fans out many courier calls)
      900,
    );
    // In-process scheduler: every 10 min, enqueue a sync for every tenant whose
    // per-tenant cadence (companies.courier_sync_interval_minutes ?? default) has
    // elapsed. This lets a tenant pick a cadence FINER than the external 4h cron
    // (Settings → Courier) without a crontab edit. The external
    // /cron/couriers/sync-status endpoint calls the SAME gated method, so it's a
    // harmless safety net (never double-enqueues — dedupKey + last-run gate).
    if (!runsBackground()) return; // APP_ROLE=web: the worker container schedules.
    this.schedulerTimer = setInterval(() => {
      void this.syncAllCompanies().catch((e) =>
        this.logger.warn(`scheduler tick failed: ${(e as Error)?.message ?? e}`),
      );
    }, SCHEDULER_TICK_MS);
    // First tick a minute after boot (avoid hammering during startup).
    setTimeout(() => void this.syncAllCompanies().catch(() => undefined), 60_000);
    this.logger.log(
      'Registered courier-status-sync worker (concurrency=1, lease=900s) + per-tenant scheduler (tick 10m)',
    );
  }

  onModuleDestroy(): void {
    if (this.schedulerTimer) clearInterval(this.schedulerTimer);
  }

  /** Enqueue a status sync for a company (deduped so double-clicks coalesce). */
  async requestSync(companyId: number): Promise<{ started: true }> {
    await this.jobQueue.enqueue(
      SYNC_QUEUE,
      { kind: 'sync', companyId } satisfies SyncJob,
      { dedupKey: `courier-status-sync:${companyId}`, maxAttempts: 1 },
    );
    return { started: true };
  }

  /**
   * Replay each active courier's change feed (adapter.listChanges) through
   * ShipmentTrackingService.handleWebhookItem, resuming from
   * courier_credentials.sync_cursor and saving the cursor after every run.
   * Returns the couriers whose feed succeeded (their per-parcel poll is
   * skipped). Never throws.
   */
  private async runChangeFeeds(companyId: number): Promise<Set<CourierType>> {
    const ok = new Set<CourierType>();
    const active = await this.registry.getActiveCouriers(companyId).catch(() => [] as CourierType[]);
    for (const ct of active) {
      const adapter = this.registry.getAdapter(ct);
      if (!adapter.listChanges) continue;
      try {
        const row = await this.prisma.courierCredential.findUnique({
          where: { company_id_courier_type: { company_id: companyId, courier_type: ct } },
          select: { id: true, sync_cursor: true },
        });
        const creds = await this.registry.getCredentials(companyId, ct);
        if (!row || !creds) continue;
        let cursor = row.sync_cursor as unknown as CourierChangeCursor | null;
        if (!cursor?.since) {
          // First run: start at the oldest still-open parcel's booking (else 14d).
          const oldest = await this.prisma.shipment.findFirst({
            where: {
              company_id: companyId,
              courier_type: ct,
              status: { in: NON_TERMINAL },
              booked_at: { not: null },
            },
            orderBy: { booked_at: 'asc' },
            select: { booked_at: true },
          });
          const start = oldest?.booked_at ?? new Date(Date.now() - 14 * 24 * 3600 * 1000);
          cursor = { since: start.toISOString(), afterId: 0 };
        }
        let hasMore = true;
        let applied = 0;
        // A run walks at most a few feed pulls; hasMore across pulls continues.
        for (let round = 0; round < 3 && hasMore; round++) {
          const page = await adapter.listChanges(creds, cursor);
          for (const item of page.items) {
            await this.tracking
              .handleWebhookItem(companyId, ct, item)
              .then(() => applied++)
              .catch((e) =>
                this.logger.warn(
                  `${ct} change-feed item failed (company ${companyId}): ${(e as Error)?.message ?? e}`,
                ),
              );
          }
          cursor = page.cursor;
          hasMore = page.hasMore;
          await this.prisma.courierCredential.update({
            where: { id: row.id },
            data: { sync_cursor: cursor as unknown as object },
          });
        }
        ok.add(ct);
        this.logger.log(
          `${ct} change feed (company ${companyId}): ${applied} change(s) applied, cursor ${cursor.since}#${cursor.afterId ?? 0}${hasMore ? ' (more pending)' : ''}.`,
        );
      } catch (err) {
        this.logger.warn(
          `${ct} change feed failed (company ${companyId}) — falling back to per-parcel poll: ${(err as Error)?.message ?? err}`,
        );
      }
    }
    return ok;
  }

  /**
   * Scheduler + cron entrypoint — enqueue a sync for every company with active
   * couriers whose per-tenant cadence has elapsed. Gated by
   * companies.courier_sync_interval_minutes (?? DEFAULT) vs courier_sync_last_at,
   * so calling it every 10 min (scheduler) is cheap: most ticks enqueue nothing.
   * Both the in-process scheduler and the external /cron endpoint call this.
   */
  async syncAllCompanies(): Promise<{ enqueued: number }> {
    const rows = await this.prisma.courierCredential.findMany({
      where: { is_active: true },
      select: { company_id: true },
      distinct: ['company_id'],
    });
    // Super-admin module grant: a tenant with Couriers switched off stops syncing.
    const granted = await this.feature.companiesWith('couriers');
    const ids = rows.map((r) => r.company_id).filter((id) => granted.has(id));
    if (!ids.length) return { enqueued: 0 };
    const companies = await this.prisma.company.findMany({
      where: { id: { in: ids } },
      select: { id: true, courier_sync_interval_minutes: true, courier_sync_last_at: true },
    });
    const now = Date.now();
    let enqueued = 0;
    for (const c of companies) {
      const interval = Math.min(
        MAX_SYNC_INTERVAL_MIN,
        Math.max(
          MIN_SYNC_INTERVAL_MIN,
          c.courier_sync_interval_minutes ?? DEFAULT_SYNC_INTERVAL_MIN,
        ),
      );
      const last = c.courier_sync_last_at?.getTime() ?? 0;
      if (now - last < interval * 60_000) continue; // not due yet
      await this.requestSync(c.id);
      // Stamp the enqueue time first so a slow/failed run can't cause a tight
      // re-enqueue loop on the next tick (the dedupKey also coalesces).
      await this.prisma.company
        .update({ where: { id: c.id }, data: { courier_sync_last_at: new Date() } })
        .catch(() => undefined);
      enqueued++;
    }
    return { enqueued };
  }

  /**
   * Pick up parcels booked OUTSIDE CodesApp (e.g. in the TCS portal while the
   * order was fulfilled in Shopify with no tracking): pull the courier's
   * account-wide bookings report (adapter.listBookings), match each booking's
   * reference to ONE of the tenant's fulfilled orders (planExternalBookings —
   * shared-account safe), and create/fill the shipment row with the CN. The
   * status pull that follows in runSync then tracks it like any other parcel.
   * First run looks back 45 days, later runs 10. Never throws.
   */
  async importExternalBookings(companyId: number): Promise<void> {
    const active = await this.registry.getActiveCouriers(companyId).catch(() => [] as CourierType[]);
    for (const ct of active) {
      const adapter = this.registry.getAdapter(ct);
      if (!adapter.listBookings) continue;
      try {
        const row = await this.prisma.courierCredential.findUnique({
          where: { company_id_courier_type: { company_id: companyId, courier_type: ct } },
          select: { id: true, sync_cursor: true },
        });
        const creds = await this.registry.getCredentials(companyId, ct);
        if (!row || !creds) continue;
        const cursor = (row.sync_cursor ?? {}) as Record<string, unknown>;
        const firstRun = !cursor.bookingsScannedAt;
        const to = new Date();
        const from = new Date(to.getTime() - (firstRun ? 45 : 10) * 86_400_000);
        const bookings = await adapter.listBookings(creds, from, to);

        const orders = await this.prisma.shopifyOrder.findMany({
          where: {
            company_id: companyId,
            OR: [
              { shopify_created_at: { gte: new Date(from.getTime() - 30 * 86_400_000) } },
              { shopify_created_at: null, created_at: { gte: new Date(from.getTime() - 30 * 86_400_000) } },
            ],
          },
          select: {
            shopify_order_gid: true,
            order_name: true,
            shopify_store_id: true,
            total_price: true,
            total_outstanding: true,
            fulfillment_status: true,
            city: true,
            address1: true,
            address2: true,
          },
        });
        const gids = orders.map((o) => o.shopify_order_gid);
        const shipments = gids.length
          ? await this.prisma.shipment.findMany({
              where: { company_id: companyId, shopify_order_gid: { in: gids } },
              select: { id: true, shopify_order_gid: true, courier_type: true, courier_tracking_number: true, status: true },
            })
          : [];
        const plan = planExternalBookings(
          bookings,
          orders.map((o) => ({
            gid: o.shopify_order_gid,
            name: o.order_name,
            storeId: o.shopify_store_id,
            totalPrice: o.total_price != null ? Number(o.total_price) : null,
            outstanding: o.total_outstanding != null ? Number(o.total_outstanding) : null,
            fulfillmentStatus: o.fulfillment_status,
          })),
          shipments.map((s) => ({
            id: s.id,
            gid: s.shopify_order_gid,
            courierType: s.courier_type,
            trackingNumber: s.courier_tracking_number,
            status: s.status,
          })),
        );
        const byGid = new Map(orders.map((o) => [o.shopify_order_gid, o]));
        let created = 0;
        let filled = 0;
        for (const a of plan.actions) {
          const o = byGid.get(a.order.gid);
          const leg = {
            courier_type: ct,
            courier_tracking_number: a.booking.trackingNumber,
            courier_credential_id: row.id,
            booked_at: a.booking.bookedAt ?? new Date(),
            last_courier_status_raw: a.booking.rawStatus ?? null,
          };
          try {
            if (a.kind === 'create') {
              await this.prisma.shipment.create({
                data: {
                  company_id: companyId,
                  shopify_order_gid: a.order.gid,
                  shopify_order_name: a.order.name,
                  shopify_store_id: a.order.storeId,
                  destination_city: o?.city ?? null,
                  destination_address: [o?.address1, o?.address2].filter(Boolean).join(', ') || null,
                  status: 'booked',
                  ...leg,
                },
              });
              created++;
            } else {
              const r = await this.prisma.shipment.updateMany({
                where: { id: a.shipmentId, company_id: companyId, courier_tracking_number: null },
                data: leg,
              });
              filled += r.count;
            }
          } catch (e) {
            // P2002 = a booking created the row meanwhile — leave it.
            this.logger.warn(
              `${ct} external booking ${a.order.name} not linked (company ${companyId}): ${(e as Error)?.message?.slice(0, 160) ?? e}`,
            );
          }
        }
        await this.prisma.courierCredential.update({
          where: { id: row.id },
          data: { sync_cursor: { ...cursor, bookingsScannedAt: to.toISOString() } as object },
        });
        this.logger.log(
          `${ct} outside bookings (company ${companyId}): ${bookings.length} on account, ${plan.matched} matched, ${created} created, ${filled} filled, ${plan.alreadyLinked} already linked, ${plan.skipped} skipped.`,
        );
      } catch (err) {
        this.logger.warn(
          `${ct} outside-bookings import failed (company ${companyId}): ${(err as Error)?.message ?? err}`,
        );
      }
    }
  }

  async runSync(companyId: number): Promise<void> {
    // Phase -1 — CNs booked outside CodesApp (courier portal) → shipment rows,
    // so the status pull below tracks them too.
    await this.importExternalBookings(companyId);

    // Phase 0 — couriers with a "changes since" feed (RapidXpk): replay every
    // change through the webhook handler from the saved cursor. Their parcels
    // are then SKIPPED in the per-parcel poll below; if the feed fails, they
    // fall back to the per-parcel poll this run.
    const feedOk = await this.runChangeFeeds(companyId);

    const failedCutoff = new Date(Date.now() - FAILED_REPOLL_MAX_AGE_MS);
    const allShipments = await this.prisma.shipment.findMany({
      where: {
        company_id: companyId,
        OR: [
          { status: { in: NON_TERMINAL } },
          // Return-in-motion legs live under 'failed'; keep re-polling the
          // recent ones so they promote to 'returned' when they arrive. A
          // physically-RECEIVED parcel (received_at set) is settled — stop
          // re-polling it so a later courier status can't flip it off 'failed'.
          { status: 'failed', updated_at: { gte: failedCutoff }, received_at: null },
        ],
      },
      select: {
        id: true,
        shopify_order_gid: true,
        shopify_store_id: true,
        courier_type: true,
        courier_tracking_number: true,
        status: true,
        last_courier_status_raw: true,
        shopify_fulfillment_gid: true,
        attempted_at: true,
        shipper_advice_at: true,
        shipper_advice_required_at: true,
        received_at: true,
        booked_at: true,
        courier_settled_at: true,
      },
      // Newest bookings first so a tenant with a huge backlog still gets its
      // live parcels checked; the cap only drops the oldest stragglers.
      orderBy: { id: 'desc' },
      take: 8000,
    });
    const shipments = allShipments.filter((s) => !feedOk.has(s.courier_type));
    if (!shipments.length) {
      this.logger.log(`Status sync (company ${companyId}): nothing non-terminal.`);
      return;
    }

    // Preload decrypted creds for EVERY active courier whose adapter can pull
    // tracking (queryTracking implemented) — not a hardcoded list, so a courier
    // added in future is picked up automatically once its adapter supports it.
    const active = await this.registry.getActiveCouriers(companyId);
    const creds = new Map<CourierType, unknown>();
    for (const ct of active) {
      const adapter = this.registry.getAdapter(ct);
      // A courier can pull if it implements EITHER queryTracking or the richer
      // queryTrackingResult (Leopards uses the latter to pre-map its own pull
      // vocabulary). Skip webhook-only couriers.
      if (!adapter?.queryTracking && !adapter?.queryTrackingResult) continue;
      const c = await this.registry.getCredentials(companyId, ct).catch(() => null);
      if (c) creds.set(ct, c);
    }

    // Enrich tracking number + fulfillment GID + Shopify displayStatus for ALL
    // shipments (we need the fulfillment GID to push the corrected status back
    // to Shopify, and displayStatus as the fallback for pull-less couriers).
    let enrich = new Map<
      string,
      {
        company: string | null;
        number: string | null;
        displayStatus: string | null;
        fulfillmentGid: string | null;
      }
    >();
    enrich = await this.shopify
      .getFulfillmentTracking(
        companyId,
        shipments.map((s) => s.shopify_order_gid).filter((g) => !g.startsWith('woo://')),
      )
      .catch(() => enrich);

    let checked = 0;
    let enriched = 0;
    let updated = 0;
    let pushed = 0;
    let shipperAdviceFlagged = 0;
    const byStatus: Record<string, number> = {};

    // Phase 2 — pull + apply, in small concurrent batches (courier APIs).
    const CONCURRENCY = 4;
    for (let i = 0; i < shipments.length; i += CONCURRENCY) {
      const slice = shipments.slice(i, i + CONCURRENCY);
      await Promise.all(
        slice.map(async (s) => {
          checked++;
          const enr = enrich.get(s.shopify_order_gid);
          const tracking = s.courier_tracking_number || enr?.number || null;
          if (tracking && !s.courier_tracking_number) enriched++;

          let mapped: ShipmentStatus | null = null;
          let raw: string | null = null;
          let happenedAt: Date | undefined;
          let reason: string | undefined;

          const adapter = this.registry.getAdapter(s.courier_type);
          const cred = creds.get(s.courier_type);
          let deadRef = false;
          if (adapter.queryTrackingResult && cred && tracking) {
            // Richer probe (Rocket): distinguishes a dead/rerouted ref from
            // "no new status" so we can flag it instead of re-polling forever.
            const probe = await adapter
              .queryTrackingResult(cred, tracking)
              .catch(() => ({ kind: 'none' as const }));
            if (probe.kind === 'status') {
              raw = probe.rawStatus;
              happenedAt = probe.happenedAt;
              reason = probe.reason;
              // Prefer the adapter's own resolution when it provides one
              // (Leopards pull vocabulary); else the adapter's mapStatus, then
              // the generic heuristic.
              mapped = probe.mapped ?? this.resolvePulledStatus(adapter, probe.rawStatus);
            } else if (probe.kind === 'dead') {
              deadRef = true;
            }
          } else if (adapter.queryTracking && cred && tracking) {
            const r = await adapter.queryTracking(cred, tracking).catch(() => null);
            if (r) {
              raw = r.rawStatus;
              happenedAt = r.happenedAt;
              reason = r.reason;
              mapped = this.resolvePulledStatus(adapter, r.rawStatus);
            }
          }
          // Dead ref (e.g. a Rocket parcel that was rerouted and reassigned a
          // new tracking number): the stored ref will never resolve again and
          // Rocket exposes no order→new-ref lookup, so flag it ONCE as
          // needs-attention (surfaced via last_status_reason) rather than
          // silently re-polling a dead ref every sync. Non-terminal only.
          if (deadRef && !mapped) {
            const MARKER = 'rerouted-ref-stale';
            if (s.last_courier_status_raw !== MARKER) {
              await this.prisma.shipment
                .update({
                  where: { id: s.id },
                  data: {
                    last_courier_status_raw: MARKER,
                    last_status_reason:
                      'Courier reassigned this parcel a new tracking number (rerouted); the original ref no longer tracks. Verify in the Rocket portal.',
                  },
                })
                .catch(() => undefined);
              updated++;
              byStatus['rerouted_flagged'] = (byStatus['rerouted_flagged'] || 0) + 1;
            }
            return;
          }
          // Fallback: Shopify's own delivery status — ONLY for couriers we can't
          // pull ourselves. For a connected courier an empty pull (API hiccup)
          // must not let Shopify's status (often an echo of an old push) win.
          if (!mapped && !cred && enr?.displayStatus) {
            mapped = this.mapShopifyDisplay(enr.displayStatus);
            if (mapped) raw = enr.displayStatus;
          }

          if (!mapped || mapped === s.status) {
            // Still store an enriched tracking number and/or fulfillment GID
            // even if the status is unchanged. Persisting the GID here backfills
            // it for the webhook path (whose real-time push is dead without it —
            // see shipment-tracking.service). Only writes when there's something
            // new to store.
            const fgid = enr?.fulfillmentGid ?? null;
            const data: {
              courier_tracking_number?: string;
              shopify_fulfillment_gid?: string;
              attempted_at?: Date;
              shipper_advice_required_at?: Date | null;
              shipper_advice_required_raw?: string | null;
            } = {};
            if (tracking && !s.courier_tracking_number) data.courier_tracking_number = tracking;
            if (fgid && !s.shopify_fulfillment_gid) data.shopify_fulfillment_gid = fgid;
            // Re-evaluate shipper advice for a parcel sitting at 'attempted' even
            // when no NEW status was pulled — this is the cron path that catches
            // the aged-attempt fallback (>24h) AND a later explicit advice status
            // that maps to the same 'attempted'. effective status/raw fall back
            // to the stored ones when the pull returned nothing.
            const advice = this.adviceDelta(
              adapter,
              mapped ?? s.status,
              raw ?? s.last_courier_status_raw,
              reason,
              s,
            );
            Object.assign(data, advice);
            if (advice.shipper_advice_required_at) shipperAdviceFlagged++;
            if (Object.keys(data).length) {
              await this.prisma.shipment
                .update({ where: { id: s.id }, data })
                .catch(() => undefined);
            }
            return;
          }

          // IGNORE a pulled 'cancelled' status — do not stamp it. This mirrors the
          // inbound-webhook handler (shipment-tracking.service `handleWebhookItem`):
          // a courier emits 'cancelled' when a booking is cancelled courier-side,
          // but stamping the shipment terminal 'cancelled' re-locks the order (drops
          // it from every work lane AND blocks the Cancel-booking button's terminal
          // guard). The 4-hour reconcile re-polls every non-terminal shipment, so
          // without this it would re-lock any booking cancelled on the courier's own
          // portal — re-introducing, via the pull path, exactly what the webhook fix
          // prevents on the push path. Leave the shipment at its real non-terminal
          // status; freeing an order for re-booking stays a deliberate human action
          // (Cancel-booking button), never an automatic reaction to a courier status.
          if (mapped === 'cancelled') {
            // EXCEPTION — RapidXpk cancels pre-dispatch on its own side (it
            // confirms orders with the customer). Release to To-book, same as
            // the webhook path. Only reached when its change feed failed.
            if (s.courier_type === 'rapidxpk') {
              await this.tracking.releaseCourierCancelled(companyId, s.id, s.status);
            }
            return;
          }

          // Forward-only (status-rank.ts) — same rule as the webhook path.
          if (
            !canMoveStatus(s.status, mapped, {
              receivedAt: s.received_at,
              settledAt: s.courier_settled_at,
            })
          ) {
            await this.prisma.shipment
              .update({ where: { id: s.id }, data: { last_courier_status_raw: raw ?? undefined } })
              .catch(() => undefined);
            return;
          }

          const delivered = mapped === 'delivered';
          const attemptedOrFailed = mapped === 'attempted' || mapped === 'failed';
          // Detect/clear the shipper-advice-required flag on this transition
          // (stamps attempted_at on entry to 'attempted'; clears when it moves
          // off 'attempted'). Computed once, reused for the write + counter.
          const advice = this.adviceDelta(adapter, mapped, raw, reason, s);
          if (advice.shipper_advice_required_at) shipperAdviceFlagged++;
          // Precondition: the row still has the status we read and wasn't
          // received meanwhile (a webhook or a scan may have moved it).
          const wrote = await this.prisma.shipment
            .updateMany({
              where: { id: s.id, status: s.status, received_at: null },
              data: {
                status: mapped,
                courier_tracking_number: tracking ?? undefined,
                // Backfill the GID whenever Shopify hands us one and we lack it,
                // so the real-time webhook push (which needs it) starts working.
                shopify_fulfillment_gid:
                  enr?.fulfillmentGid && !s.shopify_fulfillment_gid
                    ? enr.fulfillmentGid
                    : undefined,
                last_courier_status_raw: raw ?? undefined,
                delivered_at: delivered ? happenedAt ?? new Date() : undefined,
                // Stamp the fail time on the transition into failed (bucketed by
                // orders-analytics), preferring the courier's reported event time.
                failed_at: mapped === 'failed' ? happenedAt ?? new Date() : undefined,
                // Keep a human reason for attempted/failed; clear when it moves on.
                last_status_reason: attemptedOrFailed ? reason ?? undefined : null,
                ...advice,
              },
            })
            .catch(() => null);
          // Lost the race (status moved under us) — leave the newer state alone.
          if (!wrote || wrote.count !== 1) return;
          // Keep the orders mirror consistent for delivered (feeds performance
          // + payments). Non-throwing, targeted.
          if (delivered) {
            await this.prisma.shopifyOrder
              .updateMany({
                where: { company_id: companyId, shopify_order_gid: s.shopify_order_gid },
                data: {
                  delivery_status: 'delivered',
                  delivered_at: happenedAt ?? new Date(),
                  ...(tracking ? { tracking_number: tracking } : {}),
                },
              })
              .catch(() => undefined);
          }
          // First FAILED delivery (pull path, e.g. Rocket) → early-warning
          // blacklist TAG only. The `mapped === s.status` guard above means we
          // only reach here on a real transition, so this fires once.
          if (mapped === 'failed') {
            void this.shipments.tagBlacklistOnFailed(companyId, s.id);
          }
          updated++;
          byStatus[mapped] = (byStatus[mapped] || 0) + 1;

          // Push the corrected status back to Shopify so it reflects reality
          // too — but SUPPRESS the customer notification first (a bulk backfill
          // must never WhatsApp weeks-old customers). Only when we have a
          // Shopify fulfillment GID and a mappable delivery-lifecycle event
          // (returned/cancelled have none — Shopify keeps its own order state).
          const shopifyEvent = SHIPMENT_STATUS_TO_SHOPIFY_EVENT[mapped];
          // WooCommerce: nothing to push, but the customer gets the same message a
          // courier webhook would trigger. Only for fresh news, never a catch-up.
          if (s.shopify_fulfillment_gid?.startsWith('woo-note:') && shopifyEvent) {
            const age = Date.now() - (happenedAt?.getTime() ?? s.booked_at?.getTime() ?? 0);
            if (age < (happenedAt ? 24 * 3600_000 : 30 * 24 * 3600_000)) {
              await this.shopifyFulfillment
                .createFulfillmentEvent(companyId, s.shopify_fulfillment_gid, shopifyEvent)
                .catch(() => undefined);
            }
          }
          if (enr?.fulfillmentGid && shopifyEvent) {
            const numId = s.shopify_order_gid.split('/').pop();
            if (numId) {
              // Shared (Redis) — the Shopify webhook that reads it runs in the WEB container.
              await this.sharedState.set(`shopify-sync-suppress:${companyId}:${numId}`, 1, 1800);
            }
            await this.shopifyFulfillment
              .createFulfillmentEvent(companyId, enr.fulfillmentGid, shopifyEvent, undefined, s.shopify_store_id)
              .then(() => {
                pushed++;
              })
              .catch(() => undefined);
          }
        }),
      );
    }

    this.logger.log(
      `Status sync (company ${companyId}): checked=${checked} enriched=${enriched} updated=${updated} pushed=${pushed} shipperAdviceFlagged=${shipperAdviceFlagged} ${JSON.stringify(byStatus)}`,
    );
  }

  /**
   * Tolerant map of a courier's PULLED status text → our ShipmentStatus. The
   * pull vocabulary is richer/messier than the webhook vocabulary the adapters'
   * strict mapStatus handles, so this uses substring heuristics. Returns null
   * to mean "no confident mapping / no change" (e.g. still just 'booked').
   */
  /**
   * Resolve a PULLED raw courier status. The courier adapter's `mapStatus` is
   * AUTHORITATIVE for its own vocabulary — e.g. PostEx "At {Merchant} Warehouse"
   * means the parcel is still at the merchant's origin warehouse awaiting pickup
   * (ready_for_pickup), NOT the generic "warehouse → in_transit" the heuristic
   * assumes. So try mapStatus first and fall back to the generic `normalize()`
   * ONLY for strings the adapter doesn't recognize. This makes the pull classify
   * identically to the webhook path (which already uses mapStatus) — the disagreement
   * was marking booked-but-unpicked PostEx parcels as in_transit.
   */
  private resolvePulledStatus(
    adapter: CourierAdapter,
    raw: string,
  ): ShipmentStatus | null {
    try {
      return adapter.mapStatus(raw);
    } catch (err) {
      if (err instanceof UnmappedCourierStatusError) return this.normalize(raw);
      throw err;
    }
  }

  /**
   * Compute the shipper-advice-required delta for a (possibly null) pulled
   * status. Returns ONLY the fields that changed (empty = nothing to write), so
   * the no-change branch doesn't churn a write every sync. Uses the SHARED
   * resolver so it stays in step with the webhook path. Handles the aged-attempt
   * fallback: an already-'attempted' parcel with no new pulled status still gets
   * re-evaluated (and its attempted_at backfilled from now if legacy/null).
   */
  private adviceDelta(
    adapter: CourierAdapter,
    mapped: ShipmentStatus,
    rawStatus: string | null,
    reason: string | undefined,
    s: {
      attempted_at: Date | null;
      shipper_advice_at: Date | null;
      shipper_advice_required_at: Date | null;
    },
  ): {
    attempted_at?: Date;
    shipper_advice_required_at?: Date | null;
    shipper_advice_required_raw?: string | null;
  } {
    const enteringAttempted = mapped === 'attempted';
    const attemptedAt = enteringAttempted ? s.attempted_at ?? new Date() : s.attempted_at;
    const explicit =
      enteringAttempted && rawStatus
        ? !!adapter.isAwaitingShipperAdvice?.(rawStatus, reason)
        : false;
    const res = resolveShipperAdviceRequired({
      status: mapped,
      rawStatus,
      attemptedAt: attemptedAt ?? null,
      adviceSentAt: s.shipper_advice_at,
      explicit,
    });
    const delta: {
      attempted_at?: Date;
      shipper_advice_required_at?: Date | null;
      shipper_advice_required_raw?: string | null;
    } = {};
    if (enteringAttempted && !s.attempted_at) delta.attempted_at = attemptedAt ?? new Date();
    const currentlyFlagged = !!s.shipper_advice_required_at;
    if (res.required && !currentlyFlagged) {
      delta.shipper_advice_required_at = new Date();
      delta.shipper_advice_required_raw = res.raw;
    } else if (!res.required && currentlyFlagged) {
      delta.shipper_advice_required_at = null;
      delta.shipper_advice_required_raw = null;
    }
    return delta;
  }

  private normalize(raw: string): ShipmentStatus | null {
    const s = (raw || '').toLowerCase();
    // Failure/return phrasings are checked BEFORE the positive /deliver/ match:
    // several couriers word a FAILED delivery with "deliver" in it — PostEx uses
    // "Un-Delivered", "Delivery Un-Successful", "Delivery Under Review" — which
    // otherwise trip the delivered branch below and get pushed to Shopify as
    // DELIVERED. Match them first so the word "deliver" inside them can't win.
    // Only a COMPLETED hand-back is a true return; any other return leg is the
    // parcel still moving back = a failed delivery in motion → 'attempted'
    // (non-terminal) so the pull keeps checking until it physically arrives and
    // promotes to 'returned'. (isReturnedToShipper takes the RAW text so its
    // word-boundary checks aren't disturbed by the lowercasing above.)
    if (isReturnedToShipper(raw)) return 'returned';
    // "Ready for Return" = the parcel is only QUEUED to be returned (still with
    // the courier, a decision can still flip it) → 'attempted'. Checked BEFORE
    // the generic return→failed rule below.
    if (/ready for return/.test(s)) return 'attempted';
    // Any other return leg — the parcel is ON ITS WAY BACK to the merchant after
    // a failed delivery (incl. "En Route to Merchant Warehouse", "Returning to
    // shipper") → 'failed' (the Failed tab). 'failed' is re-polled so it still
    // promotes to 'returned' when it physically arrives.
    if (/return|rto|reverse/.test(s)) return 'failed';
    if (
      /en[\s-]?route to\s+(the\s+)?(merchant|shipper|seller|consignor|origin)|(returning|back) to\s+(the\s+)?(merchant|shipper|seller|origin)/.test(
        s,
      )
    )
      return 'failed';
    // Failed-delivery reasons phrased without "attempt"/"deliver" — a delivery
    // was tried and failed, parcel still in play → 'attempted'.
    if (/customer not available|consignee not available|address closed|premises closed/.test(s))
      return 'attempted';
    if (/cancel/.test(s)) return 'cancelled';
    // A genuine re-attempt / re-delivery (parcel going out for another try) is
    // movement → in_transit, NOT a failed attempt. A mere re-attempt *request /
    // advice / call* isn't moving yet, so it falls through to the 'attempted'
    // match below (which still catches the bare word "attempt").
    if (/re-?attempt|re-?deliver/.test(s) && !/request|advis|call/.test(s))
      return 'in_transit';
    if (
      /un-?deliver|not delivered|non[-\s]?delivery|delivery (un-?success|unsuccess|failed|under review)|attempt|consignee|on hold|hcr|un-?success|unsuccess|not attempted|shipper advise/.test(
        s,
      )
    )
      return 'attempted';
    if (/\blost\b|damaged|case closed|expired/.test(s)) return 'failed';
    // Genuine delivery: contains "deliver" and none of the failure/out-for/
    // in-transit guards. NOTE `waiting` is guarded: PostEx's "Waiting for
    // Delivery" is an IN-TRANSIT hub status (parcel waiting to go out for
    // delivery), NOT a completed delivery — but it contains "Delivery", so
    // without this guard it tripped the delivered branch and got pushed to
    // Shopify as DELIVERED (427 PostEx parcels were wrongly marked delivered).
    // It now falls through to the `waiting for delivery` → in_transit branch.
    //
    // Only the COMPLETED word "delivered" counts — never any "deliver…" text.
    // "Scheduled for the next delivery cycle" (TCS SD, Nov-2026) and similar
    // ("Delivery Rescheduled", "Ready for Delivery") used to pass the old
    // /deliver/ test and were booked as DELIVERED (terminal: never re-checked).
    // Unknown wording now falls through to null = leave the parcel as it is.
    if (
      /\bdelivered\b/.test(s) &&
      !/out for|unable|un-?success|unsuccess|un-?deliver|attempt|enroute|not deliver|under review|failed|waiting/.test(
        s,
      )
    )
      return 'delivered';
    if (/out for delivery|enroute for delivery|en-route to|dispatched for delivery/.test(s))
      return 'out_for_delivery';
    // A picked parcel is treated as in-transit (picked_up is retired from the
    // tab/Shopify model — a pick is just the first in-transit hop).
    if (/rider picked|picked up|received from shipper|picked by/.test(s)) return 'in_transit';
    if (/warehouse|transit|arrived|departed|received at|misroute|hub|waiting for delivery/.test(s))
      return 'in_transit';
    return null; // "booked"/unknown → leave as-is
  }

  private mapShopifyDisplay(disp: string | null): ShipmentStatus | null {
    switch ((disp || '').toUpperCase()) {
      case 'DELIVERED':
        return 'delivered';
      // IN_TRANSIT is deliberately NOT trusted: Shopify sets a fulfillment's
      // displayStatus to IN_TRANSIT BY DEFAULT the moment it carries a tracking
      // number — before any real courier scan. Trusting it here promoted booked-
      // but-unpicked parcels to in_transit (and looped back as a pushed IN_TRANSIT
      // event). The courier's own pull/webhook is the authority for movement; a
      // real hub scan still arrives via mapStatus. So treat Shopify IN_TRANSIT as
      // "no info" and leave the parcel at its booked/ready_for_pickup state.
      case 'IN_TRANSIT':
        return null;
      case 'OUT_FOR_DELIVERY':
        return 'out_for_delivery';
      case 'ATTEMPTED_DELIVERY':
        return 'attempted';
      case 'NOT_DELIVERED':
      case 'FAILURE':
        return 'failed';
      case 'PICKED_UP':
        return 'picked_up';
      case 'READY_FOR_PICKUP':
        return 'ready_for_pickup';
      case 'CANCELED':
        return 'cancelled';
      default:
        return null; // FULFILLED / CONFIRMED / LABEL_* carry no delivery info
    }
  }
}
