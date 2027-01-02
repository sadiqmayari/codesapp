import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FeatureService } from '../../common/services/feature.service';
import { GROWTH_ROLES, isPrivileged, MARKETING_PLAN_ROLES } from '../../common/auth/roles';
import { runsBackground } from '../../common/utils/process-role';
import { dayBounds, monthDays } from '../../common/utils/sales-by-ship';
import { GrowthPlanService } from '../growth/targets/growth-plan.service';
import { convert } from '../growth/targets/target-plan';
import { brandOfPage } from './reach-math';
import {
  countLearnings, Facts, hideMoney, KPIS, KpiScore, likelyNet, Line, LINES, lockable, monthScore, PlanSettings, resolvePlanSettings, scoreKpis, settingsProblem, yearScore,
} from './scorecard-math';

export interface Viewer { userId: number; role?: string }
export interface BudgetLine { line: 'ads' | 'pr' | 'creative'; brandId: number | null; budget: number | null; spent: number | null }
interface ScopeMonth { facts: Facts; kpis: KpiScore[]; score: number | null; lines: BudgetLine[]; typed: Line[] }
/** scope 0 = the whole workspace, otherwise a brand id. */
type Scopes = Record<string, ScopeMonth>;
interface Snapshot { scopes: Scopes; settings: PlanSettings; brands: Array<{ id: number; name: string }> }

const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
const TICK_MS = 60 * 60_000;
/** Adds what is known; null when nothing is. */
const some = (a: Array<number | null>): number | null => { const k = a.filter((x): x is number => x != null); return k.length ? k.reduce((t, x) => t + x, 0) : null; };
const seesMoney = (role?: string) => !!role && (GROWTH_ROLES as readonly string[]).includes(role);
const sum = (a: Array<number | null>): number | null => (a.length && a.every((x) => x != null) ? a.reduce<number>((t, x) => t + (x as number), 0) : null);

/**
 * The marketing plan's scorecard and learnings. Targets, sales and ad spend come
 * from Growth → Targets (GrowthPlanService); this module only adds the scoring,
 * typed results, learnings and the monthly lock.
 */
@Injectable()
export class MarketingPlanService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MarketingPlanService.name);
  private timer?: ReturnType<typeof setInterval>;
  private boot?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeatureService,
    private readonly plan: GrowthPlanService,
  ) {}

  onModuleInit() {
    if (!runsBackground()) return;
    this.boot = setTimeout(() => void this.lockDue(), 120_000);
    this.timer = setInterval(() => void this.lockDue(), TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.boot) clearTimeout(this.boot);
  }

  private async settingsOf(companyId: number): Promise<PlanSettings> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { marketing_plan_settings: true } });
    return resolvePlanSettings(c?.marketing_plan_settings);
  }

  async weeklyOn(companyId: number): Promise<boolean> {
    return (await this.settingsOf(companyId)).weekly;
  }

  /** Every month of the year, live, for the workspace and each brand. */
  private async build(companyId: number, year: number, s: PlanSettings) {
    const inp = await this.plan.scoreInputs(companyId, year, s.basis === 'ship');
    const cur = inp.today.slice(0, 7);
    const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
    const span = dayBounds(`${year}-01-01`, `${year}-12-31`, inp.offMin);
    const mods = await this.features.companyModules(companyId);
    const [typed, pieces, learned, costs, pages, reached] = await Promise.all([
      this.prisma.kpiResult.findMany({ where: { company_id: companyId, month: { in: months } } }),
      mods.modules.content
        ? this.prisma.contentItem.findMany({ where: { company_id: companyId, first_approved_at: { gte: span.from, lt: span.to } }, select: { first_approved_at: true, brand_id: true, media_type: true, planned_media_type: true } })
        : Promise.resolve(null),
      this.prisma.kpiLearning.groupBy({ by: ['month', 'user_id'], where: { company_id: companyId, month: { in: months } }, _count: { _all: true } }),
      mods.modules.pnl ? this.costs(companyId, year, s) : Promise.resolve(null),
      this.prisma.metaPage.findMany({ where: { company_id: companyId, status: { not: 'disconnected' } }, select: { id: true, name: true } }),
      this.prisma.socialReach.findMany({ where: { company_id: companyId, month: { in: months } } }),
    ]);
    /** Meta's number for a month: one brand's accounts, or (null) those nobody's name is on. */
    const fromMeta = (m: string, brand: number | null): number | null => {
      if (s.reachSource === 'typed') return null;
      const ids = pages.filter((p) => brandOfPage(p, inp.brands, s.reachBrands) === brand).map((p) => p.id);
      const got = reached.filter((r) => r.month === m && ids.includes(r.meta_page_id)).map((r) => r[s.reachSource as 'reach' | 'views' | 'accounts']).filter((v): v is bigint => v != null);
      return got.length ? got.reduce((a, v) => a + Number(v), 0) : null;
    };
    const value = (m: string, brand: number, line: Line) => {
      const t = typed.find((x) => x.month === m && x.brand_id === brand && x.line === line);
      return t ? Number(t.value) : null;
    };
    const monthOf = (d: Date) => new Date(d.getTime() + inp.offMin * 60_000).toISOString().slice(0, 7);
    const made = (m: string, brand: number | null) => {
      if (!pieces) return null;
      const list = pieces.filter((p) => monthOf(p.first_approved_at as Date) === m && (brand == null || p.brand_id === brand));
      const video = list.filter((p) => (p.media_type ?? p.planned_media_type) === 'video').length;
      return { total: list.length, video, image: list.length - video, noBrand: brand == null ? list.filter((p) => !inp.brands.some((b) => b.id === p.brand_id)).length : 0 };
    };
    // A brand nobody set a target for is left out of the plan, sales included.
    const planned = inp.brands.filter((b) => months.some((m) => inp.cell(b.id, m).target.amount != null));

    return {
      today: inp.today, currency: inp.currency, brands: inp.brands, planned,
      months: months.map((m) => {
        const state = m === cur ? ('running' as const) : m < cur ? ('done' as const) : ('ahead' as const);
        const daysSinceEnd = (Date.parse(`${inp.today}T00:00:00Z`) - Date.parse(`${monthDays(m).to}T00:00:00Z`)) / 86_400_000;
        const open = state === 'ahead';
        const one = (b: { id: number; kind: string; storeId: number }) => {
          const c = inp.cell(b.id, m);
          const rate = c.target.keepRate ?? inp.keepRates.get(b.id) ?? null;
          const amount = c.target.amount;
          const target = amount == null ? null : convert(amount, c.target.basis, s.basis === 'gross' ? 'gross' : 'net', rate);
          const auto = !c.sold ? null : s.basis === 'gross' ? c.sold.gross : s.basis === 'ship' ? c.sold.ship : likelyNet(c.sold.gross, c.sold.net, rate, daysSinceEnd);
          const share = (r: number | null) => (amount == null || r == null ? null : amount * r);
          const store = b.kind === 'store' ? b.storeId : null;
          return {
            id: b.id, target, sales: open ? null : value(m, b.id, 'sales') ?? auto, ads: open ? null : value(m, b.id, 'ads') ?? c.ads,
            adBudget: share(c.target.adRatio), prBudget: share(s.prRatio), creativeBudget: share(s.creativeRatio),
            pr: open ? null : value(m, b.id, 'pr') ?? (store ? costs?.(m, 'pr', store) ?? null : null),
            creative: open ? null : value(m, b.id, 'creative') ?? (store ? costs?.(m, 'creative', store) ?? null : null),
            reachTarget: c.target.reach, reach: open ? null : value(m, b.id, 'reach') ?? fromMeta(m, b.id),
            contentTarget: c.target.content, content: open ? null : value(m, b.id, 'content') ?? made(m, b.id)?.total ?? null,
          };
        };
        const rows = planned.map(one);
        const learnTarget = s.learners.length ? s.learners.length * s.perLearner : null;
        const learnedBy = new Map(learned.filter((l) => l.month === m).map((l) => [l.user_id, l._count._all]));

        const score = (r: typeof rows, whole: boolean): ScopeMonth => {
          const id = whole ? 0 : r[0]?.id ?? 0;
          const t = (line: Line) => (whole && !open ? value(m, 0, line) : null);
          const sales = t('sales') ?? sum(r.map((x) => x.sales));
          const known = sum(r.map((x) => x.ads));
          // Spend nobody tied to a brand still belongs to the workspace.
          const ads = t('ads') ?? (known == null ? null : known + (whole ? inp.unlinkedAds(m) : 0));
          const adBudget = sum(r.map((x) => x.adBudget));
          const salesTarget = sum(r.map((x) => x.target));
          const pr = t('pr') ?? (whole ? (open ? null : costs?.(m, 'pr', null) ?? null) : r[0]?.pr ?? null) ?? sum(r.map((x) => x.pr));
          const creative = t('creative') ?? (whole ? (open ? null : costs?.(m, 'creative', null) ?? null) : r[0]?.creative ?? null) ?? sum(r.map((x) => x.creative));
          const lines: BudgetLine[] = [
            ...(whole ? r.map((x) => ({ line: 'ads' as const, brandId: x.id, budget: x.adBudget, spent: x.ads })) : []),
            { line: 'ads', brandId: whole ? null : id, budget: whole ? null : adBudget, spent: whole ? (open ? null : inp.unlinkedAds(m)) : ads },
            { line: 'pr', brandId: null, budget: sum(r.map((x) => x.prBudget)), spent: pr },
            { line: 'creative', brandId: null, budget: sum(r.map((x) => x.creativeBudget)), spent: creative },
          ];
          // A cost nobody records is left out on both sides, not counted as zero spent.
          const counted = lines.filter((l) => l.line !== 'ads' && (open || l.spent != null) && l.budget != null);
          const budget = adBudget == null ? null : adBudget + counted.reduce((a, l) => a + (l.budget as number), 0);
          const spent = ads == null ? null : ads + counted.reduce((a, l) => a + (l.spent ?? 0), 0);
          const madeHere = whole && !open ? made(m, null)?.total ?? null : null;
          const facts: Facts = {
            salesTarget, sales, reachTarget: sum(r.map((x) => x.reachTarget)), reach: t('reach') ?? (s.reachSource === 'typed' || !whole || open ? sum(r.map((x) => x.reach)) : some([...r.map((x) => x.reach), fromMeta(m, null)])),
            contentTarget: sum(r.map((x) => x.contentTarget)), content: t('content') ?? (whole && r.every((x) => value(m, x.id, 'content') == null) ? madeHere : sum(r.map((x) => x.content))),
            ratioTarget: adBudget != null && salesTarget ? adBudget / salesTarget : null, ads, budget, spent,
            learningTarget: whole ? learnTarget : null, learning: whole && !open && learnTarget ? countLearnings(learnedBy, s.learners, s.perLearner) : null,
          };
          const kpis = scoreKpis(facts, s);
          const ids = whole ? [0, ...r.map((x) => x.id)] : [id];
          return { facts, kpis, score: state === 'done' ? monthScore(kpis, s) : null, lines, typed: LINES.filter((l) => typed.some((x) => x.month === m && x.line === l && ids.includes(x.brand_id))) };
        };
        const scopes: Scopes = { '0': score(rows, true) };
        for (const r of rows) scopes[r.id] = score([r], false);
        return { month: m, state, scopes, made: { all: made(m, null), brands: Object.fromEntries(planned.map((b) => [b.id, made(m, b.id)])) } };
      }),
    };
  }

  /** PR and content-creation costs from Expenses, per month; store null = all of them. */
  private async costs(companyId: number, year: number, s: PlanSettings) {
    const cats = await this.prisma.expenseCategory.findMany({ where: { company_id: companyId, archived_at: null }, select: { id: true, name: true } });
    const pick = (set: number | null, re: RegExp) => cats.find((c) => c.id === set)?.id ?? cats.find((c) => re.test(c.name))?.id ?? null;
    const ids = { pr: pick(s.prCategoryId, /\bpr\b|influencer/i), creative: pick(s.creativeCategoryId, /content|creative|production/i) };
    const rows = await this.prisma.expense.findMany({
      where: { company_id: companyId, deleted_at: null, category_id: { in: Object.values(ids).filter((x): x is number => x != null) }, incurred_on: { gte: new Date(`${year}-01-01`), lte: new Date(`${year}-12-31`) } },
      select: { category_id: true, store_id: true, amount: true, incurred_on: true },
    });
    return (month: string, line: 'pr' | 'creative', store: number | null): number | null => {
      const cat = ids[line];
      if (cat == null) return null;
      return rows.filter((r) => r.category_id === cat && (store == null || r.store_id === store) && r.incurred_on.toISOString().startsWith(month)).reduce((a, r) => a + Number(r.amount), 0);
    };
  }

  async scorecard(companyId: number, year: number, brandId: number, viewer: Viewer) {
    if (!Number.isInteger(year) || year < 2020 || year > 2100) throw new BadRequestException('Pick a year.');
    const s = await this.settingsOf(companyId);
    const live = await this.build(companyId, year, s);
    if (brandId && !live.planned.some((b) => b.id === brandId)) brandId = 0;
    const locks = await this.prisma.kpiMonthLock.findMany({ where: { company_id: companyId, month: { startsWith: `${year}-` } } });
    const money = seesMoney(viewer.role);
    const shown = live.months.map((m) => {
      const lock = locks.find((l) => l.month === m.month && !l.reopened_at);
      const frozen = lock ? (lock.snapshot as unknown as Snapshot).scopes[brandId] : undefined;
      const x = frozen ?? m.scopes[brandId];
      return { m, lock: frozen ? lock : undefined, x, now: m.scopes[brandId] };
    });
    const y = yearScore(shown.map(({ m, x }) => ({ kpis: x?.kpis ?? [], finished: m.state === 'done' })).map((v) => (v.kpis.length ? v : { ...v, kpis: scoreKpis(EMPTY_FACTS, s) })), s);
    return {
      year, today: live.today, currency: live.currency, basis: s.basis, reachSource: s.reachSource, seesMoney: money,
      weights: s.weights, tolerance: s.tolerance, close: s.close, owners: await this.names(companyId, Object.values(s.owners)).then((n) => Object.fromEntries(KPIS.map((k) => [k, n.get(s.owners[k] ?? 0) ?? null]))),
      brands: live.planned.map((b) => ({ id: b.id, name: b.name })), brandId,
      can: { settings: isPrivileged(viewer.role), typeReach: money, typeAll: isPrivileged(viewer.role), targets: money },
      year_: { done: y.done, plan: y.plan, kpis: money ? y.kpis : hideMoney(y.kpis) },
      months: shown.map(({ m, x, lock, now }) => ({
        month: m.month, state: m.state, score: x?.score ?? null, hits: x ? x.kpis.filter((k) => k.result === 'hit').length : 0, scored: x ? x.kpis.filter((k) => k.result != null).length : 0,
        kpis: x ? (money ? x.kpis : hideMoney(x.kpis)) : [],
        lines: money && x ? x.lines : [], ads: money ? x?.facts.ads ?? null : null, sales: money ? x?.facts.sales ?? null : null, typed: x?.typed ?? [],
        made: brandId ? m.made.brands[brandId] : m.made.all,
        locked: lock ? { at: lock.locked_at, salesNow: money && now && x && now.facts.sales != null && x.facts.sales && Math.abs(now.facts.sales / x.facts.sales - 1) > 0.01 ? now.facts.sales : null } : null,
        reopened: locks.some((l) => l.month === m.month && l.reopened_at),
        /** Per brand, for the detail of a goal. */
        brands: brandId ? [] : live.planned.map((b) => {
          const bx = (lock ? (lock.snapshot as unknown as Snapshot).scopes : m.scopes)[b.id];
          return { id: b.id, kpis: bx ? (money ? bx.kpis : hideMoney(bx.kpis)) : [], made: m.made.brands[b.id] };
        }),
      })),
    };
  }

  private async names(companyId: number, ids: number[]) {
    const rows = ids.length ? await this.prisma.user.findMany({ where: { company_id: companyId, id: { in: ids } }, select: { id: true, name: true } }) : [];
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  // ── settings ───────────────────────────────────────────────────────────────

  async settings(companyId: number) {
    const [s, people, categories, pages, brands] = await Promise.all([
      this.settingsOf(companyId),
      this.prisma.user.findMany({ where: { company_id: companyId, status: 'active', role: { in: [...MARKETING_PLAN_ROLES] as never } }, select: { id: true, name: true, role: true }, orderBy: { name: 'asc' } }),
      this.prisma.expenseCategory.findMany({ where: { company_id: companyId, archived_at: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.prisma.metaPage.findMany({ where: { company_id: companyId, status: { not: 'disconnected' } }, select: { id: true, name: true }, orderBy: { id: 'asc' } }),
      this.plan.brandNames(companyId),
    ]);
    return { settings: s, people, categories, brands, pages: pages.map((p) => ({ ...p, brandId: brandOfPage(p, brands, s.reachBrands) })) };
  }

  async saveSettings(companyId: number, userId: number, patch: Record<string, unknown>) {
    const before = await this.settingsOf(companyId);
    const next = resolvePlanSettings({ ...before, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) });
    const problem = settingsProblem(next);
    if (problem) throw new BadRequestException(problem);
    await this.prisma.company.update({ where: { id: companyId }, data: { marketing_plan_settings: next as unknown as Prisma.InputJsonValue } });
    await this.audit(companyId, userId, 'marketing_plan.settings', null, { before, after: next });
    return this.settings(companyId);
  }

  // ── typed results ──────────────────────────────────────────────────────────

  async setResult(companyId: number, viewer: Viewer, d: { month: string; brandId: number; line: Line; value: number | null; note?: string | null }) {
    if (!MONTH.test(d.month)) throw new BadRequestException('month must be YYYY-MM');
    if (d.line !== 'reach' && !isPrivileged(viewer.role)) throw new ForbiddenException('Only an owner or admin can replace an automatic number.');
    if (!seesMoney(viewer.role)) throw new ForbiddenException('Your role can read the scorecard, not change results.');
    if (d.brandId && !(await this.plan.brandNames(companyId)).some((b) => b.id === d.brandId)) throw new NotFoundException('That brand was not found.');
    await this.assertOpen(companyId, d.month);
    const key = { company_id: companyId, month: d.month, brand_id: d.brandId, line: d.line };
    const before = await this.prisma.kpiResult.findUnique({ where: { company_id_month_brand_id_line: key } });
    if (d.value == null) await this.prisma.kpiResult.deleteMany({ where: key });
    else {
      const data = { value: d.value, note: d.note?.trim().slice(0, 255) || null, user_id: viewer.userId };
      await this.prisma.kpiResult.upsert({ where: { company_id_month_brand_id_line: key }, create: { ...key, ...data }, update: data });
    }
    await this.audit(companyId, viewer.userId, 'marketing_plan.result', null, { ...key, from: before ? Number(before.value) : null, to: d.value });
    return { ok: true };
  }

  private async assertOpen(companyId: number, month: string) {
    const lock = await this.prisma.kpiMonthLock.findUnique({ where: { company_id_month: { company_id: companyId, month } } });
    if (lock && !lock.reopened_at) throw new ConflictException('This month is closed. An owner or admin can open it again.');
  }

  // ── month lock ─────────────────────────────────────────────────────────────

  private async lockMonth(companyId: number, month: string): Promise<boolean> {
    const s = await this.settingsOf(companyId);
    const live = await this.build(companyId, Number(month.slice(0, 4)), s);
    const m = live.months.find((x) => x.month === month);
    if (!m || m.state !== 'done' || m.scopes['0'].facts.salesTarget == null) return false;
    const snapshot: Snapshot = { scopes: m.scopes, settings: s, brands: live.planned.map((b) => ({ id: b.id, name: b.name })) };
    const data = { snapshot: snapshot as unknown as Prisma.InputJsonValue, locked_at: new Date(), reopened_at: null, reopened_by: null };
    await this.prisma.kpiMonthLock.upsert({ where: { company_id_month: { company_id: companyId, month } }, create: { company_id: companyId, month, ...data }, update: data });
    return true;
  }

  /** Worker: freeze last month from the 5th on. A month a person opened again waits for them. */
  async lockDue() {
    try {
      for (const id of await this.features.companiesWith('marketing_plan')) {
        try {
          const c = await this.prisma.company.findUnique({ where: { id }, select: { timezone: true } });
          const today = new Intl.DateTimeFormat('en-CA', { timeZone: c?.timezone || 'Asia/Karachi' }).format(new Date());
          const last = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
          if (!lockable(last, today)) continue;
          if (await this.prisma.kpiMonthLock.findUnique({ where: { company_id_month: { company_id: id, month: last } }, select: { id: true } })) continue;
          if (await this.lockMonth(id, last)) this.logger.log(`scorecard ${last} locked for company ${id}`);
        } catch (e) {
          this.logger.warn(`scorecard lock failed for company ${id}: ${(e as Error).message}`);
        }
      }
    } catch (e) {
      this.logger.warn(`scorecard lock tick failed: ${(e as Error).message}`);
    }
  }

  async setLock(companyId: number, userId: number, month: string, open: boolean) {
    if (!MONTH.test(month)) throw new BadRequestException('month must be YYYY-MM');
    if (open) {
      const r = await this.prisma.kpiMonthLock.updateMany({ where: { company_id: companyId, month, reopened_at: null }, data: { reopened_at: new Date(), reopened_by: userId } });
      if (!r.count) throw new ConflictException('This month is not closed.');
    } else if (!(await this.lockMonth(companyId, month))) throw new BadRequestException('Only a finished month with a sales target can be closed.');
    await this.audit(companyId, userId, open ? 'marketing_plan.reopened' : 'marketing_plan.closed', null, { month });
    return { ok: true };
  }

  // ── learnings ──────────────────────────────────────────────────────────────

  async learnings(companyId: number, month: string, viewer: Viewer) {
    if (!MONTH.test(month)) throw new BadRequestException('month must be YYYY-MM');
    const [s, rows, lock] = await Promise.all([
      this.settingsOf(companyId),
      this.prisma.kpiLearning.findMany({ where: { company_id: companyId, month }, orderBy: { id: 'desc' } }),
      this.prisma.kpiMonthLock.findUnique({ where: { company_id_month: { company_id: companyId, month } }, select: { reopened_at: true } }),
    ]);
    const names = await this.names(companyId, [...new Set([...s.learners, ...rows.map((r) => r.user_id)])]);
    const count = new Map<number, number>();
    for (const r of rows) count.set(r.user_id, (count.get(r.user_id) ?? 0) + 1);
    const closed = !!lock && !lock.reopened_at;
    return {
      month, closed, perLearner: s.perLearner, owes: s.learners.includes(viewer.userId), mayWrite: !closed && (s.learners.includes(viewer.userId) || isPrivileged(viewer.role)),
      people: s.learners.filter((u) => names.has(u)).map((u) => ({ id: u, name: names.get(u) as string, done: count.get(u) ?? 0 })),
      rows: rows.map((r) => ({ id: r.id, by: names.get(r.user_id) ?? 'A former member', learned: r.learned, applied: r.applied, at: r.created_at, mine: r.user_id === viewer.userId, mayEdit: !closed && (r.user_id === viewer.userId || isPrivileged(viewer.role)) })),
    };
  }

  async writeLearning(companyId: number, viewer: Viewer, d: { month: string; learned: string; applied: string }) {
    if (!MONTH.test(d.month)) throw new BadRequestException('month must be YYYY-MM');
    const s = await this.settingsOf(companyId);
    if (!s.learners.includes(viewer.userId) && !isPrivileged(viewer.role)) throw new ForbiddenException('You are not on the list of people who write learnings.');
    const { learned, applied } = text(d);
    const today = new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 7);
    if (d.month > today) throw new BadRequestException('That month has not started.');
    await this.assertOpen(companyId, d.month);
    await this.prisma.kpiLearning.create({ data: { company_id: companyId, month: d.month, user_id: viewer.userId, learned, applied } });
    return { ok: true };
  }

  private async ownLearning(companyId: number, viewer: Viewer, id: number) {
    const r = await this.prisma.kpiLearning.findFirst({ where: { id, company_id: companyId } });
    if (!r) throw new NotFoundException('Learning not found.');
    if (r.user_id !== viewer.userId && !isPrivileged(viewer.role)) throw new ForbiddenException('You can change your own learnings only.');
    await this.assertOpen(companyId, r.month);
    return r;
  }

  async editLearning(companyId: number, viewer: Viewer, id: number, d: { learned: string; applied: string }) {
    await this.ownLearning(companyId, viewer, id);
    await this.prisma.kpiLearning.update({ where: { id }, data: text(d) });
    return { ok: true };
  }

  async removeLearning(companyId: number, viewer: Viewer, id: number) {
    await this.ownLearning(companyId, viewer, id);
    await this.prisma.kpiLearning.delete({ where: { id } });
    return { ok: true };
  }

  brandNames(companyId: number) {
    return this.plan.brandNames(companyId);
  }

  /** Approved pieces of a month nobody said the brand of. */
  async unbranded(companyId: number, month: string) {
    if (!MONTH.test(month)) throw new BadRequestException('month must be YYYY-MM');
    const inp = await this.plan.scoreInputs(companyId, Number(month.slice(0, 4)), false);
    const { from, to } = monthDays(month);
    const b = dayBounds(from, to, inp.offMin);
    return this.prisma.contentItem.findMany({
      where: { company_id: companyId, first_approved_at: { gte: b.from, lt: b.to }, OR: [{ brand_id: null }, { brand_id: { notIn: inp.brands.map((x) => x.id) } }] },
      select: { id: true, title: true }, orderBy: { id: 'desc' }, take: 100,
    });
  }

  private async audit(companyId: number, userId: number, action: string, entityId: number | null, meta: Record<string, unknown>) {
    await this.prisma.auditLog
      .create({ data: { company_id: companyId, user_id: userId, action, entity: 'marketing_plan', entity_id: entityId, metadata: meta as Prisma.InputJsonValue } })
      .catch((e: Error) => this.logger.warn(`audit ${action}: ${e.message}`));
  }
}

const EMPTY_FACTS: Facts = {
  salesTarget: null, sales: null, reachTarget: null, reach: null, contentTarget: null, content: null, ratioTarget: null, ads: null, budget: null, spent: null, learningTarget: null, learning: null,
};

function text(d: { learned: string; applied: string }) {
  const learned = d.learned.trim();
  const applied = d.applied.trim();
  if (!learned) throw new BadRequestException('Write what you learned.');
  if (!applied) throw new BadRequestException('Write how it was applied. A learning counts only with that.');
  return { learned: learned.slice(0, 2000), applied: applied.slice(0, 2000) };
}
