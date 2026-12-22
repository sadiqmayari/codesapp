'use client';

/**
 * Small parts of the redesigned Stock screens. Presentational only: every
 * figure and handler comes from the page that owns the state.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';

const cx = (...a: Array<string | false | null | undefined>) => a.filter(Boolean).join(' ');

export interface ToolItem {
  href: string;
  label: string;
  icon?: LucideIcon;
  active?: boolean;
  n?: number | null;
  tone?: 'stop' | 'wait';
}

/** The other pages of a section, as one line that scrolls sideways. */
export function ToolsLine({ items, label }: { items: ToolItem[]; label: string }) {
  return (
    <nav aria-label={label} className="nkx-tools">
      {items.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.active ? 'page' : undefined}>
          {t.icon && <t.icon size={18} aria-hidden="true" />}
          {t.label}
          {t.n ? <b className={cx('nkx-tn', t.tone)}>{t.n}</b> : null}
        </Link>
      ))}
    </nav>
  );
}

/** The answer of the page in one sentence, then one quiet line. */
export function Say({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <section className="nkx-say">
      <p>{children}</p>
      {sub ? <p>{sub}</p> : null}
    </section>
  );
}

/** A row that opens a filter or a place, with the number that matters in front. */
export function ActRow({
  n,
  tone,
  title,
  sub,
  onClick,
  href,
  active,
}: {
  n: ReactNode;
  tone?: 'stop' | 'wait';
  title: string;
  sub?: string;
  onClick?: () => void;
  href?: string;
  active?: boolean;
}) {
  const body = (
    <>
      <span className={cx('nk-count', tone)}>{n}</span>
      <span className="grow">
        <b>{title}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
      <ChevronRight size={20} aria-hidden="true" />
    </>
  );
  if (href) {
    return (
      <Link href={href} className="nk-li">
        {body}
      </Link>
    );
  }
  return (
    <button type="button" className="nk-li" aria-pressed={active ? true : undefined} onClick={onClick}>
      {body}
    </button>
  );
}

/** How long the stock lasts, on a two-week line. Hatched = nothing to sell. */
export function Life({ days, out }: { days: number | null; out?: boolean }) {
  const span = 14;
  const w = out ? 0 : days == null ? 100 : Math.min(100, (Math.min(days, span) / span) * 100);
  return (
    <span className="nkx-life" aria-hidden="true">
      <i className="on" style={{ width: `${w}%` }} />
      {out && <i className="gap" style={{ left: 0, right: 0 }} />}
    </span>
  );
}

/** Steps of a purchase order. `at` = index of the step it stands on. */
export function Path({ steps, at, late, done }: { steps: string[]; at: number; late?: boolean; done?: boolean }) {
  return (
    <ol className={cx('nkx-path', late && 'late')}>
      {steps.map((t, i) => (
        <li key={t} className={i < at || done ? 'd' : i === at ? 'now' : undefined}>
          <i />
          {t}
        </li>
      ))}
    </ol>
  );
}

export const PO_STEPS = ['Draft', 'Asked', 'Partly here', 'All here'];
/** Where a purchase order stands on PO_STEPS (cancelled and closed read as ended). */
export function poAt(status: string): { at: number; done: boolean } {
  if (status === 'draft') return { at: 0, done: false };
  if (status === 'sent') return { at: 1, done: false };
  if (status === 'partial') return { at: 2, done: false };
  if (status === 'received') return { at: 3, done: true };
  return { at: 0, done: false };
}

/** Progress as blocks: "3 of 7 products". */
export function Dots({ done, of, label }: { done: number; of: number; label: string }) {
  const n = Math.min(of, 24);
  const on = of > 0 ? Math.round((done / of) * n) : 0;
  return (
    <div className="nkx-dots" aria-label={label}>
      {Array.from({ length: n }, (_, i) => (
        <i key={i} className={i < on ? 'on' : undefined} />
      ))}
      <span>{label}</span>
    </div>
  );
}

/** A + B = C in the condensed face (on the shelf, held, to sell). */
export function Sum({ parts }: { parts: Array<{ v: ReactNode; label: string; sign?: string; tone?: 'stop' }> }) {
  return (
    <section className="nk-card nkx-sum">
      {parts.map((p, i) => (
        <span key={p.label} className="nkx-sum-p">
          {i > 0 && <i>{p.sign ?? ''}</i>}
          <span className={p.tone === 'stop' ? 'stop' : undefined}>
            <b className="nk-code">{p.v}</b>
            <small>{p.label}</small>
          </span>
        </span>
      ))}
    </section>
  );
}

/** Word with a colour: red = problem, amber = waiting, cyan = moving, green = arrived. */
export function Word({ tone, children }: { tone?: 'stop' | 'wait' | 'move' | 'go'; children: ReactNode }) {
  return <span className={cx('nkx-word', tone)}>{children}</span>;
}
