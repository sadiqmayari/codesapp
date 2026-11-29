'use client';

import { useEffect } from 'react';
import { useSocket } from '@/context/socket-context';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/components/toast';
import { playNotification } from '@/lib/notification-sound';
import { showMessageNotification } from '@/lib/notify';

/**
 * Headless: tells an agent when a chat lands on them — a teammate / bot
 * assigned it, or the AI handed it over — and when a support ticket is
 * assigned to them, opened by the AI, or the customer replied on it. Before, `conversation.assigned` only
 * refreshed lists, so nobody noticed a handoff until they scanned the inbox.
 */
export function AssignmentAlerts() {
  const { on } = useSocket();
  const { user } = useAuth();
  const toast = useToast();
  const me = user?.id ?? null;

  useEffect(() => {
    if (me == null) return;
    const alert = (conversationId: number, title: string, body: string) => {
      toast.info(`${title}: ${body}`);
      playNotification();
      if (typeof document !== 'undefined' && (document.hidden || !document.hasFocus())) {
        void showMessageNotification({ conversationId, title, body });
      }
    };
    const offAssigned = on<{ conversationId: number; userId: number | null; byUserId?: number | null }>(
      'conversation.assigned',
      (p) => {
        if (p.userId !== me || p.byUserId === me) return;
        alert(p.conversationId, 'Chat assigned to you', 'Open the inbox to reply');
      },
    );
    const offHandoff = on<{ conversationId: number; assignedUserId: number | null; reason?: string }>(
      'conversation.handoff',
      (p) => {
        // Assigned to me, or left in the pool (everyone who can see it hears it).
        if (p.assignedUserId != null && p.assignedUserId !== me) return;
        alert(p.conversationId, 'AI handed a chat to the team', p.reason || 'A customer needs a person');
      },
    );
    const offMention = on<{ conversationId: number; byName: string; excerpt: string }>(
      'note.mention',
      (p) => alert(p.conversationId, `${p.byName} mentioned you in a note`, p.excerpt),
    );
    // Support tickets (sent only to the people concerned by the server).
    type TicketPing = { ticketId: number; ticketNumber: string; conversationId: number; byUserId?: number; by?: string; type?: string };
    const offTicketAssigned = on<TicketPing>('ticket.assigned', (p) => {
      if (p.byUserId === me) return;
      alert(p.conversationId, `Ticket ${p.ticketNumber} assigned to you`, 'Open Tickets to work on it');
    });
    const offTicketReply = on<TicketPing>('ticket.customer_replied', (p) =>
      alert(p.conversationId, `Customer replied on ${p.ticketNumber}`, 'It is back to In progress'),
    );
    const offTicketAi = on<TicketPing>('ticket.created', (p) => {
      if (p.by !== 'ai') return;
      alert(p.conversationId, `AI opened ticket ${p.ticketNumber}`, 'A customer reported a problem with an order');
    });
    return () => {
      offAssigned();
      offHandoff();
      offMention();
      offTicketAssigned();
      offTicketReply();
      offTicketAi();
    };
  }, [on, me, toast]);

  return null;
}
