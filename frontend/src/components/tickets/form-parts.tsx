'use client';

import {
  ArrowLeftRight,
  CircleDollarSign,
  HelpCircle,
  MessageSquareWarning,
  MoreHorizontal,
  PackageX,
  Undo2,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/** Icon per ticket type (replaces the old emoji map). */
export const TICKET_TYPE_ICON: Record<string, LucideIcon> = {
  damaged: ShieldAlert,
  wrong_item: PackageX,
  missing: HelpCircle,
  exchange: ArrowLeftRight,
  return: Undo2,
  refund: CircleDollarSign,
  complaint: MessageSquareWarning,
  other: MoreHorizontal,
};

/** Small bold label above a field, with an optional required mark + right hint. */
export function FieldLabel({
  children,
  required,
  hint,
  htmlFor,
}: {
  children: React.ReactNode;
  required?: boolean;
  hint?: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-muted">
      {children}
      {required && <span className="text-rose-600">*</span>}
      {hint && <span className="ml-auto font-semibold">{hint}</span>}
    </label>
  );
}

/** Segmented control (2–4 options). */
export function Segmented<V extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: V;
  onChange: (v: V) => void;
  options: { value: V; label: React.ReactNode; tone?: 'danger'; disabled?: boolean }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex overflow-hidden rounded-lg border border-line">
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              'min-h-[40px] flex-1 px-2 py-2 text-xs font-semibold transition disabled:opacity-40',
              i > 0 && 'border-l border-line',
              on
                ? o.tone === 'danger'
                  ? 'bg-rose-50 text-rose-700'
                  : 'bg-brand-50 text-brand-700'
                : 'bg-surface text-muted hover:bg-sunken',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Label / value row in a summary card. */
export function SummaryRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 text-sm">
      <span className="shrink-0 text-muted">{label}</span>
      <span className="min-w-0 text-right font-semibold text-ink">{children}</span>
    </div>
  );
}

export function SummaryCard({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-2 rounded-xl border border-line bg-surface p-3">{children}</div>;
}

/** WhatsApp-style bubble previewing what the customer will receive. */
export function WhatsAppPreview({ text, note }: { text: string; note?: string }) {
  return (
    <div className="rounded-xl bg-[#e7f7ec] p-3 text-sm text-[#0b3d24] dark:bg-[#11291b] dark:text-[#cdebd8]">
      <p className="whitespace-pre-line break-words">{text}</p>
      <p className="mt-1 text-right text-xs opacity-70">{note ?? 'WhatsApp · your template (Settings → Tickets)'}</p>
    </div>
  );
}

/** Thumbnail: product photo when known, else a tinted tile with the first letter. */
export function Thumb({ src, title, size = 40 }: { src?: string | null; title: string; size?: number }) {
  const tones = ['bg-amber-100 text-amber-800', 'bg-sky-100 text-sky-800', 'bg-emerald-100 text-emerald-800', 'bg-rose-100 text-rose-800', 'bg-violet-100 text-violet-800'];
  const tone = tones[(title.charCodeAt(0) || 0) % tones.length];
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-lg border border-line object-cover" style={{ width: size, height: size }} />
    );
  }
  return (
    <span className={cn('grid shrink-0 place-items-center rounded-lg text-sm font-bold', tone)} style={{ width: size, height: size }} aria-hidden>
      {(title.trim()[0] || '?').toUpperCase()}
    </span>
  );
}

/** − n + stepper. */
export function Stepper({ value, onChange, min = 1, label }: { value: number; onChange: (n: number) => void; min?: number; label: string }) {
  return (
    <div className="flex shrink-0 items-center overflow-hidden rounded-lg border border-line" aria-label={label}>
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min - 1} className="h-8 w-8 bg-sunken font-bold text-ink" aria-label={`Fewer ${label}`}>
        −
      </button>
      <span className="w-8 text-center text-sm font-bold tabular-nums">{value}</span>
      <button type="button" onClick={() => onChange(value + 1)} className="h-8 w-8 bg-sunken font-bold text-ink" aria-label={`More ${label}`}>
        +
      </button>
    </div>
  );
}

export const fieldCls =
  'block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20';
