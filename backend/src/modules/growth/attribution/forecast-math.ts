/** Pure forecasting maths (no Nest/DB imports — unit-testable: forecast-math.spec.ts). */

export interface Point {
  date: string;
  value: number;
}

const DAY = 86_400_000;
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const dow = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const shift = (d: string, k: number) => new Date(Date.parse(`${d}T00:00:00Z`) + k * DAY).toISOString().slice(0, 10);

/** Days of history the model reads: last week's level fading into the 8-week normal. */
const LONG = 56;
const SHORT = 7;
const FADE_DAYS = 7;
/** Fewer past runs than this say nothing about the usual error. */
const MIN_RUNS = 20;
/** Only the newest runs count: a young store's first growth months say little about now. */
const MAX_RUNS = 60;
/** A run counts only while the store was at least this share of today's size: small days say nothing about big ones. */
const SAME_SIZE = 0.4;
/** The range never claims more than this, in either direction. */
const WIDEST = 2.5;
/** Range used until there are enough past runs to measure one. */
const UNTESTED_RANGE = 0.4;

/** Drop scattered first days: history starts at the first 7 days in a row with sales. */
export function steadyHistory(history: Point[]): Point[] {
  const h = history.filter((p) => Number.isFinite(p.value));
  for (let i = 0; i + 7 <= h.length; i++) if (h.slice(i, i + 7).every((p) => p.value > 0)) return h.slice(i);
  const first = h.findIndex((p) => p.value > 0);
  return first < 0 ? [] : h.slice(first);
}

/**
 * The middle line, one value per day for `n` days after the last history day.
 * Level = last 7 days, fading into the 8-week average; weekday pattern on top.
 * No trend line on purpose: replayed on real stores, carrying a 28-day slope
 * forward turned the days after one sale event into a month-end 40-50% off.
 */
export function projectDays(hist: Point[], n: number): number[] {
  if (!hist.length) return new Array(n).fill(0);
  const recent = hist.slice(-LONG);
  const mean = avg(recent.map((p) => p.value));
  const index = new Array(7).fill(1).map((_, k) => {
    const v = recent.filter((p) => dow(p.date) === k).map((p) => p.value);
    const raw = v.length && mean > 0 ? avg(v) / mean : 1;
    return (raw * v.length + 4) / (v.length + 4); // pulled towards 1: 8 samples a weekday is little
  });
  const flat = recent.map((p) => p.value / (index[dow(p.date)] || 1));
  const long = avg(flat);
  const short = avg(flat.slice(-SHORT));
  const last = hist[hist.length - 1].date;
  return Array.from({ length: n }, (_, k) => Math.max(0, (long + (short - long) * Math.exp(-k / FADE_DAYS)) * index[dow(shift(last, k + 1))]));
}

const quantile = (sorted: number[], q: number) => {
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.min(sorted.length - 1, lo + 1)] - sorted[lo]) * (i - lo);
};

/**
 * Forecast for `horizon` (consecutive days right after the history) with an 80%
 * range MEASURED on this store: the model is replayed from every past day it
 * could have run on, and the range is how far the running total really ended
 * from what it said. `lo`/`hi` are daily steps of that running-total range.
 */
export function forecastSeries(history: Point[], horizon: string[], soFarToday = 0) {
  const hist = steadyHistory(history);
  const n = horizon.length;
  const mid = projectDays(hist, n);
  if (n) mid[0] = Math.max(mid[0], soFarToday);

  // ratios[k] = actual ÷ said for the first k+1 days, one per past run.
  const ratios: number[][] = Array.from({ length: n }, () => []);
  const perDay = avg(mid);
  for (let i = Math.min(LONG, 28); i < hist.length; i++) {
    const said = projectDays(hist.slice(0, i), Math.min(n, hist.length - i));
    if (avg(said) < perDay * SAME_SIZE) continue;
    let s = 0;
    let a = 0;
    said.forEach((v, k) => {
      s += v;
      a += hist[i + k].value;
      if (s > 0) ratios[k].push(a / s);
    });
  }

  let cum = 0;
  let prevLo = 0;
  let prevHi = 0;
  let low = 1 - UNTESTED_RANGE;
  let high = 1 + UNTESTED_RANGE;
  return horizon.map((date, k) => {
    cum += mid[k];
    if (ratios[k].length >= MIN_RUNS) {
      const r = ratios[k].slice(-MAX_RUNS).sort((x, y) => x - y);
      const up = Math.min(WIDEST, Math.max(1, quantile(r, 0.9)));
      const down = Math.max(1 / WIDEST, Math.min(1, quantile(r, 0.1)));
      // Every run on one side of the forecast (a store that only grew): the other side is unknown, not impossible.
      low = down === 1 && up > 1 ? Math.min(1 - UNTESTED_RANGE, 1 / up) : down;
      high = up === 1 && down < 1 ? 1 + UNTESTED_RANGE : up;
    }
    // A running total never falls, and never ends below what was sold today.
    const lo = Math.max(prevLo, Math.min(cum, Math.max(cum * low, soFarToday)));
    const hi = Math.max(prevHi, cum * high);
    const out = { date, mid: mid[k], lo: lo - prevLo, hi: hi - prevHi };
    prevLo = lo;
    prevHi = hi;
    return out;
  });
}

export interface PastMonth {
  month: string;
  said: number;
  actual: number;
  errorPct: number;
}

/**
 * "How right has it been": for each of the last `months` finished months, what
 * the model would have said on the same day of the month as today.
 */
export function pastMonthEnds(history: Point[], today: string, months = 4): { dayOfMonth: number; months: PastMonth[]; avgErrorPct: number | null } {
  const hist = steadyHistory(history);
  const dom = Number(today.slice(8, 10));
  const at = new Map(hist.map((p, i) => [p.date, i]));
  const out: PastMonth[] = [];
  for (let back = 1; back <= months; back++) {
    const first = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - back, 1)).toISOString().slice(0, 10);
    const end = new Date(Date.UTC(Number(first.slice(0, 4)), Number(first.slice(5, 7)), 0)).toISOString().slice(0, 10);
    const origin = `${first.slice(0, 7)}-${String(Math.min(dom, Number(end.slice(8, 10)))).padStart(2, '0')}`;
    const i = at.get(origin);
    const e = at.get(end);
    const f = at.get(first);
    if (i == null || e == null || f == null || i < 28) continue;
    const before = hist.slice(f, i).reduce((a, p) => a + p.value, 0);
    const actual = before + hist.slice(i, e + 1).reduce((a, p) => a + p.value, 0);
    if (actual <= 0) continue;
    const said = before + projectDays(hist.slice(0, i), e - i + 1).reduce((a, v) => a + v, 0);
    out.push({ month: first.slice(0, 7), said: Math.round(said), actual: Math.round(actual), errorPct: Math.round(((said - actual) / actual) * 1000) / 10 });
  }
  return { dayOfMonth: dom, months: out, avgErrorPct: out.length ? Math.round(avg(out.map((m) => Math.abs(m.errorPct))) * 10) / 10 : null };
}

/* ------------------------------------------------------ spend → sales curve */

/** Spending days a curve needs before it may support advice (scale, budget). */
export const MIN_CURVE_DAYS = 14;
const USUAL_B = 0.7;
const USUAL_B_SD = 0.15;
/** The level (`a`) follows the last 28 spending days: old results are not "now". */
const LEVEL_DAYS = 28;

/**
 * Fit sales = a · spend^b on daily [spend, sales] points, oldest first.
 * b is pulled towards the usual 0.7 as far as the days disagree with each other,
 * and never above 0.9: a campaign without diminishing returns does not exist.
 * Sales on days without spend (late orders) count for the days that paid for them.
 */
export function fitResponse(points: Array<[number, number]>) {
  const spent = points.filter(([s]) => s > 0);
  const pts = spent.filter(([, r]) => r > 0);
  let b = USUAL_B;
  if (pts.length >= 7) {
    const lx = pts.map((p) => Math.log(p[0]));
    const ly = pts.map((p) => Math.log(p[1]));
    const mx = avg(lx);
    const my = avg(ly);
    let num = 0;
    let den = 0;
    lx.forEach((x, i) => {
      num += (x - mx) * (ly[i] - my);
      den += (x - mx) ** 2;
    });
    if (den > 1e-9) {
      const own = num / den;
      const noise = lx.reduce((a, x, i) => a + (ly[i] - my - own * (x - mx)) ** 2, 0) / Math.max(1, pts.length - 2);
      const pull = noise / USUAL_B_SD ** 2;
      b = (num + pull * USUAL_B) / (den + pull);
    }
  }
  b = Math.min(0.9, Math.max(0.25, b));
  let from = points.length;
  for (let seen = 0; from > 0 && seen < LEVEL_DAYS; from--) if (points[from - 1][0] > 0) seen++;
  const level = points.slice(from);
  const days = level.filter(([s]) => s > 0).length;
  const avgS = days ? level.reduce((a, p) => a + p[0], 0) / days : 0;
  const avgR = days ? level.reduce((a, p) => a + p[1], 0) / days : 0;
  return { a: avgS > 0 ? avgR / Math.pow(avgS, b) : 0, b, avgSpend: avgS, avgRevenue: avgR, days: spent.length };
}

export type StopReason = 'paused' | 'ended' | 'no_spend';

/**
 * What a campaign spends a day NOW, in calendar days. `byDay` = day → spend,
 * `today` = the tenant's day (still partial). A campaign that is off, ended, or
 * spent nothing in the last 3 days is stopped; its figure is then what it spent
 * a day in its last 7 spending days.
 */
export function campaignSpend(byDay: Map<string, number>, today: string, status: string | null, ended = false) {
  const days = [...byDay.entries()].filter(([, v]) => v > 0).map(([d]) => d).sort();
  const lastSpend = days[days.length - 1] ?? null;
  const on = status == null || /^(ACTIVE|ENABLED?)$/i.test(status);
  const stopped: StopReason | null = ended ? 'ended' : !on ? 'paused' : !lastSpend || lastSpend < shift(today, -3) ? 'no_spend' : null;
  const sum = (ds: string[]) => ds.reduce((a, d) => a + (byDay.get(d) ?? 0), 0);
  let perDay = 0;
  if (stopped) {
    const last = days.slice(-7);
    perDay = last.length ? sum(last) / last.length : 0;
  } else {
    const from = days[0] > shift(today, -7) ? days[0] : shift(today, -7);
    const window: string[] = [];
    for (let d = from; d < today; d = shift(d, 1)) window.push(d);
    perDay = window.length ? sum(window) / window.length : byDay.get(today) ?? 0;
  }
  return { stopped, perDay, lastSpend, maxDay: days.length ? Math.max(...days.map((d) => byDay.get(d) ?? 0)) : 0 };
}
