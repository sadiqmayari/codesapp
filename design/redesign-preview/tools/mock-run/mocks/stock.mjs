// Mock API data for the new-design Stock, Tickets and Contacts screens.
// Invented shop "Meher Lane". Returns the DATA part of the envelope, or
// undefined for a path this file does not handle.

const now = Date.now();
const ago = (h) => new Date(now - h * 3600e3).toISOString();
const ahead = (d) => new Date(now + d * 86400e3).toISOString();
const day = (d) => ahead(d).slice(0, 10);

const listing = (id, price, qty, extra = {}) => ({
  id, storeId: 1, storeLabel: 'Meher Lane', provider: 'shopify', linkSource: 'sku', productId: 500 + id,
  productStatus: 'active', productStatusPush: 'ok', productStatusError: null, price, compareAtPrice: null,
  storeQty: qty, qtyPushStatus: 'ok', qtyPushError: null, pricePushStatus: 'ok', pricePushError: null,
  costPushStatus: 'ok', costPushError: null, skuPushStatus: null, skuPushError: null, ...extra,
});
const item = (id, title, variantTitle, sku, o = {}) => {
  const available = o.available ?? 0;
  const held = o.held ?? 0;
  const ready = available - held;
  const price = o.price ?? 2450;
  return {
    id, title, variantTitle, sku, barcode: null, image: null, itemCode: String(1000 + id), alias: null,
    category: o.category ?? 'Lawn', shelfLocation: o.shelf ?? null, reorderLevel: 10, avgCost: o.cost ?? 1100,
    track: true, allowBackorder: false, isBundle: false, counted: o.counted ?? true,
    countedAt: o.counted === false ? null : ago(24 * 9), available, held, readyToSell: ready,
    oversold: o.oversold ?? 0, committed: held, incoming: o.incoming ?? 0, onHand: available,
    status: o.status ?? (ready <= 0 ? 'out' : 'in'), components: null, conflict: false,
    sold30: o.sold30 ?? 0, daysCover: o.daysCover ?? null, priceMin: price, priceMax: price,
    listings: [listing(id, price, Math.max(0, ready), o.listing)],
  };
};

const ITEMS = [
  item(1, 'Gul Bahar 3-piece lawn suit', 'Sage / M', 'ML-GB-SG-M', { available: 3, held: 5, oversold: 2, status: 'out', sold30: 41, daysCover: 0, shelf: 'A2', incoming: 60 }),
  item(2, 'Noor embroidered kurta', 'Ivory / S', 'ML-NR-IV-S', { available: 0, status: 'out', sold30: 28, daysCover: 0, shelf: 'A4', price: 3200, cost: 1450 }),
  item(3, 'Zari chiffon dupatta', 'Rose', 'ML-ZD-RS', { available: 9, held: 2, status: 'low', sold30: 36, daysCover: 6, shelf: 'B1', price: 1650, cost: 640, category: 'Dupattas' }),
  item(4, 'Meher signature shawl', 'Charcoal', 'ML-SH-CH', { available: 14, held: 1, status: 'low', sold30: 30, daysCover: 12, shelf: 'C3', price: 5400, cost: 2600, category: 'Shawls', incoming: 40 }),
  item(5, 'Sitara 2-piece cotton', 'Mustard / L', 'ML-ST-MU-L', { available: 62, held: 4, sold30: 44, daysCover: 40, shelf: 'A7', price: 2890 }),
  item(6, 'Bela printed trousers', 'Black / M', 'ML-BT-BK-M', { available: 118, held: 6, sold30: 52, daysCover: 65, shelf: 'D2', price: 1490, cost: 610, category: 'Trousers' }),
  item(7, 'Rang block-print scarf', 'Indigo', 'ML-RS-IN', { available: 25, counted: false, sold30: 9, price: 990, cost: 380, category: 'Dupattas' }),
  item(8, 'Chandni festive kurta', 'Teal / M', 'ML-CH-TL-M', { available: 31, sold30: 12, daysCover: 78, shelf: 'A9', price: 4100, cost: 1900, listing: { qtyPushStatus: 'error', qtyPushError: 'Shopify refused the update: missing write_inventory' } }),
  item(9, 'Saba linen shirt', 'White / L', 'ML-SB-WH-L', { available: 47, held: 3, sold30: 0, shelf: 'E1', price: 2150, cost: 900, category: 'Shirts' }),
  item(10, 'Gul Bahar 3-piece lawn suit', 'Sage / L', 'ML-GB-SG-L', { available: 22, held: 2, sold30: 33, daysCover: 18, shelf: 'A2' }),
];

const SUMMARY = {
  ready: true, currency: 'PKR', skus: 142, availableUnits: 3184, stockValue: 3642500, lowCount: 9, outCount: 4,
  oversoldCount: 1, notCountedCount: 12, heldUnits: 96, incomingUnits: 420, itemsWithoutCost: 3, pushFailed: 1,
  conflicts: 0, unlinkedListings: 0,
};

const LOCATIONS = [
  { id: 1, name: 'Main warehouse', address: 'Plot 14, Garden Road', isActive: true, isDefault: true, links: [{ id: 1, storeId: 1, storeLabel: 'Meher Lane', externalName: 'Warehouse', syncEnabled: true }] },
  { id: 2, name: 'Studio shelf', address: null, isActive: true, isDefault: false, links: [] },
];

const alert = (id, itemId, kind, state, detail, hours) => ({
  id, itemId, kind, state, detail, firstAt: ago(hours), lastFiredAt: ago(Math.min(hours, 20)),
  snoozeUntil: state === 'snoozed' ? ahead(5) : null, resolvedAt: state === 'done' ? ago(30) : null,
});
const ALERTS = [
  alert(1, 1, 'oversold', 'open', { title: 'Gul Bahar 3-piece lawn suit · Sage / M', sku: 'ML-GB-SG-M', oversold: 2 }, 30),
  alert(2, 2, 'out', 'open', { title: 'Noor embroidered kurta · Ivory / S', sku: 'ML-NR-IV-S', suggested: 48 }, 52),
  alert(3, 3, 'low', 'open', { title: 'Zari chiffon dupatta · Rose', sku: 'ML-ZD-RS', daysCover: 6, stockoutOn: day(6), supplier: 'Sadaf Textiles', suggested: 60 }, 20),
  alert(4, 4, 'low', 'open', { title: 'Meher signature shawl · Charcoal', sku: 'ML-SH-CH', daysCover: 12, stockoutOn: day(12), supplier: 'Karakoram Weaves', suggested: 30 }, 70),
  alert(5, 13, 'expiring', 'open', { title: 'Lavender fabric mist 100 ml', qty: 18, value: 9900, expiryOn: day(41) }, 110),
  alert(6, 10, 'low', 'snoozed', { title: 'Gul Bahar 3-piece lawn suit · Sage / L', daysCover: 18, stockoutOn: day(18), supplier: 'Sadaf Textiles' }, 150),
  alert(7, 5, 'out', 'done', { title: 'Sitara 2-piece cotton · Mustard / L', suggested: 40 }, 400),
];

const plan = (itemId, title, sku, supplierId, supplier, o) => ({
  itemId, title, sku, image: null, counted: o.counted ?? true, supplierId, supplier, available: o.available,
  held: o.held ?? 0, readyToSell: o.available - (o.held ?? 0), incoming: o.incoming ?? 0, soldPerDay: o.spd,
  leadTimeDays: o.lead ?? 10, daysCover: o.days, stockoutOn: o.days != null ? day(o.days) : null, safety: 8,
  suggested: o.suggested, low: !!o.low, out: !!o.out, why: o.why, unitCost: o.cost, moq: o.moq ?? null, packSize: o.pack ?? null,
});
const PLAN = [
  plan(2, 'Noor embroidered kurta · Ivory / S', 'ML-NR-IV-S', 1, 'Sadaf Textiles', { available: 0, spd: 0.9, days: 0, suggested: 48, out: true, cost: 1450, pack: 12, why: '0.9 a day × (10 days delivery + 30 days cover) + 8 safety, rounded to packs of 12' }),
  plan(3, 'Zari chiffon dupatta · Rose', 'ML-ZD-RS', 1, 'Sadaf Textiles', { available: 9, held: 2, spd: 1.2, days: 6, suggested: 60, low: true, cost: 640, moq: 50, pack: 10, why: 'Runs out in 6 days, delivery takes 10' }),
  plan(1, 'Gul Bahar 3-piece lawn suit · Sage / M', 'ML-GB-SG-M', 1, 'Sadaf Textiles', { available: 3, held: 5, incoming: 60, spd: 1.4, days: 0, suggested: 12, out: true, cost: 1100, why: '60 are on the way, 12 more cover the gap' }),
  plan(4, 'Meher signature shawl · Charcoal', 'ML-SH-CH', 2, 'Karakoram Weaves', { available: 14, held: 1, incoming: 40, spd: 1.0, days: 12, lead: 14, suggested: 30, low: true, cost: 2600, why: 'Runs out in 12 days, delivery takes 14' }),
  plan(7, 'Rang block-print scarf · Indigo', 'ML-RS-IN', null, null, { available: 25, spd: 0.3, days: null, suggested: 0, counted: false, cost: 380, why: 'Not counted yet' }),
  plan(6, 'Bela printed trousers · Black / M', 'ML-BT-BK-M', 2, 'Karakoram Weaves', { available: 118, held: 6, spd: 1.7, days: 65, lead: 14, suggested: 0, cost: 610, why: 'Enough for 65 days' }),
];

const POS = [
  { id: 31, number: 'PO-0031', status: 'sent', supplier: 'Sadaf Textiles', location: 'Main warehouse', units: 180, received: 0, total: 214800, expectedAt: ahead(-2), createdAt: ago(24 * 13), autoDrafted: false, late: true },
  { id: 32, number: 'PO-0032', status: 'partial', supplier: 'Karakoram Weaves', location: 'Main warehouse', units: 70, received: 40, total: 182000, expectedAt: ahead(3), createdAt: ago(24 * 9), autoDrafted: false, late: false },
  { id: 33, number: 'PO-0033', status: 'draft', supplier: 'Sadaf Textiles', location: 'Main warehouse', units: 120, received: 0, total: 125400, expectedAt: null, createdAt: ago(20), autoDrafted: true, late: false },
  { id: 30, number: 'PO-0030', status: 'received', supplier: 'Indus Buttons & Trims', location: 'Studio shelf', units: 400, received: 400, total: 36000, expectedAt: ahead(-12), createdAt: ago(24 * 25), autoDrafted: false, late: false },
];
const PO_DETAIL = {
  id: 32, number: 'PO-0032', status: 'partial',
  supplier: { id: 2, name: 'Karakoram Weaves', phone: '923005550142', email: 'orders@karakoramweaves.example' },
  locationId: 1, location: 'Main warehouse', expectedAt: ahead(3), sentAt: ago(24 * 8),
  notes: 'Second half ships after the loom repair.', freight: 4500, paid: 90000, itemsTotal: 177500, balance: 92000, createdAt: ago(24 * 9),
  lines: [
    { itemId: 4, title: 'Meher signature shawl · Charcoal', sku: 'ML-SH-CH', image: null, currentCost: 2600, ordered: 40, received: 40, unitCost: 2600 },
    { itemId: 11, title: 'Meher signature shawl · Maroon', sku: 'ML-SH-MR', image: null, currentCost: 2600, ordered: 20, received: 0, unitCost: 2600 },
    { itemId: 6, title: 'Bela printed trousers · Black / M', sku: 'ML-BT-BK-M', image: null, currentCost: 610, ordered: 10, received: 0, unitCost: 2150 },
  ],
  receipts: [{ id: 7, number: 'GR-0007', at: ago(24 * 2), units: 40, note: 'First cartons' }],
};

const COUNTS = [
  { id: 12, number: 'SC-0012', status: 'draft', mode: 'normal', location: 'Main warehouse', scope: 'Shelf A', blind: true, lines: 18, counted: 7, variance: null, createdAt: ago(3), appliedAt: null },
  { id: 13, number: 'SC-0013', status: 'draft', mode: 'opening', location: 'Main warehouse', scope: 'Opening count', blind: false, lines: 12, counted: 2, variance: null, createdAt: ago(1), appliedAt: null },
  { id: 11, number: 'SC-0011', status: 'applied', mode: 'normal', location: 'Main warehouse', scope: 'Shelf D', blind: false, lines: 22, counted: 22, variance: -4, createdAt: ago(24 * 6), appliedAt: ago(24 * 6 - 3) },
  { id: 10, number: 'SC-0010', status: 'applied', mode: 'normal', location: 'Studio shelf', scope: null, blind: false, lines: 9, counted: 9, variance: 0, createdAt: ago(24 * 14), appliedAt: ago(24 * 14 - 2) },
  { id: 9, number: 'SC-0009', status: 'cancelled', mode: 'normal', location: 'Main warehouse', scope: 'Shelf C', blind: false, lines: 6, counted: 1, variance: null, createdAt: ago(24 * 20), appliedAt: null },
];
const cline = (itemId, title, sku, shelf, expected, counted) => ({
  itemId, title, sku, shelf, image: null, unitCost: 1100, expiryOn: null, expected, counted,
  variance: counted == null ? null : counted - expected, reason: null,
});
const countDetail = (role) => {
  // a blind count hides the expected number from counters (not owner/admin)
  const hide = role !== 'owner' && role !== 'admin';
  const lines = [
    cline(1, 'Gul Bahar 3-piece lawn suit · Sage / M', 'ML-GB-SG-M', 'A2', 3, 3),
    cline(10, 'Gul Bahar 3-piece lawn suit · Sage / L', 'ML-GB-SG-L', 'A2', 22, 21),
    cline(2, 'Noor embroidered kurta · Ivory / S', 'ML-NR-IV-S', 'A4', 0, 2),
    cline(5, 'Sitara 2-piece cotton · Mustard / L', 'ML-ST-MU-L', 'A7', 62, 62),
    cline(8, 'Chandni festive kurta · Teal / M', 'ML-CH-TL-M', 'A9', 31, null),
    cline(12, 'Noor embroidered kurta · Ivory / M', 'ML-NR-IV-M', 'A4', 17, null),
  ].map((l) => (hide ? { ...l, expected: null, variance: null, unitCost: null } : l));
  return { id: 12, number: 'SC-0012', status: 'draft', mode: 'normal', blind: true, scope: 'Shelf A', locationId: 1, location: 'Main warehouse', appliedAt: null, lines };
};

// ---------------------------------------------------------------- tickets
const ticket = (id, o) => ({
  id, ticket_number: `TK-${1040 + id}`, conversation_id: 200 + id, type: o.type, status: o.status,
  linked_order_name: o.order ?? null, created_by: o.by ?? 'agent', created_at: ago(o.h), updated_at: ago(Math.max(0, o.h - 2)),
  closed_at: o.closed != null ? ago(o.closed) : null, first_response_at: o.first != null ? ago(o.first) : null,
  contact: { id: o.cid, name: o.name, phone: o.phone },
  assigned_user: o.who ? { id: o.who[0], name: o.who[1] } : null, assigned_user_id: o.who ? o.who[0] : null,
  conversation: { channel: o.channel ?? 'whatsapp' }, resolution_code: o.res ?? null, reason_code: o.reason ?? null,
  priority: o.priority ?? 'normal', description: o.desc,
});
const TICKETS = [
  ticket(1, { type: 'wrong_item', status: 'open', order: '#4182', h: 27, cid: 1, name: 'Hira Baig', phone: '923005550101', priority: 'high', by: 'ai', desc: 'I ordered the sage suit in medium and got mustard in large. I need it before Friday.' }),
  ticket(2, { type: 'damaged', status: 'in_progress', order: '#4170', h: 20, first: 19, cid: 2, name: 'Sana Qureshi', phone: '923005550102', who: [2, 'Areeba Khan'], desc: 'The dupatta has a pulled thread along one edge. Photos sent in chat.' }),
  ticket(3, { type: 'missing', status: 'awaiting_customer', order: '#4155', h: 44, first: 43, cid: 3, name: 'Mahnoor Sheikh', phone: '923005550103', who: [2, 'Areeba Khan'], desc: 'Trousers were not in the parcel, only the kurta came.' }),
  ticket(4, { type: 'complaint', status: 'open', order: '#4190', h: 5, cid: 4, name: 'Zoya Farooqi', phone: '923005550104', who: [1, 'Meher Aslam'], desc: 'Courier says attempted but nobody came to my door.' }),
  ticket(5, { type: 'refund', status: 'open', order: '#4121', h: 53, cid: 5, name: 'Amna Tariq', phone: '923005550105', channel: 'instagram', desc: 'Returned the shawl ten days ago, refund not received yet.' }),
  ticket(6, { type: 'exchange', status: 'resolved', order: '#4098', h: 130, closed: 96, first: 129, cid: 6, name: 'Rabia Anwar', phone: '923005550106', who: [1, 'Meher Aslam'], res: 'replacement_shipped', reason: 'size_fit', desc: 'Wants medium in place of small.' }),
];
const TICKET_COUNTS = { all: 41, open_any: 5, open: 3, in_progress: 1, awaiting_customer: 1, resolved: 33, rejected: 3, mine: 1, unassigned: 2 };
const ev = (id, kind, body, actor, user, h) => ({ id, ticket_id: 2, kind, body, actor, user_id: user ? user[0] : null, user_name: user ? user[1] : null, created_at: ago(h) });
const TICKET_DETAIL = {
  ...TICKETS[1], contact_id: 2, resolution_note: null,
  events: [
    ev(1, 'created', 'The dupatta has a pulled thread along one edge. Photos sent in chat.', 'agent', [2, 'Areeba Khan'], 20),
    ev(2, 'assigned', 'Assigned to Areeba Khan', 'agent', [1, 'Meher Aslam'], 19.8),
    ev(3, 'status_change', 'open → in_progress', 'agent', [2, 'Areeba Khan'], 19),
    ev(4, 'customer_message', 'Here are two more photos of the edge.', 'customer', null, 6),
    ev(5, 'note', 'Checked with the warehouse, a fresh piece is on shelf B1.', 'agent', [2, 'Areeba Khan'], 4),
  ],
};
const order = (n, o) => ({
  orderGid: `gid://shopify/Order/900${n}`, orderName: `#${n}`, financialStatus: o.fin ?? 'paid', fulfillmentStatus: 'fulfilled',
  shipmentId: o.sid, shipmentStatus: 'delivered', returned: false, courierType: o.courier, trackingNumber: o.tn, trackingUrl: null,
  total: o.total, outstanding: 0, currency: 'PKR', createdAt: ago(24 * o.d), itemsSummary: o.items, cancelled: false, archived: o.d > 30,
});
const ORDERS = {
  count: 3,
  lifetime: { count: 3, value: 9140, gross: 10790, keptCount: 3, firstOrderAt: ago(24 * 140) },
  orders: [
    order(4170, { sid: 770, courier: 'postex', tn: 'PX24018835120', total: 4100, d: 6, items: '1 × Zari chiffon dupatta (Rose), 1 × Sitara 2-piece cotton (Mustard / L)' }),
    order(3980, { sid: 702, courier: 'leopards', tn: 'LE7711204458', total: 2890, d: 60, items: '1 × Sitara 2-piece cotton (Mustard / M)' }),
    order(3611, { sid: 640, courier: 'postex', tn: 'PX24011190347', total: 2150, d: 140, items: '1 × Saba linen shirt (White / L)' }),
  ],
};
const REPL_CTX = {
  ticket: { id: 2, ticketNumber: 'TK-1042', type: 'damaged', linkedOrderName: '#4170' },
  prefill: { name: 'Sana Qureshi', phone: '03005550102', email: '', city: 'Lahore', address1: 'House 22, Street 5, Model Colony', address2: '', contents: '1 × Zari chiffon dupatta (Rose)', orderTotal: 4100, currency: 'PKR' },
  orderLineItems: [
    { title: 'Zari chiffon dupatta', variantTitle: 'Rose', variantId: 'gid://shopify/ProductVariant/8103', quantity: 1, price: 1650, image: null },
    { title: 'Sitara 2-piece cotton', variantTitle: 'Mustard / L', variantId: 'gid://shopify/ProductVariant/8105', quantity: 1, price: 2450, image: null },
  ],
  couriers: [
    { courierType: 'postex', label: 'PostEx', serves: true },
    { courierType: 'leopards', label: 'Leopards', serves: true },
  ],
  suggested: 'postex',
  replacements: [],
};
const CHAT = {
  rows: [
    { id: 9001, direction: 'inbound', message_type: 'text', content: 'Assalam o alaikum, the dupatta I got has a pulled thread.', media_url: null, timestamp: ago(21) },
    { id: 9002, direction: 'outbound', message_type: 'text', content: 'So sorry about that. Could you send a photo of the edge?', media_url: null, timestamp: ago(20.5) },
    { id: 9003, direction: 'inbound', message_type: 'text', content: 'Here are two more photos of the edge.', media_url: null, timestamp: ago(6) },
  ],
};

// --------------------------------------------------------------- contacts
const contact = (id, name, phone, o = {}) => ({
  id, company_id: 1, name, phone, email: o.email ?? null, address: o.address ?? null, city: o.city === undefined ? 'Lahore' : o.city,
  tags: o.tags ?? [], custom_fields: o.fields ?? {}, last_message_at: o.last != null ? ago(o.last) : null,
  status: o.status ?? 'active', opted_out_at: o.optOut ? ago(24 * 12) : null, opt_out_source: o.optOut ? 'whatsapp_stop' : null,
  deleted_at: null, created_at: ago(o.added ?? 24 * 90),
});
const CONTACTS = [
  contact(1, 'Hira Baig', '923005550101', { email: 'hira.baig@example.com', tags: ['seg: VIP', 'Eid list'], last: 2, city: 'Karachi' }),
  contact(2, 'Sana Qureshi', '923005550102', { tags: ['seg: Repeat buyers', 'Lawn'], last: 6, address: 'House 22, Street 5, Model Colony', fields: { size: 'M' } }),
  contact(3, 'Mahnoor Sheikh', '923005550103', { tags: ['seg: One-time buyers'], last: 30, city: 'Islamabad' }),
  contact(4, 'Zoya Farooqi', '923005550104', { tags: ['📢 From Ad'], last: 5, city: 'Faisalabad' }),
  contact(5, 'Amna Tariq', '923005550105', { email: 'amna.t@example.com', tags: ['seg: At risk'], last: 24 * 9, optOut: true }),
  contact(6, 'Rabia Anwar', '923005550106', { tags: ['seg: Repeat buyers'], last: 24 * 3, city: 'Multan' }),
  contact(7, 'Iqra Naveed', '923005550107', { city: 'Peshawar', added: 20 }),
  contact(8, 'Fatima Rizvi', '923005550108', { tags: ['Wholesale'], last: 24 * 40, status: 'blocked', city: 'Karachi' }),
];
const OVERVIEW = {
  contact: CONTACTS[1],
  conversations: [
    { id: 202, status: 'open', last_message: 'Here are two more photos of the edge.', last_message_at: ago(6), unread_count: 1, window_expires_at: new Date(now + 18 * 3600e3).toISOString(), created_at: ago(24 * 140), assigned_user: { id: 2, name: 'Areeba Khan' } },
  ],
  tickets: [
    { id: 2, ticket_number: 'TK-1042', type: 'damaged', status: 'in_progress', priority: 'normal', linked_order_name: '#4170', created_at: ago(20), closed_at: null },
  ],
  calls: [
    { id: 51, direction: 'outbound', status: 'completed', duration_sec: 94, started_at: ago(19), created_at: ago(19), user: { id: 2, name: 'Areeba Khan' } },
    { id: 44, direction: 'inbound', status: 'missed', duration_sec: null, started_at: null, created_at: ago(24 * 61), user: null },
  ],
  notes: [
    { id: 301, conversation_id: 202, user_id: 2, user_name: 'Areeba Khan', body: 'Prefers delivery after 5 pm. Size M in everything.', created_at: ago(24 * 58) },
  ],
};
const dup = (c, conversations, tickets, calls) => ({ ...c, conversations, tickets, calls });
const DUPLICATES = {
  total: 2,
  groups: [
    { phone: '923005550103', suggestedPrimaryId: 3, contacts: [dup(CONTACTS[2], 2, 1, 0), dup(contact(21, 'Mahnoor S.', '+923005550103', { city: 'Islamabad', added: 24 * 30 }), 1, 0, 0)] },
    { phone: '923005550106', suggestedPrimaryId: 6, contacts: [dup(CONTACTS[5], 3, 1, 2), dup(contact(22, 'Rabia', '+923005550106', { city: null, added: 24 * 200 }), 0, 0, 1)] },
  ],
};
const seg = (id, name, o = {}) => ({
  id, company_id: 1, name, filter: o.filter ?? {}, kind: o.system ? 'system' : 'custom', system_key: o.system ?? null,
  description: o.desc ?? null, enabled: true, stale: false, auto_tag: !!o.system, tag: o.system ? `seg: ${name}` : null,
  last_count: o.n ?? null, refreshed_at: ago(3), created_at: ago(24 * 60), updated_at: ago(3),
});
const SEGMENTS = [
  seg(1, 'VIP', { system: 'vip', n: 64, desc: 'Top buyers by kept sales', filter: { ltvMin: 42000 } }),
  seg(2, 'Repeat buyers', { system: 'repeat', n: 412, desc: 'Two or more kept orders', filter: { ordersMin: 2 } }),
  seg(3, 'One-time buyers', { system: 'one_time', n: 1280, desc: 'Exactly one kept order', filter: { ordersMin: 1, ordersMax: 1 } }),
  seg(4, 'At risk', { system: 'at_risk', n: 173, desc: 'Bought before, quiet for 60 days', filter: { noOrderForDays: 60, hasOrders: true } }),
  seg(5, 'Never ordered', { system: 'never_ordered', n: 2210, desc: 'Wrote to you, never bought', filter: { hasOrders: false } }),
  seg(6, 'Eid list', { n: 318, filter: { tags: ['Eid list'] } }),
  seg(7, 'Karachi wholesale', { n: 27, filter: { tags: ['Wholesale'], city: 'Karachi' } }),
];
const THRESHOLDS = { vipLtv: 42000, atRiskDays: 60, lostDays: 120, newDays: 30, highReturnRate: 40 };

const page = (rows, u) => {
  const p = Math.max(1, Number(u.searchParams.get('page')) || 1);
  const limit = Math.max(1, Number(u.searchParams.get('limit')) || 50);
  return rows.slice((p - 1) * limit, p * limit);
};

export default function stock(u, ctx) {
  if (ctx && ctx.method && ctx.method !== 'GET') return undefined;
  const role = (ctx && ctx.role) || 'owner';
  const path = u.pathname.replace(/^\/api/, '').replace(/\/$/, '');
  const q = u.searchParams;
  let m;

  // ------------------------------------------------------------ stock
  if (path === '/inventory/items') {
    const status = q.get('status') || '';
    const search = (q.get('search') || '').toLowerCase();
    let rows = ITEMS;
    if (status === 'out') rows = rows.filter((r) => r.status === 'out');
    else if (status === 'low') rows = rows.filter((r) => r.status === 'low');
    else if (status === 'oversold') rows = rows.filter((r) => r.oversold > 0);
    else if (status === 'not_counted') rows = rows.filter((r) => r.counted === false);
    else if (status === 'incoming') rows = rows.filter((r) => r.incoming > 0);
    else if (status === 'attention') rows = rows.filter((r) => r.listings.some((l) => l.qtyPushStatus === 'error'));
    if (search) rows = rows.filter((r) => `${r.title} ${r.sku}`.toLowerCase().includes(search));
    return page(rows, u);
  }
  if ((m = path.match(/^\/inventory\/items\/(\d+)$/))) {
    const it = ITEMS.find((r) => r.id === Number(m[1])) || ITEMS[0];
    // item 3 sells in two shops, so the Pricing tab shows every push state
    const two = it.id === 3
      ? [
          { ...it.listings[0], compareAtPrice: 1950 },
          { ...it.listings[0], id: 103, storeId: 2, storeLabel: 'Meher Lane Wholesale', price: 1400, pricePushStatus: 'pending' },
          { ...it.listings[0], id: 203, storeId: 3, storeLabel: 'Meher Lane Outlet', provider: 'woocommerce', price: 1500, pricePushStatus: 'error', pricePushError: 'the product was deleted in the store', costPushStatus: 'skipped' },
        ]
      : it.listings;
    return {
      ...it, listings: two, barcode: it.id === 3 ? '8961014203317' : it.barcode, conflict: it.id === 3,
      reorderQty: 48, leadTimeDays: 10, notes: null, supplier: { id: 1, name: 'Sadaf Textiles' }, targetCoverDays: 30,
      locations: [
        { id: 1, name: 'Main warehouse', isActive: true, isDefault: true, storeIds: [1], available: it.available, committed: it.committed, incoming: it.incoming, onHand: it.onHand, version: 4 },
        ...(it.id === 3 ? [{ id: 2, name: 'Shop floor, Gulberg', isActive: true, isDefault: false, storeIds: [2], available: 4, committed: 0, incoming: 24, onHand: 4, version: 2 }] : []),
      ],
      costHistory: [
        { at: ago(24 * 2), oldCost: Math.round(it.avgCost * 0.94), newCost: it.avgCost, source: 'po', ref: 'PO-0032' },
        { at: ago(24 * 9), oldCost: null, newCost: Math.round(it.avgCost * 0.94), source: 'count', ref: 'SC-0008' },
      ],
    };
  }
  if (/^\/inventory\/items\/\d+\/recost-preview$/.test(path)) return { from: q.get('from'), parcels: 14, units: 19, fromBatches: 6 };
  if (/^\/inventory\/items\/\d+\/batches$/.test(path)) {
    // newest first, like the API; the sheet shows the oldest first
    return {
      countedAt: ago(24 * 40), held: 2, costHistory: [],
      batches: [
        { id: 3, locationId: 1, source: 'po', sourceId: 32, receivedAt: ago(24 * 2), unitCost: 640, qtyIn: 24, qtyLeft: 24, expiryOn: null, lotCode: 'L-2291' },
        { id: 2, locationId: 1, source: 'return', sourceId: 77, receivedAt: ago(24 * 12), unitCost: 600, qtyIn: 3, qtyLeft: 3, expiryOn: day(30), lotCode: null },
        { id: 1, locationId: 1, source: 'count', sourceId: 8, receivedAt: ago(24 * 40), unitCost: 600, qtyIn: 40, qtyLeft: 6, expiryOn: null, lotCode: null },
        { id: 0, locationId: 1, source: 'opening', sourceId: null, receivedAt: ago(24 * 90), unitCost: 580, qtyIn: 20, qtyLeft: 0, expiryOn: null, lotCode: null },
      ],
    };
  }
  if (/^\/inventory\/items\/\d+\/suppliers$/.test(path)) return [
    { supplierId: 1, supplier: 'Sadaf Textiles', price: 640, moq: 24, packSize: 12, leadDays: 10, isDefault: true },
    { supplierId: 2, supplier: 'Karakoram Weaves', price: 690, moq: 12, packSize: null, leadDays: 14, isDefault: false },
  ];
  if (/^\/inventory\/items\/\d+\/link-candidates$/.test(path)) return [{ listingId: 903, storeId: 4, storeLabel: 'Meher Lane Kids', title: 'Zari chiffon dupatta', variantTitle: 'Rose', sku: 'MK-ZD-RS' }];
  if (/^\/inventory\/items\/\d+\/waitlist$/.test(path)) return [];
  if (path === '/inventory/summary') return SUMMARY;
  if (path === '/inventory/categories') return ['Lawn', 'Dupattas', 'Shawls', 'Trousers', 'Shirts'];
  if (path === '/inventory/conflicts') return [];
  if (path === '/inventory/locations') return LOCATIONS;
  if (path === '/inventory/sync-status') return { ready: true, running: false, stores: [{ storeId: 1, lastSyncedAt: ago(0.6) }] };
  if (path === '/inventory/settings') {
    return {
      allowBackorder: false, warnOverAvailable: true, lowStockAlerts: true, dailyDigest: true, adsOutOfStockAlert: true,
      backInStockOffer: false, restockReturns: true, targetCoverDays: 30, defaultLeadTimeDays: 10, countCadenceDays: 30,
      reconcileMinutes: 60, holdFor: 'all', safetyDays: 5, serviceLevel: 95, reorderBudget: 0, autoDraftPOs: true,
      backInStockTemplateId: null, syncSkuFromItemCode: false,
    };
  }
  if (path === '/shopify/stores') return [{ id: 1, label: 'Meher Lane', shopDomain: 'meher-lane.myshopify.com', provider: 'shopify', isPrimary: true }];
  if (path === '/settings/shopify/inventory-push-health') return { writeInventory: true, writeProducts: true, writePublications: true, shopDomain: 'meher-lane.myshopify.com' };

  if (path === '/inventory/v3/summary') {
    return {
      counted: 130, notCounted: 12, oversold: 1, out: 4, low: 9, expiring: 1, latePOs: 1, staleHolds: 2,
      runOutBeforeDelivery: [
        { itemId: 3, title: 'Zari chiffon dupatta · Rose', stockoutOn: day(6), soldPerDay: 1.2, leadTimeDays: 10 },
        { itemId: 4, title: 'Meher signature shawl · Charcoal', stockoutOn: day(12), soldPerDay: 1.0, leadTimeDays: 14 },
      ],
    };
  }
  if (path === '/inventory/v3/alerts') {
    const state = q.get('state') || 'open';
    return { counts: { oversold: 1, out: 1, low: 2, expiring: 1 }, rows: ALERTS.filter((a) => a.state === state) };
  }
  if (path === '/inventory/v3/reorder') {
    return { settings: { safetyDays: 5, serviceLevel: 95, targetCoverDays: 30, reorderBudget: 0, autoDraftPOs: true }, rows: PLAN };
  }
  if (path === '/inventory/v3/no-stock') {
    return [{ shipmentId: 812, orderName: '#4188', itemId: 1, title: 'Gul Bahar 3-piece lawn suit · Sage / M', qty: 2, short: 2, cost: 1100, shippedAt: ago(26) }];
  }
  if (path === '/inventory/v3/holds/stale') {
    return [
      { orderGid: 'gid://shopify/Order/9004102', orderName: '#4102', since: ago(24 * 9), units: 3, items: 2 },
      { orderGid: 'gid://shopify/Order/9004077', orderName: '#4077', since: ago(24 * 12), units: 1, items: 1 },
    ];
  }
  if (path === '/inventory/v3/opening') return { counted: 130, notCounted: 12 };
  if (path === '/inventory/v3/valuation') return { at: null, value: 3642500, units: 3184, aging: { d0_30: 1820000, d31_90: 1240500, d90p: 582000 } };

  if (path === '/inventory/purchase-orders') {
    const status = q.get('status') ?? '';
    const s = (q.get('q') || '').toLowerCase();
    let rows = POS;
    if (status === 'open') rows = rows.filter((p) => ['draft', 'sent', 'partial'].includes(p.status));
    else if (status) rows = rows.filter((p) => p.status === status);
    if (s) rows = rows.filter((p) => `${p.number} ${p.supplier}`.toLowerCase().includes(s));
    return rows;
  }
  if ((m = path.match(/^\/inventory\/purchase-orders\/(\d+)$/))) return { ...PO_DETAIL, id: Number(m[1]) };
  if (path === '/inventory/reorder-suggestions') {
    return PLAN.filter((r) => r.suggested > 0).map((r) => ({
      itemId: r.itemId, title: r.title, sku: r.sku, image: null, supplierId: r.supplierId, supplier: r.supplier,
      available: r.available, incoming: r.incoming, soldPerDay: r.soldPerDay, leadTimeDays: r.leadTimeDays,
      daysCover: r.daysCover, suggested: r.suggested, unitCost: r.unitCost,
    }));
  }
  if (path === '/inventory/stock-search') {
    const s = (q.get('q') || '').toLowerCase();
    return ITEMS.filter((r) => !s || `${r.title} ${r.sku}`.toLowerCase().includes(s))
      .slice(0, 8)
      .map((r) => ({ id: r.id, title: r.title, variantTitle: r.variantTitle, sku: r.sku, image: null, shelfLocation: r.shelfLocation, isBundle: false, available: r.available }));
  }
  if (path === '/analytics/inventory-product') {
    const kpi = (value, prev) => ({ value, prev, deltaPct: prev ? Math.round(((value - prev) / prev) * 1000) / 10 : null });
    const row = (it, o) => {
      const revenueNet = o.units * it.priceMin * 0.94;
      const cogs = o.units * it.avgCost;
      const gp = revenueNet - cogs;
      return {
        key: `i${it.id}`, productId: 500 + it.id, itemId: it.id, counted: it.counted, title: `${it.title} · ${it.variantTitle}`,
        image: null, category: it.category, vendor: 'Meher Lane', sku: it.sku, price: it.priceMin, cost: it.avgCost,
        onHand: it.available, reorderLevel: 10, isBundle: false, unitsSold: o.units, revenueGross: o.units * it.priceMin,
        discount: o.units * it.priceMin * 0.06, revenueNet, cogs, grossProfit: gp, margin: revenueNet ? Math.round((gp / revenueNet) * 1000) / 10 : 0,
        stockValue: it.available * it.avgCost, sellThrough: o.units + it.available ? Math.round((o.units / (o.units + it.available)) * 1000) / 10 : 0,
        returnedUnits: o.ret ?? 0, returnRate: o.units ? Math.round(((o.ret ?? 0) / (o.units + (o.ret ?? 0))) * 1000) / 10 : 0,
        velocityPerDay: Math.round((o.units / 30) * 100) / 100, daysOfCover: it.daysCover, reorderFlag: !!o.reorder,
        suggestedReorderQty: o.reorder ?? 0, revPrev: revenueNet * (o.prev ?? 0.9), revDeltaPct: o.units ? Math.round((1 / (o.prev ?? 0.9) - 1) * 1000) / 10 : null,
        adSales: revenueNet * 0.4, adShare: 40, daysOut: it.available ? 0 : 4, lostSales: it.available ? 0 : 4 * (o.units / 30) * it.priceMin,
        forecast30: o.units, abcClass: o.abc, quadrant: o.quad,
      };
    };
    const rows = [
      row(ITEMS[5], { units: 52, ret: 4, abc: 'A', quad: 'workhorse', prev: 0.8 }),
      row(ITEMS[4], { units: 44, ret: 3, abc: 'A', quad: 'star', prev: 0.85 }),
      row(ITEMS[0], { units: 41, ret: 6, abc: 'A', quad: 'star', reorder: 12, prev: 1.1 }),
      row(ITEMS[2], { units: 36, ret: 2, abc: 'A', quad: 'star', reorder: 60, prev: 0.7 }),
      row(ITEMS[9], { units: 33, ret: 3, abc: 'B', quad: 'workhorse', prev: 0.95 }),
      row(ITEMS[3], { units: 30, ret: 1, abc: 'B', quad: 'star', reorder: 30, prev: 0.9 }),
      row(ITEMS[1], { units: 28, ret: 5, abc: 'B', quad: 'niche', reorder: 48, prev: 1.2 }),
      row(ITEMS[7], { units: 12, ret: 0, abc: 'C', quad: 'niche', prev: 1.0 }),
      row(ITEMS[6], { units: 9, ret: 1, abc: 'C', quad: 'dog', prev: 1.3 }),
      row(ITEMS[8], { units: 0, abc: 'C', quad: 'dead' }),
    ];
    const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
    const net = sum('revenueNet');
    const gp = sum('grossProfit');
    const cats = {};
    for (const r of rows) {
      const c = (cats[r.category] ??= { key: r.category, revenue: 0, units: 0, grossProfit: 0 });
      c.revenue += r.revenueNet; c.units += r.unitsSold; c.grossProfit += r.grossProfit;
    }
    return {
      range: { from: ago(24 * 30), to: ago(0), periodDays: 30 }, currency: 'PKR', generatedAt: ago(0),
      summary: {
        revenueNet: kpi(net, net * 0.88), unitsSold: kpi(sum('unitsSold'), 251), grossProfit: kpi(gp, gp * 0.9),
        grossMargin: kpi(Math.round((gp / net) * 1000) / 10, 54.2), cogs: kpi(sum('cogs'), sum('cogs') * 0.9),
        returnRate: kpi(8.1, 9.4), sellThrough: kpi(42.6, 38.0), turnover: kpi(3.8, 3.4), daysOnHand: kpi(96, 107),
        gmroi: kpi(1.9, 1.7), stockValue: kpi(3642500, null), onHandUnits: kpi(3184, null), skus: kpi(142, null),
        outOfStock: kpi(4, 2), lowStock: kpi(9, 7), deadStockCount: kpi(11, 12), deadStockValue: kpi(412000, 430000),
        notCounted: kpi(12, null), lostSales: kpi(86400, 41000), adSales: kpi(net * 0.4, net * 0.33),
      },
      aging: { d0_30: 1820000, d31_90: 1240500, d90p: 582000, expiring60: 9900 },
      abc: { aCount: 4, bCount: 3, cCount: 3, aRevShare: 71.5 },
      rows,
      categoryBreakdown: Object.values(cats).sort((a, b) => b.revenue - a.revenue),
      trend: Array.from({ length: 30 }, (_, i) => ({ d: day(i - 29).slice(5), revenue: Math.round(net / 30 * (0.6 + ((i * 7) % 10) / 12)), units: 6 + ((i * 5) % 9) })),
    };
  }
  if (path === '/inventory/counts') return COUNTS;
  if ((m = path.match(/^\/inventory\/counts\/(\d+)$/))) return { ...countDetail(role), id: Number(m[1]) };
  if (path === '/inventory/transfers') {
    return [
      { id: 5, number: 'TR-0005', status: 'in_transit', from: 'Main warehouse', to: 'Studio shelf', units: 24, lines: 3, note: 'For the Saturday shoot', createdAt: ago(30), sentAt: ago(5), receivedAt: null },
      { id: 6, number: 'TR-0006', status: 'draft', from: 'Studio shelf', to: 'Main warehouse', units: 8, lines: 2, note: null, createdAt: ago(2), sentAt: null, receivedAt: null },
      { id: 4, number: 'TR-0004', status: 'received', from: 'Main warehouse', to: 'Studio shelf', units: 40, lines: 5, note: null, createdAt: ago(24 * 8), sentAt: ago(24 * 8 - 2), receivedAt: ago(24 * 7) },
    ];
  }
  if (path === '/inventory/suppliers') {
    return [
      { id: 1, name: 'Sadaf Textiles', contactName: 'Imran Sadaf', phone: '923005550141', email: 'sales@sadaftextiles.example', address: 'Faisalabad', notes: null, leadTimeDays: 10, items: 58, openOrders: 2, balance: 214800 },
      { id: 2, name: 'Karakoram Weaves', contactName: 'Shahida Baltistani', phone: '923005550142', email: 'orders@karakoramweaves.example', address: 'Gilgit', notes: null, leadTimeDays: 14, items: 21, openOrders: 1, balance: 92000 },
      { id: 3, name: 'Indus Buttons & Trims', contactName: null, phone: '923005550143', email: null, address: 'Karachi', notes: null, leadTimeDays: null, items: 9, openOrders: 0, balance: 0 },
    ];
  }
  if (path === '/inventory/ledger') {
    const mv = (id, h, item, sku, delta, after, reason, ref, by, note = null) => ({ id, at: ago(h), itemId: id, item, sku, location: 'Main warehouse', delta, after, reason, ref, refType: ref ? 'order' : null, note, by });
    // One item's own history (item sheet, Ledger tab). The runner always
    // answers meta.total = 3, so page 1 gives two lines and page 2 the third:
    // that keeps "Load more" on screen for the photo.
    if (q.get('itemId')) {
      const t = 'Zari chiffon dupatta · Rose';
      let own = [
        mv(11, 3, t, 'ML-ZD-RS', -2, 9, 'sale', '#4188', null),
        mv(12, 27, t, 'ML-ZD-RS', 1, 11, 'return', '#4102', 'Bilal Yousaf'),
        mv(13, 52, t, 'ML-ZD-RS', 24, 10, 'po_receive', 'po:PO-0032', 'Bilal Yousaf', 'two pieces had loose threads'),
      ];
      const reason = q.get('reason');
      if (reason) own = own.filter((r) => r.reason === reason);
      const p = Number(q.get('page')) || 1;
      return reason ? (p === 1 ? own : []) : p === 1 ? own.slice(0, 2) : p === 2 ? own.slice(2) : [];
    }
    return [
      mv(1, 1, 'Sitara 2-piece cotton · Mustard / L', 'ML-ST-MU-L', -1, 62, 'sale', '#4190', null),
      mv(2, 3, 'Zari chiffon dupatta · Rose', 'ML-ZD-RS', -2, 9, 'sale', '#4188', null),
      mv(3, 26, 'Bela printed trousers · Black / M', 'ML-BT-BK-M', 1, 118, 'return', '#4102', 'Bilal Yousaf'),
      mv(4, 50, 'Meher signature shawl · Charcoal', 'ML-SH-CH', 40, 54, 'po_receive', 'PO-0032', 'Bilal Yousaf'),
      mv(5, 150, 'Bela printed trousers · Black / M', 'ML-BT-BK-M', -4, 117, 'count', 'SC-0011', 'Meher Aslam'),
    ];
  }

  // ---------------------------------------------------------- tickets
  if (path === '/tickets') {
    const status = q.get('status') || '';
    const assignee = q.get('assignee') || '';
    const me = role === 'agent' ? 2 : 1;
    let rows = TICKETS;
    if (status === 'open_any') rows = rows.filter((t) => ['open', 'in_progress', 'awaiting_customer'].includes(t.status));
    else if (status) rows = rows.filter((t) => t.status === status);
    if (assignee === 'none') rows = rows.filter((t) => !t.assigned_user);
    else if (assignee === 'me') rows = rows.filter((t) => t.assigned_user && t.assigned_user.id === me);
    // agents: their own tickets plus unassigned ones in the pool
    if (role === 'agent') rows = rows.filter((t) => !t.assigned_user || t.assigned_user.id === 2);
    return { rows, total: rows.length, page: 1, limit: 50, counts: TICKET_COUNTS };
  }
  if (path === '/tickets/settings') {
    return {
      ackEnabled: true,
      ackText: 'Thanks {{name}}, we logged this as ticket {{ticket}} and will get back to you soon.',
      replacementText: 'Your replacement for order {{order}} is on its way. Tracking: {{tracking}}',
      resendText: 'The missing item from order {{order}} is on its way. Tracking: {{tracking}}',
      slaHours: { normal: 48, high: 24 }, autoCloseDays: 0,
    };
  }
  if (path === '/tickets/report') {
    return {
      from: ago(24 * 30), to: ago(0), total: 41, open: 5, byAi: 9, breached: 3, medianCloseMin: 1560, medianFirstResponseMin: 42,
      byType: { wrong_item: 11, damaged: 9, missing: 7, refund: 6, exchange: 5, complaint: 3 },
      byReason: { wrong_item: 10, damaged_in_packing: 7, courier_mishandling: 6, size_fit: 5, defective: 3 },
      byOutcome: { replacement_shipped: 13, reshipped_missing: 7, refunded: 6, resolved_info: 7, rejected: 3 },
      reasonOutcome: [
        { reason: 'wrong_item', outcome: 'replacement_shipped', count: 9 },
        { reason: 'damaged_in_packing', outcome: 'replacement_shipped', count: 4 },
        { reason: 'damaged_in_packing', outcome: 'refunded', count: 3 },
        { reason: 'size_fit', outcome: 'replacement_shipped', count: 5 },
      ],
      agents: [
        { name: 'Areeba Khan', opened: 22, closed: 19, medianCloseMin: 1320 },
        { name: 'Meher Aslam', opened: 10, closed: 9, medianCloseMin: 1980 },
        { name: 'Unassigned', opened: 9, closed: 8, medianCloseMin: 2400 },
      ],
    };
  }
  if ((m = path.match(/^\/tickets\/(\d+)$/))) return { ...TICKET_DETAIL, id: Number(m[1]) };
  if (/^\/shipments\/replacement\/context\/\d+$/.test(path)) return REPL_CTX;
  if (path === '/shopify/orders/by-contact') return ORDERS;
  if (/^\/inbox\/conversations\/\d+\/messages$/.test(path)) return CHAT;
  if (path === '/team') {
    return [
      { id: 1, name: 'Meher Aslam', email: 'meher@meherlane.example', role: 'owner', status: 'active', created_at: ago(24 * 400) },
      { id: 2, name: 'Areeba Khan', email: 'areeba@meherlane.example', role: 'agent', status: 'active', created_at: ago(24 * 200) },
      { id: 3, name: 'Bilal Yousaf', email: 'bilal@meherlane.example', role: 'fulfillment', status: 'active', created_at: ago(24 * 150) },
    ];
  }

  // --------------------------------------------------------- contacts
  if (path === '/contacts') {
    const s = (q.get('search') || '').toLowerCase();
    const status = q.get('status') || '';
    let rows = CONTACTS;
    if (status) rows = rows.filter((c) => c.status === status);
    if (s) rows = rows.filter((c) => `${c.name} ${c.phone} ${c.email || ''}`.toLowerCase().includes(s));
    return rows;
  }
  if (path === '/contacts/tags') return ['Eid list', 'Lawn', 'Wholesale', '📢 From Ad'];
  if (path === '/contacts/duplicates') return DUPLICATES;
  if (path === '/contacts/segments') return SEGMENTS;
  if (path === '/contacts/segments/settings') {
    return {
      enabled: true, autoTags: true, overrides: {},
      computed: { ...THRESHOLDS, buyers: 1865, repeatBuyers: 412, currency: 'PKR', computedAt: ago(3) },
      refreshedAt: ago(3), thresholds: THRESHOLDS,
    };
  }
  if ((m = path.match(/^\/contacts\/segments\/(\d+)\/count$/))) {
    const sg = SEGMENTS.find((x) => x.id === Number(m[1]));
    const n = (sg && sg.last_count) || 0;
    return { total: n, sendable: Math.round(n * 0.94) };
  }
  if (/^\/contacts\/segments\/bought\/\d+$/.test(path)) {
    return [
      { title: 'Sitara 2-piece cotton', units: 2, orders: 2, returnedUnits: 0 },
      { title: 'Zari chiffon dupatta', units: 1, orders: 1, returnedUnits: 0 },
      { title: 'Saba linen shirt', units: 1, orders: 1, returnedUnits: 0 },
    ];
  }
  if (path === '/contacts/segments/products' || path === '/contacts/segments/categories') return [];
  if (/^\/contacts\/\d+\/overview$/.test(path)) return OVERVIEW;
  if ((m = path.match(/^\/contacts\/(\d+)$/))) return CONTACTS.find((c) => c.id === Number(m[1])) || CONTACTS[1];

  return undefined;
}
