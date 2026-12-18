/**
 * Growth rules — a plain-language rule the tenant writes ("pause any ad under
 * 1.2× ROAS after Rs 5,000 spend in the last 7 days") compiled by the AI into
 * a RuleSpec, then checked on a schedule by code (GrowthRulesService).
 *
 * PURE + unit-tested (explore/rules.spec.ts). A rule is an Explore question
 * over a rolling window plus conditions; each matching row fires the rule.
 * The action is always a SUGGESTION: an alert, or a pause / budget change the
 * person reviews and publishes (never applied automatically).
 */
import {
  AD_DIMS, DIM_LABEL, DIMENSIONS, Dim, ExploreError, ExploreFilter, ExploreHaving, ExploreSpec, METRICS_X, MODELS_X, normalizeSpec, WINDOWS_X,
} from './explore';
import { ProposedChange, SCALE_MAX, SCALE_MIN } from './proposal';

export type RuleAction = { type: 'alert' } | { type: 'pause' } | { type: 'scale'; pct: number };

export interface RuleSpec {
  /** Rolling window ending today (tenant day), 1–90 days. */
  periodDays: number;
  /** Numbers shown with each match (conditions' metrics are always shown too). */
  metrics: string[];
  /** 0–2 breakdowns; pause needs ad/adset/campaign, scale needs campaign. */
  by: Dim[];
  filters: ExploreFilter[];
  /** 1–5 conditions; a row matches when ALL pass. */
  having: ExploreHaving[];
  model: string;
  win: number;
  action: RuleAction;
  /** Playbook report steps: top N rows (default 10); rules keep every match. */
  limit?: number;
  /** Playbook report steps: order (default = worst first by the first condition, else the first metric, high → low). */
  sort?: { metric: string; dir: 'asc' | 'desc' };
}

export class RuleError extends Error {}

export const CHECK_EVERY_MIN = [60, 240, 720, 1440] as const;
export const COOLDOWN_HOURS = [6, 24, 72, 168] as const;
export const MAX_RULES = 25;
/** Most matches stored / sent per firing. */
export const MAX_MATCHES = 25;

const LEVEL_DIMS = AD_DIMS.filter((d) => d !== 'platform') as Array<'campaign' | 'adset' | 'ad'>;

/** Validate + normalise. Throws RuleError with a plain message. */
export function normalizeRule(raw: unknown, opts: { allowNoConditions?: boolean } = {}): RuleSpec {
  const r = (raw ?? {}) as Record<string, unknown>;
  const periodDays = Math.floor(Number(r.periodDays));
  if (!Number.isFinite(periodDays) || periodDays < 1 || periodDays > 90) throw new RuleError('The look-back window must be 1 to 90 days');
  const having = Array.isArray(r.having) ? (r.having as ExploreHaving[]) : [];
  if (!having.length && !opts.allowNoConditions) throw new RuleError('A rule needs at least one condition (for example ROAS below 1.2)');
  const by = [...new Set((Array.isArray(r.by) ? r.by : []).map(String))] as Dim[];
  if (by.length > 2) throw new RuleError('A rule can split by at most 2 things');
  const metrics = [...new Set((Array.isArray(r.metrics) ? r.metrics : []).map(String))].slice(0, 6);
  const a = (r.action ?? { type: 'alert' }) as Record<string, unknown>;
  let action: RuleAction;
  if (a.type === 'pause') {
    if (by.length !== 1 || !(LEVEL_DIMS as string[]).includes(by[0])) throw new RuleError('To pause, the rule must look at each ad, ad set or campaign (one breakdown)');
    action = { type: 'pause' };
  } else if (a.type === 'scale') {
    if (by.length !== 1 || by[0] !== 'campaign') throw new RuleError('To change a budget, the rule must look at each campaign');
    const pct = Math.round(Number(a.pct));
    if (!Number.isFinite(pct) || pct === 0 || pct < SCALE_MIN || pct > SCALE_MAX) throw new RuleError(`A budget change must be between ${SCALE_MIN}% and +${SCALE_MAX}%`);
    action = { type: 'scale', pct };
  } else if (a.type === 'alert' || a.type == null) {
    action = { type: 'alert' };
  } else throw new RuleError('Action must be alert, pause or scale');
  if (!having.length && action.type !== 'alert') throw new RuleError('A step that pauses or changes budgets needs a condition');
  if (!having.length && !metrics.length) throw new RuleError('A report step needs at least one number to show');

  const spec: RuleSpec = {
    periodDays,
    metrics,
    by,
    filters: Array.isArray(r.filters) ? (r.filters as ExploreFilter[]) : [],
    having,
    model: (MODELS_X as readonly string[]).includes(String(r.model)) ? String(r.model) : 'last',
    win: (WINDOWS_X as readonly number[]).includes(Number(r.win)) ? Number(r.win) : 28,
    action,
  };
  if (r.limit != null) spec.limit = Math.min(50, Math.max(1, Math.floor(Number(r.limit)) || 10));
  const sort = r.sort as { metric?: unknown; dir?: unknown } | undefined;
  if (sort && METRICS_X[String(sort.metric)]) spec.sort = { metric: String(sort.metric), dir: sort.dir === 'asc' ? 'asc' : 'desc' };
  // The Explore validator checks metric ids, dims, filters and source compatibility.
  try {
    const n = normalizeSpec(toExploreSpec(spec, '2026-01-31'));
    spec.filters = n.filters;
    spec.having = n.having;
  } catch (e) {
    if (e instanceof ExploreError) throw new RuleError(e.message);
    throw e;
  }
  return spec;
}

export function addDaysYmd(ymd: string, days: number): string {
  return new Date(Date.parse(`${ymd}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The Explore question a rule asks on `today` (tenant day). */
export function toExploreSpec(spec: RuleSpec, today: string, storeId?: number): ExploreSpec {
  const first = spec.having[0];
  const metrics = [...new Set([...spec.having.map((h) => h.metric), ...spec.metrics])].slice(0, 12);
  return {
    from: addDaysYmd(today, -(spec.periodDays - 1)),
    to: today,
    metrics,
    by: spec.by,
    filters: spec.filters,
    having: spec.having,
    // Worst first: "below" conditions sort ascending, "above" descending.
    sort: spec.sort ?? (first ? { metric: first.metric, dir: first.op === '<' || first.op === '<=' ? 'asc' : 'desc' } : { metric: metrics[0], dir: 'desc' }),
    limit: spec.limit ?? (spec.having.length ? 200 : 10),
    model: spec.model,
    win: spec.win,
    compare: 'none',
    ...(storeId ? { storeId } : {}),
  };
}

/** Entity ids of the action level in matched rows (residual `c:` rows and blanks skipped). */
export function actionIds(spec: RuleSpec, rows: Array<{ keys: string[] }>): string[] {
  if (spec.action.type === 'alert') return [];
  return [...new Set(rows.map((r) => r.keys[0]).filter((k) => !!k && !k.startsWith('c:')))];
}

/** The changes a firing proposes (max 10, worst first — rows are already sorted). */
export function changesFor(spec: RuleSpec, ids: string[]): ProposedChange[] {
  const a = spec.action;
  if (a.type === 'pause') {
    const level = spec.by[0] as 'campaign' | 'adset' | 'ad';
    return ids.slice(0, 10).map((id) => ({ kind: 'patch' as const, level, entityId: id, patch: { status: 'PAUSED' as const } }));
  }
  if (a.type === 'scale') return ids.slice(0, 10).map((id) => ({ kind: 'scale' as const, campaignId: id, pct: a.pct }));
  return [];
}

/** Stable fingerprint of what matched (row keys), so the same matches don't re-alert. */
export function matchKey(rows: Array<{ keys: string[] }>): string {
  return rows.map((r) => r.keys.join('|') || '*').sort().join(',');
}

/**
 * Fire when something matched AND (the set of matches changed since the last
 * firing OR the cooldown passed).
 */
export function shouldFire(p: { matched: number; key: string; lastKey: string | null; lastFiredAt: Date | null; cooldownHours: number; now: Date }): boolean {
  if (p.matched <= 0) return false;
  if (!p.lastFiredAt) return true;
  if (p.key !== p.lastKey) return true;
  return p.now.getTime() - p.lastFiredAt.getTime() >= p.cooldownHours * 3_600_000;
}

const OP: Record<ExploreHaving['op'], string> = { '<': 'below', '<=': 'at most', '>': 'above', '>=': 'at least' };

function fmtValue(metric: string, v: number): string {
  const f = METRICS_X[metric]?.format;
  if (f === 'pct') return `${v}%`;
  if (f === 'ratio') return `${v}×`;
  if (f === 'money') return v.toLocaleString('en-US');
  return String(v);
}

/** Plain-English restatement — shown next to the AI summary so the person can check it. */
export function describeRule(spec: RuleSpec): string {
  const what = spec.by.length ? `each ${spec.by.map((d) => DIM_LABEL[d].toLowerCase()).join(' × ')}` : 'the whole store';
  const conds = spec.having.map((h) => `${METRICS_X[h.metric]?.label ?? h.metric} ${OP[h.op]} ${fmtValue(h.metric, h.value)}`).join(' and ');
  const days0 = spec.periodDays === 1 ? 'today' : `the last ${spec.periodDays} days`;
  if (!spec.having.length) {
    const s = spec.sort ?? { metric: spec.metrics[0], dir: 'desc' };
    return `Top ${spec.limit ?? 10} ${spec.by.length ? spec.by.map((d) => DIM_LABEL[d].toLowerCase()).join(' × ') : 'store'} rows over ${days0} by ${METRICS_X[s.metric]?.label ?? s.metric} (${s.dir === 'asc' ? 'lowest' : 'highest'} first), showing ${spec.metrics.map((m) => METRICS_X[m]?.label ?? m).join(', ')}.`;
  }
  const filt = spec.filters.map((f) => `${f.exclude ? 'not ' : ''}${DIM_LABEL[f.dim].toLowerCase()} ${f.values.slice(0, 3).join(', ')}${f.values.length > 3 ? '…' : ''}`).join('; ');
  const act =
    spec.action.type === 'pause' ? `suggest pausing it` :
    spec.action.type === 'scale' ? `suggest changing its budget by ${spec.action.pct > 0 ? '+' : ''}${spec.action.pct}%` :
    'alert me';
  const days = spec.periodDays === 1 ? 'today' : `the last ${spec.periodDays} days`;
  return `Looking at ${what} over ${days}${filt ? ` (${filt})` : ''}: when ${conds}, ${act}.`;
}

/** Short catalogue for the compiler prompt. */
export function ruleSchemaText(): string {
  return (
    'RuleSpec JSON: {"periodDays":1-90,"metrics":[metric ids to show, 0-6],"by":[0-2 of ' + DIMENSIONS.join('|') + '],' +
    '"filters":[{"dim":…,"values":[…],"exclude":false}],"having":[{"metric":…,"op":"<|<=|>|>=","value":number}],' +
    '"model":"last","win":28,"action":{"type":"alert"}|{"type":"pause"}|{"type":"scale","pct":-80..100}}. ' +
    'Percentage metrics (format pct) use whole numbers, e.g. 25 for 25%. Ratios like ROAS use plain numbers, e.g. 1.2. Money is in the store currency.'
  );
}
