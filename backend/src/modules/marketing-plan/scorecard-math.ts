/**
 * The marketing scorecard's rules: six weighted goals a month, Hit / Close /
 * Miss, a month score and a year score. Same formulas as the agency's sheet,
 * except two the owner changed: spending under budget keeps full points while
 * the sales target is hit, and one person can't fill everybody's learnings.
 * Pure, unit-tested (scorecard-math.spec.ts).
 */

import { REACH_SOURCES, ReachSource } from './reach-math';

export const KPIS = ['sales', 'reach', 'content', 'ratio', 'budget', 'learning'] as const;
export type Kpi = (typeof KPIS)[number];
export type PlanBasis = 'gross' | 'net' | 'ship';
export type Result = 'hit' | 'close' | 'miss';

/** Lines a person can type a result for. */
export const LINES = ['sales', 'reach', 'content', 'ads', 'pr', 'creative'] as const;
export type Line = (typeof LINES)[number];

export interface PlanSettings {
  basis: PlanBasis;
  weights: Record<Kpi, number>;
  /** How far below target still counts as a hit. */
  tolerance: Record<Kpi, number>;
  /** How much further below still counts as close. */
  close: number;
  /** Shares of the sales target. */
  prRatio: number;
  creativeRatio: number;
  prCategoryId: number | null;
  creativeCategoryId: number | null;
  /** People who owe learnings, and how many each. */
  learners: number[];
  perLearner: number;
  owners: Partial<Record<Kpi, number>>;
  /** Monday review: stored and mailed to owners and admins. */
  weekly: boolean;
  /** What counts as organic reach; typed = nothing automatic. */
  reachSource: ReachSource;
  /** meta_pages.id -> brand id, 0 = counts for the whole only. */
  reachBrands: Record<string, number>;
}

export const DEFAULT_PLAN_SETTINGS: PlanSettings = {
  basis: 'gross',
  weights: { sales: 0.4, reach: 0.15, content: 0.15, ratio: 0.1, budget: 0.1, learning: 0.1 },
  tolerance: { sales: 0.1, reach: 0.15, content: 0.15, ratio: 0.1, budget: 0.1, learning: 0.15 },
  close: 0.15,
  prRatio: 0.02,
  creativeRatio: 0.005,
  prCategoryId: null,
  creativeCategoryId: null,
  learners: [],
  perLearner: 1,
  owners: {},
  weekly: true,
  reachSource: 'typed',
  reachBrands: {},
};

const num = (v: unknown, lo: number, hi: number, d: number) => {
  const x = typeof v === 'number' ? v : Number.NaN;
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
};
const id = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : null);

/** The ONE reader of companies.marketing_plan_settings. */
export function resolvePlanSettings(raw: unknown): PlanSettings {
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_PLAN_SETTINGS;
  const map = (v: unknown, base: Record<Kpi, number>, hi: number) => {
    const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    return Object.fromEntries(KPIS.map((k) => [k, num(o[k], 0, hi, base[k])])) as Record<Kpi, number>;
  };
  const owners = (r.owners && typeof r.owners === 'object' ? r.owners : {}) as Record<string, unknown>;
  return {
    basis: r.basis === 'net' || r.basis === 'ship' || r.basis === 'gross' ? r.basis : d.basis,
    weights: map(r.weights, d.weights, 1),
    tolerance: map(r.tolerance, d.tolerance, 0.5),
    close: num(r.close, 0, 0.5, d.close),
    prRatio: num(r.prRatio, 0, 1, d.prRatio),
    creativeRatio: num(r.creativeRatio, 0, 1, d.creativeRatio),
    prCategoryId: id(r.prCategoryId),
    creativeCategoryId: id(r.creativeCategoryId),
    learners: Array.isArray(r.learners) ? [...new Set(r.learners.map(id).filter((x): x is number => x != null))].slice(0, 100) : d.learners,
    perLearner: Math.round(num(r.perLearner, 1, 20, d.perLearner)),
    owners: Object.fromEntries(KPIS.flatMap((k) => { const v = id(owners[k]); return v ? [[k, v]] : []; })),
    weekly: r.weekly !== false,
    reachSource: REACH_SOURCES.includes(r.reachSource as ReachSource) ? (r.reachSource as ReachSource) : d.reachSource,
    reachBrands: Object.fromEntries(Object.entries((r.reachBrands && typeof r.reachBrands === 'object' && !Array.isArray(r.reachBrands) ? r.reachBrands : {}) as Record<string, unknown>).filter(([k, v]) => /^\d+$/.test(k) && Number.isInteger(v) && (v as number) >= 0).slice(0, 50)) as Record<string, number>,
  };
}

/** Weights have to make 100%, otherwise a score means nothing. */
export function settingsProblem(s: PlanSettings): string | null {
  const t = KPIS.reduce((a, k) => a + s.weights[k], 0);
  return Math.abs(t - 1) > 0.0005 ? `Weights add up to ${Math.round(t * 1000) / 10}%. They have to make 100%.` : null;
}

export interface Facts {
  /** Target and result in the figure the scorecard uses. null = unknown, never 0. */
  salesTarget: number | null;
  sales: number | null;
  reachTarget: number | null;
  reach: number | null;
  contentTarget: number | null;
  content: number | null;
  /** Allowed ad spend ÷ sales. */
  ratioTarget: number | null;
  ads: number | null;
  /** Ads + PR + content creation. */
  budget: number | null;
  spent: number | null;
  learningTarget: number | null;
  learning: number | null;
}

export interface KpiScore {
  kpi: Kpi;
  target: number | null;
  actual: number | null;
  /** 1 = on target. Can pass 1; points can't. */
  achieved: number | null;
  result: Result | null;
}

const r4 = (v: number) => Math.round(v * 10_000) / 10_000;

export function resultOf(achieved: number | null, tolerance: number, close: number): Result | null {
  if (achieved == null) return null;
  const a = r4(achieved);
  if (a >= r4(1 - tolerance)) return 'hit';
  return a >= r4(1 - tolerance - close) ? 'close' : 'miss';
}

/** The six goals of one month. */
export function scoreKpis(f: Facts, s: PlanSettings): KpiScore[] {
  const share = (a: number | null, t: number | null) => (a == null || !t ? null : a / t);
  const sales = share(f.sales, f.salesTarget);
  const ratio = f.ads != null && f.sales ? f.ads / f.sales : null;
  const budget = (() => {
    if (f.spent == null || !f.budget) return null;
    const hit = sales != null && r4(sales) >= r4(1 - s.tolerance.sales);
    if (f.spent <= f.budget && hit) return 1;
    return Math.max(0, 1 - Math.abs(f.spent / f.budget - 1));
  })();
  const row = (kpi: Kpi, target: number | null, actual: number | null, achieved: number | null): KpiScore => ({ kpi, target, actual, achieved, result: resultOf(achieved, s.tolerance[kpi], s.close) });
  return [
    row('sales', f.salesTarget, f.sales, sales),
    row('reach', f.reachTarget, f.reach, share(f.reach, f.reachTarget)),
    row('content', f.contentTarget, f.content, share(f.content, f.contentTarget)),
    // Lower is better; no spend at all is a full score.
    row('ratio', f.ratioTarget, ratio, ratio == null || !f.ratioTarget ? null : ratio === 0 ? 1 : f.ratioTarget / ratio),
    row('budget', f.budget, f.spent, budget),
    row('learning', f.learningTarget, f.learning, share(f.learning, f.learningTarget)),
  ];
}

/** Points earned ÷ weight of the goals that have data. null = nothing to score yet. */
export function monthScore(k: KpiScore[], s: PlanSettings): number | null {
  let pts = 0;
  let w = 0;
  for (const x of k) {
    if (x.achieved == null) continue;
    w += s.weights[x.kpi];
    pts += s.weights[x.kpi] * Math.min(1, x.achieved);
  }
  return w > 0 ? pts / w : null;
}

/**
 * The year: sales, reach, content and learning compare the total of finished
 * months with the full-year target (average monthly target × 12 when some
 * months have none). Ratio and budget earn one twelfth a month.
 * `plan` = how much should be done by now, counting only months with results.
 */
export function yearScore(months: Array<{ kpis: KpiScore[]; finished: boolean }>, s: PlanSettings): { done: number; plan: number; kpis: Array<{ kpi: Kpi; target: number | null; actual: number | null; done: number; plan: number; state: 'ahead' | 'on_plan' | 'behind' | null }> } {
  const rows = KPIS.map((kpi) => {
    const all = months.map((m) => ({ ...(m.kpis.find((k) => k.kpi === kpi) as KpiScore), finished: m.finished }));
    const targets = all.filter((x) => x.target != null);
    const counted = all.filter((x) => x.finished && x.achieved != null);
    const perMonth = kpi === 'ratio' || kpi === 'budget';
    const avg = targets.length ? targets.reduce((a, x) => a + (x.target as number), 0) / targets.length : null;
    const target = avg == null ? null : kpi === 'ratio' ? avg : avg * 12;
    const actual = counted.length && kpi !== 'ratio' ? counted.reduce((a, x) => a + (x.actual as number), 0) : null;
    const done = perMonth ? counted.reduce((a, x) => a + Math.min(1, x.achieved as number), 0) / 12 : target && actual != null ? actual / target : 0;
    const plan = perMonth ? counted.length / 12 : target ? counted.reduce((a, x) => a + (x.target ?? 0), 0) / target : 0;
    const state = plan > 0 ? (r4(done / plan) > 1 ? 'ahead' as const : r4(done / plan) >= r4(1 - s.tolerance[kpi]) ? 'on_plan' as const : 'behind' as const) : null;
    return { kpi, target, actual, done, plan, state };
  });
  return {
    done: rows.reduce((a, r) => a + s.weights[r.kpi] * Math.min(1, r.done), 0),
    plan: rows.reduce((a, r) => a + s.weights[r.kpi] * Math.min(1, r.plan), 0),
    kpis: rows,
  };
}

/**
 * Net of a young month still holds orders that will come back. Until a month is
 * 45 days old it counts at the brand's usual share when that is lower.
 */
export const SETTLED_DAYS = 45;
export function likelyNet(gross: number, net: number, keepRate: number | null, daysSinceEnd: number): number {
  return daysSinceEnd >= SETTLED_DAYS || keepRate == null ? net : Math.min(net, gross * keepRate);
}

/** Learnings that count: each person up to what they owe. */
export function countLearnings(byUser: Map<number, number>, learners: number[], perLearner: number): number {
  return learners.reduce((a, u) => a + Math.min(perLearner, byUser.get(u) ?? 0), 0);
}

/** Month M is locked from the 5th of the month after it. */
export function lockable(month: string, today: string): boolean {
  const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 5)).toISOString().slice(0, 10);
  return today >= next;
}

/** Rupee amounts are for owner, admin and the marketer. Everyone else sees how far along it is. */
const MONEY_KPIS: ReadonlySet<Kpi> = new Set(['sales', 'budget']);
export function hideMoney<T extends { kpi: Kpi; target: number | null; actual: number | null }>(rows: T[]): T[] {
  return rows.map((r) => (MONEY_KPIS.has(r.kpi) ? { ...r, target: null, actual: null } : r));
}
