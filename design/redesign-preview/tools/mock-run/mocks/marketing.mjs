// Mock API data for the marketing screens (new design). Invented shop
// "Meher Lane"; every name, number and handle here is made up.
// export default (u, ctx) => data | undefined   (data = inside the envelope)

const CO = 7;
const now = Date.now();
const H = 3600e3;
const D = 24 * H;
const ago = (ms) => new Date(now - ms).toISOString();
const ahead = (ms) => new Date(now + ms).toISOString();

// ------------------------------------------------------------- templates
const tpl = (id, name, category, status, components, rejection_reason = null, days = 20) => ({
  id,
  company_id: CO,
  meta_template_id: `9${id}004417220${id}`,
  name,
  category,
  status,
  content: { language: 'en', components },
  rejection_reason,
  created_at: ago(days * D),
});

const TEMPLATES = [
  tpl(1, 'eid_collection_launch', 'marketing', 'approved', [
    { type: 'HEADER', format: 'IMAGE' },
    { type: 'BODY', text: 'Salam {{1}}, the Eid collection is live at Meher Lane. Lawn suits from Rs 3,450 and free delivery on orders above Rs 5,000 till {{2}}.' },
    { type: 'FOOTER', text: 'Reply STOP to opt out' },
    { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'See the collection', url: 'https://meherlane.example/eid' }] },
  ], null, 34),
  tpl(2, 'order_confirmation_cod', 'utility', 'approved', [
    { type: 'HEADER', format: 'TEXT', text: 'Order {{1}}' },
    { type: 'BODY', text: 'Thank you {{2}}. We have your order of Rs {{3}}, cash on delivery. Please confirm so we can pack it today.' },
    { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Confirm' }, { type: 'QUICK_REPLY', text: 'Cancel' }] },
  ], null, 120),
  tpl(3, 'back_in_stock', 'marketing', 'approved', [
    { type: 'BODY', text: 'Good news {{1}}. {{2}} is back in stock at Meher Lane. Sizes go fast, so order soon.' },
    { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Order now', url: 'https://meherlane.example/back' }, { type: 'PHONE_NUMBER', text: 'Call us', phone_number: '+923004410092' }] },
  ], null, 60),
  tpl(4, 'winter_sale_teaser', 'marketing', 'pending', [
    { type: 'HEADER', format: 'VIDEO' },
    { type: 'BODY', text: '{{1}}, winter shawls and khaddar are up to 30% off this Friday only. Early access for our WhatsApp family.' },
    { type: 'FOOTER', text: 'Meher Lane' },
  ], null, 1),
  tpl(5, 'flash_discount_code', 'marketing', 'rejected', [
    { type: 'BODY', text: 'HURRY!!! Use code MEHER50 for 50% OFF everything. Click now!!!' },
  ], 'The message looks like spam. Remove the all-caps words and repeated exclamation marks, then send it again.', 3),
  tpl(6, 'delivery_today', 'utility', 'approved', [
    { type: 'BODY', text: 'Salam {{1}}, your parcel {{2}} is out for delivery today. Please keep Rs {{3}} ready for the rider.' },
  ], null, 90),
  tpl(7, 'review_request', 'marketing', 'paused', [
    { type: 'BODY', text: 'Hope you love your order, {{1}}. A quick review helps a small shop like ours a lot.' },
    { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Write a review', url: 'https://meherlane.example/review' }] },
  ], null, 75),
];

// ------------------------------------------------------------ broadcasts
const bc = (id, name, template_id, status, audience_filter, counts, created, scheduled = null) => ({
  id,
  company_id: CO,
  template_id,
  name,
  audience_filter,
  status,
  scheduled_at: scheduled,
  sent_count: counts[0],
  delivered_count: counts[1],
  read_count: counts[2],
  failed_count: counts[3],
  created_at: created,
});

const BROADCASTS = [
  bc(41, 'Winter sale early access', 3, 'draft', { segmentId: 2, variables: { 1: '{{contact.name}}', 2: 'Khaddar 3 piece' } }, [0, 0, 0, 0], ago(3 * H)),
  bc(40, 'Friday restock, VIP customers', 3, 'scheduled', { segmentId: 1, variables: { 1: '{{contact.name}}', 2: 'Embroidered lawn' } }, [0, 0, 0, 0], ago(1 * D), ahead(2 * D + 4 * H)),
  bc(39, 'Eid collection launch', 1, 'sending', { all: true, variables: { 1: '{{contact.name}}', 2: 'Sunday' } }, [1840, 1702, 611, 23], ago(40 * 60e3)),
  bc(38, 'Review request, last month orders', 7, 'completed', { segmentId: 3, variables: { 1: '{{contact.name}}' } }, [1240, 1198, 842, 42], ago(6 * D)),
  bc(37, 'Back in stock: chikankari kurta', 3, 'completed', { segmentId: 2, variables: { 1: '{{contact.name}}', 2: 'Chikankari kurta' } }, [612, 598, 455, 9], ago(13 * D)),
  bc(36, 'Ramzan timing notice', 6, 'failed', { all: true, variables: {} }, [0, 0, 0, 312], ago(21 * D)),
  bc(35, 'Old stock clearance', 1, 'cancelled', { filter: { tags: ['wholesale'] }, variables: { 1: '{{contact.name}}', 2: 'Friday' } }, [0, 0, 0, 0], ago(30 * D), ago(28 * D)),
];

const analyticsOf = (b) => {
  const total =
    b.status === 'sending' ? 3120 : b.status === 'scheduled' ? 286 : b.status === 'draft' ? 0 : b.sent_count + b.failed_count;
  return {
    id: b.id,
    name: b.name,
    status: b.status,
    total,
    sent: b.sent_count,
    delivered: b.delivered_count,
    read: b.read_count,
    failed: b.failed_count,
    scheduledAt: b.scheduled_at,
    createdAt: b.created_at,
  };
};

// -------------------------------------------------------------- segments
const seg = (id, name, kind, system_key, description, last_count, filter = {}) => ({
  id,
  company_id: CO,
  name,
  filter,
  kind,
  system_key,
  description,
  enabled: true,
  stale: false,
  auto_tag: kind === 'system',
  tag: kind === 'system' ? `seg: ${name}` : null,
  last_count,
  refreshed_at: ago(2 * H),
  created_at: ago(90 * D),
  updated_at: ago(2 * H),
});

const SEGMENTS = [
  seg(1, 'VIP customers', 'system', 'vip', 'Top spenders of the store', 286, { netLtvMin: 42000 }),
  seg(2, 'Repeat buyers', 'system', 'repeat', 'Ordered two times or more', 1124, { ordersMin: 2 }),
  seg(3, 'Ordered last month', 'custom', null, null, 1240, { lastOrderWithinDays: 30 }),
  seg(4, 'At risk', 'system', 'at_risk', 'Used to order, quiet for a while', 412, { noOrderForDays: 60 }),
  seg(5, 'Lahore customers', 'custom', null, null, 903, { city: 'Lahore' }),
];

// --------------------------------------------------------------- content
const ASSIGNEES = [
  { id: 21, name: 'Zoya Rehman', role: 'graphic_designer' },
  { id: 22, name: 'Hamza Iqbal', role: 'videographer' },
  { id: 23, name: 'Mahnoor Sheikh', role: 'social_media_executive' },
  { id: 24, name: 'Bilal Yousaf', role: 'creative_executive' },
];

const COLLECTIONS = [
  { id: 1, kind: 'campaign', name: 'Eid collection', color: '#0ea5a3', description: 'Launch week for the Eid lawn', gdrive_folder_id: 'mockfolder-eid', launch_date: ahead(9 * D), status: 'active', created_by_user_id: 24 },
  { id: 2, kind: 'campaign', name: 'Winter shawls', color: '#ea580c', description: null, gdrive_folder_id: 'mockfolder-winter', launch_date: ahead(31 * D), status: 'active', created_by_user_id: 24 },
  { id: 3, kind: 'folder', name: 'Customer reviews', color: null, description: null, gdrive_folder_id: 'mockfolder-reviews', launch_date: null, status: 'active', created_by_user_id: 24 },
].map((c) => ({ company_id: CO, created_at: ago(25 * D), updated_at: ago(2 * D), ...c }));

const item = (id, title, status, o = {}) => ({
  id,
  company_id: CO,
  created_by_user_id: 24,
  title,
  caption: o.caption ?? null,
  media_type: o.media ?? null,
  planned_media_type: o.planned ?? o.media ?? null,
  platform: o.platform ?? 'instagram',
  drive_file_id: o.file ?? null,
  mime: o.media === 'video' ? 'video/mp4' : o.media === 'image' ? 'image/jpeg' : null,
  size_bytes: o.file ? 2480000 : null,
  status,
  review_feedback: o.feedback ?? null,
  reviewed_by_user_id: o.feedback ? 24 : null,
  reviewed_at: o.feedback ? ago(1 * D) : null,
  assignee_user_id: o.assignee ?? null,
  collection_id: o.collection ?? null,
  reference_drive_file_id: o.ref ?? null,
  reference_media_type: o.ref ? 'image' : null,
  scheduled_publish_at: o.goes ?? null,
  deadline: o.due ?? null,
  published_at: status === 'published' ? ago(4 * D) : null,
  created_at: ago((o.age ?? 6) * D),
  updated_at: ago(1 * D),
});

const CONTENT = [
  item(101, 'Eid lawn hero reel', 'in_review', { media: 'video', file: 'mock-file-101', collection: 1, assignee: 22, due: ahead(2 * D), goes: ahead(9 * D), ref: 'mock-ref-101', caption: 'Three looks, one morning. Eid at Meher Lane.' }),
  item(102, 'Eid price list carousel', 'needs_changes', { media: 'image', file: 'mock-file-102', collection: 1, assignee: 21, due: ahead(1 * D), feedback: "Prices on slide 3 are last year's. Please update." }),
  item(103, 'Behind the scenes: stitching unit', 'planned', { planned: 'video', collection: 1, assignee: 22, due: ago(1 * D), platform: 'tiktok' }),
  item(104, 'Eid countdown story', 'approved', { media: 'image', file: 'mock-file-104', collection: 1, assignee: 21, goes: ahead(5 * D) }),
  item(105, 'Model shoot: embroidered lawn', 'uploaded', { media: 'image', file: 'mock-file-105', collection: 1, assignee: 21, due: ahead(3 * D), ref: 'mock-ref-105' }),
  item(106, 'Shawl draping guide', 'planned', { planned: 'video', collection: 2, assignee: 22, due: ahead(18 * D), platform: 'instagram' }),
  item(107, 'Winter teaser poster', 'planned', { planned: 'image', collection: 2, assignee: 21, due: ahead(14 * D), platform: 'facebook' }),
  item(108, 'Customer review: Sana from Multan', 'published', { media: 'image', file: 'mock-file-108', collection: 3, assignee: 23, platform: 'instagram', age: 12 }),
  item(109, 'Packing day reel', 'in_review', { media: 'video', file: 'mock-file-109', assignee: 22, due: ago(2 * D), platform: 'tiktok' }),
  item(110, 'New arrivals: cotton kurtas', 'approved', { media: 'image', file: 'mock-file-110', assignee: 23, goes: ahead(1 * D), platform: 'facebook' }),
  item(111, 'Fabric care tips', 'rejected', { media: 'image', file: 'mock-file-111', assignee: 21, feedback: 'Off brand. Please use the shop colours.', platform: 'instagram' }),
  item(112, 'Founder note for Eid', 'published', { media: 'video', file: 'mock-file-112', assignee: 23, platform: 'facebook', age: 20 }),
];

const contentStats = () => {
  const byStatus = {};
  let overdue = 0;
  for (const it of CONTENT) {
    byStatus[it.status] = (byStatus[it.status] ?? 0) + 1;
    if (it.deadline && it.status !== 'published' && new Date(it.deadline).getTime() < now) overdue += 1;
  }
  return { total: CONTENT.length, byStatus, overdue };
};

// ----------------------------------------------------------------- posts
const ACCOUNTS = [
  { metaPageId: 1, platform: 'facebook', name: 'Meher Lane', pictureUrl: null },
  { metaPageId: 1, platform: 'instagram', name: 'meherlane.pk', pictureUrl: null },
];
const FB = { metaPageId: 1, platform: 'facebook' };
const IG = { metaPageId: 1, platform: 'instagram' };
const okRes = (t, id, at) => ({
  ...t,
  externalId: id,
  permalink: t.platform === 'instagram' ? `https://www.instagram.com/p/${id}/` : `https://www.facebook.com/${id}`,
  error: null,
  at,
});
const badRes = (t, error, at) => ({ ...t, externalId: null, permalink: null, error, at });

const POSTS = [
  { id: 61, contentItemId: null, caption: 'Eid collection drops Sunday, 11 am. Set a reminder.\n\n#MeherLane #EidCollection #Lawn', media: [], targets: [FB], status: 'scheduled', scheduledAt: ahead(2 * D), publishedAt: null, results: [], lastError: null, createdAt: ago(5 * H) },
  { id: 60, contentItemId: 110, caption: 'New arrivals: soft cotton kurtas in six colours. Rs 2,850 each.', media: [{ webPath: '/storage/media/7/2026/12/mock-kurtas.jpg', type: 'image', mime: 'image/jpeg' }], targets: [FB, IG], status: 'scheduled', scheduledAt: ahead(1 * D + 2 * H), publishedAt: null, results: [], lastError: null, createdAt: ago(1 * D) },
  { id: 59, contentItemId: null, caption: 'Packing 214 parcels today. Thank you, Karachi and Lahore.', media: [{ webPath: '/storage/media/7/2026/12/mock-packing.mp4', type: 'video', mime: 'video/mp4' }], targets: [IG], status: 'failed', scheduledAt: null, publishedAt: null, results: [badRes(IG, 'Instagram could not read the video. Use MP4 with H.264, under 100 MB.', ago(8 * H))], lastError: 'Instagram could not read the video. Use MP4 with H.264, under 100 MB.', createdAt: ago(9 * H) },
  { id: 58, contentItemId: 108, caption: "Sana from Multan wore our chikankari kurta to her cousin's mehndi. Thank you for the love.", media: [{ webPath: '/storage/media/7/2026/12/mock-review.jpg', type: 'image', mime: 'image/jpeg' }], targets: [FB, IG], status: 'partial', scheduledAt: null, publishedAt: ago(2 * D), results: [okRes(FB, '1029384756', ago(2 * D)), badRes(IG, 'The Instagram account needs to be connected again.', ago(2 * D))], lastError: 'The Instagram account needs to be connected again.', createdAt: ago(2 * D) },
  { id: 57, contentItemId: 112, caption: 'A short note from our founder before Eid.', media: [{ webPath: '/storage/media/7/2026/12/mock-founder.mp4', type: 'video', mime: 'video/mp4' }], targets: [FB], status: 'published', scheduledAt: null, publishedAt: ago(4 * D), results: [okRes(FB, '1029384712', ago(4 * D))], lastError: null, createdAt: ago(4 * D) },
  { id: 56, contentItemId: null, caption: 'Free delivery on orders above Rs 5,000 this week.', media: [{ webPath: '/storage/media/7/2026/12/mock-delivery.jpg', type: 'image', mime: 'image/jpeg' }], targets: [FB, IG], status: 'published', scheduledAt: null, publishedAt: ago(7 * D), results: [okRes(FB, '1029384601', ago(7 * D)), okRes(IG, 'DMockA7xQ', ago(7 * D))], lastError: null, createdAt: ago(7 * D) },
  { id: 55, contentItemId: null, caption: 'Old poster, not needed.', media: [], targets: [FB], status: 'cancelled', scheduledAt: ago(10 * D), publishedAt: null, results: [], lastError: null, createdAt: ago(12 * D) },
];

const isPosted = (p) => p.status === 'published' || p.status === 'partial';
const isFailed = (p) => p.status === 'failed' || p.status === 'partial';
const postsFor = (tab) => {
  const rows =
    tab === 'scheduled' ? POSTS.filter((p) => p.status === 'scheduled')
    : tab === 'published' ? POSTS.filter(isPosted)
    : tab === 'failed' ? POSTS.filter(isFailed)
    : POSTS;
  return {
    rows,
    total: rows.length,
    page: 1,
    counts: {
      scheduled: POSTS.filter((p) => p.status === 'scheduled').length,
      published: POSTS.filter(isPosted).length,
      failed: POSTS.filter(isFailed).length,
    },
  };
};

// -------------------------------------------------------------------- PR
const CAMPAIGNS = [
  { id: 1, name: 'Eid creators 2026', slug: 'eid-creators', intro: 'We send you one Eid outfit. You post two or three videos wearing it.', terms: 'Post within 10 days of delivery. Tag @meherlane.pk.', public_token: 'mocktokeneid001', active: true, _count: { submissions: 38 }, allowed_countries: ['PK'], strict_location: false, min_followers: 5000, max_submissions: 60, closes_at: ahead(12 * D), assign_user_id: 31 },
  { id: 2, name: 'Winter shawl seeding', slug: 'winter-shawls', intro: 'A shawl of your choice for an honest styling video.', terms: null, public_token: 'mocktokenwin002', active: true, _count: { submissions: 9 }, allowed_countries: ['PK', 'AE'], strict_location: true, min_followers: null, max_submissions: null, closes_at: null, assign_user_id: null },
  { id: 3, name: 'Summer lawn 2026', slug: 'summer-lawn', intro: null, terms: null, public_token: 'mocktokensum003', active: false, _count: { submissions: 71 }, allowed_countries: [], strict_location: false, min_followers: 2000, max_submissions: 80, closes_at: ago(120 * D), assign_user_id: null },
].map((c) => ({ company_id: CO, created_at: ago(40 * D), updated_at: ago(3 * D), company_public_slug: 'meher-lane', ...c }));

const camp = (id) => {
  const c = CAMPAIGNS.find((x) => x.id === id) ?? CAMPAIGNS[0];
  return { id: c.id, name: c.name };
};

const video = (id, submission_id, influencer_id, platform, status, days) => ({
  id,
  company_id: CO,
  submission_id,
  influencer_id,
  url: platform === 'tiktok' ? `https://www.tiktok.com/@mock/video/70000${id}` : `https://www.instagram.com/reel/Mock${id}/`,
  platform,
  status,
  notes: null,
  posted_at: ago(days * D),
  created_at: ago(days * D),
});

const sub = (id, name, status, o = {}) => {
  const waiting = status === 'unverified';
  const checked = !waiting && o.verified !== false;
  const age = (o.age ?? 2) * D;
  return {
    id,
    company_id: CO,
    campaign_id: o.campaign ?? 1,
    influencer_id: 500 + id,
    influencer_name: name,
    phone: o.phone ?? null,
    email: o.email ?? null,
    city: o.city ?? null,
    address: o.address ?? null,
    instagram: o.ig ?? null,
    tiktok: o.tt ?? null,
    follower_count: o.followers ?? null,
    product_wishlist: o.wish ?? null,
    form_data: o.form ?? null,
    status,
    decided_by_user_id: status === 'new' || waiting ? null : 31,
    decided_at: status === 'new' || waiting ? null : ago(Math.max(age - D, H)),
    shopify_order_gid: o.order ? `gid://shopify/Order/88000${id}` : null,
    order_name: o.order ?? null,
    outcome: o.videos && o.videos.length ? 'posted' : status === 'sent' ? 'pending' : null,
    post_url: null,
    posted_at: null,
    created_at: ago(age),
    campaign: camp(o.campaign ?? 1),
    videos: o.videos ?? [],
    verified_at: checked ? ago(Math.max(age - H, 10 * 60e3)) : null,
    verified_phone: checked ? (o.verifiedPhone ?? o.phone ?? null) : null,
    phone_country: 'PK',
    ip_country: null,
    flags: o.flags ?? [],
    conversation_id: o.chat ?? null,
    influencer: { id: 500 + id, status: 'active', packages_count: o.earlier ?? 0 },
  };
};

const SUBMISSIONS = [
  sub(901, 'Areeba Nadeem', 'new', {
    phone: '923014417720', city: 'Lahore', ig: 'https://www.instagram.com/areeba.styles/', tt: '@areebastyles', followers: 48200, chat: 7001, age: 0.2,
    wish: 'Embroidered lawn 3 piece in sage, size M', address: 'House 14, Street 6, Johar Town, Lahore',
    form: { category: 'Fashion', videoTypes: ['Reels', 'Try-on hauls'], about: 'Modest fashion creator from Lahore. I post three reels a week.', whyCollaborate: 'I already buy from Meher Lane and my audience asks where my suits are from.', contentPlan: 'One unboxing reel, one styled look for Eid day, one story set.', videosCount: '3', followersText: '48.2K' },
  }),
  sub(902, 'Hira Baig', 'new', {
    phone: '923334410981', verifiedPhone: '923214456610', city: 'Karachi', ig: '@hirabaig.diaries', followers: 3900, chat: 7002, age: 0.6, flags: ['phone_changed', 'low_followers'],
    form: { category: 'Lifestyle', videoTypes: ['Reels'], about: 'Lifestyle and home content.', whyCollaborate: 'Love your prints.', contentPlan: 'Two reels.', videosCount: '2', followersText: '3.9K' },
  }),
  sub(903, 'Komal Raza', 'approved', {
    phone: '923004471203', city: 'Islamabad', ig: '@komal.wears', tt: '@komalwears', followers: 112000, chat: 7003, earlier: 1, age: 3,
    wish: 'Chikankari kurta, white, size S', address: 'Flat 3B, Block 9, G-11/3, Islamabad',
    form: { category: 'Fashion', videoTypes: ['Reels', 'TikTok'], about: 'Full-time creator.', contentPlan: 'Three videos across Instagram and TikTok.', videosCount: '3', followersText: '112K' },
  }),
  sub(904, 'Sadia Mirza', 'sent', {
    phone: '923124489915', city: 'Faisalabad', ig: '@sadiamirza.official', followers: 67400, chat: 7004, order: '#ML-6182', age: 9,
    form: { category: 'Beauty', videosCount: '3', followersText: '67.4K' },
    videos: [video(1, 904, 1404, 'instagram', 'approved', 2), video(2, 904, 1404, 'tiktok', 'posted', 1)],
  }),
  sub(905, 'Noor ul Ain', 'sent', {
    phone: '923454402277', city: 'Multan', tt: '@noorulain.vlogs', followers: 23800, order: '#ML-6140', age: 16, earlier: 2, flags: ['repeat_no_show'],
    form: { category: 'Vlogs', videosCount: '2', followersText: '23.8K' },
  }),
  sub(906, 'Maham Tariq', 'unverified', {
    phone: '923214409934', city: 'Rawalpindi', ig: '@maham.tq', followers: 15600, age: 0.4,
    form: { category: 'Fashion', videosCount: '2', followersText: '15.6K' },
  }),
  sub(907, 'Fiza Anwar', 'declined', {
    phone: '971504410228', city: 'Dubai', ig: '@fiza.in.dxb', followers: 8100, campaign: 2, age: 5, flags: ['location_outside'],
    form: { category: 'Travel', videosCount: '2', followersText: '8.1K' },
  }),
  sub(908, 'Rabia Saleem', 'approved', {
    phone: '923004455612', city: 'Lahore', ig: '@rabia.saleem.pk', followers: 31200, campaign: 2, age: 4, verified: false,
    form: { category: 'Fashion', videosCount: '2', followersText: '31.2K' },
  }),
];

const prOrder = (submissionId, o) => {
  const s = SUBMISSIONS.find((x) => x.id === submissionId) ?? null;
  return {
    submissionId,
    influencerId: s ? s.influencer_id : 500 + submissionId,
    influencerName: s ? s.influencer_name : o.name,
    campaign: camp(o.campaign ?? 1),
    videosDelivered: o.delivered ?? 0,
    videosPromised: o.promised ?? null,
    sentAt: ago(o.days * D),
    orderGid: `gid://shopify/Order/88000${submissionId}`,
    orderName: o.orderName,
    financialStatus: 'paid',
    fulfillmentStatus: o.shipmentId ? 'fulfilled' : null,
    shipmentId: o.shipmentId ?? null,
    shipmentStatus: o.status ?? null,
    courierType: o.courier ?? null,
    trackingNumber: o.tracking ?? null,
    trackingUrl: null,
    total: 0,
    outstanding: 0,
    currency: 'PKR',
    createdAt: ago(o.days * D),
    itemsSummary: o.items ?? null,
    cancelled: false,
    archived: false,
  };
};

const PR_ORDERS = [
  prOrder(904, { orderName: '#ML-6182', days: 8, delivered: 2, promised: 3, shipmentId: 3301, status: 'delivered', courier: 'leopards', tracking: 'LE7754410982', items: '1 x Embroidered lawn 3 piece' }),
  prOrder(905, { orderName: '#ML-6140', days: 15, delivered: 0, promised: 2, shipmentId: 3288, status: 'returned', courier: 'postex', tracking: 'PX22044179003', items: '1 x Chikankari kurta' }),
  prOrder(911, { name: 'Laiba Farooq', orderName: '#ML-6201', days: 2, delivered: 0, promised: 3, shipmentId: 3340, status: 'in_transit', courier: 'trax', tracking: 'TX8804417201', items: '1 x Khaddar shawl' }),
  prOrder(912, { name: 'Zainab Qureshi', orderName: '#ML-6207', days: 1, delivered: 0, promised: 2, shipmentId: 3346, status: 'booked', courier: 'leopards', tracking: 'LE7754411340', items: '1 x Cotton kurta', campaign: 2 }),
  prOrder(913, { name: 'Iqra Hameed', orderName: '#ML-6088', days: 26, delivered: 3, promised: 3, shipmentId: 3192, status: 'delivered', courier: 'tcs', tracking: 'TC7790044120', items: '1 x Embroidered lawn 3 piece' }),
  prOrder(914, { name: 'Anum Shahid', orderName: '#ML-6210', days: 0.5, delivered: 0, promised: null, items: '1 x Printed lawn 2 piece', campaign: 2 }),
];

const PR_CHATS = [
  { conversationId: 7001, submissionId: 901, influencerName: 'Areeba Nadeem', instagram: '@areeba.styles', phone: '923014417720', status: 'new', campaign: camp(1), lastMessage: 'Sent the code. Can I pick the sage colour?', lastMessageAt: ago(25 * 60e3), unread: 2, windowOpen: true, assignedTo: { id: 31, name: 'Sehrish Malik' } },
  { conversationId: 7003, submissionId: 903, influencerName: 'Komal Raza', instagram: '@komal.wears', phone: '923004471203', status: 'approved', campaign: camp(1), lastMessage: 'Size S please. Address is the same as last time.', lastMessageAt: ago(5 * H), unread: 0, windowOpen: true, assignedTo: { id: 31, name: 'Sehrish Malik' } },
  { conversationId: 7004, submissionId: 904, influencerName: 'Sadia Mirza', instagram: '@sadiamirza.official', phone: '923124489915', status: 'sent', campaign: camp(1), lastMessage: 'Second video is up. Third one on Friday.', lastMessageAt: ago(1 * D), unread: 1, windowOpen: true, assignedTo: { id: 31, name: 'Sehrish Malik' } },
  { conversationId: 7002, submissionId: 902, influencerName: 'Hira Baig', instagram: '@hirabaig.diaries', phone: '923214456610', status: 'new', campaign: camp(1), lastMessage: 'PR-K7M2Q', lastMessageAt: ago(2 * D), unread: 0, windowOpen: false, assignedTo: null },
];

const PR_TEAM = [
  { id: 31, name: 'Sehrish Malik', role: 'pr_manager' },
  { id: 23, name: 'Mahnoor Sheikh', role: 'social_media_executive' },
  { id: 24, name: 'Bilal Yousaf', role: 'creative_executive' },
];

// -------------------------------------------------------------- comments
const cm = (id, platform, source, author, text, o = {}) => ({
  id,
  platform,
  source,
  ad_id: source === 'ad' ? `2385${id}00417` : null,
  ad_name: o.on ?? null,
  post_id: o.post ?? null,
  author_name: author,
  text,
  status: o.hidden ? 'hidden' : 'visible',
  parent_external_id: o.thread ? `parent-${id}` : null,
  commented_at: ago(o.mins * 60e3),
  reply_text: o.reply ?? null,
  replied_at: o.reply ? ago((o.mins - 20) * 60e3) : null,
});

const COMMENTS = [
  cm(1, 'instagram', 'ad', 'Ayesha Tanveer', 'Price of the green suit please? And do you deliver to Sialkot?', { mins: 12, on: 'Eid lawn, carousel 2' }),
  cm(2, 'facebook', 'organic', 'Rukhsana Javed', 'I ordered on Monday and still no call. Order number ML-6174.', { mins: 48, on: 'New arrivals: cotton kurtas' }),
  cm(3, 'tiktok', 'ad', 'Mehwish Aslam', 'Is the dupatta chiffon or lawn?', { mins: 95, on: 'Eid creators, try-on video' }),
  cm(4, 'youtube', 'organic', 'Samina Ghaffar', 'Lovely stitching. Do you take custom sizes?', { mins: 180, on: 'How we stitch a 3 piece suit', post: 'mockYtVid01' }),
  cm(5, 'instagram', 'organic', 'Dua Farhan', 'Received mine today, the fabric is so soft.', { mins: 300, on: 'Customer review: Sana from Multan', reply: 'So happy to hear that, Dua. Enjoy your suit.' }),
  cm(6, 'facebook', 'ad', 'Nimra Abbasi', 'Fake page, do not order from here.', { mins: 420, on: 'Free delivery week', hidden: true }),
  cm(7, 'instagram', 'ad', 'Tooba Rashid', 'Size chart?', { mins: 510, on: 'Eid lawn, carousel 2', thread: true, reply: 'Sent you the size chart in a private message.' }),
  cm(8, 'tiktok', 'organic', 'Laraib Younas', 'Cash on delivery available in Quetta?', { mins: 640, on: 'Packing day' }),
];

const commentsFor = (sp) => {
  const status = sp.get('status') ?? 'all';
  const platform = sp.get('platform') ?? 'all';
  const q = (sp.get('q') ?? '').toLowerCase();
  let rows = COMMENTS;
  if (platform !== 'all') rows = rows.filter((c) => c.platform === platform);
  if (status === 'unreplied') rows = rows.filter((c) => !c.reply_text && c.status === 'visible');
  else if (status === 'visible' || status === 'hidden') rows = rows.filter((c) => c.status === status);
  if (q) rows = rows.filter((c) => `${c.text} ${c.author_name} ${c.ad_name ?? ''}`.toLowerCase().includes(q));
  const waiting = COMMENTS.filter((c) => !c.reply_text && c.status === 'visible');
  const unrepliedByPlatform = {};
  for (const c of waiting) unrepliedByPlatform[c.platform] = (unrepliedByPlatform[c.platform] ?? 0) + 1;
  return {
    rows,
    total: rows.length,
    page: 1,
    limit: 30,
    unreplied: waiting.length,
    unrepliedByPlatform,
    hasAccounts: true,
    hasTikTok: true,
    hasYoutube: true,
    hasFacebook: true,
    hasInstagram: true,
  };
};

// creators kept from the asks (one per submission), plus who is VIP / blocked
const INFLUENCERS = SUBMISSIONS.map((x, i) => ({
  id: x.influencer_id,
  company_id: CO,
  name: x.influencer_name,
  phone: x.phone,
  email: x.email,
  city: x.city,
  address: x.address,
  instagram: x.instagram,
  tiktok: x.tiktok,
  other_social: null,
  follower_count: x.follower_count,
  niche: x.form_data?.category ?? null,
  status: i === 2 ? 'vip' : i === 4 ? 'blacklisted' : 'active',
  notes: i === 4 ? 'Did not post for two parcels.' : null,
  tags: [],
  packages_count: (x.influencer?.packages_count ?? 0) + (x.status === 'sent' ? 1 : 0),
  last_package_at: x.status === 'sent' ? x.decided_at : null,
  created_at: x.created_at,
  updated_at: x.created_at,
}));

// ---------------------------------------------------------------- router
export default function marketingMock(u, ctx) {
  const method = (ctx && ctx.method ? String(ctx.method) : 'GET').toUpperCase();
  const path = u.pathname.replace(/^\/api(?=\/)/, '').replace(/\/+$/, '');
  const sp = u.searchParams;
  let m;

  // The audience count of the builder is a POST; mocked so the count shows.
  if (method === 'POST' && path === '/broadcasts/preview-audience') {
    return {
      count: 1240,
      sample: [
        { id: 11, name: 'Ayesha Tanveer', phone: '923014410233' },
        { id: 12, name: 'Sana Rafiq', phone: '923334417765' },
        { id: 13, name: 'Hina Altaf', phone: '923214409128' },
      ],
    };
  }
  // Content board dialogs and the post dialog: the writes they make. The
  // runner does not pass the request body, so each answers with a plain
  // made-up result of the right shape; nothing is kept between requests.
  if (method === 'POST' && path === '/content/collections') {
    return { id: 9, company_id: CO, kind: 'campaign', name: 'Summer lawn', color: '#7c3aed', description: null, gdrive_folder_id: 'mockfolder-new', launch_date: null, status: 'active', created_by_user_id: 24, created_at: ago(0), updated_at: ago(0) };
  }
  if (method === 'PATCH' && (m = /^\/content\/collections\/(\d+)$/.exec(path))) {
    const c = COLLECTIONS.find((x) => x.id === Number(m[1]));
    return c ? { ...c, updated_at: ago(0) } : undefined;
  }
  if (method === 'POST' && path === '/content/plan/bulk') {
    const made = item(190, 'Planned piece', 'planned', { planned: 'video', collection: 1 });
    return { ok: true, count: 1, items: [made] };
  }
  if (method === 'POST' && path === '/content/plan') return item(191, 'Planned piece', 'planned', { planned: 'image' });
  if (method === 'POST' && path === '/content/upload') {
    return item(192, 'Uploaded piece', 'uploaded', { media: 'image' });
  }
  if (method === 'POST' && (m = /^\/content\/(\d+)\/reference$/.exec(path))) {
    return CONTENT.find((x) => x.id === Number(m[1])) ?? item(Number(m[1]), 'Planned piece', 'planned');
  }
  if (method === 'POST' && path === '/social-posts/media') {
    return { webPath: '/storage/media/7/2026/12/mock-upload.jpg', type: 'image', mime: 'image/jpeg', url: '/storage/media/7/2026/12/mock-upload.jpg' };
  }
  if (
    (method === 'POST' && (path === '/social-posts' || /^\/social-posts\/from-content\/\d+$/.test(path))) ||
    (method === 'PATCH' && /^\/social-posts\/\d+$/.test(path))
  ) {
    return { id: 70, contentItemId: null, caption: 'New arrivals at Meher Lane.', media: [], targets: [FB, IG], status: 'scheduled', scheduledAt: ahead(1 * D), publishedAt: null, results: [], lastError: null, createdAt: ago(0) };
  }
  if (method !== 'GET') return undefined;

  // broadcasts
  if (path === '/broadcasts') {
    const status = sp.get('status');
    const q = (sp.get('search') ?? '').toLowerCase();
    if (Number(sp.get('page') ?? 1) > 1) return [];
    return BROADCASTS.filter((b) => (!status || b.status === status) && (!q || b.name.toLowerCase().includes(q)));
  }
  if ((m = /^\/broadcasts\/(\d+)\/analytics$/.exec(path))) {
    return analyticsOf(BROADCASTS.find((x) => x.id === Number(m[1])) ?? BROADCASTS[3]);
  }
  if ((m = /^\/broadcasts\/(\d+)$/.exec(path))) {
    return BROADCASTS.find((x) => x.id === Number(m[1])) ?? BROADCASTS[0];
  }

  // templates
  if (path === '/templates') {
    const status = sp.get('status');
    const category = sp.get('category');
    return TEMPLATES.filter((t) => (!status || t.status === status) && (!category || t.category === category));
  }

  // segments (audience step)
  if (path === '/contacts/segments') return SEGMENTS;

  // content
  if (path === '/content') {
    const status = sp.get('status');
    return CONTENT.filter((it) => !status || status === 'all' || it.status === status);
  }
  if (path === '/content/stats') return contentStats();
  if (path === '/content/collections') {
    const kind = sp.get('kind');
    return COLLECTIONS.filter((c) => !kind || c.kind === kind);
  }
  if (path === '/content/assignees') return ASSIGNEES;
  if (path === '/content/drive/status') {
    return { connected: true, email: 'studio@meherlane.example', connectedAt: ago(60 * D) };
  }

  if (path === '/content/calendar') {
    const from = new Date(sp.get('from') ?? 0).getTime();
    const to = new Date(sp.get('to') ?? 8.64e15).getTime();
    return CONTENT.filter((it) => {
      if (!it.scheduled_publish_at) return false;
      const t = new Date(it.scheduled_publish_at).getTime();
      return t >= from && t <= to;
    });
  }
  if ((m = /^\/content\/(\d+)\/events$/.exec(path))) {
    const it = CONTENT.find((x) => x.id === Number(m[1])) ?? CONTENT[0];
    const ev = (id, type, actor, hours, detail = null) => ({
      id, content_item_id: it.id, actor_user_id: 24, actor_name: actor, type, detail, created_at: ago(hours * H),
    });
    const out = [ev(1, 'planned', 'Bilal Yousaf', 150), ev(2, 'assigned', 'Bilal Yousaf', 149)];
    if (it.reference_drive_file_id) out.push(ev(3, 'reference', 'Bilal Yousaf', 148));
    if (it.drive_file_id) out.push(ev(4, 'uploaded', 'Hamza Iqbal', 60));
    if (it.review_feedback) out.push(ev(5, it.status === 'rejected' ? 'rejected' : 'needs_changes', 'Meher Aslam', 24, it.review_feedback));
    if (it.status === 'approved' || it.status === 'published') out.push(ev(6, 'approved', 'Meher Aslam', 20));
    if (it.status === 'published') out.push(ev(7, 'published', 'Mahnoor Sheikh', 10));
    return out.reverse();
  }
  if ((m = /^\/content\/(\d+)$/.exec(path))) {
    return CONTENT.find((x) => x.id === Number(m[1])) ?? CONTENT[0];
  }

  // posts
  if (path === '/social-posts/accounts') return { accounts: ACCOUNTS };
  if (path === '/social-posts') return postsFor(sp.get('tab') ?? 'all');

  // creators (PR)
  if (path === '/pr/submissions') {
    const status = sp.get('status');
    const q = (sp.get('q') ?? '').toLowerCase();
    const campaignId = sp.get('campaignId');
    const flag = sp.get('flag');
    // Like the server: the default list leaves out asks still waiting for WhatsApp.
    let rows = status ? SUBMISSIONS.filter((s) => s.status === status) : SUBMISSIONS.filter((s) => s.status !== 'unverified');
    if (campaignId) rows = rows.filter((s) => s.campaign_id === Number(campaignId));
    if (flag === 'verified') rows = rows.filter((s) => s.verified_at);
    else if (flag === 'flagged') rows = rows.filter((s) => s.flags.length > 0);
    else if (flag) rows = rows.filter((s) => s.flags.includes(flag));
    if (q) rows = rows.filter((s) => `${s.influencer_name} ${s.phone ?? ''} ${s.instagram ?? ''} ${s.city ?? ''}`.toLowerCase().includes(q));
    return { rows, total: rows.length, page: Number(sp.get('page') ?? 1), limit: Number(sp.get('limit') ?? 30) };
  }
  if (path === '/pr/orders') return PR_ORDERS;
  if (path === '/pr/campaigns') return CAMPAIGNS;
  if (path === '/pr/chats') return PR_CHATS;
  if (path === '/pr/team') return PR_TEAM;
  if (path === '/pr/influencers') {
    const status = sp.get('status');
    const q = (sp.get('q') ?? '').toLowerCase();
    return INFLUENCERS.filter(
      (i) => (!status || i.status === status) && (!q || `${i.name} ${i.instagram ?? ''} ${i.phone ?? ''}`.toLowerCase().includes(q)),
    );
  }
  if ((m = /^\/pr\/influencers\/(\d+)$/.exec(path))) {
    const profile = INFLUENCERS.find((i) => i.id === Number(m[1])) ?? INFLUENCERS[0];
    return { profile, submissions: SUBMISSIONS.filter((x) => x.influencer_id === profile.id) };
  }

  // comments
  if (path === '/social-comments') return commentsFor(sp);

  return undefined;
}
