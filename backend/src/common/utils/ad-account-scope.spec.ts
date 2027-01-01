import { adAccountScope, adAccountScopeSql } from './ad-account-scope';

describe('ad account scope', () => {
  const linked = [{ id: 1, store_id: 10 }, { id: 2, store_id: 20 }];

  it('no store picked: every account, not marked as shared', () => {
    expect(adAccountScope(linked, undefined)).toEqual({ ids: null, shared: false });
    expect(adAccountScopeSql(adAccountScope(linked, null))).toBe('');
  });

  it('nothing linked: every account counts for every store, and says so', () => {
    expect(adAccountScope([{ id: 1, store_id: null }], 10)).toEqual({ ids: null, shared: true });
    expect(adAccountScope([], 10)).toEqual({ ids: null, shared: false });
  });

  it('linked: only the store its own accounts', () => {
    expect(adAccountScope(linked, 10)).toEqual({ ids: [1], shared: false });
    expect(adAccountScopeSql(adAccountScope(linked, 10))).toBe(' AND account_id IN (1)');
  });

  it('a mix: own accounts plus the unlinked ones, marked as shared', () => {
    const s = adAccountScope([...linked, { id: 3n, store_id: null }], 20);
    expect(s).toEqual({ ids: [2, 3], shared: true });
  });

  it('a store with no account of its own matches nothing', () => {
    expect(adAccountScopeSql(adAccountScope(linked, 30))).toBe(' AND 1 = 0');
  });
});
