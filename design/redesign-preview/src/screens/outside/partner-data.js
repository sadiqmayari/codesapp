/* One invented agency with six invented shops. What the agency earns is
   agreed per agency: the amounts here are samples. */
export const AGENCY = { name: 'Northlight Studio', me: 'Rida N.', mail: 'rida@example.com', link: 'apps.codentra.pk/register?agency=northlight' };
const PLAN = { start: { name: 'Start', price: 6000, earn: 1200, contacts: 3000, people: 5, templates: 10 }, growth: { name: 'Growth', price: 15000, earn: 3000, contacts: 15000, people: 20, templates: 30 }, scale: { name: 'Scale', price: 32000, earn: 6400, contacts: 60000, people: 60, templates: 100 } };

/* orders: the last 14 days, oldest first. tone: stop (broken) · wait (look at it) · none */
export const SHOPS = [
  { id: 'kettle', name: 'Blue Kettle', owner: 'Sarah N.', city: 'Lahore', plan: 'growth', open: true, tone: 'stop', why: 'WhatsApp lost since yesterday, 18:20', say: 'Since yesterday, 18:20. New messages do not arrive, and no order can be confirmed.', act: 'Help Sarah connect again', orders: [21, 24, 19, 26, 23, 28, 25, 22, 27, 24, 29, 26, 12, 4], contacts: 9120, people: 8, templates: 14, sent: 4210, ai: 830, seen: '20 minutes ago', off: ['WhatsApp'] },
  { id: 'kite', name: 'Paper Kite Kids', owner: 'Hamid A.', city: 'Multan', plan: 'start', open: true, tone: 'stop', why: 'Bill of Rs 6,000 is 2 days late', say: 'The December bill was due on Monday. After 3 days the shop can be paused.', act: 'Remind Hamid', orders: [6, 8, 7, 5, 9, 8, 6, 7, 10, 8, 7, 9, 8, 5], contacts: 1890, people: 3, templates: 6, sent: 910, ai: 0, seen: 'yesterday', off: [], late: true },
  { id: 'thimble', name: 'Thread and Thimble', owner: 'Amina W.', city: 'Faisalabad', plan: 'start', open: true, tone: 'wait', why: 'No order for 3 days', say: 'Before that there were about 11 a day.', act: 'Ask Amina what happened', orders: [10, 12, 11, 13, 9, 12, 11, 10, 12, 11, 8, 0, 0, 0], contacts: 2410, people: 4, templates: 8, sent: 120, ai: 0, seen: '3 days ago', off: [] },
  { id: 'clay', name: 'Clay Corner', owner: 'Bilquis T.', city: 'Karachi', plan: 'scale', open: true, why: '62 orders yesterday', say: 'Orders are up on the week before.', orders: [44, 47, 51, 49, 46, 55, 58, 52, 54, 57, 60, 59, 62, 31], contacts: 38400, people: 26, templates: 41, sent: 18900, ai: 5200, seen: '2 minutes ago', off: [] },
  { id: 'saffron', name: 'Saffron Shelf', owner: 'Dawood I.', city: 'Islamabad', plan: 'growth', open: false, why: '18 orders yesterday', say: 'Dawood has switched off your access to the shop.', orders: [15, 17, 14, 18, 16, 19, 17, 15, 20, 18, 17, 19, 18, 9], contacts: 6700, people: 9, templates: 12, sent: 3340, ai: 410, seen: '1 hour ago', off: [] },
  { id: 'lanterns', name: 'Two Lanterns', owner: 'Mina J.', city: 'Peshawar', plan: 'start', fresh: true, why: 'Signed up today. CodesApp is looking at it', say: 'Signed up today at 10:14. CodesApp looks at new shops within one working day.', orders: [], contacts: 0, people: 1, templates: 0, sent: 0, ai: 0, seen: 'today', off: ['WhatsApp', 'Online shop', 'Couriers'] },
].map((s) => ({ ...s, p: PLAN[s.plan] }));
export const shop = (id) => SHOPS.find((s) => s.id === id) || SHOPS[0];

/* st: owed (the client paid, you are paid next) · paid · void (bill cancelled) · open (client has not paid) */
export const EARN = [
  { month: 'December', rows: [['clay', '11 Dec', 'owed'], ['saffron', '8 Dec', 'owed'], ['kettle', '5 Dec', 'owed'], ['thimble', '2 Dec', 'owed'], ['kite', null, 'open']] },
  { month: 'November', paid: '5 Dec', ref: 'NL-2611', rows: [['clay', '11 Nov', 'paid'], ['saffron', '8 Nov', 'paid'], ['kettle', '6 Nov', 'paid'], ['thimble', '3 Nov', 'paid'], ['kite', '9 Nov', 'paid']] },
  { month: 'October', paid: '5 Nov', ref: 'NL-2610', rows: [['clay', '12 Oct', 'paid'], ['saffron', '9 Oct', 'paid'], ['kettle', '7 Oct', 'paid'], ['thimble', null, 'void']] },
].map((m) => ({ ...m, rows: m.rows.map(([id, at, st]) => ({ id, at, st, s: shop(id), v: shop(id).p.earn, bill: shop(id).p.price })) }));
export const sum = (st) => EARN.flatMap((m) => m.rows).filter((r) => r.st === st).reduce((a, r) => a + r.v, 0);

export const TEAM = [
  { id: 'rida', name: 'Rida N.', mail: 'rida@example.com', role: 'Owner', seen: 'Now' },
  { id: 'kashan', name: 'Kashan V.', mail: 'kashan@example.com', role: 'Member', seen: 'today 11:05' },
  { id: 'noor', name: 'Noor E.', mail: 'noor@example.com', role: 'Member', seen: 'on Monday' },
];
