import { Injectable, Logger } from '@nestjs/common';
import { CourierType, ShipmentStatus } from '@prisma/client';
import {
  BookShipmentInput,
  BookShipmentResult,
  CourierAdapter,
  GenerateLoadsheetResult,
  ShipperAdviceAction,
  TrackingCheckpoint,
  TrackingProbe,
  UnmappedCourierStatusError,
} from './courier-adapter.interface';
import { httpFetch, isPdf, COURIER_LOADSHEET_PDF_TIMEOUT_MS } from './http.util';
import { isReturnedToShipper } from './return-status.util';
import { buildLeopardsLoadsheetPdf, leopardsRowsFromJson } from '../leopards-loadsheet.util';

export interface LeopardsCredentials {
  apiKey: string;
  apiPassword: string;
  courierName: string;
  courierCode: string;
  shipmentId: string;
}

const BASE_URL = 'https://merchantapi.leopardscourier.com/api';

/** Leopards status-code vocabulary, exactly as observed in the tenant's n8n
 *  "Sois | Leopards Tracking" webhook Switch nodes. */
const STATUS_MAP: Record<string, ShipmentStatus> = {
  DV: 'delivered',
  AC: 'out_for_delivery',
  DW: 'in_transit',
  AR: 'in_transit',
  DP: 'in_transit',
  PN1: 'attempted',
  PN2: 'attempted',
  RN1: 'attempted',
  RN2: 'attempted',
  NR: 'attempted',
  // "Consignment Booked (Shipment Scanned In LCS Facility)" — Leopards already
  // has the parcel, so it is moving (owner decision 2026-12-07).
  RC: 'in_transit',
  // A picked parcel is treated as in-transit (picked_up retired from the tab /
  // Shopify model).
  SP: 'in_transit',
  // Leopards return-family webhook codes. Per the tenant's mapping:
  //  - RO (return to origin) / RW (return warehouse) / DR (delivery returned)
  //    are the parcel MOVING back after a failed delivery → 'failed' (Failed
  //    tab; re-polled so it still promotes to 'returned' when it arrives).
  //  - RS (return to shipper) is treated as the COMPLETED hand-back → 'returned'
  //    (same as the pull API's "Returned to shipper" text).
  RO: 'failed',
  RS: 'returned',
  RW: 'failed',
  DR: 'failed',
};

@Injectable()
export class LeopardsAdapter implements CourierAdapter {
  readonly type: CourierType = 'leopards';
  private readonly logger = new Logger(LeopardsAdapter.name);

  async bookShipment(
    creds: LeopardsCredentials,
    input: BookShipmentInput,
  ): Promise<BookShipmentResult> {
    // Matched to the tenant's verified working n8n request. CRITICAL: the
    // SHIPPER fields (origin_city + shipment_*) are the literal "self" — Leopards
    // fills them from the merchant's registered pickup account (identified by
    // shipment_id). The CUSTOMER (consignee) goes on the consignment_* fields,
    // NOT shipment_* (our old body put the customer on shipment_* and left
    // consignment_* empty → "Consignee … is required" + wrong origin city).
    // consignment_email = the customer's order email when present, else empty
    // (Leopards has no required-email rule, so no default is needed — unlike Trax).
    const consigneeEmail =
      input.email && input.email.includes('@') ? input.email : '';
    // booked_packet_collect_amount = the order's outstanding balance. Leopards
    // accepts 0, so a prepaid order simply collects nothing (no declared-value
    // workaround needed, unlike Trax which rejects amount:0).
    const body = {
      api_key: creds.apiKey,
      api_password: creds.apiPassword,
      booked_packet_order_id: input.shopifyOrderName,
      origin_city: 'self',
      destination_city: String(input.destination.cityCode),
      shipment_id: String(creds.shipmentId),
      shipment_name_eng: 'self',
      shipment_email: 'self',
      shipment_phone: 'self',
      shipment_address: 'self',
      consignment_name_eng: input.destination.name,
      consignment_email: consigneeEmail,
      consignment_phone: input.destination.phone,
      consignment_address: [input.destination.address1, input.destination.address2]
        .filter(Boolean)
        .join(', '),
      booked_packet_weight: '250',
      booked_packet_no_piece: String(Math.max(1, input.pieces)),
      booked_packet_collect_amount: String(Math.max(0, Math.round(input.codAmount))),
      special_instructions: `${input.itemsDescription || 'Order'} || Call Before Delivery`,
    };

    const res = await httpFetch(`${BASE_URL}/bookPacket/format/json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const raw = await res.json().catch(() => ({}));
    // Success carries the CN under packet_list[0].track_number; some responses
    // put it at the top level. Leopards returns status:0 + `error` on failure
    // (often still HTTP 200), so key off the tracking number, not res.ok.
    const trackNumber =
      (raw as any)?.packet_list?.[0]?.track_number ?? (raw as any)?.track_number;
    if (!trackNumber) {
      throw new Error(`Leopards booking failed: ${JSON.stringify(raw)}`);
    }
    return { trackingNumber: String(trackNumber), raw };
  }

  async generateLoadsheet(
    creds: LeopardsCredentials,
    trackingNumbers: string[],
  ): Promise<GenerateLoadsheetResult> {
    // Leopards' generateLoadSheet takes a JSON body with cn_numbers as an ARRAY
    // (NOT form-urlencoded / comma-joined — that 500s or is rejected as "CN
    // required"). courier_name/courier_code come from the tenant's settings.
    const res = await httpFetch(`${BASE_URL}/generateLoadSheet/format/json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: creds.apiKey,
        api_password: creds.apiPassword,
        cn_numbers: trackingNumbers,
        courier_name: creds.courierName,
        courier_code: creds.courierCode,
      }),
    });
    const raw = await res.json().catch(() => ({}));
    const loadsheetId = (raw as any)?.load_sheet_id;
    if (!res.ok || !loadsheetId) {
      throw new Error(`Leopards loadsheet generation failed: ${JSON.stringify(raw)}`);
    }

    const dl = await httpFetch(`${BASE_URL}/downloadLoadSheet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: creds.apiKey,
        api_password: creds.apiPassword,
        load_sheet_id: loadsheetId,
        response_type: 'PDF',
      }),
    });
    const pdfBuffer = dl.ok ? Buffer.from(await dl.arrayBuffer()) : undefined;

    return { loadsheetId: String(loadsheetId), pdfBuffer, raw };
  }

  /** Two-phase: create the loadsheet only (allot the number), no PDF fetch. */
  async createLoadsheet(
    creds: LeopardsCredentials,
    trackingNumbers: string[],
  ): Promise<{ loadsheetId: string; raw: unknown }> {
    const res = await httpFetch(`${BASE_URL}/generateLoadSheet/format/json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: creds.apiKey,
        api_password: creds.apiPassword,
        cn_numbers: trackingNumbers,
        courier_name: creds.courierName,
        courier_code: creds.courierCode,
      }),
    });
    const raw = await res.json().catch(() => ({}));
    const loadsheetId = (raw as any)?.load_sheet_id;
    if (!res.ok || !loadsheetId) {
      throw new Error(`Leopards loadsheet generation failed: ${JSON.stringify(raw)}`);
    }
    return { loadsheetId: String(loadsheetId), raw };
  }

  /** Two-phase: fetch a created loadsheet's PDF by id. Returns pdfBuffer only
   *  when a real PDF is ready (validated by the %PDF magic bytes) — a not-ready
   *  sheet comes back as an error/HTML body, which we report as undefined. */
  async downloadLoadsheet(
    creds: LeopardsCredentials,
    loadsheetId: string,
  ): Promise<{ pdfBuffer?: Buffer }> {
    const dl = await httpFetch(
      `${BASE_URL}/downloadLoadSheet`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: creds.apiKey,
          api_password: creds.apiPassword,
          load_sheet_id: Number(loadsheetId) || loadsheetId,
          response_type: 'PDF',
        }),
      },
      // A large sheet renders slowly server-side (45–65s observed) — give it room.
      COURIER_LOADSHEET_PDF_TIMEOUT_MS,
    );
    if (!dl.ok) return {};
    const buf = Buffer.from(await dl.arrayBuffer());
    return { pdfBuffer: isPdf(buf) ? buf : undefined };
  }

  /**
   * Leopards' PDF for a big sheet (airway bill per parcel + summary) times out
   * at their 90 s gateway (502) — the JSON for the same sheet answers in ~3 s.
   * Draw the "Booked Packets Summary Report" (the loadsheet) from that JSON.
   */
  async renderLoadsheetFromData(
    creds: LeopardsCredentials,
    loadsheetId: string,
  ): Promise<Buffer | undefined> {
    const res = await httpFetch(`${BASE_URL}/downloadLoadSheet/format/json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: creds.apiKey,
        api_password: creds.apiPassword,
        load_sheet_id: Number(loadsheetId) || loadsheetId,
        response_type: 'JSON',
      }),
    });
    const raw = (await res.json().catch(() => null)) as any;
    const rows = leopardsRowsFromJson(raw?.data);
    if (!rows.length) return undefined;
    const pickup = String(raw.data[0]?.booking_date ?? '').slice(0, 10);
    const now = new Date();
    const printedOn = `${String(now.getUTCDate()).padStart(2, '0')}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${now.getUTCFullYear()}`;
    return buildLeopardsLoadsheetPdf({
      challan: String(loadsheetId),
      companyName: rows[0].shipper,
      pickupDate: pickup,
      printedOn,
      handedOverCode: creds.courierName ?? '',
      handedOverName: creds.courierCode ?? '',
      rows,
    });
  }

  /**
   * Recover an already-generated loadsheet by id: pull its parcel list (JSON,
   * `data[].track_number`) so we can attach the right shipments, plus the PDF.
   */
  async fetchLoadsheetById(
    creds: LeopardsCredentials,
    loadsheetId: string,
  ): Promise<{ pdfBuffer?: Buffer; trackingNumbers: string[]; raw: unknown }> {
    const body = JSON.stringify({
      api_key: creds.apiKey,
      api_password: creds.apiPassword,
      load_sheet_id: Number(loadsheetId) || loadsheetId,
      response_type: 'JSON',
    });
    const jsonRes = await httpFetch(`${BASE_URL}/downloadLoadSheet/format/json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    const raw = await jsonRes.json().catch(() => ({}));
    const rows = Array.isArray((raw as any)?.data) ? (raw as any).data : [];
    const trackingNumbers = rows
      .map((r: any) => r?.track_number ?? r?.track_number_short)
      .filter((t: unknown): t is string | number => t != null)
      .map((t: string | number) => String(t));
    if (!trackingNumbers.length) {
      throw new Error(
        `Leopards loadsheet ${loadsheetId} not found or empty: ${JSON.stringify(raw).slice(0, 200)}`,
      );
    }
    // The PDF (binary) is a separate call without /format/json.
    const pdfRes = await httpFetch(
      `${BASE_URL}/downloadLoadSheet`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: creds.apiKey,
          api_password: creds.apiPassword,
          load_sheet_id: Number(loadsheetId) || loadsheetId,
          response_type: 'PDF',
        }),
      },
      COURIER_LOADSHEET_PDF_TIMEOUT_MS,
    );
    const pdfBuffer = pdfRes.ok ? Buffer.from(await pdfRes.arrayBuffer()) : undefined;
    return { pdfBuffer, trackingNumbers, raw };
  }

  async cancelShipment(
    creds: LeopardsCredentials,
    trackingNumber: string,
  ): Promise<{ ok: boolean; raw: unknown }> {
    const res = await httpFetch(`${BASE_URL}/cancelBookedPackets/format/json/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        api_key: creds.apiKey,
        api_password: creds.apiPassword,
        cn_numbers: trackingNumber,
      }).toString(),
    });
    const raw = await res.json().catch(() => ({}));
    // Leopards: status "1" (or 1) = success, "0" with error = failure.
    const ok = res.ok && String((raw as any)?.status) === '1';
    return { ok, raw };
  }

  async sendShipperAdvice(
    creds: LeopardsCredentials,
    trackingNumber: string,
    action: ShipperAdviceAction,
    remarks: string,
  ): Promise<{ ok: boolean; raw: unknown }> {
    // Leopards updateShipperAdvice: shipper_advice_status 'RA' = return, 'RT' = retry.
    const res = await httpFetch(`${BASE_URL}/updateShipperAdvice/format/json/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: creds.apiKey,
        api_password: creds.apiPassword,
        data: [
          {
            cn_number: trackingNumber,
            shipper_advice_status: action === 'return' ? 'RA' : 'RT',
            shipper_remarks: remarks || '',
          },
        ],
      }),
    });
    const raw = await res.json().catch(() => ({}));
    const ok = res.ok && String((raw as any)?.status) === '1';
    return { ok, raw };
  }

  mapStatus(rawStatus: string): ShipmentStatus {
    const key = rawStatus.trim().toUpperCase();
    const mapped = STATUS_MAP[key];
    if (mapped) return mapped;
    // Leopards issues SEQUENTIAL delivery-attempt (PN1, PN2, PN3, PN4, …) and
    // return-attempt (RN1, RN2, RN3, …) codes. The static map (and the tenant's
    // n8n Switch) only enumerated PN1/PN2/RN1/RN2, so a 3rd+ attempt (PN3/PN4)
    // was unmapped → the parcel's status froze at its previous value. Any
    // PN<n>/RN<n> is a delivery attempt → 'attempted' (matches the map's intent).
    if (/^(PN|RN)\d+$/.test(key)) return 'attempted';
    throw new UnmappedCourierStatusError('leopards', rawStatus);
  }

  isAddressIssueReason(rawReason: string): boolean {
    return /wrong address|address.*(not found|invalid)|no such (building|address|plot)|consignee not available/i.test(
      rawReason,
    );
  }

  isAwaitingShipperAdvice(rawStatus: string, reason?: string): boolean {
    const s = `${rawStatus} ${reason ?? ''}`.toLowerCase();
    // Pull-API text explicitly mentions shipper advice; the return-attempt codes
    // (RN1/RN2/RN3…) mean a failed delivery is now pending the shipper's
    // return/re-attempt decision. (PN codes = a plain delivery attempt, left to
    // the aged-attempt fallback.)
    return /shipper advis/.test(s) || /^rn\d+$/.test(rawStatus.trim().toLowerCase());
  }

  /**
   * Pull the current status from Leopards' merchant API (trackBookedPacket).
   * Leopards is otherwise webhook-only, so this is what lets the status-sync
   * BACK-FILL a Leopards parcel whose webhook was never received. The pull
   * vocabulary is human text ("Dispatched", "Delivered", "Returned"), NOT the
   * 2-letter webhook codes — so we resolve it here and hand the status-sync a
   * PRE-MAPPED status (probe.mapped), bypassing its generic heuristic.
   */
  async queryTrackingResult(
    creds: LeopardsCredentials,
    trackingNumber: string,
  ): Promise<TrackingProbe> {
    try {
      const res = await httpFetch(`${BASE_URL}/trackBookedPacket/format/json/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          api_key: creds.apiKey,
          api_password: creds.apiPassword,
          track_numbers: trackingNumber,
        }).toString(),
      });
      const j = (await res.json().catch(() => null)) as any;
      const packet = j?.packet_list?.[0];
      if (!packet) return { kind: 'none' };

      const hist = Array.isArray(packet['Tracking Detail'])
        ? packet['Tracking Detail']
        : [];
      const latest = hist.length ? hist[hist.length - 1] : null;
      // Prefer the high-level booked_packet_status; fall back to the latest
      // granular activity Status.
      const rawStatus = String(
        packet.booked_packet_status || latest?.Status || '',
      ).trim();
      if (!rawStatus) return { kind: 'none' };

      const mapped = mapLeopardsPullStatus(rawStatus, packet);
      // Unknown vocabulary → don't guess (and don't let the generic heuristic
      // mis-read Leopards text): report 'none' so the parcel is left as-is.
      if (!mapped) return { kind: 'none' };

      const when = latest?.Activity_datetime
        ? new Date(String(latest.Activity_datetime).replace(' ', 'T'))
        : null;
      return {
        kind: 'status',
        rawStatus,
        mapped,
        happenedAt: when && !Number.isNaN(when.getTime()) ? when : undefined,
        reason: packet.status_remarks ? String(packet.status_remarks) : undefined,
      };
    } catch {
      return { kind: 'none' };
    }
  }

  /**
   * Full checkpoint history from Leopards' merchant API (`packet['Tracking
   * Detail']`, oldest → newest). Powers the in-app tracking view — Leopards'
   * public tracking page can't be embedded (its Track button calls a same-site
   * route that isn't reachable inside a third-party iframe), so we render the
   * timeline ourselves. Returns [] on any error / no history.
   */
  async queryTrackingHistory(
    creds: LeopardsCredentials,
    trackingNumber: string,
  ): Promise<TrackingCheckpoint[]> {
    try {
      const res = await httpFetch(`${BASE_URL}/trackBookedPacket/format/json/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          api_key: creds.apiKey,
          api_password: creds.apiPassword,
          track_numbers: trackingNumber,
        }).toString(),
      });
      const j = (await res.json().catch(() => null)) as any;
      const packet = j?.packet_list?.[0];
      const hist = Array.isArray(packet?.['Tracking Detail'])
        ? packet['Tracking Detail']
        : [];
      return hist
        .map((h: any): TrackingCheckpoint | null => {
          const status = String(h?.Status ?? '').trim();
          if (!status) return null;
          const rawAt = h?.Activity_datetime ?? h?.activity_datetime ?? null;
          const at = rawAt ? new Date(String(rawAt).replace(' ', 'T')) : null;
          const detail = [h?.Reason, h?.reason, h?.Activity, h?.location]
            .map((v) => (v == null ? '' : String(v).trim()))
            .find((v) => v.length > 0);
          return {
            status,
            detail: detail || undefined,
            at: at && !Number.isNaN(at.getTime()) ? at.toISOString() : undefined,
          };
        })
        .filter((x: TrackingCheckpoint | null): x is TrackingCheckpoint => x !== null);
    } catch {
      return [];
    }
  }
}

/** Leopards PULL vocabulary (human strings from trackBookedPacket) → our
 *  ShipmentStatus. Tolerant substring match, ordered most-specific first;
 *  returns null for anything unrecognized (never guesses). A non-empty
 *  `reverseCN` on the packet means a return leg exists → returned. */
function mapLeopardsPullStatus(
  raw: string,
  packet?: any,
): ShipmentStatus | null {
  const k = raw.toLowerCase();
  // "Returned to shipper" (completed hand-back) is a true return.
  if (isReturnedToShipper(raw)) return 'returned';
  // "Ready for Return" = only QUEUED to return (still with the courier, can
  // still flip) → 'attempted'. Checked BEFORE the generic return→failed rule.
  if (/ready for return/.test(k)) return 'attempted';
  // Any other return leg (or a reverse CN merely existing) = the parcel on its
  // way back after a failed delivery → 'failed' (Failed tab; re-polled so it
  // still promotes to 'returned' when the final "Returned to shipper" lands).
  if (/return|rto|reverse/.test(k)) return 'failed';
  if (packet?.reverseCN && String(packet.reverseCN).trim()) return 'failed';
  if (/delivered/.test(k) && !/undeliver|not deliver|out for/.test(k))
    return 'delivered';
  if (/out for delivery|assign(ed)? to courier|ready for delivery|for delivery/.test(k))
    return 'out_for_delivery';
  if (/attempt|consignee|re-?attempt|on hold|shipper advise|unable to deliver|refused|not available/.test(k))
    return 'attempted';
  // "Pickup Request Sent" / "Booked" = awaiting collection (BEFORE the parcel is
  // actually picked), so match these before the past-tense "Picked".
  if (/pickup request|request sent|ready for pickup|booked|consignment booked/.test(k))
    return 'ready_for_pickup';
  // A picked parcel is treated as in-transit (picked_up retired).
  if (/\bpicked\b|received from shipper|pick ?up/.test(k)) return 'in_transit';
  if (/dispatch|in transit|arrived|received at|forwarded|misroute|drop ?off|on the way|hub|station|departed/.test(k))
    return 'in_transit';
  return null;
}
