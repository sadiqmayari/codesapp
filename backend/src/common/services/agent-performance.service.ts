import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from './cache.service';
import {
  OpsCounts,
  OrderFacts,
  SalesStats,
  addOrder,
  emptyOps,
  emptySales,
  finishSales,
} from '../../modules/performance/performance-math';
import { localParts } from '../../modules/attendance/schedule';

const CHUNK = 500;
const TTL_SEC = 60;
/** The ledger 'created' row lands seconds after Shopify's created_at; widen the
 *  ledger scan so an order placed at 23:59 is still found, then filter on the
 *  real placed time. */
const PLACED_SLACK_MS = 36 * 3600_000;
/** Median first-reply window: replies more than 6 h after the customer don't count. */
const RESPONSE_WINDOW_SEC = 6 * 3600;

export interface ChatMetrics {
  replies: number;
  chats: number;
  medianRespSec: number | null;
}

export interface AgentPerf {
  userId: number;
  name: string;
  role: string;
  status: string;
  sales: SalesStats;
  confirmed: number;
  ops: OpsCounts;
  chats: number;
  replies: number;
  medianRespSec: number | null;
}

export interface DayStats {
  net: number;
  kept: number;
  /** Orders placed that day which were handed to a courier (return-rate base). */
  shipped: number;
  returned: number;
  confirmed: number;
  packed: number;
  booked: number;
  dispatched: number;
  returnsReceived: number;
}

export interface TeamPerf {
  rows: AgentPerf[];
  currency: string | null;
}

type Member = { id: number; name: string; role: string; status: string };

/**
 * THE per-agent metric engine (Performance hub, leaderboard, dashboards,
 * reports, ordersAnalytics byAgent). Reads ONE ledger — order_attributions —
 * plus the order mirror + shipments for outcomes and messages for chats.
 * Rules live in modules/performance/performance-math.ts.
 *
 * Never read pending_order_hashes for per-agent numbers again: its rows are
 * deleted on a reorder after the dedup window and its cancelled_at mixes
 * returns with cancels.
 */
@Injectable()
export class AgentPerformanceService {
  private readonly log = new Logger(AgentPerformanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  private async members(companyId: number): Promise<Member[]> {
    return this.prisma.user.findMany({
      where: { company_id: companyId, role: { not: 'super_admin' as never } },
      select: { id: true, name: true, role: true, status: true },
    });
  }

  /** Per-agent team stats for [from, to). Cached 60 s. */
  async team(
    companyId: number,
    from: Date,
    to: Date,
    opts: { storeId?: number; withChats?: boolean } = {},
  ): Promise<TeamPerf> {
    const key = `perf:${companyId}:${from.getTime()}:${to.getTime()}:${opts.storeId ?? 0}:${opts.withChats ? 1 : 0}`;
    const hit = this.cache.get<TeamPerf>(key);
    if (hit) return hit;
    const out = await this.compute(companyId, from, to, opts);
    this.cache.set(key, out, TTL_SEC);
    return out;
  }

  private async compute(
    companyId: number,
    from: Date,
    to: Date,
    opts: { storeId?: number; withChats?: boolean },
  ): Promise<TeamPerf> {
    const [members, credits, chats] = await Promise.all([
      this.members(companyId),
      this.prisma.orderAttribution.findMany({
        where: {
          company_id: companyId,
          OR: [
            { kind: 'created', at: { gte: new Date(from.getTime() - PLACED_SLACK_MS), lt: new Date(to.getTime() + PLACED_SLACK_MS) } },
            { kind: { not: 'created' }, at: { gte: from, lt: to } },
          ],
        },
        select: { order_gid: true, user_id: true, kind: true, at: true, value: true, source: true },
      }),
      opts.withChats ? this.chatMetrics(companyId, from, to) : Promise.resolve(new Map<number, ChatMetrics>()),
    ]);
    const byId = new Map(members.map((m) => [m.id, m]));

    const created = credits.filter((c) => c.kind === 'created');
    const facts = await this.orderFacts(companyId, created.map((c) => c.order_gid));

    const rows = new Map<number, AgentPerf>();
    const row = (uid: number): AgentPerf | null => {
      const m = byId.get(uid);
      if (!m) return null; // super-admin / deleted user
      let r = rows.get(uid);
      if (!r) {
        r = {
          userId: uid, name: m.name, role: m.role, status: m.status,
          sales: emptySales(), confirmed: 0, ops: emptyOps(),
          chats: 0, replies: 0, medianRespSec: null,
        };
        rows.set(uid, r);
      }
      return r;
    };

    for (const c of created) {
      const f = facts.get(c.order_gid);
      if (opts.storeId && f && f.storeId !== opts.storeId) continue;
      const placedAt = f?.placedAt ?? c.at;
      if (placedAt < from || placedAt >= to) continue;
      const r = row(c.user_id);
      if (!r) continue;
      const o: OrderFacts = {
        net: f?.net ?? null,
        gross: f?.gross ?? null,
        currency: f?.currency ?? null,
        cancelled: f?.cancelled ?? false,
        returned: f?.returned ?? false,
        delivered: f?.delivered ?? false,
        shipped: f?.shipped ?? false,
        received: f?.received ?? false,
        fallbackValue: c.value != null ? Number(c.value) : null,
        source: c.source,
      };
      addOrder(r.sales, o);
    }
    for (const c of credits) {
      if (c.kind === 'created') continue;
      const r = row(c.user_id);
      if (!r) continue;
      if (c.kind === 'confirmed') r.confirmed += 1;
      else if (c.kind === 'packed') r.ops.packed += 1;
      else if (c.kind === 'booked') r.ops.booked += 1;
      else if (c.kind === 'dispatched') r.ops.dispatched += 1;
      else if (c.kind === 'returned_received') r.ops.returnsReceived += 1;
    }
    for (const [uid, m] of chats) {
      const r = row(uid);
      if (!r) continue;
      r.chats = m.chats;
      r.replies = m.replies;
      r.medianRespSec = m.medianRespSec;
    }
    const packErrors = await this.packErrors(companyId, from, to);
    for (const [uid, n] of packErrors) {
      const r = row(uid);
      if (r) r.ops.packErrors = n;
    }

    const list = [...rows.values()].map((r) => ({ ...r, sales: finishSales(r.sales) }));
    // Team currency = the one with most net across everyone.
    const totals: Record<string, number> = {};
    for (const r of list) for (const [cur, v] of Object.entries(r.sales.byCurrency)) totals[cur] = (totals[cur] ?? 0) + v;
    const currency = Object.entries(totals).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    return { rows: list, currency };
  }

  /** Mirror + shipment outcome for each order gid. */
  async orderFacts(
    companyId: number,
    gids: string[],
  ): Promise<
    Map<
      string,
      {
        placedAt: Date | null;
        net: number | null;
        gross: number | null;
        currency: string | null;
        cancelled: boolean;
        returned: boolean;
        delivered: boolean;
        shipped: boolean;
        received: boolean;
        storeId: number | null;
        orderName: string | null;
        city: string | null;
        customerName: string | null;
        returnReason: string | null;
      }
    >
  > {
    const uniq = Array.from(new Set(gids));
    const out = new Map<string, {
      placedAt: Date | null; net: number | null; gross: number | null; currency: string | null;
      cancelled: boolean; returned: boolean; delivered: boolean; shipped: boolean; received: boolean; storeId: number | null;
      orderName: string | null; city: string | null; customerName: string | null; returnReason: string | null;
    }>();
    for (let i = 0; i < uniq.length; i += CHUNK) {
      const part = uniq.slice(i, i + CHUNK);
      const [orders, ships] = await Promise.all([
        this.prisma.shopifyOrder.findMany({
          where: { company_id: companyId, shopify_order_gid: { in: part } },
          select: {
            shopify_order_gid: true, shopify_created_at: true, cancelled_at: true,
            subtotal_price: true, total_discounts: true, total_price: true, total_shipping: true,
            total_tax: true, currency: true, shopify_store_id: true, order_name: true, city: true,
            customer_name: true,
          },
        }),
        this.prisma.shipment.findMany({
          where: { company_id: companyId, shopify_order_gid: { in: part }, is_replacement: false },
          select: {
            shopify_order_gid: true, status: true, delivered_at: true, received_at: true,
            booked_at: true, last_status_reason: true, last_courier_status_raw: true,
          },
        }),
      ]);
      const shipBy = new Map<string, { returned: boolean; delivered: boolean; shipped: boolean; received: boolean; reason: string | null }>();
      for (const s of ships) {
        const cur = shipBy.get(s.shopify_order_gid) ?? { returned: false, delivered: false, shipped: false, received: false, reason: null };
        // Shipped = handed to a courier. A booking cancelled before pickup
        // (status cancelled, never received back) never left the building.
        if (s.booked_at != null && s.status !== 'address_issue' && !(s.status === 'cancelled' && s.received_at == null)) cur.shipped = true;
        if (s.received_at != null) cur.received = true;
        // rtoSql rule (common/utils/shipment-outcome.ts).
        if (s.received_at != null || s.status === 'returned' || s.status === 'failed') {
          cur.returned = true;
          cur.reason = cur.reason ?? s.last_status_reason ?? s.last_courier_status_raw ?? null;
        }
        if (s.status === 'delivered' || s.delivered_at != null) cur.delivered = true;
        shipBy.set(s.shopify_order_gid, cur);
      }
      for (const o of orders) {
        const sub = o.subtotal_price != null ? Number(o.subtotal_price) : null;
        const total = o.total_price != null ? Number(o.total_price) : null;
        // afterDiscountSql twin: subtotal, else total − shipping − tax.
        const net = sub ?? (total != null ? Math.max(0, total - Number(o.total_shipping ?? 0) - Number(o.total_tax ?? 0)) : null);
        const gross = net != null ? net + Number(o.total_discounts ?? 0) : null;
        const sh = shipBy.get(o.shopify_order_gid);
        out.set(o.shopify_order_gid, {
          placedAt: o.shopify_created_at,
          net,
          gross,
          currency: o.currency,
          cancelled: o.cancelled_at != null,
          returned: sh?.returned ?? false,
          delivered: (sh?.delivered ?? false) && !(sh?.returned ?? false),
          shipped: sh?.shipped ?? false,
          received: sh?.received ?? false,
          storeId: o.shopify_store_id,
          orderName: o.order_name,
          city: o.city,
          customerName: o.customer_name,
          returnReason: sh?.reason ?? null,
        });
      }
    }
    return out;
  }

  /**
   * "Wrong item" tickets opened in the window, charged to whoever packed that
   * order. The one pack-quality signal we have without a scan-verify step.
   */
  private async packErrors(companyId: number, from: Date, to: Date): Promise<Map<number, number>> {
    const m = new Map<number, number>();
    try {
      const rows = await this.prisma.$queryRawUnsafe<Array<{ uid: number; n: bigint }>>(
        `SELECT oa.user_id uid, COUNT(DISTINCT t.id) n
           FROM support_tickets t
           JOIN order_attributions oa
             ON oa.company_id = t.company_id AND oa.kind = 'packed'
            AND oa.order_name COLLATE utf8mb4_general_ci = t.linked_order_name COLLATE utf8mb4_general_ci
          WHERE t.company_id = ? AND t.type = 'wrong_item'
            AND t.created_at >= ? AND t.created_at < ?
          GROUP BY oa.user_id`,
        companyId,
        from,
        to,
      );
      for (const r of rows) m.set(Number(r.uid), Number(r.n));
    } catch (e) {
      this.log.warn(`packErrors failed co=${companyId}: ${e instanceof Error ? e.message : e}`);
    }
    return m;
  }

  /**
   * Replies, distinct chats and the median first-reply time per agent — the
   * single reply-time engine (dashboard + leaderboard + hub). A reply counts
   * toward speed when it directly follows a customer message within 6 h.
   */
  async chatMetrics(companyId: number, from: Date, to: Date): Promise<Map<number, ChatMetrics>> {
    const rows = await this.prisma.$queryRawUnsafe<
      Array<{ uid: number; sent: bigint; convos: bigint; median_resp_sec: number | null }>
    >(
      `SELECT attributed_user_id uid,
              COUNT(*) sent,
              COUNT(DISTINCT conversation_id) convos,
              MAX(median_resp_sec) median_resp_sec
         FROM (
           SELECT seq.conversation_id, seq.attributed_user_id,
                  MEDIAN(CASE WHEN seq.prev_dir = 'inbound'
                               AND TIMESTAMPDIFF(SECOND, seq.prev_ts, seq.created_at) BETWEEN 0 AND ${RESPONSE_WINDOW_SEC}
                              THEN TIMESTAMPDIFF(SECOND, seq.prev_ts, seq.created_at) END)
                    OVER (PARTITION BY seq.attributed_user_id) median_resp_sec
             FROM (
               SELECT m.conversation_id, m.created_at, m.direction, m.user_id attributed_user_id,
                      LAG(m.created_at) OVER w prev_ts, LAG(m.direction) OVER w prev_dir
                 FROM messages m
                WHERE m.company_id = ?
                  AND m.conversation_id IN (
                    SELECT DISTINCT conversation_id FROM messages
                     WHERE company_id = ? AND direction = 'outbound'
                       AND created_at >= ? AND created_at < ?
                  )
                  AND m.created_at >= ? AND m.created_at < ?
               WINDOW w AS (PARTITION BY m.conversation_id ORDER BY m.created_at, m.id)
             ) seq
            WHERE seq.direction = 'outbound'
              AND seq.created_at >= ? AND seq.created_at < ?
              AND seq.attributed_user_id IS NOT NULL
         ) z
        GROUP BY attributed_user_id`,
      companyId,
      companyId,
      from,
      to,
      // LAG needs the customer message just before `from`: look back 6 h only
      // (it used to scan EVERY message of every touched chat).
      new Date(from.getTime() - RESPONSE_WINDOW_SEC * 1000),
      to,
      from,
      to,
    );
    const m = new Map<number, ChatMetrics>();
    for (const r of rows) {
      m.set(Number(r.uid), {
        replies: Number(r.sent),
        chats: Number(r.convos),
        medianRespSec: r.median_resp_sec == null ? null : Math.round(Number(r.median_resp_sec)),
      });
    }
    return m;
  }

  /**
   * Per-user, per-tenant-day series for [from, to): net + kept (by placed
   * day), returned, confirmed and ops counts (by credit day). Powers trends,
   * sparklines, streaks and the nightly snapshot. Cached 60 s.
   */
  async series(
    companyId: number,
    from: Date,
    to: Date,
    tz: string | null,
  ): Promise<Map<number, Map<string, DayStats>>> {
    const key = `perf-series:${companyId}:${from.getTime()}:${to.getTime()}`;
    const hit = this.cache.get<Map<number, Map<string, DayStats>>>(key);
    if (hit) return hit;
    const credits = await this.prisma.orderAttribution.findMany({
      where: {
        company_id: companyId,
        OR: [
          { kind: 'created', at: { gte: new Date(from.getTime() - PLACED_SLACK_MS), lt: new Date(to.getTime() + PLACED_SLACK_MS) } },
          { kind: { not: 'created' }, at: { gte: from, lt: to } },
        ],
      },
      select: { order_gid: true, user_id: true, kind: true, at: true, value: true, source: true },
    });
    const facts = await this.orderFacts(
      companyId,
      credits.filter((c) => c.kind === 'created').map((c) => c.order_gid),
    );
    const out = new Map<number, Map<string, DayStats>>();
    const cell = (uid: number, day: string): DayStats => {
      let u = out.get(uid);
      if (!u) out.set(uid, (u = new Map()));
      let d = u.get(day);
      if (!d) u.set(day, (d = { net: 0, kept: 0, shipped: 0, returned: 0, confirmed: 0, packed: 0, booked: 0, dispatched: 0, returnsReceived: 0 }));
      return d;
    };
    for (const c of credits) {
      if (c.kind === 'created') {
        const f = facts.get(c.order_gid);
        const placedAt = f?.placedAt ?? c.at;
        if (placedAt < from || placedAt >= to) continue;
        const one = addOrder(emptySales(), {
          net: f?.net ?? null, gross: f?.gross ?? null, currency: f?.currency ?? null,
          cancelled: f?.cancelled ?? false, returned: f?.returned ?? false, delivered: f?.delivered ?? false,
          shipped: f?.shipped ?? false,
          fallbackValue: c.value != null ? Number(c.value) : null, source: c.source,
        });
        if (!one.placed) continue;
        const d = cell(c.user_id, localParts(placedAt, tz).dateStr);
        d.net += one.net;
        d.kept += one.kept;
        d.shipped += one.shipped;
        d.returned += one.returned;
        continue;
      }
      const d = cell(c.user_id, localParts(c.at, tz).dateStr);
      if (c.kind === 'confirmed') d.confirmed += 1;
      else if (c.kind === 'packed') d.packed += 1;
      else if (c.kind === 'booked') d.booked += 1;
      else if (c.kind === 'dispatched') d.dispatched += 1;
      else if (c.kind === 'returned_received') d.returnsReceived += 1;
    }
    this.cache.set(key, out, TTL_SEC);
    return out;
  }
}
