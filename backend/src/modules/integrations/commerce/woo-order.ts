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
      ...(li.image?.src ? { image: String(li.image.src) } : {}),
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

/** Courier event (Shopify vocabulary) -> the tenant's delivery-update setting. */
export const DELIVERY_EVENT_OF: Record<string, string> = {
  OUT_FOR_DELIVERY: 'out_for_delivery',
  DELIVERED: 'delivered',
  ATTEMPTED_DELIVERY: 'attempted',
  FAILURE: 'failed',
};

/** Order meta the plugin writes at checkout: links an order to its saved cart. */
export const WOO_CART_META = '_codesapp_cart';

export function wooCartToken(o: any): string | null {
  const v = (o?.meta_data ?? []).find((m: any) => m?.key === WOO_CART_META)?.value;
  return typeof v === 'string' && /^[a-f0-9]{32}$/.test(v) ? v : null;
}

const text = (v: unknown, max: number): string | undefined => {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
  return t || undefined;
};

/**
 * An unfinished checkout sent by the plugin -> the checkout payload the
 * abandoned-cart code already understands. Null when it can't be used.
 */
export function wooCheckoutPayload(body: any, baseUrl: string | null | undefined) {
  const token = String(body?.token ?? '');
  if (!/^[a-f0-9]{32}$/.test(token)) return null;
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 50).flatMap((i: any) => {
    const id = Number(i?.id);
    const quantity = Math.floor(Number(i?.quantity));
    if (!(id > 0) || !(quantity > 0)) return [];
    return [{
      variant_gid: String(id),
      title: text(i.title, 255) ?? 'item',
      variant_title: text(i.variant, 255) ?? null,
      quantity,
      price: n(i.price) >= 0 ? String(round2(n(i.price))) : null,
    }];
  });
  if (!items.length) return null;
  const c = body.customer ?? {};
  let recovery: string | undefined;
  try {
    const u = new URL(String(body.recovery_url ?? ''));
    if (baseUrl && u.host === new URL(baseUrl).host && u.protocol === 'https:') recovery = u.toString().slice(0, 1500);
  } catch {
    /* no link */
  }
  const phone = text(c.phone, 32);
  const names = { first_name: text(c.first_name, 100), last_name: text(c.last_name, 100) };
  return {
    token,
    abandoned_checkout_url: recovery,
    phone,
    email: text(c.email, 255),
    customer: { ...names, phone, email: text(c.email, 255) },
    shipping_address: {
      ...names,
      phone,
      address1: text(c.address_1, 500),
      address2: text(c.address_2, 500),
      city: text(c.city, 255),
      province: text(c.state, 255),
      zip: text(c.postcode, 32),
      country_code: text(c.country, 2),
    },
    line_items: items,
    total_price: String(round2(Math.max(0, n(body.total)))),
    currency: text(body.currency, 3),
  };
}

export interface WooItemChanges {
  updates?: Array<{ lineItemId?: string | null; quantity: number; discountAmount?: number | null }>;
  adds?: Array<{ variantId: string; quantity: number; discountAmount?: number | null }>;
  shipping?: { title: string; amount: number } | null;
}

/**
 * Item edits on an existing order -> what to send to Woo, and the new totals.
 * The preview and the save both use this, so they can't disagree. A line keeps
 * the unit price it was sold at; its discount follows the quantity unless a new
 * one is given. Quantity 0 removes the line.
 */
export function planWooItemEdit(o: any, c: WooItemChanges, prices: Map<string, number>) {
  const problems: string[] = [];
  const payload: Array<Record<string, unknown>> = [];
  const updates = new Map((c.updates ?? []).map((u) => [String(u.lineItemId ?? ''), u]));
  let net = 0;
  let kept = 0;
  for (const li of (o.line_items ?? []) as any[]) {
    const u = updates.get(String(li.id));
    updates.delete(String(li.id));
    const oldQty = n(li.quantity);
    if (!u) {
      net += n(li.total);
      if (oldQty > 0) kept++;
      continue;
    }
    const qty = Math.max(0, Math.floor(n(u.quantity)));
    if (qty === 0) {
      payload.push({ id: li.id, quantity: 0 });
      continue;
    }
    const subtotal = round2(oldQty > 0 ? (n(li.subtotal) / oldQty) * qty : 0);
    const oldOff = Math.max(0, n(li.subtotal) - n(li.total));
    const discount = u.discountAmount != null ? n(u.discountAmount) : oldQty > 0 ? (oldOff / oldQty) * qty : 0;
    const total = round2(Math.max(0, subtotal - Math.max(0, discount)));
    payload.push({ id: li.id, quantity: qty, subtotal: String(subtotal), total: String(total) });
    net += total;
    kept++;
  }
  if ([...updates.keys()].length) problems.push('The order changed in WooCommerce. Close this window and open it again.');
  for (const a of c.adds ?? []) {
    const qty = Math.max(0, Math.floor(n(a.quantity)));
    if (qty === 0) continue;
    const unit = prices.get(a.variantId);
    if (unit == null) {
      problems.push('Could not read a product price from WooCommerce. Please try again.');
      continue;
    }
    const subtotal = round2(unit * qty);
    const total = round2(Math.max(0, subtotal - Math.max(0, n(a.discountAmount))));
    payload.push({ product_id: Number(a.variantId), quantity: qty, subtotal: String(subtotal), total: String(total) });
    net += total;
    kept++;
  }
  if (kept === 0) problems.push('An order needs at least one item. Cancel the order instead.');

  const oldNet = ((o.line_items ?? []) as any[]).reduce((s2, l) => s2 + n(l.total), 0);
  const fees = ((o.fee_lines ?? []) as any[]).reduce((s2, f) => s2 + n(f.total), 0);
  // Woo works the tax out again on save; until then assume the same rate.
  const itemTax = n(o.total_tax) - n(o.shipping_tax);
  const tax = n(o.shipping_tax) + (oldNet > 0 ? (itemTax * net) / oldNet : itemTax);
  const shipping = n(o.shipping_total) + (c.shipping ? n(c.shipping.amount) : 0);
  return {
    payload: {
      ...(payload.length ? { line_items: payload } : {}),
      ...(c.shipping
        ? {
            shipping_lines: [
              { method_id: 'flat_rate', method_title: c.shipping.title, total: String(round2(n(c.shipping.amount))) },
            ],
          }
        : {}),
    },
    subtotal: round2(net),
    total: round2(net + fees + shipping + tax),
    problems: [...new Set(problems)],
  };
}
