import { Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';
import { OPEN_STATUSES } from '../../modules/tickets/ticket-rules';

type Gateway = {
  emitToCompany?: (c: number, e: string, p: unknown) => void;
  emitToUsers?: (ids: number[], e: string, p: unknown) => void;
  emitToPrivileged?: (c: number, e: string, p: unknown) => void;
};

/**
 * Ticket side-effects that other modules trigger (inbound customer messages,
 * agent replies, courier returns) WITHOUT importing TicketsModule — it imports
 * InboxModule, so the inbox can't import it back. @Global via CommonModule;
 * writes Prisma directly and resolves the socket gateway lazily (ModuleRef).
 * Every method is best-effort and never throws.
 */
@Injectable()
export class TicketHooksService {
  private readonly logger = new Logger(TicketHooksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleRef: ModuleRef,
  ) {}

  private gateway(): Gateway | null {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { InboxGateway } = require('../../modules/inbox/inbox.gateway');
      return this.moduleRef.get(InboxGateway, { strict: false }) as Gateway;
    } catch {
      return null;
    }
  }

  /** `ticket.updated {ticketId, conversationId}` — id only; clients refetch with RBAC. */
  emitUpdated(companyId: number, ticketId: number, conversationId: number | null, change?: string) {
    try {
      this.gateway()?.emitToCompany?.(companyId, 'ticket.updated', { ticketId, conversationId, change });
    } catch {
      /* socket down */
    }
  }

  /** Personal alert to one or more users (assigned / customer replied). */
  alertUsers(userIds: (number | null | undefined)[], event: string, payload: unknown) {
    const ids = [...new Set(userIds.filter((v): v is number => typeof v === 'number'))];
    if (!ids.length) return;
    try {
      this.gateway()?.emitToUsers?.(ids, event, payload);
    } catch {
      /* socket down */
    }
  }

  alertPrivileged(companyId: number, event: string, payload: unknown) {
    try {
      this.gateway()?.emitToPrivileged?.(companyId, event, payload);
    } catch {
      /* socket down */
    }
  }

  private async openTicket(companyId: number, conversationId: number) {
    return this.prisma.supportTicket.findFirst({
      where: { company_id: companyId, conversation_id: conversationId, status: { in: [...OPEN_STATUSES] } },
      orderBy: { created_at: 'desc' },
      select: { id: true, ticket_number: true, status: true, assigned_user_id: true },
    });
  }

  /**
   * A customer wrote in a chat with an open ticket: the message (or photo) goes
   * on the ticket timeline, and `awaiting_customer` flips back to `in_progress`.
   */
  async onCustomerMessage(
    companyId: number,
    conversationId: number,
    msg: { type: string; content?: string | null; mediaUrl?: string | null },
  ): Promise<void> {
    try {
      const t = await this.openTicket(companyId, conversationId);
      if (!t) return;
      const isPhoto = msg.type === 'image' || msg.type === 'sticker';
      const text = (msg.content ?? '').trim().slice(0, 1000);
      const body = isPhoto
        ? [text, msg.mediaUrl ? `[photo] ${msg.mediaUrl}` : '[photo]'].filter(Boolean).join('\n')
        : text || `[${msg.type}]${msg.mediaUrl ? ` ${msg.mediaUrl}` : ''}`;
      const flip = t.status === 'awaiting_customer';
      await this.prisma.$transaction([
        this.prisma.ticketEvent.create({
          data: {
            company_id: companyId,
            ticket_id: t.id,
            kind: isPhoto ? 'photo_received' : 'customer_message',
            actor: 'customer',
            body,
          },
        }),
        ...(flip
          ? [
              this.prisma.supportTicket.update({ where: { id: t.id }, data: { status: 'in_progress' } }),
              this.prisma.ticketEvent.create({
                data: {
                  company_id: companyId,
                  ticket_id: t.id,
                  kind: 'status_change',
                  actor: 'customer',
                  body: 'Awaiting customer → In progress (customer replied)',
                },
              }),
            ]
          : [this.prisma.supportTicket.update({ where: { id: t.id }, data: { updated_at: new Date() } })]),
      ]);
      this.emitUpdated(companyId, t.id, conversationId, 'customer');
      if (flip) {
        this.alertUsers([t.assigned_user_id], 'ticket.customer_replied', {
          ticketId: t.id,
          ticketNumber: t.ticket_number,
          conversationId,
        });
      }
    } catch (e) {
      this.logger.debug(`onCustomerMessage(${conversationId}) skipped: ${(e as Error).message}`);
    }
  }

  /** First human reply after a ticket opened → stamp first_response_at once. */
  async onAgentReply(companyId: number, conversationId: number): Promise<void> {
    try {
      await this.prisma.supportTicket.updateMany({
        where: {
          company_id: companyId,
          conversation_id: conversationId,
          status: { in: [...OPEN_STATUSES] },
          first_response_at: null,
        },
        data: { first_response_at: new Date() },
      });
    } catch {
      /* best-effort */
    }
  }

  /** The item collected on a replacement came back to the warehouse. */
  async onReplacementReturned(companyId: number, shipment: {
    replacement_of_ticket_id: number | null;
    courier_tracking_number: string | null;
    shopify_order_name: string | null;
  }): Promise<void> {
    const ticketId = shipment.replacement_of_ticket_id;
    if (!ticketId) return;
    try {
      const t = await this.prisma.supportTicket.findFirst({
        where: { id: ticketId, company_id: companyId },
        select: { id: true, conversation_id: true, assigned_user_id: true },
      });
      if (!t) return;
      await this.prisma.ticketEvent.create({
        data: {
          company_id: companyId,
          ticket_id: t.id,
          kind: 'replacement_returned',
          actor: 'agent',
          body: `Parcel ${shipment.shopify_order_name ?? ''} came back to the warehouse` +
            (shipment.courier_tracking_number ? ` (CN ${shipment.courier_tracking_number})` : ''),
        },
      });
      this.emitUpdated(companyId, t.id, t.conversation_id, 'returned');
    } catch (e) {
      this.logger.debug(`onReplacementReturned(${ticketId}) skipped: ${(e as Error).message}`);
    }
  }
}
