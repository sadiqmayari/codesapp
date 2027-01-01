/**
 * Pure rules for editing a Shopify order's items (unit-tested `order-edit.spec.ts`).
 *
 * THE money rule: Shopify's order-edit `fixedValue` discount is PER UNIT, while
 * CodesApp works with the discount of the whole LINE. Sending the line amount
 * took it off once per unit (10% on a line of 2 became 20%). Every discount sent
 * to an order edit must go through {@link perUnitDiscount}.
 */

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/** Line discount -> the per-unit amount Shopify expects. */
export function perUnitDiscount(lineDiscount: number, quantity: number): number {
  const q = Math.floor(quantity);
  if (!(q > 0) || !(lineDiscount > 0)) return 0;
  return round2(lineDiscount / q);
}

export interface BundlePart {
  variantId: string;
  title: string;
  /** Units of this part in ONE bundle. */
  qty: number;
  /** The part's own shop price. */
  price: number;
}
export interface PricedPart extends BundlePart {
  /** What one unit of this part costs inside the bundle. */
  net: number;
}

/**
 * Split ONE bundle's price over its parts, proportional to shop price, as
 * per-unit amounts. The parts add up to the bundle price exactly whenever whole
 * paisa per unit allow it (the leftover goes to a part whose quantity divides it).
 */
export function priceBundleParts(bundlePrice: number, parts: BundlePart[]): PricedPart[] {
  const gross = parts.reduce((s, p) => s + p.price * p.qty, 0);
  const out = parts.map((p) => ({
    ...p,
    net: gross > 0 ? Math.min(p.price, round2((bundlePrice * p.price) / gross)) : 0,
  }));
  const target = Math.min(bundlePrice, gross);
  const cents = Math.round((target - out.reduce((s, p) => s + p.net * p.qty, 0)) * 100);
  if (cents !== 0) {
    const fit = [...out]
      .sort((a, b) => a.qty - b.qty)
      .find((p) => cents % p.qty === 0 && p.net + cents / p.qty / 100 <= p.price + 1e-9 && p.net + cents / p.qty / 100 >= 0);
    if (fit) fit.net = round2(fit.net + cents / fit.qty / 100);
  }
  return out;
}

/** One discount sitting on an order line, as read at the start of an edit. */
export interface LineAllocation {
  applicationId: string | null;
  amount: number;
  /** A manual discount on this line only. Coupons and whole-order discounts are not. */
  editable: boolean;
}

/** Can an order edit change this discount? Only manual discounts on the line itself. */
export function isEditableDiscount(typename?: string | null, targetSelection?: string | null): boolean {
  return /ManualDiscountApplication$/.test(typename ?? '') && targetSelection !== 'ALL';
}

/**
 * How to bring a line to `target` (the line's TOTAL discount). The part that
 * can't be edited (a coupon) stays; the rest becomes one manual discount.
 */
export function planLineDiscount(
  target: number,
  quantity: number,
  previousQuantity: number,
  allocations: LineAllocation[],
): { set: number; update: string | null; remove: string[]; problem: string | null } {
  const own = allocations.filter((a) => a.editable && a.applicationId).map((a) => a.applicationId as string);
  const fixed = allocations.filter((a) => !a.editable).reduce((s, a) => s + a.amount, 0);
  const locked = previousQuantity > 0 ? (fixed / previousQuantity) * quantity : 0;
  const manual = target - locked;
  const slack = 0.02 * Math.max(1, quantity);
  const problem =
    manual < -slack ? "This item has a coupon or whole-order discount that can't be lowered here. Change it in Shopify." : null;
  const set = manual > slack || (locked === 0 && manual > 0) ? perUnitDiscount(manual, quantity) : 0;
  return {
    set,
    update: set > 0 ? own[0] ?? null : null,
    remove: set > 0 ? own.slice(1) : own,
    problem,
  };
}

/** A bundle CodesApp added through an order edit (Shopify keeps no group for it). */
export interface StoredBundle {
  key: string;
  variantId: string;
  title: string;
  price: number;
  parts: Array<PricedPart & { lineItemId: string }>;
}

/** Reads `shopify_orders.bundle_groups` safely. */
export function parseStoredBundles(raw: unknown): StoredBundle[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (g): g is StoredBundle =>
      !!g && typeof g === 'object' && typeof (g as StoredBundle).variantId === 'string' && Array.isArray((g as StoredBundle).parts),
  );
}

export interface AddedLine {
  variantId: string;
  quantity: number;
  /** Set when the line is a part of an added bundle. */
  bundle?: { key: string; variantId: string; title: string; price: number; part: PricedPart };
}

/**
 * After the commit: find which new order lines belong to which added bundle.
 * New lines are consumed in the order they were added, by variant + quantity.
 */
export function matchAddedBundles(
  added: AddedLine[],
  newLines: Array<{ id: string; variantId: string | null; quantity: number }>,
): StoredBundle[] {
  const pool = [...newLines];
  const groups = new Map<string, StoredBundle>();
  for (const a of added) {
    const i = pool.findIndex((l) => l.variantId === a.variantId && l.quantity === a.quantity);
    if (i < 0) continue;
    const [line] = pool.splice(i, 1);
    if (!a.bundle) continue;
    const { key, variantId, title, price, part } = a.bundle;
    const g: StoredBundle = groups.get(key) ?? { key, variantId, title, price, parts: [] };
    g.parts.push({ ...part, lineItemId: line.id });
    groups.set(key, g);
  }
  return [...groups.values()];
}

/** Shopify's wording -> what the person should do. */
export function friendlyEditError(message: string): string {
  const m = message.trim();
  if (/item in a bundle can't be increased/i.test(m)) return "Shopify can't raise an item inside a bundle. Add the product as a new item.";
  if (/can't be added to orders/i.test(m)) return "Shopify didn't accept this bundle. Add its products one by one.";
  if (/not added because it's already on the order/i.test(m)) return 'This product is already on the order. Change its quantity instead.';
  return m;
}

/** Words for Shopify's product search: symbols alone ("-", "|", "&") match nothing. */
export function productSearchTerms(query: string): string {
  return query
    .replace(/["\\()|]/g, ' ')
    .split(/\s+/)
    .map((t) => (t.includes(':') ? t : t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}*]+$/gu, '').toLowerCase()))
    .filter((t) => /[\p{L}\p{N}]/u.test(t))
    .map((t) => (/[:*]/.test(t) ? t : `${t}*`))
    .join(' ');
}

/** An order line as the item editor reads it. */
export interface EditorLine {
  lineItemId: string;
  variantId: string | null;
  title: string;
  quantity: number;
  /** Quantity when the line was created (edits don't change it). */
  originalQuantity: number;
  /** Unit price on the order, before discounts. */
  unitPrice: number;
  /** The product's price in the shop today. */
  shopPrice: number | null;
  /** Shopify's own bundle group (checkout / draft orders). */
  group: { id: string; title: string; quantity: number; variantId: string | null } | null;
}
export interface EditorBundle {
  key: string;
  variantId: string | null;
  title: string;
  price: number;
  parts: Array<PricedPart & { lines: Array<{ lineItemId: string; quantity: number; unitPrice: number }> }>;
}

/**
 * The bundles on an order: Shopify's own groups + the ones CodesApp added. The
 * same bundle at the same price is ONE entry (raising a Shopify bundle adds a
 * second set of lines). A bundle with nothing left is dropped.
 */
export function bundlesOnOrder(lines: EditorLine[], stored: StoredBundle[]): EditorBundle[] {
  const found: EditorBundle[] = [];
  const byGroup = new Map<string, EditorLine[]>();
  for (const l of lines) if (l.group) byGroup.set(l.group.id, [...(byGroup.get(l.group.id) ?? []), l]);
  for (const [id, ls] of byGroup) {
    const g = ls[0].group!;
    const parts = ls.map((l) => ({
      variantId: l.variantId ?? l.lineItemId,
      title: l.title,
      qty: Math.max(1, Math.round(l.originalQuantity / Math.max(1, g.quantity))),
      price: l.shopPrice ?? l.unitPrice,
      net: l.unitPrice,
      lines: [{ lineItemId: l.lineItemId, quantity: l.quantity, unitPrice: l.unitPrice }],
    }));
    found.push({ key: id, variantId: g.variantId, title: g.title, price: round2(parts.reduce((s, p) => s + p.net * p.qty, 0)), parts });
  }
  const byId = new Map(lines.map((l) => [l.lineItemId, l]));
  for (const b of stored) {
    found.push({
      key: b.key,
      variantId: b.variantId,
      title: b.title,
      price: b.price,
      parts: b.parts.map(({ lineItemId, ...p }) => {
        const l = byId.get(lineItemId);
        return { ...p, lines: l ? [{ lineItemId, quantity: l.quantity, unitPrice: l.unitPrice }] : [] };
      }),
    });
  }
  const out: EditorBundle[] = [];
  const sig = (b: EditorBundle) =>
    `${b.variantId}|${Math.round(b.price)}|${b.parts.map((p) => `${p.variantId}x${p.qty}`).sort().join(',')}`;
  for (const b of found) {
    if (!b.parts.some((p) => p.lines.some((l) => l.quantity > 0))) continue;
    const same = b.variantId ? out.find((o) => sig(o) === sig(b)) : undefined;
    if (!same) out.push(b);
    else for (const p of b.parts) same.parts.find((x) => x.variantId === p.variantId)!.lines.push(...p.lines);
  }
  for (const b of out) for (const p of b.parts) p.lines = p.lines.filter((l) => l.quantity > 0);
  return out;
}

/** Money lines of an order as it is NOW: gross - discounts = subtotal, always. */
export function currentItemsMoney(
  lines: Array<{ quantity: number; unitPrice: number; discounts: Array<{ label: string; amount: number }> }>,
  subtotal: number | null,
): { gross: number; discountTotal: number; discounts: Array<{ label: string; amount: number }> } {
  const gross = round2(lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0));
  const by = new Map<string, number>();
  for (const l of lines) for (const d of l.discounts) if (d.amount > 0) by.set(d.label, (by.get(d.label) ?? 0) + d.amount);
  const discounts = [...by].map(([label, amount]) => ({ label, amount: round2(amount) }));
  const listed = discounts.reduce((s, d) => s + d.amount, 0);
  const discountTotal = subtotal != null ? Math.max(0, round2(gross - subtotal)) : round2(listed);
  // Labels that don't add up (stale after an edit) are not shown one by one.
  return { gross, discountTotal, discounts: Math.abs(listed - discountTotal) <= 0.05 * Math.max(1, lines.length) ? discounts : [] };
}
