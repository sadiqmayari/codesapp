import { lookIndex, lookOf, NO_LOOK } from './looks';

const pic = (f: (x: number, y: number) => number) => Array.from({ length: 72 }, (_, i) => f(i % 9, Math.floor(i / 9)));

describe('looks', () => {
  it('gives 16 hex characters for a real picture and nothing for a flat one', () => {
    expect(lookOf(pic((x, y) => (x * 37 + y * 53) % 255))).toMatch(/^[0-9a-f]{16}$/);
    expect(lookOf(pic(() => 0))).toBe(NO_LOOK);
    expect(lookOf(pic((_, y) => (y < 4 ? 255 : 120)))).toBe(NO_LOOK);
    expect(lookOf([1, 2])).toBe(NO_LOOK);
  });

  it('links the same picture, a few bits apart, on every app it was posted to', () => {
    const find = lookIndex([
      { external_id: 'ig', look: 'ffff0000ffff0000' },
      { external_id: 'tt', look: 'ffff0000ffff000f' },
      { external_id: 'far', look: 'ffff0000ffff01ff' },
      { external_id: 'flat', look: NO_LOOK },
      { external_id: 'new', look: null },
    ]);
    expect(find('ffff0000ffff0000')).toEqual(['ig', 'tt']);
    expect(find('0000ffff0000ffff')).toEqual([]);
    expect(find(NO_LOOK)).toEqual([]);
    expect(find(null)).toEqual([]);
  });
});
