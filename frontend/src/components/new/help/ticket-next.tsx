'use client';

/**
 * Ticket page, new design: the one next step, said in a sentence, and a foot
 * that stays in reach with that step's button. The ticket page keeps every
 * control; closing still goes through its own check (an outcome is needed).
 */
import { codeLabel, RESOLUTION_CODES, type TicketDetail } from '@/lib/tickets';

const OPEN = ['open', 'in_progress', 'awaiting_customer'];

type Step = { isOpen: boolean; say: string; sub: string; action: 'take' | 'close' | null };

export function nextStep(ticket: TicketDetail, meId: number | null): Step {
  const isOpen = OPEN.includes(ticket.status);
  if (!isOpen) {
    return {
      isOpen,
      say: ticket.status === 'rejected' ? 'Closed, not accepted.' : 'Closed.',
      sub: codeLabel(RESOLUTION_CODES, ticket.resolution_code ?? null) ?? '',
      action: null,
    };
  }
  if (!ticket.assigned_user_id) return { isOpen, say: 'Nobody has this ticket yet.', sub: '', action: meId != null ? 'take' : null };
  if (!ticket.linked_order_name) return { isOpen, say: 'Link the order it is about.', sub: 'Then you see its parcel and can send a new one.', action: null };
  if (ticket.status === 'awaiting_customer') return { isOpen, say: 'Waiting for the customer.', sub: 'Their reply lands here and moves the ticket on.', action: null };
  if (!ticket.resolution_code) return { isOpen, say: 'Fix it, then say what was done.', sub: 'A ticket can only be closed with an outcome.', action: null };
  return { isOpen, say: 'The outcome is set. Close the ticket.', sub: '', action: 'close' };
}

export function TicketNext({ ticket, meId }: { ticket: TicketDetail; meId: number | null }) {
  const s = nextStep(ticket, meId);
  return (
    <div className="nkx-next" data-open={s.isOpen ? '' : undefined}>
      <div>
        <small>Next step</small>
        <b>{s.say}</b>
        {s.sub ? <p>{s.sub}</p> : null}
      </div>
    </div>
  );
}

export function TicketFoot({
  ticket,
  meId,
  saving,
  error,
  onTake,
  onClose,
}: {
  ticket: TicketDetail;
  meId: number | null;
  saving: boolean;
  error?: string;
  onTake: () => void;
  onClose: () => void;
}) {
  const s = nextStep(ticket, meId);
  if (!s.isOpen) return null;
  return (
    <div className="nkx-tfoot">
      {error ? <p role="alert">{error}</p> : null}
      <div>
        {s.action !== 'close' && (
          <button type="button" className="nkx-btn" disabled={saving} onClick={onClose}>
            Close ticket
          </button>
        )}
        {s.action === 'take' && (
          <button type="button" className="nk-btn" disabled={saving} onClick={onTake}>
            Take it
          </button>
        )}
        {s.action === 'close' && (
          <button type="button" className="nk-btn" disabled={saving} onClick={onClose}>
            Close ticket
          </button>
        )}
      </div>
    </div>
  );
}
