import { AppPost, sameVideos } from './same-video';

const at = (m: number) => new Date(Date.UTC(2026, 11, 1) + m * 60_000);
const post = (id: string, source: string, caption: string | null, minutes: number, look: string | null = null, video = true): AppPost => ({ id, source, caption, postedAt: at(minutes), look, video });
const group = (posts: AppPost[]) => Object.fromEntries(sameVideos(posts));

describe('sameVideos', () => {
  it('puts one video on four apps on one card, shown as the Instagram post', () => {
    expect(group([
      post('yt', 'youtube', 'Why Nauman Ijaz trusts our formula', 0),
      post('ig', 'instagram', 'Why Nauman Ijaz trusts our formula!\nLong text\n#one', 40),
      post('fb', 'facebook', 'Why Nauman Ijaz trusts our formula!\nLong text\n#one', 41),
      post('tt', 'tiktok', 'Why Nauman Ijaz trusts our formula! Long text', 90),
    ])).toEqual({ yt: 'ig', ig: 'ig', fb: 'ig', tt: 'ig' });
  });

  it('does not guess when the same words were used twice', () => {
    expect(group([post('a', 'instagram', 'Real reviews, real people.', 0), post('b', 'instagram', 'Real reviews, real people.', 60), post('t', 'tiktok', 'Real reviews, real people.', 200)])).toEqual({});
  });

  it('lets the picture, or posting together, settle repeated words', () => {
    const l = 'ffff0000ffff0000';
    expect(group([post('a', 'instagram', 'Real reviews, real people.', 0), post('b', 'instagram', 'Real reviews, real people.', 60, l), post('t', 'tiktok', 'Real reviews, real people.', 200, l)])).toEqual({ b: 'b', t: 'b' });
    expect(group([post('a', 'instagram', 'Real reviews, real people.', 0), post('b', 'instagram', 'Real reviews, real people.', 60), post('t', 'tiktok', 'Real reviews, real people.', 61)])).toEqual({ b: 'b', t: 'b' });
  });

  it('keeps parts, photos, other weeks and wordless posts apart', () => {
    expect(group([post('a', 'instagram', 'Meets hidden talent\nPart 2', 0), post('t', 'tiktok', 'Meets hidden talent\nPart 8', 1)])).toEqual({});
    expect(group([post('a', 'instagram', 'New bars are here', 0, null, false), post('t', 'tiktok', 'New bars are here', 1)])).toEqual({});
    expect(group([post('a', 'instagram', 'New bars are here', 0), post('t', 'tiktok', 'New bars are here', 60 * 24 * 7)])).toEqual({});
    expect(group([post('a', 'instagram', null, 0), post('t', 'tiktok', null, 1)])).toEqual({});
    expect(group([post('a', 'instagram', 'Sale', 0), post('t', 'tiktok', 'Sale ends tonight, last call', 1)])).toEqual({});
  });
});
