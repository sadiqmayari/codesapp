import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as fs from 'fs';
import { runsBackground } from '../../../common/utils/process-role';
import { PrismaService } from '../../../prisma/prisma.service';
import { MediaService } from '../../../common/services/media.service';
import { JobQueueService } from '../../../common/services/job-queue.service';
import { numifyDecimals } from '../../../common/utils/decimal';
import { mediaWebPathToDisk } from '../../../common/utils/media-path';
import { ShopifyService } from '../../integrations/shopify/shopify.service';
import { PayfastSettlementParser } from './payfast-settlement.parser';
import { attachRefunds, batchesByRail, batchesFromSummary } from './payfast-batches';
import { buildPayfastStatementPdf } from './payfast-statement-pdf.util';
import {
  ParsedPayfast,
  PayfastBatch,
  PayfastReconcileSummary,
  ReconciledPayfastTxn,
} from './payfast-settlement.types';

export const PAYFAST_APPLY_QUEUE = 'payfast-settlement-apply';
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const UNMATCHED_SAMPLE_CAP = 50;

interface ApplyJob {
  companyId: number;
  settlementId: number;
  userId?: number;
}

/**
 * Upload → reconcile → apply a PayFast settlement. The prepaid/online twin of
 * CourierInvoiceService. Uploading only PARSES + resolves orders + PREVIEWS
 * (no order is touched); a separate apply stamps each matched order's gateway
 * payout reconciled in a background job, then emits the consolidated statement.
 */
@Injectable()
export class PayfastSettlementService implements OnModuleInit {
  private readonly logger = new Logger(PayfastSettlementService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly jobQueue: JobQueueService,
    private readonly parser: PayfastSettlementParser,
    private readonly shopify: ShopifyService,
  ) {}

  onModuleInit(): void {
    this.jobQueue.registerWorker(
      PAYFAST_APPLY_QUEUE,
      (p) => this.processApplyJob(p as unknown as ApplyJob),
      1,
      900,
    );
    this.logger.log('Registered payfast-settlement-apply worker (concurrency=1, lease=900s)');
    // Reset a settlement left in 'applying' by a crashed apply (see the courier
    // statement reaper): 45 minutes with no progress write = dead job.
    if (runsBackground()) {
      setInterval(() => {
        this.prisma.paymentSettlement
          .updateMany({
            where: { status: 'applying', updated_at: { lt: new Date(Date.now() - 45 * 60_000) } },
            data: { status: 'parsed' },
          })
          .then((r) => {
            if (r.count) this.logger.warn(`Reset ${r.count} PayFast settlement(s) stuck in 'applying'.`);
          })
          .catch(() => undefined);
      }, 10 * 60_000).unref();
    }
  }

  // ── Phase 1: upload + preview (no order writes) ─────────────────────────
  async uploadAndPreview(
    companyId: number,
    files: Array<{ buffer?: Buffer; mimetype?: string; originalname?: string; size?: number }>,
    userId?: number,
  ) {
    const clean = (files ?? []).filter((f): f is { buffer: Buffer; originalname?: string } => !!f?.buffer?.length);
    if (!clean.length) throw new BadRequestException('No file was uploaded.');
    for (const f of clean) {
      if (f.buffer.length > MAX_UPLOAD_BYTES) {
        throw new BadRequestException('A file is larger than the 10MB limit.');
      }
      const name = (f.originalname ?? '').toLowerCase();
      if (!name.endsWith('.csv')) {
        throw new BadRequestException('Upload the PayFast exports as CSV (.csv) files.');
      }
    }

    const parsed = this.parser.parse(clean);

    // Dedup: a settlement covering the same period is replaced while unapplied,
    // and refused once applied (its orders are already reconciled).
    const existing = await this.prisma.paymentSettlement.findFirst({
      where: {
        company_id: companyId,
        gateway: 'payfast',
        period_start: parsed.periodStart ? new Date(parsed.periodStart) : null,
        period_end: parsed.periodEnd ? new Date(parsed.periodEnd) : null,
      },
      select: { id: true, status: true, applied_at: true },
    });
    if (existing?.status === 'applied') {
      throw new BadRequestException(
        `A PayFast settlement for ${parsed.periodStart} → ${parsed.periodEnd} was already applied. ` +
          `Open it from the settlement history instead of re-uploading.`,
      );
    }
    if (existing?.status === 'applying') {
      throw new BadRequestException('This settlement is being applied right now. Wait for it to finish before uploading it again.');
    }
    if (existing) {
      await this.prisma.paymentSettlement
        .deleteMany({ where: { id: existing.id, status: { notIn: ['applied', 'applying'] } } })
        .catch(() => undefined);
    }

    const { batches, summary } = await this.reconcile(companyId, parsed);

    // Archive both uploaded files.
    let txnUrl: string | null = null;
    let summaryUrl: string | null = null;
    for (const f of clean) {
      const rows = safeHeader(f.buffer);
      const url = this.saveCsv(f.buffer, companyId);
      if (rows.includes('order_id')) txnUrl = url;
      else summaryUrl = url;
    }

    const settlement = await this.prisma.paymentSettlement.create({
      data: {
        company_id: companyId,
        gateway: 'payfast',
        merchant_id: parsed.merchantId,
        period_start: parsed.periodStart ? new Date(parsed.periodStart) : null,
        period_end: parsed.periodEnd ? new Date(parsed.periodEnd) : null,
        currency: parsed.currency,
        source_txn_url: txnUrl,
        source_summary_url: summaryUrl,
        status: 'parsed',
        total_txns: parsed.totals.txns,
        matched_txns: summary.matchedTxns,
        gross: new Prisma.Decimal(summary.grandGross.toFixed(2)),
        fees: new Prisma.Decimal(summary.grandFees.toFixed(2)),
        wht_st: new Prisma.Decimal(summary.grandWhtSt.toFixed(2)),
        received: new Prisma.Decimal(summary.grandReceived.toFixed(2)),
        batches: batches as unknown as Prisma.InputJsonValue,
        summary: summary as unknown as Prisma.InputJsonValue,
        created_by_user_id: userId,
      },
    });

    return numifyDecimals({ ...this.publicShape(settlement), batches, summary });
  }

  /**
   * Resolve every transaction to a Shopify order via `gateway_payment_ref`, then
   * group transactions into payout batches (settlement date + rail). Where a
   * summary file was uploaded, each batch is cross-checked and labelled with the
   * real settlement bank.
   */
  private async reconcile(
    companyId: number,
    parsed: ParsedPayfast,
  ): Promise<{ batches: PayfastBatch[]; summary: PayfastReconcileSummary }> {
    const refunds = parsed.refunds ?? [];
    const refs = [...new Set([...parsed.txns, ...refunds].map((t) => t.paymentId))];
    // Only surface courier invoice numbers when the tenant has invoice-import on.
    const showInvoice = !!(
      await this.prisma.company.findUnique({
        where: { id: companyId },
        select: { invoice_import_enabled: true },
      })
    )?.invoice_import_enabled;

    let map = await this.loadRefMap(companyId, refs, showInvoice);
    // Any unresolved refs → backfill the gateway ref for orders created around
    // this settlement window (payments happen a few days before settlement),
    // then re-query. Bounded + best-effort.
    if (refs.some((r) => !map.has(r)) && parsed.periodStart) {
      const since = shiftDays(parsed.periodStart, -12);
      const until = shiftDays(parsed.periodEnd ?? parsed.periodStart, 2);
      try {
        await this.shopify.backfillGatewayPaymentRefs(companyId, {
          sinceISO: since,
          untilISO: until,
        });
        map = await this.loadRefMap(companyId, refs, showInvoice);
      } catch (e) {
        this.logger.warn(
          `PayFast backfill failed (company ${companyId}): ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }

    const recon: ReconciledPayfastTxn[] = parsed.txns.map((t) => {
      const hit = map.get(t.paymentId);
      return {
        ...t,
        orderName: hit?.orderName ?? null,
        orderGid: hit?.orderGid ?? null,
        courierInvoiceNumber: hit?.courierInvoiceNumber ?? null,
        // Was this order ALREADY reconciled — by an earlier statement (at upload
        // time this settlement doesn't exist yet, so any stamp is a prior one)?
        alreadyReconciled: !!hit?.reconciledAt,
        reconciledSettlementId: hit?.reconciledSettlementId ?? null,
        actualWht: 0, // set per batch in makeBatch once WHT-applicability is known
      };
    });

    // When the settlement SUMMARY was uploaded, reproduce PayFast's EXACT payout
    // batches (one per summary row) by partitioning each day's transactions to
    // match its rows' count + amount — so a day PayFast split into 2+ lots on the
    // same bank shows as 2+ settlements, not one. Without a summary, fall back to
    // grouping by (settlement date + rail).
    const { batches, repeatedPayouts } = parsed.summaryRows.length
      ? batchesFromSummary(recon, parsed.summaryRows)
      : { batches: batchesByRail(recon), repeatedPayouts: [] };

    // Refund rows of the transaction file → shown inside the payout PayFast took
    // them from (display only: they are never reconciled or marked paid).
    attachRefunds(
      batches,
      refunds.map((t) => {
        const hit = map.get(t.paymentId);
        return {
          ...t,
          orderName: hit?.orderName ?? null,
          orderGid: hit?.orderGid ?? null,
          courierInvoiceNumber: hit?.courierInvoiceNumber ?? null,
          actualWht: 0,
        };
      }),
      parsed.summaryRows.length > 0,
    );

    // Newest settlement first.
    batches.sort((a, b) => (b.settlementDate ?? '').localeCompare(a.settlementDate ?? ''));

    const matched = recon.filter((t) => t.orderGid);
    const dupes = matched.filter((t) => t.alreadyReconciled);
    const summary: PayfastReconcileSummary = {
      totalTxns: recon.length,
      matchedTxns: matched.length,
      unmatchedTxns: recon.length - matched.length,
      unmatchedSamples: recon
        .filter((t) => !t.orderGid)
        .slice(0, UNMATCHED_SAMPLE_CAP)
        .map((t) => ({ paymentId: t.paymentId, amount: t.amount, issuer: t.issuer })),
      // Matched orders that an EARLIER statement already reconciled (overlap /
      // re-upload). Apply is guarded so these are not double-stamped, but surface
      // them so the totals-overlap is visible.
      alreadyReconciledTxns: dupes.length,
      alreadyReconciledSamples: dupes
        .slice(0, UNMATCHED_SAMPLE_CAP)
        .map((t) => ({ paymentId: t.paymentId, amount: t.amount, orderName: t.orderName ?? '' })),
      batches: batches.length,
      // Grands derived from the batches: WHT is the ACTUAL withholding read from
      // the summary (0 on non-withholding batches), and received is the true net.
      grandGross: round2(batches.reduce((s, b) => s + b.gross, 0)),
      grandFees: round2(batches.reduce((s, b) => s + b.fees, 0)),
      grandMdr: parsed.totals.mdr,
      grandGst: parsed.totals.gst,
      grandWhtSt: round2(batches.reduce((s, b) => s + b.whtSt, 0)),
      grandReceived: round2(batches.reduce((s, b) => s + b.received, 0)),
      grandAdjustments: round2(batches.reduce((s, b) => s + (b.adjustments ?? 0), 0)),
      refundTxns: refunds.length,
      repeatedPayouts,
    };

    return { batches, summary };
  }

  private async loadRefMap(
    companyId: number,
    refs: string[],
    showInvoice = false,
  ): Promise<
    Map<
      string,
      {
        orderName: string;
        orderGid: string;
        courierInvoiceNumber: string | null;
        reconciledAt: Date | null;
        reconciledSettlementId: number | null;
      }
    >
  > {
    const map = new Map<
      string,
      {
        orderName: string;
        orderGid: string;
        courierInvoiceNumber: string | null;
        reconciledAt: Date | null;
        reconciledSettlementId: number | null;
      }
    >();
    if (!refs.length) return map;
    // Chunk the IN() so a huge file doesn't blow the query.
    for (let i = 0; i < refs.length; i += 500) {
      const chunk = refs.slice(i, i + 500);
      const rows = await this.prisma.shopifyOrder.findMany({
        where: { company_id: companyId, gateway_payment_ref: { in: chunk } },
        select: {
          order_name: true,
          shopify_order_gid: true,
          gateway_payment_ref: true,
          courier_invoice_number: true,
          gateway_reconciled_at: true,
          payment_settlement_id: true,
        },
      });
      for (const r of rows) {
        if (r.gateway_payment_ref && !map.has(r.gateway_payment_ref)) {
          map.set(r.gateway_payment_ref, {
            orderName: r.order_name ?? r.shopify_order_gid.split('/').pop() ?? '',
            orderGid: r.shopify_order_gid,
            courierInvoiceNumber: showInvoice ? r.courier_invoice_number ?? null : null,
            reconciledAt: r.gateway_reconciled_at ?? null,
            reconciledSettlementId: r.payment_settlement_id ?? null,
          });
        }
      }
    }
    return map;
  }

  // ── Phase 2: apply ──────────────────────────────────────────────────────
  async applySettlement(companyId: number, settlementId: number, userId?: number) {
    const s = await this.prisma.paymentSettlement.findFirst({
      where: { id: settlementId, company_id: companyId },
    });
    if (!s) throw new NotFoundException('Settlement not found.');
    if (s.status === 'applied') throw new BadRequestException('This settlement has already been applied.');
    if (s.status === 'applying') throw new BadRequestException('This settlement is already being applied.');

    const summary = (s.summary as unknown as PayfastReconcileSummary) ?? null;
    const total = summary?.matchedTxns ?? 0;
    const claim = await this.prisma.paymentSettlement.updateMany({
      where: { id: s.id, company_id: companyId, status: { notIn: ['applied', 'applying'] } },
      data: { status: 'applying' },
    });
    if (claim.count !== 1) throw new BadRequestException('This settlement is already being applied.');
    await this.prisma.paymentSettlement.update({
      where: { id: s.id },
      data: {
        status: 'applying',
        summary: {
          ...(summary ?? {}),
          progress: { processed: 0, total, reconciled: 0, markedPaid: 0, failed: 0, finished: false, errors: [] },
        } as unknown as Prisma.InputJsonValue,
      },
    });
    await this.jobQueue.enqueue(
      PAYFAST_APPLY_QUEUE,
      { companyId, settlementId: s.id, userId } satisfies ApplyJob,
      { maxAttempts: 1, dedupKey: `payfast-apply:${s.id}` },
    );
    return { started: true, settlementId: s.id, total };
  }

  private async processApplyJob(job: ApplyJob): Promise<void> {
    const s = await this.prisma.paymentSettlement.findFirst({
      where: { id: job.settlementId, company_id: job.companyId },
    });
    if (!s) return;
    const batches = (s.batches as unknown as PayfastBatch[]) ?? [];
    const summary = (s.summary as unknown as PayfastReconcileSummary) ?? ({} as PayfastReconcileSummary);
    const matched = batches.flatMap((b) => b.txns).filter((t) => t.orderGid);

    let processed = 0;
    let reconciled = 0;
    let markedPaid = 0;
    let failed = 0;
    const errors: string[] = [];

    const flush = async (finished = false) => {
      await this.prisma.paymentSettlement
        .update({
          where: { id: s.id },
          data: {
            summary: {
              ...summary,
              progress: { processed, total: matched.length, reconciled, markedPaid, failed, finished, errors: errors.slice(0, 20) },
            } as unknown as Prisma.InputJsonValue,
          },
        })
        .catch(() => undefined);
    };

    // Bounded-concurrency apply (mirrors CourierInvoiceService). This job is
    // mostly DB-bound — a prepaid PayFast order is already PAID at checkout, so
    // the Shopify markOrderPaid call only fires in the rare outstanding-balance
    // case — but a small pool still shortens a large settlement and the rare
    // mark-paid batch. markOrderPaid goes through the (now rate-limit-aware)
    // shopifyGraphql, so no extra throttle handling is needed here. JS is single-
    // threaded, so the shared counters are mutated safely between awaits.
    const APPLY_CONCURRENCY = 4;
    let cursor = 0;
    const runNext = async (): Promise<void> => {
      for (;;) {
        const idx = cursor++;
        if (idx >= matched.length) return;
        const t = matched[idx];
        try {
          // Stamp the gateway payout reconciled + link the settlement. Guarded so
          // a re-apply is a no-op (only stamps orders not already reconciled).
          const res = await this.prisma.shopifyOrder.updateMany({
            where: {
              company_id: job.companyId,
              shopify_order_gid: t.orderGid!,
              gateway_reconciled_at: null,
            },
            data: { gateway_reconciled_at: new Date(), payment_settlement_id: s.id },
          });
          if (res.count) reconciled++;

          // A prepaid PayFast order is normally already PAID at checkout; only mark
          // paid if Shopify still shows an outstanding balance (rare).
          const order = await this.prisma.shopifyOrder.findFirst({
            where: { company_id: job.companyId, shopify_order_gid: t.orderGid! },
            select: { financial_status: true, total_outstanding: true },
          });
          const outstanding = order?.total_outstanding != null ? Number(order.total_outstanding) : 0;
          const fin = (order?.financial_status ?? '').toUpperCase();
          const alreadyPaid = fin === 'PAID';
          // Only when THIS PayFast payment covers what is still owed. An advance
          // paid by card on a partial-payment order leaves a COD balance the
          // courier collects — marking the whole order paid would erase it.
          const coversBalance = Number(t.amount ?? 0) >= outstanding - 1;
          if (outstanding > 0 && !alreadyPaid && fin !== 'PARTIALLY_PAID' && coversBalance) {
            const paidRes = await this.shopify.markOrderPaid(job.companyId, t.orderGid!);
            if (paidRes.ok) markedPaid++;
            else if (paidRes.error && errors.length < 20) errors.push(`${t.orderName}: mark-paid — ${paidRes.error}`);
          }
        } catch (err) {
          failed++;
          if (errors.length < 20) errors.push(`${t.orderName ?? t.paymentId}: ${err instanceof Error ? err.message : String(err)}`);
        }
        processed++;
        if (processed % 40 === 0) await flush();
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(APPLY_CONCURRENCY, matched.length) }, () => runNext()),
    );

    let pdfUrl: string | null = null;
    try {
      pdfUrl = await this.generatePdf(job.companyId, s.id);
    } catch (err) {
      this.logger.warn(`PayFast statement PDF failed (settlement ${s.id}): ${err instanceof Error ? err.message : String(err)}`);
    }

    await this.prisma.paymentSettlement
      .update({
        where: { id: s.id },
        data: {
          status: 'applied',
          applied_at: new Date(),
          pdf_url: pdfUrl ?? undefined,
          summary: {
            ...summary,
            progress: { processed, total: matched.length, reconciled, markedPaid, failed, finished: true, errors: errors.slice(0, 20) },
          } as unknown as Prisma.InputJsonValue,
        },
      })
      .catch(() => undefined);

    this.logger.log(
      `PayFast settlement ${s.id} applied (company ${job.companyId}): reconciled=${reconciled} markedPaid=${markedPaid} failed=${failed} of ${matched.length}`,
    );
  }

  /**
   * Lightweight apply-progress read for the UI poll: status + progress counters
   * only, NOT the full `batches` array (which `getSettlement` returns and re-
   * serialises on every call). The modal polls this while a settlement applies.
   */
  async getApplyProgress(companyId: number, settlementId: number) {
    const s = await this.prisma.paymentSettlement.findFirst({
      where: { id: settlementId, company_id: companyId },
      select: { id: true, status: true, summary: true, pdf_url: true },
    });
    if (!s) throw new NotFoundException('Settlement not found.');
    const summary = (s.summary as unknown as PayfastReconcileSummary) ?? null;
    return {
      id: s.id,
      status: s.status,
      pdfUrl: s.pdf_url,
      progress: summary?.progress ?? null,
    };
  }

  // ── PDF ─────────────────────────────────────────────────────────────────
  async generatePdf(companyId: number, settlementId: number): Promise<string> {
    const s = await this.prisma.paymentSettlement.findFirst({
      where: { id: settlementId, company_id: companyId },
    });
    if (!s) throw new NotFoundException('Settlement not found.');
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { company_name: true, address: true, logo_url: true, timezone: true },
    });
    const batches = await this.withLiveInvoiceNumbers(
      companyId,
      (s.batches as unknown as PayfastBatch[]) ?? [],
    );
    const summary = (s.summary as unknown as PayfastReconcileSummary) ?? ({} as PayfastReconcileSummary);

    const pdf = await buildPayfastStatementPdf({
      companyName: company?.company_name || 'PayFast Settlement',
      companyAddress: company?.address ?? null,
      logo: this.loadLogo(company?.logo_url ?? null),
      merchantId: s.merchant_id,
      periodLabel: this.periodLabel(s.period_start, s.period_end, company?.timezone),
      generatedLabel: this.fmtDate(new Date(), company?.timezone),
      currency: s.currency || 'PKR',
      grand: {
        txns: s.total_txns,
        matched: s.matched_txns,
        gross: Number(s.gross ?? 0),
        fees: Number(s.fees ?? 0),
        mdr: summary.grandMdr ?? Number(s.fees ?? 0),
        gst: summary.grandGst ?? 0,
        whtSt: Number(s.wht_st ?? 0),
        received: Number(s.received ?? 0),
        adjustments: summary.grandAdjustments ?? 0,
      },
      batches,
      unmatched: summary.unmatchedSamples ?? [],
    });

    const saved = this.media.saveBuffer(pdf, 'application/pdf', companyId);
    const url = this.toWebPath(saved.path);
    if (!url) throw new BadRequestException('Failed to build the statement PDF.');
    await this.prisma.paymentSettlement.update({ where: { id: s.id }, data: { pdf_url: url } }).catch(() => undefined);
    return url;
  }

  // ── Reads ─────────────────────────────────────────────────────────────────
  async getSettlement(companyId: number, settlementId: number) {
    const s = await this.prisma.paymentSettlement.findFirst({
      where: { id: settlementId, company_id: companyId },
    });
    if (!s) throw new NotFoundException('Settlement not found.');
    return numifyDecimals({
      ...this.publicShape(s),
      batches: await this.withLiveInvoiceNumbers(
        companyId,
        (s.batches as unknown as PayfastBatch[]) ?? [],
      ),
      summary: s.summary as unknown as PayfastReconcileSummary,
    });
  }

  /**
   * Courier invoice numbers used to be snapshotted into `batches` at upload
   * time, so a statement uploaded BEFORE the invoice file was imported (or
   * before invoice-import was switched on) showed "—" forever. Resolve them
   * live from the order mirror at read/PDF time instead. Stored value is only
   * a fallback; tenants without invoice-import see none (unchanged rule).
   */
  private async withLiveInvoiceNumbers(
    companyId: number,
    batches: PayfastBatch[],
  ): Promise<PayfastBatch[]> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { invoice_import_enabled: true },
    });
    if (!company?.invoice_import_enabled) {
      return batches.map((b) => ({
        ...b,
        txns: b.txns.map((t) => ({ ...t, courierInvoiceNumber: null })),
        refunds: (b.refunds ?? []).map((t) => ({ ...t, courierInvoiceNumber: null })),
      }));
    }
    const gids = [
      ...new Set(batches.flatMap((b) => b.txns.map((t) => t.orderGid)).filter((g): g is string => !!g)),
    ];
    const live = new Map<string, string | null>();
    for (let i = 0; i < gids.length; i += 500) {
      const rows = await this.prisma.shopifyOrder.findMany({
        where: { company_id: companyId, shopify_order_gid: { in: gids.slice(i, i + 500) } },
        select: { shopify_order_gid: true, courier_invoice_number: true },
      });
      for (const r of rows) live.set(r.shopify_order_gid, r.courier_invoice_number ?? null);
    }
    return batches.map((b) => ({
      ...b,
      txns: b.txns.map((t) => ({
        ...t,
        courierInvoiceNumber:
          (t.orderGid ? live.get(t.orderGid) : null) ?? t.courierInvoiceNumber ?? null,
      })),
    }));
  }

  /**
   * Manually link an UNMATCHED transaction to an order by order number. Needed
   * when a payment was retried: PayFast settles under one attempt's id while the
   * order's captured `gateway_payment_ref` is a different attempt's id, so the
   * automatic join skips it. This repoints the order's ref at the settled payment
   * id (so it matches now and in future), patches the stored batch txn + summary,
   * and — if the settlement is already applied — stamps the order reconciled now.
   */
  async matchTxnToOrder(
    companyId: number,
    settlementId: number,
    paymentId: string,
    orderNumber: string,
  ) {
    const s = await this.prisma.paymentSettlement.findFirst({
      where: { id: settlementId, company_id: companyId },
    });
    if (!s) throw new NotFoundException('Settlement not found.');
    if (s.status === 'applying') {
      throw new BadRequestException('This settlement is still being applied — try again once it finishes.');
    }
    const ref = (paymentId ?? '').trim();
    const name = (orderNumber ?? '').trim().replace(/^#/, '');
    if (!ref || !name) throw new BadRequestException('Both the transaction and an order number are required.');

    const order = await this.prisma.shopifyOrder.findFirst({
      where: { company_id: companyId, OR: [{ order_name: `#${name}` }, { order_name: name }] },
      select: { shopify_order_gid: true, order_name: true },
    });
    if (!order) throw new NotFoundException(`Order #${name} was not found.`);

    const batches = (s.batches as unknown as PayfastBatch[]) ?? [];
    let found = false;
    for (const b of batches) {
      for (const t of b.txns) {
        if (t.paymentId === ref) {
          t.orderGid = order.shopify_order_gid;
          t.orderName = order.order_name;
          found = true;
        }
      }
    }
    if (!found) throw new BadRequestException('That transaction is not part of this settlement.');

    // Point the order's gateway ref at the settled payment id so it matches here
    // and on any future upload of the same transaction.
    await this.prisma.shopifyOrder.updateMany({
      where: { company_id: companyId, shopify_order_gid: order.shopify_order_gid },
      data: { gateway_payment_ref: ref },
    });

    const summary = (s.summary as unknown as PayfastReconcileSummary) ?? ({} as PayfastReconcileSummary);
    const allTxns = batches.flatMap((b) => b.txns);
    summary.matchedTxns = allTxns.filter((t) => t.orderGid).length;
    summary.unmatchedTxns = allTxns.length - summary.matchedTxns;
    summary.unmatchedSamples = (summary.unmatchedSamples ?? []).filter((u) => u.paymentId !== ref);

    // Already applied → stamp this order reconciled now (guarded, so a re-run no-ops).
    let reconciled = false;
    if (s.status === 'applied') {
      const r = await this.prisma.shopifyOrder.updateMany({
        where: {
          company_id: companyId,
          shopify_order_gid: order.shopify_order_gid,
          gateway_reconciled_at: null,
        },
        data: { gateway_reconciled_at: new Date(), payment_settlement_id: s.id },
      });
      reconciled = r.count > 0;
    }

    await this.prisma.paymentSettlement.update({
      where: { id: s.id },
      data: {
        batches: batches as unknown as Prisma.InputJsonValue,
        summary: summary as unknown as Prisma.InputJsonValue,
        matched_txns: summary.matchedTxns,
      },
    });
    this.logger.log(
      `PayFast settlement ${s.id} (company ${companyId}): manually matched ${ref} → ${order.order_name}` +
        `${reconciled ? ' (stamped reconciled)' : ''}.`,
    );
    return { matched: true, orderName: order.order_name, reconciled, status: s.status };
  }

  /**
   * Delete a settlement statement (mirrors courier-invoice delete). Releases the
   * orders it reconciled — clears `gateway_reconciled_at` + `payment_settlement_id`
   * so their prepaid payout goes back to unreconciled — then removes the row.
   * Does NOT reverse any Shopify mark-paid (prepaid orders are paid at checkout;
   * a mark-paid here is rare and lives on Shopify's side, same as courier delete).
   */
  async deleteSettlement(companyId: number, settlementId: number) {
    const s = await this.prisma.paymentSettlement.findFirst({
      where: { id: settlementId, company_id: companyId },
      select: { id: true, status: true },
    });
    if (!s) throw new NotFoundException('Settlement not found.');
    if (s.status === 'applying') {
      throw new BadRequestException(
        'This settlement is still being applied — wait for it to finish, then delete it.',
      );
    }
    const released = await this.prisma.shopifyOrder.updateMany({
      where: { company_id: companyId, payment_settlement_id: s.id },
      data: { gateway_reconciled_at: null, payment_settlement_id: null },
    });
    await this.prisma.paymentSettlement.delete({ where: { id: s.id } });
    this.logger.log(
      `Deleted PayFast settlement ${s.id} (company ${companyId}); un-reconciled ${released.count} order(s).`,
    );
    return { deleted: true, unsettled: released.count };
  }

  async listSettlements(companyId: number) {
    const rows = await this.prisma.paymentSettlement.findMany({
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

  /** Mark/unmark a PayFast statement as posted into the tenant's ERP. */
  async setErpPosted(companyId: number, id: number, posted: boolean, userId?: number) {
    const s = await this.prisma.paymentSettlement.findFirst({
      where: { id, company_id: companyId },
      select: { id: true },
    });
    if (!s) throw new NotFoundException('Statement not found.');
    await this.prisma.paymentSettlement.update({
      where: { id },
      data: posted
        ? { erp_posted_at: new Date(), erp_posted_by_user_id: userId ?? null }
        : { erp_posted_at: null, erp_posted_by_user_id: null },
    });
    return { ok: true, posted };
  }

  private publicShape(s: {
    id: number;
    gateway: string;
    merchant_id: string | null;
    period_start: Date | null;
    period_end: Date | null;
    currency: string | null;
    source_txn_url: string | null;
    source_summary_url: string | null;
    pdf_url: string | null;
    status: string;
    total_txns: number;
    matched_txns: number;
    gross: Prisma.Decimal | null;
    fees: Prisma.Decimal | null;
    wht_st: Prisma.Decimal | null;
    received: Prisma.Decimal | null;
    applied_at: Date | null;
    erp_posted_at?: Date | null;
    erp_posted_by_user_id?: number | null;
    created_at: Date;
  }) {
    return {
      id: s.id,
      gateway: s.gateway,
      merchantId: s.merchant_id,
      periodStart: s.period_start,
      periodEnd: s.period_end,
      currency: s.currency,
      sourceTxnUrl: s.source_txn_url,
      sourceSummaryUrl: s.source_summary_url,
      pdfUrl: s.pdf_url,
      status: s.status,
      totalTxns: s.total_txns,
      matchedTxns: s.matched_txns,
      gross: s.gross,
      fees: s.fees,
      whtSt: s.wht_st,
      received: s.received,
      appliedAt: s.applied_at,
      erpPostedAt: s.erp_posted_at ?? null,
      erpPostedByUserId: s.erp_posted_by_user_id ?? null,
      createdAt: s.created_at,
    };
  }

  private saveCsv(buffer: Buffer, companyId: number): string {
    const saved = this.media.saveBuffer(buffer, 'text/csv', companyId);
    return this.toWebPath(saved.path);
  }

  private toWebPath(diskPath: string): string {
    const rel = diskPath.split(/storage[\\/]media[\\/]/)[1];
    return rel ? `/storage/media/${rel.replace(/\\/g, '/')}` : '';
  }

  private loadLogo(webPath: string | null): { bytes: Buffer; mime: string } | null {
    if (!webPath || !/\.(jpe?g|png)$/i.test(webPath)) return null;
    const disk = mediaWebPathToDisk(webPath);
    if (!disk) return null;
    try {
      return { bytes: fs.readFileSync(disk), mime: /\.png$/i.test(webPath) ? 'image/png' : 'image/jpeg' };
    } catch {
      return null;
    }
  }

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

  private periodLabel(start: Date | null, end: Date | null, tz?: string | null): string {
    if (!start && !end) return '';
    const a = start ? this.fmtDate(start, tz) : '?';
    const b = end ? this.fmtDate(end, tz) : '?';
    return `${a} → ${b}`;
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function shiftDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function safeHeader(buffer: Buffer): string[] {
  const firstLine = buffer.toString('utf8').split(/\r?\n/)[0] ?? '';
  return firstLine.split(',').map((h) => h.replace(/^\uFEFF/, '').trim().toLowerCase());
}
