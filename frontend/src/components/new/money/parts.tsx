'use client';

/**
 * Small parts shared by the Money pages of the new design. Presentation only:
 * every figure is passed in by the legacy panel/page that owns the data and
 * the actions. Styles: app/design-new-money.css (`nkm-`) + design-new-kit.css.
 */
import type { ReactNode } from 'react';
import { CourierLogo, isCourierBrand } from '@/components/icons/brand-logo';
import { COURIER_LABELS, type CourierType, type ReceivableAging } from '@/lib/couriers';

export const sym = (cur: string | null | undefined) => (!cur || cur === 'PKR' ? 'Rs' : cur);
/** Whole rupees from 1,000 up: paisa there is noise. Small amounts keep two places. */
export const num = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 });
export const short = (v: number) =>
  Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(2)}m` : Math.abs(v) >= 1e4 ? `${Math.round(v / 1e3)}k` : num(Math.round(v));

/** Money in the condensed face. The currency is small and quiet. */
export function Rs({
  v,
  cur,
  size = 22,
  tone,
  minus,
}: {
  v: number | null | undefined;
  cur?: string | null;
  size?: number;
  tone?: 'go' | 'stop' | 'muted';
  minus?: boolean;
}) {
  const color = tone === 'go' ? 'var(--nk-go-text)' : tone === 'stop' ? 'var(--nk-stop-text)' : tone === 'muted' ? 'var(--nf-muted)' : undefined;
  const neg = minus || (v != null && v < 0);
  return (
    <span className="nk-code" style={{ fontSize: size, color }}>
      {neg ? '−' : ''}
      <span style={{ fontSize: '0.55em', color: 'var(--nf-muted)', marginRight: 4 }}>{sym(cur)}</span>
      {num(v == null ? v : Math.abs(v))}
    </span>
  );
}

/** One hue from light to dark: darker = older money. */
export const AGE = [
  'color-mix(in srgb, var(--nf-move) 38%, var(--nf-paper))',
  'var(--nf-move)',
  'color-mix(in srgb, var(--nf-move) 45%, var(--nf-ink))',
  'var(--nf-ink)',
];
export const BANDS: Array<{ key: keyof ReceivableAging; label: string; s: string }> = [
  { key: 'd0_15', label: '0 to 15 days', s: 'Days: 0 to 15' },
  { key: 'd16_30', label: '16 to 30 days', s: '16 to 30' },
  { key: 'd31_60', label: '31 to 60 days', s: '31 to 60' },
  { key: 'd60plus', label: 'Over 60 days', s: 'Over 60' },
];

/** How old the money is. Bars on one page share `max`, so longer = more money. */
export function AgeBar({ aging, max, h = 16, cur }: { aging: ReceivableAging | null | undefined; max?: number; h?: number; cur?: string | null }) {
  const vals = BANDS.map((b) => Math.max(0, aging?.[b.key] ?? 0));
  const sum = vals.reduce((a, b) => a + b, 0);
  if (sum <= 0) return null;
  return (
    <span className="nkm-age" style={{ height: h }} role="img" aria-label={BANDS.map((b, i) => `${b.label} ${sym(cur)} ${num(vals[i])}`).join(', ')}>
      {vals.map((v, i) => (v > 0 ? <i key={i} style={{ width: `${(v / (max || sum)) * 100}%`, background: AGE[i] }} /> : null))}
    </span>
  );
}

export function Days({ d }: { d: number | null | undefined }) {
  if (d == null) return null;
  return <span className={`nkm-days ${d > 60 ? 'stop' : d > 30 ? 'wait' : ''}`}>{d === 0 ? 'Today' : `${d} ${d === 1 ? 'day' : 'days'}`}</span>;
}

export function Tag({ tone, children }: { tone?: 'go' | 'wait' | 'stop' | 'move'; children: ReactNode }) {
  return <span className={`nkm-tag ${tone ?? ''}`}>{children}</span>;
}

export function Paper({
  title,
  link,
  flush,
  className,
  children,
  id,
}: {
  title?: string;
  link?: ReactNode;
  flush?: boolean;
  className?: string;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className={`nk-card enter ${flush ? 'nk-flush' : ''} ${className ?? ''}`}>
      {(title || link) && (
        <div className="nk-card-h">
          <h2>{title}</h2>
          {link}
        </div>
      )}
      {children}
    </section>
  );
}

/** The courier's own wordmark, or its name when there is no logo file. */
export function Courier({ k, big }: { k: CourierType | string; big?: boolean }) {
  if (isCourierBrand(k)) return <CourierLogo courier={k} size={big ? 'sm' : 'xs'} />;
  return <span className="nkm-tag">{COURIER_LABELS[k as CourierType] ?? k}</span>;
}
