/**
 * Growth playbooks — a saved routine ("Monday ad review") = an ordered list of
 * steps, run on a schedule (tenant clock) or on demand. Each step is a report
 * (top rows of an Explore question) or a rule (conditions + alert / pause /
 * budget change). One run = one report with every step's table, ONE combined
 * change card the person publishes, and a short summary.
 *
 * PURE + unit-tested (explore/playbooks.spec.ts). The step format is the rules
 * engine's RuleSpec (explore/rules.ts) with conditions optional.
 */
import { ProposedChange } from './proposal';
import { normalizeRule, RuleError, RuleSpec } from './rules';

export interface PlaybookStep {
  title: string;
  spec: RuleSpec;
}

export type PlaybookSchedule =
  | { every: 'manual' }
  | { every: 'daily'; hour: number }
  | { every: 'weekly'; dow: number; hour: number };

export const MAX_STEPS = 8;
export const MAX_PLAYBOOKS = 15;
/** A missed slot older than this is skipped (e.g. the worker was down all day). */
export const CATCH_UP_HOURS = 6;
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export class PlaybookError extends Error {}

export function normalizeSteps(raw: unknown): PlaybookStep[] {
  const list = Array.isArray(raw) ? raw : [];
  if (!list.length) throw new PlaybookError('A playbook needs at least one step');
  if (list.length > MAX_STEPS) throw new PlaybookError(`At most ${MAX_STEPS} steps in a playbook`);
  return list.map((s, i) => {
    const r = (s ?? {}) as { title?: unknown; spec?: unknown };
    const title = String(r.title ?? '').trim().slice(0, 120) || `Step ${i + 1}`;
    try {
      return { title, spec: normalizeRule(r.spec, { allowNoConditions: true }) };
    } catch (e) {
      if (e instanceof RuleError) throw new PlaybookError(`Step ${i + 1} (${title}): ${e.message}`);
      throw e;
    }
  });
}

export function normalizeSchedule(raw: unknown): PlaybookSchedule {
  const r = (raw ?? {}) as Record<string, unknown>;
  const hour = Math.floor(Number(r.hour));
  const okHour = Number.isInteger(hour) && hour >= 0 && hour <= 23;
  if (r.every === 'daily') {
    if (!okHour) throw new PlaybookError('Pick an hour between 0 and 23');
    return { every: 'daily', hour };
  }
  if (r.every === 'weekly') {
    const dow = Math.floor(Number(r.dow));
    if (!okHour) throw new PlaybookError('Pick an hour between 0 and 23');
    if (!Number.isInteger(dow) || dow < 0 || dow > 6) throw new PlaybookError('Pick a day of the week');
    return { every: 'weekly', dow, hour };
  }
  if (r.every === 'manual' || r.every == null) return { every: 'manual' };
  throw new PlaybookError('Schedule must be manual, daily or weekly');
}

/**
 * The latest scheduled moment at or before `now` (UTC Date), for a tenant at
 * `offMin` minutes from UTC. null = manual.
 */
export function lastSlot(s: PlaybookSchedule, now: Date, offMin: number): Date | null {
  if (s.every === 'manual') return null;
  const local = new Date(now.getTime() + offMin * 60_000); // wall clock read via getUTC*
  const slot = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), s.hour));
  if (s.every === 'daily') {
    if (slot > local) slot.setUTCDate(slot.getUTCDate() - 1);
  } else {
    let back = (local.getUTCDay() - s.dow + 7) % 7;
    if (back === 0 && slot > local) back = 7;
    slot.setUTCDate(slot.getUTCDate() - back);
  }
  return new Date(slot.getTime() - offMin * 60_000);
}

/** Due when the latest slot hasn't been run, came after the playbook was made, and isn't stale. */
export function isDue(s: PlaybookSchedule, p: { now: Date; offMin: number; lastRunAt: Date | null; createdAt: Date }): boolean {
  const slot = lastSlot(s, p.now, p.offMin);
  if (!slot) return false;
  if (slot < p.createdAt) return false;
  if (p.lastRunAt && p.lastRunAt >= slot) return false;
  return p.now.getTime() - slot.getTime() <= CATCH_UP_HOURS * 3_600_000;
}

export function describeSchedule(s: PlaybookSchedule): string {
  const h = (x: number) => `${String(x).padStart(2, '0')}:00`;
  if (s.every === 'daily') return `Every day at ${h(s.hour)}`;
  if (s.every === 'weekly') return `Every ${WEEKDAYS[s.dow]} at ${h(s.hour)}`;
  return 'Only when you run it';
}

/** One change per object across every step, first step wins, max 10. */
export function mergeChanges(lists: ProposedChange[][]): ProposedChange[] {
  const seen = new Set<string>();
  const out: ProposedChange[] = [];
  for (const list of lists)
    for (const c of list) {
      const k = c.kind === 'scale' ? `campaign:${c.campaignId}` : `${c.level}:${c.entityId}`;
      if (seen.has(k)) continue;
      // A scale on a campaign plus a pause of the same campaign: keep the first.
      if (c.kind === 'patch' && c.level === 'campaign' && seen.has(`campaign:${c.entityId}`)) continue;
      seen.add(k);
      out.push(c);
      if (out.length >= 10) return out;
    }
  return out;
}

export interface StepOutcome {
  title: string;
  isRule: boolean;
  matched: number;
  topLabels: string[];
  error?: string;
}

/** Plain summary when AI is off or fails. */
export function fallbackSummary(steps: StepOutcome[], changes: number): string {
  const parts = steps.map((s) =>
    s.error ? `${s.title}: could not run (${s.error}).` :
    s.isRule ? (s.matched ? `${s.title}: ${s.matched} found${s.topLabels.length ? ` (${s.topLabels.slice(0, 3).join(', ')})` : ''}.` : `${s.title}: nothing found.`) :
    `${s.title}: ${s.topLabels.length ? `top ${s.topLabels.slice(0, 3).join(', ')}` : 'no data'}.`,
  );
  if (changes) parts.push(`${changes} suggested change${changes === 1 ? '' : 's'} waiting for you.`);
  return parts.join(' ');
}

/** Ready-made playbooks — plain text the AI compiles like anything the owner writes (so they can edit numbers first). */
export const PLAYBOOK_TEMPLATES: Array<{ key: string; name: string; schedule: PlaybookSchedule; text: string }> = [
  {
    key: 'monday_review',
    name: 'Monday ad review',
    schedule: { every: 'weekly', dow: 1, hour: 9 },
    text:
      '1. Ads with ROAS below 1 that spent at least 3,000 in the last 7 days — suggest pausing them.\n' +
      '2. Campaigns with ROAS above 2.5 and at least 20 attributed orders in the last 7 days — suggest raising their budget 20%.\n' +
      '3. Top 10 ads by ROAS in the last 7 days among ads that spent at least 3,000, showing spend, attributed orders and ROAS.\n' +
      '4. Cities with a return rate above 25% and at least 20 orders in the last 14 days.',
  },
  {
    key: 'daily_spend',
    name: 'Daily spend check',
    schedule: { every: 'daily', hour: 10 },
    text:
      '1. Yesterday and today: total ad spend, net sales and blended ROAS for the store.\n' +
      '2. Ads that spent at least 2,000 in the last 2 days with no attributed orders — alert me.\n' +
      '3. Campaigns with cost per order above 1,500 in the last 3 days — alert me.',
  },
  {
    key: 'returns_watch',
    name: 'Weekly returns watch',
    schedule: { every: 'weekly', dow: 1, hour: 11 },
    text:
      '1. Return rate, cancel rate and net sales for the whole store over the last 30 days.\n' +
      '2. Cities with a return rate above 25% and at least 20 orders in the last 30 days.\n' +
      '3. Couriers by return rate over the last 30 days with at least 30 orders.\n' +
      '4. Campaigns with an attributed return rate above 30% and at least 15 attributed orders in the last 30 days.',
  },
  {
    key: 'creative_fatigue',
    name: 'Creative fatigue check',
    schedule: { every: 'weekly', dow: 4, hour: 9 },
    text:
      '1. Ads with frequency above 3 and link CTR below 1% in the last 7 days that spent at least 2,000 — alert me.\n' +
      '2. Top 10 ads by hook rate in the last 7 days among ads that spent at least 2,000, showing hook rate, link CTR and spend.\n' +
      '3. Ads with ROAS below 0.8 and frequency above 2.5 in the last 14 days — suggest pausing them.',
  },
];
