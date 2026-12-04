import {
  cleanForChannel,
  chooseImageSource,
  factShareable,
  linkedinLittleText,
  nextSlots,
  pickKind,
  pickSaying,
  rollupStatus,
  roundCount,
  stripMarkdown,
  variantProblems,
  xLength,
} from './studio-math';

describe('text', () => {
  it('strips markdown the model writes', () => {
    expect(stripMarkdown('**Bold** line\n\n\n\n# Head\nuse `code`')).toBe('Bold line\n\nHead\nuse code');
  });
  it('keeps only the allowed hashtags', () => {
    const t = cleanForChannel('linkedin_page', 'Hi there\n\n#a #b #c #d #e');
    expect(t).toBe('Hi there\n\n#a #b #c d e');
  });
  it('fits X to 280 counted the X way', () => {
    const long = 'word '.repeat(80);
    const t = cleanForChannel('x', long);
    expect(xLength(t)).toBeLessThanOrEqual(280);
    expect(t.endsWith('…')).toBe(true);
  });
  it('counts URLs as 23 and emoji as 2', () => {
    expect(xLength('see https://apps.codentra.pk/a/very/long/path')).toBe(4 + 23);
    expect(xLength('🚀')).toBe(2);
  });
  it('flags missing image on Instagram', () => {
    expect(variantProblems('instagram', 'hello', false)).toContain('Instagram needs an image');
    expect(variantProblems('facebook', 'hello', false)).toEqual([]);
  });
});

describe('linkedinLittleText', () => {
  it('escapes reserved characters and keeps hashtags', () => {
    expect(linkedinLittleText('Pay (COD) at 50% @ store #ecommerce')).toBe(
      'Pay \\(COD\\) at 50% \\@ store {hashtag|\\#|ecommerce}',
    );
  });
  it('escapes underscores and brackets', () => {
    expect(linkedinLittleText('a_b [x] <y> ~z~ *q*')).toBe('a\\_b \\[x\\] \\<y\\> \\~z\\~ \\*q\\*');
  });
});

describe('nextSlots', () => {
  const slots = [
    { id: 'a', days: [2, 4], time: '09:00', channels: ['linkedin_page' as const] },
    { id: 'b', days: [1, 3], time: '18:00', channels: ['linkedin_profile' as const] },
  ];
  it('returns Pakistan-time instants after now, soonest first', () => {
    // Tue 1 Dec 2026 10:00 PKT = 05:00Z (Tue 09:00 already passed)
    const now = new Date('2026-12-01T05:00:00Z');
    const out = nextSlots(slots, now, 3);
    expect(out[0]).toEqual({ slotId: 'b', at: new Date('2026-12-02T13:00:00Z'), channels: ['linkedin_profile'] });
    expect(out[1].slotId).toBe('a');
    expect(out[1].at.toISOString()).toBe('2026-12-03T04:00:00.000Z');
    expect(out.every((s) => s.at > now)).toBe(true);
  });
  it('skips a slot already past today', () => {
    const now = new Date('2026-12-01T14:00:00Z'); // Tue 19:00 PKT
    expect(nextSlots(slots, now, 0).length).toBe(0);
  });
});

describe('pickKind', () => {
  const mix = { market: 45, data: 30, product: 15, story: 10 };
  it('never three in a row', () => {
    for (let r = 0; r < 1; r += 0.05) expect(pickKind(mix, ['market', 'market'], r)).not.toBe('market');
  });
  it('is deterministic for a given rand', () => {
    expect(pickKind(mix, [], 0)).toBe('market');
    expect(pickKind(mix, [], 0.999)).toBe('story');
  });
});

describe('pickSaying', () => {
  const s = [
    { id: 1, used_count: 2, last_used_at: new Date('2026-11-01') },
    { id: 2, used_count: 0, last_used_at: null },
    { id: 3, used_count: 0, last_used_at: new Date('2026-11-20') },
  ];
  it('takes the least used, never used first', () => {
    expect(pickSaying(s, [])?.id).toBe(2);
  });
  it('skips recently used ones', () => {
    expect(pickSaying(s, [2])?.id).toBe(3);
  });
  it('falls back to all when every one is recent', () => {
    expect(pickSaying(s, [1, 2, 3])?.id).toBe(2);
  });
});

describe('images, privacy, status', () => {
  it('picks cards for data, AI for market', () => {
    expect(chooseImageSource('data', 'auto', true)).toBe('card');
    expect(chooseImageSource('market', 'auto', true)).toBe('ai');
    expect(chooseImageSource('market', 'auto', false)).toBe('card');
    expect(chooseImageSource('story', 'none', true)).toBeNull();
  });
  it('shares a number only with enough stores and parcels', () => {
    expect(factShareable(3, 200)).toBe(true);
    expect(factShareable(2, 5000)).toBe(false);
    expect(factShareable(10, 150)).toBe(false);
  });
  it('rounds counts', () => {
    expect(roundCount(9813)).toBe(9800);
    expect(roundCount(54321)).toBe(54000);
    expect(roundCount(87)).toBe(87);
  });
  it('rolls up variant statuses', () => {
    expect(rollupStatus([{ enabled: true, status: 'published' }, { enabled: false, status: 'pending' }])).toBe('published');
    expect(rollupStatus([{ enabled: true, status: 'published' }, { enabled: true, status: 'failed' }])).toBe('partial');
    expect(rollupStatus([{ enabled: true, status: 'failed' }])).toBe('failed');
    expect(rollupStatus([{ enabled: true, status: 'publishing' }])).toBe('publishing');
  });
});

describe('X posts never carry a link (X bills link posts ~13×)', () => {
  const { stripXLinks, hasXLink, cleanForChannel, variantProblems } = jest.requireActual('./studio-math');
  it('detects URLs and bare domains', () => {
    expect(hasXLink('See https://apps.codentra.pk/x')).toBe(true);
    expect(hasXLink('Try codentra.pk today')).toBe(true);
    expect(hasXLink('Delivery rate rose to 82.5% in Lahore.')).toBe(false);
  });
  it('strips links and their lead-ins but keeps a normal colon', () => {
    expect(stripXLinks('COD returns hurt.\nRead more: https://codentra.pk/blog')).toBe('COD returns hurt.');
    expect(stripXLinks('Three things we saw:\n1. Fewer returns 👉 apps.codentra.pk')).toBe('Three things we saw:\n1. Fewer returns');
    expect(cleanForChannel('x', 'Big news → https://x.co/abc #ecommerce')).toBe('Big news #ecommerce');
  });
  it('blocks a hand-edited X post that has a link; other channels keep links', () => {
    expect(variantProblems('x', 'hi codentra.pk', true).join()).toMatch(/remove the link/);
    expect(cleanForChannel('linkedin_page', 'See https://codentra.pk')).toContain('https://codentra.pk');
  });
});

describe('LinkedIn API version', () => {
  const { linkedinVersionFor, olderLinkedinVersion, isLinkedinVersionError } = require('./studio-math');
  it('defaults to two months back, across a year boundary', () => {
    expect(linkedinVersionFor(new Date('2026-12-05T00:00:00Z'))).toBe('202610');
    expect(linkedinVersionFor(new Date('2027-01-15T00:00:00Z'))).toBe('202611');
  });
  it('honours a valid override only', () => {
    expect(linkedinVersionFor(new Date('2026-12-05T00:00:00Z'), '202609')).toBe('202609');
    expect(linkedinVersionFor(new Date('2026-12-05T00:00:00Z'), 'bad')).toBe('202610');
  });
  it('steps back a month', () => expect(olderLinkedinVersion('202601')).toBe('202512'));
  it('spots the retired-version answer', () => {
    expect(isLinkedinVersionError(426, '{"message":"Requested version 20251101 is not active"}')).toBe(true);
    expect(isLinkedinVersionError(400, '{"message":"Invalid author"}')).toBe(false);
  });
});

describe('freshFacts — no repeated numbers/themes', () => {
  const { freshFacts } = require('./studio-math');
  const F = ['chats_peak_hour', 'chats_inbound', 'delivery_rate', 'city_rto:lahore', 'courier_delivery:A', 'orders_cod_share'].map((key) => ({ key }));
  it('drops the theme of the last post (peak hour twice in a row)', () => {
    const out = freshFacts(F, [['chats_peak_hour', 'chats_inbound']]).map((f: { key: string }) => f.key);
    expect(out).not.toContain('chats_peak_hour');
    expect(out).not.toContain('chats_inbound');
    expect(out).toContain('delivery_rate');
  });
  it('drops exact keys used in the last 6 posts, themes only for the last 2', () => {
    const out = freshFacts(F, [['delivery_rate'], ['orders_cod_share'], ['chats_peak_hour']]).map((f: { key: string }) => f.key);
    expect(out).not.toContain('chats_peak_hour'); // key used 3 posts ago
    expect(out).toContain('chats_inbound'); // same theme, but 3 posts ago → allowed
  });
  it('tops up with the least recently used when too few are left', () => {
    const out = freshFacts(F.slice(0, 2), [['chats_peak_hour'], ['chats_inbound']], { min: 1 }).map((f: { key: string }) => f.key);
    expect(out).toEqual(['chats_inbound']); // used longest ago
  });
});
