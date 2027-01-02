import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { FeatureService } from '../../common/services/feature.service';
import { SharedStateService } from '../../common/services/shared-state.service';
import { runsBackground } from '../../common/utils/process-role';
import { tzOffsetOf } from '../../common/utils/sales-by-ship';
import { MetaSocialService } from '../inbox/meta-social/meta-social.service';
import { FbInsight, IgInsight, organicFbViews, reachError, splitIg, windows } from './reach-math';

const TICK_MS = 60 * 60_000;
const FRESH_MS = 20 * 3600_000;
const back = (month: string, n: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 - n, 1)).toISOString().slice(0, 7);

/** Reads reach and views of the connected Facebook and Instagram accounts once a day. Read only on Meta's side. */
@Injectable()
export class ReachService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReachService.name);
  private timer?: ReturnType<typeof setInterval>;
  private boot?: ReturnType<typeof setTimeout>;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeatureService,
    private readonly shared: SharedStateService,
    private readonly social: MetaSocialService,
  ) {}

  onModuleInit() {
    if (!runsBackground()) return;
    this.boot = setTimeout(() => void this.tick(), 90_000);
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.boot) clearTimeout(this.boot);
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      for (const id of await this.features.companiesWith('marketing_plan')) await this.sync(id).catch((e: Error) => this.logger.warn(`reach co=${id}: ${e.message}`));
    } finally {
      this.running = false;
    }
  }

  /** First look at the numbers: don't wait for the hourly job. */
  kick(companyId: number): void {
    void this.shared.setIfAbsent(`plan-reach:${companyId}`, 600).then((first) => (first ? this.sync(companyId) : undefined)).catch((e: Error) => this.logger.warn(`reach co=${companyId}: ${e.message}`));
  }

  /**
   * This month every day; last month until the day it closes; older months once
   * (from January of this year, and at least the three before this one).
   */
  async sync(companyId: number, now = new Date()): Promise<void> {
    const [company, pages, have] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } }),
      this.prisma.metaPage.findMany({ where: { company_id: companyId, status: { not: 'disconnected' } } }),
      this.prisma.socialReach.findMany({ where: { company_id: companyId } }),
    ]);
    if (!pages.length) return;
    const off = tzOffsetOf(company?.timezone).min;
    const local = new Date(now.getTime() + off * 60_000).toISOString().slice(0, 10);
    const cur = local.slice(0, 7);
    const count = Math.max(4, Number(cur.slice(5)));
    for (const page of pages) {
      let token: string;
      try { token = this.social.pageToken(page); } catch { continue; }
      for (let n = 0; n < count; n++) {
        const month = back(cur, n);
        for (const platform of ['instagram', 'facebook'] as const) {
          if (platform === 'instagram' && !page.ig_user_id) continue;
          const old = have.find((h) => h.meta_page_id === page.id && h.platform === platform && h.month === month);
          const stale = !old || now.getTime() - old.synced_at.getTime() > FRESH_MS;
          const moving = n === 0 || (n === 1 && Number(local.slice(8)) <= 6);
          // A finished month is read again only when it failed, or was last read while it was still running.
          const unfinished = !!old && (old.error != null || old.synced_at.getTime() < (windows(month, off, new Date(8.64e15))?.people.until ?? 0) * 1000);
          if (!stale || (!moving && old && !unfinished)) continue;
          const w = windows(month, off, now);
          if (!w) continue;
          const got = await (platform === 'instagram' ? this.instagram(page.ig_user_id as string, token, w) : this.facebook(page.page_id, token, month, local)).catch((e: Error & { code?: number }) => ({ error: reachError(e.message, e.code) }));
          const row = { reach: null, views: null, accounts: null, error: null, ...got, synced_at: now };
          // A failed read keeps the numbers that were there.
          const data = row.error && old ? { error: row.error, synced_at: now } : row;
          await this.prisma.socialReach.upsert({ where: { meta_page_id_platform_month: { meta_page_id: page.id, platform, month } }, create: { company_id: companyId, meta_page_id: page.id, platform, month, ...row }, update: data });
        }
      }
    }
  }

  private async instagram(id: string, token: string, w: NonNullable<ReturnType<typeof windows>>) {
    const ask = (metric: string, x: { since: number; until: number }) =>
      this.social.graph<IgInsight>('GET', `${id}/insights`, token, { query: { metric, metric_type: 'total_value', period: 'day', breakdown: 'media_product_type', since: String(x.since), until: String(x.until) } }).then(splitIg);
    const people = await ask('reach', w.people);
    let views: number | null = null;
    for (const x of w.views) {
      const v = await ask('views', x);
      if (v) views = (views ?? 0) + v.organic;
    }
    return { reach: people?.organic ?? null, accounts: people?.total ?? null, views };
  }

  private async facebook(id: string, token: string, month: string, today: string) {
    // Facebook counts whole days by date; the last one asked for is left out.
    const next = back(month, -1) + '-01';
    const until = next > today ? new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : next;
    const r = await this.social.graph<FbInsight>('GET', `${id}/insights`, token, { query: { metric: 'page_media_view', period: 'day', breakdown: 'is_from_ads', since: `${month}-01`, until } });
    return { views: organicFbViews(r) };
  }

  /** What Meta says, per account, for one month. */
  async month(companyId: number, month: string) {
    const [pages, rows] = await Promise.all([
      this.prisma.metaPage.findMany({ where: { company_id: companyId, status: { not: 'disconnected' } }, select: { id: true, name: true, ig_username: true } }),
      this.prisma.socialReach.findMany({ where: { company_id: companyId, month } }),
    ]);
    if (pages.length && !rows.length) this.kick(companyId);
    const n = (v: bigint | null) => (v == null ? null : Number(v));
    return {
      connected: pages.length > 0,
      rows: rows.flatMap((r) => {
        const p = pages.find((x) => x.id === r.meta_page_id);
        return p ? [{ pageId: p.id, name: r.platform === 'instagram' ? `@${p.ig_username ?? p.name}` : p.name, platform: r.platform, reach: n(r.reach), views: n(r.views), accounts: n(r.accounts), error: r.error, at: r.synced_at }] : [];
      }).sort((a, b) => a.pageId - b.pageId || b.platform.localeCompare(a.platform)),
    };
  }
}
