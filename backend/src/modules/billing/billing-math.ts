/**
 * Pure billing rules (Plans audit, Nov-2026) — unit-tested in billing-math.spec.ts.
 */

/** Round to 2 decimals (money). */
export function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

/**
 * AI usage is metered in USD cents (provider cost × markup). Plans bill in
 * their own currency, so convert at the invoice-day rate (USD → plan currency).
 */
export function aiChargeInPlanCurrency(billedCentsUsd: number, usdToPlanRate: number): number {
  if (!billedCentsUsd || billedCentsUsd <= 0) return 0;
  const rate = usdToPlanRate > 0 ? usdToPlanRate : 1;
  return round2((billedCentsUsd / 100) * rate);
}

/**
 * An invoice is raised only when something is owed. A Rs 0 plan with no
 * overage/AI used to get a 0 invoice that went "overdue" and auto-suspended
 * the tenant 10 days after activation.
 */
export function shouldRaiseInvoice(total: number): boolean {
  return round2(total) > 0;
}

/** The ONLY invoices that may mark a company overdue / suspend it. */
export function countsTowardSuspension(amount: number | string | null | undefined): boolean {
  return round2(Number(amount ?? 0)) > 0;
}
