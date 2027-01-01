import { priceWooLines, unpricedLines } from '../commerce/woo-order';
import {
  ForbiddenException,
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { Access } from '../../../common/auth/access';
import { AuthGuard } from '@nestjs/passport';
import { PrismaService } from '../../../prisma/prisma.service';
import { ShopifyService, type OrderItemChanges } from './shopify.service';
import { ShopifyOrderSyncService } from './shopify-order-sync.service';
import { WooCommerceService } from '../commerce/woocommerce.service';
import { CommerceResolverService } from '../commerce/commerce-provider.resolver';
import { TenantGuard } from '../../../common/guards/tenant.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { INBOX_ROLES, isPrivileged } from '../../../common/auth/roles';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { editDiscountPct, manualDiscountPct } from './discount-limit';
import { Can } from '../../../common/decorators/can.decorator';
import { OrderAuditService } from '../../../common/services/order-audit.service';
import { RateLimit, RateLimitGuard } from '../../../common/guards/rate-limit.guard';

/** Order WRITE routes: order roles without finance (finance reads only). */
const ORDER_WRITERS = [...INBOX_ROLES, 'fulfillment'] as const;
import {
  CreateShopifyOrderDto,
  CreateCustomerDto,
  ShippingRatesDto,
  UpdateOrderAddressDto,
  ArchiveOrdersDto,
} from './dto/create-order.dto';

/**
 * Agent-driven Shopify order creation from the inbox (chat popup). Under the
 * global /api prefix (unlike the root ShopifyController which is excluded so
 * OAuth/webhook URLs stay fixed). Tenant-scoped via the company's own Admin
 * API token stored in Settings → Shopify.
 */
/** Body for edit-items / edit-preview. `discountAmount` is the ABSOLUTE target
 *  discount for a line (per-line + share of any whole-order discount, computed
 *  client-side). `shipping`: omitted = leave; null = no charge; {..} = set it. */
type EditItemsBody = OrderItemChanges & { orderGid: string };

@Controller('shopify')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard)
// Default for routes without their own @Roles: the order roles. Content,
// PR, HR, uploaders and packers used to reach create-order, notes, tags,
// customers and abandoned checkouts directly.
@Roles(...INBOX_ROLES, 'fulfillment', 'finance')
export class ShopifyOrdersController {
  constructor(
    private readonly shopifyService: ShopifyService,
    private readonly orderSync: ShopifyOrderSyncService,
    private readonly commerce: CommerceResolverService,
    private readonly woo: WooCommerceService,
    private readonly prisma: PrismaService,
    private readonly audit: OrderAuditService,
  ) {}

  /**
   * One-time (re-runnable) import of the store's open orders into the local
   * mirror. Background job — paging full order history exceeds the HTTP budget.
   * Owner/admin only.
   */
  @Post('import-orders')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  importOrders(
    @CurrentUser() user: { companyId: number },
    @Body() body?: { storeId?: number },
  ) {
    // Multi-Store: a storeId imports that one store; omitting it imports EVERY
    // connected store.
    return this.orderSync.requestImport(user.companyId, this.intOrUndef(body?.storeId));
  }

  /**
   * Batch-resolve ProductVariant gids → CDN-resized product image URLs for the
   * Orders queue's item-popover thumbnails. Best-effort (empty map on any error /
   * missing token); needs the Admin token's read_products scope. Any authenticated
   * tenant member (the inbox/queue uses it) — no @Roles.
   */
  @Post('variant-images')
  async variantImages(
    @CurrentUser() user: { companyId: number },
    @Body() body: { variantIds?: string[] },
  ): Promise<Record<string, string>> {
    const map = await this.shopifyService.getVariantImages(
      user.companyId,
      Array.isArray(body?.variantIds) ? body.variantIds : [],
    );
    return Object.fromEntries(map);
  }

  /** Reconcile the mirror's open orders vs Shopify (fixes manual archives/cancels
   *  done directly in Shopify that no webhook told us about). */
  @Post('orders/reconcile')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  reconcileOrders(
    @CurrentUser() user: { companyId: number },
    @Body() body?: { storeId?: number },
  ) {
    // Multi-Store: a storeId reconciles that one store; omitting it reconciles
    // EVERY connected store.
    return this.orderSync.requestReconcile(user.companyId, this.intOrUndef(body?.storeId));
  }

  /** Agent-safe store list for the create-order picker (no credentials). */
  @Get('stores')
  @Roles(...INBOX_ROLES, 'fulfillment', 'finance', 'marketer') // marketer: Growth's store filter
  listStores(@CurrentUser() user: { companyId: number }) {
    return this.shopifyService.listStoresBrief(user.companyId);
  }

  /** The tenant's fixed order store (null = agents choose). Agent-readable so
   *  the create-order modal can lock the picker. */
  @Get('order-store')
  getFixedOrderStore(@CurrentUser() user: { companyId: number }) {
    return this.shopifyService.getFixedOrderStore(user.companyId);
  }

  // PR roles pick the products of a PR package (send-package modal) — read-only
  // catalogue search, so they get it on top of the class roles.
  @Get('products')
  @UseGuards(RolesGuard)
  @Roles(...INBOX_ROLES, 'fulfillment', 'finance', 'creative_executive', 'social_media_executive', 'pr_manager')
  async searchProducts(
    @CurrentUser() user: { companyId: number },
    @Query('query') query?: string,
    // all=1 → include draft/unlisted products (manual item editor / create-order
    // modal only). Omitted → strict ACTIVE+listed (used everywhere else).
    @Query('all') all?: string,
    @Query('storeId') storeId?: string,
  ) {
    const sid = this.intOrUndef(storeId);
    const provider = await this.commerce.forStore(user.companyId, sid);
    return provider.searchProducts(
      user.companyId,
      query ?? '',
      all === '1' || all === 'true',
      sid,
    );
  }

  @Post('shipping-rates')
  async shippingRates(
    @CurrentUser() user: { companyId: number },
    @Body() dto: ShippingRatesDto,
  ) {
    const provider = await this.commerce.forStore(user.companyId, dto.storeId);
    return provider.getShippingRates(user.companyId, dto, dto.storeId);
  }

  /** Authoritative Shopify totals for the current cart + manual discounts +
   *  shipping, so the order form shows exactly what the created order will be. */
  @Post('order-calculate')
  async calculateOrder(
    @CurrentUser() user: { companyId: number },
    @Body() dto: CreateShopifyOrderDto,
  ) {
    // Woo has no server-side draft calculator — compute a local total from the
    // cart + manual discounts + shipping (same shape the Shopify path returns).
    const kind = await this.commerce.kindForStore(user.companyId, dto.storeId);
    if (kind === 'woocommerce') return this.wooCalculate(user.companyId, dto);
    return this.shopifyService.calculateOrder(user.companyId, dto, dto.storeId);
  }

  /** The store's active discounts (for the order-form picker). Shopify-only
   *  (Woo coupons aren't surfaced in the picker) — [] for a Woo store. */
  @Get('discounts')
  async listDiscounts(
    @CurrentUser() user: { companyId: number },
    @Query('storeId') storeId?: string,
  ) {
    const sid = this.intOrUndef(storeId);
    const kind = await this.commerce.kindForStore(user.companyId, sid);
    if (kind === 'woocommerce') return [];
    return this.shopifyService.listStoreDiscounts(user.companyId, sid);
  }

  /** Validate a typed discount code against the store (Shopify-only). */
  @Get('discounts/lookup')
  async lookupDiscount(
    @CurrentUser() user: { companyId: number },
    @Query('code') code?: string,
    @Query('storeId') storeId?: string,
  ) {
    const sid = this.intOrUndef(storeId);
    const kind = await this.commerce.kindForStore(user.companyId, sid);
    if (kind === 'woocommerce') {
      throw new BadRequestException('Discount-code lookup is not supported for WooCommerce stores.');
    }
    return this.shopifyService.lookupStoreDiscount(user.companyId, code ?? '');
  }

  @Get('customers')
  async searchCustomer(
    @CurrentUser() user: { companyId: number },
    @Query('phone') phone?: string,
    @Query('email') email?: string,
    @Query('storeId') storeId?: string,
  ) {
    const sid = this.intOrUndef(storeId);
    const provider = await this.commerce.forStore(user.companyId, sid);
    return provider.searchCustomer(user.companyId, { phone, email }, sid);
  }

  /** Current Shopify tags for the customer matching a phone/email (drawer sync). */
  @Get('customers/tags')
  async customerTags(
    @CurrentUser() user: { companyId: number },
    @Query('phone') phone?: string,
    @Query('email') email?: string,
    @Query('storeId') storeId?: string,
  ) {
    const sid = this.intOrUndef(storeId);
    const res = await this.shopifyService.getCustomerTags(user.companyId, { phone, email }, sid);
    return res ?? { customerId: null, tags: [] };
  }

  /** Set the Shopify customer's tags to exactly `tags` (adds new, removes dropped). */
  @Post('customers/tags')
  async setCustomerTags(
    @CurrentUser() user: { companyId: number },
    @Body()
    body: { phone?: string; email?: string; tags?: string[]; storeId?: number },
  ) {
    const sid = this.intOrUndef(body?.storeId != null ? String(body.storeId) : undefined);
    await this.shopifyService.syncCustomerTags(
      user.companyId,
      { phone: body?.phone, email: body?.email },
      Array.isArray(body?.tags) ? body.tags : [],
      sid,
    );
    // Return the now-current set (confirms the write).
    const res = await this.shopifyService.getCustomerTags(
      user.companyId,
      { phone: body?.phone, email: body?.email },
      sid,
    );
    return res ?? { customerId: null, tags: [] };
  }

  @Post('customers')
  async createCustomer(
    @CurrentUser() user: { companyId: number },
    @Body() dto: CreateCustomerDto,
  ) {
    const provider = await this.commerce.forStore(user.companyId, dto.storeId);
    return provider.createCustomer(user.companyId, dto, dto.storeId);
  }

  @Post('orders')
  async createOrder(
    @CurrentUser() user: { companyId: number; userId: number; access?: Access },
    @Body() dto: CreateShopifyOrderDto,
  ) {
    // Roles & access v2: the role's discount limit (abandoned-cart price locks
    // are the store's own price, not an agent discount).
    const max = user.access?.settings.discountMax;
    if (max != null) {
      const ids = (dto.lineItems ?? []).map((li) => li.variantId ?? '');
      const isWoo = (await this.commerce.kindForStore(user.companyId, dto.storeId)) === 'woocommerce';
      const prices = isWoo
        ? await this.woo.variantPrices(user.companyId, dto.storeId, ids)
        : await this.shopifyService.liveVariantPrices(user.companyId, dto.storeId, ids);
      const pct = manualDiscountPct(dto, prices);
      if (pct > max + 0.01) {
        throw new ForbiddenException({ message: `Your role allows discounts up to ${max}%. This order has ${Math.round(pct)}%. Ask an admin for a bigger one.`, code: 'DISCOUNT_LIMIT' });
      }
    }
    const provider = await this.commerce.forStore(user.companyId, dto.storeId);
    return provider.createOrder(user.companyId, dto, user.userId);
  }

  /** Local cart calculator for providers without a server-side draft calc (Woo). */
  private async wooCalculate(companyId: number, dto: CreateShopifyOrderDto) {
    const items = dto.lineItems || [];
    const prices = await this.woo.variantPrices(companyId, dto.storeId, items.map((li) => li.variantId ?? ''));
    // No total is better than a wrong one: the form falls back to its own maths.
    if (unpricedLines(items, prices).length) {
      throw new BadRequestException('Could not read a product price from WooCommerce.');
    }
    const r = priceWooLines(items, prices, dto.orderDiscount);
    const shipping = dto.shippingLine?.price ?? 0;
    return {
      subtotal: r.subtotal,
      discount: r.discount,
      shipping,
      tax: 0,
      total: r.net + shipping,
      currency: null,
      lineItems: r.lines.map(({ title, quantity, original, discounted }) => ({ title, quantity, original, discounted })),
    };
  }

  private intOrUndef(v?: string | number): number | undefined {
    const n = v != null && v !== '' ? parseInt(String(v), 10) : NaN;
    return Number.isFinite(n) ? n : undefined;
  }

  /** Edit an order's shipping address (writes to Shopify + the local mirror). */
  @Post('orders/update-address')
  @Roles(...ORDER_WRITERS)
  @Can('orders.confirm')
  updateOrderAddress(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() dto: UpdateOrderAddressDto,
  ) {
    return this.shopifyService.updateOrderAddress(user.companyId, dto, user.userId);
  }

  /**
   * Manually mark an order confirmed (for orders with no WhatsApp / that never
   * answered the confirmation template). Sets the mirror override + applies the
   * confirm tag in Shopify. Any agent may confirm.
   */
  @Post('orders/mark-confirmed')
  @Roles(...ORDER_WRITERS)
  @Can('orders.confirm')
  markOrderConfirmed(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() body: { orderGid: string },
  ) {
    return this.shopifyService.markOrderConfirmed(user.companyId, body.orderGid, user.userId);
  }

  /** Log that the agent contacted this order's customer (a call / follow-up that
   *  isn't a WhatsApp message) — counts toward the Agent Performance report. */
  @Post('orders/log-contact')
  logContact(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() body: { orderGid?: string; orderName?: string; contactId?: number },
  ) {
    return this.shopifyService.logContact(user.companyId, user.userId, {
      orderGid: body?.orderGid,
      orderName: body?.orderName,
      contactId: body?.contactId,
    });
  }

  /**
   * Mark an order "no response" — the agent called an Awaiting / No-WhatsApp
   * customer who didn't answer. Applies the "❌ NO RESPONSE" Shopify tag and the
   * CodesApp badge. Any agent may do this (mirrors mark-confirmed).
   */
  @Post('orders/mark-no-response')
  @Roles(...ORDER_WRITERS)
  @Can('orders.confirm')
  async markOrderNoResponse(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() body: { orderGid: string },
  ) {
    const res = await this.shopifyService.markOrderNoResponse(user.companyId, body.orderGid);
    this.audit.log(user.companyId, user.userId, 'no_response', { gid: body.orderGid });
    return res;
  }

  /**
   * Manually (re)send the configured confirmation template. With no `phone`,
   * sends to the order's own number. With `phone` (the "Send to another number"
   * action on No-WhatsApp orders), sends to that number instead — the order's
   * stored phone/address are left unchanged.
   */
  @Post('orders/resend-confirmation')
  @Roles(...ORDER_WRITERS)
  @Can('orders.confirm')
  @UseGuards(RateLimitGuard)
  @RateLimit('resend-confirmation', 120, 600)
  async resendConfirmation(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() body: { orderGid: string; phone?: string },
  ) {
    // A cancelled / archived order must not get a fresh "please confirm".
    const o = await this.prisma.shopifyOrder.findUnique({
      where: {
        company_id_shopify_order_gid: { company_id: user.companyId, shopify_order_gid: body?.orderGid ?? '' },
      },
      select: { cancelled_at: true, archived_at: true },
    });
    if (o?.cancelled_at) throw new BadRequestException('This order is cancelled — no confirmation sent.');
    if (o?.archived_at) throw new BadRequestException('This order is archived — no confirmation sent.');
    const res = await this.shopifyService.resendConfirmation(
      user.companyId,
      body.orderGid,
      body.phone,
    );
    this.audit.log(user.companyId, user.userId, 'confirmation_resent', { gid: body.orderGid }, body.phone ? { toOtherNumber: true } : {});
    return res;
  }

  /** Current line items of an order, for the in-app item editor. */
  @Get('orders/editable')
  async orderEditable(
    @CurrentUser() user: { companyId: number },
    @Query('orderGid') orderGid: string,
  ) {
    // + the order's storeId, so the item editor searches THAT store's
    // catalogue (it used to search the primary store for every order).
    const [res, storeId] = await Promise.all([
      this.shopifyService.getOrderEditableItems(user.companyId, orderGid),
      this.shopifyService.orderStoreId(user.companyId, orderGid),
    ]);
    return { ...res, storeId };
  }

  /** Edit an order's items (qty/remove/add + a per-line discount set to an
   *  absolute target on existing AND added lines) and commit the change to
   *  Shopify. Lines are matched by their original line-item id (exact), so the
   *  edit never lands on the wrong line. Blocked once a shipment is booked. */
  @Post('orders/edit-items')
  @Roles(...ORDER_WRITERS)
  async editOrderItems(
    @CurrentUser() user: { companyId: number; userId: number; access?: Access },
    @Body() body: EditItemsBody,
  ) {
    // The role's discount limit applies to edits too (an agent could create a
    // compliant order, then edit the discount up).
    const max = user.access?.settings.discountMax;
    if (max != null) {
      // A part of a bundle costs less than in the shop: that is the bundle's
      // price, not a discount this person gave.
      const inBundle = await this.shopifyService.bundleLinePrices(user.companyId, body.orderGid).catch(() => null);
      const lines = [
        ...(body?.updates ?? []).map((u) => {
          const b = u.lineItemId ? inBundle?.get(u.lineItemId) : undefined;
          return b && u.discountAmount != null
            ? { ...u, unitPrice: b.net, discountAmount: Math.max(0, u.discountAmount - (b.price - b.net) * u.quantity) }
            : u;
        }),
        ...(body?.adds ?? []),
      ];
      const storeId = await this.shopifyService.orderStoreId(user.companyId, body.orderGid).catch(() => null);
      const ids = lines.map((l) => l.variantId ?? '');
      const prices = body.orderGid?.startsWith('woo://')
        ? await this.woo.variantPrices(user.companyId, storeId ?? undefined, ids)
        : await this.shopifyService.liveVariantPrices(user.companyId, storeId, ids);
      const pct = editDiscountPct(lines, prices);
      if (pct > max + 0.01) {
        throw new ForbiddenException({ message: `Your role allows discounts up to ${max}%. This edit has ${Math.round(pct)}%. Ask an admin for a bigger one.`, code: 'DISCOUNT_LIMIT' });
      }
    }
    const res = await this.shopifyService.editOrderItems(user.companyId, body.orderGid, {
      updates: body?.updates,
      adds: body?.adds,
      shipping: body?.shipping,
    });
    this.audit.log(user.companyId, user.userId, 'items_edited', { gid: body.orderGid }, {
      changed: (body?.updates?.length ?? 0),
      added: (body?.adds?.length ?? 0),
    });
    return res;
  }

  /** What is inside each bundle variant (item editor: search hits + added bundles). */
  @Post('bundle-parts')
  bundleParts(
    @CurrentUser() user: { companyId: number },
    @Body() body: { variantIds?: string[]; storeId?: number },
  ) {
    return this.shopifyService.bundleParts(
      user.companyId,
      Array.isArray(body?.variantIds) ? body.variantIds.filter((v) => typeof v === 'string') : [],
      this.intOrUndef(body?.storeId),
    );
  }

  /** Live authoritative total for an in-progress items edit — stages it against
   *  Shopify (no commit) and returns what the order would become + warnings. */
  @Post('orders/edit-preview')
  previewOrderItemsEdit(
    @CurrentUser() user: { companyId: number },
    @Body() body: EditItemsBody,
  ) {
    return this.shopifyService.previewOrderItemsEdit(user.companyId, body.orderGid, {
      updates: body?.updates,
      adds: body?.adds,
      shipping: body?.shipping,
    });
  }

  /** Archive (or unarchive) orders in Shopify + mirror the state locally. */
  @Post('orders/archive')
  @Roles(...ORDER_WRITERS)
  async archiveOrders(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() dto: ArchiveOrdersDto,
  ) {
    const res = await this.shopifyService.archiveOrders(
      user.companyId,
      dto.orderGids,
      dto.archive !== false,
    );
    this.audit.logMany(user.companyId, user.userId, dto.archive !== false ? 'archived' : 'unarchived', dto.orderGids ?? []);
    return res;
  }

  /**
   * Abandoned-checkout dashboard — pending checkouts whose customer has NOT
   * ordered today (the "ordered today" ones are filtered out server-side).
   */
  @Get('abandoned-checkouts')
  listAbandonedCheckouts(
    @CurrentUser() user: { companyId: number },
    @Query('search') search?: string,
    @Query('store') store?: string,
  ) {
    return this.shopifyService.listAbandonedCheckouts(user.companyId, {
      search: search?.slice(0, 100),
      store: this.intOrUndef(store),
    });
  }

  /** Abandoned-cart KPIs for the dashboard tile (carts, value at risk, recovery). */
  @Get('abandoned-stats')
  abandonedStats(@CurrentUser() user: { companyId: number }) {
    return this.shopifyService.abandonedStats(user.companyId);
  }

  /** Dismiss an abandoned checkout (agent created an order for it). */
  @Post('abandoned-checkouts/:id/dismiss')
  dismissAbandonedCheckout(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.shopifyService.dismissAbandonedCheckout(user.companyId, id);
  }

  /**
   * Manually WhatsApp the configured abandoned-cart template to one cart.
   * Any agent may send (it's a normal outreach action); the template itself is
   * chosen by owner/admin in Settings → Shopify.
   */
  @Post('abandoned-checkouts/:id/send-message')
  sendAbandonedMessage(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.shopifyService.sendAbandonedMessage(user.companyId, id);
  }

  /** Assign (or clear, userId=null) the agent responsible for a cart. */
  @Post('abandoned-checkouts/:id/assign')
  assignAbandonedCheckout(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { userId?: number | null },
  ) {
    return this.shopifyService.assignAbandonedCheckout(
      user.companyId,
      id,
      body?.userId ?? null,
    );
  }

  /**
   * Set the agent disposition (Contacted / Not interested) on one or many carts.
   * body: { ids: number[], outcome: 'contacted'|'not_interested'|'no_response'|null }
   * outcome null returns the cart(s) to the New lane.
   */
  @Post('abandoned-checkouts/outcome')
  setAbandonedOutcome(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body()
    body: {
      ids?: number[];
      outcome?: 'contacted' | 'not_interested' | 'no_response' | null;
    },
  ) {
    const outcome =
      body?.outcome === 'contacted' ||
      body?.outcome === 'not_interested' ||
      body?.outcome === 'no_response'
        ? body.outcome
        : null;
    return this.shopifyService.setAbandonedOutcome(
      user.companyId,
      Array.isArray(body?.ids) ? body.ids : [],
      outcome,
      user.userId,
    );
  }

  /**
   * Orders dashboard — app-created orders with attribution + Shopify-hydrated
   * detail. scope=agent (created by an agent) | ad (from a Meta ad/post).
   * Optional from/to ISO dates (default: last 30 days).
   */
  @Get('orders/list')
  @UseGuards(RolesGuard)
  @Roles(...INBOX_ROLES)
  listCreatedOrders(
    @CurrentUser() user: { companyId: number; userId: number; role: string },
    @Query('scope') scope?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('search') search?: string,
  ) {
    const parse = (v: string | undefined, fallback: Date) => {
      const d = v ? new Date(v) : null;
      return d && !Number.isNaN(d.getTime()) ? d : fallback;
    };
    const int = (v: string | undefined) => {
      const nnum = v ? parseInt(v, 10) : NaN;
      return Number.isFinite(nnum) ? nnum : undefined;
    };
    const now = new Date();
    const defFrom = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    return this.shopifyService.listCreatedOrders(user.companyId, {
      scope: scope === 'ad' ? 'ad' : 'agent',
      from: parse(from, defFrom),
      to: parse(to, now),
      page: int(page),
      pageSize: int(pageSize),
      search: search ?? undefined,
      // Agents only ever see the orders they created themselves.
      onlyUserId: isPrivileged(user.role) ? undefined : user.userId,
    });
  }

  /**
   * The native order-detail view (drawer + /orders/[no] page). `detail` is the
   * instant mirror assembly; `detail/live` hydrates transactions/refunds/timeline
   * from Shopify. Key on either `gid` or `number`.
   */
  @Get('orders/detail')
  async getOrderDetail(
    @CurrentUser() user: { companyId: number },
    @Query('gid') gid?: string,
    @Query('number') number?: string,
    @Query('store') store?: string,
  ) {
    const storeId = Number(store) > 0 ? Math.trunc(Number(store)) : undefined;
    const detail = await this.shopifyService.getOrderDetail(user.companyId, { gid, number, store: storeId });
    // Who did what to this order (cancel booking, mark paid, tags, archive…).
    const teamActions = detail?.order?.orderGid
      ? await this.audit.forOrderGid(user.companyId, detail.order.orderGid).catch(() => [])
      : [];
    return { ...detail, teamActions };
  }

  @Get('orders/detail/live')
  getOrderLiveDetail(
    @CurrentUser() user: { companyId: number },
    @Query('gid') gid?: string,
    @Query('number') number?: string,
  ) {
    return this.shopifyService.getOrderLiveDetail(user.companyId, { gid, number });
  }

  /** Teammates for the order-detail assign dropdown. */
  @Get('orders/assignable-users')
  assignableUsers(@CurrentUser() user: { companyId: number }) {
    return this.shopifyService.listAssignableUsers(user.companyId);
  }

  /** Set/clear an order's assigned agent (CodesApp-owned). */
  @Post('orders/assign')
  assignOrder(
    @CurrentUser() user: { companyId: number },
    @Body() body: { orderGid?: string; userId?: number | null },
  ) {
    if (!body?.orderGid) throw new BadRequestException('orderGid is required.');
    return this.shopifyService.assignOrder(
      user.companyId,
      body.orderGid,
      body.userId ?? null,
    );
  }

  /** Save an order's internal note (CodesApp-only, never synced to Shopify). */
  @Post('orders/internal-note')
  updateInternalNote(
    @CurrentUser() user: { companyId: number },
    @Body() body: { orderGid?: string; note?: string },
  ) {
    if (!body?.orderGid) throw new BadRequestException('orderGid is required.');
    return this.shopifyService.updateInternalNote(
      user.companyId,
      body.orderGid,
      body?.note ?? '',
    );
  }

  /**
   * Record / change / clear the advance (partial payment) on an order before it
   * is booked. CodesApp keeps it (Shopify records it only on Plus); the courier
   * then collects total - advance. amount 0/null clears it.
   */
  @Post('orders/advance')
  @Roles(...ORDER_WRITERS)
  async setOrderAdvance(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() body: { orderGid?: string; amount?: number | null },
  ) {
    if (!body?.orderGid) throw new BadRequestException('orderGid is required.');
    const amount = body.amount == null || body.amount === ('' as unknown) ? null : Number(body.amount);
    const res = await this.shopifyService.setOrderAdvance(user.companyId, body.orderGid, amount);
    this.audit.log(user.companyId, user.userId, 'advance_set', { gid: body.orderGid }, {
      amount: res.advanceAmount,
      previous: res.previous,
      cod: res.codToCollect,
    });
    return res;
  }

  /** Add / remove manual tags on the Shopify order (leaves other tags intact). */
  @Post('orders/tags')
  @Roles(...ORDER_WRITERS)
  async setOrderTags(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() body: { orderGid?: string; add?: string[]; remove?: string[] },
  ) {
    if (!body?.orderGid) throw new BadRequestException('orderGid is required.');
    const add = Array.isArray(body?.add) ? body.add : [];
    const remove = Array.isArray(body?.remove) ? body.remove : [];
    const res = await this.shopifyService.setOrderTags(user.companyId, body.orderGid, add, remove);
    this.audit.log(user.companyId, user.userId, 'tags_changed', { gid: body.orderGid }, {
      added: add.slice(0, 20),
      removed: remove.slice(0, 20),
    });
    return res;
  }

  /**
   * Track-order lookup for the composer's "+" menu — any agent can look up any
   * order number in the tenant's store (tenant-wide, not scoped to the current
   * chat's contact; consistent with product search/customer search above).
   */
  @Get('order-status')
  async getOrderStatus(
    @CurrentUser() user: { companyId: number },
    @Query('orderNumber') orderNumber: string,
  ) {
    const provider = await this.commerce.forStore(user.companyId);
    return provider.getOrderStatus(user.companyId, orderNumber ?? '');
  }

  /** A contact's orders from the local mirror — inbox contact panel + header chip. */
  @Get('orders/by-contact')
  // Inbox, order drawer (fulfillment) and finance lookups only — not every
  // locked role (a videographer could pull any customer's orders by phone).
  @UseGuards(RolesGuard)
  @Roles(...INBOX_ROLES, 'fulfillment', 'finance')
  ordersByContact(
    @CurrentUser() user: { companyId: number },
    @Query('phone') phone?: string,
  ) {
    return this.shopifyService.listContactOrders(user.companyId, phone ?? '');
  }

  /**
   * Sync the store's products into the tenant's AI knowledge base. Owner/admin
   * only (writes KB + hits the Shopify Admin API).
   */
  @Post('sync-knowledge')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  async syncKnowledge(
    @CurrentUser() user: { companyId: number },
    @Query('storeId') storeIdRaw?: string,
    @Query('all') all?: string,
  ) {
    // Runs in the background (job queue) — a full catalogue sync (fetch +
    // embeddings + inserts) exceeds the platform's HTTP request timeout.
    // v2: per store (?storeId=) or every active store (?all=1); each store's
    // chunks are scoped to it, so syncing one never wipes another.
    const storeId = storeIdRaw ? Number(storeIdRaw) : undefined;
    if (all === '1' || all === 'true') {
      const stores = await this.prisma.shopifyStore.findMany({
        where: { company_id: user.companyId, status: 'active' },
        select: { id: true, provider: true },
      });
      const started: number[] = [];
      for (const st of stores) {
        try {
          if (st.provider === 'woocommerce') await this.woo.requestKnowledgeSync(user.companyId, st.id);
          else await this.shopifyService.requestKnowledgeSync(user.companyId, st.id);
          started.push(st.id);
        } catch {
          /* skip a disconnected store */
        }
      }
      if (!stores.length) return this.shopifyService.requestKnowledgeSync(user.companyId);
      return { started: started.length > 0, stores: started };
    }
    const kind = await this.commerce.kindForStore(user.companyId, storeId);
    if (kind === 'woocommerce') return this.woo.requestKnowledgeSync(user.companyId, storeId);
    return this.shopifyService.requestKnowledgeSync(user.companyId, storeId);
  }

  /** Indexed-knowledge status for the tenant (counts + last sync time). */
  @Get('knowledge-status')
  knowledgeStatus(@CurrentUser() user: { companyId: number }) {
    return this.shopifyService.knowledgeStatus(user.companyId);
  }

  /**
   * One-time backfill: tag every existing prepaid (paid) order confirmed in
   * Shopify that CodesApp already treats as confirmed but never tagged. Runs in
   * the background (paced, re-enqueuing). Owner/admin only. Safe to re-run
   * (idempotent — already-tagged orders are skipped).
   */
  @Post('backfill-prepaid-tags')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  backfillPrepaidTags(@CurrentUser() user: { companyId: number }) {
    return this.shopifyService.requestBackfillPrepaidTags(user.companyId);
  }

  /**
   * Backfill order origin (abandoned-cart vs inbox) from the Shopify
   * "Abandoned Checkout" tag so historical recovery counts are correct.
   * Owner/admin only. Background job.
   */
  @Post('sync-order-sources')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  syncOrderSources(@CurrentUser() user: { companyId: number }) {
    return this.shopifyService.requestOrderSourceSync(user.companyId);
  }

  /**
   * Which Admin API scopes the store token holds. Diagnoses orders created
   * without a linked Shopify customer (needs read_customers + write_customers).
   */
  @Get('scopes')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  checkScopes(@CurrentUser() user: { companyId: number }) {
    return this.shopifyService.checkScopes(user.companyId);
  }
}
