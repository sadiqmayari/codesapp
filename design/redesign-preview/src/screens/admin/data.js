/* The platform as CodesApp sees it: 14 invented shops on Wed 16 December, 12:40.
   Every total on these pages is added up from here, never typed. Meher Lane is
   the sample shop of the whole preview, its figures come from data/facts.js. */
import { PLAN, SALES } from '../../data/facts.js';

export const TEAM = { you: 'Daniyal R.', all: ['Daniyal R.', 'Mina T.', 'Haris B.'] };
export const PLANS = {
  start: { id: 'start', name: 'Start', price: 6000, cur: 'Rs', contacts: 3000, people: 5, templates: 10, stores: 1, numbers: 1, has: ['WhatsApp and orders', 'Couriers', 'AI answers'], not: ['Ads', 'Payroll', 'Growth Lab'], first: true },
  growth: { id: 'growth', name: 'Growth', price: 15000, cur: 'Rs', contacts: 15000, people: 20, templates: 30, stores: 3, numbers: 2, has: ['WhatsApp and orders', 'Couriers', 'AI answers', 'Ads', 'Payroll'], not: ['Growth Lab'] },
  scale: { id: 'scale', name: 'Scale', price: 32000, cur: 'Rs', contacts: 60000, people: 60, templates: 100, stores: 10, numbers: 6, has: ['WhatsApp and orders', 'Couriers', 'AI answers', 'Ads', 'Payroll', 'Growth Lab'], not: [] },
  abroad: { id: 'abroad', name: 'Abroad', price: 60, cur: '$', contacts: 15000, people: 20, templates: 30, stores: 3, numbers: 2, has: ['WhatsApp and orders', 'AI answers', 'Ads', 'Payroll'], not: ['Couriers', 'Growth Lab'] },
};

/* orders = 1 to 16 December, msgs = messages today, ai = [answers, rupees, limit] this month */
const S = (id, no, name, city, plan, owner, o) => ({ id, no, name, city, plan, owner, st: 'live', last: 'now', store: 'Shopify', who: null, couriers: 2, c: 0.07, ...o });
export const SHOPS = [
  S('noor', 118, 'Noor Attire', 'Karachi', 'scale', 'Sana M.', { people: 41, contacts: 48200, templates: 62, orders: 4310, msgs: 1094, ai: [5210, 11040, 30000], avg: 3100, rate: 0.83, since: '4 Feb 2026', tel: '0321 ••• 7740', last: '12 min ago', couriers: 4, base: 278, stop: true }),
  S('olive', 188, 'Olive Street', 'Lahore', 'growth', 'Ahmed W.', { people: 12, contacts: 10900, templates: 19, orders: 1120, msgs: 690, ai: [3380, 8100, 10000], avg: 3000, rate: 0.86, since: '2 Aug 2026', tel: '0333 ••• 2096', base: 72 }),
  S('tiny', 167, 'Tiny Steps', 'Lahore', 'growth', 'Maryam J.', { people: 9, contacts: 8700, templates: 17, orders: 812, msgs: 412, ai: [940, 1990, 5000], avg: 2600, rate: 0.88, since: '6 Jun 2026', tel: '0302 ••• 5513', last: '3 min ago', who: 'north', base: 52 }),
  S('glow', 142, 'Glow Shelf', 'Karachi', 'scale', 'Nimra D.', { people: 36, contacts: 57400, templates: 71, orders: 3840, msgs: 2030, ai: [6100, 12900, 25000], avg: 2250, rate: 0.8, since: '10 Apr 2026', tel: '0345 ••• 3308', who: 'desk', couriers: 3, base: 247 }),
  S('zari', 131, 'Zari House', 'Faisalabad', 'scale', 'Bilal Q.', { people: 28, contacts: 31900, templates: 44, orders: 2960, msgs: 1610, ai: [2700, 5720, 20000], avg: 4900, rate: 0.84, since: '12 Mar 2026', tel: '0300 ••• 6127', last: '1 min ago', couriers: 3, base: 190 }),
  S('meher', 204, 'Meher Lane', 'Lahore', 'growth', 'Hina S.', { people: PLAN.people[0], contacts: PLAN.contacts[0], templates: PLAN.templates[0], orders: SALES.orders, msgs: 1240, ai: [PLAN.ai.answers, PLAN.ai.rs, PLAN.ai.cap], net: SALES.net, since: '10 Oct 2026', tel: '0301 ••• 9025', couriers: 5, base: 118, own: { cancelled: SALES.cancelled, shipped: SALES.shipped, delivered: SALES.delivered, back: SALES.returned, way: SALES.onway } }),
  S('saddle', 159, 'Saddle and Thread', 'Sialkot', 'growth', 'Usman F.', { people: 19, contacts: 14650, templates: 28, orders: 1490, msgs: 905, ai: [1320, 2800, 8000], avg: 5200, rate: 0.87, since: '11 May 2026', tel: '0312 ••• 4471', last: '6 min ago', base: 95 }),
  S('desert', 193, 'Desert Rose', 'Dubai', 'abroad', 'Layla H.', { people: 7, contacts: 5300, templates: 12, orders: 388, msgs: 236, ai: [690, 1460, 8000], avg: 41, cur: '$', rate: 0.92, since: '9 Aug 2026', tel: '+971 50 ••• 81', last: '22 min ago', base: 25, couriers: 0 }),
  S('blue', 176, 'Blue Door Books', 'Karachi', 'start', 'Imran V.', { people: 5, contacts: 2870, templates: 9, orders: 318, msgs: 164, ai: [0, 0, 2000], avg: 1450, rate: 0.9, since: '7 Jul 2026', tel: '0334 ••• 1260', last: '40 min ago', who: 'desk', store: 'WooCommerce', couriers: 1, base: 20 }),
  S('kettle', 211, 'Kettle and Co', 'Islamabad', 'start', 'Sadia L.', { people: 4, contacts: 2110, templates: 7, orders: 236, msgs: 128, ai: [310, 650, 2000], avg: 2900, rate: 0.89, since: '1 Nov 2026', tel: '0306 ••• 8817', last: '9 min ago', who: 'north', couriers: 1, base: 15 }),
  S('oak', 219, 'Little Oak Toys', 'Rawalpindi', 'start', 'Farhan G.', { people: 3, contacts: 1240, templates: 5, orders: 142, msgs: 71, ai: [120, 250, 2000], avg: 1900, rate: 0.85, since: '3 Nov 2026', tel: '0315 ••• 2034', last: '1 h ago', who: 'north', couriers: 1, base: 9 }),
  S('corner', 149, 'Corner Crockery', 'Gujranwala', 'start', 'Yasir N.', { st: 'paused', people: 3, contacts: 980, templates: 4, orders: 61, msgs: 0, ai: [40, 85, 2000], avg: 2400, rate: 0.79, since: '29 Apr 2026', tel: '0331 ••• 5902', last: '8 Dec', store: 'WooCommerce', couriers: 1, base: 9 }),
  S('rangeen', 226, 'Rangeen Rugs', 'Multan', 'growth', 'Zoya P.', { st: 'wait', people: 1, contacts: 0, templates: 0, orders: 0, msgs: 0, ai: [0, 0, 5000], avg: 0, rate: 0, since: 'today', tel: '0308 ••• 6645', last: '10:52', couriers: 0, base: 0, came: 'Today, 10:52', from: 'Google search', mail: true, says: 'About 60 orders a day, two people on WhatsApp.' }),
  S('moti', 227, 'Moti Jewels', 'Karachi', 'start', 'Areeba K.', { st: 'wait', people: 1, contacts: 0, templates: 0, orders: 0, msgs: 0, ai: [0, 0, 2000], avg: 0, rate: 0, since: 'today', tel: '0322 ••• 9170', last: '11:38', who: 'desk', couriers: 0, base: 0, came: 'Today, 11:38', from: 'Link of Karachi Commerce Desk', mail: false, says: 'Sells on Instagram only, wants her first shop.' }),
].map((s) => ({ ...s, net: s.net ?? s.orders * s.avg, cur: s.cur || 'Rs' }));
export const shop = (id) => SHOPS.find((x) => x.id === id) || SHOPS[0];

/* Orders per day, 3 to 16 December. Today is only half over. */
export const DAYS = ['Thu 3', 'Fri 4', 'Sat 5', 'Sun 6', 'Mon 7', 'Tue 8', 'Wed 9', 'Thu 10', 'Fri 11', 'Sat 12', 'Sun 13', 'Mon 14', 'Tue 15', 'Today'];
const WAVE = [1.02, 0.94, 1.08, 0.82, 0.74, 1.04, 1.1, 0.97, 1.03, 1.15, 0.9, 1.2, 1.28, 0.62];
const GROW = { glow: 0.035, saddle: 0.045, zari: -0.02, kettle: 0.06, blue: 0.02, desert: -0.03 };
export const pulse = (s) => WAVE.map((w, i) => {
  if (s.id === 'corner' && i > 5) return 0;
  if (i === 13 && s.id === 'noor') return Math.round(s.base * 0.31);
  if (i === 13 && s.id === 'meher') return 94;
  const own = (((i + 3) * s.no * 37) % 23) / 23 - 0.5; // every shop has its own days
  return Math.round(s.base * (w + (i === 13 ? own / 8 : own / 1.6)) * (1 + (i - 7) * (GROW[s.id] || 0)));
});

/* Noor Attire: WhatsApp messages per half hour from 6:00. After 09:38 nothing. */
export const QUIET = { got: [58, 82, 110, 142, 168, 184, 196, 154, 0, 0, 0, 0, 0, 0], norm: [60, 84, 112, 140, 166, 180, 194, 200, 198, 192, 188, 184, 190, 66] };
export const missed = Math.round(QUIET.norm.reduce((a, v, i) => a + Math.max(0, v - QUIET.got[i]), 0) / 100) * 100;

/* ------------------------------------------------------------------ bills */
const B = (id, d, plan, ai, due, st, x) => ({ no: `INV-${shop(id).no}-202612${String(d).padStart(2, '0')}`, shop: id, d, made: `${d} Dec`, plan, ai, sum: plan + ai, cur: shop(id).cur, due, st, ...x });
export const BILLS = [
  { ...B('corner', 0, 6000, 70, 5, 'late'), no: 'INV-149-20261128', made: '28 Nov', days: 11 },
  B('tiny', 6, 15000, 1740, 13, 'late', { days: 3 }),
  B('glow', 10, 32000, 11800, 17, 'open'),
  B('saddle', 11, 15000, 2560, 18, 'open'),
  B('zari', 12, 32000, 5300, 19, 'open'),
  B('kettle', 14, 6000, 480, 21, 'open'),
  B('desert', 8, 60, 4, 15, 'paid', { paid: 14 }),
  B('blue', 7, 6000, 0, 14, 'paid', { paid: 12 }),
  B('oak', 3, 6000, 190, 10, 'paid', { paid: 10 }),
  B('meher', 9, 15000, 3900, 16, 'paid', { paid: 9 }),
  B('noor', 4, 32000, 10240, 11, 'paid', { paid: 8 }),
  B('olive', 2, 15000, 4100, 9, 'paid', { paid: 5 }),
];
/* plan money a month. December is added up from the shops */
export const INCOME = { labels: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov'], rs: [138000, 153000, 153000, 168000, 180000] };
export const DOLLAR = 280;

/* ----------------------------------------------------------- plan changes */
export const ASKS = [
  { id: 'saddle', to: 'scale', at: 'Yesterday, 17:20', note: 'We hire four people for Eid. The app does not let me add them.' },
  { id: 'blue', to: 'growth', at: 'Mon 14 Dec', note: 'Nobody new can join, and I want to see the profit of each book.' },
];
export const ASKED = [
  { id: 'meher', from: 'Start', to: 'Growth', at: '10 Oct', ok: true, note: 'Moved on the same day' },
  { id: 'oak', from: 'Start', to: 'Scale', at: '20 Nov', ok: false, note: 'Too big for 140 orders a month' },
];

/* --------------------------------------------------------------- agencies */
export const AGENCIES = [
  { id: 'bright', name: 'Brightpath Media', city: 'Faisalabad', st: 'new', who: 'Rabia E.', mail: 'rabia@brightpath.example', at: 'Yesterday, 15:04', site: 'brightpath.example', says: 'We run ads for 9 clothing shops. Four of them still write orders in a notebook.', pct: 20 },
  { id: 'north', name: 'Papertrail Digital', city: 'Lahore', st: 'live', who: 'Kashif O.', mail: 'kashif@papertrail.example', pct: 20, code: 'papertrail', since: 'May 2026' },
  { id: 'desk', name: 'Karachi Commerce Desk', city: 'Karachi', st: 'live', who: 'Sehrish A.', mail: 'sehrish@kcdesk.example', pct: 15, code: 'kcdesk', since: 'April 2026' },
];
/* what an agency earned on bills its shops have paid. out = the day we sent the money */
export const EARNED = [
  { id: 'e1', ag: 'north', shop: 'oak', bill: 6190, at: '10 Dec' },
  { id: 'e2', ag: 'north', shop: 'kettle', bill: 6000, at: '16 Nov' },
  { id: 'e3', ag: 'north', shop: 'tiny', bill: 16200, at: '9 Nov' },
  { id: 'e4', ag: 'north', shop: 'oak', bill: 6000, at: '5 Nov' },
  { id: 'e5', ag: 'north', shop: 'tiny', bill: 15900, at: '10 Oct', out: '2 Nov' },
  { id: 'e6', ag: 'north', shop: 'tiny', bill: 15400, at: '11 Sep', out: '2 Nov' },
  { id: 'e7', ag: 'desk', shop: 'blue', bill: 6000, at: '12 Dec' },
  { id: 'e8', ag: 'desk', shop: 'glow', bill: 41200, at: '14 Nov' },
  { id: 'e9', ag: 'desk', shop: 'blue', bill: 6000, at: '13 Nov', out: '2 Dec' },
  { id: 'e10', ag: 'desk', shop: 'glow', bill: 39600, at: '15 Oct', out: '2 Nov' },
];

/* ----------------------------------------------------------------- orders */
export function flow(s) {
  if (s.own) return { placed: s.orders, ...s.own, wait: s.orders - s.own.cancelled - s.own.shipped };
  const cancelled = Math.round(s.orders * s.c); const shipped = Math.round(s.orders * 0.876); const way = Math.round(shipped * (s.id === 'corner' ? 0.05 : 0.248));
  const delivered = Math.round((shipped - way) * s.rate);
  return { placed: s.orders, cancelled, shipped, way, delivered, back: shipped - way - delivered, wait: s.orders - cancelled - shipped };
}
/* share of all parcels, delivered of 100 finished, the shop where it goes worst and best */
export const CARRY = [
  { k: 'tcs', share: 0.28, rate: 87, lo: ['glow', 82], hi: ['tiny', 93], holds: 9840000 },
  { k: 'leopards', share: 0.35, rate: 85, lo: ['noor', 80], hi: ['saddle', 91], holds: 13120000 },
  { k: 'postex', share: 0.17, rate: 83, lo: ['glow', 76], hi: ['blue', 90], holds: 4460000 },
  { k: 'mnp', share: 0.08, rate: 81, lo: ['corner', 74], hi: ['meher', 86], holds: 2050000 },
  { k: 'trax', share: 0.12, rate: 77, lo: ['noor', 64], hi: ['olive', 88], holds: 3970000 },
];

/* ------------------------------------------------------------------ buyers
   at: [shop, orders, kept money, came back, last order] */
export const BUYERS = [
  { id: 'b1', name: 'Ayesha K.', tel: '0301 ••• 4418', city: 'Lahore', at: [['meher', 6, 24300, 0, '16 Dec'], ['tiny', 3, 8100, 0, '2 Dec'], ['noor', 2, 7400, 1, '18 Oct']] },
  { id: 'b3', name: 'Rubina T.', tel: '0345 ••• 1196', city: 'Karachi', at: [['noor', 11, 38200, 0, '14 Dec'], ['glow', 9, 20700, 1, '15 Dec'], ['blue', 2, 3100, 0, '1 Dec']], out: 'glow' },
  { id: 'b4', name: 'Hamza I.', tel: '0312 ••• 8830', city: 'Multan', at: [['olive', 2, 0, 2, '9 Dec'], ['noor', 3, 2900, 2, '22 Nov'], ['glow', 1, 0, 1, '4 Nov']], bad: 'noor' },
  { id: 'b2', name: 'Kamal D.', tel: '0333 ••• 7012', city: 'Islamabad', at: [['zari', 4, 21800, 2, '28 Nov'], ['meher', 3, 12100, 1, '5 Dec']] },
  { id: 'b6', name: 'Waqar Z.', tel: '0321 ••• 0937', city: 'Peshawar', at: [['zari', 5, 26400, 1, '11 Dec'], ['corner', 1, 2400, 0, '3 Dec']] },
  { id: 'b5', name: 'Sofia N.', tel: '0300 ••• 6251', city: 'Lahore', at: [['saddle', 1, 14500, 0, '12 Dec']] },
  { id: 'b7', name: 'Mehreen S.', tel: '0307 ••• 5589', city: 'Faisalabad', at: [['tiny', 4, 10900, 0, '10 Dec'], ['oak', 2, 3800, 0, '8 Dec']] },
  { id: 'b8', name: 'Adnan Y.', tel: '0336 ••• 2704', city: 'Karachi', at: [['blue', 7, 11200, 0, '13 Dec']] },
];
export const CROWD = { all: 182640, buy: 121300, again: 38150, many: 9420 };

/* ----------------------------------------------------------------- history
   Written the way you would tell it. {shop} becomes a link. */
export const LOG = [
  { id: 1, day: 'Today', at: '12:31', who: 'System', kind: 'ai', shop: 'olive', t: 'saw AI cost 16 times more than usual at {shop}', more: [['Usual day', 'Rs 240'], ['Today so far', 'Rs 3,900']] },
  { id: 2, day: 'Today', at: '11:02', who: 'Mina T.', kind: 'shop', shop: 'tiny', t: 'called {shop} about the late bill', more: [['Note', 'Pays on Friday, she says'], ['Bill', 'INV-167-20261206']] },
  { id: 3, day: 'Today', at: '10:15', who: 'Papertrail Digital', kind: 'open', shop: 'kettle', t: 'opened the app of {shop}', more: [['Allowed by', 'Sadia L., 14 Nov'], ['Stayed', '18 minutes'], ['Changed', 'One message template']] },
  { id: 4, day: 'Today', at: '09:41', who: 'System', kind: 'shop', shop: 'noor', t: 'saw that Meta refuses the key of {shop}', more: [['Last message', '09:38'], ['Meta says', 'Session has expired']] },
  { id: 5, day: 'Yesterday', at: '16:48', who: 'Daniyal R.', kind: 'open', shop: 'glow', t: 'opened the app of {shop}', more: [['Reason', 'A template was refused'], ['Stayed', '6 minutes'], ['Changed', 'Nothing']] },
  { id: 6, day: 'Yesterday', at: '14:20', who: 'Daniyal R.', kind: 'ai', t: 'gave chat summaries another AI model', more: [['Before', 'Claude, careful'], ['Now', 'Claude, fast']] },
  { id: 7, day: 'Yesterday', at: '12:06', who: 'Haris B.', kind: 'buyer', t: 'erased a buyer in 2 shops because he asked', more: [['Number ends in', '4471'], ['His orders', 'Stay, without a name']] },
  { id: 8, day: 'Mon 14 December', at: '13:10', who: 'Mina T.', kind: 'bill', shop: 'desert', t: 'marked the bill of {shop} as paid, $64', more: [['Bill', 'INV-193-20261208'], ['Paid by', 'Card']] },
  { id: 9, day: 'Mon 14 December', at: '10:00', who: 'System', kind: 'bill', shop: 'kettle', t: 'made the bill for {shop}, Rs 6,480', more: [['Bill', 'INV-211-20261214'], ['Due', '21 December']] },
  { id: 10, day: 'Tue 8 December', at: '15:32', who: 'Mina T.', kind: 'bill', shop: 'noor', t: 'marked the bill of {shop} as paid, Rs 42,240', more: [['Bill', 'INV-118-20261204'], ['Paid by', 'Bank transfer']] },
  { id: 11, day: 'Tue 8 December', at: '00:10', who: 'System', kind: 'shop', shop: 'corner', t: 'paused {shop} because its bill was open for 10 days', more: [['Bill', 'INV-149-20261128'], ['Open', 'Rs 6,070']] },
];
