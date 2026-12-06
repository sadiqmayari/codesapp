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
import { buildPayfastStatementPdf } from './payfast-statement-pdf.util';
import {
  ParsedPayfast,
  PayfastBatch,
  PayfastReconcileSummary,
  PayfastSummaryRow,
  ReconciledPayfastTxn,
} from './payfast-settlement.types';

export const PAYFAST_APPLY_QUEUE = 'payfast-settlement-apply';
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const UNMATCHED_SAMPLE_CAP = 50;
const CARD_ISSUER = /visa|master|amex|card|debit|credit/i;
/** Schemes whose payout lot can't be told from the issuer name — e.g. PayFast
 *  settles UNIONPAY with the wallet/bank lot (HMB), not with the card lot. The
 *  summary split tries both lots for these before giving up. */
const AMBIGUOUS_ISSUER = /union|paypak|amex/i;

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
    const batches = parsed.summaryRows.length
      ? batchesFromSummary(recon, parsed.summaryRows)
      : batchesByRail(recon);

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

// ── Batching ────────────────────────────────────────────────────────────────

function railOf(issuer: string): 'card' | 'wallet' {
  return CARD_ISSUER.test(issuer) ? 'card' : 'wallet';
}

function makeBatch(
  date: string | null,
  bank: string,
  txns: ReconciledPayfastTxn[],
  summaryMatched: boolean | null,
  batchWht = 0,
  adjustments = 0,
): PayfastBatch {
  const cardCount = txns.filter((t) => railOf(t.issuer) === 'card').length;
  // WHT applies to this batch only when the summary says so (batchWht > 0).
  // Each order's share is its file WHT scaled to the payout's REAL WHT (PayFast
  // rounds some lots to whole rupees), residual on the last order — so the order
  // rows always add up to the payout.
  const rawWht = txns.reduce((s, t) => s + t.whtSt, 0);
  let acc = 0;
  for (const t of txns) {
    t.actualWht = batchWht > 0 && rawWht > 0 ? round2((t.whtSt * batchWht) / rawWht) : 0;
    acc += t.actualWht;
  }
  if (batchWht > 0 && rawWht > 0 && txns.length) {
    const last = txns[txns.length - 1];
    last.actualWht = round2(last.actualWht + batchWht - acc);
  }
  const merchantSum = txns.reduce((s, t) => s + t.merchantAmount, 0);
  return {
    settlementDate: date,
    bank,
    rail: cardCount >= txns.length / 2 ? 'card' : 'wallet',
    count: txns.length,
    gross: round2(txns.reduce((s, t) => s + t.amount, 0)),
    fees: round2(txns.reduce((s, t) => s + t.fee, 0)),
    whtSt: round2(batchWht),
    adjustments: round2(adjustments),
    refunds: [],
    received: round2(merchantSum - batchWht - adjustments),
    summaryMatched,
    txns,
  };
}

/**
 * Put each refund row into the payout it was deducted from. With a summary file
 * the deduction amount comes from its Refund/Adj column: the refund goes to that
 * day's deducting payout (one → all of the day's refunds; several → match by
 * amount, else the largest). Without a summary, the refund is deducted from the
 * day's largest payout using its own merchant amount. A refund on a day whose
 * summary shows no deduction is left out (PayFast didn't take it from this
 * statement's payouts).
 */
function attachRefunds(
  batches: PayfastBatch[],
  refunds: ReconciledPayfastTxn[],
  hasSummary: boolean,
): void {
  for (const r of refunds) {
    const day = batches.filter((b) => b.settlementDate === r.settlementDate);
    if (!day.length) continue;
    const deducting = day.filter((b) => (b.adjustments ?? 0) > 0);
    let target: PayfastBatch | undefined;
    if (deducting.length) {
      target =
        (deducting.length === 1 ? deducting[0] : undefined) ??
        deducting.find((b) => Math.abs((b.adjustments ?? 0) - r.merchantAmount) < 0.5) ??
        [...deducting].sort((a, b) => (b.adjustments ?? 0) - (a.adjustments ?? 0))[0];
    } else if (!hasSummary) {
      target = [...day].sort((a, b) => b.count - a.count)[0];
      target.adjustments = round2((target.adjustments ?? 0) + r.merchantAmount);
      target.received = round2(target.received - r.merchantAmount);
    }
    if (target) (target.refunds ??= []).push(r);
  }
}

/** Fallback grouping (no summary uploaded): (settlement date + rail). */
function batchesByRail(recon: ReconciledPayfastTxn[]): PayfastBatch[] {
  const groups = new Map<string, ReconciledPayfastTxn[]>();
  for (const t of recon) {
    const key = `${t.settlementDate ?? 'unknown'}|${railOf(t.issuer)}`;
    const g = groups.get(key);
    if (g) g.push(t);
    else groups.set(key, [t]);
  }
  return [...groups.entries()].map(([key, txns]) =>
    makeBatch(txns[0].settlementDate, key.endsWith('card') ? 'Cards' : 'Wallets / Bank', txns, null),
  );
}

/**
 * Reproduce PayFast's exact payout batches from the summary: one batch per
 * summary row, its transactions the subset of that day's transactions whose
 * count + amount match the row. The largest-count row of each day takes the
 * remainder, so only the smaller lots need a bounded subset search.
 */
function batchesFromSummary(
  recon: ReconciledPayfastTxn[],
  summaryRows: PayfastSummaryRow[],
): PayfastBatch[] {
  const byDate = new Map<string, ReconciledPayfastTxn[]>();
  for (const t of recon) {
    const d = t.settlementDate ?? 'unknown';
    const g = byDate.get(d);
    if (g) g.push(t);
    else byDate.set(d, [t]);
  }
  const sumByDate = new Map<string, PayfastSummaryRow[]>();
  for (const s of summaryRows) {
    const d = s.settlementDate ?? 'unknown';
    const g = sumByDate.get(d);
    if (g) g.push(s);
    else sumByDate.set(d, [s]);
  }

  const out: PayfastBatch[] = [];
  for (const [date, txns] of byDate) {
    const rows = sumByDate.get(date) ?? [];
    const assigned = rows.length ? assignDate(txns, rows) : null;
    if (assigned) out.push(...assigned);
    // No summary rows for this day, or the split couldn't be resolved → the
    // day still reconciles as (date + rail) lots so nothing is dropped.
    else out.push(...railBatchesForDate(txns, rows));
  }
  return out;
}

/**
 * Last-resort lots for a day the summary split couldn't reproduce: (date + rail).
 * Still applies the day's withholding + refunds when the summary shows them
 * (approximate: file WHT per order; adjustments on the biggest lot) instead of
 * silently overstating net. Marked unmatched so the preview flags it.
 */
function railBatchesForDate(
  txns: ReconciledPayfastTxn[],
  rows: PayfastSummaryRow[] = [],
): PayfastBatch[] {
  const dayHasWht = rows.some((r) => r.whtSt > 0);
  const dayAdj = round2(rows.reduce((s, r) => s + (r.adjustments ?? 0), 0));
  const lots = [
    { label: 'Cards', txns: txns.filter((t) => railOf(t.issuer) === 'card') },
    { label: 'Wallets / Bank', txns: txns.filter((t) => railOf(t.issuer) === 'wallet') },
  ].filter((l) => l.txns.length);
  let biggest = 0;
  lots.forEach((l, i) => {
    if (l.txns.length > lots[biggest].txns.length) biggest = i;
  });
  return lots.map((l, i) =>
    makeBatch(
      l.txns[0].settlementDate,
      l.label,
      l.txns,
      rows.length ? false : null,
      dayHasWht ? round2(l.txns.reduce((s, t) => s + t.whtSt, 0)) : 0,
      i === biggest ? dayAdj : 0,
    ),
  );
}

/**
 * Partition one day's transactions to match its summary rows. Splits by RAIL
 * first (cards settle to one bank, wallets/RAAST to another), assigns the day's
 * summary rows to each rail group by count+amount, then splits a rail group that
 * covers 2+ rows via a small subset search. This keeps every subset search tiny
 * (a rail group, not the whole day). Null on failure → caller falls back.
 */
function assignDate(
  txns: ReconciledPayfastTxn[],
  rows: PayfastSummaryRow[],
): PayfastBatch[] | null {
  const first = assignDateWith(txns, rows, new Set());
  if (first) return first;
  // The rail split didn't line up: an ambiguous-scheme payment (UNIONPAY…) may
  // have settled with the other lot. Try moving those across (few per day).
  const amb = txns.filter((t) => AMBIGUOUS_ISSUER.test(t.issuer)).slice(0, 6);
  for (let mask = 1; mask < 1 << amb.length; mask++) {
    const flipped = new Set(amb.filter((_, i) => mask & (1 << i)));
    const res = assignDateWith(txns, rows, flipped);
    if (res) return res;
  }
  return null;
}

function assignDateWith(
  txns: ReconciledPayfastTxn[],
  rows: PayfastSummaryRow[],
  flipped: Set<ReconciledPayfastTxn>,
): PayfastBatch[] | null {
  const lotOf = (t: ReconciledPayfastTxn) => {
    const r = railOf(t.issuer);
    return flipped.has(t) ? (r === 'card' ? 'wallet' : 'card') : r;
  };
  const railGroups = [
    txns.filter((t) => lotOf(t) === 'card'),
    txns.filter((t) => lotOf(t) === 'wallet'),
  ].filter((g) => g.length);

  let unassigned = [...rows];
  const result: PayfastBatch[] = [];
  for (const g of railGroups) {
    const gCount = g.length;
    const gSum = round2(g.reduce((s, t) => s + t.amount, 0));
    const rowSet = pickRowSubset(unassigned, gCount, gSum, 1.5);
    if (!rowSet) return null; // rail split doesn't line up with the summary
    unassigned = unassigned.filter((r) => !rowSet.includes(r));
    const sub = splitGroup(g, rowSet);
    if (!sub) return null;
    result.push(...sub);
  }
  if (unassigned.length) return null; // some summary row had no rail group
  return result;
}

/** Split one rail group's transactions into its (already-matched) summary rows. */
function splitGroup(
  txns: ReconciledPayfastTxn[],
  rows: PayfastSummaryRow[],
): PayfastBatch[] | null {
  if (rows.length === 1) {
    const matched =
      txns.length === rows[0].count &&
      Math.abs(round2(txns.reduce((s, t) => s + t.amount, 0)) - rows[0].gross) < 1.5;
    return [
      makeBatch(rows[0].settlementDate, rows[0].bank, txns, matched, rows[0].whtSt, rows[0].adjustments ?? 0),
    ];
  }
  // Peel the smaller-count lots via subset search; the largest takes the rest.
  const sorted = [...rows].sort((a, b) => a.count - b.count);
  const pool = txns.map((t) => ({ t, used: false }));
  const res: PayfastBatch[] = [];
  for (let r = 0; r < sorted.length - 1; r++) {
    const row = sorted[r];
    const avail = pool.filter((p) => !p.used);
    // Prefer a merchant-accurate split; if the row's merchant total can't be
    // satisfied (unreliable/missing), fall back to gross-only so we never lose a
    // match we'd have made before — worst case is the old, gross-only behaviour.
    // The summary's Merchant Amount is AFTER refunds; add them back so it compares
    // with the payments' own merchant amounts.
    const merchant = row.merchant > 0 ? round2(row.merchant + (row.adjustments ?? 0)) : 0;
    const list = avail.map((p) => p.t);
    // Exact first (card lots carry paisa-exact totals), then the rounded
    // tolerance (wallet lots are rounded to whole rupees), then gross-only.
    const pick =
      pickTxnSubsetExact(list, row.count, row.gross, merchant) ??
      pickTxnSubset(list, row.count, row.gross, merchant, 0.01, 0.05) ??
      pickTxnSubset(list, row.count, row.gross, merchant, 1.0) ??
      (merchant > 0 ? pickTxnSubset(list, row.count, row.gross, 0, 1.0) : null);
    if (!pick) return null;
    const chosen = pick.map((i) => avail[i]);
    chosen.forEach((c) => (c.used = true));
    res.push(
      makeBatch(row.settlementDate, row.bank, chosen.map((c) => c.t), true, row.whtSt, row.adjustments ?? 0),
    );
  }
  const rest = pool.filter((p) => !p.used).map((p) => p.t);
  const last = sorted[sorted.length - 1];
  const matched =
    rest.length === last.count &&
    Math.abs(round2(rest.reduce((s, t) => s + t.amount, 0)) - last.gross) < 1.0;
  res.push(makeBatch(last.settlementDate, last.bank, rest, matched, last.whtSt, last.adjustments ?? 0));
  return res;
}

/**
 * Choose the subset of summary `rows` whose counts sum to `targetCount` and
 * grosses sum to `targetGross` (± `tol`). Rows-per-day are few, so brute-force
 * over subsets is fine. Returns the chosen rows or null.
 */
function pickRowSubset(
  rows: PayfastSummaryRow[],
  targetCount: number,
  targetGross: number,
  tol: number,
): PayfastSummaryRow[] | null {
  const n = rows.length;
  if (n === 0 || n > 20) return null;
  for (let mask = 1; mask < 1 << n; mask++) {
    let c = 0;
    let g = 0;
    const picked: PayfastSummaryRow[] = [];
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        c += rows[i].count;
        g += rows[i].gross;
        picked.push(rows[i]);
      }
    }
    if (c === targetCount && Math.abs(g - targetGross) <= tol) return picked;
  }
  return null;
}

/**
 * Choose exactly `k` transactions whose GROSS sums to `gross` and — when the
 * summary row carries a Merchant Amount — whose MERCHANT amounts also sum to
 * `merchant` (± tol). Matching gross alone is ambiguous: many orders share the
 * same gross (e.g. several 4499s) but were paid over different rails (RAAST QR /
 * EasyPaisa / RAAST RTP) whose MDR differs, so a gross-only pick can grab the
 * wrong specific orders and misstate a batch's net while the day total still
 * balances. The merchant sum disambiguates. Sorted-desc DFS with gross
 * reachability pruning + a node budget so a pathological day can't hang; returns
 * the chosen indices (into `txns`) or null. Falls back to gross-only when the
 * row has no merchant total (`merchant <= 0`).
 */
function pickTxnSubset(
  txns: ReconciledPayfastTxn[],
  k: number,
  gross: number,
  merchant: number,
  tol: number,
  merchantTol?: number,
): number[] | null {
  const n = txns.length;
  if (k < 0 || k > n) return null;
  const mTol = merchantTol ?? Math.max(tol, 1.5); // merchant totals are rounded in the summary
  const merchantOk = (rm: number) => merchant <= 0 || Math.abs(rm) <= mTol;
  if (k === 0) return Math.abs(gross) <= tol && merchantOk(merchant) ? [] : null;
  const idx = txns.map((_, i) => i).sort((x, y) => txns[y].amount - txns[x].amount);
  const g = idx.map((i) => txns[i].amount);
  const m = idx.map((i) => txns[i].merchantAmount);
  let budget = 500000;
  const chosen: number[] = [];
  const dfs = (start: number, need: number, rg: number, rm: number): boolean => {
    if (budget-- <= 0) return false;
    if (need === 0) return Math.abs(rg) <= tol && merchantOk(rm);
    if (need > n - start) return false;
    let maxReach = 0;
    for (let i = 0; i < need; i++) maxReach += g[start + i];
    if (maxReach < rg - tol) return false;
    let minReach = 0;
    for (let i = 0; i < need; i++) minReach += g[n - 1 - i];
    if (minReach > rg + tol) return false;
    chosen.push(idx[start]);
    if (dfs(start + 1, need - 1, rg - g[start], rm - m[start])) return true;
    chosen.pop();
    return dfs(start + 1, need, rg, rm);
  };
  return dfs(0, k, gross, merchant) ? [...chosen] : null;
}

/**
 * Exact split by dynamic programming over (count, gross in paisa): finds `k`
 * transactions whose gross equals the summary row EXACTLY and whose merchant
 * total is within ±5 paisa (the summary rounds per payout, the file per order).
 * The DFS below is fast but gives up on busy days with many equal amounts (e.g.
 * 17 of 57 card payments, several identical 4,499s) and then picks a split that
 * is Rs 0.50 off; this finds the true one. State-capped so a pathological day
 * falls through to the DFS instead of eating memory. Returns indices or null.
 */
function pickTxnSubsetExact(
  txns: ReconciledPayfastTxn[],
  k: number,
  gross: number,
  merchant: number,
): number[] | null {
  const n = txns.length;
  if (k <= 0 || k > n || n > 400) return null;
  const target = Math.round(gross * 100);
  const mTarget = merchant > 0 ? Math.round(merchant * 100) : null;
  // Largest first, so "can this still reach the target?" bounds are tight.
  const order = txns.map((_, i) => i).sort((a, b) => txns[b].amount - txns[a].amount);
  const g = order.map((i) => Math.round(txns[i].amount * 100));
  const m = order.map((i) => Math.round(txns[i].merchantAmount * 100));
  // suffix bounds: maxNext[i][r] / minNext[i][r] = biggest / smallest sum of r items from i on
  const maxFrom = (i: number, r: number) => {
    let s2 = 0;
    for (let j = i; j < i + r; j++) s2 += g[j];
    return s2;
  };
  const minFrom = (i: number, r: number) => {
    let s2 = 0;
    for (let j = n - r; j < n; j++) s2 += g[j];
    return s2;
  };
  const MAX_STATES = 1_200_000;
  const PER_CELL = 120; // distinct merchant sums kept per (count, gross)
  type Node = { i: number; parent: Node | null };
  // layer[c]: gross -> (merchant -> path node)
  const layers: Array<Map<number, Map<number, Node | null>>> = Array.from({ length: k + 1 }, () => new Map());
  layers[0].set(0, new Map([[0, null]]));
  let states = 1;
  for (let i = 0; i < n; i++) {
    for (let c = Math.min(k - 1, i); c >= 0; c--) {
      const from = layers[c];
      if (!from.size) continue;
      const to = layers[c + 1];
      for (const [s, cell] of from) {
        const ns = s + g[i];
        if (ns > target) continue;
        const need = k - c - 1; // items still to pick after this one
        if (need > n - i - 1) continue;
        if (need > 0 && (ns + maxFrom(i + 1, need) < target || ns + minFrom(i + 1, need) > target)) continue;
        if (need === 0 && ns !== target) continue;
        let toCell = to.get(ns);
        if (!toCell) {
          toCell = new Map();
          to.set(ns, toCell);
        }
        for (const [ms, node] of cell) {
          if (toCell.size >= PER_CELL) break;
          const nm = ms + m[i];
          if (toCell.has(nm)) continue;
          toCell.set(nm, { i, parent: node });
          if (++states > MAX_STATES) return null;
        }
      }
    }
  }
  const final = layers[k].get(target);
  if (!final) return null;
  let best: Node | null | undefined;
  let bestDiff = Infinity;
  for (const [ms, node] of final) {
    const diff = mTarget == null ? 0 : Math.abs(ms - mTarget);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = node;
    }
  }
  if (best === undefined || bestDiff > 5) return null;
  const out: number[] = [];
  for (let p: Node | null = best ?? null; p; p = p.parent) out.push(order[p.i]);
  return out.length === k ? out : null;
}
