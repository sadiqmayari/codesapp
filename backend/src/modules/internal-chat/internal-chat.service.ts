import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NO_TEAM_CHAT_ROLES } from '../../common/auth/roles';
import { PrismaService } from '../../prisma/prisma.service';
import { MediaService } from '../../common/services/media.service';
import { InboxGateway } from '../inbox/inbox.gateway';

export interface Actor {
  userId: number;
  companyId: number;
  role: string;
}

export interface OrderShare {
  number: string;
  gid?: string | null;
  customerName?: string | null;
  status?: string | null;
  total?: string | number | null;
  currency?: string | null;
  itemCount?: number | null;
}

/** Compact snapshot of a WhatsApp customer conversation shared into team chat.
 *  The card links to the live inbox thread (`/inbox/<conversationId>`). */
export interface ChatShare {
  conversationId: number;
  contactName?: string | null;
  phone?: string | null;
  preview?: string | null;
}

type ThreadRow = {
  id: number;
  company_id: number;
  kind: string;
  dm_key: string | null;
  name: string | null;
  last_message: string | null;
  last_message_at: Date | null;
};

type MsgRow = {
  id: number;
  thread_id: number;
  sender_user_id: number;
  message_type: string;
  content: string | null;
  media_url: string | null;
  media_mime: string | null;
  media_name: string | null;
  client_id: string | null;
  reply_to_id?: number | null;
  created_at: Date;
};

/** One-level-deep snapshot of the message a reply quotes (never recursive). */
export interface ReplyPreview {
  id: number;
  senderId: number;
  senderName: string;
  type: string;
  content: string | null;
  mediaName: string | null;
  mediaUrl: string | null;
}

function mapMsg(m: MsgRow, replyTo: ReplyPreview | null = null) {
  return {
    id: m.id,
    threadId: m.thread_id,
    senderId: m.sender_user_id,
    type: m.message_type,
    content: m.content,
    mediaUrl: m.media_url,
    mediaMime: m.media_mime,
    mediaName: m.media_name,
    clientId: m.client_id,
    replyToId: m.reply_to_id ?? null,
    replyTo,
    createdAt: m.created_at,
  };
}

/** Short text of a quoted message (order/chat cards are JSON in `content`). */
function quoteText(m: MsgRow): string | null {
  if (m.message_type === 'order' || m.message_type === 'chat' || m.message_type === 'shoutout') {
    try {
      const j = JSON.parse(m.content ?? '{}') as Record<string, unknown>;
      if (m.message_type === 'order') return `Order ${String(j.number ?? '')}`;
      if (m.message_type === 'chat') return `Chat · ${String(j.contactName ?? j.phone ?? '')}`;
      return 'Shout-out';
    } catch {
      return null;
    }
  }
  return m.content ? m.content.slice(0, 300) : null;
}

/**
 * Internal staff-to-staff messaging (DMs + one per-company broadcast channel).
 * Tenant-scoped on every query; delivery is over the existing socket (per-user
 * rooms) — NO Meta/WhatsApp. Media is saved to the same /storage tree.
 */
@Injectable()
export class InternalChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly gateway: InboxGateway,
  ) {}

  // ── Roster (agent-accessible; excludes super_admin, suspended, self) ──
  async roster(companyId: number, meId: number) {
    const users = await this.prisma.user.findMany({
      where: {
        company_id: companyId,
        status: 'active',
        role: { notIn: [...NO_TEAM_CHAT_ROLES] },
        id: { not: meId },
      },
      select: { id: true, name: true, role: true, last_seen_at: true },
      orderBy: { name: 'asc' },
    });
    const online = new Set(await this.gateway.getOnlineUserIds(companyId));
    return users.map((u) => ({
      id: u.id,
      name: u.name,
      role: u.role,
      online: online.has(u.id),
      lastSeen: u.last_seen_at,
    }));
  }

  async presence(companyId: number) {
    return { online: await this.gateway.getOnlineUserIds(companyId) };
  }

  // ── Broadcast channel (one per company, lazy-created) ──
  private async ensureBroadcast(companyId: number): Promise<ThreadRow> {
    const existing = await this.prisma.internalThread.findFirst({
      where: { company_id: companyId, kind: 'broadcast' },
    });
    if (existing) return existing as ThreadRow;
    return (await this.prisma.internalThread.create({
      data: { company_id: companyId, kind: 'broadcast', name: 'Team broadcast' },
    })) as ThreadRow;
  }

  // Per-process memo of "this user already has a broadcast member row" so every
  // thread read no longer writes an upsert. 10-min TTL keeps it self-healing.
  private memberMemo = new Map<string, number>();
  private broadcastMemo = new Map<number, { t: ThreadRow; at: number }>();

  private async ensureBroadcastMembership(
    companyId: number,
    userId: number,
  ): Promise<ThreadRow> {
    const cached = this.broadcastMemo.get(companyId);
    const t =
      cached && Date.now() - cached.at < 10 * 60_000 ? cached.t : await this.ensureBroadcast(companyId);
    if (!cached || cached.t.id !== t.id) this.broadcastMemo.set(companyId, { t, at: Date.now() });
    const key = `${t.id}:${userId}`;
    const seen = this.memberMemo.get(key);
    if (seen && Date.now() - seen < 10 * 60_000) return t;
    this.memberMemo.set(key, Date.now());
    await this.prisma.internalThreadMember.upsert({
      where: { thread_id_user_id: { thread_id: t.id, user_id: userId } },
      create: { thread_id: t.id, company_id: companyId, user_id: userId },
      update: {},
    });
    return t;
  }

  /** Ensure every active user has a broadcast member row; returns their ids. */
  private async ensureAllBroadcastMembers(
    companyId: number,
    threadId: number,
  ): Promise<number[]> {
    const users = await this.prisma.user.findMany({
      where: { company_id: companyId, status: 'active', role: { notIn: [...NO_TEAM_CHAT_ROLES] } },
      select: { id: true },
    });
    // One batched insert (skip existing) instead of N sequential upserts per send.
    if (users.length) {
      await this.prisma.internalThreadMember.createMany({
        data: users.map((u) => ({ thread_id: threadId, company_id: companyId, user_id: u.id })),
        skipDuplicates: true,
      });
    }
    return users.map((u) => u.id);
  }

  // ── Thread access + membership ──
  private async requireThread(
    companyId: number,
    userId: number,
    threadId: number,
  ): Promise<ThreadRow> {
    const thread = (await this.prisma.internalThread.findFirst({
      where: { id: threadId, company_id: companyId },
    })) as ThreadRow | null;
    if (!thread) throw new NotFoundException('Conversation not found');
    if (thread.kind === 'broadcast') {
      await this.ensureBroadcastMembership(companyId, userId);
      return thread;
    }
    const member = await this.prisma.internalThreadMember.findFirst({
      where: { thread_id: threadId, user_id: userId },
      select: { id: true },
    });
    if (!member) throw new ForbiddenException('You are not part of this conversation');
    return thread;
  }

  // ── Threads list ──
  async listThreads(companyId: number, userId: number) {
    await this.ensureBroadcastMembership(companyId, userId);
    const memberships = await this.prisma.internalThreadMember.findMany({
      where: { company_id: companyId, user_id: userId },
      select: { thread_id: true, unread_count: true, thread: true },
    });
    const online = new Set(await this.gateway.getOnlineUserIds(companyId));

    // Resolve the "other participant" for DM threads in one query.
    const dmThreadIds = memberships
      .filter((m) => (m.thread as ThreadRow).kind === 'dm')
      .map((m) => m.thread_id);
    const others = dmThreadIds.length
      ? await this.prisma.internalThreadMember.findMany({
          where: { thread_id: { in: dmThreadIds }, user_id: { not: userId } },
          select: { thread_id: true, user_id: true },
        })
      : [];
    const otherIdByThread = new Map(others.map((o) => [o.thread_id, o.user_id]));
    const userIds = [...new Set(others.map((o) => o.user_id))];
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds }, company_id: companyId },
          select: { id: true, name: true, role: true, last_seen_at: true },
        })
      : [];
    const userById = new Map(users.map((u) => [u.id, u]));

    const items = memberships.map((m) => {
      const t = m.thread as ThreadRow;
      if (t.kind === 'broadcast') {
        return {
          id: t.id,
          kind: 'broadcast',
          title: t.name ?? 'Team broadcast',
          otherUserId: null as number | null,
          online: undefined as boolean | undefined,
          lastSeen: null as Date | null,
          lastMessage: t.last_message,
          lastMessageAt: t.last_message_at,
          unreadCount: m.unread_count,
        };
      }
      const otherId = otherIdByThread.get(t.id) ?? null;
      const u = otherId != null ? userById.get(otherId) : null;
      return {
        id: t.id,
        kind: 'dm',
        title: u?.name ?? 'Unknown',
        otherUserId: otherId,
        online: otherId != null ? online.has(otherId) : false,
        lastSeen: u?.last_seen_at ?? null,
        lastMessage: t.last_message,
        lastMessageAt: t.last_message_at,
        unreadCount: m.unread_count,
      };
    });

    // Broadcast pinned first, then by recent activity.
    items.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'broadcast' ? -1 : 1;
      const at = a.lastMessageAt?.getTime() ?? 0;
      const bt = b.lastMessageAt?.getTime() ?? 0;
      return bt - at;
    });
    return items;
  }

  // ── Open (find-or-create) a DM ──
  async openDm(companyId: number, meId: number, targetId: number) {
    if (!targetId || targetId === meId) {
      throw new BadRequestException('Pick a teammate to message');
    }
    const target = await this.prisma.user.findFirst({
      where: {
        id: targetId,
        company_id: companyId,
        status: 'active',
        role: { notIn: [...NO_TEAM_CHAT_ROLES] },
      },
      select: { id: true, name: true, role: true, last_seen_at: true },
    });
    if (!target) throw new NotFoundException('User not found');
    const [a, b] = [meId, targetId].sort((x, y) => x - y);
    const dmKey = `${a}-${b}`;
    let thread = (await this.prisma.internalThread.findFirst({
      where: { company_id: companyId, dm_key: dmKey },
    })) as ThreadRow | null;
    if (!thread) {
      thread = (await this.prisma.internalThread.create({
        data: {
          company_id: companyId,
          kind: 'dm',
          dm_key: dmKey,
          members: {
            create: [
              { company_id: companyId, user_id: a },
              { company_id: companyId, user_id: b },
            ],
          },
        },
      })) as ThreadRow;
    }
    const online = new Set(await this.gateway.getOnlineUserIds(companyId));
    return {
      id: thread.id,
      kind: 'dm',
      title: target.name,
      otherUserId: target.id,
      online: online.has(target.id),
      lastSeen: target.last_seen_at,
      lastMessage: thread.last_message,
      lastMessageAt: thread.last_message_at,
      unreadCount: 0,
    };
  }

  // ── Replies ──
  /** Validate a reply target: must be a message of the SAME thread + company. */
  private async resolveReplyTo(
    companyId: number,
    threadId: number,
    replyToId?: number | string | null,
  ): Promise<number | null> {
    const id = Number(replyToId);
    if (!replyToId || !Number.isInteger(id) || id <= 0) return null;
    const row = await this.prisma.internalMessage.findFirst({
      where: { id, thread_id: threadId, company_id: companyId },
      select: { id: true },
    });
    if (!row) throw new BadRequestException('The message you replied to is not in this conversation');
    return row.id;
  }

  /** Load the quoted messages for a page of rows (one query + one name lookup). */
  private async replyPreviews(
    companyId: number,
    rows: MsgRow[],
  ): Promise<Map<number, ReplyPreview>> {
    const ids = [...new Set(rows.map((r) => r.reply_to_id).filter((x): x is number => !!x))];
    const out = new Map<number, ReplyPreview>();
    if (!ids.length) return out;
    const quoted = (await this.prisma.internalMessage.findMany({
      where: { id: { in: ids }, company_id: companyId },
    })) as MsgRow[];
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(quoted.map((q) => q.sender_user_id))] }, company_id: companyId },
      select: { id: true, name: true },
    });
    const nameById = new Map(users.map((u) => [u.id, u.name]));
    for (const q of quoted) {
      out.set(q.id, {
        id: q.id,
        senderId: q.sender_user_id,
        senderName: nameById.get(q.sender_user_id) ?? 'Teammate',
        type: q.message_type,
        content: quoteText(q),
        mediaName: q.media_name,
        mediaUrl: q.message_type === 'image' ? q.media_url : null,
      });
    }
    return out;
  }

  private async mapWithReply(companyId: number, msg: MsgRow) {
    const previews = await this.replyPreviews(companyId, [msg]);
    return mapMsg(msg, msg.reply_to_id ? previews.get(msg.reply_to_id) ?? null : null);
  }

  // ── Messages ──
  async getMessages(
    companyId: number,
    userId: number,
    threadId: number,
    cursor?: number,
  ) {
    const thread = await this.requireThread(companyId, userId, threadId);
    const take = 30;
    const rows = (await this.prisma.internalMessage.findMany({
      where: {
        thread_id: threadId,
        company_id: companyId,
        ...(cursor ? { id: { lt: cursor } } : {}),
      },
      orderBy: { id: 'desc' },
      take,
    })) as MsgRow[];
    const nextCursor = rows.length === take ? rows[rows.length - 1].id : null;
    // For DM ticks: expose the OTHER member's read / delivered watermarks so the
    // sender's bubbles can render single ✓ / grey ✓✓ / blue ✓✓. (Broadcast has
    // many members → ambiguous, so no watermark.)
    let otherReadAt: Date | null = null;
    let otherDeliveredAt: Date | null = null;
    // Broadcast "seen by N": the read watermark of every member (minus self) so
    // the sender's own broadcast bubbles can show how many have seen each one.
    let broadcastMembers:
      | { userId: number; name: string; lastReadAt: Date | null }[]
      | undefined;
    if (thread.kind === 'dm') {
      const other = await this.prisma.internalThreadMember.findFirst({
        where: { thread_id: threadId, user_id: { not: userId } },
        select: { last_read_at: true, last_delivered_at: true },
      });
      otherReadAt = other?.last_read_at ?? null;
      otherDeliveredAt = other?.last_delivered_at ?? null;
    } else {
      const members = await this.prisma.internalThreadMember.findMany({
        where: { thread_id: threadId, user_id: { not: userId } },
        select: { user_id: true, last_read_at: true },
      });
      const names = await this.prisma.user.findMany({
        where: { id: { in: members.map((m) => m.user_id) }, company_id: companyId },
        select: { id: true, name: true },
      });
      const nameById = new Map(names.map((u) => [u.id, u.name]));
      broadcastMembers = members.map((m) => ({
        userId: m.user_id,
        name: nameById.get(m.user_id) ?? 'Teammate',
        lastReadAt: m.last_read_at ?? null,
      }));
    }
    const previews = await this.replyPreviews(companyId, rows);
    return {
      messages: rows
        .reverse()
        .map((m) => mapMsg(m, m.reply_to_id ? previews.get(m.reply_to_id) ?? null : null)),
      nextCursor,
      otherReadAt,
      otherDeliveredAt,
      broadcastMembers,
    };
  }

  async sendText(
    actor: Actor,
    threadId: number,
    text: string,
    clientId?: string,
    replyToId?: number | null,
  ) {
    const thread = await this.requireThread(actor.companyId, actor.userId, threadId);
    const body = (text ?? '').trim();
    if (!body) throw new BadRequestException('Message is empty');
    const replyTo = await this.resolveReplyTo(actor.companyId, threadId, replyToId);
    const msg = (await this.prisma.internalMessage.create({
      data: {
        thread_id: threadId,
        company_id: actor.companyId,
        sender_user_id: actor.userId,
        message_type: 'text',
        content: body.slice(0, 8000),
        client_id: clientId ?? null,
        reply_to_id: replyTo,
      },
    })) as MsgRow;
    const out = await this.mapWithReply(actor.companyId, msg);
    await this.afterSend(actor.companyId, thread, msg, actor, body, out);
    return out;
  }

  async sendMedia(
    actor: Actor,
    threadId: number,
    file: { buffer: Buffer; mimetype: string; originalname?: string } | undefined,
    kind: string | undefined,
    clientId?: string,
    replyToId?: number | null,
  ) {
    const thread = await this.requireThread(actor.companyId, actor.userId, threadId);
    if (!file || !file.buffer?.length) throw new BadRequestException('No file uploaded');
    const replyTo = await this.resolveReplyTo(actor.companyId, threadId, replyToId);
    const mime = file.mimetype || 'application/octet-stream';
    const messageType =
      kind === 'audio' || mime.startsWith('audio/')
        ? 'audio'
        : mime.startsWith('image/')
          ? 'image'
          : 'file';
    // One clock for the folder + the URL (they used to be computed separately,
    // so an upload at a month boundary could point at the wrong folder).
    const { webPath } = this.media.saveBuffer(file.buffer, mime, actor.companyId, file.originalname);
    const msg = (await this.prisma.internalMessage.create({
      data: {
        thread_id: threadId,
        company_id: actor.companyId,
        sender_user_id: actor.userId,
        message_type: messageType,
        media_url: webPath,
        media_mime: mime,
        media_name: file.originalname ?? null,
        client_id: clientId ?? null,
        reply_to_id: replyTo,
      },
    })) as MsgRow;
    const preview =
      messageType === 'audio'
        ? '🎤 Voice message'
        : messageType === 'image'
          ? '📷 Photo'
          : `📎 ${file.originalname ?? 'File'}`;
    const out = await this.mapWithReply(actor.companyId, msg);
    await this.afterSend(actor.companyId, thread, msg, actor, preview, out);
    return out;
  }

  /** Share a CodesApp order into a thread as a tappable card. The payload is a
   *  compact display snapshot (the card links to the live order, which is
   *  re-fetched when opened), stored as JSON in `content` with type 'order'. */
  async sendOrder(
    actor: Actor,
    threadId: number,
    payload: OrderShare,
    clientId?: string,
    replyToId?: number | null,
  ) {
    const thread = await this.requireThread(actor.companyId, actor.userId, threadId);
    const replyTo = await this.resolveReplyTo(actor.companyId, threadId, replyToId);
    const number = String(payload?.number ?? '').trim();
    if (!number) throw new BadRequestException('Missing order number');
    const card: OrderShare = {
      number,
      gid: payload.gid ?? null,
      customerName: payload.customerName ?? null,
      status: payload.status ?? null,
      total: payload.total ?? null,
      currency: payload.currency ?? null,
      itemCount: Number.isFinite(payload.itemCount as number)
        ? (payload.itemCount as number)
        : null,
    };
    const msg = (await this.prisma.internalMessage.create({
      data: {
        thread_id: threadId,
        company_id: actor.companyId,
        sender_user_id: actor.userId,
        message_type: 'order',
        content: JSON.stringify(card),
        client_id: clientId ?? null,
        reply_to_id: replyTo,
      },
    })) as MsgRow;
    await this.afterSend(
      actor.companyId,
      thread,
      msg,
      actor,
      `🧾 Order ${number.startsWith('#') ? number : `#${number}`}`,
      await this.mapWithReply(actor.companyId, msg),
    );
    return this.mapWithReply(actor.companyId, msg);
  }

  /** Share a WhatsApp customer conversation into a thread as a tappable card
   *  (type 'chat'); the card links to the live inbox thread. */
  async sendChat(
    actor: Actor,
    threadId: number,
    payload: ChatShare,
    clientId?: string,
    replyToId?: number | null,
  ) {
    const thread = await this.requireThread(actor.companyId, actor.userId, threadId);
    const replyTo = await this.resolveReplyTo(actor.companyId, threadId, replyToId);
    const conversationId = Number(payload?.conversationId);
    if (!conversationId) throw new BadRequestException('Missing conversation');
    // Verify the shared conversation belongs to the caller's company.
    const convo = await this.prisma.conversation.findFirst({
      where: { id: conversationId, company_id: actor.companyId },
      select: { id: true },
    });
    if (!convo) throw new NotFoundException('Conversation not found');
    const card: ChatShare = {
      conversationId,
      contactName: payload.contactName ?? null,
      phone: payload.phone ?? null,
      preview: payload.preview ? String(payload.preview).slice(0, 200) : null,
    };
    const msg = (await this.prisma.internalMessage.create({
      data: {
        thread_id: threadId,
        company_id: actor.companyId,
        sender_user_id: actor.userId,
        message_type: 'chat',
        content: JSON.stringify(card),
        client_id: clientId ?? null,
        reply_to_id: replyTo,
      },
    })) as MsgRow;
    await this.afterSend(
      actor.companyId,
      thread,
      msg,
      actor,
      `💬 Chat${card.contactName ? ` · ${card.contactName}` : ''}`,
      await this.mapWithReply(actor.companyId, msg),
    );
    return this.mapWithReply(actor.companyId, msg);
  }

  private readFanoutAt = new Map<string, number>();

  async markRead(companyId: number, userId: number, threadId: number) {
    const thread = await this.requireThread(companyId, userId, threadId);
    const at = new Date();
    // Reading implies delivered — bump both watermarks so a never-delivered
    // message still flips straight to blue when the recipient opens the thread.
    await this.prisma.internalThreadMember.updateMany({
      where: { thread_id: threadId, user_id: userId },
      data: { unread_count: 0, last_read_at: at, last_delivered_at: at },
    });
    // Sync the caller's other tabs so the badge clears everywhere.
    this.gateway.emitToUsers([userId], 'dm.read', { threadId });
    // Tell the OTHER member(s) so the sender's ticks update live — DM ticks turn
    // blue, broadcast "seen by N" counts bump up. Broadcast fan-out is throttled
    // (one per reader per thread per 5 s): every member reading every message
    // used to trigger N×N list reloads.
    if (thread.kind === 'broadcast') {
      const k = `${threadId}:${userId}`;
      const last = this.readFanoutAt.get(k) ?? 0;
      if (Date.now() - last < 5000) return { ok: true };
      this.readFanoutAt.set(k, Date.now());
      if (this.readFanoutAt.size > 5000) this.readFanoutAt.clear();
    }
    const others = await this.otherDmMemberIds(threadId, userId);
    if (others.length) {
      this.gateway.emitToUsers(others, 'dm.read', {
        threadId,
        readerId: userId,
        at,
      });
    }
    return { ok: true };
  }

  /** Recipient-side delivery ack: records that `userId` received this thread's
   *  messages and notifies the sender so their ticks go to grey ✓✓. */
  async markDelivered(companyId: number, userId: number, threadId: number) {
    const thread = await this.requireThread(companyId, userId, threadId);
    const at = new Date();
    await this.prisma.internalThreadMember.updateMany({
      where: { thread_id: threadId, user_id: userId },
      data: { last_delivered_at: at },
    });
    if (thread.kind === 'dm') {
      const others = await this.otherDmMemberIds(threadId, userId);
      if (others.length) {
        this.gateway.emitToUsers(others, 'dm.delivered', {
          threadId,
          userId,
          at,
        });
      }
    }
    return { ok: true };
  }

  private async otherDmMemberIds(
    threadId: number,
    userId: number,
  ): Promise<number[]> {
    const members = await this.prisma.internalThreadMember.findMany({
      where: { thread_id: threadId, user_id: { not: userId } },
      select: { user_id: true },
    });
    return members.map((m) => m.user_id);
  }

  async unreadTotal(companyId: number, userId: number) {
    const agg = await this.prisma.internalThreadMember.aggregate({
      where: { company_id: companyId, user_id: userId },
      _sum: { unread_count: true },
    });
    return { unread: agg._sum.unread_count ?? 0 };
  }

  // ── Shared post-send side effects ──
  private async memberUserIds(
    companyId: number,
    thread: ThreadRow,
  ): Promise<number[]> {
    if (thread.kind === 'broadcast') {
      return this.ensureAllBroadcastMembers(companyId, thread.id);
    }
    const members = await this.prisma.internalThreadMember.findMany({
      where: { thread_id: thread.id },
      select: { user_id: true },
    });
    // Someone moved to the attendance-only role keeps old DM rows but gets nothing new.
    const users = await this.prisma.user.findMany({
      where: { id: { in: members.map((m) => m.user_id) }, company_id: companyId, role: { notIn: [...NO_TEAM_CHAT_ROLES] } },
      select: { id: true },
    });
    return users.map((u) => u.id);
  }

  /**
   * System post to the team broadcast (e.g. the daily top-seller shout-out).
   * `message_type='shoutout'`, `content` = JSON card; `senderUserId` = the
   * person being celebrated (the bubble is rendered as a centred card, not as
   * a message from them). Never throws.
   */
  async postShoutout(companyId: number, senderUserId: number, preview: string, card: Record<string, unknown>) {
    try {
      const thread = await this.ensureBroadcast(companyId);
      const msg = (await this.prisma.internalMessage.create({
        data: {
          thread_id: thread.id,
          company_id: companyId,
          sender_user_id: senderUserId,
          message_type: 'shoutout',
          content: JSON.stringify(card).slice(0, 8000),
        },
      })) as MsgRow;
      await this.afterSend(companyId, thread, msg, { companyId, userId: senderUserId, role: 'agent' } as Actor, preview);
    } catch {
      /* best-effort */
    }
  }

  private async afterSend(
    companyId: number,
    thread: ThreadRow,
    msg: MsgRow,
    actor: Actor,
    preview: string,
    mapped?: ReturnType<typeof mapMsg>,
  ) {
    const senderId = actor.userId;
    await this.prisma.internalThread.update({
      where: { id: thread.id },
      data: { last_message: preview.slice(0, 280), last_message_at: msg.created_at },
    });
    // Ensure broadcast has member rows for everyone before bumping unread.
    const recipientIds = await this.memberUserIds(companyId, thread);
    await this.prisma.internalThreadMember.updateMany({
      where: { thread_id: thread.id, user_id: { not: senderId } },
      data: { unread_count: { increment: 1 } },
    });
    // Sender name for the recipient-side in-app drawer (agents see who pinged
    // them without opening the thread). One tiny lookup — team-chat volume is low.
    const sender = await this.prisma.user.findUnique({
      where: { id: senderId },
      select: { name: true },
    });
    this.gateway.emitToUsers(recipientIds, 'dm.message', {
      threadId: thread.id,
      threadKind: thread.kind,
      senderName: sender?.name ?? null,
      senderRole: actor.role,
      message: mapped ?? mapMsg(msg),
    });
  }
}
