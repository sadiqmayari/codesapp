/* Figures and names that more than one area shows. Import them, never retype
   them, so every page of the preview tells the same story. All invented. */

/* ------------------------------------------------ sales, 1 to 16 December */
export const SALES = {
  gross: 7742000, disc: -688000, cancel: -412000, back: -428000, net: 6214000,
  orders: 1874, cancelled: 130, shipped: 1642, delivered: 1104, returned: 131, onway: 407, pieces: 3960,
  /* net per day, the last one is today at 12:40 */
  days: [352100, 388400, 341700, 402900, 371500, 318200, 296400, 398700, 421300, 366900, 389800, 432600, 378320, 495500, 547200, 312480],
  from: [{ label: 'Website', v: 2942200 }, { label: 'Sales agents', v: 2759800 }, { label: 'AI assistant', v: 512000 }],
  shops: [{ id: 'lane', label: 'Meher Lane', v: 5102000 }, { id: 'kids', label: 'Meher Kids', v: 1112000 }],
  /* net, orders, share that came back */
  cities: [['KHI', 1398000, 408, 10], ['LHE', 1274000, 376, 11], ['ISB', 652000, 187, 11], ['RWP', 447000, 131, 14], ['FSD', 421000, 128, 16], ['MUX', 336000, 104, 19], ['PEW', 292000, 91, 24], ['HDD', 248000, 78, 18], ['SKT', 217000, 66, 13], ['GRW', 205000, 64, 18], ['UET', 143000, 44, 29]],
  other: [581000, 197, 17],
};
/* net sales and profit of the last six closed months, newest last */
export const MONTHS = [['Jun', 7120000, 1182000], ['Jul', 7640000, 1346000], ['Aug', 8210000, 1498000], ['Sep', 8890000, 1611000], ['Oct', 9574000, 1874000], ['Nov', 10362000, 2140000]];

/* -------------------------------------------------- ads, 1 to 16 December */
export const ADS = {
  spend: 861000, net: 2324700, orders: 869, per: 2.7, even: 1.9, today: 54600, perToday: 2.9,
  platforms: [{ id: 'fp', label: 'Facebook and Instagram', spend: 604000, net: 1751600 }, { id: 'tt', label: 'TikTok', spend: 168000, net: 369600 }, { id: 'gg', label: 'Google', spend: 89000, net: 203500 }],
  /* per = net sales back for one rupee. Under 1.9 an ad loses money. */
  campaigns: [
    { id: 'c1', ch: 'fp', name: 'Winter shawls, wide', p: 'shawl', spend: 214000, net: 748900, per: 3.5, orders: 268, day: 14000, on: true, ctr: 2.4, seen: 2.1 },
    { id: 'c2', ch: 'fp', name: 'Khaddar throw, slow zoom', p: 'throw', spend: 126000, net: 428400, per: 3.4, orders: 104, day: 8500, on: true, ctr: 2.9, seen: 1.6 },
    { id: 'c3', ch: 'fp', name: 'Lamps, broad', p: 'lamp', spend: 98000, net: 156800, per: 1.6, orders: 24, day: 6000, on: true, ctr: 0.9, seen: 3.4 },
    { id: 'c4', ch: 'fp', name: 'Kids pyjama, parents', p: 'pyjama', spend: 92000, net: 239200, per: 2.6, orders: 96, day: 6500, on: true, ctr: 1.8, seen: 2.2 },
    { id: 'c5', ch: 'fp', name: 'WhatsApp chats, cushions', p: 'cushion', spend: 74000, net: 178300, per: 2.4, orders: 131, day: 5000, on: true, ctr: 2.1, seen: 1.9, chats: 412 },
    { id: 'c6', ch: 'tt', name: 'Mug unboxing', p: 'mug', spend: 104000, net: 249600, per: 2.4, orders: 138, day: 7500, on: true, ctr: 1.5, seen: 1.8 },
    { id: 'c7', ch: 'tt', name: 'Kurta try-on', p: 'kurta', spend: 64000, net: 120000, per: 1.9, orders: 41, day: 4000, on: true, ctr: 1.1, seen: 2.0 },
    { id: 'c8', ch: 'gg', name: 'Search: shawl, kurta', p: 'shawl', spend: 57000, net: 159600, per: 2.8, orders: 52, day: 3500, on: true, ctr: 6.2, seen: 1.2 },
    { id: 'c9', ch: 'gg', name: 'Shopping, all products', p: 'box', spend: 32000, net: 43900, per: 1.4, orders: 15, day: 2500, on: false, ctr: 0.8, seen: 1.4 },
  ],
};

/* ------------------------------------------------------- pay for November */
/* net = base + ot + com + bonus − late − away − adv. All 14 add up to 905,000,
   the same figure as Team pay in the November profit and loss. HR does not see
   the pay of an admin (Saad): HR's total is 760,000 for 13 people. Iqra joined
   on 1 December, so she is not in November. */
const P = (id, base, x = {}) => ({ id, base, ot: 0, com: 0, bonus: 0, late: 0, away: 0, adv: 0, ...x, net: base + (x.ot || 0) + (x.com || 0) + (x.bonus || 0) - (x.late || 0) - (x.away || 0) - (x.adv || 0) });
export const PAY = [
  P('saad', 145000, { admin: true }),
  P('sana', 62000, { com: 16240 }), P('nida', 58000, { com: 12880, late: 1900, lateN: 4 }), P('hamza', 60000, { com: 11460 }), P('rabia', 55000, { com: 8120, away: 5500, awayN: 3 }),
  P('bilal', 52000, { ot: 3850, otH: 11 }), P('mehwish', 48000, { away: 24000, why: 'Started on 16 November' }), P('adeel', 68000, { ot: 4250, otH: 9, adv: 10000 }),
  P('usman', 42000, { ot: 2800, otH: 10, com: 2100 }), P('tariq', 42000, { com: 1550, late: 1600, lateN: 6, away: 4200, awayN: 3 }), P('shazia', 43000, { com: 1950 }),
  P('farah', 85000, { adv: 25000 }), P('kamran', 78000, { bonus: 2000 }), P('zoya', 72000),
];
/* Attendance 1 to 16 December, one letter a day. Sundays (6, 13) are off.
   P on time · L late · A absent · V leave · H half day · O day off · N not yet */
export const ATT = {
  saad: 'PPPPPOPPPPPPOPPP', sana: 'PPPPPOPPPPPPOPPP', nida: 'PLPPPOLPPPLPOPPL', hamza: 'PPPPPOPPPAPPOPPP', rabia: 'PPPPPOPPPPPPOVVV',
  bilal: 'PPPPPOPPPPPPOPPP', mehwish: 'PPPPPOPPLPPPOPPN', adeel: 'PPPPPOPPPPPPOPPP', usman: 'PPPPPOPPPPPPOPPP', tariq: 'LPPLPOPLPPPPOPLL',
  shazia: 'PPPPPOPPPPPPOPPP', farah: 'PPPHPOPPPPPPOPPP', kamran: 'PPPPPOPPPPPPOPPP', zoya: 'PPPPPOPPPPPPOPPP', iqra: 'PPPPPOPPPPPPOPPA',
};

/* ------------------------------------------------------------ contacts */
export const CONTACTS = { all: 12480, bought: 5310, never: 7170, stop: 318, blocked: 42, newMonth: 640 };
export const SEGMENTS = [
  { id: 'vip', name: 'Best customers', n: 214, why: 'Kept more than Rs 24,000 of orders', auto: true },
  { id: 'repeat', name: 'Bought twice or more', n: 1860, why: 'Two or more orders they kept', auto: true },
  { id: 'once', name: 'Bought once', n: 3450, why: 'One order, never came back', auto: true },
  { id: 'risk', name: 'Slipping away', n: 690, why: 'No order for 62 days, they used to buy every 31', auto: true },
  { id: 'new', name: 'New this month', n: 640, why: 'First message in December', auto: true },
  { id: 'never', name: 'Asked, never bought', n: 7170, why: 'Wrote to you but have no order', auto: true },
  { id: 'returns', name: 'Sends a lot back', n: 96, why: 'More than 4 of 10 parcels came back', auto: true },
  { id: 'shawl', name: 'Bought a shawl', n: 1180, why: 'At least one block-print shawl they kept', auto: true },
  { id: 'mugnocush', name: 'Bought a mug, no cushion', n: 420, why: 'These two sell well together', auto: true },
  { id: 'wedding', name: 'Wedding season', n: 312, why: 'Tag “Wedding”, last order in 120 days' },
];

/* ------------------------------------------------- content, posts, PR */
/* st: idea · shoot · check (waits for a yes) · change · ready · out */
export const CONTENT = [
  { id: 'k1', p: 'shawl', t: 'Shawl, 4 ways to wear', by: 'Iqra', kind: 'video', dur: '0:34', st: 'check', at: '2 h' },
  { id: 'k2', p: 'lamp', t: 'Lamp at night', by: 'Iqra', kind: 'photo', n: 3, st: 'check', at: '5 h' },
  { id: 'k3', p: 'mug', t: 'Mug unboxing', by: 'Huma S.', kind: 'video', dur: '0:21', st: 'check', changed: true, at: '1 day' },
  { id: 'k4', p: 'pyjama', t: 'Kids pyjama, 5 looks', by: 'Iqra', kind: 'video', st: 'shoot', at: 'Today 14:00', place: 'Studio' },
  { id: 'k5', p: 'throw', t: 'Khaddar throw, slow zoom', by: 'Iqra', kind: 'video', dur: '0:12', st: 'out', at: '11 Dec', views: 41200, orders: 18 },
  { id: 'k6', p: 'cushion', t: 'How ajrak is printed', by: 'Zoya', kind: 'video', st: 'idea', at: 'For 22 Dec' },
  { id: 'k7', p: 'candle', t: 'Candle and tea', by: 'Iqra', kind: 'photo', n: 5, st: 'change', note: 'Less yellow, please', at: 'Yesterday' },
  { id: 'k8', p: 'kurta', t: 'Kurta in the sun', by: 'Iqra', kind: 'photo', n: 4, st: 'ready', at: 'For Thursday' },
  { id: 'k9', p: 'soap', t: 'Three soaps, one wash', by: 'Iqra', kind: 'video', dur: '0:18', st: 'ready', at: 'For Friday' },
  { id: 'k10', p: 'blocks', t: 'Blocks: tallest tower', by: 'Areej K.', kind: 'video', st: 'shoot', at: 'Waits for the video' },
];
export const CREATORS = [
  { id: 'huma', name: 'Huma S.', at: '@huma.homes', city: 'LHE', fans: 84200, got: 'Stoneware mug, Amber candle', videos: 1, of: 2, par: 'Delivered 9 Dec', o: '61390' },
  { id: 'areej', name: 'Areej K.', at: '@areej.and.two', city: 'KHI', fans: 41800, got: 'Wooden blocks', videos: 0, of: 1, par: 'Delivered 2 Dec', o: '61102', late: true },
  { id: 'maha', name: 'Maha T.', at: '@mahawears', city: 'ISB', fans: 126500, got: 'Block-print shawl', videos: 0, of: 2, par: 'With TCS, arrives today', o: '61588' },
  { id: 'nimra', name: 'Nimra Q.', at: '@nimra.cooks', city: 'LHE', fans: 23900, st: 'asks', want: 'Stoneware mug, Amber candle', of: 2 },
  { id: 'sehar', name: 'Sehar V.', at: '@seharvlogs', city: 'RWP', fans: 310400, st: 'asks', want: 'Linen kurta, Block-print shawl', of: 3 },
  { id: 'ayan', name: 'Ayan P.', at: '@ayanbuilds', city: 'FSD', fans: 9800, st: 'asks', want: 'Wooden blocks', of: 1 },
];

/* ------------------------------------------------------------- suppliers */
export const SUPPLIERS = [
  { id: 'sindh', name: 'Sindh Block Printers', city: 'HDD', makes: ['shawl', 'cushion'], days: 12, open: 1 },
  { id: 'hala', name: 'Hala Clay Works', city: 'HDD', makes: ['mug'], days: 18, open: 1 },
  { id: 'loom', name: 'Two River Looms', city: 'FSD', makes: ['throw', 'kurta', 'pyjama'], days: 15, open: 1 },
  { id: 'brass', name: 'Lantern Street Brass', city: 'KHI', makes: ['lamp'], days: 21, open: 0 },
  { id: 'small', name: 'Small Batch Goods', city: 'LHE', makes: ['soap', 'candle', 'tote', 'wallet', 'blocks'], days: 9, open: 1 },
];
/* units sold a day, used for "runs out on" */
export const PACE = { shawl: 7.4, kurta: 4.6, cushion: 10.2, mug: 8.9, lamp: 1.3, soap: 6, tote: 5.5, wallet: 2.4, throw: 3.3, candle: 4.2, pyjama: 5.1, blocks: 2.8 };

/* ------------------------------------------------------------- your plan */
export const PLAN = { name: 'Growth', price: 15000, next: '9 January', contacts: [12480, 15000], people: [15, 20], templates: [20, 30], ai: { answers: 1940, rs: 4120, cap: 10000 } };

/* -------------------------------------------- cash, 1 to 16 December */
/* in 5,831,300 − out 3,244,300 = 2,587,000 more in the bank than on 1 December.
   Bills due this week: 146,500. */
export const CASH = {
  in: [{ id: 'couriers', label: 'From couriers', v: 5218400 }, { id: 'cards', label: 'From cards', v: 612900 }],
  out: [{ id: 'suppliers', label: 'Suppliers', v: 1980000 }, { id: 'ads', label: 'Ads', v: 861000 }, { id: 'adtax', label: 'Tax on ads', v: 137800 }, { id: 'bills', label: 'Rent and bills', v: 265500 }],
  due: [{ label: 'Internet', v: 34500, on: 'Fri 18 Dec' }, { label: 'Rent, second half', v: 112000, on: 'Sun 20 Dec' }],
};
/* paid short by couriers: 7 parcels, Rs 38,150 (= F.short) */
export const SHORT = [
  { id: '60877', courier: 'leopards', due: 9300, paid: 0, at: '28 Nov', who: 'Rehana S.', city: 'LHE' },
  { id: '60902', courier: 'leopards', due: 8150, paid: 0, at: '29 Nov', who: 'Usama K.', city: 'FSD' },
  { id: '60931', courier: 'leopards', due: 7900, paid: 3950, at: '30 Nov', who: 'Nadia B.', city: 'RWP' },
  { id: '60815', courier: 'trax', due: 5650, paid: 0, at: '26 Nov', who: 'Faiza M.', city: 'SKT' },
  { id: '60840', courier: 'trax', due: 3450, paid: 0, at: '27 Nov', who: 'Asad W.', city: 'GRW' },
  { id: '61020', courier: 'postex', due: 8500, paid: 4250, at: '3 Dec', who: 'Hamid R.', city: 'MUX' },
  { id: '61044', courier: 'mnp', due: 3400, paid: 0, at: '4 Dec', who: 'Sumbul T.', city: 'HDD' },
];
