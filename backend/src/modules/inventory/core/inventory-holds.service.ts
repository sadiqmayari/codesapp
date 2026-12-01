import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { mirrorLines } from '../../../common/utils/order-lines';
import { InventoryLedgerService } from './inventory-ledger.service';
import { InventoryBatchService } from './inventory-batch.service';
import { resolveInventorySettings } from './settings';

/**
 * Inventory v3: units held by orders that are not booked yet.
 *
 *   ready to sell = available (on the shelf) − held
 *
 * A hold is DERIVED from the order mirror, never edited by hand:
 * syncOrder(order) recomputes it from the order's current lines and state
 * (open, not booked, not cancelled/archived/fulfilled; optionally only
 * confirmed orders). Called after order writes and by the worker sweep, so a
 * missed event heals itself. inventory_levels.committed mirrors the open
 * holds per item × location (the push target is available − committed).
 */
@Injectable()
export class InventoryHoldsService {
  private readonly logger = new Logger(InventoryHoldsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    private readonly batches: InventoryBatchService,
  ) {}

  /** Is this order still waiting to be booked (and so holding stock)? */
  private async isOpen(
    companyId: number,
    o: { shopify_order_gid: string; cancelled_at: Date | null; archived_at: Date | null; fulfillment_status: string | null; manual_confirmed_at: Date | null; financial_status: string | null },
    holdFor: 'all' | 'confirmed',
  ): Promise<{ open: boolean; reason: string }> {
    if (o.cancelled_at) return { open: false, reason: 'cancelled' };
    if (o.archived_at) return { open: false, reason: 'archived' };
    if ((o.fulfillment_status ?? '').toLowerCase() === 'fulfilled') return { open: false, reason: 'fulfilled' };
    const booked = await this.prisma.shipment.findFirst({
      where: { company_id: companyId, shopify_order_gid: o.shopify_order_gid, is_replacement: false, booked_at: { not: null }, status: { not: 'cancelled' } },
      select: { id: true },
    });
    if (booked) return { open: false, reason: 'booked' };
    if (holdFor === 'confirmed') {
      const paid = /^(paid|partially_paid)$/i.test(o.financial_status ?? '');
      if (!o.manual_confirmed_at && !paid) {
        const conf = await this.prisma.$queryRaw<Array<{ n: number }>>`
          SELECT 1 AS n FROM shopify_order_messages
          WHERE company_id = ${companyId} AND shopify_order_gid = ${o.shopify_order_gid} AND status = 'confirmed' LIMIT 1`.catch(() => []);
        if (!conf.length) return { open: false, reason: 'unconfirmed' };
      }
    }
    return { open: true, reason: '' };
  }

  /** Recompute one order's holds. Returns the item ids whose held total changed. */
  async syncOrder(companyId: number, orderGid: string, settingsRaw?: unknown): Promise<number[]> {
    const o = await this.prisma.shopifyOrder.findFirst({
      where: { company_id: companyId, shopify_order_gid: orderGid },
      select: {
        shopify_order_gid: true, shopify_store_id: true, line_items: true, cancelled_at: true, archived_at: true,
        fulfillment_status: true, manual_confirmed_at: true, financial_status: true,
      },
    });
    const existing = await this.prisma.inventoryHold.findMany({ where: { company_id: companyId, order_gid: orderGid } });
    const settings = resolveInventorySettings(
      settingsRaw !== undefined ? settingsRaw : (await this.prisma.company.findUnique({ where: { id: companyId }, select: { inventory_settings: true } }))?.inventory_settings,
    );
    let want = new Map<string, { itemId: number; locationId: number; qty: number }>();
    let reason = 'removed';
    if (o) {
      const st = await this.isOpen(companyId, o, settings.holdFor);
      reason = st.reason || 'removed';
      if (st.open) {
        const lines = mirrorLines((o.line_items ?? []) as Array<{ variantId?: string | null; quantity?: unknown; currentQuantity?: unknown }>)
          .filter((x) => x.line.variantId)
          .map((x) => ({ variantId: String(x.line.variantId), qty: x.qty }));
        const parcel = await this.batches.resolveLines(companyId, o.shopify_store_id ?? null, lines);
        const loc = await this.batches.defaultLocation(companyId, o.shopify_store_id ?? null);
        if (loc) {
          want = new Map();
          for (const l of parcel) for (const p of l.parts) {
            const k = `${p.itemId}`;
            const e = want.get(k) ?? { itemId: p.itemId, locationId: loc, qty: 0 };
            e.qty += p.qty;
            want.set(k, e);
          }
        }
      }
    }
    const touched = new Set<number>();
    const now = new Date();
    for (const h of existing) {
      const w = want.get(`${h.item_id}`);
      if (!w) {
        if (!h.released_at) {
          await this.prisma.inventoryHold.update({ where: { id: h.id }, data: { released_at: now, reason: reason.slice(0, 20) } });
          touched.add(h.item_id);
        }
        continue;
      }
      if (h.released_at || h.qty !== w.qty || h.location_id !== w.locationId) {
        await this.prisma.inventoryHold.update({ where: { id: h.id }, data: { qty: w.qty, location_id: w.locationId, released_at: null, reason: null } });
        touched.add(h.item_id);
      }
      want.delete(`${h.item_id}`);
    }
    if (want.size) {
      await this.prisma.inventoryHold.createMany({
        data: [...want.values()].map((w) => ({ company_id: companyId, item_id: w.itemId, location_id: w.locationId, order_gid: orderGid.slice(0, 120), qty: w.qty })),
        skipDuplicates: true,
      });
      for (const w of want.values()) touched.add(w.itemId);
    }
    if (touched.size) await this.refreshCommitted(companyId, [...touched]);
    return [...touched];
  }

  /** inventory_levels.committed = Σ open holds per item × location; then re-push. */
  async refreshCommitted(companyId: number, itemIds: number[]): Promise<void> {
    if (!itemIds.length) return;
    const sums = await this.prisma.inventoryHold.groupBy({
      by: ['item_id', 'location_id'],
      where: { company_id: companyId, item_id: { in: itemIds }, released_at: null },
      _sum: { qty: true },
    });
    const levels = await this.prisma.inventoryLevel.findMany({ where: { company_id: companyId, item_id: { in: itemIds } }, select: { item_id: true, location_id: true } });
    const keys = new Set([...levels.map((l) => `${l.item_id}:${l.location_id}`), ...sums.map((s) => `${s.item_id}:${s.location_id}`)]);
    const sumBy = new Map(sums.map((s) => [`${s.item_id}:${s.location_id}`, s._sum.qty ?? 0]));
    for (const k of keys) {
      const [itemId, locationId] = k.split(':').map(Number);
      await this.ledger.setCounters(companyId, itemId, locationId, { committed: sumBy.get(k) ?? 0 });
    }
    const counted = await this.prisma.inventoryItem.findMany({ where: { company_id: companyId, id: { in: itemIds }, counted_at: { not: null } }, select: { id: true } });
    for (const c of counted) await this.ledger.queuePush(companyId, c.id);
    this.ledger.emit(companyId, 'inventory.changed', { itemIds, reason: 'hold' });
  }

  /**
   * Re-derive holds for orders/shipments that changed since `since`
   * (worker, every few minutes) — or, with `full`, every open order of the
   * last 60 days plus every open hold (nightly self-heal).
   */
  async sweep(companyId: number, since: Date | null): Promise<number> {
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { inventory_settings: true } });
    let gids: string[];
    if (since) {
      const [orders, ships] = await Promise.all([
        this.prisma.shopifyOrder.findMany({ where: { company_id: companyId, updated_at: { gte: since } }, select: { shopify_order_gid: true }, take: 3000 }),
        this.prisma.shipment.findMany({ where: { company_id: companyId, updated_at: { gte: since }, is_replacement: false }, select: { shopify_order_gid: true }, take: 3000 }),
      ]);
      gids = [...new Set([...orders.map((o) => o.shopify_order_gid), ...ships.map((s) => s.shopify_order_gid.replace(/#R\d+$/, ''))])];
    } else {
      const from = new Date(Date.now() - 60 * 86_400_000);
      const [open, held] = await Promise.all([
        this.prisma.shopifyOrder.findMany({
          where: { company_id: companyId, cancelled_at: null, archived_at: null, created_at: { gte: from }, NOT: { fulfillment_status: 'fulfilled' } },
          select: { shopify_order_gid: true },
          take: 20000,
        }),
        this.prisma.inventoryHold.findMany({ where: { company_id: companyId, released_at: null }, select: { order_gid: true }, distinct: ['order_gid'], take: 20000 }),
      ]);
      gids = [...new Set([...open.map((o) => o.shopify_order_gid), ...held.map((h) => h.order_gid)])];
    }
    let n = 0;
    for (const gid of gids) {
      try {
        await this.syncOrder(companyId, gid, company?.inventory_settings ?? null);
        n++;
      } catch (e) {
        this.logger.warn(`hold sync ${companyId}/${gid}: ${e instanceof Error ? e.message : e}`);
      }
    }
    return n;
  }

  /** Open holds per item (all locations). */
  async heldByItem(companyId: number, itemIds: number[]): Promise<Map<number, number>> {
    if (!itemIds.length) return new Map();
    const rows = await this.prisma.inventoryHold.groupBy({
      by: ['item_id'],
      where: { company_id: companyId, item_id: { in: itemIds }, released_at: null },
      _sum: { qty: true },
    });
    return new Map(rows.map((r) => [r.item_id, r._sum.qty ?? 0]));
  }

  /** Holds older than `days` on orders still not booked (stale-hold report). */
  async stale(companyId: number, days = 7) {
    const before = new Date(Date.now() - days * 86_400_000);
    const rows = await this.prisma.$queryRaw<
      Array<{ order_gid: string; order_name: string | null; created_at: Date; units: number | bigint; items: number | bigint }>
    >`
      SELECT h.order_gid, o.order_name, MIN(h.created_at) AS created_at, SUM(h.qty) AS units, COUNT(*) AS items
      FROM inventory_holds h
      LEFT JOIN shopify_orders o ON o.company_id = h.company_id AND o.shopify_order_gid = h.order_gid
      WHERE h.company_id = ${companyId} AND h.released_at IS NULL AND h.created_at < ${before}
      GROUP BY h.order_gid, o.order_name
      ORDER BY MIN(h.created_at) ASC
      LIMIT 500`;
    return rows.map((r) => ({ orderGid: r.order_gid, orderName: r.order_name, since: r.created_at, units: Number(r.units), items: Number(r.items) }));
  }
}
