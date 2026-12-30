import {
  MESSAGE_RATES_SETTING,
  normalizeRatesInput,
  resolveRates,
} from '../../common/utils/meta-message-cost';
import { FxService } from '../growth/services/fx.service';
import { salesSelectSql } from '../../common/utils/sales';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../common/services/cache.service';
import { numifyDecimals } from '../../common/utils/decimal';
import {
  PlatformSettingService,
  UsageLimitAction,
} from '../../common/services/platform-setting.service';
import {
  AI_PRICE_MULTIPLIER_DEFAULT,
  AI_PRICE_MULTIPLIER_KEY,
} from '../ai/ai.constants';
import { LimitNotifierService } from '../billing/limit-notifier.service';
import { CompanyStatusService } from '../../common/services/company-status.service';
import { MailService } from '../../common/services/mail.service';
import { ObservabilityService } from '../../common/services/observability.service';
import {
} from '../../common/features/feature.constants';
import { ActivationStatus, Prisma } from '@prisma/client';
import { clampQuery } from '../../common/utils/search';
import { normalizePlanInput } from './plan-input';
import { planModuleKeys } from '../../common/features/resolve-modules';
import { escapeHtml } from '../../common/utils/escape-html';
import { COURIER_DISPLAY_NAME } from '../couriers/couriers.constants';
import { ModuleRef } from '@nestjs/core';
import { FeatureService } from '../../common/services/feature.service';
import { MODULE_REGISTRY, isModuleKey } from '../../common/features/feature.constants';

/** Safe BigInt → number for COUNT/SUM aggregates from $queryRawUnsafe. */
function n(v: unknown): number {
  if (typeof v === 'bigint') return Number(v);
  if (v === null || v === undefined) return 0;
  return Number(v);
}

/** Raw SUM(Decimal) → rounded 2dp number (raw queries return strings/Decimals). */
function money(v: unknown): number {
  return Math.round(n(v) * 100) / 100;
}

@Injectable()
export class SuperAdminService {
  private readonly logger = new Logger(SuperAdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly platformSetting: PlatformSettingService,
    private readonly limitNotifier: LimitNotifierService,
    private readonly cache: CacheService,
    private readonly companyStatus: CompanyStatusService,
    private readonly mail: MailService,
    private readonly observability: ObservabilityService,
    private readonly feature: FeatureService,
    private readonly moduleRef: ModuleRef,
    private readonly fx: FxService,
  ) {}

  /**
   * AI observability snapshot for a tenant. Delegates to
   * the shared ObservabilityService — the tenant `/api/ai/metrics` is JWT-scoped
   * to the caller's own company, so the super-admin needs this id-scoped variant.
   */
  async getClientMetrics(companyId: number, days?: number) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('Client not found');
    return this.observability.tenantMetrics(companyId, days);
  }

  async getSettings() {
    return {
      usageLimitAction: await this.platformSetting.getUsageLimitAction(),
      aiProvider: await this.platformSetting.get('ai_provider', 'anthropic'),
      aiAutonomousTier: await this.platformSetting.getAutonomousTier(),
      metaMessageRates: resolveRates(await this.platformSetting.get(MESSAGE_RATES_SETTING, '')),
    };
  }

  async updateSettings(
    usageLimitAction: UsageLimitAction | undefined,
    aiProvider?: 'anthropic' | 'openai',
    aiAutonomousTier?: 'fast' | 'smart',
    metaMessageRates?: Record<string, unknown>,
  ) {
    // Only write what was sent — a PATCH carrying only AI fields used to reset
    // the usage-limit policy to 'block'.
    if (usageLimitAction) await this.platformSetting.setUsageLimitAction(usageLimitAction);
    if (aiProvider) {
      await this.platformSetting.set('ai_provider', aiProvider);
    }
    if (aiAutonomousTier) {
      await this.platformSetting.setAutonomousTier(aiAutonomousTier);
    }
    if (metaMessageRates) {
      const current = resolveRates(await this.platformSetting.get(MESSAGE_RATES_SETTING, ''));
      let next;
      try {
        next = normalizeRatesInput(metaMessageRates, current);
      } catch (e) {
        throw new BadRequestException(e instanceof Error ? e.message : 'Invalid rates');
      }
      await this.platformSetting.set(MESSAGE_RATES_SETTING, JSON.stringify(next));
    }
    return this.getSettings();
  }

  async login(email: string, password: string, res: any) {
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user || user.role !== 'super_admin') {
      throw new UnauthorizedException('Invalid credentials');
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    const payload = {
      sub: user.id,
      companyId: null,
      role: 'super_admin',
      email: user.email,
    };

    const accessToken = this.jwt.sign(payload, {
      secret: this.config.get('JWT_SECRET'),
      expiresIn: '2h',
    });

    const refreshToken = this.jwt.sign(payload, {
      secret: this.config.get('JWT_REFRESH_SECRET'),
      expiresIn: '1d',
    });

    res.cookie('sa_refresh_token', refreshToken, {
      httpOnly: true,
      secure: this.config.get('NODE_ENV') === 'production',
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
      path: '/',
    });

    return { accessToken };
  }

  /**
   * Rehydrate a super-admin session from the httpOnly sa_refresh_token
   * cookie so a page reload / revisit doesn't force re-login (the access
   * token lives only in JS memory).
   */
  async refresh(refreshToken: string | undefined, res: any) {
    if (!refreshToken) throw new UnauthorizedException('No session');
    let payload: any;
    try {
      payload = this.jwt.verify(refreshToken, {
        secret: this.config.get('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid session');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });
    if (!user || user.role !== 'super_admin') {
      throw new UnauthorizedException('Invalid session');
    }
    const newPayload = {
      sub: user.id,
      companyId: null,
      role: 'super_admin',
      email: user.email,
    };
    const accessToken = this.jwt.sign(newPayload, {
      secret: this.config.get('JWT_SECRET'),
      expiresIn: '2h',
    });
    const newRefresh = this.jwt.sign(newPayload, {
      secret: this.config.get('JWT_REFRESH_SECRET'),
      expiresIn: '1d',
    });
    res.cookie('sa_refresh_token', newRefresh, {
      httpOnly: true,
      secure: this.config.get('NODE_ENV') === 'production',
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
      path: '/',
    });
    return { accessToken };
  }

  /** Clear the super-admin refresh cookie so logout actually ends the session. */
  logout(res: any) {
    res.clearCookie('sa_refresh_token', {
      httpOnly: true,
      secure: this.config.get('NODE_ENV') === 'production',
      sameSite: 'lax',
      path: '/',
    });
    return { message: 'Logged out' };
  }

  /**
   * Comprehensive super-admin dashboard payload — KPIs (counts + MRR + this-
   * month invoiced/paid + outstanding), 90-day signups trend, pending-
   * approvals widget, overdue-invoices widget, recent activity feed. Single
   * call, parallelized; all derived from existing tables (no schema change).
   */
  /** Platform AI price markup (raw micro-dollar cost x this = what tenants pay). */
  private async aiPriceMultiplier(): Promise<number> {
    return (
      parseFloat(
        await this.platformSetting.get(
          AI_PRICE_MULTIPLIER_KEY,
          AI_PRICE_MULTIPLIER_DEFAULT,
        ),
      ) || parseFloat(AI_PRICE_MULTIPLIER_DEFAULT)
    );
  }

  async getDashboard() {
    const now = new Date();
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    );
    const dayStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 86_400_000);
    const sevenDaysAgo = new Date(dayStart.getTime() - 6 * 86_400_000);
    const period = monthStart.toISOString().slice(0, 7); // YYYY-MM

    type Counts = { active: bigint; pending: bigint; suspended: bigint };
    type Money = { cur: string; v: any };

    // AI markup multiplier (raw micro-dollar cost x markup = what tenants pay).
    const aiMultiplier = await this.aiPriceMultiplier();

    const [
      counts,
      totalUsers,
      mrr,
      invoicedThisMonth,
      paidThisMonth,
      outstanding,
      newSignups,
      activeConvosToday,
      signups90d,
      pendingApprovals,
      overdueInvoices,
      recentActivity,
      tenantRows,
      convoVolume7d,
      aiSpendAgg,
      tenantsOnAi,
    ] = await Promise.all([
      this.prisma.$queryRawUnsafe<Counts[]>(
        `SELECT
           SUM(activation_status='active') active,
           SUM(activation_status='pending') pending,
           SUM(activation_status='suspended') suspended
         FROM companies`,
      ),
      this.prisma.user.count({ where: { role: { not: 'super_admin' } } }),
      // MRR: sum of monthly_price for active companies (the only ones being
      // billed). Decimal returned as string — sanitized below.
      this.prisma.$queryRawUnsafe<Money[]>(
        `SELECT UPPER(s.currency) cur, COALESCE(SUM(s.monthly_price), 0) v
         FROM companies c JOIN subscriptions s ON s.id = c.subscription_id
         WHERE c.activation_status = 'active'
         GROUP BY UPPER(s.currency)`,
      ),
      this.prisma.$queryRawUnsafe<Money[]>(
        `SELECT UPPER(COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(i.plan_snapshot, '$.currency')), 'null'), cs.currency, 'USD')) cur, COALESCE(SUM(i.amount), 0) v
         FROM invoices i JOIN companies ic ON ic.id = i.company_id LEFT JOIN subscriptions cs ON cs.id = ic.subscription_id
         WHERE i.created_at >= ? AND i.status <> 'cancelled'
         GROUP BY cur`,
        monthStart,
      ),
      this.prisma.$queryRawUnsafe<Money[]>(
        `SELECT UPPER(COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(i.plan_snapshot, '$.currency')), 'null'), cs.currency, 'USD')) cur, COALESCE(SUM(i.amount), 0) v
         FROM invoices i JOIN companies ic ON ic.id = i.company_id LEFT JOIN subscriptions cs ON cs.id = ic.subscription_id
         WHERE i.paid_at IS NOT NULL AND i.paid_at >= ?
         GROUP BY cur`,
        monthStart,
      ),
      this.prisma.$queryRawUnsafe<Money[]>(
        `SELECT UPPER(COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(i.plan_snapshot, '$.currency')), 'null'), cs.currency, 'USD')) cur, COALESCE(SUM(i.amount), 0) v
         FROM invoices i JOIN companies ic ON ic.id = i.company_id LEFT JOIN subscriptions cs ON cs.id = ic.subscription_id
         WHERE i.status IN ('pending','overdue')
         GROUP BY cur`,
      ),
      this.prisma.company.count({
        where: { created_at: { gte: monthStart } },
      }),
      // "Active conversations today" — counted from `conversations`
      // (last_message_at is maintained on every inbound/outbound message),
      // NOT by scanning the whole `messages` table. `messages` has no index on
      // `created_at`, so `... FROM messages WHERE created_at >= ?` was a FULL
      // TABLE SCAN that, under connection_limit=1 + pool_timeout=0, held the
      // single DB connection and hung the dashboard as the table grew.
      this.prisma.conversation.count({
        where: { deleted_at: null, last_message_at: { gte: dayStart } },
      }),
      // Signups per day for the trend chart. Backfilled to zero on the FE.
      this.prisma.$queryRawUnsafe<{ d: string; c: bigint }[]>(
        `SELECT DATE(created_at) d, COUNT(*) c
         FROM companies
         WHERE created_at >= ?
         GROUP BY DATE(created_at)
         ORDER BY d`,
        ninetyDaysAgo,
      ),
      this.prisma.company.findMany({
        where: { activation_status: 'pending' },
        orderBy: { created_at: 'desc' },
        take: 5,
        include: {
          users: {
            where: { role: 'owner' },
            select: { name: true, email: true },
            take: 1,
          },
        },
      }),
      this.prisma.$queryRawUnsafe<
        {
          id: number;
          invoice_number: string | null;
          company_id: number;
          company_name: string;
          amount: any;
          currency: string;
          due_date: Date;
          days_overdue: number;
        }[]
      >(
        `SELECT i.id, i.invoice_number, i.company_id, c.company_name,
                i.amount, UPPER(COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(i.plan_snapshot, '$.currency')), 'null'), cs.currency, 'USD')) currency, i.due_date,
                GREATEST(0, DATEDIFF(NOW(), i.due_date)) days_overdue
         FROM invoices i JOIN companies c ON c.id = i.company_id
         LEFT JOIN subscriptions cs ON cs.id = c.subscription_id
         WHERE i.status IN ('pending','overdue') AND i.due_date < NOW()
         ORDER BY i.due_date ASC
         LIMIT 5`,
      ),
      this.prisma.auditLog.findMany({
        orderBy: { created_at: 'desc' },
        take: 10,
        include: {
          user: { select: { name: true, email: true } },
        },
      }),
      // Per-tenant activity snapshot — top 8 by conversations today. One query
      // with correlated subqueries (users / convos-today / outstanding). Uses
      // conversations.last_message_at (indexed), never a messages scan.
      this.prisma.$queryRawUnsafe<
        {
          id: number;
          name: string;
          status: string;
          grace_until: Date | null;
          plan: string | null;
          monthly_price: any;
          currency: string | null;
          users: bigint;
          convos_today: bigint;
          outstanding: any;
        }[]
      >(
        `SELECT c.id, c.company_name name, c.activation_status status,
                c.grace_until, s.plan_name plan, COALESCE(s.monthly_price, 0) monthly_price, UPPER(s.currency) currency,
                (SELECT COUNT(*) FROM users u
                   WHERE u.company_id = c.id AND u.role <> 'super_admin') users,
                (SELECT COUNT(*) FROM conversations cv
                   WHERE cv.company_id = c.id AND cv.deleted_at IS NULL
                     AND cv.last_message_at >= ?) convos_today,
                (SELECT COALESCE(SUM(i.amount), 0) FROM invoices i
                   WHERE i.company_id = c.id AND i.status IN ('pending','overdue')) outstanding
         FROM companies c
         LEFT JOIN subscriptions s ON s.id = c.subscription_id
         ORDER BY convos_today DESC, c.company_name ASC
         LIMIT 8`,
        dayStart,
      ),
      // Active conversations per day for the last 7 days (volume widget).
      this.prisma.$queryRawUnsafe<{ d: string; c: bigint }[]>(
        `SELECT DATE(last_message_at) d, COUNT(*) c
         FROM conversations
         WHERE deleted_at IS NULL AND last_message_at >= ?
         GROUP BY DATE(last_message_at)
         ORDER BY d`,
        sevenDaysAgo,
      ),
      // AI spend this month: raw provider micro-dollars this period.
      this.prisma.usageMetering.aggregate({
        where: { period },
        _sum: { ai_cost_micros: true },
      }),
      // Tenants that used AI this month.
      this.prisma.usageMetering.count({
        where: { period, ai_requests: { gt: 0 } },
      }),
    ]);

    // Money is kept PER CURRENCY (plans can bill in USD, PKR, …) — never add
    // dollars to rupees. `approx` converts every currency into PKR with the
    // daily FX snapshot so there is still one rough total to glance at.
    const byCur = (rows: Money[]): Record<string, number> => {
      const out: Record<string, number> = {};
      for (const r of rows ?? []) {
        const v = Math.round(Number(r.v ?? 0) * 100) / 100;
        if (v) out[r.cur || 'USD'] = (out[r.cur || 'USD'] ?? 0) + v;
      }
      return out;
    };
    const dec = (rows: Money[]) =>
      Math.round((rows ?? []).reduce((a, r) => a + Number(r.v ?? 0), 0) * 100) / 100;
    const money = {
      mrr: byCur(mrr),
      invoicedThisMonth: byCur(invoicedThisMonth),
      paidThisMonth: byCur(paidThisMonth),
      outstanding: byCur(outstanding),
    };
    const allCur = new Set(Object.values(money).flatMap((m) => Object.keys(m)));
    let approx: Record<keyof typeof money, number> & { currency: string } | null = null;
    if (allCur.size > 1) {
      const day = new Date().toISOString().slice(0, 10);
      const rates: Record<string, number> = {};
      for (const c of Array.from(allCur)) rates[c] = await this.fx.rate(c, 'PKR', day).catch(() => 1);
      const conv = (m: Record<string, number>) =>
        Math.round(Object.entries(m).reduce((a, [c, v]) => a + v * (rates[c] ?? 1), 0));
      approx = {
        currency: 'PKR',
        mrr: conv(money.mrr),
        invoicedThisMonth: conv(money.invoicedThisMonth),
        paidThisMonth: conv(money.paidThisMonth),
        outstanding: conv(money.outstanding),
      };
    }

    // Money tiles sum plan prices — only meaningful when every active plan
    // bills in ONE currency. `currency` null = mixed (UI shows a note).
    const curRows = await this.prisma.$queryRawUnsafe<{ currency: string }[]>(
      `SELECT DISTINCT UPPER(s.currency) currency FROM companies c
         JOIN subscriptions s ON s.id = c.subscription_id
        WHERE c.activation_status = 'active'`,
    );
    const currency = curRows.length === 1 ? curRows[0].currency : curRows.length === 0 ? 'PKR' : null;

    return numifyDecimals({
      currency,
      money,
      approx,
      kpis: {
        totalClients:
          n(counts[0]?.active) +
          n(counts[0]?.pending) +
          n(counts[0]?.suspended),
        activeClients: n(counts[0]?.active),
        pendingClients: n(counts[0]?.pending),
        suspendedClients: n(counts[0]?.suspended),
        totalUsers,
        mrrUsd: dec(mrr),
        invoicedThisMonthUsd: dec(invoicedThisMonth),
        paidThisMonthUsd: dec(paidThisMonth),
        outstandingUsd: dec(outstanding),
        newSignupsThisMonth: newSignups,
        activeConversationsToday: activeConvosToday,
        aiSpendThisMonthUsd:
          Math.round(
            ((n(aiSpendAgg?._sum?.ai_cost_micros) * aiMultiplier) / 1_000_000) *
              100,
          ) / 100,
        tenantsOnAi,
      },
      tenants: tenantRows.map((t) => ({
        id: t.id,
        name: t.name,
        status: t.status,
        graceUntil: t.grace_until ? t.grace_until.toISOString() : null,
        plan: t.plan ?? null,
        monthlyPriceUsd: Math.round(Number(t.monthly_price ?? 0) * 100) / 100,
        currency: t.currency ?? 'USD',
        users: n(t.users),
        convosToday: n(t.convos_today),
        outstandingUsd: Math.round(Number(t.outstanding ?? 0) * 100) / 100,
      })),
      convoVolume7d: (() => {
        const m = new Map(
          convoVolume7d.map((r) => [String(r.d).slice(0, 10), n(r.c)]),
        );
        const out: Array<{ date: string; count: number }> = [];
        for (let i = 6; i >= 0; i--) {
          const d = new Date(dayStart.getTime() - i * 86_400_000);
          const key = d.toISOString().slice(0, 10);
          out.push({ date: key, count: m.get(key) ?? 0 });
        }
        return out;
      })(),
      signups90d: signups90d.map((r) => ({
        date: r.d,
        count: n(r.c),
      })),
      pendingApprovals: pendingApprovals.map((c) => ({
        id: c.id,
        name: c.company_name,
        createdAt: c.created_at.toISOString(),
        ownerName: c.users[0]?.name ?? null,
        ownerEmail: c.users[0]?.email ?? null,
      })),
      overdueInvoices: overdueInvoices.map((r) => ({
        id: r.id,
        invoiceNumber: r.invoice_number,
        companyId: r.company_id,
        companyName: r.company_name,
        amount: Math.round(Number(r.amount) * 100) / 100,
        currency: r.currency,
        dueDate: r.due_date.toISOString(),
        daysOverdue: Number(r.days_overdue),
      })),
      recentActivity: recentActivity.map((a) => ({
        id: a.id,
        action: a.action,
        entity: a.entity,
        entityId: a.entity_id,
        createdAt: a.created_at.toISOString(),
        userName: a.user?.name ?? null,
        userEmail: a.user?.email ?? null,
      })),
    });
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Commerce analytics (super-admin): overall + per-tenant sales, net sales,
  // fulfillment funnel and all-couriers performance. Definitions mirror the
  // tenant-facing /analytics/orders board so figures reconcile:
  //   • Sales bucket by ORDER date (shopify_created_at); money = total_price.
  //   • gross = Σ total_price; cancelled = where cancelled_at set;
  //     returned = non-cancelled whose shipment.status='returned';
  //     net = gross − cancelled − returned.
  //   • Fulfillment funnel + couriers bucket by the shipment's booked_at
  //     (index-backed) — "parcels dispatched in the window and their outcome".
  //   • Platform money totals are grouped BY CURRENCY (tenants may differ).
  // 5-min node-cached; grouped `company_id IN (...)` queries use the existing
  // composite indexes — no migration.
  // ──────────────────────────────────────────────────────────────────────────
  private resolveCommerceRange(fromISO?: string, toISO?: string) {
    const to = toISO ? new Date(toISO) : new Date();
    const from = fromISO
      ? new Date(fromISO)
      : new Date(to.getTime() - 30 * 86_400_000);
    if (isNaN(from.getTime()) || isNaN(to.getTime()) || from > to) {
      const t = new Date();
      return { from: new Date(t.getTime() - 30 * 86_400_000), to: t };
    }
    return { from, to };
  }

  async getCommerce(fromISO?: string, toISO?: string) {
    const { from, to } = this.resolveCommerceRange(fromISO, toISO);
    const key = `sa-commerce:${from.toISOString()}:${to.toISOString()}`;
    const hit = this.cache.get<unknown>(key);
    if (hit !== undefined) return hit;

    const companies = await this.prisma.company.findMany({
      select: { id: true, company_name: true },
    });
    const nameOf = new Map(companies.map((c) => [c.id, c.company_name]));
    const ids = companies.map((c) => c.id);
    if (ids.length === 0) {
      const empty = {
        range: { from: from.toISOString(), to: to.toISOString() },
        overall: { byCurrency: {}, counts: this.zeroCounts() },
        couriers: [],
        perTenant: [],
      };
      this.cache.set(key, empty, 300);
      return empty;
    }
    const inList = ids.join(',');

    const [salesRows, fulfRows, courierRows] = await Promise.all([
      // Sales cohort by order date, grouped per tenant.
      this.prisma.$queryRawUnsafe<Record<string, any>[]>(
        `SELECT o.company_id cid,
            ${salesSelectSql('o')},
            SUM(o.cancelled_at IS NULL)                            orders_active,
            MAX(o.currency)                                        currency
         FROM shopify_orders o
         WHERE o.company_id IN (${inList})
           AND o.shopify_created_at >= ? AND o.shopify_created_at <= ?
         GROUP BY o.company_id`,
        from,
        to,
      ),
      // Fulfillment funnel by booked window, grouped per tenant.
      this.prisma.$queryRawUnsafe<Record<string, any>[]>(
        `SELECT s.company_id cid,
            COUNT(*)                                               shipped,
            SUM(s.status='delivered')                              delivered,
            SUM(s.status='failed')                                 failed,
            SUM(s.status='returned')                               returned_cnt,
            SUM(s.status NOT IN ('delivered','failed','returned','cancelled')) in_transit,
            COALESCE(SUM(CASE WHEN s.status='delivered' THEN o.total_price END),0) delivered_amount,
            COALESCE(SUM(CASE WHEN s.status='delivered' AND s.courier_settled_at IS NULL     THEN o.total_outstanding END),0) cod_outstanding,
            COALESCE(SUM(CASE WHEN s.status='delivered' AND s.courier_settled_at IS NOT NULL THEN o.total_outstanding END),0) cod_collected
         FROM shipments s
         LEFT JOIN shopify_orders o
           ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
         WHERE s.company_id IN (${inList})
           AND s.booked_at >= ? AND s.booked_at <= ?
         GROUP BY s.company_id`,
        from,
        to,
      ),
      // Platform-wide courier performance by booked window.
      this.prisma.$queryRawUnsafe<Record<string, any>[]>(
        `SELECT s.courier_type courier,
            COUNT(*)                                               total,
            SUM(s.status='delivered')                              delivered,
            SUM(s.status='failed')                                 failed,
            SUM(s.status='returned')                               returned_cnt,
            SUM(s.status NOT IN ('delivered','failed','returned','cancelled')) in_transit,
            COALESCE(SUM(CASE WHEN s.status='delivered' THEN o.total_price END),0) delivered_amount,
            COALESCE(SUM(CASE WHEN s.status='delivered' AND s.courier_settled_at IS NULL THEN o.total_outstanding END),0) cod_outstanding
         FROM shipments s
         LEFT JOIN shopify_orders o
           ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
         WHERE s.company_id IN (${inList})
           AND s.booked_at >= ? AND s.booked_at <= ?
         GROUP BY s.courier_type
         ORDER BY delivered DESC`,
        from,
        to,
      ),
    ]);

    const fulfBy = new Map(fulfRows.map((r) => [n(r.cid), r]));

    const perTenant = salesRows
      .map((r) => {
        const cid = n(r.cid);
        const f = fulfBy.get(cid);
        const gross = money(r.gross);
        // Single sales definition (common/utils/sales.ts): Gross before discounts,
        // returns detected via rtoSql (received or returned/failed), not status alone.
        const discounts = money(r.discounts);
        const cancelled = money(r.cancelled);
        const returned = money(r.returned);
        const shipped = n(f?.shipped);
        const delivered = n(f?.delivered);
        return {
          id: cid,
          name: nameOf.get(cid) ?? `Company ${cid}`,
          currency: (r.currency as string | null) ?? null,
          gross,
          discounts,
          cancelled,
          returned,
          net: money(r.net),
          orders: n(r.orders),
          ordersActive: n(r.orders_active),
          shipped,
          delivered,
          failed: n(f?.failed),
          returnedCount: n(f?.returned_cnt),
          inTransit: n(f?.in_transit),
          deliveryRate:
            shipped > 0 ? Math.round((delivered / shipped) * 1000) / 10 : null,
          deliveredAmount: money(f?.delivered_amount),
          codOutstanding: money(f?.cod_outstanding),
        };
      })
      .filter((t) => t.orders > 0 || t.shipped > 0)
      .sort((a, b) => b.gross - a.gross);

    // Platform money grouped by currency; counts summed currency-agnostic.
    const byCurrency: Record<
      string,
      { gross: number; net: number; discounts: number; cancelled: number; returned: number; orders: number; ordersActive: number }
    > = {};
    for (const t of perTenant) {
      const cur = t.currency ?? 'PKR';
      const b = (byCurrency[cur] ??= {
        gross: 0,
        net: 0,
        discounts: 0,
        cancelled: 0,
        returned: 0,
        orders: 0,
        ordersActive: 0,
      });
      b.gross += t.gross;
      b.net += t.net;
      b.discounts += t.discounts;
      b.cancelled += t.cancelled;
      b.returned += t.returned;
      b.orders += t.orders;
      b.ordersActive += t.ordersActive;
    }
    for (const b of Object.values(byCurrency)) {
      b.gross = Math.round(b.gross * 100) / 100;
      b.net = Math.round(b.net * 100) / 100;
      b.discounts = Math.round(b.discounts * 100) / 100;
      b.cancelled = Math.round(b.cancelled * 100) / 100;
      b.returned = Math.round(b.returned * 100) / 100;
    }

    const counts = this.zeroCounts();
    for (const t of perTenant) {
      counts.shipped += t.shipped;
      counts.delivered += t.delivered;
      counts.failed += t.failed;
      counts.returned += t.returnedCount;
      counts.inTransit += t.inTransit;
      counts.orders += t.orders;
      counts.ordersActive += t.ordersActive;
    }
    counts.deliveryRate =
      counts.shipped > 0
        ? Math.round((counts.delivered / counts.shipped) * 1000) / 10
        : null;
    counts.returnRate =
      counts.shipped > 0
        ? Math.round((counts.returned / counts.shipped) * 1000) / 10
        : null;

    const couriers = courierRows.map((r) => {
      const code = String(r.courier ?? '');
      const total = n(r.total);
      const delivered = n(r.delivered);
      return {
        courier: code,
        courierName: (COURIER_DISPLAY_NAME as Record<string, string>)[code] ?? code,
        total,
        delivered,
        failed: n(r.failed),
        returned: n(r.returned_cnt),
        inTransit: n(r.in_transit),
        deliveryRate: total > 0 ? Math.round((delivered / total) * 1000) / 10 : null,
        deliveredAmount: money(r.delivered_amount),
        codOutstanding: money(r.cod_outstanding),
      };
    });

    const result = {
      range: { from: from.toISOString(), to: to.toISOString() },
      overall: { byCurrency, counts },
      couriers,
      perTenant,
    };
    this.cache.set(key, result, 300);
    return result;
  }

  private zeroCounts() {
    return {
      orders: 0,
      ordersActive: 0,
      shipped: 0,
      delivered: 0,
      failed: 0,
      returned: 0,
      inTransit: 0,
      deliveryRate: null as number | null,
      returnRate: null as number | null,
    };
  }

  /** Per-store + per-courier drill-down for ONE tenant (commerce). */
  async getTenantCommerce(companyId: number, fromISO?: string, toISO?: string) {
    const { from, to } = this.resolveCommerceRange(fromISO, toISO);
    const key = `sa-commerce-tenant:${companyId}:${from.toISOString()}:${to.toISOString()}`;
    const hit = this.cache.get<unknown>(key);
    if (hit !== undefined) return hit;

    const [storeRows, stores, courierRows] = await Promise.all([
      this.prisma.$queryRawUnsafe<Record<string, any>[]>(
        `SELECT o.shopify_store_id sid,
            ${salesSelectSql('o')},
            SUM(o.cancelled_at IS NULL)                            orders_active,
            MAX(o.currency)                                        currency
         FROM shopify_orders o
         WHERE o.company_id = ? AND o.shopify_created_at >= ? AND o.shopify_created_at <= ?
         GROUP BY o.shopify_store_id`,
        companyId,
        from,
        to,
      ),
      this.prisma.shopifyStore.findMany({
        where: { company_id: companyId },
        select: { id: true, label: true, shop_domain: true, provider: true },
      }),
      this.prisma.$queryRawUnsafe<Record<string, any>[]>(
        `SELECT s.courier_type courier,
            COUNT(*) total,
            SUM(s.status='delivered') delivered,
            SUM(s.status='failed') failed,
            SUM(s.status='returned') returned_cnt,
            SUM(s.status NOT IN ('delivered','failed','returned','cancelled')) in_transit,
            COALESCE(SUM(CASE WHEN s.status='delivered' THEN o.total_price END),0) delivered_amount,
            COALESCE(SUM(CASE WHEN s.status='delivered' AND s.courier_settled_at IS NULL THEN o.total_outstanding END),0) cod_outstanding
         FROM shipments s
         LEFT JOIN shopify_orders o
           ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
         WHERE s.company_id = ? AND s.booked_at >= ? AND s.booked_at <= ?
         GROUP BY s.courier_type
         ORDER BY delivered DESC`,
        companyId,
        from,
        to,
      ),
    ]);

    const storeMeta = new Map(stores.map((s) => [s.id, s]));
    const storePerf = storeRows
      .map((r) => {
        const sid = r.sid == null ? null : n(r.sid);
        const meta = sid != null ? storeMeta.get(sid) : undefined;
        const gross = money(r.gross);
        // Single sales definition (common/utils/sales.ts): Gross before discounts,
        // returns detected via rtoSql (received or returned/failed), not status alone.
        const discounts = money(r.discounts);
        const cancelled = money(r.cancelled);
        const returned = money(r.returned);
        return {
          storeId: sid,
          label: meta?.label || meta?.shop_domain || (sid == null ? 'Unassigned' : `Store ${sid}`),
          provider: meta?.provider ?? null,
          currency: (r.currency as string | null) ?? null,
          gross,
          discounts,
          cancelled,
          returned,
          net: money(r.net),
          orders: n(r.orders),
          ordersActive: n(r.orders_active),
        };
      })
      .sort((a, b) => b.gross - a.gross);

    const couriers = courierRows.map((r) => {
      const code = String(r.courier ?? '');
      const total = n(r.total);
      const delivered = n(r.delivered);
      return {
        courier: code,
        courierName: (COURIER_DISPLAY_NAME as Record<string, string>)[code] ?? code,
        total,
        delivered,
        failed: n(r.failed),
        returned: n(r.returned_cnt),
        inTransit: n(r.in_transit),
        deliveryRate: total > 0 ? Math.round((delivered / total) * 1000) / 10 : null,
        deliveredAmount: money(r.delivered_amount),
        codOutstanding: money(r.cod_outstanding),
      };
    });

    const result = { stores: storePerf, couriers };
    this.cache.set(key, result, 300);
    return result;
  }

  /**
   * Server-side filtered + paginated clients (search & filter conventions):
   * the page used to filter status/search over the current 20 rows only, so
   * "Pending 3" meant "3 on this page". `statusCounts` are global (with the
   * search applied) so the tab counts are true totals.
   */
  async getClients(page = 1, limit = 20, opts: { q?: string; status?: string; agencyId?: string } = {}) {
    const skip = (Math.max(1, page) - 1) * limit;
    const q = clampQuery(opts.q);
    const base: Prisma.CompanyWhereInput = q
      ? {
          OR: [
            { company_name: { contains: q } },
            ...(/^\d+$/.test(q) ? [{ id: Number(q) }] : []),
            { users: { some: { role: 'owner', email: { contains: q } } } },
          ],
        }
      : {};
    const status = ['pending', 'active', 'suspended'].includes(opts.status ?? '')
      ? (opts.status as ActivationStatus)
      : undefined;
    // Agency partners: 'none' = direct clients, a number = that agency's clients.
    const agencyWhere: Prisma.CompanyWhereInput | null =
      opts.agencyId === 'none' ? { agency_id: null } : Number(opts.agencyId) > 0 ? { agency_id: Number(opts.agencyId) } : null;
    const scoped: Prisma.CompanyWhereInput = agencyWhere ? { AND: [base, agencyWhere] } : base;
    const where: Prisma.CompanyWhereInput = status ? { AND: [scoped, { activation_status: status }] } : scoped;
    const [items, total, grouped] = await Promise.all([
      this.prisma.company.findMany({
        where,
        skip,
        take: limit,
        include: {
          subscription: true,
          // Owner email-confirmed state drives the Activate button.
          users: { where: { role: 'owner' }, select: { email: true, email_verified_at: true }, take: 1 },
          agency: { select: { id: true, name: true } },
        },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.company.count({ where }),
      this.prisma.company.groupBy({ by: ['activation_status'], where: scoped, _count: { _all: true } }),
    ]);
    const statusCounts: Record<string, number> = { all: 0, pending: 0, active: 0, suspended: 0 };
    for (const g of grouped) {
      statusCounts[g.activation_status] = g._count._all;
      statusCounts.all += g._count._all;
    }
    return numifyDecimals({ items, meta: { page, limit, total, statusCounts } });
  }

  async getClient(id: number) {
    const company = await this.prisma.company.findUnique({
      where: { id },
      include: {
        subscription: true,
        users: { select: { id: true, name: true, email: true, role: true, status: true } },
      },
    });
    if (!company) throw new NotFoundException('Company not found');
    return numifyDecimals(company);
  }

  /**
   * Expanded client profile payload — everything the new
   * /super-admin/clients/[id] page needs in a SINGLE call.
   * Sibling of getClient (kept intact for backward compat).
   */
  async getClientDetail(id: number) {
    const company = await this.prisma.company.findUnique({
      where: { id },
      include: {
        subscription: true,
        agency: { select: { id: true, name: true, status: true } },
        users: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            status: true,
            created_at: true,
            email_verified_at: true,
          },
          orderBy: { created_at: 'asc' },
        },
      },
    });
    if (!company) throw new NotFoundException('Company not found');

    const period = new Date().toISOString().slice(0, 7);

    const [
      activeContacts,
      totalContacts,
      templatesCount,
      activeUsersCount,
      openInvoicesAgg,
      windowOpenChats,
      messagesThisMonthAgg,
      conversationsThisMonthCount,
      usage,
      invoices,
      shopify,
      audit,
    ] = await Promise.all([
      this.prisma.contact.count({
        where: { company_id: id, deleted_at: null, status: { not: 'blocked' } },
      }),
      this.prisma.contact.count({
        where: { company_id: id, deleted_at: null },
      }),
      this.prisma.template.count({
        where: { company_id: id, deleted_at: null },
      }),
      this.prisma.user.count({
        where: { company_id: id, status: 'active' },
      }),
      this.prisma.invoice.aggregate({
        where: { company_id: id, status: { in: ['pending', 'overdue'] } },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.conversation.count({
        where: {
          company_id: id,
          deleted_at: null,
          window_expires_at: { gt: new Date() },
        },
      }),
      this.prisma.message.count({
        where: {
          company_id: id,
          direction: 'outbound',
          timestamp: {
            gte: new Date(`${period}-01T00:00:00.000Z`),
          },
        },
      }),
      this.prisma.conversation.count({
        where: {
          company_id: id,
          deleted_at: null,
          created_at: {
            gte: new Date(`${period}-01T00:00:00.000Z`),
          },
        },
      }),
      this.prisma.usageMetering.findUnique({
        where: { company_id_period: { company_id: id, period } },
      }),
      this.prisma.invoice.findMany({
        where: { company_id: id },
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.shopifyIntegration.findFirst({
        where: { company_id: id },
        select: {
          id: true,
          shop_domain: true,
          status: true,
          active_events: true,
          created_at: true,
        },
      }),
      this.prisma.auditLog.findMany({
        where: { company_id: id },
        orderBy: { created_at: 'desc' },
        take: 50,
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      }),
    ]);

    const monthlyPrice = Number(company.subscription?.monthly_price ?? 0);
    const mrrUsd =
      company.activation_status === 'active' ? monthlyPrice : 0;

    // Resolve the EFFECTIVE usage-limit-action (per-company override
    // takes precedence over platform default; mirrors PlanGuard).
    const effectiveUsageLimitAction =
      company.usage_limit_action ??
      (await this.platformSetting.getUsageLimitAction());

    // Multi-Store: live counts of connected stores/numbers for the allowances UI.
    const [connectedStores, numberCount] = await Promise.all([
      this.prisma.shopifyStore.findMany({
        where: { company_id: id, status: 'active' },
        select: {
          id: true,
          provider: true,
          label: true,
          shop_domain: true,
          base_url: true,
        },
        orderBy: { id: 'asc' },
      }),
      this.prisma.whatsAppNumber.count({
        where: { company_id: id, status: 'active' },
      }),
    ]);
    const storeCount = connectedStores.length;

    return numifyDecimals({
      company: {
        id: company.id,
        name: company.company_name,
        address: company.address,
        activation_status: company.activation_status,
        activated_at: company.activated_at,
        // What the signup came with (requested plan, UTM, referrer, phone).
        signup_meta: company.signup_meta,
        // Agency partners: who brought this client (null = direct).
        agency: company.agency,
        agency_linked_at: company.agency_linked_at,
        agency_access_enabled: company.agency_access_enabled,
        owner_email_verified: company.users.some((u) => u.role === 'owner' && !!u.email_verified_at),
        suspended_at: company.suspended_at,
        grace_until: company.grace_until,
        usage_limit_action: company.usage_limit_action,
        effective_usage_limit_action: effectiveUsageLimitAction,
        // AdSense on the tenant's public tracking pages (null = on by default).
        tracking_ads_enabled: company.tracking_ads_enabled,
        // App design for this workspace ('new' = redesigned app).
        ui_design: company.ui_design === 'new' ? 'new' : 'legacy',
        // Phase 4: per-client limit overrides + the resolved effective caps
        // (override ?? subscription default). Frontend shows the override
        // value as editable; falls back to the plan default when null.
        contact_limit_override: company.contact_limit_override,
        template_limit_override: company.template_limit_override,
        user_limit_override: company.user_limit_override,
        shopify_store_limit_override: company.shopify_store_limit_override,
        whatsapp_number_limit_override: company.whatsapp_number_limit_override,
        // Multi-Store: live connected counts for the allowances UI.
        shopify_store_count: storeCount,
        // Multi-store connections (shopify_stores) — the Integrations card
        // used to read only the legacy single-store fields and showed "Off"
        // for every tenant connected the multi-store way.
        connected_stores: connectedStores,
        whatsapp_number_count: numberCount,
        effective_limits: company.subscription
          ? {
              contact_limit:
                company.contact_limit_override ??
                company.subscription.contact_limit,
              template_limit:
                company.template_limit_override ??
                company.subscription.template_limit,
              user_limit:
                company.user_limit_override ??
                company.subscription.user_limit,
              shopify_store_limit:
                company.shopify_store_limit_override ??
                company.subscription.shopify_store_limit ??
                1,
              whatsapp_number_limit:
                company.whatsapp_number_limit_override ??
                company.subscription.whatsapp_number_limit ??
                1,
            }
          : null,
        logo_url: company.logo_url,
        timezone: company.timezone,
        invoice_import_enabled: company.invoice_import_enabled,
        invoice_import_format: company.invoice_import_format,
        // Per-tenant module access (super-admin granted).
        content_enabled: company.content_enabled,
        pr_enabled: company.pr_enabled,
        inventory_enabled: company.inventory_enabled,
        created_at: company.created_at,
        waba_id: company.waba_id,
        phone_number_id: company.phone_number_id,
        webhook_key: company.webhook_key,
        has_webhook_app_secret: !!company.webhook_app_secret_encrypted,
        shopify_webhook_key: company.shopify_webhook_key,
        has_shopify_webhook_secret: !!company.shopify_webhook_secret_encrypted,
        has_shopify_admin_token: !!company.shopify_admin_token_encrypted,
        default_country_code: company.default_country_code,
        onboarding_status: company.onboarding_status,
        // AI capabilities. premium_locked is the super-admin kill-switch; the
        // rest are the tenant's own choices, shown read-only so the admin sees
        // what locking will override.
        ai_premium_locked: company.ai_premium_locked,
        ai_autonomous_tier: company.ai_autonomous_tier,
        ai_vision_enabled: company.ai_vision_enabled,
        ai_voice_enabled: company.ai_voice_enabled,
      },
      subscription: company.subscription,
      users: company.users,
      snapshot: {
        period,
        // Name kept for old clients — the value is in `currency`, not USD.
        mrrUsd,
        currency: (company.subscription?.currency || 'PKR').toUpperCase(),
        activeContacts,
        totalContacts,
        templates: templatesCount,
        activeUsers: activeUsersCount,
        openInvoices: openInvoicesAgg._count._all,
        outstandingUsd: Number(openInvoicesAgg._sum.amount ?? 0),
        windowOpenChats,
        messagesThisMonth: messagesThisMonthAgg,
        conversationsThisMonth: conversationsThisMonthCount,
      },
      // The client-profile "Plan & limits" bars read usage.contacts_stored /
      // templates_used. Those must be the LIVE stored totals (cumulative vs
      // the cap), NOT the per-month usage_metering counters (which reset each
      // calendar month). Reuse the live counts already computed above.
      usage: {
        ...(usage ?? {}),
        contacts_stored: totalContacts,
        templates_used: templatesCount,
      },
      invoices,
      shopify,
      audit: audit.map((a) => ({
        id: a.id,
        action: a.action,
        entity: a.entity,
        entity_id: a.entity_id,
        ip_address: a.ip_address,
        metadata: a.metadata,
        created_at: a.created_at,
        user: a.user,
      })),
    });
  }

  async activateClient(id: number, opts: { force?: boolean } = {}) {
    const owner = await this.prisma.user.findFirst({
      where: { company_id: id, role: 'owner' },
      select: { email: true, name: true, email_verified_at: true },
    });
    // A workspace whose owner never confirmed their email can't be switched on
    // (unless the super-admin explicitly overrides, e.g. verified by phone).
    if (owner && !owner.email_verified_at && !opts.force) {
      throw new BadRequestException({
        message: `The owner (${owner.email}) hasn't confirmed their email yet.`,
        code: 'EMAIL_NOT_VERIFIED',
      });
    }
    const before = await this.prisma.company.findUnique({
      where: { id },
      select: { activation_status: true, company_name: true },
    });
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.company.findUnique({
        where: { id },
        select: { activated_at: true },
      });

      const company = await tx.company.update({
        where: { id },
        data: {
          activation_status: 'active',
          // Anchor the 30-day billing cycle on the FIRST activation only;
          // reactivations must not move it (cycle would drift).
          ...(existing?.activated_at ? {} : { activated_at: new Date() }),
          suspended_at: null,
        },
      });

      // Activate the owner user (a forced activation counts as verified).
      await tx.user.updateMany({
        where: { company_id: id, role: 'owner' },
        data: { status: 'active' },
      });
      if (opts.force) {
        await tx.user.updateMany({
          where: { company_id: id, role: 'owner', email_verified_at: null },
          data: { email_verified_at: new Date() },
        });
      }

      return company;
    }).then((company) => {
      this.companyStatus.invalidate(id); // resume outbound immediately
      this.feature.invalidate(id);
      // Tell the owner the workspace is on (first activation only — not on
      // every reactivation after a billing suspension).
      if (owner?.email && before?.activation_status === 'pending') {
        const appUrl = (this.config.get<string>('APP_URL') ?? '').replace(/\/$/, '');
        void this.mail.send(
          owner.email,
          'Your CodesApp workspace is on',
          `<p>Hi ${escapeHtml(owner.name)},</p>` +
            `<p><strong>${escapeHtml(before.company_name)}</strong> is now active on CodesApp.</p>` +
            `<p><a href="${appUrl}/login">Sign in</a> and connect your WhatsApp number to get started.</p>`,
        );
      }
      return company;
    });
  }

  async suspendClient(id: number) {
    const before = await this.prisma.company.findUnique({
      where: { id },
      select: { activation_status: true },
    });
    const updated = await this.prisma.company.update({
      where: { id },
      data: { activation_status: 'suspended', suspended_at: new Date() },
    });
    // Fire the suspension notice email only on a non-suspended → suspended
    // transition (don't re-spam if the super-admin clicks twice).
    if (before?.activation_status !== 'suspended') {
      this.limitNotifier.sendSuspensionEmail(id).catch(() => undefined);
    }
    this.companyStatus.invalidate(id); // pause outbound immediately
    return updated;
  }

  /**
   * Phase 4: persist per-client limit overrides. Each field is optional;
   * passing `null` clears the override (falls back to subscription default).
   * Invalidates the cached subscription so PlanGuard picks up the new caps
   * on the next request without waiting for the 5-minute TTL.
   */
  async setLimitOverrides(
    id: number,
    body: {
      contact_limit?: number | null;
      template_limit?: number | null;
      user_limit?: number | null;
      shopify_store_limit?: number | null;
      whatsapp_number_limit?: number | null;
    },
  ) {
    const company = await this.prisma.company.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('Company not found');

    const norm = (v: number | null | undefined): number | null => {
      if (v === null) return null;
      if (v === undefined) return undefined as unknown as null; // keep
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) {
        throw new BadRequestException('Limit override must be >= 0');
      }
      return Math.floor(n);
    };

    const data: Record<string, number | null> = {};
    if ('contact_limit' in body) {
      const v = norm(body.contact_limit ?? null);
      if (v !== (undefined as unknown as null))
        data.contact_limit_override = v;
    }
    if ('template_limit' in body) {
      const v = norm(body.template_limit ?? null);
      if (v !== (undefined as unknown as null))
        data.template_limit_override = v;
    }
    if ('user_limit' in body) {
      const v = norm(body.user_limit ?? null);
      if (v !== (undefined as unknown as null))
        data.user_limit_override = v;
    }
    if ('shopify_store_limit' in body) {
      const v = norm(body.shopify_store_limit ?? null);
      if (v !== (undefined as unknown as null))
        data.shopify_store_limit_override = v;
    }
    if ('whatsapp_number_limit' in body) {
      const v = norm(body.whatsapp_number_limit ?? null);
      if (v !== (undefined as unknown as null))
        data.whatsapp_number_limit_override = v;
    }

    const updated = await this.prisma.company.update({
      where: { id },
      data,
    });
    // Invalidate cached effective subscription so PlanGuard sees new caps now.
    this.feature.invalidate(id);
    return updated;
  }

  /**
   * Grant a delinquent company extra time: the auto-suspend cron skips it
   * while `grace_until` is in the future. Passing null clears the grace.
   * If the company is currently auto-suspended, granting future grace also
   * reactivates it so the owner regains access during the extension.
   */
  async grantGrace(id: number, until: Date | null) {
    const company = await this.prisma.company.findUnique({
      where: { id },
      select: { activation_status: true, suspended_at: true },
    });
    if (!company) throw new NotFoundException('Company not found');

    const reactivate =
      until !== null &&
      until > new Date() &&
      company.activation_status === 'suspended' &&
      !!company.suspended_at;

    const updated = await this.prisma.company.update({
      where: { id },
      data: {
        grace_until: until,
        ...(reactivate
          ? { activation_status: 'active', suspended_at: null }
          : {}),
      },
    });
    if (reactivate) this.companyStatus.invalidate(id);
    return updated;
  }

  // ── Plan-change / upgrade requests (super-admin review) ───────────────

  /** List plan-change requests (newest first), with company + plan names. */
  async listPlanRequests(status?: string) {
    const rows = await this.prisma.planChangeRequest.findMany({
      where: status ? { status } : {},
      orderBy: { id: 'desc' },
      take: 200,
      include: { company: { select: { id: true, company_name: true } } },
    });
    // Resolve plan names in one round-trip.
    const subIds = Array.from(
      new Set(
        rows
          .flatMap((r) => [r.requested_subscription_id, r.current_subscription_id])
          .filter((x): x is number => typeof x === 'number'),
      ),
    );
    const subs = subIds.length
      ? await this.prisma.subscription.findMany({
          where: { id: { in: subIds } },
          select: { id: true, plan_name: true },
        })
      : [];
    const nameOf = new Map(subs.map((s) => [s.id, s.plan_name]));
    return rows.map((r) => ({
      ...r,
      requestedPlanName: r.requested_subscription_id
        ? (nameOf.get(r.requested_subscription_id) ?? null)
        : null,
      currentPlanName: r.current_subscription_id
        ? (nameOf.get(r.current_subscription_id) ?? null)
        : null,
    }));
  }

  /**
   * Resolve a plan-change request. `approve` switches the company to the
   * requested plan (when one was specified) and invalidates the cached
   * subscription so PlanGuard/billing pick it up; `reject` just records it.
   * Emails the company owner either way (best-effort).
   */
  async resolvePlanRequest(
    id: number,
    action: 'approve' | 'reject',
    note?: string,
    planId?: number | null,
  ) {
    const req = await this.prisma.planChangeRequest.findUnique({
      where: { id },
    });
    if (!req) throw new NotFoundException('Request not found');
    if (req.status !== 'pending') {
      throw new BadRequestException('Request is already resolved.');
    }

    // "Let's discuss" requests carry no plan — approving one needs a plan picked.
    const targetId = req.requested_subscription_id ?? planId ?? null;
    if (action === 'approve') {
      if (!targetId) throw new BadRequestException('Pick the plan to move this workspace to.');
      const plan = await this.prisma.subscription.findUnique({ where: { id: targetId } });
      if (!plan) throw new BadRequestException('That plan no longer exists.');
      if (plan.archived_at) throw new BadRequestException('That plan is archived.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (action === 'approve' && targetId) {
        await tx.company.update({
          where: { id: req.company_id },
          data: { subscription_id: targetId },
        });
      }
      return tx.planChangeRequest.update({
        where: { id },
        data: {
          status: action === 'approve' ? 'approved' : 'rejected',
          requested_subscription_id: targetId ?? req.requested_subscription_id,
          resolved_at: new Date(),
          resolution_note: note?.trim().slice(0, 500) || null,
        },
      });
    });
    if (action === 'approve') {
      this.feature.invalidate(req.company_id);
      this.emitModulesUpdated(req.company_id, { plan: targetId });
    }

    // Notify the company owner (best-effort).
    const owner = await this.prisma.user.findFirst({
      where: { company_id: req.company_id, role: 'owner' },
      select: { email: true },
    });
    if (owner?.email) {
      void this.mail.send(
        owner.email,
        `Your plan-change request was ${updated.status}`,
        `<p>Your plan-change request has been <strong>${updated.status}</strong>.</p>` +
          (note ? `<p>${escapeHtml(note)}</p>` : '') +
          `<p>You can review your plan in Billing.</p>`,
      );
    }
    return updated;
  }

  /** Per-company override for usage-limit behavior. null → platform default. */
  async setUsageLimitAction(
    id: number,
    action: 'block' | 'warn_only' | null,
  ) {
    const updated = await this.prisma.company.update({
      where: { id },
      data: { usage_limit_action: action },
    });
    this.feature.invalidate(id); // PlanGuard caches usage-action 5 min
    return updated;
  }

  /** AdSense on this tenant's public tracking pages. null = default (on), false = off. */
  // Growth Lab (creative generation resold on CodesApp's keys).
  private static readonly GL_PROVIDERS = ['heygen', 'higgsfield', 'elevenlabs', 'openai', 'adlibrary'] as const;

  /** Provider switches, default monthly cap and this month's cost per tenant. */
  async growthLabOverview() {
    const period = new Date().toISOString().slice(0, 7);
    const providers: Record<string, string> = {};
    for (const p of SuperAdminService.GL_PROVIDERS) providers[p] = await this.platformSetting.get(`gl_provider_${p}`, 'on');
    const defaultCapCents = Number(await this.platformSetting.get('gl_default_gen_cap_cents', '15000')) || 15000;
    const rows = await this.prisma.glGenUsage.groupBy({ by: ['company_id', 'provider'], where: { period }, _sum: { cost_micros: true } });
    const granted = await this.feature.companiesWith('growth_lab').catch(() => new Set<number>());
    const ids = [...new Set([...rows.map((r) => r.company_id), ...granted])];
    const cos = ids.length
      ? await this.prisma.company.findMany({ where: { id: { in: ids } }, select: { id: true, company_name: true, gl_gen_cap_cents: true } })
      : [];
    const tenants = cos.map((c) => {
      const mine = rows.filter((r) => r.company_id === c.id);
      return {
        companyId: c.id,
        name: c.company_name,
        capCents: c.gl_gen_cap_cents,
        costMicros: mine.reduce((a, r) => a + Number(r._sum.cost_micros ?? 0), 0),
        byProvider: Object.fromEntries(mine.map((r) => [r.provider, Number(r._sum.cost_micros ?? 0)])),
      };
    });
    return { period, providers, defaultCapCents, tenants: tenants.sort((a, b) => b.costMicros - a.costMicros) };
  }

  async setGrowthLabPlatform(body: { providers?: Record<string, string>; defaultCapCents?: number }, actorId?: number) {
    for (const p of SuperAdminService.GL_PROVIDERS) {
      const v = body.providers?.[p];
      if (v === 'on' || v === 'off') await this.platformSetting.set(`gl_provider_${p}`, v);
    }
    if (typeof body.defaultCapCents === 'number' && body.defaultCapCents >= 0 && body.defaultCapCents <= 10_000_000) {
      await this.platformSetting.set('gl_default_gen_cap_cents', String(Math.round(body.defaultCapCents)));
    }
    await this.prisma.auditLog
      .create({ data: { user_id: actorId ?? null, company_id: null, action: 'super_admin.growth_lab_platform', entity: 'platform', entity_id: 0, metadata: JSON.parse(JSON.stringify(body)) } })
      .catch(() => undefined);
    return this.growthLabOverview();
  }

  async setGrowthLabCap(id: number, capCents: number | null, actorId?: number) {
    const company = await this.prisma.company.findUnique({ where: { id }, select: { id: true } });
    if (!company) throw new NotFoundException('Company not found');
    const v = capCents == null ? null : Math.max(0, Math.min(10_000_000, Math.round(capCents)));
    await this.prisma.company.update({ where: { id }, data: { gl_gen_cap_cents: v } });
    await this.prisma.auditLog
      .create({ data: { user_id: actorId ?? null, company_id: null, action: 'super_admin.growth_lab_cap', entity: 'company', entity_id: id, metadata: { capCents: v } } })
      .catch(() => undefined);
    return { ok: true, gl_gen_cap_cents: v };
  }

  /** App design for one workspace: 'new' = redesigned app, 'legacy' = current. */
  async setDesign(id: number, design: 'new' | 'legacy', actorId?: number) {
    const company = await this.prisma.company.findUnique({ where: { id }, select: { id: true } });
    if (!company) throw new NotFoundException('Company not found');
    await this.prisma.company.update({ where: { id }, data: { ui_design: design === 'new' ? 'new' : null } });
    await this.prisma.auditLog
      .create({ data: { user_id: actorId ?? null, company_id: null, action: 'super_admin.design', entity: 'company', entity_id: id, metadata: { design } } })
      .catch((err: Error) => this.logger.warn(`design audit failed: ${err.message}`));
    try {
      const { InboxGateway } = require('../inbox/inbox.gateway');
      const gw = this.moduleRef.get(InboxGateway, { strict: false });
      // Open apps reload /auth/me on this event and switch design at once.
      gw?.emitToCompany(id, 'company.updated', { design });
    } catch {
      /* socket push is best-effort */
    }
    return { ok: true, ui_design: design };
  }

  async setTrackingAds(id: number, enabled: boolean | null, actorId?: number) {
    const company = await this.prisma.company.findUnique({ where: { id }, select: { id: true } });
    if (!company) throw new NotFoundException('Company not found');
    await this.prisma.company.update({ where: { id }, data: { tracking_ads_enabled: enabled } });
    await this.prisma.auditLog
      .create({
        data: {
          user_id: actorId ?? null,
          company_id: null,
          action: 'super_admin.tracking_ads',
          entity: 'company',
          entity_id: id,
          metadata: { enabled },
        },
      })
      .catch((err: Error) => this.logger.warn(`tracking_ads audit failed: ${err.message}`));
    return { ok: true, tracking_ads_enabled: enabled };
  }

  /**
   * Invoice import: enable the feature for a tenant + set the coded parser
   * format id (null = enabled but "contact CodesApp to configure"). Because
   * every tenant's statement is a different format, the parser is coded by us
   * and selected here.
   */
  async setInvoiceImport(
    id: number,
    opts: { enabled?: boolean; format?: string | null },
  ) {
    const company = await this.prisma.company.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('Company not found');
    const data: {
      invoice_import_enabled?: boolean;
      invoice_import_format?: string | null;
    } = {};
    if (opts.enabled !== undefined) data.invoice_import_enabled = opts.enabled;
    if (opts.format !== undefined) data.invoice_import_format = opts.format;
    await this.prisma.company.update({ where: { id }, data });
    return { ok: true };
  }

  /** Registry-driven module list + effective state for the client page. */
  async getModules(id: number) {
    const company = await this.prisma.company.findUnique({
      where: { id },
      select: {
        id: true,
        feature_overrides: true,
        content_enabled: true,
        pr_enabled: true,
        inventory_enabled: true,
        subscription: { select: { plan_name: true, modules: true } },
      },
    });
    if (!company) throw new NotFoundException('Company not found');
    const eff = FeatureService.resolve({ ...company, planModules: company.subscription?.modules });
    const raw = (company.feature_overrides ?? {}) as Record<string, unknown>;
    return {
      modules: MODULE_REGISTRY.map((m) => ({
        key: m.key,
        label: m.label,
        description: m.description,
        group: m.group,
        parent: m.parent ?? null,
        enabled: eff.modules[m.key],
        // override = set on this workspace · plan = included in its plan ·
        // legacy = old per-company column · off
        source: eff.source[m.key],
        granted: m.legacyColumn
          ? raw[m.key] === 'on' || (raw[m.key] !== 'off' && !!company[m.legacyColumn])
          : raw[m.key] === 'on',
      })),
      callsMaxAgents: eff.callsMaxAgents,
      planName: company.subscription?.plan_name ?? null,
    };
  }

  /**
   * Per-tenant MODULE GRANTS (super-admin authoritative). `patch` maps a
   * registry key → boolean, plus optional `calls_max_agents` (number | null).
   * Content/PR/Inventory also write their legacy companies.*_enabled column
   * (and drop any stale override) so there is one truth. Audited + pushed
   * live to the tenant's open sessions.
   */
  async setModuleAccess(
    id: number,
    patch: Record<string, unknown>,
    actorId?: number,
  ) {
    const company = await this.prisma.company.findUnique({
      where: { id },
      select: { id: true, feature_overrides: true },
    });
    if (!company) throw new NotFoundException('Company not found');
    const overrides = {
      ...((company.feature_overrides ?? {}) as Record<string, unknown>),
    };
    const data: Record<string, unknown> = {};
    const changed: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(patch ?? {})) {
      if (k === 'calls_max_agents') {
        const n = v === null || v === '' ? null : Number(v);
        if (n !== null && (!Number.isFinite(n) || n < 0 || n > 1000)) {
          throw new BadRequestException('calls_max_agents must be 0-1000 or null');
        }
        if (n === null || n === 0) delete overrides.calls_max_agents;
        else overrides.calls_max_agents = Math.floor(n);
        changed[k] = n;
        continue;
      }
      if (!isModuleKey(k) || (typeof v !== 'boolean' && v !== null)) continue;
      const def = MODULE_REGISTRY.find((m) => m.key === k)!;
      if (v === null) {
        // "Follow the plan": drop the per-workspace setting (and the legacy
        // column, so the plan's modules decide).
        delete overrides[k];
        if (def.legacyColumn) data[def.legacyColumn] = false;
      } else if (def.legacyColumn) {
        // Keep the legacy column in step AND store the override — a plan that
        // includes the module must not switch it back on after an explicit off.
        data[def.legacyColumn] = v;
        overrides[k] = v ? 'on' : 'off';
      } else {
        overrides[k] = v ? 'on' : 'off';
      }
      changed[k] = v;
    }
    if (!Object.keys(changed).length) {
      throw new BadRequestException('Nothing to change');
    }
    await this.prisma.company.update({
      where: { id },
      data: { ...data, feature_overrides: overrides as never },
    });
    this.feature.invalidate(id);
    await this.prisma.auditLog
      .create({
        data: {
          user_id: actorId ?? null,
          company_id: null,
          action: 'super_admin.module_access',
          entity: 'company',
          entity_id: id,
          metadata: { targetCompanyId: id, changed } as never,
        },
      })
      .catch((err: Error) =>
        this.logger.warn(`module-access audit log failed (non-fatal): ${err.message}`),
      );
    try {
      const { InboxGateway } = require('../inbox/inbox.gateway');
      const gw = this.moduleRef.get(InboxGateway, { strict: false });
      gw?.emitToCompany(id, 'company.modules.updated', { changed });
    } catch {
      /* socket push is best-effort */
    }
    return this.getModules(id);
  }

  /**
   * Per-tenant premium-AI kill-switch. Vision/voice/tier are now TENANT-owned
   * (Settings → AI); the super-admin keeps only this surgical override. When
   * `premiumLocked` is true the tenant is forced back to baseline (Standard
   * tier, no vision, no voice) — resolved in common/utils/ai-capabilities.ts —
   * regardless of what they selected. Used for abuse / non-payment.
   */
  async setAiCapabilities(id: number, caps: { premiumLocked?: boolean }) {
    const company = await this.prisma.company.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('Company not found');

    const data: { ai_premium_locked?: boolean } = {};
    if (caps.premiumLocked !== undefined) {
      data.ai_premium_locked = caps.premiumLocked;
    }

    const updated = await this.prisma.company.update({
      where: { id },
      data,
      select: { ai_premium_locked: true },
    });
    // PlanGuard caches the subscription; AI gate reads the company row live, but
    // bust the sub cache to be consistent with the other per-company overrides.
    this.feature.invalidate(id);
    return updated;
  }

  /**
   * Create a one-off invoice against a client. Distinct from the
   * activation-anchored 30-day cycle (which is `generateDueInvoices` owned).
   * Invoice number is namespaced `INV-{companyId}-OFF-{yymmdd-hhmmss}` so it
   * never collides with the cycle invoices `INV-{companyId}-{cycleStartYYYYMMDD}`.
   * Status starts `pending`; due_date defaults to issue + 7d like the cycle.
   */
  async createOneOffInvoice(
    companyId: number,
    data: {
      amount: number;
      description?: string | null;
      dueDate?: string | null;
    },
  ) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('Company not found');

    const amt = Number(data.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new BadRequestException('Amount must be > 0');
    }

    const now = new Date();
    const ts =
      now.toISOString().slice(2, 10).replace(/-/g, '') +
      '-' +
      now.toISOString().slice(11, 19).replace(/:/g, '');
    const invoiceNumber = `INV-${companyId}-OFF-${ts}`;

    const due =
      data.dueDate && data.dueDate.length > 0
        ? new Date(data.dueDate)
        : new Date(now.getTime() + 7 * 86_400_000);

    const created = await this.prisma.invoice.create({
      data: {
        company_id: companyId,
        amount: amt,
        status: 'pending',
        due_date: due,
        invoice_number: invoiceNumber,
        description: data.description?.trim() || null,
        period: null,
      },
    });

    return numifyDecimals(created);
  }

  async deleteClient(id: number) {
    const company = await this.prisma.company.findUnique({ where: { id } });
    if (!company) throw new NotFoundException('Company not found');

    // Cascade via Prisma relations — order matters due to FKs
    await this.prisma.$transaction([
      // CodesApp-owned customer registry is NEVER deleted — only marked as
      // "tenant gone". Its order metrics were already snapshotted onto the row,
      // so #orders / LTV / AOV survive the shopify_orders delete below. This
      // MUST run before company.delete but the table has no FK, so order is
      // otherwise free.
      this.prisma.customer.updateMany({
        where: { origin_company_id: id, origin_company_deleted_at: null },
        data: { origin_company_deleted_at: new Date() },
      }),
      this.prisma.message.deleteMany({ where: { company_id: id } }),
      this.prisma.conversation.deleteMany({ where: { company_id: id } }),
      this.prisma.contact.deleteMany({ where: { company_id: id } }),
      this.prisma.template.deleteMany({ where: { company_id: id } }),
      this.prisma.bot.deleteMany({ where: { company_id: id } }),
      this.prisma.broadcast.deleteMany({ where: { company_id: id } }),
      this.prisma.webhookLog.deleteMany({ where: { company_id: id } }),
      this.prisma.webhookEndpoint.deleteMany({ where: { company_id: id } }),
      this.prisma.invoice.deleteMany({ where: { company_id: id } }),
      this.prisma.apiKey.deleteMany({ where: { company_id: id } }),
      this.prisma.apiSend.deleteMany({ where: { company_id: id } }),
      this.prisma.auditLog.deleteMany({ where: { company_id: id } }),
      this.prisma.usageMetering.deleteMany({ where: { company_id: id } }),
      this.prisma.shopifyIntegration.deleteMany({ where: { company_id: id } }),
      this.prisma.user.deleteMany({ where: { company_id: id } }),
      this.prisma.company.delete({ where: { id } }),
    ]);

    return { message: 'Company deleted' };
  }

  /** Every plan + how many workspaces are on it (archived plans included). */
  async getPlans() {
    const [plans, counts] = await Promise.all([
      this.prisma.subscription.findMany({ orderBy: [{ display_order: 'asc' }, { id: 'asc' }] }),
      this.prisma.company.groupBy({ by: ['subscription_id'], _count: { _all: true } }),
    ]);
    const byPlan = new Map(counts.map((c) => [c.subscription_id, c._count._all]));
    return numifyDecimals(
      plans.map((p) => ({ ...p, modules: planModuleKeys(p.modules), client_count: byPlan.get(p.id) ?? 0 })),
    );
  }

  /** Validate via the ONE plan validator (plan-input.ts); 400 lists every problem. */
  private planData(input: Record<string, unknown>, partial: boolean) {
    const r = normalizePlanInput(input, partial);
    if (!r.ok) throw new BadRequestException(r.errors.join(' · '));
    return r.data;
  }

  async createPlan(input: Record<string, unknown>) {
    const data = this.planData(input, false);
    const created = await this.prisma.subscription.create({ data: data as Prisma.SubscriptionCreateInput });
    this.feature.invalidatePricing();
    return numifyDecimals(created);
  }

  async updatePlan(id: number, input: Record<string, unknown>) {
    const existing = await this.prisma.subscription.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException('Plan not found');
    const data = this.planData(input, true);
    const updated = await this.prisma.subscription.update({
      where: { id },
      data: data as Prisma.SubscriptionUpdateInput,
    });
    // Limits, flags, modules and price apply to every workspace on the plan
    // right away — drop their cached gates in web AND worker.
    await this.feature.invalidatePlan(id);
    return numifyDecimals(updated);
  }

  /** Make `id` the plan every new signup is put on (exactly one default). */
  async setDefaultPlan(id: number) {
    const plan = await this.prisma.subscription.findUnique({ where: { id } });
    if (!plan) throw new NotFoundException('Plan not found');
    if (plan.archived_at) throw new BadRequestException('Unarchive the plan before making it the default.');
    await this.prisma.$transaction([
      this.prisma.subscription.updateMany({ where: { is_default: true }, data: { is_default: false } }),
      this.prisma.subscription.update({ where: { id }, data: { is_default: true } }),
    ]);
    return this.getPlans();
  }

  /**
   * Archive = hidden from pricing + plan requests; workspaces already on it
   * keep it. Plans are never deleted (companies FK RESTRICT + invoice history).
   */
  async setPlanArchived(id: number, archived: boolean) {
    const plan = await this.prisma.subscription.findUnique({ where: { id } });
    if (!plan) throw new NotFoundException('Plan not found');
    if (archived && plan.is_default) {
      throw new BadRequestException('This is the default signup plan. Make another plan the default first.');
    }
    await this.prisma.subscription.update({
      where: { id },
      data: archived
        ? { archived_at: new Date(), is_public: false, is_highlighted: false }
        : { archived_at: null },
    });
    this.feature.invalidatePricing();
    return this.getPlans();
  }

  /** Move a workspace to another plan directly (no tenant request needed). Audited. */
  async assignPlan(companyId: number, subscriptionId: number, actorId?: number) {
    const [company, plan] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: companyId }, select: { id: true, subscription_id: true } }),
      this.prisma.subscription.findUnique({ where: { id: subscriptionId } }),
    ]);
    if (!company) throw new NotFoundException('Company not found');
    if (!plan) throw new NotFoundException('Plan not found');
    if (plan.archived_at) throw new BadRequestException('That plan is archived.');
    if (company.subscription_id === subscriptionId) return { ok: true, unchanged: true };
    await this.prisma.$transaction(async (tx) => {
      await tx.company.update({ where: { id: companyId }, data: { subscription_id: subscriptionId } });
      // Any pending tenant request is now moot.
      await tx.planChangeRequest.updateMany({
        where: { company_id: companyId, status: 'pending' },
        data: { status: 'cancelled', resolved_at: new Date(), resolution_note: 'Plan changed by CodesApp' },
      });
    });
    this.feature.invalidate(companyId);
    this.emitModulesUpdated(companyId, { plan: plan.plan_name });
    await this.prisma.auditLog
      .create({
        data: {
          user_id: actorId ?? null,
          company_id: null,
          action: 'super_admin.plan_assigned',
          entity: 'company',
          entity_id: companyId,
          metadata: { from: company.subscription_id, to: subscriptionId, plan: plan.plan_name } as never,
        },
      })
      .catch((err: Error) => this.logger.warn(`plan-assign audit log failed (non-fatal): ${err.message}`));
    return { ok: true, unchanged: false };
  }

  private emitModulesUpdated(companyId: number, changed: Record<string, unknown>) {
    try {
      const { InboxGateway } = require('../inbox/inbox.gateway');
      const gw = this.moduleRef.get(InboxGateway, { strict: false });
      gw?.emitToCompany(companyId, 'company.modules.updated', { changed });
    } catch {
      /* socket push is best-effort */
    }
  }

  /** Server-side status/search filter (was a per-page client filter). */
  async getInvoices(page = 1, limit = 20, opts: { status?: string; q?: string } = {}) {
    const skip = (Math.max(1, page) - 1) * limit;
    const q = clampQuery(opts.q);
    const and: Prisma.InvoiceWhereInput[] = [];
    if (opts.status === 'unpaid') and.push({ status: { in: ['pending', 'overdue'] } });
    else if (opts.status && ['pending', 'overdue', 'paid', 'cancelled'].includes(opts.status)) {
      and.push({ status: opts.status as Prisma.InvoiceWhereInput['status'] } as Prisma.InvoiceWhereInput);
    }
    if (q) {
      and.push({
        OR: [{ invoice_number: { contains: q } }, { company: { company_name: { contains: q } } }],
      });
    }
    const where: Prisma.InvoiceWhereInput = and.length ? { AND: and } : {};
    const [items, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        skip,
        take: limit,
        include: { company: { select: { company_name: true, subscription: { select: { currency: true } } } } },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return numifyDecimals({ items, meta: { page, limit, total } });
  }

  async getUsage() {
    const period = new Date().toISOString().slice(0, 7);

    // Company-driven (NOT usage_metering-driven) so that:
    //  (a) contacts/templates show LIVE cumulative totals — the per-month
    //      counters reset each calendar month and showed e.g. "8" for a tenant
    //      that actually stores 2,399 contacts;
    //  (b) tenants with NO activity in the current month still appear (a
    //      usage_metering row only exists once something is metered this month).
    // messages/webhooks/conversations remain this-month consumption counters.
    const [companies, contactGroups, templateGroups, usageRows] =
      await Promise.all([
        this.prisma.company.findMany({
          select: {
            id: true,
            company_name: true,
            subscription: true,
          },
          orderBy: { company_name: 'asc' },
        }),
        this.prisma.contact.groupBy({
          by: ['company_id'],
          where: { deleted_at: null },
          _count: { _all: true },
        }),
        this.prisma.template.groupBy({
          by: ['company_id'],
          where: { deleted_at: null },
          _count: { _all: true },
        }),
        this.prisma.usageMetering.findMany({ where: { period } }),
      ]);

    const contactMap = new Map(
      contactGroups.map((g) => [g.company_id, g._count._all]),
    );
    const templateMap = new Map(
      templateGroups.map((g) => [g.company_id, g._count._all]),
    );
    const usageMap = new Map(usageRows.map((u) => [u.company_id, u]));

    // AI spend is stored RAW in micro-dollars; the tenant is billed
    // raw x platform markup (see AiMeteringService). Show both so an operator
    // can see the provider cost and what the tenant is charged for it.
    const multiplier = await this.aiPriceMultiplier();

    const rows = companies.map((c) => {
      const u = usageMap.get(c.id);
      return {
        // company id is unique per row → safe stable React key
        id: c.id,
        company_id: c.id,
        period,
        messages_sent: u?.messages_sent ?? 0,
        contacts_stored: contactMap.get(c.id) ?? 0, // LIVE cumulative
        templates_used: templateMap.get(c.id) ?? 0, // LIVE cumulative
        webhook_calls: u?.webhook_calls ?? 0,
        conversations_opened: u?.conversations_opened ?? 0,
        // AI usage this month (raw provider cost + what the tenant is billed).
        ai_requests: u?.ai_requests ?? 0,
        ai_cost_micros: Number(u?.ai_cost_micros ?? 0),
        ai_billed_cents: Math.round(
          (Number(u?.ai_cost_micros ?? 0) * multiplier) / 10000,
        ),
        company: {
          company_name: c.company_name,
          subscription: c.subscription,
        },
      };
    });

    return numifyDecimals(rows);
  }

  /**
   * Server-side filtered audit log: free text (action / entity / user name or
   * email), exact action prefix, entity, and an inclusive from/to range. It
   * used to filter the current 50 rows client-side only.
   */
  async getAuditLogs(
    page = 1,
    limit = 50,
    opts: { q?: string; entity?: string; from?: string; to?: string } = {},
  ) {
    const skip = (Math.max(1, page) - 1) * limit;
    const q = clampQuery(opts.q);
    const and: Prisma.AuditLogWhereInput[] = [];
    if (q) {
      and.push({
        OR: [
          { action: { contains: q } },
          { entity: { contains: q } },
          { user: { is: { name: { contains: q } } } },
          { user: { is: { email: { contains: q } } } },
          ...(/^\d+$/.test(q) ? [{ entity_id: Number(q) }, { company_id: Number(q) }] : []),
        ],
      });
    }
    if (opts.entity) and.push({ entity: opts.entity.slice(0, 64) });
    const from = opts.from ? new Date(opts.from) : null;
    const to = opts.to ? new Date(opts.to) : null;
    if (from && !Number.isNaN(from.getTime())) and.push({ created_at: { gte: from } });
    if (to && !Number.isNaN(to.getTime())) and.push({ created_at: { lte: to } });
    const where: Prisma.AuditLogWhereInput = and.length ? { AND: and } : {};
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        include: { user: { select: { name: true, email: true } } },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items, meta: { page, limit, total } };
  }

  async impersonate(companyId: number, actingAdminId: number) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: { users: { where: { role: 'owner' }, take: 1 } },
    });
    if (!company) throw new NotFoundException('Company not found');

    const owner = company.users[0];
    const payload = {
      sub: owner.id,
      companyId,
      role: owner.role,
      email: owner.email,
      tv: owner.token_version,
      impersonated: true,
    };

    // Audit log — best-effort (user_id FK may fail if schema not yet migrated)
    await this.prisma.auditLog.create({
      data: {
        user_id: actingAdminId,
        company_id: null,
        action: 'super_admin.impersonate',
        entity: 'company',
        entity_id: companyId,
        metadata: { targetCompanyId: companyId },
      },
    }).catch((err: Error) =>
      this.logger.warn(`impersonate audit log failed (non-fatal): ${err.message}`),
    );

    const token = this.jwt.sign(payload, {
      secret: this.config.get('JWT_SECRET'),
      expiresIn: '1h',
    });

    return { impersonationToken: token };
  }
}
