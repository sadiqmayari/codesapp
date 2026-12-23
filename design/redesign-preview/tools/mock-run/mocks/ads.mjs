// Mock API data for the Ads area (Growth, Growth Lab, Competitors).
// Invented shop: "Meher Lane" (women's lawn and festive wear, Lahore). PKR.
// export default (u: URL, ctx: { role, design, method }) => data | undefined

const CUR = 'PKR';
const DAY = 86_400_000;
const ymd = (t) => new Date(t).toISOString().slice(0, 10);
const iso = (daysAgo, h = 10) => new Date(Date.now() - daysAgo * DAY + h * 3_600_000).toISOString();

// small deterministic noise
function rnd(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

const thumb = (label, a, b) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500" viewBox="0 0 400 500"><rect width="400" height="500" fill="${a}"/><circle cx="200" cy="190" r="92" fill="${b}"/><rect x="92" y="300" width="216" height="150" rx="16" fill="${b}"/><text x="200" y="478" font-family="Arial" font-size="22" font-weight="700" text-anchor="middle" fill="#0e1a2b">${label}</text></svg>`,
  );

/* ------------------------------------------------------------- catalog */
const M = (id, label, unit, higherIsBetter, formula, description) => ({ id, label, unit, higherIsBetter, formula, description });
const CATALOG = {
  metrics: [
    M('gross', 'Gross sales', 'money', true, 'Σ item value before discounts, every order placed', 'Everything customers ordered, before discounts, cancellations and returns.'),
    M('net', 'Net sales', 'money', true, 'gross − discounts − cancelled − returned', 'What is left of gross sales after discounts, cancelled orders and returns.'),
    M('discounts', 'Discounts', 'money', false, 'Σ order discounts', 'Discounts given on orders in the period.'),
    M('cancelledValue', 'Cancelled', 'money', false, 'Σ after-discount value of orders cancelled before shipping', 'Orders cancelled before they shipped.'),
    M('returnedValue', 'Returned (RTO)', 'money', false, 'Σ after-discount value of returned parcels', 'Parcels that came back.'),
    M('realized', 'Realized', 'money', true, 'Σ subtotal of delivered orders', 'Sales from orders already delivered.'),
    M('pending', 'Pending', 'money', true, 'Σ subtotal of unconfirmed, awaiting-booking and in-transit orders', 'Sales still on the way.'),
    M('expected', 'Expected net', 'money', true, 'Σ subtotal × P(delivered)', 'Net sales weighted by the chance each order is delivered.'),
    M('spend', 'Ad spend', 'money', false, 'Σ platform spend × daily FX rate', 'What the ad platforms charged in the period.'),
    M('mer', 'MER', 'pct', false, 'ad spend ÷ gross sales', 'Share of gross sales spent on ads.'),
    M('roas', 'Blended ROAS', 'ratio', true, 'net sales ÷ ad spend', 'Net sales for every rupee of ad spend, all channels together.'),
    M('expRoas', 'Expected ROAS', 'ratio', true, 'expected net ÷ ad spend', 'Expected net for every rupee of ad spend.'),
    M('platformRoas', 'Platform ROAS', 'ratio', true, 'Σ platform purchase value ÷ ad spend', 'What the ad platforms claim, before cancellations and returns.'),
    M('breakEvenRoas', 'Break-even ROAS', 'ratio', false, 'net ÷ (net − COGS − shipping − fees)', 'The ROAS at which ads neither earn nor lose.'),
    M('orders', 'Orders', 'count', true, 'count of non-cancelled orders', 'Orders placed and not cancelled.'),
    M('aov', 'AOV', 'money', true, 'gross of non-cancelled orders ÷ orders', 'Average order value.'),
    M('newCustomers', 'New customers', 'count', true, 'customers whose first non-cancelled order is in the period', 'First-time buyers.'),
    M('ncac', 'nCAC', 'money', false, 'ad spend ÷ new customers', 'Ad spend per new customer.'),
    M('rtoRate', 'RTO rate', 'pct', false, 'returned ÷ (delivered + returned)', 'Share of shipped parcels that came back.'),
    M('cancelRate', 'Cancel rate', 'pct', false, 'cancelled ÷ placed', 'Share of orders cancelled before shipping.'),
    M('cogs', 'COGS', 'money', false, 'Σ units × cost price (bundles = their components)', 'Cost of the goods sold.'),
    M('shipping', 'Shipping', 'money', false, 'courier invoice amount, else your per-courier average', 'What couriers charged.'),
    M('fees', 'Payment fees', 'money', false, 'settlement fee share, else your average gateway fee rate', 'Card and gateway fees.'),
    M('grossProfit', 'Gross profit', 'money', true, 'net sales − COGS', 'Net sales minus cost of goods.'),
    M('netProfit', 'Contribution profit', 'money', true, 'net − COGS − ad spend − shipping − fees', 'What is left after goods, ads, shipping and fees.'),
    M('expectedProfit', 'Expected profit', 'money', true, 'Σ(net × P) − Σ(COGS × P) − ad spend − shipping − fees', 'Profit weighted by delivery chance.'),
    M('netMargin', 'Contribution margin', 'pct', true, 'contribution profit ÷ net sales', 'Contribution profit as a share of net sales.'),
    M('ctr', 'CTR', 'pct', true, 'link clicks ÷ impressions', 'Click-through rate on links.'),
    M('cpm', 'CPM', 'money', false, 'spend ÷ impressions × 1000', 'Cost per thousand impressions.'),
    M('cpc', 'CPC', 'money', false, 'spend ÷ link clicks', 'Cost per link click.'),
    M('cpa', 'CPA', 'money', false, 'spend ÷ attributed orders', 'Ad spend per attributed order.'),
    M('frequency', 'Frequency', 'ratio', false, 'impressions ÷ reach (daily reach summed)', 'Times each person saw the ad.'),
    M('hookRate', 'Hook rate', 'pct', true, '3-second views ÷ impressions', 'Share of people who watched the first 3 seconds.'),
    M('holdRate', 'Hold rate', 'pct', true, 'ThruPlays ÷ 3-second views', 'Share of those who kept watching.'),
  ],
  models: ['first', 'last', 'lnd', 'linear', 'position', 'decay'],
  windows: [1, 7, 28],
  channels: {
    meta_ads: 'Meta ads', whatsapp_ctwa: 'Click to WhatsApp', google_ads: 'Google ads', tiktok_ads: 'TikTok ads', snap_ads: 'Snapchat ads',
    influencer: 'Influencer', email_sms: 'Email / SMS', organic_search: 'Organic search', organic_social: 'Organic social', referral: 'Referral', direct: 'Direct', unknown: 'Unknown',
  },
};

/* ------------------------------------------------------------ overview */
function range(u) {
  const today = ymd(Date.now());
  const from = u.searchParams.get('from') || ymd(Date.now() - 29 * DAY);
  const to = u.searchParams.get('to') || today;
  const days = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1);
  return { from, to, days };
}

function overview(u) {
  const { from, to, days } = range(u);
  const compare = u.searchParams.get('compare') || 'prev';
  const granularity = days > 92 ? 'week' : 'day';
  const step = granularity === 'week' ? 7 : 1;
  const r = rnd(days * 31 + 7);
  const series = [];
  const tot = { gross: 0, net: 0, realized: 0, expected: 0, spend: 0, platformValue: 0, orders: 0, newCustomers: 0 };
  for (let i = 0; i < days; i += step) {
    const t = Date.parse(from) + i * DAY;
    const dow = new Date(t).getUTCDay();
    const lift = (dow === 5 || dow === 6 ? 1.22 : 1) * (0.85 + r() * 0.35) * step;
    const settled = Math.min(1, (days - i) / 16); // recent days not delivered yet
    const gross = Math.round(182_000 * lift);
    const net = Math.round(gross * (0.66 + r() * 0.06));
    const spend = Math.round(41_500 * step * (0.9 + r() * 0.25));
    const p = {
      date: ymd(t), gross, net,
      realized: Math.round(net * 0.82 * settled),
      expected: Math.round(net * 0.93),
      spend,
      platformValue: Math.round(spend * (3.6 + r() * 0.9)),
      orders: Math.round(gross / 4350),
      newCustomers: Math.round((gross / 4350) * 0.61),
      roas: +(net / spend).toFixed(2),
      prevNet: compare === 'none' ? null : Math.round(net * (0.84 + r() * 0.2)),
      prevSpend: compare === 'none' ? null : Math.round(spend * (0.88 + r() * 0.18)),
    };
    for (const k of Object.keys(tot)) tot[k] += p[k];
    series.push(p);
  }
  const discounts = Math.round(tot.gross * 0.082);
  const cancelledValue = Math.round(tot.gross * 0.071);
  const returnedValue = tot.gross - discounts - cancelledValue - tot.net;
  const cogs = Math.round(tot.net * 0.41);
  const ship = Math.round(tot.orders * 265);
  const fees = Math.round(tot.net * 0.012);
  const grossProfit = tot.net - cogs;
  const netProfit = grossProfit - tot.spend - ship - fees;
  const be = +(tot.net / (tot.net - cogs - ship - fees)).toFixed(2);
  const kp = (value, f) => ({ value, prev: compare === 'none' || value == null ? null : typeof f === 'number' ? +(value * f).toFixed(2) : null });
  const placed = Math.round(tot.orders / 0.93);
  const cancelled = placed - tot.orders;
  const rto = Math.round(tot.orders * 0.118);
  const inTransit = Math.round(tot.orders * 0.17);
  const unconfirmed = Math.round(tot.orders * 0.035);
  const confirmed = Math.round(tot.orders * 0.05);
  const delivered = tot.orders - rto - inTransit - unconfirmed - confirmed;
  const aov = Math.round(tot.gross / placed);
  const lc = (orders) => ({ orders, value: Math.round(orders * aov * 0.92), gross: orders * aov });
  const ch = (channel, share, spendShare, paid) => {
    const net = Math.round(tot.net * share);
    const spend = Math.round(tot.spend * spendShare);
    const orders = Math.round(tot.orders * share);
    return {
      channel, label: CATALOG.channels[channel], orders, net, expected: Math.round(net * 0.93), delivered: Math.round(net * 0.74),
      newCustomers: Math.round(orders * 0.6), spend, paid,
      roas: spend ? +(net / spend).toFixed(2) : null, expRoas: spend ? +((net * 0.93) / spend).toFixed(2) : null,
    };
  };
  const odd = series[Math.max(0, series.length - 9)];
  return {
    range: { from, to, days, granularity },
    compare: compare === 'none' ? null : { from: ymd(Date.parse(from) - days * DAY), to: ymd(Date.parse(from) - DAY) },
    currency: CUR,
    store: 'mariadb',
    generatedAt: new Date().toISOString(),
    coverage: { breakdownPct: 97.4, unitsWithCostPct: 94.1, shippingEstimatedPct: 22.5 },
    kpis: {
      gross: kp(tot.gross, 0.91), net: kp(tot.net, 0.89), discounts: kp(discounts, 0.95), cancelledValue: kp(cancelledValue, 1.04),
      returnedValue: kp(returnedValue, 1.09), realized: kp(tot.realized, 1.12), pending: kp(Math.round(tot.net * 0.21), 0.7),
      expected: kp(tot.expected, 0.9), spend: kp(tot.spend, 0.94), mer: kp(+((tot.spend / tot.gross) * 100).toFixed(1), 1.03),
      roas: kp(+(tot.net / tot.spend).toFixed(2), 0.95), expRoas: kp(+(tot.expected / tot.spend).toFixed(2), 0.96),
      platformRoas: kp(+(tot.platformValue / tot.spend).toFixed(2), 0.98), breakEvenRoas: kp(be, 1.01),
      orders: kp(tot.orders, 0.9), aov: kp(Math.round(tot.gross / tot.orders), 1.02), newCustomers: kp(tot.newCustomers, 0.88),
      ncac: kp(Math.round(tot.spend / tot.newCustomers), 1.06), rtoRate: kp(+((rto / (delivered + rto)) * 100).toFixed(1), 1.08),
      cancelRate: kp(+((cancelled / placed) * 100).toFixed(1), 1.02), cogs: kp(cogs, 0.89), shipping: kp(ship, 0.9), fees: kp(fees, 0.89),
      grossProfit: kp(grossProfit, 0.89), netProfit: kp(netProfit, 0.84), expectedProfit: kp(Math.round(netProfit * 0.92), 0.85),
      netMargin: kp(+((netProfit / tot.net) * 100).toFixed(1), 0.95),
    },
    series,
    lifecycle: {
      placed: lc(placed), cancelled: lc(cancelled), unconfirmed: lc(unconfirmed), confirmed: lc(confirmed),
      in_transit: lc(inTransit), delivered: lc(delivered), rto: lc(rto),
    },
    waterfall: [
      { label: 'Gross sales', value: tot.gross, kind: 'total' },
      { label: 'Discounts', value: -discounts, kind: 'delta' },
      { label: 'Cancelled', value: -cancelledValue, kind: 'delta' },
      { label: 'Returned (RTO)', value: -returnedValue, kind: 'delta' },
      { label: 'Net sales', value: tot.net, kind: 'total' },
      { label: 'COGS', value: -cogs, kind: 'delta' },
      { label: 'Gross profit', value: grossProfit, kind: 'total' },
      { label: 'Ad spend', value: -tot.spend, kind: 'delta' },
      { label: 'Shipping', value: -ship, kind: 'delta' },
      { label: 'Payment fees', value: -fees, kind: 'delta' },
      { label: 'Contribution profit', value: netProfit, kind: 'total' },
    ],
    channels: [
      ch('meta_ads', 0.46, 0.71, true), ch('whatsapp_ctwa', 0.14, 0.12, true), ch('tiktok_ads', 0.09, 0.13, true), ch('google_ads', 0.04, 0.04, true),
      ch('organic_social', 0.1, 0, false), ch('direct', 0.11, 0, false), ch('organic_search', 0.04, 0, false), ch('unknown', 0.02, 0, false),
    ],
    anomalies: odd ? [{ date: odd.date, metric: 'spend', value: odd.spend, typical: Math.round(odd.spend * 0.72), direction: 'up' }] : [],
  };
}

/* ----------------------------------------------------------- campaigns */
function node(level, id, name, o = {}) {
  const spend = o.spend ?? 0;
  const roas = o.roas ?? null;
  const net = roas != null ? Math.round(spend * roas) : 0;
  const orders = o.orders ?? Math.round(net / 3900);
  const impressions = o.impressions ?? Math.round(spend * 7.4);
  const reach = Math.round(impressions / (o.frequency ?? 1.8));
  const linkClicks = Math.round(impressions * ((o.ctr ?? 1.4) / 100));
  const video3s = Math.round(impressions * ((o.hookRate ?? 27) / 100));
  const thruplay = Math.round(video3s * ((o.holdRate ?? 19) / 100));
  const platformRoas = o.platformRoas ?? (roas != null ? +(roas * 1.38).toFixed(2) : null);
  const platformValue = platformRoas != null ? Math.round(spend * platformRoas) : 0;
  const platformPurchases = Math.round(platformValue / 4300);
  const r = rnd(id.length * 97 + Math.round(spend));
  return {
    level, id, platform: o.platform ?? 'meta', name,
    status: o.status ?? 'ACTIVE', objective: level === 'campaign' ? (o.objective ?? 'OUTCOME_SALES') : null,
    dailyBudget: o.dailyBudget ?? null, configuredStatus: o.configuredStatus ?? o.status ?? 'ACTIVE',
    budgetOwner: o.budgetOwner ?? 'campaign', budgetType: o.dailyBudget != null ? 'daily' : null, lifetimeBudget: null,
    bidStrategy: o.bidStrategy ?? (level === 'ad' ? null : 'LOWEST_COST_WITHOUT_CAP'), bidAmount: null, roasFloor: null,
    optimizationGoal: level === 'adset' ? 'OFFSITE_CONVERSIONS' : null,
    thumb: o.thumb ?? null, matched: o.matched ?? true,
    spend, impressions, reach, clicks: Math.round(linkClicks * 1.6), linkClicks, video3s, thruplay,
    platformPurchases, platformValue, messages: o.messages ?? 0,
    orders, net, expected: Math.round(net * 0.93), delivered: Math.round(net * 0.74), newCustomers: Math.round(orders * 0.6),
    firstNet: Math.round(net * 1.06), lastNet: Math.round(net * 0.95),
    ctr: impressions ? +((linkClicks / impressions) * 100).toFixed(2) : null,
    cpm: impressions ? +((spend / impressions) * 1000).toFixed(0) * 1 : null,
    cpc: linkClicks ? Math.round(spend / linkClicks) : null,
    cpa: orders ? Math.round(spend / orders) : null,
    frequency: o.frequency ?? 1.8, hookRate: o.hookRate ?? 27, holdRate: o.holdRate ?? 19,
    roas, expRoas: roas != null ? +(roas * 0.93).toFixed(2) : null, platformRoas,
    firstRoas: roas != null ? +(roas * 1.06).toFixed(2) : null, lastRoas: roas != null ? +(roas * 0.95).toFixed(2) : null,
    spark: spend ? Array.from({ length: 14 }, () => Math.round((spend / 30) * (0.7 + r() * 0.6))) : Array(14).fill(0),
    children: o.children ?? [],
  };
}

const T = {
  lawn: thumb('Lawn 3-piece', '#e1f5f8', '#9bdbe6'),
  eid: thumb('Eid edit', '#fff2d6', '#f5c56b'),
  khaddar: thumb('Winter khaddar', '#e9eef0', '#b9c4cc'),
  kurta: thumb('Printed kurta', '#e3f6ec', '#9adbb8'),
  dupatta: thumb('Silk dupatta', '#fde9e7', '#f4b3ac'),
  unbox: thumb('Unboxing reel', '#e1f5f8', '#c3ced6'),
  review: thumb('Customer review', '#f4f7f8', '#9bdbe6'),
  sale: thumb('Weekend sale', '#fff2d6', '#f4b3ac'),
};

function adsTree() {
  const ad = (id, name, t, o) => node('ad', id, name, { thumb: t, budgetOwner: 'campaign', ...o });
  return [
    node('campaign', '120211400001', 'Lawn 3-piece | Sales | Punjab', {
      spend: 412_600, roas: 3.42, dailyBudget: 14_000, frequency: 2.1,
      children: [
        node('adset', '120211400011', 'Women 22-40 | Lahore, Faisalabad, Multan', {
          spend: 268_300, roas: 3.71, frequency: 2.2,
          children: [
            ad('120211400111', 'Lawn 3-piece | try-on reel', T.lawn, { spend: 151_900, roas: 4.05, hookRate: 34, holdRate: 24, ctr: 1.9 }),
            ad('120211400112', 'Lawn 3-piece | customer review', T.review, { spend: 116_400, roas: 3.27, hookRate: 26, holdRate: 21, ctr: 1.5 }),
          ],
        }),
        node('adset', '120211400012', 'Lookalike 2% buyers', {
          spend: 144_300, roas: 2.88, frequency: 1.9,
          children: [ad('120211400121', 'Lawn 3-piece | flat lay', T.kurta, { spend: 144_300, roas: 2.88, hookRate: 22, ctr: 1.2 })],
        }),
      ],
    }),
    node('campaign', '120211400002', 'Eid edit | Sales | All Pakistan', {
      spend: 338_900, roas: 2.61, dailyBudget: 12_000, frequency: 2.6,
      children: [
        node('adset', '120211400021', 'Broad women 20-45', {
          spend: 338_900, roas: 2.61, frequency: 2.6,
          children: [
            ad('120211400211', 'Eid edit | model walk', T.eid, { spend: 201_700, roas: 2.95, hookRate: 31, holdRate: 18 }),
            ad('120211400212', 'Eid edit | carousel', T.dupatta, { spend: 137_200, roas: 2.11, hookRate: 19, ctr: 1.1 }),
          ],
        }),
      ],
    }),
    node('campaign', '120211400003', 'Click to WhatsApp | Karachi', {
      spend: 149_500, roas: 2.96, dailyBudget: 5_000, objective: 'OUTCOME_ENGAGEMENT', messages: 1_840, frequency: 1.7,
      children: [
        node('adset', '120211400031', 'Karachi women 25-44', {
          spend: 149_500, roas: 2.96, messages: 1_840,
          children: [ad('120211400311', 'WhatsApp | ask for the catalogue', T.unbox, { spend: 149_500, roas: 2.96, messages: 1_840 })],
        }),
      ],
    }),
    node('campaign', '120211400004', 'Retargeting | cart and viewers', {
      spend: 96_200, roas: 4.74, dailyBudget: 3_500, frequency: 3.6,
      children: [
        node('adset', '120211400041', 'Viewed or added to cart, 14 days', {
          spend: 96_200, roas: 4.74, frequency: 3.6,
          children: [ad('120211400411', 'Still thinking? | weekend sale', T.sale, { spend: 96_200, roas: 4.74, frequency: 3.6, ctr: 2.4 })],
        }),
      ],
    }),
    node('campaign', '120211400005', 'Winter khaddar | test', {
      spend: 121_800, roas: 1.34, dailyBudget: 4_500, frequency: 2.3,
      children: [
        node('adset', '120211400051', 'Interest: winter wear', {
          spend: 121_800, roas: 1.34,
          children: [ad('120211400511', 'Khaddar | studio shots', T.khaddar, { spend: 121_800, roas: 1.34, hookRate: 15, holdRate: 12, ctr: 0.8 })],
        }),
      ],
    }),
    node('campaign', '7412400006', 'TikTok | Spark ads | unboxing', {
      platform: 'tiktok', spend: 163_400, roas: 2.18, dailyBudget: 6_000, frequency: 1.5,
      children: [
        node('adset', '7412400061', 'Women 18-34 | Punjab', {
          platform: 'tiktok', spend: 163_400, roas: 2.18,
          children: [ad('7412400611', 'Unboxing | creator cut', T.unbox, { platform: 'tiktok', spend: 163_400, roas: 2.18, hookRate: 38, holdRate: 14 })],
        }),
      ],
    }),
    node('campaign', '120211400007', 'Summer clearance (paused)', {
      status: 'PAUSED', configuredStatus: 'PAUSED', spend: 38_700, roas: 1.92, dailyBudget: 2_500,
      children: [],
    }),
    node('campaign', 'name:insta_story_link', 'insta_story_link', { matched: false, status: null, configuredStatus: null, spend: 0, roas: null, orders: 23, bidStrategy: null }),
  ];
}

function creatives() {
  const out = [];
  const walk = (n, campaign) => {
    if (n.level === 'ad') {
      const tired = n.id === '120211400411' || n.id === '120211400212';
      out.push({
        ...n, campaign, fatigued: tired,
        ctrTrend: n.ctr != null ? { ctr: n.ctr, prevCtr: +(n.ctr * (tired ? 1.42 : 0.93)).toFixed(2), freq: n.frequency ?? 1.8 } : null,
      });
    }
    n.children.forEach((c) => walk(c, n.level === 'campaign' ? n.name : campaign));
  };
  adsTree().forEach((n) => walk(n, n.name));
  return out;
}

const OPPORTUNITIES = [
  { id: 'scale:120211400004', kind: 'scale', severity: 'good', title: 'Grow "Retargeting | cart and viewers"', detail: 'Back per rupee is 4.74 against a break-even of 2.03, and it spends only Rs 3,500 a day.', impact: 86_000, impactLabel: 'net / month', entityId: '120211400004', action: { kind: 'scale', campaignId: '120211400004', pct: 20, label: 'Stage +20% budget' } },
  { id: 'scale:120211400001', kind: 'scale', severity: 'good', title: 'Grow "Lawn 3-piece | Sales | Punjab"', detail: 'Steady at 3.42 for 14 days. A 20% step keeps the platform learning.', impact: 142_000, impactLabel: 'net / month', entityId: '120211400001', action: { kind: 'scale', campaignId: '120211400001', pct: 20, label: 'Stage +20% budget' } },
  { id: 'cut:120211400005', kind: 'cut', severity: 'bad', title: 'Pause "Winter khaddar | test"', detail: 'Back per rupee is 1.34, below break-even for 9 days. It lost about Rs 39,000 after returns.', impact: 39_000, impactLabel: 'saved / month', entityId: '120211400005', action: { kind: 'patch', level: 'campaign', entityId: '120211400005', patch: { status: 'PAUSED' }, label: 'Stage pause' } },
  { id: 'fatigue:120211400411', kind: 'fatigue', severity: 'warn', title: '"Still thinking? | weekend sale" is getting tired', detail: 'Link clicks fell 30% in a week and each person has seen it 3.6 times. Swap the picture.', impact: null, impactLabel: '', entityId: '120211400411' },
  { id: 'geo:quetta', kind: 'geo', severity: 'warn', title: 'Quetta and Peshawar return 31% of parcels', detail: 'The store average is 12%. Leave them out of cash-on-delivery ads or ask for an advance.', impact: 54_000, impactLabel: 'net / month' },
  { id: 'data:cost', kind: 'data', severity: 'info', title: '6% of units have no cost price', detail: 'Profit is a little too high until these items get a cost in Stock.', impact: null, impactLabel: '' },
];

const BRIEF = {
  source: 'rules',
  headline: 'Ads earn: Rs 3.05 back for every rupee, break-even is 2.03',
  body: 'Net sales are up 12% on the period before while spend grew 6%. Retargeting and the lawn campaign carry the profit. The winter khaddar test is below break-even and two ads are getting tired.',
  actions: [
    { label: 'Grow retargeting by 20%', tone: 'good' },
    { label: 'Pause the khaddar test', tone: 'bad' },
    { label: 'Swap 2 tired ads', tone: 'warn' },
  ],
  generatedAt: new Date().toISOString(),
};

function target(u, coach) {
  const month = u.searchParams.get('month') || ymd(Date.now()).slice(0, 7);
  const now = new Date();
  const dim = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const daysLeft = Math.max(0, dim - now.getUTCDate());
  const goal = 4_200_000;
  const soFar = Math.round((goal * 0.93 * (dim - daysLeft)) / dim);
  const base = {
    target: { month, storeId: null, netSalesTarget: goal, ordersTarget: null, adBudget: 1_300_000, updatedAt: iso(20) },
    current: true,
    actual: { net: soFar, expected: Math.round(soFar * 0.97), gross: Math.round(soFar / 0.69) },
    pacing: {
      target: goal, soFar, daysLeft,
      needPerDay: daysLeft ? Math.round((goal - soFar) / daysLeft) : 0,
      recentPerDay: 128_400,
      projected: { p10: 3_760_000, p50: 4_040_000, p90: 4_330_000 },
      gap: goal - 4_040_000, chance: 0.38, status: 'at_risk',
    },
  };
  if (!coach) return base;
  return {
    ...base, currency: CUR, closes: daysLeft,
    levers: [
      { id: 'scale', title: 'Grow the two campaigns above break-even', detail: 'Retargeting and Lawn 3-piece can take about Rs 3,500 more a day.', impact: 228_000, link: '/growth/campaigns' },
      { id: 'confirm', title: 'Call the 41 unconfirmed orders', detail: 'About two in three confirm when called the same day.', impact: 96_000, link: '/orders/fulfillment' },
      { id: 'rto', title: 'Ask for an advance in high-return cities', detail: 'Quetta and Peshawar return 31% of parcels.', impact: 54_000 },
    ],
    plan: { source: 'rules', text: 'You are about Rs 160,000 short of the target at this pace. Growing the two winning campaigns and calling unconfirmed orders would close most of the gap.' },
    generatedAt: new Date().toISOString(),
  };
}

const ACCOUNTS = {
  baseCurrency: CUR,
  platforms: [
    { platform: 'meta', label: 'Meta (Facebook + Instagram)', available: true },
    { platform: 'google', label: 'Google Ads', available: true },
    { platform: 'tiktok', label: 'TikTok', available: true },
    { platform: 'snap', label: 'Snapchat', available: false },
  ],
  accounts: [
    { id: 1, platform: 'meta', externalId: 'act_418820011', name: 'Meher Lane Ads', currency: CUR, timezone: 'Asia/Karachi', storeId: null, status: 'active', usingOverrideToken: false, capiEnabled: true, capiDatasetId: '90210044771', syncIntervalMin: 240, connectedAt: iso(140), lastAttemptAt: iso(0, -1), lastSuccessAt: iso(0, -1), lastError: null, health: 'ok', currencyMismatch: false, timezoneMismatch: false },
    { id: 2, platform: 'tiktok', externalId: '7412400000', name: 'Meher Lane TikTok', currency: CUR, timezone: 'Asia/Karachi', storeId: null, status: 'active', usingOverrideToken: false, capiEnabled: false, capiDatasetId: null, syncIntervalMin: 240, connectedAt: iso(48), lastAttemptAt: iso(0, -2), lastSuccessAt: iso(0, -2), lastError: null, health: 'ok', currencyMismatch: false, timezoneMismatch: false },
  ],
};

const ACCESS = [
  { accountId: 1, platform: 'meta', name: 'Meher Lane Ads', canManage: true, missing: [], granted: ['ads_read', 'ads_management', 'business_management'], reason: null },
  { accountId: 2, platform: 'tiktok', name: 'Meher Lane TikTok', canManage: true, missing: [], granted: [], reason: null },
];

/* ---------------------------------------------------------- growth lab */
const ROLES = [
  ['strategist', 'Strategist', 'approve'], ['producer', 'Producer', 'approve'], ['ads', 'Ads', 'approve'], ['social', 'Social', 'auto'],
  ['crm', 'CRM', 'approve'], ['seo', 'SEO / GEO', 'suggest'], ['radar', 'Competitor radar', 'auto'],
];

function labOverview() {
  const today = ymd(Date.now());
  const monday = ymd(Date.now() - ((new Date().getUTCDay() + 6) % 7) * DAY);
  return {
    profile: {
      brand: {
        name: 'Meher Lane', oneLiner: 'Everyday lawn and festive wear, stitched in Lahore.', audience: 'Women 22 to 45 in Punjab and Karachi',
        voice: 'Warm, plain, a little playful', usps: ['Stitched and ready to wear', 'Open parcel before you pay', '7-day exchange'],
        bannedWords: ['cheap', 'guaranteed'], neverDo: ['Promise same-day delivery'], languages: ['English', 'Roman Urdu'],
        colors: ['#0e1a2b', '#12b76a'], logoWebPath: null, avatarId: null, voiceId: null, visualStyle: 'Soft daylight, real homes',
        category: 'Women’s clothing', pricePoint: 'Mid', cities: ['Lahore', 'Karachi', 'Faisalabad', 'Multan'],
      },
      settings: {
        enabled: true,
        autonomy: Object.fromEntries(ROLES.map(([r, , a]) => [r, a])),
        guardrails: { maxBudgetStepPct: 20, maxDailySpend: 45_000, maxWeeklyNewSpend: 60_000, maxDiscountPct: 15, broadcastGapDays: 7, maxPostsPerDay: 2 },
        monthlyGenCapCents: 12_000, planDay: 1, planHour: 9, postTimes: ['11:00', '20:30'], videosPerWeek: 3, imagesPerWeek: 4, postsPerWeek: 6,
      },
      launch: { enabled: false, intake: {}, done: {} },
      sprint: { enabled: true, startDate: ymd(Date.now() - 37 * DAY), monthlyTarget: 4_200_000 },
      wallet: { enabled: true, budget: 60_000, monthlyCeiling: 250_000, reinvestPct: 30, mode: 'approve', currency: CUR, accountId: 1, campaignId: '120211400001', startedAt: iso(21) },
      lastRunAt: iso(1),
      timezone: 'Asia/Karachi',
      companyName: 'Meher Lane',
    },
    today,
    facts: {
      kpis: {
        net: { value: 3_612_400, prev: 3_228_900 }, spend: { value: 1_184_200, prev: 1_117_600 },
        roas: { value: 3.05, prev: 2.89 }, breakEvenRoas: { value: 2.03, prev: 2.05 },
        gross: { value: 5_218_000, prev: 4_760_000 }, rtoRate: { value: 11.8, prev: 12.9 },
      },
      products: [
        { variantId: 'gid://shopify/ProductVariant/44110001', title: 'Lawn 3-piece, Noor print', units: 412, price: 4_450, available: 188 },
        { variantId: 'gid://shopify/ProductVariant/44110002', title: 'Eid edit, embroidered kurta set', units: 286, price: 6_950, available: 74 },
        { variantId: 'gid://shopify/ProductVariant/44110003', title: 'Silk dupatta, rose', units: 197, price: 1_850, available: 240 },
        { variantId: 'gid://shopify/ProductVariant/44110004', title: 'Winter khaddar 2-piece', units: 64, price: 3_650, available: 310 },
      ],
      segments: [{ id: 11, name: 'VIP customers', count: 318 }, { id: 12, name: 'Repeat buyers', count: 1_204 }, { id: 14, name: 'At risk', count: 866 }],
      channels: { metaPages: 1, instagram: 1, adAccounts: 2, marketingTemplates: 4, whatsapp: true },
      currency: CUR,
    },
    plan: {
      id: 31, week: monday, status: 'approved',
      summary: 'Lean into the lawn range while it is in stock, stop paying for the khaddar test, and bring back buyers who have gone quiet.',
      goals: [
        { metric: 'Net sales', value: 'Rs 950,000 this week', why: 'Keeps the month on target' },
        { metric: 'New ads tested', value: '6', why: 'Two current ads are getting tired' },
      ],
      tasks: [
        { id: 301, role: 'producer', kind: 'video', title: 'Try-on reel for the Noor print lawn 3-piece', status: 'done', error: null, action_id: 9001 },
        { id: 302, role: 'ads', kind: 'ad_scale', title: 'Raise the retargeting budget by 20%', status: 'drafted', error: null, action_id: 9002 },
        { id: 303, role: 'ads', kind: 'ad_cut', title: 'Pause the winter khaddar test', status: 'drafted', error: null, action_id: 9003 },
        { id: 304, role: 'crm', kind: 'broadcast', title: 'WhatsApp to "At risk": new lawn prints are in', status: 'drafted', error: null, action_id: 9004 },
        { id: 305, role: 'social', kind: 'post', title: 'Instagram post: how to style the rose dupatta', status: 'running', error: null, action_id: 9005 },
        { id: 306, role: 'seo', kind: 'seo_product', title: 'Rewrite the Eid kurta set product page', status: 'queued', error: null, action_id: null },
        { id: 307, role: 'producer', kind: 'image', title: 'Flat lay of the Eid edit', status: 'failed', error: 'The product photo was too small to use.', action_id: 9007 },
      ],
    },
    waiting: 3,
    usage: {
      period: today.slice(0, 7), spentMicros: 46_800_000, capCents: 12_000,
      byProvider: [{ provider: 'elevenlabs', costMicros: 9_400_000, units: 14 }, { provider: 'higgsfield', costMicros: 28_600_000, units: 9 }, { provider: 'openai', costMicros: 8_800_000, units: 31 }],
    },
    providers: { elevenlabs: true, heygen: false, higgsfield: true, openai: true, adLibrary: true },
    team: [
      { role: 'strategist', label: 'Strategist', autonomy: 'approve', waiting: 0, done: 1, failed: 0, running: 0 },
      { role: 'producer', label: 'Producer', autonomy: 'approve', waiting: 0, done: 4, failed: 1, running: 0 },
      { role: 'ads', label: 'Ads', autonomy: 'approve', waiting: 2, done: 3, failed: 0, running: 0 },
      { role: 'social', label: 'Social', autonomy: 'auto', waiting: 0, done: 5, failed: 0, running: 1 },
      { role: 'crm', label: 'CRM', autonomy: 'approve', waiting: 1, done: 1, failed: 0, running: 0 },
      { role: 'seo', label: 'SEO / GEO', autonomy: 'suggest', waiting: 0, done: 2, failed: 0, running: 0 },
      { role: 'radar', label: 'Competitor radar', autonomy: 'auto', waiting: 0, done: 7, failed: 0, running: 0 },
    ],
    recent: [
      { id: 9005, role: 'social', kind: 'post', title: 'Instagram post: how to style the rose dupatta', status: 'running', updated_at: iso(0, -1) },
      { id: 9001, role: 'producer', kind: 'video', title: 'Try-on reel for the Noor print lawn 3-piece', status: 'done', updated_at: iso(1) },
      { id: 8994, role: 'radar', kind: 'brief', title: 'Weekly brief: two rivals started Eid sales', status: 'done', updated_at: iso(1, 4) },
      { id: 8990, role: 'ads', kind: 'ad_scale', title: 'Raised Lawn 3-piece budget by 20%', status: 'done', updated_at: iso(3) },
      { id: 9007, role: 'producer', kind: 'image', title: 'Flat lay of the Eid edit', status: 'failed', updated_at: iso(0, -3) },
    ],
    sprint: { day: 37, week: 6, phase: 'scale', focus: 'Put more behind the three ads that earn, and keep testing two new ones a week.', target: 4_200_000, pace: { status: 'on_track', ratio: 0.97, neededPerDay: 141_000 } },
    launch: null,
    walletPlan: { creatives: 12_000, ads: 48_000, creativeCount: 6, cheapPath: true, dailyAdBudget: 3_400, testDays: 14 },
    currency: CUR,
  };
}

function labActions(u) {
  const act = (id, role, kind, title, payload, status, ask, extra = {}) => ({
    id, role, kind, title, payload, checks: { ok: true, problems: [] }, status, autonomy: 'approve', ask_reason: ask,
    links: null, outcome: null, error: null, created_at: iso(1, id % 7), executed_at: status === 'done' ? iso(0, 2) : null, ...extra,
  });
  const all = [
    act(9002, 'ads', 'ad_scale', 'Raise the retargeting budget by 20%', {
      reason: 'Back per rupee is 4.74 against a break-even of 2.03 for 14 days.',
      preview: [{ entityName: 'Retargeting | cart and viewers', before: { dailyBudget: 3_500 }, after: { dailyBudget: 4_200 }, spendDeltaMonthly: 21_000, warnings: [] }],
    }, 'proposed', 'Budget changes always ask'),
    act(9003, 'ads', 'ad_cut', 'Pause the winter khaddar test', {
      reason: 'Below break-even for 9 days. It lost about Rs 39,000 after returns.',
      preview: [{ entityName: 'Winter khaddar | test', before: { status: 'ACTIVE' }, after: { status: 'PAUSED' }, spendDeltaMonthly: -135_000, warnings: [] }],
    }, 'proposed', 'Ads role asks first'),
    act(9004, 'crm', 'broadcast', 'WhatsApp to "At risk": new lawn prints are in', {
      templateName: 'new_arrivals_v2', segmentName: 'At risk', recipients: 866, variables: ['{{contact.name}}', 'Noor print lawn'],
      reason: 'These buyers have not ordered for 60 days. First message to this group.',
    }, 'proposed', 'First broadcast to this group'),
    act(9001, 'producer', 'video', 'Try-on reel for the Noor print lawn 3-piece', { style: 'slides', seconds: 18, script: 'Three prints, one easy fit. Stitched and ready to wear.' }, 'done', null),
    act(8990, 'ads', 'ad_scale', 'Raised Lawn 3-piece budget by 20%', {
      reason: 'Steady above break-even.',
      preview: [{ entityName: 'Lawn 3-piece | Sales | Punjab', before: { dailyBudget: 11_700 }, after: { dailyBudget: 14_000 }, spendDeltaMonthly: 69_000, warnings: [] }],
    }, 'done', null, { outcome: { d7: { net: 61_400, roas: 3.4 } } }),
    act(9007, 'producer', 'image', 'Flat lay of the Eid edit', { style: 'card' }, 'failed', null, { error: 'The product photo was too small to use.' }),
  ];
  const status = u.searchParams.get('status');
  const role = u.searchParams.get('role');
  const kind = u.searchParams.get('kind');
  const rows = all.filter((a) => (!status || status === 'all' || a.status === status) && (!role || a.role === role) && (!kind || a.kind === kind));
  return { rows, total: rows.length, page: 1, waiting: all.filter((a) => a.status === 'proposed').length };
}

/* --------------------------------------------------------- competitors */
function competitors() {
  const comp = (id, name, domain, o) => ({
    id, name, logo: null, source: 'manual', active: true, website: `https://${domain}`, shopifyDomain: domain, fbPage: null,
    igHandle: o.ig ?? null, tiktokHandle: null, notes: null, error: null, checkedAt: iso(0, -2),
    store: { platform: 'shopify', products: o.products, live: Math.round(o.products * 0.9), onSale: o.onSale, avgDiscount: o.avgDiscount, medianPrice: o.median, minPrice: 1_250, maxPrice: 18_500, new7d: o.new7d, complete: true },
    ads: { live: o.adsLive, proven: o.proven, scaling: o.scaling, testing: o.adsLive - o.proven - o.scaling, avgDays: o.avgDays, spendBand: o.band, creatives: o.adsLive + 6 },
    offers: { freeDelivery: o.free, cod: true, maxPercentOff: o.maxOff, bundle: o.bundle, announcements: o.ann },
    social: { instagram: { followers: o.followers, posts: 640, avgEngagement: Math.round(o.followers * 0.011), engagementRate: 1.1, posts7d: o.posts7d, name: name, likesTotal: null, source: 'meta', best: [] } },
    hotProducts: o.hot, changes7d: o.changes, lastChangeAt: iso(o.lastChange),
  });
  const list = [
    comp(1, 'Zarqa Studio', 'zarqastudio.example', { ig: 'zarqastudio', products: 418, onSale: 96, avgDiscount: 22, median: 4_990, new7d: 14, adsLive: 31, proven: 9, scaling: 5, avgDays: 26, band: 'high', free: true, maxOff: 40, bundle: true, ann: ['Eid sale: up to 40% off', 'Free delivery over Rs 3,000'], followers: 184_000, posts7d: 9, hot: 12, changes: 23, lastChange: 0 }),
    comp(2, 'Sahar Prints', 'saharprints.example', { ig: 'saharprints', products: 236, onSale: 18, avgDiscount: 12, median: 3_850, new7d: 6, adsLive: 14, proven: 4, scaling: 2, avgDays: 19, band: 'mid', free: false, maxOff: 15, bundle: false, ann: ['New lawn volume 2 is live'], followers: 72_400, posts7d: 5, hot: 6, changes: 9, lastChange: 1 }),
    comp(3, 'Gul Bano', 'gulbano.example', { ig: 'gulbano.pk', products: 152, onSale: 0, avgDiscount: 0, median: 6_400, new7d: 2, adsLive: 6, proven: 1, scaling: 0, avgDays: 11, band: 'low', free: true, maxOff: null, bundle: false, ann: [], followers: 28_900, posts7d: 3, hot: 2, changes: 3, lastChange: 4 }),
  ];
  const ev = (id, competitorId, kind, title, daysAgo, alert, data = null) => ({ id, competitorId, competitor: list.find((c) => c.id === competitorId).name, kind, title, data, alert, at: iso(daysAgo, -id % 5), productId: null, adId: null });
  return {
    settings: {
      storeEveryHours: 6, ads: true, social: true, discovery: true, keywords: ['lawn 3 piece', 'eid collection', 'unstitched lawn'],
      alerts: { new_product: true, price_drop: true, sale_start: true, sold_out: false, restock: false, new_ad: true, offer: true },
      market: true,
    },
    currency: CUR,
    adLibrary: true,
    budget: { period: ymd(Date.now()).slice(0, 7), spentMicros: 6_200_000, capCents: 12_000 },
    summary: {
      at: iso(1),
      summary: 'Zarqa Studio started its Eid sale four days early and is pushing five ads hard. Sahar Prints launched a second lawn volume at prices 14% under yours.',
      moves: [
        { title: 'Show your "open parcel before you pay" promise in ads', why: 'No rival offers it and returns are their top complaint.' },
        { title: 'Hold your price on the Noor print', why: 'It still sells fast at full price while Zarqa discounts a similar print.' },
      ],
      changes: 35,
    },
    competitors: list,
    feed: [
      ev(501, 1, 'sale_start', 'Sale started on 96 products, up to 40% off', 0, true, { products: 96, maxPercentOff: 40 }),
      ev(502, 1, 'new_ad', '5 new ads, all on the Eid sale', 0, true, { count: 5 }),
      ev(503, 2, 'new_product', '6 new products: Lawn volume 2', 1, true, { count: 6 }),
      ev(504, 2, 'price_drop', 'Printed 3-piece now Rs 3,850 (was Rs 4,250)', 2, true, { from: 4_250, to: 3_850 }),
      ev(505, 1, 'sold_out', 'Chikankari kurta set sold out', 3, false),
      ev(506, 3, 'offer', 'New banner: free delivery on all orders', 4, false),
    ],
  };
}


/* ------------------------------------- second pass: more read pages + lab */
function reconciliation(u) {
  const line = (spend, claimedOrders, claimedValue, orders, chatOrders, net, keptOrders, keptNet) => ({
    spend, claimedOrders, claimedValue, orders, chatOrders, net, keptOrders, keptNet,
    gapOrders: claimedOrders - (orders - chatOrders), claimedRoas: spend ? claimedValue / spend : null, roas: spend ? keptNet / spend : null,
  });
  return {
    model: 'last', win: Number(u.searchParams.get('win')) || 28, currency: 'PKR',
    platforms: [
      { platform: 'meta', ...line(812_000, 640, 2_410_000, 586, 96, 1_974_000, 498, 1_690_000), campaigns: [
        { id: '120211400001', name: 'Lawn 3-piece | Sales | Punjab', matched: true, ...line(420_000, 390, 1_460_000, 302, 0, 1_040_000, 258, 890_000) },
        { id: '120211400003', name: 'Click to WhatsApp | Karachi', matched: true, ...line(140_000, 0, 0, 96, 96, 372_000, 84, 326_000) },
        { id: 'name:old_sale', name: 'old_sale', matched: false, ...line(0, 0, 0, 14, 0, 48_000, 12, 41_000) },
      ] },
      { platform: 'tiktok', ...line(96_000, 118, 402_000, 21, 0, 70_000, 17, 57_000), campaigns: [
        { id: '7412400006', name: 'TikTok | Spark ads | unboxing', matched: true, ...line(96_000, 118, 402_000, 21, 0, 70_000, 17, 57_000) },
      ] },
    ],
    health: { orders: 905, creditedOrders: 905, balanced: true, noVisitPct: 9.4, unmatchedPct: 3.1 },
  };
}

function attribution(u) {
  const bm = (base, first, last) => ({ first: Math.round(base * first), last: Math.round(base * last), lnd: Math.round(base * (last + 0.03)), linear: base, position: Math.round(base * ((first + last) / 2)), decay: Math.round(base * (last * 0.6 + 0.4)) });
  const L = CATALOG.channels;
  return {
    win: Number(u.searchParams.get('win')) || 7,
    models: CATALOG.models,
    channels: [
      { channel: 'meta_ads', label: L.meta_ads, byModel: bm(1_640_000, 1.18, 0.9) },
      { channel: 'whatsapp_ctwa', label: L.whatsapp_ctwa, byModel: bm(498_000, 0.82, 1.21) },
      { channel: 'tiktok_ads', label: L.tiktok_ads, byModel: bm(322_000, 1.26, 0.78) },
      { channel: 'direct', label: L.direct, byModel: bm(396_000, 0.74, 1.2) },
      { channel: 'organic_social', label: L.organic_social, byModel: bm(358_000, 1.02, 0.96) },
      { channel: 'google_ads', label: L.google_ads, byModel: bm(142_000, 0.9, 1.1) },
      { channel: 'organic_search', label: L.organic_search, byModel: bm(141_000, 0.95, 1.04) },
    ],
    campaigns: [
      { id: '120211400001', name: 'Lawn 3-piece | Sales | Punjab', channel: 'meta_ads', byModel: bm(1_180_000, 1.2, 0.88) },
      { id: '120211400002', name: 'Eid edit | Sales | All Pakistan', channel: 'meta_ads', byModel: bm(742_000, 1.15, 0.9) },
      { id: '120211400004', name: 'Retargeting | cart and viewers', channel: 'meta_ads', byModel: bm(381_000, 0.42, 1.52) },
      { id: '120211400003', name: 'Click to WhatsApp | Karachi', channel: 'whatsapp_ctwa', byModel: bm(372_000, 0.85, 1.2) },
      { id: '7412400006', name: 'TikTok | Spark ads | unboxing', channel: 'tiktok_ads', byModel: bm(298_000, 1.27, 0.77) },
      { id: 'name:insta_story_link', name: 'insta_story_link (UTM)', channel: 'organic_social', byModel: bm(88_000, 1, 1) },
    ],
    journey: [
      { from: 'meta_ads', to: 'meta_ads', orders: 412, net: 1_210_000 },
      { from: 'meta_ads', to: 'whatsapp_ctwa', orders: 96, net: 291_000 },
      { from: 'meta_ads', to: 'direct', orders: 88, net: 262_000 },
      { from: 'tiktok_ads', to: 'meta_ads', orders: 54, net: 158_000 },
      { from: 'tiktok_ads', to: 'tiktok_ads', orders: 61, net: 171_000 },
      { from: 'organic_social', to: 'direct', orders: 47, net: 139_000 },
      { from: 'whatsapp_ctwa', to: 'whatsapp_ctwa', orders: 72, net: 214_000 },
    ],
    lag: [
      { label: 'Same day', orders: 512, pct: 46.1 }, { label: '1 day', orders: 188, pct: 16.9 }, { label: '2-3 days', orders: 164, pct: 14.8 },
      { label: '4-7 days', orders: 131, pct: 11.8 }, { label: '8-14 days', orders: 71, pct: 6.4 }, { label: '15-28 days', orders: 44, pct: 4.0 },
    ],
    touches: [{ touches: 0, orders: 96 }, { touches: 1, orders: 498 }, { touches: 2, orders: 287 }, { touches: 3, orders: 141 }, { touches: 4, orders: 58 }, { touches: 5, orders: 30 }],
    ctwa: { adClicks: 6_420, chatsStarted: 1_840, chatsInInbox: 1_712, orders: 168, delivered: 131, deliveredValue: 512_400 },
    labels: L,
  };
}

function customers(u) {
  const { from, days } = range(u);
  const r = rnd(days + 91);
  const series = Array.from({ length: Math.min(days, 92) }, (_, i) => {
    const newNet = Math.round(78_000 * (0.8 + r() * 0.5));
    const returningNet = Math.round(46_000 * (0.75 + r() * 0.6));
    return { date: ymd(Date.parse(from) + i * DAY), newNet, returningNet, newOrders: Math.round(newNet / 3900), returningOrders: Math.round(returningNet / 4300) };
  });
  const now = new Date();
  const cohorts = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - i), 1));
    const base = 3_900 + i * 60;
    return { cohort: d.toISOString().slice(0, 7), size: 520 + i * 38, values: Array.from({ length: 6 - i }, (_, k) => Math.round(base * (1 + k * 0.17 - k * k * 0.008))) };
  });
  return { cohorts, series, newCustomers: 612, returningShare: 37.2, ncac: 1_935, ltv90: 5_840, ltvToCac: 3.0, paybackDays: 34 };
}

function forecast() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const mo = now.getUTCMonth();
  const dim = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  const day = now.getUTCDate();
  const start = Date.UTC(y, mo, 1);
  const r = rnd(day * 13 + 5);
  const actual = Array.from({ length: day }, (_, i) => {
    const net = Math.round(128_000 * (0.8 + r() * 0.45));
    return { date: ymd(start + i * DAY), net, expected: Math.round(net * 0.95), spend: Math.round(41_000 * (0.9 + r() * 0.2)), gross: Math.round(net / 0.69) };
  });
  const metric = (key, perDay, last) => {
    const mtd = actual.reduce((a, x) => a + x[key], 0);
    const left = dim - day;
    const p50 = mtd + left * perDay;
    return {
      mtd, projected: { p10: Math.round(p50 * 0.93), p50: Math.round(p50), p90: Math.round(p50 * 1.07) },
      lastMonthTotal: last, lastMonthToDate: Math.round((last * day) / dim * 0.97),
      daily: Array.from({ length: left }, (_, i) => ({ date: ymd(start + (day + i) * DAY), mid: perDay, lo: Math.round(perDay * 0.78), hi: Math.round(perDay * 1.24) })),
    };
  };
  const sim = (campaignId, name, dailySpend, roas, b) => ({ campaignId, name, status: 'ACTIVE', a: (dailySpend * roas) / Math.pow(dailySpend, b), b, dailySpend, dailyExpected: Math.round(dailySpend * roas) });
  return {
    today: ymd(Date.now()), month: ymd(start).slice(0, 7), monthStart: ymd(start), monthEnd: ymd(Date.UTC(y, mo, dim)), currency: CUR, actual,
    net: metric('net', 131_000, 3_780_000), expected: metric('expected', 124_000, 3_590_000),
    spend: metric('spend', 41_500, 1_190_000), gross: metric('gross', 190_000, 5_470_000),
    simulator: [
      sim('120211400001', 'Lawn 3-piece | Sales | Punjab', 14_000, 3.2, 0.72),
      sim('120211400002', 'Eid edit | Sales | All Pakistan', 12_000, 2.4, 0.64),
      sim('120211400004', 'Retargeting | cart and viewers', 3_500, 4.4, 0.55),
      sim('120211400003', 'Click to WhatsApp | Karachi', 5_000, 2.8, 0.7),
      sim('7412400006', 'TikTok | Spark ads | unboxing', 6_000, 2.0, 0.6),
    ],
    calibration: {
      weeks: [
        { week: ymd(Date.now() - 63 * DAY), predicted: 812_000, actual: 798_400, errorPct: 1.7 },
        { week: ymd(Date.now() - 56 * DAY), predicted: 846_000, actual: 861_200, errorPct: -1.8 },
        { week: ymd(Date.now() - 49 * DAY), predicted: 902_000, actual: 838_100, errorPct: 7.6 },
        { week: ymd(Date.now() - 42 * DAY), predicted: 874_000, actual: 869_900, errorPct: 0.5 },
        { week: ymd(Date.now() - 35 * DAY), predicted: 921_000, actual: 897_300, errorPct: 2.6 },
      ],
      errorPct: 2.1, settleDays: 21,
    },
  };
}

function labAssets() {
  const a = (id, kind, concept, status, webPath, extra = {}) => ({ id, kind, concept, status, outputs: webPath ? { files: [{ webPath, aspect: '4:5', type: 'image' }] } : null, qa: null, error: null, cost_micros: kind === 'video' ? 3_200_000 : 180_000, created_at: iso(id % 9, 3), ...extra });
  const rows = [
    a(71, 'image', 'Noor print lawn 3-piece, daylight flat lay', 'done', T.lawn),
    a(72, 'image', 'Eid edit, embroidered kurta set on a hanger', 'done', T.eid),
    a(73, 'video', 'Try-on reel: three prints, one easy fit', 'running', null),
    a(74, 'image', 'Rose silk dupatta, three ways to wear it', 'review', T.dupatta, { qa: { ok: false, problems: ['Price on the picture does not match the store'] } }),
    a(75, 'video', 'Unboxing: open the parcel before you pay', 'failed', null, { error: 'The product photo was too small to use.' }),
    a(76, 'image', 'Customer review card, Lahore', 'done', T.review),
  ];
  return { rows, total: rows.length, page: 1 };
}

function labRanking() {
  const own = (id, name, thumb, verdict, score, m, tags) => ({ id, source: 'own', ref_id: String(id), name, thumb, metrics: m, tags, score, verdict });
  return {
    own: [
      own(1, 'Lawn 3-piece | try-on reel', T.lawn, 'winner', 88, { spend: 151_900, orders: 148, expRoas: 3.77, hookRate: 34, holdRate: 24, ctr: 1.9 }, { format: 'try_on', hook: 'problem_first', length: 'under_20s' }),
      own(2, 'Still thinking? | weekend sale', T.sale, 'fatigued', 74, { spend: 96_200, orders: 112, expRoas: 4.41, hookRate: 27, holdRate: 19, ctr: 2.4 }, { format: 'offer_card', hook: 'discount' }),
      own(3, 'Lawn 3-piece | customer review', T.review, 'promising', 69, { spend: 116_400, orders: 93, expRoas: 3.04, hookRate: 26, holdRate: 21, ctr: 1.5 }, { format: 'review', hook: 'social_proof' }),
      own(4, 'Eid edit | model walk', T.eid, 'promising', 61, { spend: 201_700, orders: 139, expRoas: 2.74, hookRate: 31, holdRate: 18, ctr: 1.4 }, { format: 'model_walk', hook: 'occasion' }),
      own(5, 'Unboxing | creator cut', T.unbox, 'testing', 48, { spend: 163_400, orders: 82, expRoas: 2.03, hookRate: 38, holdRate: 14, ctr: 1.3 }, { format: 'unboxing' }),
      own(6, 'Khaddar | studio shots', T.khaddar, 'loser', 21, { spend: 121_800, orders: 38, expRoas: 1.25, hookRate: 15, holdRate: 12, ctr: 0.8 }, { format: 'studio' }),
    ],
    competitor: [
      { id: 101, source: 'competitor', ref_id: 'c1', name: 'Zarqa Studio: "Stitched, pressed, ready"', thumb: T.kurta, metrics: { daysRunning: 64 }, tags: { format: 'try_on', hook: 'convenience' }, score: null, verdict: null },
      { id: 102, source: 'competitor', ref_id: 'c2', name: 'Sahar Prints: lawn volume 2 carousel', thumb: T.dupatta, metrics: { daysRunning: 41 }, tags: { format: 'carousel', hook: 'new_arrival' }, score: null, verdict: null },
      { id: 103, source: 'competitor', ref_id: 'c3', name: 'Zarqa Studio: mother and daughter set', thumb: T.eid, metrics: { daysRunning: 37 }, tags: { format: 'lifestyle', hook: 'occasion' }, score: null, verdict: null },
    ],
    recipe: [
      { id: 1, kind: 'recipe', text: 'Show the dress worn in the first 2 seconds. Try-on clips beat studio shots by about 2 to 1.', confidence: 0.8, pinned: false, source: 'lab', expires_at: null },
      { id: 2, kind: 'recipe', text: 'Keep videos under 20 seconds and end on "open the parcel before you pay".', confidence: 0.8, pinned: false, source: 'lab', expires_at: null },
      { id: 3, kind: 'recipe', text: 'A real customer review in the caption lifts link clicks.', confidence: 0.8, pinned: false, source: 'lab', expires_at: null },
    ],
  };
}

/* --------------------------------------------------------------- router */
export default function ads(u, ctx = {}) {
  if ((ctx.method ?? 'GET').toUpperCase() !== 'GET') return undefined;
  const p = u.pathname.replace(/^\/api/, '').replace(/\/+$/, '');
  switch (p) {
    case '/growth/catalog': return CATALOG;
    case '/growth/status': return { store: 'mariadb', clickhouse: { enabled: false, healthy: false, mirroredCompanies: 0 }, dataVersion: 412, facts: { orders: 18_420, lastBuiltAt: iso(0, -1) }, touchpoints: 51_880 };
    case '/growth/overview': return overview(u);
    case '/growth/campaigns': return { model: u.searchParams.get('model') || 'lnd', win: Number(u.searchParams.get('win')) || 7, currency: CUR, rows: adsTree() };
    case '/growth/creatives': return { model: u.searchParams.get('model') || 'lnd', currency: CUR, rows: creatives() };
    case '/growth/opportunities': return OPPORTUNITIES;
    case '/growth/brief': return BRIEF;
    case '/growth/targets': return target(u, false);
    case '/growth/targets/coach': return target(u, true);
    case '/growth/accounts': return ACCOUNTS;
    case '/growth/manage/access': return ACCESS;
    case '/growth/manage/log': return [];
    case '/growth/rules/events': return { open: 0, rows: [] };
    case '/growth/attribution': return attribution(u);
    case '/growth/reconciliation': return reconciliation(u);
    case '/growth/customers': return customers(u);
    case '/growth/forecast': return forecast();
    case '/growth-lab/assets': return labAssets();
    case '/growth-lab/lab': return labRanking();
    case '/growth-lab/overview': return labOverview();
    case '/growth-lab/actions': return labActions(u);
    case '/competitors': return competitors();
    default: return undefined;
  }
}
