import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JobQueueService } from '../../../common/services/job-queue.service';
import { GL_QUEUE, type GlJob } from '../growth-lab.constants';
import { GL_ROLES, type GlRole } from '../gl-settings';
import { LAUNCH_STAGES, launchProgress, PHASE_FOCUS, sprintDay } from '../sprint';
import { GlActionsService } from './gl-actions.service';
import { GlContextService, type GlContext } from './gl-context.service';
import { GlBrainService } from './gl-brain.service';
import { GlProfileService } from './gl-profile.service';
import { GlSocialService } from './gl-social.service';
import { GlCrmService } from './gl-crm.service';
import { GlSeoService } from './gl-seo.service';
import { GlAdsService } from './gl-ads.service';
import { GlProducerService } from './gl-producer.service';
import { GlRadarService } from './gl-radar.service';

/** Task kinds each role may be given in a plan. */
const ROLE_KINDS: Record<GlRole, string[]> = {
  strategist: [],
  producer: ['video', 'image'],
  ads: ['ad_review'],
  social: ['post'],
  crm: ['broadcast'],
  seo: ['seo_product', 'seo_article'],
  radar: ['brief'],
};

interface PlanDraft {
  summary: string;
  goals: Array<{ metric: string; value: string; why: string }>;
  tasks: Array<{ role: string; kind: string; title: string; brief?: Record<string, unknown> }>;
}

/**
 * Strategist: the weekly plan (sprint-aware, launch-aware), turned into
 * tasks that the role services draft. The plan itself is an action (kind
 * 'plan') so it goes through the same approval gate.
 */
@Injectable()
export class GlStrategistService implements OnModuleInit {
  private readonly logger = new Logger(GlStrategistService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
    private readonly actions: GlActionsService,
    private readonly ctxSvc: GlContextService,
    private readonly brain: GlBrainService,
    private readonly profiles: GlProfileService,
    private readonly social: GlSocialService,
    private readonly crm: GlCrmService,
    private readonly seo: GlSeoService,
    private readonly ads: GlAdsService,
    private readonly producer: GlProducerService,
    private readonly radar: GlRadarService,
  ) {}

  onModuleInit() {
    this.actions.register(['plan'], {
      execute: async (a) => {
        const planId = (a.payload as { planId: number }).planId;
        await this.startPlan(a.company_id, planId);
        return { links: { planId } };
      },
    });
    this.actions.register(['launch_step'], {
      execute: async (a) => {
        const p = a.payload as { step: string; brandPatch?: Record<string, unknown> };
        if (p.brandPatch && Object.keys(p.brandPatch).length) await this.profiles.patch(a.company_id, 'brand', p.brandPatch);
        await this.profiles.launchDone(a.company_id, p.step);
        return { links: { step: p.step } };
      },
    });
  }

  /** Build this week's plan. Idempotent per tenant week (repeat = memory says done). */
  async plan(companyId: number) {
    const ctx = await this.ctxSvc.load(companyId, true);
    const s = ctx.profile.settings;
    if (ctx.profile.launch.enabled) await this.launchAutoTicks(companyId, ctx);
    const launch = ctx.profile.launch.enabled ? launchProgress((await this.profiles.get(companyId)).launch.done) : null;
    const sprint = ctx.profile.sprint.enabled && ctx.profile.sprint.startDate ? sprintDay(ctx.profile.sprint.startDate, ctx.facts.today) : null;
    const brief = await this.radar.latestBrief(companyId);

    const caps = { post: s.postsPerWeek, video: s.videosPerWeek, image: s.imagesPerWeek, broadcast: 2, seo_product: 3, seo_article: 1, ad_review: 1, brief: 1 };
    const d = await this.brain.json<PlanDraft>({
      companyId,
      tier: 'smart',
      role: 'You are the head of growth (Strategist) of this brand. Each week you write a focused plan that moves net sales toward the target, using only the team below.',
      brand: ctx.profile.brand,
      lessons: ctx.lessons,
      facts: ctx.factText,
      task: [
        sprint ? `90-day sprint: day ${sprint.day}, week ${sprint.week}, phase "${sprint.phase}" — ${PHASE_FOCUS[sprint.phase]}` : 'No sprint running.',
        launch?.current
          ? `LAUNCH MODE (brand from zero). Current stage: ${launch.current}. Open steps: ${launch.stages
              .find((x) => x.key === launch.current)
              ?.steps.filter((x) => !x.done)
              .map((x) => x.label)
              .join('; ')}`
          : '',
        brief ? `Competitor brief: ${String((brief as { summary?: string }).summary ?? '')}\nSuggested moves: ${JSON.stringify((brief as { moves?: unknown }).moves ?? [])}` : 'No competitor brief yet.',
        this.ctxSvc.avoidAngles(ctx, ['post', 'video', 'broadcast', 'seo_article']),
        'Team roles and the task kinds you may give them:',
        ...Object.entries(ROLE_KINDS).filter(([, k]) => k.length).map(([r, k]) => `- ${r}: ${k.join(', ')}`),
        `Weekly limits: ${Object.entries(caps).map(([k, v]) => `${k} ≤ ${v}`).join(', ')}. Use fewer when the data says so. No ad tasks if there are no ad accounts; no broadcast if there are no approved marketing templates; no posts if no Facebook/Instagram.`,
        'Each task brief may carry: variantId (from facts products), segmentId (from facts customer groups), angle, style (avatar|product|slides for video), topic (blog), note.',
        'Return {"summary": 3–4 sentences: where we are vs target and this week\'s focus, "goals": [{"metric","value","why"}] (max 3), "tasks": [{"role","kind","title","brief":{...}}]}',
      ]
        .filter(Boolean)
        .join('\n'),
      maxTokens: 3500,
    });

    const counts: Record<string, number> = {};
    const tasks = (d?.tasks ?? []).filter((t) => {
      const role = t.role as GlRole;
      if (!(GL_ROLES as readonly string[]).includes(role) || !ROLE_KINDS[role].includes(t.kind)) return false;
      if (t.kind === 'post' && !ctx.facts.channels.metaPages) return false;
      if (t.kind === 'broadcast' && !ctx.facts.channels.marketingTemplates) return false;
      if (t.kind === 'ad_review' && !ctx.facts.channels.adAccounts) return false;
      counts[t.kind] = (counts[t.kind] ?? 0) + 1;
      return counts[t.kind] <= (caps[t.kind as keyof typeof caps] ?? 0);
    });
    const week = ctx.facts.week;
    const plan = await this.prisma.glPlan.upsert({
      where: { company_id_week: { company_id: companyId, week } },
      create: { company_id: companyId, week, summary: d?.summary?.slice(0, 4000) ?? null, goals: (d?.goals ?? []).slice(0, 3) as Prisma.InputJsonValue },
      update: { summary: d?.summary?.slice(0, 4000) ?? null, goals: (d?.goals ?? []).slice(0, 3) as Prisma.InputJsonValue, status: 'proposed' },
    });
    await this.prisma.glTask.deleteMany({ where: { plan_id: plan.id, company_id: companyId, status: 'todo' } });
    if (tasks.length) {
      await this.prisma.glTask.createMany({
        data: tasks.map((t) => ({ company_id: companyId, plan_id: plan.id, role: t.role, kind: t.kind, title: String(t.title ?? t.kind).slice(0, 255), brief: (t.brief ?? {}) as Prisma.InputJsonValue })),
      });
    }
    await this.profiles.markRun(companyId, week);
    const res = await this.actions.propose({
      companyId,
      role: 'strategist',
      kind: 'plan',
      title: `Weekly plan — week of ${week} (${tasks.length} tasks)`,
      target: week,
      payload: { planId: plan.id, summary: plan.summary, goals: d?.goals ?? [], tasks: tasks.map((t) => ({ role: t.role, kind: t.kind, title: t.title })) },
    });
    if (ctx.profile.launch.enabled) await this.launchProposals(companyId, ctx).catch((e) => this.logger.warn(`launch proposals co=${companyId}: ${(e as Error).message}`));
    return { planId: plan.id, tasks: tasks.length, action: res.status };
  }

  /** Plan approved → queue each task (staggered so the worker stays calm). */
  async startPlan(companyId: number, planId: number) {
    await this.prisma.glPlan.updateMany({ where: { id: planId, company_id: companyId }, data: { status: 'approved', approved_at: new Date() } });
    const tasks = await this.prisma.glTask.findMany({ where: { plan_id: planId, company_id: companyId, status: 'todo' } });
    let i = 0;
    for (const t of tasks) {
      await this.prisma.glTask.update({ where: { id: t.id }, data: { status: 'queued' } });
      const job: GlJob = { kind: 'task', companyId, taskId: t.id };
      await this.jobs.enqueue(GL_QUEUE, job, { delayMs: i++ * 90_000, maxAttempts: 1, serialKey: `gl:${companyId}`, dedupKey: `gl:task:${t.id}` });
    }
  }

  /** Draft one task through its role service. */
  async runTask(companyId: number, taskId: number) {
    const t = await this.prisma.glTask.findFirst({ where: { id: taskId, company_id: companyId } });
    if (!t || t.status !== 'queued') return;
    const b = (t.brief ?? {}) as Record<string, unknown>;
    const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string) : undefined);
    const ctx = await this.ctxSvc.load(companyId);
    let r: { status: string; reason?: string; action?: { id: number } } | string[] | null = null;
    try {
      switch (t.kind) {
        case 'post':
          r = await this.social.draft(companyId, { variantId: str('variantId'), angle: str('angle'), note: str('note') ?? t.title }, t.id, ctx);
          break;
        case 'video':
          r = await this.producer.draftVideo(companyId, { variantId: str('variantId'), angle: str('angle'), style: str('style') as never, note: str('note') ?? t.title }, t.id, ctx);
          break;
        case 'image':
          r = await this.actions.propose({
            companyId,
            role: 'producer',
            kind: 'image',
            title: t.title,
            target: str('variantId') ?? null,
            angle: str('angle') ?? t.title,
            payload: { brief: `${t.title}. ${str('note') ?? ''} ${str('angle') ?? ''}`.trim() },
            taskId: t.id,
          });
          break;
        case 'broadcast':
          r = await this.crm.draft(companyId, { segmentId: Number(b.segmentId) || undefined, angle: str('angle'), variantId: str('variantId'), note: str('note') ?? t.title }, t.id, ctx);
          break;
        case 'seo_product':
          r = await this.seo.draftProduct(companyId, { variantId: str('variantId'), note: str('note') ?? t.title }, t.id, ctx);
          break;
        case 'seo_article':
          r = await this.seo.draftArticle(companyId, { topic: str('topic') ?? t.title, note: str('note') }, t.id, ctx);
          break;
        case 'ad_review':
          r = await this.ads.fromOpportunities(companyId, t.id, ctx);
          break;
        case 'brief':
          r = (await this.radar.brief(companyId)) ?? { status: 'skipped', reason: 'No competitors tracked' };
          break;
      }
      const one = Array.isArray(r) ? null : r;
      await this.prisma.glTask.update({
        where: { id: t.id },
        data: {
          status: one?.status === 'created' || Array.isArray(r) ? 'drafted' : 'skipped',
          action_id: one && 'action' in one && one.action ? one.action.id : null,
          error: one && one.status !== 'created' ? String(one.reason ?? one.status).slice(0, 500) : null,
        },
      });
    } catch (e) {
      await this.prisma.glTask.update({ where: { id: t.id }, data: { status: 'failed', error: (e as Error).message.slice(0, 500) } });
    }
  }

  // ── Launch mode ───────────────────────────────────────────────────────────

  /** Steps the system can see for itself (connections, counts). */
  private async launchAutoTicks(companyId: number, ctx: GlContext) {
    const done = ctx.profile.launch.done;
    const tick = async (key: string, ok: boolean) => {
      if (ok && !done[key]) await this.profiles.launchDone(companyId, key);
    };
    const [couriers, doneCounts, briefs] = await Promise.all([
      this.prisma.courierCredential.count({ where: { company_id: companyId } }).catch(() => 0),
      this.prisma.glAction.groupBy({ by: ['kind'], where: { company_id: companyId, status: 'done' }, _count: { _all: true } }),
      this.prisma.glAction.count({ where: { company_id: companyId, kind: 'brief' } }),
    ]);
    const n = (k: string) => doneCounts.find((d) => d.kind === k)?._count._all ?? 0;
    const assets = await this.prisma.glAsset.count({ where: { company_id: companyId, status: 'done' } });
    await tick('store_connected', ctx.facts.store.hasStore);
    await tick('meta_connected', ctx.facts.channels.metaPages > 0 && ctx.facts.channels.adAccounts > 0);
    await tick('whatsapp_connected', ctx.facts.channels.whatsapp);
    await tick('courier_connected', couriers > 0);
    await tick('intake', Object.keys(ctx.profile.launch.intake).length >= 4);
    await tick('market_scan', briefs > 0);
    await tick('product_copy', n('seo_product') >= 3);
    await tick('seed_creatives', assets >= 10);
    await tick('teasers', n('post') >= 3);
    await tick('launch_offer', n('broadcast') >= 1);
    await tick('first_orders', ctx.facts.store.orders60 >= 20);
  }

  /** Positioning + brand kit drafts for a new brand (go through approval like everything else). */
  private async launchProposals(companyId: number, ctx: GlContext) {
    const done = (await this.profiles.get(companyId)).launch.done;
    const intake = ctx.profile.launch.intake;
    if (!done.intake) return;
    for (const step of ['positioning', 'brand_kit'] as const) {
      if (done[step]) continue;
      const d = await this.brain.json<{ summary: string; brandPatch: Record<string, unknown> }>({
        companyId,
        tier: 'smart',
        role: 'You are a brand strategist launching a new D2C brand from zero.',
        brand: ctx.profile.brand,
        lessons: ctx.lessons,
        facts: `${ctx.factText}\nFounder interview:\n${Object.entries(intake).map(([k, v]) => `${k}: ${v}`).join('\n')}`,
        task:
          step === 'positioning'
            ? 'Write the positioning: who it is for, 3 messaging angles, price point vs competitors, and a margin check from the founder\'s cost and price. Return {"summary": text (max 180 words), "brandPatch": {"oneLiner","audience","usps":[3],"pricePoint","category","cities":[]}}'
            : 'Write the brand kit: voice, banned words, colour palette (hex), visual style for photos and video. Return {"summary": text (max 120 words), "brandPatch": {"voice","bannedWords":[],"colors":["#xxxxxx"],"visualStyle"}}',
        maxTokens: 1500,
      });
      if (!d?.brandPatch) continue;
      await this.actions.propose({
        companyId,
        role: 'strategist',
        kind: 'launch_step',
        title: step === 'positioning' ? 'Launch: positioning brief' : 'Launch: brand kit',
        target: step,
        payload: { step, summary: String(d.summary ?? '').slice(0, 2000), brandPatch: d.brandPatch },
      });
    }
  }

  launchStages() {
    return LAUNCH_STAGES;
  }
}
