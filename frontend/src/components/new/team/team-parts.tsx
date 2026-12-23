'use client';

/**
 * Shared drawings of the new design's Team pages (attendance, pay,
 * performance). Styles: app/design-new-kit.css (`nk-`) and
 * app/design-new-team.css (`nkp-`). Rendered only under the new design.
 */
import { tenantHHMM, tenantNowHHMM, toMin, type AttendanceCell } from '@/lib/attendance';

export const num = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '—' : Math.round(n).toLocaleString('en-US'));
export const first = (name: string) => name.split(/\s+/)[0] || name;
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || '?';

/** "Ali", "Ali and Sara", "Ali, Sara and Omar". */
export function andList(xs: string[]): string {
  if (xs.length <= 1) return xs[0] ?? '';
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "9:05" from minutes of a day (wraps past midnight). */
export function hm(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
/** "7 h 20 min" */
export function dur(min: number | null | undefined): string {
  if (min == null) return '—';
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 60)} h`;
}
/** Minutes of the tenant day for an instant (null when missing). */
export const minOf = (iso: string | null | undefined): number | null => (iso ? toMin(tenantHHMM(iso)) : null);
export const nowMin = () => toMin(tenantNowHHMM());

export function Money({ v, cur = 'Rs', size = 24, sign }: { v: number | null | undefined; cur?: string | null; size?: number; sign?: boolean }) {
  const neg = (v ?? 0) < 0;
  return (
    <span className="nk-code" style={{ fontSize: size }}>
      <span style={{ fontSize: '0.55em', color: 'var(--nf-muted)', marginRight: 4 }}>{cur || 'Rs'}</span>
      {sign && v != null && v !== 0 ? (neg ? '−' : '+') : neg ? '−' : ''}
      {num(v == null ? null : Math.abs(v))}
    </span>
  );
}

export function Face({ name, size = 40 }: { name: string; size?: number }) {
  return (
    <span className="nk-av" aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>
      {initials(name)}
    </span>
  );
}

export function Tag({ tone, children }: { tone?: 'go' | 'wait' | 'stop' | 'move'; children: React.ReactNode }) {
  return <span className={`nkp-tag ${tone ?? ''}`}>{children}</span>;
}

/* ------------------------------------------------------------ the day picture */

export interface DaySpan {
  /** Planned start and end, minutes (end may pass 1440 for a night shift). */
  start: number;
  end: number;
  /** No fixed start: the plan is only a length. */
  flex?: boolean;
  in: number | null;
  out: number | null;
  /** Minutes late (drawn striped between plan start and arrival). */
  late?: number;
  state?: 'miss' | 'away' | 'off';
}
export interface DayAxis {
  a: number;
  b: number;
  now: number | null;
}

/** Shift times of one person as minutes that only grow (night shifts pass 1440). */
export function spanOf(o: {
  start: string;
  end: string | null;
  flexible?: boolean;
  requiredMinutes?: number | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  lateByMin?: number;
  state?: DaySpan['state'];
}): DaySpan {
  const s0 = toMin(o.start || '09:00');
  let i = minOf(o.checkInAt);
  let s = s0;
  let e = o.end ? toMin(o.end) : s0 + (o.requiredMinutes ?? 480);
  if (o.flexible) {
    s = i ?? s0;
    e = s + (o.requiredMinutes ?? 480);
  } else if (e <= s) e += 1440;
  if (i != null && !o.flexible && i < s - 360) i += 1440;
  let out = minOf(o.checkOutAt);
  if (out != null && i != null && out < i) out += 1440;
  return { start: s, end: e, flex: !!o.flexible, in: i, out, late: o.lateByMin && o.lateByMin > 0 ? o.lateByMin : 0, state: o.state };
}

/** One axis for a list of days: whole hours around everything that is drawn. */
export function axisFor(spans: DaySpan[], withNow: boolean): DayAxis {
  let now: number | null = withNow ? nowMin() : null;
  let lo = Infinity;
  let hi = -Infinity;
  for (const x of spans) {
    if (x.state === 'off') continue;
    lo = Math.min(lo, x.start, x.in ?? x.start);
    hi = Math.max(hi, x.end, x.out ?? x.end);
  }
  if (!Number.isFinite(lo)) {
    lo = 540;
    hi = 1080;
  }
  if (now != null && now < lo - 120 && hi > 1440) now += 1440;
  if (now != null && now > lo - 180 && now < hi + 180) {
    lo = Math.min(lo, now);
    hi = Math.max(hi, now);
  } else now = null;
  let a = Math.floor((lo - 30) / 60) * 60;
  let b = Math.ceil((hi + 30) / 60) * 60;
  if (b - a < 480) {
    const add = Math.ceil((480 - (b - a)) / 120) * 60;
    a -= add;
    b += add;
  }
  return { a, b, now };
}
const at = (ax: DayAxis, v: number) => Math.max(0, Math.min(100, ((v - ax.a) / (ax.b - ax.a)) * 100));
const box = (ax: DayAxis, a: number, b: number) => ({ left: `${at(ax, a)}%`, width: `${Math.max(0, at(ax, b) - at(ax, a))}%` });
function hoursOf(ax: DayAxis): number[] {
  const span = (ax.b - ax.a) / 60;
  const step = span > 16 ? 4 : span > 9 ? 2 : 1;
  const out: number[] = [];
  for (let h = Math.ceil(ax.a / 60); h * 60 <= ax.b; h += step) out.push(h);
  return out;
}

/** The plan as an outline, the real time as a filled bar, the late part striped. */
export function DayBar({ x, ax, big, label }: { x: DaySpan; ax: DayAxis; big?: boolean; label: string }) {
  const stop = x.out ?? (ax.now != null && x.in != null ? Math.max(ax.now, x.in) : x.in);
  const planEnd = x.end;
  return (
    <span className={`nkp-bar ${big ? 'big' : ''}`} role="img" aria-label={label}>
      {x.state !== 'off' && <i className={`plan ${x.state === 'miss' ? 'miss' : ''} ${x.state === 'away' ? 'away' : ''} ${x.flex ? 'any' : ''}`} style={box(ax, x.start, planEnd)} />}
      {x.in != null && !x.flex && (x.late ?? 0) > 0 && x.in > x.start && <i className="late" style={box(ax, x.start, x.in)} />}
      {x.in != null && stop != null && (
        <i className={`work ${x.out == null ? 'open' : ''}`} style={box(ax, x.in, x.flex ? stop : Math.max(x.in, Math.min(stop, planEnd)))} />
      )}
      {x.in != null && stop != null && !x.flex && stop > planEnd && <i className="work more" style={box(ax, Math.max(planEnd, x.in), stop)} />}
    </span>
  );
}
/** Hours over the bars. With a clock the nearest hour label makes room for it. */
export function Axis({ ax, sticky }: { ax: DayAxis; sticky?: boolean }) {
  const hs = hoursOf(ax);
  return (
    <div className={`nkp-axis ${sticky ? 'sticky' : ''}`} aria-hidden="true">
      <div>
        {hs
          .filter((h) => ax.now == null || Math.abs(h * 60 - ax.now) > (ax.b - ax.a) / 12)
          .map((h) => (
            <span key={h} style={{ left: `${at(ax, h * 60)}%` }}>
              {((h % 24) + 24) % 24}
            </span>
          ))}
        {ax.now != null && <b style={{ left: `${at(ax, ax.now)}%` }}>{hm(ax.now)}</b>}
      </div>
    </div>
  );
}
export function Lines({ ax }: { ax: DayAxis }) {
  return (
    <div className="nkp-lines" aria-hidden="true">
      {hoursOf(ax).map((h) => (
        <i key={h} style={{ left: `${at(ax, h * 60)}%` }} />
      ))}
      {ax.now != null && <i className="now" style={{ left: `${at(ax, ax.now)}%` }} />}
    </div>
  );
}

/* ------------------------------------------------------------ one day as one mark */

export type DayKind = 'P' | 'C' | 'L' | 'A' | 'V' | 'H' | 'O' | 'M' | 'N';
export const KIND_WORD: Record<DayKind, string> = {
  P: 'On time',
  C: 'Closed on its own',
  L: 'Late',
  A: 'Missed',
  V: 'Leave',
  H: 'Half day',
  O: 'Day off',
  M: 'Not marked',
  N: 'Not yet',
};
export function kindOf(c: AttendanceCell | undefined | null, off: boolean, future: boolean): DayKind {
  if (!c) return off ? 'O' : future ? 'N' : 'M';
  if (c.status === 'present' && c.isLate) return 'L';
  if (c.status === 'present') return c.checkoutSource === 'auto' || c.checkoutSource === 'auto_activity' ? 'C' : 'P';
  if (c.status === 'half_day') return 'H';
  if (c.status === 'leave') return 'V';
  if (c.status === 'holiday') return 'O';
  return 'A';
}
/** Told apart by shape first, colour second. */
export function Mark({ k, size = 14 }: { k: DayKind; size?: number | string }) {
  const art: Record<DayKind, React.ReactNode> = {
    P: <rect x="4" y="5" width="6" height="6" rx="1.5" fill="var(--nk-faint)" />,
    C: (
      <>
        <rect x="4" y="5" width="6" height="6" rx="1.5" fill="var(--nk-faint)" />
        <circle cx="11" cy="4" r="2" fill="var(--nk-wait)" />
      </>
    ),
    L: <rect x="4" y="1" width="6" height="14" rx="1.5" fill="var(--nk-wait)" />,
    A: <path d="M3 4l8 8M11 4l-8 8" stroke="var(--nk-stop-text)" strokeWidth="2.8" strokeLinecap="round" />,
    V: <rect x="3.7" y="4.7" width="6.6" height="6.6" rx="1.5" fill="none" stroke="var(--nf-ink)" strokeWidth="1.5" />,
    H: (
      <>
        <rect x="3.7" y="4.7" width="6.6" height="6.6" rx="1.5" fill="none" stroke="var(--nk-faint)" strokeWidth="1.4" />
        <path d="M4 5h3v6H4z" fill="var(--nk-faint)" />
      </>
    ),
    O: null,
    M: <circle cx="7" cy="8" r="2.2" fill="none" stroke="var(--nk-perf)" strokeWidth="1.3" strokeDasharray="2 1.6" />,
    N: <circle cx="7" cy="8" r="1.2" fill="var(--nk-perf)" />,
  };
  const h = typeof size === 'number' ? (size * 16) / 14 : 16;
  return (
    <svg width={size} height={h} viewBox="0 0 14 16" aria-hidden="true">
      {art[k]}
    </svg>
  );
}
export function Legend({ keys = ['P', 'L', 'A', 'V', 'H', 'C'] }: { keys?: DayKind[] }) {
  return (
    <div className="nkp-leg">
      {keys.map((k) => (
        <span key={k}>
          <Mark k={k} />
          {KIND_WORD[k]}
        </span>
      ))}
    </div>
  );
}

/** "Wednesday 16 December" for a bare YYYY-MM-DD. */
export function dayLong(ymd: string): string {
  return new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}
export function monthName(ym: string): string {
  return new Date(`${ym.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
}
export const dayNum = (ymd: string) => Number(ymd.slice(8, 10));
/** 0 = Sunday. */
export const weekdayOf = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
export const WD2 = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

/** A numbered heading inside a step form (spans the form grid). */
export function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h4 className="nkp-step">
      <i aria-hidden="true">{n}</i>
      {children}
    </h4>
  );
}
