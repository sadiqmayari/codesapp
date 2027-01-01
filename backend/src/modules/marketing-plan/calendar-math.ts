/** Calendar rules. Pure, unit-tested (calendar-math.spec.ts). */
import type { Occasion } from './occasions';

export const CAMPAIGN_TYPES = ['macro', 'micro', 'sale', 'gift', 'campaign'] as const;
export type CampaignType = (typeof CAMPAIGN_TYPES)[number];
export const LINK_KINDS = ['ad_campaign', 'content', 'post', 'social_post', 'broadcast', 'pr'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

const DAY = 86_400_000;
const t = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const daysOf = (from: string, to: string) => Math.round((t(to) - t(from)) / DAY) + 1;
export const shiftDay = (d: string, n: number) => new Date(t(d) + n * DAY).toISOString().slice(0, 10);

export function rangeProblem(from: string, to: string): string | null {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(from) || !/^20\d{2}-\d{2}-\d{2}$/.test(to) || Number.isNaN(t(from)) || Number.isNaN(t(to)) || shiftDay(from, 0) !== from || shiftDay(to, 0) !== to) return 'Pick real dates.';
  if (to < from) return 'The last day is before the first.';
  return daysOf(from, to) > 92 ? 'A campaign can run for three months at most.' : null;
}

/** The same number of days right before. */
export const before = (from: string, to: string) => ({ from: shiftDay(from, -daysOf(from, to)), to: shiftDay(from, -1) });

/** Ready-made occasions with this workspace's corrections; hidden ones are left out unless asked for. */
export function mergeOccasions(list: Occasion[], own: Array<{ template_key: string | null; from: string; to: string; quiet: boolean; hidden: boolean }>): Array<Occasion & { changed: boolean; hidden: boolean }> {
  return list
    .map((o) => {
      const x = own.find((e) => e.template_key === o.key);
      return x ? { ...o, from: x.from, to: x.to, quiet: x.quiet, moon: o.moon && x.from === o.from && x.to === o.to, hidden: x.hidden, changed: x.from !== o.from || x.to !== o.to || x.quiet !== o.quiet } : { ...o, hidden: false, changed: false };
    })
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}

const STOP = new Set(['sale', 'sales', 'campaign', 'ad', 'ads', 'new', 'the', 'and', 'for', 'copy', 'day', 'bundle', 'launch', 'product', 'with', 'existing']);
export function words(s: string): Set<string> {
  return new Set(s.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w) && !/^20\d\d$/.test(w)));
}
/** Share of the campaign's own words found in another name (0 when it only has common words). */
export function nameMatch(title: string, other: string): number {
  const a = words(title);
  if (!a.size) return 0;
  const b = words(other);
  return [...a].filter((w) => b.has(w)).length / a.size;
}

export type StepState = 'done' | 'warn' | 'todo';
export interface Step { key: 'plan' | 'brief' | 'content' | 'stock' | 'live' | 'result'; state: StepState; text: string }

export interface StepInput {
  today: string;
  from: string;
  to: string;
  datesOpen: boolean;
  brief: boolean;
  /** null = nothing linked. */
  content: { ready: number; total: number } | null;
  /** Counted products only. null = stock is not known. */
  stock: { short: Array<{ title: string; days: number }>; checked: number } | null;
  linked: number;
}

/** Where a campaign stands, in the order the work happens. */
export function steps(x: StepInput): Step[] {
  const started = x.today >= x.from;
  const over = x.today > x.to;
  const days = daysOf(x.from, x.to);
  const near = !over && t(x.from) - t(x.today) <= 7 * DAY;
  const late = (s: boolean): StepState => (s ? 'done' : near ? 'warn' : 'todo');
  const c = x.content;
  return [
    { key: 'plan', state: x.datesOpen ? 'warn' : 'done', text: x.datesOpen ? 'The days are not fixed yet' : `${days} ${days === 1 ? 'day' : 'days'}` },
    { key: 'brief', state: over ? (x.brief ? 'done' : 'todo') : late(x.brief), text: x.brief ? 'Written' : 'Not written yet' },
    { key: 'content', state: !c || !c.total ? (over ? 'todo' : late(false)) : c.ready >= c.total ? 'done' : over ? 'todo' : near ? 'warn' : 'todo', text: !c ? 'No content linked' : !c.total ? 'No pieces planned yet' : `${c.ready} of ${c.total} approved` },
    {
      key: 'stock', state: over ? 'done' : !x.stock || !x.stock.checked ? 'todo' : x.stock.short.length ? 'warn' : 'done',
      text: over ? 'Over' : !x.stock || !x.stock.checked ? 'Not known' : x.stock.short.length ? x.stock.short.map((s) => `${s.title}: ${s.days} of ${days} days`).join(', ') : 'Enough for every day',
    },
    { key: 'live', state: started ? (x.linked || over ? 'done' : 'warn') : 'todo', text: over ? 'Ended' : started ? (x.linked ? 'Running' : 'Running, but no ads, posts or broadcast are linked') : `Starts in ${daysOf(x.today, x.from) - 1} ${daysOf(x.today, x.from) === 2 ? 'day' : 'days'}` },
    { key: 'result', state: over ? 'done' : 'todo', text: over ? 'Ready' : 'After the last day' },
  ];
}

/** Selling days the stock covers during the campaign, at the usual pace lifted by what these days are expected to add. */
export function coverDays(ready: number, soldPerDay: number, uplift: number): number | null {
  const pace = soldPerDay * (1 + uplift);
  return pace > 0 ? Math.floor(ready / pace) : null;
}

/** Extra weight of each day in a month's target. Overlapping campaigns: the strongest counts, they don't multiply. */
export function dayBoosts(events: Array<{ from: string; to: string; uplift: number | null }>, days: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of events) {
    if (e.uplift == null || e.uplift === 0) continue;
    const w = Math.max(0.1, 1 + e.uplift);
    for (const d of days) if (d >= e.from && d <= e.to) out[d] = e.uplift > 0 ? Math.max(out[d] ?? 1, w) : out[d] ?? w;
  }
  return out;
}
