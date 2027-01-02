/**
 * Organic reach from Meta. Pure, unit-tested (reach-math.spec.ts).
 * Checked against live accounts on 2027-01-02:
 * - Instagram splits reach and views by kind of content, ads apart (AD).
 * - A question may span 30 days at most, and people can't be added up over two
 *   questions. A 31-day month is therefore read without its first day.
 * - Facebook splits only views by ads or not, never people.
 */
import { dayBounds, monthDays } from '../../common/utils/sales-by-ship';

export const REACH_SOURCES = ['typed', 'reach', 'views', 'accounts'] as const;
export type ReachSource = (typeof REACH_SOURCES)[number];

export interface IgInsight { data?: Array<{ total_value?: { value?: number; breakdowns?: Array<{ results?: Array<{ dimension_values?: string[]; value?: number }> }> } }> }
export interface FbInsight { data?: Array<{ values?: Array<{ value?: unknown; is_from_ads?: string }> }> }

const DAY = 86_400;
/** Seconds since 1970. null = the month has not started. */
export function windows(month: string, offMin: number, now: Date): { people: { since: number; until: number }; views: Array<{ since: number; until: number }> } | null {
  const d = monthDays(month);
  const b = dayBounds(d.from, d.to, offMin);
  const since = Math.floor(b.from.getTime() / 1000);
  const until = Math.min(Math.floor(b.to.getTime() / 1000), Math.floor(now.getTime() / 1000));
  if (until - since < 3600) return null;
  const long = until - since > 30 * DAY;
  const people = { since: long ? until - 30 * DAY : since, until };
  return { people, views: long ? [{ since, until: until - 30 * DAY }, people] : [people] };
}

/** Kinds that are not organic: ads, and a bucket Meta itself says not to use. */
const NOT_ORGANIC = new Set(['AD', 'DEFAULT_DO_NOT_USE']);
export function splitIg(r: IgInsight): { organic: number; total: number } | null {
  const t = r.data?.[0]?.total_value;
  if (!t) return null;
  const parts = t.breakdowns?.[0]?.results ?? [];
  return { total: Number(t.value ?? 0), organic: parts.filter((p) => !NOT_ORGANIC.has(p.dimension_values?.[0] ?? '')).reduce((a, p) => a + Number(p.value ?? 0), 0) };
}

export function organicFbViews(r: FbInsight): number | null {
  const v = r.data?.[0]?.values;
  return v ? v.filter((x) => String(x.is_from_ads) === '0').reduce((a, x) => a + (Number(x.value) || 0), 0) : null;
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Which brand a Page counts for: what a person chose, else the same name, else the only brand. null = only for the whole. */
export function brandOfPage(page: { id: number; name: string }, brands: Array<{ id: number; name: string }>, chosen: Record<string, number>): number | null {
  const own = chosen[page.id];
  if (own != null) return brands.some((b) => b.id === own) ? own : null;
  const p = plain(page.name);
  const hit = brands.filter((b) => { const n = plain(b.name); return n.length > 2 && (p.includes(n) || n.includes(p)); });
  return hit.length === 1 ? hit[0].id : brands.length === 1 ? brands[0].id : null;
}

/** Meta's reasons in words a person can act on. */
export function reachError(message: string, code?: number): string {
  if (code === 10 || code === 200 || /permission/i.test(message)) return 'Meta needs one more permission (instagram_manage_insights and read_insights). Connect the account again with it.';
  if (code === 190) return 'The Meta connection has expired. Connect the account again.';
  return message.slice(0, 250);
}
