/**
 * Creative lab scoring — ranks ads by what customers DID, not likes.
 * Pure, unit-tested.
 *
 *  hook rate  = 3-second views ÷ impressions (video only)
 *  hold rate  = ThruPlays ÷ 3-second views
 *  CTR        = link clicks ÷ impressions
 *  exp. ROAS  = expected net (after returns, Growth p_deliver) ÷ spend
 *
 * An ad is judged only after it spent enough to mean something (minSpend).
 */

export interface AdStats {
  id: string;
  name: string;
  spend: number;
  impressions: number;
  video3s: number;
  thruplay: number;
  linkClicks: number;
  orders: number;
  expected: number;
  net: number;
  fatigued?: boolean;
}

export type CreativeVerdict = 'winner' | 'promising' | 'testing' | 'loser' | 'fatigued';

export interface ScoredAd extends AdStats {
  hookRate: number | null;
  holdRate: number | null;
  ctr: number | null;
  expRoas: number | null;
  cpa: number | null;
  score: number;
  verdict: CreativeVerdict;
}

const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);

/** Percentile rank of v among vals (0..1). */
function prank(v: number | null, vals: number[]): number {
  if (v == null || !vals.length) return 0.5;
  const below = vals.filter((x) => x < v).length;
  const eq = vals.filter((x) => x === v).length;
  return (below + eq / 2) / vals.length;
}

export function scoreCreatives(ads: AdStats[], breakEvenRoas: number | null, minSpend: number): ScoredAd[] {
  const be = breakEvenRoas && breakEvenRoas > 0 ? breakEvenRoas : 2;
  const base = ads.map((a) => ({
    ...a,
    hookRate: a.video3s > 0 ? pct(a.video3s, a.impressions) : null,
    holdRate: a.video3s > 0 ? pct(a.thruplay, a.video3s) : null,
    ctr: pct(a.linkClicks, a.impressions),
    expRoas: a.spend > 0 ? a.expected / a.spend : null,
    cpa: a.orders >= 0.5 ? a.spend / a.orders : null,
  }));
  const judged = base.filter((a) => a.spend >= minSpend);
  const hooks = judged.map((a) => a.hookRate).filter((x): x is number => x != null);
  const ctrs = judged.map((a) => a.ctr).filter((x): x is number => x != null);
  return base
    .map((a) => {
      // Sales count most; attention signals break ties and judge early tests.
      const roasPart = a.expRoas == null ? 0.5 : Math.min(1, a.expRoas / (be * 1.6));
      const score = Math.round(100 * (0.6 * roasPart + 0.25 * prank(a.hookRate, hooks) + 0.15 * prank(a.ctr, ctrs)));
      let verdict: CreativeVerdict;
      if (a.spend < minSpend) verdict = 'testing';
      else if (a.fatigued) verdict = 'fatigued';
      else if (a.expRoas != null && a.expRoas >= be * 1.3 && a.orders >= 3) verdict = 'winner';
      else if (a.expRoas != null && a.expRoas < be * 0.7) verdict = 'loser';
      else verdict = 'promising';
      return { ...a, score, verdict };
    })
    .sort((x, y) => (x.spend >= minSpend ? 0 : 1) - (y.spend >= minSpend ? 0 : 1) || y.score - x.score);
}

/** Tags the vision pass may set on a creative (the recipe is built from these). */
export const CREATIVE_TAGS = {
  format: ['talking_head', 'ugc', 'product_closeup', 'model_wearing', 'unboxing', 'slideshow', 'static', 'carousel', 'text_only', 'before_after', 'tutorial'],
  hook: ['price_first', 'offer_first', 'problem_first', 'question', 'social_proof', 'new_arrival', 'urgency', 'story', 'none'],
  talent: ['person_face', 'hands_only', 'no_person'],
  text: ['captions', 'big_text_overlay', 'no_text'],
  length: ['under_15s', '15_30s', '30_60s', 'over_60s', 'static'],
} as const;

export type TagSet = Partial<Record<keyof typeof CREATIVE_TAGS, string>>;

export interface RecipeLine {
  dimension: keyof typeof CREATIVE_TAGS;
  value: string;
  /** Average score of ads with this tag vs all judged ads. */
  lift: number;
  ads: number;
}

/**
 * The winning recipe: for each tag dimension, the value whose ads score best,
 * with at least `minAds` judged ads behind it and a lift of ≥10%.
 */
export function buildRecipe(items: Array<{ score: number; verdict: CreativeVerdict; tags: TagSet }>, minAds = 2): RecipeLine[] {
  const judged = items.filter((i) => i.verdict !== 'testing');
  if (judged.length < 3) return [];
  const avg = judged.reduce((a, i) => a + i.score, 0) / judged.length || 1;
  const out: RecipeLine[] = [];
  for (const dim of Object.keys(CREATIVE_TAGS) as Array<keyof typeof CREATIVE_TAGS>) {
    const groups = new Map<string, number[]>();
    for (const i of judged) {
      const v = i.tags[dim];
      if (!v) continue;
      groups.set(v, [...(groups.get(v) ?? []), i.score]);
    }
    let best: RecipeLine | null = null;
    for (const [value, scores] of groups) {
      if (scores.length < minAds) continue;
      const lift = scores.reduce((a, b) => a + b, 0) / scores.length / avg;
      if (lift >= 1.1 && (!best || lift > best.lift)) best = { dimension: dim, value, lift: Math.round(lift * 100) / 100, ads: scores.length };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => b.lift - a.lift);
}

/** A competitor ad that keeps running is a proven-winner signal. */
export function competitorLongRunner(startedAt: Date | null, lastSeen: Date, active: boolean, minDays = 30): boolean {
  if (!startedAt) return false;
  const end = active ? Date.now() : lastSeen.getTime();
  return (end - startedAt.getTime()) / 86_400_000 >= minDays;
}
