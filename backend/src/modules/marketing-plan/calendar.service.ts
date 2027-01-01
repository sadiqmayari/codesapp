import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FeatureService } from '../../common/services/feature.service';
import { GROWTH_ROLES } from '../../common/auth/roles';
import { countryIsoOf } from '../../common/utils/registry-phone';
import { dayBounds, monthDays, tzOffsetOf } from '../../common/utils/sales-by-ship';
import { ContentService } from '../content/content.service';
import { GrowthPlanService } from '../growth/targets/growth-plan.service';
import { ReorderPlannerService } from '../inventory/reorder-planner.service';
import { CAMPAIGN_TYPES, CampaignType, coverDays, daysOf, LinkKind, mergeOccasions, nameMatch, rangeProblem, shiftDay, steps } from './calendar-math';
import { moodOf, occasionsOf } from './occasions';

export interface EventInput {
  title?: string;
  type?: CampaignType;
  brandId?: number;
  from?: string;
  to?: string;
  datesOpen?: boolean;
  quiet?: boolean;
  offer?: string | null;
  brief?: string | null;
  /** 0.5 = these days usually sell 50% more. */
  uplift?: number | null;
  productKeys?: string[];
}
type Viewer = { userId: number; role?: string };
type Row = Prisma.MarketingEventGetPayload<object>;

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const date = (s: string) => new Date(`${s}T00:00:00Z`);
const mayEdit = (role?: string) => !!role && (GROWTH_ROLES as readonly string[]).includes(role);
const keysOf = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

/**
 * The marketing calendar: campaigns beside occasions, and for one campaign
 * everything that belongs to it (ads, content, posts, broadcast, PR, stock).
 * It only points at those things; each is made and changed in its own module.
 */
@Injectable()
export class CalendarService {
  private readonly logger = new Logger(CalendarService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeatureService,
    private readonly plan: GrowthPlanService,
    private readonly planner: ReorderPlannerService,
    private readonly content: ContentService,
  ) {}

  private async clock(companyId: number) {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true, default_country_code: true } });
    const off = tzOffsetOf(c?.timezone).min;
    return { off, country: countryIsoOf(c?.default_country_code ?? null), today: new Date(Date.now() + off * 60_000).toISOString().slice(0, 10) };
  }

  private view(e: Row) {
    return {
      id: e.id, brandId: e.brand_id, type: e.type as CampaignType, title: e.title, from: ymd(e.starts_on), to: ymd(e.ends_on), datesOpen: e.dates_open, quiet: e.quiet,
      offer: e.offer, brief: e.brief, uplift: e.uplift == null ? null : Number(e.uplift), productKeys: keysOf(e.product_keys),
    };
  }

  private async occasions(companyId: number, country: string, year: number) {
    const own = await this.prisma.marketingEvent.findMany({ where: { company_id: companyId, kind: 'occasion', template_key: { startsWith: `${year}:` } } });
    return mergeOccasions(occasionsOf(country, year), own.map((e) => ({ template_key: e.template_key, from: ymd(e.starts_on), to: ymd(e.ends_on), quiet: e.quiet, hidden: e.hidden })));
  }

  async year(companyId: number, year: number, viewer: Viewer) {
    if (!Number.isInteger(year) || year < 2020 || year > 2100) throw new BadRequestException('Pick a year.');
    const k = await this.clock(companyId);
    const [events, occasions, notes, brands] = await Promise.all([
      this.prisma.marketingEvent.findMany({ where: { company_id: companyId, kind: 'campaign', starts_on: { lte: date(`${year}-12-31`) }, ends_on: { gte: date(`${year}-01-01`) } }, orderBy: [{ starts_on: 'asc' }, { id: 'asc' }] }),
      this.occasions(companyId, k.country, year),
      this.prisma.marketingMonthNote.findMany({ where: { company_id: companyId, month: { startsWith: `${year}-` } } }),
      this.plan.brandNames(companyId),
    ]);
    return {
      year, today: k.today, brands, canEdit: mayEdit(viewer.role), events: events.map((e) => this.view(e)), occasions,
      notes: Array.from({ length: 12 }, (_, i) => {
        const month = `${year}-${String(i + 1).padStart(2, '0')}`;
        const own = notes.find((n) => n.month === month);
        return { month, note: own?.note ?? moodOf(k.country, year, i + 1), own: !!own };
      }),
    };
  }

  /** What is already scheduled in the other modules, day by day. */
  async month(companyId: number, month: string) {
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('month must be YYYY-MM');
    const k = await this.clock(companyId);
    const span = monthDays(month);
    const b = dayBounds(span.from, span.to, k.off);
    const at = { gte: b.from, lt: b.to };
    const mods = await this.features.modules(companyId);
    const [content, casts, posts, holidays] = await Promise.all([
      mods.content ? this.prisma.contentItem.findMany({ where: { company_id: companyId, scheduled_publish_at: at }, select: { id: true, title: true, status: true, scheduled_publish_at: true, brand_id: true }, take: 500 }) : [],
      this.prisma.broadcast.findMany({ where: { company_id: companyId, scheduled_at: at }, select: { id: true, name: true, status: true, scheduled_at: true }, take: 200 }),
      mods.social_publish ? this.prisma.socialPost.findMany({ where: { company_id: companyId, OR: [{ scheduled_at: at }, { scheduled_at: null, published_at: at }], status: { not: 'cancelled' } }, select: { id: true, caption: true, status: true, scheduled_at: true, published_at: true }, take: 300 }) : [],
      mods.attendance ? this.prisma.attendanceHoliday.findMany({ where: { company_id: companyId, date: { gte: date(span.from), lte: date(span.to) } }, select: { name: true, date: true } }) : [],
    ]);
    const day = (d: Date) => new Date(d.getTime() + k.off * 60_000).toISOString().slice(0, 10);
    return {
      month,
      items: [
        ...content.map((c) => ({ kind: 'content' as const, id: c.id, day: day(c.scheduled_publish_at as Date), title: c.title, status: c.status, brandId: c.brand_id })),
        ...casts.map((c) => ({ kind: 'broadcast' as const, id: c.id, day: day(c.scheduled_at as Date), title: c.name, status: String(c.status), brandId: null })),
        ...posts.map((p) => ({ kind: 'social_post' as const, id: p.id, day: day((p.scheduled_at ?? p.published_at) as Date), title: p.caption.split('\n')[0].slice(0, 80) || 'Post', status: p.status, brandId: null })),
      ].sort((a, b2) => (a.day < b2.day ? -1 : a.day > b2.day ? 1 : 0)),
      daysOff: holidays.map((h) => ({ day: ymd(h.date), title: h.name })),
    };
  }

  /** For a post or broadcast being scheduled: is this a day to stay quiet, and which campaign runs? */
  async day(companyId: number, d: string) {
    if (rangeProblem(d, d)) throw new BadRequestException('Pick a real date.');
    const k = await this.clock(companyId);
    const [occ, events] = await Promise.all([
      this.occasions(companyId, k.country, Number(d.slice(0, 4))),
      this.prisma.marketingEvent.findMany({ where: { company_id: companyId, kind: 'campaign', starts_on: { lte: date(d) }, ends_on: { gte: date(d) } }, select: { id: true, title: true, quiet: true } }),
    ]);
    return {
      quiet: [...occ.filter((o) => o.quiet && !o.hidden && d >= o.from && d <= o.to).map((o) => o.title), ...events.filter((e) => e.quiet).map((e) => e.title)],
      campaigns: events.filter((e) => !e.quiet).map((e) => ({ id: e.id, title: e.title })),
    };
  }

  // ── writes ─────────────────────────────────────────────────────────────────

  private async clean(companyId: number, d: EventInput, was?: Row) {
    const title = (d.title ?? was?.title ?? '').trim().slice(0, 160);
    if (!title) throw new BadRequestException('Give the campaign a name.');
    const from = d.from ?? (was ? ymd(was.starts_on) : '');
    const to = d.to ?? (was ? ymd(was.ends_on) : from);
    const problem = rangeProblem(from, to);
    if (problem) throw new BadRequestException(problem);
    const brandId = d.brandId ?? was?.brand_id ?? 0;
    if (brandId && !(await this.plan.brandNames(companyId)).some((b) => b.id === brandId)) throw new NotFoundException('That brand was not found.');
    const type = d.type ?? (was?.type as CampaignType | undefined) ?? 'campaign';
    if (!CAMPAIGN_TYPES.includes(type)) throw new BadRequestException('Unknown campaign type.');
    const clip = (v: string | null | undefined, old: string | null | undefined, n: number) => (v === undefined ? old ?? null : v?.trim().slice(0, n) || null);
    const keys = d.productKeys ? [...new Set(d.productKeys)].slice(0, 50) : keysOf(was?.product_keys);
    return {
      title, brand_id: brandId, type, starts_on: date(from), ends_on: date(to), dates_open: d.datesOpen ?? was?.dates_open ?? false, quiet: d.quiet ?? was?.quiet ?? false,
      offer: clip(d.offer, was?.offer, 255), brief: clip(d.brief, was?.brief, 10_000),
      uplift: d.uplift === undefined ? was?.uplift ?? null : d.uplift, product_keys: keys.length ? (keys as Prisma.InputJsonValue) : Prisma.DbNull,
    };
  }

  async create(companyId: number, userId: number, d: EventInput) {
    const data = await this.clean(companyId, d);
    const e = await this.prisma.marketingEvent.create({ data: { company_id: companyId, kind: 'campaign', created_by: userId, ...data } });
    await this.audit(companyId, userId, 'marketing_plan.campaign_created', e.id, { title: e.title });
    if (e.uplift != null) this.plan.paceChanged(companyId);
    return this.view(e);
  }

  private async own(companyId: number, id: number): Promise<Row> {
    const e = await this.prisma.marketingEvent.findFirst({ where: { id, company_id: companyId, kind: 'campaign' } });
    if (!e) throw new NotFoundException('That campaign was not found.');
    return e;
  }

  async update(companyId: number, userId: number, id: number, d: EventInput) {
    const was = await this.own(companyId, id);
    const e = await this.prisma.marketingEvent.update({ where: { id }, data: await this.clean(companyId, d, was) });
    await this.audit(companyId, userId, 'marketing_plan.campaign_changed', id, { before: this.view(was), after: this.view(e) });
    if (e.uplift != null || was.uplift != null) this.plan.paceChanged(companyId);
    return this.view(e);
  }

  async remove(companyId: number, userId: number, id: number) {
    const e = await this.own(companyId, id);
    await this.prisma.marketingEvent.delete({ where: { id } });
    await this.audit(companyId, userId, 'marketing_plan.campaign_deleted', id, this.view(e));
    if (e.uplift != null) this.plan.paceChanged(companyId);
    return { ok: true };
  }

  /** Move, hide or mark quiet a ready-made occasion; `reset` puts it back. */
  async occasion(companyId: number, userId: number, key: string, d: { from?: string; to?: string; quiet?: boolean; hidden?: boolean; reset?: boolean }) {
    const k = await this.clock(companyId);
    const base = occasionsOf(k.country, Number(key.slice(0, 4))).find((o) => o.key === key);
    if (!base) throw new NotFoundException('That day was not found.');
    const where = { company_id_template_key: { company_id: companyId, template_key: key } };
    if (d.reset) await this.prisma.marketingEvent.deleteMany({ where: { company_id: companyId, template_key: key } });
    else {
      const was = await this.prisma.marketingEvent.findUnique({ where });
      const from = d.from ?? (was ? ymd(was.starts_on) : base.from);
      const to = d.to ?? (was ? ymd(was.ends_on) : base.to);
      const problem = rangeProblem(from, to);
      if (problem) throw new BadRequestException(problem);
      if (from.slice(0, 4) !== key.slice(0, 4)) throw new BadRequestException('The day has to stay in the same year.');
      const data = { title: base.title, type: base.type, starts_on: date(from), ends_on: date(to), quiet: d.quiet ?? was?.quiet ?? base.quiet, hidden: d.hidden ?? was?.hidden ?? false };
      await this.prisma.marketingEvent.upsert({ where, create: { company_id: companyId, kind: 'occasion', template_key: key, created_by: userId, ...data }, update: data });
    }
    await this.audit(companyId, userId, 'marketing_plan.occasion', null, { key, ...d });
    return { ok: true };
  }

  async note(companyId: number, month: string, note: string | null) {
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('month must be YYYY-MM');
    const text = note?.trim().slice(0, 2000);
    if (!text) await this.prisma.marketingMonthNote.deleteMany({ where: { company_id: companyId, month } });
    else await this.prisma.marketingMonthNote.upsert({ where: { company_id_month: { company_id: companyId, month } }, create: { company_id: companyId, month, note: text }, update: { note: text } });
    return { ok: true };
  }

  // ── one campaign ───────────────────────────────────────────────────────────

  async event(companyId: number, id: number, viewer: Viewer) {
    const e = await this.own(companyId, id);
    const v = this.view(e);
    const k = await this.clock(companyId);
    const money = mayEdit(viewer.role);
    const links = await this.prisma.marketingEventLink.findMany({ where: { event_id: id }, orderBy: { id: 'asc' } });
    const refs = (kind: LinkKind) => links.filter((l) => l.kind === kind).map((l) => l.ref);
    const until = k.today < v.to ? k.today : v.to;
    const started = k.today >= v.from;

    const [pieces, products, ads, shown, currency] = await Promise.all([
      refs('content').length ? this.prisma.contentItem.findMany({ where: { company_id: companyId, collection_id: { in: refs('content').map(Number) } }, select: { status: true } }) : null,
      v.productKeys.length ? this.plan.productInfo(companyId, v.productKeys) : [],
      started && refs('ad_campaign').length ? this.adNumbers(companyId, refs('ad_campaign'), v.from, until) : null,
      this.linkViews(companyId, links),
      this.plan.currency(companyId),
    ]);
    const content = pieces ? { ready: pieces.filter((p) => p.status === 'approved' || p.status === 'published').length, total: pieces.length } : null;
    const stock = await this.stock(companyId, products, v.from, v.to, v.uplift ?? 0);

    let result = null;
    if (started) {
      const days = daysOf(v.from, until);
      const prev = { from: shiftDay(v.from, -days), to: shiftDay(v.from, -1) };
      const [now, was, fresh, freshWas] = await Promise.all([
        this.plan.rangeTotals(companyId, v.from, until, v.brandId, v.productKeys), this.plan.rangeTotals(companyId, prev.from, prev.to, v.brandId, v.productKeys),
        this.plan.newCustomers(companyId, v.from, until, v.brandId, v.productKeys), this.plan.newCustomers(companyId, prev.from, prev.to, v.brandId, v.productKeys),
      ]);
      const change = (a: number, b: number) => (b > 0 ? Math.round((a / b - 1) * 1000) / 1000 : null);
      result = {
        days, over: k.today > v.to, prev, orders: now.orders, ordersWas: was.orders, units: now.units, unitsWas: was.units, newCustomers: fresh, newCustomersWas: freshWas,
        salesChange: change(now.gross, was.gross), sales: money ? now.gross : null, salesWas: money ? was.gross : null,
        ads: ads ? { spend: money ? ads.spend : null, orders: ads.orders, sales: money ? ads.sales : null } : null,
      };
    }
    return {
      ...v, canEdit: money, currency, products: products.map((p) => ({ key: p.key, title: p.title })), content, stock, links: shown, result,
      steps: steps({ today: k.today, from: v.from, to: v.to, datesOpen: v.datesOpen, brief: !!(v.brief || v.offer), content, stock: stock && { checked: stock.length, short: stock.filter((s) => s.short).map((s) => ({ title: s.title, days: s.days ?? 0 })) }, linked: links.filter((l) => l.kind !== 'content' && l.kind !== 'pr').length }),
      // Extra sales the shop saw on these days: a start for next year's number.
      upliftSeen: result?.over && result.salesChange != null ? result.salesChange : null,
    };
  }

  /** Counted products only: days of stock against days of campaign. null = this workspace doesn't run stock here. */
  private async stock(companyId: number, products: Array<{ title: string; itemIds: number[] }>, from: string, to: string, uplift: number) {
    const ids = [...new Set(products.flatMap((p) => p.itemIds))];
    if (!ids.length || !(await this.features.enabled(companyId, 'inventory'))) return null;
    const { rows } = await this.planner.plan(companyId, { itemIds: ids });
    const days = daysOf(from, to);
    return products.flatMap((p) => {
      const mine = rows.filter((r) => p.itemIds.includes(r.itemId) && r.counted);
      if (!mine.length) return [];
      const ready = mine.reduce((a, r) => a + Math.max(0, r.readyToSell), 0);
      const cover = coverDays(ready, mine.reduce((a, r) => a + r.soldPerDay, 0), uplift);
      return [{ title: p.title, ready, incoming: mine.reduce((a, r) => a + r.incoming, 0), days: cover, short: cover != null && cover < days }];
    });
  }

  private async adNumbers(companyId: number, campaignIds: string[], from: string, to: string) {
    const [[s], [o]] = await Promise.all([
      this.prisma.$queryRaw<Array<{ v: unknown }>>`SELECT SUM(spend_base) v FROM ad_insights_daily WHERE company_id = ${companyId} AND date >= ${from} AND date <= ${to} AND campaign_id IN (${Prisma.join(campaignIds)})`,
      this.prisma.$queryRaw<Array<{ c: unknown; v: unknown }>>`SELECT SUM(credit) c, SUM(net) v FROM growth_attribution WHERE company_id = ${companyId} AND model = 'last' AND win = 7 AND order_date >= ${from} AND order_date <= ${to} AND campaign_id IN (${Prisma.join(campaignIds)})`,
    ]);
    return { spend: Math.round(Number(s?.v ?? 0)), orders: Math.round(Number(o?.c ?? 0)), sales: Math.round(Number(o?.v ?? 0)) };
  }

  /** Each linked thing with its own name and state today. A thing that was deleted says so. */
  private async linkViews(companyId: number, links: Array<{ id: number; kind: string; ref: string; name: string | null }>) {
    const of = (k: LinkKind) => links.filter((l) => l.kind === k).map((l) => l.ref);
    const ints = (k: LinkKind) => of(k).map(Number).filter(Number.isInteger);
    const [ads, folders, posts, social, casts, prs] = await Promise.all([
      this.prisma.adEntity.findMany({ where: { company_id: companyId, level: 'campaign', external_id: { in: of('ad_campaign') } }, select: { external_id: true, name: true, status: true, platform: true } }),
      this.prisma.contentCollection.findMany({ where: { company_id: companyId, id: { in: ints('content') } }, select: { id: true, name: true, status: true } }),
      this.prisma.growthPost.findMany({ where: { company_id: companyId, id: { in: ints('post') } }, select: { id: true, caption: true, permalink: true, source: true, likes: true } }),
      this.prisma.socialPost.findMany({ where: { company_id: companyId, id: { in: ints('social_post') } }, select: { id: true, caption: true, status: true } }),
      this.prisma.broadcast.findMany({ where: { company_id: companyId, id: { in: ints('broadcast') } }, select: { id: true, name: true, status: true, sent_count: true } }),
      this.prisma.prCampaign.findMany({ where: { company_id: companyId, id: { in: ints('pr') } }, select: { id: true, name: true, active: true } }),
    ]);
    const first = (s: string | null) => s?.split('\n')[0].slice(0, 90) || 'Post';
    return links.map((l) => {
      const base = { id: l.id, kind: l.kind as LinkKind, ref: l.ref };
      const gone = { ...base, name: l.name ?? 'Deleted', state: 'Deleted', href: null as string | null };
      switch (l.kind) {
        case 'ad_campaign': { const x = ads.find((a) => a.external_id === l.ref); return x ? { ...base, name: x.name ?? 'Campaign', state: x.status === 'ACTIVE' ? 'Running' : 'Not running', href: '/growth/campaigns' } : gone; }
        case 'content': { const x = folders.find((a) => String(a.id) === l.ref); return x ? { ...base, name: x.name, state: 'Content folder', href: '/content' } : gone; }
        case 'post': { const x = posts.find((a) => String(a.id) === l.ref); return x ? { ...base, name: first(x.caption), state: x.source, href: x.permalink } : gone; }
        case 'social_post': { const x = social.find((a) => String(a.id) === l.ref); return x ? { ...base, name: first(x.caption), state: x.status, href: '/content/posts' } : gone; }
        case 'broadcast': { const x = casts.find((a) => String(a.id) === l.ref); return x ? { ...base, name: x.name, state: `${x.status}${x.sent_count ? `, ${x.sent_count.toLocaleString('en-US')} sent` : ''}`, href: '/broadcasts' } : gone; }
        default: { const x = prs.find((a) => String(a.id) === l.ref); return x ? { ...base, name: x.name, state: x.active ? 'Open' : 'Closed', href: '/pr' } : gone; }
      }
    });
  }

  /** Things that look like part of this campaign: by name first, then by date. A person adds them. */
  async suggestions(companyId: number, id: number) {
    const e = await this.own(companyId, id);
    const v = this.view(e);
    const k = await this.clock(companyId);
    const taken = new Set((await this.prisma.marketingEventLink.findMany({ where: { event_id: id }, select: { kind: true, ref: true } })).map((l) => `${l.kind}:${l.ref}`));
    const near = { from: shiftDay(v.from, -14), to: shiftDay(v.to, 3) };
    const b = dayBounds(v.from, v.to, k.off);
    const wide = dayBounds(near.from, near.to, k.off);
    const mods = await this.features.modules(companyId);
    const [ads, folders, posts, social, casts, prs] = await Promise.all([
      this.prisma.$queryRaw<Array<{ id: string; name: string | null; platform: string; spend: unknown }>>`
        SELECT i.campaign_id id, MAX(c.name) name, i.platform, SUM(i.spend_base) spend FROM ad_insights_daily i
          LEFT JOIN ad_entities c ON c.account_id = i.account_id AND c.level = 'campaign' AND c.external_id = i.campaign_id
         WHERE i.company_id = ${companyId} AND i.date >= ${near.from} AND i.date <= ${near.to} GROUP BY i.campaign_id, i.platform ORDER BY spend DESC LIMIT 200`,
      mods.content ? this.prisma.contentCollection.findMany({ where: { company_id: companyId, kind: 'campaign', status: 'active' }, select: { id: true, name: true, launch_date: true }, take: 300 }) : [],
      this.prisma.growthPost.findMany({ where: { company_id: companyId, posted_at: { gte: b.from, lt: b.to }, source: { not: 'drive' } }, select: { id: true, caption: true, source: true, likes: true }, orderBy: { likes: 'desc' }, take: 60 }),
      mods.social_publish ? this.prisma.socialPost.findMany({ where: { company_id: companyId, scheduled_at: { gte: b.from, lt: b.to }, status: { not: 'cancelled' } }, select: { id: true, caption: true }, take: 50 }) : [],
      this.prisma.broadcast.findMany({ where: { company_id: companyId, scheduled_at: { gte: wide.from, lt: wide.to } }, select: { id: true, name: true, scheduled_at: true }, take: 50 }),
      mods.pr ? this.prisma.prCampaign.findMany({ where: { company_id: companyId, active: true }, select: { id: true, name: true }, take: 100 }) : [],
    ]);
    const out: Array<{ kind: LinkKind; ref: string; name: string; why: string; score: number }> = [];
    const add = (kind: LinkKind, ref: string, name: string, dated: string | null) => {
      if (taken.has(`${kind}:${ref}`)) return;
      const m = nameMatch(v.title, name);
      if (m < 0.5 && !dated) return;
      out.push({ kind, ref, name: name.slice(0, 120), why: m >= 0.5 ? 'Same name' : (dated as string), score: m * 10 + (dated ? 1 : 0) });
    };
    for (const a of ads) add('ad_campaign', a.id, a.name ?? a.id, null);
    for (const f of folders) add('content', String(f.id), f.name, f.launch_date && ymd(f.launch_date) >= near.from && ymd(f.launch_date) <= v.to ? 'Goes live around these days' : null);
    for (const p of posts) add('post', String(p.id), p.caption?.split('\n')[0] || 'Post', 'Posted on these days');
    for (const p of social) add('social_post', String(p.id), p.caption.split('\n')[0] || 'Post', 'Scheduled on these days');
    for (const c of casts) add('broadcast', String(c.id), c.name, c.scheduled_at && c.scheduled_at >= b.from && c.scheduled_at < b.to ? 'Goes out on these days' : null);
    for (const p of prs) add('pr', String(p.id), p.name, null);
    const seen = new Map<string, number>();
    return out.sort((a, b2) => b2.score - a.score).filter((x) => { const c = (seen.get(x.kind) ?? 0) + 1; seen.set(x.kind, c); return c <= 5; }).map(({ score: _s, ...x }) => x);
  }

  async link(companyId: number, userId: number, id: number, kind: LinkKind, ref: string) {
    await this.own(companyId, id);
    const name = await this.nameOf(companyId, kind, ref);
    if (name == null) throw new NotFoundException('That was not found. Refresh and try again.');
    await this.prisma.marketingEventLink.upsert({ where: { event_id_kind_ref: { event_id: id, kind, ref } }, create: { company_id: companyId, event_id: id, kind, ref, name: name.slice(0, 255), created_by: userId }, update: {} });
    return { ok: true };
  }

  /** The thing's own name, only when it belongs to this workspace. */
  private async nameOf(companyId: number, kind: LinkKind, ref: string): Promise<string | null> {
    const n = Number(ref);
    const where = { id: Number.isInteger(n) ? n : -1, company_id: companyId };
    switch (kind) {
      case 'ad_campaign': { const x = await this.prisma.adEntity.findFirst({ where: { company_id: companyId, level: 'campaign', external_id: ref }, select: { name: true } }); return x ? x.name ?? 'Campaign' : null; }
      case 'content': return (await this.prisma.contentCollection.findFirst({ where, select: { name: true } }))?.name ?? null;
      case 'post': { const x = await this.prisma.growthPost.findFirst({ where, select: { caption: true } }); return x ? x.caption?.split('\n')[0] || 'Post' : null; }
      case 'social_post': { const x = await this.prisma.socialPost.findFirst({ where, select: { caption: true } }); return x ? x.caption.split('\n')[0] || 'Post' : null; }
      case 'broadcast': return (await this.prisma.broadcast.findFirst({ where, select: { name: true } }))?.name ?? null;
      default: return (await this.prisma.prCampaign.findFirst({ where, select: { name: true } }))?.name ?? null;
    }
  }

  async unlink(companyId: number, id: number, linkId: number) {
    const r = await this.prisma.marketingEventLink.deleteMany({ where: { id: linkId, event_id: id, company_id: companyId } });
    if (!r.count) throw new NotFoundException('Link not found.');
    return { ok: true };
  }

  /** A content campaign (with its Drive folder) for this event, linked at once. */
  async contentFolder(companyId: number, userId: number, id: number) {
    const e = await this.own(companyId, id);
    if (!(await this.features.enabled(companyId, 'content'))) throw new BadRequestException('The Content board is not switched on for this workspace.');
    if (await this.prisma.marketingEventLink.findFirst({ where: { event_id: id, kind: 'content' } })) throw new ConflictException('This campaign already has a content folder.');
    const c = await this.content.createCollection(companyId, userId, { kind: 'campaign', name: e.title, description: e.brief?.slice(0, 2000) ?? undefined, launchDate: ymd(e.starts_on) });
    await this.link(companyId, userId, id, 'content', String(c.id));
    return { id: c.id, name: c.name };
  }

  private async audit(companyId: number, userId: number, action: string, entityId: number | null, meta: object) {
    await this.prisma.auditLog
      .create({ data: { company_id: companyId, user_id: userId, action, entity: 'marketing_plan', entity_id: entityId, metadata: meta as Prisma.InputJsonValue } })
      .catch((e: Error) => this.logger.warn(`audit ${action}: ${e.message}`));
  }
}
