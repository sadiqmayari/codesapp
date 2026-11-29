import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { clampQuery } from '../../common/utils/search';
import { phoneSearchDigits } from '../../common/utils/contact-phone';
import { InboxService } from '../inbox/inbox.service';
import { SendMessageType } from '../inbox/dto/send-message.dto';
import { BulkTicketsDto, TicketSettingsDto, UpdateTicketDto } from './dto/update-ticket.dto';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { INBOX_ROLES, isPrivileged as isPrivilegedRole } from '../../common/auth/roles';
import { TicketHooksService } from '../../common/services/ticket-hooks.service';
import {
  OPEN_STATUSES,
  RESOLUTION_CODES,
  REASON_CODES,
  TICKET_STATUSES,
  TICKET_TYPES,
  agentTicketWhere,
  changeEvents,
  fillTemplate,
  isClosedStatus,
  isOpenStatus,
  normalizeOrderName,
  normalizeTicketType,
  resolveTicketSettings,
  TicketSettings,
} from './ticket-rules';

export type TicketViewer = { userId: number; role: string };
export interface ListTicketsOpts {
  status?: string;
  type?: string;
  search?: string;
  sort?: string;
  page?: number | string;
  limit?: number | string;
  /** 'me' | 'none' | a user id */
  assignee?: string;
  /** 'high' | 'normal' */
  priority?: string;
  /** 'ai' | 'agent' */
  createdBy?: string;
}

const LIST_INCLUDE = {
  contact: { select: { id: true, name: true, phone: true } },
  assigned_user: { select: { id: true, name: true } },
  conversation: { select: { channel: true } },
} as const;

@Injectable()
export class TicketsService {
  private readonly logger = new Logger(TicketsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly inbox: InboxService,
    private readonly hooks: TicketHooksService,
  ) {}

  // ── Settings ────────────────────────────────────────────────────────────

  async getSettings(companyId: number): Promise<TicketSettings> {
    const co = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { ticket_settings: true, default_country_code: true },
    });
    return resolveTicketSettings(co?.ticket_settings, co?.default_country_code);
  }

  async setSettings(companyId: number, dto: TicketSettingsDto): Promise<TicketSettings> {
    const co = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { ticket_settings: true, default_country_code: true },
    });
    const current = resolveTicketSettings(co?.ticket_settings, co?.default_country_code);
    const next = resolveTicketSettings(
      {
        ...current,
        ...dto,
        slaHours: { ...current.slaHours, ...(dto.slaHours ?? {}) },
      },
      co?.default_country_code,
    );
    await this.prisma.company.update({
      where: { id: companyId },
      data: { ticket_settings: next as unknown as Prisma.InputJsonValue },
    });
    return next;
  }

  /**
   * Send the customer a ticket message (best-effort: a closed 24h window /
   * suspended tenant / send failure never fails the ticket). A failure is
   * written on the timeline so the team knows the customer wasn't told.
   */
  async sendCustomerText(
    companyId: number,
    ticket: { id: number; conversation_id: number },
    content: string,
    what: string,
  ): Promise<boolean> {
    try {
      await this.inbox.sendMessage(companyId, ticket.conversation_id, {
        type: SendMessageType.text,
        content,
      });
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.logger.debug(`ticket ${ticket.id} ${what} not sent: ${msg}`);
      await this.addEvent(companyId, ticket.id, {
        kind: 'ack_failed',
        actor: 'agent',
        body: `${what} not sent to the customer — ${/window/i.test(msg) ? '24h window is closed' : msg}`.slice(0, 500),
      }).catch(() => undefined);
      return false;
    }
  }

  private async sendTicketAck(
    companyId: number,
    ticket: { id: number; conversation_id: number; ticket_number: string },
  ): Promise<void> {
    const s = await this.getSettings(companyId);
    if (!s.ackEnabled) return;
    await this.sendCustomerText(
      companyId,
      ticket,
      fillTemplate(s.ackText, { ticket_number: ticket.ticket_number }),
      'Ticket acknowledgement',
    );
  }

  // ── Visibility ──────────────────────────────────────────────────────────

  /** Pool rule for agents (see ticket-rules agentTicketWhere); null for owners/admins. */
  private agentScope(viewer?: TicketViewer): Prisma.SupportTicketWhereInput | null {
    if (!viewer || isPrivilegedRole(viewer.role)) return null;
    return agentTicketWhere(viewer.userId) as Prisma.SupportTicketWhereInput;
  }

  /** 404 when an agent works on a chat outside their pool. */
  async assertConversationVisible(companyId: number, conversationId: number, viewer: TicketViewer) {
    const convo = await this.prisma.conversation.findFirst({
      where: { id: conversationId, company_id: companyId, deleted_at: null },
      select: { assigned_user_id: true },
    });
    if (!convo) throw new NotFoundException('Conversation not found');
    if (isPrivilegedRole(viewer.role)) return;
    if (convo.assigned_user_id !== null && convo.assigned_user_id !== viewer.userId) {
      throw new NotFoundException('Conversation not found');
    }
  }

  /** A ticket can only be assigned to an active INBOX member of the same company. */
  async assertAssignee(companyId: number, userId: number | null | undefined) {
    if (userId == null) return;
    const ok = await this.prisma.user.count({
      where: {
        id: userId,
        company_id: companyId,
        status: 'active',
        role: { in: [...INBOX_ROLES] as never },
      },
    });
    if (!ok) throw new BadRequestException('That teammate cannot be assigned');
  }

  /** 404 (not 403) when an agent opens a ticket outside their pool. */
  async assertVisible(companyId: number, id: number, viewer?: TicketViewer) {
    const scope = this.agentScope(viewer);
    const ok = await this.prisma.supportTicket.count({
      where: { id, company_id: companyId, ...(scope ? { AND: [scope] } : {}) },
    });
    if (!ok) throw new NotFoundException('Ticket not found');
  }

  // ── List ────────────────────────────────────────────────────────────────

  private listWhere(companyId: number, opts: ListTicketsOpts, viewer?: TicketViewer, withStatus = true) {
    const and: Prisma.SupportTicketWhereInput[] = [];
    const scope = this.agentScope(viewer);
    if (scope) and.push(scope);
    if (withStatus) {
      if (opts.status === 'open_any') and.push({ status: { in: [...OPEN_STATUSES] } });
      else if (opts.status && (TICKET_STATUSES as readonly string[]).includes(opts.status)) and.push({ status: opts.status });
    }
    if (opts.type && (TICKET_TYPES as readonly string[]).includes(opts.type)) and.push({ type: opts.type });
    if (opts.priority === 'high') and.push({ priority: 'high' });
    else if (opts.priority === 'normal') and.push({ priority: null });
    if (opts.createdBy === 'ai' || opts.createdBy === 'agent') and.push({ created_by: opts.createdBy });
    if (opts.assignee === 'me' && viewer) and.push({ assigned_user_id: viewer.userId });
    else if (opts.assignee === 'none') and.push({ assigned_user_id: null });
    else if (opts.assignee && /^\d+$/.test(opts.assignee)) and.push({ assigned_user_id: Number(opts.assignee) });
    const q = clampQuery(opts.search);
    if (q) {
      const pd = phoneSearchDigits(q);
      const bare = q.replace(/^#/, '');
      const or: Prisma.SupportTicketWhereInput[] = [
        { ticket_number: { contains: q } },
        { linked_order_name: { contains: bare } },
        { contact: { name: { contains: q } } },
        { contact: { phone: { contains: q } } },
      ];
      if (pd && pd !== q) or.push({ contact: { phone: { contains: pd } } });
      and.push({ OR: or });
    }
    return { company_id: companyId, AND: and } as Prisma.SupportTicketWhereInput;
  }

  /**
   * Tenant-scoped, SERVER-paginated list + per-status counts for the chips.
   * Sorts:
   *  - `overdue` (default): still-open tickets first — HIGH priority first,
   *    then oldest — then closed ones by most-recently updated. Two windowed
   *    queries so paging stays correct.
   *  - `recent`: updated_at desc.
   */
  async list(companyId: number, opts: ListTicketsOpts = {}, viewer?: TicketViewer) {
    const page = Math.max(1, Math.floor(Number(opts.page) || 1));
    const limit = Math.min(100, Math.max(1, Math.floor(Number(opts.limit) || 50)));
    const skip = (page - 1) * limit;
    const where = this.listWhere(companyId, opts, viewer);
    const counts = await this.counts(companyId, opts, viewer);

    if (opts.sort === 'recent') {
      const [total, rows] = await this.prisma.$transaction([
        this.prisma.supportTicket.count({ where }),
        this.prisma.supportTicket.findMany({
          where,
          orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
          include: LIST_INCLUDE,
          skip,
          take: limit,
        }),
      ]);
      return { rows, total, page, limit, counts };
    }

    const openWhere: Prisma.SupportTicketWhereInput = { AND: [where, { status: { in: [...OPEN_STATUSES] } }] };
    const closedWhere: Prisma.SupportTicketWhereInput = { AND: [where, { status: { notIn: [...OPEN_STATUSES] } }] };
    const [openTotal, closedTotal] = await Promise.all([
      this.prisma.supportTicket.count({ where: openWhere }),
      this.prisma.supportTicket.count({ where: closedWhere }),
    ]);
    const openRows =
      skip < openTotal
        ? await this.prisma.supportTicket.findMany({
            where: openWhere,
            // priority is 'high' or NULL → DESC puts high first (NULLs last in MySQL DESC).
            orderBy: [{ priority: 'desc' }, { created_at: 'asc' }, { id: 'asc' }],
            include: LIST_INCLUDE,
            skip,
            take: limit,
          })
        : [];
    const remaining = limit - openRows.length;
    const closedRows =
      remaining > 0
        ? await this.prisma.supportTicket.findMany({
            where: closedWhere,
            orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
            include: LIST_INCLUDE,
            skip: Math.max(0, skip - openTotal),
            take: remaining,
          })
        : [];
    return { rows: [...openRows, ...closedRows], total: openTotal + closedTotal, page, limit, counts };
  }

  /** Counts for the status chips (ignores the status filter) + Mine / Unassigned. */
  private async counts(companyId: number, opts: ListTicketsOpts, viewer?: TicketViewer) {
    const base = this.listWhere(companyId, { ...opts, assignee: undefined }, viewer, false);
    const [byStatus, mine, unassigned] = await Promise.all([
      this.prisma.supportTicket.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
      viewer
        ? this.prisma.supportTicket.count({
            where: { AND: [base, { assigned_user_id: viewer.userId, status: { in: [...OPEN_STATUSES] } }] },
          })
        : Promise.resolve(0),
      this.prisma.supportTicket.count({
        where: { AND: [base, { assigned_user_id: null, status: { in: [...OPEN_STATUSES] } }] },
      }),
    ]);
    const status: Record<string, number> = {};
    let all = 0;
    for (const r of byStatus) {
      status[r.status] = r._count._all;
      all += r._count._all;
    }
    const openAny = OPEN_STATUSES.reduce((s, k) => s + (status[k] ?? 0), 0);
    return { all, open_any: openAny, ...status, mine, unassigned };
  }

  /** CSV of the same filtered list (owner/admin). UTF-8 BOM + formula-safe. */
  async exportCsv(companyId: number, opts: ListTicketsOpts, viewer?: TicketViewer): Promise<string> {
    const where = this.listWhere(companyId, opts, viewer);
    const rows = await this.prisma.supportTicket.findMany({
      where,
      orderBy: { id: 'desc' },
      take: 20000,
      include: LIST_INCLUDE,
    });
    const cell = (v: unknown) => {
      let s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const head = [
      'Ticket', 'Status', 'Type', 'Priority', 'Opened by', 'Customer', 'Phone', 'Order', 'Assignee',
      'Outcome', 'Reason', 'Created', 'First response', 'Closed', 'Description', 'Resolution note',
    ];
    const lines = rows.map((t) =>
      [
        t.ticket_number, t.status, t.type, t.priority ?? 'normal', t.created_by, t.contact?.name, t.contact?.phone,
        t.linked_order_name, t.assigned_user?.name, t.resolution_code ? RESOLUTION_CODES[t.resolution_code] ?? t.resolution_code : '',
        t.reason_code ? REASON_CODES[t.reason_code] ?? t.reason_code : '', t.created_at, t.first_response_at, t.closed_at,
        t.description, t.resolution_note,
      ].map(cell).join(','),
    );
    return '﻿' + [head.join(','), ...lines].join('\r\n');
  }

  // ── Detail ──────────────────────────────────────────────────────────────

  async get(companyId: number, id: number) {
    const ticket = await this.prisma.supportTicket.findFirst({
      where: { id, company_id: companyId },
      include: {
        ...LIST_INCLUDE,
        events: { orderBy: { created_at: 'asc' } },
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');

    // Resolve each event's author name (events store only user_id).
    const userIds = [...new Set(ticket.events.map((e) => e.user_id).filter((v): v is number => v != null))];
    const users = userIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: userIds }, company_id: companyId }, select: { id: true, name: true } })
      : [];
    const nameById = new Map(users.map((u) => [u.id, u.name]));
    return {
      ...ticket,
      events: ticket.events.map((e) => ({
        ...e,
        user_name: e.user_id != null ? nameById.get(e.user_id) ?? null : null,
      })),
    };
  }

  /** Open ticket for a conversation, if any (for the inbox header chip). */
  findOpenForConversation(companyId: number, conversationId: number) {
    return this.prisma.supportTicket.findFirst({
      where: { company_id: companyId, conversation_id: conversationId, status: { in: [...OPEN_STATUSES] } },
      orderBy: { created_at: 'desc' },
      include: { assigned_user: { select: { id: true, name: true } } },
    });
  }

  // ── Create ──────────────────────────────────────────────────────────────

  /**
   * Reuse the conversation's open ticket or create a new one (AI open_ticket).
   * AI tickets go to the chat's assignee (else the pool) and alert the team.
   */
  async createOrReuseForConversation(
    companyId: number,
    input: {
      conversationId: number;
      contactId: number;
      type: string;
      createdBy: 'ai' | 'agent';
      description?: string;
      linkedOrderName?: string;
      // When true, do NOT auto-send the "ticket created" WhatsApp ack — the
      // caller (the AI via open_ticket) tells the customer itself.
      silentAck?: boolean;
    },
  ): Promise<{ ticket: { id: number; ticket_number: string; status: string }; created: boolean }> {
    const orderName = normalizeOrderName(input.linkedOrderName);
    const existing = await this.findOpenForConversation(companyId, input.conversationId);
    if (existing) {
      if (orderName) {
        await this.prisma.supportTicket.updateMany({
          where: { id: existing.id, linked_order_name: null },
          data: { linked_order_name: orderName },
        });
      }
      if (input.description?.trim()) {
        await this.addEvent(companyId, existing.id, {
          kind: 'note',
          actor: input.createdBy,
          body: input.description.trim().slice(0, 5000),
        });
      }
      this.hooks.emitUpdated(companyId, existing.id, input.conversationId, 'note');
      return { ticket: existing, created: false };
    }

    const convo = await this.prisma.conversation.findFirst({
      where: { id: input.conversationId, company_id: companyId },
      select: { assigned_user_id: true },
    });
    const ticket = await this.withTicketNumber(companyId, (ticketNumber) =>
      this.prisma.supportTicket.create({
        data: {
          company_id: companyId,
          conversation_id: input.conversationId,
          contact_id: input.contactId,
          ticket_number: ticketNumber,
          type: normalizeTicketType(input.type),
          status: 'open',
          created_by: input.createdBy,
          description: input.description?.trim() || null,
          linked_order_name: orderName,
          assigned_user_id: convo?.assigned_user_id ?? null,
        },
      }),
    );
    await this.addEvent(companyId, ticket.id, {
      kind: 'created',
      actor: input.createdBy,
      body: input.description ?? null,
    });
    if (!input.silentAck) await this.sendTicketAck(companyId, ticket);
    this.announceCreated(companyId, ticket, input.createdBy);
    return { ticket, created: true };
  }

  private announceCreated(
    companyId: number,
    t: { id: number; ticket_number: string; conversation_id: number; assigned_user_id: number | null; type: string },
    by: 'ai' | 'agent',
    actorUserId?: number,
  ) {
    this.hooks.emitUpdated(companyId, t.id, t.conversation_id, 'created');
    const payload = { ticketId: t.id, ticketNumber: t.ticket_number, conversationId: t.conversation_id, type: t.type, by };
    if (by === 'ai') this.hooks.alertPrivileged(companyId, 'ticket.created', payload);
    if (t.assigned_user_id && t.assigned_user_id !== actorUserId) {
      this.hooks.alertUsers([t.assigned_user_id], 'ticket.assigned', payload);
    }
  }

  /** Append an event to a ticket's timeline. */
  async addEvent(
    companyId: number,
    ticketId: number,
    e: { kind: string; actor: 'ai' | 'agent' | 'customer'; body?: string | null; userId?: number | null },
  ) {
    return this.prisma.ticketEvent.create({
      data: {
        company_id: companyId,
        ticket_id: ticketId,
        kind: e.kind,
        actor: e.actor,
        body: e.body ?? null,
        user_id: e.userId ?? null,
      },
    });
  }

  // ── Update ──────────────────────────────────────────────────────────────

  /**
   * Agent update. Every changed field writes its own timeline line. Closing
   * (resolved / rejected) needs an outcome — on the request or already set.
   */
  async update(companyId: number, id: number, dto: UpdateTicketDto, userId: number) {
    const current = await this.get(companyId, id);
    const data: Prisma.SupportTicketUncheckedUpdateInput = {};

    if (dto.status && dto.status !== current.status) {
      data.status = dto.status;
      data.closed_at = isClosedStatus(dto.status) ? new Date() : null;
    }
    if (dto.type !== undefined) data.type = normalizeTicketType(dto.type);
    if (dto.description !== undefined) data.description = dto.description.trim() || null;
    if (dto.assignedUserId !== undefined) data.assigned_user_id = dto.assignedUserId;
    if (dto.resolutionNote !== undefined) data.resolution_note = dto.resolutionNote.trim() || null;
    if (dto.resolutionCode !== undefined) {
      if (dto.resolutionCode && !RESOLUTION_CODES[dto.resolutionCode]) throw new BadRequestException('Unknown outcome');
      data.resolution_code = dto.resolutionCode || null;
    }
    if (dto.reasonCode !== undefined) {
      if (dto.reasonCode && !REASON_CODES[dto.reasonCode]) throw new BadRequestException('Unknown reason');
      data.reason_code = dto.reasonCode || null;
    }
    if (dto.priority !== undefined) data.priority = dto.priority === 'high' ? 'high' : null;
    if (dto.linkedOrderName !== undefined) data.linked_order_name = normalizeOrderName(dto.linkedOrderName);

    const after = {
      status: (data.status as string) ?? current.status,
      assigned_user_id: data.assigned_user_id !== undefined ? (data.assigned_user_id as number | null) : current.assigned_user_id,
      priority: data.priority !== undefined ? (data.priority as string | null) : current.priority,
      resolution_code: data.resolution_code !== undefined ? (data.resolution_code as string | null) : current.resolution_code,
      reason_code: data.reason_code !== undefined ? (data.reason_code as string | null) : current.reason_code,
      linked_order_name: data.linked_order_name !== undefined ? (data.linked_order_name as string | null) : current.linked_order_name,
      resolution_note: data.resolution_note !== undefined ? (data.resolution_note as string | null) : current.resolution_note,
      type: (data.type as string) ?? current.type,
      description: data.description !== undefined ? (data.description as string | null) : current.description,
    };
    if (isClosedStatus(after.status) && !isClosedStatus(current.status) && !after.resolution_code) {
      throw new BadRequestException('Pick an outcome before closing this ticket');
    }

    const names: Record<number, string> = {};
    if (after.assigned_user_id) {
      const u = await this.prisma.user.findFirst({
        where: { id: after.assigned_user_id, company_id: companyId },
        select: { name: true },
      });
      if (u) names[after.assigned_user_id] = u.name;
    }
    const events = changeEvents(current, after, names);
    if (!Object.keys(data).length && !events.length) return current;

    await this.prisma.$transaction([
      this.prisma.supportTicket.update({ where: { id }, data }),
      ...events.map((e) =>
        this.prisma.ticketEvent.create({
          data: { company_id: companyId, ticket_id: id, kind: e.kind, actor: 'agent', body: e.body, user_id: userId },
        }),
      ),
    ]);

    this.hooks.emitUpdated(companyId, id, current.conversation_id, 'update');
    if (after.assigned_user_id && after.assigned_user_id !== current.assigned_user_id && after.assigned_user_id !== userId) {
      this.hooks.alertUsers([after.assigned_user_id], 'ticket.assigned', {
        ticketId: id,
        ticketNumber: current.ticket_number,
        conversationId: current.conversation_id,
        byUserId: userId,
      });
    }
    return this.get(companyId, id);
  }

  /** Bulk assign / status / priority from the Tickets list. Scoped per viewer. */
  async bulk(companyId: number, dto: BulkTicketsDto, viewer: TicketViewer) {
    const scope = this.agentScope(viewer);
    const visible = await this.prisma.supportTicket.findMany({
      where: { company_id: companyId, id: { in: dto.ids }, ...(scope ? { AND: [scope] } : {}) },
      select: { id: true, resolution_code: true },
    });
    let ok = 0;
    const failed: { id: number; reason: string }[] = [];
    if (dto.action === 'assign') {
      const uid = dto.value == null || dto.value === '' ? null : Number(dto.value);
      await this.assertAssignee(companyId, uid);
    }
    for (const { id, resolution_code } of visible) {
      try {
        const body: UpdateTicketDto =
          dto.action === 'assign'
            ? { assignedUserId: dto.value == null || dto.value === '' ? null : Number(dto.value) }
            : dto.action === 'priority'
              ? { priority: dto.value === 'high' ? 'high' : 'normal' }
              : {
                  status: String(dto.value),
                  // An outcome already on the ticket is kept; the bulk one fills the gap.
                  ...(dto.resolutionCode && !resolution_code ? { resolutionCode: dto.resolutionCode } : {}),
                };
        if (body.status && !(TICKET_STATUSES as readonly string[]).includes(body.status)) {
          throw new BadRequestException('Unknown status');
        }
        await this.update(companyId, id, body, viewer.userId);
        ok++;
      } catch (e) {
        failed.push({ id, reason: e instanceof Error ? e.message : String(e) });
      }
    }
    return { updated: ok, failed, skipped: dto.ids.length - visible.length };
  }

  /** Append an agent note. */
  async addNote(companyId: number, id: number, body: string, userId: number) {
    const t = await this.get(companyId, id);
    const text = body.trim();
    if (!text) throw new BadRequestException('Note is empty');
    await this.addEvent(companyId, id, { kind: 'note', actor: 'agent', body: text, userId });
    await this.prisma.supportTicket.update({ where: { id }, data: { updated_at: new Date() } });
    this.hooks.emitUpdated(companyId, id, t.conversation_id, 'note');
    return this.get(companyId, id);
  }

  /**
   * Agent-created ticket, always tied to a conversation. When the chat already
   * has an open ticket nothing new is created: the description goes on it as a
   * note and the response says `reused: true` (the UI says so and opens it).
   */
  async createManual(companyId: number, userId: number, dto: CreateTicketDto) {
    const convo = await this.prisma.conversation.findFirst({
      where: { id: dto.conversationId, company_id: companyId, deleted_at: null },
      select: { id: true, contact_id: true },
    });
    if (!convo) throw new BadRequestException('Conversation not found');
    const orderName = normalizeOrderName(dto.linkedOrderName);

    const existing = await this.findOpenForConversation(companyId, dto.conversationId);
    if (existing) {
      if (dto.description?.trim()) {
        await this.addEvent(companyId, existing.id, { kind: 'note', actor: 'agent', body: dto.description.trim(), userId });
      }
      await this.attachPhotos(companyId, existing.id, convo.id, dto.attachMessageIds, userId);
      if (orderName && !existing.linked_order_name) {
        await this.update(companyId, existing.id, { linkedOrderName: orderName }, userId);
      }
      this.hooks.emitUpdated(companyId, existing.id, existing.conversation_id, 'note');
      return { ...(await this.get(companyId, existing.id)), reused: true };
    }

    const ticket = await this.withTicketNumber(companyId, (ticketNumber) =>
      this.prisma.supportTicket.create({
        data: {
          company_id: companyId,
          conversation_id: convo.id,
          contact_id: convo.contact_id,
          ticket_number: ticketNumber,
          type: normalizeTicketType(dto.type),
          status: 'open',
          created_by: 'agent',
          description: dto.description?.trim() || null,
          linked_order_name: orderName,
          // Auto-assign to the creating agent unless they picked someone else.
          assigned_user_id: dto.assignedUserId ?? userId,
          priority: dto.priority === 'high' ? 'high' : null,
        },
      }),
    );
    await this.addEvent(companyId, ticket.id, {
      kind: 'created',
      actor: 'agent',
      body: dto.description?.trim() || null,
      userId,
    });
    await this.attachPhotos(companyId, ticket.id, convo.id, dto.attachMessageIds, userId);
    if (dto.notifyCustomer !== false) await this.sendTicketAck(companyId, ticket);
    this.announceCreated(companyId, ticket, 'agent', userId);
    return { ...(await this.get(companyId, ticket.id)), reused: false };
  }

  /** Put chosen inbound chat photos on the ticket timeline (this chat + company only). */
  private async attachPhotos(
    companyId: number,
    ticketId: number,
    conversationId: number,
    ids: number[] | undefined,
    userId: number,
  ) {
    if (!ids?.length) return;
    const msgs = await this.prisma.message.findMany({
      where: {
        id: { in: ids.slice(0, 10) },
        company_id: companyId,
        conversation_id: conversationId,
        direction: 'inbound',
        message_type: { in: ['image', 'sticker'] },
        media_url: { not: null },
      },
      select: { media_url: true, content: true },
      orderBy: { id: 'asc' },
    });
    for (const m of msgs) {
      await this.addEvent(companyId, ticketId, {
        kind: 'photo_received',
        actor: 'customer',
        body: [m.content?.trim(), `[photo] ${m.media_url}`].filter(Boolean).join(' '),
        userId,
      });
    }
  }

  // ── Auto-close (worker) ─────────────────────────────────────────────────

  /** Close `awaiting_customer` tickets silent for N days (per tenant setting). */
  async autoCloseStale(companyId: number): Promise<number> {
    const s = await this.getSettings(companyId);
    if (!s.autoCloseDays) return 0;
    const cutoff = new Date(Date.now() - s.autoCloseDays * 86_400_000);
    const stale = await this.prisma.supportTicket.findMany({
      where: { company_id: companyId, status: 'awaiting_customer', updated_at: { lt: cutoff } },
      select: { id: true, conversation_id: true },
      take: 200,
    });
    for (const t of stale) {
      await this.prisma.$transaction([
        this.prisma.supportTicket.update({
          where: { id: t.id },
          data: { status: 'resolved', closed_at: new Date(), resolution_code: 'no_action' },
        }),
        this.prisma.ticketEvent.create({
          data: {
            company_id: companyId,
            ticket_id: t.id,
            kind: 'auto_closed',
            actor: 'agent',
            body: `Closed automatically — no reply from the customer for ${s.autoCloseDays} days`,
          },
        }),
      ]);
      this.hooks.emitUpdated(companyId, t.id, t.conversation_id, 'auto_closed');
    }
    return stale.length;
  }

  // ── Report ──────────────────────────────────────────────────────────────

  /** Ticket analytics for a window: by type / reason × outcome, times, per agent. */
  async report(companyId: number, fromIso?: string, toIso?: string) {
    const to = toIso ? new Date(toIso) : new Date();
    const from = fromIso ? new Date(fromIso) : new Date(to.getTime() - 30 * 86_400_000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new BadRequestException('Bad date range');
    const s = await this.getSettings(companyId);
    const rows = await this.prisma.supportTicket.findMany({
      where: { company_id: companyId, created_at: { gte: from, lte: to } },
      select: {
        status: true, type: true, priority: true, created_by: true, reason_code: true, resolution_code: true,
        created_at: true, first_response_at: true, closed_at: true, assigned_user_id: true,
        assigned_user: { select: { name: true } },
      },
      take: 50000,
    });
    const median = (a: number[]) => {
      if (!a.length) return null;
      const s2 = [...a].sort((x, y) => x - y);
      const m = Math.floor(s2.length / 2);
      return s2.length % 2 ? s2[m] : (s2[m - 1] + s2[m]) / 2;
    };
    const tally = (key: (r: (typeof rows)[number]) => string | null) => {
      const m: Record<string, number> = {};
      for (const r of rows) {
        const k = key(r);
        if (k) m[k] = (m[k] ?? 0) + 1;
      }
      return m;
    };
    const closeMins: number[] = [];
    const firstMins: number[] = [];
    let breached = 0;
    const agents = new Map<string, { name: string; opened: number; closed: number; closeMins: number[] }>();
    for (const r of rows) {
      const created = r.created_at.getTime();
      if (r.closed_at) closeMins.push((r.closed_at.getTime() - created) / 60000);
      if (r.first_response_at) firstMins.push((r.first_response_at.getTime() - created) / 60000);
      const limitH = r.priority === 'high' ? s.slaHours.high : s.slaHours.normal;
      const end = r.closed_at?.getTime() ?? Date.now();
      if (end - created >= limitH * 3600_000) breached++;
      const k = r.assigned_user_id ? String(r.assigned_user_id) : 'none';
      const a = agents.get(k) ?? { name: r.assigned_user?.name ?? 'Unassigned', opened: 0, closed: 0, closeMins: [] };
      a.opened++;
      if (r.closed_at) {
        a.closed++;
        a.closeMins.push((r.closed_at.getTime() - created) / 60000);
      }
      agents.set(k, a);
    }
    const pairs: Record<string, number> = {};
    for (const r of rows) {
      if (!r.reason_code || !r.resolution_code) continue;
      const k = `${r.reason_code}|${r.resolution_code}`;
      pairs[k] = (pairs[k] ?? 0) + 1;
    }
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      total: rows.length,
      open: rows.filter((r) => isOpenStatus(r.status)).length,
      byAi: rows.filter((r) => r.created_by === 'ai').length,
      breached,
      medianCloseMin: median(closeMins),
      medianFirstResponseMin: median(firstMins),
      byType: tally((r) => r.type),
      byReason: tally((r) => r.reason_code),
      byOutcome: tally((r) => r.resolution_code),
      reasonOutcome: Object.entries(pairs)
        .map(([k, count]) => ({ reason: k.split('|')[0], outcome: k.split('|')[1], count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20),
      agents: [...agents.values()]
        .map((a) => ({ name: a.name, opened: a.opened, closed: a.closed, medianCloseMin: median(a.closeMins) }))
        .sort((a, b) => b.opened - a.opened),
    };
  }

  // ── Numbers ─────────────────────────────────────────────────────────────

  private async withTicketNumber<T>(companyId: number, create: (ticketNumber: string) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const num = await this.nextTicketNumber(companyId);
      try {
        return await create(num);
      } catch (e) {
        if ((e as { code?: string })?.code !== 'P2002' || attempt >= 3) throw e;
      }
    }
  }

  /** Per-company DSP-#### number (starts at DSP-1001). */
  private async nextTicketNumber(companyId: number): Promise<string> {
    const latest = await this.prisma.supportTicket.findFirst({
      where: { company_id: companyId },
      orderBy: { id: 'desc' },
      select: { ticket_number: true },
    });
    const last = latest?.ticket_number?.match(/(\d+)\s*$/);
    const next = last ? parseInt(last[1], 10) + 1 : 1001;
    return `DSP-${next}`;
  }
}
