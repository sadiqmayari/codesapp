import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { LlmService } from '../ai/llm.service';
import { AiMeteringService } from '../ai/ai-metering.service';
import { GlRadarService } from '../growth-lab/services/gl-radar.service';
import { parseJson } from '../growth-lab/services/gl-brain.service';
import { CREATIVE_TAGS } from '../growth-lab/creative-score';
import { AD_ANGLES, adDays, adStrength, creativeKey, hookOf, spendBand } from './ci-math';
import { CiTrackerService, type NewEvent } from './ci-tracker.service';

type Media = { images?: string[]; videos?: string[]; thumbs?: string[] };

export interface AdBreakdown {
  hook: string;
  angles: string[];
  format: string | null;
  offer: string | null;
  language: string | null;
  why: string;
  idea: string;
}

export interface SwipeQuery {
  competitorId?: number;
  label?: string;
  angle?: string;
  saved?: boolean;
  active?: boolean;
  q?: string;
  sort?: 'strength' | 'newest' | 'days';
  page?: number;
}

const DAY = 86_400_000;

/**
 * Competitor ads: pulls via the Growth Lab radar (paid ad library), then
 * scores every ad (days running · copies · new versions of the same idea),
 * flags new and newly-proven ads, keeps the swipe file and the AI breakdown
 * ("why this ad works" — patterns, never their words).
 */
@Injectable()
export class CiAdsService {
  private readonly logger = new Logger(CiAdsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly radar: GlRadarService,
    private readonly tracker: CiTrackerService,
    private readonly llm: LlmService,
    private readonly metering: AiMeteringService,
  ) {}

  get libraryAvailable() {
    return this.radar.library.available();
  }

  async refresh(companyId: number, competitorId: number, capCents = 0): Promise<{ ok: boolean; error: string | null }> {
    const c = await this.prisma.glCompetitor.findFirst({ where: { id: competitorId, company_id: companyId } });
    if (!c) return { ok: false, error: 'not found' };
    const baseline = !c.ci_ads_at;
    const startedAt = new Date();
    const r = await this.radar.checkAds(companyId, competitorId, capCents);
    await this.prisma.glCompetitor.update({
      where: { id: c.id },
      data: { ci_ads_at: new Date(), ...(r.error ? { ci_error: `Ads: ${r.error}`.slice(0, 500) } : {}) },
    });
    if (!r.ran) return { ok: true, error: null };
    const events = await this.rescore(companyId, competitorId, baseline ? null : startedAt);
    await this.tracker.addEvents(companyId, c.id, c.name, events);
    return { ok: !r.error, error: r.error };
  }

  /** Recompute copies / versions / strength for one competitor's ads; returns new + newly-proven ad events. */
  async rescore(companyId: number, competitorId: number, newSince: Date | null): Promise<NewEvent[]> {
    const ads = await this.prisma.glCompetitorAd.findMany({ where: { company_id: companyId, competitor_id: competitorId } });
    const now = new Date();
    const keyed = ads.map((a) => {
      const m = (a.media ?? {}) as Media;
      return { a, key: creativeKey({ body: a.body, title: a.title, images: m.images, thumbs: m.thumbs }), hook: hookOf(a.body ?? a.title) };
    });
    const copies = new Map<string, number>();
    for (const k of keyed) if (k.a.active) copies.set(k.key, (copies.get(k.key) ?? 0) + 1);
    const hookKeys = new Map<string, Set<string>>();
    for (const k of keyed) if (k.hook.length >= 8) hookKeys.set(k.hook, new Set([...(hookKeys.get(k.hook) ?? []), k.key]));
    const events: NewEvent[] = [];
    let live = 0;
    let daysSum = 0;
    const labels = { proven: 0, scaling: 0, testing: 0 };
    for (const { a, key, hook } of keyed) {
      const cp = Math.max(1, copies.get(key) ?? 1);
      const versions = Math.max(1, hookKeys.get(hook)?.size ?? 1);
      const st = adStrength({ startedAt: a.started_at, endedAt: a.ended_at, lastSeen: a.last_seen, active: a.active, copies: cp, versions }, now);
      if (a.active) {
        live++;
        daysSum += st.days;
        if (st.label !== 'stopped') labels[st.label]++;
      }
      const preview = (a.body ?? a.title ?? '').replace(/\s+/g, ' ').slice(0, 90);
      if (newSince && a.first_seen >= newSince)
        events.push({
          kind: 'new_ad',
          title: `New ad: "${preview}"`,
          adId: a.id,
          data: { image: ((a.media ?? {}) as Media).images?.[0] ?? ((a.media ?? {}) as Media).thumbs?.[0] ?? null },
        });
      if (newSince && st.label === 'proven' && a.label && a.label !== 'proven')
        events.push({ kind: 'proven_ad', title: `Ad running ${st.days}+ days (proven): "${preview}"`, adId: a.id, data: { days: st.days, copies: cp } });
      if (
        a.creative_key !== key ||
        a.hook !== hook.slice(0, 80) ||
        a.copies !== cp ||
        a.versions !== versions ||
        a.strength !== st.score ||
        a.label !== st.label
      ) {
        await this.prisma.glCompetitorAd.update({
          where: { id: a.id },
          data: { creative_key: key, hook: hook.slice(0, 80), copies: cp, versions, strength: st.score, label: st.label },
        });
      }
    }
    const avgDays = live ? Math.round(daysSum / live) : 0;
    const day = now.toISOString().slice(0, 10);
    const summary = {
      live,
      ...labels,
      avgDays,
      spendBand: spendBand(live, avgDays),
      creatives: new Set(keyed.filter((k) => k.a.active).map((k) => k.key)).size,
    };
    await this.prisma.ciDaily.upsert({
      where: { company_id_competitor_id_day: { company_id: companyId, competitor_id: competitorId, day } },
      create: { company_id: companyId, competitor_id: competitorId, day, ads: summary },
      update: { ads: summary },
    });
    return events;
  }

  // ── swipe file ───────────────────────────────────────────────────────────

  async swipe(companyId: number, q: SwipeQuery) {
    const where: Prisma.GlCompetitorAdWhereInput = { company_id: companyId };
    if (q.competitorId) where.competitor_id = q.competitorId;
    if (q.label) where.label = q.label;
    if (q.saved) where.saved_at = { not: null };
    if (q.active != null) where.active = q.active;
    if (q.q) where.OR = [{ body: { contains: q.q.slice(0, 80) } }, { title: { contains: q.q.slice(0, 80) } }];
    if (q.angle) where.tags = { path: '$.angles', array_contains: q.angle };
    const page = Math.max(1, q.page ?? 1);
    const take = 30;
    const orderBy: Prisma.GlCompetitorAdOrderByWithRelationInput[] =
      q.sort === 'newest'
        ? [{ first_seen: 'desc' }, { id: 'desc' }]
        : q.sort === 'days'
          ? [{ started_at: 'asc' }, { id: 'desc' }]
          : [{ strength: 'desc' }, { id: 'desc' }];
    const [rows, total, comps] = await Promise.all([
      this.prisma.glCompetitorAd.findMany({ where, orderBy, skip: (page - 1) * take, take }),
      this.prisma.glCompetitorAd.count({ where }),
      this.prisma.glCompetitor.findMany({ where: { company_id: companyId }, select: { id: true, name: true, logo: true } }),
    ]);
    const byId = new Map(comps.map((c) => [c.id, c]));
    const now = new Date();
    return {
      rows: rows.map((a) => ({ ...this.adView(a, now), competitor: byId.get(a.competitor_id) ?? null })),
      total,
      page,
      pageSize: take,
      angles: AD_ANGLES,
    };
  }

  adView(a: Prisma.GlCompetitorAdGetPayload<object>, now = new Date()) {
    const m = (a.media ?? {}) as Media;
    return {
      id: a.id,
      competitorId: a.competitor_id,
      providerAdId: a.provider_ad_id,
      body: a.body,
      title: a.title,
      cta: a.cta,
      link: a.link,
      images: m.images ?? [],
      videos: m.videos ?? [],
      thumbs: m.thumbs ?? [],
      startedAt: a.started_at,
      endedAt: a.ended_at,
      firstSeen: a.first_seen,
      active: a.active,
      days: adDays({ startedAt: a.started_at, endedAt: a.ended_at, lastSeen: a.last_seen, active: a.active }, now),
      copies: a.copies,
      versions: a.versions,
      strength: a.strength,
      label: a.label,
      tags: a.tags as AdBreakdown | null,
      saved: !!a.saved_at,
      libraryUrl: `https://www.facebook.com/ads/library/?id=${encodeURIComponent(a.provider_ad_id)}`,
    };
  }

  async setSaved(companyId: number, id: number, saved: boolean) {
    const a = await this.prisma.glCompetitorAd.findFirst({ where: { id, company_id: companyId }, select: { id: true } });
    if (!a) throw new NotFoundException('Ad not found');
    await this.prisma.glCompetitorAd.update({ where: { id }, data: { saved_at: saved ? new Date() : null } });
    return { ok: true, saved };
  }

  // ── AI breakdown ─────────────────────────────────────────────────────────

  private async imageOf(url: string | undefined): Promise<{ mime: string; dataBase64: string } | null> {
    if (!url || !/^https:\/\//.test(url)) return null;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) return null;
      const mime = (r.headers.get('content-type') ?? '').split(';')[0];
      if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) return null;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 3_500_000) return null;
      return { mime, dataBase64: buf.toString('base64') };
    } catch {
      return null;
    }
  }

  async breakdown(companyId: number, id: number): Promise<AdBreakdown> {
    const a = await this.prisma.glCompetitorAd.findFirst({ where: { id, company_id: companyId } });
    if (!a) throw new NotFoundException('Ad not found');
    if (!a.body && !a.title) throw new BadRequestException('This ad has no text to read');
    await this.metering.assertAllowed(companyId);
    const m = (a.media ?? {}) as Media;
    const img = await this.imageOf(m.images?.[0] ?? m.thumbs?.[0]);
    const days = adDays({ startedAt: a.started_at, endedAt: a.ended_at, lastSeen: a.last_seen, active: a.active }, new Date());
    const system = [
      "You are a performance-marketing analyst. You explain in plain words why a competitor's ad works, so a store owner can learn the PATTERN.",
      'Never copy or quote their words, brand name, logo or images in "idea" — describe a pattern the owner can use with their own product.',
      'Base everything on the ad shown. Do not invent results, spend or numbers.',
      'Answer with ONE JSON object only, no markdown.',
    ].join('\n');
    const userText = [
      `<ad>\nCopy: ${(a.body ?? '').slice(0, 1500)}\nHeadline: ${a.title ?? '—'}\nButton: ${a.cta ?? '—'}\nRunning: ${days} days${a.active ? ' (still live)' : ' (stopped)'}\nSame creative running at once: ${a.copies}\nVersions of the same idea: ${a.versions}\nHas video: ${(m.videos?.length ?? 0) > 0 ? 'yes' : 'no'}\n</ad>`,
      `Return {"hook": one sentence on how it grabs attention, "angles": up to 3 of ${JSON.stringify(AD_ANGLES)}, "format": one of ${JSON.stringify(CREATIVE_TAGS.format)} or null, "offer": the offer in a few words or null, "language": the language(s) of the copy, "why": 2 sentences on why it likely works, "idea": one sentence — how the owner could use the same pattern for their own product, in your own words}`,
    ].join('\n\n');
    const r = await this.llm.complete({
      tier: 'fast',
      task: 'competitor_intel',
      system: [{ text: system, cache: true }],
      userText,
      images: img ? [img] : undefined,
      maxTokens: 700,
      thinking: 'off',
    });
    void this.metering.recordUsage(companyId, null, 'competitor_intel', r.provider, 'fast', r.usage, { modelId: r.modelId }).catch(() => undefined);
    const j = parseJson<Partial<AdBreakdown>>(r.text) ?? {};
    const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
    const out: AdBreakdown = {
      hook: str(j.hook, 240),
      angles: (Array.isArray(j.angles) ? j.angles : [])
        .filter((x): x is string => typeof x === 'string' && (AD_ANGLES as readonly string[]).includes(x))
        .slice(0, 3),
      format: typeof j.format === 'string' && (CREATIVE_TAGS.format as readonly string[]).includes(j.format) ? j.format : null,
      offer: str(j.offer, 120) || null,
      language: str(j.language, 60) || null,
      why: str(j.why, 500),
      idea: str(j.idea, 300),
    };
    await this.prisma.glCompetitorAd.update({
      where: { id },
      data: { tags: out as unknown as Prisma.InputJsonValue, breakdown: `${out.why}\n${out.idea}`.slice(0, 2000) },
    });
    return out;
  }

  /** Worker: explain up to `max` strong ads that have no breakdown yet. */
  async autoBreakdown(companyId: number, max = 5) {
    const ads = await this.prisma.glCompetitorAd.findMany({
      where: {
        company_id: companyId,
        active: true,
        tags: { equals: Prisma.AnyNull },
        label: { in: ['proven', 'scaling'] },
        first_seen: { gte: new Date(Date.now() - 120 * DAY) },
      },
      orderBy: { strength: 'desc' },
      take: max,
      select: { id: true },
    });
    for (const a of ads) {
      try {
        await this.breakdown(companyId, a.id);
      } catch (e) {
        this.logger.warn(`ci breakdown co=${companyId} ad=${a.id}: ${(e as Error).message}`);
        break; // AI off / cap reached — stop for today
      }
    }
  }
}
