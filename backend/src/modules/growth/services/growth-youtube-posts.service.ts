import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AdAccount, GrowthPost, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { PrismaService } from '../../../prisma/prisma.service';
import { JobQueueService } from '../../../common/services/job-queue.service';
import { countryIsoOf } from '../../../common/utils/registry-phone';
import { chunk } from '../growth.util';
import { GEO_COUNTRY, LANGUAGE, toMicros } from '../platforms/google/google-ads.client';
import { GooglePosts, GoogleRunIds } from '../platforms/google/google.posts';
import { GoogleAdsWriter, withGoogleUtm } from '../platforms/google/google.writer';
import { downloadMetaVideo, VideoSource } from '../platforms/meta/meta-video';
import { adName } from '../posts/post-run';
import { noEmoji, sentVideos } from '../posts/tiktok-posts';
import { demandGenOps, freeName, gAdState, SHOP_LOGO, YoutubeRunInput, youtubeRunProblems, YT_KEY } from '../posts/youtube-posts';
import { AdAccountsService } from './ad-accounts.service';
import { AdSyncService } from './ad-sync.service';
import { GrowthVersionService } from './growth-version.service';

// sharp's module shape differs by version (see creative-studio/studio-image.service.ts).
type SharpModule = typeof import('sharp');
type SharpFn = SharpModule extends (...args: never[]) => unknown ? SharpModule : SharpModule extends { default: infer D } ? D : never;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharpModule = require('sharp') as SharpFn & { default?: SharpFn };
const sharp: SharpFn = sharpModule.default ?? sharpModule;

type Actor = { companyId: number; userId: number | null };
export const YOUTUBE_RUN_QUEUE = 'growth-youtube-run';

/** Growth > Creatives library, YouTube: which Google ads play which video, and making ads. */
@Injectable()
export class GrowthYoutubePostsService {
  private readonly logger = new Logger(GrowthYoutubePostsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
    private readonly accounts: AdAccountsService,
    private readonly google: GooglePosts,
    private readonly writer: GoogleAdsWriter,
    private readonly adSync: AdSyncService,
    private readonly version: GrowthVersionService,
  ) {}

  private async account(companyId: number, id: number) {
    const acc = await this.prisma.adAccount.findFirst({ where: { id, company_id: companyId, platform: 'google', status: 'active' } });
    if (!acc) throw new NotFoundException('Google Ads account not found');
    return acc;
  }

  private async token(acc: AdAccount) {
    const token = await this.accounts.resolveToken(acc);
    if (!token) throw new BadRequestException('No sign-in for this Google Ads account. Reconnect it in Connections.');
    return token;
  }

  /** Worker: what each Google ad is really doing (which video it plays comes with the normal ad sync). */
  async sync(acc: AdAccount): Promise<{ total: number; notes: string[] }> {
    const links = await this.google.adLinks(await this.token(acc), acc.external_id);
    const rows = await this.prisma.adEntity.findMany({ where: { account_id: acc.id, level: 'ad' }, select: { id: true, external_id: true, ad_state: true } });
    const ends = new Map((await this.prisma.adEntity.findMany({ where: { account_id: acc.id, level: 'campaign', end_time: { lt: new Date() } }, select: { external_id: true } })).map((c) => [c.external_id, true]));
    const campaignOf = new Map((await this.prisma.adEntity.findMany({ where: { account_id: acc.id, level: 'ad' }, select: { external_id: true, campaign_id: true } })).map((a) => [a.external_id, a.campaign_id]));
    const known = new Map(rows.map((r) => [r.external_id, r]));
    const updates: Prisma.PrismaPromise<unknown>[] = [];
    for (const l of links) {
      const e = known.get(l.adId);
      const state = gAdState({ ...l, ended: ends.has(campaignOf.get(l.adId) ?? '') });
      if (e && e.ad_state !== state) updates.push(this.prisma.adEntity.update({ where: { id: e.id }, data: { ad_state: state } }));
    }
    for (const part of chunk(updates, 200)) await this.prisma.$transaction(part);
    return { total: links.length, notes: [] };
  }

  // ── the form ──────────────────────────────────────────────────────────────
  async options(companyId: number, accountId: number) {
    const acc = await this.account(companyId, accountId);
    const token = await this.token(acc);
    const warnings: string[] = [];
    const safe = <T>(what: string, p: Promise<T>, fb: T) => p.catch((e: Error) => {
      this.logger.warn(`google ${what} (account ${acc.id}): ${e.message}`);
      warnings.push(`Could not load ${what}: ${e.message}`);
      return fb;
    });
    const [company, stores, all, used, min, assets] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: companyId }, select: { company_name: true, logo_url: true, default_country_code: true } }),
      this.prisma.shopifyStore.findMany({ where: { company_id: companyId }, select: { id: true, label: true } }),
      safe('your logos', this.google.logos(token, acc.external_id), []),
      // Only decides what is picked first, so a failure is not worth a warning.
      this.google.usedLogos(token, acc.external_id).catch((e: Error) => {
        this.logger.warn(`google logos in use (account ${acc.id}): ${e.message}`);
        return [] as string[];
      }),
      safe('Google’s smallest budget', this.google.minDaily(token, acc.external_id, (acc.currency ?? '').toUpperCase()), null),
      this.writer.listAssets(token, acc.external_id),
    ]);
    const iso = countryIsoOf(company?.default_country_code);
    const logos = [...all.filter((l) => used.includes(l.id)).sort((a, b) => used.indexOf(a.id) - used.indexOf(b.id)), ...all.filter((l) => !used.includes(l.id))];
    // A workspace with several shops has one logo: never assume it is this account's shop.
    const store = stores.find((s) => s.id === acc.store_id);
    return {
      logos,
      logo: logos.find((l) => used.includes(l.id))?.id ?? (company?.logo_url && stores.length < 2 ? SHOP_LOGO : null),
      shopLogo: company?.logo_url ?? null,
      businessName: noEmoji((stores.length > 1 && store?.label) || company?.company_name || '').slice(0, 25),
      /** Google can only aim for orders when it counts them. */
      countsOrders: (assets.conversionActions ?? []).some((c) => c.primary),
      country: GEO_COUNTRY[iso] ? new Intl.DisplayNames(['en'], { type: 'region' }).of(iso) ?? iso : null,
      minDaily: min,
      warnings,
    };
  }

  // ── making ads ────────────────────────────────────────────────────────────
  async request(actor: Actor, input: YoutubeRunInput) {
    const acc = await this.account(actor.companyId, input.accountId);
    const problems = youtubeRunProblems(input);
    if (problems.length) throw new BadRequestException(problems.join(' '));
    const rows = await this.prisma.growthPost.findMany({ where: { company_id: actor.companyId, id: { in: input.items.map((i) => i.postId) } } });
    if (rows.length !== input.items.length) throw new BadRequestException('One of the posts is no longer there. Refresh and pick again.');
    if (rows.some((p) => p.source === 'tiktok')) throw new BadRequestException('TikTok videos can’t be sent to YouTube from here.');
    if (rows.some((p) => p.source !== 'youtube' && p.kind !== 'reel' && p.kind !== 'video')) throw new BadRequestException('YouTube ads need a video. Leave the photos out.');
    if (input.logo !== SHOP_LOGO && !input.logo.startsWith(`customers/${acc.external_id.replace(/\D/g, '')}/`)) throw new BadRequestException('That logo belongs to another Google Ads account.');
    if (input.mode === 'existing') await this.group(acc, input.adsetId!);
    const busy = await this.prisma.adChangeLog.findFirst({ where: { account_id: acc.id, action: 'create', result: 'pending', created_at: { gte: new Date(Date.now() - 30 * 60_000) } } });
    if (busy) throw new BadRequestException('An ad is already being made on this Google Ads account. Wait until it is done.');
    const user = actor.userId ? await this.prisma.user.findUnique({ where: { id: actor.userId }, select: { name: true } }) : null;
    const label = (input.mode === 'campaign' ? input.name!.trim() : input.items[0].headline.trim()).slice(0, 255);
    const log = await this.prisma.adChangeLog.create({
      data: {
        company_id: actor.companyId, account_id: acc.id, user_id: actor.userId, user_name: user?.name ?? null, platform: 'google',
        level: input.mode === 'campaign' ? 'campaign' : 'ad', entity_id: 'new', entity_name: label, action: 'create',
        before: Prisma.JsonNull, after: { posts: rows.map((p) => p.external_id), input } as unknown as Prisma.InputJsonValue, batch_id: randomUUID(),
      },
    });
    await this.jobs.enqueue(YOUTUBE_RUN_QUEUE, { logId: log.id }, { dedupKey: `growth:ytrun:${log.id}`, maxAttempts: 1 });
    return { logId: log.id };
  }

  private async group(acc: AdAccount, id: string) {
    const g = await this.prisma.adEntity.findFirst({ where: { account_id: acc.id, level: 'adset', external_id: id } });
    const c = g?.campaign_id ? await this.prisma.adEntity.findFirst({ where: { account_id: acc.id, level: 'campaign', external_id: g.campaign_id } }) : null;
    if (!g || !c) throw new NotFoundException('That ad group was not found. Refresh and try again.');
    if (c.objective !== 'DEMAND_GEN') throw new BadRequestException('Google only lets apps add video ads to Demand Gen campaigns. Pick another one or make a new campaign.');
    return { campaignId: c.external_id };
  }

  /** The workspace logo as Google wants it: square, on white. */
  private async shopLogo(companyId: number): Promise<Buffer> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { logo_url: true } });
    const root = path.join(process.cwd(), '..');
    const file = c?.logo_url ? path.normalize(path.join(root, c.logo_url.split('?')[0])) : '';
    if (!file.startsWith(path.join(root, 'storage', 'branding'))) throw new BadRequestException('Add your shop logo in Settings, General, or pick one from Google.');
    const bytes = await fs.readFile(file).catch(() => {
      throw new BadRequestException('Your shop logo could not be read. Upload it again in Settings, General.');
    });
    return sharp(bytes).resize(1080, 1080, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).extend({ top: 60, bottom: 60, left: 60, right: 60, background: '#ffffff' }).png().toBuffer();
  }

  /** Worker. `videoOf` = a fresh link to a Facebook / Instagram video, or the bytes of a Drive file. */
  async process(logId: number, videoOf: (post: GrowthPost) => Promise<VideoSource | null>) {
    const log = await this.prisma.adChangeLog.findUnique({ where: { id: logId } });
    if (!log || log.result !== 'pending') return;
    const after = log.after as unknown as { posts: string[]; input: YoutubeRunInput };
    const input = after.input;
    let ids: GoogleRunIds = { ads: [], failed: [] };
    let failure: Error | null = null;
    let inCampaign: string | undefined;
    try {
      const acc = await this.account(log.company_id, log.account_id);
      const token = await this.token(acc);
      const byId = new Map((await this.prisma.growthPost.findMany({ where: { company_id: log.company_id, id: { in: input.items.map((i) => i.postId) } } })).map((p) => [p.id, p]));
      if (input.mode === 'existing') inCampaign = (await this.group(acc, input.adsetId!)).campaignId;
      else {
        const min = await this.google.minDaily(token, acc.external_id, (acc.currency ?? '').toUpperCase()).catch(() => null);
        const low = youtubeRunProblems(input, min, acc.currency);
        if (low.length) throw new BadRequestException(low.join(' '));
      }
      const company = await this.prisma.company.findUnique({ where: { id: log.company_id }, select: { default_country_code: true } });
      const iso = countryIsoOf(company?.default_country_code);
      const geoId = GEO_COUNTRY[iso];
      if (!geoId && input.mode === 'campaign') throw new BadRequestException('Making YouTube ads for your country is not possible from here yet. Use the full Google form.');
      ids = await this.google.run(
        token,
        acc.external_id,
        input.items.map((item) => ({
          postId: item.postId,
          prepare: async () => {
            const p = byId.get(item.postId);
            if (!p) throw new Error('This post is no longer there.');
            const name = (noEmoji(adName({ caption: p.caption, mediaId: p.external_id, source: p.source })) || 'Ad').slice(0, 200);
            const base = { name, url: withGoogleUtm(item.url), headline: item.headline.trim(), description: item.description.trim() };
            if (p.source === 'youtube') return { ...base, videoId: p.external_id };
            const sent = sentVideos(p.sent_videos);
            if (!sent[YT_KEY]) {
              const from = await videoOf(p);
              if (!from) throw new Error('Meta gives no video file for this post, usually because of licensed music.');
              sent[YT_KEY] = await this.google.sendVideo(token, acc.external_id, 'bytes' in from ? await from.bytes() : await downloadMetaVideo(from.url), name);
              await this.prisma.growthPost.update({ where: { id: p.id }, data: { sent_videos: sent } });
            }
            return { ...base, videoId: sent[YT_KEY] };
          },
        })),
        { businessName: input.businessName.trim(), logo: input.logo, shopLogo: () => this.shopLogo(log.company_id) },
        input.mode === 'existing'
          ? { adsetId: input.adsetId! }
          : {
              campaign: async (cid) =>
                demandGenOps(cid, {
                  // Without the list Google still refuses a taken name, in its own words.
                  name: freeName(input.name!, await this.google.campaignNames(token, acc.external_id).catch(() => [])), budgetMicros: String(toMicros(Number(input.budget))), goal: input.goal ?? 'sales', geoId,
                  languageIds: iso === 'PK' ? [LANGUAGE.en, LANGUAGE.ur] : [LANGUAGE.en], stamp: Date.now(),
                }),
            },
        (x) => {
          ids = x;
        },
      );
    } catch (e) {
      failure = e as Error;
      this.logger.warn(`youtube run ${logId}: ${failure.message}`);
    }
    const left = failure && input.mode === 'campaign' && ids.campaignId ? ' The part already made is switched off.' : '';
    const made = {
      posts: after.posts,
      ...(input.mode === 'campaign' ? { campaignId: ids.campaignId, adsetId: ids.adsetId } : { inCampaign, inAdset: input.adsetId, newIds: ids.ads.map((a) => a.adId), level: 'ad' }),
      ads: ids.ads,
      failed: ids.failed,
      paused: true,
    };
    await this.prisma.adChangeLog.update({
      where: { id: logId },
      data: {
        result: failure ? 'failed' : 'ok', error: failure ? `${failure.message}${left}`.slice(0, 1000) : null,
        entity_id: ids.campaignId ?? ids.ads[0]?.adId ?? 'new', after: JSON.parse(JSON.stringify(made)) as Prisma.InputJsonValue,
      },
    });
    await this.adSync.refreshEntities(log.account_id);
    this.version.bump(log.company_id, 'posts');
  }
}
