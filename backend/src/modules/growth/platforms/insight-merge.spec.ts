import { AdInsightRow } from './ad-platform.types';
import { campaignResiduals, mergeInsightRows } from './insight-merge';

const row = (o: Partial<AdInsightRow>): AdInsightRow => ({
  date: '2026-11-05', campaignId: 'c1', adsetId: 'g1', adId: 'a1', spend: 0, impressions: 0, reach: 0, clicks: 0,
  linkClicks: 0, video3s: 0, thruplay: 0, addToCart: 0, checkouts: 0, purchases: 0, purchaseValue: 0, messagingStarted: 0, ...o,
});

describe('mergeInsightRows', () => {
  it('sums rows for the same ad and day instead of dropping one', () => {
    const out = mergeInsightRows([
      row({ adId: '0', spend: 1000, impressions: 10 }),
      row({ adId: '0', spend: 500, impressions: 5 }),
      row({ adId: 'a2', spend: 200 }),
    ]);
    expect(out).toHaveLength(2);
    expect(out.find((r) => r.adId === '0')).toMatchObject({ spend: 1500, impressions: 15 });
  });

  it('keeps different days apart', () => {
    expect(mergeInsightRows([row({ spend: 1 }), row({ date: '2026-11-06', spend: 2 })])).toHaveLength(2);
  });
});

describe('campaignResiduals', () => {
  it('stores campaign spend no ad row shows as c:<campaign>', () => {
    const ads = [row({ spend: 30000 }), row({ adId: 'a2', spend: 2000 })];
    const camp = [row({ adId: 'c1', adsetId: null, spend: 37295 })];
    const res = campaignResiduals(ads, camp);
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ adId: 'c:c1', spend: 5295 });
  });

  it('ignores rounding differences', () => {
    expect(campaignResiduals([row({ spend: 1000 })], [row({ adId: 'c1', spend: 1000.4 })])).toHaveLength(0);
  });
});
