import { freshSchedule, tiktokAdgroupBody, tiktokBid, tiktokBudgetProblem, tiktokCampaignBody, tiktokOps, tiktokSmartAdBody, ttTime, validateTikTokDraft, withTikTokUtm } from './tiktok.writer';
import { ttBid, ttDaily, ttError, ttGoal, ttIso } from './tiktok.adapter';
import { TikTokCreateDraft } from '../ad-writer.types';

describe('tiktok bidding', () => {
  it('maps normalised strategies to TikTok fields and back', () => {
    expect(tiktokBid('COST_CAP', 700)).toEqual({ bid_type: 'BID_TYPE_CUSTOM', conversion_bid_price: 700 });
    expect(tiktokBid('LOWEST_COST_WITH_MIN_ROAS', null, 2.5)).toEqual({ bid_type: 'BID_TYPE_NO_BID', deep_bid_type: 'VO_MIN_ROAS', roas_bid: 2.5 });
    expect(tiktokBid('LOWEST_COST_WITHOUT_CAP')).toEqual({ bid_type: 'BID_TYPE_NO_BID' });
    expect(ttBid({ bid_type: 'BID_TYPE_CUSTOM', conversion_bid_price: 700 })).toMatchObject({ bidStrategy: 'COST_CAP', bidAmount: 700 });
    expect(ttBid({ bid_type: 'BID_TYPE_NO_BID', deep_bid_type: 'VO_MIN_ROAS', roas_bid: 2.5 })).toMatchObject({ bidStrategy: 'LOWEST_COST_WITH_MIN_ROAS', roasFloor: 2.5 });
    expect(ttBid({ bid_type: 'BID_TYPE_CUSTOM', bid_price: 20 })).toMatchObject({ bidStrategy: 'LOWEST_COST_WITH_BID_CAP', bidAmount: 20 });
    expect(ttGoal('CONVERT')).toBe('OFFSITE_CONVERSIONS');
  });
  it('times are UTC "YYYY-MM-DD HH:MM:SS"', () => {
    expect(ttTime('2026-12-01T05:30:00.000Z')).toBe('2026-12-01 05:30:00');
    expect(ttIso('2026-12-01 05:30:00')).toBe('2026-12-01T05:30:00.000Z');
  });
});

describe('tiktokOps', () => {
  it('status per level', () => {
    expect(tiktokOps('adset', 'g1', 'adv', { status: 'PAUSED' })).toEqual([
      { path: '/adgroup/status/update/', body: { advertiser_id: 'adv', adgroup_ids: ['g1'], operation_status: 'DISABLE' } },
    ]);
    expect(tiktokOps('campaign', 'c1', 'adv', { status: 'ACTIVE' })[0].body).toMatchObject({ campaign_ids: ['c1'], operation_status: 'ENABLE' });
  });
  it('ad group budget, bid and schedule', () => {
    const calls = tiktokOps('adset', 'g1', 'adv', { dailyBudget: 9500, bidStrategy: 'COST_CAP', bidAmount: 700, endTime: '2026-12-31T00:00:00Z' });
    expect(calls[0]).toEqual({ path: '/adgroup/budget/update/', body: { advertiser_id: 'adv', budget: [{ adgroup_id: 'g1', budget: 9500 }] } });
    expect(calls[1].body).toMatchObject({ adgroup_id: 'g1', bid_type: 'BID_TYPE_CUSTOM', conversion_bid_price: 700, schedule_end_time: '2026-12-31 00:00:00' });
  });
  it('campaign budget (CBO) and refusals', () => {
    expect(tiktokOps('campaign', 'c1', 'adv', { dailyBudget: 20000, name: 'New' })).toEqual([
      { path: '/campaign/update/', body: { advertiser_id: 'adv', campaign_id: 'c1', campaign_name: 'New', budget: 20000 } },
    ]);
    expect(() => tiktokOps('campaign', 'c1', 'adv', { bidAmount: 5 })).toThrow(/ad group/);
    expect(() => tiktokOps('ad', 'a1', 'adv', { name: 'x' })).toThrow(/renamed/);
    expect(() => tiktokOps('adset', 'g1', 'adv', { endTime: null })).toThrow(/end time/);
  });
});

describe('tiktok create', () => {
  const d: TikTokCreateDraft = {
    platform: 'tiktok', objective: 'WEB_CONVERSIONS', name: 'Dhamaka', cbo: false, budgetType: 'daily', budget: 5000,
    bidStrategy: 'LOWEST_COST_WITHOUT_CAP', pixelId: 'px', locationIds: ['1168579'], ageGroups: [], gender: 'GENDER_UNLIMITED',
    identityId: 'id1', identityType: 'TT_USER', videoId: 'v1', adText: 'Sale', cta: 'SHOP_NOW', url: 'https://shop.example',
  };
  it('validates', () => {
    expect(validateTikTokDraft(d)).toEqual([]);
    expect(validateTikTokDraft({ ...d, pixelId: null })).toContain('Choose the TikTok pixel.');
    expect(validateTikTokDraft({ ...d, identityId: null })).toContain('Pick the TikTok account the ad runs from.');
    expect(validateTikTokDraft({ ...d, identityType: 'CUSTOMIZED_USER' })).toContain('Pick the TikTok account the ad runs from.');
    expect(validateTikTokDraft({ ...d, adText: 'x'.repeat(101) })).toContain('TikTok ad text can be at most 100 characters.');
  });
  it('Sales uses Smart+ shapes, all switched off', () => {
    expect(tiktokCampaignBody(d, 'adv')).toMatchObject({ sales_destination: 'WEBSITE', budget_optimize_on: false, budget_mode: 'BUDGET_MODE_INFINITE', operation_status: 'DISABLE', request_id: expect.stringMatching(/^\d{17}$/) });
    expect(tiktokCampaignBody({ ...d, cbo: true }, 'adv')).toMatchObject({ budget_optimize_on: true, budget_mode: 'BUDGET_MODE_DYNAMIC_DAILY_BUDGET', budget: 5000 });
    const g = tiktokAdgroupBody(d, 'adv', 'c1', '2026-12-29T10:00:00Z');
    expect(g).toMatchObject({ budget_mode: 'BUDGET_MODE_DYNAMIC_DAILY_BUDGET', schedule_type: 'SCHEDULE_FROM_NOW', optimization_goal: 'CONVERT', pixel_id: 'px', targeting_optimization_mode: 'AUTOMATIC', targeting_spec: { location_ids: ['1168579'] }, placement_type: 'PLACEMENT_TYPE_NORMAL', placements: ['PLACEMENT_TIKTOK'], operation_status: 'DISABLE' });
    expect(tiktokAdgroupBody({ ...d, gender: 'GENDER_FEMALE' }, 'adv', 'c1', '2026-12-29T10:00:00Z')).toMatchObject({ targeting_optimization_mode: 'MANUAL', targeting_spec: { gender: 'GENDER_FEMALE' } });
    expect(tiktokSmartAdBody({ ...d, identityType: 'BC_AUTH_TT', identityBcId: 'bc' }, 'adv', 'g1', 'img', 'cta')).toMatchObject({
      operation_status: 'DISABLE',
      creative_list: [{ creative_info: { video_info: { video_id: 'v1' }, image_info: [{ web_uri: 'img' }], identity_authorized_bc_id: 'bc' } }],
      ad_configuration: { call_to_action_id: 'cta' },
    });
  });
  it('Traffic keeps the classic shape', () => {
    const g = tiktokAdgroupBody({ ...d, objective: 'TRAFFIC' }, 'adv', 'c1', '2026-12-29T10:00:00Z');
    expect(g).toMatchObject({ optimization_goal: 'CLICK', billing_event: 'CPC', location_ids: ['1168579'], pacing: 'PACING_MODE_SMOOTH' });
    expect(g).not.toHaveProperty('targeting_spec');
    expect(tiktokCampaignBody({ ...d, objective: 'TRAFFIC' }, 'adv')).not.toHaveProperty('request_id');
  });
  it('knows the smallest daily budget for PKR', () => {
    expect(tiktokBudgetProblem({ ...d, budget: 500 }, 'PKR')).toMatch(/at least 1000 PKR/);
    expect(tiktokBudgetProblem({ ...d, budget: 1000 }, 'PKR')).toBeNull();
    expect(tiktokBudgetProblem({ ...d, budget: 500, cbo: true }, 'PKR')).toBeNull();
    expect(tiktokBudgetProblem({ ...d, budget: 5 }, 'USD')).toBeNull();
  });
  it('a copy never starts in the past', () => {
    const now = Date.UTC(2026, 11, 29, 10);
    expect(freshSchedule({ schedule_type: 'SCHEDULE_FROM_NOW', schedule_start_time: '2026-07-22 00:00:00' }, now)).toEqual({ schedule_start_time: '2026-12-29 10:10:00' });
    expect(freshSchedule({ schedule_type: 'SCHEDULE_START_END', schedule_start_time: '2027-01-05 00:00:00', schedule_end_time: '2027-02-01 00:00:00' }, now)).toEqual({});
    expect(freshSchedule({ schedule_type: 'SCHEDULE_START_END', schedule_start_time: '2026-07-01 00:00:00', schedule_end_time: '2026-08-01 00:00:00' }, now)).toMatchObject({ schedule_type: 'SCHEDULE_FROM_NOW', schedule_end_time: undefined });
  });
  it('40001 is a missing permission, not a dead token; dynamic daily is a daily budget', () => {
    expect(ttError(40001, 'no')).toMatchObject({ kind: 'permission' });
    expect(ttError(40105)).toMatchObject({ kind: 'token' });
    expect(ttDaily('BUDGET_MODE_DYNAMIC_DAILY_BUDGET')).toBe(true);
    expect(ttDaily('BUDGET_MODE_TOTAL')).toBe(false);
  });
  it('adds UTMs with TikTok macros', () => {
    expect(withTikTokUtm('https://shop.example/p')).toContain('utm_campaign=__CAMPAIGN_ID__');
  });
});
