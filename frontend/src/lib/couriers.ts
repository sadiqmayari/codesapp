import { apiFetch, postMultipart } from '@/lib/api';
import type { BundlePartInfo } from '@/lib/order-edit';

// 'manual' = a Shopify-style manual fulfilment (no courier booking). It's a real
// shipment courier_type but is NOT in COURIER_TYPES (never offered as a bookable
// courier); the book modal exposes it as a separate "Manual" option.
export type CourierType = 'trax' | 'leopards' | 'postex' | 'rocket' | 'mnp' | 'manual' | 'rapidxpk' | 'tcs' | 'dex';

export type ShipmentStatus =
  | 'booked'
  | 'in_transit'
  | 'out_for_delivery'
  | 'picked_up'
  | 'ready_for_pickup'
  | 'delivered'
  | 'attempted'
  | 'failed'
  | 'address_issue'
  | 'cancelled'
  | 'returned';

export const COURIER_TYPES: CourierType[] = ['trax', 'leopards', 'postex', 'rocket', 'mnp', 'rapidxpk', 'tcs', 'dex'];

export const COURIER_LABELS: Record<CourierType, string> = {
  trax: 'Trax',
  leopards: 'Leopards',
  postex: 'PostEx',
  rocket: 'Rocket',
  mnp: 'M&P',
  manual: 'Manual',
  rapidxpk: 'RapidXpk',
  tcs: 'TCS',
  dex: 'DEX',
};

export const STATUS_LABELS: Record<ShipmentStatus, string> = {
  booked: 'Booked',
  in_transit: 'In transit',
  out_for_delivery: 'Out for delivery',
  picked_up: 'Picked up',
  ready_for_pickup: 'Ready for pickup',
  delivered: 'Delivered',
  attempted: 'Attempted',
  failed: 'Failed',
  address_issue: 'Address issue',
  cancelled: 'Cancelled',
  returned: 'Returned',
};

/** Sonic (Trax) Appendix B — item_product_type_id options. */
export const TRAX_PRODUCT_TYPES: Array<{ value: string; label: string }> = [
  { value: '1', label: 'Apparel' },
  { value: '2', label: 'Automotive Parts' },
  { value: '3', label: 'Accessories' },
  { value: '4', label: 'Personal Electronics (Mobile Phones, Laptops, etc.)' },
  { value: '5', label: 'Electronics Accessories (Cases, Chargers, etc.)' },
  { value: '6', label: 'Gadgets' },
  { value: '7', label: 'Jewellery' },
  { value: '8', label: 'Cosmetics' },
  { value: '9', label: 'Stationery' },
  { value: '10', label: 'Handicrafts' },
  { value: '11', label: 'Home-made Items' },
  { value: '12', label: 'Footwear' },
  { value: '13', label: 'Watches' },
  { value: '14', label: 'Leather Items' },
  { value: '15', label: 'Organic and Health Products' },
  { value: '16', label: 'Appliances and Consumer Electronics' },
  { value: '17', label: 'Home Decor and Interior Items' },
  { value: '18', label: 'Toys' },
  { value: '19', label: 'Pet Supplies' },
  { value: '20', label: 'Athletics and Fitness Items' },
  { value: '21', label: 'Vouchers and Coupons' },
  { value: '22', label: 'Marketplace' },
  { value: '23', label: 'Documents and Letters' },
  { value: '24', label: 'Other' },
];

export type CourierFieldType = 'secret' | 'text' | 'select' | 'toggle' | 'textarea';

export interface CourierField {
  key: string;
  label: string;
  /** Defaults to 'secret' (masked password input, blank = keep saved). */
  type?: CourierFieldType;
  /** Static options for a 'select' field. */
  options?: Array<{ value: string; label: string }>;
  /** A 'select' whose options are loaded at runtime from an API. */
  dynamic?: 'traxPickupAddresses' | 'mnpLocations' | 'tcsCostCenters';
  /** Not required to save. */
  optional?: boolean;
  /** 'legacy' = shown inside a collapsed "Legacy" section, never required. */
  group?: 'legacy';
  /** Default value when nothing is saved yet (e.g. a toggle that's on by default). */
  default?: string;
  hint?: string;
}

/** Credential field shape per courier — mirrors each backend adapter's
 *  `Credentials` interface. Keep in sync when an adapter changes. */
export const COURIER_CREDENTIAL_FIELDS: Record<CourierType, CourierField[]> = {
  trax: [
    { key: 'bearerToken', label: 'Bearer token', type: 'secret' },
    {
      key: 'pickupAddressId',
      label: 'Pickup address',
      type: 'select',
      dynamic: 'traxPickupAddresses',
      hint: 'Loaded from your Trax account — save the token first if empty.',
    },
    {
      key: 'itemProductTypeId',
      label: 'Item product type',
      type: 'select',
      options: TRAX_PRODUCT_TYPES,
    },
    { key: 'itemInsurance', label: 'Insurance', type: 'toggle' },
    {
      key: 'specialInstructions',
      label: 'Special instructions',
      type: 'text',
      optional: true,
      hint: 'Printed on the air waybill (default: “Please call before delivery”).',
    },
  ],
  leopards: [
    { key: 'apiKey', label: 'API key', type: 'secret' },
    { key: 'apiPassword', label: 'API password', type: 'secret' },
    { key: 'courierName', label: 'Courier name', type: 'text' },
    { key: 'courierCode', label: 'Courier code', type: 'text' },
    // The pickup/origin ADDRESS id created in the Leopards portal (prints the
    // tenant's brand name + address on the label) — sent as `shipment_id`.
    {
      key: 'shipmentId',
      label: 'Shipment / pickup address ID (from Leopards portal)',
      type: 'text',
    },
  ],
  postex: [
    { key: 'token', label: 'API token', type: 'secret' },
    { key: 'pickupAddressCode', label: 'Pickup address code', type: 'text' },
  ],
  rocket: [
    { key: 'clientId', label: 'Client ID', type: 'text' },
    { key: 'token', label: 'Token', type: 'secret' },
    { key: 'storeId', label: 'Store ID', type: 'text', optional: true },
    // Rocket is a multi-carrier aggregator — this routes each booking to a
    // carrier: rocket=Rocket, 1=TCS, 21=TRAX, 3=LEO, 17=POSTEX. Blank = rocket.
    {
      key: 'service',
      label: 'Default carrier service (blank=Rocket; 17=PostEx, 21=Trax, 3=Leopards, 1=TCS)',
      type: 'text',
      optional: true,
    },
    {
      key: 'codesappSlip',
      label: 'Use CodesApp slip',
      type: 'toggle',
      optional: true,
      default: '1',
      hint: 'On = print the CodesApp-designed slip. Off = print Rocket’s original label.',
    },
    {
      key: 'pickupPhone',
      label: 'Pickup phone (for slip)',
      type: 'text',
      optional: true,
      hint: 'Shipper contact number printed on the Rocket slip.',
    },
    {
      key: 'pickupAddress',
      label: 'Pickup address (for slip)',
      type: 'text',
      optional: true,
      hint: 'Shipper address printed on the slip (falls back to your company address).',
    },
    {
      key: 'originCity',
      label: 'Origin city (for slip)',
      type: 'text',
      optional: true,
      hint: 'The "From"/Origin city printed on the slip, e.g. KARACHI.',
    },
    {
      key: 'customerRef',
      label: 'Customer Ref (for slip)',
      type: 'text',
      optional: true,
      hint: 'Printed in the slip’s Customer Ref field (falls back to your company name).',
    },
  ],
  mnp: [
    { key: 'username', label: 'Username', type: 'text' },
    { key: 'password', label: 'Password', type: 'secret' },
    { key: 'accountNo', label: 'Account number (AccountNo)', type: 'text' },
    {
      key: 'locationID',
      label: 'Pickup location',
      type: 'select',
      dynamic: 'mnpLocations',
      hint: 'Loaded from your M&P account — save username, password & account no first.',
    },
    {
      key: 'returnLocation',
      label: 'Return location',
      type: 'select',
      dynamic: 'mnpLocations',
      optional: true,
      hint: 'Where returns route back to (optional).',
    },
    {
      key: 'service',
      label: 'Default service',
      type: 'select',
      optional: true,
      options: [
        { value: '', label: 'M&P default' },
        { value: 'Overnight', label: 'Overnight' },
        { value: 'Second Day', label: 'Second Day' },
      ],
    },
    { key: 'subAccountId', label: 'Sub-account ID', type: 'text', optional: true },
    {
      key: 'pickupPhone',
      label: 'Pickup phone (for slip)',
      type: 'text',
      optional: true,
      hint: 'Shipper contact number printed on the M&P slip.',
    },
    {
      key: 'pickupAddress',
      label: 'Pickup address (for slip)',
      type: 'text',
      optional: true,
      hint: 'Shipper address printed on the slip — your M&P branch/pickup address.',
    },
    {
      key: 'originCity',
      label: 'Origin city (for slip)',
      type: 'text',
      optional: true,
      hint: 'The "From" city printed on the slip, e.g. KARACHI.',
    },
    {
      key: 'webhookToken',
      label: 'Webhook token',
      type: 'secret',
      optional: true,
      hint: 'Bearer token M&P sends on tracking pushes (from M&P). Enables push status updates; leave blank if not using webhooks.',
    },
  ],
  // Manual fulfilment has no courier account — never shown in the credentials UI.
  manual: [],
  rapidxpk: [
    {
      key: 'apiKey',
      label: 'API key',
      type: 'secret',
      hint: 'rxp_test_… (orders never dispatch) or rxp_live_…. Checked with RapidXpk on save; the status webhook is registered for you.',
    },
    {
      key: 'citiesServed',
      label: 'Cities served',
      type: 'text',
      hint: 'Comma-separated, e.g. Karachi, Lahore. RapidXpk is only suggested for / bookable to these cities (they appear in City Mapping).',
    },
    {
      key: 'service',
      label: 'Service',
      type: 'text',
      optional: true,
      default: 'STANDARD 24 HR',
      hint: 'Sent with every order and printed on the RapidXpk label.',
    },
    {
      key: 'webhookSecret',
      label: 'Webhook signing secret',
      type: 'secret',
      optional: true,
      hint: 'Only needed if you set the webhook URL in the RapidXpk portal yourself — paste the secret it shows. Leave blank when CodesApp registers the webhook for you (on save).',
    },
  ],
  tcs: [
    {
      key: 'bearerToken',
      label: 'Bearer token',
      type: 'textarea',
      hint: 'Provided by TCS. Sent as the Authorization header on every request.',
    },
    {
      key: 'username',
      label: 'Username',
      type: 'text',
      hint: 'Your TCS COD portal username (used to get the e-com access token).',
    },
    { key: 'password', label: 'Password', type: 'secret' },
    { key: 'accountNo', label: 'Account number', type: 'text', hint: 'Your TCS account number, e.g. ABC123' },
    {
      key: 'costCenterCode',
      label: 'Cost center code',
      type: 'text',
      hint: 'From the COD portal → Setup → Cost Centre Details.',
    },
    { key: 'serviceCode', label: 'Default service code', type: 'text', default: 'O', hint: 'TCS service, e.g. O (overnight).' },
    { key: 'defaultWeightKg', label: 'Default weight (kg)', type: 'text', optional: true, default: '0.5', hint: 'Sent with every parcel (TCS minimum 0.5).' },
    {
      key: 'labelPrintType',
      label: 'Label layout',
      type: 'select',
      default: '2',
      options: [
        { value: '2', label: 'Single label per page' },
        { value: '3', label: '6×4 label' },
        { value: '1', label: '3 copies per page' },
        { value: '6', label: 'Shipment label' },
        { value: '7', label: 'Shipment label 6×4' },
      ],
    },
    { key: 'shipperName', label: 'Shipper name', type: 'text', optional: true, hint: 'Printed as the sender. Filled from the cost center when blank.' },
    { key: 'pickupAddress', label: 'Pickup address', type: 'text', optional: true, hint: 'Filled from the cost center when blank.' },
    { key: 'pickupCity', label: 'Pickup city', type: 'text', optional: true },
    { key: 'pickupCityCode', label: 'Pickup city code', type: 'text', optional: true, hint: 'TCS code, e.g. KHI / LHE.' },
    { key: 'pickupPhone', label: 'Pickup mobile', type: 'text', optional: true, hint: '03XXXXXXXXX' },
    {
      key: 'clientId',
      label: 'Client ID',
      type: 'text',
      optional: true,
      group: 'legacy',
      hint: 'Only if TCS gave you a Client ID/Secret instead of a bearer token — leave the bearer token blank and CodesApp generates it once.',
    },
    { key: 'clientSecret', label: 'Client secret', type: 'secret', optional: true, group: 'legacy' },
  ],
  dex: [
    {
      key: 'externalSellerId',
      label: 'DEX seller code',
      type: 'text',
      optional: true,
      hint: 'The seller code DEX gave you (e.g. SOIS). Leave blank if DEX did not give you one.',
    },
    {
      key: 'otp',
      label: 'DEX integration code',
      type: 'secret',
      optional: true,
      hint: 'Needed once to link your DEX account: DEX portal (oms.dex.com.pk) → Account Profile → Integration code → copy it here and save.',
    },
    { key: 'pickupName', label: 'Pickup contact name', type: 'text', hint: 'Who DEX calls at pickup.' },
    { key: 'pickupPhone', label: 'Pickup phone', type: 'text', hint: '03XXXXXXXXX' },
    { key: 'pickupAddress', label: 'Pickup address', type: 'text' },
    { key: 'pickupCity', label: 'Pickup city', type: 'text', optional: true },
    {
      key: 'warehouseCode',
      label: 'DEX warehouse code',
      type: 'text',
      optional: true,
      hint: 'From DEX, e.g. SOIS01. Only if DEX registered a pickup warehouse for you.',
    },
    {
      key: 'warehouseName',
      label: 'DEX warehouse name',
      type: 'text',
      optional: true,
      hint: 'From DEX, e.g. SOISWH.',
    },
    {
      key: 'deliveryOption',
      label: 'Delivery service',
      type: 'select',
      default: 'standard',
      options: [
        { value: 'standard', label: 'Standard' },
        { value: 'economy', label: 'Economy' },
      ],
    },
    { key: 'defaultWeightGrams', label: 'Default weight (grams)', type: 'text', optional: true, default: '500' },
    { key: 'openBox', label: 'Allow open box', type: 'toggle', optional: true },
    {
      key: 'darazSellerId',
      label: 'DEX seller ID',
      type: 'text',
      optional: true,
      hint: 'Optional. Your seller ID at DEX (eposSellerId) — lets CodesApp match DEX updates for parcels you booked in the DEX portal.',
    },
  ],
};

export interface RapidxpkWebhookStatus {
  configured: boolean;
  mode?: 'test' | 'live' | null;
  registered?: boolean;
  url?: string;
  remote?: unknown;
  remoteError?: string | null;
  syncCursor?: { since?: string; afterId?: number } | null;
}

export function getRapidxpkWebhook() {
  return apiFetch<RapidxpkWebhookStatus>('/settings/couriers/rapidxpk/webhook');
}

export function registerRapidxpkWebhook() {
  return apiFetch<{ url: string }>('/settings/couriers/rapidxpk/register-webhook', { method: 'POST' });
}

export function getTcsCostCenters() {
  return apiFetch<Array<{ code: string; name: string; city: string; pickupAddress: string }>>(
    '/settings/couriers/tcs/cost-centers',
  ).then((list) =>
    list.map((c) => ({ id: c.code, label: [c.code, c.name, c.city].filter(Boolean).join(' — ') })),
  );
}

export function seedTcsCities() {
  return apiFetch<{ seeded: number }>('/settings/couriers/tcs/seed-cities', { method: 'POST' });
}

export interface TcsStatusCode {
  code: string;
  description: string;
  mapsTo: string;
}

export function getTcsStatusCodes() {
  return apiFetch<TcsStatusCode[]>('/settings/couriers/tcs/status-codes');
}

/** Pull a TCS payment invoice from TCS's API → same preview as an upload. */
export function fetchTcsInvoice(invoiceNumber: string) {
  return apiFetch<CourierInvoicePreview>('/shipments/courier-invoices/tcs/fetch', {
    method: 'POST',
    body: { invoiceNumber },
  });
}

export interface Shipment {
  id: number;
  shopify_order_gid: string;
  shopify_order_name: string | null;
  courier_type: CourierType;
  courier_tracking_number: string | null;
  destination_city: string | null;
  destination_address: string | null;
  status: ShipmentStatus;
  address_issue_reason: string | null;
  last_courier_status_raw: string | null;
  last_status_reason: string | null;
  courier_slip_link: string | null;
  shipper_advice_status: string | null;
  shipper_advice_remarks: string | null;
  shipper_advice_at: string | null;
  booking_error: string | null;
  loadsheet_batch_id: number | null;
  created_at: string;
  // Enriched from the order mirror (Shipments table shows Orders-style columns).
  customer_name?: string | null;
  phone?: string | null;
  order_city?: string | null;
  items_summary?: string | null;
  total_price?: number | null;
  total_outstanding?: number | null;
  currency?: string | null;
}

export interface CourierStatusRow {
  courierType: CourierType;
  configured: boolean;
  isActive: boolean;
  /** Offered for new bookings. Separate from `configured` — a connected courier
   *  can be toggled off for new orders while its existing orders keep syncing. */
  bookingEnabled: boolean;
  webhookUrl: string | null;
  updatedAt: string | null;
  /** Non-secret saved credential values, so the settings form pre-fills. */
  savedValues?: Record<string, string>;
  /** Which secret fields currently have a stored value. */
  secretSet?: Record<string, boolean>;
  /** Saved before the credential format changed — must be reconnected (TCS). */
  needsReconnect?: boolean;
}

export interface LoadsheetBatch {
  id: number;
  courier_type: CourierType;
  status: string;
  courier_loadsheet_id: string | null;
  pdf_media_url: string | null;
  shipment_count: number;
  error: string | null;
  created_at: string;
}

export interface CourierSuggestion {
  courierType: CourierType;
  cityCode: string;
  isDefault: boolean;
}

export interface QueueOrderItem {
  title: string | null;
  quantity: number;
  variantTitle?: string | null;
  price?: string | null;
  variantId?: string | null;
}

export interface QueueOrder {
  orderGid: string;
  orderName: string | null;
  adminUrl: string | null;
  /** Multi-Store: which connected store this order is from (null / unset for single-store tenants). */
  storeId?: number | null;
  storeLabel?: string | null;
  customerName: string | null;
  phone: string | null;
  email: string | null;
  /** Lifetime orders this customer (by phone) has placed. */
  customerOrdersCount: number | null;
  city: string | null;
  address: string | null;
  totalPrice: number | null;
  /** What the courier collects (already total - advance for advance orders). */
  totalOutstanding: number | null;
  /** Advance (partial payment) kept by CodesApp, if any. */
  advanceAmount?: number | null;
  currency: string | null;
  /** Courier invoice number stamped from an uploaded statement (Invoice import). */
  courierInvoiceNumber: string | null;
  items: QueueOrderItem[];
  itemsSummary: string | null;
  financialStatus: string | null;
  fulfillmentStatus: string | null;
  confirmationStatus:
    | 'confirmed'
    | 'no_response'
    | 'pending'
    | 'undeliverable'
    | 'cancelled'
    | 'none';
  archived: boolean;
  createdAt: string | null;
  suggestedCourier: CourierType | null;
  suggestedCityCode: string | null;
  availableCouriers: CourierType[];
  needsCityMapping: boolean;
  shipment: {
    id: number;
    status: ShipmentStatus;
    courierType: CourierType;
    trackingNumber: string | null;
    trackingUrl?: string | null;
    lastStatusReason?: string | null;
    shipperAdviceStatus?: string | null;
    /** Set when the courier is awaiting shipper advice on this attempted parcel
     *  (drives the amber row badge + the Shipper-advice tab). */
    shipperAdviceRequiredAt?: string | null;
    /** The raw courier status that triggered the advice flag (shown as the reason). */
    shipperAdviceRequiredRaw?: string | null;
    slipLink?: string | null;
  } | null;
  assignedUserId: number | null;
  assignedName: string | null;
}

export interface QueueResult {
  rows: QueueOrder[];
  total: number;
  page: number;
  pageSize: number;
  /** True when the tenant has >1 connected store (gates the store pill + filter). */
  multiStore?: boolean;
}

// Order-state slices, workload lanes, or any single shipment status.
export type QueueStatusFilter =
  | 'unfulfilled'
  | 'fulfilled'
  | 'all'
  | 'archived'
  | 'in_flight'
  | 'needs_attention'
  // Virtual sub-bucket of 'attempted' — parcels awaiting shipper advice.
  | 'shipper_advice'
  | ShipmentStatus;

/** Row ordering. 'oldest' is the board default — longest-waiting first. */
export type QueueSort = 'oldest' | 'newest' | 'value';

/** The four workload lanes the Orders board opens on. */
export type QueueLane = 'tobook' | 'inflight' | 'attention' | 'delivered';

export interface LaneCounts {
  toBook: { total: number; confirmed: number; awaiting: number };
  inFlight: { total: number; outForDelivery: number };
  needsAttention: {
    total: number;
    addressIssue: number;
    returned: number;
    failed: number;
    shipperAdvice: number;
  };
  delivered: { total: number };
}

/** Live counts for the four lanes, under the board's own filters. */
export function fulfillmentLaneCounts(params: {
  search?: string;
  courier?: CourierType;
  from?: string;
  to?: string;
  store?: number;
} = {}) {
  const q = new URLSearchParams();
  if (params.search) q.set('search', params.search);
  if (params.courier) q.set('courier', params.courier);
  if (params.from) q.set('from', params.from);
  if (params.to) q.set('to', params.to);
  if (params.store) q.set('store', String(params.store));
  const qs = q.toString();
  return apiFetch<LaneCounts>(`/shipments/queue/lane-counts${qs ? `?${qs}` : ''}`);
}

export function listFulfillmentQueue(params: {
  search?: string;
  page?: number;
  pageSize?: number;
  status?: QueueStatusFilter;
  confirmation?: 'confirmed' | 'unconfirmed';
  courier?: CourierType;
  from?: string;
  to?: string;
  sort?: QueueSort;
  store?: number;
} = {}) {
  const q = new URLSearchParams();
  if (params.search) q.set('search', params.search);
  if (params.page) q.set('page', String(params.page));
  if (params.pageSize) q.set('pageSize', String(params.pageSize));
  if (params.status && params.status !== 'unfulfilled') q.set('status', params.status);
  if (params.sort) q.set('sort', params.sort);
  if (params.confirmation) q.set('confirmation', params.confirmation);
  if (params.courier) q.set('courier', params.courier);
  if (params.from) q.set('from', params.from);
  if (params.to) q.set('to', params.to);
  if (params.store) q.set('store', String(params.store));
  const qs = q.toString();
  return apiFetch<QueueResult>(`/shipments/queue${qs ? `?${qs}` : ''}`);
}

/** Same as listFulfillmentQueue but restricted to a specific set of order GIDs
 *  (the "Show selected" view) — POST since the gid list can be large. */
export function listFulfillmentQueueByGids(params: {
  gids: string[];
  search?: string;
  page?: number;
  pageSize?: number;
  status?: QueueStatusFilter;
  confirmation?: 'confirmed' | 'unconfirmed';
  courier?: CourierType;
  from?: string;
  to?: string;
  store?: number;
}) {
  return apiFetch<QueueResult>('/shipments/queue/by-gids', {
    method: 'POST',
    body: params,
  });
}

/** Batch-resolve ProductVariant gids → CDN image URLs for the Orders item
 *  popover. Best-effort — returns {} on any error / missing Shopify token. */
export function fetchVariantImages(
  variantIds: string[],
): Promise<Record<string, string>> {
  if (!variantIds.length) return Promise.resolve({});
  return apiFetch<Record<string, string>>('/shopify/variant-images', {
    method: 'POST',
    body: { variantIds },
  });
}

/** Manually flag an order's address as wrong (moves it to Address issue). */
export function markWrongAddress(orderGid: string, reason?: string) {
  return apiFetch<{ id: number }>('/shipments/mark-wrong-address', {
    method: 'POST',
    body: { orderGid, ...(reason ? { reason } : {}) },
  });
}

/**
 * Type-ahead city suggestions from the known courier cities (platform seed +
 * tenant overrides). Tenant-agnostic; free text is still allowed on the form.
 */
export function searchCities(query: string) {
  const q = query.trim();
  if (q.length < 2) return Promise.resolve<string[]>([]);
  return apiFetch<string[]>(`/shipments/cities?query=${encodeURIComponent(q)}`);
}

/** Kick off the one-time (re-runnable) import of open Shopify orders. Omit
 *  storeId to import EVERY connected store; pass one to import a single store. */
export function importShopifyOrders(storeId?: number) {
  return apiFetch<{ started: boolean }>('/shopify/import-orders', {
    method: 'POST',
    ...(storeId ? { body: { storeId } } : {}),
  });
}

/** Reconcile open mirror orders vs Shopify (fix manual archives/cancels). Omit
 *  storeId to reconcile EVERY connected store; pass one for a single store. */
export function reconcileShopifyOrders(storeId?: number) {
  return apiFetch<{ started: boolean }>('/shopify/orders/reconcile', {
    method: 'POST',
    ...(storeId ? { body: { storeId } } : {}),
  });
}

/** All order GIDs matching a queue filter — for select-all-across-pages. */
export function getQueueIds(
  params: {
    search?: string;
    status?: QueueStatusFilter;
    /** To-book sub-tab — Select-all must honour it. */
    confirmation?: 'confirmed' | 'unconfirmed';
    courier?: CourierType;
    from?: string;
    to?: string;
    store?: number;
  } = {},
) {
  const q = new URLSearchParams();
  if (params.search) q.set('search', params.search);
  if (params.status && params.status !== 'unfulfilled') q.set('status', params.status);
  if (params.confirmation) q.set('confirmation', params.confirmation);
  if (params.courier) q.set('courier', params.courier);
  if (params.from) q.set('from', params.from);
  if (params.to) q.set('to', params.to);
  if (params.store) q.set('store', String(params.store));
  const qs = q.toString();
  return apiFetch<string[]>(`/shipments/queue/ids${qs ? `?${qs}` : ''}`);
}

/** Archive (or unarchive) orders in Shopify + hide them from the working queue. */
export function archiveOrders(orderGids: string[], archive = true) {
  return apiFetch<{ done: number; failed: number; errors: string[] }>(
    '/shopify/orders/archive',
    { method: 'POST', body: { orderGids, archive } },
  );
}

export interface PendingPaymentCourier {
  courier: CourierType;
  // Delivered COD owed now (amount + count of parcels carrying a balance).
  receivable: number;
  receivableCount: number;
  // Still with the courier (undelivered) — not collectable yet.
  inTransitCount: number;
  inTransitExpected: number;
  /** Receivable split by age (see ReceivableAging). */
  aging: ReceivableAging;
  /** Days since the oldest still-unpaid delivery, or null when nothing is owed. */
  oldestDays: number | null;
  currency: string | null;
}

/** Receivable split by how long it has been owed. */
export interface ReceivableAging {
  d0_15: number;
  d16_30: number;
  d31_60: number;
  d60plus: number;
}

export interface PendingPaymentsSummary {
  couriers: PendingPaymentCourier[];
  totals: {
    receivable: number;
    receivableCount: number;
    inTransitCount: number;
    inTransitExpected: number;
    aging: ReceivableAging;
    oldestDays: number | null;
  };
  /** Delivered parcels owing nothing that were never stamped settled. */
  unstampedCount: number;
  currency: string | null;
}

export interface CourierShortfall {
  invoiceId: number;
  courier: CourierType;
  invoiceNumber: string | null;
  statementDate: string | null;
  orderName: string | null;
  trackingNumber: string | null;
  expectedCod: number;
  paidCod: number;
  shortfall: number;
  currency: string | null;
  resolution?: 'disputed' | 'recovered' | 'written_off' | null;
  resolvedAt?: string | null;
  note?: string | null;
}

export type ShortfallResolution = 'disputed' | 'recovered' | 'written_off';

export interface ShortfallsResult {
  items: CourierShortfall[];
  truncated: boolean;
  /** Cleared lines hidden by the default view (absent on older backends). */
  resolvedHidden?: number;
  couriers: Array<{ courier: CourierType; count: number; total: number }>;
  totals: { count: number; total: number };
  currency: string | null;
}

/** Parcels a courier's own statement short-paid, across applied statements. */
export function getCourierShortfalls(includeResolved = false) {
  const qs = includeResolved ? '?includeResolved=1' : '';
  return apiFetch<ShortfallsResult>(`/shipments/pending-payments/shortfalls${qs}`);
}

/** "Clear" a short-paid line: disputed / recovered / written_off (null reopens). */
export function resolveShortfall(body: {
  invoiceId: number;
  trackingNumber?: string | null;
  orderName?: string | null;
  resolution: ShortfallResolution | null;
  note?: string | null;
}) {
  return apiFetch<{ ok: boolean; resolved: number }>(
    '/shipments/pending-payments/shortfalls/resolve',
    { method: 'POST', body },
  );
}

/** Stamp every delivered parcel that owes nothing as settled (housekeeping). */
export function stampZeroValueDelivered() {
  return apiFetch<{ settled: number }>(
    '/shipments/pending-payments/stamp-zero-value',
    { method: 'POST' },
  );
}

export interface PendingPaymentRow {
  shipmentId: number;
  orderName: string | null;
  courier: CourierType;
  city: string | null;
  status: ShipmentStatus;
  phone: string | null;
  receivable: number;
  currency: string | null;
  deliveredAt: string | null;
  bookedAt: string | null;
  tracking: string | null;
}

// Prepaid (non-COD) payment cards. delivered vs with-courier (in-transit) split.
export interface PrepaidBucket {
  deliveredCount: number;
  deliveredValue: number;
  inTransitCount: number;
  inTransitValue: number;
  currency: string | null;
}
export interface PrepaidPaymentsSummary {
  bankDeposit: PrepaidBucket;
  cardPayments: PrepaidBucket;
}
export interface PrepaidPaymentRow {
  shipmentId: number;
  orderName: string | null;
  orderNumber: string | null;
  courier: CourierType;
  city: string | null;
  status: ShipmentStatus;
  phone: string | null;
  gateway: string | null;
  value: number;
  currency: string | null;
  deliveredAt: string | null;
  /** Courier statement that confirmed this prepaid parcel's delivery. */
  statementNumber?: string | null;
  statementDate?: string | null;
}

/** Bank Deposit + Card Payments summary cards (prepaid orders). */
export function getPrepaidPayments() {
  return apiFetch<PrepaidPaymentsSummary>('/shipments/prepaid-payments');
}

/** Drill-down list for a prepaid card: 'bank' | 'card'. */
export function listPrepaidPayments(params: {
  bucket: 'bank' | 'card';
  page?: number;
  pageSize?: number;
}) {
  const q = new URLSearchParams();
  q.set('bucket', params.bucket);
  if (params.page) q.set('page', String(params.page));
  if (params.pageSize) q.set('pageSize', String(params.pageSize));
  return apiFetch<{
    rows: PrepaidPaymentRow[];
    total: number;
    page: number;
    pageSize: number;
  }>(`/shipments/prepaid-payments/list?${q.toString()}`);
}

/** Mark Card-Payments orders reconciled (gateway payout landed). */
export function reconcileCardPayments(body: {
  shipmentIds?: number[];
  orderNumbers?: string[];
}) {
  return apiFetch<{ reconciled: number }>(
    '/shipments/prepaid-payments/reconcile',
    { method: 'POST', body },
  );
}

/** Kick off a background courier status sync (owner/admin) — pulls fresh
 *  statuses from the couriers for every non-terminal shipment. */
export function syncCourierStatuses() {
  return apiFetch<{ started: boolean }>('/shipments/sync-status', {
    method: 'POST',
  });
}

/** Per-courier receivable (delivered COD owed) + in-transit buckets. */
export function getCourierPendingPayments(store?: number | null) {
  return apiFetch<PendingPaymentsSummary>(`/shipments/pending-payments${store ? `?store=${store}` : ''}`);
}

/** Drill-down list for one bucket: 'receivable' (delivered COD) or 'transit'. */
export function listPendingPayments(params: {
  courierType?: CourierType;
  bucket?: 'receivable' | 'transit';
  page?: number;
  pageSize?: number;
  sort?: 'value' | 'oldest';
  /** Order # / tracking / phone (any format) / city / customer. */
  search?: string;
  store?: number;
} = {}, signal?: AbortSignal) {
  const q = new URLSearchParams();
  if (params.search?.trim()) q.set('search', params.search.trim());
  if (params.store) q.set('store', String(params.store));
  if (params.courierType) q.set('courierType', params.courierType);
  if (params.bucket) q.set('bucket', params.bucket);
  if (params.page) q.set('page', String(params.page));
  if (params.pageSize) q.set('pageSize', String(params.pageSize));
  if (params.sort) q.set('sort', params.sort);
  const qs = q.toString();
  return apiFetch<{
    rows: PendingPaymentRow[];
    total: number;
    page: number;
    pageSize: number;
  }>(`/shipments/pending-payments/list${qs ? `?${qs}` : ''}`, { signal });
}

/** Mark courier COD as remitted (by shipment ids, or a whole courier's batch). */
export function settlePayments(body: {
  shipmentIds?: number[];
  courierType?: CourierType;
}) {
  return apiFetch<{ settled: number }>('/shipments/pending-payments/settle', {
    method: 'POST',
    body,
  });
}

// ── Courier settlement invoices (upload → reconcile → apply) ───────────────

/** One parcel row on the courier's statement, plus how it matched CodesApp. */
export interface CourierInvoiceLine {
  trackingNumber: string;
  clientOrderId: string | null;
  status: string | null;
  paid: boolean;
  codAmount: number;
  shippingCharge: number;
  fuelSurcharge: number;
  gst: number;
  sst: number;
  wht: number;
  netTotal: number;
  city: string | null;
  customerName: string | null;
  qty: number | null;
  createdAt: string | null;
  matchedBy: 'tracking' | 'order' | 'none';
  shipmentId: number | null;
  orderName: string | null;
  ourStatus: string | null;
  expectedCod: number | null;
  codMismatch: boolean;
  willPromote: boolean;
  willSettle: boolean;
  alreadySettled: boolean;
}

export interface CourierInvoiceSummary {
  /** Lines for OTHER businesses on a shared courier account (TCS), left out. */
  excludedOtherAccount?: { lines: number; cod: number } | null;
  totalRows: number;
  paidRows: number;
  matched: number;
  unmatched: number;
  toPromote: number;
  toSettle: number;
  alreadySettled: number;
  codMismatches: number;
  unmatchedTracking: string[];
  codMismatchSamples: Array<{
    trackingNumber: string;
    orderName: string | null;
    invoiceCod: number;
    expectedCod: number | null;
    /** Advance order: the courier collected the advance too (this much over). */
    advanceOvercharge?: number | null;
  }>;
  /** Advance orders where the courier collected the advance as well. */
  advanceOvercharged?: number;
  promoteSamples: Array<{
    trackingNumber: string;
    orderName: string | null;
    ourStatus: string | null;
  }>;
  /** M&P: delivered with no COD and the order was prepaid → settled. */
  prepaidSettled?: number;
  /** M&P: delivered with no COD and COD still owed → marked delivered, stays pending. */
  deliveredUnpaid?: number;
  deliveredUnpaidSamples?: Array<{
    trackingNumber: string;
    orderName: string | null;
    expectedCod: number | null;
  }>;
  /** Parcels the statement says delivered but we already received back (or the courier returned): held, nothing changed. */
  heldConflicts?: Array<{ trackingNumber: string; orderName: string | null; reason: string }>;
  /** Short-paid lines left unpaid (stay in Shortfalls). */
  shortPaidKeptOpen?: number;
  progress?: {
    processed: number;
    total: number;
    promoted: number;
    settled: number;
    /** COD orders marked PAID in Shopify. */
    markedPaid: number;
    /** Orders archived in Shopify. */
    archived: number;
    failed: number;
    finished: boolean;
    errors: string[];
  };
}

/** One deduction/charge component for the tax cards + breakup (mirrors backend). */
export interface CourierDeductionComponent {
  label: string;
  sublabel?: string;
  amount: number;
  /** false = show in the breakup only, not as a card. */
  card?: boolean;
  /** Service charges vs taxes (absent = inferred from the label). */
  group?: 'charges' | 'taxes';
}

/** Service charge or tax? Explicit `group` wins; else inferred from the label. */
export function deductionGroup(c: CourierDeductionComponent): 'charges' | 'taxes' {
  if (c.group) return c.group;
  return /(^|[^a-z])(tax|gst|sst|wht|withholding)([^a-z]|$)/i.test(c.label) ? 'taxes' : 'charges';
}

export interface CourierInvoice {
  id: number;
  courierType: CourierType;
  courierName: string;
  invoiceNumber: string | null;
  chequeNumber?: string | null;
  /** Lines for OTHER businesses on a shared courier account (TCS), left out. */
  excludedOtherAccount?: { lines: number; cod: number } | null;
  reportDate: string | null;
  currency: string | null;
  sourceFileUrl: string | null;
  pdfUrl: string | null;
  status: 'parsed' | 'applying' | 'applied' | 'failed';
  totalRows: number;
  paidRows: number;
  codCollected: number | null;
  deductions: number | null;
  netPayable: number | null;
  appliedAt: string | null;
  /** Set when the tenant marked this statement posted into their ERP. */
  erpPostedAt?: string | null;
  erpPostedBy?: string | null;
  createdAt: string;
  /** A monthly rollup consolidating several statements (excluded from apply). */
  isRollup?: boolean;
  period?: string | null;
  sourceInvoiceIds?: number[];
}

/** Consolidate a courier's month of statements into one saved monthly statement. */
export function createMonthlyRollup(courierType: CourierType, period: string) {
  return apiFetch<CourierInvoiceDetail>('/shipments/courier-invoices/rollup', {
    method: 'POST',
    body: { courierType, period },
  });
}

export interface CourierInvoicePreview extends CourierInvoice {
  totals: {
    rows: number;
    paidRows: number;
    codCollected: number;
    shipping: number;
    fuel: number;
    tax: number;
    deductions: number;
    netPayable: number;
  };
  summary: CourierInvoiceSummary;
}

/** Which couriers have a statement parser today. */
export function supportedInvoiceCouriers() {
  return apiFetch<{ couriers: CourierType[] }>('/shipments/courier-invoices/supported');
}

/** Upload a courier statement → parsed + reconciled PREVIEW (no writes yet).
 *  `invoiceNumber` is only used when the file itself carries none (e.g. PostEx's
 *  CSV export has no CPR number) — the tenant can type it, else the server hashes
 *  the file for the dedup key. */
export function uploadCourierInvoice(
  courierType: CourierType,
  file: File,
  invoiceNumber?: string,
) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('courierType', courierType);
  if (invoiceNumber?.trim()) fd.append('invoiceNumber', invoiceNumber.trim());
  return postMultipart<CourierInvoicePreview>('/shipments/courier-invoices/upload', fd);
}

/** Apply a parsed statement — marks paid parcels delivered + settled (background). */
export function applyCourierInvoice(id: number) {
  return apiFetch<{ started: boolean; invoiceId: number; total: number }>(
    `/shipments/courier-invoices/${id}/apply`,
    { method: 'POST' },
  );
}

/** Lightweight apply-progress poll — status + counters only, no parcel lines.
 *  Used by the apply modal so a 5–7 min settlement isn't re-fetching the full
 *  (hundreds-of-rows) invoice every couple of seconds. */
export interface CourierInvoiceProgress {
  id: number;
  status: string;
  pdfUrl: string | null;
  progress: CourierInvoiceSummary['progress'] | null;
}

export function getCourierInvoiceProgress(id: number) {
  return apiFetch<CourierInvoiceProgress>(
    `/shipments/courier-invoices/${id}/progress`,
  );
}

/** A manual settlement adjustment forcing net payable to match the courier's
 *  own portal total. `amount` is a SIGNED delta to net payable (negative reduces
 *  it). */
export interface CourierInvoiceAdjustment {
  label: string;
  amount: number;
}

/** Set / edit / clear the manual net-payable adjustment on an invoice. `amount`
 *  is the signed delta (0 clears it). Returns the refreshed invoice detail. */
export function setCourierInvoiceAdjustment(
  id: number,
  amount: number,
  label?: string,
) {
  return apiFetch<CourierInvoiceDetail>(
    `/shipments/courier-invoices/${id}/adjustment`,
    { method: 'POST', body: { amount, ...(label ? { label } : {}) } },
  );
}

export interface CourierInvoiceTotals {
  rows: number;
  paidRows: number;
  codCollected: number;
  shipping: number;
  fuel: number;
  tax: number;
  deductions: number;
  netPayable: number;
}

/** One invoice + its reconciliation (also the apply-progress poll). Carries the
 *  summary view (`totals` + `taxBreakdown` + `adjustment`) for the in-app View. */
export interface CourierInvoiceDetail extends CourierInvoice {
  summary: CourierInvoiceSummary;
  lines: CourierInvoiceLine[];
  totals: CourierInvoiceTotals;
  taxBreakdown: CourierDeductionComponent[] | null;
  adjustment: CourierInvoiceAdjustment | null;
}

export function getCourierInvoice(id: number) {
  return apiFetch<CourierInvoiceDetail>(`/shipments/courier-invoices/${id}`);
}

export function listCourierInvoices() {
  return apiFetch<CourierInvoice[]>('/shipments/courier-invoices');
}

/** Delete an uploaded statement. An applied one un-settles its parcels, so their
 *  COD goes back to Receivable. Returns how many shipments were released. */
export function deleteCourierInvoice(id: number) {
  return apiFetch<{ deleted: true; unsettled: number; isRollup: boolean }>(
    `/shipments/courier-invoices/${id}`,
    { method: 'DELETE' },
  );
}

/** Re-generate the branded statement PDF. */
/** Mark/unmark a courier statement as posted into the tenant's ERP. */
export function setCourierInvoiceErpPosted(id: number, posted: boolean) {
  return apiFetch<{ ok: boolean; posted: boolean }>(
    `/shipments/courier-invoices/${id}/erp-posted`,
    { method: 'PATCH', body: { posted } },
  );
}

export function courierInvoicePdf(id: number) {
  return apiFetch<{ url: string }>(`/shipments/courier-invoices/${id}/pdf`, {
    method: 'POST',
  });
}

/** Manually mark an order confirmed (no-WhatsApp / never answered the template). */
export function markOrderConfirmed(orderGid: string) {
  return apiFetch<{ ok: true }>('/shopify/orders/mark-confirmed', {
    method: 'POST',
    body: { orderGid },
  });
}

/** Mark an order "no response" (called an Awaiting / No-WhatsApp customer, no
 *  answer). Applies the "❌ NO RESPONSE" Shopify tag + the CodesApp badge. */
export function markOrderNoResponse(orderGid: string) {
  return apiFetch<{ ok: true }>('/shopify/orders/mark-no-response', {
    method: 'POST',
    body: { orderGid },
  });
}

/**
 * Manually (re)send the configured confirmation template. Pass `phone` to send
 * to an alternate number (the "Send to another number" action on No-WhatsApp
 * orders) — the order's own phone/address stay unchanged.
 */
export function resendConfirmation(orderGid: string, phone?: string) {
  return apiFetch<{ sent: boolean }>('/shopify/orders/resend-confirmation', {
    method: 'POST',
    body: phone ? { orderGid, phone } : { orderGid },
  });
}

export interface EditableLineItem {
  lineItemId: string;
  variantId: string | null;
  title: string;
  variantTitle: string | null;
  quantity: number;
  /** GROSS per-unit price (pre-discount). */
  price: string | null;
  /** ALL discounts on this line now. */
  discountAmount: number;
  /** The coupon / whole-order share, which can't be changed here. */
  lockedDiscount?: number;
  image: string | null;
}
export interface EditableOrder {
  fulfillmentStatus: string;
  editable: boolean;
  currency: string;
  items: EditableLineItem[];
  /** Bundles on the order; their lines are also in `items`. */
  bundles?: Array<{
    key: string;
    variantId: string | null;
    title: string;
    price: number;
    parts: Array<BundlePartInfo & { lines: Array<{ lineItemId: string; quantity: number; unitPrice: number }> }>;
  }>;
  shipping: { title: string; amount: number } | null;
  shippingAddress: { address1: string | null; city: string | null; countryCode: string | null } | null;
  /** Set when editing is blocked (e.g. a booked shipment) — shown in the editor. */
  blockedReason?: string | null;
  /** Authoritative current order total (incl. order-level discounts). */
  currentTotal?: number | null;
  /** What the courier collects now (after an advance kept in CodesApp). */
  currentCollect?: number | null;
}

/** What is inside each bundle variant, priced inside the bundle. */
export function getBundleParts(variantIds: string[], storeId?: number | null) {
  return apiFetch<Record<string, { title: string; price: number; parts: BundlePartInfo[] }>>('/shopify/bundle-parts', {
    method: 'POST',
    body: { variantIds, ...(storeId ? { storeId } : {}) },
  });
}

/** Fetch an order's current line items + shipping for the in-app editor. */
export function getOrderEditable(orderGid: string) {
  return apiFetch<EditableOrder & { storeId?: number | null }>('/shopify/orders/editable', {
    params: { orderGid },
  });
}

/** Item-edit changes. `discountAmount` = ABSOLUTE target discount for a line
 *  (per-line + share of any whole-order discount, computed client-side).
 *  `shipping`: omit = leave; null = no charge; {title,amount} = set it. */
export type OrderEditChanges = {
  updates?: Array<{
    /** The original order line-item id — matched exactly server-side. */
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
export function editOrderItems(orderGid: string, body: OrderEditChanges) {
  return apiFetch<{ ok: true }>('/shopify/orders/edit-items', {
    method: 'POST',
    body: { orderGid, ...body },
  });
}

/** Live authoritative total for an in-progress items edit (stages against
 *  Shopify, no commit). `warnings` flags anything Shopify would reject. */
export function previewOrderEdit(orderGid: string, body: OrderEditChanges) {
  return apiFetch<{
    subtotal: number | null;
    total: number | null;
    outstanding: number | null;
    /** What the courier will collect. */
    collect?: number | null;
    currency: string;
    warnings: string[];
    /** Refused parts; ref = order line id, `add:<index>` or null. */
    issues?: Array<{ ref: string | null; message: string }>;
  }>('/shopify/orders/edit-preview', { method: 'POST', body: { orderGid, ...body } });
}

/** Bulk-book the selected orders (each uses its city-suggested courier). */
export function bulkBookShipments(
  orderGids: string[],
  courierType?: CourierType,
  courierByGid?: Record<string, CourierType>,
) {
  return apiFetch<{ queued: number }>('/shipments/bulk-book', {
    method: 'POST',
    body: {
      orderGids,
      ...(courierType ? { courierType } : {}),
      ...(courierByGid && Object.keys(courierByGid).length ? { courierByGid } : {}),
    },
  });
}

export interface BookingProgressRow {
  // null for a synthetic pre-flight-failure row (order never produced a shipment).
  shipmentId: number | null;
  orderGid: string;
  orderName: string | null;
  courier: CourierType | null;
  status: string | null;
  trackingNumber: string | null;
  error: string | null;
}

/** Poll the live state of a bulk-book batch by the order GIDs submitted. */
export function bookingProgress(orderGids: string[]) {
  return apiFetch<{ rows: BookingProgressRow[] }>('/shipments/booking-progress', {
    method: 'POST',
    body: { orderGids },
  });
}

// --- Bulk cancel (unbook / full cancel) -----------------------------------
export type BulkCancelMode = 'unbook' | 'cancel';

/**
 * Start a bulk cancel over the given order GIDs. `unbook` cancels the BOOKING
 * (courier + Shopify unfulfill) so each order returns to To-book — orders with
 * no active booking are skipped. `cancel` fully cancels + archives the ORDER.
 * Returns a batchId to poll via `bulkCancelProgress`.
 */
export function bulkCancelShipments(body: {
  mode: BulkCancelMode;
  orderGids: string[];
}) {
  return apiFetch<{ batchId: string; queued: number }>('/shipments/bulk-cancel', {
    method: 'POST',
    body,
  });
}

export interface BulkCancelProgress {
  batchId: string;
  mode: BulkCancelMode;
  total: number;
  processed: number;
  succeeded: number;
  skipped: number;
  failed: number;
  finished: boolean;
  errors: string[];
}

/** Poll a bulk-cancel batch's live counters. */
export function bulkCancelProgress(batchId: string) {
  return apiFetch<BulkCancelProgress>('/shipments/bulk-cancel/progress', {
    method: 'POST',
    body: { batchId },
  });
}

/** Edit an order's shipping address — writes to Shopify AND the local mirror. */
export function updateOrderAddress(body: {
  orderGid: string;
  name?: string;
  phone?: string;
  email?: string;
  address1?: string;
  address2?: string;
  city?: string;
  countryCode?: string;
  zip?: string;
}) {
  return apiFetch<{ ok: true }>('/shopify/orders/update-address', {
    method: 'POST',
    body,
  });
}

export function listShipments(params: {
  status?: ShipmentStatus;
  courierType?: CourierType;
  needsAttention?: boolean;
  loadsheetPending?: boolean;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
} = {}) {
  const q = new URLSearchParams();
  if (params.status) q.set('status', params.status);
  if (params.courierType) q.set('courierType', params.courierType);
  if (params.needsAttention) q.set('needsAttention', 'true');
  if (params.loadsheetPending) q.set('loadsheetPending', 'true');
  if (params.from) q.set('from', params.from);
  if (params.to) q.set('to', params.to);
  if (params.page) q.set('page', String(params.page));
  if (params.pageSize) q.set('pageSize', String(params.pageSize));
  const qs = q.toString();
  return apiFetch<{
    rows: Shipment[];
    total: number;
    page: number;
    pageSize: number;
  }>(`/shipments${qs ? `?${qs}` : ''}`);
}

export function bookShipment(body: {
  shopifyOrderName: string;
  shopifyOrderGid?: string;
  courierType?: CourierType;
  overrideAddressIssue?: boolean;
}) {
  return apiFetch<Shipment>('/shipments', {
    method: 'POST',
    body,
  });
}

/** Fulfil an order WITHOUT booking a courier (Shopify-style manual fulfilment). */
export function manualFulfill(body: {
  shopifyOrderName: string;
  shopifyOrderGid?: string;
  trackingNumber?: string;
  notifyCustomer?: boolean;
  markPaid?: boolean;
}) {
  return apiFetch<Shipment>('/shipments/manual-fulfill', {
    method: 'POST',
    body,
  });
}

/** Mark a COD order PAID in Shopify (cash collected / manual settlement). */
export function markOrderPaid(shopifyOrderName: string, shopifyOrderGid?: string) {
  return apiFetch<{ ok: boolean; alreadyPaid: boolean }>('/shipments/mark-order-paid', {
    method: 'POST',
    body: shopifyOrderGid ? { shopifyOrderName, shopifyOrderGid } : { shopifyOrderName },
  });
}

export interface TrackingCheckpoint {
  status: string;
  detail?: string;
  at?: string;
}
export interface TrackingHistory {
  courier: CourierType;
  trackingNumber: string | null;
  status: ShipmentStatus;
  supported: boolean;
  checkpoints: TrackingCheckpoint[];
}
/** Native tracking checkpoint history for a shipment (couriers whose portal
 *  can't be embedded — Leopards). `supported:false` → use the iframe. */
export function getTrackingHistory(shipmentId: number) {
  return apiFetch<TrackingHistory>(`/shipments/${shipmentId}/tracking`);
}

/** The tenant's connected couriers. `bookable` → book pickers; `configured`
 *  → filters (includes couriers switched off for new orders). */
export interface TenantCouriers {
  bookable: CourierType[];
  configured: CourierType[];
}

let tenantCouriersPromise: Promise<TenantCouriers> | null = null;
export function getTenantCouriers(fresh = false): Promise<TenantCouriers> {
  if (fresh || !tenantCouriersPromise) {
    tenantCouriersPromise = apiFetch<TenantCouriers>('/shipments/couriers').catch((e) => {
      tenantCouriersPromise = null;
      throw e;
    });
  }
  return tenantCouriersPromise;
}

export function suggestCourier(city: string) {
  return apiFetch<CourierSuggestion[]>(
    `/shipments/suggest-courier?city=${encodeURIComponent(city)}`,
  );
}

/** Book an address-issue parcel directly (the flag is advisory). Optionally
 *  switch the courier first (from the row's dropdown). */
export function resolveAddressIssue(id: number, courierType?: CourierType) {
  return apiFetch<void>(`/shipments/${id}/resolve-address-issue`, {
    method: 'POST',
    body: courierType ? { courierType } : {},
  });
}

/** Clear an address_issue WITHOUT booking — returns the order to "To book"
 *  (drops the shipment row) so the agent re-books deliberately. */
export function revertAddressIssue(id: number) {
  return apiFetch<{ reverted: boolean }>(`/shipments/${id}/revert-address-issue`, {
    method: 'POST',
  });
}

export function redeliverShipment(id: number) {
  return apiFetch<void>(`/shipments/${id}/redeliver`, { method: 'POST' });
}

/** Send shipper advice on an attempted parcel: request a re-attempt or a return
 *  (works for PostEx/Trax/Leopards/Rocket). `reference` is the courier-side
 *  handle for the filed request when it files one — e.g. Rocket's Complaint Id
 *  (Rocket processes shipper advice as a complaint, out-of-band). */
export function sendShipperAdvice(
  id: number,
  action: 'reattempt' | 'return',
  remarks: string,
) {
  return apiFetch<{ ok: boolean; reference?: string }>(`/shipments/${id}/shipper-advice`, {
    method: 'POST',
    body: { action, remarks },
  });
}

/** Bulk shipper advice — post ONE decision + shared remarks to many flagged
 *  parcels by shipment id. Unsupported couriers (M&P/manual) are skipped. */
export function bulkShipperAdvice(
  shipmentIds: number[],
  action: 'reattempt' | 'return',
  remarks: string,
) {
  return apiFetch<{
    sent: number;
    rejected: number;
    skipped: number;
    notFound: number;
    rejectedOrders: string[];
    skippedCouriers: string[];
  }>('/shipments/shipper-advice/bulk', {
    method: 'POST',
    body: { shipmentIds, action, remarks },
  });
}

/** Cancel/undo a booking: cancels at the courier, unfulfills the Shopify order,
 *  strips the courier tag, and returns the order to the To-book queue. */
export function cancelBooking(id: number) {
  return apiFetch<{ cancelledAtCourier: boolean; unfulfilled: boolean; freed: boolean }>(
    `/shipments/${id}/cancel-booking`,
    { method: 'POST' },
  );
}

export interface GeneratedLabel {
  shipmentId: number;
  trackingNumber: string;
  url: string;
}

export interface ReplacementBoardRow {
  id: number;
  courierType: CourierType;
  courierLabel: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  status: ShipmentStatus | string;
  city: string | null;
  orderName: string | null;
  ticketId: number | null;
  contactName: string | null;
  onLoadsheet: boolean;
  labelReady: boolean;
  createdAt: string;
}

/** Every replacement parcel for the tenant — the Dispatch → Replacements board. */
export function listReplacements() {
  return apiFetch<ReplacementBoardRow[]>('/shipments/replacements');
}

/** Fetch printable shipping labels for the selected parcels (single courier). */
export function generateLabels(shipmentIds: number[]) {
  return apiFetch<{ courier: string; labels: GeneratedLabel[] }>('/shipments/labels', {
    method: 'POST',
    body: { shipmentIds },
  });
}

/** Recover an already-generated courier loadsheet by its id (e.g. one Leopards
 *  made but our side lost) — downloads it + attaches the matching parcels. */
export function importLoadsheet(courierType: CourierType, loadsheetId: string) {
  return apiFetch<{
    batchId: number;
    loadsheetId: string;
    onLoadsheet: number;
    matched: number;
    unmatched: number;
    pdf: boolean;
    /** true = the number was already a row; its PDF was downloaded again onto it */
    existing?: boolean;
    /** true = several courier sheets; their PDFs download in the background */
    queued?: boolean;
  }>('/shipments/loadsheets/import', {
    method: 'POST',
    body: { courierType, loadsheetId },
  });
}

/** Build ONE downloadable PDF of the courier's slips, 2 per A4 page (single
 *  courier; Trax/PostEx/Rocket only — Leopards uses its own combined file). */
export function downloadSlips(shipmentIds: number[]) {
  return apiFetch<{ courier: string; url: string; parcels: number }>('/shipments/slips', {
    method: 'POST',
    body: { shipmentIds },
  });
}

/** Downloadable product pick sheet (aggregated quantities) for one loadsheet. */
export function loadsheetPicklist(batchId: number) {
  return apiFetch<{ url: string; skus: number; totalUnits: number; parcels: number }>(
    `/shipments/loadsheets/${batchId}/picklist`,
  );
}

/** ONE combined pick sheet across every loadsheet batch generated in a day
 *  (all couriers). `from`/`to` are ISO day bounds. */
export function combinedPicklist(from: string, to: string) {
  const qs = new URLSearchParams({ from, to }).toString();
  return apiFetch<{ url: string; skus: number; totalUnits: number; parcels: number }>(
    `/shipments/loadsheets/picklist?${qs}`,
  );
}

/** Re-pull a created loadsheet's courier PDF (an awaiting_pdf batch whose PDF
 *  the courier hadn't finished rendering). Enqueues the fetch; poll for it. */
export function loadsheetFetchPdf(batchId: number) {
  return apiFetch<{ queued: boolean }>(
    `/shipments/loadsheets/${batchId}/fetch-pdf`,
    { method: 'POST' },
  );
}

/** Rebuild a batch's manifest PDF from our OWN data (all pinned parcels) —
 *  recovery when the courier returned an incomplete loadsheet PDF (e.g. PostEx
 *  split a >259-parcel request across sheets and gave back only one sheet's PDF).
 *  Replaces the batch's manifest with a complete CodesApp one. */
export function rebuildManifest(batchId: number) {
  return apiFetch<{ url: string; parcels: number; queued?: boolean }>(
    `/shipments/loadsheets/${batchId}/rebuild-manifest`,
    { method: 'POST' },
  );
}

/** Retry a failed loadsheet the right way: re-download the courier's PDF if the
 *  loadsheet already exists (a number was allotted), else regenerate. */
export function retryLoadsheet(batchId: number) {
  return apiFetch<{ mode: 'download' | 'regenerate'; batchId: number }>(
    `/shipments/loadsheets/${batchId}/retry`,
    { method: 'POST' },
  );
}

/** Delete a FAILED loadsheet batch (dead create-failure) so it stops occupying
 *  a row + its count in the totals. Backend rejects any non-failed batch. */
export function deleteLoadsheet(batchId: number) {
  return apiFetch<{ deleted: true }>(`/shipments/loadsheets/${batchId}`, {
    method: 'DELETE',
  });
}

/** Downloadable dispatch/invoice list (one row per order) for one loadsheet. */
export function loadsheetDispatchList(batchId: number) {
  return apiFetch<{ url: string; orders: number }>(
    `/shipments/loadsheets/${batchId}/dispatch-list`,
  );
}

/** 2-up slip PDF for every parcel on one loadsheet batch (byte-label couriers). */
export function loadsheetSlips(batchId: number) {
  return apiFetch<{ courier: string; url: string; parcels: number }>(
    `/shipments/loadsheets/${batchId}/slips`,
    { method: 'POST' },
  );
}

/**
 * A returned parcel was received back (RTO): blacklists the customer + cancels
 * & archives the order in Shopify. Destructive — confirm in the UI first.
 */
export function markShipmentReceived(id: number, receivedAt?: string, force = false) {
  return apiFetch<{
    blacklisted: boolean;
    cancelled: boolean;
    archived: boolean;
    alreadyProcessed: boolean;
  }>(`/shipments/${id}/mark-received`, {
    method: 'POST',
    body: { ...(receivedAt ? { receivedAt } : {}), ...(force ? { force: true } : {}) },
  });
}

/** Bulk RTO "mark received" — by shipment ids or by order numbers (with/without #).
 *  `receivedAt` (YYYY-MM-DD) backdates the whole batch to the day they came back. */
export function bulkReceiveShipments(body: {
  shipmentIds?: number[];
  orderNames?: string[];
  receivedAt?: string;
}) {
  return apiFetch<{ received: number; skipped: number; notFound: string[] }>(
    '/shipments/bulk-receive',
    { method: 'POST', body },
  );
}

export interface StagingCourier {
  courier: CourierType;
  total: number;
  withTracking: number;
  oldestDays: number | null;
}

export interface StagingSummary {
  couriers: StagingCourier[];
  totals: { total: number; withTracking: number };
}

/** Per-courier "ready to manifest" counts + oldest-waiting age (Dispatch lane). */
export function loadsheetStaging() {
  return apiFetch<StagingSummary>('/shipments/loadsheets/staging');
}

export function listLoadsheets(params?: {
  courier?: CourierType;
  from?: string;
  to?: string;
}) {
  const q = new URLSearchParams();
  if (params?.courier) q.set('courier', params.courier);
  if (params?.from) q.set('from', params.from);
  if (params?.to) q.set('to', params.to);
  const qs = q.toString();
  return apiFetch<LoadsheetBatch[]>(
    `/shipments/loadsheets/list${qs ? `?${qs}` : ''}`,
  );
}

export function generateLoadsheet(courierType: CourierType) {
  return apiFetch<LoadsheetBatch>('/shipments/loadsheets/generate', {
    method: 'POST',
    body: { courierType },
  });
}

export interface TrackingLookup {
  shipmentId: number;
  orderName: string | null;
  tracking: string | null;
  courier: CourierType;
  status: ShipmentStatus;
  customerName: string | null;
  receivedAt: string | null;
  deliveredAt?: string | null;
  codSettledAt?: string | null;
  /** False when the parcel is not a return (delivered, or cancelled before pickup). */
  receivable?: boolean;
  notReturnReason?: string | null;
}

/** Resolve a scanned AWB/CN barcode to an order (barcode-scan receive flow).
 *  Returns null when no shipment carries that tracking number. */
export function lookupByTracking(tn: string) {
  return apiFetch<TrackingLookup | null>(
    `/shipments/lookup-by-tracking?tn=${encodeURIComponent(tn)}`,
  );
}

/** Resolve an ORDER NUMBER to a parcel — the scanner's fallback for a damaged
 *  barcode. Returns null when no shipment matches that order. */
export function lookupByOrder(orderNo: string) {
  return apiFetch<TrackingLookup | null>(
    `/shipments/lookup-by-order?orderNo=${encodeURIComponent(orderNo)}`,
  );
}

/** Confirm a batch of returns — enqueues the receive automation (mark returned +
 *  received + blacklist + Shopify cancel/archive per parcel). Parcels arrive as
 *  scanned tracking numbers and/or manually-added shipment ids. */
export function confirmScannedReturns(input: {
  trackingNumbers?: string[];
  shipmentIds?: number[];
  receivedAt?: string;
}) {
  return apiFetch<{
    queued: number;
    refused?: { shipmentId: number; tracking: string | null; orderName: string | null; reason: string }[];
    notFound?: string[];
  }>('/shipments/rto-receive/scan', {
    method: 'POST',
    body: input,
  });
}

export interface ReturnsHistoryDay {
  day: string; // tenant-local YYYY-MM-DD
  from: string; // ISO — day start (for re-download)
  to: string; // ISO — day end
  parcels: number;
  couriers: Array<{ courier: string; count: number }>;
}
export interface ReturnsHistory {
  days: ReturnsHistoryDay[];
  totalParcels: number;
}

/** Browsable record of returns received, grouped by day. Each day is
 *  re-downloadable via returnsSheetUrl({ from: day.from, to: day.to }). */
export function getReturnsHistory(params: { from?: string; to?: string }) {
  const p = new URLSearchParams();
  if (params.from) p.set('from', params.from);
  if (params.to) p.set('to', params.to);
  const s = p.toString();
  return apiFetch<ReturnsHistory>(`/shipments/returns-history${s ? `?${s}` : ''}`);
}

/** Build the downloadable Returns Received sheet (PDF or CSV). Scope is either
 *  the scanned batch (shipmentIds) or a received_at date range. Returns a URL. */
export function returnsSheetUrl(opts: {
  format: 'pdf' | 'csv';
  shipmentIds?: number[];
  from?: string;
  to?: string;
}) {
  const p = new URLSearchParams({ format: opts.format });
  if (opts.shipmentIds?.length) p.set('shipmentIds', opts.shipmentIds.join(','));
  if (opts.from) p.set('from', opts.from);
  if (opts.to) p.set('to', opts.to);
  return apiFetch<{ url: string; parcels: number; units: number }>(
    `/shipments/returns-sheet?${p.toString()}`,
  );
}

/**
 * How many parcels in a loadsheet scope are ready vs still booking (no tracking
 * yet). Call before generating so the user is warned about parcels that would be
 * silently left off the manifest. Scope = a courier OR a parcel selection.
 */
export function loadsheetReadiness(scope: {
  courierType?: CourierType;
  shipmentIds?: number[];
}) {
  return apiFetch<{ ready: number; pending: number; pendingNames: string[] }>(
    '/shipments/loadsheets/readiness',
    { method: 'POST', body: scope },
  );
}

/** One action → a loadsheet per courier for the selected parcels (parallel). */
export function generateLoadsheetsForSelection(shipmentIds: number[]) {
  return apiFetch<{
    batches: { id: number; courier: CourierType; count: number }[];
  }>('/shipments/loadsheets/generate-selection', {
    method: 'POST',
    body: { shipmentIds },
  });
}

export interface CityCourierCell {
  courierType: CourierType;
  serves: boolean;
  cityCode: string | null;
  isDefault: boolean;
  active: boolean;
}

export interface CityCoverageRow {
  city: string;
  cityName: string;
  orders: number;
  defaultCourier: CourierType | null;
  couriers: CityCourierCell[];
}

export function getCityCoverage() {
  return apiFetch<CityCoverageRow[]>('/settings/couriers/city-coverage');
}

/** One courier's settled delivery record in one city (21–180 days old). */
export interface CityCourierPerf {
  courierType: CourierType;
  /** Settled parcels (delivered + returned). */
  parcels: number;
  delivered: number;
  returned: number;
  /** delivered ÷ parcels, null when no settled parcels. */
  rate: number | null;
}

export interface CityPerformance {
  windowDays: { from: number; to: number };
  cities: Array<{
    /** Same key as CityCoverageRow.cityName (lower-cased city text). */
    cityName: string;
    orders90d: number;
    value90d: number;
    couriers: CityCourierPerf[];
  }>;
}

/** Per-city × courier delivery performance for the Settings City → courier grid. */
export function getCityPerformance() {
  return apiFetch<CityPerformance>('/settings/couriers/city-performance');
}

/** Make a courier the default for many cities at once. */
export function bulkSetDefaultCourier(courierType: CourierType, cities: string[]) {
  return apiFetch<{ set: number; skipped: string[] }>(
    '/settings/couriers/city-mappings/bulk-default',
    { method: 'PUT', body: { courierType, cities } },
  );
}

/** Clear the default-courier choice for many cities. */
export function clearDefaultCourier(cities: string[]) {
  return apiFetch<{ cleared: number }>(
    '/settings/couriers/city-mappings/clear-default',
    { method: 'PUT', body: { cities } },
  );
}

export interface CourierPerfRow {
  courier: string;
  /** Raw courier_type enum value (e.g. 'rocket') — pass to the parcel drill-down. */
  courierType: string;
  total: number;
  delivered: number;
  /** All returns-to-origin (failed-delivery family + courier hand-backs). */
  returned: number;
  /** Subset of `returned` physically received back in hand. */
  returnedReceived: number;
  failed: number;
  inProgress: number;
  deliveryRate: number | null;
  failRate: number | null;
  /** returned ÷ total handed to the courier in the period (RTO rate). */
  returnRate: number | null;
  avgLeadDays: number | null;
}

export interface CourierPerfCity {
  city: string;
  total: number;
  couriers: Array<{
    courier: string;
    total: number;
    delivered: number;
    returned: number;
    failed: number;
    deliveryRate: number | null;
  }>;
}

export interface CourierPerformance {
  couriers: CourierPerfRow[];
  cities: CourierPerfCity[];
}

export function getCourierPerformance(params: { from?: string; to?: string; store?: number | null } = {}) {
  const q = new URLSearchParams();
  if (params.store) q.set('store', String(params.store));
  if (params.from) q.set('from', params.from);
  if (params.to) q.set('to', params.to);
  const qs = q.toString();
  return apiFetch<CourierPerformance>(`/shipments/performance${qs ? `?${qs}` : ''}`);
}

export type CourierPerfBucket = 'received' | 'in_return' | 'delivered';

export interface CourierPerfParcel {
  orderName: string;
  tracking: string | null;
  status: string | null;
  receivedAt: string | null;
  deliveredAt: string | null;
  customerName: string | null;
  city: string | null;
  amount: number | null;
  currency: string | null;
}

export function getCourierPerformanceParcels(params: {
  courier: string;
  bucket: CourierPerfBucket;
  from?: string;
  to?: string;
  store?: number | null;
}) {
  const q = new URLSearchParams();
  if (params.store) q.set('store', String(params.store));
  q.set('courier', params.courier);
  q.set('bucket', params.bucket);
  if (params.from) q.set('from', params.from);
  if (params.to) q.set('to', params.to);
  return apiFetch<CourierPerfParcel[]>(`/shipments/performance/parcels?${q.toString()}`);
}

/** On/off list for the courier-routing screen (Dispatch lead): no saved
 *  values, secrets or webhook URLs. */
export interface CourierRoutingRow { courierType: CourierType; configured: boolean; bookingEnabled: boolean }
export function getCourierRouting() {
  return apiFetch<CourierRoutingRow[]>('/settings/couriers/routing');
}

export function getCourierSettings() {
  return apiFetch<CourierStatusRow[]>('/settings/couriers');
}

export interface CourierSyncSchedule {
  /** Configured interval in minutes; null = using the platform default. */
  intervalMinutes: number | null;
  /** The interval actually in effect (configured ?? default). */
  effectiveMinutes: number;
  defaultMinutes: number;
  minMinutes: number;
  maxMinutes: number;
  lastRunAt: string | null;
  nextDueAt: string | null;
}

/** Per-tenant courier status-sync (= shipper-advice + delivery-status) cadence. */
export function getCourierSyncSchedule() {
  return apiFetch<CourierSyncSchedule>('/settings/couriers/sync-schedule');
}

/** Set the cadence. Pass null to fall back to the platform default. */
export function setCourierSyncSchedule(intervalMinutes: number | null) {
  return apiFetch<{ intervalMinutes: number | null }>(
    '/settings/couriers/sync-schedule',
    { method: 'PUT', body: { intervalMinutes } },
  );
}

export function setCourierCredentials(
  courierType: CourierType,
  credentials: Record<string, string>,
) {
  return apiFetch<{ courierType: CourierType; webhookUrl: string; webhookError?: string }>(
    `/settings/couriers/${courierType}`,
    { method: 'PUT', body: { credentials } },
  );
}

export function deleteCourierCredentials(courierType: CourierType) {
  return apiFetch<void>(`/settings/couriers/${courierType}`, { method: 'DELETE' });
}

/** Activate / deactivate a courier for NEW bookings without removing its
 *  credentials. Existing orders keep syncing either way. */
export function setCourierBookingEnabled(
  courierType: CourierType,
  enabled: boolean,
) {
  return apiFetch<{ courierType: CourierType; bookingEnabled: boolean }>(
    `/settings/couriers/${courierType}/booking`,
    { method: 'PATCH', body: { enabled } },
  );
}

/** Trax pickup addresses for the dropdown (requires the token to be saved). */
export function getTraxPickupAddresses() {
  return apiFetch<Array<{ id: string; label: string }>>(
    '/settings/couriers/trax/pickup-addresses',
  );
}

export function getMnpLocations() {
  return apiFetch<Array<{ id: string; label: string }>>(
    '/settings/couriers/mnp/locations',
  );
}

/** One-time: fetch M&P's city list via API and seed it into CodesApp. */
export function seedMnpCities() {
  return apiFetch<{ seeded: number }>('/settings/couriers/mnp/seed-cities', {
    method: 'POST',
  });
}

export interface NeedsReviewRow {
  kind: 'paid_then_received' | 'received_then_delivered' | 'short_paid_marked_paid';
  shipmentId: number | null;
  orderName: string | null;
  courier: string | null;
  tracking: string | null;
  deliveredAt: string | null;
  receivedAt: string | null;
  settledAt: string | null;
  statement: string | null;
  amount: number | null;
  shortBy: number | null;
  contactId: number | null;
  contactBlocked: boolean;
  receivedBy: string | null;
}

/** Parcels whose records disagree in a way that costs money (owner/admin). */
export function getNeedsReview() {
  return apiFetch<{ rows: NeedsReviewRow[] }>('/shipments/needs-review');
}
