// Mock API data for the Settings area (invented shop "Meher Lane").
// Returns the DATA part of the {success,data} envelope, or undefined.
// No real secrets: token fields hold only flags or obvious placeholders.

const ORIGIN = 'http://localhost:3000';
const iso = (minsAgo) => new Date(Date.now() - minsAgo * 60000).toISOString();
const COURIERS = ['trax', 'leopards', 'postex', 'rocket', 'mnp', 'rapidxpk', 'tcs', 'dex'];

const tpl = (id, name, category, text) => ({
  id, company_id: 1, meta_template_id: `mock-template-${id}`, name, category, status: 'approved',
  content: { language: 'en', components: [{ type: 'BODY', text }] },
  rejection_reason: null, created_at: iso(60 * 24 * 40),
});
const TEMPLATES = [
  tpl(11, 'order_confirmation', 'utility', 'Hello {{1}}, we got your order {{2}} for {{3}}. Reply Confirm to send it or Cancel to stop it.'),
  tpl(12, 'order_shipped', 'utility', 'Hello {{1}}, your order {{2}} is on its way with {{3}}. Tracking: {{4}}'),
  tpl(13, 'out_for_delivery', 'utility', 'Hello {{1}}, the rider has your order {{2}} today. Please keep {{3}} ready.'),
  tpl(14, 'cart_reminder', 'marketing', 'Hello {{1}}, your cart at Meher Lane is still saved. Finish your order here: {{2}}'),
];

const orderConfig = () => ({
  config: {
    enabled: true, templateId: 11, languageCode: 'en',
    variableMap: { 1: 'customer_name', 2: 'order_name', 3: 'total' },
    confirmTag: 'Confirmed', cancelTag: 'Cancelled by customer', pendingTag: 'Awaiting confirmation',
    decisionWindowMinutes: 120, shopDomain: 'meher-lane.myshopify.com', apiVersion: '2026-10',
    deliveryNotifications: {
      shipped: { templateId: 12, variableMap: { 1: 'customer_name', 2: 'order_name', 3: 'courier', 4: 'tracking_url' }, enabled: true },
      out_for_delivery: { templateId: 13, variableMap: { 1: 'customer_name', 2: 'order_name', 3: 'total' }, enabled: true },
      delivered: { templateId: null, variableMap: {}, enabled: false },
      attempted: { templateId: null, variableMap: {}, enabled: false },
      abandoned_cart: { templateId: 14, variableMap: { 1: 'customer_name', 2: 'checkout_url' }, enabled: true },
    },
    abandonedCartDelayMinutes: 45,
    abandonedCartSteps: [
      { delayMinutes: 45, templateId: 14, variableMap: { 1: 'customer_name', 2: 'checkout_url' } },
      { delayMinutes: 1440, templateId: 14, variableMap: { 1: 'customer_name', 2: 'checkout_url' } },
    ],
    abandonedManualTemplate: { templateId: 14, variableMap: { 1: 'customer_name', 2: 'checkout_url' } },
  },
  fields: [
    { key: 'customer_name', label: 'Customer name' }, { key: 'order_name', label: 'Order number' },
    { key: 'total', label: 'Order total' }, { key: 'courier', label: 'Courier' },
    { key: 'tracking_url', label: 'Tracking link' }, { key: 'checkout_url', label: 'Checkout link' },
  ],
  apiVersions: ['2026-10', '2026-07', '2026-04'],
  webhookKey: 'mock-webhook-key', webhookSecretSet: true, adminTokenSet: true,
  proactivePlan: true, proactiveEnabled: true,
  deliveryEvents: [
    { key: 'shipped', label: 'Shipped', source: 'courier' },
    { key: 'out_for_delivery', label: 'Out for delivery', source: 'courier' },
    { key: 'delivered', label: 'Delivered', source: 'courier' },
    { key: 'attempted', label: 'Delivery attempted', source: 'courier' },
    { key: 'abandoned_cart', label: 'Abandoned cart', source: 'shopify' },
  ],
});

const stores = () => [
  {
    id: 1, provider: 'shopify', label: 'Meher Lane', shopDomain: 'meher-lane.myshopify.com', baseUrl: null,
    apiVersion: '2026-10', webhookKey: 'mock-store-key-1', webhookUrl: `${ORIGIN}/integrations/shopify/mock-store-key-1`,
    adminTokenSet: true, wcCredentialsSet: false, webhookSecretSet: true, appSecretSet: true,
    status: 'active', isPrimary: true, tokenInvalid: false, authMode: 'client_credentials', clientCredentialsSet: true,
  },
  {
    id: 2, provider: 'shopify', label: 'Meher Lane Kids', shopDomain: 'meher-lane-kids.myshopify.com', baseUrl: null,
    apiVersion: '2026-07', webhookKey: 'mock-store-key-2', webhookUrl: `${ORIGIN}/integrations/shopify/mock-store-key-2`,
    adminTokenSet: true, wcCredentialsSet: false, webhookSecretSet: true, appSecretSet: false,
    status: 'active', isPrimary: false, tokenInvalid: true, authMode: 'legacy', clientCredentialsSet: false,
  },
];

const couriers = () => COURIERS.map((c) => {
  const set = ['leopards', 'postex', 'tcs', 'trax'].includes(c);
  return {
    courierType: c, configured: set, isActive: set,
    bookingEnabled: c === 'leopards' || c === 'postex',
    webhookUrl: set ? `${ORIGIN}/webhooks/couriers/${c}/mock-courier-key` : null,
    updatedAt: set ? iso(60 * 24 * 9) : null,
    savedValues: set ? { pickupCity: 'Lahore' } : {},
    secretSet: set ? { apiKey: true } : {},
    needsReconnect: c === 'tcs',
  };
});

const hours = () => {
  const d = { on: true, open: '10:00', close: '19:00' };
  return { enabled: true, days: { mon: d, tue: d, wed: d, thu: d, fri: d, sat: d, sun: { on: false, open: '10:00', close: '19:00' } }, holidays: [], offHoursMode: 'no_transactions', awayMessage: 'We are closed now. We will answer when we open at 10 am.' };
};
const PACKS = [
  { key: 'ecommerce', label: 'Online store', description: 'Products, orders and delivery questions.' },
  { key: 'clinic', label: 'Clinic', description: 'Appointments and patient questions.' },
  { key: 'restaurant', label: 'Restaurant', description: 'Menu, reservations and orders.' },
  { key: 'services', label: 'Services', description: 'Bookings and quotes.' },
  { key: 'generic', label: 'General', description: 'Any business.' },
];
const agentProfile = () => ({
  industry: 'ecommerce', agentName: 'Zoya', agentRole: 'Shop assistant for Meher Lane',
  goals: 'Answer product and delivery questions. Take orders when the customer is ready.',
  doRules: 'Keep replies short. Give the price with every product.', dontRules: 'Do not promise a delivery date.',
  tone: 'Warm and plain', countryCode: 'PK', currencyCode: 'PKR', currencySymbol: 'Rs',
  languages: ['English', 'Roman Urdu', 'Urdu'], mirrorLanguage: true, voiceLanguage: 'ur',
  paymentMethods: ['cod', 'bank_transfer'],
  skills: {
    knowledge: { enabled: true }, orders: { enabled: true, allowCod: true, allowPrepaid: true },
    order_status: { enabled: true }, payments: { enabled: true },
    bookings: { enabled: false, services: [], leadTimeMin: 60, maxDaysAhead: 14 },
    leads: { enabled: false, fields: [], hotRule: '', tag: 'lead' }, handoff: { enabled: true },
  },
  handoff: {
    asksHuman: true, upset: true, noProgressTurns: 3, orderValueAbove: 25000, paymentSlip: true,
    keywords: ['refund', 'complaint'], messageInHours: 'One of our team will reply here shortly.',
    messageOffHours: 'Our team is away now and will reply when we open.', assignTo: 'round_robin',
    resumeAfterMin: 120, humanReplyPauseMin: 30,
  },
  hours: hours(), engine: 'v2', domainRules: '', sensitiveTopics: [], paymentDetails: '', saved: true, packs: PACKS,
});

const bots = () => [
  { id: 1, company_id: 1, name: 'Price list', trigger_type: 'contains', keyword: 'price', actions: [{ type: 'send_text', message: 'Here is our price list: meherlane.example/prices' }, { type: 'apply_tag', tag: 'asked price' }], status: 'active', created_at: iso(60 * 24 * 30) },
  { id: 2, company_id: 1, name: 'Wholesale', trigger_type: 'exact', keyword: 'wholesale', actions: [{ type: 'assign_agent', userId: 2 }, { type: 'fire_webhook', webhookEndpointId: 1 }], status: 'active', created_at: iso(60 * 24 * 20) },
  { id: 3, company_id: 1, name: 'Eid offer', trigger_type: 'contains', keyword: 'eid', actions: [{ type: 'reply_template', templateId: 12 }], status: 'inactive', created_at: iso(60 * 24 * 200) },
  { id: 4, company_id: 1, name: 'Size chart', trigger_type: 'contains', keyword: 'size', actions: [{ type: 'send_media', mediaPath: '/storage/media/1/2026/12/size-chart.png', mediaMime: 'image/png', mediaFilename: 'size-chart.png', caption: 'Our size chart' }, { type: 'ai_reply' }], status: 'active', created_at: iso(60 * 24 * 9) },
];
const endpoints = () => [
  { id: 1, company_id: 1, endpoint_url: 'https://hooks.meherlane.example/codesapp/messages', events: ['message.received', 'message.failed', 'contact.created', 'keyword.triggered'], status: 'active', secret: '(set)', created_at: iso(60 * 24 * 60) },
  { id: 2, company_id: 1, endpoint_url: 'https://hooks.meherlane.example/codesapp/stock', events: ['inventory.low', 'inventory.out'], status: 'inactive', secret: '(set)', created_at: iso(60 * 24 * 12) },
];
const LOGS = [
  { id: 36, webhook_id: 1, company_id: 1, event_name: 'message.received', payload: { event: 'message.received', conversationId: 771, contact: { name: 'Hira Baig', phone: '923005550161' }, message: { type: 'text', text: 'Is the lawn suit in medium?' } }, delivery_status: 'success', http_status: 200, attempts: 1, next_retry_at: null, created_at: iso(6) },
  { id: 35, webhook_id: 1, company_id: 1, event_name: 'keyword.triggered', payload: { event: 'keyword.triggered', bot: 'Price list', keyword: 'price', conversationId: 768 }, delivery_status: 'success', http_status: 200, attempts: 1, next_retry_at: null, created_at: iso(18) },
  { id: 34, webhook_id: 1, company_id: 1, event_name: 'message.failed', payload: { event: 'message.failed', conversationId: 760, reason: 'The 24-hour window is closed' }, delivery_status: 'failed', http_status: 502, attempts: 3, next_retry_at: null, created_at: iso(95) },
  { id: 33, webhook_id: 1, company_id: 1, event_name: 'contact.created', payload: { event: 'contact.created', contact: { name: 'Bilal Sheikh', phone: '923005550118' } }, delivery_status: 'pending', http_status: null, attempts: 1, next_retry_at: iso(-4), created_at: iso(120) },
  { id: 32, webhook_id: 2, company_id: 1, event_name: 'inventory.low', payload: { event: 'inventory.low', item: 'Lawn suit, sage, M', available: 3 }, delivery_status: 'success', http_status: 204, attempts: 1, next_retry_at: null, created_at: iso(60 * 26) },
  { id: 31, webhook_id: 1, company_id: 1, event_name: 'message.received', payload: { event: 'message.received', conversationId: 742, message: { type: 'image' } }, delivery_status: 'failed', http_status: 500, attempts: 4, next_retry_at: null, created_at: iso(60 * 30) },
];
const logs = (u) => {
  const st = u.searchParams.get('status');
  const ev = u.searchParams.get('event');
  return LOGS.filter((l) => (!st || l.delivery_status === st) && (!ev || l.event_name === ev));
};

// City and courier grid (Settings, Couriers). Rates are invented.
const GRID_COURIERS = ['trax', 'leopards', 'postex', 'tcs'];
const GRID_ACTIVE = { trax: false, leopards: true, postex: true, tcs: true };
const CITY_ROWS = [
  ['Karachi', 412, 1854000, 'leopards', { trax: [140, 0.86], leopards: [260, 0.91], postex: [120, 0.84], tcs: [64, 0.88] }],
  ['Lahore', 366, 1647000, 'postex', { trax: [90, 0.82], leopards: [210, 0.92], postex: [150, 0.83], tcs: [40, 0.87] }],
  ['Islamabad', 148, 702000, 'leopards', { leopards: [96, 0.93], postex: [44, 0.9], tcs: [12, 0.92] }],
  ['Faisalabad', 96, 398000, null, { leopards: [38, 0.81], postex: [52, 0.77], tcs: [9, 0.89] }],
  ['Multan', 71, 286000, 'postex', { leopards: [33, 0.85], postex: [41, 0.66] }],
  ['Peshawar', 54, 231000, 'leopards', { leopards: [36, 0.72], postex: [8, 0.75], tcs: [31, 0.74] }],
  ['Quetta', 22, 97000, 'tcs', { tcs: [19, 0.63] }],
  ['Gwadar', 6, 24000, null, {}],
];
const cityCoverage = () => CITY_ROWS.map(([city, orders, , def, perf]) => ({
  city, cityName: city.toLowerCase(), orders, defaultCourier: def,
  couriers: GRID_COURIERS.map((c) => ({ courierType: c, serves: !!perf[c], cityCode: perf[c] ? city.slice(0, 3).toUpperCase() : null, isDefault: def === c, active: GRID_ACTIVE[c] })),
}));
const cityPerformance = () => ({
  windowDays: { from: 21, to: 180 },
  cities: CITY_ROWS.map(([city, orders, value, , perf]) => ({
    cityName: city.toLowerCase(), orders90d: orders, value90d: value,
    couriers: Object.entries(perf).map(([c, [parcels, rate]]) => ({ courierType: c, parcels, delivered: Math.round(parcels * rate), returned: parcels - Math.round(parcels * rate), rate })),
  })),
});
const callingReadiness = () => ({
  ready: false, tier: 'TIER_2K', callingStatus: null, displayNumber: '+92 300 5550142',
  checks: [
    { key: 'number', state: 'ok', detail: '+92 300 5550142 is connected.' },
    { key: 'tier', state: 'ok', detail: 'Your limit is 2,000 customers a day.' },
    { key: 'module', state: 'ok', detail: 'Calling is part of your plan.' },
    { key: 'meta_calling', state: 'todo', detail: 'Turn on calling for this number in WhatsApp Manager.' },
    { key: 'server', state: 'todo', detail: 'Add the calling server in WhatsApp Manager, then press Re-sync.' },
    { key: 'agents', state: 'unknown', detail: 'Checked once calling is connected.' },
  ],
  sip: { host: 'sip.codesapp.example', port: 5061, appId: '100000000000009' },
});

export default function settingsMock(u, ctx) {
  const p = u.pathname.replace(/^\/api/, '').replace(/\/$/, '');
  if (ctx && ctx.method && ctx.method !== 'GET') {
    // The few writes the settings screens need an answer from to show their result.
    if (ctx.method === 'POST' && p === '/ai/knowledge/test') {
      return { hits: [
        { title: 'Exchange and return policy', sourceType: 'manual', storeId: 0, score: 0.86, preview: 'You can exchange an unstitched suit within 7 days if it is unused and in its packing. Stitched suits are exchanged only when the size we sent is wrong.' },
        { title: 'Refund policy', sourceType: 'policy', storeId: 1, score: 0.74, preview: 'Refunds are made to the same payment method within 5 working days after the parcel reaches us and is checked.' },
        { title: 'Lawn suit, sage, 3 piece', sourceType: 'product', storeId: 1, score: 0.41, preview: 'Printed lawn shirt, dyed trouser and chiffon dupatta. Rs 4,950. Sizes S, M, L. Exchange within 7 days.' },
      ] };
    }
    if (ctx.method === 'POST' && p === '/ai/knowledge/import-url') return { imported: 6, failed: 1, titles: ['Delivery', 'Returns', 'Size guide', 'Payment', 'About us', 'Contact'] };
    return undefined;
  }

  switch (p) {
    // WhatsApp
    case '/settings/whatsapp/numbers':
      return [
        { id: 1, label: 'Meher Lane orders', wabaId: '100000000000001', phoneNumberId: '200000000000001', displayPhoneNumber: '+92 300 5550142', webhookKey: 'mock-wa-key-1', webhookUrl: `${ORIGIN}/webhooks/meta/mock-wa-key-1`, verifyToken: 'mock-verify-word', tokenSet: true, appSecretSet: true, status: 'active', isPrimary: true },
        { id: 2, label: 'Support', wabaId: '100000000000001', phoneNumberId: '200000000000002', displayPhoneNumber: '+92 300 5550178', webhookKey: 'mock-wa-key-1', webhookUrl: `${ORIGIN}/webhooks/meta/mock-wa-key-1`, verifyToken: 'mock-verify-word', tokenSet: true, appSecretSet: true, status: 'active', isPrimary: false },
      ];
    case '/onboarding/status':
      return { step: 5, completed: true, metaAppId: '300000000000001', metaAccessToken: null, webhookVerifiedAt: iso(60 * 24 * 90), testMessageSentAt: iso(60 * 24 * 90), currentStep: 5, webhookKey: 'mock-wa-key-1', webhookVerifyToken: 'mock-verify-word', webhookSecretSet: true, wabaId: '100000000000001', phoneNumberId: '200000000000001' };
    case '/settings/whatsapp/webhook-subscription':
      return [];

    // Shops and message automation
    case '/settings/shopify/stores': return stores();
    case '/shopify/order-store': return { fixedStoreId: null };
    case '/settings/shopify/order-config': return orderConfig();
    case '/settings/shopify/checkout-webhook-status':
      return { url: `${ORIGIN}/integrations/shopify/mock-store-key-1`, create: true, update: true };
    case '/templates': return TEMPLATES;
    case '/settings/company/public-slug': return { public_slug: 'meher-lane' };
    case '/settings/agency': return { agency: null, accessEnabled: false };

    // Couriers
    case '/settings/couriers': return couriers();
    case '/settings/couriers/routing':
      return couriers().filter((c) => c.configured).map((c) => ({ courierType: c.courierType, configured: true, bookingEnabled: c.bookingEnabled }));
    case '/settings/couriers/sync-schedule':
      return { intervalMinutes: 120, effectiveMinutes: 120, defaultMinutes: 240, minMinutes: 30, maxMinutes: 1440, lastRunAt: iso(47), nextDueAt: new Date(Date.now() + 73 * 60000).toISOString() };

    // Facebook and Instagram
    case '/settings/meta-social/status':
      return { tokenSet: true, tokenSource: 'whatsapp', webhookKey: 'mock-wa-key-1', verifyToken: 'mock-verify-word', pages: [
        { id: 1, pageId: '400000000000001', name: 'Meher Lane', pictureUrl: null, igUserId: '500000000000001', igUsername: 'meherlane.pk', status: 'active', lastError: null, lastEventAt: iso(12) },
      ] };
    case '/settings/meta-social/available':
      return { available: [
        { pageId: '400000000000001', name: 'Meher Lane', pictureUrl: null, igUserId: '500000000000001', igUsername: 'meherlane.pk', enabled: true, otherWorkspace: false },
        { pageId: '400000000000002', name: 'Meher Lane Kids', pictureUrl: null, igUserId: null, igUsername: null, enabled: false, otherWorkspace: false },
      ] };

    // AI
    case '/ai/settings':
      return { aiEnabled: true, autoReplyEnabled: true, autoOrderEnabled: true, autoOrderAllEnabled: false, brandTone: 'Warm, short, plain words', defaultLanguage: 'English', monthlyCapCents: 4000, capCeilingCents: 10000, effectiveCapCents: 4000, adminDisabled: false, aiTier: null, visionEnabled: true, voiceEnabled: true, premiumLocked: false, planAiEnabled: true,
        estimates: { provider: 'anthropic', standardPer1kRepliesUsd: 2.4, highAccuracyPer1kRepliesUsd: 9.5, visionPer100PhotosUsd: 0.6, voicePerMinuteUsd: 0.006 } };
    case '/ai/usage':
      return { period: new Date().toISOString().slice(0, 7), requests: 1842, inputTokens: 6120000, outputTokens: 412000, costMicros: 11800000, billedCents: 1770, capCents: 4000, multiplier: 1.5 };
    case '/ai/agent/profile': return agentProfile();
    case '/ai/agent/status':
      return { blocked: null, engine: 'v2', autoReplyAll: true, autoOrder: true, usage: { billedCents: 1770, capCents: 4000, requests: 1842 } };
    case '/ai/agent/stores':
      return stores().map((s) => ({ storeId: s.id, label: s.label, provider: s.provider, isPrimary: s.isPrimary, brandName: s.label, tone: '', currencyCode: 'PKR', currencySymbol: 'Rs', countryCode: 'PK', paymentDetailsSet: s.isPrimary }));
    case '/ai/agent/bookings': return [];
    case '/ai/knowledge':
      return [
        { id: 1, company_id: 1, title: 'Delivery times', content: 'Lahore 1 to 2 days. Other cities 3 to 5 days.', enabled: true, created_at: iso(60 * 24 * 50), updated_at: iso(60 * 24 * 6) },
        { id: 2, company_id: 1, title: 'Exchange rule', content: 'Exchange within 7 days if the item is unused and has its tag.', enabled: true, created_at: iso(60 * 24 * 50), updated_at: iso(60 * 24 * 21) },
        { id: 3, company_id: 1, title: 'Eid offer', content: 'Free delivery on orders above Rs 5,000 until Eid.', enabled: false, created_at: iso(60 * 24 * 200), updated_at: iso(60 * 24 * 190) },
      ];
    case '/ai/knowledge/index-status':
      return { configured: true, products: 184, policies: 4, manual: 3, total: 191, lastSyncedAt: iso(60 * 5),
        byStore: [{ storeId: 1, products: 142, policies: 4, lastSyncedAt: iso(60 * 5) }, { storeId: 2, products: 42, policies: 0, lastSyncedAt: iso(60 * 24 * 3) }] };

    // Tickets, competition
    case '/tickets/settings':
      return { ackEnabled: true, ackText: 'Hello {{name}}, we have your request about order {{order}}. Ticket {{ticket}}.', replacementText: 'Hello {{name}}, a replacement for order {{order}} is on its way. Tracking {{tracking}}.', resendText: 'Hello {{name}}, the missing item from order {{order}} is on its way. Tracking {{tracking}}.', slaHours: { normal: 48, high: 24 }, autoCloseDays: 5 };
    case '/gamification/settings':
      return { points: { perOrder: 10, perRevenue1000: 1, perChat: 1, perCartRecovered: 15, conversionBonusMax: 50, speedBonusMax: 30 }, speed: { fastSec: 120, slowSec: 900 }, badges: [], visibility: { shareSales: true, shareCommission: true } };

    // Integrations, plan
    case '/growth/accounts': return undefined;
    case '/content/drive/status': return { connected: true, email: 'studio@meherlane.example' };
    case '/billing/subscription':
      return { plan_name: 'Growth', features: { webhookEnabled: true, aiEnabled: true }, limits: { shopifyStoreLimit: 3, whatsappNumberLimit: 3 } };

    case '/settings/couriers/city-coverage': return cityCoverage();
    case '/settings/couriers/city-performance': return cityPerformance();
    case '/settings/whatsapp/calling-readiness': return callingReadiness();

    case '/meta-connect/config':
      return {
        appId: '100000000000009', sdkVersion: 'v24.0', esVersion: 'v5',
        whatsapp: { available: true, configId: '100000000000101' },
        social: { available: true, configId: '100000000000102' },
        connected: { whatsapp: null, social: { at: iso(60 * 24 * 12), account: 'Meher Lane' } },
      };
    case '/settings/meta-social/diagnostics':
      return {
        token: { set: true, source: 'whatsapp', scopesKnown: true },
        groups: {
          messaging: [{ scope: 'pages_messaging', granted: true }, { scope: 'instagram_manage_messages', granted: true }, { scope: 'pages_manage_metadata', granted: true }],
          comments: [{ scope: 'pages_read_engagement', granted: true }, { scope: 'pages_manage_engagement', granted: true }, { scope: 'instagram_manage_comments', granted: false }],
          publishing: [{ scope: 'pages_manage_posts', granted: true }, { scope: 'instagram_content_publish', granted: false }],
        },
        pages: [{ id: 1, name: 'Meher Lane', igUsername: 'meherlane.pk', status: 'active', lastError: null, lastEventAt: iso(12), subscribed: true, igMessages: { ok: true, error: null } }],
        checkedAt: iso(1),
      };
    case '/ai/agent/performance':
      return {
        days: Number(u.searchParams.get('days')) || 30, aiChats: 1284, aiReplies: 3970, resolvedByAiPct: 71,
        handoffs: 212,
        handoffsByReason: [{ reason: 'asked_for_human', count: 88 }, { reason: 'payment_slip', count: 61 }, { reason: 'no_progress', count: 37 }, { reason: 'keyword', count: 26 }],
        ordersCreated: 146, leadsQualified: 0, bookingsMade: 0,
        feedback: { up: 94, down: 11, downPct: 10 },
        billedUsd: 38.4, costPerChatUsd: 0.03,
        unanswered: [{ question: 'Do you deliver to Gwadar?', count: 14 }, { question: 'Can I exchange a stitched suit?', count: 9 }, { question: 'Is there a shop in Lahore?', count: 6 }],
        shadowTurns: 0,
      };

    case '/team/access/suggestions':
      return { days: 60, items: [
        { userId: 3, name: 'Sana Tariq', from: 'Admin', to: 'Manager (view only)', template: 'manager', add: [], why: 'Has not changed a setting, a role or a payout in 60 days, but opens reports every day.', effect: 'Keeps every screen. Can no longer change settings, roles or money.', risk: 'high', stats: [{ v: '0', l: 'settings changed' }, { v: '41', l: 'days active' }, { v: '212', l: 'reports opened' }] },
        { userId: 5, name: 'Usman Raza', from: 'Sales agent', to: 'Sales agent + booking', template: null, add: ['orders.book', 'orders.dispatch'], why: 'Asked a teammate to book 118 parcels for orders he created.', effect: 'Can book a courier and add parcels to a loadsheet himself.', risk: 'add', stats: [{ v: '118', l: 'parcels booked for him' }, { v: '342', l: 'orders created' }] },
        { userId: 7, name: 'Hamza Ali', from: 'Packer', to: 'Packer', template: null, add: [], why: 'Has the right to pack but packed nothing in 60 days.', effect: 'Nothing changes. Check whether he still needs the Pack screen.', risk: 'workflow', stats: [{ v: '0', l: 'parcels packed' }] },
      ] };

    // Bots and webhooks
    case '/bots': return bots();
    case '/webhooks/endpoints': return endpoints();
    case '/webhooks/logs': return logs(u);
    default: {
      const pk = /^\/ai\/agent\/packs\/([a-z_]+)$/.exec(p);
      if (pk) {
        const base = PACKS.find((x) => x.key === pk[1]) || PACKS[0];
        return {
          key: pk[1], label: base.label, description: base.description,
          agentName: 'Meher', agentRole: 'Shop assistant',
          goals: 'Help customers choose, take the order, answer delivery questions.',
          doRules: 'Keep replies short. Give the price with every product.',
          dontRules: 'Do not promise a delivery date.',
          skills: ['knowledge', 'orders', 'order_status', 'payments', 'handoff'],
          leadFields: [], hotLeadRule: '', services: [],
        };
      }
      return undefined;
    }
  }
}
