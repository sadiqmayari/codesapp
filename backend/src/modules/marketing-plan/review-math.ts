/**
 * The weekly review's rules: why sales are off target, and what needs a person.
 * Rules, not AI. Pure, unit-tested (review-math.spec.ts).
 *
 * `text` never holds a rupee amount: it is read by people who may not see them.
 * Amounts travel in `amount` only, and hideReview takes them out.
 */
import { costOver, PlanGap } from '../growth/targets/plan-gap';
import type { Step } from './calendar-math';

export interface Reason {
  key: string;
  tone: 'bad' | 'warn' | 'info';
  text: string;
  /** Base currency; what it is worth, when that is known. */
  amount: number | null;
  links: Array<{ label: string; href: string }>;
}

export interface ReviewProduct {
  key: string;
  title: string;
  units: number;
  /** Units up to yesterday. */
  sold: number;
  /** Share of the month's target that is due by now. */
  due: number;
  spend: number;
  adBudget: number | null;
  stock: number | null;
  segment: { id: number; name: string } | null;
}

export interface ReasonInput {
  month: string;
  running: boolean;
  gaps: PlanGap[];
  products: ReviewProduct[];
  stopped: Array<{ id: string; name: string; before: number; orders: number }>;
  opportunities: Array<{ id: string; kind: string; title: string; impact: number | null }>;
  content: { made: number; target: number | null; due: number } | null;
  reachMissing: boolean;
  learningsOwed: string[];
  events: Array<{ id: number; title: string; inDays: number; steps: Step[] }>;
  onQuietDays: Array<{ title: string; day: string; quiet: string; href: string }>;
}

const pc = (v: number) => `${Math.round(v * 100)}%`;
const PART_TEXT = {
  orders: ['fewer orders than planned', 'more orders than planned'],
  aov: ['smaller orders than usual', 'bigger orders than usual'],
  discounts: ['more discounts than usual', 'fewer discounts than usual'],
  cancelled: ['more cancelled orders than usual', 'fewer cancelled orders than usual'],
  returned: ['more returns than usual', 'fewer returns than usual'],
} as const;

/** "mostly fewer orders than planned" for the part that pulls hardest the same way as the gap. */
export function mainCause(g: PlanGap): string | null {
  const down = g.gap < 0;
  const top = g.parts.filter((p) => (down ? p.value < 0 : p.value > 0)).sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
  return top ? PART_TEXT[top.key][down ? 0 : 1] : null;
}

export function reasonsOf(x: ReasonInput): Reason[] {
  const out: Reason[] = [];
  const brands = x.gaps.filter((g) => g.brandId !== 0);
  const shown = brands.length > 1 ? brands : x.gaps.filter((g) => g.brandId === 0);
  for (const g of shown) {
    if (!(g.expected > 0)) continue;
    const off = g.actual / g.expected - 1;
    if (off >= -0.05) continue;
    const who = g.brandId ? g.name : 'Sales';
    const cause = mainCause(g);
    out.push({
      key: `gap:${g.brandId}`, tone: 'bad', amount: g.gap, links: [{ label: 'Targets', href: '/marketing-plan?tab=targets' }],
      text: `${who} ${g.brandId ? 'is' : 'are'} ${pc(-off)} ${x.running ? 'behind the daily pace' : 'under target'}${cause ? `, mostly ${cause}` : ''}.`,
    });
  }
  const all = x.gaps.find((g) => g.brandId === 0);
  for (const k of ['discounts', 'cancelled', 'returned'] as const) {
    const s = all?.losses[k];
    // Returns of a running month are still coming in: only say it when they are already above usual.
    if (!all || !s || s.now - s.usual < 0.03) continue;
    const noun = { discounts: 'Discounts take', cancelled: 'Cancelled orders are', returned: 'Returns are' }[k];
    out.push({ key: `loss:${k}`, tone: 'bad', amount: -(s.now - s.usual) * all.gross, text: `${noun} ${pc(s.now)} of gross sales, usually ${pc(s.usual)}.`, links: [{ label: 'Orders', href: k === 'cancelled' ? '/orders/analytics' : '/growth/customers' }] });
  }
  for (const p of x.products) {
    const due = p.units * p.due;
    const links: Reason['links'] = [{ label: 'Targets', href: '/marketing-plan?tab=targets' }];
    if (x.running && due >= 5 && p.sold < due * 0.8) {
      if (p.segment) links.push({ label: `Message "${p.segment.name}"`, href: `/broadcasts/new?segment=${p.segment.id}` });
      out.push({ key: `product:${p.key}`, tone: 'warn', amount: null, text: `${p.title}: ${Math.round(p.sold).toLocaleString('en-US')} sold, ${Math.round(due).toLocaleString('en-US')} due by now.`, links });
    }
    const over = costOver(p);
    if (over != null) out.push({ key: `cost:${p.key}`, tone: 'warn', amount: -(p.spend - ((p.adBudget as number) / p.units) * p.sold), text: `${p.title}: ads cost ${pc(over)} more per unit sold than planned.`, links: [{ label: 'Ads', href: '/growth/campaigns' }] });
    const left = p.units - p.sold;
    if (x.running && p.stock != null && left > 0 && p.stock < left) out.push({ key: `stock:${p.key}`, tone: 'bad', amount: null, text: `${p.title}: ${p.stock.toLocaleString('en-US')} in stock, ${Math.round(left).toLocaleString('en-US')} still to sell this month.`, links: [{ label: 'Reorder', href: '/inventory/reorder' }] });
  }
  const gone = x.stopped.reduce((a, s) => a + s.before, 0);
  if (x.stopped.length) {
    const names = x.stopped.slice(0, 2).map((s) => s.name).join(', ');
    out.push({ key: 'ads:stopped', tone: 'warn', amount: gone, text: `${x.stopped.length} ${x.stopped.length === 1 ? 'campaign' : 'campaigns'} that brought orders the week before did not run last week: ${names}${x.stopped.length > 2 ? ' and others' : ''}.`, links: [{ label: 'Campaigns', href: '/growth/campaigns' }] });
  }
  for (const o of x.opportunities) out.push({ key: `opp:${o.id}`, tone: 'info', amount: o.impact, text: `${o.title}.`.replace(/([.!?])\.$/, '$1'), links: [{ label: 'Growth', href: '/growth' }] });
  const c = x.content;
  if (x.running && c?.target && c.due >= 0.1 && c.made < c.target * c.due * 0.8) out.push({ key: 'content', tone: 'warn', amount: null, text: `Content: ${c.made} approved, about ${Math.round(c.target * c.due)} due by now.`, links: [{ label: 'Content', href: '/content' }] });
  for (const e of x.events) {
    const weak = e.steps.filter((s) => s.state === 'warn');
    if (weak.length) out.push({ key: `event:${e.id}`, tone: 'warn', amount: null, text: `${e.title} ${e.inDays <= 0 ? 'is running' : `starts in ${e.inDays} ${e.inDays === 1 ? 'day' : 'days'}`}. ${weak.map((s) => `${STEP_NAME[s.key]}: ${s.text.charAt(0).toLowerCase()}${s.text.slice(1)}`).join('. ')}.`, links: [{ label: 'Campaign', href: `/marketing-plan?event=${e.id}` }] });
  }
  for (const q of x.onQuietDays) out.push({ key: `quiet:${q.day}:${q.title}`.slice(0, 120), tone: 'warn', amount: null, text: `"${q.title}" is planned for ${q.quiet}, a quiet day.`, links: [{ label: 'Open', href: q.href }] });
  if (x.reachMissing) out.push({ key: 'reach', tone: 'info', amount: null, text: 'Last month has no organic reach yet. The month closes on the 5th.', links: [{ label: 'Scorecard', href: '/marketing-plan' }] });
  if (x.learningsOwed.length) out.push({ key: 'learning', tone: 'info', amount: null, text: `No learning yet this month from ${list(x.learningsOwed)}.`, links: [{ label: 'Learnings', href: '/marketing-plan?tab=learnings' }] });
  const rank = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone] || Math.abs(b.amount ?? 0) - Math.abs(a.amount ?? 0)).slice(0, 20);
}

const STEP_NAME: Record<Step['key'], string> = { plan: 'Days', brief: 'Brief', content: 'Content', stock: 'Stock', live: 'Live', result: 'Result' };
const list = (a: string[]) => (a.length > 3 ? `${a.slice(0, 3).join(', ')} and ${a.length - 3} more` : a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0]);

/** Two or three plain sentences for the top of the page and the email. No amounts. */
export function summaryOf(x: { running: boolean; monthName: string; gaps: PlanGap[]; reasons: Reason[] }): string {
  const all = x.gaps.find((g) => g.brandId === 0);
  const say: string[] = [];
  if (!all || !(all.expected > 0)) say.push(`There is no sales target for ${x.monthName}.`);
  else {
    const at = all.actual / all.expected;
    say.push(x.running ? `${x.monthName} sales are at ${pc(at)} of where they should be by now.` : `${x.monthName} ended at ${pc(at)} of its sales target.`);
    const cause = Math.abs(at - 1) >= 0.05 ? mainCause(all) : null;
    if (cause) say.push(`The main reason: ${cause}.`);
  }
  const need = x.reasons.filter((r) => r.tone !== 'info').length;
  say.push(need ? `${need} ${need === 1 ? 'thing needs' : 'things need'} attention.` : 'Nothing urgent needs attention.');
  return say.join(' ');
}

/** The Monday of a day's week. */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
}

/** In the first three days a month says nothing yet: look at the one that just ended. */
export function reviewMonth(today: string): string {
  if (Number(today.slice(8)) > 3) return today.slice(0, 7);
  return new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
}
