'use client';

/**
 * Stock counts, new design: counts still running first, as cards with how far
 * they are; finished ones below as a plain list. Data stays in the page.
 */
import Link from 'next/link';
import { fmtDateTime } from '@/lib/utils';
import type { CountSummary } from '@/lib/inventory-ops';
import { Dots, Word } from './stock-parts';

const diffText = (c: CountSummary) =>
  c.mode === 'opening'
    ? 'First count'
    : c.variance == null
      ? 'Difference hidden'
      : c.variance === 0
        ? 'No difference'
        : `${c.variance > 0 ? '+' : ''}${c.variance} pieces`;

export function CountCards({ rows, empty }: { rows: CountSummary[] | null; empty: React.ReactNode }) {
  if (!Array.isArray(rows)) {
    return (
      <div className="nk-stack">
        <div className="nk-skel" style={{ height: 110 }} />
        <div className="nk-skel" style={{ height: 110 }} />
      </div>
    );
  }
  if (rows.length === 0) return <>{empty}</>;
  const running = rows.filter((c) => c.status === 'draft' || c.status === 'applying');
  const ended = rows.filter((c) => c.status !== 'draft' && c.status !== 'applying');
  return (
    <div className="nk-stack">
      {running.length > 0 && (
        <ul className="nkx-cards">
          {running.map((c) => (
            <li key={c.id}>
              <Link href={`/inventory/counts/${c.id}`} className="nk-card nkx-po">
                <div className="nkx-po-h">
                  <b className="nk-code">{c.number}</b>
                  <span className="nkx-po-sup">{c.scope ?? 'Anything scanned'}</span>
                  <Word tone={c.status === 'applying' ? 'move' : 'wait'}>{c.status === 'applying' ? 'Saving' : 'Running'}</Word>
                </div>
                <Dots done={c.counted} of={c.lines} label={`${c.counted} of ${c.lines} products counted`} />
                <p className="nk-muted nk-sm">
                  {c.location}. Started {fmtDateTime(c.createdAt)}.{c.blind ? ' Counter does not see the expected number.' : ''}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {ended.length > 0 && (
        <section className="nk-card nk-flush">
          <div className="nk-card-h">
            <h2>Finished</h2>
          </div>
          {ended.map((c) => (
            <Link key={c.id} href={`/inventory/counts/${c.id}`} className="nk-li">
              <span className="grow">
                <b>
                  <span className="nk-code">{c.number}</span> {c.scope ?? c.location}
                </b>
                <small>
                  {c.status === 'cancelled' ? 'Cancelled' : diffText(c)}. {c.counted} of {c.lines} counted, {fmtDateTime(c.appliedAt ?? c.createdAt)}
                </small>
              </span>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
