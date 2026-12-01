import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Response } from 'express';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AnalyticsService } from './analytics.service';
import { DateRangeDto } from './dtos/date-range.dto';
import { DashboardDto } from './dtos/dashboard.dto';
import { ModuleGuard } from '../../common/guards/module.guard';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { INBOX_ROLES, PRIVILEGED, isPrivileged } from '../../common/auth/roles';

@Controller('analytics')
// Every route needs a role: locked roles (member, finance, hr...) never reach
// company analytics. Money, plan and cost routes are owner/admin only.
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...INBOX_ROLES)
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  /**
   * Power-BI-style one-shot endpoint feeding the new dashboard page. Returns
   * KPIs (with previous-period comparison), trend series, funnel, status
   * breakdown, hourly heatmap, agent leaderboard, top contacts, cost, usage.
   * Range-aware via `from`/`to`. The older overview/funnel/agents endpoints
   * are kept for backward compat but the UI no longer uses them.
   */
  @Get('dashboard')
  @Roles(...PRIVILEGED)
  dashboard(
    @CurrentUser() user: { companyId: number },
    @Query() dto: DashboardDto,
  ) {
    return this.analytics.dashboard(user.companyId, dto);
  }

  @Get('overview')
  @Roles(...PRIVILEGED)
  overview(
    @CurrentUser() user: { companyId: number },
    @Query() dto: DateRangeDto,
  ) {
    return this.analytics.overview(user.companyId, dto);
  }

  @Get('funnel')
  @Roles(...PRIVILEGED)
  funnel(
    @CurrentUser() user: { companyId: number },
    @Query() dto: DateRangeDto,
  ) {
    return this.analytics.funnel(user.companyId, dto);
  }

  // ── Agent Performance report (OWNER/ADMIN only) ─────────────────────────
  // Per-agent: orders confirmed / addresses corrected / cancelled + customer
  // contact + orders created & value + delivery. Static routes BEFORE the
  // `:userId` param route so they aren't shadowed.
  @Get('agents-report')
  @Roles(...PRIVILEGED)
  agentsReport(
    @CurrentUser() user: { companyId: number },
    @Query() dto: DateRangeDto,
  ) {
    return this.analytics.agentsReport(user.companyId, dto);
  }

  @Get('agents-report/export')
  @Roles(...PRIVILEGED)
  async agentsReportExport(
    @CurrentUser() user: { companyId: number },
    @Query() dto: DateRangeDto,
    @Res() res: Response,
  ) {
    const csv = await this.analytics.agentsReportCsv(user.companyId, dto);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="agent-performance.csv"');
    res.send(csv);
  }

  @Get('agents-report/:userId/activity')
  @Roles(...PRIVILEGED)
  agentActivityFeed(
    @CurrentUser() user: { companyId: number },
    @Param('userId', ParseIntPipe) userId: number,
    @Query() dto: DateRangeDto,
  ) {
    return this.analytics.agentActivityFeed(user.companyId, userId, dto);
  }

  // Orders analytics board: sales / delivery / courier / agent KPIs with
  // previous-period comparison, driven by shopify_orders + shipments.
  @Get('orders')
  async orders(
    @CurrentUser() user: { companyId: number; role: string },
    @Query() dto: DashboardDto,
  ) {
    const data = await this.analytics.ordersAnalytics(user.companyId, dto);
    // Agents get order + delivery COUNTS only — company money and every
    // colleague's sales stay with owners/admins.
    return isPrivileged(user.role) ? data : redactOrdersMoney(data);
  }

  // Per-product inventory analytics dashboard (sell-through, turnover, GMROI,
  // ABC/Pareto star products, dead stock, return rate, reorder). OWNER/ADMIN.
  @Get('inventory-product')
  @RequireModule('inventory')
  @Roles(...PRIVILEGED)
  inventoryProduct(
    @CurrentUser() user: { companyId: number },
    @Query() dto: DashboardDto,
  ) {
    return this.analytics.inventoryProductAnalytics(user.companyId, dto);
  }

  @Get('conversation-cost')
  @Roles(...PRIVILEGED)
  conversationCost(
    @CurrentUser() user: { companyId: number },
    @Query() dto: DateRangeDto,
  ) {
    return this.analytics.conversationCost(user.companyId, dto);
  }

  @Get('usage')
  @Roles(...PRIVILEGED)
  usage(@CurrentUser() user: { companyId: number }) {
    return this.analytics.usage(user.companyId);
  }

  // Click-to-WhatsApp ad attribution: chats/contacts/orders per ad or post.
  @Get('ad-attribution')
  @Roles(...PRIVILEGED)
  adAttribution(@CurrentUser() user: { companyId: number }) {
    return this.analytics.adAttribution(user.companyId);
  }

  @Get('broadcasts/:id')
  broadcast(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.analytics.broadcast(user.companyId, id);
  }
}

/** Strip money from an orders-analytics payload (agents see counts only). */
function redactOrdersMoney<T extends Record<string, any>>(d: T): T {
  const nullKpi = { value: null, prev: null, deltaPct: null };
  const MONEY_KPIS = ['gross', 'net', 'sales', 'salesActive', 'deliveredAmount', 'failedAmount'];
  const kpis = { ...(d.kpis ?? {}) };
  for (const k of MONEY_KPIS) if (k in kpis) kpis[k] = nullKpi;
  return {
    ...d,
    moneyHidden: true,
    kpis,
    salesBreakdown: null,
    salesBreakdownPrev: null,
    delivery: { ...(d.delivery ?? {}), codOutstanding: null, codCollected: null },
    byAgent: [],
    trend: Array.isArray(d.trend)
      ? d.trend.map((t: Record<string, unknown>) => ({ bucket: t.bucket, orders: t.orders }))
      : [],
    storeSplit: Array.isArray(d.storeSplit)
      ? d.storeSplit.map((s: Record<string, unknown>) => ({
          storeId: s.storeId, label: s.label, isPrimary: s.isPrimary, orders: s.orders,
          shipped: s.shipped, delivered: s.delivered, deliveryRate: s.deliveryRate,
        }))
      : [],
  };
}
