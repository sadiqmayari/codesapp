/** Budget simulator maths (pure; tested from the backend's growth-sim.spec.ts). No imports: the backend compiles it too. */

/** One campaign in the budget simulator (workspace currency). */
export interface SimCampaign {
  campaignId: string;
  name: string;
  platform: string | null;
  account: string | null;
  status: string | null;
  /** null = running. */
  stopped: 'paused' | 'ended' | 'no_spend' | null;
  lastSpend: string | null;
  a: number;
  b: number;
  /** Running: a day over the last 7 days. Stopped: a day before it stopped. */
  dailySpend: number;
  dailyExpected: number;
  maxDay: number;
  /** Complete spending days behind the curve; 0 = started today, no results yet. */
  days: number;
  /** Too few days to trust the curve. */
  thin: boolean;
}

export interface SimRow extends SimCampaign {
  budget: number;
  /** Net sales per unit of spend today, and for the next unit. */
  roasNow: number;
  marginal: number;
  /** The budget is well above anything this campaign ever spent in a day. */
  beyond: boolean;
}

const sales = (c: SimCampaign, spend: number) => (spend > 0 ? c.a * Math.pow(spend, c.b) : 0);

/**
 * Effect over 30 days of the budgets a person moved (`edits`; untouched campaigns
 * keep their exact spend, so nothing moved = exactly zero). Profit = the part of
 * the extra sales left after product cost, delivery and fees (1 ÷ break-even) −
 * the extra spend; null when break-even is unknown.
 */
export function simulateBudgets(running: SimCampaign[], edits: Record<string, number>, breakEven: number | null) {
  let spend = 0;
  let net = 0;
  const rows: SimRow[] = running.map((c) => {
    const budget = edits[c.campaignId] ?? c.dailySpend;
    const now = sales(c, c.dailySpend);
    spend += budget - c.dailySpend;
    net += sales(c, budget) - now;
    const roasNow = c.dailySpend > 0 ? now / c.dailySpend : 0;
    return { ...c, budget, roasNow, marginal: c.b * roasNow, beyond: budget > c.maxDay * 1.3 };
  });
  return { rows, deltaSpend: spend * 30, deltaNet: net * 30, deltaProfit: breakEven && breakEven > 0 ? (net / breakEven - spend) * 30 : null };
}

export const STOP_LABEL: Record<NonNullable<SimCampaign['stopped']>, string> = {
  paused: 'Paused',
  ended: 'Ended',
  no_spend: 'On, but not spending',
};
