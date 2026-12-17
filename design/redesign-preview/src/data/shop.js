/* One invented shop. Names, numbers and couriers' results are sample data.
   Figures agree across screens: change them here, never inside a screen. */
export const TODAY = 'Wed 16 Dec';
export const SHOPS = [{ id: 'all', label: 'Both shops' }, { id: 'lane', label: 'Meher Lane' }, { id: 'kids', label: 'Meher Kids' }];
export const CITY = { LHE: 'Lahore', KHI: 'Karachi', ISB: 'Islamabad', RWP: 'Rawalpindi', FSD: 'Faisalabad', MUX: 'Multan', PEW: 'Peshawar', UET: 'Quetta', SKT: 'Sialkot', GRW: 'Gujranwala', HDD: 'Hyderabad', BHV: 'Bahawalpur', SGI: 'Sargodha', SKZ: 'Sukkur', ABT: 'Abbottabad' };
export const COURIERS = {
  leopards: { name: 'Leopards', logo: 'leopards.png', owed: 1642300, oldest: 64, parcels: 402, rate: 84, days: 3.1, ages: [812000, 463000, 234300, 133000] },
  tcs: { name: 'TCS', logo: 'tcs.png', owed: 1121400, oldest: 23, parcels: 268, rate: 87, days: 2.6, ages: [861400, 260000, 0, 0] },
  postex: { name: 'PostEx', logo: 'postex.png', dark: true, owed: 718500, oldest: 12, parcels: 181, rate: 81, days: 3.4, ages: [718500, 0, 0, 0] },
  trax: { name: 'Trax', logo: 'trax.png', owed: 421700, oldest: 41, parcels: 104, rate: 78, days: 3.9, ages: [0, 177700, 244000, 0] },
  mnp: { name: 'M&P', logo: 'mnp.png', owed: 215000, oldest: 19, parcels: 57, rate: 80, days: 3.6, bad: 'Password expired', ages: [94100, 120900, 0, 0] },
  rocket: { name: 'Rocket', logo: 'rocket.png', owed: 0, oldest: 0, parcels: 0, rate: 0, days: 0, off: true, ages: [0, 0, 0, 0] },
  rapidxpk: { name: 'RapidXpk', logo: 'rapidxpk.png', dark: true, owed: 0, oldest: 0, parcels: 0, rate: 0, days: 0, off: true, ages: [0, 0, 0, 0] },
  dex: { name: 'DEX', logo: 'dex.png', owed: 0, oldest: 0, parcels: 0, rate: 0, days: 0, off: true, ages: [0, 0, 0, 0] },
};
/* share delivered per city, the basis for the suggested courier */
export const RATES = {
  LHE: { leopards: 88, tcs: 86, postex: 83, trax: 79, mnp: 81 }, KHI: { tcs: 91, postex: 88, leopards: 82, trax: 80, mnp: 77 }, ISB: { tcs: 90, leopards: 87, postex: 80, trax: 76, mnp: 82 },
  RWP: { leopards: 86, tcs: 85, postex: 79, trax: 74, mnp: 80 }, FSD: { leopards: 85, postex: 82, tcs: 81, trax: 77, mnp: 73 }, MUX: { postex: 84, leopards: 81, tcs: 80, trax: 70, mnp: 75 },
  PEW: { tcs: 79, leopards: 76, mnp: 72, postex: 69, trax: 66 }, UET: { tcs: 74, leopards: 70, mnp: 64, postex: 61, trax: 58 }, SKT: { leopards: 87, tcs: 84, postex: 80, trax: 75, mnp: 78 },
  GRW: { leopards: 83, tcs: 82, postex: 78, trax: 74, mnp: 71 }, HDD: { tcs: 83, postex: 81, leopards: 77, trax: 72, mnp: 70 }, BHV: { postex: 80, leopards: 78, tcs: 77, trax: 69, mnp: 71 },
  SGI: { leopards: 82, tcs: 79, postex: 74, trax: 71, mnp: 70 }, SKZ: { tcs: 71, leopards: 68, postex: 66, trax: 60, mnp: 62 }, ABT: { tcs: 85, leopards: 82, mnp: 79, postex: 73, trax: 70 },
};
/** The courier a new parcel goes with. One we cannot log in to is never picked. */
export const bestFor = (city) => Object.entries(RATES[city] || RATES.LHE).filter(([k]) => !COURIERS[k].bad).sort((a, b) => b[1] - a[1])[0][0];

export const PRODUCTS = [
  { id: 'shawl', title: 'Block-print shawl', variant: 'Indigo', price: 2450, cost: 890, art: 'shawl', c: ['#3B5BA5', '#E9E3D2'], sku: 'ML-SHW-IND', shelf: 'A3', on: 64, held: 9, sold: 118, shop: 'lane' },
  { id: 'kurta', title: 'Linen kurta', variant: 'Sand, M', price: 3200, cost: 1240, art: 'kurta', c: ['#D8C3A0', '#A88B5E'], sku: 'ML-KRT-SND-M', shelf: 'B1', on: 22, held: 7, sold: 74, shop: 'lane' },
  { id: 'cushion', title: 'Ajrak cushion cover', variant: 'Red', price: 950, cost: 310, art: 'cushion', c: ['#A63D40', '#1D3557'], sku: 'ML-CSH-RED', shelf: 'C2', on: 140, held: 18, sold: 163, shop: 'lane' },
  { id: 'mug', title: 'Stoneware mug', variant: 'Sea blue', price: 1150, cost: 420, art: 'mug', c: ['#3E8E9E', '#CBE3E4'], sku: 'ML-MUG-BLU', shelf: 'C4', on: 11, held: 6, sold: 142, shop: 'lane' },
  { id: 'lamp', title: 'Brass table lamp', variant: 'Small', price: 5900, cost: 2650, art: 'lamp', c: ['#B8872F', '#EBD9B0'], sku: 'ML-LMP-S', shelf: 'D1', on: 9, held: 2, sold: 21, shop: 'lane' },
  { id: 'soap', title: 'Rose soap', variant: 'Set of 3', price: 780, cost: 240, art: 'soap', c: ['#D98FA3', '#F4D9DF'], sku: 'ML-SOP-3', shelf: 'C5', on: 230, held: 12, sold: 96, shop: 'lane' },
  { id: 'tote', title: 'Canvas tote', variant: 'Natural', price: 1350, cost: 480, art: 'tote', c: ['#CDBB98', '#5F7A61'], sku: 'ML-TOT-NAT', shelf: 'A5', on: 0, held: 3, sold: 88, shop: 'lane' },
  { id: 'wallet', title: 'Embroidered wallet', variant: 'Plum', price: 1690, cost: 610, art: 'wallet', c: ['#6E4A7E', '#D9B8C4'], sku: 'ML-WLT-PLM', shelf: 'A6', on: 47, held: 4, sold: 39, shop: 'lane' },
  { id: 'throw', title: 'Khaddar throw', variant: 'Rust', price: 3850, cost: 1520, art: 'throw', c: ['#B5573A', '#E8C9A8'], sku: 'ML-THR-RST', shelf: 'B4', on: 31, held: 5, sold: 52, shop: 'lane' },
  { id: 'candle', title: 'Amber candle', variant: '200 g', price: 1450, cost: 460, art: 'candle', c: ['#8C6A4F', '#F0E3CF'], sku: 'ML-CND-AMB', shelf: 'C6', on: 58, held: 6, sold: 67, shop: 'lane' },
  { id: 'pyjama', title: 'Kids pyjama set', variant: '4 to 5 years', price: 1990, cost: 720, art: 'pyjama', c: ['#7CA6C9', '#F2D17B'], sku: 'MK-PYJ-45', shelf: 'E1', on: 36, held: 8, sold: 81, shop: 'kids' },
  { id: 'blocks', title: 'Wooden blocks', variant: '24 pieces', price: 2750, cost: 1080, art: 'blocks', c: ['#C25B4E', '#4F8A8B'], sku: 'MK-BLK-24', shelf: 'E3', on: 5, held: 4, sold: 44, shop: 'kids' },
];
export const prod = (id) => PRODUCTS.find((p) => p.id === id);
/* One address and one phone per person. Known ones are written down, the rest
   is made from the name, so it is the same on every screen. */
const hash = (t) => [...t].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 99991, 7);
const HOME = {
  'Ayesha K.': ['House 41, Street 9', '0316 ••• 1676'], 'Hania W.': ['House 12, Street 4', '0301 ••• 4418'], 'Hira L.': ['House 12', '0302 ••• 1698'],
  'Imran S.': ['Flat 6, Block 13D', '0345 ••• 1598'], 'Fatima R.': ['House 7, Street 22', '0321 ••• 1544'], 'Omar F.': ['Flat 302, Sea Breeze', '0333 ••• 1681'], 'Danish P.': ['House C-84', '0312 ••• 1688'],
  'Adnan Q.': ['House 19, Street 30', '0334 ••• 1488'], 'Samreen I.': ['House 5, Street 11', '0345 ••• 7720'], 'Talha Y.': ['House 33, Street 2', '0313 ••• 2290'], 'Komal Z.': ['House 60, Street 17', '0302 ••• 6615'], 'Waleed K.': ['House 14, Street 6', '0333 ••• 4471'],
};
const home = (name) => { const h = hash(name); return HOME[name] || [`House ${3 + (h % 94)}, Street ${1 + (h % 27)}`, `03${h % 5}${(h >> 3) % 10} ••• ${1000 + ((h * 7) % 9000)}`]; };
const O = (id, lane, age, name, city, area, items, x = {}) => {
  const sub = items.reduce((a, [p, q]) => a + prod(p).price * q, 0);
  const ship = sub >= 6000 ? 0 : 250;
  const off = x.off || 0;
  const total = sub - off + ship;
  return { id, lane, age, name, city, area, items, sub, ship, off, total, mode: 'cod', adv: 0, shop: prod(items[0][0]).shop, phone: home(name)[1], at: 'Today 10:42', ...x, courier: x.courier || bestFor(city) };
};
/** What the courier collects at the door. */
export const due = (o) => (o.mode === 'paid' ? 0 : o.total - (o.adv || 0));
/** Area and city, for one line. */
export const place = (o) => [o.area, CITY[o.city]].filter(Boolean).join(', ');
/** How a paid order was paid. */
export const PAID = { card: 'Paid by card', bank: 'Paid by bank', cash: 'Paid in cash' };
export const paidText = (o) => PAID[o.paidBy || 'card'];
export const itemsText = (o) => o.items.map(([p, q]) => `${q} × ${prod(p).title}`).join(', ');

const ORDERS = [
  /* waiting for a yes */
  O('61712', 'confirm', '6 min', 'Mahnoor A.', 'LHE', 'Johar Town, Block G', [['cushion', 4], ['candle', 1]], { say: 'Confirmation sent, no reply yet', sent: '6 min ago', chat: 'mahnoor' }),
  O('61709', 'confirm', '48 min', 'Waqas H.', 'GRW', 'Model Town', [['kurta', 2]], { say: 'Confirmation sent, no reply yet', sent: '46 min ago' }),
  O('61701', 'confirm', '3 h', 'Shahid N.', 'PEW', 'Hayatabad Phase 3', [['throw', 1], ['mug', 2]], { say: 'No reply for 3 hours', tone: 'wait', call: true }),
  O('61694', 'confirm', '5 h', 'Kiran B.', 'SGI', 'Satellite Town', [['shawl', 1]], { say: 'Not on WhatsApp. Call to confirm', tone: 'stop', call: true, nowa: true }),
  O('61688', 'confirm', '7 h', 'Danish P.', 'KHI', 'North Nazimabad, Block H', [['lamp', 1]], { say: 'Asked to cancel on WhatsApp', tone: 'stop', cancel: true, chat: 'danish' }),
  O('61655', 'confirm', '1 day', 'Noor F.', 'HDD', 'Latifabad Unit 7', [['pyjama', 2], ['blocks', 1]], { say: 'Called twice, no answer', tone: 'wait', call: true, tries: 2 }),
  /* ready to book */
  O('61676', 'book', '2 h', 'Ayesha K.', 'LHE', 'DHA Phase 5', [['shawl', 1], ['mug', 1]], { say: 'Confirmed on WhatsApp 10:42', chat: 'ayesha' }),
  O('61681', 'book', '2 h', 'Omar F.', 'KHI', 'Clifton, Block 4', [['lamp', 1], ['cushion', 2]], { mode: 'paid', say: 'Paid by card', chat: 'omar' }),
  O('61679', 'book', '3 h', 'Sadia M.', 'ISB', 'F-10/3', [['throw', 1], ['candle', 2]], { mode: 'adv', adv: 2000, say: 'Advance received' }),
  O('61673', 'book', '3 h', 'Nimra S.', 'KHI', 'Gulistan-e-Johar, Block 10', [['candle', 2]], { say: 'Confirmed on WhatsApp 09:40', lock: 'Bilal' }),
  O('61670', 'book', '4 h', 'Junaid T.', 'FSD', 'Madina Town', [['kurta', 1], ['wallet', 1]], { say: 'Confirmed by Sana 09:15' }),
  O('61668', 'book', '4 h', 'Zainab Q.', 'MUX', 'Bosan Road', [['cushion', 6]], { say: 'Confirmed on WhatsApp 08:58' }),
  O('61661', 'book', '6 h', 'Ali R.', 'SKT', 'Cantt', [['pyjama', 3]], { say: 'Confirmed on WhatsApp 07:31' }),
  O('61652', 'book', '1 day', 'Maryam I.', 'RWP', 'Bahria Town Phase 7', [['shawl', 2], ['soap', 2]], { say: 'Confirmed by Bilal yesterday', tone: 'wait' }),
  O('61640', 'book', '1 day', 'Hassan G.', 'UET', 'Jinnah Town', [['throw', 2]], { say: 'Returned 2 parcels before. Check first', tone: 'wait', risk: true }),
  /* booked, waiting for a load sheet */
  O('61634', 'dispatch', '1 day', 'Rida S.', 'LHE', 'Gulberg III', [['mug', 4]], { courier: 'leopards', track: 'LE7740218841' }),
  O('61631', 'dispatch', '1 day', 'Faisal W.', 'SKT', 'Defence Road', [['kurta', 1]], { courier: 'leopards', track: 'LE7740218856' }),
  O('61629', 'dispatch', '1 day', 'Amna Z.', 'ISB', 'G-11/2', [['lamp', 1]], { courier: 'tcs', track: '779014462318' }),
  O('61625', 'dispatch', '1 day', 'Yasir D.', 'KHI', 'PECHS Block 6', [['shawl', 1], ['candle', 1]], { courier: 'tcs', track: '779014462325' }),
  O('61620', 'dispatch', '1 day', 'Bushra E.', 'MUX', 'Gulgasht Colony', [['candle', 3]], { courier: 'postex', track: 'PX2290457713' }),
  /* with the courier */
  O('61598', 'way', '2 days', 'Imran S.', 'KHI', 'Gulshan-e-Iqbal 13D', [['throw', 1]], { courier: 'tcs', track: '779014461907', scan: 'Out for delivery, Karachi', ofd: true, chat: 'imran' }),
  O('61590', 'way', '2 days', 'Tahira J.', 'LHE', 'Wapda Town', [['cushion', 2], ['soap', 1]], { courier: 'leopards', track: 'LE7740218512', scan: 'Arrived at Lahore' }),
  O('61583', 'way', '3 days', 'Nabeel C.', 'ABT', 'Jinnahabad', [['blocks', 1]], { courier: 'tcs', track: '779014461733', scan: 'On the road to Abbottabad' }),
  O('61577', 'way', '3 days', 'Saima V.', 'BHV', 'Model Town A', [['kurta', 2]], { courier: 'postex', track: 'PX2290456902', scan: 'Arrived at Bahawalpur', mode: 'adv', adv: 1500 }),
  O('61561', 'way', '4 days', 'Rehan O.', 'PEW', 'University Town', [['wallet', 1], ['soap', 1]], { courier: 'tcs', track: '779014461520', scan: 'Waiting at Peshawar', tone: 'wait' }),
  /* stuck */
  O('61544', 'problem', '5 days', 'Fatima R.', 'GRW', 'Satellite Town', [['shawl', 1], ['candle', 1]], { courier: 'leopards', track: 'LE7740217730', kind: 'advice', say: 'Nobody picked up the phone', tone: 'stop', chat: 'fatima' }),
  O('61539', 'problem', '5 days', 'Arslan B.', 'FSD', 'Peoples Colony', [['lamp', 1]], { courier: 'trax', track: 'TX501882014', kind: 'advice', say: 'Customer wants it on Friday', tone: 'stop' }),
  O('61698', 'problem', '4 h', 'Hira L.', 'KHI', '', [['mug', 2], ['cushion', 2]], { kind: 'address', say: 'The address has no street or area', tone: 'wait' }),
  O('61533', 'problem', '6 days', 'Kashif U.', 'SKZ', 'Barrage Colony', [['throw', 1]], { courier: 'tcs', track: '779014460991', kind: 'tried', say: 'Tried once: door was locked', tone: 'wait' }),
  O('61502', 'problem', '8 days', 'Sobia N.', 'MUX', 'Shah Rukn-e-Alam', [['kurta', 1]], { courier: 'postex', track: 'PX2290455120', kind: 'back', say: 'Refused at the door. Coming back', tone: 'stop' }),
  /* done today */
  O('61488', 'done', '4 days', 'Adnan Q.', 'ISB', 'E-11/4', [['lamp', 1]], { courier: 'tcs', track: '779014460702', scan: 'Delivered 11:20', chat: 'adnan' }),
  O('61479', 'done', '4 days', 'Mariam T.', 'LHE', 'Askari 11', [['shawl', 1], ['soap', 2]], { courier: 'leopards', track: 'LE7740216908', scan: 'Delivered Monday 14 Dec', doneAt: 'Mon 10:55' }),
  O('61471', 'done', '5 days', 'Babar K.', 'RWP', 'Chaklala Scheme 3', [['pyjama', 2]], { courier: 'leopards', track: 'LE7740216855', scan: 'Delivered yesterday', doneAt: 'Tue 16:31' }),
];
/* orders that exist but are not listed in the sample */
const MORE = { confirm: 17, book: 35, dispatch: 33, way: 607, problem: 32, done: 85, archived: 18400, cancelled: 1211 };
/* out of the way: finished, or called off */
const PAST = [
  O('61663', 'cancelled', '1 day', 'Tooba S.', 'RWP', 'Saddar', [['mug', 2]], { say: 'She cancelled on WhatsApp', when: 'Yesterday', by: 'Sana' }),
  O('61647', 'cancelled', '1 day', 'Zeeshan M.', 'KHI', 'Malir Cantt', [['kurta', 1]], { say: 'Ordered twice, this is the second one', when: 'Yesterday', by: 'Bilal' }),
  O('61455', 'archived', '7 days', 'Rimsha A.', 'LHE', 'Model Town', [['shawl', 1]], { courier: 'tcs', track: '779014460218', say: 'Delivered, TCS paid you', when: 'Wed 9 Dec' }),
  O('61412', 'archived', '9 days', 'Kamil D.', 'KHI', 'Bahadurabad', [['lamp', 1]], { courier: 'postex', track: 'PX2290453310', mode: 'paid', say: 'Delivered, paid by card', when: 'Mon 7 Dec' }),
  O('61361', 'cancelled', '11 days', 'Huda V.', 'MUX', 'Cantt', [['cushion', 2]], { courier: 'trax', track: 'TX501880912', say: 'Came back, refused at the door', when: 'Tue 15 Dec', by: 'Adeel' }),
  O('61351', 'archived', '12 days', 'Nazish P.', 'ISB', 'G-9/1', [['throw', 1], ['candle', 1]], { courier: 'tcs', track: '779014459077', say: 'Delivered, TCS paid you', when: 'Fri 4 Dec' }),
  O('61298', 'archived', '14 days', 'Owais R.', 'LHE', 'Garden Town', [['wallet', 1]], { say: 'Picked up in your shop, no courier', when: 'Wed 2 Dec' }),
  O('60912', 'archived', '61 days', 'Ayesha K.', 'LHE', 'DHA Phase 5', [['cushion', 2]], { courier: 'leopards', track: 'LE7740198206', say: 'Delivered, Leopards paid you', when: 'Fri 16 Oct' }),
  O('60104', 'archived', '114 days', 'Ayesha K.', 'LHE', 'DHA Phase 5', [['kurta', 1], ['mug', 2]], { courier: 'tcs', track: '779013988417', say: 'Delivered, TCS paid you', when: 'Mon 24 Aug' }),
];

const CHATS = [
  { id: 'ayesha', name: 'Ayesha K.', city: 'LHE', ch: 'wa', at: '12:38', wait: 18, unread: 2, by: 'Sana', order: '61676', win: 21, buys: 3, back: 0, ltv: 7900, add: ['mug', 1], last: 'Aur ek mug bhi add kar dein, same address',
    msgs: [
      { by: 'c', t: 'Assalam o alaikum, indigo shawl available hai?', at: '10:21' },
      { by: 't', who: 'Sana', t: 'Wa alaikum salam! Yes, it is in stock. Rs 2,450, delivery Rs 250.', at: '10:24', tick: 'read' },
      { by: 't', who: 'Sana', k: 'img', p: 'shawl', t: 'Block-print shawl, indigo', at: '10:24', tick: 'read' },
      { by: 'c', t: 'Perfect. Cash on delivery. House 41, Street 9, DHA Phase 5, Lahore', at: '10:31' },
      { by: 't', who: 'Sana', k: 'order', o: '61676', at: '10:36', tick: 'read' },
      { by: 'c', k: 'btn', t: 'Confirm order', at: '10:42' },
      { by: 'sys', t: 'Ayesha confirmed order #61676', at: '10:42' },
      { by: 'c', k: 'voice', s: 14, at: '12:36', text: 'Can you send it by Friday? There is a wedding on Saturday.' },
      { by: 'c', t: 'Aur ek mug bhi add kar dein, same address', at: '12:38' },
    ], ai: 'Ji zaroor! Sea blue mug Rs 1,150 hai. Same address par bhej dein? Friday tak pohanch jayega.' },
  { id: 'imran', name: 'Imran S.', city: 'KHI', ch: 'wa', at: '12:31', wait: 25, unread: 1, by: 'Sana', order: '61598', win: 19, buys: 1, back: 0, ltv: 4100, last: 'Parcel kab aaye ga?',
    msgs: [{ by: 't', who: 'CodesApp', k: 'tpl', t: 'Your parcel #61598 is on the way with TCS.', at: 'Mon 16:02', tick: 'read' }, { by: 'c', t: 'Parcel kab aaye ga?', at: '12:31' }], ai: 'Your parcel is out for delivery in Karachi today with TCS.' },
  { id: 'fatima', name: 'Fatima R.', city: 'GRW', ch: 'wa', also: 'Nida', at: '12:20', wait: 36, unread: 1, order: '61544', win: 23, buys: 4, back: 1, ltv: 18600, last: 'Mera phone band tha, please dobara bhej dein',
    msgs: [{ by: 'c', t: 'Mera phone band tha, please dobara bhej dein', at: '12:20' }], ai: 'No problem. We have asked Leopards to deliver again tomorrow. Please keep your phone on.' },
  { id: 'hania', name: 'Hania W.', city: 'LHE', ch: 'ig', at: '12:12', wait: 44, unread: 3, pri: true, win: 22, buys: 0, back: 0, ltv: 0, last: 'Ok, 1 lamp please. House 12, Street 4, Johar Town', msgs: [
    { by: 'c', k: 'img', p: 'lamp', t: 'Is this one available?', at: '11:52' },
    { by: 't', who: 'Nida', t: 'Yes it is! Rs 5,900, delivery is Rs 250.', at: '11:57', tick: 'read' },
    { by: 'c', t: 'Can I pay when it comes?', at: '12:09' },
    { by: 'c', t: 'Ok, 1 lamp please. House 12, Street 4, Johar Town Block J, Lahore. 0301 ••• 4418', at: '12:11' },
    { by: 'c', t: 'And is it okay as a gift?', at: '12:12' },
  ], ai: 'Yes, you pay the rider in cash. We wrap it as a gift for free. I will place your order now: 1 small brass lamp, Rs 6,150 with delivery.',
    draft: { name: 'Hania W.', phone: '0301 ••• 4418', street: 'House 12, Street 4', area: 'Johar Town Block J', city: 'LHE', items: [['lamp', 1]], note: 'Gift wrap' } },
  { id: 'omar', name: 'Omar F.', city: 'KHI', ch: 'wa', at: '11:58', wait: 0, unread: 0, by: 'Sana', order: '61681', win: 20, buys: 2, back: 0, ltv: 21400, last: 'You: Payment received, thank you!', msgs: [{ by: 'c', t: 'کارڈ سے ادائیگی کر دی ہے', ur: 1, at: '11:49' }, { by: 't', who: 'Sana', t: 'Payment received, thank you!', at: '11:58', tick: 'read' }] },
  { id: 'danish', name: 'Danish P.', city: 'KHI', ch: 'wa', at: '11:40', wait: 76, unread: 1, order: '61688', win: 17, buys: 1, back: 1, ltv: 2700, last: 'Cancel order', msgs: [{ by: 't', who: 'CodesApp', k: 'tpl', t: 'Please confirm your order #61688: Brass table lamp, Rs 6,150 cash on delivery.', at: '05:31', tick: 'read' }, { by: 'c', k: 'btn', t: 'Cancel order', at: '11:40' }], ai: 'Is there a problem with the order? We can change the delivery day or the colour if that helps.' },
  { id: 'mahnoor', name: 'Mahnoor A.', city: 'LHE', ch: 'wa', at: '11:32', wait: 0, unread: 0, by: 'AI', order: '61712', win: 23, buys: 0, back: 0, ltv: 0, last: 'AI: Please confirm your order #61712', msgs: [{ by: 'ai', t: 'Please confirm your order #61712: 4 Ajrak cushion covers and an amber candle, cash on delivery.', at: '11:32', tick: 'sent' }] },
  { id: 'adnan', name: 'Adnan Q.', city: 'ISB', ch: 'wa', at: '11:24', wait: 0, unread: 0, by: 'Nida', order: '61488', win: 15, buys: 5, back: 0, ltv: 33900, last: 'Lamp mil gaya, bohat khoobsurat hai', typed: 'Shukriya Adnan! Kya hum aap ki', msgs: [{ by: 'c', t: 'Lamp mil gaya, bohat khoobsurat hai', at: '11:24' }] },
  { id: 'rabail', name: 'Rabail M.', city: 'ISB', ch: 'fb', at: '11:15', wait: 101, unread: 2, win: 13, buys: 0, back: 0, ltv: 0, last: 'Do you ship to Bani Gala?', msgs: [{ by: 'c', t: 'Do you ship to Bani Gala?', at: '11:15' }], ai: 'Yes, we deliver to Bani Gala in 2 to 3 days. Delivery is Rs 250.' },
  { id: 'samreen', name: 'Samreen I.', city: 'FSD', ch: 'wa', at: '10:44', wait: 0, unread: 0, by: 'Hamza', win: 11, buys: 2, back: 0, ltv: 7200, last: 'You: The rust throw is back in stock', msgs: [{ by: 'c', t: 'Rust throw kab aaye ga?', at: '10:31' }, { by: 't', who: 'Hamza', t: 'The rust throw is back in stock', at: '10:44', fail: 'WhatsApp was not reachable at 10:44' }] },
  { id: 'talha', name: 'Talha Y.', city: 'PEW', ch: 'wa', at: 'Yesterday', wait: 0, unread: 0, by: 'Nida', win: 0, buys: 1, back: 0, ltv: 3450, last: 'Thanks, will order next month', msgs: [{ by: 'c', t: 'Thanks, will order next month', at: 'Yesterday 09:14' }] },
  { id: 'komal', name: 'Komal Z.', city: 'LHE', ch: 'ig', at: 'Yesterday', wait: 0, unread: 0, by: 'Rabia', win: 0, buys: 1, back: 0, ltv: 1990, last: 'You: Size chart attached', msgs: [{ by: 't', who: 'Rabia', t: 'Size chart attached', at: 'Yesterday 11:20', tick: 'read' }] },
];
/* st: in · late · out (not in yet) · leave · absent · none (owner) */
export const PEOPLE = [
  { id: 'hina', name: 'Hina M.', role: 'Owner', st: 'none' },
  { id: 'saad', name: 'Saad R.', role: 'Admin', st: 'in', t: '9:22', shift: '9:30 to 18:30', pay: 145000 },
  { id: 'sana', name: 'Sana R.', role: 'Sales agent', st: 'in', t: '9:27', shift: '9:30 to 18:30', pay: 62000, orders: 214, net: 862300, conv: 41, ret: 12, pts: 1840, com: 18460 },
  { id: 'nida', name: 'Nida F.', role: 'Sales agent', st: 'late', t: '9:58', shift: '9:30 to 18:30', pay: 58000, orders: 181, net: 747900, conv: 36, ret: 15, pts: 1510, com: 14220 },
  { id: 'hamza', name: 'Hamza Y.', role: 'Sales agent', st: 'in', t: '9:30', shift: '9:30 to 18:30', pay: 60000, orders: 172, net: 651200, conv: 33, ret: 21, pts: 1395, com: 12980 },
  { id: 'rabia', name: 'Rabia L.', role: 'Sales agent', st: 'leave', shift: '9:30 to 18:30', pay: 55000, orders: 126, net: 498400, conv: 29, ret: 17, pts: 980, com: 9310 },
  { id: 'bilal', name: 'Bilal A.', role: 'Order desk', st: 'in', t: '8:55', shift: '9:00 to 18:00', pay: 52000, pts: 1220 },
  { id: 'mehwish', name: 'Mehwish D.', role: 'Order desk', st: 'out', shift: '13:00 to 21:00', pay: 48000, pts: 1105 },
  { id: 'adeel', name: 'Adeel K.', role: 'Dispatch lead', st: 'in', t: '9:04', shift: '9:00 to 18:00', pay: 68000, pts: 1640 },
  { id: 'usman', name: 'Usman T.', role: 'Packer', st: 'in', t: '9:11', shift: '9:00 to 18:00', pay: 42000, packed: 42, pts: 1480 },
  { id: 'tariq', name: 'Tariq J.', role: 'Packer', st: 'late', t: '9:41', shift: '9:00 to 18:00', pay: 42000, packed: 31, pts: 1190 },
  { id: 'shazia', name: 'Shazia B.', role: 'Packer', st: 'in', t: '8:58', shift: '9:00 to 18:00', pay: 43000, packed: 39, pts: 1410 },
  { id: 'farah', name: 'Farah N.', role: 'Finance', st: 'in', t: '9:18', shift: '9:30 to 18:30', pay: 85000 },
  { id: 'kamran', name: 'Kamran S.', role: 'HR', st: 'in', t: '9:01', shift: '9:00 to 18:00', pay: 78000 },
  { id: 'zoya', name: 'Zoya H.', role: 'Content lead', st: 'in', t: '10:02', shift: 'Flexible, 8 h', pay: 72000 },
  { id: 'iqra', name: 'Iqra P.', role: 'Designer', st: 'absent', shift: '10:00 to 19:00', pay: 60000 },
];
export const person = (id) => PEOPLE.find((p) => p.id === id);
export const staff = PEOPLE.filter((p) => p.st !== 'none');

/* headline figures used on more than one screen */
export const F = {
  today: { net: 312480, gross: 386200, orders: 94, delta: 8, hours: [['00:00', 4200, 3100], ['02:00', 1200, 900], ['04:00', 0, 1500], ['06:00', 6800, 5200], ['08:00', 38400, 31200], ['10:00', 121300, 98700], ['12:00', 140580, 88900], ['14:00', null, 104300], ['16:00', null, 96200], ['18:00', null, 118400], ['20:00', null, 132600], ['22:00', null, 61200]] },
  month: { name: 'December', net: 6214000, target: 11500000, pace: 12040000, day: 16, days: 31 },
  owed: { total: 4118900, parcels: 1012, ages: [['0 to 15 days', 2486000], ['16 to 30', 1021600], ['31 to 60', 478300], ['Over 60', 133000]] },
  short: { total: 38150, n: 7 },
  ads: { today: 54600, month: 861000, per: 2.9 },
  pnl: { month: 'November 2026', gross: 13482000, disc: -1206000, returns: -1914000, net: 10362000, cogs: -3954000, courier: -842000, fees: -61000, ads: -1638000, adtax: -262000, pack: -148000, pay: -905000, rent: -412000, profit: 2140000, margin: 20.7, prev: 1874000, orders: 2986, back: 431 },
};

/** Everything about one customer: give an order, a ticket or a name.
 *  n = orders so far, back = how many came back, spent = what they paid for and kept. */
export const who = (o) => {
  const name = typeof o === 'string' ? o : o.name; const [street, phone] = home(name); const h = hash(name);
  const c = CHATS.find((x) => x.name === name);
  const risk = name === 'Hassan G.'; const before = risk ? 2 : h % 4 === 0 ? 2 : h % 3 === 0 ? 1 : 0; const back = risk ? 2 : 0;
  const got = ORDERS.concat(PAST).filter((x) => x.name === name && ['done', 'archived'].includes(x.lane)).reduce((a, x) => a + x.total, 0);
  const past = Array.from({ length: before - back }, (_, i) => PRODUCTS[(h + i * 5) % PRODUCTS.length].price + 250).reduce((a, v) => a + v, 0);
  return { name, street, phone, n: c ? Math.max(1, c.buys) : before + 1, back: c ? c.back : back, spent: c ? c.ltv : past + got };
};
/** The chat of a customer, made on the spot when there was none. */
export const chatOf = (store, o) => {
  const c = store.get().chats.find((x) => x.name === o.name); if (c) return c.id;
  const id = `w-${o.name.toLowerCase().replace(/[^a-z]/g, '')}`; const w = who(o);
  store.set((s) => ({ chats: [...s.chats, { id, name: o.name, city: o.city, ch: 'wa', at: 'Yesterday', wait: 0, unread: 0, win: 0, closed: true, order: o.id, buys: w.n, back: w.back, ltv: w.spent, last: 'Order message sent', msgs: [{ by: 't', who: 'CodesApp', k: 'tpl', t: `Please confirm your order #${o.id}: ${itemsText(o)}.`, at: 'Yesterday', tick: 'read' }] }] }));
  return id;
};

/* A product made in the preview lives until the preview starts again. */
export const addProduct = (x) => { PRODUCTS.unshift({ held: 0, sold: 0, shelf: 'B2', isNew: true, ...x }); };
const clean = () => { for (let i = PRODUCTS.length - 1; i >= 0; i -= 1) if (PRODUCTS[i].isNew) PRODUCTS.splice(i, 1); };

export const initShop = () => (clean(), {
  orders: ORDERS.map((o) => ({ ...o })),
  more: { ...MORE }, past: PAST.map((o) => ({ ...o })),
  hold: 3, /* somebody is booking these right now, one of them is in the sample */
  stuck: { advice: 10, address: 5, tried: 8, back: 9 }, /* what the unlisted problems are */
  wait: { leopards: 13, tcs: 9, postex: 7, trax: 3, mnp: 1 }, /* unlisted parcels per courier without a load sheet */
  badSheet: { courier: 'postex', at: 'Today 12:10', why: 'PostEx did not answer' },
  chats: CHATS.map((c) => ({ ...c, msgs: [...c.msgs] })),
  packed: 42, toPack: 18,
  sheets: [
    { id: 'S-2291', courier: 'leopards', n: 46, at: 'Today 11:05', by: 'Adeel' },
    { id: 'S-2290', courier: 'tcs', n: 31, at: 'Today 10:48', by: 'Adeel' },
    { id: 'S-2289', courier: 'postex', n: 22, at: 'Yesterday 17:20', by: 'Adeel' },
    { id: 'S-2288', courier: 'leopards', n: 51, at: 'Yesterday 17:02', by: 'Adeel' },
  ],
  requests: [
    { id: 'r1', who: 'nida', kind: 'Leave', text: '24 to 26 Dec, family wedding', sub: 'Paid leave, 6 days left', at: '1 h' },
    { id: 'r2', who: 'tariq', kind: 'Fix a day', text: 'Mon 14 Dec: left at 18:20, forgot to check out', sub: 'The day closed on its own at 18:00', at: '3 h' },
    { id: 'r3', who: 'iqra', kind: 'Leave', text: 'Today, unwell', sub: 'Sick leave', at: '4 h' },
  ],
  payroll: 'draft', statement: 'new', out: false,
});

/* ---- counts and changes ---- */
export const lane = (s, k) => s.orders.filter((o) => o.lane === k).length + (s.more[k] || 0);
export const waiting = (s) => s.chats.filter((c) => c.unread).length + 11;
export const order = (s, id) => s.orders.find((o) => o.id === id) || s.past.find((o) => o.id === id) || s.orders.find((o) => o.id === '61676');
/** What can be booked in one go: not what a colleague has open, not what needs a look first. */
export const bookable = (s) => Math.max(0, lane(s, 'book') - s.hold - s.orders.filter((o) => o.lane === 'book' && o.risk).length);
/** Whom to answer next: the one this agent should not let wait any longer. */
export const nextChat = (s) => s.chats.find((c) => c.unread && c.pri) || s.chats.find((c) => c.unread) || s.chats[0];
export const chat = (s, id) => s.chats.find((c) => c.id === id) || s.chats[0];
export const patchOrder = (store, id, x) => store.set((s) => ({ orders: s.orders.map((o) => (o.id === id ? { ...o, ...x } : o)) }));
let seq = 0;
export const trackNo = (c) => { seq += 1; return { leopards: `LE77402${18900 + seq}`, tcs: `7790144${62400 + seq}`, postex: `PX22904${57800 + seq}` }[c] || `TX5018${82100 + seq}`; };
export const act = {
  confirm: (store, id, by = 'you') => patchOrder(store, id, { lane: 'book', say: `Confirmed by ${by} just now`, tone: undefined }),
  book: (store, id, courier) => {
    const o = order(store.get(), id); const k = courier || o.courier; const track = trackNo(k);
    patchOrder(store, id, { lane: 'dispatch', courier: k, track, say: undefined, tone: undefined, kind: undefined, risk: undefined });
    return track;
  },
  move: (store, id, to, x = {}) => patchOrder(store, id, { lane: to, ...x }),
  bookAll: (store, risky) => store.set((s) => { const keep = Math.min(s.more.book, Math.max(0, s.hold - s.orders.filter((o) => o.lane === 'book' && o.lock).length)); return {
    orders: s.orders.map((o) => (o.lane === 'book' && !o.lock && (risky || !o.risk) ? { ...o, lane: 'dispatch', track: trackNo(o.courier), say: undefined, tone: undefined } : o)),
    more: { ...s.more, dispatch: s.more.dispatch + s.more.book - keep, book: keep },
  }; }),
  send: (store, id, m) => store.set((s) => ({ chats: s.chats.map((c) => (c.id === id ? { ...c, msgs: [...c.msgs, { by: 't', who: 'You', at: 'now', tick: 'sent', ...m }], unread: 0, wait: 0, at: 'now', last: `You: ${m.t || 'Order sent'}`, by: c.by || 'You' } : c)) })),
  newOrder: (store, x) => {
    const id = String(61713 + store.get().orders.filter((o) => +o.id > 61712).length);
    const o = O(id, 'book', 'now', x.name, x.city, x.area, x.items, { say: 'Created from the chat', chat: x.chat, mode: x.mode || 'cod', adv: x.adv || 0, at: 'Just now' });
    store.set((s) => ({ orders: [o, ...s.orders] }));
    return id;
  },
};
