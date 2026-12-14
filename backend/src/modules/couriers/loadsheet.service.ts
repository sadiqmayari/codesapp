import { OrderAttributionService } from '../../common/services/order-attribution.service';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { CourierType, ShipmentStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { runsBackground } from '../../common/utils/process-role';
import { JobQueueService } from '../../common/services/job-queue.service';
import { MediaService } from '../../common/services/media.service';
import { CourierRegistryService } from './courier-registry.service';
import { ShopifyFulfillmentClient } from './shopify-fulfillment-client.service';
import { COURIER_DISPLAY_NAME, COURIER_LOADSHEET_QUEUE } from './couriers.constants';
import {
  buildManifestPdf,
  buildPicklistPdf,
  buildDispatchListPdf,
  DispatchListRow,
  DispatchPayment,
  PicklistRow,
  mergePdfsAsIs,
  compose2Up,
} from './pdf.util';
import { httpFetch, isPdf } from './adapters/http.util';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { RapidxpkCredentials } from './adapters/rapidxpk.adapter';
import { loadRapidxpkParcels, ymdInTz } from './rapidxpk-docs';
import { buildRapidxpkLoadsheetPdf, toRapidxpkLoadsheets } from './rapidxpk-loadsheet.util';
import { TcsCredentials } from './adapters/tcs.adapter';
import { buildTcsLoadsheetPdf, tcsDestination } from './tcs-loadsheet.util';

type BatchWithShipments = {
  id: number;
  company_id: number;
  courier_type: CourierType;
  created_at: Date;
  shipments: Array<{
    shopify_order_gid: string;
    shopify_order_name: string | null;
    courier_tracking_number: string | null;
    destination_city: string | null;
    courier_city_code?: string | null;
  }>;
};

// Two-phase loadsheet timing (Leopards/Trax): the portal allots the number fast
// but needs minutes to render a LARGE PDF. So Phase A creates + waits, Phase B
// fetches the PDF after a delay and retries a couple of times.
const LOADSHEET_PDF_DELAY_MS = 5 * 60_000; // wait 5 min before the first PDF fetch
const LOADSHEET_PDF_RETRY_MS = 3 * 60_000; // gap between subsequent retries
// first + 4 retries (~5 + 3·4 = 17 min). A LARGE sheet (100+ parcels) renders
// slowly on the courier side and intermittently 502s, so the original 3-attempt
// (~11 min) window left big Leopards/Trax batches stranded in `awaiting_pdf`.
// Paired with COURIER_LOADSHEET_PDF_TIMEOUT_MS (90s) so each attempt waits long
// enough for the render instead of aborting at 30s.
const LOADSHEET_PDF_MAX_ATTEMPTS = 5;
// From this attempt on (or on a manual "Fetch PDF"), a courier that can draw the
// sheet from its own data (Leopards) does so when its PDF still won't come —
// Leopards 502s on big sheets every time (214 parcels, 2026-12-14), so waiting
// longer never helps.
const LOADSHEET_PDF_FALLBACK_FROM_ATTEMPT = 2;
// After a drawn Leopards sheet, its airway bills (one PDF link per parcel,
// ~1 s each at 10 parallel) are fetched in chunks — one job per chunk so each
// stays well inside the 300 s lease — then merged ahead of the summary, like
// Leopards' own loadsheet PDF.
const SLIP_CHUNK = 50;
const SLIP_PARALLEL = 10;
const SLIP_TIMEOUT_MS = 40_000;

interface LoadsheetJobPayload {
  batchId: number;
  // undefined = legacy one-shot (create + download in one; Rocket/PostEx).
  // 'download' = the delayed PDF-fetch phase for a two-phase courier.
  phase?: 'download' | 'slips';
  chunk?: number; // 'slips' phase: which chunk of airway bills to fetch (0-based)
  attempt?: number; // download retry counter (1-based)
  manual?: boolean; // "Fetch PDF" pressed — allow the drawn fallback at once
}

@Injectable()
export class LoadsheetService implements OnModuleInit {
  private readonly logger = new Logger(LoadsheetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobQueue: JobQueueService,
    private readonly registry: CourierRegistryService,
    private readonly media: MediaService,
    private readonly shopify: ShopifyFulfillmentClient,
    private readonly attribution: OrderAttributionService,
  ) {}

  onModuleInit(): void {
    this.jobQueue.registerWorker(
      COURIER_LOADSHEET_QUEUE,
      (p) => this.processLoadsheetJob(p as LoadsheetJobPayload),
      2,
      // 300s: a slow courier generate (PostEx up to 110s/chunk) + the
      // recovery check (15s wait + track lookups) must fit inside the lease.
      300,
    );
    this.logger.log('Registered courier-loadsheet worker (concurrency=2, lease=300s)');
    if (runsBackground()) {
      // A batch stuck in 'generating' (worker restarted mid-job, retries
      // exhausted without reaching the catch) would block every new loadsheet
      // for that courier. Fail it + release its parcels after 45 min.
      setInterval(() => void this.reapStuckGenerating(), 10 * 60 * 1000).unref?.();
    }
  }

  /** Per-batch create attempts seen by this worker (the create job retries). */
  private readonly createAttempts = new Map<number, number>();

  private async reapStuckGenerating(): Promise<void> {
    try {
      const cutoff = new Date(Date.now() - 45 * 60 * 1000);
      const stuck = await this.prisma.loadsheetBatch.findMany({
        where: { status: 'generating', created_at: { lt: cutoff } },
        select: { id: true },
        take: 100,
      });
      for (const b of stuck) {
        const r = await this.prisma.loadsheetBatch.updateMany({
          where: { id: b.id, status: 'generating' },
          data: { status: 'failed', error: 'Timed out while generating — try again.' },
        });
        if (r.count !== 1) continue;
        await this.prisma.shipment.updateMany({
          where: { loadsheet_batch_id: b.id },
          data: { loadsheet_batch_id: null },
        });
        this.logger.warn(`Loadsheet ${b.id} stuck in generating > 45m — failed + released.`);
      }
    } catch (err) {
      this.logger.warn(`reapStuckGenerating failed: ${err instanceof Error ? err.message : err}`);
    }
  }

  async listBatches(
    companyId: number,
    opts: { courier?: CourierType; from?: Date; to?: Date; limit?: number } = {},
  ) {
    const take = Math.min(Math.max(opts.limit ?? 200, 1), 500);
    return this.prisma.loadsheetBatch.findMany({
      where: {
        company_id: companyId,
        ...(opts.courier ? { courier_type: opts.courier } : {}),
        ...(opts.from || opts.to
          ? {
              created_at: {
                ...(opts.from ? { gte: opts.from } : {}),
                ...(opts.to ? { lte: opts.to } : {}),
              },
            }
          : {}),
      },
      orderBy: { created_at: 'desc' },
      take,
    });
  }

  // A parcel is loadsheet-eligible while it's still with us pre-dispatch: freshly
  // booked OR courier-confirmed ready_for_pickup (the status the sync assigns a
  // parcel sitting at the merchant's origin warehouse awaiting pickup). Both must
  // still be manifestable.
  private static readonly LOADSHEETABLE: ShipmentStatus[] = ['booked', 'ready_for_pickup'];

  /** Batches not-yet-loadsheeted, loadsheet-eligible shipments for one courier
   *  into a new manifest-generation run. `shipmentIds` restricts to a selection
   *  (used by the "generate for selected" flow); omitted = every eligible parcel
   *  of that courier. */
  async generateLoadsheet(
    companyId: number,
    courierType: CourierType,
    createdByUserId?: number,
    shipmentIds?: number[],
  ) {
    const ids = shipmentIds?.filter((n) => Number.isFinite(n));
    const shipments = await this.prisma.shipment.findMany({
      where: {
        company_id: companyId,
        courier_type: courierType,
        status: { in: LoadsheetService.LOADSHEETABLE },
        loadsheet_batch_id: null,
        courier_tracking_number: { not: null },
        // Courier-wide generation excludes replacements (they have their own
        // Dispatch board); an explicit id selection includes them.
        ...(ids?.length ? { id: { in: ids } } : { is_replacement: false }),
      },
    });
    if (!shipments.length) {
      throw new BadRequestException(
        `No loadsheet-eligible ${courierType} shipments to generate a loadsheet for.`,
      );
    }
    return this.createBatchFor(companyId, courierType, shipments.map((s) => s.id), createdByUserId);
  }

  /**
   * ONE action → a loadsheet per courier for the SELECTED parcels, generated in
   * parallel (each courier's batch is created + enqueued; the loadsheet worker,
   * concurrency 2, processes them concurrently). Groups the selection by courier
   * so a mixed-courier selection produces one manifest each. Returns the batches.
   */
  async generateLoadsheetsForSelection(
    companyId: number,
    shipmentIds: number[],
    createdByUserId?: number,
  ): Promise<{ batches: { id: number; courier: CourierType; count: number }[] }> {
    const ids = [...new Set((shipmentIds || []).filter((n) => Number.isFinite(n)))];
    if (!ids.length) throw new BadRequestException('No parcels selected.');
    const shipments = await this.prisma.shipment.findMany({
      where: {
        company_id: companyId,
        id: { in: ids },
        status: { in: LoadsheetService.LOADSHEETABLE },
        loadsheet_batch_id: null,
        courier_tracking_number: { not: null },
      },
      select: { id: true, courier_type: true },
    });
    if (!shipments.length) {
      throw new BadRequestException(
        'None of the selected parcels are loadsheet-eligible (booked/ready, un-manifested).',
      );
    }
    const byCourier = new Map<CourierType, number[]>();
    for (const s of shipments) {
      const arr = byCourier.get(s.courier_type) ?? [];
      arr.push(s.id);
      byCourier.set(s.courier_type, arr);
    }
    const batches = await Promise.all(
      [...byCourier.entries()].map(([courier, sids]) =>
        this.createBatchFor(companyId, courier, sids, createdByUserId).then((b) => ({
          id: b.id,
          courier,
          count: sids.length,
        })),
      ),
    );
    return { batches };
  }

  /**
   * Pre-generation readiness for a loadsheet scope. A parcel that's been booked
   * but whose courier API call hasn't returned a tracking number yet (status
   * 'booked'/'ready_for_pickup' + tracking NULL) is STILL BOOKING — the generate
   * query silently drops it (it filters `courier_tracking_number: not null`), so
   * warn the user before they manifest, or they leave parcels behind (exactly the
   * "20 missing from the loadsheet" case). `ready` = manifestable now; `pending`
   * = still booking. Same scope as the two generate paths (courier or selection).
   */
  async loadsheetReadiness(
    companyId: number,
    scope: { courierType?: CourierType; shipmentIds?: number[] },
  ): Promise<{ ready: number; pending: number; pendingNames: string[] }> {
    const ids = scope.shipmentIds?.filter((n) => Number.isFinite(n));
    const base = {
      company_id: companyId,
      status: { in: LoadsheetService.LOADSHEETABLE },
      loadsheet_batch_id: null,
      ...(scope.courierType ? { courier_type: scope.courierType } : {}),
      ...(ids?.length ? { id: { in: ids } } : { is_replacement: false }),
    };
    const [ready, pending, pendingSample] = await Promise.all([
      this.prisma.shipment.count({
        where: { ...base, courier_tracking_number: { not: null } },
      }),
      this.prisma.shipment.count({
        where: { ...base, courier_tracking_number: null },
      }),
      this.prisma.shipment.findMany({
        where: { ...base, courier_tracking_number: null },
        select: { shopify_order_name: true },
        orderBy: { id: 'asc' },
        take: 10,
      }),
    ]);
    return {
      ready,
      pending,
      pendingNames: pendingSample
        .map((s) => s.shopify_order_name ?? '')
        .filter(Boolean),
    };
  }

  /** Create a loadsheet batch for a specific set of shipment ids (already
   *  validated as one courier's eligible parcels) + enqueue its generation.
   *
   *  Guarded against duplicate/concurrent generation (the empty-CN corruption):
   *  - a transaction pins ONLY shipments still free (`loadsheet_batch_id IS NULL`)
   *    so a second generation can't steal a sibling batch's parcels;
   *  - if a `generating` batch already exists for this courier, refuse;
   *  - if nothing free got pinned, delete the phantom batch and refuse — never
   *    leave an empty batch that would send the courier a 0-CN request. */
  private async createBatchFor(
    companyId: number,
    courierType: CourierType,
    shipmentIds: number[],
    createdByUserId?: number,
  ) {
    const batch = await this.prisma.$transaction(async (tx) => {
      const inflight = await tx.loadsheetBatch.findFirst({
        where: { company_id: companyId, courier_type: courierType, status: 'generating' },
        select: { id: true },
      });
      if (inflight) {
        throw new BadRequestException(
          `A ${COURIER_DISPLAY_NAME[courierType]} loadsheet is already generating — wait for it to finish before starting another.`,
        );
      }
      const created = await tx.loadsheetBatch.create({
        data: {
          company_id: companyId,
          courier_type: courierType,
          status: 'generating',
          shipment_count: 0,
          created_by_user_id: createdByUserId,
        },
      });
      const pinned = await tx.shipment.updateMany({
        // Only claim parcels that are STILL free — never steal from a sibling batch.
        where: { id: { in: shipmentIds }, loadsheet_batch_id: null },
        data: { loadsheet_batch_id: created.id },
      });
      if (pinned.count === 0) {
        await tx.loadsheetBatch.delete({ where: { id: created.id } });
        throw new BadRequestException(
          'Those parcels are already on a loadsheet (or being manifested) — refresh to see it.',
        );
      }
      await tx.loadsheetBatch.update({
        where: { id: created.id },
        data: { shipment_count: pinned.count },
      });
      return created;
    });
    // Freeze each parcel's payment classification at dispatch so the dispatch
    // list is an immutable record (settlement later marks COD paid, which would
    // otherwise flip "Pending" -> "Online" on a reprint). Best-effort.
    await this.stampDispatchPayments(companyId, batch.id);
    await this.recordDispatch(companyId, batch.id, createdByUserId);
    // Enqueue AFTER commit so the worker sees the pinned rows.
    await this.jobQueue.enqueue(
      COURIER_LOADSHEET_QUEUE,
      { batchId: batch.id } satisfies LoadsheetJobPayload,
      { maxAttempts: 3 },
    );
    return batch;
  }

  /**
   * Snapshot the payment classification of every parcel just pinned to a batch
   * onto `shipments.payment_at_dispatch`, so the dispatch list reflects the
   * payment state AT DISPATCH and never changes on a reprint. Only stamps rows
   * still NULL (write-once per dispatch). Never throws — a failure here must not
   * block loadsheet generation; those rows simply fall back to the live
   * classifier in buildDispatchList.
   */
  /** Commission ledger: credit the dispatcher for every parcel on the batch. Best-effort. */
  private async recordDispatch(companyId: number, batchId: number, userId?: number | null): Promise<void> {
    if (!userId) return;
    try {
      const rows = await this.prisma.shipment.findMany({
        where: { company_id: companyId, loadsheet_batch_id: batchId },
        select: { shopify_order_gid: true, shopify_order_name: true },
      });
      for (const r of rows) {
        await this.attribution.record(companyId, userId, 'dispatched', { gid: r.shopify_order_gid, name: r.shopify_order_name });
      }
    } catch {
      /* never block a loadsheet */
    }
  }

  private async stampDispatchPayments(
    companyId: number,
    batchId: number,
  ): Promise<void> {
    try {
      const pinned = await this.prisma.shipment.findMany({
        where: {
          company_id: companyId,
          loadsheet_batch_id: batchId,
          payment_at_dispatch: null,
        },
        select: { id: true, shopify_order_gid: true },
      });
      if (!pinned.length) return;
      const orders = await this.prisma.shopifyOrder.findMany({
        where: {
          company_id: companyId,
          shopify_order_gid: { in: pinned.map((s) => s.shopify_order_gid) },
        },
        select: {
          shopify_order_gid: true,
          total_outstanding: true,
          financial_status: true,
          payment_gateway: true,
          advance_amount: true,
        },
      });
      const orderByGid = new Map(orders.map((o) => [o.shopify_order_gid, o]));
      // Group by label so we issue one updateMany per distinct value.
      const idsByLabel = new Map<DispatchPayment, number[]>();
      for (const s of pinned) {
        const o = orderByGid.get(s.shopify_order_gid);
        const label = this.classifyPayment(
          o?.total_outstanding != null ? Number(o.total_outstanding) : null,
          o?.financial_status ?? null,
          o?.payment_gateway ?? null,
          o?.advance_amount != null ? Number(o.advance_amount) : null,
        );
        const arr = idsByLabel.get(label) ?? [];
        arr.push(s.id);
        idsByLabel.set(label, arr);
      }
      for (const [label, ids] of idsByLabel) {
        await this.prisma.shipment.updateMany({
          where: { id: { in: ids } },
          data: { payment_at_dispatch: label },
        });
      }
    } catch (err) {
      this.logger.warn(
        `stampDispatchPayments failed for batch ${batchId} (company ${companyId}): ${
          err instanceof Error ? err.message : err
        }`,
      );
    }
  }

  /** Persist a PDF buffer to media and return its served web path (or undefined). */
  private savePdf(buffer: Buffer, companyId: number): string | undefined {
    const saved = this.media.saveBuffer(buffer, 'application/pdf', companyId);
    const relative = saved.path.split(/storage[\\/]media[\\/]/)[1];
    return relative ? `/storage/media/${relative.replace(/\\/g, '/')}` : undefined;
  }

  /**
   * Import an ALREADY-GENERATED courier loadsheet by its id — recovery for when
   * the courier created a loadsheet but our side never captured it (a mid-way
   * failure, or one made on the courier portal). Pulls the PDF + the tracking
   * numbers on it, attaches the matching shipments, and files it as a ready
   * batch so it shows in Manifests with a downloadable PDF. Tenant-scoped.
   */
  async importLoadsheet(
    companyId: number,
    courierType: CourierType,
    loadsheetId: string,
    createdByUserId?: number,
  ) {
    const adapter = this.registry.getAdapter(courierType);
    if (!adapter.fetchLoadsheetById) {
      throw new BadRequestException(
        `Importing a loadsheet by id isn't supported for ${COURIER_DISPLAY_NAME[courierType]}.`,
      );
    }
    // One import per courier loadsheet — a second import would create a twin
    // batch and double the day's dispatch count.
    const dup = await this.prisma.loadsheetBatch.findFirst({
      where: {
        company_id: companyId,
        courier_type: courierType,
        courier_loadsheet_id: String(loadsheetId),
        status: { not: 'failed' },
      },
      select: { id: true },
    });
    if (dup) {
      throw new BadRequestException(
        `${COURIER_DISPLAY_NAME[courierType]} loadsheet ${loadsheetId} is already in CodesApp (batch ${dup.id}).`,
      );
    }
    const { creds } = await this.registry.requireCredentials(companyId, courierType);
    const { pdfBuffer, trackingNumbers } = await adapter.fetchLoadsheetById(
      creds,
      loadsheetId,
    );
    if (!trackingNumbers.length) {
      throw new BadRequestException(
        `${COURIER_DISPLAY_NAME[courierType]} loadsheet ${loadsheetId} has no parcels.`,
      );
    }
    // Match our shipments by CN (last-6 fallback covered by exact match first).
    const matchedAll = await this.prisma.shipment.findMany({
      where: {
        company_id: companyId,
        courier_type: courierType,
        courier_tracking_number: { in: trackingNumbers },
      },
      select: { id: true, loadsheet_batch_id: true, status: true, received_at: true },
    });
    // Never steal a parcel already pinned to another sheet, and never re-dispatch
    // one that was cancelled or came back.
    const pinnedElsewhere = matchedAll.filter((s) => s.loadsheet_batch_id != null).length;
    const shipments = matchedAll.filter(
      (s) =>
        s.loadsheet_batch_id == null &&
        !s.received_at &&
        !['cancelled', 'returned', 'address_issue'].includes(s.status),
    );
    const pdfMediaUrl = pdfBuffer ? this.savePdf(pdfBuffer, companyId) : undefined;

    const batch = await this.prisma.loadsheetBatch.create({
      data: {
        company_id: companyId,
        courier_type: courierType,
        status: 'ready',
        courier_loadsheet_id: String(loadsheetId),
        pdf_media_url: pdfMediaUrl,
        shipment_count: shipments.length,
        created_by_user_id: createdByUserId,
        completed_at: new Date(),
      },
    });
    if (shipments.length) {
      await this.prisma.shipment.updateMany({
        where: { id: { in: shipments.map((s) => s.id) }, loadsheet_batch_id: null },
        data: { loadsheet_batch_id: batch.id },
      });
      // Freeze the payment classification at (re)dispatch, same as a fresh batch.
      await this.stampDispatchPayments(companyId, batch.id);
    await this.recordDispatch(companyId, batch.id, createdByUserId);
    }
    return {
      batchId: batch.id,
      loadsheetId: String(loadsheetId),
      onLoadsheet: trackingNumbers.length,
      matched: shipments.length,
      unmatched: trackingNumbers.length - matchedAll.length,
      skipped: matchedAll.length - shipments.length,
      pinnedElsewhere,
      pdf: !!pdfMediaUrl,
    };
  }

  /**
   * Warehouse PICK SHEET for one loadsheet: every product/variant across all the
   * batch's parcels with the TOTAL quantity to pull, as a downloadable PDF.
   * Aggregated from the orders mirror's `line_items` (tolerant of both the
   * webhook `variant_title` and the sync `variantTitle` shapes). Tenant-scoped.
   */
  async buildPicklist(
    companyId: number,
    batchId: number,
  ): Promise<{ url: string; skus: number; totalUnits: number; parcels: number }> {
    const batch = await this.prisma.loadsheetBatch.findFirst({
      where: { id: batchId, company_id: companyId },
      include: { shipments: true },
    });
    if (!batch) throw new NotFoundException('Loadsheet not found.');

    const dateLabel = batch.created_at.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    return this.buildPicklistFromGids(
      companyId,
      batch.shipments.map((s) => s.shopify_order_gid),
      batch.shipments.length,
      { courierName: COURIER_DISPLAY_NAME[batch.courier_type], dateLabel },
    );
  }

  /**
   * ONE combined pick sheet for every loadsheet batch created on a given day —
   * every product/variant across ALL that day's parcels (all couriers) with the
   * summed quantity to pull. Reuses the same aggregation + PDF as a single
   * batch's picklist. Tenant-scoped.
   */
  async buildCombinedPicklist(
    companyId: number,
    range: { from: Date; to: Date },
  ): Promise<{ url: string; skus: number; totalUnits: number; parcels: number }> {
    const batches = await this.listBatches(companyId, {
      from: range.from,
      to: range.to,
      limit: 500,
    });
    if (!batches.length) {
      throw new BadRequestException('No loadsheets were generated on that day.');
    }
    // A shipment belongs to exactly one batch, so the union has no duplicates.
    const shipments = await this.prisma.shipment.findMany({
      where: {
        company_id: companyId,
        loadsheet_batch_id: { in: batches.map((b) => b.id) },
      },
      select: { shopify_order_gid: true },
    });
    const dateLabel = range.from.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    return this.buildPicklistFromGids(
      companyId,
      shipments.map((s) => s.shopify_order_gid),
      shipments.length,
      { courierName: 'All couriers', dateLabel },
    );
  }

  /** Shared pick-sheet builder: aggregate line items across a set of order GIDs
   *  into a totalled, image-annotated PDF. Used by both the per-batch and the
   *  combined-day picklists. */
  private async buildPicklistFromGids(
    companyId: number,
    gids: string[],
    parcelCount: number,
    header: { courierName: string; dateLabel: string },
  ): Promise<{ url: string; skus: number; totalUnits: number; parcels: number }> {
    const [company, orders] = await Promise.all([
      this.prisma.company.findUnique({
        where: { id: companyId },
        select: { company_name: true },
      }),
      gids.length
        ? this.prisma.shopifyOrder.findMany({
            where: { company_id: companyId, shopify_order_gid: { in: gids } },
            select: { order_name: true, line_items: true },
          })
        : Promise.resolve([]),
    ]);

    // Aggregate per product/variant: sum qty, collect order names, keep a
    // variant GID for the image lookup.
    type Agg = {
      product: string;
      variant: string | null;
      qty: number;
      orders: Set<string>;
      variantId: string | null;
    };
    const agg = new Map<string, Agg>();
    for (const o of orders) {
      const items = Array.isArray(o.line_items) ? o.line_items : [];
      const orderName = o.order_name ?? '';
      for (const raw of items) {
        const it = raw as Record<string, unknown>;
        const product = String(it?.title ?? it?.name ?? 'Item').trim() || 'Item';
        const vRaw = (it?.variantTitle ?? it?.variant_title ?? null) as string | null;
        const variant =
          vRaw && String(vRaw).trim() && !/default title/i.test(String(vRaw))
            ? String(vRaw).trim()
            : null;
        const qty = Number(it?.quantity ?? it?.qty ?? 1) || 1;
        const variantId = (it?.variantId ??
          (it?.variant_id != null
            ? `gid://shopify/ProductVariant/${it.variant_id}`
            : null)) as string | null;
        const key = `${product.toLowerCase()}|||${(variant ?? '').toLowerCase()}`;
        const cur = agg.get(key);
        if (cur) {
          cur.qty += qty;
          if (orderName) cur.orders.add(orderName);
          if (!cur.variantId && variantId) cur.variantId = variantId;
        } else {
          agg.set(key, {
            product,
            variant,
            qty,
            orders: new Set(orderName ? [orderName] : []),
            variantId,
          });
        }
      }
    }

    // Fetch product/variant images (best-effort), then download the bytes.
    const variantIds = [...agg.values()].map((a) => a.variantId).filter((v): v is string => !!v);
    const imgUrlByVariant = await this.shopify
      .getVariantImages(companyId, variantIds)
      .catch(() => new Map<string, string>());
    const imgBytesByUrl = new Map<string, { bytes: Buffer; mime: string }>();
    await Promise.all(
      [...new Set([...imgUrlByVariant.values()])].map(async (u) => {
        try {
          const sep = u.includes('?') ? '&' : '?';
          const res = await httpFetch(`${u}${sep}width=120`, {}, 8000);
          if (!res.ok) return;
          const mime = res.headers.get('content-type') || '';
          // pdf-lib embeds JPG/PNG only — skip anything else (e.g. webp).
          if (!/jpe?g|png/i.test(mime)) return;
          imgBytesByUrl.set(u, { bytes: Buffer.from(await res.arrayBuffer()), mime });
        } catch {
          /* ignore a broken image */
        }
      }),
    );

    // Inventory: shelf per variant → the list walks the warehouse in shelf order.
    const shelfBy = new Map<string, string>();
    if (variantIds.length) {
      const inv = await this.prisma.inventoryVariant
        .findMany({
          where: { company_id: companyId, shopify_variant_gid: { in: variantIds }, item: { shelf_location: { not: null } } },
          select: { shopify_variant_gid: true, item: { select: { shelf_location: true } } },
        })
        .catch(() => []);
      for (const r of inv) if (r.item?.shelf_location) shelfBy.set(r.shopify_variant_gid, r.item.shelf_location);
    }
    const shelfOf = (a: { variantId: string | null }) => (a.variantId ? shelfBy.get(a.variantId) ?? null : null);

    // Order names sort naturally by their numeric part (#34659 < #34660).
    const orderNum = (n: string) => Number(n.replace(/[^0-9]/g, '')) || 0;
    const rows: PicklistRow[] = [...agg.values()]
      .sort(
        (a, b) =>
          (shelfOf(a) ?? '\uffff').localeCompare(shelfOf(b) ?? '\uffff', undefined, { numeric: true }) ||
          a.product.localeCompare(b.product) ||
          (a.variant ?? '').localeCompare(b.variant ?? ''),
      )
      .map((a) => {
        const url = a.variantId ? imgUrlByVariant.get(a.variantId) : undefined;
        const shelf = shelfOf(a);
        return {
          product: shelf ? `[${shelf}] ${a.product}` : a.product,
          variant: a.variant,
          qty: a.qty,
          orders: [...a.orders].sort((x, y) => orderNum(x) - orderNum(y)),
          image: url ? imgBytesByUrl.get(url) ?? null : null,
        };
      });
    if (!rows.length) {
      throw new BadRequestException(
        'This loadsheet has no parcels with products to pick.',
      );
    }
    const totalUnits = rows.reduce((s, r) => s + r.qty, 0);

    const pdf = await buildPicklistPdf({
      companyName: company?.company_name || 'Pick list',
      courierName: header.courierName,
      dateLabel: header.dateLabel,
      rows,
      totalUnits,
    });

    const saved = this.media.saveBuffer(pdf, 'application/pdf', companyId);
    const rel = saved.path.split(/storage[\\/]media[\\/]/)[1];
    const url = rel ? `/storage/media/${rel.replace(/\\/g, '/')}` : '';
    if (!url) throw new BadRequestException('Failed to build the picklist.');
    return { url, skus: rows.length, totalUnits, parcels: parcelCount };
  }

  /**
   * A dispatch / invoicing list PDF for a loadsheet batch — one row per order:
   * Date · Order No. · Invoice (blank) · Item(s) · Total value · Payment. The
   * Payment column classifies each order: outstanding > 0 → "Pending"; prepaid
   * via a real online gateway → "Gateway"; prepaid via an offline/manual method
   * (bank deposit, transfer, cash, manual) → "Online".
   */
  async buildDispatchList(
    companyId: number,
    batchId: number,
  ): Promise<{ url: string; orders: number }> {
    const batch = await this.prisma.loadsheetBatch.findFirst({
      where: { id: batchId, company_id: companyId },
      include: { shipments: true },
    });
    if (!batch) throw new NotFoundException('Loadsheet not found.');
    if (!batch.shipments.length) {
      throw new BadRequestException('This loadsheet has no parcels.');
    }

    const gids = batch.shipments.map((s) => s.shopify_order_gid);
    const [company, orders] = await Promise.all([
      this.prisma.company.findUnique({
        where: { id: companyId },
        select: { company_name: true, timezone: true },
      }),
      this.prisma.shopifyOrder.findMany({
        where: { company_id: companyId, shopify_order_gid: { in: gids } },
        select: {
          shopify_order_gid: true,
          order_name: true,
          line_items: true,
          total_price: true,
          total_outstanding: true,
          currency: true,
          financial_status: true,
          payment_gateway: true,
          advance_amount: true,
        },
      }),
    ]);
    const orderByGid = new Map(orders.map((o) => [o.shopify_order_gid, o]));

    // Tenant-timezone date formatter → "15-Aug-2026" (matches the app-wide format).
    const tz = company?.timezone ?? undefined;
    const fmtDMY = (d: Date): string => {
      const parts = new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: tz,
      }).formatToParts(d);
      const day = parts.find((p) => p.type === 'day')?.value ?? '';
      const mon = parts.find((p) => p.type === 'month')?.value ?? '';
      const yr = parts.find((p) => p.type === 'year')?.value ?? '';
      return `${day}-${mon}-${yr}`;
    };

    const currency = orders.find((o) => o.currency)?.currency || 'PKR';
    const orderNum = (n: string) => Number((n || '').replace(/[^0-9]/g, '')) || 0;

    const rows: DispatchListRow[] = batch.shipments
      .slice()
      .sort(
        (a, b) => orderNum(a.shopify_order_name ?? '') - orderNum(b.shopify_order_name ?? ''),
      )
      .map((s) => {
        const o = orderByGid.get(s.shopify_order_gid);
        const rawItems = Array.isArray(o?.line_items) ? (o!.line_items as unknown[]) : [];
        const items = rawItems.map((raw) => {
          const it = raw as Record<string, unknown>;
          const title = String(it?.title ?? it?.name ?? 'Item').trim() || 'Item';
          const vRaw = (it?.variantTitle ?? it?.variant_title ?? null) as string | null;
          const variant =
            vRaw && String(vRaw).trim() && !/default title/i.test(String(vRaw))
              ? String(vRaw).trim()
              : null;
          const qty = Number(it?.quantity ?? it?.qty ?? 1) || 1;
          return { qty, title, variant };
        });
        // Prefer the dispatch-time snapshot so a reprint matches the original
        // dispatch; fall back to the live classifier for legacy/un-stamped rows.
        const snap = s.payment_at_dispatch;
        const payment: DispatchPayment =
          snap === 'Pending' || snap === 'Partial' || snap === 'Online' || snap === 'Gateway'
            ? snap
            : this.classifyPayment(
                o?.total_outstanding != null ? Number(o.total_outstanding) : null,
                o?.financial_status ?? null,
                o?.payment_gateway ?? null,
                o?.advance_amount != null ? Number(o.advance_amount) : null,
              );
        return {
          date: fmtDMY(s.booked_at ?? s.created_at),
          orderName: o?.order_name ?? s.shopify_order_name ?? '—',
          items,
          totalValue: o?.total_price != null ? Number(o.total_price) : null,
          payment,
        };
      });

    const dateLabel = fmtDMY(batch.created_at);
    const pdf = await buildDispatchListPdf({
      companyName: company?.company_name || 'Dispatch List',
      courierName: COURIER_DISPLAY_NAME[batch.courier_type],
      dateLabel,
      currency,
      rows,
    });

    const saved = this.media.saveBuffer(pdf, 'application/pdf', companyId);
    const rel = saved.path.split(/storage[\\/]media[\\/]/)[1];
    const url = rel ? `/storage/media/${rel.replace(/\\/g, '/')}` : '';
    if (!url) throw new BadRequestException('Failed to build the dispatch list.');
    return { url, orders: rows.length };
  }

  /**
   * Rebuild a batch's manifest PDF from OUR OWN data (every parcel pinned to the
   * batch), bypassing the courier. Recovery for a one-shot courier whose returned
   * PDF was incomplete — e.g. PostEx split a >259-parcel request into multiple
   * load sheets and handed back only one sheet's PDF, so the saved manifest was
   * missing most parcels even though all of them are pinned (and dispatched on the
   * courier portal). This produces a complete CodesApp manifest listing all
   * parcels. Tenant-scoped.
   */
  async rebuildManifest(
    companyId: number,
    batchId: number,
  ): Promise<{ url: string; parcels: number }> {
    const batch = await this.prisma.loadsheetBatch.findFirst({
      where: { id: batchId, company_id: companyId },
      include: { shipments: true },
    });
    if (!batch) throw new NotFoundException('Loadsheet not found.');
    const withTn = batch.shipments.filter((s) => s.courier_tracking_number);
    if (!withTn.length) {
      throw new BadRequestException('This loadsheet has no parcels with a tracking number.');
    }
    const pdf = await this.buildManifestPdfFor(batch);
    const url = pdf ? this.savePdf(pdf, companyId) : undefined;
    if (!url) throw new BadRequestException('Failed to build the manifest.');
    await this.prisma.loadsheetBatch.update({
      where: { id: batch.id },
      data: { pdf_media_url: url },
    });
    return { url, parcels: withTn.length };
  }

  /** Payment classification for the dispatch list. Mirrors the app's prepaid
   *  offline-vs-online split (OFFLINE_GATEWAY_REGEXP). */
  private classifyPayment(
    outstanding: number | null,
    financialStatus: string | null,
    gateway: string | null,
    advance: number | null = null,
  ): DispatchPayment {
    // COD / unpaid: an outstanding balance (or, when unknown, a not-paid status).
    const isPending =
      outstanding != null
        ? outstanding > 0
        : (financialStatus ?? '').toLowerCase() !== 'paid';
    // Advance order: part paid up front, the courier collects the balance.
    if (isPending && ((advance ?? 0) > 0 || (financialStatus ?? '').toLowerCase() === 'partially_paid'))
      return 'Partial';
    if (isPending) return 'Pending';
    // Prepaid: a REAL online gateway → "Gateway"; an offline/manual method
    // (bank deposit/transfer/cash/manual/COD-marked-paid) or unknown → "Online".
    const OFFLINE =
      /cod|cash on delivery|manual|bank deposit|bank transfer|deposit|money order|offline|transfer|cheque/;
    const gw = (gateway ?? '').toLowerCase();
    if (!gw || OFFLINE.test(gw)) return 'Online';
    return 'Gateway';
  }

  /** Our own dispatch manifest PDF for a batch (used when the courier returns no
   *  loadsheet PDF). Joins the order mirror for COD + a company-name header. */
  private async buildManifestPdfFor(
    batch: BatchWithShipments,
  ): Promise<Buffer | undefined> {
    const ships = batch.shipments.filter((s) => s.courier_tracking_number);
    if (!ships.length) return undefined;
    // RapidXpk has no loadsheet API but a fixed loadsheet FORMAT (one sheet per
    // brand: date, brand, total parcels, total COD + per-order rows).
    if (batch.courier_type === 'rapidxpk') {
      return this.buildRapidxpkLoadsheetFor(batch, ships.map((s) => s.courier_tracking_number as string));
    }
    // TCS has no loadsheet API → draw TCS's own "GOODS LOAD SHEET" format.
    if (batch.courier_type === 'tcs') return this.buildTcsLoadsheetFor(batch, ships);
    const [company, orders] = await Promise.all([
      this.prisma.company.findUnique({
        where: { id: batch.company_id },
        select: { company_name: true },
      }),
      this.prisma.shopifyOrder.findMany({
        where: {
          company_id: batch.company_id,
          shopify_order_gid: { in: ships.map((s) => s.shopify_order_gid) },
        },
        select: {
          shopify_order_gid: true,
          city: true,
          total_outstanding: true,
          currency: true,
        },
      }),
    ]);
    const byGid = new Map(orders.map((o) => [o.shopify_order_gid, o]));
    const currency =
      orders.find((o) => o.currency)?.currency || 'Rs';
    const rows = ships.map((s) => {
      const o = byGid.get(s.shopify_order_gid);
      return {
        tracking: s.courier_tracking_number as string,
        order: s.shopify_order_name,
        city: s.destination_city || o?.city || null,
        cod: o?.total_outstanding == null ? null : Number(o.total_outstanding),
      };
    });
    return buildManifestPdf({
      companyName: company?.company_name || 'Load Sheet',
      courierName: COURIER_DISPLAY_NAME[batch.courier_type],
      dateLabel: batch.created_at.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      rows,
      currency,
    });
  }

  private async buildTcsLoadsheetFor(
    batch: BatchWithShipments,
    ships: BatchWithShipments['shipments'],
  ): Promise<Buffer | undefined> {
    const [creds, company, orders] = await Promise.all([
      this.registry.getCredentials(batch.company_id, 'tcs').catch(() => null) as Promise<TcsCredentials | null>,
      this.prisma.company.findUnique({
        where: { id: batch.company_id },
        select: { company_name: true, timezone: true },
      }),
      this.prisma.shopifyOrder.findMany({
        where: {
          company_id: batch.company_id,
          shopify_order_gid: { in: ships.map((s) => s.shopify_order_gid) },
        },
        select: { shopify_order_gid: true, city: true, total_outstanding: true },
      }),
    ]);
    const tz = company?.timezone || 'Asia/Karachi';
    const byGid = new Map(orders.map((o) => [o.shopify_order_gid, o]));
    const weight = Math.max(0.5, Number(creds?.defaultWeightKg) || 0.5);
    const origin = String(creds?.pickupCityCode || '').trim().toUpperCase();
    const fmt = (d: Date, withTime: boolean) =>
      new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: true } : {}),
      })
        .format(d)
        .replace(/, (\d{1,2}:\d{2})/, ' $1');
    return buildTcsLoadsheetPdf({
      sheetNo: `${origin ? `${origin}/` : ''}LDS/${batch.id}`,
      customerName: (creds?.shipperName || company?.company_name || '').toUpperCase(),
      accountNo: creds?.accountNo || '',
      bookingDate: fmt(batch.created_at, false),
      runTime: fmt(new Date(), true),
      rows: ships.map((s) => {
        const o = byGid.get(s.shopify_order_gid);
        return {
          consignment: s.courier_tracking_number as string,
          ref: String(s.shopify_order_name || ''),
          destination: tcsDestination(s.courier_city_code, s.destination_city || o?.city),
          weight,
          pieces: 1,
          cod: o?.total_outstanding == null ? 0 : Number(o.total_outstanding),
        };
      }),
    });
  }

  private async buildRapidxpkLoadsheetFor(
    batch: BatchWithShipments,
    trackingNumbers: string[],
  ): Promise<Buffer | undefined> {
    const creds = (await this.registry
      .getCredentials(batch.company_id, 'rapidxpk')
      .catch(() => null)) as RapidxpkCredentials | null;
    const parcels = await loadRapidxpkParcels(
      this.prisma,
      batch.company_id,
      trackingNumbers,
      creds?.service,
    );
    if (!parcels.length) return undefined;
    const company = await this.prisma.company.findUnique({
      where: { id: batch.company_id },
      select: { timezone: true },
    });
    const date = ymdInTz(batch.created_at, company?.timezone || 'Asia/Karachi');
    return buildRapidxpkLoadsheetPdf(toRapidxpkLoadsheets(parcels, date));
  }

  private async processLoadsheetJob(payload: LoadsheetJobPayload): Promise<void> {
    const batch = await this.prisma.loadsheetBatch.findUnique({
      where: { id: payload.batchId },
      include: { shipments: true },
    });
    if (!batch) return;

    // Phase B — the delayed PDF fetch for a two-phase courier (Leopards/Trax).
    if (payload.phase === 'download') {
      await this.runDownloadPhase(batch, payload.attempt ?? 1, !!payload.manual);
      return;
    }
    if (payload.phase === 'slips') {
      await this.runSlipsPhase(batch, payload.chunk ?? 0);
      return;
    }

    // Phase A — create. For couriers whose PDF isn't ready immediately on a big
    // batch (they implement createLoadsheet + downloadLoadsheet) we do ONLY the
    // create here (allot the number, tag Dispatched), then schedule the PDF
    // fetch after a delay. Others keep the one-shot create+download.
    try {
      const { creds } = await this.registry.requireCredentials(
        batch.company_id,
        batch.courier_type,
      );
      const adapter = this.registry.getAdapter(batch.courier_type);
      const trackingNumbers = batch.shipments
        .map((s) => s.courier_tracking_number)
        .filter((t): t is string => !!t);

      // Never send the courier a 0-CN request (it errors "CN required" and leaves
      // a confusing failed row). An empty batch here means its parcels were moved
      // to another batch (a duplicate/concurrent generation) — mark it superseded
      // and stop; the real batch owns them now.
      if (trackingNumbers.length === 0) {
        await this.prisma.loadsheetBatch.update({
          where: { id: batch.id },
          data: {
            status: 'failed',
            error: 'No parcels with a tracking number — superseded by another loadsheet.',
            completed_at: new Date(),
          },
        });
        return;
      }

      const twoPhase =
        typeof adapter.createLoadsheet === 'function' &&
        typeof adapter.downloadLoadsheet === 'function';

      if (twoPhase) {
        // Create only — this is the fast part that allots the loadsheet number.
        const { loadsheetId } = await adapter.createLoadsheet!(creds, trackingNumbers);
        await this.prisma.loadsheetBatch.update({
          where: { id: batch.id },
          data: {
            status: 'awaiting_pdf',
            courier_loadsheet_id: loadsheetId,
            error: null,
          },
        });
        await this.tagDispatched(batch);
        await this.jobQueue.enqueue(
          COURIER_LOADSHEET_QUEUE,
          { batchId: batch.id, phase: 'download', attempt: 1 } satisfies LoadsheetJobPayload,
          { delayMs: LOADSHEET_PDF_DELAY_MS, maxAttempts: 1 },
        );
        this.logger.log(
          `Loadsheet ${batch.id} (${batch.courier_type}) created id=${loadsheetId}; PDF fetch scheduled in ${LOADSHEET_PDF_DELAY_MS / 60000}m`,
        );
        return;
      }

      // One-shot couriers (Rocket has no loadsheet API → our manifest; PostEx
      // returns a PDF inline). Unchanged behaviour.
      const result = await adapter.generateLoadsheet(creds, trackingNumbers);
      const pdfBuffer = result.pdfBuffer ?? (await this.buildManifestPdfFor(batch));
      const pdfMediaUrl = pdfBuffer ? this.savePdf(pdfBuffer, batch.company_id) : undefined;

      await this.prisma.loadsheetBatch.update({
        where: { id: batch.id },
        data: {
          status: 'ready',
          courier_loadsheet_id: result.loadsheetId,
          pdf_media_url: pdfMediaUrl,
          completed_at: new Date(),
        },
      });
      await this.tagDispatched(batch);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // The courier may have CREATED the sheet even though we lost the answer
      // (PostEx: a 200-parcel request timed out after PostEx sheeted all 200, and
      // every retry then failed because the parcels were already on a sheet).
      // Ask the courier which parcels are on a sheet; if any are, keep them on
      // this batch as `ready` with our own manifest instead of failing.
      if (await this.recoverFromCourier(batch, message, err)) {
        this.createAttempts.delete(batch.id);
        return;
      }
      // The create job retries (maxAttempts 3). Keep the parcels pinned while a
      // retry is still coming — releasing them first made every retry see an
      // empty batch and fail as "superseded", hiding the courier's real error.
      const attempt = (this.createAttempts.get(batch.id) ?? 0) + 1;
      this.createAttempts.set(batch.id, attempt);
      if (attempt < 3) {
        await this.prisma.loadsheetBatch
          .update({ where: { id: batch.id }, data: { error: `Retrying: ${message}`.slice(0, 1000) } })
          .catch(() => undefined);
        throw err;
      }
      this.createAttempts.delete(batch.id);
      await this.prisma.loadsheetBatch.update({
        where: { id: batch.id },
        data: { status: 'failed', error: message },
      });
      // Last attempt: release the shipments back for the next generation
      // instead of leaving them pinned to a failed batch. No rethrow — there is
      // nothing left to retry.
      await this.prisma.shipment.updateMany({
        where: { loadsheet_batch_id: batch.id },
        data: { loadsheet_batch_id: null },
      });
    }
  }

  /**
   * After a failed one-shot generate: ask the courier (adapter.listOnLoadsheet)
   * which of the batch's parcels it already has on a load sheet. If any are,
   * the sheet exists courier-side — keep THOSE parcels on this batch, mark it
   * `ready` with our own manifest PDF (the courier never gave us theirs; the
   * original is on the courier portal) and a note in `error`; release the rest
   * so they can be regenerated. Returns true when the batch was recovered.
   * Best-effort: any failure here → false → the normal failed path runs.
   */
  private async recoverFromCourier(
    batch: Omit<BatchWithShipments, 'shipments'> & {
      shipments: Array<
        BatchWithShipments['shipments'][number] & { id: number; shopify_store_id?: number | null }
      >;
    },
    message: string,
    err: unknown,
  ): Promise<boolean> {
    try {
      const adapter = this.registry.getAdapter(batch.courier_type);
      if (typeof adapter.listOnLoadsheet !== 'function') return false;
      const withTn = batch.shipments.filter((s) => !!s.courier_tracking_number);
      if (!withTn.length) return false;
      const { creds } = await this.registry.requireCredentials(
        batch.company_id,
        batch.courier_type,
      );
      // A timeout/abort means the courier may still be finishing the sheet —
      // give it a moment before asking.
      const aborted =
        (err instanceof Error && err.name === 'AbortError') || /aborted|timeout/i.test(message);
      if (aborted) await new Promise((r) => setTimeout(r, 15_000));

      const onSheet = new Set(
        await adapter.listOnLoadsheet(
          creds,
          withTn.map((s) => s.courier_tracking_number as string),
        ),
      );
      if (!onSheet.size) return false;

      const kept = batch.shipments.filter(
        (s) => s.courier_tracking_number && onSheet.has(s.courier_tracking_number),
      );
      const released = batch.shipments.filter((s) => !kept.includes(s));
      if (released.length) {
        await this.prisma.shipment.updateMany({
          where: { id: { in: released.map((s) => s.id) }, loadsheet_batch_id: batch.id },
          data: { loadsheet_batch_id: null },
        });
      }
      const keptBatch = { ...batch, shipments: kept };
      const pdf = await this.buildManifestPdfFor(keptBatch);
      const pdfMediaUrl = pdf ? this.savePdf(pdf, batch.company_id) : undefined;
      const courierName = COURIER_DISPLAY_NAME[batch.courier_type];
      const note =
        `Recovered: ${courierName} created this load sheet but its PDF never came back ` +
        `(${message.slice(0, 160)}). This PDF is the CodesApp manifest — download the original ` +
        `from the ${courierName} portal if the rider needs it.` +
        (released.length
          ? ` ${released.length} parcel(s) were not on the sheet and were released to regenerate.`
          : '');
      await this.prisma.loadsheetBatch.update({
        where: { id: batch.id },
        data: {
          status: 'ready',
          courier_loadsheet_id: `${batch.courier_type}-recovered-${Date.now()}`,
          pdf_media_url: pdfMediaUrl,
          shipment_count: kept.length,
          error: note,
          completed_at: new Date(),
        },
      });
      await this.tagDispatched(keptBatch);
      this.logger.warn(
        `Loadsheet ${batch.id} (${batch.courier_type}) recovered: ${kept.length} on courier sheet, ${released.length} released. Original error: ${message}`,
      );
      return true;
    } catch (e) {
      this.logger.warn(
        `Loadsheet ${batch.id} recovery check failed: ${e instanceof Error ? e.message : e}`,
      );
      return false;
    }
  }

  /** Tag every order in the batch "Dispatched" in Shopify (best-effort). */
  private async tagDispatched(batch: {
    company_id: number;
    shipments: Array<{ id: number; shopify_order_gid: string; shopify_store_id?: number | null }>;
  }): Promise<void> {
    for (const shipment of batch.shipments) {
      await this.shopify
        .tagOrder(batch.company_id, shipment.shopify_order_gid, ['Dispatched'], [], shipment.shopify_store_id)
        .catch((err) =>
          this.logger.warn(
            `Dispatched tag failed for shipment ${shipment.id}: ${err instanceof Error ? err.message : err}`,
          ),
        );
    }
  }

  /**
   * Phase B: fetch the created loadsheet's PDF by id. The parcels are already on
   * the courier portal (number allotted in Phase A) — we just wait for the PDF
   * to render. On success → `ready`. Not ready yet → retry a couple of times;
   * after the last try, leave it `awaiting_pdf` (NO manifest fallback) so the
   * agent can re-pull with "Fetch PDF". Never throws (self-managed retries).
   */
  private async runDownloadPhase(
    batch: { id: number; company_id: number; courier_type: CourierType; courier_loadsheet_id: string | null },
    attempt: number,
    manual = false,
  ): Promise<void> {
    const adapter = this.registry.getAdapter(batch.courier_type);
    const id = batch.courier_loadsheet_id;
    if (!id || typeof adapter.downloadLoadsheet !== 'function') {
      this.logger.warn(
        `Loadsheet ${batch.id} download phase skipped (no id / adapter has no downloadLoadsheet)`,
      );
      return;
    }

    let pdfBuffer: Buffer | undefined;
    let creds: unknown;
    try {
      creds = (
        await this.registry.requireCredentials(batch.company_id, batch.courier_type)
      ).creds;
      const r = await adapter.downloadLoadsheet(creds, id);
      pdfBuffer = r.pdfBuffer;
    } catch (err) {
      this.logger.warn(
        `Loadsheet ${batch.id} PDF fetch attempt ${attempt} errored: ${err instanceof Error ? err.message : err}`,
      );
    }

    if (pdfBuffer) {
      const url = this.savePdf(pdfBuffer, batch.company_id);
      await this.prisma.loadsheetBatch.update({
        where: { id: batch.id },
        data: { status: 'ready', pdf_media_url: url, error: null, completed_at: new Date() },
      });
      this.logger.log(`Loadsheet ${batch.id} PDF ready (attempt ${attempt}).`);
      return;
    }

    // Courier PDF still missing → draw the sheet from the courier's own data
    // for this sheet number (same number, same parcels). READY + an amber note.
    if (
      creds !== undefined &&
      typeof adapter.renderLoadsheetFromData === 'function' &&
      (manual || attempt >= LOADSHEET_PDF_FALLBACK_FROM_ATTEMPT)
    ) {
      try {
        const drawn = await adapter.renderLoadsheetFromData(creds, id);
        if (drawn) {
          const url = this.savePdf(drawn, batch.company_id);
          await this.prisma.loadsheetBatch.update({
            where: { id: batch.id },
            data: {
              status: 'ready',
              pdf_media_url: url,
              error: `The courier's server could not produce this sheet's PDF — CodesApp printed loadsheet ${id} from the courier's own data.`,
              completed_at: new Date(),
            },
          });
          this.logger.log(`Loadsheet ${batch.id} drawn from courier data (attempt ${attempt}).`);
          if (batch.courier_type === 'leopards') {
            await this.jobQueue.enqueue(
              COURIER_LOADSHEET_QUEUE,
              { batchId: batch.id, phase: 'slips', chunk: 0 } satisfies LoadsheetJobPayload,
              { delayMs: 0, maxAttempts: 1 },
            );
          }
          return;
        }
      } catch (err) {
        this.logger.warn(
          `Loadsheet ${batch.id} drawn fallback failed: ${err instanceof Error ? err.message : err}`,
        );
      }
    }

    if (attempt < LOADSHEET_PDF_MAX_ATTEMPTS) {
      await this.jobQueue.enqueue(
        COURIER_LOADSHEET_QUEUE,
        { batchId: batch.id, phase: 'download', attempt: attempt + 1 } satisfies LoadsheetJobPayload,
        { delayMs: LOADSHEET_PDF_RETRY_MS, maxAttempts: 1 },
      );
      this.logger.log(
        `Loadsheet ${batch.id} PDF not ready (attempt ${attempt}); retrying in ${LOADSHEET_PDF_RETRY_MS / 60000}m.`,
      );
    } else {
      await this.prisma.loadsheetBatch.update({
        where: { id: batch.id },
        data: {
          status: 'awaiting_pdf',
          error: 'Courier PDF not ready yet — use "Fetch PDF" to try again.',
        },
      });
      this.logger.warn(
        `Loadsheet ${batch.id} PDF still not ready after ${attempt} attempts; left awaiting_pdf for manual re-pull.`,
      );
    }
  }

  private slipChunkFile(batchId: number, chunk: number): string {
    return path.join(os.tmpdir(), 'ca-loadsheet-slips', `${batchId}-${chunk}.pdf`);
  }

  /** Fetch + merge one chunk of Leopards airway bills (slip links captured at booking). */
  private async fetchSlipChunk(links: string[]): Promise<{ pdf?: Buffer; missing: number }> {
    const bufs: Array<Buffer | undefined> = new Array(links.length);
    let next = 0;
    const worker = async () => {
      while (next < links.length) {
        const i = next++;
        for (let tryNo = 0; tryNo < 2 && !bufs[i]; tryNo++) {
          try {
            const r = await httpFetch(links[i], undefined, SLIP_TIMEOUT_MS);
            const b = Buffer.from(await r.arrayBuffer());
            if (r.ok && isPdf(b)) bufs[i] = b;
          } catch {
            /* retry once, then count as missing */
          }
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(SLIP_PARALLEL, links.length) }, worker));
    const ok = bufs.filter((b): b is Buffer => !!b);
    const missing = links.length - ok.length;
    if (!ok.length) return { missing };
    try {
      // Two bills per A4 like Leopards' own loadsheet PDF (each slip link is a
      // full A4 with the bill in the top ~45%). Chunks are even-sized (50), so
      // pairs never straddle two chunks.
      return { pdf: await compose2Up(ok, { cropTopFraction: 0.47 }), missing };
    } catch {
      return { missing: links.length };
    }
  }

  /**
   * After a DRAWN Leopards loadsheet: add every parcel's Leopards airway bill in
   * front of the summary, so the file matches Leopards' own loadsheet PDF (bills
   * + summary). One chunk per job; the last one merges and swaps the PDF. Never
   * throws — on any failure the drawn summary stays as it is.
   */
  private async runSlipsPhase(
    batch: { id: number; company_id: number; courier_type: CourierType; courier_loadsheet_id: string | null },
    chunk: number,
  ): Promise<void> {
    try {
      const ships = await this.prisma.shipment.findMany({
        where: { company_id: batch.company_id, loadsheet_batch_id: batch.id },
        select: { id: true, courier_slip_link: true },
        orderBy: { id: 'asc' },
      });
      const links = ships.map((s) => s.courier_slip_link).filter((l): l is string => !!l);
      const chunks = Math.ceil(links.length / SLIP_CHUNK);
      if (!chunks) return;
      fs.mkdirSync(path.dirname(this.slipChunkFile(batch.id, 0)), { recursive: true });

      const r = await this.fetchSlipChunk(links.slice(chunk * SLIP_CHUNK, (chunk + 1) * SLIP_CHUNK));
      if (r.pdf) fs.writeFileSync(this.slipChunkFile(batch.id, chunk), r.pdf);
      const missingKey = path.join(path.dirname(this.slipChunkFile(batch.id, 0)), `${batch.id}-missing`);
      const prevMissing = chunk === 0 ? 0 : Number(fs.existsSync(missingKey) ? fs.readFileSync(missingKey, 'utf8') : 0) || 0;
      const missing = prevMissing + (r.pdf ? r.missing : Math.min(SLIP_CHUNK, links.length - chunk * SLIP_CHUNK));
      fs.writeFileSync(missingKey, String(missing));

      if (chunk + 1 < chunks) {
        await this.jobQueue.enqueue(
          COURIER_LOADSHEET_QUEUE,
          { batchId: batch.id, phase: 'slips', chunk: chunk + 1 } satisfies LoadsheetJobPayload,
          { delayMs: 0, maxAttempts: 1 },
        );
        return;
      }

      // Last chunk → bills (in order) + a fresh drawn summary → swap the PDF.
      const parts: Buffer[] = [];
      for (let n = 0; n < chunks; n++) {
        const f = this.slipChunkFile(batch.id, n);
        if (fs.existsSync(f)) parts.push(fs.readFileSync(f));
      }
      const adapter = this.registry.getAdapter(batch.courier_type);
      const { creds } = await this.registry.requireCredentials(batch.company_id, batch.courier_type);
      const summary =
        batch.courier_loadsheet_id && typeof adapter.renderLoadsheetFromData === 'function'
          ? await adapter.renderLoadsheetFromData(creds, batch.courier_loadsheet_id)
          : undefined;
      if (parts.length && summary) {
        const merged = await mergePdfsAsIs([...parts, summary]);
        const url = this.savePdf(merged, batch.company_id);
        if (url) {
          await this.prisma.loadsheetBatch.update({
            where: { id: batch.id },
            data: {
              pdf_media_url: url,
              error:
                `The courier's server could not produce this sheet's PDF — CodesApp built loadsheet ${batch.courier_loadsheet_id} from the courier's own data and airway bills` +
                (missing ? ` (${missing} airway bill${missing === 1 ? '' : 's'} could not be fetched — print those from Labels on the board).` : '.'),
            },
          });
        }
        this.logger.log(`Loadsheet ${batch.id} airway bills added (${links.length - missing}/${links.length}).`);
      }
      for (let n = 0; n < chunks; n++) fs.rmSync(this.slipChunkFile(batch.id, n), { force: true });
      fs.rmSync(missingKey, { force: true });
    } catch (err) {
      this.logger.warn(
        `Loadsheet ${batch.id} airway-bill chunk ${chunk} failed: ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  /**
   * Manual re-pull of a created loadsheet's PDF (the "Fetch PDF" action on an
   * awaiting_pdf row). Enqueues the download phase to run now. No-op if the batch
   * already has its PDF.
   */
  async retryLoadsheetPdf(
    companyId: number,
    batchId: number,
  ): Promise<{ queued: boolean }> {
    const batch = await this.prisma.loadsheetBatch.findFirst({
      where: { id: batchId, company_id: companyId },
      select: { id: true, status: true, courier_loadsheet_id: true },
    });
    if (!batch) throw new NotFoundException('Loadsheet not found.');
    if (batch.status === 'ready') return { queued: false };
    if (!batch.courier_loadsheet_id) {
      throw new BadRequestException(
        'This loadsheet has no courier number yet — regenerate it.',
      );
    }
    await this.jobQueue.enqueue(
      COURIER_LOADSHEET_QUEUE,
      { batchId, phase: 'download', attempt: 1, manual: true } satisfies LoadsheetJobPayload,
      { delayMs: 0, maxAttempts: 1 },
    );
    return { queued: true };
  }

  /**
   * Retry a FAILED loadsheet the RIGHT way:
   *  - If the courier already allotted a loadsheet number (`courier_loadsheet_id`
   *    is set), the loadsheet EXISTS — just re-fetch its PDF (download phase).
   *    Never create a second one (that was the duplicate-loadsheet bug).
   *  - Only when no number was ever allotted (a true create failure) do we
   *    regenerate. The failed batch already released its parcels, so they're back
   *    in the ready pool and get picked up. Tenant-scoped.
   */
  async retryLoadsheet(
    companyId: number,
    batchId: number,
    userId?: number,
  ): Promise<{ mode: 'download' | 'regenerate'; batchId: number }> {
    const batch = await this.prisma.loadsheetBatch.findFirst({
      where: { id: batchId, company_id: companyId },
      select: { id: true, status: true, courier_type: true, courier_loadsheet_id: true },
    });
    if (!batch) throw new NotFoundException('Loadsheet not found.');
    if (batch.status !== 'failed') {
      throw new BadRequestException('Only a failed loadsheet can be retried.');
    }
    if (batch.courier_loadsheet_id) {
      // The loadsheet is already on the courier — recover its PDF, don't duplicate.
      await this.prisma.loadsheetBatch.update({
        where: { id: batchId },
        data: { status: 'awaiting_pdf', error: null },
      });
      await this.jobQueue.enqueue(
        COURIER_LOADSHEET_QUEUE,
        { batchId, phase: 'download', attempt: 1 } satisfies LoadsheetJobPayload,
        { delayMs: 0, maxAttempts: 1 },
      );
      return { mode: 'download', batchId };
    }
    // No number was ever allotted — the loadsheet was never created. Regenerate.
    const created = await this.generateLoadsheet(companyId, batch.courier_type, userId);
    return { mode: 'regenerate', batchId: created.id };
  }

  /**
   * Delete a FAILED loadsheet batch so it stops occupying a row and inflating
   * the day's parcel total. Only `status: 'failed'` is deletable — that state is
   * a CREATE failure with no courier loadsheet number, whose parcels were already
   * released back to the queue (a PDF-fetch failure stays `awaiting_pdf` and is
   * recovered via "Fetch PDF", never deleted). Any still-pinned shipment is
   * released first (defensive) so nothing is orphaned. Tenant-scoped.
   */
  async deleteFailedBatch(
    companyId: number,
    batchId: number,
  ): Promise<{ deleted: true }> {
    const batch = await this.prisma.loadsheetBatch.findFirst({
      where: { id: batchId, company_id: companyId },
      select: { id: true, status: true },
    });
    if (!batch) throw new NotFoundException('Loadsheet not found.');
    if (batch.status !== 'failed') {
      throw new BadRequestException('Only a failed loadsheet can be deleted.');
    }
    // Release any parcels still pinned to it (a failed create already unpins,
    // this just guarantees no dangling reference before the delete).
    await this.prisma.shipment.updateMany({
      where: { company_id: companyId, loadsheet_batch_id: batchId },
      data: { loadsheet_batch_id: null },
    });
    await this.prisma.loadsheetBatch.delete({ where: { id: batchId } });
    return { deleted: true };
  }
}
