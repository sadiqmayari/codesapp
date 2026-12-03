import { linkedinAuthor, linkedinPostBody } from './channels/linkedin.publisher';
import { tiktokPhotoBody } from './channels/tiktok.publisher';
import { cardFromChoice } from './studio-writer.service';
import type { StudioFact } from './studio-data.service';

const fact = (key: string, value: number, unit: StudioFact['unit'] = '%'): StudioFact => ({
  key, label: key, value, unit, text: `${key} is ${value}`, group: 'delivery', tenants: 5, sample: 900,
});
const owner = { name: 'Sadiq', role: 'Founder' };

describe('channel payloads', () => {
  it('builds LinkedIn authors and bodies', () => {
    expect(linkedinAuthor({ channel: 'linkedin_page', externalId: '123' })).toBe('urn:li:organization:123');
    expect(linkedinAuthor({ channel: 'linkedin_profile', externalId: 'urn:li:person:ab' })).toBe('urn:li:person:ab');
    const b = linkedinPostBody('urn:li:person:ab', 'Hi (there) #codes', 'urn:li:image:1', 'alt');
    expect(b.commentary).toContain('\\(there\\)');
    expect(b.commentary).toContain('{hashtag|\\#|codes}');
    expect(b.content?.media.id).toBe('urn:li:image:1');
    expect(linkedinPostBody('a', 'x', null, '').content).toBeUndefined();
  });

  it('builds TikTok photo bodies per mode', () => {
    const inbox = tiktokPhotoBody('inbox', 't'.repeat(120), 'desc', 'https://x/y.jpg', null);
    expect(inbox.post_mode).toBe('MEDIA_UPLOAD');
    expect((inbox.post_info.title as string).length).toBe(90);
    expect(inbox.post_info.privacy_level).toBeUndefined();
    const direct = tiktokPhotoBody('direct', 't', 'd', 'u', 'PUBLIC_TO_EVERYONE');
    expect(direct.post_mode).toBe('DIRECT_POST');
    expect(direct.post_info.privacy_level).toBe('PUBLIC_TO_EVERYONE');
  });
});

describe('cardFromChoice — numbers only from facts', () => {
  const facts = [fact('a', 84.4), fact('b', 71), fact('c', 9800, 'count')];
  it('stat uses the fact value, not the model text', () => {
    const c = cardFromChoice({ template: 'stat', big_fact: 'a', headline: 'H' }, facts, null, owner, 'data');
    expect(c).toMatchObject({ template: 'stat', big: '84%', headline: 'H' });
  });
  it('bars need two percentage facts else falls back', () => {
    const bars = cardFromChoice({ template: 'bars', bar_facts: ['a', 'b', 'zzz'] }, facts, null, owner, 'data');
    expect(bars.rows?.map((r) => r.display)).toEqual(['84%', '71%']);
    const fb = cardFromChoice({ template: 'bars', bar_facts: ['a'] }, facts, null, owner, 'data');
    expect(fb.template).toBe('stat');
  });
  it('unknown fact key falls back; quote uses the saying', () => {
    expect(cardFromChoice({ template: 'stat', big_fact: 'nope' }, facts, null, owner, 'data').big).toBe('84%');
    const q = cardFromChoice({ template: 'quote' }, [], { text: 'Sell less, deliver more.' }, owner, 'story');
    expect(q).toMatchObject({ template: 'quote', quote: 'Sell less, deliver more.', author: 'Sadiq' });
  });
  it('product posts default to a mockup', () => {
    expect(cardFromChoice(undefined, facts, null, owner, 'product')).toMatchObject({ template: 'mockup', mockup: 'inbox' });
  });
});
