import { Injectable, Logger } from '@nestjs/common';
import { CourierType, ShipmentStatus } from '@prisma/client';
import {
  BookShipmentInput,
  BookShipmentResult,
  CourierAdapter,
  CourierLabelResult,
  GenerateLoadsheetResult,
  ShipperAdviceAction,
  TrackingCheckpoint,
  UnmappedCourierStatusError,
} from './courier-adapter.interface';
import { isReturnedToShipper } from './return-status.util';

export interface RocketCredentials {
  clientId: string;
  token: string;
  /** Optional store id (Rocket "client_store_id" — Stores section in portal). */
  storeId?: string;
  /**
   * Rocket is a MULTI-CARRIER AGGREGATOR: every booking must name the carrier
   * it should route to via `shipment_services`
   * (1=TCS, 21=TRAX, 3=LEO, 17=POSTEX, 'rocket'=Rocket's own delivery, plus
   * RIDER/CALL). Configurable per tenant; defaults to 'rocket'.
   */
  service?: string;
  /** "1" allows the customer to open the parcel before paying, "0" doesn't. */
  openAllow?: string;
  // ── Slip-only fields (not sent to Rocket; used to print the in-app CodesApp
  //    slip, which replaces Rocket's /pdfapi label). Shipper name = company. ──
  /** Shipper contact phone shown on the slip. */
  pickupPhone?: string;
  /** Shipper pickup address shown on the slip (falls back to company address). */
  pickupAddress?: string;
  /** Origin/From city shown on the slip (e.g. "KARACHI"). */
  originCity?: string;
  /** Customer Ref printed on the slip (falls back to the company name). */
  customerRef?: string;
  /**
   * '0' = print Rocket's ORIGINAL label (/pdfapi) as before; anything else
   * (incl. unset) = print the CodesApp-designed slip. Default on.
   */
  codesappSlip?: string;
}

// No trailing slash — paths add their own single '/'. (The Postman doc shows a
// double slash purely because its base-URL variable ended in '/'; the same
// server serves the single-slash endpoints too, so single is safe.)
const BASE_URL = 'https://client.rocketcourier.pk';
const DEFAULT_SERVICE = 'rocket'; // Rocket's own delivery service (default)
// Rocket's /bookingapi is slow and occasionally leaves the HTTP reply hanging
// AFTER it has already created the consignment — a short deadline aborts those,
// so the parcel shows booked on Rocket's portal but errored in CodesApp.
const TIMEOUT_MS = 30_000;
// Booking recovery: Rocket dedupes on client_order_id, so re-POSTing /bookingapi
// for the same order returns the SAME consignment (never a duplicate). We exploit
// that to recover a LOST reply — the create already happened server-side; the
// retry just needs one reply to land and hand us back the tracking number. This
// recovers within seconds (inside the live progress modal's window) instead of
// relying on the job queue's 1m/5m/30m backoff — the reason parcels were booked
// on the portal yet stuck as "Booking failed" in CodesApp.
const BOOKING_MAX_ATTEMPTS = 3;
const BOOKING_RETRY_DELAY_MS = 1_500;
// Rocket's server flaps at the connection/TLS layer (undici gives up at its
// ~10s connect timeout with "fetch failed"; a good attempt can still take
// ~16s). The tracking + slip/label endpoints are IDEMPOTENT READS, so a fresh
// retry — each a new connection chance — safely turns a flapped attempt into a
// success (proven: /pdfapi failed twice then returned a valid 28KB PDF). Without
// this a single unlucky attempt shows "No tracking history" / "could not fetch
// any slip" even though the endpoint works.
const READ_MAX_ATTEMPTS = 3;
const READ_RETRY_DELAY_MS = 1_000;

function bookingSleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * A transient transport failure — the request left but the reply was lost
 * (undici "fetch failed" = ECONNRESET/socket hang up/DNS; AbortError = our
 * deadline fired). The consignment may well have been created, so a dedup-safe
 * retry can still recover it. Distinct from a VALID error reply (bad city, auth)
 * which is a permanent rejection and must NOT be retried.
 */
function isTransientTransportError(err: unknown): boolean {
  if ((err as { name?: string })?.name === 'AbortError') return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /aborted|fetch failed|network|socket hang ?up|terminated|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|UND_ERR/i.test(
    msg,
  );
}

/**
 * Rocket status vocabulary — calibrated against real /trackingapi responses
 * (e.g. "Order Created", "Picked", "Arrived at Origin Hub", "Out for Delivery").
 * mapStatus uses ordered substring checks (its statuses are free-text phrases,
 * not a fixed enum). Anything unrecognized throws (never guesses), same
 * discipline as the other 3 adapters.
 */

@Injectable()
export class RocketAdapter implements CourierAdapter {
  readonly type: CourierType = 'rocket';
  private readonly logger = new Logger(RocketAdapter.name);

  private async post(path: string, body: Record<string, unknown>): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      return await fetch(`${BASE_URL}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private auth(creds: RocketCredentials): { clients: string; token: string } {
    return { clients: creds.clientId, token: creds.token };
  }

  /**
   * Retry an IDEMPOTENT operation on a transient transport failure only (lost
   * connection / abort). A valid error reply (thrown by the caller after reading
   * the response) is NOT a transport error, so it breaks the loop immediately.
   * Used for the read endpoints against Rocket's flaky connection layer.
   */
  private async withTransportRetry<T>(
    label: string,
    fn: () => Promise<T>,
    attempts = READ_MAX_ATTEMPTS,
  ): Promise<T> {
    let lastErr: unknown;
    for (let i = 1; i <= attempts; i++) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        if (i < attempts && isTransientTransportError(err)) {
          this.logger.warn(
            `Rocket ${label} transport error (attempt ${i}/${attempts}): ` +
              `${err instanceof Error ? err.message : String(err)} — retrying.`,
          );
          await bookingSleep(READ_RETRY_DELAY_MS);
          continue;
        }
        throw err;
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(`Rocket ${label} failed.`);
  }

  async bookShipment(
    creds: RocketCredentials,
    input: BookShipmentInput,
  ): Promise<BookShipmentResult> {
    const body: Record<string, unknown> = {
      ...this.auth(creds),
      name: input.destination.name,
      mobile: input.destination.phone.replace(/[^\d+]/g, ''),
      // Resolved Rocket city id (via CityMappingService), never raw free text.
      city: input.destination.cityCode,
      address: [input.destination.address1, input.destination.address2]
        .filter(Boolean)
        .join(', '),
      details: input.itemsDescription || 'Order',
      // qty = total units across the order's line items (falls back to pieces).
      qty: String(
        Math.max(1, Math.round(input.totalQuantity != null ? input.totalQuantity : input.pieces)),
      ),
      weight: '1',
      total: String(Math.max(0, Math.round(input.codAmount))),
      source: 'CodesApp',
      open_allow: creds.openAllow ?? '0',
      shipment_services: creds.service || DEFAULT_SERVICE,
      client_order_id: input.shopifyOrderName,
      client_store_id: creds.storeId ?? '',
    };

    // Dedup-safe retry loop (see BOOKING_MAX_ATTEMPTS): retry ONLY on a lost
    // reply (transient transport failure). A valid HTTP reply — even an error
    // one — is a real answer and breaks the loop immediately (no retry).
    let lastErr: unknown;
    for (let attempt = 1; attempt <= BOOKING_MAX_ATTEMPTS; attempt++) {
      try {
        const res = await this.post('/bookingapi', body);
        const raw = await res.json().catch(() => ({}));
        const trackingNumber = extractTracking(raw);
        if (!res.ok || !trackingNumber) {
          // Valid reply that isn't a booking — a permanent rejection (bad city,
          // auth, duplicate-with-no-ref). Do NOT retry; surface it as-is.
          throw new Error(`Rocket booking failed: ${JSON.stringify(raw)}`);
        }
        if (attempt > 1) {
          this.logger.log(
            `Rocket booking recovered on attempt ${attempt} for ${input.shopifyOrderName} (tracking ${trackingNumber}).`,
          );
        }
        return {
          trackingNumber: String(trackingNumber),
          // Rocket returns its own customer-facing tracking URL — prefer it (n8n
          // does the same) over the constructed one.
          trackingUrl: extractTrackingUrl(raw),
          raw,
        };
      } catch (err) {
        lastErr = err;
        // Only a lost reply is retryable (the create may have landed on Rocket).
        if (attempt < BOOKING_MAX_ATTEMPTS && isTransientTransportError(err)) {
          this.logger.warn(
            `Rocket booking transport error (attempt ${attempt}/${BOOKING_MAX_ATTEMPTS}) for ` +
              `${input.shopifyOrderName}: ${err instanceof Error ? err.message : String(err)} — ` +
              `retrying (Rocket dedupes on client_order_id, so this recovers the same consignment).`,
          );
          await bookingSleep(BOOKING_RETRY_DELAY_MS);
          continue;
        }
        throw err;
      }
    }
    // Unreachable (loop either returns or throws), but satisfies the type checker.
    throw lastErr instanceof Error ? lastErr : new Error('Rocket booking failed.');
  }

  /**
   * Rocket has NO manifest/load-sheet API. Return NO pdfBuffer so the loadsheet
   * service builds our own dispatch manifest (parcels table) instead — the
   * /pdfapi endpoint returns LABELS, not a loadsheet, and surfacing labels as the
   * loadsheet was wrong. Labels are still available via "Download slips".
   */
  async generateLoadsheet(
    _creds: RocketCredentials,
    trackingNumbers: string[],
  ): Promise<GenerateLoadsheetResult> {
    return {
      loadsheetId: `rocket-manifest-${trackingNumbers.length}`,
      pdfBuffer: undefined,
      raw: null,
    };
  }

  /** Shipping labels (airway bills) for this courier's parcels, via /pdfapi. */
  async getLabels(
    creds: RocketCredentials,
    trackingNumbers: string[],
  ): Promise<CourierLabelResult> {
    const pdfBuffer = await this.fetchLabelPdf(creds, trackingNumbers);
    return { pdfBuffer, raw: null };
  }

  private async fetchLabelPdf(
    creds: RocketCredentials,
    trackingNumbers: string[],
  ): Promise<Buffer> {
    return this.withTransportRetry('label/PDF', async () => {
      const res = await this.post('/pdfapi', {
        ...this.auth(creds),
        trackingnos: [...new Set(trackingNumbers)].join(','),
      });
      if (!res.ok) throw new Error(`Rocket label/PDF fetch failed (${res.status}).`);
      return Buffer.from(await res.arrayBuffer());
    });
  }

  async cancelShipment(
    creds: RocketCredentials,
    trackingNumber: string,
  ): Promise<{ ok: boolean; raw: unknown }> {
    const res = await this.post('/cancelapi', {
      ...this.auth(creds),
      shipped_ref: trackingNumber,
    });
    const raw = await res.json().catch(() => ({}));
    return { ok: res.ok, raw };
  }

  async sendShipperAdvice(
    creds: RocketCredentials,
    trackingNumber: string,
    action: ShipperAdviceAction,
    remarks: string,
  ): Promise<{ ok: boolean; raw: unknown; reference?: string }> {
    // Rocket request_type is INVERTED vs PostEx/Trax: 1 = Re-Attempt, 2 = Return.
    // Endpoint + body match the official Rocket API doc exactly:
    //   POST /shipperadvise { clients, token, shipped_ref, request_type,
    //   request_description } → { success, "Complaint Id", tracking }.
    const requestType = action === 'return' ? 2 : 1;
    const res = await this.post('/shipperadvise', {
      ...this.auth(creds),
      shipped_ref: trackingNumber,
      request_type: String(requestType),
      request_description:
        remarks || (action === 'return' ? 'Return to shipper' : 'Re-Attempt Delivery'),
    });
    const raw = await res.json().catch(() => ({}));
    // Rocket answers 200 with {success:"true"|"false", "Complaint Id":"…",
    // tracking:"…"}. A 200 alone is NOT success (it can carry success:"false"),
    // so require the flag — otherwise a rejected advice reports as "passed".
    // NOTE: this files a COMPLAINT/REQUEST (Rocket returns a Complaint Id); the
    // courier processes it out-of-band — it does NOT change the tracking status
    // and it does NOT appear on the shipment in the portal. The Complaint Id is
    // the ONLY handle to find it in Rocket's portal (Complaints/Requests), so we
    // surface it to the operator rather than discarding it.
    const ok = res.ok && String((raw as any)?.success).toLowerCase() === 'true';
    const reference = firstString(
      (raw as any)?.['Complaint Id'],
      (raw as any)?.complaint_id,
      (raw as any)?.complaintId,
    );
    return { ok, raw, reference: reference || undefined };
  }

  /**
   * Pull current status from Rocket's /trackingapi. Response shape is not in the
   * published doc, so parsing is defensive: it scans common status keys and the
   * latest history entry. Returns null when nothing status-like is found (the
   * status-sync then simply skips this parcel — never mis-maps it).
   */
  async queryTracking(
    creds: RocketCredentials,
    trackingNumber: string,
  ): Promise<{ rawStatus: string; happenedAt?: Date; reason?: string } | null> {
    const r = await this.queryTrackingResult(creds, trackingNumber);
    return r.kind === 'status'
      ? { rawStatus: r.rawStatus, happenedAt: r.happenedAt, reason: r.reason }
      : null;
  }

  /**
   * Richer pull: also detects a DEAD ref. Rocket's /trackingapi answers a
   * reassigned/rerouted (or otherwise unknown) ref with HTTP 200 +
   * {"success":"false","errors":"Order Id Tracking Number and Credentials Do
   * not Match"} — that's a ref that will NEVER track again (the parcel now
   * lives under a new `KI…` ref), so we surface it as `dead` for the status-sync
   * to flag rather than re-poll forever.
   */
  async queryTrackingResult(
    creds: RocketCredentials,
    trackingNumber: string,
  ): Promise<import('./courier-adapter.interface').TrackingProbe> {
    try {
      const j = (await this.withTransportRetry('tracking', async () => {
        const res = await this.post('/trackingapi', {
          ...this.auth(creds),
          shipped_ref: trackingNumber,
        });
        return (await res.json().catch(() => null)) as any;
      })) as any;
      if (!j) return { kind: 'none' };
      // Dead-ref envelope: {success:"false", errors:"…Do not Match"}.
      if (
        !Array.isArray(j) &&
        String(j?.success).toLowerCase() === 'false' &&
        /do not match|not match|invalid|no record|not found/i.test(String(j?.errors ?? ''))
      ) {
        return { kind: 'dead' };
      }
      const latest = pickLatestHistory(j);
      const status = firstString(
        latest?.status,
        latest?.reason,
        latest?.remarks,
        latest?.message,
        j?.status,
        j?.current_status,
        j?.tracking_status,
      );
      if (!status) return { kind: 'none' };
      // Rocket dates look like "30-Jul-2026 - 07:17 pm" (createdon) — parse
      // best-effort, drop it if the format doesn't yield a valid Date.
      const when = firstString(
        latest?.createdon,
        latest?.datetime,
        latest?.date,
        latest?.time,
        latest?.created_at,
      );
      const parsed = when ? parseRocketTime(when) : null;
      const reason = firstString(latest?.reason, latest?.remarks);
      return {
        kind: 'status',
        rawStatus: status,
        happenedAt: parsed && !Number.isNaN(parsed.getTime()) ? parsed : undefined,
        reason: reason || undefined,
      };
    } catch {
      return { kind: 'none' };
    }
  }

  /** Full checkpoint history (oldest → newest) for the in-app tracking view.
   *  /trackingapi returns a TOP-LEVEL array of {status, createdon}. */
  async queryTrackingHistory(
    creds: RocketCredentials,
    trackingNumber: string,
  ): Promise<TrackingCheckpoint[]> {
    try {
      const j = (await this.withTransportRetry('tracking-history', async () => {
        const res = await this.post('/trackingapi', {
          ...this.auth(creds),
          shipped_ref: trackingNumber,
        });
        return (await res.json().catch(() => null)) as any;
      })) as any;
      const arr: any[] =
        (Array.isArray(j) && j) ||
        (Array.isArray(j?.history) && j.history) ||
        (Array.isArray(j?.tracking) && j.tracking) ||
        (Array.isArray(j?.data?.history) && j.data.history) ||
        (Array.isArray(j?.data) && j.data) ||
        [];
      return arr
        .map((h: any): TrackingCheckpoint | null => {
          const status = firstString(h?.status, h?.reason, h?.remarks, h?.message);
          if (!status) return null;
          const rawAt = firstString(h?.createdon, h?.datetime, h?.date, h?.created_at);
          const parsed = rawAt ? parseRocketTime(rawAt) : null;
          const detail = firstString(h?.reason, h?.remarks, h?.location);
          return {
            status,
            detail: detail && detail !== status ? detail : undefined,
            at: parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : undefined,
          };
        })
        .filter((x: TrackingCheckpoint | null): x is TrackingCheckpoint => x !== null);
    } catch {
      return [];
    }
  }

  mapStatus(rawStatus: string): ShipmentStatus {
    const k = rawStatus.trim().toLowerCase();
    // Order matters: a COMPLETED return ("Returned to Sender") must beat the
    // generic 'deliver'; 'out for delivery' must beat 'deliver'. But a plain
    // "delivered" is a real delivery — it is checked first so a delivered
    // parcel can never be misread as a return (the bug where a delivered Rocket
    // parcel showed under Returned).
    if (k === 'delivered' || k === 'delivery successful') return 'delivered';
    // Completed hand-back → returned; "Return Initiated" / any other in-motion
    // return leg → 'failed' (the Failed tab; 'failed' is re-polled so it still
    // auto-promotes to 'returned' once physically back). Checked BEFORE
    // 'out for delivery': "Return Out For Delivery" is the parcel going back
    // to the shipper, not to the customer.
    if (isReturnedToShipper(rawStatus)) return 'returned';
    if (k.includes('return') || k.includes('rto')) return 'failed';
    if (k.includes('out for delivery')) return 'out_for_delivery';
    // Failed-delivery reasons Rocket phrases WITHOUT the word "attempt"
    // ("Customer Not Available", "Address Closed") — a delivery was tried and
    // failed → 'attempted'. Per the tenant, "Refused Due to Order Cancellation"
    // is also treated as a failed attempt (NOT a cancel), so 'refused' is
    // matched here, BEFORE the cancel branch.
    if (
      k.includes('undeliver') ||
      k.includes('unable to deliver') ||
      k.includes('not deliver') ||
      // "Delivery Failed" (#59901, Dec-2026) used to fall to the catch-all
      // below and was booked as DELIVERED.
      k.includes('fail') ||
      k.includes('unsuccess') ||
      k.includes('attempt') ||
      k.includes('not available') ||
      k.includes('address closed') ||
      k.includes('premises closed') ||
      k.includes('refused')
    ) {
      return 'attempted';
    }
    if (k.includes('cancel')) return 'cancelled';
    // A picked parcel is treated as in-transit (picked_up retired).
    if (k.includes('picked') || k.includes('pickup')) return 'in_transit';
    if (k.includes('order created') || k === 'booked' || k.includes('consignment booked')) {
      return 'ready_for_pickup';
    }
    if (
      k.includes('hub') ||
      k.includes('transit') ||
      k.includes('arrived') ||
      k.includes('departed') ||
      k.includes('received at') ||
      k.includes('dispatched') ||
      k.includes('on the way')
    ) {
      return 'in_transit';
    }
    // Only a COMPLETED delivery wording counts ("Delivered to Consignee"). Any
    // other "delivery …" text ("Delivery Rescheduled", "Ready for Delivery")
    // is unknown → throw, and the sync leaves the parcel where it is. The old
    // `includes('deliver')` catch-all turned "Delivery Failed" into delivered.
    if (/\bdelivered\b/.test(k) && !/\bnot delivered\b/.test(k)) return 'delivered';
    throw new UnmappedCourierStatusError('rocket', rawStatus);
  }

  isAddressIssueReason(rawReason: string): boolean {
    return /wrong address|address.*(not found|invalid)|incomplete address|no such (building|address|plot)/i.test(
      rawReason,
    );
  }
}

/** Booking response's tracking number can live under several keys — Rocket's
 *  doc has no sample response, so scan the common ones (and one level of
 *  `data`/`result` nesting). */
function extractTracking(raw: unknown): string | null {
  const scan = (o: any): string | null => {
    if (!o || typeof o !== 'object') return null;
    const v =
      o.trackingnos ??
      o.trackingno ??
      o.tracking_no ??
      o.tracking_number ??
      o.shipped_ref ??
      o.shippedref ??
      o.cn_no ??
      o.cn;
    if (v != null && String(v).trim()) return String(v).trim();
    return null;
  };
  const r = raw as any;
  return scan(r) ?? scan(r?.data) ?? scan(r?.result) ?? scan(r?.response);
}

/** Rocket's booking response carries its own customer-facing tracking URL
 *  (e.g. data.tracking_url). Scan the common keys + one level of nesting;
 *  returns undefined when absent (caller falls back to the constructed URL). */
function extractTrackingUrl(raw: unknown): string | undefined {
  const scan = (o: any): string | undefined => {
    if (!o || typeof o !== 'object') return undefined;
    const v = o.tracking_url ?? o.trackingUrl ?? o.tracking_link ?? o.track_url;
    if (v != null && String(v).trim()) return String(v).trim();
    return undefined;
  };
  const r = raw as any;
  return scan(r) ?? scan(r?.data) ?? scan(r?.result) ?? scan(r?.response);
}

function pickLatestHistory(j: any): any {
  const hist =
    // Rocket's /trackingapi returns a TOP-LEVEL array of {status, createdon},
    // oldest → newest.
    (Array.isArray(j) && j) ||
    (Array.isArray(j?.history) && j.history) ||
    (Array.isArray(j?.tracking) && j.tracking) ||
    (Array.isArray(j?.data?.history) && j.data.history) ||
    (Array.isArray(j?.data) && j.data) ||
    null;
  if (hist && hist.length) return hist[hist.length - 1];
  return j?.data ?? j;
}

function firstString(...vals: unknown[]): string | undefined {
  for (const v of vals) {
    if (v != null && String(v).trim()) return String(v).trim();
  }
  return undefined;
}

/** Rocket times ("30-Nov-2026 - 04:32 pm", or ISO-ish "2026-11-30 11:30:09")
 *  carry no zone and are Pakistan time. Parsed bare, the UTC server read them
 *  as UTC → every Rocket delivered_at was 5 h late (Dec-2026). A string that
 *  already names a zone is left alone. */
export function parseRocketTime(raw: string): Date {
  const s = raw.replace(' - ', ' ').trim();
  if (/(z|gmt|utc|[+-]\d{2}:?\d{2})$/i.test(s)) return new Date(s);
  const iso = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/.exec(s);
  if (iso) return new Date(`${iso[1]}T${iso[2]}+05:00`);
  return new Date(`${s} GMT+0500`);
}
