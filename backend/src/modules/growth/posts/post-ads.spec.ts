import { adStateOf, bestLift, isWebsiteSet, kindOf, liftOf, matchPost, PostNumbers, postState, shortcode, usualOf } from './post-math';
import { adName, campaignBody, creativeBody, firstAdsetBody, isHttpUrl, RunInput, runProblems, siblingAdsetBody, watchSpec } from './post-run';
import { normalizeRule } from '../explore/rules';

const nums = (saves: number | null, o: Partial<PostNumbers> = {}): PostNumbers => ({ saves, shares: null, reach: null, comments: null, likes: null, ...o });
const base: RunInput = { accountId: 1, items: [{ postId: 1, url: 'https://shop.pk/a' }], mode: 'campaign', name: 'Jan', goal: 'sales', pixelId: '9', budget: 2500, cta: 'SHOP_NOW' };

describe('how a post does against usual', () => {
  const posts = [10, 20, 30, 40, 1000].map((s, i) => ({ ...nums(s), postedAt: new Date(2026, 0, i + 1) }));
  it('uses the middle value, so one viral post does not move it', () => expect(usualOf(posts).saves).toBe(30));
  it('says nothing with too few posts', () => expect(usualOf(posts.slice(0, 4)).saves).toBeNull());
  it('picks the strongest metric and ignores tiny counts', () => {
    const usual = nums(30, { shares: 1, likes: 100 });
    const p = nums(90, { shares: 4, likes: 150 });
    expect(bestLift(p, liftOf(p, usual))).toEqual({ metric: 'saves', times: 3 });
  });
  it('returns null when nothing can be compared', () => expect(bestLift(nums(null), liftOf(nums(null), nums(null)))).toBeNull());
});

describe('ad state', () => {
  it('maps Meta statuses', () => {
    expect(adStateOf('ACTIVE', false)).toBe('live');
    expect(adStateOf('ACTIVE', true)).toBe('ended');
    expect(adStateOf('PENDING_REVIEW', false)).toBe('review');
    expect(adStateOf('DISAPPROVED', false)).toBe('rejected');
    expect(adStateOf('CAMPAIGN_PAUSED', false)).toBe('off');
  });
  it('a live ad wins over a rejected one', () => expect(postState(['rejected', 'live'])).toBe('live'));
  it('no ads = none', () => expect(postState([])).toBe('none'));
});

describe('matching an ad to a post', () => {
  const ids = new Set(['1', '2']);
  const links = new Map([['AbC', '2']]);
  it('source, then shown post, then link', () => {
    expect(matchPost({ source: '1', effective: '2' }, ids, links)).toBe('1');
    expect(matchPost({ source: '7', effective: '2' }, ids, links)).toBe('2');
    expect(matchPost({ effective: '8', permalink: 'https://www.instagram.com/p/AbC/' }, ids, links)).toBe('2');
    expect(matchPost({ effective: '8' }, ids, links)).toBeNull();
  });
  it('reads the code from every link form', () => {
    expect(shortcode('https://www.instagram.com/reel/X-1_y/?igsh=1')).toBe('X-1_y');
    expect(shortcode('https://www.instagram.com/shop.pk/p/Zz/')).toBe('Zz');
    expect(shortcode(null)).toBeNull();
  });
  it('kinds and website ad sets', () => {
    expect(kindOf('VIDEO', 'REELS')).toBe('reel');
    expect(kindOf('CAROUSEL_ALBUM', 'FEED')).toBe('carousel');
    expect(isWebsiteSet(null)).toBe(true);
    expect(isWebsiteSet('WHATSAPP')).toBe(false);
  });
});

describe('running a post', () => {
  it('checks each way of running', () => {
    expect(runProblems(base)).toEqual([]);
    expect(runProblems({ ...base, pixelId: null })).toHaveLength(1);
    expect(runProblems({ ...base, goal: 'traffic', pixelId: null })).toEqual([]);
    expect(runProblems({ ...base, mode: 'adset' })).toEqual(['Pick a campaign.']);
    expect(runProblems({ ...base, mode: 'existing' })).toEqual(['Pick an ad set.']);
    expect(runProblems({ ...base, items: [{ postId: 1, url: 'shop' }] })).toHaveLength(1);
    expect(runProblems({ ...base, items: [base.items[0], base.items[0]] })).toEqual(['The same post is picked twice.']);
  });
  it('rejects links that are not web links', () => {
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl('https://a.pk/x?y=1')).toBe(true);
  });
  it('everything is made switched off', () => {
    expect(campaignBody(base, 'PKR')).toMatchObject({ status: 'PAUSED', daily_budget: 250000, objective: 'OUTCOME_SALES' });
    expect(firstAdsetBody(base, 'c', 'PK').status).toBe('PAUSED');
    expect(siblingAdsetBody(base, 'c', {}, null, 'PKR', 'PK').status).toBe('PAUSED');
  });
  it('runs on Instagram and Facebook together', () => {
    const t = firstAdsetBody(base, 'c', 'PK').targeting as Record<string, unknown>;
    expect(t.publisher_platforms).toEqual(['facebook', 'instagram']);
    expect(t.targeting_automation).toEqual({ advantage_audience: 1 });
  });
  it('a chosen audience is not widened, and cities can be left out', () => {
    const t = firstAdsetBody({ ...base, audienceId: '5', excludeCities: [{ key: '77', name: 'Quetta' }] }, 'c', 'PK').targeting as Record<string, unknown>;
    expect(t.custom_audiences).toEqual([{ id: '5' }]);
    expect(t.targeting_automation).toEqual({ advantage_audience: 0 });
    expect(t.excluded_geo_locations).toEqual({ cities: [{ key: '77' }] });
  });
  it('a new ad set copies goal and pixel, not read-only fields', () => {
    const sib = { optimization_goal: 'VALUE', promoted_object: { pixel_id: '9', custom_event_type: 'PURCHASE', smart_pse_enabled: false }, bid_amount: 500, targeting: { geo_locations: { countries: ['AE'] } } };
    const shared = siblingAdsetBody(base, 'c', sib, { lifetime: false }, 'PKR', 'PK');
    expect(shared.promoted_object).toEqual({ pixel_id: '9', custom_event_type: 'PURCHASE' });
    expect(shared.daily_budget).toBeUndefined();
    expect(shared.bid_amount).toBe(500);
    expect((shared.targeting as { geo_locations: unknown }).geo_locations).toEqual({ countries: ['AE'] });
    const own = siblingAdsetBody(base, 'c', sib, null, 'PKR', 'PK');
    expect(own.daily_budget).toBe(250000);
    expect(own.bid_amount).toBeUndefined();
  });
  it('the creative points at the existing post', () => {
    const c = creativeBody({ id: 1, mediaId: '111', pageId: '222', igUserId: '333', caption: '\n Hello \nmore', url: ' https://a.pk ' }, 'SHOP_NOW');
    expect(c).toMatchObject({ object_id: '222', instagram_user_id: '333', source_instagram_media_id: '111', name: 'Hello (post)', call_to_action: { type: 'SHOP_NOW', value: { link: 'https://a.pk' } } });
    expect(c).not.toHaveProperty('object_story_spec');
  });
  it('a Facebook post runs as itself, on Instagram too when the Page has an account', () => {
    const p = { id: 1, source: 'facebook', mediaId: '222_9', pageId: '222', igUserId: '333', caption: null, url: 'https://a.pk' };
    const c = creativeBody(p, 'SHOP_NOW');
    expect(c).toMatchObject({ object_story_id: '222_9', instagram_user_id: '333', name: 'Facebook post 222_9 (post)' });
    expect(c).not.toHaveProperty('source_instagram_media_id');
    expect(creativeBody({ ...p, igUserId: '' }, 'SHOP_NOW')).not.toHaveProperty('instagram_user_id');
    expect(matchPost({ effective: '8', story: '222_9' }, new Set(['222_9']), new Map())).toBe('222_9');
  });
  it('the watch rule is a valid Growth rule for just these ads', () => {
    const r = normalizeRule(watchSpec(['11', '12']));
    expect(r.filters).toEqual([expect.objectContaining({ dim: 'ad', values: ['11', '12'] })]);
    expect(r.action).toEqual({ type: 'pause' });
  });
  it('never cuts an emoji in half', () => expect(adName({ caption: '😀'.repeat(90), mediaId: '1' })).toBe('😀'.repeat(80)));
});
