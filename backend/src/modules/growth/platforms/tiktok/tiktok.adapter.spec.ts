import { ttError, ttInsightRow, ttStatus, ttWindows } from './tiktok.adapter';

describe('tiktok adapter helpers', () => {
  it('maps operation_status to the Growth vocabulary', () => {
    expect(ttStatus('ENABLE')).toBe('ACTIVE');
    expect(ttStatus('DISABLE')).toBe('PAUSED');
    expect(ttStatus('DELETE')).toBe('DELETED');
    expect(ttStatus(null)).toBeNull();
  });

  it('splits a range into ≤30-day windows', () => {
    expect(ttWindows('2026-08-01', '2026-10-29')).toEqual([
      ['2026-08-01', '2026-08-30'],
      ['2026-08-31', '2026-09-29'],
      ['2026-09-30', '2026-10-29'],
    ]);
    expect(ttWindows('2026-11-25', '2026-11-26')).toEqual([['2026-11-25', '2026-11-26']]);
  });
});

describe('ttInsightRow', () => {
  it('reads an ad-level row', () => {
    const r = ttInsightRow({ dimensions: { ad_id: '9', stat_time_day: '2026-11-19 00:00:00' }, metrics: { campaign_id: 'c1', adgroup_id: 'g1', spend: '37295.5' } }, true);
    expect(r).toMatchObject({ date: '2026-11-19', adId: '9', campaignId: 'c1', adsetId: 'g1', spend: 37295.5 });
  });

  it('reads a campaign-level row keyed on the campaign', () => {
    const r = ttInsightRow({ dimensions: { campaign_id: 'c1', stat_time_day: '2026-11-19 00:00:00' }, metrics: { spend: '100' } }, false);
    expect(r).toMatchObject({ adId: 'c1', campaignId: 'c1', adsetId: null, spend: 100 });
  });

  it('skips a row without a day', () => {
    expect(ttInsightRow({ dimensions: { ad_id: '9' }, metrics: {} }, true)).toBeNull();
  });
});

describe('missing permission', () => {
  it('an old connection is told to connect again, never that its sign-in is dead', () => {
    const e = ttError(40001, 'advertiser does not grant you /identity/get/:GET permission') as Error & { kind: string };
    expect(e.message).toContain('press Connect with TikTok');
    expect(e.message).not.toContain('/identity/get/');
    expect(e.kind).toBe('permission');
    expect((ttError(40001, 'app has no scope') as Error).message).toContain('app has no scope');
  });
});
