'use client';

/**
 * New design only. One bar drawn against the break-even line: the bar starts
 * at the line and runs right (earns) or left (loses). Purely presentational.
 */
export function evenWord(value: number | null | undefined, even: number | null | undefined): 'earns' | 'loses' | null {
  if (value == null || even == null || !Number.isFinite(value) || !Number.isFinite(even)) return null;
  return value >= even ? 'earns' : 'loses';
}

export function EvenBar({ value, even, small }: { value: number | null | undefined; even: number | null | undefined; small?: boolean }) {
  if (value == null || even == null || !Number.isFinite(value) || !Number.isFinite(even) || even <= 0) return null;
  const max = Math.max(even * 2, value * 1.1, 0.01);
  const linePct = (even / max) * 100;
  const valPct = Math.max(0, Math.min(100, (value / max) * 100));
  const up = value >= even;
  const left = up ? linePct : valPct;
  const width = Math.max(1, Math.abs(valPct - linePct));
  return (
    <div
      className={small ? 'nka-even sm' : 'nka-even'}
      role="img"
      aria-label={`${value.toFixed(2)} back per rupee. You break even at ${even.toFixed(2)}.`}
    >
      <b className={up ? undefined : 'down'} style={{ left: `${left}%`, width: `${width}%` }} />
      <i style={{ left: `${linePct}%` }} />
    </div>
  );
}
