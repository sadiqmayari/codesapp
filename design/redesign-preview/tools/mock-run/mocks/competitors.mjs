// Mock API data for the new-design Competitors screens (/competitors/**).
// Invented shop "Meher Lane" and invented competitor stores. Returns the DATA
// part of the envelope, or undefined for a path this file does not handle.
// Note: mocks/ads.mjs also answers GET /competitors (same three stores, same ids)
// and is loaded first; everything under /competitors/... is answered here.

const now = Date.now();
const ago = (h) => new Date(now - h * 3600e3).toISOString();
const dayStr = (d) => new Date(now - d * 86400e3).toISOString().slice(0, 10);
const CUR = 'PKR';

/* A flat picture so cards have something to show without the network. */
const pic = (label, bg = '#d9e2e7', fg = '#56657a') =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480"><rect width="480" height="480" fill="${bg}"/><circle cx="240" cy="200" r="86" fill="${fg}" opacity=".25"/><rect x="120" y="318" width="240" height="18" rx="9" fill="${fg}" opacity=".35"/><text x="240" y="392" font-family="Arial" font-size="26" font-weight="700" text-anchor="middle" fill="${fg}">${label}</text></svg>`,
  );

const SETTINGS = {
  storeEveryHours: 6,
  ads: true,
  social: true,
  discovery: true,
  keywords: ['lawn 3 piece', 'eid collection', 'unstitched lawn'],
  alerts: { new_product: true, price_drop: true, sale_start: true, sold_out: false, hot_product: true, new_ad: true, proven_ad: true, offer: false },
  market: true,
};

const social = (name, followers, posts7d, withTikTok) => ({
  instagram: {
    followers, posts: 640, avgEngagement: Math.round(followers * 0.011), engagementRate: 1.1, posts7d, name, likesTotal: null, source: 'meta',
    best: [
      { at: ago(30), likes: Math.round(followers * 0.03), comments: 212, views: null, url: 'https://instagram.example/p/1', caption: 'Eid edit is here — the sage 3-piece everyone asked for' },
      { at: ago(80), likes: Math.round(followers * 0.021), comments: 96, views: null, url: 'https://instagram.example/p/2', caption: 'Behind the print: block by block' },
      { at: ago(130), likes: Math.round(followers * 0.016), comments: 71, views: null, url: null, caption: 'Restocked: chikankari kurta set' },
    ],
  },
  ...(withTikTok
    ? { tiktok: { followers: Math.round(followers * 0.42), posts: 188, avgEngagement: 2_340, engagementRate: 3.1, posts7d: 6, name: name.toLowerCase().replace(/\s+/g, ''), likesTotal: 1_240_000, source: 'scrapecreators', best: [{ at: ago(40), likes: 18_400, comments: 310, views: 402_000, url: 'https://tiktok.example/v/1', caption: 'Unboxing the Eid box' }] } }
    : {}),
});

const comp = (id, name, domain, o) => ({
  id, name, logo: null, source: o.source ?? 'manual', active: true, website: `https://${domain}`, shopifyDomain: domain, fbPage: o.fb ?? null,
  igHandle: o.ig ?? null, tiktokHandle: o.tt ?? null, notes: null, error: o.error ?? null, checkedAt: ago(o.read ?? 2),
  store: { platform: 'shopify', products: o.products, live: Math.round(o.products * 0.9), onSale: o.onSale, avgDiscount: o.avgDiscount, medianPrice: o.median, minPrice: 1_250, maxPrice: 18_500, new7d: o.new7d, complete: true },
  ads: { live: o.adsLive, proven: o.proven, scaling: o.scaling, testing: o.adsLive - o.proven - o.scaling, avgDays: o.avgDays, spendBand: o.band, creatives: o.adsLive + 6 },
  offers: { freeDelivery: o.free, cod: true, maxPercentOff: o.maxOff, bundle: o.bundle, announcements: o.ann },
  social: social(name, o.followers, o.posts7d, !!o.tt),
  hotProducts: o.hot, changes7d: o.changes, lastChangeAt: ago(o.lastChange * 24),
});

const LIST = [
  comp(1, 'Zarqa Studio', 'zarqastudio.example', { fb: 'zarqastudio', ig: 'zarqastudio', tt: 'zarqastudio', products: 418, onSale: 96, avgDiscount: 22, median: 4_990, new7d: 14, adsLive: 31, proven: 9, scaling: 5, avgDays: 26, band: 'high', free: true, maxOff: 40, bundle: true, ann: ['Eid sale: up to 40% off', 'Free delivery over Rs 3,000'], followers: 184_000, posts7d: 9, hot: 12, changes: 23, lastChange: 0 }),
  comp(2, 'Sahar Prints', 'saharprints.example', { fb: 'saharprints', ig: 'saharprints', products: 236, onSale: 18, avgDiscount: 12, median: 3_850, new7d: 6, adsLive: 14, proven: 4, scaling: 2, avgDays: 19, band: 'mid', free: false, maxOff: 15, bundle: false, ann: ['New lawn volume 2 is live'], followers: 72_400, posts7d: 5, hot: 6, changes: 9, lastChange: 1 }),
  comp(3, 'Gul Bano', 'gulbano.example', { ig: 'gulbano.pk', products: 152, onSale: 0, avgDiscount: 0, median: 6_400, new7d: 2, adsLive: 6, proven: 1, scaling: 0, avgDays: 11, band: 'low', free: true, maxOff: null, bundle: false, ann: [], followers: 28_900, posts7d: 3, hot: 2, changes: 3, lastChange: 4, read: 31, error: 'Their store answered slowly — only part of it was read', source: 'discovery' }),
];
const nameOf = (id) => LIST.find((c) => c.id === id)?.name ?? 'Competitor';

const ev = (id, competitorId, kind, title, hoursAgo, alert, data = null) => ({ id, competitorId, competitor: nameOf(competitorId), kind, title, data, alert, at: ago(hoursAgo), productId: null, adId: null });
const FEED = [
  ev(501, 1, 'sale_start', 'Sale started on 96 products, up to 40% off', 3, true, { samples: ['Sage 3-piece lawn', 'Chikankari kurta set', 'Organza dupatta'] }),
  ev(502, 1, 'new_ad', '5 new ads, all on the Eid sale', 5, true),
  ev(503, 2, 'new_product', '6 new products: Lawn volume 2', 26, true, { samples: ['Printed 3-piece — Indigo', 'Printed 3-piece — Rust'] }),
  ev(504, 2, 'price_drop', 'Printed 3-piece now Rs 3,850 (was Rs 4,250)', 50, true),
  ev(505, 1, 'hot_product', 'Sage 3-piece lawn started selling fast', 60, true),
  ev(506, 1, 'sold_out', 'Chikankari kurta set sold out', 74, false),
  ev(507, 1, 'proven_ad', 'An ad passed 30 days: "Open the parcel before you pay"', 90, true),
  ev(508, 3, 'offer', 'New banner: free delivery on all orders', 98, false),
  ev(509, 2, 'restock', 'Block-print scarf is back in stock', 120, false),
  ev(510, 3, 'tech', 'Started using a reviews app', 150, false),
  ev(511, 2, 'price_rise', 'Cotton trousers now Rs 1,690 (was Rs 1,490)', 170, false),
  ev(512, 1, 'removed', '4 products removed from the store', 190, false),
];

function overview() {
  return {
    settings: SETTINGS,
    currency: CUR,
    adLibrary: true,
    budget: { period: dayStr(0).slice(0, 7), spentMicros: 6_200_000, capCents: 12_000 },
    summary: {
      at: ago(26),
      summary: 'Zarqa Studio started its Eid sale four days early and is pushing five ads hard. Sahar Prints launched a second lawn volume at prices 14% under yours.',
      moves: [
        { title: 'Show your "open parcel before you pay" promise in ads', why: 'No rival offers it and returns are their top complaint.' },
        { title: 'Hold your price on the Noor print', why: 'It still sells fast at full price while Zarqa discounts a similar print.' },
      ],
      changes: 35,
    },
    competitors: LIST,
    feed: FEED,
  };
}

/* ---------------------------------------------------------------- products */
const PRODUCTS = [
  ['Sage 3-piece lawn', 'Lawn', 4_990, 6_250, 'hot', 22, 31, 'stock', 64],
  ['Chikankari kurta set', 'Kurtas', 5_800, null, 'hot', 14, 24, 'activity', null],
  ['Printed 3-piece — Indigo', 'Lawn', 3_850, 4_250, 'rising', 8, 15, 'activity', null],
  ['Organza dupatta — Rose', 'Dupattas', 1_950, null, 'rising', 6, 12, 'stock', 118],
  ['Eid box: suit + khussa', 'Bundles', 8_900, 10_400, 'new', 0, 0, 'activity', null],
  ['Velvet shawl — Maroon', 'Shawls', 7_400, null, 'steady', 2, 5, 'activity', null],
  ['Cotton trousers — Black', 'Trousers', 1_690, null, 'steady', 3, 6, 'stock', 240],
  ['Block-print scarf', 'Dupattas', 1_250, null, 'slow', 1, 2, 'activity', null],
  ['Linen co-ord — Sand', 'Co-ords', 6_200, 7_750, 'dead', 0, 0, 'activity', null],
  ['Khaddar 2-piece — Olive', 'Winter', 4_400, null, 'unknown', 0, 0, 'activity', null],
  ['Jacquard 3-piece — Teal', 'Lawn', 5_600, null, 'steady', 2, 4, 'activity', null],
  ['Silk scrunchie set', 'Accessories', 650, null, 'dead', 0, 0, 'activity', null],
];
const SHADES = ['#d9e2e7', '#e7ded2', '#dfe6d6', '#e6d9df', '#d6e1e8', '#e8e2d0'];
function products(cid) {
  const rows = PRODUCTS.map(([title, type, price, compareAt, momentum, estLow, estHigh, estBasis, inventory], i) => ({
    id: cid * 1000 + i + 1,
    handle: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    title, type, image: pic(type, SHADES[i % SHADES.length]), url: `https://${LIST[cid - 1]?.shopifyDomain ?? 'store.example'}/products/p${i + 1}`,
    price, maxPrice: i % 4 === 0 ? price + 600 : price, compareAt, discount: compareAt ? Math.round((1 - price / compareAt) * 100) : 0,
    variants: 4, available: momentum === 'dead' && i === 11 ? 0 : i === 1 ? 1 : 4, inventory,
    momentum, estLow, estHigh, estBasis, createdAt: ago(24 * (momentum === 'new' ? 3 : 40 + i * 17)), removedAt: null,
  }));
  rows.push({ ...rows[7], id: cid * 1000 + 90, title: 'Summer tote (old)', image: null, momentum: 'dead', removedAt: ago(24 * 6) });
  return rows;
}
function productHistory(pid) {
  const cid = Math.floor(pid / 1000) || 1;
  const p = products(cid).find((x) => x.id === pid) ?? products(cid)[0];
  const was = p.compareAt ?? Math.round(p.price * 1.12);
  const points = [];
  for (let d = 28; d >= 0; d -= 2) {
    const onSale = d < 9;
    points.push({ at: ago(d * 24 + 3), price: onSale ? p.price : was, compareAt: onSale ? was : null, available: d === 14 ? 0 : 4, inventory: p.inventory != null ? p.inventory + d * 4 : null, moved: d % 4 === 0 });
  }
  return { product: { id: p.id, title: p.title, image: p.image, momentum: p.momentum, estLow: p.estLow, estHigh: p.estHigh, estBasis: p.estBasis }, points };
}

/* --------------------------------------------------------------------- ads */
const AD_COPY = [
  ['Open the parcel before you pay. If it is not what you saw, hand it back to the rider.', 'Open parcel, then pay', 41, 4, 3, 86, 'proven', ['social_proof', 'cod']],
  ['Eid sale is live: up to 40% off the whole lawn collection. Ends Sunday night.', 'Eid sale — up to 40% off', 6, 5, 2, 61, 'scaling', ['discount', 'urgency']],
  ['3-piece lawn from Rs 3,850. Free delivery over Rs 3,000, all over Pakistan.', 'Lawn from Rs 3,850', 33, 2, 2, 74, 'proven', ['price', 'free_delivery']],
  ['New: Lawn volume 2. Twelve prints, stitched or unstitched.', 'Lawn volume 2', 3, 1, 1, 22, 'testing', ['new_arrival']],
  ['Our bestseller is back: the sage 3-piece. Last time it sold out in four days.', 'Back in stock', 18, 3, 2, 58, 'scaling', ['bestseller', 'urgency']],
  ['A gift she will wear: the Eid box with suit and khussa, wrapped and ready.', 'The Eid box', 9, 1, 1, 30, 'testing', ['gift', 'bundle']],
  ['Hand block-printed in Multan. See how one dupatta is made, start to finish.', 'Made by hand', 52, 1, 1, 71, 'proven', ['founder_story', 'quality']],
  ['Winter khaddar, last pieces. Was Rs 5,200.', 'Last pieces', 64, 1, 1, null, 'stopped', ['discount']],
];
const BREAKDOWN = (hook, angles) => ({
  hook, angles, format: 'single_image', offer: angles.includes('discount') ? 'Up to 40% off, ends Sunday' : null, language: 'English + Roman Urdu',
  why: 'It answers the biggest fear of a first-time buyer in one line and has kept running, which a losing ad never does.',
  idea: 'Say your own promise in your own words: show a customer opening a Meher Lane parcel at the door before paying.',
});
function adsFor(cid, withComp) {
  const c = LIST.find((x) => x.id === cid) ?? LIST[0];
  return AD_COPY.map(([body, title, days, copies, versions, strength, label, angles], i) => ({
    id: cid * 100 + i + 1, competitorId: cid, providerAdId: `mock-${cid}-${i + 1}`, body, title, cta: 'Shop now', link: `https://${c.shopifyDomain}`,
    images: [pic(title, SHADES[(i + cid) % SHADES.length])], videos: i % 3 === 1 ? ['https://video.example/ad.mp4'] : [], thumbs: [],
    startedAt: ago(days * 24), endedAt: label === 'stopped' ? ago(48) : null, firstSeen: ago(days * 24), active: label !== 'stopped',
    days, copies, versions, strength, label, tags: i < 3 || i === 6 ? BREAKDOWN(title, angles) : null, saved: i === 0 || i === 6,
    libraryUrl: `https://www.facebook.com/ads/library/?id=mock-${cid}-${i + 1}`,
    ...(withComp ? { competitor: { id: c.id, name: c.name, logo: null } } : {}),
  }));
}
function swipe(u) {
  const q = u.searchParams;
  const cid = Number(q.get('competitorId')) || 0;
  let rows = (cid ? [cid] : [1, 2]).flatMap((id) => adsFor(id, true).slice(0, cid ? 8 : id === 1 ? 8 : 5));
  if (q.get('saved') === '1') rows = rows.filter((a) => a.saved);
  if (q.get('active') === '1') rows = rows.filter((a) => a.active);
  if (q.get('label')) rows = rows.filter((a) => a.label === q.get('label'));
  if (q.get('angle')) rows = rows.filter((a) => a.tags?.angles.includes(q.get('angle')));
  const text = (q.get('q') || '').toLowerCase();
  if (text) rows = rows.filter((a) => `${a.body} ${a.title}`.toLowerCase().includes(text));
  const sort = q.get('sort') || 'strength';
  rows.sort((a, b) => (sort === 'days' ? b.days - a.days : sort === 'newest' ? a.days - b.days : (b.strength ?? 0) - (a.strength ?? 0)));
  const page = Number(q.get('page')) || 1;
  const pageSize = 8;
  return { rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize, angles: ['social_proof', 'discount', 'price', 'urgency', 'free_delivery', 'bestseller', 'founder_story', 'cod'] };
}

/* ----------------------------------------------------------------- profile */
function profile(id) {
  const c = LIST.find((x) => x.id === id);
  if (!c) return undefined;
  const history = [];
  for (let d = 59; d >= 0; d -= 1) {
    const sale = d < 5 ? c.store.onSale : Math.round(c.store.onSale * (0.2 + 0.1 * Math.sin(d / 6)));
    history.push({ day: dayStr(d), products: c.store.products - Math.round(d / 4), onSale: Math.max(0, sale), avgDiscount: c.store.avgDiscount, liveAds: Math.max(1, c.ads.live - Math.round(d / 5) + (d % 7 === 0 ? 2 : 0)), provenAds: Math.max(0, c.ads.proven - Math.round(d / 14)), igFollowers: c.social.instagram.followers - d * 120, ttFollowers: null });
  }
  return {
    competitor: {
      id: c.id, name: c.name, logo: null, website: c.website, shopify_domain: c.shopifyDomain, fb_page: c.fbPage, ig_handle: c.igHandle, tiktok_handle: c.tiktokHandle,
      notes: null, active: true, ci_error: c.error, ci_store_at: c.checkedAt, ci_ads_at: ago(9), ci_social_at: ago(11), ci_site_at: ago(7),
    },
    currency: CUR,
    latest: {
      store: c.store, offers: c.offers, social: c.social, ads: c.ads,
      tech: {
        theme: 'Dawn',
        tools: [
          { key: 'shopify', label: 'Shopify', group: 'platform' },
          { key: 'meta_pixel', label: 'Meta pixel', group: 'pixel' },
          { key: 'tiktok_pixel', label: 'TikTok pixel', group: 'pixel' },
          { key: 'ga4', label: 'Google Analytics 4', group: 'analytics' },
          { key: 'reviews', label: 'Product reviews app', group: 'reviews' },
          { key: 'cod_form', label: 'One-page COD form', group: 'cod' },
          { key: 'wa_chat', label: 'WhatsApp chat button', group: 'chat' },
        ],
      },
    },
    history,
    products: products(c.id),
    ads: adsFor(c.id, false),
    events: FEED.filter((e) => e.competitorId === c.id).map(({ competitor, ...e }) => e),
  };
}

/* ------------------------------------------------------------ head-to-head */
function headToHead(u) {
  const ids = (u.searchParams.get('ids') || '').split(',').map(Number).filter(Boolean);
  const comps = LIST.filter((c) => ids.includes(c.id)).slice(0, 3);
  const theirs = (map) => Object.fromEntries(Object.entries(map).filter(([id]) => ids.includes(Number(id))));
  const t = (title, price, pricePct, momentum, discount = 0) => ({ title, price, discount, momentum, pricePct, image: null, score: 0.7 });
  return {
    currency: CUR,
    own: { products: 64, medianPrice: 4_450, liveAds: 12, returnRate: 0.14 },
    competitors: comps.map((c) => ({ id: c.id, name: c.name, logo: null, store: c.store, ads: c.ads, offers: c.offers, social: c.social })),
    rows: [
      { ours: { key: 'gul-bahar', title: 'Gul Bahar 3-piece lawn suit', price: 4_450, units90: 412, returnRate: 0.11 }, theirs: theirs({ 1: t('Sage 3-piece lawn', 4_990, 12, 'hot', 20), 2: t('Printed 3-piece — Indigo', 3_850, -13, 'rising', 9) }) },
      { ours: { key: 'noor-kurta', title: 'Noor embroidered kurta', price: 3_200, units90: 286, returnRate: 0.19 }, theirs: theirs({ 1: t('Chikankari kurta set', 5_800, 81, 'hot'), 3: t('Embroidered kurta — Ivory', 3_400, 6, 'steady') }) },
      { ours: { key: 'zari-dupatta', title: 'Zari chiffon dupatta', price: 1_650, units90: 331, returnRate: 0.06 }, theirs: theirs({ 1: t('Organza dupatta — Rose', 1_950, 18, 'rising'), 2: t('Block-print scarf', 1_250, -24, 'slow') }) },
      { ours: { key: 'meher-shawl', title: 'Meher signature shawl', price: 5_400, units90: 148, returnRate: 0.09 }, theirs: theirs({ 1: t('Velvet shawl — Maroon', 7_400, 37, 'steady'), 3: t('Pashmina-feel shawl', 6_400, 19, 'unknown') }) },
    ],
    insights: [
      { tone: 'warn', text: 'Sahar Prints sells a printed 3-piece 13% cheaper than your Gul Bahar suit, and it is picking up.' },
      { tone: 'warn', text: 'Your Noor kurta comes back 19% of the time while two competitors sell the same kind of kurta.' },
      { tone: 'good', text: 'Your Zari dupatta is cheaper than the same thing at Zarqa Studio and sells well: room to hold the price.' },
      { tone: 'info', text: 'Zarqa Studio runs 31 live ads to your 12; nine of theirs have run for more than 30 days.' },
    ].slice(0, comps.length ? 4 : 0),
  };
}

/* ------------------------------------------------------------------ market */
const MARKET = {
  enabled: true, currency: CUR, minStores: 3,
  metrics: [
    { key: 'delivery', label: 'Delivery rate', unit: 'pct', mine: 0.824, market: { p25: 0.74, median: 0.79, p75: 0.85, n: 14 }, position: 'above' },
    { key: 'returns', label: 'Return rate', unit: 'pct', mine: 0.141, market: { p25: 0.12, median: 0.17, p75: 0.23, n: 14 }, position: 'above' },
    { key: 'aov', label: 'Average order value', unit: 'money', mine: 4_180, market: { p25: 3_300, median: 3_950, p75: 5_100, n: 9 }, position: 'above' },
    { key: 'discount_share', label: 'Orders with a discount', unit: 'pct', mine: 0.46, market: { p25: 0.18, median: 0.27, p75: 0.38, n: 9 }, position: 'bottom' },
    { key: 'avg_discount', label: 'Average discount', unit: 'pct', mine: 0.09, market: { p25: 0.08, median: 0.12, p75: 0.17, n: 9 }, position: 'top' },
  ],
  angles: [
    { angle: 'discount', share: 0.34 }, { angle: 'free_delivery', share: 0.27 }, { angle: 'social_proof', share: 0.22 }, { angle: 'new_arrival', share: 0.19 },
    { angle: 'cod', share: 0.15 }, { angle: 'quality', share: 0.11 }, { angle: 'founder_story', share: 0.06 },
  ],
};

/* ---------------------------------------------------------------- discover */
const SUGGESTIONS = [
  { id: 71, name: 'Rangrez Co', fbPage: '100000000000071', website: 'https://rangrezco.example', reason: 'Runs 9 ads for "unstitched lawn" — the same words your best sellers use.', sample: { copy: 'Unstitched lawn, 12 prints, from Rs 2,990. Cash on delivery all over Pakistan.' }, score: 82, at: ago(20) },
  { id: 72, name: 'Bano & Daughters', fbPage: '100000000000072', website: 'https://banoanddaughters.example', reason: 'Runs 4 ads for "eid collection", two of them for more than 30 days.', sample: { copy: 'Eid collection is live. Stitched 3-piece with free delivery this week only.' }, score: 71, at: ago(20) },
  { id: 73, name: 'Thread & Tana', fbPage: null, website: null, reason: 'Found on "lawn 3 piece": 3 new ads this week.', sample: null, score: 54, at: ago(44) },
  { id: 74, name: 'Chandni Chowk Online', fbPage: '100000000000074', website: 'https://chandnichowk.example', reason: 'Runs 6 ads for "lawn 3 piece" with a free-delivery offer.', sample: { copy: 'Lawn 3 piece under Rs 3,500. Free delivery, open parcel before you pay.' }, score: 49, at: ago(44) },
];

/* ------------------------------------------------------------------ router */
export default function competitors(u, ctx = {}) {
  const p = u.pathname.replace(/^\/api/, '').replace(/\/+$/, '');
  if (!p.startsWith('/competitors')) return undefined;
  const method = (ctx.method ?? 'GET').toUpperCase();
  let m;

  if (method !== 'GET') {
    if (p === '/competitors') return { id: 4 };
    if (p === '/competitors/settings') return SETTINGS;
    if (p === '/competitors/summary') return overview().summary;
    if (p === '/competitors/suggestions/run') return { found: 2, keywords: SETTINGS.keywords, error: null };
    if (/^\/competitors\/suggestions\/\d+\/add$/.test(p)) return { id: 4 };
    if (/^\/competitors\/suggestions\/\d+\/ignore$/.test(p)) return { ok: true };
    if (/^\/competitors\/ads\/\d+\/save$/.test(p)) return { ok: true, saved: true };
    if (/^\/competitors\/ads\/\d+\/breakdown$/.test(p)) return BREAKDOWN('Open parcel, then pay', ['social_proof', 'cod']);
    if (/^\/competitors\/\d+\/check$/.test(p)) return { queued: true };
    if ((m = p.match(/^\/competitors\/(\d+)$/))) return method === 'DELETE' ? { ok: true } : { id: Number(m[1]) };
    return undefined;
  }

  if (p === '/competitors') return overview();
  if (p === '/competitors/settings') return SETTINGS;
  if (p === '/competitors/ads') return swipe(u);
  if (p === '/competitors/head-to-head') return headToHead(u);
  if (p === '/competitors/market') return MARKET;
  if (p === '/competitors/suggestions') return SUGGESTIONS;
  if ((m = p.match(/^\/competitors\/products\/(\d+)\/history$/))) return productHistory(Number(m[1]));
  if ((m = p.match(/^\/competitors\/(\d+)$/))) return profile(Number(m[1]));
  return undefined;
}
