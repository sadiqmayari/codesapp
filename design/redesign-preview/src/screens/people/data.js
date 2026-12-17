/* Sample data for people pages. Agrees with data/shop.js and data/facts.js. Invented. */

import { who } from '../../data/shop.js';

/* ---------------------------------------------------------------- people */
/* buys = orders they kept · ltv = rupees kept · back = parcels that came back
   days = days since the last order · p = products they kept · neu = first wrote in December */
const C = (id, name, city, ch, x = {}) => ({ id, name, city, ch, buys: 0, ltv: 0, back: 0, days: null, p: [], tags: [], phone: '0300 ••• 0000', ...x });
export const PEOPLE_LIST = [
  C('ayesha', 'Ayesha K.', 'LHE', 'wa', { phone: '0316 ••• 1676', buys: 3, ltv: 7900, days: 0, p: ['shawl', 'mug', 'kurta', 'cushion'], tags: ['Wedding'], wrote: '2 min ago', open: 21 }),
  C('imran', 'Imran S.', 'KHI', 'wa', { phone: '0345 ••• 1598', buys: 1, ltv: 4100, days: 2, p: ['throw'], wrote: '9 min ago', open: 19 }),
  C('fatima', 'Fatima R.', 'GRW', 'wa', { phone: '0321 ••• 1544', buys: 4, ltv: 18600, back: 1, days: 5, p: ['shawl', 'candle'], tags: ['Wedding'], wrote: '20 min ago', open: 23 }),
  C('hania', 'Hania W.', 'LHE', 'ig', { phone: '0301 ••• 4418', neu: true, wrote: '28 min ago', open: 22 }),
  C('omar', 'Omar F.', 'KHI', 'wa', { phone: '0333 ••• 1681', buys: 2, ltv: 21400, days: 0, p: ['lamp', 'cushion'], wrote: '51 min ago', open: 20 }),
  C('danish', 'Danish P.', 'KHI', 'wa', { phone: '0312 ••• 1688', buys: 1, ltv: 2700, back: 1, days: 41, p: ['candle'], wrote: '1 h ago', open: 17 }),
  C('rabail', 'Rabail M.', 'ISB', 'fb', { phone: 'Messenger only', neu: true, wrote: '1 h ago', open: 13 }),
  C('adnan', 'Adnan Q.', 'ISB', 'wa', { phone: '0334 ••• 1488', buys: 5, ltv: 33900, days: 4, p: ['lamp', 'throw', 'mug', 'candle'], wrote: '2 h ago', open: 15 }),
  C('samreen', 'Samreen I.', 'FSD', 'wa', { phone: '0345 ••• 7720', buys: 2, ltv: 7200, days: 62, p: ['shawl', 'throw'], wrote: 'Yesterday', open: 11 }),
  C('talha', 'Talha Y.', 'PEW', 'wa', { phone: '0313 ••• 2290', buys: 1, ltv: 3450, days: 38, p: ['kurta'], wrote: 'Yesterday' }),
  C('komal', 'Komal Z.', 'LHE', 'ig', { phone: '0302 ••• 6615', buys: 1, ltv: 1990, days: 27, p: ['pyjama'], wrote: 'Yesterday' }),
  C('mehreen', 'Mehreen S.', 'KHI', 'wa', { phone: '0331 ••• 9034', buys: 7, ltv: 46800, days: 19, p: ['shawl', 'lamp', 'cushion', 'soap'], tags: ['Wedding', 'VIP'], wrote: '4 Dec' }),
  C('usama', 'Usama D.', 'RWP', 'wa', { phone: '0322 ••• 5107', buys: 6, ltv: 29400, days: 74, p: ['kurta', 'wallet'], wrote: '3 Oct' }),
  C('noreen', 'Noreen A.', 'LHE', 'wa', { phone: '0300 ••• 3861', buys: 8, ltv: 52150, days: 11, p: ['throw', 'shawl', 'mug'], tags: ['VIP'], wrote: '6 Dec' }),
  C('waleed', 'Waleed K.', 'MUX', 'wa', { phone: '0306 ••• 4471', buys: 2, ltv: 5900, back: 3, days: 33, p: ['cushion'], wrote: '14 Nov' }),
  C('sania', 'Sania B.', 'SKT', 'ig', { phone: '0344 ••• 8812', buys: 3, ltv: 9650, days: 88, p: ['shawl', 'soap'], tags: ['Wedding'], wrote: '19 Sep' }),
  C('furqan', 'Furqan L.', 'KHI', 'wa', { phone: '0335 ••• 7096', buys: 1, ltv: 1400, days: 51, p: ['mug'], stop: true, wrote: '27 Oct' }),
  C('eman', 'Eman R.', 'ISB', 'wa', { phone: '0311 ••• 2254', neu: true, wrote: '12 Dec' }),
  C('shahzad', 'Shahzad N.', 'GRW', 'wa', { phone: '0307 ••• 9943', buys: 1, ltv: 2550, days: 45, p: ['mug', 'candle'], wrote: '1 Nov' }),
  C('hafsa', 'Hafsa J.', 'LHE', 'wa', { phone: '0323 ••• 6608', buys: 4, ltv: 26700, days: 29, p: ['lamp', 'mug', 'candle'], wrote: '18 Nov' }),
];
/* the same number everywhere, except for the pairs below that are about numbers */
PEOPLE_LIST.forEach((c) => { if (!['samreen', 'hafsa', 'waleed', 'rabail'].includes(c.id)) c.phone = who(c.name).phone; });
export const phoneOf = (name) => PEOPLE_LIST.find((c) => c.name === name)?.phone || who(name).phone;
/** A person made from a name and a city, for lists longer than the sample. */
const CHS = ['wa', 'wa', 'ig', 'wa', 'fb', 'wa'];
export const mk = (name, city, i) => C(`p-${name.toLowerCase().replace(/[^a-z]/g, '')}`, name, city, CHS[i % 6], { phone: `03${(i * 7) % 40 + 10} ••• ${1000 + (i * 1373) % 9000}`, buys: 1 + (i * 5) % 3, ltv: 1450 + (i * 2650) % 9800, days: 12 + (i * 9) % 70, p: [['shawl'], ['mug'], ['lamp', 'candle'], ['kurta']][i % 4], wrote: `${1 + (i * 7) % 28} Nov` });
/** What “Show more” loads. */
export const MORE_PEOPLE = [['Lubna E.', 'KHI'], ['Asif N.', 'LHE'], ['Mahira C.', 'KHI'], ['Saad U.', 'LHE'], ['Anum P.', 'KHI'], ['Rizwan T.', 'RWP'], ['Sidra M.', 'FSD'], ['Haris J.', 'ISB'], ['Nimra A.', 'LHE'], ['Faisal B.', 'MUX'], ['Zainab H.', 'KHI'], ['Kashif R.', 'GRW'], ['Iqra S.', 'LHE'], ['Moiz D.', 'KHI'], ['Laiba N.', 'ISB'], ['Yasir W.', 'SKT'], ['Areeba F.', 'LHE'], ['Junaid G.', 'RWP'], ['Sehrish O.', 'KHI'], ['Bilquis K.', 'HDD']].map(([n, c], i) => mk(n, c, i));
/** Who is in an automatic group. The same rule as the sentence beside it. */
export const inGroup = {
  vip: (c) => c.ltv > 24000, repeat: (c) => c.buys >= 2, once: (c) => c.buys === 1, risk: (c) => c.buys >= 2 && c.days >= 62, new: (c) => c.neu, never: (c) => !c.buys,
  returns: (c) => c.back && c.back / (c.back + c.buys) > 0.4, shawl: (c) => c.p.includes('shawl'), mugnocush: (c) => c.p.includes('mug') && !c.p.includes('cushion'), wedding: (c) => c.tags.includes('Wedding') && c.days < 120, stop: (c) => c.stop,
};
/* what went out last to each group, and what came of it */
export const LAST_SENT = { vip: ['Early look at the winter shawls', '9 days ago', 41], repeat: ['Amber candle, two for Rs 2,600', '16 days ago', 63], once: ['Rs 200 off your second order', '23 days ago', 58], risk: null, new: null, never: ['Pay when it comes', '12 days ago', 71], returns: null, shawl: null, mugnocush: null, wedding: ['Gift wrap is free this week', '5 days ago', 22] };

/* ------------------------------------------------------------- templates */
export const TPL = [
  { id: 'question', label: 'Order question', t: (v) => `Hi ${v.name || '____'}, we have a question about ${v.about || '____'}. Can you reply here?`, asks: ['name', 'about'], kind: 'Service', rs: 4 },
  { id: 'back', label: 'Back in stock', t: (v) => `Hi ${v.name || '____'}, the ${(v.prod || '____').toLowerCase()} you asked for is back in stock. Reply YES and we keep one for you.`, asks: ['name', 'prod'], kind: 'Offer', rs: 14, pic: true },
  { id: 'cart', label: 'Finish your order', t: (v) => `Hi ${v.name || '____'}, you left something in your cart. Reply here and we place the order for you, cash on delivery.`, asks: ['name'], kind: 'Service', rs: 4 },
  { id: 'hello', label: 'Say hello', t: (v) => `Hi ${v.name || '____'}, this is ${v.me} from Meher Lane. How can I help you?`, asks: ['name'], kind: 'Service', rs: 4 },
];

/* ----------------------------------------------------------------- calls */
/* dir: in · out   res: talk · missed · none (nobody picked up)  */
export const CALLS = [
  { id: 'k1', name: 'Tahira J.', o: '61590', dir: 'in', res: 'missed', at: '12:22', ago: '18 min', chat: null, n: 2, city: 'LHE' },
  { id: 'k2', name: 'Fatima R.', o: '61544', dir: 'out', res: 'none', at: '11:48', by: 'Sana', chat: 'fatima', city: 'GRW', out: 'No answer', note: 'Phone was off. She wrote at 12:20.' },
  { id: 'k3', name: 'Omar F.', o: '61681', dir: 'in', res: 'talk', at: '11:31', len: '1 min 52', by: 'Sana', chat: 'omar', city: 'KHI', out: 'Pays by card', note: 'Wants to pay by card. Link sent.' },
  { id: 'k4', name: 'Ayesha K.', o: '61676', dir: 'out', res: 'talk', at: '10:38', len: '2 min 04', by: 'Sana', chat: 'ayesha', city: 'LHE', out: 'Confirmed', note: 'Wedding on Saturday. Wants it before Friday.' },
  { id: 'k5', name: 'Amna Z.', o: '61629', dir: 'in', res: 'missed', at: '10:31', fixed: { by: 'Nida', at: '10:40', len: '1 min 48' }, city: 'ISB', out: 'Asked for the delivery day' },
  { id: 'k6', name: 'Noor F.', o: '61655', dir: 'out', res: 'none', at: '10:05', by: 'Bilal', city: 'HDD', out: 'No answer', note: 'Second try. Rings, nobody picks up.' },
  { id: 'k7', name: 'Junaid T.', o: '61670', dir: 'out', res: 'talk', at: '09:13', len: '1 min 20', by: 'Sana', city: 'FSD', out: 'Confirmed' },
];
export const CALLS_Y = [
  { id: 'y1', name: 'Maryam I.', o: '61652', dir: 'out', res: 'talk', at: '17:42', len: '2 min 31', by: 'Bilal', city: 'RWP', out: 'Confirmed' },
  { id: 'y2', name: 'Noor F.', o: '61655', dir: 'out', res: 'none', at: '16:10', by: 'Bilal', city: 'HDD', out: 'No answer' },
  { id: 'y3', name: '0308 ••• 7741', dir: 'in', res: 'missed', at: '15:26', fixed: { by: 'Hamza', at: '15:29', len: '0 min 41' }, out: 'Wrong number' },
];

/* -------------------------------------------------------------- comments */
/* kind: ask · bad · nice · spam.   ad: campaign name when it is an ad */
export const COMMENTS = [
  { id: 'm1', kind: 'bad', ch: 'tt', who: 'Saira K.', t: 'Mine came with a crack and nobody answers me', ago: 52, p: 'mug', post: 'Mug unboxing', ad: true, dur: '0:21', ai: 'We are sorry, Saira. Please write us your order number on WhatsApp and we send you a new mug.' },
  { id: 'm2', kind: 'ask', ch: 'ig', who: 'Asma J.', t: 'Quetta mein cash on delivery hai?', ago: 38, p: 'shawl', post: 'Winter shawls', ad: true, ai: 'Ji haan! Quetta mein rider ko cash dein. Delivery Rs 250, about 4 days.' },
  { id: 'm3', kind: 'ask', ch: 'fb', who: 'Nazia P.', t: 'Price please? Is it also in red?', ago: 14, p: 'shawl', post: 'Winter shawls', ad: true, ai: 'The shawl is Rs 2,450 and delivery is Rs 250. Right now we have it in indigo only.' },
  { id: 'm4', kind: 'ask', ch: 'tt', who: 'Fahad G.', t: 'Can I put it in the microwave?', ago: 9, p: 'mug', post: 'Mug unboxing', ad: true, dur: '0:21', ai: null },
  { id: 'm5', kind: 'ask', ch: 'yt', who: 'Rukhsana B.', t: 'Where can I buy this throw?', ago: 6, p: 'throw', post: 'Khaddar throw, slow zoom', dur: '0:12', ai: 'On our website, or write us on WhatsApp. The rust throw is Rs 3,850, you pay on delivery.' },
];
export const COMMENTS_DONE = [
  { id: 'd1', kind: 'nice', ch: 'ig', who: 'Maheen T.', t: 'Got mine today, the colour is beautiful', ago: 95, p: 'shawl', post: 'Winter shawls', ad: true, re: 'Thank you, Maheen! Wear it well.', by: 'Nida' },
  { id: 'd2', kind: 'ask', ch: 'fb', who: 'Jawad S.', t: 'Delivery time for Multan?', ago: 130, p: 'lamp', post: 'Lamp at night', re: 'About 3 days to Multan.', by: 'AI' },
  { id: 'd3', kind: 'spam', ch: 'fb', who: 'Easy Money 24', t: 'Earn from home, write me now', ago: 160, p: 'lamp', post: 'Lamp at night', hidden: true },
];

/* ------------------------------------------------------------- team chat */
export const ONLINE = ['saad', 'sana', 'nida', 'hamza', 'bilal', 'adeel', 'usman', 'shazia', 'farah', 'kamran', 'tariq', 'zoya'];
/* by: a person id · k: text voice img order chat best */
export const TEAM_MSGS = [
  { by: 'app', k: 'best', at: '09:00' },
  { by: 'hina', t: 'Good morning. This week nothing to Peshawar with Trax, please. Use TCS.', at: '09:12', seen: 14 },
  { by: 'adeel', k: 'voice', s: 11, text: 'The Leopards van comes at four today, not at five.', at: '11:20' },
  { by: 'usman', k: 'img', p: 'blocks', t: 'Only 5 sets of blocks left on shelf E3', at: '11:42' },
  { by: 'bilal', k: 'order', o: '61698', t: 'Address has no street. Does anyone know her?', at: '11:56' },
  { by: 'nida', q: ['Bilal', 'Order #61698, Hira L.'], t: 'She also writes on Instagram. I ask her.', at: '11:58' },
  { by: 'hina', t: 'Thank you both. 18 parcels to go, then lunch.', at: '12:10', seen: 9 },
  { by: 'sana', k: 'chat', c: 'danish', t: 'Can someone take Danish? I am on a call.', at: '12:24' },
  { by: 'adeel', t: 'Van is 30 minutes late. We can still add parcels until 4:20.', at: '12:31' },
];
export const DMS = {
  usman: { un: 1, at: '12:18', m: [['me', 'How many blocks are left?', '11:30', 'read'], ['usman', 'Five sets. One more order and the shelf is empty.', '12:18']] },
  sana: { at: '11:52', m: [['sana', 'Omar paid by card, his order can go out.', '11:49'], ['me', 'Very good, book it.', '11:52', 'read']] },
  saad: { at: '11:05', m: [['saad', 'Leopards owes us since 60 days for 133,000. I call them today.', '10:58'], ['me', 'Please do, and write down who you spoke to.', '11:05', 'deliv']] },
  farah: { at: '10:20', m: [['farah', 'The TCS statement is here, 268 parcels.', '10:20']] },
  nida: { at: 'Yesterday', m: [['nida', 'May I take 24 to 26 December off? Wedding in the family.', 'Yesterday 17:31'], ['me', 'Please add it under Requests, then I say yes.', 'Yesterday 17:40', 'read']] },
  bilal: { at: 'Yesterday', m: [['me', 'Thank you for staying late.', 'Yesterday 20:12', 'read']] },
  kamran: { at: 'Mon', m: [['kamran', 'November pay is ready for you to look at.', 'Mon 15:02']] },
};

/* ------------------------------------------------------------ duplicates */
export const PAIRS = [
  { id: 'd1', why: 'Same number, written two ways', a: { name: 'Samreen I.', phone: '0345 ••• 7720', as: 'From WhatsApp', orders: 2, chats: 1, notes: 1, ltv: 7200, last: 'Yesterday', tags: 'Repeat buyer' }, b: { name: 'Samreen Iqb.', phone: '+92 345 ••• 7720', as: 'From your old list', orders: 1, chats: 0, notes: 2, ltv: 1900, last: 'March', tags: 'Wholesale' } },
  { id: 'd2', why: 'Gave the same number on Instagram', a: { name: 'Hafsa J.', phone: '0323 ••• 6608', as: 'From WhatsApp', orders: 4, chats: 1, notes: 0, ltv: 26700, last: '18 Nov', tags: 'None' }, b: { name: 'hafsa.makes', phone: '0323 ••• 6608', as: 'From Instagram', orders: 0, chats: 1, notes: 1, ltv: 0, last: '2 Dec', tags: 'From an ad' } },
  { id: 'd3', why: 'Same name and street, two numbers', a: { name: 'Waleed K.', phone: '0306 ••• 4471', as: 'From WhatsApp', orders: 2, chats: 1, notes: 1, ltv: 5900, last: '14 Nov', tags: 'None' }, b: { name: 'Waleed K.', phone: '0315 ••• 0926', as: 'From Shopify', orders: 1, chats: 0, notes: 0, ltv: 1450, last: '2 Sep', tags: 'None' }, maybe: true },
];
