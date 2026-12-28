// Mock API data for the PUBLIC per-order tracking page (/track/<slug>/<orderId>).
// Invented shop "Meher Lane" and an invented customer. Returns the DATA part of
// the envelope, or undefined for a path this file does not handle.
//
// Endpoints answered:
//   GET /api/public/track/<slug>/brand        (tab title + icon; the page's server
//                                              layout asks over https, so in the mock
//                                              run it normally falls back on its own)
//   GET /api/public/track/<slug>/<orderId>    (the order; any ?k= token is accepted)
//
// `design` comes from ctx.design, so the same path photographs both looks:
// shot {design:'new'} = parcel slip, {design:'legacy'} = today's page.
//
// Order ids (pick the state by id):
//   61676 on the way (cash on delivery)     61681 attempted, courier will retry
//   61677 out for delivery                  61682 returned to the store
//   61678 delivered (cash on delivery)      61683 delivery failed, going back
//   61679 delivered, paid online            61684 booking cancelled
//   61680 booked, waiting for pickup        61685 placed, no parcel yet
//   61686 long names + 4 items + discount   61687 ads switched on (two units)

const now = Date.now();
const ago = (h) => new Date(now - h * 3600e3).toISOString();

const pic = (label, bg = '#d9e2e7', fg = '#56657a') =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" fill="${bg}"/><circle cx="80" cy="66" r="30" fill="${fg}" opacity=".25"/><text x="80" y="130" font-family="Arial" font-size="18" font-weight="700" text-anchor="middle" fill="${fg}">${label}</text></svg>`,
  );

const BRAND = { name: 'Meher Lane', logo_url: null, whatsapp: '+92 312 7000000' };

const SHAWL = { title: 'Pashmina shawl', variant: 'Grey', qty: 2, price: '1950.00', image: pic('Shawl') };
const MUG = { title: 'Stoneware mug', variant: null, qty: 1, price: '350.00', image: null };

const CUSTOMER = {
  customer_name: 'Ayesha Khan',
  phone: '0300 1234567',
  city: 'Lahore',
  address: 'House 12, Street 4, Gulberg III, Near Liberty Market, Lahore',
};

const order = (id, placedH, o = {}) => ({
  order_name: '#' + id,
  created_at: ago(placedH),
  currency: 'PKR',
  items: [SHAWL, MUG],
  total_price: 4250,
  total_outstanding: 4250,
  financial_status: 'pending',
  fulfillment_status: 'fulfilled',
  ...CUSTOMER,
  ...o,
});

const leopards = (status, checkpoints, tn = 'LE7501234567') => ({
  courier_name: 'Leopards',
  status,
  tracking_number: tn,
  courier_url: 'https://www.leopardscourier.com/leopards-tracking?cn=' + tn,
  checkpoints, // oldest first, as the API sends them
});

const cp = (status, h, detail) => ({ status, at: ago(h), ...(detail ? { detail } : {}) });

const BOOKED = [cp('Shipment booked', 52, 'Karachi')];
const MOVING = [...BOOKED, cp('Picked up from shipper', 46, 'Karachi'), cp('Arrived at Karachi hub', 40), cp('Dispatched to Lahore', 30), cp('Arrived at Lahore hub', 9)];

const ORDERS = {
  61676: { order: order(61676, 60), delivery: leopards('in_transit', MOVING) },
  61677: { order: order(61677, 62), delivery: leopards('out_for_delivery', [...MOVING, cp('Out for delivery', 2, 'Rider: Imran')]) },
  61678: { order: order(61678, 96), delivery: leopards('delivered', [cp('Shipment booked', 88, 'Karachi'), cp('Picked up from shipper', 82, 'Karachi'), cp('Arrived at Lahore hub', 44), cp('Out for delivery', 34), cp('Delivered', 30, 'Received by: Ayesha')]) },
  61679: {
    order: order(61679, 120, { total_outstanding: 0, financial_status: 'paid' }),
    delivery: leopards('delivered', [cp('Shipment booked', 110, 'Karachi'), cp('Arrived at Lahore hub', 80), cp('Out for delivery', 60), cp('Delivered', 56, 'Received by: Ayesha')]),
  },
  61680: { order: order(61680, 20), delivery: leopards('booked', [cp('Shipment booked', 3, 'Karachi')]) },
  61681: { order: order(61681, 80), delivery: leopards('attempted', [...MOVING, cp('Out for delivery', 7), cp('Delivery attempted', 4, 'Consignee not available')]) },
  61682: {
    order: order(61682, 240),
    delivery: leopards('returned', [cp('Shipment booked', 230, 'Karachi'), cp('Arrived at Lahore hub', 200), cp('Delivery attempted', 180, 'Consignee refused'), cp('Return in process', 150), cp('Returned to shipper', 100, 'Karachi')]),
  },
  61683: {
    order: order(61683, 140),
    delivery: leopards('failed', [cp('Shipment booked', 130, 'Karachi'), cp('Arrived at Lahore hub', 100), cp('Delivery attempted', 80, 'Incomplete address'), cp('Being returned', 50)]),
  },
  61684: { order: order(61684, 30, { fulfillment_status: null }), delivery: leopards('cancelled', [cp('Shipment booked', 26, 'Karachi'), cp('Booking cancelled', 20)]) },
  61685: { order: order(61685, 2, { fulfillment_status: null }), delivery: null },
  61686: {
    order: order(61686, 70, {
      order_name: '#ML-2026-61686-R1',
      customer_name: 'Syeda Khadija Fatima Zaidi-Naqvi',
      city: 'Rahim Yar Khan',
      address: 'Flat 4-B, Second Floor, Al-Rehman Heights, Opposite Government Girls Degree College, Shahi Road, Rahim Yar Khan',
      items: [
        { title: 'Hand-embroidered khaddar throw with tassel border (queen size)', variant: 'Rust / 220 × 240 cm', qty: 1, price: '8900.00', image: pic('Throw') },
        SHAWL,
        { title: 'Canvas tote', variant: 'Natural', qty: 3, price: '750.00', image: pic('Tote') },
        MUG,
      ],
      total_price: 14700, // items 15,400 − 950 discount + 250 delivery
      total_outstanding: 14700,
    }),
    delivery: { courier_name: 'TCS', status: 'in_transit', tracking_number: '779412345678', courier_url: 'https://www.tcsexpress.com/track/779412345678', checkpoints: [cp('Booked', 40, 'Karachi'), cp('Departed from origin facility', 30), cp('Arrived at Rahim Yar Khan station — awaiting sorting and assignment to a delivery rider', 6)] },
  },
  61687: {
    order: order(61687, 60),
    delivery: leopards('in_transit', MOVING),
    ads: { client: 'ca-pub-0000000000000000', slots: { top: '1111111111', bottom: '2222222222' } },
  },
};

export default function tracking(u, ctx) {
  const m = u.pathname.match(/^\/api\/public\/track\/([^/]+)\/([^/]+)$/);
  if (!m || m[1] === 'lookup' || m[1] === 'ads') return undefined; // bare landing endpoints: not ours
  if (ctx.method && ctx.method !== 'GET') return undefined;
  if (m[2] === 'brand') return { name: BRAND.name, logo_url: BRAND.logo_url };
  const id = m[2].replace(/\D/g, '');
  const o = ORDERS[id] || ORDERS[61676];
  return { brand: BRAND, ads: null, ...o, design: ctx.design === 'new' ? 'new' : 'legacy' };
}
