import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { RateLimit, RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { PublicTrackingService } from './public-tracking.service';

/**
 * PUBLIC — no guards. Sits under the global /api prefix:
 *   GET /api/public/track/:slug/:orderId?k=<token>
 * where :orderId is the long numeric Shopify Order id (from the gid) and k is
 * the per-order secret. Any mismatch → 404 (no existence leak). Safe to expose
 * anonymously — the service returns a sanitized DTO only.
 */
@Controller('public/track')
export class PublicTrackingController {
  constructor(private readonly service: PublicTrackingService) {}

  /**
   * Track-any-parcel lookup by courier tracking number — STATUS ONLY (see the
   * service). Declared before the :slug routes. Rate-limited per IP; 60/10 min
   * leaves room for mobile carriers that share one IP across many buyers.
   */
  @Get('lookup')
  @UseGuards(RateLimitGuard)
  @RateLimit('track-lookup', 60, 600)
  lookup(@Query('tn') tn?: string) {
    return this.service.lookupByTracking(tn);
  }

  /**
   * Ad units for the bare track.codentra.pk landing (before any search), so the
   * public page shows ads too. No tenant involved → the platform default.
   */
  @Get('ads')
  landingAds() {
    return { ads: this.service.landingAds() };
  }

  /** Public brand (name + logo) by slug — powers the tracking-page favicon. */
  @Get(':slug/brand')
  getBrand(@Param('slug') slug: string) {
    return this.service.getBrand(slug);
  }

  @Get(':slug/:orderId')
  getOrder(
    @Param('slug') slug: string,
    @Param('orderId') orderId: string,
    @Query('k') k?: string,
  ) {
    return this.service.getOrder(slug, orderId, k);
  }
}
