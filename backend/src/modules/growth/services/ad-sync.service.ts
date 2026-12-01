import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JobQueueService } from '../../../common/services/job-queue.service';
import { PlatformRegistry } from '../platforms/platform-registry';
import { AdEntityRow, AdPlatformAuthError, AdPlatformRateLimitError } from '../platforms/ad-platform.types';
import { AdAccountsService } from './ad-accounts.service';
import { FxService } from './fx.service';
import { GrowthVersionService } from './growth-version.service';
import { GrowthMirrorService } from '../store/growth-mirror.service';
import { addDays, chunk } from '../growth.util';
import { mergeInsightRows } from '../platforms/insight-merge';
import { runsBackground } from '../../../common/utils/process-role';
import { FeatureService } from '../../../common/services/feature.service';

export const ADS_QUEUE = 'growth-ads';
export const DEFAULT_SYNC_INTERVAL_MIN = 240;
const DEFAULT_WINDOW_DAYS = 3;
const ENTITY_REFRESH_MS = 6 * 3_600_000;
// On/off state is cheap to read and people expect a refresh to show a pause
// made in Ads Manager: re-read statuses on any pull older than this.
const STATUS_REFRESH_MS = 2 * 60_000;
const CHUNK_DAYS = 7; // per insights request (big windows time out on Meta) // a day's spend keeps firming up for ~72h
const MAX_WINDOW_DAYS = 90;
const TICK_MS = 10 * 60_000;
const TODAY_REFRESH_MS = 60 * 60_000;

interface AdsJob {
  accountId: number;
  sinceDays?: number;
  /** On-demand today pull: skip the (slow) ad-hierarchy refresh. */
  quick?: boolean;
}
const ON_DEMAND_COOLDOWN_MS = 5 * 60_000;

/** Extract a Shopify product handle from an ad destination URL (/products/<handle>). */
export function parseProductHandle(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = /\/products\/([^/?#]+)/.exec(url);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]).toLowerCase().slice(0, 255) || null;
  } catch {
    return m[1].toLowerCase().slice(0, 255);
  }
}

/**
 * Pulls ad hierarchy + ad-grain daily insights for every connected account on a
 * per-account cadence (in-process scheduler, mirrors CourierStatusSyncService).
 * Within the pulled window the account's rows are REPLACED (delete-then-insert)
 * so spend Meta later revises to zero / deleted ads never linger.
 */
@Injectable()
export class AdSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AdSyncService.name);
  private timer?: ReturnType<typeof setInterval>;
  private lastFxDay = '';
  /** accountId → last light today-refresh enqueue (in-process; worker-only scheduler). */
  private readonly lastQuick = new Map<number, number>();
  /** accountId → last light status refresh (in-process; jobs run in the worker). */
  private readonly lastStatus = new Map<number, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
    private readonly registry: PlatformRegistry,
    private readonly accounts: AdAccountsService,
    private readonly fx: FxService,
    private readonly version: GrowthVersionService,
    private readonly mirror: GrowthMirrorService,
    private readonly feature: FeatureService,
  ) {}

  onModuleInit() {
    this.jobs.registerWorker(ADS_QUEUE, (p) => this.handle(p as AdsJob), 2, 600);
    if (!runsBackground()) return; // APP_ROLE=web: the worker container schedules.
    this.timer = setInterval(() => void this.tick().catch((e) => this.logger.warn(`tick: ${e}`)), TICK_MS);
    setTimeout(() => void this.bootstrap().catch((e) => this.logger.warn(`bootstrap: ${e}`)), 90_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** First boot after the Growth migration: backfill 90 days at ad grain once. */
  private async bootstrap() {
    const granted = await this.feature.companiesWith('growth');
    const accounts = (
      await this.prisma.adAccount.findMany({ where: { status: 'active' }, select: { id: true, company_id: true } })
    ).filter((a) => granted.has(a.company_id));
    for (const a of accounts) {
      const adGrain = await this.prisma.adInsightDaily.findFirst({
        where: { account_id: a.id, NOT: { ad_id: { startsWith: 'c:' } } },
        select: { id: true },
      });
      if (!adGrain) {
        await this.jobs.enqueue(ADS_QUEUE, { accountId: a.id, sinceDays: MAX_WINDOW_DAYS } satisfies AdsJob, {
          dedupKey: `growth:ads:backfill:${a.id}`,
          maxAttempts: 2,
        });
      }
    }
    await this.tick();
  }

  private async tick() {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== this.lastFxDay) {
      this.lastFxDay = today;
      void this.fx.snapshotAll().catch(() => undefined);
    }
    await this.syncDue();
  }

  /** Enqueue a pull for every active account whose cadence elapsed. */
  async syncDue(): Promise<{ enqueued: number }> {
    // Super-admin module grant: a switched-off tenant's ads stop syncing.
    const granted = await this.feature.companiesWith('growth');
    const accounts = (
      await this.prisma.adAccount.findMany({
        where: { status: 'active' },
        select: { id: true, company_id: true, sync_interval_min: true, last_attempt_at: true },
      })
    ).filter((a) => granted.has(a.company_id));
    const now = Date.now();
    let enqueued = 0;
    for (const a of accounts) {
      const interval = Math.min(1440, Math.max(30, a.sync_interval_min ?? DEFAULT_SYNC_INTERVAL_MIN));
      const sinceFull = now - (a.last_attempt_at?.getTime() ?? 0);
      if (sinceFull >= interval * 60_000) {
        await this.request(a.id);
        this.lastQuick.set(a.id, now);
        enqueued++;
        continue;
      }
      // Today's spend must stay current even on a long (e.g. daily) cadence:
      // a light today+yesterday pull every hour, without moving the full-sync
      // clock. Same dedup key, so it never overlaps a running full sync.
      const lastQuick = Math.max(this.lastQuick.get(a.id) ?? 0, a.last_attempt_at?.getTime() ?? 0);
      if (now - lastQuick >= TODAY_REFRESH_MS) {
        this.lastQuick.set(a.id, now);
        await this.jobs.enqueue(ADS_QUEUE, { accountId: a.id, sinceDays: 2 } satisfies AdsJob, {
          dedupKey: `growth:ads:${a.id}`,
          maxAttempts: 2,
        });
        enqueued++;
      }
    }
    return { enqueued };
  }

  async request(accountId: number, sinceDays?: number) {
    await this.jobs.enqueue(ADS_QUEUE, { accountId, sinceDays } satisfies AdsJob, {
      dedupKey: `growth:ads:${accountId}`,
      maxAttempts: 2,
    });
    // Stamp the attempt at enqueue so a slow/failed run can't tight-loop the scheduler.
    await this.prisma.adAccount
      .update({ where: { id: accountId }, data: { last_attempt_at: new Date() } })
      .catch(() => undefined);
    return { started: true as const };
  }

  /**
   * Pull today + yesterday NOW for every active account of a tenant (Growth
   * page opened / refreshed on a period that includes today). Skips accounts
   * pulled in the last 5 min so page loads can't burn Meta's quota. The
   * `growth.updated` socket event refreshes the page when the data lands.
   */
  async requestToday(companyId: number) {
    const accounts = await this.prisma.adAccount.findMany({
      where: { company_id: companyId, status: 'active' },
      select: { id: true, last_success_at: true },
    });
    const now = Date.now();
    let started = 0;
    for (const a of accounts) {
      const last = Math.max(this.lastQuick.get(a.id) ?? 0, a.last_success_at?.getTime() ?? 0);
      if (now - last < ON_DEMAND_COOLDOWN_MS) continue;
      this.lastQuick.set(a.id, now);
      await this.jobs.enqueue(ADS_QUEUE, { accountId: a.id, sinceDays: 2, quick: true } satisfies AdsJob, {
        dedupKey: `growth:ads:${a.id}`,
        maxAttempts: 1,
      });
      started++;
    }
    return { started, accounts: accounts.length };
  }

  async requestForCompany(companyId: number) {
    const accounts = await this.prisma.adAccount.findMany({
      where: { company_id: companyId, status: 'active' },
      select: { id: true },
    });
    for (const a of accounts) await this.request(a.id);
    return { started: true as const, accounts: accounts.length };
  }

  private async handle(job: AdsJob) {
    const days = Math.min(Math.max(job.sinceDays ?? DEFAULT_WINDOW_DAYS, 1), MAX_WINDOW_DAYS);
    try {
      await this.pull(job.accountId, days, { skipEntities: job.quick });
    } catch (e) {
      const msg =
        e instanceof AdPlatformAuthError || e instanceof AdPlatformRateLimitError
          ? e.message
          : `Sync failed: ${(e as Error).message}`;
      await this.prisma.adAccount
        .update({ where: { id: job.accountId }, data: { last_error: msg.slice(0, 500) } })
        .catch(() => undefined);
      if (e instanceof AdPlatformAuthError) return; // retrying a bad token is pointless
      if (e instanceof AdPlatformRateLimitError) {
        // Throttled: resume after Meta's cool-down instead of hammering it. Saved
        // chunks are skipped on resume, so a long backfill finishes in steps.
        await this.jobs.enqueue(ADS_QUEUE, { accountId: job.accountId, sinceDays: job.sinceDays } satisfies AdsJob, {
          dedupKey: `growth:ads:resume:${job.accountId}`,
          delayMs: Math.max(e.retryAfterMs, 15 * 60_000),
          maxAttempts: 2,
        });
        return;
      }
      throw e;
    }
  }

  async pull(accountId: number, days: number, opts: { skipEntities?: boolean } = {}): Promise<number> {
    const acc = await this.prisma.adAccount.findUnique({ where: { id: accountId } });
    if (!acc || acc.status !== 'active') return 0;
    const adapter = this.registry.get(acc.platform);
    if (!adapter.available) return 0;
    const token = await this.accounts.resolveToken(acc);
    if (!token) throw new AdPlatformAuthError('No token available for this ad account. Reconnect it.', 'token');

    // Refresh account currency / timezone / name (no more hand-typed currency).
    const info = await adapter.getAccountInfo(token, acc.external_id).catch(() => null);
    const currency = info?.currency ?? acc.currency;
    if (info) {
      await this.prisma.adAccount.update({
        where: { id: acc.id },
        data: { name: info.name ?? acc.name, currency: info.currency ?? acc.currency, timezone: info.timezone ?? acc.timezone },
      });
    }

    // Hierarchy + creatives (best-effort: insights still land if this fails).
    // Hierarchy + creatives are heavy (thousands of ads) and change slowly:
    // refresh them at most every 6 hours to stay well inside Meta's quota.
    let entities: AdEntityRow[] = [];
    const lastEntity = await this.prisma.adEntity.findFirst({
      where: { account_id: acc.id },
      orderBy: { updated_at: 'desc' },
      select: { updated_at: true },
    });
    const entitiesFresh = !!lastEntity && Date.now() - lastEntity.updated_at.getTime() < ENTITY_REFRESH_MS;
    try {
      if (!entitiesFresh && !opts.skipEntities) {
        entities = await adapter.listEntities(token, acc.external_id, currency);
        await this.saveEntities(acc.company_id, acc.id, acc.platform, entities);
      }
    } catch (e) {
      if (e instanceof AdPlatformAuthError && e.kind !== 'other') throw e;
      this.logger.warn(`entities failed (account ${acc.id}): ${(e as Error).message}`);
    }
    if (entities.length) this.lastStatus.set(acc.id, Date.now());
    else await this.refreshStatuses(acc, token);

    // `until` = tomorrow: spend is dated in the account timezone; +1 day always
    // covers the account's "today" (the platform clamps to the present).
    const until = addDays(new Date().toISOString().slice(0, 10), 1);
    const since = addDays(until, -days);

    // Fill campaign/adset ids the report omits (Snap) from the hierarchy.
    const adMap = new Map(
      (entities.length
        ? entities
        : (await this.prisma.adEntity.findMany({ where: { account_id: acc.id, level: 'ad' } })).map((e) => ({
            level: 'ad' as const,
            externalId: e.external_id,
            parentExternalId: e.parent_external_id,
            campaignId: e.campaign_id,
          }))
      )
        .filter((e) => e.level === 'ad')
        .map((e) => [e.externalId, e]),
    );
    const base = await this.accounts.baseCurrency(acc.company_id);
    const fxCache = new Map<string, number>();

    // Pull + save in 7-day chunks, NEWEST first: a 90-day ad-level request in
    // one call timed out on Meta. Each chunk replaces only its own days, so a
    // failure later in a backfill keeps everything already saved.
    let total = 0;
    for (let chunkEnd = until; chunkEnd > since; chunkEnd = addDays(chunkEnd, -CHUNK_DAYS)) {
      const chunkStart = addDays(chunkEnd, -(CHUNK_DAYS - 1)) < since ? since : addDays(chunkEnd, -(CHUNK_DAYS - 1));
      // Resume: older chunks already pulled at ad grain in the last 12h are kept
      // (recent days are always re-pulled — their spend is still firming up).
      if (chunkEnd < addDays(until, -DEFAULT_WINDOW_DAYS - 1)) {
        const done = await this.prisma.adInsightDaily.findFirst({
          where: {
            account_id: acc.id,
            date: { gte: new Date(`${chunkStart}T00:00:00.000Z`), lte: new Date(`${chunkEnd}T00:00:00.000Z`) },
            NOT: { ad_id: { startsWith: 'c:' } },
            synced_at: { gte: new Date(Date.now() - 12 * 3_600_000) },
          },
          select: { id: true },
        });
        if (done) continue;
      }
      // Merge same (date, ad) rows first: the table is unique on them and the
      // write skips duplicates, which silently dropped spend (TikTok, Nov-2026).
      const rows = mergeInsightRows(await adapter.fetchInsights(token, acc.external_id, chunkStart, chunkEnd));
      const data: Prisma.AdInsightDailyCreateManyInput[] = [];
      for (const r of rows) {
        let fx = fxCache.get(r.date);
        if (fx === undefined) {
          fx = await this.fx.rate(currency, base, r.date);
          fxCache.set(r.date, fx);
        }
        const ent = adMap.get(r.adId);
        data.push({
          company_id: acc.company_id,
          account_id: acc.id,
          platform: acc.platform,
          date: new Date(`${r.date}T00:00:00.000Z`),
          campaign_id: (r.campaignId || ent?.campaignId || 'unknown').slice(0, 64),
          adset_id: (r.adsetId ?? ent?.parentExternalId ?? null)?.slice(0, 64) ?? null,
          ad_id: r.adId.slice(0, 64),
          currency,
          spend: r.spend,
          spend_base: Math.round(r.spend * fx * 100) / 100,
          impressions: Math.round(r.impressions),
          reach: Math.round(r.reach),
          clicks: Math.round(r.clicks),
          link_clicks: Math.round(r.linkClicks),
          video_3s: Math.round(r.video3s),
          thruplay: Math.round(r.thruplay),
          add_to_cart: r.addToCart,
          checkouts: r.checkouts,
          purchases: r.purchases,
          purchase_value: r.purchaseValue,
          purchase_value_base: Math.round(r.purchaseValue * fx * 100) / 100,
          messaging_started: r.messagingStarted,
        });
      }
      const winStart = new Date(`${chunkStart}T00:00:00.000Z`);
      const winEnd = new Date(`${chunkEnd}T00:00:00.000Z`);
      await this.prisma.$transaction(async (tx) => {
        await tx.adInsightDaily.deleteMany({ where: { account_id: acc.id, date: { gte: winStart, lte: winEnd } } });
        for (const part of chunk(data, 500)) await tx.adInsightDaily.createMany({ data: part, skipDuplicates: true });
      }, { timeout: 120_000 });
      total += rows.length;
      // Clear a stale error as soon as fresh data lands (the UI shows progress).
      await this.prisma.adAccount
        .update({ where: { id: acc.id }, data: { last_success_at: new Date(), last_error: null } })
        .catch(() => undefined);
    }
    const rows = { length: total };

    await this.prisma.adAccount.update({
      where: { id: acc.id },
      data: { last_success_at: new Date(), last_error: null },
    });
    this.version.bump(acc.company_id, 'spend');
    await this.mirror.enqueue(acc.company_id, 'ads');
    this.logger.log(`account ${acc.id} (${acc.platform}): ${rows.length} insight rows, ${entities.length} entities`);
    return rows.length;
  }

  /**
   * Re-read just the campaign / ad set / ad hierarchy (no insights) — used right
   * after CodesApp changes something on the platform so the table shows the new
   * settings and new copies immediately. Best-effort.
   */
  async refreshEntities(accountId: number): Promise<void> {
    const acc = await this.prisma.adAccount.findUnique({ where: { id: accountId } });
    if (!acc || acc.status !== 'active') return;
    const adapter = this.registry.get(acc.platform);
    const token = await this.accounts.resolveToken(acc);
    if (!token) return;
    try {
      const rows = await adapter.listEntities(token, acc.external_id, acc.currency);
      await this.saveEntities(acc.company_id, acc.id, acc.platform, rows);
      this.version.bump(acc.company_id, 'spend');
    } catch (e) {
      this.logger.warn(`refreshEntities (account ${accountId}): ${(e as Error).message}`);
    }
  }

  /**
   * Light refresh of on/off state + end dates (no creatives/budgets) so a pause
   * in Ads Manager shows on the next refresh instead of up to 6 h later.
   * Writes only rows whose values changed. Best-effort.
   */
  private async refreshStatuses(acc: { id: number; company_id: number; platform: string; external_id: string }, token: string) {
    const adapter = this.registry.get(acc.platform);
    if (!adapter.listStatuses) return;
    if (Date.now() - (this.lastStatus.get(acc.id) ?? 0) < STATUS_REFRESH_MS) return;
    this.lastStatus.set(acc.id, Date.now());
    try {
      const rows = await adapter.listStatuses(token, acc.external_id);
      const current = await this.prisma.adEntity.findMany({
        where: { account_id: acc.id },
        select: { id: true, level: true, external_id: true, status: true, configured_status: true, end_time: true },
      });
      const byKey = new Map(current.map((e) => [`${e.level}:${e.external_id}`, e]));
      const updates: Prisma.PrismaPromise<unknown>[] = [];
      for (const r of rows) {
        const e = byKey.get(`${r.level}:${r.externalId}`);
        if (!e) continue; // new objects arrive with the next full hierarchy refresh
        const status = r.status?.slice(0, 32) ?? null;
        const configured = r.configuredStatus?.slice(0, 16) ?? null;
        const end = r.endTime ? new Date(r.endTime) : null;
        const endOk = end && !Number.isNaN(end.getTime()) ? end : null;
        if (e.status === status && e.configured_status === configured && (e.end_time?.getTime() ?? null) === (endOk?.getTime() ?? null)) continue;
        updates.push(
          this.prisma.adEntity.update({ where: { id: e.id }, data: { status, configured_status: configured, end_time: endOk } }),
        );
      }
      for (const part of chunk(updates, 200)) await this.prisma.$transaction(part);
      if (updates.length) this.logger.log(`account ${acc.id}: ${updates.length} status change(s)`);
    } catch (e) {
      if (e instanceof AdPlatformAuthError && e.kind !== 'other') throw e;
      this.logger.warn(`status refresh failed (account ${acc.id}): ${(e as Error).message}`);
    }
  }

  private async saveEntities(companyId: number, accountId: number, platform: string, rows: AdEntityRow[]) {
    // Budget owner: a campaign with its own budget is CBO, so its ad sets do not own one.
    const cbo = new Set(
      rows.filter((e) => e.level === 'campaign' && (e.dailyBudget != null || e.lifetimeBudget != null)).map((e) => e.externalId),
    );
    const when = (v?: string | null) => {
      if (!v) return null;
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? null : d;
    };
    for (const part of chunk(rows, 200)) {
      await this.prisma.$transaction(
        part.map((e) => {
          const owner =
            e.level === 'campaign'
              ? cbo.has(e.externalId) ? 'campaign' : 'adset'
              : e.level === 'adset'
                ? cbo.has(e.campaignId ?? '') ? 'campaign' : 'adset'
                : null;
          const data = {
            parent_external_id: e.parentExternalId?.slice(0, 64) ?? null,
            campaign_id: e.campaignId?.slice(0, 64) ?? null,
            name: e.name?.slice(0, 512) ?? null,
            status: e.status?.slice(0, 32) ?? null,
            objective: e.objective?.slice(0, 64) ?? null,
            daily_budget: e.dailyBudget,
            creative_thumb_url: e.creativeThumbUrl,
            destination_url: e.destinationUrl,
            advertised_handle: parseProductHandle(e.destinationUrl),
            configured_status: e.configuredStatus?.slice(0, 16) ?? null,
            budget_owner: owner,
            budget_type: e.lifetimeBudget != null ? 'lifetime' : e.dailyBudget != null ? 'daily' : null,
            lifetime_budget: e.lifetimeBudget ?? null,
            bid_strategy: e.bidStrategy?.slice(0, 40) ?? null,
            bid_amount: e.bidAmount ?? null,
            roas_floor: e.roasFloor ?? null,
            optimization_goal: e.optimizationGoal?.slice(0, 40) ?? null,
            conversion_event: e.conversionEvent?.slice(0, 40) ?? null,
            destination_type: e.destinationType?.slice(0, 32) ?? null,
            attribution_spec: (e.attributionSpec ?? undefined) as Prisma.InputJsonValue | undefined,
            start_time: when(e.startTime),
            end_time: when(e.endTime),
            youtube_video_id: e.youtubeVideoId?.slice(0, 16) ?? null,
            updated_at: new Date(),
          };
          return this.prisma.adEntity.upsert({
            where: { account_id_level_external_id: { account_id: accountId, level: e.level, external_id: e.externalId.slice(0, 64) } },
            create: { company_id: companyId, account_id: accountId, platform, level: e.level, external_id: e.externalId.slice(0, 64), ...data },
            update: data,
          });
        }),
      );
    }
  }

}
