/** Rules for targets per brand and per product. Pure, unit-tested (target-plan.spec.ts). */

export type Basis = 'gross' | 'net';

export interface Brand {
  id: number;
  name: string;
  kind: 'store' | 'products' | 'rest';
  storeId: number;
}

/** One variant on one day in one store, as sold (all orders) and as kept (net). */
export interface SaleRow {
  day: string;
  storeId: number;
  variant: string | null;
  title: string;
  units: number;
  keptUnits: number;
  /** Before discounts. */
  gross: number;
  /** After discounts, cancelled and returned orders left out. */
  net: number;
  /** After-discount value of cancelled and of returned orders. */
  cancelled?: number;
  returned?: number;
  /** Share of each order this line is worth, added up: whole orders when a product sells alone. */
  orders: number;
}

export interface CatalogVariant {
  variant: string;
  product: string;
  title: string;
  size: string | null;
  storeId: number;
  itemId: number | null;
  price: number;
  /** Variant ids inside a bundle. Empty = a plain product. */
  parts: Array<{ variant: string; quantity: number }>;
}

/** The same product in every store (linked by a shared stock item). */
export interface ProductGroup {
  key: string;
  keys: string[];
  title: string;
  storeIds: number[];
  sizes: string[];
  bundle: boolean;
}

export const titleKey = (title: string | null | undefined): string => {
  const t = String(title ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return t ? `t:${t}`.slice(0, 191) : 't:unknown';
};

const plainSize = (s: string | null | undefined) => {
  const v = (s ?? '').trim();
  return !v || /^default title$/i.test(v) ? null : v.slice(0, 120);
};

/** Products that share a stock item are one product, whatever store they are listed in. */
export function groupProducts(variants: CatalogVariant[]): ProductGroup[] {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r) as string;
    parent.set(k, r);
    return r;
  };
  const byItem = new Map<number, string>();
  for (const v of variants) {
    if (!parent.has(v.product)) parent.set(v.product, v.product);
    if (v.itemId == null) continue;
    const other = byItem.get(v.itemId);
    if (other == null) byItem.set(v.itemId, v.product);
    else {
      const a = find(other);
      const b = find(v.product);
      if (a !== b) parent.set(a < b ? b : a, a < b ? a : b);
    }
  }
  const out = new Map<string, ProductGroup>();
  for (const v of variants) {
    const root = find(v.product);
    const g = out.get(root) ?? { key: root, keys: [], title: v.title, storeIds: [], sizes: [], bundle: true };
    if (!g.keys.includes(v.product)) g.keys.push(v.product);
    if (!g.storeIds.includes(v.storeId)) g.storeIds.push(v.storeId);
    const size = plainSize(v.size);
    if (size && !g.sizes.includes(size)) g.sizes.push(size);
    if (!v.parts.length) g.bundle = false;
    out.set(root, g);
  }
  for (const g of out.values()) g.keys.sort();
  return [...out.values()].map((g) => ({ ...g, key: g.keys[0] }));
}

/** Which brand a product sold in a store belongs to. null = none (shown, never hidden). */
export function brandOf(brands: Brand[], owned: Map<string, number>, productKeys: string[], storeId: number): number | null {
  for (const k of productKeys) {
    const id = owned.get(k);
    if (id != null && brands.some((b) => b.id === id && b.kind === 'products')) return id;
  }
  return brands.find((b) => b.kind === 'store' && b.storeId === storeId)?.id ?? brands.find((b) => b.kind === 'rest')?.id ?? null;
}

/**
 * Open bundle lines into the products inside. Units add up per part; the
 * bundle's money is shared by the parts' normal prices (equal shares when no
 * price is known). Lines that are already parts pass through unchanged.
 */
export function openBundles(rows: SaleRow[], byVariant: Map<string, CatalogVariant>): SaleRow[] {
  const out: SaleRow[] = [];
  for (const r of rows) {
    const v = r.variant ? byVariant.get(r.variant) : undefined;
    if (!v?.parts.length) {
      out.push(r);
      continue;
    }
    const worth = v.parts.map((p) => (byVariant.get(p.variant)?.price ?? 0) * p.quantity);
    const total = worth.reduce((a, b) => a + b, 0);
    v.parts.forEach((p, i) => {
      const share = total > 0 ? worth[i] / total : 1 / v.parts.length;
      out.push({
        ...r,
        variant: p.variant,
        title: byVariant.get(p.variant)?.title ?? r.title,
        units: r.units * p.quantity,
        keptUnits: r.keptUnits * p.quantity,
        gross: r.gross * share,
        net: r.net * share,
        ...(r.cancelled ? { cancelled: r.cancelled * share } : {}),
        ...(r.returned ? { returned: r.returned * share } : {}),
        orders: r.orders * share,
      });
    });
  }
  return out;
}

/** net ÷ gross over settled months. null = too little sold to say. */
export function keepRate(rows: Array<{ gross: number; net: number; units: number }>): number | null {
  const g = rows.reduce((a, r) => a + r.gross, 0);
  const u = rows.reduce((a, r) => a + r.units, 0);
  if (g <= 0 || u < 30) return null;
  const rate = rows.reduce((a, r) => a + r.net, 0) / g;
  return Math.round(Math.min(1, Math.max(0.05, rate)) * 10_000) / 10_000;
}

/** A target in the other figure. null when the rate is not known. */
export function convert(amount: number, from: Basis, to: Basis, rate: number | null): number | null {
  if (from === to) return amount;
  if (!rate) return null;
  return from === 'gross' ? amount * rate : amount / rate;
}

const dow = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();

/** How strong each weekday sells against the average (last 8 weeks), pulled towards 1: 8 samples is little. */
export function weekdayIndex(history: Array<{ date: string; value: number }>): number[] {
  const recent = history.slice(-56);
  const mean = recent.length ? recent.reduce((a, p) => a + p.value, 0) / recent.length : 0;
  return [0, 1, 2, 3, 4, 5, 6].map((k) => {
    const v = recent.filter((p) => dow(p.date) === k).map((p) => p.value);
    const raw = v.length && mean > 0 ? v.reduce((a, b) => a + b, 0) / v.length / mean : 1;
    return (raw * v.length + 4) / (v.length + 4);
  });
}

/** Each day's fair share of a month's target (adds up to 1). `boost` = extra weight on campaign days. */
export function dayShares(days: string[], index: number[], boost: Record<string, number> = {}): number[] {
  const w = days.map((d) => Math.max(0, (index[dow(d)] || 1) * (boost[d] ?? 1)));
  const t = w.reduce((a, b) => a + b, 0);
  return w.map((x) => (t > 0 ? x / t : 1 / days.length));
}

/** Listed products + "all other products" = the brand's target. `over` = the list is worth more than the target. */
export function splitRest(target: number | null, listed: number[]): { rest: number | null; over: number } {
  if (target == null) return { rest: null, over: 0 };
  const d = target - listed.reduce((a, b) => a + b, 0);
  return { rest: Math.max(0, d), over: Math.max(0, -d) };
}

/** What an unlinked ad seems to sell, from the orders it brought. Only a clear majority is suggested. */
export const MIN_SUGGEST_ORDERS = 10;
export const MIN_SUGGEST_SHARE = 0.7;
export function suggestLink(
  orders: number,
  byProduct: Map<string, number>,
  byBrand: Map<number, number>,
): { type: 'product'; key: string; share: number } | { type: 'brand'; brandId: number; share: number } | null {
  if (orders < MIN_SUGGEST_ORDERS) return null;
  const total = [...byProduct.values()].reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  const top = [...byProduct.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] / total >= MIN_SUGGEST_SHARE) return { type: 'product', key: top[0], share: top[1] / total };
  const b = [...byBrand.entries()].sort((x, y) => y[1] - x[1])[0];
  if (b && b[1] / total >= MIN_SUGGEST_SHARE) return { type: 'brand', brandId: b[0], share: b[1] / total };
  return null;
}

/** Sum of the brands' net targets; null until every brand has one (half a total would read as the whole). */
export function totalNet(brands: Brand[], net: Map<number, number | null>): number | null {
  let sum = 0;
  for (const b of brands) {
    const v = net.get(b.id);
    if (v == null || v <= 0) return null;
    sum += v;
  }
  return brands.length ? Math.round(sum * 100) / 100 : null;
}

/** Brand list as a person saves it → problems in plain words. */
export function brandProblems(list: Array<{ name: string; kind: string; productKeys?: string[] }>): string | null {
  if (!list.length) return 'Add at least one brand.';
  if (list.length > 20) return 'At most 20 brands.';
  const names = new Set<string>();
  const seen = new Set<string>();
  for (const b of list) {
    const name = b.name.trim();
    if (!name) return 'Every brand needs a name.';
    if (names.has(name.toLowerCase())) return `Two brands are called "${name}".`;
    names.add(name.toLowerCase());
    if (b.kind === 'products') {
      if (!b.productKeys?.length) return `Pick the products of "${name}".`;
      for (const k of b.productKeys) {
        if (seen.has(k)) return 'A product can be in one brand only.';
        seen.add(k);
      }
    }
  }
  const rest = list.filter((b) => b.kind === 'rest').length;
  if (list.some((b) => b.kind === 'products') && rest !== 1) return 'One brand has to take all other products.';
  return rest > 1 ? 'Only one brand can take all other products.' : null;
}
