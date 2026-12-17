/**
 * Ask Growth "propose a change" — turns the model's free-form tool input into
 * the exact ChangeInput[] AdManageService accepts, or refuses with a plain
 * message. PURE (unit-tested in explore.spec.ts). Nothing here publishes: the
 * proposal goes back to the person, who reviews the preview and publishes
 * through the normal /growth/manage/publish path (logged + undoable).
 */
import { ATTRIBUTION_WINDOWS, BID_STRATEGIES, CONVERSION_EVENTS, EntityLevel, EntityPatch, OPTIMIZATION_GOALS } from '../platforms/ad-writer.types';

export type ProposedChange =
  | { kind: 'patch'; level: EntityLevel; entityId: string; patch: EntityPatch }
  | { kind: 'scale'; campaignId: string; pct: number };

export const MAX_PROPOSED = 10;
/** A single AI-proposed scale step: −80 % … +100 %. Bigger moves are a person's call in the Campaigns page. */
export const SCALE_MIN = -80;
export const SCALE_MAX = 100;

export class ProposalError extends Error {}

const LEVELS: EntityLevel[] = ['campaign', 'adset', 'ad'];
const ID = /^[\w-]{1,64}$/;

function money(v: unknown, what: string): number {
  const x = Number(v);
  if (!Number.isFinite(x) || x <= 0 || x > 1e9) throw new ProposalError(`${what} must be a number above zero`);
  return Math.round(x * 100) / 100;
}

function cleanPatch(level: EntityLevel, raw: Record<string, unknown>): EntityPatch {
  const p: EntityPatch = {};
  if (raw.status != null) {
    if (raw.status !== 'ACTIVE' && raw.status !== 'PAUSED') throw new ProposalError('status must be ACTIVE or PAUSED');
    p.status = raw.status;
  }
  if (raw.name != null) {
    const name = String(raw.name).trim();
    if (!name || name.length > 400) throw new ProposalError('Names must be 1–400 characters');
    p.name = name;
  }
  if (level !== 'ad') {
    if (raw.dailyBudget != null) p.dailyBudget = money(raw.dailyBudget, 'Daily budget');
    if (raw.lifetimeBudget != null) p.lifetimeBudget = money(raw.lifetimeBudget, 'Lifetime budget');
    if (p.dailyBudget != null && p.lifetimeBudget != null) throw new ProposalError('Set a daily OR a lifetime budget, not both');
    if (raw.bidStrategy != null) {
      if (!(BID_STRATEGIES as readonly string[]).includes(String(raw.bidStrategy))) throw new ProposalError(`bidStrategy must be one of ${BID_STRATEGIES.join(', ')}`);
      p.bidStrategy = raw.bidStrategy as EntityPatch['bidStrategy'];
    }
    if (raw.bidAmount != null) p.bidAmount = money(raw.bidAmount, 'Cost goal');
    if (raw.roasFloor != null) {
      const r = Number(raw.roasFloor);
      if (!Number.isFinite(r) || r <= 0 || r > 100) throw new ProposalError('ROAS goal must be between 0 and 100');
      p.roasFloor = Math.round(r * 100) / 100;
    }
    if (raw.endTime !== undefined) {
      if (raw.endTime === null || raw.endTime === '') p.endTime = null;
      else {
        const t = Date.parse(String(raw.endTime));
        if (!Number.isFinite(t) || t < Date.now()) throw new ProposalError('End date must be in the future');
        p.endTime = new Date(t).toISOString();
      }
    }
  }
  if (level === 'adset') {
    if (raw.optimizationGoal != null) {
      if (!(OPTIMIZATION_GOALS as readonly string[]).includes(String(raw.optimizationGoal))) throw new ProposalError(`optimizationGoal must be one of ${OPTIMIZATION_GOALS.join(', ')}`);
      p.optimizationGoal = raw.optimizationGoal as EntityPatch['optimizationGoal'];
    }
    if (raw.conversionEvent != null) {
      if (!(CONVERSION_EVENTS as readonly string[]).includes(String(raw.conversionEvent))) throw new ProposalError(`conversionEvent must be one of ${CONVERSION_EVENTS.join(', ')}`);
      p.conversionEvent = String(raw.conversionEvent);
    }
    if (raw.attributionWindow != null) {
      if (!(ATTRIBUTION_WINDOWS as readonly string[]).includes(String(raw.attributionWindow))) throw new ProposalError(`attributionWindow must be one of ${ATTRIBUTION_WINDOWS.join(', ')}`);
      p.attributionWindow = raw.attributionWindow as EntityPatch['attributionWindow'];
    }
  }
  if (!Object.keys(p).length) throw new ProposalError(`Nothing to change on this ${level === 'adset' ? 'ad set' : level} (ads can only be paused, turned on or renamed)`);
  return p;
}

/** Validate the model's proposal. Throws ProposalError (returned to the model so it can fix it). */
export function sanitizeProposal(raw: unknown): ProposedChange[] {
  const list = Array.isArray(raw) ? raw : [];
  if (!list.length) throw new ProposalError('Propose at least one change');
  if (list.length > MAX_PROPOSED) throw new ProposalError(`At most ${MAX_PROPOSED} changes in one proposal`);
  const out: ProposedChange[] = [];
  const seen = new Set<string>();
  for (const c of list as Array<Record<string, unknown>>) {
    if (c?.kind === 'scale') {
      const id = String(c.campaignId ?? '');
      if (!ID.test(id)) throw new ProposalError('scale needs a campaignId');
      const pct = Math.round(Number(c.pct));
      if (!Number.isFinite(pct) || pct === 0) throw new ProposalError('scale needs a non-zero pct');
      if (pct < SCALE_MIN || pct > SCALE_MAX) throw new ProposalError(`One step can change a budget by ${SCALE_MIN}% to +${SCALE_MAX}% — propose a smaller step`);
      if (seen.has(`campaign:${id}`)) throw new ProposalError('Each object can appear only once');
      seen.add(`campaign:${id}`);
      out.push({ kind: 'scale', campaignId: id, pct });
      continue;
    }
    const level = String(c?.level ?? '') as EntityLevel;
    if (!LEVELS.includes(level)) throw new ProposalError('level must be campaign, adset or ad');
    const id = String(c.entityId ?? '');
    if (!ID.test(id)) throw new ProposalError('entityId is required (use the id from explore results)');
    const patch = cleanPatch(level, (c.patch ?? {}) as Record<string, unknown>);
    if (seen.has(`${level}:${id}`)) throw new ProposalError('Each object can appear only once');
    seen.add(`${level}:${id}`);
    out.push({ kind: 'patch', level, entityId: id, patch });
  }
  return out;
}

/** True when any change would start (or restart) spending. */
export function startsSpend(changes: ProposedChange[]): boolean {
  return changes.some((c) => c.kind === 'patch' && c.patch.status === 'ACTIVE');
}
