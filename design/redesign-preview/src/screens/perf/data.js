/* December, 1 to 16, for everybody who is ranked. The headline figures come
   from PEOPLE in shop.js. What is added here adds up to them:
   shipped = delivered + back + way, and back / shipped = the rate in PEOPLE. */
import { PEOPLE, person } from '../../data/shop.js';
import { PAY } from '../../data/facts.js';

export const first = (id) => (person(id)?.name || id).split(' ')[0];
export const cx = (...a) => a.filter(Boolean).join(' ');
export const SALES = PEOPLE.filter((p) => p.net).sort((a, b) => b.net - a.net);
export const STORE = PEOPLE.filter((p) => p.pts && !p.net).sort((a, b) => b.pts - a.pts);

/* shipped, delivered, came back, on the way, target in orders, places moved since yesterday */
export const FLOW = {
  sana: { ship: 201, done: 148, back: 24, way: 29, goal: 300, up: 0 },
  nida: { ship: 168, done: 119, back: 25, way: 24, goal: 280, up: 1 },
  hamza: { ship: 158, done: 98, back: 33, way: 27, goal: 260, up: -1 },
  rabia: { ship: 118, done: 82, back: 20, way: 16, goal: 240, up: 0 },
};
export const ALL = SALES.reduce((a, p) => { const f = FLOW[p.id]; return { made: a.made + p.orders, ship: a.ship + f.ship, done: a.done + f.done, back: a.back + f.back, way: a.way + f.way }; }, { made: 0, ship: 0, done: 0, back: 0, way: 0 });

/* where parcels come back from: city, came back, sent there */
export const BACK = {
  sana: [['KHI', 6, 71], ['MUX', 5, 19], ['LHE', 4, 48], ['PEW', 3, 11], ['FSD', 3, 17]],
  nida: [['MUX', 6, 18], ['PEW', 5, 14], ['KHI', 5, 52], ['LHE', 4, 41], ['GRW', 2, 9]],
  hamza: [['MUX', 9, 21], ['PEW', 8, 18], ['KHI', 5, 43], ['FSD', 4, 16], ['LHE', 4, 34]],
  rabia: [['KHI', 5, 36], ['PEW', 4, 10], ['LHE', 4, 30], ['MUX', 3, 11], ['HDD', 2, 7]],
};

/* kept sales per day as shares of 100, Sundays 6 and 13 are off */
const W = {
  sana: [6, 7, 7, 8, 7, 0, 8, 6, 8, 7, 8, 9, 0, 8, 8, 3], nida: [5, 5, 7, 6, 6, 0, 7, 7, 7, 7, 8, 8, 0, 9, 14, 4],
  hamza: [10, 10, 10, 9, 9, 0, 9, 8, 8, 0, 8, 7, 0, 8, 3, 1], rabia: [8, 8, 9, 8, 9, 0, 10, 9, 9, 10, 10, 10, 0, 0, 0, 0],
};
/** Kept sales added up day by day. The last point is the figure in the table. */
export const run = (id) => { const w = W[id]; const t = w.reduce((a, b) => a + b, 0); let s = 0; return w.map((x) => { s += x; return Math.round((person(id).net * s) / t); }); };
export const onDay = (id, d) => { const r = run(id); return r[d - 1] - (r[d - 2] || 0); };
/** Kept sales for a list of December days, or a longer time. `r` = [first, last]. */
export const salesIn = (id, w) => (w.r ? run(id)[w.r[1] - 1] - (run(id)[w.r[0] - 2] || 0) : w.id === 'last' ? nov(id) * 50 : Math.round((nov(id) * 50 * 2.1 + person(id).net) / 100) * 100);
/** Points and parcels in the warehouse. They follow the working days, a little more or less per person. */
export function floorIn(id, w) {
  const all = STORE.find((p) => p.id === id).pts; const f = FLOOR[id]; if (!w.r) { const k = w.id === 'last' ? 1.62 : 4.4; return { v: Math.round(all * k), n: Math.round(f.n * k) }; }
  const d = Array.from({ length: 16 }, (_, i) => ((i + 1) % 7 === 6 ? 0 : (i === 15 ? 0.7 : 1) * (1 + (((id.charCodeAt(0) + i * 7) % 9) - 4) / 25))); const k = d.slice(w.r[0] - 1, w.r[1]).reduce((a, x) => a + x, 0) / d.reduce((a, x) => a + x, 0);
  return { v: Math.round(all * k), n: Math.round(f.n * k) };
}
export const DAYS = Array.from({ length: 16 }, (_, i) => `${i + 1} Dec`);

/* Warehouse, December so far */
export const FLOOR = {
  usman: { n: 620, what: 'packed', bad: 0 }, shazia: { n: 585, what: 'packed', bad: 1 }, tariq: { n: 430, what: 'packed', bad: 4 },
  adeel: { n: 1964, what: 'sent out', bad: 0 }, bilal: { n: 702, what: 'booked', bad: 2 }, mehwish: { n: 611, what: 'booked', bad: 3 },
};
export const com = (id) => (person(id).net ? person(id).com : FLOOR[id]?.what === 'packed' ? FLOOR[id].n * 2 : 0);
export const pace = (v) => Math.round((v / 16) * 31 / 100) * 100;
/** What was paid in November, from the approved payroll. */
export const nov = (id) => PAY.find((p) => p.id === id)?.com || 0;

/* minutes to the first answer, Monday to Saturday, every two hours from 10 */
export const REPLY = { rows: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], cols: ['10', '12', '14', '16', '18', '20', '22'],
  min: [[6, 5, 9, 7, 12, 48, 96], [5, 6, 8, 8, 14, 52, 88], [7, 5, 11, 9, 12, 61, 110], [4, 7, 8, 7, 15, 44, 92], [9, 18, 22, 10, 16, 71, 120], [6, 8, 9, 11, 19, 66, 104]] };

/* ------------------------------------------------------------- contests */
export const METRIC = [
  { id: 'net', label: 'Most kept sales', sub: 'What customers kept and paid for', who: 'sales', u: 'rs' },
  { id: 'done', label: 'Most parcels delivered', sub: 'An order that comes back does not count', who: 'sales' },
  { id: 'ret', label: 'Fewest parcels back', sub: 'Only for people who sent 10 or more', who: 'sales', low: true, u: ' of 100' },
  { id: 'reply', label: 'Fastest first answer', sub: 'How long a new customer waits', who: 'sales', low: true, u: ' min' },
  { id: 'carts', label: 'Most carts won back', sub: 'They left their cart, then bought', who: 'sales' },
  { id: 'bad', label: 'Fewest packing mistakes', sub: 'Wrong item or wrong count', who: 'store', low: true },
];
/* the week of 7 to 12 December, to show how a contest would have gone */
export const WEEK = {
  net: { nida: 329100, sana: 396700, hamza: 260500, rabia: 239200 }, done: { sana: 63, nida: 60, hamza: 48, rabia: 41 },
  ret: { sana: 11, nida: 14, rabia: 16, hamza: 22 }, reply: { sana: 5, rabia: 6, nida: 9, hamza: 11 },
  carts: { nida: 9, sana: 7, rabia: 4, hamza: 3 }, bad: { usman: 0, shazia: 1, tariq: 2 },
};

/* --------------------------------------------------------------- rights */
export const RIGHTS = [
  ['Chats and customers', [['pool', 'Answer new chats and their own'], ['allchats', 'See the chats of everybody'], ['contacts', 'Change and export contacts'], ['cast', 'Send a message to many'], ['tickets', 'Work on tickets']]],
  ['Orders', [['create', 'Create orders'], ['confirm', 'Confirm, change the address, cancel'], ['book', 'Book parcels with a courier'], ['dispatch', 'Make load sheets'], ['returns', 'Take returns back in'], ['pack', 'Pack parcels'], ['route', 'Choose which courier serves a city'], ['paid', 'Mark an order as paid']]],
  ['Money', [['money', 'See what the shop earns'], ['pay', 'Check courier and card statements'], ['pnl', 'See profit and loss']]],
  ['Stock', [['count', 'Count and move stock'], ['stock', 'Change products, costs and purchases']]],
  ['Team', [['mine', 'See their own results and the table'], ['team', 'See the results of everybody'], ['contest', 'Start contests, set targets'], ['att', 'Approve leave, change days'], ['payroll', 'See and approve pay'], ['people', 'Add people, change rights']]],
  ['Marketing and settings', [['ads', 'See ads and what they bring'], ['adset', 'Start, stop and change ads'], ['upload', 'Upload photos and videos'], ['content', 'Plan content and publish posts'], ['pr', 'Send parcels to creators'], ['set', 'Change the settings'], ['bill', 'Change the CodesApp plan']]],
];
const FLAT = RIGHTS.flatMap(([, l]) => l);
export const ALLR = FLAT.map(([k]) => k);
export const right = (k) => FLAT.find((x) => x[0] === k)[1];
/** The nine roles you can give. `as` = the preview role with the same first screen. */
export const ROLE = [
  { id: 'admin', name: 'Admin', say: 'Does everything, except your CodesApp plan.', has: ALLR.filter((k) => k !== 'bill'), as: 'owner', code: true, shift: '9:30 to 18:30', pay: 140000 },
  { id: 'manager', name: 'Manager', say: 'Sees everything, changes nothing.', has: ['allchats', 'money', 'pnl', 'mine', 'team', 'ads'], as: 'owner', view: true, shift: '9:30 to 18:30', pay: 110000 },
  { id: 'sales', name: 'Sales agent', say: 'Answers customers and creates orders.', has: ['pool', 'cast', 'tickets', 'create', 'confirm', 'mine'], as: 'agent', disc: 10, shift: '9:30 to 18:30', pay: 55000 },
  { id: 'desk', name: 'Order desk', say: 'Confirms orders and books parcels.', has: ['tickets', 'create', 'confirm', 'book', 'mine'], as: 'desk', disc: 5, shift: '9:00 to 18:00', pay: 48000 },
  { id: 'dispatch', name: 'Dispatch lead', say: 'Load sheets, returns and couriers.', has: ['tickets', 'dispatch', 'returns', 'pack', 'route', 'count', 'mine'], as: 'dispatch', shift: '9:00 to 18:00', pay: 65000 },
  { id: 'packer', name: 'Packer', say: 'Packs parcels and counts stock.', has: ['pack', 'count', 'mine'], as: 'packer', shift: '9:00 to 18:00', pay: 42000 },
  { id: 'finance', name: 'Finance', say: 'Courier money, card money, expenses.', has: ['paid', 'money', 'pay'], as: 'finance', shift: '9:30 to 18:30', pay: 80000, code: true },
  { id: 'hr', name: 'HR', say: 'Attendance, requests, pay and people.', has: ['team', 'att', 'payroll', 'people'], as: 'hr', shift: '9:00 to 18:00', pay: 75000, code: true },
  { id: 'content', name: 'Content', say: 'Photos, videos, posts and creators.', has: ['upload', 'content', 'pr'], as: 'content', shift: 'Flexible, 8 h', pay: 65000 },
];
const KEY = { Admin: 'admin', 'Sales agent': 'sales', 'Order desk': 'desk', 'Dispatch lead': 'dispatch', Packer: 'packer', Finance: 'finance', HR: 'hr', 'Content lead': 'content', Designer: 'content' };
const OWNER = { id: 'owner', name: 'Owner', say: 'The shop is yours.', has: ALLR, as: 'owner' };
export const roleOf = (p) => ROLE.find((r) => r.id === (p.rid || KEY[p.role])) || OWNER;
/** Rights a person has on top of the role. */
const EXTRA = { rabia: ['book'], bilal: ['route'], farah: ['pnl'] };
export const extraOf = (p) => p.extra || EXTRA[p.id] || [];

/** The team with what was changed in this session. */
export const folk = (s) => [...(s.folk?.added || []), ...PEOPLE.map((p) => ({ ...p, ...s.folk?.set?.[p.id] }))];
export const patchFolk = (app, id, x) => app.store.set((s) => ({ folk: { set: { ...s.folk?.set, [id]: { ...s.folk?.set?.[id], ...x } }, added: (s.folk?.added || []).map((p) => (p.id === id ? { ...p, ...x } : p)) } }));
export const addFolk = (app, p) => app.store.set((s) => ({ folk: { set: s.folk?.set || {}, added: [p, ...(s.folk?.added || [])] } }));
export const dropFolk = (app, id) => app.store.set((s) => ({ folk: { ...s.folk, added: (s.folk?.added || []).filter((p) => p.id !== id) } }));
