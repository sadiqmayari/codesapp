import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { slugFromName, trackingRef } from '../utils/tracking-link';

/** The ONE builder of the public per-order tracking page link (Shopify + Woo). */
@Injectable()
export class TrackingLinkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * The order's tracking page, creating its secret on first use. '' when the
   * workspace has no tracking address (cleared in Settings → Tracking page).
   */
  async build(companyId: number, orderGid: string): Promise<string> {
    const ref = trackingRef(orderGid);
    if (!ref) return '';
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { public_slug: true },
    });
    const base = (
      this.config.get<string>('PUBLIC_TRACKING_BASE_URL') ||
      `${(this.config.get<string>('APP_URL') || '').replace(/\/+$/, '')}/track`
    ).replace(/\/+$/, '');
    if (!company?.public_slug || !base || base === '/track') return '';

    const where = { company_id: companyId, shopify_order_gid: orderGid };
    // Only fills an empty token, so two callers can never replace each other's.
    await this.prisma.shopifyOrder.updateMany({
      where: { ...where, public_token: null },
      data: { public_token: randomBytes(18).toString('base64url') },
    });
    const row = await this.prisma.shopifyOrder.findUnique({
      where: { company_id_shopify_order_gid: where },
      select: { public_token: true },
    });
    return row?.public_token ? `${base}/${company.public_slug}/${ref}?k=${row.public_token}` : '';
  }

  /** A free tracking address for a new workspace. */
  async freeSlug(companyName: string, tx: Prisma.TransactionClient = this.prisma): Promise<string> {
    const base = slugFromName(companyName);
    for (let i = 1; i <= 20; i++) {
      const slug = i === 1 ? base : `${base}-${i}`;
      if (!(await tx.company.findUnique({ where: { public_slug: slug }, select: { id: true } }))) return slug;
    }
    return `${base}-${randomBytes(4).toString('hex')}`;
  }
}
