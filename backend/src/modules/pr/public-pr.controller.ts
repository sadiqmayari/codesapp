import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { PublicPrService, SubmitContext } from './public-pr.service';
import { PublicPrSubmitDto } from './dto/public-pr.dto';
import { RateLimit, RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { clientIp, isCloudflareIp } from '../../common/utils/ip-match';

/**
 * PUBLIC — no auth. Influencer submission form. Under the global /api prefix:
 *   slug (pr.codentra.pk subdomain):
 *     GET  /api/public/pr/s/:tenant/:campaign
 *     POST /api/public/pr/s/:tenant/:campaign
 *   token (legacy /pr-apply/<token> fallback):
 *     GET  /api/public/pr/:token
 *     POST /api/public/pr/:token
 * Any unknown/inactive campaign → 404 (no existence leak). Rate-limited per IP
 * (20 submits/h — mobile carriers put many people behind one IP; the WhatsApp
 * code, not the limit, is what keeps fakes out).
 */
@Controller('public/pr')
@UseGuards(RateLimitGuard)
export class PublicPrController {
  constructor(private readonly service: PublicPrService) {}

  /** Real IP + the visitor's country from Cloudflare (only when the hop really is Cloudflare). */
  private ctx(req: Request): SubmitContext {
    const xff = String(req.headers['x-forwarded-for'] ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const peer = xff.length ? xff[xff.length - 1] : req.socket?.remoteAddress ?? '';
    const viaCf = !!peer && isCloudflareIp(peer);
    const raw = viaCf ? String(req.headers['cf-ipcountry'] ?? '').toUpperCase() : '';
    return { ip: clientIp(req), ipCountry: raw || null };
  }

  // Slug routes first so they're never shadowed by the :token param.
  @Get('s/:tenant/:campaign')
  @RateLimit('pr-form', 60, 600)
  getFormBySlugs(@Param('tenant') tenant: string, @Param('campaign') campaign: string) {
    return this.service.getFormBySlugs(tenant, campaign);
  }

  @Post('s/:tenant/:campaign')
  @RateLimit('pr-submit', 20, 3600)
  submitBySlugs(
    @Req() req: Request,
    @Param('tenant') tenant: string,
    @Param('campaign') campaign: string,
    @Body() dto: PublicPrSubmitDto,
  ) {
    return this.service.submitBySlugs(tenant, campaign, dto, this.ctx(req));
  }

  @Get(':token')
  @RateLimit('pr-form', 60, 600)
  getForm(@Param('token') token: string) {
    return this.service.getForm(token);
  }

  @Post(':token')
  @RateLimit('pr-submit', 20, 3600)
  submit(@Req() req: Request, @Param('token') token: string, @Body() dto: PublicPrSubmitDto) {
    return this.service.submit(token, dto, this.ctx(req));
  }
}
