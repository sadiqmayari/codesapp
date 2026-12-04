import { BadRequestException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { JobQueueService } from '../../common/services/job-queue.service';
import { runsBackground } from '../../common/utils/process-role';
import { countryIsoOf, registryKey } from '../../common/utils/registry-phone';
import { keptOrderSql, returnedOrderSql } from '../../common/utils/sales';
import { likeContains } from '../../common/utils/search';
import { ContactsService } from './contacts.service';
import { SegmentsService } from './segments.service';
import { tagsOf } from './contact-query';
import {
  CategoryStat,
  PairStat,
  PresetDef,
  ProductStat,
  SegmentSettings,
  THRESHOLD_KEYS,
  ThresholdKey,
  clampThreshold,
  computeThresholds,
  customerPresets,
  mergeSegTags,
  productKeyOf,
  productPresets,
  resolveSegmentSettings,
  resolveThresholds,
  segmentTag,
} from './smart-segments';

export const SEGMENTS_QUEUE = 'segments';
const TICK_MS = 30 * 60_000;
const REFRESH_EVERY_MS = 6 * 3600_000;
const PRODUCTS_EVERY_MS = 20 * 3600_000;
const PRODUCT_LOOKBACK_DAYS = 730;
const BATCH = 500;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const n = (v: unknown) => {
  const x = Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};

interface SegJob {
  companyId: number;
  force?: boolean;
}

/**
 * Smart segments (Dec-2026). Keeps every tenant's auto-created segments,
 * thresholds, `customer_products` table and `seg: …` contact tags in step.
 * Worker-only scheduler (every 30 min, each tenant every 6 h) + on-demand
 * `refresh` jobs from the web container. All rules live in smart-segments.ts.
 */
@Injectable()
export class SmartSegmentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SmartSegmentsService.name);
  private timer: NodeJS.Timeout | null = null;
  private boot: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobQueue: JobQueueService,
    private readonly segments: SegmentsService,
    private readonly contacts: ContactsService,
  ) {}

  onModuleInit(): void {
    this.jobQueue.registerWorker(
      SEGMENTS_QUEUE,
      async (p: unknown) => {
        const job = p as SegJob;
        await this.run(Number(job.companyId), !!job.force);
      },
      1,
      1800,
    );
    if (runsBackground()) {
      this.boot = setTimeout(() => void this.tick(), 3 * 60_000);
      this.timer = setInterval(() => void this.tick(), TICK_MS);
    }
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.boot) clearTimeout(this.boot);
  }

  // ── scheduling ────────────────────────────────────────────────────────

  private async tick(): Promise<void> {
    try {
      const rows = await this.prisma.company.findMany({
        where: { activation_status: 'active' },
        select: { id: true, segment_settings: true },
      });
      const now = Date.now();
      for (const c of rows) {
        const s = resolveSegmentSettings(c.segment_settings);
        if (!s.enabled) continue;
        const last = s.refreshedAt ? Date.parse(s.refreshedAt) : 0;
        if (now - last >= REFRESH_EVERY_MS) await this.enqueue(c.id, false);
      }
    } catch (e) {
      this.logger.warn(`smart segments tick failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async enqueue(companyId: number, force: boolean): Promise<void> {
    await this.jobQueue
      .enqueue(SEGMENTS_QUEUE, { companyId, force } satisfies SegJob, {
        dedupKey: `segments:${companyId}`,
        maxAttempts: 2,
      })
      .catch(() => 0);
  }

  /** First open of the segments screen: build once if it never ran. */
  async kick(companyId: number): Promise<void> {
    const s = await this.settings(companyId);
    if (s.enabled && !s.refreshedAt) await this.enqueue(companyId, true);
  }

  // ── settings ──────────────────────────────────────────────────────────

  async settings(companyId: number): Promise<SegmentSettings> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { segment_settings: true } });
    return resolveSegmentSettings(c?.segment_settings);
  }

  private async saveSettings(companyId: number, s: SegmentSettings): Promise<void> {
    await this.prisma.company.update({
      where: { id: companyId },
      data: { segment_settings: s as unknown as Prisma.InputJsonValue },
    });
  }

  async getSettings(companyId: number) {
    const s = await this.settings(companyId);
    return { ...s, thresholds: resolveThresholds(s) };
  }

  async setSettings(
    companyId: number,
    dto: { enabled?: boolean; autoTags?: boolean; overrides?: Record<string, number | null> },
  ) {
    const s = await this.settings(companyId);
    if (dto.enabled !== undefined) s.enabled = dto.enabled;
    if (dto.autoTags !== undefined) s.autoTags = dto.autoTags;
    if (dto.overrides) {
      for (const [k, v] of Object.entries(dto.overrides)) {
        if (!THRESHOLD_KEYS.includes(k as ThresholdKey)) throw new BadRequestException(`Unknown setting ${k}`);
        if (v === null || v === undefined || (v as unknown) === '') delete s.overrides[k as ThresholdKey];
        else {
          const num = Number(v);
          if (!Number.isFinite(num) || num < 0) throw new BadRequestException(`${k} must be a positive number`);
          s.overrides[k as ThresholdKey] = clampThreshold(k as ThresholdKey, num);
        }
      }
    }
    await this.saveSettings(companyId, s);
    if (s.enabled || dto.autoTags === false) await this.enqueue(companyId, false);
    return this.getSettings(companyId);
  }

  // ── pickers ───────────────────────────────────────────────────────────

  async products(companyId: number, q?: string) {
    const term = q?.trim();
    const like = term ? Prisma.sql` AND product_title LIKE ${likeContains(term)}` : Prisma.empty;
    const rows = await this.prisma.$queryRaw<Array<{ k: string; t: string; b: unknown }>>(Prisma.sql`
      SELECT product_key k, MAX(product_title) t, COUNT(*) b
        FROM customer_products
       WHERE company_id = ${companyId} AND orders > 0${like}
       GROUP BY product_key ORDER BY b DESC, t ASC LIMIT 30`);
    return rows.map((r) => ({ key: r.k, title: r.t, buyers: n(r.b) }));
  }

  async categories(companyId: number) {
    const rows = await this.prisma.$queryRaw<Array<{ c: string; b: unknown }>>(Prisma.sql`
      SELECT category c, COUNT(DISTINCT person_key) b
        FROM customer_products
       WHERE company_id = ${companyId} AND orders > 0 AND category IS NOT NULL AND category <> ''
       GROUP BY category ORDER BY b DESC LIMIT 100`);
    return rows.map((r) => ({ category: r.c, buyers: n(r.b) }));
  }

  /** What one contact bought (Contact 360 chips). */
  async boughtBy(companyId: number, contactId: number) {
    const c = await this.prisma.contact.findFirst({
      where: { id: contactId, company_id: companyId },
      select: { phone: true },
    });
    if (!c?.phone) return [];
    const keys = [...new Set([c.phone, c.phone.replace(/^\+/, '')])];
    const rows = await this.prisma.customerProduct.findMany({
      where: { company_id: companyId, person_key: { in: keys }, orders: { gt: 0 } },
      orderBy: [{ last_bought_at: 'desc' }],
      take: 30,
      select: { product_key: true, product_title: true, units: true, orders: true, returned_units: true, last_bought_at: true },
    });
    return rows.map((r) => ({
      key: r.product_key,
      title: r.product_title,
      units: r.units,
      orders: r.orders,
      returnedUnits: r.returned_units,
      lastBoughtAt: r.last_bought_at,
    }));
  }

  // ── the job ───────────────────────────────────────────────────────────

  async run(companyId: number, force: boolean): Promise<void> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, default_country_code: true, activation_status: true, segment_settings: true },
    });
    if (!company) return;
    const s = resolveSegmentSettings(company.segment_settings);
    if (!s.enabled && !force) {
      if (!s.autoTags) await this.syncTags(companyId, false);
      return;
    }
    const iso = countryIsoOf(company.default_country_code);
    const started = Date.now();

    const productsDue = force || !s.productsAt || started - Date.parse(s.productsAt) >= PRODUCTS_EVERY_MS;
    if (productsDue) {
      try {
        await this.buildProducts(companyId, iso);
        s.productsAt = new Date().toISOString();
      } catch (e) {
        this.logger.warn(`customer_products build failed (company ${companyId}): ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    s.computed = await this.thresholdStats(companyId);
    const t = resolveThresholds(s);
    const presets = [
      ...customerPresets(t, s.computed.currency),
      ...productPresets(await this.productStats(companyId)),
    ];
    await this.syncPresets(companyId, presets);
    await this.refreshCounts(companyId);
    const changed = await this.syncTags(companyId, s.autoTags);

    s.refreshedAt = new Date().toISOString();
    await this.saveSettings(companyId, s);
    if (changed) this.contacts.emitContactUpdated(companyId, 'bulk', 'segments');
    this.logger.log(`smart segments company=${companyId} presets=${presets.length} tagged=${changed} in ${Date.now() - started}ms`);
  }

  /** Numbers for the adaptive thresholds (registry = shared sales definition). */
  private async thresholdStats(companyId: number) {
    const rows = await this.prisma.$queryRaw<Array<{ v: unknown; o: unknown; f: Date | null; l: Date | null; cur: string | null }>>(
      Prisma.sql`SELECT total_order_value v, orders_count o, first_order_at f, last_order_at l, currency cur
                   FROM customers
                  WHERE origin_company_id = ${companyId} AND erased_at IS NULL AND orders_count > 0`,
    );
    const ltvs: number[] = [];
    const gaps: number[] = [];
    const curCount = new Map<string, number>();
    for (const r of rows) {
      ltvs.push(n(r.v));
      const o = n(r.o);
      if (o >= 2 && r.f && r.l) {
        const days = (new Date(r.l).getTime() - new Date(r.f).getTime()) / 86400_000 / (o - 1);
        if (days > 0) gaps.push(days);
      }
      if (r.cur) curCount.set(r.cur, (curCount.get(r.cur) ?? 0) + 1);
    }
    const currency = [...curCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    return computeThresholds({ ltvs, repeatGaps: gaps, currency });
  }

  private async productStats(companyId: number): Promise<{ products: ProductStat[]; categories: CategoryStat[]; pair: PairStat | null }> {
    const prods = await this.prisma.$queryRaw<Array<{ k: string; t: string; b: unknown; r: unknown }>>(Prisma.sql`
      SELECT product_key k, MAX(product_title) t, COUNT(*) b, SUM(CASE WHEN orders >= 2 THEN 1 ELSE 0 END) r
        FROM customer_products
       WHERE company_id = ${companyId} AND orders > 0 AND last_bought_at >= (NOW() - INTERVAL 90 DAY)
       GROUP BY product_key ORDER BY b DESC LIMIT 20`);
    const products = prods.map((p) => ({ key: p.k, title: p.t, buyers: n(p.b), repeatBuyers: n(p.r) }));
    const cats = await this.prisma.$queryRaw<Array<{ c: string; b: unknown }>>(Prisma.sql`
      SELECT category c, COUNT(DISTINCT person_key) b
        FROM customer_products
       WHERE company_id = ${companyId} AND orders > 0 AND category IS NOT NULL AND category <> ''
         AND last_bought_at >= (NOW() - INTERVAL 90 DAY)
       GROUP BY category ORDER BY b DESC LIMIT 10`);
    const categories = cats.map((c) => ({ category: c.c, buyers: n(c.b) }));

    let pair: PairStat | null = null;
    const top = products.slice(0, 5);
    if (top.length >= 2) {
      const keys = top.map((p) => p.key);
      const rows = await this.prisma.$queryRaw<Array<{ a: string; b: string; n: unknown }>>(Prisma.sql`
        SELECT x.product_key a, y.product_key b, COUNT(*) n
          FROM customer_products x
          JOIN customer_products y
            ON y.company_id = x.company_id AND y.person_key = x.person_key AND y.product_key <> x.product_key
         WHERE x.company_id = ${companyId} AND x.orders > 0 AND y.orders > 0
           AND x.product_key IN (${Prisma.join(keys)}) AND y.product_key IN (${Prisma.join(keys)})
         GROUP BY x.product_key, y.product_key ORDER BY n DESC LIMIT 1`);
      const r = rows[0];
      if (r) {
        const pa = top.find((p) => p.key === r.a)!;
        const pb = top.find((p) => p.key === r.b)!;
        // Sell the smaller product to buyers of the bigger one (bigger audience).
        const [a, b] = pa.buyers >= pb.buyers ? [pa, pb] : [pb, pa];
        pair = { a: a.key, aTitle: a.title, b: b.key, bTitle: b.title, together: n(r.n) };
      }
    }
    return { products, categories, pair };
  }

  /**
   * Rebuild `customer_products` for one tenant: one JSON_TABLE shred of the
   * order mirror (line quantities are already the CURRENT ones — order-lines.ts),
   * kept vs returned per the shared sales rules, phones folded with registryKey.
   * Upsert-then-prune, so filters never see an empty table mid-build.
   */
  private async buildProducts(companyId: number, iso: string): Promise<void> {
    const runStart = new Date();
    const rows = await this.prisma.$queryRawUnsafe<Array<{
      phone: string; gid: string | null; title: string | null; category: string | null;
      kept_units: unknown; ret_units: unknown; kept_orders: unknown; f: Date | null; l: Date | null;
    }>>(
      `SELECT o.phone, MAX(ip.shopify_product_gid) gid, li.title, MAX(ii.category) category,
              SUM(CASE WHEN o.kept = 1 THEN COALESCE(li.qty, 1) ELSE 0 END) kept_units,
              SUM(CASE WHEN o.ret = 1 THEN COALESCE(li.qty, 1) ELSE 0 END) ret_units,
              COUNT(DISTINCT CASE WHEN o.kept = 1 THEN o.id END) kept_orders,
              MIN(CASE WHEN o.kept = 1 THEN o.shopify_created_at END) f,
              MAX(CASE WHEN o.kept = 1 THEN o.shopify_created_at END) l
         FROM (SELECT o.id, o.company_id, o.phone, o.line_items, o.shopify_created_at,
                      CASE WHEN ${keptOrderSql('o')} THEN 1 ELSE 0 END kept,
                      CASE WHEN ${returnedOrderSql('o')} THEN 1 ELSE 0 END ret
                 FROM shopify_orders o
                WHERE o.company_id = ? AND o.phone IS NOT NULL AND o.phone <> ''
                  AND o.shopify_created_at >= (NOW() - INTERVAL ${PRODUCT_LOOKBACK_DAYS} DAY)) o
         JOIN JSON_TABLE(o.line_items, '$[*]' COLUMNS(
                variantId VARCHAR(120) PATH '$.variantId',
                title VARCHAR(255) PATH '$.title',
                qty INT PATH '$.quantity'
              )) li
         LEFT JOIN inventory_variants iv
           ON iv.company_id = o.company_id
          AND iv.shopify_variant_gid COLLATE utf8mb4_general_ci = li.variantId COLLATE utf8mb4_general_ci
         LEFT JOIN inventory_products ip ON ip.id = iv.product_id
         LEFT JOIN inventory_items ii ON ii.id = iv.item_id
        GROUP BY o.phone, li.variantId, li.title`,
      companyId,
    );

    type Agg = {
      person: string; product: string; title: string; category: string | null;
      units: number; orders: number; ret: number; f: Date | null; l: Date | null;
    };
    const agg = new Map<string, Agg>();
    for (const r of rows) {
      const person = registryKey(r.phone, iso);
      const product = productKeyOf(r.gid, r.title);
      if (!person || !product) continue;
      const k = `${person}|${product}`;
      const cur = agg.get(k) ?? {
        person, product, title: String(r.title ?? '').slice(0, 255) || product,
        category: null, units: 0, orders: 0, ret: 0, f: null, l: null,
      };
      cur.units += n(r.kept_units);
      cur.ret += n(r.ret_units);
      // Variants of one product in the same order would double count — an
      // upper bound is fine for "bought in N orders".
      cur.orders += n(r.kept_orders);
      if (r.category && !cur.category) cur.category = String(r.category).slice(0, 120);
      const f = r.f ? new Date(r.f) : null;
      const l = r.l ? new Date(r.l) : null;
      if (f && (!cur.f || f < cur.f)) cur.f = f;
      if (l && (!cur.l || l > cur.l)) { cur.l = l; if (r.title) cur.title = String(r.title).slice(0, 255); }
      agg.set(k, cur);
    }

    const list = [...agg.values()];
    for (let i = 0; i < list.length; i += BATCH) {
      const chunk = list.slice(i, i + BATCH);
      const values = chunk.map((a) => Prisma.sql`(${companyId}, ${a.person}, ${a.product}, ${a.title}, ${a.category},
        ${a.units}, ${a.orders}, ${a.ret}, ${a.f}, ${a.l}, ${runStart})`);
      await this.prisma.$executeRaw(Prisma.sql`
        INSERT INTO customer_products
          (company_id, person_key, product_key, product_title, category, units, orders, returned_units,
           first_bought_at, last_bought_at, updated_at)
        VALUES ${Prisma.join(values)}
        ON DUPLICATE KEY UPDATE product_title = VALUES(product_title), category = VALUES(category),
          units = VALUES(units), orders = VALUES(orders), returned_units = VALUES(returned_units),
          first_bought_at = VALUES(first_bought_at), last_bought_at = VALUES(last_bought_at),
          updated_at = VALUES(updated_at)`);
      await pause(150);
    }
    await this.prisma.$executeRaw(Prisma.sql`
      DELETE FROM customer_products WHERE company_id = ${companyId} AND updated_at < ${runStart}`);
  }

  /** Create missing presets, refresh filters, mark the ones that dropped out as stale. */
  private async syncPresets(companyId: number, presets: PresetDef[]): Promise<void> {
    const existing = await this.prisma.segment.findMany({
      where: { company_id: companyId, kind: 'system' },
      select: { id: true, system_key: true, name: true, auto_tag: true, stale: true },
    });
    const byKey = new Map(existing.map((e) => [e.system_key ?? '', e]));
    const live = new Set<string>();
    for (const p of presets) {
      live.add(p.key);
      const filter = p.filter as unknown as Prisma.InputJsonValue;
      const cur = byKey.get(p.key);
      if (!cur) {
        await this.prisma.segment
          .create({
            data: {
              company_id: companyId,
              kind: 'system',
              system_key: p.key,
              name: p.name,
              description: p.description,
              filter,
              // Lifecycle tags by default; product tags only when the tenant asks.
              auto_tag: p.group === 'customer',
              tag: segmentTag(p.name),
            },
          })
          .catch(() => undefined); // P2002 = another run created it
      } else {
        await this.prisma.segment.update({
          where: { id: cur.id },
          data: { filter, description: p.description, stale: false },
        });
      }
    }
    const gone = existing.filter((e) => !live.has(e.system_key ?? '') && !e.stale).map((e) => e.id);
    if (gone.length) {
      await this.prisma.segment.updateMany({
        where: { id: { in: gone }, company_id: companyId },
        data: { stale: true, last_count: null },
      });
    }
  }

  private async refreshCounts(companyId: number): Promise<void> {
    const segs = await this.prisma.segment.findMany({
      where: { company_id: companyId, stale: false },
      select: { id: true, filter: true },
    });
    for (const seg of segs) {
      try {
        const c = await this.segments.countFilter(companyId, SegmentsService.toContactFilter(seg.filter));
        await this.prisma.segment.update({ where: { id: seg.id }, data: { last_count: c, refreshed_at: new Date() } });
      } catch (e) {
        this.logger.warn(`segment ${seg.id} count failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  /**
   * Make every contact's `seg: …` tags equal the segments it is in (enabled,
   * not stale, auto_tag on). `on=false` removes them all. Raw UPDATEs (one per
   * changed contact, batched) — no Prisma middleware fan-out. Returns changes.
   */
  private async syncTags(companyId: number, on: boolean): Promise<number> {
    const want = new Map<number, string[]>();
    if (on) {
      const segs = await this.prisma.segment.findMany({
        where: { company_id: companyId, enabled: true, stale: false, auto_tag: true },
        select: { name: true, tag: true, filter: true },
      });
      for (const seg of segs) {
        const tag = seg.tag || segmentTag(seg.name);
        const ids = await this.segments.resolveIds(companyId, SegmentsService.toContactFilter(seg.filter));
        for (const id of ids) {
          const l = want.get(id) ?? [];
          l.push(tag);
          want.set(id, l);
        }
      }
    }
    const tagged = await this.prisma.$queryRaw<Array<{ id: number }>>(Prisma.sql`
      SELECT id FROM contacts
       WHERE company_id = ${companyId} AND deleted_at IS NULL
         AND LOWER(CAST(tags AS CHAR)) LIKE ${likeContains('"seg: ')}`);
    const ids = [...new Set([...want.keys(), ...tagged.map((r) => Number(r.id))])].sort((a, b) => a - b);

    let changed = 0;
    for (let i = 0; i < ids.length; i += BATCH) {
      const chunk = ids.slice(i, i + BATCH);
      const rows = await this.prisma.contact.findMany({
        where: { company_id: companyId, id: { in: chunk }, deleted_at: null },
        select: { id: true, tags: true },
      });
      const updates: Prisma.Sql[] = [];
      for (const r of rows) {
        const next = mergeSegTags(tagsOf(r.tags), want.get(r.id) ?? []);
        if (!next) continue;
        updates.push(Prisma.sql`UPDATE contacts SET tags = ${JSON.stringify(next)} WHERE id = ${r.id} AND company_id = ${companyId}`);
      }
      for (const u of updates) await this.prisma.$executeRaw(u);
      changed += updates.length;
      if (updates.length) await pause(100);
    }
    return changed;
  }
}
