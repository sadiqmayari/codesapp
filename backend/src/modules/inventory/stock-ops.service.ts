import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { parse } from 'csv-parse/sync';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../common/services/cache.service';
import { JobQueueService } from '../../common/services/job-queue.service';
import { clampQuery, likeContains } from '../../common/utils/search';
import { InventoryLedgerService, INVENTORY_QUEUE } from './core/inventory-ledger.service';
import { InventoryBatchService } from './core/inventory-batch.service';
import { spreadLanded, weightedAverage } from './core/cost-math';
import { normBarcode, normSku } from './core/sku';
import { ReorderPlannerService } from './reorder-planner.service';

const money = (v: unknown) => (v == null ? 0 : Number(v));
const dayDate = (s?: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : null);

/**
 * Warehouse operations on top of the ledger + FIFO batches: stock counts
 * (incl. the OPENING count that starts CodesApp's own stock), transfers
 * between locations, CSV stock import, suppliers, purchase orders and
 * receiving (each receipt line = one batch at its landed cost).
 *
 * Every incoming item / location id is checked against the caller's company.
 */
@Injectable()
export class StockOpsService {
  /** one receive per PO at a time (web process) + client idempotency keys */
  private readonly receiving = new Map<number, Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    private readonly batches: InventoryBatchService,
    private readonly cache: CacheService,
    private readonly jobQueue: JobQueueService,
    private readonly planner: ReorderPlannerService,
  ) {}

  // ── shared ───────────────────────────────────────────────────────────────

  private async nextNumber(companyId: number, prefix: string, table: 'stock_counts' | 'stock_transfers' | 'purchase_orders' | 'goods_receipts'): Promise<string> {
    const rows = await this.prisma.$queryRawUnsafe<Array<{ n: string | null }>>(
      `SELECT MAX(CAST(SUBSTRING(number, ${prefix.length + 2}) AS UNSIGNED)) AS n FROM ${table} WHERE company_id = ? AND number LIKE ?`,
      companyId,
      `${prefix}-%`,
    );
    const next = Number(rows[0]?.n ?? 0) + 1;
    return `${prefix}-${String(next).padStart(4, '0')}`;
  }

  /** Create with a fresh number, retrying a duplicate number (two people at once). */
  private async numbered<T>(companyId: number, prefix: string, table: Parameters<StockOpsService['nextNumber']>[2], create: (number: string) => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        return await create(await this.nextNumber(companyId, prefix, table));
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') continue;
        throw e;
      }
    }
    throw new BadRequestException('Could not number it — try again');
  }

  private async assertLocation(companyId: number, id: number) {
    const l = await this.prisma.inventoryLocation.findFirst({ where: { id, company_id: companyId }, select: { id: true, name: true } });
    if (!l) throw new BadRequestException('Location not found');
    return l;
  }

  /** Every id must be one of this company's items (never trust a client id). */
  private async assertItems(companyId: number, ids: number[]): Promise<void> {
    const uniq = [...new Set(ids.filter((x) => Number.isInteger(x) && x > 0))];
    if (!uniq.length) return;
    const n = await this.prisma.inventoryItem.count({ where: { company_id: companyId, id: { in: uniq } } });
    if (n !== uniq.length) throw new NotFoundException('An item was not found');
  }

  /** Scan / typed code → item (exact: item code, SKU, barcode; master item or any listing). */
  async resolveCode(companyId: number, code: string) {
    const c = (code ?? '').trim();
    if (!c) return null;
    const sku = normSku(c);
    const bc = normBarcode(c);
    const item = await this.prisma.inventoryItem.findFirst({
      where: {
        company_id: companyId,
        archived_at: null,
        OR: [{ item_code: c }, ...(sku ? [{ sku }] : []), ...(bc ? [{ barcode: bc }, { barcode: c }] : [])],
      },
      select: { id: true },
    });
    if (item) return item.id;
    const listing = await this.prisma.inventoryVariant.findFirst({
      where: { company_id: companyId, item_id: { not: null }, OR: [{ sku: c }, { barcode: c }, ...(bc ? [{ barcode: bc }] : [])] },
      select: { item_id: true },
    });
    return listing?.item_id ?? null;
  }

  /** Exact scanner lookup (counts, receiving, pack) — one item or 404. */
  async stockLookup(companyId: number, code: string) {
    const id = await this.resolveCode(companyId, code);
    if (!id) throw new NotFoundException(`No item with code “${(code ?? '').slice(0, 60)}”`);
    const names = await this.itemNames(companyId, [id]);
    const lv = await this.prisma.inventoryLevel.aggregate({ where: { company_id: companyId, item_id: id }, _sum: { available: true } });
    const n = names.get(id)!;
    return { id, title: n.title, sku: n.sku, image: n.image, shelf: n.shelf, available: lv._sum.available ?? 0 };
  }

  private async itemNames(companyId: number, ids: number[]) {
    if (!ids.length) return new Map<number, { title: string; sku: string | null; image: string | null; shelf: string | null; avgCost: number | null; counted: boolean }>();
    const rows = await this.prisma.inventoryItem.findMany({
      where: { company_id: companyId, id: { in: ids } },
      select: { id: true, title: true, variant_title: true, sku: true, image_url: true, shelf_location: true, avg_cost: true, counted_at: true },
    });
    return new Map(
      rows.map((r) => [
        r.id,
        {
          title: [r.title, r.variant_title && r.variant_title !== 'Default Title' ? r.variant_title : null].filter(Boolean).join(' · '),
          sku: r.sku,
          image: r.image_url,
          shelf: r.shelf_location,
          avgCost: r.avg_cost != null ? Number(r.avg_cost) : null,
          counted: !!r.counted_at,
        },
      ]),
    );
  }

  /** What is on the shelf at a location (v3: available = physical; holds are separate). */
  private async shelfAt(companyId: number, itemId: number, locationId: number): Promise<number> {
    const l = await this.prisma.inventoryLevel.findFirst({
      where: { company_id: companyId, item_id: itemId, location_id: locationId },
      select: { available: true },
    });
    return l?.available ?? 0;
  }

  /** Lightweight item search for warehouse screens (no cost / prices). */
  async stockSearch(companyId: number, q: string) {
    const term = clampQuery(q);
    if (!term) return [];
    const like = likeContains(term);
    const rows = await this.prisma.$queryRaw<
      Array<{ id: number; title: string; variant_title: string | null; sku: string | null; image_url: string | null; shelf_location: string | null; is_bundle: number; available: string | number }>
    >`
      SELECT i.id, i.title, i.variant_title, i.sku, i.image_url, i.shelf_location, i.is_bundle, COALESCE(SUM(l.available), 0) AS available
      FROM inventory_items i LEFT JOIN inventory_levels l ON l.item_id = i.id AND l.company_id = i.company_id
      WHERE i.company_id = ${companyId} AND i.archived_at IS NULL
        AND (i.title LIKE ${like} OR i.variant_title LIKE ${like} OR i.sku LIKE ${like} OR i.item_code LIKE ${like} OR i.barcode LIKE ${like})
      GROUP BY i.id ORDER BY i.title LIMIT 15`;
    return rows.map((r) => ({
      id: Number(r.id), title: r.title, variantTitle: r.variant_title, sku: r.sku, image: r.image_url,
      shelfLocation: r.shelf_location, isBundle: !!Number(r.is_bundle), available: Number(r.available),
    }));
  }

  // ── Stock counts ─────────────────────────────────────────────────────────

  async listCounts(companyId: number, privileged = true) {
    const rows = await this.prisma.stockCount.findMany({
      where: { company_id: companyId },
      orderBy: { created_at: 'desc' },
      take: 100,
      include: { lines: { select: { expected: true, counted: true, snapshot_at: true } } },
    });
    const locs = await this.prisma.inventoryLocation.findMany({ where: { company_id: companyId }, select: { id: true, name: true } });
    const lBy = new Map(locs.map((l) => [l.id, l.name]));
    return rows.map((r) => {
      // a blind count never reveals expected numbers (or the variance) to counters
      const hide = r.blind && !privileged && r.status === 'draft';
      return {
        id: r.id,
        number: r.number,
        status: r.status,
        mode: r.mode,
        location: lBy.get(r.location_id) ?? '—',
        scope: r.scope,
        blind: r.blind,
        lines: r.lines.length,
        counted: r.lines.filter((l) => l.counted != null).length,
        variance: hide || r.mode === 'opening' ? null : r.lines.reduce((a, l) => a + (l.counted != null ? l.counted - l.expected : 0), 0),
        createdAt: r.created_at,
        appliedAt: r.applied_at,
      };
    });
  }

  async createCount(companyId: number, dto: { locationId: number; blind?: boolean; scope?: string | null; itemIds?: number[]; mode?: 'normal' | 'opening'; allNotCounted?: boolean }, userId: number) {
    await this.assertLocation(companyId, dto.locationId);
    const mode = dto.mode === 'opening' ? 'opening' : 'normal';
    let itemIds = (dto.itemIds ?? []).slice(0, 3000);
    if (dto.allNotCounted) {
      const rows = await this.prisma.inventoryItem.findMany({
        where: { company_id: companyId, archived_at: null, is_bundle: false, counted_at: null },
        select: { id: true },
        orderBy: { title: 'asc' },
        take: 3000,
      });
      itemIds = rows.map((r) => r.id);
    }
    await this.assertItems(companyId, itemIds);
    const count = await this.numbered(companyId, 'CNT', 'stock_counts', (number) =>
      this.prisma.stockCount.create({
        data: { company_id: companyId, number, location_id: dto.locationId, blind: mode === 'opening' ? false : dto.blind ?? true, mode, scope: dto.scope?.trim() || null, started_by: userId },
      }),
    );
    if (itemIds.length) {
      const names = await this.itemNames(companyId, itemIds);
      // expected is snapshotted at the FIRST scan, not now (sales in between would count twice)
      await this.prisma.stockCountLine.createMany({
        data: itemIds.map((itemId) => ({
          company_id: companyId, count_id: count.id, item_id: itemId, expected: 0,
          unit_cost: mode === 'opening' ? names.get(itemId)?.avgCost ?? null : null,
        })),
        skipDuplicates: true,
      });
    }
    return this.getCount(companyId, count.id, true);
  }

  async getCount(companyId: number, id: number, privileged: boolean) {
    const c = await this.prisma.stockCount.findFirst({ where: { id, company_id: companyId }, include: { lines: { orderBy: { updated_at: 'desc' } } } });
    if (!c) throw new NotFoundException('Count not found');
    const names = await this.itemNames(companyId, c.lines.map((l) => l.item_id));
    const loc = await this.prisma.inventoryLocation.findUnique({ where: { id: c.location_id }, select: { name: true } });
    const showExpected = c.mode !== 'opening' && (!c.blind || privileged || c.status !== 'draft');
    return {
      id: c.id,
      number: c.number,
      status: c.status,
      mode: c.mode,
      blind: c.blind,
      scope: c.scope,
      locationId: c.location_id,
      location: loc?.name ?? '—',
      appliedAt: c.applied_at,
      lines: c.lines.map((l) => {
        const n = names.get(l.item_id);
        return {
          itemId: l.item_id,
          title: n?.title ?? 'Item',
          sku: n?.sku ?? null,
          shelf: n?.shelf ?? null,
          image: n?.image ?? null,
          counted: l.counted,
          unitCost: privileged ? (l.unit_cost != null ? Number(l.unit_cost) : n?.avgCost ?? null) : null,
          expiryOn: l.expiry_on ? l.expiry_on.toISOString().slice(0, 10) : null,
          expected: showExpected && l.snapshot_at ? l.expected : null,
          variance: showExpected && l.snapshot_at && l.counted != null ? l.counted - l.expected : null,
          reason: l.reason,
        };
      }),
    };
  }

  /** First touch of a line: freeze what the system expected right now. */
  private async snapshotLine(companyId: number, countId: number, itemId: number, locationId: number) {
    const expected = await this.shelfAt(companyId, itemId, locationId);
    await this.prisma.stockCountLine.updateMany({
      where: { count_id: countId, item_id: itemId, snapshot_at: null },
      data: { expected, snapshot_at: new Date() },
    });
  }

  /** One scan = +1 (or `qty`). Atomic, so two scanners never lose a count. */
  async scanCount(companyId: number, id: number, dto: { code?: string; itemId?: number; qty?: number }, privileged: boolean) {
    const c = await this.prisma.stockCount.findFirst({ where: { id, company_id: companyId } });
    if (!c) throw new NotFoundException('Count not found');
    if (c.status !== 'draft') throw new BadRequestException('This count is already closed');
    const itemId = dto.itemId ?? (await this.resolveCode(companyId, dto.code ?? ''));
    if (!itemId) throw new NotFoundException(`No item with code “${(dto.code ?? '').slice(0, 60)}”`);
    await this.assertItems(companyId, [itemId]);
    const qty = Math.trunc(dto.qty ?? 1) || 1;
    await this.prisma.$executeRaw`
      INSERT INTO stock_count_lines (company_id, count_id, item_id, expected, counted, updated_at)
      VALUES (${companyId}, ${id}, ${itemId}, 0, ${Math.max(0, qty)}, NOW(3))
      ON DUPLICATE KEY UPDATE counted = GREATEST(0, COALESCE(counted, 0) + ${qty}), updated_at = NOW(3)`;
    await this.snapshotLine(companyId, id, itemId, c.location_id);
    return this.getCount(companyId, id, privileged);
  }

  async setCountLine(
    companyId: number,
    id: number,
    itemId: number,
    dto: { counted: number | null; reason?: string | null; unitCost?: number | null; expiryOn?: string | null },
    privileged: boolean,
  ) {
    const c = await this.prisma.stockCount.findFirst({ where: { id, company_id: companyId } });
    if (!c || c.status !== 'draft') throw new BadRequestException('This count is closed');
    await this.assertItems(companyId, [itemId]);
    const extra = {
      ...(dto.reason !== undefined ? { reason: dto.reason } : {}),
      ...(privileged && dto.unitCost !== undefined ? { unit_cost: dto.unitCost } : {}),
      ...(dto.expiryOn !== undefined ? { expiry_on: dayDate(dto.expiryOn) } : {}),
    };
    await this.prisma.stockCountLine.upsert({
      where: { count_id_item_id: { count_id: id, item_id: itemId } },
      create: { company_id: companyId, count_id: id, item_id: itemId, expected: 0, counted: dto.counted, ...extra },
      update: { counted: dto.counted, ...extra },
    });
    await this.snapshotLine(companyId, id, itemId, c.location_id);
    return this.getCount(companyId, id, privileged);
  }

  /**
   * Apply a count, once.
   * - Opening count, or any line of an item never counted: the counted number
   *   becomes the stock and ONE batch of it is opened at the line's cost; the
   *   item is marked counted and Shopify starts tracking it (keep selling at 0).
   * - Normal count of a counted item: the variance vs the snapshot moves the
   *   stock — more = a batch at the current cost, less = taken oldest-first.
   */
  async applyCount(companyId: number, id: number, userId: number) {
    const claimed = await this.prisma.stockCount.updateMany({ where: { id, company_id: companyId, status: 'draft' }, data: { status: 'applying' } });
    if (!claimed.count) throw new BadRequestException('Already applied or cancelled');
    const c = await this.prisma.stockCount.findFirst({ where: { id, company_id: companyId }, include: { lines: true } });
    if (!c) throw new NotFoundException('Count not found');
    try {
      const lines = c.lines.filter((l) => l.counted != null);
      const names = await this.itemNames(companyId, lines.map((l) => l.item_id));
      const opening = lines.filter((l) => c.mode === 'opening' || !names.get(l.item_id)?.counted);
      const normal = lines.filter((l) => !opening.includes(l) && l.snapshot_at && l.counted !== l.expected);
      if (opening.length) {
        const rows = [];
        for (const l of opening) {
          const current = await this.shelfAt(companyId, l.item_id, c.location_id);
          rows.push({
            itemId: l.item_id, locationId: c.location_id, delta: (l.counted as number) - current, target: l.counted as number,
            unitCost: l.unit_cost != null ? Number(l.unit_cost) : names.get(l.item_id)?.avgCost ?? null,
            expiryOn: l.expiry_on,
          });
        }
        await this.batches.applyWithBatches(
          companyId,
          rows,
          { reason: 'count', ref: c.number, refType: 'count', note: 'Opening count', actorUserId: userId, idemKey: `count-open:${c.id}` },
          { source: 'count', sourceId: c.id, reset: true },
        );
        const ids = opening.map((l) => l.item_id);
        await this.prisma.inventoryItem.updateMany({ where: { company_id: companyId, id: { in: ids }, counted_at: null }, data: { counted_at: new Date(), track: true } });
        // the cost on the count line becomes the item's cost from today
        for (const l of opening) {
          const cost = l.unit_cost != null ? Number(l.unit_cost) : null;
          const prev = names.get(l.item_id)?.avgCost ?? null;
          if (cost != null && cost !== prev) {
            await this.prisma.inventoryItem.update({ where: { id: l.item_id }, data: { avg_cost: cost } });
            await this.prisma.inventoryCostHistory.create({
              data: { company_id: companyId, item_id: l.item_id, old_cost: prev, new_cost: cost, source: 'count', ref: c.number, actor_user_id: userId },
            });
            await this.jobQueue.enqueue(INVENTORY_QUEUE, { kind: 'pushCost', companyId, itemId: l.item_id }, { dedupKey: `inv2-cost:${l.item_id}` });
          }
          await this.jobQueue.enqueue(INVENTORY_QUEUE, { kind: 'enableTracking', companyId, itemId: l.item_id }, { dedupKey: `inv3-track:${l.item_id}`, maxAttempts: 3 });
        }
      }
      if (normal.length) {
        await this.batches.applyWithBatches(
          companyId,
          normal.map((l) => ({ itemId: l.item_id, locationId: c.location_id, delta: (l.counted as number) - l.expected })),
          { reason: 'count', ref: c.number, refType: 'count', actorUserId: userId, idemKey: `count:${c.id}` },
          { source: 'count', sourceId: c.id },
        );
      }
      await this.prisma.stockCount.update({ where: { id }, data: { status: 'applied', applied_by: userId, applied_at: new Date() } });
      return { applied: opening.length + normal.length, opened: opening.length };
    } catch (e) {
      await this.prisma.stockCount.update({ where: { id }, data: { status: 'draft' } }).catch(() => undefined);
      throw e;
    }
  }

  async cancelCount(companyId: number, id: number) {
    const r = await this.prisma.stockCount.updateMany({ where: { id, company_id: companyId, status: 'draft' }, data: { status: 'cancelled' } });
    if (!r.count) throw new BadRequestException('Only an open count can be cancelled');
    return { ok: true };
  }

  // ── Transfers ────────────────────────────────────────────────────────────

  async listTransfers(companyId: number) {
    const rows = await this.prisma.stockTransfer.findMany({
      where: { company_id: companyId },
      orderBy: { created_at: 'desc' },
      take: 100,
      include: { lines: true },
    });
    const locs = await this.prisma.inventoryLocation.findMany({ where: { company_id: companyId }, select: { id: true, name: true } });
    const lBy = new Map(locs.map((l) => [l.id, l.name]));
    return rows.map((t) => ({
      id: t.id,
      number: t.number,
      status: t.status,
      from: lBy.get(t.from_location_id) ?? '—',
      to: lBy.get(t.to_location_id) ?? '—',
      units: t.lines.reduce((a, l) => a + l.qty, 0),
      lines: t.lines.length,
      note: t.note,
      createdAt: t.created_at,
      sentAt: t.sent_at,
      receivedAt: t.received_at,
    }));
  }

  async createTransfer(companyId: number, dto: { fromLocationId: number; toLocationId: number; note?: string | null; lines: Array<{ itemId: number; qty: number }> }, userId: number) {
    if (dto.fromLocationId === dto.toLocationId) throw new BadRequestException('Pick two different locations');
    await this.assertLocation(companyId, dto.fromLocationId);
    await this.assertLocation(companyId, dto.toLocationId);
    const lines = (dto.lines ?? []).filter((l) => l.itemId && l.qty > 0);
    if (!lines.length) throw new BadRequestException('Add at least one item');
    await this.assertItems(companyId, lines.map((l) => l.itemId));
    const t = await this.numbered(companyId, 'TR', 'stock_transfers', (number) =>
      this.prisma.stockTransfer.create({
        data: {
          company_id: companyId, number, from_location_id: dto.fromLocationId, to_location_id: dto.toLocationId,
          note: dto.note?.trim() || null, created_by: userId,
          lines: { create: lines.map((l) => ({ company_id: companyId, item_id: l.itemId, qty: Math.trunc(l.qty) })) },
        },
      }),
    );
    return this.getTransfer(companyId, t.id);
  }

  async getTransfer(companyId: number, id: number) {
    const t = await this.prisma.stockTransfer.findFirst({ where: { id, company_id: companyId }, include: { lines: true } });
    if (!t) throw new NotFoundException('Transfer not found');
    const names = await this.itemNames(companyId, t.lines.map((l) => l.item_id));
    const locs = await this.prisma.inventoryLocation.findMany({ where: { company_id: companyId, id: { in: [t.from_location_id, t.to_location_id] } }, select: { id: true, name: true } });
    const lBy = new Map(locs.map((l) => [l.id, l.name]));
    return {
      id: t.id, number: t.number, status: t.status, note: t.note,
      fromLocationId: t.from_location_id, toLocationId: t.to_location_id,
      from: lBy.get(t.from_location_id) ?? '—', to: lBy.get(t.to_location_id) ?? '—',
      sentAt: t.sent_at, receivedAt: t.received_at,
      lines: t.lines.map((l) => ({ itemId: l.item_id, qty: l.qty, title: names.get(l.item_id)?.title ?? 'Item', sku: names.get(l.item_id)?.sku ?? null })),
    };
  }

  /** Send: checks the stock is there, takes it out of the oldest batches. */
  async sendTransfer(companyId: number, id: number, userId: number) {
    const t = await this.prisma.stockTransfer.findFirst({ where: { id, company_id: companyId }, include: { lines: true } });
    if (!t || t.status !== 'draft') throw new BadRequestException('Only a draft transfer can be sent');
    const names = await this.itemNames(companyId, t.lines.map((l) => l.item_id));
    for (const l of t.lines) {
      if (!names.get(l.item_id)?.counted) continue;
      const have = await this.shelfAt(companyId, l.item_id, t.from_location_id);
      if (have < l.qty) throw new BadRequestException(`Only ${have} of ${names.get(l.item_id)?.title ?? 'an item'} at the sending location`);
    }
    const claimed = await this.prisma.stockTransfer.updateMany({ where: { id, company_id: companyId, status: 'draft' }, data: { status: 'in_transit', sent_at: new Date() } });
    if (!claimed.count) throw new BadRequestException('Only a draft transfer can be sent');
    await this.batches.applyWithBatches(
      companyId,
      t.lines.map((l) => ({ itemId: l.item_id, locationId: t.from_location_id, delta: -l.qty })),
      { reason: 'transfer_out', ref: t.number, refType: 'transfer', actorUserId: userId, idemKey: `transfer-out:${t.id}` },
      { source: 'transfer', sourceId: t.id },
    );
    return this.getTransfer(companyId, id);
  }

  /** The batch costs that left on this transfer, per item (to re-open them elsewhere). */
  private async transferCosts(companyId: number, transferId: number): Promise<Map<number, number | null>> {
    const moves = await this.prisma.inventoryBatchMove.findMany({ where: { company_id: companyId, ref: `transfer-out:${transferId}` } });
    const by = new Map<number, { q: number; v: number }>();
    for (const m of moves) {
      const e = by.get(m.item_id) ?? { q: 0, v: 0 };
      e.q += -m.qty;
      e.v += -m.qty * Number(m.unit_cost);
      by.set(m.item_id, e);
    }
    return new Map([...by.entries()].map(([k, e]) => [k, e.q > 0 ? e.v / e.q : null]));
  }

  async receiveTransfer(companyId: number, id: number, userId: number) {
    const t = await this.prisma.stockTransfer.findFirst({ where: { id, company_id: companyId }, include: { lines: true } });
    if (!t) throw new NotFoundException('Transfer not found');
    const claimed = await this.prisma.stockTransfer.updateMany({ where: { id, company_id: companyId, status: 'in_transit' }, data: { status: 'received', received_at: new Date() } });
    if (!claimed.count) throw new BadRequestException('Only an in-transit transfer can be received');
    const costs = await this.transferCosts(companyId, t.id);
    await this.batches.applyWithBatches(
      companyId,
      t.lines.map((l) => ({ itemId: l.item_id, locationId: t.to_location_id, delta: l.qty, unitCost: costs.get(l.item_id) ?? null })),
      { reason: 'transfer_in', ref: t.number, refType: 'transfer', actorUserId: userId, idemKey: `transfer-in:${t.id}` },
      { source: 'transfer', sourceId: t.id },
    );
    return this.getTransfer(companyId, id);
  }

  async cancelTransfer(companyId: number, id: number, userId: number) {
    const t = await this.prisma.stockTransfer.findFirst({ where: { id, company_id: companyId }, include: { lines: true } });
    if (!t) throw new NotFoundException('Transfer not found');
    const claimed = await this.prisma.stockTransfer.updateMany({ where: { id, company_id: companyId, status: { in: ['draft', 'in_transit'] } }, data: { status: 'cancelled' } });
    if (!claimed.count) throw new BadRequestException('This transfer can’t be cancelled');
    if (t.status === 'in_transit') {
      const costs = await this.transferCosts(companyId, t.id);
      await this.batches.applyWithBatches(
        companyId,
        t.lines.map((l) => ({ itemId: l.item_id, locationId: t.from_location_id, delta: l.qty, unitCost: costs.get(l.item_id) ?? null })),
        { reason: 'transfer_in', ref: t.number, refType: 'transfer', note: 'Transfer cancelled', actorUserId: userId, idemKey: `transfer-cancel:${t.id}` },
        { source: 'transfer', sourceId: t.id },
      );
    }
    return this.getTransfer(companyId, id);
  }

  // ── CSV import ───────────────────────────────────────────────────────────

  /**
   * Parse + resolve a stock CSV and return a preview (nothing applied).
   * Columns (any order, header aliases): sku | item code | barcode, then
   * available / qty / stock (SET) or change / adjust (ADD), optional cost and
   * expiry. A code that appears twice: the last row wins.
   */
  async previewImport(companyId: number, buf: Buffer, opts: { locationId: number; mode: 'set' | 'adjust' }) {
    await this.assertLocation(companyId, opts.locationId);
    const text = buf.toString('utf8').replace(/^﻿/, '');
    const delimiter = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
    let records: Record<string, string>[];
    try {
      records = parse(text, { columns: true, skip_empty_lines: true, trim: true, delimiter, relax_column_count: true, relax_quotes: true });
    } catch {
      throw new BadRequestException('Could not read that file — save it as CSV and try again.');
    }
    if (records.length > 5000) throw new BadRequestException('Up to 5,000 rows per file.');
    const key = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');
    const pick = (r: Record<string, string>, names: string[]) => {
      for (const [k, v] of Object.entries(r)) if (names.includes(key(k))) return (v ?? '').trim();
      return '';
    };
    type Row = { row: number; code: string; itemId: number | null; title: string | null; current: number | null; value: number | null; delta: number | null; cost: number | null; expiry: string | null; error: string | null };
    const rows: Row[] = [];
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      const code = pick(r, ['sku', 'itemcode', 'code', 'barcode', 'ean', 'upc']);
      const rawQty = opts.mode === 'set' ? pick(r, ['available', 'qty', 'quantity', 'stock', 'onhand', 'count']) : pick(r, ['change', 'adjust', 'delta', 'add', 'qty', 'quantity']);
      const rawCost = pick(r, ['cost', 'unitcost', 'costprice']);
      const rawExp = pick(r, ['expiry', 'expiryon', 'expires', 'expirydate', 'bestbefore']);
      const base: Row = { row: i + 2, code, itemId: null, title: null, current: null, value: null, delta: null, cost: null, expiry: null, error: null };
      if (!code) {
        rows.push({ ...base, error: 'No SKU / item code / barcode' });
        continue;
      }
      const itemId = await this.resolveCode(companyId, code);
      if (!itemId) {
        rows.push({ ...base, error: 'No item with this code' });
        continue;
      }
      const current = await this.shelfAt(companyId, itemId, opts.locationId);
      const q = rawQty.replace(/,/g, '');
      if (q !== '' && !(opts.mode === 'set' ? /^\d+$/ : /^-?\d+$/).test(q)) {
        rows.push({ ...base, itemId, current, error: `“${rawQty}” is not a whole number` });
        continue;
      }
      const cost = rawCost === '' ? null : Number(rawCost.replace(/,/g, ''));
      if (cost != null && !(cost >= 0)) {
        rows.push({ ...base, itemId, current, error: `Cost “${rawCost}” is not a number` });
        continue;
      }
      const expiry = rawExp && /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? rawExp : null;
      if (rawExp && !expiry) {
        rows.push({ ...base, itemId, current, error: `Expiry “${rawExp}” must be YYYY-MM-DD` });
        continue;
      }
      const value = q === '' ? null : Number(q);
      const delta = value == null ? null : opts.mode === 'set' ? value - current : value;
      rows.push({ ...base, itemId, current, value, delta, cost, expiry });
    }
    // duplicate codes: the last row wins (earlier ones are reported, not applied)
    const lastIdx = new Map<number, number>();
    rows.forEach((r, i) => r.itemId && !r.error && lastIdx.set(r.itemId, i));
    rows.forEach((r, i) => {
      if (r.itemId && !r.error && lastIdx.get(r.itemId) !== i) r.error = 'Same item again further down — that row is used';
    });
    const names = await this.itemNames(companyId, rows.map((r) => r.itemId).filter((x): x is number => !!x));
    rows.forEach((r) => (r.title = r.itemId ? names.get(r.itemId)?.title ?? null : null));
    const token = crypto.randomUUID();
    const ok = rows.filter((r) => !r.error && ((r.delta ?? 0) !== 0 || r.cost != null || (opts.mode === 'set' && r.value != null)));
    this.cache.set(`inv-import:${companyId}:${token}`, { locationId: opts.locationId, mode: opts.mode, rows: ok }, 1800);
    return {
      token,
      mode: opts.mode,
      total: rows.length,
      changes: ok.length,
      errors: rows.filter((r) => r.error).length,
      rows: rows.slice(0, 1000),
    };
  }

  async applyImport(companyId: number, token: string, userId: number) {
    const plan = this.cache.get<{ locationId: number; mode: 'set' | 'adjust'; rows: Array<{ itemId: number; value: number | null; delta: number | null; cost: number | null; expiry: string | null }> }>(
      `inv-import:${companyId}:${token}`,
    );
    if (!plan) throw new BadRequestException('This preview expired — upload the file again.');
    this.cache.del(`inv-import:${companyId}:${token}`);
    // recompute against the stock NOW (sales since the preview are not overwritten twice)
    const lines: Array<{ itemId: number; locationId: number; delta: number; unitCost: number | null; expiryOn: Date | null }> = [];
    for (const r of plan.rows) {
      let delta = r.delta ?? 0;
      if (plan.mode === 'set' && r.value != null) delta = r.value - (await this.shelfAt(companyId, r.itemId, plan.locationId));
      if (delta) lines.push({ itemId: r.itemId, locationId: plan.locationId, delta, unitCost: r.cost, expiryOn: dayDate(r.expiry) });
    }
    if (lines.length) {
      await this.batches.applyWithBatches(
        companyId,
        lines,
        { reason: 'import', refType: 'import', actorUserId: userId, idemKey: `import:${token}` },
        { source: 'import' },
      );
    }
    let costs = 0;
    for (const r of plan.rows.filter((x) => x.cost != null)) {
      const it = await this.prisma.inventoryItem.findFirst({ where: { id: r.itemId, company_id: companyId }, select: { avg_cost: true } });
      if (!it || (it.avg_cost != null && Number(it.avg_cost) === r.cost)) continue;
      await this.prisma.inventoryItem.update({ where: { id: r.itemId }, data: { avg_cost: r.cost } });
      await this.prisma.inventoryCostHistory.create({
        data: { company_id: companyId, item_id: r.itemId, old_cost: it.avg_cost, new_cost: r.cost, source: 'import', actor_user_id: userId },
      });
      await this.jobQueue.enqueue(INVENTORY_QUEUE, { kind: 'pushCost', companyId, itemId: r.itemId }, { dedupKey: `inv2-cost:${r.itemId}` });
      costs++;
    }
    return { stockChanges: lines.length, costChanges: costs };
  }

  // ── Suppliers ────────────────────────────────────────────────────────────

  async listSuppliers(companyId: number, q?: string) {
    const term = clampQuery(q);
    const rows = await this.prisma.supplier.findMany({
      where: { company_id: companyId, archived_at: null, ...(term ? { name: { contains: term } } : {}) },
      orderBy: { name: 'asc' },
      include: {
        orders: { select: { id: true, status: true, paid_amount: true, freight: true, expected_at: true, sent_at: true } },
        _count: { select: { items: true } },
      },
    });
    // what was actually received (receipt cost), not the ordered price
    const poIds = rows.flatMap((s) => s.orders.map((o) => o.id));
    const recv = poIds.length
      ? await this.prisma.$queryRaw<Array<{ po_id: number; v: unknown; at: Date | null }>>`
          SELECT r.po_id, SUM(l.qty * l.unit_cost) AS v, MIN(r.created_at) AS at
          FROM goods_receipts r JOIN goods_receipt_lines l ON l.receipt_id = r.id
          WHERE r.company_id = ${companyId} AND r.po_id IN (${Prisma.join(poIds)})
          GROUP BY r.po_id`
      : [];
    const recvBy = new Map(recv.map((r) => [Number(r.po_id), { v: money(r.v), at: r.at }]));
    const links = await this.prisma.inventoryItemSupplier.groupBy({ by: ['supplier_id'], where: { company_id: companyId }, _count: { _all: true } });
    const linkBy = new Map(links.map((l) => [l.supplier_id, l._count._all]));
    return rows.map((s) => {
      const received = s.orders.reduce((a, o) => a + (recvBy.get(o.id)?.v ?? 0) + (o.status !== 'draft' ? money(o.freight) : 0), 0);
      const paid = s.orders.reduce((a, o) => a + money(o.paid_amount), 0);
      // on time = first receipt on/before the expected date
      const due = s.orders.filter((o) => o.expected_at && recvBy.get(o.id)?.at);
      const onTime = due.filter((o) => recvBy.get(o.id)!.at!.getTime() <= o.expected_at!.getTime() + 86_400_000).length;
      const leads = s.orders.filter((o) => o.sent_at && recvBy.get(o.id)?.at).map((o) => (recvBy.get(o.id)!.at!.getTime() - o.sent_at!.getTime()) / 86_400_000);
      return {
        id: s.id, name: s.name, contactName: s.contact_name, phone: s.phone, email: s.email, address: s.address,
        notes: s.notes, leadTimeDays: s.lead_time_days, items: Math.max(s._count.items, linkBy.get(s.id) ?? 0),
        openOrders: s.orders.filter((o) => ['sent', 'partial'].includes(o.status)).length,
        balance: Math.round((received - paid) * 100) / 100,
        onTimePct: due.length ? Math.round((onTime / due.length) * 100) : null,
        actualLeadDays: leads.length ? Math.round((leads.reduce((a, x) => a + x, 0) / leads.length) * 10) / 10 : null,
      };
    });
  }

  async saveSupplier(companyId: number, id: number | null, dto: { name?: string; contactName?: string | null; phone?: string | null; email?: string | null; address?: string | null; notes?: string | null; leadTimeDays?: number | null; archived?: boolean }) {
    const clean = (s: string | null | undefined) => (s == null ? null : s.trim() || null);
    const data = {
      ...(dto.name !== undefined ? { name: dto.name.trim().slice(0, 160) } : {}),
      ...(dto.contactName !== undefined ? { contact_name: clean(dto.contactName) } : {}),
      ...(dto.phone !== undefined ? { phone: clean(dto.phone) } : {}),
      ...(dto.email !== undefined ? { email: clean(dto.email) } : {}),
      ...(dto.address !== undefined ? { address: clean(dto.address) } : {}),
      ...(dto.notes !== undefined ? { notes: clean(dto.notes) } : {}),
      ...(dto.leadTimeDays !== undefined ? { lead_time_days: dto.leadTimeDays } : {}),
      ...(dto.archived !== undefined ? { archived_at: dto.archived ? new Date() : null } : {}),
    };
    if (id) {
      const s = await this.prisma.supplier.findFirst({ where: { id, company_id: companyId } });
      if (!s) throw new NotFoundException('Supplier not found');
      await this.prisma.supplier.update({ where: { id }, data });
    } else {
      if (!dto.name?.trim()) throw new BadRequestException('Supplier name is required');
      await this.prisma.supplier.create({ data: { company_id: companyId, name: dto.name.trim().slice(0, 160), ...data } });
    }
    return this.listSuppliers(companyId);
  }

  /** Item ↔ supplier terms (price, minimum order, pack size, lead time, default). */
  async itemSuppliers(companyId: number, itemId: number) {
    await this.assertItems(companyId, [itemId]);
    const rows = await this.prisma.inventoryItemSupplier.findMany({ where: { company_id: companyId, item_id: itemId }, orderBy: [{ is_default: 'desc' }, { id: 'asc' }] });
    const sup = await this.prisma.supplier.findMany({ where: { company_id: companyId, id: { in: rows.map((r) => r.supplier_id) } }, select: { id: true, name: true, lead_time_days: true } });
    const sBy = new Map(sup.map((s) => [s.id, s]));
    return rows.map((r) => ({
      supplierId: r.supplier_id, supplier: sBy.get(r.supplier_id)?.name ?? '—', price: r.price != null ? Number(r.price) : null,
      moq: r.moq, packSize: r.pack_size, leadDays: r.lead_days ?? sBy.get(r.supplier_id)?.lead_time_days ?? null, isDefault: r.is_default,
    }));
  }

  async saveItemSupplier(
    companyId: number,
    itemId: number,
    dto: { supplierId: number; price?: number | null; moq?: number | null; packSize?: number | null; leadDays?: number | null; isDefault?: boolean; remove?: boolean },
  ) {
    await this.assertItems(companyId, [itemId]);
    const s = await this.prisma.supplier.findFirst({ where: { id: dto.supplierId, company_id: companyId } });
    if (!s) throw new NotFoundException('Supplier not found');
    if (dto.remove) {
      await this.prisma.inventoryItemSupplier.deleteMany({ where: { company_id: companyId, item_id: itemId, supplier_id: s.id } });
      return this.itemSuppliers(companyId, itemId);
    }
    const data = {
      ...(dto.price !== undefined ? { price: dto.price } : {}),
      ...(dto.moq !== undefined ? { moq: dto.moq == null ? null : Math.max(1, Math.trunc(dto.moq)) } : {}),
      ...(dto.packSize !== undefined ? { pack_size: dto.packSize == null ? null : Math.max(1, Math.trunc(dto.packSize)) } : {}),
      ...(dto.leadDays !== undefined ? { lead_days: dto.leadDays == null ? null : Math.max(0, Math.trunc(dto.leadDays)) } : {}),
    };
    const any = await this.prisma.inventoryItemSupplier.count({ where: { company_id: companyId, item_id: itemId } });
    const isDefault = dto.isDefault ?? any === 0;
    await this.prisma.$transaction(async (tx) => {
      if (isDefault) await tx.inventoryItemSupplier.updateMany({ where: { company_id: companyId, item_id: itemId }, data: { is_default: false } });
      await tx.inventoryItemSupplier.upsert({
        where: { company_id_item_id_supplier_id: { company_id: companyId, item_id: itemId, supplier_id: s.id } },
        create: { company_id: companyId, item_id: itemId, supplier_id: s.id, is_default: isDefault, ...data },
        update: { ...data, ...(dto.isDefault !== undefined || isDefault ? { is_default: isDefault } : {}) },
      });
      if (isDefault) await tx.inventoryItem.update({ where: { id: itemId }, data: { supplier_id: s.id } });
    });
    return this.itemSuppliers(companyId, itemId);
  }

  /** Bulk: set one supplier as the default for many items. */
  async bulkSetSupplier(companyId: number, itemIds: number[], supplierId: number) {
    await this.assertItems(companyId, itemIds);
    const s = await this.prisma.supplier.findFirst({ where: { id: supplierId, company_id: companyId } });
    if (!s) throw new NotFoundException('Supplier not found');
    for (const itemId of itemIds.slice(0, 2000)) await this.saveItemSupplier(companyId, itemId, { supplierId, isDefault: true });
    return { updated: Math.min(itemIds.length, 2000) };
  }

  // ── Purchase orders ──────────────────────────────────────────────────────

  async listPOs(companyId: number, f: { status?: string; q?: string }) {
    const term = clampQuery(f.q);
    const rows = await this.prisma.purchaseOrder.findMany({
      where: {
        company_id: companyId,
        ...(f.status ? { status: f.status === 'open' ? { in: ['draft', 'sent', 'partial'] } : f.status } : {}),
        ...(term ? { OR: [{ number: { contains: term } }, { supplier: { name: { contains: term } } }] } : {}),
      },
      orderBy: { created_at: 'desc' },
      take: 200,
      include: { supplier: { select: { name: true } }, lines: true },
    });
    const locs = await this.prisma.inventoryLocation.findMany({ where: { company_id: companyId }, select: { id: true, name: true } });
    const lBy = new Map(locs.map((l) => [l.id, l.name]));
    return rows.map((p) => ({
      id: p.id,
      number: p.number,
      status: p.status,
      autoDrafted: p.auto_drafted,
      supplier: p.supplier?.name ?? null,
      location: lBy.get(p.location_id) ?? '—',
      units: p.lines.reduce((a, l) => a + l.qty_ordered, 0),
      received: p.lines.reduce((a, l) => a + l.qty_received, 0),
      total: Math.round((p.lines.reduce((a, l) => a + l.qty_ordered * money(l.unit_cost), 0) + money(p.freight)) * 100) / 100,
      expectedAt: p.expected_at,
      late: !!(p.expected_at && ['sent', 'partial'].includes(p.status) && p.expected_at.getTime() < Date.now() - 86_400_000),
      createdAt: p.created_at,
    }));
  }

  async getPO(companyId: number, id: number, privileged = true) {
    const p = await this.prisma.purchaseOrder.findFirst({
      where: { id, company_id: companyId },
      include: { supplier: true, lines: true, receipts: { include: { lines: true }, orderBy: { created_at: 'desc' } } },
    });
    if (!p) throw new NotFoundException('Purchase order not found');
    const names = await this.itemNames(companyId, p.lines.map((l) => l.item_id));
    const loc = await this.prisma.inventoryLocation.findUnique({ where: { id: p.location_id }, select: { name: true } });
    const itemsTotal = p.lines.reduce((a, l) => a + l.qty_ordered * money(l.unit_cost), 0);
    // warehouse staff count units; they don't see prices
    const c = (v: number) => (privileged ? v : null);
    return {
      id: p.id,
      number: p.number,
      status: p.status,
      autoDrafted: p.auto_drafted,
      supplier: p.supplier ? { id: p.supplier.id, name: p.supplier.name, phone: p.supplier.phone, email: p.supplier.email } : null,
      locationId: p.location_id,
      location: loc?.name ?? '—',
      expectedAt: p.expected_at,
      sentAt: p.sent_at,
      notes: p.notes,
      freight: c(money(p.freight)),
      paid: c(money(p.paid_amount)),
      itemsTotal: c(Math.round(itemsTotal * 100) / 100),
      balance: c(Math.round((itemsTotal + money(p.freight) - money(p.paid_amount)) * 100) / 100),
      createdAt: p.created_at,
      lines: p.lines.map((l) => ({
        itemId: l.item_id,
        title: names.get(l.item_id)?.title ?? 'Item',
        sku: names.get(l.item_id)?.sku ?? null,
        image: names.get(l.item_id)?.image ?? null,
        currentCost: privileged ? names.get(l.item_id)?.avgCost ?? null : null,
        ordered: l.qty_ordered,
        received: l.qty_received,
        unitCost: c(money(l.unit_cost)),
      })),
      receipts: p.receipts.map((r) => ({ id: r.id, number: r.number, at: r.created_at, units: r.lines.reduce((a, l) => a + l.qty, 0), note: r.note })),
    };
  }

  async createPO(
    companyId: number,
    dto: { supplierId?: number | null; locationId: number; expectedAt?: string | null; notes?: string | null; freight?: number; autoDrafted?: boolean; lines: Array<{ itemId: number; qty: number; unitCost?: number | null }> },
    userId: number | null,
  ) {
    await this.assertLocation(companyId, dto.locationId);
    const lines = (dto.lines ?? []).filter((l) => l.itemId && l.qty > 0);
    if (!lines.length) throw new BadRequestException('Add at least one item');
    await this.assertItems(companyId, lines.map((l) => l.itemId));
    if (dto.supplierId) {
      const s = await this.prisma.supplier.findFirst({ where: { id: dto.supplierId, company_id: companyId } });
      if (!s) throw new NotFoundException('Supplier not found');
    }
    const names = await this.itemNames(companyId, lines.map((l) => l.itemId));
    const po = await this.numbered(companyId, 'PO', 'purchase_orders', (number) =>
      this.prisma.purchaseOrder.create({
        data: {
          company_id: companyId, number, supplier_id: dto.supplierId ?? null, location_id: dto.locationId,
          expected_at: dto.expectedAt ? new Date(dto.expectedAt) : null, notes: dto.notes?.trim() || null,
          freight: dto.freight ?? 0, created_by: userId, auto_drafted: !!dto.autoDrafted,
          lines: {
            create: lines.map((l) => ({
              company_id: companyId, item_id: l.itemId, qty_ordered: Math.trunc(l.qty),
              unit_cost: l.unitCost ?? names.get(l.itemId)?.avgCost ?? 0,
            })),
          },
        },
      }),
    );
    return this.getPO(companyId, po.id);
  }

  async updatePO(
    companyId: number,
    id: number,
    dto: { supplierId?: number | null; locationId?: number; expectedAt?: string | null; notes?: string | null; freight?: number; lines?: Array<{ itemId: number; qty: number; unitCost?: number | null }> },
  ) {
    const p = await this.prisma.purchaseOrder.findFirst({ where: { id, company_id: companyId }, include: { lines: true } });
    if (!p) throw new NotFoundException('Purchase order not found');
    if (!['draft', 'sent', 'partial'].includes(p.status)) throw new BadRequestException('This order is closed');
    if (dto.locationId && dto.locationId !== p.location_id) {
      if (p.status !== 'draft') throw new BadRequestException('Change the location before sending the order');
      await this.assertLocation(companyId, dto.locationId);
    }
    if (dto.supplierId) {
      const s = await this.prisma.supplier.findFirst({ where: { id: dto.supplierId, company_id: companyId } });
      if (!s) throw new NotFoundException('Supplier not found');
    }
    if (dto.lines) await this.assertItems(companyId, dto.lines.map((l) => l.itemId));
    await this.prisma.$transaction(async (tx) => {
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          ...(dto.supplierId !== undefined ? { supplier_id: dto.supplierId } : {}),
          ...(dto.locationId ? { location_id: dto.locationId } : {}),
          ...(dto.expectedAt !== undefined ? { expected_at: dto.expectedAt ? new Date(dto.expectedAt) : null } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
          ...(dto.freight !== undefined ? { freight: dto.freight } : {}),
        },
      });
      if (dto.lines) {
        const byItem = new Map(p.lines.map((l) => [l.item_id, l]));
        for (const l of dto.lines) {
          const cur = byItem.get(l.itemId);
          if (cur && l.qty < cur.qty_received) throw new BadRequestException('Can’t order fewer than already received');
          if (cur) {
            await tx.purchaseOrderLine.update({
              where: { id: cur.id },
              data: { qty_ordered: Math.trunc(l.qty), ...(l.unitCost != null ? { unit_cost: l.unitCost } : {}) },
            });
          } else if (l.qty > 0) {
            await tx.purchaseOrderLine.create({ data: { company_id: companyId, po_id: id, item_id: l.itemId, qty_ordered: Math.trunc(l.qty), unit_cost: l.unitCost ?? 0 } });
          }
        }
        const keep = new Set(dto.lines.filter((l) => l.qty > 0).map((l) => l.itemId));
        for (const cur of p.lines) {
          if (!keep.has(cur.item_id)) {
            if (cur.qty_received > 0) throw new BadRequestException('Can’t remove an item that was already received');
            await tx.purchaseOrderLine.delete({ where: { id: cur.id } });
          }
        }
      }
    });
    if (p.status !== 'draft') await this.syncIncoming(companyId, id, p.lines, p.location_id);
    return this.getPO(companyId, id);
  }

  /** Recompute this PO's contribution to `incoming` after line edits. */
  private async syncIncoming(companyId: number, poId: number, before: Array<{ item_id: number; qty_ordered: number; qty_received: number }>, locationId: number) {
    const after = await this.prisma.purchaseOrderLine.findMany({ where: { po_id: poId, company_id: companyId } });
    const prev = new Map(before.map((l) => [l.item_id, l.qty_ordered - l.qty_received]));
    const next = new Map(after.map((l) => [l.item_id, l.qty_ordered - l.qty_received]));
    for (const itemId of new Set([...prev.keys(), ...next.keys()])) {
      const d = (next.get(itemId) ?? 0) - (prev.get(itemId) ?? 0);
      if (d) await this.ledger.setCounters(companyId, itemId, locationId, { incomingDelta: d });
    }
  }

  async sendPO(companyId: number, id: number) {
    const claimed = await this.prisma.purchaseOrder.updateMany({ where: { id, company_id: companyId, status: 'draft' }, data: { status: 'sent', sent_at: new Date() } });
    if (!claimed.count) throw new BadRequestException('Only a draft order can be sent');
    const p = await this.prisma.purchaseOrder.findFirst({ where: { id, company_id: companyId }, include: { lines: true } });
    for (const l of p!.lines) await this.ledger.setCounters(companyId, l.item_id, p!.location_id, { incomingDelta: l.qty_ordered });
    this.ledger.emit(companyId, 'inventory.changed', { itemIds: p!.lines.map((l) => l.item_id), po: p!.number });
    return this.getPO(companyId, id);
  }

  /**
   * Receive (part of) an order: one batch per line at its landed cost
   * (expiry + lot optional), stock in at the order's location, display
   * average cost updated, incoming reduced, receipt numbered.
   * Safe against double-clicks: one receive per PO at a time + an optional
   * client idempotency key. Over-receiving needs `allowOver`. Only owners /
   * admins may change the unit cost.
   */
  async receivePO(
    companyId: number,
    id: number,
    dto: {
      lines: Array<{ itemId: number; qty: number; unitCost?: number | null; expiryOn?: string | null; lotCode?: string | null }>;
      freight?: number;
      note?: string | null;
      key?: string | null;
      allowOver?: boolean;
    },
    userId: number,
    privileged = true,
  ) {
    const idem = dto.key ? `po-recv:${companyId}:${id}:${dto.key.slice(0, 64)}` : null;
    if (idem && this.cache.get(idem)) return this.getPO(companyId, id, privileged);
    const running = this.receiving.get(id);
    if (running) {
      await running.catch(() => undefined);
      if (idem && this.cache.get(idem)) return this.getPO(companyId, id, privileged);
      throw new ConflictException('This order is being received right now — refresh and check before receiving again.');
    }
    const work = this.doReceive(companyId, id, dto, userId, privileged);
    this.receiving.set(id, work);
    try {
      const out = await work;
      if (idem) this.cache.set(idem, 1, 3600);
      return out;
    } finally {
      this.receiving.delete(id);
    }
  }

  private async doReceive(
    companyId: number,
    id: number,
    dto: Parameters<StockOpsService['receivePO']>[2],
    userId: number,
    privileged: boolean,
  ) {
    const p = await this.prisma.purchaseOrder.findFirst({ where: { id, company_id: companyId }, include: { lines: true, receipts: { select: { id: true } } } });
    if (!p) throw new NotFoundException('Purchase order not found');
    if (p.status === 'draft') await this.sendPO(companyId, id);
    else if (!['sent', 'partial'].includes(p.status)) throw new BadRequestException('This order is closed');
    const byItem = new Map(p.lines.map((l) => [l.item_id, l]));
    const lines = (dto.lines ?? [])
      .filter((l) => l.qty > 0 && byItem.has(l.itemId))
      .map((l) => {
        const line = byItem.get(l.itemId)!;
        const remaining = Math.max(0, line.qty_ordered - line.qty_received);
        const qty = Math.trunc(l.qty);
        if (qty > remaining && !dto.allowOver) {
          throw new BadRequestException(`More than ordered for an item (${qty} vs ${remaining} still due). Tick “received more than ordered” to accept it.`);
        }
        return {
          ...l,
          qty,
          unitCost: privileged && l.unitCost != null ? l.unitCost : money(line.unit_cost),
          expiryOn: dayDate(l.expiryOn ?? null),
          lotCode: l.lotCode?.trim().slice(0, 64) || null,
        };
      });
    if (!lines.length) throw new BadRequestException('Enter how many arrived');
    // the PO's own freight is spread once (on the first receipt); receipt freight on its own receipt
    const freight = (dto.freight ?? 0) + (p.receipts.length === 0 ? money(p.freight) : 0);
    const landed = spreadLanded(lines.map((l) => ({ qty: l.qty, unitCost: l.unitCost })), freight);
    const receipt = await this.numbered(companyId, 'GRN', 'goods_receipts', (number) =>
      this.prisma.goodsReceipt.create({
        data: {
          company_id: companyId, po_id: id, number, freight: dto.freight ?? 0, received_by: userId, note: dto.note?.trim() || null,
          lines: {
            create: lines.map((l, i) => ({
              company_id: companyId, item_id: l.itemId, qty: l.qty, unit_cost: l.unitCost, landed_cost: landed[i], expiry_on: l.expiryOn, lot_code: l.lotCode,
            })),
          },
        },
      }),
    );
    // display average cost (FIFO batches carry the real per-batch cost)
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const item = await this.prisma.inventoryItem.findFirst({ where: { id: l.itemId, company_id: companyId }, select: { avg_cost: true } });
      const lv = await this.prisma.inventoryLevel.aggregate({ where: { company_id: companyId, item_id: l.itemId }, _sum: { available: true } });
      const oldQty = Math.max(0, lv._sum.available ?? 0);
      const next = weightedAverage({ oldQty, oldCost: item?.avg_cost != null ? Number(item.avg_cost) : null, inQty: l.qty, inCost: landed[i] });
      if (item && (item.avg_cost == null || Number(item.avg_cost) !== next)) {
        await this.prisma.inventoryItem.update({ where: { id: l.itemId }, data: { avg_cost: next } });
        await this.prisma.inventoryCostHistory.create({
          data: { company_id: companyId, item_id: l.itemId, old_cost: item.avg_cost, new_cost: next, source: 'po', ref: p.number, actor_user_id: userId },
        });
        await this.jobQueue.enqueue(INVENTORY_QUEUE, { kind: 'pushCost', companyId, itemId: l.itemId }, { dedupKey: `inv2-cost:${l.itemId}` });
      }
    }
    await this.batches.applyWithBatches(
      companyId,
      lines.map((l, i) => ({ itemId: l.itemId, locationId: p.location_id, delta: l.qty, unitCost: landed[i], expiryOn: l.expiryOn, lotCode: l.lotCode })),
      { reason: 'po_receive', ref: `po:${p.number}`, refType: 'po', note: receipt.number, actorUserId: userId, idemKey: `grn:${receipt.id}` },
      { source: 'po', sourceId: receipt.id },
    );
    for (const l of lines) {
      const line = byItem.get(l.itemId)!;
      const remaining = Math.max(0, line.qty_ordered - line.qty_received);
      await this.prisma.purchaseOrderLine.update({ where: { id: line.id }, data: { qty_received: { increment: l.qty } } });
      await this.ledger.setCounters(companyId, l.itemId, p.location_id, { incomingDelta: -Math.min(remaining, l.qty) });
    }
    const after = await this.prisma.purchaseOrderLine.findMany({ where: { po_id: id, company_id: companyId } });
    const done = after.every((l) => l.qty_received >= l.qty_ordered);
    await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: done ? 'received' : 'partial', ...(dto.freight ? { freight: { increment: dto.freight } } : {}) },
    });
    // supplier lead time learns from this delivery
    if (p.supplier_id && p.sent_at && p.receipts.length === 0) {
      const days = Math.max(0, Math.round((Date.now() - p.sent_at.getTime()) / 86_400_000));
      for (const l of lines) {
        await this.prisma.inventoryItemSupplier.updateMany({ where: { company_id: companyId, item_id: l.itemId, supplier_id: p.supplier_id }, data: { lead_days: days } });
      }
    }
    return this.getPO(companyId, id, privileged);
  }

  async cancelPO(companyId: number, id: number) {
    const p = await this.prisma.purchaseOrder.findFirst({ where: { id, company_id: companyId }, include: { lines: true } });
    if (!p || !['draft', 'sent', 'partial'].includes(p.status)) throw new BadRequestException('This order can’t be cancelled');
    const claimed = await this.prisma.purchaseOrder.updateMany({
      where: { id, company_id: companyId, status: p.status },
      data: { status: p.status === 'partial' ? 'closed' : 'cancelled' },
    });
    if (!claimed.count) throw new BadRequestException('This order changed — refresh and try again');
    if (p.status !== 'draft') {
      for (const l of p.lines) {
        const rem = Math.max(0, l.qty_ordered - l.qty_received);
        if (rem) await this.ledger.setCounters(companyId, l.item_id, p.location_id, { incomingDelta: -rem });
      }
    }
    return this.getPO(companyId, id);
  }

  async recordPayment(companyId: number, id: number, amount: number) {
    const p = await this.prisma.purchaseOrder.findFirst({ where: { id, company_id: companyId } });
    if (!p) throw new NotFoundException('Purchase order not found');
    await this.prisma.purchaseOrder.update({ where: { id }, data: { paid_amount: { increment: amount } } });
    return this.getPO(companyId, id);
  }

  /** One planner for the whole app (see ReorderPlannerService). */
  async reorderSuggestions(companyId: number, f: { supplierId?: number; locationId?: number }) {
    const plan = await this.planner.plan(companyId, f);
    return plan.rows.filter((r) => r.suggested > 0);
  }
}
