/**
 * WooCommerce order maths + mapping (pure, unit-tested in woo-order.spec.ts).
 *
 * `priceWooLines` is the ONE rule for what a CodesApp-created Woo order costs:
 * the order-form preview and the order sent to the store both read it, so the
 * total an agent sees is the total the customer is charged.
 */
import { round2 } from '../../../common/utils/order-advance';

type Discount = { type: string; value: number } | null | undefined;

export interface WooLineInput {
  variantId?: string | null;
  title?: string | null;
  quantity: number;
  price?: number | null;
  /** Abandoned cart: the unit price the shopper saw. */
  lockUnitPrice?: number | null;
  discount?: Discount;
}

export interface WooPricedLine {
  title: string;
  quantity: number;
  /** quantity x store price, before any discount */
  original: number;
  /** after the line's own discount, before the order discount */
  discounted: number;
  /** what the line is charged, order discount included */
  final: number;
}

const off = (amount: number, d: Discount): number => {
  if (!d || !(d.value > 0)) return 0;
  return d.type === 'percentage'
    ? (amount * Math.min(d.value, 100)) / 100
    : Math.min(d.value, amount);
};

/** Ids of catalogue lines whose store price is unknown. */
export function unpricedLines(lines: WooLineInput[], prices: Map<string, number>): WooLineInput[] {
  return lines.filter((l) => l.variantId && !prices.has(l.variantId));
}

export function priceWooLines(
  lines: WooLineInput[],
  prices: Map<string, number>,
  orderDiscount?: Discount,
): { lines: WooPricedLine[]; subtotal: number; discount: number; net: number } {
  const priced: WooPricedLine[] = lines.map((l) => {
    const unit = (l.variantId ? prices.get(l.variantId) : undefined) ?? l.price ?? 0;
    const original = round2(unit * l.quantity);
    const locked =
      l.lockUnitPrice != null && l.lockUnitPrice >= 0 && l.lockUnitPrice < unit
        ? l.lockUnitPrice * l.quantity
        : original;
    const discounted = round2(locked - off(locked, l.discount));
    return { title: l.title ?? '', quantity: l.quantity, original, discounted, final: discounted };
  });
  const subtotal = round2(priced.reduce((s, l) => s + l.discounted, 0));
  const discount = round2(off(subtotal, orderDiscount));
  // Spread the order discount over the lines; the last charged line takes the
  // rounding so the parts always add up to the total.
  let left = discount;
  const charged = priced.filter((l) => l.discounted > 0);
  charged.forEach((l, i) => {
    const share =
      i === charged.length - 1 ? left : Math.min(left, round2((discount * l.discounted) / subtotal));
    l.final = round2(l.discounted - share);
    left = round2(left - share);
  });
  return { lines: priced, subtotal, discount, net: round2(subtotal - discount) };
}

const n = (v: unknown): number => {
  const x = Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};

/** Woo `line_items` -> the line shape every reader of the order mirror expects. */
export function wooMirrorLines(storeId: number, items: any[] | null | undefined) {
  return (items ?? []).map((li) => {
    const base = String(li.parent_name || li.name || '');
    const name = String(li.name || '');
    const variant = li.parent_name && name.startsWith(`${base} - `) ? name.slice(base.length + 3) : '';
    const id = li.variation_id || li.product_id;
    const qty = n(li.quantity);
    return {
      title: base || null,
      quantity: qty,
      sku: li.sku || null,
      variantId: id ? `woo://${storeId}/item/${id}` : null,
      variantTitle: variant || null,
      price: qty > 0 ? String(round2(n(li.subtotal) / qty)) : null,
      lineDiscount: round2(Math.max(0, n(li.subtotal) - n(li.total))),
    };
  });
}

/** Subtotal (after discount), discounts, shipping and tax of a Woo order. */
export function wooOrderMoney(o: any) {
  const lines: any[] = o.line_items ?? [];
  const fees: number[] = (o.fee_lines ?? []).map((f: any) => n(f.total));
  const net = lines.reduce((s, l) => s + n(l.total), 0) + fees.reduce((s, f) => s + f, 0);
  const lineOff = lines.reduce((s, l) => s + Math.max(0, n(l.subtotal) - n(l.total)), 0);
  const feeOff = fees.reduce((s, f) => s + (f < 0 ? -f : 0), 0);
  return {
    subtotalPrice: round2(net),
    totalDiscounts: round2(lineOff + feeOff),
    totalShipping: round2(n(o.shipping_total)),
    totalTax: round2(n(o.total_tax)),
  };
}

/** Checkout drafts are not orders yet (Woo sends "created" again when placed). */
export function isWooDraft(status: unknown): boolean {
  return ['checkout-draft', 'auto-draft', 'draft', 'trash', 'new'].includes(String(status ?? ''));
}

/** Order meta CodesApp writes when the money is confirmed received. */
export const WOO_PAID_META = '_codesapp_paid';

/**
 * Is a Woo order really paid? Woo stamps `date_paid` on a cash-on-delivery order
 * the moment someone marks it "Completed", even while the courier still holds the
 * cash. So a COD order on a CodesApp courier parcel only counts as paid once the
 * parcel is settled or CodesApp itself marked it paid.
 */
export function wooIsPaid(
  o: any,
  parcel?: { courierType: string; settled: boolean } | null,
): boolean {
  if ((o.meta_data ?? []).some((m: any) => m?.key === WOO_PAID_META && m?.value === 'yes')) return true;
  if (!o.date_paid) return false;
  const courierHoldsCash =
    o.payment_method === 'cod' && !!parcel && parcel.courierType !== 'manual' && !parcel.settled;
  return !courierHoldsCash;
}

/** `woo://<store>/<order>` -> its parts, or null. */
export function parseWooGid(gid: string | null | undefined): { storeId: number; orderId: string } | null {
  const m = /^woo:\/\/(\d+)\/(\d+)$/.exec(gid ?? '');
  return m ? { storeId: Number(m[1]), orderId: m[2] } : null;
}

/** The order's page in the store's own admin. */
export function wooAdminUrl(baseUrl: string | null | undefined, gid: string): string | null {
  const p = parseWooGid(gid);
  return p && baseUrl ? `${baseUrl.replace(/\/+$/, '')}/wp-admin/post.php?post=${p.orderId}&action=edit` : null;
}
