import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Backend serves media at {origin}/storage/media/... Resolve the origin at
 * RUNTIME from the browser — NEXT_PUBLIC_* is build-time inlined and the
 * build is produced off-host (same bug class as lib/api.ts). The /storage
 * mount is at the root origin, NOT under /api.
 */
export function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  // Local optimistic previews (object URLs / inline data) render as-is.
  if (/^(blob:|data:)/i.test(path)) return path;
  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001').replace(
          /\/+$/,
          '',
        );
  return `${origin}${path.startsWith('/') ? '' : '/'}${path}`;
}

// dd-MMM-yyyy everywhere (e.g. "15-Aug-2026") — the canonical product
// date format. Intl can't produce dashed dd-MMM-yyyy in one pass, so we
// pull the parts and assemble manually.
//
// Timezone resolution: the AuthProvider calls `setActiveTimeZone(tz)`
// after /auth/me returns, passing the company's IANA timezone (or null).
// `fmtDate`/`fmtTime`/`fmtDateTime` use that tz so every timestamp shown
// in the app renders in the TENANT'S clock — not the agent or admin's
// browser clock. null = fall back to the viewer's browser timezone.
let activeTimeZone: string | undefined = undefined;
let TIME_FMT: Intl.DateTimeFormat;
let DATE_PARTS: Intl.DateTimeFormat;
let WEEKDAY_FMT: Intl.DateTimeFormat; // "Mon" — for the chat-list "this week" bucket
let DAYKEY_FMT: Intl.DateTimeFormat; // tz-aware YYYY-MM-DD for today/yesterday compare

function rebuildFormatters() {
  TIME_FMT = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: activeTimeZone,
  });
  DATE_PARTS = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short', // short month name (Jan, Feb, …, May, …)
    day: '2-digit', // zero-padded day (01, 02, …, 16, …)
    timeZone: activeTimeZone,
  });
  WEEKDAY_FMT = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: activeTimeZone,
  });
  DAYKEY_FMT = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: activeTimeZone,
  });
}

rebuildFormatters();

/** Called by AuthProvider after /auth/me. Pass undefined/null to clear. */
export function setActiveTimeZone(tz: string | null | undefined): void {
  const next = tz ?? undefined;
  if (next === activeTimeZone) return;
  // Validate — Intl throws RangeError on a malformed IANA name. Silently
  // fall back to the browser default instead of breaking every render.
  if (next !== undefined) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: next }).format(new Date());
    } catch {
      activeTimeZone = undefined;
      rebuildFormatters();
      return;
    }
  }
  activeTimeZone = next;
  rebuildFormatters();
}

export function getActiveTimeZone(): string | undefined {
  return activeTimeZone;
}

/**
 * The UTC instant of midnight (start of day) at `date`, measured in the
 * TENANT'S timezone (`activeTimeZone`, or the browser's when unset). This is
 * what makes "Today"/"Last 7 days" mean the tenant's calendar day — not the
 * UTC day. Without it, a Pakistan (UTC+5) tenant's "today" started at 05:00
 * local and their order counts for a range were off by the early-morning hours
 * that fall in the previous UTC day.
 */
export function zonedStartOfDay(date: Date = new Date()): Date {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: activeTimeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const p = dtf.formatToParts(date).reduce<Record<string, number>>((a, x) => {
    if (x.type !== 'literal') a[x.type] = Number(x.value);
    return a;
  }, {});
  // The tz's wall-clock time for `date`, re-read as a UTC instant. The gap
  // between that and the real instant is the tz offset at this moment (DST-safe).
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  // Compare at SECOND precision: `asUtc` has no milliseconds, so the raw instant
  // must drop its ms too — otherwise offsetMs carries `date`'s ms and start-of-day
  // lands at midnight+Xms instead of exactly midnight. That few-ms drift made
  // `todayStart - 1ms` fall back inside today, collapsing the Yesterday range to
  // a zero-width window (from === to → always empty).
  const offsetMs = asUtc - (date.getTime() - date.getMilliseconds());
  const startWallUtc = Date.UTC(p.year, p.month - 1, p.day, 0, 0, 0);
  return new Date(startWallUtc - offsetMs);
}

/**
 * Timezone-aware date-range for the analytics/orders presets. Boundaries land on
 * the tenant's calendar-day start, so counts match what the tenant sees in
 * Shopify/their own clock. `to` is "now"; `from` is the start of the day
 * `days` days ago (days=0 → start of today).
 */
export function zonedPresetRange(days: number): { from: string; to: string } {
  const now = new Date();
  const todayStart = zonedStartOfDay(now);
  const from =
    days <= 0
      ? todayStart
      : new Date(todayStart.getTime() - days * 86_400_000);
  return { from: from.toISOString(), to: now.toISOString() };
}

/** The tenant-zone wall-clock {year, month(1-12), day} for an instant. */
function zonedYMD(date: Date): { year: number; month: number; day: number } {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: activeTimeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .formatToParts(date)
    .reduce<Record<string, number>>((a, x) => {
      if (x.type !== 'literal') a[x.type] = Number(x.value);
      return a;
    }, {});
  return { year: p.year, month: p.month, day: p.day };
}

/** UTC instant of midnight (wall-clock) for an arbitrary tenant-zone Y/M/D. */
function zonedWallStart(year: number, month: number, day: number): Date {
  const guessUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: activeTimeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
    .formatToParts(new Date(guessUtc))
    .reduce<Record<string, number>>((a, x) => {
      if (x.type !== 'literal') a[x.type] = Number(x.value);
      return a;
    }, {});
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const offsetMs = asUtc - guessUtc;
  return new Date(guessUtc - offsetMs);
}

/** Tenant-calendar "today": start of today → now. */
export function zonedTodayRange(): { from: string; to: string } {
  const now = new Date();
  return { from: zonedStartOfDay(now).toISOString(), to: now.toISOString() };
}

/** Tenant-calendar "yesterday": start of yesterday → just before today. */
export function zonedYesterdayRange(): { from: string; to: string } {
  const todayStart = zonedStartOfDay(new Date());
  const yesterdayStart = zonedStartOfDay(new Date(todayStart.getTime() - 1));
  return {
    from: yesterdayStart.toISOString(),
    to: new Date(todayStart.getTime() - 1).toISOString(),
  };
}

/**
 * Tenant-calendar month range. `offsetMonths` = 0 → this month (start of month
 * → now), −1 → last month (full calendar month). Boundaries land on the
 * tenant's clock so counts match the tenant's own month.
 */
export function zonedMonthRange(offsetMonths: number): {
  from: string;
  to: string;
} {
  const now = new Date();
  const { year, month } = zonedYMD(now);
  // Normalize (year, month0) after applying the offset.
  const base = month - 1 + offsetMonths;
  const y = year + Math.floor(base / 12);
  const m0 = ((base % 12) + 12) % 12;
  const monthStart = zonedWallStart(y, m0 + 1, 1);
  const nextMonthStart = zonedWallStart(
    m0 === 11 ? y + 1 : y,
    m0 === 11 ? 1 : m0 + 2,
    1,
  );
  const to = Math.min(now.getTime(), nextMonthStart.getTime() - 1);
  return { from: monthStart.toISOString(), to: new Date(to).toISOString() };
}

/** Tenant-calendar year-to-date: Jan 1 (tenant tz) → now. */
export function zonedYearToDate(): { from: string; to: string } {
  const now = new Date();
  const { year } = zonedYMD(now);
  return { from: zonedWallStart(year, 1, 1).toISOString(), to: now.toISOString() };
}

/** Tenant-calendar quarter-to-date: start of the current quarter → now. */
export function zonedQuarterToDate(): { from: string; to: string } {
  const now = new Date();
  const { year, month } = zonedYMD(now);
  const qStart = Math.floor((month - 1) / 3) * 3 + 1;
  return { from: zonedWallStart(year, qStart, 1).toISOString(), to: now.toISOString() };
}

/** Tenant-calendar half-year-to-date: start of the current H1/H2 → now. */
export function zonedHalfYearToDate(): { from: string; to: string } {
  const now = new Date();
  const { year, month } = zonedYMD(now);
  return {
    from: zonedWallStart(year, month <= 6 ? 1 : 7, 1).toISOString(),
    to: now.toISOString(),
  };
}

/**
 * Tenant-calendar "this week": from Monday 00:00 (tenant tz) → now. Mirrors the
 * server's GamificationService.periodRange('weekly') so the leaderboard board
 * and the weekly target/contest windows line up exactly.
 */
export function zonedWeekRange(): { from: string; to: string } {
  const now = new Date();
  const todayStart = zonedStartOfDay(now);
  const wdShort = new Intl.DateTimeFormat('en-US', {
    timeZone: activeTimeZone,
    weekday: 'short',
  }).format(now);
  const idx = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(wdShort);
  const back = idx < 0 ? 0 : idx;
  const from = zonedStartOfDay(new Date(todayStart.getTime() - back * 86_400_000));
  return { from: from.toISOString(), to: now.toISOString() };
}

/** Tenant-calendar "last week": previous Monday 00:00 → just before this Monday. */
export function zonedLastWeekRange(): { from: string; to: string } {
  const thisMon = new Date(zonedWeekRange().from);
  const lastMon = zonedStartOfDay(new Date(thisMon.getTime() - 7 * 86_400_000 + 12 * 3600_000));
  return { from: lastMon.toISOString(), to: new Date(thisMon.getTime() - 1).toISOString() };
}

function formatDDMMMYYYY(d: Date): string {
  const parts = DATE_PARTS.formatToParts(d);
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  return `${day}-${month}-${year}`;
}

export function fmtTime(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '';
  return TIME_FMT.format(d);
}

export function fmtDate(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '';
  return formatDDMMMYYYY(d);
}

export function fmtDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '';
  // dd-MMM-yyyy · HH:MM
  return `${formatDDMMMYYYY(d)} · ${TIME_FMT.format(d)}`;
}

/**
 * WhatsApp-style chat-list timestamp: today → time (11:05 PM), yesterday →
 * "Yesterday", within the last 7 days → weekday ("Mon"), older → dd-MMM-yyyy.
 * All buckets are computed in the tenant's active timezone.
 */
export function fmtListTime(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const kd = DAYKEY_FMT.format(d);
  if (kd === DAYKEY_FMT.format(now)) return TIME_FMT.format(d);
  const yest = new Date(now.getTime() - 86_400_000);
  if (kd === DAYKEY_FMT.format(yest)) return 'Yesterday';
  if (now.getTime() - d.getTime() < 7 * 86_400_000) return WEEKDAY_FMT.format(d);
  return formatDDMMMYYYY(d);
}

/**
 * Day bucket key (YYYY-MM-DD) for grouping messages by date — computed in the
 * TENANT's timezone (DAYKEY_FMT, en-CA → "2026-08-17"), NOT UTC. Using
 * toISOString() here put a 04:00 PKT message on the previous UTC day, so its
 * divider read "Yesterday". Must match the tenant clock like every other stamp.
 */
export function dayKey(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '';
  return DAYKEY_FMT.format(d);
}

export function dayLabel(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const today = new Date();
  const yest = new Date(today.getTime() - 86_400_000);
  if (dayKey(d) === dayKey(today)) return 'Today';
  if (dayKey(d) === dayKey(yest)) return 'Yesterday';
  return fmtDate(d);
}

/** Live countdown string for the 24-hour WhatsApp window. */
export function windowCountdown(
  expiresAt: string | null | undefined,
  now: number = Date.now(),
): { open: boolean; label: string } {
  if (!expiresAt) return { open: false, label: 'No active window' };
  const ms = new Date(expiresAt).getTime() - now;
  if (Number.isNaN(ms)) return { open: false, label: 'No active window' };
  if (ms <= 0) return { open: false, label: 'Window expired' };
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return { open: true, label: `${h}h ${m}m left` };
}

// ---------------------------------------------------------------------------
// Search & filter conventions — ONE tenant-clock day range for every custom
// date filter (attendance, analytics, leaderboard, orders, broadcasts…).
// Never build a range from `T00:00:00Z` (UTC) or `new Date('YYYY-MM-DDT00:00')`
// (browser clock): both drift by the tenant's UTC offset.
// ---------------------------------------------------------------------------

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Tenant-zone calendar day of an instant as `YYYY-MM-DD`. */
export function zonedYMDString(date: Date = new Date()): string {
  const { year, month, day } = zonedYMD(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Tenant-zone month of an instant as `YYYY-MM`. */
export function zonedMonthString(date: Date = new Date()): string {
  return zonedYMDString(date).slice(0, 7);
}

/**
 * Inclusive tenant-calendar range for two `YYYY-MM-DD` days:
 * `from` = start of `fromYMD`, `to` = the last millisecond of `toYMD`, both in
 * the tenant's timezone, returned as UTC ISO strings. Either bound may be
 * omitted. Swaps the two when from > to (callers should also block that in UI).
 */
export function zonedDayRange(
  fromYMD?: string | null,
  toYMD?: string | null,
): { from?: string; to?: string } {
  let f = fromYMD && YMD_RE.test(fromYMD) ? fromYMD : undefined;
  let t = toYMD && YMD_RE.test(toYMD) ? toYMD : undefined;
  if (f && t && f > t) [f, t] = [t, f];
  const out: { from?: string; to?: string } = {};
  if (f) {
    const [, y, m, d] = YMD_RE.exec(f)!;
    out.from = zonedWallStart(+y, +m, +d).toISOString();
  }
  if (t) {
    const [, y, m, d] = YMD_RE.exec(t)!;
    // Next tenant-day start minus 1ms. Date.UTC normalises day overflow.
    const next = new Date(Date.UTC(+y, +m - 1, +d + 1));
    const ns = zonedWallStart(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
    out.to = new Date(ns.getTime() - 1).toISOString();
  }
  return out;
}
