import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { CourierType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../common/services/cache.service';
import { ShipmentService } from '../couriers/shipment.service';
import { ShopifyService } from '../integrations/shopify/shopify.service';
import { WorkspaceService } from '../workspace/workspace.service';
import {
  COURIER_DISPLAY_NAME,
  COURIER_TRACKING_URL,
  courierTrackingUrl,
} from '../couriers/couriers.constants';
import { gidOfTrackingRef } from '../../common/utils/tracking-link';
import { numifyDecimals } from '../../common/utils/decimal';

interface StoredLineItem {
  title?: string | null;
  quantity?: number | null;
  variantId?: string | null;
  variantTitle?: string | null;
  price?: string | null;
  /** WooCommerce lines carry their own picture. */
  image?: string | null;
}

/**
 * Public per-order tracking page. NO auth — access is gated purely by the
 * per-order secret token in the URL (constant-time compared). The response is a
 * hand-built sanitized DTO: it carries only what the buyer already owns (their
 * items / address / COD + the courier timeline) and NEVER internal_note, cost,
 * agent, email, or any other order.
 */
@Injectable()
export class PublicTrackingService {
  private readonly logger = new Logger(PublicTrackingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly shipments: ShipmentService,
    private readonly shopify: ShopifyService,
    private readonly workspace: WorkspaceService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Public brand lookup by slug — used only to render the tenant's logo as the
   * tracking-page favicon (server-side `generateMetadata`). The slug is already
   * in the public URL, so exposing the tenant name + public logo path for a
   * valid slug leaks nothing new. 404 on an unknown slug (no existence signal).
   */
  async getBrand(slug: string) {
    const cleanSlug = (slug || '').toLowerCase().trim();
    if (!cleanSlug) throw new NotFoundException('Not found');
    const company = await this.prisma.company.findUnique({
      where: { public_slug: cleanSlug },
      select: { company_name: true, logo_url: true },
    });
    if (!company) throw new NotFoundException('Not found');
    return { name: company.company_name, logo_url: company.logo_url ?? null };
  }

  async getOrder(slug: string, orderId: string, token: string | undefined) {
    // 1. Resolve tenant by public slug. 404 (never reveal which slugs exist).
    const cleanSlug = (slug || '').toLowerCase().trim();
    if (!cleanSlug) throw new NotFoundException('Not found');
    const company = await this.prisma.company.findUnique({
      where: { public_slug: cleanSlug },
      select: { id: true, company_name: true, logo_url: true, tracking_ads_enabled: true, ui_design: true },
    });
    if (!company) throw new NotFoundException('Not found');

    // 2. Resolve order by the gid behind the path: a Shopify order id, or
    //    `<store>-<order>` for WooCommerce.
    const orderGid = gidOfTrackingRef(orderId);
    if (!orderGid) throw new NotFoundException('Not found');
    const order = await this.prisma.shopifyOrder.findUnique({
      where: {
        company_id_shopify_order_gid: {
          company_id: company.id,
          shopify_order_gid: orderGid,
        },
      },
    });

    // 3. Constant-time token compare. Any miss → identical 404 (no existence
    //    leak, no timing leak). An order without a minted token can't be opened.
    if (!order || !order.public_token || !this.tokenMatches(order.public_token, token)) {
      throw new NotFoundException('Not found');
    }

    // 4. Delivery timeline (cached 5m so a leaked URL can't hammer courier APIs).
    const shipment = await this.prisma.shipment.findUnique({
      where: {
        company_id_shopify_order_gid: {
          company_id: company.id,
          shopify_order_gid: orderGid,
        },
      },
      select: { id: true, courier_type: true, courier_tracking_number: true, status: true },
    });

    let delivery: PublicDelivery | null = null;
    if (shipment) {
      delivery = await this.resolveDelivery(company.id, shipment);
    }

    // 5. Sanitized DTO.
    const items = this.mapItems(order.line_items);
    await this.attachImages(company.id, orderId, items);
    const whatsapp = await this.resolveWhatsApp(company.id);
    const address = [order.address1, order.address2, order.city]
      .filter((x) => x && String(x).trim())
      .join(', ');

    return numifyDecimals({
      brand: {
        name: company.company_name,
        logo_url: company.logo_url ?? null,
        whatsapp,
      },
      order: {
        order_name: order.order_name ?? `#${orderGid.split('/').pop()}`,
        created_at: order.shopify_created_at ?? order.created_at,
        currency: order.currency ?? null,
        items,
        total_price: order.total_price ?? null,
        total_outstanding: order.total_outstanding ?? null,
        financial_status: order.financial_status ?? null,
        fulfillment_status: order.fulfillment_status ?? null,
        // The buyer's own contact details (they already own these) — shown in a
        // "Contact details" card. Not PII beyond what's on their order.
        customer_name: order.customer_name ?? null,
        phone: order.phone ?? null,
        city: order.city ?? null,
        address: address || null,
      },
      delivery,
      ads: this.adsConfig(company.tracking_ads_enabled),
      // Which look the page draws (workspace design switch). Same data either way.
      design: company.ui_design === 'new' ? 'new' : 'legacy',
    });
  }

  /**
   * Public "track any parcel" lookup (track.codentra.pk landing). Anyone who
   * holds a tracking number may see its STATUS only — store name, courier,
   * status, destination city and the courier timeline. Never items, address,
   * phone, amounts or the order link (those stay behind the per-order token).
   * Cross-tenant on purpose: the buyer doesn't know which workspace booked it.
   * Unknown number = empty results (not an error) + courier links so the page
   * can send the buyer to the courier's own site.
   */
  async lookupByTracking(raw: string | undefined) {
    const tn = (raw ?? '').replace(/\s+/g, '').trim();
    if (!/^[A-Za-z0-9-]{4,40}$/.test(tn)) {
      throw new BadRequestException('Enter a valid tracking number');
    }
    const courierLinks = (Object.keys(COURIER_TRACKING_URL) as CourierType[])
      .filter((c) => COURIER_TRACKING_URL[c])
      .map((c) => ({ courier: c, name: COURIER_DISPLAY_NAME[c] ?? c, url: courierTrackingUrl(c, tn) as string }));

    const shipments = await this.prisma.shipment.findMany({
      where: { courier_tracking_number: tn, courier_type: { not: 'manual' } },
      orderBy: [{ booked_at: 'desc' }, { id: 'desc' }],
      take: 3,
      select: {
        id: true,
        company_id: true,
        courier_type: true,
        courier_tracking_number: true,
        status: true,
        destination_city: true,
        booked_at: true,
      },
    });
    if (shipments.length === 0) {
      return { tracking_number: tn, results: [], ads: this.adsConfig(null), courierLinks };
    }

    const companies = await this.prisma.company.findMany({
      where: { id: { in: [...new Set(shipments.map((s) => s.company_id))] } },
      select: { id: true, company_name: true, logo_url: true, tracking_ads_enabled: true },
    });
    const byId = new Map(companies.map((c) => [c.id, c]));

    const results = [];
    for (const s of shipments) {
      const co = byId.get(s.company_id);
      if (!co) continue;
      const d = await this.resolveDelivery(s.company_id, s);
      results.push({
        brand: { name: co.company_name, logo_url: co.logo_url ?? null },
        courier: s.courier_type,
        city: s.destination_city ?? null,
        booked_at: s.booked_at ?? null,
        delivery: {
          ...d,
          checkpoints: d.checkpoints.slice(0, 40).map((c) => ({
            status: String(c.status ?? '').slice(0, 120),
            detail: c.detail ? String(c.detail).slice(0, 160) : undefined,
            at: c.at,
          })),
        },
      });
    }
    // Ads off if ANY matched tenant switched them off.
    const adsOff = results.length > 0 && shipments.some((s) => byId.get(s.company_id)?.tracking_ads_enabled === false);
    return {
      tracking_number: tn,
      results,
      ads: adsOff ? null : this.adsConfig(null),
      courierLinks,
    };
  }

  /**
   * Google AdSense units for the tracking page. Server env (read at runtime —
   * the build is off-host): ADSENSE_CLIENT (ca-pub-…), ADSENSE_SLOT_TOP,
   * ADSENSE_SLOT_BOTTOM. null = no ads (env unset, or the tenant switched off
   * by super-admin). A missing slot just drops that one unit.
   */
  /** Ads for the public track.codentra.pk landing (no tenant). */
  landingAds() {
    return this.adsConfig(null);
  }

  private adsConfig(enabled: boolean | null) {
    if (enabled === false) return null;
    const client = (this.config.get<string>('ADSENSE_CLIENT') ?? '').trim();
    if (!/^ca-pub-\d{10,20}$/.test(client)) return null;
    const slot = (k: string) => {
      const v = (this.config.get<string>(k) ?? '').trim();
      return /^\d{5,20}$/.test(v) ? v : null;
    };
    const top = slot('ADSENSE_SLOT_TOP');
    const bottom = slot('ADSENSE_SLOT_BOTTOM');
    if (!top && !bottom) return null;
    return { client, slots: { top, bottom } };
  }

  private tokenMatches(stored: string, provided: string | undefined): boolean {
    if (!provided) return false;
    const a = Buffer.from(stored);
    const b = Buffer.from(provided);
    if (a.length !== b.length) return false;
    try {
      return crypto.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  }

  private async resolveDelivery(
    companyId: number,
    shipment: {
      id: number;
      courier_type: CourierType;
      courier_tracking_number: string | null;
      status: string;
    },
  ): Promise<PublicDelivery> {
    const cacheKey = `public-track:${shipment.id}`;
    const cached = this.cache.get<PublicDelivery>(cacheKey);
    if (cached) return cached;

    let checkpoints: { status: string; detail?: string; at?: string }[] = [];
    try {
      const history = await this.shipments.getTrackingHistory(companyId, shipment.id);
      checkpoints = Array.isArray(history.checkpoints) ? history.checkpoints : [];
    } catch (e) {
      this.logger.warn(
        `public tracking history failed (shipment ${shipment.id}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }

    const tn = shipment.courier_tracking_number;
    const delivery: PublicDelivery = {
      courier_name: COURIER_DISPLAY_NAME[shipment.courier_type] ?? shipment.courier_type,
      status: shipment.status,
      tracking_number: tn ?? null,
      courier_url: tn ? courierTrackingUrl(shipment.courier_type, tn) ?? null : null,
      checkpoints,
    };
    this.cache.set(cacheKey, delivery, 300);
    return delivery;
  }

  private mapItems(raw: unknown): PublicItem[] {
    if (!Array.isArray(raw)) return [];
    return (raw as StoredLineItem[]).map((li) => ({
      title: li?.title ?? 'Item',
      variant: li?.variantTitle && li.variantTitle !== 'Default Title' ? li.variantTitle : null,
      qty: Number(li?.quantity ?? 1) || 1,
      price: li?.price ?? null,
      variant_id: li?.variantId ?? null,
      image: typeof li?.image === 'string' && li.image.startsWith('https://') ? li.image : null,
    }));
  }

  /**
   * Best-effort product thumbnails. Resolves the stored variant gids to a small
   * CDN-resized image via Shopify (cached 1h per order — images rarely change).
   * NEVER throws: on any miss the items keep `image: null` and the page renders
   * a placeholder. `variant_id` is dropped from the outgoing item before return.
   */
  private async attachImages(
    companyId: number,
    numericOrderId: string,
    items: PublicItem[],
  ): Promise<void> {
    try {
      const gids = items
        .map((i) => i.variant_id)
        .filter((x): x is string => !!x && x.startsWith('gid://'));
      if (gids.length > 0) {
        const cacheKey = `public-track-img:${companyId}:${numericOrderId}`;
        let map = this.cache.get<Record<string, string>>(cacheKey);
        if (!map) {
          const resolved = await this.shopify.getVariantImages(companyId, gids);
          map = Object.fromEntries(resolved);
          this.cache.set(cacheKey, map, 3600);
        }
        for (const it of items) {
          if (it.variant_id && map[it.variant_id]) it.image = map[it.variant_id];
        }
      }
    } catch (e) {
      this.logger.warn(
        `public tracking images failed (company ${companyId}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    } finally {
      // Never expose the internal variant gid to the public page.
      for (const it of items) delete it.variant_id;
    }
  }

  /** Tenant WhatsApp display number for the contact/call buttons; null on miss. */
  private async resolveWhatsApp(companyId: number): Promise<string | null> {
    try {
      const { number } = await this.workspace.getWhatsAppNumber(companyId);
      return number ?? null;
    } catch {
      return null;
    }
  }
}

export interface PublicItem {
  title: string;
  variant: string | null;
  qty: number;
  price: string | null;
  /** Internal-only: stripped before the DTO leaves the service. */
  variant_id?: string | null;
  image: string | null;
}

export interface PublicDelivery {
  courier_name: string;
  status: string;
  tracking_number: string | null;
  courier_url: string | null;
  checkpoints: { status: string; detail?: string; at?: string }[];
}
