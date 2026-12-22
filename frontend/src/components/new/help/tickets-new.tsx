'use client';

/**
 * Tickets list, new design: what is waiting, by how long is left to answer.
 * Same rows, filters, selection and bulk actions as the page keeps.
 */
import type { Column } from '@/components/ui/data-table';
import {
  durationLabel,
  ticketSlaHours,
  ticketStatusLabel,
  ticketTypeLabel,
  codeLabel,
  RESOLUTION_CODES,
  type TicketCounts,
  type TicketListItem,
} from '@/lib/tickets';

const OPEN = ['open', 'in_progress', 'awaiting_customer'];
const CHANNEL: Record<string, string> = { messenger: 'Messenger', instagram: 'Instagram' };

const span = (mins: number) => {
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${mins % 60}m` : `${mins}m`;
};

/** Time left to answer (or how late), from the workspace's own hours per priority. */
export function timeLeft(t: TicketListItem, sla: { normal: number; high: number }) {
  const isOpen = OPEN.includes(t.status);
  const d = durationLabel(t.created_at, isOpen ? null : t.closed_at ?? t.updated_at);
  if (!isOpen) return { isOpen, late: false, text: d.label, word: 'to close' };
  const left = ticketSlaHours(t.priority, sla) * 60 - d.mins;
  return left >= 0 ? { isOpen, late: false, text: span(left), word: 'left' } : { isOpen, late: true, text: span(-left), word: 'late' };
}

export function TicketsHead({ counts, children }: { counts: TicketCounts | null; children?: React.ReactNode }) {
  const open = counts?.open_any ?? 0;
  const mine = counts?.mine ?? 0;
  const none = counts?.unassigned ?? 0;
  return (
    <>
      <div className="nk-head">
        <div>
          <h1>Tickets</h1>
          <p>Problems customers reported, soonest answer first.</p>
        </div>
        <div className="nkx-acts">{children}</div>
      </div>
      <section className="nkx-say">
        <b>{!counts ? 'Tickets' : open === 0 ? 'No ticket is waiting.' : `${open} ${open === 1 ? 'ticket waits' : 'tickets wait'} for an answer.`}</b>
        {counts && open > 0 && (
          <p>
            {mine} with you{none > 0 ? `, ${none} nobody has yet` : ''}.
          </p>
        )}
      </section>
    </>
  );
}

export function ticketColumnsNew(sla: { normal: number; high: number }): Column<TicketListItem>[] {
  return [
    {
      key: 'issue',
      header: 'Ticket',
      render: (t) => (
        <span className="nkx-tk">
          <b>
            {ticketTypeLabel(t.type)}
            {t.priority === 'high' && <span className="nkx-word stop">High</span>}
            {t.created_by === 'ai' && <span className="nkx-ai" title="Opened by the AI">AI</span>}
          </b>
          {t.description ? <q>{t.description.length > 140 ? `${t.description.slice(0, 140)}…` : t.description}</q> : null}
          <small>
            <span className="nk-code">{t.ticket_number}</span> · {t.contact?.name || t.contact?.phone || 'No name'}
            {t.conversation?.channel && CHANNEL[t.conversation.channel] ? ` · ${CHANNEL[t.conversation.channel]}` : ''}
          </small>
        </span>
      ),
    },
    {
      key: 'time',
      header: 'Answer in',
      render: (t) => {
        const l = timeLeft(t, sla);
        return (
          <span className={`nkx-left${l.late ? ' stop' : !l.isOpen ? ' done' : ''}`}>
            <b className="nk-code">{l.text}</b> {l.word}
          </span>
        );
      },
    },
    {
      key: 'order',
      header: 'Order',
      render: (t) => (t.linked_order_name ? <span className="nk-code">{t.linked_order_name}</span> : ''),
    },
    {
      key: 'who',
      header: 'Who has it',
      render: (t) => (t.assigned_user?.name ? t.assigned_user.name : <span className="nkx-word wait">Nobody has it</span>),
    },
    {
      key: 'state',
      header: 'Now',
      render: (t) => {
        const outcome = codeLabel(RESOLUTION_CODES, t.resolution_code ?? null);
        const tone = t.status === 'awaiting_customer' ? 'wait' : t.status === 'in_progress' ? 'move' : t.status === 'resolved' ? 'go' : '';
        return (
          <span>
            <span className={`nkx-word ${tone}`}>{t.status === 'awaiting_customer' ? 'Waits for them' : ticketStatusLabel(t.status)}</span>
            {outcome ? <small className="nkx-sub">{outcome}</small> : null}
          </span>
        );
      },
    },
  ];
}
