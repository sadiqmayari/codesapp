import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
// sharp's module shape differs by version (CJS `module.exports = fn` vs a
// default export) and so do its types; a plain default import compiled to
// `sharp_1.default` = undefined at runtime. Resolve both shapes explicitly.
type SharpModule = typeof import('sharp');
type SharpFn = SharpModule extends (...args: never[]) => unknown
  ? SharpModule
  : SharpModule extends { default: infer D }
    ? D
    : never;
const sharpModule = require('sharp') as SharpFn & { default?: SharpFn };
const sharp: SharpFn = sharpModule.default ?? sharpModule;
import { CourierType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CourierRegistryService } from './courier-registry.service';
import { CityMappingService } from './city-mapping.service';
import { InboxService } from '../inbox/inbox.service';
import { SendMessageType } from '../inbox/dto/send-message.dto';
import { ShopifyService } from '../integrations/shopify/shopify.service';
import { COURIER_DISPLAY_NAME, COURIER_TRACKING_URL } from './couriers.constants';
import type { CreateReplacementDto } from './dto/create-replacement.dto';
import { isPrivileged } from '../../common/auth/roles';
import { TicketHooksService } from '../../common/services/ticket-hooks.service';
import { FeatureService } from '../../common/services/feature.service';
import { OrderAttributionService } from '../../common/services/order-attribution.service';
import {
  agentTicketWhere,
  fillTemplate,
  isOpenStatus,
  orderNameVariants,
  resolveTicketSettings,
} from '../tickets/ticket-rules';

export type ReplacementViewer = { userId: number; role: string };

/** A second booking for the same ticket inside this window is a double-submit. */
const DUPLICATE_WINDOW_MS = 60_000;

/**
 * Ticket-driven replacement shipments (Option A).
 *
 * A replacement is a NEW outbound parcel — usually COD 0 — for an order whose
 * original parcel was returned / damaged / wrong. It is booked on the SAME
 * PostEx/Trax (etc.) adapters the fulfillment queue uses, then persisted as a
 * REAL `shipment` row so it inherits status-sync, the tracking view, label /
 * loadsheet download and courier-invoice reconciliation for free.
 *
 * The row is stored under a SUFFIXED `shopify_order_gid` ("<gid>#R1") so the
 * existing per-order unique key is untouched; `original_order_gid` +
 * `replacement_of_ticket_id` keep the links back to the order and the ticket,
 * and `contact_id` / `conversation_id` link it to the customer.
 */
import { JobQueueService } from '../../common/services/job-queue.service';
@Injectable()
export class ReplacementShipmentService {
  private readonly logger = new Logger(ReplacementShipmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: CourierRegistryService,
    private readonly cityMapping: CityMappingService,
    private readonly inbox: InboxService,
    private readonly shopify: ShopifyService,
    private readonly jobQueue: JobQueueService,
    private readonly ticketHooks: TicketHooksService,
    private readonly features: FeatureService,
    private readonly attribution: OrderAttributionService,
  ) {}

  /** Tickets with a booking in flight in this process (double-submit guard). */
  private readonly inFlight = new Set<string>();

  /**
   * Auto-fetch the return item's product photo from Shopify (no manual upload)
   * and guarantee the courier's required format. Shopify serves a JPG-normalized
   * image via its transform; as a safety net, anything not already PNG/JPEG is
   * converted to JPEG with sharp. Best-effort — never throws (no photo is fine).
   */
  private async resolveReturnImageFromShopify(
    companyId: number,
    variantGid: string,
  ): Promise<{ buffer: Buffer; mime: string; filename: string } | null> {
    try {
      const map = await this.shopify.getVariantImages(companyId, [variantGid]);
      const url = map.get(variantGid);
      if (!url) return null;
      const res = await fetch(url);
      if (!res.ok) return null;
      let buffer = Buffer.from(await res.arrayBuffer());
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      let mime = /png/.test(ct) ? 'image/png' : /jpe?g/.test(ct) ? 'image/jpeg' : '';
      if (!mime) {
        // Not a courier-accepted format (e.g. webp) → convert to JPEG.
        buffer = await sharp(buffer).jpeg({ quality: 85 }).toBuffer();
        mime = 'image/jpeg';
      }
      return {
        buffer,
        mime,
        filename: mime === 'image/png' ? 'return-item.png' : 'return-item.jpg',
      };
    } catch (e) {
      this.logger.debug(
        `return-item image auto-fetch failed (${variantGid}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
      return null;
    }
  }

  /**
   * Tenant-scoped ticket load (with contact), or 404. Agents only reach tickets
   * in their pool (same rule as the Tickets API - ticket-rules agentTicketWhere).
   */
  private async requireTicket(companyId: number, ticketId: number, viewer?: ReplacementViewer) {
    if (!(await this.features.enabled(companyId, 'tickets'))) {
      throw new ForbiddenException('Support tickets are not enabled for this workspace');
    }
    const scope = viewer && !isPrivileged(viewer.role) ? agentTicketWhere(viewer.userId) : null;
    const ticket = await this.prisma.supportTicket.findFirst({
      where: { id: ticketId, company_id: companyId, ...(scope ? { AND: [scope as never] } : {}) },
      include: { contact: { select: { id: true, name: true, phone: true } } },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    return ticket;
  }

  /** The order mirror behind a ticket's linked order (name → mirror row), if any. */
  private async loadOrderMirror(companyId: number, orderName: string | null) {
    // The ticket may hold "1042" while the mirror has "#1042" (or the other way
    // round) - match every spelling + the numeric order_number, newest first.
    const { names, number } = orderNameVariants(orderName);
    if (!names.length) return null;
    return this.prisma.shopifyOrder.findFirst({
      where: {
        company_id: companyId,
        OR: [{ order_name: { in: names } }, ...(number != null ? [{ order_number: number }] : [])],
      },
      orderBy: { id: 'desc' },
    });
  }

  private itemsFromMirror(mirror: {
    line_items_summary: string | null;
  } | null): string {
    return mirror?.line_items_summary?.trim() || 'Replacement item';
  }

  /** Parse the order mirror's line_items JSON into pickable rows for the modal
   *  (title, variant, qty, and variantId/price when Shopify captured them). */
  private parseLineItems(raw: unknown): Array<{
    title: string;
    variantTitle: string | null;
    variantId: string | null;
    quantity: number;
    price: number | null;
  }> {
    let arr: unknown = raw;
    if (typeof raw === 'string') {
      try {
        arr = JSON.parse(raw);
      } catch {
        return [];
      }
    }
    if (!Array.isArray(arr)) return [];
    return arr
      .map((li) => {
        const o = (li ?? {}) as Record<string, unknown>;
        const title = String(o.title ?? o.name ?? '').trim();
        if (!title) return null;
        const vId = o.variantId ?? o.variant_id ?? o.variantGid ?? null;
        const price = o.price != null ? Number(o.price) : null;
        return {
          title,
          variantTitle: o.variantTitle ? String(o.variantTitle) : o.variant_title ? String(o.variant_title) : null,
          variantId: vId != null ? String(vId) : null,
          quantity: Math.max(1, Math.round(Number(o.quantity) || 1)),
          price: Number.isFinite(price as number) ? price : null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }

  /**
   * Pre-fill + options for the replacement form: the destination from the order
   * mirror (the same source booking trusts), the customer, the tenant's active
   * couriers with per-courier city serviceability, and any replacements already
   * booked for this ticket.
   */
  async context(companyId: number, ticketId: number, viewer?: ReplacementViewer) {
    const ticket = await this.requireTicket(companyId, ticketId, viewer);
    const mirror = await this.loadOrderMirror(
      companyId,
      ticket.linked_order_name,
    );

    const city = mirror?.city ?? '';
    // Replacement bookings are new bookings — offer only enabled couriers.
    const active = await this.registry.getBookableCouriers(companyId);
    const couriers = await Promise.all(
      active.map(async (courierType) => {
        const cityCode = city
          ? await this.cityMapping.resolve(companyId, courierType, city)
          : null;
        return {
          courierType,
          label: COURIER_DISPLAY_NAME[courierType],
          serves: !!cityCode,
        };
      }),
    );

    const replacements = await this.listForTicket(companyId, ticketId);

    // Suggested courier for the destination (tenant default for that city first).
    let suggested: CourierType | null = null;
    if (city && active.length) {
      try {
        const sug = await this.cityMapping.suggestCourier(companyId, city, active);
        suggested = sug[0]?.courierType ?? null;
      } catch {
        suggested = null;
      }
    }

    // Product photos for the line items (form thumbnails). Best-effort.
    const lineItems = this.parseLineItems(mirror?.line_items ?? null);
    const gids = lineItems.map((l) => l.variantId).filter((v): v is string => !!v && v.startsWith('gid://shopify/ProductVariant/'));
    let images = new Map<string, string>();
    if (gids.length) {
      try {
        images = await this.shopify.getVariantImages(companyId, gids.slice(0, 30));
      } catch {
        images = new Map();
      }
    }

    return {
      ticket: {
        id: ticket.id,
        ticketNumber: ticket.ticket_number,
        type: ticket.type,
        linkedOrderName: ticket.linked_order_name,
      },
      prefill: {
        name: mirror?.customer_name ?? ticket.contact?.name ?? '',
        phone: mirror?.phone ?? ticket.contact?.phone ?? '',
        email: mirror?.email ?? '',
        city,
        address1: mirror?.address1 ?? '',
        address2: mirror?.address2 ?? '',
        contents: `Replacement: ${this.itemsFromMirror(mirror)}`,
        orderTotal: mirror?.total_price != null ? Number(mirror.total_price) : null,
        currency: mirror?.currency ?? null,
      },
      // The order's line items, for the modal's pickers (both legs pre-fill from
      // these; the "sending" leg can also search Shopify for an exchange).
      orderLineItems: lineItems.map((l) => ({ ...l, image: (l.variantId && images.get(l.variantId)) || null })),
      couriers,
      suggested,
      replacements,
    };
  }

  /** ALL replacement parcels for the tenant (the Dispatch → Replacements board),
   *  newest first, with contact name + whether they're already on a loadsheet. */
  async listAll(companyId: number) {
    const rows = await this.prisma.shipment.findMany({
      where: { company_id: companyId, is_replacement: true },
      orderBy: { id: 'desc' },
      take: 300,
      select: {
        id: true,
        courier_type: true,
        courier_tracking_number: true,
        status: true,
        destination_city: true,
        shopify_order_name: true,
        replacement_of_ticket_id: true,
        contact_id: true,
        loadsheet_batch_id: true,
        created_at: true,
      },
    });
    const contactIds = [
      ...new Set(rows.map((r) => r.contact_id).filter((v): v is number => v != null)),
    ];
    const contacts = contactIds.length
      ? await this.prisma.contact.findMany({
          where: { company_id: companyId, id: { in: contactIds } },
          select: { id: true, name: true, phone: true },
        })
      : [];
    const cmap = new Map(contacts.map((c) => [c.id, c]));
    return rows.map((r) => {
      const c = r.contact_id != null ? cmap.get(r.contact_id) : undefined;
      return {
        id: r.id,
        courierType: r.courier_type,
        courierLabel: COURIER_DISPLAY_NAME[r.courier_type],
        trackingNumber: r.courier_tracking_number,
        trackingUrl: r.courier_tracking_number
          ? COURIER_TRACKING_URL[r.courier_type]?.(r.courier_tracking_number) ?? null
          : null,
        status: r.status,
        city: r.destination_city,
        orderName: r.shopify_order_name,
        ticketId: r.replacement_of_ticket_id,
        contactName: c?.name ?? c?.phone ?? null,
        onLoadsheet: r.loadsheet_batch_id != null,
        labelReady: !!r.courier_tracking_number,
        createdAt: r.created_at,
      };
    });
  }

  /** Replacement parcels already booked for a ticket, newest first. */
  async listForTicket(companyId: number, ticketId: number) {
    const rows = await this.prisma.shipment.findMany({
      where: {
        company_id: companyId,
        replacement_of_ticket_id: ticketId,
        is_replacement: true,
      },
      orderBy: { id: 'desc' },
      select: {
        id: true,
        courier_type: true,
        courier_tracking_number: true,
        status: true,
        destination_city: true,
        shopify_order_name: true,
        booked_at: true,
        delivered_at: true,
        received_at: true,
        created_at: true,
      },
    });
    // Kind / COD / items live on the "replacement_booked" timeline event
    // (matched by CN): "Replacement booked · Trax · CN … · COD 0 · to City · items: …".
    const events = rows.length
      ? await this.prisma.ticketEvent.findMany({
          where: { company_id: companyId, ticket_id: ticketId, kind: 'replacement_booked' },
          select: { body: true },
        })
      : [];
    const detailFor = (cn: string | null) => {
      const ev = cn ? events.find((e) => e.body?.includes(`CN ${cn}`)) : undefined;
      const body = ev?.body ?? '';
      if (!body) return { kind: null as 'exchange' | 'resend' | null, codAmount: null as number | null, contents: null as string | null, collect: null as string | null };
      const cod = body.match(/COD (\d+)/);
      const items = body.match(/items: (.+?)(?: · collect: |$)/);
      const collect = body.match(/collect: (.+)$/);
      return {
        kind: (/^Re-ship/i.test(body) ? 'resend' : 'exchange') as 'exchange' | 'resend',
        codAmount: cod ? Number(cod[1]) : null,
        contents: items ? items[1].trim() : null,
        collect: collect ? collect[1].trim() : null,
      };
    };
    return rows.map((r) => ({
      id: r.id,
      courierType: r.courier_type,
      courierLabel: COURIER_DISPLAY_NAME[r.courier_type],
      trackingNumber: r.courier_tracking_number,
      trackingUrl: r.courier_tracking_number
        ? COURIER_TRACKING_URL[r.courier_type]?.(r.courier_tracking_number) ?? null
        : null,
      status: r.status,
      city: r.destination_city,
      reference: r.shopify_order_name,
      bookedAt: r.booked_at,
      deliveredAt: r.delivered_at,
      receivedAt: r.received_at,
      createdAt: r.created_at,
      ...detailFor(r.courier_tracking_number),
    }));
  }

  /**
   * Book a replacement parcel and persist it. Books at the courier FIRST and
   * only writes the shipment row on success, so a booking failure never leaves a
   * track-less orphan (mirrors the create-order flow). Tenant-scoped throughout.
   */
  async book(
    companyId: number,
    userId: number,
    dto: CreateReplacementDto,
    returnImage?: { buffer: Buffer; mime: string; filename: string },
    viewer?: ReplacementViewer,
  ) {
    // Double-submit guard: one booking per ticket at a time in this process
    // (the web container serves every booking request), plus a short window
    // that refuses a 2nd parcel right after one was booked. Before, two quick
    // clicks booked TWO consignments; the 2nd row's insert then failed on the
    // unique gid and left that consignment orphaned at the courier.
    const lockKey = `${companyId}:${dto.ticketId}`;
    if (this.inFlight.has(lockKey)) {
      throw new ConflictException('A parcel for this ticket is already being booked');
    }
    this.inFlight.add(lockKey);
    try {
      const recent = await this.prisma.shipment.count({
        where: {
          company_id: companyId,
          replacement_of_ticket_id: dto.ticketId,
          is_replacement: true,
          created_at: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
        },
      });
      if (recent) {
        throw new ConflictException('A parcel was just booked for this ticket - refresh before booking another');
      }
      return await this.bookLocked(companyId, userId, dto, returnImage, viewer);
    } finally {
      this.inFlight.delete(lockKey);
    }
  }

  private async bookLocked(
    companyId: number,
    userId: number,
    dto: CreateReplacementDto,
    returnImage: { buffer: Buffer; mime: string; filename: string } | undefined,
    viewer: ReplacementViewer | undefined,
  ) {
    const ticket = await this.requireTicket(companyId, dto.ticketId, viewer);
    const mirror = await this.loadOrderMirror(
      companyId,
      ticket.linked_order_name,
    );

    // `exchange` (wrong/damaged) = deliver new + pick up old → courier
    // Replacement order type. `resend` (missing item) = a plain forward delivery
    // with nothing to collect → courier Normal order type. Defaults to exchange
    // for older callers. Either way the row stays a ticket parcel on the board.
    const isExchange = dto.kind !== 'resend';

    // Only a Trax EXCHANGE is a two-legged shipment that REQUIRES a description
    // of the item being taken back. A resend (and every PostEx order) has no
    // return-item fields.
    if (
      isExchange &&
      dto.courierType === 'trax' &&
      !dto.returnItemDescription?.trim()
    ) {
      throw new BadRequestException(
        'Trax exchange needs the item being taken back — add its description.',
      );
    }

    // Hard-guard: a replacement is a new booking, so its courier must be enabled.
    if (!(await this.registry.isBookable(companyId, dto.courierType))) {
      throw new BadRequestException(
        `${dto.courierType} is turned off for new bookings. Re-activate it in Settings → Courier, or pick another courier.`,
      );
    }

    // Resolve the courier's expected city value (numeric id for Trax, canonical
    // name for PostEx). Throws a clean 4xx when the city isn't served — before
    // any booking attempt.
    const cityCode = await this.cityMapping.requireCode(
      companyId,
      dto.courierType,
      dto.city,
    );

    const { credentialId, creds } = await this.registry.requireCredentials(
      companyId,
      dto.courierType,
    );
    const adapter = this.registry.getAdapter(dto.courierType);

    // A stable, human-traceable reference: the order name + the next replacement
    // index for this ticket (e.g. "#1042-R1"). Also drives the suffixed gid.
    // The index is counted over EVERY replacement of the same order (or ticket
    // when there is no order) — two tickets on one order used to both pick #R1,
    // the second insert hit the unique key AFTER the courier booked it, and the
    // consignment was left orphaned at the courier.
    const originalGid = mirror?.shopify_order_gid ?? null;
    const gidBase = originalGid ?? `ticket:${ticket.id}`;
    const prior = await this.prisma.shipment.findMany({
      where: { company_id: companyId, shopify_order_gid: { startsWith: `${gidBase}#R` } },
      select: { shopify_order_gid: true },
    });
    const maxIdx = prior.reduce((m, r) => {
      const n = Number(/#R(\d+)$/.exec(r.shopify_order_gid)?.[1] ?? 0);
      return Number.isFinite(n) && n > m ? n : m;
    }, 0);
    const rIndex = maxIdx + 1;
    const baseName = ticket.linked_order_name || `TICKET-${ticket.ticket_number}`;
    const replacementRef = `${baseName}-R${rIndex}`;
    // Suffixed gid keeps the existing `@@unique([company_id, shopify_order_gid])`
    // intact. When there's no linked order, key off the ticket.
    const suffixedGid = `${gidBase}#R${rIndex}`;

    const codAmount = Math.max(0, Math.round(dto.codAmount));
    const totalPrice =
      mirror?.total_price != null ? Number(mirror.total_price) : undefined;

    // Return-item photo: a manual upload wins; otherwise auto-fetch the product
    // image from Shopify (converted to a courier-accepted format) — no manual
    // work. Only for couriers that use it (Trax), and only when we have a variant.
    let effectiveReturnImage = returnImage;
    if (
      !effectiveReturnImage &&
      isExchange &&
      dto.courierType === 'trax' &&
      dto.returnItemDescription?.trim() &&
      dto.returnItemVariantId?.startsWith('gid://shopify/ProductVariant/')
    ) {
      effectiveReturnImage =
        (await this.resolveReturnImageFromShopify(
          companyId,
          dto.returnItemVariantId,
        )) ?? undefined;
    }

    let trackingNumber: string;
    let bookRaw: unknown;
    let courierRef: string | null = null;
    try {
      const result = await adapter.bookShipment(creds, {
        companyId,
        shopifyOrderName: replacementRef,
        destination: {
          name: dto.name,
          phone: dto.phone,
          city: dto.city,
          cityCode,
          address1: dto.address1,
          address2: dto.address2,
        },
        codAmount,
        itemsDescription: dto.contents,
        pieces: 1,
        email: dto.email ?? mirror?.email ?? undefined,
        totalPrice,
        totalQuantity: Math.max(1, Math.round(dto.sentQuantity ?? 1)),
        // Mark it at the courier as a replacement ONLY for an exchange (PostEx
        // orderType 'Replacement', Trax service_type_id 2). A resend goes as a
        // Normal forward delivery with no return-item leg.
        isReplacement: isExchange,
        returnItem: isExchange && dto.returnItemDescription?.trim()
          ? {
              description: dto.returnItemDescription.trim(),
              quantity: dto.returnItemQuantity ?? 1,
              productTypeId: dto.returnItemProductTypeId,
              image: effectiveReturnImage,
            }
          : undefined,
      });
      trackingNumber = result.trackingNumber;
      courierRef = result.courierRef ?? null;
      bookRaw = result.raw;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.logger.warn(
        `Replacement booking failed (ticket ${dto.ticketId}, ${dto.courierType}): ${msg}`,
      );
      throw new BadRequestException(
        `${COURIER_DISPLAY_NAME[dto.courierType]} booking failed. ${msg}`,
      );
    }

    let shipment;
    try {
     shipment = await this.prisma.shipment.create({
      data: {
        company_id: companyId,
        shopify_order_gid: suffixedGid,
        shopify_order_name: replacementRef,
        original_order_gid: originalGid,
        is_replacement: true,
        replacement_of_ticket_id: ticket.id,
        conversation_id: ticket.conversation_id,
        contact_id: ticket.contact_id,
        courier_type: dto.courierType,
        courier_credential_id: credentialId,
        courier_tracking_number: trackingNumber,
        courier_ref: courierRef,
        courier_city_code: cityCode,
        destination_city: dto.city,
        destination_address: [dto.address1, dto.address2]
          .filter(Boolean)
          .join(', '),
        status: 'booked',
        booked_at: new Date(),
        raw_last_webhook: bookRaw as object,
        created_by_user_id: userId,
      },
     });
    } catch (e) {
      // The courier already booked it — don't leave an orphan consignment.
      if (adapter.cancelShipment) {
        await adapter.cancelShipment(creds, trackingNumber).catch(() => undefined);
      }
      this.logger.warn(
        `Replacement save failed after booking ${trackingNumber} (ticket ${dto.ticketId}); courier cancel attempted: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
      throw new BadRequestException(
        'The replacement could not be saved, so its booking was cancelled at the courier. Please try again.',
      );
    }
    // Booking a replacement is ops work like any booking (ops board +
    // ops commission). Keyed on the suffixed gid, so it never touches the
    // original order's credits or sales.
    void this.attribution.record(companyId, userId, 'booked', { gid: suffixedGid, name: replacementRef }, { force: true });

    // Inventory: the replacement's units leave the shelf (exactly once). The
    // inventory worker maps the variants → master items → the store's default
    // location; a returned replacement later restocks these same units.
    if (dto.sentItems) {
      try {
        const lines = (JSON.parse(dto.sentItems) as Array<{ variantId?: string; quantity?: number }>)
          .filter((l) => typeof l.variantId === 'string' && Number(l.quantity) > 0)
          .slice(0, 50)
          .map((l) => ({ variantId: String(l.variantId), quantity: Math.trunc(Number(l.quantity)) }));
        if (lines.length) {
          await this.jobQueue.enqueue(
            'inventory',
            { kind: 'replacementOut', companyId, shipmentId: shipment.id, lines },
            { dedupKey: `inv2-repl:${shipment.id}` },
          );
        }
      } catch {
        /* malformed — the booking itself stands */
      }
    }

    // Timeline event on the ticket (best-effort — the parcel is already booked).
    await this.prisma.ticketEvent
      .create({
        data: {
          company_id: companyId,
          ticket_id: ticket.id,
          kind: 'replacement_booked',
          actor: 'agent',
          user_id: userId,
          body:
            `${isExchange ? 'Replacement' : 'Re-ship (missing item)'} booked · ` +
            `${COURIER_DISPLAY_NAME[dto.courierType]} · ` +
            `CN ${trackingNumber} · COD ${codAmount} · to ${dto.city}` +
            (dto.contents ? ` · items: ${dto.contents.slice(0, 300)}` : '') +
            (isExchange && dto.returnItemDescription?.trim() ? ` · collect: ${dto.returnItemDescription.trim().slice(0, 300)}` : ''),
        },
      })
      .catch((e) =>
        this.logger.warn(
          `replacement event not written (ticket ${ticket.id}): ${
            e instanceof Error ? e.message : String(e)
          }`,
        ),
      );
    // Ticket follows the parcel: outcome per kind (if none yet) + open -> in progress.
    const outcome = isExchange ? 'replacement_shipped' : 'reshipped_missing';
    try {
      const fresh = await this.prisma.supportTicket.findUnique({
        where: { id: ticket.id },
        select: { status: true, resolution_code: true },
      });
      const data: { updated_at: Date; resolution_code?: string; status?: string } = { updated_at: new Date() };
      const evs: string[] = [];
      if (fresh && !fresh.resolution_code) {
        data.resolution_code = outcome;
        evs.push(isExchange ? 'Outcome: Replacement shipped' : 'Outcome: Re-shipped missing item');
      }
      if (fresh && isOpenStatus(fresh.status) && fresh.status !== 'in_progress') {
        data.status = 'in_progress';
        evs.push('Status: In progress (parcel booked)');
      }
      await this.prisma.supportTicket.update({ where: { id: ticket.id }, data });
      for (const body of evs) {
        await this.prisma.ticketEvent.create({
          data: { company_id: companyId, ticket_id: ticket.id, kind: 'outcome', actor: 'agent', user_id: userId, body },
        });
      }
    } catch (e) {
      this.logger.warn(`ticket ${ticket.id} not updated after replacement: ${(e as Error).message}`);
    }
    this.ticketHooks.emitUpdated(companyId, ticket.id, ticket.conversation_id, 'replacement');

    // Send the customer their new tracking number (best-effort - a closed 24h
    // window / send failure must NEVER fail the booking). Text = the tenant's
    // template for this kind (Settings -> Tickets), not hard-coded.
    const trackingUrl =
      COURIER_TRACKING_URL[dto.courierType]?.(trackingNumber) ?? null;
    try {
      const co = await this.prisma.company.findUnique({
        where: { id: companyId },
        select: { ticket_settings: true, default_country_code: true },
      });
      const st = resolveTicketSettings(co?.ticket_settings, co?.default_country_code);
      await this.inbox.sendMessage(
        companyId,
        ticket.conversation_id,
        {
          type: SendMessageType.text,
          content: fillTemplate(isExchange ? st.replacementText : st.resendText, {
            courier: COURIER_DISPLAY_NAME[dto.courierType],
            tracking: trackingNumber,
            tracking_url: trackingUrl,
            ticket_number: ticket.ticket_number,
            order: ticket.linked_order_name,
          }),
        },
        userId,
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.logger.debug(`replacement tracking not sent (convo ${ticket.conversation_id}): ${msg}`);
      await this.prisma.ticketEvent
        .create({
          data: {
            company_id: companyId,
            ticket_id: ticket.id,
            kind: 'ack_failed',
            actor: 'agent',
            body: `Tracking message not sent to the customer - ${/window/i.test(msg) ? '24h window is closed' : msg}`.slice(0, 500),
          },
        })
        .catch(() => undefined);
    }

    return {
      shipment: {
        id: shipment.id,
        courierType: dto.courierType,
        courierLabel: COURIER_DISPLAY_NAME[dto.courierType],
        trackingNumber,
        trackingUrl,
        status: shipment.status,
      },
    };
  }
}
