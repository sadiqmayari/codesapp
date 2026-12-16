/* Sample money data for this area. Every total is built from the shared figures
   in src/data, so the pages here agree with Today, Orders and Profit. */
import { COURIERS, SHOPS } from '../../data/shop.js';

export const BANDS = [{ label: '0 to 15 days', s: '0 to 15' }, { label: '16 to 30', s: '16 to 30' }, { label: '31 to 60', s: '31 to 60' }, { label: 'Over 60', s: 'over 60' }];
export const bandOf = (d) => (d <= 15 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : 3);
const MON = ['Sep', 'Oct', 'Nov', 'Dec'];
const LEN = [30, 31, 30, 31];
/** 16 December minus d days, as people write it. */
export const dayAgo = (d) => { let m = 3; let x = 16 - d; while (x < 1) { m -= 1; x += LEN[m]; } return `${x} ${MON[m]}`; };

/* When each courier pays, and what is still with their riders. The parcels on
   the way add up to 612 and Rs 2,431,700. */
export const PAYS = {
  leopards: { next: 'Fri 18 Dec', way: [241, 962400] },
  tcs: { next: 'Thu 17 Dec', way: [164, 651900] },
  postex: { next: 'Fri 18 Dec', way: [118, 468300] },
  trax: { next: 'Tue 22 Dec', missed: 'Tue 15 Dec', way: [52, 207600] },
  mnp: { next: 'Thu 17 Dec', way: [37, 141500] },
};
export const ONWAY = Object.values(PAYS).reduce((a, x) => [a[0] + x.way[0], a[1] + x.way[1]], [0, 0]);

/* ---------------------------------------- the parcels behind each number */
const NAMES = 'Asma R.,Bilquis A.,Fahad M.,Ghazala T.,Haris N.,Irum S.,Jawad K.,Kiran L.,Laiba F.,Moiz D.,Nargis H.,Owais P.,Parveen Z.,Qasim B.,Rukhsana I.,Salman W.,Tooba E.,Umair G.,Warda C.,Yumna J.,Zeeshan V.'.split(',');
const TOWNS = ['LHE', 'KHI', 'FSD', 'ISB', 'MUX', 'RWP', 'PEW', 'GRW', 'SKT', 'HDD', 'BHV'];
const TRACK = { leopards: 'LE77401', tcs: '7790141', postex: 'PX22904', trax: 'TX50188', mnp: 'MP44103' };
const SPREAD = [1.02, 0.66, 1.42, 0.6, 0.94, 1.18, 0.78, 1.6, 0.7, 1.1, 0.86, 1.28];
/* [courier, parcels, rupees, youngest, oldest, on the statement that waits] */
const BLOCKS = {
  leopards: [[33, 133000, 61, 64], [57, 234300, 31, 60], [114, 463000, 16, 30], [198, 812000, 2, 15]],
  trax: [[60, 244000, 31, 41], [44, 177700, 16, 30]],
  tcs: [[62, 260000, 16, 23, 1], [204, 854600, 2, 15, 1]],
  mnp: [[32, 120900, 16, 19, 1], [12, 69700, 8, 15, 1], [13, 24400, 2, 7]],
  postex: [[181, 718500, 2, 12]],
};
/* The two parcels of the TCS statement that do not match. */
export const ODD = [
  { id: '61286', who: 'Saira N.', city: 'KHI', due: 3200, paid: 2700, days: 5, kind: 'less', track: '779014158211' },
  { id: '61247', who: 'Kamal D.', city: 'ISB', due: 4100, paid: 4100, days: 6, kind: 'back', track: '779014157954', backOn: 'Sat 12 Dec', by: 'Adeel' },
];
const made = {};
/** All open parcels of one courier, oldest first. Their sum is what they owe. */
export function parcelsOf(k) {
  if (made[k]) return made[k];
  let i = k.length * 7; const out = [];
  (BLOCKS[k] || []).forEach(([n, sum, lo, hi, st]) => {
    const avg = sum / n; const list = [];
    for (let j = 0; j < n; j++) { i += 1; list.push({ v: Math.round((avg * SPREAD[i % 12]) / 50) * 50, d: Math.round(hi - ((hi - lo) * j) / Math.max(1, n - 1)), i }); }
    let diff = sum - list.reduce((a, x) => a + x.v, 0);
    for (let j = 0; diff; j = (j + 1) % n) { const step = Math.sign(diff) * Math.min(50, Math.abs(diff)); if (list[j].v + step > 700) { list[j].v += step; diff -= step; } }
    list.forEach((x) => out.push({ id: String(61640 - (x.d + 3) * 46 - ((x.i * 17) % 43)), who: NAMES[(x.i * 5) % NAMES.length], city: TOWNS[(x.i * 7) % TOWNS.length], v: x.v, d: x.d, st: !!st, track: `${TRACK[k]}${String(10000 + x.i * 137).slice(-5)}` }));
  });
  if (k === 'tcs') out.push(...ODD.map((x) => ({ id: x.id, who: x.who, city: x.city, v: x.paid, d: x.days, st: true, track: x.track })));
  const seen = {};
  out.forEach((x) => { while (seen[x.id]) x.id = String(+x.id - 1); seen[x.id] = 1; });
  made[k] = out.sort((a, b) => b.d - a.d);
  return made[k];
}

/** What every courier owes, after the statements and parcels settled here. */
export function owedNow(s, m) {
  const rows = Object.keys(PAYS).map((k) => {
    const gone = k === 'tcs' ? s.statement === 'applied' : !!m.applied[k];
    const list = parcelsOf(k).filter((x) => !(gone && x.st) && !m.paid[`${k}${x.id}`]);
    const ages = [0, 0, 0, 0]; list.forEach((x) => { ages[bandOf(x.d)] += x.v; });
    return { k, ...COURIERS[k], ...PAYS[k], list, ages, owed: ages.reduce((a, b) => a + b, 0), parcels: list.length, oldest: list[0]?.d || 0, checked: gone };
  }).sort((a, b) => b.oldest - a.oldest);
  return { rows, total: rows.reduce((a, r) => a + r.owed, 0), parcels: rows.reduce((a, r) => a + r.parcels, 0), ages: [0, 1, 2, 3].map((i) => rows.reduce((a, r) => a + r.ages[i], 0)) };
}

/* ------------------------------------------------------------ statements */
/* The received ones of December add up to Rs 5,218,400 (= CASH.in, couriers). */
const S = (id, courier, span, n, net, came, x = {}) => ({ id, courier, span, n, net, came, st: 'books', month: 'December', ...x });
export const STATEMENTS = [
  S('tcs', 'tcs', '8 to 14 Dec', 268, 1004200, 'Thu 17 Dec', { st: 'new', wrong: 2, no: 'TCS-4471902', collected: 1121400, cut: [62600, 9433, 11525, 11214, 22428] }),
  S('mnp', 'mnp', '7 to 13 Dec', 44, 171300, 'Thu 17 Dec', { st: 'new', wrong: 0, no: 'MP-20714', collected: 190600, cut: [10100, 1522, 1860, 1906, 3812], bank: 100 }),
  S('leo3', 'leopards', '5 to 8 Dec', 214, 812600, '11 Dec', { st: 'applied', no: 'LP-88142' }),
  S('px2', 'postex', '4 to 10 Dec', 196, 742300, '11 Dec', { st: 'applied', no: 'PX-30551' }),
  S('tcs1', 'tcs', '1 to 7 Dec', 251, 943700, '10 Dec', { no: 'TCS-4460317' }),
  S('leo2', 'leopards', '1 to 4 Dec', 203, 768200, '8 Dec', { no: 'LP-87960' }),
  S('trax1', 'trax', '28 Nov to 4 Dec', 88, 326400, '8 Dec', { no: 'TX-11873' }),
  S('mnp1', 'mnp', '30 Nov to 6 Dec', 41, 158200, '8 Dec', { no: 'MP-20655' }),
  S('px1', 'postex', '27 Nov to 3 Dec', 178, 671900, '4 Dec', { no: 'PX-30219' }),
  S('leo1', 'leopards', '27 to 30 Nov', 221, 795100, '4 Dec', { no: 'LP-87731' }),
  S('n-leo', 'leopards', 'All of November', 893, 3312400, '6 in one', { month: 'November', many: 6, no: 'LP-NOV' }),
  S('n-tcs4', 'tcs', '24 to 30 Nov', 239, 896300, '3 Dec', { month: 'November', no: 'TCS-4448820' }),
  S('n-tcs3', 'tcs', '17 to 23 Nov', 246, 921500, '26 Nov', { month: 'November', no: 'TCS-4437214' }),
  S('n-tcs2', 'tcs', '10 to 16 Nov', 254, 947100, '19 Nov', { month: 'November', no: 'TCS-4425506' }),
  S('n-px', 'postex', 'All of November', 489, 1842300, '4 in one', { month: 'November', many: 4, no: 'PX-NOV' }),
  S('n-trax2', 'trax', '21 to 27 Nov', 84, 311200, '1 Dec', { month: 'November', no: 'TX-11690' }),
  S('n-trax1', 'trax', '14 to 20 Nov', 79, 296800, '24 Nov', { month: 'November', no: 'TX-11502' }),
];
/* A file that is read in "Add a statement" and is not in the list yet. */
export const NEWFILE = S('leo4', 'leopards', '9 to 14 Dec', 172, 648900, 'Fri 18 Dec', { st: 'new', wrong: 0, no: 'LP-88390' });

/** Collected, every cut and what reaches the bank. Always adds up. */
export function moneyOf(x) {
  let { collected, cut, bank = 0 } = x;
  if (!cut) {
    const del = x.n * 234; const fuel = x.n * 35; const gst = Math.round((del + fuel) * 0.16);
    collected = Math.round((x.net + del + fuel + gst) / 0.97);
    const inc = Math.round(collected * 0.01);
    cut = [del, fuel, gst, inc, collected - x.net - del - fuel - gst - inc];
  }
  const rows = [['Delivery', cut[0], 0], ['Fuel', cut[1], 0], bank ? ['Bank transfer', bank, 0] : null, ['Sales tax on delivery (GST)', cut[2], 1], ['Income tax', cut[3], 1], ['Sales tax held back', cut[4], 1]].filter(Boolean);
  const sum = (g) => rows.filter((r) => r[2] === g).reduce((a, r) => a + r[1], 0);
  return { collected, rows, charges: sum(0), taxes: sum(1), net: x.net };
}

/* ---------------------------------------------------------- card payouts */
/* bank = paid − fee − tax − back. The seven add up to Rs 612,900. */
const C = (id, at, n, paid, fee, tax, x = {}) => ({ id, at, n, paid, fee, tax, back: x.refund ? x.refund[2] : 0, bank: paid - fee - tax - (x.refund ? x.refund[2] : 0), st: 'books', ...x });
export const PAYOUTS = [
  C('c14', 'Mon 14 Dec', 9, 87530, 2188, 1222, { st: 'new', orders: [['61402', 'Mehreen A.', 14900], ['61388', 'Shayan T.', 12250], ['61377', 'Lubna K.', 11800], ['61371', 'Aqib R.', 10650], ['61360', 'Nimrah S.', 9450], ['61352', 'Fawad J.', 8980], ['61349', 'Hafsa O.', 7850], ['61337', 'Zubair M.', 6700], ['61330', 'Anam W.', 4950]] }),
  C('c11', 'Fri 11 Dec', 11, 103730, 2593, 1457, { st: 'new', refund: ['61109', 'Erum B.', 3200, 'Kurta came back on 8 Dec'], orders: [['61295', 'Samina Y.', 16400], ['61288', 'Daniyal H.', 13750], ['61280', 'Maliha G.', 12300], ['61274', 'Osama F.', 11150], ['61269', 'Bisma T.', 10200], ['61261', 'Rizwan L.', 9480], ['61250', 'Ayma C.', 8650], ['61244', 'Junaid P.', 7300], ['61239', 'Hina V.', 6150], ['61232', 'Sarmad E.', 4800], ['61225', 'Iqra N.', 3550]] }),
  C('c9', 'Wed 9 Dec', 8, 74240, 1856, 1034),
  C('c7', 'Mon 7 Dec', 10, 92550, 2314, 1296),
  C('c4', 'Fri 4 Dec', 12, 106830, 2671, 1499),
  C('c3', 'Thu 3 Dec', 9, 82420, 2061, 1149),
  C('c1', 'Tue 1 Dec', 10, 93800, 2345, 1315),
];

/* ---------------------------------------------- orders that disagree */
export const CASES = [
  { id: '61154', kind: 'back', courier: 'leopards', who: 'Naveed P.', city: 'MUX', v: 3700, a: ['Leopards', 'Delivered 5 Dec, paid you on 11 Dec'], b: ['Your warehouse', 'Came back on 12 Dec, scanned by Adeel'], say: 'Paid as delivered, but it came back to you on 12 Dec.', fix: 'Count it as came back', done: 'Counted as came back. Leopards takes Rs 3,700 off their next payment', blocked: true },
  { id: '61061', kind: 'late', courier: 'trax', who: 'Sehrish G.', city: 'HDD', v: 5650, a: ['Your warehouse', 'Came back on 2 Dec, scanned by Usman'], b: ['Trax', 'Delivered, paid you on 8 Dec'], say: 'It came back to you, then Trax paid for it anyway.', fix: 'Ask Trax which is right', done: 'Question for Trax copied. The case waits for their answer', blocked: true },
  { id: '61018', kind: 'short', courier: 'postex', who: 'Tanveer L.', city: 'RWP', v: 2250, a: ['PostEx', 'Paid Rs 2,250 on 4 Dec'], b: ['Your order', 'Rs 4,500 to collect, marked as paid'], say: 'PostEx paid half, but the order says it is paid.', fix: 'Move it to Paid short', done: 'Moved to Paid short' },
  { id: '60958', kind: 'back', courier: 'mnp', who: 'Uzma H.', city: 'SKZ', v: 2700, a: ['M&P', 'Delivered 1 Dec, paid you on 8 Dec'], b: ['Your warehouse', 'Came back on 9 Dec, scanned by Tariq'], say: 'Paid as delivered, but it came back to you on 9 Dec.', fix: 'Count it as came back', done: 'Counted as came back. M&P takes Rs 2,700 off their next payment', blocked: true },
];
export const KINDS = { back: 'Paid, then came back', late: 'Came back, then paid', short: 'Short, but marked paid' };

/* ------------------------------------------------------------ load sheets */
/* Today and yesterday come from the shop itself, these are the days before. */
export const OLDSHEETS = [
  ['Mon 14 Dec', [['S-2287', 'tcs', 38, '17:31'], ['S-2286', 'leopards', 57, '17:12'], ['S-2285', 'postex', 29, '16:50'], ['S-2284', 'trax', 12, '16:44']]],
  ['Sat 12 Dec', [['S-2283', 'leopards', 49, '16:25'], ['S-2282', 'tcs', 34, '16:08'], ['S-2281', 'mnp', 9, '15:55']]],
  ['Fri 11 Dec', [['S-2280', 'leopards', 52, '17:40'], ['S-2279', 'postex', 31, '17:22'], ['S-2278', 'tcs', 41, '17:05']]],
];
/** How the parcels of one load sheet were paid on the day they left. */
export function paidHow(x) {
  const card = Math.max(1, Math.round(x.n * 0.09)); const part = Math.max(1, Math.round(x.n * 0.05)); const cod = x.n - card - part;
  return { cod: [cod, cod * 4080], part: [part, part * 2350], card: [card, 0] };
}
export const SHOPNAME = SHOPS[1].label;
