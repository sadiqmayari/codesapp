import { Injectable, Logger } from '@nestjs/common';
import * as https from 'https';
import { AdPlatformAuthError, AdPlatformRateLimitError } from '../ad-platform.types';
import { httpJson } from '../http';
import { classicAdBody, LEGACY_SALES_END, smartAdBody, TikTokAdPlan, TikTokIdentity } from '../../posts/tiktok-posts';
import { TikTokCreateDraft } from '../ad-writer.types';
import { tiktokAdgroupBody, tiktokCampaignBody, TikTokWriter } from './tiktok.writer';

const MAX_VIDEO = 200 * 1024 * 1024;
const enc = (v: unknown) => encodeURIComponent(typeof v === 'string' ? v : JSON.stringify(v));

export interface TikTokAccountIdentity extends TikTokIdentity {
  name: string | null;
  username: string | null;
  canRead: boolean;
  canSend: boolean;
}
export interface TikTokPost {
  itemId: string;
  text: string | null;
  cover: string | null;
  /** Only posts everyone can see may run as ads. */
  isPublic: boolean;
}
export interface TikTokAdLink {
  adId: string;
  smartId: string | null;
  itemId: string | null;
  videoId: string | null;
  secondary: string | null;
  operation: string | null;
}
export interface TikTokRunIds {
  campaignId?: string;
  adsetId?: string;
  ads: Array<{ postId: number; adId: string }>;
  failed: Array<{ postId: number; error: string }>;
}
/** One ad to make: `prepare` sends the video when there is one to send. */
export interface TikTokRunPost {
  postId: number;
  prepare: () => Promise<TikTokAdPlan>;
}

/** Dead token / rate limit stops everything; anything else is about one post. */
const fatal = (e: unknown) => e instanceof AdPlatformRateLimitError || (e instanceof AdPlatformAuthError && e.kind !== 'other');

/** TikTok posts of the shop's own accounts, sending a video, and ads made from both. */
@Injectable()
export class TikTokPosts {
  private readonly logger = new Logger(TikTokPosts.name);

  constructor(private readonly api: TikTokWriter) {}

  async identities(token: string, adv: string): Promise<TikTokAccountIdentity[]> {
    type I = { identity_id?: string; identity_type?: string; identity_authorized_bc_id?: string; display_name?: string; username?: string; can_pull_video?: boolean; can_push_video?: boolean };
    const d = await this.api.get<{ identity_list?: I[] }>(token, `/identity/get/?advertiser_id=${adv}&page_size=50`);
    return (d?.identity_list ?? [])
      .filter((i) => i.identity_id && (i.identity_type === 'TT_USER' || i.identity_type === 'BC_AUTH_TT'))
      .map((i) => ({
        id: String(i.identity_id), type: i.identity_type!, bcId: i.identity_authorized_bc_id ?? null,
        name: i.display_name ?? i.username ?? null, username: i.username ?? null,
        canRead: i.can_pull_video !== false, canSend: i.can_push_video !== false,
      }));
  }

  /** Public video posts, newest first (TikTok gives at most 20 a page). */
  async posts(token: string, adv: string, who: TikTokIdentity, max: number): Promise<TikTokPost[]> {
    type V = { item_id?: string; text?: string; status?: string; video_info?: { poster_url?: string } };
    const out: TikTokPost[] = [];
    let cursor = '';
    while (out.length < max) {
      const q = `advertiser_id=${adv}&${this.ident(who)}&item_type=VIDEO&exclude_adsonly=true&count=20${cursor ? `&cursor=${enc(cursor)}` : ''}`;
      const d = await this.api.get<{ video_list?: V[]; has_more?: boolean; cursor?: string | number }>(token, `/identity/video/get/?${q}`);
      const rows = d?.video_list ?? [];
      for (const v of rows) {
        if (v.item_id) out.push({ itemId: String(v.item_id), text: v.text ?? null, cover: v.video_info?.poster_url ?? null, isPublic: !v.status || v.status === 'ITEM_STATUS_HESITATE_RECOMMEND' });
      }
      const next = String(d?.cursor ?? '');
      if (!d?.has_more || !rows.length || !next || next === cursor) break;
      cursor = next;
    }
    return out.slice(0, max);
  }

  /** A fresh link to the video (TikTok's links live one hour). */
  async videoUrl(token: string, adv: string, who: TikTokIdentity, itemId: string): Promise<string | null> {
    const d = await this.api.get<{ video_detail?: { video_info?: { url?: string } } }>(token, `/identity/video/info/?advertiser_id=${adv}&${this.ident(who)}&item_id=${enc(itemId)}`);
    return d?.video_detail?.video_info?.url ?? null;
  }

  private ident(w: TikTokIdentity) {
    return `identity_type=${w.type}&identity_id=${enc(w.id)}${w.type === 'BC_AUTH_TT' && w.bcId ? `&identity_authorized_bc_id=${enc(w.bcId)}` : ''}`;
  }

  /** Every ad with the post or video it shows and its real state. */
  async adLinks(token: string, adv: string): Promise<TikTokAdLink[]> {
    type A = { ad_id?: string; smart_plus_ad_id?: string; tiktok_item_id?: string; video_id?: string; secondary_status?: string; operation_status?: string };
    const fields = enc(['ad_id', 'smart_plus_ad_id', 'tiktok_item_id', 'video_id', 'secondary_status', 'operation_status']);
    const out: TikTokAdLink[] = [];
    for (let page = 1; page <= 10; page++) {
      const d = await this.api.get<{ list?: A[]; page_info?: { total_page?: number } }>(token, `/ad/get/?advertiser_id=${adv}&fields=${fields}&page=${page}&page_size=1000`);
      for (const a of d?.list ?? []) {
        if (!a.ad_id) continue;
        out.push({
          adId: String(a.ad_id), smartId: a.smart_plus_ad_id ? String(a.smart_plus_ad_id) : null,
          itemId: a.tiktok_item_id ? String(a.tiktok_item_id) : null, videoId: a.video_id ?? null,
          secondary: a.secondary_status ?? null, operation: a.operation_status ?? null,
        });
      }
      if (page >= (d?.page_info?.total_page ?? 1)) break;
    }
    return out;
  }

  /** Ad groups made the new way ("Upgraded Smart+"): the only ones that take new Sales ads from 2027. */
  async smartGroups(token: string, adv: string, only?: string): Promise<Set<string>> {
    const out = new Set<string>();
    const filter = only ? `&filtering=${enc({ adgroup_ids: [only] })}` : '';
    for (let page = 1; page <= 10; page++) {
      const d = await this.api.get<{ list?: Array<{ adgroup_id?: string }>; page_info?: { total_page?: number } }>(token, `/smart_plus/adgroup/get/?advertiser_id=${adv}${filter}&page=${page}&page_size=100`);
      for (const g of d?.list ?? []) if (g.adgroup_id) out.add(String(g.adgroup_id));
      if (page >= (d?.page_info?.total_page ?? 1)) break;
    }
    return out;
  }

  /**
   * Put a Facebook / Instagram video into the ad account's TikTok library. TikTok
   * fetches the link itself; only when it can't do we carry the file, in memory.
   */
  async sendVideo(token: string, adv: string, url: string, name: string): Promise<string> {
    try {
      const res = await httpJson<{ code?: number; message?: string; data?: Array<{ video_id?: string }> | { video_id?: string } }>(
        'POST',
        'https://business-api.tiktok.com/open_api/v1.3/file/video/ad/upload/',
        { 'Access-Token': token },
        { advertiser_id: adv, upload_type: 'UPLOAD_BY_URL', video_url: url, file_name: `${name}-${Date.now()}.mp4` },
        90_000,
      );
      const data = this.api.check(res);
      const id = (Array.isArray(data) ? data[0] : data)?.video_id;
      if (id) return id;
    } catch (e) {
      if (fatal(e)) throw e;
      this.logger.log(`TikTok could not fetch the video itself: ${(e as Error).message}`);
    }
    return this.api.uploadVideo(token, adv, await download(url), `${name}.mp4`);
  }

  /** TikTok needs a little time before a sent video has a cover. */
  async cover(token: string, adv: string, videoId: string): Promise<string> {
    for (let i = 0; ; i++) {
      try {
        return await this.api.coverOf(token, adv, videoId);
      } catch (e) {
        if (fatal(e) || i >= 9) throw e;
        await new Promise((r) => setTimeout(r, 8_000));
      }
    }
  }

  /**
   * New campaign (Sales = the Smart+ endpoints, Traffic = the classic ones) or an
   * ad group that already runs, then one ad per post, all switched off. Posts are
   * prepared first: when none is usable, nothing is made on TikTok.
   */
  async run(token: string, adv: string, posts: TikTokRunPost[], to: { draft: TikTokCreateDraft } | { adsetId: string; sales: boolean }, onStep: (ids: TikTokRunIds) => void): Promise<TikTokRunIds> {
    const ids: TikTokRunIds = { ads: [], failed: [] };
    let smart = 'draft' in to && to.draft.objective === 'WEB_CONVERSIONS';
    if ('adsetId' in to) {
      smart = (await this.smartGroups(token, adv, to.adsetId)).has(to.adsetId);
      if (!smart && to.sales && Date.now() >= LEGACY_SALES_END) {
        throw new AdPlatformAuthError('Since 1 January 2027 TikTok takes no new ads in Sales campaigns made the old way. Make a new campaign instead.', 'other');
      }
      ids.adsetId = to.adsetId;
    }
    const sales = 'draft' in to ? smart : to.sales;
    const ready: Array<{ postId: number; plan: TikTokAdPlan }> = [];
    for (const p of posts) {
      try {
        ready.push({ postId: p.postId, plan: await p.prepare() });
      } catch (e) {
        if (fatal(e)) throw e;
        ids.failed.push({ postId: p.postId, error: (e as Error).message });
      }
    }
    if (!ready.length) throw new AdPlatformAuthError(ids.failed[0]?.error ?? 'TikTok did not accept the post.', 'other');
    const cta = smart || sales ? await this.api.ctaPortfolio(token, adv) : null;

    if ('draft' in to) {
      const pre = smart ? '/smart_plus' : '';
      const camp = await this.api.post<{ campaign_id?: string }>(token, `${pre}/campaign/create/`, tiktokCampaignBody(to.draft, adv));
      if (!camp?.campaign_id) throw new AdPlatformAuthError('TikTok did not return the campaign id.', 'other');
      const campaignId = String(camp.campaign_id);
      ids.campaignId = campaignId;
      onStep(ids);
      const start = new Date(Date.now() + 10 * 60_000).toISOString();
      const group = await this.api.post<{ adgroup_id?: string }>(token, `${pre}/adgroup/create/`, tiktokAdgroupBody(to.draft, adv, campaignId, start)).catch(async (e) => {
        // Refused: remove the empty campaign this same call made a moment ago.
        const removed = await this.api.post(token, `${pre}/campaign/status/update/`, { advertiser_id: adv, campaign_ids: [campaignId], operation_status: 'DELETE' }).then(() => true, () => false);
        if (removed) {
          ids.campaignId = undefined;
          onStep(ids);
        }
        throw e;
      });
      if (!group?.adgroup_id) throw new AdPlatformAuthError('TikTok did not return the ad group id.', 'other');
      ids.adsetId = String(group.adgroup_id);
      onStep(ids);
    }

    for (const r of ready) {
      try {
        const adId = smart
          ? (await this.api.post<{ smart_plus_ad_id?: string }>(token, '/smart_plus/ad/create/', smartAdBody(adv, ids.adsetId!, r.plan, cta!)))?.smart_plus_ad_id
          : (await this.api.post<{ ad_ids?: string[] }>(token, '/ad/create/', classicAdBody(adv, ids.adsetId!, r.plan, cta)))?.ad_ids?.[0];
        if (!adId) throw new AdPlatformAuthError('TikTok did not return the ad id.', 'other');
        ids.ads.push({ postId: r.postId, adId: String(adId) });
        onStep(ids);
      } catch (e) {
        if (fatal(e)) throw e;
        ids.failed.push({ postId: r.postId, error: (e as Error).message });
      }
    }
    if (!ids.ads.length) throw new AdPlatformAuthError(ids.failed[0]?.error ?? 'TikTok did not create the ad.', 'other');
    return ids;
  }
}

/** Meta's own video link → memory (never disk); only Meta's file hosts, size-capped. */
function download(link: string, hops = 0): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const u = new URL(link);
    if (u.protocol !== 'https:' || !/(^|\.)(fbcdn\.net|cdninstagram\.com|facebook\.com)$/i.test(u.hostname)) {
      reject(new Error('The video link is not from Facebook or Instagram.'));
      return;
    }
    const req = https.get(u, { timeout: 60_000 }, (res) => {
      const at = res.headers.location;
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && at && hops < 3) {
        res.resume();
        download(new URL(at, u).toString(), hops + 1).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error('The video could not be read from Meta.'));
        return;
      }
      const parts: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_VIDEO) req.destroy(new Error('The video is larger than 200 MB.'));
        else parts.push(c);
      });
      res.on('end', () => resolve(Buffer.concat(parts)));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('The video took too long to read from Meta.')));
    req.on('error', reject);
  });
}
