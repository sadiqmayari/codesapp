import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CacheService } from '../../../common/services/cache.service';
import { afterDiscountSql, keptOrderSql, returnedOrderSql } from '../../../common/utils/sales';
import { dayBounds, monthDays } from '../../../common/utils/sales-by-ship';
import { FeatureService } from '../../../common/services/feature.service';
import { dayBoosts } from '../../marketing-plan/calendar-math';
import { gapParts, PlanGap } from './plan-gap';
import { GrowthVersionService } from '../services/growth-version.service';
import { AdAccountsService } from '../services/ad-accounts.service';
import { addDays, chunk, dayList, localYmd, n, offsetMinutes, zoneOffset } from '../growth.util';
import { forecastSeries } from '../attribution/forecast-math';
import { pace } from '../attribution/target-math';
import {
  Basis, Brand, brandOf, brandProblems, CatalogVariant, convert, dayShares, groupProducts, keepRate, openBundles, ProductGroup, SaleRow,
  splitRest, suggestLink, titleKey, totalNet, weekdayIndex,
} from './target-plan';

export interface BrandInput { id?: number; name: string; kind: 'store' | 'products' | 'rest'; storeId?: number; productKeys?: string[] }
export interface TargetItem {
  brandId: number;
  month: string;
  basis?: Basis;
  amount?: number | null;
  /** Typed only when there is too little history to know it. */
  keepRate?: number | null;
  adRatio?: number | null;
  reach?: number | null;
  content?: number | null;
}
export interface ProductItem { key: string; units: number | null; adBudget?: number | null; sizes?: Array<{ label: string; units: number }> | null }

interface Snapshot { basis: Basis; amount: number | null; keepRate: number | null; adRatio: number | null; reach: number | null; content: number | null }
interface ProductSnapshot { units: number | null; adBudget: number | null; avgPrice: number; sizes: Array<{ label: string; units: number }> | null; title: string; keys: string[] }

interface Catalogue {
  variants: Map<string, CatalogVariant>;
  groups: ProductGroup[];
  /** product key → its group. */
  groupOf: Map<string, ProductGroup>;
  /** "<store>:<handle>" and "*:<handle>" → product key. */
  handles: Map<string, string>;
  items: Map<string, number[]>;
}
interface Ctx {
  companyId: number;
  offMin: number;
  offset: string;
  today: string;
  stores: Array<{ id: number; name: string }>;
  brands: Brand[];
  owned: Map<string, number>;
  cat: Catalogue;
}
/** A sale placed with its brand and product. */
interface Placed extends SaleRow { brandId: number | null; key: string; size: string | null }

const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
const shiftMonth = (m: string, k: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + k, 1)).toISOString().slice(0, 7);
const sum = <T,>(a: T[], f: (x: T) => number) => a.reduce((t, x) => t + f(x), 0);
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canon(x)])) : v ?? null;
/** Same figures, whatever order the database gave the keys back in. */
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const EMPTY: Snapshot = { basis: 'net', amount: null, keepRate: null, adRatio: null, reach: null, content: null };

/**
 * Growth → Targets: sales targets per brand, unit targets and ad budgets per
 * product. The brands' net sum is the workspace's ONE sales target
 * (`sales_targets`, store 0), which Growth, Dashboard and the coach read.
 */
@Injectable()
export class GrowthPlanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly version: GrowthVersionService,
    private readonly accounts: AdAccountsService,
    private readonly features: FeatureService,
  ) {}

  // ── brands + products ──────────────────────────────────────────────────────

  /** First use: one brand per store, carrying over targets already typed in Growth. */
  private async brandsOf(companyId: number, stores: Array<{ id: number; name: string }>): Promise<Brand[]> {
    const read = () => this.prisma.planBrand.findMany({ where: { company_id: companyId }, orderBy: [{ position: 'asc' }, { id: 'asc' }] });
    let rows = await read();
    const live = rows.filter((b) => !b.archived_at);
    const allStores = live.every((b) => b.kind === 'store');
    const missing = allStores ? stores.filter((s) => !rows.some((b) => b.kind === 'store' && b.store_id === s.id)) : [];
    if (missing.length) {
      const first = !rows.length;
      const taken = new Set(rows.map((b) => b.name.toLowerCase()));
      for (const s of missing) {
        let name = s.name.slice(0, 70);
        if (taken.has(name.toLowerCase())) name = `${name} ${s.id}`;
        taken.add(name.toLowerCase());
        await this.prisma.planBrand.createMany({ data: [{ company_id: companyId, name, kind: 'store', store_id: s.id, position: s.id }], skipDuplicates: true });
      }
      rows = await read();
      if (first) await this.carryOver(companyId, rows, stores.length);
    }
    return rows.filter((b) => !b.archived_at).map((b) => ({ id: b.id, name: b.name, kind: b.kind as Brand['kind'], storeId: b.store_id }));
  }

  private async carryOver(companyId: number, brands: Array<{ id: number; store_id: number }>, storeCount: number): Promise<void> {
    const old = await this.prisma.salesTarget.findMany({ where: { company_id: companyId } });
    const only = storeCount === 1 ? brands[0] : undefined;
    const taken = old.flatMap((t) => {
      const b = only ? (t.store_id === 0 ? only : undefined) : brands.find((x) => x.store_id === t.store_id);
      return b ? [{ t, b }] : [];
    });
    if (!taken.length) return;
    await this.prisma.$transaction([
      this.prisma.brandTarget.createMany({
        data: taken.map(({ t, b }) => ({
          company_id: companyId, brand_id: b.id, month: t.month, basis: 'net', amount: t.net_sales_target, updated_by: t.updated_by,
          ad_ratio: t.ad_budget && Number(t.net_sales_target) > 0 ? Math.min(2, Number(t.ad_budget) / Number(t.net_sales_target)) : null,
        })),
        skipDuplicates: true,
      }),
      this.prisma.salesTarget.updateMany({ where: { id: { in: taken.map((x) => x.t.id) } }, data: { from_plan: true } }),
    ]);
  }

  private async catalogue(companyId: number): Promise<Catalogue> {
    const key = `growth-plan:cat:${companyId}`;
    const hit = this.cache.get<Catalogue>(key);
    if (hit) return hit;
    const rows = await this.prisma.$queryRaw<Array<{
      variant: string; product: string; handle: string | null; title: string; size: string | null; store: number; item: number | null; price: unknown; bundle: unknown; comps: unknown;
    }>>`
      SELECT v.shopify_variant_gid variant, p.shopify_product_gid product, p.handle, p.title, v.variant_title size, v.shopify_store_id store,
             v.item_id item, v.price, v.is_bundle bundle, v.bundle_components comps
        FROM inventory_variants v JOIN inventory_products p ON p.id = v.product_id
       WHERE v.company_id = ${companyId}
       ORDER BY v.id`;
    const variants = new Map<string, CatalogVariant>();
    const handles = new Map<string, string>();
    const items = new Map<string, number[]>();
    for (const r of rows) {
      const raw = typeof r.comps === 'string' ? safeJson(r.comps) : r.comps;
      const parts = n(r.bundle) && Array.isArray(raw)
        ? (raw as Array<{ gid?: string; quantity?: number }>).filter((c) => c?.gid).map((c) => ({ variant: String(c.gid), quantity: Math.max(1, Number(c.quantity) || 1) }))
        : [];
      variants.set(r.variant, { variant: r.variant, product: r.product, title: r.title, size: r.size, storeId: Number(r.store), itemId: r.item == null ? null : Number(r.item), price: n(r.price), parts });
      if (r.handle) {
        const h = r.handle.toLowerCase();
        handles.set(`${r.store}:${h}`, r.product);
        if (!handles.has(`*:${h}`)) handles.set(`*:${h}`, r.product);
      }
      if (r.item != null) items.set(r.product, [...(items.get(r.product) ?? []), Number(r.item)]);
    }
    const groups = groupProducts([...variants.values()]);
    const groupOf = new Map(groups.flatMap((g) => g.keys.map((k) => [k, g] as const)));
    const out = { variants, groups, groupOf, handles, items };
    this.cache.set(key, out, 300);
    return out;
  }

  private async ctx(companyId: number): Promise<Ctx> {
    const [company, storeRows, cat, owned] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true, company_name: true } }),
      this.prisma.shopifyStore.findMany({ where: { company_id: companyId, status: 'active' }, select: { id: true, label: true, shop_domain: true, base_url: true }, orderBy: { id: 'asc' } }),
      this.catalogue(companyId),
      this.prisma.planBrandProduct.findMany({ where: { company_id: companyId }, select: { product_key: true, brand_id: true } }),
    ]);
    const stores = storeRows.map((s) => ({ id: s.id, name: s.label || s.shop_domain.replace('.myshopify.com', '') || s.base_url?.replace(/^https?:\/\//, '') || company?.company_name || `Store ${s.id}` }));
    const offset = zoneOffset(company?.timezone ?? null);
    const offMin = offsetMinutes(offset);
    return {
      companyId, offset, offMin, stores, cat,
      today: localYmd(new Date(), offMin),
      brands: await this.brandsOf(companyId, stores),
      owned: new Map(owned.map((o) => [o.product_key, o.brand_id])),
    };
  }

  async saveBrands(companyId: number, userId: number, list: BrandInput[]) {
    const problem = brandProblems(list);
    if (problem) throw new BadRequestException(problem);
    const c = await this.ctx(companyId);
    for (const b of list) {
      if (b.id != null && !c.brands.some((x) => x.id === b.id)) throw new NotFoundException('That brand no longer exists. Refresh and try again.');
      if (b.kind === 'store' && !c.stores.some((s) => s.id === b.storeId)) throw new BadRequestException('Unknown store.');
    }
    await this.prisma.$transaction(async (tx) => {
      const keep = list.flatMap((b) => (b.id != null ? [b.id] : []));
      const gone = c.brands.filter((b) => !keep.includes(b.id));
      // Archived, not deleted: its targets stay. The name is freed for a new brand.
      for (const b of gone) await tx.planBrand.update({ where: { id: b.id }, data: { archived_at: new Date(), name: `${b.name.slice(0, 60)} #${b.id}` } });
      // Two brands may swap names: park them first.
      for (const id of keep) await tx.planBrand.update({ where: { id }, data: { name: `~${id}` } });
      await tx.planBrandProduct.deleteMany({ where: { company_id: companyId } });
      // A name left on an older archived row would block this one.
      await tx.$executeRaw`UPDATE plan_brands SET name = CONCAT(LEFT(name, 60), ' #', id) WHERE company_id = ${companyId} AND archived_at IS NOT NULL AND name IN (${Prisma.join(list.map((b) => b.name.trim()))})`;
      for (const [i, b] of list.entries()) {
        const data = { name: b.name.trim().slice(0, 80), kind: b.kind, store_id: b.kind === 'store' ? (b.storeId as number) : 0, position: i };
        const row = b.id != null ? await tx.planBrand.update({ where: { id: b.id }, data }) : await tx.planBrand.create({ data: { company_id: companyId, ...data } });
        if (b.kind !== 'products') continue;
        const keys = new Set((b.productKeys ?? []).flatMap((k) => c.cat.groupOf.get(k)?.keys ?? [k]));
        await tx.planBrandProduct.createMany({ data: [...keys].map((k) => ({ company_id: companyId, brand_id: row.id, product_key: k.slice(0, 191) })), skipDuplicates: true });
      }
    }, { timeout: 20_000 });
    // The sum has other parts now: redo it from this month on. A number typed earlier is left alone.
    const fresh = await this.ctx(companyId);
    const ahead = await this.prisma.salesTarget.findMany({ where: { company_id: companyId, from_plan: true, month: { gte: c.today.slice(0, 7) } }, select: { month: true } });
    if (ahead.length) {
      const rates = await this.rates(fresh);
      await this.prisma.$transaction((tx) => this.syncTotals(tx, fresh, [...new Set(ahead.map((a) => a.month))], rates, 'leave', userId), { timeout: 20_000 });
    }
    this.version.bump(companyId, 'target');
    return this.brands(companyId);
  }

  /** Brands with their products, for the brands dialog. */
  async brands(companyId: number) {
    const c = await this.ctx(companyId);
    const rows = await this.recent(c);
    const gross = new Map<string, number>();
    const titles = new Map<string, string>();
    for (const r of rows) {
      gross.set(r.key, (gross.get(r.key) ?? 0) + r.gross);
      if (r.key.startsWith('t:')) titles.set(r.key, r.title);
    }
    const list = [
      ...c.cat.groups.filter((g) => !g.bundle).map((g) => ({ key: g.key, title: g.title, storeIds: g.storeIds, sold90: Math.round(gross.get(g.key) ?? 0), brandId: g.keys.map((k) => c.owned.get(k)).find((x) => x != null) ?? null })),
      ...[...titles].map(([key, title]) => ({ key, title, storeIds: [] as number[], sold90: Math.round(gross.get(key) ?? 0), brandId: c.owned.get(key) ?? null })),
    ];
    return { brands: c.brands, stores: c.stores, products: list.sort((a, b) => b.sold90 - a.sold90 || a.title.localeCompare(b.title)) };
  }

  // ── sales ──────────────────────────────────────────────────────────────────

  /** One month of sales per day, store and variant. Money is split inside each order, so it adds up to the order totals exactly. */
  private async monthRows(c: Ctx, month: string): Promise<SaleRow[]> {
    const key = `growth-plan:rows:${c.companyId}:${month}`;
    const hit = this.cache.get<SaleRow[]>(key);
    if (hit) return hit;
    const { from, to } = monthDays(month);
    const b = dayBounds(from, to, c.offMin);
    const rows = await this.prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT d, s, v, MAX(t) t, SUM(q) q, SUM(IF(kept = 1, q, 0)) kq, SUM(g) g, SUM(IF(kept = 1, COALESCE(aft * w / NULLIF(tw, 0), 0), 0)) nt,
              SUM(IF(back = 1, COALESCE(aft * w / NULLIF(tw, 0), 0), 0)) rt, SUM(IF(kept = 0 AND back = 0, COALESCE(aft * w / NULLIF(tw, 0), 0), 0)) cx,
              SUM(COALESCE(g / NULLIF(tg, 0), 0)) ord
         FROM (SELECT DATE_FORMAT(CONVERT_TZ(o.shopify_created_at, '+00:00', ?), '%Y-%m-%d') d, COALESCE(o.shopify_store_id, 0) s, li.v, li.t, li.q,
                      li.q * li.p g, GREATEST(0, li.q * li.p - COALESCE(li.disc, 0)) w,
                      SUM(GREATEST(0, li.q * li.p - COALESCE(li.disc, 0))) OVER (PARTITION BY o.id) tw,
                      SUM(li.q * li.p) OVER (PARTITION BY o.id) tg,
                      ${afterDiscountSql('o')} aft, ${keptOrderSql('o')} kept, ${returnedOrderSql('o')} back
                 FROM shopify_orders o
                 JOIN JSON_TABLE(o.line_items, '$[*]' COLUMNS(
                        v VARCHAR(120) PATH '$.variantId', t VARCHAR(255) PATH '$.title', q INT PATH '$.quantity',
                        p DECIMAL(12,2) PATH '$.price', disc DECIMAL(12,2) PATH '$.lineDiscount')) li
                WHERE o.company_id = ? AND o.shopify_created_at >= ? AND o.shopify_created_at < ?) x
        GROUP BY d, s, v, IF(v IS NULL, t, NULL)`,
      c.offset, c.companyId, b.from, b.to,
    );
    const out: SaleRow[] = rows.map((r) => ({
      day: String(r.d), storeId: n(r.s), variant: r.v ? String(r.v) : null, title: String(r.t ?? ''), units: n(r.q), keptUnits: n(r.kq), gross: n(r.g), net: n(r.nt), cancelled: n(r.cx), returned: n(r.rt), orders: n(r.ord),
    }));
    // Returns keep changing a month for some weeks; after that it is as good as final.
    const age = (Date.parse(`${c.today}T00:00:00Z`) - Date.parse(`${to}T00:00:00Z`)) / 86_400_000;
    this.cache.set(key, out, age > 60 ? 12 * 3600 : age > 0 ? 1800 : 180);
    return out;
  }

  /**
   * Net by ship month, as in Profit & loss: orders handed to a courier in the
   * month (after discount) minus parcels received back in it (at order total).
   */
  private async shipRows(c: Ctx, month: string): Promise<SaleRow[]> {
    const key = `growth-plan:ship:${c.companyId}:${month}`;
    const hit = this.cache.get<SaleRow[]>(key);
    if (hit) return hit;
    const { from, to } = monthDays(month);
    const b = dayBounds(from, to, c.offMin);
    const part = (value: string, where: string) =>
      `SELECT s, v, MAX(t) t, SUM(COALESCE(val * w / NULLIF(tw, 0), 0)) val
         FROM (SELECT p.id pid, COALESCE(o.shopify_store_id, 0) s, li.v, li.t, ${value} val, GREATEST(0, li.q * li.p - COALESCE(li.disc, 0)) w,
                      SUM(GREATEST(0, li.q * li.p - COALESCE(li.disc, 0))) OVER (PARTITION BY p.id) tw
                 FROM shipments p
                 JOIN shopify_orders o ON o.company_id = p.company_id AND o.shopify_order_gid = p.shopify_order_gid
                 JOIN JSON_TABLE(o.line_items, '$[*]' COLUMNS(
                        v VARCHAR(120) PATH '$.variantId', t VARCHAR(255) PATH '$.title', q INT PATH '$.quantity',
                        p DECIMAL(12,2) PATH '$.price', disc DECIMAL(12,2) PATH '$.lineDiscount')) li
                WHERE p.company_id = ? AND ${where}) x
        GROUP BY s, v, IF(v IS NULL, t, NULL)`;
    const [out, back] = await Promise.all([
      this.prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(part(afterDiscountSql('o'), 'p.is_replacement = 0 AND p.booked_at >= ? AND p.booked_at < ?'), c.companyId, b.from, b.to),
      this.prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(part('COALESCE(o.total_price, 0)', 'p.received_at >= ? AND p.received_at < ?'), c.companyId, b.from, b.to),
    ]);
    const row = (sign: number) => (r: Record<string, unknown>): SaleRow => ({ day: from, storeId: n(r.s), variant: r.v ? String(r.v) : null, title: String(r.t ?? ''), units: 0, keptUnits: 0, gross: 0, net: sign * n(r.val), orders: 0 });
    const rows = [...out.map(row(1)), ...back.map(row(-1))];
    this.cache.set(key, rows, to < addDays(c.today, -10) ? 3600 : 300);
    return rows;
  }

  private async sales(c: Ctx, months: string[], ship = false): Promise<Placed[]> {
    const out: Placed[] = [];
    for (const two of chunk(months, 2)) {
      const got = await Promise.all(two.map((m) => (ship ? this.shipRows(c, m) : this.monthRows(c, m))));
      for (const rows of got) {
        for (const r of openBundles(rows, c.cat.variants)) {
          const v = r.variant ? c.cat.variants.get(r.variant) : undefined;
          const g = v ? c.cat.groupOf.get(v.product) : undefined;
          const key = g?.key ?? titleKey(r.title);
          out.push({ ...r, key, title: g?.title ?? r.title, size: v?.size ?? null, brandId: brandOf(c.brands, c.owned, g?.keys ?? [key], r.storeId) });
        }
      }
    }
    return out;
  }

  /** Last 90 days or so: this month and the three before it. */
  private recent(c: Ctx) {
    const m = c.today.slice(0, 7);
    return this.sales(c, [-3, -2, -1, 0].map((k) => shiftMonth(m, k))).then((rows) => {
      const from = addDays(c.today, -90);
      return rows.filter((r) => r.day >= from);
    });
  }

  /** What stays of gross after discounts, cancels and returns: three months that are old enough to be settled. */
  private async rates(c: Ctx): Promise<{ all: number | null; of: Map<number, number | null> }> {
    const m = c.today.slice(0, 7);
    const rows = await this.sales(c, [-4, -3, -2].map((k) => shiftMonth(m, k)));
    const all = keepRate(rows);
    return { all, of: new Map(c.brands.map((b) => [b.id, keepRate(rows.filter((r) => r.brandId === b.id)) ?? all])) };
  }

  // ── reads ──────────────────────────────────────────────────────────────────

  private memo<T>(c: number, key: string, make: () => Promise<T>): Promise<T> {
    const k = `growth:${c}:${this.version.get(c)}:plan:${key}`;
    const hit = this.cache.get<T>(k);
    if (hit) return Promise.resolve(hit);
    return make().then((v) => {
      this.cache.set(k, v, 180);
      return v;
    });
  }

  private snapOf(t: { basis: string; amount: unknown; keep_rate: unknown; ad_ratio: unknown; reach_target: bigint | null; content_target: number | null } | null | undefined): Snapshot {
    if (!t) return { ...EMPTY };
    return {
      basis: t.basis === 'gross' ? 'gross' : 'net', amount: t.amount == null ? null : Number(t.amount), keepRate: t.keep_rate == null ? null : Number(t.keep_rate),
      adRatio: t.ad_ratio == null ? null : Number(t.ad_ratio), reach: t.reach_target == null ? null : Number(t.reach_target), content: t.content_target,
    };
  }

  /** The 12-month grid. */
  async year(companyId: number, year: number) {
    if (!Number.isInteger(year) || year < 2020 || year > 2100) throw new BadRequestException('Pick a year.');
    return this.memo(companyId, `year:${year}`, async () => {
      const c = await this.ctx(companyId);
      const like = { startsWith: `${year}-` };
      const [targets, totals, rates, currency] = await Promise.all([
        this.prisma.brandTarget.findMany({ where: { company_id: companyId, month: like, brand_id: { in: c.brands.map((b) => b.id) } } }),
        this.prisma.salesTarget.findMany({ where: { company_id: companyId, store_id: 0, month: like } }),
        this.rates(c),
        this.accounts.baseCurrency(companyId),
      ]);
      return {
        year, today: c.today, currency, brands: c.brands, stores: c.stores,
        keepRates: Object.fromEntries(c.brands.map((b) => [b.id, rates.of.get(b.id) ?? null])),
        targets: targets.map((t) => {
          const s = this.snapOf(t);
          const rate = s.keepRate ?? rates.of.get(t.brand_id) ?? null;
          return {
            brandId: t.brand_id, month: t.month, ...s,
            net: s.amount == null ? null : convert(s.amount, s.basis, 'net', rate),
            gross: s.amount == null ? null : convert(s.amount, s.basis, 'gross', rate),
          };
        }),
        /** What Growth and Dashboard read today. fromPlan false = typed earlier as one number. */
        totals: totals.map((t) => ({ month: t.month, net: Number(t.net_sales_target), fromPlan: t.from_plan })),
      };
    });
  }

  /** Sales per brand and month: this year so far and the year before. */
  async history(companyId: number, year: number) {
    if (!Number.isInteger(year) || year < 2020 || year > 2100) throw new BadRequestException('Pick a year.');
    return this.memo(companyId, `history:${year}`, async () => {
      const c = await this.ctx(companyId);
      const cur = c.today.slice(0, 7);
      const months = Array.from({ length: 24 }, (_, i) => shiftMonth(`${year - 1}-01`, i)).filter((m) => m <= cur);
      const rows = await this.sales(c, months);
      const acc = new Map<string, { brandId: number; month: string; gross: number; net: number }>();
      for (const r of rows) {
        if (r.brandId == null) continue;
        const k = `${r.brandId}|${r.day.slice(0, 7)}`;
        const e = acc.get(k) ?? { brandId: r.brandId, month: r.day.slice(0, 7), gross: 0, net: 0 };
        e.gross += r.gross;
        e.net += r.net;
        acc.set(k, e);
      }
      return { year, rows: [...acc.values()].map((e) => ({ ...e, gross: Math.round(e.gross), net: Math.round(e.net) })) };
    });
  }

  /** Campaign days from the marketing calendar carry more (or less) of the month, by what the person typed. */
  private async boosts(c: Ctx, from: string, to: string, days: string[], brandId?: number): Promise<Record<string, number>> {
    if (!(await this.features.enabled(c.companyId, 'marketing_plan'))) return {};
    const rows = await this.prisma.marketingEvent.findMany({
      where: { company_id: c.companyId, kind: 'campaign', uplift: { not: null }, starts_on: { lte: new Date(to) }, ends_on: { gte: new Date(from) }, ...(brandId ? { brand_id: { in: [0, brandId] } } : {}) },
      select: { starts_on: true, ends_on: true, uplift: true },
    });
    return dayBoosts(rows.map((e) => ({ from: e.starts_on.toISOString().slice(0, 10), to: e.ends_on.toISOString().slice(0, 10), uplift: Number(e.uplift) })), days);
  }

  /** What some days sold: everything, one brand, or a list of products. */
  async rangeTotals(companyId: number, from: string, to: string, brandId = 0, productKeys: string[] = []) {
    const c = await this.ctx(companyId);
    const months: string[] = [];
    for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = shiftMonth(m, 1)) months.push(m);
    const keys = this.groupKeys(c, productKeys);
    const rows = (await this.sales(c, months)).filter((r) => r.day >= from && r.day <= to && (!brandId || r.brandId === brandId) && (!keys.size || keys.has(r.key)));
    return { gross: Math.round(sum(rows, (r) => r.gross)), units: Math.round(sum(rows, (r) => r.units)), orders: Math.round(sum(rows, (r) => r.orders)) };
  }

  private groupKeys(c: Ctx, productKeys: string[]): Set<string> {
    return new Set(productKeys.map((k) => c.cat.groupOf.get(k)?.key ?? k));
  }

  /** First-ever buyers among the orders of some days that contain the brand or products. */
  async newCustomers(companyId: number, from: string, to: string, brandId = 0, productKeys: string[] = []): Promise<number> {
    const c = await this.ctx(companyId);
    const first = await this.prisma.growthOrderFact.findMany({ where: { company_id: companyId, is_new: true, order_date: { gte: new Date(from), lte: new Date(to) } }, select: { order_gid: true } });
    if (!brandId && !productKeys.length) return first.length;
    const keys = this.groupKeys(c, productKeys);
    let count = 0;
    for (const part of chunk(first.map((f) => f.order_gid), 500)) {
      const orders = await this.prisma.shopifyOrder.findMany({ where: { company_id: companyId, shopify_order_gid: { in: part } }, select: { shopify_store_id: true, line_items: true } });
      for (const o of orders) {
        const lines = (Array.isArray(o.line_items) ? o.line_items : []) as Array<Record<string, unknown>>;
        const rows = openBundles(lines.map((l) => ({ day: '', storeId: o.shopify_store_id ?? 0, variant: l.variantId ? String(l.variantId) : null, title: String(l.title ?? ''), units: 1, keptUnits: 0, gross: 0, net: 0, orders: 0 })), c.cat.variants);
        const hit = rows.some((r) => {
          const g = r.variant ? c.cat.groupOf.get(c.cat.variants.get(r.variant)?.product ?? '') : undefined;
          const key = g?.key ?? titleKey(r.title);
          return (!brandId || brandOf(c.brands, c.owned, g?.keys ?? [key], r.storeId) === brandId) && (!keys.size || keys.has(key));
        });
        if (hit) count++;
      }
    }
    return count;
  }

  /** Every store's id of some products, by the key they are shown under. */
  async productAliases(companyId: number, productKeys: string[]): Promise<Map<string, string[]>> {
    const c = await this.ctx(companyId);
    return new Map(productKeys.map((k) => [k, c.cat.groupOf.get(k)?.keys ?? [k]]));
  }

  /** Names and stock items of some products. */
  async productInfo(companyId: number, productKeys: string[]): Promise<Array<{ key: string; title: string; itemIds: number[] }>> {
    const c = await this.ctx(companyId);
    return [...this.groupKeys(c, productKeys)].map((k) => {
      const g = c.cat.groupOf.get(k);
      return { key: k, title: g?.title ?? k.replace(/^t:/, ''), itemIds: [...new Set((g?.keys ?? [k]).flatMap((x) => c.cat.items.get(x) ?? []))] };
    });
  }

  /** Sales against what the target needed so far, per brand with a target and for all of them, and why. */
  async gaps(companyId: number, month: string): Promise<PlanGap[]> {
    if (!MONTH.test(month)) throw new BadRequestException('month must be YYYY-MM');
    return this.memo(companyId, `gaps:${month}`, async () => {
      const c = await this.ctx(companyId);
      const cur = c.today.slice(0, 7);
      if (month > cur) return [];
      const settled = [-4, -3, -2].map((k) => shiftMonth(cur, k));
      const rows = await this.sales(c, [...new Set([...settled, month])]);
      const views = [];
      for (const b of c.brands) {
        const v = await this.month(companyId, month, b.id);
        if (v.target) views.push({ b, v });
      }
      if (!views.length) return [];
      const shares = (list: Placed[]) => {
        const g = sum(list, (r) => r.gross);
        const cancelled = sum(list, (r) => r.cancelled ?? 0);
        const returned = sum(list, (r) => r.returned ?? 0);
        return { gross: g, orders: sum(list, (r) => r.orders), lost: { discounts: g - sum(list, (r) => r.net) - cancelled - returned, cancelled, returned } };
      };
      const one = (brandId: number, name: string, ids: number[], v: Awaited<ReturnType<GrowthPlanService['month']>>): PlanGap => {
        const mine = rows.filter((r) => r.brandId != null && ids.includes(r.brandId));
        const past = shares(mine.filter((r) => settled.includes(r.day.slice(0, 7)) && r.day.slice(0, 7) !== month));
        const now = shares(mine.filter((r) => r.day.startsWith(month) && (v.state === 'done' || r.day < c.today)));
        // Under 30 settled orders there is no "usual" to compare with.
        const known = past.orders >= 30;
        const part = (x: number) => (known ? x / past.gross : 0);
        const usual = { discounts: part(past.lost.discounts), cancelled: part(past.lost.cancelled), returned: part(past.lost.returned), perOrder: known ? past.gross / past.orders : v.needs.perOrder ?? 0 };
        const expected = v.expectedByNow ?? 0;
        const actual = v.upToYesterday;
        const loss = (k: 'discounts' | 'cancelled' | 'returned') => ({ now: now.gross > 0 ? now.lost[k] / now.gross : 0, usual: known ? usual[k] : now.gross > 0 ? now.lost[k] / now.gross : 0 });
        return {
          brandId, name, basis: v.basis, expected, actual, gap: actual - expected, orders: now.orders, gross: now.gross,
          parts: gapParts({ expected, actual, ...now, usual, settledNet: known && v.basis === 'net' && v.state === 'done' }),
          losses: { discounts: loss('discounts'), cancelled: loss('cancelled'), returned: loss('returned') },
        };
      };
      const list = views.map(({ b, v }) => one(b.id, b.name, [b.id], v));
      // The whole is the sum of its brands when they share a figure; otherwise all brands in net.
      const whole = views.length === c.brands.length ? await this.month(companyId, month) : null;
      const all = whole ? one(0, 'All brands', c.brands.map((b) => b.id), whole) : list.length === 1 ? { ...list[0], brandId: 0 } : null;
      const same = list.every((g) => g.basis === list[0].basis);
      const total = (f: (g: PlanGap) => number) => sum(list, f);
      const added: PlanGap | null = all ?? (same ? one(0, 'All brands', views.map((x) => x.b.id), { ...views[0].v, expectedByNow: total((g) => g.expected), upToYesterday: total((g) => g.actual) }) : null);
      return [...(added ? [added] : []), ...list];
    });
  }

  /** Everything the marketing scorecard needs for a year: targets, sales and ad spend per brand and month. */
  async scoreInputs(companyId: number, year: number, ship: boolean) {
    return this.memo(companyId, `score:${year}:${ship ? 1 : 0}`, async () => {
      const c = await this.ctx(companyId);
      const cur = c.today.slice(0, 7);
      const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
      const past = months.filter((m) => m <= cur);
      const [rows, shipped, rates, targets, currency] = await Promise.all([
        this.sales(c, past),
        ship ? this.sales(c, past, true) : Promise.resolve([] as Placed[]),
        this.rates(c),
        this.prisma.brandTarget.findMany({ where: { company_id: companyId, month: { in: months }, brand_id: { in: c.brands.map((b) => b.id) } } }),
        this.accounts.baseCurrency(companyId),
      ]);
      const key = (b: number, m: string) => `${b}|${m}`;
      const sold = new Map<string, { gross: number; net: number; ship: number }>();
      const put = (r: Placed, k: 'gross' | 'net' | 'ship', v: number) => {
        if (r.brandId == null) return;
        const id = key(r.brandId, r.day.slice(0, 7));
        const e = sold.get(id) ?? { gross: 0, net: 0, ship: 0 };
        e[k] += v;
        sold.set(id, e);
      };
      for (const r of rows) {
        put(r, 'gross', r.gross);
        put(r, 'net', r.net);
      }
      for (const r of shipped) put(r, 'ship', r.net);
      const ads = new Map<string, number>();
      const unlinked = new Map<string, number>();
      for (const m of past) {
        const span = monthDays(m);
        for (const a of await this.spend(c, span.from, m === cur ? c.today : span.to)) {
          if (a.brandId == null) unlinked.set(m, (unlinked.get(m) ?? 0) + a.spend);
          else ads.set(key(a.brandId, m), (ads.get(key(a.brandId, m)) ?? 0) + a.spend);
        }
      }
      return {
        today: c.today, offMin: c.offMin, currency, brands: c.brands, stores: c.stores,
        keepRates: new Map(c.brands.map((b) => [b.id, rates.of.get(b.id) ?? null])),
        cell: (brandId: number, month: string) => {
          const t = this.snapOf(targets.find((x) => x.brand_id === brandId && x.month === month));
          return { target: t, sold: month <= cur ? sold.get(key(brandId, month)) ?? { gross: 0, net: 0, ship: 0 } : null, ads: month <= cur ? ads.get(key(brandId, month)) ?? 0 : null };
        },
        unlinkedAds: (month: string) => unlinked.get(month) ?? 0,
      };
    });
  }

  /** A campaign that changes the daily pace was added, moved or removed. */
  paceChanged(companyId: number) {
    void this.version.bump(companyId, 'target');
  }

  currency(companyId: number) {
    return this.accounts.baseCurrency(companyId);
  }

  /** Brand names only, for people outside Growth. */
  async brandNames(companyId: number): Promise<Array<{ id: number; name: string }>> {
    return (await this.ctx(companyId)).brands.map((b) => ({ id: b.id, name: b.name }));
  }

  /** One month of one brand (or all): pace, what the target needs, products and their ads. */
  async month(companyId: number, month: string, brandId?: number) {
    if (!MONTH.test(month)) throw new BadRequestException('month must be YYYY-MM');
    return this.memo(companyId, `month:${month}:${brandId ?? 0}`, async () => {
      const c = await this.ctx(companyId);
      const brands = brandId ? c.brands.filter((b) => b.id === brandId) : c.brands;
      if (!brands.length) throw new NotFoundException('That brand no longer exists.');
      const ids = new Set(brands.map((b) => b.id));
      const cur = c.today.slice(0, 7);
      const state = month === cur ? 'running' : month < cur ? 'done' : 'ahead';
      const wanted = new Set<string>([shiftMonth(month, -1), shiftMonth(month, -12), ...Array.from({ length: 7 }, (_, i) => shiftMonth(cur, -i)), ...(month <= cur ? [month] : [])].filter((m) => m <= cur));
      const [rowsAll, rates, targetRows, productRows, currency] = await Promise.all([
        this.sales(c, [...wanted].sort()),
        this.rates(c),
        this.prisma.brandTarget.findMany({ where: { company_id: companyId, month, brand_id: { in: [...ids] } } }),
        this.prisma.productTarget.findMany({ where: { company_id: companyId, month, brand_id: { in: [...ids] } }, orderBy: { units: 'desc' } }),
        this.accounts.baseCurrency(companyId),
      ]);
      const rows = rowsAll.filter((r) => r.brandId != null && ids.has(r.brandId));
      const inMonth = rows.filter((r) => r.day.startsWith(month));

      const snaps = brands.map((b) => {
        const s = this.snapOf(targetRows.find((t) => t.brand_id === b.id));
        return { b, s, rate: s.keepRate ?? rates.of.get(b.id) ?? null };
      });
      // Several brands can be typed in different figures: then net is the common one.
      const typed = snaps.filter((x) => x.s.amount != null);
      const basis: Basis = typed.length && typed.every((x) => x.s.basis === 'gross') ? 'gross' : 'net';
      const inBasis = typed.map((x) => convert(x.s.amount as number, x.s.basis, basis, x.rate));
      const target = typed.length && inBasis.every((v) => v != null) ? sum(inBasis, (v) => v as number) : null;
      const complete = typed.length === brands.length;
      const rateOf = new Map(snaps.map((x) => [x.b.id, x.rate]));
      // A running month still holds returns that have not come back: count it at the store's usual share.
      const valueOf = (r: Placed) => (basis === 'gross' ? r.gross : state === 'done' ? r.net : r.gross * (rateOf.get(r.brandId as number) ?? 1));

      const span = monthDays(month);
      const days = dayList(span.from, span.to);
      const perDay = new Map<string, number>();
      for (const r of inMonth) perDay.set(r.day, (perDay.get(r.day) ?? 0) + valueOf(r));
      const grossDay = new Map<string, number>();
      for (const r of rows) grossDay.set(r.day, (grossDay.get(r.day) ?? 0) + r.gross);
      const firstDay = `${shiftMonth(cur, -6)}-01`;
      const history = dayList(firstDay, addDays(c.today, -1)).map((date) => ({ date, value: grossDay.get(date) ?? 0 }));
      const shares = dayShares(days, weekdayIndex(history), await this.boosts(c, span.from, span.to, days, brandId));
      const doneDays = state === 'done' ? days.length : state === 'ahead' ? 0 : days.filter((d) => d < c.today).length;
      const shareDone = sum(shares.slice(0, doneDays), (x) => x);
      const soFar = sum(inMonth, valueOf);
      const upToYesterday = state === 'done' ? soFar : sum(inMonth.filter((r) => r.day < c.today), valueOf);

      let pacing: ReturnType<typeof pace> | null = null;
      let projected: { p10: number; p50: number; p90: number } | null = null;
      if (state === 'running') {
        const g = sum(inMonth, (r) => r.gross);
        const blend = basis === 'gross' ? 1 : g > 0 ? soFar / g : rates.all ?? 1;
        const fc = forecastSeries(history, dayList(c.today, span.to), grossDay.get(c.today) ?? 0);
        const end = (f: 'lo' | 'mid' | 'hi') => upToYesterday + sum(fc, (p) => p[f]) * blend;
        projected = { p10: end('lo'), p50: end('mid'), p90: end('hi') };
        const week = history.slice(-7);
        if (target) pacing = pace({ target, soFar, daysLeft: days.length - doneDays - 1, ...projected, recentPerDay: (sum(week, (p) => p.value) / Math.max(1, week.length)) * blend });
      }

      const from90 = addDays(c.today, -90);
      const last90 = rows.filter((r) => r.day >= from90);
      const totalOf = (m: string) => {
        const x = rows.filter((r) => r.day.startsWith(m));
        return x.length ? { month: m, gross: Math.round(sum(x, (r) => r.gross)), net: Math.round(sum(x, (r) => r.net)) } : null;
      };
      const targetGross = target == null ? null : basis === 'gross' ? target : sum(typed, (x) => convert(x.s.amount as number, x.s.basis, 'gross', x.rate) ?? 0);
      const perOrder = (() => {
        const o = sum(last90, (r) => r.orders);
        return o > 0 ? sum(last90, (r) => r.gross) / o : null;
      })();
      const adBudget = typed.some((x) => x.s.adRatio != null) ? sum(typed, (x) => (x.s.amount as number) * (x.s.adRatio ?? 0)) : null;

      const ads = await this.spend(c, span.from, state === 'running' ? c.today : span.to, state === 'ahead');
      const products = await this.products(c, productRows, inMonth, last90, ads, basis, rateOf);
      const listedKeys = new Set(productRows.flatMap((p) => keysOf(p.product_keys)));
      const notListed = new Map<string, { key: string; title: string; units90: number; gross90: number }>();
      for (const r of last90) {
        if (listedKeys.has(r.key)) continue;
        const e = notListed.get(r.key) ?? { key: r.key, title: r.title, units90: 0, gross90: 0 };
        e.units90 += r.units;
        e.gross90 += r.gross;
        notListed.set(r.key, e);
      }
      const sales = splitRest(target, products.map((p) => p.salesTarget));
      const money = splitRest(adBudget, products.map((p) => p.adBudget ?? 0));
      const mine = ads.filter((a) => a.brandId != null && ids.has(a.brandId));
      const listedSpend = sum(products, (p) => p.spend);
      const unsure = ads.filter((a) => a.brandId == null);
      return {
        month, state, currency, basis, brandId: brandId ?? null, complete,
        target, targetGross, soFar: Math.round(soFar), shareDone, expectedByNow: target == null ? null : target * shareDone, upToYesterday: Math.round(upToYesterday),
        pacing, projected,
        days: days.map((d, i) => ({ date: d, share: shares[i], value: d <= c.today ? Math.round(perDay.get(d) ?? 0) : null })),
        needs: {
          orders: targetGross && perOrder ? Math.round(targetGross / perOrder) : null, perOrder: perOrder ? Math.round(perOrder) : null, daysInMonth: days.length,
          adBudget: adBudget == null ? null : Math.round(adBudget),
          reach: typed.length || targetRows.length ? sum(snaps, (x) => x.s.reach ?? 0) || null : null,
          content: sum(snaps, (x) => x.s.content ?? 0) || null,
          lastMonth: totalOf(shiftMonth(month, -1)), lastYear: totalOf(shiftMonth(month, -12)),
          best: bestMonth(rows, cur),
        },
        products,
        others: {
          sales: sales.rest == null ? null : Math.round(sales.rest), salesOver: Math.round(sales.over),
          adBudget: money.rest == null ? null : Math.round(money.rest), adBudgetOver: Math.round(money.over),
          spend: Math.round(sum(mine, (a) => a.spend) - listedSpend),
        },
        addable: [...notListed.values()].filter((p) => p.units90 > 0).sort((a, b) => b.gross90 - a.gross90).slice(0, 40).map((p) => ({ ...p, units90: Math.round(p.units90), gross90: Math.round(p.gross90) })),
        ads: { total: Math.round(sum(mine, (a) => a.spend)), unlinked: Math.round(sum(unsure, (a) => a.spend)), all: Math.round(sum(ads, (a) => a.spend)) },
      };
    });
  }

  private async products(
    c: Ctx,
    targets: Array<{ brand_id: number; product_key: string; product_keys: unknown; title: string; units: number; ad_budget: unknown; avg_price: unknown; sizes: unknown }>,
    inMonth: Placed[], last90: Placed[], ads: SpendRow[], basis: Basis, rateOf: Map<number, number | null>,
  ) {
    const stock = await this.stock(c, targets.flatMap((t) => keysOf(t.product_keys)));
    return targets.map((t) => {
      const keys = new Set(keysOf(t.product_keys));
      const g = c.cat.groupOf.get(t.product_key);
      const key = g?.key ?? t.product_key;
      const mine = inMonth.filter((r) => r.key === key || keys.has(r.key));
      const unitsOf = (r: Placed) => (basis === 'gross' ? r.units : r.keptUnits);
      const spend = sum(ads.filter((a) => a.key != null && (a.key === key || keys.has(a.key))), (a) => a.spend);
      const sold = sum(mine, unitsOf);
      const gross = t.units * n(t.avg_price);
      const counted = [...keys].map((k) => stock.get(k)).filter((x): x is number => x != null);
      const sizes = Array.isArray(t.sizes) ? (t.sizes as Array<{ label: string; units: number }>) : null;
      return {
        key, title: g?.title ?? t.title, brandId: t.brand_id, units: t.units, avgPrice: Math.round(n(t.avg_price)),
        salesTarget: Math.round(basis === 'gross' ? gross : gross * (rateOf.get(t.brand_id) ?? 1)),
        adBudget: t.ad_budget == null ? null : Number(t.ad_budget),
        sold: Math.round(sold), soldToYesterday: Math.round(sum(mine.filter((r) => r.day < c.today), unitsOf)), spend: Math.round(spend),
        stock: counted.length ? Math.max(...counted) : null,
        sizes: (g?.sizes ?? []).length > 1
          ? g!.sizes.map((label) => ({ label, units: sizes?.find((s) => s.label === label)?.units ?? null, sold: Math.round(sum(mine.filter((r) => (r.size ?? '').trim() === label), unitsOf)) }))
          : [],
        units90: Math.round(sum(last90.filter((r) => r.key === key || keys.has(r.key)), (r) => r.units)),
      };
    });
  }

  /** Ready to sell per product: counted stock only, the same pool whatever store lists it. */
  private async stock(c: Ctx, productKeys: string[]): Promise<Map<string, number>> {
    const items = [...new Set(productKeys.flatMap((k) => c.cat.items.get(k) ?? []))];
    if (!items.length) return new Map();
    const rows = await this.prisma.$queryRaw<Array<{ id: number; q: unknown }>>`
      SELECT i.id, COALESCE(SUM(l.available - l.committed), 0) q
        FROM inventory_items i LEFT JOIN inventory_levels l ON l.company_id = i.company_id AND l.item_id = i.id
       WHERE i.company_id = ${c.companyId} AND i.counted_at IS NOT NULL AND i.id IN (${Prisma.join(items)})
       GROUP BY i.id`;
    const q = new Map(rows.map((r) => [Number(r.id), Math.max(0, n(r.q))]));
    return new Map(productKeys.flatMap((k) => {
      const own = [...new Set(c.cat.items.get(k) ?? [])].filter((id) => q.has(id));
      return own.length ? [[k, sum(own, (id) => q.get(id) as number)] as const] : [];
    }));
  }

  // ── writes ─────────────────────────────────────────────────────────────────

  async setTargets(companyId: number, userId: number, items: TargetItem[], replaceTotals: boolean) {
    if (!items.length || items.length > 240) throw new BadRequestException('Nothing to save.');
    const c = await this.ctx(companyId);
    const rates = await this.rates(c);
    for (const i of items) {
      if (!MONTH.test(i.month)) throw new BadRequestException('month must be YYYY-MM');
      if (!c.brands.some((b) => b.id === i.brandId)) throw new NotFoundException('That brand no longer exists. Refresh and try again.');
    }
    await this.prisma.$transaction(async (tx) => {
      for (const i of items) {
        const key = { company_id_brand_id_month: { company_id: companyId, brand_id: i.brandId, month: i.month } };
        const before = this.snapOf(await tx.brandTarget.findUnique({ where: key }));
        const after: Snapshot = {
          basis: i.basis ?? before.basis,
          amount: i.amount === undefined ? before.amount : i.amount || null,
          keepRate: i.keepRate === undefined ? before.keepRate : i.keepRate,
          adRatio: i.adRatio === undefined ? before.adRatio : i.adRatio,
          reach: i.reach === undefined ? before.reach : i.reach || null,
          content: i.content === undefined ? before.content : i.content || null,
        };
        // The rate is fixed when a target is saved, so a saved target never moves by itself.
        if (after.amount == null) after.keepRate = null;
        else if (i.keepRate == null && (after.keepRate == null || i.amount !== undefined || i.basis !== undefined)) after.keepRate = rates.of.get(i.brandId) ?? after.keepRate;
        if (after.amount != null && after.basis === 'gross' && after.keepRate == null) {
          throw new BadRequestException({ code: 'KEEP_RATE_NEEDED', message: 'There is too little sales history to turn gross into net. Type what share of gross sales usually stays.' });
        }
        await this.writeBrand(tx, companyId, userId, i.brandId, i.month, before, after, c);
      }
      await this.syncTotals(tx, c, [...new Set(items.map((i) => i.month))], rates, replaceTotals ? 'replace' : 'ask', userId);
    }, { timeout: 30_000 });
    this.version.bump(companyId, 'target');
    return { ok: true };
  }

  private async writeBrand(tx: Prisma.TransactionClient, companyId: number, userId: number, brandId: number, month: string, before: Snapshot, after: Snapshot, c: Ctx, log = true) {
    if (same(before, after)) return;
    const data = {
      basis: after.basis, amount: after.amount, keep_rate: after.keepRate, ad_ratio: after.adRatio,
      reach_target: after.reach == null ? null : BigInt(Math.round(after.reach)), content_target: after.content, updated_by: userId,
    };
    await tx.brandTarget.upsert({
      where: { company_id_brand_id_month: { company_id: companyId, brand_id: brandId, month } },
      create: { company_id: companyId, brand_id: brandId, month, ...data },
      update: data,
    });
    if (log) {
      await tx.targetChange.create({
        data: {
          company_id: companyId, user_id: userId, kind: 'brand', ref: `${brandId}`, brand_id: brandId, month, label: c.brands.find((b) => b.id === brandId)?.name ?? 'Brand',
          old_value: before as unknown as Prisma.InputJsonValue, new_value: after as unknown as Prisma.InputJsonValue,
        },
      });
    }
  }

  /** Keep the workspace's one net target (and a store-brand's own) in step with the brands. */
  private async syncTotals(tx: Prisma.TransactionClient, c: Ctx, months: string[], rates: { of: Map<number, number | null> }, old_: 'ask' | 'replace' | 'leave', userId: number) {
    const targets = await tx.brandTarget.findMany({ where: { company_id: c.companyId, month: { in: months }, brand_id: { in: c.brands.map((b) => b.id) } } });
    const old = await tx.salesTarget.findMany({ where: { company_id: c.companyId, month: { in: months } } });
    const conflicts: Array<{ month: string; old: number; new: number }> = [];
    for (const month of months) {
      const net = new Map<number, number | null>();
      const budget = new Map<number, number>();
      for (const t of targets.filter((x) => x.month === month)) {
        const s = this.snapOf(t);
        if (s.amount == null) continue;
        net.set(t.brand_id, convert(s.amount, s.basis, 'net', s.keepRate ?? rates.of.get(t.brand_id) ?? null));
        if (s.adRatio != null) budget.set(t.brand_id, s.amount * s.adRatio);
      }
      const put = async (storeId: number, value: number | null, ad: number | null) => {
        const row = old.find((o) => o.month === month && o.store_id === storeId);
        if (value == null) {
          if (!row?.from_plan) return;
          // Some brands still have a target: the workspace keeps its last number until the sum is whole again.
          if (storeId === 0 && net.size) await tx.salesTarget.update({ where: { id: row.id }, data: { from_plan: false } });
          else await tx.salesTarget.delete({ where: { id: row.id } });
          return;
        }
        const v = Math.round(value * 100) / 100;
        if (row && !row.from_plan && Math.abs(Number(row.net_sales_target) - v) >= 1 && old_ !== 'replace') {
          if (old_ === 'ask') conflicts.push({ month, old: Number(row.net_sales_target), new: v });
          return;
        }
        const data = { net_sales_target: v, ad_budget: ad ?? row?.ad_budget ?? null, from_plan: true, updated_by: userId };
        await tx.salesTarget.upsert({
          where: { company_id_month_store_id: { company_id: c.companyId, month, store_id: storeId } },
          create: { company_id: c.companyId, month, store_id: storeId, ...data },
          update: data,
        });
      };
      await put(0, totalNet(c.brands, net), budget.size ? sum([...budget.values()], (x) => x) : null);
      if (c.stores.length > 1) for (const b of c.brands.filter((x) => x.kind === 'store')) await put(b.storeId, net.get(b.id) ?? null, budget.get(b.id) ?? null);
    }
    if (conflicts.length) {
      throw new ConflictException({
        code: 'REPLACE_TOTAL',
        message: 'A target for the whole workspace was typed earlier. Saving replaces it with the sum of your brands.',
        details: conflicts,
      });
    }
  }

  async setProducts(companyId: number, userId: number, month: string, items: ProductItem[]) {
    if (!MONTH.test(month)) throw new BadRequestException('month must be YYYY-MM');
    if (!items.length || items.length > 100) throw new BadRequestException('Nothing to save.');
    const c = await this.ctx(companyId);
    const last90 = await this.recent(c);
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.productTarget.findMany({ where: { company_id: companyId, month } });
      for (const i of items) {
        const g = c.cat.groupOf.get(i.key);
        const sold = last90.filter((r) => r.key === (g?.key ?? i.key));
        const was = existing.find((t) => t.product_key === i.key || t.product_key === g?.key || keysOf(t.product_keys).some((k) => k === i.key || g?.keys.includes(k)));
        if (!g && !sold.length && !was) throw new NotFoundException('That product was not found. Refresh and try again.');
        if (g?.bundle) throw new BadRequestException('A bundle has no target of its own: its products are counted one by one.');
        const keys = g?.keys ?? [i.key];
        const stores = [...new Map(sold.map((r) => [r.storeId, 0])).keys()];
        const brandId = brandOf(c.brands, c.owned, keys, stores[0] ?? g?.storeIds[0] ?? 0) ?? was?.brand_id;
        if (brandId == null) throw new BadRequestException('This product is not in any brand yet. Add it to a brand first.');
        const u = sum(sold, (r) => r.units);
        const list = keys.flatMap((k) => [...c.cat.variants.values()].filter((v) => v.product === k && v.price > 0).map((v) => v.price));
        const avg = u > 0 ? sum(sold, (r) => r.gross) / u : list.length ? Math.min(...list) : 0;
        const title = (g?.title ?? sold[0]?.title ?? was?.title ?? i.key).slice(0, 255);
        const before = productSnap(was);
        const units = i.units == null ? null : Math.round(i.units);
        const sizes = i.sizes === undefined ? before?.sizes ?? null : i.sizes?.length ? i.sizes.map((s) => ({ label: s.label.slice(0, 120), units: Math.round(s.units) })) : null;
        if (units && sizes && sum(sizes, (s) => s.units) > units) throw new BadRequestException(`The sizes of ${title} add up to more than its ${units} units.`);
        const after: ProductSnapshot | null = !units ? null : {
          units, adBudget: i.adBudget === undefined ? before?.adBudget ?? null : i.adBudget, avgPrice: Math.round(avg * 100) / 100, sizes, title, keys,
        };
        await this.writeProduct(tx, companyId, userId, brandId, month, was?.product_key ?? keys[0], before, after);
      }
    }, { timeout: 30_000 });
    this.version.bump(companyId, 'target');
    return { ok: true };
  }

  private async writeProduct(tx: Prisma.TransactionClient, companyId: number, userId: number, brandId: number, month: string, ref: string, before: ProductSnapshot | null, after: ProductSnapshot | null, log = true) {
    if (same(before, after)) return;
    const where = { company_id_month_product_key: { company_id: companyId, month, product_key: ref } };
    if (!after) await tx.productTarget.deleteMany({ where: { company_id: companyId, month, product_key: ref } });
    else {
      const data = {
        brand_id: brandId, product_keys: after.keys, title: after.title, units: after.units as number, ad_budget: after.adBudget, avg_price: after.avgPrice,
        sizes: after.sizes ? (after.sizes as unknown as Prisma.InputJsonValue) : Prisma.DbNull, updated_by: userId,
      };
      await tx.productTarget.upsert({ where, create: { company_id: companyId, month, product_key: ref, ...data }, update: data });
    }
    if (log) {
      await tx.targetChange.create({
        data: {
          company_id: companyId, user_id: userId, kind: 'product', ref, brand_id: brandId, month, label: (after ?? before)?.title ?? 'Product',
          old_value: before ? (before as unknown as Prisma.InputJsonValue) : Prisma.DbNull, new_value: after ? (after as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
        },
      });
    }
  }

  async changes(companyId: number) {
    const rows = await this.prisma.targetChange.findMany({ where: { company_id: companyId }, orderBy: { id: 'desc' }, take: 60 });
    const users = await this.prisma.user.findMany({ where: { company_id: companyId, id: { in: [...new Set(rows.flatMap((r) => (r.user_id ? [r.user_id] : [])))] } }, select: { id: true, name: true } });
    return rows.map((r) => ({
      id: r.id, kind: r.kind, label: r.label, month: r.month, by: users.find((u) => u.id === r.user_id)?.name ?? null, at: r.created_at,
      old: r.old_value, new: r.new_value, undone: r.undone_at != null,
    }));
  }

  async undo(companyId: number, userId: number, id: number, replaceTotals: boolean) {
    const ch = await this.prisma.targetChange.findFirst({ where: { id, company_id: companyId } });
    if (!ch) throw new NotFoundException('Change not found.');
    if (ch.undone_at) throw new ConflictException('This change was already undone.');
    const c = await this.ctx(companyId);
    if (!c.brands.some((b) => b.id === ch.brand_id)) throw new ConflictException('The brand of this change no longer exists.');
    const rates = await this.rates(c);
    const moved = () => new ConflictException('This number was changed again after that. Set it by hand instead.');
    await this.prisma.$transaction(async (tx) => {
      if (ch.kind === 'brand') {
        const now = this.snapOf(await tx.brandTarget.findUnique({ where: { company_id_brand_id_month: { company_id: companyId, brand_id: ch.brand_id, month: ch.month } } }));
        const want = { ...EMPTY, ...(ch.new_value as object) };
        if (!same(now, want)) throw moved();
        await this.writeBrand(tx, companyId, userId, ch.brand_id, ch.month, now, { ...EMPTY, ...(ch.old_value as object) }, c, false);
        await this.syncTotals(tx, c, [ch.month], rates, replaceTotals ? 'replace' : 'ask', userId);
      } else {
        const now = productSnap(await tx.productTarget.findUnique({ where: { company_id_month_product_key: { company_id: companyId, month: ch.month, product_key: ch.ref } } }));
        if (!sameProduct(now, ch.new_value as unknown as ProductSnapshot | null)) throw moved();
        await this.writeProduct(tx, companyId, userId, ch.brand_id, ch.month, ch.ref, now, (ch.old_value as unknown as ProductSnapshot | null) ?? null, false);
      }
      await tx.targetChange.update({ where: { id }, data: { undone_at: new Date() } });
    });
    this.version.bump(companyId, 'target');
    return { ok: true };
  }

  // ── ads ────────────────────────────────────────────────────────────────────

  /** Spend per ad with what it sells: a person's link first, then the product page it opens, then its store when a store is one brand. */
  private async spend(c: Ctx, from: string, to: string, skip = false): Promise<SpendRow[]> {
    if (skip) return [];
    const [rows, links] = await Promise.all([
      this.prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT i.account_id acc, i.platform, i.campaign_id camp, i.ad_id ad, SUM(i.spend_base) spend, a.store_id store,
               MAX(e.name) name, MAX(e.advertised_handle) handle, MAX(e.destination_url) url, MAX(e.creative_thumb_url) thumb, MAX(k.name) campaign
          FROM ad_insights_daily i
          JOIN ad_accounts a ON a.id = i.account_id AND a.company_id = i.company_id
          LEFT JOIN ad_entities e ON e.account_id = i.account_id AND e.level = 'ad' AND e.external_id = i.ad_id
          LEFT JOIN ad_entities k ON k.account_id = i.account_id AND k.level = 'campaign' AND k.external_id = i.campaign_id
         WHERE i.company_id = ${c.companyId} AND i.date >= ${from} AND i.date <= ${to}
         GROUP BY i.account_id, i.platform, i.campaign_id, i.ad_id, a.store_id
        HAVING SUM(i.spend_base) > 0`,
      this.prisma.adProductLink.findMany({ where: { company_id: c.companyId } }),
    ]);
    const byRef = new Map(links.map((l) => [`${l.level}:${l.external_id}`, l]));
    return rows.map((r) => {
      const adId = String(r.ad ?? '');
      const campaignId = String(r.camp ?? '');
      const store = r.store == null ? null : Number(r.store);
      const link = byRef.get(`ad:${adId}`) ?? byRef.get(`campaign:${campaignId}`);
      const handle = r.handle ? String(r.handle).toLowerCase() : null;
      const product = link ? link.product_key : handle ? c.cat.handles.get(`${store}:${handle}`) ?? c.cat.handles.get(`*:${handle}`) ?? null : null;
      const g = product ? c.cat.groupOf.get(product) : undefined;
      // A bundle's page sells several products: it belongs to the brand, not to one of them.
      const key = product && !g?.bundle ? g?.key ?? product : null;
      const brandId = link?.brand_id && c.brands.some((b) => b.id === link.brand_id)
        ? link.brand_id
        : product
          ? brandOf(c.brands, c.owned, g?.keys ?? [product], store ?? g?.storeIds[0] ?? 0)
          : store != null ? c.brands.find((b) => b.kind === 'store' && b.storeId === store)?.id ?? null : c.brands.length === 1 ? c.brands[0].id : null;
      return {
        adId, campaignId, platform: String(r.platform), spend: n(r.spend), name: r.name ? String(r.name) : null, campaign: r.campaign ? String(r.campaign) : null,
        thumb: r.thumb ? String(r.thumb) : null, url: r.url ? String(r.url).split('?')[0] : null, key, brandId, page: !!product, linked: link ? (link.level as 'ad' | 'campaign') : null, title: link?.title ?? g?.title ?? null,
      };
    });
  }

  /** Ads whose product is not known (last 30 days), with a suggestion from the orders they brought. */
  async adLinks(companyId: number) {
    return this.memo(companyId, 'ad-links', async () => {
      const c = await this.ctx(companyId);
      const ads = await this.spend(c, addDays(c.today, -30), c.today);
      const total = sum(ads, (a) => a.spend);
      const open = ads.filter((a) => !a.page && !a.linked && a.adId && !a.adId.startsWith('c:')).sort((a, b) => b.spend - a.spend).slice(0, 40);
      const hints = await this.suggestions(c, open.map((a) => a.adId));
      const saved = await this.prisma.adProductLink.findMany({ where: { company_id: companyId }, orderBy: { id: 'desc' }, take: 100 });
      return {
        total: Math.round(total), known: Math.round(sum(ads.filter((a) => a.page || a.linked), (a) => a.spend)),
        currency: await this.accounts.baseCurrency(companyId),
        ads: open.map((a) => ({
          adId: a.adId, name: a.name ?? 'Ad', campaign: a.campaign, campaignId: a.campaignId, platform: a.platform, thumb: a.thumb, url: a.url, spend: Math.round(a.spend), hint: hints.get(a.adId) ?? null,
        })),
        links: saved.map((l) => ({ id: l.id, level: l.level, name: l.name, title: l.title, brandId: l.brand_id })),
      };
    });
  }

  private async suggestions(c: Ctx, adIds: string[]) {
    const out = new Map<string, { orders: number; productKey: string | null; title: string | null; brandId: number | null; share: number | null }>();
    if (!adIds.length) return out;
    const orders = await this.prisma.$queryRaw<Array<{ ad: string; gid: string }>>`
      SELECT ad_id ad, order_gid gid FROM (
        SELECT ad_id, order_gid, ROW_NUMBER() OVER (PARTITION BY ad_id ORDER BY order_date DESC, id DESC) rn
          FROM growth_attribution
         WHERE company_id = ${c.companyId} AND model = 'last' AND win = 7 AND order_date >= ${addDays(c.today, -60)} AND ad_id IN (${Prisma.join(adIds)})) x
       WHERE rn <= 200`;
    const lines = new Map<string, Array<{ variant: string | null; title: string; units: number; gross: number; storeId: number }>>();
    for (const part of chunk([...new Set(orders.map((o) => o.gid))], 500)) {
      const rows = await this.prisma.shopifyOrder.findMany({ where: { company_id: c.companyId, shopify_order_gid: { in: part } }, select: { shopify_order_gid: true, shopify_store_id: true, line_items: true } });
      for (const r of rows) {
        const list = Array.isArray(r.line_items) ? (r.line_items as Array<Record<string, unknown>>) : [];
        lines.set(r.shopify_order_gid, list.map((l) => ({ variant: l.variantId ? String(l.variantId) : null, title: String(l.title ?? ''), units: n(l.quantity), gross: n(l.quantity) * n(l.price), storeId: r.shopify_store_id ?? 0 })));
      }
    }
    for (const ad of adIds) {
      const mine = orders.filter((o) => o.ad === ad && lines.has(o.gid));
      const rows: SaleRow[] = mine.flatMap((o) => (lines.get(o.gid) ?? []).map((l) => ({ day: '', storeId: l.storeId, variant: l.variant, title: l.title, units: l.units, keptUnits: 0, gross: l.gross, net: 0, orders: 0 })));
      const byProduct = new Map<string, number>();
      const byBrand = new Map<number, number>();
      const titles = new Map<string, string>();
      for (const r of openBundles(rows, c.cat.variants)) {
        const g = r.variant ? c.cat.groupOf.get(c.cat.variants.get(r.variant)?.product ?? '') : undefined;
        const key = g?.key ?? titleKey(r.title);
        titles.set(key, g?.title ?? r.title);
        byProduct.set(key, (byProduct.get(key) ?? 0) + r.gross);
        const b = brandOf(c.brands, c.owned, g?.keys ?? [key], r.storeId);
        if (b != null) byBrand.set(b, (byBrand.get(b) ?? 0) + r.gross);
      }
      const s = suggestLink(mine.length, byProduct, byBrand);
      out.set(ad, {
        orders: mine.length, productKey: s?.type === 'product' ? s.key : null, title: s?.type === 'product' ? titles.get(s.key) ?? null : null,
        brandId: s?.type === 'brand' ? s.brandId : null, share: s ? Math.round(s.share * 100) : null,
      });
    }
    return out;
  }

  async linkAd(companyId: number, userId: number, body: { level: 'ad' | 'campaign'; externalId: string; productKey?: string | null; brandId?: number | null }) {
    const c = await this.ctx(companyId);
    const ent = await this.prisma.adEntity.findFirst({ where: { company_id: companyId, level: body.level, external_id: body.externalId }, select: { name: true } });
    if (!ent) throw new NotFoundException('That ad was not found.');
    if (!!body.productKey === (body.brandId != null)) throw new BadRequestException('Pick a product or a brand.');
    let key: string | null = null;
    let title: string | null = null;
    if (body.productKey) {
      const g = c.cat.groupOf.get(body.productKey);
      const known = g ?? (await this.recent(c)).find((r) => r.key === body.productKey);
      if (!known) throw new NotFoundException('That product was not found.');
      key = g?.key ?? body.productKey;
      title = known.title.slice(0, 255);
    } else if (!c.brands.some((b) => b.id === body.brandId)) throw new NotFoundException('That brand was not found.');
    const data = { name: ent.name?.slice(0, 255) ?? null, product_key: key, title, brand_id: body.productKey ? null : body.brandId, created_by: userId };
    await this.prisma.adProductLink.upsert({
      where: { company_id_level_external_id: { company_id: companyId, level: body.level, external_id: body.externalId } },
      create: { company_id: companyId, level: body.level, external_id: body.externalId, ...data },
      update: data,
    });
    this.version.bump(companyId, 'target');
    return { ok: true };
  }

  async unlinkAd(companyId: number, id: number) {
    const r = await this.prisma.adProductLink.deleteMany({ where: { id, company_id: companyId } });
    if (!r.count) throw new NotFoundException('Link not found.');
    this.version.bump(companyId, 'target');
    return { ok: true };
  }
}

interface SpendRow {
  adId: string; campaignId: string; platform: string; spend: number; name: string | null; campaign: string | null; thumb: string | null; url: string | null;
  /** It opens a known product page (or a person said what it sells). */
  page: boolean;
  key: string | null; brandId: number | null; linked: 'ad' | 'campaign' | null; title: string | null;
}

function keysOf(v: unknown): string[] {
  return Array.isArray(v) ? v.map(String) : [];
}
function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
function productSnap(t: { units: number; ad_budget: unknown; avg_price: unknown; sizes: unknown; title: string; product_keys: unknown } | null | undefined): ProductSnapshot | null {
  if (!t) return null;
  return {
    units: t.units, adBudget: t.ad_budget == null ? null : Number(t.ad_budget), avgPrice: Number(t.avg_price),
    sizes: Array.isArray(t.sizes) ? (t.sizes as Array<{ label: string; units: number }>) : null, title: t.title, keys: keysOf(t.product_keys),
  };
}
/** Key order differs once JSON went through the database, so compare the figures. */
function sameProduct(a: ProductSnapshot | null, b: ProductSnapshot | null): boolean {
  if (!a || !b) return !a && !b;
  const sizes = (s: ProductSnapshot['sizes']) => (s ?? []).map((x) => `${x.label}=${x.units}`).join('|');
  return a.units === b.units && (a.adBudget ?? null) === (b.adBudget ?? null) && sizes(a.sizes) === sizes(b.sizes);
}
function bestMonth(rows: Placed[], current: string) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.day.slice(0, 7), (m.get(r.day.slice(0, 7)) ?? 0) + r.gross);
  m.delete(current);
  const top = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] > 0 ? { month: top[0], gross: Math.round(top[1]) } : null;
}
