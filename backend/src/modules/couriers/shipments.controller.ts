import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '@nestjs/passport';
import { CourierType, ShipmentStatus } from '@prisma/client';
import { COURIER_TYPES, CourierRegistryService } from './courier-registry.service';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ShipmentService, QueueStatus, QueueSort } from './shipment.service';
import { ShipmentTrackingService } from './shipment-tracking.service';
import { CourierStatusSyncService } from './courier-status-sync.service';
import { CourierOpsService } from './courier-ops.service';
import { CityMappingService } from './city-mapping.service';
import { LoadsheetService } from './loadsheet.service';
import { CourierInvoiceService } from './invoices/courier-invoice.service';
import { ReplacementShipmentService } from './replacement-shipment.service';
import { ReturnsSheetService } from './returns-sheet.service';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Can } from '../../common/decorators/can.decorator';
import { OrderAuditService } from '../../common/services/order-audit.service';
import { Roles } from '../../common/decorators/roles.decorator';
import { INBOX_ROLES } from '../../common/auth/roles';

/** Order operations (book, dispatch, returns): never finance (a money role). */
const ORDER_OPS = [...INBOX_ROLES, 'fulfillment'] as const;
import {
  BookShipmentDto,
  ManualFulfillDto,
  MarkOrderPaidDto,
  BulkBookDto,
  GenerateLoadsheetDto,
} from './dto/courier.dto';
import { CreateReplacementDto } from './dto/create-replacement.dto';
import { ModuleGuard } from '../../common/guards/module.guard';
import { RequireModule } from '../../common/decorators/require-module.decorator';

// Valid Orders-board filters: order-state slices + any shipment status.
const QUEUE_STATUSES: readonly QueueStatus[] = [
  'unfulfilled',
  'fulfilled',
  'all',
  'archived',
  // Workload lanes (grouped shipment statuses — see LANE_STATUS_GROUPS).
  'in_flight',
  'needs_attention',
  'booked',
  'in_transit',
  'out_for_delivery',
  'picked_up',
  'ready_for_pickup',
  'delivered',
  'attempted',
  'failed',
  'address_issue',
  'returned',
  'cancelled',
  // Virtual sub-bucket of attempted (awaiting shipper advice) — its own tab.
  'shipper_advice',
];
const asQueueStatus = (s?: string): QueueStatus | undefined =>
  s && (QUEUE_STATUSES as readonly string[]).includes(s)
    ? (s as QueueStatus)
    : undefined;

const QUEUE_SORTS: readonly QueueSort[] = ['oldest', 'newest', 'value'];
const asQueueSort = (v?: string): QueueSort | undefined =>
  v && (QUEUE_SORTS as readonly string[]).includes(v)
    ? (v as QueueSort)
    : undefined;

// Use the ONE canonical courier list (courier-registry.service) — a local copy here
// silently went stale when M&P was added and rejected valid uploads ("Pick a courier").
const asCourierType = (c?: string): CourierType | undefined =>
  c && (COURIER_TYPES as readonly string[]).includes(c as CourierType) ? (c as CourierType) : undefined;

// Parse an ISO date query param → Date, or undefined if absent/invalid.
const asDate = (v?: string): Date | undefined => {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

// Parse an optional RTO "received on" date (the day the parcels physically came
// back). The UI sends a plain YYYY-MM-DD; we anchor it to NOON UTC so that for
// Pakistan (UTC+5, where every courier operates) it stays on the chosen calendar
// day once the returns-received history re-applies the tenant tz. A blank/invalid
// value → undefined, which keeps the existing "now" behaviour. Never accepts a
// future day.
const parseReturnDate = (v?: string): Date | undefined => {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(`${v}T12:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.getTime() > Date.now() ? undefined : d;
};

// Multi-Store: parse the "store" filter query param → a positive store id, or
// undefined (= all stores).
const asStore = (v?: string): number | undefined => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : undefined;
};

@Controller('shipments')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
// Default for every route without its own @Roles: the order-board roles.
// Locked roles (member, HR, content, PR…) used to reach cancel-booking,
// bulk-receive, loadsheets etc. directly. Pack routes keep their own list.
@Roles(...INBOX_ROLES, 'fulfillment', 'finance')
export class ShipmentsController {
  constructor(
    private readonly shipments: ShipmentService,
    private readonly tracking: ShipmentTrackingService,
    private readonly statusSync: CourierStatusSyncService,
    private readonly ops: CourierOpsService,
    private readonly loadsheets: LoadsheetService,
    private readonly cityMapping: CityMappingService,
    private readonly courierInvoices: CourierInvoiceService,
    private readonly replacements: ReplacementShipmentService,
    private readonly audit: OrderAuditService,
    private readonly returnsSheetService: ReturnsSheetService,
    private readonly registry: CourierRegistryService,
  ) {}

  /**
   * Ticket-driven replacement shipments. Pre-fill + courier options for a
   * ticket's replacement form (destination from the order mirror, active
   * couriers with city serviceability, and any replacements already booked).
   */
  // Ticket staff only (was open to every role — member / finance / HR could
  // read the customer's address and book a parcel). Agents are further held to
  // the ticket pool rule inside the service; the tickets module is checked there.
  @Get('replacement/context/:ticketId')
  @UseGuards(RolesGuard)
  @Roles(...INBOX_ROLES, 'fulfillment')
  replacementContext(
    @CurrentUser() user: { companyId: number; userId: number; role: string },
    @Param('ticketId', ParseIntPipe) ticketId: number,
  ) {
    return this.replacements.context(user.companyId, ticketId, user);
  }

  /** The Dispatch → Replacements board: every replacement parcel for the tenant. */
  @Get('replacements')
  @UseGuards(RolesGuard)
  @Roles(...INBOX_ROLES, 'fulfillment', 'finance')
  listReplacements(@CurrentUser() user: { companyId: number }) {
    return this.replacements.listAll(user.companyId);
  }

  /** Book a replacement parcel (PostEx/Trax/…) for a ticket. Multipart so a Trax
   *  replacement can carry the optional photo of the item being taken back. */
  @Post('replacement')
  @RequireModule('couriers')
  @UseGuards(RolesGuard)
  @Roles(...INBOX_ROLES, 'fulfillment')
  @UseInterceptors(
    FileInterceptor('returnImage', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  bookReplacement(
    @CurrentUser() user: { companyId: number; userId: number; role: string },
    @Body() dto: CreateReplacementDto,
    @UploadedFile()
    file?: { buffer?: Buffer; mimetype?: string; originalname?: string },
  ) {
    const returnImage =
      file?.buffer && /^image\/(png|jpe?g)$/i.test(file.mimetype ?? '')
        ? {
            buffer: file.buffer,
            mime: file.mimetype as string,
            filename: file.originalname || 'return-item.jpg',
          }
        : undefined;
    return this.replacements.book(user.companyId, user.userId, dto, returnImage, user);
  }

  /**
   * Pull fresh statuses from the couriers for every non-terminal shipment
   * (background job). Fixes parcels stuck because courier→Shopify tracking
   * never synced. Owner/admin only.
   */
  @Post('sync-status')
  @RequireModule('couriers')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  syncStatus(@CurrentUser() user: { companyId: number }) {
    return this.statusSync.requestSync(user.companyId);
  }

  @Get()
  list(
    @CurrentUser() user: { companyId: number },
    @Query('status') status?: ShipmentStatus,
    @Query('courierType') courierType?: CourierType,
    @Query('needsAttention') needsAttention?: string,
    @Query('loadsheetPending') loadsheetPending?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('store') store?: string,
    @Query('search') search?: string,
  ) {
    return this.shipments.listShipments(user.companyId, {
      status,
      courierType,
      needsAttention: needsAttention === 'true' || needsAttention === '1',
      loadsheetPending: loadsheetPending === 'true' || loadsheetPending === '1',
      from: asDate(from),
      to: asDate(to),
      page: Number(page) || undefined,
      pageSize: Number(pageSize) || undefined,
      store: asStore(store),
      search: search?.slice(0, 100),
    });
  }

  /** Courier pending payments summary — receivable COD + shipment count per courier. */
  @Get('pending-payments')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance') // courier money: not agents
  pendingPayments(@CurrentUser() user: { companyId: number }, @Query('store') store?: string) {
    return this.shipments.courierPendingPayments(user.companyId, asStore(store));
  }

  /** Drill-down list per bucket ('receivable' delivered COD, or 'transit'). */
  @Get('pending-payments/list')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance') // courier money: not agents
  pendingPaymentsList(
    @CurrentUser() user: { companyId: number },
    @Query('courierType') courierType?: CourierType,
    @Query('bucket') bucket?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('sort') sort?: string,
    @Query('search') search?: string,
    @Query('store') store?: string,
  ) {
    return this.shipments.listPendingPayments(user.companyId, {
      courierType: asCourierType(courierType),
      bucket: bucket === 'transit' ? 'transit' : 'receivable',
      // `|| undefined`: a junk ?page=abc must not reach SQL as OFFSET NaN.
      page: Number(page) || undefined,
      pageSize: Number(pageSize) || undefined,
      sort: sort === 'oldest' ? 'oldest' : 'value',
      search: search?.slice(0, 100),
      store: asStore(store),
    });
  }

  /**
   * Standing COD shortfalls — parcels a courier's own statement short-paid.
   * Read-only over already-applied statements; finance can see it.
   */
  @Get('pending-payments/shortfalls')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance') // courier money: not agents
  shortfalls(
    @CurrentUser() user: { companyId: number },
    @Query('includeResolved') includeResolved?: string,
  ) {
    return this.shipments.courierShortfalls(user.companyId, {
      includeResolved: includeResolved === '1' || includeResolved === 'true',
    });
  }

  /** "Clear" a short-paid line (disputed / recovered / written_off); null reopens. */
  @Post('pending-payments/shortfalls/resolve')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance')
  resolveShortfall(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body()
    body: {
      invoiceId?: number;
      trackingNumber?: string | null;
      orderName?: string | null;
      resolution?: 'disputed' | 'recovered' | 'written_off' | null;
      note?: string | null;
    },
  ) {
    return this.shipments.resolveShortfall(user.companyId, {
      invoiceId: Number(body?.invoiceId),
      trackingNumber: body?.trackingNumber ?? null,
      orderName: body?.orderName ?? null,
      resolution: body?.resolution ?? null,
      note: body?.note ?? null,
      userId: user.userId,
    });
  }

  /**
   * Housekeeping: stamp every delivered parcel that owes nothing as settled.
   * Money-affecting in principle, so it matches the settle route's roles — but
   * it can only ever touch parcels with a zero balance.
   */
  @Post('pending-payments/stamp-zero-value')
  @RequireModule('couriers')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance') // courier money: not agents
  stampZeroValue(@CurrentUser() user: { companyId: number }) {
    return this.shipments.settleZeroValueDelivered(user.companyId);
  }

  /** Mark courier COD as remitted/reconciled (by shipment ids or whole courier). */
  @Post('pending-payments/settle')
  @RequireModule('couriers')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance') // courier money: not agents
  async settlePayments(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() body: { shipmentIds?: number[]; courierType?: CourierType },
  ) {
    const res = await this.shipments.settlePayments(user.companyId, {
      shipmentIds: body?.shipmentIds,
      courierType: body?.courierType,
    });
    if (body?.shipmentIds?.length) {
      const gids = await this.shipments.orderGidsForShipments(user.companyId, body.shipmentIds);
      this.audit.logMany(user.companyId, user.userId, 'cod_settled', gids);
    }
    return res;
  }

  // ── Courier settlement invoices (upload → reconcile → apply) ────────────
  // Money-affecting, so owner/admin only. Declared BEFORE the ':id' param route
  // so these static paths aren't swallowed by it.

  /** Which couriers currently have a statement parser (drives the UI picker). */
  @Get('courier-invoices/supported')
  supportedInvoiceCouriers() {
    return { couriers: this.courierInvoices.supportedCouriers() };
  }

  /** Past uploaded statements, newest first. */
  @Get('courier-invoices')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance')
  listCourierInvoices(@CurrentUser() user: { companyId: number }) {
    return this.courierInvoices.listInvoices(user.companyId);
  }

  /**
   * Upload a courier's settlement statement. Parses + reconciles and returns a
   * PREVIEW — deliberately writes nothing to shipments until `/apply`.
   */
  @Post('courier-invoices/upload')
  @RequireModule('couriers')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  uploadCourierInvoice(
    @CurrentUser() user: { companyId: number; userId: number },
    @UploadedFile() file: { buffer?: Buffer; mimetype?: string; originalname?: string; size?: number },
    @Body() body: { courierType?: string; invoiceNumber?: string },
  ) {
    const courier = asCourierType(body?.courierType);
    if (!courier) throw new BadRequestException('Pick a courier for this statement.');
    return this.courierInvoices.uploadAndPreview(
      user.companyId,
      courier,
      file,
      user.userId,
      body?.invoiceNumber,
    );
  }

  /** TCS: fetch a payment invoice from TCS's API by number → same preview. */
  @Post('courier-invoices/tcs/fetch')
  @RequireModule('couriers')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance')
  fetchTcsInvoice(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() body: { invoiceNumber?: string },
  ) {
    return this.courierInvoices.fetchTcsInvoice(user.companyId, String(body?.invoiceNumber ?? ''), user.userId);
  }

  /** One uploaded statement + its reconciliation (also the apply-progress poll). */
  @Get('courier-invoices/:id')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance')
  getCourierInvoice(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.courierInvoices.getInvoice(user.companyId, id);
  }

  /** Lightweight apply-progress poll (status + counters only, not the lines). */
  @Get('courier-invoices/:id/progress')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance')
  getCourierInvoiceProgress(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.courierInvoices.getApplyProgress(user.companyId, id);
  }

  /** Apply a parsed statement: mark paid parcels delivered + settled (background). */
  @Post('courier-invoices/:id/apply')
  @RequireModule('couriers')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance')
  applyCourierInvoice(
    @CurrentUser() user: { companyId: number; userId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.courierInvoices.applyInvoice(user.companyId, id, user.userId);
  }

  /** Consolidate a courier's month of statements into one saved monthly rollup. */
  @Post('courier-invoices/rollup')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance')
  createMonthlyRollup(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() body: { courierType?: string; period?: string },
  ) {
    const courier = asCourierType(body?.courierType);
    if (!courier) throw new BadRequestException('Pick a courier.');
    return this.courierInvoices.createMonthlyRollup(
      user.companyId,
      courier,
      String(body?.period ?? '').trim(),
      user.userId,
    );
  }

  /**
   * Set / edit / clear a manual settlement adjustment on an invoice so its net
   * payable matches the courier's own portal total. `amount` is a signed delta
   * (negative reduces the payable); 0 clears it. Display/print only — it never
   * changes which parcels `apply` settles. Owner/admin only (money-affecting view).
   */
  @Post('courier-invoices/:id/adjustment')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance')
  setCourierInvoiceAdjustment(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { amount?: number; label?: string },
  ) {
    return this.courierInvoices.setAdjustment(
      user.companyId,
      id,
      Number(body?.amount) || 0,
      body?.label,
    );
  }

  /**
   * Delete an uploaded statement (wrong file / bad parse / duplicate). If it was
   * applied, its parcels are un-settled and their COD returns to Receivable.
   */
  @Delete('courier-invoices/:id')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  deleteCourierInvoice(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.courierInvoices.deleteInvoice(user.companyId, id);
  }

  /** Re-generate the branded statement PDF for an invoice. */
  @Post('courier-invoices/:id/pdf')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance')
  async courierInvoicePdf(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    const url = await this.courierInvoices.generatePdf(user.companyId, id);
    return { url };
  }

  /** Mark/unmark a courier statement as posted into the tenant's ERP. */
  @Patch('courier-invoices/:id/erp-posted')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance')
  setCourierInvoiceErpPosted(
    @CurrentUser() user: { companyId: number; userId: number },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { posted?: boolean },
  ) {
    return this.courierInvoices.setErpPosted(user.companyId, id, body?.posted === true, user.userId);
  }

  /** Prepaid payment summary — Bank Deposit + Card Payments cards. */
  @Get('prepaid-payments')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance') // courier money: not agents
  prepaidPayments(@CurrentUser() user: { companyId: number }) {
    return this.shipments.prepaidPaymentSummary(user.companyId);
  }

  /** Drill-down list for a prepaid card ('bank' | 'card'). */
  @Get('prepaid-payments/list')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance') // courier money: not agents
  prepaidPaymentsList(
    @CurrentUser() user: { companyId: number },
    @Query('bucket') bucket?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.shipments.listPrepaidPayments(user.companyId, {
      bucket: bucket === 'card' ? 'card' : 'bank',
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  /** Mark Card-Payments orders reconciled (by shipment ids or order numbers). */
  @Post('prepaid-payments/reconcile')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'finance') // courier money: not agents
  reconcileCardPayments(
    @CurrentUser() user: { companyId: number },
    @Body() body: { shipmentIds?: number[]; orderNumbers?: string[] },
  ) {
    return this.shipments.reconcileCardPayments(user.companyId, {
      shipmentIds: body?.shipmentIds,
      orderNumbers: body?.orderNumbers,
    });
  }

  /**
   * The tenant's couriers for pickers: `bookable` = connected AND offered for
   * new bookings (book menus); `configured` = connected at all (filters — a
   * courier switched off for new orders still has parcels to filter by).
   * Every role on the board needs this, so it's not behind Settings' roles.
   */
  @Get('couriers')
  async tenantCouriers(@CurrentUser() user: { companyId: number }) {
    const [bookable, configured] = await Promise.all([
      this.registry.getBookableCouriers(user.companyId),
      this.registry.getActiveCouriers(user.companyId),
    ]);
    const order = (list: CourierType[]) => COURIER_TYPES.filter((c) => list.includes(c));
    return { bookable: order(bookable), configured: order(configured) };
  }

  @Get('suggest-courier')
  suggestCourier(
    @CurrentUser() user: { companyId: number },
    @Query('city') city: string,
  ) {
    return this.shipments.listCouriersForCity(user.companyId, city || '');
  }

  /**
   * Type-ahead city suggestions for the address / create-order forms. Sourced
   * from the known courier cities (platform seed + tenant overrides), so it's
   * tenant-agnostic and always relevant to who can actually be booked. All
   * roles (agents create orders / correct addresses).
   */
  @Get('cities')
  searchCities(
    @CurrentUser() user: { companyId: number },
    @Query('query') query?: string,
  ) {
    return this.cityMapping.searchCities(user.companyId, query ?? '');
  }

  /** The fulfilment queue — unfulfilled Shopify orders from the local mirror. */
  @Get('queue')
  queue(
    @CurrentUser() user: { companyId: number },
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('status') status?: string,
    @Query('includeFulfilled') includeFulfilled?: string,
    @Query('confirmation') confirmation?: string,
    @Query('courier') courier?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('sort') sort?: string,
    @Query('store') store?: string,
  ) {
    return this.shipments.listFulfillmentQueue(user.companyId, {
      search,
      sort: asQueueSort(sort),
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      status: asQueueStatus(status),
      includeFulfilled: includeFulfilled === 'true',
      confirmation:
        confirmation === 'confirmed'
          ? 'confirmed'
          : confirmation === 'unconfirmed'
            ? 'unconfirmed'
            : undefined,
      courier: asCourierType(courier),
      from: asDate(from),
      to: asDate(to),
      store: asStore(store),
    });
  }

  /**
   * Live counts for the board's four workload lanes (To book / In transit /
   * Needs attention / Delivered), under the same search + courier + date filters
   * as the board. Lets the operator see where the work is without opening a tab.
   */
  @Get('queue/lane-counts')
  laneCounts(
    @CurrentUser() user: { companyId: number },
    @Query('search') search?: string,
    @Query('courier') courier?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('store') store?: string,
  ) {
    return this.shipments.laneCounts(user.companyId, {
      search,
      courier: asCourierType(courier),
      from: asDate(from),
      to: asDate(to),
      store: asStore(store),
    });
  }

  /**
   * Same as GET queue, but restricted to a specific list of order GIDs (the
   * "Show selected" view) — POST because a large selection (e.g. via
   * "select all matching") can exceed a safe GET query-string length.
   */
  @Post('queue/by-gids')
  queueByGids(
    @CurrentUser() user: { companyId: number },
    @Body()
    body: {
      gids?: string[];
      search?: string;
      page?: number;
      pageSize?: number;
      status?: string;
      confirmation?: string;
      courier?: string;
      from?: string;
      to?: string;
      store?: number | string;
    },
  ) {
    return this.shipments.listFulfillmentQueue(user.companyId, {
      gids: Array.isArray(body?.gids) ? body.gids : [],
      search: body?.search,
      page: body?.page,
      pageSize: body?.pageSize,
      status: asQueueStatus(body?.status),
      confirmation:
        body?.confirmation === 'confirmed'
          ? 'confirmed'
          : body?.confirmation === 'unconfirmed'
            ? 'unconfirmed'
            : undefined,
      courier: asCourierType(body?.courier),
      store: asStore(body?.store != null ? String(body.store) : undefined),
      from: asDate(body?.from),
      to: asDate(body?.to),
    });
  }

  /** Manually flag an order's address as wrong (→ address_issue, no booking). */
  @Post('mark-wrong-address')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.confirm')
  markWrongAddress(
    @CurrentUser() user: { companyId: number },
    @Body() body: { orderGid?: string; reason?: string; courierType?: CourierType },
  ) {
    return this.shipments.markWrongAddress(
      user.companyId,
      body?.orderGid ?? '',
      body?.reason,
      body?.courierType,
    );
  }

  /** Per-courier delivery performance over a date range (default last 30 days). */
  @Get('performance')
  performance(
    @CurrentUser() user: { companyId: number },
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('store') store?: string,
  ) {
    const now = new Date();
    const parse = (v: string | undefined, fallback: Date) => {
      const d = v ? new Date(v) : null;
      return d && !Number.isNaN(d.getTime()) ? d : fallback;
    };
    const defFrom = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    return this.shipments.courierPerformance(
      user.companyId,
      parse(from, defFrom),
      parse(to, now),
      asStore(store),
    );
  }

  /** Parcels whose records disagree in a way that costs money (owner/admin). */
  @Get('needs-review')
  @Roles('owner', 'admin')
  needsReview(@CurrentUser() user: { companyId: number }) {
    return this.shipments.needsReview(user.companyId);
  }

  /** Drill-down parcels behind a courier scorecard cell (received/in-return/delivered). */
  @Get('performance/parcels')
  performanceParcels(
    @CurrentUser() user: { companyId: number },
    @Query('courier') courier?: string,
    @Query('bucket') bucket?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('store') store?: string,
  ) {
    const now = new Date();
    const parse = (v: string | undefined, fallback: Date) => {
      const d = v ? new Date(v) : null;
      return d && !Number.isNaN(d.getTime()) ? d : fallback;
    };
    const defFrom = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const b: 'received' | 'in_return' | 'delivered' =
      bucket === 'received' || bucket === 'delivered' ? bucket : 'in_return';
    return this.shipments.courierPerformanceParcels(user.companyId, {
      courier: courier ?? '',
      bucket: b,
      from: parse(from, defFrom),
      to: parse(to, now),
      store: asStore(store),
    });
  }

  /** All order GIDs matching a queue filter — for "select all across pages". */
  @Get('queue/ids')
  queueIds(
    @CurrentUser() user: { companyId: number },
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('courier') courier?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('store') store?: string,
    // The To-book Confirmed/Awaiting sub-tab: Select-all used to ignore it and
    // return unconfirmed orders too, which bulk-book then acted on.
    @Query('confirmation') confirmation?: string,
  ) {
    return this.shipments.listQueueIds(user.companyId, {
      search,
      status: asQueueStatus(status),
      confirmation:
        confirmation === 'confirmed' || confirmation === 'unconfirmed' ? confirmation : undefined,
      courier: asCourierType(courier),
      from: asDate(from),
      to: asDate(to),
      store: asStore(store),
    });
  }

  @Post()
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.book')
  @RequireModule('couriers')
  book(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() dto: BookShipmentDto,
  ) {
    return this.shipments.bookShipment({
      companyId: user.companyId,
      shopifyOrderName: dto.shopifyOrderName,
      shopifyOrderGid: dto.shopifyOrderGid,
      courierType: dto.courierType,
      overrideAddressIssue: dto.overrideAddressIssue,
      createdByUserId: user.userId,
    });
  }

  /** Fulfil an order WITHOUT booking a courier (Shopify-style manual fulfilment). */
  @Post('manual-fulfill')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.book')
  async manualFulfill(
    @CurrentUser() user: { companyId: number; userId: number; access?: { permissions: string[] } },
    @Body() dto: ManualFulfillDto,
  ) {
    // "Also mark as paid" needs the mark-paid right, same as the standalone button.
    const mayPay = !user.access || user.access.permissions.includes('orders.mark_paid');
    if (dto.markPaid && !mayPay) {
      throw new ForbiddenException({ message: 'Your role cannot mark orders paid.', code: 'NO_PERMISSION' });
    }
    const res = await this.shipments.manualFulfill({
      companyId: user.companyId,
      shopifyOrderName: dto.shopifyOrderName,
      trackingNumber: dto.trackingNumber,
      notifyCustomer: dto.notifyCustomer,
      markPaid: dto.markPaid,
      createdByUserId: user.userId,
      shopifyOrderGid: dto.shopifyOrderGid,
    });
    this.audit.log(user.companyId, user.userId, 'manual_fulfilled', { gid: dto.shopifyOrderGid ?? null, name: dto.shopifyOrderName }, {
      tracking: dto.trackingNumber ?? null,
      markPaid: !!dto.markPaid,
    });
    return res;
  }

  /** Mark a COD order PAID in Shopify (cash collected / manual settlement). */
  @Post('mark-order-paid')
  @Can('orders.mark_paid')
  async markOrderPaid(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() dto: MarkOrderPaidDto,
  ) {
    const res = await this.shipments.markOrderPaidByName(
      user.companyId,
      dto.shopifyOrderName,
      dto.shopifyOrderGid,
    );
    this.audit.log(user.companyId, user.userId, 'marked_paid', {
      gid: dto.shopifyOrderGid ?? null,
      name: dto.shopifyOrderName,
    });
    return res;
  }

  /** Bulk-book many selected orders at once (background fan-out). */
  @Post('bulk-book')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.book')
  @RequireModule('couriers')
  bulkBook(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() dto: BulkBookDto,
  ) {
    return this.shipments.bulkBook(user.companyId, dto.orderGids ?? [], {
      courierType: dto.courierType,
      courierByGid: dto.courierByGid,
      createdByUserId: user.userId,
    });
  }

  /** Live progress for a bulk-book batch (polled by the client). POST so the
   *  order-GID list travels in the body; declared BEFORE :id so the static path
   *  isn't captured by the param route. */
  @Post('booking-progress')
  bookingProgress(
    @CurrentUser() user: { companyId: number },
    @Body() dto: { orderGids?: string[] },
  ) {
    return this.shipments.bookingProgress(user.companyId, dto.orderGids ?? []);
  }

  /**
   * Bulk cancel (background fan-out). `mode: 'unbook'` cancels the BOOKING for
   * the given shipment ids (order returns to To-book). `mode: 'cancel'` fully
   * cancels + archives the ORDER for the given order GIDs. Returns a batchId to
   * poll. Declared BEFORE :id so the static path isn't captured by the param route.
   */
  @Post('bulk-cancel')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.book')
  @RequireModule('couriers')
  bulkCancel(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() dto: { mode?: 'unbook' | 'cancel'; orderGids?: string[] },
  ) {
    const mode = dto?.mode === 'cancel' ? 'cancel' : 'unbook';
    return this.shipments.bulkCancel(
      user.companyId,
      mode,
      { orderGids: dto?.orderGids },
      user.userId,
    );
  }

  /** Live progress for a bulk-cancel batch (polled by the client). */
  @Post('bulk-cancel/progress')
  bulkCancelProgress(
    @CurrentUser() user: { companyId: number },
    @Body() dto: { batchId?: string },
  ) {
    return this.shipments.getBulkCancelProgress(user.companyId, dto?.batchId ?? '');
  }

  /**
   * Resolve a scanned AWB/CN barcode to an order (barcode-scan receive flow).
   * MUST stay ABOVE `@Get(':id')` — a static route after `:id` is shadowed by
   * it (the segment gets parsed as the id and ParseIntPipe 400s the request).
   */
  // ── Pack station (fulfillment / member / owner / admin). Static routes, ABOVE :id. ──
  @Get('pack/lookup')
  @RequireModule('pack')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'fulfillment', 'member', 'agent')
  packLookup(@CurrentUser() user: { companyId: number }, @Query('code') code: string) {
    return this.shipments.packLookup(user.companyId, code ?? '');
  }

  @Get('pack/stats')
  @RequireModule('pack')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'fulfillment', 'member', 'agent')
  packStats(@CurrentUser() user: { companyId: number; userId: number }) {
    return this.shipments.packStats(user.companyId, user.userId);
  }

  @Post('pack')
  @RequireModule('pack')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin', 'fulfillment', 'member', 'agent')
  @Can('orders.pack', 'orders.book')
  markPacked(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() body: { shipmentId?: number },
  ) {
    return this.shipments.markPacked(user.companyId, user.userId, Number(body?.shipmentId));
  }

  @Get('lookup-by-tracking')
  lookupByTracking(
    @CurrentUser() user: { companyId: number },
    @Query('tn') tn: string,
  ) {
    return this.shipments.lookupByTracking(user.companyId, tn ?? '');
  }

  /** Resolve an ORDER NUMBER to a parcel — the return scanner's fallback when a
   *  barcode/QR is damaged. MUST stay ABOVE `@Get(':id')`. */
  @Get('lookup-by-order')
  lookupByOrder(
    @CurrentUser() user: { companyId: number },
    @Query('orderNo') orderNo: string,
  ) {
    return this.shipments.lookupByOrder(user.companyId, orderNo ?? '');
  }

  /**
   * Downloadable "Returns Received" sheet (manifest + restock picklist), PDF or
   * CSV. Scope is either an explicit list of scanned shipment ids ("this batch")
   * or a received_at date range. Returns `{ url }`. MUST stay ABOVE `@Get(':id')`.
   */
  @Get('returns-sheet')
  returnsSheet(
    @CurrentUser() user: { companyId: number },
    @Query('format') format?: string,
    @Query('shipmentIds') shipmentIds?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const ids = (shipmentIds ?? '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    return this.returnsSheetService.build(user.companyId, {
      format: format === 'csv' ? 'csv' : 'pdf',
      shipmentIds: ids.length ? ids : undefined,
      from: asDate(from),
      to: asDate(to),
    });
  }

  /** Browsable record of returns received, grouped by day (each re-downloadable
   *  via returns-sheet). MUST stay ABOVE `@Get(':id')`. */
  @Get('returns-history')
  returnsHistory(
    @CurrentUser() user: { companyId: number },
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.returnsSheetService.history(user.companyId, {
      from: asDate(from),
      to: asDate(to),
    });
  }

  @Get(':id')
  get(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.shipments.getShipment(user.companyId, id);
  }

  /** Native tracking checkpoint history (for couriers whose portal can't be
   *  embedded — currently Leopards). `supported:false` → UI uses the iframe. */
  @Get(':id/tracking')
  trackingHistory(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.shipments.getTrackingHistory(user.companyId, id);
  }

  @Post(':id/resolve-address-issue')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.confirm')
  resolveAddressIssue(
    @CurrentUser() user: { companyId: number; userId: number },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { courierType?: string },
  ) {
    return this.shipments.resolveAddressIssue(
      user.companyId,
      id,
      asCourierType(body?.courierType),
      user.userId,
    );
  }

  /** Clear an address_issue WITHOUT booking — returns the order to "To book". */
  @Post(':id/revert-address-issue')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.confirm')
  revertAddressIssue(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.shipments.revertAddressIssue(user.companyId, id);
  }

  @Post(':id/redeliver')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.book')
  @RequireModule('couriers')
  redeliver(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tracking.redeliver(user.companyId, id);
  }

  /** Send shipper advice on an attempted parcel (request re-attempt or return). */
  @Post(':id/shipper-advice')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.book')
  @RequireModule('couriers')
  shipperAdvice(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { action?: string; remarks?: string },
  ) {
    const action = body?.action === 'return' ? 'return' : 'reattempt';
    return this.tracking.sendShipperAdvice(user.companyId, id, action, body?.remarks ?? '');
  }

  /** Bulk shipper advice — post ONE decision + shared remarks to many flagged
   *  parcels. Per-parcel outcomes (sent / rejected / skipped / notFound) are
   *  returned; unsupported couriers (M&P, manual) are skipped, not errored.
   *  Static path 'shipper-advice/bulk' — distinct from ':id/shipper-advice'. */
  @Post('shipper-advice/bulk')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.book')
  @RequireModule('couriers')
  bulkShipperAdvice(
    @CurrentUser() user: { companyId: number },
    @Body() body: { shipmentIds?: number[]; action?: string; remarks?: string },
  ) {
    const action = body?.action === 'return' ? 'return' : 'reattempt';
    return this.tracking.bulkShipperAdvice(user.companyId, {
      shipmentIds: body?.shipmentIds ?? [],
      action,
      remarks: body?.remarks ?? '',
    });
  }

  /** Cancel/undo a booking: cancel at courier + Shopify unfulfill + free order. */
  @Post(':id/cancel-booking')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.book')
  @RequireModule('couriers')
  async cancelBooking(
    @CurrentUser() user: { companyId: number; userId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    const before = await this.shipments.shipmentOrderRef(user.companyId, id);
    const res = await this.ops.cancelBooking(user.companyId, id);
    if (before) {
      this.audit.log(user.companyId, user.userId, 'booking_cancelled', { gid: before.gid }, {
        courier: before.courier,
        tracking: before.tracking,
      });
    }
    return res;
  }

  /** Printable shipping labels for the selected parcels (single courier). */
  @Post('labels')
  @RequireModule('couriers')
  labels(
    @CurrentUser() user: { companyId: number },
    @Body() body: { shipmentIds?: number[] },
  ) {
    return this.ops.generateLabels(user.companyId, body?.shipmentIds ?? []);
  }

  /** ONE downloadable PDF of the courier's slips, 2 per A4 page (single courier,
   *  byte-label couriers only — Trax/PostEx/Rocket; Leopards excluded). */
  @Post('slips')
  @RequireModule('couriers')
  slips(
    @CurrentUser() user: { companyId: number },
    @Body() body: { shipmentIds?: number[] },
  ) {
    return this.ops.generateSlipSheet(user.companyId, body?.shipmentIds ?? []);
  }

  /**
   * A returned parcel was physically received back (RTO). Blacklists the
   * customer + cancels & archives the order in Shopify. Destructive — the UI
   * confirms before calling.
   */
  @Post(':id/mark-received')
  @RequireModule('couriers')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.returns')
  markReceived(
    @CurrentUser() user: { companyId: number; userId: number; role: string },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { receivedAt?: string; force?: boolean } = {},
  ) {
    // `force` receives a parcel the system says is not a return (delivered /
    // cancelled before pickup). Owner/admin only — it blocks the customer and
    // cancels the order.
    const force = body?.force === true;
    if (force && !['owner', 'admin', 'super_admin'].includes(user.role)) {
      throw new ForbiddenException('Only an owner or admin can receive a parcel that is not a return.');
    }
    return this.shipments.processReturn(
      user.companyId,
      id,
      'manual',
      user.userId,
      parseReturnDate(body?.receivedAt),
      { force },
    );
  }

  /** Bulk RTO — mark many parcels received by shipment ids or order numbers. */
  @Post('bulk-receive')
  @RequireModule('couriers')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.returns')
  bulkReceive(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() body: { shipmentIds?: number[]; orderNames?: string[]; receivedAt?: string; store?: number },
  ) {
    return this.shipments.bulkReceive(user.companyId, {
      shipmentIds: body?.shipmentIds,
      orderNames: body?.orderNames,
      store: asStore(body?.store != null ? String(body.store) : undefined),
      userId: user.userId,
      receivedAt: parseReturnDate(body?.receivedAt),
    });
  }

  /** Confirm a batch of scanned returns — enqueues the receive automation.
   *  Parcels come as scanned tracking numbers and/or manually-added shipment ids
   *  (damaged barcode → resolved by order number). An optional `receivedAt`
   *  (YYYY-MM-DD) backdates the whole batch to the day the parcels came back. */
  @Post('rto-receive/scan')
  @RequireModule('couriers')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.returns')
  rtoReceiveScan(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() body: { trackingNumbers?: string[]; shipmentIds?: number[]; receivedAt?: string },
  ) {
    return this.shipments.enqueueRtoReceive(
      user.companyId,
      {
        trackingNumbers: body?.trackingNumbers,
        shipmentIds: body?.shipmentIds,
        receivedAt: parseReturnDate(body?.receivedAt),
      },
      user.userId,
    );
  }

  /** Per-courier staging counts + oldest-waiting age for the Dispatch lane. */
  @Get('loadsheets/staging')
  @RequireModule('couriers')
  loadsheetStaging(@CurrentUser() user: { companyId: number }) {
    return this.shipments.loadsheetStagingSummary(user.companyId);
  }

  @Get('loadsheets/list')
  @RequireModule('couriers')
  listLoadsheets(
    @CurrentUser() user: { companyId: number },
    @Query('courier') courier?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.loadsheets.listBatches(user.companyId, {
      courier: asCourierType(courier),
      from: asDate(from),
      to: asDate(to),
    });
  }

  @Post('loadsheets/generate')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.dispatch')
  @RequireModule('couriers')
  generateLoadsheet(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() dto: GenerateLoadsheetDto,
  ) {
    return this.loadsheets.generateLoadsheet(user.companyId, dto.courierType, user.userId);
  }

  /** Recover an already-generated courier loadsheet by its id (e.g. one Leopards
   *  made but our side lost) — downloads it + attaches the matching parcels. */
  @Post('loadsheets/import')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.dispatch')
  @RequireModule('couriers')
  importLoadsheet(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() dto: { courierType: CourierType; loadsheetId: string },
  ) {
    return this.loadsheets.importLoadsheet(
      user.companyId,
      dto.courierType,
      String(dto.loadsheetId ?? '').trim(),
      user.userId,
    );
  }

  /**
   * How many parcels in a loadsheet scope are ready vs still booking (no tracking
   * yet). The UI calls this before generating so it can warn about parcels that
   * would be silently left off the manifest. Accepts a courier or a selection.
   */
  @Post('loadsheets/readiness')
  @RequireModule('couriers')
  loadsheetReadiness(
    @CurrentUser() user: { companyId: number },
    @Body() body: { courierType?: string; shipmentIds?: number[] },
  ) {
    return this.loadsheets.loadsheetReadiness(user.companyId, {
      courierType: asCourierType(body?.courierType),
      shipmentIds: body?.shipmentIds,
    });
  }

  /** One action → a loadsheet per courier for the SELECTED parcels, in parallel. */
  @Post('loadsheets/generate-selection')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.dispatch')
  @RequireModule('couriers')
  generateLoadsheetsForSelection(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() body: { shipmentIds?: number[] },
  ) {
    return this.loadsheets.generateLoadsheetsForSelection(
      user.companyId,
      body?.shipmentIds ?? [],
      user.userId,
    );
  }

  /** Re-fetch a created loadsheet's courier PDF (the "Fetch PDF" action on an
   *  awaiting_pdf row — the courier hadn't finished rendering it yet). */
  @Post('loadsheets/:id/fetch-pdf')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.dispatch')
  @RequireModule('couriers')
  loadsheetFetchPdf(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.loadsheets.retryLoadsheetPdf(user.companyId, id);
  }

  /** Retry a failed loadsheet: re-download if the courier already has it (a
   *  number was allotted), otherwise regenerate. Prevents duplicate loadsheets. */
  @Post('loadsheets/:id/retry')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.dispatch')
  @RequireModule('couriers')
  retryLoadsheet(
    @CurrentUser() user: { companyId: number; userId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.loadsheets.retryLoadsheet(user.companyId, id, user.userId);
  }

  /** Delete a FAILED loadsheet batch (a dead create-failure whose parcels were
   *  already released) so it stops occupying a row + its count in the totals. */
  @Delete('loadsheets/:id')
  @RequireModule('couriers')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.dispatch')
  deleteLoadsheet(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.loadsheets.deleteFailedBatch(user.companyId, id);
  }

  /** Rebuild a batch's manifest PDF from our own data (all pinned parcels) —
   *  recovery when the courier returned an incomplete loadsheet PDF (e.g. PostEx
   *  split a >259-parcel request across sheets and gave back only one). */
  @Post('loadsheets/:id/rebuild-manifest')
  @RequireModule('couriers')
  @Roles(...ORDER_OPS) // booking / dispatch / returns: not finance
  @Can('orders.dispatch')
  rebuildManifest(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.loadsheets.rebuildManifest(user.companyId, id);
  }

  /** ONE combined pick sheet across every loadsheet batch generated in a day
   *  (all couriers). `from`/`to` are ISO day bounds. Static segment — stays
   *  distinct from `loadsheets/:id/picklist` (different path depth). */
  @Get('loadsheets/picklist')
  @RequireModule('couriers')
  loadsheetsCombinedPicklist(
    @CurrentUser() user: { companyId: number },
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const parse = (v: string | undefined, fallback: Date) => {
      const d = v ? new Date(v) : null;
      return d && !Number.isNaN(d.getTime()) ? d : fallback;
    };
    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return this.loadsheets.buildCombinedPicklist(user.companyId, {
      from: parse(from, dayStart),
      to: parse(to, now),
    });
  }

  /** Downloadable product pick sheet (aggregated line items) for one loadsheet. */
  @Get('loadsheets/:id/picklist')
  @RequireModule('couriers')
  loadsheetPicklist(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.loadsheets.buildPicklist(user.companyId, id);
  }

  /** Downloadable dispatch/invoice list (one row per order) for one loadsheet. */
  @Get('loadsheets/:id/dispatch-list')
  @RequireModule('couriers')
  loadsheetDispatchList(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.loadsheets.buildDispatchList(user.companyId, id);
  }

  /** 2-up slip PDF for every parcel on one loadsheet batch (byte-label couriers
   *  only — Trax/PostEx/Rocket; Leopards excluded, same as the selection slips). */
  @Post('loadsheets/:id/slips')
  @RequireModule('couriers')
  loadsheetSlips(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ops.generateSlipSheetForBatch(user.companyId, id);
  }
}
