// Mock data for the Chats screens of the new design (invented shop "Meher Lane").
// Returns the DATA part of the {success,data} envelope; undefined = not handled.
const now = Date.now();
const ago = (min) => new Date(now - min * 60e3).toISOString();
const daysAgo = (d, h = 0) => new Date(now - d * 86400e3 - h * 3600e3).toISOString();

const TEAM = [
  { id: 1, name: 'Meher Aslam', email: 'meher@meherlane.example', role: 'owner', status: 'active', created_at: daysAgo(400) },
  { id: 2, name: 'Sana Iqbal', email: 'sana@meherlane.example', role: 'agent', status: 'active', created_at: daysAgo(210) },
  { id: 3, name: 'Nida Farooq', email: 'nida@meherlane.example', role: 'agent', status: 'active', created_at: daysAgo(120) },
  { id: 4, name: 'Rehan Mirza', email: 'rehan@meherlane.example', role: 'admin', status: 'active', created_at: daysAgo(300) },
];

const order = (n, o) => ({
  orderGid: 'gid://shopify/Order/' + n,
  orderName: '#' + n,
  financialStatus: 'pending',
  fulfillmentStatus: null,
  shipmentId: null,
  shipmentStatus: null,
  returned: false,
  courierType: null,
  trackingNumber: null,
  trackingUrl: null,
  total: 0,
  outstanding: 0,
  currency: 'PKR',
  createdAt: daysAgo(1),
  itemsSummary: null,
  cancelled: false,
  archived: false,
  manualConfirmedAt: null,
  noResponseAt: null,
  courierInvoiceNumber: null,
  callCount: 0,
  lastCall: null,
  ...o,
});

const ORDERS = [
  order(4318, {
    fulfillmentStatus: 'fulfilled', shipmentId: 318, shipmentStatus: 'in_transit', courierType: 'leopards',
    trackingNumber: 'LE7420118365', trackingUrl: null, total: 7400, outstanding: 7400,
    createdAt: daysAgo(2, 3), itemsSummary: '2 × Grey wool shawl, 1 × Gift box', manualConfirmedAt: daysAgo(2, 1),
    callCount: 1, lastCall: { agent: 'Sana Iqbal', at: daysAgo(2, 2) },
  }),
  order(4127, {
    financialStatus: 'paid', fulfillmentStatus: 'fulfilled', shipmentId: 127, shipmentStatus: 'delivered',
    courierType: 'trax', trackingNumber: '202611904471', total: 5250, outstanding: 0,
    createdAt: daysAgo(24), itemsSummary: '1 × Embroidered kurta (M), 1 × Dupatta', manualConfirmedAt: daysAgo(24),
    archived: true, courierInvoiceNumber: 'TRX-INV-88213',
  }),
  order(3986, {
    fulfillmentStatus: 'fulfilled', shipmentId: 96, shipmentStatus: 'returned', returned: true,
    courierType: 'postex', trackingNumber: '24610050071235', total: 3100, outstanding: 0,
    createdAt: daysAgo(61), itemsSummary: '1 × Block print scarf', cancelled: true, archived: true,
    manualConfirmedAt: daysAgo(61),
  }),
];

const msg = (id, conv, dir, content, min, o = {}) => ({
  id, conversation_id: conv, message_type: 'text', direction: dir, content,
  media_url: null, media_expired: false,
  status: dir === 'outbound' ? 'read' : 'delivered',
  read_at: ago(min - 1), reaction: null, agent_reaction: null, error_reason: null,
  user_id: dir === 'outbound' ? 3 : null, user: dir === 'outbound' ? { id: 3, name: 'Nida Farooq' } : null,
  sent_by_ai: false, pricing_type: dir === 'outbound' ? 'free_customer_service' : null,
  broadcast_id: null, broadcast_name: null,
  timestamp: ago(min), created_at: ago(min), transcription: null,
  context_message_id: null, context_message: null, ...o,
});

// Chat 9: last customer message 3 days ago, so the 24-hour window is closed.
const D = 1440;
const MSGS_9 = [
  msg(901, 9, 'inbound', 'Assalam o alaikum, do you have the block print scarf in blue?', 4 * D + 200),
  msg(902, 9, 'outbound', 'Walaikum assalam! Yes, blue is in stock. It is Rs 3,100 with delivery in 3 to 4 days.', 4 * D + 190),
  msg(903, 9, 'inbound', 'Can you send a photo of the blue one?', 4 * D + 185),
  msg(904, 9, 'outbound', 'Our team will share photos shortly. Would you like cash on delivery?', 4 * D + 184, {
    user_id: null, user: null, sent_by_ai: true,
  }),
  msg(905, 9, 'inbound', 'Yes COD. My address is the same as last time.', 3 * D + 60),
  msg(906, 9, 'outbound', 'Great, I will book it to your Johar Town address today.', 3 * D + 50),
  msg(907, 9, 'inbound', 'Ok send it', 3 * D + 45),
  msg(908, 9, 'outbound', 'Your order is confirmed. You will get the tracking number on WhatsApp.', 3 * D + 40, {
    message_type: 'template', pricing_type: 'regular', status: 'delivered',
    user_id: null, user: null,
  }),
];

const DETAIL_9 = {
  id: 9,
  contact: {
    id: 9, name: 'Zoha Ahmed', phone: '923001234509', email: 'zoha.ahmed@mail.example', avatar_url: null,
    tags: ['Repeat buyer'], status: 'active', address: 'House 48, Block G, Johar Town', city: 'Lahore',
    custom_fields: null, created_at: daysAgo(95), fb_psid: null, ig_sid: null,
  },
  via_number: { label: 'Main', phone: '923127000000' },
  via_page: null,
  channel: 'whatsapp',
  created_at: daysAgo(95),
  assigned_user: { id: 3, name: 'Nida Farooq', email: 'nida@meherlane.example' },
  labels: [{ id: 1, label: 'Repeat buyer' }],
  status: 'open',
  window_expires_at: null,
  free_entry_until: null,
  pinned_at: null,
  cleared_before: null,
  ai_autoreply: null,
  contact_id: 9,
  referral: null,
};

const NOTES = [
  { id: 31, user_id: 2, user_name: 'Sana Iqbal', body: 'Prefers delivery after 5 pm. Call before sending the rider.', created_at: daysAgo(12) },
  { id: 32, user_id: 4, user_name: 'Rehan Mirza', body: 'Returned one scarf in October (wrong colour). Confirm colour by photo before booking.', created_at: daysAgo(58) },
];

const call = (id, conv, name, phone, direction, status, dur, min, agent) => ({
  id, conversationId: conv, contactId: conv, contactName: name, contactPhone: phone,
  direction, status, durationSec: dur, startedAt: ago(min), createdAt: ago(min),
  agentId: agent ? agent.id : null, agentName: agent ? agent.name : null,
});
const CALLS = [
  call(71, 7, 'Ayesha Khan', '923001234507', 'inbound', 'missed', null, 25, null),
  call(70, 8, 'Bilal Yousaf', '923001234508', 'outbound', 'completed', 142, 95, TEAM[1]),
  call(69, 11, 'Hamza Sheikh', '923001234511', 'inbound', 'completed', 318, 260, TEAM[2]),
  call(68, 9, 'Zoha Ahmed', '923001234509', 'outbound', 'missed', null, D + 80, TEAM[2]),
  call(67, 10, 'Komal Raza', '923001234510', 'inbound', 'completed', 64, D + 200, TEAM[1]),
  call(66, 12, 'Fatima Noor', '923001234512', 'inbound', 'missed', null, 2 * D + 30, null),
  call(65, 13, 'Usman Tariq', '923001234513', 'outbound', 'failed', null, 2 * D + 400, TEAM[1]),
];

const canned = (id, title, body) => ({ id, company_id: 1, title, body, created_at: daysAgo(90), updated_at: daysAgo(20) });
const CANNED = [
  canned(1, 'Greeting', 'Assalam o alaikum {{first_name}}, thank you for writing to Meher Lane. How can we help?'),
  canned(2, 'Delivery time', 'Delivery takes 3 to 4 working days in big cities and 5 to 6 days elsewhere.'),
  canned(3, 'COD', 'Yes, cash on delivery is available all over Pakistan.'),
  canned(4, 'Exchange', 'You can exchange within 7 days if the item is unused. Please share your order number.'),
  canned(5, 'Size chart', 'Please check the size chart on the product page. If you are between sizes, pick the larger one.'),
];

const tpl = (id, name, category, components) => ({ id, name, category, status: 'approved', content: { language: 'en', components } });
const TEMPLATES = [
  tpl(1, 'order_follow_up', 'UTILITY', [
    { type: 'BODY', text: 'Hi {{1}}, this is Meher Lane. We have an update about your order {{2}}. Reply here and we will help you.' },
    { type: 'FOOTER', text: 'Meher Lane' },
  ]),
  tpl(2, 'order_confirmation', 'UTILITY', [
    { type: 'HEADER', format: 'TEXT', text: 'Order {{1}}' },
    { type: 'BODY', text: 'Hi {{1}}, we received your order of Rs {{2}}. Please confirm so we can send it.' },
    { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Confirm' }, { type: 'QUICK_REPLY', text: 'Cancel' }] },
  ]),
  tpl(3, 'back_in_stock', 'MARKETING', [
    { type: 'BODY', text: 'Good news {{1}}! {{2}} is back in stock at Meher Lane.' },
    { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Shop now', url: 'https://meherlane.example/new' }] },
  ]),
  tpl(4, 'tracking_update', 'UTILITY', [
    { type: 'BODY', text: 'Your parcel is on the way. Tracking number: {{1}}.' },
  ]),
];

export default function chats(u, ctx) {
  const method = (ctx && ctx.method) || 'GET';
  if (method !== 'GET') return undefined;
  const p = u.pathname;

  if (p === '/api/shopify/orders/by-contact') {
    return {
      count: ORDERS.length,
      lifetime: { count: 3, value: 12650, gross: 15750, keptCount: 2, firstOrderAt: ORDERS[2].createdAt },
      orders: ORDERS,
    };
  }
  if (p === '/api/shopify/customers/tags') return { customerId: 'gid://shopify/Customer/880142', tags: ['Repeat buyer', 'Lahore'] };
  if (p === '/api/settings/shopify/ready') return { adminTokenSet: true };

  if (p === '/api/calls') {
    const f = u.searchParams.get('filter');
    const q = (u.searchParams.get('search') || '').toLowerCase();
    let rows = CALLS;
    if (f === 'missed') rows = rows.filter((c) => c.status === 'missed');
    if (f === 'incoming') rows = rows.filter((c) => c.direction === 'inbound');
    if (f === 'outgoing') rows = rows.filter((c) => c.direction === 'outbound');
    if (q) rows = rows.filter((c) => (c.contactName || '').toLowerCase().includes(q) || (c.contactPhone || '').includes(q));
    const page = Number(u.searchParams.get('page')) || 1;
    const limit = Number(u.searchParams.get('limit')) || 30;
    return { rows: page === 1 ? rows : [], total: rows.length, page, limit };
  }
  let m = p.match(/^\/api\/calls\/conversation\/(\d+)$/);
  if (m) {
    const id = Number(m[1]);
    return CALLS.filter((c) => c.conversationId === id).map((c) => ({
      id: c.id, conversation_id: id, direction: c.direction, status: c.status,
      duration_sec: c.durationSec, started_at: c.startedAt, created_at: c.createdAt,
    }));
  }

  if (p === '/api/canned-replies') return CANNED;
  if (p === '/api/templates') return TEMPLATES;
  if (p === '/api/team') return TEAM;
  if (p === '/api/inbox/labels') {
    return [
      { label: 'VIP', count: 14 }, { label: 'Repeat buyer', count: 31 }, { label: 'Exchange', count: 6 },
      { label: 'Wholesale', count: 4 }, { label: 'needs-human', count: 2 },
    ];
  }

  if (p === '/api/inbox/conversations/9') return DETAIL_9;
  if (p === '/api/inbox/conversations/9/messages') {
    // Newest first, as the backend returns; a cursor request gets no older page.
    if (u.searchParams.get('cursor') || u.searchParams.get('before')) return { rows: [], nextCursor: null };
    return { rows: [...MSGS_9].reverse(), nextCursor: null };
  }
  m = p.match(/^\/api\/inbox\/conversations\/(\d+)\/notes$/);
  if (m) return NOTES;
  m = p.match(/^\/api\/inbox\/conversations\/(\d+)\/media$/);
  if (m) {
    return {
      media: [],
      links: [
        { messageId: 902, url: 'https://meherlane.example/products/block-print-scarf', timestamp: daysAgo(4) },
        { messageId: 906, url: 'https://meherlane.example/size-chart', timestamp: daysAgo(3) },
      ],
    };
  }
  // No open ticket on a chat (the real route answers null).
  if (/^\/api\/tickets\/conversation\/\d+$/.test(p)) return null;

  return undefined;
}
