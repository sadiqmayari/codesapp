import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { OgService } from '../../og/og.service';
import { makeAdLibrary, type AdLibraryProvider } from '../providers/ad-library';
import { GlGenMeteringService } from './gl-gen-metering.service';
import { GlActionsService } from './gl-actions.service';
import { GlContextService } from './gl-context.service';
import { GlBrainService } from './gl-brain.service';

export interface CompetitorInput {
  name: string;
  fbPage?: string | null;
  igHandle?: string | null;
  tiktokHandle?: string | null;
  website?: string | null;
  shopifyDomain?: string | null;
  notes?: string | null;
  active?: boolean;
}

export type SnapProduct = { title: string; handle: string; price: number | null; compareAt: number | null; createdAt: string | null };

const clean = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
const domainOf = (v: string | null) => {
  if (!v) return null;
  try {
    const u = new URL(/^https?:\/\//.test(v) ? v : `https://${v}`);
    return u.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
};

/**
 * Competitor radar: their ads (paid ad-library API), products + prices
 * (public Shopify /products.json, SSRF-safe fetch) and a weekly brief that
 * feeds the Strategist. Patterns only — never their words or pictures.
 */
@Injectable()
export class GlRadarService {
  private readonly logger = new Logger(GlRadarService.name);
  readonly library: AdLibraryProvider;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly og: OgService,
    private readonly gen: GlGenMeteringService,
    private readonly actions: GlActionsService,
    private readonly ctxSvc: GlContextService,
    private readonly brain: GlBrainService,
  ) {
    this.library = makeAdLibrary(config.get<string>('AD_LIBRARY_PROVIDER'), config.get<string>('AD_LIBRARY_API_KEY'));
  }

  async list(companyId: number) {
    const rows = await this.prisma.glCompetitor.findMany({ where: { company_id: companyId }, orderBy: { name: 'asc' } });
    const counts = await this.prisma.glCompetitorAd.groupBy({ by: ['competitor_id'], where: { company_id: companyId, active: true }, _count: { _all: true } });
    const m = new Map(counts.map((c) => [c.competitor_id, c._count._all]));
    return { rows: rows.map((r) => ({ ...r, activeAds: m.get(r.id) ?? 0 })), adLibrary: this.library.available() };
  }

  private data(i: CompetitorInput) {
    return {
      name: (clean(i.name, 191) ?? '').trim(),
      fb_page: clean(i.fbPage, 255),
      ig_handle: clean(i.igHandle, 64)?.replace(/^@/, '') ?? null,
      tiktok_handle: clean(i.tiktokHandle, 64)?.replace(/^@/, '') ?? null,
      website: clean(i.website, 255),
      shopify_domain: domainOf(clean(i.shopifyDomain, 191) ?? clean(i.website, 255)),
      notes: clean(i.notes, 500),
      ...(typeof i.active === 'boolean' ? { active: i.active } : {}),
    };
  }

  async create(companyId: number, i: CompetitorInput, source?: 'manual' | 'discovered') {
    const d = this.data(i);
    if (!d.name) throw new BadRequestException('Name is required');
    const n = await this.prisma.glCompetitor.count({ where: { company_id: companyId } });
    if (n >= 15) throw new BadRequestException('Track at most 15 competitors');
    return this.prisma.glCompetitor.create({ data: { company_id: companyId, ...d, ...(source ? { source } : {}) } });
  }

  async update(companyId: number, id: number, i: CompetitorInput) {
    await this.get(companyId, id);
    const d = this.data(i);
    if (!d.name) throw new BadRequestException('Name is required');
    return this.prisma.glCompetitor.update({ where: { id }, data: d });
  }

  async remove(companyId: number, id: number) {
    await this.get(companyId, id);
    const productIds = (await this.prisma.ciProduct.findMany({ where: { company_id: companyId, competitor_id: id }, select: { id: true } })).map((p) => p.id);
    await this.prisma.$transaction([
      this.prisma.glCompetitorAd.deleteMany({ where: { company_id: companyId, competitor_id: id } }),
      this.prisma.glCompetitorSnapshot.deleteMany({ where: { company_id: companyId, competitor_id: id } }),
      this.prisma.ciProductPoint.deleteMany({ where: { company_id: companyId, product_id: { in: productIds } } }),
      this.prisma.ciProduct.deleteMany({ where: { company_id: companyId, competitor_id: id } }),
      this.prisma.ciEvent.deleteMany({ where: { company_id: companyId, competitor_id: id } }),
      this.prisma.ciDaily.deleteMany({ where: { company_id: companyId, competitor_id: id } }),
      this.prisma.glCompetitor.delete({ where: { id } }),
    ]);
    return { ok: true };
  }

  private async get(companyId: number, id: number) {
    const c = await this.prisma.glCompetitor.findFirst({ where: { id, company_id: companyId } });
    if (!c) throw new NotFoundException('Competitor not found');
    return c;
  }

  async detail(companyId: number, id: number) {
    const c = await this.get(companyId, id);
    const [ads, snaps] = await Promise.all([
      this.prisma.glCompetitorAd.findMany({ where: { company_id: companyId, competitor_id: id }, orderBy: [{ active: 'desc' }, { started_at: 'asc' }], take: 60 }),
      this.prisma.glCompetitorSnapshot.findMany({ where: { company_id: companyId, competitor_id: id }, orderBy: { day: 'desc' }, take: 2 }),
    ]);
    return { competitor: c, ads, latest: snaps[0] ?? null, previous: snaps[1] ?? null };
  }

  /** Refresh one competitor: ads (paid API) + store products (free). */
  async check(companyId: number, id: number, tenantCapCents = 0) {
    const c = await this.get(companyId, id);
    const errors: string[] = [];
    const ads = await this.checkAds(companyId, id, tenantCapCents);
    if (ads.error) errors.push(`Ads: ${ads.error}`);
    if (c.shopify_domain) {
      try {
        const products = await this.storeProducts(c.shopify_domain);
        await this.writeSnapshot(companyId, id, products);
      } catch (e) {
        errors.push(`Store: ${(e as Error).message}`);
      }
    }
    await this.prisma.glCompetitor.update({ where: { id }, data: { last_checked_at: new Date(), last_error: errors.join(' · ').slice(0, 500) || null } });
    return { ok: errors.length === 0, errors };
  }

  /**
   * Pull one competitor's ads from the ad library (paid, metered). Shared with
   * Competitor intel. Returns what happened; never throws.
   */
  async checkAds(companyId: number, id: number, tenantCapCents = 0): Promise<{ ran: boolean; seen: number; error: string | null }> {
    const c = await this.get(companyId, id);
    if (!c.fb_page || !this.library.available() || !(await this.gen.providerOn('adlibrary'))) return { ran: false, seen: 0, error: null };
    try {
      await this.gen.assertBudget(companyId, this.library.microsPerCall, tenantCapCents);
      let pageId = /^\d{5,}$/.test(c.fb_page) ? c.fb_page : (c.fb_page.match(/facebook\.com\/(?:profile\.php\?id=)?(\d{5,})/)?.[1] ?? null);
      if (!pageId) {
        const hits = await this.library.searchPage(c.fb_page.replace(/^https?:\/\/(www\.)?facebook\.com\//, '').replace(/\/$/, ''));
        await this.gen.record(companyId, 'adlibrary', 'search', 1, this.library.microsPerCall);
        pageId = hits[0]?.pageId ?? null;
        if (pageId) await this.prisma.glCompetitor.update({ where: { id }, data: { fb_page: pageId } });
      }
      if (!pageId) return { ran: true, seen: 0, error: 'Facebook page not found in the ad library' };
      const ads = await this.library.pageAds(pageId);
      await this.gen.record(companyId, 'adlibrary', 'ads', 1, this.library.microsPerCall);
      const seen = new Set<string>();
      for (const a of ads) {
        seen.add(a.id);
        const media = { images: a.images, videos: a.videos, thumbs: a.thumbs } as Prisma.InputJsonValue;
        await this.prisma.glCompetitorAd.upsert({
          where: { company_id_provider_ad_id: { company_id: companyId, provider_ad_id: a.id } },
          create: { company_id: companyId, competitor_id: id, provider_ad_id: a.id, body: a.body, title: a.title?.slice(0, 255) ?? null, cta: a.cta?.slice(0, 64) ?? null, link: a.link?.slice(0, 500) ?? null, media, started_at: a.startedAt, ended_at: a.endedAt, active: a.active },
          update: { body: a.body, title: a.title?.slice(0, 255) ?? null, media, active: a.active, ended_at: a.endedAt, last_seen: new Date() },
        });
      }
      // Ads that vanished from the library stopped running.
      await this.prisma.glCompetitorAd.updateMany({
        where: { company_id: companyId, competitor_id: id, active: true, provider_ad_id: { notIn: [...seen] } },
        data: { active: false, ended_at: new Date() },
      });
      return { ran: true, seen: seen.size, error: null };
    } catch (e) {
      return { ran: true, seen: 0, error: (e as Error).message.slice(0, 300) };
    }
  }

  /** The daily product snapshot the weekly brief compares (also written by Competitor intel). */
  async writeSnapshot(companyId: number, id: number, products: SnapProduct[]) {
    const day = new Date().toISOString().slice(0, 10);
    const json = products.slice(0, 400) as unknown as Prisma.InputJsonValue;
    await this.prisma.glCompetitorSnapshot.upsert({
      where: { company_id_competitor_id_day: { company_id: companyId, competitor_id: id, day } },
      create: { company_id: companyId, competitor_id: id, day, products: json },
      update: { products: json },
    });
  }

  private async storeProducts(domain: string): Promise<SnapProduct[]> {
    const r = await this.og.fetchPage(`https://${domain}/products.json?limit=60`);
    if (!r.ok) throw new Error(`could not read ${domain} (${r.reason ?? 'blocked'})`);
    const j = JSON.parse(r.body) as { products?: Array<{ title: string; handle: string; created_at?: string; variants?: Array<{ price?: string; compare_at_price?: string | null }> }> };
    return (j.products ?? []).map((p) => {
      const v = p.variants?.[0];
      return {
        title: String(p.title).slice(0, 160),
        handle: String(p.handle).slice(0, 160),
        price: v?.price != null ? Number(v.price) : null,
        compareAt: v?.compare_at_price ? Number(v.compare_at_price) : null,
        createdAt: p.created_at ?? null,
      };
    });
  }

  /** What changed per competitor since the previous snapshot (new products, price moves, sales). */
  async changes(companyId: number) {
    const comps = await this.prisma.glCompetitor.findMany({ where: { company_id: companyId, active: true } });
    const out: Array<{ competitor: string; newProducts: string[]; priceDrops: string[]; onSale: number; activeAds: number; longRunners: number; sampleCopy: string[]; sellingFast: string[] }> = [];
    for (const c of comps) {
      const [snaps, ads, fast] = await Promise.all([
        this.prisma.glCompetitorSnapshot.findMany({ where: { company_id: companyId, competitor_id: c.id }, orderBy: { day: 'desc' }, take: 2 }),
        this.prisma.glCompetitorAd.findMany({ where: { company_id: companyId, competitor_id: c.id, active: true }, orderBy: { started_at: 'asc' }, take: 40 }),
        // Competitor intel (when on) knows which products are selling fast.
        this.prisma.ciProduct.findMany({ where: { company_id: companyId, competitor_id: c.id, removed_at: null, momentum: { in: ['hot', 'rising'] } }, orderBy: { est_high_7d: 'desc' }, take: 5, select: { title: true } }),
      ]);
      const cur = (snaps[0]?.products ?? []) as unknown as SnapProduct[];
      const prev = (snaps[1]?.products ?? []) as unknown as SnapProduct[];
      const prevBy = new Map(prev.map((p) => [p.handle, p]));
      const newProducts = prev.length ? cur.filter((p) => !prevBy.has(p.handle)).map((p) => p.title).slice(0, 5) : [];
      const priceDrops = cur
        .filter((p) => {
          const o = prevBy.get(p.handle);
          return o?.price && p.price && p.price < o.price;
        })
        .map((p) => `${p.title}: ${prevBy.get(p.handle)?.price} → ${p.price}`)
        .slice(0, 5);
      const long = ads.filter((a) => a.started_at && Date.now() - a.started_at.getTime() > 30 * 86_400_000);
      out.push({
        competitor: c.name,
        newProducts,
        priceDrops,
        onSale: cur.filter((p) => p.compareAt && p.price && p.compareAt > p.price).length,
        activeAds: ads.length,
        longRunners: long.length,
        sampleCopy: long.slice(0, 3).map((a) => (a.body ?? a.title ?? '').replace(/\s+/g, ' ').slice(0, 220)),
        sellingFast: fast.map((f) => f.title),
      });
    }
    return out;
  }

  /** Weekly competitor brief (kept as a done "brief" action so it lands in memory + Activity). */
  async brief(companyId: number) {
    const changes = await this.changes(companyId);
    if (!changes.length) return null;
    const ctx = await this.ctxSvc.load(companyId);
    const lines = changes.map(
      (c) =>
        `${c.competitor}: ${c.activeAds} live ads (${c.longRunners} running 30+ days), ${c.onSale} products on sale${c.newProducts.length ? `, new: ${c.newProducts.join(', ')}` : ''}${c.priceDrops.length ? `, price drops: ${c.priceDrops.join('; ')}` : ''}${c.sellingFast.length ? `, selling fast: ${c.sellingFast.join(', ')}` : ''}${c.sampleCopy.length ? `\n  long-running ad copy: ${c.sampleCopy.map((x) => `"${x}"`).join(' | ')}` : ''}`,
    );
    const r = await this.brain.json<{ summary: string; moves: Array<{ title: string; why: string; role: string }> }>({
      companyId,
      tier: 'fast',
      role: 'You are the competitor analyst of this brand. You turn what competitors do into 3–5 moves for our team. Learn their patterns; never copy their words.',
      brand: ctx.profile.brand,
      lessons: ctx.lessons,
      facts: `${ctx.factText}\n\nCompetitors this week:\n${lines.join('\n')}`,
      task: 'Return {"summary": 2–3 sentences on what competitors are doing, "moves": [{"title": short move, "why": one sentence, "role": one of strategist|producer|ads|social|crm|seo}]}',
      maxTokens: 1200,
    });
    const week = ctx.facts.week;
    const res = await this.actions.propose({
      companyId,
      role: 'radar',
      kind: 'brief',
      title: `Competitor brief — week of ${week}`,
      target: week,
      payload: { summary: String(r?.summary ?? '').slice(0, 1500), moves: (r?.moves ?? []).slice(0, 5), changes },
    });
    return res;
  }

  /** Latest brief (for the Strategist prompt + the Competitors tab). */
  async latestBrief(companyId: number) {
    const a = await this.prisma.glAction.findFirst({ where: { company_id: companyId, kind: 'brief' }, orderBy: { created_at: 'desc' } });
    return a ? { at: a.created_at, ...(a.payload as Record<string, unknown>) } : null;
  }
}
