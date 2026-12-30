import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { AdAccount, GrowthPost, Prisma } from '@prisma/client';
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
import { mostUsed } from '../posts/brand';
import { lookIndex } from '../posts/looks';
import { sameVideos } from '../posts/same-video';
import { CreativeLists, embedUrl, facebookKind, labelOf, NO_LABEL, previewSrc, resolveLists, trackOf, twinsOf } from '../posts/library';
import { VideoSource } from '../platforms/meta/meta-video';
import { fileAdProblems, PICKED } from '../posts/drive-posts';
import { isTikTokSales, isTikTokWeb, sentVideos } from '../posts/tiktok-posts';
import { YT_KEY } from '../posts/youtube-posts';
import { adName, audienceLabel, campaignBody, firstAdsetBody, RunInput, runProblems, siblingAdsetBody, SiblingAdset, watchSpec } from '../posts/post-run';
import { AdAccountsService } from './ad-accounts.service';
import { AdCreateService } from './ad-create.service';
import { AdSyncService } from './ad-sync.service';
import { completedEntityKeys, GrowthQueryService } from './growth-query.service';
import { GrowthRulesService } from './growth-rules.service';
import { GrowthDrivePostsService } from './growth-drive-posts.service';
import { GrowthLooksService } from './growth-looks.service';
import { GrowthTikTokPostsService, TIKTOK_RUN_QUEUE } from './growth-tiktok-posts.service';
import { GrowthYoutubePostsService, YOUTUBE_RUN_QUEUE } from './growth-youtube-posts.service';
import { YoutubeService } from './youtube.service';
import { GrowthVersionService } from './growth-version.service';

const QUEUE = 'growth-posts';
/** Ads from Drive files: sending a video to Meta outlives one browser request. */
const META_RUN_QUEUE = 'growth-meta-run';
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

interface FbPost {
  id: string;
  message?: string;
  created_time?: string;
  permalink_url?: string;
  full_picture?: string;
  is_eligible_for_promotion?: boolean;
  is_instagram_eligible?: boolean;
  shares?: { count?: number };
  reactions?: { summary?: { total_count?: number } };
  comments?: { summary?: { total_count?: number } };
  attachments?: { data?: Array<{ media_type?: string; type?: string }> };
}
const FB_BASE = 'id,message,created_time,permalink_url,full_picture,attachments{media_type,type}';
const FB_COUNTS = 'shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)';
const FB_FIELD_SETS = [`${FB_BASE},${FB_COUNTS},is_eligible_for_promotion,is_instagram_eligible`, `${FB_BASE},${FB_COUNTS},is_eligible_for_promotion`, `${FB_BASE},${FB_COUNTS}`, FB_BASE];
/** A new profile or cover picture is not content. */
const NOT_CONTENT = /^(profile_media|cover_photo)$/;

interface Row {
  id: string;
  source: 'instagram' | 'facebook';
  kind: string;
  caption: string | null;
  permalink: string | null;
  thumb: string | null;
  postedAt: Date;
  likes: number | null;
  comments: number | null;
  saves: number | null;
  shares: number | null;
  reach: number | null;
  boostable: boolean | null;
  igEligible: boolean | null;
}

interface Stat {
  spend: number;
  net: number;
  orders: number;
}

/**
 * Growth > Creatives library: the tenant's own Instagram and Facebook posts,
 * which of them already run as ads, and running one (or several) as an ad on
 * both apps together. The post itself is the ad — nothing is uploaded again, and
 * videos play straight from Meta. Works on the same accounts, campaigns, change
 * log and undo as the rest of Growth.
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
    private readonly tiktok: GrowthTikTokPostsService,
    private readonly google: GrowthYoutubePostsService,
    private readonly youtube: YoutubeService,
    private readonly drive: GrowthDrivePostsService,
    private readonly looks: GrowthLooksService,
  ) {}

  onModuleInit() {
    this.jobs.registerWorker(QUEUE, (p) => this.sync((p as { accountId: number }).accountId), 1, 600);
    this.jobs.registerWorker(
      TIKTOK_RUN_QUEUE,
      async (p) => {
        const { logId, relist } = p as { logId?: number; relist?: number };
        if (relist) await this.tiktok.relist(relist);
        else if (logId) await this.tiktok.process(logId, (post) => this.videoOf(post));
      },
      1,
      1_200,
    );
    this.jobs.registerWorker(YOUTUBE_RUN_QUEUE, (p) => this.google.process((p as { logId: number }).logId, (post) => this.videoOf(post)), 1, 1_800);
    this.jobs.registerWorker(META_RUN_QUEUE, (p) => this.resume((p as { logId: number }).logId), 1, 1_800);
  }

  /** A video to send to another platform: Meta's fresh link, or the file from Drive. */
  private async videoOf(post: GrowthPost): Promise<VideoSource | null> {
    if (post.source === 'drive') return { bytes: async () => (await this.drive.file(post)).buffer };
    const { url } = await this.play(post.company_id, post.id);
    return url ? { url } : null;
  }

  // ── reading ───────────────────────────────────────────────────────────────
  private async enqueue(accountId: number) {
    await this.jobs.enqueue(QUEUE, { accountId }, { dedupKey: `growth:posts:${accountId}`, maxAttempts: 1 });
  }

  async request(companyId: number, accountId: number) {
    const acc = await this.prisma.adAccount.findFirst({ where: { id: accountId, company_id: companyId, platform: { in: ['meta', 'tiktok', 'google'] }, status: 'active' } });
    if (!acc) throw new NotFoundException('Ad account not found');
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
    if (!acc || acc.status !== 'active' || !['meta', 'tiktok', 'google'].includes(acc.platform)) return;
    let error: string | null = null;
    try {
      let read: { total: number; notes: string[] };
      if (acc.platform === 'tiktok') read = await this.tiktok.sync(acc);
      else if (acc.platform === 'google') {
        await this.youtube.requestForCompany(acc.company_id);
        read = await this.google.sync(acc);
      } else {
        const token = await this.token(acc);
        read = await this.readPosts(acc, token);
        await this.readAds(acc, token);
      }
      if (acc.platform !== 'google') await this.looks.fill(acc.company_id, acc.id);
      error = read.notes.join(' ').slice(0, 500) || null;
      this.logger.log(`account ${acc.id}: ${read.total} posts${error ? ` (${error})` : ''}`);
    } catch (e) {
      error = (e as Error).message.slice(0, 500);
      this.logger.warn(`posts (account ${acc.id}): ${error}`);
    }
    await this.prisma.adAccount.update({ where: { id: acc.id }, data: { posts_synced_at: new Date(), posts_error: error } });
    this.version.bump(acc.company_id, 'posts');
  }

  /** Every Page of the ad account: its Instagram posts and its own. One app failing never hides the other. */
  private async readPosts(acc: AdAccount, token: string): Promise<{ total: number; notes: string[] }> {
    const assets = await this.writer.listAssets(token, acc.external_id);
    if (!assets.pages.length) throw new BadRequestException('No Facebook Page is linked to this ad account. Link one in Meta Business settings, then check again.');
    const notes = new Set<string>();
    let total = 0;
    const attempt = async (app: 'Instagram' | 'Facebook', needs: string, read: () => Promise<number>) => {
      try {
        total += await read();
      } catch (e) {
        if (e instanceof AdPlatformRateLimitError) throw e;
        const denied = e instanceof AdPlatformAuthError && e.kind === 'permission';
        notes.add(denied ? `${app} posts can’t be read: the connection needs ${needs}.` : `${app}: ${(e as Error).message}`);
      }
    };
    for (const page of assets.pages) {
      const igId = page.instagramId;
      if (igId) {
        await attempt('Instagram', 'instagram_basic and pages_read_engagement, and the Instagram account assigned to it', async () => {
          const media = await this.readMedia(acc.company_id, igId, token);
          const rows = media.map((m): Row => ({
            id: m.id,
            source: 'instagram',
            kind: kindOf(m.media_type, m.media_product_type),
            caption: m.caption ?? null,
            permalink: m.permalink ?? null,
            thumb: m.thumbnail_url ?? (m.media_type === 'VIDEO' ? null : m.media_url ?? null),
            postedAt: new Date(m.timestamp ?? NaN),
            likes: m.like_count ?? null,
            comments: m.comments_count ?? null,
            saves: m.saved_count ?? null,
            shares: m.shares_count ?? null,
            reach: (m as IgMedia & { reach?: number }).reach ?? null,
            boostable: m.boost_eligibility_info?.eligible_to_boost ?? null,
            igEligible: null,
          }));
          return this.savePosts(acc, page.id, igId, assets.instagram.find((i) => i.id === igId)?.username ?? null, 'instagram', rows);
        });
      }
      await attempt('Facebook', 'pages_read_engagement, and the Page assigned to it', async () => {
        const posts = await this.readPagePosts(acc.company_id, page.id, token);
        const rows = posts
          .filter((p) => p.full_picture && !NOT_CONTENT.test(p.attachments?.data?.[0]?.type ?? ''))
          .map((p): Row => ({
            id: p.id,
            source: 'facebook',
            kind: facebookKind(p.attachments?.data?.[0]?.media_type, p.permalink_url),
            caption: p.message ?? null,
            permalink: p.permalink_url ?? null,
            thumb: p.full_picture ?? null,
            postedAt: new Date(p.created_time ?? NaN),
            likes: p.reactions?.summary?.total_count ?? null,
            comments: p.comments?.summary?.total_count ?? null,
            saves: null,
            // Facebook leaves the field out when nobody shared it.
            shares: p.reactions ? p.shares?.count ?? 0 : null,
            reach: null,
            boostable: p.is_eligible_for_promotion ?? null,
            igEligible: p.is_instagram_eligible ?? null,
          }));
        return this.savePosts(acc, page.id, igId ?? '', page.name, 'facebook', rows);
      });
    }
    return { total, notes: [...notes] };
  }

  /** Tokens that may read a Page, best first: the inbox connection's, the one Meta gives for it, the ad token. */
  private async pageTokens(companyId: number, pageId: string, adToken: string): Promise<string[]> {
    const out: string[] = [];
    const page = await this.prisma.metaPage.findFirst({ where: { company_id: companyId, page_id: pageId }, select: { page_token_encrypted: true } });
    if (page) {
      try {
        out.push(this.encryption.decrypt(page.page_token_encrypted));
      } catch {
        /* unreadable: the others are left */
      }
    }
    const own = await this.meta.graphGet<{ access_token?: string }>(`/${pageId}?fields=access_token`, adToken).catch((e) => {
      if (e instanceof AdPlatformRateLimitError) throw e;
      return null;
    });
    if (own?.access_token) out.push(own.access_token);
    return [...new Set([...out, adToken])];
  }

  private async readPagePosts(companyId: number, pageId: string, adToken: string): Promise<FbPost[]> {
    let last: unknown;
    for (const token of await this.pageTokens(companyId, pageId, adToken)) {
      for (const fields of FB_FIELD_SETS) {
        try {
          return await this.meta.graphList<FbPost>(`/${pageId}/published_posts?fields=${encodeURIComponent(fields)}&limit=50`, token, MAX_POSTS_READ);
        } catch (e) {
          if (e instanceof AdPlatformRateLimitError) throw e;
          last = e;
          // The token itself is refused: fewer fields won't help.
          if (e instanceof AdPlatformAuthError && e.kind === 'token') break;
        }
      }
    }
    throw last;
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
          if (rows.some((r) => r.saved_count == null || r.shares_count == null)) await this.addInsights(rows, token);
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

  private async savePosts(acc: AdAccount, pageId: string, igId: string, username: string | null, source: Row['source'], read: Row[]): Promise<number> {
    const now = new Date();
    const rows = read.filter((m) => m.id && !Number.isNaN(m.postedAt.getTime()));
    for (const part of chunk(rows, 50)) {
      await this.prisma.$transaction(
        part.map((m) => {
          const data = {
            source,
            page_id: pageId,
            ig_user_id: igId,
            ig_username: username?.slice(0, 128) ?? null,
            kind: m.kind,
            caption: m.caption,
            permalink: m.permalink?.slice(0, 500) ?? null,
            thumb_url: m.thumb,
            posted_at: m.postedAt,
            likes: m.likes,
            comments: m.comments,
            // Only the newest posts are asked for these: what an older one had stays.
            saves: m.saves ?? undefined,
            shares: m.shares ?? undefined,
            reach: m.reach ?? undefined,
            boostable: m.boostable,
            ig_eligible: m.igEligible,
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
    // Deleted on the app: inside the span we just read, but not returned.
    if (rows.length) {
      const oldest = new Date(Math.min(...rows.map((m) => m.postedAt.getTime())));
      await this.prisma.growthPost.deleteMany({
        where: { company_id: acc.company_id, account_id: acc.id, source, page_id: pageId, posted_at: { gte: oldest }, synced_at: { lt: now } },
      });
    }
    return rows.length;
  }

  /** Which post each ad shows, and why Meta rejected the rejected ones. */
  private async readAds(acc: AdAccount, token: string) {
    const act = acc.external_id.startsWith('act_') ? acc.external_id : `act_${acc.external_id}`;
    const posts = await this.prisma.growthPost.findMany({ where: { company_id: acc.company_id, account_id: acc.id }, select: { external_id: true, permalink: true } });
    const ids = new Set(posts.map((p) => p.external_id));
    const byLink = new Map(posts.map((p) => [shortcode(p.permalink) ?? '', p.external_id]));
    byLink.delete('');
    type AdRow = { id: string; creative?: { effective_instagram_media_id?: string; source_instagram_media_id?: string; instagram_permalink_url?: string; object_story_id?: string; effective_object_story_id?: string } };
    const ads = await this.meta.graphList<AdRow>(
      `/${act}/ads?fields=${encodeURIComponent('id,creative{effective_instagram_media_id,source_instagram_media_id,instagram_permalink_url,object_story_id,effective_object_story_id}')}&limit=200`,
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
    // An ad made from a Drive file shows no post; our own note of the file stays.
    const files = new Set((await this.prisma.growthPost.findMany({ where: { company_id: acc.company_id, source: 'drive' }, select: { external_id: true } })).map((p) => p.external_id));
    const updates: Prisma.PrismaPromise<unknown>[] = [];
    for (const ad of ads) {
      const e = known.get(ad.id);
      if (!e) continue; // arrives with the next hierarchy read
      const c = ad.creative;
      const post = matchPost({ source: c?.source_instagram_media_id, effective: c?.effective_instagram_media_id, permalink: c?.instagram_permalink_url, story: c?.object_story_id ?? c?.effective_object_story_id }, ids, byLink) ?? (e.ig_media_id && files.has(e.ig_media_id) ? e.ig_media_id : null);
      const note = notes.get(ad.id) ?? null;
      if (e.ig_media_id !== post || e.review_note !== note) {
        updates.push(this.prisma.adEntity.update({ where: { id: e.id }, data: { ig_media_id: post, review_note: note } }));
      }
    }
    for (const part of chunk(updates, 200)) await this.prisma.$transaction(part);
  }

  // ── the page ──────────────────────────────────────────────────────────────
  /** One ad account per platform at a time; TikTok and Google follow the store of the Meta one unless picked. */
  async list(companyId: number, accountId?: number, tiktokId?: number, googleId?: number) {
    const live = await this.prisma.adAccount.findMany({ where: { company_id: companyId, platform: { in: ['meta', 'tiktok', 'google'] }, status: 'active' }, orderBy: { id: 'asc' } });
    const all = live.filter((a) => a.platform === 'meta');
    const ttAll = live.filter((a) => a.platform === 'tiktok');
    const accounts = all.map((a) => ({ id: a.id, name: a.name ?? a.external_id }));
    const acc: AdAccount | undefined = all.find((a) => a.id === accountId) ?? all[0];
    const gAll = live.filter((a) => a.platform === 'google');
    const beside = (rows: AdAccount[], id?: number): AdAccount | undefined => rows.find((a) => a.id === id) ?? rows.find((a) => acc?.store_id != null && a.store_id === acc.store_id) ?? rows[0];
    const tt = beside(ttAll, tiktokId);
    const gg = beside(gAll, googleId);
    const channels = await this.prisma.youtubeChannel.count({ where: { company_id: companyId, status: 'active' } });
    const used = [acc, tt, gg].filter((a): a is AdAccount => !!a);
    const usedIds = used.map((a) => a.id);
    const lists = await this.lists(companyId);
    const [drive, approved] = await Promise.all([this.drive.status(companyId), this.drive.mirror(companyId)]);
    if (!used.length && !channels) return { accounts, account: null, tiktok: null, youtube: null, drive, making: [], posts: [], campaigns: [], lists, fromStore: [] };
    for (const a of used) if (!a.posts_synced_at || Date.now() - a.posts_synced_at.getTime() > STALE_MS) await this.enqueue(a.id).catch(() => undefined);

    const to = new Date().toISOString().slice(0, 10);
    const range = { from: addDays(to, -29), to, compare: 'none' as const, model: 'last' as const, win: 28 as const };
    const [stored, entities, made, tree, tired, defaultUrl] = await Promise.all([
      this.prisma.growthPost.findMany({ where: { company_id: companyId, OR: [{ account_id: { in: usedIds } }, { source: { in: ['youtube', 'drive'] } }] }, orderBy: { posted_at: 'desc' }, take: 1_500 }),
      this.prisma.adEntity.findMany({ where: { company_id: companyId, account_id: { in: usedIds } } }),
      this.prisma.adChangeLog.findMany({
        where: { company_id: companyId, account_id: { in: usedIds }, action: { in: ['create', 'duplicate'] }, undone_at: null, created_at: { gte: new Date(Date.now() - FRESH_DAYS * 86_400_000) } },
        select: { id: true, after: true, platform: true, result: true, entity_name: true, created_at: true },
      }),
      this.query.campaigns(companyId, range).catch(() => null),
      this.query.creatives(companyId, range).catch(() => null),
      this.shopUrl(used),
    ]);

    // A Facebook copy of an Instagram post is the same post: its ads count for the Instagram one.
    const plain = (src: string) => stored.filter((p) => p.source === src).map((p) => ({ id: p.external_id, caption: p.caption, postedAt: p.posted_at }));
    const twins = twinsOf(plain('facebook'), plain('instagram'));
    const posts = stored.filter((p) => !twins.has(p.external_id));
    const postOf = (mediaId: string | null) => (mediaId ? twins.get(mediaId) ?? mediaId : null);
    // A Google ad plays a YouTube video: one of the channel's own, or one we sent from a Facebook / Instagram post.
    const sentTo = new Map(posts.map((p) => [sentVideos(p.sent_videos)[YT_KEY] ?? '', p.external_id]));
    sentTo.delete('');
    const shownBy = (e: { platform: string; ig_media_id: string | null; youtube_video_id: string | null }) =>
      e.platform === 'google' ? (e.youtube_video_id ? sentTo.get(e.youtube_video_id) ?? e.youtube_video_id : null) : postOf(e.ig_media_id);

    // An ad uploaded in Ads Manager has no link to a post: the same picture is the next best proof.
    // The same video on several apps is one card, shown as its main post.
    const cardOf = sameVideos(
      posts.filter((p) => !p.alone).map((p) => ({ id: p.external_id, source: p.source, caption: p.caption, postedAt: p.posted_at, look: p.look, video: p.kind === 'reel' || p.kind === 'video' })),
    );
    const idOf = new Map(posts.map((p) => [p.external_id, p.id]));
    const postIdOf = new Map(posts.map((p) => [p.external_id, idOf.get(cardOf.get(p.external_id) ?? '') ?? p.id]));
    const sameLook = lookIndex(stored.filter((p) => p.source !== 'drive'));
    const shownOn = (e: (typeof entities)[number]): { ids: string[]; byPicture: boolean } => {
      const exact = shownBy(e);
      if (exact && postIdOf.has(exact)) return { ids: [exact], byPicture: false };
      return { ids: [...new Set(sameLook(e.look).map((id) => twins.get(id) ?? id))].filter((id) => postIdOf.has(id)), byPicture: true };
    };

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
    const stateOf = (e: { external_id: string; status: string | null; ad_state: string | null }): AdState => (e.ad_state as AdState | null) ?? adStateOf(e.status, ended.has(`ad:${e.external_id}`));
    const open = (e: (typeof entities)[number]) =>
      !/DELETED|ARCHIVED/i.test(e.status ?? '') && !ended.has(`${e.level}:${e.external_id}`) && (e.configured_status === 'ACTIVE' || fresh.has(e.external_id));
    const money = (v: unknown) => (v == null ? null : Number(v));
    const kids = (level: string, parent: string) => entities.filter((e) => e.level === level && e.parent_external_id === parent);

    const everywhere = entities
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
                postId: postIdOf.get(shownOn(a).ids[0] ?? '') ?? null,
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
          platform: c.platform,
          name: c.name,
          on: c.configured_status === 'ACTIVE',
          objective: c.objective,
          sharedBudget: c.budget_owner === 'campaign',
          dailyBudget: money(c.daily_budget),
          roas: roas(c.external_id),
          spend: stats.get(c.external_id)?.spend ?? 0,
          canAddSet: c.platform === 'google' ? c.objective === 'DEMAND_GEN' : c.platform === 'tiktok' ? isTikTokWeb(c.objective) : sets.some((s) => s.website),
          sales: c.platform === 'tiktok' && isTikTokSales(c.objective),
          isNew: fresh.has(c.external_id) && c.configured_status !== 'ACTIVE',
          sets,
        };
      })
      .filter((c) => c.sets.length || c.isNew)
      .sort((x, y) => Number(y.isNew) - Number(x.isNew) || y.spend - x.spend);

    const campaigns = everywhere.filter((c) => c.platform === 'meta');
    // Where to start when unsure: the website ad set with the best return on real orders.
    const best = campaigns
      .flatMap((c) => c.sets)
      .filter((s) => s.website && s.on && !s.tired && s.orders >= 5 && s.roas != null)
      .sort((x, y) => y.roas! - x.roas!)[0];

    // Each app against itself: Facebook and Instagram counts are not alike.
    const usualFor = (src: string) => usualOf(posts.filter((p) => p.source === src).map((p) => ({ ...this.numbers(p), postedAt: p.posted_at })));
    const usual: Record<string, PostNumbers> = { instagram: usualFor('instagram'), facebook: usualFor('facebook'), tiktok: usualFor('tiktok'), youtube: usualFor('youtube') };
    const adsByPost = new Map<string, Array<(typeof entities)[number]>>();
    const byPicture = new Set<string>();
    // Running ads that show none of these posts: creators' posts, and videos made only for ads.
    const other = { count: 0, spend: 0 };
    for (const e of entities) {
      if (e.level !== 'ad' || /DELETED|ARCHIVED/i.test(e.status ?? '')) continue;
      const on = shownOn(e);
      if (on.ids.length && on.byPicture) byPicture.add(e.external_id);
      for (const key of on.ids) (adsByPost.get(key) ?? adsByPost.set(key, []).get(key)!).push(e);
      const spend = stats.get(e.external_id)?.spend ?? 0;
      if (!on.ids.length && spend > 0 && stateOf(e) === 'live') {
        other.count++;
        other.spend += spend;
      }
    }
    const adIds = [...new Set([...adsByPost.values()].flat().map((e) => e.external_id))];
    const spent = new Set(
      adIds.length
        ? (await this.prisma.adInsightDaily.groupBy({ by: ['ad_id'], where: { account_id: { in: usedIds }, ad_id: { in: adIds }, spend: { gt: 0 } } })).map((r) => r.ad_id)
        : [],
    );
    const fromStore = lists.categories.length ? [] : await this.storeCategories(companyId);
    const copied = new Set(twins.values());
    // TikTok lists a new ad only after a few minutes: until then our own record of it counts.
    const making: number[] = [];
    const unlisted = new Map<string, { platform: string; adset: string | null; campaign: string | null }>();
    for (const m of made) {
      if ((m.platform === 'meta' && m.result !== 'pending') || Date.now() - m.created_at.getTime() > 86_400_000) continue;
      const a = (m.after ?? {}) as { posts?: string[]; ads?: Array<{ postId: number }>; adsetId?: string; campaignId?: string; inAdset?: string; inCampaign?: string };
      if (m.result === 'pending') {
        if (Date.now() - m.created_at.getTime() < 30 * 60_000) making.push(m.id);
        continue;
      }
      const setId = a.adsetId ?? a.inAdset;
      for (const x of a.ads ?? []) {
        const p = posts.find((y) => y.id === x.postId);
        if (!p || (adsByPost.get(p.external_id) ?? []).some((e) => e.parent_external_id === setId)) continue;
        unlisted.set(p.external_id, { platform: m.platform, adset: byId.get(`adset:${setId}`)?.name ?? null, campaign: byId.get(`campaign:${a.campaignId ?? a.inCampaign}`)?.name ?? m.entity_name });
      }
    }
    const rows = posts.map((p) => {
      const n = this.numbers(p);
      const lift = liftOf(n, usual[p.source] ?? usual.instagram);
      const best = bestLift(n, lift);
      const ads = (adsByPost.get(p.external_id) ?? []).map((a) => ({
        id: a.external_id,
        platform: a.platform,
        state: stateOf(a),
        note: a.review_note,
        byPicture: byPicture.has(a.external_id),
        adset: byId.get(`adset:${a.parent_external_id}`)?.name ?? null,
        campaign: byId.get(`campaign:${a.campaign_id}`)?.name ?? null,
        ...(stats.get(a.external_id) ?? { spend: 0, net: 0, orders: 0 }),
      }));
      const soon = unlisted.get(p.external_id);
      if (soon) ads.push({ id: `new:${p.id}`, state: 'off', note: null, byPicture: false, ...soon, spend: 0, net: 0, orders: 0 });
      return {
        key: p.external_id,
        row: {
          id: p.id,
          source: p.source,
          alsoOnFacebook: p.source === 'instagram' && copied.has(p.external_id),
          // Drive: 'picked' from the person's Drive, or an item of the Content board.
          file: p.source === 'drive' ? { picked: p.page_id === PICKED, contentId: p.page_id === PICKED ? null : Number(p.page_id), approved: p.page_id === PICKED || approved.has(p.page_id) } : null,
          instagram: p.source === 'instagram' || p.source === 'drive' || (!!p.ig_user_id && p.ig_eligible !== false),
          category: labelOf(p.category, p.caption, lists.categories),
          type: labelOf(p.product_type, p.caption, lists.types),
          kind: p.kind,
          caption: p.caption,
          permalink: p.permalink,
          thumb: p.thumb_url,
          postedAt: p.posted_at,
          username: p.ig_username,
          numbers: n,
          lift,
          best: best && { ...best, on: p.source },
          boostable: p.boostable,
          skipped: !!p.skipped_at,
          ...adSummary(ads),
        },
      };
    });
    type Row = (typeof rows)[number]['row'];
    /** What the ads say about a post, or about one video on several apps. */
    function adSummary<A extends { id: string; state: AdState; spend: number; net: number }>(all: A[]) {
      const ads = [...new Map(all.map((a) => [a.id, a])).values()];
      const spend = ads.reduce((t, a) => t + a.spend, 0);
      return { ads, spend, state: postState(ads.map((a) => a.state)), roas: spend > 0 ? Math.round((ads.reduce((t, a) => t + a.net, 0) / spend) * 10) / 10 : null };
    }
    const track = (r: Row, since: Date) => trackOf(r.state, r.ads.some((a) => spent.has(a.id)), (Date.now() - since.getTime()) / 86_400_000);
    const single = (r: Row) => ({ ...r, track: track(r, r.postedAt) });
    const members = new Map<string, Row[]>();
    for (const { key, row } of rows) {
      const main = cardOf.get(key) ?? key;
      const list = members.get(main) ?? [];
      if (key === main) list.unshift(row);
      else list.push(row);
      members.set(main, list);
    }
    const cards = [...members.values()].map((all) => {
      const [main, ...copies] = all;
      if (!copies.length) return { ...single(main), copies: [] };
      // A label a person picked on any app wins over one suggested from a caption.
      const label = (k: 'category' | 'type') => all.map((r) => r[k]).find((l) => l.by === 'person') ?? all.map((r) => r[k]).find((l) => l.id) ?? main[k];
      const one = {
        ...main,
        ...adSummary(all.flatMap((r) => r.ads)),
        category: label('category'),
        type: label('type'),
        best: all.map((r) => r.best).filter((b): b is NonNullable<typeof b> => !!b).sort((a, b) => b.times - a.times)[0] ?? null,
        skipped: all.some((r) => r.skipped),
        // Waiting since it first went out, on any app.
        postedAt: new Date(Math.min(...all.map((r) => r.postedAt.getTime()))),
      };
      return { ...single(one), copies: all.map((r) => ({ ...single(r), copies: [] })) };
    });
    return {
      accounts,
      tiktok: tt
        ? {
            accounts: ttAll.map((a) => ({ id: a.id, name: a.name ?? a.external_id })),
            account: { id: tt.id, name: tt.name ?? tt.external_id, currency: tt.currency, syncedAt: tt.posts_synced_at, error: tt.posts_error },
            campaigns: everywhere.filter((c) => c.platform === 'tiktok'),
          }
        : null,
      youtube:
        gg || channels
          ? {
              channels,
              accounts: gAll.map((a) => ({ id: a.id, name: a.name ?? a.external_id })),
              account: gg ? { id: gg.id, name: gg.name ?? gg.external_id, currency: gg.currency, syncedAt: gg.posts_synced_at, error: gg.posts_error } : null,
              campaigns: everywhere.filter((c) => c.platform === 'google'),
            }
          : null,
      drive,
      making,
      otherAds: other,
      account: acc && {
        id: acc.id,
        name: acc.name ?? acc.external_id,
        currency: acc.currency,
        username: posts.find((p) => p.source === 'instagram')?.ig_username ?? posts[0]?.ig_username ?? null,
        syncedAt: acc.posts_synced_at,
        error: acc.posts_error,
      },
      currency: tree?.currency ?? acc?.currency ?? tt?.currency ?? gg?.currency ?? null,
      bestSetId: best?.id ?? null,
      defaultUrl,
      lists,
      fromStore,
      posts: cards,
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
    const [a, audiences, defaultUrl, inUse] = await Promise.all([
      this.creator.assets(companyId, accountId),
      this.meta
        .graphList<{ id: string; name: string; subtype?: string }>(`/${act}/customaudiences?fields=id,name,subtype&limit=100`, token, 200)
        .catch((e: Error) => {
          this.logger.warn(`audiences (account ${acc.id}): ${e.message}`);
          return [];
        }),
      this.shopUrl([acc]),
      // An account can see the pixels of every brand in the business: the one its running ads use is the right one.
      this.meta
        .graphList<{ promoted_object?: { pixel_id?: string } }>(`/${act}/adsets?fields=promoted_object&effective_status=${encodeURIComponent('["ACTIVE"]')}&limit=100`, token, 300)
        .catch((e: Error) => {
          this.logger.warn(`pixels in use (account ${acc.id}): ${e.message}`);
          return [];
        }),
    ]);
    const used = mostUsed(inUse.map((s) => s.promoted_object?.pixel_id));
    return {
      pixels: a.pixels,
      pixelId: a.pixels.find((p) => p.id === used)?.id ?? (a.pixels.length === 1 ? a.pixels[0].id : null),
      pages: a.pages.map((p) => ({ id: p.id, name: p.name })),
      riskyCities: a.riskyCities,
      audiences: audiences.map((x) => ({ id: x.id, name: x.name, lookalike: x.subtype === 'LOOKALIKE' })),
      defaultUrl,
    };
  }

  /** The shop's own site (not one ad's product page), to start the link field. */
  private async shopUrl(accs: AdAccount[]): Promise<string> {
    if (!accs.length) return '';
    const storeId = accs.find((a) => a.store_id)?.store_id;
    const [last, store] = await Promise.all([
      this.prisma.adEntity.findFirst({
        where: { account_id: { in: accs.map((a) => a.id) }, level: 'ad', configured_status: 'ACTIVE', destination_url: { startsWith: 'https://' } },
        orderBy: { id: 'desc' },
        select: { destination_url: true },
      }),
      this.prisma.shopifyStore.findFirst({ where: { company_id: accs[0].company_id, ...(storeId ? { id: storeId } : {}) }, orderBy: { id: 'asc' }, select: { shop_domain: true } }),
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
    return url;
  }

  private async lists(companyId: number): Promise<CreativeLists> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { creative_lists: true } });
    return resolveLists(c?.creative_lists);
  }

  /** Category names already used in Inventory: a start for an empty list. */
  private async storeCategories(companyId: number): Promise<string[]> {
    const rows = await this.prisma.inventoryItem.groupBy({
      by: ['category'],
      where: { company_id: companyId, category: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { category: 'desc' } },
      take: 12,
    });
    return rows.map((r) => r.category?.trim() ?? '').filter(Boolean);
  }

  async saveLists(companyId: number, input: unknown) {
    const lists = resolveLists(input);
    await this.prisma.company.update({ where: { id: companyId }, data: { creative_lists: lists as unknown as Prisma.InputJsonValue } });
    this.version.bump(companyId, 'posts');
    return lists;
  }

  async update(companyId: number, id: number, d: { skip?: boolean; alone?: boolean; category?: string | null; type?: string | null }) {
    const data: Prisma.GrowthPostUpdateManyMutationInput = {};
    if (d.skip !== undefined) data.skipped_at = d.skip ? new Date() : null;
    if (d.alone !== undefined) data.alone = d.alone;
    if (d.category !== undefined || d.type !== undefined) {
      const lists = await this.lists(companyId);
      const ok = (v: string | null | undefined, list: CreativeLists['types']) => v == null || v === NO_LABEL || list.some((x) => x.id === v);
      if (!ok(d.category, lists.categories) || !ok(d.type, lists.types)) throw new BadRequestException('That label is no longer in your list. Refresh and pick again.');
      if (d.category !== undefined) data.category = d.category;
      if (d.type !== undefined) data.product_type = d.type;
    }
    if (!Object.keys(data).length) throw new BadRequestException('Nothing to change.');
    const r = await this.prisma.growthPost.updateMany({ where: { id, company_id: companyId }, data });
    if (!r.count) throw new NotFoundException('Post not found');
    return { ok: true };
  }

  // ── playing (the browser plays Meta's own link; nothing passes through us) ──
  /** A fresh link each time: Meta's video links expire. `embed` = the app's own player, when it gives no file. */
  async play(companyId: number, id: number) {
    const p = await this.prisma.growthPost.findFirst({ where: { id, company_id: companyId } });
    if (!p) throw new NotFoundException('Post not found');
    if (p.source === 'drive') return { url: null, embed: `https://drive.google.com/file/d/${encodeURIComponent(p.external_id)}/preview`, preview: null as string | null };
    if (p.source === 'youtube') return { url: null, embed: `https://www.youtube.com/embed/${encodeURIComponent(p.external_id)}?autoplay=1&rel=0`, preview: null as string | null };
    if (p.source === 'tiktok') {
      const url = await this.tiktok.play(p).catch((e: Error) => {
        this.logger.debug(`play ${p.id}: ${e.message}`);
        return null;
      });
      return { url: url && /^https:\/\//.test(url) ? url : null, embed: `https://www.tiktok.com/player/v1/${encodeURIComponent(p.external_id)}`, preview: null as string | null };
    }
    const acc = await this.account(companyId, p.account_id);
    const adToken = await this.token(acc);
    const tokens = await this.pageTokens(companyId, p.page_id, adToken).catch(() => [adToken]);
    let url: string | null = null;
    for (const token of p.source === 'instagram' ? [...tokens].reverse() : tokens) {
      try {
        url = p.source === 'instagram' ? await this.instagramVideo(p.external_id, token) : await this.facebookVideo(p.external_id, token);
        break;
      } catch (e) {
        if (e instanceof AdPlatformRateLimitError) break;
        this.logger.debug(`play ${p.id}: ${(e as Error).message}`);
      }
    }
    return { url: url && /^https:\/\//.test(url) ? url : null, embed: embedUrl(p.source, p.permalink), preview: null as string | null };
  }

  /** Left out by Instagram when the video uses licensed music. */
  private async instagramVideo(mediaId: string, token: string): Promise<string | null> {
    type M = { media_type?: string; media_url?: string; children?: { data?: Array<{ media_type?: string; media_url?: string }> } };
    const m = await this.meta.graphGet<M>(`/${mediaId}?fields=${encodeURIComponent('media_type,media_url,children{media_type,media_url}')}`, token);
    if (m.media_type === 'VIDEO') return m.media_url ?? null;
    return m.children?.data?.find((c) => c.media_type === 'VIDEO')?.media_url ?? null;
  }

  private async facebookVideo(postId: string, token: string): Promise<string | null> {
    type A = { media_type?: string; target?: { id?: string }; subattachments?: { data?: A[] } };
    const r = await this.meta.graphGet<{ attachments?: { data?: A[] } }>(`/${postId}?fields=${encodeURIComponent('attachments{media_type,target,subattachments{media_type,target}}')}`, token);
    const all = (r.attachments?.data ?? []).flatMap((a) => [a, ...(a.subattachments?.data ?? [])]);
    const id = all.find((a) => /video/i.test(a.media_type ?? '') && a.target?.id)?.target?.id;
    if (!id) return null;
    return (await this.meta.graphGet<{ source?: string }>(`/${id}?fields=source`, token)).source ?? null;
  }

  /** An ad: the post it shows when we know it, else Meta's own preview of the ad. */
  async playAd(companyId: number, adId: string) {
    const ad = await this.prisma.adEntity.findFirst({ where: { company_id: companyId, level: 'ad', external_id: adId, platform: 'meta' } });
    if (!ad) throw new NotFoundException('This ad can’t be played here.');
    const post = ad.ig_media_id
      ? await this.prisma.growthPost.findFirst({ where: { company_id: companyId, account_id: ad.account_id, external_id: ad.ig_media_id }, select: { id: true, kind: true } })
      : null;
    if (post && (post.kind === 'reel' || post.kind === 'video')) {
      const r = await this.play(companyId, post.id);
      if (r.url || r.embed) return r;
    }
    const token = await this.token(await this.account(companyId, ad.account_id));
    const r = await this.meta.graphGet<{ data?: Array<{ body?: string }> }>(`/${adId}/previews?ad_format=MOBILE_FEED_STANDARD`, token);
    return { url: null, embed: null, preview: previewSrc(r.data?.[0]?.body) };
  }

  /** Which apps an ad set shows on (Meta leaves it out when it is "everywhere"). */
  async places(companyId: number, accountId: number, adsetId: string) {
    const acc = await this.account(companyId, accountId);
    const known = await this.prisma.adEntity.count({ where: { account_id: acc.id, level: 'adset', external_id: adsetId } });
    if (!known) throw new NotFoundException('Ad set not found');
    const r = await this.meta.graphGet<{ targeting?: { publisher_platforms?: string[] } }>(`/${adsetId}?fields=targeting`, await this.token(acc));
    const on = r.targeting?.publisher_platforms;
    return { facebook: !on?.length || on.includes('facebook'), instagram: !on?.length || on.includes('instagram') };
  }

  // ── running a post ────────────────────────────────────────────────────────
  /** Worker: the second half of a run that includes Drive files. */
  private async resume(logId: number) {
    const log = await this.prisma.adChangeLog.findUnique({ where: { id: logId } });
    if (!log || log.result !== 'pending') return;
    const { input } = log.after as unknown as { input: RunInput };
    try {
      await this.run({ companyId: log.company_id, userId: log.user_id }, input, logId);
    } catch (e) {
      // run() records its own failures; this is for a stop before it got that far.
      await this.prisma.adChangeLog.updateMany({ where: { id: logId, result: 'pending' }, data: { result: 'failed', error: (e as Error).message.slice(0, 1000) } });
      this.logger.warn(`meta run ${logId}: ${(e as Error).message}`);
    }
    this.version.bump(log.company_id, 'posts');
  }

  async run(actor: Actor, input: RunInput, logId?: number) {
    const problems = runProblems(input);
    if (problems.length) throw new BadRequestException(problems.join(' '));
    const { companyId } = actor;
    const acc = await this.account(companyId, input.accountId);
    const token = await this.token(acc);
    const rows = await this.prisma.growthPost.findMany({ where: { company_id: companyId, id: { in: input.items.map((i) => i.postId) }, OR: [{ account_id: acc.id }, { source: 'drive' }] } });
    if (rows.length !== input.items.length) throw new BadRequestException('One of the posts is no longer there. Refresh and pick again.');
    const files = new Set(rows.filter((p) => p.source === 'drive').map((p) => p.id));
    const words = new Set(input.items.filter((i) => files.has(i.postId)).flatMap((i) => fileAdProblems(i)));
    if (words.size) throw new BadRequestException([...words].join(' '));
    // New ads come from a Page of this ad account, with its Instagram account.
    const page = files.size ? (await this.writer.listAssets(token, acc.external_id)).pages.find((p) => !input.pageId || p.id === input.pageId) : null;
    if (files.size && !page) throw new BadRequestException('Pick the Facebook Page the ad comes from.');
    if (rows.some((p) => p.boostable === false)) throw new BadRequestException('Meta does not allow one of these posts as an ad (often because of licensed music).');
    const own = async (level: 'campaign' | 'adset', id: string) => {
      const e = await this.prisma.adEntity.findFirst({ where: { company_id: companyId, account_id: acc.id, level, external_id: id } });
      if (!e) throw new NotFoundException(`That ${level === 'adset' ? 'ad set' : 'campaign'} was not found. Refresh and try again.`);
      return e;
    };
    const iso = async () => countryIsoOf((await this.prisma.company.findUnique({ where: { id: companyId }, select: { default_country_code: true } }))?.default_country_code);

    const byId = new Map(rows.map((p) => [p.id, p]));
    const posts = input.items.map((i) => {
      const p = byId.get(i.postId)!;
      if (p.source === 'drive') {
        return {
          id: p.id, source: p.source, mediaId: p.external_id, pageId: page!.id, igUserId: page!.instagramId ?? '', caption: p.caption, url: i.url,
          file: { load: () => this.drive.file(p), text: i.text!, headline: i.headline! },
        };
      }
      return { id: p.id, source: p.source, mediaId: p.external_id, pageId: p.page_id, igUserId: p.ig_eligible === false ? '' : p.ig_user_id, caption: p.caption, url: i.url };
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

    if (files.size && !logId) {
      const busy = await this.prisma.adChangeLog.findFirst({ where: { account_id: acc.id, action: 'create', result: 'pending', created_at: { gte: new Date(Date.now() - 30 * 60_000) } } });
      if (busy) throw new ConflictException('An ad is already being made on this account. Wait until it is done.');
    }
    if (this.running.has(acc.id)) throw new ConflictException('An ad is already being made on this account. Wait a moment.');
    this.running.add(acc.id);
    try {
      const level = input.mode === 'campaign' ? 'campaign' : input.mode === 'adset' ? 'adset' : 'ad';
      const label = input.mode === 'campaign' ? input.name!.trim() : input.mode === 'adset' ? audienceLabel(input) : adName(posts[0]);
      const user = actor.userId ? await this.prisma.user.findUnique({ where: { id: actor.userId }, select: { name: true } }) : null;
      const log = logId ? { id: logId } : await this.prisma.adChangeLog.create({
        data: {
          company_id: companyId, account_id: acc.id, user_id: actor.userId, user_name: user?.name ?? null, platform: 'meta', level,
          entity_id: 'new', entity_name: label.slice(0, 255), action: 'create', before: Prisma.JsonNull,
          after: { posts: posts.map((p) => p.mediaId), mode: input.mode, ...(files.size ? { input } : {}) } as unknown as Prisma.InputJsonValue, batch_id: randomUUID(),
        },
      });
      if (files.size && !logId) {
        await this.jobs.enqueue(META_RUN_QUEUE, { logId: log.id }, { dedupKey: `growth:metarun:${log.id}`, maxAttempts: 1 });
        return { logId: log.id, pending: true, campaignId: null, adsetId: null, ads: [], failed: [], watching: false };
      }
      let ids: PostRunIds = { ads: [], failed: [] };
      const summary = () => {
        // Undo pauses the highest thing we made: the campaign, the ad set, or the ads.
        const made = {
          ...(input.mode === 'campaign' ? { campaignId: ids.campaignId } : { inCampaign: plan.campaignId, inAdset: ids.adsetId }),
          ...(input.mode === 'adset' ? { newIds: ids.adsetId ? [ids.adsetId] : [], level: 'adset' } : {}),
          ...(input.mode === 'existing' ? { newIds: ids.ads.map((a) => a.adId), level: 'ad' } : {}),
          adsetId: ids.adsetId,
          ads: ids.ads.map((a) => a.adId),
          failed: ids.failed,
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
        pending: false,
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
    posts: Array<{ id: number; source: string; mediaId: string; caption: string | null; url: string }>,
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
        text: 'Made with the ad from Growth > Creatives.',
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
