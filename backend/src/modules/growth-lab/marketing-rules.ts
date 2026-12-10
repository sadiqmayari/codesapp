/**
 * Growth Lab code checks — what a draft must pass before anyone sees it.
 * The AI never decides these; code does. Pure, unit-tested.
 */

export interface CheckResult {
  ok: boolean;
  problems: string[];
}

const ok = (problems: string[]): CheckResult => ({ ok: problems.length === 0, problems });

/** Every money amount written in a text ("Rs 4,499", "PKR 3999", "₨ 1,200", "4,499/-"). */
export function findPrices(text: string): number[] {
  const out: number[] = [];
  const re = /(?:rs\.?|pkr|₨|\$|usd|aed|sar)\s*([0-9][0-9,]*(?:\.\d+)?)|([0-9][0-9,]{2,}(?:\.\d+)?)\s*(?:\/-|rs\b|pkr\b|rupees)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const v = Number((m[1] ?? m[2] ?? '').replace(/,/g, ''));
    if (Number.isFinite(v) && v > 0) out.push(v);
  }
  return out;
}

/** "% off" style percentages in a text. */
export function findPercents(text: string): number[] {
  const out: number[] = [];
  const re = /(\d{1,2})\s*%/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push(Number(m[1]));
  return out;
}

/**
 * Every price in the text must be a real store price, or that price with a
 * discount inside the tenant's limit (± Rs 1 for rounding). `allowed` = the
 * live prices of the products this piece is about (compare-at included).
 */
export function checkPrices(text: string, allowed: number[], maxDiscountPct: number): CheckResult {
  const prices = findPrices(text);
  if (!prices.length) return ok([]);
  const problems: string[] = [];
  for (const p of prices) {
    const exact = allowed.some((a) => Math.abs(a - p) <= 1);
    const discounted = allowed.some((a) => p < a && p >= a * (1 - maxDiscountPct / 100) - 1);
    if (!exact && !discounted) {
      problems.push(
        allowed.length
          ? `Mentions ${fmt(p)}, but the store price is ${allowed.map(fmt).join(' / ')}`
          : `Mentions ${fmt(p)}, but no store price is linked to this piece`,
      );
    }
  }
  return ok(problems);
}

export function checkPercents(text: string, maxDiscountPct: number): CheckResult {
  const over = findPercents(text).filter((p) => /off|discount|sale|kam|chhoot|flat/i.test(text) && p > maxDiscountPct);
  return ok(over.length ? [`Offers ${Math.max(...over)}% off, above your ${maxDiscountPct}% limit`] : []);
}

export function checkBanned(text: string, banned: string[]): CheckResult {
  const low = text.toLowerCase();
  const hits = banned.filter((w) => w && new RegExp(`(^|[^\\p{L}])${escapeRe(w)}($|[^\\p{L}])`, 'u').test(low));
  return ok(hits.length ? [`Uses words your brand bans: ${hits.join(', ')}`] : []);
}

export interface StoreFacts {
  /** The store charges for delivery (so "free delivery" is false). */
  chargesDelivery: boolean;
  /** Cash on delivery is offered. */
  offersCod: boolean;
}

/** Promises a text makes that the store must actually keep. */
export function checkPromises(text: string, f: StoreFacts): CheckResult {
  const low = text.toLowerCase();
  const problems: string[] = [];
  if (f.chargesDelivery && /free (home )?(delivery|shipping)|delivery free|free deliver/.test(low)) {
    problems.push('Promises free delivery, but the store charges for delivery');
  }
  if (!f.offersCod && /cash on delivery|\bcod\b/.test(low)) problems.push('Mentions cash on delivery, which the store does not offer');
  if (/guarantee(d)? (results|weight loss|cure)|100% (cure|results)/.test(low)) problems.push('Makes a guaranteed-results claim');
  return ok(problems);
}

/** Out-of-stock products may not be promoted. */
export function checkStock(items: Array<{ title: string; available: number | null }>): CheckResult {
  const out = items.filter((i) => i.available != null && i.available <= 0).map((i) => i.title);
  return ok(out.length ? [`Promotes out-of-stock items: ${out.join(', ')}`] : []);
}

/** A competitor's name, logo text or handle may never appear in our creative. */
export function checkCompetitorMentions(text: string, competitorNames: string[]): CheckResult {
  const low = text.toLowerCase();
  const hits = competitorNames.filter((n) => n.trim().length >= 3 && low.includes(n.trim().toLowerCase()));
  return ok(hits.length ? [`Names a competitor: ${hits.join(', ')}`] : []);
}

export interface BroadcastFacts {
  templateStatus: string;
  sendable: number;
  /** Contacts in the audience messaged by a marketing broadcast inside the gap. */
  recentlyMessaged: number;
}

export function checkBroadcast(b: BroadcastFacts): CheckResult {
  const problems: string[] = [];
  if (b.templateStatus !== 'approved') problems.push('The WhatsApp template is not approved by Meta');
  if (b.sendable <= 0) problems.push('Nobody in this group can receive it (blocked, opted out or no phone)');
  if (b.sendable > 0 && b.recentlyMessaged / b.sendable > 0.5) problems.push('Most of this group got a broadcast recently');
  return ok(problems);
}

export interface AdChangeFacts {
  /** Current daily budget of the object (null = not budget-owning). */
  currentBudget: number | null;
  newBudget: number | null;
  maxStepPct: number;
  /** Total daily spend of managed objects after this change. */
  dailySpendAfter: number;
  maxDailySpend: number;
  /** Platform preview error, if any. */
  previewError: string | null;
}

export function checkAdChange(a: AdChangeFacts): CheckResult {
  const problems: string[] = [];
  if (a.previewError) problems.push(a.previewError);
  if (a.currentBudget != null && a.newBudget != null && a.currentBudget > 0) {
    const step = ((a.newBudget - a.currentBudget) / a.currentBudget) * 100;
    if (step > a.maxStepPct + 0.5) problems.push(`Budget step +${Math.round(step)}% is above your ${a.maxStepPct}% limit`);
  }
  if (a.maxDailySpend > 0 && a.dailySpendAfter > a.maxDailySpend) problems.push(`Daily spend would be ${fmt(a.dailySpendAfter)}, above your cap ${fmt(a.maxDailySpend)}`);
  return ok(problems);
}

export const POST_LIMITS = { instagram: 2200, facebook: 63206, hashtags: 30 };

export function checkPostText(text: string, platforms: Array<'facebook' | 'instagram'>): CheckResult {
  const problems: string[] = [];
  if (!text.trim()) problems.push('Caption is empty');
  if (platforms.includes('instagram') && text.length > POST_LIMITS.instagram) problems.push(`Instagram caption is ${text.length} characters (max 2,200)`);
  const tags = text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  if (tags.length > POST_LIMITS.hashtags) problems.push(`${tags.length} hashtags (Instagram allows 30)`);
  return ok(problems);
}

/** Merge several check results into one. */
export function mergeChecks(...rs: CheckResult[]): CheckResult {
  return ok(rs.flatMap((r) => r.problems));
}

function fmt(n: number): string {
  return `Rs ${Math.round(n).toLocaleString('en-US')}`;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
