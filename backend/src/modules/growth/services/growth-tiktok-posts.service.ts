import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AdAccount, GrowthPost, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { JobQueueService } from '../../../common/services/job-queue.service';
import { countryIsoOf } from '../../../common/utils/registry-phone';
import { chunk } from '../growth.util';
import { TikTokWriter, withTikTokUtm } from '../platforms/tiktok/tiktok.writer';
import { TikTokPosts, TikTokRunIds } from '../platforms/tiktok/tiktok.posts';
import { VideoSource } from '../platforms/meta/meta-video';
import { adName } from '../posts/post-run';
import { draftOf, isTikTokSales, isTikTokWeb, minDaily, noEmoji, sentVideos, TikTokIdentity, TikTokRunInput, tiktokRunProblems, ttAdState, ttPostTime, ttText } from '../posts/tiktok-posts';
import { AdAccountsService } from './ad-accounts.service';
import { AdSyncService } from './ad-sync.service';
import { GrowthVersionService } from './growth-version.service';

type Actor = { companyId: number; userId: number | null };
export const TIKTOK_RUN_QUEUE = 'growth-tiktok-run';
const MAX_POSTS_READ = 150;
/** TikTok lists a new ad only after a minute or so. */
const RELIST_MS = 150_000;

/** Growth > Creatives library, TikTok accounts: reading posts, which ads use them, and making ads. */
@Injectable()
export class GrowthTikTokPostsService {
  private readonly logger = new Logger(GrowthTikTokPostsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
    private readonly accounts: AdAccountsService,
    private readonly posts: TikTokPosts,
    private readonly writer: TikTokWriter,
    private readonly adSync: AdSyncService,
    private readonly version: GrowthVersionService,
  ) {}

  private async account(companyId: number, id: number) {
    const acc = await this.prisma.adAccount.findFirst({ where: { id, company_id: companyId, platform: 'tiktok', status: 'active' } });
    if (!acc) throw new NotFoundException('TikTok ad account not found');
    return acc;
  }

  private async token(acc: AdAccount) {
    const token = await this.accounts.resolveToken(acc);
    if (!token) throw new BadRequestException('No token for this TikTok account. Reconnect it in Connections.');
    return token;
  }

  // ── reading (worker) ──────────────────────────────────────────────────────
  /** Returns plain sentences about what could not be read. */
  async sync(acc: AdAccount): Promise<{ total: number; notes: string[] }> {
    const token = await this.token(acc);
    const all = await this.posts.identities(token, acc.external_id);
    const readable = all.filter((i) => i.canRead);
    if (!readable.length) {
      return { total: 0, notes: [all.length ? 'TikTok does not let CodesApp read the posts of the linked TikTok account.' : 'No TikTok account is linked to this ad account. Link one in TikTok Ads Manager (Tools, Identity), then check again.'] };
    }
    const notes = new Set<string>();
    let total = 0;
    for (const who of readable) {
      try {
        const rows = await this.posts.posts(token, acc.external_id, who, MAX_POSTS_READ);
        total += await this.save(acc, who, who.username ?? who.name, rows);
      } catch (e) {
        notes.add(`TikTok ${who.name ?? 'account'}: ${(e as Error).message}`);
      }
    }
    await this.readAds(acc, token);
    return { total, notes: [...notes] };
  }

  private async save(acc: AdAccount, who: TikTokIdentity, username: string | null, read: Awaited<ReturnType<TikTokPosts['posts']>>): Promise<number> {
    const now = new Date();
    const rows = read.map((p) => ({ ...p, at: ttPostTime(p.itemId) })).filter((p): p is typeof p & { at: Date } => !!p.at);
    for (const part of chunk(rows, 50)) {
      await this.prisma.$transaction(
        part.map((p) => {
          const data = {
            source: 'tiktok', page_id: who.id.slice(0, 64), ig_user_id: '', ig_username: username?.slice(0, 128) ?? null,
            identity_type: who.type, identity_bc_id: who.bcId, kind: 'video', caption: p.text,
            permalink: username ? `https://www.tiktok.com/@${encodeURIComponent(username)}/video/${p.itemId}` : null,
            thumb_url: p.cover, posted_at: p.at, boostable: p.isPublic, synced_at: now,
          };
          return this.prisma.growthPost.upsert({
            where: { company_id_account_id_external_id: { company_id: acc.company_id, account_id: acc.id, external_id: p.itemId } },
            create: { company_id: acc.company_id, account_id: acc.id, external_id: p.itemId, ...data },
            update: data,
          });
        }),
      );
    }
    if (rows.length) {
      const oldest = new Date(Math.min(...rows.map((p) => p.at.getTime())));
      await this.prisma.growthPost.deleteMany({
        where: { company_id: acc.company_id, account_id: acc.id, source: 'tiktok', page_id: who.id.slice(0, 64), posted_at: { gte: oldest }, synced_at: { lt: now } },
      });
    }
    return rows.length;
  }

  /** Which post each TikTok ad shows: the TikTok post itself, or the Facebook / Instagram post its video came from. */
  private async readAds(acc: AdAccount, token: string) {
    const [links, own, sent, entities] = await Promise.all([
      this.posts.adLinks(token, acc.external_id),
      this.prisma.growthPost.findMany({ where: { company_id: acc.company_id, account_id: acc.id, source: 'tiktok' }, select: { external_id: true } }),
      this.prisma.growthPost.findMany({ where: { company_id: acc.company_id, sent_videos: { not: Prisma.AnyNull } }, select: { external_id: true, sent_videos: true } }),
      this.prisma.adEntity.findMany({ where: { account_id: acc.id, level: 'ad' }, select: { id: true, external_id: true, ig_media_id: true, ad_state: true } }),
    ]);
    const items = new Set(own.map((p) => p.external_id));
    const byVideo = new Map(sent.map((p) => [sentVideos(p.sent_videos)[acc.id] ?? '', p.external_id]));
    byVideo.delete('');
    const known = new Map(entities.map((e) => [e.external_id, e]));
    const updates: Prisma.PrismaPromise<unknown>[] = [];
    for (const l of links) {
      const e = known.get(l.adId);
      if (!e) continue;
      const post = l.itemId && items.has(l.itemId) ? l.itemId : (l.videoId && byVideo.get(l.videoId)) || e.ig_media_id;
      const state = ttAdState(l.secondary, l.operation);
      if (post !== e.ig_media_id || state !== e.ad_state) updates.push(this.prisma.adEntity.update({ where: { id: e.id }, data: { ig_media_id: post, ad_state: state } }));
    }
    for (const part of chunk(updates, 200)) await this.prisma.$transaction(part);
  }

  async play(post: GrowthPost): Promise<string | null> {
    const acc = await this.account(post.company_id, post.account_id);
    return this.posts.videoUrl(await this.token(acc), acc.external_id, { id: post.page_id, type: post.identity_type ?? 'TT_USER', bcId: post.identity_bc_id }, post.external_id);
  }

  // ── the form ──────────────────────────────────────────────────────────────
  async options(companyId: number, accountId: number) {
    const acc = await this.account(companyId, accountId);
    const token = await this.token(acc);
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { default_country_code: true } });
    const country = new Intl.DisplayNames(['en'], { type: 'region' }).of(countryIsoOf(company?.default_country_code)) ?? 'Pakistan';
    const warnings: string[] = [];
    const safe = <T>(what: string, p: Promise<T>, fb: T) => p.catch((e: Error) => {
      this.logger.warn(`tiktok ${what} (account ${acc.id}): ${e.message}`);
      warnings.push(`Could not load ${what}: ${e.message}`);
      return fb;
    });
    const [px, identities, smart, places] = await Promise.all([
      safe('the TikTok pixels', this.writer.get<{ pixels?: Array<{ pixel_id?: string | number; pixel_name?: string }> }>(token, `/pixel/list/?advertiser_id=${acc.external_id}&page_size=20`), {}),
      safe('the TikTok accounts', this.posts.identities(token, acc.external_id), []),
      safe('the ad groups', this.posts.smartGroups(token, acc.external_id), new Set<string>()),
      safe('your country', this.writer.searchCities(token, country, '', acc.external_id), []),
    ]);
    const place = places.find((p) => p.name.toLowerCase() === country.toLowerCase() && /country/i.test(p.region)) ?? places.find((p) => p.name.toLowerCase() === country.toLowerCase());
    return {
      pixels: ((px as { pixels?: Array<{ pixel_id?: string | number; pixel_name?: string }> }).pixels ?? []).map((p) => ({ id: String(p.pixel_id), name: p.pixel_name ?? String(p.pixel_id) })),
      identities: identities.filter((i) => i.canSend).map((i) => ({ id: i.id, name: i.name ?? i.id })),
      smartGroups: [...smart],
      location: place ? { id: place.key, name: place.name } : null,
      minDaily: minDaily(acc.currency),
      warnings,
    };
  }

  // ── making ads ────────────────────────────────────────────────────────────
  /** Checks everything now, then the worker does it: sending a video can take a few minutes. */
  async request(actor: Actor, input: TikTokRunInput) {
    const acc = await this.account(actor.companyId, input.accountId);
    const problems = tiktokRunProblems(input, acc.currency);
    if (problems.length) throw new BadRequestException(problems.join(' '));
    const rows = await this.prisma.growthPost.findMany({ where: { company_id: actor.companyId, id: { in: input.items.map((i) => i.postId) } } });
    if (rows.length !== input.items.length) throw new BadRequestException('One of the posts is no longer there. Refresh and pick again.');
    if (rows.some((p) => p.source === 'tiktok' && p.account_id !== acc.id)) throw new BadRequestException('One of these TikTok posts belongs to another TikTok ad account.');
    if (rows.some((p) => p.source === 'tiktok' && p.boostable === false)) throw new BadRequestException('One of these TikTok posts is not public, so it can’t run as an ad.');
    const toSend = rows.filter((p) => p.source !== 'tiktok');
    if (toSend.some((p) => p.kind !== 'reel' && p.kind !== 'video')) throw new BadRequestException('TikTok ads need a video. Leave the photos out.');
    if (toSend.length && !input.identityId) throw new BadRequestException('Pick the TikTok account the ad runs from.');
    if (input.items.some((i) => toSend.some((p) => p.id === i.postId) && !i.text?.trim())) throw new BadRequestException('Write the ad text.');
    let label = noEmoji(input.name ?? '') || 'TikTok ad';
    if (input.mode === 'existing') {
      const group = await this.group(acc, input.adsetId!);
      label = noEmoji(adName({ caption: rows[0].caption, mediaId: rows[0].external_id, source: rows[0].source })) || group.name || label;
    }
    const busy = await this.prisma.adChangeLog.findFirst({ where: { account_id: acc.id, action: 'create', result: 'pending', created_at: { gte: new Date(Date.now() - 20 * 60_000) } } });
    if (busy) throw new BadRequestException('An ad is already being made on this TikTok account. Wait until it is done.');
    const user = actor.userId ? await this.prisma.user.findUnique({ where: { id: actor.userId }, select: { name: true } }) : null;
    const log = await this.prisma.adChangeLog.create({
      data: {
        company_id: actor.companyId, account_id: acc.id, user_id: actor.userId, user_name: user?.name ?? null, platform: 'tiktok',
        level: input.mode === 'campaign' ? 'campaign' : 'ad', entity_id: 'new', entity_name: label.slice(0, 255), action: 'create',
        before: Prisma.JsonNull, after: { posts: rows.map((p) => p.external_id), input } as unknown as Prisma.InputJsonValue, batch_id: randomUUID(),
      },
    });
    await this.jobs.enqueue(TIKTOK_RUN_QUEUE, { logId: log.id }, { dedupKey: `growth:ttrun:${log.id}`, maxAttempts: 1 });
    return { logId: log.id };
  }

  private async group(acc: AdAccount, id: string) {
    const g = await this.prisma.adEntity.findFirst({ where: { account_id: acc.id, level: 'adset', external_id: id } });
    const c = g?.campaign_id ? await this.prisma.adEntity.findFirst({ where: { account_id: acc.id, level: 'campaign', external_id: g.campaign_id } }) : null;
    if (!g || !c) throw new NotFoundException('That ad group was not found. Refresh and try again.');
    if (!isTikTokWeb(c.objective)) throw new BadRequestException('That ad group does not send people to a website. Pick another one.');
    return { name: g.name, campaignId: c.external_id, sales: isTikTokSales(c.objective) };
  }

  /** Worker. `videoOf` = a fresh link to a Facebook / Instagram video, or the bytes of a Drive file. */
  async process(logId: number, videoOf: (post: GrowthPost) => Promise<VideoSource | null>) {
    const log = await this.prisma.adChangeLog.findUnique({ where: { id: logId } });
    if (!log || log.result !== 'pending') return;
    const after = log.after as unknown as { posts: string[]; input: TikTokRunInput };
    const input = after.input;
    let ids: TikTokRunIds = { ads: [], failed: [] };
    let failure: Error | null = null;
    let campaignId: string | undefined;
    try {
      const acc = await this.account(log.company_id, log.account_id);
      const token = await this.token(acc);
      const adv = acc.external_id;
      const rows = await this.prisma.growthPost.findMany({ where: { company_id: log.company_id, id: { in: input.items.map((i) => i.postId) } } });
      const byId = new Map(rows.map((p) => [p.id, p]));
      const senders = rows.some((p) => p.source !== 'tiktok') ? (await this.posts.identities(token, adv)).filter((i) => i.canSend) : [];
      const sender = senders.find((i) => i.id === input.identityId);
      const group = input.mode === 'existing' ? await this.group(acc, input.adsetId!) : null;
      campaignId = group?.campaignId;
      ids = await this.posts.run(
        token,
        adv,
        input.items.map((item) => ({
          postId: item.postId,
          prepare: async () => {
            const p = byId.get(item.postId);
            if (!p) throw new Error('This post is no longer there.');
            const base = { name: (noEmoji(adName({ caption: p.caption, mediaId: p.external_id, source: p.source })) || 'Ad').slice(0, 200), url: withTikTokUtm(item.url) };
            if (p.source === 'tiktok') return { ...base, identity: { id: p.page_id, type: p.identity_type ?? 'TT_USER', bcId: p.identity_bc_id }, itemId: p.external_id };
            if (!sender) throw new Error('TikTok does not let CodesApp make ads from that TikTok account. Pick another one.');
            let id = sentVideos(p.sent_videos)[acc.id];
            let coverId = id ? await this.writer.coverOf(token, adv, id).catch(() => null) : null;
            if (!id || !coverId) {
              const from = await videoOf(p);
              if (!from) throw new Error('Meta gives no video file for this post, usually because of licensed music.');
              id = await this.posts.sendVideo(token, adv, from, `codesapp-${p.id}`);
              await this.prisma.growthPost.update({ where: { id: p.id }, data: { sent_videos: { ...sentVideos(p.sent_videos), [acc.id]: id } } });
              coverId = await this.posts.cover(token, adv, id);
            }
            return { ...base, identity: sender, video: { id, coverId, text: ttText(item.text) } };
          },
        })),
        group ? { adsetId: input.adsetId!, sales: group.sales } : { draft: draftOf(input) },
        (x) => {
          ids = x;
        },
      );
    } catch (e) {
      failure = e as Error;
      this.logger.warn(`tiktok run ${logId}: ${failure.message}`);
    }
    const left = failure && input.mode === 'campaign' && ids.campaignId ? ' The part already made is switched off.' : '';
    const made = {
      posts: after.posts,
      ...(input.mode === 'campaign' ? { campaignId: ids.campaignId, adsetId: ids.adsetId } : { inCampaign: campaignId, inAdset: input.adsetId, newIds: ids.ads.map((a) => a.adId), level: 'ad' }),
      ads: ids.ads,
      failed: ids.failed,
      paused: true,
    };
    await this.prisma.adChangeLog.update({
      where: { id: logId },
      data: {
        result: failure ? 'failed' : 'ok',
        error: failure ? `${failure.message}${left}`.slice(0, 1000) : null,
        entity_id: ids.campaignId ?? ids.ads[0]?.adId ?? 'new',
        after: JSON.parse(JSON.stringify(made)) as Prisma.InputJsonValue,
      },
    });
    await this.adSync.refreshEntities(log.account_id);
    this.version.bump(log.company_id, 'posts');
    if (!failure) await this.jobs.enqueue(TIKTOK_RUN_QUEUE, { relist: log.account_id }, { delayMs: RELIST_MS, dedupKey: `growth:ttlist:${log.account_id}`, maxAttempts: 1 });
  }

  /** A little later: TikTok now lists the new ads, so they get their names, state and switch. */
  async relist(accountId: number) {
    const acc = await this.prisma.adAccount.findUnique({ where: { id: accountId } });
    if (!acc || acc.status !== 'active') return;
    await this.adSync.refreshEntities(acc.id);
    await this.readAds(acc, await this.token(acc));
    this.version.bump(acc.company_id, 'posts');
  }

  /** How a run went (the page asks until it is done). */
  async progress(companyId: number, logId: number) {
    const log = await this.prisma.adChangeLog.findFirst({ where: { id: logId, company_id: companyId, action: 'create' } });
    if (!log) throw new NotFoundException('Not found');
    // Meta's log keeps bare ad ids, the others {postId, adId}.
    const a = (log.after ?? {}) as { ads?: Array<string | { postId: number; adId: string }>; failed?: TikTokRunIds['failed'] };
    // The worker died half-way (restart): never leave the page waiting.
    const lost = log.result === 'pending' && Date.now() - log.created_at.getTime() > 30 * 60_000;
    return { result: lost ? 'failed' : log.result, error: lost ? 'This stopped half-way. Look in the ad account before trying again.' : log.error, ads: (a.ads ?? []).map((x) => (typeof x === 'string' ? { postId: 0, adId: x } : x)), failed: a.failed ?? [] };
  }
}
