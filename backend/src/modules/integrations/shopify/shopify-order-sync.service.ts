import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma, CourierType, ShipmentStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { EncryptionService } from '../../../common/services/encryption.service';
import { ShopifyTokenService } from './shopify-token.service';
import { JobQueueService } from '../../../common/services/job-queue.service';
import { formatLineItemsSummary } from '../../../common/utils/line-items-summary';
import { currentOrOriginal, discountOnUnits, mirrorLines } from '../../../common/utils/order-lines';
import { deliveryAddress } from '../../../common/utils/order-address';
import { CustomerRegistryService } from '../../../common/services/customer-registry.service';
import { classify } from '../../growth/attribution/attribution';
import { canMoveStatus } from '../../couriers/status-rank';
import { applyAdvanceToMirror } from '../../../common/utils/order-advance';

const DEFAULT_API_VERSION = 'v19.0';
const TIMEOUT_MS = 20_000;
const IMPORT_QUEUE = 'shopify-order-import';

/**
 * Normalized order shape written to the `shopify_orders` mirror. All three
 * writers (CodesApp order creation, orders/* webhooks, one-time import)
 * produce this and funnel through `upsertOrder`.
 */
export interface OrderUpsert {
  orderGid: string;
  /** Shopify's own updated_at (webhooks). An older one than stored is skipped. */
  shopifyUpdatedAt?: Date | null;
  orderName?: string | null;
  orderNumber?: string | null;
  fulfillmentOrderGid?: string | null;
  customerName?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  address1?: string | null;
  address2?: string | null;
  countryCode?: string | null;
  totalPrice?: number | null;
  totalOutstanding?: number | null;
  // Ad Report v3: order financial breakdown (gross/net/discount/tax/shipping).
  subtotalPrice?: number | null;
  totalDiscounts?: number | null;
  totalTax?: number | null;
  totalShipping?: number | null;
  currency?: string | null;
  financialStatus?: string | null;
  /** Comma-joined Shopify payment gateway names (e.g. "payfast" / "manual"). */
  paymentGateway?: string | null;
  /** null / '' from Shopify means UNFULFILLED. */
  fulfillmentStatus?: string | null;
  // Delivery tracking backfilled from an order's fulfillments during import.
  trackingCompany?: string | null;
  deliveryStatus?: string | null;
  deliveredAt?: Date | null;
  lineItems?: unknown;
  lineItemsSummary?: string | null;
  // Ad attribution captured from a web order's landing_site (UTM params).
  landingSite?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  shopifyCreatedAt?: Date | null;
  cancelledAt?: Date | null;
  /** CodesApp-owned advance (partial payment). Only order creation / Record
   *  advance set these; webhooks + reconcile never do. */
  advanceAmount?: number | null;
  advanceInShopify?: boolean | null;
}

/**
 * Parse utm_* parameters out of a Shopify order's landing_site (the full
 * first-page URL, e.g. "/products/x?utm_campaign=Mens%20Formula&utm_content=...").
 * Returns decoded values. Best-effort — never throws.
 */
export function parseUtmFromLandingSite(landingSite?: string | null): {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
} {
  const out = {
    utmSource: null as string | null,
    utmMedium: null as string | null,
    utmCampaign: null as string | null,
    utmContent: null as string | null,
  };
  if (!landingSite) return out;
  try {
    // landing_site is usually a relative path ("/path?query"); give URL a base.
    const u = new URL(landingSite, 'https://shop.local');
    const g = (k: string) => {
      const v = u.searchParams.get(k);
      return v ? v.trim().slice(0, 512) : null;
    };
    out.utmSource = g('utm_source');
    out.utmMedium = g('utm_medium');
    out.utmCampaign = g('utm_campaign');
    out.utmContent = g('utm_content');
  } catch {
    /* malformed URL → leave all null */
  }
  return out;
}

interface ImportJob {
  kind: 'import';
  companyId: number;
  // Optional Shopify search filter (default 'status:open' — only orders still
  // open in Shopify). Pass 'status:any' explicitly for a full-record backfill
  // (open + archived + cancelled).
  filter?: string;
  // Multi-Store: which connected store to import. Omitted = legacy primary store.
  storeId?: number;
}

const RECONCILE_QUEUE = 'shopify-order-reconcile';
// Fills subtotal / discounts / shipping / tax (+ line prices & discounts) for
// mirror rows saved before the financial breakdown existed. Resumable: each job
// handles a slice and re-enqueues itself with the last id as the cursor.
const FINANCIALS_QUEUE = 'shopify-financials-backfill';
const FIN_BATCH = 50; // gids per nodes() call
const FIN_BATCHES_PER_JOB = 30; // 1,500 orders per job, well inside the lease

interface FinancialsJob {
  kind: 'financials';
  companyId: number;
  storeId: number | null;
  afterId: number;
}
// Ad attribution: fetch an order's first-touch customer journey (UTM) from
// Shopify GraphQL and stamp utm_campaign on the mirror. Drives the Ad Report.
const JOURNEY_QUEUE = 'shopify-order-journey';

interface ReconcileJob {
  kind: 'reconcile';
  companyId: number;
  // Multi-Store: which connected store to reconcile. Omitted = legacy primary.
  storeId?: number;
}

interface JourneyJob {
  kind: 'journey';
  companyId: number;
  orderGid: string;
  storeId?: number | null;
  attempt?: number;
}

/**
 * Owns the local Shopify-orders mirror (`shopify_orders`). The mirror lets the
 * fulfilment queue list/filter/bulk-select orders without hitting Shopify on
 * every page load, and is the anti-duplication backbone: every order — created
 * in CodesApp, echoed back by a webhook, or pulled by the one-time import —
 * is keyed by UNIQUE(company_id, shopify_order_gid) and written HERE, so the
 * same order can never land as two rows.
 *
 * Self-contained Shopify GraphQL access (mirrors ShopifyFulfillmentClient's
 * helper) so this service depends only on Prisma/Encryption/JobQueue — the
 * dependency stays one-way (ShopifyService -> this), no DI cycle.
 */
@Injectable()
export class ShopifyOrderSyncService implements OnModuleInit {
  private readonly logger = new Logger(ShopifyOrderSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly shopifyToken: ShopifyTokenService,
    private readonly jobQueue: JobQueueService,
    private readonly customerRegistry: CustomerRegistryService,
  ) {}

  /**
   * Snapshot the customer's order metrics into the CodesApp-owned registry.
   * Fire-and-forget + best-effort — never delays or fails the order sync.
   */
  private snapshotCustomer(companyId: number, o: OrderUpsert): void {
    this.customerRegistry
      .snapshotOrder(companyId, {
        phone: o.phone,
        name: o.customerName,
        email: o.email,
        city: o.city,
        address1: o.address1,
      })
      .catch(() => {});
  }

  onModuleInit(): void {
    this.jobQueue.registerWorker(
      IMPORT_QUEUE,
      async (p: unknown) => {
        const job = p as ImportJob;
        await this.runImport(job.companyId, { filter: job.filter, storeId: job.storeId });
      },
      1, // one import per tenant at a time
      600,
    );
    this.jobQueue.registerWorker(
      FINANCIALS_QUEUE,
      async (p: unknown) => {
        await this.runFinancialsBackfill(p as FinancialsJob);
      },
      1,
      900,
    );
    this.jobQueue.registerWorker(
      RECONCILE_QUEUE,
      async (p: unknown) => {
        const job = p as ReconcileJob;
        await this.reconcileOpenOrders(job.companyId, job.storeId);
      },
      1,
      600,
    );
    this.jobQueue.registerWorker(
      JOURNEY_QUEUE,
      async (p: unknown) => {
        const job = p as JourneyJob;
        await this.fetchOrderJourney(
          job.companyId,
          job.orderGid,
          job.storeId,
          job.attempt ?? 0,
        );
      },
      // ~11 GraphQL cost points each vs Shopify's 100/s restore: 6 parallel is
      // well inside budget and drains a 90-day backfill in ~2h instead of ~6h.
      6,
      60,
    );
    this.logger.log('Registered shopify-order import + reconcile + journey workers');
  }

  // ── The single write funnel ────────────────────────────────────────────
  /**
   * Upsert one order into the mirror. Shopify-owned fields are refreshed on
   * every call; CodesApp-owned fields (assigned_user_id, internal_note) are
   * NEVER touched here, and `source` is write-once (set only on first insert),
   * so a webhook echo can't wipe an agent's assignment or the provenance.
   * Race-safe: the unique constraint + a P2002 fallback to update.
   */
  async upsertOrder(
    companyId: number,
    o: OrderUpsert,
    source: 'codesapp' | 'webhook' | 'import',
    storeId?: number | null,
    // WooCommerce: which commerce provider owns this order. Write-once on create
    // (defaults to 'shopify' for every existing/legacy caller).
    provider: 'shopify' | 'woocommerce' = 'shopify',
  ): Promise<void> {
    if (!o.orderGid) return;
    const shopifyOwned = {
      order_name: o.orderName ?? undefined,
      order_number: o.orderNumber ?? undefined,
      fulfillment_order_gid: o.fulfillmentOrderGid ?? undefined,
      customer_name: o.customerName ?? undefined,
      phone: o.phone ?? undefined,
      email: o.email ?? undefined,
      city: o.city ?? undefined,
      address1: o.address1 ?? undefined,
      address2: o.address2 ?? undefined,
      country_code: o.countryCode ?? undefined,
      total_price: o.totalPrice ?? undefined,
      total_outstanding: o.totalOutstanding ?? undefined,
      subtotal_price: o.subtotalPrice ?? undefined,
      total_discounts: o.totalDiscounts ?? undefined,
      total_tax: o.totalTax ?? undefined,
      total_shipping: o.totalShipping ?? undefined,
      currency: o.currency ?? undefined,
      financial_status: o.financialStatus ?? undefined,
      payment_gateway: o.paymentGateway ?? undefined,
      // Normalize Shopify's null/'' (= unfulfilled) to the literal 'unfulfilled'
      // so the queue filter is a clean equality check.
      fulfillment_status: o.fulfillmentStatus ? o.fulfillmentStatus : 'unfulfilled',
      tracking_company: o.trackingCompany ?? undefined,
      delivery_status: o.deliveryStatus ?? undefined,
      delivered_at: o.deliveredAt ?? undefined,
      line_items: (o.lineItems ?? undefined) as Prisma.InputJsonValue | undefined,
      line_items_summary: o.lineItemsSummary ?? undefined,
      landing_site: o.landingSite ?? undefined,
      utm_source: o.utmSource ?? undefined,
      utm_medium: o.utmMedium ?? undefined,
      utm_campaign: o.utmCampaign ?? undefined,
      utm_content: o.utmContent ?? undefined,
      shopify_created_at: o.shopifyCreatedAt ?? undefined,
      cancelled_at: o.cancelledAt ?? undefined,
      shopify_updated_at:
        o.shopifyUpdatedAt && !Number.isNaN(o.shopifyUpdatedAt.getTime())
          ? o.shopifyUpdatedAt
          : undefined,
      synced_at: new Date(),
      ...(o.advanceAmount !== undefined
        ? {
            advance_amount: o.advanceAmount,
            advance_in_shopify: o.advanceInShopify ?? null,
            advance_at: o.advanceAmount ? new Date() : null,
          }
        : {}),
    };
    // Webhooks can arrive out of order: skip one older than what we hold, so a
    // late "orders/updated" never rolls back a newer edit / payment / cancel.
    if (shopifyOwned.shopify_updated_at) {
      const held = await this.prisma.shopifyOrder
        .findUnique({
          where: {
            company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: o.orderGid },
          },
          select: { shopify_updated_at: true },
        })
        .catch(() => null);
      if (held?.shopify_updated_at && held.shopify_updated_at > shopifyOwned.shopify_updated_at) {
        this.logger.log(
          `Skipped stale order webhook ${o.orderGid} (company ${companyId}): ${shopifyOwned.shopify_updated_at.toISOString()} < ${held.shopify_updated_at.toISOString()}`,
        );
        return;
      }
    }
    try {
      await this.prisma.shopifyOrder.upsert({
        where: {
          company_id_shopify_order_gid: {
            company_id: companyId,
            shopify_order_gid: o.orderGid,
          },
        },
        create: {
          company_id: companyId,
          shopify_order_gid: o.orderGid,
          source,
          provider,
          // Write-once store stamp (set on first mirror; not clobbered later).
          shopify_store_id: storeId ?? undefined,
          ...shopifyOwned,
        },
        update: shopifyOwned, // NB: no `source`, no assigned_user_id/internal_note
      });
    } catch (e) {
      // Concurrent insert on the same key → fall back to a plain update.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        await this.prisma.shopifyOrder
          .update({
            where: {
              company_id_shopify_order_gid: {
                company_id: companyId,
                shopify_order_gid: o.orderGid,
              },
            },
            data: shopifyOwned,
          })
          .catch((err: unknown) =>
            this.logger.warn(
              `upsertOrder update fallback failed (company ${companyId}, ${o.orderGid}): ${
                err instanceof Error ? err.message : String(err)
              }`,
            ),
          );
        await applyAdvanceToMirror(this.prisma, companyId, o.orderGid);
        this.snapshotCustomer(companyId, o);
        return;
      }
      this.logger.warn(
        `upsertOrder failed (company ${companyId}, ${o.orderGid}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
    // Advance orders: cap the courier amount at total - advance (Shopify only
    // records the advance on Plus, so its raw outstanding can be the full total).
    await applyAdvanceToMirror(this.prisma, companyId, o.orderGid);
    this.snapshotCustomer(companyId, o);
  }

  /**
   * Map a Shopify REST orders/* webhook payload to an upsert. The webhook has
   * no fulfillmentOrder GID (GraphQL-only) — the booking path re-fetches it, so
   * we leave it null here.
   */
  async upsertFromWebhook(
    companyId: number,
    payload: Record<string, unknown>,
    storeId?: number | null,
  ): Promise<void> {
    const gid =
      (payload.admin_graphql_api_id as string) ??
      (payload.id != null ? `gid://shopify/Order/${payload.id}` : '');
    if (!gid) return;
    const customer = (payload.customer ?? {}) as Record<string, unknown>;
    // Billing address when Shopify collected no shipping address (non-physical product).
    const ship = (deliveryAddress(
      payload.shipping_address as Record<string, unknown> | null,
      payload.billing_address as Record<string, unknown> | null,
    ) ?? {}) as Record<string, unknown>;
    // Consignee = the SHIPPING name (what an agent corrects), not the customer
    // profile — otherwise a corrected recipient name reverts on every webhook.
    const name =
      (ship.name as string) ||
      [customer.first_name, customer.last_name].filter(Boolean).join(' ') ||
      null;
    // Current lines only: after an order edit REST `quantity` stays at the
    // ORIGINAL amount and removed lines remain with current_quantity 0.
    // (A cancelled / fully-refunded order — every line at 0 — keeps its ordered lines.)
    const lineItems = mirrorLines(
      Array.isArray(payload.line_items)
        ? (payload.line_items as Array<Record<string, unknown>>)
        : [],
    );
    // Open orders mirror the CURRENT (post-edit) money; a cancelled (VOIDED) order
    // keeps its ORIGINAL value (returns/cancellations show the real amount).
    const isCancelled = !!payload.cancelled_at;
    const money = (cur: string, orig: string) =>
      currentOrOriginal(isCancelled, payload[cur] as unknown, payload[orig] as unknown);
    const num = (v: unknown): number | null => {
      if (v == null || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    await this.upsertOrder(
      companyId,
      {
        orderGid: gid,
        orderName: (payload.name as string) ?? null,
        orderNumber:
          payload.order_number != null
            ? String(payload.order_number)
            : payload.number != null
              ? String(payload.number)
              : null,
        customerName: name,
        phone:
          (ship.phone as string) ||
          (payload.phone as string) ||
          (customer.phone as string) ||
          null,
        email: (payload.email as string) || (customer.email as string) || null,
        city: (ship.city as string) ?? null,
        address1: (ship.address1 as string) ?? null,
        address2: (ship.address2 as string) ?? null,
        countryCode: (ship.country_code as string) ?? null,
        totalPrice: num(money('current_total_price', 'total_price')),
        totalOutstanding: num(payload.total_outstanding),
        currency: (payload.currency as string) ?? null,
        financialStatus: (payload.financial_status as string) ?? null,
        // REST order payload → `payment_gateway_names` is an array of the
        // gateways used (e.g. ["payfast"], ["manual"], ["Cash on Delivery (COD)"]).
        paymentGateway: Array.isArray(payload.payment_gateway_names)
          ? (payload.payment_gateway_names as unknown[])
              .map((g) => String(g).trim())
              .filter(Boolean)
              .join(', ')
              .slice(0, 64) || null
          : ((payload.gateway as string) ?? null),
        fulfillmentStatus: (payload.fulfillment_status as string) ?? null,
        // Ad Report v3: financial breakdown. REST carries subtotal_price,
        // total_discounts, total_tax at the top level; shipping = sum of
        // shipping_lines[].price (no single total field on REST).
        subtotalPrice: num(money('current_subtotal_price', 'subtotal_price')),
        totalDiscounts: num(money('current_total_discounts', 'total_discounts')),
        totalTax: num(money('current_total_tax', 'total_tax')),
        totalShipping: Array.isArray(payload.shipping_lines)
          ? (payload.shipping_lines as Array<Record<string, unknown>>).reduce(
              (s, sl) => s + (num(sl.price) ?? 0),
              0,
            )
          : null,
        lineItems: lineItems.map(({ line: li, qty }) => ({
          title: li.title ?? null,
          quantity: qty,
          sku: (li.sku as string) || null,
          variantId:
            li.variant_id != null
              ? `gid://shopify/ProductVariant/${li.variant_id}`
              : null,
          variantTitle: li.variant_title ?? null,
          price: li.price != null ? String(li.price) : null,
          // Per-line discount (for product-level net later); REST = total_discount.
          lineDiscount: num(li.total_discount) ?? 0,
        })),
        lineItemsSummary: formatLineItemsSummary(
          lineItems.map(({ line: li, qty }) => ({
            title: li.title != null ? String(li.title) : null,
            quantity: qty,
            variantTitle: li.variant_title != null ? String(li.variant_title) : null,
          })),
        ),
        // Ad attribution: parse utm_* from the order's landing page URL.
        landingSite: (payload.landing_site as string) ?? null,
        ...parseUtmFromLandingSite(payload.landing_site as string | undefined),
        shopifyCreatedAt: payload.created_at
          ? new Date(payload.created_at as string)
          : null,
        shopifyUpdatedAt: payload.updated_at
          ? new Date(payload.updated_at as string)
          : null,
        cancelledAt: payload.cancelled_at
          ? new Date(payload.cancelled_at as string)
          : null,
      },
      'webhook',
      storeId,
    );
    // Growth attribution: fetch the order's full customer journey (every visit
    // → order_touchpoints). Orders without a web journey simply return nothing.
    await this.enqueueJourney(companyId, gid, storeId);
    // Refresh the Growth facts shortly (debounced per tenant) so dashboards stay live.
    await this.jobQueue
      .enqueue(
        'growth-facts',
        { companyId, mode: 'incremental' },
        { dedupKey: `growth:facts:${companyId}:incremental`, delayMs: 20_000, maxAttempts: 2 },
      )
      .catch(() => undefined);
  }

  /**
   * Refresh ONLY the fulfilment status of an already-mirrored order from
   * Shopify's authoritative `displayFulfillmentStatus`. Driven by the
   * `fulfillments/create|update` webhooks (which fire on every fulfilment but
   * are NOT `orders/*`, so they never hit `upsertFromWebhook`) — this is what
   * flips a mirror row to 'fulfilled' the moment the order is fulfilled in
   * Shopify, so it leaves the fulfilment queue.
   *
   * Deliberately a targeted `updateMany` (not `upsertOrder`): the status query
   * is PII-gated to null, so a full upsert path is avoided entirely — we touch
   * only `fulfillment_status` + `cancelled_at` and never create a bare row or
   * overwrite an existing name/phone/address. Never throws.
   */
  async refreshFulfillmentStatus(
    companyId: number,
    orderGid: string,
    // Multi-Store: the store the webhook came from. Without it the GraphQL query
    // resolves to the PRIMARY store, so a SECONDARY-store order is looked up in
    // the wrong store, comes back null, and the mirror never flips to
    // 'fulfilled' — leaving booked secondary-store orders stuck in To-book until
    // the 6-hourly reconcile (which is store-aware) catches up.
    storeId?: number | null,
  ): Promise<void> {
    if (!orderGid) return;
    const query = `query($id: ID!) {
      order(id: $id) { displayFulfillmentStatus cancelledAt }
    }`;
    type Res = {
      data?: {
        order?: { displayFulfillmentStatus?: string | null; cancelledAt?: string | null } | null;
      };
    };
    try {
      const res = await this.graphql<Res>(companyId, query, { id: orderGid }, storeId);
      const order = res?.data?.order;
      if (!order) return; // order not found / not accessible — leave the row as-is
      const disp = (order.displayFulfillmentStatus ?? '').toLowerCase();
      const fulfillmentStatus =
        disp === 'fulfilled'
          ? 'fulfilled'
          : disp === 'partially_fulfilled'
            ? 'partial'
            : 'unfulfilled';
      await this.prisma.shopifyOrder.updateMany({
        where: { company_id: companyId, shopify_order_gid: orderGid },
        data: {
          fulfillment_status: fulfillmentStatus,
          cancelled_at: order.cancelledAt ? new Date(order.cancelledAt) : undefined,
          synced_at: new Date(),
        },
      });
    } catch (e) {
      this.logger.warn(
        `refreshFulfillmentStatus failed (company ${companyId}, ${orderGid}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  /**
   * Capture delivery tracking from a Shopify fulfillments/* webhook payload
   * (tracking_company = the courier, shipment_status = the delivery lifecycle)
   * onto the mirror. Present for EVERY fulfilled order — including ones
   * fulfilled outside CodesApp — so courier performance reflects the whole
   * catalogue. Targeted, tenant-scoped, never creates a row; never throws.
   */
  async applyFulfillmentEvent(
    companyId: number,
    orderGid: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    if (!orderGid) return;
    const str = (v: unknown): string | undefined => {
      if (v == null) return undefined;
      const s = String(v).trim();
      return s ? s.slice(0, 128) : undefined;
    };
    const shipmentStatus = str(payload.shipment_status)?.toLowerCase();
    const trackingCompany = str(payload.tracking_company);
    // tracking_number can be a string or an array; take the first.
    const rawNum = Array.isArray(payload.tracking_numbers)
      ? payload.tracking_numbers[0]
      : (payload.tracking_number ?? undefined);
    const trackingNumber = str(rawNum);
    if (!shipmentStatus && !trackingCompany && !trackingNumber) return;
    try {
      await this.prisma.shopifyOrder.updateMany({
        where: { company_id: companyId, shopify_order_gid: orderGid },
        data: {
          delivery_status: shipmentStatus ?? undefined,
          tracking_company: trackingCompany ?? undefined,
          tracking_number: trackingNumber ?? undefined,
          delivered_at: shipmentStatus === 'delivered' ? new Date() : undefined,
          synced_at: new Date(),
        },
      });
    } catch (e) {
      this.logger.warn(
        `applyFulfillmentEvent failed (company ${companyId}, ${orderGid}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
    // Keep the operational Shipments/Courier-payments tabs live: mirror this
    // fulfilment onto the matching shipment row (create one if the order shipped
    // via a known courier and none exists) — so orders posted to a courier from
    // ANYWHERE (n8n, Shopify admin, another app) show up immediately. We do this
    // as soon as a courier is named, even before Shopify populates
    // shipment_status (a fresh fulfillments/create has none) — a missing status
    // is treated as 'confirmed' → our 'booked'. Non-throwing.
    if (trackingCompany) {
      await this.syncShipmentDelivery(
        companyId,
        orderGid,
        trackingCompany,
        // 'confirmed' maps to 'booked'; a real status (in_transit/…) wins.
        shipmentStatus || 'confirmed',
        trackingNumber ?? null,
      );
    }
  }

  /**
   * Drop a shipment out of the operational tabs + courier payments when its
   * order is cancelled or its fulfilment is removed (from ANYWHERE). Flips any
   * still-active (non-terminal) shipment for the order to 'cancelled' — which is
   * excluded from PAYMENT_ACTIVE_STATUSES, so it stops counting as owed/in
   * transit. A parcel that already delivered/returned is left intact (that COD
   * was really collected/refused — its outstanding self-corrects via the
   * financial reconcile). Tenant-scoped, never throws.
   */
  async cancelShipmentForOrder(
    companyId: number,
    orderGid: string,
    reason: string,
    opts: { fulfillmentGid?: string | null } = {},
  ): Promise<void> {
    if (!orderGid) return;
    // A cancelled FULFILMENT (vs a cancelled ORDER) only concerns the row that
    // fulfilment belongs to. Never touch an address_issue row (never sent to a
    // courier) or a row carrying a DIFFERENT fulfilment — a late webhook for an
    // old, already-unbooked fulfilment used to flip the order's new
    // address_issue row to 'cancelled' (#60046, Nov-2026).
    const fulfillmentScope =
      opts.fulfillmentGid !== undefined
        ? {
            status: { notIn: ['delivered', 'returned', 'cancelled', 'address_issue'] as ShipmentStatus[] },
            ...(opts.fulfillmentGid
              ? {
                  OR: [
                    { shopify_fulfillment_gid: null },
                    { shopify_fulfillment_gid: opts.fulfillmentGid },
                  ],
                }
              : {}),
          }
        : null;
    try {
      await this.prisma.shipment.updateMany({
        where: {
          company_id: companyId,
          shopify_order_gid: orderGid,
          ...(fulfillmentScope ?? {
            status: { notIn: ['delivered', 'returned', 'cancelled'] as ShipmentStatus[] },
          }),
          // A parcel we already received back keeps its return record.
          received_at: null,
        },
        data: {
          status: 'cancelled',
          last_courier_status_raw: `order ${reason}`.slice(0, 128),
        },
      });
    } catch (e) {
      this.logger.warn(
        `cancelShipmentForOrder failed (company ${companyId}, ${orderGid}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  private static mapCourier(trackingCompany: string): CourierType | null {
    const t = trackingCompany.toLowerCase();
    if (t.includes('trax')) return 'trax';
    if (t.includes('postex')) return 'postex';
    if (t.includes('leopard')) return 'leopards';
    if (t.includes('rocket')) return 'rocket';
    if (t.includes('m&p') || t.includes('mnp') || t.includes('muller')) return 'mnp';
    if (/rapid\s*x/.test(t)) return 'rapidxpk';
    if (/\btcs\b/.test(t)) return 'tcs';
    if (/\bdex\b|daraz\s*express/.test(t)) return 'dex';
    return null;
  }

  private static mapShipmentStatus(shipmentStatus: string): ShipmentStatus | null {
    switch (shipmentStatus.toLowerCase()) {
      case 'delivered':
        return 'delivered';
      case 'in_transit':
        return 'in_transit';
      case 'out_for_delivery':
        return 'out_for_delivery';
      case 'attempted_delivery':
        return 'attempted';
      case 'failure':
      case 'not_delivered':
        return 'failed';
      case 'ready_for_pickup':
        return 'ready_for_pickup';
      case 'confirmed':
      case 'fulfilled':
      case 'label_printed':
      case 'label_purchased':
        return 'booked';
      case 'canceled':
      case 'cancelled':
        return 'cancelled';
      default:
        return null;
    }
  }

  /**
   * Propagate a Shopify delivery event onto the shipments table. Updates an
   * existing (non-terminal) shipment or creates one for a known courier, so the
   * Shipments tab stays live even for orders fulfilled outside CodesApp.
   */
  private async syncShipmentDelivery(
    companyId: number,
    orderGid: string,
    trackingCompany: string,
    shipmentStatus: string,
    trackingNumber: string | null,
  ): Promise<void> {
    const courier = ShopifyOrderSyncService.mapCourier(trackingCompany);
    const status = ShopifyOrderSyncService.mapShipmentStatus(shipmentStatus);
    if (!courier || !status) return;
    const TERMINAL: ShipmentStatus[] = ['delivered', 'cancelled', 'returned'];
    try {
      const existing = await this.prisma.shipment.findFirst({
        where: { company_id: companyId, shopify_order_gid: orderGid },
        select: {
          id: true,
          status: true,
          courier_type: true,
          courier_tracking_number: true,
          received_at: true,
          courier_settled_at: true,
        },
      });
      if (existing) {
        if (TERMINAL.includes(existing.status) || existing.received_at) return; // done — ignore late echoes
        // A Shopify 'cancelled' fulfilment echo is handled by the fulfilment
        // cancel path (cancelShipmentForOrder), never here.
        if (status === 'cancelled') return;
        // Our own booking owns the courier leg: an echo never re-labels it.
        if (existing.courier_type === 'manual') return;
        // A parcel CodesApp tracks itself (tracking number + the courier is
        // connected) takes its status ONLY from the courier (webhook / pull).
        // Shopify's shipment_status is often just the echo of an event WE
        // pushed earlier — Rocket #60025/#60563 (Dec-2026) were flipped back
        // to delivered by an old DELIVERED echo while Rocket said "Delivery
        // Failed" / "Refused". Shopify status stays the source only for
        // parcels booked outside CodesApp with a courier that isn't connected.
        if (existing.courier_tracking_number) {
          const tracked = await this.prisma.courierCredential.count({
            where: { company_id: companyId, courier_type: existing.courier_type, is_active: true },
          });
          if (tracked > 0) return;
        }
        // Never DOWNGRADE a real progression back to 'booked' when a later
        // fulfilment echo arrives without a shipment_status (mapped to 'booked'
        // via the 'confirmed' fallback). Only advance, or refresh a 'booked' row.
        const nextStatus =
          status === 'booked' && existing.status !== 'booked' ? existing.status : status;
        if (
          !canMoveStatus(existing.status, nextStatus, {
            receivedAt: existing.received_at,
            settledAt: existing.courier_settled_at,
          })
        ) {
          return;
        }
        const keepLeg = !!existing.courier_tracking_number;
        await this.prisma.shipment.updateMany({
          where: { id: existing.id, status: existing.status, received_at: null },
          data: {
            status: nextStatus,
            ...(keepLeg
              ? {}
              : {
                  courier_type: courier,
                  courier_tracking_number: trackingNumber ?? undefined,
                }),
            last_courier_status_raw: shipmentStatus,
            delivered_at:
              nextStatus === 'delivered' && existing.status !== 'delivered' ? new Date() : undefined,
          },
        });
        return;
      }
      // Never create a parcel row from a cancelled fulfilment echo.
      if (status === 'cancelled') return;
      const o = await this.prisma.shopifyOrder.findUnique({
        where: {
          company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: orderGid },
        },
        select: { order_name: true, city: true, address1: true, address2: true },
      });
      await this.prisma.shipment.create({
        data: {
          company_id: companyId,
          shopify_order_gid: orderGid,
          shopify_order_name: o?.order_name ?? null,
          courier_type: courier,
          courier_tracking_number: trackingNumber ?? null,
          destination_city: o?.city ?? null,
          destination_address:
            [o?.address1, o?.address2].filter(Boolean).join(', ') || null,
          status,
          last_courier_status_raw: shipmentStatus,
          delivered_at: status === 'delivered' ? new Date() : null,
          booked_at: new Date(),
        },
      });
    } catch (e) {
      this.logger.warn(
        `syncShipmentDelivery failed (company ${companyId}, ${orderGid}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  /** WooCommerce stores re-read their last 30 days of orders (covers import and
   *  reconcile); returns the remaining Shopify stores. */
  private async enqueueWooImports(companyId: number, storeIds: number[]): Promise<number[]> {
    if (!storeIds.length) return [];
    const woo = await this.prisma.shopifyStore.findMany({
      where: { id: { in: storeIds }, company_id: companyId, provider: 'woocommerce' },
      select: { id: true },
    });
    for (const { id } of woo) {
      await this.jobQueue
        .enqueue(
          'woocommerce',
          { kind: 'importOrders', companyId, storeId: id },
          { dedupKey: `woo-import:${companyId}:${id}` },
        )
        .catch(() => undefined);
    }
    const wooIds = new Set(woo.map((w) => w.id));
    return storeIds.filter((id) => !wooIds.has(id));
  }

  /** Active connected store ids for a company (primary first). Empty for a
   *  legacy single-store tenant that has no `shopify_stores` rows yet. */
  private async activeStoreIds(companyId: number): Promise<number[]> {
    const rows = await this.prisma.shopifyStore.findMany({
      where: { company_id: companyId, status: 'active' },
      orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  // ── One-time import (background) ─────────────────────────────────────────
  // Multi-Store: a storeId imports that ONE store; omitting it imports EVERY
  // active connected store (one job each), so a secondary store is no longer
  // skipped. A legacy tenant with no stores rows falls back to a single
  // store-less job (the primary/legacy credentials).
  async requestImport(companyId: number, storeId?: number): Promise<{ started: boolean }> {
    const all = storeId ? [storeId] : await this.activeStoreIds(companyId);
    const targets = await this.enqueueWooImports(companyId, all);
    if (all.length > 0 && targets.length === 0) return { started: true };
    if (targets.length === 0) {
      await this.getAdminApi(companyId); // clean 4xx if Shopify isn't connected
      await this.jobQueue.enqueue(
        IMPORT_QUEUE,
        { kind: 'import', companyId } satisfies ImportJob,
        { dedupKey: `shopify-order-import:${companyId}` },
      );
      return { started: true };
    }
    // Validate the first target so a disconnected store surfaces a clean 4xx.
    await this.getAdminApi(companyId, targets[0]);
    for (const sid of targets) {
      await this.jobQueue
        .enqueue(
          IMPORT_QUEUE,
          { kind: 'import', companyId, storeId: sid } satisfies ImportJob,
          { dedupKey: `shopify-order-import:${companyId}:${sid}` },
        )
        .catch(() => undefined);
    }
    return { started: true };
  }

  /** Enqueue a background reconcile of the mirror's OPEN orders vs Shopify.
   *  Multi-Store: a storeId reconciles that store only; omitting it reconciles
   *  every active store (one job each). */
  async requestReconcile(companyId: number, storeId?: number): Promise<{ started: boolean }> {
    const all = storeId ? [storeId] : await this.activeStoreIds(companyId);
    const targets = await this.enqueueWooImports(companyId, all);
    if (all.length > 0 && targets.length === 0) return { started: true };
    if (targets.length === 0) {
      await this.getAdminApi(companyId);
      await this.jobQueue.enqueue(
        RECONCILE_QUEUE,
        { kind: 'reconcile', companyId } satisfies ReconcileJob,
        { dedupKey: `shopify-order-reconcile:${companyId}` },
      );
      return { started: true };
    }
    await this.getAdminApi(companyId, targets[0]);
    for (const sid of targets) {
      await this.jobQueue
        .enqueue(
          RECONCILE_QUEUE,
          { kind: 'reconcile', companyId, storeId: sid } satisfies ReconcileJob,
          { dedupKey: `shopify-order-reconcile:${companyId}:${sid}` },
        )
        .catch(() => undefined);
    }
    return { started: true };
  }

  /** Cron entry — enqueue a reconcile for every ACTIVE store of every company
   *  with Shopify connected. Reads `shopify_stores` (multi-store aware) and
   *  also covers legacy single-store tenants still on the companies.* columns. */
  async reconcileAllCompanies(): Promise<{ enqueued: number }> {
    const stores = await this.prisma.shopifyStore.findMany({
      where: { status: 'active', provider: 'shopify' },
      select: { id: true, company_id: true },
    });
    let enqueued = 0;
    const companiesWithStores = new Set<number>();
    for (const s of stores) {
      companiesWithStores.add(s.company_id);
      await this.jobQueue
        .enqueue(
          RECONCILE_QUEUE,
          { kind: 'reconcile', companyId: s.company_id, storeId: s.id } satisfies ReconcileJob,
          { dedupKey: `shopify-order-reconcile:${s.company_id}:${s.id}` },
        )
        .catch(() => undefined);
      enqueued++;
    }
    // Legacy tenants with the old companies.* token but no shopify_stores row.
    const legacy = await this.prisma.company.findMany({
      where: { shopify_admin_token_encrypted: { not: null } },
      select: { id: true },
    });
    for (const c of legacy) {
      if (companiesWithStores.has(c.id)) continue;
      await this.jobQueue
        .enqueue(
          RECONCILE_QUEUE,
          { kind: 'reconcile', companyId: c.id } satisfies ReconcileJob,
          { dedupKey: `shopify-order-reconcile:${c.id}` },
        )
        .catch(() => undefined);
      enqueued++;
    }
    return { enqueued };
  }

  /**
   * Close the drift between the mirror and Shopify for orders the mirror still
   * thinks are OPEN (archived_at null, cancelled_at null). Sois's store only
   * subscribes to orders/create + fulfillments/* — NOT orders/updated — so an
   * archive/cancel done directly in Shopify admin never reaches the mirror,
   * leaving CodesApp with more "open" orders than Shopify. This pulls the
   * authoritative closed/cancelled/fulfillment state (non-PII) for those gids in
   * batches via nodes(ids) and corrects the mirror. Never throws per batch.
   */
  async reconcileOpenOrders(
    companyId: number,
    storeId?: number | null,
  ): Promise<{ checked: number; archived: number; cancelled: number; fulfilled: number; paid: number }> {
    // Multi-Store: scope to this store's orders so a secondary-store order is
    // never checked against the WRONG store's GraphQL (it wouldn't be found →
    // the node would look deleted). The PRIMARY store additionally sweeps legacy
    // un-stamped (NULL) orders — those predate multi-store and belong to the
    // original (now primary) store. storeId omitted = legacy single-store.
    let storeWhere: Prisma.ShopifyOrderWhereInput = {};
    if (storeId) {
      const primary = await this.prisma.shopifyStore.findFirst({
        where: { company_id: companyId, is_primary: true },
        select: { id: true },
      });
      storeWhere =
        primary?.id === storeId
          ? { OR: [{ shopify_store_id: storeId }, { shopify_store_id: null }] }
          : { shopify_store_id: storeId };
    }
    const open = await this.prisma.shopifyOrder.findMany({
      where: {
        company_id: companyId,
        archived_at: null,
        cancelled_at: null,
        ...storeWhere,
      },
      select: {
        shopify_order_gid: true,
        fulfillment_status: true,
        financial_status: true,
      },
      take: 20000,
    });
    if (!open.length)
      return { checked: 0, archived: 0, cancelled: 0, fulfilled: 0, paid: 0 };

    let checked = 0;
    let archived = 0;
    let cancelled = 0;
    let fulfilled = 0;
    let paid = 0;
    const CHUNK = 50;

    type NodesRes = {
      data?: {
        nodes?: Array<
          | {
              id: string;
              closed?: boolean | null;
              closedAt?: string | null;
              cancelledAt?: string | null;
              displayFulfillmentStatus?: string | null;
              displayFinancialStatus?: string | null;
              paymentGatewayNames?: string[] | null;
              currentTotalPriceSet?: { shopMoney?: { amount?: string; currencyCode?: string } };
              totalPriceSet?: { shopMoney?: { amount?: string } };
              totalOutstandingSet?: { shopMoney?: { amount?: string } };
            }
          | null
        >;
      };
    };

    for (let i = 0; i < open.length; i += CHUNK) {
      const slice = open.slice(i, i + CHUNK);
      const ids = slice.map((s) => s.shopify_order_gid);
      const prevByGid = new Map(slice.map((s) => [s.shopify_order_gid, s.fulfillment_status]));
      const prevFinByGid = new Map(slice.map((s) => [s.shopify_order_gid, s.financial_status]));
      try {
        const res = await this.graphql<NodesRes>(
          companyId,
          `query($ids: [ID!]!) {
            nodes(ids: $ids) {
              ... on Order {
                id closed closedAt cancelledAt
                displayFulfillmentStatus displayFinancialStatus paymentGatewayNames
                currentTotalPriceSet { shopMoney { amount currencyCode } }
                totalPriceSet { shopMoney { amount } }
                totalOutstandingSet { shopMoney { amount } }
              }
            }
          }`,
          { ids },
          storeId,
        );
        for (const n of res?.data?.nodes ?? []) {
          if (!n?.id) continue;
          checked++;
          const disp = (n.displayFulfillmentStatus ?? '').toLowerCase();
          const fulfillmentStatus =
            disp === 'fulfilled' ? 'fulfilled' : disp === 'partially_fulfilled' ? 'partial' : 'unfulfilled';
          const data: Record<string, unknown> = { synced_at: new Date() };
          if (n.cancelledAt) {
            data.cancelled_at = new Date(n.cancelledAt);
            cancelled++;
          }
          if (n.closed || n.closedAt) {
            data.archived_at = n.closedAt ? new Date(n.closedAt) : new Date();
            archived++;
          }
          const prevFul = prevByGid.get(n.id);
          if (fulfillmentStatus !== prevFul) {
            data.fulfillment_status = fulfillmentStatus;
            if (fulfillmentStatus !== 'unfulfilled') fulfilled++;
          }
          // Any-source cleanup: an order cancelled in Shopify (no orders/*
          // webhook here), OR one whose fulfilment was removed (was fulfilled →
          // now unfulfilled), must drop its parcel out of Courier payments.
          if (n.cancelledAt || (prevFul !== 'unfulfilled' && fulfillmentStatus === 'unfulfilled')) {
            await this.cancelShipmentForOrder(
              companyId,
              n.id,
              n.cancelledAt ? 'cancelled' : 'unfulfilled',
            );
          }
          // Financial drift: the store has no orders/updated (or orders/paid)
          // webhook, so a "Mark as paid" done in Shopify admin never reaches the
          // mirror — leaving the payment tab showing COD still owed. Pull the
          // authoritative financial status + outstanding balance here so paid
          // orders drop out of the receivable and the total refreshes.
          const fin = n.displayFinancialStatus ?? null;
          if (fin && fin !== prevFinByGid.get(n.id)) {
            data.financial_status = fin;
            if (fin.toLowerCase() === 'paid') paid++;
          }
          const gateway = Array.isArray(n.paymentGatewayNames)
            ? n.paymentGatewayNames
                .map((g) => String(g).trim())
                .filter(Boolean)
                .join(', ')
                .slice(0, 64) || null
            : null;
          if (gateway) data.payment_gateway = gateway;
          const outstanding = this.num(n.totalOutstandingSet?.shopMoney?.amount);
          if (outstanding != null) data.total_outstanding = outstanding;
          // Cancelled → original total (current is 0 once VOIDED).
          const total = this.num(
            (n.cancelledAt ? n.totalPriceSet : n.currentTotalPriceSet)?.shopMoney?.amount,
          );
          if (total != null) data.total_price = total;
          const currency = n.currentTotalPriceSet?.shopMoney?.currencyCode;
          if (currency) data.currency = currency;
          await this.prisma.shopifyOrder
            .updateMany({
              where: { company_id: companyId, shopify_order_gid: n.id },
              data,
            })
            .catch(() => undefined);
          if (data.total_outstanding != null) await applyAdvanceToMirror(this.prisma, companyId, n.id);
        }
      } catch (e) {
        this.logger.warn(
          `reconcileOpenOrders batch failed (company ${companyId}): ${e instanceof Error ? e.message : e}`,
        );
      }
    }

    this.logger.log(
      `Order reconcile (company ${companyId}): checked=${checked} archived=${archived} cancelled=${cancelled} fulfilled=${fulfilled} paid=${paid}`,
    );
    return { checked, archived, cancelled, fulfilled, paid };
  }

  /**
   * Page through the store's orders (default 'status:open' — only orders still
   * open in Shopify, which is the working set the fulfilment/courier flow acts
   * on; an explicit 'status:any' can be passed for a full backfill) and upsert
   * each. Per order we also capture the authoritative
   * archived (`closedAt`) and cancelled (`cancelledAt`) state and the delivery
   * tracking from its fulfillments (courier + shipment status), backfilling
   * data the webhooks only provide going forward. Re-runnable and self-healing:
   * every write is an upsert on the canonical key; closure fields clear when an
   * order is reopened/uncancelled. Page size kept small — the nested
   * fulfillments push up Shopify's query cost.
   */
  async runImport(
    companyId: number,
    opts: { filter?: string; maxPages?: number; storeId?: number } = {},
  ): Promise<{ imported: number }> {
    // `filter` is the Shopify search string. Default 'status:open' = only orders
    // still OPEN in Shopify (excludes archived/closed) — the working set the
    // fulfilment queue + courier flow actually operate on. (An explicit
    // 'status:any' can still be passed for a full-record backfill.) This also
    // reaches old open orders beyond the 10k newest-order cap a status:any run
    // stops at, since the open set is much smaller.
    const filter = opts.filter ?? 'status:open';
    const maxPages = opts.maxPages ?? 400;
    const query = `query($cursor: String) {
      orders(first: 25, after: $cursor, query: "${filter}", sortKey: CREATED_AT, reverse: true) {
        edges { cursor node {
          id name
          createdAt cancelledAt closedAt
          displayFinancialStatus displayFulfillmentStatus paymentGatewayNames
          currentTotalPriceSet { shopMoney { amount currencyCode } }
          totalPriceSet { shopMoney { amount } }
          subtotalPriceSet { shopMoney { amount } }
          totalOutstandingSet { shopMoney { amount } }
          currentSubtotalPriceSet { shopMoney { amount } }
          currentTotalDiscountsSet { shopMoney { amount } }
          totalDiscountsSet { shopMoney { amount } }
          currentTotalTaxSet { shopMoney { amount } }
          totalShippingPriceSet { shopMoney { amount } }
          phone
          customer { firstName lastName phone email }
          shippingAddress { name phone city address1 address2 countryCodeV2 }
          billingAddress { name phone city address1 address2 countryCodeV2 }
          fulfillmentOrders(first: 5) { edges { node { id status } } }
          fulfillments(first: 5) { displayStatus updatedAt trackingInfo { company } }
          lineItems(first: 50) { edges { node { title quantity currentQuantity variantTitle sku
            variant { id price }
            originalUnitPriceSet { shopMoney { amount } }
            discountAllocations { allocatedAmountSet { shopMoney { amount } } } } } }
        } }
        pageInfo { hasNextPage }
      }
    }`;
    type NodeAddress = {
      name?: string | null;
      phone?: string | null;
      city?: string | null;
      address1?: string | null;
      address2?: string | null;
      countryCodeV2?: string | null;
    };
    type Node = {
      id: string;
      name?: string;
      createdAt?: string | null;
      cancelledAt?: string | null;
      closedAt?: string | null;
      fulfillments?: Array<{
        displayStatus?: string | null;
        updatedAt?: string | null;
        trackingInfo?: Array<{ company?: string | null }>;
      }>;
      displayFinancialStatus?: string | null;
      displayFulfillmentStatus?: string | null;
      paymentGatewayNames?: string[] | null;
      currentTotalPriceSet?: { shopMoney?: { amount?: string; currencyCode?: string } };
      totalPriceSet?: { shopMoney?: { amount?: string } };
      subtotalPriceSet?: { shopMoney?: { amount?: string } };
      totalOutstandingSet?: { shopMoney?: { amount?: string } };
      currentSubtotalPriceSet?: { shopMoney?: { amount?: string } };
      currentTotalDiscountsSet?: { shopMoney?: { amount?: string } };
      totalDiscountsSet?: { shopMoney?: { amount?: string } };
      currentTotalTaxSet?: { shopMoney?: { amount?: string } };
      totalShippingPriceSet?: { shopMoney?: { amount?: string } };
      phone?: string | null;
      customer?: {
        firstName?: string | null;
        lastName?: string | null;
        phone?: string | null;
        email?: string | null;
      } | null;
      shippingAddress?: NodeAddress | null;
      billingAddress?: NodeAddress | null;
      fulfillmentOrders?: { edges: Array<{ node: { id: string; status: string } }> };
      lineItems?: {
        edges: Array<{
          node: {
            title?: string;
            quantity?: number;
            currentQuantity?: number;
            sku?: string | null;
            variantTitle?: string | null;
            variant?: { id?: string; price?: string } | null;
            originalUnitPriceSet?: { shopMoney?: { amount?: string } };
            discountAllocations?: Array<{
              allocatedAmountSet?: { shopMoney?: { amount?: string } };
            }>;
          };
        }>;
      };
    };
    type Res = {
      data?: {
        orders?: {
          edges?: Array<{ cursor: string; node?: Node }>;
          pageInfo?: { hasNextPage?: boolean };
        };
      };
      errors?: Array<{ message: string }>;
    };

    let completed = false;
    let cursor: string | null = null;
    let imported = 0;
    for (let page = 0; page < maxPages; page++) {
      let res: Res;
      try {
        res = await this.graphql<Res>(companyId, query, { cursor }, opts.storeId);
      } catch (e) {
        this.logger.warn(
          `Order import page failed (company ${companyId}): ${
            e instanceof Error ? e.message : String(e)
          }`,
        );
        break;
      }
      const edges = res?.data?.orders?.edges ?? [];
      for (const edge of edges) {
        const n = edge.node;
        if (!n?.id) continue;
        const addr = deliveryAddress(n.shippingAddress, n.billingAddress);
        // Current lines only (an edited order keeps removed lines at currentQuantity 0).
        // (A cancelled / fully-refunded order keeps its ordered lines — see mirrorLines.)
        const li = mirrorLines((n.lineItems?.edges ?? []).map((e) => e.node)).map((x) => ({
          node: x.line,
          qty: x.qty,
        }));
        const dispFul = (n.displayFulfillmentStatus ?? '').toLowerCase();
        // Delivery tracking from the order's fulfillments (latest wins).
        const ful = n.fulfillments ?? [];
        const lastFul = ful.length ? ful[ful.length - 1] : null;
        const trackingCompany =
          ful
            .map((f) => f.trackingInfo?.[0]?.company)
            .filter((c): c is string => !!c)
            .pop() ?? null;
        const deliveryStatus = lastFul?.displayStatus
          ? lastFul.displayStatus.toLowerCase()
          : null;
        const deliveredAt =
          deliveryStatus === 'delivered' && lastFul?.updatedAt
            ? new Date(lastFul.updatedAt)
            : null;
        await this.upsertOrder(
          companyId,
          {
            orderGid: n.id,
            orderName: n.name ?? null,
            orderNumber: n.name ? n.name.replace(/[^0-9]/g, '') : null,
            fulfillmentOrderGid:
              n.fulfillmentOrders?.edges.find(
                (e) => e.node.status !== 'CLOSED' && e.node.status !== 'CANCELLED',
              )?.node.id ?? null,
            // Consignee = the SHIPPING name (agent corrections live there).
            customerName:
              addr?.name ||
              [n.customer?.firstName, n.customer?.lastName]
                .filter(Boolean)
                .join(' ') ||
              null,
            phone: addr?.phone || n.phone || n.customer?.phone || null,
            email: n.customer?.email ?? null,
            city: addr?.city ?? null,
            address1: addr?.address1 ?? null,
            address2: addr?.address2 ?? null,
            countryCode: addr?.countryCodeV2 ?? null,
            // A cancelled (VOIDED) order's CURRENT total is 0 — keep the ORIGINAL
            // amount so returns / cancellations still show their real value.
            totalPrice: this.num(
              (n.cancelledAt ? n.totalPriceSet : n.currentTotalPriceSet)?.shopMoney?.amount,
            ),
            totalOutstanding: this.num(n.totalOutstandingSet?.shopMoney?.amount),
            subtotalPrice: this.num(
              (n.cancelledAt ? n.subtotalPriceSet : n.currentSubtotalPriceSet)?.shopMoney?.amount,
            ),
            // Cancelled (VOIDED) → current discounts read 0; keep the original.
            totalDiscounts: this.num(
              (n.cancelledAt ? n.totalDiscountsSet : n.currentTotalDiscountsSet)?.shopMoney?.amount,
            ),
            totalTax: this.num(n.currentTotalTaxSet?.shopMoney?.amount),
            totalShipping: this.num(n.totalShippingPriceSet?.shopMoney?.amount),
            currency: n.currentTotalPriceSet?.shopMoney?.currencyCode ?? null,
            financialStatus: n.displayFinancialStatus ?? null,
            paymentGateway: Array.isArray(n.paymentGatewayNames)
              ? n.paymentGatewayNames
                  .map((g) => String(g).trim())
                  .filter(Boolean)
                  .join(', ')
                  .slice(0, 64) || null
              : null,
            // Map Shopify's UNFULFILLED/FULFILLED/PARTIALLY_FULFILLED display
            // enum to the lower-case value the queue filter expects.
            fulfillmentStatus:
              dispFul === 'fulfilled'
                ? 'fulfilled'
                : dispFul === 'partially_fulfilled'
                  ? 'partial'
                  : 'unfulfilled',
            lineItems: li.map((e) => ({
              title: e.node.title ?? null,
              quantity: e.qty,
              sku: e.node.sku || null,
              variantId: e.node.variant?.id ?? null,
              variantTitle: e.node.variantTitle ?? null,
              // Price AT ORDER TIME (before discounts), not today's catalogue price.
              price: e.node.originalUnitPriceSet?.shopMoney?.amount ?? e.node.variant?.price ?? null,
              lineDiscount: discountOnUnits(
                e.node,
                (e.node.discountAllocations ?? []).reduce((s, d) => s + (this.num(d.allocatedAmountSet?.shopMoney?.amount) ?? 0), 0),
                e.qty,
              ),
            })),
            lineItemsSummary: formatLineItemsSummary(
              li.map((e) => ({
                title: e.node.title ?? null,
                quantity: e.qty,
                variantTitle: e.node.variantTitle ?? null,
              })),
            ),
            shopifyCreatedAt: n.createdAt ? new Date(n.createdAt) : null,
            cancelledAt: n.cancelledAt ? new Date(n.cancelledAt) : null,
            trackingCompany,
            deliveryStatus,
            deliveredAt,
          },
          'import',
          // Multi-Store: stamp the imported order with its store (write-once).
          opts.storeId ?? undefined,
        );
        // Authoritative closure state — archived from `closedAt`, cancelled from
        // `cancelledAt`. Explicit so a reopened/uncancelled order clears them.
        await this.prisma.shopifyOrder
          .updateMany({
            where: { company_id: companyId, shopify_order_gid: n.id },
            data: {
              archived_at: n.closedAt ? new Date(n.closedAt) : null,
              cancelled_at: n.cancelledAt ? new Date(n.cancelledAt) : null,
            },
          })
          .catch(() => null);
        imported++;
      }
      if (!res?.data?.orders?.pageInfo?.hasNextPage || !edges.length) {
        completed = true;
        break;
      }
      cursor = edges[edges.length - 1].cursor;
    }

    this.logger.log(
      `Order import complete (company ${companyId}): ${imported} orders${
        completed ? '' : ' (partial — did not finish paging)'
      }`,
    );
    return { imported };
  }

  private num(v: unknown): number | null {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  // ── Self-contained Shopify Admin GraphQL (mirrors the fulfilment client) ──
  private async getAdminApi(
    companyId: number,
    storeId?: number | null,
  ): Promise<{ token: string; shopDomain: string; apiVersion: string }> {
    // Multi-Store: prefer a shopify_stores row (selected store, else primary),
    // falling back to the legacy companies.* + shopify_order_configs columns.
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
      if (!shopDomain) throw new Error('No Shopify store domain set.');
      return { token, shopDomain, apiVersion: store.api_version || DEFAULT_API_VERSION };
    }

    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { shopify_admin_token_encrypted: true },
    });
    if (!company?.shopify_admin_token_encrypted) {
      throw new Error('No Shopify Admin API token configured.');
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
    if (!shopDomain) throw new Error('No Shopify store domain set.');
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
      if (!res.ok) throw new Error(`Shopify API ${res.status}: ${JSON.stringify(json)}`);
      return json;
    } finally {
      clearTimeout(timer);
    }
  }

  // ── Ad attribution: first-touch customer journey (UTM) ─────────────────────

  /** Enqueue a journey fetch (small delay — Shopify computes it a little late). */
  async enqueueJourney(
    companyId: number,
    orderGid: string,
    storeId?: number | null,
    attempt = 0,
  ): Promise<void> {
    await this.jobQueue
      .enqueue(
        JOURNEY_QUEUE,
        { kind: 'journey', companyId, orderGid, storeId, attempt } as JourneyJob,
        {
          // Shopify builds the journey hours after the order: 3m, 30m, 2h, 6h, 24h.
          delayMs: [3, 30, 120, 360, 1440][Math.min(attempt, 4)] * 60_000,
          dedupKey: `journey:${companyId}:${orderGid}`,
          maxAttempts: 2,
        },
      )
      .catch(() => undefined);
  }

  /**
   * Fetch an order's Shopify customer journey and store EVERY visit as an
   * `order_touchpoints` row (first visit, up to 20 moments, last visit) — the
   * input for the Growth attribution models (first click, last click, linear,
   * position, time decay). Also keeps the mirror's utm_* (first touch, else
   * last) for legacy readers. Best-effort — never throws. If Shopify has not
   * computed the journey yet (`ready:false`), re-enqueue once.
   */
  async fetchOrderJourney(
    companyId: number,
    orderGid: string,
    storeId?: number | null,
    attempt = 0,
  ): Promise<void> {
    const visit = 'occurredAt landingPage referrerUrl source utmParameters { campaign source medium content }';
    const full = `query($id: ID!){ order(id:$id){ createdAt customerJourneySummary { ready
      firstVisit { ${visit} } lastVisit { ${visit} }
      moments(first: 20) { nodes { occurredAt ... on CustomerVisit { landingPage referrerUrl source utmParameters { campaign source medium content } } } } } } }`;
    const lite = `query($id: ID!){ order(id:$id){ createdAt customerJourneySummary { ready
      firstVisit { ${visit} } lastVisit { ${visit} } } } }`;
    type Utm = { campaign?: string | null; source?: string | null; medium?: string | null; content?: string | null } | null;
    type Visit = {
      occurredAt?: string | null;
      landingPage?: string | null;
      referrerUrl?: string | null;
      source?: string | null;
      utmParameters?: Utm;
    } | null;
    type JourneyResp = {
      errors?: unknown;
      data?: {
        order?: {
          createdAt?: string;
          customerJourneySummary?: {
            ready?: boolean;
            firstVisit?: Visit;
            lastVisit?: Visit;
            moments?: { nodes?: Visit[] } | null;
          } | null;
        } | null;
      };
    };
    let resp: JourneyResp | null = null;
    for (const query of [full, lite]) {
      try {
        resp = await this.graphql<JourneyResp>(companyId, query, { id: orderGid }, storeId);
        if (!resp.errors) break;
      } catch (e) {
        this.logger.debug(
          `journey fetch failed (company ${companyId}, ${orderGid}): ${e instanceof Error ? e.message : String(e)}`,
        );
        resp = null;
      }
    }
    const cj = resp?.data?.order?.customerJourneySummary;
    if (!cj) return;
    if (cj.ready === false && attempt < 4) {
      await this.enqueueJourney(companyId, orderGid, storeId, attempt + 1);
      return;
    }

    // De-duplicate visits by timestamp (firstVisit/lastVisit also appear in moments).
    const seen = new Set<string>();
    const visits: NonNullable<Visit>[] = [];
    for (const v of [cj.firstVisit, ...(cj.moments?.nodes ?? []), cj.lastVisit]) {
      if (!v?.occurredAt || seen.has(v.occurredAt)) continue;
      seen.add(v.occurredAt);
      visits.push(v);
    }
    visits.sort((a, b) => Date.parse(a.occurredAt!) - Date.parse(b.occurredAt!));
    if (visits.length) {
      const rows = visits.slice(0, 40).map((v, i) => {
        const u = v.utmParameters ?? {};
        const c = classify({
          occurredAt: new Date(v.occurredAt!),
          source: 'shopify_journey',
          utmSource: u.source,
          utmMedium: u.medium,
          utmCampaign: u.campaign,
          utmContent: u.content,
          landingPage: v.landingPage,
          referrer: v.referrerUrl || v.source,
        });
        return {
          company_id: companyId,
          order_gid: orderGid,
          seq: i,
          occurred_at: new Date(v.occurredAt!),
          source: 'shopify_journey',
          channel: c.channel,
          platform: c.platform,
          utm_source: u.source?.slice(0, 255) ?? null,
          utm_medium: u.medium?.slice(0, 255) ?? null,
          utm_campaign: u.campaign?.slice(0, 512) ?? null,
          utm_content: u.content?.slice(0, 512) ?? null,
          click_id_type: c.clickIdType,
          landing_page: v.landingPage ?? null,
          referrer: (v.referrerUrl || v.source) ?? null,
        };
      });
      await this.prisma
        .$transaction([
          this.prisma.orderTouchpoint.deleteMany({ where: { company_id: companyId, order_gid: orderGid } }),
          this.prisma.orderTouchpoint.createMany({ data: rows, skipDuplicates: true }),
        ])
        .catch((e) => this.logger.warn(`touchpoints write failed (${orderGid}): ${(e as Error).message}`));
    }

    const fv = cj.firstVisit?.utmParameters;
    const lv = cj.lastVisit?.utmParameters;
    const campaign = fv?.campaign || lv?.campaign || null;
    // synced_at bump → @updatedAt moves → the Growth facts builder re-attributes this order.
    const data: Record<string, string | Date | null> = { synced_at: new Date() };
    if (campaign) {
      data.utm_campaign = campaign.slice(0, 512);
      data.utm_source = (fv?.source || lv?.source || cj.firstVisit?.source || null)?.slice(0, 255) ?? null;
      data.utm_medium = (fv?.medium || lv?.medium || null)?.slice(0, 255) ?? null;
      data.utm_content = (fv?.content || lv?.content || null)?.slice(0, 512) ?? null;
    }
    await this.prisma.shopifyOrder
      .updateMany({ where: { company_id: companyId, shopify_order_gid: orderGid }, data })
      .catch(() => undefined);
  }

  /**
   * Retroactively fetch journeys for recent Shopify orders that have no
   * touchpoints yet (so first/last-click attribution works on history). Bounded.
   */
  async backfillAttribution(
    companyId: number,
    days = 90,
  ): Promise<{ enqueued: number }> {
    const since = new Date(Date.now() - Math.min(days, 180) * 86_400_000);
    const orders = await this.prisma.$queryRawUnsafe<Array<{ gid: string; store: number | null }>>(
      `SELECT o.shopify_order_gid gid, o.shopify_store_id store
         FROM shopify_orders o
        WHERE o.company_id = ? AND o.provider = 'shopify' AND o.shopify_created_at >= ?
          AND NOT EXISTS (SELECT 1 FROM order_touchpoints t WHERE t.company_id = o.company_id
                AND t.order_gid COLLATE utf8mb4_general_ci = o.shopify_order_gid COLLATE utf8mb4_general_ci)
        ORDER BY o.shopify_created_at DESC
        LIMIT 40000`,
      companyId,
      since,
    );
    for (const o of orders) {
      await this.jobQueue
        .enqueue(
          JOURNEY_QUEUE,
          { kind: 'journey', companyId, orderGid: o.gid, storeId: o.store, attempt: 1 } as JourneyJob,
          { dedupKey: `journey:${companyId}:${o.gid}`, maxAttempts: 1, priority: 8 }, // live orders first
        )
        .catch(() => undefined);
    }
    return { enqueued: orders.length };
  }

  /**
   * Fill the financial breakdown for every mirror row that lacks it
   * (`subtotal_price IS NULL`), any age, every store. One job per store; each
   * job does FIN_BATCHES_PER_JOB × FIN_BATCH orders and re-enqueues itself.
   */
  async backfillFinancials(companyId: number, _days = 0, storeId?: number): Promise<{ started: true; stores: number; missing: number }> {
    const rows = await this.prisma.$queryRawUnsafe<Array<{ s: number | null; c: bigint }>>(
      `SELECT shopify_store_id s, COUNT(*) c FROM shopify_orders
        WHERE company_id = ? AND subtotal_price IS NULL ${storeId ? 'AND shopify_store_id = ?' : ''}
        GROUP BY shopify_store_id`,
      ...(storeId ? [companyId, storeId] : [companyId]),
    );
    for (const r of rows) {
      await this.jobQueue.enqueue(
        FINANCIALS_QUEUE,
        { kind: 'financials', companyId, storeId: r.s == null ? null : Number(r.s), afterId: 0 } as FinancialsJob,
        { dedupKey: `shopify-financials:${companyId}:${r.s ?? 'legacy'}`, maxAttempts: 5 },
      );
    }
    return { started: true, stores: rows.length, missing: rows.reduce((a, r) => a + Number(r.c), 0) };
  }

  /** Coverage of the financial breakdown (for the progress chip). */
  async financialsCoverage(companyId: number): Promise<{ total: number; missing: number; pct: number }> {
    const [r] = await this.prisma.$queryRawUnsafe<Array<{ t: bigint; m: bigint }>>(
      'SELECT COUNT(*) t, SUM(subtotal_price IS NULL) m FROM shopify_orders WHERE company_id = ?',
      companyId,
    );
    const total = Number(r?.t ?? 0);
    const missing = Number(r?.m ?? 0);
    return { total, missing, pct: total ? Math.round(((total - missing) / total) * 1000) / 10 : 100 };
  }

  private async runFinancialsBackfill(job: FinancialsJob): Promise<void> {
    const { companyId, storeId } = job;
    let afterId = job.afterId;
    const storeSql = storeId == null ? 'shopify_store_id IS NULL' : 'shopify_store_id = ?';
    const query = `query($ids: [ID!]!) {
      nodes(ids: $ids) { ... on Order {
        id cancelledAt
        subtotalPriceSet { shopMoney { amount } }
        currentSubtotalPriceSet { shopMoney { amount } }
        totalDiscountsSet { shopMoney { amount } }
        currentTotalDiscountsSet { shopMoney { amount } }
        totalShippingPriceSet { shopMoney { amount } }
        currentTotalTaxSet { shopMoney { amount } }
        lineItems(first: 50) { edges { node { title quantity currentQuantity
          originalUnitPriceSet { shopMoney { amount } }
          discountAllocations { allocatedAmountSet { shopMoney { amount } } } } } }
      } }
    }`;
    type Money = { shopMoney?: { amount?: string } } | null | undefined;
    type OrderNode = {
      id: string;
      cancelledAt: string | null;
      subtotalPriceSet?: Money;
      currentSubtotalPriceSet?: Money;
      totalDiscountsSet?: Money;
      currentTotalDiscountsSet?: Money;
      totalShippingPriceSet?: Money;
      currentTotalTaxSet?: Money;
      lineItems?: { edges?: Array<{ node: { title?: string; quantity?: number; currentQuantity?: number; originalUnitPriceSet?: Money; discountAllocations?: Array<{ allocatedAmountSet?: Money }> } }> };
    } | null;
    const amt = (m: Money) => this.num(m?.shopMoney?.amount);

    for (let b = 0; b < FIN_BATCHES_PER_JOB; b++) {
      const rows = await this.prisma.$queryRawUnsafe<Array<{ id: number; gid: string; line_items: unknown }>>(
        `SELECT id, shopify_order_gid gid, line_items FROM shopify_orders
          WHERE company_id = ? AND ${storeSql} AND subtotal_price IS NULL AND id > ?
          ORDER BY id LIMIT ${FIN_BATCH}`,
        ...(storeId == null ? [companyId, afterId] : [companyId, storeId, afterId]),
      );
      if (!rows.length) {
        this.logger.log(`financials backfill done: company ${companyId} store ${storeId ?? 'legacy'}`);
        return;
      }
      afterId = rows[rows.length - 1].id;
      type GqlRes = { data?: { nodes?: OrderNode[] }; errors?: Array<{ message?: string; extensions?: { code?: string } }> };
      let res = null as GqlRes | null;
      for (let attempt = 0; attempt < 6; attempt++) {
        res = await this.graphql<GqlRes>(companyId, query, { ids: rows.map((r) => r.gid) }, storeId);
        const throttled = res?.errors?.some((e) => e.extensions?.code === 'THROTTLED');
        if (!throttled) break;
        await new Promise((r) => setTimeout(r, 2_000 * (attempt + 1)));
      }
      if (res?.errors?.length && !res.data?.nodes) {
        throw new Error(`financials backfill: ${res.errors.map((e) => e.message).join('; ').slice(0, 300)}`);
      }
      const byGid = new Map<string, OrderNode>();
      for (const node of res?.data?.nodes ?? []) if (node?.id) byGid.set(node.id, node);
      for (const r of rows) {
        const node = byGid.get(r.gid);
        if (!node) {
          // Deleted in Shopify: mark as "no breakdown available" so we don't retry forever.
          await this.prisma.$executeRawUnsafe(
            'UPDATE shopify_orders SET subtotal_price = GREATEST(0, COALESCE(total_price,0) - COALESCE(total_shipping,0) - COALESCE(total_tax,0)), total_discounts = COALESCE(total_discounts, 0) WHERE id = ? AND subtotal_price IS NULL',
            r.id,
          );
          continue;
        }
        const cancelled = !!node.cancelledAt;
        const subtotal = amt(cancelled ? node.subtotalPriceSet : node.currentSubtotalPriceSet) ?? amt(node.subtotalPriceSet);
        const discounts = amt(cancelled ? node.totalDiscountsSet : node.currentTotalDiscountsSet) ?? amt(node.totalDiscountsSet) ?? 0;
        const shipping = amt(node.totalShippingPriceSet);
        const tax = amt(node.currentTotalTaxSet);
        // Merge order-time price + discount into the stored line items (same order/length only).
        let lines: string | null = null;
        // Same live-lines rule as every mirror writer (removed lines dropped), so the
        // positional merge lines up with the stored (current-only) list.
        const edges = mirrorLines((node.lineItems?.edges ?? []).map((e) => e.node)).map((x) => ({ node: x.line, qty: x.qty }));
        const stored = Array.isArray(r.line_items) ? (r.line_items as Array<Record<string, unknown>>) : null;
        if (stored && stored.length === edges.length) {
          lines = JSON.stringify(
            stored.map((l, i) => {
              const e = edges[i].node;
              const price = amt(e.originalUnitPriceSet);
              const disc = discountOnUnits(
                e,
                (e.discountAllocations ?? []).reduce((acc, d) => acc + (amt(d.allocatedAmountSet) ?? 0), 0),
                edges[i].qty,
              );
              return { ...l, ...(price != null ? { price: String(price) } : {}), lineDiscount: disc };
            }),
          );
        }
        await this.prisma.$executeRawUnsafe(
          `UPDATE shopify_orders
              SET subtotal_price = ?, total_discounts = ?, total_shipping = COALESCE(?, total_shipping),
                  total_tax = COALESCE(?, total_tax)${lines ? ', line_items = ?' : ''}, updated_at = NOW(3)
            WHERE id = ?`,
          ...(lines ? [subtotal ?? 0, discounts, shipping, tax, lines, r.id] : [subtotal ?? 0, discounts, shipping, tax, r.id]),
        );
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    // More left → next slice (fresh lease, resumes after the last id).
    await this.jobQueue.enqueue(
      FINANCIALS_QUEUE,
      { ...job, afterId } as FinancialsJob,
      { dedupKey: `shopify-financials:${companyId}:${storeId ?? 'legacy'}:${afterId}`, maxAttempts: 5 },
    );
  }
}
