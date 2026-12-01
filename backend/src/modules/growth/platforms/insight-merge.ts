import { AdInsightRow } from './ad-platform.types';

/**
 * Sum rows that share (date, adId) into one row.
 *
 * `ad_insights_daily` is unique on (account, date, ad_id) and the sync writes
 * with `skipDuplicates`, so a platform that returns two rows for the same ad
 * and day (TikTok does for Spark / boosted posts) used to keep only the first
 * and silently lose the rest of that day's spend. Merging before the write
 * keeps every rupee.
 */
export function mergeInsightRows(rows: AdInsightRow[]): AdInsightRow[] {
  const byKey = new Map<string, AdInsightRow>();
  for (const r of rows) {
    const k = `${r.date}|${r.adId}`;
    const cur = byKey.get(k);
    if (!cur) {
      byKey.set(k, { ...r });
      continue;
    }
    cur.spend += r.spend;
    cur.impressions += r.impressions;
    cur.reach += r.reach;
    cur.clicks += r.clicks;
    cur.linkClicks += r.linkClicks;
    cur.video3s += r.video3s;
    cur.thruplay += r.thruplay;
    cur.addToCart += r.addToCart;
    cur.checkouts += r.checkouts;
    cur.purchases += r.purchases;
    cur.purchaseValue += r.purchaseValue;
    cur.messagingStarted += r.messagingStarted;
    if (!cur.campaignId && r.campaignId) cur.campaignId = r.campaignId;
    if (!cur.adsetId && r.adsetId) cur.adsetId = r.adsetId;
  }
  return [...byKey.values()];
}

/**
 * Residual campaign-grain rows: campaign cost/day minus the ad-grain sum.
 * Spend a platform reports on the campaign but not on any ad row — Google
 * Performance Max, TikTok Spark / deleted ads — is stored as
 * ad_id 'c:<campaignId>' (the legacy campaign-grain convention).
 */
export function campaignResiduals(adRows: AdInsightRow[], campRows: AdInsightRow[]): AdInsightRow[] {
  const sum = new Map<string, { spend: number; imp: number; clk: number; conv: number; val: number; v3: number; tp: number }>();
  for (const r of adRows) {
    const k = `${r.date}|${r.campaignId}`;
    const s = sum.get(k) ?? { spend: 0, imp: 0, clk: 0, conv: 0, val: 0, v3: 0, tp: 0 };
    s.spend += r.spend; s.imp += r.impressions; s.clk += r.clicks; s.conv += r.purchases; s.val += r.purchaseValue; s.v3 += r.video3s; s.tp += r.thruplay;
    sum.set(k, s);
  }
  const out: AdInsightRow[] = [];
  for (const c of campRows) {
    const s = sum.get(`${c.date}|${c.campaignId}`) ?? { spend: 0, imp: 0, clk: 0, conv: 0, val: 0, v3: 0, tp: 0 };
    const spend = c.spend - s.spend;
    // Below a rupee / 0.5% is rounding between the two reports, not a hidden campaign type.
    if (spend <= Math.max(1, c.spend * 0.005) && c.purchases - s.conv <= 0) continue;
    out.push({
      ...c,
      adId: `c:${c.campaignId}`,
      adsetId: null,
      spend: Math.max(0, spend),
      impressions: Math.max(0, c.impressions - s.imp),
      clicks: Math.max(0, c.clicks - s.clk),
      linkClicks: Math.max(0, c.clicks - s.clk),
      purchases: Math.max(0, c.purchases - s.conv),
      purchaseValue: Math.max(0, c.purchaseValue - s.val),
      video3s: Math.max(0, c.video3s - s.v3),
      thruplay: Math.max(0, c.thruplay - s.tp),
    });
  }
  return out;
}
