import { PrismaClient } from '@prisma/client';

type Db = Pick<PrismaClient, '$queryRawUnsafe' | 'inventoryVariant'>;

/** Orders whose parcel cost was frozen at booking (order_line_costs). */
async function frozenCogs(db: Db, companyId: number, gids: string[]): Promise<Map<string, OrderCogs>> {
  const out = new Map<string, OrderCogs>();
  for (let i = 0; i < gids.length; i += 500) {
    const part = gids.slice(i, i + 500);
    const rows = await db.$queryRawUnsafe<Array<{ gid: string; cogs: unknown; units: unknown; nocost: unknown }>>(
      `SELECT order_gid gid, SUM(cost_total) cogs, SUM(qty) units, SUM(CASE WHEN method = 'none' THEN qty ELSE 0 END) nocost
         FROM order_line_costs
        WHERE company_id = ? AND replacement = 0 AND cancelled_at IS NULL AND order_gid IN (${part.map(() => '?').join(',')})
        GROUP BY order_gid`,
      companyId,
      ...part,
    );
    for (const r of rows) out.set(r.gid, { cogs: n(r.cogs), units: n(r.units), noCost: n(r.nocost) });
  }
  return out;
}

export interface OrderCogs {
  cogs: number;
  units: number;
  /** Units whose item has no known cost (counted in `units`, not in `cogs`). */
  noCost: number;
}

const n = (v: unknown) => Number(v ?? 0) || 0;

function parseComps(c: unknown): Array<{ gid?: string; quantity?: number }> {
  if (!c) return [];
  try {
    const v = typeof c === 'string' ? JSON.parse(c) : c;
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/**
 * Product cost of each order's line items — the ONE per-order COGS rule
 * (used by Growth facts and the Profit & loss). Frozen parcel costs
 * (order_line_costs) first; the fallback below is for orders not booked.
 *
 * Unit cost = the master item's average cost → the listing's manual cost →
 * Shopify's cost-per-item (same precedence as `unitCostOf`). A bundle with no
 * own cost = Σ its components' cost. Quantities are the ORDERED quantities, so a
 * returned / cancelled order still has its cost (the P&L needs it to put
 * returned stock back).
 */
export async function orderCogs(db: Db, companyId: number, allGids: string[]): Promise<Map<string, OrderCogs>> {
  if (!allGids.length) return new Map();
  // v3: a parcel's cost is frozen when it is booked (FIFO batch cost or the
  // dated cost) — that wins. Orders never booked fall back to today's cost.
  const out = await frozenCogs(db, companyId, allGids);
  const gids = allGids.filter((g) => !out.has(g));
  if (!gids.length) return out;
  const lines: Array<{ gid: string; qty: unknown; cost: unknown; is_bundle: number | boolean | null; comps: unknown }> = [];
  for (let i = 0; i < gids.length; i += 300) {
    const part = gids.slice(i, i + 300);
    const rows = await db.$queryRawUnsafe<typeof lines>(
      `SELECT o.shopify_order_gid gid, li.qty, COALESCE(it.avg_cost, iv.cost_price, iv.shopify_unit_cost) cost,
              iv.is_bundle, iv.bundle_components comps
         FROM shopify_orders o
         JOIN JSON_TABLE(o.line_items, '$[*]' COLUMNS(
                qty INT PATH '$.quantity', variantId VARCHAR(120) PATH '$.variantId')) li
         LEFT JOIN inventory_variants iv
           ON iv.id = (
                SELECT v2.id FROM inventory_variants v2
                 WHERE v2.company_id = o.company_id
                   AND v2.shopify_variant_gid COLLATE utf8mb4_general_ci = li.variantId COLLATE utf8mb4_general_ci
                 ORDER BY (v2.shopify_store_id = o.shopify_store_id) DESC, v2.id DESC
                 LIMIT 1)
         LEFT JOIN inventory_items it ON it.id = iv.item_id
        WHERE o.company_id = ? AND o.shopify_order_gid IN (${part.map(() => '?').join(',')})`,
      companyId,
      ...part,
    );
    lines.push(...rows);
  }

  const compGids = new Set<string>();
  for (const l of lines) {
    if (l.cost == null && l.is_bundle) for (const c of parseComps(l.comps)) if (c.gid) compGids.add(c.gid);
  }
  const compCost = new Map<string, number | null>();
  if (compGids.size) {
    const cs = await db.inventoryVariant.findMany({
      where: { company_id: companyId, shopify_variant_gid: { in: [...compGids] } },
      select: { shopify_variant_gid: true, cost_price: true, shopify_unit_cost: true, item: { select: { avg_cost: true } } },
    });
    for (const c of cs) {
      const v = c.item?.avg_cost ?? c.cost_price ?? c.shopify_unit_cost;
      compCost.set(c.shopify_variant_gid, v == null ? null : Number(v));
    }
  }

  for (const l of lines) {
    const e = out.get(l.gid) ?? { cogs: 0, units: 0, noCost: 0 };
    const qty = n(l.qty);
    e.units += qty;
    let unit: number | null = l.cost == null ? null : n(l.cost);
    if (unit == null && l.is_bundle) {
      const comps = parseComps(l.comps);
      let sum = 0;
      let ok = comps.length > 0;
      for (const c of comps) {
        const cc = c.gid ? compCost.get(c.gid) : null;
        if (cc == null) ok = false;
        else sum += cc * (c.quantity ?? 1);
      }
      unit = ok ? sum : null;
    }
    if (unit == null) e.noCost += qty;
    else e.cogs += unit * qty;
    out.set(l.gid, e);
  }
  return out;
}
