'use client';

/**
 * New design: the top of a payroll run. One sum, where it stands, and the
 * one button that moves it on. Figures and actions come from PayrollTab.
 */
import type { Payslip } from '@/lib/attendance';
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

/** Why a payslip is worth a look before approving (empty = nothing special). */
function payNotes(r: Payslip): string[] {
  return [
    !r.salary ? 'no salary set' : '',
    r.prorated ? 'part of the month' : '',
    r.absent ? `missed ${count(r.absent, 'day')}` : '',
    r.unpaidLeave ? `${count(r.unpaidLeave, 'day')} unpaid leave` : '',
    r.lateDeduction ? `late ${r.lateCount} ${r.lateCount === 1 ? 'time' : 'times'}` : '',
    r.halfDayDeduction ? count(r.halfDay, 'half day') : '',
    r.autoCheckoutDeduction ? `${count(r.autoClosed, 'day')} closed on ${r.autoClosed === 1 ? 'its' : 'their'} own` : '',
    r.overtimePay ? 'overtime' : '',
    r.adjustmentsPlus ? 'extra added by hand' : '',
    r.adjustmentsMinus ? 'amount taken off by hand' : '',
  ].filter(Boolean);
}

export function PayLookNew({ rows, currency, onOpen }: { rows: Payslip[]; currency: string; onOpen: (r: Payslip) => void }) {
  const look = rows.map((r) => ({ r, notes: payNotes(r) })).filter((x) => x.notes.length);
  if (!rows.length) return null;
  const plain = rows.length - look.length;
  return (
    <section className="nk-card nkp-look">
      <div className="nk-card-h">
        <h2>{look.length ? `Look at these ${look.length}` : 'Nothing special this month'}</h2>
        {look.length > 0 && <span className="nk-count wait">{look.length}</span>}
      </div>
      {look.length > 0 && (
        <ul className="nkp-plain">
          {look.map(({ r, notes }) => (
            <li key={r.userId}>
              <button type="button" onClick={() => onOpen(r)} aria-label={`Open ${r.name}'s payslip`}>
                <span className="grow">
                  <b>{r.name}</b>
                  <small>{notes.join(', ')}</small>
                </span>
                <Money v={r.netPayable} cur={currency} size={20} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="nk-muted nk-sm">
        {plain ? `${count(plain, 'person', 'people')} with nothing special. ` : ''}Everyone is in the list below. Tap a name for the payslip.
      </p>
    </section>
  );
}
