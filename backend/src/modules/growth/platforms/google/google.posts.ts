import { Injectable } from '@nestjs/common';
import * as https from 'https';
import { AdPlatformAuthError, AdPlatformRateLimitError } from '../ad-platform.types';
import { SHOP_LOGO, videoAdOp, videoTitle } from '../../posts/youtube-posts';
import { GoogleAdsAdapter } from './google.adapter';
import { fromMicros, gaqlId, GoogleAdsClient, mapGoogleError } from './google-ads.client';
import { GoogleAdsWriter } from './google.writer';

export interface GoogleLogo {
  id: string;
  url: string | null;
}
export interface GoogleAdLink {
  adId: string;
  ad: string | null;
  group: string | null;
  campaign: string | null;
  approval: string | null;
  review: string | null;
}
export interface YoutubeAdPlan {
  name: string;
  url: string;
  headline: string;
  description: string;
  /** The video's id on YouTube. */
  videoId: string;
}
export interface GoogleRunIds {
  campaignId?: string;
  adsetId?: string;
  ads: Array<{ postId: number; adId: string }>;
  failed: Array<{ postId: number; error: string }>;
}

const fatal = (e: unknown) => e instanceof AdPlatformRateLimitError || (e instanceof AdPlatformAuthError && e.kind !== 'other');
const lastId = (r: string | null | undefined) => r?.split('/').pop()?.split('~').pop() ?? '';

/** Video ads on YouTube through Google Ads: sending a video, logos, and ads from existing videos. */
@Injectable()
export class GooglePosts {
  constructor(
    private readonly adapter: GoogleAdsAdapter,
    private readonly writer: GoogleAdsWriter,
  ) {}

  private api(token: string, externalId: string) {
    return this.adapter.client(token, externalId);
  }

  /** Every ad with its switches and Google's review. */
  async adLinks(token: string, externalId: string): Promise<GoogleAdLink[]> {
    type Row = { adGroupAd?: { status?: string; ad?: { id?: string }; policySummary?: { approvalStatus?: string; reviewStatus?: string } }; adGroup?: { status?: string }; campaign?: { status?: string } };
    const rows = await this.api(token, externalId).gaql<Row>(
      'SELECT ad_group_ad.ad.id, ad_group_ad.status, ad_group_ad.policy_summary.approval_status, ad_group_ad.policy_summary.review_status, ad_group.status, campaign.status ' +
        "FROM ad_group_ad WHERE ad_group_ad.status != 'REMOVED'",
    );
    return rows
      .filter((r) => r.adGroupAd?.ad?.id)
      .map((r) => ({
        adId: r.adGroupAd!.ad!.id!, ad: r.adGroupAd!.status ?? null, group: r.adGroup?.status ?? null, campaign: r.campaign?.status ?? null,
        approval: r.adGroupAd!.policySummary?.approvalStatus ?? null, review: r.adGroupAd!.policySummary?.reviewStatus ?? null,
      }));
  }

  /** Square pictures already in the account, usable as a logo (newest first). */
  async logos(token: string, externalId: string): Promise<GoogleLogo[]> {
    type Row = { asset?: { resourceName?: string; id?: string; imageAsset?: { fullSize?: { url?: string; widthPixels?: string; heightPixels?: string } } } };
    const rows = await this.api(token, externalId).gaql<Row>(
      'SELECT asset.id, asset.resource_name, asset.image_asset.full_size.url, asset.image_asset.full_size.width_pixels, asset.image_asset.full_size.height_pixels ' +
        "FROM asset WHERE asset.type = 'IMAGE' ORDER BY asset.id DESC LIMIT 300",
    );
    return rows
      .filter((r) => {
        const s = r.asset?.imageAsset?.fullSize;
        const [w, h] = [Number(s?.widthPixels), Number(s?.heightPixels)];
        return !!r.asset?.resourceName && w >= 128 && h >= 128 && Math.abs(w / h - 1) <= 0.01;
      })
      .slice(0, 12)
      .map((r) => ({ id: r.asset!.resourceName!, url: r.asset!.imageAsset?.fullSize?.url ?? null }));
  }

  /** Names of the campaigns that still exist (Google wants each name once). */
  async campaignNames(token: string, externalId: string): Promise<string[]> {
    const rows = await this.api(token, externalId).gaql<{ campaign?: { name?: string } }>("SELECT campaign.name FROM campaign WHERE campaign.status != 'REMOVED'");
    return rows.map((r) => r.campaign?.name ?? '').filter(Boolean);
  }

  /** The logos this account's own ads already carry, most used first. */
  async usedLogos(token: string, externalId: string): Promise<string[]> {
    type Ad = { logoImages?: Array<{ asset?: string }> };
    type Row = { adGroupAd?: { ad?: { demandGenMultiAssetAd?: Ad; demandGenVideoResponsiveAd?: Ad } } };
    const rows = await this.api(token, externalId).gaql<Row>(
      'SELECT ad_group_ad.ad.id, ad_group_ad.ad.demand_gen_multi_asset_ad.logo_images, ad_group_ad.ad.demand_gen_video_responsive_ad.logo_images ' +
        "FROM ad_group_ad WHERE ad_group_ad.status != 'REMOVED' AND campaign.advertising_channel_type = 'DEMAND_GEN'",
    );
    const n = new Map<string, number>();
    for (const r of rows) {
      const ad = r.adGroupAd?.ad;
      for (const l of [...(ad?.demandGenMultiAssetAd?.logoImages ?? []), ...(ad?.demandGenVideoResponsiveAd?.logoImages ?? [])]) if (l.asset) n.set(l.asset, (n.get(l.asset) ?? 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }

  /** Google's own smallest daily budget for this kind of campaign, in the account's currency. */
  async minDaily(token: string, externalId: string, currency: string): Promise<number | null> {
    if (!/^[A-Z]{3}$/.test(currency)) return null;
    type Row = { currencyConstant?: { demandGenInfo?: { minimumBudgetPerDayMicros?: string } } };
    const [r] = await this.api(token, externalId).gaql<Row>(`SELECT currency_constant.code, currency_constant.demand_gen_info.minimum_budget_per_day_micros FROM currency_constant WHERE currency_constant.code = '${currency}'`);
    return fromMicros(r?.currencyConstant?.demandGenInfo?.minimumBudgetPerDayMicros);
  }

  /**
   * Put a video on YouTube through Google Ads itself: unlisted, on a channel Google
   * keeps for the ad account. Returns its YouTube id once YouTube has processed it.
   */
  async sendVideo(token: string, externalId: string, bytes: Buffer, title: string): Promise<string> {
    const api = this.api(token, externalId);
    const cid = api.customerId!;
    const auth = await api.headers();
    const start = await raw('POST', `https://googleads.googleapis.com/resumable/upload/${this.adapter.cfg.version}/customers/${cid}/youTubeVideoUploads:create`, {
      ...auth,
      'Content-Type': 'application/json',
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(bytes.length),
    }, Buffer.from(JSON.stringify({ customer_id: cid, you_tube_video_upload: { video_title: videoTitle(title), video_privacy: 'UNLISTED' } })), 60_000);
    const to = start.headers['x-goog-upload-url'];
    if (start.status >= 400 || typeof to !== 'string') throw mapGoogleError(start.body, start.status);
    const done = await raw('POST', to, { ...auth, 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' }, bytes, 600_000);
    const b = done.body as { resourceName?: string; resource_name?: string };
    const resource = b.resourceName ?? b.resource_name;
    if (done.status >= 400 || !resource) throw mapGoogleError(done.body, done.status);
    if (!/^customers\/\d+\/youTubeVideoUploads\/[\w-]+$/.test(resource)) throw new AdPlatformAuthError('Google did not return the sent video.', 'other');
    type Row = { youTubeVideoUpload?: { videoId?: string; state?: string } };
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 10_000));
      const [r] = await api.gaql<Row>(`SELECT you_tube_video_upload.resource_name, you_tube_video_upload.video_id, you_tube_video_upload.state FROM you_tube_video_upload WHERE you_tube_video_upload.resource_name = '${resource}'`);
      const u = r?.youTubeVideoUpload;
      if (u?.state === 'PROCESSED' && u.videoId) return u.videoId;
      if (u?.state === 'FAILED' || u?.state === 'REJECTED' || u?.state === 'UNAVAILABLE') throw new AdPlatformAuthError('YouTube did not accept the video.', 'other');
    }
    throw new AdPlatformAuthError('YouTube is still working on the video. Try again in a few minutes.', 'other');
  }

  private async videoAsset(api: GoogleAdsClient, videoId: string): Promise<string> {
    if (!/^[\w-]{6,16}$/.test(videoId)) throw new AdPlatformAuthError('This video has no YouTube id.', 'other');
    type Row = { asset?: { resourceName?: string } };
    const [have] = await api.gaql<Row>(`SELECT asset.resource_name FROM asset WHERE asset.type = 'YOUTUBE_VIDEO' AND asset.youtube_video_asset.youtube_video_id = '${videoId}' LIMIT 1`).catch((e) => {
      if (fatal(e)) throw e;
      return [];
    });
    if (have?.asset?.resourceName) return have.asset.resourceName;
    const [made] = await api.mutate([{ assetOperation: { create: { name: `YouTube ${videoId}`, youtubeVideoAsset: { youtubeVideoId: videoId } } } }]);
    if (!made) throw new AdPlatformAuthError('Google did not accept the video.', 'other');
    return made;
  }

  /**
   * New campaign or an ad group that already runs, then one ad per post, all PAUSED.
   * Videos are prepared first: when none is usable, nothing is made on Google.
   */
  async run(
    token: string,
    externalId: string,
    posts: Array<{ postId: number; prepare: () => Promise<YoutubeAdPlan> }>,
    brand: { businessName: string; logo: string; shopLogo: () => Promise<Buffer> },
    to: { campaign: (cid: string) => Promise<unknown[]> } | { adsetId: string },
    onStep: (ids: GoogleRunIds) => void,
  ): Promise<GoogleRunIds> {
    const api = this.api(token, externalId);
    const cid = api.customerId!;
    const ids: GoogleRunIds = { ads: [], failed: [] };
    const ready: Array<{ postId: number; plan: YoutubeAdPlan; asset: string }> = [];
    const logo = brand.logo === SHOP_LOGO ? await this.writer.uploadImage(token, externalId, await brand.shopLogo(), 'logo') : brand.logo;
    for (const p of posts) {
      try {
        const plan = await p.prepare();
        ready.push({ postId: p.postId, plan, asset: await this.videoAsset(api, plan.videoId) });
      } catch (e) {
        if (fatal(e)) throw e;
        ids.failed.push({ postId: p.postId, error: (e as Error).message });
      }
    }
    if (!ready.length) throw new AdPlatformAuthError(ids.failed[0]?.error ?? 'Google did not accept the video.', 'other');

    let group: string;
    if ('campaign' in to) {
      const made = await api.mutate(await to.campaign(cid)); // all or nothing on Google's side
      const campaign = made.find((r) => r?.includes('/campaigns/'));
      const g = made.find((r) => r?.includes('/adGroups/'));
      if (!campaign || !g) throw new AdPlatformAuthError('Google did not return the new campaign.', 'other');
      ids.campaignId = lastId(campaign);
      ids.adsetId = lastId(g);
      group = g;
      onStep(ids);
    } else {
      group = `customers/${cid}/adGroups/${gaqlId(to.adsetId)}`;
      ids.adsetId = to.adsetId;
    }
    for (const r of ready) {
      try {
        const [res] = await api.mutate([videoAdOp(group, { ...r.plan, businessName: brand.businessName, videoAsset: r.asset, logoAsset: logo })]);
        if (!res) throw new AdPlatformAuthError('Google did not return the new ad.', 'other');
        ids.ads.push({ postId: r.postId, adId: lastId(res) });
        onStep(ids);
      } catch (e) {
        if (fatal(e)) throw e;
        ids.failed.push({ postId: r.postId, error: (e as Error).message });
      }
    }
    if (!ids.ads.length) {
      // No ad at all: remove the empty campaign this same call made a moment ago.
      if (ids.campaignId && 'campaign' in to) {
        const gone = await api.mutate([{ campaignOperation: { remove: `customers/${cid}/campaigns/${ids.campaignId}` } }]).then(() => true, () => false);
        if (gone) {
          ids.campaignId = undefined;
          onStep(ids);
        }
      }
      throw new AdPlatformAuthError(ids.failed[0]?.error ?? 'Google did not create the ad.', 'other');
    }
    return ids;
  }
}

/** Request with a raw body whose answer headers matter (Google's two-step upload). */
function raw(method: string, link: string, headers: Record<string, string>, body: Buffer, timeout: number): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: unknown }> {
  return new Promise((resolve, reject) => {
    const u = new URL(link);
    if (u.protocol !== 'https:' || !/(^|\.)googleapis\.com$/i.test(u.hostname)) {
      reject(new Error('Google gave an unexpected upload address.'));
      return;
    }
    const req = https.request({ method, hostname: u.hostname, path: u.pathname + u.search, timeout, headers: { ...headers, 'Content-Length': String(body.length) } }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (c: Buffer) => parts.push(c));
      res.on('error', reject);
      res.on('end', () => {
        const text = Buffer.concat(parts).toString('utf8');
        let parsed: unknown = {};
        try {
          parsed = text ? JSON.parse(text) : {};
        } catch {
          parsed = { error: { message: text.slice(0, 300) } };
        }
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: parsed });
      });
    });
    req.on('timeout', () => req.destroy(new Error('Sending the video to Google took too long.')));
    req.on('error', reject);
    req.end(body);
  });
}
