import { PnlMemo } from './pnl-memo';
import { checksum, costFingerprint, payrollFingerprint } from './pnl-fingerprint';

const store = () => {
  const m = new Map<string, unknown>();
  return { get: <T>(k: string) => m.get(k) as T | undefined, set: <T>(k: string, v: T) => void m.set(k, v) };
};

describe('PnlMemo', () => {
  it('shares one calculation between callers and then serves the saved value', async () => {
    const memo = new PnlMemo(store());
    let runs = 0;
    const fn = async () => { runs++; await new Promise((r) => setTimeout(r, 5)); return runs; };
    expect(await Promise.all([memo.get('a', 60, fn), memo.get('a', 60, fn)])).toEqual([1, 1]);
    expect(await memo.get('a', 60, fn)).toBe(1);
    expect(await memo.get('b', 60, fn)).toBe(2);
  });

  it('does not save a failure', async () => {
    const memo = new PnlMemo(store());
    await expect(memo.get('a', 60, async () => { throw new Error('x'); })).rejects.toThrow('x');
    expect(await memo.get('a', 60, async () => 7)).toBe(7);
  });
});

describe('fingerprints', () => {
  it('has one value for every placeholder', () => {
    for (const q of [costFingerprint(3), payrollFingerprint(3, '2026-12', '2026-12-01', '2026-12-31')]) {
      expect(q.sql.split('?').length - 1).toBe(q.args.length);
    }
  });
  it('keeps NULL apart from an empty value', () => {
    expect(checksum(['a'])).toContain("IFNULL(a, '~')");
  });
});
