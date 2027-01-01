import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FeatureService } from '../../common/services/feature.service';
import { MailService } from '../../common/services/mail.service';
import { GROWTH_ROLES, MARKETING_PLAN_ROLES } from '../../common/auth/roles';
import { escapeHtml } from '../../common/utils/escape-html';
import { runsBackground } from '../../common/utils/process-role';
import { GrowthOpportunityService } from '../growth/services/growth-opportunity.service';
import { GrowthPlanService } from '../growth/targets/growth-plan.service';
import { PlanBriefService } from '../growth/targets/plan-brief.service';
import { InboxGateway } from '../inbox/inbox.gateway';
import { CalendarService } from './calendar.service';
import { shiftDay } from './calendar-math';
import { MarketingPlanService, Viewer } from './marketing-plan.service';
import { mondayOf, reasonsOf, reviewMonth, Reason, summaryOf } from './review-math';

const TICK_MS = 15 * 60_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const day = (s: string) => new Date(`${s}T00:00:00Z`);
const seesMoney = (role?: string) => !!role && (GROWTH_ROLES as readonly string[]).includes(role);
const short = (d: string) => day(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });

type Built = Awaited<ReturnType<ReviewService['build']>>;

/** Sales off target explained, what needs a person, and the Monday review. */
@Injectable()
export class ReviewService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReviewService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeatureService,
    private readonly plan: GrowthPlanService,
    private readonly brief: PlanBriefService,
    private readonly opps: GrowthOpportunityService,
    private readonly cards: MarketingPlanService,
    private readonly calendar: CalendarService,
    private readonly mail: MailService,
    private readonly gateway: InboxGateway,
  ) {}

  onModuleInit() {
    if (runsBackground()) this.timer = setInterval(() => void this.mondayDue(), TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** The full review with amounts. Never send it out without `hide`. */
  async build(companyId: number) {
    const { today } = await this.brief.clock(companyId);
    let month = reviewMonth(today);
    // Nothing to look back on: start with the running month.
    if (month !== today.slice(0, 7) && !(await this.plan.gaps(companyId, month)).length) month = today.slice(0, 7);
    const running = month === today.slice(0, 7);
    const week = mondayOf(today);
    const last = { from: shiftDay(week, -7), to: shiftDay(week, -1) };
    const before = { from: shiftDay(week, -14), to: shiftDay(week, -8) };
    const safe = <T,>(what: string, p: Promise<T>, d: T) => p.catch((e: Error) => { this.logger.warn(`review ${what} co=${companyId}: ${e.message}`); return d; });
    const mods = await this.features.modules(companyId);

    const [gaps, view, now, was, fresh, freshWas, spend, stopped, opps, segments, card, learn, ahead, rivals] = await Promise.all([
      this.plan.gaps(companyId, month),
      this.plan.month(companyId, month),
      this.plan.rangeTotals(companyId, last.from, last.to), this.plan.rangeTotals(companyId, before.from, before.to),
      this.plan.newCustomers(companyId, last.from, last.to), this.plan.newCustomers(companyId, before.from, before.to),
      this.adWeeks(companyId, before.from, last.from, last.to),
      safe('stopped', this.stopped(companyId, before.from, last.from, last.to), []),
      safe('opportunities', this.opps.list(companyId, { from: shiftDay(today, -28), to: shiftDay(today, -1) }), []),
      this.prisma.segment.findMany({ where: { company_id: companyId, enabled: true, stale: false, last_count: { gt: 0 } }, select: { id: true, name: true, filter: true } }),
      this.cards.scorecard(companyId, Number(month.slice(0, 4)), 0, { userId: 0, role: 'owner' }),
      this.cards.learnings(companyId, today.slice(0, 7), { userId: 0, role: 'owner' }),
      this.brief.ahead(companyId, 14),
      mods.competitor_intel ? safe('competitors', this.rivals(companyId, last.from), []) : Promise.resolve([]),
    ]);
    const buyersOf = (keys: string[]) => {
      const s = segments.find((x) => {
        const f = (x.filter ?? {}) as { boughtProducts?: unknown; notBoughtProducts?: unknown };
        return Array.isArray(f.boughtProducts) && !f.notBoughtProducts && f.boughtProducts.some((k) => keys.includes(String(k)));
      });
      return s ? { id: s.id, name: s.name } : null;
    };
    const aliases = await this.plan.productAliases(companyId, view.products.map((p) => p.key));
    const scored = card.months.find((m) => m.month === month);
    const content = scored?.kpis.find((k) => k.kpi === 'content');
    const prev = reviewMonth(`${today.slice(0, 7)}-01`);
    const soon = await Promise.all(ahead.campaigns.filter((c) => c.from <= shiftDay(today, 14)).slice(0, 8).map(async (c) => {
      const e = await this.calendar.event(companyId, c.id, { userId: 0, role: 'owner' });
      return { id: c.id, title: c.title, quiet: c.quiet, from: c.from, to: c.to, inDays: Math.round((day(c.from).getTime() - day(today).getTime()) / 86_400_000), steps: e.steps };
    }));
    const reasons = reasonsOf({
      month, running, gaps,
      products: view.products.map((p) => ({ key: p.key, title: p.title, units: p.units, sold: running ? p.soldToYesterday : p.sold, due: view.shareDone, spend: p.spend, adBudget: p.adBudget, stock: p.stock, segment: buyersOf(aliases.get(p.key) ?? [p.key]) })),
      stopped,
      // Campaigns to scale or cut, tired ads and cities that send parcels back. Set-up hints stay on the Growth page.
      opportunities: opps.filter((o) => ['cut', 'geo', 'fatigue', 'scale'].includes(o.kind)).slice(0, 4),
      content: mods.content && content?.target ? { made: content.actual ?? 0, target: content.target, due: running ? (Number(today.slice(8)) - 1) / view.needs.daysInMonth : 1 } : null,
      reachMissing: Number(today.slice(8)) <= 4 && (await this.reachMissing(companyId, card, prev)),
      learningsOwed: Number(today.slice(8)) >= 20 ? learn.people.filter((p) => p.done < learn.perLearner).map((p) => p.name) : [],
      events: soon.filter((e) => !e.quiet), // a day of silence needs no brief or content
      onQuietDays: await this.onQuietDays(companyId, ahead),
    });
    return {
      at: new Date().toISOString(), today, month, running, currency: view.currency, week: last, before,
      summary: summaryOf({ running, monthName: monthName(month), gaps, reasons }),
      score: scored?.score ?? null,
      gaps,
      numbers: { sales: now.gross, salesWas: was.gross, orders: now.orders, ordersWas: was.orders, newCustomers: fresh, newCustomersWas: freshWas, ads: spend.now, adsWas: spend.was },
      reasons, next: soon.map(({ steps: _s, ...e }) => e), rivals,
    };
  }

  private async reachMissing(companyId: number, card: { months: Array<{ month: string; kpis: Array<{ kpi: string; target: number | null; actual: number | null }>; locked: unknown }>; year: number }, prev: string) {
    const c = card.year === Number(prev.slice(0, 4)) ? card : await this.cards.scorecard(companyId, Number(prev.slice(0, 4)), 0, { userId: 0, role: 'owner' });
    const m = c.months.find((x) => x.month === prev);
    const k = m?.kpis.find((x) => x.kpi === 'reach');
    return !!m && !m.locked && !!k?.target && k.actual == null;
  }

  private async adWeeks(companyId: number, from: string, mid: string, to: string) {
    const [r] = await this.prisma.$queryRaw<Array<{ a: unknown; b: unknown }>>`
      SELECT SUM(IF(date >= ${mid}, spend_base, 0)) a, SUM(IF(date < ${mid}, spend_base, 0)) b FROM ad_insights_daily WHERE company_id = ${companyId} AND date >= ${from} AND date <= ${to}`;
    return { now: Math.round(Number(r?.a ?? 0)), was: Math.round(Number(r?.b ?? 0)) };
  }

  /** Campaigns that spent and sold in the week before, and spent nothing last week. */
  private async stopped(companyId: number, from: string, mid: string, to: string) {
    const rows = await this.prisma.$queryRaw<Array<{ id: string; name: string | null; was: unknown; orders: unknown }>>`
      SELECT i.campaign_id id, MAX(e.name) name, SUM(i.spend_base) was,
             (SELECT SUM(a.credit) FROM growth_attribution a WHERE a.company_id = ${companyId} AND a.model = 'last' AND a.win = 7 AND a.campaign_id = i.campaign_id AND a.order_date >= ${from} AND a.order_date < ${mid}) orders
        FROM ad_insights_daily i LEFT JOIN ad_entities e ON e.account_id = i.account_id AND e.level = 'campaign' AND e.external_id = i.campaign_id
       WHERE i.company_id = ${companyId} AND i.date >= ${from} AND i.date <= ${to}
       GROUP BY i.campaign_id HAVING SUM(IF(i.date >= ${mid}, i.spend_base, 0)) = 0 AND was > 0 AND orders >= 5 ORDER BY orders DESC LIMIT 10`;
    return rows.map((r) => ({ id: r.id, name: r.name ?? 'Campaign', before: Math.round(Number(r.was)), orders: Math.round(Number(r.orders)) }));
  }

  /** What competitors changed on prices and offers since last Monday. */
  private async rivals(companyId: number, from: string) {
    const rows = await this.prisma.ciEvent.findMany({ where: { company_id: companyId, kind: { in: ['price_drop', 'sale_start', 'offer'] }, at: { gte: day(from) } }, orderBy: { at: 'desc' }, take: 40, select: { competitor_id: true, title: true } });
    const names = new Map((await this.prisma.glCompetitor.findMany({ where: { company_id: companyId }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
    const seen = new Set<number>();
    return rows.filter((r) => names.has(r.competitor_id) && !seen.has(r.competitor_id) && !!seen.add(r.competitor_id)).slice(0, 4).map((r) => ({ name: names.get(r.competitor_id) as string, title: r.title }));
  }

  /** Posts and broadcasts already planned for a quiet day in the coming two weeks. */
  private async onQuietDays(companyId: number, a: Awaited<ReturnType<PlanBriefService['ahead']>>) {
    if (!a.quiet.length) return [];
    const why = (d: string) => [...a.occasions, ...a.campaigns].find((o) => o.quiet && d >= o.from && d <= o.to)?.title ?? 'a quiet day';
    const months = await Promise.all([...new Set(a.quiet.map((d) => d.slice(0, 7)))].map((m) => this.calendar.month(companyId, m)));
    return months.flatMap((m) => m.items).filter((i) => i.kind !== 'content' && a.quiet.includes(i.day) && ['scheduled', 'queued', 'draft'].includes(i.status))
      .map((i) => ({ title: i.title, day: i.day, quiet: why(i.day), href: i.kind === 'broadcast' ? '/broadcasts' : '/content/posts' }));
  }

  /** Amounts out for everyone outside Growth; growth ideas name ads and money, so they go too. */
  private hide(r: Built, viewer: Viewer): Built & { seesMoney: boolean } {
    if (seesMoney(viewer.role)) return { ...r, seesMoney: true };
    const share = (g: Built['gaps'][number]) => ({ ...g, expected: 1, actual: g.expected > 0 ? g.actual / g.expected : 0, gap: 0, gross: 0, parts: g.parts.map((p) => ({ ...p, value: g.expected > 0 ? p.value / g.expected : 0 })) });
    return {
      ...r, seesMoney: false, gaps: r.gaps.map(share),
      numbers: { ...r.numbers, sales: 0, salesWas: 0, ads: 0, adsWas: 0 },
      reasons: r.reasons.filter((x) => !x.key.startsWith('opp:') && !x.key.startsWith('ads:')).map((x) => ({ ...x, amount: null })),
    };
  }

  async review(companyId: number, viewer: Viewer, week?: string) {
    const past = await this.prisma.planReview.findMany({ where: { company_id: companyId }, orderBy: { week: 'desc' }, take: 26, select: { week: true } });
    let data: Built;
    if (week) {
      const row = /^20\d{2}-\d{2}-\d{2}$/.test(week) ? await this.prisma.planReview.findUnique({ where: { company_id_week: { company_id: companyId, week: day(week) } } }) : null;
      if (!row) throw new NotFoundException('There is no review for that week.');
      data = row.data as unknown as Built;
    } else data = await this.build(companyId);
    return { ...this.hide(data, viewer), past: past.map((p) => ymd(p.week)), stored: week ?? null };
  }

  // ── actions ────────────────────────────────────────────────────────────────

  async actions(companyId: number, viewer: Viewer) {
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [rows, people] = await Promise.all([
      this.prisma.planAction.findMany({ where: { company_id: companyId, OR: [{ done_at: null }, { done_at: { gte: since } }] }, orderBy: [{ done_at: 'asc' }, { due_on: 'asc' }, { id: 'asc' }], take: 300 }),
      this.people(companyId),
    ]);
    const edit = seesMoney(viewer.role);
    const view = rows.map((a) => ({
      id: a.id, text: a.text, reason: a.reason, sourceKey: a.source_key, userId: a.user_id, by: people.find((p) => p.id === a.user_id)?.name ?? (a.user_id ? 'A former member' : null),
      dueOn: a.due_on ? ymd(a.due_on) : null, doneAt: a.done_at, mayTick: edit || a.user_id === viewer.userId,
    }));
    // Nothing due goes last, done goes last of all.
    const order = (a: (typeof view)[number]) => `${a.doneAt ? 1 : 0}${a.dueOn ?? '9999'}`;
    return { today: (await this.brief.clock(companyId)).today, canEdit: edit, people: edit ? people : [], rows: view.sort((a, b) => order(a).localeCompare(order(b))) };
  }

  private people(companyId: number) {
    return this.prisma.user.findMany({ where: { company_id: companyId, status: 'active', role: { in: [...MARKETING_PLAN_ROLES] as never } }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
  }

  private async clean(companyId: number, d: { text?: string; userId?: number | null; dueOn?: string | null }) {
    if (d.text !== undefined && !d.text.trim()) throw new BadRequestException('Write what has to be done.');
    if (d.userId && !(await this.people(companyId)).some((p) => p.id === d.userId)) throw new BadRequestException('Pick someone from the marketing team.');
    if (d.dueOn && (!/^20\d{2}-\d{2}-\d{2}$/.test(d.dueOn) || Number.isNaN(Date.parse(d.dueOn)))) throw new BadRequestException('Pick a real date.');
    return {
      ...(d.text !== undefined ? { text: d.text.trim().slice(0, 500) } : {}),
      ...(d.userId !== undefined ? { user_id: d.userId || null } : {}),
      ...(d.dueOn !== undefined ? { due_on: d.dueOn ? day(d.dueOn) : null } : {}),
    };
  }

  async addAction(companyId: number, viewer: Viewer, d: { text: string; userId?: number | null; dueOn?: string | null; reason?: string; sourceKey?: string }) {
    const data = await this.clean(companyId, d);
    const a = await this.prisma.planAction.create({ data: { company_id: companyId, ...data, text: data.text as string, reason: d.reason?.trim().slice(0, 255) || null, source_key: d.sourceKey?.slice(0, 120) || null, created_by: viewer.userId } });
    if (a.user_id && a.user_id !== viewer.userId) this.gateway.emitToUsers([a.user_id], 'plan.action', { text: a.text });
    return { id: a.id };
  }

  async editAction(companyId: number, viewer: Viewer, id: number, d: { text?: string; userId?: number | null; dueOn?: string | null; done?: boolean }) {
    const was = await this.prisma.planAction.findFirst({ where: { id, company_id: companyId } });
    if (!was) throw new NotFoundException('That action was not found.');
    const edit = seesMoney(viewer.role);
    if (!edit && (was.user_id !== viewer.userId || d.text !== undefined || d.userId !== undefined || d.dueOn !== undefined)) throw new ForbiddenException('You can only tick off your own actions.');
    const data = await this.clean(companyId, d);
    await this.prisma.planAction.update({ where: { id }, data: { ...data, ...(d.done === undefined ? {} : d.done ? { done_at: was.done_at ?? new Date(), done_by: viewer.userId } : { done_at: null, done_by: null }) } });
    if (d.userId && d.userId !== was.user_id && d.userId !== viewer.userId) this.gateway.emitToUsers([d.userId], 'plan.action', { text: data.text ?? was.text });
    return { ok: true };
  }

  async removeAction(companyId: number, id: number) {
    const r = await this.prisma.planAction.deleteMany({ where: { id, company_id: companyId } });
    if (!r.count) throw new NotFoundException('That action was not found.');
    return { ok: true };
  }

  // ── Monday ─────────────────────────────────────────────────────────────────

  /** Worker: from Monday 09:00 on the workspace's clock, once per week. */
  async mondayDue(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      for (const id of await this.features.companiesWith('marketing_plan')) {
        try {
          const { off } = await this.brief.clock(id);
          const local = new Date(now.getTime() + off * 60_000);
          if (local.getUTCDay() !== 1 || local.getUTCHours() < 9) continue;
          const week = day(ymd(local));
          if (await this.prisma.planReview.findUnique({ where: { company_id_week: { company_id: id, week } }, select: { id: true } })) continue;
          if (!(await this.cards.weeklyOn(id))) continue;
          const r = await this.build(id);
          if (!r.gaps.length) continue; // no targets, nothing to review
          const made = await this.prisma.planReview.createMany({ data: [{ company_id: id, week, data: r as unknown as Prisma.InputJsonValue }], skipDuplicates: true });
          if (!made.count) continue;
          this.gateway.emitToGrowth(id, 'plan.review', { summary: r.summary });
          await this.email(id, r);
        } catch (e) {
          this.logger.warn(`Monday review failed for company ${id}: ${(e as Error).message}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async email(companyId: number, r: Built) {
    const [users, actions] = await Promise.all([
      this.prisma.user.findMany({ where: { company_id: companyId, role: { in: ['owner', 'admin'] }, status: 'active' }, select: { email: true } }),
      this.prisma.planAction.count({ where: { company_id: companyId, done_at: null, due_on: { lt: day(r.today) } } }),
    ]);
    const url = `${(process.env.APP_URL ?? '').replace(/\/$/, '')}/marketing-plan?tab=review`;
    const money = (v: number) => `${r.currency} ${Math.round(v).toLocaleString('en-US')}`;
    const line = (x: Reason) => `<li style="margin:0 0 6px">${escapeHtml(x.text)}${x.amount ? ` <span style="color:#667">(${escapeHtml(money(Math.abs(x.amount)))})</span>` : ''}</li>`;
    const n = r.numbers;
    const html = `<p>${escapeHtml(r.summary)}</p>`
      + `<p>Last week, ${short(r.week.from)} to ${short(r.week.to)}: gross sales ${money(n.sales)} (week before ${money(n.salesWas)}), ${n.orders.toLocaleString('en-US')} orders (${n.ordersWas.toLocaleString('en-US')}), ad spend ${money(n.ads)} (${money(n.adsWas)}).</p>`
      + (r.reasons.length ? `<ul style="padding-left:18px">${r.reasons.slice(0, 8).map(line).join('')}</ul>` : '')
      + (actions ? `<p>${actions} ${actions === 1 ? 'action is' : 'actions are'} past the due date.</p>` : '')
      + `<p><a href="${escapeHtml(url)}">Open the review</a></p>`
      + '<p style="color:#667;font-size:12px">Sent on Mondays to owners and admins. Switch it off in Marketing plan, Settings.</p>';
    for (const to of [...new Set(users.map((u) => u.email).filter(Boolean))].slice(0, 10)) await this.mail.send(to, `Marketing review, ${short(r.week.from)} to ${short(r.week.to)}`, html);
  }
}
