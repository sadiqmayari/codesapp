import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../common/services/cache.service';
import { CustomerRegistryService } from '../../common/services/customer-registry.service';
import { classifySearch, clampQuery, likeContains } from '../../common/utils/search';
import { phoneSearchDigits } from '../../common/utils/contact-phone';
import { toCsv } from '../inventory/core/csv';

/** Super-admin → Customers filters (one shape for list, stats and export). */
export interface CustomerFilters {
  q?: string;
  companyId?: number;
  deleted?: string; // only | exclude
  hasOrders?: string; // yes | no
  returns?: string; // yes
  city?: string;
  lastOrderFrom?: string; // YYYY-MM-DD (UTC day)
  lastOrderTo?: string;
  sort?: string;
  dir?: string;
}

const SORTS: Record<string, string> = {
  ltv: 'total_order_value',
  orders: 'orders_count',
  recent: 'last_order_at',
  name: 'name',
  returns: 'returned_count',
  seen: 'last_seen_at',
  first: 'first_seen_at',
};

const EXPORT_CAP = 50_000;
const COLS = Prisma.sql`id, phone, name, email, address, city, tags, origin_company_id, origin_company_name,
  origin_company_deleted_at, orders_count, total_order_value, avg_order_value, gross_value,
  returned_count, cancelled_count, first_order_at, last_order_at, last_order_name, currency,
  contact_status, opted_out_at, first_seen_at, last_seen_at`;

interface Row {
  id: number;
  phone: string;
  name: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  tags: unknown;
  origin_company_id: number;
  origin_company_name: string;
  origin_company_deleted_at: Date | null;
  orders_count: unknown;
  total_order_value: unknown;
  avg_order_value: unknown;
  gross_value: unknown;
  returned_count: unknown;
  cancelled_count: unknown;
  first_order_at: Date | null;
  last_order_at: Date | null;
  last_order_name: string | null;
  currency: string | null;
  contact_status: string | null;
  opted_out_at: Date | null;
  first_seen_at: Date | null;
  last_seen_at: Date | null;
}

const num = (v: unknown) => {
  const x = Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};
const isDay = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

function shape(r: Row) {
  return {
    ...r,
    orders_count: num(r.orders_count),
    total_order_value: num(r.total_order_value),
    avg_order_value: num(r.avg_order_value),
    gross_value: num(r.gross_value),
    returned_count: num(r.returned_count),
    cancelled_count: num(r.cancelled_count),
    tags: typeof r.tags === 'string' ? safeJson(r.tags) : r.tags ?? [],
  };
}
function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return [];
  }
}

/**
 * Super-admin view of the CodesApp-owned customer registry. Reads go through
 * {@link whereSql} so the list, the summary and the CSV always agree.
 */
@Injectable()
export class CustomerAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly registry: CustomerRegistryService,
  ) {}

  whereSql(f: CustomerFilters): Prisma.Sql {
    const c: Prisma.Sql[] = [Prisma.sql`erased_at IS NULL`];
    const q = clampQuery(f.q);
    if (q) {
      const s = classifySearch(q);
      const ors: Prisma.Sql[] = [
        Prisma.sql`name LIKE ${likeContains(q)}`,
        Prisma.sql`email LIKE ${likeContains(q)}`,
        Prisma.sql`origin_company_name LIKE ${likeContains(q)}`,
        Prisma.sql`last_order_name LIKE ${likeContains(q)}`,
      ];
      const digits = s.kind === 'phone' ? s.phoneDigits : phoneSearchDigits(q);
      if (digits && /^[\d\s+\-().]+$/.test(q)) ors.push(Prisma.sql`phone LIKE ${likeContains(digits)}`);
      c.push(Prisma.sql`(${Prisma.join(ors, ' OR ')})`);
    }
    if (f.companyId) c.push(Prisma.sql`origin_company_id = ${Number(f.companyId)}`);
    if (f.deleted === 'only') c.push(Prisma.sql`origin_company_deleted_at IS NOT NULL`);
    if (f.deleted === 'exclude') c.push(Prisma.sql`origin_company_deleted_at IS NULL`);
    if (f.hasOrders === 'yes') c.push(Prisma.sql`(orders_count > 0 OR returned_count > 0 OR cancelled_count > 0)`);
    if (f.hasOrders === 'no') c.push(Prisma.sql`(orders_count = 0 AND returned_count = 0 AND cancelled_count = 0)`);
    if (f.hasOrders === 'repeat') c.push(Prisma.sql`orders_count >= 2`);
    if (f.returns === 'yes') c.push(Prisma.sql`returned_count > 0`);
    const city = clampQuery(f.city, 60);
    if (city) c.push(Prisma.sql`city LIKE ${likeContains(city)}`);
    if (isDay(f.lastOrderFrom)) c.push(Prisma.sql`last_order_at >= ${new Date(`${f.lastOrderFrom}T00:00:00Z`)}`);
    if (isDay(f.lastOrderTo)) c.push(Prisma.sql`last_order_at < ${new Date(new Date(`${f.lastOrderTo}T00:00:00Z`).getTime() + 86400_000)}`);
    return Prisma.join(c, ' AND ');
  }

  orderSql(f: CustomerFilters): Prisma.Sql {
    const col = SORTS[f.sort ?? ''] ?? SORTS.ltv;
    const dir = f.dir === 'asc' || (f.dir !== 'desc' && col === 'name') ? 'ASC' : 'DESC';
    // Empty values always last; id breaks ties so pages never repeat rows.
    return Prisma.raw(
      col === 'name'
        ? `(name IS NULL OR name = '') ASC, name ${dir}, id DESC`
        : `(${col} IS NULL) ASC, ${col} ${dir}, id DESC`,
    );
  }

  async list(f: CustomerFilters, page = 1, limit = 25) {
    const p = Math.max(1, Number(page) || 1);
    const l = Math.min(200, Math.max(1, Number(limit) || 25));
    const where = this.whereSql(f);
    const [rows, cnt] = await Promise.all([
      this.prisma.$queryRaw<Row[]>`SELECT ${COLS} FROM customers WHERE ${where} ORDER BY ${this.orderSql(f)} LIMIT ${l} OFFSET ${(p - 1) * l}`,
      this.prisma.$queryRaw<Array<{ n: bigint }>>`SELECT COUNT(*) n FROM customers WHERE ${where}`,
    ]);
    // How many tenants each person on this page is known to.
    const phones = [...new Set(rows.map((r) => r.phone))];
    const seen = new Map<string, number>();
    if (phones.length) {
      const t = await this.prisma.$queryRaw<Array<{ phone: string; n: bigint }>>`
        SELECT phone, COUNT(*) n FROM customers WHERE phone IN (${Prisma.join(phones)}) GROUP BY phone`;
      for (const x of t) seen.set(x.phone, Number(x.n));
    }
    return {
      items: rows.map((r) => ({ ...shape(r), tenants_count: seen.get(r.phone) ?? 1 })),
      meta: { page: p, limit: l, total: Number(cnt[0]?.n ?? 0) },
    };
  }

  async stats(f: CustomerFilters) {
    const where = this.whereSql(f);
    const key = `custreg:stats:${JSON.stringify(where.values)}:${where.sql}`;
    const hit = this.cache.get<unknown>(key);
    if (hit) return hit;
    const [tot, money] = await Promise.all([
      this.prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT COUNT(*) rows_n, COUNT(DISTINCT phone) people,
               SUM(orders_count > 0) with_orders, SUM(orders_count >= 2) repeat_n,
               SUM(origin_company_deleted_at IS NOT NULL) deleted_n,
               COALESCE(SUM(orders_count), 0) kept, COALESCE(SUM(returned_count), 0) returned,
               COALESCE(SUM(cancelled_count), 0) cancelled
          FROM customers WHERE ${where}`,
      this.prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT COALESCE(currency, '') currency, COALESCE(SUM(total_order_value), 0) net,
               COALESCE(SUM(gross_value), 0) gross, COUNT(*) n
          FROM customers WHERE ${where} AND orders_count > 0 GROUP BY currency ORDER BY net DESC`,
    ]);
    const t = tot[0] ?? {};
    const kept = num(t.kept);
    const returned = num(t.returned);
    const out = {
      rows: num(t.rows_n),
      people: num(t.people),
      withOrders: num(t.with_orders),
      repeat: num(t.repeat_n),
      deletedTenantRows: num(t.deleted_n),
      keptOrders: kept,
      returnedOrders: returned,
      cancelledOrders: num(t.cancelled),
      returnRate: kept + returned > 0 ? returned / (kept + returned) : null,
      byCurrency: money.map((m) => ({ currency: String(m.currency) || null, net: num(m.net), gross: num(m.gross), people: num(m.n) })),
    };
    this.cache.set(key, out, 60);
    return out;
  }

  async tenants() {
    const rows = await this.prisma.$queryRaw<Array<{ id: number; name: string; deleted: Date | null; n: bigint }>>`
      SELECT origin_company_id id, MAX(origin_company_name) name, MAX(origin_company_deleted_at) deleted, COUNT(*) n
        FROM customers WHERE erased_at IS NULL GROUP BY origin_company_id ORDER BY n DESC`;
    return rows.map((r) => ({ id: r.id, name: r.name, deleted: !!r.deleted, count: Number(r.n) }));
  }

  /** One person (phone key) across every tenant. */
  async person(phoneRaw: string) {
    const phone = String(phoneRaw ?? '').replace(/\D/g, '');
    if (!phone) throw new BadRequestException('Phone is required');
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT ${COLS} FROM customers WHERE phone = ${phone} AND erased_at IS NULL ORDER BY total_order_value DESC, id DESC`;
    if (!rows.length) throw new NotFoundException('No customer with this number');
    const items = rows.map(shape);
    const live = await this.prisma.company.findMany({
      where: { id: { in: items.map((r) => Number(r.origin_company_id)) } },
      select: { id: true },
    });
    const liveIds = new Set(live.map((c) => c.id));
    const byCur = new Map<string, { currency: string | null; net: number; gross: number }>();
    let kept = 0;
    let returned = 0;
    let cancelled = 0;
    for (const r of items) {
      kept += r.orders_count;
      returned += r.returned_count;
      cancelled += r.cancelled_count;
      const k = String(r.currency ?? '');
      const b = byCur.get(k) ?? { currency: (r.currency as string | null) ?? null, net: 0, gross: 0 };
      b.net += r.total_order_value;
      b.gross += r.gross_value;
      byCur.set(k, b);
    }
    const best = items.find((r) => r.name) ?? items[0];
    return {
      phone,
      name: (best.name as string | null) ?? null,
      email: (items.find((r) => r.email)?.email as string | null) ?? null,
      city: (items.find((r) => r.city)?.city as string | null) ?? null,
      tenants: items.map((r) => ({ ...r, tenant_live: liveIds.has(Number(r.origin_company_id)) })),
      totals: {
        tenants: items.length,
        keptOrders: kept,
        returnedOrders: returned,
        cancelledOrders: cancelled,
        returnRate: kept + returned > 0 ? returned / (kept + returned) : null,
        byCurrency: [...byCur.values()].filter((b) => b.net || b.gross),
      },
    };
  }

  async exportCsv(f: CustomerFilters): Promise<{ csv: string; rows: number; truncated: boolean }> {
    const where = this.whereSql(f);
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT ${COLS} FROM customers WHERE ${where} ORDER BY ${this.orderSql(f)} LIMIT ${EXPORT_CAP + 1}`;
    const truncated = rows.length > EXPORT_CAP;
    const data = rows.slice(0, EXPORT_CAP).map(shape);
    const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : '');
    const header = [
      'phone', 'name', 'email', 'origin_tenant', 'tenant_deleted', 'orders_kept', 'returned', 'cancelled',
      'net_ltv', 'gross', 'aov', 'currency', 'first_order_at', 'last_order_at', 'last_order_name',
      'city', 'address', 'contact_status', 'opted_out', 'first_seen_at', 'last_seen_at',
    ];
    const lines = data.map((r) => [
      r.phone, r.name, r.email, r.origin_company_name, r.origin_company_deleted_at ? 'yes' : 'no',
      r.orders_count, r.returned_count, r.cancelled_count, r.total_order_value, r.gross_value,
      r.avg_order_value, r.currency, iso(r.first_order_at), iso(r.last_order_at), r.last_order_name,
      r.city, r.address, r.contact_status, r.opted_out_at ? 'yes' : 'no', iso(r.first_seen_at), iso(r.last_seen_at),
    ]);
    return { csv: toCsv(header, lines), rows: data.length, truncated };
  }

  async audit(userId: number | null, action: string, metadata: Record<string, unknown>) {
    await this.prisma.auditLog
      .create({ data: { user_id: userId, company_id: null, action, entity: 'customer', entity_id: null, metadata: metadata as Prisma.InputJsonValue } })
      .catch(() => undefined);
  }

  async erase(phone: string, userId: number | null) {
    const digits = String(phone ?? '').replace(/\D/g, '');
    if (digits.length < 7) throw new BadRequestException('Enter the full phone number');
    const n = await this.registry.erasePerson(digits);
    if (!n) throw new NotFoundException('No customer with this number');
    // Never log the number itself — only that an erase happened.
    await this.audit(userId, 'super_admin.customer_erased', { rows: n, last4: digits.slice(-4) });
    return { erased: n };
  }
}
