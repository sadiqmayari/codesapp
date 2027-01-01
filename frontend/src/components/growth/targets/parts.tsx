'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { readNumber } from '@/lib/growth-plan';

/** A number cell: shows grouped digits, takes "40.5m" too, reports only valid values. */
export function NumCell({ id, label, value, onChange, disabled, dirty, suffix, narrow }: {
  id: string; label: string; value: number | null; onChange: (v: number | null) => void; disabled?: boolean; dirty?: boolean; suffix?: string; narrow?: boolean;
}) {
  const show = (v: number | null) => (v == null ? '' : v.toLocaleString('en-US', { maximumFractionDigits: 2 }));
  const [text, setText] = useState(show(value));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(show(value));
    setBad(false);
  }, [value]);
  const commit = () => {
    const v = readNumber(text);
    if (v === undefined) return setBad(true);
    setBad(false);
    setText(show(v));
    if (v !== value) onChange(v);
  };
  return (
    <span className="relative inline-block w-full">
      <input
        id={id} aria-label={label} aria-invalid={bad || undefined} inputMode="decimal" disabled={disabled} value={text} placeholder="–"
        onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        className={cn('w-full rounded-lg border bg-sunken px-2.5 py-2 text-right text-sm font-semibold tabular-nums text-ink outline-none focus:border-brand-500 focus:bg-surface disabled:border-transparent disabled:bg-transparent disabled:px-0',
          narrow ? 'min-w-[64px]' : 'min-w-[104px]', suffix && !disabled && 'pr-7', bad ? 'border-red-500' : dirty ? 'border-violet-400' : 'border-line')}
      />
      {suffix && !disabled && <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-muted">{suffix}</span>}
      {bad && <span className="absolute right-0 top-full z-10 mt-1 whitespace-nowrap rounded bg-red-600 px-1.5 py-0.5 text-xs font-semibold text-white">Type a number</span>}
    </span>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, label, disabled }: {
  value: T; options: Array<[T, string]>; onChange: (v: T) => void; label: string; disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-0.5 rounded-lg bg-sunken p-1">
      {options.map(([k, text]) => (
        <button key={String(k)} type="button" disabled={disabled} aria-pressed={value === k} onClick={() => onChange(k)}
          className={cn('min-h-[36px] rounded-md px-3 text-sm font-bold transition-colors', value === k ? 'bg-ink text-surface' : 'text-muted hover:text-ink')}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** The first column stays in sight while a phone scrolls the table sideways. */
const first = 'first:text-left max-sm:first:sticky max-sm:first:left-0 max-sm:first:z-10 max-sm:first:bg-surface';
export const th = `whitespace-nowrap px-2 py-2 text-right text-xs font-semibold text-muted ${first}`;
export const td = `whitespace-nowrap border-t border-line px-2 py-2 text-right text-sm tabular-nums text-ink ${first}`;
