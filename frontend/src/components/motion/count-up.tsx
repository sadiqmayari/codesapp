'use client';

import { AnimatedNumber } from './animated-number';

/**
 * Counts up the first number inside an already-formatted value, keeping its
 * prefix/suffix and format ("Rs 865,240", "82%", "1.4x", "12,034"). Anything
 * that isn't a string/number (or has no number) renders unchanged, so KPI
 * tiles can wrap their `value` blindly.
 */
const NUM = /-?\d[\d,]*(?:\.\d+)?/;

export function CountUp({ value }: { value: React.ReactNode }) {
  if (typeof value !== 'string' && typeof value !== 'number') return <>{value}</>;
  const text = String(value);
  const match = text.match(NUM);
  if (!match || match.index === undefined) return <>{value}</>;
  const raw = match[0];
  const n = Number(raw.replace(/,/g, ''));
  if (!Number.isFinite(n)) return <>{value}</>;
  const decimals = raw.includes('.') ? raw.split('.')[1].length : 0;
  const grouped = raw.includes(',');
  const before = text.slice(0, match.index);
  const after = text.slice(match.index + raw.length);
  const fmt = (v: number) =>
    before +
    v.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: grouped,
    }) +
    after;
  return <AnimatedNumber value={n} format={fmt} />;
}
