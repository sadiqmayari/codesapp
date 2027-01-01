import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { FeatureService } from '../../../common/services/feature.service';
import { countryIsoOf } from '../../../common/utils/registry-phone';
import { tzOffsetOf } from '../../../common/utils/sales-by-ship';
import { mergeOccasions, shiftDay } from '../../marketing-plan/calendar-math';
import { occasionsOf } from '../../marketing-plan/occasions';
import { GrowthPlanService } from './growth-plan.service';

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * The marketing plan for readers outside its own pages: Growth Lab, Ask Growth
 * and the Claude connector. Read only; the calendar is empty while the module
 * is off, targets are always there.
 */
@Injectable()
export class PlanBriefService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeatureService,
    private readonly plan: GrowthPlanService,
  ) {}

  async clock(companyId: number) {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true, default_country_code: true } });
    const off = tzOffsetOf(c?.timezone).min;
    return { off, country: countryIsoOf(c?.default_country_code ?? null), today: new Date(Date.now() + off * 60_000).toISOString().slice(0, 10) };
  }

  /** Ready-made occasions of a year with this workspace's corrections. */
  async occasions(companyId: number, country: string, year: number) {
    const own = await this.prisma.marketingEvent.findMany({ where: { company_id: companyId, kind: 'occasion', template_key: { startsWith: `${year}:` } } });
    return mergeOccasions(occasionsOf(country, year), own.map((e) => ({ template_key: e.template_key, from: ymd(e.starts_on), to: ymd(e.ends_on), quiet: e.quiet, hidden: e.hidden })));
  }

  /** Campaigns and occasions that touch the coming days. */
  async ahead(companyId: number, days = 30) {
    const k = await this.clock(companyId);
    const to = shiftDay(k.today, days);
    if (!(await this.features.enabled(companyId, 'marketing_plan'))) return { today: k.today, to, campaigns: [], occasions: [], quiet: [] as string[] };
    const years = [...new Set([k.today.slice(0, 4), to.slice(0, 4)])].map(Number);
    const [events, occ, brands] = await Promise.all([
      this.prisma.marketingEvent.findMany({ where: { company_id: companyId, kind: 'campaign', starts_on: { lte: new Date(to) }, ends_on: { gte: new Date(k.today) } }, orderBy: { starts_on: 'asc' } }),
      Promise.all(years.map((y) => this.occasions(companyId, k.country, y))).then((l) => l.flat().filter((o) => !o.hidden && o.to >= k.today && o.from <= to)),
      this.plan.brandNames(companyId),
    ]);
    const campaigns = events.map((e) => ({ id: e.id, title: e.title, type: e.type, from: ymd(e.starts_on), to: ymd(e.ends_on), datesFixed: !e.dates_open, quiet: e.quiet, offer: e.offer, brand: brands.find((b) => b.id === e.brand_id)?.name ?? null }));
    const quiet = new Set<string>();
    for (const r of [...campaigns, ...occ]) if (r.quiet) for (let d = r.from < k.today ? k.today : r.from; d <= r.to && d <= to; d = shiftDay(d, 1)) quiet.add(d);
    return { today: k.today, to, campaigns, occasions: occ.map((o) => ({ title: o.title, from: o.from, to: o.to, quiet: o.quiet })), quiet: [...quiet].sort() };
  }

  /** Targets, pace, products and the calendar in one answer, for the AI tools. */
  async tool(companyId: number, month?: string) {
    const k = await this.clock(companyId);
    const m = month && /^20\d{2}-(0[1-9]|1[0-2])$/.test(month) ? month : k.today.slice(0, 7);
    const [v, gaps, ahead] = await Promise.all([this.plan.month(companyId, m), this.plan.gaps(companyId, m), this.ahead(companyId)]);
    const r = (x: number | null) => (x == null ? null : Math.round(x));
    return {
      month: m, state: v.state, currency: v.currency, figure: v.basis, target: r(v.target), soFar: v.soFar, dueByNow: r(v.expectedByNow), likelyMonthEnd: v.projected && { low: r(v.projected.p10), middle: r(v.projected.p50), high: r(v.projected.p90) },
      adBudget: v.needs.adBudget, adSpend: v.ads.all,
      brands: gaps.filter((g) => g.brandId).map((g) => ({ name: g.name, figure: g.basis, dueByNow: r(g.expected), soFar: r(g.actual), gap: r(g.gap), why: g.parts.map((p) => ({ part: p.key, value: r(p.value) })) })),
      products: v.products.map((p) => ({ title: p.title, unitTarget: p.units, sold: p.sold, adBudget: p.adBudget, adSpend: p.spend, inStock: p.stock })),
      calendar: { until: ahead.to, campaigns: ahead.campaigns, occasions: ahead.occasions, quietDays: ahead.quiet },
      note: 'Parts of a gap add up to the gap. Quiet days: no sale posts or broadcasts.',
    };
  }

  /** Lines for the Growth Lab's fact sheet. Each names its brand, because the facts are for the whole workspace. */
  async lines(companyId: number): Promise<string[]> {
    if (!(await this.features.enabled(companyId, 'marketing_plan'))) return [];
    const a = await this.ahead(companyId);
    const [v, learned] = await Promise.all([
      this.plan.month(companyId, a.today.slice(0, 7)),
      this.prisma.kpiLearning.findMany({ where: { company_id: companyId }, orderBy: { id: 'desc' }, take: 6, select: { learned: true, applied: true } }),
    ]);
    const cut = (s: string, n: number) => s.replace(/\s+/g, ' ').slice(0, n);
    const range = (x: { from: string; to: string }) => (x.from === x.to ? x.from : `${x.from} to ${x.to}`);
    return [
      ...a.campaigns.map((c) => `campaign ${range(c)}${c.datesFixed ? '' : ' (days not fixed)'}: ${cut(c.title, 100)} [${c.type}, ${c.brand ?? 'all brands'}]${c.offer ? `, offer: ${cut(c.offer, 120)}` : ''}${c.quiet ? ' (quiet: no sale posts or broadcasts)' : ''}`),
      ...a.occasions.map((o) => `occasion ${range(o)}: ${o.title}${o.quiet ? ' (quiet day: no sale posts or broadcasts)' : ''}`),
      ...v.products.slice(0, 12).map((p) => `unit target this month: ${cut(p.title, 80)}, ${p.sold} of ${p.units} sold`),
      ...learned.map((l) => `the team learned: ${cut(l.learned, 160)}. Applied: ${cut(l.applied, 120)}`),
    ];
  }
}
