import { Body, Controller, Get, Headers, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { PublicService } from './public.service';
import { PublicLeadInput, PublicLeadsService } from './public-leads.service';
import { PublicOtpService } from './public-otp.service';
import { RateLimit, RateLimitGuard } from '../../common/guards/rate-limit.guard';

/**
 * UNAUTHENTICATED public catalog. No JWT by design — these endpoints serve
 * the marketing pages (apps.codentra.pk landing + codentra.pk, server-side).
 * Lives under the `/api` global prefix (→ `/api/public/*`); never add
 * tenant/JWT data here.
 */
@Controller('public')
export class PublicController {
  constructor(
    private readonly publicService: PublicService,
    private readonly leads: PublicLeadsService,
    private readonly otp: PublicOtpService,
  ) {}

  @Get('pricing')
  pricing() {
    return this.publicService.getPricing();
  }

  /** codentra.pk contact form → Codentra's own CRM. HMAC-signed (see PublicLeadsService). */
  @Post('leads')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit('public-leads', 60, 600)
  async lead(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-codentra-timestamp') ts: string | undefined,
    @Headers('x-codentra-signature') sig: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    this.leads.verify(req.rawBody, ts, sig);
    return this.leads.intake((body ?? {}) as PublicLeadInput);
  }

  /** Yummy Gummy quiz server → one-time code on WhatsApp. HMAC-signed (see PublicOtpService). */
  @Post('otp')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit('public-otp', 600, 600)
  sendOtp(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-codentra-timestamp') ts: string | undefined,
    @Headers('x-codentra-signature') sig: string | undefined,
    @Body() body: { to?: unknown; code?: unknown },
  ) {
    return this.otp.send(req.rawBody, ts, sig, body ?? {});
  }
}
