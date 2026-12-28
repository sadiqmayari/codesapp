import { Injectable, Logger, OnModuleInit, BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import * as https from 'https';
import * as http from 'http';
import * as crypto from 'crypto';
import { URL } from 'url';
import { PrismaService } from '../../../prisma/prisma.service';
import { EncryptionService } from '../../../common/services/encryption.service';
import { AiRagService } from '../../ai/ai-rag.service';
import { OrderIdempotencyService } from '../../../common/services/order-idempotency.service';
import { JobQueueService } from '../../../common/services/job-queue.service';
import { ShopifyOrderSyncService } from '../shopify/shopify-order-sync.service';

interface WooJob {
  kind: 'syncKnowledge' | 'importOrders';
  companyId: number;
  storeId?: number;
}
import {
  CommerceProvider,
  CreateCustomerInput,
  CreateOrderInput,
  CreateOrderResult,
  CustomerHit,
  CustomerOrdersResult,
  LastOrderItemsResult,
  NormalizedOrderEvent,
  OrderStatusResult,
  ProductHit,
  ShippingRate,
  ShippingRateInput,
  SyncKnowledgeResult,
} from './commerce-provider.interface';

import { DELIVERY_EVENT_OF, WOO_PAID_META, WooItemChanges, isWooDraft, parseWooGid, planWooItemEdit, priceWooLines, unpricedLines, wooCartToken, wooCheckoutPayload, wooIsPaid, wooMirrorLines, wooOrderMoney } from './woo-order';
import { TrackingLinkService } from '../../../common/services/tracking-link.service';
import { InboxGateway } from '../../inbox/inbox.gateway';
import { FeatureService } from '../../../common/services/feature.service';
import { SharedStateService } from '../../../common/services/shared-state.service';
import { COURIER_DISPLAY_NAME, courierTrackingUrl } from '../../couriers/couriers.constants';
import { freshTs } from './woo-plugin.util';
import { advanceNoteLine, codToCollect } from '../../../common/utils/order-advance';
import { formatLineItemsSummary } from '../../../common/utils/line-items-summary';

const WC_TIMEOUT_MS = 15000;
const RAG_DESC_CHARS = 1500;

interface WooApi {
  baseUrl: string; // normalized, no trailing slash
  key: string;
  secret: string;
  storeId: number;
}

/**
 * WooCommerceService — a CommerceProvider implementation over the WooCommerce
 * REST API v3 (`/wp-json/wc/v3/...`). Credentials are a consumer key/secret pair
 * stored encrypted on the `shopify_stores` row (base_url + wc_*). It mirrors the
 * ShopifyService method surface + return shapes so the resolver can hand it to
 * the same AI agent / create-order modal / couriers without any caller branching.
 *
 * Woo differences handled here:
 *  - order create is a single POST /orders (no draft/complete two-step);
 *  - there is NO cart shipping-calc endpoint, so rates come from configured
 *    shipping zones/methods (a documented parity gap vs Shopify);
 *  - webhook auth is base64 HMAC-SHA256 of the raw body in x-wc-webhook-signature.
 */

export interface WooCatalogueRow {
  productId: number;
  variationId: number | null;
  productTitle: string;
  variantTitle: string | null;
  handle: string | null;
  productType: string | null;
  image: string | null;
  status: string;
  sku: string | null;
  price: number | null;
  compareAt: number | null;
  manageStock: boolean;
  stock: number | null;
}

export interface WooProductInput {
  title: string;
  descriptionHtml?: string | null;
  status: 'active' | 'draft' | 'archived' | 'unlisted';
  tags?: string[];
  imageUrls?: string[];
  options: Array<{ name: string; values: string[] }>;
  variants: Array<{ sku?: string | null; price: number; compareAt?: number | null; qty?: number; optionValues: string[] }>;
}

@Injectable()
export class WooCommerceService implements CommerceProvider, OnModuleInit {
  readonly kind = 'woocommerce' as const;
  private readonly logger = new Logger(WooCommerceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly rag: AiRagService,
    private readonly idempotency: OrderIdempotencyService,
    private readonly orderSync: ShopifyOrderSyncService,
    private readonly jobQueue: JobQueueService,
    private readonly features: FeatureService,
    private readonly sharedState: SharedStateService,
    private readonly gateway: InboxGateway,
    private readonly trackingLinks: TrackingLinkService,
  ) {}

  onModuleInit(): void {
    // Dedicated queue — a full catalogue sync (paginated fetch + embeddings +
    // inserts) exceeds the HTTP request budget, so it must run in the background.
    this.jobQueue.registerWorker(
      'woocommerce',
      (p) => this.processJob(p as WooJob),
      2,
      120,
    );
    this.logger.log('Registered woocommerce worker (concurrency=2, lease=120s)');
  }

  private async processJob(job: WooJob): Promise<void> {
    if (job.kind === 'importOrders') {
      const n = await this.importOrders(job.companyId, job.storeId);
      this.refreshBoards(job.companyId);
      this.logger.log(`Woo order import (company ${job.companyId}, store ${job.storeId}): ${n} orders`);
      return;
    }
    if (job.kind === 'syncKnowledge') {
      const res = await this.syncKnowledge(job.companyId, job.storeId);
      this.logger.log(
        `Woo KB sync (company ${job.companyId}): ${res.products} products, mode=${res.mode}`,
      );
    }
  }

  /** Enqueue a background knowledge sync (validates the connection first). */
  async requestKnowledgeSync(
    companyId: number,
    storeId?: number,
    opts: { delayMs?: number } = {},
  ): Promise<{ started: boolean; storeId: number }> {
    const api = await this.requireApi(companyId, storeId); // clean 4xx if unconfigured
    await this.jobQueue.enqueue(
      'woocommerce',
      { kind: 'syncKnowledge', companyId, storeId: api.storeId },
      { dedupKey: `kb-sync:${companyId}:${api.storeId}`, delayMs: opts.delayMs },
    );
    return { started: true, storeId: api.storeId };
  }

  /** Open Orders boards re-read themselves (a socket problem never fails an order). */
  private refreshBoards(companyId: number): void {
    try {
      this.gateway.emitOrdersChanged(companyId);
    } catch {
      /* ignore */
    }
  }

  /** Can CodesApp read this store with its saved keys? (never throws) */
  async canRead(companyId: number, storeId: number): Promise<boolean> {
    try {
      const api = await this.requireApi(companyId, storeId);
      return Array.isArray(await this.request<any[]>(api, 'GET', 'orders', { per_page: 1 }));
    } catch (e) {
      this.logger.warn(`Woo store ${storeId} not readable: ${(e as Error)?.message}`);
      return false;
    }
  }

  /** Copy the last 30 days of orders into CodesApp (background). */
  async requestOrderImport(companyId: number, storeId: number): Promise<{ started: boolean }> {
    await this.requireApi(companyId, storeId); // clean 4xx if this isn't their Woo store
    await this.jobQueue.enqueue(
      'woocommerce',
      { kind: 'importOrders', companyId, storeId },
      { dedupKey: `woo-import:${companyId}:${storeId}` },
    );
    return { started: true };
  }

  /** History only: no confirmation messages are sent for imported orders. */
  private async importOrders(companyId: number, storeId?: number): Promise<number> {
    const api = await this.requireApi(companyId, storeId);
    const after = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 19);
    let n = 0;
    for (let page = 1; page <= 20; page++) {
      const rows = await this.request<any[]>(api, 'GET', 'orders', {
        after,
        per_page: 50,
        page,
        orderby: 'date',
        order: 'desc',
        status: 'processing,on-hold,completed,cancelled',
      });
      for (const o of rows ?? []) {
        await this.mirrorOrder(companyId, api.storeId, { nativeId: String(o.id), raw: o }, { source: 'import' });
        n++;
      }
      if (!rows || rows.length < 50) break;
    }
    return n;
  }

  /** Signed calls from the CodesApp WordPress plugin (same secret as the webhooks). */
  private async handlePluginCall(
    store: { id: number; company_id: number; base_url: string | null; status: string; last_webhook_at: Date | null },
    topic: string,
    body: unknown,
  ): Promise<{ ok: boolean; status?: string; lastOrderAt?: Date | null }> {
    const b = (body ?? {}) as { ts?: unknown; pluginVersion?: unknown };
    if (!freshTs(b.ts)) return { ok: false };
    if (topic === 'codesapp.disconnect') {
      await this.stampStore(store.id, { status: 'inactive' });
      return { ok: true, status: 'inactive' };
    }
    if (topic === 'codesapp.cart') {
      const checkout = wooCheckoutPayload(body, store.base_url);
      if (!checkout || store.status !== 'active') return { ok: false };
      // Same queue + code as Shopify carts (list, recovery messages, matching).
      await this.jobQueue.enqueue(
        'shopify',
        { kind: 'checkoutCart', companyId: store.company_id, storeId: store.id, checkout },
        { serialKey: `woo-cart:${store.id}:${checkout.token}` },
      );
      return { ok: true };
    }
    if (topic !== 'codesapp.status') return { ok: false };
    if (typeof b.pluginVersion === 'string') {
      await this.stampStore(store.id, { plugin_version: b.pluginVersion.slice(0, 20) });
    }
    return { ok: true, status: store.status, lastOrderAt: store.last_webhook_at };
  }

  /** An order was placed: its unfinished checkout must not be chased any more. */
  private async closeCart(companyId: number, storeId: number, event: NormalizedOrderEvent): Promise<void> {
    const o = event.raw as any;
    const token = wooCartToken(o);
    if (event.type !== 'created' && !token) return;
    if (!['processing', 'on-hold', 'completed'].includes(o.status)) return; // unpaid online order: still open
    const order = this.sharedOrderPayload(storeId, event);
    const key = `woo-cart-close:${companyId}:${order.admin_graphql_api_id}`;
    for (const delayMs of [0, 20 * 60_000]) {
      await this.jobQueue
        .enqueue(
          'shopify',
          { kind: 'reconcileOrderCarts', companyId, order: { ...order, checkout_token: token ?? undefined } },
          { delayMs, dedupKey: `${key}:${delayMs}` },
        )
        .catch(() => undefined);
    }
  }

  /**
   * WhatsApp the customer about their parcel. Shopify stores get this from
   * Shopify's own webhooks; Woo has none, so CodesApp raises the same event
   * itself. The tenant's Delivery updates settings (on/off, template) are applied
   * by the shared `notify` worker.
   */
  async notifyCustomer(
    companyId: number,
    orderGid: string,
    eventKey: string,
    parcel: { tracking?: string; company?: string; url?: string } = {},
  ): Promise<void> {
    try {
      const { orderId } = this.orderRef(orderGid);
      // Set by the statement import: a bulk catch-up must never message people.
      if (await this.sharedState.get(`shopify-sync-suppress:${companyId}:${orderId}`)) return;
      if (!(await this.features.proactiveNotificationsEnabled(companyId))) return;
      const [o, s] = await Promise.all([
        this.prisma.shopifyOrder.findUnique({
          where: { company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: orderGid } },
        }),
        this.prisma.shipment.findFirst({
          where: { company_id: companyId, shopify_order_gid: orderGid, status: { not: 'cancelled' } },
          select: { courier_type: true, courier_tracking_number: true, received_at: true },
        }),
      ]);
      if (!o || s?.received_at) return; // back at the shop: not a delivery update
      const manual = s?.courier_type === 'manual';
      const tracking = parcel.tracking ?? s?.courier_tracking_number ?? undefined;
      // Once per parcel and event; a second delivery attempt on another day counts.
      const day = eventKey === 'attempted' ? new Date().toISOString().slice(0, 10) : '';
      const once = `woo-notify:${companyId}:${orderId}:${eventKey}:${eventKey === 'order_cancelled' ? '' : tracking ?? ''}:${day}`;
      if (await this.sharedState.get(once)) return;
      const [first, ...rest] = (o.customer_name ?? '').trim().split(/\s+/).filter(Boolean);
      const person = { first_name: first, last_name: rest.join(' ') || undefined, phone: o.phone ?? undefined };
      await this.jobQueue.enqueue(
        'shopify',
        {
          kind: 'notify',
          companyId,
          eventKey,
          order: {
            id: Number(orderId),
            admin_graphql_api_id: orderGid,
            name: o.order_name ?? undefined,
            order_number: o.order_number ?? undefined,
            total_price: o.total_price != null ? String(o.total_price) : undefined,
            currency: o.currency ?? undefined,
            financial_status: o.financial_status ?? undefined,
            fulfillment_status: o.fulfillment_status ?? undefined,
            phone: o.phone ?? undefined,
            email: o.email ?? undefined,
            customer: { ...person, email: o.email ?? undefined },
            shipping_address: {
              ...person,
              city: o.city ?? undefined,
              address1: o.address1 ?? undefined,
              address2: o.address2 ?? undefined,
              country_code: o.country_code ?? undefined,
            },
            line_items: (Array.isArray(o.line_items) ? (o.line_items as any[]) : []).map((l) => ({
              quantity: l.quantity,
              title: [l.title, l.variantTitle].filter(Boolean).join(' - '),
            })),
            tracking_number: tracking,
            tracking_company: parcel.company ?? (s && !manual ? COURIER_DISPLAY_NAME[s.courier_type] : undefined),
            tracking_url:
              parcel.url ?? (s && !manual && tracking ? courierTrackingUrl(s.courier_type, tracking) : undefined),
          },
        },
        { serialKey: once, dedupKey: once },
      );
      await this.sharedState.set(once, 1, 30 * 86_400);
    } catch (e) {
      this.logger.warn(`Woo notify ${eventKey} ${orderGid}: ${(e as Error)?.message}`);
    }
  }

  /** A courier status change, reported on the `woo-note:` reference of a booking. */
  async notifyDelivery(companyId: number, ref: string, courierEvent: string): Promise<void> {
    const m = /^woo-note:(\d+)\/(\d+)\//.exec(ref);
    const eventKey = DELIVERY_EVENT_OF[courierEvent];
    if (m && eventKey) await this.notifyCustomer(companyId, `woo://${m[1]}/${m[2]}`, eventKey);
  }

  private async stampStore(
    id: number,
    data: { last_webhook_at?: Date; webhook_refused_at?: Date | null; plugin_version?: string; status?: 'inactive' },
  ): Promise<void> {
    await this.prisma.shopifyStore
      .update({ where: { id }, data })
      .catch((e) => this.logger.warn(`Woo store ${id} stamp: ${(e as Error)?.message}`));
  }

  // ── Inbound webhook handling ───────────────────────────────────────────────

  /**
   * Full receiver for a per-store Woo webhook: resolve the store by webhook_key,
   * verify the HMAC with that store's secret, parse the order, and upsert the
   * orders mirror. Never throws (returns {ok:false}); the controller always 200s
   * so Woo does not disable the webhook on a transient error.
   */
  async handleWebhook(
    key: string,
    topic: string,
    signature: string,
    rawBody: Buffer,
  ): Promise<{ ok: boolean; status?: string; lastOrderAt?: Date | null }> {
    try {
      const store = await this.prisma.shopifyStore.findFirst({
        where: { webhook_key: key, provider: 'woocommerce' },
      });
      if (!store) return { ok: false };
      // A store with no configured secret can't be authenticated — reject.
      if (!store.webhook_secret_encrypted) {
        this.logger.warn(`Woo webhook refused (store ${store.id}): no signing secret saved in CodesApp`);
        return { ok: false };
      }
      const secret = this.encryption.decrypt(store.webhook_secret_encrypted);
      if (!this.verifyWebhook(rawBody, signature, secret)) {
        this.logger.warn(
          `Woo webhook refused (store ${store.id}, topic ${topic || 'none'}): signature does not match the saved signing secret`,
        );
        await this.stampStore(store.id, { webhook_refused_at: new Date() });
        return { ok: false };
      }

      let body: unknown;
      try {
        body = JSON.parse(rawBody.toString('utf8'));
      } catch {
        return { ok: false };
      }
      if (topic.startsWith('codesapp.')) return this.handlePluginCall(store, topic, body);
      const event = this.parseWebhook(topic, body);
      if (!event) return { ok: true }; // nothing actionable, but authentic
      if (isWooDraft((event.raw as { status?: string }).status)) return { ok: true };

      const gid = `woo://${store.id}/${event.nativeId}`;
      const held = await this.prisma.shopifyOrder.findUnique({
        where: { company_id_shopify_order_gid: { company_id: store.company_id, shopify_order_gid: gid } },
        select: { cancelled_at: true },
      });
      await this.mirrorOrder(store.company_id, store.id, event);
      this.refreshBoards(store.company_id);
      await this.closeCart(store.company_id, store.id, event);
      // Tell the customer about a cancellation that just happened (not about an
      // old cancelled order someone touched again).
      const status = (event.raw as { status?: string }).status;
      const fresh = held && (!held.cancelled_at || Date.now() - held.cancelled_at.getTime() < 10 * 60_000);
      if (status === 'cancelled' && fresh) await this.notifyCustomer(store.company_id, gid, 'order_cancelled');
      await this.stampStore(store.id, { last_webhook_at: new Date(), webhook_refused_at: null });
      // A new order drives the WhatsApp order-confirmation flow — reuse the
      // Shopify send worker by mapping the Woo order into the shared payload
      // shape (the confirmation template send + order-message row + confirm/
      // cancel tagging are all provider-agnostic once the row carries the
      // synthetic woo:// gid). Only on CREATE (updates must not re-confirm).
      if (event.type === 'created') {
        await this.enqueueConfirmationSend(store.company_id, store.id, event);
      }
      return { ok: true };
    } catch (e) {
      this.logger.warn(`Woo handleWebhook: ${(e as Error)?.message}`);
      return { ok: false };
    }
  }

  private async mirrorOrder(
    companyId: number,
    storeId: number,
    event: { nativeId: string; raw: unknown },
    opts: { source?: 'codesapp' | 'webhook' | 'import'; advance?: number } = {},
  ): Promise<void> {
    const o = event.raw as any;
    const lines = wooMirrorLines(storeId, o.line_items);
    const orderGid = `woo://${storeId}/${event.nativeId}`;
    const b = o.billing || {};
    const sh = o.shipping || {};
    const name = [sh.first_name || b.first_name, sh.last_name || b.last_name].filter(Boolean).join(' ');
    const parcel = await this.parcelOf(companyId, orderGid);
    const paid = wooIsPaid(o, parcel);
    await this.orderSync.upsertOrder(
      companyId,
      {
        orderGid,
        orderName: `#${o.number ?? event.nativeId}`,
        orderNumber: String(o.number ?? event.nativeId),
        customerName: name || null,
        phone: sh.phone || b.phone || null,
        email: b.email || null,
        city: sh.city || b.city || null,
        address1: sh.address_1 || b.address_1 || null,
        address2: sh.address_2 || b.address_2 || null,
        countryCode: sh.country || b.country || null,
        totalPrice: this.num(o.total),
        totalOutstanding: paid ? 0 : this.num(o.total),
        currency: o.currency || null,
        financialStatus: paid ? 'paid' : 'pending',
        paymentGateway: o.payment_method || null,
        // Woo has no 'shipped' state: an order on a live CodesApp parcel is fulfilled.
        fulfillmentStatus: o.status === 'completed' || parcel?.live ? 'fulfilled' : 'unfulfilled',
        ...wooOrderMoney(o),
        lineItems: lines,
        lineItemsSummary: formatLineItemsSummary(lines),
        shopifyUpdatedAt: o.date_modified_gmt ? new Date(`${o.date_modified_gmt}Z`) : null,
        ...(opts.advance ? { advanceAmount: opts.advance, advanceInShopify: false } : {}),
        shopifyCreatedAt: o.date_created_gmt ? new Date(`${o.date_created_gmt}Z`) : null,
        cancelledAt: o.status === 'cancelled' && o.date_modified_gmt ? new Date(`${o.date_modified_gmt}Z`) : null,
      },
      opts.source ?? 'webhook',
      storeId,
      'woocommerce',
    );
  }

  /** A Woo order in the shape the shared (Shopify) workers read. */
  private sharedOrderPayload(storeId: number, event: { nativeId: string; raw: unknown }) {
    const o = event.raw as any;
    const b = o.billing || {};
    const sh = o.shipping || {};
    const paid = !!o.date_paid;
    const total = this.str(o.total);
    return {
      id: o.id,
      admin_graphql_api_id: `woo://${storeId}/${event.nativeId}`,
      name: `#${o.number ?? event.nativeId}`,
      order_number: o.number ?? event.nativeId,
      number: o.number ?? event.nativeId,
      total_price: total,
      currency: o.currency,
      financial_status: paid ? 'paid' : 'pending',
      total_outstanding: paid ? '0' : total,
      phone: b.phone || sh.phone || '',
      email: b.email || '',
      customer: {
        first_name: b.first_name || sh.first_name,
        last_name: b.last_name || sh.last_name,
        phone: b.phone || sh.phone,
        email: b.email,
      },
      shipping_address: {
        phone: sh.phone || b.phone,
        city: sh.city || b.city,
        address1: sh.address_1 || b.address_1,
        address2: sh.address_2 || b.address_2,
      },
      line_items: (o.line_items || []).map((li: any) => ({
        quantity: li.quantity,
        title: li.name,
      })),
    };
  }

  /** Map a Woo order to the shared Shopify-shaped payload + enqueue the existing
   *  `shopify` send worker (confirmation template). The synthetic woo:// gid in
   *  `admin_graphql_api_id` links the order-message row to the mirror so the
   *  confirm/cancel tagging path (provider-aware) can reach back to Woo. */
  private async enqueueConfirmationSend(
    companyId: number,
    storeId: number,
    event: { nativeId: string; raw: unknown },
  ): Promise<void> {
    const payload = this.sharedOrderPayload(storeId, event);
    const orderKey = `shopify-order:${companyId}:${payload.admin_graphql_api_id}`;
    await this.jobQueue.enqueue(
      'shopify',
      {
        kind: 'send',
        companyId,
        shopDomain: '',
        shopifyStoreId: storeId,
        order: payload,
      },
      { serialKey: orderKey, dedupKey: orderKey },
    );
  }

  // ── Order tagging (provider parity for confirm/cancel/pending/etc.) ─────────

  /**
   * Woo equivalent of Shopify order tagging. Woo core orders have no tag field,
   * so the decision is recorded as an order NOTE (always available, non-
   * destructive), and a customer CANCEL additionally sets the order status to
   * 'cancelled'. Called by ShopifyService's provider-aware tag workers for a
   * woo:// order. Never throws.
   */
  async applyOrderTag(
    companyId: number,
    orderGid: string,
    kind: 'confirm' | 'cancel' | 'pending' | 'nowhatsapp' | 'noresponse',
    storeId?: number,
  ): Promise<boolean> {
    const nativeId = this.nativeIdFromGid(orderGid);
    if (!nativeId) return false;
    const notes: Record<typeof kind, string> = {
      confirm: 'Order confirmed by customer via WhatsApp.',
      cancel: 'Order cancelled by customer via WhatsApp.',
      pending: 'No WhatsApp response within the confirmation window.',
      nowhatsapp: 'WhatsApp confirmation undeliverable (not a WhatsApp number).',
      noresponse: 'Customer called but did not respond (marked no-response).',
    };
    try {
      const api = await this.requireApi(companyId, storeId);
      await this.request(api, 'POST', `orders/${nativeId}/notes`, undefined, {
        note: notes[kind],
        customer_note: false,
      });
      if (kind === 'cancel') {
        await this.request(api, 'PUT', `orders/${nativeId}`, undefined, {
          status: 'cancelled',
        }).catch((e) => this.logger.warn(`Woo cancel status ${orderGid}: ${e?.message}`));
      }
      return true;
    } catch (e) {
      this.logger.warn(`Woo applyOrderTag ${orderGid} (${kind}): ${(e as Error)?.message}`);
      return false;
    }
  }

  /** True when a mirror/order-message gid is a WooCommerce synthetic gid. */
  static isWooGid(gid: string | null | undefined): boolean {
    return !!gid && /^woo:\/\//.test(gid);
  }

  // ── Credential resolution ────────────────────────────────────────────────

  /** Resolve the Woo API creds for a store (explicit id → that store; else the
   *  company's primary active Woo store). Throws clean 4xx when unconfigured. */
  private async requireApi(companyId: number, storeId?: number): Promise<WooApi> {
    const where = storeId
      ? { id: storeId, company_id: companyId }
      : { company_id: companyId, provider: 'woocommerce', status: 'active' as const };
    const store = storeId
      ? await this.prisma.shopifyStore.findFirst({ where })
      : await this.prisma.shopifyStore.findFirst({
          where,
          orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
        });
    if (!store || store.provider !== 'woocommerce') {
      throw new BadRequestException('No WooCommerce store connected.');
    }
    if (!store.base_url || !store.wc_consumer_key_encrypted || !store.wc_consumer_secret_encrypted) {
      throw new ServiceUnavailableException('WooCommerce store is missing credentials.');
    }
    return {
      baseUrl: this.normalizeBaseUrl(store.base_url),
      key: this.encryption.decrypt(store.wc_consumer_key_encrypted),
      secret: this.encryption.decrypt(store.wc_consumer_secret_encrypted),
      storeId: store.id,
    };
  }

  private normalizeBaseUrl(raw: string): string {
    let u = (raw || '').trim();
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    return u.replace(/\/+$/, '');
  }

  // ── REST transport ─────────────────────────────────────────────────────────

  private request<T = any>(
    api: WooApi,
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    query?: Record<string, string | number | undefined>,
    body?: unknown,
  ): Promise<T> {
    const url = new URL(`${api.baseUrl}/wp-json/wc/v3/${path.replace(/^\/+/, '')}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
      }
    }
    const auth = 'Basic ' + Buffer.from(`${api.key}:${api.secret}`).toString('base64');
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const isHttps = url.protocol === 'https:';
    const lib = isHttps ? https : http;

    return new Promise<T>((resolve, reject) => {
      const req = lib.request(
        url,
        {
          method,
          headers: {
            Authorization: auth,
            Accept: 'application/json',
            ...(payload
              ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
              : {}),
          },
          timeout: WC_TIMEOUT_MS,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(c as Buffer));
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8');
            const status = res.statusCode || 0;
            if (status >= 200 && status < 300) {
              try {
                resolve((text ? JSON.parse(text) : {}) as T);
              } catch {
                reject(new Error(`WooCommerce: invalid JSON (${status})`));
              }
              return;
            }
            let msg = `WooCommerce API ${status}`;
            try {
              const j = JSON.parse(text);
              if (j?.message) msg += `: ${j.message}`;
            } catch {
              /* ignore */
            }
            reject(new Error(msg));
          });
        },
      );
      req.on('error', reject);
      req.on('timeout', () => req.destroy(new Error('WooCommerce request timed out')));
      if (payload) req.write(payload);
      req.end();
    });
  }

  /** Live unit prices (sale price included) by product/variation id. */
  private async liveUnitPrices(api: WooApi, ids: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    const unique = [...new Set(ids.filter((v) => /^\d+$/.test(v)))];
    await Promise.all(
      unique.map(async (id) => {
        try {
          const p = await this.request<any>(api, 'GET', `products/${id}`);
          const price = this.num(p?.price);
          if (price !== null) out.set(id, price);
        } catch (e) {
          this.logger.warn(`Woo price ${id}: ${(e as Error)?.message}`);
        }
      }),
    );
    return out;
  }

  /** Store prices for a cart (order-form preview + the role discount limit). */
  async variantPrices(companyId: number, storeId: number | undefined, ids: string[]): Promise<Map<string, number>> {
    return this.liveUnitPrices(await this.requireApi(companyId, storeId), ids);
  }

  // ── Products ─────────────────────────────────────────────────────────────

  async searchProducts(
    companyId: number,
    query: string,
    includeUnlisted = false,
    storeId?: number,
  ): Promise<ProductHit[]> {
    const api = await this.requireApi(companyId, storeId);
    const status = includeUnlisted ? undefined : 'publish';
    const products = await this.request<any[]>(api, 'GET', 'products', {
      search: (query || '').trim(),
      status,
      per_page: 20,
    });
    const hits: ProductHit[] = [];
    for (const p of products || []) {
      if (p.type === 'variable' && Array.isArray(p.variations) && p.variations.length) {
        // Pull real variations so each sellable unit is addressable by id.
        let variations: any[] = [];
        try {
          variations = await this.request<any[]>(api, 'GET', `products/${p.id}/variations`, {
            per_page: 50,
          });
        } catch {
          variations = [];
        }
        for (const v of variations) hits.push(this.toHit(p, v));
        if (!variations.length) hits.push(this.toHit(p, null));
      } else {
        hits.push(this.toHit(p, null));
      }
    }
    return hits;
  }

  private toHit(p: any, v: any | null): ProductHit {
    const regular = this.num(v?.regular_price ?? p.regular_price);
    const sale = this.num(v?.sale_price ?? p.sale_price);
    const price = this.str(v?.price ?? p.price ?? sale ?? regular);
    const compareAt = regular && sale && regular > sale ? this.str(regular) : null;
    const discountPercent =
      regular && sale && regular > sale ? Math.round(((regular - sale) / regular) * 100) : null;
    const variantTitle = v
      ? (v.attributes || []).map((a: any) => a.option).filter(Boolean).join(' / ')
      : '';
    const image = v?.image?.src || p.images?.[0]?.src || null;
    const stockStatus = (v?.stock_status ?? p.stock_status) as string | undefined;
    return {
      variantId: String(v?.id ?? p.id),
      productTitle: p.name || '',
      variantTitle: variantTitle || '',
      description: this.stripHtml(p.short_description || p.description || '') || null,
      price: price || '0',
      compareAtPrice: compareAt,
      discountPercent,
      sku: (v?.sku || p.sku || null) as string | null,
      image,
      productUrl: p.permalink || null,
      available: stockStatus ? stockStatus === 'instock' : true,
    };
  }

  // ── Inventory v2 (stock mirror + push, product status, product create) ────

  /** Whole catalogue (every status) flattened to sellable units, for the stock mirror. */
  async listInventoryCatalogue(companyId: number, storeId: number): Promise<WooCatalogueRow[]> {
    const api = await this.requireApi(companyId, storeId);
    const rows: WooCatalogueRow[] = [];
    for (let page = 1; page <= 100; page++) {
      const products = await this.request<any[]>(api, 'GET', 'products', {
        per_page: 100,
        page,
        status: 'any',
      });
      if (!products?.length) break;
      for (const p of products) {
        const status = WooCommerceService.statusFromWoo(p.status, p.catalog_visibility);
        const base = {
          productId: Number(p.id),
          productTitle: String(p.name ?? ''),
          handle: p.slug ?? null,
          productType: p.categories?.[0]?.name ?? null,
          image: p.images?.[0]?.src ?? null,
          status,
        };
        if (p.type === 'variable') {
          for (let vp = 1; vp <= 20; vp++) {
            const vars = await this.request<any[]>(api, 'GET', `products/${p.id}/variations`, {
              per_page: 100,
              page: vp,
            }).catch(() => [] as any[]);
            if (!vars?.length) break;
            for (const v of vars) {
              rows.push({
                ...base,
                variationId: Number(v.id),
                variantTitle: (v.attributes || []).map((a: any) => a.option).filter(Boolean).join(' / ') || null,
                sku: v.sku || null,
                price: this.num(v.price ?? v.regular_price),
                compareAt: this.num(v.sale_price) && this.num(v.regular_price) ? this.num(v.regular_price) : null,
                manageStock: v.manage_stock === true,
                stock: v.stock_quantity == null ? null : Number(v.stock_quantity),
                image: v.image?.src ?? base.image,
              });
            }
            if (vars.length < 100) break;
          }
        } else {
          rows.push({
            ...base,
            variationId: null,
            variantTitle: null,
            sku: p.sku || null,
            price: this.num(p.price ?? p.regular_price),
            compareAt: this.num(p.sale_price) && this.num(p.regular_price) ? this.num(p.regular_price) : null,
            manageStock: p.manage_stock === true,
            stock: p.stock_quantity == null ? null : Number(p.stock_quantity),
          });
        }
      }
      if (products.length < 100) break;
    }
    return rows;
  }

  /** Set a product's / variation's stock quantity (turns stock management on). */
  async setStock(
    companyId: number,
    storeId: number,
    productId: number,
    variationId: number | null,
    qty: number,
  ): Promise<void> {
    const api = await this.requireApi(companyId, storeId);
    const path = variationId ? `products/${productId}/variations/${variationId}` : `products/${productId}`;
    await this.request(api, 'PUT', path, undefined, {
      manage_stock: true,
      stock_quantity: Math.max(0, Math.trunc(qty)),
    });
  }

  /** Set a product's / variation's SKU (Woo refuses a SKU another product already uses). */
  async setSku(companyId: number, storeId: number, productId: number, variationId: number | null, sku: string): Promise<void> {
    const api = await this.requireApi(companyId, storeId);
    const path = variationId ? `products/${productId}/variations/${variationId}` : `products/${productId}`;
    await this.request(api, 'PUT', path, undefined, { sku });
  }

  /** CodesApp status → Woo (publish / draft / private + catalog visibility). */
  async setProductStatus(
    companyId: number,
    storeId: number,
    productId: number,
    status: 'active' | 'draft' | 'archived' | 'unlisted',
  ): Promise<void> {
    const api = await this.requireApi(companyId, storeId);
    const body =
      status === 'active'
        ? { status: 'publish', catalog_visibility: 'visible' }
        : status === 'unlisted'
          ? { status: 'publish', catalog_visibility: 'hidden' }
          : status === 'draft'
            ? { status: 'draft' }
            : { status: 'private', catalog_visibility: 'hidden' };
    await this.request(api, 'PUT', `products/${productId}`, undefined, body);
  }

  /** Create a simple or variable product. Returns the Woo product id + variation ids by SKU. */
  async createProduct(
    companyId: number,
    storeId: number,
    input: WooProductInput,
  ): Promise<{ productId: number; variationIds: Record<string, number> }> {
    const api = await this.requireApi(companyId, storeId);
    const variable = input.variants.length > 1 || input.options.length > 0;
    const status =
      input.status === 'active' || input.status === 'unlisted' ? 'publish' : input.status === 'draft' ? 'draft' : 'private';
    const product = await this.request<any>(api, 'POST', 'products', undefined, {
      name: input.title,
      type: variable ? 'variable' : 'simple',
      status,
      catalog_visibility: input.status === 'unlisted' || input.status === 'archived' ? 'hidden' : 'visible',
      description: input.descriptionHtml ?? '',
      tags: (input.tags ?? []).map((name) => ({ name })),
      images: (input.imageUrls ?? []).map((src) => ({ src })),
      ...(variable
        ? {
            attributes: input.options.map((o, i) => ({
              name: o.name,
              position: i,
              visible: true,
              variation: true,
              options: o.values,
            })),
          }
        : {
            sku: input.variants[0]?.sku ?? undefined,
            regular_price: String(input.variants[0]?.compareAt ?? input.variants[0]?.price ?? ''),
            sale_price: input.variants[0]?.compareAt ? String(input.variants[0].price) : undefined,
            manage_stock: true,
            stock_quantity: input.variants[0]?.qty ?? 0,
          }),
    });
    const variationIds: Record<string, number> = {};
    if (variable) {
      for (const v of input.variants) {
        const created = await this.request<any>(api, 'POST', `products/${product.id}/variations`, undefined, {
          sku: v.sku ?? undefined,
          regular_price: String(v.compareAt ?? v.price),
          sale_price: v.compareAt ? String(v.price) : undefined,
          manage_stock: true,
          stock_quantity: v.qty ?? 0,
          attributes: input.options.map((o, i) => ({ name: o.name, option: v.optionValues[i] ?? '' })),
        });
        variationIds[v.sku ?? String(created.id)] = Number(created.id);
      }
    }
    return { productId: Number(product.id), variationIds };
  }

  static statusFromWoo(status: string | null | undefined, visibility: string | null | undefined): string {
    if (status === 'draft' || status === 'pending') return 'draft';
    if (status === 'private' || status === 'trash') return 'archived';
    if (visibility === 'hidden') return 'unlisted';
    return 'active';
  }

  // ── Orders ─────────────────────────────────────────────────────────────────

  async createOrder(
    companyId: number,
    dto: CreateOrderInput,
    createdByUserId?: number,
  ): Promise<CreateOrderResult> {
    // Honour the tenant's fixed-order-store lock, same as Shopify.
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { order_fixed_store_id: true },
    });
    const effectiveStoreId = company?.order_fixed_store_id ?? dto.storeId;
    const api = await this.requireApi(companyId, effectiveStoreId);

    const idemHash = OrderIdempotencyService.computeHash({
      phone: dto.phone,
      address1: dto.address1,
      city: dto.city,
      countryCode: dto.countryCode,
      lineItems: dto.lineItems,
      prepaid: dto.prepaid,
      depositAmount: dto.depositAmount,
      storeId: api.storeId,
      pricingKey: JSON.stringify([
        dto.lineItems.map((l) => [l.price ?? null, l.lockUnitPrice ?? null, l.discount ?? null]),
        dto.orderDiscount ?? null,
      ]),
      identityFallback: dto.conversationId ?? null,
    });
    let reservationId = -1;
    if (idemHash) {
      // Record the creating agent (sales credit + commission) — Woo orders
      // were never credited to anyone.
      const reservation = await this.idempotency.reserve(
        companyId,
        dto.conversationId ?? null,
        idemHash,
        createdByUserId ?? null,
      );
      if (reservation.kind === 'duplicate') {
        this.logger.warn(
          `Woo order create de-duplicated (company ${companyId}) → returning ${reservation.order.orderName}`,
        );
        return reservation.order;
      }
      reservationId = reservation.reservationId;
      if (api.storeId && reservationId > 0) {
        await this.prisma.pendingOrderHash
          .update({ where: { id: reservationId }, data: { shopify_store_id: api.storeId } })
          .catch(() => undefined);
      }
    }

    try {
      const names = (dto.customerName || '').trim().split(/\s+/).filter(Boolean);
      const firstName = names.shift() || '';
      const lastName = names.join(' ');
      const address = {
        first_name: firstName,
        last_name: lastName,
        address_1: dto.address1 || '',
        city: dto.city || '',
        country: dto.countryCode || '',
        phone: dto.phone || '',
      };
      // Woo refuses the whole order when billing.email is an empty string.
      const email = dto.email?.trim();
      // Any discount is sent as explicit line totals (`subtotal` = before,
      // `total` = charged): Woo has no per-order manual discount field.
      const discounted =
        !!(dto.orderDiscount && dto.orderDiscount.value > 0) ||
        dto.lineItems.some((l) => (l.discount && l.discount.value > 0) || l.lockUnitPrice != null);
      const prices = discounted
        ? await this.liveUnitPrices(api, dto.lineItems.map((l) => l.variantId ?? ''))
        : new Map<string, number>();
      if (discounted && unpricedLines(dto.lineItems, prices).length) {
        throw new BadRequestException(
          'Could not read a product price from WooCommerce, so the discount was not applied. Please try again.',
        );
      }
      const priced = priceWooLines(dto.lineItems, prices, dto.orderDiscount);
      const lineItems = dto.lineItems.map((li, i) => {
        const base: Record<string, unknown> = { quantity: li.quantity };
        if (li.variantId) {
          // Woo variation ids differ from product ids; the REST API accepts a
          // variation_id alongside its parent product_id, but a bare id also
          // works as product_id for simple products. We send both-safe.
          base.product_id = Number(li.variantId);
        } else if (li.title) {
          base.name = li.title;
          base.total = String((li.price ?? 0) * li.quantity);
        }
        if (discounted) {
          base.subtotal = String(priced.lines[i].original);
          base.total = String(priced.lines[i].final);
        }
        return base;
      });

      const body: Record<string, unknown> = {
        payment_method: dto.prepaid ? 'prepaid' : 'cod',
        payment_method_title: dto.prepaid ? 'Prepaid' : 'Cash on Delivery',
        set_paid: !!dto.prepaid,
        // COD is 'processing' in Woo ('pending' = waiting for an online payment,
        // which never reduces the store's stock).
        status: 'processing',
        billing: email ? { ...address, email } : address,
        shipping: address,
        line_items: lineItems,
        customer_note: dto.note || '',
      };
      if (dto.customerId) body.customer_id = Number(dto.customerId);
      if (dto.shippingLine) {
        body.shipping_lines = [
          { method_id: 'flat_rate', method_title: dto.shippingLine.title, total: String(dto.shippingLine.price) },
        ];
      }

      let order = await this.request<any>(api, 'POST', 'orders', undefined, body);
      const orderId = `woo://${api.storeId}/${order.id}`;
      const orderName = `#${order.number ?? order.id}`;
      const adminUrl = `${api.baseUrl}/wp-admin/post.php?post=${order.id}&action=edit`;
      const ref: CreateOrderResult = { orderId, orderName, adminUrl };

      await this.idempotency
        .finalize(
          reservationId,
          ref,
          { total: order.total ?? null, currency: order.currency ?? null },
          dto.source === 'abandoned_cart' ? 'abandoned_cart' : 'inbox',
        )
        .catch(() => undefined);

      // The order exists from here on: nothing below may fail the request (a
      // retry would create a second one).
      const total = this.num(order.total) ?? 0;
      const deposit = dto.prepaid ? 0 : Number(dto.depositAmount ?? 0);
      let advance = 0;
      if (deposit > 0 && total > 0 && deposit >= total) {
        order = await this.request<any>(api, 'PUT', `orders/${order.id}`, undefined, {
          meta_data: [{ key: WOO_PAID_META, value: 'yes' }],
        }).catch(
          (e) => {
            this.logger.warn(`Woo mark paid ${orderId}: ${(e as Error)?.message}`);
            return order;
          },
        );
      } else if (deposit > 0) {
        advance = deposit;
        const collect = codToCollect(total, total, advance);
        await this.request(api, 'POST', `orders/${order.id}/notes`, undefined, {
          note: advanceNoteLine(advance, collect, order.currency),
          customer_note: false,
        }).catch((e) => this.logger.warn(`Woo advance note ${orderId}: ${(e as Error)?.message}`));
        Object.assign(ref, { advance, advanceInShopify: false, codToCollect: collect ?? undefined });
      }
      // Show it on the board now instead of waiting for the store's webhook.
      await this.mirrorOrder(companyId, api.storeId, { nativeId: String(order.id), raw: order }, {
        source: 'codesapp',
        advance,
      }).catch((e) => this.logger.warn(`Woo mirror ${orderId}: ${(e as Error)?.message}`));
      return ref;
    } catch (e) {
      await this.idempotency.release(reservationId).catch(() => undefined);
      throw e;
    }
  }

  async cancelOrder(companyId: number, orderGid: string, storeId?: number): Promise<void> {
    const api = await this.requireApi(companyId, storeId);
    const nativeId = this.nativeIdFromGid(orderGid);
    if (!nativeId) return;
    await this.request(api, 'PUT', `orders/${nativeId}`, undefined, { status: 'cancelled' }).catch(
      (e) => this.logger.warn(`Woo cancelOrder ${orderGid}: ${e?.message}`),
    );
  }

  // ── Order actions used by booking, the drawer and settlements ─────────────

  /** The CodesApp parcel of an order (money + fulfilment state depend on it). */
  private async parcelOf(companyId: number, orderGid: string) {
    const s = await this.prisma.shipment.findFirst({
      where: { company_id: companyId, shopify_order_gid: orderGid, status: { not: 'cancelled' } },
      select: { courier_type: true, status: true, courier_tracking_number: true, courier_settled_at: true },
    });
    if (!s) return null;
    return {
      courierType: String(s.courier_type),
      settled: !!s.courier_settled_at,
      live: !!s.courier_tracking_number || s.courier_type === 'manual',
      done: s.status === 'delivered',
    };
  }

  private orderRef(orderGid: string): { storeId: number; orderId: string } {
    const ref = parseWooGid(orderGid);
    if (!ref) throw new BadRequestException('This is not a WooCommerce order.');
    return ref;
  }

  /** The live order, for courier booking (same shape as the Shopify client). */
  async getOrderForBooking(companyId: number, storeId: number, orderName: string) {
    const number = orderName.replace(/[^0-9]/g, '');
    if (!number) return null;
    const row = await this.prisma.shopifyOrder.findFirst({
      where: { company_id: companyId, shopify_store_id: storeId, provider: 'woocommerce', order_number: number },
      orderBy: { id: 'desc' },
      select: { shopify_order_gid: true },
    });
    if (!row) return null;
    const { orderId } = this.orderRef(row.shopify_order_gid);
    const api = await this.requireApi(companyId, storeId);
    const o = await this.request<any>(api, 'GET', `orders/${orderId}`);
    const paid = wooIsPaid(o, await this.parcelOf(companyId, row.shopify_order_gid));
    const b = o.billing || {};
    const s = o.shipping || {};
    const useShipping = !!(s.address_1 || s.city);
    const a = useShipping ? s : b;
    const lines = wooMirrorLines(storeId, o.line_items).map((l) => ({
      title: l.title ?? '',
      quantity: l.quantity,
      variantTitle: l.variantTitle,
      variantId: l.variantId,
      sku: l.sku,
    }));
    const open = ['processing', 'on-hold', 'pending'].includes(o.status);
    return {
      orderGid: row.shopify_order_gid,
      orderName: `#${o.number ?? orderId}`,
      fulfillmentOrderId: open ? row.shopify_order_gid : null,
      shipping: {
        name: [a.first_name, a.last_name].filter(Boolean).join(' '),
        phone: s.phone || b.phone || '',
        city: a.city || '',
        address1: a.address_1 || '',
        address2: a.address_2 || null,
      },
      lineItemsSummary: formatLineItemsSummary(lines),
      lines,
      totalOutstanding: paid ? 0 : this.num(o.total),
      currentTotal: this.num(o.total),
      cancelled: ['cancelled', 'refunded', 'failed'].includes(o.status),
    };
  }

  /**
   * Record a booking on the order. The order stays "Processing": Woo treats
   * "Completed" as paid, and the courier still has to collect the cash.
   */
  async addShippedNote(
    companyId: number,
    orderGid: string,
    p: { company?: string; tracking?: string; url?: string; notifyCustomer: boolean },
  ): Promise<string> {
    const { storeId, orderId } = this.orderRef(orderGid);
    const api = await this.requireApi(companyId, storeId);
    // Our branded page first (items + live courier status), else the courier's.
    const page = (await this.trackingLinks.build(companyId, orderGid).catch(() => '')) || p.url;
    const note = [
      `Your order has been shipped${p.tracking && p.company ? ` with ${p.company}` : ''}.`,
      p.tracking ? `Tracking number: ${p.tracking}.` : '',
      page ? `Track it here: ${page}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const r = await this.request<any>(api, 'POST', `orders/${orderId}/notes`, undefined, {
      note,
      customer_note: p.notifyCustomer,
    });
    await this.setFulfilled(companyId, orderGid, true);
    await this.notifyCustomer(companyId, orderGid, 'order_fulfilled', p);
    return `woo-note:${storeId}/${orderId}/${r.id}`;
  }

  /** Undo of `addShippedNote` (booking cancelled); `ref` is its return value. */
  async addUnshippedNote(companyId: number, ref: string): Promise<void> {
    const m = /^woo-note:(\d+)\/(\d+)\//.exec(ref);
    if (!m) return;
    const api = await this.requireApi(companyId, Number(m[1]));
    await this.setFulfilled(companyId, `woo://${m[1]}/${m[2]}`, false);
    await this.request(api, 'POST', `orders/${m[2]}/notes`, undefined, {
      note: 'Courier booking cancelled in CodesApp. The order is waiting to be booked again.',
      customer_note: false,
    });
  }

  private async setFulfilled(companyId: number, orderGid: string, on: boolean): Promise<void> {
    await this.prisma.shopifyOrder.updateMany({
      where: { company_id: companyId, shopify_order_gid: orderGid },
      data: { fulfillment_status: on ? 'fulfilled' : 'unfulfilled', synced_at: new Date() },
    });
  }

  /** The money is confirmed received. A delivered order also becomes "Completed". */
  async markPaid(companyId: number, orderGid: string): Promise<void> {
    const { storeId, orderId } = this.orderRef(orderGid);
    const api = await this.requireApi(companyId, storeId);
    const parcel = await this.parcelOf(companyId, orderGid);
    const complete = !!parcel && (parcel.done || parcel.settled);
    const current = await this.request<any>(api, 'GET', `orders/${orderId}`);
    if (['cancelled', 'refunded', 'failed'].includes(current.status)) {
      throw new BadRequestException(`This order is ${current.status} in WooCommerce, so it can't be marked paid.`);
    }
    const order = await this.request<any>(api, 'PUT', `orders/${orderId}`, undefined, {
      meta_data: [{ key: WOO_PAID_META, value: 'yes' }],
      ...(complete ? { status: 'completed' } : {}),
    });
    await this.request(api, 'POST', `orders/${orderId}/notes`, undefined, {
      note: 'Payment received (recorded in CodesApp).',
      customer_note: false,
    }).catch(() => undefined);
    await this.mirrorOrder(companyId, storeId, { nativeId: orderId, raw: order });
  }

  /** Correct the delivery address (Woo keeps billing + shipping; both are set). */
  async updateAddress(
    companyId: number,
    orderGid: string,
    a: { name?: string; phone?: string; email?: string; address1?: string; address2?: string; city?: string; countryCode?: string; zip?: string },
  ): Promise<void> {
    const { storeId, orderId } = this.orderRef(orderGid);
    const api = await this.requireApi(companyId, storeId);
    const [first, ...rest] = (a.name ?? '').trim().split(/\s+/).filter(Boolean);
    const address: Record<string, string> = {
      ...(first ? { first_name: first, last_name: rest.join(' ') } : {}),
      ...(a.phone ? { phone: a.phone } : {}),
      ...(a.address1 != null ? { address_1: a.address1 } : {}),
      ...(a.address2 != null ? { address_2: a.address2 } : {}),
      ...(a.city != null ? { city: a.city } : {}),
      ...(a.countryCode ? { country: a.countryCode.toUpperCase() } : {}),
      ...(a.zip != null ? { postcode: a.zip } : {}),
    };
    const email = a.email?.trim();
    await this.request(api, 'PUT', `orders/${orderId}`, undefined, {
      shipping: address,
      billing: email ? { ...address, email } : address,
    });
  }

  /** The live order for the item editor (same shape as the Shopify one). */
  async editableItems(companyId: number, orderGid: string) {
    const { storeId, orderId } = this.orderRef(orderGid);
    const api = await this.requireApi(companyId, storeId);
    const o = await this.request<any>(api, 'GET', `orders/${orderId}`);
    const mapped = wooMirrorLines(storeId, o.line_items);
    const ship = (o.shipping_lines ?? [])[0];
    const a = o.shipping?.address_1 || o.shipping?.city ? o.shipping : (o.billing ?? {});
    return {
      status: String(o.status),
      editable: ['processing', 'on-hold', 'pending'].includes(o.status),
      currency: String(o.currency ?? ''),
      items: ((o.line_items ?? []) as any[]).map((li, i) => ({
        lineItemId: String(li.id),
        // Bare id, like the product search, so adding the same product bumps the line.
        variantId: String(li.variation_id || li.product_id || '') || null,
        title: mapped[i].title ?? '',
        variantTitle: mapped[i].variantTitle,
        quantity: mapped[i].quantity,
        price: mapped[i].price,
        discountAmount: mapped[i].lineDiscount,
        image: (li.image?.src as string) || null,
      })),
      shipping: ship ? { title: String(ship.method_title ?? 'Delivery'), amount: this.num(ship.total) ?? 0 } : null,
      shippingAddress: { address1: a.address_1 || null, city: a.city || null, countryCode: a.country || null },
      currentTotal: this.num(o.total),
    };
  }

  /** Work out an item edit; `save` also writes it to the store and CodesApp. */
  async editItems(companyId: number, orderGid: string, changes: WooItemChanges, opts: { save: boolean; advance?: number }) {
    const { storeId, orderId } = this.orderRef(orderGid);
    const api = await this.requireApi(companyId, storeId);
    const [o, prices] = await Promise.all([
      this.request<any>(api, 'GET', `orders/${orderId}`),
      this.liveUnitPrices(api, (changes.adds ?? []).map((a) => a.variantId)),
    ]);
    const plan = planWooItemEdit(o, changes, prices);
    if (opts.save) {
      if (!['processing', 'on-hold', 'pending'].includes(o.status)) {
        throw new BadRequestException(`This order is ${o.status} in WooCommerce, so its items can't be changed.`);
      }
      if (plan.problems.length) throw new BadRequestException(`${plan.problems.join(' ')} No changes were saved.`);
      if (opts.advance && plan.total < opts.advance - 0.004) {
        throw new BadRequestException(
          `The new total (${plan.total}) is below the advance the customer already paid (${opts.advance}). Lower the advance first (order drawer → Edit advance). No changes were saved.`,
        );
      }
      const raw = await this.request<any>(api, 'PUT', `orders/${orderId}`, undefined, plan.payload);
      await this.mirrorOrder(companyId, storeId, { nativeId: orderId, raw });
    }
    const paid = wooIsPaid(o, await this.parcelOf(companyId, orderGid));
    return {
      subtotal: plan.subtotal,
      total: plan.total,
      outstanding: paid ? Math.max(0, plan.total - (this.num(o.total) ?? 0)) : plan.total,
      currency: String(o.currency ?? ''),
      warnings: plan.problems,
    };
  }

  /** Re-read one order from the store into CodesApp. */
  async refreshOrder(companyId: number, orderGid: string): Promise<void> {
    const { storeId, orderId } = this.orderRef(orderGid);
    const api = await this.requireApi(companyId, storeId);
    const raw = await this.request<any>(api, 'GET', `orders/${orderId}`);
    await this.mirrorOrder(companyId, storeId, { nativeId: orderId, raw });
  }

  private nativeIdFromGid(gid: string): string | null {
    const m = /^woo:\/\/\d+\/(\d+)$/.exec(gid || '');
    return m ? m[1] : /^\d+$/.test(gid) ? gid : null;
  }

  async getOrderStatus(companyId: number, orderNumber: string): Promise<OrderStatusResult> {
    const api = await this.requireApi(companyId);
    const num = (orderNumber || '').replace(/^#/, '').trim();
    try {
      const matches = await this.request<any[]>(api, 'GET', 'orders', { search: num, per_page: 5 });
      const order = (matches || []).find((o) => String(o.number) === num || String(o.id) === num) || matches?.[0];
      if (!order) return { found: false };
      return {
        found: true,
        name: `#${order.number}`,
        orderId: `woo://${api.storeId}/${order.id}`,
        adminUrl: `${api.baseUrl}/wp-admin/post.php?post=${order.id}&action=edit`,
        fulfillmentStatus: order.status,
        financialStatus: order.status === 'completed' || order.date_paid ? 'paid' : 'pending',
        statusUpdatedAt: order.date_modified_gmt ? `${order.date_modified_gmt}Z` : null,
        customerPhone: order.billing?.phone || null,
        customerEmail: order.billing?.email || null,
        shippingPhone: order.shipping?.phone || null,
      };
    } catch (e) {
      this.logger.warn(`Woo getOrderStatus: ${(e as Error)?.message}`);
      return { found: false, error: true };
    }
  }

  // ── Customers ────────────────────────────────────────────────────────────

  async searchCustomer(
    companyId: number,
    params: { phone?: string; email?: string },
    storeId?: number,
  ): Promise<CustomerHit[]> {
    const api = await this.requireApi(companyId, storeId);
    const email = (params.email || '').trim();
    const results: CustomerHit[] = [];
    try {
      if (email) {
        const byEmail = await this.request<any[]>(api, 'GET', 'customers', { email, per_page: 5 });
        for (const c of byEmail || []) results.push(this.toCustomer(c));
      }
      if (!results.length && params.phone) {
        const bySearch = await this.request<any[]>(api, 'GET', 'customers', {
          search: params.phone,
          per_page: 5,
        });
        for (const c of bySearch || []) results.push(this.toCustomer(c));
      }
    } catch (e) {
      this.logger.warn(`Woo searchCustomer: ${(e as Error)?.message}`);
    }
    return results;
  }

  async createCustomer(
    companyId: number,
    dto: CreateCustomerInput,
    storeId?: number,
  ): Promise<CustomerHit> {
    const api = await this.requireApi(companyId, storeId);
    const names = (dto.customerName || '').trim().split(/\s+/).filter(Boolean);
    const firstName = names.shift() || '';
    const lastName = names.join(' ');
    const phone = dto.phone ? `+${dto.phone.replace(/\D/g, '')}` : '';
    const email = (dto.email || '').trim() || `${phone.replace(/\D/g, '') || Date.now()}@no-email.invalid`;
    const created = await this.request<any>(api, 'POST', 'customers', undefined, {
      email,
      first_name: firstName,
      last_name: lastName,
      billing: {
        first_name: firstName,
        last_name: lastName,
        phone,
        email,
        address_1: dto.address1 || '',
        city: dto.city || '',
        country: dto.countryCode || '',
      },
    });
    return this.toCustomer(created);
  }

  private toCustomer(c: any): CustomerHit {
    return {
      id: String(c.id),
      firstName: c.first_name || null,
      lastName: c.last_name || null,
      email: c.email || null,
      phone: c.billing?.phone || null,
    };
  }

  async getCustomerOrders(companyId: number, phone: string, email?: string): Promise<CustomerOrdersResult> {
    const api = await this.requireApi(companyId);
    const matches = await this.searchCustomer(companyId, { phone, email });
    const cust = matches[0];
    if (!cust) return { found: false, orders: [] };
    try {
      const orders = await this.request<any[]>(api, 'GET', 'orders', {
        customer: cust.id,
        per_page: 10,
        orderby: 'date',
        order: 'desc',
      });
      return {
        found: true,
        name: [cust.firstName, cust.lastName].filter(Boolean).join(' ') || null,
        email: cust.email,
        orders: (orders || []).map((o) => ({
          name: `#${o.number}`,
          createdAt: o.date_created_gmt ? `${o.date_created_gmt}Z` : '',
          fulfillment: o.status,
          financial: o.date_paid ? 'paid' : 'pending',
          total: o.total,
        })),
      };
    } catch {
      return { found: false, orders: [] };
    }
  }

  async getLastOrderItems(companyId: number, phone: string, email?: string): Promise<LastOrderItemsResult> {
    const api = await this.requireApi(companyId);
    const matches = await this.searchCustomer(companyId, { phone, email });
    const cust = matches[0];
    if (!cust) return { found: false, items: [] };
    try {
      const orders = await this.request<any[]>(api, 'GET', 'orders', {
        customer: cust.id,
        per_page: 1,
        orderby: 'date',
        order: 'desc',
      });
      const o = orders?.[0];
      if (!o) return { found: false, items: [] };
      return {
        found: true,
        name: [cust.firstName, cust.lastName].filter(Boolean).join(' ') || undefined,
        shipping: {
          name: [o.shipping?.first_name, o.shipping?.last_name].filter(Boolean).join(' '),
          phone: o.shipping?.phone || o.billing?.phone,
          address1: o.shipping?.address_1 || o.billing?.address_1,
          city: o.shipping?.city || o.billing?.city,
          countryCode: o.shipping?.country || o.billing?.country,
        },
        items: (o.line_items || []).map((li: any) => ({
          title: li.name,
          quantity: li.quantity,
          variantId: li.variation_id ? String(li.variation_id) : li.product_id ? String(li.product_id) : undefined,
        })),
      };
    } catch {
      return { found: false, items: [] };
    }
  }

  // ── Shipping ───────────────────────────────────────────────────────────────

  async getShippingRates(
    companyId: number,
    _dto: ShippingRateInput,
    storeId?: number,
  ): Promise<ShippingRate[]> {
    const api = await this.requireApi(companyId, storeId);
    // Woo has no cart shipping-calc REST endpoint. Return the store's configured
    // flat/free rates across all zones. [] is valid (not an error).
    try {
      const zones = await this.request<any[]>(api, 'GET', 'shipping/zones');
      const rates: ShippingRate[] = [];
      for (const z of zones || []) {
        let methods: any[] = [];
        try {
          methods = await this.request<any[]>(api, 'GET', `shipping/zones/${z.id}/methods`);
        } catch {
          methods = [];
        }
        for (const m of methods) {
          if (m.enabled === false) continue;
          const cost = m.settings?.cost?.value ?? '0';
          rates.push({
            handle: `${z.id}:${m.instance_id}`,
            title: m.title || m.method_title || 'Shipping',
            amount: String(cost || 0),
            currencyCode: '',
          });
        }
      }
      // De-dup identical title+amount pairs across zones.
      const seen = new Set<string>();
      return rates.filter((r) => {
        const k = `${r.title}|${r.amount}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    } catch (e) {
      this.logger.warn(`Woo getShippingRates: ${(e as Error)?.message}`);
      return [];
    }
  }

  // ── Knowledge sync (RAG) ─────────────────────────────────────────────────

  async syncKnowledge(companyId: number, storeId?: number): Promise<SyncKnowledgeResult> {
    const api = await this.requireApi(companyId, storeId);
    const productItems: { sourceId: string; title: string; content: string }[] = [];
    let page = 1;
    const maxPages = 20;
    while (page <= maxPages) {
      let batch: any[] = [];
      try {
        batch = await this.request<any[]>(api, 'GET', 'products', {
          status: 'publish',
          per_page: 50,
          page,
        });
      } catch (e) {
        this.logger.warn(`Woo syncKnowledge page ${page}: ${(e as Error)?.message}`);
        break;
      }
      if (!batch || !batch.length) break;
      for (const p of batch) productItems.push(await this.buildProductChunk(api, p));
      if (batch.length < 50) break;
      page += 1;
    }

    // Policies: Woo stores keep them as WP pages; expose terms/privacy/shipping
    // via the store settings if present (best-effort, non-fatal).
    const policyItems: { sourceId: string; title: string; content: string }[] = [];

    // v2: chunks are scoped to THIS store; Woo has no policy API, so policies
    // are never replaced from here (an empty list used to wipe every store's
    // policies — Shopify's included).
    const pr = await this.rag.indexSource(companyId, 'product', productItems, api.storeId);
    const po = policyItems.length
      ? await this.rag.indexSource(companyId, 'policy', policyItems, api.storeId)
      : { embedded: false, indexed: 0 };
    return {
      products: productItems.length,
      policies: policyItems.length,
      mode: pr.embedded || po.embedded ? 'rag' : 'keyword',
    };
  }

  private async buildProductChunk(api: WooApi, p: any): Promise<{ sourceId: string; title: string; content: string }> {
    const lines: string[] = [];
    lines.push(`Product: ${p.name}`);
    const price = this.str(p.price || p.regular_price);
    if (price) lines.push(`Price: ${price}`);
    lines.push(`Availability: ${p.stock_status === 'instock' ? 'in stock' : 'out of stock'}`);
    const cats = (p.categories || []).map((c: any) => c.name).filter(Boolean).join(', ');
    if (cats) lines.push(`Categories: ${cats}`);
    const tags = (p.tags || []).map((t: any) => t.name).filter(Boolean).join(', ');
    if (tags) lines.push(`Tags: ${tags}`);
    if (p.permalink) lines.push(`Link: ${p.permalink}`);

    if (p.type === 'variable') {
      try {
        const variations = await this.request<any[]>(api, 'GET', `products/${p.id}/variations`, { per_page: 50 });
        const vlines = (variations || [])
          .map((v) => {
            const vt = (v.attributes || []).map((a: any) => a.option).filter(Boolean).join(' / ');
            const vp = this.str(v.price || v.regular_price);
            const reg = this.num(v.regular_price);
            const sale = this.num(v.sale_price);
            const disc = reg && sale && reg > sale ? ` after ${Math.round(((reg - sale) / reg) * 100)}% discount (original price ${reg})` : '';
            return `${vt || 'Variant'}${v.sku ? ` [${v.sku}]` : ''} = ${vp}${disc}`;
          })
          .filter(Boolean);
        if (vlines.length) lines.push(`Variants: ${vlines.join('; ')}`);
      } catch {
        /* non-fatal */
      }
    }
    const desc = this.stripHtml(p.description || p.short_description || '');
    if (desc) lines.push(`Description: ${desc.slice(0, RAG_DESC_CHARS)}`);

    return { sourceId: `woo-product-${p.id}`, title: p.name || `Product ${p.id}`, content: lines.join('\n') };
  }

  // ── Webhooks ───────────────────────────────────────────────────────────────

  verifyWebhook(rawBody: Buffer | string, signature: string, secret: string): boolean {
    if (!signature || !secret) return false;
    const buf = typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody;
    const expected = crypto.createHmac('sha256', secret).update(buf).digest('base64');
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  parseWebhook(topic: string, body: unknown): NormalizedOrderEvent | null {
    const o = body as any;
    if (!o || (o.id === undefined && o.number === undefined)) return null;
    const t = (topic || '').toLowerCase();
    let type: NormalizedOrderEvent['type'] = 'updated';
    if (t.includes('created')) type = 'created';
    else if (t.includes('deleted') || o.status === 'cancelled') type = 'cancelled';
    else if (o.status === 'completed') type = 'fulfilled';
    return { type, nativeId: String(o.id), raw: body };
  }

  // ── helpers ──────────────────────────────────────────────────────────────

  private num(v: unknown): number | null {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  private str(v: unknown): string {
    const n = this.num(v);
    return n === null ? '' : String(n);
  }
  private stripHtml(html: string): string {
    return (html || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();
  }
}
