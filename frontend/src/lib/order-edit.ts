/**
 * Pure rules of the order item editor: what each card is worth and which
 * changes go to the store. No React, no requests (tested from
 * backend/src/modules/integrations/shopify/order-edit-form.spec.ts).
 *
 * One CARD = one product line, or one whole bundle. A bundle's lines may come
 * from Shopify (checkout) and from CodesApp (added later); the person sees one.
 */

export type DiscType = 'percentage' | 'fixed';
export interface Disc {
  value: string;
  type: DiscType;
}

export interface BundlePartInfo {
  variantId: string;
  title: string;
  /** Units in ONE bundle. */
  qty: number;
  /** Shop price of the part. */
  price: number;
  /** What one unit costs inside the bundle. */
  net: number;
}
export interface EditLine {
  lineItemId: string;
  quantity: number;
  /** Unit price on the order, before discounts. */
  unitPrice: number;
  /** All discounts on the line now. */
  discount: number;
  /** The coupon / whole-order share, which can't be changed here. */
  locked: number;
}
export interface Card {
  id: string;
  isNew: boolean;
  variantId: string | null;
  title: string;
  variantTitle: string | null;
  image: string | null;
  /** Price of one unit / one bundle. */
  unit: number;
  quantity: number;
  /** Bundles only. */
  parts: Array<BundlePartInfo & { lines: EditLine[] }> | null;
  /** A plain product's own order line (none when new). */
  line: EditLine | null;
  /** Bundle parts taken out, in units by variant id. */
  less: Record<string, number>;
  /** What a broken bundle costs. */
  keep: 'bundle' | 'shop';
  /** The person's own discount; null = leave what is there. */
  disc: Disc | null;
  stock: number | null;
  backorder: boolean;
}

export interface EditState {
  cards: Card[];
  orderDisc: Disc;
  shipping: { title: string; amount: number } | null;
}

export interface ItemChanges {
  updates: Array<{ lineItemId: string; variantId: string | null; title: string; quantity: number; discountAmount?: number }>;
  adds: Array<{ variantId: string; quantity: number; discountAmount?: number; less?: Record<string, number> }>;
  shipping?: { title: string; amount: number };
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function discountOf(d: Disc | null, base: number): number {
  const v = parseFloat(d?.value ?? '') || 0;
  if (!(v > 0) || !(base > 0)) return 0;
  return round2(Math.min(base, d!.type === 'percentage' ? (base * Math.min(v, 100)) / 100 : v));
}

export const unitsLeft = (c: Card, p: BundlePartInfo) => Math.max(0, p.qty * c.quantity - (c.less[p.variantId] ?? 0));
export const isBroken = (c: Card) => !!c.parts && c.quantity > 0 && c.parts.some((p) => unitsLeft(c, p) < p.qty * c.quantity);

/** A bundle with parts already missing when the form opens. */
export function bundleFromLines(parts: NonNullable<Card['parts']>): { quantity: number; less: Record<string, number> } {
  const have = (p: (typeof parts)[number]) => p.lines.reduce((s, l) => s + l.quantity, 0);
  const quantity = Math.max(0, ...parts.map((p) => Math.ceil(have(p) / p.qty)));
  const less: Record<string, number> = {};
  for (const p of parts) if (have(p) < p.qty * quantity) less[p.variantId] = p.qty * quantity - have(p);
  return { quantity, less };
}

/** One piece of a card as the store will hold it. `own` = bundle saving kept as a line discount. */
interface Piece {
  value: number;
  quantity: number;
  line?: EditLine;
  lineInfo?: { variantId: string | null; title: string };
  own: number;
  add?: { variantId: string; less?: Record<string, number> };
}

/** Turn a card into order lines to keep, lines to lower and products to add. */
function pieces(c: Card): Piece[] {
  const out: Piece[] = [];
  if (!c.parts) {
    if (c.line) out.push({ line: c.line, lineInfo: c, quantity: c.quantity, value: c.unit * c.quantity, own: 0 });
    else if (c.variantId && c.quantity > 0) out.push({ add: { variantId: c.variantId }, quantity: c.quantity, value: c.unit * c.quantity, own: 0 });
    return out;
  }
  const shop = c.keep === 'shop' && isBroken(c);
  const full = shop ? Math.min(...c.parts.map((p) => Math.floor(unitsLeft(c, p) / p.qty))) : 0;
  const rest: Record<string, number> = {};
  for (const p of c.parts) {
    let want = shop ? full * p.qty : unitsLeft(c, p);
    for (const l of p.lines) {
      const take = Math.min(want, l.quantity);
      want -= take;
      out.push({
        line: l,
        lineInfo: p,
        quantity: take,
        value: round2(p.net * take),
        own: round2(Math.max(0, l.unitPrice - p.net) * take),
      });
    }
    rest[p.variantId] = want;
  }
  const sets = Math.max(0, ...c.parts.map((p) => Math.ceil(rest[p.variantId] / p.qty)));
  if (sets > 0 && c.variantId) {
    const less: Record<string, number> = {};
    for (const p of c.parts) if (rest[p.variantId] < p.qty * sets) less[p.variantId] = p.qty * sets - rest[p.variantId];
    out.push({
      add: { variantId: c.variantId, ...(Object.keys(less).length ? { less } : {}) },
      quantity: sets,
      value: round2(c.parts.reduce((s, p) => s + p.net * rest[p.variantId], 0)),
      own: 0,
    });
  }
  if (shop) {
    for (const p of c.parts) {
      const single = unitsLeft(c, p) - full * p.qty;
      if (single > 0) out.push({ add: { variantId: p.variantId }, quantity: single, value: round2(p.price * single), own: 0 });
    }
  }
  return out;
}

const ownUnit = (pc: Piece) => (pc.line && pc.quantity > 0 ? pc.own / pc.quantity : 0);
/** The agent's discount on one unit of a line today (no bundle saving, no coupon). */
const givenUnit = (pc: Piece) => {
  const l = pc.line;
  if (!l || !(l.quantity > 0)) return 0;
  return Math.max(0, (l.discount - l.locked) / l.quantity - ownUnit(pc));
};
const lockedOn = (pc: Piece) => (pc.line && pc.line.quantity > 0 ? (pc.line.locked / pc.line.quantity) * pc.quantity : 0);

export interface CardMoney {
  gross: number;
  /** Discount on this card (not the whole-order one). */
  discount: number;
  /** Coupon share that can't be changed. */
  locked: number;
  net: number;
}

export function cardMoney(c: Card): CardMoney {
  const ps = pieces(c);
  const gross = round2(ps.reduce((s, x) => s + x.value, 0));
  const locked = round2(ps.reduce((s, x) => s + lockedOn(x), 0));
  const discount = c.disc
    ? discountOf(c.disc, Math.max(0, gross - locked))
    : round2(Math.min(gross, ps.reduce((s, x) => s + givenUnit(x) * x.quantity, 0)));
  return { gross, discount, locked, net: round2(Math.max(0, gross - discount - locked)) };
}

export function totals(s: EditState): { items: number; orderDiscount: number; afterDiscount: number } {
  const items = round2(s.cards.reduce((a, c) => a + cardMoney(c).net, 0));
  const orderDiscount = discountOf(s.orderDisc, items);
  return { items, orderDiscount, afterDiscount: round2(items - orderDiscount) };
}

/** What to send to the store, and which card each part came from. */
export function buildChanges(s: EditState): { changes: ItemChanges; cardOf: Record<string, string> } {
  const { items, orderDiscount } = totals(s);
  const changes: ItemChanges = { updates: [], adds: [] };
  const cardOf: Record<string, string> = {};
  for (const c of s.cards) {
    const m = cardMoney(c);
    const share = items > 0 ? orderDiscount * (m.net / items) : 0;
    const ps = pieces(c);
    const base = ps.reduce((a, x) => a + x.value, 0);
    for (const pc of ps) {
      // A discount typed on the card covers the whole card. One that was already
      // there stays on its own units: a set added now must not get a share of it.
      const own = c.disc ? (base > 0 ? (m.discount * pc.value) / base : 0) : givenUnit(pc) * pc.quantity;
      const part = own + (base > 0 ? (share * pc.value) / base : 0);
      if (pc.add) {
        cardOf[`add:${changes.adds.length}`] = c.id;
        changes.adds.push({
          variantId: pc.add.variantId,
          quantity: pc.quantity,
          ...(part > 0.004 ? { discountAmount: round2(part) } : {}),
          ...(pc.add.less ? { less: pc.add.less } : {}),
        });
        continue;
      }
      const l = pc.line!;
      cardOf[l.lineItemId] = c.id;
      // The store keeps a line's discount per unit when the quantity changes,
      // so a discount is only sent when it is really different.
      const kept = givenUnit(pc) * pc.quantity;
      const discChanged = pc.quantity > 0 && (c.disc !== null || orderDiscount > 0) && Math.abs(part - kept) > 0.011 * pc.quantity;
      if (pc.quantity === l.quantity && !discChanged) continue;
      changes.updates.push({
        lineItemId: l.lineItemId,
        variantId: pc.lineInfo!.variantId,
        title: pc.lineInfo!.title,
        quantity: pc.quantity,
        ...(discChanged ? { discountAmount: round2(part + pc.own + lockedOn(pc)) } : {}),
      });
    }
  }
  if (s.shipping) changes.shipping = s.shipping;
  return { changes, cardOf };
}

export const isDirty = (c: ItemChanges) => c.updates.length > 0 || c.adds.length > 0 || !!c.shipping;

/** Plain-words list of what will change. */
export function describeChanges(
  base: Card[],
  s: EditState,
  money: (n: number) => string,
): Array<{ text: string; undo: { card?: string; orderDisc?: true; shipping?: true } }> {
  const out: Array<{ text: string; undo: { card?: string; orderDisc?: true; shipping?: true } }> = [];
  for (const c of s.cards) {
    const undo = { card: c.id };
    const b = base.find((x) => x.id === c.id);
    if (!b) {
      if (c.quantity > 0) out.push({ text: `Added ${c.quantity} × ${c.title}`, undo });
      if (c.quantity > 0 && cardMoney(c).discount > 0) out.push({ text: `${c.title}: discount ${money(cardMoney(c).discount)}`, undo });
      continue;
    }
    if (c.quantity === 0) {
      out.push({ text: `Removed ${c.title}`, undo });
      continue;
    }
    if (c.quantity !== b.quantity) out.push({ text: `${c.title}: ${b.quantity} to ${c.quantity}`, undo });
    if (c.parts && (JSON.stringify(c.less) !== JSON.stringify(b.less) || (isBroken(c) && c.keep !== b.keep))) {
      const gone = c.parts.filter((p) => (c.less[p.variantId] ?? 0) > 0).map((p) => `${c.less[p.variantId]} × ${p.title}`);
      out.push({ text: gone.length ? `${c.title}: took out ${gone.join(', ')}` : `${c.title}: made complete again`, undo });
    }
    const was = cardMoney({ ...c, disc: null }).discount;
    const now = cardMoney(c).discount;
    if (Math.abs(was - now) > 0.02) out.push({ text: now > 0 ? `${c.title}: discount ${money(now)}` : `${c.title}: discount removed`, undo });
  }
  const t = totals(s);
  if (t.orderDiscount > 0) out.push({ text: `Discount on the whole order: ${money(t.orderDiscount)}`, undo: { orderDisc: true } });
  if (s.shipping) out.push({ text: `Delivery: ${money(s.shipping.amount)}`, undo: { shipping: true } });
  return out;
}

/** Most units the person may ask for, or null without a limit. */
export function stockLimit(c: Card, base: Card[]): number | null {
  if (c.stock == null || c.backorder) return null;
  return c.stock + (base.find((b) => b.id === c.id)?.quantity ?? 0);
}

/** What is wrong with a card before asking the store. */
export function cardProblem(c: Card, base: Card[]): { text: string; fix: { quantity?: number; clearDiscount?: true } } | null {
  if (c.quantity === 0) return null;
  const max = stockLimit(c, base);
  const was = base.find((b) => b.id === c.id)?.quantity ?? 0;
  if (max != null && c.quantity > max && c.quantity > was)
    return { text: max > 0 ? `Only ${max} can go on this order. You asked for ${c.quantity}.` : 'This product is out of stock.', fix: { quantity: max } };
  const m = cardMoney(c);
  if (c.disc && m.gross > 0 && m.net <= 0) return { text: 'The discount takes off the whole price.', fix: { clearDiscount: true } };
  return null;
}
