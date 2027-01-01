import { OrderAttributionService } from '../../../common/services/order-attribution.service';
import {
  bundlesOnOrder,
  currentItemsMoney,
  friendlyEditError,
  isEditableDiscount,
  matchAddedBundles,
  parseStoredBundles,
  perUnitDiscount,
  planLineDiscount,
  priceBundleParts,
  productSearchTerms,
  round2,
  type AddedLine,
  type EditorBundle,
  type PricedPart,
  type StoredBundle,
} from './order-edit';
import { netOrderSql, salesFromRow, salesSelectSql } from '../../../common/utils/sales';
import { phoneVariants } from '../../../common/utils/contact-phone';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as https from 'https';
import { Prisma } from '@prisma/client';
import { isReturned } from '../../../common/utils/shipment-outcome';
import { PrismaService } from '../../../prisma/prisma.service';
import { EncryptionService } from '../../../common/services/encryption.service';
import { CacheService } from '../../../common/services/cache.service';
import { ShopifyTokenService } from './shopify-token.service';
import { JobQueueService } from '../../../common/services/job-queue.service';
import { FeatureService } from '../../../common/services/feature.service';
import { OrderIdempotencyService } from '../../../common/services/order-idempotency.service';
import { AgentActivityService } from '../../../common/services/agent-activity.service';
import { ShopifyOrderSyncService } from './shopify-order-sync.service';
import { parseWooGid, wooAdminUrl } from '../commerce/woo-order';
import { WooCommerceService } from '../commerce/woocommerce.service';
import { UsageMeteringService } from '../../usage-metering/usage-metering.service';
import { InboxService } from '../../inbox/inbox.service';
import { SendMessageType } from '../../inbox/dto/send-message.dto';
import { AiKnowledgeService } from '../../ai/ai-knowledge.service';
import { AiRagService, RagItem } from '../../ai/ai-rag.service';
import { COURIER_DISPLAY_NAME, courierTrackingUrl } from '../../couriers/couriers.constants';
import { formatLineItemsSummary } from '../../../common/utils/line-items-summary';
import { discountOnUnits, effectiveQty, mirrorLines } from '../../../common/utils/order-lines';
import { deliveryAddress } from '../../../common/utils/order-address';
import { runsBackground } from '../../../common/utils/process-role';
import { classifySearch, likeContains } from '../../../common/utils/search';
import { TrackingLinkService } from '../../../common/services/tracking-link.service';
import { trackingRef } from '../../../common/utils/tracking-link';
import { SharedStateService } from '../../../common/services/shared-state.service';
import { matchShopifyHmac } from './webhook-hmac';
import {
  advanceNoteLine,
  advanceTag,
  applyAdvanceToMirror,
  codToCollect,
  legacyAdvanceTags,
} from '../../../common/utils/order-advance';

export interface ShopifyOrderPayload {
  id?: number | string;
  admin_graphql_api_id?: string;
  name?: string;
  order_number?: number | string;
  number?: number | string;
  total_price?: string;
  currency?: string;
  financial_status?: string;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  fulfillment_status?: string | null;
  phone?: string;
  email?: string;
  total_outstanding?: string;
  customer?: {
    first_name?: string;
    last_name?: string;
    phone?: string;
    email?: string;
  };
  shipping_address?: {
    phone?: string;
    city?: string;
    address1?: string;
    address2?: string;
    name?: string;
    first_name?: string;
    last_name?: string;
  };
  billing_address?: ShopifyOrderPayload['shipping_address'];
  line_items?: Array<{ quantity?: number; title?: string }>;
  // Links an order back to its checkout (abandoned-cart conversion marking).
  checkout_token?: string;
  // Populated when a delivery notification is built from a fulfillments/update
  // webhook (normalizeFulfillment) — used by the tracking_* template fields.
  tracking_number?: string;
  tracking_url?: string;
  tracking_company?: string;
  // Populated for abandoned-cart recovery (normalizeCheckout) — the Shopify
  // "complete your purchase" link.
  recovery_url?: string;
}

// Shape of a Shopify checkouts/create|update webhook payload (subset we use).
interface ShopifyCheckoutPayload {
  id?: number | string;
  token?: string;
  abandoned_checkout_url?: string;
  phone?: string;
  email?: string;
  customer?: {
    first_name?: string;
    last_name?: string;
    phone?: string;
    email?: string;
  };
  shipping_address?: {
    phone?: string;
    first_name?: string;
    last_name?: string;
    address1?: string;
    address2?: string;
    city?: string;
    province?: string;
    province_code?: string;
    zip?: string;
    country?: string;
    country_code?: string;
  };
  billing_address?: { phone?: string };
  // Shopify sends variant_id/price/variant_title here — captured into
  // `items_json` so the Create-order modal can pre-fill the cart's products.
  line_items?: Array<{
    quantity?: number;
    title?: string;
    variant_id?: number | string | null;
    /** Ready-made variant id (WooCommerce carts). */
    variant_gid?: string | null;
    variant_title?: string | null;
    price?: string | number | null;
  }>;
  // Cart value — used to prioritise + report "value at risk".
  total_price?: string;
  currency?: string;
  presentment_currency?: string;
}

// Shape of a Shopify fulfillments/update webhook payload (subset we use).
interface ShopifyFulfillmentPayload {
  id?: number | string;
  order_id?: number | string;
  name?: string;
  status?: string;
  shipment_status?: string | null;
  email?: string;
  tracking_number?: string;
  tracking_numbers?: string[];
  tracking_url?: string;
  tracking_urls?: string[];
  tracking_company?: string;
  destination?: {
    first_name?: string;
    last_name?: string;
    phone?: string;
    city?: string;
    address1?: string;
    address2?: string;
  };
  line_items?: Array<{ quantity?: number; title?: string }>;
}

// Per-event delivery-notification config (stored as a JSON map keyed by
// event_key on shopify_order_configs.delivery_notifications).
export interface DeliveryNotificationCfg {
  templateId: number | null;
  variableMap: Record<string, string>;
  enabled: boolean;
}

/** One step of a multi-step abandoned-cart recovery sequence. */
export interface AbandonedCartStep {
  delayMinutes: number;
  templateId: number;
  variableMap: Record<string, string>;
}

// The catalogue of supported delivery-notification events + their source.
// `order_*` come from orders/* webhooks; the shipment statuses come from
// fulfillments/update `shipment_status` (only if the carrier reports them).
export const DELIVERY_EVENTS: Array<{
  key: string;
  label: string;
  source: string;
}> = [
  { key: 'order_fulfilled', label: 'Shipped (order fulfilled)', source: 'orders/fulfilled' },
  { key: 'order_cancelled', label: 'Cancelled', source: 'orders/cancelled' },
  { key: 'out_for_delivery', label: 'Out for delivery', source: 'fulfillments/update' },
  { key: 'delivered', label: 'Delivered', source: 'fulfillments/update' },
  { key: 'attempted', label: 'Delivery attempted', source: 'fulfillments/update' },
  { key: 'failed', label: 'Delivery failed', source: 'fulfillments/update' },
  { key: 'abandoned_cart', label: 'Abandoned cart recovery', source: 'checkouts/update' },
  // Raised by CouriersModule, not a Shopify webhook: either our pre-booking
  // address-quality check or a courier's bad-address failure reason. Asks the
  // customer to confirm/correct their delivery address.
  {
    key: 'address_issue',
    label: 'Address needs confirmation',
    source: 'courier / address check',
  },
];
const DELIVERY_EVENT_KEYS = new Set(DELIVERY_EVENTS.map((e) => e.key));

// Shopify shipment_status -> our event_key (only the statuses we notify on).
const SHIPMENT_STATUS_EVENT: Record<string, string> = {
  out_for_delivery: 'out_for_delivery',
  delivered: 'delivered',
  attempted_delivery: 'attempted',
  failure: 'failed',
};

type ShopifyJob =
  | {
      kind: 'send';
      companyId: number;
      shopDomain: string;
      order: ShopifyOrderPayload;
      shopifyStoreId?: number | null;
    }
  | {
      kind: 'tag';
      companyId: number;
      orderMessageId: number;
      decision: 'confirm' | 'cancel';
    }
  | { kind: 'pendingTag'; companyId: number; orderMessageId: number }
  | { kind: 'noWhatsapp'; companyId: number; orderMessageId: number }
  | { kind: 'syncKnowledge'; companyId: number; storeId?: number }
  | { kind: 'syncCancellations'; companyId: number }
  | { kind: 'syncOrderSources'; companyId: number }
  | { kind: 'backfillPrepaidTags'; companyId: number }
  | { kind: 'healEmptyLines'; companyId: number; beforeId?: number }
  | { kind: 'reconcileOrderCarts'; companyId: number; order: ShopifyOrderPayload }
  | {
      kind: 'notify';
      companyId: number;
      eventKey: string;
      order: ShopifyOrderPayload;
    }
  | {
      kind: 'abandonedRecovery';
      companyId: number;
      checkoutToken: string;
      stepIndex?: number;
    }
  // An unfinished checkout sent by the WooCommerce plugin.
  | { kind: 'checkoutCart'; companyId: number; storeId: number; checkout: ShopifyCheckoutPayload }
  // Inventory module: pull the catalogue into the local mirror.
  | { kind: 'syncInventory'; companyId: number; storeId?: number | null }
  // Push one variant's local_qty → Shopify "available".
  | { kind: 'pushQty'; companyId: number; variantId: number }
  | { kind: 'pushCost'; companyId: number; variantId: number }
  | { kind: 'pushPrice'; companyId: number; variantId: number }
  // Auto-restock a physically-received RTO parcel's items.
  | { kind: 'restockReturn'; companyId: number; shipmentId: number };

/** A ProductVariant node as the inventory sync reads it (main pass + bundle
 *  component backfill share this shape, so the upsert lives in one helper). */
export interface InvSyncVariantNode {
  id: string;
  title: string | null;
  sku: string | null;
  barcode: string | null;
  price: string | null;
  compareAtPrice?: string | null;
  inventoryQuantity: number | null;
  inventoryItem: {
    id: string | null;
    unitCost?: { amount?: string | null } | null;
  } | null;
  requiresComponents?: boolean | null;
  productVariantComponents?: {
    edges: Array<{
      node: { quantity: number | null; productVariant: { id: string } | null };
    }>;
  } | null;
}
/** A Product node (without its variants edge) for the shared product upsert. */
export interface InvSyncProductNode {
  id: string;
  title: string | null;
  handle: string | null;
  status: string | null;
  productType: string | null;
  vendor: string | null;
  featuredImage: { url: string | null } | null;
}

// Hardcoded (NOT client-configurable) tag applied to a Shopify order when its
// WhatsApp confirmation could not be delivered (wrong number / no WhatsApp).
const NO_WHATSAPP_TAG = '⚠ NO WhatsApp';

// Hardcoded tag added to a Shopify CUSTOMER when a parcel is returned (RTO) —
// the customer didn't receive/accept it. Applied by processReturn's blacklist
// step. Same literal is used for the local contact tag (see shipment.service).
const CUSTOMER_BLACKLIST_TAG = 'black list';

// Hardcoded (NOT client-configurable) tag added to a Shopify ORDER when an agent
// marks it "no response" — an Awaiting / No-WhatsApp customer they called who
// didn't answer. Removed automatically when the order is later confirmed/cancelled.
const NO_RESPONSE_TAG = '❌ NO RESPONSE';

// Shopify ships a new stable API version each quarter. Keep newest first;
// the first entry is the default when a company hasn't chosen one.
export const SHOPIFY_API_VERSIONS = [
  '2026-10',
  '2026-07',
  '2026-04',
  '2026-01',
  '2025-10',
  '2025-07',
  '2025-04',
  '2025-01',
  '2024-10',
];
const DEFAULT_SHOPIFY_API_VERSION = SHOPIFY_API_VERSIONS[0];
// Fixed (not client-configurable) — phone normalization default.
const DEFAULT_COUNTRY_CODE = '92';

/**
 * An order-edit add after bundle resolution (see `expandBundleAdds`):
 *  • `variant` — add a real product variant via `orderEditAddVariant`
 *    (plain products + expanded bundle components).
 *  • `custom`  — add a priced custom line via `orderEditAddCustomItem`
 *    (a bundle whose components couldn't be resolved — Shopify rejects a raw
 *    bundle `orderEditAddVariant`, so this keeps the edit from failing).
 */
type ExpandedAdd = { ref: string; quantity: number; discountAmount?: number | null } & (
  | { kind: 'variant'; variantId: string; bundle?: AddedLine['bundle'] }
  | { kind: 'custom'; title: string; price: number }
);
/** Item changes of an order edit. `discountAmount` = the LINE's total discount. */
export type OrderItemChanges = {
  updates?: Array<{
    /** The ORIGINAL order LineItem id (preferred, exact match). */
    lineItemId?: string | null;
    variantId?: string | null;
    title?: string | null;
    quantity: number;
    discountAmount?: number | null;
  }>;
  /** `less` = parts left out of an added bundle (variant id -> units). */
  adds?: Array<{ variantId: string; quantity: number; discountAmount?: number | null; less?: Record<string, number> | null }>;
  shipping?: { title: string; amount: number } | null;
};
/** A refused part of an edit. ref = order line id, `add:<index>` or null. */
export type OrderEditIssue = { ref: string | null; message: string };
/**
 * Max contacts that may share a name before it's considered too common to
 * identify a shopper (see `isDistinctiveName`). 2 — not 1 — because the very
 * case the name fallback exists for is a shopper who checked out under a
 * SECOND identity, which creates a second contact with the same name.
 */
const NAME_MATCH_MAX_CONTACTS = 2;
const SHOPIFY_TIMEOUT_MS = 10_000;

// Fixed set of Shopify order fields a client can map into a template's
// {{n}} variables. The frontend mirrors this list; the value extractor
// (Phase 4) reads the same keys off the orders/create payload.
export const SHOPIFY_ORDER_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'order_name', label: 'Order name (#1001)' },
  { key: 'order_number', label: 'Order number' },
  { key: 'total_price', label: 'Total price' },
  { key: 'currency', label: 'Currency' },
  { key: 'customer_first_name', label: 'Customer first name' },
  { key: 'customer_last_name', label: 'Customer last name' },
  { key: 'customer_full_name', label: 'Customer full name' },
  { key: 'customer_phone', label: 'Customer phone' },
  { key: 'financial_status', label: 'Financial status' },
  { key: 'fulfillment_status', label: 'Fulfillment status' },
  { key: 'line_items_summary', label: 'Line items summary' },
  { key: 'shipping_city', label: 'Shipping city' },
  { key: 'shipping_address1', label: 'Shipping address line 1' },
  {
    key: 'shipping_full_address',
    label: 'Shipping full address (line1 + line2 + city, no postal code)',
  },
  // Tracking fields — populated for delivery (shipment-status) notifications.
  { key: 'tracking_number', label: 'Tracking number' },
  { key: 'tracking_url', label: 'Tracking URL' },
  { key: 'tracking_company', label: 'Carrier / tracking company' },
  // Abandoned-cart recovery link.
  { key: 'recovery_url', label: 'Cart recovery URL (abandoned cart)' },
  // Branded public per-order tracking page (full order + live courier timeline).
  // The URL is built per-order at send time (a secret token is minted lazily) —
  // extractOrderValue returns '' for this key; processOrderSend fills it.
  { key: 'tracking_page_url', label: 'Order tracking page URL (public, branded)' },
];
const SHOPIFY_ORDER_FIELD_KEYS = new Set(
  SHOPIFY_ORDER_FIELDS.map((f) => f.key),
);

// Live-hydrated Shopify order detail for the Orders report (batched, cached 5m).
export interface OrderTracking {
  number: string | null;
  url: string | null;
  company: string | null;
}
/** One line item, enriched for the Shopify-style items popover. */
export interface OrderLineItem {
  title: string;
  quantity: number;
  variantTitle: string | null;
  productTitle: string | null;
  image: string | null;
}
export interface OrderHydratedDetail {
  name: string;
  createdAt: string | null;
  email: string | null;
  city: string | null;
  items: OrderLineItem[];
  total: number | null;
  currency: string | null;
  financialStatus: string | null;
  fulfillmentStatus: string | null;
  tracking: OrderTracking[];
}

export interface OrderReportRow {
  orderGid: string;
  adminUrl: string | null;
  orderNo: string | null;
  dateCreated: string | null;
  items: OrderLineItem[];
  city: string | null;
  customerName: string | null;
  contactEmail: string | null;
  agentName: string | null;
  adHeadline: string | null;
  adSourceType: string | null;
  localStatus: string;
  orderValue: number | null;
  currency: string | null;
  financialStatus: string | null;
  fulfillmentStatus: string | null;
  tracking: OrderTracking[];
  /** Set when cancelled/voided on Shopify: row is kept but excluded from totals. */
  cancelledAt: string | null;
  cancelReason: string | null;
  /** True when this cancelled order is actually a RETURN (shipped, then the
   *  parcel came back / failed) — the return-receive flow cancels the order, so
   *  it must read "Returned" rather than a plain "Cancelled". */
  returned: boolean;
}
export interface OrderReportResult {
  rows: OrderReportRow[];
  total: number;
  page: number;
  pageSize: number;
  summary: {
    totalOrders: number;
    totalValue: number;
    currency: string | null;
    byAgent: Array<{ name: string; orders: number; value: number }>;
  };
}

// A store discount normalized for the order form. `appliesSimple` = it's a plain
// %/fixed discount we can translate into a draft-order manual discount; complex
// discounts (buy-X-get-Y, free shipping, tiered) can't be mapped and are flagged.
export interface StoreDiscount {
  id: string;
  title: string;
  code: string | null;
  valueType: 'percentage' | 'fixed' | null;
  value: number | null;
  appliesSimple: boolean;
  summary: string;
}

@Injectable()
export class ShopifyService implements OnModuleInit {
  private readonly logger = new Logger(ShopifyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly encryption: EncryptionService,
    private readonly cache: CacheService,
    private readonly sharedState: SharedStateService,
    private readonly trackingLinks: TrackingLinkService,
    private readonly shopifyToken: ShopifyTokenService,
    private readonly jobQueue: JobQueueService,
    private readonly metering: UsageMeteringService,
    private readonly inbox: InboxService,
    private readonly aiKnowledge: AiKnowledgeService,
    private readonly rag: AiRagService,
    private readonly featureService: FeatureService,
    private readonly orderIdempotency: OrderIdempotencyService,
    private readonly orderSync: ShopifyOrderSyncService,
    private readonly agentActivity: AgentActivityService,
    private readonly attribution: OrderAttributionService,
    // WooCommerce: the order-tag workers (confirm/cancel/pending/undeliverable)
    // delegate here for a woo:// order so the tenant's WooCommerce order gets
    // an order note (+ cancel sets status). No DI cycle — WooCommerceService
    // never depends back on ShopifyService.
    private readonly woo: WooCommerceService,
  ) {}

  onModuleInit(): void {
    // 120s lease — Shopify GraphQL (order create/complete, tag mutations,
    // knowledge sync) can exceed the default 30s; a short lease risks a second
    // worker double-executing a draftOrderComplete (duplicate order).
    this.jobQueue.registerWorker(
      'shopify',
      (p) => this.processJob(p as ShopifyJob),
      4,
      120,
    );
    this.logger.log('Registered shopify worker (concurrency=4, lease=120s)');
    // One-shot heal (Nov-2026): returned / cancelled orders mirrored between
    // 2026-11-25 and the mirrorLines fix were saved with NO items (every line at
    // current 0). Re-read them from Shopify once on worker boot; a healed row no
    // longer matches, so this goes quiet by itself.
    if (runsBackground()) {
      setTimeout(() => void this.enqueueEmptyLineHeal().catch(() => undefined), 90_000);
    }
  }

  private async enqueueEmptyLineHeal(): Promise<void> {
    const rows = await this.prisma.$queryRawUnsafe<Array<{ company_id: number }>>(
      `SELECT DISTINCT company_id FROM shopify_orders
        WHERE updated_at >= '2026-11-25' AND shopify_order_gid LIKE 'gid://shopify/Order/%'
          AND (line_items IS NULL OR JSON_LENGTH(line_items) = 0)`,
    );
    for (const r of rows) {
      await this.jobQueue.enqueue(
        'shopify',
        { kind: 'healEmptyLines', companyId: Number(r.company_id) } satisfies ShopifyJob,
        { dedupKey: `shopify:heal-empty-lines:${r.company_id}`, maxAttempts: 1 },
      );
    }
    if (rows.length) this.logger.log(`Empty-line heal queued for ${rows.length} compan(ies)`);
  }

  /** Re-read orders mirrored with no items (see enqueueEmptyLineHeal). 60 per job
   *  (fits the 120 s shopify lease), newest first, then chains the next page. */
  private async healEmptyLines(companyId: number, beforeId?: number): Promise<void> {
    const PAGE = 60;
    const rows = await this.prisma.$queryRawUnsafe<Array<{ id: number; gid: string }>>(
      `SELECT id, shopify_order_gid gid FROM shopify_orders
        WHERE company_id = ? AND id < ? AND updated_at >= '2026-11-25'
          AND shopify_order_gid LIKE 'gid://shopify/Order/%'
          AND (line_items IS NULL OR JSON_LENGTH(line_items) = 0)
        ORDER BY id DESC LIMIT ${PAGE}`,
      companyId,
      beforeId ?? 2_147_483_647,
    );
    let ok = 0;
    for (const r of rows) {
      try {
        await this.refreshOrderMirror(companyId, r.gid);
        ok++;
      } catch (e) {
        this.logger.warn(
          `Empty-line heal failed (${r.gid}): ${e instanceof Error ? e.message : String(e)}`,
        );
      }
      await new Promise((res) => setTimeout(res, 200));
    }
    this.logger.log(`Empty-line heal: company ${companyId} — ${ok}/${rows.length} orders re-read`);
    if (rows.length === PAGE) {
      const next = Number(rows[rows.length - 1].id);
      await this.jobQueue.enqueue(
        'shopify',
        { kind: 'healEmptyLines', companyId, beforeId: next } satisfies ShopifyJob,
        { dedupKey: `shopify:heal-empty-lines:${companyId}:${next}`, maxAttempts: 1 },
      );
    }
  }


  private async processJob(job: ShopifyJob): Promise<void> {
    if (job.kind === 'send') {
      await this.processOrderSend(job.companyId, job.shopDomain, job.order, {
        storeId: job.shopifyStoreId ?? null,
      });
    } else if (job.kind === 'tag') {
      await this.processOrderTag(
        job.companyId,
        job.orderMessageId,
        job.decision,
      );
    } else if (job.kind === 'pendingTag') {
      await this.processPendingTag(job.companyId, job.orderMessageId);
    } else if (job.kind === 'noWhatsapp') {
      await this.processNoWhatsappTag(job.companyId, job.orderMessageId);
    } else if (job.kind === 'syncKnowledge') {
      const res = await this.syncKnowledge(job.companyId, job.storeId);
      this.logger.log(
        `KB sync (company ${job.companyId}, store ${job.storeId ?? 'primary'}): ${res.products} products, ${res.policies} policies, mode=${res.mode}`,
      );
    } else if (job.kind === 'syncCancellations') {
      // Retired (Dec-2026): the Orders board reconcile refreshes cancelled
      // state for every store. A job queued before the deploy is dropped.
      this.logger.log(`syncCancellations job ignored (retired) company=${job.companyId}`);
    } else if (job.kind === 'syncOrderSources') {
      await this.syncOrderSources(job.companyId);
    } else if (job.kind === 'healEmptyLines') {
      await this.healEmptyLines(job.companyId, job.beforeId);
    } else if (job.kind === 'backfillPrepaidTags') {
      await this.backfillPrepaidConfirmTags(job.companyId);
    } else if (job.kind === 'reconcileOrderCarts') {
      // Delayed re-match: close pending carts that were created AFTER this order
      // landed (a checkout webhook that fired minutes post-purchase). Re-runs the
      // same order→cart matching against the order's phone/email/name.
      await this.markCheckoutConverted(job.companyId, job.order);
    } else if (job.kind === 'notify') {
      await this.processNotify(job.companyId, job.eventKey, job.order);
    } else if (job.kind === 'checkoutCart') {
      await this.handleAbandonedCheckout(job.companyId, Buffer.from(JSON.stringify(job.checkout)), job.storeId);
    } else if (job.kind === 'abandonedRecovery') {
      await this.processAbandonedRecovery(
        job.companyId,
        job.checkoutToken,
        job.stepIndex ?? 0,
      );
    } else if (job.kind === 'syncInventory') {
      const res = await this.syncInventory(job.companyId, job.storeId ?? null);
      this.logger.log(
        `Inventory sync (company ${job.companyId}): ${res.products} products, ${res.variants} variants`,
      );
    } else if (job.kind === 'pushQty') {
      await this.pushVariantQty(job.companyId, job.variantId);
    } else if (job.kind === 'pushCost') {
      await this.pushVariantCost(job.companyId, job.variantId);
    } else if (job.kind === 'pushPrice') {
      await this.pushVariantPrice(job.companyId, job.variantId);
    } else if (job.kind === 'restockReturn') {
      // Inventory v2 owns return restocking (ledger, per location). Forward
      // any legacy job still sitting on this queue.
      await this.jobQueue.enqueue(
        'inventory',
        { kind: 'restockReturn', companyId: job.companyId, shipmentId: job.shipmentId },
        { dedupKey: `inv2-restock:${job.shipmentId}` },
      );
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Inventory module — Shopify I/O + the local mirror upsert. Shopify owns the
  // catalogue; CodesApp mirrors `available` and keeps its own custom fields +
  // local_qty. A re-sync refreshes ONLY Shopify-owned columns.
  // ──────────────────────────────────────────────────────────────────────────

  /** numeric id out of a `gid://shopify/<Type>/<id>` string. */
  gidNumericId(gid: string | null | undefined): bigint | null {
    if (!gid) return null;
    const m = /\/(\d+)(?:\?.*)?$/.exec(gid);
    return m ? BigInt(m[1]) : null;
  }

  /**
   * Pull products + variants (status:active) into inventory_products /
   * inventory_variants. UPSERT keyed by gid; custom fields + local_qty survive.
   */
  async syncInventory(
    companyId: number,
    storeId?: number | null,
  ): Promise<{ products: number; variants: number }> {
    const api = await this.requireAdminApi(companyId, storeId);
    if (api.storeId == null) {
      throw new BadRequestException(
        'Connect a Shopify store before syncing inventory.',
      );
    }
    const sid = api.storeId;
    const gql = `query($cursor: String) {
      products(first: 50, after: $cursor, query: "status:active") {
        pageInfo { hasNextPage endCursor }
        edges { node {
          id title handle status productType vendor
          featuredImage { url(transform: { maxWidth: 200, maxHeight: 200 }) }
          variants(first: 100) {
            edges { node {
              id title sku barcode price compareAtPrice inventoryQuantity
              inventoryItem { id unitCost { amount } }
              requiresComponents
              productVariantComponents(first: 25) {
                edges { node { quantity productVariant { id } } }
              }
            } }
          }
        } }
      }
    }`;
    interface PNode extends InvSyncProductNode {
      variants: { edges: Array<{ node: InvSyncVariantNode }> };
    }
    let cursor: string | null = null;
    let products = 0;
    let variants = 0;
    const now = new Date();
    for (let page = 0; page < 40; page++) {
      let res: {
        data?: {
          products?: {
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
            edges: Array<{ node: PNode }>;
          };
        };
        errors?: Array<{ message: string }>;
      };
      try {
        res = await this.shopifyGraphql(
          api.shopDomain,
          api.apiVersion,
          api.token,
          gql,
          { cursor },
        );
      } catch (err) {
        await this.flagTokenMaybeInvalid(sid, err);
        this.logger.warn(
          `Inventory sync failed (company ${companyId}): ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
        throw new ServiceUnavailableException(
          'Could not reach Shopify to sync inventory.',
        );
      }
      if (res?.errors?.length) {
        throw new BadRequestException(
          `Shopify could not return products (${res.errors
            .map((e) => e.message)
            .join('; ')}). Make sure the Admin token has read_products + read_inventory.`,
        );
      }
      const conn = res.data?.products;
      if (!conn) break;
      for (const { node: p } of conn.edges) {
        const product = await this.upsertInventoryProductNode(
          companyId,
          sid,
          now,
          p,
        );
        products++;
        for (const { node: v } of p.variants.edges) {
          await this.upsertInventoryVariantNode(companyId, sid, now, product.id, v);
          variants++;
        }
      }
      if (!conn.pageInfo.hasNextPage) break;
      cursor = conn.pageInfo.endCursor;
    }
    // Pull in any bundle component variants the status:active pass missed
    // (draft/archived components) so buildable + restock resolve. Best-effort.
    await this.backfillBundleComponents(companyId, sid, api, now);
    // Self-subscribe the two-way pull webhook on first/every sync (idempotent).
    await this.ensureInventoryWebhook(companyId, sid);
    return { products, variants };
  }

  /** Upsert an inventory product row from a Shopify product node. */
  async upsertInventoryProductNode(
    companyId: number,
    sid: number,
    now: Date,
    p: InvSyncProductNode,
  ): Promise<{ id: number }> {
    return this.prisma.inventoryProduct.upsert({
      where: {
        company_id_shopify_store_id_shopify_product_gid: {
          company_id: companyId,
          shopify_store_id: sid,
          shopify_product_gid: p.id,
        },
      },
      create: {
        company_id: companyId,
        shopify_store_id: sid,
        shopify_product_gid: p.id,
        title: p.title ?? '',
        handle: p.handle ?? null,
        product_type: p.productType ?? null,
        vendor: p.vendor ?? null,
        image_url: p.featuredImage?.url ?? null,
        status: (p.status ?? '').toLowerCase() || null,
        synced_at: now,
      },
      update: {
        title: p.title ?? '',
        handle: p.handle ?? null,
        product_type: p.productType ?? null,
        vendor: p.vendor ?? null,
        image_url: p.featuredImage?.url ?? null,
        status: (p.status ?? '').toLowerCase() || null,
        synced_at: now,
      },
      select: { id: true },
    });
  }

  /**
   * Upsert an inventory variant row from a Shopify variant node. Refreshes ONLY
   * Shopify-owned columns — custom fields + local_qty survive. A native bundle
   * (requiresComponents / has components) keeps local_qty == shopify_qty so it
   * never looks dirty and is never pushed.
   */
  async upsertInventoryVariantNode(
    companyId: number,
    sid: number,
    now: Date,
    productId: number,
    v: InvSyncVariantNode,
  ): Promise<void> {
    const invGid = v.inventoryItem?.id ?? null;
    const qty = v.inventoryQuantity ?? 0;
    const components = (v.productVariantComponents?.edges ?? [])
      .map((e) => ({
        gid: e.node.productVariant?.id ?? null,
        quantity: Number(e.node.quantity ?? 1) || 1,
      }))
      .filter((c): c is { gid: string; quantity: number } => !!c.gid);
    const isBundle = !!v.requiresComponents || components.length > 0;
    const bundleComponents = isBundle ? components : null;
    // Shopify's own per-unit cost (COGS) — read-only, never clobbers the manual
    // cost_price. Powers the Ad Report profit waterfall.
    const unitCost =
      v.inventoryItem?.unitCost?.amount != null
        ? Number(v.inventoryItem.unitCost.amount) || null
        : null;
    // Existing row state decides what a re-sync may overwrite:
    //  - local_qty follows Shopify when the row has no unpushed local edit
    //    (local == last mirrored shopify qty). Before, a missed webhook left
    //    local_qty stale and "Push changed" then wrote the stale number back.
    //  - price/compare-at are NOT overwritten while a local price push is
    //    pending or failed (the sync used to silently revert the user's edit).
    const existing = await this.prisma.inventoryVariant.findUnique({
      where: {
        company_id_shopify_store_id_shopify_variant_gid: {
          company_id: companyId,
          shopify_store_id: sid,
          shopify_variant_gid: v.id,
        },
      },
      select: { local_qty: true, shopify_qty: true, price_push_status: true },
    });
    const clean = !existing || existing.local_qty === existing.shopify_qty;
    const keepLocalPrice =
      existing?.price_push_status === 'pending' || existing?.price_push_status === 'error';
    await this.prisma.inventoryVariant.upsert({
      where: {
        company_id_shopify_store_id_shopify_variant_gid: {
          company_id: companyId,
          shopify_store_id: sid,
          shopify_variant_gid: v.id,
        },
      },
      create: {
        company_id: companyId,
        shopify_store_id: sid,
        product_id: productId,
        shopify_variant_gid: v.id,
        shopify_inventory_item_gid: invGid,
        shopify_inventory_item_id: this.gidNumericId(invGid),
        sku: v.sku ?? null,
        barcode: v.barcode ?? null,
        variant_title: v.title ?? null,
        price: v.price ?? null,
        compare_at_price: v.compareAtPrice ?? null,
        shopify_qty: qty,
        local_qty: qty,
        qty_synced_at: now,
        is_bundle: isBundle,
        bundle_components: bundleComponents ?? undefined,
        shopify_unit_cost: unitCost,
      },
      update: {
        product_id: productId,
        shopify_inventory_item_gid: invGid,
        shopify_inventory_item_id: this.gidNumericId(invGid),
        sku: v.sku ?? null,
        barcode: v.barcode ?? null,
        variant_title: v.title ?? null,
        ...(keepLocalPrice
          ? {}
          : { price: v.price ?? null, compare_at_price: v.compareAtPrice ?? null }),
        shopify_qty: qty,
        qty_synced_at: now,
        is_bundle: isBundle,
        bundle_components: bundleComponents ?? Prisma.DbNull,
        shopify_unit_cost: unitCost,
        ...(isBundle || clean ? { local_qty: qty } : {}),
      },
    });
  }

  /**
   * Native Shopify bundles reference component variants that may be
   * draft/archived — the main `status:active` sync never imports them, so the
   * board's buildable count, the component list and return-restock all resolve
   * empty. After the main pass, fetch any referenced-but-missing component
   * variants by gid (`nodes`) and upsert them. Best-effort: a failure here never
   * fails the sync.
   */
  private async backfillBundleComponents(
    companyId: number,
    sid: number,
    api: { shopDomain: string; apiVersion: string; token: string },
    now: Date,
  ): Promise<number> {
    const bundles = await this.prisma.inventoryVariant.findMany({
      where: { company_id: companyId, shopify_store_id: sid, is_bundle: true },
      select: { bundle_components: true },
    });
    const referenced = new Set<string>();
    for (const b of bundles) {
      const arr = Array.isArray(b.bundle_components)
        ? (b.bundle_components as Array<{ gid?: string }>)
        : [];
      arr.forEach((c) => c?.gid && referenced.add(c.gid));
    }
    if (!referenced.size) return 0;
    const existing = await this.prisma.inventoryVariant.findMany({
      where: {
        company_id: companyId,
        shopify_store_id: sid,
        shopify_variant_gid: { in: Array.from(referenced) },
      },
      select: { shopify_variant_gid: true },
    });
    const have = new Set(existing.map((e) => e.shopify_variant_gid));
    const missing = Array.from(referenced).filter((g) => !have.has(g));
    if (!missing.length) return 0;

    const gql = `query($ids: [ID!]!) {
      nodes(ids: $ids) {
        ... on ProductVariant {
          id title sku barcode price compareAtPrice inventoryQuantity
          inventoryItem { id unitCost { amount } }
          requiresComponents
          productVariantComponents(first: 25) {
            edges { node { quantity productVariant { id } } }
          }
          product {
            id title handle status productType vendor
            featuredImage { url(transform: { maxWidth: 200, maxHeight: 200 }) }
          }
        }
      }
    }`;
    type CompNode = InvSyncVariantNode & { product: InvSyncProductNode | null };
    let count = 0;
    for (let i = 0; i < missing.length; i += 50) {
      const ids = missing.slice(i, i + 50);
      let res: {
        data?: { nodes?: Array<CompNode | null> };
        errors?: Array<{ message: string }>;
      };
      try {
        res = await this.shopifyGraphql(
          api.shopDomain,
          api.apiVersion,
          api.token,
          gql,
          { ids },
        );
      } catch (err) {
        this.logger.warn(
          `Bundle component backfill failed (company ${companyId}): ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
        break;
      }
      const nodes = (res.data?.nodes ?? []).filter(
        (n): n is CompNode => !!n?.id && !!n.product,
      );
      for (const v of nodes) {
        const product = await this.upsertInventoryProductNode(
          companyId,
          sid,
          now,
          v.product as InvSyncProductNode,
        );
        await this.upsertInventoryVariantNode(companyId, sid, now, product.id, v);
        count++;
      }
    }
    return count;
  }

  /** Resolve + cache the store's primary location GID (push target). */
  private async resolvePrimaryLocationGid(
    companyId: number,
    storeId: number,
    api: { token: string; shopDomain: string; apiVersion: string },
  ): Promise<string> {
    const store = await this.prisma.shopifyStore.findFirst({
      where: { id: storeId, company_id: companyId },
      select: { primary_location_gid: true },
    });
    if (store?.primary_location_gid) return store.primary_location_gid;
    const gql = `query { locations(first: 5) { edges { node { id name isActive } } } }`;
    const res = await this.shopifyGraphql<{
      data?: {
        locations?: {
          edges: Array<{ node: { id: string; name: string; isActive: boolean } }>;
        };
      };
    }>(api.shopDomain, api.apiVersion, api.token, gql, {});
    const edges = res.data?.locations?.edges ?? [];
    const chosen = (edges.find((e) => e.node.isActive) ?? edges[0])?.node?.id;
    if (!chosen) {
      throw new BadRequestException(
        'No Shopify location found. The Admin token needs read_locations.',
      );
    }
    await this.prisma.shopifyStore.update({
      where: { id: storeId },
      data: { primary_location_gid: chosen },
    });
    return chosen;
  }

  /** Short, column-sized failure text for the board's push-status cells. */
  pushErrText(err: unknown): string {
    const m = err instanceof Error ? err.message : String(err);
    return m.slice(0, 500);
  }

  /**
   * Append a scope hint ONLY when the Shopify message actually looks like a
   * permission/auth problem — so a mutation-shape or directive error isn't
   * mislabelled "needs write_…" (which sent us chasing scopes for a 2026-04 API
   * change). See ERRORS "[Inventory] Qty push fails on 2025+ stores".
   */
  scopeHint(msg: string, scope: string): string {
    return /access denied|not authoriz|unauthoriz|permission|requires? .*scope|\bwrite_|\bread_/i.test(
      msg,
    )
      ? ` The Admin token needs ${scope}.`
      : '';
  }

  private async setQtyPushStatus(
    id: number,
    status: 'pending' | 'ok' | 'error' | 'skipped',
    error?: string | null,
  ): Promise<void> {
    await this.prisma.inventoryVariant.update({
      where: { id },
      data: { qty_push_status: status, qty_push_error: error ?? null },
    });
  }

  private async setCostPushStatus(
    id: number,
    status: 'pending' | 'ok' | 'error' | 'skipped',
    error?: string | null,
  ): Promise<void> {
    await this.prisma.inventoryVariant.update({
      where: { id },
      data: { cost_push_status: status, cost_push_error: error ?? null },
    });
  }

  /** Push one variant's local_qty → Shopify "available" at the primary location. */
  async pushVariantQty(companyId: number, variantId: number, depth = 0): Promise<void> {
    const v = await this.prisma.inventoryVariant.findFirst({
      where: { id: variantId, company_id: companyId },
    });
    if (!v) return;
    if (v.is_bundle) {
      // A native Shopify bundle has no own stock — Shopify derives it from the
      // components. There is nothing to push (the API rejects it).
      await this.setQtyPushStatus(
        v.id,
        'skipped',
        'Bundle stock is derived from its components — nothing to push.',
      );
      return;
    }
    if (!v.shopify_inventory_item_gid) {
      this.logger.warn(
        `pushVariantQty: variant ${variantId} has no inventory item gid — skipping.`,
      );
      await this.setQtyPushStatus(
        v.id,
        'skipped',
        'Not synced from Shopify yet (no inventory item) — run a sync first.',
      );
      return;
    }
    // Resolve inside a try so a dead token / missing location writes an error
    // status instead of leaving the row "pending" forever.
    let api: Awaited<ReturnType<ShopifyService['requireAdminApi']>>;
    let locationGid: string;
    try {
      api = await this.requireAdminApi(companyId, v.shopify_store_id);
      locationGid = await this.resolvePrimaryLocationGid(companyId, v.shopify_store_id, api);
    } catch (err) {
      await this.setQtyPushStatus(v.id, 'error', this.pushErrText(err));
      throw err;
    }
    // 2025+ Shopify: `inventorySetQuantities` REQUIRES `changeFromQuantity` per
    // item (the expected current value — optimistic concurrency). The old
    // top-level `ignoreCompareQuantity` skip flag was removed. So read the live
    // `available` at the location and pass it; a tiny read→write race just
    // conflicts and the job retries (re-reads). Falls back to our last-mirrored
    // shopify_qty if the read fails. See ERRORS.
    let currentAvailable = v.shopify_qty;
    try {
      const lvlQ = `query($id: ID!, $loc: ID!) {
        inventoryItem(id: $id) {
          inventoryLevel(locationId: $loc, includeInactive: true) {
            quantities(names: ["available"]) { name quantity }
          }
        }
      }`;
      const lvlRes = await this.shopifyGraphql<{
        data?: {
          inventoryItem?: {
            inventoryLevel?: {
              quantities?: Array<{ name: string; quantity: number }>;
            } | null;
          } | null;
        };
      }>(api.shopDomain, api.apiVersion, api.token, lvlQ, {
        id: v.shopify_inventory_item_gid,
        loc: locationGid,
      });
      const q = lvlRes.data?.inventoryItem?.inventoryLevel?.quantities?.find(
        (x) => x.name === 'available',
      );
      if (q && typeof q.quantity === 'number') currentAvailable = q.quantity;
    } catch {
      // keep the shopify_qty fallback
    }
    // As of API 2026-04, inventorySetQuantities REQUIRES the @idempotent
    // directive (field-level, after the input arg). A fresh key per attempt is
    // fine — setting to the same value is naturally idempotent. See ERRORS.
    const idemKey = crypto.randomUUID();
    const gql = `mutation($input: InventorySetQuantitiesInput!) {
      inventorySetQuantities(input: $input) @idempotent(key: "${idemKey}") {
        userErrors { field message }
      }
    }`;
    const input = {
      name: 'available',
      reason: 'correction',
      quantities: [
        {
          inventoryItemId: v.shopify_inventory_item_gid,
          locationId: locationGid,
          quantity: v.local_qty,
          changeFromQuantity: currentAvailable,
        },
      ],
    };
    let res: {
      data?: {
        inventorySetQuantities?: {
          userErrors: Array<{ field: string[] | null; message: string }>;
        };
      };
      errors?: Array<{ message: string }>;
    };
    try {
      res = await this.shopifyGraphql(
        api.shopDomain,
        api.apiVersion,
        api.token,
        gql,
        { input },
      );
    } catch (err) {
      await this.flagTokenMaybeInvalid(v.shopify_store_id, err);
      await this.setQtyPushStatus(v.id, 'error', this.pushErrText(err));
      throw err;
    }
    const ue = res.data?.inventorySetQuantities?.userErrors ?? [];
    if (ue.length || res.errors?.length) {
      const msg =
        ue.map((e) => e.message).join('; ') ||
        (res.errors ?? []).map((e) => e.message).join('; ');
      const full = `Shopify rejected the stock update: ${msg}.${this.scopeHint(msg, 'write_inventory')}`;
      await this.setQtyPushStatus(v.id, 'error', full);
      throw new BadRequestException(full);
    }
    await this.prisma.inventoryVariant.update({
      where: { id: v.id },
      data: {
        shopify_qty: v.local_qty,
        last_pushed_qty: v.local_qty,
        last_pushed_at: new Date(),
        qty_push_status: 'ok',
        qty_push_error: null,
      },
    });
    // An edit made WHILE this push ran was swallowed by the job dedup key — re-
    // read and push again so the latest value always wins (bounded).
    const fresh = await this.prisma.inventoryVariant.findUnique({
      where: { id: v.id },
      select: { local_qty: true },
    });
    if (fresh && fresh.local_qty !== v.local_qty && depth < 3) {
      await this.pushVariantQty(companyId, variantId, depth + 1);
    }
  }

  /**
   * Push one variant's cost_price → Shopify's cost-per-item
   * (`inventoryItem.unitCost`). CodesApp becomes the source of truth for cost.
   * Needs write_inventory (same scope as the qty push). Best-effort status is
   * persisted on every exit so the board can show ok / error / skipped.
   */
  async pushVariantCost(companyId: number, variantId: number): Promise<void> {
    const v = await this.prisma.inventoryVariant.findFirst({
      where: { id: variantId, company_id: companyId },
    });
    if (!v) return;
    if (!v.shopify_inventory_item_gid) {
      await this.setCostPushStatus(
        v.id,
        'skipped',
        'Not synced from Shopify yet (no inventory item) — run a sync first.',
      );
      return;
    }
    if (v.cost_price == null) {
      // Clearing cost locally — we do not null Shopify's cost (ambiguous).
      await this.setCostPushStatus(v.id, 'skipped', 'No cost set — nothing to push.');
      return;
    }
    let api: Awaited<ReturnType<ShopifyService['requireAdminApi']>>;
    try {
      api = await this.requireAdminApi(companyId, v.shopify_store_id);
    } catch (err) {
      await this.setCostPushStatus(v.id, 'error', this.pushErrText(err));
      throw err;
    }
    const gql = `mutation($id: ID!, $input: InventoryItemInput!) {
      inventoryItemUpdate(id: $id, input: $input) {
        userErrors { field message }
      }
    }`;
    const input = { cost: String(v.cost_price) };
    let res: {
      data?: {
        inventoryItemUpdate?: {
          userErrors: Array<{ field: string[] | null; message: string }>;
        };
      };
      errors?: Array<{ message: string }>;
    };
    try {
      res = await this.shopifyGraphql(
        api.shopDomain,
        api.apiVersion,
        api.token,
        gql,
        { id: v.shopify_inventory_item_gid, input },
      );
    } catch (err) {
      await this.flagTokenMaybeInvalid(v.shopify_store_id, err);
      await this.setCostPushStatus(v.id, 'error', this.pushErrText(err));
      throw err;
    }
    const ue = res.data?.inventoryItemUpdate?.userErrors ?? [];
    if (ue.length || res.errors?.length) {
      const msg =
        ue.map((e) => e.message).join('; ') ||
        (res.errors ?? []).map((e) => e.message).join('; ');
      const full = `Shopify rejected the cost update: ${msg}.${this.scopeHint(msg, 'write_inventory')}`;
      await this.setCostPushStatus(v.id, 'error', full);
      throw new BadRequestException(full);
    }
    // Mirror the pushed cost into the read-only fallback so COGS stays consistent
    // until the next sync re-reads it from Shopify.
    await this.prisma.inventoryVariant.update({
      where: { id: v.id },
      data: {
        shopify_unit_cost: v.cost_price,
        cost_push_status: 'ok',
        cost_push_error: null,
      },
    });
  }

  private async setPricePushStatus(
    id: number,
    status: 'pending' | 'ok' | 'error' | 'skipped',
    error?: string | null,
  ): Promise<void> {
    await this.prisma.inventoryVariant.update({
      where: { id },
      data: { price_push_status: status, price_push_error: error ?? null },
    });
  }

  /**
   * Push one variant's sale price + compare-at price → Shopify via
   * `productVariantsBulkUpdate` (a PRODUCT field — needs write_products, NOT
   * write_inventory). Best-effort status persisted on every exit so the board
   * can show ok / error / skipped.
   */
  async pushVariantPrice(companyId: number, variantId: number, depth = 0): Promise<void> {
    const v = await this.prisma.inventoryVariant.findFirst({
      where: { id: variantId, company_id: companyId },
      include: { product: { select: { shopify_product_gid: true } } },
    });
    if (!v) return;
    const productGid = v.product?.shopify_product_gid ?? null;
    if (!productGid || !v.shopify_variant_gid) {
      await this.setPricePushStatus(
        v.id,
        'skipped',
        'Not synced from Shopify yet — run a sync first.',
      );
      return;
    }
    if (v.price == null) {
      // Shopify requires a price on a variant; refuse to push a null.
      await this.setPricePushStatus(v.id, 'skipped', 'No sale price set — nothing to push.');
      return;
    }
    let api: Awaited<ReturnType<ShopifyService['requireAdminApi']>>;
    try {
      api = await this.requireAdminApi(companyId, v.shopify_store_id);
    } catch (err) {
      await this.setPricePushStatus(v.id, 'error', this.pushErrText(err));
      throw err;
    }
    const gql = `mutation($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
      productVariantsBulkUpdate(productId: $productId, variants: $variants) {
        userErrors { field message }
      }
    }`;
    const variants = [
      {
        id: v.shopify_variant_gid,
        price: String(v.price),
        // null clears the compare-at ("was") price on Shopify.
        compareAtPrice: v.compare_at_price == null ? null : String(v.compare_at_price),
      },
    ];
    let res: {
      data?: {
        productVariantsBulkUpdate?: {
          userErrors: Array<{ field: string[] | null; message: string }>;
        };
      };
      errors?: Array<{ message: string }>;
    };
    try {
      res = await this.shopifyGraphql(
        api.shopDomain,
        api.apiVersion,
        api.token,
        gql,
        { productId: productGid, variants },
      );
    } catch (err) {
      await this.flagTokenMaybeInvalid(v.shopify_store_id, err);
      await this.setPricePushStatus(v.id, 'error', this.pushErrText(err));
      throw err;
    }
    const ue = res.data?.productVariantsBulkUpdate?.userErrors ?? [];
    if (ue.length || res.errors?.length) {
      const msg =
        ue.map((e) => e.message).join('; ') ||
        (res.errors ?? []).map((e) => e.message).join('; ');
      const full = `Shopify rejected the price update: ${msg}.${this.scopeHint(msg, 'write_products')}`;
      await this.setPricePushStatus(v.id, 'error', full);
      throw new BadRequestException(full);
    }
    await this.setPricePushStatus(v.id, 'ok', null);
    // Re-push if the price changed while this job ran (dedup swallowed it) —
    // otherwise the next sync would silently revert the newer local price.
    const fresh = await this.prisma.inventoryVariant.findUnique({
      where: { id: v.id },
      select: { price: true, compare_at_price: true },
    });
    const same = (a: unknown, b: unknown) =>
      (a == null ? null : Number(a)) === (b == null ? null : Number(b));
    if (fresh && (!same(fresh.price, v.price) || !same(fresh.compare_at_price, v.compare_at_price)) && depth < 3) {
      await this.pushVariantPrice(companyId, variantId, depth + 1);
    }
  }

  /**
   * Does the store's Admin token carry `write_inventory`? Drives the inventory
   * board banner that explains why stock/cost pushes fail. Best-effort — any
   * failure returns writeInventory:null so the UI stays silent.
   */
  async inventoryPushHealth(
    companyId: number,
    storeId?: number,
  ): Promise<{
    writeInventory: boolean | null;
    writeProducts: boolean | null;
    writePublications: boolean | null;
    shopDomain: string | null;
  }> {
    try {
      const api = await this.requireAdminApi(companyId, storeId);
      const gql = `query { currentAppInstallation { accessScopes { handle } } }`;
      const res = await this.shopifyGraphql<{
        data?: {
          currentAppInstallation?: { accessScopes?: Array<{ handle: string }> };
        };
      }>(api.shopDomain, api.apiVersion, api.token, gql, {});
      const scopes = res.data?.currentAppInstallation?.accessScopes ?? [];
      const handles = new Set(scopes.map((s) => s.handle));
      return {
        // write_inventory covers qty + cost; write_products covers price/compare-at.
        writeInventory: handles.has('write_inventory'),
        writeProducts: handles.has('write_products'),
        writePublications: handles.has('write_publications'),
        shopDomain: api.shopDomain,
      };
    } catch {
      return { writeInventory: null, writeProducts: null, writePublications: null, shopDomain: null };
    }
  }

  /**
   * Does CodesApp own return restocking for this tenant? (inventory module on
   * via FeatureService — honours super-admin overrides — AND the tenant's
   * "restock returns" switch.) When true, Shopify's own cancel must NOT restock.
   */
  async ownsReturnRestock(companyId: number): Promise<boolean> {
    if (!(await this.featureService.inventoryEnabled(companyId))) return false;
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { inventory_restock_returns: true },
    });
    return !!company?.inventory_restock_returns;
  }

  /** Mark a store's token invalid on a 401 (drives the reconnect prompt). */
  async flagTokenMaybeInvalid(
    storeId: number | null,
    err: unknown,
  ): Promise<void> {
    if (storeId == null) return;
    const msg = err instanceof Error ? err.message : String(err);
    if (!/\b401\b/.test(msg)) return;
    // Always bust any cached client-credentials token so the NEXT call re-mints
    // (harmless no-op for a legacy store). For a client-credentials store a 401
    // is usually just an expired/edge cached token that re-minting fixes, so we
    // do NOT raise the "reconnect" flag for it — only legacy stores (whose
    // pasted token is genuinely dead) get flagged for a manual reconnect.
    this.shopifyToken.invalidateToken(storeId);
    const store = await this.prisma.shopifyStore
      .findUnique({ where: { id: storeId }, select: { auth_mode: true } })
      .catch(() => null);
    if (store?.auth_mode === 'client_credentials') return;
    await this.prisma.shopifyStore
      .update({ where: { id: storeId }, data: { token_invalid_at: new Date() } })
      .catch(() => undefined);
  }

  async setAdminToken(companyId: number, token: string) {
    if (this.encryption.isUsingPlaceholderKey()) {
      throw new ServiceUnavailableException(
        'Server encryption key is not configured — refusing to store secrets.',
      );
    }
    const trimmed = token.trim();
    if (trimmed.length < 8) {
      throw new BadRequestException('Admin API token looks too short');
    }
    await this.prisma.company.update({
      where: { id: companyId },
      data: {
        shopify_admin_token_encrypted: this.encryption.encrypt(trimmed),
      },
    });
    return { adminTokenSet: true };
  }

  private extractOrderValue(
    order: ShopifyOrderPayload,
    key: string,
  ): string {
    const cust = order.customer ?? {};
    const ship = deliveryAddress(order.shipping_address, order.billing_address) ?? {};
    const val = (() => {
      switch (key) {
        case 'order_name':
          return order.name;
        case 'order_number':
          return order.order_number ?? order.number;
        case 'total_price':
          return order.total_price;
        case 'currency':
          return order.currency;
        // Name slots fall back to the shipping-address name: orders created
        // from CodesApp (and some storefront checkouts) carry no customer
        // profile name, and an empty slot makes Meta reject the whole
        // template (131008) — the confirmation was never sent.
        case 'customer_first_name':
          return cust.first_name || ship.first_name || this.firstWord(ship.name);
        case 'customer_last_name':
          return cust.last_name || ship.last_name;
        case 'customer_full_name':
          return (
            [cust.first_name, cust.last_name].filter(Boolean).join(' ') ||
            ship.name ||
            [ship.first_name, ship.last_name].filter(Boolean).join(' ')
          );
        case 'customer_phone':
          return cust.phone ?? order.phone ?? ship.phone;
        case 'financial_status':
          return order.financial_status;
        case 'fulfillment_status':
          return order.fulfillment_status ?? 'unfulfilled';
        case 'line_items_summary':
          return (order.line_items ?? [])
            .map((li) => `${li.quantity ?? 1}x ${li.title ?? 'item'}`)
            .join(', ');
        case 'shipping_city':
          return ship.city;
        case 'shipping_address1':
          return ship.address1;
        case 'shipping_full_address':
          return [ship.address1, ship.address2, ship.city]
            .filter(Boolean)
            .join(', ');
        case 'tracking_number':
          return order.tracking_number;
        case 'tracking_url':
          return order.tracking_url;
        case 'tracking_company':
          return order.tracking_company;
        case 'recovery_url':
          return order.recovery_url;
        default:
          return '';
      }
    })();
    return (val ?? '').toString();
  }

  private firstWord(s?: string | null): string {
    return (s ?? '').trim().split(/\s+/)[0] ?? '';
  }

  /**
   * Meta rejects a template text parameter that is empty (131008) or contains
   * a newline/tab or more than 4 consecutive spaces (132018) — and then the
   * whole confirmation is lost. Collapse whitespace and never send an empty
   * value. Body text params are also capped by Meta; keep a safe length.
   */
  private cleanTemplateParam(v: string): string {
    const t = (v ?? '').replace(/\s+/g, ' ').trim().slice(0, 900);
    return t || '-';
  }

  /**
   * Normalize a phone to digits-only international form using a fixed
   * default country code (NOT client-configurable — keeps onboarding
   * simple and scalable). So Shopify "03171234567" de-dupes against an
   * existing WhatsApp contact "923171234567". Rules:
   *  - strip everything except digits (drop +),
   *  - "00xx…" → "xx…",
   *  - leading "0" → replace with country code,
   *  - if it doesn't already start with the country code and looks local
   *    (<= 11 digits), prefix the country code.
   */
  private normalizePhone(raw: string): string {
    let d = (raw || '').replace(/\D/g, '');
    const cc = DEFAULT_COUNTRY_CODE;
    if (!d) return '';
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('0')) d = cc + d.slice(1);
    else if (!d.startsWith(cc) && d.length <= 11) d = cc + d;
    return d;
  }

  private orderPhone(order: ShopifyOrderPayload): string {
    const raw =
      order.customer?.phone ||
      order.phone ||
      order.shipping_address?.phone ||
      order.billing_address?.phone ||
      '';
    return this.normalizePhone(raw);
  }

  private isPaidOrder(order: ShopifyOrderPayload): boolean {
    if ((order.financial_status ?? '').toLowerCase() === 'paid') return true;
    if (
      order.total_outstanding != null &&
      order.total_outstanding !== '' &&
      Number(order.total_outstanding) === 0
    ) {
      return true;
    }
    return false;
  }

  /**
   * Build the branded public tracking-page URL for an order, minting the
   * per-order secret on first use. Returns '' (no link) when the tenant has no
   * public_slug set — the variable then sends empty rather than a broken URL.
   * Base URL: PUBLIC_TRACKING_BASE_URL env, else <APP_URL>/track.
   */
  /**
   * True when an approved template's content has a dynamic URL button — a URL
   * button whose url carries a {{n}} placeholder (e.g. the "View Order" button
   * pointing at the tracking page). Such a button REQUIRES a per-message
   * parameter or Meta rejects the whole send (#131008), so we must compute the
   * tracking link and pass it through. Never throws.
   */
  private templateHasDynamicUrlButton(content: unknown): boolean {
    try {
      const comps = ((content as { components?: Array<Record<string, unknown>> })
        ?.components ?? []) as Array<Record<string, unknown>>;
      const buttonsComp = comps.find(
        (c) => String(c?.type ?? '').toUpperCase() === 'BUTTONS',
      );
      const list = (buttonsComp?.buttons ?? []) as Array<Record<string, unknown>>;
      return list.some(
        (b) =>
          String(b?.type ?? '').toUpperCase() === 'URL' &&
          typeof b?.url === 'string' &&
          (b.url as string).includes('{{'),
      );
    } catch {
      return false;
    }
  }

  private async buildTrackingPageUrl(
    companyId: number,
    orderGid: string,
  ): Promise<string> {
    const orderId = trackingRef(orderGid) ?? orderGid.split('/').pop();
    if (!orderId) return '';

    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { public_slug: true },
    });
    const slug = company?.public_slug;
    if (!slug) {
      this.logger.warn(
        `tracking_page_url requested for company ${companyId} but no public_slug is set — sending empty`,
      );
      return '';
    }

    // Ensure the order mirror has a public_token; mint one lazily if absent.
    const orderRow = await this.prisma.shopifyOrder.findUnique({
      where: {
        company_id_shopify_order_gid: {
          company_id: companyId,
          shopify_order_gid: orderGid,
        },
      },
      select: { public_token: true },
    });
    let token = orderRow?.public_token ?? null;
    if (!token) {
      token = crypto.randomBytes(18).toString('base64url'); // ~24 chars
      // The mirror row may not exist yet (created elsewhere in the flow); only
      // persist when it does — best-effort, never blocks the send.
      try {
        await this.prisma.shopifyOrder.update({
          where: {
            company_id_shopify_order_gid: {
              company_id: companyId,
              shopify_order_gid: orderGid,
            },
          },
          data: { public_token: token },
        });
      } catch {
        // Row not present yet — fall through with the in-memory token; the page
        // won't resolve until the mirror is written, but the send must not fail.
      }
    }

    const base =
      this.config.get<string>('PUBLIC_TRACKING_BASE_URL') ||
      `${(this.config.get<string>('APP_URL') || '').replace(/\/+$/, '')}/track`;
    if (!base || base === '/track') return '';
    return `${base.replace(/\/+$/, '')}/${slug}/${orderId}?k=${token}`;
  }

  private async processOrderSend(
    companyId: number,
    shopDomain: string,
    order: ShopifyOrderPayload,
    opts: { force?: boolean; storeId?: number | null } = {},
  ): Promise<void> {
    const cfg = await this.prisma.shopifyOrderConfig.findUnique({
      where: { company_id: companyId },
    });
    if (!cfg || !cfg.enabled || !cfg.template_id) {
      this.logger.log(
        `Shopify order send skipped for company ${companyId} (config disabled/incomplete)`,
      );
      return;
    }

    // Only message UNPAID orders (paid → outstanding 0 / financial_status paid).
    // A manual resend (force) bypasses this — the agent chose to send it.
    if (!opts.force && this.isPaidOrder(order)) {
      this.logger.log(
        `Shopify order ${order.name ?? order.id} (company ${companyId}) already paid — no confirmation sent`,
      );
      return;
    }

    // IDEMPOTENCY. Shopify delivers orders/create at-least-once and retries the
    // webhook if our 200 ack is slow. Without this guard a redelivered order
    // sent the customer a SECOND confirmation template, created a duplicate
    // shopify_order_messages row, and scheduled a duplicate pending-tag job
    // (same at-least-once class as the WhatsApp inbound/status callbacks). One
    // confirmation per order.
    const orderGid =
      order.admin_graphql_api_id ??
      (order.id != null ? `gid://shopify/Order/${order.id}` : '');
    if (orderGid && !opts.force) {
      const dup = await this.prisma.shopifyOrderMessage.findFirst({
        where: { company_id: companyId, shopify_order_gid: orderGid },
        select: { id: true },
      });
      if (dup) {
        this.logger.log(
          `Shopify order ${order.name ?? order.id} (company ${companyId}) already messaged — skipping duplicate confirmation`,
        );
        return;
      }
    }

    const phone = this.orderPhone(order);
    if (!phone) {
      this.logger.warn(
        `Shopify order ${order.name ?? order.id} (company ${companyId}) has no customer phone — skipped`,
      );
      return;
    }

    const map = (cfg.variable_map as Record<string, string>) ?? {};
    const variables: Record<string, string> = {};
    for (const [slot, fieldKey] of Object.entries(map)) {
      variables[slot] = this.cleanTemplateParam(
        this.extractOrderValue(order, fieldKey),
      );
    }

    // Public tracking page. Two ways a template can carry the link:
    //  (a) a BODY slot mapped to `tracking_page_url` (variable_map), and/or
    //  (b) a dynamic URL BUTTON ("View Order") whose approved url has a {{n}}.
    // Compute the per-order branded link (minting the secret lazily) once when
    // EITHER is present, and reuse it for both. Backward compatible: no slot +
    // no dynamic URL button ⇒ no DB touch, nothing changes.
    const trackingSlots = Object.entries(map)
      .filter(([, fieldKey]) => fieldKey === 'tracking_page_url')
      .map(([slot]) => slot);
    const tplRow = await this.prisma.template.findFirst({
      where: { id: cfg.template_id, company_id: companyId, deleted_at: null },
      select: { content: true },
    });
    const hasUrlButton = this.templateHasDynamicUrlButton(tplRow?.content);
    let trackingUrl = '';
    if ((trackingSlots.length > 0 || hasUrlButton) && orderGid) {
      trackingUrl = await this.buildTrackingPageUrl(companyId, orderGid);
      if (trackingUrl) {
        for (const slot of trackingSlots) variables[slot] = trackingUrl;
      }
    }

    // Get-or-create contact (mirrors MetaWebhookService.handleInbound).
    const name =
      [order.customer?.first_name, order.customer?.last_name]
        .filter(Boolean)
        .join(' ') || phone;
    const email = order.email || order.customer?.email || null;
    // Shipping address → stored on the contact for complete CRM info.
    const ship = deliveryAddress(order.shipping_address, order.billing_address) ?? {};
    const shipAddress =
      [ship.address1, ship.address2].filter(Boolean).join(', ') || null;
    const shipCity = ship.city || null;
    let contact = await this.prisma.contact.findFirst({
      // Contacts 360: match legacy '+E.164' rows too (no duplicate contact).
      where: { company_id: companyId, phone: { in: phoneVariants(phone) }, deleted_at: null },
      orderBy: [{ last_message_at: 'desc' }, { id: 'asc' }],
    });
    if (!contact) {
      contact = await this.prisma.contact.create({
        data: {
          company_id: companyId,
          name,
          phone,
          email,
          address: shipAddress,
          city: shipCity,
          last_message_at: new Date(),
        },
      });
      await this.metering.incrementContacts(companyId);
    } else {
      // Backfill email/address onto an existing contact WITHOUT overwriting
      // curated values the team may have set (only fill blanks / refresh address).
      const patch: Record<string, unknown> = {};
      if (email && !contact.email) patch.email = email;
      if (shipAddress && shipAddress !== contact.address) patch.address = shipAddress;
      if (shipCity && shipCity !== contact.city) patch.city = shipCity;
      if (Object.keys(patch).length) {
        contact = await this.prisma.contact.update({
          where: { id: contact.id },
          data: patch,
        });
      }
    }

    let convo = await this.prisma.conversation.findFirst({
      where: {
        company_id: companyId,
        contact_id: contact.id,
        channel: 'whatsapp',
        deleted_at: null,
      },
      orderBy: { id: 'desc' },
    });
    if (!convo) {
      convo = await this.prisma.conversation.create({
        data: {
          company_id: companyId,
          contact_id: contact.id,
          status: 'open',
          window_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
    }

    // If an agent created this order via the modal, the idempotency row (keyed
    // by the same order_gid) recorded their user id — stamp it on the
    // confirmation message so analytics credits the real creator, not the
    // chat's current assignee. Best-effort: AI-auto / storefront orders have no
    // such row → null → not attributed to any agent.
    let createdByUserId: number | null = null;
    if (orderGid) {
      const pending = await this.prisma.pendingOrderHash
        .findFirst({
          where: { company_id: companyId, order_gid: orderGid },
          select: { created_by_user_id: true },
          orderBy: { id: 'desc' },
        })
        .catch(() => null);
      createdByUserId = pending?.created_by_user_id ?? null;
    }

    // Templates are allowed regardless of the 24h window.
    const message = (await this.inbox.sendMessage(
      companyId,
      convo.id,
      {
        type: SendMessageType.template,
        templateId: cfg.template_id,
        variables,
        urlButtonUrl: trackingUrl || undefined,
      },
      createdByUserId ?? undefined,
    )) as { id: number };

    try {
      await this.prisma.shopifyOrderMessage.create({
        data: {
          company_id: companyId,
          message_id: message.id,
          conversation_id: convo.id,
          shopify_order_gid: orderGid,
          shop_domain: shopDomain,
          shopify_store_id: opts.storeId ?? null,
          status: 'pending',
        },
      });
    } catch (e) {
      // Unique (company_id, shopify_order_gid) — a concurrent delivery already
      // recorded this order. Defensive only (serialization + the findFirst guard
      // above normally prevent reaching here); don't fail the job.
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        this.logger.log(
          `Shopify order ${order.name ?? order.id} (company ${companyId}) row already exists — skipping`,
        );
        return;
      }
      throw e;
    }

    // Schedule the "no answer yet" pending tag after the decision window.
    const windowMin =
      cfg.decision_window_minutes && cfg.decision_window_minutes > 0
        ? cfg.decision_window_minutes
        : 2;
    const link = await this.prisma.shopifyOrderMessage.findFirst({
      where: { message_id: message.id, company_id: companyId },
      select: { id: true },
    });
    if (link) {
      await this.jobQueue.enqueue(
        'shopify',
        { kind: 'pendingTag', companyId, orderMessageId: link.id },
        { delayMs: windowMin * 60_000 },
      );
    }
    this.logger.log(
      `Shopify order ${order.name ?? order.id}: confirmation template sent (company ${companyId}, msg ${message.id})`,
    );
  }

  /**
   * Manually (re)send the configured order-confirmation template to a customer,
   * on demand from the fulfilment board. Rebuilds the order payload from the
   * local mirror (no live Shopify / PII fetch) and reuses processOrderSend with
   * `force` so the paid + already-messaged guards don't block a deliberate resend.
   */
  async resendConfirmation(
    companyId: number,
    orderGid: string,
    overridePhone?: string,
  ): Promise<{ sent: boolean }> {
    const o = await this.prisma.shopifyOrder.findUnique({
      where: {
        company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: orderGid },
      },
    });
    if (!o) throw new NotFoundException('Order not found.');

    // "Send to another number" (No-WhatsApp orders): send the confirmation to an
    // agent-supplied number instead of the order's own (dead) phone. We only
    // reach WhatsApp on the new number — the order's stored phone/address are
    // left untouched, by design. Downstream orderPhone()/normalizePhone() format
    // it exactly like the order's own number, so a bare local number works.
    const override = (overridePhone ?? '').trim();
    if (overridePhone !== undefined && override.replace(/\D/g, '').length < 7) {
      throw new BadRequestException('Enter a valid phone number.');
    }
    const targetPhone = override || o.phone;
    if (!targetPhone) {
      throw new BadRequestException('This order has no customer phone on file.');
    }

    const cfg = await this.prisma.shopifyOrderConfig.findFirst({
      where: { company_id: companyId },
      select: { shop_domain: true },
    });
    const shopDomain = (cfg?.shop_domain || '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const numericId = Number(orderGid.split('/').pop());

    const payload = {
      id: Number.isFinite(numericId) ? numericId : undefined,
      admin_graphql_api_id: orderGid,
      name: o.order_name ?? undefined,
      total_price: o.total_price != null ? String(o.total_price) : undefined,
      total_outstanding: o.total_outstanding != null ? String(o.total_outstanding) : undefined,
      currency: o.currency ?? undefined,
      financial_status: o.financial_status ?? undefined,
      fulfillment_status: o.fulfillment_status ?? undefined,
      email: o.email ?? undefined,
      phone: targetPhone ?? undefined,
      customer: {
        first_name: o.customer_name ?? undefined,
        last_name: undefined,
        phone: targetPhone ?? undefined,
        email: o.email ?? undefined,
      },
      shipping_address: {
        phone: targetPhone ?? undefined,
        city: o.city ?? undefined,
        address1: o.address1 ?? undefined,
        address2: o.address2 ?? undefined,
      },
      line_items: Array.isArray(o.line_items) ? (o.line_items as unknown[]) : [],
    } as unknown as ShopifyOrderPayload;

    await this.processOrderSend(companyId, shopDomain, payload, { force: true });
    return { sent: true };
  }

  /**
   * Part 3 — send the proactive "your order shipped" notification for an
   * orders/fulfilled webhook. Reuses the order template-send path: a tenant
   * picks a (generic) approved template + variable map; the framework gate was
   * already checked at enqueue. No template configured = silent no-op (dark).
   * Idempotency is at the job level (dedupKey on order gid) — one shipped
   * notice per order; partial-fulfillment re-fires are suppressed by design.
   */
  /** Map the JSON delivery-notifications column to a typed per-event map. */
  private deliveryConfigMap(
    raw: unknown,
  ): Record<string, DeliveryNotificationCfg> {
    const out: Record<string, DeliveryNotificationCfg> = {};
    const obj = (raw ?? {}) as Record<string, unknown>;
    for (const key of DELIVERY_EVENT_KEYS) {
      const v = (obj[key] ?? {}) as Partial<DeliveryNotificationCfg>;
      out[key] = {
        templateId:
          typeof v.templateId === 'number' ? v.templateId : null,
        variableMap:
          (v.variableMap as Record<string, string>) ?? {},
        enabled: !!v.enabled,
      };
    }
    return out;
  }

  /**
   * Cancellation accounting: flag the agent's order row when Shopify reports the
   * order cancelled or its payment voided, so it stops counting toward agent
   * order counts and revenue. The ROW IS KEPT (never deleted) — the Orders list
   * still shows it, badged "Cancelled"; only the totals exclude it.
   *
   * Runs on EVERY inbound order-bearing topic and BEFORE the proactive-
   * notification gate, so accounting is correct even for tenants who never
   * enabled delivery notifications. Idempotent (only stamps a row once) and
   * never throws — accounting must not break webhook delivery.
   *
   * Un-cancelling is deliberately supported: if a later payload shows the order
   * is no longer cancelled/voided, the flag clears and the order counts again.
   */
  private async applyOrderCancellationState(
    companyId: number,
    order: ShopifyOrderPayload,
  ): Promise<void> {
    const gid =
      order.admin_graphql_api_id ??
      (order.id != null ? `gid://shopify/Order/${order.id}` : null);
    if (!gid) return;
    await this.applyCancellationFlag(
      companyId,
      gid,
      order.cancelled_at ?? null,
      order.financial_status ?? null,
    );
  }

  /**
   * One-time (re-runnable) backfill of `pending_order_hashes.source`. Orders
   * created from the Abandoned Checkouts flow carry the Shopify tag
   * "Abandoned Checkout"; this reads that tag from Shopify and stamps
   * source='abandoned_cart' on the matching rows. Every other created order is
   * classified 'inbox'. Corrects the historical "recovered via CodesApp" count
   * (which used to credit any app order that merely matched a cart).
   *
   * Runs on the `shopify` job queue (paging order history exceeds the HTTP
   * budget). Safe to re-run.
   */
  async syncOrderSources(
    companyId: number,
  ): Promise<{ abandoned: number; inbox: number }> {
    const api = await this.requireAdminApi(companyId);
    const query = `query($cursor: String) {
      orders(first: 100, after: $cursor, query: "tag:'Abandoned Checkout'") {
        edges { cursor node { id } }
        pageInfo { hasNextPage }
      }
    }`;
    type Res = {
      data?: {
        orders?: {
          edges?: Array<{ cursor: string; node?: { id?: string } }>;
          pageInfo?: { hasNextPage?: boolean };
        };
      };
      errors?: Array<{ message: string }>;
    };

    const gids: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 100; page++) {
      let res: Res | undefined;
      try {
        res = await this.shopifyGraphql<Res>(
          api.shopDomain,
          api.apiVersion,
          api.token,
          query,
          { cursor },
        );
      } catch (e) {
        this.logger.warn(
          `syncOrderSources page failed (company ${companyId}): ${
            e instanceof Error ? e.message : e
          }`,
        );
        break;
      }
      const edges: Array<{ cursor: string; node?: { id?: string } }> =
        res?.data?.orders?.edges ?? [];
      for (const edge of edges) {
        if (edge.node?.id) gids.push(edge.node.id);
      }
      if (!res?.data?.orders?.pageInfo?.hasNextPage || !edges.length) break;
      cursor = edges[edges.length - 1].cursor;
    }

    let abandoned = 0;
    for (let i = 0; i < gids.length; i += 100) {
      const chunk = gids.slice(i, i + 100);
      const placeholders = chunk.map(() => '?').join(',');
      try {
        const n = await this.prisma.$executeRawUnsafe(
          `UPDATE pending_order_hashes SET source = 'abandoned_cart'
            WHERE company_id = ? AND order_gid IN (${placeholders})`,
          companyId,
          ...chunk,
        );
        abandoned += Number(n) || 0;
      } catch (e) {
        this.logger.warn(
          `syncOrderSources chunk update failed (company ${companyId}): ${
            e instanceof Error ? e.message : e
          }`,
        );
      }
    }
    // Everything else that's created but still unclassified = a regular order.
    let inbox = 0;
    try {
      const n = await this.prisma.$executeRawUnsafe(
        `UPDATE pending_order_hashes SET source = 'inbox'
          WHERE company_id = ? AND status = 'created' AND source IS NULL`,
        companyId,
      );
      inbox = Number(n) || 0;
    } catch (e) {
      this.logger.warn(
        `syncOrderSources inbox default failed (company ${companyId}): ${
          e instanceof Error ? e.message : e
        }`,
      );
    }
    this.logger.log(
      `syncOrderSources company=${companyId}: abandoned=${abandoned} inbox=${inbox}`,
    );
    return { abandoned, inbox };
  }

  /**
   * Shared cancel/void flag writer for both the webhook path and the backfill.
   * Returns what it did so the backfill can report counts.
   */
  private async applyCancellationFlag(
    companyId: number,
    gid: string,
    cancelledAt: string | null,
    financialStatus: string | null,
  ): Promise<'cancelled' | 'cleared' | 'none'> {
    const reason = cancelledAt
      ? 'cancelled'
      : (financialStatus ?? '').toLowerCase() === 'voided'
        ? 'voided'
        : null;
    try {
      if (reason) {
        const n = await this.prisma.$executeRawUnsafe(
          `UPDATE pending_order_hashes
              SET cancelled_at = COALESCE(cancelled_at, ?), cancel_reason = ?
            WHERE company_id = ? AND order_gid = ? AND cancelled_at IS NULL`,
          cancelledAt ? new Date(cancelledAt) : new Date(),
          reason,
          companyId,
          gid,
        );
        return n > 0 ? 'cancelled' : 'none';
      }
      const n = await this.prisma.$executeRawUnsafe(
        `UPDATE pending_order_hashes
            SET cancelled_at = NULL, cancel_reason = NULL
          WHERE company_id = ? AND order_gid = ? AND cancelled_at IS NOT NULL`,
        companyId,
        gid,
      );
      return n > 0 ? 'cleared' : 'none';
    } catch (e) {
      this.logger.warn(
        `Cancellation accounting failed for company ${companyId} order ${gid}: ${
          e instanceof Error ? e.message : e
        }`,
      );
      return 'none';
    }
  }

  /**
   * Inbound delivery-notification router. Handles the topics that drive a
   * customer status message; returns a webhook result when it owns the topic,
   * or null so the caller falls through (e.g. orders/create). The feature gate
   * is checked here; per-event enable + template is enforced in processNotify.
   */
  private async routeDeliveryNotification(
    companyId: number,
    topic: string,
    rawBody: Buffer,
  ): Promise<{ received: true; ignored?: string } | null> {
    let eventKey: string | null = null;
    let order: ShopifyOrderPayload | null = null;
    let dedupId = '';

    if (topic === 'orders/fulfilled' || topic === 'orders/cancelled') {
      let parsed: ShopifyOrderPayload;
      try {
        parsed = JSON.parse(rawBody.toString('utf8'));
      } catch {
        return { received: true, ignored: 'bad-json' };
      }
      eventKey =
        topic === 'orders/fulfilled' ? 'order_fulfilled' : 'order_cancelled';
      order = parsed;
      dedupId =
        parsed.admin_graphql_api_id ??
        (parsed.id != null ? `order:${parsed.id}` : '');
    } else if (topic === 'fulfillments/update' || topic === 'fulfillments/create') {
      let f: ShopifyFulfillmentPayload;
      try {
        f = JSON.parse(rawBody.toString('utf8'));
      } catch {
        return { received: true, ignored: 'bad-json' };
      }
      const status = (f.shipment_status ?? '').toLowerCase();
      const mapped = SHIPMENT_STATUS_EVENT[status];
      if (!mapped) {
        // A fulfillment update we don't notify on (label printed, in transit…).
        return { received: true, ignored: `shipment-status:${status || 'none'}` };
      }
      eventKey = mapped;
      order = this.normalizeFulfillment(f);
      // One notice per (fulfillment, status) — re-deliveries de-dupe; a real
      // status change carries a new status so a later event still fires.
      dedupId = `fulfill:${f.id ?? f.order_id ?? ''}:${status}`;
    }

    if (!eventKey || !order) return null; // not a delivery topic — fall through

    // Suppress the customer notification when THIS fulfillment update was
    // produced by our own courier status-sync push (a bulk backfill of
    // historical statuses must never message weeks-old customers). The sync
    // sets this flag for the order right before it pushes to Shopify.
    const suppressId = order.id != null ? String(order.id) : '';
    if (
      suppressId &&
      (await this.sharedState.get(`shopify-sync-suppress:${companyId}:${suppressId}`))
    ) {
      return { received: true, ignored: 'sync-suppressed' };
    }

    const enabled =
      await this.featureService.proactiveNotificationsEnabled(companyId);
    if (!enabled) {
      this.logger.log(
        `Shopify ${topic} for company ${companyId} ignored (delivery notifications off)`,
      );
      return { received: true, ignored: 'proactive-off' };
    }

    const key = dedupId
      ? `shopify-notify:${companyId}:${eventKey}:${dedupId}`
      : undefined;
    await this.jobQueue.enqueue(
      'shopify',
      { kind: 'notify', companyId, eventKey, order },
      key ? { serialKey: key, dedupKey: key } : undefined,
    );
    this.logger.log(
      `Shopify ${topic} company=${companyId} -> ${eventKey} enqueued (order=${
        order.name ?? order.id
      })`,
    );
    return { received: true };
  }

  /** Build an order-shaped payload from a fulfillments/* webhook so the shared
   *  field extractor + send path work uniformly. */
  private normalizeFulfillment(
    f: ShopifyFulfillmentPayload,
  ): ShopifyOrderPayload {
    const d = f.destination ?? {};
    return {
      id: f.order_id,
      name: f.name,
      email: f.email,
      phone: d.phone,
      customer: {
        first_name: d.first_name,
        last_name: d.last_name,
        phone: d.phone,
        email: f.email,
      },
      shipping_address: {
        phone: d.phone,
        city: d.city,
        address1: d.address1,
        address2: d.address2,
      },
      line_items: f.line_items,
      tracking_number: f.tracking_number ?? f.tracking_numbers?.[0],
      tracking_url: f.tracking_url ?? f.tracking_urls?.[0],
      tracking_company: f.tracking_company,
    };
  }

  /** Worker: send the configured template for a delivery event (dark no-op if
   *  the event is disabled or has no template). */
  /**
   * Send one configured delivery-notification template for `eventKey`.
   * PUBLIC because CouriersModule raises the `address_issue` event, which
   * has no Shopify webhook behind it — reusing this keeps every customer
   * notification on one gated, template-configured path.
   */
  async processNotify(
    companyId: number,
    eventKey: string,
    order: ShopifyOrderPayload,
  ): Promise<void> {
    const cfg = await this.prisma.shopifyOrderConfig.findUnique({
      where: { company_id: companyId },
    });
    const evt = this.deliveryConfigMap(cfg?.delivery_notifications)[eventKey];
    if (!evt || !evt.enabled) {
      this.logger.log(
        `Shopify ${eventKey} send skipped for company ${companyId} (event disabled)`,
      );
      return;
    }
    await this.sendProactiveTemplate(
      companyId,
      order,
      evt.templateId,
      evt.variableMap,
      eventKey,
    );
  }

  /** Build an order-shaped payload from a checkout (abandoned-cart recovery). */
  private normalizeCheckout(
    c: ShopifyCheckoutPayload,
  ): ShopifyOrderPayload {
    return {
      id: c.id,
      email: c.email,
      phone: c.phone,
      customer: c.customer,
      shipping_address: c.shipping_address,
      billing_address: c.billing_address,
      line_items: c.line_items,
      recovery_url: c.abandoned_checkout_url,
    };
  }

  /**
   * checkouts/create|update — record the abandoned checkout and schedule a
   * delayed recovery template. Gated by the feature framework + the
   * abandoned_cart event being enabled with a template. No phone = skip (we
   * can't WhatsApp). Re-deliveries de-dupe on the checkout token.
   */
  /**
   * The effective recovery sequence for a company. Prefers the configured
   * multi-step list (`shopify_order_configs.abandoned_cart_steps`, raw JSON
   * column); falls back to a single synthesised step from the legacy
   * `abandoned_cart` event template + delay. Empty = nothing to send.
   */
  private async loadEffectiveSteps(
    companyId: number,
    evt: DeliveryNotificationCfg | undefined,
    legacyDelayMin: number,
  ): Promise<AbandonedCartStep[]> {
    let raw: unknown;
    try {
      const rows = await this.prisma.$queryRawUnsafe<{ steps: unknown }[]>(
        `SELECT abandoned_cart_steps steps FROM shopify_order_configs WHERE company_id = ? LIMIT 1`,
        companyId,
      );
      raw = rows[0]?.steps;
    } catch {
      raw = null;
    }
    let arr: Array<Record<string, unknown>> = [];
    try {
      if (typeof raw === 'string') arr = JSON.parse(raw);
      else if (Array.isArray(raw)) arr = raw as Array<Record<string, unknown>>;
    } catch {
      arr = [];
    }
    const steps: AbandonedCartStep[] = [];
    for (const s of arr) {
      const templateId = Number(s.templateId);
      const delayMinutes = Number(s.delayMinutes);
      if (!Number.isFinite(templateId) || templateId <= 0) continue;
      steps.push({
        templateId,
        delayMinutes:
          Number.isFinite(delayMinutes) && delayMinutes > 0
            ? Math.round(delayMinutes)
            : legacyDelayMin,
        variableMap:
          s.variableMap && typeof s.variableMap === 'object'
            ? (s.variableMap as Record<string, string>)
            : {},
      });
    }
    if (steps.length) return steps;
    // Legacy single-step fallback.
    if (evt?.templateId) {
      return [
        {
          delayMinutes: legacyDelayMin,
          templateId: evt.templateId,
          variableMap: evt.variableMap ?? {},
        },
      ];
    }
    return [];
  }

  private async handleAbandonedCheckout(
    companyId: number,
    rawBody: Buffer,
    storeId: number | null = null,
  ): Promise<{ received: true; ignored?: string }> {
    let checkout: ShopifyCheckoutPayload;
    try {
      checkout = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return { received: true, ignored: 'bad-json' };
    }
    const token = (checkout.token ?? String(checkout.id ?? '')).trim();
    if (!token) return { received: true, ignored: 'no-token' };

    const phone = this.orderPhone(this.normalizeCheckout(checkout)) || null;
    const email = (checkout.email ?? checkout.customer?.email ?? '').trim() || null;
    // Need at least one way to identify the shopper for the dashboard. Email-only
    // carts are recorded too (visible for manual recovery — WhatsApp auto-send
    // simply won't fire without a phone).
    if (!phone && !email) return { received: true, ignored: 'no-contact' };

    const name =
      [checkout.customer?.first_name, checkout.customer?.last_name]
        .filter(Boolean)
        .join(' ') || null;
    const items = (checkout.line_items ?? [])
      .map((li) => `${li.quantity ?? 1}x ${li.title ?? 'item'}`)
      .join(', ');
    // Structured lines (variant GID + price) so the Create-order modal can
    // pre-fill the exact cart. Lines without a variant_id (custom/deleted
    // products) are kept for display but can't be pre-filled.
    const structuredItems = (checkout.line_items ?? []).map((li) => ({
      variantId:
        li.variant_gid ??
        (li.variant_id != null && String(li.variant_id).trim()
          ? `gid://shopify/ProductVariant/${String(li.variant_id).trim()}`
          : null),
      title: li.title ?? 'item',
      variantTitle: li.variant_title ?? null,
      price: li.price != null ? String(li.price) : null,
      quantity: Number(li.quantity ?? 1) || 1,
    }));
    const totalStr =
      checkout.total_price != null ? String(checkout.total_price).trim() : '';
    const totalNum =
      totalStr && !Number.isNaN(Number(totalStr)) ? Number(totalStr) : null;
    const currency =
      checkout.currency ?? checkout.presentment_currency ?? null;

    // RECORD ALWAYS — decoupled from the recovery template so the dashboard
    // shows every abandoned cart for manual recovery. A redelivery/update keeps
    // a non-pending status (don't resurrect a converted/recovered one).
    const existing = await this.prisma.shopifyAbandonedCheckout.findUnique({
      where: {
        company_id_checkout_token: { company_id: companyId, checkout_token: token },
      },
      select: { id: true, status: true },
    });
    if (existing && existing.status !== 'pending') {
      return { received: true, ignored: `already-${existing.status}` };
    }
    let rowId: number;
    if (existing) {
      await this.prisma.shopifyAbandonedCheckout.update({
        where: { id: existing.id },
        data: {
          phone,
          recovery_url: checkout.abandoned_checkout_url ?? null,
          contact_name: name,
          email,
          items_summary: items || null,
        },
      });
      rowId = existing.id;
    } else {
      // Shopify fires checkouts/create and checkouts/update almost together: the
      // other delivery may have inserted the row since the lookup above.
      const created = await this.prisma.shopifyAbandonedCheckout
        .create({
          data: {
            company_id: companyId,
            checkout_token: token,
            phone,
            recovery_url: checkout.abandoned_checkout_url ?? null,
            contact_name: name,
            email,
            items_summary: items || null,
            shopify_store_id: storeId,
          },
          select: { id: true },
        })
        .catch(async (e: unknown) => {
          if ((e as { code?: string })?.code !== 'P2002') throw e;
          const row = await this.prisma.shopifyAbandonedCheckout.findUnique({
            where: {
              company_id_checkout_token: { company_id: companyId, checkout_token: token },
            },
            select: { id: true },
          });
          if (!row) throw e;
          return row;
        });
      rowId = created.id;
    }
    // Cart value + shipping address live in raw columns (not in schema.prisma) —
    // patch best-effort. Shopify only includes shipping_address once the shopper
    // reached the address step (and only if the app has Protected Customer Data
    // access); when absent these stay null and the recovery form just opens
    // without a prefilled address.
    const ship = checkout.shipping_address ?? {};
    const trimOrNull = (v: unknown, max: number) => {
      const t = typeof v === 'string' ? v.trim() : '';
      return t ? t.slice(0, max) : null;
    };
    try {
      await this.prisma.$executeRawUnsafe(
        `UPDATE shopify_abandoned_checkouts
            SET total_price = ?, currency = ?, items_json = ?,
                shipping_address1 = ?, shipping_address2 = ?, shipping_city = ?,
                shipping_province = ?, shipping_zip = ?, shipping_country_code = ?
          WHERE id = ?`,
        totalNum,
        currency,
        structuredItems.length ? JSON.stringify(structuredItems) : null,
        trimOrNull(ship.address1, 500),
        trimOrNull(ship.address2, 500),
        trimOrNull(ship.city, 255),
        trimOrNull(ship.province ?? ship.province_code, 255),
        trimOrNull(ship.zip, 32),
        trimOrNull(ship.country_code ?? ship.country, 8),
        rowId,
      );
    } catch (e) {
      this.logger.warn(
        `abandoned cart value patch failed (company ${companyId}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }

    // Collapse restarted checkouts. Shopify mints a NEW checkout token each time
    // a shopper restarts checkout, so ONE shopping session can leave several
    // pending rows for the same person (same phone AND email, minutes apart),
    // inflating the dashboard and "value at risk". The newest row is the live
    // cart; older pending rows for the same shopper become 'superseded' — hidden
    // from the list/stats (both filter status='pending') but KEPT as a record.
    await this.supersedeOlderCarts(companyId, rowId, phone, email);

    // Post-order checkout noise. Shopify can fire a checkouts/create|update a
    // few minutes AFTER the shopper already completed their order (they revisit
    // the site / bounce off the thank-you page), creating a fresh "pending" cart
    // that no future order will ever convert. If this same shopper JUST
    // converted an identical cart, treat this new one as already-ordered:
    // mark it 'superseded' (kept as a record, hidden from list/stats). Forward
    // matching (markCheckoutConverted) can't catch it — the cart didn't exist
    // when the order arrived.
    await this.suppressPostOrderCart(companyId, rowId, phone, email, totalNum);

    // AUTO-RECOVERY is a separate opt-in: only schedule the delayed template
    // send when proactive notifications are on, the abandoned_cart event has a
    // template, AND we have a phone (WhatsApp needs it).
    const enabled =
      await this.featureService.proactiveNotificationsEnabled(companyId);
    if (!enabled || !phone) return { received: true };
    const cfg = await this.prisma.shopifyOrderConfig.findUnique({
      where: { company_id: companyId },
    });
    const evt = this.deliveryConfigMap(cfg?.delivery_notifications)[
      'abandoned_cart'
    ];
    // The event toggle is the master on/off for the whole sequence.
    if (!evt || !evt.enabled) return { received: true };
    const legacyDelay =
      cfg?.abandoned_cart_delay_minutes && cfg.abandoned_cart_delay_minutes > 0
        ? cfg.abandoned_cart_delay_minutes
        : 180;
    const steps = await this.loadEffectiveSteps(companyId, evt, legacyDelay);
    if (!steps.length) return { received: true };

    // Schedule the FIRST step (dedupKey per step). Each step's worker schedules
    // the next; the worker re-checks status before sending.
    const first = steps[0];
    const key = `shopify-recover:${companyId}:${token}:0`;
    await this.jobQueue.enqueue(
      'shopify',
      { kind: 'abandonedRecovery', companyId, checkoutToken: token, stepIndex: 0 },
      { delayMs: first.delayMinutes * 60_000, dedupKey: key, serialKey: key },
    );
    this.logger.log(
      `Shopify abandoned checkout ${token} (company ${companyId}) recovery step 1/${steps.length} scheduled in ${first.delayMinutes}m`,
    );
    return { received: true };
  }

  /**
   * UTC instant of tenant-timezone midnight today (falls back to UTC midnight if
   * the company has no timezone set). Fixes the abandoned-cart "ordered today"
   * filter + same-day conversion window, which used raw UTC boundaries and were
   * off by the tenant's offset (e.g. ~5h for PKT).
   */
  private async tenantDayStartUtc(companyId: number): Promise<Date> {
    let tz: string | undefined;
    try {
      const c = await this.prisma.company.findUnique({
        where: { id: companyId },
        select: { timezone: true },
      });
      tz = c?.timezone ?? undefined;
      if (tz) new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    } catch {
      tz = undefined;
    }
    const now = new Date();
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const p = dtf.formatToParts(now).reduce<Record<string, number>>((a, x) => {
      if (x.type !== 'literal') a[x.type] = Number(x.value);
      return a;
    }, {});
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offsetMs = asUtc - now.getTime();
    const startWallUtc = Date.UTC(p.year, p.month - 1, p.day, 0, 0, 0);
    return new Date(startWallUtc - offsetMs);
  }

  /** orders/create — flip the matching abandoned checkout to 'converted' so its
   *  recovery job no-ops AND it drops off the abandoned-checkouts dashboard.
   *
   *  Shopify keeps an abandoned checkout alive even after the customer completes
   *  a SEPARATE order (a fresh checkout or a storefront order), so a token-only
   *  match misses the very case we care about. In addition to the checkout_token
   *  match we therefore also convert any pending checkout from the SAME calendar
   *  day whose (normalized) phone or email matches this order — i.e. "the
   *  customer already ordered that day". Best-effort, never throws. */
  /**
   * Mark older PENDING carts belonging to the same shopper as 'superseded' so
   * only the newest cart of a restarted checkout session stays live. Matches on
   * phone OR email (exact identity only — never on cart value, which is shared
   * by unrelated shoppers buying the same product). Never throws.
   */
  private async supersedeOlderCarts(
    companyId: number,
    keepRowId: number,
    phone: string | null,
    email: string | null,
  ): Promise<void> {
    const conds: string[] = [];
    const params: unknown[] = [companyId, keepRowId];
    if (phone) {
      conds.push('phone = ?');
      params.push(phone);
    }
    if (email) {
      conds.push('LOWER(email) = ?');
      params.push(email.toLowerCase());
    }
    if (!conds.length) return;
    try {
      await this.prisma.$executeRawUnsafe(
        `UPDATE shopify_abandoned_checkouts SET status = 'superseded'
          WHERE company_id = ? AND id <> ? AND status = 'pending'
            AND (${conds.join(' OR ')})`,
        ...params,
      );
    } catch (e) {
      this.logger.warn(
        `supersede older carts failed (company ${companyId}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  /** Post-order noise: a converted cart within this window before a NEW cart of
   * the same shopper+total means the new cart is a leftover checkout event that
   * fired after they already ordered — suppress it. */
  private static readonly POST_ORDER_NOISE_MINUTES = 120;

  /**
   * Mark a just-recorded PENDING cart 'superseded' when the same shopper (phone
   * OR email) already converted an IDENTICAL cart (same total) within the last
   * `POST_ORDER_NOISE_MINUTES`. This is the backward-looking twin of
   * `markCheckoutConverted`: it catches a checkout webhook that arrives minutes
   * AFTER the order, which forward matching can't see (the cart didn't exist
   * yet). Same-total is required so a genuine NEW abandonment for a different
   * product still shows. Two-step (SELECT then UPDATE) because MariaDB can't
   * UPDATE a table referenced by a subquery on itself. Never throws.
   */
  private async suppressPostOrderCart(
    companyId: number,
    rowId: number,
    phone: string | null,
    email: string | null,
    totalNum: number | null,
  ): Promise<void> {
    if ((!phone && !email) || totalNum == null) return;
    const idConds: string[] = [];
    const params: unknown[] = [
      companyId,
      rowId,
      totalNum,
      ShopifyService.POST_ORDER_NOISE_MINUTES,
    ];
    if (phone) {
      idConds.push('phone = ?');
      params.push(phone);
    }
    if (email) {
      idConds.push('LOWER(email) = ?');
      params.push(email.toLowerCase());
    }
    try {
      const hit = await this.prisma.$queryRawUnsafe<Array<{ id: number }>>(
        `SELECT id FROM shopify_abandoned_checkouts
          WHERE company_id = ? AND id <> ? AND status = 'converted'
            AND total_price = ? AND converted_at IS NOT NULL
            AND converted_at >= (NOW() - INTERVAL ? MINUTE)
            AND (${idConds.join(' OR ')})
          LIMIT 1`,
        ...params,
      );
      if (!hit.length) return;
      await this.prisma.$executeRawUnsafe(
        `UPDATE shopify_abandoned_checkouts SET status = 'superseded'
          WHERE id = ? AND company_id = ? AND status = 'pending'`,
        rowId,
        companyId,
      );
      this.logger.log(
        `Abandoned cart ${rowId} (company ${companyId}) superseded — shopper already ordered an identical cart moments earlier.`,
      );
    } catch (e) {
      this.logger.warn(
        `suppressPostOrderCart failed (company ${companyId}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  /**
   * Is this customer name specific enough to identify ONE shopper in this tenant?
   *
   * Guards the name+total fallback in `markCheckoutConverted`, which would
   * otherwise silently close OTHER shoppers' live carts. Real tenant data: 27
   * contacts named "ali", 13 "muhammad ali", 12 "haider ali", 101 placeholder
   * "?" — and a single product price accounts for ~a quarter of all carts, so
   * "same name + same total, same day" genuinely collides. A distinctive full
   * name maps to 1-2 contacts; 3+ means it's common, so don't trust it.
   *
   * Fails CLOSED (false) on a junk/short name or a query error — a missed
   * auto-close just leaves the cart for manual dismissal, whereas a wrong
   * auto-close destroys a recovery opportunity with no trace.
   */
  private async isDistinctiveName(
    companyId: number,
    name: string,
  ): Promise<boolean> {
    const trimmed = name.trim();
    // Reject "?", ".", "...", and anything too short to be a real full name.
    if (trimmed.length < 6 || !/[a-z]/i.test(trimmed)) return false;
    try {
      const rows = await this.prisma.$queryRawUnsafe<Array<{ c: bigint }>>(
        `SELECT COUNT(*) c FROM contacts WHERE company_id = ? AND LOWER(name) = ?`,
        companyId,
        trimmed.toLowerCase(),
      );
      return Number(rows[0]?.c ?? 0) <= NAME_MATCH_MAX_CONTACTS;
    } catch {
      return false;
    }
  }

  private async markCheckoutConverted(
    companyId: number,
    order: ShopifyOrderPayload,
  ): Promise<void> {
    const token = (order.checkout_token ?? '').trim();
    const phone = this.orderPhone(order); // normalized, matches stored format
    const email = (order.email || order.customer?.email || '')
      .trim()
      .toLowerCase();
    if (!token && !phone && !email) return;

    // Same-day scope (in the TENANT's timezone) so a repeat customer's genuine
    // future abandonment (a new checkout row) isn't retroactively wiped by an
    // unrelated earlier order.
    const dayStart = await this.tenantDayStartUtc(companyId);

    // Conversion value (raw column) for recovery-revenue attribution.
    const orderGid =
      order.admin_graphql_api_id ??
      (order.id != null ? `gid://shopify/Order/${order.id}` : null);
    const totalStr =
      order.total_price != null ? String(order.total_price).trim() : '';
    const totalNum =
      totalStr && !Number.isNaN(Number(totalStr)) ? Number(totalStr) : null;
    const customerName = [
      order.customer?.first_name,
      order.customer?.last_name,
    ]
      .filter(Boolean)
      .join(' ')
      .trim();

    // Raw (not Prisma findMany) because `total_price` is a raw column.
    const conds: string[] = [];
    const params: unknown[] = [companyId];
    if (token) {
      conds.push('checkout_token = ?');
      params.push(token);
    }
    if (phone) {
      conds.push('(phone = ? AND created_at >= ?)');
      params.push(phone, dayStart);
    }
    if (email) {
      conds.push('(LOWER(email) = ? AND created_at >= ?)');
      params.push(email, dayStart);
    }
    // CROSS-IDENTITY match. Shopify issues a NEW checkout token when a shopper
    // restarts checkout and leaves the old one abandoned forever — and the
    // shopper may complete it under a DIFFERENT phone/email than they abandoned
    // with, so token/phone/email can all miss even though the same human bought.
    // Fall back to matching the cart DETAILS: identical customer name AND
    // identical cart total, same tenant day. The name must be non-empty —
    // a NULL/blank name would otherwise sweep up every same-priced cart from
    // unrelated shoppers (one product price is shared by many carts).
    // ...and only when the name actually identifies ONE shopper here — a common
    // name ("ali": 27 contacts) would otherwise close unrelated live carts.
    if (
      customerName &&
      totalNum != null &&
      (await this.isDistinctiveName(companyId, customerName))
    ) {
      conds.push(
        `(contact_name IS NOT NULL AND contact_name <> ''
          AND LOWER(contact_name) = ? AND total_price = ? AND created_at >= ?)`,
      );
      params.push(customerName.toLowerCase(), totalNum, dayStart);
    }
    if (!conds.length) return;

    try {
      // Match pending OR already-recovered rows: a match on a recovered row is a
      // recovery that led to an order (recovery_sent_at stays set → attributed).
      const rows = await this.prisma.$queryRawUnsafe<Array<{ id: number }>>(
        `SELECT id FROM shopify_abandoned_checkouts
          WHERE company_id = ? AND status IN ('pending','recovered')
            AND (${conds.join(' OR ')})`,
        ...params,
      );
      if (!rows.length) return;
      const ids = rows.map((r) => r.id); // ints from DB — safe to inline
      await this.prisma.$executeRawUnsafe(
        `UPDATE shopify_abandoned_checkouts
           SET status = 'converted',
               converted_order_gid = ?,
               converted_value = ?,
               converted_at = NOW(3)
         WHERE company_id = ? AND id IN (${ids.join(',')})`,
        orderGid,
        totalNum,
        companyId,
      );
    } catch (e) {
      this.logger.warn(
        `markCheckoutConverted failed (company ${companyId}, token ${token}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  /** Delayed worker — send recovery step `stepIndex` if the checkout is still
   *  pending, then chain the next step. Multi-step aware (falls back to a single
   *  legacy step when no sequence is configured). */
  private async processAbandonedRecovery(
    companyId: number,
    checkoutToken: string,
    stepIndex: number,
  ): Promise<void> {
    const row = await this.prisma.shopifyAbandonedCheckout.findUnique({
      where: {
        company_id_checkout_token: {
          company_id: companyId,
          checkout_token: checkoutToken,
        },
      },
    });
    // Only 'pending' carts still get nudged — converted/expired stop the chain.
    if (!row || row.status !== 'pending') {
      this.logger.log(
        `Abandoned recovery skipped (company ${companyId}, token ${checkoutToken}, step ${stepIndex}, status ${row?.status ?? 'missing'})`,
      );
      return;
    }
    // Re-check the gate + config at fire time (may have changed during the wait).
    const enabled =
      await this.featureService.proactiveNotificationsEnabled(companyId);
    const cfg = await this.prisma.shopifyOrderConfig.findUnique({
      where: { company_id: companyId },
    });
    const evt = this.deliveryConfigMap(cfg?.delivery_notifications)[
      'abandoned_cart'
    ];
    if (!enabled || !evt || !evt.enabled) {
      this.logger.log(
        `Abandoned recovery skipped (company ${companyId}) — feature/event off`,
      );
      return;
    }
    const legacyDelay =
      cfg?.abandoned_cart_delay_minutes && cfg.abandoned_cart_delay_minutes > 0
        ? cfg.abandoned_cart_delay_minutes
        : 180;
    const steps = await this.loadEffectiveSteps(companyId, evt, legacyDelay);
    const step = steps[stepIndex];
    if (!step) return; // sequence shortened / cleared since scheduling

    const order: ShopifyOrderPayload = {
      phone: row.phone ?? undefined,
      email: row.email ?? undefined,
      customer: {
        first_name: row.contact_name ?? undefined,
        phone: row.phone ?? undefined,
      },
      recovery_url: row.recovery_url ?? undefined,
    };
    await this.sendProactiveTemplate(
      companyId,
      order,
      step.templateId,
      step.variableMap,
      'abandoned_cart',
    );
    // Stamp recovery_sent_at on the FIRST send only (raw column) — it's what
    // distinguishes a "we messaged them" recovery from an organic re-order when
    // the conversion webhook lands.
    await this.prisma.$executeRawUnsafe(
      `UPDATE shopify_abandoned_checkouts
         SET recovery_sent_at = COALESCE(recovery_sent_at, NOW(3))
       WHERE id = ?`,
      row.id,
    );

    const next = steps[stepIndex + 1];
    if (next) {
      // Chain the next nudge; still 'pending' so it (and manual recovery) fire.
      const key = `shopify-recover:${companyId}:${checkoutToken}:${stepIndex + 1}`;
      await this.jobQueue.enqueue(
        'shopify',
        {
          kind: 'abandonedRecovery',
          companyId,
          checkoutToken,
          stepIndex: stepIndex + 1,
        },
        { delayMs: next.delayMinutes * 60_000, dedupKey: key, serialKey: key },
      );
      this.logger.log(
        `Abandoned recovery step ${stepIndex + 1}/${steps.length} sent (company ${companyId}); next in ${next.delayMinutes}m`,
      );
    } else {
      // Last nudge → drop off the dashboard (preserves the old single-step UX).
      await this.prisma.$executeRawUnsafe(
        `UPDATE shopify_abandoned_checkouts SET status = 'recovered' WHERE id = ?`,
        row.id,
      );
      this.logger.log(
        `Abandoned recovery final step ${stepIndex + 1}/${steps.length} sent (company ${companyId})`,
      );
    }
  }

  // ── Abandoned-checkout dashboard ──────────────────────────────────────
  /**
   * List pending abandoned checkouts for the tenant, EXCLUDING any whose
   * customer already placed an order TODAY (the requirement — Shopify keeps a
   * checkout alive after a separate order). The base rows need no Shopify call;
   * the "ordered today" filter runs as ONE live Shopify query per load (today's
   * orders → a phone/email set), not per row. Fail-open: if Shopify is
   * unreachable / PII-blocked we return the unfiltered pending list and let the
   * orders/create webhook backstop (markCheckoutConverted) keep it clean.
   */
  async listAbandonedCheckouts(
    companyId: number,
    // Server-side search (name / phone in any format / email / items) + store,
    // applied in SQL BEFORE the 500-row cap so a match is never cut off.
    opts: { search?: string; store?: number } = {},
  ): Promise<
    Array<{
      id: number;
      contactName: string | null;
      phone: string | null;
      email: string | null;
      itemsSummary: string | null;
      items: Array<{
        variantId: string | null;
        title: string;
        variantTitle: string | null;
        price: string | null;
        quantity: number;
      }>;
      recoveryUrl: string | null;
      totalPrice: number | null;
      currency: string | null;
      storeId: number | null;
      storeLabel: string | null;
      assignedUserId: number | null;
      assignedName: string | null;
      agentOutcome: string | null;
      address1: string | null;
      address2: string | null;
      city: string | null;
      province: string | null;
      zip: string | null;
      countryCode: string | null;
      createdAt: Date;
    }>
  > {
    // Opportunistic sweep: age out carts that have sat 'pending' for >14 days
    // with no outcome, so the dashboard stays actionable (best-effort).
    try {
      await this.prisma.$executeRawUnsafe(
        `UPDATE shopify_abandoned_checkouts
           SET status = 'expired'
         WHERE company_id = ? AND status = 'pending'
           AND created_at < (NOW() - INTERVAL 14 DAY)`,
        companyId,
      );
    } catch {
      /* non-fatal */
    }

    const abParams: unknown[] = [];
    let abStoreSql = '';
    if (opts.store) {
      abStoreSql = 'AND ac.shopify_store_id = ?';
      abParams.push(opts.store);
    }
    let abSearchSql = '';
    const abQ = classifySearch(opts.search);
    if (abQ.raw) {
      const like = likeContains(abQ.raw);
      const phoneLike = likeContains(abQ.kind === 'phone' && abQ.phoneTail ? abQ.phoneTail : abQ.raw);
      abSearchSql =
        'AND (ac.contact_name LIKE ? OR ac.email LIKE ? OR ac.items_summary LIKE ? OR ac.phone LIKE ?)';
      abParams.push(like, like, like, phoneLike);
    }
    // Raw select — includes the new value/assignee columns (not in schema.prisma).
    const rows = await this.prisma.$queryRawUnsafe<
      Array<{
        id: number;
        contact_name: string | null;
        phone: string | null;
        email: string | null;
        items_summary: string | null;
        items_json: unknown;
        recovery_url: string | null;
        total_price: unknown;
        currency: string | null;
        assigned_user_id: number | null;
        assigned_name: string | null;
        agent_outcome: string | null;
        shopify_store_id: number | null;
        store_label: string | null;
        store_domain: string | null;
        shipping_address1: string | null;
        shipping_address2: string | null;
        shipping_city: string | null;
        shipping_province: string | null;
        shipping_zip: string | null;
        shipping_country_code: string | null;
        created_at: Date;
      }>
    >(
      `SELECT ac.id, ac.contact_name, ac.phone, ac.email, ac.items_summary,
              ac.items_json, ac.recovery_url, ac.total_price, ac.currency,
              ac.assigned_user_id, u.name assigned_name, ac.agent_outcome,
              ac.shopify_store_id, st.label store_label, st.shop_domain store_domain,
              ac.shipping_address1, ac.shipping_address2, ac.shipping_city,
              ac.shipping_province, ac.shipping_zip, ac.shipping_country_code,
              ac.created_at
       FROM shopify_abandoned_checkouts ac
       LEFT JOIN users u ON u.id = ac.assigned_user_id
       LEFT JOIN shopify_stores st ON st.id = ac.shopify_store_id
       WHERE ac.company_id = ? AND ac.status = 'pending'
         AND ac.phone IS NOT NULL AND ac.phone <> ''
         ${abStoreSql}
         ${abSearchSql}
       ORDER BY ac.created_at DESC, ac.id DESC
       LIMIT 500`,
      companyId,
      ...abParams,
    );

    const { phones, emails } = await this.ordersTodayIndex(companyId);
    const filtered =
      phones.size || emails.size
        ? rows.filter((r) => {
            const p = r.phone ? this.normalizePhone(r.phone) : '';
            const e = (r.email ?? '').trim().toLowerCase();
            if (p && phones.has(p)) return false;
            if (e && emails.has(e)) return false;
            return true;
          })
        : rows;

    /** Parse the raw items_json column; never throws (falls back to []). */
    const parseItems = (raw: unknown) => {
      try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!Array.isArray(parsed)) return [];
        return parsed.map((it: Record<string, unknown>) => ({
          variantId: (it.variantId as string) ?? null,
          title: String(it.title ?? 'item'),
          variantTitle: (it.variantTitle as string) ?? null,
          price: it.price == null ? null : String(it.price),
          quantity: Number(it.quantity ?? 1) || 1,
        }));
      } catch {
        return [];
      }
    };

    return filtered.map((r) => ({
      id: r.id,
      contactName: r.contact_name,
      phone: r.phone,
      email: r.email,
      items: parseItems(r.items_json),
      itemsSummary: r.items_summary,
      recoveryUrl: r.recovery_url,
      totalPrice: r.total_price == null ? null : Number(r.total_price),
      currency: r.currency,
      storeId: r.shopify_store_id == null ? null : Number(r.shopify_store_id),
      storeLabel: r.store_label || r.store_domain || null,
      assignedUserId: r.assigned_user_id == null ? null : Number(r.assigned_user_id),
      assignedName: r.assigned_name,
      agentOutcome: r.agent_outcome ?? null,
      address1: r.shipping_address1 ?? null,
      address2: r.shipping_address2 ?? null,
      city: r.shipping_city ?? null,
      province: r.shipping_province ?? null,
      zip: r.shipping_zip ?? null,
      countryCode: r.shipping_country_code ?? null,
      createdAt: r.created_at,
    }));
  }

  /**
   * Set (or clear) an agent's disposition on abandoned carts — the Cart Recovery
   * worklist's Contacted / Not interested outcomes. Reversible: pass null to
   * return a cart to the New lane. Accepts one or many ids (bulk clear the dead).
   * Only touches still-pending carts of this company. Raw SQL to reach the
   * outside-schema columns, same as the rest of this table.
   */
  async setAbandonedOutcome(
    companyId: number,
    ids: number[],
    outcome: 'contacted' | 'not_interested' | 'no_response' | null,
    userId: number | null,
  ): Promise<{ updated: number }> {
    const clean = ids.filter((n) => Number.isFinite(n));
    if (!clean.length) return { updated: 0 };
    const placeholders = clean.map(() => '?').join(',');
    const res = await this.prisma.$executeRawUnsafe(
      `UPDATE shopify_abandoned_checkouts
         SET agent_outcome = ?, outcome_at = ${outcome ? 'NOW()' : 'NULL'},
             outcome_by_user_id = ?
       WHERE company_id = ? AND status = 'pending' AND id IN (${placeholders})`,
      outcome,
      outcome ? userId : null,
      companyId,
      ...clean,
    );
    return { updated: Number(res) };
  }

  /** Assign (or clear) the agent responsible for recovering an abandoned cart. */
  async assignAbandonedCheckout(
    companyId: number,
    id: number,
    userId: number | null,
  ): Promise<{ ok: boolean }> {
    if (userId != null) {
      const user = await this.prisma.user.findFirst({
        where: { id: userId, company_id: companyId },
        select: { id: true },
      });
      if (!user) throw new NotFoundException('Agent not found');
    }
    await this.prisma.$executeRawUnsafe(
      `UPDATE shopify_abandoned_checkouts SET assigned_user_id = ? WHERE id = ? AND company_id = ?`,
      userId,
      id,
      companyId,
    );
    return { ok: true };
  }

  /**
   * Abandoned-cart KPIs for the dashboard tile. `pending`/`valueAtRisk` are the
   * current live backlog; the recovery metrics are windowed to the last 30 days
   * (by created_at). `recordedRecent` = carts abandoned in the window (rate
   * denominator); `recovered` = those that converted via an order CREATED IN
   * CODESAPP (matched to pending_order_hashes) — not customer self-checkouts;
   * `recoveredRevenue` = their order value. Also returns the tenant's Shopify
   * webhook path so the UI can show a setup hint when nothing has ever been
   * captured. All-raw, tenant-scoped, never throws.
   */
  async abandonedStats(companyId: number): Promise<{
    pending: number;
    valueAtRisk: number;
    recordedRecent: number;
    recovered: number;
    recoveredRevenue: number;
    recoveryRate: number;
    currency: string | null;
    everRecorded: number;
    webhookPath: string;
  }> {
    let agg: {
      pending: bigint;
      value_at_risk: unknown;
      recorded_recent: bigint;
      recovered: bigint;
      recovered_revenue: unknown;
      currency: string | null;
      ever: bigint;
    } = {
      pending: 0n,
      value_at_risk: 0,
      recorded_recent: 0n,
      recovered: 0n,
      recovered_revenue: 0,
      currency: null,
      ever: 0n,
    };
    try {
      // "Recovered" = an abandoned cart that converted via an order CREATED IN
      // CODESAPP (its converted_order_gid matches an app-created
      // pending_order_hashes row) — NOT a customer's own Shopify self-checkout.
      // This credits recovery the team actually drove. `recorded_recent` is the
      // 30-day denominator for the rate.
      // Cart-side metrics: only carts WITH a phone count toward pending / value /
      // recorded (phone-less carts are hidden per tenant choice).
      const [cartRow] = await this.prisma.$queryRawUnsafe<
        Array<{
          pending: bigint;
          value_at_risk: unknown;
          recorded_recent: bigint;
          currency: string | null;
          ever: bigint;
        }>
      >(
        `SELECT
           SUM(status = 'pending' AND phone IS NOT NULL AND phone <> '') pending,
           COALESCE(SUM(CASE WHEN status = 'pending' AND phone IS NOT NULL AND phone <> '' THEN total_price ELSE 0 END), 0) value_at_risk,
           SUM(created_at >= (NOW() - INTERVAL 30 DAY) AND phone IS NOT NULL AND phone <> '') recorded_recent,
           MAX(currency) currency,
           COUNT(*) ever
         FROM shopify_abandoned_checkouts
         WHERE company_id = ?`,
        companyId,
      );
      // Recovered = orders actually CREATED from the abandoned-cart flow
      // (source='abandoned_cart') in the last 30 days + their value. This is the
      // agent-credible measure ("orders we made from abandoned carts"), not a
      // cart-row match — cancelled orders excluded.
      const [recRow] = await this.prisma.$queryRawUnsafe<
        Array<{ recovered: bigint; recovered_revenue: unknown }>
      >(
        // Recovered revenue = NET sales of those orders (minus cancelled/returned).
        `SELECT COUNT(*) recovered, COALESCE(SUM(COALESCE((SELECT ${netOrderSql('mo')} FROM shopify_orders mo WHERE mo.company_id = poh.company_id AND mo.shopify_order_gid COLLATE utf8mb4_general_ci = poh.order_gid COLLATE utf8mb4_general_ci LIMIT 1), poh.order_total)), 0) recovered_revenue
           FROM pending_order_hashes poh
          WHERE poh.company_id = ? AND poh.status = 'created' AND poh.source = 'abandoned_cart'
            AND poh.cancelled_at IS NULL AND poh.created_at >= (NOW() - INTERVAL 30 DAY)`,
        companyId,
      );
      if (cartRow) {
        agg = {
          pending: cartRow.pending,
          value_at_risk: cartRow.value_at_risk,
          recorded_recent: cartRow.recorded_recent,
          recovered: recRow?.recovered ?? 0n,
          recovered_revenue: recRow?.recovered_revenue ?? 0,
          currency: cartRow.currency,
          ever: cartRow.ever,
        };
      }
    } catch (e) {
      this.logger.warn(
        `abandonedStats failed (company ${companyId}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }

    const recordedRecent = Number(agg.recorded_recent);
    const recovered = Number(agg.recovered);
    // Read-only: never mint a key from a stats read (ensureShopifyWebhookKey
    // creates one as a side effect) — just surface it if it already exists.
    const company = await this.prisma.company
      .findUnique({
        where: { id: companyId },
        select: { shopify_webhook_key: true },
      })
      .catch(() => null);
    const webhookKey = company?.shopify_webhook_key ?? '';
    return {
      pending: Number(agg.pending),
      valueAtRisk: Math.round(Number(agg.value_at_risk) * 100) / 100,
      recordedRecent,
      recovered,
      recoveredRevenue: Math.round(Number(agg.recovered_revenue) * 100) / 100,
      recoveryRate:
        recordedRecent > 0 ? Math.round((recovered / recordedRecent) * 100) : 0,
      currency: agg.currency ?? null,
      everRecorded: Number(agg.ever),
      webhookPath: webhookKey ? `/webhooks/shopify/${webhookKey}` : '',
    };
  }

  /** Normalized phone + lowercased email sets of every order created TODAY.
   *  Fail-open (empty sets) if Shopify is unreachable or PII-blocked. */
  private async ordersTodayIndex(
    companyId: number,
  ): Promise<{ phones: Set<string>; emails: Set<string> }> {
    const phones = new Set<string>();
    const emails = new Set<string>();
    let api: Awaited<ReturnType<typeof this.requireAdminApi>>;
    try {
      api = await this.requireAdminApi(companyId);
    } catch {
      return { phones, emails };
    }
    // Tenant-timezone "today" so a PKT store's early-morning orders aren't
    // dropped by a UTC boundary (matches the app-wide timezone fix).
    const dayStart = await this.tenantDayStartUtc(companyId);
    const q = `created_at:>=${dayStart.toISOString()}`;
    type Node = {
      email?: string | null;
      phone?: string | null;
      customer?: { phone?: string | null; email?: string | null } | null;
    };
    type Res = {
      data?: { orders?: { edges: Array<{ node: Node }> } };
      errors?: Array<{ message: string }>;
    };
    const query = `query($q: String) {
      orders(first: 250, query: $q) {
        edges { node { email phone customer { phone email } } }
      }
    }`;
    try {
      const res = await this.shopifyGraphql<Res>(
        api.shopDomain,
        api.apiVersion,
        api.token,
        query,
        { q },
      );
      for (const edge of res?.data?.orders?.edges ?? []) {
        const n = edge.node;
        for (const raw of [n.phone, n.customer?.phone]) {
          const p = raw ? this.normalizePhone(raw) : '';
          if (p) phones.add(p);
        }
        for (const raw of [n.email, n.customer?.email]) {
          const e = (raw ?? '').trim().toLowerCase();
          if (e) emails.add(e);
        }
      }
    } catch (err) {
      this.logger.warn(
        `ordersTodayIndex failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
    return { phones, emails };
  }

  /** Agent handled an abandoned checkout (created an order) → drop it off the
   *  dashboard. Tenant-scoped, best-effort. */
  async dismissAbandonedCheckout(
    companyId: number,
    id: number,
  ): Promise<{ dismissed: boolean }> {
    const res = await this.prisma.shopifyAbandonedCheckout.updateMany({
      where: { id, company_id: companyId, status: 'pending' },
      data: { status: 'converted' },
    });
    return { dismissed: res.count > 0 };
  }

  // ── Orders dashboard (agent + ad attribution) ─────────────────────────
  /**
   * List app-created Shopify orders for the tenant with the requested columns
   * (order no., date, items, customer, city, email). Attribution is LOCAL
   * (shopify_order_messages ↔ conversation ↔ contact, agent via the confirmation
   * message user_id / idempotency creator); order DETAIL (no./date/items/city)
   * is not stored and is batch-hydrated from Shopify (cached per order, PII
   * fields drop out on stores without Protected Customer Data approval).
   *
   *  scope='agent' — orders with a known creating agent.
   *  scope='ad'    — orders whose conversation came from a Meta ad/post.
   */
  async listCreatedOrders(
    companyId: number,
    opts: {
      scope: 'agent' | 'ad';
      from: Date;
      to: Date;
      page?: number;
      pageSize?: number;
      search?: string;
      /** Agents see only orders they created (no colleague money / PII). */
      onlyUserId?: number;
    },
  ): Promise<OrderReportResult> {
    const adOnly = opts.scope === 'ad';
    const onlyUser = opts.onlyUserId && opts.onlyUserId > 0 ? opts.onlyUserId : null;
    const page = Math.max(1, Math.floor(opts.page ?? 1));
    const pageSize = Math.min(200, Math.max(1, Math.floor(opts.pageSize ?? 50)));
    const offset = (page - 1) * pageSize;
    const search = (opts.search ?? '').trim();
    // Escaped LIKE (a "_" used to match any char); order # without "#";
    // phone on the last 10 digits (0300… / +92300… / 92300…).
    const sq = classifySearch(search);
    const like = likeContains(search);
    const orderLike = likeContains(sq.orderNo ?? search);
    const phoneLike = likeContains(sq.kind === 'phone' && sq.phoneTail ? sq.phoneTail : search);
    const dec = (v: unknown): number =>
      v == null ? 0 : Number((v as { toString(): string }).toString());

    // Two authoritative sources:
    //  agent → pending_order_hashes (the row written the instant an agent
    //          submits the Create-order modal; catches orders that never got a
    //          confirmation message, which the old som-based query missed).
    //  ad    → shopify_order_messages of conversations that came from a Meta ad.
    // ORDER BY column is the real column (not an alias) for portability.
    let selectCols: string;
    let fromWhere: string;
    let baseParams: unknown[];
    let orderCol: string;
    if (!adOnly) {
      selectCols = `poh.order_gid AS orderGid,
        poh.created_at AS localCreatedAt,
        COALESCE(som.status, '') AS localStatus,
        ct.name AS customerName,
        ct.email AS contactEmail,
        u.name AS agentName,
        NULL AS adHeadline,
        NULL AS adSourceType,
        poh.order_total AS storedTotal,
        poh.order_currency AS storedCurrency,
        poh.cancelled_at AS cancelledAt,
        poh.cancel_reason AS cancelReason`;
      // poh.conversation_id isn't set by the create path, so the customer/contact
      // is resolved via the confirmation message's conversation (som) when one
      // exists. Orders with no confirmation message (~the ones the old report
      // missed entirely) have no local contact link → name falls back to the
      // Shopify-hydrated email in the UI.
      // Dedupe shopify_order_messages to ONE row per order. An order can have
      // several confirmation-message rows (resends, the No-response tag, a
      // confirm→cancel→confirm flip) — a plain LEFT JOIN then multiplied the poh
      // row into N identical list rows AND inflated COUNT(*) + the by-agent
      // orders/value summary (all aggregate over this join). Collapse to the
      // order's single conversation + its latest message status. No new params.
      fromWhere = `FROM pending_order_hashes poh
        JOIN users u ON u.id = poh.created_by_user_id AND u.company_id = ?
        LEFT JOIN (
          SELECT company_id, shopify_order_gid,
                 MAX(conversation_id) AS conversation_id,
                 SUBSTRING_INDEX(GROUP_CONCAT(status ORDER BY id DESC), ',', 1) AS status
          FROM shopify_order_messages
          GROUP BY company_id, shopify_order_gid
        ) som
          ON som.company_id = poh.company_id AND som.shopify_order_gid = poh.order_gid
        LEFT JOIN conversations c ON c.id = som.conversation_id
        LEFT JOIN contacts ct ON ct.id = c.contact_id
        WHERE poh.company_id = ?
          AND poh.status = 'created'
          AND poh.created_by_user_id IS NOT NULL
          AND poh.order_gid IS NOT NULL
          AND poh.created_at >= ? AND poh.created_at <= ?
          ${onlyUser ? 'AND poh.created_by_user_id = ?' : ''}
          ${search ? 'AND (ct.name LIKE ? OR ct.email LIKE ? OR poh.order_name LIKE ? OR ct.phone LIKE ?)' : ''}`;
      baseParams = [
        companyId,
        companyId,
        opts.from,
        opts.to,
        ...(onlyUser ? [onlyUser] : []),
        ...(search ? [like, like, orderLike, phoneLike] : []),
      ];
      orderCol = 'poh.created_at';
    } else {
      selectCols = `som.shopify_order_gid AS orderGid,
        som.created_at AS localCreatedAt,
        som.status AS localStatus,
        ct.name AS customerName,
        ct.email AS contactEmail,
        u.name AS agentName,
        JSON_UNQUOTE(JSON_EXTRACT(c.referral, '$.headline')) AS adHeadline,
        JSON_UNQUOTE(JSON_EXTRACT(c.referral, '$.source_type')) AS adSourceType,
        poh.order_total AS storedTotal,
        poh.order_currency AS storedCurrency,
        poh.cancelled_at AS cancelledAt,
        poh.cancel_reason AS cancelReason`;
      fromWhere = `FROM shopify_order_messages som
        JOIN messages m ON m.id = som.message_id
        JOIN conversations c ON c.id = som.conversation_id
        JOIN contacts ct ON ct.id = c.contact_id
        LEFT JOIN pending_order_hashes poh
          ON poh.company_id = som.company_id AND poh.order_gid = som.shopify_order_gid
        LEFT JOIN shopify_orders sord
          ON sord.company_id = som.company_id AND sord.shopify_order_gid = som.shopify_order_gid
        LEFT JOIN users u ON u.id = COALESCE(m.user_id, poh.created_by_user_id)
        WHERE som.company_id = ?
          AND c.referral_source_id IS NOT NULL
          AND som.created_at >= ? AND som.created_at <= ?
          ${onlyUser ? 'AND COALESCE(m.user_id, poh.created_by_user_id) = ?' : ''}
          ${search ? 'AND (ct.name LIKE ? OR ct.email LIKE ? OR COALESCE(poh.order_name, sord.order_name) LIKE ? OR ct.phone LIKE ?)' : ''}`;
      // (Search matches the order # (poh, LEFT JOINed) + phone, not the GID.
      // A JS "//" comment used to sit INSIDE this SQL string.)
      baseParams = [
        companyId,
        opts.from,
        opts.to,
        ...(onlyUser ? [onlyUser] : []),
        ...(search ? [like, like, orderLike, phoneLike] : []),
      ];
      orderCol = 'som.created_at';
    }

    type BaseRow = {
      orderGid: string;
      localCreatedAt: Date;
      localStatus: string;
      customerName: string | null;
      contactEmail: string | null;
      agentName: string | null;
      adHeadline: string | null;
      adSourceType: string | null;
      storedTotal: unknown;
      storedCurrency: string | null;
      cancelledAt: Date | null;
      cancelReason: string | null;
    };

    // Cancelled/voided orders stay in the LIST (and in the pagination count) as
    // a record, but must not inflate the order/value SUMMARY — so the aggregates
    // below run over the same predicate plus `cancelled_at IS NULL`. In the ad
    // scope poh is LEFT JOINed, where a NULL poh also satisfies IS NULL (an
    // order we never tracked isn't cancelled) — which is what we want.
    const summaryWhere = `${fromWhere} AND poh.cancelled_at IS NULL`;

    // Count (accurate — every base row is one order), the page, and the summary
    // in parallel. byAgent/value summary only for the agent scope.
    const [countRows, rows, summaryRows] = await Promise.all([
      this.prisma.$queryRawUnsafe<Array<{ c: bigint }>>(
        `SELECT COUNT(*) c ${fromWhere}`,
        ...baseParams,
      ),
      this.prisma.$queryRawUnsafe<BaseRow[]>(
        // pageSize/offset are clamped integers (Math.floor + bounds above), so
        // inlining them is injection-safe and sidesteps the MySQL prepared-
        // statement quirk with bound LIMIT/OFFSET placeholders.
        `SELECT ${selectCols} ${fromWhere} ORDER BY ${orderCol} DESC LIMIT ${pageSize} OFFSET ${offset}`,
        ...baseParams,
      ),
      !adOnly
        ? this.prisma.$queryRawUnsafe<
            Array<{ name: string; orders: bigint; value: unknown; currency: string | null }>
          >(
            // value = NET sales of these orders (mirror; creation total as fallback).
            `SELECT u.name name, COUNT(*) orders,
                    COALESCE(SUM(COALESCE((SELECT ${netOrderSql('mo')} FROM shopify_orders mo WHERE mo.company_id = poh.company_id AND mo.shopify_order_gid COLLATE utf8mb4_general_ci = poh.order_gid COLLATE utf8mb4_general_ci LIMIT 1), poh.order_total)), 0) value,
                    MAX(poh.order_currency) currency
             ${summaryWhere}
             GROUP BY u.id, u.name
             ORDER BY orders DESC`,
            ...baseParams,
          )
        : this.prisma.$queryRawUnsafe<
            Array<{ value: unknown; currency: string | null }>
          >(
            // Ad orders usually have no poh row (the shopper ordered on the store),
            // so the value comes from the mirror row already joined as sord.
            `SELECT COALESCE(SUM(CASE WHEN sord.id IS NULL THEN poh.order_total ELSE ${netOrderSql('sord')} END), 0) value, MAX(COALESCE(sord.currency, poh.order_currency)) currency ${summaryWhere}`,
            ...baseParams,
          ),
    ]);

    const total = Number(countRows[0]?.c ?? 0);

    const detail = await this.hydrateOrderDetail(
      companyId,
      rows.map((r) => r.orderGid),
    );

    // Resolve each order's CodesApp shipment status so a cancelled order that
    // was actually a RETURN (RTO: shipped, then came back) reads "Returned"
    // rather than "Cancelled". Additive, scoped to this page's orders.
    const pageGids = rows.map((r) => r.orderGid);
    const ships = pageGids.length
      ? await this.prisma.shipment.findMany({
          where: { company_id: companyId, shopify_order_gid: { in: pageGids } },
          select: { shopify_order_gid: true, status: true, received_at: true },
        })
      : [];
    const shipStatusByGid = new Map(ships.map((s) => [s.shopify_order_gid, s.status]));
    const shipByGid = new Map(ships.map((s) => [s.shopify_order_gid, s]));

    const outRows: OrderReportRow[] = rows.map((r) => {
      const d = detail.get(r.orderGid);
      const shipStatus = shipStatusByGid.get(r.orderGid) ?? '';
      // Received returns read status 'cancelled' after the Shopify cancel mirrors
      // back — isReturned() also counts received_at (shared RTO definition).
      const returned =
        !!r.cancelledAt &&
        (isReturned(shipByGid.get(r.orderGid)) || ['attempted', 'address_issue'].includes(shipStatus));
      const numericId = r.orderGid.split('/').pop();
      const stored = r.storedTotal == null ? null : dec(r.storedTotal);
      return {
        orderGid: r.orderGid,
        adminUrl: detail.shopDomain
          ? `https://${detail.shopDomain}/admin/orders/${numericId}`
          : null,
        orderNo: d?.name ?? null,
        dateCreated: d?.createdAt ?? r.localCreatedAt.toISOString(),
        items: d?.items ?? [],
        city: d?.city ?? null,
        customerName: r.customerName,
        contactEmail: r.contactEmail || d?.email || null,
        agentName: r.agentName,
        adHeadline: r.adHeadline,
        adSourceType: r.adSourceType,
        localStatus: r.localStatus,
        // Prefer the real Shopify total (accurate for all history); fall back to
        // the value we captured at creation time for orders Shopify won't return.
        orderValue: d?.total ?? stored,
        currency: d?.currency ?? r.storedCurrency,
        financialStatus: d?.financialStatus ?? null,
        fulfillmentStatus: d?.fulfillmentStatus ?? null,
        tracking: d?.tracking ?? [],
        cancelledAt: r.cancelledAt ? new Date(r.cancelledAt).toISOString() : null,
        cancelReason: r.cancelReason,
        returned,
      };
    });

    let byAgent: Array<{ name: string; orders: number; value: number }> = [];
    let totalValue = 0;
    let summaryCurrency: string | null = null;
    if (!adOnly) {
      const agg = summaryRows as Array<{
        name: string;
        orders: bigint;
        value: unknown;
        currency: string | null;
      }>;
      byAgent = agg.map((a) => ({
        name: a.name,
        orders: Number(a.orders),
        value: dec(a.value),
      }));
      totalValue = byAgent.reduce((s, a) => s + a.value, 0);
      summaryCurrency = agg.find((a) => a.currency)?.currency ?? null;
    } else {
      const s = (summaryRows as Array<{ value: unknown; currency: string | null }>)[0];
      totalValue = dec(s?.value);
      summaryCurrency = s?.currency ?? null;
    }

    return {
      rows: outRows,
      total,
      page,
      pageSize,
      summary: {
        totalOrders: total,
        totalValue: Math.round(totalValue * 100) / 100,
        currency: summaryCurrency,
        byAgent,
      },
    };
  }

  /** Batch-fetch Shopify order detail by GID (name/date/items/city/email +
   *  value/payment+fulfillment status/tracking), cached per order (5m). PII
   *  fields (email/city) drop out on Basic plans. Returns a map + the shop
   *  domain (for admin links); empty on any failure. */
  private async hydrateOrderDetail(
    companyId: number,
    gids: string[],
  ): Promise<Map<string, OrderHydratedDetail> & { shopDomain?: string }> {
    type Detail = OrderHydratedDetail;
    const out = new Map<string, Detail>() as Map<string, Detail> & {
      shopDomain?: string;
    };
    const unique = Array.from(new Set(gids.filter(Boolean)));
    if (!unique.length) return out;

    let api: Awaited<ReturnType<typeof this.requireAdminApi>>;
    try {
      api = await this.requireAdminApi(companyId);
    } catch {
      return out;
    }
    out.shopDomain = api.shopDomain;

    // Serve cache hits; collect misses to fetch.
    const misses: string[] = [];
    for (const gid of unique) {
      const cached = this.cache.get<Detail>(`shopify-order:${companyId}:${gid}`);
      if (cached) out.set(gid, cached);
      else misses.push(gid);
    }
    if (!misses.length) return out;

    type Node = {
      id: string;
      name?: string;
      createdAt?: string | null;
      email?: string | null;
      shippingAddress?: { city?: string | null } | null;
      lineItems?: {
        edges: Array<{
          node: {
            title?: string | null;
            quantity?: number;
            currentQuantity?: number;
            variantTitle?: string | null;
            image?: { url?: string | null } | null;
            product?: { title?: string | null } | null;
          };
        }>;
      };
      totalPriceSet?: {
        shopMoney?: { amount?: string | null; currencyCode?: string | null };
      } | null;
      displayFinancialStatus?: string | null;
      displayFulfillmentStatus?: string | null;
      fulfillments?: Array<{
        trackingInfo?: Array<{
          number?: string | null;
          url?: string | null;
          company?: string | null;
        }> | null;
      }> | null;
    };
    type Res = {
      data?: { nodes?: Array<Node | null> };
      errors?: Array<{ message: string }>;
    };
    // Value + status + tracking are NOT PII-gated, so they're in both variants.
    const buildQuery = (withPii: boolean) => `query($ids: [ID!]!) {
      nodes(ids: $ids) {
        ... on Order {
          id
          name
          createdAt
          displayFinancialStatus
          displayFulfillmentStatus
          totalPriceSet { shopMoney { amount currencyCode } }
          fulfillments(first: 10) { trackingInfo { number url company } }
          ${withPii ? 'email shippingAddress { city }' : ''}
          lineItems(first: 20) {
            edges {
              node {
                title
                quantity
                currentQuantity
                variantTitle
                image { url }
                product { title }
              }
            }
          }
        }
      }
    }`;
    const isPiiError = (res: Res | undefined) =>
      !!res?.errors?.some((e) =>
        /customer object|personally identifiable|protected customer|not approved to access/i.test(
          e.message ?? '',
        ),
      );

    // Chunk to stay well within Shopify's node-fetch limits.
    for (let i = 0; i < misses.length; i += 100) {
      const chunk = misses.slice(i, i + 100);
      try {
        let res = await this.shopifyGraphql<Res>(
          api.shopDomain,
          api.apiVersion,
          api.token,
          buildQuery(true),
          { ids: chunk },
        );
        if (!res?.data?.nodes && isPiiError(res)) {
          res = await this.shopifyGraphql<Res>(
            api.shopDomain,
            api.apiVersion,
            api.token,
            buildQuery(false),
            { ids: chunk },
          );
        }
        for (const node of res?.data?.nodes ?? []) {
          if (!node?.id) continue;
          const amt = node.totalPriceSet?.shopMoney?.amount;
          const tracking: OrderTracking[] = [];
          for (const f of node.fulfillments ?? []) {
            for (const t of f?.trackingInfo ?? []) {
              if (t?.number || t?.url) {
                tracking.push({
                  number: t.number ?? null,
                  url: t.url ?? null,
                  company: t.company ?? null,
                });
              }
            }
          }
          const detail: Detail = {
            name: node.name ?? '',
            createdAt: node.createdAt ?? null,
            email: node.email ?? null,
            city: node.shippingAddress?.city ?? null,
            items: (node.lineItems?.edges ?? [])
              .map((e) => ({
                title: e.node.title ?? '',
                // currentQuantity (post order-edit/refund), dropping removed lines.
                quantity: Number(e.node.currentQuantity ?? e.node.quantity ?? 0),
                variantTitle:
                  e.node.variantTitle && e.node.variantTitle !== 'Default Title'
                    ? e.node.variantTitle
                    : null,
                productTitle: e.node.product?.title ?? null,
                image: e.node.image?.url ?? null,
              }))
              .filter((it) => it.title && it.quantity > 0),
            total: amt != null && amt !== '' ? Number(amt) : null,
            currency: node.totalPriceSet?.shopMoney?.currencyCode ?? null,
            financialStatus: node.displayFinancialStatus ?? null,
            fulfillmentStatus: node.displayFulfillmentStatus ?? null,
            tracking,
          };
          out.set(node.id, detail);
          this.cache.set(`shopify-order:${companyId}:${node.id}`, detail, 300);
        }
      } catch (err) {
        this.logger.warn(
          `hydrateOrderDetail chunk failed (company ${companyId}): ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
    return out;
  }

  /**
   * Shared proactive-notification send: resolves the contact/conversation and
   * sends the configured approved template. A null templateId = dark no-op
   * (the feature gate was already checked at enqueue). Reuses the order
   * template-send path; templates send outside the 24h window.
   */
  private async sendProactiveTemplate(
    companyId: number,
    order: ShopifyOrderPayload,
    templateId: number | null,
    varMap: Record<string, string>,
    label: string,
  ): Promise<void> {
    if (!templateId) {
      this.logger.log(
        `Shopify ${label} send skipped for company ${companyId} (no template configured)`,
      );
      return;
    }

    const phone = this.orderPhone(order);
    if (!phone) {
      this.logger.warn(
        `Shopify ${label} ${order.name ?? order.id} (company ${companyId}) has no customer phone — skipped`,
      );
      return;
    }

    const variables: Record<string, string> = {};
    for (const [slot, fieldKey] of Object.entries(varMap)) {
      variables[slot] = this.cleanTemplateParam(
        this.extractOrderValue(order, fieldKey),
      );
    }

    // `tracking_page_url` was offered for these messages but always sent empty.
    const pageSlots = Object.entries(varMap).filter(([, k]) => k === 'tracking_page_url');
    if (pageSlots.length && label !== 'abandoned_cart' && order.id != null) {
      const id = String(order.id);
      const gid = order.admin_graphql_api_id ?? (id.includes('://') ? id : `gid://shopify/Order/${id}`);
      const page = await this.trackingLinks.build(companyId, gid).catch(() => '');
      if (page) for (const [slot] of pageSlots) variables[slot] = page;
    }

    // Get-or-create contact + conversation (mirrors processOrderSend).
    const name =
      [order.customer?.first_name, order.customer?.last_name]
        .filter(Boolean)
        .join(' ') || phone;
    const email = order.email || order.customer?.email || null;
    let contact = await this.prisma.contact.findFirst({
      // Contacts 360: match legacy '+E.164' rows too (no duplicate contact).
      where: { company_id: companyId, phone: { in: phoneVariants(phone) }, deleted_at: null },
      orderBy: [{ last_message_at: 'desc' }, { id: 'asc' }],
    });
    if (!contact) {
      contact = await this.prisma.contact.create({
        data: {
          company_id: companyId,
          name,
          phone,
          email,
          last_message_at: new Date(),
        },
      });
      await this.metering.incrementContacts(companyId);
    } else if (email && !contact.email) {
      contact = await this.prisma.contact.update({
        where: { id: contact.id },
        data: { email },
      });
    }

    let convo = await this.prisma.conversation.findFirst({
      where: { company_id: companyId, contact_id: contact.id, channel: 'whatsapp', deleted_at: null },
      orderBy: { id: 'desc' },
    });
    if (!convo) {
      convo = await this.prisma.conversation.create({
        data: {
          company_id: companyId,
          contact_id: contact.id,
          status: 'open',
          window_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
    }

    // Templates send regardless of the 24h window.
    const message = (await this.inbox.sendMessage(companyId, convo.id, {
      type: SendMessageType.template,
      templateId,
      variables,
    })) as { id: number };

    this.logger.log(
      `Shopify ${label} ${order.name ?? order.id}: notification sent (company ${companyId}, msg ${message.id})`,
    );
  }

  /** Resolve { token, shopDomain, apiVersion } for an order-message row. */
  private async resolveShopifyApi(
    companyId: number,
    rowShopDomain: string,
    cfg: { shop_domain: string | null; api_version: string | null } | null,
    storeId?: number | null,
  ): Promise<{ token: string; shopDomain: string; apiVersion: string } | null> {
    // Multi-Store: prefer the stamped/selected store (else the primary). Falls
    // back to the legacy single-store columns when no store row exists yet.
    const store = await this.resolvePrimaryOrSelectedStore(companyId, storeId);
    if (store) {
      try {
        const token = await this.shopifyToken.resolveStoreToken(store);
        const shopDomain = this.normalizeShopDomain(
          rowShopDomain || store.shop_domain,
        );
        if (!shopDomain) return null;
        return {
          token,
          shopDomain,
          apiVersion: this.normalizeApiVersion(store.api_version),
        };
      } catch (e) {
        this.logger.error(
          `Cannot obtain Shopify Admin token for store ${store.id} (company ${companyId}): ${
            e instanceof Error ? e.message : String(e)
          }`,
        );
        return null;
      }
    }
    if (storeId) {
      this.logger.warn(
        `Cannot tag Shopify order (company ${companyId}): store ${storeId} not found`,
      );
      return null;
    }
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { shopify_admin_token_encrypted: true },
    });
    if (!company?.shopify_admin_token_encrypted) {
      this.logger.warn(
        `Cannot tag Shopify order (company ${companyId}): no Admin API token configured`,
      );
      return null;
    }
    let token: string;
    try {
      token = this.encryption.decrypt(company.shopify_admin_token_encrypted);
    } catch {
      this.logger.error(
        `Cannot decrypt Shopify Admin token for company ${companyId}`,
      );
      return null;
    }
    const shopDomain = (rowShopDomain || cfg?.shop_domain || '')
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '')
      .trim();
    if (!shopDomain) {
      this.logger.warn(
        `Cannot tag Shopify order (company ${companyId}): no store domain (set it in Settings → Shopify)`,
      );
      return null;
    }
    const apiVersion =
      cfg?.api_version && SHOPIFY_API_VERSIONS.includes(cfg.api_version)
        ? cfg.api_version
        : DEFAULT_SHOPIFY_API_VERSION;
    return { token, shopDomain, apiVersion };
  }

  /**
   * Add/remove ONLY our own tags on a Shopify order (never touches tags the
   * merchant uses for other things). Runs the remove and the add as TWO
   * SEPARATE requests (remove first), each declaring only the one variable it
   * uses. The old single combined mutation (a) declared an unused `$rem`/`$add`
   * variable when one side was empty — Shopify rejects an unused-variable
   * mutation, so add-only calls (pending tag, ⚠ NO WhatsApp) silently failed —
   * and (b) didn't reliably remove on the same order in one request, so the
   * confirm↔cancel flip left the old tag behind.
   */
  private async shopifyTagMutate(
    api: { token: string; shopDomain: string; apiVersion: string },
    orderGid: string,
    addTags: string[],
    removeTags: string[],
  ): Promise<{ removeOk: boolean; addOk: boolean }> {
    const add = addTags.filter(Boolean);
    const rem = removeTags.filter(Boolean);
    let removeOk = true;
    let addOk = true;
    if (rem.length) {
      removeOk = await this.runTagOp(api, 'tagsRemove', orderGid, rem);
      if (!removeOk) {
        this.logger.warn(
          `Shopify tagsRemove did not complete for ${orderGid} — tags ${JSON.stringify(rem)} may remain; proceeding with add`,
        );
      }
    }
    if (add.length) {
      addOk = await this.runTagOp(api, 'tagsAdd', orderGid, add);
    }
    return { removeOk, addOk };
  }

  private async runTagOp(
    api: { token: string; shopDomain: string; apiVersion: string },
    op: 'tagsAdd' | 'tagsRemove',
    orderGid: string,
    tags: string[],
  ): Promise<boolean> {
    const query = `mutation($id: ID!, $tags: [String!]!) {
      ${op}(id: $id, tags: $tags) { userErrors { message } }
    }`;
    try {
      const res = await this.shopifyGraphql<{
        data?: Record<string, { userErrors?: Array<{ message: string }> }>;
        errors?: Array<{ message: string }>;
      }>(api.shopDomain, api.apiVersion, api.token, query, {
        id: orderGid,
        tags,
      });
      const ue = res?.data?.[op]?.userErrors ?? [];
      if (res?.errors?.length || ue.length) {
        this.logger.warn(
          `Shopify ${op} errors for ${orderGid} tags=${JSON.stringify(tags)}: ${JSON.stringify(
            res.errors ?? ue,
          )}`,
        );
        return false;
      }
      return true;
    } catch (err) {
      this.logger.warn(
        `Shopify ${op} failed for ${orderGid} tags=${JSON.stringify(tags)}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return false;
    }
  }

  private ourTags(
    cfg: { confirm_tag: string; cancel_tag: string; pending_tag: string | null } | null,
  ) {
    return {
      confirm: cfg?.confirm_tag || 'confirmed',
      cancel: cfg?.cancel_tag || 'cancelled',
      pending: cfg?.pending_tag || 'confirmation pending',
    };
  }

  /**
   * Agent manually confirms an order the customer never answered (or that has
   * no WhatsApp). Sets the `manual_confirmed_at` override on the mirror, flips
   * any confirmation-message row to 'confirmed', and applies the merchant's
   * confirm tag in Shopify (removing pending/cancel) — exactly the same tag end
   * state a customer's own Confirm tap produces. Tagging is best-effort (never
   * blocks the manual confirm if the Admin API is unavailable).
   */
  /**
   * Log that an agent contacted a customer (a call / follow-up that isn't a
   * WhatsApp message) — the manual half of the Agent Performance "contacts"
   * metric. Best-effort; returns ok even if the write is a no-op.
   */
  async logContact(
    companyId: number,
    userId: number,
    opts: { orderGid?: string | null; orderName?: string | null; contactId?: number | null },
  ): Promise<{ ok: true }> {
    await this.agentActivity.record(companyId, userId, 'contact_logged', opts);
    return { ok: true };
  }

  async markOrderConfirmed(
    companyId: number,
    orderGid: string,
    userId?: number,
  ): Promise<{ ok: true }> {
    const order = await this.prisma.shopifyOrder.findUnique({
      where: {
        company_id_shopify_order_gid: {
          company_id: companyId,
          shopify_order_gid: orderGid,
        },
      },
      select: { id: true, order_name: true, shopify_store_id: true, manual_confirmed_at: true },
    });
    if (!order) throw new NotFoundException('Order not found.');

    // Attribute the manual confirm to the agent (Agent Performance report +
    // commission ledger). Automatic confirms (webhook/prepaid) call this without
    // a userId → not logged. Re-confirming an already-confirmed order is not a
    // second confirmation (re-clicks used to inflate the count).
    // The commission ledger follows the SAME rule — clicking Confirm on an
    // order that was already (auto-)confirmed used to earn confirm commission.
    if (!order.manual_confirmed_at) {
      void this.agentActivity.record(companyId, userId, 'order_confirmed', {
        orderGid,
        orderName: order.order_name,
      });
      void this.attribution.record(companyId, userId, 'confirmed', { gid: orderGid, name: order.order_name });
    }

    await this.prisma.shopifyOrder.update({
      where: {
        company_id_shopify_order_gid: {
          company_id: companyId,
          shopify_order_gid: orderGid,
        },
      },
      // Confirming supersedes a prior "no response" (auto-clear the marker).
      // The FIRST confirm time is kept — overwriting it moved the order's
      // commission month on every re-click.
      data: {
        ...(order.manual_confirmed_at ? {} : { manual_confirmed_at: new Date() }),
        no_response_at: null,
      },
    });

    // Move any confirmation-template row(s) for this order to 'confirmed' so the
    // per-order status reads consistently everywhere.
    await this.prisma.shopifyOrderMessage
      .updateMany({
        where: {
          company_id: companyId,
          shopify_order_gid: orderGid,
          status: { not: 'confirmed' },
        },
        data: { status: 'confirmed' },
      })
      .catch(() => undefined);

    // Apply the confirm tag provider-side (best-effort). Woo → order note (+
    // auto-clear n/a). Also strip a prior "❌ NO RESPONSE" on Shopify.
    if (WooCommerceService.isWooGid(orderGid)) {
      await this.woo.applyOrderTag(
        companyId,
        orderGid,
        'confirm',
        order.shopify_store_id ?? undefined,
      );
      return { ok: true };
    }
    try {
      const cfg = await this.prisma.shopifyOrderConfig.findUnique({
        where: { company_id: companyId },
      });
      // Multi-Store: tag on THIS order's own store, not the primary.
      const api = await this.resolveShopifyApi(companyId, '', cfg, order.shopify_store_id ?? undefined);
      if (api) {
        const tags = this.ourTags(cfg);
        await this.shopifyTagMutate(
          api,
          orderGid,
          [tags.confirm],
          [tags.pending, tags.cancel, NO_RESPONSE_TAG],
        );
      }
    } catch (err) {
      this.logger.warn(
        `markOrderConfirmed: tag apply failed for ${orderGid} (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
    return { ok: true };
  }

  /**
   * Agent called an Awaiting / No-WhatsApp customer who didn't answer → mark the
   * order "no response". Stamps `no_response_at`, flips any still-open
   * confirmation row to 'no_response', and applies the hardcoded "❌ NO RESPONSE"
   * Shopify tag (removing the pending tag; leaving confirm/cancel/no-whatsapp
   * alone). Auto-cleared later by a confirm/cancel. Tagging is best-effort.
   */
  async markOrderNoResponse(
    companyId: number,
    orderGid: string,
  ): Promise<{ ok: true }> {
    const order = await this.prisma.shopifyOrder.findUnique({
      where: {
        company_id_shopify_order_gid: {
          company_id: companyId,
          shopify_order_gid: orderGid,
        },
      },
      select: { id: true, shopify_store_id: true },
    });
    if (!order) throw new NotFoundException('Order not found.');

    await this.prisma.shopifyOrder.update({
      where: {
        company_id_shopify_order_gid: {
          company_id: companyId,
          shopify_order_gid: orderGid,
        },
      },
      data: { no_response_at: new Date() },
    });

    // Reflect it on any open confirmation row (pending/undeliverable) so the
    // per-order status reads consistently; never overwrite a confirmed/cancelled.
    await this.prisma.shopifyOrderMessage
      .updateMany({
        where: {
          company_id: companyId,
          shopify_order_gid: orderGid,
          status: { in: ['pending', 'undeliverable'] },
        },
        data: { status: 'no_response' },
      })
      .catch(() => undefined);

    // Apply the "❌ NO RESPONSE" marker provider-side (best-effort). Woo → note.
    if (WooCommerceService.isWooGid(orderGid)) {
      await this.woo.applyOrderTag(
        companyId,
        orderGid,
        'noresponse',
        order.shopify_store_id ?? undefined,
      );
      return { ok: true };
    }
    try {
      const cfg = await this.prisma.shopifyOrderConfig.findUnique({
        where: { company_id: companyId },
      });
      // Multi-Store: tag on THIS order's own store, not the primary.
      const api = await this.resolveShopifyApi(companyId, '', cfg, order.shopify_store_id ?? undefined);
      if (api) {
        const tags = this.ourTags(cfg);
        await this.shopifyTagMutate(
          api,
          orderGid,
          [NO_RESPONSE_TAG],
          [tags.pending],
        );
      }
    } catch (err) {
      this.logger.warn(
        `markOrderNoResponse: tag apply failed for ${orderGid} (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
    return { ok: true };
  }

  /**
   * Apply the merchant's confirm tag in Shopify (remove pending/cancel) and,
   * ONLY IF the tag actually applied, stamp `manual_confirmed_at` + flip any
   * confirmation-message rows to 'confirmed'. Returns whether the tag applied.
   *
   * Unlike `markOrderConfirmed` (a manual override that stamps confirmed even
   * when tagging fails), this is the automatic path: it must be retry-safe, so
   * it does NOT set the idempotency marker unless the tag genuinely landed —
   * a throttled/failed tag leaves the order unconfirmed for the next attempt.
   */
  private async applyConfirmTagAndMark(
    companyId: number,
    orderGid: string,
    api: { token: string; shopDomain: string; apiVersion: string },
    cfg: { confirm_tag: string; cancel_tag: string; pending_tag: string | null } | null,
  ): Promise<boolean> {
    const tags = this.ourTags(cfg);
    const { addOk } = await this.shopifyTagMutate(
      api,
      orderGid,
      [tags.confirm],
      [tags.pending, tags.cancel, NO_RESPONSE_TAG],
    );
    if (!addOk) return false;
    await this.prisma.shopifyOrder
      .update({
        where: {
          company_id_shopify_order_gid: {
            company_id: companyId,
            shopify_order_gid: orderGid,
          },
        },
        data: { manual_confirmed_at: new Date(), no_response_at: null },
      })
      .catch(() => undefined);
    await this.prisma.shopifyOrderMessage
      .updateMany({
        where: {
          company_id: companyId,
          shopify_order_gid: orderGid,
          status: { not: 'confirmed' },
        },
        data: { status: 'confirmed' },
      })
      .catch(() => undefined);
    return true;
  }

  /**
   * A PREPAID (paid) order is confirmed the moment it's paid — CodesApp shows
   * it 'Confirmed' automatically, so the confirm tag must be pushed to Shopify
   * too (COD orders get tagged via an explicit agent/customer confirm; prepaid
   * had no trigger — the bug this fixes). Idempotent via `manual_confirmed_at`
   * so repeated orders/* webhooks for the same order tag it at most once, and
   * best-effort so it never blocks the mirror write. Called per-order from the
   * live orders/* webhook (NOT from bulk import/reconcile, to avoid mass-tagging
   * history).
   */
  private async autoConfirmPaidOrder(
    companyId: number,
    orderGid: string,
    financialStatus: string | null | undefined,
  ): Promise<void> {
    if (!orderGid) return;
    if ((financialStatus ?? '').toLowerCase() !== 'paid') return;
    try {
      const row = await this.prisma.shopifyOrder.findUnique({
        where: {
          company_id_shopify_order_gid: {
            company_id: companyId,
            shopify_order_gid: orderGid,
          },
        },
        select: { manual_confirmed_at: true, cancelled_at: true, shopify_store_id: true },
      });
      // Missing row, already confirmed+tagged, or cancelled → nothing to do.
      if (!row || row.manual_confirmed_at || row.cancelled_at) return;
      const cfg = await this.prisma.shopifyOrderConfig.findUnique({
        where: { company_id: companyId },
      });
      // Multi-Store: tag on THIS order's own store, not the primary.
      const api = await this.resolveShopifyApi(companyId, '', cfg, row.shopify_store_id ?? undefined);
      if (!api) return; // no Admin token — leave unconfirmed for a later retry/backfill
      await this.applyConfirmTagAndMark(companyId, orderGid, api, cfg);
    } catch (err) {
      this.logger.warn(
        `autoConfirmPaidOrder failed for ${orderGid} (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  /**
   * Customer pressed Confirm/Cancel. Idempotent + reversible: always remove
   * the pending tag and the OPPOSITE decision tag, add the chosen one — so a
   * customer can flip confirm↔cancel any number of times. Only our 3 tags
   * are ever touched.
   */
  private async processOrderTag(
    companyId: number,
    orderMessageId: number,
    decision: 'confirm' | 'cancel',
  ): Promise<void> {
    const row = await this.prisma.shopifyOrderMessage.findFirst({
      where: { id: orderMessageId, company_id: companyId },
    });
    if (!row) return;
    const targetStatus = decision === 'confirm' ? 'confirmed' : 'cancelled';
    if (row.status === targetStatus) return; // already in this state

    // WooCommerce order → record the decision provider-side (order note + cancel
    // sets status), then mirror the row status exactly as the Shopify path does.
    if (WooCommerceService.isWooGid(row.shopify_order_gid)) {
      const ok = await this.woo.applyOrderTag(
        companyId,
        row.shopify_order_gid,
        decision,
        row.shopify_store_id ?? undefined,
      );
      if (!ok) return;
      await this.prisma.shopifyOrderMessage.update({
        where: { id: row.id },
        data: { status: targetStatus },
      });
      await this.prisma.shopifyOrder
        .updateMany({
          where: {
            company_id: companyId,
            shopify_order_gid: row.shopify_order_gid,
            no_response_at: { not: null },
          },
          data: { no_response_at: null },
        })
        .catch(() => undefined);
      return;
    }

    const cfg = await this.prisma.shopifyOrderConfig.findUnique({
      where: { company_id: companyId },
    });
    const tags = this.ourTags(cfg);
    const api = await this.resolveShopifyApi(
      companyId,
      row.shop_domain,
      cfg,
      row.shopify_store_id,
    );
    if (!api) return;

    const chosen = decision === 'confirm' ? tags.confirm : tags.cancel;
    const opposite = decision === 'confirm' ? tags.cancel : tags.confirm;
    // A customer reply also supersedes a prior "no response" (auto-clear).
    const { removeOk, addOk } = await this.shopifyTagMutate(
      api,
      row.shopify_order_gid,
      [chosen],
      [tags.pending, opposite, NO_RESPONSE_TAG],
    );
    if (!addOk) return; // chosen tag not applied — don't update DB
    if (!removeOk) {
      this.logger.warn(
        `Shopify order ${row.shopify_order_gid}: old tags [${tags.pending}, ${opposite}] may still be present (remove failed); decision "${chosen}" was applied`,
      );
    }
    await this.prisma.shopifyOrderMessage.update({
      where: { id: row.id },
      data: { status: targetStatus },
    });
    // Clear the order-level no-response marker if the customer has now replied.
    await this.prisma.shopifyOrder
      .updateMany({
        where: {
          company_id: companyId,
          shopify_order_gid: row.shopify_order_gid,
          no_response_at: { not: null },
        },
        data: { no_response_at: null },
      })
      .catch(() => undefined);
    this.logger.log(
      `Shopify order ${row.shopify_order_gid} → "${chosen}" (company ${companyId})`,
    );
  }

  /**
   * Decision window elapsed with no answer → add the pending tag (only if
   * the customer hasn't already confirmed/cancelled). Adds ONLY the pending
   * tag; never removes the merchant's other tags.
   */
  private async processPendingTag(
    companyId: number,
    orderMessageId: number,
  ): Promise<void> {
    const row = await this.prisma.shopifyOrderMessage.findFirst({
      where: { id: orderMessageId, company_id: companyId },
    });
    if (!row || row.status !== 'pending') return; // already answered
    if (WooCommerceService.isWooGid(row.shopify_order_gid)) {
      await this.woo.applyOrderTag(
        companyId,
        row.shopify_order_gid,
        'pending',
        row.shopify_store_id ?? undefined,
      );
      return;
    }
    const cfg = await this.prisma.shopifyOrderConfig.findUnique({
      where: { company_id: companyId },
    });
    const tags = this.ourTags(cfg);
    const api = await this.resolveShopifyApi(
      companyId,
      row.shop_domain,
      cfg,
      row.shopify_store_id,
    );
    if (!api) return;
    const { addOk } = await this.shopifyTagMutate(
      api,
      row.shopify_order_gid,
      [tags.pending],
      [],
    );
    if (addOk) {
      this.logger.log(
        `Shopify order ${row.shopify_order_gid} → "${tags.pending}" (no answer in window, company ${companyId})`,
      );
    }
  }

  /**
   * The order's WhatsApp confirmation was undeliverable (wrong number / not a
   * WhatsApp user). Add the hardcoded "⚠ NO WhatsApp" tag and mark the row
   * 'undeliverable' so the pending-tag job (if it fires later) no-ops. Only
   * adds our tag — never removes the merchant's tags.
   */
  private async processNoWhatsappTag(
    companyId: number,
    orderMessageId: number,
  ): Promise<void> {
    const row = await this.prisma.shopifyOrderMessage.findFirst({
      where: { id: orderMessageId, company_id: companyId },
    });
    if (!row) return;
    if (WooCommerceService.isWooGid(row.shopify_order_gid)) {
      const ok = await this.woo.applyOrderTag(
        companyId,
        row.shopify_order_gid,
        'nowhatsapp',
        row.shopify_store_id ?? undefined,
      );
      if (ok) {
        await this.prisma.shopifyOrderMessage.update({
          where: { id: row.id },
          data: { status: 'undeliverable' },
        });
      }
      return;
    }
    const cfg = await this.prisma.shopifyOrderConfig.findUnique({
      where: { company_id: companyId },
    });
    const api = await this.resolveShopifyApi(
      companyId,
      row.shop_domain,
      cfg,
      row.shopify_store_id,
    );
    if (!api) return;
    const { addOk } = await this.shopifyTagMutate(
      api,
      row.shopify_order_gid,
      [NO_WHATSAPP_TAG],
      [],
    );
    if (addOk) {
      await this.prisma.shopifyOrderMessage.update({
        where: { id: row.id },
        data: { status: 'undeliverable' },
      });
      this.logger.log(
        `Shopify order ${row.shopify_order_gid} → "${NO_WHATSAPP_TAG}" (undeliverable, company ${companyId})`,
      );
    }
  }

  /**
   * Resolve { token, shopDomain, apiVersion } for agent-driven Admin API
   * calls (product search + manual order create). Throws clean 4xx/5xx for
   * the UI instead of returning null (unlike `resolveShopifyApi`, which is
   * for the silent worker path).
   */
  async requireAdminApi(
    companyId: number,
    storeId?: number | null,
  ): Promise<{
    token: string;
    shopDomain: string;
    apiVersion: string;
    storeId: number | null;
  }> {
    // Multi-Store: prefer a shopify_stores row (the selected store, else the
    // company's primary). Falls back to the legacy single-store columns during
    // the transition / for a company that hasn't been backfilled yet.
    const store = await this.resolvePrimaryOrSelectedStore(companyId, storeId);
    if (store) {
      let token: string;
      try {
        token = await this.shopifyToken.resolveStoreToken(store);
      } catch (e) {
        if (e instanceof HttpException) throw e;
        throw new ServiceUnavailableException(
          'Cannot obtain the Shopify Admin token.',
        );
      }
      const shopDomain = this.normalizeShopDomain(store.shop_domain);
      if (!shopDomain) {
        throw new BadRequestException(
          'No Shopify store domain set. Add it in Settings → Shopify.',
        );
      }
      return {
        token,
        shopDomain,
        apiVersion: this.normalizeApiVersion(store.api_version),
        storeId: store.id,
      };
    }
    if (storeId) {
      throw new BadRequestException('Selected Shopify store was not found.');
    }

    // ── Legacy fallback (pre-backfill): companies.* + shopify_order_configs ──
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { shopify_admin_token_encrypted: true },
    });
    if (!company?.shopify_admin_token_encrypted) {
      throw new BadRequestException(
        'No Shopify Admin API token configured. Add it in Settings → Shopify.',
      );
    }
    let token: string;
    try {
      token = this.encryption.decrypt(company.shopify_admin_token_encrypted);
    } catch {
      throw new ServiceUnavailableException(
        'Cannot decrypt the Shopify Admin token.',
      );
    }
    const cfg = await this.prisma.shopifyOrderConfig.findUnique({
      where: { company_id: companyId },
      select: { shop_domain: true, api_version: true },
    });
    const shopDomain = this.normalizeShopDomain(cfg?.shop_domain);
    if (!shopDomain) {
      throw new BadRequestException(
        'No Shopify store domain set. Add it in Settings → Shopify.',
      );
    }
    return {
      token,
      shopDomain,
      apiVersion: this.normalizeApiVersion(cfg?.api_version),
      storeId: null,
    };
  }

  private normalizeShopDomain(raw: string | null | undefined): string {
    return (raw || '')
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '')
      .trim();
  }

  private normalizeApiVersion(raw: string | null | undefined): string {
    return raw && SHOPIFY_API_VERSIONS.includes(raw)
      ? raw
      : DEFAULT_SHOPIFY_API_VERSION;
  }

  /**
   * Multi-Store resolver: returns the ShopifyStore row to use for a call — the
   * explicitly-selected `storeId` (scoped to the company), else the company's
   * primary store, else any active store. Returns null when the tenant has no
   * shopify_stores rows yet (caller falls back to the legacy single-store
   * columns during the transition).
   */
  private async resolvePrimaryOrSelectedStore(
    companyId: number,
    storeId?: number | null,
  ): Promise<{
    id: number;
    shop_domain: string;
    api_version: string | null;
    admin_token_encrypted: string;
    auth_mode: string;
    client_id_encrypted: string | null;
    client_secret_encrypted: string | null;
  } | null> {
    if (storeId) {
      return this.prisma.shopifyStore.findFirst({
        where: { id: storeId, company_id: companyId },
        select: {
          id: true,
          shop_domain: true,
          api_version: true,
          admin_token_encrypted: true,
          auth_mode: true,
          client_id_encrypted: true,
          client_secret_encrypted: true,
        },
      });
    }
    const stores = await this.prisma.shopifyStore.findMany({
      // Shopify-only: a WooCommerce primary must never be returned for a
      // Shopify Admin API call (it has no Shopify token → silent failures).
      where: { company_id: companyId, status: 'active', provider: 'shopify' },
      orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        shop_domain: true,
        api_version: true,
        admin_token_encrypted: true,
        auth_mode: true,
        client_id_encrypted: true,
        client_secret_encrypted: true,
      },
      take: 1,
    });
    return stores[0] ?? null;
  }

  /**
   * Multi-Store: the `shopify_store_id` stamped on a mirror order (by gid), so a
   * WRITE/READ against an EXISTING order (edit items/address, tag, cancel) hits
   * THAT order's store instead of the company's primary. Returns undefined when
   * the order has no stamp (legacy) → caller falls back to the primary store.
   */
  private async storeIdForOrderGid(
    companyId: number,
    orderGid: string,
  ): Promise<number | undefined> {
    const row = await this.prisma.shopifyOrder.findFirst({
      where: { company_id: companyId, shopify_order_gid: orderGid },
      select: { shopify_store_id: true },
    });
    return row?.shopify_store_id ?? undefined;
  }

  /**
   * Multi-Store: a light store descriptor (id, display label, domain, primary
   * flag) for a given store id — or the company's primary store when no id is
   * passed. Used to stamp the order-detail view with its store identity (pill +
   * correct admin deep-link). Returns null when the tenant has no stores row
   * (legacy single-store company).
   */
  private async storeBriefById(
    companyId: number,
    storeId?: number | null,
  ): Promise<{ id: number; label: string; shopDomain: string; isPrimary: boolean } | null> {
    const s = storeId
      ? await this.prisma.shopifyStore.findFirst({
          where: { id: storeId, company_id: companyId },
          select: { id: true, label: true, shop_domain: true, base_url: true, is_primary: true },
        })
      : await this.prisma.shopifyStore.findFirst({
          where: { company_id: companyId, status: 'active' },
          orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
          select: { id: true, label: true, shop_domain: true, base_url: true, is_primary: true },
        });
    if (!s) return null;
    return {
      id: s.id,
      label: s.label || s.shop_domain || s.base_url || 'Store',
      shopDomain: s.shop_domain,
      isPrimary: s.is_primary,
    };
  }

  /**
   * Search the merchant's products and return their variants (with live
   * prices) so the agent picks real items rather than typing titles/prices.
   * Requires the Admin token to have `read_products` scope.
   */
  async searchProducts(
    companyId: number,
    query: string,
    // When true, DON'T restrict to ACTIVE + online-store-listed products. Used
    // only by the manual item editor / create-order modal, where a human agent
    // may legitimately add a draft/unlisted product to an order. The AI
    // auto-order NEVER passes this — it must only ever sell ACTIVE+listed.
    includeUnlisted = false,
    // Multi-Store: which store's catalogue to search (omitted → primary).
    storeId?: number,
  ): Promise<
    Array<{
      variantId: string;
      productTitle: string;
      variantTitle: string;
      description: string | null;
      price: string;
      compareAtPrice: string | null;
      discountPercent: number | null;
      sku: string | null;
      image: string | null;
      productUrl: string | null;
      available: boolean;
      /** Native Shopify bundle (has component variants). Order-edit can't add it
       *  directly — the backend expands it into its component lines on save. */
      isBundle: boolean;
    }>
  > {
    const api = await this.requireAdminApi(companyId, storeId);
    const q = (query || '').trim();
    // Shopify search syntax: each plain word gets a trailing `*` so partial
    // words match ("kurt" -> kurta), and the ACTIVE filter is pushed to Shopify
    // when listed-only, so the 30-result window isn't eaten by drafts that the
    // post-filter below would then drop (results used to come back empty even
    // when active matches existed). Quotes/backslashes are stripped.
    const shopQ = [
      includeUnlisted ? '' : 'status:active',
      productSearchTerms(q),
    ]
      .filter(Boolean)
      .join(' ');
    const gql = `query($q: String) {
      products(first: 30, query: $q) {
        edges { node {
          title
          status
          handle
          onlineStoreUrl
          description(truncateAt: 300)
          # Return a RESIZED image (Shopify CDN transform) instead of the
          # multi-MB original: the inbox catalog send fetches this in the
          # browser and uploads it to WhatsApp, so a ~1024px JPEG (~150-400KB)
          # keeps quality good while making the fetch + upload fast and
          # non-blocking. preferredContentType: JPG also normalizes webp/png
          # originals to a WhatsApp-accepted type.
          featuredImage {
            url(transform: { maxWidth: 1024, maxHeight: 1024, preferredContentType: JPG })
          }
          variants(first: 25) {
            edges { node {
              id title price compareAtPrice sku availableForSale
              requiresComponents
              productVariantComponents(first: 1) { edges { node { quantity } } }
            } }
          }
        } }
      }
    }`;
    let res: {
      data?: {
        products?: {
          edges: Array<{
            node: {
              title: string;
              status?: string | null;
              handle?: string | null;
              onlineStoreUrl?: string | null;
              description?: string | null;
              featuredImage?: { url: string } | null;
              variants: {
                edges: Array<{
                  node: {
                    id: string;
                    title: string;
                    price: string;
                    compareAtPrice: string | null;
                    sku: string | null;
                    availableForSale: boolean;
                    requiresComponents?: boolean | null;
                    productVariantComponents?: { edges: Array<{ node: { quantity: number | null } }> } | null;
                  };
                }>;
              };
            };
          }>;
        };
      };
      errors?: Array<{ message: string }>;
    };
    try {
      res = await this.shopifyGraphql(
        api.shopDomain,
        api.apiVersion,
        api.token,
        gql,
        { q: shopQ || undefined },
      );
    } catch (err) {
      this.logger.warn(
        `Shopify product search failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw new ServiceUnavailableException(
        'Could not reach Shopify to search products.',
      );
    }
    if (res?.errors?.length) {
      // Most commonly: the Admin token lacks the read_products scope.
      throw new BadRequestException(
        `Shopify could not return products (${res.errors
          .map((e) => e.message)
          .join('; ')}). Make sure the Admin token has the read_products scope.`,
      );
    }
    const out: Array<{
      variantId: string;
      productTitle: string;
      variantTitle: string;
      /** Short plain-text product description (truncated) when the store has one. */
      description: string | null;
      price: string;
      /** Original (compare-at) price when this variant is on a real discount. */
      compareAtPrice: string | null;
      /** Server-computed % off (round) when compareAtPrice > price, else null. */
      discountPercent: number | null;
      sku: string | null;
      image: string | null;
      productUrl: string | null;
      available: boolean;
      isBundle: boolean;
    }> = [];
    for (const p of res?.data?.products?.edges ?? []) {
      // Only sell ACTIVE, LISTED products. Skip drafts/archived (status) and
      // unlisted products (not published to the Online Store → no
      // onlineStoreUrl). This gates the AI auto-order (which calls searchProducts
      // WITHOUT includeUnlisted), so a draft/unlisted product can never be put on
      // an order automatically. A human agent editing an order (includeUnlisted)
      // bypasses this — they may knowingly add an unpublished product.
      if (
        !includeUnlisted &&
        ((p.node.status ?? '').toUpperCase() !== 'ACTIVE' || !p.node.onlineStoreUrl)
      ) {
        continue;
      }
      const image = p.node.featuredImage?.url ?? null;
      const productUrl =
        p.node.onlineStoreUrl ??
        (p.node.handle
          ? `https://${api.shopDomain}/products/${p.node.handle}`
          : null);
      for (const v of p.node.variants.edges) {
        // Real discount = compareAtPrice strictly greater than the live price.
        // Server-compute the % so the AI NEVER does the math (Rule 5).
        const price = parseFloat(v.node.price);
        const compareAt = v.node.compareAtPrice
          ? parseFloat(v.node.compareAtPrice)
          : NaN;
        const onSale =
          Number.isFinite(price) && Number.isFinite(compareAt) && compareAt > price;
        out.push({
          variantId: v.node.id,
          productTitle: p.node.title,
          variantTitle:
            v.node.title === 'Default Title' ? '' : v.node.title,
          description: p.node.description?.trim() || null,
          price: v.node.price,
          compareAtPrice: onSale ? v.node.compareAtPrice : null,
          discountPercent: onSale
            ? Math.round((1 - price / compareAt) * 100)
            : null,
          sku: v.node.sku || null,
          image,
          productUrl,
          available: v.node.availableForSale,
          isBundle:
            !!v.node.requiresComponents ||
            (v.node.productVariantComponents?.edges?.length ?? 0) > 0,
        });
      }
    }
    return out;
  }

  /**
   * Resolve WhatsApp/Meta catalog `retailer_id`s to human labels
   * "Product Title (Variant)". For a Shopify-synced catalog (the common case —
   * the Meta "Facebook & Instagram" sales channel sets each item's retailer_id
   * to the Shopify **variant** ID), these are numeric Shopify variant IDs, so we
   * batch-resolve them with a single `nodes(ids:)` GraphQL call.
   *
   * TENANT-SCOPED (every lookup uses the caller company's own Shopify token) and
   * strictly BEST-EFFORT: returns an EMPTY map if the company has no Shopify
   * token/domain, if an id isn't a Shopify variant, or on ANY error — it NEVER
   * throws. The inbound-webhook order renderer depends on that (a Shopify hiccup
   * must never drop a customer's catalog order; it just falls back to the id).
   * Requires the Admin token's `read_products` scope.
   */
  async resolveCatalogItemNames(
    companyId: number,
    retailerIds: string[],
  ): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    // Only numeric ids are Shopify variant IDs; ignore anything else + dedupe.
    const ids = Array.from(
      new Set(retailerIds.filter((x) => typeof x === 'string' && /^\d+$/.test(x))),
    ).slice(0, 50);
    if (ids.length === 0) return out;
    try {
      const cfg = await this.prisma.shopifyOrderConfig.findUnique({
        where: { company_id: companyId },
      });
      const api = await this.resolveShopifyApi(companyId, '', cfg);
      if (!api) return out; // no Shopify configured for this tenant → raw ids
      const gids = ids.map((id) => `gid://shopify/ProductVariant/${id}`);
      const gql = `query($ids: [ID!]!) {
        nodes(ids: $ids) {
          ... on ProductVariant { id title product { title } }
        }
      }`;
      const res = await this.shopifyGraphql<{
        data?: {
          nodes?: Array<
            { id: string; title: string; product?: { title?: string } } | null
          >;
        };
      }>(api.shopDomain, api.apiVersion, api.token, gql, { ids: gids });
      for (const n of res?.data?.nodes ?? []) {
        if (!n?.id) continue;
        const rid = n.id.split('/').pop();
        if (!rid) continue;
        const variant =
          n.title && n.title !== 'Default Title' ? ` (${n.title})` : '';
        out.set(rid, `${n.product?.title ?? 'Product'}${variant}`);
      }
    } catch (err) {
      this.logger.warn(
        `resolveCatalogItemNames failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
    return out;
  }

  /**
   * Resolve Shopify ProductVariant gids → a small (CDN-resized) product image
   * URL, for the public tracking page's item thumbnails. Prefers the variant's
   * own image, falling back to the product's featured image. TENANT-SCOPED and
   * strictly BEST-EFFORT — returns an EMPTY map if the company has no Shopify
   * token/domain or on ANY error (the tracking page just renders a placeholder).
   * Requires the Admin token's `read_products` scope.
   */
  async getVariantImages(
    companyId: number,
    variantGids: string[],
  ): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const ids = Array.from(
      new Set(
        (variantGids || []).filter(
          (x) => typeof x === 'string' && x.startsWith('gid://shopify/ProductVariant/'),
        ),
      ),
    ).slice(0, 50);
    if (ids.length === 0) return out;
    try {
      const cfg = await this.prisma.shopifyOrderConfig.findUnique({
        where: { company_id: companyId },
      });
      const api = await this.resolveShopifyApi(companyId, '', cfg);
      if (!api) return out;
      const gql = `query($ids: [ID!]!) {
        nodes(ids: $ids) {
          ... on ProductVariant {
            id
            image { url(transform: { maxWidth: 240, maxHeight: 240, preferredContentType: JPG }) }
            product { featuredImage { url(transform: { maxWidth: 240, maxHeight: 240, preferredContentType: JPG }) } }
          }
        }
      }`;
      const res = await this.shopifyGraphql<{
        data?: {
          nodes?: Array<
            | {
                id: string;
                image?: { url?: string | null } | null;
                product?: { featuredImage?: { url?: string | null } | null } | null;
              }
            | null
          >;
        };
      }>(api.shopDomain, api.apiVersion, api.token, gql, { ids });
      for (const n of res?.data?.nodes ?? []) {
        if (!n?.id) continue;
        const url = n.image?.url ?? n.product?.featuredImage?.url ?? null;
        if (url) out.set(n.id, url);
      }
    } catch (err) {
      this.logger.warn(
        `getVariantImages failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
    return out;
  }

  /**
   * Humanize a Shopify fulfillment/shipment status enum (order-level
   * `displayFulfillmentStatus` OR per-fulfillment `displayStatus`) into short
   * customer-facing English. Shared by the AI agent tool and the agent-facing
   * Track-order lookup so the two never drift apart.
   */
  static humanizeFulfillmentStatus(s?: string | null): string {
    const v = (s ?? '').toUpperCase();
    switch (v) {
      case 'FULFILLED':
      case 'MARKED_AS_FULFILLED':
        return 'dispatched';
      case 'IN_TRANSIT':
        return 'in transit';
      case 'OUT_FOR_DELIVERY':
        return 'out for delivery';
      case 'DELIVERED':
        return 'delivered';
      case 'ATTEMPTED_DELIVERY':
      case 'NOT_DELIVERED':
        return 'delivery attempted';
      case 'PARTIALLY_FULFILLED':
        return 'partially dispatched';
      case 'READY_FOR_PICKUP':
        return 'ready for pickup';
      case 'PICKED_UP':
        return 'picked up';
      case 'CONFIRMED':
      case 'SUBMITTED':
      case 'LABEL_PRINTED':
      case 'LABEL_PURCHASED':
      case 'AWAITING_SHIPMENT':
        return 'preparing shipment';
      case 'FAILURE':
      case 'CANCELLED':
      case 'LABEL_VOIDED':
        return 'shipment cancelled';
      case 'UNFULFILLED':
      case '':
        return 'not dispatched yet';
      default:
        return v.replace(/_/g, ' ').toLowerCase();
    }
  }

  /**
   * Look up an order's current status by its number (e.g. "1001"), so the AI
   * (or an agent via the Track-order chat action) can give a FACTUAL status
   * instead of guessing. Requires the Admin token's read_orders scope. Never
   * throws — returns `{ found:false, error }` on any failure so callers can
   * ask/hand off cleanly.
   */
  /**
   * A contact's Shopify orders from the LOCAL mirror, matched by phone (last 9
   * digits, to ignore country-code/formatting differences). Powers the inbox
   * contact panel + header chip — reads the mirror only (no Shopify API) so it's
   * instant and shows every synced order, with the courier shipment status
   * joined in. Newest first.
   */
  async listContactOrders(
    companyId: number,
    phone: string,
  ): Promise<{
    count: number;
    /** Inbox-v2: lifetime aggregates over ALL matching orders (the list is
     *  capped at 30, which used to cap the drawer's stats too). */
    lifetime?: { count: number; value: number; gross?: number; keptCount?: number; breakdown?: unknown; firstOrderAt: Date | null };
    orders: Array<{
      orderGid: string;
      orderName: string | null;
      financialStatus: string | null;
      fulfillmentStatus: string | null;
      shipmentId: number | null;
      shipmentStatus: string | null;
      returned: boolean;
      courierType: string | null;
      trackingNumber: string | null;
      trackingUrl: string | null;
      total: number | null;
      outstanding: number | null;
      currency: string | null;
      createdAt: Date | null;
      itemsSummary: string | null;
      cancelled: boolean;
      archived: boolean;
      manualConfirmedAt: Date | null;
      noResponseAt: Date | null;
      courierInvoiceNumber: string | null;
      callCount: number;
      lastCall: { agent: string | null; at: Date } | null;
    }>;
  }> {
    const digits = (phone || '').replace(/\D/g, '');
    if (digits.length < 6) return { count: 0, orders: [] };
    const last = digits.slice(-9);

    // An order is linked to a contact TWO ways:
    //  (a) the order's shipping phone matches the contact's number, and
    //  (b) the order was confirmed/created inside one of the contact's WhatsApp
    //      conversations (shopify_order_messages). The shipping phone a customer
    //      enters on the order often differs from the WhatsApp number they chat
    //      from, so a phone-only match silently drops those orders from the
    //      drawer. Resolve the contact(s) by phone, then pull every order linked
    //      to their conversations, and UNION both sets.
    const contactIds = (
      await this.prisma.contact.findMany({
        where: { company_id: companyId, phone: { contains: last } },
        select: { id: true },
      })
    ).map((c) => c.id);
    let linkedGids: string[] = [];
    if (contactIds.length) {
      const convIds = (
        await this.prisma.conversation.findMany({
          where: { company_id: companyId, contact_id: { in: contactIds } },
          select: { id: true },
        })
      ).map((c) => c.id);
      if (convIds.length) {
        linkedGids = (
          await this.prisma.shopifyOrderMessage.findMany({
            where: { company_id: companyId, conversation_id: { in: convIds } },
            select: { shopify_order_gid: true },
          })
        )
          .map((s) => s.shopify_order_gid)
          .filter((g): g is string => !!g);
      }
    }

    const orderWhere = {
      company_id: companyId,
      OR: [
        { phone: { contains: last } },
        ...(linkedGids.length
          ? [{ shopify_order_gid: { in: linkedGids } }]
          : []),
      ],
    };
    // Lifetime Gross / Net (single sales definition, common/utils/sales.ts).
    const gidSql = linkedGids.length ? ` OR o.shopify_order_gid IN (${linkedGids.map(() => '?').join(',')})` : '';
    const [lifeAll, lifeRows] = await Promise.all([
      this.prisma.shopifyOrder.aggregate({
        where: orderWhere,
        _count: { _all: true },
        _min: { shopify_created_at: true },
      }),
      this.prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
        `SELECT ${salesSelectSql('o')} FROM shopify_orders o
          WHERE o.company_id = ? AND (o.phone LIKE ?${gidSql})`,
        companyId,
        `%${last}%`,
        ...linkedGids,
      ),
    ]);
    const life = salesFromRow(lifeRows[0]);
    const rows = await this.prisma.shopifyOrder.findMany({
      where: orderWhere,
      orderBy: { shopify_created_at: 'desc' },
      take: 30,
      select: {
        shopify_order_gid: true,
        order_name: true,
        financial_status: true,
        fulfillment_status: true,
        total_price: true,
        total_outstanding: true,
        currency: true,
        shopify_created_at: true,
        line_items_summary: true,
        cancelled_at: true,
        archived_at: true,
        manual_confirmed_at: true,
        no_response_at: true,
        courier_invoice_number: true,
      },
    });
    const gids = rows.map((r) => r.shopify_order_gid);
    const ships = gids.length
      ? await this.prisma.shipment.findMany({
          where: { company_id: companyId, shopify_order_gid: { in: gids } },
          select: {
            id: true,
            shopify_order_gid: true,
            status: true,
            received_at: true,
            courier_type: true,
            courier_tracking_number: true,
          },
        })
      : [];
    const shipByGid = new Map(ships.map((s) => [s.shopify_order_gid, s]));

    // Per-order call-log summary (count + last call agent/time), for the cards.
    const callActs = gids.length
      ? await this.prisma.agentActivity.findMany({
          where: { company_id: companyId, order_gid: { in: gids }, action: 'contact_logged' },
          orderBy: { created_at: 'desc' },
          select: { order_gid: true, user_id: true, created_at: true },
        })
      : [];
    const callUserIds = [...new Set(callActs.map((a) => a.user_id))];
    const callUsers = callUserIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: callUserIds }, company_id: companyId },
          select: { id: true, name: true },
        })
      : [];
    const callUserName = new Map(callUsers.map((u) => [u.id, u.name]));
    const callByGid = new Map<string, { count: number; lastAgent: string | null; lastAt: Date }>();
    for (const a of callActs) {
      if (!a.order_gid) continue;
      const cur = callByGid.get(a.order_gid);
      if (cur) cur.count += 1;
      // callActs is newest-first, so the first seen per gid is the latest.
      else callByGid.set(a.order_gid, { count: 1, lastAgent: callUserName.get(a.user_id) ?? null, lastAt: a.created_at });
    }

    const orders = rows.map((r) => {
      const ship = shipByGid.get(r.shopify_order_gid) ?? null;
      const call = callByGid.get(r.shopify_order_gid) ?? null;
      const trackingUrl =
        ship?.courier_type && ship?.courier_tracking_number
          ? courierTrackingUrl(ship.courier_type, ship.courier_tracking_number) ?? null
          : null;
      return {
        orderGid: r.shopify_order_gid,
        orderName: r.order_name,
        financialStatus: r.financial_status,
        fulfillmentStatus: r.fulfillment_status,
        shipmentId: ship?.id ?? null,
        shipmentStatus: ship?.status ?? null,
        // Physically received / courier-returned (status may read 'cancelled').
        returned: isReturned(ship),
        courierType: ship?.courier_type ?? null,
        trackingNumber: ship?.courier_tracking_number ?? null,
        trackingUrl,
        total: r.total_price == null ? null : Number(r.total_price),
        outstanding: r.total_outstanding == null ? null : Number(r.total_outstanding),
        currency: r.currency,
        createdAt: r.shopify_created_at,
        itemsSummary: r.line_items_summary,
        cancelled: r.cancelled_at != null,
        archived: r.archived_at != null,
        manualConfirmedAt: r.manual_confirmed_at,
        noResponseAt: r.no_response_at,
        courierInvoiceNumber: r.courier_invoice_number ?? null,
        callCount: call?.count ?? 0,
        lastCall: call ? { agent: call.lastAgent, at: call.lastAt } : null,
      };
    });
    return {
      count: orders.length,
      lifetime: {
        count: lifeAll._count._all,
        // value = lifetime NET sales; gross = before discounts/cancels/returns.
        value: life.net,
        gross: life.gross,
        keptCount: life.keptOrders,
        breakdown: life,
        firstOrderAt: lifeAll._min.shopify_created_at ?? null,
      },
      orders,
    };
  }

  async getOrderStatus(
    companyId: number,
    orderNumber: string,
  ): Promise<{
    found: boolean;
    error?: boolean;
    name?: string;
    orderId?: string;
    adminUrl?: string;
    fulfillmentStatus?: string;
    shipmentStatus?: string;
    financialStatus?: string;
    /** ISO datetime the status last changed (latest fulfillment, else the order itself). */
    statusUpdatedAt?: string | null;
    tracking?: Array<{ url: string | null; number: string | null; company: string | null }>;
    // For caller-side ownership verification (don't leak another customer's order).
    customerPhone?: string | null;
    customerEmail?: string | null;
    shippingPhone?: string | null;
  }> {
    const digits = (orderNumber || '').replace(/[^0-9]/g, '');
    if (!digits) return { found: false };
    let api: Awaited<ReturnType<typeof this.requireAdminApi>>;
    try {
      api = await this.requireAdminApi(companyId);
    } catch {
      return { found: false, error: true };
    }
    // The customer/shippingAddress/phone fields are PROTECTED PII: stores on
    // Shopify Basic (no Protected Customer Data approval) reject them, which
    // used to fail the WHOLE lookup — discarding the fully-accessible tracking
    // data. So we build the query WITH those fields (needed for the AI path's
    // ownership check) but fall back to a PII-free query when Shopify blocks
    // them, so tracking always works regardless of the store's plan.
    type OrderStatusNode = {
      id: string;
      name: string;
      updatedAt: string | null;
      displayFulfillmentStatus: string | null;
      displayFinancialStatus: string | null;
      phone?: string | null;
      customer?: { phone: string | null; email: string | null } | null;
      shippingAddress?: { phone: string | null } | null;
      fulfillments: Array<{
        displayStatus: string | null;
        updatedAt: string | null;
        trackingInfo: Array<{
          number: string | null;
          url: string | null;
          company: string | null;
        }>;
      }>;
    };
    type OrderStatusRes = {
      data?: { orders?: { edges: Array<{ node: OrderStatusNode }> } };
      errors?: Array<{ message: string }>;
    };
    const buildQuery = (withPii: boolean) => `query($q: String) {
      orders(first: 1, query: $q) {
        edges { node {
          id
          name
          updatedAt
          displayFulfillmentStatus
          displayFinancialStatus
          ${withPii ? 'phone customer { phone email } shippingAddress { phone }' : ''}
          fulfillments(first: 5) {
            displayStatus
            updatedAt
            trackingInfo { number url company }
          }
        } }
      }
    }`;
    const isPiiError = (res: OrderStatusRes | undefined) =>
      !!res?.errors?.some((e) =>
        /customer object|personally identifiable|protected customer|not approved to access/i.test(
          e.message ?? '',
        ),
      );
    try {
      let res = await this.shopifyGraphql<OrderStatusRes>(
        api.shopDomain,
        api.apiVersion,
        api.token,
        buildQuery(true),
        { q: `name:#${digits}` },
      );
      // PII blocked on this plan → retry without the customer/address fields so
      // the agent still gets name + status + tracking.
      if (!res?.data?.orders?.edges?.[0]?.node && isPiiError(res)) {
        res = await this.shopifyGraphql<OrderStatusRes>(
          api.shopDomain,
          api.apiVersion,
          api.token,
          buildQuery(false),
          { q: `name:#${digits}` },
        );
      }
      const node = res?.data?.orders?.edges?.[0]?.node;
      // Only a hard failure when we got NO usable order back. Field-level PII
      // errors alongside a valid node are expected on Basic plans — ignore them.
      if (!node) {
        if (res?.errors?.length) {
          this.logger.warn(
            `Shopify order status errors (company ${companyId}): ${res.errors
              .map((e) => e.message)
              .join('; ')}`,
          );
          return { found: false, error: true };
        }
        return { found: false };
      }
      const fulfillments = node.fulfillments ?? [];
      const tracking = fulfillments
        .flatMap((f) => f.trackingInfo ?? [])
        .map((t) => ({
          url: t.url ?? null,
          number: t.number ?? null,
          company: t.company ?? null,
        }))
        .filter((t) => t.url || t.number);
      // Most-recently-updated fulfillment drives the per-shipment status/date;
      // fall back to the order's own updatedAt when nothing's fulfilled yet.
      const latestFulfillment = fulfillments
        .filter((f) => f.updatedAt)
        .sort(
          (a, b) =>
            new Date(b.updatedAt as string).getTime() -
            new Date(a.updatedAt as string).getTime(),
        )[0];
      const numericId = node.id.split('/').pop();
      return {
        found: true,
        name: node.name,
        orderId: node.id,
        adminUrl: numericId
          ? `https://${api.shopDomain}/admin/orders/${numericId}`
          : undefined,
        fulfillmentStatus: node.displayFulfillmentStatus ?? undefined,
        shipmentStatus: latestFulfillment?.displayStatus
          ? ShopifyService.humanizeFulfillmentStatus(latestFulfillment.displayStatus)
          : undefined,
        financialStatus: node.displayFinancialStatus ?? undefined,
        statusUpdatedAt: latestFulfillment?.updatedAt ?? node.updatedAt ?? null,
        tracking,
        customerPhone: node.customer?.phone ?? null,
        customerEmail: node.customer?.email ?? null,
        shippingPhone: node.shippingAddress?.phone ?? node.phone ?? null,
      };
    } catch (err) {
      this.logger.warn(
        `Shopify order status lookup failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return { found: false, error: true };
    }
  }

  /**
   * Pull the store's products + policies and build the tenant's AI knowledge.
   *
   * RAG mode (when OPENAI_API_KEY is set): index ONE rich, embedded chunk per
   * product and per store policy into `ai_knowledge_chunks`, so the AI retrieves
   * only the few relevant items per question (scales to large catalogues). The
   * old single giant catalogue KB entry is removed to avoid double-injection.
   *
   * Fallback mode (no embeddings key): write a single compact catalogue entry
   * into the manual KB (the previous behaviour) so product answers still work.
   *
   * Re-running replaces everything (no duplicates). Requires read_products.
   */
  /**
   * Kick off a knowledge sync in the BACKGROUND (job queue) and return at once.
   * A full catalogue sync (paginated Shopify fetch + embeddings + 100+ inserts)
   * runs far longer than the platform's HTTP request timeout, so it must not be
   * done inline. Validates the Admin connection first for immediate feedback.
   */
  async requestKnowledgeSync(
    companyId: number,
    storeId?: number,
    opts: { delayMs?: number } = {},
  ): Promise<{ started: boolean; storeId: number | null }> {
    // Throws a clean 4xx if not connected; resolves the concrete store.
    const api = await this.requireAdminApi(companyId, storeId);
    const sid = api.storeId ?? undefined;
    // Make sure product-change webhooks exist so this store stays fresh.
    if (sid && !opts.delayMs) void this.ensureInventoryWebhook(companyId, sid);
    await this.jobQueue.enqueue(
      'shopify',
      { kind: 'syncKnowledge', companyId, storeId: sid },
      // One pending sync per store: product webhooks / nightly / manual all
      // fold into it (a debounced webhook sync waits `delayMs`).
      { dedupKey: `kb-sync:${companyId}:${sid ?? 0}`, delayMs: opts.delayMs },
    );
    return { started: true, storeId: api.storeId ?? null };
  }

  /**
   * One-time backfill: push the confirm tag to Shopify for every existing
   * PREPAID (paid) order CodesApp already treats as confirmed but never tagged
   * (manual_confirmed_at IS NULL). Runs in the BACKGROUND (job queue) — a store
   * can have thousands of paid orders, and each is 2 tag mutations, so it must
   * be paced (Shopify rate limits) and never inline. Validates the Admin
   * connection first for immediate feedback.
   */
  async requestBackfillPrepaidTags(
    companyId: number,
  ): Promise<{ started: boolean }> {
    await this.requireAdminApi(companyId); // throws a clean 4xx if not connected
    await this.jobQueue.enqueue('shopify', {
      kind: 'backfillPrepaidTags',
      companyId,
    });
    return { started: true };
  }

  /**
   * Worker body for `backfillPrepaidTags`. Processes ONE bounded batch of
   * paid+unconfirmed orders (tag + stamp manual_confirmed_at only on success),
   * paced ~500ms/order to respect Shopify rate limits, then RE-ENQUEUES the
   * next batch when a full batch was returned — so no single run outlives the
   * 120s worker lease and progress is guaranteed (the manual_confirmed_at guard
   * makes every step idempotent). Archived/cancelled orders are excluded.
   */
  async backfillPrepaidConfirmTags(companyId: number): Promise<void> {
    const BATCH = 40;
    const cfg = await this.prisma.shopifyOrderConfig.findUnique({
      where: { company_id: companyId },
    });
    const api = await this.resolveShopifyApi(companyId, '', cfg);
    if (!api) {
      this.logger.warn(
        `backfillPrepaidTags: no Admin token for company ${companyId} — nothing tagged`,
      );
      return;
    }
    const candidates = await this.prisma.shopifyOrder.findMany({
      where: {
        company_id: companyId,
        manual_confirmed_at: null,
        cancelled_at: null,
        archived_at: null,
        financial_status: { in: ['paid', 'PAID', 'Paid'] },
      },
      select: { shopify_order_gid: true, shopify_store_id: true },
      orderBy: { id: 'asc' },
      take: BATCH,
    });
    if (candidates.length === 0) {
      this.logger.log(`backfillPrepaidTags: company ${companyId} complete`);
      return;
    }
    // Multi-Store: tag each order on ITS OWN store. Cache the resolved api per
    // store id so a mixed batch doesn't re-resolve on every order.
    const apiByStore = new Map<
      number | 'primary',
      Awaited<ReturnType<typeof this.resolveShopifyApi>>
    >();
    apiByStore.set('primary', api);
    let tagged = 0;
    for (const o of candidates) {
      const key = o.shopify_store_id ?? 'primary';
      let oApi = apiByStore.get(key);
      if (oApi === undefined) {
        oApi = await this.resolveShopifyApi(companyId, '', cfg, o.shopify_store_id ?? undefined);
        apiByStore.set(key, oApi);
      }
      const ok = oApi
        ? await this.applyConfirmTagAndMark(
            companyId,
            o.shopify_order_gid,
            oApi,
            cfg,
          ).catch(() => false)
        : false;
      if (ok) tagged++;
      await new Promise((r) => setTimeout(r, 500));
    }
    this.logger.log(
      `backfillPrepaidTags: company ${companyId} tagged ${tagged}/${candidates.length} this batch`,
    );
    // A full batch → more remain; re-enqueue. A partial (tail) batch stops here
    // to avoid a tight retry loop on any persistently-failing tail order.
    if (candidates.length === BATCH) {
      await this.jobQueue.enqueue('shopify', {
        kind: 'backfillPrepaidTags',
        companyId,
      });
    }
  }

  /**
   * Which Admin API scopes the tenant's token actually holds, and which ones we
   * need are missing. Diagnoses the #1 cause of orders landing WITHOUT a linked
   * Shopify customer: `findOrCreateCustomer` needs read_customers to look one up
   * and write_customers to create one — it swallows failures by design (an order
   * must never fail because of customer linking), so a missing scope is silent.
   */
  async checkScopes(companyId: number): Promise<{
    granted: string[];
    missing: string[];
    customersOk: boolean;
  }> {
    const api = await this.requireAdminApi(companyId);
    const required = [
      'read_customers',
      'write_customers',
      'read_products',
      'write_draft_orders',
      'read_orders',
      'write_orders',
    ];
    type Res = {
      data?: {
        currentAppInstallation?: { accessScopes?: Array<{ handle?: string }> };
      };
    };
    const res = await this.shopifyGraphql<Res>(
      api.shopDomain,
      api.apiVersion,
      api.token,
      `query { currentAppInstallation { accessScopes { handle } } }`,
      {},
    );
    const granted = (res?.data?.currentAppInstallation?.accessScopes ?? [])
      .map((s) => s.handle ?? '')
      .filter(Boolean);
    const missing = required.filter((r) => !granted.includes(r));
    return {
      granted,
      missing,
      customersOk:
        granted.includes('read_customers') && granted.includes('write_customers'),
    };
  }

  /**
   * Push the "black list" tag onto the Shopify CUSTOMER for a returned/failed
   * delivery (RTO). Finds the customer by phone/email (read_customers) and adds
   * the tag (write_customers) — `tagsAdd` is idempotent, so re-runs are safe.
   * Best-effort / never throws: a missing scope, an unmatched customer, or a
   * Shopify outage must never block the caller's return handling.
   */
  async blacklistShopifyCustomer(
    companyId: number,
    ident: { phone?: string | null; email?: string | null },
  ): Promise<boolean> {
    const phone = ident.phone?.trim() || undefined;
    const email = ident.email?.trim() || undefined;
    if (!phone && !email) return false;
    try {
      const cfg = await this.prisma.shopifyOrderConfig.findUnique({
        where: { company_id: companyId },
      });
      const api = await this.resolveShopifyApi(companyId, '', cfg);
      if (!api) return false;
      let matches: Awaited<ReturnType<typeof this.searchCustomer>>;
      try {
        matches = await this.searchCustomer(companyId, { phone, email });
      } catch {
        return false; // read_customers missing / Shopify unreachable
      }
      const gid = matches?.[0]?.id;
      if (!gid) {
        this.logger.warn(
          `blacklistShopifyCustomer: no Shopify customer matched (company ${companyId}, phone=${phone ?? '-'}, email=${email ?? '-'})`,
        );
        return false;
      }
      return await this.runTagOp(api, 'tagsAdd', gid, [CUSTOMER_BLACKLIST_TAG]);
    } catch (err) {
      this.logger.warn(
        `blacklistShopifyCustomer failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return false;
    }
  }

  /** Kick off the order-source backfill in the background (classifies existing
   *  orders as abandoned-cart vs inbox from the Shopify tag). */
  async requestOrderSourceSync(
    companyId: number,
  ): Promise<{ started: boolean }> {
    await this.requireAdminApi(companyId);
    await this.jobQueue.enqueue('shopify', {
      kind: 'syncOrderSources',
      companyId,
    });
    return { started: true };
  }

  /** Indexed-knowledge status for the tenant (product/policy counts + last sync). */
  knowledgeStatus(companyId: number) {
    return this.rag.status(companyId);
  }

  async syncKnowledge(companyId: number, storeId?: number): Promise<{
    products: number;
    policies: number;
    mode: 'rag' | 'keyword';
  }> {
    const api = await this.requireAdminApi(companyId, storeId);
    // v2: every chunk is scoped to its store, so syncing store B never wipes
    // store A (0 = legacy single-store company without a store row).
    const sid = api.storeId ?? 0;
    // Page size kept modest (50) because each product also pulls variants +
    // metafields — a larger page can exceed Shopify's GraphQL query-cost limit
    // (which surfaces as a throttle error).
    const gql = `query($cursor: String) {
      shop { name currencyCode }
      products(first: 50, after: $cursor, query: "status:active") {
        pageInfo { hasNextPage endCursor }
        edges { node {
          id
          title
          handle
          onlineStoreUrl
          description
          productType
          vendor
          tags
          totalInventory
          variants(first: 25) {
            edges { node { title price compareAtPrice sku availableForSale inventoryQuantity } }
          }
          metafields(first: 30) {
            edges { node { namespace key value type } }
          }
        } }
      }
    }`;

    interface ProdNode {
      id: string;
      title: string;
      handle: string | null;
      onlineStoreUrl: string | null;
      description: string | null;
      productType: string | null;
      vendor: string | null;
      tags: string[] | null;
      totalInventory: number | null;
      variants: {
        edges: Array<{
          node: {
            title: string;
            price: string;
            compareAtPrice: string | null;
            sku: string | null;
            availableForSale: boolean;
            inventoryQuantity: number | null;
          };
        }>;
      };
      metafields?: {
        edges: Array<{
          node: {
            namespace: string | null;
            key: string | null;
            value: string | null;
            type: string | null;
          };
        }>;
      };
    }
    let shopName = '';
    let currency = '';
    const nodes: ProdNode[] = [];
    let cursor: string | null = null;
    // Safety cap: at most 20 pages (1,000 products) per sync — logged when hit.
    let truncated = false;
    for (let page = 0; page < 20; page++) {
      if (page === 19) truncated = true;
      let res: {
        data?: {
          shop?: { name: string; currencyCode: string };
          products?: {
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
            edges: Array<{ node: ProdNode }>;
          };
        };
        errors?: Array<{ message: string }>;
      };
      try {
        res = await this.shopifyGraphql(
          api.shopDomain,
          api.apiVersion,
          api.token,
          gql,
          { cursor },
        );
      } catch (err) {
        this.logger.warn(
          `Shopify KB sync failed (company ${companyId}): ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
        throw new ServiceUnavailableException(
          'Could not reach Shopify to sync products.',
        );
      }
      if (res?.errors?.length) {
        throw new BadRequestException(
          `Shopify could not return products (${res.errors
            .map((e) => e.message)
            .join('; ')}). Make sure the Admin token has the read_products scope.`,
        );
      }
      if (res.data?.shop) {
        shopName = res.data.shop.name;
        currency = res.data.shop.currencyCode;
      }
      const conn = res.data?.products;
      // The query already excludes drafts/archived (status:active). Also skip
      // UNLISTED products — active but not published to the Online Store (no
      // onlineStoreUrl) — so the AI catalogue/RAG never learns about a product
      // the store isn't actually selling.
      for (const e of conn?.edges ?? []) {
        if (e.node.onlineStoreUrl) nodes.push(e.node);
      }
      if (!conn?.pageInfo.hasNextPage) {
        truncated = false;
        break;
      }
      cursor = conn.pageInfo.endCursor;
    }
    if (truncated) {
      this.logger.warn(
        `Shopify KB sync (company ${companyId}, store ${sid}): catalogue capped at ${nodes.length} products`,
      );
    }

    const stripHtml = (s: string | null | undefined): string =>
      (s || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim();

    // Recursively pull plain text out of a Shopify rich_text_field value
    // (a ProseMirror-style JSON document of nested {children:[...], value}).
    const richTextToPlain = (raw: string): string => {
      try {
        const doc = JSON.parse(raw);
        const out: string[] = [];
        const walk = (n: unknown): void => {
          if (!n) return;
          if (Array.isArray(n)) {
            n.forEach(walk);
            return;
          }
          if (typeof n === 'object') {
            const o = n as Record<string, unknown>;
            if (typeof o.value === 'string') out.push(o.value);
            if (Array.isArray(o.children)) o.children.forEach(walk);
          }
        };
        walk(doc);
        return out.join(' ').replace(/\s+/g, ' ').trim();
      } catch {
        return '';
      }
    };

    // Turn a product's metafields into readable "Key: value" lines, keeping
    // only human-useful scalar/text/list/rich-text values and skipping noise
    // (JSON blobs, references, files, colors, money, metaobjects, app data).
    const formatMetafields = (
      mfs:
        | Array<{ namespace: string | null; key: string | null; value: string | null; type: string | null }>
        | undefined,
    ): string => {
      if (!mfs?.length) return '';
      const parts: string[] = [];
      for (const m of mfs) {
        const type = (m.type || '').toLowerCase();
        let val = (m.value ?? '').toString().trim();
        if (!val) continue;
        if (type === 'rich_text_field') {
          val = richTextToPlain(val);
        } else if (type.startsWith('list.') && type.includes('text')) {
          try {
            const arr = JSON.parse(val);
            if (Array.isArray(arr)) {
              val = arr.filter((x) => typeof x === 'string').join(', ');
            }
          } catch {
            /* keep raw */
          }
        } else if (
          !(
            type.includes('text') ||
            type.startsWith('number') ||
            type === 'boolean' ||
            type === 'rating' ||
            type === 'dimension' ||
            type === 'weight' ||
            type === 'volume' ||
            type === 'date' ||
            type === 'date_time' ||
            type === 'url' ||
            type === '' // older stores: untyped metafields are plain strings
          )
        ) {
          continue;
        }
        // dimension/weight/volume/rating come as {"value":x,"unit":y} JSON.
        if (val.startsWith('{')) {
          try {
            const o = JSON.parse(val) as Record<string, unknown>;
            if (o && typeof o === 'object') {
              val = [o.value, o.unit].filter((x) => x != null).join(' ').trim();
            }
          } catch {
            /* keep raw */
          }
        }
        if (!val) continue;
        if (val.length > 600) val = val.slice(0, 600);
        const key = (m.key || '').replace(/[_-]+/g, ' ').trim();
        if (key) parts.push(`${key}: ${val}`);
      }
      return parts.join('; ');
    };

    // ── RAG mode ──────────────────────────────────────────────────────────
    if (this.rag.isConfigured()) {
      const productItems: RagItem[] = nodes.map((p) => {
        const variants = p.variants.edges.map((v) => v.node);
        const prices = variants.map((v) => parseFloat(v.price) || 0);
        const min = prices.length ? Math.min(...prices) : 0;
        const max = prices.length ? Math.max(...prices) : 0;
        const priceStr =
          prices.length === 0
            ? 'n/a'
            : min === max
              ? `${min}`
              : `${min}–${max}`;
        const inStock = variants.some((v) => v.availableForSale);
        const desc = stripHtml(p.description).slice(0, 1500);
        const url =
          p.onlineStoreUrl ??
          (p.handle ? `https://${api.shopDomain}/products/${p.handle}` : '');
        const tags = (p.tags ?? []).filter(Boolean).join(', ');
        const metafields = formatMetafields(
          p.metafields?.edges.map((e) => e.node),
        );
        const parts = [
          `Product: ${p.title}`,
          `Price: ${priceStr}${currency ? ` ${currency}` : ''}`,
          `Availability: ${inStock ? 'in stock' : 'out of stock'}`,
          p.vendor ? `Brand: ${p.vendor}` : '',
          p.productType ? `Type: ${p.productType}` : '',
          tags ? `Tags: ${tags}` : '',
          metafields ? `Details: ${metafields}` : '',
          url ? `Link: ${url}` : '',
          variants.length
            ? `Variants: ${variants
                .map((v) => {
                  // Real discount, server-computed at sync so the AI relays it
                  // verbatim and never does the math (Rule 5). Required phrasing:
                  // "{price} after {pct}% discount (original price {compareAt})".
                  const price = parseFloat(v.price);
                  const compareAt = v.compareAtPrice
                    ? parseFloat(v.compareAtPrice)
                    : NaN;
                  const cur = currency ? ` ${currency}` : '';
                  const priceText =
                    Number.isFinite(price) &&
                    Number.isFinite(compareAt) &&
                    compareAt > price
                      ? `${v.price}${cur} after ${Math.round(
                          (1 - price / compareAt) * 100,
                        )}% discount (original price ${v.compareAtPrice}${cur})`
                      : `${v.price}${cur}`;
                  return (
                    `${v.title === 'Default Title' ? 'Standard' : v.title}` +
                    `${v.sku ? ` [${v.sku}]` : ''} = ${priceText}` +
                    `${v.availableForSale ? '' : ' (out of stock)'}`
                  );
                })
                .join('; ')}`
            : '',
          desc ? `Description: ${desc}` : '',
        ].filter(Boolean);
        return {
          sourceId: p.id,
          title: p.title,
          content: parts.join('\n'),
        };
      });

      // Store policies — best-effort, in a SEPARATE query so a missing field /
      // scope never breaks product indexing.
      const policyItems: RagItem[] = [];
      let policiesFetched = false;
      try {
        const polRaw = await this.shopifyGraphql<{
          data?: {
            shop?: {
              shopPolicies?: Array<{
                type: string | null;
                title: string | null;
                body: string | null;
              }>;
            };
          };
        }>(
          api.shopDomain,
          api.apiVersion,
          api.token,
          `query { shop { shopPolicies { type title body } } }`,
          {},
        );
        policiesFetched = Array.isArray(polRaw?.data?.shop?.shopPolicies);
        for (const pol of polRaw?.data?.shop?.shopPolicies ?? []) {
          const text = stripHtml(pol.body).slice(0, 4000);
          if (text.length <= 20) continue;
          const title =
            pol.title ||
            (pol.type
              ? pol.type.replace(/_/g, ' ').toLowerCase()
              : 'Store policy');
          policyItems.push({
            sourceId: (pol.type || title).toLowerCase().slice(0, 191),
            title: `${title} — ${shopName || 'store'}`,
            content: `${title}\n${text}`,
          });
        }
      } catch (err) {
        policiesFetched = false;
        this.logger.warn(
          `Shopify policy fetch skipped (company ${companyId}): ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }

      const prodRes = await this.rag.indexSource(
        companyId,
        'product',
        productItems,
        sid,
      );
      // Only replace policies when the policy query actually succeeded — a
      // failed/denied fetch must not wipe the existing policy chunks.
      const polRes = policiesFetched
        ? await this.rag.indexSource(companyId, 'policy', policyItems, sid)
        : { embedded: false, indexed: 0 };

      // Embeddings worked → remove the legacy giant catalogue KB entry so it
      // isn't injected on top of retrieval.
      if (prodRes.embedded) {
        await this.aiKnowledge.deleteByTitle(
          companyId,
          'Shopify Product Catalogue (auto-synced)',
        );
        return {
          products: prodRes.indexed,
          policies: polRes.indexed,
          mode: 'rag',
        };
      }
      // Embedding call failed at runtime → fall through to keyword mode below.
    }

    // ── Fallback (keyword) mode: single compact catalogue manual entry ──────
    const lines: string[] = [];
    lines.push(
      `Product catalogue for ${shopName || 'the store'}${
        currency ? ` (prices in ${currency})` : ''
      }. Auto-synced from Shopify — do not edit by hand; re-sync to update.`,
    );
    lines.push('');
    for (const p of nodes) {
      const variants = p.variants.edges.map((v) => v.node);
      const prices = variants.map((v) => parseFloat(v.price) || 0);
      const min = prices.length ? Math.min(...prices) : 0;
      const max = prices.length ? Math.max(...prices) : 0;
      const priceStr =
        prices.length === 0
          ? 'n/a'
          : min === max
            ? `${min}`
            : `${min}–${max}`;
      const inStock = variants.some((v) => v.availableForSale);
      const desc = stripHtml(p.description).slice(0, 140);
      lines.push(
        `• ${p.title} — price ${priceStr}${currency ? ` ${currency}` : ''}; ${
          inStock ? 'in stock' : 'out of stock'
        }${p.vendor ? `; brand ${p.vendor}` : ''}${
          p.productType ? `; type ${p.productType}` : ''
        }.`,
      );
      if (variants.length > 1) {
        lines.push(
          `   Variants: ${variants
            .map((v) => {
              const pr = parseFloat(v.price);
              const ca = v.compareAtPrice ? parseFloat(v.compareAtPrice) : NaN;
              const cur = currency ? ` ${currency}` : '';
              const priceText =
                Number.isFinite(pr) && Number.isFinite(ca) && ca > pr
                  ? `${v.price}${cur} after ${Math.round(
                      (1 - pr / ca) * 100,
                    )}% discount (original price ${v.compareAtPrice}${cur})`
                  : `${v.price}${cur}`;
              return (
                `${v.title}${v.sku ? ` [${v.sku}]` : ''} = ${priceText}` +
                `${v.availableForSale ? '' : ' (out of stock)'}`
              );
            })
            .join('; ')}`,
        );
      }
      if (desc) lines.push(`   ${desc}`);
    }

    await this.aiKnowledge.upsertByTitle(
      companyId,
      'Shopify Product Catalogue (auto-synced)',
      lines.join('\n'),
    );
    return { products: nodes.length, policies: 0, mode: 'keyword' };
  }

  /**
   * Shared DraftOrderInput building (line items + shipping address) used by
   * both order creation and the shipping-rate calculation so the rates match
   * what the order will actually be.
   */
  /**
   * Exact, index-free customer lookup via `customerByIdentifier` (Admin API
   * 2024-10+). This is the RELIABLE path: Shopify's `customers(query: "phone:…")`
   * search goes through an eventually-consistent search index that frequently
   * misses an existing customer by phone — which left orders linked to NO
   * customer even when one existed. `customerByIdentifier` matches the stored
   * customer record directly. Returns null on miss / any error (best-effort).
   */
  private async lookupCustomerByIdentifier(
    api: { token: string; shopDomain: string; apiVersion: string },
    identifier: { phoneNumber: string } | { emailAddress: string },
  ): Promise<{
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    phone: string | null;
    tags: string[];
  } | null> {
    const gql = `query($id: CustomerIdentifierInput!) {
      customerByIdentifier(identifier: $id) {
        id firstName lastName email phone tags
      }
    }`;
    let res: {
      data?: {
        customerByIdentifier?: {
          id: string;
          firstName: string | null;
          lastName: string | null;
          email: string | null;
          phone: string | null;
          tags?: string[] | null;
        } | null;
      };
      errors?: Array<{ message: string }>;
    };
    try {
      res = await this.shopifyGraphql(
        api.shopDomain,
        api.apiVersion,
        api.token,
        gql,
        { id: identifier },
      );
    } catch (err) {
      this.logger.warn(
        `customerByIdentifier lookup failed (${JSON.stringify(
          identifier,
        )}): ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
    const node = res?.data?.customerByIdentifier;
    if (!node?.id) return null;
    return {
      id: node.id,
      firstName: node.firstName ?? null,
      lastName: node.lastName ?? null,
      email: node.email ?? null,
      phone: node.phone ?? null,
      tags: Array.isArray(node.tags) ? node.tags.filter(Boolean) : [],
    };
  }

  /**
   * Search the merchant's customers by email and/or phone so the agent can
   * link an order to an existing customer (no duplicates). Requires the Admin
   * token's `read_customers` scope. Phone is matched both with and without a
   * leading "+" since Shopify stores E.164 (+92…) and our contacts store
   * digits (92…).
   */
  async searchCustomer(
    companyId: number,
    params: { phone?: string; email?: string },
    storeId?: number,
  ): Promise<
    Array<{
      id: string;
      firstName: string | null;
      lastName: string | null;
      email: string | null;
      phone: string | null;
      tags: string[];
    }>
  > {
    const api = await this.requireAdminApi(companyId, storeId);
    const email = (params.email || '').trim();
    const phoneDigits = (params.phone || '').replace(/\D/g, '');

    // 1) Exact, index-free lookups first (reliable). Phone (E.164) then email.
    //    The legacy `customers(query:)` search below is an eventually-consistent
    //    index that often misses an existing customer by phone.
    if (phoneDigits) {
      const byPhone = await this.lookupCustomerByIdentifier(api, {
        phoneNumber: `+${phoneDigits}`,
      });
      if (byPhone) return [byPhone];
    }
    if (email) {
      const byEmail = await this.lookupCustomerByIdentifier(api, {
        emailAddress: email,
      });
      if (byEmail) return [byEmail];
    }

    // 2) Fall back to the search index (kept as a safety net; may miss).
    const terms: string[] = [];
    if (email) terms.push(`email:${email}`);
    if (phoneDigits) {
      terms.push(`phone:+${phoneDigits}`);
      terms.push(`phone:${phoneDigits}`);
    }
    if (!terms.length) return [];
    const gql = `query($q: String) {
      customers(first: 5, query: $q) {
        edges { node { id firstName lastName email phone tags } }
      }
    }`;
    let res: {
      data?: {
        customers?: {
          edges: Array<{
            node: {
              id: string;
              firstName: string | null;
              lastName: string | null;
              email: string | null;
              phone: string | null;
              tags?: string[] | null;
            };
          }>;
        };
      };
      errors?: Array<{ message: string }>;
    };
    try {
      res = await this.shopifyGraphql(
        api.shopDomain,
        api.apiVersion,
        api.token,
        gql,
        { q: terms.join(' OR ') },
      );
    } catch (err) {
      this.logger.warn(
        `Shopify customer search failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw new ServiceUnavailableException(
        'Could not reach Shopify to look up the customer.',
      );
    }
    if (res?.errors?.length) {
      throw new BadRequestException(
        `Shopify could not search customers (${res.errors
          .map((e) => e.message)
          .join('; ')}). Make sure the Admin token has the read_customers scope.`,
      );
    }
    return (res?.data?.customers?.edges ?? []).map((e) => ({
      id: e.node.id,
      firstName: e.node.firstName ?? null,
      lastName: e.node.lastName ?? null,
      email: e.node.email ?? null,
      phone: e.node.phone ?? null,
      tags: Array.isArray(e.node.tags) ? e.node.tags.filter(Boolean) : [],
    }));
  }

  /**
   * Current Shopify tags for the customer matching a contact's phone/email, or
   * null when there's no matching customer / Shopify isn't connected. Best-effort
   * — never throws (the inbox contact drawer calls it just to reflect tags).
   */
  async getCustomerTags(
    companyId: number,
    params: { phone?: string; email?: string },
    storeId?: number,
  ): Promise<{ customerId: string; tags: string[] } | null> {
    try {
      const matches = await this.searchCustomer(companyId, params, storeId);
      const c = matches[0];
      if (!c) return null;
      return { customerId: c.id, tags: c.tags };
    } catch {
      return null;
    }
  }

  /**
   * Make the Shopify customer's tags match `desiredTags` exactly: add the ones
   * missing on Shopify, remove the ones Shopify has that aren't in the desired
   * set. This is the write half of the merged 2-way contact↔customer tag sync.
   * Best-effort — never throws, no-ops when no customer/Shopify. Needs
   * `read_customers` + `write_customers`.
   */
  async syncCustomerTags(
    companyId: number,
    params: { phone?: string; email?: string },
    desiredTags: string[],
    storeId?: number,
  ): Promise<void> {
    try {
      const api = await this.requireAdminApi(companyId, storeId);
      const matches = await this.searchCustomer(companyId, params, storeId);
      const c = matches[0];
      if (!c) return;
      const norm = (t: string) => t.trim();
      const desired = new Set(desiredTags.map(norm).filter(Boolean));
      const current = new Set(c.tags.map(norm).filter(Boolean));
      const add = [...desired].filter((t) => !current.has(t));
      const remove = [...current].filter((t) => !desired.has(t));
      if (!add.length && !remove.length) return;
      await this.shopifyTagMutate(api, c.id, add, remove);
    } catch (err) {
      this.logger.warn(
        `syncCustomerTags failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  /**
   * Customer memory for the AI agent: the customer's saved default address +
   * recent orders, looked up by phone (best-effort, never throws). Needs the
   * Admin token's read_customers + read_orders scopes; returns `{found:false}`
   * on any miss/error so the agent can carry on without history.
   */
  async getCustomerOrders(
    companyId: number,
    phone: string,
    email?: string,
  ): Promise<{
    found: boolean;
    name?: string | null;
    email?: string | null;
    defaultAddress?: string | null;
    orders: Array<{
      name: string;
      createdAt: string;
      fulfillment?: string | null;
      financial?: string | null;
      total?: string | null;
    }>;
  }> {
    let cust:
      | { id: string; firstName: string | null; lastName: string | null }
      | undefined;
    try {
      const matches = await this.searchCustomer(companyId, { phone, email });
      cust = matches[0];
    } catch {
      return { found: false, orders: [] };
    }
    if (!cust) return { found: false, orders: [] };

    let api: Awaited<ReturnType<typeof this.requireAdminApi>>;
    try {
      api = await this.requireAdminApi(companyId);
    } catch {
      return { found: false, orders: [] };
    }
    const gql = `query($id: ID!) {
      customer(id: $id) {
        firstName lastName email
        defaultAddress { address1 address2 city province country zip }
        orders(first: 5, sortKey: CREATED_AT, reverse: true) {
          edges { node {
            name createdAt displayFulfillmentStatus displayFinancialStatus
            currentTotalPriceSet { shopMoney { amount currencyCode } }
          } }
        }
      }
    }`;
    try {
      const res = await this.shopifyGraphql<{
        data?: {
          customer?: {
            firstName: string | null;
            lastName: string | null;
            email: string | null;
            defaultAddress?: {
              address1: string | null;
              address2: string | null;
              city: string | null;
              province: string | null;
              country: string | null;
              zip: string | null;
            } | null;
            orders?: {
              edges: Array<{
                node: {
                  name: string;
                  createdAt: string;
                  displayFulfillmentStatus: string | null;
                  displayFinancialStatus: string | null;
                  currentTotalPriceSet?: {
                    shopMoney?: { amount: string; currencyCode: string };
                  } | null;
                };
              }>;
            };
          } | null;
        };
        errors?: Array<{ message: string }>;
      }>(api.shopDomain, api.apiVersion, api.token, gql, { id: cust.id });

      const c = res?.data?.customer;
      const name =
        [cust.firstName, cust.lastName].filter(Boolean).join(' ').trim() ||
        [c?.firstName, c?.lastName].filter(Boolean).join(' ').trim() ||
        null;
      if (!c) return { found: true, name, orders: [] };
      const a = c.defaultAddress;
      const defaultAddress = a
        ? [a.address1, a.address2, a.city, a.province, a.country, a.zip]
            .filter(Boolean)
            .join(', ')
        : null;
      const orders = (c.orders?.edges ?? []).map((e) => ({
        name: e.node.name,
        createdAt: e.node.createdAt,
        fulfillment: e.node.displayFulfillmentStatus,
        financial: e.node.displayFinancialStatus,
        total: e.node.currentTotalPriceSet?.shopMoney
          ? `${e.node.currentTotalPriceSet.shopMoney.amount} ${e.node.currentTotalPriceSet.shopMoney.currencyCode}`
          : null,
      }));
      return { found: true, name, email: c.email, defaultAddress, orders };
    } catch {
      return { found: true, orders: [] };
    }
  }

  /**
   * Most recent order's line items + shipping address for a customer (by phone).
   * Used by the AI repeat-order flow (Enh 6.2) + customer memory (Enh 6.3) to
   * deterministically reorder the same products to the saved address. Returns
   * `found:false` / empty `items` on any miss — never throws.
   */
  async getLastOrderItems(
    companyId: number,
    phone: string,
    email?: string,
  ): Promise<{
    found: boolean;
    name?: string;
    shipping?: {
      name?: string;
      phone?: string;
      address1?: string;
      city?: string;
      countryCode?: string;
    };
    items: Array<{ title: string; quantity: number; variantId?: string }>;
  }> {
    let cust:
      | { id: string; firstName: string | null; lastName: string | null }
      | undefined;
    try {
      const matches = await this.searchCustomer(companyId, { phone, email });
      cust = matches[0];
    } catch {
      return { found: false, items: [] };
    }
    if (!cust) return { found: false, items: [] };

    let api: Awaited<ReturnType<typeof this.requireAdminApi>>;
    try {
      api = await this.requireAdminApi(companyId);
    } catch {
      return { found: false, items: [] };
    }
    const gql = `query($id: ID!) {
      customer(id: $id) {
        firstName lastName
        orders(first: 1, sortKey: CREATED_AT, reverse: true) {
          edges { node {
            name
            shippingAddress { firstName lastName phone address1 address2 city countryCodeV2 }
            lineItems(first: 50) { edges { node { title quantity variant { id } } } }
          } }
        }
      }
    }`;
    try {
      const res = await this.shopifyGraphql<{
        data?: {
          customer?: {
            firstName: string | null;
            lastName: string | null;
            orders?: {
              edges: Array<{
                node: {
                  name: string;
                  shippingAddress?: {
                    firstName: string | null;
                    lastName: string | null;
                    phone: string | null;
                    address1: string | null;
                    address2: string | null;
                    city: string | null;
                    countryCodeV2: string | null;
                  } | null;
                  lineItems?: {
                    edges: Array<{
                      node: {
                        title: string;
                        quantity: number;
                        variant?: { id: string } | null;
                      };
                    }>;
                  };
                };
              }>;
            };
          } | null;
        };
        errors?: Array<{ message: string }>;
      }>(api.shopDomain, api.apiVersion, api.token, gql, { id: cust.id });

      const node = res?.data?.customer?.orders?.edges?.[0]?.node;
      const name =
        [cust.firstName, cust.lastName].filter(Boolean).join(' ').trim() ||
        undefined;
      if (!node) return { found: true, name, items: [] };
      const sa = node.shippingAddress;
      const shipping = sa
        ? {
            name:
              [sa.firstName, sa.lastName].filter(Boolean).join(' ').trim() ||
              undefined,
            phone: sa.phone ?? undefined,
            address1:
              [sa.address1, sa.address2].filter(Boolean).join(', ') || undefined,
            city: sa.city ?? undefined,
            countryCode: sa.countryCodeV2 ?? undefined,
          }
        : undefined;
      const items = (node.lineItems?.edges ?? [])
        .map((e) => ({
          title: e.node.title,
          quantity: e.node.quantity,
          variantId: e.node.variant?.id ?? undefined,
        }))
        .filter((i) => i.title && i.quantity > 0);
      return { found: true, name, shipping, items };
    } catch {
      return { found: true, items: [] };
    }
  }

  /**
   * Create a Shopify customer from the order fields (only after a search found
   * none — the UI enforces check-then-create). Requires `write_customers`.
   * Phone is normalized to +E.164 (Shopify rejects bare digits).
   */
  async createCustomer(
    companyId: number,
    dto: {
      customerName?: string;
      phone?: string;
      email?: string;
      address1?: string;
      city?: string;
      countryCode?: string;
    },
    storeId?: number,
  ): Promise<{
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    phone: string | null;
  }> {
    const api = await this.requireAdminApi(companyId, storeId);
    const nameParts = (dto.customerName || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const firstName = nameParts.shift();
    const lastName = nameParts.length ? nameParts.join(' ') : undefined;
    const phoneDigits = (dto.phone || '').replace(/\D/g, '');
    const email = (dto.email || '').trim();
    if (!email && !phoneDigits) {
      throw new BadRequestException(
        'A phone or email is required to create a customer.',
      );
    }
    const input: Record<string, unknown> = {};
    if (firstName) input.firstName = firstName;
    if (lastName) input.lastName = lastName;
    if (email) input.email = email;
    if (phoneDigits) input.phone = `+${phoneDigits}`;
    if (dto.address1 || dto.city) {
      const addr: Record<string, unknown> = {};
      if (firstName) addr.firstName = firstName;
      if (lastName) addr.lastName = lastName;
      if (dto.address1) addr.address1 = dto.address1;
      if (dto.city) addr.city = dto.city;
      if (phoneDigits) addr.phone = `+${phoneDigits}`;
      if (dto.countryCode) addr.countryCode = dto.countryCode.toUpperCase();
      input.addresses = [addr];
    }
    const gql = `mutation($input: CustomerInput!) {
      customerCreate(input: $input) {
        customer { id firstName lastName email phone }
        userErrors { field message }
      }
    }`;
    let res: {
      data?: {
        customerCreate?: {
          customer?: {
            id: string;
            firstName: string | null;
            lastName: string | null;
            email: string | null;
            phone: string | null;
          } | null;
          userErrors?: Array<{ message: string }>;
        };
      };
      errors?: Array<{ message: string }>;
    };
    try {
      res = await this.shopifyGraphql(
        api.shopDomain,
        api.apiVersion,
        api.token,
        gql,
        { input },
      );
    } catch (err) {
      this.logger.warn(
        `Shopify customer create failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw new ServiceUnavailableException(
        'Could not reach Shopify to create the customer.',
      );
    }
    const cust = res?.data?.customerCreate?.customer ?? null;
    if (!cust?.id) {
      const msgs =
        res?.data?.customerCreate?.userErrors ?? res?.errors ?? [];
      throw new BadRequestException(
        `Shopify could not create the customer: ${
          msgs.map((e) => e.message).join('; ') || 'unknown error'
        }. Make sure the Admin token has the write_customers scope.`,
      );
    }
    return {
      id: cust.id,
      firstName: cust.firstName ?? null,
      lastName: cust.lastName ?? null,
      email: cust.email ?? null,
      phone: cust.phone ?? null,
    };
  }

  /**
   * Best-effort: find an existing Shopify customer by phone/email, else create
   * one from the order details. Returns the customer GID or null. NEVER throws
   * — a customer-link failure (e.g. missing read_/write_customers scope) must
   * not block the order itself.
   */
  private async findOrCreateCustomer(
    companyId: number,
    dto: {
      customerName?: string;
      phone?: string;
      email?: string;
      address1?: string;
      city?: string;
      countryCode?: string;
    },
  ): Promise<string | null> {
    const phone = (dto.phone || '').trim();
    const email = (dto.email || '').trim();
    if (!phone && !email) {
      this.logger.warn(
        `findOrCreateCustomer: NO customer linked (company ${companyId}) — order has neither phone nor email`,
      );
      return null;
    }
    try {
      // searchCustomer now does an exact customerByIdentifier lookup first,
      // so an existing customer is found reliably (no more orphan orders).
      const matches = await this.searchCustomer(companyId, { phone, email });
      if (matches[0]?.id) {
        this.logger.log(
          `findOrCreateCustomer: matched existing customer ${matches[0].id} (company ${companyId}, phone=${phone || '-'}, email=${email || '-'})`,
        );
        return matches[0].id;
      }
      try {
        const created = await this.createCustomer(companyId, dto);
        return created.id ?? null;
      } catch (createErr) {
        // Shopify enforces unique phone/email. If the create is rejected
        // because the value is already taken, the customer provably exists —
        // recover the existing id via the exact lookup instead of dropping it.
        const msg =
          createErr instanceof Error ? createErr.message : String(createErr);
        if (/taken|already exist|in use/i.test(msg)) {
          const api = await this.requireAdminApi(companyId);
          const phoneDigits = phone.replace(/\D/g, '');
          const recovered =
            (phoneDigits &&
              (await this.lookupCustomerByIdentifier(api, {
                phoneNumber: `+${phoneDigits}`,
              }))) ||
            (email &&
              (await this.lookupCustomerByIdentifier(api, {
                emailAddress: email,
              }))) ||
            null;
          if (recovered?.id) {
            this.logger.log(
              `findOrCreateCustomer recovered existing customer ${recovered.id} after a unique-constraint create error (company ${companyId})`,
            );
            return recovered.id;
          }
        }
        throw createErr;
      }
    } catch (err) {
      this.logger.warn(
        `findOrCreateCustomer failed (company ${companyId}, order continues without a linked customer): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return null;
    }
  }

  /**
   * Map a manual discount to Shopify's DraftOrderAppliedDiscountInput
   * (PERCENTAGE value = percent; FIXED_AMOUNT value = amount in store
   * currency). Returns undefined for a missing/zero discount.
   */
  private mapDiscount(
    d?: {
      type: 'percentage' | 'fixed';
      value: number;
    },
    title = 'Discount',
  ): Record<string, unknown> | undefined {
    if (!d || !(Number(d.value) > 0)) return undefined;
    return {
      value: Number(d.value),
      valueType: d.type === 'percentage' ? 'PERCENTAGE' : 'FIXED_AMOUNT',
      title: title || 'Discount',
    };
  }

  /**
   * Ask Shopify to compute the AUTHORITATIVE totals for a cart + its manual
   * discounts (per-line + order-level) + shipping — via the non-persisting
   * `draftOrderCalculate`. The order form shows THESE numbers instead of doing
   * its own discount maths, so the total the agent sees always equals the order
   * Shopify actually creates (fixes divergence on fixed-amount + stacked
   * order/line discounts). Same `write_draft_orders` access the create uses.
   */
  async calculateOrder(
    companyId: number,
    dto: {
      lineItems: Array<{
        variantId?: string;
        title?: string;
        quantity: number;
        price?: number;
        lockUnitPrice?: number;
        discount?: { type: 'percentage' | 'fixed'; value: number };
      }>;
      customerName?: string;
      phone?: string;
      address1?: string;
      city?: string;
      countryCode?: string;
      orderDiscount?: { type: 'percentage' | 'fixed'; value: number; title?: string };
      shippingLine?: { title: string; price: number };
    },
    storeId?: number,
  ): Promise<{
    subtotal: number;
    discount: number;
    shipping: number;
    tax: number;
    total: number;
    currency: string | null;
    lineItems: Array<{
      title: string;
      quantity: number;
      original: number;
      discounted: number;
    }>;
  }> {
    const api = await this.requireAdminApi(companyId, storeId);
    const lockedLineItems = await this.applyPriceLocks(api, dto.lineItems);
    const base = this.buildDraftBase({ ...dto, lineItems: lockedLineItems });
    const input: Record<string, unknown> = { lineItems: base.lineItems };
    if (base.shippingAddress) input.shippingAddress = base.shippingAddress;
    const orderDisc = this.mapDiscount(dto.orderDiscount, dto.orderDiscount?.title);
    if (orderDisc) input.appliedDiscount = orderDisc;
    if (dto.shippingLine && dto.shippingLine.title) {
      input.shippingLine = {
        title: dto.shippingLine.title,
        price: Number(dto.shippingLine.price ?? 0).toFixed(2),
      };
    }

    const gql = `mutation($input: DraftOrderInput!) {
      draftOrderCalculate(input: $input) {
        calculatedDraftOrder {
          subtotalPriceSet { shopMoney { amount currencyCode } }
          totalDiscountsSet { shopMoney { amount } }
          totalShippingPriceSet { shopMoney { amount } }
          totalTaxSet { shopMoney { amount } }
          totalPriceSet { shopMoney { amount currencyCode } }
          lineItems {
            title
            quantity
            originalTotalSet { shopMoney { amount } }
            discountedTotalSet { shopMoney { amount } }
          }
        }
        userErrors { field message }
      }
    }`;
    let res: {
      data?: {
        draftOrderCalculate?: {
          calculatedDraftOrder?: Record<string, any> | null;
          userErrors?: Array<{ message: string }>;
        };
      };
      errors?: Array<{ message: string }>;
    };
    try {
      res = await this.shopifyGraphql(
        api.shopDomain,
        api.apiVersion,
        api.token,
        gql,
        { input },
      );
    } catch (err) {
      this.logger.warn(
        `Shopify order calc failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw new ServiceUnavailableException(
        'Could not reach Shopify to calculate the order.',
      );
    }
    if (res?.errors?.length) {
      throw new BadRequestException(
        `Shopify could not calculate the order (${res.errors
          .map((e) => e.message)
          .join('; ')}).`,
      );
    }
    const ue = res?.data?.draftOrderCalculate?.userErrors ?? [];
    if (ue.length) {
      throw new BadRequestException(`Shopify: ${ue.map((e) => e.message).join('; ')}`);
    }
    const c = res?.data?.draftOrderCalculate?.calculatedDraftOrder ?? {};
    const num = (x: any): number => Number(x?.shopMoney?.amount ?? 0) || 0;
    // Shopify's `subtotalPriceSet` on a calculated draft order is NET of the
    // order-level discount, so showing it beside a separate "Discount" line
    // makes the summary read `Subtotal − Discount ≠ Total`. Use the GROSS
    // subtotal (sum of each line's pre-discount original) instead, so that
    // `subtotal − discount + shipping + tax = total` always holds for the UI.
    const lineItems = (c.lineItems ?? []).map((li: any) => ({
      title: li.title,
      quantity: li.quantity,
      original: num(li.originalTotalSet),
      discounted: num(li.discountedTotalSet),
    }));
    const grossSubtotal = lineItems.reduce(
      (s: number, li: { original: number }) => s + li.original,
      0,
    );
    return {
      subtotal: grossSubtotal || num(c.subtotalPriceSet),
      discount: num(c.totalDiscountsSet),
      shipping: num(c.totalShippingPriceSet),
      tax: num(c.totalTaxSet),
      total: num(c.totalPriceSet),
      currency:
        c.totalPriceSet?.shopMoney?.currencyCode ??
        c.subtotalPriceSet?.shopMoney?.currencyCode ??
        null,
      lineItems,
    };
  }

  /**
   * Public: live unit prices for variant GIDs in a store — used to check a
   * role's discount limit against the STORE's prices, never a price the browser
   * sent. Empty map when the store can't be reached (the caller decides).
   */
  async liveVariantPrices(
    companyId: number,
    storeId: number | null | undefined,
    variantIds: string[],
  ): Promise<Map<string, number>> {
    const ids = variantIds.filter((v) => typeof v === 'string' && v.startsWith('gid://shopify/ProductVariant/'));
    if (!ids.length) return new Map();
    const api = await this.requireAdminApi(companyId, storeId ?? undefined).catch(() => null);
    if (!api) return new Map();
    return this.fetchVariantUnitPrices(api, ids);
  }

  /**
   * Fetch the LIVE unit price (store currency) for each variant GID as a
   * id→price map. A draft order always prices a variant at its live store
   * price, so a bundle / automatic cart discount the shopper had is lost unless
   * we re-apply it. Best-effort: a missing or failed lookup just yields no
   * entry, so the line keeps its live price (never throws, never blocks).
   */
  private async fetchVariantUnitPrices(
    api: { shopDomain: string; apiVersion: string; token: string },
    variantIds: string[],
  ): Promise<Map<string, number>> {
    const ids = [...new Set(variantIds.filter((v) => !!v))];
    if (!ids.length) return new Map();
    const gql = `query($ids: [ID!]!) {
      nodes(ids: $ids) { ... on ProductVariant { id price } }
    }`;
    try {
      const res = (await this.shopifyGraphql(
        api.shopDomain,
        api.apiVersion,
        api.token,
        gql,
        { ids },
      )) as {
        data?: { nodes?: Array<{ id?: string; price?: string | null } | null> };
      };
      const map = new Map<string, number>();
      for (const n of res?.data?.nodes ?? []) {
        if (n?.id && n.price != null) {
          const p = Number(n.price);
          if (Number.isFinite(p)) map.set(n.id, p);
        }
      }
      return map;
    } catch (e) {
      this.logger.warn(
        `variant price lookup failed: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
      return new Map();
    }
  }

  /**
   * Price-match abandoned-cart recovery lines. Each line's `lockUnitPrice` is
   * the unit price the shopper was quoted (carrying any bundle/automatic cart
   * discount). Because a draft order re-prices the variant at its live price,
   * we translate the gap (live − quoted) into a per-line FIXED_AMOUNT discount
   * so the created order matches the cart the shopper abandoned. Any manual
   * discount the agent set is folded in (applied on top of the quoted price).
   * Lines without a lock / variant, or whose live price can't be read, pass
   * through untouched. Returns a NEW array (dto is not mutated).
   */
  private async applyPriceLocks(
    api: { shopDomain: string; apiVersion: string; token: string },
    lineItems: Array<{
      variantId?: string;
      title?: string;
      quantity: number;
      price?: number;
      lockUnitPrice?: number;
      discount?: { type: 'percentage' | 'fixed'; value: number };
    }>,
  ): Promise<typeof lineItems> {
    const hasLock = lineItems.some(
      (li) => li.variantId && li.lockUnitPrice != null && li.lockUnitPrice >= 0,
    );
    if (!hasLock) return lineItems;
    const priceMap = await this.fetchVariantUnitPrices(
      api,
      lineItems
        .filter((li) => li.variantId && li.lockUnitPrice != null)
        .map((li) => li.variantId as string),
    );
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return lineItems.map((li) => {
      if (!li.variantId || li.lockUnitPrice == null) return li;
      const live = priceMap.get(li.variantId);
      if (live == null) return li; // couldn't read live price → leave as-is
      const liveLineTotal = live * li.quantity;
      const lockedLineTotal = li.lockUnitPrice * li.quantity;
      // An agent-set manual discount applies on TOP of the quoted price.
      let manualAmt = 0;
      if (li.discount && li.discount.value > 0) {
        manualAmt =
          li.discount.type === 'percentage'
            ? (lockedLineTotal * Math.min(li.discount.value, 100)) / 100
            : Math.min(li.discount.value, lockedLineTotal);
      }
      const netTarget = Math.max(0, lockedLineTotal - manualAmt);
      const fixed = r2(liveLineTotal - netTarget);
      // Live price already ≤ the quoted (net) target → charge live, no discount.
      if (fixed <= 0) return { ...li, discount: undefined };
      return { ...li, discount: { type: 'fixed' as const, value: fixed } };
    });
  }

  private buildDraftBase(dto: {
    lineItems: Array<{
      variantId?: string;
      title?: string;
      quantity: number;
      price?: number;
      lockUnitPrice?: number;
      discount?: { type: 'percentage' | 'fixed'; value: number };
    }>;
    customerName?: string;
    phone?: string;
    address1?: string;
    city?: string;
    countryCode?: string;
  }): { lineItems: unknown[]; shippingAddress?: Record<string, unknown> } {
    const lineItems = dto.lineItems.map((li) => {
      const item: Record<string, unknown> = li.variantId
        ? { variantId: li.variantId, quantity: li.quantity }
        : {
            title: li.title || 'Item',
            quantity: li.quantity,
            // Deprecated-but-functional Money scalar; custom fallback only.
            originalUnitPrice: Number(li.price ?? 0).toFixed(2),
          };
      const disc = this.mapDiscount(li.discount);
      if (disc) item.appliedDiscount = disc;
      return item;
    });
    const nameParts = (dto.customerName || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const firstName = nameParts.shift();
    const lastName = nameParts.length ? nameParts.join(' ') : undefined;
    const addr: Record<string, unknown> = {};
    if (firstName) addr.firstName = firstName;
    if (lastName) addr.lastName = lastName;
    if (dto.address1) addr.address1 = dto.address1;
    if (dto.city) addr.city = dto.city;
    if (dto.phone) addr.phone = dto.phone;
    if (dto.countryCode) addr.countryCode = dto.countryCode.toUpperCase();
    return {
      lineItems,
      shippingAddress: Object.keys(addr).length ? addr : undefined,
    };
  }

  /**
   * Calculate the shipping rates Shopify offers for this cart + destination
   * (the store's own shipping zones/rates), so the agent picks a real rate
   * rather than guessing. `draftOrderCalculate` is non-persisting; needs the
   * same write_draft_orders access the order create already uses. Returns []
   * (not an error) when the store offers no rate for the destination.
   */
  async getShippingRates(
    companyId: number,
    dto: {
      lineItems: Array<{
        variantId?: string;
        title?: string;
        quantity: number;
        price?: number;
        lockUnitPrice?: number;
        discount?: { type: 'percentage' | 'fixed'; value: number };
      }>;
      customerName?: string;
      phone?: string;
      address1?: string;
      city?: string;
      countryCode?: string;
    },
    storeId?: number,
  ): Promise<
    Array<{
      handle: string;
      title: string;
      amount: string;
      currencyCode: string;
    }>
  > {
    const api = await this.requireAdminApi(companyId, storeId);
    const lockedLineItems = await this.applyPriceLocks(api, dto.lineItems);
    const base = this.buildDraftBase({ ...dto, lineItems: lockedLineItems });
    const input: Record<string, unknown> = { lineItems: base.lineItems };
    if (base.shippingAddress) input.shippingAddress = base.shippingAddress;

    const gql = `mutation($input: DraftOrderInput!) {
      draftOrderCalculate(input: $input) {
        calculatedDraftOrder {
          availableShippingRates {
            handle
            title
            price { amount currencyCode }
          }
        }
        userErrors { field message }
      }
    }`;
    let res: {
      data?: {
        draftOrderCalculate?: {
          calculatedDraftOrder?: {
            availableShippingRates?: Array<{
              handle: string;
              title: string;
              price: { amount: string; currencyCode: string };
            }>;
          } | null;
          userErrors?: Array<{ message: string }>;
        };
      };
      errors?: Array<{ message: string }>;
    };
    try {
      res = await this.shopifyGraphql(
        api.shopDomain,
        api.apiVersion,
        api.token,
        gql,
        { input },
      );
    } catch (err) {
      this.logger.warn(
        `Shopify shipping calc failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw new ServiceUnavailableException(
        'Could not reach Shopify to calculate shipping.',
      );
    }
    if (res?.errors?.length) {
      throw new BadRequestException(
        `Shopify could not calculate shipping (${res.errors
          .map((e) => e.message)
          .join('; ')}).`,
      );
    }
    const ue = res?.data?.draftOrderCalculate?.userErrors ?? [];
    if (ue.length) {
      throw new BadRequestException(
        `Shopify shipping error: ${ue.map((e) => e.message).join('; ')}`,
      );
    }
    const rates =
      res?.data?.draftOrderCalculate?.calculatedDraftOrder
        ?.availableShippingRates ?? [];
    return rates.map((r) => ({
      handle: r.handle,
      title: r.title,
      amount: r.price.amount,
      currencyCode: r.price.currencyCode,
    }));
  }

  /** Normalize a Shopify discount node into our StoreDiscount. Only the "basic"
   *  code/automatic discounts carry a single %/amount we can translate; anything
   *  else (BXGY, free-shipping, tiered) → appliesSimple:false. */
  private normalizeDiscount(id: string, d: any): StoreDiscount | null {
    const typename = d?.__typename;
    const title = d?.title ?? 'Discount';
    const code = d?.codes?.edges?.[0]?.node?.code ?? null;
    const status = d?.status ?? null;
    if (status && status !== 'ACTIVE') return null; // active discounts only
    const simpleType =
      typename === 'DiscountCodeBasic' || typename === 'DiscountAutomaticBasic';
    if (!simpleType) {
      return {
        id,
        title,
        code,
        valueType: null,
        value: null,
        appliesSimple: false,
        summary: `${title} — not a simple %/amount discount`,
      };
    }
    const v = d?.customerGets?.value;
    if (v?.__typename === 'DiscountPercentage' && v.percentage != null) {
      // Shopify returns a fraction (0.1 = 10%); normalize to 0–100.
      const pct = Number(v.percentage) <= 1 ? Number(v.percentage) * 100 : Number(v.percentage);
      const rounded = Math.round(pct * 100) / 100;
      return {
        id,
        title,
        code,
        valueType: 'percentage',
        value: rounded,
        appliesSimple: true,
        summary: `${rounded}% off`,
      };
    }
    if (v?.__typename === 'DiscountAmount' && v.amount?.amount != null) {
      const amt = Number(v.amount.amount) || 0;
      return {
        id,
        title,
        code,
        valueType: 'fixed',
        value: amt,
        appliesSimple: true,
        summary: `${amt} off`,
      };
    }
    return {
      id,
      title,
      code,
      valueType: null,
      value: null,
      appliesSimple: false,
      summary: title,
    };
  }

  /** The store's active discounts (code + automatic) for the order-form picker.
   *  Simple %/amount ones can be applied; complex ones are shown but flagged. */
  async listStoreDiscounts(companyId: number, storeId?: number): Promise<StoreDiscount[]> {
    const api = await this.requireAdminApi(companyId, storeId);
    const gql = `query {
      discountNodes(first: 100) {
        edges { node {
          id
          discount {
            __typename
            ... on DiscountCodeBasic {
              title status
              codes(first: 1) { edges { node { code } } }
              customerGets { value { __typename
                ... on DiscountPercentage { percentage }
                ... on DiscountAmount { amount { amount } }
              } }
            }
            ... on DiscountAutomaticBasic {
              title status
              customerGets { value { __typename
                ... on DiscountPercentage { percentage }
                ... on DiscountAmount { amount { amount } }
              } }
            }
          }
        } }
      }
    }`;
    let res: any;
    try {
      res = await this.shopifyGraphql(api.shopDomain, api.apiVersion, api.token, gql, {});
    } catch (err) {
      this.logger.warn(
        `Shopify listStoreDiscounts failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return [];
    }
    const edges = res?.data?.discountNodes?.edges ?? [];
    const out: StoreDiscount[] = [];
    for (const e of edges) {
      const norm = this.normalizeDiscount(e?.node?.id, e?.node?.discount);
      if (norm) out.push(norm);
    }
    return out;
  }

  /** Validate a typed discount CODE against the store; 404 if none/inactive. */
  async lookupStoreDiscount(companyId: number, code: string): Promise<StoreDiscount> {
    const clean = (code || '').trim();
    if (!clean) throw new BadRequestException('Enter a discount code.');
    const api = await this.requireAdminApi(companyId);
    const gql = `query($code: String!) {
      codeDiscountNodeByCode(code: $code) {
        id
        codeDiscount {
          __typename
          ... on DiscountCodeBasic {
            title status
            codes(first: 1) { edges { node { code } } }
            customerGets { value { __typename
              ... on DiscountPercentage { percentage }
              ... on DiscountAmount { amount { amount } }
            } }
          }
        }
      }
    }`;
    let res: any;
    try {
      res = await this.shopifyGraphql(api.shopDomain, api.apiVersion, api.token, gql, {
        code: clean,
      });
    } catch {
      throw new ServiceUnavailableException('Could not reach Shopify to check the code.');
    }
    const node = res?.data?.codeDiscountNodeByCode;
    if (!node?.codeDiscount) {
      throw new NotFoundException(`No active discount found for "${clean}".`);
    }
    const norm = this.normalizeDiscount(node.id, node.codeDiscount);
    if (!norm) throw new NotFoundException(`"${clean}" isn't a usable discount.`);
    norm.code = clean; // preserve the exact code the agent typed
    return norm;
  }

  /**
   * Edit an order's shipping address in Shopify (orderUpdate) AND mirror the
   * change locally so the fulfilment queue / booking uses the corrected address
   * immediately. Writes only — reads stay PII-gated, but write_orders is enough
   * to correct an address. Surfaces Shopify userErrors as a clean 4xx.
   */
  async updateOrderAddress(
    companyId: number,
    dto: {
      orderGid: string;
      name?: string;
      phone?: string;
      email?: string;
      address1?: string;
      address2?: string;
      city?: string;
      countryCode?: string;
      zip?: string;
    },
    userId?: number,
  ): Promise<{ ok: true }> {
    // Same lock as item edits: once a courier holds the parcel, changing the
    // address here would never reach the courier (no courier has an update API).
    await this.assertOrderNotBooked(companyId, dto.orderGid);
    // Multi-Store: write to THIS order's own store, not the primary.
    const isWoo = WooCommerceService.isWooGid(dto.orderGid);
    const api = isWoo
      ? null
      : await this.requireAdminApi(companyId, await this.storeIdForOrderGid(companyId, dto.orderGid));
    const name = (dto.name ?? '').trim();
    const [firstName, ...rest] = name.split(/\s+/).filter(Boolean);
    const lastName = rest.join(' ');
    const shippingAddress: Record<string, unknown> = {};
    if (firstName) shippingAddress.firstName = firstName;
    if (lastName) shippingAddress.lastName = lastName;
    if (dto.address1 != null) shippingAddress.address1 = dto.address1;
    if (dto.address2 != null) shippingAddress.address2 = dto.address2;
    if (dto.city != null) shippingAddress.city = dto.city;
    if (dto.phone) shippingAddress.phone = dto.phone;
    if (dto.countryCode) shippingAddress.countryCode = dto.countryCode.toUpperCase();
    if (dto.zip != null) shippingAddress.zip = dto.zip;
    const email = (dto.email ?? '').trim();
    // Order email lives on the order itself, not the shipping address.
    const input: Record<string, unknown> = { id: dto.orderGid };
    if (Object.keys(shippingAddress).length) input.shippingAddress = shippingAddress;
    if (email) input.email = email;
    if (!input.shippingAddress && !input.email) {
      throw new BadRequestException('No fields to update.');
    }

    if (!api) {
      try {
        await this.woo.updateAddress(companyId, dto.orderGid, dto);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Woo order address update failed (company ${companyId}): ${msg}`);
        throw new BadRequestException(`WooCommerce did not accept the address: ${msg}`);
      }
    } else {
    const gql = `mutation($input: OrderInput!) {
      orderUpdate(input: $input) {
        order { id }
        userErrors { field message }
      }
    }`;
    let res: {
      data?: {
        orderUpdate?: {
          order?: { id: string } | null;
          userErrors?: Array<{ message: string }>;
        };
      };
      errors?: Array<{ message: string }>;
    };
    try {
      res = await this.shopifyGraphql(api.shopDomain, api.apiVersion, api.token, gql, {
        input,
      });
    } catch (err) {
      this.logger.warn(
        `Shopify order address update failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw new ServiceUnavailableException('Could not reach Shopify to update the address.');
    }
    const ue = res?.data?.orderUpdate?.userErrors ?? [];
    if (ue.length || !res?.data?.orderUpdate?.order?.id) {
      throw new BadRequestException(
        ue.map((e) => e.message).filter(Boolean).join('; ') ||
          res?.errors?.map((e) => e.message).join('; ') ||
          'Shopify rejected the address update.',
      );
    }
    }

    // Mirror the corrected address locally (targeted, tenant-scoped — never
    // creates a row, never touches other fields). Name/phone only overwrite
    // when supplied.
    await this.prisma.shopifyOrder
      .updateMany({
        where: { company_id: companyId, shopify_order_gid: dto.orderGid },
        data: {
          ...(name ? { customer_name: name } : {}),
          ...(dto.phone ? { phone: dto.phone } : {}),
          ...(email ? { email } : {}),
          ...(dto.address1 != null ? { address1: dto.address1 } : {}),
          ...(dto.address2 != null ? { address2: dto.address2 } : {}),
          ...(dto.city != null ? { city: dto.city } : {}),
          ...(dto.countryCode ? { country_code: dto.countryCode.toUpperCase() } : {}),
          synced_at: new Date(),
        },
      })
      .catch((e: unknown) =>
        this.logger.warn(
          `Order address mirror update failed (company ${companyId}, ${dto.orderGid}): ${
            e instanceof Error ? e.message : String(e)
          }`,
        ),
      );

    // An address-issue row (not yet at a courier) keeps a destination snapshot
    // that labels/loadsheets prefer — keep it in step with the correction.
    if (dto.address1 != null || dto.address2 != null || dto.city != null) {
      const fresh = await this.prisma.shopifyOrder
        .findFirst({
          where: { company_id: companyId, shopify_order_gid: dto.orderGid },
          select: { city: true, address1: true, address2: true },
        })
        .catch(() => null);
      if (fresh) {
        await this.prisma.shipment
          .updateMany({
            where: {
              company_id: companyId,
              shopify_order_gid: dto.orderGid,
              status: 'address_issue',
              courier_tracking_number: null,
            },
            data: {
              destination_city: fresh.city,
              destination_address: [fresh.address1, fresh.address2].filter(Boolean).join(', '),
            },
          })
          .catch(() => undefined);
      }
    }
    this.afterOrderMutated(companyId, dto.orderGid);

    // Keep the CRM contact's address in sync with the correction (match by the
    // order's phone → contact; only when we have an address + a phone to match).
    const contactAddress =
      [dto.address1, dto.address2].filter(Boolean).join(', ') || null;
    if (dto.phone && (contactAddress || dto.city)) {
      const digits = dto.phone.replace(/\D/g, '').slice(-10);
      if (digits.length >= 7) {
        await this.prisma.contact
          .updateMany({
            where: { company_id: companyId, phone: { contains: digits }, deleted_at: null },
            data: {
              ...(contactAddress ? { address: contactAddress } : {}),
              ...(dto.city ? { city: dto.city } : {}),
            },
          })
          .catch(() => undefined);
      }
    }

    // Attribute the address correction to the agent (Agent Performance report).
    void this.agentActivity.record(companyId, userId, 'address_corrected', {
      orderGid: dto.orderGid,
    });
    return { ok: true };
  }

  /**
   * Fetch an order's current line items for the in-app item editor. Line items
   * are NOT PII, so any authed tenant user may read them. Used to render the
   * edit modal before committing changes back to Shopify.
   */
  /** The connected store an order belongs to (null for legacy single-store). */
  async orderStoreId(companyId: number, orderGid: string): Promise<number | null> {
    const o = await this.prisma.shopifyOrder
      .findFirst({ where: { company_id: companyId, shopify_order_gid: orderGid }, select: { shopify_store_id: true } })
      .catch(() => null);
    return o?.shopify_store_id ?? null;
  }

  async getOrderEditableItems(
    companyId: number,
    orderGid: string,
  ): Promise<{
    fulfillmentStatus: string;
    editable: boolean;
    currency: string;
    items: Array<{
      lineItemId: string;
      variantId: string | null;
      title: string;
      variantTitle: string | null;
      quantity: number;
      /** GROSS per-unit price (pre-discount) — the discount is returned separately. */
      price: string | null;
      /** ALL discounts on the line (manual, coupon, whole-order share). */
      discountAmount: number;
      /** The part of it that can't be changed here (coupon / whole-order discount). */
      lockedDiscount?: number;
      image: string | null;
    }>;
    /** Bundles on the order; their lines are also in `items`. */
    bundles: EditorBundle[];
    /** The order's current shipping charge, if any (editable). */
    shipping: { title: string; amount: number } | null;
    /** Shipping destination, for the rate picker. */
    shippingAddress: { address1: string | null; city: string | null; countryCode: string | null } | null;
    /** Set when editing is blocked (e.g. a booked shipment); the UI shows this. */
    blockedReason: string | null;
    /** The order's authoritative current total (incl. order-level discounts). */
    currentTotal: number | null;
    /** What the courier collects now (after an advance kept in CodesApp). */
    currentCollect: number | null;
  }> {
    const ctx = await this.orderEditContext(companyId, orderGid);
    if (WooCommerceService.isWooGid(orderGid)) {
      const [blockedReason, o] = await Promise.all([
        this.getActiveShipmentStatus(companyId, orderGid),
        this.woo.editableItems(companyId, orderGid),
      ]);
      const { status, ...rest } = o;
      return {
        ...rest,
        bundles: [],
        currentCollect: null,
        fulfillmentStatus: o.editable ? 'UNFULFILLED' : status.toUpperCase(),
        editable: o.editable && !blockedReason,
        blockedReason: blockedReason ?? (o.editable ? null : `This order is ${status} in WooCommerce, so its items can't be changed.`),
      };
    }
    // If a courier shipment is already booked, items must not be edited (the slip
    // would diverge) — surface it so the editor opens read-only with the reason.
    const bookedStatus = await this.getActiveShipmentStatus(companyId, orderGid);
    // Multi-Store: read from THIS order's own store, not the primary.
    const api = await this.requireAdminApi(companyId, await this.storeIdForOrderGid(companyId, orderGid));
    const query = (withGroups: boolean) => `query($id: ID!) {
      order(id: $id) {
        displayFulfillmentStatus
        currencyCode
        currentTotalPriceSet { shopMoney { amount } }
        totalOutstandingSet { shopMoney { amount } }
        shippingLine { title discountedPriceSet { shopMoney { amount } } }
        shippingAddress { address1 city countryCodeV2 }
        billingAddress { address1 city countryCodeV2 }
        lineItems(first: 100) {
          edges { node {
            id title variantTitle quantity currentQuantity
            image { url(transform: { maxWidth: 240, maxHeight: 240, preferredContentType: JPG }) }
            variant { id price }
            originalUnitPriceSet { shopMoney { amount } }
            discountedUnitPriceSet { shopMoney { amount } }
            discountedUnitPriceAfterAllDiscountsSet { shopMoney { amount } }
            discountAllocations {
              allocatedAmountSet { shopMoney { amount } }
              discountApplication { __typename targetSelection }
            }
            ${withGroups ? 'lineItemGroup { id title quantity variantId }' : ''}
          } }
        }
      }
    }`;
    type Money = { shopMoney?: { amount?: string | null } } | null;
    type Addr = { address1?: string | null; city?: string | null; countryCodeV2?: string | null } | null;
    type Node = {
      id: string;
      title?: string | null;
      variantTitle?: string | null;
      quantity?: number | null;
      currentQuantity?: number | null;
      image?: { url?: string | null } | null;
      variant?: { id?: string | null; price?: string | null } | null;
      originalUnitPriceSet?: Money;
      discountedUnitPriceSet?: Money;
      discountedUnitPriceAfterAllDiscountsSet?: Money;
      discountAllocations?: Array<{
        allocatedAmountSet?: Money;
        discountApplication?: { __typename?: string; targetSelection?: string | null } | null;
      }> | null;
      lineItemGroup?: { id: string; title?: string | null; quantity?: number | null; variantId?: string | null } | null;
    };
    type Res = {
      data?: {
        order?: {
          displayFulfillmentStatus?: string | null;
          currencyCode?: string | null;
          currentTotalPriceSet?: Money;
          totalOutstandingSet?: Money;
          shippingLine?: { title?: string | null; discountedPriceSet?: Money } | null;
          shippingAddress?: Addr;
          billingAddress?: Addr;
          lineItems?: { edges?: Array<{ node?: Node }> };
        } | null;
      };
      errors?: Array<{ message: string }>;
    };
    const ask = (withGroups: boolean) =>
      this.shopifyGraphql<Res>(api.shopDomain, api.apiVersion, api.token, query(withGroups), { id: orderGid });
    let res = await ask(true);
    // A store on an older Shopify API version has no line item groups.
    if (!res?.data?.order && res?.errors?.some((e) => /lineItemGroup/i.test(e.message))) res = await ask(false);
    const order = res?.data?.order;
    if (!order) throw new NotFoundException('Order not found in Shopify.');
    const disp = (order.displayFulfillmentStatus ?? '').toLowerCase();
    const open = disp === '' || disp === 'unfulfilled';
    const num = (s?: Money): number => {
      const n = s?.shopMoney?.amount != null ? parseFloat(s.shopMoney.amount) : NaN;
      return Number.isFinite(n) ? n : 0;
    };
    const addr = deliveryAddress(order.shippingAddress, order.billingAddress);
    const nodes = (order.lineItems?.edges ?? []).map((e) => e.node!).filter((n) => !!n?.id);
    const total = order.currentTotalPriceSet?.shopMoney?.amount != null ? num(order.currentTotalPriceSet) : null;
    return {
      fulfillmentStatus: disp || 'unfulfilled',
      // Editing a fulfilled order is refused by Shopify — only offer it while
      // still unfulfilled AND no courier shipment is booked yet.
      editable: open && !bookedStatus,
      blockedReason:
        bookedStatus ??
        (open ? null : `Shopify shows this order as ${disp.replace(/_/g, ' ')} — only unfulfilled orders can be edited.`),
      currentTotal: total,
      currentCollect:
        order.totalOutstandingSet?.shopMoney?.amount != null
          ? codToCollect(num(order.totalOutstandingSet), total, ctx.advance)
          : null,
      currency: order.currencyCode ?? 'PKR',
      bundles: bundlesOnOrder(
        nodes.map((n) => ({
          lineItemId: n.id,
          variantId: n.variant?.id ?? null,
          title: n.title ?? 'Item',
          quantity: n.currentQuantity ?? n.quantity ?? 0,
          originalQuantity: n.quantity ?? 0,
          unitPrice: num(n.originalUnitPriceSet),
          shopPrice: n.variant?.price != null ? parseFloat(n.variant.price) || null : null,
          group: n.lineItemGroup?.id
            ? {
                id: n.lineItemGroup.id,
                title: n.lineItemGroup.title ?? 'Bundle',
                quantity: n.lineItemGroup.quantity ?? 1,
                variantId: n.lineItemGroup.variantId ?? null,
              }
            : null,
        })),
        ctx.bundles,
      ),
      items: nodes
        .map((n) => {
          const qty = n.currentQuantity ?? n.quantity ?? 0;
          // ALL allocations count: `discountedUnitPriceSet` leaves out coupons
          // and whole-order discounts. Fall back to it only without allocations.
          const sum = (only?: boolean) =>
            discountOnUnits(
              // The coupon part is a plain share; only the whole discount has an exact figure.
              only ? { quantity: n.quantity } : n,
              (n.discountAllocations ?? [])
                .filter((a) => !only || !isEditableDiscount(a.discountApplication?.__typename, a.discountApplication?.targetSelection))
                .reduce((s, a) => s + num(a.allocatedAmountSet), 0),
              qty,
            );
          const all = sum();
          return {
            lineItemId: n.id,
            variantId: n.variant?.id ?? null,
            title: n.title ?? 'Item',
            variantTitle: n.variantTitle && n.variantTitle !== 'Default Title' ? n.variantTitle : null,
            quantity: qty,
            price: n.originalUnitPriceSet?.shopMoney?.amount ?? n.variant?.price ?? null,
            discountAmount:
              all > 0 ? round2(all) : Math.max(0, round2((num(n.originalUnitPriceSet) - num(n.discountedUnitPriceSet)) * qty)),
            lockedDiscount: round2(sum(true)),
            image: n.image?.url ?? null,
          };
        })
        // Drop lines a previous order-edit removed (currentQuantity 0).
        .filter((it) => it.quantity > 0),
      shipping: order.shippingLine
        ? { title: order.shippingLine.title ?? 'Shipping', amount: num(order.shippingLine.discountedPriceSet) }
        : null,
      shippingAddress: addr
        ? { address1: addr.address1 ?? null, city: addr.city ?? null, countryCode: addr.countryCodeV2 ?? null }
        : null,
    };
  }

  /**
   * Expand any native-bundle variant in `adds` into its component line items,
   * replicating what Shopify's storefront bundle function does at checkout.
   *
   * Shopify's Order Editing API REJECTS adding a bundle variant directly
   * ("Bundles can't be added to orders"). So when an agent adds a bundle, we
   * fetch its component variants + the bundle's own price, add each COMPONENT
   * instead, and distribute the bundle price across the components proportionally
   * to each component's catalog price (how the checkout allocates it) via a
   * per-line discount. Result: the same component lines, the same bundle
   * subtotal, and correct inventory deduction. (The cosmetic "Part of: <bundle>"
   * group label can't be reproduced — the order-edit API has no field for it.)
   *
   * Non-bundle adds pass through as plain `variant` adds. A bundle whose
   * components CANNOT be resolved is routed to a priced `custom` line (never
   * raw-added — Shopify would reject it) so the edit always succeeds. On a
   * lookup failure we fall back to plain variant adds (best-effort).
   */
  private async expandBundleAdds(
    api: Awaited<ReturnType<ShopifyService['requireAdminApi']>>,
    adds: NonNullable<OrderItemChanges['adds']>,
  ): Promise<ExpandedAdd[]> {
    if (!adds.length) return [];
    const info = await this.lookupBundles(api, adds.map((a) => a.variantId)).catch((e: unknown) => {
      // Can't classify: add as plain variants. A real bundle is then refused by
      // Shopify with a clear message, never a silent bad commit.
      this.logger.warn(`Bundle lookup failed: ${e instanceof Error ? e.message : String(e)}. Adding as-is.`);
      return new Map<string, { isBundle: boolean; price: number; title: string; parts: PricedPart[] }>();
    });
    const out: ExpandedAdd[] = [];
    adds.forEach((a, i) => {
      const ref = `add:${i}`;
      const sets = Math.floor(a.quantity);
      if (!(sets > 0) || !a.variantId) return;
      const b = info.get(a.variantId);
      if (!b?.isBundle) {
        out.push({ ref, kind: 'variant', variantId: a.variantId, quantity: sets, discountAmount: a.discountAmount });
        return;
      }
      if (!b.parts.length) {
        // Unresolvable bundle: one priced custom line (no stock movement).
        out.push({ ref, kind: 'custom', title: b.title, price: b.price, quantity: sets, discountAmount: a.discountAmount });
        return;
      }
      const rows = b.parts
        .map((p) => ({ p, quantity: Math.max(0, p.qty * sets - Math.max(0, Math.floor(Number(a.less?.[p.variantId]) || 0))) }))
        .filter((r) => r.quantity > 0);
      // The agent's own discount on the bundle is shared by value.
      const value = rows.reduce((s, r) => s + r.p.net * r.quantity, 0);
      const extra = Math.min(value, Math.max(0, a.discountAmount ?? 0));
      for (const { p, quantity } of rows) {
        const share = value > 0 ? (extra * p.net * quantity) / value : 0;
        out.push({
          ref,
          kind: 'variant',
          variantId: p.variantId,
          quantity,
          discountAmount: round2((p.price - p.net) * quantity + share),
          bundle: { key: ref, variantId: a.variantId, title: b.title, price: b.price, part: p },
        });
      }
    });
    return out;
  }

  /** Which variants are bundles, with their parts priced inside the bundle. */
  private async lookupBundles(
    api: Awaited<ReturnType<ShopifyService['requireAdminApi']>>,
    variantIds: string[],
  ): Promise<Map<string, { isBundle: boolean; price: number; title: string; parts: PricedPart[] }>> {
    const out = new Map<string, { isBundle: boolean; price: number; title: string; parts: PricedPart[] }>();
    const ids = [...new Set(variantIds.filter((v) => /^gid:\/\/shopify\/ProductVariant\/\d+$/.test(v ?? '')))].slice(0, 50);
    if (!ids.length) return out;
    type V = { id: string; title?: string | null; price?: string | null; product?: { title?: string | null } | null };
    const nameOf = (v?: V | null) =>
      [v?.product?.title?.trim(), v?.title && v.title !== 'Default Title' ? v.title : ''].filter(Boolean).join(' - ');
    const res = await this.shopifyGraphql<{
      data?: {
        nodes?: Array<
          | (V & {
              requiresComponents?: boolean | null;
              productVariantComponents?: { edges: Array<{ node: { quantity: number | null; productVariant: V | null } }> } | null;
            })
          | null
        >;
      };
      errors?: Array<{ message: string }>;
    }>(
      api.shopDomain,
      api.apiVersion,
      api.token,
      `query($ids: [ID!]!) {
        nodes(ids: $ids) {
          ... on ProductVariant {
            id title price requiresComponents
            product { title }
            productVariantComponents(first: 20) {
              edges { node { quantity productVariant { id title price product { title } } } }
            }
          }
        }
      }`,
      { ids },
    );
    if (!res?.data?.nodes) throw new Error(res?.errors?.map((e) => e.message).join('; ') || 'no answer');
    for (const n of res.data.nodes) {
      if (!n?.id) continue;
      const price = parseFloat(n.price ?? '') || 0;
      const parts = (n.productVariantComponents?.edges ?? [])
        .filter((e) => e.node.productVariant?.id)
        .map((e) => ({
          variantId: e.node.productVariant!.id,
          title: nameOf(e.node.productVariant) || 'Item',
          qty: Math.max(1, Number(e.node.quantity ?? 1) || 1),
          price: parseFloat(e.node.productVariant!.price ?? '') || 0,
        }));
      out.set(n.id, {
        isBundle: !!n.requiresComponents || parts.length > 0,
        price,
        title: nameOf(n) || 'Bundle',
        parts: priceBundleParts(price, parts),
      });
    }
    return out;
  }

  /** What is inside each bundle, for the item editor ({variantId: {...}}). */
  async bundleParts(companyId: number, variantIds: string[], storeId?: number) {
    const api = await this.requireAdminApi(companyId, storeId);
    const map = await this.lookupBundles(api, variantIds).catch(() => null);
    return Object.fromEntries(
      [...(map ?? [])]
        .filter(([, b]) => b.isBundle && b.parts.length)
        .map(([id, b]) => [id, { title: b.title, price: b.price, parts: b.parts }]),
    );
  }

  /**
   * Stage an order edit in Shopify WITHOUT committing and read back the totals
   * it would give, plus every part Shopify refuses. {@link editOrderItems}
   * commits the session, {@link previewOrderItemsEdit} drops it.
   *
   * Discounts are absolute LINE targets; Shopify takes them PER UNIT (order-edit.ts).
   * Shipping can only be ADDED: Shopify can't change the original charge.
   * Steps are sent as a few combined requests (an order discount on 5 lines used
   * to take 10 seconds, one request per step).
   */
  private async stageOrderEdit(
    api: Awaited<ReturnType<ShopifyService['requireAdminApi']>>,
    orderGid: string,
    changes: OrderItemChanges,
    bundles: StoredBundle[] = [],
  ): Promise<{
    calcId: string;
    issues: OrderEditIssue[];
    added: AddedLine[];
    lineIds: string[];
    totals: { subtotal: number | null; total: number | null; outstanding: number | null; currency: string };
  }> {
    const g = <T>(query: string, variables: Record<string, unknown>) =>
      this.shopifyGraphql<T>(api.shopDomain, api.apiVersion, api.token, query, variables);
    type Money = { shopMoney?: { amount?: string | null; currencyCode?: string | null } } | null;
    type CalcTotals = { subtotalPriceSet?: Money; totalPriceSet?: Money; totalOutstandingSet?: Money };
    type CalcLine = {
      id: string;
      title?: string | null;
      quantity?: number | null;
      variant?: { id?: string | null } | null;
      calculatedDiscountAllocations?: Array<{
        allocatedAmountSet?: Money;
        discountApplication?: { __typename?: string; id?: string | null; targetSelection?: string | null } | null;
      }> | null;
    };
    type OrderLine = { id: string; title?: string | null; variant?: { id?: string | null } | null };
    const TOTALS = `subtotalPriceSet { shopMoney { amount currencyCode } }
      totalPriceSet { shopMoney { amount currencyCode } }
      totalOutstandingSet { shopMoney { amount } }`;
    const num = (m?: Money): number | null => {
      const n = m?.shopMoney?.amount != null ? parseFloat(m.shopMoney.amount) : NaN;
      return Number.isFinite(n) ? n : null;
    };

    const [begin, orderRes, expanded] = await Promise.all([
      g<{
        data?: {
          orderEditBegin?: {
            calculatedOrder?: ({ id: string; lineItems?: { edges?: Array<{ node?: CalcLine }> } } & CalcTotals) | null;
            userErrors?: Array<{ message: string }>;
          };
        };
      }>(
        `mutation($id: ID!) {
          orderEditBegin(id: $id) {
            calculatedOrder {
              id
              ${TOTALS}
              lineItems(first: 100) { edges { node {
                id title quantity variant { id }
                calculatedDiscountAllocations {
                  allocatedAmountSet { shopMoney { amount } }
                  discountApplication { __typename id targetSelection }
                }
              } } }
            }
            userErrors { field message }
          }
        }`,
        { id: orderGid },
      ),
      g<{ data?: { order?: { lineItems?: { edges?: Array<{ node?: OrderLine }> } } } }>(
        `query($id: ID!) { order(id: $id) { lineItems(first: 100) { edges { node { id title variant { id } } } } } }`,
        { id: orderGid },
      ).catch(() => null),
      this.expandBundleAdds(api, changes.adds ?? []),
    ]);
    const co = begin?.data?.orderEditBegin?.calculatedOrder;
    if (!co?.id) {
      throw new BadRequestException(
        begin?.data?.orderEditBegin?.userErrors?.map((e) => e.message).join('; ') ||
          'Shopify could not start the order edit (already fulfilled?).',
      );
    }
    const calcId = co.id;
    let lastCalc: CalcTotals = co;
    const currencyCode = co.totalPriceSet?.shopMoney?.currencyCode ?? co.subtotalPriceSet?.shopMoney?.currencyCode ?? 'PKR';
    const issues: OrderEditIssue[] = [];

    // The calculated order has no link back to the order's own line ids, but at
    // the start both lists are in the same order: pair by position and verify.
    // Any mismatch -> match by variant/title instead.
    const calcLines = (co.lineItems?.edges ?? []).map((e) => e.node!).filter(Boolean);
    const orderLines = (orderRes?.data?.order?.lineItems?.edges ?? []).map((e) => e.node).filter((n): n is OrderLine => !!n?.id);
    const byLineItemId = new Map<string, CalcLine>();
    if (
      orderLines.length === calcLines.length &&
      calcLines.every((c, i) => (c.variant?.id ?? '') === (orderLines[i].variant?.id ?? '') && (c.title ?? '') === (orderLines[i].title ?? ''))
    ) {
      calcLines.forEach((c, i) => byLineItemId.set(orderLines[i].id, c));
    }
    const pool = calcLines.filter((c) => (c.quantity ?? 1) > 0);

    // One combined request per batch; aliases run in order.
    type Op = { ref: string | null; name: string; args: Record<string, [type: string, value: unknown]>; line?: boolean };
    type OpRes = {
      calculatedOrder?: CalcTotals | null;
      calculatedLineItem?: { id?: string | null } | null;
      userErrors?: Array<{ message?: string | null }>;
    };
    const run = async (ops: Op[]): Promise<Array<OpRes | null>> => {
      const results: Array<OpRes | null> = [];
      for (let at = 0; at < ops.length; at += 15) {
        const batch = ops.slice(at, at + 15);
        const decl: string[] = ['$id: ID!'];
        const vars: Record<string, unknown> = { id: calcId };
        const body = batch.map((op, i) => {
          const args = Object.entries(op.args).map(([k, [type, value]], j) => {
            decl.push(`$v${i}_${j}: ${type}`);
            vars[`v${i}_${j}`] = value;
            return `${k}: $v${i}_${j}`;
          });
          return `m${i}: ${op.name}(id: $id, ${args.join(', ')}) {
            ${op.line ? 'calculatedLineItem { id }' : ''} calculatedOrder { ${TOTALS} } userErrors { message }
          }`;
        });
        const r = await g<{ data?: Record<string, OpRes | null> | null; errors?: Array<{ message: string }> }>(
          `mutation(${decl.join(', ')}) { ${body.join('\n')} }`,
          vars,
        );
        batch.forEach((op, i) => {
          const x = r?.data?.[`m${i}`] ?? null;
          if (x?.calculatedOrder) lastCalc = x.calculatedOrder;
          for (const e of x?.userErrors ?? []) if (e?.message) issues.push({ ref: op.ref, message: friendlyEditError(e.message) });
          // No answer for a step = it did not happen: never commit past it.
          if (!x) issues.push({ ref: op.ref, message: r?.errors?.[0]?.message ?? 'Shopify did not answer. Please try again.' });
          results.push(x);
        });
      }
      return results;
    };
    const discountOf = (perUnit: number, description: string) => ({
      fixedValue: { amount: perUnit.toFixed(2), currencyCode },
      description: description.slice(0, 200),
    });
    const bundleOfLine = new Map(bundles.flatMap((b) => b.parts.map((p) => [p.lineItemId, b.title] as const)));

    // 1. Existing lines, added lines and shipping.
    const ops: Op[] = [];
    for (const u of changes.updates ?? []) {
      let cl = u.lineItemId ? byLineItemId.get(u.lineItemId) : undefined;
      const at = pool.findIndex((c) => (cl ? c.id === cl.id : u.variantId ? c.variant?.id === u.variantId : c.title === u.title));
      if (at >= 0) [cl] = pool.splice(at, 1);
      const ref = u.lineItemId ?? null;
      if (!cl) {
        issues.push({ ref, message: 'This order changed in Shopify. Close the form and open it again.' });
        continue;
      }
      const q = Math.max(0, Math.floor(u.quantity));
      const was = cl.quantity ?? 0;
      if (q !== was) ops.push({ ref, name: 'orderEditSetQuantity', args: { lineItemId: ['ID!', cl.id], quantity: ['Int!', q] } });
      if (q > 0 && u.discountAmount != null) {
        const plan = planLineDiscount(
          u.discountAmount,
          q,
          was,
          (cl.calculatedDiscountAllocations ?? []).map((a) => ({
            applicationId: a.discountApplication?.id ?? null,
            amount: num(a.allocatedAmountSet) ?? 0,
            editable: isEditableDiscount(a.discountApplication?.__typename, a.discountApplication?.targetSelection),
          })),
        );
        if (plan.problem) issues.push({ ref, message: plan.problem });
        for (const id of plan.remove) ops.push({ ref, name: 'orderEditRemoveDiscount', args: { discountApplicationId: ['ID!', id] } });
        if (plan.set > 0) {
          const bundle = u.lineItemId ? bundleOfLine.get(u.lineItemId) : undefined;
          const discount: [string, unknown] = [
            'OrderEditAppliedDiscountInput!',
            discountOf(plan.set, bundle ? `Bundle: ${bundle}` : 'Discount'),
          ];
          ops.push(
            plan.update
              ? { ref, name: 'orderEditUpdateDiscount', args: { discountApplicationId: ['ID!', plan.update], discount } }
              : { ref, name: 'orderEditAddLineItemDiscount', args: { lineItemId: ['ID!', cl.id], discount } },
          );
        }
      }
    }
    const firstAdd = ops.length;
    for (const a of expanded) {
      ops.push(
        a.kind === 'variant'
          ? {
              ref: a.ref,
              name: 'orderEditAddVariant',
              line: true,
              // The same product may sit in a bundle AND stand alone, so two
              // lines of one variant are normal here.
              args: { variantId: ['ID!', a.variantId], quantity: ['Int!', a.quantity], allowDuplicates: ['Boolean', true] },
            }
          : {
              ref: a.ref,
              name: 'orderEditAddCustomItem',
              line: true,
              args: {
                title: ['String!', (a.title || 'Bundle').slice(0, 255)],
                quantity: ['Int!', a.quantity],
                price: ['MoneyInput!', { amount: Math.max(0, a.price).toFixed(2), currencyCode }],
                requiresShipping: ['Boolean', true],
                taxable: ['Boolean', true],
              },
            },
      );
    }
    if (changes.shipping) {
      ops.push({
        ref: 'shipping',
        name: 'orderEditAddShippingLine',
        args: {
          shippingLine: [
            'OrderEditAddShippingLineInput!',
            {
              title: (changes.shipping.title || 'Shipping').slice(0, 60),
              price: { amount: Math.max(0, changes.shipping.amount).toFixed(2), currencyCode },
            },
          ],
        },
      });
    }
    const results = await run(ops);

    // 2. Discounts on the lines just added (their ids are only known now).
    const discounts: Op[] = [];
    expanded.forEach((a, i) => {
      const id = results[firstAdd + i]?.calculatedLineItem?.id;
      const perUnit = perUnitDiscount(a.discountAmount ?? 0, a.quantity);
      if (!id || !(perUnit > 0)) return;
      const label = a.kind === 'variant' && a.bundle ? `Bundle: ${a.bundle.title}` : 'Discount';
      discounts.push({
        ref: a.ref,
        name: 'orderEditAddLineItemDiscount',
        args: { lineItemId: ['ID!', id], discount: ['OrderEditAppliedDiscountInput!', discountOf(perUnit, label)] },
      });
    });
    if (discounts.length) await run(discounts);

    const seen = new Set<string>();
    return {
      calcId,
      issues: issues.filter((x) => !seen.has(`${x.ref}|${x.message}`) && !!seen.add(`${x.ref}|${x.message}`)),
      added: expanded.flatMap((a) => (a.kind === 'variant' ? [{ variantId: a.variantId, quantity: a.quantity, bundle: a.bundle }] : [])),
      lineIds: orderLines.map((l) => l.id),
      totals: {
        subtotal: num(lastCalc.subtotalPriceSet),
        total: num(lastCalc.totalPriceSet),
        outstanding: num(lastCalc.totalOutstandingSet),
        currency: lastCalc.totalPriceSet?.shopMoney?.currencyCode ?? currencyCode,
      },
    };
  }

  /** What CodesApp remembers about an order for item edits. */
  private async orderEditContext(companyId: number, orderGid: string) {
    const row = await this.prisma.shopifyOrder.findUnique({
      where: { company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: orderGid } },
      select: { advance_amount: true, bundle_groups: true },
    });
    return {
      advance: row?.advance_amount != null ? Number(row.advance_amount) : 0,
      bundles: parseStoredBundles(row?.bundle_groups),
    };
  }

  /**
   * Bundle parts added by an edit carry the bundle saving as a line discount.
   * That is the bundle's price, not a discount the agent gave, so the role's
   * discount limit must not count it. lineItemId -> {shop price, price in bundle}.
   */
  async bundleLinePrices(companyId: number, orderGid: string): Promise<Map<string, { price: number; net: number }>> {
    const { bundles } = await this.orderEditContext(companyId, orderGid);
    return new Map(bundles.flatMap((b) => b.parts.map((p) => [p.lineItemId, { price: p.price, net: p.net }] as const)));
  }

  /** After a commit: remember which new lines form an added bundle. */
  private async rememberBundles(
    api: Awaited<ReturnType<ShopifyService['requireAdminApi']>>,
    companyId: number,
    orderGid: string,
    staged: { added: AddedLine[]; lineIds: string[] },
    existing: StoredBundle[],
  ): Promise<void> {
    if (!staged.added.some((a) => a.bundle) || !staged.lineIds.length) return;
    const res = await this.shopifyGraphql<{
      data?: { order?: { lineItems?: { edges?: Array<{ node?: { id: string; currentQuantity?: number | null; variant?: { id?: string | null } | null } }> } } };
    }>(
      api.shopDomain,
      api.apiVersion,
      api.token,
      `query($id: ID!) { order(id: $id) { lineItems(first: 100) { edges { node { id currentQuantity variant { id } } } } } }`,
      { id: orderGid },
    );
    const before = new Set(staged.lineIds);
    const fresh = (res?.data?.order?.lineItems?.edges ?? [])
      .map((e) => e.node)
      .filter((n): n is NonNullable<typeof n> => !!n?.id && !before.has(n.id))
      .map((n) => ({ id: n.id, variantId: n.variant?.id ?? null, quantity: n.currentQuantity ?? 0 }));
    const stamp = Date.now().toString(36);
    const groups = matchAddedBundles(staged.added, fresh).map((b) => ({ ...b, key: `${stamp}-${b.key}` }));
    if (!groups.length) return;
    await this.prisma.shopifyOrder.updateMany({
      where: { company_id: companyId, shopify_order_gid: orderGid },
      data: { bundle_groups: [...existing, ...groups] as unknown as Prisma.InputJsonValue },
    });
  }

  /**
   * Preview an order-items edit: stage it against Shopify and return the
   * AUTHORITATIVE calculated totals (what the order will actually become) + any
   * warnings (e.g. a discount/variant Shopify would reject), then DISCARD the
   * session (never commits). Powers the editor's live total.
   */
  async previewOrderItemsEdit(
    companyId: number,
    orderGid: string,
    changes: OrderItemChanges,
  ): Promise<{
    subtotal: number | null;
    total: number | null;
    outstanding: number | null;
    /** What the courier will collect (after an advance kept in CodesApp). */
    collect: number | null;
    currency: string;
    warnings: string[];
    issues: OrderEditIssue[];
  }> {
    const ctx = await this.orderEditContext(companyId, orderGid);
    const belowAdvance = (total: number | null): OrderEditIssue[] =>
      ctx.advance > 0 && total != null && total < ctx.advance - 0.004
        ? [{ ref: null, message: `The new total is below the advance already paid (${ctx.advance}). Lower the advance first.` }]
        : [];
    if (WooCommerceService.isWooGid(orderGid)) {
      const w = await this.woo.editItems(companyId, orderGid, changes, { save: false });
      const issues = [...w.warnings.map((message) => ({ ref: null, message })), ...belowAdvance(w.total)];
      return { ...w, collect: codToCollect(w.outstanding, w.total, ctx.advance), warnings: issues.map((x) => x.message), issues };
    }
    const api = await this.requireAdminApi(companyId, await this.storeIdForOrderGid(companyId, orderGid));
    const { totals, issues: found } = await this.stageOrderEdit(api, orderGid, changes, ctx.bundles);
    const issues = [...found, ...belowAdvance(totals.total)];
    return {
      ...totals,
      collect: codToCollect(totals.outstanding, totals.total, ctx.advance),
      warnings: [...new Set(issues.map((x) => x.message))],
      issues,
    };
  }

  /**
   * Edit an order's line items (change quantity / remove / add + discount added
   * lines) and COMMIT the change back to Shopify, then refresh the local mirror.
   * If any staged step was rejected, ABORTS before commit (atomic — the
   * uncommitted session is discarded, nothing changes). Customer NOT notified.
   */
  async editOrderItems(companyId: number, orderGid: string, changes: OrderItemChanges): Promise<{ ok: true }> {
    // A booked courier shipment already holds this order's item list + COD amount;
    // editing the order afterwards can't reliably correct the courier's
    // consignment, so the physical slip would silently diverge. Block until the
    // shipment is voided/cancelled (keeps the slip and the order in lock-step).
    await this.assertOrderNotBooked(companyId, orderGid);
    const ctx = await this.orderEditContext(companyId, orderGid);
    if (WooCommerceService.isWooGid(orderGid)) {
      await this.woo.editItems(companyId, orderGid, changes, { save: true, advance: ctx.advance });
      this.afterOrderMutated(companyId, orderGid);
      return { ok: true };
    }
    const api = await this.requireAdminApi(companyId, await this.storeIdForOrderGid(companyId, orderGid));
    const staged = await this.stageOrderEdit(api, orderGid, changes, ctx.bundles);
    if (staged.issues.length) {
      throw new BadRequestException(
        `${[...new Set(staged.issues.map((x) => x.message))].join(' ')} No changes were saved.`,
      );
    }
    // Advance order: the new total must still cover the advance already paid
    // (the courier collects total - advance). Staged-only, so nothing is saved.
    if (ctx.advance > 0 && staged.totals.total != null && staged.totals.total < ctx.advance - 0.004) {
      throw new BadRequestException(
        `The new total (${staged.totals.total}) is below the advance the customer already paid (${ctx.advance}). Lower the advance first (order drawer → Edit advance). No changes were saved.`,
      );
    }

    // Commit.
    type CommitRes = {
      data?: {
        orderEditCommit?: {
          order?: { id: string } | null;
          userErrors?: Array<{ message: string }>;
        };
      };
    };
    const commit = await this.shopifyGraphql<CommitRes>(
      api.shopDomain,
      api.apiVersion,
      api.token,
      `mutation($id: ID!) {
        orderEditCommit(id: $id, notifyCustomer: false, staffNote: "Items edited in CodesApp") {
          order { id }
          userErrors { field message }
        }
      }`,
      { id: staged.calcId },
    );
    const ue = commit?.data?.orderEditCommit?.userErrors ?? [];
    if (ue.length || !commit?.data?.orderEditCommit?.order?.id) {
      throw new BadRequestException(
        ue.map((e) => e.message).filter(Boolean).join('; ') ||
          'Shopify rejected the order edit.',
      );
    }

    await this.rememberBundles(api, companyId, orderGid, staged, ctx.bundles).catch((e: unknown) =>
      this.logger.warn(`Bundle grouping not saved (company ${companyId}, ${orderGid}): ${e instanceof Error ? e.message : String(e)}`),
    );

    // Refresh the mirror's line items + totals (COD/value change with items) so
    // the orders list AND the courier slip reflect the edit. The commit already
    // succeeded in Shopify, so a refresh failure must NOT fail the request — but
    // it must NOT be silently swallowed either (a stale mirror = a wrong slip).
    // Log loudly and retry once; the periodic reconcile backstops anything left.
    try {
      await this.refreshOrderMirror(companyId, orderGid);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.logger.warn(
        `Order edit committed but mirror refresh failed (company ${companyId}, ${orderGid}): ${msg}. Retrying once.`,
      );
      await this.refreshOrderMirror(companyId, orderGid).catch((e2) =>
        this.logger.error(
          `Mirror refresh retry failed (company ${companyId}, ${orderGid}): ${
            e2 instanceof Error ? e2.message : String(e2)
          }. Orders list / courier slip may show stale items until the next sync.`,
        ),
      );
    }
    return { ok: true };
  }

  /**
   * Throw if the order already has an active (booked, not void/cancelled/returned)
   * courier shipment. Shared by {@link editOrderItems} and surfaced read-only via
   * {@link getOrderEditableItems} so the editor can disable itself with a reason.
   * Returns the blocking status (or null) rather than only throwing, so callers
   * that want the reason can read it.
   */
  private async getActiveShipmentStatus(companyId: number, orderGid: string): Promise<string | null> {
    return (await this.getBookedShipment(companyId, orderGid))?.reason ?? null;
  }

  /**
   * THE "is this order locked for editing" rule (items AND address). An order is
   * locked once a courier holds it: any shipment that isn't cancelled/returned,
   * EXCEPT an `address_issue` row with no tracking number — that is a pre-dispatch
   * admin flag (nothing was sent to a courier), so it stays editable and the
   * booking later reads the corrected order. Returns the human reason, or null.
   */
  private async getBookedShipment(
    companyId: number,
    orderGid: string,
  ): Promise<{ id: number; status: string; reason: string } | null> {
    const sh = await this.prisma.shipment
      .findUnique({
        where: { company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: orderGid } },
        select: { id: true, status: true, courier_type: true, courier_tracking_number: true },
      })
      .catch(() => null);
    if (!sh || ['cancelled', 'returned'].includes(sh.status)) return null;
    if (sh.status === 'address_issue' && !sh.courier_tracking_number) return null;
    const courier = COURIER_DISPLAY_NAME[sh.courier_type] ?? sh.courier_type;
    const tn = sh.courier_tracking_number ? ` (${sh.courier_tracking_number})` : '';
    return {
      id: sh.id,
      status: sh.status,
      reason: `This order is booked with ${courier}${tn} — status ${sh.status.replace(/_/g, ' ')}. Cancel the booking first to edit it, so the courier slip and the order stay the same.`,
    };
  }

  private async assertOrderNotBooked(companyId: number, orderGid: string): Promise<void> {
    const booked = await this.getBookedShipment(companyId, orderGid);
    if (booked) throw new BadRequestException(booked.reason);
  }

  /**
   * Re-read an order from Shopify and rewrite the mirror's line items + money
   * (non-PII). Called after an in-app order edit AND by courier booking when it
   * finds the mirror out of step with Shopify. Full fidelity — keeps order-time
   * price, per-line discount and SKU — so analytics/COGS never lose fields.
   * Busts the 5-min order-detail cache and pings open Orders boards.
   */
  async refreshOrderMirror(companyId: number, orderGid: string): Promise<void> {
    if (WooCommerceService.isWooGid(orderGid)) {
      await this.woo.refreshOrder(companyId, orderGid);
      this.afterOrderMutated(companyId, orderGid);
      return;
    }
    const api = await this.requireAdminApi(
      companyId,
      await this.storeIdForOrderGid(companyId, orderGid),
    );
    // NOTE: read `currentQuantity`, NOT `quantity` (see common/utils/order-lines).
    const query = `query($id: ID!) {
      order(id: $id) {
        currencyCode
        cancelledAt
        currentTotalPriceSet { shopMoney { amount currencyCode } }
        totalOutstandingSet { shopMoney { amount } }
        currentSubtotalPriceSet { shopMoney { amount } }
        currentTotalDiscountsSet { shopMoney { amount } }
        currentTotalTaxSet { shopMoney { amount } }
        totalShippingPriceSet { shopMoney { amount } }
        lineItems(first: 100) {
          edges { node {
            title quantity currentQuantity variantTitle sku
            variant { id title price }
            originalUnitPriceSet { shopMoney { amount } }
            discountedUnitPriceAfterAllDiscountsSet { shopMoney { amount } }
            discountAllocations { allocatedAmountSet { shopMoney { amount } } }
          } }
        }
      }
    }`;
    type Money = { shopMoney?: { amount?: string | null; currencyCode?: string | null } } | null;
    type Res = {
      data?: {
        order?: {
          currencyCode?: string | null;
          cancelledAt?: string | null;
          currentTotalPriceSet?: Money;
          totalOutstandingSet?: Money;
          currentSubtotalPriceSet?: Money;
          currentTotalDiscountsSet?: Money;
          currentTotalTaxSet?: Money;
          totalShippingPriceSet?: Money;
          lineItems?: {
            edges?: Array<{
              node?: {
                title?: string | null;
                quantity?: number | null;
                currentQuantity?: number | null;
                variantTitle?: string | null;
                sku?: string | null;
                variant?: { id?: string | null; title?: string | null; price?: string | null } | null;
                originalUnitPriceSet?: Money;
                discountedUnitPriceAfterAllDiscountsSet?: Money;
                discountAllocations?: Array<{ allocatedAmountSet?: Money }> | null;
              };
            }>;
          };
        } | null;
      };
    };
    const res = await this.shopifyGraphql<Res>(api.shopDomain, api.apiVersion, api.token, query, {
      id: orderGid,
    });
    const order = res?.data?.order;
    if (!order) return;
    // A cancelled (VOIDED) order keeps its original value (RTO/cancel rule) —
    // only open orders are re-priced here.
    const cancelled = !!order.cancelledAt;
    const amt = (m: Money | undefined) => m?.shopMoney?.amount ?? null;
    // Current lines; a cancelled / fully-refunded order keeps its ordered lines.
    const items = mirrorLines((order.lineItems?.edges ?? []).flatMap((e) => (e.node ? [e.node] : []))).map(
      ({ line: n, qty }) => ({
        title: n.title ?? 'Item',
        quantity: qty,
        sku: n.sku || null,
        variantTitle: n.variantTitle ?? n.variant?.title ?? null,
        variantId: n.variant?.id ?? null,
        // Order-time unit price (before discount), not today's catalogue price.
        price: amt(n.originalUnitPriceSet) ?? n.variant?.price ?? null,
        lineDiscount: discountOnUnits(
          n,
          (n.discountAllocations ?? []).reduce((acc, d) => acc + (Number(amt(d.allocatedAmountSet)) || 0), 0),
          qty,
        ),
      }),
    );
    const summary = formatLineItemsSummary(items);
    const totalPrice = amt(order.currentTotalPriceSet);
    const outstanding = amt(order.totalOutstandingSet);
    const currency = order.currentTotalPriceSet?.shopMoney?.currencyCode || order.currencyCode || undefined;
    await this.prisma.shopifyOrder.updateMany({
      where: { company_id: companyId, shopify_order_gid: orderGid },
      data: {
        line_items: items,
        line_items_summary: summary,
        ...(!cancelled && totalPrice != null ? { total_price: totalPrice } : {}),
        ...(outstanding != null ? { total_outstanding: outstanding } : {}),
        ...(!cancelled && amt(order.currentSubtotalPriceSet) != null
          ? { subtotal_price: amt(order.currentSubtotalPriceSet)! }
          : {}),
        ...(!cancelled && amt(order.currentTotalDiscountsSet) != null
          ? { total_discounts: amt(order.currentTotalDiscountsSet)! }
          : {}),
        ...(amt(order.currentTotalTaxSet) != null ? { total_tax: amt(order.currentTotalTaxSet)! } : {}),
        ...(amt(order.totalShippingPriceSet) != null
          ? { total_shipping: amt(order.totalShippingPriceSet)! }
          : {}),
        ...(currency ? { currency } : {}),
        synced_at: new Date(),
      },
    });
    // Advance orders: re-cap the courier amount after storing Shopify's number.
    await applyAdvanceToMirror(this.prisma, companyId, orderGid);
    this.afterOrderMutated(companyId, orderGid);
  }

  /** Drop the cached order detail + ping open Orders boards after a local write. */
  private afterOrderMutated(companyId: number, orderGid: string): void {
    this.cache.del(`shopify-order:${companyId}:${orderGid}`);
    try {
      this.inbox.notifyOrdersChanged(companyId);
    } catch {
      /* best-effort — the board self-heals on the next event */
    }
  }

  /**
   * Archive (orderClose) or unarchive (orderOpen) orders in Shopify and mirror
   * the state locally (archived_at). Archiving removes an order from Shopify's
   * open Orders list and from CodesApp's working queue, keeping it on record.
   * Best-effort per order; returns how many succeeded + any errors.
   */
  async archiveOrders(
    companyId: number,
    orderGids: string[],
    archive: boolean,
  ): Promise<{ done: number; failed: number; errors: string[] }> {
    // Multi-Store: a bulk archive can span stores, so resolve the Admin API per
    // order's own store (cached per store id) instead of always the primary.
    const storeRows = await this.prisma.shopifyOrder.findMany({
      where: { company_id: companyId, shopify_order_gid: { in: orderGids } },
      select: { shopify_order_gid: true, shopify_store_id: true },
    });
    const storeByGid = new Map(storeRows.map((r) => [r.shopify_order_gid, r.shopify_store_id ?? undefined]));
    const apiCache = new Map<number | 'primary', Awaited<ReturnType<typeof this.requireAdminApi>>>();
    const apiFor = async (gid: string) => {
      const sid = storeByGid.get(gid);
      const key = sid ?? 'primary';
      let a = apiCache.get(key);
      if (!a) {
        a = await this.requireAdminApi(companyId, sid);
        apiCache.set(key, a);
      }
      return a;
    };
    const gql = archive
      ? `mutation($input: OrderCloseInput!) {
          orderClose(input: $input) { order { id } userErrors { message } }
        }`
      : `mutation($input: OrderOpenInput!) {
          orderOpen(input: $input) { order { id } userErrors { message } }
        }`;
    const key = archive ? 'orderClose' : 'orderOpen';
    let done = 0;
    let failed = 0;
    const errors: string[] = [];
    const okGids: string[] = [];
    for (const gid of orderGids) {
      // Woo has no archive: hiding the order is CodesApp's own state.
      if (WooCommerceService.isWooGid(gid)) {
        done++;
        okGids.push(gid);
        continue;
      }
      try {
        const api = await apiFor(gid);
        const res = await this.shopifyGraphql<{
          data?: Record<string, { order?: { id: string } | null; userErrors?: Array<{ message: string }> }>;
          errors?: Array<{ message: string }>;
        }>(api.shopDomain, api.apiVersion, api.token, gql, { input: { id: gid } });
        const node = res?.data?.[key];
        const ue = node?.userErrors ?? [];
        if (node?.order?.id && !ue.length) {
          done++;
          okGids.push(gid);
        } else {
          failed++;
          const msg = ue.map((e) => e.message).join('; ') || res?.errors?.map((e) => e.message).join('; ');
          if (msg && errors.length < 5) errors.push(msg);
        }
      } catch (e) {
        failed++;
        if (errors.length < 5) errors.push(e instanceof Error ? e.message : String(e));
      }
    }
    // Mirror the state for the ones that succeeded (targeted, tenant-scoped).
    if (okGids.length) {
      await this.prisma.shopifyOrder
        .updateMany({
          where: { company_id: companyId, shopify_order_gid: { in: okGids } },
          data: { archived_at: archive ? new Date() : null, synced_at: new Date() },
        })
        .catch(() => null);
    }
    return { done, failed, errors };
  }

  /**
   * Mark a COD order PAID in Shopify — the courier collected the cash and has
   * now remitted it, so `orderMarkAsPaid` records the payment against the order's
   * outstanding balance (Shopify creates the transaction itself).
   *
   * ONLY call this once the money is genuinely confirmed received (i.e. from an
   * applied courier settlement statement). It is a real financial write; there is
   * no per-call notification flag, so customer emails are governed by the store's
   * own notification settings.
   *
   * Best-effort + non-throwing: an already-paid order simply reports a userError,
   * which the caller treats as "nothing to do". Mirrors the local row on success.
   */
  async markOrderPaid(
    companyId: number,
    orderGid: string,
  ): Promise<{ ok: boolean; alreadyPaid: boolean; error?: string }> {
    if (WooCommerceService.isWooGid(orderGid)) {
      try {
        await this.woo.markPaid(companyId, orderGid);
        return { ok: true, alreadyPaid: false };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Woo mark paid failed for ${orderGid} (company ${companyId}): ${msg}`);
        return { ok: false, alreadyPaid: false, error: msg };
      }
    }
    // Multi-Store: record the payment on THIS order's own store, not the primary.
    const api = await this.requireAdminApi(
      companyId,
      await this.storeIdForOrderGid(companyId, orderGid),
    );
    try {
      const res = await this.shopifyGraphql<{
        data?: {
          orderMarkAsPaid?: {
            order?: { id: string; displayFinancialStatus?: string | null } | null;
            userErrors?: Array<{ message: string }>;
          };
        };
        errors?: Array<{ message: string }>;
      }>(
        api.shopDomain,
        api.apiVersion,
        api.token,
        `mutation($input: OrderMarkAsPaidInput!) {
          orderMarkAsPaid(input: $input) {
            order { id displayFinancialStatus }
            userErrors { field message }
          }
        }`,
        { input: { id: orderGid } },
      );
      const node = res?.data?.orderMarkAsPaid;
      const ue = node?.userErrors ?? [];
      if (node?.order?.id && !ue.length) {
        await this.prisma.shopifyOrder
          .updateMany({
            where: { company_id: companyId, shopify_order_gid: orderGid },
            data: {
              financial_status: node.order.displayFinancialStatus ?? 'PAID',
              total_outstanding: 0,
              synced_at: new Date(),
            },
          })
          .catch(() => null);
        return { ok: true, alreadyPaid: false };
      }
      const msg =
        ue.map((e) => e.message).join('; ') ||
        res?.errors?.map((e) => e.message).join('; ') ||
        'orderMarkAsPaid returned no order';
      // Shopify rejects a second mark-as-paid — treat that as success, not failure.
      // Only a true "already paid / nothing outstanding" answer counts: "cannot be
      // marked as paid because it is cancelled" is a real failure and must not
      // stamp the mirror PAID.
      const already =
        /already|no.*outstanding/i.test(msg) && !/cancel|void|refund|archiv/i.test(msg);
      if (already) {
        await this.prisma.shopifyOrder
          .updateMany({
            where: { company_id: companyId, shopify_order_gid: orderGid },
            data: { financial_status: 'PAID', total_outstanding: 0, synced_at: new Date() },
          })
          .catch(() => null);
      } else {
        this.logger.warn(`orderMarkAsPaid failed for ${orderGid} (company ${companyId}): ${msg}`);
      }
      return { ok: already, alreadyPaid: already, error: already ? undefined : msg };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`orderMarkAsPaid threw for ${orderGid} (company ${companyId}): ${msg}`);
      return { ok: false, alreadyPaid: false, error: msg };
    }
  }

  /**
   * Record a PARTIAL manual payment (a fixed advance) against an order — used for
   * "partial payment" orders where the customer paid part upfront and the COD
   * courier collects the balance. Unlike `markOrderPaid` (which pays the WHOLE
   * outstanding balance), `orderCreateManualPayment` with an explicit `amount`
   * records only that amount, so Shopify sets the order to "Partially paid".
   *
   * `orderCreateManualPayment` is available from Admin API 2024-07 onward (the
   * store's api version is well beyond that). Best-effort + non-throwing: returns
   * false on any failure so the caller can leave the order as full COD.
   */
  private async recordPartialPayment(
    api: { shopDomain: string; apiVersion: string; token: string },
    orderGid: string,
    amount: number,
    currencyCode: string,
  ): Promise<boolean> {
    try {
      const res = await this.shopifyGraphql<{
        data?: {
          orderCreateManualPayment?: {
            order?: { id: string; displayFinancialStatus?: string | null } | null;
            userErrors?: Array<{ message: string }>;
          };
        };
        errors?: Array<{ message: string }>;
      }>(
        api.shopDomain,
        api.apiVersion,
        api.token,
        `mutation($id: ID!, $amount: MoneyInput!) {
          orderCreateManualPayment(id: $id, amount: $amount) {
            order { id displayFinancialStatus }
            userErrors { field message }
          }
        }`,
        {
          id: orderGid,
          amount: { amount: amount.toFixed(2), currencyCode },
        },
      );
      const node = res?.data?.orderCreateManualPayment;
      const ue = node?.userErrors ?? [];
      if (node?.order?.id && !ue.length) return true;
      this.logger.warn(
        `orderCreateManualPayment failed for ${orderGid}: ${
          ue.map((e) => e.message).join('; ') ||
          (res?.errors ?? []).map((e) => e.message).join('; ') ||
          'no order returned'
        } — trying REST capture`,
      );
      // Shopify only allows `amount` on orderCreateManualPayment for Plus
      // stores. Every other plan (Sois = Basic) is rejected, so record the
      // advance as a partial CAPTURE of the order's pending manual payment via
      // the REST transactions endpoint, which non-Plus stores accept.
      return await this.recordPartialCaptureRest(
        api,
        orderGid,
        amount,
        currencyCode,
      );
    } catch (err) {
      this.logger.warn(
        `recordPartialPayment threw for ${orderGid}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return false;
    }
  }

  /**
   * Non-Plus fallback for {@link recordPartialPayment}: REST
   * `POST /orders/{id}/transactions.json` with `kind: capture` + an amount
   * below the total captures part of the pending manual payment → Shopify sets
   * the order to PARTIALLY_PAID. Non-throwing; false on any failure.
   */
  private async recordPartialCaptureRest(
    api: { shopDomain: string; apiVersion: string; token: string },
    orderGid: string,
    amount: number,
    currencyCode: string,
  ): Promise<boolean> {
    const numericId = orderGid.split('/').pop();
    if (!numericId) return false;
    try {
      const res = await fetch(
        `https://${api.shopDomain}/admin/api/${api.apiVersion}/orders/${numericId}/transactions.json`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Shopify-Access-Token': api.token,
          },
          body: JSON.stringify({
            transaction: {
              kind: 'capture',
              amount: amount.toFixed(2),
              currency: currencyCode,
            },
          }),
          signal: AbortSignal.timeout(20_000),
        },
      );
      const body = (await res.json().catch(() => null)) as {
        transaction?: { id?: number; status?: string };
        errors?: unknown;
      } | null;
      if (res.ok && body?.transaction?.id && body.transaction.status !== 'failure') {
        return true;
      }
      this.logger.warn(
        `REST partial capture failed for ${orderGid}: HTTP ${res.status} ${JSON.stringify(
          body?.errors ?? body?.transaction ?? null,
        ).slice(0, 300)}`,
      );
      return false;
    } catch (err) {
      this.logger.warn(
        `REST partial capture threw for ${orderGid}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return false;
    }
  }

  /**
   * Backfill `shopify_orders.gateway_payment_ref` — the payment gateway's own
   * per-transaction reference (PayFast `paymentId`), read from each order's SALE
   * transaction. That ref equals a gateway settlement file's `Order_Id`, so it's
   * the exact key used to reconcile a PayFast payout file back to orders. Pages
   * orders (newest first) within the given created-at window and writes the ref
   * where it's still null. Best-effort — never throws; returns {scanned,updated}.
   */
  async backfillGatewayPaymentRefs(
    companyId: number,
    opts: { sinceISO?: string; untilISO?: string; maxPages?: number } = {},
  ): Promise<{ scanned: number; updated: number }> {
    const filter = [
      opts.sinceISO ? `created_at:>=${opts.sinceISO}` : '',
      opts.untilISO ? `created_at:<=${opts.untilISO}` : '',
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
    const maxPages = opts.maxPages ?? 60;

    // Multi-Store: a prepaid gateway payout (e.g. PayFast) settles orders across
    // ALL of the tenant's stores, so scan EVERY active Shopify store for the
    // missing payment ref — not just the primary (a secondary-store order would
    // otherwise never get its ref backfilled and stay unmatched). The Woo stores
    // are skipped: this GraphQL orders scan is Shopify-only.
    const stores = await this.prisma.shopifyStore.findMany({
      where: { company_id: companyId, status: 'active', provider: 'shopify' },
      orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
      select: { id: true },
    });

    let scanned = 0;
    let updated = 0;

    if (stores.length) {
      for (const s of stores) {
        let api: Awaited<ReturnType<typeof this.requireAdminApi>>;
        try {
          api = await this.requireAdminApi(companyId, s.id);
        } catch {
          continue; // store not resolvable (bad/missing token) — skip, don't abort
        }
        const res = await this.scanStoreForGatewayRefs(companyId, api, filter, maxPages);
        scanned += res.scanned;
        updated += res.updated;
      }
      return { scanned, updated };
    }

    // Legacy fallback: a company with no shopify_stores rows yet (pre-backfill)
    // resolves the single-store columns through the no-storeId path.
    let api: Awaited<ReturnType<typeof this.requireAdminApi>>;
    try {
      api = await this.requireAdminApi(companyId);
    } catch {
      return { scanned: 0, updated: 0 };
    }
    return this.scanStoreForGatewayRefs(companyId, api, filter, maxPages);
  }

  /**
   * Scan one Shopify store's orders in the window and backfill any missing
   * `gateway_payment_ref` onto the matching mirror order. Shared by every store
   * in a multi-store backfill (and the legacy single-store path).
   */
  private async scanStoreForGatewayRefs(
    companyId: number,
    api: Awaited<ReturnType<typeof this.requireAdminApi>>,
    filter: string,
    maxPages: number,
  ): Promise<{ scanned: number; updated: number }> {
    const q = `query($cur:String){ orders(first:200, after:$cur, sortKey:CREATED_AT, reverse:true, query:${JSON.stringify(
      filter,
    )}){ pageInfo{ hasNextPage endCursor } edges{ node{ id transactions(first:6){ kind paymentId } } } } }`;
    type Res = {
      data?: {
        orders?: {
          pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
          edges?: Array<{
            node?: {
              id?: string;
              transactions?: Array<{ kind?: string; paymentId?: string | null }>;
            };
          }>;
        };
      };
    };
    let cur: string | null = null;
    let pages = 0;
    let scanned = 0;
    let updated = 0;
    while (pages < maxPages) {
      let res: Res;
      try {
        res = await this.shopifyGraphql<Res>(
          api.shopDomain,
          api.apiVersion,
          api.token,
          q,
          { cur },
        );
      } catch {
        break;
      }
      const d = res?.data?.orders;
      if (!d) break;
      for (const e of d.edges ?? []) {
        scanned++;
        const node = e.node;
        if (!node?.id) continue;
        const txs = node.transactions ?? [];
        const ref =
          txs.find(
            (t) => (t.kind === 'SALE' || t.kind === 'CAPTURE') && t.paymentId,
          )?.paymentId ?? txs.find((t) => t.paymentId)?.paymentId;
        if (!ref) continue;
        const r = await this.prisma.shopifyOrder
          .updateMany({
            where: {
              company_id: companyId,
              shopify_order_gid: node.id,
              gateway_payment_ref: null,
            },
            data: { gateway_payment_ref: ref },
          })
          .catch(() => ({ count: 0 }));
        updated += r.count;
      }
      pages++;
      if (!d.pageInfo?.hasNextPage) break;
      cur = d.pageInfo.endCursor ?? null;
    }
    return { scanned, updated };
  }

  /**
   * RTO (return-to-origin) side effects on Shopify for a returned parcel:
   * cancel the order (restock, no refund, no customer notice) then archive it,
   * and mark the local mirror cancelled + archived so it leaves the working
   * queue. Each Shopify call is best-effort/non-throwing — an already-cancelled
   * or already-closed order must not abort the caller (the blacklist + local
   * state still apply). Refunds are deliberately NOT issued automatically
   * (money movement stays a human decision, esp. for prepaid orders).
   */
  async processOrderReturn(
    companyId: number,
    orderGid: string,
    opts: { restock?: boolean } = {},
  ): Promise<{ cancelled: boolean; archived: boolean }> {
    const restock = opts.restock ?? true;
    // WooCommerce RTO: cancel the Woo order (its store id comes off the mirror),
    // then mark the local mirror cancelled+archived so it leaves the queue. Woo
    // has no "archive" concept — cancel is the terminal state. Never throws.
    if (WooCommerceService.isWooGid(orderGid)) {
      const mirror = await this.prisma.shopifyOrder.findFirst({
        where: { company_id: companyId, shopify_order_gid: orderGid },
        select: { shopify_store_id: true },
      });
      let cancelled = false;
      try {
        await this.woo.cancelOrder(companyId, orderGid, mirror?.shopify_store_id ?? undefined);
        cancelled = true;
      } catch (err) {
        this.logger.warn(
          `Woo orderCancel failed for ${orderGid} (company ${companyId}): ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
      await this.prisma.shopifyOrder
        .updateMany({
          where: { company_id: companyId, shopify_order_gid: orderGid },
          data: { cancelled_at: new Date(), archived_at: new Date(), synced_at: new Date() },
        })
        .catch(() => null);
      return { cancelled, archived: true };
    }

    // Multi-Store: cancel + archive on THIS order's own store, not the primary.
    const returnStoreId = await this.storeIdForOrderGid(companyId, orderGid);
    const api = await this.requireAdminApi(companyId, returnStoreId);
    let cancelled = false;
    try {
      const gql = `mutation($orderId: ID!, $notifyCustomer: Boolean, $refund: Boolean!, $restock: Boolean!, $reason: OrderCancelReason!, $staffNote: String) {
        orderCancel(orderId: $orderId, notifyCustomer: $notifyCustomer, refund: $refund, restock: $restock, reason: $reason, staffNote: $staffNote) {
          job { id }
          orderCancelUserErrors { message }
        }
      }`;
      const res = await this.shopifyGraphql<{
        data?: { orderCancel?: { job?: { id: string } | null; orderCancelUserErrors?: Array<{ message: string }> } };
        errors?: Array<{ message: string }>;
      }>(api.shopDomain, api.apiVersion, api.token, gql, {
        orderId: orderGid,
        notifyCustomer: false,
        refund: false,
        restock,
        reason: 'CUSTOMER',
        staffNote: 'RTO — parcel returned (auto via CodesApp)',
      });
      const ue = res?.data?.orderCancel?.orderCancelUserErrors ?? [];
      if (!res?.errors?.length && !ue.length) {
        cancelled = true;
      } else if (ue.some((e) => /already.*cancel/i.test(e.message))) {
        // Shopify already has it cancelled — same end state.
        cancelled = true;
      } else {
        this.logger.warn(
          `orderCancel for ${orderGid} (company ${companyId}) reported: ${JSON.stringify(
            res?.errors ?? ue,
          )} (may already be cancelled)`,
        );
      }
    } catch (err) {
      this.logger.warn(
        `orderCancel failed for ${orderGid} (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    // Close/archive in Shopify (best-effort — a cancelled order is often
    // auto-closed already; the local archived_at below is what hides it here).
    const arch = await this.archiveOrders(companyId, [orderGid], true).catch(
      () => ({ done: 0, failed: 1, errors: [] as string[] }),
    );

    // Local mirror: archived regardless (the order leaves the working queue at
    // once), but CANCELLED only when Shopify really cancelled it — a failed
    // cancel leaves cancelled_at empty so the next receive / reconcile retries
    // it instead of the mirror claiming a cancel Shopify never made.
    await this.prisma.shopifyOrder
      .updateMany({
        where: { company_id: companyId, shopify_order_gid: orderGid },
        data: {
          ...(cancelled ? { cancelled_at: new Date() } : {}),
          archived_at: new Date(),
          synced_at: new Date(),
        },
      })
      .catch(() => null);

    return { cancelled, archived: arch.done > 0 };
  }

  /**
   * Batch-read each order's fulfillment tracking (company + number) and Shopify
   * `displayStatus`, keyed by order GID. Used by the courier status-sync to
   * (a) backfill tracking numbers our shipments are missing and (b) fall back to
   * Shopify's own delivery status for couriers with no pull API. Best-effort.
   */
  async getFulfillmentTracking(
    companyId: number,
    orderGids: string[],
  ): Promise<
    Map<
      string,
      {
        company: string | null;
        number: string | null;
        displayStatus: string | null;
        fulfillmentGid: string | null;
      }
    >
  > {
    const out = new Map<
      string,
      {
        company: string | null;
        number: string | null;
        displayStatus: string | null;
        fulfillmentGid: string | null;
      }
    >();
    if (!orderGids.length) return out;
    // Multi-Store: a status-sync batch spans stores, so group the gids by their
    // own store and query each store's Admin API with only its own order ids.
    const storeRows = await this.prisma.shopifyOrder.findMany({
      where: { company_id: companyId, shopify_order_gid: { in: orderGids } },
      select: { shopify_order_gid: true, shopify_store_id: true },
    });
    const storeByGid = new Map(storeRows.map((r) => [r.shopify_order_gid, r.shopify_store_id ?? undefined]));
    const byStore = new Map<number | 'primary', string[]>();
    for (const gid of orderGids) {
      const key = storeByGid.get(gid) ?? 'primary';
      const arr = byStore.get(key);
      if (arr) arr.push(gid);
      else byStore.set(key, [gid]);
    }
    const q = `query($ids:[ID!]!){ nodes(ids:$ids){ ... on Order { id fulfillments(first:5){ id displayStatus status trackingInfo{ company number } } } } }`;
    for (const [storeKey, gids] of byStore) {
      let api: Awaited<ReturnType<typeof this.requireAdminApi>>;
      try {
        api = await this.requireAdminApi(companyId, storeKey === 'primary' ? undefined : storeKey);
      } catch {
        continue; // store not resolvable — skip its gids (best-effort)
      }
      for (let i = 0; i < gids.length; i += 50) {
        const batch = gids.slice(i, i + 50);
        try {
          const res = await this.shopifyGraphql<{
            data?: {
              nodes?: Array<{
                id?: string;
                fulfillments?: Array<{
                  id?: string | null;
                  displayStatus?: string | null;
                  status?: string | null;
                  trackingInfo?: Array<{ company?: string | null; number?: string | null }>;
                }>;
              } | null>;
            };
          }>(api.shopDomain, api.apiVersion, api.token, q, { ids: batch });
          for (const n of res?.data?.nodes ?? []) {
            if (!n?.id) continue;
            const fs = n.fulfillments ?? [];
            // Never fall back to a CANCELLED/failed fulfilment: its tracking is a
            // dead consignment (e.g. one released via Cancel-booking) and used to
            // be back-filled onto the order's next shipment row.
            const dead = new Set(['CANCELLED', 'ERROR', 'FAILURE']);
            const f =
              fs.find((x) => x.status === 'SUCCESS') ??
              fs.find((x) => !dead.has(String(x.status ?? '').toUpperCase()));
            if (!f) continue;
            const trk = (f.trackingInfo ?? [])[0] ?? {};
            out.set(n.id, {
              company: trk.company ?? null,
              number: trk.number ?? null,
              displayStatus: f?.displayStatus ?? null,
              fulfillmentGid: f?.id ?? null,
            });
          }
        } catch (e) {
          this.logger.warn(
            `getFulfillmentTracking batch failed (company ${companyId}): ${
              e instanceof Error ? e.message : String(e)
            }`,
          );
        }
      }
    }
    return out;
  }

  /**
   * Manually create a Shopify order from the chat (agent-driven). Uses the
   * company's stored Admin API token + the configured store domain/version.
   * Implemented as draftOrderCreate → draftOrderComplete so it yields a real
   * Order: COD → `paymentPending: true` (unpaid); prepaid → `false` (marked
   * paid). Line items are Shopify variants (price comes from the store); a
   * custom title+price line is the fallback when no variantId is given.
   * Throws clean 4xx/5xx for the UI; never silently swallows.
   */
  async createOrder(
    companyId: number,
    dto: {
      lineItems: Array<{
        variantId?: string;
        title?: string;
        quantity: number;
        price?: number;
        lockUnitPrice?: number;
        discount?: { type: 'percentage' | 'fixed'; value: number };
      }>;
      customerName?: string;
      phone?: string;
      email?: string;
      address1?: string;
      city?: string;
      countryCode?: string;
      note?: string;
      tags?: string[];
      prepaid?: boolean;
      // Partial payment: fixed Rs advance already received. Completes the order
      // UNPAID then records a partial Shopify payment; balance = COD amount.
      depositAmount?: number;
      shippingLine?: { title: string; price: number };
      orderDiscount?: { type: 'percentage' | 'fixed'; value: number };
      customerId?: string;
      // Optional conversation context (additive). The AI path passes it so a
      // prevented-duplicate event is attributable; the manual modal omits it.
      conversationId?: number;
      // 'abandoned_cart' when created from the Abandoned Checkouts button.
      source?: 'abandoned_cart' | 'inbox';
      // Multi-Store: which connected store to create the order in. Omitted →
      // the company's primary store (legacy single-store behavior).
      storeId?: number;
    },
    // Agent who created this order via the modal. Recorded on the idempotency
    // row so the orders/create webhook can stamp the confirmation message's
    // user_id → correct "orders per agent" analytics. Undefined for AI-auto
    // and storefront orders (no human creator).
    createdByUserId?: number,
  ): Promise<{
    orderId: string;
    orderName: string;
    adminUrl: string;
    advance?: number;
    advanceInShopify?: boolean;
    codToCollect?: number;
  }> {
    // Multi-Store: a tenant-configured FIXED order store overrides whatever the
    // caller/picker passed (so every chat order lands in the locked store).
    const fixed = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { order_fixed_store_id: true },
    });
    const effectiveStoreId = fixed?.order_fixed_store_id ?? dto.storeId;
    const api = await this.requireAdminApi(companyId, effectiveStoreId);
    const { shopDomain } = api;
    const storeId = api.storeId;

    // ── Order Idempotency Protection (#2) ───────────────────────────────
    // Deterministic, cross-path guard against duplicate orders from queue
    // retries, worker crashes, duplicated webhooks, and ambiguous Shopify
    // timeouts. Reserve the fingerprint BEFORE any Shopify mutation; a duplicate
    // hit returns the SAME order instead of creating a second. A null hash means
    // the order is too sparse to fingerprint safely → dedup is skipped (the
    // create proceeds exactly as before — fully backward compatible).
    const idemHash = OrderIdempotencyService.computeHash({
      phone: dto.phone,
      address1: dto.address1,
      city: dto.city,
      countryCode: dto.countryCode,
      lineItems: dto.lineItems,
      prepaid: dto.prepaid,
      depositAmount: dto.depositAmount,
      storeId: storeId ?? null,
      pricingKey: JSON.stringify([
        (dto.lineItems ?? []).map((l) => [l.price ?? null, l.lockUnitPrice ?? null, l.discount ?? null]),
        dto.orderDiscount ?? null,
      ]),
      // Keeps a sparse (no phone/address) cart deduped within its conversation
      // instead of skipping the guard.
      identityFallback: dto.conversationId ?? null,
    });
    let reservationId = -1;
    if (idemHash) {
      const reservation = await this.orderIdempotency.reserve(
        companyId,
        dto.conversationId ?? null,
        idemHash,
        createdByUserId ?? null,
      );
      if (reservation.kind === 'duplicate') {
        this.logger.warn(
          `Shopify order create de-duplicated (company ${companyId}) → returning ${reservation.order.orderName}`,
        );
        return reservation.order;
      }
      reservationId = reservation.reservationId;
      // Stamp the in-flight hash with its store (best-effort; AI-dedup aid).
      if (storeId && reservationId > 0) {
        await this.prisma.pendingOrderHash
          .update({ where: { id: reservationId }, data: { shopify_store_id: storeId } })
          .catch(() => undefined);
      }
    }

    try {
    // Price-match abandoned-cart recovery lines to the quoted (bundle) price.
    const lockedLineItems = await this.applyPriceLocks(api, dto.lineItems);
    const base = this.buildDraftBase({ ...dto, lineItems: lockedLineItems });
    const input: Record<string, unknown> = { lineItems: base.lineItems };
    // Use the same address for shipping AND billing so Shopify has a complete
    // customer record (the customer/address auto-created below comes from it).
    if (base.shippingAddress) {
      input.shippingAddress = base.shippingAddress;
      input.billingAddress = base.shippingAddress;
    }
    // Link the order to a Shopify customer. Prefer an explicitly chosen
    // customerId (from the lookup UI, currently deferred); otherwise
    // find-or-create one from the order's name/phone/email/address so the
    // order is always tied to a real customer. Best-effort — never blocks.
    let customerId = dto.customerId;
    if (!customerId) {
      customerId =
        (await this.findOrCreateCustomer(companyId, dto)) ?? undefined;
    }
    if (customerId) input.purchasingEntity = { customerId };
    else
      this.logger.warn(
        `createOrder: proceeding WITHOUT a linked Shopify customer (company ${companyId}, source=${dto.source ?? 'inbox'}, phone=${dto.phone ?? '-'}, email=${dto.email ?? '-'})`,
      );
    if (dto.email) input.email = dto.email;
    // Advance order: mark it in Shopify itself (tag + note line) so anyone
    // working in Shopify admin sees the customer already paid part. Shopify
    // Basic can't record the payment; CodesApp keeps the amount (see below).
    const advanceAsked = !dto.prepaid && Number(dto.depositAmount ?? 0) > 0 ? Number(dto.depositAmount) : 0;
    const noteParts = [dto.note?.trim(), advanceAsked ? advanceNoteLine(advanceAsked, null) : null].filter(Boolean);
    if (noteParts.length) input.note = noteParts.join(String.fromCharCode(10));
    const tags = [...(dto.tags ?? []), ...(advanceAsked ? [advanceTag(advanceAsked)] : [])]
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20);
    if (tags.length) input.tags = tags;
    // Order-level manual discount (per-line discounts are on the line items).
    const orderDisc = this.mapDiscount(dto.orderDiscount);
    if (orderDisc) input.appliedDiscount = orderDisc;
    // Selected shipping rate → a shipping line (title + price). Sent as a
    // custom line carrying exactly what the agent picked from Shopify's
    // calculated rates (reliable across versions vs. a stale rate handle).
    if (dto.shippingLine && dto.shippingLine.title) {
      input.shippingLine = {
        title: dto.shippingLine.title,
        price: Number(dto.shippingLine.price ?? 0).toFixed(2),
      };
    }

    const errMsg = (
      ue?: Array<{ message: string }> | undefined,
      gql?: Array<{ message: string }> | undefined,
    ) =>
      (ue && ue.length ? ue : gql ?? [])
        .map((e) => e.message)
        .filter(Boolean)
        .join('; ') || 'unknown error';

    // 1) Create the draft.
    let createRes: {
      data?: {
        draftOrderCreate?: {
          draftOrder?: { id: string } | null;
          userErrors?: Array<{ message: string }>;
        };
      };
      errors?: Array<{ message: string }>;
    };
    try {
      createRes = await this.shopifyGraphql(
        api.shopDomain,
        api.apiVersion,
        api.token,
        `mutation($input: DraftOrderInput!) {
          draftOrderCreate(input: $input) {
            draftOrder { id }
            userErrors { field message }
          }
        }`,
        { input },
      );
    } catch (err) {
      this.logger.warn(
        `Shopify draftOrderCreate failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw new ServiceUnavailableException(
        'Could not reach Shopify to create the order. Check the Admin token and store domain.',
      );
    }
    const draftId = createRes?.data?.draftOrderCreate?.draftOrder?.id;
    if (!draftId) {
      throw new BadRequestException(
        `Shopify rejected the order: ${errMsg(
          createRes?.data?.draftOrderCreate?.userErrors,
          createRes?.errors,
        )}`,
      );
    }
    // Shopify can return field-level userErrors (e.g. a rejected discount)
    // even when the draft IS created — surface them in logs so a silently
    // dropped order/line discount is diagnosable instead of invisible.
    const createUe = createRes?.data?.draftOrderCreate?.userErrors ?? [];
    if (createUe.length) {
      this.logger.warn(
        `draftOrderCreate userErrors (company ${companyId}, draft created anyway): ${createUe
          .map((e) => e.message)
          .join('; ')}`,
      );
    }

    // 2) Complete it (payment pending → real unpaid order).
    let completeRes: {
      data?: {
        draftOrderComplete?: {
          draftOrder?: {
            order?: {
              id: string;
              name: string;
              totalPriceSet?: {
                shopMoney?: { amount?: string; currencyCode?: string };
              } | null;
            } | null;
          } | null;
          userErrors?: Array<{ message: string }>;
        };
      };
      errors?: Array<{ message: string }>;
    };
    try {
      completeRes = await this.shopifyGraphql(
        api.shopDomain,
        api.apiVersion,
        api.token,
        // COD → paymentPending true (unpaid); prepaid → false (marked paid).
        // totalPriceSet is captured so analytics can report per-agent order value.
        `mutation($id: ID!, $paymentPending: Boolean) {
          draftOrderComplete(id: $id, paymentPending: $paymentPending) {
            draftOrder { order { id name customer { id } totalPriceSet { shopMoney { amount currencyCode } } } }
            userErrors { field message }
          }
        }`,
        { id: draftId, paymentPending: !dto.prepaid },
      );
    } catch (err) {
      this.logger.warn(
        `Shopify draftOrderComplete failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw new ServiceUnavailableException(
        'The order draft was created but Shopify could not complete it.',
      );
    }
    const order =
      completeRes?.data?.draftOrderComplete?.draftOrder?.order ?? null;
    if (!order?.id) {
      throw new BadRequestException(
        `Order draft created but completion failed: ${errMsg(
          completeRes?.data?.draftOrderComplete?.userErrors,
          completeRes?.errors,
        )}`,
      );
    }

    const numericId = order.id.split('/').pop();
    // Log whether the customer actually stuck. `customerId` set but
    // `order.customer` null means purchasingEntity did NOT link (a different
    // problem from failing to find/create the customer in the first place).
    const linkedCustomer =
      (order as { customer?: { id?: string } | null }).customer?.id ?? null;
    this.logger.log(
      `Shopify order ${order.name} created from chat (company ${companyId}, source=${
        dto.source ?? 'inbox'
      }, customerSent=${customerId ?? 'none'}, customerOnOrder=${
        linkedCustomer ?? 'NONE'
      })`,
    );
    const ref = {
      orderId: order.id,
      orderName: order.name,
      adminUrl: `https://${shopDomain}/admin/orders/${numericId}`,
    };
    // Commit the idempotency reservation only now that a REAL order exists.
    // Pass the order total so per-agent order-value analytics can sum it.
    await this.orderIdempotency.finalize(
      reservationId,
      ref,
      {
        total: order.totalPriceSet?.shopMoney?.amount ?? null,
        currency: order.totalPriceSet?.shopMoney?.currencyCode ?? null,
      },
      dto.source === 'abandoned_cart' ? 'abandoned_cart' : 'inbox',
    );
    // ── Partial payment (advance) ─────────────────────────────────────────
    // The customer paid a fixed advance (bank/JazzCash); the COD courier
    // collects the balance. Try to record it as a real Shopify payment (works on
    // Shopify Plus only). Either way CodesApp keeps the advance on its order row
    // (`advance_amount`) and `total_outstanding` = total - advance, so booking,
    // slips, loadsheets and statements all use the balance.
    const orderTotal = Number(order.totalPriceSet?.shopMoney?.amount ?? 0);
    const currency = order.totalPriceSet?.shopMoney?.currencyCode ?? 'PKR';
    let outstanding: number | null = dto.prepaid
      ? 0
      : orderTotal || null;
    let finStatus: string | null = dto.prepaid ? 'PAID' : null;
    const deposit = Number(dto.depositAmount ?? 0);
    const advanceRequested = !dto.prepaid && deposit > 0;
    let advanceInShopify = false;
    if (!dto.prepaid && deposit > 0 && orderTotal > 0) {
      if (deposit >= orderTotal) {
        // Advance covers (or exceeds) the whole order → mark it fully paid.
        const paid = await this.markOrderPaid(companyId, order.id);
        if (paid.ok) {
          outstanding = 0;
          finStatus = 'PAID';
        }
      } else {
        const ok = await this.recordPartialPayment(
          api,
          order.id,
          deposit,
          currency,
        );
        advanceInShopify = ok;
        outstanding = codToCollect(orderTotal, orderTotal, deposit);
        if (ok) finStatus = 'PARTIALLY_PAID';
        else
          this.logger.log(
            `Advance ${deposit} ${currency} on ${order.name} kept in CodesApp (company ${companyId}); Shopify did not record it (non-Plus store)`,
          );
      }
    }

    // Seed the orders mirror immediately (source='codesapp') so this order is in
    // the fulfilment queue at once; the orders/create webhook echo will UPDATE
    // the same row (canonical GID) rather than create a second — no doubling.
    const mirror = this.orderSync
      .upsertOrder(
        companyId,
        {
          orderGid: order.id,
          orderName: order.name,
          orderNumber: numericId ?? null,
          customerName: dto.customerName ?? null,
          phone: dto.phone ?? null,
          email: dto.email ?? null,
          city: dto.city ?? null,
          address1: dto.address1 ?? null,
          countryCode: dto.countryCode ?? null,
          totalPrice: order.totalPriceSet?.shopMoney?.amount
            ? Number(order.totalPriceSet.shopMoney.amount)
            : null,
          totalOutstanding: outstanding,
          financialStatus: finStatus ?? undefined,
          currency: order.totalPriceSet?.shopMoney?.currencyCode ?? null,
          fulfillmentStatus: 'unfulfilled',
          shopifyCreatedAt: new Date(),
          ...(advanceRequested && orderTotal > deposit
            ? { advanceAmount: deposit, advanceInShopify }
            : {}),
        },
        'codesapp',
        storeId,
      )
      // The note typed on the order form is the team's note here too (it used
      // to reach Shopify only and looked lost in CodesApp).
      .then(() => (dto.note?.trim() ? this.updateInternalNote(companyId, order.id, dto.note).then(() => undefined) : undefined))
      .catch(() => undefined);
    // Remember the store for this chat so the next order pre-selects it and the
    // AI auto-order uses it (per-conversation default-store resolution).
    if (dto.conversationId && storeId) {
      void this.prisma.conversation
        .update({
          where: { id: dto.conversationId },
          data: { last_shopify_store_id: storeId },
        })
        .catch(() => undefined);
    }
    // A prepaid order is paid → confirmed. Push the confirm tag to Shopify once
    // the mirror row exists (best-effort). The orders/create webhook echo would
    // also do this, but doing it here makes it work even if that webhook isn't
    // subscribed; the `manual_confirmed_at` guard prevents a double-tag.
    if (dto.prepaid) {
      void mirror.then(() =>
        this.autoConfirmPaidOrder(companyId, order.id, 'paid'),
      );
    }
    // Tell the agent where the advance lives: Shopify too (Plus) or CodesApp
    // only. Either way the courier is booked for the balance.
    if (advanceRequested) await mirror;
    return advanceRequested
      ? {
          ...ref,
          advance: deposit,
          advanceInShopify: advanceInShopify || finStatus === 'PAID',
          codToCollect: outstanding ?? undefined,
        }
      : ref;
    } catch (e) {
      // Any failure between reservation and a confirmed order → release the
      // slot (marked 'failed' with a short TTL so an immediate retry can't
      // double-create, but a genuine later retry can proceed). Then rethrow the
      // original error so the caller's contract is unchanged.
      await this.orderIdempotency.release(reservationId);
      throw e;
    }
  }

  /** One raw POST to the Shopify Admin GraphQL endpoint (no retry/parse). */
  private shopifyGraphqlOnce(
    shopDomain: string,
    apiVersion: string,
    token: string,
    body: string,
  ): Promise<{ status: number; retryAfterMs: number | null; raw: string }> {
    return new Promise((resolve, reject) => {
      const req = https.request(
        {
          host: shopDomain,
          method: 'POST',
          path: `/admin/api/${apiVersion}/graphql.json`,
          headers: {
            'x-shopify-access-token': token,
            'content-type': 'application/json',
            'content-length': Buffer.byteLength(body),
          },
          timeout: SHOPIFY_TIMEOUT_MS,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            const ra = res.headers['retry-after'];
            const raNum = Number(Array.isArray(ra) ? ra[0] : ra);
            resolve({
              status: res.statusCode ?? 0,
              retryAfterMs: Number.isFinite(raNum) ? raNum * 1000 : null,
              raw,
            });
          });
        },
      );
      req.on('timeout', () => req.destroy(new Error('Shopify API timed out')));
      req.on('error', reject);
      req.write(body);
      req.end();
    });
  }

  /**
   * Shopify Admin GraphQL call with RATE-LIMIT awareness. Shopify pushes back two
   * ways under load — an HTTP 429 (honor `Retry-After`) or a 200 whose body carries
   * a `THROTTLED` error plus a `extensions.cost.throttleStatus` bucket. Either way
   * we wait just long enough for the bucket to refill and retry (a few times),
   * instead of surfacing the throttle as a hard failure. This is what lets the
   * courier-settlement apply (and order sync / AI auto-order / archive) run several
   * calls in parallel without turning rate-limit pushback into dropped work. If
   * still throttled after the last attempt we return the body unchanged, so the
   * caller's existing error handling is preserved (no behavior change when not
   * throttled). Cap each wait so a hung bucket can't stall a worker indefinitely.
   */
  async shopifyGraphql<T>(
    shopDomain: string,
    apiVersion: string,
    token: string,
    query: string,
    variables: Record<string, unknown>,
  ): Promise<T> {
    const body = JSON.stringify({ query, variables });
    const MAX_ATTEMPTS = 4;
    const MAX_WAIT_MS = 10_000;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const { status, retryAfterMs, raw } = await this.shopifyGraphqlOnce(
        shopDomain,
        apiVersion,
        token,
        body,
      );

      // HTTP 429 — honor Retry-After (fall back to a linear backoff), then retry.
      if (status === 429) {
        if (attempt >= MAX_ATTEMPTS) {
          throw new Error(
            `Shopify API 429 (throttled after ${MAX_ATTEMPTS} attempts): ${raw.slice(0, 200)}`,
          );
        }
        const waitMs = Math.min(retryAfterMs ?? attempt * 1000, MAX_WAIT_MS);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }

      if (status < 200 || status >= 300) {
        throw new Error(`Shopify API ${status}: ${raw.slice(0, 300)}`);
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error('Shopify API parse error');
      }

      // GraphQL-level throttle: a 200 whose errors[] carry code THROTTLED. Wait for
      // the cost bucket to refill (requestedQueryCost vs currentlyAvailable at
      // restoreRate/sec), then retry. On the last attempt fall through and return
      // the body so the caller handles it exactly as before.
      const env = parsed as {
        errors?: Array<{ extensions?: { code?: string } }>;
        extensions?: {
          cost?: {
            requestedQueryCost?: number;
            throttleStatus?: { currentlyAvailable?: number; restoreRate?: number };
          };
        };
      };
      const isThrottled =
        Array.isArray(env.errors) &&
        env.errors.some((e) => e?.extensions?.code === 'THROTTLED');
      if (isThrottled && attempt < MAX_ATTEMPTS) {
        const cost = env.extensions?.cost;
        const need = Number(cost?.requestedQueryCost) || 0;
        const avail = Number(cost?.throttleStatus?.currentlyAvailable) || 0;
        const rate = Number(cost?.throttleStatus?.restoreRate) || 50;
        const deficit = Math.max(need - avail, 0);
        const waitMs = Math.min(Math.max((deficit / rate) * 1000, 500), MAX_WAIT_MS);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }

      return parsed as T;
    }

    // Unreachable in practice (the last attempt returns), but keeps TS happy.
    throw new Error(`Shopify API throttled after ${MAX_ATTEMPTS} attempts`);
  }

  getOAuthUrl(companyId: number): { url: string } {
    const clientId = this.config.get('SHOPIFY_CLIENT_ID');
    const appUrl = this.config.get('APP_URL');
    const state = Buffer.from(JSON.stringify({ companyId })).toString('base64');
    const redirectUri = `${appUrl}/integrations/shopify/callback`;
    const scopes = 'read_orders,read_customers';

    // Shop domain must be provided by client — this returns the template URL
    const url = `https://{shop}.myshopify.com/admin/oauth/authorize?client_id=${clientId}&scope=${scopes}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}`;
    return { url };
  }

  async handleCallback(shop: string, code: string, state: string) {
    let companyId: number;
    try {
      const decoded = JSON.parse(Buffer.from(state, 'base64').toString('utf8'));
      companyId = decoded.companyId;
    } catch {
      throw new UnauthorizedException('Invalid OAuth state');
    }

    // Exchange code for access token
    const clientId = this.config.get('SHOPIFY_CLIENT_ID');
    const clientSecret = this.config.get('SHOPIFY_CLIENT_SECRET');
    const appUrl = this.config.get('APP_URL');

    const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code }),
    });

    if (!res.ok) throw new UnauthorizedException('Shopify token exchange failed');

    const { access_token } = (await res.json()) as { access_token: string };
    const webhookSecret = this.config.get('SHOPIFY_WEBHOOK_SECRET') ?? '';

    const encryptedToken = this.encryption.encrypt(access_token);
    const encryptedSecret = this.encryption.encrypt(webhookSecret);

    await this.prisma.shopifyIntegration.upsert({
      where: { company_id: companyId },
      create: {
        company_id: companyId,
        shop_domain: shop,
        access_token_encrypted: encryptedToken,
        webhook_secret_encrypted: encryptedSecret,
        active_events: [
          'orders/create',
          'orders/fulfilled',
          'orders/cancelled',
          'fulfillments/update',
          'checkouts/create',
          'checkouts/update',
        ],
        status: 'active',
      },
      update: {
        shop_domain: shop,
        access_token_encrypted: encryptedToken,
        webhook_secret_encrypted: encryptedSecret,
        status: 'active',
      },
    });

    return { message: 'Shopify connected', shop };
  }

  async handleWebhook(
    topic: string,
    hmac: string,
    rawBody: Buffer,
  ): Promise<void> {
    const secret = this.config.get('SHOPIFY_WEBHOOK_SECRET');
    if (!secret) return;

    const expected = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('base64');

    if (!crypto.timingSafeEqual(Buffer.from(hmac), Buffer.from(expected))) {
      throw new UnauthorizedException('Invalid Shopify HMAC');
    }

    this.logger.log(`Shopify webhook received: ${topic}`);

    // TODO (Phase 2): Wire up order event handlers when templates module exists
    // Handlers needed: orders/create, orders/fulfilled, orders/cancelled, orders/paid
  }

  async getIntegration(companyId: number) {
    const integration = await this.prisma.shopifyIntegration.findUnique({
      where: { company_id: companyId },
      select: {
        id: true,
        shop_domain: true,
        active_events: true,
        status: true,
        created_at: true,
      },
    });
    if (!integration) throw new NotFoundException('No Shopify integration found');
    return integration;
  }

  /** Settings UI variant — returns null instead of throwing when unlinked. */
  async getIntegrationOrNull(companyId: number) {
    return this.prisma.shopifyIntegration.findUnique({
      where: { company_id: companyId },
      select: {
        id: true,
        shop_domain: true,
        active_events: true,
        status: true,
        created_at: true,
      },
    });
  }

  async updateEvents(companyId: number, events: string[]) {
    const allowed = [
      'orders/create',
      'orders/paid',
      'orders/fulfilled',
      'orders/cancelled',
      'fulfillments/update',
      'checkouts/create',
      'checkouts/update',
    ];
    const clean = Array.from(
      new Set(events.filter((e) => allowed.includes(e))),
    );
    const integration = await this.prisma.shopifyIntegration.findUnique({
      where: { company_id: companyId },
      select: { id: true },
    });
    if (!integration) throw new NotFoundException('No Shopify integration found');
    return this.prisma.shopifyIntegration.update({
      where: { company_id: companyId },
      data: { active_events: clean },
      select: {
        id: true,
        shop_domain: true,
        active_events: true,
        status: true,
        created_at: true,
      },
    });
  }

  async disconnect(companyId: number) {
    await this.prisma.shopifyIntegration.delete({
      where: { company_id: companyId },
    });
    return { message: 'Shopify disconnected' };
  }

  // ── Multi-Store management (Settings → Shopify stores) ──────────────────

  /** Public-safe view of a store (no secrets). */
  private storePublic(s: {
    id: number;
    provider?: string;
    label: string | null;
    shop_domain: string;
    base_url?: string | null;
    api_version: string | null;
    webhook_key: string;
    admin_token_encrypted: string;
    wc_consumer_key_encrypted?: string | null;
    wc_consumer_secret_encrypted?: string | null;
    webhook_secret_encrypted: string | null;
    app_secret_encrypted?: string | null;
    status: string;
    is_primary: boolean;
    token_invalid_at?: Date | null;
    auth_mode?: string | null;
    client_id_encrypted?: string | null;
    client_secret_encrypted?: string | null;
    last_webhook_at?: Date | null;
    webhook_refused_at?: Date | null;
    plugin_version?: string | null;
  }) {
    const origin = (
      this.config.get<string>('APP_URL') ?? 'https://apps.codentra.pk'
    ).replace(/\/+$/, '');
    const provider = s.provider === 'woocommerce' ? 'woocommerce' : 'shopify';
    // Woo uses /webhooks/woocommerce/{key}; Shopify uses /webhooks/shopify/{key}.
    const webhookBase = provider === 'woocommerce' ? 'woocommerce' : 'shopify';
    return {
      id: s.id,
      provider,
      label: s.label,
      shopDomain: s.shop_domain,
      baseUrl: s.base_url ?? null,
      apiVersion: s.api_version,
      webhookKey: s.webhook_key,
      webhookUrl: `${origin}/webhooks/${webhookBase}/${s.webhook_key}`,
      // How this store authenticates: 'legacy' (pasted admin token) or
      // 'client_credentials' (Dev Dashboard app; token minted on demand).
      authMode:
        s.auth_mode === 'client_credentials' ? 'client_credentials' : 'legacy',
      // "A usable credential is present" — legacy: the admin token; CC: the
      // client id + secret pair. Secrets themselves are NEVER returned.
      adminTokenSet:
        s.auth_mode === 'client_credentials'
          ? !!(s.client_id_encrypted && s.client_secret_encrypted)
          : !!s.admin_token_encrypted,
      clientCredentialsSet: !!(
        s.client_id_encrypted && s.client_secret_encrypted
      ),
      // For a Woo store "credentials present" means the consumer key/secret pair.
      wcCredentialsSet: !!(s.wc_consumer_key_encrypted && s.wc_consumer_secret_encrypted),
      webhookSecretSet: !!s.webhook_secret_encrypted,
      appSecretSet: !!s.app_secret_encrypted,
      status: s.status,
      isPrimary: s.is_primary,
      // true when Shopify last rejected this store's Admin API token (401) — the
      // UI shows a "reconnect" prompt until a token re-save or a successful call.
      tokenInvalid: !!s.token_invalid_at,
      tokenInvalidAt: s.token_invalid_at ?? null,
      // WooCommerce connection check: last order webhook accepted / refused.
      lastWebhookAt: s.last_webhook_at ?? null,
      webhookRefusedAt: s.webhook_refused_at ?? null,
      pluginVersion: s.plugin_version ?? null,
    };
  }

  async listStores(companyId: number) {
    const stores = await this.prisma.shopifyStore.findMany({
      where: { company_id: companyId },
      orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
    });
    return stores.map((s) => this.storePublic(s));
  }

  /**
   * Agent-safe minimal store list for the create-order picker (no secrets, no
   * @Roles). Returns active stores only, default first. Empty array when the
   * tenant hasn't been backfilled/added any store yet (picker then hides and
   * the order defaults to the primary/legacy store).
   */
  async listStoresBrief(companyId: number) {
    const stores = await this.prisma.shopifyStore.findMany({
      where: { company_id: companyId, status: 'active' },
      orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
      select: { id: true, provider: true, label: true, shop_domain: true, base_url: true, is_primary: true, token_invalid_at: true },
    });
    return stores.map((s) => ({
      id: s.id,
      provider: s.provider === 'woocommerce' ? 'woocommerce' : 'shopify',
      label: s.label || s.shop_domain || s.base_url || 'Store',
      shopDomain: s.shop_domain,
      isPrimary: s.is_primary,
      // Lets the Orders board warn that a store needs reconnecting (no secrets).
      tokenInvalid: !!s.token_invalid_at,
    }));
  }

  private async mintStoreWebhookKey(companyId: number): Promise<string> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { company_name: true },
    });
    const slug =
      (company?.company_name ?? 'store')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'store';
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = `${slug}-sh-${crypto
        .randomBytes(attempt === 0 ? 4 : 6)
        .toString('hex')}`;
      const clash = await this.prisma.shopifyStore.findUnique({
        where: { webhook_key: candidate },
        select: { id: true },
      });
      if (!clash) return candidate;
    }
    return `store-${crypto.randomBytes(10).toString('hex')}`;
  }

  async addStore(
    companyId: number,
    dto: {
      provider?: 'shopify' | 'woocommerce';
      label?: string;
      shopDomain?: string;
      apiVersion?: string;
      adminToken?: string;
      webhookSecret?: string;
      // Shopify Dev Dashboard app (client-credentials auth).
      authMode?: 'legacy' | 'client_credentials';
      clientId?: string;
      clientSecret?: string;
      // WooCommerce fields.
      baseUrl?: string;
      consumerKey?: string;
      consumerSecret?: string;
    },
  ) {
    if (this.encryption.isUsingPlaceholderKey()) {
      throw new ServiceUnavailableException(
        'Server encryption key is not configured — refusing to store secrets.',
      );
    }
    const provider = dto.provider === 'woocommerce' ? 'woocommerce' : 'shopify';
    // Client-credentials is a Shopify-only auth mode; Woo rows stay 'legacy'.
    const authMode =
      provider === 'shopify' && dto.authMode === 'client_credentials'
        ? 'client_credentials'
        : 'legacy';
    let shopDomain = '';
    let baseUrl: string | null = null;
    if (provider === 'woocommerce') {
      baseUrl = (dto.baseUrl || '').trim().replace(/\/+$/, '');
      if (!/^https?:\/\//i.test(baseUrl)) baseUrl = baseUrl ? `https://${baseUrl}` : '';
      if (!baseUrl) throw new BadRequestException('A WooCommerce store URL is required.');
      if (!dto.consumerKey || !dto.consumerSecret) {
        throw new BadRequestException('WooCommerce consumer key and secret are required.');
      }
    } else {
      shopDomain = this.normalizeShopDomain(dto.shopDomain || '');
      if (!shopDomain) throw new BadRequestException('A store domain is required.');
      if (authMode === 'client_credentials') {
        if (!dto.clientId?.trim() || !dto.clientSecret?.trim()) {
          throw new BadRequestException(
            'Client ID and Client secret are required for a Dev Dashboard (client-credentials) app.',
          );
        }
      } else if (!dto.adminToken || dto.adminToken.trim().length < 8) {
        throw new BadRequestException('Admin API token looks too short.');
      }
    }
    const existingCount = await this.prisma.shopifyStore.count({
      where: { company_id: companyId },
    });
    // Allowance gate (super-admin controlled): a tenant can only add up to its
    // effective store limit (override ?? plan). Default plan limit is 1, so
    // multi-store is OFF until the super-admin raises the allowance.
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: {
        shopify_store_limit_override: true,
        subscription: { select: { shopify_store_limit: true } },
      },
    });
    const storeLimit =
      company?.shopify_store_limit_override ??
      company?.subscription?.shopify_store_limit ??
      1;
    if (existingCount >= storeLimit) {
      throw new ForbiddenException(
        `Your plan allows ${storeLimit} store${storeLimit === 1 ? '' : 's'}. Contact support to add more.`,
      );
    }
    // Client-credentials: validate the Client ID/secret NOW by minting a real
    // token. Broken creds (wrong app / not installed / different org) fail here,
    // so we never save a store that can't authenticate. `grantedScope` is
    // surfaced once so a missing scope is obvious immediately.
    let grantedScope: string | undefined;
    if (authMode === 'client_credentials') {
      const res = await this.shopifyToken.validateCredentials(
        shopDomain,
        dto.clientId!.trim(),
        dto.clientSecret!.trim(),
      );
      grantedScope = res.scope;
    }
    const webhookKey = await this.mintStoreWebhookKey(companyId);
    const store = await this.prisma.shopifyStore.create({
      data: {
        company_id: companyId,
        provider,
        label: dto.label?.trim() || null,
        shop_domain: shopDomain,
        base_url: baseUrl,
        api_version: provider === 'shopify' ? this.normalizeApiVersion(dto.apiVersion) : null,
        auth_mode: authMode,
        client_id_encrypted:
          authMode === 'client_credentials'
            ? this.encryption.encrypt(dto.clientId!.trim())
            : null,
        client_secret_encrypted:
          authMode === 'client_credentials'
            ? this.encryption.encrypt(dto.clientSecret!.trim())
            : null,
        // admin_token stays NOT NULL; a Woo row AND a client-credentials row
        // store '' here (CC mints its token on demand; it isn't persisted).
        admin_token_encrypted:
          provider === 'shopify' && authMode === 'legacy'
            ? this.encryption.encrypt((dto.adminToken || '').trim())
            : '',
        wc_consumer_key_encrypted:
          provider === 'woocommerce' ? this.encryption.encrypt((dto.consumerKey || '').trim()) : null,
        wc_consumer_secret_encrypted:
          provider === 'woocommerce' ? this.encryption.encrypt((dto.consumerSecret || '').trim()) : null,
        webhook_key: webhookKey,
        webhook_secret_encrypted: dto.webhookSecret?.trim()
          ? this.encryption.encrypt(dto.webhookSecret.trim())
          : null,
        is_primary: existingCount === 0, // first store is primary
        status: 'active',
      },
    });
    const pub = this.storePublic(store);
    return grantedScope !== undefined ? { ...pub, grantedScope } : pub;
  }

  async updateStore(
    companyId: number,
    storeId: number,
    dto: {
      label?: string;
      shopDomain?: string;
      apiVersion?: string;
      adminToken?: string; // blank = keep
      webhookSecret?: string; // blank = keep
      appSecret?: string; // custom app API secret key; '' clears
      status?: string;
      // Shopify Dev Dashboard app (client-credentials auth). blank = keep.
      authMode?: 'legacy' | 'client_credentials';
      clientId?: string;
      clientSecret?: string;
      // WooCommerce (blank = keep)
      baseUrl?: string;
      consumerKey?: string;
      consumerSecret?: string;
    },
  ) {
    const store = await this.prisma.shopifyStore.findFirst({
      where: { id: storeId, company_id: companyId },
    });
    if (!store) throw new NotFoundException('Store not found');
    const data: Record<string, unknown> = {};
    if (dto.label !== undefined) data.label = dto.label.trim() || null;
    if (dto.shopDomain !== undefined && store.provider !== 'woocommerce') {
      const d = this.normalizeShopDomain(dto.shopDomain);
      if (!d) throw new BadRequestException('A store domain is required.');
      data.shop_domain = d;
    }
    if (dto.baseUrl !== undefined && store.provider === 'woocommerce') {
      let b = (dto.baseUrl || '').trim().replace(/\/+$/, '');
      if (b && !/^https?:\/\//i.test(b)) b = `https://${b}`;
      if (!b) throw new BadRequestException('A WooCommerce store URL is required.');
      data.base_url = b;
    }
    if (dto.consumerKey && dto.consumerKey.trim())
      data.wc_consumer_key_encrypted = this.encryption.encrypt(dto.consumerKey.trim());
    if (dto.consumerSecret && dto.consumerSecret.trim())
      data.wc_consumer_secret_encrypted = this.encryption.encrypt(dto.consumerSecret.trim());
    if (dto.apiVersion !== undefined && store.provider !== 'woocommerce')
      data.api_version = this.normalizeApiVersion(dto.apiVersion);
    if (dto.adminToken && dto.adminToken.trim().length >= 8) {
      data.admin_token_encrypted = this.encryption.encrypt(dto.adminToken.trim());
      // A freshly-saved token clears any prior "token invalid" (401) flag so the
      // reconnect prompt disappears; the next real call re-flags if still bad.
      data.token_invalid_at = null;
    }
    if (dto.webhookSecret !== undefined)
      data.webhook_secret_encrypted = dto.webhookSecret.trim()
        ? this.encryption.encrypt(dto.webhookSecret.trim())
        : null;
    if (dto.appSecret !== undefined && store.provider !== 'woocommerce')
      data.app_secret_encrypted = dto.appSecret.trim()
        ? this.encryption.encrypt(dto.appSecret.trim())
        : null;
    if (dto.status && ['active', 'inactive'].includes(dto.status))
      data.status = dto.status;

    // ── Auth mode (Shopify only) — legacy token ⇄ client-credentials ──
    let grantedScope: string | undefined;
    if (store.provider !== 'woocommerce') {
      const nextMode = dto.authMode ?? store.auth_mode ?? 'legacy';
      if (nextMode === 'client_credentials') {
        // Resolve effective creds (new value, else keep the stored one).
        const clientId =
          dto.clientId?.trim() ||
          (store.client_id_encrypted
            ? this.encryption.decrypt(store.client_id_encrypted)
            : '');
        const clientSecret =
          dto.clientSecret?.trim() ||
          (store.client_secret_encrypted
            ? this.encryption.decrypt(store.client_secret_encrypted)
            : '');
        if (!clientId || !clientSecret) {
          throw new BadRequestException(
            'Client ID and Client secret are required for a Dev Dashboard (client-credentials) app.',
          );
        }
        const effectiveDomain = this.normalizeShopDomain(
          (data.shop_domain as string | undefined) ?? store.shop_domain,
        );
        // Validate by minting a real token (and prime the cache for this store).
        const res = await this.shopifyToken.validateCredentials(
          effectiveDomain,
          clientId,
          clientSecret,
          store.id,
        );
        grantedScope = res.scope;
        data.auth_mode = 'client_credentials';
        if (dto.clientId?.trim())
          data.client_id_encrypted = this.encryption.encrypt(dto.clientId.trim());
        if (dto.clientSecret?.trim())
          data.client_secret_encrypted = this.encryption.encrypt(
            dto.clientSecret.trim(),
          );
        data.token_invalid_at = null;
      } else if (dto.authMode === 'legacy') {
        // Switching to (or staying) legacy: a usable admin token must exist —
        // either provided in this request or already stored.
        const hasNewToken = !!(dto.adminToken && dto.adminToken.trim().length >= 8);
        if (!hasNewToken && !store.admin_token_encrypted) {
          throw new BadRequestException(
            'An Admin API token is required for a legacy custom app.',
          );
        }
        data.auth_mode = 'legacy';
        // Any client-credentials cache for this store is now stale.
        this.shopifyToken.invalidateToken(store.id);
      }
    }

    const updated = await this.prisma.shopifyStore.update({
      where: { id: store.id },
      data,
    });
    const pub = this.storePublic(updated);
    return grantedScope !== undefined ? { ...pub, grantedScope } : pub;
  }

  /** Mark one store the company default; clears the flag on its siblings. */
  async setDefaultStore(companyId: number, storeId: number) {
    const store = await this.prisma.shopifyStore.findFirst({
      where: { id: storeId, company_id: companyId },
      select: { id: true },
    });
    if (!store) throw new NotFoundException('Store not found');
    await this.prisma.$transaction([
      this.prisma.shopifyStore.updateMany({
        where: { company_id: companyId, is_primary: true },
        data: { is_primary: false },
      }),
      this.prisma.shopifyStore.update({
        where: { id: store.id },
        data: { is_primary: true },
      }),
    ]);
    return { message: 'Default store updated' };
  }

  /** The tenant's fixed order store (null = agents choose per order). */
  async getFixedOrderStore(companyId: number): Promise<{ fixedStoreId: number | null }> {
    const c = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { order_fixed_store_id: true },
    });
    return { fixedStoreId: c?.order_fixed_store_id ?? null };
  }

  /** Lock (or clear, storeId=null) the store all chat orders are created in. */
  async setFixedOrderStore(companyId: number, storeId: number | null) {
    if (storeId != null) {
      const store = await this.prisma.shopifyStore.findFirst({
        where: { id: storeId, company_id: companyId },
        select: { id: true },
      });
      if (!store) throw new NotFoundException('Store not found');
    }
    await this.prisma.company.update({
      where: { id: companyId },
      data: { order_fixed_store_id: storeId },
    });
    return { fixedStoreId: storeId };
  }

  async removeStore(companyId: number, storeId: number) {
    const store = await this.prisma.shopifyStore.findFirst({
      where: { id: storeId, company_id: companyId },
      select: { id: true, is_primary: true },
    });
    if (!store) throw new NotFoundException('Store not found');
    // Detach the 1:1 order-config (keep history on orders/shipments — the
    // stamp is a nullable Int with no FK, so deleting the store leaves rows
    // pointing at a gone id; that's acceptable for historical display).
    await this.prisma.shopifyOrderConfig
      .updateMany({ where: { shopify_store_id: store.id }, data: { shopify_store_id: null } })
      .catch(() => undefined);
    // Clear the fixed-order-store lock if it pointed at the removed store.
    await this.prisma.company
      .updateMany({
        where: { id: companyId, order_fixed_store_id: store.id },
        data: { order_fixed_store_id: null },
      })
      .catch(() => undefined);
    await this.prisma.shopifyStore.delete({ where: { id: store.id } });
    // Inventory mirror rows have no FK to the store: left behind they doubled
    // analytics + Growth COGS once the store was re-added (same variant gids).
    // Movements cascade with their variant.
    await this.prisma.inventoryVariant
      .deleteMany({ where: { company_id: companyId, shopify_store_id: store.id } })
      .catch(() => undefined);
    await this.prisma.inventoryProduct
      .deleteMany({ where: { company_id: companyId, shopify_store_id: store.id } })
      .catch(() => undefined);
    // v2: the removed store's products/policies must not stay retrievable.
    await this.rag.clear(companyId, undefined, store.id).catch(() => undefined);
    await this.prisma.whatsAppNumber
      .updateMany({ where: { company_id: companyId, default_store_id: store.id }, data: { default_store_id: null } })
      .catch(() => undefined);
    // Promote another store to primary if we removed the primary one.
    if (store.is_primary) {
      const next = await this.prisma.shopifyStore.findFirst({
        where: { company_id: companyId },
        orderBy: { id: 'asc' },
        select: { id: true },
      });
      if (next) {
        await this.prisma.shopifyStore.update({
          where: { id: next.id },
          data: { is_primary: true },
        });
      }
    }
    return { message: 'Store removed' };
  }

  /**
   * Per-tenant Shopify webhook key (mirrors Meta Option B `webhook_key`).
   * Immutable, company-name-seeded, generated once — the client pastes
   * `/webhooks/shopify/{key}` into their own Shopify app's webhook config.
   */
  private async ensureShopifyWebhookKey(companyId: number): Promise<string> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { company_name: true, shopify_webhook_key: true },
    });
    if (!company) throw new NotFoundException('Company not found');
    if (company.shopify_webhook_key) return company.shopify_webhook_key;

    const slug =
      company.company_name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'company';
    let key = `${slug}-sh-${crypto.randomBytes(6).toString('hex')}`;
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = `${slug}-sh-${crypto
        .randomBytes(attempt === 0 ? 3 : 5)
        .toString('hex')}`;
      const clash = await this.prisma.company.findFirst({
        where: { shopify_webhook_key: candidate },
        select: { id: true },
      });
      if (!clash) {
        key = candidate;
        break;
      }
    }
    await this.prisma.company.update({
      where: { id: companyId },
      data: { shopify_webhook_key: key },
    });
    return key;
  }

  /** The per-tenant Shopify webhook callback URL (origin + `/webhooks/shopify/{key}`). */
  private async tenantWebhookUrl(companyId: number): Promise<string> {
    const key = await this.ensureShopifyWebhookKey(companyId);
    const origin = (this.config.get<string>('APP_URL') ?? 'https://apps.codentra.pk').replace(
      /\/+$/,
      '',
    );
    return `${origin}/webhooks/shopify/${key}`;
  }

  /**
   * Auto-register the abandoned-cart webhook topics (checkouts/create + update)
   * on the tenant's Shopify store via the Admin API, pointing at THEIR per-tenant
   * URL — so carts flow in without the client editing Shopify by hand. Idempotent:
   * an "already taken" (same topic+URL) is treated as success. Owner/admin only.
   *
   * NOTE: Admin-API-created webhooks are HMAC-signed with the custom app's API
   * SECRET KEY, so the tenant's stored Shopify webhook secret must equal that for
   * inbound verification to pass — surfaced to the UI as `secretHint`.
   */
  async registerCheckoutWebhooks(companyId: number): Promise<{
    url: string;
    results: Array<{ topic: string; ok: boolean; message: string }>;
    secretHint: string;
  }> {
    const origin = (
      this.config.get<string>('APP_URL') ?? 'https://apps.codentra.pk'
    ).replace(/\/+$/, '');
    const topics = ['CHECKOUTS_CREATE', 'CHECKOUTS_UPDATE'];
    const mutation = `mutation($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) {
      webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) {
        webhookSubscription { id }
        userErrors { field message }
      }
    }`;
    type Res = {
      data?: {
        webhookSubscriptionCreate?: {
          webhookSubscription?: { id?: string } | null;
          userErrors?: Array<{ message?: string }>;
        };
      };
      errors?: Array<{ message: string }>;
    };

    // Multi-Store: register the checkout topics on EVERY active Shopify store,
    // each pointing at that store's OWN per-store webhook URL
    // (/webhooks/shopify/{store.webhook_key}) so inbound carts route to the
    // right store (handleTenantOrderWebhook resolves storeId from the key).
    // The old code subscribed the PRIMARY store only, at the company-level URL —
    // so a secondary store's abandoned carts were never delivered. Legacy
    // single-store companies (no store rows) fall back to the company URL.
    const stores = await this.prisma.shopifyStore.findMany({
      where: { company_id: companyId, status: 'active', provider: 'shopify' },
      orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
      select: { id: true, label: true, shop_domain: true, webhook_key: true },
    });

    const targets: Array<{ storeId: number | null; url: string; label: string }> =
      stores.length
        ? stores
            .filter((s) => !!s.webhook_key)
            .map((s) => ({
              storeId: s.id,
              url: `${origin}/webhooks/shopify/${s.webhook_key}`,
              label: s.label || s.shop_domain,
            }))
        : [
            {
              storeId: null,
              url: await this.tenantWebhookUrl(companyId),
              label: 'store',
            },
          ];

    const results: Array<{ topic: string; ok: boolean; message: string }> = [];
    const multi = targets.length > 1;
    for (const target of targets) {
      let api: Awaited<ReturnType<typeof this.requireAdminApi>>;
      try {
        api = await this.requireAdminApi(companyId, target.storeId);
      } catch (e) {
        for (const topic of topics) {
          results.push({
            topic: multi ? `${target.label} · ${topic}` : topic,
            ok: false,
            message: e instanceof Error ? e.message : String(e),
          });
        }
        continue;
      }
      for (const topic of topics) {
        const label = multi ? `${target.label} · ${topic}` : topic;
        try {
          const res = await this.shopifyGraphql<Res>(
            api.shopDomain,
            api.apiVersion,
            api.token,
            mutation,
            { topic, sub: { callbackUrl: target.url, format: 'JSON' } },
          );
          const errs = res?.data?.webhookSubscriptionCreate?.userErrors ?? [];
          const created =
            res?.data?.webhookSubscriptionCreate?.webhookSubscription?.id;
          const taken = errs.some((e) =>
            /already been taken|already exists/i.test(e.message ?? ''),
          );
          if (created || taken) {
            results.push({
              topic: label,
              ok: true,
              message: taken ? 'already registered' : 'registered',
            });
          } else {
            results.push({
              topic: label,
              ok: false,
              message:
                errs.map((e) => e.message).filter(Boolean).join('; ') ||
                res?.errors?.map((e) => e.message).join('; ') ||
                'failed',
            });
          }
        } catch (e) {
          results.push({
            topic: label,
            ok: false,
            message: e instanceof Error ? e.message : String(e),
          });
        }
      }
    }
    return {
      url: targets.map((t) => t.url).join('\n'),
      results,
      secretHint:
        'Set each store’s Shopify webhook signing secret (Settings → Shopify) to that store’s app API secret key so incoming webhooks verify.',
    };
  }

  /**
   * Subscribe INVENTORY_LEVELS_UPDATE to the STORE-SPECIFIC webhook URL
   * (/webhooks/shopify/{store.webhook_key}) so the payload routes to the right
   * store (applyInventoryLevelWebhook resolves storeId from the key). Idempotent
   * ("already taken" = success). Best-effort — never throws into the sync path.
   */
  async ensureInventoryWebhook(
    companyId: number,
    storeId: number,
  ): Promise<void> {
    try {
      const store = await this.prisma.shopifyStore.findFirst({
        where: { id: storeId, company_id: companyId },
        select: { webhook_key: true, provider: true },
      });
      if (!store || store.provider === 'woocommerce' || !store.webhook_key) {
        return;
      }
      const api = await this.requireAdminApi(companyId, storeId);
      const origin = (
        this.config.get<string>('APP_URL') ?? 'https://apps.codentra.pk'
      ).replace(/\/+$/, '');
      const url = `${origin}/webhooks/shopify/${store.webhook_key}`;
      const mutation = `mutation($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) {
        webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) {
          webhookSubscription { id }
          userErrors { field message }
        }
      }`;
      // v2: product changes keep the AI's catalogue knowledge fresh (each
      // fires a debounced per-store re-sync). "Already taken" = success.
      for (const topic of [
        'INVENTORY_LEVELS_UPDATE',
        'PRODUCTS_CREATE',
        'PRODUCTS_UPDATE',
        'PRODUCTS_DELETE',
      ]) {
        const r = (await this.shopifyGraphql(
          api.shopDomain,
          api.apiVersion,
          api.token,
          mutation,
          { topic, sub: { callbackUrl: url, format: 'JSON' } },
        ).catch((e) => {
          this.warnWebhookOnce(`sub:${storeId}:${topic}`, `ensureInventoryWebhook ${topic} (store ${storeId}) failed: ${e instanceof Error ? e.message : String(e)}`);
          return null;
        })) as { data?: { webhookSubscriptionCreate?: { userErrors?: Array<{ message?: string }> } } } | null;
        const errs = (r?.data?.webhookSubscriptionCreate?.userErrors ?? [])
          .map((u) => u.message ?? '')
          .filter((m) => m && !/already been taken|already exists/i.test(m));
        if (errs.length) this.warnWebhookOnce(`sub:${storeId}:${topic}`, `ensureInventoryWebhook ${topic} (store ${storeId}): ${errs.join('; ')}`);
      }
    } catch (e) {
      this.logger.warn(
        `ensureInventoryWebhook (store ${storeId}) failed: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  /**
   * Which of the two checkout topics are currently subscribed to OUR URL.
   * Best-effort (empty on any Admin-API failure) so the settings page never
   * breaks on this read.
   */
  async checkoutWebhookStatus(companyId: number): Promise<{
    url: string;
    create: boolean;
    update: boolean;
  }> {
    const origin = (
      this.config.get<string>('APP_URL') ?? 'https://apps.codentra.pk'
    ).replace(/\/+$/, '');

    // Multi-Store: report GREEN only when EVERY active store has the topic
    // subscribed to its OWN per-store URL — otherwise a secondary store that's
    // missing the webhook would hide behind the primary's green dot.
    const stores = await this.prisma.shopifyStore.findMany({
      where: { company_id: companyId, status: 'active', provider: 'shopify' },
      orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
      select: { id: true, webhook_key: true },
    });

    const targets: Array<{ storeId: number | null; url: string }> = stores.length
      ? stores
          .filter((s) => !!s.webhook_key)
          .map((s) => ({
            storeId: s.id,
            url: `${origin}/webhooks/shopify/${s.webhook_key}`,
          }))
      : [{ storeId: null, url: await this.tenantWebhookUrl(companyId).catch(() => '') }];

    const out = {
      url: targets.map((t) => t.url).join('\n'),
      create: targets.length > 0,
      update: targets.length > 0,
    };
    const query = `query {
      webhookSubscriptions(first: 100) {
        edges { node { topic endpoint { __typename ... on WebhookHttpEndpoint { callbackUrl } } } }
      }
    }`;
    type Res = {
      data?: {
        webhookSubscriptions?: {
          edges: Array<{
            node: {
              topic?: string;
              endpoint?: { callbackUrl?: string | null } | null;
            };
          }>;
        };
      };
    };
    for (const target of targets) {
      let api: Awaited<ReturnType<typeof this.requireAdminApi>>;
      try {
        api = await this.requireAdminApi(companyId, target.storeId);
      } catch {
        out.create = false;
        out.update = false;
        continue;
      }
      let create = false;
      let update = false;
      try {
        const res = await this.shopifyGraphql<Res>(
          api.shopDomain,
          api.apiVersion,
          api.token,
          query,
          {},
        );
        for (const edge of res?.data?.webhookSubscriptions?.edges ?? []) {
          const cb = edge.node.endpoint?.callbackUrl ?? '';
          if (target.url && cb !== target.url) continue;
          if (edge.node.topic === 'CHECKOUTS_CREATE') create = true;
          if (edge.node.topic === 'CHECKOUTS_UPDATE') update = true;
        }
      } catch {
        /* best-effort — a store we can't read drops the aggregate to false */
      }
      out.create = out.create && create;
      out.update = out.update && update;
    }
    return out;
  }

  private readonly webhookWarnedAt = new Map<string, number>();
  /** Log a webhook problem at most once per key per 10 minutes. */
  private warnWebhookOnce(key: string, msg: string): void {
    const now = Date.now();
    const last = this.webhookWarnedAt.get(key) ?? 0;
    if (now - last < 10 * 60_000) return;
    this.webhookWarnedAt.set(key, now);
    if (this.webhookWarnedAt.size > 2000) this.webhookWarnedAt.clear();
    this.logger.warn(msg);
  }

  /**
   * Per-tenant Shopify webhook receiver (Phase 2). Resolves the company by
   * the URL key, verifies the HMAC with THAT company's stored signing
   * secret, and parses `orders/create`. Phase 2 only validates + parses +
   * logs; the template send + order tagging come in Phase 4.
   */
  async handleTenantOrderWebhook(
    key: string,
    topic: string,
    hmacHeader: string,
    rawBody: Buffer,
    shopDomain: string,
  ): Promise<{ received: true; ignored?: string }> {
    // Multi-Store: a store's own webhook_key routes to that specific store (and
    // its signing secret). Fall back to the legacy per-company key during the
    // transition / for companies not yet backfilled.
    let company: { id: number } | null = null;
    let storeId: number | null = null;
    let secretEncrypted: string | null = null;
    // App-created subscriptions (inventory/products) are signed with the app's
    // own secret, which can differ from the webhook secret above.
    const extraSecretsEncrypted: string[] = [];
    let storeDomainOnFile: string | null = null;

    const store = await this.prisma.shopifyStore.findUnique({
      where: { webhook_key: key },
      select: {
        id: true,
        company_id: true,
        webhook_secret_encrypted: true,
        app_secret_encrypted: true,
        client_secret_encrypted: true,
        shop_domain: true,
      },
    });
    if (store) {
      company = { id: store.company_id };
      storeId = store.id;
      secretEncrypted = store.webhook_secret_encrypted;
      if (store.app_secret_encrypted) extraSecretsEncrypted.push(store.app_secret_encrypted);
      if (store.client_secret_encrypted) extraSecretsEncrypted.push(store.client_secret_encrypted);
      storeDomainOnFile = store.shop_domain;
    } else {
      const legacy = await this.prisma.company.findFirst({
        where: { shopify_webhook_key: key },
        select: { id: true, shopify_webhook_secret_encrypted: true },
      });
      if (legacy) {
        company = { id: legacy.id };
        secretEncrypted = legacy.shopify_webhook_secret_encrypted;
      }
    }

    if (!company) {
      throw new UnauthorizedException('Unknown Shopify webhook key');
    }
    const secrets: string[] = [];
    for (const enc of [secretEncrypted, ...extraSecretsEncrypted]) {
      if (!enc) continue;
      try {
        secrets.push(this.encryption.decrypt(enc));
      } catch {
        /* unreadable secret — skip it, the others may still verify */
      }
    }
    if (!secrets.length) {
      this.warnWebhookOnce(`nosecret:${storeId ?? key}`, `Shopify webhook ${topic} for store ${storeId ?? '?'} (company ${company.id}): no signing secret configured — rejected`);
      throw new UnauthorizedException(
        'Shopify webhook secret not configured for this store',
      );
    }

    // Warn-only sanity check: the store's own domain should match the webhook's
    // x-shopify-shop-domain header. A mismatch during the transition is logged,
    // not rejected, so a misconfigured key never silently drops orders.
    if (
      storeDomainOnFile &&
      shopDomain &&
      this.normalizeShopDomain(storeDomainOnFile) !==
        this.normalizeShopDomain(shopDomain)
    ) {
      this.warnWebhookOnce(
        `domain:${storeId}:${shopDomain}`,
        `Shopify webhook store-domain mismatch (store ${storeId}): on file ${storeDomainOnFile}, header ${shopDomain}`,
      );
    }

    if (matchShopifyHmac(rawBody, hmacHeader, secrets) < 0) {
      // A 401 is never logged by the global filter — say it here (throttled),
      // or a whole webhook topic can fail silently for months.
      this.warnWebhookOnce(
        `hmac:${storeId ?? key}:${topic}`,
        `Shopify webhook ${topic} for store ${storeId ?? '?'} (company ${company.id}) failed signature check against ${secrets.length} secret(s) — set the store's "App API secret key" in Settings → Stores`,
      );
      throw new UnauthorizedException('Invalid Shopify HMAC');
    }

    // Abandoned-cart recovery — a started-but-not-completed checkout. Records
    // it + schedules a delayed recovery template (gated; dark unless enabled).
    if (topic === 'checkouts/create' || topic === 'checkouts/update') {
      return this.handleAbandonedCheckout(company.id, rawBody, storeId);
    }

    // v2: a product was created/changed/deleted → refresh THIS store's AI
    // knowledge after a 10-min debounce (one pending sync per store).
    if (topic === 'products/create' || topic === 'products/update' || topic === 'products/delete') {
      if (storeId != null) {
        await this.requestKnowledgeSync(company.id, storeId, { delayMs: 10 * 60_000 }).catch(
          () => undefined,
        );
        // Inventory v2: mirror the product (new / changed / deleted listing,
        // status, price) for THIS store. Debounced per product.
        try {
          const p = JSON.parse(rawBody.toString('utf8')) as { id?: number | string; admin_graphql_api_id?: string };
          const gid = p.admin_graphql_api_id ?? (p.id != null ? `gid://shopify/Product/${p.id}` : null);
          if (gid && (await this.featureService.inventoryEnabled(company.id))) {
            await this.jobQueue.enqueue(
              'inventory',
              { kind: 'productWebhook', companyId: company.id, storeId, productGid: gid, deleted: topic === 'products/delete' },
              { dedupKey: `inv2-prod:${storeId}:${gid}`, delayMs: 20_000 },
            );
          }
        } catch {
          /* unparseable — ignore */
        }
      }
      return { received: true };
    }

    // Inventory v2 — a store-side stock change at ONE location. Queued (fast
    // ACK) and serialised per inventory item × location; the worker measures
    // the delta against what we last saw, so our own push echo is a no-op and a
    // sale in one store is applied once to the shared pool.
    if (topic === 'inventory_levels/update' || topic === 'inventory_levels/connect') {
      if (storeId != null) {
        try {
          const p = JSON.parse(rawBody.toString('utf8')) as {
            inventory_item_id?: number | string | null;
            location_id?: number | string | null;
            available?: number | null;
            updated_at?: string | null;
          };
          if (
            p.inventory_item_id != null &&
            p.location_id != null &&
            p.available != null &&
            (await this.featureService.inventoryEnabled(company.id))
          ) {
            await this.jobQueue.enqueue(
              'inventory',
              {
                kind: 'levelWebhook',
                companyId: company.id,
                storeId,
                inventoryItemId: String(p.inventory_item_id),
                locationGid: `gid://shopify/Location/${p.location_id}`,
                available: Number(p.available) || 0,
                at: p.updated_at ?? null,
              },
              { serialKey: `inv2-lvl:${storeId}:${p.inventory_item_id}` },
            );
          }
        } catch {
          /* unparseable — ignore */
        }
      }
      return { received: true };
    }

    // Cancellation accounting + orders-mirror sync FIRST — must run regardless
    // of whether delivery notifications are enabled (routeDeliveryNotification
    // returns early when they're off, which would otherwise skip these).
    if (topic.startsWith('orders/')) {
      try {
        const parsed = JSON.parse(rawBody.toString('utf8')) as ShopifyOrderPayload;
        await this.applyOrderCancellationState(company.id, parsed);
        // Keep the local orders mirror current. Upsert on the canonical GID —
        // an order created in CodesApp is UPDATED here, never duplicated.
        await this.orderSync.upsertFromWebhook(
          company.id,
          parsed as unknown as Record<string, unknown>,
          storeId,
        );
        // A cancelled order must drop its parcel out of the Courier payments +
        // Shipments tabs (it's no longer collectable). Any-source: this fires
        // whenever Shopify sends an orders/* webhook carrying cancelled_at.
        const oGid =
          parsed.admin_graphql_api_id ??
          (parsed.id != null ? `gid://shopify/Order/${parsed.id}` : '');
        if (oGid && parsed.cancelled_at) {
          await this.orderSync.cancelShipmentForOrder(company.id, oGid, 'cancelled');
        }
        // A PREPAID (paid) order is confirmed on payment — push the confirm tag
        // to Shopify (COD gets tagged via an explicit confirm; prepaid had no
        // trigger). Per-order + idempotent; never runs for bulk import/reconcile.
        if (oGid && !parsed.cancelled_at) {
          await this.autoConfirmPaidOrder(company.id, oGid, parsed.financial_status);
        }
      } catch {
        /* unparseable body — the topic handlers below report it */
      }
    } else if (topic.startsWith('fulfillments/')) {
      // A fulfilment was created/updated in Shopify. This topic is NOT orders/*
      // (so upsertFromWebhook never runs) but it's the ONLY signal many stores
      // emit on fulfilment — orders/updated/orders/fulfilled are often not
      // subscribed. Re-pull the order's authoritative fulfilment status so the
      // mirror row flips to 'fulfilled' and leaves the fulfilment queue.
      try {
        const f = JSON.parse(rawBody.toString('utf8')) as {
          order_id?: number | string | null;
          admin_graphql_api_id?: string | null;
          status?: string | null;
        };
        const gid =
          f.order_id != null ? `gid://shopify/Order/${f.order_id}` : '';
        if (gid) {
          // Pass the webhook's store so a SECONDARY-store order's fulfilment is
          // queried against the RIGHT store (else it resolves to the primary,
          // the order comes back null, and the mirror never flips to fulfilled).
          await this.orderSync.refreshFulfillmentStatus(company.id, gid, storeId);
          // A cancelled fulfilment means the parcel was pulled back from the
          // courier — drop it out of Courier payments. Otherwise capture the
          // courier + delivery lifecycle (creates the shipment on first sight).
          if (String(f.status ?? '').toLowerCase() === 'cancelled') {
            // Scoped to THIS fulfilment: a late cancel of an old (already
            // un-booked) fulfilment must not cancel the order's NEW row
            // (e.g. an address_issue flagged right after Cancel-booking).
            await this.orderSync.cancelShipmentForOrder(
              company.id,
              gid,
              'fulfillment cancelled',
              { fulfillmentGid: f.admin_graphql_api_id ?? null },
            );
          } else {
            await this.orderSync.applyFulfillmentEvent(
              company.id,
              gid,
              f as unknown as Record<string, unknown>,
            );
          }
        }
      } catch {
        /* unparseable body — fall through to the delivery-notification router */
      }
    }

    // Live Orders board: an order/shipment webhook just moved the mirror, so
    // nudge every open Orders screen in this company to re-pull its lane counts
    // + KPI strip. Debounced in the gateway (a webhook burst → one ping).
    // Best-effort — a notify failure must never break the webhook ack.
    if (topic.startsWith('orders/') || topic.startsWith('fulfillments/')) {
      try {
        this.inbox.notifyOrdersChanged(company.id);
      } catch {
        /* ignore — the board self-heals on the next event / reconnect */
      }
    }

    // Delivery notifications — orders/fulfilled (shipped), orders/cancelled,
    // and fulfillments/update (out_for_delivery/delivered/attempted/failed via
    // shipment_status). Gated by the feature framework (plan + tenant); each
    // event is dark until its template is configured, so the worker no-ops.
    {
      const deliveryResult = await this.routeDeliveryNotification(
        company.id,
        topic,
        rawBody,
      );
      if (deliveryResult) return deliveryResult;
    }

    // Only orders/create drives the confirmation flow.
    if (topic !== 'orders/create') {
      this.logger.log(
        `Shopify webhook for company ${company.id} ignored (topic=${topic})`,
      );
      return { received: true, ignored: topic };
    }

    let order: ShopifyOrderPayload;
    try {
      order = JSON.parse(rawBody.toString('utf8'));
    } catch {
      this.logger.warn(
        `Shopify orders/create for company ${company.id}: unparseable body`,
      );
      return { received: true, ignored: 'bad-json' };
    }

    // Convert any matching abandoned checkout so its recovery never fires.
    await this.markCheckoutConverted(company.id, order);

    // Shopify can fire a checkouts/create|update a few minutes AFTER this order
    // (the shopper revisits the site / bounces off the thank-you page), creating
    // a "pending" cart the immediate match above can't see — the cart doesn't
    // exist yet. Schedule delayed re-matches (20 min catches the common case,
    // 90 min the stragglers) that re-run the order→cart match. Works even for a
    // pure self-checkout with no earlier cart, since the match keys off the
    // ORDER's phone/email/name. Deduped per order+delay so redeliveries no-op.
    {
      const gid =
        order.admin_graphql_api_id ??
        (order.id != null ? `gid://shopify/Order/${order.id}` : '');
      if (gid) {
        for (const min of [20, 90]) {
          await this.jobQueue.enqueue(
            'shopify',
            { kind: 'reconcileOrderCarts', companyId: company.id, order },
            {
              delayMs: min * 60_000,
              dedupKey: `shopify-cartreconcile:${company.id}:${gid}:${min}`,
            },
          );
        }
      }
    }

    // Ack fast (Shopify needs 200 within 5s) — do the send on the worker.
    // Idempotency: Shopify delivers orders/create at-least-once. dedupKey makes a
    // redelivered webhook a no-op enqueue, and serialKey single-flights the same
    // order so two near-simultaneous deliveries can't both pass the in-handler
    // duplicate check and send two confirmations (Finding #24).
    const orderGid =
      order.admin_graphql_api_id ??
      (order.id != null ? `gid://shopify/Order/${order.id}` : '');
    const orderKey = orderGid
      ? `shopify-order:${company.id}:${orderGid}`
      : undefined;
    await this.jobQueue.enqueue(
      'shopify',
      {
        kind: 'send',
        companyId: company.id,
        shopDomain: shopDomain || '',
        shopifyStoreId: storeId,
        order,
      },
      orderKey ? { serialKey: orderKey, dedupKey: orderKey } : undefined,
    );
    this.logger.log(
      `Shopify orders/create company=${company.id} order=${
        order.name ?? order.id
      } enqueued for confirmation send`,
    );
    return { received: true };
  }

  /**
   * The tenant's MANUAL abandoned-cart message template (the per-row "Send
   * message" button). Stored in the raw `abandoned_manual_template` JSON column,
   * deliberately separate from the automated recovery sequence so a tenant can
   * message carts by hand without enabling any automation. Never throws.
   */
  private async loadManualTemplate(
    companyId: number,
  ): Promise<{ templateId: number | null; variableMap: Record<string, string> }> {
    const empty = { templateId: null, variableMap: {} };
    try {
      const rows = await this.prisma.$queryRawUnsafe<{ t: unknown }[]>(
        `SELECT abandoned_manual_template t FROM shopify_order_configs WHERE company_id = ? LIMIT 1`,
        companyId,
      );
      const raw = rows[0]?.t;
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!parsed || typeof parsed !== 'object') return empty;
      const obj = parsed as Record<string, unknown>;
      const id = Number(obj.templateId);
      return {
        templateId: Number.isFinite(id) && id > 0 ? id : null,
        variableMap:
          (obj.variableMap as Record<string, string>) ?? ({} as Record<string, string>),
      };
    } catch {
      return empty;
    }
  }

  async getOrderConfig(companyId: number) {
    const [row, company, webhookKey, stepsRaw] = await Promise.all([
      this.prisma.shopifyOrderConfig.findUnique({
        where: { company_id: companyId },
      }),
      this.prisma.company.findUnique({
        where: { id: companyId },
        select: {
          shopify_webhook_secret_encrypted: true,
          shopify_admin_token_encrypted: true,
          proactive_notifications_enabled: true,
          subscription: { select: { proactive_notifications: true } },
        },
      }),
      this.ensureShopifyWebhookKey(companyId),
      this.prisma
        .$queryRawUnsafe<{ steps: unknown }[]>(
          `SELECT abandoned_cart_steps steps FROM shopify_order_configs WHERE company_id = ? LIMIT 1`,
          companyId,
        )
        .catch(() => [] as { steps: unknown }[]),
    ]);
    const manualTemplate = await this.loadManualTemplate(companyId);
    // Parse the raw multi-step column (not in schema.prisma).
    let abandonedCartSteps: AbandonedCartStep[] = [];
    try {
      const raw = stepsRaw?.[0]?.steps;
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (Array.isArray(parsed)) abandonedCartSteps = parsed;
    } catch {
      abandonedCartSteps = [];
    }
    const config = row
      ? {
          enabled: row.enabled,
          templateId: row.template_id,
          languageCode: row.language_code,
          variableMap: (row.variable_map as Record<string, string>) ?? {},
          confirmTag: row.confirm_tag,
          cancelTag: row.cancel_tag,
          pendingTag: row.pending_tag ?? 'confirmation pending',
          decisionWindowMinutes: row.decision_window_minutes ?? 2,
          shopDomain: row.shop_domain ?? '',
          apiVersion: row.api_version ?? DEFAULT_SHOPIFY_API_VERSION,
          deliveryNotifications: this.deliveryConfigMap(
            row.delivery_notifications,
          ),
          abandonedCartDelayMinutes: row.abandoned_cart_delay_minutes ?? 180,
          abandonedCartSteps,
          abandonedManualTemplate: manualTemplate,
        }
      : {
          enabled: false,
          templateId: null,
          languageCode: null,
          variableMap: {},
          confirmTag: 'confirmed',
          cancelTag: 'cancelled',
          pendingTag: 'confirmation pending',
          decisionWindowMinutes: 2,
          shopDomain: '',
          apiVersion: DEFAULT_SHOPIFY_API_VERSION,
          deliveryNotifications: this.deliveryConfigMap(null),
          abandonedCartDelayMinutes: 180,
          abandonedCartSteps,
          abandonedManualTemplate: manualTemplate,
        };
    return {
      config,
      fields: SHOPIFY_ORDER_FIELDS,
      apiVersions: SHOPIFY_API_VERSIONS,
      webhookKey,
      webhookSecretSet: !!company?.shopify_webhook_secret_encrypted,
      adminTokenSet: !!company?.shopify_admin_token_encrypted,
      // Delivery notifications: `proactivePlan` = the plan includes the feature
      // (super-admin authority); `proactiveEnabled` = the tenant master toggle;
      // `deliveryEvents` = the catalogue the UI renders.
      proactivePlan: !!company?.subscription?.proactive_notifications,
      proactiveEnabled: !!company?.proactive_notifications_enabled,
      deliveryEvents: DELIVERY_EVENTS,
    };
  }

  /** Ensure the per-company config row exists (so partial section saves
   *  don't need every field). Returns nothing. */
  private async ensureConfigRow(companyId: number): Promise<void> {
    const existing = await this.prisma.shopifyOrderConfig.findUnique({
      where: { company_id: companyId },
      select: { id: true },
    });
    if (!existing) {
      await this.prisma.shopifyOrderConfig.create({
        data: { company_id: companyId, variable_map: {} },
      });
    }
  }

  /** Block 1 — Credentials: webhook signing secret, Admin API token,
   *  store domain, API version. Secrets blank = keep existing. */
  async updateCredentials(
    companyId: number,
    dto: {
      webhookSecret?: string;
      adminToken?: string;
      shopDomain?: string;
      apiVersion?: string;
    },
  ) {
    await this.ensureConfigRow(companyId);
    const shopDomain = (dto.shopDomain ?? '')
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '')
      .trim();
    const apiVersion =
      dto.apiVersion && SHOPIFY_API_VERSIONS.includes(dto.apiVersion)
        ? dto.apiVersion
        : DEFAULT_SHOPIFY_API_VERSION;
    await this.prisma.shopifyOrderConfig.update({
      where: { company_id: companyId },
      data: { shop_domain: shopDomain || null, api_version: apiVersion },
    });
    if (dto.webhookSecret && dto.webhookSecret.trim()) {
      await this.setWebhookSecret(companyId, dto.webhookSecret.trim());
    }
    if (dto.adminToken && dto.adminToken.trim()) {
      await this.setAdminToken(companyId, dto.adminToken.trim());
    }
    return this.getOrderConfig(companyId);
  }

  /** Block 2 — Template: which approved template + variable mapping +
   *  enabled flag. */
  /**
   * Block 5 — the MANUAL abandoned-cart message template (the per-row "Send
   * message" button). Its own block/endpoint, exactly like the order
   * -confirmation template: independent of the delivery-notification automation
   * (which keeps owning the timed auto-send under block 4). Null templateId
   * clears it. Stored in the raw `abandoned_manual_template` JSON column.
   */
  async updateAbandonedTemplate(
    companyId: number,
    dto: { templateId?: number | null; variableMap?: Record<string, string> },
  ) {
    const variableMap = dto.variableMap ?? {};
    for (const [slot, src] of Object.entries(variableMap)) {
      if (!SHOPIFY_ORDER_FIELD_KEYS.has(src)) {
        throw new BadRequestException(
          `Variable {{${slot}}} is mapped to an unknown field "${src}"`,
        );
      }
    }
    if (dto.templateId) {
      const tpl = await this.prisma.template.findFirst({
        where: { id: dto.templateId, company_id: companyId, deleted_at: null },
        select: { status: true },
      });
      if (!tpl) throw new NotFoundException('Template not found');
      if (tpl.status !== 'approved') {
        throw new BadRequestException(
          'The selected template is not approved by Meta',
        );
      }
    }
    await this.ensureConfigRow(companyId);
    await this.prisma.$executeRawUnsafe(
      `UPDATE shopify_order_configs SET abandoned_manual_template = ? WHERE company_id = ?`,
      dto.templateId
        ? JSON.stringify({ templateId: Number(dto.templateId), variableMap })
        : null,
      companyId,
    );
    return this.getOrderConfig(companyId);
  }

  async updateTemplate(
    companyId: number,
    dto: {
      enabled: boolean;
      templateId?: number | null;
      variableMap: Record<string, string>;
    },
  ) {
    for (const [slot, src] of Object.entries(dto.variableMap ?? {})) {
      if (!SHOPIFY_ORDER_FIELD_KEYS.has(src)) {
        throw new BadRequestException(
          `Variable {{${slot}}} is mapped to an unknown field "${src}"`,
        );
      }
    }
    let languageCode: string | null = null;
    if (dto.enabled) {
      if (!dto.templateId) {
        throw new BadRequestException(
          'Select an approved template to enable order confirmations',
        );
      }
      const tpl = await this.prisma.template.findFirst({
        where: { id: dto.templateId, company_id: companyId, deleted_at: null },
        select: { status: true, content: true },
      });
      if (!tpl) throw new NotFoundException('Template not found');
      if (tpl.status !== 'approved') {
        throw new BadRequestException(
          'The selected template is not approved by Meta',
        );
      }
      languageCode =
        (tpl.content as { language?: string } | null)?.language ?? 'en_US';
    }
    await this.ensureConfigRow(companyId);
    await this.prisma.shopifyOrderConfig.update({
      where: { company_id: companyId },
      data: {
        enabled: dto.enabled,
        template_id: dto.templateId ?? null,
        language_code: languageCode,
        variable_map: (dto.variableMap ?? {}) as object,
      },
    });
    return this.getOrderConfig(companyId);
  }

  /**
   * Delivery notifications: the tenant master toggle + per-event config
   * (template + variable map + enabled) for each delivery event. Requires the
   * plan to include the feature (super-admin authority); the runtime send is
   * also gated by FeatureService so a plan downgrade silently stops sends.
   */
  async updateProactive(
    companyId: number,
    dto: {
      enabled: boolean;
      notifications: Record<
        string,
        {
          templateId?: number | null;
          variableMap?: Record<string, string>;
          enabled?: boolean;
        }
      >;
      abandonedCartDelayMinutes?: number;
      abandonedCartSteps?: Array<{
        delayMinutes?: number;
        templateId?: number | null;
        variableMap?: Record<string, string>;
      }>;
    },
  ) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { subscription: { select: { proactive_notifications: true } } },
    });
    if (dto.enabled && !company?.subscription?.proactive_notifications) {
      throw new BadRequestException(
        'Delivery notifications are not included in your plan',
      );
    }

    const assertApproved = async (id: number) => {
      const tpl = await this.prisma.template.findFirst({
        where: { id, company_id: companyId, deleted_at: null },
        select: { status: true },
      });
      if (!tpl) throw new NotFoundException('Template not found');
      if (tpl.status !== 'approved') {
        throw new BadRequestException(
          'A selected template is not approved by Meta',
        );
      }
    };

    // Normalize + validate each event; only known events are persisted.
    const clean: Record<string, DeliveryNotificationCfg> = {};
    let anyEventReady = false;
    for (const key of DELIVERY_EVENT_KEYS) {
      const incoming = dto.notifications?.[key] ?? {};
      const map = incoming.variableMap ?? {};
      for (const [slot, src] of Object.entries(map)) {
        if (!SHOPIFY_ORDER_FIELD_KEYS.has(src)) {
          throw new BadRequestException(
            `Variable {{${slot}}} is mapped to an unknown field "${src}"`,
          );
        }
      }
      const templateId =
        typeof incoming.templateId === 'number' ? incoming.templateId : null;
      const evtEnabled = !!incoming.enabled;
      if (evtEnabled && !templateId) {
        const label =
          DELIVERY_EVENTS.find((e) => e.key === key)?.label ?? key;
        throw new BadRequestException(
          `Select an approved template for "${label}" to enable it`,
        );
      }
      if (templateId) await assertApproved(templateId);
      if (evtEnabled && templateId) anyEventReady = true;
      clean[key] = { templateId, variableMap: map, enabled: evtEnabled };
    }

    if (dto.enabled && !anyEventReady) {
      throw new BadRequestException(
        'Enable at least one event with an approved template to turn on delivery notifications',
      );
    }

    // Multi-step abandoned-cart sequence (raw JSON column). Each step needs an
    // approved template; mapped variables must be known fields. Empty → cleared
    // (falls back to the single legacy template).
    const cleanSteps: AbandonedCartStep[] = [];
    for (const s of dto.abandonedCartSteps ?? []) {
      const templateId = typeof s.templateId === 'number' ? s.templateId : null;
      if (!templateId) continue;
      const map = s.variableMap ?? {};
      for (const [slot, src] of Object.entries(map)) {
        if (!SHOPIFY_ORDER_FIELD_KEYS.has(src)) {
          throw new BadRequestException(
            `Step variable {{${slot}}} is mapped to an unknown field "${src}"`,
          );
        }
      }
      await assertApproved(templateId);
      const delayMinutes =
        typeof s.delayMinutes === 'number' && s.delayMinutes > 0
          ? Math.round(s.delayMinutes)
          : 180;
      cleanSteps.push({ delayMinutes, templateId, variableMap: map });
    }

    await this.ensureConfigRow(companyId);
    await this.prisma.$transaction([
      this.prisma.shopifyOrderConfig.update({
        where: { company_id: companyId },
        data: {
          delivery_notifications: clean as object,
          abandoned_cart_delay_minutes:
            dto.abandonedCartDelayMinutes && dto.abandonedCartDelayMinutes > 0
              ? Math.round(dto.abandonedCartDelayMinutes)
              : null,
        },
      }),
      this.prisma.company.update({
        where: { id: companyId },
        data: { proactive_notifications_enabled: dto.enabled },
      }),
    ]);
    // Raw column (not in schema.prisma) — write after the typed transaction.
    await this.prisma
      .$executeRawUnsafe(
        `UPDATE shopify_order_configs SET abandoned_cart_steps = ? WHERE company_id = ?`,
        cleanSteps.length ? JSON.stringify(cleanSteps) : null,
        companyId,
      )
      .catch((e) =>
        this.logger.warn(
          `abandoned_cart_steps save failed (company ${companyId}): ${
            e instanceof Error ? e.message : String(e)
          }`,
        ),
      );
    // NOTE: the MANUAL abandoned-cart template is deliberately NOT saved here —
    // it has its own block/endpoint (`updateAbandonedTemplate`). This endpoint
    // owns only the automated delivery notifications + timed recovery sequence.
    return this.getOrderConfig(companyId);
  }

  /**
   * Manually send the configured abandoned-cart template to ONE cart (the
   * per-row "Send message" button). Reuses the proactive template sender, so
   * contact/conversation get-or-create and the 24h-window exemption behave
   * exactly like the automated recovery. Independent of the automation toggle —
   * only a configured template is required.
   */
  async sendAbandonedMessage(
    companyId: number,
    id: number,
  ): Promise<{ sent: boolean }> {
    const { templateId, variableMap } = await this.loadManualTemplate(companyId);
    if (!templateId) {
      throw new BadRequestException(
        'No abandoned-cart message template configured. Set one in Settings → Shopify.',
      );
    }
    const row = await this.prisma.shopifyAbandonedCheckout.findFirst({
      where: { id, company_id: companyId },
    });
    if (!row) throw new NotFoundException('Abandoned checkout not found');
    if (!row.phone) {
      throw new BadRequestException(
        'This cart has no phone number, so it cannot be messaged on WhatsApp.',
      );
    }
    // Shape the cart as an order-ish payload for the shared sender + var mapping.
    // Cart value / line items are raw columns, so read them separately — a
    // recovery message commonly maps {{n}} to the items, total or recovery URL.
    const extra = await this.prisma
      .$queryRawUnsafe<
        Array<{ total_price: unknown; currency: string | null; items_json: unknown }>
      >(
        `SELECT total_price, currency, items_json FROM shopify_abandoned_checkouts
          WHERE id = ? AND company_id = ? LIMIT 1`,
        id,
        companyId,
      )
      .catch(() => []);
    let cartLines: Array<{ quantity?: number; title?: string }> = [];
    try {
      const raw = extra[0]?.items_json;
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (Array.isArray(parsed)) {
        cartLines = parsed.map((it: Record<string, unknown>) => ({
          quantity: Number(it.quantity ?? 1) || 1,
          title: String(it.title ?? 'item'),
        }));
      }
    } catch {
      cartLines = [];
    }
    const nameParts = (row.contact_name ?? '').trim().split(/\s+/).filter(Boolean);
    const order: ShopifyOrderPayload = {
      id: row.checkout_token,
      phone: row.phone,
      email: row.email ?? undefined,
      customer: {
        first_name: nameParts.shift(),
        last_name: nameParts.length ? nameParts.join(' ') : undefined,
        phone: row.phone,
        email: row.email ?? undefined,
      },
      line_items: cartLines,
      total_price:
        extra[0]?.total_price != null ? String(extra[0].total_price) : undefined,
      currency: extra[0]?.currency ?? undefined,
      recovery_url: row.recovery_url ?? undefined,
    };
    await this.sendProactiveTemplate(
      companyId,
      order,
      templateId,
      variableMap,
      'abandoned_manual',
    );
    // Stamp first-send so recovery attribution matches the automated path.
    await this.prisma
      .$executeRawUnsafe(
        `UPDATE shopify_abandoned_checkouts
            SET recovery_sent_at = COALESCE(recovery_sent_at, NOW(3))
          WHERE id = ? AND company_id = ?`,
        id,
        companyId,
      )
      .catch(() => undefined);
    return { sent: true };
  }

  /** Block 3 — Tags: confirm/cancel/pending tag names + decision window. */
  async updateTags(
    companyId: number,
    dto: {
      confirmTag: string;
      cancelTag: string;
      pendingTag?: string;
      decisionWindowMinutes?: number;
    },
  ) {
    if (!dto.confirmTag.trim() || !dto.cancelTag.trim()) {
      throw new BadRequestException(
        'Confirm and Cancel tag names are required',
      );
    }
    const win =
      dto.decisionWindowMinutes && dto.decisionWindowMinutes > 0
        ? Math.min(Math.floor(dto.decisionWindowMinutes), 1440)
        : 2;
    await this.ensureConfigRow(companyId);
    await this.prisma.shopifyOrderConfig.update({
      where: { company_id: companyId },
      data: {
        confirm_tag: dto.confirmTag.trim(),
        cancel_tag: dto.cancelTag.trim(),
        pending_tag: (dto.pendingTag || 'confirmation pending').trim(),
        decision_window_minutes: win,
      },
    });
    return this.getOrderConfig(companyId);
  }

  async getWebhookConfig(companyId: number) {
    const webhookKey = await this.ensureShopifyWebhookKey(companyId);
    const c = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: {
        shopify_webhook_secret_encrypted: true,
        shopify_admin_token_encrypted: true,
      },
    });
    return {
      webhookKey,
      webhookSecretSet: !!c?.shopify_webhook_secret_encrypted,
      adminTokenSet: !!c?.shopify_admin_token_encrypted,
    };
  }

  async setWebhookSecret(companyId: number, secret: string) {
    if (this.encryption.isUsingPlaceholderKey()) {
      throw new ServiceUnavailableException(
        'Server encryption key is not configured — refusing to store secrets.',
      );
    }
    const trimmed = secret.trim();
    if (trimmed.length < 8) {
      throw new BadRequestException(
        'Shopify webhook signing secret looks too short',
      );
    }
    await this.ensureShopifyWebhookKey(companyId);
    await this.prisma.company.update({
      where: { id: companyId },
      data: {
        shopify_webhook_secret_encrypted: this.encryption.encrypt(trimmed),
      },
    });
    return { webhookSecretSet: true };
  }

  // ── Native order-detail view (mirror + live hydrate) ────────────────────

  /** Resolve one order from the local mirror by its gid OR order number. */
  private async findOrderDetailRow(
    companyId: number,
    key: { gid?: string; number?: string; store?: number },
  ) {
    if (key.gid) {
      return this.prisma.shopifyOrder.findFirst({
        where: { company_id: companyId, shopify_order_gid: key.gid },
      });
    }
    const num = (key.number || '').replace(/[^0-9]/g, '');
    if (!num) return null;
    // Multi-Store: the same order number can exist in two stores. Honour an
    // explicit store, else pick deterministically (newest). It used to be an
    // unordered findFirst, so #1001 opened either store at random. The detail
    // payload lists the other stores' matches (`sameNumberInOtherStores`).
    return this.prisma.shopifyOrder.findFirst({
      where: {
        company_id: companyId,
        ...(key.store ? { shopify_store_id: key.store } : {}),
        OR: [{ order_number: num }, { order_name: `#${num}` }, { order_name: num }],
      },
      orderBy: [{ shopify_created_at: 'desc' }, { id: 'desc' }],
    });
  }

  /** Other stores' orders sharing this order's number (multi-store only). */
  private async sameNumberInOtherStores(
    companyId: number,
    o: { id: number; order_name: string | null },
  ): Promise<Array<{ orderGid: string; storeId: number | null; storeLabel: string | null }>> {
    if (!o.order_name) return [];
    const rows = await this.prisma.shopifyOrder.findMany({
      where: { company_id: companyId, order_name: o.order_name, id: { not: o.id } },
      select: { shopify_order_gid: true, shopify_store_id: true },
      take: 5,
    });
    if (!rows.length) return [];
    const ids = rows.map((r) => r.shopify_store_id).filter((v): v is number => v != null);
    const stores = ids.length
      ? await this.prisma.shopifyStore.findMany({
          where: { company_id: companyId, id: { in: ids } },
          select: { id: true, label: true, shop_domain: true },
        })
      : [];
    const label = new Map(stores.map((s) => [s.id, s.label || s.shop_domain]));
    return rows.map((r) => ({
      orderGid: r.shopify_order_gid,
      storeId: r.shopify_store_id,
      storeLabel: r.shopify_store_id != null ? label.get(r.shopify_store_id) ?? null : null,
    }));
  }

  /**
   * The COMPLETE order, assembled from CodesApp's own data (instant, no Shopify
   * call): the mirror row + its shipment, WhatsApp confirmation, assigned agent,
   * conversation link, admin URL and public-tracking link. The `/live` companion
   * hydrates transactions/refunds/timeline from Shopify on demand.
   */
  private async wooOrderAdminUrl(companyId: number, orderGid: string): Promise<string | null> {
    const ref = parseWooGid(orderGid);
    if (!ref) return null;
    const store = await this.prisma.shopifyStore.findFirst({
      where: { id: ref.storeId, company_id: companyId },
      select: { base_url: true },
    });
    return wooAdminUrl(store?.base_url, orderGid);
  }

  async getOrderDetail(companyId: number, key: { gid?: string; number?: string; store?: number }) {
    const o = await this.findOrderDetailRow(companyId, key);
    if (!o) throw new NotFoundException('Order not found.');

    const numericId = o.shopify_order_gid.split('/').pop() ?? null;
    // Multi-Store: derive the admin deep-link from THIS order's own store, not
    // the company's primary — otherwise a secondary-store order links to the
    // wrong Shopify admin. Fall back to the legacy single-store config for
    // orders with no stamped store (pre-backfill legacy rows).
    const store = await this.storeBriefById(companyId, o.shopify_store_id ?? undefined);
    let shopDomain = this.normalizeShopDomain(store?.shopDomain);
    if (!shopDomain) {
      const cfg = await this.prisma.shopifyOrderConfig.findUnique({
        where: { company_id: companyId },
        select: { shop_domain: true },
      });
      shopDomain = this.normalizeShopDomain(cfg?.shop_domain);
    }
    const adminUrl = WooCommerceService.isWooGid(o.shopify_order_gid)
      ? await this.wooOrderAdminUrl(companyId, o.shopify_order_gid)
      : shopDomain && numericId ? `https://${shopDomain}/admin/orders/${numericId}` : null;
    const storeCount = await this.prisma.shopifyStore.count({
      where: { company_id: companyId, status: 'active' },
    });

    const [shipment, confirmation, agent, company] = await Promise.all([
      this.prisma.shipment.findFirst({
        where: { company_id: companyId, shopify_order_gid: o.shopify_order_gid },
        select: {
          id: true,
          courier_type: true,
          status: true,
          courier_tracking_number: true,
          destination_city: true,
          conversation_id: true,
          loadsheet_batch_id: true,
          booked_at: true,
          delivered_at: true,
          cancelled_at: true,
          courier_settled_at: true,
          courier_invoice_id: true,
          courier_invoice: { select: { invoice_number: true, report_date: true } },
          last_courier_status_raw: true,
          shipper_advice_status: true,
          shipper_advice_required_at: true,
          shipper_advice_required_raw: true,
          attempted_at: true,
          received_at: true,
        },
      }),
      this.prisma.shopifyOrderMessage.findFirst({
        where: { company_id: companyId, shopify_order_gid: o.shopify_order_gid },
        orderBy: { created_at: 'desc' },
        select: {
          status: true,
          created_at: true,
          updated_at: true,
          conversation_id: true,
          message_id: true,
        },
      }),
      o.assigned_user_id
        ? this.prisma.user.findFirst({
            where: { id: o.assigned_user_id, company_id: companyId },
            select: { id: true, name: true },
          })
        : Promise.resolve(null),
      this.prisma.company.findUnique({
        where: { id: companyId },
        select: { public_slug: true },
      }),
    ]);

    // Creating agent (who made the order) — distinct from assigned_user_id. It
    // lives on the pending_order_hash written when the agent submits the
    // Create-order modal; fall back to the confirmation message's sender. This
    // is the same attribution the /orders agent list uses.
    let createdByAgent: { id: number; name: string } | null = null;
    {
      const poh = await this.prisma.pendingOrderHash.findFirst({
        where: {
          company_id: companyId,
          order_gid: o.shopify_order_gid,
          created_by_user_id: { not: null },
        },
        orderBy: { created_at: 'desc' },
        select: { created_by_user_id: true },
      });
      let creatorId = poh?.created_by_user_id ?? null;
      if (!creatorId && confirmation?.message_id) {
        const msg = await this.prisma.message.findFirst({
          where: { id: confirmation.message_id },
          select: { user_id: true },
        });
        creatorId = msg?.user_id ?? null;
      }
      if (creatorId) {
        createdByAgent = await this.prisma.user.findFirst({
          where: { id: creatorId, company_id: companyId },
          select: { id: true, name: true },
        });
      }
    }

    // Conversation to jump into the WhatsApp chat: prefer the shipment/confirmation
    // link, else resolve the contact by phone.
    let conversationId = shipment?.conversation_id ?? confirmation?.conversation_id ?? null;
    if (!conversationId && o.phone) {
      const normalized = this.normalizePhone(o.phone);
      if (normalized) {
        const contact = await this.prisma.contact.findFirst({
          where: {
            company_id: companyId,
            OR: [{ phone: normalized }, { phone: o.phone }],
          },
          select: { conversations: { select: { id: true }, take: 1 } },
        });
        conversationId = contact?.conversations?.[0]?.id ?? null;
      }
    }

    // Public tracking page: every order has one as soon as the workspace has a
    // tracking address (it used to appear only after a WhatsApp confirmation).
    const publicTrackingUrl = company?.public_slug
      ? (await this.trackingLinks.build(companyId, o.shopify_order_gid).catch(() => '')) || null
      : null;

    const trackingUrl =
      shipment?.courier_tracking_number && shipment.courier_type
        ? courierTrackingUrl(shipment.courier_type, shipment.courier_tracking_number) ?? null
        : null;

    // Call log — every 'contact_logged' agent action on this order (who + when).
    const callActs = await this.prisma.agentActivity.findMany({
      where: { company_id: companyId, order_gid: o.shopify_order_gid, action: 'contact_logged' },
      orderBy: { created_at: 'desc' },
      select: { user_id: true, created_at: true },
      take: 50,
    });
    const callUserIds = [...new Set(callActs.map((a) => a.user_id))];
    const callUsers = callUserIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: callUserIds }, company_id: companyId },
          select: { id: true, name: true },
        })
      : [];
    const callUserName = new Map(callUsers.map((u) => [u.id, u.name]));
    const callLogs = callActs.map((a) => ({
      agent: callUserName.get(a.user_id) ?? null,
      at: a.created_at,
    }));

    const sameNumberInOtherStores =
      storeCount > 1 ? await this.sameNumberInOtherStores(companyId, o).catch(() => []) : [];

    return {
      callLogs,
      multiStore: storeCount > 1,
      sameNumberInOtherStores,
      order: {
        orderGid: o.shopify_order_gid,
        orderName: o.order_name,
        orderNumber: o.order_number,
        numericId,
        adminUrl,
        storeId: store?.id ?? o.shopify_store_id ?? null,
        storeLabel: store?.label ?? null,
        storeIsPrimary: store?.isPrimary ?? null,
        customerName: o.customer_name,
        phone: o.phone,
        email: o.email,
        city: o.city,
        address1: o.address1,
        address2: o.address2,
        countryCode: o.country_code,
        totalPrice: o.total_price == null ? null : Number(o.total_price),
        totalOutstanding: o.total_outstanding == null ? null : Number(o.total_outstanding),
        // Advance (partial payment) kept by CodesApp; total_outstanding is already
        // the balance the courier collects.
        advanceAmount: o.advance_amount == null ? null : Number(o.advance_amount),
        advanceInShopify: o.advance_in_shopify ?? null,
        advanceAt: o.advance_at ?? null,
        // Money breakdown from the mirror (drawer falls back to these when the
        // live Shopify fetch fails). subtotal = AFTER discounts, before shipping/tax.
        subtotalPrice: o.subtotal_price == null ? null : Number(o.subtotal_price),
        totalDiscounts: o.total_discounts == null ? null : Number(o.total_discounts),
        totalShipping: o.total_shipping == null ? null : Number(o.total_shipping),
        totalTax: o.total_tax == null ? null : Number(o.total_tax),
        currency: o.currency,
        financialStatus: o.financial_status,
        paymentGateway: o.payment_gateway,
        gatewayReconciledAt: o.gateway_reconciled_at,
        fulfillmentStatus: o.fulfillment_status,
        deliveryStatus: o.delivery_status,
        trackingCompany: o.tracking_company,
        trackingNumber: o.tracking_number,
        deliveredAt: o.delivered_at,
        cancelledAt: o.cancelled_at,
        archivedAt: o.archived_at,
        manualConfirmedAt: o.manual_confirmed_at,
        internalNote: o.internal_note,
        courierInvoiceNumber: o.courier_invoice_number ?? null,
        source: o.source,
        createdAt: o.shopify_created_at ?? o.created_at,
        publicTrackingUrl,
      },
      lineItems: Array.isArray(o.line_items) ? o.line_items : [],
      lineItemsSummary: o.line_items_summary,
      createdByAgent,
      assignedAgent: agent,
      shipment: shipment
        ? {
            id: shipment.id,
            courierType: shipment.courier_type,
            status: shipment.status,
            trackingNumber: shipment.courier_tracking_number,
            trackingUrl,
            city: shipment.destination_city,
            bookedAt: shipment.booked_at,
            deliveredAt: shipment.delivered_at,
            cancelledAt: shipment.cancelled_at,
            settledAt: shipment.courier_settled_at,
            invoiceId: shipment.courier_invoice_id,
            // The courier settlement statement that confirmed this parcel (COD or prepaid).
            statementNumber: shipment.courier_invoice?.invoice_number ?? null,
            statementDate: shipment.courier_invoice?.report_date ?? null,
            loadsheetBatchId: shipment.loadsheet_batch_id,
            lastStatusRaw: shipment.last_courier_status_raw,
            shipperAdvice: shipment.shipper_advice_status,
            // Courier is waiting for the tenant's advice (flag on `attempted`).
            shipperAdviceRequiredAt: shipment.shipper_advice_required_at,
            shipperAdviceRequiredRaw: shipment.shipper_advice_required_raw,
            attemptedAt: shipment.attempted_at,
            receivedAt: shipment.received_at ?? null,
          }
        : null,
      confirmation: confirmation
        ? {
            status: confirmation.status,
            sentAt: confirmation.created_at,
            updatedAt: confirmation.updated_at,
          }
        : null,
      conversationId,
    };
  }

  /**
   * The authoritative live slice from Shopify — transactions, refunds, the
   * event timeline and current line items (with images). Never throws: on any
   * failure returns `{ ok: false }` so the mirror view still stands.
   */
  async getOrderLiveDetail(
    companyId: number,
    key: { gid?: string; number?: string },
  ): Promise<{ ok: boolean; [k: string]: unknown }> {
    const o = await this.findOrderDetailRow(companyId, key);
    if (!o) throw new NotFoundException('Order not found.');
    if (WooCommerceService.isWooGid(o.shopify_order_gid)) {
      await this.woo.refreshOrder(companyId, o.shopify_order_gid).catch((e) =>
        this.logger.warn(`Woo order refresh: ${e instanceof Error ? e.message : e}`),
      );
      return { ok: false, reason: 'woocommerce' };
    }
    let api: Awaited<ReturnType<typeof this.requireAdminApi>>;
    try {
      // Multi-Store: query THIS order's own store, not the company's primary —
      // otherwise a secondary-store order's GID isn't found on the primary store
      // and the live slice silently falls back to "unavailable".
      api = await this.requireAdminApi(companyId, o.shopify_store_id ?? undefined);
    } catch {
      return { ok: false, reason: 'not_connected' };
    }

    const query = `query($id: ID!) {
      order(id: $id) {
        name processedAt tags cancelledAt
        displayFinancialStatus displayFulfillmentStatus
        totalPriceSet { shopMoney { amount currencyCode } }
        currentTotalPriceSet { shopMoney { amount } }
        currentSubtotalPriceSet { shopMoney { amount } }
        currentTotalTaxSet { shopMoney { amount } }
        subtotalPriceSet { shopMoney { amount } }
        totalDiscountsSet { shopMoney { amount } }
        totalShippingPriceSet { shopMoney { amount } }
        totalTaxSet { shopMoney { amount } }
        totalRefundedSet { shopMoney { amount } }
        netPaymentSet { shopMoney { amount } }
        totalOutstandingSet { shopMoney { amount } }
        discountApplications(first: 10) {
          edges { node {
            __typename allocationMethod targetType
            value {
              __typename
              ... on PricingPercentageValue { percentage }
              ... on MoneyV2 { amount }
            }
            ... on DiscountCodeApplication { code }
            ... on ManualDiscountApplication { title }
            ... on ScriptDiscountApplication { title }
            ... on AutomaticDiscountApplication { title }
          } }
        }
        transactions(first: 25) {
          id kind status gateway processedAt
          amountSet { shopMoney { amount currencyCode } }
        }
        refunds(first: 25) {
          id createdAt note
          totalRefundedSet { shopMoney { amount currencyCode } }
        }
        lineItems(first: 100) {
          edges { node {
            title quantity currentQuantity variantTitle
            originalUnitPriceSet { shopMoney { amount } }
            discountedUnitPriceSet { shopMoney { amount } }
            discountedUnitPriceAfterAllDiscountsSet { shopMoney { amount } }
            discountedTotalSet { shopMoney { amount } }
            discountAllocations {
              allocatedAmountSet { shopMoney { amount } }
              discountApplication {
                ... on DiscountCodeApplication { code }
                ... on ManualDiscountApplication { title description }
                ... on ScriptDiscountApplication { title }
                ... on AutomaticDiscountApplication { title }
              }
            }
            image { url }
          } }
        }
        events(first: 40) { edges { node { __typename createdAt
          ... on BasicEvent { message }
          ... on CommentEvent { message }
        } } }
      }
    }`;

    try {
      type Money = { shopMoney?: { amount?: string; currencyCode?: string } } | null;
      type Res = {
        data?: {
          order?: {
            name?: string;
            processedAt?: string | null;
            tags?: string[] | null;
            displayFinancialStatus?: string | null;
            displayFulfillmentStatus?: string | null;
            cancelledAt?: string | null;
            currentTotalPriceSet?: Money;
            currentSubtotalPriceSet?: Money;
            currentTotalTaxSet?: Money;
            totalPriceSet?: Money;
            subtotalPriceSet?: Money;
            totalShippingPriceSet?: Money;
            totalTaxSet?: Money;
            totalDiscountsSet?: Money;
            totalRefundedSet?: Money;
            netPaymentSet?: Money;
            totalOutstandingSet?: Money;
            discountApplications?: {
              edges?: Array<{
                node?: {
                  __typename?: string;
                  code?: string | null;
                  title?: string | null;
                  value?: { __typename?: string; percentage?: number; amount?: string } | null;
                };
              }>;
            };
            transactions?: Array<{
              id: string;
              kind?: string;
              status?: string;
              gateway?: string;
              processedAt?: string | null;
              amountSet?: Money;
            }>;
            refunds?: Array<{
              id: string;
              createdAt?: string | null;
              note?: string | null;
              totalRefundedSet?: Money;
            }>;
            lineItems?: {
              edges?: Array<{
                node?: {
                  title?: string;
                  quantity?: number;
                  currentQuantity?: number;
                  variantTitle?: string | null;
                  originalUnitPriceSet?: Money;
                  discountedUnitPriceSet?: Money;
                  discountedUnitPriceAfterAllDiscountsSet?: Money;
                  discountedTotalSet?: Money;
                  discountAllocations?: Array<{
                    allocatedAmountSet?: Money;
                    discountApplication?: { code?: string; title?: string; description?: string | null } | null;
                  }>;
                  image?: { url?: string } | null;
                };
              }>;
            };
            events?: { edges?: Array<{ node?: { createdAt?: string; message?: string } }> };
          } | null;
        };
        errors?: Array<{ message: string }>;
      };
      const res = await this.shopifyGraphql<Res>(
        api.shopDomain,
        api.apiVersion,
        api.token,
        query,
        { id: o.shopify_order_gid },
      );
      const ord = res?.data?.order;
      if (!ord) return { ok: false, reason: 'not_found' };
      const amt = (m?: Money) => (m?.shopMoney?.amount != null ? Number(m.shopMoney.amount) : null);
      const strip = (s?: string | null) => (s ?? '').replace(/<[^>]+>/g, '').trim();
      // Open order: its money as it is NOW (after item edits). A cancelled one
      // has current = 0, so it keeps its original value.
      const now = !ord.cancelledAt;
      const subtotalNow = now ? amt(ord.currentSubtotalPriceSet) : null;
      const itemsNow =
        subtotalNow == null
          ? null
          : currentItemsMoney(
              (ord.lineItems?.edges ?? []).map((e) => ({
                quantity: e.node?.currentQuantity ?? e.node?.quantity ?? 0,
                unitPrice: amt(e.node?.originalUnitPriceSet ?? null) ?? 0,
                discounts: (e.node?.discountAllocations ?? []).map((a) => ({
                  label:
                    a.discountApplication?.code ||
                    a.discountApplication?.title ||
                    a.discountApplication?.description ||
                    'Discount',
                  amount: discountOnUnits({ quantity: e.node?.quantity }, amt(a.allocatedAmountSet ?? null) ?? 0, effectiveQty(e.node)),
                })),
              })),
              subtotalNow,
            );

      return {
        ok: true,
        // The order's Shopify tags (manual + automatic). The drawer's Note &
        // tags editor reads these to show current tags; only the automatic
        // confirm/cancel/no-response ones are managed elsewhere.
        tags: Array.isArray(ord.tags) ? ord.tags.filter(Boolean) : [],
        financialStatus: ord.displayFinancialStatus ?? null,
        fulfillmentStatus: ord.displayFulfillmentStatus ?? null,
        currency: ord.totalPriceSet?.shopMoney?.currencyCode ?? null,
        totalPrice: (now ? amt(ord.currentTotalPriceSet) : null) ?? amt(ord.totalPriceSet),
        // NOTE: Shopify's subtotal is AFTER discounts (before shipping/tax).
        subtotalPrice: subtotalNow ?? amt(ord.subtotalPriceSet),
        itemsGross: itemsNow?.gross ?? null,
        totalShipping: amt(ord.totalShippingPriceSet),
        totalTax: (now ? amt(ord.currentTotalTaxSet) : null) ?? amt(ord.totalTaxSet),
        // Discounts per code/title. They always add up to totalDiscounts.
        totalDiscounts: itemsNow?.discountTotal ?? amt(ord.totalDiscountsSet),
        discountApplications: itemsNow
          ? itemsNow.discounts.map((d) => ({ label: d.label as string | null, type: null as string | null, percentage: null as number | null, amount: d.amount as number | null }))
          : (ord.discountApplications?.edges ?? [])
          .map((e) => {
            const v = e.node?.value;
            return {
              label: e.node?.code || e.node?.title || null,
              type: e.node?.__typename ?? null,
              percentage:
                v?.__typename === 'PricingPercentageValue' && v.percentage != null
                  ? Number(v.percentage)
                  : null,
              amount:
                v?.__typename === 'MoneyV2' && v.amount != null ? Number(v.amount) : null,
            };
          })
          .filter((d) => d.label || d.percentage != null || d.amount != null),
        totalRefunded: amt(ord.totalRefundedSet),
        netPayment: amt(ord.netPaymentSet),
        // Advance orders: Shopify (non-Plus) still shows the full amount due —
        // report what the courier collects, and keep Shopify's own number too.
        totalOutstanding: codToCollect(
          amt(ord.totalOutstandingSet),
          o.total_price != null ? Number(o.total_price) : amt(ord.totalPriceSet),
          o.advance_amount != null ? Number(o.advance_amount) : null,
        ),
        shopifyOutstanding: amt(ord.totalOutstandingSet),
        advanceAmount: o.advance_amount == null ? null : Number(o.advance_amount),
        transactions: (ord.transactions ?? []).map((t) => ({
          id: t.id,
          kind: t.kind ?? null,
          status: t.status ?? null,
          gateway: t.gateway ?? null,
          processedAt: t.processedAt ?? null,
          amount: amt(t.amountSet),
        })),
        refunds: (ord.refunds ?? []).map((r) => ({
          id: r.id,
          createdAt: r.createdAt ?? null,
          note: r.note ?? null,
          amount: amt(r.totalRefundedSet),
        })),
        // Use currentQuantity (units after order-edits/refunds), not quantity
        // (originally-ordered), and drop lines a Shopify order-edit removed
        // (currentQuantity 0). Compute the line total as discountedUnitPrice ×
        // currentQuantity — discountedTotalSet/originalTotalSet go STALE after a
        // Shopify order-edit (they keep the pre-edit total), so #36516 read ×3 /
        // PKR 2,500 instead of the real ×2 / PKR 1,250.
        lineItems: (ord.lineItems?.edges ?? [])
          .map((e) => {
            const qty = e.node?.currentQuantity ?? e.node?.quantity ?? 0;
            const origUnit = amt(e.node?.originalUnitPriceSet ?? null);
            const unit = amt(e.node?.discountedUnitPriceSet ?? null) ?? origUnit;
            // True per-line discount = sum of all discountAllocations (captures
            // BOTH line-level and order-level/code discounts allocated to the
            // line); discountedUnitPriceSet alone misses order-level codes.
            const allocDiscount = discountOnUnits(
              e.node,
              (e.node?.discountAllocations ?? []).reduce((s, a) => s + (amt(a.allocatedAmountSet ?? null) ?? 0), 0),
              qty,
            );
            return {
              title: e.node?.title ?? '',
              quantity: qty,
              variantTitle: e.node?.variantTitle ?? null,
              unitPrice: unit,
              originalUnitPrice: origUnit,
              lineDiscount: allocDiscount > 0.009 ? allocDiscount : null,
              lineTotal:
                unit != null ? unit * qty : amt(e.node?.discountedTotalSet ?? null),
              image: e.node?.image?.url ?? null,
            };
          })
          .filter((it) => it.quantity > 0),
        timeline: (ord.events?.edges ?? [])
          .map((e) => ({ at: e.node?.createdAt ?? null, message: strip(e.node?.message) }))
          .filter((e) => e.message),
      };
    } catch (err) {
      this.logger.warn(
        `getOrderLiveDetail failed (company ${companyId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return { ok: false, reason: 'error' };
    }
  }

  /** Teammates who can own an order (the assign dropdown). Tenant-scoped. */
  async listAssignableUsers(companyId: number) {
    return this.prisma.user.findMany({
      where: { company_id: companyId },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
  }

  /** Set/clear an order's assigned agent (CodesApp-owned — never synced to Shopify). */
  async assignOrder(companyId: number, orderGid: string, userId: number | null) {
    if (userId != null) {
      const u = await this.prisma.user.findFirst({
        where: { id: userId, company_id: companyId },
        select: { id: true },
      });
      if (!u) throw new BadRequestException('That teammate is not in this workspace.');
    }
    const res = await this.prisma.shopifyOrder.updateMany({
      where: { company_id: companyId, shopify_order_gid: orderGid },
      data: { assigned_user_id: userId },
    });
    if (!res.count) throw new NotFoundException('Order not found.');
    return { ok: true, assignedUserId: userId };
  }

  /**
   * Save the internal note on an order — CodesApp-owned, team-only, NEVER synced
   * to Shopify (mirrors the "Internal (CodesApp only)" card). Empty string clears
   * it.
   */
  async updateInternalNote(companyId: number, orderGid: string, note: string) {
    const clean = (note ?? '').trim().slice(0, 2000);
    const res = await this.prisma.shopifyOrder.updateMany({
      where: { company_id: companyId, shopify_order_gid: orderGid },
      data: { internal_note: clean || null },
    });
    if (!res.count) throw new NotFoundException('Order not found.');
    return { ok: true, internalNote: clean || null };
  }

  /**
   * Record / change / clear the advance (partial payment) on an order, kept by
   * CodesApp (Shopify only records it on Plus). Only before the order is booked:
   * after that the courier already has a COD amount. The mirror's
   * total_outstanding becomes total - advance (re-read from Shopify first so a
   * lowered or cleared advance raises it again). Tags the Shopify order.
   */
  async setOrderAdvance(companyId: number, orderGid: string, amount: number | null) {
    const o = await this.prisma.shopifyOrder.findUnique({
      where: { company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: orderGid } },
      select: {
        total_price: true,
        total_outstanding: true,
        financial_status: true,
        cancelled_at: true,
        currency: true,
        shopify_store_id: true,
        advance_amount: true,
      },
    });
    if (!o) throw new NotFoundException('Order not found.');
    if (o.cancelled_at) throw new BadRequestException('This order is cancelled.');
    await this.assertOrderNotBooked(companyId, orderGid);
    const amt = amount == null ? 0 : Math.round(Number(amount) * 100) / 100;
    if (!Number.isFinite(amt) || amt < 0) throw new BadRequestException('Enter a valid advance amount.');
    const total = o.total_price != null ? Number(o.total_price) : null;
    const fin = (o.financial_status ?? '').toLowerCase();
    if (amt > 0) {
      if (fin === 'paid') throw new BadRequestException('This order is already paid.');
      if (total == null || amt >= total - 0.004)
        throw new BadRequestException(
          'The advance must be less than the order total. If the customer paid everything, use Mark as paid.',
        );
    }
    const prev = o.advance_amount != null ? Number(o.advance_amount) : 0;
    await this.prisma.shopifyOrder.updateMany({
      where: { company_id: companyId, shopify_order_gid: orderGid },
      data: {
        advance_amount: amt > 0 ? amt : null,
        advance_in_shopify: amt > 0 ? false : null,
        advance_at: amt > 0 ? new Date() : null,
      },
    });
    // Re-read Shopify's own outstanding (raw) then re-apply the cap. If the store
    // can't be reached, assume nothing was paid in Shopify (we refused 'paid').
    let refreshed = false;
    if (!orderGid.startsWith('woo://')) {
      refreshed = await this.refreshOrderMirror(companyId, orderGid)
        .then(() => true)
        .catch(() => false);
    }
    if (!refreshed && total != null) {
      await this.prisma.shopifyOrder.updateMany({
        where: { company_id: companyId, shopify_order_gid: orderGid },
        data: { total_outstanding: codToCollect(total, total, amt) ?? total },
      });
      this.afterOrderMutated(companyId, orderGid);
    }
    // Shopify tag: swap the old advance tag for the new one (best-effort).
    // Also removes the pieces the old comma format split into
    // ("💰 Advance Rs 3" + "500"), so re-saving the same amount repairs it.
    const legacy = prev > 0 ? legacyAdvanceTags(prev, o.currency) : [];
    if (!orderGid.startsWith('woo://') && (Math.abs(prev - amt) > 0.004 || legacy.length > 0)) {
      try {
        const api = await this.requireAdminApi(companyId, o.shopify_store_id ?? undefined);
        const add = amt > 0 ? [advanceTag(amt, o.currency)] : [];
        const remove = [...(prev > 0 ? [advanceTag(prev, o.currency)] : []), ...legacy].filter(
          (t) => !add.includes(t),
        );
        await this.shopifyTagMutate(api, orderGid, add, remove);
      } catch (e) {
        this.logger.warn(
          `setOrderAdvance tag update failed (${orderGid}): ${e instanceof Error ? e.message : e}`,
        );
      }
    }
    const after = await this.prisma.shopifyOrder.findUnique({
      where: { company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: orderGid } },
      select: { total_outstanding: true, advance_amount: true },
    });
    return {
      ok: true,
      advanceAmount: after?.advance_amount != null ? Number(after.advance_amount) : null,
      codToCollect: after?.total_outstanding != null ? Number(after.total_outstanding) : null,
      previous: prev || null,
    };
  }

  /**
   * Add / remove manual tags on the Shopify order. Only the tags passed in
   * add/remove are touched — every other tag on the order (including the
   * automatic confirm/cancel/no-response ones) is left exactly as-is, because
   * shopifyTagMutate issues tagsAdd/tagsRemove for just these values.
   */
  async setOrderTags(
    companyId: number,
    orderGid: string,
    add: string[],
    remove: string[],
  ) {
    const norm = (arr: unknown): string[] =>
      Array.isArray(arr)
        ? Array.from(
            new Set(
              arr
                .map((t) => (typeof t === 'string' ? t.trim() : ''))
                .filter((t) => t.length > 0 && t.length <= 60),
            ),
          )
        : [];
    const addT = norm(add);
    const remT = norm(remove).filter((t) => !addT.includes(t));
    if (!addT.length && !remT.length) return { ok: true, changed: false };
    if (WooCommerceService.isWooGid(orderGid)) {
      throw new BadRequestException('WooCommerce orders have no tags. Use the internal note instead.');
    }
    const api = await this.requireAdminApi(companyId);
    const { addOk, removeOk } = await this.shopifyTagMutate(
      api,
      orderGid,
      addT,
      remT,
    );
    if (!addOk || !removeOk) {
      throw new BadRequestException(
        'Shopify did not accept the tag change — please try again.',
      );
    }
    return { ok: true, changed: true, added: addT, removed: remT };
  }
}
