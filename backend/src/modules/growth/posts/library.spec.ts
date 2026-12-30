import { embedUrl, facebookKind, labelOf, madeHere, previewSrc, resolveLists, suggestLabel, trackOf, twinsOf } from './library';

const lists = resolveLists({ categories: [{ name: 'Protein Bars', words: ['crunch'] }, { name: 'Granola Bars' }, { name: 'Granola/Cereal' }, { name: 'protein bars' }, { name: '  ' }] });
const C = lists.categories;

describe('labels', () => {
  it('cleans the lists: no blanks, no doubles, an id each', () => {
    expect(C.map((c) => c.name)).toEqual(['Protein Bars', 'Granola Bars', 'Granola/Cereal']);
    expect(new Set(C.map((c) => c.id)).size).toBe(3);
    expect(resolveLists(null)).toEqual({ categories: [], types: [] });
  });
  it('keeps an id when the name changes, and never hands out "none"', () => {
    expect(resolveLists({ types: [{ id: 'single-bar', name: 'One bar' }, { name: 'None' }] }).types.map((t) => t.id)).toEqual(['single-bar', 'none-2']);
  });
  it('two names that shorten to the same id still differ', () => {
    const ids = resolveLists({ types: [{ name: 'چاکلیٹ' }, { name: 'بادام' }] }).types.map((t) => t.id);
    expect(new Set(ids).size).toBe(2);
  });
  it('reads the caption: plurals, hashtags, helper words, most specific first', () => {
    expect(suggestLabel('Our new granola bar is here', C)).toBe('granola-bars');
    expect(suggestLabel('Snack time #ProteinBars', C)).toBe('protein-bars');
    expect(suggestLabel('Peanut butter CRUNCH!', C)).toBe('protein-bars');
    expect(suggestLabel('Hello Lahore', C)).toBeNull();
    expect(suggestLabel(null, C)).toBeNull();
  });
  it('a person beats the caption; a deleted label falls back to it', () => {
    expect(labelOf('granola-bars', 'protein bars', C)).toEqual({ id: 'granola-bars', by: 'person' });
    expect(labelOf('none', 'protein bars', C)).toEqual({ id: null, by: 'person' });
    expect(labelOf('gone', 'protein bars', C)).toEqual({ id: 'protein-bars', by: 'caption' });
    expect(labelOf(null, 'hi', C)).toEqual({ id: null, by: null });
  });
});

describe('tracker status', () => {
  it('maps every ad state', () => {
    expect(trackOf('none', false, 1)).toBe('none');
    expect(trackOf('live', true, 1)).toBe('live');
    expect(trackOf('review', false, 1)).toBe('pending');
    expect(trackOf('rejected', false, 1)).toBe('error');
    expect(trackOf('ended', true, 1)).toBe('ended');
  });
  it('a switched-off ad: pending until it has run', () => {
    expect(trackOf('off', false, 5)).toBe('pending');
    expect(trackOf('off', true, 5)).toBe('ended');
    expect(trackOf('off', false, 200)).toBe('ended');
  });
});

describe('the same post on both apps', () => {
  const at = (h: number) => new Date(Date.UTC(2026, 11, 1, h));
  it('pairs by words and time, once each', () => {
    const ig = [{ id: 'i1', caption: 'New bar, 20g!', postedAt: at(1) }, { id: 'i2', caption: 'New bar 20g', postedAt: at(20) }];
    const fb = [{ id: 'f1', caption: 'new bar 20g', postedAt: at(2) }, { id: 'f2', caption: 'New bar, 20g', postedAt: at(21) }, { id: 'f3', caption: 'Only here', postedAt: at(2) }];
    expect([...twinsOf(fb, ig)]).toEqual([['f1', 'i1'], ['f2', 'i2']]);
  });
  it('without words only the same few minutes count', () => {
    const ig = [{ id: 'i', caption: null, postedAt: at(1) }];
    expect(twinsOf([{ id: 'f', caption: '', postedAt: new Date(at(1).getTime() + 60_000) }], ig).size).toBe(1);
    expect(twinsOf([{ id: 'f', caption: '', postedAt: at(2) }], ig).size).toBe(0);
  });
});

describe('playing', () => {
  it('knows a Facebook post’s kind', () => {
    expect(facebookKind('photo', 'https://www.facebook.com/reel/1/')).toBe('reel');
    expect(facebookKind('video', null)).toBe('video');
    expect(facebookKind('album', null)).toBe('carousel');
    expect(facebookKind(undefined, null)).toBe('photo');
  });
  it('builds the platform’s player only from its own links', () => {
    expect(embedUrl('instagram', 'https://www.instagram.com/shop/reel/Ab_1/?x=1')).toBe('https://www.instagram.com/reel/Ab_1/embed');
    expect(embedUrl('facebook', 'https://www.facebook.com/reel/1')).toContain('href=https%3A%2F%2Fwww.facebook.com%2Freel%2F1');
    expect(embedUrl('facebook', 'https://evil.test/www.facebook.com/')).toBeNull();
    expect(embedUrl('instagram', null)).toBeNull();
  });
  it('takes only Meta’s own preview address', () => {
    expect(previewSrc('<iframe src="https://www.facebook.com/ads/api/preview_iframe.php?d=1&amp;t=2" width="1"></iframe>')).toBe('https://www.facebook.com/ads/api/preview_iframe.php?d=1&t=2');
    expect(previewSrc('<iframe src="https://evil.test/"></iframe>')).toBeNull();
    expect(previewSrc(undefined)).toBeNull();
  });
});

describe('madeHere: new things that still have to be switched on', () => {
  const ad = (external_id: string, set: string, post: string | null = null) => ({ external_id, parent_external_id: set, ig_media_id: post });
  it('knows every ad of a new campaign, whatever number the platform gives it', () => {
    const m = madeHere([{ campaignId: 'c1', adsetId: 's1', posts: ['p1'] }]);
    expect(m.has('c1') && m.has('s1')).toBe(true);
    expect(m.hasAd(ad('another-number', 's1'))).toBe(true);
    expect(m.hasAd(ad('x', 's2'))).toBe(false);
  });
  it('knows every ad of a new ad set in a running campaign', () => {
    expect(madeHere([{ inCampaign: 'c1', inAdset: 's9', adsetId: 's9', newIds: ['s9'], posts: ['p1'] }]).hasAd(ad('x', 's9'))).toBe(true);
  });
  it('shows only its own ad in an ad set that already ran', () => {
    for (const log of [{ inCampaign: 'c1', inAdset: 's1', adsetId: 's1', newIds: ['a1'], posts: ['p1'] }, { inCampaign: 'c1', inAdset: 's1', newIds: ['a1'], posts: ['p1'] }]) {
      const m = madeHere([log]);
      expect(m.hasAd(ad('a1', 's1'))).toBe(true);
      expect(m.hasAd(ad('other-number', 's1', 'p1'))).toBe(true);
      expect(m.hasAd(ad('old-paused-ad', 's1', 'p7'))).toBe(false);
    }
  });
});
