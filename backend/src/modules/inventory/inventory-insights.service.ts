import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InventoryLedgerService } from './core/inventory-ledger.service';
import { valuation } from './core/fifo';
import { resolveInventorySettings } from './core/settings';
import { ReorderPlannerService } from './reorder-planner.service';
import { StockOpsService } from './stock-ops.service';

type Kind = 'low' | 'out' | 'oversold' | 'expiring';
const COOLDOWN_MS = 24 * 3600_000;

/**
 * Inventory v3 insights, run by the worker after every inventory sweep
 * (10 min) — never from a single stock write, so syncs / imports / counts
 * can't spam:
 *  - stock alerts (low by days of cover, out, oversold, expiring batches):
 *    one row per item × kind, fired once, 24 h cooldown, snooze, history
 *  - back in stock → waitlist WhatsApp template (optional) + webhook
 *  - nightly stock snapshot (history, aging, stockout days)
 *  - auto-drafted purchase orders per supplier (never sent automatically)
 */
@Injectable()
export class InventoryInsightsService implements OnModuleInit {
  private readonly logger = new Logger(InventoryInsightsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    private readonly planner: ReorderPlannerService,
    private readonly ops: StockOpsService,
    private readonly moduleRef: ModuleRef,
  ) {}

  onModuleInit() {
    // ShopifyInventoryService (commerce module) runs the sweep; hook in lazily (no module import).
    try {
      const { ShopifyInventoryService } = require('../integrations/shopify/shopify-inventory.service');
      const svc = this.moduleRef.get(ShopifyInventoryService, { strict: false });
      if (svc) svc.afterSweep = (companyId: number, daily: boolean) => this.afterSweep(companyId, daily);
    } catch (e) {
      this.logger.warn(`insights hook: ${e instanceof Error ? e.message : e}`);
    }
  }

  async afterSweep(companyId: number, daily: boolean): Promise<void> {
    await this.evaluateAlerts(companyId).catch((e) => this.logger.warn(`alerts ${companyId}: ${e instanceof Error ? e.message : e}`));
    if (daily) {
      await this.snapshot(companyId).catch((e) => this.logger.warn(`snapshot ${companyId}: ${e instanceof Error ? e.message : e}`));
      await this.autoDraft(companyId).catch((e) => this.logger.warn(`autoDraft ${companyId}: ${e instanceof Error ? e.message : e}`));
    }
  }

  // ── alerts ───────────────────────────────────────────────────────────────

  async evaluateAlerts(companyId: number): Promise<void> {
    const { rows, settings } = await this.planner.plan(companyId);
    const now = new Date();
    const want = new Map<string, { itemId: number; kind: Kind; detail: Record<string, unknown> }>();
    for (const r of rows) {
      if (!r.counted) continue; // uncounted stock isn't trusted — no alerts
      const base = { title: r.title, sku: r.sku, readyToSell: r.readyToSell, daysCover: r.daysCover, stockoutOn: r.stockoutOn, suggested: r.suggested, supplier: r.supplier };
      if (r.available < 0) want.set(`${r.itemId}:oversold`, { itemId: r.itemId, kind: 'oversold', detail: { ...base, oversold: -r.available } });
      if (r.readyToSell <= 0 && r.soldPerDay > 0) want.set(`${r.itemId}:out`, { itemId: r.itemId, kind: 'out', detail: base });
      else if (r.low) want.set(`${r.itemId}:low`, { itemId: r.itemId, kind: 'low', detail: base });
    }
    const soon = new Date(now.getTime() + 60 * 86_400_000);
    const expiring = await this.prisma.$queryRaw<Array<{ item_id: number; qty: unknown; value: unknown; first: Date }>>`
      SELECT item_id, SUM(qty_left) AS qty, SUM(qty_left * unit_cost) AS value, MIN(expiry_on) AS first
      FROM inventory_batches WHERE company_id = ${companyId} AND qty_left > 0 AND expiry_on IS NOT NULL AND expiry_on <= ${soon}
      GROUP BY item_id`;
    const titles = new Map(rows.map((r) => [r.itemId, r.title]));
    for (const e of expiring) {
      want.set(`${e.item_id}:expiring`, {
        itemId: Number(e.item_id),
        kind: 'expiring',
        detail: { title: titles.get(Number(e.item_id)) ?? 'Item', qty: Number(e.qty), value: Math.round(Number(e.value)), expiryOn: new Date(e.first).toISOString().slice(0, 10) },
      });
    }
    const existing = await this.prisma.inventoryAlert.findMany({ where: { company_id: companyId } });
    const exBy = new Map(existing.map((a) => [`${a.item_id}:${a.kind}`, a]));
    const fire: Array<{ itemId: number; kind: Kind | 'back_in_stock'; detail: Record<string, unknown> }> = [];
    for (const [k, w] of want) {
      const a = exBy.get(k);
      if (!a) {
        await this.prisma.inventoryAlert.create({ data: { company_id: companyId, item_id: w.itemId, kind: w.kind, detail: w.detail as Prisma.InputJsonValue } });
        fire.push(w);
        continue;
      }
      const snoozed = a.state === 'snoozed' && a.snooze_until && a.snooze_until > now;
      const reopen = a.state === 'done';
      const due = now.getTime() - a.last_fired_at.getTime() > COOLDOWN_MS;
      await this.prisma.inventoryAlert.update({
        where: { id: a.id },
        data: {
          detail: w.detail as Prisma.InputJsonValue,
          ...(reopen || (a.state === 'snoozed' && !snoozed) ? { state: 'open', resolved_at: null, first_at: reopen ? now : a.first_at } : {}),
          ...((reopen || (!snoozed && due && a.state !== 'done')) && !snoozed ? { last_fired_at: now } : {}),
        },
      });
      if (!snoozed && (reopen || (due && a.state === 'open'))) fire.push(w);
    }
    // conditions that cleared → done; an `out` that cleared = back in stock
    for (const a of existing) {
      const k = `${a.item_id}:${a.kind}`;
      if (want.has(k) || a.state === 'done') continue;
      await this.prisma.inventoryAlert.update({ where: { id: a.id }, data: { state: 'done', resolved_at: now } });
      if (a.kind === 'out') fire.push({ itemId: a.item_id, kind: 'back_in_stock', detail: { ...(a.detail as Record<string, unknown>) } });
    }
    for (const f of fire) {
      const payload = { itemId: f.itemId, kind: f.kind, ...f.detail };
      if (settings.lowStockAlerts || f.kind === 'back_in_stock') this.ledger.emitPrivilegedPublic(companyId, 'inventory.alert', payload);
      this.ledger.webhookPublic(companyId, `inventory.${f.kind === 'expiring' ? 'expiring' : f.kind === 'oversold' ? 'out' : f.kind}`, payload);
      if (f.kind === 'back_in_stock' && settings.backInStockOffer && settings.backInStockTemplateId) {
        await this.notifyWaitlist(companyId, f.itemId, settings.backInStockTemplateId, String(f.detail.title ?? '')).catch((e) =>
          this.logger.warn(`waitlist ${companyId}/${f.itemId}: ${e instanceof Error ? e.message : e}`),
        );
      }
    }
    // reorder due: something runs out before a delivery could arrive
    const due = rows.filter((r) => r.counted && r.suggested > 0 && r.stockoutOn && new Date(r.stockoutOn).getTime() <= now.getTime() + r.leadTimeDays * 86_400_000);
    if (due.length && fire.some((f) => f.kind === 'low' || f.kind === 'out')) {
      this.ledger.webhookPublic(companyId, 'inventory.reorder_due', { items: due.slice(0, 50).map((r) => ({ itemId: r.itemId, title: r.title, stockoutOn: r.stockoutOn, suggested: r.suggested })) });
    }
  }

  /** Customers who asked for an item get the tenant's template ({{1}} = product). */
  private async notifyWaitlist(companyId: number, itemId: number, templateId: number, title: string) {
    const waiting = await this.prisma.stockWaitlist.findMany({ where: { company_id: companyId, item_id: itemId, notified_at: null }, take: 200 });
    if (!waiting.length) return;
    const { InboxService } = require('../inbox/inbox.service');
    const inbox = this.moduleRef.get(InboxService, { strict: false }) as {
      sendMessage(c: number, conv: number, dto: { type: string; templateId: number; variables: Record<string, string> }): Promise<unknown>;
    } | null;
    if (!inbox) return;
    for (const w of waiting) {
      const conv = await this.prisma.conversation.findFirst({
        where: { company_id: w.company_id, contact_id: w.contact_id, channel: 'whatsapp', deleted_at: null },
        orderBy: { last_message_at: 'desc' },
        select: { id: true },
      });
      if (!conv) continue;
      try {
        await inbox.sendMessage(companyId, conv.id, { type: 'template', templateId, variables: { '1': title.slice(0, 60) } });
        await this.prisma.stockWaitlist.update({ where: { id: w.id }, data: { notified_at: new Date() } });
      } catch (e) {
        this.logger.warn(`waitlist send ${w.id}: ${e instanceof Error ? e.message : e}`);
      }
    }
  }

  async listAlerts(companyId: number, state: 'open' | 'snoozed' | 'done' | 'all' = 'open') {
    const now = new Date();
    const rows = await this.prisma.inventoryAlert.findMany({
      where: {
        company_id: companyId,
        ...(state === 'all' ? {} : state === 'open' ? { OR: [{ state: 'open' }, { state: 'snoozed', snooze_until: { lte: now } }] } : { state }),
      },
      orderBy: [{ last_fired_at: 'desc' }],
      take: 500,
    });
    const order: Record<string, number> = { oversold: 0, out: 1, low: 2, expiring: 3 };
    const counts = await this.prisma.inventoryAlert.groupBy({ by: ['kind'], where: { company_id: companyId, state: 'open' }, _count: { _all: true } });
    return {
      counts: Object.fromEntries(counts.map((c) => [c.kind, c._count._all])),
      rows: rows
        .map((a) => ({ id: a.id, itemId: a.item_id, kind: a.kind, state: a.state, detail: a.detail, firstAt: a.first_at, lastFiredAt: a.last_fired_at, snoozeUntil: a.snooze_until, resolvedAt: a.resolved_at }))
        .sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9)),
    };
  }

  async setAlertState(companyId: number, id: number, action: 'snooze' | 'done' | 'open', days = 7) {
    const a = await this.prisma.inventoryAlert.findFirst({ where: { id, company_id: companyId } });
    if (!a) return null;
    return this.prisma.inventoryAlert.update({
      where: { id },
      data:
        action === 'snooze'
          ? { state: 'snoozed', snooze_until: new Date(Date.now() + Math.min(90, Math.max(1, days)) * 86_400_000) }
          : action === 'done'
            ? { state: 'done', resolved_at: new Date() }
            : { state: 'open', snooze_until: null, resolved_at: null },
    });
  }

  // ── nightly snapshot ─────────────────────────────────────────────────────

  async snapshot(companyId: number): Promise<void> {
    const day = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { company_id: companyId },
      select: { item_id: true, location_id: true, available: true, committed: true, item: { select: { avg_cost: true, counted_at: true, is_bundle: true } } },
    });
    const batches = await this.prisma.inventoryBatch.findMany({ where: { company_id: companyId, qty_left: { gt: 0 } }, select: { item_id: true, location_id: true, qty_left: true, unit_cost: true } });
    const bBy = new Map<string, Array<{ qtyLeft: number; unitCost: number }>>();
    for (const b of batches) {
      const k = `${b.item_id}:${b.location_id}`;
      const a = bBy.get(k) ?? [];
      a.push({ qtyLeft: b.qty_left, unitCost: Number(b.unit_cost) });
      bBy.set(k, a);
    }
    const data = levels
      .filter((l) => !l.item.is_bundle)
      .map((l) => {
        const k = `${l.item_id}:${l.location_id}`;
        const qty = l.available;
        const v = bBy.has(k) ? valuation(bBy.get(k)!) : Math.max(0, qty) * Number(l.item.avg_cost ?? 0);
        return { company_id: companyId, day, item_id: l.item_id, location_id: l.location_id, qty, held: Math.max(0, l.committed), value: Math.round(v * 100) / 100 };
      });
    for (let i = 0; i < data.length; i += 1000) await this.prisma.inventoryDailySnapshot.createMany({ data: data.slice(i, i + 1000), skipDuplicates: true });
  }

  // ── auto-drafted purchase orders ─────────────────────────────────────────

  /**
   * Weekly (Monday), or any day something runs out before a delivery could
   * arrive: one DRAFT purchase order per default supplier with the planner's
   * quantities. Never sent automatically; owners/admins get a notice.
   */
  async autoDraft(companyId: number): Promise<number> {
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { inventory_settings: true } });
    const settings = resolveInventorySettings(company?.inventory_settings);
    if (!settings.autoDraftPOs) return 0;
    const { rows } = await this.planner.plan(companyId);
    const now = Date.now();
    const candidates = rows.filter((r) => r.counted && r.suggested > 0 && r.supplierId);
    const urgent = candidates.some((r) => r.stockoutOn && new Date(r.stockoutOn).getTime() <= now + r.leadTimeDays * 86_400_000);
    if (!urgent && new Date().getUTCDay() !== 1) return 0;
    const loc = await this.prisma.inventoryLocation.findFirst({ where: { company_id: companyId, is_active: true }, orderBy: [{ is_default: 'desc' }, { id: 'asc' }] });
    if (!loc) return 0;
    const bySup = new Map<number, typeof candidates>();
    for (const r of candidates) bySup.set(r.supplierId!, [...(bySup.get(r.supplierId!) ?? []), r]);
    let made = 0;
    for (const [supplierId, list] of bySup) {
      // one open auto-draft per supplier — don't stack drafts
      const open = await this.prisma.purchaseOrder.findFirst({ where: { company_id: companyId, supplier_id: supplierId, status: 'draft', auto_drafted: true }, select: { id: true } });
      if (open) continue;
      const po = await this.ops.createPO(
        companyId,
        {
          supplierId,
          locationId: loc.id,
          autoDrafted: true,
          notes: 'Drafted by the reorder planner — check the quantities and send it when ready.',
          lines: list.slice(0, 200).map((r) => ({ itemId: r.itemId, qty: r.suggested, unitCost: r.unitCost })),
        },
        null,
      );
      made++;
      this.ledger.emitPrivilegedPublic(companyId, 'inventory.alert', { kind: 'po_drafted', poId: po.id, number: po.number, supplier: po.supplier?.name ?? null, lines: list.length });
    }
    return made;
  }

  // ── summary for the dashboard / bell / Growth ────────────────────────────

  async summary(companyId: number) {
    const [{ rows }, counts, latePOs, stale] = await Promise.all([
      this.planner.plan(companyId),
      this.prisma.inventoryAlert.groupBy({ by: ['kind'], where: { company_id: companyId, state: 'open' }, _count: { _all: true } }),
      this.prisma.purchaseOrder.count({ where: { company_id: companyId, status: { in: ['sent', 'partial'] }, expected_at: { lt: new Date(Date.now() - 86_400_000) } } }),
      this.prisma.inventoryHold.count({ where: { company_id: companyId, released_at: null, created_at: { lt: new Date(Date.now() - 7 * 86_400_000) } } }),
    ]);
    const c = Object.fromEntries(counts.map((x) => [x.kind, x._count._all])) as Record<string, number>;
    const counted = rows.filter((r) => r.counted);
    const runOut = counted
      .filter((r) => r.soldPerDay > 0 && r.stockoutOn && new Date(r.stockoutOn).getTime() <= Date.now() + r.leadTimeDays * 86_400_000)
      .sort((a, b) => b.soldPerDay - a.soldPerDay)
      .slice(0, 5)
      .map((r) => ({ itemId: r.itemId, title: r.title, stockoutOn: r.stockoutOn, soldPerDay: r.soldPerDay, leadTimeDays: r.leadTimeDays }));
    return {
      counted: counted.length,
      notCounted: rows.length - counted.length,
      oversold: c.oversold ?? 0,
      out: c.out ?? 0,
      low: c.low ?? 0,
      expiring: c.expiring ?? 0,
      latePOs,
      staleHolds: stale,
      runOutBeforeDelivery: runOut,
    };
  }
}
