import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../common/services/cache.service';
import { AttendanceService } from '../attendance/attendance.service';
import { orderCogs } from '../../common/utils/order-cogs';
import {
  dayBounds,
  monthDays,
  returnedGids,
  returnsReceived,
  shippedGids,
  shippedSales,
  tzOffsetOf,
} from '../../common/utils/sales-by-ship';
import { afterDiscountSql, discountsSql } from '../../common/utils/sales';
import { COURIER_DISPLAY_NAME } from '../couriers/couriers.constants';
import {
  adTax,
  applyPerOrderCosts,
  buildPnl,
  change,
  PnlInputs,
  PnlSettings,
  prevMonth,
  resolvePnlSettings,
} from './pnl-math';
import { costFingerprint, payrollFingerprint, Sql } from './pnl-fingerprint';
import { PnlMemo } from './pnl-memo';

const n = (v: unknown) => Number(v ?? 0) || 0;
const r2 = (x: number) => Math.round(x * 100) / 100;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * "This order has no booked parcel" as a join (then `s.id IS NULL`). One row per
 * order at most: shipments is unique on (company_id, shopify_order_gid). The
 * NOT EXISTS form made MariaDB build the whole shipments list first (1.5-2 s).
 */
const NO_PARCEL_JOIN = `LEFT JOIN shipments s ON s.company_id = o.company_id
            AND s.shopify_order_gid = o.shopify_order_gid AND s.booked_at IS NOT NULL`;

export interface PnlQuery {
  month?: string;
  from?: string;
  to?: string;
  storeId?: number | null;
  compare?: 'prev' | 'none';
  /** 'with_unfulfilled' = also count orders placed in the period that aren't shipped yet (projection). */
  mode?: 'shipped' | 'with_unfulfilled';
}

interface Period {
  label: string;
  /** Tenant-local days, inclusive. */
  fromDay: string;
  toDay: string;
  from: Date;
  to: Date;
  /** Set when the period is exactly one calendar month (payroll + recurring are monthly). */
  month: string | null;
}

/**
 * Profit & loss read model. Gathers each line's number from where CodesApp
 * already keeps it; ALL arithmetic is in pnl-math.ts. Owner/admin only (the
 * controller), see "saved figures" below for what is kept and for how long.
 */
@Injectable()
export class PnlService {
  private readonly logger = new Logger(PnlService.name);

  constructor(
    private readonly prisma: PrismaService,
    cache: CacheService,
    private readonly attendance: AttendanceService,
  ) {
    this.memo = new PnlMemo(cache);
  }

  // ── saved figures ────────────────────────────────────────────────────────
  // Only the slow parts are saved: sales + product cost, payroll, the "not
  // shipped" note. Ad spend, courier statements, PayFast, expenses and settings
  // are read live on every load, so a change there shows at once and costs
  // nothing else. Cost and payroll keys carry a fingerprint (pnl-fingerprint.ts).
  private readonly memo: PnlMemo;

  private saved<T>(companyId: number, key: string, ttl: number, fn: () => Promise<T>): Promise<T> {
    return this.memo.get(`pnl:${companyId}:${key}`, ttl, fn);
  }

  /** A period that can still get orders is kept 5 minutes, a finished one an hour. */
  private ttl(p: Period): number {
    return p.to.getTime() > Date.now() ? 300 : 3600;
  }

  private async fingerprint(q: Sql): Promise<string> {
    const rows = await this.prisma.$queryRawUnsafe<Array<{ f: string }>>(q.sql, ...q.args);
    return String(rows[0]?.f ?? '');
  }

  // ── tenant basics ────────────────────────────────────────────────────────
  async tenant(companyId: number): Promise<{ tz: string | null; off: number; currency: string; settings: PnlSettings }> {
    const [c, currency] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true, pnl_settings: true } }),
      this.saved(companyId, 'currency', 3600, async () => {
        const rows = await this.prisma.$queryRawUnsafe<Array<{ c: string | null }>>(
          `SELECT currency c FROM shopify_orders WHERE company_id = ? AND currency IS NOT NULL
            GROUP BY currency ORDER BY COUNT(*) DESC LIMIT 1`,
          companyId,
        );
        return rows[0]?.c ?? 'PKR';
      }),
    ]);
    return {
      tz: c?.timezone ?? null,
      off: tzOffsetOf(c?.timezone).min,
      currency,
      settings: resolvePnlSettings(c?.pnl_settings),
    };
  }

  /** Current month on the tenant clock. */
  currentMonth(offMin: number): string {
    return new Date(Date.now() + offMin * 60000).toISOString().slice(0, 7);
  }

  private period(q: PnlQuery, offMin: number): Period {
    if (q.from && q.to && DAY_RE.test(q.from) && DAY_RE.test(q.to)) {
      const [a, b] = q.from <= q.to ? [q.from, q.to] : [q.to, q.from];
      const md = monthDays(a.slice(0, 7));
      const month = md.from === a && md.to === b ? a.slice(0, 7) : null;
      return { label: `${a} – ${b}`, fromDay: a, toDay: b, ...dayBounds(a, b, offMin), month };
    }
    const m = q.month && MONTH_RE.test(q.month) ? q.month : this.currentMonth(offMin);
    if (q.month && !MONTH_RE.test(q.month)) throw new BadRequestException('month must be YYYY-MM');
    const d = monthDays(m);
    return { label: m, fromDay: d.from, toDay: d.to, ...dayBounds(d.from, d.to, offMin), month: m };
  }

  private previousPeriod(p: Period, offMin: number): Period {
    if (p.month) {
      const m = prevMonth(p.month);
      const d = monthDays(m);
      return { label: m, fromDay: d.from, toDay: d.to, ...dayBounds(d.from, d.to, offMin), month: m };
    }
    const days = Math.round((p.to.getTime() - p.from.getTime()) / 86_400_000);
    const toDay = new Date(Date.parse(`${p.fromDay}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const fromDay = new Date(Date.parse(`${toDay}T00:00:00Z`) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    return { label: `${fromDay} – ${toDay}`, fromDay, toDay, ...dayBounds(fromDay, toDay, offMin), month: null };
  }

  // ── line sources ─────────────────────────────────────────────────────────
  private async cogsOf(companyId: number, gids: string[]): Promise<{ cogs: number; units: number; noCost: number }> {
    const m = await orderCogs(this.prisma, companyId, [...new Set(gids)]);
    let cogs = 0, units = 0, noCost = 0;
    for (const v of m.values()) { cogs += v.cogs; units += v.units; noCost += v.noCost; }
    return { cogs: r2(cogs), units, noCost };
  }

  private accountScope(store?: number | null): string {
    return store ? ' AND account_id IN (SELECT id FROM ad_accounts WHERE company_id = ? AND store_id = ?)' : '';
  }

  private async adSpend(companyId: number, p: Period, store?: number | null): Promise<Record<string, number>> {
    const rows = await this.prisma.$queryRawUnsafe<Array<{ p: string; s: unknown }>>(
      `SELECT platform p, SUM(spend_base) s FROM ad_insights_daily
        WHERE company_id = ? AND date BETWEEN ? AND ?${this.accountScope(store)}
        GROUP BY platform`,
      companyId, p.fromDay, p.toDay, ...(store ? [companyId, store] : []),
    );
    const out: Record<string, number> = {};
    for (const r of rows) if (n(r.s) > 0) out[r.p] = r2(n(r.s));
    return out;
  }

  /** Courier statements RECEIVED in the period (= Courier payments' total), per courier. */
  private async courierStatements(companyId: number, p: Period, store?: number | null) {
    const rows = await this.prisma.$queryRawUnsafe<Array<{ c: string; k: unknown; cod: unknown; ded: unknown; net: unknown }>>(
      `SELECT courier_type c, COUNT(*) k, SUM(COALESCE(cod_collected,0)) cod, SUM(COALESCE(deductions,0)) ded,
              SUM(COALESCE(net_payable,0)) net
         FROM courier_invoices
        WHERE company_id = ? AND is_rollup = 0 AND status = 'applied' AND created_at >= ? AND created_at < ?${store ? ' AND shopify_store_id = ?' : ''}
        GROUP BY courier_type ORDER BY ded DESC`,
      companyId, p.from, p.to, ...(store ? [store] : []),
    );
    return rows.map((r) => ({
      courier: r.c,
      name: COURIER_DISPLAY_NAME[r.c as keyof typeof COURIER_DISPLAY_NAME] ?? r.c,
      statements: n(r.k),
      cod: r2(n(r.cod)),
      charges: r2(n(r.ded)),
      paid: r2(n(r.net)),
    }));
  }

  private async payfast(companyId: number, p: Period) {
    const rows = await this.prisma.$queryRawUnsafe<Array<{ k: unknown; g: unknown; f: unknown; w: unknown; r: unknown }>>(
      `SELECT COUNT(*) k, SUM(gross) g, SUM(fees) f, SUM(wht_st) w, SUM(received) r FROM payment_settlements
        WHERE company_id = ? AND period_end >= ? AND period_end < ?`,
      companyId, p.from, p.to,
    );
    const r = rows[0];
    return { payouts: n(r?.k), gross: r2(n(r?.g)), fees: r2(n(r?.f)), tax: r2(n(r?.w)), received: r2(n(r?.r)) };
  }

  /** Payroll for a calendar month: approved run snapshot, else the live draft. */
  private async payroll(companyId: number, p: Period): Promise<{ amount: number; approved: boolean; people: number }> {
    const month = p.month;
    if (!month) return { amount: 0, approved: false, people: 0 };
    try {
      const f = await this.fingerprint(payrollFingerprint(companyId, month, p.fromDay, p.toDay));
      return await this.saved(companyId, `payroll:${month}:${f}`, this.ttl(p), async () => {
        const run = await this.attendance.payroll(companyId, month);
        return {
          amount: r2(n(run.totals.net)),
          approved: !!run.run && run.run.status !== 'draft',
          people: run.totals.people,
        };
      });
    } catch (e) {
      this.logger.warn(`pnl payroll ${companyId} ${month}: ${e instanceof Error ? e.message : e}`);
      return { amount: 0, approved: false, people: 0 };
    }
  }

  private async expensesBy(companyId: number, p: Period, field: 'incurred_on' | 'paid_on') {
    const rows = await this.prisma.$queryRawUnsafe<Array<{ id: number; name: string; s: unknown; k: unknown }>>(
      `SELECT c.id, c.name, SUM(e.amount) s, COUNT(*) k FROM expenses e JOIN expense_categories c ON c.id = e.category_id
        WHERE e.company_id = ? AND e.deleted_at IS NULL AND e.${field} BETWEEN ? AND ?
        GROUP BY c.id, c.name ORDER BY s DESC`,
      companyId, p.fromDay, p.toDay,
    );
    const out: Record<string, number> = {};
    const list: Array<{ id: number; name: string; amount: number }> = [];
    let count = 0;
    for (const r of rows) {
      const amount = r2(n(r.s));
      out[r.name] = r2((out[r.name] ?? 0) + amount);
      list.push({ id: Number(r.id), name: r.name, amount });
      count += n(r.k);
    }
    return { byCategory: out, list, count };
  }

  /** Names of the per-order categories (a month with no bills still needs the label). */
  private async perOrderNames(companyId: number, s: PnlSettings): Promise<Record<number, string>> {
    const ids = s.perOrderCosts.map((c) => c.categoryId);
    if (!ids.length) return {};
    const rows = await this.prisma.expenseCategory.findMany({ where: { company_id: companyId, id: { in: ids } }, select: { id: true, name: true } });
    return Object.fromEntries(rows.map((r) => [r.id, r.name]));
  }

  /** Orders placed in the period that are not sales on the ship basis (info note). */
  private async notShipped(companyId: number, p: Period, store?: number | null) {
    const rows = await this.prisma.$queryRawUnsafe<Array<{ c: number; k: unknown; v: unknown }>>(
      `SELECT (o.cancelled_at IS NOT NULL) c, COUNT(*) k, SUM(${afterDiscountSql('o')}) v
         FROM shopify_orders o ${NO_PARCEL_JOIN}
        WHERE o.company_id = ? AND o.created_at >= ? AND o.created_at < ?${store ? ' AND o.shopify_store_id = ?' : ''}
          AND s.id IS NULL
        GROUP BY c`,
      companyId, p.from, p.to, ...(store ? [store] : []),
    );
    const pick = (c: number) => rows.find((r) => Number(r.c) === c);
    return {
      unfulfilled: { orders: n(pick(0)?.k), value: r2(n(pick(0)?.v)) },
      cancelledBeforeShipping: { orders: n(pick(1)?.k), value: r2(n(pick(1)?.v)) },
    };
  }

  /** Unfulfilled orders = the same set as notShipped().unfulfilled, with discounts + gids (COGS). */
  private unfulfilledWhere(store?: number | null): string {
    return `o.company_id = ? AND o.created_at >= ? AND o.created_at < ?${store ? ' AND o.shopify_store_id = ?' : ''}
          AND o.cancelled_at IS NULL AND s.id IS NULL`;
  }

  private async unfulfilledOrders(companyId: number, p: Period, store: number | null) {
    const args = [companyId, p.from, p.to, ...(store ? [store] : [])];
    const [agg, gids] = await Promise.all([
      this.prisma.$queryRawUnsafe<Array<{ k: unknown; v: unknown; d: unknown }>>(
        `SELECT COUNT(*) k, SUM(${afterDiscountSql('o')}) v, SUM(${discountsSql('o')}) d FROM shopify_orders o ${NO_PARCEL_JOIN} WHERE ${this.unfulfilledWhere(store)}`,
        ...args,
      ),
      this.prisma.$queryRawUnsafe<Array<{ g: string }>>(
        `SELECT o.shopify_order_gid g FROM shopify_orders o ${NO_PARCEL_JOIN} WHERE ${this.unfulfilledWhere(store)}`,
        ...args,
      ),
    ]);
    const c = await this.cogsOf(companyId, gids.map((r) => r.g));
    return { orders: n(agg[0]?.k), net: r2(n(agg[0]?.v)), discounts: r2(n(agg[0]?.d)), cogs: c.cogs, noCost: c.noCost };
  }

  // ── the statement ────────────────────────────────────────────────────────
  /** Sales, returns and product cost of a period: the slow part, saved. */
  private salesPart(companyId: number, p: Period, store: number | null, costF: string) {
    return this.saved(companyId, `sales:${p.fromDay}:${p.toDay}:${store ?? 0}:${costF}`, this.ttl(p), async () => {
      const [ship, ret, shipG, retG] = await Promise.all([
        shippedSales(this.prisma, companyId, p.from, p.to, store),
        returnsReceived(this.prisma, companyId, p.from, p.to, store),
        shippedGids(this.prisma, companyId, p.from, p.to, store),
        returnedGids(this.prisma, companyId, p.from, p.to, store),
      ]);
      const [cs, cr] = await Promise.all([this.cogsOf(companyId, shipG), this.cogsOf(companyId, retG)]);
      return { ship, ret, cs, cr };
    });
  }

  private async profitInputs(companyId: number, p: Period, store: number | null, settings: PnlSettings, costF: string, withUnfulfilled = false) {
    const [{ ship, ret, cs, cr }, uf, ads, statements, fees, payroll, exp, names] = await Promise.all([
      this.salesPart(companyId, p, store, costF),
      withUnfulfilled
        ? this.saved(companyId, `unfulfilled:${p.fromDay}:${p.toDay}:${store ?? 0}:${costF}`, this.ttl(p), () => this.unfulfilledOrders(companyId, p, store))
        : null,
      this.adSpend(companyId, p, store),
      this.courierStatements(companyId, p, store),
      this.payfast(companyId, p),
      this.payroll(companyId, p),
      this.expensesBy(companyId, p, 'incurred_on'),
      this.perOrderNames(companyId, settings),
    ]);
    // Per-order categories (e.g. Packaging) = rate × shipped parcels; a custom range uses its first month's rate.
    const opex = applyPerOrderCosts(exp.list, ship.orders, settings, p.month ?? p.fromDay.slice(0, 7), names);
    const inputs: PnlInputs = {
      shippedNet: r2(ship.net),
      discounts: r2(ship.discounts),
      shippedOrders: ship.orders,
      returnsReceived: r2(ret.value),
      returnsParcels: ret.parcels,
      cogsShipped: cs.cogs,
      cogsReturned: cr.cogs,
      unitsNoCost: cs.noCost + (uf?.noCost ?? 0),
      adSpend: ads,
      delivery: r2(statements.reduce((a, s) => a + s.charges, 0)),
      deliveryStatements: statements.reduce((a, s) => a + s.statements, 0),
      paymentFees: r2(fees.fees + fees.tax),
      payroll: payroll.amount,
      payrollApproved: payroll.approved,
      expenses: opex.byCategory,
      unfulfilled: uf ? { orders: uf.orders, net: uf.net, discounts: uf.discounts, cogs: uf.cogs } : null,
    };
    return { inputs, extras: { units: cs.units, statements, payfast: fees, payrollPeople: payroll.people, expenseCount: exp.count, perOrder: opex.perOrder } };
  }

  async report(companyId: number, q: PnlQuery) {
    const t = await this.tenant(companyId);
    const p = this.period(q, t.off);
    const store = q.storeId ?? null;
    const current = p.month === this.currentMonth(t.off);
    const withU = q.mode === 'with_unfulfilled';
    const costF = await this.fingerprint(costFingerprint(companyId));
    const pp = q.compare === 'none' ? null : this.previousPeriod(p, t.off);
    const [cur, prev, notShipped, costs] = await Promise.all([
      this.profitInputs(companyId, p, store, t.settings, costF, withU),
      pp ? this.profitInputs(companyId, pp, store, t.settings, costF, withU) : null,
      this.saved(companyId, `notShipped:${p.fromDay}:${p.toDay}:${store ?? 0}`, this.ttl(p), () => this.notShipped(companyId, p, store)),
      this.costsToCheck(companyId, costF),
    ]);
    const stmt = buildPnl(cur.inputs, t.settings);
    const previous = pp && prev ? { label: pp.label, statement: buildPnl(prev.inputs, t.settings) } : null;
    const prevBy = new Map(previous?.statement.lines.map((l) => [l.key, l.amount]) ?? []);
    return {
      period: { label: p.label, from: p.fromDay, to: p.toDay, month: p.month, current },
      mode: withU ? 'with_unfulfilled' : 'shipped',
      currency: t.currency,
      settings: t.settings,
      statement: {
        ...stmt,
        lines: stmt.lines.map((l) => ({
          ...l,
          previous: previous ? prevBy.get(l.key) ?? 0 : null,
          change: previous ? change(prevBy.get(l.key) ?? 0, l.amount) : null,
        })),
      },
      previous: previous ? { label: previous.label, netProfit: previous.statement.netProfit, netSales: previous.statement.netSales } : null,
      perOrder: cur.extras.perOrder,
      counts: {
        shippedOrders: cur.inputs.shippedOrders,
        unfulfilledOrders: cur.inputs.unfulfilled?.orders ?? 0,
        returnsParcels: cur.inputs.returnsParcels,
        units: cur.extras.units,
        deliveryStatements: cur.inputs.deliveryStatements,
        payfastPayouts: cur.extras.payfast.payouts,
        payrollPeople: cur.extras.payrollPeople,
        expenses: cur.extras.expenseCount,
      },
      coverage: {
        unitsNoCost: cur.inputs.unitsNoCost,
        payrollApproved: cur.inputs.payrollApproved,
        payrollMonthly: !!p.month,
        noExpenses: cur.extras.expenseCount === 0,
        notShipped,
        costsToCheck: { high: costs.high, missing: costs.missing },
      },
    };
  }

  /** Cash view: money that reached the bank and money that left it. */
  async cash(companyId: number, q: PnlQuery) {
    const t = await this.tenant(companyId);
    const p = this.period(q, t.off);
    const store = q.storeId ?? null;
    const [statements, pf, ads, exp] = await Promise.all([
      this.courierStatements(companyId, p, store),
      this.payfast(companyId, p),
      this.adSpend(companyId, p, store),
      this.expensesBy(companyId, p, 'paid_on'),
    ]);
    // Payroll counts in the cash view when its run was marked paid inside the period.
    const runs = await this.prisma.payrollRun.findMany({
      where: { company_id: companyId, paid_at: { gte: p.from, lt: p.to } },
      select: { month: true },
    });
    let payroll = 0;
    for (const r of runs) payroll += (await this.payroll(companyId, this.period({ month: r.month }, t.off))).amount;
    const courierIn = r2(statements.reduce((a, s) => a + s.paid, 0));
    const adTotal = r2(Object.values(ads).reduce((a, b) => a + b, 0));
    const taxBy = adTax(ads, t.settings);
    const taxTotal = r2(Object.values(taxBy).reduce((a, b) => a + b, 0));
    const expTotal = r2(Object.values(exp.byCategory).reduce((a, b) => a + b, 0));
    const moneyIn = r2(courierIn + pf.received);
    const moneyOut = r2(adTotal + taxTotal + payroll + expTotal);
    return {
      period: { label: p.label, from: p.fromDay, to: p.toDay, month: p.month },
      currency: t.currency,
      in: {
        courier: {
          cod: r2(statements.reduce((a, s) => a + s.cod, 0)),
          charges: r2(statements.reduce((a, s) => a + s.charges, 0)),
          paid: courierIn,
          statements: statements.reduce((a, s) => a + s.statements, 0),
        },
        payfast: pf,
        total: moneyIn,
      },
      out: { adSpend: adTotal, adSpendBy: ads, adTax: taxTotal, payroll: r2(payroll), payrollRuns: runs.map((r) => r.month), expenses: expTotal, expensesBy: exp.byCategory, total: moneyOut },
      net: r2(moneyIn - moneyOut),
      couriers: statements,
    };
  }

  /** Last `count` calendar months (oldest first) for the month-by-month table. */
  async months(companyId: number, count: number, storeId: number | null) {
    const t = await this.tenant(companyId);
    const last = this.currentMonth(t.off);
    let m = last;
    const list: string[] = [];
    for (let i = 0; i < Math.min(Math.max(count, 1), 12); i++) { list.unshift(m); m = prevMonth(m); }
    const costF = await this.fingerprint(costFingerprint(companyId));
    const one = async (month: string) => {
      const { inputs } = await this.profitInputs(companyId, this.period({ month }, t.off), storeId, t.settings, costF);
      const s = buildPnl(inputs, t.settings);
      const line = (k: string) => s.lines.find((l) => l.key === k)?.amount ?? 0;
      return {
        month, netSales: s.netSales, grossProfit: s.grossProfit, adSpend: line('ad_spend'), adTax: line('ad_tax'),
        delivery: line('delivery'), payroll: line('payroll'), expenses: line('expenses'), netProfit: s.netProfit,
        margin: s.margins.net, current: month === last,
      };
    };
    // Two months at a time: quick enough, and it leaves database connections for everyone else.
    const out: Awaited<ReturnType<typeof one>>[] = [];
    for (let i = 0; i < list.length; i += 2) out.push(...(await Promise.all(list.slice(i, i + 2).map(one))));
    return { currency: t.currency, months: out };
  }

  /** Listings whose cost is > 30% of price or unknown — wrong costs change the profit. */
  async costsToCheck(companyId: number, costF?: string) {
    const f = costF ?? (await this.fingerprint(costFingerprint(companyId)));
    return this.saved(companyId, `costs:${f}`, 600, async () => {
      const cost = 'COALESCE(it.avg_cost, v.cost_price, v.shopify_unit_cost)';
      const [agg, top] = await Promise.all([
        this.prisma.$queryRawUnsafe<Array<{ total: unknown; high: unknown; missing: unknown }>>(
          `SELECT COUNT(*) total, SUM(${cost} > 0.30 * v.price) high, SUM(${cost} IS NULL) missing
             FROM inventory_variants v LEFT JOIN inventory_items it ON it.id = v.item_id
            WHERE v.company_id = ? AND v.price > 0 AND COALESCE(v.is_bundle, 0) = 0`,
          companyId,
        ),
        this.prisma.$queryRawUnsafe<Array<{ id: number; title: string | null; vt: string | null; price: unknown; cost: unknown }>>(
          `SELECT v.id, p.title, v.variant_title vt, v.price, ${cost} cost
             FROM inventory_variants v
             JOIN inventory_products p ON p.id = v.product_id
             LEFT JOIN inventory_items it ON it.id = v.item_id
            WHERE v.company_id = ? AND v.price > 0 AND COALESCE(v.is_bundle, 0) = 0 AND ${cost} > 0.30 * v.price
            ORDER BY ${cost} / v.price DESC LIMIT 10`,
          companyId,
        ),
      ]);
      return {
        total: n(agg[0]?.total),
        high: n(agg[0]?.high),
        missing: n(agg[0]?.missing),
        items: top.map((r) => ({
          variantId: r.id,
          name: [r.title, r.vt && !/default title/i.test(r.vt) ? r.vt : null].filter(Boolean).join(' · ') || 'Product',
          price: r2(n(r.price)),
          cost: r2(n(r.cost)),
          pct: n(r.price) > 0 ? Math.round((n(r.cost) / n(r.price)) * 1000) / 10 : null,
        })),
      };
    });
  }

  // ── drill-downs ──────────────────────────────────────────────────────────
  async line(companyId: number, key: string, q: PnlQuery) {
    const t = await this.tenant(companyId);
    const p = this.period(q, t.off);
    const store = q.storeId ?? null;
    switch (key) {
      case 'ad_spend':
      case 'ad_tax': {
        const rows = await this.prisma.$queryRawUnsafe<Array<{ platform: string; campaign_id: string; s: unknown; name: string | null }>>(
          `SELECT i.platform, i.campaign_id, SUM(i.spend_base) s,
                  (SELECT e.name FROM ad_entities e WHERE e.company_id = i.company_id AND e.level = 'campaign'
                     AND e.external_id = i.campaign_id LIMIT 1) name
             FROM ad_insights_daily i
            WHERE i.company_id = ? AND i.date BETWEEN ? AND ?${store ? ' AND i.account_id IN (SELECT id FROM ad_accounts WHERE company_id = ? AND store_id = ?)' : ''}
            GROUP BY i.platform, i.campaign_id HAVING s > 0 ORDER BY s DESC LIMIT 100`,
          companyId, p.fromDay, p.toDay, ...(store ? [companyId, store] : []),
        );
        return {
          key,
          rates: t.settings.adTax,
          rows: rows.map((r) => {
            const spend = r2(n(r.s));
            const rate = t.settings.adTax.enabled ? (t.settings.adTax.rates as Record<string, number>)[r.platform] ?? 0 : 0;
            return { platform: r.platform, campaign: r.name ?? r.campaign_id, spend, tax: r2((spend * rate) / 100) };
          }),
        };
      }
      case 'delivery': {
        const rows = await this.prisma.courierInvoice.findMany({
          where: { company_id: companyId, is_rollup: false, status: 'applied', created_at: { gte: p.from, lt: p.to }, ...(store ? { shopify_store_id: store } : {}) },
          select: { id: true, courier_type: true, invoice_number: true, report_date: true, created_at: true, cod_collected: true, deductions: true, net_payable: true },
          orderBy: { created_at: 'desc' },
        });
        return {
          key,
          rows: rows.map((r) => ({
            id: r.id,
            courier: COURIER_DISPLAY_NAME[r.courier_type as keyof typeof COURIER_DISPLAY_NAME] ?? r.courier_type,
            number: r.invoice_number,
            date: (r.report_date ?? r.created_at).toISOString(),
            cod: n(r.cod_collected),
            charges: n(r.deductions),
            paid: n(r.net_payable),
          })),
        };
      }
      case 'payment_fees': {
        const rows = await this.prisma.paymentSettlement.findMany({
          where: { company_id: companyId, period_end: { gte: p.from, lt: p.to } },
          select: { id: true, gateway: true, period_start: true, period_end: true, gross: true, fees: true, wht_st: true, received: true },
          orderBy: { period_end: 'desc' },
        });
        return { key, rows: rows.map((r) => ({ ...r, gross: n(r.gross), fees: n(r.fees), wht_st: n(r.wht_st), received: n(r.received) })) };
      }
      case 'payroll': {
        if (!p.month) return { key, rows: [] };
        const pr = await this.attendance.payroll(companyId, p.month);
        return {
          key,
          approved: !!pr.run && pr.run.status !== 'draft',
          rows: pr.rows.map((r) => ({ name: r.name, gross: r.gross, deductions: r.deductions, net: r.netPayable })),
        };
      }
      case 'expenses': {
        const rows = await this.prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
          `SELECT e.id, c.name category, e.amount, e.incurred_on, e.paid_on, e.vendor, e.note
             FROM expenses e JOIN expense_categories c ON c.id = e.category_id
            WHERE e.company_id = ? AND e.deleted_at IS NULL AND e.incurred_on BETWEEN ? AND ?
            ORDER BY e.incurred_on DESC, e.id DESC LIMIT 500`,
          companyId, p.fromDay, p.toDay,
        );
        const ship = await shippedSales(this.prisma, companyId, p.from, p.to, store);
        const names = await this.perOrderNames(companyId, t.settings);
        const { perOrder } = applyPerOrderCosts([], ship.orders, t.settings, p.month ?? p.fromDay.slice(0, 7), names);
        return { key, perOrder, rows: rows.map((r) => ({ ...r, amount: n(r.amount) })) };
      }
      case 'returns': {
        const rows = await this.prisma.$queryRawUnsafe<Array<{ name: string | null; courier_type: string; received_at: Date; v: unknown }>>(
          `SELECT o.order_name name, s.courier_type, s.received_at, o.total_price v
             FROM shipments s LEFT JOIN shopify_orders o ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
            WHERE s.company_id = ? AND s.received_at >= ? AND s.received_at < ?${store ? ' AND s.shopify_store_id = ?' : ''}
            ORDER BY s.received_at DESC LIMIT 1000`,
          companyId, p.from, p.to, ...(store ? [store] : []),
        );
        return {
          key,
          rows: rows.map((r) => ({
            order: r.name,
            courier: COURIER_DISPLAY_NAME[r.courier_type as keyof typeof COURIER_DISPLAY_NAME] ?? r.courier_type,
            receivedAt: r.received_at,
            value: n(r.v),
          })),
        };
      }
      case 'unfulfilled_gross': {
        const rows = await this.prisma.$queryRawUnsafe<Array<{ name: string | null; created_at: Date; v: unknown; d: unknown }>>(
          `SELECT o.order_name name, o.created_at, ${afterDiscountSql('o')} v, ${discountsSql('o')} d
             FROM shopify_orders o ${NO_PARCEL_JOIN} WHERE ${this.unfulfilledWhere(store)}
            ORDER BY o.created_at DESC LIMIT 1000`,
          companyId, p.from, p.to, ...(store ? [store] : []),
        );
        return { key, rows: rows.map((r) => ({ order: r.name, placedAt: r.created_at, value: r2(n(r.v)), discount: r2(n(r.d)) })) };
      }
      case 'cogs':
        return { key, ...(await this.costsToCheck(companyId)) };
      default:
        throw new BadRequestException('Unknown line');
    }
  }

  /** CSV of the statement (UTF-8 BOM, formula-safe). */
  async exportCsv(companyId: number, q: PnlQuery): Promise<string> {
    const r = await this.report(companyId, q);
    const esc = (v: unknown) => {
      let s = v == null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`;
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const head = [r.mode === 'with_unfulfilled' ? 'Line (shipped + unfulfilled projection)' : 'Line', `${r.period.label} (${r.currency})`, '% of net sales', r.previous ? r.previous.label : '', r.previous ? 'Change %' : ''];
    const body = r.statement.lines.map((l) => [l.label, l.amount, l.pct ?? '', l.previous ?? '', l.change ?? '']);
    return '﻿' + [head, ...body].map((row) => row.map(esc).join(',')).join('\n');
  }

  // ── settings ─────────────────────────────────────────────────────────────
  async getSettings(companyId: number) {
    const t = await this.tenant(companyId);
    return t.settings;
  }

  async setSettings(
    companyId: number,
    userId: number,
    patch: { adTax?: { enabled?: boolean; rates?: Record<string, number> }; perOrderCosts?: Array<{ categoryId: number; rates: Array<{ from: string; rate: number }> }> },
  ) {
    const cur = await this.getSettings(companyId);
    if (patch.perOrderCosts) {
      const ids = [...new Set(patch.perOrderCosts.map((c) => c.categoryId))];
      const own = ids.length
        ? await this.prisma.expenseCategory.count({ where: { company_id: companyId, id: { in: ids } } })
        : 0;
      if (own !== ids.length) throw new BadRequestException('Unknown expense category');
    }
    const next = resolvePnlSettings({
      adTax: {
        enabled: patch.adTax?.enabled ?? cur.adTax.enabled,
        rates: { ...cur.adTax.rates, ...(patch.adTax?.rates ?? {}) },
      },
      perOrderCosts: patch.perOrderCosts ?? cur.perOrderCosts,
    });
    await this.prisma.company.update({ where: { id: companyId }, data: { pnl_settings: next as unknown as Prisma.InputJsonValue } });
    await this.prisma.auditLog
      .create({ data: { company_id: companyId, user_id: userId, action: 'pnl.settings', entity: 'pnl_settings', entity_id: null, metadata: next as unknown as Prisma.InputJsonValue } })
      .catch(() => undefined);
    return next;
  }

}
