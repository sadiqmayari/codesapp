import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OgService } from '../og/og.service';
import { InboxGateway } from '../inbox/inbox.gateway';
import { GlRadarService, type SnapProduct } from '../growth-lab/services/gl-radar.service';
import {
  activityOf,
  detectOffers,
  detectTech,
  diffProduct,
  discountPct,
  estUnits7,
  isStoreWideBump,
  salesSignalNoisy,
  hostOf,
  momentumOf,
  parseShopifyProducts,
  parseWooProducts,
  resolveCiSettings,
  themeName,
  type AlertKind,
  type Offers,
  type ProductEvent,
  type StoreProduct,
} from './ci-math';

const PAGE = 50;
const MAX_PAGES = 20; // 1,000 products
/** Pause between page reads — be gentle with other people's stores (many rate-limit bots). */
const PAGE_GAP_MS = 1500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DAY = 86_400_000;

const dec = (v: number | null) => (v == null ? null : new Prisma.Decimal(v.toFixed(2)));
const numOf = (v: Prisma.Decimal | null | undefined) => (v == null ? null : Number(v));
const today = () => new Date().toISOString().slice(0, 10);

export interface NewEvent {
  kind: string;
  title: string;
  productId?: number | null;
  adId?: number | null;
  data?: Record<string, unknown>;
}

const KIND_WORDS: Record<string, string> = {
  new_product: 'new products',
  removed: 'products removed',
  price_drop: 'price cuts',
  price_rise: 'price rises',
  sale_start: 'products put on sale',
  sale_end: 'sales ended',
  sold_out: 'products sold out',
  restock: 'products back in stock',
  hot_product: 'products selling fast',
};

/** A store-wide change (e.g. a sale on 300 products) becomes ONE summary line per kind. */
export function foldEvents(events: NewEvent[], max = 12): NewEvent[] {
  const byKind = new Map<string, NewEvent[]>();
  for (const e of events) byKind.set(e.kind, [...(byKind.get(e.kind) ?? []), e]);
  const out: NewEvent[] = [];
  for (const [kind, list] of byKind) {
    if (list.length <= max) {
      out.push(...list);
      continue;
    }
    out.push({
      kind,
      title: `${list.length} ${KIND_WORDS[kind] ?? kind.replace(/_/g, ' ')}`,
      data: {
        count: list.length,
        samples: list.slice(0, 5).map((e) => e.title),
        productIds: list
          .slice(0, 50)
          .map((e) => e.productId)
          .filter(Boolean),
      },
    });
  }
  return out;
}

/**
 * Competitor store tracking (free, public data): products + prices + stock
 * movement from /products.json (Shopify) or the Woo Store API, offers and
 * tools from the home page. Writes ci_products / ci_product_points / ci_events
 * / ci_daily and the Growth Lab daily snapshot.
 */
@Injectable()
export class CiTrackerService {
  private readonly logger = new Logger(CiTrackerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly og: OgService,
    private readonly radar: GlRadarService,
    private readonly gateway: InboxGateway,
  ) {}

  // ── events ───────────────────────────────────────────────────────────────

  /** Store change-log rows; alert-worthy ones are flagged + pushed to owners/admins. */
  async addEvents(companyId: number, competitorId: number, name: string, events: NewEvent[]) {
    if (!events.length) return;
    const co = await this.prisma.company.findUnique({ where: { id: companyId }, select: { ci_settings: true } });
    const alerts = resolveCiSettings(co?.ci_settings).alerts;
    const alertKind = (k: string): AlertKind | null => {
      if (
        k === 'price_drop' ||
        k === 'new_product' ||
        k === 'sale_start' ||
        k === 'sold_out' ||
        k === 'hot_product' ||
        k === 'new_ad' ||
        k === 'proven_ad' ||
        k === 'offer'
      )
        return k;
      return null;
    };
    const rows = events.slice(0, 300).map((e) => {
      const ak = alertKind(e.kind);
      return {
        company_id: companyId,
        competitor_id: competitorId,
        kind: e.kind.slice(0, 24),
        product_id: e.productId ?? null,
        ad_id: e.adId ?? null,
        title: e.title.slice(0, 255),
        data: (e.data ?? undefined) as Prisma.InputJsonValue | undefined,
        alert: !!(ak && alerts[ak]),
      };
    });
    await this.prisma.ciEvent.createMany({ data: rows });
    const flagged = rows.filter((r) => r.alert);
    if (flagged.length) {
      try {
        this.gateway.emitToGrowth(companyId, 'competitors.event', {
          competitorId,
          competitor: name,
          count: flagged.length,
          titles: flagged.slice(0, 3).map((r) => r.title),
        });
      } catch {
        /* sockets never block tracking */
      }
    }
  }

  // ── store ────────────────────────────────────────────────────────────────

  /** Read every product page. `complete` = every page was read (safe to mark missing products removed). */
  async fetchStore(host: string): Promise<{ products: StoreProduct[]; platform: 'shopify' | 'woo' | null; complete: boolean; error: string | null }> {
    const all: StoreProduct[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      if (page > 1) await sleep(PAGE_GAP_MS);
      const r = await this.og.fetchPage(`https://${host}/products.json?limit=${PAGE}&page=${page}`);
      if (!r.ok) {
        if (page === 1) break;
        return { products: all, platform: 'shopify', complete: false, error: null };
      }
      const list = parseShopifyProducts(r.body);
      if (page === 1 && !list.length && !/"products"\s*:/.test(r.body)) break; // not a Shopify store
      all.push(...list);
      if (list.length < PAGE) return { products: all, platform: 'shopify', complete: true, error: null };
    }
    if (all.length) return { products: all, platform: 'shopify', complete: false, error: null };
    // WooCommerce Store API (public).
    for (let page = 1; page <= MAX_PAGES; page++) {
      if (page > 1) await sleep(PAGE_GAP_MS);
      const r = await this.og.fetchPage(`https://${host}/wp-json/wc/store/v1/products?per_page=${PAGE}&page=${page}`);
      if (!r.ok) {
        if (page === 1)
          return {
            products: [],
            platform: null,
            complete: false,
            error: `Could not read the products on ${host}. It may not be a Shopify/WooCommerce store, or it limits automated reading — trying again at the next check.`,
          };
        return { products: all, platform: 'woo', complete: false, error: null };
      }
      const list = parseWooProducts(r.body);
      if (page === 1 && !list.length)
        return { products: [], platform: null, complete: false, error: `${host} is not a Shopify or WooCommerce store we can read` };
      all.push(...list);
      if (list.length < PAGE) return { products: all, platform: 'woo', complete: true, error: null };
    }
    return { products: all, platform: 'woo', complete: false, error: null };
  }

  /** Store reads in the last 7 days (ci_daily.store.polls) and how many of them touched every product at once (noisyPolls). */
  private async readings7(companyId: number, competitorId: number): Promise<{ polls: number; noisy: number }> {
    const since = new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10);
    const rows = await this.prisma.ciDaily.findMany({
      where: { company_id: companyId, competitor_id: competitorId, day: { gte: since } },
      select: { store: true },
    });
    let polls = 0;
    let noisy = 0;
    for (const r of rows) {
      const st = (r.store as Record<string, unknown> | null) ?? {};
      polls += Number(st.polls) || 0;
      noisy += Number(st.noisyPolls) || 0;
    }
    return { polls, noisy };
  }

  async checkStore(
    companyId: number,
    competitorId: number,
    everyHours: number,
  ): Promise<{ ok: boolean; error: string | null; products: number; events: number }> {
    const c = await this.prisma.glCompetitor.findFirst({ where: { id: competitorId, company_id: companyId } });
    if (!c) return { ok: false, error: 'not found', products: 0, events: 0 };
    const host = c.shopify_domain ?? hostOf(c.website);
    if (!host) return { ok: true, error: null, products: 0, events: 0 };
    const now = new Date();
    const read = await this.fetchStore(host);
    if (read.error || !read.products.length) {
      const err = read.error ?? `no products found on ${host}`;
      await this.prisma.glCompetitor.update({ where: { id: c.id }, data: { ci_store_at: now, ci_error: err.slice(0, 500) } });
      return { ok: false, error: err, products: 0, events: 0 };
    }

    const existing = await this.prisma.ciProduct.findMany({ where: { company_id: companyId, competitor_id: c.id } });
    const byHandle = new Map(existing.map((p) => [p.handle, p]));
    const baseline = existing.length === 0; // first read: no "new product" flood
    const events: NewEvent[] = [];
    const seen = new Set<string>();
    const fmt = (v: number | null | undefined) => (v == null ? '—' : Math.round(v).toLocaleString('en-US'));
    const eventTitle = (e: ProductEvent, title: string) => {
      switch (e.kind) {
        case 'new_product':
          return `New product: ${title} (${fmt(e.to)})`;
        case 'removed':
          return `Removed: ${title}`;
        case 'price_drop':
          return `Price cut ${Math.abs(e.pct ?? 0)}%: ${title} ${fmt(e.from)} → ${fmt(e.to)}`;
        case 'price_rise':
          return `Price up ${e.pct ?? 0}%: ${title} ${fmt(e.from)} → ${fmt(e.to)}`;
        case 'sale_start':
          return `On sale ${e.pct ?? 0}% off: ${title}`;
        case 'sale_end':
          return `Sale ended: ${title}`;
        case 'sold_out':
          return `Sold out: ${title}`;
        case 'restock':
          return `Back in stock: ${title}`;
      }
    };

    // A read where most products' updated_at moved together is a store-wide touch (sync app, bulk edit), not sales.
    const movedNow = (p: { handle: string; updatedAt: string | null }) => {
      const prev = byHandle.get(p.handle);
      return !!(prev?.shop_updated_at && p.updatedAt && new Date(p.updatedAt).getTime() > prev.shop_updated_at.getTime());
    };
    const storeWide = !baseline && isStoreWideBump(read.products.filter(movedNow).length, read.products.length);

    for (const p of read.products) {
      if (seen.has(p.handle)) continue;
      seen.add(p.handle);
      const prev = byHandle.get(p.handle) ?? null;
      const cur = { price: p.price, compareAt: p.compareAt, availableVariants: p.availableVariants, variants: p.variants };
      const evs = diffProduct(
        prev
          ? {
              price: numOf(prev.price),
              compareAt: numOf(prev.compare_at),
              availableVariants: prev.available_variants,
              variants: prev.variants,
              removed: !!prev.removed_at,
            }
          : null,
        cur,
      );
      const updatedAt = p.updatedAt ? new Date(p.updatedAt) : null;
      const bumped = !storeWide && movedNow(p);
      const data = {
        title: p.title,
        product_type: p.productType,
        vendor: p.vendor,
        image: p.image,
        tags: p.tags as Prisma.InputJsonValue,
        price: dec(p.price),
        max_price: dec(p.maxPrice),
        compare_at: dec(p.compareAt),
        variants: p.variants,
        available_variants: p.availableVariants,
        inventory: p.inventory,
        shop_created_at: p.createdAt ? new Date(p.createdAt) : null,
        shop_updated_at: updatedAt,
        last_seen: now,
        removed_at: null,
      };
      let productId: number;
      if (prev) {
        await this.prisma.ciProduct.update({ where: { id: prev.id }, data });
        productId = prev.id;
      } else {
        const created = await this.prisma.ciProduct.create({ data: { company_id: companyId, competitor_id: c.id, handle: p.handle, ...data } });
        productId = created.id;
      }
      // A reading is stored only when something moved (stock, price, sale, availability) or it's new.
      if (!prev || bumped || evs.length || (prev.inventory ?? null) !== (p.inventory ?? null)) {
        await this.prisma.ciProductPoint.create({
          data: {
            company_id: companyId,
            product_id: productId,
            at: now,
            price: dec(p.price),
            compare_at: dec(p.compareAt),
            available_variants: p.availableVariants,
            inventory: p.inventory,
            bumped,
          },
        });
      }
      if (!baseline)
        for (const e of evs) events.push({ kind: e.kind, title: eventTitle(e, p.title), productId, data: { ...e, image: p.image, handle: p.handle } });
    }

    if (read.complete) {
      for (const p of existing) {
        if (seen.has(p.handle) || p.removed_at) continue;
        await this.prisma.ciProduct.update({ where: { id: p.id }, data: { removed_at: now } });
        events.push({ kind: 'removed', title: `Removed: ${p.title}`, productId: p.id, data: { handle: p.handle } });
      }
    }

    // Momentum per product from the last 30 days of stored readings.
    const hot = await this.recomputeMomentum(companyId, c.id, everyHours, baseline);
    for (const h of hot) events.push({ kind: 'hot_product', title: `Selling fast: ${h.title}`, productId: h.id, data: { image: h.image } });

    // Daily store stats (+ poll counter for the momentum maths).
    const live = read.products.filter((p) => p.availableVariants > 0);
    const onSale = read.products.filter((p) => discountPct(p) > 0);
    const prices = read.products
      .map((p) => p.price)
      .filter((x): x is number => x != null)
      .sort((a, b) => a - b);
    const day = today();
    const prevDaily = await this.prisma.ciDaily.findUnique({ where: { company_id_competitor_id_day: { company_id: companyId, competitor_id: c.id, day } } });
    const prevStore = (prevDaily?.store as Record<string, unknown> | null) ?? {};
    const polls = (Number(prevStore.polls) || 0) + 1;
    const noisyPolls = (Number(prevStore.noisyPolls) || 0) + (storeWide ? 1 : 0);
    const store = {
      platform: read.platform,
      products: read.products.length,
      live: live.length,
      onSale: onSale.length,
      avgDiscount: onSale.length ? Math.round(onSale.reduce((a, p) => a + discountPct(p), 0) / onSale.length) : 0,
      medianPrice: prices.length ? prices[Math.floor(prices.length / 2)] : null,
      minPrice: prices[0] ?? null,
      maxPrice: prices[prices.length - 1] ?? null,
      new7d: read.products.filter((p) => p.createdAt && now.getTime() - Date.parse(p.createdAt) <= 7 * DAY).length,
      polls,
      noisyPolls,
      complete: read.complete,
    };
    await this.prisma.ciDaily.upsert({
      where: { company_id_competitor_id_day: { company_id: companyId, competitor_id: c.id, day } },
      create: { company_id: companyId, competitor_id: c.id, day, store },
      update: { store },
    });
    // Keep the Growth Lab weekly brief fed.
    const snap: SnapProduct[] = read.products.map((p) => ({
      title: p.title.slice(0, 160),
      handle: p.handle.slice(0, 160),
      price: p.price,
      compareAt: p.compareAt,
      createdAt: p.createdAt,
    }));
    await this.radar.writeSnapshot(companyId, c.id, snap).catch(() => undefined);
    await this.prisma.glCompetitor.update({
      where: { id: c.id },
      data: { ci_store_at: now, ci_error: null, last_checked_at: now, ...(c.shopify_domain ? {} : { shopify_domain: host }) },
    });
    const folded = foldEvents(events);
    await this.addEvents(companyId, c.id, c.name, folded);
    return { ok: true, error: null, products: read.products.length, events: folded.length };
  }

  /** Recompute momentum + 7-day unit range. Returns products that just turned hot. */
  async recomputeMomentum(companyId: number, competitorId: number, everyHours: number, quiet = false) {
    const products = await this.prisma.ciProduct.findMany({
      where: { company_id: companyId, competitor_id: competitorId, removed_at: null },
      select: {
        id: true,
        title: true,
        image: true,
        momentum: true,
        bumps_7d: true,
        est_low_7d: true,
        est_high_7d: true,
        est_basis: true,
        first_seen: true,
        shop_created_at: true,
      },
    });
    if (!products.length) return [];
    const since = new Date(Date.now() - 30 * DAY);
    const pts = await this.prisma.ciProductPoint.findMany({
      where: { company_id: companyId, product_id: { in: products.map((p) => p.id) }, at: { gte: since } },
      select: { product_id: true, at: true, bumped: true, inventory: true, available_variants: true },
    });
    const byProduct = new Map<number, typeof pts>();
    for (const p of pts) byProduct.set(p.product_id, [...(byProduct.get(p.product_id) ?? []), p]);
    const { polls: readings, noisy } = await this.readings7(companyId, competitorId);
    const noisySignal = salesSignalNoisy(noisy, readings);
    const now = new Date();
    const pollsPerDay = Math.max(1, Math.round(24 / Math.max(1, everyHours)));
    const turnedHot: Array<{ id: number; title: string; image: string | null }> = [];
    for (const p of products) {
      const a = activityOf(
        (byProduct.get(p.id) ?? []).map((x) => ({ at: x.at, bumped: x.bumped, inventory: x.inventory, availableVariants: x.available_variants })),
        now,
        readings,
      );
      const born = p.shop_created_at ?? p.first_seen;
      const ageDays = (now.getTime() - born.getTime()) / DAY;
      // Store touches every product on each read → sales can't be read from it (unless it shows stock).
      const blind = noisySignal && a.invDrop7 == null;
      const momentum = blind ? 'unknown' : momentumOf(a, { ageDays, pollsPerDay });
      const est = blind ? { low: 0, high: 0, basis: 'activity' as const } : estUnits7(a);
      const bumps7 = blind ? 0 : a.bumps7;
      if (momentum === p.momentum && bumps7 === p.bumps_7d && est.low === p.est_low_7d && est.high === p.est_high_7d && est.basis === p.est_basis) continue;
      await this.prisma.ciProduct.update({
        where: { id: p.id },
        data: { momentum, bumps_7d: bumps7, est_low_7d: est.low, est_high_7d: est.high, est_basis: est.basis },
      });
      if (!quiet && momentum === 'hot' && p.momentum !== 'hot' && p.momentum !== 'unknown') turnedHot.push({ id: p.id, title: p.title, image: p.image });
    }
    return turnedHot;
  }

  // ── home page: offers + tools + logo ─────────────────────────────────────

  async checkSite(companyId: number, competitorId: number): Promise<{ ok: boolean; error: string | null }> {
    const c = await this.prisma.glCompetitor.findFirst({ where: { id: competitorId, company_id: companyId } });
    if (!c) return { ok: false, error: 'not found' };
    const host = hostOf(c.website) ?? c.shopify_domain;
    if (!host) return { ok: true, error: null };
    const r = await this.og.fetchPage(`https://${host}/`);
    if (!r.ok) {
      await this.prisma.glCompetitor.update({ where: { id: c.id }, data: { ci_site_at: new Date() } });
      return { ok: false, error: `could not read ${host} (${r.reason ?? 'blocked'})` };
    }
    const html = r.body;
    const offers = detectOffers(html);
    const tech = { tools: detectTech(html), theme: themeName(html) };
    const day = today();
    const prev = await this.prisma.ciDaily.findFirst({
      where: { company_id: companyId, competitor_id: c.id, day: { lt: day }, offers: { not: Prisma.AnyNull } },
      orderBy: { day: 'desc' },
    });
    const events: NewEvent[] = [];
    const before = prev?.offers as unknown as Offers | null;
    if (before) {
      if (!before.freeDelivery && offers.freeDelivery)
        events.push({ kind: 'offer', title: 'Started offering free delivery', data: { offer: 'free_delivery' } });
      if (before.freeDelivery && !offers.freeDelivery) events.push({ kind: 'offer', title: 'Stopped free delivery', data: { offer: 'free_delivery_end' } });
      if ((offers.maxPercentOff ?? 0) > (before.maxPercentOff ?? 0))
        events.push({ kind: 'offer', title: `Advertising up to ${offers.maxPercentOff}% off`, data: { offer: 'percent', pct: offers.maxPercentOff } });
      if (!before.bundle && offers.bundle) events.push({ kind: 'offer', title: 'Started a bundle / buy-more deal', data: { offer: 'bundle' } });
      const newBars = offers.announcements.filter((a) => !before.announcements.includes(a));
      if (newBars.length) events.push({ kind: 'offer', title: `New banner: "${newBars[0].slice(0, 120)}"`, data: { offer: 'announcement', text: newBars[0] } });
      const oldTools = new Set((((prev?.tech as Record<string, unknown> | null)?.tools as Array<{ key: string }>) ?? []).map((t) => t.key));
      const added = tech.tools.filter((t) => !oldTools.has(t.key));
      if (oldTools.size && added.length)
        events.push({ kind: 'tech', title: `Added ${added.map((t) => t.label).join(', ')}`, data: { tools: added.map((t) => t.key) } });
    }
    await this.prisma.ciDaily.upsert({
      where: { company_id_competitor_id_day: { company_id: companyId, competitor_id: c.id, day } },
      create: {
        company_id: companyId,
        competitor_id: c.id,
        day,
        offers: offers as unknown as Prisma.InputJsonValue,
        tech: tech as unknown as Prisma.InputJsonValue,
      },
      update: { offers: offers as unknown as Prisma.InputJsonValue, tech: tech as unknown as Prisma.InputJsonValue },
    });
    const logo = c.logo ?? this.logoOf(html, host);
    await this.prisma.glCompetitor.update({ where: { id: c.id }, data: { ci_site_at: new Date(), ...(logo && !c.logo ? { logo } : {}) } });
    await this.addEvents(companyId, c.id, c.name, events);
    return { ok: true, error: null };
  }

  private logoOf(html: string, host: string): string | null {
    const og =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
      html.match(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']([^"']+)["']/i)?.[1];
    if (!og) return null;
    const u = og.startsWith('//') ? `https:${og}` : og.startsWith('/') ? `https://${host}${og}` : og;
    return /^https:\/\//.test(u) ? u.slice(0, 500) : null;
  }

  /** Drop readings older than 120 days. */
  async prune() {
    const r = await this.prisma.ciProductPoint.deleteMany({ where: { at: { lt: new Date(Date.now() - 120 * DAY) } } });
    if (r.count) this.logger.log(`ci prune: ${r.count} old product readings`);
  }
}
