import { classify, credit, mergeLandingSite, MODELS, onePerOrder, RawTouch, Touch } from './attribution';
import { fitResponse, forecastSeries } from './forecast-math';

const t = (iso: string, channel: Touch['channel'], campaignId: string | null = null): Touch => ({
  occurredAt: new Date(iso),
  channel,
  platform: channel === 'meta_ads' || channel === 'whatsapp_ctwa' ? 'meta' : null,
  clickIdType: null,
  campaignId,
  adsetId: null,
  adId: null,
});

describe('classify', () => {
  it('detects paid Meta from utm_source + campaign', () => {
    expect(classify({ occurredAt: new Date(), source: 'shopify_journey', utmSource: 'facebook', utmCampaign: 'Sale' }).channel).toBe('meta_ads');
  });
  it('detects Google from gclid even without UTMs', () => {
    expect(classify({ occurredAt: new Date(), source: 'landing_site', landingPage: '/p/x?gclid=abc' }).channel).toBe('google_ads');
  });
  it('treats a bare fbclid as organic social', () => {
    expect(classify({ occurredAt: new Date(), source: 'landing_site', landingPage: '/?fbclid=1' }).channel).toBe('organic_social');
  });
  it('CTWA is WhatsApp ads on Meta', () => {
    expect(classify({ occurredAt: new Date(), source: 'ctwa', adRef: '123' })).toMatchObject({ channel: 'whatsapp_ctwa', platform: 'meta' });
  });
  it('falls back to direct', () => {
    expect(classify({ occurredAt: new Date(), source: 'shopify_journey' }).channel).toBe('direct');
  });
});

describe('referrers that are not referrals', () => {
  const visit = (referrer: string, extra: Partial<RawTouch> = {}) =>
    classify({ occurredAt: new Date(), source: 'shopify_journey', landingPage: 'https://www.shop.com/', referrer, ...extra }).channel;
  it('treats the store itself and Shopify placeholder texts as direct', () => {
    expect(visit('https://www.shop.com/checkouts/cn/abc')).toBe('direct');
    expect(visit('https://shop.com/')).toBe('direct');
    expect(visit('direct')).toBe('direct');
    expect(visit('an unknown source')).toBe('direct');
  });
  it('keeps real referrals and tagged visits', () => {
    expect(visit('https://blog.example.com/post')).toBe('referral');
    expect(visit('an unknown source', { utmSource: 'Others' })).toBe('referral');
    expect(visit('https://www.google.com/')).toBe('organic_search');
  });
});

describe('mergeLandingSite', () => {
  const at = new Date('2026-12-10T12:00:00Z');
  const v = (iso: string, page: string, extra: Partial<RawTouch> = {}): RawTouch => ({
    occurredAt: new Date(iso), source: 'shopify_journey', landingPage: `https://www.shop.com${page}`, ...extra,
  });
  it('puts a lost gclid back on the latest visit to that page', () => {
    const out = mergeLandingSite(
      [v('2026-12-01T00:00:00Z', '/a'), v('2026-12-09T00:00:00Z', '/a', { referrer: 'https://www.google.com/' }), v('2026-12-10T00:00:00Z', '/b')],
      '/a?gad_source=1&gad_campaignid=777&gclid=x', at);
    expect(out).toHaveLength(3);
    expect(classify(out[0]).channel).toBe('direct');
    expect(classify(out[1])).toMatchObject({ channel: 'google_ads', platform: 'google' });
    expect(out[1].campaignRef).toBe('777');
  });
  it('adds a paid click with no matching visit, but never a bare fbclid', () => {
    const visits = [v('2026-12-01T00:00:00Z', '/a')];
    expect(classify(mergeLandingSite(visits, '/z?ttclid=x', at)[1]).channel).toBe('tiktok_ads');
    expect(mergeLandingSite(visits, '/z?fbclid=x', at)).toEqual(visits);
  });
  it('leaves a visit tagged with another campaign alone', () => {
    const visits = [v('2026-12-01T00:00:00Z', '/a', { utmSource: 'ig', utmCampaign: 'One' })];
    expect(mergeLandingSite(visits, '/a?utm_source=tiktok&utm_campaign=Two&ttclid=x', at)).toEqual(visits);
  });
  it('changes nothing without a query string', () => {
    const visits = [v('2026-12-01T00:00:00Z', '/a')];
    expect(mergeLandingSite(visits, '/a', at)).toBe(visits);
    expect(mergeLandingSite(visits, null, at)).toBe(visits);
  });
});

it('an order joined to several confirmation messages counts once', () => {
  expect(onePerOrder([{ gid: 'a', m: 1 }, { gid: 'b', m: 1 }, { gid: 'a', m: 2 }]).map((r) => r.gid)).toEqual(['a', 'b']);
});

describe('credit', () => {
  const order = new Date('2026-11-10T12:00:00Z');
  const touches = [
    t('2026-11-01T10:00:00Z', 'meta_ads', 'A'),
    t('2026-11-05T10:00:00Z', 'organic_social'),
    t('2026-11-10T11:00:00Z', 'direct'),
  ];

  it('every model sums to exactly 1', () => {
    for (const m of MODELS) {
      const sum = credit(touches, order, m, 28).reduce((a, c) => a + c.credit, 0);
      expect(Math.round(sum * 10_000)).toBe(10_000);
    }
  });
  it('first click credits the first touch, last click the last', () => {
    expect(credit(touches, order, 'first', 28)).toEqual([expect.objectContaining({ channel: 'meta_ads', campaignId: 'A', credit: 1 })]);
    expect(credit(touches, order, 'last', 28)).toEqual([expect.objectContaining({ channel: 'direct', credit: 1 })]);
  });
  it('last non-direct skips direct visits', () => {
    expect(credit(touches, order, 'lnd', 28)[0].channel).toBe('organic_social');
  });
  it('position-based gives 40/20/40', () => {
    const c = credit(touches, order, 'position', 28);
    expect(c.find((x) => x.channel === 'meta_ads')?.credit).toBeCloseTo(0.4, 4);
    expect(c.find((x) => x.channel === 'organic_social')?.credit).toBeCloseTo(0.2, 4);
  });
  it('window drops old touches; no touches → unknown', () => {
    expect(credit(touches, order, 'first', 1)[0].channel).toBe('direct');
    expect(credit([], order, 'last', 28)).toEqual([expect.objectContaining({ channel: 'unknown', credit: 1 })]);
  });
  it('time decay favours recent touches', () => {
    const c = credit(touches, order, 'decay', 28);
    expect(c.find((x) => x.channel === 'direct')!.credit).toBeGreaterThan(c.find((x) => x.channel === 'meta_ads')!.credit);
  });
});

describe('forecast + response curve', () => {
  it('projects a flat series near its level', () => {
    const hist = Array.from({ length: 60 }, (_, i) => ({ date: new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10), value: 1000 }));
    const fc = forecastSeries(hist, ['2026-11-01', '2026-11-02']);
    expect(fc[0].mid).toBeGreaterThan(950);
    expect(fc[0].mid).toBeLessThan(1050);
  });
  it('fits diminishing returns with b in [0.25, 1]', () => {
    const pts: Array<[number, number]> = Array.from({ length: 30 }, (_, i) => {
      const s = 1000 + i * 200;
      return [s, 5 * Math.pow(s, 0.7)];
    });
    const f = fitResponse(pts);
    expect(f.b).toBeCloseTo(0.7, 2);
  });
});
