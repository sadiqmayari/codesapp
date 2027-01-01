import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { GrowthQueryService } from '../../growth/services/growth-query.service';
import { GrowthOpportunityService } from '../../growth/services/growth-opportunity.service';
import { GrowthTargetService } from '../../growth/services/growth-target.service';
import { PlanBriefService } from '../../growth/targets/plan-brief.service';
import { ShopifyService } from '../../integrations/shopify/shopify.service';
import { InventoryLedgerService } from '../../inventory/core/inventory-ledger.service';

/** One product the team may talk about — price and stock come from the store, never the model. */
export interface FactProduct {
  variantId: string;
  title: string;
  units: number;
  revenue: number;
  price: number | null;
  available: number | null;
}

/**
 * The weekly facts snapshot: every number the team may quote. Computed by
 * code from Growth, orders, segments and the store; the model only picks
 * keys and phrasing. Stored once per tenant week in gl_snapshots.
 */
export interface GlFacts {
  week: string;
  today: string;
  currency: string;
  range: { from: string; to: string };
  kpis: Record<string, { value: number | null; prev: number | null }>;
  target: { month: string; netSalesTarget: number | null; expectedSoFar: number | null; chance: number | null; status: string | null } | null;
  products: FactProduct[];
  segments: Array<{ id: number; name: string; count: number; kind: string }>;
  opportunities: Array<{ id: string; kind: string; title: string; detail: string; impact: number | null; action?: unknown }>;
  store: { chargesDelivery: boolean; offersCod: boolean; orders60: number; hasStore: boolean };
  channels: { metaPages: number; instagram: number; adAccounts: number; marketingTemplates: number; whatsapp: boolean };
  competitors: number;
  /** Marketing plan: coming campaigns, occasions, unit targets, learnings. Absent in older snapshots. */
  plan?: string[];
}

@Injectable()
export class GlFactsService {
  private readonly logger = new Logger(GlFactsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly query: GrowthQueryService,
    private readonly opps: GrowthOpportunityService,
    private readonly targets: GrowthTargetService,
    private readonly shopify: ShopifyService,
    private readonly ledger: InventoryLedgerService,
    private readonly planBrief: PlanBriefService,
  ) {}

  /** Tenant-local today (YYYY-MM-DD) and the Monday of its week. */
  clock(tz: string, now = new Date()): { today: string; week: string; weekday: number; hour: number } {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' })
      .formatToParts(now)
      .reduce<Record<string, string>>((a, p) => ((a[p.type] = p.value), a), {});
    const today = `${parts.year}-${parts.month}-${parts.day}`;
    const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((wd + 6) % 7));
    return { today, week: d.toISOString().slice(0, 10), weekday: wd, hour: Number(parts.hour) % 24 };
  }

  /** Latest snapshot, building this week's when missing (or `fresh`). */
  async get(companyId: number, tz: string, fresh = false): Promise<GlFacts> {
    const { week } = this.clock(tz);
    if (!fresh) {
      const row = await this.prisma.glSnapshot.findUnique({ where: { company_id_week: { company_id: companyId, week } } });
      if (row && Date.now() - row.updated_at.getTime() < 6 * 3600_000) return row.facts as unknown as GlFacts;
    }
    const facts = await this.build(companyId, tz);
    const json = facts as unknown as Prisma.InputJsonValue;
    await this.prisma.glSnapshot.upsert({
      where: { company_id_week: { company_id: companyId, week } },
      create: { company_id: companyId, week, facts: json },
      update: { facts: json },
    });
    return facts;
  }

  async build(companyId: number, tz: string): Promise<GlFacts> {
    const { today, week } = this.clock(tz);
    const to = addDays(today, -1);
    const from = addDays(to, -27);
    const q = { from, to, compare: 'prev' as const };
    const safe = async <T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
      try {
        return await fn();
      } catch (e) {
        this.logger.warn(`gl facts ${label} co=${companyId}: ${(e as Error).message}`);
        return fallback;
      }
    };

    const [overview, opportunities, target, products, segments, store, channels, competitors, plan] = await Promise.all([
      safe('overview', () => this.query.overview(companyId, q) as Promise<{ currency: string; kpis: GlFacts['kpis'] }>, null),
      safe('opps', () => this.opps.list(companyId, q), []),
      safe('target', () => this.targets.status(companyId, today.slice(0, 7)), null),
      safe('products', () => this.topProducts(companyId), []),
      safe('segments', () => this.segments(companyId), []),
      safe('store', () => this.storeFacts(companyId), { chargesDelivery: true, offersCod: true, orders60: 0, hasStore: false }),
      safe('channels', () => this.channels(companyId), { metaPages: 0, instagram: 0, adAccounts: 0, marketingTemplates: 0, whatsapp: false }),
      safe('competitors', () => this.prisma.glCompetitor.count({ where: { company_id: companyId, active: true } }), 0),
      safe('plan', () => this.planBrief.lines(companyId), [] as string[]),
    ]);

    const t = target as null | { target: { netSalesTarget: number | null }; actual: { expected: number } | null; pacing: { chance?: number; status?: string } | null };
    return {
      week,
      today,
      currency: overview?.currency ?? 'PKR',
      range: { from, to },
      kpis: pickKpis(overview?.kpis ?? {}),
      target: t
        ? {
            month: today.slice(0, 7),
            netSalesTarget: t.target.netSalesTarget,
            expectedSoFar: t.actual?.expected ?? null,
            chance: typeof t.pacing?.chance === 'number' ? t.pacing.chance : null,
            status: typeof t.pacing?.status === 'string' ? t.pacing.status : null,
          }
        : null,
      products,
      segments,
      opportunities: opportunities.slice(0, 10).map((o) => ({ id: o.id, kind: o.kind, title: o.title, detail: o.detail, impact: o.impact, action: o.action })),
      store,
      channels,
      competitors,
      plan,
    };
  }

  /** Best sellers of the last 60 days, with LIVE store price + stock. */
  async topProducts(companyId: number, limit = 12): Promise<FactProduct[]> {
    const rows = await this.prisma.$queryRaw<Array<{ v: string | null; t: string | null; u: unknown; r: unknown; s: number | null }>>`
      SELECT jt.variantId v, MAX(jt.title) t, SUM(jt.quantity) u, SUM(jt.quantity * jt.price - COALESCE(jt.lineDiscount,0)) r, MAX(o.shopify_store_id) s
        FROM shopify_orders o,
             JSON_TABLE(o.line_items, '$[*]' COLUMNS (
               variantId VARCHAR(191) PATH '$.variantId',
               title VARCHAR(255) PATH '$.title',
               quantity INT PATH '$.quantity',
               price DECIMAL(12,2) PATH '$.price',
               lineDiscount DECIMAL(12,2) PATH '$.lineDiscount'
             )) jt
       WHERE o.company_id = ${companyId}
         AND o.cancelled_at IS NULL
         AND o.shopify_created_at >= NOW() - INTERVAL 60 DAY
         AND jt.variantId IS NOT NULL
       GROUP BY jt.variantId
       ORDER BY u DESC
       LIMIT ${limit}`;
    const ids = rows.map((r) => String(r.v));
    const storeId = rows.find((r) => r.s)?.s ?? null;
    const [prices, stock] = await Promise.all([
      this.shopify.liveVariantPrices(companyId, storeId, ids).catch(() => new Map<string, number>()),
      this.ledger.stockFor(companyId, ids, storeId).catch(() => new Map<string, { available: number; sellable: boolean }>()),
    ]);
    return rows.map((r) => {
      const id = String(r.v);
      const st = stock.get(id);
      return {
        variantId: id,
        title: String(r.t ?? '').slice(0, 120),
        units: Number(r.u ?? 0),
        revenue: Math.round(Number(r.r ?? 0)),
        price: prices.get(id) ?? null,
        available: st ? st.available : null,
      };
    });
  }

  private async segments(companyId: number) {
    const rows = await this.prisma.segment.findMany({
      where: { company_id: companyId, enabled: true, stale: false },
      select: { id: true, name: true, last_count: true, kind: true },
      orderBy: { last_count: 'desc' },
      take: 20,
    });
    return rows.filter((r) => (r.last_count ?? 0) > 0).map((r) => ({ id: r.id, name: r.name, count: r.last_count ?? 0, kind: r.kind }));
  }

  private async storeFacts(companyId: number) {
    const r = await this.prisma.$queryRaw<Array<{ n: bigint; ship: bigint; cod: bigint }>>`
      SELECT COUNT(*) n,
             SUM(COALESCE(total_shipping,0) > 0) ship,
             SUM(LOWER(COALESCE(payment_gateway,'')) LIKE '%cash%' OR LOWER(COALESCE(payment_gateway,'')) LIKE '%cod%' OR COALESCE(payment_gateway,'') = 'manual') cod
        FROM shopify_orders
       WHERE company_id = ${companyId} AND shopify_created_at >= NOW() - INTERVAL 60 DAY`;
    const n = Number(r[0]?.n ?? 0);
    const stores = await this.prisma.shopifyStore.count({ where: { company_id: companyId } }).catch(() => 0);
    return {
      orders60: n,
      hasStore: stores > 0 || n > 0,
      // No history = assume the common PK setup (paid delivery, COD on) so nothing promises "free delivery".
      chargesDelivery: n === 0 ? true : Number(r[0]?.ship ?? 0) / n > 0.2,
      offersCod: n === 0 ? true : Number(r[0]?.cod ?? 0) / n > 0.1,
    };
  }

  private async channels(companyId: number) {
    const [pages, ig, ads, templates, wa] = await Promise.all([
      this.prisma.metaPage.count({ where: { company_id: companyId, status: { not: 'disconnected' } } }),
      this.prisma.metaPage.count({ where: { company_id: companyId, status: { not: 'disconnected' }, ig_user_id: { not: null } } }),
      this.prisma.adAccount.count({ where: { company_id: companyId, status: { not: 'disconnected' } } }),
      this.prisma.template.count({ where: { company_id: companyId, status: 'approved', category: 'marketing', deleted_at: null } }),
      this.prisma.company.findUnique({ where: { id: companyId }, select: { phone_number_id: true } }),
    ]);
    return { metaPages: pages, instagram: ig, adAccounts: ads, marketingTemplates: templates, whatsapp: !!wa?.phone_number_id };
  }
}

const KPI_KEYS = ['gross', 'net', 'spend', 'roas', 'expRoas', 'breakEvenRoas', 'orders', 'aov', 'rtoRate', 'newCustomers', 'ncac', 'netProfit', 'discounts'];

function pickKpis(k: Record<string, { value: number | null; prev: number | null }>) {
  const out: GlFacts['kpis'] = {};
  for (const key of KPI_KEYS) if (k[key]) out[key] = { value: round(k[key].value), prev: round(k[key].prev) };
  return out;
}

const round = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);

export function addDays(ymd: string, d: number): string {
  const t = new Date(`${ymd}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
}

/** Facts as compact lines for a prompt (the model may quote ONLY these). */
export function factLines(f: GlFacts): string {
  const k = (key: string) => f.kpis[key]?.value;
  const lines = [
    `currency: ${f.currency}`,
    `last 28 days: net sales ${k('net') ?? '?'}, ad spend ${k('spend') ?? '?'}, orders ${k('orders') ?? '?'}, AOV ${k('aov') ?? '?'}, return rate ${k('rtoRate') ?? '?'}%, ROAS ${k('roas') ?? '?'}x, break-even ROAS ${k('breakEvenRoas') ?? '?'}x, new customers ${k('newCustomers') ?? '?'}`,
    f.target?.netSalesTarget ? `monthly net target ${f.target.netSalesTarget}, expected so far ${f.target.expectedSoFar ?? '?'}, status ${f.target.status ?? '?'}` : 'no monthly target set',
    `store: ${f.store.chargesDelivery ? 'charges delivery' : 'free delivery'}, ${f.store.offersCod ? 'cash on delivery available' : 'no COD'}`,
    'products (variantId | title | units 60d | live price | stock):',
    ...f.products.map((p) => `- ${p.variantId} | ${p.title} | ${p.units} | ${p.price ?? '?'} | ${p.available ?? 'not tracked'}`),
    'customer groups (id | name | people):',
    ...f.segments.map((s) => `- ${s.id} | ${s.name} | ${s.count}`),
    'opportunities spotted by the data:',
    ...f.opportunities.map((o) => `- [${o.kind}] ${o.title}: ${o.detail}`),
    `channels: ${f.channels.metaPages} Facebook pages, ${f.channels.instagram} Instagram, ${f.channels.adAccounts} ad accounts, ${f.channels.marketingTemplates} approved WhatsApp marketing templates`,
    ...(f.plan?.length ? ['the marketing plan (follow it: work for the coming campaigns, nothing that sells on quiet days):', ...f.plan.map((l) => `- ${l}`)] : []),
  ];
  return lines.join('\n');
}
