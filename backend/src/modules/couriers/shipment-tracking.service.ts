import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { CourierType, ShipmentStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CourierRegistryService } from './courier-registry.service';
import { ShopifyFulfillmentClient } from './shopify-fulfillment-client.service';
import { ShipmentService } from './shipment.service';
import { CourierOpsService } from './courier-ops.service';
import {
  COURIER_DISPLAY_NAME,
  SHIPMENT_STATUS_TO_SHOPIFY_EVENT,
  TERMINAL_SHIPMENT_STATUSES,
} from './couriers.constants';
import { UnmappedCourierStatusError } from './adapters/courier-adapter.interface';
import { isReturnedToShipper } from './adapters/return-status.util';
import { canMoveStatus } from './status-rank';
import { resolveShipperAdviceRequired } from './shipper-advice.util';
import { AddressIssueNotifier } from './address-issue-notifier.service';

/** Columns the advice-detection helper reads off the shipment row. */
interface AdviceInputShipment {
  status: ShipmentStatus;
  attempted_at: Date | null;
  shipper_advice_at: Date | null;
  shipper_advice_required_at: Date | null;
}
/** Columns the advice-detection helper writes back. */
interface AdviceWriteFields {
  attempted_at?: Date;
  shipper_advice_required_at: Date | null;
  shipper_advice_required_raw: string | null;
}

interface NormalizedEvent {
  trackingNumber: string;
  rawStatus: string;
  reason?: string;
}

/** Pulls {trackingNumber, rawStatus, reason} out of each courier's own
 *  webhook payload shape, as observed in the tenant's n8n tracking flows. */
export function normalizeEvent(courierType: CourierType, body: any): NormalizedEvent | null {
  if (courierType === 'postex') {
    if (!body?.trackingNumber || !body?.orderStatus) return null;
    // PostEx signals an RTO via the `returnRequested` BOOLEAN, not via
    // orderStatus (which stays a delivery status like "Attempted" / "En-Route
    // to … warehouse"). This mirrors the tenant's n8n "Sois | PostEx Tracking"
    // `returnRequested` Switch branch — without it a return would map to
    // attempted/in_transit and the RTO automation (blacklist + cancel + archive)
    // would never fire from the webhook. Force a return so mapStatus → 'returned'.
    const isReturn =
      body.returnRequested === true || String(body.returnRequested) === 'true';
    return {
      trackingNumber: String(body.trackingNumber),
      rawStatus: isReturn ? 'Return to Shipper' : String(body.orderStatus),
      reason: body.lastAttemptReason ? String(body.lastAttemptReason) : undefined,
    };
  }
  if (courierType === 'trax') {
    if (!body?.tracking_number || !body?.status) return null;
    return {
      trackingNumber: String(body.tracking_number),
      rawStatus: String(body.status),
      reason: body.status_reason ? String(body.status_reason) : body.reason ? String(body.reason) : undefined,
    };
  }
  if (courierType === 'leopards') {
    // Leopards delivers a batch: { data: [{ cn_number, status, ... }] }.
    // The webhook controller fans out per-item before calling this, so by
    // the time we get here `body` is already a single item.
    const cn = body?.cn_number ?? body?.booked_packet_id;
    if (!cn || !body?.status) return null;
    return {
      trackingNumber: String(cn),
      rawStatus: String(body.status),
      reason: body.reason ? String(body.reason) : undefined,
    };
  }
  if (courierType === 'mnp') {
    // M&P push payload (configured in the M&P portal), e.g.
    // { "TrackingNumber":"565714810000041", "Timestamp":"2026-09-01 10:59:15",
    //   "Status":"Delivered", "Comments":"The shipment has been delivered..." }.
    // Accept common key casings defensively; Status uses the same vocabulary as
    // the CNTracking poll, which mapStatus already covers.
    // Since Nov-2026 M&P pushes snake_case: { tracking_number, status, comments,
    // timestamp } — without `tracking_number` here every push was dropped as an
    // "unrecognized payload" and statuses waited for the (12 h) poll.
    const tn =
      body?.TrackingNumber ??
      body?.trackingNumber ??
      body?.tracking_number ??
      body?.tracking_no ??
      body?.ConsignmentNumber ??
      body?.consignment ??
      body?.CN ??
      body?.cn;
    const st = body?.Status ?? body?.status ?? body?.TrackingStatus;
    if (!tn || !st) return null;
    const cmt = body?.Comments ?? body?.comments ?? body?.TrackingNarration ?? body?.Narration;
    return {
      trackingNumber: String(tn),
      rawStatus: String(st),
      reason: cmt ? String(cmt) : undefined,
    };
  }
  if (courierType === 'rapidxpk') {
    // RapidXpk webhook body AND each item of its `GET /v1/orders?updated_since`
    // change feed share one shape: { order_id:"RXK-…", status, reason, … }.
    if (!body?.order_id || !body?.status) return null;
    return {
      trackingNumber: String(body.order_id),
      rawStatus: String(body.status),
      reason: body.reason ? String(body.reason) : undefined,
    };
  }
  if (courierType === 'tcs') {
    // TCS (Envio → Webhook Setup) push. TCS publishes no payload spec, so accept
    // the field names its tracking API uses (consignmentno / status / code) plus
    // common variants; an unmatched shape falls through to the "unrecognized
    // payload" log so it can be calibrated. The pull sync stays the safety net.
    const b = body?.data && typeof body.data === 'object' ? body.data : body;
    const tn =
      b?.consignmentno ?? b?.consignmentNo ?? b?.ConsignmentNo ?? b?.consignmentNumber ??
      b?.cn ?? b?.CN ?? b?.cnno ?? b?.trackingNumber ?? b?.tracking_number;
    const st = b?.status ?? b?.Status ?? b?.deliverystatus ?? b?.statusdescription ?? b?.description;
    const code = b?.code ?? b?.statuscode ?? b?.StatusCode;
    if (!tn || (!st && !code)) return null;
    const text = String(st ?? code);
    return {
      trackingNumber: String(tn),
      rawStatus: code && st ? `${text} (${String(code).toUpperCase()})` : text,
      reason: b?.remarks ? String(b.remarks) : b?.station ? String(b.station) : undefined,
    };
  }
  if (courierType === 'dex') {
    // DEX (Daraz Express) GLOBAL push: { packageCode, eposSellerId, location,
    // externalOrderId, trackingNumber, processTime (ms), properties (JSON
    // string), status: "domestic_out_for_delivery" }.
    const tn = body?.trackingNumber ?? body?.tracking_number;
    if (!tn || !body?.status) return null;
    let props: any = body?.properties;
    if (typeof props === 'string') {
      try {
        props = JSON.parse(props);
      } catch {
        props = null;
      }
    }
    const reason = [body?.reasonCode, props?.reason, props?.failReason, body?.location]
      .map((v) => (v == null ? '' : String(v).trim()))
      .filter(Boolean)
      .join(' · ');
    return {
      trackingNumber: String(tn),
      rawStatus: String(body.status),
      reason: reason || undefined,
    };
  }
  if (courierType === 'rocket') {
    // Rocket's status-webhook payload isn't in the published API doc, so accept
    // the common key spellings for the tracking ref and status. `shipped_ref`
    // is Rocket's own tracking id (what a CodesApp-booked Rocket shipment
    // stores). Unmatched shapes fall through to the "unrecognized payload" log
    // in handleWebhookItem so we can calibrate against a real sample.
    const tn =
      body?.tracking_number ??
      body?.trackingno ??
      body?.trackingnos ??
      body?.shipped_ref ??
      body?.shippedref ??
      body?.cn_no ??
      body?.cn;
    const st =
      body?.status ??
      body?.current_status ??
      body?.delivery_status ??
      body?.order_status ??
      body?.tracking_status;
    if (!tn || !st) return null;
    return {
      trackingNumber: String(tn),
      rawStatus: String(st),
      reason: body?.reason
        ? String(body.reason)
        : body?.remarks
          ? String(body.remarks)
          : body?.description
            ? String(body.description)
            : undefined,
    };
  }
  return null;
}

@Injectable()
export class ShipmentTrackingService {
  private readonly logger = new Logger(ShipmentTrackingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: CourierRegistryService,
    private readonly shopify: ShopifyFulfillmentClient,
    private readonly addressIssueNotifier: AddressIssueNotifier,
    private readonly shipments: ShipmentService,
    private readonly courierOps: CourierOpsService,
  ) {}

  /** Entry point for the per-tenant courier webhook. Never throws on a
   *  business-logic issue (unmapped status, unknown tracking number) — those
   *  are logged + surfaced via last_courier_status_raw, not 500s, so a
   *  courier's retry-on-error behavior doesn't hammer us. */
  async handleWebhookItem(
    companyId: number,
    courierType: CourierType,
    rawItem: unknown,
  ): Promise<void> {
    // Rocket (aggregator) reroute: when a parcel is reassigned to a different
    // carrier it gets a NEW tracking ref and Rocket sends a status-less event —
    // {message:"…rerouted…new tracking number", old_shipped_ref, current_shipped_ref}.
    // We must re-point the shipment's tracking number to the new ref, otherwise
    // every later status webhook (which references the new ref) matches no
    // shipment and the parcel freezes at its last status. Handle it before
    // normalizeEvent (which requires a `status` and would drop this).
    if (courierType === 'rocket') {
      const handled = await this.handleRocketReroute(companyId, rawItem);
      if (handled) return;
    }

    const event = normalizeEvent(courierType, rawItem);
    if (!event) {
      this.logger.warn(
        `Unrecognized ${courierType} webhook payload shape (company ${companyId}): ${JSON.stringify(rawItem).slice(0, 300)}`,
      );
      return;
    }

    let shipment = await this.prisma.shipment.findFirst({
      where: {
        company_id: companyId,
        courier_type: courierType,
        courier_tracking_number: event.trackingNumber,
      },
    });
    // Rocket hands some parcels to another carrier (KI… / LE… refs) and the
    // separate "rerouted" event does not always arrive. Every push carries
    // Rocket's own order id (`orders`), which survives the handover — match
    // on it and re-point the shipment to the new ref.
    if (!shipment && courierType === 'rocket') {
      shipment = await this.relinkRocketByOrderId(companyId, event.trackingNumber, rawItem);
    }
    if (!shipment) {
      this.logger.warn(
        `No shipment found for ${courierType} tracking ${event.trackingNumber} (company ${companyId}).`,
      );
      return;
    }
    // Keep Rocket's order id on the row so a later handover can be matched
    // even after raw_last_webhook has been overwritten.
    if (courierType === 'rocket' && !shipment.courier_ref) {
      const rocketOrderId = String((rawItem as any)?.orders ?? '').trim();
      if (/^\d{3,20}$/.test(rocketOrderId)) {
        await this.prisma.shipment
          .update({ where: { id: shipment.id }, data: { courier_ref: rocketOrderId } })
          .catch(() => undefined);
      }
    }

    const adapter = this.registry.getAdapter(courierType);

    // Idempotency against OUR OWN status, not a Shopify field value (the
    // tenant's n8n Leopards flow compared against a Shopify field that's
    // never actually populated the way it assumed, likely re-firing its
    // failure side-effects on every webhook redelivery).
    //
    // EXCEPTION: a COMPLETED physical return always wins, even over a terminal
    // status. A parcel that failed / was marked not_delivered can still be
    // handed back to the shipper afterwards; that final "Returned to shipper"
    // must be allowed through so it lands in the Returned tab and drives the
    // receive-flow. Only this specific promotion bypasses the terminal guard.
    if (TERMINAL_SHIPMENT_STATUSES.includes(shipment.status) || shipment.received_at) {
      const promotesToReturned =
        shipment.status !== 'returned' &&
        !shipment.received_at &&
        isReturnedToShipper(event.rawStatus);
      if (!promotesToReturned) return;
    }

    let mapped;
    try {
      mapped = adapter.mapStatus(event.rawStatus);
    } catch (err) {
      if (err instanceof UnmappedCourierStatusError) {
        await this.prisma.shipment.update({
          where: { id: shipment.id },
          data: { last_courier_status_raw: event.rawStatus, raw_last_webhook: rawItem as object },
        });
        this.logger.warn(
          `${err.message} (shipment ${shipment.id}) — flagged as needs-attention instead of dropped.`,
        );
        return;
      }
      throw err;
    }

    // IGNORE a courier 'cancelled' status entirely — do not process it at all.
    // Cancelling a booking is a DELIBERATE human action via the Cancel-booking
    // button (CourierOpsService.cancelBooking), which cancels at the courier,
    // unfulfils Shopify, and DELETES the shipment row to free the order for
    // re-booking. Cancelling at the courier makes it echo a 'cancelled' tracking
    // webhook back; processing that echo would re-stamp shipment.status='cancelled'
    // (a terminal state) and re-lock the order — blocking both the button's own
    // terminal guard and re-booking. Trax exposes a single 'cancelled' status with
    // no way to distinguish a booking-cancel, so we simply never populate it.
    // Every OTHER status is processed normally below.
    if (mapped === 'cancelled') {
      // EXCEPTION — RapidXpk: it confirms every order with the customer itself
      // and can cancel BEFORE the rider takes it. That is a real courier-side
      // decision (not an echo of ours: our own cancel deletes the row first, so
      // its echo never finds a shipment). Release the order back to To-book —
      // unfulfil Shopify, strip tags, delete the row — exactly what the
      // Cancel-booking button does, minus the courier call.
      if (courierType === 'rapidxpk') {
        await this.releaseCourierCancelled(companyId, shipment.id, shipment.status);
      }
      return;
    }

    // Forward-only (status-rank.ts): a received parcel is locked, a delivered
    // parcel whose COD was paid never becomes a return automatically, and an
    // in-flight parcel never drops back to booked. Keep the raw text so the
    // drawer shows what the courier said.
    if (
      !canMoveStatus(shipment.status, mapped, {
        receivedAt: shipment.received_at,
        settledAt: shipment.courier_settled_at,
      })
    ) {
      await this.prisma.shipment.update({
        where: { id: shipment.id },
        data: { last_courier_status_raw: event.rawStatus, raw_last_webhook: rawItem as object },
      });
      this.logger.warn(
        `${courierType} ${event.trackingNumber}: ignored ${shipment.status} -> ${mapped} (forward-only rule, shipment ${shipment.id}).`,
      );
      return;
    }

    // A courier "bad address" reason. We still notify the customer to confirm it,
    // but only a NOT-YET-BOOKED parcel becomes a pre-booking 'address_issue' hold.
    // Courier webhooks only ever fire AFTER booking, so on a booked parcel this is
    // a delivery exception — keep the mapped status (attempted/failed) so it stays
    // in the courier pipeline (payments, Attempted/Failed tab) instead of landing
    // in the pre-booking Address-issue tab (the "already-fulfilled under address
    // issue" bug).
    const addressReason = !!(
      event.reason && adapter.isAddressIssueReason?.(event.reason)
    );
    const setAddressHold = addressReason && !shipment.courier_tracking_number;

    // Same-status de-dup: many in-flight hops map to the SAME status (PostEx
    // fires several "En-Route to {N} warehouse" events that all → in_transit).
    // If the mapped status is UNCHANGED (and it's not an address-issue
    // transition), just refresh the raw status text + last webhook and SKIP the
    // Shopify push — re-pushing an identical IN_TRANSIT fulfillment event on
    // every hop is redundant noise (and re-triggers Shopify's own update webhook
    // → the WhatsApp delivery template). Mirrors the status-sync's
    // `mapped === s.status` skip.
    if (mapped === shipment.status && !setAddressHold) {
      await this.prisma.shipment.update({
        where: { id: shipment.id },
        data: {
          last_courier_status_raw: event.rawStatus,
          raw_last_webhook: rawItem as object,
          ...(mapped === 'attempted' || mapped === 'failed'
            ? { last_status_reason: event.reason ?? shipment.last_status_reason ?? null }
            : {}),
          // Re-evaluate shipper advice even when the status is unchanged — a
          // parcel already 'attempted' is exactly where a LATER advice signal
          // (e.g. Trax "Shipper Advise Requested") lands, and it maps to the
          // same 'attempted' status.
          ...this.computeAdviceFields(courierType, mapped, event.rawStatus, event.reason, shipment),
        },
      });
      return;
    }

    // Keep a human reason for attempted/failed rows so agents see WHY. Clear it
    // once the parcel moves on to a clean status.
    const reasonUpdate =
      mapped === 'attempted' || mapped === 'failed'
        ? { last_status_reason: event.reason ?? shipment.last_status_reason ?? null }
        : { last_status_reason: null };

    await this.prisma.shipment.update({
      where: { id: shipment.id },
      data: setAddressHold
        ? {
            status: 'address_issue',
            address_issue_reason: event.reason,
            address_issue_notified_at: new Date(),
            last_courier_status_raw: event.rawStatus,
            last_status_reason: event.reason ?? null,
            raw_last_webhook: rawItem as object,
            // A parcel moving to an address hold is not awaiting advice.
            shipper_advice_required_at: null,
            shipper_advice_required_raw: null,
          }
        : {
            status: mapped,
            last_courier_status_raw: event.rawStatus,
            raw_last_webhook: rawItem as object,
            delivered_at: mapped === 'delivered' ? new Date() : undefined,
            // Stamp the fail time on the transition INTO failed (the same-status
            // dedup above guarantees we only reach here on a real status change),
            // so orders-analytics can bucket failed deliveries by when they failed.
            failed_at: mapped === 'failed' ? new Date() : undefined,
            ...reasonUpdate,
            // Detect/clear the shipper-advice-required flag on this transition
            // (sets attempted_at on entry to 'attempted'; clears the flag when
            // the parcel moves off 'attempted').
            ...this.computeAdviceFields(courierType, mapped, event.rawStatus, event.reason, shipment),
          },
    });

    // First FAILED delivery → early-warning blacklist TAG (contact + Shopify
    // customer), no cancel/archive. The same-status dedup above guarantees we
    // only reach here on a real transition, so this fires once per parcel when it
    // first fails (NOT on 'attempted', NOT on 'returned').
    if (mapped === 'failed' && !addressReason) {
      void this.shipments.tagBlacklistOnFailed(companyId, shipment.id);
    }

    // Courier reported a bad address → ask the customer to confirm it, via
    // the same gated proactive-template path every other delivery
    // notification uses (event key `address_issue`). Non-blocking.
    // Ask the customer to confirm the address whenever a courier flags it —
    // whether or not the parcel is already booked.
    if (addressReason) {
      void this.addressIssueNotifier.notify(shipment.id);
    }
    // A pre-booking hold has no Shopify fulfillment to push — stop here. A booked
    // parcel (now attempted/failed) falls through to the normal Shopify push.
    if (setAddressHold) {
      return;
    }

    // Parcel returned (RTO): the shipment status is now 'returned' (set above),
    // so it lands in the Returned tab — and we STOP there. We deliberately do
    // NOT auto-cancel / archive / blacklist on a courier return signal alone.
    // That destructive step happens ONLY when a human marks the parcel
    // "received" (processReturn via the mark-received action). A Shopify-side
    // cancel still mirrors back into CodesApp via the order sync. No Shopify
    // fulfillment-event is pushed for a return (there is no such event).
    if (mapped === 'returned') {
      return;
    }

    const shopifyEventStatus = SHIPMENT_STATUS_TO_SHOPIFY_EVENT[mapped];
    if (!shopifyEventStatus) return; // internal-only state, no Shopify event

    // Resolve the Shopify fulfillment GID. Most shipments were created OUTSIDE
    // the booking job (reconcile/import, or fulfilled in n8n), so
    // shopify_fulfillment_gid is null — which used to silently drop this push
    // and leave Shopify stale. That's the root cause of "Leopards statuses not
    // up to date in Shopify": Leopards webhooks land here FIRST, advance our DB,
    // and (without a stored GID) never reached Shopify; the later pull-sync then
    // saw no change and also skipped. Look the GID up live (same source the sync
    // uses) and persist it, so this and every future webhook can push. A null
    // result means the order genuinely has no Shopify fulfillment yet → skip
    // (unchanged behaviour, no regression).
    let fulfillmentGid = shipment.shopify_fulfillment_gid;
    if (!fulfillmentGid) {
      fulfillmentGid = await this.shopify
        .getFulfillmentGid(companyId, shipment.shopify_order_gid, shipment.shopify_store_id)
        .catch(() => null);
      if (fulfillmentGid) {
        await this.prisma.shipment
          .update({
            where: { id: shipment.id },
            data: { shopify_fulfillment_gid: fulfillmentGid },
          })
          .catch(() => undefined);
      }
    }
    if (!fulfillmentGid) return; // order not fulfilled in Shopify yet

    await this.shopify.createFulfillmentEvent(
      companyId,
      fulfillmentGid,
      shopifyEventStatus,
      event.reason,
      shipment.shopify_store_id,
    );
    // Once fulfillmentEventCreate lands, Shopify's own fulfillments/update
    // webhook fires routeDeliveryNotification -> the tenant's configured
    // WhatsApp delivery template for this event — no extra send code needed
    // here (see ShopifyService.DELIVERY_EVENTS / ShopifyOrderConfig.
    // delivery_notifications).
  }

  /**
   * A courier cancelled a parcel on ITS side before dispatch (RapidXpk only).
   * Frees the order back to To-book via the same path as the Cancel-booking
   * button, skipping the courier call (it's already cancelled there). Only for
   * pre-dispatch shipments — a cancel can't legitimately follow a pickup.
   * Public so the pull-sync path can reuse it. Never throws.
   */
  async releaseCourierCancelled(
    companyId: number,
    shipmentId: number,
    currentStatus: ShipmentStatus,
  ): Promise<boolean> {
    if (!['booked', 'ready_for_pickup'].includes(currentStatus)) {
      this.logger.warn(
        `Courier cancelled shipment ${shipmentId} but it is '${currentStatus}' (past pickup) — left as is.`,
      );
      return false;
    }
    try {
      await this.courierOps.cancelBooking(companyId, shipmentId, { skipCourierCancel: true });
      this.shipments.notifyOrdersChanged(companyId);
      this.logger.log(`Courier-side cancel → shipment ${shipmentId} released to To-book (company ${companyId}).`);
      return true;
    } catch (err) {
      this.logger.warn(
        `Releasing courier-cancelled shipment ${shipmentId} failed: ${(err as Error)?.message ?? err}`,
      );
      return false;
    }
  }

  /**
   * Detect + apply a Rocket reroute event (parcel reassigned a new tracking
   * ref). Returns true when the event WAS a reroute (so the caller stops).
   * Idempotent: if the shipment already carries the new ref, it's a no-op.
   * Never throws — a reroute we can't match is logged, not 500'd.
   */
  /**
   * A Rocket push whose tracking ref matches no shipment: find the shipment by
   * Rocket's order id (`orders` in every push; kept in `courier_ref`, or in the
   * last stored push) and move it to the new ref. Returns the updated row, or
   * null when the order id is missing / unknown / ambiguous.
   */
  private async relinkRocketByOrderId(
    companyId: number,
    newRef: string,
    rawItem: unknown,
  ) {
    const orderId = String((rawItem as any)?.orders ?? (rawItem as any)?.order_id ?? '').trim();
    if (!/^\d{3,20}$/.test(orderId)) return null;
    const rows = await this.prisma.$queryRaw<{ id: number; ref: string | null }[]>`
      SELECT id, courier_tracking_number AS ref FROM shipments
       WHERE company_id = ${companyId} AND courier_type = 'rocket'
         AND (courier_ref = ${orderId}
              OR (booked_at > NOW() - INTERVAL 120 DAY
                  AND JSON_UNQUOTE(JSON_EXTRACT(raw_last_webhook, '$.orders')) = ${orderId}))
       LIMIT 2`;
    if (rows.length !== 1) {
      if (rows.length > 1) {
        this.logger.warn(`Rocket order ${orderId} matches several shipments (company ${companyId}); not relinked.`);
      }
      return null;
    }
    const { id, ref: oldRef } = rows[0];
    const updated = await this.prisma.shipment.update({
      where: { id },
      data: {
        courier_tracking_number: newRef,
        courier_ref: orderId,
        last_courier_status_raw: `rerouted:${oldRef}->${newRef}`,
      },
    });
    this.logger.log(
      `Rocket handover relinked by order ${orderId}: shipment ${id} ref ${oldRef}→${newRef} (company ${companyId}).`,
    );
    return updated;
  }

  private async handleRocketReroute(
    companyId: number,
    rawItem: unknown,
  ): Promise<boolean> {
    const b = rawItem as any;
    const oldRef = b?.old_shipped_ref ?? b?.old_shippedref ?? b?.old_ref;
    const newRef =
      b?.current_shipped_ref ?? b?.current_shippedref ?? b?.new_shipped_ref;
    // Only treat as a reroute when both refs are present and actually differ.
    if (!oldRef || !newRef || String(oldRef) === String(newRef)) return false;

    const shipment = await this.prisma.shipment.findFirst({
      where: {
        company_id: companyId,
        courier_type: 'rocket',
        courier_tracking_number: String(oldRef),
      },
    });
    if (!shipment) {
      // Already re-linked (new ref) or never ours — nothing to do, but it WAS a
      // reroute event, so don't fall through to the "unrecognized payload" warn.
      const already = await this.prisma.shipment.findFirst({
        where: {
          company_id: companyId,
          courier_type: 'rocket',
          courier_tracking_number: String(newRef),
        },
        select: { id: true },
      });
      if (!already) {
        this.logger.warn(
          `Rocket reroute for unknown ref ${oldRef}→${newRef} (company ${companyId}).`,
        );
      }
      return true;
    }

    await this.prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        courier_tracking_number: String(newRef),
        last_courier_status_raw: `rerouted:${oldRef}->${newRef}`,
        raw_last_webhook: rawItem as object,
      },
    });
    this.logger.log(
      `Rocket reroute applied: shipment ${shipment.id} ref ${oldRef}→${newRef} (company ${companyId}).`,
    );
    return true;
  }

  /**
   * Compute the advice-required fields (shipper_advice_required_at/_raw +
   * attempted_at) for a status update. Shared by the same-status dedup branch
   * and the main update branch so detection runs on EVERY attempted event, not
   * only on a status change — the whole point is that advice arrives AFTER the
   * attempt, while the parcel is already 'attempted'. A non-attempted status
   * clears the flag (parcel left the Shipper-advice tab). Never throws.
   */
  private computeAdviceFields(
    courierType: CourierType,
    mapped: ShipmentStatus,
    rawStatus: string,
    reason: string | undefined,
    shipment: AdviceInputShipment,
  ): AdviceWriteFields {
    const enteringAttempted = mapped === 'attempted';
    const attemptedAt = enteringAttempted
      ? shipment.attempted_at ?? new Date()
      : shipment.attempted_at;
    const adapter = this.registry.getAdapter(courierType);
    const explicit = enteringAttempted
      ? !!adapter.isAwaitingShipperAdvice?.(rawStatus, reason)
      : false;
    const res = resolveShipperAdviceRequired({
      status: mapped,
      rawStatus,
      attemptedAt: attemptedAt ?? null,
      adviceSentAt: shipment.shipper_advice_at,
      explicit,
    });
    const data: AdviceWriteFields = {
      // Keep the FIRST-detected time stable across subsequent polls.
      shipper_advice_required_at: res.required
        ? shipment.shipper_advice_required_at ?? new Date()
        : null,
      shipper_advice_required_raw: res.required ? res.raw : null,
    };
    // Stamp attempted_at once, on entry into 'attempted'.
    if (enteringAttempted && !shipment.attempted_at) data.attempted_at = attemptedAt ?? new Date();
    return data;
  }

  /** "Redeliver" = a re-attempt shipper advice on an in-flight parcel. Now
   *  courier-agnostic (delegates to the adapter's sendShipperAdvice). */
  async redeliver(companyId: number, shipmentId: number): Promise<void> {
    await this.sendShipperAdvice(
      companyId,
      shipmentId,
      'reattempt',
      'Customer confirmed address, please redeliver.',
    );
  }

  /**
   * Send shipper advice (request a re-attempt or a return) on an attempted
   * parcel — works for any courier whose adapter implements sendShipperAdvice
   * (PostEx/Trax/Leopards; Rocket has none). Records what was sent + advances
   * a re-attempt to in_transit so the courier's own webhooks keep moving it.
   */
  async sendShipperAdvice(
    companyId: number,
    shipmentId: number,
    action: 'return' | 'reattempt',
    remarks: string,
  ): Promise<{ ok: boolean; reference?: string }> {
    const shipment = await this.prisma.shipment.findFirst({
      where: { id: shipmentId, company_id: companyId },
    });
    if (!shipment || !shipment.courier_tracking_number) {
      throw new NotFoundException('Shipment not found or not yet booked.');
    }
    // Advice only makes sense while a delivery attempt is open with the
    // courier — never after delivery or once the parcel is back with us.
    if (shipment.received_at || !['attempted', 'failed'].includes(shipment.status)) {
      throw new BadRequestException(
        shipment.received_at
          ? 'This parcel is already back with you — no advice needed.'
          : `Shipper advice is only for attempted or failed parcels (this one is ${shipment.status}).`,
      );
    }
    const adapter = this.registry.getAdapter(shipment.courier_type);
    if (!adapter.sendShipperAdvice) {
      throw new BadRequestException(
        `Shipper advice isn't available for ${COURIER_DISPLAY_NAME[shipment.courier_type]} yet.`,
      );
    }
    const { creds } = await this.registry.requireCredentials(companyId, shipment.courier_type);
    const { ok, raw, reference } = await adapter.sendShipperAdvice(
      creds,
      shipment.courier_tracking_number,
      action,
      remarks,
    );
    if (!ok) {
      throw new BadRequestException(
        `Courier rejected the shipper advice: ${JSON.stringify(raw).slice(0, 200)}`,
      );
    }
    // Rocket (and any courier that files this as a complaint) hands back a
    // reference — e.g. Rocket's "Complaint Id". It's the ONLY way to find the
    // request in the courier portal (it never shows on the shipment itself), so
    // log it and fold it into the stored remarks for the operator.
    if (reference) {
      this.logger.log(
        `Shipper advice (${action}) filed for shipment ${shipment.id} ` +
          `[${COURIER_DISPLAY_NAME[shipment.courier_type]}] ref ${shipment.courier_tracking_number} ` +
          `→ courier reference ${reference} (company ${companyId}).`,
      );
    }
    const storedRemarks =
      [remarks?.trim(), reference ? `[Complaint #${reference}]` : null]
        .filter(Boolean)
        .join(' ') || null;
    await this.prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        shipper_advice_status: action,
        shipper_advice_remarks: storedRemarks,
        shipper_advice_at: new Date(),
        // The operator has acted → the parcel leaves the Shipper-advice tab.
        shipper_advice_required_at: null,
        shipper_advice_required_raw: null,
        // A re-attempt puts the parcel back in flight; a return request leaves
        // the status as-is (the courier's webhook will report the return).
        ...(action === 'reattempt'
          ? { status: 'in_transit' as const, address_confirmed_at: new Date() }
          : {}),
      },
    });
    return { ok: true, reference };
  }

  /**
   * Bulk shipper advice — post ONE decision (re-attempt / return) + shared
   * remarks to many flagged parcels at once. Each parcel is an independent
   * courier API call, so this is per-parcel, never all-or-nothing: a courier
   * rejection or an unsupported courier (RapidXpk / manual — no shipper-advice API)
   * is recorded and skipped, never fails the batch. Reuses the single
   * `sendShipperAdvice` path per parcel so behaviour stays identical.
   */
  async bulkShipperAdvice(
    companyId: number,
    params: {
      shipmentIds: number[];
      action: 'return' | 'reattempt';
      remarks: string;
    },
  ): Promise<{
    sent: number;
    rejected: number;
    skipped: number;
    notFound: number;
    rejectedOrders: string[];
    skippedCouriers: string[];
  }> {
    const ids = [
      ...new Set((params.shipmentIds ?? []).filter((n) => Number.isFinite(n))),
    ].slice(0, 500);
    if (!ids.length) throw new BadRequestException('No parcels selected.');

    const shipments = await this.prisma.shipment.findMany({
      where: { company_id: companyId, id: { in: ids } },
      select: {
        id: true,
        courier_type: true,
        courier_tracking_number: true,
        shopify_order_name: true,
      },
    });

    let sent = 0;
    const rejectedOrders: string[] = [];
    const skippedCouriers = new Set<string>();
    let skipped = 0;
    const notFound = ids.length - shipments.length;

    for (const s of shipments) {
      const label = s.shopify_order_name ?? s.courier_tracking_number ?? `#${s.id}`;
      // Courier without a shipper-advice API (RapidXpk, manual) → skip + report.
      let supported = false;
      try {
        supported = !!this.registry.getAdapter(s.courier_type)?.sendShipperAdvice;
      } catch {
        supported = false; // 'manual' has no adapter at all
      }
      if (!supported) {
        skipped++;
        skippedCouriers.add(COURIER_DISPLAY_NAME[s.courier_type] ?? s.courier_type);
        continue;
      }
      try {
        await this.sendShipperAdvice(companyId, s.id, params.action, params.remarks);
        sent++;
      } catch (err) {
        rejectedOrders.push(label);
        this.logger.warn(
          `bulkShipperAdvice: ${label} (company ${companyId}) failed: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    return {
      sent,
      rejected: rejectedOrders.length,
      skipped,
      notFound,
      rejectedOrders: rejectedOrders.slice(0, 50),
      skippedCouriers: [...skippedCouriers],
    };
  }
}
