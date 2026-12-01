import { PrismaClient } from '@prisma/client';
import { afterDiscountSql, discountsSql } from './sales';

/**
 * "By ship / return month" sales — the ONE helper behind the Profit & loss and
 * the "By ship/return month" switch on the Dashboard and Orders analytics.
 *
 *   Net sales = orders handed to a courier in the period (after discount)
 *             − returns physically received in the period.
 *
 * Returns are valued EXACTLY like the Returns-received sheet
 * (`ReturnsSheetService.build`): one row per received parcel, its order's
 * `total_price`. Keep the two in step — the owner checks one against the other.
 * Unfulfilled and cancelled-before-shipping orders are not sales here.
 */

type Db = Pick<PrismaClient, '$queryRawUnsafe'>;

/** Tenant clock offset ("+05:00", 300) for an IANA zone; PK default. */
export function tzOffsetOf(tz: string | null | undefined, at: Date = new Date()): { str: string; min: number } {
  const fallback = { str: '+05:00', min: 300 };
  if (!tz) return fallback;
  try {
    const local = new Date(at.toLocaleString('en-US', { timeZone: tz }));
    const utc = new Date(at.toLocaleString('en-US', { timeZone: 'UTC' }));
    const min = Math.round((local.getTime() - utc.getTime()) / 60000);
    const a = Math.abs(min);
    const str = `${min >= 0 ? '+' : '-'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
    return { str, min };
  } catch {
    return fallback;
  }
}

/** Tenant-local days [fromYMD, toYMD] (inclusive) → UTC instants [from, toExclusive). */
export function dayBounds(fromYMD: string, toYMD: string, offMin: number): { from: Date; to: Date } {
  const a = Date.parse(`${fromYMD}T00:00:00.000Z`) - offMin * 60000;
  const b = Date.parse(`${toYMD}T00:00:00.000Z`) + 86_400_000 - offMin * 60000;
  return a <= b ? { from: new Date(a), to: new Date(b) } : { from: new Date(b - 86_400_000), to: new Date(a + 86_400_000) };
}

/** Month 'YYYY-MM' → its first and last tenant-local day. */
export function monthDays(m: string): { from: string; to: string } {
  const [y, mo] = m.split('-').map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { from: `${m}-01`, to: `${m}-${String(last).padStart(2, '0')}` };
}

export interface ShippedSales {
  orders: number;
  /** After discount, no shipping / tax. */
  net: number;
  discounts: number;
}

export interface ReturnsReceived {
  parcels: number;
  /** Σ order total_price per received parcel (= the Returns-received sheet). */
  value: number;
}

const n = (v: unknown) => Number(v ?? 0) || 0;

const shippedWhere = (store?: number | null) =>
  `s.company_id = ? AND s.is_replacement = 0 AND s.booked_at >= ? AND s.booked_at < ?${store ? ' AND s.shopify_store_id = ?' : ''}`;

export async function shippedSales(db: Db, companyId: number, from: Date, to: Date, store?: number | null): Promise<ShippedSales> {
  const rows = await db.$queryRawUnsafe<Array<{ c: unknown; net: unknown; d: unknown }>>(
    `SELECT COUNT(*) c, SUM(${afterDiscountSql('o')}) net, SUM(${discountsSql('o')}) d
       FROM shipments s
       JOIN shopify_orders o ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
      WHERE ${shippedWhere(store)}`,
    companyId, from, to, ...(store ? [store] : []),
  );
  const r = rows[0];
  return { orders: n(r?.c), net: n(r?.net), discounts: n(r?.d) };
}

/** Order gids shipped in the period (for COGS / drill-downs). */
export async function shippedGids(db: Db, companyId: number, from: Date, to: Date, store?: number | null): Promise<string[]> {
  const rows = await db.$queryRawUnsafe<Array<{ g: string }>>(
    `SELECT s.shopify_order_gid g FROM shipments s WHERE ${shippedWhere(store)}`,
    companyId, from, to, ...(store ? [store] : []),
  );
  return rows.map((r) => r.g);
}

const returnsWhere = (store?: number | null) =>
  `s.company_id = ? AND s.received_at IS NOT NULL AND s.received_at >= ? AND s.received_at < ?${store ? ' AND s.shopify_store_id = ?' : ''}`;

export async function returnsReceived(db: Db, companyId: number, from: Date, to: Date, store?: number | null): Promise<ReturnsReceived> {
  const rows = await db.$queryRawUnsafe<Array<{ c: unknown; v: unknown }>>(
    `SELECT COUNT(*) c, SUM(COALESCE(o.total_price, 0)) v
       FROM shipments s
       LEFT JOIN shopify_orders o ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
      WHERE ${returnsWhere(store)}`,
    companyId, from, to, ...(store ? [store] : []),
  );
  return { parcels: n(rows[0]?.c), value: n(rows[0]?.v) };
}

/** Order gids of the returns received in the period (non-replacement parcels). */
export async function returnedGids(db: Db, companyId: number, from: Date, to: Date, store?: number | null): Promise<string[]> {
  const rows = await db.$queryRawUnsafe<Array<{ g: string }>>(
    `SELECT s.shopify_order_gid g FROM shipments s WHERE ${returnsWhere(store)} AND s.is_replacement = 0`,
    companyId, from, to, ...(store ? [store] : []),
  );
  return rows.map((r) => r.g);
}

/** Ship-basis totals for one period: what the Dashboard / Orders analytics switch shows. */
export async function shipBasisSales(db: Db, companyId: number, from: Date, to: Date, store?: number | null) {
  const [s, r] = await Promise.all([shippedSales(db, companyId, from, to, store), returnsReceived(db, companyId, from, to, store)]);
  return {
    shippedOrders: s.orders,
    shippedNet: s.net,
    discounts: s.discounts,
    gross: s.net + s.discounts,
    returnsParcels: r.parcels,
    returnsValue: r.value,
    net: s.net - r.value,
    /** Returns received ÷ orders shipped, same period (%). */
    rtoRate: s.orders > 0 ? Math.round((r.parcels / s.orders) * 1000) / 10 : null,
  };
}
