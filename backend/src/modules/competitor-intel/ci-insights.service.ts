import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../common/services/cache.service';
import { returnedOrderSql, afterDiscountSql, discountsSql } from '../../common/utils/sales';
import { rtoSql } from '../../common/utils/shipment-outcome';
import { countryIsoOf } from '../../common/utils/registry-phone';
import { LlmService } from '../ai/llm.service';
import { AiMeteringService } from '../ai/ai-metering.service';
import { AdAccountsService } from '../growth/services/ad-accounts.service';
import { GlRadarService } from '../growth-lab/services/gl-radar.service';
import { GlGenMeteringService } from '../growth-lab/services/gl-gen-metering.service';
import { parseJson } from '../growth-lab/services/gl-brain.service';
import {
  MARKET_MIN_STORES,
  discountPct,
  hostOf,
  keywordsFromTitles,
  marketPosition,
  matchProducts,
  quartiles,
  resolveCiSettings,
  salesSignalNoisy,
  type CiSettings,
  type OwnProduct,
} from './ci-math';
import { CiAdsService } from './ci-ads.service';

const DAY = 86_400_000;
const n = (v: unknown) => (v == null ? null : Number(v));
const MOMENTUM_RANK: Record<string, number> = { hot: 0, rising: 1, new: 2, steady: 3, slow: 4, unknown: 5, dead: 6 };

type DailyPart = 'store' | 'offers' | 'tech' | 'social' | 'ads';

/** Reads for the Competitor intel screens (everything tenant-scoped; market numbers anonymised, 3+ other stores). */
@Injectable()
export class CiInsightsService {
  private readonly logger = new Logger(CiInsightsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly llm: LlmService,
    private readonly metering: AiMeteringService,
    private readonly accounts: AdAccountsService,
    private readonly radar: GlRadarService,
    private readonly gen: GlGenMeteringService,
    private readonly ads: CiAdsService,
  ) {}

  async settings(companyId: number): Promise<CiSettings> {
    const co = await this.prisma.company.findUnique({ where: { id: companyId }, select: { ci_settings: true } });
    return resolveCiSettings(co?.ci_settings);
  }

  async saveSettings(companyId: number, patch: Record<string, unknown>) {
    const cur = await this.settings(companyId);
    const next = resolveCiSettings({ ...cur, ...patch, alerts: { ...cur.alerts, ...((patch.alerts as Record<string, unknown>) ?? {}) } });
    await this.prisma.company.update({ where: { id: companyId }, data: { ci_settings: next as unknown as Prisma.InputJsonValue } });
    return next;
  }

  /** Latest value of each ci_daily part per competitor. */
  private async latestParts(companyId: number, ids: number[]) {
    const rows = ids.length
      ? await this.prisma.ciDaily.findMany({
          where: { company_id: companyId, competitor_id: { in: ids }, day: { gte: new Date(Date.now() - 45 * DAY).toISOString().slice(0, 10) } },
          orderBy: { day: 'desc' },
        })
      : [];
    const out = new Map<number, Partial<Record<DailyPart, Record<string, unknown>>>>();
    for (const r of rows) {
      const cur = out.get(r.competitor_id) ?? {};
      for (const k of ['store', 'offers', 'tech', 'social', 'ads'] as DailyPart[]) if (!cur[k] && r[k]) cur[k] = r[k] as Record<string, unknown>;
      out.set(r.competitor_id, cur);
    }
    return out;
  }

  async overview(companyId: number) {
    const [comps, settings, currency] = await Promise.all([
      this.prisma.glCompetitor.findMany({ where: { company_id: companyId }, orderBy: { name: 'asc' } }),
      this.settings(companyId),
      this.accounts.baseCurrency(companyId).catch(() => null),
    ]);
    const ids = comps.map((c) => c.id);
    const since7 = new Date(Date.now() - 7 * DAY);
    const [parts, hot, ev7, feed, budget, summary] = await Promise.all([
      this.latestParts(companyId, ids),
      ids.length
        ? this.prisma.ciProduct.groupBy({
            by: ['competitor_id'],
            where: { company_id: companyId, competitor_id: { in: ids }, removed_at: null, momentum: { in: ['hot', 'rising'] } },
            _count: { _all: true },
          })
        : Promise.resolve([] as Array<{ competitor_id: number; _count: { _all: number } }>),
      ids.length
        ? this.prisma.ciEvent.groupBy({
            by: ['competitor_id'],
            where: { company_id: companyId, competitor_id: { in: ids }, at: { gte: since7 } },
            _count: { _all: true },
            _max: { at: true },
          })
        : Promise.resolve([] as Array<{ competitor_id: number; _count: { _all: number }; _max: { at: Date | null } }>),
      this.prisma.ciEvent.findMany({ where: { company_id: companyId, competitor_id: { not: 0 } }, orderBy: { at: 'desc' }, take: 60 }),
      this.gen.usageSummary(companyId).catch(() => null),
      this.prisma.ciEvent.findFirst({ where: { company_id: companyId, competitor_id: 0, kind: 'summary' }, orderBy: { at: 'desc' } }),
    ]);
    const hotBy = new Map(hot.map((h) => [h.competitor_id, h._count._all]));
    const evBy = new Map(ev7.map((e) => [e.competitor_id, { count: e._count._all, last: e._max.at }]));
    const names = new Map(comps.map((c) => [c.id, c.name]));
    return {
      settings,
      currency,
      adLibrary: this.ads.libraryAvailable,
      budget,
      summary: summary ? { at: summary.at, ...(summary.data as Record<string, unknown>) } : null,
      competitors: comps.map((c) => {
        const p = parts.get(c.id) ?? {};
        return {
          id: c.id,
          name: c.name,
          logo: c.logo,
          source: c.source,
          active: c.active,
          website: c.website,
          shopifyDomain: c.shopify_domain,
          fbPage: c.fb_page,
          igHandle: c.ig_handle,
          tiktokHandle: c.tiktok_handle,
          notes: c.notes,
          error: c.ci_error ?? c.last_error,
          checkedAt: c.ci_store_at ?? c.last_checked_at,
          store: p.store ?? null,
          ads: p.ads ?? null,
          offers: p.offers ?? null,
          social: p.social ?? null,
          hotProducts: hotBy.get(c.id) ?? 0,
          changes7d: evBy.get(c.id)?.count ?? 0,
          lastChangeAt: evBy.get(c.id)?.last ?? null,
        };
      }),
      feed: feed.map((e) => ({
        id: e.id,
        competitorId: e.competitor_id,
        competitor: names.get(e.competitor_id) ?? '',
        kind: e.kind,
        title: e.title,
        data: e.data,
        alert: e.alert,
        at: e.at,
        productId: e.product_id,
        adId: e.ad_id,
      })),
    };
  }

  async profile(companyId: number, id: number) {
    const c = await this.prisma.glCompetitor.findFirst({ where: { id, company_id: companyId } });
    if (!c) throw new NotFoundException('Competitor not found');
    const since = new Date(Date.now() - 60 * DAY).toISOString().slice(0, 10);
    const [daily, products, adsRows, events, currency] = await Promise.all([
      this.prisma.ciDaily.findMany({ where: { company_id: companyId, competitor_id: id, day: { gte: since } }, orderBy: { day: 'asc' } }),
      this.prisma.ciProduct.findMany({ where: { company_id: companyId, competitor_id: id }, take: 1500 }),
      this.prisma.glCompetitorAd.findMany({
        where: { company_id: companyId, competitor_id: id },
        orderBy: [{ active: 'desc' }, { strength: 'desc' }],
        take: 120,
      }),
      this.prisma.ciEvent.findMany({ where: { company_id: companyId, competitor_id: id }, orderBy: { at: 'desc' }, take: 200 }),
      this.accounts.baseCurrency(companyId).catch(() => null),
    ]);
    const latest: Partial<Record<DailyPart, unknown>> = {};
    for (const r of [...daily].reverse())
      for (const k of ['store', 'offers', 'tech', 'social', 'ads'] as DailyPart[]) if (latest[k] == null && r[k]) latest[k] = r[k];
    const now = new Date();
    // Sales estimate unusable when the store touches every product on each read (see isStoreWideBump).
    const week = new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10);
    let polls7 = 0;
    let noisy7 = 0;
    for (const d of daily)
      if (d.day >= week) {
        const st = (d.store ?? {}) as Record<string, unknown>;
        polls7 += n(st.polls) ?? 0;
        noisy7 += n(st.noisyPolls) ?? 0;
      }
    return {
      competitor: c,
      currency,
      latest,
      salesSignal: salesSignalNoisy(noisy7, polls7) ? 'noisy' : 'ok',
      history: daily.map((d) => {
        const st = (d.store ?? {}) as Record<string, unknown>;
        const ad = (d.ads ?? {}) as Record<string, unknown>;
        const so = (d.social ?? {}) as Record<string, Record<string, unknown>>;
        return {
          day: d.day,
          products: n(st.products),
          onSale: n(st.onSale),
          avgDiscount: n(st.avgDiscount),
          liveAds: n(ad.live),
          provenAds: n(ad.proven),
          igFollowers: n(so.instagram?.followers),
          ttFollowers: n(so.tiktok?.followers),
        };
      }),
      products: products
        .map((p) => ({
          id: p.id,
          handle: p.handle,
          title: p.title,
          type: p.product_type,
          image: p.image,
          url: c.shopify_domain ? `https://${c.shopify_domain}/products/${p.handle}` : null,
          price: n(p.price),
          maxPrice: n(p.max_price),
          compareAt: n(p.compare_at),
          discount: discountPct({ price: n(p.price), compareAt: n(p.compare_at) }),
          variants: p.variants,
          available: p.available_variants,
          inventory: p.inventory,
          momentum: p.momentum,
          estLow: p.est_low_7d,
          estHigh: p.est_high_7d,
          estBasis: p.est_basis,
          createdAt: p.shop_created_at ?? p.first_seen,
          removedAt: p.removed_at,
        }))
        .sort(
          (a, b) =>
            Number(!!a.removedAt) - Number(!!b.removedAt) || (MOMENTUM_RANK[a.momentum] ?? 9) - (MOMENTUM_RANK[b.momentum] ?? 9) || b.estHigh - a.estHigh,
        ),
      ads: adsRows.map((a) => this.ads.adView(a, now)),
      events: events.map((e) => ({ id: e.id, kind: e.kind, title: e.title, data: e.data, alert: e.alert, at: e.at, productId: e.product_id, adId: e.ad_id })),
    };
  }

  async productHistory(companyId: number, productId: number) {
    const p = await this.prisma.ciProduct.findFirst({ where: { id: productId, company_id: companyId } });
    if (!p) throw new NotFoundException('Product not found');
    const pts = await this.prisma.ciProductPoint.findMany({ where: { company_id: companyId, product_id: productId }, orderBy: { at: 'asc' }, take: 2000 });
    return {
      product: { id: p.id, title: p.title, image: p.image, momentum: p.momentum, estLow: p.est_low_7d, estHigh: p.est_high_7d, estBasis: p.est_basis },
      points: pts.map((x) => ({
        at: x.at,
        price: n(x.price),
        compareAt: n(x.compare_at),
        available: x.available_variants,
        inventory: x.inventory,
        moved: x.bumped,
      })),
    };
  }

  // ── head-to-head ─────────────────────────────────────────────────────────

  /** The tenant's own products of the last 90 days (title-grain): units, average price, share returned. */
  async ownProducts(companyId: number): Promise<OwnProduct[]> {
    const key = `ci:own:${companyId}`;
    const hit = this.cache.get<OwnProduct[]>(key);
    if (hit) return hit;
    const since = new Date(Date.now() - 90 * DAY);
    const rows = await this.prisma.$queryRawUnsafe<Array<{ title: string | null; units: unknown; price: unknown; ret: unknown }>>(
      `SELECT li.title AS title, SUM(li.qty) AS units,
              SUM(li.qty * li.price) / NULLIF(SUM(li.qty), 0) AS price,
              SUM(CASE WHEN ${returnedOrderSql('o')} THEN li.qty ELSE 0 END) AS ret
       FROM shopify_orders o
       JOIN JSON_TABLE(o.line_items, '$[*]' COLUMNS(title VARCHAR(255) PATH '$.title', qty INT PATH '$.quantity', price DECIMAL(12,2) PATH '$.price')) li
       WHERE o.company_id = ? AND o.shopify_created_at >= ?
         AND (o.cancelled_at IS NULL OR ${returnedOrderSql('o')})
         AND li.title IS NOT NULL AND li.qty > 0
       GROUP BY li.title
       ORDER BY units DESC
       LIMIT 400`,
      companyId,
      since,
    );
    const out = rows
      .filter((r) => r.title)
      .map((r) => {
        const units = Number(r.units) || 0;
        return {
          key: String(r.title),
          title: String(r.title),
          price: r.price == null ? null : Math.round(Number(r.price)),
          units90: units,
          returnRate: units ? Math.round((Number(r.ret) / units) * 1000) / 1000 : null,
        };
      });
    this.cache.set(key, out, 600);
    return out;
  }

  async headToHead(companyId: number, idsIn: number[]) {
    const comps = await this.prisma.glCompetitor.findMany({
      where: { company_id: companyId, ...(idsIn.length ? { id: { in: idsIn.slice(0, 3) } } : { active: true }) },
      take: 3,
      orderBy: { name: 'asc' },
    });
    if (!comps.length) return { competitors: [], own: null, rows: [], insights: [], currency: null };
    const ids = comps.map((c) => c.id);
    const [own, products, parts, currency, ownAds] = await Promise.all([
      this.ownProducts(companyId),
      this.prisma.ciProduct.findMany({ where: { company_id: companyId, competitor_id: { in: ids }, removed_at: null } }),
      this.latestParts(companyId, ids),
      this.accounts.baseCurrency(companyId).catch(() => null),
      this.prisma
        .$queryRawUnsafe<
          Array<{ c: bigint }>
        >(`SELECT COUNT(DISTINCT ad_id) c FROM ad_insights_daily WHERE company_id = ? AND date >= ? AND spend > 0 AND ad_id NOT LIKE 'c:%'`, companyId, new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10))
        .catch(() => [{ c: BigInt(0) }]),
    ]);
    const top = own.slice(0, 150);
    // For each of OUR products, the best-matching product of each competitor.
    const rowsMap = new Map<
      string,
      {
        ours: OwnProduct;
        theirs: Record<
          number,
          { title: string; price: number | null; discount: number; momentum: string; pricePct: number | null; image: string | null; score: number }
        >;
      }
    >();
    for (const c of comps) {
      const theirs = products
        .filter((p) => p.competitor_id === c.id)
        .map((p) => ({ id: p.id, title: p.title, price: n(p.price), compareAt: n(p.compare_at), momentum: p.momentum, image: p.image }));
      const matches = matchProducts(theirs, top);
      for (const m of matches) {
        const cur = rowsMap.get(m.ours.key) ?? { ours: m.ours, theirs: {} };
        const prev = cur.theirs[c.id];
        if (!prev || m.score > prev.score)
          cur.theirs[c.id] = {
            title: m.theirs.title,
            price: m.theirs.price,
            discount: discountPct(m.theirs),
            momentum: m.theirs.momentum,
            pricePct: m.pricePct,
            image: m.theirs.image,
            score: m.score,
          };
        rowsMap.set(m.ours.key, cur);
      }
    }
    const rows = [...rowsMap.values()].sort((a, b) => b.ours.units90 - a.ours.units90).slice(0, 60);
    const ownPrices = top
      .map((o) => o.price)
      .filter((x): x is number => x != null)
      .sort((a, b) => a - b);
    const ownSummary = {
      products: own.length,
      medianPrice: ownPrices.length ? ownPrices[Math.floor(ownPrices.length / 2)] : null,
      liveAds: Number(ownAds[0]?.c ?? 0),
      returnRate: (() => {
        const u = top.reduce((a, o) => a + o.units90, 0);
        const r = top.reduce((a, o) => a + (o.returnRate ?? 0) * o.units90, 0);
        return u ? Math.round((r / u) * 1000) / 1000 : null;
      })(),
    };
    // Plain-language findings (deterministic, no AI).
    const insights: Array<{ tone: 'warn' | 'good' | 'info'; text: string }> = [];
    for (const r of rows.slice(0, 25)) {
      for (const c of comps) {
        const t = r.theirs[c.id];
        if (!t || t.pricePct == null) continue;
        if (t.pricePct <= -10 && (t.momentum === 'hot' || t.momentum === 'rising'))
          insights.push({
            tone: 'warn',
            text: `${c.name} sells "${t.title}" ${Math.abs(t.pricePct)}% cheaper than your "${r.ours.title}" and it is selling fast.`,
          });
        else if (t.pricePct >= 15 && r.ours.units90 >= 10)
          insights.push({ tone: 'good', text: `Your "${r.ours.title}" is ${t.pricePct}% cheaper than ${c.name}'s — room to test a higher price.` });
      }
      if ((r.ours.returnRate ?? 0) >= 0.3 && r.ours.units90 >= 20 && Object.keys(r.theirs).length)
        insights.push({
          tone: 'warn',
          text: `"${r.ours.title}" comes back ${Math.round((r.ours.returnRate ?? 0) * 100)}% of the time while competitors sell the same thing — check sizing, photos or delivery.`,
        });
    }
    for (const c of comps) {
      const ad = parts.get(c.id)?.ads as Record<string, unknown> | undefined;
      if (ad && Number(ad.proven) >= 3)
        insights.push({ tone: 'info', text: `${c.name} has ${ad.proven} ads running 30+ days — open their ads to see the angles that work.` });
      const off = parts.get(c.id)?.offers as Record<string, unknown> | undefined;
      if (off?.freeDelivery) insights.push({ tone: 'info', text: `${c.name} offers free delivery.` });
    }
    return {
      currency,
      own: ownSummary,
      competitors: comps.map((c) => {
        const p = parts.get(c.id) ?? {};
        return { id: c.id, name: c.name, logo: c.logo, store: p.store ?? null, ads: p.ads ?? null, offers: p.offers ?? null, social: p.social ?? null };
      }),
      rows: rows.map((r) => ({ ours: r.ours, theirs: r.theirs })),
      insights: insights.slice(0, 12),
    };
  }

  // ── market benchmarks (anonymised, other CodesApp stores) ─────────────────

  async market(companyId: number) {
    const s = await this.settings(companyId);
    if (!s.market) return { enabled: false, metrics: [], angles: [] };
    const currency = await this.accounts.baseCurrency(companyId).catch(() => null);
    const all = await this.marketRaw(currency);
    const mine = all.byCompany.get(companyId) ?? {};
    const others = [...all.byCompany.entries()].filter(([id]) => id !== companyId).map(([, v]) => v);
    const metric = (key: string, label: string, unit: 'pct' | 'money', higherIsBetter: boolean) => {
      const vals = others.map((o) => o[key]).filter((x): x is number => x != null);
      const q = vals.length >= MARKET_MIN_STORES ? quartiles(vals) : null;
      const v = mine[key] ?? null;
      return { key, label, unit, mine: v, market: q, position: marketPosition(v, q, higherIsBetter) };
    };
    return {
      enabled: true,
      currency,
      minStores: MARKET_MIN_STORES,
      metrics: [
        metric('deliveryRate', 'Delivery rate (parcels delivered)', 'pct', true),
        metric('returnRate', 'Return rate (parcels returned)', 'pct', false),
        metric('aov', 'Average order (after discount)', 'money', true),
        metric('discountShare', 'Orders with a discount', 'pct', false),
        metric('avgDiscount', 'Average discount on discounted orders', 'pct', false),
      ].filter((m) => m.market),
      angles: all.angles,
    };
  }

  private async marketRaw(currency: string | null) {
    const key = `ci:market:${currency ?? 'x'}`;
    const hit = this.cache.get<{ byCompany: Map<number, Record<string, number | null>>; angles: Array<{ angle: string; share: number }> }>(key);
    if (hit) return hit;
    const byCompany = new Map<number, Record<string, number | null>>();
    const from = new Date(Date.now() - 111 * DAY);
    const to = new Date(Date.now() - 21 * DAY);
    const ship = await this.prisma.$queryRawUnsafe<Array<{ company_id: number; total: bigint; delivered: unknown; rto: unknown }>>(
      `SELECT s.company_id, COUNT(*) total, SUM(s.status = 'delivered') delivered, SUM(${rtoSql('s')}) rto
       FROM shipments s
       WHERE s.booked_at >= ? AND s.booked_at < ? AND s.is_replacement = 0
         AND s.courier_type <> 'manual' AND s.status <> 'address_issue'
         AND NOT (s.status = 'cancelled' AND s.received_at IS NULL)
       GROUP BY s.company_id HAVING COUNT(*) >= 30`,
      from,
      to,
    );
    for (const r of ship) {
      const t = Number(r.total);
      byCompany.set(r.company_id, {
        deliveryRate: Math.round((Number(r.delivered) / t) * 1000) / 1000,
        returnRate: Math.round((Number(r.rto) / t) * 1000) / 1000,
      });
    }
    if (currency) {
      const ord = await this.prisma.$queryRawUnsafe<Array<{ company_id: number; c: bigint; aov: unknown; disc_share: unknown; avg_disc: unknown }>>(
        `SELECT o.company_id, COUNT(*) c,
                AVG(${afterDiscountSql('o')}) aov,
                AVG(${discountsSql('o')} > 0) disc_share,
                AVG(CASE WHEN ${discountsSql('o')} > 0 THEN ${discountsSql('o')} / NULLIF(${afterDiscountSql('o')} + ${discountsSql('o')}, 0) END) avg_disc
         FROM shopify_orders o
         WHERE o.shopify_created_at >= ? AND o.cancelled_at IS NULL AND o.currency = ?
         GROUP BY o.company_id HAVING COUNT(*) >= 30`,
        new Date(Date.now() - 90 * DAY),
        currency,
      );
      for (const r of ord) {
        const cur = byCompany.get(r.company_id) ?? {};
        byCompany.set(r.company_id, {
          ...cur,
          aov: r.aov == null ? null : Math.round(Number(r.aov)),
          discountShare: r.disc_share == null ? null : Math.round(Number(r.disc_share) * 1000) / 1000,
          avgDiscount: r.avg_disc == null ? null : Math.round(Number(r.avg_disc) * 1000) / 1000,
        });
      }
    }
    // Angles of competitors' proven ads across every store that tracks them (3+ stores per angle).
    const tagRows = await this.prisma.$queryRawUnsafe<Array<{ company_id: number; tags: unknown }>>(
      `SELECT company_id, tags FROM gl_competitor_ads WHERE tags IS NOT NULL AND label IN ('proven','scaling') AND first_seen >= ?`,
      new Date(Date.now() - 120 * DAY),
    );
    const angleStores = new Map<string, Set<number>>();
    let total = 0;
    const angleCount = new Map<string, number>();
    for (const r of tagRows) {
      const t = (typeof r.tags === 'string' ? JSON.parse(r.tags) : r.tags) as { angles?: string[] } | null;
      for (const a of t?.angles ?? []) {
        angleStores.set(a, new Set([...(angleStores.get(a) ?? []), r.company_id]));
        angleCount.set(a, (angleCount.get(a) ?? 0) + 1);
        total++;
      }
    }
    const angles = [...angleCount.entries()]
      .filter(([a]) => (angleStores.get(a)?.size ?? 0) >= MARKET_MIN_STORES)
      .map(([angle, c]) => ({ angle, share: Math.round((c / Math.max(1, total)) * 1000) / 1000 }))
      .sort((a, b) => b.share - a.share)
      .slice(0, 8);
    const out = { byCompany, angles };
    this.cache.set(key, out, 6 * 3600);
    return out;
  }

  // ── auto-discovery ───────────────────────────────────────────────────────

  async suggestions(companyId: number) {
    const rows = await this.prisma.ciSuggestion.findMany({
      where: { company_id: companyId, status: 'new' },
      orderBy: [{ score: 'desc' }, { id: 'desc' }],
      take: 30,
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      fbPage: r.fb_page,
      website: r.website,
      reason: r.reason,
      sample: r.sample,
      score: r.score,
      at: r.created_at,
    }));
  }

  async discover(companyId: number, capCents = 0): Promise<{ found: number; keywords: string[]; error: string | null }> {
    const lib = this.radar.library;
    if (!lib.available() || !(await this.gen.providerOn('adlibrary'))) return { found: 0, keywords: [], error: 'Competitor ad data is not switched on yet' };
    const s = await this.settings(companyId);
    const own = await this.ownProducts(companyId);
    const keywords = s.keywords.length
      ? s.keywords.slice(0, 3)
      : keywordsFromTitles(
          own.slice(0, 40).map((o) => o.title),
          3,
        );
    if (!keywords.length) return { found: 0, keywords, error: 'Add a few keywords in settings (no sales history to guess them from)' };
    const co = await this.prisma.company.findUnique({ where: { id: companyId }, select: { default_country_code: true } });
    const country = countryIsoOf(co?.default_country_code ?? '92') || 'PK';
    const [tracked, ownPages, existing] = await Promise.all([
      this.prisma.glCompetitor.findMany({ where: { company_id: companyId }, select: { fb_page: true, website: true, shopify_domain: true } }),
      this.prisma.metaPage.findMany({ where: { company_id: companyId }, select: { page_id: true } }),
      this.prisma.ciSuggestion.findMany({ where: { company_id: companyId }, select: { key: true } }),
    ]);
    const skipPages = new Set([...tracked.map((t) => t.fb_page).filter(Boolean), ...ownPages.map((p) => p.page_id)] as string[]);
    const skipHosts = new Set(tracked.flatMap((t) => [hostOf(t.website), t.shopify_domain]).filter(Boolean) as string[]);
    const known = new Set(existing.map((e) => e.key));
    const pages = new Map<string, { name: string; ads: number; long: number; host: string | null; sample: string; keywords: Set<string> }>();
    let error: string | null = null;
    for (const kw of keywords) {
      try {
        await this.gen.assertBudget(companyId, lib.microsPerCall, capCents);
        const ads = await lib.searchAds(kw, country);
        await this.gen.record(companyId, 'adlibrary', 'discover', 1, lib.microsPerCall);
        for (const a of ads) {
          if (!a.pageId || skipPages.has(a.pageId)) continue;
          const host = hostOf(a.link);
          if (host && skipHosts.has(host)) continue;
          const cur = pages.get(a.pageId) ?? { name: a.pageName ?? a.pageId, ads: 0, long: 0, host: null, sample: '', keywords: new Set<string>() };
          cur.ads++;
          if (a.startedAt && Date.now() - a.startedAt.getTime() >= 30 * DAY) cur.long++;
          if (!cur.host && host && !/facebook\.com|instagram\.com|wa\.me|whatsapp\.com|fb\.me/.test(host)) cur.host = host;
          if (!cur.sample) cur.sample = (a.body ?? a.title ?? '').replace(/\s+/g, ' ').slice(0, 200);
          cur.keywords.add(kw);
          pages.set(a.pageId, cur);
        }
      } catch (e) {
        error = (e as Error).message.slice(0, 200);
        break;
      }
    }
    let found = 0;
    for (const [pageId, p] of [...pages.entries()].sort((a, b) => b[1].ads - a[1].ads).slice(0, 20)) {
      const key = `fb:${pageId}`;
      if (known.has(key)) continue;
      const score = p.ads * 10 + p.long * 15 + (p.host ? 10 : 0);
      await this.prisma.ciSuggestion.create({
        data: {
          company_id: companyId,
          key,
          name: p.name.slice(0, 191),
          fb_page: pageId,
          website: p.host,
          reason: `${p.ads} live ads for "${[...p.keywords].join('", "')}"${p.long ? ` · ${p.long} running 30+ days` : ''}`.slice(0, 255),
          sample: { copy: p.sample } as Prisma.InputJsonValue,
          score,
        },
      });
      found++;
    }
    return { found, keywords, error };
  }

  async acceptSuggestion(companyId: number, id: number) {
    const s = await this.prisma.ciSuggestion.findFirst({ where: { id, company_id: companyId } });
    if (!s) throw new NotFoundException('Suggestion not found');
    if (s.status !== 'new') throw new BadRequestException('Already handled');
    const comp = await this.radar.create(companyId, { name: s.name, fbPage: s.fb_page, website: s.website ? `https://${s.website}` : null }, 'discovered');
    await this.prisma.ciSuggestion.update({ where: { id }, data: { status: 'added' } });
    return comp;
  }

  async ignoreSuggestion(companyId: number, id: number) {
    const r = await this.prisma.ciSuggestion.updateMany({ where: { id, company_id: companyId, status: 'new' }, data: { status: 'ignored' } });
    if (!r.count) throw new NotFoundException('Suggestion not found');
    return { ok: true };
  }

  // ── weekly summary ───────────────────────────────────────────────────────

  async weeklySummary(companyId: number) {
    const since = new Date(Date.now() - 7 * DAY);
    const [comps, events] = await Promise.all([
      this.prisma.glCompetitor.findMany({ where: { company_id: companyId, active: true }, select: { id: true, name: true } }),
      this.prisma.ciEvent.findMany({ where: { company_id: companyId, competitor_id: { not: 0 }, at: { gte: since } }, orderBy: { at: 'desc' }, take: 400 }),
    ]);
    if (!comps.length) return null;
    const lines = comps
      .map((c) => {
        const ev = events.filter((e) => e.competitor_id === c.id);
        if (!ev.length) return `${c.name}: no changes`;
        const counts = new Map<string, number>();
        for (const e of ev) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
        return `${c.name}: ${[...counts.entries()].map(([k, v]) => `${v} ${k.replace(/_/g, ' ')}`).join(', ')}. Examples: ${ev
          .slice(0, 5)
          .map((e) => e.title)
          .join(' | ')}`;
      })
      .join('\n');
    let summary = '';
    let moves: Array<{ title: string; why: string }> = [];
    try {
      await this.metering.assertAllowed(companyId);
      const r = await this.llm.complete({
        tier: 'fast',
        task: 'competitor_intel',
        system: [
          {
            text: "You summarise what a store's competitors did this week in plain words and suggest 3 moves. Use only the facts given. Never invent numbers. Never suggest copying their words or images. Answer with ONE JSON object only.",
            cache: true,
          },
        ],
        userText: `<changes>\n${lines}\n</changes>\nReturn {"summary": 2–3 sentences, "moves": [{"title": short move, "why": one sentence}] (max 3)}`,
        maxTokens: 700,
        thinking: 'off',
      });
      void this.metering.recordUsage(companyId, null, 'competitor_intel', r.provider, 'fast', r.usage, { modelId: r.modelId }).catch(() => undefined);
      const j = parseJson<{ summary?: string; moves?: Array<{ title?: string; why?: string }> }>(r.text) ?? {};
      summary = String(j.summary ?? '').slice(0, 1200);
      moves = (j.moves ?? []).slice(0, 3).map((m) => ({ title: String(m.title ?? '').slice(0, 120), why: String(m.why ?? '').slice(0, 300) }));
    } catch {
      summary = `${events.length} changes across ${comps.length} competitors this week.`;
    }
    await this.prisma.ciEvent.create({
      data: {
        company_id: companyId,
        competitor_id: 0,
        kind: 'summary',
        title: 'Weekly competitor summary',
        data: { summary, moves, changes: events.length } as Prisma.InputJsonValue,
      },
    });
    return { summary, moves };
  }
}
