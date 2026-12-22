'use client';

/**
 * Ticket page, new design: the one next step, said in a sentence, with its
 * button. The ticket page keeps every control; this only points at the next one.
 */
import { codeLabel, RESOLUTION_CODES, type TicketDetail } from '@/lib/tickets';

const OPEN = ['open', 'in_progress', 'awaiting_customer'];

export function TicketNext({
  ticket,
  meId,
  saving,
  onTake,
  onClose,
}: {
  ticket: TicketDetail;
  meId: number | null;
  saving: boolean;
  onTake: () => void;
  onClose: () => void;
}) {
  const isOpen = OPEN.includes(ticket.status);
  let say: string;
  let sub = '';
  let btn: { label: string; run: () => void } | null = null;
  if (!isOpen) {
    say = ticket.status === 'rejected' ? 'Closed, not accepted.' : 'Closed.';
    sub = codeLabel(RESOLUTION_CODES, ticket.resolution_code ?? null) ?? '';
  } else if (!ticket.assigned_user_id) {
    say = 'Nobody has this ticket yet.';
    if (meId != null) btn = { label: 'Take it', run: onTake };
  } else if (!ticket.linked_order_name) {
    say = 'Link the order it is about.';
    sub = 'Then you see its parcel and can send a new one.';
  } else if (ticket.status === 'awaiting_customer') {
    say = 'Waiting for the customer.';
    sub = 'Their reply lands here and moves the ticket on.';
  } else if (!ticket.resolution_code) {
    say = 'Fix it, then say what was done.';
    sub = 'A ticket can only be closed with an outcome.';
  } else {
    say = 'The outcome is set. Close the ticket.';
    btn = { label: 'Close ticket', run: onClose };
  }
  return (
    <div className="nkx-next" data-open={isOpen ? '' : undefined}>
      <div>
        <small>Next step</small>
        <b>{say}</b>
        {sub ? <p>{sub}</p> : null}
      </div>
      {btn && (
        <button type="button" className="nk-btn" disabled={saving} onClick={btn.run}>
          {btn.label}
        </button>
      )}
    </div>
  );
}
