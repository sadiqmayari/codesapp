'use client';

/** Small parts of the partner portal (styles: components/outside/pages.css). */
import type { ReactNode } from 'react';

const TONE: Record<string, string> = { active: 'go', paid: 'go', pending: 'wait', earned: 'wait', suspended: 'stop', overdue: 'stop' };
const NAME: Record<string, string> = {
  active: 'Live', pending: 'Waiting for approval', suspended: 'Suspended',
  paid: 'Paid', overdue: 'Overdue', cancelled: 'Cancelled', void: 'Void', earned: 'Owed to you',
};
export function StateTag({ s, name }: { s: string; name?: string }) {
  return <span className={`ou-tag ${TONE[s] ?? ''}`}>{name ?? NAME[s] ?? s}</span>;
}

export function Seg<T extends string>({ items, value, onChange, label }: { items: Array<[T, string, number?]>; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="ou-segs"><div className="ou-seg" role="group" aria-label={label}>
      {items.map(([k, t, n]) => (
        <button key={k || 'all'} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{t}{n != null ? <b>{n.toLocaleString()}</b> : null}</button>
      ))}
    </div></div>
  );
}

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="ou-pager">
      <button type="button" className="ou-btn sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {pages}</span>
      <button type="button" className="ou-btn sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

export function Waiting({ rows = 3 }: { rows?: number }) {
  return <div className="ou-skel" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <i key={i} />)}</div>;
}

export function Nothing({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="ou-none"><b>{title}</b>{children ? <p>{children}</p> : null}</div>;
}
