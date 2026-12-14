import { metaAdAccountRows, metaAdsScopes } from './meta-oauth.util';

describe('metaAdsScopes', () => {
  it('reads management + missing scopes', () => {
    expect(metaAdsScopes(['ads_read', 'ads_management', 'business_management'])).toEqual({ canRead: true, canManage: true, missing: [] });
    expect(metaAdsScopes(['ads_read'])).toEqual({ canRead: true, canManage: false, missing: ['ads_management', 'business_management'] });
    expect(metaAdsScopes(['public_profile']).canRead).toBe(false);
  });
  it('treats an unknown scope list as readable', () => {
    expect(metaAdsScopes([])).toEqual({ canRead: true, canManage: false, missing: [] });
  });
});

describe('metaAdAccountRows', () => {
  const raw = [
    { account_id: '222', name: 'Zeta', currency: 'PKR', timezone_name: 'Asia/Karachi', account_status: 1, business: { name: 'Sois' } },
    { id: 'act_111', name: 'Alpha', account_status: 2 },
    { account_id: '222', name: 'dup' },
    { account_id: 'bad' },
    { account_id: '333', name: '  ', account_status: 9 },
  ];

  it('normalises, de-dupes and sorts active first', () => {
    const rows = metaAdAccountRows(raw, new Set());
    expect(rows.map((r) => r.id)).toEqual(['333', '222', '111']);
    expect(rows[1]).toEqual({
      id: '222', name: 'Zeta', currency: 'PKR', timezone: 'Asia/Karachi', business: 'Sois', status: 'Active', active: true,
    });
    expect(rows[0].name).toBeNull();
    expect(rows[2]).toMatchObject({ status: 'Disabled', active: false });
  });

  it('keeps only accounts granted in the Facebook dialog', () => {
    expect(metaAdAccountRows(raw, new Set(['111'])).map((r) => r.id)).toEqual(['111']);
  });
});
