// The dashboard of a workspace with several stores. Off unless MOCK_STORES=2 (or more) is
// set; loaded first, so it wins over the one-store answers. Shops and numbers are invented.
const N = Number(process.env.MOCK_STORES) || 0;
const STORES = ['Meher Lane', 'Noor Home', 'Gul Kids', 'Sahar Living'].map((label, i) => ({ id: i + 1, label, isPrimary: i === 0, tokenInvalid: false })).slice(0, N);
const SALES = { 1: [290100, 259000, 338400, 118, 104], 2: [122200, 132800, 141900, 51, 56], 3: [41000, 0, 46000, 17, 0], 4: [0, 9000, 0, 0, 3] };
const LANES = { 1: [14, 9, 412, 11, 4, 1240], 2: [6, 3, 168, 7, 3, 466], 3: [2, 0, 21, 0, 0, 40], 4: [0, 0, 0, 0, 0, 12] };
const SIDE = { 1: [82.1, 610, 1184000, 61000], 2: [70.8, 240, 381500, 38000], 3: [null, 0, 0, null], 4: [64, 25, 12000, null] };
const add = (o, ids) => ids.map((i) => o[i]).reduce((a, r) => r.map((v, k) => v + (a[k] ?? 0)), []);

export default function stores(u, ctx = {}) {
  if (!N || (ctx.method ?? 'GET') !== 'GET') return undefined;
  const p = u.pathname.replace(/^\/api/, '').replace(/\/+$/, '');
  const one = Number(u.searchParams.get('storeId') || u.searchParams.get('store')) || null;
  const ids = one ? [one] : STORES.map((s) => s.id);
  if (p === '/shopify/stores') return STORES;
  if (p === '/shipments/queue/lane-counts') {
    const [awaiting, confirmed, way, help, shipperAdvice, done] = add(LANES, ids);
    return { toBook: { total: awaiting + confirmed, confirmed, awaiting }, inFlight: { total: way, outForDelivery: 20 }, needsAttention: { total: help, addressIssue: 1, returned: 1, failed: 1, shipperAdvice }, delivered: { total: done } };
  }
  if (p === '/dashboard/stores') return STORES.map(({ id }) => ({ storeId: id, deliveryRate: SIDE[id][0], parcels: SIDE[id][1], cod: { amount: SIDE[id][2], parcels: 40 }, adSpend: SIDE[id][3] }));
  if (p === '/analytics/orders') {
    const [net, prev, gross, orders, oPrev] = add(SALES, ids);
    const rest = one ? 0 : 1; // two old orders without a store
    const hrs = [0, 0, 0, 0, 0, 0, 2, 5, 9, 14, 22, 31, 28, 24, 30, 26, 19, 12];
    const day = new Date().toISOString().slice(0, 10);
    return {
      currency: 'PKR', multiStore: N > 1, storeId: one,
      kpis: { gross: { value: gross + rest * 3900, prev: null }, net: { value: net + rest * 3600, prev }, orders: { value: orders + rest * 2, prev: oPrev }, ordersNet: { value: orders, prev: oPrev } },
      trend: hrs.map((v, i) => ({ bucket: `${day} ${String(i).padStart(2, '0')}:00`, net: (v * net) / 222, gross: (v * gross) / 222, orders: v })),
      storeSplit: STORES.map((s) => ({ storeId: s.id, label: s.label, isPrimary: s.isPrimary, net: SALES[s.id][0], netPrev: SALES[s.id][1], orders: SALES[s.id][3], ordersPrev: SALES[s.id][4], sales: SALES[s.id][2], shipped: 0, delivered: 0, deliveryRate: null, codOutstanding: 0 })),
    };
  }
  if (p === '/dashboard/manager') {
    const wide = one ? { allStores: true } : {};
    const q = one ? SIDE[one] : [78.9, 850, 1565500, 99000];
    return {
      needs: { unread: 9, unreadOldestMin: 101, overdueTickets: 2, unconfirmedOld: 6 }, sparks: [],
      ads: q[3] == null ? null : { spend: q[3], spendPrev: 1, roas: one === 2 ? null : 4.2, daily: [], sharedSpend: one === 2 },
      quality: { deliveryRate: q[0], deliveryRatePrev: q[0], rtoRate: q[0] == null ? null : 100 - q[0], rtoRatePrev: null, parcels: q[1] },
      flow: { placed: 900, confirmed: 760, shipped: 700, delivered: 520, rto: 90, rtoValue: 240000, cancelledBeforeBooking: 60, inTransit: 90 }, heat: null,
      target: one === 2 ? { month: '2027-01', target: null } : { month: '2027-01', target: 9000000, net: 5620000, pct: 62.4, projected: 8700000, neededPerDay: 307000, onTrack: false },
      hotspots: { storeRate: 14, cities: [] }, cod: { amount: q[2], parcels: 402, oldestDays: 19 },
      stock: { counted: 120, notCounted: 0, oversold: 1, out: 2, low: 4, expiring: 0, latePOs: 0, staleHolds: 0, runOutBeforeDelivery: [] }, conversations: null,
      brief: [{ tone: 'bad', text: '9 unread chats; the oldest has waited 101 min.', why: 'Customers who wait over 30 minutes confirm far fewer orders.', cta: 'Open inbox', href: '/inbox?status=unread', ...wide }, { tone: 'warn', text: '6 orders are over 24 h old and still unconfirmed.', why: 'Old unconfirmed orders are often cancelled.', cta: 'Confirm orders', href: '/orders/fulfillment?lane=unfulfilled&conf=unconfirmed' }],
      modules: {},
    };
  }
  return undefined;
}
