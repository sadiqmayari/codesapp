import { Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ModuleGuard } from '../../common/guards/module.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PRIVILEGED } from '../../common/auth/roles';
import { PrismaService } from '../../prisma/prisma.service';
import { InventoryBatchService } from './core/inventory-batch.service';
import { InventoryHoldsService } from './core/inventory-holds.service';
import { InventoryService } from './inventory.service';
import { InventoryInsightsService } from './inventory-insights.service';
import { ReorderPlannerService } from './reorder-planner.service';
import { StockOpsService } from './stock-ops.service';

type CU = { companyId: number; userId: number; role: string };
const toInt = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);

class AlertActionDto {
  @IsIn(['snooze', 'done', 'open']) action!: 'snooze' | 'done' | 'open';
  @IsOptional() @IsInt() @Min(1) @Max(90) days?: number;
}
class ItemSupplierDto {
  @IsInt() supplierId!: number;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) price?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(1) moq?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(1) packSize?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(365) leadDays?: number | null;
  @IsOptional() @IsBoolean() isDefault?: boolean;
  @IsOptional() @IsBoolean() remove?: boolean;
}
class BulkSupplierDto {
  @IsArray() @ArrayMaxSize(2000) @IsInt({ each: true }) itemIds!: number[];
  @IsInt() supplierId!: number;
}
class DraftLine {
  @IsInt() itemId!: number;
  @IsInt() @Min(1) @Max(1e7) qty!: number;
}
class DraftDto {
  @IsInt() supplierId!: number;
  @IsOptional() @IsInt() locationId?: number;
  @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => DraftLine) lines!: DraftLine[];
}

/**
 * Inventory v3 owner/admin API: batches, dated cost preview, stock alerts,
 * the reorder planner (+ drafting POs from it), supplier terms per item,
 * sold-without-stock, stale holds, valuation and the opening-count progress.
 */
@Controller('inventory')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@RequireModule('inventory')
@Roles(...PRIVILEGED)
export class InventoryV3Controller {
  constructor(
    private readonly prisma: PrismaService,
    private readonly batches: InventoryBatchService,
    private readonly holds: InventoryHoldsService,
    private readonly inventory: InventoryService,
    private readonly insights: InventoryInsightsService,
    private readonly planner: ReorderPlannerService,
    private readonly ops: StockOpsService,
  ) {}

  @Get('v3/summary')
  summary(@CurrentUser() u: CU) {
    return this.insights.summary(u.companyId);
  }

  @Get('v3/alerts')
  alerts(@CurrentUser() u: CU, @Query('state') state?: string) {
    const s = state === 'snoozed' || state === 'done' || state === 'all' ? state : 'open';
    return this.insights.listAlerts(u.companyId, s);
  }

  @Post('v3/alerts/:id')
  async alertAction(@CurrentUser() u: CU, @Param('id', ParseIntPipe) id: number, @Body() dto: AlertActionDto) {
    const r = await this.insights.setAlertState(u.companyId, id, dto.action, dto.days ?? 7);
    if (!r) throw new NotFoundException('Alert not found');
    return { ok: true };
  }

  @Get('v3/reorder')
  async reorder(@CurrentUser() u: CU, @Query('supplierId') supplierId?: string, @Query('locationId') locationId?: string) {
    const { rows, settings } = await this.planner.plan(u.companyId, { supplierId: toInt(supplierId), locationId: toInt(locationId) });
    return {
      settings: { safetyDays: settings.safetyDays, serviceLevel: settings.serviceLevel, targetCoverDays: settings.targetCoverDays, reorderBudget: settings.reorderBudget, autoDraftPOs: settings.autoDraftPOs },
      rows: await this.planner.withTargets(u.companyId, rows),
    };
  }

  /** Create a draft PO for one supplier from (edited) planner lines. */
  @Post('v3/reorder/draft')
  async draft(@CurrentUser() u: CU, @Body() dto: DraftDto) {
    const loc =
      dto.locationId ??
      (await this.prisma.inventoryLocation.findFirst({ where: { company_id: u.companyId, is_active: true }, orderBy: [{ is_default: 'desc' }, { id: 'asc' }], select: { id: true } }))?.id;
    if (!loc) throw new NotFoundException('Add a location first (Settings → Inventory).');
    const { rows } = await this.planner.plan(u.companyId, { itemIds: dto.lines.map((l) => l.itemId) });
    const cost = new Map(rows.map((r) => [r.itemId, r.unitCost]));
    return this.ops.createPO(u.companyId, { supplierId: dto.supplierId, locationId: loc, lines: dto.lines.map((l) => ({ itemId: l.itemId, qty: l.qty, unitCost: cost.get(l.itemId) ?? null })) }, u.userId);
  }

  @Post('v3/bulk-supplier')
  bulkSupplier(@CurrentUser() u: CU, @Body() dto: BulkSupplierDto) {
    return this.ops.bulkSetSupplier(u.companyId, dto.itemIds, dto.supplierId);
  }

  /** Parcels booked with no batch left (a purchase not entered yet). */
  @Get('v3/no-stock')
  async noStock(@CurrentUser() u: CU) {
    const rows = await this.prisma.$queryRaw<
      Array<{ shipment_id: number; order_gid: string; order_name: string | null; item_id: number | null; title: string | null; qty: number; short: number; cost: unknown; shipped_at: Date }>
    >`
      SELECT c.shipment_id, c.order_gid, o.order_name, c.item_id, i.title, c.qty, c.no_stock_qty AS short, c.cost_total AS cost, c.shipped_at
      FROM order_line_costs c
      LEFT JOIN shopify_orders o ON o.company_id = c.company_id AND o.shopify_order_gid = c.order_gid
      LEFT JOIN inventory_items i ON i.id = c.item_id
      WHERE c.company_id = ${u.companyId} AND c.no_stock_qty > 0 AND c.cancelled_at IS NULL AND c.shipped_at >= NOW() - INTERVAL 60 DAY
      ORDER BY c.shipped_at DESC LIMIT 500`;
    return rows.map((r) => ({
      shipmentId: Number(r.shipment_id), orderName: r.order_name, itemId: r.item_id, title: r.title, qty: Number(r.qty), short: Number(r.short),
      cost: Number(r.cost), shippedAt: r.shipped_at,
    }));
  }

  @Get('v3/holds/stale')
  staleHolds(@CurrentUser() u: CU, @Query('days') days?: string) {
    return this.holds.stale(u.companyId, Math.min(60, Math.max(1, toInt(days) ?? 7)));
  }

  /** Opening count progress: counted vs not counted yet. */
  @Get('v3/opening')
  async opening(@CurrentUser() u: CU) {
    const [counted, notCounted] = await Promise.all([
      this.prisma.inventoryItem.count({ where: { company_id: u.companyId, archived_at: null, is_bundle: false, counted_at: { not: null } } }),
      this.prisma.inventoryItem.count({ where: { company_id: u.companyId, archived_at: null, is_bundle: false, counted_at: null } }),
    ]);
    return { counted, notCounted };
  }

  /** Stock value now (FIFO batches) or at a past day (nightly snapshots). */
  @Get('v3/valuation')
  async valuation(@CurrentUser() u: CU, @Query('at') at?: string) {
    if (at && /^\d{4}-\d{2}-\d{2}$/.test(at)) {
      const rows = await this.prisma.$queryRaw<Array<{ v: unknown; q: unknown; d: Date | null }>>`
        SELECT SUM(value) AS v, SUM(GREATEST(qty,0)) AS q, MAX(day) AS d FROM inventory_daily_snapshots
        WHERE company_id = ${u.companyId} AND day = (SELECT MAX(day) FROM inventory_daily_snapshots WHERE company_id = ${u.companyId} AND day <= ${at})`;
      return { at: rows[0]?.d ? new Date(rows[0].d).toISOString().slice(0, 10) : null, value: Math.round(Number(rows[0]?.v ?? 0)), units: Number(rows[0]?.q ?? 0) };
    }
    const rows = await this.prisma.$queryRaw<Array<{ v: unknown; q: unknown; age30: unknown; age90: unknown; old: unknown }>>`
      SELECT SUM(qty_left * unit_cost) AS v, SUM(qty_left) AS q,
             SUM(CASE WHEN received_at >= NOW() - INTERVAL 30 DAY THEN qty_left * unit_cost ELSE 0 END) AS age30,
             SUM(CASE WHEN received_at < NOW() - INTERVAL 30 DAY AND received_at >= NOW() - INTERVAL 90 DAY THEN qty_left * unit_cost ELSE 0 END) AS age90,
             SUM(CASE WHEN received_at < NOW() - INTERVAL 90 DAY THEN qty_left * unit_cost ELSE 0 END) AS old
      FROM inventory_batches WHERE company_id = ${u.companyId} AND qty_left > 0`;
    const r = rows[0];
    return {
      at: null,
      value: Math.round(Number(r?.v ?? 0)),
      units: Number(r?.q ?? 0),
      aging: { d0_30: Math.round(Number(r?.age30 ?? 0)), d31_90: Math.round(Number(r?.age90 ?? 0)), d90p: Math.round(Number(r?.old ?? 0)) },
    };
  }

  @Get('items/:id/batches')
  async itemBatches(@CurrentUser() u: CU, @Param('id', ParseIntPipe) id: number) {
    const it = await this.prisma.inventoryItem.findFirst({ where: { id, company_id: u.companyId }, select: { id: true, counted_at: true } });
    if (!it) throw new NotFoundException('Item not found');
    const [rows, held, history] = await Promise.all([
      this.batches.batchesOf(u.companyId, id),
      this.holds.heldByItem(u.companyId, [id]),
      this.prisma.inventoryCostHistory.findMany({ where: { company_id: u.companyId, item_id: id }, orderBy: { effective_at: 'desc' }, take: 50 }),
    ]);
    return {
      countedAt: it.counted_at,
      held: held.get(id) ?? 0,
      batches: rows,
      costHistory: history.map((h) => ({
        oldCost: h.old_cost != null ? Number(h.old_cost) : null, newCost: h.new_cost != null ? Number(h.new_cost) : null,
        source: h.source, ref: h.ref, effectiveAt: h.effective_at, createdAt: h.created_at,
      })),
    };
  }

  @Get('items/:id/recost-preview')
  recost(@CurrentUser() u: CU, @Param('id', ParseIntPipe) id: number, @Query('from') from?: string) {
    return this.inventory.recostPreview(u.companyId, id, from ?? '');
  }

  @Get('items/:id/suppliers')
  itemSuppliers(@CurrentUser() u: CU, @Param('id', ParseIntPipe) id: number) {
    return this.ops.itemSuppliers(u.companyId, id);
  }

  @Put('items/:id/suppliers')
  saveItemSupplier(@CurrentUser() u: CU, @Param('id', ParseIntPipe) id: number, @Body() dto: ItemSupplierDto) {
    return this.ops.saveItemSupplier(u.companyId, id, dto);
  }
}
