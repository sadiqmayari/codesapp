/**
 * Growth Lab autonomy gate — decides, per action, whether the team may act
 * alone, must ask, or only suggests. Pure, unit-tested.
 *
 * The tenant picks a level per role (suggest / approve / auto). Some things
 * ALWAYS ask, whatever the level: new spend, new campaigns, avatars or cloned
 * voices, a first message to a new group, and anything that failed checks.
 */
import type { Autonomy } from './gl-settings';

export interface RiskFlags {
  /** Turns an ad object on, or creates a new campaign/ad set. */
  startsSpend?: boolean;
  /** Raises spend above the weekly new-spend guardrail. */
  overSpendLimit?: boolean;
  /** First broadcast ever to this customer group. */
  firstToSegment?: boolean;
  /** Uses a presenter avatar or a cloned voice. */
  usesLikeness?: boolean;
  /** Code checks or the critic failed at least once and the fix also failed. */
  failedChecks?: boolean;
  /** Changes a live price / discount in the store. */
  changesPrice?: boolean;
}

export type GateMode = 'suggest' | 'ask' | 'auto';

export interface GateResult {
  mode: GateMode;
  reason: string | null;
}

export function resolveAutonomy(level: Autonomy, flags: RiskFlags = {}): GateResult {
  if (level === 'suggest') return { mode: 'suggest', reason: 'This role is set to Suggest' };
  if (flags.failedChecks) return { mode: 'ask', reason: 'A check failed, so a person must look at it' };
  if (flags.startsSpend) return { mode: 'ask', reason: 'Turning ads on or new campaigns always asks you' };
  if (flags.overSpendLimit) return { mode: 'ask', reason: 'Above your weekly spend limit' };
  if (flags.firstToSegment) return { mode: 'ask', reason: 'First message to this customer group always asks you' };
  if (flags.usesLikeness) return { mode: 'ask', reason: 'Avatars and cloned voices always ask you' };
  if (flags.changesPrice) return { mode: 'ask', reason: 'Store price or offer changes always ask you' };
  if (level === 'approve') return { mode: 'ask', reason: 'This role is set to Approve' };
  return { mode: 'auto', reason: null };
}

/** Work only an owner or admin may approve, reject, undo or retry: messages to customers, store edits and launch steps (they rest on the founder's cost and price). */
export const OWNER_DECIDES: ReadonlySet<string> = new Set(['broadcast', 'seo_product', 'seo_article', 'launch_step']);
