'use client';

/**
 * New design: the top of a payroll run. One sum, where it stands, and the
 * one button that moves it on. Figures and actions come from PayrollTab.
 */
import { Money, Tag, count } from './team-parts';

export function PayHeroNew({
  monthLabel,
  status,
  currency,
  totals,
  canAct,
  onApprove,
  onPaid,
}: {
  monthLabel: string;
  status: 'draft' | 'approved' | 'paid';
  currency: string;
  totals: { people: number; gross: number; deductions: number; commission: number; overtime: number; net: number };
  canAct: boolean;
  onApprove: () => void;
  onPaid: () => void;
}) {
  const sum = `${currency} ${Math.round(totals.net).toLocaleString('en-US')}`;
  const people = count(totals.people, 'person', 'people');
  return (
    <section className="nk-card nkp-pay">
      <p className="nk-muted nk-sm">
        Pay for {monthLabel} · {people}{' '}
        <Tag tone={status === 'paid' ? 'go' : status === 'approved' ? 'move' : 'wait'}>
          {status === 'paid' ? 'Paid' : status === 'approved' ? 'Approved, not paid yet' : 'Not approved yet'}
        </Tag>
      </p>
      <p className="nk-hero">
        <Money v={totals.net} cur={currency} size={44} />
      </p>
      <dl className="nkp-facts">
        <div>
          <dt>Before deductions</dt>
          <dd>
            <Money v={totals.gross} cur={currency} size={20} />
          </dd>
        </div>
        <div>
          <dt>Commission in it</dt>
          <dd>
            <Money v={totals.commission} cur={currency} size={20} />
          </dd>
        </div>
        <div>
          <dt>Overtime in it</dt>
          <dd>
            <Money v={totals.overtime} cur={currency} size={20} />
          </dd>
        </div>
        <div>
          <dt>Taken off</dt>
          <dd>
            <Money v={totals.deductions} cur={currency} size={20} />
          </dd>
        </div>
      </dl>
      {status === 'draft' && (
        <button type="button" className="nk-btn" disabled={!canAct} onClick={onApprove}>
          Approve pay for {people}, {sum}
        </button>
      )}
      {status === 'approved' && (
        <button type="button" className="nk-btn" onClick={onPaid}>
          Mark {sum} as paid
        </button>
      )}
    </section>
  );
}
