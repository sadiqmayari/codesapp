import { Injectable, Logger } from '@nestjs/common';
import * as https from 'https';
import { createHash, randomBytes } from 'crypto';
import { AdPlatformAuthError } from '../ad-platform.types';
import {
  AdAssets,
  AdPlatformWriter,
  AnyCreateDraft,
  CreatedIds,
  EntityLevel,
  EntityPatch,
  TikTokCreateDraft,
} from '../ad-writer.types';
import { httpJson } from '../http';
import { ttError } from './tiktok.adapter';

const BASE = 'https://business-api.tiktok.com/open_api/v1.3';

interface TtResp<T> {
  code?: number;
  message?: string;
  data?: T;
}

/** TikTok bidding fields for a normalised strategy (pure, unit-tested). */
export function tiktokBid(strategy: string | undefined, amount?: number | null, roas?: number | null): Record<string, unknown> {
  if (strategy === 'LOWEST_COST_WITH_MIN_ROAS') {
    return { bid_type: 'BID_TYPE_NO_BID', deep_bid_type: 'VO_MIN_ROAS', ...(roas != null && roas > 0 ? { roas_bid: roas } : {}) };
  }
  if (strategy === 'COST_CAP') return { bid_type: 'BID_TYPE_CUSTOM', ...(amount != null && amount > 0 ? { conversion_bid_price: amount } : {}) };
  if (strategy === 'LOWEST_COST_WITH_BID_CAP') return { bid_type: 'BID_TYPE_CUSTOM', ...(amount != null && amount > 0 ? { bid_price: amount } : {}) };
  return { bid_type: 'BID_TYPE_NO_BID' };
}

/** ISO → TikTok schedule time (UTC, "YYYY-MM-DD HH:MM:SS"). */
export function ttTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`Bad date ${iso}`);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

interface TtIdentity {
  identity_id?: string;
  identity_type?: string;
  identity_authorized_bc_id?: string;
  display_name?: string;
  profile_image?: string;
}

export type TikTokCall = { path: string; body: Record<string, unknown> };

/**
 * Normalised patch → TikTok API calls for one object (pure + unit-tested; the
 * TikTok twin of metaFields). Money goes out in major units.
 */
export function tiktokOps(level: EntityLevel, id: string, advertiserId: string, p: EntityPatch): TikTokCall[] {
  const calls: TikTokCall[] = [];
  const adv = { advertiser_id: advertiserId };
  if (p.status) {
    const status = p.status === 'ACTIVE' ? 'ENABLE' : 'DISABLE';
    if (level === 'campaign') calls.push({ path: '/campaign/status/update/', body: { ...adv, campaign_ids: [id], operation_status: status } });
    else if (level === 'adset') calls.push({ path: '/adgroup/status/update/', body: { ...adv, adgroup_ids: [id], operation_status: status } });
    else calls.push({ path: '/ad/status/update/', body: { ...adv, ad_ids: [id], operation_status: status } });
  }
  if (level === 'campaign') {
    const body: Record<string, unknown> = { ...adv, campaign_id: id };
    if (p.name != null) body.campaign_name = p.name.trim().slice(0, 512);
    if (p.dailyBudget != null) body.budget = p.dailyBudget;
    if (p.lifetimeBudget != null) body.budget = p.lifetimeBudget;
    if (Object.keys(body).length > 2) calls.push({ path: '/campaign/update/', body });
    if (p.bidStrategy || p.bidAmount != null || p.roasFloor != null || p.endTime !== undefined) {
      throw new Error('On TikTok the bid and schedule are set on the ad group.');
    }
  } else if (level === 'adset') {
    if (p.dailyBudget != null || p.lifetimeBudget != null) {
      calls.push({ path: '/adgroup/budget/update/', body: { ...adv, budget: [{ adgroup_id: id, budget: p.dailyBudget ?? p.lifetimeBudget }] } });
    }
    const body: Record<string, unknown> = { ...adv, adgroup_id: id };
    if (p.name != null) body.adgroup_name = p.name.trim().slice(0, 512);
    if (p.bidStrategy || p.bidAmount != null || p.roasFloor != null) {
      const strategy = p.bidStrategy ?? (p.roasFloor != null ? 'LOWEST_COST_WITH_MIN_ROAS' : 'COST_CAP');
      Object.assign(body, tiktokBid(strategy, p.bidAmount, p.roasFloor));
    }
    if (p.endTime !== undefined) {
      if (!p.endTime) throw new Error('TikTok ad groups with a schedule need an end time — pick a later date instead of clearing it.');
      body.schedule_end_time = ttTime(p.endTime);
    }
    if (Object.keys(body).length > 2) calls.push({ path: '/adgroup/update/', body });
  } else if (p.name != null) {
    throw new Error('TikTok ads can\'t be renamed from CodesApp.');
  }
  return calls;
}

/** From this day TikTok refuses new Sales campaigns on the old campaign/ad group/ad endpoints. */
const LEGACY_SALES_END = Date.UTC(2027, 0, 1);

/** Idempotency id for the Smart+ endpoints: a 64-bit integer as a string. */
export function ttRequestId(now = Date.now()): string {
  return `${now}${String(Math.floor(Math.random() * 10_000)).padStart(4, '0')}`;
}

const budgetMode = (d: TikTokCreateDraft) =>
  d.budgetType === 'lifetime' ? 'BUDGET_MODE_TOTAL' : d.objective === 'VIDEO_VIEWS' ? 'BUDGET_MODE_DAY' : 'BUDGET_MODE_DYNAMIC_DAILY_BUDGET';

/** Campaign body, switched off. Sales goes to /smart_plus/campaign/create/, the rest to /campaign/create/. */
export function tiktokCampaignBody(d: TikTokCreateDraft, adv: string): Record<string, unknown> {
  const sales = d.objective === 'WEB_CONVERSIONS';
  return {
    advertiser_id: adv,
    ...(sales ? { request_id: ttRequestId(), sales_destination: 'WEBSITE' } : {}),
    campaign_name: d.name.trim().slice(0, 512),
    objective_type: d.objective,
    ...(d.cbo
      ? { budget_optimize_on: true, budget_mode: budgetMode(d), budget: d.budget }
      : { ...(sales ? { budget_optimize_on: false } : {}), budget_mode: 'BUDGET_MODE_INFINITE' }),
    operation_status: 'DISABLE',
  };
}

/** Ad group body, switched off (same Sales / other split as the campaign). */
export function tiktokAdgroupBody(d: TikTokCreateDraft, adv: string, campaignId: string, startIso: string): Record<string, unknown> {
  const sales = d.objective === 'WEB_CONVERSIONS';
  const minRoas = d.bidStrategy === 'LOWEST_COST_WITH_MIN_ROAS';
  const base = {
    advertiser_id: adv,
    campaign_id: campaignId,
    adgroup_name: `${d.name.trim().slice(0, 480)} — ad group`,
    promotion_type: 'WEBSITE',
    // Automatic placement is refused where only TikTok itself is available (Pakistan, live-tested).
    placement_type: 'PLACEMENT_TYPE_NORMAL',
    placements: ['PLACEMENT_TIKTOK'],
    ...(d.cbo ? {} : { budget_mode: budgetMode(d), budget: d.budget }),
    schedule_type: d.endTime ? 'SCHEDULE_START_END' : 'SCHEDULE_FROM_NOW',
    schedule_start_time: ttTime(startIso),
    ...(d.endTime ? { schedule_end_time: ttTime(d.endTime) } : {}),
    ...tiktokBid(d.bidStrategy, d.bidAmount, d.roasFloor),
    operation_status: 'DISABLE',
  };
  if (sales) {
    const narrowed = d.ageGroups.length > 0 || d.gender !== 'GENDER_UNLIMITED';
    return {
      ...base,
      request_id: ttRequestId(),
      optimization_goal: minRoas ? 'VALUE' : 'CONVERT',
      pixel_id: d.pixelId,
      optimization_event: d.conversionEvent || 'SHOPPING',
      billing_event: 'OCPM',
      // Age / gender are only obeyed with custom targeting; otherwise TikTok finds the audience (18+).
      targeting_optimization_mode: narrowed ? 'MANUAL' : 'AUTOMATIC',
      targeting_spec: {
        location_ids: d.locationIds,
        ...(narrowed ? { ...(d.ageGroups.length ? { age_groups: d.ageGroups } : {}), gender: d.gender } : {}),
      },
    };
  }
  return {
    ...base,
    location_ids: d.locationIds,
    ...(d.ageGroups.length ? { age_groups: d.ageGroups } : {}),
    gender: d.gender ?? 'GENDER_UNLIMITED',
    pacing: 'PACING_MODE_SMOOTH',
    ...(d.objective === 'TRAFFIC' ? { optimization_goal: 'CLICK', billing_event: 'CPC' } : { optimization_goal: 'ENGAGED_VIEW', billing_event: 'CPV' }),
  };
}

/** Sales ad body for /smart_plus/ad/create/, switched off. */
export function tiktokSmartAdBody(d: TikTokCreateDraft, adv: string, adgroupId: string, coverId: string, ctaPortfolioId: string): Record<string, unknown> {
  return {
    advertiser_id: adv,
    adgroup_id: adgroupId,
    ad_name: d.name.trim().slice(0, 512),
    operation_status: 'DISABLE',
    creative_list: [
      {
        creative_info: {
          ad_format: 'SINGLE_VIDEO',
          video_info: { video_id: d.videoId },
          image_info: [{ web_uri: coverId }],
          identity_type: d.identityType,
          identity_id: d.identityId,
          ...(d.identityType === 'BC_AUTH_TT' ? { identity_authorized_bc_id: d.identityBcId } : {}),
        },
      },
    ],
    ad_text_list: [{ ad_text: d.adText.trim().slice(0, 100) }],
    landing_page_url_list: [{ landing_page_url: withTikTokUtm(d.url) }],
    ad_configuration: { call_to_action_id: ctaPortfolioId },
  };
}

/** A copied ad group can't start in the past; an ended schedule becomes open-ended (pure). */
export function freshSchedule(g: Record<string, unknown>, now = Date.now()): Record<string, unknown> {
  const at = (v: unknown) => (typeof v === 'string' ? new Date(`${v.replace(' ', 'T')}Z`).getTime() : NaN);
  const out: Record<string, unknown> = {};
  if (!(at(g.schedule_start_time) > now)) out.schedule_start_time = ttTime(new Date(now + 10 * 60_000).toISOString());
  if (g.schedule_type === 'SCHEDULE_START_END' && !(at(g.schedule_end_time) > now + 3_600_000)) {
    out.schedule_type = 'SCHEDULE_FROM_NOW';
    out.schedule_end_time = undefined;
  }
  return out;
}

/** Landing URL + UTMs with TikTok macros (ttclid is added by TikTok). */
export function withTikTokUtm(url: string): string {
  try {
    const u = new URL(url.trim());
    if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', 'tiktok');
    if (!u.searchParams.has('utm_medium')) u.searchParams.set('utm_medium', 'paid');
    if (!u.searchParams.has('utm_campaign')) u.searchParams.set('utm_campaign', '__CAMPAIGN_ID__');
    if (!u.searchParams.has('utm_term')) u.searchParams.set('utm_term', '__AID__');
    if (!u.searchParams.has('utm_content')) u.searchParams.set('utm_content', '__CID__');
    return u.toString();
  } catch {
    return url.trim();
  }
}

/** Smallest daily ad group budget TikTok accepts, where we know it (live-tested for PKR). */
const MIN_DAILY: Record<string, number> = { PKR: 1000 };

/** Budget below TikTok's minimum → a plain sentence, else null (pure). */
export function tiktokBudgetProblem(d: Pick<TikTokCreateDraft, 'cbo' | 'budgetType' | 'budget'>, currency: string | null | undefined): string | null {
  const min = MIN_DAILY[(currency ?? '').toUpperCase()];
  if (!min || d.cbo || d.budgetType !== 'daily' || d.budget >= min) return null;
  return `TikTok needs a daily budget of at least ${min} ${(currency ?? '').toUpperCase()}.`;
}

export function validateTikTokDraft(d: TikTokCreateDraft): string[] {
  const e: string[] = [];
  if (!d.name?.trim()) e.push('Name the campaign.');
  if (!(d.budget > 0)) e.push('Enter a budget.');
  if (d.budgetType === 'lifetime' && !d.endTime) e.push('A lifetime budget needs an end date.');
  if (d.endTime && d.startTime && new Date(d.endTime) <= new Date(d.startTime)) e.push('The end date must be after the start.');
  if (!/^https?:\/\//i.test(d.url ?? '')) e.push('Add the landing page URL (https://…).');
  if (!d.videoId) e.push('Add a video.');
  if (!d.adText?.trim()) e.push('Write the ad text.');
  if ((d.adText ?? '').length > 100) e.push('TikTok ad text can be at most 100 characters.');
  if (!d.locationIds?.length) e.push('Pick at least one location.');
  if (!d.identityId || !d.identityType || d.identityType === 'CUSTOMIZED_USER') e.push('Pick the TikTok account the ad runs from.');
  if (d.identityType === 'BC_AUTH_TT' && !d.identityBcId) e.push('Pick the TikTok account again (its Business Center is missing).');
  if (d.objective === 'WEB_CONVERSIONS' && !d.pixelId) e.push('Choose the TikTok pixel.');
  if (d.bidStrategy === 'COST_CAP' && !(Number(d.bidAmount) > 0)) e.push('Enter the cost cap.');
  if (d.bidStrategy === 'LOWEST_COST_WITH_MIN_ROAS' && !(Number(d.roasFloor) > 0)) e.push('Enter the minimum ROAS.');
  return e;
}

/** TikTok Marketing API writes. Everything it creates is DISABLED (paused). */
@Injectable()
export class TikTokWriter implements AdPlatformWriter {
  readonly platform = 'tiktok' as const;
  private readonly logger = new Logger(TikTokWriter.name);
  private readonly regionCache = new Map<string, { at: number; rows: Array<{ id: string; name: string; level: string; parent: string | null }> }>();

  check<T>(res: { status: number; body: TtResp<T> }): T {
    const code = res.body.code ?? (res.status >= 400 ? res.status : 0);
    if (code !== 0) throw ttError(code, res.body.message);
    return res.body.data as T;
  }

  async get<T>(token: string, path: string): Promise<T> {
    return this.check(await httpJson<TtResp<T>>('GET', `${BASE}${path}`, { 'Access-Token': token }));
  }

  async post<T>(token: string, path: string, body: Record<string, unknown>): Promise<T> {
    return this.check(await httpJson<TtResp<T>>('POST', `${BASE}${path}`, { 'Access-Token': token }, body));
  }

  private adv(externalId?: string): string {
    if (!externalId) throw new AdPlatformAuthError('Missing TikTok advertiser id.', 'other');
    return externalId;
  }

  async checkWriteAccess(token: string, externalId?: string) {
    const adv = this.adv(externalId);
    const q = `advertiser_ids=${encodeURIComponent(JSON.stringify([adv]))}&fields=${encodeURIComponent(JSON.stringify(['role', 'status']))}`;
    const data = await this.get<{ list?: Array<{ role?: string; status?: string }> }>(token, `/advertiser/info/?${q}`);
    const a = data?.list?.[0];
    const status = a?.status ?? '';
    if (/DISABLE|PUNISH|LIMIT/i.test(status)) return { ok: false, granted: [], missing: [`an active advertiser (TikTok says ${status})`] };
    return { ok: true, granted: ['ads management'], missing: [] };
  }

  validatePatch(level: EntityLevel, p: EntityPatch, e: { objective: string | null; destination_type: string | null; name: string | null }): string | null {
    if (p.optimizationGoal || p.conversionEvent || p.attributionWindow) return 'Change the optimisation goal in TikTok Ads Manager — TikTok locks it after creation.';
    if (level === 'campaign' && (p.bidStrategy || p.bidAmount != null || p.roasFloor != null)) return 'On TikTok the bid is set on the ad group.';
    if (level !== 'adset' && p.endTime !== undefined) return 'On TikTok the schedule is set on the ad group.';
    if (level === 'ad' && p.name != null) return 'TikTok ads can\'t be renamed from CodesApp.';
    if (/SMART|UPGRADED/i.test(e.objective ?? '') && (p.dailyBudget != null || p.bidStrategy)) return 'Smart+ campaigns are managed in TikTok Ads Manager.';
    return null;
  }

  async update(token: string, level: EntityLevel, id: string, patch: EntityPatch, _currency: string | null, externalId?: string) {
    let calls: TikTokCall[];
    try {
      calls = tiktokOps(level, id, this.adv(externalId), patch);
    } catch (e) {
      throw new AdPlatformAuthError((e as Error).message, 'other');
    }
    for (const c of calls) {
      try {
        await this.post(token, c.path, c.body);
      } catch (e) {
        // Upgraded Smart+ campaigns / ad groups have twin endpoints with the same body.
        const twin = /^\/(campaign|adgroup)\/(status|budget)\/update\/$/.test(c.path);
        const refused = e instanceof AdPlatformAuthError && e.kind === 'other';
        if (refused && c.path === '/ad/status/update/') {
          if (await this.smartAdStatus(token, this.adv(externalId), id, String(c.body.operation_status))) continue;
          throw e;
        }
        if (!twin || !refused) throw e;
        await this.post(token, `/smart_plus${c.path}`, c.body).catch(() => {
          throw e;
        });
      }
    }
  }

  /** Smart+ ads have their own switch and their own id (Growth lists them by the id of the video inside). */
  private async smartAdStatus(token: string, adv: string, id: string, status: string): Promise<boolean> {
    const own = await this.get<{ list?: Array<{ smart_plus_ad_id?: string }> }>(
      token,
      `/ad/get/?advertiser_id=${adv}&filtering=${encodeURIComponent(JSON.stringify({ ad_ids: [id] }))}&fields=${encodeURIComponent(JSON.stringify(['ad_id', 'smart_plus_ad_id']))}`,
    ).then((d) => d?.list?.[0]?.smart_plus_ad_id, () => undefined);
    return this.post(token, '/smart_plus/ad/status/update/', { advertiser_id: adv, smart_plus_ad_ids: [String(own ?? id)], operation_status: status }).then(() => true, () => false);
  }

  /** Copy = rebuild; if it stops half-way, the message names the switched-off part left in TikTok. */
  async copy(token: string, level: EntityLevel, id: string, externalId?: string): Promise<string> {
    const made: { campaign?: string; adgroup?: string } = {};
    try {
      return await this.rebuild(token, level, id, made, externalId);
    } catch (e) {
      const left = made.campaign ? `campaign ${made.campaign}` : made.adgroup ? `ad group ${made.adgroup}` : null;
      if (!left) throw e;
      throw new AdPlatformAuthError(`${(e as Error).message} The unfinished copy (${left}) is switched off in TikTok; delete it there.`, 'other');
    }
  }

  /** TikTok has no open copy API: rebuild an ad group (or a campaign with its ad groups) with the same ads, all DISABLED. */
  private async rebuild(token: string, level: EntityLevel, id: string, left: { campaign?: string; adgroup?: string }, externalId?: string): Promise<string> {
    const adv = this.adv(externalId);
    if (level === 'ad') throw new AdPlatformAuthError('Duplicate the ad group instead — single TikTok ads can\'t be copied.', 'other');
    const filter = (k: string, ids: string[]) => `filtering=${encodeURIComponent(JSON.stringify({ [k]: ids }))}`;
    const list = <T>(path: string) => this.get<{ list?: T[] }>(token, path).then((d) => d?.list ?? []);
    const refuseSales = (objective: unknown) => {
      if (objective === 'WEB_CONVERSIONS' && Date.now() >= LEGACY_SALES_END) {
        throw new AdPlatformAuthError('Since 1 January 2027 TikTok no longer lets apps copy Sales campaigns this way. Copy it in TikTok Ads Manager, or create a new ad here.', 'other');
      }
    };
    let campaignId: string;
    if (level === 'campaign') {
      const [c] = await list<Record<string, unknown>>(`/campaign/get/?advertiser_id=${adv}&${filter('campaign_ids', [id])}`);
      if (!c) throw new AdPlatformAuthError('Campaign not found on TikTok.', 'other');
      if (/SMART|UPGRADED/i.test(String(c.campaign_type ?? c.objective_type ?? ''))) throw new AdPlatformAuthError('Smart+ campaigns can\'t be copied from CodesApp.', 'other');
      refuseSales(c.objective_type);
      const made = await this.post<{ campaign_id?: string }>(token, '/campaign/create/', {
        advertiser_id: adv,
        campaign_name: `${String(c.campaign_name ?? 'Campaign')} — copy`.slice(0, 512),
        objective_type: c.objective_type,
        budget_mode: c.budget_mode,
        ...(c.budget_mode !== 'BUDGET_MODE_INFINITE' ? { budget: c.budget } : {}),
        ...(c.budget_optimize_on ? { budget_optimize_on: true } : {}),
        operation_status: 'DISABLE',
      });
      if (!made.campaign_id) throw new AdPlatformAuthError('TikTok did not return the new campaign id.', 'other');
      campaignId = String(made.campaign_id);
      left.campaign = campaignId;
    }
    const groupFilter = level === 'campaign' ? filter('campaign_ids', [id]) : filter('adgroup_ids', [id]);
    const groups = await list<Record<string, unknown>>(`/adgroup/get/?advertiser_id=${adv}&${groupFilter}`);
    if (!groups.length) throw new AdPlatformAuthError('Ad group not found on TikTok.', 'other');
    if (level === 'adset') {
      const [c] = await list<Record<string, unknown>>(`/campaign/get/?advertiser_id=${adv}&${filter('campaign_ids', [String(groups[0].campaign_id)])}`);
      refuseSales(c?.objective_type);
    }
    let firstGroup: string | null = null;
    const skip = new Set(['adgroup_id', 'create_time', 'modify_time', 'secondary_status', 'is_new_structure', 'is_smart_performance_campaign', 'statistic_type', 'actions', 'adgroup_app_profile_page_state', 'operation_status', 'campaign_name']);
    for (const g of groups) {
      const body: Record<string, unknown> = { advertiser_id: adv };
      for (const [k, v] of Object.entries(g)) if (!skip.has(k) && v !== null && v !== '' && !(Array.isArray(v) && !v.length)) body[k] = v;
      if (level === 'campaign') body.campaign_id = campaignId!;
      body.adgroup_name = `${String(g.adgroup_name ?? 'Ad group')}${level === 'adset' ? ' — copy' : ''}`.slice(0, 512);
      body.operation_status = 'DISABLE';
      Object.assign(body, freshSchedule(g)); // undefined keys drop out of the JSON
      const made = await this.post<{ adgroup_id?: string }>(token, '/adgroup/create/', body);
      const gid = made.adgroup_id ? String(made.adgroup_id) : null;
      if (!gid) throw new AdPlatformAuthError('TikTok did not return the new ad group id.', 'other');
      firstGroup ??= gid;
      left.adgroup ??= gid;
      const ads = await list<Record<string, unknown>>(`/ad/get/?advertiser_id=${adv}&${filter('adgroup_ids', [String(g.adgroup_id)])}`);
      const creatives = ads
        .filter((a) => a.operation_status !== 'DELETE')
        .map((a) => {
          const keep = ['ad_name', 'identity_type', 'identity_id', 'identity_authorized_bc_id', 'ad_format', 'video_id', 'image_ids', 'ad_text', 'call_to_action', 'landing_page_url', 'display_name', 'avatar_icon_web_uri', 'tiktok_item_id', 'deeplink', 'call_to_action_id', 'music_id'];
          const c: Record<string, unknown> = { operation_status: 'DISABLE' };
          for (const k of keep) if (a[k] != null && a[k] !== '') c[k] = a[k];
          return c;
        })
        .slice(0, 20);
      if (creatives.length) await this.post(token, '/ad/create/', { advertiser_id: adv, adgroup_id: gid, creatives });
    }
    return level === 'campaign' ? campaignId! : firstGroup!;
  }

  async listAssets(token: string, externalId: string): Promise<AdAssets> {
    const adv = this.adv(externalId);
    const warnings: string[] = [];
    const safe = async <T>(what: string, p: Promise<T>, fb: T) => p.catch((e) => {
      this.logger.warn(`tiktok ${what} (${(e as { code?: number }).code ?? '?'}): ${(e as Error).message}`);
      warnings.push(`Could not load ${what}: ${(e as Error).message}`);
      return fb;
    });
    const [px, ids, vids] = await Promise.all([
      safe('pixels', this.get<{ pixels?: Array<{ pixel_id?: string | number; pixel_name?: string }> }>(token, `/pixel/list/?advertiser_id=${adv}&page_size=20`), {}),
      safe('TikTok accounts', this.get<{ identity_list?: TtIdentity[] }>(token, `/identity/get/?advertiser_id=${adv}&page_size=50`), {}),
      safe('videos', this.get<{ list?: Array<{ video_id?: string; file_name?: string; video_cover_url?: string; poster_url?: string; duration?: number }> }>(token, `/file/video/ad/search/?advertiser_id=${adv}&page_size=30`), {}),
    ]);
    return {
      pages: [],
      instagram: [],
      pixels: ((px as { pixels?: Array<{ pixel_id?: string | number; pixel_name?: string }> }).pixels ?? []).map((p) => ({ id: String(p.pixel_id), name: p.pixel_name ?? String(p.pixel_id) })),
      // TikTok no longer accepts custom identities (made-up name + picture) for ads shown on TikTok.
      identities: ((ids as { identity_list?: TtIdentity[] }).identity_list ?? [])
        .filter((i) => i.identity_id && i.identity_type && i.identity_type !== 'CUSTOMIZED_USER')
        .map((i) => ({ id: String(i.identity_id), type: i.identity_type as string, name: i.display_name ?? null, avatar: i.profile_image ?? null, bcId: i.identity_authorized_bc_id ?? null })),
      warnings,
      videos: ((vids as { list?: Array<{ video_id?: string; file_name?: string; video_cover_url?: string; poster_url?: string; duration?: number }> }).list ?? [])
        .filter((v) => v.video_id)
        .map((v) => ({ id: String(v.video_id), name: v.file_name ?? null, cover: v.video_cover_url ?? v.poster_url ?? null, durationS: v.duration != null ? Math.round(v.duration) : null })),
    };
  }

  private multipart(token: string, path: string, fields: Record<string, string>, file: { name: string; field: string; bytes: Buffer; type: string }) {
    const boundary = `----codesapp${randomBytes(8).toString('hex')}`;
    const parts: Buffer[] = [];
    for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${file.field}"; filename="${file.name.replace(/"/g, '')}"\r\nContent-Type: ${file.type}\r\n\r\n`));
    parts.push(file.bytes, Buffer.from(`\r\n--${boundary}--\r\n`));
    const body = Buffer.concat(parts);
    return new Promise<unknown>((resolve, reject) => {
      const u = new URL(`${BASE}${path}`);
      const req = https.request(
        { method: 'POST', hostname: u.hostname, path: u.pathname, timeout: 600_000, headers: { 'Access-Token': token, 'Content-Type': `multipart/form-data; boundary=${boundary}`, 'Content-Length': String(body.length) } },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(c as Buffer));
          res.on('end', () => {
            try {
              resolve(this.check({ status: res.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
            } catch (e) {
              reject(e);
            }
          });
        },
      );
      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('TikTok upload timed out'));
      });
      req.write(body);
      req.end();
    });
  }

  async uploadImage(token: string, externalId: string, bytes: Buffer, filename: string): Promise<string> {
    const md5 = createHash('md5').update(bytes).digest('hex');
    const data = (await this.multipart(token, '/file/image/ad/upload/', { advertiser_id: this.adv(externalId), upload_type: 'UPLOAD_BY_FILE', image_signature: md5 }, { name: filename, field: 'image_file', bytes, type: 'image/jpeg' })) as { image_id?: string };
    if (!data?.image_id) throw new AdPlatformAuthError('TikTok did not return the image id.', 'other');
    return data.image_id;
  }

  async uploadVideo(token: string, externalId: string, bytes: Buffer, filename: string): Promise<string> {
    const md5 = createHash('md5').update(bytes).digest('hex');
    const data = (await this.multipart(token, '/file/video/ad/upload/', { advertiser_id: this.adv(externalId), upload_type: 'UPLOAD_BY_FILE', video_signature: md5, file_name: `${filename.slice(0, 80)}-${Date.now()}` }, { name: filename, field: 'video_file', bytes, type: 'video/mp4' })) as Array<{ video_id?: string }> | { video_id?: string };
    const id = Array.isArray(data) ? data[0]?.video_id : data?.video_id;
    if (!id) throw new AdPlatformAuthError('TikTok did not return the video id.', 'other');
    return id;
  }

  /** Location search over TikTok's region list (cached 6 h per advertiser). */
  async searchCities(token: string, query: string, _country: string, externalId?: string) {
    const adv = externalId ?? '';
    let hit = this.regionCache.get(adv);
    if (!hit || Date.now() - hit.at > 6 * 3_600_000) {
      const q = `advertiser_id=${adv}&placements=${encodeURIComponent(JSON.stringify(['PLACEMENT_TIKTOK']))}&objective_type=WEB_CONVERSIONS&level_range=TO_CITY`;
      const data = await this.get<{ region_info?: Array<{ location_id?: string | number; name?: string; region_level?: string; parent_id?: string | number }> }>(token, `/tool/region/?${q}`).catch(() => ({ region_info: [] }));
      hit = {
        at: Date.now(),
        rows: (data.region_info ?? []).map((r) => ({ id: String(r.location_id), name: r.name ?? '', level: r.region_level ?? '', parent: r.parent_id != null ? String(r.parent_id) : null })),
      };
      this.regionCache.set(adv, hit);
    }
    const needle = query.toLowerCase();
    return hit.rows.filter((r) => r.name.toLowerCase().includes(needle)).slice(0, 15).map((r) => ({ key: r.id, name: r.name, region: r.level.replace(/_/g, ' ').toLowerCase() }));
  }

  validateDraft(d: AnyCreateDraft): string[] {
    if ((d as TikTokCreateDraft).platform !== 'tiktok') return ['This builder draft is not for TikTok.'];
    return validateTikTokDraft(d as TikTokCreateDraft);
  }

  /** TikTok's automatic button text ("dynamic CTA"), required for ads from a real TikTok account. */
  async ctaPortfolio(token: string, adv: string): Promise<string> {
    const rec = await this.get<{ recommend_assets?: Array<{ asset_ids?: string[]; asset_content?: string }> }>(
      token,
      `/creative/cta/recommend/?advertiser_id=${adv}&new_version=true&objective_type=WEB_CONVERSIONS&promotion_type=WEBSITE`,
    );
    const content = (rec?.recommend_assets ?? []).filter((a) => a.asset_content && a.asset_ids?.length).map((a) => ({ asset_content: a.asset_content, asset_ids: a.asset_ids }));
    if (!content.length) throw new AdPlatformAuthError('TikTok returned no button texts for this ad.', 'other');
    const made = await this.post<{ creative_portfolio_id?: string }>(token, '/creative/portfolio/create/', { advertiser_id: adv, creative_portfolio_type: 'CTA', portfolio_content: content });
    if (!made?.creative_portfolio_id) throw new AdPlatformAuthError('TikTok did not return the button text id.', 'other');
    return String(made.creative_portfolio_id);
  }

  /** A video ad needs a cover image: TikTok's own poster of the video. */
  async coverOf(token: string, adv: string, videoId: string): Promise<string> {
    const info = await this.get<{ list?: Array<{ video_cover_url?: string; poster_url?: string }> }>(token, `/file/video/ad/info/?advertiser_id=${adv}&video_ids=${encodeURIComponent(JSON.stringify([videoId]))}`);
    const url = info?.list?.[0]?.video_cover_url ?? info?.list?.[0]?.poster_url;
    if (!url) throw new AdPlatformAuthError('TikTok is still processing the video. Try again in a minute.', 'other');
    const img = await this.post<{ image_id?: string }>(token, '/file/image/ad/upload/', { advertiser_id: adv, upload_type: 'UPLOAD_BY_URL', image_url: url, file_name: `cover-${videoId}-${Date.now()}` });
    if (!img?.image_id) throw new AdPlatformAuthError('TikTok did not return the cover image id.', 'other');
    return img.image_id;
  }

  /**
   * Sales = Upgraded Smart+ endpoints (the only ones TikTok accepts for Sales from
   * 1 January 2027); Traffic and Video views = the classic ones. Cover and button
   * text are prepared FIRST, so a refusal there leaves nothing behind in TikTok.
   */
  async createAll(token: string, externalId: string, draft: AnyCreateDraft, currency: string | null, onStep: (ids: CreatedIds) => void) {
    const d = draft as TikTokCreateDraft;
    const adv = this.adv(externalId);
    const low = tiktokBudgetProblem(d, currency);
    if (low) throw new AdPlatformAuthError(low, 'other');
    const sales = d.objective === 'WEB_CONVERSIONS';
    const pre = sales ? '/smart_plus' : '';
    const ids: CreatedIds = {};
    const cover = await this.coverOf(token, adv, d.videoId);
    const cta = sales ? await this.ctaPortfolio(token, adv) : null;
    const camp = await this.post<{ campaign_id?: string }>(token, `${pre}/campaign/create/`, tiktokCampaignBody(d, adv));
    if (!camp.campaign_id) throw new AdPlatformAuthError('TikTok did not return the campaign id.', 'other');
    const campaignId = String(camp.campaign_id);
    ids.campaignId = campaignId;
    onStep({ ...ids });
    const start = d.startTime && new Date(d.startTime).getTime() > Date.now() + 5 * 60_000 ? d.startTime : new Date(Date.now() + 10 * 60_000).toISOString();
    const group = await this.post<{ adgroup_id?: string }>(token, `${pre}/adgroup/create/`, tiktokAdgroupBody(d, adv, campaignId, start)).catch(async (e) => {
      // Refused ad group: remove the empty campaign this same call made a moment ago, so tries don't pile up.
      const removed = await this.post(token, `${pre}/campaign/status/update/`, { advertiser_id: adv, campaign_ids: [campaignId], operation_status: 'DELETE' }).then(() => true, () => false);
      if (removed) onStep({});
      throw e;
    });
    if (!group.adgroup_id) throw new AdPlatformAuthError('TikTok did not return the ad group id.', 'other');
    const adsetId = String(group.adgroup_id);
    ids.adsetId = adsetId;
    onStep({ ...ids });
    let adId = '';
    if (sales) {
      const ad = await this.post<{ smart_plus_ad_id?: string }>(token, '/smart_plus/ad/create/', tiktokSmartAdBody(d, adv, adsetId, cover, cta as string));
      adId = ad?.smart_plus_ad_id ? String(ad.smart_plus_ad_id) : '';
    } else {
      const ad = await this.post<{ ad_ids?: string[] }>(token, '/ad/create/', {
        advertiser_id: adv,
        adgroup_id: adsetId,
        creatives: [
          {
            ad_name: d.name.trim().slice(0, 512),
            operation_status: 'DISABLE',
            identity_type: d.identityType,
            identity_id: d.identityId,
            ...(d.identityType === 'BC_AUTH_TT' ? { identity_authorized_bc_id: d.identityBcId } : {}),
            ad_format: 'SINGLE_VIDEO',
            video_id: d.videoId,
            image_ids: [cover],
            ad_text: d.adText.trim().slice(0, 100),
            call_to_action: d.cta || 'SHOP_NOW',
            landing_page_url: withTikTokUtm(d.url),
          },
        ],
      });
      adId = ad?.ad_ids?.[0] ? String(ad.ad_ids[0]) : '';
    }
    ids.adId = adId;
    ids.creativeId = d.videoId;
    onStep({ ...ids });
    return { campaignId, adsetId, creativeId: d.videoId, adId };
  }
}
