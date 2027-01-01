/**
 * Tenant-clock helpers for Growth Lab scheduling. Pure, unit-tested.
 */

/** Minutes the zone is ahead of UTC at `at`. */
export function tzOffsetMin(tz: string, at: Date): number {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(at)
    .reduce<Record<string, string>>((a, x) => ((a[x.type] = x.value), a), {});
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute));
  return Math.round((asUtc - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

/** "2026-12-10" + "20:00" on the tenant clock → the UTC instant. */
export function localToUtc(ymd: string, hhmm: string, tz: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const guess = new Date(Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)), h || 0, m || 0));
  const off = tzOffsetMin(tz, guess);
  return new Date(guess.getTime() - off * 60_000);
}

/**
 * The next free posting slot: the earliest configured time at least
 * `leadMin` from now whose day has fewer than `maxPerDay` items in `taken`.
 */
export function nextSlot(
  now: Date,
  tz: string,
  times: string[],
  taken: Date[],
  maxPerDay: number,
  leadMin = 60,
  horizonDays = 21,
  /** Days to leave out (YYYY-MM-DD), e.g. quiet days. */
  avoid: string[] = [],
): Date | null {
  const slots = [...times].filter((t) => /^\d{2}:\d{2}$/.test(t)).sort();
  if (!slots.length) return null;
  const dayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const used = new Map<string, number>();
  for (const t of taken) used.set(dayKey(t), (used.get(dayKey(t)) ?? 0) + 1);
  const takenMs = new Set(taken.map((t) => Math.round(t.getTime() / 60_000)));
  const today = dayKey(now);
  for (let i = 0; i < horizonDays; i++) {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    const ymd = d.toISOString().slice(0, 10);
    if ((used.get(ymd) ?? 0) >= maxPerDay || avoid.includes(ymd)) continue;
    for (const t of slots) {
      const at = localToUtc(ymd, t, tz);
      if (at.getTime() < now.getTime() + leadMin * 60_000) continue;
      if (takenMs.has(Math.round(at.getTime() / 60_000))) continue;
      return at;
    }
  }
  return null;
}
