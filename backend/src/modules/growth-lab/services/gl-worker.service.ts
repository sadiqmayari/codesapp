import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { JobQueueService } from '../../../common/services/job-queue.service';
import { FeatureService } from '../../../common/services/feature.service';
import { SharedStateService } from '../../../common/services/shared-state.service';
import { runsBackground } from '../../../common/utils/process-role';
import { GL_QUEUE, GL_RADAR_QUEUE, type GlJob, type GlRadarJob } from '../growth-lab.constants';
import { GlActionsService } from './gl-actions.service';
import { GlProfileService } from './gl-profile.service';
import { GlFactsService } from './gl-facts.service';
import { GlStrategistService } from './gl-strategist.service';
import { GlLabService } from './gl-lab.service';
import { GlAdsService } from './gl-ads.service';
import { GlReviewService } from './gl-review.service';
import { GlRadarService } from './gl-radar.service';

const TICK_MS = 30 * 60_000;

/**
 * Growth Lab scheduler + queue handlers. The scheduler runs in the worker
 * container only; every enqueue carries a dedup key per tenant day/week so a
 * restart or a second tick never doubles work.
 */
@Injectable()
export class GlWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GlWorkerService.name);
  private timer: NodeJS.Timeout | null = null;
  private boot: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
    private readonly features: FeatureService,
    private readonly shared: SharedStateService,
    private readonly actions: GlActionsService,
    private readonly profiles: GlProfileService,
    private readonly facts: GlFactsService,
    private readonly strategist: GlStrategistService,
    private readonly lab: GlLabService,
    private readonly ads: GlAdsService,
    private readonly review: GlReviewService,
    private readonly radar: GlRadarService,
  ) {}

  onModuleInit() {
    this.jobs.registerWorker(GL_QUEUE, (p) => this.handle(p as GlJob), 2, 900);
    this.jobs.registerWorker(GL_RADAR_QUEUE, (p) => this.handleRadar(p as GlRadarJob), 1, 600);
    if (!runsBackground()) return;
    this.boot = setTimeout(() => void this.tick().catch((e) => this.logger.warn(`gl tick: ${(e as Error).message}`)), 3 * 60_000);
    this.timer = setInterval(() => void this.tick().catch((e) => this.logger.warn(`gl tick: ${(e as Error).message}`)), TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.boot) clearTimeout(this.boot);
  }

  async enqueue(job: GlJob, dedupKey: string, delayMs = 0) {
    await this.jobs.enqueue(GL_QUEUE, job, { dedupKey, delayMs, maxAttempts: 1, serialKey: `gl:${job.companyId}` });
  }

  /**
   * Run-once guard: the queue clears dedup_key when a job finishes, so a
   * scheduled step is marked in shared state (Redis) for its whole window.
   */
  private async once(key: string, ttlSec: number, fn: () => Promise<void>) {
    if (await this.shared.get<number>(`glonce:${key}`)) return;
    await this.shared.set(`glonce:${key}`, Date.now(), ttlSec);
    await fn();
  }

  private async handle(job: GlJob) {
    const co = job.companyId;
    switch (job.kind) {
      case 'run':
      case 'plan':
        await this.strategist.plan(co);
        break;
      case 'task':
        await this.strategist.runTask(co, job.taskId);
        break;
      case 'execute':
        await this.actions.execute(co, job.actionId);
        break;
      case 'lab':
        await this.lab.run(co);
        break;
      case 'wallet':
        await this.ads.walletRun(co);
        break;
      case 'measure':
        await this.review.measure(co);
        break;
      case 'review':
        await this.review.review(co);
        break;
    }
  }

  private async handleRadar(job: GlRadarJob) {
    if (job.kind === 'competitor') {
      const p = await this.profiles.get(job.companyId);
      await this.radar.check(job.companyId, job.competitorId, p.settings.monthlyGenCapCents);
    } else {
      await this.radar.brief(job.companyId);
    }
  }

  async tick() {
    const companies = await this.features.companiesWith('growth_lab');
    for (const co of companies) {
      try {
        const p = await this.profiles.get(co);
        if (!p.settings.enabled) continue;
        const c = this.facts.clock(p.timezone);
        // Weekly plan on the tenant's plan day/hour.
        if (c.weekday === p.settings.planDay && c.hour >= p.settings.planHour && p.lastPlanWeek !== c.week) {
          await this.once(`plan:${co}:${c.week}`, 8 * 86400, () => this.enqueue({ kind: 'plan', companyId: co }, `gl:plan:${co}:${c.week}`));
        }
        // Daily: creative lab, wallet, outcome measuring (after 07:00 tenant time).
        if (c.hour >= 7) {
          const day = 36 * 3600;
          await this.once(`lab:${co}:${c.today}`, day, () => this.enqueue({ kind: 'lab', companyId: co }, `gl:lab:${co}:${c.today}`));
          await this.once(`measure:${co}:${c.today}`, day, () => this.enqueue({ kind: 'measure', companyId: co }, `gl:measure:${co}:${c.today}`, 10 * 60_000));
          if (p.wallet.enabled) await this.once(`wallet:${co}:${c.today}`, day, () => this.enqueue({ kind: 'wallet', companyId: co }, `gl:wallet:${co}:${c.today}`, 20 * 60_000));
        }
        // Competitors: each one once a day; brief the day before the plan; review on Sunday.
        // With Competitor intel on, that module reads the competitors (more often) — don't pay for the ads twice.
        const comps = await this.prisma.glCompetitor.findMany({ where: { company_id: co, active: true }, select: { id: true } });
        const intelOn = await this.features.enabled(co, 'competitor_intel').catch(() => false);
        for (const comp of intelOn ? [] : comps) {
          await this.once(`radar:${comp.id}:${c.today}`, 36 * 3600, async () => {
            await this.jobs.enqueue(GL_RADAR_QUEUE, { kind: 'competitor', companyId: co, competitorId: comp.id } satisfies GlRadarJob, { dedupKey: `gl:radar:${comp.id}`, maxAttempts: 1 });
          });
        }
        if (comps.length && c.weekday === (p.settings.planDay + 6) % 7 && c.hour >= 18) {
          await this.once(`brief:${co}:${c.week}`, 8 * 86400, async () => {
            await this.jobs.enqueue(GL_RADAR_QUEUE, { kind: 'brief', companyId: co } satisfies GlRadarJob, { dedupKey: `gl:brief:${co}`, maxAttempts: 1 });
          });
        }
        if (c.weekday === 0 && c.hour >= 20) await this.once(`review:${co}:${c.week}`, 8 * 86400, () => this.enqueue({ kind: 'review', companyId: co }, `gl:review:${co}:${c.week}`));
      } catch (e) {
        this.logger.warn(`gl tick co=${co}: ${(e as Error).message}`);
      }
    }
  }
}
