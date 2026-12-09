import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { SuperAdminIpGuard } from '../../common/guards/super-admin-ip.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AgencyService } from './agency.service';

/** Super-admin → Agencies. JWT → SuperAdminIp → Roles super_admin. */
@Controller('super-admin')
@UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
@Roles('super_admin')
export class AgenciesSuperAdminController {
  constructor(private readonly agencies: AgencyService) {}

  @Get('agencies/options')
  options() {
    return this.agencies.adminOptions();
  }

  @Get('agencies')
  list() {
    return this.agencies.adminList();
  }

  @Post('agencies')
  create(@Body() body: any, @CurrentUser() u: { userId: number }) {
    return this.agencies.adminCreate(body ?? {}, u.userId);
  }

  @Get('agencies/:id')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.agencies.adminGet(id);
  }

  @Patch('agencies/:id')
  update(@Param('id', ParseIntPipe) id: number, @Body() body: any, @CurrentUser() u: { userId: number }) {
    return this.agencies.adminUpdate(id, body ?? {}, u.userId);
  }

  @Post('agencies/:id/approve')
  approve(@Param('id', ParseIntPipe) id: number, @Body() body: { commissionPct?: number }, @CurrentUser() u: { userId: number }) {
    return this.agencies.adminApprove(id, body ?? {}, u.userId);
  }

  @Post('agencies/:id/reject')
  reject(@Param('id', ParseIntPipe) id: number, @Body() body: { reason?: string }, @CurrentUser() u: { userId: number }) {
    return this.agencies.adminReject(id, body ?? {}, u.userId);
  }

  @Post('agencies/:id/users')
  addUser(@Param('id', ParseIntPipe) id: number, @Body() body: any, @CurrentUser() u: { userId: number }) {
    return this.agencies.adminAddUser(id, body ?? {}, u.userId);
  }

  @Post('agencies/:id/users/:userId/:action')
  userAction(
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) userId: number,
    @Param('action') action: string,
    @CurrentUser() u: { userId: number },
  ) {
    return this.agencies.adminUserAction(id, userId, action, u.userId);
  }

  @Get('agencies/:id/commissions')
  commissions(@Param('id', ParseIntPipe) id: number, @Query() q: { status?: string; page?: string; limit?: string }) {
    return this.agencies.adminCommissions(id, { status: q.status, page: Number(q.page), limit: Number(q.limit) });
  }

  @Post('agencies/:id/payouts')
  payout(@Param('id', ParseIntPipe) id: number, @Body() body: { commissionIds?: number[]; ref?: string }, @CurrentUser() u: { userId: number }) {
    return this.agencies.adminPayout(id, body ?? {}, u.userId);
  }

  @Patch('clients/:id/agency')
  link(@Param('id', ParseIntPipe) id: number, @Body() body: { agencyId?: number | null }, @CurrentUser() u: { userId: number }) {
    const a = body?.agencyId;
    return this.agencies.adminLinkClient(id, a === null || a === undefined ? null : Number(a), u.userId);
  }
}
