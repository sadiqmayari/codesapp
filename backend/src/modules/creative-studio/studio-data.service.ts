import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../common/services/cache.service';
import { rtoSql } from '../../common/utils/shipment-outcome';
import { COURIER_DISPLAY_NAME } from '../couriers/couriers.constants';
import { factShareable, roundCount, roundPct } from './studio-math';

/** One platform number the writer may quote and a card may draw. */
export interface StudioFact {
  key: string;
  /** Short label for a card ("Karachi", "Courier A"). */
  label: string;
  value: number;
  unit: '%' | 'count' | 'hour';
  /** The sentence the AI may use, verbatim. */
  text: string;
  group: 'delivery' | 'courier' | 'city' | 'chat' | 'orders';
  tenants: number;
  sample: number;
}

export interface FactSet {
  window: string;
  facts: StudioFact[];
}

const DAY = 86_400_000;
const SETTLE_DAYS = 21;
const n = (v: unknown) => Number(v ?? 0) || 0;
const title = (s: string) => s.replace(/\b\w/g, (m) => m.toUpperCase());

/**
 * Anonymised, platform-wide numbers for Creative studio posts. Every number
 * is backed by at least 3 stores and 200 parcels/orders (factShareable), is
 * rounded, and never carries a store name. Couriers are "Courier A/B/C"
 * unless the studio is set to name them. Cached for an hour.
 */
@Injectable()
export class StudioDataService {
  private readonly logger = new Logger(StudioDataService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async facts(nameCouriers: boolean): Promise<FactSet> {
    const key = `studio:facts:${nameCouriers ? 1 : 0}`;
    const hit = this.cache.get<FactSet>(key);
    if (hit) return hit;
    const facts: StudioFact[] = [];
    const parts = await Promise.allSettled([
      this.delivery(nameCouriers),
      this.cities(),
      this.chats(),
      this.orders(),
    ]);
    for (const p of parts) {
      if (p.status === 'fulfilled') facts.push(...p.value);
      else this.logger.warn(`studio facts part failed: ${p.reason instanceof Error ? p.reason.message : String(p.reason)}`);
    }
    const set: FactSet = { window: 'last 90 days', facts: facts.filter((f) => factShareable(f.tenants, f.sample)) };
    this.cache.set(key, set, 3600);
    return set;
  }

  /** Settled COD parcels (booked 21–111 days ago): overall + per courier. */
  private async delivery(nameCouriers: boolean): Promise<StudioFact[]> {
    const from = new Date(Date.now() - (SETTLE_DAYS + 90) * DAY);
    const to = new Date(Date.now() - SETTLE_DAYS * DAY);
    const rows = await this.prisma.$queryRawUnsafe<{ courier: string; tenants: bigint; resolved: bigint; delivered: bigint }[]>(
      `SELECT s.courier_type courier, COUNT(DISTINCT s.company_id) tenants,
              SUM((s.status = 'delivered' AND s.received_at IS NULL) OR ${rtoSql('s')}) resolved,
              SUM(s.status = 'delivered' AND s.received_at IS NULL) delivered
         FROM shipments s
        WHERE s.courier_type <> 'manual' AND s.is_replacement = 0
          AND s.booked_at >= ? AND s.booked_at < ?
        GROUP BY s.courier_type`,
      from,
      to,
    );
    const out: StudioFact[] = [];
    let allRes = 0;
    let allDel = 0;
    const tenantsAll = await this.prisma.$queryRawUnsafe<{ t: bigint }[]>(
      `SELECT COUNT(DISTINCT company_id) t FROM shipments WHERE courier_type <> 'manual' AND booked_at >= ? AND booked_at < ?`,
      from,
      to,
    );
    const ranked = rows
      .map((r) => ({ courier: String(r.courier), tenants: n(r.tenants), resolved: n(r.resolved), delivered: n(r.delivered) }))
      .filter((r) => r.resolved > 0)
      .sort((a, b) => b.delivered / b.resolved - a.delivered / a.resolved);
    let letter = 0;
    for (const r of ranked) {
      allRes += r.resolved;
      allDel += r.delivered;
      if (!factShareable(r.tenants, r.resolved)) continue;
      const rate = roundPct((r.delivered / r.resolved) * 100);
      const name = nameCouriers
        ? (COURIER_DISPLAY_NAME as Record<string, string>)[r.courier] ?? title(r.courier)
        : `Courier ${String.fromCharCode(65 + letter)}`;
      letter += 1;
      out.push({
        key: `courier_delivery:${r.courier}`,
        label: name,
        value: rate,
        unit: '%',
        text: `${name} delivered ${rate}% of settled COD parcels across ${r.tenants} stores on CodesApp (${roundCount(r.resolved).toLocaleString('en-US')} parcels, last 90 days).`,
        group: 'courier',
        tenants: r.tenants,
        sample: r.resolved,
      });
    }
    const t = n(tenantsAll[0]?.t);
    if (allRes > 0) {
      const rate = roundPct((allDel / allRes) * 100);
      out.unshift({
        key: 'delivery_rate',
        label: 'Delivered',
        value: rate,
        unit: '%',
        text: `${rate}% of settled COD parcels from stores on CodesApp were delivered; ${100 - rate}% came back (${roundCount(allRes).toLocaleString('en-US')} parcels, ${t} stores, last 90 days).`,
        group: 'delivery',
        tenants: t,
        sample: allRes,
      });
    }
    return out;
  }

  /** Return rate by destination city (settled parcels). */
  private async cities(): Promise<StudioFact[]> {
    const rows = await this.prisma.$queryRawUnsafe<{ city: string; tenants: bigint; resolved: bigint; rto: bigint }[]>(
      `SELECT LOWER(TRIM(o.city)) city, COUNT(DISTINCT s.company_id) tenants,
              SUM((s.status = 'delivered' AND s.received_at IS NULL) OR ${rtoSql('s')}) resolved,
              SUM(${rtoSql('s')}) rto
         FROM shipments s
         JOIN shopify_orders o ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
        WHERE s.courier_type <> 'manual' AND s.is_replacement = 0
          AND s.booked_at >= ? AND s.booked_at < ?
          AND o.city IS NOT NULL AND TRIM(o.city) <> ''
        GROUP BY city
       HAVING resolved >= 200
        ORDER BY resolved DESC
        LIMIT 25`,
      new Date(Date.now() - (SETTLE_DAYS + 90) * DAY),
      new Date(Date.now() - SETTLE_DAYS * DAY),
    );
    return rows
      .map((r) => ({ city: title(String(r.city)), tenants: n(r.tenants), resolved: n(r.resolved), rto: n(r.rto) }))
      .filter((r) => factShareable(r.tenants, r.resolved))
      .map((r) => {
        const rate = roundPct((r.rto / r.resolved) * 100);
        return {
          key: `city_rto:${r.city.toLowerCase()}`,
          label: r.city,
          value: rate,
          unit: '%' as const,
          text: `${rate}% of COD parcels sent to ${r.city} came back to the seller (${roundCount(r.resolved).toLocaleString('en-US')} parcels, ${r.tenants} stores on CodesApp, last 90 days).`,
          group: 'city' as const,
          tenants: r.tenants,
          sample: r.resolved,
        };
      });
  }

  /** WhatsApp chat volume, busiest hour (PKT), AI share of replies — last 30 days. */
  private async chats(): Promise<StudioFact[]> {
    const from = new Date(Date.now() - 30 * DAY);
    const [tot] = await this.prisma.$queryRawUnsafe<{ tenants: bigint; inbound: bigint; outbound: bigint; ai: bigint }[]>(
      `SELECT COUNT(DISTINCT company_id) tenants,
              SUM(direction = 'inbound') inbound,
              SUM(direction = 'outbound') outbound,
              SUM(direction = 'outbound' AND sent_by_ai = 1) ai
         FROM messages WHERE created_at >= ?`,
      from,
    );
    const out: StudioFact[] = [];
    const tenants = n(tot?.tenants);
    const inbound = n(tot?.inbound);
    if (inbound > 0) {
      out.push({
        key: 'chats_inbound',
        label: 'Customer messages',
        value: roundCount(inbound),
        unit: 'count',
        text: `Stores on CodesApp received about ${roundCount(inbound).toLocaleString('en-US')} WhatsApp messages from customers in the last 30 days.`,
        group: 'chat',
        tenants,
        sample: inbound,
      });
      const hours = await this.prisma.$queryRawUnsafe<{ h: number; c: bigint }[]>(
        `SELECT HOUR(DATE_ADD(created_at, INTERVAL 5 HOUR)) h, COUNT(*) c
           FROM messages WHERE created_at >= ? AND direction = 'inbound'
          GROUP BY h ORDER BY c DESC LIMIT 1`,
        from,
      );
      if (hours[0]) {
        const h = Number(hours[0].h);
        const label = `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`;
        out.push({
          key: 'chats_peak_hour',
          label,
          value: h,
          unit: 'hour',
          text: `The busiest hour for customer WhatsApp messages to stores on CodesApp is ${label} Pakistan time (last 30 days).`,
          group: 'chat',
          tenants,
          sample: inbound,
        });
      }
    }
    const outbound = n(tot?.outbound);
    const ai = n(tot?.ai);
    if (outbound > 0 && ai > 0) {
      const pct = roundPct((ai / outbound) * 100);
      out.push({
        key: 'chats_ai_share',
        label: 'AI replies',
        value: pct,
        unit: '%',
        text: `${pct}% of replies sent from CodesApp in the last 30 days were written by the AI agent.`,
        group: 'chat',
        tenants,
        sample: outbound,
      });
    }
    return out;
  }

  /** Cash-on-delivery share of orders, last 30 days. */
  private async orders(): Promise<StudioFact[]> {
    const [r] = await this.prisma.$queryRawUnsafe<{ tenants: bigint; total: bigint; cod: bigint }[]>(
      `SELECT COUNT(DISTINCT company_id) tenants, COUNT(*) total,
              SUM(COALESCE(total_outstanding, 0) > 0.5 OR financial_status IN ('pending','partially_paid')) cod
         FROM shopify_orders
        WHERE shopify_created_at >= ? AND cancelled_at IS NULL`,
      new Date(Date.now() - 30 * DAY),
    );
    const total = n(r?.total);
    if (!total) return [];
    const pct = roundPct((n(r?.cod) / total) * 100);
    return [
      {
        key: 'orders_cod_share',
        label: 'Cash on delivery',
        value: pct,
        unit: '%',
        text: `${pct}% of online orders placed with stores on CodesApp in the last 30 days were cash on delivery (${roundCount(total).toLocaleString('en-US')} orders).`,
        group: 'orders',
        tenants: n(r?.tenants),
        sample: total,
      },
    ];
  }
}
