import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JobQueueService } from '../../common/services/job-queue.service';
import { FeatureService } from '../../common/services/feature.service';
import { SharedStateService } from '../../common/services/shared-state.service';
import { runsBackground } from '../../common/utils/process-role';
import { GlProfileService } from '../growth-lab/services/gl-profile.service';
import { CiTrackerService } from './ci-tracker.service';
import { CiAdsService } from './ci-ads.service';
import { CiSocialService } from './ci-social.service';
import { CiInsightsService } from './ci-insights.service';

export const CI_QUEUE = 'competitor-intel';
export type CiJob =
  | { kind: 'store' | 'site' | 'ads' | 'social'; companyId: number; competitorId: number }
  | { kind: 'breakdown' | 'discover' | 'summary'; companyId: number };

const TICK_MS = 15 * 60_000;

/**
 * Competitor intel scheduler (worker container only) + queue handler.
 * Store reads every `storeEveryHours` (free), home page / ads / social once
 * a day, discovery + summary once a week. Run-once keys live in shared state
 * (the queue clears dedup keys when a job finishes).
 */
@Injectable()
export class CiWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CiWorkerService.name);
  private timer: NodeJS.Timeout | null = null;
  private boot: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
    private readonly features: FeatureService,
    private readonly shared: SharedStateService,
    private readonly profiles: GlProfileService,
    private readonly tracker: CiTrackerService,
    private readonly ads: CiAdsService,
    private readonly social: CiSocialService,
    private readonly insights: CiInsightsService,
  ) {}

  onModuleInit() {
    this.jobs.registerWorker(CI_QUEUE, (p) => this.handle(p as CiJob), 2, 900);
    if (!runsBackground()) return;
    this.boot = setTimeout(() => void this.tick().catch((e) => this.logger.warn(`ci tick: ${(e as Error).message}`)), 4 * 60_000);
    this.timer = setInterval(() => void this.tick().catch((e) => this.logger.warn(`ci tick: ${(e as Error).message}`)), TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.boot) clearTimeout(this.boot);
  }

  private async capCents(companyId: number) {
    try {
      return (await this.profiles.get(companyId)).settings.monthlyGenCapCents;
    } catch {
      return 0;
    }
  }

  private async handle(job: CiJob) {
    const co = job.companyId;
    switch (job.kind) {
      case 'store': {
        const s = await this.insights.settings(co);
        await this.tracker.checkStore(co, job.competitorId, s.storeEveryHours);
        break;
      }
      case 'site':
        await this.tracker.checkSite(co, job.competitorId);
        break;
      case 'ads':
        await this.ads.refresh(co, job.competitorId, await this.capCents(co));
        break;
      case 'social':
        await this.social.refresh(co, job.competitorId, await this.capCents(co));
        break;
      case 'breakdown':
        await this.ads.autoBreakdown(co, 5);
        break;
      case 'discover':
        await this.insights.discover(co, await this.capCents(co));
        break;
      case 'summary':
        await this.insights.weeklySummary(co);
        break;
    }
  }

  async enqueue(job: CiJob, dedupKey: string, delayMs = 0) {
    const serialKey = 'competitorId' in job ? `ci:${job.competitorId}` : `ci:co:${job.companyId}`;
    await this.jobs.enqueue(CI_QUEUE, job, { dedupKey, delayMs, maxAttempts: 1, serialKey });
  }

  private async once(key: string, ttlSec: number, fn: () => Promise<void>) {
    if (await this.shared.get<number>(`cionce:${key}`)) return;
    await this.shared.set(`cionce:${key}`, Date.now(), ttlSec);
    await fn();
  }

  /** Queue every part for one competitor now (new competitor / "Check now"). */
  async checkNow(companyId: number, competitorId: number) {
    const s = await this.insights.settings(companyId);
    const c = await this.prisma.glCompetitor.findFirst({ where: { id: competitorId, company_id: companyId } });
    if (!c) return { queued: false };
    await this.enqueue({ kind: 'store', companyId, competitorId }, `ci:store:${competitorId}`);
    await this.enqueue({ kind: 'site', companyId, competitorId }, `ci:site:${competitorId}`);
    if (s.ads && c.fb_page) await this.enqueue({ kind: 'ads', companyId, competitorId }, `ci:ads:${competitorId}`);
    if (s.social && (c.ig_handle || c.tiktok_handle || c.fb_page)) await this.enqueue({ kind: 'social', companyId, competitorId }, `ci:social:${competitorId}`);
    return { queued: true };
  }

  async tick() {
    const companies = await this.features.companiesWith('competitor_intel');
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    const week = isoWeek(now);
    await this.once(`prune:${day}`, 36 * 3600, () => this.tracker.prune());
    for (const co of companies) {
      try {
        const s = await this.insights.settings(co);
        const comps = await this.prisma.glCompetitor.findMany({ where: { company_id: co, active: true } });
        const slotMs = s.storeEveryHours * 3600_000;
        for (const c of comps) {
          // Spread competitors across the slot so stores aren't all read at once.
          const slot = Math.floor((now.getTime() + (c.id % 7) * 60_000) / slotMs);
          await this.once(`store:${c.id}:${slot}`, Math.ceil(slotMs / 1000) + 600, () =>
            this.enqueue({ kind: 'store', companyId: co, competitorId: c.id }, `ci:store:${c.id}`),
          );
          await this.once(`site:${c.id}:${day}`, 36 * 3600, () =>
            this.enqueue({ kind: 'site', companyId: co, competitorId: c.id }, `ci:site:${c.id}`, 5 * 60_000),
          );
          if (s.ads && c.fb_page)
            await this.once(`ads:${c.id}:${day}`, 36 * 3600, () =>
              this.enqueue({ kind: 'ads', companyId: co, competitorId: c.id }, `ci:ads:${c.id}`, 10 * 60_000),
            );
          if (s.social && (c.ig_handle || c.tiktok_handle || c.fb_page))
            await this.once(`social:${c.id}:${day}`, 36 * 3600, () =>
              this.enqueue({ kind: 'social', companyId: co, competitorId: c.id }, `ci:social:${c.id}`, 15 * 60_000),
            );
        }
        if (!comps.length && !s.discovery) continue;
        if (s.ads)
          await this.once(`breakdown:${co}:${day}`, 36 * 3600, () => this.enqueue({ kind: 'breakdown', companyId: co }, `ci:breakdown:${co}`, 45 * 60_000));
        if (s.discovery)
          await this.once(`discover:${co}:${week}`, 8 * 86400, () => this.enqueue({ kind: 'discover', companyId: co }, `ci:discover:${co}`, 60 * 60_000));
        // Weekly summary on Monday from 04:00 UTC (09:00 in Pakistan).
        if (comps.length && now.getUTCDay() === 1 && now.getUTCHours() >= 4)
          await this.once(`summary:${co}:${week}`, 8 * 86400, () => this.enqueue({ kind: 'summary', companyId: co }, `ci:summary:${co}`));
      } catch (e) {
        this.logger.warn(`ci tick co=${co}: ${(e as Error).message}`);
      }
    }
  }
}

function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86_400_000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}
