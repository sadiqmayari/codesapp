import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { mirrorLines } from '../../../common/utils/order-lines';
import { InventoryLedgerService, LedgerLine } from './inventory-ledger.service';
import { consume, costAt, giveBack, round2, Take } from './fifo';

type Tx = Prisma.TransactionClient;

/** One ordered line resolved to the physical items it takes off the shelf. */
export interface ParcelLine {
  /** the ordered line's variant gid (bundle = the bundle's gid) */
  variantGid: string;
  /** listing id in the order's store, when linked */
  variantId: number | null;
  /** master item of the ordered line (bundle item for a bundle) */
  itemId: number | null;
  qty: number;
  /** physical parts: a normal line = itself; a bundle = its components × qty */
  parts: Array<{ itemId: number; qty: number }>;
}

interface ItemInfo {
  id: number;
  counted: boolean;
  countedAt: Date | null;
  track: boolean;
  cost: number | null;
}

const BUNDLE_SUFFIX = /#R\d+$/;

/**
 * Inventory v3: the ONLY writer of FIFO batches and frozen order costs.
 *
 * - Parcel booked → units leave the OLDEST batch (counted items) and the
 *   cost is frozen per ordered line in order_line_costs (`fifo`). Items not
 *   counted yet keep their stock untouched; their line is costed at the
 *   dated cost of the booking day (`dated`).
 * - Booking cancelled → exactly those units go back into the same batches.
 * - Return received → exactly what left on that parcel goes back into its
 *   batches (a pre-v3 parcel opens a `return` batch at its recorded cost).
 * - Counts / PO receipts / adjustments open or consume batches.
 *
 * Every stock change goes through InventoryLedgerService.apply with an inTx
 * hook, so the level, the ledger row and the batch move commit together.
 * Exactly-once per (kind, ref, line, batch) + the ledger idem key.
 */
@Injectable()
export class InventoryBatchService {
  private readonly logger = new Logger(InventoryBatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
  ) {}

  // ── shared lookups ─────────────────────────────────────────────────────

  async defaultLocation(companyId: number, storeId: number | null): Promise<number | null> {
    if (storeId) {
      const store = await this.prisma.shopifyStore.findFirst({ where: { id: storeId, company_id: companyId }, select: { primary_location_gid: true } });
      const links = await this.prisma.inventoryLocationLink.findMany({
        where: { company_id: companyId, store_id: storeId, sync_enabled: true },
        orderBy: { id: 'asc' },
      });
      const prim = links.find((l) => l.external_location_gid === store?.primary_location_gid) ?? links[0];
      if (prim) return prim.location_id;
    }
    const def = await this.prisma.inventoryLocation.findFirst({
      where: { company_id: companyId, is_active: true },
      orderBy: [{ is_default: 'desc' }, { id: 'asc' }],
    });
    return def?.id ?? null;
  }

  /** Order line variant ids → listings in that store → items (bundles expanded). */
  async resolveLines(
    companyId: number,
    storeId: number | null,
    raw: Array<{ variantId: string; qty: number }>,
  ): Promise<ParcelLine[]> {
    const wanted = raw.filter((r) => r.variantId && r.qty > 0);
    if (!wanted.length) return [];
    const gidOf = (v: string) => (/^\d+$/.test(v) && storeId ? `woo://${storeId}/item/${v}` : v);
    const gids = [...new Set(wanted.map((w) => gidOf(w.variantId)))];
    const listings = await this.prisma.inventoryVariant.findMany({
      where: { company_id: companyId, shopify_variant_gid: { in: gids } },
      select: { id: true, shopify_variant_gid: true, shopify_store_id: true, item_id: true },
      orderBy: { id: 'desc' },
    });
    const pick = (gid: string) =>
      listings.find((l) => l.shopify_variant_gid === gid && (!storeId || l.shopify_store_id === storeId)) ??
      listings.find((l) => l.shopify_variant_gid === gid) ??
      null;
    const itemIds = [...new Set(listings.map((l) => l.item_id).filter((x): x is number => !!x))];
    const items = itemIds.length
      ? await this.prisma.inventoryItem.findMany({ where: { company_id: companyId, id: { in: itemIds } }, select: { id: true, is_bundle: true, bundle_components: true } })
      : [];
    const byId = new Map(items.map((i) => [i.id, i]));
    const merged = new Map<string, ParcelLine>();
    for (const w of wanted) {
      const gid = gidOf(w.variantId);
      const lst = pick(gid);
      const it = lst?.item_id ? byId.get(lst.item_id) : undefined;
      const qty = Math.max(0, Math.trunc(w.qty));
      let parts: Array<{ itemId: number; qty: number }> = [];
      if (it?.is_bundle) {
        const comps = (Array.isArray(it.bundle_components) ? it.bundle_components : []) as Array<{ itemId?: number; quantity?: number }>;
        parts = comps
          .filter((c) => Number(c?.itemId) > 0)
          .map((c) => ({ itemId: Number(c.itemId), qty: qty * Math.max(1, Number(c.quantity) || 1) }));
      } else if (it) {
        parts = [{ itemId: it.id, qty }];
      }
      const prev = merged.get(gid);
      if (prev) {
        prev.qty += qty;
        for (const p of parts) {
          const e = prev.parts.find((x) => x.itemId === p.itemId);
          if (e) e.qty += p.qty;
          else prev.parts.push(p);
        }
      } else {
        merged.set(gid, { variantGid: gid, variantId: lst?.id ?? null, itemId: it?.id ?? null, qty, parts });
      }
    }
    return [...merged.values()];
  }

  private async itemInfo(companyId: number, ids: number[]): Promise<Map<number, ItemInfo>> {
    if (!ids.length) return new Map();
    const rows = await this.prisma.inventoryItem.findMany({
      where: { company_id: companyId, id: { in: ids } },
      select: {
        id: true,
        counted_at: true,
        track: true,
        avg_cost: true,
        listings: { select: { cost_price: true, shopify_unit_cost: true }, take: 3 },
      },
    });
    const out = new Map<number, ItemInfo>();
    for (const r of rows) {
      const fallback = r.listings.map((l) => l.cost_price ?? l.shopify_unit_cost).find((v) => v != null);
      out.set(r.id, {
        id: r.id,
        counted: !!r.counted_at,
        countedAt: r.counted_at,
        track: r.track,
        cost: r.avg_cost != null ? Number(r.avg_cost) : fallback != null ? Number(fallback) : null,
      });
    }
    return out;
  }

  /** Dated cost per item on a given moment (cost history; else current cost). */
  async costsAt(companyId: number, ids: number[], at: Date, info?: Map<number, ItemInfo>): Promise<Map<number, number | null>> {
    const inf = info ?? (await this.itemInfo(companyId, ids));
    const hist = ids.length
      ? await this.prisma.inventoryCostHistory.findMany({
          where: { company_id: companyId, item_id: { in: ids } },
          select: { item_id: true, old_cost: true, new_cost: true, effective_at: true },
          orderBy: { effective_at: 'asc' },
        })
      : [];
    const out = new Map<number, number | null>();
    for (const id of ids) {
      const h = hist
        .filter((x) => x.item_id === id)
        .map((x) => ({ effectiveAt: x.effective_at, oldCost: x.old_cost != null ? Number(x.old_cost) : null, newCost: x.new_cost != null ? Number(x.new_cost) : null }));
      out.set(id, costAt(h, at, inf.get(id)?.cost ?? null));
    }
    return out;
  }

  // ── parcels ────────────────────────────────────────────────────────────

  private async loadShipment(companyId: number, shipmentId: number) {
    return this.prisma.shipment.findFirst({
      where: { id: shipmentId, company_id: companyId },
      select: {
        id: true,
        shopify_order_gid: true,
        original_order_gid: true,
        is_replacement: true,
        booked_at: true,
        status: true,
        shopify_store_id: true,
        received_at: true,
      },
    });
  }

  private orderGidOf(s: { shopify_order_gid: string; original_order_gid: string | null; is_replacement: boolean }) {
    return s.is_replacement && s.original_order_gid ? s.original_order_gid : s.shopify_order_gid.replace(BUNDLE_SUFFIX, '');
  }

  /** The order's current lines (mirror, current quantities). */
  private async orderLines(companyId: number, orderGid: string): Promise<{ storeId: number | null; lines: Array<{ variantId: string; qty: number }> }> {
    const order = await this.prisma.shopifyOrder.findFirst({
      where: { company_id: companyId, shopify_order_gid: orderGid },
      select: { line_items: true, shopify_store_id: true },
    });
    const lines = mirrorLines((order?.line_items ?? []) as Array<{ variantId?: string | null; quantity?: unknown; currentQuantity?: unknown }>)
      .filter((x) => x.line.variantId)
      .map((x) => ({ variantId: String(x.line.variantId), qty: x.qty }));
    return { storeId: order?.shopify_store_id ?? null, lines };
  }

  /**
   * A parcel was booked with a courier: freeze its cost and (for counted
   * items) take its units out of the oldest batches. Idempotent per booking
   * leg. `explicitLines` = replacement parcels (what was actually sent).
   * `historical` = record the cost only (a parcel that left before v3 — its
   * units were never in the counted stock).
   */
  async shipParcel(
    companyId: number,
    shipmentId: number,
    opts: { explicitLines?: Array<{ variantId: string; quantity: number }>; historical?: boolean } = {},
  ): Promise<{ recorded: number; short: number } | null> {
    const s = await this.loadShipment(companyId, shipmentId);
    if (!s || !s.booked_at || s.status === 'cancelled') return null;
    const existing = await this.prisma.orderLineCost.findMany({
      where: { company_id: companyId, shipment_id: shipmentId },
      select: { leg: true, cancelled_at: true },
    });
    if (existing.some((e) => !e.cancelled_at)) return null; // this leg is already recorded
    const leg = existing.reduce((m, e) => Math.max(m, e.leg), 0) + 1;
    const orderGid = this.orderGidOf(s);
    // A split order: the first booked non-replacement parcel carries the lines.
    if (!s.is_replacement && !opts.explicitLines) {
      const sibling = await this.prisma.orderLineCost.findFirst({
        where: { company_id: companyId, order_gid: orderGid, replacement: false, cancelled_at: null, shipment_id: { not: shipmentId } },
        select: { id: true },
      });
      if (sibling) return null;
    }
    let storeId = s.shopify_store_id ?? null;
    let raw: Array<{ variantId: string; qty: number }>;
    if (opts.explicitLines) {
      raw = opts.explicitLines.map((l) => ({ variantId: l.variantId, qty: Math.abs(l.quantity) }));
      if (!storeId) storeId = (await this.orderLines(companyId, orderGid)).storeId;
    } else {
      const o = await this.orderLines(companyId, orderGid);
      raw = o.lines;
      storeId = o.storeId ?? storeId;
    }
    const lines = await this.resolveLines(companyId, storeId, raw);
    if (!lines.length) return { recorded: 0, short: 0 };
    const locationId = await this.defaultLocation(companyId, storeId);
    const partIds = [...new Set(lines.flatMap((l) => l.parts.map((p) => p.itemId)))];
    const info = await this.itemInfo(companyId, partIds);
    const dated = await this.costsAt(companyId, partIds, s.booked_at, info);
    const ref = `ship:${shipmentId}:${leg}`;
    const moveStock = !opts.historical && locationId != null;
    // counted + tracked parts move stock through FIFO; the rest is costed by date
    const fifoParts = new Map<number, number>();
    if (moveStock) {
      for (const l of lines) for (const p of l.parts) {
        const it = info.get(p.itemId);
        // a parcel booked BEFORE the item was counted was not on the counted shelf
        if (it?.counted && it.track && it.countedAt && it.countedAt <= s.booked_at) fifoParts.set(p.itemId, (fifoParts.get(p.itemId) ?? 0) + p.qty);
      }
    }
    const takesByItem = new Map<number, { takes: Take[]; short: number; shortUnit: number | null }>();
    let short = 0;
    const writeCosts = async (tx: Tx | PrismaService) => {
      const data: Prisma.OrderLineCostCreateManyInput[] = [];
      for (const l of lines) {
        let cost = 0;
        let known = l.parts.length > 0;
        let noStock = 0;
        let fifo = false;
        for (const p of l.parts) {
          const t = takesByItem.get(p.itemId);
          if (t) {
            // share this item's FIFO cost across the lines that use it, pro rata
            const totalQty = fifoParts.get(p.itemId) ?? p.qty;
            const itemCost = t.takes.reduce((a, x) => a + x.qty * x.unitCost, 0) + t.short * (t.shortUnit ?? dated.get(p.itemId) ?? 0);
            cost += (itemCost * p.qty) / Math.max(1, totalQty);
            noStock += Math.round((t.short * p.qty) / Math.max(1, totalQty));
            fifo = true;
          } else {
            const c = dated.get(p.itemId);
            if (c == null) known = false;
            else cost += c * p.qty;
          }
        }
        data.push({
          company_id: companyId,
          shipment_id: shipmentId,
          leg,
          order_gid: orderGid,
          variant_gid: l.variantGid.slice(0, 120),
          item_id: l.itemId,
          qty: l.qty,
          cost_total: round2(cost),
          method: fifo ? 'fifo' : known ? 'dated' : 'none',
          no_stock_qty: noStock,
          replacement: s.is_replacement,
          shipped_at: s.booked_at!,
        });
      }
      if (data.length) await tx.orderLineCost.createMany({ data, skipDuplicates: true });
    };

    if (!fifoParts.size) {
      await writeCosts(this.prisma);
      return { recorded: lines.length, short: 0 };
    }
    const ledgerLines: LedgerLine[] = [...fifoParts.entries()].map(([itemId, qty]) => ({ itemId, locationId: locationId!, delta: -qty }));
    await this.ledger.apply(
      companyId,
      ledgerLines,
      { reason: 'sale', ref: `shipment:${shipmentId}`, refType: 'order', idemKey: ref },
      {
        expand: false,
        inTx: async (tx, applied) => {
          for (const a of applied) {
            const qty = -a.delta;
            const batches = await this.lockBatches(tx, companyId, a.itemId, a.locationId);
            const r = consume(
              batches.map((b) => ({ id: b.id, receivedAt: b.received_at, unitCost: Number(b.unit_cost), qtyLeft: b.qty_left })),
              qty,
              dated.get(a.itemId) ?? null,
            );
            for (const t of r.takes) {
              await tx.$executeRaw`UPDATE inventory_batches SET qty_left = qty_left - ${t.qty} WHERE id = ${t.batchId}`;
            }
            if (r.takes.length) {
              await tx.inventoryBatchMove.createMany({
                data: r.takes.map((t) => ({
                  company_id: companyId, batch_id: t.batchId, item_id: a.itemId, kind: 'ship', ref, line_key: `item:${a.itemId}`,
                  shipment_id: shipmentId, qty: -t.qty, unit_cost: t.unitCost,
                })),
                skipDuplicates: true,
              });
            }
            takesByItem.set(a.itemId, { takes: r.takes, short: r.short, shortUnit: r.shortUnitCost });
            short += r.short;
          }
          await writeCosts(tx);
        },
      },
    );
    // an already-applied ledger key (retry after a crash between commits) → costs may be missing
    const have = await this.prisma.orderLineCost.count({ where: { company_id: companyId, shipment_id: shipmentId, leg } });
    if (!have) await writeCosts(this.prisma);
    return { recorded: lines.length, short };
  }

  private async lockBatches(tx: Tx, companyId: number, itemId: number, locationId: number) {
    return tx.$queryRaw<Array<{ id: number; received_at: Date; unit_cost: Prisma.Decimal; qty_left: number }>>`
      SELECT id, received_at, unit_cost, qty_left FROM inventory_batches
      WHERE company_id = ${companyId} AND item_id = ${itemId} AND location_id = ${locationId} AND qty_left > 0
      ORDER BY received_at ASC, id ASC
      FOR UPDATE`;
  }

  /** The booking was cancelled before the parcel left: put back exactly what it took. */
  async unshipParcel(companyId: number, shipmentId: number): Promise<number> {
    const rows = await this.prisma.orderLineCost.findMany({
      where: { company_id: companyId, shipment_id: shipmentId, cancelled_at: null },
      select: { id: true, leg: true },
    });
    if (!rows.length) return 0;
    const leg = rows[0].leg;
    const ref = `ship:${shipmentId}:${leg}`;
    const moves = await this.prisma.inventoryBatchMove.findMany({
      where: { company_id: companyId, kind: 'ship', ref },
      select: { batch_id: true, item_id: true, qty: true, unit_cost: true },
    });
    const batchLoc = moves.length
      ? new Map(
          (await this.prisma.inventoryBatch.findMany({ where: { id: { in: [...new Set(moves.map((m) => m.batch_id))] } }, select: { id: true, location_id: true } })).map((b) => [b.id, b.location_id]),
        )
      : new Map<number, number>();
    const perItemLoc = new Map<string, { itemId: number; locationId: number; qty: number }>();
    for (const m of moves) {
      const loc = batchLoc.get(m.batch_id);
      if (!loc) continue;
      const k = `${m.item_id}:${loc}`;
      const e = perItemLoc.get(k) ?? { itemId: m.item_id, locationId: loc, qty: 0 };
      e.qty += -m.qty;
      perItemLoc.set(k, e);
    }
    // short units (sold without stock) also left the level — put those back too
    const shortRows = await this.prisma.inventoryMovement.findMany({
      where: { company_id: companyId, idem_key: { startsWith: `${ref}#` }, reason: 'sale' },
      select: { item_id: true, location_id: true, delta: true },
    });
    for (const m of shortRows) {
      if (!m.item_id || !m.location_id) continue;
      const k = `${m.item_id}:${m.location_id}`;
      const e = perItemLoc.get(k) ?? { itemId: m.item_id, locationId: m.location_id, qty: 0 };
      e.qty = Math.max(e.qty, -m.delta);
      perItemLoc.set(k, e);
    }
    const lines = [...perItemLoc.values()].filter((x) => x.qty > 0).map((x) => ({ itemId: x.itemId, locationId: x.locationId, delta: x.qty }));
    const cancel = async (tx: Tx | PrismaService) => {
      await tx.orderLineCost.updateMany({ where: { company_id: companyId, shipment_id: shipmentId, leg, cancelled_at: null }, data: { cancelled_at: new Date() } });
    };
    if (!lines.length) {
      await cancel(this.prisma);
      return rows.length;
    }
    await this.ledger.apply(
      companyId,
      lines,
      { reason: 'cancel', ref: `shipment:${shipmentId}`, refType: 'order', note: 'Booking cancelled', idemKey: `unship:${shipmentId}:${leg}` },
      {
        expand: false,
        inTx: async (tx) => {
          for (const m of moves) {
            if (m.qty >= 0) continue;
            await tx.$executeRaw`UPDATE inventory_batches SET qty_left = qty_left + ${-m.qty} WHERE id = ${m.batch_id}`;
          }
          if (moves.length) {
            await tx.inventoryBatchMove.createMany({
              data: moves.filter((m) => m.qty < 0).map((m) => ({
                company_id: companyId, batch_id: m.batch_id, item_id: m.item_id, kind: 'unship', ref, line_key: `item:${m.item_id}`,
                shipment_id: shipmentId, qty: -m.qty, unit_cost: m.unit_cost,
              })),
              skipDuplicates: true,
            });
          }
          await cancel(tx);
        },
      },
    );
    await cancel(this.prisma);
    return rows.length;
  }

  /**
   * The parcel came back and was received: exactly what left goes back into
   * the batches it came from (exactly once — idem `return:{shipmentId}`, the
   * same key the v2 restock used, so a parcel restocked before v3 is skipped).
   */
  async returnParcel(companyId: number, shipmentId: number, receivedAt?: Date | null): Promise<void> {
    const s = await this.loadShipment(companyId, shipmentId);
    if (!s) return;
    let rows = await this.prisma.orderLineCost.findMany({
      where: { company_id: companyId, shipment_id: shipmentId, cancelled_at: null },
    });
    if (!rows.length && s.booked_at) {
      // a parcel booked before v3: record its cost first (no stock moved then)
      await this.shipParcel(companyId, shipmentId, { historical: true });
      rows = await this.prisma.orderLineCost.findMany({ where: { company_id: companyId, shipment_id: shipmentId, cancelled_at: null } });
    }
    if (!rows.length) return;
    const pending = rows.filter((r) => !r.returned_at);
    if (!pending.length) return;
    const legacyKey = await this.prisma.inventoryMovement.findFirst({
      where: { company_id: companyId, OR: [{ idem_key: { startsWith: `return:${shipmentId}#` } }, { reason: 'return_restock', ref: `return:${shipmentId}` }] },
      select: { id: true },
    });
    const at = receivedAt ?? s.received_at ?? new Date();
    const stampOnly = async (tx: Tx | PrismaService) => {
      for (const r of pending) {
        await tx.orderLineCost.update({ where: { id: r.id }, data: { returned_qty: r.qty, returned_cost: r.cost_total, returned_at: at } });
      }
    };
    if (legacyKey) {
      await stampOnly(this.prisma);
      return;
    }
    const leg = rows[0].leg;
    const shipRef = `ship:${shipmentId}:${leg}`;
    const moves = await this.prisma.inventoryBatchMove.findMany({ where: { company_id: companyId, kind: 'ship', ref: shipRef } });
    const orderGid = this.orderGidOf(s);
    const storeId = s.shopify_store_id ?? (await this.orderLines(companyId, orderGid)).storeId;
    const locationId = await this.defaultLocation(companyId, storeId);
    // what physically comes back, per item
    const back = new Map<number, { qty: number; unitCost: number | null }>();
    const fifoItems = new Set(moves.map((m) => m.item_id));
    if (moves.length) {
      for (const m of moves) {
        const e = back.get(m.item_id) ?? { qty: 0, unitCost: null };
        e.qty += -m.qty;
        back.set(m.item_id, e);
      }
    }
    // dated / historical lines of counted items open a `return` batch at the recorded cost
    const parcelLines = await this.resolveLines(companyId, storeId, pending.map((r) => ({ variantId: r.variant_gid, qty: r.qty })));
    const partIds = [...new Set(parcelLines.flatMap((l) => l.parts.map((p) => p.itemId)))];
    const info = await this.itemInfo(companyId, partIds);
    const rowByGid = new Map(pending.map((r) => [r.variant_gid, r]));
    for (const l of parcelLines) {
      const row = rowByGid.get(l.variantGid);
      const partsQty = l.parts.reduce((a, p) => a + p.qty, 0) || 1;
      for (const p of l.parts) {
        if (fifoItems.has(p.itemId)) continue;
        const it = info.get(p.itemId);
        if (!it?.counted || !it.track) continue;
        const e = back.get(p.itemId) ?? { qty: 0, unitCost: null };
        e.qty += p.qty;
        e.unitCost = row ? Number(row.cost_total) / partsQty : it.cost;
        back.set(p.itemId, e);
      }
    }
    if (!locationId || !back.size) {
      await stampOnly(this.prisma);
      return;
    }
    // FIFO lines return to their own batch's location
    const batchLoc = moves.length
      ? new Map((await this.prisma.inventoryBatch.findMany({ where: { id: { in: [...new Set(moves.map((m) => m.batch_id))] } }, select: { id: true, location_id: true } })).map((b) => [b.id, b.location_id]))
      : new Map<number, number>();
    const lines: LedgerLine[] = [];
    for (const [itemId, e] of back) {
      if (e.qty <= 0) continue;
      const loc = moves.find((m) => m.item_id === itemId) ? batchLoc.get(moves.find((m) => m.item_id === itemId)!.batch_id) ?? locationId : locationId;
      lines.push({ itemId, locationId: loc, delta: e.qty });
    }
    await this.ledger.apply(
      companyId,
      lines,
      { reason: 'return', ref: `return:${shipmentId}`, refType: 'return', idemKey: `return:${shipmentId}` },
      {
        expand: false,
        inTx: async (tx, applied) => {
          const appliedItems = new Set(applied.map((a) => a.itemId));
          // FIFO units back into the batches they came from
          const puts = moves.filter((m) => m.qty < 0 && appliedItems.has(m.item_id));
          for (const m of puts) await tx.$executeRaw`UPDATE inventory_batches SET qty_left = qty_left + ${-m.qty} WHERE id = ${m.batch_id}`;
          if (puts.length) {
            await tx.inventoryBatchMove.createMany({
              data: puts.map((m) => ({
                company_id: companyId, batch_id: m.batch_id, item_id: m.item_id, kind: 'return', ref: `return:${shipmentId}`, line_key: `item:${m.item_id}`,
                shipment_id: shipmentId, qty: -m.qty, unit_cost: m.unit_cost,
              })),
              skipDuplicates: true,
            });
          }
          // dated items: a fresh batch at the recorded cost
          for (const a of applied) {
            if (fifoItems.has(a.itemId)) continue;
            const e = back.get(a.itemId)!;
            const b = await tx.inventoryBatch.create({
              data: {
                company_id: companyId, item_id: a.itemId, location_id: a.locationId, source: 'return', source_id: shipmentId,
                received_at: at, unit_cost: e.unitCost ?? info.get(a.itemId)?.cost ?? 0, qty_in: a.delta, qty_left: a.delta,
              },
            });
            await tx.inventoryBatchMove.create({
              data: { company_id: companyId, batch_id: b.id, item_id: a.itemId, kind: 'return', ref: `return:${shipmentId}`, line_key: `item:${a.itemId}`, shipment_id: shipmentId, qty: a.delta, unit_cost: b.unit_cost },
            });
          }
          await stampOnly(tx);
        },
      },
    );
    await stampOnly(this.prisma);
  }

  // ── batches for counts / receipts / adjustments ─────────────────────────

  /**
   * Stock in or out with batch bookkeeping, in one ledger transaction.
   * In: opens a batch (cost = given → item cost). Out: takes oldest-first.
   * `reset` (opening count): every existing batch of that item+location is
   * closed first and ONE batch of the counted quantity is opened.
   */
  async applyWithBatches(
    companyId: number,
    lines: Array<{ itemId: number; locationId: number; delta: number; unitCost?: number | null; expiryOn?: Date | null; lotCode?: string | null; target?: number }>,
    meta: { reason: Parameters<InventoryLedgerService['apply']>[2]['reason']; ref?: string | null; refType?: string | null; note?: string | null; actorUserId?: number | null; idemKey: string },
    batch: { source: string; sourceId?: number | null; reset?: boolean; receivedAt?: Date },
  ) {
    const ids = [...new Set(lines.map((l) => l.itemId))];
    const info = await this.itemInfo(companyId, ids);
    const by = new Map(lines.map((l) => [`${l.itemId}:${l.locationId}`, l]));
    const when = batch.receivedAt ?? new Date();
    return this.ledger.apply(
      companyId,
      lines.map((l) => ({ itemId: l.itemId, locationId: l.locationId, delta: l.delta })),
      meta,
      {
        expand: false,
        inTx: async (tx, applied) => {
          for (const a of applied) {
            const src = by.get(`${a.itemId}:${a.locationId}`);
            if (!src) continue;
            const cost = src.unitCost ?? info.get(a.itemId)?.cost ?? 0;
            if (batch.reset) {
              const open = await this.lockBatches(tx, companyId, a.itemId, a.locationId);
              for (const b of open) {
                await tx.$executeRaw`UPDATE inventory_batches SET qty_left = 0 WHERE id = ${b.id}`;
                await tx.inventoryBatchMove.create({
                  data: { company_id: companyId, batch_id: b.id, item_id: a.itemId, kind: 'count', ref: meta.idemKey.slice(0, 80), line_key: `close:${b.id}`, qty: -b.qty_left, unit_cost: b.unit_cost },
                });
              }
              const qty = Math.max(0, src.target ?? 0);
              if (qty > 0) await this.openBatchTx(tx, companyId, a.itemId, a.locationId, qty, cost, batch.source, batch.sourceId ?? null, when, src.expiryOn ?? null, src.lotCode ?? null, meta.idemKey);
              continue;
            }
            if (a.delta > 0) {
              await this.openBatchTx(tx, companyId, a.itemId, a.locationId, a.delta, cost, batch.source, batch.sourceId ?? null, when, src.expiryOn ?? null, src.lotCode ?? null, meta.idemKey);
            } else if (a.delta < 0) {
              const open = await this.lockBatches(tx, companyId, a.itemId, a.locationId);
              const r = consume(open.map((b) => ({ id: b.id, receivedAt: b.received_at, unitCost: Number(b.unit_cost), qtyLeft: b.qty_left })), -a.delta, cost);
              for (const t of r.takes) await tx.$executeRaw`UPDATE inventory_batches SET qty_left = qty_left - ${t.qty} WHERE id = ${t.batchId}`;
              if (r.takes.length) {
                await tx.inventoryBatchMove.createMany({
                  data: r.takes.map((t) => ({
                    company_id: companyId, batch_id: t.batchId, item_id: a.itemId, kind: 'adjust_out', ref: meta.idemKey.slice(0, 80), line_key: `item:${a.itemId}`, qty: -t.qty, unit_cost: t.unitCost,
                  })),
                  skipDuplicates: true,
                });
              }
            }
          }
        },
      },
    );
  }

  private async openBatchTx(
    tx: Tx, companyId: number, itemId: number, locationId: number, qty: number, unitCost: number,
    source: string, sourceId: number | null, receivedAt: Date, expiryOn: Date | null, lotCode: string | null, ref: string,
  ) {
    const b = await tx.inventoryBatch.create({
      data: {
        company_id: companyId, item_id: itemId, location_id: locationId, source, source_id: sourceId, received_at: receivedAt,
        unit_cost: unitCost, qty_in: qty, qty_left: qty, expiry_on: expiryOn, lot_code: lotCode,
      },
    });
    await tx.inventoryBatchMove.create({
      data: { company_id: companyId, batch_id: b.id, item_id: itemId, kind: 'adjust_in', ref: ref.slice(0, 80), line_key: `open:${b.id}`, qty, unit_cost: unitCost },
    });
    return b;
  }

  /** Move units between locations keeping their batch cost (FIFO out, same costs in). */
  async transferBatches(companyId: number, itemId: number, fromLoc: number, toLoc: number, qty: number, ref: string, tx: Tx) {
    const open = await this.lockBatches(tx, companyId, itemId, fromLoc);
    const r = consume(open.map((b) => ({ id: b.id, receivedAt: b.received_at, unitCost: Number(b.unit_cost), qtyLeft: b.qty_left })), qty, null);
    for (const t of r.takes) {
      const src = open.find((b) => b.id === t.batchId)!;
      await tx.$executeRaw`UPDATE inventory_batches SET qty_left = qty_left - ${t.qty} WHERE id = ${t.batchId}`;
      await tx.inventoryBatchMove.create({ data: { company_id: companyId, batch_id: t.batchId, item_id: itemId, kind: 'transfer_out', ref: ref.slice(0, 80), line_key: `to:${toLoc}`, qty: -t.qty, unit_cost: t.unitCost } });
      const nb = await tx.inventoryBatch.create({
        data: { company_id: companyId, item_id: itemId, location_id: toLoc, source: 'transfer', source_id: t.batchId, received_at: src.received_at, unit_cost: t.unitCost, qty_in: t.qty, qty_left: t.qty },
      });
      await tx.inventoryBatchMove.create({ data: { company_id: companyId, batch_id: nb.id, item_id: itemId, kind: 'transfer_in', ref: ref.slice(0, 80), line_key: `from:${t.batchId}`, qty: t.qty, unit_cost: t.unitCost } });
    }
  }

  /** Batches of an item, newest first (item sheet). */
  async batchesOf(companyId: number, itemId: number) {
    const rows = await this.prisma.inventoryBatch.findMany({
      where: { company_id: companyId, item_id: itemId },
      orderBy: [{ received_at: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    return rows.map((b) => ({
      id: b.id,
      locationId: b.location_id,
      source: b.source,
      sourceId: b.source_id,
      receivedAt: b.received_at,
      unitCost: Number(b.unit_cost),
      qtyIn: b.qty_in,
      qtyLeft: b.qty_left,
      expiryOn: b.expiry_on ? b.expiry_on.toISOString().slice(0, 10) : null,
      lotCode: b.lot_code,
    }));
  }
}
