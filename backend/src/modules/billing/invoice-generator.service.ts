import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AiMeteringService } from '../ai/ai-metering.service';
import { FxService } from '../growth/services/fx.service';
import { formatMoney } from '../../common/utils/money';
import {
  aiChargeInPlanCurrency,
  round2,
  shouldRaiseInvoice,
} from './billing-math';

const CYCLE_DAYS = 30;
const DUE_DAYS = 7;
const DAY_MS = 86_400_000;

/**
 * Activation-anchored billing. Each company is billed in fixed 30-day
 * cycles counted from `companies.activated_at` (set once on the FIRST
 * super-admin activation, never moved on reactivation). Cycle 0 starts
 * on the activation instant, so the first invoice is raised immediately
 * on activation (prepaid), then one every 30 days.
 *
 * Idempotent: the per-cycle `invoice_number` is unique
 * (`INV-{companyId}-{cycleStartYYYYMMDD}`) so a company already invoiced
 * for the current cycle is skipped. The cron is safe to run daily.
 */
@Injectable()
export class InvoiceGeneratorService {
  private readonly logger = new Logger(InvoiceGeneratorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiMetering: AiMeteringService,
    private readonly fx: FxService,
  ) {}

  /** Zero-based cycle index for `now` relative to the activation anchor. */
  static cycleIndex(activatedAt: Date, now: Date): number {
    const elapsed = now.getTime() - activatedAt.getTime();
    if (elapsed < 0) return -1;
    return Math.floor(elapsed / (CYCLE_DAYS * DAY_MS));
  }

  static cycleStart(activatedAt: Date, index: number): Date {
    return new Date(activatedAt.getTime() + index * CYCLE_DAYS * DAY_MS);
  }

  static invoiceNumber(companyId: number, cycleStart: Date): string {
    const ymd = cycleStart.toISOString().slice(0, 10).replace(/-/g, '');
    return `INV-${companyId}-${ymd}`;
  }

  /**
   * Raise any due-but-missing invoice for every active company.
   * `now` is injectable for tests.
   */
  async generateDueInvoices(now: Date = new Date()): Promise<{
    created: number;
    skipped: number;
  }> {
    const companies = await this.prisma.company.findMany({
      where: { activation_status: 'active', activated_at: { not: null } },
      include: { subscription: true },
    });

    let created = 0;
    let skipped = 0;

    for (const company of companies) {
      const activatedAt = company.activated_at!;
      const index = InvoiceGeneratorService.cycleIndex(activatedAt, now);
      if (index < 0) {
        skipped++;
        continue;
      }
      const cycleStart = InvoiceGeneratorService.cycleStart(
        activatedAt,
        index,
      );
      const invoiceNumber = InvoiceGeneratorService.invoiceNumber(
        company.id,
        cycleStart,
      );

      const existing = await this.prisma.invoice.findUnique({
        where: { invoice_number: invoiceNumber },
      });
      if (existing) {
        skipped++;
        continue;
      }

      const sub = company.subscription;
      const dueDate = new Date(now.getTime() + DUE_DAYS * DAY_MS);
      const period = cycleStart.toISOString().slice(0, 7);

      // Post-paid AI usage (arrears): bill the PREVIOUS cycle's metered AI
      // cost (raw provider cost x markup) on this cycle's invoice. Cycle 0
      // has no prior window, so no AI line. Best-effort — a metering read
      // failure must not block plan invoicing.
      let aiBilledCents = 0;
      let aiCostMicros = 0;
      let genBilledCents = 0;
      let genCostMicros = 0;
      if (index > 0) {
        try {
          const prevStart = InvoiceGeneratorService.cycleStart(
            activatedAt,
            index - 1,
          );
          aiCostMicros = await this.aiMetering.sumCostMicros(
            company.id,
            prevStart,
            cycleStart,
          );
          aiBilledCents = await this.aiMetering.billedCentsFor(aiCostMicros);
          // Growth Lab creative generation (HeyGen / Higgsfield / ElevenLabs /
          // AI images / ad-library data) - CodesApp's keys, resold with the
          // same markup as AI usage.
          const gen = await this.prisma.glGenUsage.aggregate({
            where: { company_id: company.id, created_at: { gte: prevStart, lt: cycleStart } },
            _sum: { cost_micros: true },
          });
          genCostMicros = Number(gen._sum.cost_micros ?? 0);
          genBilledCents = genCostMicros > 0 ? await this.aiMetering.billedCentsFor(genCostMicros) : 0;
        } catch (e) {
          this.logger.warn(
            `AI arrears calc failed for company ${company.id}: ${
              e instanceof Error ? e.message : String(e)
            }`,
          );
        }
      }

      // Multi-Store overage: bill each connected store/number BEYOND the plan's
      // allowance (override ?? plan) as a recurring per-cycle line. Best-effort —
      // a count failure must not block plan invoicing.
      let extraStores = 0;
      let extraNumbers = 0;
      let overageAmount = new Prisma.Decimal(0);
      try {
        const [storeCount, numberCount] = await Promise.all([
          this.prisma.shopifyStore.count({
            where: { company_id: company.id, status: 'active' },
          }),
          this.prisma.whatsAppNumber.count({
            where: { company_id: company.id, status: 'active' },
          }),
        ]);
        const storeLimit =
          company.shopify_store_limit_override ?? sub.shopify_store_limit ?? 1;
        const numberLimit =
          company.whatsapp_number_limit_override ?? sub.whatsapp_number_limit ?? 1;
        extraStores = Math.max(0, storeCount - storeLimit);
        extraNumbers = Math.max(0, numberCount - numberLimit);
        overageAmount = new Prisma.Decimal(sub.extra_store_price)
          .times(extraStores)
          .plus(new Prisma.Decimal(sub.extra_number_price).times(extraNumbers));
      } catch (e) {
        this.logger.warn(
          `Overage calc failed for company ${company.id}: ${
            e instanceof Error ? e.message : String(e)
          }`,
        );
      }

      // Everything on the invoice is in the PLAN's currency. AI is metered in
      // USD cents → converted at today's rate (snapshotted below).
      const currency = (sub.currency || 'PKR').toUpperCase();
      let fxRate = 1;
      if ((aiBilledCents > 0 || genBilledCents > 0) && currency !== 'USD') {
        try {
          fxRate = await this.fx.rate('USD', currency, now.toISOString().slice(0, 10));
        } catch {
          fxRate = 1;
        }
      }
      const aiAmount = aiChargeInPlanCurrency(aiBilledCents, fxRate);
      const genAmount = aiChargeInPlanCurrency(genBilledCents, fxRate);
      // One-time setup fee goes on the first (cycle 0) invoice — it was
      // advertised on pricing cards but never charged.
      const setupFee = index === 0 ? round2(Number(sub.setup_fee ?? 0)) : 0;

      let amount = new Prisma.Decimal(sub.monthly_price);
      if (aiAmount > 0) amount = amount.plus(aiAmount);
      if (genAmount > 0) amount = amount.plus(genAmount);
      if (setupFee > 0) amount = amount.plus(setupFee);
      if (overageAmount.greaterThan(0)) amount = amount.plus(overageAmount);

      // Nothing owed (free plan, no AI/overage) → no invoice. A 0 invoice used
      // to go overdue and auto-suspend the tenant (see ERRORS.md).
      if (!shouldRaiseInvoice(amount.toNumber())) {
        skipped++;
        continue;
      }

      const aiDescr = aiAmount > 0 ? ` + AI usage ${formatMoney(aiAmount, currency)}` : '';
      const genDescr = genAmount > 0 ? ` + creative generation ${formatMoney(genAmount, currency)}` : '';
      const setupDescr = setupFee > 0 ? ` + setup fee ${formatMoney(setupFee, currency)}` : '';
      const overageParts: string[] = [];
      if (extraStores > 0)
        overageParts.push(
          `${extraStores} extra store${extraStores > 1 ? 's' : ''}`,
        );
      if (extraNumbers > 0)
        overageParts.push(
          `${extraNumbers} extra number${extraNumbers > 1 ? 's' : ''}`,
        );
      const overageDescr = overageParts.length
        ? ` + ${overageParts.join(' + ')}`
        : '';

      try {
        await this.prisma.invoice.create({
          data: {
            company_id: company.id,
            amount,
            status: 'pending',
            due_date: dueDate,
            invoice_number: invoiceNumber,
            period,
            description: `${sub.plan_name} plan — cycle starting ${cycleStart
              .toISOString()
              .slice(0, 10)}${setupDescr}${aiDescr}${genDescr}${overageDescr}`,
            plan_snapshot: {
              plan_name: sub.plan_name,
              currency,
              monthly_price: sub.monthly_price.toString(),
              setup_fee: setupFee > 0 ? setupFee.toFixed(2) : undefined,
              contact_limit: sub.contact_limit,
              template_limit: sub.template_limit,
              user_limit: sub.user_limit,
              cycle_index: index,
              cycle_start: cycleStart.toISOString(),
              extra_stores: extraStores || undefined,
              extra_numbers: extraNumbers || undefined,
              extra_charges: overageAmount.greaterThan(0)
                ? {
                    stores: extraStores,
                    store_unit_price: sub.extra_store_price.toString(),
                    numbers: extraNumbers,
                    number_unit_price: sub.extra_number_price.toString(),
                    total: overageAmount.toString(),
                  }
                : undefined,
              ai_usage: aiBilledCents
                ? {
                    cost_micros: aiCostMicros,
                    billed_cents: aiBilledCents, // USD cents (metering unit)
                    amount: aiAmount.toFixed(2), // in `currency`
                    currency,
                    fx_rate: fxRate,
                    window_start: InvoiceGeneratorService.cycleStart(
                      activatedAt,
                      index - 1,
                    ).toISOString(),
                    window_end: cycleStart.toISOString(),
                  }
                : null,
              creative_usage: genBilledCents
                ? { cost_micros: genCostMicros, billed_cents: genBilledCents, amount: genAmount.toFixed(2), currency, fx_rate: fxRate }
                : undefined,
            } as Prisma.InputJsonValue,
          },
        });
        created++;
      } catch (err) {
        // Unique-constraint race (idx_invoices_number) → another run
        // already created it. Treat as skipped, not an error.
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          skipped++;
          continue;
        }
        this.logger.warn(
          `Invoice generation failed for company ${company.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    return { created, skipped };
  }
}
