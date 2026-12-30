import { Body, Controller, Headers, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { RateLimit, RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { SendApiService } from './send-api.service';

type RawRequest = Request & { rawBody?: Buffer };

/**
 * Sending API (no JWT): signed calls from a tenant's own server.
 *   X-Codentra-Timestamp: <unix seconds>
 *   X-Codentra-Signature: hex HMAC-SHA256(secret, `${timestamp}.${rawBody}`)
 * 200 only when Meta accepted the message. `/otp` is a fixed contract with the
 * Yummy Gummy quiz server: don't change its URL, headers or body.
 */
@Controller('public')
@UseGuards(RateLimitGuard)
export class SendApiPublicController {
  constructor(private readonly api: SendApiService) {}

  @Post('otp')
  @HttpCode(200)
  @RateLimit('send-api', 600, 60)
  otp(
    @Req() req: RawRequest,
    @Headers('x-codentra-timestamp') timestamp: string | undefined,
    @Headers('x-codentra-signature') signature: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.api.sendOtp({ rawBody: req.rawBody, timestamp, signature }, body ?? {});
  }

  @Post('messages')
  @HttpCode(200)
  @RateLimit('send-api', 600, 60)
  messages(
    @Req() req: RawRequest,
    @Headers('x-codentra-timestamp') timestamp: string | undefined,
    @Headers('x-codentra-signature') signature: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.api.sendTemplate({ rawBody: req.rawBody, timestamp, signature }, body ?? {});
  }
}
