import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../common/services/cache.service';
import { applyBudget, demandRate, planItem } from './core/reorder-plan';
import { resolveInventorySettings } from './core/settings';

export interface PlanRow {
  itemId: number;
  title: string;
  sku: string | null;
  image: string | null;
  counted: boolean;
  supplierId: number | null;
  supplier: string | null;
  available: number;
  held: number;
  readyToSell: number;
  incoming: number;
  soldPerDay: number;
  leadTimeDays: number;
  daysCover: number | null;
  stockoutOn: string | null;
  safety: number;
  suggested: number;
  low: boolean;
  out: boolean;
  why: string;
  unitCost: number | null;
  moq: number | null;
  packSize: number | null;
}

/**
 * The ONE reorder planner over real data (pure maths in core/reorder-plan.ts).
 * Demand = units on orders per day over 90 days (bundles count towards their
 * parts), days the item had nothing to sell left out; stock = ready to sell
 * (on the shelf − held); on the way = open POs by expected date; supplier
 * terms from inventory_item_suppliers. Cached 10 min per tenant + filter.
 */
@Injectable()
export class ReorderPlannerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  /**
   * Unit targets from Growth → Targets, said beside the planner's own reason.
   * They never change the suggested quantity: the buyer decides which to follow.
   */
  async withTargets(companyId: number, rows: PlanRow[]): Promise<PlanRow[]> {
    const now = new Date();
    const months = [0, 1].map((k) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + k, 1)).toISOString().slice(0, 7));
    const targets = await this.prisma.productTarget.findMany({ where: { company_id: companyId, month: { in: months } }, select: { month: true, units: true, product_keys: true } });
    if (!targets.length) return rows;
    const gids = [...new Set(targets.flatMap((t) => (Array.isArray(t.product_keys) ? t.product_keys.map(String) : [])))];
    const variants = await this.prisma.inventoryVariant.findMany({ where: { company_id: companyId, item_id: { not: null }, product: { shopify_product_gid: { in: gids } } }, select: { item_id: true, product: { select: { shopify_product_gid: true } } } });
    const items = new Map<string, Set<number>>();
    for (const v of variants) items.set(v.product.shopify_product_gid, (items.get(v.product.shopify_product_gid) ?? new Set()).add(v.item_id as number));
    const said = new Map<number, string[]>();
    for (const t of targets.sort((a, b) => a.month.localeCompare(b.month))) {
      const own = new Set((Array.isArray(t.product_keys) ? t.product_keys.map(String) : []).flatMap((k) => [...(items.get(k) ?? [])]));
      // Several sizes share one product target: the number belongs to all of them together.
      const label = `${t.units.toLocaleString('en-US')} in ${new Date(`${t.month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })}${own.size > 1 ? ' over all sizes' : ''}`;
      for (const id of own) said.set(id, [...(said.get(id) ?? []), label]);
    }
    return rows.map((r) => (said.has(r.itemId) ? { ...r, why: `${r.why} Sales target: ${(said.get(r.itemId) as string[]).join(', ')}.` } : r));
  }

  async plan(companyId: number, f: { supplierId?: number; locationId?: number; itemIds?: number[] } = {}): Promise<{ rows: PlanRow[]; settings: ReturnType<typeof resolveInventorySettings> }> {
    const key = `reorder:${companyId}:${f.supplierId ?? 0}:${f.locationId ?? 0}:${(f.itemIds ?? []).slice(0, 50).join(',')}`;
    const hit = this.cache.get<{ rows: PlanRow[]; settings: ReturnType<typeof resolveInventorySettings> }>(key);
    if (hit) return hit;
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { inventory_settings: true } });
    const settings = resolveInventorySettings(company?.inventory_settings);
    const items = await this.prisma.inventoryItem.findMany({
      where: {
        company_id: companyId,
        archived_at: null,
        is_bundle: false,
        ...(f.itemIds?.length ? { id: { in: f.itemIds } } : {}),
      },
      select: {
        id: true, title: true, variant_title: true, sku: true, image_url: true, counted_at: true, track: true,
        avg_cost: true, lead_time_days: true, reorder_qty: true, reorder_level: true, supplier_id: true,
      },
      take: 5000,
    });
    if (!items.length) return { rows: [], settings };
    const ids = items.map((i) => i.id);
    const [levels, terms, suppliers, demand, outDays, incomingRows] = await Promise.all([
      this.prisma.inventoryLevel.groupBy({
        by: ['item_id'],
        where: { company_id: companyId, item_id: { in: ids }, ...(f.locationId ? { location_id: f.locationId } : {}) },
        _sum: { available: true, committed: true, incoming: true },
      }),
      this.prisma.inventoryItemSupplier.findMany({ where: { company_id: companyId, item_id: { in: ids } } }),
      this.prisma.supplier.findMany({ where: { company_id: companyId }, select: { id: true, name: true, lead_time_days: true } }),
      this.dailyDemand(companyId),
      this.outOfStockDays(companyId),
      this.prisma.$queryRaw<Array<{ item_id: number; qty: number | bigint; expected_at: Date | null }>>`
        SELECT l.item_id, (l.qty_ordered - l.qty_received) AS qty, p.expected_at
        FROM purchase_order_lines l JOIN purchase_orders p ON p.id = l.po_id
        WHERE p.company_id = ${companyId} AND p.status IN ('sent','partial') AND l.qty_ordered > l.qty_received
          ${f.locationId ? Prisma.sql`AND p.location_id = ${f.locationId}` : Prisma.empty}`,
    ]);
    const lvBy = new Map(levels.map((l) => [l.item_id, l._sum]));
    const supBy = new Map(suppliers.map((s) => [s.id, s]));
    const termBy = new Map<number, (typeof terms)[number]>();
    for (const t of terms) if (t.is_default || !termBy.has(t.item_id)) termBy.set(t.item_id, t);
    const incBy = new Map<number, Array<{ qty: number; at: Date | null }>>();
    for (const r of incomingRows) {
      const a = incBy.get(Number(r.item_id)) ?? [];
      a.push({ qty: Number(r.qty), at: r.expected_at });
      incBy.set(Number(r.item_id), a);
    }
    const now = new Date();
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    let rows: PlanRow[] = [];
    for (const it of items) {
      if (f.supplierId) {
        const sid = termBy.get(it.id)?.supplier_id ?? it.supplier_id;
        if (sid !== f.supplierId) continue;
      }
      const series: number[] = [];
      const outs: boolean[] = [];
      const byDay = demand.get(it.id);
      const outSet = outDays.get(it.id);
      for (let d = 89; d >= 0; d--) {
        const day = new Date(today - d * 86_400_000).toISOString().slice(0, 10);
        series.push(byDay?.get(day) ?? 0);
        outs.push(!!outSet?.has(day) && !(byDay?.get(day)));
      }
      const dem = demandRate(series, outs);
      const lv = lvBy.get(it.id);
      const available = Number(lv?.available ?? 0);
      const held = Number(lv?.committed ?? 0);
      const t = termBy.get(it.id);
      const sup = (t?.supplier_id ?? it.supplier_id) ? supBy.get((t?.supplier_id ?? it.supplier_id)!) : undefined;
      const lead = t?.lead_days ?? it.lead_time_days ?? sup?.lead_time_days ?? settings.defaultLeadTimeDays;
      const incoming = incBy.get(it.id) ?? (Number(lv?.incoming ?? 0) > 0 ? [{ qty: Number(lv?.incoming ?? 0), at: null }] : []);
      const p = planItem({
        perDay: dem.perDay,
        sigma: dem.sigma,
        readyToSell: available - held,
        incoming,
        leadDays: lead,
        coverDays: settings.targetCoverDays,
        safetyDays: settings.safetyDays,
        serviceLevel: settings.serviceLevel,
        moq: t?.moq ?? null,
        packSize: t?.pack_size ?? it.reorder_qty ?? null,
        now,
      });
      // a per-item reorder level still works as an override
      const underLevel = it.reorder_level > 0 && available - held <= it.reorder_level;
      rows.push({
        itemId: it.id,
        title: [it.title, it.variant_title && it.variant_title !== 'Default Title' ? it.variant_title : null].filter(Boolean).join(' · '),
        sku: it.sku,
        image: it.image_url,
        counted: !!it.counted_at,
        supplierId: sup?.id ?? null,
        supplier: sup?.name ?? null,
        available,
        held,
        readyToSell: available - held,
        incoming: incoming.reduce((a, x) => a + x.qty, 0),
        soldPerDay: dem.perDay,
        leadTimeDays: lead,
        daysCover: p.daysCover,
        stockoutOn: p.stockoutOn,
        safety: p.safety,
        suggested: p.suggested || (underLevel ? Math.max(t?.moq ?? 1, it.reorder_level - (available - held) + 1) : 0),
        low: p.low || (underLevel && !p.out),
        out: p.out && dem.perDay > 0,
        why: underLevel && !p.low ? `At or below the reorder level (${it.reorder_level})` : p.why,
        unitCost: t?.price != null ? Number(t.price) : it.avg_cost != null ? Number(it.avg_cost) : null,
        moq: t?.moq ?? null,
        packSize: t?.pack_size ?? it.reorder_qty ?? null,
      });
    }
    rows = applyBudget(rows, settings.reorderBudget);
    rows.sort((a, b) => (a.stockoutOn ?? '9999').localeCompare(b.stockoutOn ?? '9999') || b.soldPerDay - a.soldPerDay);
    const out = { rows, settings };
    this.cache.set(key, out, 600);
    return out;
  }

  /** item → day (YYYY-MM-DD) → units on orders that day (90 days, cancelled excluded, bundles → parts). */
  async dailyDemand(companyId: number): Promise<Map<number, Map<string, number>>> {
    const key = `demand:${companyId}`;
    const hit = this.cache.get<Array<[number, Array<[string, number]>]>>(key);
    if (hit) return new Map(hit.map(([k, v]) => [k, new Map(v)]));
    // The listings are matched in memory: joining them to the unpacked order lines in SQL
    // compares every line with every listing (no index can serve it) and took 17 s on
    // 8,000 orders a month.
    const lines = await this.prisma.$queryRaw<Array<{ d: Date | string; sid: number; gid: string; u: unknown }>>`
      SELECT DATE(o.created_at) AS d, o.shopify_store_id AS sid, li.variantId AS gid, SUM(li.qty) AS u
      FROM shopify_orders o
      JOIN JSON_TABLE(o.line_items, '$[*]' COLUMNS(qty INT PATH '$.quantity', variantId VARCHAR(120) PATH '$.variantId')) li
      WHERE o.company_id = ${companyId} AND o.created_at >= NOW() - INTERVAL 90 DAY AND o.cancelled_at IS NULL
        AND o.shopify_store_id IS NOT NULL AND li.variantId IS NOT NULL AND li.qty > 0
      GROUP BY DATE(o.created_at), o.shopify_store_id, li.variantId`;
    const listings = await this.prisma.inventoryVariant.findMany({
      where: { company_id: companyId, item_id: { not: null } },
      select: { shopify_store_id: true, shopify_variant_gid: true, item_id: true },
    });
    const itemOf = new Map(listings.map((v) => [`${v.shopify_store_id}|${v.shopify_variant_gid.toLowerCase()}`, v.item_id!]));
    const rows = lines.flatMap((l) => {
      const item_id = itemOf.get(`${l.sid}|${l.gid.toLowerCase()}`);
      return item_id == null ? [] : [{ d: l.d, item_id, u: l.u }];
    });
    const bundles = await this.prisma.inventoryItem.findMany({
      where: { company_id: companyId, is_bundle: true },
      select: { id: true, bundle_components: true },
    });
    const comps = new Map(
      bundles.map((b) => [
        b.id,
        ((Array.isArray(b.bundle_components) ? b.bundle_components : []) as Array<{ itemId?: number; quantity?: number }>)
          .filter((c) => Number(c?.itemId) > 0)
          .map((c) => ({ itemId: Number(c.itemId), q: Math.max(1, Number(c.quantity) || 1) })),
      ]),
    );
    const out = new Map<number, Map<string, number>>();
    const add = (itemId: number, day: string, u: number) => {
      const m = out.get(itemId) ?? new Map<string, number>();
      m.set(day, (m.get(day) ?? 0) + u);
      out.set(itemId, m);
    };
    for (const r of rows) {
      const day = (r.d instanceof Date ? r.d.toISOString() : String(r.d)).slice(0, 10);
      const u = Number(r.u) || 0;
      const parts = comps.get(Number(r.item_id));
      if (parts) for (const p of parts) add(p.itemId, day, u * p.q);
      else add(Number(r.item_id), day, u);
    }
    this.cache.set(key, [...out.entries()].map(([k, v]) => [k, [...v.entries()]]), 1800);
    return out;
  }

  /** item → set of days it had nothing to sell (nightly snapshots; counted items only). */
  private async outOfStockDays(companyId: number): Promise<Map<number, Set<string>>> {
    const rows = await this.prisma.$queryRaw<Array<{ item_id: number; day: Date }>>`
      SELECT item_id, day FROM inventory_daily_snapshots
      WHERE company_id = ${companyId} AND day >= CURDATE() - INTERVAL 90 DAY
      GROUP BY item_id, day HAVING SUM(qty - held) <= 0`;
    const out = new Map<number, Set<string>>();
    for (const r of rows) {
      const s = out.get(Number(r.item_id)) ?? new Set<string>();
      s.add(new Date(r.day).toISOString().slice(0, 10));
      out.set(Number(r.item_id), s);
    }
    return out;
  }
}
