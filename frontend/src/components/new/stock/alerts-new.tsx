'use client';

/**
 * Stock alerts, new design: one sentence, then the alerts as cards, worst
 * first, each with its own way out. State and handlers stay in the page.
 */
import Link from 'next/link';
import { fmtDate } from '@/lib/utils';
import { ALERT_META, type StockAlert } from '@/lib/inventory-v3';
import { Say, Word } from './stock-parts';

const ORDER: Record<string, number> = { oversold: 0, out: 1, low: 2, expiring: 3 };
const TONE: Record<string, 'stop' | 'wait'> = { oversold: 'stop', out: 'stop', low: 'wait', expiring: 'wait' };

export function AlertsHead({
  counts,
  valueText,
  agedPct,
}: {
  counts: Record<string, number>;
  valueText: string | null;
  agedPct: number | null;
}) {
  if (!counts || typeof counts !== 'object') counts = {};
  const over = counts.oversold ?? 0;
  const out = counts.out ?? 0;
  const low = counts.low ?? 0;
  const exp = counts.expiring ?? 0;
  const total = over + out + low + exp;
  const bits = [
    over ? `${over} oversold` : '',
    out ? `${out} out` : '',
    low ? `${low} running low` : '',
    exp ? `${exp} going out of date` : '',
  ].filter(Boolean);
  return (
    <>
      <div className="nk-head">
        <div>
          <h1>Alerts</h1>
          <p>Low means it runs out before a new delivery can arrive.</p>
        </div>
      </div>
      <Say
        sub={
          <>
            {bits.length ? `${bits.join(', ')}. ` : ''}
            {valueText ? `Stock on the shelves: ${valueText} at cost` : ''}
            {valueText && agedPct != null && agedPct > 0 ? `, ${agedPct}% older than 90 days` : ''}
            {valueText ? '.' : ''}
          </>
        }
      >
        {total === 0 ? 'Nothing needs you.' : `${total} ${total === 1 ? 'product needs' : 'products need'} you.`}
      </Say>
    </>
  );
}

export function AlertCards({
  alerts,
  busy,
  why,
  onAct,
  emptyText,
}: {
  alerts: StockAlert[] | null;
  busy: number | null;
  why: (a: StockAlert) => string;
  onAct: (a: StockAlert, action: 'snooze' | 'done' | 'open') => void;
  emptyText: string;
}) {
  if (!Array.isArray(alerts)) {
    return (
      <div className="nk-stack">
        <div className="nk-skel" style={{ height: 96 }} />
        <div className="nk-skel" style={{ height: 96 }} />
      </div>
    );
  }
  if (alerts.length === 0) return <p className="nk-card nk-empty">{emptyText}</p>;
  const sorted = [...alerts].sort((a, b) => (ORDER[a.kind] ?? 9) - (ORDER[b.kind] ?? 9));
  return (
    <ul className="nkx-cards">
      {sorted.map((a) => (
        <li key={a.id} className="nk-card nkx-alert" data-tone={TONE[a.kind] ?? 'wait'}>
          <div className="nkx-alert-h">
            <Word tone={TONE[a.kind] ?? 'wait'}>{ALERT_META[a.kind]?.label ?? a.kind}</Word>
            <span className="nk-muted nk-sm">since {fmtDate(a.firstAt)}</span>
          </div>
          <Link href={`/inventory?item=${a.itemId}`} className="nkx-alert-t">
            {a.detail?.title ?? `Item ${a.itemId}`}
          </Link>
          <p className="nk-muted nk-sm">{why(a)}</p>
          <div className="nkx-row-acts">
            {(a.kind === 'low' || a.kind === 'out') && a.state !== 'done' && (
              <Link href="/inventory/reorder" className="nkx-btn ink">
                Order again
              </Link>
            )}
            {a.state !== 'done' ? (
              <>
                <button type="button" className="nkx-btn" disabled={busy === a.id} onClick={() => onAct(a, 'snooze')}>
                  Later, 7 days
                </button>
                <button type="button" className="nkx-btn" disabled={busy === a.id} onClick={() => onAct(a, 'done')}>
                  Done
                </button>
              </>
            ) : (
              <button type="button" className="nkx-btn" disabled={busy === a.id} onClick={() => onAct(a, 'open')}>
                Open again
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
