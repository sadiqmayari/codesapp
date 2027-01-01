import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { GrowthQueryService, RangeQuery } from './growth-query.service';
import { GrowthMirrorService } from '../store/growth-mirror.service';
import { AdAccountsService } from './ad-accounts.service';
import { claimLooksWrong } from '../attribution/reconcile';
import { n } from '../growth.util';
import { ReorderPlannerService } from '../../inventory/reorder-planner.service';
import { resolveInventorySettings } from '../../inventory/core/settings';
import { GrowthPlanService } from '../targets/growth-plan.service';
import { costOver } from '../targets/plan-gap';
import { FeatureService } from '../../../common/services/feature.service';

export interface Opportunity {
  id: string;
  kind: 'scale' | 'cut' | 'fatigue' | 'geo' | 'capi' | 'data' | 'setup' | 'stock';
  severity: 'good' | 'bad' | 'warn' | 'info';
  title: string;
  detail: string;
  /** Estimated monthly impact in base currency (null when not quantifiable). */
  impact: number | null;
  impactLabel: string;
  entityId?: string;
  /** One-click change the UI can stage (goes through AdManageService preview → publish). */
  action?:
    | { kind: 'scale'; campaignId: string; pct: number; label: string }
    | { kind: 'patch'; level: 'campaign' | 'adset' | 'ad'; entityId: string; patch: { status: 'PAUSED' }; label: string };
}

const PLATFORM_NAME: Record<string, string> = { meta: 'Meta', google: 'Google', tiktok: 'TikTok', snap: 'Snapchat' };

type CampaignRow = {
  id: string;
  name: string;
  level: string;
  spend: number;
  expected: number;
  expRoas: number | null;
  roas: number | null;
  net: number;
  frequency: number | null;
  status: string | null;
  children: CampaignRow[];
};

/**
 * Deterministic opportunity rules (the AI only explains them — it never invents
 * them). Inputs: the last 14 days of campaigns + break-even ROAS + delivery
 * outcomes by city + data-coverage checks.
 */
@Injectable()
export class GrowthOpportunityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly query: GrowthQueryService,
    private readonly mirror: GrowthMirrorService,
    private readonly accounts: AdAccountsService,
    private readonly planner: ReorderPlannerService,
    private readonly features: FeatureService,
    private readonly plan: GrowthPlanService,
  ) {}

  async list(companyId: number, q: RangeQuery): Promise<Opportunity[]> {
    const [overview, camps, accountList] = await Promise.all([
      this.query.overview(companyId, { ...q, compare: 'none' }),
      this.query.campaigns(companyId, q),
      this.accounts.list(companyId),
    ]);
    const days = Math.max(1, overview.range.days);
    const monthly = (v: number) => (v / days) * 30;
    const be = (overview.kpis.breakEvenRoas?.value as number | null) ?? null;
    const totalSpend = (overview.kpis.spend?.value as number) ?? 0;
    const out: Opportunity[] = [];

    if (!accountList.accounts.length) {
      out.push({ id: 'setup:connect', kind: 'setup', severity: 'info', title: 'Connect an ad account',
        detail: 'Connect Meta Ads to see spend, ROAS and profit per campaign next to your orders.', impact: null, impactLabel: 'Setup' });
    }
    for (const a of accountList.accounts) {
      if (a.health === 'error') {
        out.push({ id: `setup:err:${a.id}`, kind: 'setup', severity: 'bad', title: `${a.name ?? a.externalId}: sync failing`,
          detail: a.lastError ?? 'The last sync failed.', impact: null, impactLabel: 'Fix' });
      }
      if (a.timezoneMismatch) {
        out.push({ id: `setup:tz:${a.id}`, kind: 'setup', severity: 'warn', title: `${a.name ?? a.externalId} uses a different timezone`,
          detail: `The ad account reports days in ${a.timezone}, your workspace uses another timezone, so daily spend and sales are offset by a few hours.`,
          impact: null, impactLabel: 'Check' });
      }
    }

    const rows = camps.rows as unknown as CampaignRow[];
    if (be != null) {
      for (const c of rows) {
        if (c.spend <= 0 || c.roas == null) continue;
        const share = totalSpend ? c.spend / totalSpend : 0;
        const freq = c.frequency ?? 0;
        if (c.roas >= be * 1.3 && freq < 2.5 && share >= 0.05 && /ACTIVE/i.test(c.status ?? 'ACTIVE')) {
          // +20% budget at the fitted elasticity (~0.7) keeps most of the return.
          const extraSpend = c.spend * 0.2;
          const gain = extraSpend * c.roas * 0.7 - extraSpend * (be > 0 ? 1 : 0);
          out.push({ id: `scale:${c.id}`, kind: 'scale', severity: 'good', entityId: c.id,
            title: `Scale ${c.name} by 20%`,
            detail: `ROAS ${c.roas.toFixed(2)}× vs break-even ${be.toFixed(2)}×, frequency ${freq.toFixed(1)}. There is room before fatigue.`,
            impact: monthly(Math.max(0, gain)), impactLabel: 'expected net / mo',
            action: { kind: 'scale', campaignId: c.id, pct: 20, label: 'Stage +20% budget' } });
        } else if (c.roas < be * 0.85 && share >= 0.05) {
          const loss = c.spend - c.net / be;
          out.push({ id: `cut:${c.id}`, kind: 'cut', severity: 'bad', entityId: c.id,
            title: `${c.name} is below break-even`,
            detail: `ROAS ${c.roas.toFixed(2)}× vs break-even ${be.toFixed(2)}×. Cut budget or fix targeting before it loses more.`,
            impact: monthly(Math.max(0, loss)), impactLabel: 'saved / mo',
            action: c.roas < be * 0.6
              ? { kind: 'patch', level: 'campaign', entityId: c.id, patch: { status: 'PAUSED' }, label: 'Stage pause' }
              : { kind: 'scale', campaignId: c.id, pct: -30, label: 'Stage −30% budget' } });
        }
      }
    }

    const creatives = await this.query.creatives(companyId, q);
    for (const ad of creatives.rows.slice(0, 40) as Array<Record<string, unknown>>) {
      if (!ad.fatigued) continue;
      const t = ad.ctrTrend as { ctr: number; prevCtr: number; freq: number };
      out.push({ id: `fatigue:${ad.id}`, kind: 'fatigue', severity: 'warn', entityId: String(ad.id),
        title: `Refresh “${ad.name}”`,
        detail: `CTR fell from ${t.prevCtr.toFixed(2)}% to ${t.ctr.toFixed(2)}% week over week while frequency reached ${t.freq.toFixed(1)}.`,
        impact: monthly(n(ad.spend) * 0.1), impactLabel: 'spend at risk / mo',
        action: { kind: 'patch', level: 'ad', entityId: String(ad.id), patch: { status: 'PAUSED' }, label: 'Stage pause ad' } });
    }

    out.push(...(await this.geoRules(companyId, q, monthly)));

    // Ads tagged by NAME in their UTMs can't be told apart when copies share a name.
    const [dup] = await this.prisma.$queryRawUnsafe<Array<{ names: bigint | number; ads: bigint | number }>>(
      `SELECT COUNT(*) names, COALESCE(SUM(c), 0) ads FROM (
         SELECT e.name, COUNT(DISTINCT e.external_id) c
           FROM ad_entities e
           JOIN ad_insights_daily i ON i.company_id = e.company_id AND i.ad_id = e.external_id
          WHERE e.company_id = ? AND e.level = 'ad' AND e.name IS NOT NULL AND i.spend > 0 AND i.date >= ?
          GROUP BY e.name HAVING c > 1) x`,
      companyId,
      q.from,
    ).catch(() => [{ names: 0, ads: 0 }]);
    if (Number(dup?.names ?? 0) > 0) {
      out.push({ id: 'data:dup-names', kind: 'data', severity: 'warn',
        title: `${Number(dup.names)} ad names are shared by ${Number(dup.ads)} ads`,
        detail: 'Orders tagged with an ad NAME go to the copy that was spending when the customer clicked, which is usually right but not always. In Meta Ads Manager set the URL parameters to utm_campaign={{campaign.id}}&utm_content={{ad.id}} so every order lands on the exact ad.',
        impact: null, impactLabel: 'Fix tracking' });
    }

    const rec = await this.query.reconciliation(companyId, q).catch(() => null);
    for (const p of rec?.platforms ?? []) {
      if (!claimLooksWrong(p)) continue;
      const name = PLATFORM_NAME[p.platform] ?? p.platform;
      out.push({ id: `data:claims:${p.platform}`, kind: 'data', severity: 'warn',
        title: `${name} claims ${Math.round(p.claimedOrders)} orders, we can see ${Math.round(p.orders - p.chatOrders)}`,
        detail: `${name} also counts people who only saw an ad, so some gap is normal. One this large can mean the ad links are missing their tracking tags. Compare campaigns in Growth → Attribution before raising budgets on ${name}'s own numbers.`,
        impact: null, impactLabel: 'Check tracking' });
    }

    const cov = overview.coverage;
    if (cov.unitsWithCostPct != null && cov.unitsWithCostPct < 95) {
      out.push({ id: 'data:cogs', kind: 'data', severity: 'warn', title: `${(100 - cov.unitsWithCostPct).toFixed(0)}% of units have no cost price`,
        detail: 'Profit is overstated until cost prices are filled in. Sync costs from Shopify or edit them in Inventory.', impact: null, impactLabel: 'Fix data' });
    }
    if (cov.breakdownPct != null && cov.breakdownPct < 90) {
      out.push({ id: 'data:breakdown', kind: 'data', severity: 'info', title: 'Some orders lack a discount breakdown',
        detail: `${(100 - cov.breakdownPct).toFixed(0)}% of orders were imported before discounts were captured. Run "Backfill order financials".`,
        impact: null, impactLabel: 'Fix data' });
    }
    if (cov.shippingEstimatedPct != null && cov.shippingEstimatedPct > 50) {
      out.push({ id: 'data:ship', kind: 'data', severity: 'info', title: 'Shipping cost is mostly estimated',
        detail: 'Upload courier invoices so profit uses the real charge per parcel instead of your average rate.', impact: null, impactLabel: 'Fix data' });
    }

    const metaAccounts = await this.prisma.adAccount.findMany({
      where: { company_id: companyId, platform: 'meta', status: 'active' },
      select: { capi_enabled: true },
    });
    if (metaAccounts.length && !metaAccounts.some((a) => a.capi_enabled)) {
      const rto = (overview.kpis.rtoRate?.value as number | null) ?? null;
      out.push({ id: 'capi:delivered', kind: 'capi', severity: 'info',
        title: 'Send delivered orders back to Meta',
        detail: `Meta optimises for placed orders${rto != null ? `, ${rto.toFixed(0)}% of which come back` : ''}. Turn on delivered-purchase events so it learns which buyers actually pay.`,
        impact: null, impactLabel: '+8–15% ROAS typical' });
    }

    out.push(...(await this.stockRules(companyId).catch(() => [])));
    out.push(...(await this.planRules(companyId).catch(() => [])));

    const rank = { bad: 0, good: 1, warn: 2, info: 3 } as const;
    return out.sort((a, b) => (b.impact ?? -1) - (a.impact ?? -1) || rank[a.severity] - rank[b.severity]);
  }

  /**
   * Ads are sending buyers to products that are out of stock or run out
   * within a week (inventory v3, counted items only). Wires the
   * `adsOutOfStockAlert` inventory setting.
   */
  private async stockRules(companyId: number): Promise<Opportunity[]> {
    if (!(await this.features.inventoryEnabled(companyId))) return [];
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { inventory_settings: true } });
    if (!resolveInventorySettings(c?.inventory_settings).adsOutOfStockAlert) return [];
    // growth_order_facts and shopify_orders have different collations in prod, so the
    // gid join needs COLLATE on both sides (it failed silently with error 1267 before).
    // The 9-day window on the order keeps that un-indexed compare to one week of rows.
    const adItems = await this.prisma.$queryRaw<Array<{ item_id: number; orders: bigint | number }>>`
      SELECT v.item_id, COUNT(DISTINCT o.id) AS orders
      FROM growth_order_facts f
      JOIN shopify_orders o ON o.company_id = f.company_id
        AND o.shopify_created_at >= CURDATE() - INTERVAL 9 DAY
        AND o.shopify_order_gid COLLATE utf8mb4_general_ci = f.order_gid COLLATE utf8mb4_general_ci
      JOIN JSON_TABLE(o.line_items, '$[*]' COLUMNS(variantId VARCHAR(120) PATH '$.variantId')) li
      JOIN inventory_variants v ON v.company_id = o.company_id AND v.shopify_store_id = o.shopify_store_id
        AND v.shopify_variant_gid COLLATE utf8mb4_general_ci = li.variantId COLLATE utf8mb4_general_ci
      WHERE f.company_id = ${companyId} AND f.order_date >= CURDATE() - INTERVAL 7 DAY AND f.lt_campaign_id IS NOT NULL AND v.item_id IS NOT NULL
      GROUP BY v.item_id`;
    if (!adItems.length) return [];
    const ordersBy = new Map(adItems.map((r) => [Number(r.item_id), Number(r.orders)]));
    const { rows } = await this.planner.plan(companyId, { itemIds: [...ordersBy.keys()] });
    const short = rows
      .filter((r) => r.counted && (r.readyToSell <= 0 || (r.daysCover != null && r.daysCover < 7)))
      .sort((a, b) => (ordersBy.get(b.itemId) ?? 0) - (ordersBy.get(a.itemId) ?? 0))
      .slice(0, 5);
    if (!short.length) return [];
    return [{
      id: 'stock:ads', kind: 'stock', severity: 'bad',
      title: `Ads are selling ${short.length === 1 ? 'a product that is' : `${short.length} products that are`} running out`,
      detail: short.map((r) => `${r.title}: ${r.readyToSell <= 0 ? 'out of stock' : `${r.daysCover} days left`} (${ordersBy.get(r.itemId)} ad orders this week)`).join(' · ') + '. Pause or move budget until stock arrives, or reorder now.',
      impact: null, impactLabel: 'Stock',
    }];
  }

  /** Cities whose RTO rate on ad-driven orders is far above the store average. */
  /** Products whose ads cost more per sold unit than their own target allows (Growth → Targets). */
  private async planRules(companyId: number): Promise<Opportunity[]> {
    const month = new Date().toISOString().slice(0, 7);
    if (!(await this.prisma.productTarget.count({ where: { company_id: companyId, month, ad_budget: { not: null } } }))) return [];
    const v = await this.plan.month(companyId, month);
    return v.products.flatMap((p) => {
      const over = costOver(p);
      if (over == null) return [];
      const allowed = (p.adBudget as number) / p.units;
      return [{ id: `plan:cost:${p.key}`, kind: 'cut' as const, severity: 'warn' as const, title: `${p.title}: ads cost ${Math.round(over * 100)}% more per unit than planned`,
        detail: `${Math.round(p.spend / p.sold).toLocaleString('en-US')} per unit sold this month, the target allows ${Math.round(allowed).toLocaleString('en-US')}.`,
        impact: Math.round(p.spend - allowed * p.sold), impactLabel: 'over plan so far' }];
    });
  }

  private async geoRules(companyId: number, q: RangeQuery, monthly: (v: number) => number): Promise<Opportunity[]> {
    const rows = await this.mirror.query(companyId,
      `SELECT lt_campaign_id c, city, COUNT(*) o, SUM(lifecycle = 'rto') r, SUM(lifecycle = 'delivered') d, SUM(net) v
         FROM {facts}
        WHERE company_id = :co AND order_date >= :from AND order_date <= :to AND lt_campaign_id IS NOT NULL AND city IS NOT NULL
        GROUP BY lt_campaign_id, city`,
      { co: ['Int32', companyId], from: ['Date', q.from], to: ['Date', q.to] });
    let D = 0;
    let R = 0;
    for (const r of rows) {
      D += n(r.d);
      R += n(r.r);
    }
    const base = D + R ? R / (D + R) : 0;
    const bad = rows
      .filter((r) => n(r.d) + n(r.r) >= 15 && n(r.r) / (n(r.d) + n(r.r)) >= base + 0.15)
      .map((r) => ({ city: String(r.city), rate: n(r.r) / (n(r.d) + n(r.r)), lost: n(r.v) * (n(r.r) / Math.max(1, n(r.o))) }))
      .sort((a, b) => b.lost - a.lost)
      .slice(0, 5);
    if (!bad.length) return [];
    const total = bad.reduce((a, b) => a + b.lost, 0);
    return [{
      id: 'geo:rto', kind: 'geo', severity: 'bad',
      title: `High RTO from ${bad.map((b) => cap(b.city)).slice(0, 3).join(', ')}`,
      detail: `${bad.map((b) => `${cap(b.city)} ${(b.rate * 100).toFixed(0)}%`).join(' · ')} returned, vs ${(base * 100).toFixed(0)}% overall. Exclude these cities or require an advance payment there.`,
      impact: monthly(total), impactLabel: 'returned / mo',
    }];
  }
}

function cap(s: string) {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}
