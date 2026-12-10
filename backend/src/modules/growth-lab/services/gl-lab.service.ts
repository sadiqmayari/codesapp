import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { GrowthQueryService } from '../../growth/services/growth-query.service';
import { buildRecipe, competitorLongRunner, CREATIVE_TAGS, scoreCreatives, type AdStats, type TagSet } from '../creative-score';
import { targetCpa } from '../wallet';
import { GlContextService, type GlContext } from './gl-context.service';
import { GlBrainService } from './gl-brain.service';
import { addDays } from './gl-facts.service';

const DAY = 86_400_000;

/**
 * Creative lab: ranks the brand's own ads by what customers did (hook rate,
 * hold rate, CTR, expected ROAS after returns), tags winners with a vision
 * pass, studies competitor long-runners, and writes the winning recipe into
 * memory (gl_learnings kind 'recipe').
 */
@Injectable()
export class GlLabService {
  private readonly logger = new Logger(GlLabService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly query: GrowthQueryService,
    private readonly ctxSvc: GlContextService,
    private readonly brain: GlBrainService,
  ) {}

  async run(companyId: number, ctx?: GlContext) {
    ctx ??= await this.ctxSvc.load(companyId);
    const to = addDays(ctx.facts.today, -1);
    const from = addDays(to, -27);
    const res = (await this.query.creatives(companyId, { from, to })) as unknown as { rows: Array<Record<string, unknown>> };
    const be = ctx.facts.kpis.breakEvenRoas?.value ?? null;
    const cpa = targetCpa(ctx.facts.kpis.aov?.value ?? null, be);
    const minSpend = cpa ? cpa * 2 : 2000;
    const stats: AdStats[] = res.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name ?? r.id),
      spend: num(r.spend),
      impressions: num(r.impressions),
      video3s: num(r.video3s),
      thruplay: num(r.thruplay),
      linkClicks: num(r.linkClicks),
      orders: num(r.orders),
      expected: num(r.expected),
      net: num(r.net),
      fatigued: !!r.fatigued,
    }));
    const thumbs = new Map(res.rows.map((r) => [String(r.id), typeof r.thumb === 'string' ? r.thumb : null]));
    const scored = scoreCreatives(stats, be, minSpend);

    for (const s of scored.slice(0, 200)) {
      const metrics = { spend: s.spend, orders: s.orders, net: s.net, expected: s.expected, hookRate: s.hookRate, holdRate: s.holdRate, ctr: s.ctr, expRoas: s.expRoas, cpa: s.cpa, impressions: s.impressions };
      await this.prisma.glCreativeAnalysis.upsert({
        where: { company_id_source_ref_id: { company_id: companyId, source: 'own', ref_id: s.id } },
        create: { company_id: companyId, source: 'own', ref_id: s.id, name: s.name.slice(0, 255), thumb: thumbs.get(s.id) ?? null, metrics: metrics as Prisma.InputJsonValue, score: s.score, verdict: s.verdict },
        update: { name: s.name.slice(0, 255), thumb: thumbs.get(s.id) ?? undefined, metrics: metrics as Prisma.InputJsonValue, score: s.score, verdict: s.verdict },
      });
    }

    // Vision-tag the best judged ads (and a few losers, so the recipe has contrast).
    const judged = scored.filter((s) => s.verdict !== 'testing');
    const pick = [...judged.slice(0, 8), ...judged.filter((s) => s.verdict === 'loser').slice(0, 4)];
    const rows = await this.prisma.glCreativeAnalysis.findMany({ where: { company_id: companyId, source: 'own', ref_id: { in: pick.map((p) => p.id) } } });
    let tagged = 0;
    for (const r of rows) {
      if (tagged >= 8) break;
      if (r.analyzed_at && Date.now() - r.analyzed_at.getTime() < 30 * DAY) continue;
      if (!r.thumb) continue;
      const tags = await this.tag(companyId, ctx, r.thumb, r.name ?? '');
      if (!tags) continue;
      tagged++;
      await this.prisma.glCreativeAnalysis.update({ where: { id: r.id }, data: { tags: tags as Prisma.InputJsonValue, analyzed_at: new Date() } });
    }

    await this.competitorLongRunners(companyId, ctx);
    const recipe = await this.writeRecipe(companyId);
    return { ranked: scored.length, tagged, recipe };
  }

  /** Vision pass: what is in this creative (format, hook, talent, text, length). */
  private async tag(companyId: number, ctx: GlContext, imageUrl: string, name: string): Promise<TagSet | null> {
    try {
      const res = await fetch(imageUrl, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return null;
      const mime = (res.headers.get('content-type') ?? 'image/jpeg').split(';')[0];
      if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 4_500_000) return null;
      const dims = Object.entries(CREATIVE_TAGS)
        .map(([k, v]) => `${k}: ${v.join(' | ')}`)
        .join('\n');
      const r = await this.brain.json<TagSet>({
        companyId,
        tier: 'fast',
        role: 'You are a performance creative analyst. You tag an ad creative from its thumbnail.',
        brand: ctx.profile.brand,
        lessons: [],
        facts: `ad name: ${name}`,
        task: `Tag this ad. Pick ONE value per dimension from the lists (or leave it out if unsure):\n${dims}\nReturn {"format":...,"hook":...,"talent":...,"text":...,"length":...}`,
        images: [{ mime, dataBase64: buf.toString('base64') }],
        maxTokens: 300,
      });
      const out: TagSet = {};
      for (const [k, vals] of Object.entries(CREATIVE_TAGS) as Array<[keyof typeof CREATIVE_TAGS, readonly string[]]>) {
        const v = String((r as Record<string, unknown>)?.[k] ?? '');
        if (vals.includes(v)) out[k] = v;
      }
      return Object.keys(out).length ? out : null;
    } catch (e) {
      this.logger.warn(`gl tag co=${companyId}: ${(e as Error).message}`);
      return null;
    }
  }

  /** Tag competitor ads that kept running 30+ days (a proven-winner signal). */
  private async competitorLongRunners(companyId: number, ctx: GlContext) {
    const ads = await this.prisma.glCompetitorAd.findMany({ where: { company_id: companyId }, orderBy: { last_seen: 'desc' }, take: 300 });
    let n = 0;
    for (const a of ads) {
      if (n >= 6) break;
      if (!competitorLongRunner(a.started_at, a.last_seen, a.active)) continue;
      const image = ((a.media as { images?: string[]; thumbs?: string[] } | null)?.images ?? [])[0] ?? ((a.media as { thumbs?: string[] } | null)?.thumbs ?? [])[0];
      const days = Math.round(((a.active ? Date.now() : a.last_seen.getTime()) - (a.started_at?.getTime() ?? Date.now())) / DAY);
      const existing = await this.prisma.glCreativeAnalysis.findUnique({ where: { company_id_source_ref_id: { company_id: companyId, source: 'competitor', ref_id: a.provider_ad_id } } });
      if (existing?.analyzed_at) continue;
      const tags = image ? await this.tag(companyId, ctx, image, a.title ?? '') : null;
      n++;
      const metrics = { daysRunning: days, competitorId: a.competitor_id, body: (a.body ?? '').slice(0, 400) };
      await this.prisma.glCreativeAnalysis.upsert({
        where: { company_id_source_ref_id: { company_id: companyId, source: 'competitor', ref_id: a.provider_ad_id } },
        create: { company_id: companyId, source: 'competitor', ref_id: a.provider_ad_id, name: (a.title ?? a.body ?? 'Competitor ad').slice(0, 255), thumb: image ?? null, metrics, tags: (tags ?? {}) as Prisma.InputJsonValue, verdict: 'winner', analyzed_at: new Date() },
        update: { metrics, tags: (tags ?? {}) as Prisma.InputJsonValue, analyzed_at: new Date() },
      });
    }
  }

  /** Rebuild the lab's recipe lessons from tagged ads (replaces the previous ones). */
  private async writeRecipe(companyId: number) {
    const rows = await this.prisma.glCreativeAnalysis.findMany({ where: { company_id: companyId, source: 'own', tags: { not: Prisma.AnyNull } } });
    const lines = buildRecipe(
      rows.map((r) => ({ score: r.score ?? 50, verdict: (r.verdict ?? 'testing') as 'winner', tags: (r.tags ?? {}) as TagSet })),
      2,
    );
    await this.prisma.glLearning.deleteMany({ where: { company_id: companyId, kind: 'recipe', source: 'lab' } });
    if (lines.length) {
      await this.prisma.glLearning.createMany({
        data: lines.slice(0, 6).map((l) => ({
          company_id: companyId,
          kind: 'recipe',
          source: 'lab',
          text: `Winning ${l.dimension}: ${l.value.replace(/_/g, ' ')} — scores ${Math.round((l.lift - 1) * 100)}% above average (${l.ads} ads)`,
          evidence: { dimension: l.dimension, value: l.value, lift: l.lift, ads: l.ads } as Prisma.InputJsonValue,
          confidence: Math.min(90, 40 + l.ads * 8),
          expires_at: new Date(Date.now() + 60 * DAY),
        })),
      });
    }
    return lines;
  }

  async board(companyId: number) {
    const [own, competitor, recipe] = await Promise.all([
      this.prisma.glCreativeAnalysis.findMany({ where: { company_id: companyId, source: 'own' }, orderBy: [{ score: 'desc' }], take: 60 }),
      this.prisma.glCreativeAnalysis.findMany({ where: { company_id: companyId, source: 'competitor' }, orderBy: { updated_at: 'desc' }, take: 30 }),
      this.prisma.glLearning.findMany({ where: { company_id: companyId, kind: 'recipe' }, orderBy: { confidence: 'desc' } }),
    ]);
    return { own, competitor, recipe };
  }
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
