import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request, Response } from 'express';
import { SuperAdminService } from './super-admin.service';
import { SuperAdminIpGuard } from '../../common/guards/super-admin-ip.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit, RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { LoginDto } from '../auth/dto/login.dto';
import { MODULE_REGISTRY } from '../../common/features/feature.constants';

@Controller('super-admin')
export class SuperAdminController {
  constructor(private readonly superAdminService: SuperAdminService) {}

  // Super admin login — IP guard only
  @Post('auth/login')
  @UseGuards(RateLimitGuard)
  @RateLimit('sa-login', 10, 900)
  @UseGuards(SuperAdminIpGuard)
  login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.superAdminService.login(dto.email, dto.password, res);
  }

  // Rehydrate session from sa_refresh_token cookie — IP guard only.
  @Post('auth/refresh')
  @UseGuards(SuperAdminIpGuard)
  refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.superAdminService.refresh(
      (req as any).cookies?.['sa_refresh_token'],
      res,
    );
  }

  // Clear the sa_refresh_token cookie — IP guard only. Tenant /auth/logout
  // only clears the tenant refresh_token, leaving the super-admin session
  // alive (and the login page would silently rehydrate it).
  @Post('auth/logout')
  @UseGuards(SuperAdminIpGuard)
  logout(@Res({ passthrough: true }) res: Response) {
    return this.superAdminService.logout(res);
  }

  // All other routes: JWT + IP + Role
  @Get('dashboard')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  getDashboard() {
    return this.superAdminService.getDashboard();
  }

  @Get('commerce')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  getCommerce(@Query('from') from?: string, @Query('to') to?: string) {
    return this.superAdminService.getCommerce(from, to);
  }

  @Get('commerce/tenant/:id')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  getTenantCommerce(
    @Param('id', ParseIntPipe) id: number,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.superAdminService.getTenantCommerce(id, from, to);
  }

  @Get('clients')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  getClients(
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 20,
    @Query('q') q?: string,
    @Query('status') status?: string,
  ) {
    return this.superAdminService.getClients(page, Math.min(100, limit), { q, status });
  }

  @Get('clients/:id')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  getClient(@Param('id', ParseIntPipe) id: number) {
    return this.superAdminService.getClient(id);
  }

  // Expanded payload for the client profile page (Phase 2 redesign).
  // Sibling of getClient — kept separate so existing callers stay intact.
  @Get('clients/:id/detail')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  getClientDetail(@Param('id', ParseIntPipe) id: number) {
    return this.superAdminService.getClientDetail(id);
  }

  @Patch('clients/:id/activate')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  activateClient(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { force?: boolean } = {},
  ) {
    // force = activate even though the owner hasn't confirmed their email.
    return this.superAdminService.activateClient(id, { force: body?.force === true });
  }

  // Move a workspace to another plan directly. body: { subscriptionId }
  @Patch('clients/:id/plan')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  assignPlan(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { subscriptionId?: number },
    @CurrentUser() actor: { userId: number },
  ) {
    const sid = Number(body?.subscriptionId);
    if (!Number.isInteger(sid) || sid <= 0) {
      throw new BadRequestException('subscriptionId is required');
    }
    return this.superAdminService.assignPlan(id, sid, actor?.userId);
  }

  @Patch('clients/:id/suspend')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  suspendClient(@Param('id', ParseIntPipe) id: number) {
    return this.superAdminService.suspendClient(id);
  }

  // Grant a delinquent client extra time. body: { until: ISO string | null }
  @Patch('clients/:id/grace')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  grantGrace(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { until?: string | null },
  ) {
    const until =
      body?.until === null || body?.until === undefined || body.until === ''
        ? null
        : new Date(body.until);
    return this.superAdminService.grantGrace(id, until);
  }

  // Plan-change / upgrade requests review queue.
  @Get('plan-requests')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  listPlanRequests(@Query('status') status?: string) {
    return this.superAdminService.listPlanRequests(status);
  }

  @Patch('plan-requests/:id')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  resolvePlanRequest(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { action: 'approve' | 'reject'; note?: string; planId?: number | null },
  ) {
    if (body?.action !== 'approve' && body?.action !== 'reject') {
      throw new BadRequestException("action must be 'approve' or 'reject'");
    }
    const planId = Number(body?.planId);
    return this.superAdminService.resolvePlanRequest(
      id,
      body.action,
      typeof body?.note === 'string' ? body.note : undefined,
      Number.isInteger(planId) && planId > 0 ? planId : null,
    );
  }

  // Per-company limit overrides (Phase 4). Each field is optional and
  // `null` clears the override (falls back to the subscription default).
  // body: { contact_limit?: number|null, template_limit?: number|null, user_limit?: number|null }
  @Patch('clients/:id/limits')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  setLimitOverrides(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      contact_limit?: number | null;
      template_limit?: number | null;
      user_limit?: number | null;
    },
  ) {
    return this.superAdminService.setLimitOverrides(id, body);
  }

  // Per-company usage-limit override. body: { action: 'block'|'warn_only'|null }
  @Patch('clients/:id/usage-limit-action')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  setUsageLimitAction(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { action?: 'block' | 'warn_only' | null },
  ) {
    const action =
      body?.action === 'block' || body?.action === 'warn_only'
        ? body.action
        : null;
    return this.superAdminService.setUsageLimitAction(id, action);
  }

  // Per-tenant premium-AI kill-switch. body: { premiumLocked?: boolean }
  // (vision/voice/tier are now tenant-owned in Settings → AI.)
  @Patch('clients/:id/ai-capabilities')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  setAiCapabilities(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { premiumLocked?: boolean },
  ) {
    const caps: { premiumLocked?: boolean } = {};
    if (typeof body?.premiumLocked === 'boolean') {
      caps.premiumLocked = body.premiumLocked;
    }
    return this.superAdminService.setAiCapabilities(id, caps);
  }

  // Invoice import: enable the feature for a tenant + set the coded parser
  // format ('' / null = enabled but not yet configured → "contact CodesApp").
  @Patch('clients/:id/invoice-import')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  setInvoiceImport(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { enabled?: boolean; format?: string | null },
  ) {
    return this.superAdminService.setInvoiceImport(id, {
      enabled: typeof body?.enabled === 'boolean' ? body.enabled : undefined,
      format: body?.format === undefined ? undefined : body.format || null,
    });
  }

  // Per-tenant MODULE GRANTS (registry-driven: growth, attendance, payroll,
  // commissions, pack, calls, leaderboard, couriers, tickets, content, pr,
  // inventory, growth_publish) + calls_max_agents. Audited.
  @Get('clients/:id/modules')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  getModules(@Param('id', ParseIntPipe) id: number) {
    return this.superAdminService.getModules(id);
  }

  @Patch('clients/:id/module-access')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  setModuleAccess(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
    @CurrentUser() actor: { userId: number },
  ) {
    return this.superAdminService.setModuleAccess(id, body ?? {}, actor?.userId);
  }

  // AI observability snapshot for a tenant.
  @Get('clients/:id/metrics')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  getClientMetrics(
    @Param('id', ParseIntPipe) id: number,
    @Query('days') days?: string,
  ) {
    const d = days ? parseInt(days, 10) : undefined;
    return this.superAdminService.getClientMetrics(id, d);
  }

  @Get('settings')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  getSettings() {
    return this.superAdminService.getSettings();
  }

  @Patch('settings')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  updateSettings(
    @Body()
    body: {
      usageLimitAction?: string;
      aiProvider?: string;
      aiAutonomousTier?: string;
    },
  ) {
    const action =
      body?.usageLimitAction === 'warn_only'
        ? 'warn_only'
        : body?.usageLimitAction === 'block'
          ? 'block'
          : undefined;
    const aiProvider =
      body?.aiProvider === 'openai'
        ? 'openai'
        : body?.aiProvider === 'anthropic'
          ? 'anthropic'
          : undefined;
    const aiAutonomousTier =
      body?.aiAutonomousTier === 'smart'
        ? 'smart'
        : body?.aiAutonomousTier === 'fast'
          ? 'fast'
          : undefined;
    return this.superAdminService.updateSettings(
      action,
      aiProvider,
      aiAutonomousTier,
    );
  }

  // Create a one-off invoice against this client (off-cycle billing).
  // body: { amount: number, description?: string, dueDate?: ISO string }
  @Post('clients/:id/invoices')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  createOneOffInvoice(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: { amount: number; description?: string; dueDate?: string },
  ) {
    return this.superAdminService.createOneOffInvoice(id, body);
  }

  @Delete('clients/:id')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  deleteClient(@Param('id', ParseIntPipe) id: number) {
    return this.superAdminService.deleteClient(id);
  }

  // CodesApp-owned customer registry (platform asset; survives tenant delete).
  @Get('customers')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  listCustomers(
    @Query('q') q?: string,
    @Query('sort') sort?: string,
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 25,
  ) {
    return this.superAdminService.listCustomers({ q, sort, page, limit });
  }

  @Get('customers/export')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  async exportCustomers(
    // No `passthrough` — send the raw CSV directly so the global
    // ResponseInterceptor doesn't wrap it in the { success, data } envelope.
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('sort') sort?: string,
  ) {
    const csv = await this.superAdminService.exportCustomers({ q, sort });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="codesapp-customers.csv"',
    );
    res.send(csv);
  }

  // Module list for the plan editor's "Included modules" checklist.
  @Get('module-registry')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  moduleRegistry() {
    return MODULE_REGISTRY.map((m) => ({
      key: m.key,
      label: m.label,
      description: m.description,
      group: m.group,
      parent: m.parent ?? null,
    }));
  }

  @Get('plans')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  getPlans() {
    return this.superAdminService.getPlans();
  }

  @Post('plans')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  createPlan(@Body() body: any) {
    return this.superAdminService.createPlan(body);
  }

  @Patch('plans/:id')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  updatePlan(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.superAdminService.updatePlan(id, body);
  }

  // The plan new signups land on (exactly one).
  @Post('plans/:id/default')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  setDefaultPlan(@Param('id', ParseIntPipe) id: number) {
    return this.superAdminService.setDefaultPlan(id);
  }

  // body: { archived: boolean }. Archived = hidden from pricing + requests.
  @Post('plans/:id/archive')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  archivePlan(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { archived?: boolean },
  ) {
    return this.superAdminService.setPlanArchived(id, body?.archived !== false);
  }

  @Get('invoices')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  getInvoices(
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 20,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    return this.superAdminService.getInvoices(page, Math.min(100, limit), { status, q });
  }

  @Get('usage')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  getUsage() {
    return this.superAdminService.getUsage();
  }

  @Get('audit-logs')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  getAuditLogs(
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 50,
    @Query('q') q?: string,
    @Query('entity') entity?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.superAdminService.getAuditLogs(page, Math.min(200, limit), { q, entity, from, to });
  }

  @Post('impersonate/:companyId')
  @UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
  @Roles('super_admin')
  impersonate(
    @Param('companyId', ParseIntPipe) companyId: number,
    @CurrentUser() user: { userId: number },
  ) {
    return this.superAdminService.impersonate(companyId, user.userId);
  }
}
