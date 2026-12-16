/* Pay per month. November comes from facts.js, the months before are kept here
   so that October adds up to the 862,400 the other pages show. */
import { PAY } from '../../data/facts.js';

export const netOf = (x) => x.base + x.ot + x.com + x.bonus - x.late - x.away - x.adv;
const P = (id, base, x = {}) => { const r = { id, base, ot: 0, com: 0, bonus: 0, late: 0, away: 0, adv: 0, ...x }; return { ...r, net: netOf(r) }; };
const OCT = [
  P('saad', 145000, { admin: true }),
  P('sana', 62000, { com: 13900 }), P('nida', 58000, { com: 11200, late: 1430, lateN: 3 }), P('hamza', 60000, { com: 10300, away: 2000, awayN: 1 }), P('rabia', 55000, { com: 7400, away: 3660, awayN: 2 }),
  P('bilal', 52000, { ot: 2100, otH: 6 }), P('adeel', 68000), P('usman', 42000, { ot: 1120, otH: 4, com: 1200, away: 2800, awayN: 2 }),
  P('tariq', 42000, { com: 1050, late: 1070, lateN: 4, away: 2800, awayN: 2 }), P('shazia', 43000, { com: 1350, late: 460, lateN: 2 }),
  P('farah', 85000, { adv: 25000 }), P('kamran', 78000, { adv: 10000 }), P('zoya', 72000),
];
/* Zoya joined in October. */
const SEP = OCT.filter((x) => x.id !== 'zoya').map((x) => P(x.id, x.base, { admin: x.admin, com: Math.round((x.com * 0.9) / 10) * 10, ot: x.ot, otH: x.otH }));
export const PAYS = {
  nov: { id: 'nov', name: 'November 2026', short: 'November', days: 25, from: '1 to 30 November 2026', rows: PAY },
  oct: { id: 'oct', name: 'October 2026', short: 'October', days: 27, from: '1 to 31 October 2026', rows: OCT, paid: '2 November 2026' },
  sep: { id: 'sep', name: 'September 2026', short: 'September', days: 26, from: '1 to 30 September 2026', rows: SEP, paid: '2 October 2026' },
};
export const total = (rows) => rows.reduce((a, x) => a + x.net, 0);
/** The rows somebody may see. HR never sees the pay of an admin. */
export const seen = (m, role) => PAYS[m].rows.filter((x) => role === 'owner' || !x.admin);
/** November with what was added on this page. adj: [{who, kind, v, why}] */
export const withAdj = (rows, adj) => rows.map((x) => {
  const mine = adj.filter((a) => a.who === x.id);
  if (!mine.length) return x;
  const add = (k) => mine.filter((a) => a.kind === k).reduce((s, a) => s + a.v, 0);
  const y = { ...x, bonus: x.bonus + add('bonus'), cut: add('cut'), adv: x.adv + add('adv'), adj: mine };
  return { ...y, net: netOf(y) - y.cut };
});
const rs = (v) => `Rs ${v.toLocaleString('en-US')}`;
/** Only what somebody should look at before they say yes. */
export const reasons = (x) => [
  x.why && 'Started on 16 November',
  x.adv > 0 && `Pays back ${rs(x.adv)}`,
  x.late > 0 && `${x.lateN} late days`,
  x.away > 0 && !x.why && `${x.awayN} ${x.awayN === 1 ? 'day' : 'days'} away, not paid`,
  x.cut > 0 && `${rs(x.cut)} taken off`,
].filter(Boolean);
export const extras = (x) => [
  x.com > 0 && `commission ${rs(x.com)}`, x.ot > 0 && `${x.otH} h extra`, x.bonus > 0 && `bonus ${rs(x.bonus)}`,
].filter(Boolean);
/** Basic pay to net, as steps. What is taken off comes first. */
export const steps = (x) => [
  { label: 'Basic pay', total: x.base },
  ...(x.away ? [{ label: x.why ? 'Not here yet, 1 to 15 November' : `${x.awayN} ${x.awayN === 1 ? 'day' : 'days'} away, not paid`, v: -x.away, k: 'away' }] : []),
  ...(x.late ? [{ label: `Late time, ${x.lateN} days`, v: -x.late, k: 'late' }] : []),
  ...(x.adv ? [{ label: 'Advance paid back', v: -x.adv, k: 'adv' }] : []),
  ...(x.cut ? [{ label: 'Taken off', v: -x.cut, k: 'cut' }] : []),
  ...(x.com ? [{ label: 'Commission', v: x.com, k: 'com' }] : []),
  ...(x.ot ? [{ label: `Extra time, ${x.otH} hours`, v: x.ot, k: 'ot' }] : []),
  ...(x.bonus ? [{ label: 'Bonus', v: x.bonus, k: 'bonus' }] : []),
  { label: 'To pay', total: x.net },
];

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const small = (n) => [n >= 100 && `${ONES[Math.floor(n / 100)]} hundred`, n % 100 < 20 ? ONES[n % 100] : `${TENS[Math.floor((n % 100) / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`].filter(Boolean).join(' ');
/** 72950 → seventy two thousand nine hundred fifty */
export const inWords = (n) => [n >= 1000 && `${small(Math.floor(n / 1000))} thousand`, n % 1000 && small(n % 1000)].filter(Boolean).join(' ');
