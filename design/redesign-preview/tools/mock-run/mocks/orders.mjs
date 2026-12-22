// Mock data for the Orders floor screens (pack, scan returns, returns history,
// dispatch / load sheets, order page extras). Invented shop "Meher Lane";
// every name, number and tracking code here is invented.
// Returns the DATA part of the {success,data} envelope, or undefined.

const DAY = 86_400_000;
const now = Date.now();
const iso = (msAgo) => new Date(now - msAgo).toISOString();
const ymd = (d) => d.toISOString().slice(0, 10);

/* ------------------------------------------------------------ parcels */
const PARCELS = [
  { shipmentId: 9101, orderName: '#4821', tracking: 'LE7790412265', courier: 'leopards', courierLabel: 'Leopards', status: 'booked', customerName: 'Sana Tariq', city: 'Lahore', cod: 4850 },
  { shipmentId: 9102, orderName: '#4822', tracking: 'TX2046618830', courier: 'trax', courierLabel: 'Trax', status: 'booked', customerName: 'Hamza Qureshi', city: 'Karachi', cod: null },
  { shipmentId: 9103, orderName: '#4799', tracking: 'PX55120093417', courier: 'postex', courierLabel: 'PostEx', status: 'failed', customerName: 'Areeba Naseem', city: 'Faisalabad', cod: 3290 },
  { shipmentId: 9104, orderName: '#4776', tracking: 'LE7790400918', courier: 'leopards', courierLabel: 'Leopards', status: 'returned', customerName: 'Bilal Chaudhry', city: 'Multan', cod: 6100 },
  { shipmentId: 9105, orderName: '#4760', tracking: 'TX2046601177', courier: 'trax', courierLabel: 'Trax', status: 'delivered', customerName: 'Noor Fatima', city: 'Islamabad', cod: 2750 },
  { shipmentId: 9106, orderName: '#4755', tracking: 'PX55120088102', courier: 'postex', courierLabel: 'PostEx', status: 'returned', customerName: 'Usman Javed', city: 'Rawalpindi', cod: 5400, receivedDaysAgo: 2 },
];
const ITEMS = [
  [
    { title: 'Embroidered Lawn Suit', variant: 'Teal / Medium', sku: 'ML-LWN-TL-M', quantity: 1, shelf: 'A3', itemCode: '1042' },
    { title: 'Chiffon Dupatta', variant: 'Ivory', sku: 'ML-DUP-IV', quantity: 2, shelf: 'B1', itemCode: '2210' },
    { title: 'Khussa Flats', variant: 'Gold / 38', sku: 'ML-KHS-GD-38', quantity: 1, shelf: null, itemCode: null },
  ],
  [
    { title: 'Cotton Kurta', variant: 'Navy / Large', sku: 'ML-KRT-NV-L', quantity: 2, shelf: 'C2', itemCode: '1187' },
    { title: 'Silk Scarf', variant: 'Rust', sku: 'ML-SCF-RS', quantity: 1, shelf: 'B4', itemCode: '2301' },
  ],
];
const norm = (s) => String(s || '').trim().toUpperCase().replace(/^#/, '');
const findParcel = (code) => {
  const c = norm(code);
  if (!c) return null;
  return PARCELS.find((p) => norm(p.tracking) === c || norm(p.orderName) === c) ?? null;
};

function packParcel(code) {
  // Any code finds a parcel so the screen can be photographed with any input.
  const p = findParcel(code) ?? PARCELS[0];
  const i = PARCELS.indexOf(p);
  return {
    shipmentId: p.shipmentId,
    orderName: p.orderName,
    tracking: p.tracking,
    courier: p.courierLabel,
    status: p.status,
    customerName: p.customerName,
    city: p.city,
    cod: p.cod,
    items: ITEMS[i % ITEMS.length],
    packedAt: i === 1 ? iso(3 * 3_600_000) : null,
    packedBy: i === 1 ? 'Imran Sheikh' : null,
  };
}

function trackingLookup(p) {
  const received = p.receivedDaysAgo != null ? iso(p.receivedDaysAgo * DAY) : null;
  const notReturn =
    p.status === 'delivered'
      ? 'This parcel was delivered to the customer.'
      : p.status === 'booked'
        ? 'This parcel has not left for delivery yet.'
        : null;
  return {
    shipmentId: p.shipmentId,
    orderName: p.orderName,
    tracking: p.tracking,
    courier: p.courier,
    status: p.status,
    customerName: p.customerName,
    receivedAt: received,
    deliveredAt: p.status === 'delivered' ? iso(4 * DAY) : null,
    codSettledAt: null,
    receivable: !notReturn,
    notReturnReason: notReturn,
  };
}

/* ----------------------------------------------------- returns history */
function returnsHistory() {
  const mixes = [
    [['Leopards', 6], ['Trax', 4], ['PostEx', 3]],
    [['Trax', 5], ['PostEx', 2]],
    [['Leopards', 9], ['Trax', 3], ['PostEx', 4], ['M&P', 1]],
    [['PostEx', 3]],
    [['Leopards', 4], ['Trax', 6]],
    [['Leopards', 7], ['PostEx', 5], ['Trax', 2]],
    [['Trax', 3], ['Leopards', 2]],
  ];
  const today = new Date(now);
  const days = [];
  mixes.forEach((mix, i) => {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (i + (i > 3 ? 1 : 0))));
    if (d.getUTCMonth() !== today.getUTCMonth()) return;
    const from = new Date(d.getTime() - 5 * 3_600_000); // PKT day start
    const couriers = mix.map(([courier, count]) => ({ courier, count }));
    days.push({
      day: ymd(d),
      from: from.toISOString(),
      to: new Date(from.getTime() + DAY - 1).toISOString(),
      parcels: couriers.reduce((n, c) => n + c.count, 0),
      couriers,
    });
  });
  return { days, totalParcels: days.reduce((n, d) => n + d.parcels, 0) };
}

/* ---------------------------------------------------------- load sheets */
const STAGING = {
  couriers: [
    { courier: 'leopards', total: 42, withTracking: 40, oldestDays: 1 },
    { courier: 'trax', total: 27, withTracking: 27, oldestDays: 0 },
    { courier: 'postex', total: 18, withTracking: 18, oldestDays: 2 },
    { courier: 'mnp', total: 1, withTracking: 1, oldestDays: 8 },
  ],
  totals: { total: 88, withTracking: 86 },
};
const SHEETS = [
  { id: 318, courier_type: 'leopards', status: 'ready', courier_loadsheet_id: '8209114', pdf_media_url: '/storage/media/mock/loadsheet-318.pdf', shipment_count: 38, error: null, created_at: iso(2 * 3_600_000) },
  { id: 317, courier_type: 'trax', status: 'awaiting_pdf', courier_loadsheet_id: 'TRX-551204', pdf_media_url: null, shipment_count: 24, error: null, created_at: iso(3 * 3_600_000) },
  { id: 316, courier_type: 'postex', status: 'ready', courier_loadsheet_id: null, pdf_media_url: '/storage/media/mock/loadsheet-316.pdf', shipment_count: 31, error: 'PostEx made this sheet but its answer was lost. 31 parcels kept, sheet drawn by CodesApp.', created_at: iso(DAY + 2 * 3_600_000) },
  { id: 315, courier_type: 'leopards', status: 'ready', courier_loadsheet_id: '8208790,8208791', pdf_media_url: '/storage/media/mock/loadsheet-315.pdf', shipment_count: 72, error: null, created_at: iso(DAY + 4 * 3_600_000) },
  { id: 314, courier_type: 'mnp', status: 'failed', courier_loadsheet_id: null, pdf_media_url: null, shipment_count: 6, error: 'M&P did not answer in time. Parcels were released, try again.', created_at: iso(2 * DAY + 3_600_000) },
  { id: 313, courier_type: 'trax', status: 'ready', courier_loadsheet_id: 'TRX-550871', pdf_media_url: '/storage/media/mock/loadsheet-313.pdf', shipment_count: 19, error: null, created_at: iso(2 * DAY + 5 * 3_600_000) },
];

/* ------------------------------------------------------------- tracking */
function trackingHistory(id) {
  const p = PARCELS.find((x) => x.shipmentId === id) ?? PARCELS[3];
  const back = p.status === 'returned' || p.status === 'failed';
  const checkpoints = [
    ...(back
      ? [
          { status: 'Returned to shipper', detail: `${p.city} hub`, at: iso(1 * DAY) },
          { status: 'Return in transit', detail: 'Customer refused the parcel', at: iso(2 * DAY) },
          { status: 'Delivery attempted', detail: 'Customer not answering the phone', at: iso(3 * DAY) },
        ]
      : p.status === 'delivered'
        ? [{ status: 'Delivered', detail: `Received by ${p.customerName}`, at: iso(4 * DAY) }]
        : []),
    { status: 'Out for delivery', detail: `${p.city} delivery centre`, at: iso(4 * DAY + 5 * 3_600_000) },
    { status: 'Arrived at destination hub', detail: p.city, at: iso(5 * DAY) },
    { status: 'In transit', detail: 'Karachi sorting facility', at: iso(6 * DAY) },
    { status: 'Shipment picked up', detail: 'Meher Lane warehouse', at: iso(6 * DAY + 6 * 3_600_000) },
    { status: 'Booked', at: iso(7 * DAY) },
  ];
  return {
    courier: p.courier,
    trackingNumber: p.tracking,
    status: p.status === 'booked' ? 'in_transit' : p.status,
    supported: true,
    checkpoints: p.status === 'booked' ? checkpoints.slice(-3) : checkpoints,
  };
}

/* ------------------------------------------------------- contact orders */
function contactOrders() {
  const o = (n, days, total, extra = {}) => ({
    orderGid: `gid://shopify/Order/70000${n}`,
    orderName: `#${n}`,
    financialStatus: 'pending',
    fulfillmentStatus: 'fulfilled',
    shipmentId: 9000 + (n % 1000),
    shipmentStatus: 'delivered',
    returned: false,
    courierType: 'leopards',
    trackingNumber: `LE77903${String(n).padStart(5, '0')}`,
    trackingUrl: null,
    total,
    outstanding: 0,
    currency: 'PKR',
    createdAt: iso(days * DAY),
    itemsSummary: 'Embroidered Lawn Suit × 1',
    cancelled: false,
    archived: true,
    manualConfirmedAt: null,
    noResponseAt: null,
    courierInvoiceNumber: null,
    callCount: 0,
    lastCall: null,
    ...extra,
  });
  const orders = [
    o(4821, 1, 4850, { financialStatus: 'pending', fulfillmentStatus: 'unfulfilled', shipmentId: null, shipmentStatus: null, courierType: null, trackingNumber: null, outstanding: 4850, archived: false, itemsSummary: 'Embroidered Lawn Suit × 1, Chiffon Dupatta × 2' }),
    o(4410, 34, 6200, { financialStatus: 'paid', itemsSummary: 'Cotton Kurta × 2' }),
    o(4102, 71, 3150, { shipmentStatus: 'returned', returned: true, cancelled: true, courierType: 'trax', trackingNumber: 'TX2046577120', itemsSummary: 'Silk Scarf × 1, Khussa Flats × 1' }),
    o(3877, 118, 5400, { financialStatus: 'paid', courierType: 'postex', trackingNumber: 'PX55120041190', itemsSummary: 'Chiffon Dupatta × 3' }),
  ];
  return {
    count: orders.length,
    lifetime: { count: 4, value: 16450, gross: 21300, keptCount: 3, firstOrderAt: iso(118 * DAY) },
    orders,
  };
}

/* ---------------------------------------------------------------- route */
export default function ordersMock(u, ctx) {
  if ((ctx?.method ?? 'GET').toUpperCase() !== 'GET') return undefined;
  const p = u.pathname.replace(/^\/api/, '').replace(/\/+$/, '');
  const q = u.searchParams;

  // Pack station
  if (p === '/shipments/pack/lookup') return packParcel(q.get('code'));
  if (p === '/shipments/pack/stats') return { packedToday: 37, packedThisMonth: 812 };

  // Scan returns
  if (p === '/shipments/lookup-by-tracking') {
    const hit = findParcel(q.get('tn'));
    return hit ? trackingLookup(hit) : null;
  }
  if (p === '/shipments/lookup-by-order') {
    const hit = findParcel(q.get('orderNo'));
    return hit ? trackingLookup(hit) : null;
  }

  // Returns received
  if (p === '/shipments/returns-history') return returnsHistory();
  if (p === '/shipments/returns-sheet') return { url: '/storage/media/mock/returns-sheet.' + (q.get('format') === 'csv' ? 'csv' : 'pdf') };

  // Dispatch / load sheets
  if (p === '/shipments/loadsheets/staging') return STAGING;
  if (p === '/shipments/loadsheets/list') {
    const c = q.get('courier');
    return c ? SHEETS.filter((s) => s.courier_type === c) : SHEETS;
  }

  // Courier scans for one parcel (order page Shipping card, Activity, Track)
  const m = p.match(/^\/shipments\/(\d+)\/tracking$/);
  if (m) return trackingHistory(Number(m[1]));

  // Order page extras
  if (p === '/shopify/orders/by-contact') return contactOrders();
  if (p === '/shopify/orders/detail/live') return { ok: false, reason: 'Mock: live Shopify read is off, saved order data is shown.' };
  if (p === '/shopify/stores') return [{ id: 1, label: 'Meher Lane', isPrimary: true, tokenInvalid: false }];

  return undefined;
}
