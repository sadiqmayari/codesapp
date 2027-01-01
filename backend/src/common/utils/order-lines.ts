/**
 * The ONE rule for "how many units of this line does the order hold NOW".
 *
 * After a Shopify order edit (or a refund/return), a line's `quantity` stays at
 * the ORIGINALLY ordered amount — a removed line still reports quantity 2 with
 * currentQuantity 0, a reduced line keeps its original quantity. Every writer of
 * the local order mirror (webhook, import/reconcile, post-edit refresh, booking)
 * must use the CURRENT quantity and drop removed lines, or an edited order
 * silently reverts to its pre-edit items and the courier slip ships the old cart.
 *
 * Shapes accepted: GraphQL (`currentQuantity`), REST (`current_quantity`), and
 * already-mirrored rows (`quantity` only).
 */
export interface QtyLine {
  quantity?: unknown;
  currentQuantity?: unknown;
  current_quantity?: unknown;
}

/** Units the order holds now (0 = removed). Missing everything → 1 (legacy rows). */
export function effectiveQty(line: QtyLine | null | undefined): number {
  if (!line) return 0;
  const cur = line.currentQuantity ?? line.current_quantity;
  if (cur != null && cur !== '') {
    const n = Number(cur);
    return Number.isFinite(n) ? Math.max(0, n) : 0;
  }
  if (line.quantity == null || line.quantity === '') return 1;
  const q = Number(line.quantity);
  return Number.isFinite(q) ? Math.max(0, q) : 0;
}

/** Units originally ordered on a line (ignores current quantity). */
export function orderedQty(line: QtyLine | null | undefined): number {
  if (!line) return 0;
  if (line.quantity == null || line.quantity === '') return 1;
  const q = Number(line.quantity);
  return Number.isFinite(q) ? Math.max(0, q) : 0;
}

/**
 * Shopify's `discountAllocations` also cover units that were REMOVED from the
 * line (4 ordered, 1 taken out: still the discount of 4). This is the part that
 * belongs to the `qty` units counted now. Never sum allocations without it.
 *
 * A plain share is only right while every unit has the same discount: removed
 * units keep their OLD discount when it is changed later. So pass the line's
 * `originalUnitPriceSet` + `discountedUnitPriceAfterAllDiscountsSet` when known;
 * they describe the units still there.
 */
export function discountOnUnits(
  line: (QtyLine & { originalUnitPriceSet?: unknown; discountedUnitPriceAfterAllDiscountsSet?: unknown }) | null | undefined,
  allocated: number,
  qty: number,
): number {
  const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const ordered = orderedQty(line);
  if (ordered <= qty) return r2(allocated);
  if (!(qty > 0)) return 0;
  const amount = (m: unknown): number => parseFloat((m as { shopMoney?: { amount?: string } } | null)?.shopMoney?.amount ?? '');
  const off = amount(line?.originalUnitPriceSet) - amount(line?.discountedUnitPriceAfterAllDiscountsSet);
  return r2(Number.isFinite(off) ? Math.max(0, off) * qty : (allocated * qty) / ordered);
}

/**
 * The lines to mirror, each with the quantity to store.
 *
 * Normally = the lines still on the order at their CURRENT quantity (removed
 * lines dropped). But when EVERY line is at current 0 the order was cancelled /
 * fully refunded (an RTO receipt cancels with restock) — Shopify never lets an
 * edit remove the last line — so keep the ORIGINAL lines and quantities, like the
 * money rule in `currentOrOriginal`. Otherwise a returned order mirrors with no
 * items and the returns sheet / restock picklist print blank.
 */
export function mirrorLines<T extends QtyLine>(
  lines: T[] | null | undefined,
): Array<{ line: T; qty: number }> {
  if (!Array.isArray(lines)) return [];
  const live = lines
    .map((line) => ({ line, qty: effectiveQty(line) }))
    .filter((x) => x.qty > 0);
  if (live.length || !lines.length) return live;
  return lines
    .map((line) => ({ line, qty: orderedQty(line) }))
    .filter((x) => x.qty > 0);
}

/** Lines to keep (see `mirrorLines`): current lines, or the ordered lines of a
 *  cancelled / fully-refunded order. */
export function liveLines<T extends QtyLine>(lines: T[] | null | undefined): T[] {
  return mirrorLines(lines).map((x) => x.line);
}

/**
 * Pick the order money value to mirror: a cancelled (VOIDED) order's CURRENT
 * total drops to 0, so it keeps the ORIGINAL; an open order uses the CURRENT
 * (post-edit/refund) value, falling back to the original when absent.
 */
export function currentOrOriginal<T>(
  cancelled: boolean,
  current: T | null | undefined,
  original: T | null | undefined,
): T | null {
  if (cancelled) return original ?? current ?? null;
  return current ?? original ?? null;
}
