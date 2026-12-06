import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { CourierType, Prisma } from '@prisma/client';
import * as fs from 'fs';
import * as crypto from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { MediaService } from '../../../common/services/media.service';
import { CacheService } from '../../../common/services/cache.service';
import { JobQueueService } from '../../../common/services/job-queue.service';
import { numifyDecimals } from '../../../common/utils/decimal';
import { mediaWebPathToDisk } from '../../../common/utils/media-path';
import { ShopifyFulfillmentClient } from '../shopify-fulfillment-client.service';
import { ShopifyService } from '../../integrations/shopify/shopify.service';
import {
  COURIER_DISPLAY_NAME,
  COURIER_INVOICE_APPLY_QUEUE,
  SHIPMENT_STATUS_TO_SHOPIFY_EVENT,
} from '../couriers.constants';
import { buildCourierInvoicePdf } from '../courier-invoice-pdf.util';
import { CourierInvoiceRegistry } from './courier-invoice.registry';
import { CourierRegistryService } from '../courier-registry.service';
import { TcsAdapter, TcsCredentials, scopeTcsInvoiceRows, tcsInvoiceToParsed } from '../adapters/tcs.adapter';
import {
  DeductionComponent,
  ParsedInvoice,
  ReconciledLine,
  ReconcileSummary,
} from './courier-invoice.types';
import { SharedStateService } from '../../../common/services/shared-state.service';
import { runsBackground } from '../../../common/utils/process-role';

// A courier statement arrives as an Excel workbook (Rocket) or a CSV (PostEx).
// The outer guard just accepts the container; each parser validates its own shape.
const STATEMENT_MIMES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'application/csv',
  'application/octet-stream', // some browsers send this for .xlsx / .csv
];
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** Cap the samples we persist/print so a pathological file can't bloat the row. */
const SAMPLE_CAP = 50;

interface ApplyJob {
  companyId: number;
  invoiceId: number;
  userId?: number;
}

/**
 * Upload → reconcile → apply a courier's own settlement statement.
 *
 * Two deliberate phases: uploading only PARSES and PREVIEWS (no shipment is
 * touched), and a separate apply step does the money-affecting writes in a
 * background job. A settlement moves real money, so the tenant must see exactly
 * what will change before it changes.
 */
@Injectable()
export class CourierInvoiceService implements OnModuleInit {
  private readonly logger = new Logger(CourierInvoiceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly cache: CacheService,
    private readonly sharedState: SharedStateService,
    private readonly jobQueue: JobQueueService,
    private readonly registry: CourierInvoiceRegistry,
    private readonly couriers: CourierRegistryService,
    private readonly shopifyFulfillment: ShopifyFulfillmentClient,
    private readonly shopifyService: ShopifyService,
  ) {}

  onModuleInit(): void {
    // One apply at a time per process: each line can hit the Shopify Admin API
    // twice (resolve fulfillment + push event), so a wide fan-out would burn the
    // tenant's Shopify rate limit. Lease 900s covers a large statement.
    this.jobQueue.registerWorker(
      COURIER_INVOICE_APPLY_QUEUE,
      (p) => this.processApplyJob(p as unknown as ApplyJob),
      1,
      900,
    );
    this.logger.log('Registered courier-invoice-apply worker (concurrency=1, lease=900s)');

    // A crashed apply (process restart mid-job) used to leave the statement in
    // 'applying' forever — apply, delete and adjust all refuse that state. The
    // job flushes progress every 25 parcels, so 45 minutes with no write means
    // it is dead: put it back to 'parsed' so it can be applied again (every
    // per-parcel step is guarded and safe to re-run).
    if (runsBackground()) {
      const reap = () =>
        this.prisma.courierInvoice
          .updateMany({
            where: { status: 'applying', updated_at: { lt: new Date(Date.now() - 45 * 60_000) } },
            data: { status: 'parsed' },
          })
          .then((r) => {
            if (r.count) this.logger.warn(`Reset ${r.count} courier statement(s) stuck in 'applying'.`);
          })
          .catch(() => undefined);
      setInterval(reap, 10 * 60_000).unref();
    }
  }

  supportedCouriers(): CourierType[] {
    // TCS: API fetch by invoice number OR its weekly .xlsx (registered parser).
    return [...new Set<CourierType>([...this.registry.supportedCouriers(), 'tcs'])];
  }

  // ── Phase 1: upload + preview (no shipment writes) ──────────────────────
  async uploadAndPreview(
    companyId: number,
    courierType: CourierType,
    file: { buffer?: Buffer; mimetype?: string; originalname?: string; size?: number },
    userId?: number,
    providedInvoiceNumber?: string,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('No file was uploaded.');
    }
    if (file.buffer.length > MAX_UPLOAD_BYTES) {
      throw new BadRequestException('That file is larger than the 10MB limit.');
    }
    const name = (file.originalname ?? '').toLowerCase();
    const mimeOk = STATEMENT_MIMES.includes((file.mimetype ?? '').toLowerCase());
    const isCsv = name.endsWith('.csv');
    const extOk = name.endsWith('.xlsx') || name.endsWith('.xls') || isCsv;
    if (!mimeOk && !extOk) {
      throw new BadRequestException(
        'Upload the courier statement as an Excel file (.xlsx) or CSV (.csv).',
      );
    }

    const parsed = await this.registry
      .getParser(courierType)
      .parse(file.buffer, { filename: file.originalname });
    return this.previewParsed(companyId, courierType, parsed, {
      userId,
      providedInvoiceNumber,
      source: {
        buffer: file.buffer,
        mime: isCsv
          ? 'text/csv'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    });
  }

  /**
   * TCS: pull a settlement (payment invoice) straight from TCS's API by its
   * invoice number instead of uploading a file. Same reconcile + preview path as
   * an upload; the raw API reply is archived as the "source file".
   */
  async fetchTcsInvoice(companyId: number, invoiceNumber: string, userId?: number) {
    const no = String(invoiceNumber ?? '').trim();
    if (!no) throw new BadRequestException('Enter the TCS invoice number.');
    const { creds } = await this.couriers.requireCredentials(companyId, 'tcs');
    const adapter = this.couriers.getAdapter('tcs') as TcsAdapter;
    let rows: any[];
    try {
      rows = await adapter.getPaymentInvoiceRows(creds as TcsCredentials, no);
    } catch (err) {
      throw new BadRequestException((err as Error)?.message || 'TCS invoice could not be fetched.');
    }
    // A TCS account can be shared by several businesses (one cost center
    // each); keep only this tenant's parcels and report the rest.
    const cns = [...new Set(rows.map((r) => String(r?.cnsg_no ?? '').trim()).filter(Boolean))];
    const own = new Set<string>();
    for (let i = 0; i < cns.length; i += 500) {
      const found = await this.prisma.shipment.findMany({
        where: { company_id: companyId, courier_tracking_number: { in: cns.slice(i, i + 500) } },
        select: { courier_tracking_number: true },
      });
      for (const f of found) if (f.courier_tracking_number) own.add(f.courier_tracking_number);
    }
    const { kept, excluded } = scopeTcsInvoiceRows(rows, own, (creds as TcsCredentials).costCenterCode);
    if (!kept.length) {
      throw new BadRequestException(
        `None of the ${rows.length} parcels on TCS invoice ${no} belong to your account (they are other businesses on the same TCS account).`,
      );
    }
    const parsed: ParsedInvoice = tcsInvoiceToParsed(no, kept);
    if (excluded.lines) parsed.excludedOtherAccount = excluded;
    return this.previewParsed(companyId, 'tcs', parsed, {
      userId,
      providedInvoiceNumber: no,
      source: {
        buffer: Buffer.from(JSON.stringify(parsed.lines, null, 2)),
        mime: 'application/json',
        name: `tcs-invoice-${no}.json`,
      },
    });
  }

  /** Shared tail of upload/fetch: dedup → reconcile → archive source → save. */
  private async previewParsed(
    companyId: number,
    courierType: CourierType,
    parsed: ParsedInvoice,
    opts: { userId?: number; providedInvoiceNumber?: string; source?: { buffer: Buffer; mime: string; name?: string } },
  ) {
    const { userId, providedInvoiceNumber } = opts;
    // Some statements (e.g. PostEx's CSV export) carry no invoice number — fall
    // back to the CPR the tenant typed, else a deterministic content hash so a
    // re-upload of the same file is still caught by the dedup guard below.
    const invoiceNumber = this.resolveInvoiceNumber(parsed, providedInvoiceNumber);

    // A statement already applied must not be applied twice — the unique key is
    // (company, courier, invoice_number), so catch it up front with a clear message.
    {
      const existing = await this.prisma.courierInvoice.findFirst({
        where: {
          company_id: companyId,
          courier_type: courierType,
          invoice_number: invoiceNumber,
        },
        select: { id: true, status: true, applied_at: true },
      });
      if (existing?.status === 'applied') {
        throw new BadRequestException(
          `Invoice ${invoiceNumber} was already applied on ` +
            `${existing.applied_at?.toISOString().slice(0, 10) ?? 'a previous run'}. ` +
            `Open it from the invoice history instead of re-uploading.`,
        );
      }
      if (existing?.status === 'applying') {
        throw new BadRequestException(
          `Invoice ${invoiceNumber} is being applied right now. Wait for it to finish before uploading it again.`,
        );
      }
      // A previous un-applied parse of the same statement is replaced.
      if (existing) {
        await this.prisma.courierInvoice
          .deleteMany({ where: { id: existing.id, status: { notIn: ['applied', 'applying'] } } })
          .catch(() => undefined);
      }
    }

    const { lines, summary, currency } = await this.reconcile(companyId, parsed);
    // Carry display-only settlement details (cheque no., settlement-level charges)
    // through the persisted summary JSON so the PDF + in-app View can show them.
    summary.chequeNumber = parsed.chequeNumber ?? null;
    if (parsed.excludedOtherAccount) summary.excludedOtherAccount = parsed.excludedOtherAccount;
    summary.extraDeductions = parsed.extraDeductions;

    // Archive the original file alongside the reconciliation that consumed it.
    let sourceUrl: string | null = null;
    try {
      if (opts.source) {
        const saved = this.media.saveBuffer(opts.source.buffer, opts.source.mime, companyId, opts.source.name);
        sourceUrl = this.toWebPath(saved.path);
      }
    } catch (err) {
      this.logger.warn(
        `Could not archive the uploaded statement (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    const invoice = await this.prisma.courierInvoice.create({
      data: {
        company_id: companyId,
        courier_type: courierType,
        invoice_number: invoiceNumber,
        report_date: parsed.reportDate,
        currency,
        source_file_url: sourceUrl,
        status: 'parsed',
        total_rows: parsed.totals.rows,
        paid_rows: parsed.totals.paidRows,
        cod_collected: new Prisma.Decimal(parsed.totals.codCollected.toFixed(2)),
        deductions: new Prisma.Decimal(parsed.totals.deductions.toFixed(2)),
        net_payable: new Prisma.Decimal(parsed.totals.netPayable.toFixed(2)),
        lines: lines as unknown as Prisma.InputJsonValue,
        summary: summary as unknown as Prisma.InputJsonValue,
        created_by_user_id: userId,
      },
    });

    return numifyDecimals({
      ...this.publicShape(invoice),
      totals: parsed.totals,
      summary,
    });
  }

  /**
   * The invoice number is the dedup key. Prefer the number inside the file; else
   * the CPR the tenant typed; else a deterministic hash of the file's contents so
   * the same statement re-uploaded is still recognised and can't double-apply.
   */
  private resolveInvoiceNumber(parsed: ParsedInvoice, provided?: string): string {
    if (parsed.invoiceNumber) return parsed.invoiceNumber;
    const typed = (provided ?? '').trim();
    if (typed) return typed;
    const basis =
      parsed.lines
        .map((l) => l.trackingNumber)
        .sort()
        .join('|') + `|${parsed.totals.netPayable.toFixed(2)}`;
    const hash = crypto.createHash('sha1').update(basis).digest('hex').slice(0, 8).toUpperCase();
    return `AUTO-${hash}`;
  }

  /** Match every parsed line to a shipment and classify what applying would do. */
  private async reconcile(
    companyId: number,
    parsed: ParsedInvoice,
  ): Promise<{ lines: ReconciledLine[]; summary: ReconcileSummary; currency: string | null }> {
    const trackings = [...new Set(parsed.lines.map((l) => l.trackingNumber).filter(Boolean))];
    const orderRefs = [
      ...new Set(
        parsed.lines
          .map((l) => l.clientOrderId)
          .filter((v): v is string => !!v)
          .flatMap((v) => [`#${v}`, v]),
      ),
    ];

    const shipments = await this.prisma.shipment.findMany({
      where: {
        company_id: companyId,
        OR: [
          trackings.length ? { courier_tracking_number: { in: trackings } } : undefined,
          orderRefs.length ? { shopify_order_name: { in: orderRefs } } : undefined,
        ].filter(Boolean) as Prisma.ShipmentWhereInput[],
      },
      select: {
        id: true,
        status: true,
        courier_tracking_number: true,
        shopify_order_name: true,
        shopify_order_gid: true,
        courier_settled_at: true,
        received_at: true,
      },
    });

    const byTracking = new Map(
      shipments.filter((s) => s.courier_tracking_number).map((s) => [s.courier_tracking_number!, s]),
    );
    const byOrder = new Map(
      shipments.filter((s) => s.shopify_order_name).map((s) => [s.shopify_order_name!, s]),
    );

    // Expected COD + currency come from the orders mirror, the same source the
    // Courier Payments panel already uses.
    const gids = shipments.map((s) => s.shopify_order_gid);
    const orders = gids.length
      ? await this.prisma.shopifyOrder.findMany({
          where: { company_id: companyId, shopify_order_gid: { in: gids } },
          select: { shopify_order_gid: true, total_outstanding: true, currency: true, advance_amount: true },
        })
      : [];
    const orderByGid = new Map(orders.map((o) => [o.shopify_order_gid, o]));
    const currency = orders.find((o) => o.currency)?.currency ?? null;

    const lines: ReconciledLine[] = parsed.lines.map((l) => {
      const s =
        byTracking.get(l.trackingNumber) ??
        (l.clientOrderId
          ? byOrder.get(`#${l.clientOrderId}`) ?? byOrder.get(l.clientOrderId)
          : undefined);
      const matchedBy = !s
        ? 'none'
        : byTracking.get(l.trackingNumber)
          ? 'tracking'
          : 'order';
      const o = s ? orderByGid.get(s.shopify_order_gid) : undefined;
      const expectedCod = o?.total_outstanding != null ? Number(o.total_outstanding) : null;
      const alreadySettled = !!s?.courier_settled_at;
      // Delivered-without-COD (M&P): prepaid order (nothing outstanding) → settle
      // like a paid line; otherwise its COD is in a later transfer (or we can't
      // find the order) → mark delivered only, never settle / mark paid.
      let paid = l.paid;
      let prepaid = false;
      let deliveredUnpaid = false;
      if (l.needsPrepaidCheck) {
        if (s && expectedCod != null && expectedCod <= 0.5) {
          paid = true;
          prepaid = true;
        } else {
          paid = false;
          deliveredUnpaid = true;
        }
      }
      return {
        ...l,
        paid,
        prepaid,
        deliveredUnpaid,
        matchedBy: matchedBy as ReconciledLine['matchedBy'],
        shipmentId: s?.id ?? null,
        orderName: s?.shopify_order_name ?? null,
        ourStatus: s?.status ?? null,
        expectedCod,
        // Only meaningful on a paid line — an undelivered parcel has no COD yet.
        codMismatch:
          paid && expectedCod != null && Math.abs(l.codAmount - expectedCod) > 0.5,
        // Advance order: expected = total - advance. The courier paying (about)
        // the full total means it collected the advance from the customer too.
        advanceOvercharge:
          paid &&
          expectedCod != null &&
          o?.advance_amount != null &&
          Number(o.advance_amount) > 0 &&
          l.codAmount > expectedCod + 0.5
            ? Math.round((l.codAmount - expectedCod) * 100) / 100
            : null,
        willPromote:
          !!s &&
          (paid || deliveredUnpaid) &&
          s.status !== 'delivered' &&
          !s.received_at &&
          !['failed', 'returned'].includes(s.status),
        willSettle: !!s && paid && !alreadySettled,
        alreadySettled: paid && alreadySettled,
      };
    });

    const receivedById = new Map(shipments.map((s) => [s.id, s]));
    const heldConflicts = lines
      .filter((l) => (l.paid || l.deliveredUnpaid) && l.shipmentId)
      .map((l) => ({ l, s: receivedById.get(l.shipmentId!) }))
      .filter(({ s }) => s && (s.received_at || ['failed', 'returned'].includes(s.status)))
      .slice(0, 200)
      .map(({ l, s }) => ({
        trackingNumber: l.trackingNumber,
        orderName: l.orderName,
        reason: s!.received_at
          ? `Statement says delivered, but we received it back on ${s!.received_at.toISOString().slice(0, 10)}.`
          : `Statement says delivered, but our parcel is ${s!.status}.`,
      }));

    const summary: ReconcileSummary = {
      heldConflicts,
      totalRows: lines.length,
      paidRows: lines.filter((l) => l.paid).length,
      matched: lines.filter((l) => l.shipmentId).length,
      unmatched: lines.filter((l) => !l.shipmentId).length,
      toPromote: lines.filter((l) => l.willPromote).length,
      toSettle: lines.filter((l) => l.willSettle).length,
      alreadySettled: lines.filter((l) => l.alreadySettled).length,
      codMismatches: lines.filter((l) => l.codMismatch).length,
      advanceOvercharged: lines.filter((l) => (l.advanceOvercharge ?? 0) > 0).length,
      unmatchedTracking: lines.filter((l) => !l.shipmentId).map((l) => l.trackingNumber),
      codMismatchSamples: lines
        .filter((l) => l.codMismatch)
        .slice(0, SAMPLE_CAP)
        .map((l) => ({
          trackingNumber: l.trackingNumber,
          orderName: l.orderName,
          invoiceCod: l.codAmount,
          expectedCod: l.expectedCod,
          advanceOvercharge: l.advanceOvercharge ?? null,
        })),
      promoteSamples: lines
        .filter((l) => l.willPromote)
        .slice(0, SAMPLE_CAP)
        .map((l) => ({
          trackingNumber: l.trackingNumber,
          orderName: l.orderName,
          ourStatus: l.ourStatus,
        })),
      prepaidSettled: lines.filter((l) => l.prepaid).length,
      deliveredUnpaid: lines.filter((l) => l.deliveredUnpaid).length,
      deliveredUnpaidSamples: lines
        .filter((l) => l.deliveredUnpaid)
        .slice(0, SAMPLE_CAP)
        .map((l) => ({
          trackingNumber: l.trackingNumber,
          orderName: l.orderName ?? (l.clientOrderId ? `#${l.clientOrderId}` : null),
          expectedCod: l.expectedCod,
        })),
    };

    return { lines, summary, currency };
  }

  // ── Phase 2: apply ──────────────────────────────────────────────────────
  async applyInvoice(companyId: number, invoiceId: number, userId?: number) {
    const inv = await this.prisma.courierInvoice.findFirst({
      where: { id: invoiceId, company_id: companyId },
    });
    if (!inv) throw new NotFoundException('Invoice not found.');
    if (inv.is_rollup) {
      throw new BadRequestException(
        "A monthly rollup can't be applied — it only summarises statements that were already reconciled.",
      );
    }
    if (inv.status === 'applied') {
      throw new BadRequestException('This invoice has already been applied.');
    }
    if (inv.status === 'applying') {
      throw new BadRequestException('This invoice is already being applied.');
    }

    const summary = (inv.summary as unknown as ReconcileSummary) ?? null;
    const total = ((inv.lines as unknown as ReconciledLine[]) ?? []).filter(
      (l) => (l.paid || l.deliveredUnpaid) && l.shipmentId,
    ).length;
    // Atomic claim: only ONE request moves a statement into 'applying' (a
    // double-click or a second tab gets the error below, never a second job).
    const claim = await this.prisma.courierInvoice.updateMany({
      where: { id: inv.id, company_id: companyId, status: { notIn: ['applied', 'applying'] } },
      data: { status: 'applying' },
    });
    if (claim.count !== 1) {
      throw new BadRequestException('This invoice is already being applied.');
    }
    await this.prisma.courierInvoice.update({
      where: { id: inv.id },
      data: {
        status: 'applying',
        summary: {
          ...(summary ?? {}),
          progress: {
            processed: 0,
            total,
            promoted: 0,
            settled: 0,
            failed: 0,
            finished: false,
            errors: [],
          },
        } as unknown as Prisma.InputJsonValue,
      },
    });

    await this.jobQueue.enqueue(
      COURIER_INVOICE_APPLY_QUEUE,
      { companyId, invoiceId: inv.id, userId } satisfies ApplyJob,
      { maxAttempts: 1, dedupKey: `invoice-apply:${inv.id}` }, // per-line outcomes are recorded; no whole-batch retry
    );
    return { started: true, invoiceId: inv.id, total };
  }

  private async processApplyJob(job: ApplyJob): Promise<void> {
    const inv = await this.prisma.courierInvoice.findFirst({
      where: { id: job.invoiceId, company_id: job.companyId },
    });
    if (!inv) return;

    const lines = (inv.lines as unknown as ReconciledLine[]) ?? [];
    const summary = (inv.summary as unknown as ReconcileSummary) ?? ({} as ReconcileSummary);
    // Paid lines get the full flow; deliveredUnpaid lines are only marked delivered.
    const paid = lines.filter((l) => (l.paid || l.deliveredUnpaid) && l.shipmentId);

    let processed = 0;
    let promoted = 0;
    let settled = 0;
    let markedPaid = 0;
    let archived = 0;
    let failed = 0;
    let held = 0;
    let shortPaid = 0;
    const errors: string[] = [];
    // Parcels this statement calls DELIVERED but that we physically received back
    // (or already failed/returned). Never auto-promoted: a person decides.
    const conflicts: { trackingNumber: string; orderName: string | null; reason: string }[] = [];

    const flush = async (finished = false) => {
      await this.prisma.courierInvoice
        .update({
          where: { id: inv.id },
          data: {
            summary: {
              ...summary,
              progress: {
                processed,
                total: paid.length,
                promoted,
                settled,
                markedPaid,
                archived,
                failed,
                finished,
                errors: errors.slice(0, 20),
              },
            } as unknown as Prisma.InputJsonValue,
          },
        })
        .catch(() => undefined);
    };

    // Apply parcels with BOUNDED CONCURRENCY instead of one-at-a-time. Each paid
    // parcel makes up to ~4 sequential Shopify Admin calls (mark delivered →
    // mark paid → archive), so a serial loop over a few hundred parcels took
    // 30+ minutes. A small pool overlaps those round-trips; the real ceiling is
    // Shopify's own rate bucket (see retryOnThrottle), not our loop — so we keep
    // the pool modest and back off per-call on THROTTLED rather than firing a
    // wide fan-out that would just fail. JS is single-threaded, so the shared
    // counters below are mutated safely between awaits.
    const APPLY_CONCURRENCY = 4;
    const isThrottleMsg = (m?: string | null) =>
      !!m && /throttl|rate limit|exceeded|too many/i.test(m);

    let cursor = 0;
    const runNext = async (): Promise<void> => {
      for (;;) {
        const idx = cursor++;
        if (idx >= paid.length) return;
        const line = paid[idx];
        try {
          const shipment = await this.prisma.shipment.findFirst({
            where: { id: line.shipmentId!, company_id: job.companyId },
            select: {
              id: true,
              status: true,
              shopify_order_gid: true,
              shopify_store_id: true,
              shopify_fulfillment_gid: true,
              courier_settled_at: true,
              received_at: true,
              shopify_order_name: true,
            },
          });
          if (shipment && (shipment.received_at || ['failed', 'returned'].includes(shipment.status))) {
            // The courier says delivered, but the parcel came back to us (or is a
            // failed/returned parcel). Flipping it to delivered + paid silently is
            // how received returns turned "delivered" in Nov-2026. Hold it.
            held++;
            if (conflicts.length < 200) {
              conflicts.push({
                trackingNumber: line.trackingNumber,
                orderName: shipment.shopify_order_name ?? line.orderName ?? null,
                reason: shipment.received_at
                  ? `Statement says delivered, but we received it back on ${shipment.received_at.toISOString().slice(0, 10)}.`
                  : `Statement says delivered, but our parcel is ${shipment.status}.`,
              });
            }
          } else if (shipment) {
            // 1. The courier says delivered — make CodesApp agree.
            if (shipment.status !== 'delivered') {
              await this.prisma.shipment.update({
                where: { id: shipment.id },
                data: {
                  status: 'delivered',
                  delivered_at: new Date(),
                  last_courier_status_raw: line.status ?? undefined,
                  last_status_reason: null,
                },
              });
              await this.prisma.shopifyOrder
                .updateMany({
                  where: {
                    company_id: job.companyId,
                    shopify_order_gid: shipment.shopify_order_gid,
                  },
                  data: { delivery_status: 'delivered', delivered_at: new Date() },
                })
                .catch(() => undefined);
              await this.pushDeliveredToShopify(job.companyId, shipment);
              promoted++;
            }

            // Delivered, but its COD is NOT on this statement → stop here: no
            // settle, no mark-paid, no archive. It stays in Pending payments.
            if (!line.deliveredUnpaid) {

            // 2. Settle the COD against this statement. Same guards as
            //    settlePayments, so re-applying is a no-op.
            const res = await this.prisma.shipment.updateMany({
              where: {
                id: shipment.id,
                company_id: job.companyId,
                status: 'delivered',
                courier_settled_at: null,
              },
              data: { courier_settled_at: new Date(), courier_invoice_id: inv.id },
            });
            if (res.count) settled++;

            // 3. Close the loop in Shopify. The courier has confirmed the money,
            //    so a COD order is genuinely PAID now; a prepaid one was already
            //    paid and only needs archiving. Both end up archived — delivered
            //    + paid is a finished order.
            const order = await this.prisma.shopifyOrder.findFirst({
              where: {
                company_id: job.companyId,
                shopify_order_gid: shipment.shopify_order_gid,
              },
              select: { total_outstanding: true, financial_status: true, archived_at: true },
            });
            const outstanding =
              order?.total_outstanding != null ? Number(order.total_outstanding) : 0;
            const alreadyPaidInShopify =
              (order?.financial_status ?? '').toUpperCase() === 'PAID';

            // Short-paid: the courier paid LESS than the COD we expected. Don't
            // mark the order fully paid (that hid the gap); it stays open with
            // its outstanding amount and shows under Shortfalls.
            const isShort =
              !!line.codMismatch &&
              line.expectedCod != null &&
              line.codAmount < line.expectedCod - 0.5;
            if (isShort) shortPaid++;

            if (outstanding > 0 && !alreadyPaidInShopify && !isShort) {
              const paidRes = await this.retryOnThrottle(
                () =>
                  this.shopifyService.markOrderPaid(
                    job.companyId,
                    shipment.shopify_order_gid,
                  ),
                (r) => !r.ok && isThrottleMsg(r.error),
              );
              if (paidRes.ok) markedPaid++;
              else if (paidRes.error && errors.length < 20) {
                errors.push(`${line.trackingNumber}: mark-paid — ${paidRes.error}`);
              }
            }

            if (!order?.archived_at && !isShort) {
              const arch = await this.retryOnThrottle(
                () =>
                  this.shopifyService
                    .archiveOrders(job.companyId, [shipment.shopify_order_gid], true)
                    .catch(() => ({ done: 0, failed: 1, errors: [] as string[] })),
                (r) => r.done === 0 && r.failed > 0 && isThrottleMsg(r.errors?.join('; ')),
              );
              if (arch.done) archived++;
            }
            } // end !deliveredUnpaid
          }
        } catch (err) {
          failed++;
          const msg = err instanceof Error ? err.message : String(err);
          if (errors.length < 20) errors.push(`${line.trackingNumber}: ${msg}`);
          this.logger.warn(
            `Invoice apply: line ${line.trackingNumber} failed (company ${job.companyId}): ${msg}`,
          );
        }
        processed++;
        // Flush progress roughly every 25 parcels. Concurrent workers may cross
        // the boundary together; an occasional skipped flush is harmless (the
        // final write below is authoritative).
        if (processed % 25 === 0) await flush();
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(APPLY_CONCURRENCY, paid.length) }, () =>
        runNext(),
      ),
    );

    // Generate the branded statement now that the reconciliation is final.
    let pdfUrl: string | null = null;
    try {
      pdfUrl = await this.generatePdf(job.companyId, inv.id);
    } catch (err) {
      this.logger.warn(
        `Invoice apply: PDF generation failed (invoice ${inv.id}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    await this.prisma.courierInvoice
      .update({
        where: { id: inv.id },
        data: {
          status: 'applied',
          applied_at: new Date(),
          pdf_url: pdfUrl ?? undefined,
          summary: {
            ...summary,
            toPromote: promoted,
            toSettle: settled,
            heldConflicts: conflicts,
            shortPaidKeptOpen: shortPaid,
            progress: {
              processed,
              total: paid.length,
              promoted,
              settled,
              markedPaid,
              archived,
              failed,
              finished: true,
              errors: errors.slice(0, 20),
            },
          } as unknown as Prisma.InputJsonValue,
        },
      })
      .catch(() => undefined);

    this.logger.log(
      `Courier invoice ${inv.invoice_number ?? inv.id} applied (company ${job.companyId}): ` +
        `promoted=${promoted} settled=${settled} markedPaid=${markedPaid} archived=${archived} ` +
        `held=${held} shortPaid=${shortPaid} failed=${failed} of ${paid.length}`,
    );
  }

  /**
   * Run a Shopify-affecting call and, if its result looks throttled by Shopify's
   * rate limiter, wait briefly and retry (a few times, increasing the wait). This
   * lets the apply loop process several parcels in parallel without turning
   * Shopify's rate-limit pushback into permanent per-line failures — the courier
   * settlement throughput ceiling is Shopify's bucket, not our loop. The result
   * shape is inspected via `throttled` because the callers return result objects
   * ({ ok, error } / { done, failed, errors }) rather than throwing on throttle.
   */
  private async retryOnThrottle<T>(
    fn: () => Promise<T>,
    throttled: (r: T) => boolean,
    attempts = 3,
  ): Promise<T> {
    let r = await fn();
    for (let i = 1; i < attempts && throttled(r); i++) {
      await new Promise((res) => setTimeout(res, 800 * i));
      r = await fn();
    }
    return r;
  }

  /**
   * Lightweight apply-progress read for the UI's polling loop: just the status +
   * progress counters, NOT the full parcel-line array (which `getInvoice`
   * re-serialises on every call). The modal polls this every few seconds while a
   * statement is applying, so it must stay cheap.
   */
  async getApplyProgress(companyId: number, invoiceId: number) {
    const inv = await this.prisma.courierInvoice.findFirst({
      where: { id: invoiceId, company_id: companyId },
      select: { id: true, status: true, summary: true, pdf_url: true },
    });
    if (!inv) throw new NotFoundException('Invoice not found.');
    const summary = (inv.summary as unknown as ReconcileSummary) ?? null;
    return {
      id: inv.id,
      status: inv.status,
      pdfUrl: inv.pdf_url,
      progress: summary?.progress ?? null,
    };
  }

  /**
   * Mirror the delivered status into Shopify, exactly as the courier status-sync
   * does — including the suppress flag that stops OUR proactive WhatsApp
   * "delivered" message from firing for a historical backfill.
   */
  private async pushDeliveredToShopify(
    companyId: number,
    shipment: {
      id: number;
      shopify_order_gid: string;
      shopify_fulfillment_gid: string | null;
      shopify_store_id?: number | null;
    },
  ): Promise<void> {
    const event = SHIPMENT_STATUS_TO_SHOPIFY_EVENT['delivered'];
    if (!event) return;
    let gid = shipment.shopify_fulfillment_gid;
    if (!gid) {
      gid = await this.shopifyFulfillment
        .getFulfillmentGid(companyId, shipment.shopify_order_gid, shipment.shopify_store_id)
        .catch(() => null);
      if (gid) {
        await this.prisma.shipment
          .update({ where: { id: shipment.id }, data: { shopify_fulfillment_gid: gid } })
          .catch(() => undefined);
      }
    }
    if (!gid) return; // order has no fulfillment — nothing to attach an event to
    const numId = shipment.shopify_order_gid.split('/').pop();
    // Shared (Redis): the apply runs in the WORKER, the Shopify webhook in the WEB container.
    if (numId) await this.sharedState.set(`shopify-sync-suppress:${companyId}:${numId}`, 1, 1800);
    await this.shopifyFulfillment
      .createFulfillmentEvent(companyId, gid, event, undefined, shipment.shopify_store_id)
      .catch(() => undefined);
  }

  // ── PDF ─────────────────────────────────────────────────────────────────
  async generatePdf(companyId: number, invoiceId: number): Promise<string> {
    const inv = await this.prisma.courierInvoice.findFirst({
      where: { id: invoiceId, company_id: companyId },
    });
    if (!inv) throw new NotFoundException('Invoice not found.');
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: {
        company_name: true,
        address: true,
        logo_url: true,
        timezone: true,
        invoice_import_enabled: true,
      },
    });
    // Only add the courier-invoice column when the tenant has the feature on.
    const showInvoice = !!company?.invoice_import_enabled;

    const lines = (inv.lines as unknown as ReconciledLine[]) ?? [];
    const summary = (inv.summary as unknown as ReconcileSummary) ?? ({} as ReconcileSummary);
    const view = this.taxView(inv);

    // Join the Invoice-import courier invoice number by order name, so the
    // DOWNLOADED statement prints it beside each order. (The in-app View stays
    // number-free — this is download-only, per the tenant's request.)
    // A line that didn't match a shipment has no orderName, but the courier's own
    // order ref (clientOrderId, e.g. "39533") still identifies the order — use it
    // as "#39533" so those rows get their invoice number too.
    const nameOf = (l: ReconciledLine): string | null => {
      if (l.orderName) return l.orderName;
      const ref = (l.clientOrderId ?? '').replace(/^#+/, '').trim();
      return ref ? `#${ref}` : null;
    };
    const orderNames = showInvoice
      ? [...new Set(lines.map(nameOf).filter((n): n is string => !!n))]
      : [];
    const invByOrder = new Map<string, string>();
    if (orderNames.length) {
      const ords = await this.prisma.shopifyOrder.findMany({
        where: {
          company_id: companyId,
          order_name: { in: orderNames },
          courier_invoice_number: { not: null },
        },
        select: { order_name: true, courier_invoice_number: true },
      });
      for (const o of ords) {
        if (o.order_name && o.courier_invoice_number) {
          invByOrder.set(o.order_name, o.courier_invoice_number);
        }
      }
    }

    const pdf = await buildCourierInvoicePdf({
      companyName: company?.company_name || 'Courier Settlement',
      companyAddress: company?.address ?? null,
      logo: this.loadLogo(company?.logo_url ?? null),
      courierName: COURIER_DISPLAY_NAME[inv.courier_type],
      invoiceNumber: inv.invoice_number,
      chequeNumber: summary.chequeNumber ?? null,
      reportDateLabel: inv.report_date ? this.fmtDate(inv.report_date, company?.timezone) : null,
      generatedLabel: this.fmtDate(new Date(), company?.timezone),
      currency: inv.currency || 'PKR',
      totals: view.totals,
      taxBreakdown: view.taxBreakdown,
      adjustment: view.adjustment,
      showInvoice,
      lines: lines.map((l) => ({
        ...l,
        createdAt: l.createdAt ? new Date(l.createdAt) : null,
        courierInvoiceNumber: (() => {
          const n = nameOf(l);
          return n ? invByOrder.get(n) ?? null : null;
        })(),
      })),
      summary,
    });

    const saved = this.media.saveBuffer(pdf, 'application/pdf', companyId);
    const url = this.toWebPath(saved.path);
    if (!url) throw new BadRequestException('Failed to build the invoice PDF.');
    await this.prisma.courierInvoice
      .update({ where: { id: inv.id }, data: { pdf_url: url } })
      .catch(() => undefined);
    return url;
  }

  /**
   * The courier-specific deduction breakup for the branded PDF (tax cards + the
   * itemised breakup). Each courier deducts a different set of charges/taxes, so
   * the labels live here; the PDF renderer is a dumb table over whatever it's
   * given. Returning undefined keeps a courier on the generic settlement summary.
   */
  /**
   * The totals + tax breakdown for one invoice — the single source used by BOTH
   * the branded PDF and the in-app "View" (cards + breakup, no parcel detail).
   */
  taxView(inv: {
    courier_type: CourierType;
    total_rows: number;
    paid_rows: number;
    cod_collected: Prisma.Decimal | null;
    deductions: Prisma.Decimal | null;
    net_payable: Prisma.Decimal | null;
    currency: string | null;
    lines: unknown;
    summary: unknown;
  }): {
    totals: {
      rows: number;
      paidRows: number;
      codCollected: number;
      shipping: number;
      fuel: number;
      tax: number;
      deductions: number;
      netPayable: number;
    };
    taxBreakdown: DeductionComponent[] | undefined;
    adjustment: { label: string; amount: number } | null;
  } {
    const lines = (inv.lines as ReconciledLine[]) ?? [];
    const summary = (inv.summary as ReconcileSummary) ?? ({} as ReconcileSummary);
    const shipping = lines.reduce((s, l) => s + (l.shippingCharge || 0), 0);
    const fuel = lines.reduce((s, l) => s + (l.fuelSurcharge || 0), 0);
    const gst = lines.reduce((s, l) => s + (l.gst || 0), 0);
    const sst = lines.reduce((s, l) => s + (l.sst || 0), 0);
    const wht = lines.reduce((s, l) => s + (l.wht || 0), 0);
    // Settlement-level deductions the parcel rows don't carry (e.g. Trax's flat
    // IBFT fee) = stored total deductions − everything itemised per parcel.
    const settlementFee =
      Math.round((Number(inv.deductions ?? 0) - (shipping + fuel + gst + sst + wht)) * 100) / 100;
    return {
      totals: {
        rows: inv.total_rows,
        paidRows: inv.paid_rows,
        codCollected: Number(inv.cod_collected ?? 0),
        shipping,
        fuel,
        tax: gst + sst + wht,
        deductions: Number(inv.deductions ?? 0),
        netPayable: Number(inv.net_payable ?? 0),
      },
      taxBreakdown: this.buildTaxBreakdown(
        inv.courier_type,
        { shipping, fuel, gst, sst, wht, settlementFee },
        summary.extraDeductions,
      ),
      adjustment: summary.adjustment ?? null,
    };
  }

  /**
   * Add / edit / clear a manual settlement adjustment on an invoice so its net
   * payable matches the courier's own portal total (their printed total sometimes
   * disagrees with the sum of the statement rows — a waived charge, a rounding
   * fix, a credit). `amount` is a SIGNED delta to net payable (negative reduces
   * it); 0 clears the adjustment. This ONLY moves the displayed/printed net —
   * the parcel rows, deductions, and what `apply` settles are untouched.
   */
  async setAdjustment(
    companyId: number,
    invoiceId: number,
    amount: number,
    label?: string,
  ) {
    const inv = await this.prisma.courierInvoice.findFirst({
      where: { id: invoiceId, company_id: companyId },
    });
    if (!inv) throw new NotFoundException('Invoice not found.');
    if (inv.status === 'applying') {
      throw new BadRequestException(
        'This invoice is still being applied — wait for it to finish before adjusting it.',
      );
    }

    const amt = Math.round((Number(amount) || 0) * 100) / 100;
    // Base (courier-raw) net payable = COD collected − the courier's deductions.
    // Both columns are never mutated by an adjustment, so the base is always
    // recomputable and re-editing is idempotent.
    const base =
      Math.round((Number(inv.cod_collected ?? 0) - Number(inv.deductions ?? 0)) * 100) / 100;
    const newNet = Math.round((base + amt) * 100) / 100;

    const summary = (inv.summary as unknown as ReconcileSummary) ?? ({} as ReconcileSummary);
    const adjustment =
      amt === 0 ? null : { label: (label ?? '').trim() || 'Manual adjustment', amount: amt };

    await this.prisma.courierInvoice.update({
      where: { id: inv.id },
      data: {
        net_payable: new Prisma.Decimal(newNet.toFixed(2)),
        summary: { ...summary, adjustment } as unknown as Prisma.InputJsonValue,
      },
    });

    // An already-applied invoice has a downloadable PDF — regenerate it so the
    // corrected net flows into the document too. Best-effort (never blocks).
    if (inv.status === 'applied') {
      await this.generatePdf(companyId, inv.id).catch((err) =>
        this.logger.warn(
          `Adjustment saved but PDF regen failed (invoice ${inv.id}): ${
            err instanceof Error ? err.message : String(err)
          }`,
        ),
      );
    }

    return this.getInvoice(companyId, inv.id);
  }

  private buildTaxBreakdown(
    courier: CourierType,
    v: { shipping: number; fuel: number; gst: number; sst: number; wht: number; settlementFee?: number },
    extra?: DeductionComponent[],
  ): DeductionComponent[] | undefined {
    if (courier === 'leopards') {
      // Leopards: WHT.IT 2% (wht) + WHT.ST 2% (sst) on delivered COD; delivery
      // charges + their GST are settlement-level (parser-supplied `extra`).
      return [
        ...(extra ?? []),
        { label: 'WHT Income Tax', sublabel: '2% of COD', amount: v.wht },
        { label: 'WHT Sales Tax', sublabel: '2% of COD', amount: v.sst },
      ].filter((r) => r.amount > 0);
    }
    if (courier === 'postex') {
      // PostEx: GST is 15% on the service charge; the "4%" is Advance Income Tax
      // 2% (wht) + Withholding Sales Tax 2% (sst).
      return [
        { label: 'Service charges', sublabel: 'delivery charge', amount: v.shipping },
        { label: 'GST', sublabel: '15% on service charges', amount: v.gst },
        { label: 'Advance Income Tax', sublabel: '2% of COD', amount: v.wht },
        { label: 'Withholding Sales Tax', sublabel: '2% of COD', amount: v.sst },
      ].filter((r) => r.amount > 0);
    }
    if (courier === 'mnp') {
      // M&P: same card layout as PostEx. Service charge = delivery + 10% fuel; GST
      // 15% on that; Advance Income Tax 2% (wht) + Withholding Sales Tax 2% (sst),
      // both on the taxable COD (COD − invoice).
      return [
        { label: 'Delivery charges', sublabel: 'all parcels on the statement', amount: v.shipping, group: 'charges' as const },
        { label: 'Fuel surcharge', sublabel: '10% of delivery', amount: v.fuel, group: 'charges' as const },
        {
          label: 'Bank transfer fee (IBFT)',
          sublabel: 'flat per statement',
          amount: v.settlementFee ?? 0,
          card: false,
          group: 'charges' as const,
        },
        { label: 'GST', sublabel: '15% on delivery + fuel', amount: v.gst, group: 'taxes' as const },
        { label: 'Advance Income Tax', sublabel: '2% of taxable COD', amount: v.wht, group: 'taxes' as const },
        { label: 'Withholding Sales Tax', sublabel: '2% of taxable COD', amount: v.sst, group: 'taxes' as const },
      ].filter((r) => r.amount > 0);
    }
    if (courier === 'tcs') {
      // TCS: delivery charged at booking; fuel + Govt tax are week totals the
      // file parser spreads over the charged parcels (API path: GST per parcel).
      return [
        { label: 'Delivery charges', sublabel: 'parcels booked this period', amount: v.shipping, group: 'charges' as const },
        { label: 'Fuel surcharge', sublabel: 'on delivery charges', amount: v.fuel, group: 'charges' as const },
        {
          label: 'Other TCS charges',
          sublabel: 'settlement level',
          amount: v.settlementFee ?? 0,
          card: false,
          group: 'charges' as const,
        },
        { label: 'Govt tax', sublabel: 'on delivery charges', amount: v.gst, group: 'taxes' as const },
      ].filter((r) => r.amount > 0);
    }
    if (courier === 'trax') {
      // Trax/Sonic: WHT 2% + COD SST 2% on delivered COD; GST 15% on charges; and
      // IBFT — a FLAT bank-transfer fee on the payout (settlement-level, shown in
      // the breakup but not as its own tax card).
      return [
        { label: 'Delivery / return charges', sublabel: 'weight + fuel', amount: v.shipping },
        { label: 'GST', sublabel: '15% on charges', amount: v.gst },
        { label: 'WHT', sublabel: '2% of COD', amount: v.wht },
        { label: 'COD SST', sublabel: '2% of COD', amount: v.sst },
        {
          label: 'Bank transfer fee (IBFT)',
          sublabel: 'flat settlement fee',
          amount: v.settlementFee ?? 0,
          card: false,
        },
      ].filter((r) => r.amount > 0);
    }
    return undefined;
  }

  /** pdf-lib embeds JPG/PNG only — anything else returns null and the PDF falls
   *  back to the company name in text. */
  private loadLogo(webPath: string | null): { bytes: Buffer; mime: string } | null {
    if (!webPath) return null;
    if (!/\.(jpe?g|png)$/i.test(webPath)) return null;
    const disk = mediaWebPathToDisk(webPath);
    if (!disk) return null;
    try {
      const bytes = fs.readFileSync(disk);
      return { bytes, mime: /\.png$/i.test(webPath) ? 'image/png' : 'image/jpeg' };
    } catch {
      return null;
    }
  }

  /** dd-MMM-yyyy in the tenant's timezone — the app-wide date format. */
  private fmtDate(d: Date, tz?: string | null): string {
    const parts = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: tz || undefined,
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('day')}-${get('month')}-${get('year')}`;
  }

  // ── Reads ───────────────────────────────────────────────────────────────
  /**
   * Build a single MONTHLY statement from a courier's already-uploaded statements
   * for a given month. Sums the totals, merges every parcel line (so the combined
   * PDF lists all parcels), and saves it as a rollup CourierInvoice — flagged
   * is_rollup and EXCLUDED from reconciliation/apply (the sources are already
   * applied). Re-running a month updates the same rollup (no duplicates).
   * `period` = "YYYY-MM". Tenant-scoped.
   */
  async createMonthlyRollup(
    companyId: number,
    courierType: CourierType,
    period: string,
    userId?: number,
  ) {
    const m = /^(\d{4})-(\d{2})$/.exec((period || '').trim());
    if (!m) throw new BadRequestException('Month must be "YYYY-MM".');
    const year = Number(m[1]);
    const month = Number(m[2]); // 1-12
    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 1));

    const sources = await this.prisma.courierInvoice.findMany({
      where: {
        company_id: companyId,
        courier_type: courierType,
        is_rollup: false,
        // Only statements that were actually applied — a parsed draft (or a
        // duplicate upload) must not inflate the month's totals.
        status: 'applied',
        OR: [
          { report_date: { gte: start, lt: end } },
          { report_date: null, created_at: { gte: start, lt: end } },
        ],
      },
      orderBy: { report_date: 'asc' },
    });
    if (sources.length === 0) {
      throw new BadRequestException(
        `No applied ${COURIER_DISPLAY_NAME[courierType]} statements found for ${period}.`,
      );
    }

    // Aggregate the columns; merge every parcel line; merge the display summary.
    let cod = 0;
    let ded = 0;
    let net = 0;
    let rows = 0;
    let paid = 0;
    let adj = 0;
    const mergedLines: ReconciledLine[] = [];
    const extraByLabel = new Map<string, number>();
    for (const s of sources) {
      cod += Number(s.cod_collected ?? 0);
      ded += Number(s.deductions ?? 0);
      net += Number(s.net_payable ?? 0);
      rows += s.total_rows;
      paid += s.paid_rows;
      const sl = (s.lines as unknown as ReconciledLine[]) ?? [];
      mergedLines.push(...sl);
      const sum = (s.summary as unknown as ReconcileSummary) ?? ({} as ReconcileSummary);
      if (sum.adjustment?.amount) adj += Number(sum.adjustment.amount) || 0;
      for (const e of sum.extraDeductions ?? []) {
        extraByLabel.set(e.label, (extraByLabel.get(e.label) ?? 0) + (Number(e.amount) || 0));
      }
    }
    const currency = sources.find((s) => s.currency)?.currency ?? 'PKR';
    const summary: ReconcileSummary = {
      totalRows: rows,
      paidRows: paid,
      matched: 0,
      unmatched: 0,
      toPromote: 0,
      toSettle: 0,
      alreadySettled: 0,
      codMismatches: 0,
      unmatchedTracking: [],
      codMismatchSamples: [],
      promoteSamples: [],
      chequeNumber: null,
      extraDeductions: [...extraByLabel.entries()].map(([label, amount]) => ({ label, amount })),
      adjustment: adj !== 0 ? { label: 'Combined statement adjustments', amount: adj } : null,
    } as ReconcileSummary;

    const invoiceNumber = `ROLLUP-${courierType.toUpperCase()}-${m[1]}${m[2]}`;
    const data = {
      report_date: new Date(Date.UTC(year, month, 0)), // last day of the month
      currency,
      status: 'rollup',
      is_rollup: true,
      period,
      source_invoice_ids: sources.map((s) => s.id) as unknown as Prisma.InputJsonValue,
      total_rows: rows,
      paid_rows: paid,
      cod_collected: new Prisma.Decimal(cod.toFixed(2)),
      deductions: new Prisma.Decimal(ded.toFixed(2)),
      net_payable: new Prisma.Decimal(net.toFixed(2)),
      lines: mergedLines as unknown as Prisma.InputJsonValue,
      summary: summary as unknown as Prisma.InputJsonValue,
      created_by_user_id: userId,
    };
    // Re-running a month updates the existing rollup (unique invoice_number).
    const rollup = await this.prisma.courierInvoice.upsert({
      where: {
        company_id_courier_type_invoice_number: {
          company_id: companyId,
          courier_type: courierType,
          invoice_number: invoiceNumber,
        },
      },
      create: { company_id: companyId, courier_type: courierType, invoice_number: invoiceNumber, ...data },
      update: data,
    });

    // Build the combined branded PDF (best-effort; the rollup is usable without it).
    await this.generatePdf(companyId, rollup.id).catch((e) =>
      this.logger.warn(
        `Rollup PDF generation failed (${invoiceNumber}): ${e instanceof Error ? e.message : String(e)}`,
      ),
    );

    return this.getInvoice(companyId, rollup.id);
  }

  async getInvoice(companyId: number, invoiceId: number) {
    const inv = await this.prisma.courierInvoice.findFirst({
      where: { id: invoiceId, company_id: companyId },
    });
    if (!inv) throw new NotFoundException('Invoice not found.');
    const summary = inv.summary as unknown as ReconcileSummary;
    const view = this.taxView(inv);
    return numifyDecimals({
      ...this.publicShape(inv),
      chequeNumber: summary?.chequeNumber ?? null,
      // The summary view (cards + breakup) — everything the in-app "View" needs
      // WITHOUT the parcel-level detail.
      totals: view.totals,
      taxBreakdown: view.taxBreakdown ?? null,
      adjustment: view.adjustment,
      summary,
      lines: inv.lines as unknown as ReconciledLine[],
    });
  }

  /**
   * Delete an uploaded statement. Wrong file, wrong courier, a bad parse, or a
   * duplicate the tenant no longer wants in their history.
   *
   * An APPLIED statement owns settlement stamps on its parcels, so deleting it
   * un-settles them (`courier_settled_at` + `courier_invoice_id` cleared) and the
   * COD goes back to Receivable — otherwise the money would be marked collected
   * with no statement backing it. Delivery promotions are NOT reverted: the
   * courier did deliver those parcels, and that fact outlives the paperwork.
   *
   * A rollup owns no shipment rows, so deleting one only drops the summary.
   */
  async deleteInvoice(companyId: number, invoiceId: number) {
    const inv = await this.prisma.courierInvoice.findFirst({
      where: { id: invoiceId, company_id: companyId },
      select: { id: true, status: true, invoice_number: true, is_rollup: true, summary: true },
    });
    if (!inv) throw new NotFoundException('Invoice not found.');
    if (inv.status === 'applying') {
      throw new BadRequestException(
        "This statement is still being applied — wait for it to finish, then delete it.",
      );
    }
    // Once apply marked orders PAID in Shopify, deleting the statement would
    // leave those parcels neither settled nor receivable (their outstanding is
    // already 0). Refuse, and say why.
    const markedPaid = Number(
      ((inv.summary as unknown as ReconcileSummary | null)?.progress?.markedPaid) ?? 0,
    );
    if (!inv.is_rollup && inv.status === 'applied' && markedPaid > 0) {
      throw new BadRequestException(
        `This statement already marked ${markedPaid} order${markedPaid === 1 ? '' : 's'} paid in Shopify, so it can't be deleted. ` +
          'Use an adjustment to correct its total instead.',
      );
    }

    // Release the parcels this statement settled before the row goes away (the
    // shipments.courier_invoice_id FK would block the delete anyway).
    const released = await this.prisma.shipment.updateMany({
      where: { company_id: companyId, courier_invoice_id: inv.id },
      data: { courier_invoice_id: null, courier_settled_at: null },
    });

    await this.prisma.courierInvoice.delete({ where: { id: inv.id } });
    this.logger.log(
      `Deleted courier statement ${inv.invoice_number ?? inv.id} (company ${companyId}); ` +
        `un-settled ${released.count} shipment(s).`,
    );
    return { deleted: true, unsettled: released.count, isRollup: inv.is_rollup };
  }

  async listInvoices(companyId: number) {
    const rows = await this.prisma.courierInvoice.findMany({
      where: { company_id: companyId },
      orderBy: { created_at: 'desc' },
      take: 100,
    });
    const posterIds = [
      ...new Set(rows.map((r) => r.erp_posted_by_user_id).filter((x): x is number => x != null)),
    ];
    const posters = posterIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: posterIds }, company_id: companyId },
          select: { id: true, name: true },
        })
      : [];
    const posterName = new Map(posters.map((u) => [u.id, u.name]));
    return numifyDecimals(
      rows.map((r) => ({
        ...this.publicShape(r),
        erpPostedBy: r.erp_posted_by_user_id ? posterName.get(r.erp_posted_by_user_id) ?? null : null,
      })),
    );
  }

  /** Mark/unmark a statement as posted into the tenant's ERP/accounting system. */
  async setErpPosted(companyId: number, id: number, posted: boolean, userId?: number) {
    const inv = await this.prisma.courierInvoice.findFirst({
      where: { id, company_id: companyId },
      select: { id: true },
    });
    if (!inv) throw new NotFoundException('Statement not found.');
    await this.prisma.courierInvoice.update({
      where: { id },
      data: posted
        ? { erp_posted_at: new Date(), erp_posted_by_user_id: userId ?? null }
        : { erp_posted_at: null, erp_posted_by_user_id: null },
    });
    return { ok: true, posted };
  }

  private publicShape(inv: {
    id: number;
    courier_type: CourierType;
    invoice_number: string | null;
    report_date: Date | null;
    currency: string | null;
    source_file_url: string | null;
    pdf_url: string | null;
    status: string;
    total_rows: number;
    paid_rows: number;
    cod_collected: Prisma.Decimal | null;
    deductions: Prisma.Decimal | null;
    net_payable: Prisma.Decimal | null;
    applied_at: Date | null;
    erp_posted_at?: Date | null;
    erp_posted_by_user_id?: number | null;
    created_at: Date;
    is_rollup?: boolean;
    period?: string | null;
    source_invoice_ids?: unknown;
  }) {
    return {
      id: inv.id,
      courierType: inv.courier_type,
      courierName: COURIER_DISPLAY_NAME[inv.courier_type],
      invoiceNumber: inv.invoice_number,
      reportDate: inv.report_date,
      currency: inv.currency,
      sourceFileUrl: inv.source_file_url,
      pdfUrl: inv.pdf_url,
      status: inv.status,
      totalRows: inv.total_rows,
      paidRows: inv.paid_rows,
      codCollected: inv.cod_collected,
      deductions: inv.deductions,
      netPayable: inv.net_payable,
      appliedAt: inv.applied_at,
      erpPostedAt: inv.erp_posted_at ?? null,
      erpPostedByUserId: inv.erp_posted_by_user_id ?? null,
      createdAt: inv.created_at,
      isRollup: !!inv.is_rollup,
      period: inv.period ?? null,
      sourceInvoiceIds: Array.isArray(inv.source_invoice_ids)
        ? (inv.source_invoice_ids as number[])
        : [],
    };
  }

  /** Absolute media path → the served /storage/media/... web path. */
  private toWebPath(diskPath: string): string {
    const rel = diskPath.split(/storage[\\/]media[\\/]/)[1];
    return rel ? `/storage/media/${rel.replace(/\\/g, '/')}` : '';
  }
}
