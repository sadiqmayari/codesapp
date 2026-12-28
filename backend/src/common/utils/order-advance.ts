import { Prisma, PrismaClient } from '@prisma/client';

/**
 * Advance (partial-payment) orders — the ONE rule.
 *
 * A customer paid part of an order up front (bank / JazzCash). Shopify only
 * records that payment on Shopify Plus (`orderCreateManualPayment` with an
 * amount), so on every other plan Shopify keeps showing the full amount due.
 * CodesApp therefore keeps the advance on its own order row
 * (`shopify_orders.advance_amount`) and the mirror's `total_outstanding`
 * (= what the COD courier must collect) is capped at `total − advance`.
 *
 *   collect = max(0, min(shopifyOutstanding, total − advance))
 *
 * `min` makes it correct whether or not Shopify knows about the advance:
 *   - Basic store, Shopify says 7,498 due, advance 2,000 → 5,498
 *   - Plus store, Shopify already says 5,498 due          → 5,498
 *   - order fully paid in Shopify (0 due)                 → 0
 * and it is IDEMPOTENT (applying it twice changes nothing), so every mirror
 * writer can simply re-apply it after writing Shopify's raw number.
 */
export function codToCollect(
  outstanding: number | null | undefined,
  total: number | null | undefined,
  advance: number | null | undefined,
): number | null {
  if (outstanding == null || !Number.isFinite(Number(outstanding))) return outstanding ?? null;
  const o = Number(outstanding);
  const a = Number(advance ?? 0);
  if (!(a > 0) || total == null || !Number.isFinite(Number(total))) return round2(o);
  return round2(Math.max(0, Math.min(o, Number(total) - a)));
}

/** True when an order carries a CodesApp-recorded advance. */
export function hasAdvance(advance: unknown): boolean {
  return Number(advance ?? 0) > 0;
}

/**
 * Shopify tag that marks an advance order ("💰 Advance Rs 2000").
 * NO thousands separator: Shopify splits tags on commas, so "Rs 3,500"
 * became two tags ("💰 Advance Rs 3" + "500").
 */
export const ADVANCE_TAG_PREFIX = '💰 Advance';

export function advanceTag(amount: number, currency?: string | null): string {
  return `${ADVANCE_TAG_PREFIX} ${moneyText(amount, currency, false)}`;
}

/**
 * Tags the old comma format left in Shopify for this amount (≥ 1,000 only):
 * the head ("💰 Advance Rs 3") and the tail pieces ("500"). Used to clean up
 * when the advance is changed.
 */
export function legacyAdvanceTags(amount: number, currency?: string | null): string[] {
  const old = `${ADVANCE_TAG_PREFIX} ${moneyText(amount, currency, true)}`;
  if (!old.includes(',')) return [];
  return old.split(',').map((s) => s.trim()).filter(Boolean);
}

/** Is this one of our advance tags (any amount)? */
export function isAdvanceTag(tag: string): boolean {
  return tag.trim().startsWith(ADVANCE_TAG_PREFIX);
}

/** Line written into the Shopify order note. */
export function advanceNoteLine(
  amount: number,
  collect: number | null,
  currency?: string | null,
): string {
  const tail = collect != null ? ` Courier collects ${moneyText(collect, currency)}.` : '';
  return `Advance ${moneyText(amount, currency)} received (CodesApp).${tail}`;
}

/**
 * Re-apply the advance cap to one mirror row, in SQL, after a writer stored
 * Shopify's raw outstanding. Idempotent + best-effort (never throws).
 */
export async function applyAdvanceToMirror(
  prisma: PrismaClient | Prisma.TransactionClient,
  companyId: number,
  orderGid: string,
): Promise<void> {
  try {
    await prisma.$executeRaw`
      UPDATE shopify_orders
         SET total_outstanding = ROUND(GREATEST(0, LEAST(total_outstanding, total_price - advance_amount)), 2)
       WHERE company_id = ${companyId}
         AND shopify_order_gid = ${orderGid}
         AND advance_amount > 0
         AND total_price IS NOT NULL
         AND total_outstanding IS NOT NULL
         AND total_outstanding > GREATEST(0, total_price - advance_amount) + 0.004`;
  } catch {
    /* best-effort */
  }
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function moneyText(amount: number, currency?: string | null, grouping = true): string {
  const cur = (currency || 'PKR').toUpperCase();
  const sym = cur === 'PKR' ? 'Rs' : cur;
  const n = Number(amount);
  const s = Number.isInteger(n)
    ? n.toLocaleString('en-US', { useGrouping: grouping })
    : n.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
        useGrouping: grouping,
      });
  return `${sym} ${s}`;
}
