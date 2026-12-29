import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { AdAccount, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { EncryptionService } from '../../../common/services/encryption.service';
import { JobQueueService } from '../../../common/services/job-queue.service';
import { countryIsoOf } from '../../../common/utils/registry-phone';
import { addDays, chunk } from '../growth.util';
import { AdPlatformAuthError, AdPlatformRateLimitError } from '../platforms/ad-platform.types';
import { MetaAdapter } from '../platforms/meta/meta.adapter';
import { MetaWriter, PostRunIds } from '../platforms/meta/meta.writer';
import { adStateOf, AdState, bestLift, isWebsiteSet, kindOf, liftOf, matchPost, PostNumbers, postState, shortcode, usualOf } from '../posts/post-math';
import { adName, audienceLabel, campaignBody, firstAdsetBody, RunInput, runProblems, siblingAdsetBody, SiblingAdset, watchSpec } from '../posts/post-run';
import { AdAccountsService } from './ad-accounts.service';
import { AdCreateService } from './ad-create.service';
import { AdSyncService } from './ad-sync.service';
import { completedEntityKeys, GrowthQueryService } from './growth-query.service';
import { GrowthRulesService } from './growth-rules.service';
import { GrowthVersionService } from './growth-version.service';

const QUEUE = 'growth-posts';
/** Instagram picture links expire, so an opened page re-reads after this long. */
const STALE_MS = 6 * 3_600_000;
const COOLDOWN_MS = 60_000;
const MAX_POSTS_READ = 150;
const MAX_ADS_READ = 1_500;
const INSIGHT_POSTS = 40;
const FRESH_DAYS = 30;

type Actor = { companyId: number; userId: number | null };

interface IgMedia {
  id: string;
  caption?: string;
  media_type?: string;
  media_product_type?: string;
  permalink?: string;
  media_url?: string;
  thumbnail_url?: string;
  timestamp?: string;
  like_count?: number;
  comments_count?: number;
  saved_count?: number;
  shares_count?: number;
  boost_eligibility_info?: { eligible_to_boost?: boolean };
}
const BASE_FIELDS = 'id,caption,media_type,media_product_type,permalink,media_url,thumbnail_url,timestamp,like_count,comments_count';
/** Richest first: an older API version or a narrower token falls back a step. */
const FIELD_SETS = [`${BASE_FIELDS},saved_count,shares_count,boost_eligibility_info`, `${BASE_FIELDS},boost_eligibility_info`, BASE_FIELDS];

interface Stat {
  spend: number;
  net: number;
  orders: number;
}

/**
 * Growth > Posts: the tenant's own Instagram posts, which of them already run
 * as ads, and running one (or several) as an ad on Instagram and Facebook
 * together. The post itself is the ad — nothing is uploaded again. Works on the
 * same accounts, campaigns, change log and undo as the rest of Growth.
 */
@Injectable()
export class GrowthPostsService implements OnModuleInit {
  private readonly logger = new Logger(GrowthPostsService.name);
  /** One run per ad account at a time (web is one process). */
  private readonly running = new Set<number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly jobs: JobQueueService,
    private readonly accounts: AdAccountsService,
    private readonly meta: MetaAdapter,
    private readonly writer: MetaWriter,
    private readonly creator: AdCreateService,
    private readonly adSync: AdSyncService,
    private readonly query: GrowthQueryService,
    private readonly rules: GrowthRulesService,
    private readonly version: GrowthVersionService,
  ) {}

  onModuleInit() {
    this.jobs.registerWorker(QUEUE, (p) => this.sync((p as { accountId: number }).accountId), 1, 600);
  }

  // ── reading ───────────────────────────────────────────────────────────────
  private async enqueue(accountId: number) {
    await this.jobs.enqueue(QUEUE, { accountId }, { dedupKey: `growth:posts:${accountId}`, maxAttempts: 1 });
  }

  async request(companyId: number, accountId: number) {
    const acc = await this.account(companyId, accountId);
    if (acc.posts_synced_at && Date.now() - acc.posts_synced_at.getTime() < COOLDOWN_MS) return { started: false };
    await this.enqueue(acc.id);
    return { started: true };
  }

  private async account(companyId: number, accountId: number) {
    const acc = await this.prisma.adAccount.findFirst({ where: { id: accountId, company_id: companyId, platform: 'meta', status: 'active' } });
    if (!acc) throw new NotFoundException('Meta ad account not found');
    return acc;
  }

  private async token(acc: AdAccount) {
    const token = await this.accounts.resolveToken(acc);
    if (!token) throw new BadRequestException('No token for this ad account. Reconnect it in Connections.');
    return token;
  }

  /** Worker: read posts + which ads use them. Every outcome is stamped, so a failure can't loop. */
  async sync(accountId: number) {
    const acc = await this.prisma.adAccount.findUnique({ where: { id: accountId } });
    if (!acc || acc.status !== 'active' || acc.platform !== 'meta') return;
    let error: string | null = null;
    try {
      const token = await this.token(acc);
      const n = await this.readPosts(acc, token);
      await this.readAds(acc, token);
      this.logger.log(`account ${acc.id}: ${n} posts`);
    } catch (e) {
      error = (e as Error).message.slice(0, 500);
      this.logger.warn(`posts (account ${acc.id}): ${error}`);
    }
    await this.prisma.adAccount.update({ where: { id: acc.id }, data: { posts_synced_at: new Date(), posts_error: error } });
    this.version.bump(acc.company_id, 'posts');
  }

  private async readPosts(acc: AdAccount, token: string): Promise<number> {
    const assets = await this.writer.listAssets(token, acc.external_id);
    const linked = assets.pages.filter((p) => p.instagramId);
    if (!linked.length) {
      throw new BadRequestException('No Instagram account is linked to the Facebook Pages of this ad account. Link it in Meta Business settings, then check again.');
    }
    let total = 0;
    let lastError: Error | null = null;
    for (const page of linked) {
      const igId = page.instagramId!;
      try {
        const media = await this.readMedia(acc.company_id, igId, token);
        await this.savePosts(acc, page.id, igId, assets.instagram.find((i) => i.id === igId)?.username ?? null, media);
        total += media.length;
      } catch (e) {
        if (e instanceof AdPlatformRateLimitError) throw e;
        lastError = e as Error;
      }
    }
    if (!total && lastError) {
      const denied = lastError instanceof AdPlatformAuthError && lastError.kind === 'permission';
      throw denied
        ? new BadRequestException('The token can’t read Instagram posts. It needs instagram_basic and pages_read_engagement, and the Instagram account must be assigned to it.')
        : lastError;
    }
    return total;
  }

  /** The ad token first; the Page's own token (Facebook & Instagram inbox) as a second key. */
  private async readMedia(companyId: number, igId: string, adToken: string): Promise<IgMedia[]> {
    const tokens = [adToken];
    const page = await this.prisma.metaPage.findFirst({ where: { company_id: companyId, ig_user_id: igId }, select: { page_token_encrypted: true } });
    if (page) {
      try {
        tokens.push(this.encryption.decrypt(page.page_token_encrypted));
      } catch {
        /* unreadable: the ad token is all we have */
      }
    }
    let last: unknown;
    for (const token of tokens) {
      for (const fields of FIELD_SETS) {
        try {
          const rows = await this.meta.graphList<IgMedia>(`/${igId}/media?fields=${fields}&limit=50`, token, MAX_POSTS_READ);
          if (rows.some((r) => r.saved_count == null && r.shares_count == null)) await this.addInsights(rows, token);
          return rows;
        } catch (e) {
          if (e instanceof AdPlatformRateLimitError) throw e;
          last = e;
        }
      }
    }
    throw last;
  }

  /** Saves / shares / reach for the newest posts, when the media read did not carry them. Best-effort. */
  private async addInsights(rows: IgMedia[], token: string) {
    for (const m of rows.slice(0, INSIGHT_POSTS)) {
      try {
        const r = await this.meta.graphGet<{ data?: Array<{ name: string; values?: Array<{ value?: number }> }> }>(`/${m.id}/insights?metric=saved,shares,reach`, token);
        const v = (n: string) => r.data?.find((d) => d.name === n)?.values?.[0]?.value;
        m.saved_count ??= v('saved');
        m.shares_count ??= v('shares');
        (m as IgMedia & { reach?: number }).reach = v('reach');
      } catch (e) {
        // No permission (or a limit): the same answer for every post, so stop asking.
        if (e instanceof AdPlatformRateLimitError || (e instanceof AdPlatformAuthError && e.kind !== 'other')) return;
      }
    }
  }

  private async savePosts(acc: AdAccount, pageId: string, igId: string, username: string | null, media: IgMedia[]) {
    const now = new Date();
    const rows = media.filter((m) => m.id && m.timestamp && !Number.isNaN(Date.parse(m.timestamp)));
    for (const part of chunk(rows, 50)) {
      await this.prisma.$transaction(
        part.map((m) => {
          const data = {
            page_id: pageId,
            ig_user_id: igId,
            ig_username: username?.slice(0, 128) ?? null,
            kind: kindOf(m.media_type, m.media_product_type),
            caption: m.caption ?? null,
            permalink: m.permalink?.slice(0, 500) ?? null,
            thumb_url: m.thumbnail_url ?? (m.media_type === 'VIDEO' ? null : m.media_url ?? null),
            posted_at: new Date(m.timestamp!),
            likes: m.like_count ?? null,
            comments: m.comments_count ?? null,
            saves: m.saved_count ?? null,
            shares: m.shares_count ?? null,
            reach: (m as IgMedia & { reach?: number }).reach ?? null,
            boostable: m.boost_eligibility_info?.eligible_to_boost ?? null,
            synced_at: now,
          };
          return this.prisma.growthPost.upsert({
            where: { company_id_account_id_external_id: { company_id: acc.company_id, account_id: acc.id, external_id: m.id } },
            create: { company_id: acc.company_id, account_id: acc.id, external_id: m.id, ...data },
            update: data,
          });
        }),
      );
    }
    // Posts deleted on Instagram: inside the span we just read, but not returned.
    if (rows.length) {
      const oldest = new Date(Math.min(...rows.map((m) => Date.parse(m.timestamp!))));
      await this.prisma.growthPost.deleteMany({
        where: { company_id: acc.company_id, account_id: acc.id, ig_user_id: igId, posted_at: { gte: oldest }, synced_at: { lt: now } },
      });
    }
  }

  /** Which post each ad shows, and why Meta rejected the rejected ones. */
  private async readAds(acc: AdAccount, token: string) {
    const act = acc.external_id.startsWith('act_') ? acc.external_id : `act_${acc.external_id}`;
    const posts = await this.prisma.growthPost.findMany({ where: { company_id: acc.company_id, account_id: acc.id }, select: { external_id: true, permalink: true } });
    const ids = new Set(posts.map((p) => p.external_id));
    const byLink = new Map(posts.map((p) => [shortcode(p.permalink) ?? '', p.external_id]));
    byLink.delete('');
    type AdRow = { id: string; creative?: { effective_instagram_media_id?: string; source_instagram_media_id?: string; instagram_permalink_url?: string } };
    const ads = await this.meta.graphList<AdRow>(
      `/${act}/ads?fields=${encodeURIComponent('id,creative{effective_instagram_media_id,source_instagram_media_id,instagram_permalink_url}')}&limit=200`,
      token,
      MAX_ADS_READ,
    );
    const rejected = await this.meta
      .graphList<{ id: string; ad_review_feedback?: { global?: Record<string, string> } }>(
        `/${act}/ads?fields=id,ad_review_feedback&effective_status=${encodeURIComponent('["DISAPPROVED"]')}&limit=100`,
        token,
        200,
      )
      .catch(() => []);
    const notes = new Map(
      rejected.map((r) => [r.id, Object.entries(r.ad_review_feedback?.global ?? {}).map(([k, v]) => `${k}: ${v}`).join(' ').slice(0, 500) || null]),
    );
    const current = await this.prisma.adEntity.findMany({ where: { account_id: acc.id, level: 'ad' }, select: { id: true, external_id: true, ig_media_id: true, review_note: true } });
    const known = new Map(current.map((e) => [e.external_id, e]));
    const updates: Prisma.PrismaPromise<unknown>[] = [];
    for (const ad of ads) {
      const e = known.get(ad.id);
      if (!e) continue; // arrives with the next hierarchy read
      const c = ad.creative;
      const post = matchPost({ source: c?.source_instagram_media_id, effective: c?.effective_instagram_media_id, permalink: c?.instagram_permalink_url }, ids, byLink);
      const note = notes.get(ad.id) ?? null;
      if (e.ig_media_id !== post || e.review_note !== note) {
        updates.push(this.prisma.adEntity.update({ where: { id: e.id }, data: { ig_media_id: post, review_note: note } }));
      }
    }
    for (const part of chunk(updates, 200)) await this.prisma.$transaction(part);
  }

  // ── the page ──────────────────────────────────────────────────────────────
  async list(companyId: number, accountId?: number) {
    const all = await this.prisma.adAccount.findMany({ where: { company_id: companyId, platform: 'meta', status: 'active' }, orderBy: { id: 'asc' } });
    const accounts = all.map((a) => ({ id: a.id, name: a.name ?? a.external_id }));
    const acc = all.find((a) => a.id === accountId) ?? all[0];
    if (!acc) return { accounts, account: null, posts: [], campaigns: [] };
    if (!acc.posts_synced_at || Date.now() - acc.posts_synced_at.getTime() > STALE_MS) await this.enqueue(acc.id).catch(() => undefined);

    const to = new Date().toISOString().slice(0, 10);
    const range = { from: addDays(to, -29), to, compare: 'none' as const, model: 'last' as const, win: 28 as const };
    const [posts, entities, made, tree, tired] = await Promise.all([
      this.prisma.growthPost.findMany({ where: { company_id: companyId, account_id: acc.id }, orderBy: { posted_at: 'desc' }, take: 300 }),
      this.prisma.adEntity.findMany({ where: { company_id: companyId, account_id: acc.id } }),
      this.prisma.adChangeLog.findMany({
        where: { company_id: companyId, account_id: acc.id, action: { in: ['create', 'duplicate'] }, undone_at: null, created_at: { gte: new Date(Date.now() - FRESH_DAYS * 86_400_000) } },
        select: { after: true },
      }),
      this.query.campaigns(companyId, range).catch(() => null),
      this.query.creatives(companyId, range).catch(() => null),
    ]);

    // Numbers per campaign / ad set / ad: the same figures the Campaigns page shows.
    const stats = new Map<string, Stat>();
    type N = { id: string; spend: number; net: number; orders: number; children: N[] };
    const walk = (rows: N[]) => {
      for (const r of rows) {
        stats.set(r.id, { spend: r.spend, net: r.net, orders: r.orders });
        walk(r.children ?? []);
      }
    };
    walk((tree?.rows ?? []) as unknown as N[]);
    const roas = (id: string) => {
      const s = stats.get(id);
      return s && s.spend > 0 ? Math.round((s.net / s.spend) * 10) / 10 : null;
    };
    const fatigued = new Set((tired?.rows ?? []).filter((r) => (r as unknown as { fatigued: boolean }).fatigued).map((r) => String((r as unknown as { id: string }).id)));

    const ended = completedEntityKeys(entities, Date.now());
    const fresh = new Set<string>();
    for (const m of made) {
      const a = (m.after ?? {}) as { campaignId?: string; adsetId?: string; inCampaign?: string; inAdset?: string; newIds?: string[] };
      for (const id of [a.campaignId, a.adsetId, a.inCampaign, a.inAdset, ...(a.newIds ?? [])]) if (id) fresh.add(id);
    }
    const byId = new Map(entities.map((e) => [`${e.level}:${e.external_id}`, e]));
    const stateOf = (e: { external_id: string; status: string | null }): AdState => adStateOf(e.status, ended.has(`ad:${e.external_id}`));
    const open = (e: (typeof entities)[number]) =>
      !/DELETED|ARCHIVED/i.test(e.status ?? '') && !ended.has(`${e.level}:${e.external_id}`) && (e.configured_status === 'ACTIVE' || fresh.has(e.external_id));
    const money = (v: unknown) => (v == null ? null : Number(v));
    const kids = (level: string, parent: string) => entities.filter((e) => e.level === level && e.parent_external_id === parent);
    const postIdOf = new Map(posts.map((p) => [p.external_id, p.id]));

    const campaigns = entities
      .filter((e) => e.level === 'campaign' && open(e))
      .map((c) => {
        const sets = kids('adset', c.external_id)
          .filter(open)
          .map((s) => {
            const ads = kids('ad', s.external_id)
              .filter(open)
              .map((a) => ({
                id: a.external_id,
                name: a.name,
                thumb: a.creative_thumb_url,
                on: a.configured_status === 'ACTIVE',
                state: stateOf(a),
                roas: roas(a.external_id),
                spend: stats.get(a.external_id)?.spend ?? 0,
                postId: (a.ig_media_id && postIdOf.get(a.ig_media_id)) || null,
              }))
              .sort((x, y) => y.spend - x.spend);
            return {
              id: s.external_id,
              name: s.name,
              on: s.configured_status === 'ACTIVE',
              dailyBudget: money(s.daily_budget),
              website: isWebsiteSet(s.destination_type),
              roas: roas(s.external_id),
              spend: stats.get(s.external_id)?.spend ?? 0,
              orders: stats.get(s.external_id)?.orders ?? 0,
              tired: !!ads[0]?.spend && fatigued.has(ads[0].id),
              ads,
            };
          })
          .sort((x, y) => y.spend - x.spend);
        return {
          id: c.external_id,
          name: c.name,
          on: c.configured_status === 'ACTIVE',
          objective: c.objective,
          sharedBudget: c.budget_owner === 'campaign',
          dailyBudget: money(c.daily_budget),
          roas: roas(c.external_id),
          spend: stats.get(c.external_id)?.spend ?? 0,
          canAddSet: sets.some((s) => s.website),
          isNew: fresh.has(c.external_id) && c.configured_status !== 'ACTIVE',
          sets,
        };
      })
      .filter((c) => c.sets.length || c.isNew)
      .sort((x, y) => Number(y.isNew) - Number(x.isNew) || y.spend - x.spend);

    // Where to start when unsure: the website ad set with the best return on real orders.
    const best = campaigns
      .flatMap((c) => c.sets)
      .filter((s) => s.website && s.on && !s.tired && s.orders >= 5 && s.roas != null)
      .sort((x, y) => y.roas! - x.roas!)[0];

    const usual = usualOf(posts.map((p) => ({ ...this.numbers(p), postedAt: p.posted_at })));
    const adsByPost = new Map<string, Array<(typeof entities)[number]>>();
    for (const e of entities) {
      if (e.level !== 'ad' || !e.ig_media_id || /DELETED|ARCHIVED/i.test(e.status ?? '')) continue;
      (adsByPost.get(e.ig_media_id) ?? adsByPost.set(e.ig_media_id, []).get(e.ig_media_id)!).push(e);
    }
    return {
      accounts,
      account: {
        id: acc.id,
        name: acc.name ?? acc.external_id,
        currency: acc.currency,
        username: posts[0]?.ig_username ?? null,
        syncedAt: acc.posts_synced_at,
        error: acc.posts_error,
      },
      currency: tree?.currency ?? acc.currency,
      bestSetId: best?.id ?? null,
      posts: posts.map((p) => {
        const n = this.numbers(p);
        const lift = liftOf(n, usual);
        const ads = (adsByPost.get(p.external_id) ?? []).map((a) => {
          const set = byId.get(`adset:${a.parent_external_id}`);
          const camp = byId.get(`campaign:${a.campaign_id}`);
          return {
            id: a.external_id,
            state: stateOf(a),
            note: a.review_note,
            adset: set?.name ?? null,
            campaign: camp?.name ?? null,
            ...(stats.get(a.external_id) ?? { spend: 0, net: 0, orders: 0 }),
          };
        });
        const spend = ads.reduce((t, a) => t + a.spend, 0);
        return {
          id: p.id,
          kind: p.kind,
          caption: p.caption,
          permalink: p.permalink,
          thumb: p.thumb_url,
          postedAt: p.posted_at,
          numbers: n,
          lift,
          best: bestLift(n, lift),
          boostable: p.boostable,
          skipped: !!p.skipped_at,
          state: postState(ads.map((a) => a.state)),
          ads,
          spend,
          roas: spend > 0 ? Math.round((ads.reduce((t, a) => t + a.net, 0) / spend) * 10) / 10 : null,
        };
      }),
      campaigns,
    };
  }

  private numbers(p: PostNumbers): PostNumbers {
    return { saves: p.saves, shares: p.shares, reach: p.reach, comments: p.comments, likes: p.likes };
  }

  /** Pixels, saved audiences, cities with many returns and a starting link — asked when the ad window opens. */
  async options(companyId: number, accountId: number) {
    const acc = await this.account(companyId, accountId);
    const token = await this.token(acc);
    const act = acc.external_id.startsWith('act_') ? acc.external_id : `act_${acc.external_id}`;
    const [a, audiences, last, store] = await Promise.all([
      this.creator.assets(companyId, accountId),
      this.meta
        .graphList<{ id: string; name: string; subtype?: string }>(`/${act}/customaudiences?fields=id,name,subtype&limit=100`, token, 200)
        .catch((e: Error) => {
          this.logger.warn(`audiences (account ${acc.id}): ${e.message}`);
          return [];
        }),
      this.prisma.adEntity.findFirst({
        where: { account_id: acc.id, level: 'ad', configured_status: 'ACTIVE', destination_url: { startsWith: 'https://' } },
        orderBy: { id: 'desc' },
        select: { destination_url: true },
      }),
      this.prisma.shopifyStore.findFirst({ where: { company_id: companyId, ...(acc.store_id ? { id: acc.store_id } : {}) }, orderBy: { id: 'asc' }, select: { shop_domain: true } }),
    ]);
    let url = '';
    try {
      const u = last?.destination_url ? new URL(last.destination_url) : null;
      // The shop's own site, not one ad's product page.
      if (u && !/(whatsapp|wa\.me|facebook|instagram|fb\.me)/i.test(u.hostname)) url = u.origin;
    } catch {
      /* odd link in Meta: fall back to the store */
    }
    if (!url && store?.shop_domain) url = `https://${store.shop_domain.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
    return {
      pixels: a.pixels,
      riskyCities: a.riskyCities,
      audiences: audiences.map((x) => ({ id: x.id, name: x.name, lookalike: x.subtype === 'LOOKALIKE' })),
      defaultUrl: url,
    };
  }

  async skip(companyId: number, id: number, skip: boolean) {
    const r = await this.prisma.growthPost.updateMany({ where: { id, company_id: companyId }, data: { skipped_at: skip ? new Date() : null } });
    if (!r.count) throw new NotFoundException('Post not found');
    return { ok: true };
  }

  // ── running a post ────────────────────────────────────────────────────────
  async run(actor: Actor, input: RunInput) {
    const problems = runProblems(input);
    if (problems.length) throw new BadRequestException(problems.join(' '));
    const { companyId } = actor;
    const acc = await this.account(companyId, input.accountId);
    const token = await this.token(acc);
    const rows = await this.prisma.growthPost.findMany({ where: { company_id: companyId, account_id: acc.id, id: { in: input.items.map((i) => i.postId) } } });
    if (rows.length !== input.items.length) throw new BadRequestException('One of the posts is no longer there. Refresh and pick again.');
    if (rows.some((p) => p.boostable === false)) throw new BadRequestException('Instagram does not allow one of these posts as an ad (often because of licensed music).');
    const own = async (level: 'campaign' | 'adset', id: string) => {
      const e = await this.prisma.adEntity.findFirst({ where: { company_id: companyId, account_id: acc.id, level, external_id: id } });
      if (!e) throw new NotFoundException(`That ${level === 'adset' ? 'ad set' : 'campaign'} was not found. Refresh and try again.`);
      return e;
    };
    const iso = async () => countryIsoOf((await this.prisma.company.findUnique({ where: { id: companyId }, select: { default_country_code: true } }))?.default_country_code);

    const byId = new Map(rows.map((p) => [p.id, p]));
    const posts = input.items.map((i) => {
      const p = byId.get(i.postId)!;
      return { id: p.id, mediaId: p.external_id, pageId: p.page_id, igUserId: p.ig_user_id, caption: p.caption, url: i.url };
    });
    const plan: Parameters<MetaWriter['createFromPosts']>[2] = { posts, cta: input.cta };
    let campaignRow: Awaited<ReturnType<typeof own>> | null = null;
    let adsetRow: Awaited<ReturnType<typeof own>> | null = null;
    if (input.mode === 'campaign') {
      const country = await iso();
      plan.campaign = campaignBody(input, acc.currency);
      plan.adset = (id) => firstAdsetBody(input, id, country);
    } else if (input.mode === 'adset') {
      campaignRow = await own('campaign', input.campaignId!);
      const shared = campaignRow.budget_owner === 'campaign' ? { lifetime: campaignRow.budget_type === 'lifetime' } : null;
      if (!shared && !(Number(input.budget) > 0)) throw new BadRequestException('Enter a daily budget for the new ad set.');
      const sibling = (
        await this.prisma.adEntity.findMany({ where: { account_id: acc.id, level: 'adset', parent_external_id: campaignRow.external_id }, orderBy: { id: 'desc' } })
      )
        .filter((s) => isWebsiteSet(s.destination_type) && !/DELETED|ARCHIVED/i.test(s.status ?? ''))
        .sort((a, b) => Number(b.configured_status === 'ACTIVE') - Number(a.configured_status === 'ACTIVE'))[0];
      if (!sibling) throw new BadRequestException('This campaign has no website ad set to copy the goal from. Pick another campaign or make a new one.');
      const country = await iso();
      const spec = await this.meta.graphGet<SiblingAdset>(
        `/${sibling.external_id}?fields=optimization_goal,billing_event,destination_type,promoted_object,attribution_spec,bid_amount,bid_constraints,end_time,targeting`,
        token,
      );
      plan.campaignId = campaignRow.external_id;
      plan.adset = (id) => siblingAdsetBody(input, id, spec, shared, acc.currency, country);
    } else {
      adsetRow = await own('adset', input.adsetId!);
      if (!isWebsiteSet(adsetRow.destination_type)) throw new BadRequestException('That ad set sends people to a chat, not to the website. Pick a website ad set.');
      plan.adsetId = adsetRow.external_id;
      plan.campaignId = adsetRow.campaign_id ?? undefined;
    }

    if (this.running.has(acc.id)) throw new ConflictException('An ad is already being made on this account. Wait a moment.');
    this.running.add(acc.id);
    try {
      const level = input.mode === 'campaign' ? 'campaign' : input.mode === 'adset' ? 'adset' : 'ad';
      const label = input.mode === 'campaign' ? input.name!.trim() : input.mode === 'adset' ? audienceLabel(input) : adName(posts[0]);
      const user = actor.userId ? await this.prisma.user.findUnique({ where: { id: actor.userId }, select: { name: true } }) : null;
      const log = await this.prisma.adChangeLog.create({
        data: {
          company_id: companyId, account_id: acc.id, user_id: actor.userId, user_name: user?.name ?? null, platform: 'meta', level,
          entity_id: 'new', entity_name: label.slice(0, 255), action: 'create', before: Prisma.JsonNull,
          after: { posts: posts.map((p) => p.mediaId), mode: input.mode } as Prisma.InputJsonValue, batch_id: randomUUID(),
        },
      });
      let ids: PostRunIds = { ads: [], failed: [] };
      const summary = () => {
        // Undo pauses the highest thing we made: the campaign, the ad set, or the ads.
        const made = {
          ...(input.mode === 'campaign' ? { campaignId: ids.campaignId } : { inCampaign: plan.campaignId, inAdset: ids.adsetId }),
          ...(input.mode === 'adset' ? { newIds: ids.adsetId ? [ids.adsetId] : [], level: 'adset' } : {}),
          ...(input.mode === 'existing' ? { newIds: ids.ads.map((a) => a.adId), level: 'ad' } : {}),
          adsetId: ids.adsetId,
          ads: ids.ads.map((a) => a.adId),
          posts: posts.map((p) => p.mediaId),
          paused: true,
        };
        return JSON.parse(JSON.stringify(made)) as Prisma.InputJsonValue;
      };
      const entityId = () => (input.mode === 'campaign' ? ids.campaignId : input.mode === 'adset' ? ids.adsetId : ids.ads[0]?.adId) ?? 'new';
      let failure: Error | null = null;
      try {
        ids = await this.writer.createFromPosts(token, acc.external_id, plan, (x) => {
          ids = x;
        });
      } catch (e) {
        failure = e as Error;
      }
      // Mirror what exists on Meta now, so it shows (and can be turned on) at once.
      await this.mirror(acc, input, ids, posts, campaignRow, adsetRow).catch((e: Error) => this.logger.warn(`mirror: ${e.message}`));
      await this.prisma.adChangeLog.update({
        where: { id: log.id },
        data: { result: failure ? 'failed' : 'ok', error: failure?.message.slice(0, 1000) ?? null, entity_id: entityId(), after: summary() },
      });
      this.version.bump(companyId, 'spend');
      void this.adSync.refreshEntities(acc.id);
      if (failure) {
        const left = (input.mode === 'campaign' && ids.campaignId) || (input.mode === 'adset' && ids.adsetId);
        throw new BadRequestException(left ? `${failure.message} The part already made is switched off.` : failure.message);
      }
      let watching = false;
      if (input.watch) watching = await this.watch(actor, ids.ads.map((a) => a.adId), label);
      return {
        logId: log.id,
        campaignId: ids.campaignId ?? null,
        adsetId: ids.adsetId ?? null,
        ads: ids.ads,
        failed: ids.failed,
        watching,
      };
    } finally {
      this.running.delete(acc.id);
    }
  }

  private async mirror(
    acc: AdAccount,
    input: RunInput,
    ids: PostRunIds,
    posts: Array<{ id: number; mediaId: string; caption: string | null; url: string }>,
    campaign: { external_id: string } | null,
    adset: { campaign_id: string | null } | null,
  ) {
    const thumbs = new Map((await this.prisma.growthPost.findMany({ where: { id: { in: posts.map((p) => p.id) } }, select: { id: true, thumb_url: true } })).map((p) => [p.id, p.thumb_url]));
    const base = { company_id: acc.company_id, account_id: acc.id, platform: 'meta', status: 'PAUSED', configured_status: 'PAUSED', updated_at: new Date() };
    const put = (level: string, external_id: string, data: Omit<Prisma.AdEntityUncheckedCreateInput, 'company_id' | 'account_id' | 'platform' | 'level' | 'external_id'>) =>
      this.prisma.adEntity.upsert({
        where: { account_id_level_external_id: { account_id: acc.id, level, external_id } },
        create: { ...base, ...data, level, external_id },
        update: { ...data },
      });
    const campaignId = ids.campaignId ?? campaign?.external_id ?? adset?.campaign_id ?? null;
    const now = new Date();
    if (input.mode === 'campaign' && ids.campaignId) {
      await put('campaign', ids.campaignId, {
        name: input.name!.trim(), campaign_id: ids.campaignId, objective: input.goal === 'traffic' ? 'OUTCOME_TRAFFIC' : 'OUTCOME_SALES',
        daily_budget: input.budget!, budget_owner: 'campaign', budget_type: 'daily', bid_strategy: 'LOWEST_COST_WITHOUT_CAP', start_time: now,
      });
    }
    if (input.mode !== 'existing' && ids.adsetId) {
      const own = input.mode === 'adset' && !!(campaign as { budget_owner?: string } | null) && (campaign as { budget_owner?: string }).budget_owner !== 'campaign';
      await put('adset', ids.adsetId, {
        name: audienceLabel(input), parent_external_id: campaignId, campaign_id: campaignId, destination_type: 'WEBSITE',
        budget_owner: own ? 'adset' : 'campaign', budget_type: own ? 'daily' : null, daily_budget: own ? input.budget : null, start_time: now,
      });
    }
    for (const a of ids.ads) {
      const p = posts.find((x) => x.id === a.postId)!;
      await put('ad', a.adId, {
        name: adName(p), parent_external_id: ids.adsetId, campaign_id: campaignId, creative_thumb_url: thumbs.get(a.postId) ?? null,
        destination_url: p.url, ig_media_id: p.mediaId,
      });
    }
  }

  /** A Growth rule for these ads: warns (never pauses by itself) when they lose money. */
  private async watch(actor: Actor, adIds: string[], label: string): Promise<boolean> {
    try {
      await this.rules.create(actor.companyId, actor.userId ?? 0, {
        name: `Watch: ${label}`.slice(0, 120),
        text: 'Made with the ad from Growth > Posts.',
        summary: 'Over the last 3 days, an ad returns less than 1.5× what it spends. Suggests pausing it.',
        spec: watchSpec(adIds),
        checkEveryMin: 720,
        cooldownHours: 72,
      });
      return true;
    } catch (e) {
      this.logger.warn(`watch rule: ${(e as Error).message}`);
      return false;
    }
  }
}
