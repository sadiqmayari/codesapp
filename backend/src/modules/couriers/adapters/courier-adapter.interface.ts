import { CourierType, ShipmentStatus } from '@prisma/client';

export interface BookShipmentInput {
  companyId: number;
  shopifyOrderName: string;
  destination: {
    name: string;
    phone: string;
    city: string;
    /**
     * The value THIS courier expects for the destination city, resolved via
     * CityMappingService — never the raw free-text city off the order.
     * A numeric id for Trax/Leopards/Rocket; for PostEx it is PostEx's own
     * canonical city NAME (their API takes `cityName` and their city table
     * has no code column). Either way the lookup is what guarantees the
     * city is one the courier actually serves.
     */
    cityCode: string;
    address1: string;
    address2?: string;
  };
  codAmount: number;
  itemsDescription: string;
  pieces: number;
  /** Consignee email (order email). Couriers that require one fall back to a
   *  safe default when absent (e.g. Trax uses nomail@gmail.com). */
  email?: string;
  /** Order's total price — declared goods value (Trax item_price). */
  totalPrice?: number;
  /** Total units across the order's line items (Trax item_quantity). */
  totalQuantity?: number;
  /** Structured line items (RapidXpk `items[]`). Couriers that only take a
   *  description string ignore this and use `itemsDescription`. */
  items?: Array<{ sku?: string; name: string; qty: number }>;
  /** Free-text note shown to the rider (RapidXpk `notes`). Optional. */
  notes?: string;
  /**
   * This parcel is a REPLACEMENT (a re-send for a returned/damaged/wrong order,
   * booked from a support ticket) — not a first delivery. Couriers that expose a
   * shipment/order-type field flag it as such: PostEx `orderType: 'Replacement'`,
   * Trax `service_type_id: 2` (Appendix A). Couriers with no such field ignore it.
   */
  isReplacement?: boolean;
  /**
   * The item being TAKEN BACK from the customer in exchange for the delivered
   * item. REQUIRED by Trax for a replacement (its `replacement_item_*` fields +
   * optional `Replacement_item_image`); PostEx has no such fields and ignores it.
   */
  returnItem?: {
    description: string;
    quantity: number;
    /** Trax `replacement_item_product_type_id` (Appendix B); defaults to the
     *  delivered item's product type when omitted. */
    productTypeId?: number;
    /** Optional photo of the item to be picked up (Trax `Replacement_item_image`,
     *  PNG/JPEG). Sending it forces the Trax booking to multipart/form-data. */
    image?: { buffer: Buffer; mime: string; filename: string };
  };
}

export interface BookShipmentResult {
  trackingNumber: string;
  /**
   * The courier's OWN customer-facing tracking URL, when it returns one in the
   * booking response (Rocket's `data.tracking_url`). Preferred over the
   * constructed COURIER_TRACKING_URL when present — mirrors n8n, which uses
   * Rocket's returned url. Omit when the courier returns no url (Trax/Leopards/
   * PostEx URLs are constructed from the tracking number).
   */
  trackingUrl?: string;
  /** The courier's own package id when it differs from the tracking number
   *  (DEX packageCode). Stored on shipments.courier_ref. */
  courierRef?: string;
  raw: unknown;
}

export interface GenerateLoadsheetResult {
  loadsheetId: string;
  pdfUrl?: string;
  pdfBuffer?: Buffer;
  raw: unknown;
}

/** Result of pulling shipping labels (airway bills) for one or more parcels of
 *  a SINGLE courier. Either inline PDF bytes (a combined sheet the courier
 *  returns, e.g. PostEx ≤10-per-call) and/or per-parcel external URLs the UI
 *  can open/print (e.g. Leopards slip_link). Never mixes couriers. */
export interface CourierLabelResult {
  /** One combined label PDF covering ALL requested parcels, when the courier
   *  returns a single document for a batch (e.g. PostEx get-invoice ≤10). */
  pdfBuffer?: Buffer;
  /** Per-parcel labels when there's no single batch PDF — either inline bytes
   *  (Trax air_waybill returns one PDF per parcel) or an external courier URL
   *  (Leopards slip_link). The ops service persists any bytes to media and
   *  hands the UI a URL either way. */
  parts?: Array<{ trackingNumber: string; pdfBuffer?: Buffer; url?: string }>;
  raw: unknown;
}

/** Unified shipper-advice intent for an attempted parcel, mapped per courier:
 *  return    -> PostEx statusId 1 / Trax type 1 (Return Confirm) / Leopards 'RA'
 *  reattempt -> PostEx statusId 2 / Trax type 2 (Re-Attempt)     / Leopards 'RT' */
export type ShipperAdviceAction = 'return' | 'reattempt';

/**
 * Richer result of a tracking pull than `queryTracking`'s `{...}|null`. Lets a
 * courier distinguish a **dead** tracking ref (the courier says this ref is no
 * longer valid — e.g. a Rocket parcel that was rerouted and reassigned a NEW
 * ref) from merely "no new status" or a transient failure. The status-sync uses
 * `dead` to FLAG the parcel as needs-attention instead of silently re-checking a
 * ref that will never resolve again.
 */
export type TrackingProbe =
  | {
      kind: 'status';
      rawStatus: string;
      // Optional adapter-resolved status. When set, the status-sync uses it
      // directly instead of its generic `normalize()` heuristic — for couriers
      // whose PULL vocabulary is their own (e.g. Leopards' "Dispatched" /
      // "Delivered" human strings) and would be mis-read by the shared heuristic.
      mapped?: ShipmentStatus;
      happenedAt?: Date;
      reason?: string;
    }
  | { kind: 'dead' } // ref no longer tracks at the courier (e.g. rerouted)
  | { kind: 'none' }; // reachable but nothing status-like / transient

/** Resume point for a courier's "changes since" feed (RapidXpk). Stored in
 *  courier_credentials.sync_cursor. */
export interface CourierChangeCursor {
  /** ISO timestamp — the courier's `updated_since`. */
  since: string;
  /** Tie-breaker id for changes sharing `since` (RapidXpk `after_id`). */
  afterId?: number;
}

/** One run of a change feed: raw items (each in the courier's WEBHOOK body
 *  shape, so they replay through ShipmentTrackingService.handleWebhookItem)
 *  plus the cursor to save. */
export interface CourierChangePage {
  items: unknown[];
  cursor: CourierChangeCursor;
  /** True when the page cap was hit and more changes remain. */
  hasMore: boolean;
}

/** A parcel booked at the courier (by anyone — CodesApp or the courier's own
 *  portal), as listed by the courier's account-wide bookings report. Used to
 *  attach CNs to orders that were booked OUTSIDE CodesApp (TCS portal). */
export interface ExternalBooking {
  trackingNumber: string;
  /** The merchant's own reference on the booking (usually the order name). */
  reference: string | null;
  codAmount: number;
  bookedAt?: Date;
  rawStatus?: string | null;
}

/** One checkpoint in a parcel's tracking history (oldest → newest), normalized
 *  across couriers for the in-app tracking view. */
export interface TrackingCheckpoint {
  /** Raw courier status text, e.g. "Arrived at Origin Hub". */
  status: string;
  /** Optional location / reason / remark for this checkpoint. */
  detail?: string;
  /** ISO datetime string when it happened (omitted if the courier gave none). */
  at?: string;
}

/**
 * Thrown by `mapStatus` when a courier sends a status string the adapter
 * doesn't recognize. Callers must surface this (last_courier_status_raw +
 * a "needs attention" UI filter) rather than silently dropping the event —
 * the n8n Switch nodes this replaces had no fallback branch and lost these.
 */
export class UnmappedCourierStatusError extends Error {
  constructor(
    public readonly courier: CourierType,
    public readonly rawStatus: string,
  ) {
    super(`Unmapped ${courier} status: "${rawStatus}"`);
    this.name = 'UnmappedCourierStatusError';
  }
}

/**
 * One implementation per courier (Trax/Leopards/PostEx/Rocket). Mirrors the
 * modules/ai/providers/LlmProvider abstraction so a 5th courier is a clean
 * add. `creds` is always the already-decrypted, adapter-owned JSON shape
 * (see each adapter's `Credentials` type) — the adapter never touches the
 * DB row or EncryptionService directly.
 */
export interface CourierAdapter {
  readonly type: CourierType;

  bookShipment(
    creds: unknown,
    input: BookShipmentInput,
  ): Promise<BookShipmentResult>;

  generateLoadsheet(
    creds: unknown,
    trackingNumbers: string[],
  ): Promise<GenerateLoadsheetResult>;

  /**
   * Fetch an ALREADY-GENERATED loadsheet from the courier by its id — recovery
   * for when the courier created a loadsheet but our side lost the response
   * (e.g. a mid-way failure). Returns the PDF plus the tracking numbers on it
   * (so we can attach the right parcels). Implemented where the courier exposes
   * a download-by-id endpoint (Leopards).
   */
  fetchLoadsheetById?(
    creds: unknown,
    loadsheetId: string,
  ): Promise<{ pdfBuffer?: Buffer; trackingNumbers: string[]; raw: unknown }>;

  /**
   * Recovery for a one-shot courier with NO download-by-id API (PostEx): which
   * of these tracking numbers the courier already has on a loadsheet. Used when
   * `generateLoadsheet` failed/timed out after the courier may have created the
   * sheet anyway. Must never throw (return [] on doubt).
   */
  listOnLoadsheet?(creds: unknown, trackingNumbers: string[]): Promise<string[]>;

  /**
   * TWO-PHASE loadsheet (create then, after a delay, download). Implemented by
   * couriers whose loadsheet PDF isn't ready immediately for a LARGE batch
   * (Leopards, Trax) — the portal allots the number fast but needs minutes to
   * render the PDF, so the one-shot `generateLoadsheet` failed the whole batch
   * even though the loadsheet existed. `createLoadsheet` does ONLY the create
   * (allot the number, no PDF). When an adapter implements BOTH of these,
   * LoadsheetService splits the two and delays the PDF fetch.
   */
  createLoadsheet?(
    creds: unknown,
    trackingNumbers: string[],
  ): Promise<{ loadsheetId: string; raw: unknown }>;

  /**
   * Fetch a created loadsheet's PDF by id. Returns `pdfBuffer` ONLY when a real
   * PDF is ready; `undefined` means the courier hasn't rendered it yet (retry
   * later) — never throws for a not-ready sheet.
   */
  downloadLoadsheet?(
    creds: unknown,
    loadsheetId: string,
  ): Promise<{ pdfBuffer?: Buffer }>;

  /**
   * Fallback for a created loadsheet whose courier PDF never renders (Leopards'
   * server 502s on big sheets): draw the loadsheet ourselves from the courier's
   * OWN data for that sheet number. Returns undefined when the data can't be read.
   */
  renderLoadsheetFromData?(
    creds: unknown,
    loadsheetId: string,
  ): Promise<Buffer | undefined>;

  /**
   * Pull the CURRENT status for a tracking number from the courier's own API
   * (used by the status-sync job to catch parcels whose status never synced
   * through Shopify). Returns the latest raw status string + when it happened,
   * or null if the courier can't be reached / has no history. Omit if the
   * courier is webhook-only (Leopards/Rocket have no pull endpoint wired).
   */
  queryTracking?(
    creds: unknown,
    trackingNumber: string,
  ): Promise<{ rawStatus: string; happenedAt?: Date; reason?: string } | null>;

  /**
   * Like `queryTracking` but distinguishes a DEAD ref (`kind:'dead'`) from
   * "no new status" (`kind:'none'`). Optional; when a courier implements it the
   * status-sync prefers it so it can flag rerouted/invalid refs. Couriers
   * without reroute semantics can omit it (the plain `queryTracking` is used).
   */
  queryTrackingResult?(
    creds: unknown,
    trackingNumber: string,
  ): Promise<TrackingProbe>;

  /**
   * Bulk "everything that changed since" pull (RapidXpk). When implemented the
   * status-sync replays these items through the webhook handler and skips the
   * per-parcel poll for this courier. Throws on a transport/API failure (the
   * sync then falls back to per-parcel `queryTrackingResult`).
   */
  listChanges?(creds: unknown, cursor: CourierChangeCursor): Promise<CourierChangePage>;

  /**
   * Every parcel booked on the courier account between two days (inclusive),
   * including ones booked in the courier's own portal. Optional — lets
   * CodesApp pick up CNs for orders booked outside it (TCS cnbulkinquiry).
   * On a SHARED account this lists other businesses' parcels too: the caller
   * matches by reference to the tenant's own orders.
   */
  listBookings?(creds: unknown, from: Date, to: Date): Promise<ExternalBooking[]>;

  /**
   * Full checkpoint HISTORY (oldest → newest) for the in-app tracking view.
   * Optional — implemented for couriers whose public tracking page can't be
   * embedded in an iframe (e.g. Leopards' page needs a same-site session its
   * iframe can't provide), so we render the timeline natively from the merchant
   * API instead. Returns [] when unreachable / no history.
   */
  queryTrackingHistory?(
    creds: unknown,
    trackingNumber: string,
  ): Promise<TrackingCheckpoint[]>;

  /**
   * Courier's raw status vocabulary -> our internal ShipmentStatus. Must
   * throw UnmappedCourierStatusError for anything it doesn't recognize —
   * never silently return a default.
   */
  mapStatus(rawStatus: string): ShipmentStatus;

  /**
   * Best-effort extraction of a bad-address signal from a raw failure
   * reason string (e.g. PostEx/Leopards "Consignee Not Available" style
   * text). Returns null when the reason doesn't look address-related.
   */
  isAddressIssueReason?(rawReason: string): boolean;

  /**
   * True when this raw courier status means the courier is WAITING on the
   * shipper (merchant) to advise what to do with an attempted parcel
   * (re-attempt vs return) — the explicit "shipper advice required" signal,
   * distinct from a plain attempted/failed status. Every courier words it
   * differently (Trax "Shipper Advise Requested", M&P "Hold for Advice",
   * Leopards "…shipper advise…" / RN codes, PostEx "Delivery Under Review").
   * Best-effort / never throws. Omit for couriers with no explicit signal
   * (Rocket) — those rely on the aged-attempt fallback in
   * resolveShipperAdviceRequired().
   */
  isAwaitingShipperAdvice?(rawStatus: string, reason?: string): boolean;

  /**
   * Cancel a booked parcel at the courier (undo a booking). Returns ok=false
   * (never throws for a business rejection) when the courier declines. Omit
   * for couriers with no cancel API wired (Rocket).
   */
  cancelShipment?(
    creds: unknown,
    trackingNumber: string,
  ): Promise<{ ok: boolean; raw: unknown }>;

  /**
   * Fetch shipping labels (airway bills) for parcels of THIS courier. The
   * caller guarantees every tracking number belongs to this courier. Adapters
   * chunk to their own per-call cap internally.
   */
  getLabels?(
    creds: unknown,
    trackingNumbers: string[],
  ): Promise<CourierLabelResult>;

  /**
   * Send shipper advice on an attempted parcel (request re-attempt or return).
   * Implemented by Trax/Leopards/PostEx/Rocket/TCS/M&P. Omit for couriers with no
   * shipper-advice API (RapidXpk).
   *
   * `reference` is an optional courier-side handle for the filed request — e.g.
   * Rocket returns a "Complaint Id" (its /shipperadvise files a complaint the
   * courier processes out-of-band, NOT a shipment-status change), which the
   * operator needs to find the request in the courier portal's complaints view.
   */
  sendShipperAdvice?(
    creds: unknown,
    trackingNumber: string,
    action: ShipperAdviceAction,
    remarks: string,
  ): Promise<{ ok: boolean; raw: unknown; reference?: string }>;
}
