'use client';

import { useEffect, useRef, useState } from 'react';
import { resolveMotion } from '@/lib/motion';

/**
 * Counts up to `value` (ease-out, ~0.8 s) on mount and whenever it changes,
 * from the previous value. Instant when animations are Reduced or Off.
 * `format` renders each frame (money, %, compact…).
 */
export function AnimatedNumber({
  value,
  format = (n) => Math.round(n).toLocaleString('en-US'),
  duration = 800,
  className,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  className?: string;
}) {
  const [shown, setShown] = useState(() => (resolveMotion() === 'full' ? 0 : value));
  const from = useRef(shown);
  const raf = useRef<number>();

  useEffect(() => {
    if (!Number.isFinite(value)) return;
    cancelAnimationFrame(raf.current ?? 0);
    if (resolveMotion() !== 'full' || from.current === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const e = 1 - Math.pow(1 - t, 3);
      const v = a + (value - a) * e;
      setShown(v);
      from.current = v;
      if (t < 1) raf.current = requestAnimationFrame(step);
      else from.current = value;
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current ?? 0);
  }, [value, duration]);

  return (
    <span className={className} style={{ fontVariantNumeric: 'tabular-nums' }}>
      {format(shown)}
    </span>
  );
}
