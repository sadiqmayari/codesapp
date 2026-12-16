/* One day of one person, worked out the same way for every screen here:
   the plan, the real times, the place and what is odd about it.
   Letters come from ATT in facts.js, today's times from PEOPLE in shop.js. */
import { person, staff } from '../../data/shop.js';
import { ATT } from '../../data/facts.js';
import { useApp, useShop } from '../../kit/index.jsx';

export const NOW = 760; /* 12:40, in minutes */
export const GRACE = 15;
export const YEAR_LEAVE = 14;
export const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const hm = (v) => `${Math.floor(v / 60) % 24}:${String(v % 60).padStart(2, '0')}`;
export const dur = (v) => (v < 60 ? `${v} min` : `${Math.floor(v / 60)} h${v % 60 ? ` ${String(v % 60).padStart(2, '0')}` : ''}`);
export const first = (id) => (person(id)?.name || id).split(' ')[0];
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const andList = (a) => (a.length < 2 ? a[0] || '' : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

export const MON = {
  nov: { id: 'nov', name: 'November', short: 'Nov', first: 6, days: 30, last: 30, off: [1, 8, 15, 22, 29] },
  dec: { id: 'dec', name: 'December', short: 'Dec', first: 1, days: 31, last: 16, off: [6, 13, 20, 27] },
  jan: { id: 'jan', name: 'January', short: 'Jan', first: 4, days: 31, last: 0, off: [3, 10, 17, 24, 31] },
};
const WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const wday = (d, m = 'dec') => WD[(d - 1 + MON[m].first) % 7];
export const dayName = (d, m = 'dec') => `${wday(d, m).slice(0, 3)} ${d} ${MON[m].short}`;
export const HOLIDAYS = { 'dec-25': 'Quaid Day' };
export const freeDay = (d, m = 'dec') => HOLIDAYS[`${m}-${d}`] || (MON[m].off.includes(d) ? 'Sunday' : null);

/* letters: P on time, L late, A absent, V leave, H half day, O day off, N not yet, . not here then */
export const WORD = { P: 'On time', L: 'Late', A: 'Did not come', V: 'On leave', H: 'Half day', O: 'Day off', N: 'Still to come' };
const november = (x = {}) => Array.from({ length: 30 }, (_, i) => { const d = i + 1; if (x.from && d < x.from) return '.'; return MON.nov.off.includes(d) ? 'O' : Object.entries(x).find(([k, v]) => k !== 'from' && v.includes(d))?.[0] || 'P'; }).join('');
const NOV = {
  nida: november({ L: [4, 12, 19, 26] }), tariq: november({ L: [3, 6, 11, 17, 24, 27], A: [9, 10, 20] }), rabia: november({ A: [23, 24, 25] }),
  mehwish: november({ from: 16 }), sana: november({ V: [9, 10, 11] }), iqra: '.'.repeat(30),
};
const letters = (id, m) => (m === 'nov' ? NOV[id] || (NOV[id] = november()) : ATT[id]);

/* Paid days left this year. */
export const LEFT = { sana: 11, nida: 6, tariq: 9, iqra: 14, kamran: 10, rabia: 5, hamza: 8, mehwish: 14 };
export const leftOf = (id) => LEFT[id] ?? 9;
/* May come late without it counting. */
export const RELAXED = ['saad'];
const STORE = ['Packer', 'Dispatch lead'];
export const placeOf = (id) => (STORE.includes(person(id).role) ? 'Warehouse' : 'Main office');
const WIFI = ['hamza', 'farah', 'adeel', 'iqra'];
/* Check-ins the app did not accept. */
export const REFUSED = [
  { id: 'tariq', d: 16, at: '9:12', far: '1.4 km', t: 'Tried from 1.4 km away' },
  { id: 'shazia', d: 11, at: '8:49', t: 'The phone could not say where it was' },
];
const EXTRA = { 'bilal-3': 84, 'bilal-9': 71, 'bilal-15': 62, 'adeel-2': 95, 'adeel-10': 78, 'usman-4': 66, 'usman-11': 92, 'zoya-8': 55 };
const KNOWN = { 'sana-15': ['9:24', '18:41'], 'sana-14': ['9:31', '18:36'], 'shazia-14': ['8:56', '18:19'], 'tariq-14': ['9:06', '18:00', true], 'rabia-8': ['9:28', '17:52', true] };

const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export function shiftOf(id) {
  const t = person(id).shift || '';
  if (t.startsWith('Flex')) return { flex: 480, text: 'Any time, 8 hours' };
  const [a, b] = t.split(' to ').map(mins);
  return { start: a, end: b, text: t };
}
/** Everything known about one day. `team` holds what was changed in this session. */
export function dayOf(team, id, d, m = 'dec') {
  const sh = shiftOf(id);
  const fix = team.days[`${id}-${m}-${d}`];
  const today = m === 'dec' && d === 16;
  let k = fix?.k || (letters(id, m)?.[d - 1] ?? (freeDay(d, m) ? 'O' : 'N'));
  const x = { id, d, m, sh, today, fix, place: placeOf(id), wifi: WIFI.includes(id), refused: m === 'dec' ? REFUSED.find((r) => r.id === id && r.d === d) : null };
  if ('PLH'.includes(k)) {
    const h = hash(`${id}${m}${d}`);
    const start = sh.flex ? 605 : sh.start;
    const known = m === 'dec' && KNOWN[`${id}-${d}`];
    let a = today ? mins(person(id).t) : known ? mins(known[0]) : k === 'L' ? start + 21 + (h % 34) : start - 8 + (h % 17);
    let b = today ? null : known ? mins(known[1]) : (sh.flex ? a + sh.flex : sh.end) + ((h >> 5) % 13) + (m === 'dec' ? EXTRA[`${id}-${d}`] || 0 : 0);
    if (k === 'H') b = a + 262;
    x.auto = !!(known && known[2]) && fix?.out == null;
    if (fix?.in != null) a = fix.in;
    if (fix?.out != null) b = fix.out;
    if (!sh.flex && fix?.in != null && k !== 'H') k = a - sh.start > GRACE ? 'L' : 'P';
    x.in = a; x.out = b; x.work = (b ?? NOW) - a;
    x.late = k === 'L' ? a - sh.start : 0;
    const over = b == null ? 0 : sh.flex ? b - a - sh.flex : b - sh.end;
    x.extra = over >= 30 ? over : 0;
    x.m2 = id === 'sana' ? 18 : 8 + (h % 37);
  }
  return { ...x, k };
}
/** Work that was planned for a day, up to now. */
const dueOf = (x) => { if (!'PLHA'.includes(x.k)) return 0; const full = x.sh.flex || x.sh.end - x.sh.start; return x.today ? (x.sh.flex ? Math.min(full, NOW - 605) : Math.max(0, NOW - x.sh.start)) : full; };
export function monthOf(team, id, m = 'dec') {
  const days = Array.from({ length: MON[m].days }, (_, i) => dayOf(team, id, i + 1, m));
  const n = (c) => days.filter((x) => x.k === c).length;
  const sum = (f) => days.reduce((a, x) => a + (f(x) || 0), 0);
  const r = { id, days, P: n('P'), L: n('L'), A: n('A'), V: n('V'), H: n('H'), late: sum((x) => x.late), work: sum((x) => x.work), due: sum(dueOf), extra: sum((x) => x.extra), auto: days.filter((x) => x.auto).length };
  r.came = r.P + r.L + r.H; r.planned = r.came + r.A;
  r.share = r.planned ? Math.round(((r.came - r.H / 2) / r.planned) * 100) : 100;
  r.trouble = r.A * 3 + r.L + r.H * 0.5;
  return r;
}
export const monthTeam = (team, m = 'dec') => staff.map((p) => monthOf(team, p.id, m)).filter((r) => r.came + r.A + r.V > 0);

/* ------------------------------------------------------------- requests */
/* What the seeded requests mean. New ones bring their own `ask`. */
const ASK = {
  r1: { type: 'leave', kind: 'Paid', from: 24, to: 26, m: 'dec', why: 'Family wedding' },
  r2: { type: 'fix', d: 14, m: 'dec', out: 1100, why: 'Forgot to check out' },
  r3: { type: 'leave', kind: 'Sick', from: 16, to: 16, m: 'dec', why: 'Unwell, cannot come in' },
};
export const askOf = (r) => r.ask || ASK[r.id];
export const range = (a) => Array.from({ length: a.to - a.from + 1 }, (_, i) => a.from + i);
export const workDays = (a) => range(a).filter((d) => !freeDay(d, a.m));
export const spell = (a) => (a.from === a.to ? (a.m === 'dec' && a.from === 16 ? 'today' : dayName(a.from, a.m)) : `${a.from} to ${a.to} ${MON[a.m].name}`);

const DONE = [
  { id: 'd1', who: 'rabia', t: 'Leave, 14 to 16 December', s: 'Paid leave, 3 days', by: 'Kamran', at: '9 Dec', ok: true },
  { id: 'd2', who: 'hamza', t: 'Fix Thu 10 December', s: 'Nobody saw him that day, no chat answered', by: 'Kamran', at: '11 Dec', ok: false },
  { id: 'd3', who: 'farah', t: 'Half day, Fri 4 December', s: 'Bank visit', by: 'Hina', at: '3 Dec', ok: true },
  { id: 'd4', who: 'sana', t: 'Leave, 9 to 11 November', s: 'Paid leave, 3 days', by: 'Kamran', at: '2 Nov', ok: true, old: true },
];
/* What changed while you clicked around: answered requests, changed days, extra pay. */
const START = { done: DONE, days: {}, adj: [] };
export const teamOf = (s) => s.team || START;
export function useTeam() {
  const app = useApp();
  const s = useShop();
  const t = teamOf(s);
  return {
    s, t,
    set: (f, more) => app.store.set((x) => ({ ...(more ? more(x) : null), team: { ...teamOf(x), ...f(teamOf(x)) } })),
    /** Run a change and offer to take it back. */
    undo: () => { const old = { team: s.team, requests: s.requests, payroll: s.payroll }; return () => app.store.set(old); },
    setDay: (id, d, m, v) => app.store.set((x) => { const a = teamOf(x); return { team: { ...a, days: { ...a.days, [`${id}-${m}-${d}`]: v } } }; }),
  };
}
export const isBoss = (app) => app.role === 'hr' || app.role === 'owner';
/** The whole answer to a request: it leaves the list, the day follows. */
export function answer(api, app, r, ok, note) {
  const a = askOf(r); const back = api.undo();
  const days = {};
  if (ok && a.type === 'fix') days[`${r.who}-${a.m}-${a.d}`] = { in: a.in, out: a.out, why: a.why, by: app.me.who };
  if (ok && a.type === 'leave') workDays(a).forEach((d) => { days[`${r.who}-${a.m}-${d}`] = { k: 'V', why: a.kind === 'Sick' ? 'Sick leave' : `${a.kind} leave`, by: app.me.who }; });
  const t = a.type === 'fix' ? `Fix ${dayName(a.d, a.m)}` : `${a.kind === 'Sick' ? 'Sick leave' : 'Leave'}, ${spell(a)}`;
  api.set((x) => ({ days: { ...x.days, ...days }, done: [{ id: `x${r.id}`, who: r.who, t, s: note || a.why, by: app.me.who, at: 'now', ok, fresh: true }, ...x.done] }), (x) => ({ requests: x.requests.filter((y) => y.id !== r.id) }));
  app.toast(ok ? `Approved, ${first(r.who)} knows` : `Declined, ${first(r.who)} knows`, { undo: back });
}
