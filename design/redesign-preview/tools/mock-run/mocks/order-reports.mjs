// Order report, abandoned carts and orders from ads. Invented shop "Meher Lane".
const iso = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const k = (value, prev) => ({ value, prev, deltaPct: prev ? Math.round(((value - prev) / prev) * 1000) / 10 : null });
const it = (title, variantTitle, price, quantity = 1) => ({ variantId: 'gid://shopify/ProductVariant/1', title, variantTitle, price: String(price), quantity });
const cart = (id, contactName, city, h, items, o = {}) => ({ id, contactName, phone: '92300123456' + (id % 10), email: o.email ?? null, itemsSummary: items.map((i) => `${i.quantity}x ${i.title}`).join(', '), items, recoveryUrl: 'https://example.com/cart/' + id, totalPrice: items.reduce((a, i) => a + Number(i.price) * i.quantity, 0), currency: 'PKR', storeId: null, storeLabel: null, assignedUserId: o.who ?? null, assignedName: o.who ? 'Sana' : null, agentOutcome: o.out ?? null, address1: null, address2: null, city, province: null, zip: null, countryCode: 'PK', createdAt: iso(h) });
const ad = (n, customerName, city, h, orderValue, adHeadline, o = {}) => ({ orderGid: 'gid://shopify/Order/' + n, adminUrl: 'https://example.com/' + n, orderNo: '#' + n, dateCreated: iso(h), items: [{ title: 'Pashmina shawl', quantity: 2, variantTitle: 'Grey', productTitle: null, image: null }, { title: 'Stoneware mug', quantity: 1, variantTitle: null, productTitle: null, image: null }], city, customerName, contactEmail: null, agentName: null, adHeadline, adSourceType: 'ad', localStatus: 'confirmed', orderValue, currency: 'PKR', financialStatus: o.fin ?? 'PENDING', fulfillmentStatus: o.ful ?? 'UNFULFILLED', tracking: o.tr ? [{ number: 'LE7501234567', url: 'https://example.com/t', company: 'Leopards' }] : [], cancelledAt: o.x ? iso(h - 5) : null, cancelReason: o.x ?? null, returned: !!o.ret });
export default (u, ctx) => {
  if ((ctx?.method ?? 'GET').toUpperCase() !== 'GET') return undefined;
  const p = u.pathname;
  if (p === '/api/analytics/orders') {
    const span = (new Date(u.searchParams.get('to')) - new Date(u.searchParams.get('from'))) / 86400e3;
    if (span <= 1.1) return undefined; // Today keeps the hourly mock
    const ship = u.searchParams.get('basis') === 'ship';
    const days = [12, 18, 15, 22, 27, 19, 9, 14, 21, 25, 30, 34, 28, 11, 16, 23, 26, 31, 38, 29, 13, 17, 24, 28, 33, 36, 30, 12];
    return { range: { granularity: 'day', spanDays: 28 }, currency: 'PKR',
      salesBreakdown: { orders: 648, keptOrders: 531, cancelledOrders: 58, returnedOrders: 59, gross: 2814500, discounts: 96200, cancelled: 241800, returned: 262700, net: 2213800, shipping: 129600, tax: 0, ...(ship ? { basis: 'ship', shippedOrders: 604, shippedNet: 2476500, returnsReceived: 241300, returnsParcels: 52, rtoRate: 8.6 } : {}) },
      kpis: { gross: k(2814500, 2490000), net: k(2213800, 1964000), sales: k(2814500, 2490000), salesActive: k(2213800, 1964000), deliveredAmount: k(1846200, 1702000), failedAmount: k(262700, 231000), orders: k(648, 590), ordersNet: k(531, 498), delivered: k(452, 431) },
      delivery: { shipped: 604, delivered: 452, failed: 59, deliveryRate: 74.8, codOutstanding: 486300, codCollected: 1298400 },
      byCourier: [{ courier: 'leopards', courierName: 'Leopards', delivered: 241, failed: 26, inTransit: 41, deliveredAmount: 0, codOutstanding: 214800 }, { courier: 'trax', courierName: 'Trax', delivered: 128, failed: 21, inTransit: 30, deliveredAmount: 0, codOutstanding: 162400 }, { courier: 'postex', courierName: 'PostEx', delivered: 83, failed: 12, inTransit: 22, deliveredAmount: 0, codOutstanding: 109100 }],
      byAgent: [{ userId: 2, name: 'Sana', orders: 142, amount: 512400, currency: 'PKR' }, { userId: 3, name: 'Nida', orders: 97, amount: 338900, currency: 'PKR' }],
      trend: days.map((v, i) => ({ bucket: `2026-12-${String(i + 1).padStart(2, '0')}`, orders: v, sales: v * 4300, gross: v * 4300, net: v * 3400, delivered: Math.round(v * 0.7) })),
      multiStore: true, storeId: null, storeSplit: [{ storeId: 1, label: 'Main store', isPrimary: true, orders: 512, sales: 0, gross: 2210000, net: 1762300, shipped: 480, delivered: 366, deliveryRate: 76.2, codOutstanding: 391000 }, { storeId: 2, label: 'Wholesale', isPrimary: false, orders: 136, sales: 0, gross: 604500, net: 451500, shipped: 124, delivered: 86, deliveryRate: 69.4, codOutstanding: 95300 }] };
  }
  if (p === '/api/shopify/abandoned-stats') return { pending: 9, valueAtRisk: 61300, recordedRecent: 212, recovered: 64, recoveredRevenue: 246800, recoveryRate: 30, currency: 'PKR', everRecorded: 900, webhookPath: '/x' };
  if (p === '/api/shopify/abandoned-checkouts') return [
    cart(1, 'Mahnoor Aslam', 'Lahore', 0.6, [it('Pashmina shawl', 'Grey', 3900), it('Khaddar throw', 'Natural', 4850)], { email: 'mahnoor@example.com' }),
    cart(2, 'Saad Mehmood', 'Karachi', 5, [it('Stoneware mug', null, 850, 4)], { who: 2 }),
    cart(3, 'Iqra Batool', 'Multan', 50, [it('Canvas tote', 'Large', 1650), it('Stoneware mug', null, 850, 2), it('Silk scarf', 'Rust', 2400), it('Khussa flats', '38', 3200)]),
    cart(4, null, null, 90, [it('Silk scarf', 'Rust', 2400)]),
    cart(5, 'Danish Rafiq', 'Faisalabad', 220, [it('Pashmina shawl', 'Maroon', 3900)]),
    cart(6, 'Rabia Anwar', 'Islamabad', 400, [it('Khaddar throw', 'Indigo', 4850)]),
    cart(7, 'Omer Farooq', 'Sialkot', 30, [it('Canvas tote', 'Small', 1250)], { out: 'contacted' }),
    cart(8, 'Laiba Zahid', 'Quetta', 60, [it('Canvas tote', 'Small', 1250)], { out: 'not_interested' }),
  ];
  if (p === '/api/shopify/orders/list') { const rows = [ad(61676, 'Ayesha Khan', 'Lahore', 8, 4250, 'Winter shawls, 20% off this week', {}), ad(61670, 'Bilal Yousaf', 'Karachi', 30, 2750, 'Winter shawls, 20% off this week', { ful: 'FULFILLED', tr: 1 }), ad(61655, 'Zoha Ahmed', 'Islamabad', 70, 8900, 'Gift boxes for Eid', { fin: 'PAID', ful: 'FULFILLED', tr: 1 }), ad(61640, 'Hamza Sheikh', 'Gujranwala', 120, 3100, 'Winter shawls, 20% off this week', { x: 'customer', ret: 1, ful: 'FULFILLED', tr: 1 })]; return { rows, total: 4, page: 1, pageSize: 50, summary: { totalOrders: 4, totalValue: 15150, currency: 'PKR', byAgent: [] } }; }
  return undefined;
};
