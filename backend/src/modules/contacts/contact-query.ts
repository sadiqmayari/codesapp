import { Prisma } from '@prisma/client';
import { phoneSearchDigits } from '../../common/utils/contact-phone';
import { likeContains } from '../../common/utils/search';

/**
 * Contacts 360 — THE single contact filter.
 *
 * Every surface that selects contacts by criteria (list, export, bulk-by-filter,
 * segment count/preview/resolve, broadcast audiences) builds its WHERE clause
 * here, in SQL. Tags used to be filtered in JS AFTER pagination, which made
 * pages short/empty and `meta.total` wrong, and segment resolution was capped
 * at 10,000 rows (broadcasts silently truncated). Don't reintroduce JS-side
 * filtering.
 *
 * Tag match = case-insensitive JSON-string match on the serialized array
 * (`LOWER(CAST(tags AS CHAR)) LIKE '%"vip"%'`) — portable across MySQL 8 and
 * MariaDB 11 (prod), and immune to JSON whitespace differences.
 */
export interface ContactFilter {
  search?: string;
  status?: 'active' | 'blocked' | 'archived';
  tags?: string[];
  tagMode?: 'all' | 'any';
  excludeTags?: string[];
  city?: string;
  hasEmail?: boolean;
  optedOut?: boolean;
  lastMessageAfter?: string;
  lastMessageBefore?: string;
  createdAfter?: string;
  createdBefore?: string;
  ids?: number[];
  /** Broadcast use: never include blocked or opted-out contacts. */
  sendableOnly?: boolean;
  /** Show soft-deleted contacts instead of live ones (restore view). */
  deleted?: boolean;

  // ── Smart segments (Dec-2026): what the person BOUGHT ──────────────────
  // Order numbers come from the customer registry (`customers`, shared sales
  // definition: orders = KEPT orders, ltv = NET after discount, returns via
  // rtoSql). Products come from `customer_products`. Both keyed by the
  // contact's canonical phone. Every "days" filter is relative to NOW so a
  // saved segment stays live.
  ordersMin?: number;
  /** Includes people who never ordered (0 ≤ max). */
  ordersMax?: number;
  ltvMin?: number;
  ltvMax?: number;
  aovMin?: number;
  returnedMin?: number;
  /** % of (kept + returned) orders that came back; needs ≥ 2 orders. */
  returnRateMin?: number;
  hasOrders?: boolean;
  lastOrderWithinDays?: number;
  /** Bought before, but nothing in the last N days. */
  noOrderForDays?: number;
  firstOrderWithinDays?: number;
  messagedWithinDays?: number;
  noMessageForDays?: number;
  /** Chat started from a Click-to-WhatsApp ad / post. */
  fromAd?: boolean;
  boughtProducts?: string[];
  productMode?: 'all' | 'any';
  notBoughtProducts?: string[];
  boughtCategories?: string[];
  /** Product / category purchase must be within N days. */
  boughtWithinDays?: number;
  /** Bought the picked product(s) in at least N separate orders (repeat buyers). */
  productOrdersMin?: number;
  /** At least N units from the picked categories. */
  categoryUnitsMin?: number;
}

const like = likeContains;

function tagCond(tag: string): Prisma.Sql {
  const t = tag.trim().toLowerCase();
  // JSON serializes a string as "…" with `"` and `\` escaped.
  const json = JSON.stringify(t);
  return Prisma.sql`LOWER(CAST(tags AS CHAR)) LIKE ${like(json)}`;
}

/** Date bound: a bare `YYYY-MM-DD` "before" covers that WHOLE day. */
function dateBound(v: string, end: boolean): { op: 'gte' | 'lt'; at: Date } | null {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const d = new Date(`${v}T00:00:00.000Z`);
    if (Number.isNaN(d.getTime())) return null;
    if (end) d.setUTCDate(d.getUTCDate() + 1);
    return { op: end ? 'lt' : 'gte', at: d };
  }
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return { op: end ? 'lt' : 'gte', at: end ? new Date(d.getTime() + 1) : d };
}

function range(col: string, after?: string, before?: string): Prisma.Sql[] {
  const out: Prisma.Sql[] = [];
  const c = Prisma.raw(col);
  const a = after ? dateBound(after, false) : null;
  const b = before ? dateBound(before, true) : null;
  if (a) out.push(Prisma.sql`${c} >= ${a.at}`);
  if (b) out.push(Prisma.sql`${c} < ${b.at}`);
  return out;
}

/** WHERE fragment (no leading `WHERE`) — always tenant-scoped. */
const int = (v: unknown, max = 100000): number | null => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : null;
};
const money = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const list = (v: unknown, cap = 20): string[] =>
  Array.isArray(v)
    ? [...new Set(v.map((x) => String(x ?? '').trim()).filter(Boolean))].slice(0, cap)
    : [];
const daysAgo = (n: number) => Prisma.sql`(NOW() - INTERVAL ${n} DAY)`;

/**
 * Registry row of THIS contact. Registry keys never carry '+', so stripping it
 * also matches legacy '+' contacts. Keep it ONE equality: a two-value
 * `IN (phone, REPLACE(phone))` made MariaDB scan the whole registry per
 * contact (10+ min on 64k contacts vs 0.8 s with eq_ref).
 */
const CU_MATCH = Prisma.sql`cu.origin_company_id = contacts.company_id
  AND cu.phone = REPLACE(contacts.phone, '+', '')
  AND cu.erased_at IS NULL`;
/** A KEPT purchase of THIS contact (rows with only returned/cancelled units don't count). */
const CP_MATCH = Prisma.sql`cp.company_id = contacts.company_id
  AND cp.person_key = REPLACE(contacts.phone, '+', '')
  AND cp.orders > 0`;

/** Order + product conditions (the smart-segment half of the filter). */
export function purchaseConds(f: ContactFilter): Prisma.Sql[] {
  const out: Prisma.Sql[] = [];
  const pos: Prisma.Sql[] = [];
  const omin = int(f.ordersMin);
  if (omin != null && omin > 0) pos.push(Prisma.sql`cu.orders_count >= ${omin}`);
  if (f.hasOrders === true) pos.push(Prisma.sql`cu.orders_count > 0`);
  const lmin = money(f.ltvMin);
  if (lmin != null && lmin > 0) pos.push(Prisma.sql`cu.total_order_value >= ${lmin}`);
  const lmax = money(f.ltvMax);
  if (lmax != null) pos.push(Prisma.sql`cu.total_order_value <= ${lmax}`);
  const amin = money(f.aovMin);
  if (amin != null && amin > 0) pos.push(Prisma.sql`cu.avg_order_value >= ${amin}`);
  const rmin = int(f.returnedMin);
  if (rmin != null && rmin > 0) pos.push(Prisma.sql`cu.returned_count >= ${rmin}`);
  const rate = int(f.returnRateMin, 100);
  if (rate != null && rate > 0) {
    pos.push(Prisma.sql`(cu.orders_count + cu.returned_count) >= 2`);
    pos.push(Prisma.sql`cu.returned_count * 100 >= ${rate} * (cu.orders_count + cu.returned_count)`);
  }
  const lw = int(f.lastOrderWithinDays);
  if (lw != null && lw > 0) pos.push(Prisma.sql`cu.last_order_at >= ${daysAgo(lw)}`);
  const nf = int(f.noOrderForDays);
  if (nf != null && nf > 0) pos.push(Prisma.sql`cu.last_order_at < ${daysAgo(nf)}`);
  const fw = int(f.firstOrderWithinDays);
  if (fw != null && fw > 0) pos.push(Prisma.sql`cu.first_order_at >= ${daysAgo(fw)}`);
  if (pos.length) {
    out.push(Prisma.sql`EXISTS (SELECT 1 FROM customers cu WHERE ${CU_MATCH} AND ${Prisma.join(pos, ' AND ')})`);
  }
  const omax = int(f.ordersMax);
  if (omax != null) {
    out.push(Prisma.sql`NOT EXISTS (SELECT 1 FROM customers cu WHERE ${CU_MATCH} AND cu.orders_count > ${omax})`);
  }
  if (f.hasOrders === false) {
    out.push(Prisma.sql`NOT EXISTS (SELECT 1 FROM customers cu WHERE ${CU_MATCH} AND cu.orders_count > 0)`);
  }

  const mw = int(f.messagedWithinDays);
  if (mw != null && mw > 0) out.push(Prisma.sql`contacts.last_message_at >= ${daysAgo(mw)}`);
  const nm = int(f.noMessageForDays);
  if (nm != null && nm > 0) {
    out.push(Prisma.sql`(contacts.last_message_at IS NULL OR contacts.last_message_at < ${daysAgo(nm)})`);
  }
  if (f.fromAd === true || f.fromAd === false) {
    const ad = Prisma.sql`EXISTS (SELECT 1 FROM conversations cv WHERE cv.company_id = contacts.company_id
      AND cv.contact_id = contacts.id AND cv.referral_source_id IS NOT NULL)`;
    out.push(f.fromAd ? ad : Prisma.sql`NOT ${ad}`);
  }

  const bw = int(f.boughtWithinDays);
  const win = bw != null && bw > 0 ? Prisma.sql` AND cp.last_bought_at >= ${daysAgo(bw)}` : Prisma.empty;
  const pom = int(f.productOrdersMin);
  const reps = pom != null && pom > 1 ? Prisma.sql` AND cp.orders >= ${pom}` : Prisma.empty;
  const bought = list(f.boughtProducts);
  if (bought.length) {
    if (f.productMode === 'all') {
      for (const k of bought) {
        out.push(Prisma.sql`EXISTS (SELECT 1 FROM customer_products cp WHERE ${CP_MATCH} AND cp.product_key = ${k}${win}${reps})`);
      }
    } else {
      out.push(Prisma.sql`EXISTS (SELECT 1 FROM customer_products cp WHERE ${CP_MATCH} AND cp.product_key IN (${Prisma.join(bought)})${win}${reps})`);
    }
  }
  const notBought = list(f.notBoughtProducts);
  if (notBought.length) {
    out.push(Prisma.sql`NOT EXISTS (SELECT 1 FROM customer_products cp WHERE ${CP_MATCH} AND cp.product_key IN (${Prisma.join(notBought)}))`);
  }
  const cats = list(f.boughtCategories);
  if (cats.length) {
    const cmin = int(f.categoryUnitsMin);
    if (cmin != null && cmin > 1) {
      out.push(Prisma.sql`(SELECT COALESCE(SUM(cp.units), 0) FROM customer_products cp WHERE ${CP_MATCH}
        AND cp.category IN (${Prisma.join(cats)})${win}) >= ${cmin}`);
    } else {
      out.push(Prisma.sql`EXISTS (SELECT 1 FROM customer_products cp WHERE ${CP_MATCH} AND cp.category IN (${Prisma.join(cats)})${win})`);
    }
  }
  return out;
}

export function contactWhereSql(companyId: number, f: ContactFilter = {}): Prisma.Sql {
  const conds: Prisma.Sql[] = [Prisma.sql`company_id = ${companyId}`];
  conds.push(f.deleted ? Prisma.sql`deleted_at IS NOT NULL` : Prisma.sql`deleted_at IS NULL`);

  if (f.status) conds.push(Prisma.sql`status = ${f.status}`);
  if (f.sendableOnly) {
    conds.push(Prisma.sql`status <> 'blocked'`);
    conds.push(Prisma.sql`opted_out_at IS NULL`);
    // Facebook/Instagram-only contacts have no phone: nothing to WhatsApp.
    conds.push(Prisma.sql`phone <> ''`);
  }

  const q = f.search?.trim();
  if (q) {
    const ors: Prisma.Sql[] = [
      Prisma.sql`name LIKE ${like(q)}`,
      Prisma.sql`email LIKE ${like(q)}`,
    ];
    const digits = phoneSearchDigits(q);
    if (digits) ors.push(Prisma.sql`phone LIKE ${like(digits)}`);
    conds.push(Prisma.sql`(${Prisma.join(ors, ' OR ')})`);
  }

  const tags = (f.tags ?? []).map((t) => t.trim()).filter(Boolean);
  if (tags.length) {
    const parts = tags.map(tagCond);
    conds.push(
      Prisma.sql`(${Prisma.join(parts, f.tagMode === 'any' ? ' OR ' : ' AND ')})`,
    );
  }
  for (const t of (f.excludeTags ?? []).map((x) => x.trim()).filter(Boolean)) {
    conds.push(Prisma.sql`NOT (${tagCond(t)})`);
  }

  if (f.city?.trim()) conds.push(Prisma.sql`city LIKE ${like(f.city.trim())}`);
  if (f.hasEmail === true) conds.push(Prisma.sql`(email IS NOT NULL AND email <> '')`);
  if (f.hasEmail === false) conds.push(Prisma.sql`(email IS NULL OR email = '')`);
  if (f.optedOut === true) conds.push(Prisma.sql`opted_out_at IS NOT NULL`);
  if (f.optedOut === false) conds.push(Prisma.sql`opted_out_at IS NULL`);

  conds.push(...range('last_message_at', f.lastMessageAfter, f.lastMessageBefore));
  conds.push(...range('created_at', f.createdAfter, f.createdBefore));

  conds.push(...purchaseConds(f));

  if (f.ids) {
    const ids = f.ids.filter((n) => Number.isInteger(n));
    conds.push(ids.length ? Prisma.sql`id IN (${Prisma.join(ids)})` : Prisma.sql`1 = 0`);
  }

  return Prisma.join(conds, ' AND ');
}

export type ContactSort = 'name' | 'last_message_at' | 'created_at' | 'id';

/** Whitelisted ORDER BY — never interpolate the raw param. NULLs last. */
export function contactOrderSql(sort?: string, dir?: string): Prisma.Sql {
  const d = dir === 'asc' ? 'ASC' : 'DESC';
  switch (sort) {
    case 'name':
      return Prisma.raw(`name ${d}, id DESC`);
    case 'last_message_at':
      return Prisma.raw(`last_message_at IS NULL, last_message_at ${d}, id DESC`);
    case 'created_at':
      return Prisma.raw(`created_at ${d}, id ${d}`);
    default:
      return Prisma.raw(`id ${d}`);
  }
}

/** Trim, drop empties, cap length/count, case-insensitive de-dupe (first spelling wins). */
export function normalizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const t = raw.trim().slice(0, 50);
    if (!t) continue;
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= 50) break;
  }
  return out;
}

/** Contacts' `tags` JSON → string[] (tolerates null/garbage). */
export function tagsOf(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/** Every smart-segment (purchase) field of {@link ContactFilter}. */
export const PURCHASE_KEYS = [
  'ordersMin', 'ordersMax', 'ltvMin', 'ltvMax', 'aovMin', 'returnedMin', 'returnRateMin',
  'hasOrders', 'lastOrderWithinDays', 'noOrderForDays', 'firstOrderWithinDays',
  'messagedWithinDays', 'noMessageForDays', 'fromAd', 'boughtProducts', 'productMode',
  'notBoughtProducts', 'boughtCategories', 'boughtWithinDays', 'productOrdersMin', 'categoryUnitsMin',
] as const satisfies readonly (keyof ContactFilter)[];

/** Copy the purchase fields that are set (DTO / stored segment blob → filter). */
export function pickPurchase(src: unknown): Partial<ContactFilter> {
  const o = (src && typeof src === 'object' ? src : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of PURCHASE_KEYS) {
    const v = o[k];
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && !v.length) continue;
    out[k] = v;
  }
  return out as Partial<ContactFilter>;
}
