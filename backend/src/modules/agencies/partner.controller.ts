import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { Request, Response } from 'express';
import { RateLimit, RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { clientIp } from '../../common/utils/ip-match';
import { LoginDto } from '../auth/dto/login.dto';
import { AGENCY_REFRESH_COOKIE, AgencyAuthService, AgencyCtx } from './agency-auth.service';
import { AgencyService } from './agency.service';
import { AgencyOwnerOnly, PartnerJwtGuard } from './partner-jwt.guard';

type AgencyReq = Request & { agency: AgencyCtx };

/**
 * Agency partner portal API (/api/partner/*). Separate login; every read is
 * scoped to the caller's agency inside AgencyService.
 */
@Controller('partner')
export class PartnerController {
  constructor(
    private readonly auth: AgencyAuthService,
    private readonly agencies: AgencyService,
  ) {}

  @Post('auth/login')
  @UseGuards(RateLimitGuard)
  @RateLimit('agency-login', 15, 600)
  login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    return this.auth.login(dto.email, dto.password, res);
  }

  /** Public "become a partner" application (super-admin approves it). */
  @Post('apply')
  @UseGuards(RateLimitGuard)
  @RateLimit('agency-apply', 5, 3600)
  apply(@Req() req: Request, @Body() body: Record<string, unknown>) {
    return this.agencies.apply(body ?? {}, clientIp(req));
  }

  @Post('auth/refresh')
  @UseGuards(RateLimitGuard)
  @RateLimit('agency-refresh', 60, 600)
  refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.refresh((req as any).cookies?.[AGENCY_REFRESH_COOKIE], res);
  }

  @Post('auth/logout')
  logout(@Res({ passthrough: true }) res: Response) {
    return this.auth.logout(res);
  }

  @Post('auth/change-password')
  @UseGuards(PartnerJwtGuard)
  changePassword(@Req() req: AgencyReq, @Body() body: { current?: string; next?: string }) {
    return this.agencies.changePassword(req.agency, String(body?.current ?? ''), String(body?.next ?? ''));
  }

  @Get('me')
  @UseGuards(PartnerJwtGuard)
  me(@Req() req: AgencyReq) {
    return this.agencies.me(req.agency);
  }

  @Get('clients')
  @UseGuards(PartnerJwtGuard)
  clients(@Req() req: AgencyReq, @Query() q: { search?: string; status?: string; page?: string; limit?: string }) {
    return this.agencies.listClients(req.agency, { search: q.search, status: q.status, page: Number(q.page), limit: Number(q.limit) });
  }

  @Get('clients/:id')
  @UseGuards(PartnerJwtGuard)
  client(@Req() req: AgencyReq, @Param('id', ParseIntPipe) id: number) {
    return this.agencies.clientDetail(req.agency, id);
  }

  @Post('clients/:id/open')
  @UseGuards(PartnerJwtGuard, RateLimitGuard)
  @RateLimit('agency-open', 30, 600)
  open(@Req() req: AgencyReq, @Param('id', ParseIntPipe) id: number) {
    return this.agencies.openWorkspace(req.agency, id, clientIp(req));
  }

  @Get('commissions/export')
  @UseGuards(PartnerJwtGuard)
  async exportCommissions(@Req() req: AgencyReq, @Res() res: Response) {
    const csv = await this.agencies.commissionsCsv(req.agency.agencyId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="commissions.csv"');
    res.send(csv);
  }

  @Get('commissions')
  @UseGuards(PartnerJwtGuard)
  commissions(@Req() req: AgencyReq, @Query() q: { status?: string; page?: string; limit?: string }) {
    return this.agencies.commissions(req.agency, { status: q.status, page: Number(q.page), limit: Number(q.limit) });
  }

  @Get('team')
  @UseGuards(PartnerJwtGuard)
  team(@Req() req: AgencyReq) {
    return this.agencies.team(req.agency);
  }

  @Post('team')
  @UseGuards(PartnerJwtGuard)
  @AgencyOwnerOnly()
  addMember(@Req() req: AgencyReq, @Body() body: { name?: string; email?: string }) {
    return this.agencies.addTeamMember(req.agency, body ?? {});
  }

  @Delete('team/:userId')
  @UseGuards(PartnerJwtGuard)
  @AgencyOwnerOnly()
  removeMember(@Req() req: AgencyReq, @Param('userId', ParseIntPipe) userId: number) {
    return this.agencies.removeTeamMember(req.agency, userId);
  }
}
