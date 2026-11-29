import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Response } from 'express';
import { SuperAdminIpGuard } from '../../common/guards/super-admin-ip.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RateLimit, RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { SalesAgentService, type SalesConfigData } from './sales-agent.service';

const ids = (v: unknown): number[] =>
  Array.isArray(v) ? v.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0) : [];

/** Super-admin → Sales autopilot. */
@Controller('super-admin/sales')
@UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
@Roles('super_admin')
export class SalesAgentController {
  constructor(private readonly sales: SalesAgentService) {}

  @Get('overview')
  overview() {
    return this.sales.overview();
  }

  @Get('queue')
  queue() {
    return this.sales.queue();
  }

  @Get('whatsapp')
  whatsapp() {
    return this.sales.whatsappToSend();
  }

  @Post('messages/approve')
  approve(@Body() body: { ids?: unknown }) {
    return this.sales.approve(ids(body?.ids));
  }

  @Post('messages/skip')
  skip(@Body() body: { ids?: unknown }) {
    return this.sales.skip(ids(body?.ids));
  }

  @Patch('messages/:id')
  edit(@Param('id', ParseIntPipe) id: number, @Body() body: { subject?: string; body?: string }) {
    return this.sales.editMessage(id, body ?? {});
  }

  @Post('messages/:id/whatsapp-sent')
  waSent(@Param('id', ParseIntPipe) id: number) {
    return this.sales.markWhatsappSent(id);
  }

  @Get('leads')
  leads(@Query('stage') stage?: string, @Query('q') q?: string, @Query('page') page?: string) {
    return this.sales.listLeads({ stage, search: q, page: Number(page) });
  }

  @Post('leads')
  add(@Body() body: { urls?: unknown }) {
    const urls = Array.isArray(body?.urls) ? body.urls.map(String) : String(body?.urls ?? '').split(/[\s,]+/);
    return this.sales.addManual(urls.filter(Boolean));
  }

  @Get('leads/:id')
  lead(@Param('id', ParseIntPipe) id: number) {
    return this.sales.getLead(id);
  }

  @Patch('leads/:id')
  updateLead(@Param('id', ParseIntPipe) id: number, @Body() body: { stage?: string; notes?: string }) {
    return this.sales.updateLead(id, body ?? {});
  }

  @Post('leads/:id/redraft')
  redraft(@Param('id', ParseIntPipe) id: number) {
    return this.sales.redraft(id);
  }

  @Get('config')
  async config() {
    return (await this.sales.overview()).config;
  }

  @Put('config')
  saveConfig(@Body() body: Partial<SalesConfigData>) {
    return this.sales.updateConfig(body ?? {});
  }

  /** Run one cycle now (find + check + draft; sends only when the autopilot is on). */
  @Post('run')
  run() {
    return this.sales.tick(true);
  }
}

/** Public one-click unsubscribe from outreach emails. */
@Controller('public/sales')
export class SalesUnsubscribeController {
  constructor(private readonly sales: SalesAgentService) {}

  @Get('unsubscribe')
  @UseGuards(RateLimitGuard)
  @RateLimit('sales-unsub', 30, 600)
  async unsubGet(@Query('t') t: string, @Res() res: Response) {
    const ok = await this.sales.unsubscribe(t);
    res
      .status(ok ? 200 : 400)
      .type('html')
      .send(
        `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribe</title>` +
          `<body style="font:16px/1.5 Arial,sans-serif;max-width:520px;margin:15vh auto;padding:0 20px;color:#0e1a2b">` +
          (ok
            ? `<h1 style="font-size:24px">You're unsubscribed</h1><p>CodesApp won't email you again. Sorry for the interruption.</p>`
            : `<h1 style="font-size:24px">Link not valid</h1><p>Reply to the email with "unsubscribe" and we'll remove you.</p>`) +
          `</body>`,
      );
  }

  /** RFC 8058 one-click (List-Unsubscribe-Post). */
  @Post('unsubscribe')
  @UseGuards(RateLimitGuard)
  @RateLimit('sales-unsub', 30, 600)
  async unsubPost(@Query('t') t: string) {
    return { ok: await this.sales.unsubscribe(t) };
  }
}
