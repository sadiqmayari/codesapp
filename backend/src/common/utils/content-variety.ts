/**
 * Content variety — the shared "don't repeat yourself" rules for anything that
 * writes content on a schedule (Creative studio for CodesApp's own channels,
 * Growth Lab for every tenant). Pure, no I/O, unit-tested.
 */

/**
 * Weighted pick from a mix that never chooses the same key 3 times in a row and
 * leans away from keys already over their share in the recent picks.
 * `recent` = newest first. `rand` in [0,1) — injectable for tests.
 */
export function pickFromMix<K extends string>(keys: readonly K[], mix: Record<K, number>, recent: K[], rand: number): K {
  const last2 = recent.slice(0, 2);
  const blocked = last2.length === 2 && last2[0] === last2[1] ? last2[0] : null;
  const total = keys.reduce((a, k) => a + Math.max(0, mix[k] ?? 0), 0) || 1;
  const recentN = recent.slice(0, 10);
  const weights = keys.map((k) => {
    if (k === blocked) return 0;
    const share = Math.max(0, mix[k] ?? 0) / total;
    const seen = recentN.length ? recentN.filter((r) => r === k).length / recentN.length : 0;
    // Under its share → boosted, over → damped.
    return share * Math.max(0.2, 1 + (share - seen) * 2);
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return keys.find((k) => k !== blocked) ?? keys[0];
  let r = rand * sum;
  for (let i = 0; i < keys.length; i += 1) {
    r -= weights[i];
    if (r < 0) return keys[i];
  }
  return keys[keys.length - 1];
}

export interface SayingLite {
  id: number;
  used_count: number;
  last_used_at: Date | null;
}

/** Least-used item, oldest use first, skipping the ones used in the last few posts. */
export function pickSaying<T extends SayingLite>(sayings: T[], recentIds: number[]): T | null {
  if (!sayings.length) return null;
  const pool = sayings.filter((s) => !recentIds.includes(s.id));
  const list = pool.length ? pool : sayings;
  return [...list].sort((a, b) => {
    if (a.used_count !== b.used_count) return a.used_count - b.used_count;
    const at = a.last_used_at?.getTime() ?? 0;
    const bt = b.last_used_at?.getTime() ?? 0;
    return at - bt || a.id - b.id;
  })[0];
}

/** Theme of a fact key: "chats_peak_hour" → "chats", "city_rto:lahore" → "city". */
export function factFamily(key: string): string {
  return key.split(/[:_]/)[0] ?? key;
}

/**
 * Facts offered to a writer for the next piece, so two pieces in a row don't
 * tell the same story. `recentUsed` = fact keys of earlier pieces, newest first.
 * Drops any fact used in the last `keyWindow` pieces and any fact whose theme
 * (factFamily) was used in the last `familyWindow`. If that leaves fewer than
 * `min`, the least recently used facts come back.
 */
export function freshFacts<T extends { key: string }>(
  facts: T[],
  recentUsed: string[][],
  opts: { keyWindow?: number; familyWindow?: number; min?: number } = {},
): T[] {
  const keyWindow = opts.keyWindow ?? 6;
  const familyWindow = opts.familyWindow ?? 2;
  const min = opts.min ?? 3;
  const usedKeys = new Set(recentUsed.slice(0, keyWindow).flat());
  const usedFamilies = new Set(recentUsed.slice(0, familyWindow).flat().map(factFamily));
  const fresh = facts.filter((f) => !usedKeys.has(f.key) && !usedFamilies.has(factFamily(f.key)));
  if (fresh.length >= min) return fresh;
  const lastUse = (key: string) => {
    const i = recentUsed.findIndex((keys) => keys.includes(key));
    return i < 0 ? Number.POSITIVE_INFINITY : i;
  };
  const rest = facts.filter((f) => !fresh.includes(f)).sort((a, b) => lastUse(b.key) - lastUse(a.key));
  return [...fresh, ...rest.slice(0, min - fresh.length)];
}

export const FACT_MIN_TENANTS = 3;
export const FACT_MIN_SAMPLE = 200;

/** A cross-tenant number is shareable only when enough stores and records sit behind it. */
export function factShareable(tenants: number, sample: number): boolean {
  return tenants >= FACT_MIN_TENANTS && sample >= FACT_MIN_SAMPLE;
}
