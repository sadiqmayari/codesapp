/**
 * Role discount limit — the ONE calculator (pure, unit-tested in
 * discount-limit.spec.ts). Line values come from the STORE's live variant
 * prices (`prices`), never from a price the browser sent: catalogue lines carry
 * no price, which used to turn every fixed-amount discount into 0%.
 */

type Disc = { type: 'percentage' | 'fixed_amount' | string; value: number } | null | undefined;

export interface DiscountLine {
  variantId?: string | null;
  quantity: number;
  /** Custom (non-catalogue) line price. */
  price?: number | null;
  /** Abandoned-cart quoted unit price (a discount unless the order came from a cart). */
  lockUnitPrice?: number | null;
  discount?: Disc;
}

/** Highest manual discount % on a new order (per line, or order-level). */
export function manualDiscountPct(
  dto: { lineItems?: DiscountLine[]; orderDiscount?: Disc; source?: string | null },
  prices: Map<string, number>,
): number {
  let pct = 0;
  let gross = 0;
  let off = 0;
  const fromCart = dto.source === 'abandoned_cart';
  for (const li of dto.lineItems ?? []) {
    const qty = Math.max(0, Number(li.quantity) || 0);
    const unit = li.variantId ? prices.get(li.variantId) ?? li.price ?? 0 : li.price ?? 0;
    const line = unit * qty;
    gross += line;
    // A price lock below the store price IS a discount, except on a recovered
    // abandoned cart (that was the shopper's real cart price).
    if (!fromCart && li.lockUnitPrice != null && unit > 0 && li.lockUnitPrice < unit) {
      const lockOff = (unit - li.lockUnitPrice) * qty;
      off += lockOff;
      pct = Math.max(pct, ((unit - li.lockUnitPrice) / unit) * 100);
    }
    const d = li.discount;
    if (!d || !(d.value > 0)) continue;
    if (d.type === 'percentage') {
      pct = Math.max(pct, d.value);
      off += (line * d.value) / 100;
    } else {
      off += d.value;
      if (line > 0) pct = Math.max(pct, (d.value / line) * 100);
      else pct = Math.max(pct, 100); // a fixed discount on a line we can't price
    }
  }
  const od = dto.orderDiscount;
  if (od && od.value > 0) {
    if (od.type === 'percentage') pct = Math.max(pct, od.value);
    else off += od.value;
  }
  if (gross > 0) pct = Math.max(pct, (off / gross) * 100);
  return Math.min(pct, 100);
}

/** Highest discount % in an order-items edit (`discountAmount` = absolute per line). */
export function editDiscountPct(
  lines: Array<{ variantId?: string | null; quantity: number; discountAmount?: number | null; unitPrice?: number }>,
  prices: Map<string, number>,
): number {
  let pct = 0;
  let gross = 0;
  let off = 0;
  for (const l of lines) {
    const qty = Math.max(0, Number(l.quantity) || 0);
    const unit = l.unitPrice ?? (l.variantId ? prices.get(l.variantId) ?? 0 : 0);
    const line = unit * qty;
    gross += line;
    const amt = Number(l.discountAmount ?? 0);
    if (!(amt > 0)) continue;
    off += amt;
    if (line > 0) pct = Math.max(pct, (amt / line) * 100);
    else if (qty > 0) pct = Math.max(pct, 100);
  }
  if (gross > 0) pct = Math.max(pct, (off / gross) * 100);
  return Math.min(pct, 100);
}
