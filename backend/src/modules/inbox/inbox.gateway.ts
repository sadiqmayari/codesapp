import { Logger, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { WsJwtGuard } from './ws-jwt.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { INBOX_ROLES, isPrivileged as isPrivilegedRole } from '../../common/auth/roles';

/**
 * Events that carry chat content or chat state. They go to the company's INBOX
 * room (owner/admin/agent sockets) — never to finance, HR, creative or other
 * locked roles, who share the company room for presence/orders/attendance.
 */
const INBOX_EVENT = /^(message\.|messages\.|conversation\.|conversations\.|note\.|typing\.|agent\.(viewing|left|viewers)|call\.|contact\.)/;

/** conversationId carried by a chat event payload (top level or on `message`). */
function conversationIdOf(payload: unknown): number | null {
  const p = payload as { conversationId?: unknown; message?: { conversation_id?: unknown } } | null;
  const v = Number(p?.conversationId ?? p?.message?.conversation_id);
  return Number.isInteger(v) && v > 0 ? v : null;
}

function isInboxRole(role: string | undefined): boolean {
  return !!role && (INBOX_ROLES as readonly string[]).includes(role);
}

/** Minimum gap between two `orders.changed` pings for one company. */
const ORDERS_CHANGED_MIN_MS = 10_000;

@WebSocketGateway({
  cors: {
    origin: process.env.APP_URL,
    credentials: true,
  },
})
export class InboxGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(InboxGateway.name);

  // Per-process presence registry: companyId -> (userId -> open connection count).
  // getOnlineUserIds() unions it with fetchSockets() across nodes (Redis adapter).
  private readonly online = new Map<number, Map<number, number>>();

  // Per-company debounce timers for the coalesced `orders.changed` ping.
  private readonly ordersChangedLastAt = new Map<number, number>();
  private readonly ordersChangedTimers = new Map<
    number,
    ReturnType<typeof setTimeout>
  >();

  // Process-lifetime userId -> display name cache for presence labels
  // (e.g. the "<name> is also viewing this conversation" collision banner).
  // Names change rarely; a redeploy clears this.
  private readonly userNameCache = new Map<number, string>();

  /** Resolve a user's display name, cached per process. Falls back to null. */
  private async resolveUserName(userId: number): Promise<string | null> {
    const cached = this.userNameCache.get(userId);
    if (cached !== undefined) return cached;
    try {
      const u = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { name: true },
      });
      const name = u?.name?.trim() || null;
      if (name) this.userNameCache.set(userId, name);
      return name;
    } catch {
      return null;
    }
  }

  constructor(
    private readonly wsJwtGuard: WsJwtGuard,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  handleConnection(client: Socket): void {
    // Run guard manually on connect because @UseGuards on @SubscribeMessage
    // runs per-event; we want to reject unauthenticated sockets at handshake.
    const authed = this.wsJwtGuard.authenticate(client);
    if (!authed) return;

    const companyId: number = client.data.companyId;
    const userId: number = client.data.userId;
    const role: string = client.data.role;

    void client.join(this.companyRoom(companyId));
    if (isInboxRole(role)) void client.join(this.inboxRoom(companyId));
    // Per-user + privileged rooms drive the pool-model RBAC for realtime:
    // message-content events go only to the assigned agent + owners/admins
    // (see emitToConversationScoped), so an agent never receives the content
    // of another agent's chat over the socket.
    void client.join(this.userRoom(userId));
    if (role === 'owner' || role === 'admin') {
      void client.join(this.privilegedRoom(companyId));
    }
    // Team-admin room (owner/admin/hr_manager): attendance + leave events.
    if (role === 'owner' || role === 'admin' || role === 'hr_manager') {
      void client.join(this.hrRoom(companyId));
    }
    this.logger.log(
      `Socket ${client.id} connected (companyId=${companyId} userId=${userId} role=${role})`,
    );
    this.server.to(this.companyRoom(companyId)).emit('agent.online', { userId });
    if (this.trackConnect(companyId, userId)) {
      this.emitToCompany(companyId, 'presence.update', { userId, online: true });
    }
  }

  handleDisconnect(client: Socket): void {
    const companyId: number | undefined = client.data.companyId;
    const userId: number | undefined = client.data.userId;
    if (companyId && userId) {
      for (const conv of [...((client.data.viewing as Set<number> | undefined) ?? [])]) {
        this.dropViewer(client, conv);
      }
      this.server.to(this.companyRoom(companyId)).emit('agent.offline', { userId });
      this.logger.log(`Socket ${client.id} disconnected (userId=${userId})`);
      if (this.trackDisconnect(companyId, userId)) {
        // Last socket on THIS node — only offline if no other node has one.
        void this.stillOnline(userId).then((still) => {
          if (still) return;
          this.emitToCompany(companyId, 'presence.update', { userId, online: false });
          // Record last-seen only when the user's LAST socket closes.
          this.prisma.user
            .update({ where: { id: userId }, data: { last_seen_at: new Date() } })
            .catch(() => undefined);
        });
      }
    }
  }

  /** Increment the connection count; returns true when the user just came online (0→1). */
  private trackConnect(companyId: number, userId: number): boolean {
    let byUser = this.online.get(companyId);
    if (!byUser) {
      byUser = new Map();
      this.online.set(companyId, byUser);
    }
    const next = (byUser.get(userId) ?? 0) + 1;
    byUser.set(userId, next);
    return next === 1;
  }

  /** Decrement; returns true when the user's last socket closed (now offline). */
  private trackDisconnect(companyId: number, userId: number): boolean {
    const byUser = this.online.get(companyId);
    if (!byUser) return false;
    const next = (byUser.get(userId) ?? 0) - 1;
    if (next <= 0) {
      byUser.delete(userId);
      if (byUser.size === 0) this.online.delete(companyId);
      return true;
    }
    byUser.set(userId, next);
    return false;
  }

  /** Currently-online user ids for a company (Team-chat roster). Asks every
   *  node through the Redis adapter (fetchSockets), so it stays right with more
   *  than one web container; falls back to this process's own registry. */
  async getOnlineUserIds(companyId: number): Promise<number[]> {
    const local = Array.from(this.online.get(companyId)?.keys() ?? []);
    if (!this.server) return local;
    try {
      const sockets = await Promise.race([
        this.server.in(this.companyRoom(companyId)).fetchSockets(),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 1500)),
      ]);
      const ids = new Set<number>(local);
      for (const so of sockets) {
        const uid = Number((so.data as { userId?: number })?.userId);
        if (uid) ids.add(uid);
      }
      return Array.from(ids);
    } catch {
      return local;
    }
  }

  /** True when the user still has a socket on ANY node. */
  private async stillOnline(userId: number): Promise<boolean> {
    try {
      const sockets = await Promise.race([
        this.server.in(this.userRoom(userId)).fetchSockets(),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 1500)),
      ]);
      return sockets.length > 0;
    } catch {
      return false;
    }
  }

  /** Emit an event to a set of specific users' rooms (Team-chat DM/broadcast delivery). */
  emitToUsers(userIds: number[], event: string, payload: unknown): void {
    if (!this.server) return;
    for (const id of new Set(userIds)) {
      this.server.to(this.userRoom(id)).emit(event, payload);
    }
  }

  /** Emit to the company's team admins (owner/admin/hr_manager). */
  emitToHrAdmins(companyId: number, event: string, payload: unknown): void {
    if (!this.server) return;
    this.server.to(this.hrRoom(companyId)).emit(event, payload);
  }

  /**
   * Force-disconnect every socket of a user (all nodes, via the Redis adapter).
   * Called on suspend / delete / role change / password change so a revoked
   * session stops receiving realtime events at once. Never throws.
   */
  async disconnectUser(userId: number): Promise<void> {
    try {
      if (!this.server) return;
      this.server.in(this.userRoom(userId)).disconnectSockets(true);
    } catch (e) {
      this.logger.warn(`disconnectUser(${userId}) failed: ${(e as Error).message}`);
    }
  }

  /** Emit to the company's owners/admins only (the privileged room). */
  emitToPrivileged(companyId: number, event: string, payload: unknown): void {
    if (!this.server) return;
    this.server.to(this.privilegedRoom(companyId)).emit(event, payload);
  }

  /** Team-chat typing indicator — routed to the one recipient's room (DM). */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('dm.typing')
  async onDmTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { threadId: number; toUserId: number },
  ): Promise<void> {
    const to = Number(body?.toUserId);
    const threadId = Number(body?.threadId);
    if (!to || !threadId) return;
    // Only forward to a member of the same thread (it used to forward to any
    // user id, including other tenants'). Membership is memoised per process.
    const key = `${threadId}:${client.data.userId}:${to}`;
    let ok = this.typingMemo.get(key);
    if (ok === undefined) {
      const rows = await this.prisma.internalThreadMember
        .findMany({
          where: { thread_id: threadId, company_id: client.data.companyId, user_id: { in: [client.data.userId, to] } },
          select: { user_id: true },
        })
        .catch(() => []);
      ok = rows.length === 2;
      if (this.typingMemo.size > 5000) this.typingMemo.clear();
      this.typingMemo.set(key, ok);
    }
    if (!ok) return;
    this.server.to(this.userRoom(to)).emit('dm.typing', {
      threadId,
      userId: client.data.userId,
    });
  }
  private typingMemo = new Map<string, boolean>();

  // ---- Chat presence (typing / viewing) -------------------------------------
  // Access-checked and sent only to who may see the chat (assignee + owners/
  // admins, or the inbox room for an unassigned chat). The server also keeps
  // who is viewing each chat, so someone who opens it LATER learns about the
  // agent already there (the banner used to work in one direction only).

  /** conversationId -> userId -> socket ids viewing it (this process). */
  private readonly viewers = new Map<number, Map<number, Set<string>>>();
  /** Short memo of conversation access, keyed company:conv:user. */
  private readonly accessMemo = new Map<string, { ok: boolean; assigned: number | null; exp: number }>();

  private async chatScope(
    client: Socket,
    rawId: unknown,
    allowFulfillment = false,
  ): Promise<{ conversationId: number; assigned: number | null } | null> {
    const conversationId = Number(rawId);
    if (!Number.isInteger(conversationId) || conversationId <= 0) return null;
    const role: string = client.data.role;
    if (!isInboxRole(role) && !(allowFulfillment && role === 'fulfillment')) return null;
    const companyId: number = client.data.companyId;
    const userId: number = client.data.userId;
    const key = `${companyId}:${conversationId}:${userId}`;
    const hit = this.accessMemo.get(key);
    if (hit && hit.exp > Date.now()) return hit.ok ? { conversationId, assigned: hit.assigned } : null;
    const convo = await this.prisma.conversation
      .findFirst({
        where: { id: conversationId, company_id: companyId, deleted_at: null },
        select: { assigned_user_id: true },
      })
      .catch(() => null);
    const ok =
      !!convo &&
      (isPrivilegedRole(role) || convo.assigned_user_id === null || convo.assigned_user_id === userId);
    if (this.accessMemo.size > 5000) this.accessMemo.clear();
    this.accessMemo.set(key, { ok, assigned: convo?.assigned_user_id ?? null, exp: Date.now() + 30_000 });
    return ok ? { conversationId, assigned: convo?.assigned_user_id ?? null } : null;
  }

  private emitPresence(
    companyId: number,
    assigned: number | null,
    event: string,
    payload: unknown,
    exceptSocket?: string,
  ): void {
    const rooms =
      assigned == null
        ? [this.inboxRoom(companyId)]
        : [this.privilegedRoom(companyId), this.userRoom(assigned)];
    const op = exceptSocket ? this.server.to(rooms).except(exceptSocket) : this.server.to(rooms);
    op.emit(event, payload);
  }

  /**
   * Live updates for ONE chat (the order drawer's chat panel). Fulfillment
   * staff are not in the inbox room, so they subscribe to just the chat they
   * opened — access-checked with the same pool rule as agents.
   */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('chat.watch')
  async onChatWatch(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: number },
  ): Promise<void> {
    const scope = await this.chatScope(client, body?.conversationId, true);
    if (!scope) return;
    void client.join(this.chatRoom(scope.conversationId));
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('chat.unwatch')
  onChatUnwatch(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: number },
  ): void {
    const id = Number(body?.conversationId);
    if (Number.isInteger(id)) void client.leave(this.chatRoom(id));
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('typing.start')
  async onTypingStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: number },
  ): Promise<void> {
    const scope = await this.chatScope(client, body?.conversationId);
    if (!scope) return;
    const userId: number = client.data.userId;
    const userName = await this.resolveUserName(userId);
    this.emitPresence(client.data.companyId, scope.assigned, 'typing.start', {
      conversationId: scope.conversationId,
      userId,
      userName,
    }, client.id);
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('typing.stop')
  async onTypingStop(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: number },
  ): Promise<void> {
    const scope = await this.chatScope(client, body?.conversationId);
    if (!scope) return;
    this.emitPresence(client.data.companyId, scope.assigned, 'typing.stop', {
      conversationId: scope.conversationId,
      userId: client.data.userId,
    }, client.id);
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('agent.viewing')
  async onAgentViewing(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: number },
  ): Promise<void> {
    const scope = await this.chatScope(client, body?.conversationId);
    if (!scope) return;
    const userId: number = client.data.userId;
    const companyId: number = client.data.companyId;
    const userName = await this.resolveUserName(userId);
    // Remember this viewer (cleared on agent.left / disconnect).
    let byUser = this.viewers.get(scope.conversationId);
    if (!byUser) {
      byUser = new Map();
      this.viewers.set(scope.conversationId, byUser);
    }
    const socks = byUser.get(userId) ?? new Set<string>();
    socks.add(client.id);
    byUser.set(userId, socks);
    const viewed = (client.data.viewing as Set<number> | undefined) ?? new Set<number>();
    viewed.add(scope.conversationId);
    client.data.viewing = viewed;

    this.emitPresence(companyId, scope.assigned, 'agent.viewing', {
      conversationId: scope.conversationId,
      userId,
      userName,
    }, client.id);
    // Tell the newcomer who is already here.
    const others: { userId: number; userName: string | null }[] = [];
    for (const [uid] of byUser) {
      if (uid === userId) continue;
      others.push({ userId: uid, userName: await this.resolveUserName(uid) });
    }
    client.emit('agent.viewers', { conversationId: scope.conversationId, viewers: others });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('agent.left')
  async onAgentLeft(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: number },
  ): Promise<void> {
    const conversationId = Number(body?.conversationId);
    if (!Number.isInteger(conversationId)) return;
    this.dropViewer(client, conversationId);
  }

  /** Remove one socket from a chat's viewers; announce when the user is gone. */
  private dropViewer(client: Socket, conversationId: number): void {
    const userId: number = client.data.userId;
    const companyId: number = client.data.companyId;
    (client.data.viewing as Set<number> | undefined)?.delete(conversationId);
    const byUser = this.viewers.get(conversationId);
    const socks = byUser?.get(userId);
    if (!byUser || !socks) return;
    socks.delete(client.id);
    if (socks.size) return; // another tab of this user is still on the chat
    byUser.delete(userId);
    if (!byUser.size) this.viewers.delete(conversationId);
    const memo = this.accessMemo.get(`${companyId}:${conversationId}:${userId}`);
    this.emitPresence(companyId, memo?.assigned ?? null, 'agent.left', { conversationId, userId });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('mark.read')
  async onMarkRead(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: number },
  ): Promise<void> {
    const companyId: number = client.data.companyId;
    const userId: number = client.data.userId;
    const role: string = client.data.role;

    // Verify the conversation belongs to the company AND the caller may see it
    // (pool model: agents only for their own / unassigned chats).
    const convo = await this.prisma.conversation.findFirst({
      where: { id: body.conversationId, company_id: companyId },
      select: { id: true, assigned_user_id: true },
    });
    if (!convo) return;
    const privileged = isPrivilegedRole(role);
    if (
      !privileged &&
      convo.assigned_user_id !== null &&
      convo.assigned_user_id !== userId
    ) {
      return;
    }

    const now = new Date();
    await this.prisma.message.updateMany({
      where: {
        conversation_id: body.conversationId,
        company_id: companyId,
        direction: 'inbound',
        read_at: null,
      },
      data: { read_at: now, read_by_user_id: userId },
    });

    await this.prisma.conversation.update({
      where: { id: body.conversationId },
      data: { unread_count: 0 },
    });

    this.server.to(this.inboxRoom(companyId)).emit('message.read.bulk', {
      conversationId: body.conversationId,
      readBy: userId,
      readAt: now.toISOString(),
    });
  }

  /**
   * Public helper for other services (worker, controllers, bot engine) to
   * broadcast events to all agents in a company room. Use for company-wide or
   * id-only events (presence, `conversation.updated` which only carries an id
   * and triggers a RBAC-scoped REST refetch). For events that carry message
   * CONTENT, use emitToConversationScoped so it doesn't leak across agents.
   */
  emitToCompany(companyId: number, event: string, payload: unknown): void {
    if (!this.server) return;
    // Chat events go to the inbox room only (see INBOX_EVENT), plus the
    // watchers of that one chat (order drawer).
    if (INBOX_EVENT.test(event)) {
      const conv = conversationIdOf(payload);
      const rooms = [this.inboxRoom(companyId)];
      if (conv) rooms.push(this.chatRoom(conv));
      this.server.to(rooms).emit(event, payload);
      return;
    }
    this.server.to(this.companyRoom(companyId)).emit(event, payload);
  }

  /**
   * Coalesced "the fulfillment board changed" ping for the Orders screen. A
   * burst of order/shipment webhooks (a Shopify import, a courier status sweep)
   * would otherwise fire dozens of events; debounce per company so each open
   * Orders screen re-pulls its lane counts + KPI strip at most ~once per window.
   * Carries no data on purpose — the client refetches the authoritative figures.
   */
  /**
   * Coalesced "orders changed" ping. THROTTLED (not just debounced): at most
   * one ping per company every ORDERS_CHANGED_MIN_MS. Every ping makes each
   * open Orders board / dashboard / bell refetch heavy counts, and Shopify
   * webhooks arrive every few seconds — a trailing debounce still fired every
   * ~5 s under that steady stream and pinned the web container's CPU.
   */
  emitOrdersChanged(companyId: number): void {
    if (!this.server) return;
    if (this.ordersChangedTimers.has(companyId)) return; // one already queued
    const since = Date.now() - (this.ordersChangedLastAt.get(companyId) ?? 0);
    const wait = Math.max(1500, ORDERS_CHANGED_MIN_MS - since);
    this.ordersChangedTimers.set(
      companyId,
      setTimeout(() => {
        this.ordersChangedTimers.delete(companyId);
        this.ordersChangedLastAt.set(companyId, Date.now());
        this.server?.to(this.companyRoom(companyId)).emit('orders.changed', {});
      }, wait),
    );
  }

  /**
   * Pool-model delivery for content-bearing events (message.received /
   * message.sent). An UNASSIGNED chat is in the shared pool → every agent may
   * see it, so emit company-wide. An ASSIGNED chat goes ONLY to the assigned
   * agent + owners/admins (privileged room) — other agents never receive it.
   */
  emitToConversationScoped(
    companyId: number,
    assignedUserId: number | null | undefined,
    event: string,
    payload: unknown,
  ): void {
    if (!this.server) return;
    const conv = conversationIdOf(payload);
    const watch = conv ? [this.chatRoom(conv)] : [];
    if (assignedUserId == null) {
      this.server.to([this.inboxRoom(companyId), ...watch]).emit(event, payload);
      return;
    }
    // ONE emit to all rooms: socket.io sends it once per socket, so an owner
    // who is also the assignee no longer gets every message twice.
    this.server
      .to([this.privilegedRoom(companyId), this.userRoom(assignedUserId), ...watch])
      .emit(event, payload);
  }

  private chatRoom(conversationId: number): string {
    return `chat:${conversationId}`;
  }

  private inboxRoom(companyId: number): string {
    return `company:${companyId}:inbox`;
  }

  private companyRoom(companyId: number): string {
    return `company:${companyId}`;
  }

  private hrRoom(companyId: number): string {
    return `company:${companyId}:hr`;
  }

  private privilegedRoom(companyId: number): string {
    return `company:${companyId}:priv`;
  }

  private userRoom(userId: number): string {
    return `user:${userId}`;
  }
}
