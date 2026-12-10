import { resolveSettings, resolveBrand, DEFAULT_SETTINGS } from './gl-settings';
import { fingerprint, isRepeat, normAngle, recentAngles, lessonsForPrompt } from './memory';
import { resolveAutonomy } from './autonomy';
import {
  findPrices, checkPrices, checkPercents, checkBanned, checkPromises, checkStock, checkCompetitorMentions,
  checkBroadcast, checkAdChange, checkPostText, mergeChecks,
} from './marketing-rules';
import { scoreCreatives, buildRecipe, competitorLongRunner } from './creative-score';
import { allocate, targetCpa, creativeCall, nextBudget, stopLoss, resolveWallet } from './wallet';
import { sprintDay, pace, launchProgress, blendRate, resolveLaunch, resolveSprint } from './sprint';
import { pickFromMix, freshFacts, factShareable } from '../../common/utils/content-variety';

const now = new Date('2026-12-10T10:00:00Z');
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

describe('settings + brand', () => {
  it('defaults and clamps', () => {
    const s = resolveSettings({ enabled: true, autonomy: { ads: 'auto', crm: 'nope' }, guardrails: { maxBudgetStepPct: 99, maxDiscountPct: -3 }, postTimes: ['25:00', '08:30'] });
    expect(s.enabled).toBe(true);
    expect(s.autonomy.ads).toBe('auto');
    expect(s.autonomy.crm).toBe(DEFAULT_SETTINGS.autonomy.crm);
    expect(s.guardrails.maxBudgetStepPct).toBe(50);
    expect(s.guardrails.maxDiscountPct).toBe(0);
    expect(s.postTimes).toEqual(['08:30']);
    expect(resolveSettings(null).enabled).toBe(false);
  });
  it('brand lists, banned words lower-cased, unsafe logo dropped', () => {
    const b = resolveBrand({ bannedWords: 'Cheap, SALE', colors: ['#00463c', 'red'], logoWebPath: '/storage/../x' }, 'Sois');
    expect(b.name).toBe('Sois');
    expect(b.bannedWords).toEqual(['cheap', 'sale']);
    expect(b.colors).toEqual(['#00463c']);
    expect(b.logoWebPath).toBeNull();
    expect(b.languages).toEqual(['English']);
  });
});

describe('memory', () => {
  it('normalises angles', () => {
    expect(normAngle('Eid Restock!!')).toBe('eid-restock');
    expect(fingerprint({ kind: 'post', target: 'gid://p/1', angle: 'Eid  restock' })).toBe('post|gid://p/1|eid-restock');
  });
  it('blocks same target inside cooldown, frees after', () => {
    const h = [{ fingerprint: 'post|p1|eid-restock', status: 'done', created_at: daysAgo(4) }];
    const r = isRepeat('post|p1|styling-tip', h, now);
    expect(r.repeat).toBe(true);
    expect(r.reason).toMatch(/4 days ago/);
    expect(isRepeat('post|p1|x', [{ ...h[0], created_at: daysAgo(11) }], now).repeat).toBe(false);
  });
  it('blocks same angle on another target', () => {
    const h = [{ fingerprint: 'post|p1|eid-restock', status: 'done', created_at: daysAgo(5) }];
    expect(isRepeat('post|p2|eid-restock', h, now).repeat).toBe(true);
  });
  it('rejected or failed actions never block', () => {
    const h = [{ fingerprint: 'broadcast|seg9|-', status: 'rejected', created_at: daysAgo(1) }];
    expect(isRepeat('broadcast|seg9|-', h, now).repeat).toBe(false);
  });
  it('other kinds never collide', () => {
    const h = [{ fingerprint: 'video|p1|eid-restock', status: 'done', created_at: daysAgo(1) }];
    expect(isRepeat('post|p1|eid-restock', h, now).repeat).toBe(false);
  });
  it('recent angles newest first, unique', () => {
    const h = [
      { fingerprint: 'post|p1|a', status: 'done', created_at: daysAgo(3) },
      { fingerprint: 'post|p2|b', status: 'done', created_at: daysAgo(1) },
      { fingerprint: 'video|p3|a', status: 'done', created_at: daysAgo(2) },
    ];
    expect(recentAngles(h, ['post', 'video'])).toEqual(['b', 'a']);
  });
  it('lessons: never-do first, expired out, duplicates once', () => {
    const rows = [
      { kind: 'lesson', text: 'A', pinned: false, confidence: 90, expires_at: null },
      { kind: 'never_do', text: 'No price war', pinned: false, confidence: 50, expires_at: null },
      { kind: 'lesson', text: 'old', pinned: true, confidence: 99, expires_at: daysAgo(1) },
      { kind: 'lesson', text: 'a', pinned: false, confidence: 10, expires_at: null },
    ];
    expect(lessonsForPrompt(rows, now).map((r) => r.text)).toEqual(['No price war', 'A']);
  });
});

describe('autonomy', () => {
  it('suggest never acts, auto acts, risk always asks', () => {
    expect(resolveAutonomy('suggest', { startsSpend: true }).mode).toBe('suggest');
    expect(resolveAutonomy('auto').mode).toBe('auto');
    expect(resolveAutonomy('approve').mode).toBe('ask');
    expect(resolveAutonomy('auto', { startsSpend: true }).mode).toBe('ask');
    expect(resolveAutonomy('auto', { firstToSegment: true }).reason).toMatch(/First message/);
    expect(resolveAutonomy('auto', { usesLikeness: true }).mode).toBe('ask');
    expect(resolveAutonomy('auto', { failedChecks: true }).mode).toBe('ask');
  });
});

describe('code checks', () => {
  it('finds prices in many spellings', () => {
    expect(findPrices('Now Rs 4,499 only, was PKR 5999 and ₨1,200 or 3,999/-')).toEqual([4499, 5999, 1200, 3999]);
  });
  it('wrong price is blocked, discounts inside the limit pass', () => {
    expect(checkPrices('Only Rs 3,999', [4499], 10).ok).toBe(false);
    expect(checkPrices('Only Rs 3,999', [4499], 20).ok).toBe(true);
    expect(checkPrices('Rs 4,499', [4499], 0).ok).toBe(true);
    expect(checkPrices('no price here', [], 20).ok).toBe(true);
    expect(checkPrices('Rs 100', [], 20).problems[0]).toMatch(/no store price/);
  });
  it('percent over the limit', () => {
    expect(checkPercents('Flat 50% off', 20).ok).toBe(false);
    expect(checkPercents('Flat 15% off', 20).ok).toBe(true);
  });
  it('banned words as whole words', () => {
    expect(checkBanned('Cheap lawn', ['cheap']).ok).toBe(false);
    expect(checkBanned('Cheaper lawn', ['cheap']).ok).toBe(true);
  });
  it('promises the store does not keep', () => {
    expect(checkPromises('Free delivery all over Pakistan', { chargesDelivery: true, offersCod: true }).ok).toBe(false);
    expect(checkPromises('Delivery all over Pakistan', { chargesDelivery: true, offersCod: true }).ok).toBe(true);
    expect(checkPromises('Cash on delivery', { chargesDelivery: false, offersCod: false }).ok).toBe(false);
  });
  it('stock, competitor names, broadcast, ad change, post text', () => {
    expect(checkStock([{ title: 'Kurta', available: 0 }]).ok).toBe(false);
    expect(checkStock([{ title: 'Kurta', available: null }]).ok).toBe(true);
    expect(checkCompetitorMentions('Better than Brand Y', ['Brand Y']).ok).toBe(false);
    expect(checkBroadcast({ templateStatus: 'pending', sendable: 10, recentlyMessaged: 0 }).ok).toBe(false);
    expect(checkBroadcast({ templateStatus: 'approved', sendable: 100, recentlyMessaged: 80 }).ok).toBe(false);
    expect(checkBroadcast({ templateStatus: 'approved', sendable: 100, recentlyMessaged: 10 }).ok).toBe(true);
    expect(checkAdChange({ currentBudget: 1000, newBudget: 1300, maxStepPct: 20, dailySpendAfter: 0, maxDailySpend: 0, previewError: null }).ok).toBe(false);
    expect(checkAdChange({ currentBudget: 1000, newBudget: 1200, maxStepPct: 20, dailySpendAfter: 5000, maxDailySpend: 4000, previewError: null }).ok).toBe(false);
    expect(checkAdChange({ currentBudget: 1000, newBudget: 1200, maxStepPct: 20, dailySpendAfter: 3000, maxDailySpend: 4000, previewError: null }).ok).toBe(true);
    expect(checkPostText('x'.repeat(2300), ['instagram']).ok).toBe(false);
    expect(mergeChecks({ ok: true, problems: [] }, { ok: false, problems: ['a'] }).problems).toEqual(['a']);
  });
});

describe('creative lab', () => {
  const ads = [
    { id: '1', name: 'talking', spend: 20000, impressions: 100000, video3s: 38000, thruplay: 9000, linkClicks: 1500, orders: 20, expected: 70000, net: 80000 },
    { id: '2', name: 'slideshow', spend: 20000, impressions: 100000, video3s: 17000, thruplay: 2000, linkClicks: 600, orders: 4, expected: 10000, net: 12000 },
    { id: '3', name: 'new', spend: 500, impressions: 3000, video3s: 900, thruplay: 100, linkClicks: 30, orders: 0, expected: 0, net: 0 },
    { id: '4', name: 'mid', spend: 15000, impressions: 80000, video3s: 25000, thruplay: 5000, linkClicks: 900, orders: 8, expected: 30000, net: 33000 },
  ];
  it('ranks by sales first, judges only after min spend', () => {
    const r = scoreCreatives(ads, 2, 5000);
    expect(r[0].id).toBe('1');
    expect(r.find((a) => a.id === '1')!.verdict).toBe('winner');
    expect(r.find((a) => a.id === '2')!.verdict).toBe('loser');
    expect(r.find((a) => a.id === '3')!.verdict).toBe('testing');
    expect(r[r.length - 1].id).toBe('3');
    expect(r.find((a) => a.id === '1')!.hookRate).toBe(38);
  });
  it('recipe from tags', () => {
    const rec = buildRecipe([
      { score: 90, verdict: 'winner', tags: { format: 'talking_head', hook: 'price_first' } },
      { score: 85, verdict: 'winner', tags: { format: 'talking_head', hook: 'price_first' } },
      { score: 30, verdict: 'loser', tags: { format: 'slideshow', hook: 'none' } },
      { score: 35, verdict: 'loser', tags: { format: 'slideshow', hook: 'none' } },
    ]);
    expect(rec.map((r) => `${r.dimension}:${r.value}`)).toEqual(expect.arrayContaining(['format:talking_head', 'hook:price_first']));
  });
  it('competitor long-runner', () => {
    expect(competitorLongRunner(new Date(Date.now() - 41 * 86_400_000), new Date(), true)).toBe(true);
    expect(competitorLongRunner(new Date(Date.now() - 5 * 86_400_000), new Date(), true)).toBe(false);
  });
});

describe('wallet', () => {
  it('small budget = cheap path, ≤15% on creatives', () => {
    const a = allocate(10_000, 560);
    expect(a.cheapPath).toBe(true);
    expect(a.creatives).toBeLessThanOrEqual(1500);
    expect(a.creatives + a.ads).toBe(10_000);
    expect(a.creativeCount).toBeGreaterThanOrEqual(2);
    expect(a.dailyAdBudget).toBe(Math.round(a.ads / 7));
  });
  it('bigger budget = 10% cap, up to 5 creatives', () => {
    const a = allocate(200_000, 2200);
    expect(a.cheapPath).toBe(false);
    expect(a.creativeCount).toBe(5);
    expect(a.creatives).toBeLessThanOrEqual(20_000);
  });
  it('target CPA', () => {
    expect(targetCpa(4000, 2)).toBe(2000);
    expect(targetCpa(null, 2)).toBeNull();
  });
  it('kill / winner / learning', () => {
    expect(creativeCall({ spend: 4100, orders: 0, expectedNet: 0 }, 2000, 2).call).toBe('kill');
    expect(creativeCall({ spend: 5000, orders: 4, expectedNet: 14000 }, 2000, 2).call).toBe('winner');
    expect(creativeCall({ spend: 1000, orders: 0, expectedNet: 0 }, 2000, 2).call).toBe('learning');
    expect(creativeCall({ spend: 5000, orders: 1, expectedNet: 6000 }, 2000, 2).call).toBe('kill');
  });
  it('scales only on proof, capped by step, profit and ceiling', () => {
    const base = { current: 10_000, base: 10_000, ceilingLeft: 1e9, reinvestPct: 50, lastWeekContribution: 10_000, roas7Expected: 3, roas14Delivered: 2.5, breakEvenRoas: 2, maxStepPct: 20 };
    expect(nextBudget(base)).toMatchObject({ next: 12_000, scale: true });
    expect(nextBudget({ ...base, roas7Expected: 1.5 }).scale).toBe(false);
    expect(nextBudget({ ...base, roas14Delivered: 1.8 }).scale).toBe(false);
    expect(nextBudget({ ...base, lastWeekContribution: 2000 }).next).toBe(11_000);
    expect(nextBudget({ ...base, ceilingLeft: 10_500 }).next).toBe(10_500);
  });
  it('stop-loss', () => {
    expect(stopLoss(5000, 10_000, 1.2, 2).stop).toBe(true);
    expect(stopLoss(4000, 10_000, 1.2, 2).stop).toBe(false);
    expect(stopLoss(6000, 10_000, 2.1, 2).stop).toBe(false);
  });
  it('resolves config', () => {
    const w = resolveWallet({ budget: 10000, monthlyCeiling: 5000, mode: 'auto', currency: 'pkr' });
    expect(w.monthlyCeiling).toBe(10000);
    expect(w.mode).toBe('auto');
    expect(w.currency).toBe('PKR');
  });
});

describe('sprint + launch', () => {
  it('phases', () => {
    expect(sprintDay('2026-12-01', '2026-12-01')).toMatchObject({ day: 1, phase: 'test' });
    expect(sprintDay('2026-12-01', '2027-01-05').phase).toBe('scale');
    expect(sprintDay('2026-12-01', '2027-02-10').phase).toBe('expand');
    expect(sprintDay('2026-12-01', '2027-03-15').phase).toBe('done');
  });
  it('pace', () => {
    expect(pace(3_000_000, 1_000_000, 10, 30).status).toBe('on_track');
    expect(pace(3_000_000, 500_000, 10, 30).status).toBe('behind');
    expect(pace(0, 1, 1, 30).status).toBe('no_target');
  });
  it('launch progress unlocks stage by stage', () => {
    const p = launchProgress({ intake: 'x', market_scan: 'x', positioning: 'x', brand_kit: 'x', store_connected: 'x' });
    expect(p.current).toBe('store');
    expect(p.stages[0].complete).toBe(4);
    expect(launchProgress({}).current).toBe('foundation');
  });
  it('blend benchmark with own data', () => {
    expect(blendRate(0.7, null, 0)).toBe(0.7);
    expect(blendRate(0.7, 0.9, 30)).toBeCloseTo(0.8);
    expect(blendRate(null, 0.9, 5)).toBe(0.9);
  });
  it('resolvers', () => {
    expect(resolveLaunch({ enabled: true, done: { intake: '2026-12-01', bad: 3 } }).done).toEqual({ intake: '2026-12-01' });
    expect(resolveSprint({ enabled: true, startDate: 'nope', monthlyTarget: '500000' })).toMatchObject({ startDate: null, monthlyTarget: 500000 });
  });
});

describe('shared content variety', () => {
  it('never 3 in a row', () => {
    const keys = ['a', 'b'] as const;
    expect(pickFromMix(keys, { a: 90, b: 10 }, ['a', 'a'], 0.01)).toBe('b');
  });
  it('fresh facts skip recent families', () => {
    const f = freshFacts([{ key: 'chats_peak' }, { key: 'chats_total' }, { key: 'city_rto' }, { key: 'courier_x' }, { key: 'cod_share' }], [['chats_peak']]);
    expect(f.map((x) => x.key)).toEqual(['city_rto', 'courier_x', 'cod_share']);
    expect(factShareable(3, 200)).toBe(true);
  });
});
