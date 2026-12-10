import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JobQueueService } from '../../common/services/job-queue.service';
import { GrowthQueryService } from '../growth/services/growth-query.service';
import { GL_QUEUE, GL_RADAR_QUEUE, type GlJob, type GlRadarJob } from './growth-lab.constants';
import { GL_ROLES, GL_ROLE_LABEL } from './gl-settings';
import { LAUNCH_STAGES, launchProgress, pace, PHASE_FOCUS, sprintDay } from './sprint';
import { allocate } from './wallet';
import { GlActionsService } from './services/gl-actions.service';
import { GlProfileService } from './services/gl-profile.service';
import { GlFactsService, addDays } from './services/gl-facts.service';
import { GlGenMeteringService } from './services/gl-gen-metering.service';
import { GlLabService } from './services/gl-lab.service';
import { GlProducerService } from './services/gl-producer.service';
import { GlAdsService } from './services/gl-ads.service';
import { GlRadarService } from './services/gl-radar.service';
import { GlSocialService } from './services/gl-social.service';
import { GlCrmService } from './services/gl-crm.service';
import { GlSeoService } from './services/gl-seo.service';

/** Controller facade: reads for the UI + owner-triggered runs. */
@Injectable()
export class GrowthLabService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
    private readonly query: GrowthQueryService,
    readonly actions: GlActionsService,
    readonly profiles: GlProfileService,
    readonly facts: GlFactsService,
    readonly gen: GlGenMeteringService,
    readonly lab: GlLabService,
    readonly producer: GlProducerService,
    readonly ads: GlAdsService,
    readonly radar: GlRadarService,
    private readonly social: GlSocialService,
    private readonly crm: GlCrmService,
    private readonly seo: GlSeoService,
  ) {}

  async overview(companyId: number) {
    const p = await this.profiles.get(companyId);
    const c = this.facts.clock(p.timezone);
    const [snap, plan, waiting, usage, roleCounts, recent] = await Promise.all([
      this.prisma.glSnapshot.findFirst({ where: { company_id: companyId }, orderBy: { week: 'desc' } }),
      this.prisma.glPlan.findFirst({ where: { company_id: companyId }, orderBy: { week: 'desc' } }),
      this.prisma.glAction.count({ where: { company_id: companyId, status: 'proposed' } }),
      this.gen.usageSummary(companyId, p.settings.monthlyGenCapCents),
      this.prisma.glAction.groupBy({ by: ['role', 'status'], where: { company_id: companyId, created_at: { gte: new Date(Date.now() - 7 * 86_400_000) } }, _count: { _all: true } }),
      this.prisma.glAction.findMany({ where: { company_id: companyId }, orderBy: { updated_at: 'desc' }, take: 8, select: { id: true, role: true, kind: true, title: true, status: true, updated_at: true } }),
    ]);
    const tasks = plan ? await this.prisma.glTask.findMany({ where: { plan_id: plan.id, company_id: companyId }, orderBy: { id: 'asc' } }) : [];
    const facts = (snap?.facts ?? null) as null | { kpis?: Record<string, { value: number | null }>; target?: { netSalesTarget: number | null; expectedSoFar: number | null } | null; currency?: string };
    const sprint = p.sprint.enabled && p.sprint.startDate ? sprintDay(p.sprint.startDate, c.today) : null;
    const dim = new Date(Date.UTC(Number(c.today.slice(0, 4)), Number(c.today.slice(5, 7)), 0)).getUTCDate();
    const target = p.sprint.monthlyTarget || facts?.target?.netSalesTarget || 0;
    const sprintPace = target ? pace(target, facts?.target?.expectedSoFar ?? 0, Number(c.today.slice(8, 10)), dim) : null;
    const team = GL_ROLES.map((r) => {
      const rows = roleCounts.filter((x) => x.role === r);
      const n = (s: string) => rows.find((x) => x.status === s)?._count._all ?? 0;
      return { role: r, label: GL_ROLE_LABEL[r], autonomy: p.settings.autonomy[r], waiting: n('proposed'), done: n('done'), failed: n('failed'), running: n('running') + n('approved') };
    });
    return {
      profile: { brand: p.brand, settings: p.settings, launch: p.launch, sprint: p.sprint, wallet: p.wallet, lastRunAt: p.lastRunAt, timezone: p.timezone, companyName: p.companyName },
      today: c.today,
      facts: snap?.facts ?? null,
      factsWeek: snap?.week ?? null,
      plan: plan ? { ...plan, tasks } : null,
      waiting,
      usage,
      providers: { ...this.producer.providers(), adLibrary: this.radar.library.available() },
      team,
      recent,
      sprint: sprint ? { ...sprint, focus: PHASE_FOCUS[sprint.phase], target, pace: sprintPace } : null,
      launch: p.launch.enabled ? launchProgress(p.launch.done) : null,
      launchStages: LAUNCH_STAGES,
      walletPlan: p.wallet.budget > 0 ? allocate(p.wallet.budget, 1500) : null,
      currency: facts?.currency ?? p.wallet.currency,
    };
  }

  async patchProfile(companyId: number, _userId: number, part: 'brand' | 'settings' | 'launch' | 'sprint' | 'wallet', data: Record<string, unknown>) {
    // The wallet's campaign must be one of the tenant's own campaigns.
    if (part === 'wallet' && typeof data.campaignId === 'string' && data.campaignId) {
      const e = await this.prisma.adEntity.findFirst({ where: { company_id: companyId, level: 'campaign', external_id: data.campaignId }, select: { id: true } });
      if (!e) throw new BadRequestException('Pick one of your own campaigns');
      if (!data.startedAt) data.startedAt = new Date().toISOString().slice(0, 10);
    }
    await this.profiles.patch(companyId, part, data);
    return this.overview(companyId);
  }

  async runNow(companyId: number) {
    const p = await this.profiles.get(companyId);
    if (!p.settings.enabled) throw new BadRequestException('Switch Growth Lab on first (Settings)');
    const job: GlJob = { kind: 'run', companyId };
    await this.jobs.enqueue(GL_QUEUE, job, { dedupKey: `gl:run:${companyId}`, maxAttempts: 1, serialKey: `gl:${companyId}` });
    return { queued: true };
  }

  async labNow(companyId: number) {
    const job: GlJob = { kind: 'lab', companyId };
    await this.jobs.enqueue(GL_QUEUE, job, { dedupKey: `gl:labnow:${companyId}`, maxAttempts: 1, serialKey: `gl:${companyId}` });
    return { queued: true };
  }

  async briefNow(companyId: number) {
    const job: GlRadarJob = { kind: 'brief', companyId };
    await this.jobs.enqueue(GL_RADAR_QUEUE, job, { dedupKey: `gl:brief:${companyId}`, maxAttempts: 1 });
    return { queued: true };
  }

  async checkCompetitor(companyId: number, id: number) {
    const p = await this.profiles.get(companyId);
    return this.radar.check(companyId, id, p.settings.monthlyGenCapCents);
  }

  /** The owner asks the team for one piece right now. */
  async draft(companyId: number, d: { kind: string; variantId?: string; angle?: string; style?: 'avatar' | 'product' | 'slides'; segmentId?: number; note?: string }) {
    switch (d.kind) {
      case 'post':
        return this.social.draft(companyId, d);
      case 'video':
        return this.producer.draftVideo(companyId, d);
      case 'image':
        return this.actions.propose({
          companyId,
          role: 'producer',
          kind: 'image',
          title: `Image: ${d.angle || d.note || 'new creative'}`.slice(0, 255),
          target: d.variantId ?? null,
          angle: d.angle ?? d.note ?? null,
          payload: { brief: [d.angle, d.note].filter(Boolean).join('. ') || 'Lifestyle photo of the product in use' },
        });
      case 'broadcast':
        return this.crm.draft(companyId, d);
      case 'seo_product':
        return this.seo.draftProduct(companyId, d);
      case 'seo_article':
        return this.seo.draftArticle(companyId, { topic: d.angle, note: d.note });
      case 'ads':
        return { results: await this.ads.fromOpportunities(companyId) };
    }
    throw new BadRequestException('Unknown kind');
  }

  async library() {
    const [avatars, voices] = await Promise.all([
      this.producer.heygen.available() ? this.producer.heygen.avatars().catch(() => []) : Promise.resolve([]),
      this.producer.eleven.available() ? this.producer.eleven.voices().catch(() => []) : Promise.resolve([]),
    ]);
    return { avatars, voices };
  }

  async walletCampaigns(companyId: number) {
    const p = await this.profiles.get(companyId);
    const c = this.facts.clock(p.timezone);
    const to = addDays(c.today, -1);
    const res = (await this.query.campaigns(companyId, { from: addDays(to, -29), to })) as unknown as { rows: Array<{ id: string; name: string; status: string | null; spend: number; platform: string; dailyBudget: number | null }>; currency: string };
    return {
      currency: res.currency,
      campaigns: res.rows.map((r) => ({ id: r.id, name: r.name, status: r.status, spend30: Math.round(r.spend), platform: r.platform, dailyBudget: r.dailyBudget })).slice(0, 100),
    };
  }

  async learnings(companyId: number) {
    return this.prisma.glLearning.findMany({ where: { company_id: companyId }, orderBy: [{ pinned: 'desc' }, { kind: 'asc' }, { confidence: 'desc' }], take: 300 });
  }

  async addLearning(companyId: number, kind: 'lesson' | 'never_do', text: string) {
    const t = text.trim();
    if (t.length < 3) throw new BadRequestException('Write the rule');
    return this.prisma.glLearning.create({ data: { company_id: companyId, kind, text: t.slice(0, 500), source: 'owner', confidence: 100, pinned: kind === 'never_do' } });
  }

  async editLearning(companyId: number, id: number, d: { text?: string; pinned?: boolean }) {
    const r = await this.prisma.glLearning.findFirst({ where: { id, company_id: companyId } });
    if (!r) throw new NotFoundException('Not found');
    return this.prisma.glLearning.update({
      where: { id },
      data: { ...(d.text?.trim() ? { text: d.text.trim().slice(0, 500), source: 'owner' } : {}), ...(typeof d.pinned === 'boolean' ? { pinned: d.pinned } : {}) },
    });
  }

  async removeLearning(companyId: number, id: number) {
    const r = await this.prisma.glLearning.deleteMany({ where: { id, company_id: companyId } });
    if (!r.count) throw new NotFoundException('Not found');
    return { ok: true };
  }
}
