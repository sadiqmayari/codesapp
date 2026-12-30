import { classicAdBody, draftOf, isTikTokSales, isTikTokWeb, noEmoji, sentVideos, smartAdBody, TikTokAdPlan, tiktokRunProblems, TikTokRunInput, ttAdState, ttPostTime, ttText } from './tiktok-posts';
import { tiktokAdgroupBody, tiktokCampaignBody } from '../platforms/tiktok/tiktok.writer';

const base: TikTokRunInput = { accountId: 1, items: [{ postId: 1, url: 'https://shop.pk/a' }], mode: 'campaign', name: 'Jan 🎉', goal: 'sales', pixelId: '9', budget: 2000, locationId: '1168579' };

describe('reading TikTok posts', () => {
  it('takes the date from the post id', () => {
    const id = (BigInt(Date.UTC(2026, 11, 20) / 1000) << BigInt(32)) + BigInt(12345);
    expect(ttPostTime(String(id), Date.UTC(2026, 11, 30))?.toISOString()).toBe('2026-12-20T00:00:00.000Z');
    expect(ttPostTime('123')).toBeNull();
    expect(ttPostTime('99999999999999999999')).toBeNull();
  });
  it('an ad is live only when everything above it is on too', () => {
    expect(ttAdState('AD_STATUS_DELIVERY_OK', 'ENABLE')).toBe('live');
    expect(ttAdState('AD_STATUS_CAMPAIGN_DISABLE', 'ENABLE')).toBe('off');
    expect(ttAdState('AD_STATUS_ADGROUP_DISABLE', 'ENABLE')).toBe('off');
    expect(ttAdState('AD_STATUS_AUDIT', 'DISABLE')).toBe('off');
    expect(ttAdState('AD_STATUS_AUDIT', 'ENABLE')).toBe('review');
    expect(ttAdState('AD_STATUS_ADGROUP_AUDIT_DENY', 'ENABLE')).toBe('rejected');
    expect(ttAdState('AD_STATUS_AUDIT_DENY', 'DISABLE')).toBe('rejected');
    expect(ttAdState('AD_STATUS_PARTIAL_AUDIT_DELIVERY_OK', 'ENABLE')).toBe('live');
    expect(ttAdState('AD_STATUS_DONE', 'ENABLE')).toBe('ended');
    expect(ttAdState(null, null)).toBe('off');
  });
});

describe('texts', () => {
  it('drops emoji, keeps words, digits and Urdu', () => {
    expect(noEmoji('New bar 🍫 20g ❤️ ab ٹھیک 1️⃣')).toBe('New bar 20g ab ٹھیک 1');
  });
  it('cuts between words at 100 characters', () => {
    const t = ttText('word '.repeat(40));
    expect(t.length).toBeLessThanOrEqual(100);
    expect(t.endsWith('word')).toBe(true);
    expect(ttText('x'.repeat(150))).toHaveLength(100);
    expect(ttText(null)).toBe('');
  });
});

describe('checks', () => {
  it('a good request passes', () => {
    expect(tiktokRunProblems(base, 'PKR')).toEqual([]);
    expect(tiktokRunProblems({ ...base, mode: 'existing', adsetId: '5' }, 'PKR')).toEqual([]);
  });
  it('says what is missing', () => {
    expect(tiktokRunProblems({ ...base, budget: 500 }, 'PKR')).toEqual(['TikTok needs a daily budget of at least 1000 PKR.']);
    expect(tiktokRunProblems({ ...base, budget: 500 }, 'USD')).toEqual([]);
    expect(tiktokRunProblems({ ...base, pixelId: null }, 'PKR')).toHaveLength(1);
    expect(tiktokRunProblems({ ...base, goal: 'traffic', pixelId: null }, 'PKR')).toEqual([]);
    expect(tiktokRunProblems({ ...base, mode: 'existing' }, 'PKR')).toEqual(['Pick an ad group.']);
    expect(tiktokRunProblems({ ...base, items: [{ postId: 1, url: 'https://a.pk', text: 'hi 🎉' }] }, 'PKR')).toHaveLength(1);
    expect(tiktokRunProblems({ ...base, items: [{ postId: 1, url: 'https://a.pk', text: 'y'.repeat(101) }] }, 'PKR')).toHaveLength(1);
  });
  it('knows website campaigns', () => {
    expect(isTikTokSales('WEB_CONVERSIONS SMART_PERFORMANCE_CAMPAIGN')).toBe(true);
    expect(isTikTokWeb('TRAFFIC')).toBe(true);
    expect(isTikTokWeb('PRODUCT_SALES')).toBe(false);
    expect(isTikTokWeb(null)).toBe(false);
  });
});

describe('what is sent to TikTok', () => {
  const identity = { id: 'i', type: 'BC_AUTH_TT', bcId: 'b' };
  const own: TikTokAdPlan = { name: 'A', url: 'https://a.pk', identity, itemId: '77' };
  const sent: TikTokAdPlan = { name: 'A', url: 'https://a.pk', identity: { id: 'i', type: 'TT_USER', bcId: null }, video: { id: 'v', coverId: 'c', text: 'hello' } };
  const info = (b: Record<string, unknown>) => (b.creative_list as Array<{ creative_info: Record<string, unknown> }>)[0].creative_info;
  it('everything is made switched off', () => {
    expect(tiktokCampaignBody(draftOf(base), '1')).toMatchObject({ operation_status: 'DISABLE', campaign_name: 'Jan' });
    expect(tiktokAdgroupBody(draftOf(base), '1', 'c', new Date().toISOString())).toMatchObject({ operation_status: 'DISABLE', budget: 2000, pixel_id: '9' });
    expect(smartAdBody('1', 'g', own, 'cta').operation_status).toBe('DISABLE');
    expect((classicAdBody('1', 'g', own, null).creatives as Array<Record<string, unknown>>)[0].operation_status).toBe('DISABLE');
  });
  it('a TikTok post runs as itself: no text, cover or video goes with it', () => {
    const b = smartAdBody('1', 'g', own, 'cta');
    expect(info(b)).toEqual({ ad_format: 'SINGLE_VIDEO', identity_type: 'BC_AUTH_TT', identity_id: 'i', identity_authorized_bc_id: 'b', tiktok_item_id: '77' });
    expect(b).not.toHaveProperty('ad_text_list');
    expect(b.ad_configuration).toEqual({ call_to_action_id: 'cta' });
  });
  it('a sent video never shows on the public profile', () => {
    const b = smartAdBody('1', 'g', sent, 'cta');
    expect(b.ad_configuration).toMatchObject({ dark_post_status: 'ON' });
    expect(info(b)).not.toHaveProperty('tiktok_item_id');
    expect(info(b)).not.toHaveProperty('identity_authorized_bc_id');
    expect(classicAdBody('1', 'g', sent, null).creatives).toEqual([expect.objectContaining({ dark_post_status: 'ON', video_id: 'v', image_ids: ['c'], ad_text: 'hello', call_to_action: 'SHOP_NOW' })]);
  });
  it('remembers sent videos per ad account', () => {
    expect(sentVideos({ 7: 'v1', 8: 3 })).toEqual({ 7: 'v1' });
    expect(sentVideos(null)).toEqual({});
  });
});
