// Mock API data for the SUPER-ADMIN panel (/super-admin/*).
// export default (u: URL, ctx: { role, design, method }) => data | undefined
// (data = the inside of the { success, data } envelope). Every company, agency
// and person here is invented. No real workspace is named.
//
// Session: the super-admin layout has no cookie check in the mock run. It calls
// POST /api/super-admin/auth/refresh and reads data.accessToken, answered here,
// so every /super-admin page opens signed in. (That also means the sign-in page
// redirects to the dashboard; see the report for how to photograph it.)
//
// Theme: localStorage sa_theme = codesapp | emerald | system | parcel.
//
// Endpoints answered (GET unless noted):
//   POST auth/refresh · POST auth/logout
//   dashboard · commerce · commerce/tenant/:id
//   clients (paged + meta.statusCounts) · clients/:id · clients/:id/detail
//   clients/:id/modules · clients/:id/metrics
//   plans · module-registry · plan-requests
//   invoices (paged) · billing/invoices/:id
//   usage · audit-logs (paged) · settings · growth-lab
//   customers (paged) · customers/stats · customers/tenants
//   customers/person/:phone · customers/rebuild
//   agencies · agencies/options · agencies/:id · agencies/:id/commissions
//   ai/platform · ai/models · ai/tenants · ai/costs · ai/quality · ai/prompts
//   ai/tenants/:id/shadow
//   sales/overview · sales/queue · sales/whatsapp · sales/leads · sales/config
//   creative/overview · creative/facts · creative/posts · creative/sayings
//   creative/topics · creative/config
//   any other method on /api/super-admin/* → {}
//
// Pages to photograph:
//   /super-admin/dashboard          /super-admin/commerce
//   /super-admin/clients            /super-admin/clients/1 (active)
//   /super-admin/clients/3 (pending) /super-admin/clients/5 (suspended)
//   /super-admin/agencies           /super-admin/agencies/1 · /super-admin/agencies/3 (application)
//   /super-admin/customers          /super-admin/usage
//   /super-admin/plans              /super-admin/billing
//   /super-admin/plan-requests      /super-admin/sales
//   /super-admin/creative  (?tab=queue|write|published|sayings|topics|settings)
//   /super-admin/growth-lab         /super-admin/ai
//   /super-admin/audit              /super-admin/settings

const now = Date.now();
const ago = (d) => new Date(now - d * 86400e3).toISOString();
const ahead = (d) => new Date(now + d * 86400e3).toISOString();
const period = new Date(now).toISOString().slice(0, 7);

const PLANS = [
  plan(1, 'starter', 0, 'PKR', { is_default: true, tagline: 'Try CodesApp with one number', contact: 500, template: 5, user: 2, clients: 3 }),
  plan(2, 'growth', 15000, 'PKR', { hi: true, tagline: 'For stores shipping every day', contact: 10000, template: 50, user: 8, clients: 3, modules: ['couriers', 'tickets', 'inventory', 'attendance'], ai: true, bc: true }),
  plan(3, 'pro', 45000, 'PKR', { tagline: 'Whole team, every module', contact: 50000, template: 200, user: 25, clients: 1, modules: ['couriers', 'tickets', 'inventory', 'attendance', 'payroll', 'growth', 'pnl', 'leaderboard'], ai: true, bc: true }),
  plan(4, 'global', 90, 'USD', { tagline: 'Billed in US dollars', contact: 20000, template: 100, user: 10, clients: 1, modules: ['couriers', 'growth'], ai: true, bc: true }),
  plan(5, 'legacy 2025', 9000, 'PKR', { archived: ago(60), pub: false, contact: 5000, template: 20, user: 5, clients: 0 }),
];
function plan(id, name, price, currency, o = {}) {
  return {
    id, plan_name: name, contact_limit: o.contact, template_limit: o.template, user_limit: o.user,
    monthly_price: price, setup_fee: id === 3 ? 25000 : 0, webhook_enabled: id > 1, ai_enabled: !!o.ai,
    proactive_notifications: id > 1, shopify_store_limit: id === 3 ? 3 : 1, whatsapp_number_limit: id === 3 ? 3 : 1,
    extra_store_price: 5000, extra_number_price: 3000, is_public: o.pub !== false, display_order: id,
    is_highlighted: !!o.hi, tagline: o.tagline ?? null,
    features: ['Shared team inbox', 'Order confirmation on WhatsApp', 'Courier booking'], cta_label: 'Start free',
    currency, billing_period: 'month', broadcasts_enabled: !!o.bc, is_default: !!o.is_default,
    archived_at: o.archived ?? null, modules: o.modules ?? [], client_count: o.clients ?? 0,
  };
}
const sub = (id) => { const p = PLANS.find((x) => x.id === id); return { id: p.id, plan_name: p.plan_name, contact_limit: p.contact_limit, template_limit: p.template_limit, user_limit: p.user_limit, monthly_price: p.monthly_price, currency: p.currency, billing_period: 'month' }; };

const AGENCIES = [
  { id: 1, name: 'Northwind Digital', status: 'active', pct: 15, ref: 'NORTHWIND' },
  { id: 2, name: 'Pixel Chowk', status: 'active', pct: 10, ref: 'PIXELCHOWK' },
  { id: 3, name: 'Tandoor Studio Marketing & Performance Agency', status: 'pending', pct: 0, ref: 'TANDOOR7' },
];

const CLIENTS = [
  { id: 1, name: 'Meher Lane', status: 'active', plan: 3, owner: 'Hina Malik', users: 14, convos: 212, out: 0, agency: 1, d: 420 },
  { id: 2, name: 'Koh Crafts', status: 'active', plan: 2, owner: 'Danish Rauf', users: 6, convos: 87, out: 15000, agency: null, d: 260 },
  { id: 3, name: 'Saffron & Thread', status: 'pending', plan: 1, owner: 'Mahnoor Aziz', users: 1, convos: 0, out: 0, agency: 2, d: 2 },
  { id: 4, name: 'Blue Kettle Tea', status: 'active', plan: 4, owner: 'Omar Siddiqui', users: 5, convos: 41, out: 0, agency: null, d: 180 },
  { id: 5, name: 'Noor Atelier', status: 'suspended', plan: 2, owner: 'Sehrish Khan', users: 4, convos: 0, out: 30000, agency: 1, d: 300, suspended: ago(6) },
  { id: 6, name: 'Dastkari Home Handmade Furniture & Interiors (Lahore)', status: 'active', plan: 2, owner: 'Bilal Ahmed Chaudhry', users: 8, convos: 133, out: 0, agency: null, d: 95 },
  { id: 7, name: 'Chai Patti Co', status: 'pending', plan: 1, owner: 'Rida Farooq', users: 1, convos: 0, out: 0, agency: null, d: 1, unverified: true },
  { id: 8, name: 'Indus Leather Works', status: 'active', plan: 1, owner: 'Kamran Javed', users: 2, convos: 19, out: 0, agency: 2, d: 40 },
];
const email = (n) => n.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '') + '@example.com';
const clientOf = (id) => CLIENTS.find((c) => c.id === Number(id)) ?? CLIENTS[0];
const agencyOf = (id) => AGENCIES.find((a) => a.id === id) ?? null;

const listRow = (c) => ({
  id: c.id, company_name: c.name, activation_status: c.status, created_at: ago(c.d),
  activated_at: c.status === 'pending' ? null : ago(c.d - 1), suspended_at: c.suspended ?? null, grace_until: null,
  usage_limit_action: null, subscription: sub(c.plan),
  agency: c.agency ? { id: c.agency, name: agencyOf(c.agency).name } : null,
  users: [{ email: email(c.owner), email_verified_at: c.unverified ? null : ago(c.d) }],
  signup_meta: c.status === 'pending' ? { plan: 2, phone: '923001234567', utm: { source: 'facebook', medium: 'cpc', campaign: 'winter-stores' }, referrer: 'https://www.facebook.com/', landingPage: '/' } : null,
});

const INVOICES = [
  inv(101, 1, 45000, 'paid', -20, 'PKR'), inv(102, 2, 15000, 'overdue', -9, 'PKR'), inv(103, 5, 15000, 'overdue', -36, 'PKR'),
  inv(104, 5, 15000, 'overdue', -6, 'PKR'), inv(105, 4, 90, 'paid', -12, 'USD'), inv(106, 6, 15000, 'pending', 5, 'PKR'),
  inv(107, 1, 12480500, 'pending', 6, 'PKR', 'Annual enterprise prepayment and onboarding for every store'), inv(108, 4, 90, 'pending', 3, 'USD'),
];
function inv(id, companyId, amount, status, dueIn, currency, description) {
  const c = clientOf(companyId);
  const start = new Date(now + (dueIn - 7) * 86400e3).toISOString().slice(0, 10).replace(/-/g, '');
  return {
    id, company_id: companyId, amount, status, due_date: ahead(dueIn), paid_at: status === 'paid' ? ago(-dueIn - 2 > 0 ? -dueIn - 2 : 1) : null,
    invoice_number: `INV-${companyId}-${start}`, period, description: description ?? `${sub(c.plan).plan_name} plan, 30 days`,
    plan_snapshot: { plan_name: sub(c.plan).plan_name, currency, monthly_price: sub(c.plan).monthly_price, cycle_index: 3 },
    created_at: ahead(dueIn - 7),
    company: { company_name: c.name, subscription: { currency } },
  };
}

const AUDIT = [
  ['super_admin.client_activated', 'company', 6], ['super_admin.module_access', 'company', 1], ['super_admin.plan_assigned', 'company', 2],
  ['super_admin.design', 'company', 1], ['super_admin.client_suspended', 'company', 5], ['super_admin.ai.task_model', 'ai', null],
  ['super_admin.tracking_ads', 'company', 4], ['super_admin.customers_export', 'customer', null],
].map(([action, entity, cid], i) => ({
  id: 900 - i, company_id: cid, user_id: 1, action, entity, entity_id: cid,
  metadata: i === 1 ? { growth: true, growth_publish: true, calls_max_agents: 6 } : i === 2 ? { from: 'starter', to: 'growth' } : null,
  ip_address: '203.0.113.' + (10 + i), created_at: ago(i * 0.6 + 0.05),
  user: { id: 1, name: 'Platform Admin', email: 'admin@example.com' },
}));

const MODULES = [
  ['couriers', 'Courier booking', 'Book parcels, load sheets, statements', 'Commerce', null],
  ['inventory', 'Inventory', 'Stock, purchase orders, counts', 'Commerce', null],
  ['pack', 'Pack station', 'Scan and pack parcels', 'Commerce', null],
  ['tickets', 'Support tickets', 'Tickets and replacement parcels', 'Commerce', null],
  ['growth', 'Growth', 'Ads, attribution, forecasts', 'Growth', null],
  ['growth_publish', 'Edit and create ads', 'Publish changes to ad platforms', 'Growth', 'growth'],
  ['growth_lab', 'Growth Lab', 'The AI marketing team', 'Growth', null],
  ['competitor_intel', 'Competitors', 'Competitor stores and ads', 'Growth', null],
  ['content', 'Content', 'Content board and Drive', 'Growth', null],
  ['attendance', 'Attendance', 'Check-in, leave, work calendar', 'Team', null],
  ['payroll', 'Payroll', 'Payslips and payroll runs', 'Team', 'attendance'],
  ['leaderboard', 'Performance', 'Leaderboards, contests, targets', 'Team', null],
  ['calls', 'WhatsApp calling', 'Calls in the browser', 'Communication', null],
  ['meta_inbox', 'Facebook & Instagram inbox', 'Messenger and Instagram messages', 'Communication', null],
  ['social_comments', 'Comments', 'Ad and post comments', 'Communication', null],
  ['pnl', 'Profit & loss', 'Monthly profit and expenses', 'Finance', null],
];

const CUSTOMERS = [
  cust(1, 'Ayesha Khan', '923001234567', 'Lahore', 1, 9, 48200, 1), cust(2, 'Bilal Yousaf', '923011234568', 'Karachi', 1, 3, 12750, 2),
  cust(3, 'Zoha Ahmed', '923021234569', 'Islamabad', 2, 1, 8900, 0), cust(4, 'Hamza Sheikh', '923031234570', 'Gujranwala', 2, 4, 9300, 3),
  cust(5, 'Fatima Noor', '923041234571', 'Multan', 6, 14, 12480500, 0), cust(6, 'Usman Tariq', '923051234572', 'Faisalabad', 4, 2, 180, 0, 'USD'),
  cust(7, null, '923061234573', null, 8, 0, 0, 0), cust(8, 'Syeda Mehr-un-Nisa Bukhari Naqvi', '923071234574', 'Rawalpindi Cantonment', 1, 6, 31400, 1),
];
function cust(id, name, phone, city, companyId, orders, net, returned, currency = 'PKR') {
  const c = clientOf(companyId);
  return {
    id, phone, name, email: name ? email(name) : null, address: city ? 'House 12, Street 4' : null, city, tags: [],
    origin_company_id: companyId, origin_company_name: c.name, origin_company_deleted_at: null,
    orders_count: orders, total_order_value: net, avg_order_value: orders ? Math.round(net / orders) : 0, gross_value: Math.round(net * 1.12),
    returned_count: returned, cancelled_count: id % 3 === 0 ? 1 : 0, first_order_at: orders ? ago(200 - id * 10) : null,
    last_order_at: orders ? ago(id * 3) : null, last_order_name: orders ? '#' + (61670 + id) : null, currency,
    contact_status: id === 4 ? 'blocked' : 'active', opted_out_at: id === 2 ? ago(30) : null,
    first_seen_at: ago(220 - id * 10), last_seen_at: ago(id), tenants_count: id === 1 ? 2 : 1,
  };
}

const lead = (id, host, name, stage, score, o = {}) => ({
  id, host, url: 'https://' + host, name, platform: o.platform ?? 'shopify', productCount: o.products ?? 84,
  emails: ['hello@' + host], whatsapp: o.wa === false ? [] : ['923001234567'], instagram: name.toLowerCase().replace(/[^a-z]/g, ''),
  couriers: o.couriers ?? ['Leopards', 'TCS'], cod: true, score, reasons: ['Shopify store', 'Cash on delivery', 'Uses 2 couriers', 'WhatsApp number on site'],
  stage, error: o.error ?? null, notes: null, sourceQuery: 'common-crawl *.pk', firstSentAt: ['contacted', 'replied', 'demo'].includes(stage) ? ago(4) : null,
  lastSentAt: ['contacted', 'replied', 'demo'].includes(stage) ? ago(1) : null, followupStep: stage === 'contacted' ? 1 : 0, createdAt: ago(id),
});
const LEADS = [
  lead(1, 'gulposh-store.example', 'Gulposh', 'drafted', 82), lead(2, 'zarnab-official.example', 'Zarnab Official', 'drafted', 77, { platform: 'woocommerce' }),
  lead(3, 'karakoram-outdoors.example', 'Karakoram Outdoors & Trekking Supplies', 'contacted', 71), lead(4, 'mithai-ghar.example', 'Mithai Ghar', 'replied', 68),
  lead(5, 'rang-pk.example', 'Rang', 'demo', 90), lead(6, 'sufi-scents.example', 'Sufi Scents', 'enriched', 55, { wa: false }),
  lead(7, 'takht-furniture.example', 'Takht Furniture', 'skipped', 22, { error: 'Home page could not be read' }), lead(8, 'baagh-kids.example', 'Baagh Kids', 'new', 0),
];
const salesMsg = (id, l, channel) => ({
  id, channel, step: 0, to: channel === 'email' ? l.emails[0] : l.whatsapp[0],
  subject: channel === 'email' ? `${l.name}: one inbox for WhatsApp orders and couriers` : null,
  body: `Assalam o alaikum,\n\nI looked at ${l.name}. You ship cash on delivery with ${l.couriers.join(' and ')}, and customers message you on WhatsApp.\n\nCodesApp puts those chats, the order confirmation and the courier booking on one screen. Would a 15 minute look this week be useful?\n\nAdeel`,
  status: 'draft', sentAt: null, error: null, waLink: channel === 'whatsapp' ? 'https://wa.me/' + l.whatsapp[0] : null, lead: l,
});
const SALES_CONFIG = { enabled: true, queries: ['pakistani clothing store shopify', 'online store cash on delivery pakistan'], queriesPerDay: 4, ccPagesPerDay: 24, dailyCap: 25, minScore: 50, followupDays: [3, 7], sendHours: [10, 18], fromName: 'Adeel', fromEmail: 'sales@example.com', signature: 'Adeel\nCodesApp' };

const fact = (key, label, value, unit, text, group) => ({ key, label, value, unit, text, group, tenants: 6, sample: 4200 });
const FACTS = [
  fact('delivery_rate', 'Parcels delivered', 81, '%', '81% of settled parcels were delivered', 'delivery'),
  fact('return_rate', 'Parcels returned', 19, '%', '19% of settled parcels came back', 'delivery'),
  fact('chats_peak_hour', 'Busiest hour', 15, 'hour', 'Most customer messages arrive around 3 pm', 'chats'),
  fact('cod_share', 'Cash on delivery', 88, '%', '88% of orders are cash on delivery', 'orders'),
];
const variant = (id, channel, text, status = 'pending') => ({
  id, channel, label: channel, text, title: channel === 'tiktok' ? 'Why parcels come back' : null, image: null, enabled: true, status,
  externalId: status === 'published' ? 'ext' + id : null, permalink: status === 'published' ? 'https://example.com/p/' + id : null,
  error: status === 'failed' ? 'The sign-in for this channel has expired. Reconnect it.' : null, publishedAt: status === 'published' ? ago(2) : null,
  stats: status === 'published' ? { reactions: 41, comments: 6, shares: 3 } : null,
  problems: channel === 'instagram' ? ['Instagram needs an image'] : [], maxChars: channel === 'x' ? 280 : 3000,
});
const studioPost = (id, kind, hook, status, vs) => ({
  id, kind, topic: 'Returns by city', hook, sayingId: null, facts: FACTS.slice(0, 2), card: { template: 'stat' }, imageBrief: 'A parcel on a doorstep, morning light',
  notes: null, links: [], imageMode: 'auto', status, scheduledFor: status === 'published' ? ago(2) : ahead(id), approvedAt: status === 'approved' ? ago(0.2) : null,
  publishedAt: status === 'published' ? ago(2) : null, costMicros: 41000, createdBy: 'auto', error: null, createdAt: ago(1), variants: vs,
});
const longText = 'One in five cash on delivery parcels in Pakistan comes back.\n\nIt is rarely the courier. It is the two days between the order and the doorstep, when nobody confirmed the address or the amount.\n\nStores that confirm on WhatsApp the same hour see fewer returns. #ecommerce #pakistan';
const POSTS = [
  studioPost(1, 'data', 'One in five parcels comes back', 'draft', [variant(11, 'linkedin_page', longText), variant(12, 'facebook', longText), variant(13, 'instagram', longText), variant(14, 'x', 'One in five COD parcels comes back. The fix is the hour after the order, not the courier.')]),
  studioPost(2, 'story', 'The day we stopped guessing addresses', 'draft', [variant(21, 'linkedin_profile', longText), variant(22, 'tiktok', longText)]),
  studioPost(3, 'market', 'Three in the afternoon', 'published', [variant(31, 'linkedin_page', longText, 'published'), variant(32, 'facebook', longText, 'published'), variant(33, 'x', 'Most customer messages arrive around 3 pm.', 'failed')]),
];
const STUDIO_CONFIG = { enabled: true, slots: [{ id: 's1', days: [1, 3, 5], time: '10:30', channels: ['linkedin_page', 'facebook', 'instagram'] }, { id: 's2', days: [2, 4], time: '19:00', channels: ['linkedin_profile', 'x'] }], horizonDays: 3, mix: { market: 30, data: 30, product: 20, story: 20 }, voices: { linkedin_profile: 'First person, plain, short lines' }, imageMode: 'auto', imageModel: 'gpt-image-2', nameCouriers: false, digestEmail: 'admin@example.com', ownerName: 'Adeel', ownerRole: 'Founder', sayingShare: 25 };
const account = (channel, name, o = {}) => ({ channel, label: channel, name, avatarUrl: null, externalId: 'acc-' + channel, enabled: true, mode: channel === 'tiktok' ? 'inbox' : null, expiresAt: ahead(o.exp ?? 50), refreshExpiresAt: ahead(300), needsReconnect: !!o.re, expiresSoon: !!o.soon, lastError: o.re ? 'Sign-in expired' : null, connectedAt: ago(40) });

const CATALOG = [
  { id: 'claude-haiku-5-5', provider: 'anthropic', label: 'Claude Haiku 5.5', inUsdPerMTok: 1, outUsdPerMTok: 5, effort: true },
  { id: 'claude-sonnet-5-5', provider: 'anthropic', label: 'Claude Sonnet 5.5', inUsdPerMTok: 3, outUsdPerMTok: 15, effort: true },
  { id: 'gpt-4o-mini', provider: 'openai', label: 'GPT-4o mini', inUsdPerMTok: 0.15, outUsdPerMTok: 0.6, effort: false },
  { id: 'gpt-4o', provider: 'openai', label: 'GPT-4o', inUsdPerMTok: 2.5, outUsdPerMTok: 10, effort: false },
];
const usage30 = (calls, cost, model) => ({ calls, costUsd: cost, models: calls ? [{ model, calls, costUsd: cost }] : [] });
const task = (key, label, group, tier, calls, cost, setting = {}) => ({ key, label, group, note: key === 'knowledge' ? 'Reads PDFs: Anthropic only' : null, providers: key === 'knowledge' ? ['anthropic'] : null, defaultTier: tier, defaultModel: tier === 'smart' ? 'claude-sonnet-5-5' : tier === 'fast' ? 'claude-haiku-5-5' : null, setting: { model: setting.model ?? null, effort: setting.effort ?? null, backup: setting.backup ?? null }, usage30d: usage30(calls, cost, setting.model ?? 'claude-haiku-5-5') });

const paged = (items, u, extra = {}) => ({ items, meta: { page: Number(u.searchParams.get('page') || 1), limit: Number(u.searchParams.get('limit') || 20), total: items.length, ...extra } });

function detail(id) {
  const c = clientOf(id); const s = sub(c.plan); const a = c.agency ? agencyOf(c.agency) : null;
  return {
    company: {
      id: c.id, name: c.name, address: 'Plot 14, Main Boulevard, Gulberg III, Lahore', activation_status: c.status,
      activated_at: c.status === 'pending' ? null : ago(c.d - 1),
      signup_meta: { plan: 2, phone: '923001234567', utm: { source: 'facebook', medium: 'cpc', campaign: 'winter-stores', content: 'video-3' }, referrer: 'https://www.facebook.com/', landingPage: '/?utm_source=facebook', at: ago(c.d) },
      owner_email_verified: !c.unverified, suspended_at: c.suspended ?? null, grace_until: null, usage_limit_action: c.id === 1 ? 'warn_only' : null,
      effective_usage_limit_action: c.id === 1 ? 'warn_only' : 'block', tracking_ads_enabled: c.id === 4 ? false : null, ui_design: c.id === 1 ? 'new' : 'legacy',
      agency: a ? { id: a.id, name: a.name, status: a.status } : null, agency_linked_at: a ? ago(c.d) : null, agency_access_enabled: !!a,
      contact_limit_override: c.id === 1 ? 80000 : null, template_limit_override: null, user_limit_override: c.id === 1 ? 40 : null,
      shopify_store_limit_override: null, whatsapp_number_limit_override: null, shopify_store_count: c.id === 1 ? 2 : 1,
      connected_stores: c.status === 'pending' ? [] : [{ id: 1, provider: 'shopify', label: 'Main store', shop_domain: 'meher-lane.myshopify.example', base_url: null }, ...(c.id === 1 ? [{ id: 2, provider: 'woocommerce', label: 'Wholesale', shop_domain: '', base_url: 'https://wholesale.example' }] : [])],
      whatsapp_number_count: c.status === 'pending' ? 0 : 1,
      effective_limits: { contact_limit: c.id === 1 ? 80000 : s.contact_limit, template_limit: s.template_limit, user_limit: c.id === 1 ? 40 : s.user_limit, shopify_store_limit: 3, whatsapp_number_limit: 3 },
      logo_url: null, created_at: ago(c.d), waba_id: c.status === 'pending' ? null : '104523698741236', phone_number_id: c.status === 'pending' ? null : '834900000000052',
      webhook_key: 'wk_4f9a2c71d0e84b6f', has_webhook_app_secret: c.status !== 'pending', shopify_webhook_key: 'sk_77c1e0aa93f2', has_shopify_webhook_secret: true,
      has_shopify_admin_token: c.status !== 'pending', default_country_code: '92', onboarding_status: { completed: c.status !== 'pending', step: c.status === 'pending' ? 2 : 5 },
      ai_premium_locked: false, ai_autonomous_tier: 'fast', ai_vision_enabled: true, ai_voice_enabled: c.id === 1, invoice_import_enabled: c.id === 1, invoice_import_format: null,
      content_enabled: true, pr_enabled: c.id === 1, inventory_enabled: true,
    },
    subscription: s,
    users: [[c.owner, 'owner'], ['Sana Iqbal', 'admin'], ['Nida Hussain', 'agent'], ['Waqas Ali', 'fulfillment'], ['Arham Butt', 'finance']].slice(0, Math.min(5, c.users)).map(([name, role], i) => ({ id: c.id * 10 + i, name, email: email(name), role, status: i === 3 ? 'suspended' : 'active', created_at: ago(c.d - i * 9) })),
    snapshot: { period, mrrUsd: Number(s.monthly_price), currency: s.currency, activeContacts: c.id === 1 ? 61240 : 3120, totalContacts: c.id === 1 ? 74880 : 4010, templates: 18, activeUsers: c.users, openInvoices: c.out ? 2 : 0, outstandingUsd: c.out, windowOpenChats: c.convos, messagesThisMonth: c.id === 1 ? 184220 : 9120, conversationsThisMonth: c.id === 1 ? 12480 : 760 },
    usage: c.status === 'pending' ? null : { period, messages_sent: c.id === 1 ? 184220 : 9120, contacts_stored: c.id === 1 ? 74880 : 4010, templates_used: 18, webhook_calls: 5210, conversations_opened: c.id === 1 ? 12480 : 760 },
    invoices: INVOICES.filter((i) => i.company_id === c.id),
    shopify: c.status === 'pending' ? null : { id: 1, shop_domain: 'meher-lane.myshopify.example', status: 'active', active_events: ['orders/create', 'orders/updated'], created_at: ago(c.d - 2) },
    audit: AUDIT.slice(0, 6).map((r) => ({ id: r.id, action: r.action, entity: r.entity, entity_id: r.entity_id, ip_address: r.ip_address, metadata: r.metadata, created_at: r.created_at, user: r.user })),
  };
}

function commerce() {
  const t = (c, gross, orders, rate, currency = 'PKR') => ({ id: c.id, name: c.name, currency, gross, discounts: Math.round(gross * 0.06), cancelled: Math.round(gross * 0.05), returned: Math.round(gross * 0.11), net: Math.round(gross * 0.78), orders, ordersActive: Math.round(orders * 0.9), shipped: Math.round(orders * 0.8), delivered: Math.round(orders * 0.62), failed: Math.round(orders * 0.03), returnedCount: Math.round(orders * 0.1), inTransit: Math.round(orders * 0.08), deliveryRate: rate, deliveredAmount: Math.round(gross * 0.6), codOutstanding: Math.round(gross * 0.14) });
  const courier = (courier, name, total, rate) => ({ courier, courierName: name, total, delivered: Math.round(total * rate / 100), failed: Math.round(total * 0.03), returned: Math.round(total * (97 - rate) / 100), inTransit: 40, deliveryRate: rate, deliveredAmount: total * 2100, codOutstanding: total * 380 });
  return {
    range: { from: ago(29), to: ago(0) },
    overall: { byCurrency: { PKR: { gross: 18640200, discounts: 1118400, net: 14539300, cancelled: 932000, returned: 2050400, orders: 6120, ordersActive: 5510 }, USD: { gross: 6400, discounts: 300, net: 5600, cancelled: 200, returned: 300, orders: 96, ordersActive: 90 } }, counts: { orders: 6216, ordersActive: 5600, shipped: 4980, delivered: 3840, failed: 150, returned: 640, inTransit: 350, deliveryRate: 82.4, returnRate: 13.7 } },
    couriers: [courier('leopards', 'Leopards', 2140, 84), courier('trax', 'Trax', 1320, 79), courier('postex', 'PostEx', 980, 81), courier('tcs', 'TCS', 540, 88)],
    perTenant: [t(CLIENTS[0], 12480500, 3980, 84.1), t(CLIENTS[5], 3120400, 1120, 79.5), t(CLIENTS[1], 2410300, 810, 81), t(CLIENTS[3], 6400, 96, 91.2, 'USD'), t(CLIENTS[7], 629000, 210, null)],
  };
}

export default function superadmin(u, ctx = {}) {
  const P = '/api/super-admin/';
  if (!u.pathname.startsWith(P)) return undefined;
  const path = u.pathname.slice(P.length).replace(/\/$/, '');
  const method = (ctx.method ?? 'GET').toUpperCase();
  if (path === 'auth/refresh') return { accessToken: 'sa-mock' };
  if (method !== 'GET') {
    if (path === 'settings') return {};
    if (/^plans\/\d+\/(default|archive)$/.test(path)) return PLANS;
    return {};
  }
  let m;

  if (path === 'dashboard') {
    const active = CLIENTS.filter((c) => c.status === 'active');
    return {
      currency: null,
      money: { mrr: { PKR: 135000, USD: 90 }, invoicedThisMonth: { PKR: 12585500, USD: 180 }, paidThisMonth: { PKR: 45000, USD: 90 }, outstanding: { PKR: 12540500, USD: 90 } },
      approx: { currency: 'PKR', mrr: 160100, invoicedThisMonth: 12635700, paidThisMonth: 70100, outstanding: 12565600 },
      kpis: { totalClients: CLIENTS.length, activeClients: active.length, pendingClients: 2, suspendedClients: 1, totalUsers: 41, mrrUsd: 135000, invoicedThisMonthUsd: 12585500, paidThisMonthUsd: 45000, outstandingUsd: 12540500, newSignupsThisMonth: 3, activeConversationsToday: 492, aiSpendThisMonthUsd: 184.6, tenantsOnAi: 4 },
      signups90d: Array.from({ length: 90 }, (_, i) => ({ date: ago(89 - i).slice(0, 10), count: [0, 0, 1, 0, 2, 0, 0, 1, 0, 0, 3, 0][i % 12] })),
      convoVolume7d: [312, 401, 388, 455, 420, 298, 492].map((count, i) => ({ date: ago(6 - i).slice(0, 10), count })),
      tenants: CLIENTS.map((c) => ({ id: c.id, name: c.name, status: c.status, graceUntil: null, plan: sub(c.plan).plan_name, monthlyPriceUsd: Number(sub(c.plan).monthly_price), currency: sub(c.plan).currency, users: c.users, convosToday: c.convos, outstandingUsd: c.out })),
      pendingApprovals: CLIENTS.filter((c) => c.status === 'pending').map((c) => ({ id: c.id, name: c.name, createdAt: ago(c.d), ownerName: c.owner, ownerEmail: email(c.owner) })),
      overdueInvoices: INVOICES.filter((i) => i.status === 'overdue').map((i) => ({ id: i.id, invoiceNumber: i.invoice_number, companyId: i.company_id, companyName: i.company.company_name, amount: i.amount, currency: 'PKR', dueDate: i.due_date, daysOverdue: Math.round((now - new Date(i.due_date)) / 86400e3) })),
      recentActivity: AUDIT.map((r) => ({ id: r.id, action: r.action, entity: r.entity, entityId: r.entity_id, createdAt: r.created_at, userName: r.user.name, userEmail: r.user.email })),
    };
  }
  if (path === 'commerce') return commerce();
  if (/^commerce\/tenant\/\d+$/.test(path)) return { stores: [{ storeId: 1, label: 'Main store', provider: 'shopify', currency: 'PKR', gross: 9980400, discounts: 600000, cancelled: 500000, returned: 1100000, net: 7780400, orders: 3180, ordersActive: 2860 }, { storeId: 2, label: 'Wholesale', provider: 'woocommerce', currency: 'PKR', gross: 2500100, discounts: 150000, cancelled: 120000, returned: 270000, net: 1960100, orders: 800, ordersActive: 720 }], couriers: commerce().couriers.slice(0, 3) };

  if (path === 'clients') {
    const st = u.searchParams.get('status'); const q = (u.searchParams.get('q') || '').toLowerCase(); const ag = u.searchParams.get('agency');
    const rows = CLIENTS.filter((c) => (!st || c.status === st) && (!q || c.name.toLowerCase().includes(q)) && (!ag || (ag === 'none' ? !c.agency : String(c.agency) === ag)));
    return paged(rows.map(listRow), u, { statusCounts: { pending: 2, active: 5, suspended: 1 } });
  }
  if ((m = path.match(/^clients\/(\d+)\/modules$/))) { const on = clientOf(m[1]).id === 1 ? MODULES.map((x) => x[0]) : PLANS.find((p) => p.id === clientOf(m[1]).plan).modules; return { modules: MODULES.map(([key, label, description, group, parent], i) => ({ key, label, description, group, parent, enabled: on.includes(key), granted: on.includes(key), source: on.includes(key) ? (i % 3 === 0 ? 'override' : 'plan') : 'off' })), callsMaxAgents: 6, planName: sub(clientOf(m[1]).plan).plan_name }; }
  if (/^clients\/\d+\/metrics$/.test(path)) return { windowDays: Number(u.searchParams.get('days') || 30), conversations: 1840, handoffs: 212, handoffRate: 0.115, ordersCreated: 164, orderConversionRate: 0.089, duplicateOrdersPrevented: 7, ticketsCreated: 31, toolFailures: 12, toolFailureRate: 0.0065 };
  if ((m = path.match(/^clients\/(\d+)\/detail$/))) return detail(m[1]);
  if ((m = path.match(/^clients\/(\d+)$/))) return detail(m[1]);

  if (path === 'plans') return PLANS;
  if (path === 'module-registry') return MODULES.map(([key, label, description, group, parent]) => ({ key, label, description, group, parent }));
  if (path === 'plan-requests') {
    const st = u.searchParams.get('status');
    const rows = [
      { id: 1, status: 'pending', note: 'We added a second store and need more team seats before Eid.', requested_subscription_id: 3, created_at: ago(0.4), resolved_at: null, requestedPlanName: 'pro', currentPlanName: 'growth', company: { id: 2, company_name: 'Koh Crafts' } },
      { id: 2, status: 'pending', note: null, requested_subscription_id: 2, created_at: ago(2), resolved_at: null, requestedPlanName: 'growth', currentPlanName: 'starter', company: { id: 8, company_name: 'Indus Leather Works' } },
      { id: 3, status: 'pending', note: 'Please call us to discuss a custom plan for 3 brands.', requested_subscription_id: null, created_at: ago(3), resolved_at: null, requestedPlanName: null, currentPlanName: 'growth', company: { id: 6, company_name: CLIENTS[5].name } },
      { id: 4, status: 'approved', note: null, resolution_note: 'Moved today.', requested_subscription_id: 3, created_at: ago(40), resolved_at: ago(39), requestedPlanName: 'pro', currentPlanName: 'growth', company: { id: 1, company_name: 'Meher Lane' } },
      { id: 5, status: 'rejected', note: 'Need pro for free this month', resolution_note: 'Not possible, offered growth.', requested_subscription_id: 3, created_at: ago(20), resolved_at: ago(19), requestedPlanName: 'pro', currentPlanName: 'starter', company: { id: 4, company_name: 'Blue Kettle Tea' } },
    ];
    return rows.filter((r) => !st || r.status === st);
  }

  if (path === 'invoices') { const st = u.searchParams.get('status'); return paged(INVOICES.filter((i) => !st || st === 'all' || i.status === st), u); }
  if ((m = path.match(/^billing\/invoices\/(\d+)$/))) { const i = INVOICES.find((x) => x.id === Number(m[1])) ?? INVOICES[0]; return { ...i, company: { ...i.company, name: i.company.company_name, address: 'Plot 14, Main Boulevard, Gulberg III, Lahore' } }; }

  if (path === 'usage') return CLIENTS.filter((c) => c.status !== 'pending').map((c, i) => ({ id: i + 1, company_id: c.id, period, messages_sent: c.id === 1 ? 184220 : 9120 - i * 800, contacts_stored: c.id === 1 ? 74880 : 4010 - i * 300, templates_used: 18 - i, webhook_calls: 5210 - i * 400, conversations_opened: c.id === 1 ? 12480 : 760 - i * 60, ai_requests: c.id === 1 ? 48210 : 1200 * (6 - i), ai_cost_micros: c.id === 1 ? 96_400_000 : 4_100_000 * (6 - i), ai_billed_cents: c.id === 1 ? 14460 : 615 * (6 - i), company: { company_name: c.name, subscription: sub(c.plan) } }));
  if (path === 'audit-logs') return paged(AUDIT, u);
  if (path === 'settings') return { usageLimitAction: 'block', aiProvider: 'anthropic', aiAutonomousTier: 'fast', metaMessageRates: { marketing: 0.0473, utility: 0.015, authentication: 0.015, service: 0.015 } };
  if (path === 'growth-lab') return { period, providers: { heygen: 'on', higgsfield: 'off', elevenlabs: 'on', openai: 'on', adlibrary: 'on' }, defaultCapCents: 15000, tenants: [{ companyId: 1, name: 'Meher Lane', capCents: 40000, costMicros: 212_400_000, byProvider: { heygen: 120_000_000, elevenlabs: 31_400_000, openai: 44_000_000, adlibrary: 17_000_000 } }, { companyId: 6, name: CLIENTS[5].name, capCents: null, costMicros: 38_900_000, byProvider: { openai: 21_900_000, adlibrary: 17_000_000 } }, { companyId: 2, name: 'Koh Crafts', capCents: null, costMicros: 6_200_000, byProvider: { elevenlabs: 6_200_000 } }] };

  if (path === 'customers') return paged(CUSTOMERS, u);
  if (path === 'customers/stats') return { rows: 96412, people: 91280, withOrders: 58140, repeat: 17320, deletedTenantRows: 2140, keptOrders: 132800, returnedOrders: 19420, cancelledOrders: 8110, returnRate: 0.146, byCurrency: [{ currency: 'PKR', net: 412480500, gross: 468900000, people: 57900 }, { currency: 'USD', net: 18400, gross: 20100, people: 240 }] };
  if (path === 'customers/tenants') return CLIENTS.map((c) => ({ id: c.id, name: c.name, deleted: false, count: c.id === 1 ? 61240 : 4000 - c.id * 300 })).concat([{ id: 99, name: 'Old Bazaar', deleted: true, count: 2140 }]);
  if (path === 'customers/rebuild') return null;
  if ((m = path.match(/^customers\/person\/(.+)$/))) { const c = CUSTOMERS[0]; return { phone: c.phone, name: c.name, email: c.email, city: c.city, tenants: [{ ...c, tenant_live: true }, { ...c, id: 50, origin_company_id: 2, origin_company_name: 'Koh Crafts', orders_count: 2, total_order_value: 6400, avg_order_value: 3200, gross_value: 7100, returned_count: 1, tenant_live: true }], totals: { tenants: 2, keptOrders: 11, returnedOrders: 2, cancelledOrders: 0, returnRate: 0.154, byCurrency: [{ currency: 'PKR', net: 54600, gross: 61100 }] } }; }

  if (path === 'agencies/options') return AGENCIES.map((a) => ({ id: a.id, name: a.name, status: a.status }));
  if (path === 'agencies') return AGENCIES.map((a) => { const cs = CLIENTS.filter((c) => c.agency === a.id); return { id: a.id, name: a.name, slug: a.ref.toLowerCase(), refCode: a.ref, commissionPct: a.pct, status: a.status, contactEmail: 'partners@' + a.ref.toLowerCase() + '.example', contactPhone: '923001234567', notes: a.status === 'pending' ? 'Applied from the partner page. 12 e-commerce clients in Lahore and Faisalabad.' : null, createdAt: ago(a.id * 30), logins: a.status === 'pending' ? 1 : 3, clients: { total: cs.length, active: cs.filter((c) => c.status === 'active').length, pending: cs.filter((c) => c.status === 'pending').length, suspended: cs.filter((c) => c.status === 'suspended').length }, mrrByCurrency: cs.length ? { PKR: a.id === 1 ? 60000 : 0 } : {}, commission: cs.length ? { PKR: { earned: 6750, paid: 13500, total: 20250 } } : {} }; });
  if ((m = path.match(/^agencies\/(\d+)\/commissions$/))) { const rows = INVOICES.filter((i) => i.status === 'paid' || i.company_id === 5).slice(0, 4).map((i, k) => ({ id: 300 + k, clientId: i.company_id, clientName: i.company.company_name, invoiceNumber: i.invoice_number, invoiceAmount: i.amount, currency: 'PKR', pct: 15, amount: Math.round(i.amount * 0.15), status: k === 0 ? 'earned' : k === 3 ? 'void' : 'paid', paidAt: k === 0 ? null : ago(10), payoutRef: k === 0 ? null : 'BANK-88213', createdAt: ago(12 + k * 30) })); return { rows, total: rows.length, page: 1, limit: 50, totals: { PKR: { earned: 6750, paid: 13500, total: 20250 } } }; }
  if ((m = path.match(/^agencies\/(\d+)$/))) { const a = agencyOf(Number(m[1])) ?? AGENCIES[0]; return { id: a.id, name: a.name, slug: a.ref.toLowerCase(), ref_code: a.ref, commission_pct: a.pct, status: a.status, contact_email: 'partners@' + a.ref.toLowerCase() + '.example', contact_phone: '923001234567', notes: a.status === 'pending' ? 'Website: https://tandoor.example\nClients: 12 e-commerce stores\nWhy: we run ads for stores that struggle with COD returns.' : 'Pays out on the 5th.', users: [{ id: 1, name: 'Areeba Shah', email: 'areeba@example.com', role: 'agency_owner', status: 'active', last_login_at: ago(0.3), created_at: ago(90) }, ...(a.status === 'pending' ? [] : [{ id: 2, name: 'Taimoor Baig', email: 'taimoor@example.com', role: 'agency_member', status: 'active', last_login_at: null, created_at: ago(20) }])], clients: CLIENTS.filter((c) => c.agency === a.id).map((c) => ({ id: c.id, name: c.name, status: c.status, linkedAt: ago(c.d), plan: sub(c.plan).plan_name })) }; }

  if (path === 'ai/platform') return { enabled: true, provider: 'anthropic', fallbackProvider: 'openai', autonomousTier: 'fast', models: { anthropic: { fast: 'claude-haiku-5-5', smart: 'claude-sonnet-5-5' }, openai: { fast: 'gpt-4o-mini', smart: 'gpt-4o' } }, defaults: { anthropic: { fast: 'claude-haiku-5-5', smart: 'claude-sonnet-5-5' }, openai: { fast: 'gpt-4o-mini', smart: 'gpt-4o' } }, catalog: CATALOG, multiplier: 1.5, defaultCapCents: 5000, configured: { anthropic: true, openai: true }, promptVersion: 'agent-v2.14' };
  if (path === 'ai/models') return { provider: 'anthropic', tierModels: { fast: 'claude-haiku-5-5', smart: 'claude-sonnet-5-5' }, configured: { anthropic: true, openai: true }, catalog: CATALOG, tasks: [task('agent', 'AI agent replies', 'Chat', 'tenant', 48210, 96.4), task('copilot', 'Copilot suggestions', 'Chat', 'fast', 9120, 8.2), task('summarize', 'Chat summaries', 'Chat', 'tenant', 1410, 3.1), task('knowledge', 'Knowledge import', 'Chat', 'smart', 212, 4.4), task('growth_ask', 'Ask Growth', 'Growth', 'smart', 640, 21.7, { model: 'claude-sonnet-5-5', effort: 'medium', backup: 'gpt-4o' }), task('growth_brief', 'Growth brief', 'Growth', 'fast', 310, 0.9), task('creative', 'Creative studio', 'Platform', 'smart', 88, 2.6), task('sales', 'Sales autopilot', 'Platform', 'fast', 0, 0)], fixed: [{ key: 'embeddings', label: 'Embeddings', model: 'text-embedding-3-small', note: 'Fixed', usage30d: usage30(184000, 1.2, 'text-embedding-3-small') }, { key: 'whisper', label: 'Voice notes', model: 'whisper-1', note: 'Fixed', usage30d: usage30(2140, 6.8, 'whisper-1') }] };
  if (path === 'ai/tenants') return CLIENTS.filter((c) => c.status !== 'pending').map((c, i) => ({ id: c.id, name: c.name, plan: sub(c.plan).plan_name, status: c.status, planAi: c.plan !== 1, tenantAi: c.plan !== 1, adminDisabled: c.id === 5, adminCapCents: c.id === 1 ? 40000 : null, tenantCapCents: c.id === 2 ? 2000 : null, defaultCapCents: 5000, autoReplyAll: c.id === 1, tier: 'fast', premiumLocked: false, industry: ['ecommerce', 'ecommerce', 'restaurant', 'ecommerce', 'services', 'ecommerce'][i] ?? 'generic', engine: ['v2', 'shadow', 'v2', 'v1', 'v2', 'v2'][i] ?? 'v2', requests: c.id === 1 ? 48210 : 1200 * (6 - i), costUsd: c.id === 1 ? 96.4 : 4.1 * (6 - i), billedUsd: c.id === 1 ? 144.6 : 6.15 * (6 - i), aiReplies30d: c.id === 1 ? 9120 : 300 * (6 - i), handoffs30d: c.id === 1 ? 1040 : 40 * (6 - i), handoffPct: c.id === 1 ? 11.4 : 13.3, downPct: i % 2 ? 2.1 : null, toolFailures30d: i }));
  if (path === 'ai/costs') return CLIENTS.slice(0, 4).flatMap((c, i) => [['autoreply', 'claude-haiku-5-5', 12000 - i * 2500, 24.1 - i * 5], ['growth', 'claude-sonnet-5-5', 300 - i * 60, 9.8 - i * 2]].map(([feature, model, calls, cost]) => ({ companyId: c.id, company: c.name, period, feature, model, calls, costUsd: cost, billedUsd: Math.round(cost * 150) / 100 })));
  if (path === 'ai/quality') return { ungrounded: [{ company: 'Meher Lane', companyId: 1, count: 4 }, { company: 'Koh Crafts', companyId: 2, count: 1 }], toolFailures: [{ company: 'Meher Lane', companyId: 1, count: 12 }], shadow: [{ company: 'Koh Crafts', companyId: 2, shadowTurns: 214, v2Replies: 206 }], downvoted: [{ company: 'Meher Lane', conversationId: 7, reason: 'wrong_info', comment: 'Quoted the old delivery charge', message: 'Delivery is Rs 150 anywhere in Pakistan and takes 2 to 3 working days.', at: ago(1) }], evals: [{ id: 1, pack: 'ecommerce', promptVersion: 'agent-v2.14', model: 'claude-haiku-5-5', cases: 24, passed: 22, at: ago(3), costUsd: 0.42 }, { id: 2, pack: 'restaurant', promptVersion: 'agent-v2.14', model: 'claude-haiku-5-5', cases: 12, passed: 12, at: ago(5), costUsd: 0.2 }] };
  if (/^ai\/tenants\/\d+\/shadow$/.test(path)) return [{ customer: 'Is the grey shawl available?', v1: 'Yes, it is available.', v2: 'Yes, the grey pashmina shawl is in stock at Rs 2,700. Shall I add two for you?', at: ago(1) }];
  if (path === 'ai/prompts') return { keys: ['agent.core', 'pack.ecommerce', 'pack.restaurant'], rows: [{ id: 1, prompt_key: 'agent.core', version: 'v2.14', body: 'You are the assistant of the business. Answer only from the knowledge and tools you are given. Never invent a price, a discount or a delivery time. If you are not sure, hand the chat to the team.', status: 'live', eval_pass: 92, created_by: 'Platform Admin', created_at: ago(8) }, { id: 2, prompt_key: 'pack.ecommerce', version: 'v2.15-draft', body: 'For stores: confirm the cart, the address and the payment before placing an order. Offer cash on delivery only where the store allows it.', status: 'draft', eval_pass: null, created_by: 'Platform Admin', created_at: ago(1) }] };
  if (path.startsWith('ai/')) return {};

  if (path === 'sales/overview') return { stages: { new: 12, enriched: 31, drafted: 6, contacted: 48, replied: 5, demo: 2, signed_up: 1, won: 1, lost: 9, unsubscribed: 3, skipped: 140 }, queue: 4, waToSend: 2, sentToday: 9, sentWeek: 61, config: SALES_CONFIG, sender: { from: 'noreply@example.com', replyTo: 'sales@example.com', ownMailbox: false }, lastDiscoverDay: ago(0).slice(0, 10), crawl: { page: 212, pages: 670, today: 14 }, readiness: { search: true, brave: false, email: true, crmWorkspace: 1, appUrl: true } };
  if (path === 'sales/queue') return [salesMsg(1, LEADS[0], 'email'), salesMsg(2, LEADS[1], 'email'), salesMsg(3, LEADS[0], 'whatsapp')];
  if (path === 'sales/whatsapp') return [{ ...salesMsg(4, LEADS[2], 'whatsapp'), status: 'approved' }, { ...salesMsg(5, LEADS[3], 'whatsapp'), status: 'approved' }];
  if (path === 'sales/leads') { const st = u.searchParams.get('stage'); return paged(LEADS.filter((l) => !st || l.stage === st), u); }
  if (path === 'sales/config') return SALES_CONFIG;

  if (path === 'creative/overview') return { enabled: true, accounts: [account('linkedin_page', 'CodesApp'), account('linkedin_profile', 'Adeel (founder)', { soon: true, exp: 5 }), account('facebook', 'CodesApp'), account('instagram', 'codesapp.pk'), account('x', 'codesapp', { re: true })], available: { linkedin: true, x: true, tiktok: false, meta: true }, counts: { drafts: 2, approved: 1, publishedMonth: 14, failed: 1 }, engagement30d: { posts: 14, reactions: 612, comments: 48 }, costMonthMicros: 3_480_000, nextSlots: [{ slotId: 's1', at: ahead(1), channels: ['linkedin_page', 'facebook', 'instagram'] }, { slotId: 's2', at: ahead(2), channels: ['linkedin_profile', 'x'] }], aiImages: true };
  if (path === 'creative/facts') return { window: 'Last 90 days', facts: FACTS };
  if (path === 'creative/posts') { const st = u.searchParams.get('status'); const rows = POSTS.filter((p) => (st === 'published' ? p.status === 'published' : p.status !== 'published')); return { rows, total: rows.length, page: 1, limit: 20 }; }
  if (path === 'creative/sayings') return [{ id: 1, text: 'A parcel that comes back costs you twice.', used_count: 3, last_used_at: ago(9) }, { id: 2, text: 'Confirm the order while the customer still remembers ordering it.', used_count: 1, last_used_at: ago(20) }, { id: 3, text: 'Your inbox is your shop counter.', used_count: 0, last_used_at: null }];
  if (path === 'creative/topics') return [{ id: 1, topic: 'Why Gujranwala returns more parcels than Lahore', notes: 'Use the city numbers', kind: 'data', used_at: null }, { id: 2, topic: 'What a packer wants from an order screen', notes: null, kind: 'story', used_at: ago(12) }, { id: 3, topic: 'Advance payments on cash on delivery orders', notes: null, kind: null, used_at: null }];
  if (path === 'creative/config') return STUDIO_CONFIG;
  if (path === 'creative/accounts') return [];

  return undefined;
}
