/**
 * Budget autopilot ("Growth wallet") — the tenant gives a budget, the team
 * turns it into revenue and only scales on proof. Pure, unit-tested.
 *
 * Money is in the tenant's base currency. Revenue is COD-honest: decisions use
 * Growth's EXPECTED net (each order × its city/stage delivery odds) and, for
 * scaling, the DELIVERED net of a cohort old enough to have settled.
 */

export interface WalletConfig {
  enabled: boolean;
  /** Starting test budget. */
  budget: number;
  /** Never spend more than this in a calendar month. */
  monthlyCeiling: number;
  /** Share of last week's contribution profit that may be added to next week's budget. */
  reinvestPct: number;
  /** auto = scale alone inside the rules; approve = every scale asks. */
  mode: 'auto' | 'approve';
  /** Currency the numbers are in. */
  currency: string;
  /** Ad account + optional campaign the wallet runs in. */
  accountId: number | null;
  campaignId: string | null;
  startedAt: string | null;
}

export const DEFAULT_WALLET: WalletConfig = {
  enabled: false,
  budget: 0,
  monthlyCeiling: 0,
  reinvestPct: 50,
  mode: 'approve',
  currency: 'PKR',
  accountId: null,
  campaignId: null,
  startedAt: null,
};

const n = (v: unknown, def: number, min: number, max: number) => {
  const x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : def;
};

export function resolveWallet(raw: unknown): WalletConfig {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const budget = n(r.budget, 0, 0, 1e9);
  return {
    enabled: r.enabled === true,
    budget,
    monthlyCeiling: Math.max(budget, n(r.monthlyCeiling, budget, 0, 1e10)),
    reinvestPct: n(r.reinvestPct, 50, 0, 100),
    mode: r.mode === 'auto' ? 'auto' : 'approve',
    currency: typeof r.currency === 'string' && /^[A-Z]{3}$/.test(r.currency) ? r.currency : 'PKR',
    accountId: typeof r.accountId === 'number' ? r.accountId : null,
    campaignId: typeof r.campaignId === 'string' && r.campaignId ? r.campaignId : null,
    startedAt: typeof r.startedAt === 'string' ? r.startedAt : null,
  };
}

/** Below this budget, creatives must be made on the cheap path. */
export const SMALL_BUDGET = 25_000;

export interface Allocation {
  creatives: number;
  ads: number;
  creativeCount: number;
  cheapPath: boolean;
  dailyAdBudget: number;
  testDays: number;
}

/**
 * Split a budget between making creatives and ad spend. `costPerCreative` =
 * estimated cost of one cheap video in this currency. Small budgets get 3
 * creatives and at most 15%; larger budgets up to 5 creatives and 10%.
 */
export function allocate(budget: number, costPerCreative: number, testDays = 7): Allocation {
  const small = budget < SMALL_BUDGET;
  const maxShare = small ? 0.15 : 0.1;
  const want = small ? 3 : 5;
  const affordable = costPerCreative > 0 ? Math.floor((budget * maxShare) / costPerCreative) : want;
  const count = Math.max(small ? 2 : 3, Math.min(want, affordable));
  const creatives = Math.min(budget * maxShare, count * costPerCreative);
  const ads = Math.max(0, budget - creatives);
  return {
    creatives: Math.round(creatives),
    ads: Math.round(ads),
    creativeCount: count,
    cheapPath: small,
    dailyAdBudget: Math.round(ads / testDays),
    testDays,
  };
}

/**
 * Max cost per order at break-even: net order value ÷ break-even ROAS. Paying
 * more than this per order loses money after COGS, shipping and fees.
 */
export function targetCpa(aovNet: number | null, breakEvenRoas: number | null): number | null {
  if (!aovNet || !breakEvenRoas || breakEvenRoas <= 0) return null;
  return aovNet / breakEvenRoas;
}

export type CreativeCall = 'learning' | 'kill' | 'keep' | 'winner';

export interface CreativeVerdictInput {
  spend: number;
  orders: number;
  expectedNet: number;
}

export function creativeCall(c: CreativeVerdictInput, cpa: number | null, breakEvenRoas: number | null): { call: CreativeCall; reason: string } {
  const be = breakEvenRoas && breakEvenRoas > 0 ? breakEvenRoas : 2;
  const roas = c.spend > 0 ? c.expectedNet / c.spend : 0;
  const judgeAt = cpa ? cpa * 2 : null;
  if (judgeAt && c.spend >= judgeAt && c.orders < 0.5) return { call: 'kill', reason: `Spent 2× the target cost per order with no orders` };
  if (c.orders >= 3 && roas >= be * 1.3) return { call: 'winner', reason: `${round(roas)}× expected return, above 1.3× break-even` };
  if (judgeAt && c.spend >= judgeAt && roas < be * 0.7) return { call: 'kill', reason: `${round(roas)}× expected return, under 0.7× break-even` };
  if (!judgeAt || c.spend < judgeAt) return { call: 'learning', reason: 'Not enough spend to judge yet' };
  return { call: 'keep', reason: `${round(roas)}× expected return` };
}

export interface ScaleInput {
  current: number;
  base: number;
  ceilingLeft: number;
  reinvestPct: number;
  lastWeekContribution: number;
  roas7Expected: number | null;
  roas14Delivered: number | null;
  breakEvenRoas: number | null;
  maxStepPct: number;
}

export interface ScaleDecision {
  next: number;
  scale: boolean;
  reason: string;
}

/**
 * Next week's budget. Scales only when both the recent EXPECTED return and the
 * settled DELIVERED return beat break-even; never more than +maxStep%, never
 * past the month's ceiling, and growth is funded from profit (reinvest %).
 */
export function nextBudget(s: ScaleInput): ScaleDecision {
  const be = s.breakEvenRoas && s.breakEvenRoas > 0 ? s.breakEvenRoas : 2;
  if (s.roas7Expected == null || s.roas7Expected < be) {
    return { next: Math.min(s.current, s.ceilingLeft), scale: false, reason: 'Recent expected return is below break-even, holding the budget' };
  }
  if (s.roas14Delivered != null && s.roas14Delivered < be) {
    return { next: Math.min(s.current, s.ceilingLeft), scale: false, reason: 'Delivered sales (after returns) are below break-even, holding' };
  }
  const step = s.current * (1 + s.maxStepPct / 100);
  const funded = s.base + Math.max(0, s.lastWeekContribution) * (s.reinvestPct / 100);
  const next = Math.max(s.current, Math.min(step, funded, s.ceilingLeft));
  if (next <= s.current) return { next: s.current, scale: false, reason: 'Profitable, but no profit left to reinvest or the monthly ceiling is reached' };
  return { next: Math.round(next), scale: true, reason: `Returns beat break-even (${round(s.roas7Expected)}× vs ${round(be)}×), adding ${Math.round(((next - s.current) / s.current) * 100)}%` };
}

/** Stop the test early: half the money gone and returns far below break-even. */
export function stopLoss(spent: number, budget: number, roasExpected: number | null, breakEvenRoas: number | null): { stop: boolean; reason: string | null } {
  const be = breakEvenRoas && breakEvenRoas > 0 ? breakEvenRoas : 2;
  if (budget > 0 && spent >= budget * 0.5 && (roasExpected ?? 0) < be * 0.8) {
    return { stop: true, reason: `Half the budget spent at ${round(roasExpected ?? 0)}× expected return (break-even ${round(be)}×)` };
  }
  return { stop: false, reason: null };
}

function round(v: number) {
  return Math.round(v * 100) / 100;
}
