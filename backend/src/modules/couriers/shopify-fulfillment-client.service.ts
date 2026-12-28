import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/services/encryption.service';
import { SHOPIFY_API_VERSIONS } from '../integrations/shopify/shopify.service';
import { WooCommerceService } from '../integrations/commerce/woocommerce.service';
import { ShopifyTokenService } from '../integrations/shopify/shopify-token.service';
import { formatLineItemsSummary } from '../../common/utils/line-items-summary';
import { effectiveQty } from '../../common/utils/order-lines';
import { deliveryAddress } from '../../common/utils/order-address';
import { COURIER_DISPLAY_NAME } from './couriers.constants';

// Same default the Shopify module uses, so a version bump there applies here
// too rather than silently drifting to an older API.
const DEFAULT_API_VERSION = SHOPIFY_API_VERSIONS[0];
const TIMEOUT_MS = 10_000;

export interface ShopifyOrderForBooking {
  orderGid: string;
  orderName: string;
  fulfillmentOrderId: string | null;
  shipping: {
    name: string;
    phone: string;
    city: string;
    address1: string;
    address2: string | null;
  } | null;
  lineItemsSummary: string;
  /**
   * The order's CURRENT lines (post order-edit; removed lines dropped) and money.
   * Booking treats these as the authority for the courier's items + COD — the
   * local mirror can lag an edit (webhook/reconcile timing).
   */
  lines: Array<{
    title: string;
    quantity: number;
    variantTitle: string | null;
    variantId: string | null;
    sku: string | null;
  }>;
  /** Amount still owed (= COD to collect). null when Shopify didn't return it. */
  totalOutstanding: number | null;
  /** Current order total (post-edit). */
  currentTotal: number | null;
  cancelled: boolean;
}

/**
 * Small, self-contained Shopify Admin GraphQL client scoped to what courier
 * booking/tracking needs (order lookup, fulfillmentCreate, fulfillmentEventCreate,
 * tag mutations). Deliberately does NOT reach into the existing 5800-line
 * ShopifyService (whose GraphQL helper + admin-api resolution are private) —
 * reads the same `Company.shopify_admin_token_encrypted` /
 * `ShopifyOrderConfig.shop_domain` fields it already uses, so no schema
 * duplication, just a narrower client for this module.
 */
@Injectable()
export class ShopifyFulfillmentClient {
  private readonly logger = new Logger(ShopifyFulfillmentClient.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly shopifyToken: ShopifyTokenService,
    private readonly woo: WooCommerceService,
  ) {}

  /** The WooCommerce store an order lookup belongs to (null = Shopify). */
  private async wooStoreId(companyId: number, storeId?: number | null): Promise<number | null> {
    const store = await this.prisma.shopifyStore.findFirst({
      where: storeId ? { id: storeId, company_id: companyId } : { company_id: companyId, status: 'active' },
      orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
      select: { id: true, provider: true },
    });
    return store?.provider === 'woocommerce' ? store.id : null;
  }

  private async getAdminApi(
    companyId: number,
    storeId?: number | null,
  ): Promise<{ token: string; shopDomain: string; apiVersion: string }> {
    // Multi-Store: prefer a shopify_stores row (the order's own store when a
    // storeId is passed, else the company's primary). Falls back to the legacy
    // companies.* + shopify_order_configs columns for pre-multi-store tenants.
    const storeSelect = {
      id: true,
      shop_domain: true,
      api_version: true,
      admin_token_encrypted: true,
      auth_mode: true,
      client_id_encrypted: true,
      client_secret_encrypted: true,
    } as const;
    const store = storeId
      ? await this.prisma.shopifyStore.findFirst({
          where: { id: storeId, company_id: companyId },
          select: storeSelect,
        })
      : (
          await this.prisma.shopifyStore.findMany({
            where: { company_id: companyId, status: 'active' },
            orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
            select: storeSelect,
            take: 1,
          })
        )[0] ?? null;
    if (store) {
      const token = await this.shopifyToken.resolveStoreToken(store);
      const shopDomain = (store.shop_domain || '')
        .replace(/^https?:\/\//i, '')
        .replace(/\/.*$/, '')
        .trim();
      if (!shopDomain) {
        throw new BadRequestException('No Shopify store domain set. Add it in Settings > Shopify.');
      }
      return { token, shopDomain, apiVersion: store.api_version || DEFAULT_API_VERSION };
    }

    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { shopify_admin_token_encrypted: true },
    });
    if (!company?.shopify_admin_token_encrypted) {
      throw new BadRequestException(
        'No Shopify Admin API token configured. Add it in Settings > Shopify.',
      );
    }
    const token = this.encryption.decrypt(company.shopify_admin_token_encrypted);
    const cfg = await this.prisma.shopifyOrderConfig.findUnique({
      where: { company_id: companyId },
      select: { shop_domain: true, api_version: true },
    });
    const shopDomain = (cfg?.shop_domain || '')
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '')
      .trim();
    if (!shopDomain) {
      throw new BadRequestException(
        'No Shopify store domain set. Add it in Settings > Shopify.',
      );
    }
    return { token, shopDomain, apiVersion: cfg?.api_version || DEFAULT_API_VERSION };
  }

  private async graphql<T>(
    companyId: number,
    query: string,
    variables: Record<string, unknown>,
    storeId?: number | null,
  ): Promise<T> {
    const api = await this.getAdminApi(companyId, storeId);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(
        `https://${api.shopDomain}/admin/api/${api.apiVersion}/graphql.json`,
        {
          method: 'POST',
          headers: {
            'x-shopify-access-token': api.token,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ query, variables }),
          signal: controller.signal,
        },
      );
      const json = (await res.json()) as T;
      if (!res.ok) {
        if (res.status === 401) {
          // Shopify rejected this store's Admin API token (revoked at source —
          // app reinstalled, scopes re-saved, or token rotated). Flag the store
          // so the UI prompts a reconnect, and throw a clear, actionable message.
          // "authentication failed" also marks this non-retryable in the booking
          // worker (isRetryableBookingError), so we don't hammer a dead token.
          await this.flagTokenInvalid(companyId, storeId).catch(() => undefined);
          const label = await this.storeLabel(companyId, storeId).catch(() => null);
          throw new Error(
            `Shopify authentication failed (401) — the ${
              label ? `"${label}" ` : ''
            }store's Admin API token was revoked or is invalid. Reconnect it in Settings → Shopify.`,
          );
        }
        throw new Error(`Shopify API ${res.status}: ${JSON.stringify(json)}`);
      }
      // A successful call proves the token is good again — clear any stale flag.
      this.clearTokenInvalid(companyId, storeId).catch(() => undefined);
      return json;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Flag a store whose Admin API token Shopify just rejected (401). Scoped to a
   *  known store only (never guesses), idempotent, never throws. */
  private async flagTokenInvalid(companyId: number, storeId?: number | null): Promise<void> {
    if (!storeId) return;
    await this.prisma.shopifyStore.updateMany({
      where: { id: storeId, company_id: companyId, token_invalid_at: null },
      data: { token_invalid_at: new Date() },
    });
  }

  /** Clear the "token invalid" flag after a call succeeds. No-op write when
   *  already clear (guarded), never throws. */
  private async clearTokenInvalid(companyId: number, storeId?: number | null): Promise<void> {
    if (!storeId) return;
    await this.prisma.shopifyStore.updateMany({
      where: { id: storeId, company_id: companyId, token_invalid_at: { not: null } },
      data: { token_invalid_at: null },
    });
  }

  /** Human label for the 401 message (store label, else its domain). */
  private async storeLabel(companyId: number, storeId?: number | null): Promise<string | null> {
    if (!storeId) return null;
    const s = await this.prisma.shopifyStore.findFirst({
      where: { id: storeId, company_id: companyId },
      select: { label: true, shop_domain: true },
    });
    return s?.label || s?.shop_domain || null;
  }

  async getOrderForBooking(
    companyId: number,
    orderName: string,
    storeId?: number | null,
  ): Promise<ShopifyOrderForBooking | null> {
    const digits = orderName.replace(/[^0-9]/g, '');
    if (!digits) return null;
    const wooStore = await this.wooStoreId(companyId, storeId);
    if (wooStore) return this.woo.getOrderForBooking(companyId, wooStore, orderName);
    type Res = {
      data?: {
        orders?: {
          edges: Array<{
            node: {
              id: string;
              name: string;
              phone: string | null;
              shippingAddress: {
                name: string | null;
                phone: string | null;
                city: string | null;
                address1: string | null;
                address2: string | null;
              } | null;
              billingAddress: {
                name: string | null;
                phone: string | null;
                city: string | null;
                address1: string | null;
                address2: string | null;
              } | null;
              cancelledAt?: string | null;
              currentTotalPriceSet?: { shopMoney?: { amount?: string | null } } | null;
              totalOutstandingSet?: { shopMoney?: { amount?: string | null } } | null;
              lineItems: {
                edges: Array<{
                  node: {
                    title: string;
                    quantity: number;
                    currentQuantity?: number | null;
                    variantTitle?: string | null;
                    sku?: string | null;
                    variant?: { id?: string | null } | null;
                  };
                }>;
              };
              fulfillmentOrders: {
                edges: Array<{
                  node: {
                    id: string;
                    status: string;
                    supportedActions: Array<{ action: string }>;
                  };
                }>;
              };
            };
          }>;
        };
      };
      errors?: Array<{ message: string }>;
    };
    const res = await this.graphql<Res>(
      companyId,
      // first: 50 — an order re-fulfilled/cancelled many times accumulates a
      // fulfillment order record PER cycle (all but the live one CLOSED). At
      // first: 5 the still-open one fell off the end → "no open fulfillment
      // order" on a genuinely unfulfilled order (real Sois case: #34653 had 6
      // FOs, only the 6th OPEN). Pull enough to always include it.
      `query($q: String) {
        orders(first: 1, query: $q) {
          edges { node {
            id
            name
            phone
            cancelledAt
            currentTotalPriceSet { shopMoney { amount } }
            totalOutstandingSet { shopMoney { amount } }
            shippingAddress { name phone city address1 address2 }
            billingAddress { name phone city address1 address2 }
            lineItems(first: 100) { edges { node { title quantity currentQuantity variantTitle sku variant { id } } } }
            fulfillmentOrders(first: 50) {
              edges { node { id status supportedActions { action } } }
            }
          } }
        }
      }`,
      { q: `name:#${digits}` },
      storeId,
    );
    const node = res?.data?.orders?.edges?.[0]?.node;
    if (!node) return null;

    // The bookable fulfillment order is the one Shopify says can still be
    // fulfilled — i.e. its supportedActions include CREATE_FULFILLMENT. That is
    // the authoritative signal (a CLOSED/CANCELLED FO from a prior cycle has no
    // such action). Fall back to any OPEN/IN_PROGRESS FO if the action list is
    // ever absent, then to the legacy "not closed/cancelled" heuristic.
    const edges = node.fulfillmentOrders.edges;
    const openFo =
      edges.find((e) =>
        e.node.supportedActions?.some((a) => a.action === 'CREATE_FULFILLMENT'),
      ) ??
      edges.find(
        (e) => e.node.status === 'OPEN' || e.node.status === 'IN_PROGRESS',
      ) ??
      edges.find(
        (e) => e.node.status !== 'CLOSED' && e.node.status !== 'CANCELLED',
      );
    const addr = deliveryAddress(node.shippingAddress, node.billingAddress);
    // Current lines only — after an order edit `quantity` is the ORIGINAL amount.
    const lines = node.lineItems.edges
      .map((e) => ({
        title: e.node.title,
        quantity: effectiveQty(e.node),
        variantTitle: e.node.variantTitle ?? null,
        variantId: e.node.variant?.id ?? null,
        sku: e.node.sku || null,
      }))
      .filter((l) => l.title && l.quantity > 0);
    const money = (v: string | null | undefined): number | null => {
      if (v == null || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    return {
      orderGid: node.id,
      orderName: node.name,
      fulfillmentOrderId: openFo?.node.id ?? null,
      shipping: addr
        ? {
            name: addr.name || '',
            phone: addr.phone || node.phone || '',
            city: addr.city || '',
            address1: addr.address1 || '',
            address2: addr.address2,
          }
        : null,
      lineItemsSummary: formatLineItemsSummary(lines),
      lines,
      totalOutstanding: money(node.totalOutstandingSet?.shopMoney?.amount),
      currentTotal: money(node.currentTotalPriceSet?.shopMoney?.amount),
      cancelled: !!node.cancelledAt,
    };
  }

  /**
   * Product/variant image URLs for a set of ProductVariant GIDs (for the pick
   * sheet's Image column). Prefers the variant's own image, falls back to the
   * product's featured image. Best-effort — a variant with no image / a failed
   * call is simply omitted. Chunked to Shopify's node-batch limits.
   */
  async getVariantImages(
    companyId: number,
    variantGids: string[],
    storeId?: number | null,
  ): Promise<Map<string, string>> {
    const ids = [...new Set(variantGids.filter((g) => g && !g.startsWith('woo://')))];
    const out = new Map<string, string>();
    if (!ids.length) return out;
    type Res = {
      data?: {
        nodes?: Array<{
          id?: string;
          image?: { url?: string | null } | null;
          product?: { featuredImage?: { url?: string | null } | null } | null;
        } | null>;
      };
    };
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const res = await this.graphql<Res>(
        companyId,
        `query($ids: [ID!]!) {
          nodes(ids: $ids) {
            ... on ProductVariant {
              id
              image { url }
              product { featuredImage { url } }
            }
          }
        }`,
        { ids: chunk },
        storeId,
      ).catch(() => null);
      for (const n of res?.data?.nodes ?? []) {
        const url = n?.image?.url ?? n?.product?.featuredImage?.url ?? null;
        if (n?.id && url) out.set(n.id, url);
      }
    }
    return out;
  }

  /**
   * Look up an order's current Shopify fulfillment GID — the id
   * `fulfillmentEventCreate` needs. Most shipments were created outside the
   * booking job (reconcile/import, or fulfilled in n8n) so carry no stored
   * `shopify_fulfillment_gid`; the tracking + sync services resolve it live via
   * this and persist it. Returns null when the order has no fulfillment yet
   * (still unfulfilled) — the caller then skips the status push.
   */
  async getFulfillmentGid(
    companyId: number,
    orderGid: string,
    storeId?: number | null,
  ): Promise<string | null> {
    if (WooCommerceService.isWooGid(orderGid)) return null; // Woo has no fulfilment records
    type Res = {
      data?: {
        node?: { fulfillments?: Array<{ id: string; status: string }> } | null;
      };
    };
    const res = await this.graphql<Res>(
      companyId,
      `query($id: ID!) {
        node(id: $id) {
          ... on Order { fulfillments(first: 5) { id status } }
        }
      }`,
      { id: orderGid },
      storeId,
    ).catch(() => null);
    const fs = res?.data?.node?.fulfillments ?? [];
    const f = fs.find((x) => x.status === 'SUCCESS') ?? fs[0];
    return f?.id ?? null;
  }

  async createFulfillment(
    companyId: number,
    fulfillmentOrderId: string,
    trackingNumber: string,
    trackingCompany: string,
    trackingUrl?: string,
    storeId?: number | null,
    // Manual fulfilment may have NO tracking at all; when trackingNumber is
    // empty the whole trackingInfo block is omitted (Shopify allows it). And the
    // customer-notification toggle is exposed so a manual fulfil can stay silent.
    notifyCustomer = true,
  ): Promise<{ fulfillmentId: string | null; errors: string[] }> {
    if (WooCommerceService.isWooGid(fulfillmentOrderId)) {
      try {
        const ref = await this.woo.addShippedNote(companyId, fulfillmentOrderId, {
          // 'Manual' is our own word for "no courier": customers never see it.
          company: trackingCompany === COURIER_DISPLAY_NAME.manual ? undefined : trackingCompany,
          tracking: trackingNumber.trim() || undefined,
          url: trackingUrl,
          notifyCustomer,
        });
        return { fulfillmentId: ref, errors: [] };
      } catch (e) {
        return { fulfillmentId: null, errors: [e instanceof Error ? e.message : String(e)] };
      }
    }
    type Res = {
      data?: {
        fulfillmentCreate?: {
          fulfillment?: { id: string } | null;
          userErrors: Array<{ message: string }>;
        };
      };
    };
    const hasTracking = !!trackingNumber && trackingNumber.trim().length > 0;
    const res = await this.graphql<Res>(
      companyId,
      `mutation($fulfillment: FulfillmentInput!) {
        fulfillmentCreate(fulfillment: $fulfillment) {
          fulfillment { id }
          userErrors { field message }
        }
      }`,
      {
        fulfillment: {
          lineItemsByFulfillmentOrder: [{ fulfillmentOrderId }],
          ...(hasTracking
            ? {
                trackingInfo: {
                  number: trackingNumber,
                  company: trackingCompany,
                  url: trackingUrl,
                },
              }
            : {}),
          // Send Shopify's native "Shipment confirmation" to the customer on
          // fulfillment, matching the tenant's n8n "Fulfillment From Sheet" flow
          // (notifyCustomer: true). Only fires here at booking-time create;
          // later status pushes use fulfillmentEventCreate (unaffected).
          notifyCustomer,
        },
      },
      storeId,
    );
    const errors = res?.data?.fulfillmentCreate?.userErrors?.map((e) => e.message) ?? [];
    return { fulfillmentId: res?.data?.fulfillmentCreate?.fulfillment?.id ?? null, errors };
  }

  /** Cancel a fulfillment (undo a booking). Returns the fulfillment's new
   *  status, or the userErrors if Shopify refused. Best-effort — callers wrap. */
  async cancelFulfillment(
    companyId: number,
    fulfillmentId: string,
    storeId?: number | null,
  ): Promise<{ ok: boolean; errors: string[] }> {
    if (fulfillmentId.startsWith('woo-note:')) {
      await this.woo.addUnshippedNote(companyId, fulfillmentId);
      return { ok: true, errors: [] };
    }
    type Res = {
      data?: {
        fulfillmentCancel?: {
          fulfillment?: { id: string; status: string } | null;
          userErrors: Array<{ message: string }>;
        };
      };
    };
    const res = await this.graphql<Res>(
      companyId,
      `mutation($id: ID!) {
        fulfillmentCancel(id: $id) {
          fulfillment { id status }
          userErrors { field message }
        }
      }`,
      { id: fulfillmentId },
      storeId,
    );
    const errors = res?.data?.fulfillmentCancel?.userErrors?.map((e) => e.message) ?? [];
    return { ok: errors.length === 0, errors };
  }

  /**
   * Update the tracking info (number / company / URL) on an EXISTING fulfillment.
   * Used to re-point already-booked parcels at a new courier tracking-URL format
   * (e.g. M&P's mnpcourier.com → mulphilog.com). notifyCustomer defaults false so
   * a backfill doesn't re-spam shipment emails.
   */
  async updateFulfillmentTracking(
    companyId: number,
    fulfillmentId: string,
    trackingNumber: string,
    trackingCompany: string,
    trackingUrl: string,
    notifyCustomer = false,
    storeId?: number | null,
  ): Promise<{ ok: boolean; errors: string[] }> {
    if (fulfillmentId.startsWith('woo-note:')) return { ok: true, errors: [] };
    type Res = {
      data?: {
        fulfillmentTrackingInfoUpdate?: {
          fulfillment?: { id: string } | null;
          userErrors: Array<{ message: string }>;
        };
      };
    };
    const res = await this.graphql<Res>(
      companyId,
      `mutation($fulfillmentId: ID!, $trackingInfoInput: FulfillmentTrackingInput!, $notifyCustomer: Boolean) {
        fulfillmentTrackingInfoUpdate(fulfillmentId: $fulfillmentId, trackingInfoInput: $trackingInfoInput, notifyCustomer: $notifyCustomer) {
          fulfillment { id }
          userErrors { field message }
        }
      }`,
      {
        fulfillmentId,
        trackingInfoInput: { number: trackingNumber, company: trackingCompany, url: trackingUrl },
        notifyCustomer,
      },
      storeId,
    ).catch((e) => {
      this.logger.warn(`fulfillmentTrackingInfoUpdate threw (company ${companyId}): ${e}`);
      return null;
    });
    const errors = res?.data?.fulfillmentTrackingInfoUpdate?.userErrors?.map((e) => e.message) ?? [];
    return { ok: !!res?.data?.fulfillmentTrackingInfoUpdate?.fulfillment && errors.length === 0, errors };
  }

  async createFulfillmentEvent(
    companyId: number,
    fulfillmentId: string,
    status: string,
    message?: string,
    storeId?: number | null,
  ): Promise<void> {
    if (fulfillmentId.startsWith('woo-note:')) {
      await this.woo.notifyDelivery(companyId, fulfillmentId, status);
      return;
    }
    type Res = {
      data?: { fulfillmentEventCreate?: { userErrors: Array<{ message: string }> } };
    };
    const res = await this.graphql<Res>(
      companyId,
      `mutation($event: FulfillmentEventInput!) {
        fulfillmentEventCreate(fulfillmentEvent: $event) {
          userErrors { field message }
        }
      }`,
      { event: { fulfillmentId, status, message } },
      storeId,
    );
    const errors = res?.data?.fulfillmentEventCreate?.userErrors ?? [];
    if (errors.length) {
      this.logger.warn(
        `fulfillmentEventCreate userErrors (company ${companyId}, status ${status}): ${errors
          .map((e) => e.message)
          .join('; ')}`,
      );
    }
  }

  /** Two separate requests (remove then add), each declaring only the
   *  variable it uses — see CLAUDE.md's note on why a combined tagsAdd+
   *  tagsRemove mutation silently drops add-only calls. */
  async tagOrder(
    companyId: number,
    orderGid: string,
    addTags: string[],
    removeTags: string[],
    storeId?: number | null,
  ): Promise<void> {
    if (WooCommerceService.isWooGid(orderGid)) return; // Woo orders have no tags
    if (removeTags.length) {
      await this.graphql(
        companyId,
        `mutation($id: ID!, $tags: [String!]!) {
          tagsRemove(id: $id, tags: $tags) { userErrors { message } }
        }`,
        { id: orderGid, tags: removeTags },
        storeId,
      );
    }
    if (addTags.length) {
      await this.graphql(
        companyId,
        `mutation($id: ID!, $tags: [String!]!) {
          tagsAdd(id: $id, tags: $tags) { userErrors { message } }
        }`,
        { id: orderGid, tags: addTags },
        storeId,
      );
    }
  }
}
