/* The time of one person today. It is 12:40 in this story. */
import { person } from '../../data/shop.js';

const NOW = 760;
const min = (t) => { const [h, m] = t.split(':'); return +h * 60 + +m; };
const hm = (v) => `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
const len = (v) => `${Math.floor(v / 60)} h ${String(v % 60).padStart(2, '0')}`;
export function clock(id) {
  const p = person(id); if (!p?.t) return null;
  const went = NOW - min(p.t); const [a, b] = p.shift.includes(' to ') ? p.shift.split(' to ').map(min) : []; const full = a ? b - a : 480;
  const day = (x, y) => [`${hm(x)} to ${hm(y)}`, len(y - x)];
  return { in: p.t, went: len(went), share: Math.round((went / full) * 100), shift: a ? `Your day: ${p.shift}` : 'Any time, 8 hours a day', tue: a ? day(a - 6, b + 11) : day(608, 1101), mon: a ? day(a + 1, b + 6) : day(594, 1082) };
}
/** "2 pm" as everybody here reads it: 14:00. */
export const h24 = (l) => l.replace(/^(\d+) (am|pm)$/, (_, h, x) => `${(+h % 12) + (x === 'pm' ? 12 : 0)}:00`);
