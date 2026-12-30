import { TicketHooksService } from '../../common/services/ticket-hooks.service';
import {
  Optional,
  HttpException,
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
  forwardRef,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { runsBackground } from '../../common/utils/process-role';
import { FeatureService } from '../../common/services/feature.service';
import { JobQueueService } from '../../common/services/job-queue.service';
import {
  mediaWebPathToDisk,
  MEDIA_RETENTION_MS,
  generateImageThumbnail,
} from '../../common/utils/media-path';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { spawn } from 'child_process';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { phoneSearchDigits } from '../../common/utils/contact-phone';
import { clampQuery } from '../../common/utils/search';
import { UsageMeteringService } from '../usage-metering/usage-metering.service';
import { InboxGateway } from './inbox.gateway';
import { MetaSocialService } from './meta-social/meta-social.service';
import { mapMetaSendError } from './meta-send-error';
import { buildHeaderBody } from './template-components';
import { MetaApiError, MetaClientService, MetaSendPayload } from './meta-client.service';
import { WebhookDispatcherService } from '../webhooks/webhook-dispatcher.service';
import { CompanyStatusService } from '../../common/services/company-status.service';
import { AiMeteringService } from '../ai/ai-metering.service';
import { AiProfileService } from '../ai/ai-profile.service';
import {
  AudioTranscriptionService,
  WHISPER_MICROS_PER_SEC,
} from '../ai/audio-transcription.service';
import {
  SendMessageDto,
  SendMessageType,
} from './dto/send-message.dto';
import { ListConversationsDto, ConversationListStatus } from './dto/list-conversations.dto';
import { INBOX_ROLES, PR_CHAT_ROLES, isPrChatRole, isPrivileged as isPrivilegedRole } from '../../common/auth/roles';

const DEFAULT_PAGE_SIZE = 20;
const MAX_MESSAGES_PER_PAGE = 50;
// Per-user conversation pin cap (each agent pins up to this many chats).
const MAX_PINS_PER_USER = 3;

// Outbound media root mirrors the inbound convention in MetaWebhookService:
// files on disk under <cwd>/../storage/media/<companyId>/<yyyy>/<mm>/<uuid>.<ext>;
// messages.media_url stores the WEB path /storage/media/... (served by the
// /storage static mount), NOT the absolute fs path (FE-2c regression guard).
const STORAGE_ROOT = path.join(process.cwd(), '..', 'storage', 'media');

type MediaKind = 'image' | 'audio' | 'video' | 'document';

interface MediaTypeRule {
  kind: MediaKind;
  maxBytes: number;
  mimes: string[];
}

const MEDIA_RULES: MediaTypeRule[] = [
  {
    kind: 'image',
    maxBytes: 5 * 1024 * 1024,
    // Meta WhatsApp Cloud API accepts ONLY jpeg/png for image messages —
    // webp is sticker-only and Meta rejects it with (#131053).
    mimes: ['image/jpeg', 'image/png'],
  },
  {
    kind: 'video',
    maxBytes: 16 * 1024 * 1024,
    mimes: ['video/mp4', 'video/3gpp'],
  },
  {
    kind: 'audio',
    maxBytes: 10 * 1024 * 1024,
    mimes: ['audio/aac', 'audio/mp4', 'audio/mpeg', 'audio/amr', 'audio/ogg'],
  },
  {
    kind: 'document',
    maxBytes: 10 * 1024 * 1024,
    mimes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain',
    ],
  },
];

const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/3gpp': '3gp',
  'audio/aac': 'aac',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/amr': 'amr',
  'audio/ogg': 'ogg',
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    'pptx',
  'text/plain': 'txt',
};

// ── Bot fan-out media reuse ────────────────────────────────────────────────
// A `send_media` bot action re-fires across MANY chats (one per customer that
// trips the keyword). The naïve path wrote a fresh disk COPY and did a fresh
// Meta UPLOAD per chat — so one video blasted to N chats = N disk copies + N
// uploads (the disk-bloat + extra-failures the tenant reported). We instead
// reuse, per company + staged file, ONE shared outbound copy and ONE Meta media
// id across the fan-out. Per-process cache (single container); a miss just
// re-copies/re-uploads — never incorrect. TTL sits well under Meta's ~30-day
// media lifetime so a reused id is always still valid.
const BOT_MEDIA_REUSE_TTL_MS = 6 * 60 * 60 * 1000; // 6h
interface BotMediaReuse {
  mediaId?: string;
  outWebPath?: string;
  outAbsPath?: string;
  exp: number;
}
const botMediaReuse = new Map<string, BotMediaReuse>();
function getBotMediaReuse(key: string): BotMediaReuse | null {
  const e = botMediaReuse.get(key);
  if (!e) return null;
  if (Date.now() > e.exp) {
    botMediaReuse.delete(key);
    return null;
  }
  return e;
}
function setBotMediaReuse(
  key: string,
  patch: Partial<Omit<BotMediaReuse, 'exp'>>,
): void {
  const cur = getBotMediaReuse(key);
  botMediaReuse.set(key, {
    ...(cur ?? {}),
    ...patch,
    exp: Date.now() + BOT_MEDIA_REUSE_TTL_MS,
  });
}

// One-level-deep hydration of the quoted (replied-to) message. NEVER nest
// context_message recursively — only these scalar fields.
const CONTEXT_SELECT = {
  id: true,
  direction: true,
  message_type: true,
  content: true,
  media_url: true,
} as const;

const MESSAGE_INCLUDE = {
  context_message: { select: CONTEXT_SELECT },
  // Inbox-v2 sender attribution: the bubble labels who sent an outbound
  // message (agent name / AI / bot / broadcast). user_id was already stored.
  user: { select: { id: true, name: true } },
} as const;

/**
 * Queue job for the async media-send worker. The HTTP request only persists the
 * message as `sending` + enqueues this; the two slow Meta round-trips (upload +
 * send) run here off the request path.
 */
interface SendMediaJob {
  companyId: number;
  conversationId: number;
  contactId: number;
  messageId: number;
  diskPath: string;
  mime: string;
  filename: string;
  messageType: string;
  caption?: string;
  contextMessageId?: number;
  phoneNumberId: string;
  whatsappNumberId?: number | null;
  toPhone: string;
  assignedUserId?: number | null;
  // Set for BOT fan-out sends: the worker reuses one Meta media id across all
  // chats sharing this key instead of re-uploading per chat. Already namespaced
  // with the companyId. See botMediaReuse.
  mediaCacheKey?: string;
}

@Injectable()
export class InboxService implements OnModuleInit {
  private readonly logger = new Logger(InboxService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly metering: UsageMeteringService,
    @Inject(forwardRef(() => InboxGateway))
    private readonly gateway: InboxGateway,
    private readonly metaClient: MetaClientService,
    private readonly config: ConfigService,
    private readonly webhookDispatcher: WebhookDispatcherService,
    private readonly companyStatus: CompanyStatusService,
    private readonly transcription: AudioTranscriptionService,
    private readonly aiMetering: AiMeteringService,
    private readonly aiProfile: AiProfileService,
    private readonly jobQueue: JobQueueService,
    private readonly feature: FeatureService,
    private readonly ticketHooks: TicketHooksService,
    @Optional() private readonly metaSocial?: MetaSocialService,
  ) {}

  /** FB/IG chats are hidden (not deleted) while the `meta_inbox` grant is off. */
  private async socialHidden(companyId: number): Promise<boolean> {
    return !(await this.feature.enabled(companyId, 'meta_inbox'));
  }

  /** Facebook Messenger / Instagram chat (not WhatsApp). */
  private isSocial(convo: { channel?: string | null }): boolean {
    return !!convo.channel && convo.channel !== 'whatsapp';
  }

  private requireMetaSocial(): MetaSocialService {
    if (!this.metaSocial) throw new ForbiddenException('Facebook & Instagram are not available');
    return this.metaSocial;
  }

  /**
   * Text send on a Messenger / Instagram chat: same persistence + events as
   * the WhatsApp path, Graph Send API instead of the Cloud API. No templates
   * (Meta has none for these channels); the 24h window still applies.
   */
  private async sendSocialMessage(
    companyId: number,
    convo: Awaited<ReturnType<InboxService['requireConversation']>>,
    dto: SendMessageDto,
    userId?: number,
    opts?: { sentByAi?: boolean },
  ) {
    const social = this.requireMetaSocial();
    if (dto.type !== SendMessageType.text) {
      throw new BadRequestException(
        dto.type === SendMessageType.template
          ? 'Templates are WhatsApp-only, reply with a normal message'
          : 'Use the attachment button to send files on this chat',
      );
    }
    const text = dto.content?.trim() ? dto.content : null;
    if (!text) throw new BadRequestException('content is required for text messages');
    if (!convo.window_expires_at || convo.window_expires_at.getTime() < Date.now()) {
      throw new ForbiddenException('24-hour reply window closed, wait for the customer to message again');
    }
    let contextMessageId: number | null = null;
    let replyToMid: string | null = null;
    if (dto.contextMessageId) {
      const ref = await this.prisma.message.findFirst({
        where: { id: dto.contextMessageId, company_id: companyId, conversation_id: convo.id },
        select: { id: true, meta_message_id: true },
      });
      contextMessageId = ref?.id ?? null;
      replyToMid = ref?.meta_message_id ?? null;
    }
    const mid = await social.sendText(companyId, convo, text, replyToMid);
    const data = {
      conversation_id: convo.id,
      company_id: companyId,
      message_type: 'text' as const,
      direction: 'outbound' as const,
      content: text,
      status: 'sent' as const,
      meta_message_id: mid,
      context_message_id: contextMessageId,
      user_id: userId ?? null,
      client_id: dto.clientId ?? null,
      sent_by_ai: opts?.sentByAi === true,
      timestamp: new Date(),
    };
    let message;
    try {
      message = await this.prisma.message.create({ data, include: MESSAGE_INCLUDE });
    } catch (err) {
      // The Page echo raced us and stored this mid first: claim that row.
      if ((err as { code?: string })?.code !== 'P2002' || !mid) throw err;
      const row = await this.prisma.message.findFirst({
        where: { company_id: companyId, meta_message_id: mid },
        select: { id: true },
      });
      if (!row) throw err;
      message = await this.prisma.message.update({
        where: { id: row.id },
        data: {
          user_id: data.user_id,
          client_id: data.client_id,
          sent_by_ai: data.sent_by_ai,
          context_message_id: contextMessageId,
        },
        include: MESSAGE_INCLUDE,
      });
    }
    await this.prisma.conversation.update({
      where: { id: convo.id },
      data: { last_message: text.slice(0, 500), last_message_at: new Date() },
    });
    await this.metering.incrementMessages(companyId);
    await this.autoAssignOnReply(companyId, convo.id, convo.assigned_user_id, userId);
    this.gateway.emitToConversationScoped(
      companyId,
      convo.assigned_user_id ?? userId ?? null,
      'message.sent',
      { message },
    );
    await this.webhookDispatcher.dispatch(companyId, 'message.sent', {
      messageId: message.id,
      conversationId: convo.id,
      contactId: convo.contact_id,
      messageType: 'text',
      channel: convo.channel,
    });
    return message;
  }

  /** Deliver a persisted `sending` media row on a Messenger / Instagram chat. */
  private async deliverSocialMedia(
    companyId: number,
    convo: Awaited<ReturnType<InboxService['requireConversation']>>,
    messageId: number,
    kind: 'image' | 'video' | 'audio' | 'document',
    webPath: string,
    caption: string | undefined,
    assignedUserId: number | null,
  ): Promise<void> {
    const social = this.requireMetaSocial();
    try {
      const mid = await social.sendAttachment(companyId, convo, kind, social.publicMediaUrl(webPath));
      await this.prisma.message.update({
        where: { id: messageId },
        data: { status: 'sent', meta_message_id: mid ?? undefined },
      });
      this.gateway.emitToCompany(companyId, 'message.status', {
        messageId,
        conversationId: convo.id,
        status: 'sent',
      });
      // Attachments carry no caption on these channels: send it as a text.
      if (caption) {
        const cmid = await social.sendText(companyId, convo, caption).catch(() => null);
        if (cmid) {
          const cap = await this.prisma.message
            .create({
              data: {
                conversation_id: convo.id,
                company_id: companyId,
                message_type: 'text',
                direction: 'outbound',
                content: caption,
                status: 'sent',
                meta_message_id: cmid,
                user_id: assignedUserId,
                timestamp: new Date(),
              },
              include: MESSAGE_INCLUDE,
            })
            .catch(() => null);
          if (cap) {
            this.gateway.emitToConversationScoped(companyId, assignedUserId, 'message.sent', { message: cap });
          }
        }
      }
      await this.metering.incrementMessages(companyId);
    } catch (err) {
      const reason = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      await this.prisma.message
        .update({ where: { id: messageId }, data: { status: 'failed', error_reason: reason } })
        .catch(() => undefined);
      this.gateway.emitToCompany(companyId, 'message.status', {
        messageId,
        conversationId: convo.id,
        status: 'failed',
        error: reason,
      });
    }
  }

  /**
   * Coalesced fulfillment-board change ping for the Orders screen. Lets services
   * that already depend on InboxService (e.g. ShopifyService) nudge every open
   * Orders screen to refetch its live counts/KPIs without taking a direct
   * dependency on the gateway. Debounced per company inside the gateway.
   */
  notifyOrdersChanged(companyId: number): void {
    this.gateway.emitOrdersChanged(companyId);
  }

  onModuleInit(): void {
    // Worker only: outbound rows stuck in `sending` (a crash/deploy between
    // the upload and Meta's answer, or a social send that never came back)
    // become FAILED after 15 min so the agent sees Retry instead of a clock
    // that never ends.
    if (runsBackground()) {
      const t = setInterval(() => void this.sweepStuckSending(), 5 * 60_000);
      t.unref?.();
    }
    // Outbound media delivery. Concurrency 3 (shared-hosting memory budget);
    // lease 120s covers the disk read + two Meta round-trips. maxAttempts is 1
    // at enqueue time — a real WhatsApp message must never be auto-re-sent (the
    // customer would see duplicates); on failure we mark the row `failed` and
    // the agent re-sends.
    this.jobQueue.registerWorker(
      'send-media',
      (p) => this.deliverQueuedMedia(p as SendMediaJob),
      3,
      120,
    );
    // One automatic retry of an inbound media download that failed.
    this.jobQueue.registerWorker(
      'media-redownload',
      async (p) => {
        const j = p as { companyId: number; messageId: number };
        await this.redownloadMedia(j.companyId, j.messageId).catch(() => undefined);
      },
      2,
      120,
    );
  }

  private async sweepStuckSending(): Promise<void> {
    try {
      const cutoff = new Date(Date.now() - 15 * 60_000);
      const stuck = await this.prisma.message.findMany({
        where: { direction: 'outbound', status: 'sending', created_at: { lt: cutoff } },
        select: { id: true, company_id: true, conversation_id: true },
        take: 200,
      });
      for (const m of stuck) {
        const reason = 'WhatsApp never confirmed this message. Check the chat before sending it again.';
        await this.prisma.message
          .update({ where: { id: m.id }, data: { status: 'failed', error_reason: reason } })
          .catch(() => undefined);
        this.gateway.emitToCompany(m.company_id, 'message.status', {
          messageId: m.id,
          conversationId: m.conversation_id,
          status: 'failed',
          error: reason,
        });
      }
      if (stuck.length) this.logger.warn(`Marked ${stuck.length} stuck 'sending' message(s) as failed`);
    } catch (e) {
      this.logger.warn(`stuck-sending sweep failed: ${(e as Error).message}`);
    }
  }

  /**
   * Fetch an inbound file again from Meta when our first download failed
   * (Meta keeps it ~30 days; its id is kept in meta_media_url as "id:<id>").
   * Used by the background retry and the bubble's "Download again" button.
   */
  async redownloadMedia(companyId: number, messageId: number) {
    const row = await this.prisma.message.findFirst({
      where: { id: messageId, company_id: companyId, direction: 'inbound' },
      select: {
        id: true,
        conversation_id: true,
        media_url: true,
        meta_media_url: true,
        message_type: true,
        whatsapp_number_id: true,
      },
    });
    if (!row) throw new NotFoundException('Message not found');
    if (row.media_url) return { media_url: row.media_url };
    const mediaId = row.meta_media_url?.startsWith('id:') ? row.meta_media_url.slice(3) : null;
    if (!mediaId) throw new BadRequestException('This file can no longer be fetched');
    const max = row.message_type === 'video' ? 16 * 1024 * 1024 : row.message_type === 'document' ? 100 * 1024 * 1024 : 16 * 1024 * 1024;
    let downloaded;
    try {
      downloaded = await this.metaClient.downloadMedia(companyId, mediaId, STORAGE_ROOT, max, row.whatsapp_number_id);
    } catch (e) {
      this.logger.warn(`media re-download failed (msg ${messageId}): ${(e as Error).message}`);
      throw new BadRequestException('WhatsApp no longer has this file, or it is too large');
    }
    const rel = path.relative(STORAGE_ROOT, downloaded.path).split(path.sep).join('/');
    const mediaUrl = `/storage/media/${rel}`;
    await this.prisma.message.update({
      where: { id: row.id },
      data: {
        media_url: mediaUrl,
        media_expires_at: new Date(Date.now() + MEDIA_RETENTION_MS),
        media_expired: false,
      },
    });
    void generateImageThumbnail(downloaded.path);
    this.gateway.emitToCompany(companyId, 'message.media', {
      messageId: row.id,
      conversationId: row.conversation_id,
      media_url: mediaUrl,
    });
    return { media_url: mediaUrl };
  }

  /**
   * On-demand voice-note transcription (inbox chevron → Transcribe). Cached on
   * the message so each note is transcribed at most once. AI-gated (respects the
   * tenant's AI enablement + monthly cap) and metered like other AI usage.
   */
  async transcribeMessage(
    companyId: number,
    conversationId: number,
    messageId: number,
  ): Promise<{ text: string; cached: boolean }> {
    const msg = await this.prisma.message.findFirst({
      where: {
        id: messageId,
        conversation_id: conversationId,
        company_id: companyId,
      },
      select: {
        id: true,
        message_type: true,
        media_url: true,
        transcription: true,
      },
    });
    if (!msg) throw new NotFoundException('Message not found');
    if (msg.transcription) return { text: msg.transcription, cached: true };
    if (msg.message_type !== 'audio') {
      throw new BadRequestException('This message is not a voice note');
    }
    if (!this.transcription.isConfigured()) {
      throw new ServiceUnavailableException(
        'Voice transcription is not available',
      );
    }
    // Enforces AI-enabled + monthly spend cap (throws 403 when off/over cap).
    await this.aiMetering.assertAllowed(companyId);
    const co = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { ai_premium_locked: true },
    });
    if (co?.ai_premium_locked) {
      throw new ForbiddenException('Voice transcription is locked for this account.');
    }
    if (!msg.media_url) throw new BadRequestException('No audio file to transcribe');

    const rel = msg.media_url.replace(/^\/storage\/media\//, '');
    const diskPath = path.join(STORAGE_ROOT, rel);
    const hint = (await this.aiProfile.load(companyId)).profile.voiceLanguage;
    const result = await this.transcription.transcribe(diskPath, hint);
    if (!result) {
      throw new ServiceUnavailableException(
        'Could not transcribe this voice note',
      );
    }
    await this.prisma.message.update({
      where: { id: msg.id },
      data: { transcription: result.text },
    });
    await this.aiMetering.recordTranscription(
      companyId,
      Math.round(result.billedSec * WHISPER_MICROS_PER_SEC),
      conversationId,
    );
    return { text: result.text, cached: false };
  }

  async listConversations(
    companyId: number,
    dto: ListConversationsDto,
    viewer: { userId: number; role: string },
  ) {
    const page = dto.page ?? 1;
    const limit = dto.limit ?? DEFAULT_PAGE_SIZE;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {
      company_id: companyId,
      deleted_at: null,
    };
    if (dto.status === ConversationListStatus.unread) {
      where.unread_count = { gt: 0 };
    } else if (dto.status === ConversationListStatus.open) {
      // "Open" = the 24-hour WhatsApp service window is still active (free-form
      // replies allowed), NOT the workflow `status` column. This matches the
      // agent's mental model of an "open" chat they can still message.
      where.window_expires_at = { gt: new Date() };
    } else if (dto.status && dto.status !== ConversationListStatus.all) {
      where.status = dto.status;
    }
    // RBAC visibility (pool model): agents see ONLY chats assigned to them or
    // unassigned; owners/admins see all and may filter by assignee. The agent
    // scope is a hard boundary — an agent's assignee-filter params are ignored.
    const isPrivileged = isPrivilegedRole(viewer.role);
    if (!isPrivileged) {
      // Agents: unassigned + their own only. Their "Assigned to me" filter
      // narrows to just their own; any other assignee param is ignored (the
      // pool boundary can't be widened by a crafted request). Prisma rejects
      // NULL inside `in`, so the pool is expressed as an AND'd OR (kept
      // separate from the search `OR` above).
      if (dto.assignedUserId === viewer.userId) {
        where.assigned_user_id = viewer.userId;
      } else {
        where.AND = [
          {
            OR: [
              { assigned_user_id: viewer.userId },
              { assigned_user_id: null },
            ],
          },
        ];
      }
    } else if (dto.unassigned) {
      where.assigned_user_id = null;
    } else if (dto.assignedUserId) {
      where.assigned_user_id = dto.assignedUserId;
    }
    if (dto.channel) {
      where.channel = dto.channel;
    }
    if (await this.socialHidden(companyId)) {
      // A Messenger/Instagram filter matches nothing; everything else = WhatsApp.
      where.channel = dto.channel && dto.channel !== 'whatsapp' ? '__off__' : 'whatsapp';
    }
    if (dto.label) {
      // The label filter is a PICKER of labels in use (inbox/layout LabelFilter),
      // so match the chosen label exactly (case-insensitive via the column
      // collation). `contains` made "vip" also return "vip-gold" / "not-vip".
      where.labels = { some: { label: dto.label.trim() } };
    }
    const search = clampQuery(dto.search);
    if (search) {
      // Match the contact (name / phone) OR any message text inside the
      // conversation. Phone matching is format-tolerant (0300… / +92300… /
      // 92300… all hit the canonical row) via phoneSearchDigits, the same rule
      // the Contacts list uses. Message-text search needs >=2 chars (it scans
      // unindexed message content).
      const phoneDigits = phoneSearchDigits(search);
      const contactOr: Prisma.ContactWhereInput[] = [
        { name: { contains: search } },
        { phone: { contains: search } },
      ];
      if (phoneDigits && phoneDigits !== search) contactOr.push({ phone: { contains: phoneDigits } });
      const or: Prisma.ConversationWhereInput[] = [{ contact: { is: { OR: contactOr } } }];
      if (search.length >= 2) or.push({ messages: { some: { content: { contains: search } } } });
      where.OR = or;
    }

    // PER-USER pins (≤ MAX_PINS_PER_USER) float to the top of THIS viewer's list.
    // Fetched separately and prepended on page 1; the rest paginates with the
    // pins excluded, so a pinned chat stays on top regardless of recency and
    // pagination stays correct. Each returned row's `pinned_at` is set to the
    // VIEWER's pin time (else null) so the frontend glyph + sort work per-viewer
    // (they used to read the retired company-wide pinned_at column).
    // Only pins the viewer can still SEE count (a chat reassigned away from an
    // agent or deleted no longer shows or holds a slot here; setPinned prunes it).
    const myPinRows = await this.prisma.conversationPin.findMany({
      where: { company_id: companyId, user_id: viewer.userId },
      orderBy: { pinned_at: 'desc' },
      select: {
        id: true,
        conversation_id: true,
        pinned_at: true,
        conversation: { select: { deleted_at: true, assigned_user_id: true } },
      },
    });
    const deadPins = this.deadPinIds(myPinRows, viewer.userId, isPrivileged);
    const myPins = myPinRows
      .filter((p) => !deadPins.includes(p.id))
      .slice(0, MAX_PINS_PER_USER);
    const pinAt = new Map<number, Date>(
      myPins.map((p) => [p.conversation_id, p.pinned_at]),
    );
    const pinnedIds = myPins.map((p) => p.conversation_id);
    const restWhere = pinnedIds.length
      ? { ...where, id: { notIn: pinnedIds } }
      : where;

    // Latest message (type/direction/status) for the WhatsApp-style row preview
    // (media icon + ✓✓ tick) — index-backed single-row seek per conversation.
    const rowInclude = {
      contact: { select: { id: true, name: true, phone: true, email: true, avatar_url: true } },
      assigned_user: { select: { id: true, name: true, email: true } },
      labels: { select: { label: true } },
    };

    const [restTotal, pinnedMatchTotal, restRows, pinnedRows] = await Promise.all([
      this.prisma.conversation.count({ where: restWhere }),
      // Only pins that actually MATCH the active filter count toward the total.
      // `restTotal + pinnedIds.length` inflated the Unread chip by the viewer's
      // non-unread pins and kept `hasMore` true forever (endless empty pages).
      pinnedIds.length
        ? this.prisma.conversation.count({
            where: { ...where, id: { in: pinnedIds } },
          })
        : Promise.resolve(0),
      this.prisma.conversation.findMany({
        where: restWhere,
        orderBy: [{ last_message_at: 'desc' }, { updated_at: 'desc' }],
        skip,
        take: limit,
        include: rowInclude,
      }),
      // Pinned chats show ONCE, on page 1, and must still pass the viewer's RBAC
      // + active filters (the base `where`).
      page === 1 && pinnedIds.length
        ? this.prisma.conversation.findMany({
            where: { ...where, id: { in: pinnedIds } },
            include: rowInclude,
          })
        : Promise.resolve([] as Awaited<ReturnType<typeof this.prisma.conversation.findMany>>),
    ]);

    // Newest pin first among the pinned rows.
    pinnedRows.sort(
      (a, b) => (pinAt.get(b.id)?.getTime() ?? 0) - (pinAt.get(a.id)?.getTime() ?? 0),
    );

    // Latest message per listed chat in ONE indexed query. A nested
    // `messages: { take: 1 }` include made Prisma read EVERY message of all
    // listed chats and trim in memory (thousands of rows per list call).
    const lastById = new Map<
      number,
      { id: number; message_type: string; direction: string; status: string }
    >();
    const listedIds = [...restRows, ...pinnedRows].map((r) => r.id);
    if (listedIds.length) {
      try {
        const last = await this.prisma.$queryRaw<
          { conversation_id: number; id: number; message_type: string; direction: string; status: string }[]
        >`
          SELECT m.conversation_id, m.id, m.message_type, m.direction, m.status
          FROM messages m
          JOIN (
            SELECT c.id AS cid,
              (SELECT m2.id FROM messages m2
                WHERE m2.conversation_id = c.id
                ORDER BY m2.timestamp DESC, m2.id DESC
                LIMIT 1) AS mid
            FROM conversations c
            WHERE c.company_id = ${companyId} AND c.id IN (${Prisma.join(listedIds)})
          ) x ON m.id = x.mid`;
        for (const r of last) {
          lastById.set(Number(r.conversation_id), {
            id: Number(r.id),
            message_type: r.message_type,
            direction: r.direction,
            status: r.status,
          });
        }
      } catch (e) {
        this.logger.warn(`last-message lookup failed: ${(e as Error).message}`);
      }
    }

    const mapRow = (r: (typeof restRows)[number]) => {
      const lm = lastById.get(r.id);
      return {
        ...r,
        pinned_at: pinAt.get(r.id) ?? null,
        last_message_id: lm?.id ?? null,
        last_message_type: lm?.message_type ?? null,
        last_message_direction: lm?.direction ?? null,
        last_message_status: lm?.status ?? null,
      };
    };

    // Owners/admins: which teammates pinned each row ("Pinned by Sara" chip).
    const teamPinnedBy = new Map<number, string[]>();
    const pageIds = [...pinnedRows, ...restRows].map((r) => r.id);
    if (isPrivileged && pageIds.length) {
      try {
        const others = await this.prisma.conversationPin.findMany({
          where: {
            company_id: companyId,
            conversation_id: { in: pageIds },
            user_id: { not: viewer.userId },
          },
          orderBy: { pinned_at: 'desc' },
          select: { conversation_id: true, user_id: true },
        });
        if (others.length) {
          const names = await this.prisma.user.findMany({
            where: {
              company_id: companyId,
              status: 'active',
              id: { in: [...new Set(others.map((o) => o.user_id))] },
            },
            select: { id: true, name: true },
          });
          const first = new Map(names.map((u) => [u.id, (u.name || '').split(' ')[0] || u.name]));
          for (const o of others) {
            const n = first.get(o.user_id);
            if (!n) continue;
            const list = teamPinnedBy.get(o.conversation_id) ?? [];
            list.push(n);
            teamPinnedBy.set(o.conversation_id, list);
          }
        }
      } catch (e) {
        this.logger.warn(`team pin lookup failed: ${(e as Error).message}`);
      }
    }

    const data = [...pinnedRows.map(mapRow), ...restRows.map(mapRow)].map((r) => ({
      ...r,
      team_pinned_by: teamPinnedBy.get(r.id) ?? [],
    }));

    return {
      success: true,
      data,
      message: 'OK',
      meta: {
        page,
        limit,
        total: restTotal + pinnedMatchTotal,
        pins: { used: myPins.length, max: MAX_PINS_PER_USER },
      },
    };
  }

  /**
   * RBAC gate for a single conversation (pool model). Owners/admins may access
   * any chat in the company; agents may access ONLY chats assigned to them or
   * unassigned. Throws NotFound (not Forbidden) on a denied/absent chat so an
   * agent can't probe which conversation ids exist for other agents. Call this
   * at the top of every agent-reachable per-conversation controller handler.
   */
  async assertConversationAccess(
    companyId: number,
    id: number,
    viewer: { userId: number; role: string },
  ): Promise<void> {
    const convo = await this.prisma.conversation.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      select: { assigned_user_id: true, channel: true },
    });
    if (!convo) throw new NotFoundException('Conversation not found');
    if (this.isSocial(convo) && (await this.socialHidden(companyId))) {
      throw new NotFoundException('Conversation not found');
    }
    const isPrivileged = isPrivilegedRole(viewer.role);
    if (isPrivileged) return;
    // PR staff: only chats assigned to them (never the shared pool).
    if (isPrChatRole(viewer.role)) {
      if (convo.assigned_user_id !== viewer.userId) throw new NotFoundException('Conversation not found');
      return;
    }
    if (
      convo.assigned_user_id !== null &&
      convo.assigned_user_id !== viewer.userId
    ) {
      throw new NotFoundException('Conversation not found');
    }
  }

  async getConversation(
    companyId: number,
    id: number,
    viewer?: { userId: number; role: string },
  ) {
    const convo = await this.prisma.conversation.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      include: {
        contact: true,
        assigned_user: { select: { id: true, name: true, email: true } },
        labels: { select: { id: true, label: true } },
      },
    });
    if (!convo) throw new NotFoundException('Conversation not found');
    // Inbox-v2: which of the tenant's WhatsApp numbers the customer writes to
    // (header "via …" + drawer). Best-effort, single indexed lookup.
    let viaNumber: { label: string | null; phone: string | null } | null = null;
    if (convo.last_whatsapp_number_id) {
      const wn = await this.prisma.whatsAppNumber
        .findFirst({
          where: { id: convo.last_whatsapp_number_id, company_id: companyId },
          select: { label: true, display_phone_number: true },
        })
        .catch(() => null);
      if (wn) viaNumber = { label: wn.label, phone: wn.display_phone_number };
    }
    // Facebook / Instagram: which Page (and IG account) the chat is on.
    let viaPage: { name: string; igUsername: string | null } | null = null;
    if (convo.meta_page_id) {
      const mp = await this.prisma.metaPage
        .findFirst({
          where: { id: convo.meta_page_id, company_id: companyId },
          select: { name: true, ig_username: true },
        })
        .catch(() => null);
      if (mp) viaPage = { name: mp.name, igUsername: mp.ig_username };
    }
    if (viewer) {
      const isPrivileged =
        isPrivilegedRole(viewer.role);
      if (
        !isPrivileged &&
        ((convo.assigned_user_id !== null && convo.assigned_user_id !== viewer.userId) ||
          // PR staff never open pool chats.
          (isPrChatRole(viewer.role) && convo.assigned_user_id !== viewer.userId))
      ) {
        throw new NotFoundException('Conversation not found');
      }
      // Per-user pin state (the retired company-wide pinned_at column is unused)
      // so the thread-header Pin/Unpin reflects THIS viewer's own pin.
      const pin = await this.prisma.conversationPin.findUnique({
        where: {
          user_id_conversation_id: { user_id: viewer.userId, conversation_id: id },
        },
        select: { pinned_at: true },
      });
      return { ...convo, pinned_at: pin?.pinned_at ?? null, via_number: viaNumber, via_page: viaPage };
    }
    // The retired company-wide conversations.pinned_at must never leak.
    return { ...convo, pinned_at: null, via_number: viaNumber, via_page: viaPage };
  }

  async assign(companyId: number, id: number, userId: number | null, byUserId: number | null = null) {
    await this.requireConversation(companyId, id);

    if (userId !== null) {
      // Only someone who can open the chat: inbox roles, or PR staff (they
      // reach their assigned creator chats from the PR page). A chat assigned
      // to a finance / HR user disappeared for every agent.
      const user = await this.prisma.user.findFirst({
        where: {
          id: userId,
          company_id: companyId,
          status: 'active',
          role: { in: [...INBOX_ROLES, ...PR_CHAT_ROLES] as never },
        },
        select: { id: true },
      });
      if (!user)
        throw new NotFoundException('User not found in this company');
    }

    const updated = await this.prisma.conversation.update({
      where: { id },
      data: { assigned_user_id: userId },
    });

    this.gateway.emitToCompany(companyId, 'conversation.assigned', {
      conversationId: id,
      userId,
      // Who did it (null = automation): the assignee is alerted unless they
      // assigned it to themselves.
      byUserId,
    });
    void this.releasePinsAfterReassign(companyId, [id], userId);
    return updated;
  }

  /**
   * Bulk-reassign EVERY conversation currently assigned to `fromUserId` to
   * `toUserId` (or to `null` = release back into the unassigned pool). Used when
   * an agent leaves the tenant: their chats would otherwise stay pinned to a
   * suspended user and — under the pool model — become invisible to every other
   * agent until an owner/admin moves them. `fromUserId` may be a suspended user
   * (that's the whole point); `toUserId`, when set, must be an ACTIVE member of
   * the same company and different from `fromUserId`. Tenant-scoped.
   */
  async reassignConversations(
    companyId: number,
    fromUserId: number,
    toUserId: number | null,
  ): Promise<{ count: number }> {
    if (toUserId !== null) {
      if (toUserId === fromUserId) {
        throw new BadRequestException('Pick a different agent to reassign to.');
      }
      const to = await this.prisma.user.findFirst({
        where: {
          id: toUserId,
          company_id: companyId,
          status: 'active',
          role: { in: [...INBOX_ROLES] as never },
        },
        select: { id: true },
      });
      if (!to) {
        throw new NotFoundException('Target agent not found or not active in this company.');
      }
    }
    const moving = toUserId !== null
      ? await this.prisma.conversation.findMany({
          where: { company_id: companyId, assigned_user_id: fromUserId },
          select: { id: true },
        })
      : [];
    const res = await this.prisma.conversation.updateMany({
      where: { company_id: companyId, assigned_user_id: fromUserId },
      data: { assigned_user_id: toUserId },
    });
    void this.releasePinsAfterReassign(companyId, moving.map((c) => c.id), toUserId);
    if (res.count) {
      // One lightweight event — the conversation list refetches on it (emitting
      // a per-conversation event for a few hundred chats would be wasteful).
      this.gateway.emitToCompany(companyId, 'conversations.reassigned', {
        fromUserId,
        toUserId,
        count: res.count,
      });
    }
    return { count: res.count };
  }

  async setStatus(
    companyId: number,
    id: number,
    status: 'open' | 'resolved' | 'pending',
  ) {
    await this.requireConversation(companyId, id);
    const updated = await this.prisma.conversation.update({
      where: { id },
      data: { status },
    });
    this.gateway.emitToCompany(companyId, 'conversation.updated', {
      conversationId: id,
      status,
    });
    return updated;
  }

  // ── Per-user pins (max MAX_PINS_PER_USER) ─────────────────────────────────
  // Each pin sticks a chat to the top of ONE user's inbox. Rules:
  //  - a pin only counts while the pinner can still SEE the chat (not deleted,
  //    and — for agents — assigned to them or unassigned). Dead pins are pruned
  //    before the cap is checked, and removed at the source on reassign/suspend;
  //  - unpinning your own pin never needs access to the chat;
  //  - pin/replace run in one transaction that locks the user's row, so two tabs
  //    or a double click can never push a user past the cap or 500 on the unique.

  /** Pins of one user whose chat they can no longer see (deleted / taken). */
  private deadPinIds(
    pins: { id: number; conversation: { deleted_at: Date | null; assigned_user_id: number | null } }[],
    userId: number,
    privileged: boolean,
  ): number[] {
    return pins
      .filter(
        (p) =>
          p.conversation.deleted_at !== null ||
          (!privileged &&
            p.conversation.assigned_user_id !== null &&
            p.conversation.assigned_user_id !== userId),
      )
      .map((p) => p.id);
  }

  async setPinned(
    companyId: number,
    id: number,
    viewer: { userId: number; role: string },
    pinned: boolean,
    replaceConversationId?: number,
  ) {
    const userId = viewer.userId;
    let replaced: number | null = null;
    if (pinned) {
      await this.requireConversation(companyId, id);
      const privileged = isPrivilegedRole(viewer.role);
      await this.prisma.$transaction(async (tx) => {
        // Serialise this user's pin writes (cap + unique are then race-free).
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
        const mine = await tx.conversationPin.findMany({
          where: { company_id: companyId, user_id: userId },
          select: {
            id: true,
            conversation_id: true,
            conversation: { select: { deleted_at: true, assigned_user_id: true } },
          },
        });
        const dead = this.deadPinIds(mine, userId, privileged);
        if (dead.length) {
          await tx.conversationPin.deleteMany({ where: { id: { in: dead } } });
        }
        const live = mine.filter((p) => !dead.includes(p.id));
        if (live.some((p) => p.conversation_id === id)) return; // already pinned
        let liveCount = live.length;
        if (replaceConversationId && replaceConversationId !== id) {
          const swap = live.find((p) => p.conversation_id === replaceConversationId);
          if (swap) {
            await tx.conversationPin.delete({ where: { id: swap.id } });
            replaced = replaceConversationId;
            liveCount -= 1;
          }
        }
        if (liveCount >= MAX_PINS_PER_USER) {
          throw new BadRequestException({
            code: 'PIN_LIMIT',
            message: `You can pin up to ${MAX_PINS_PER_USER} chats — unpin one first.`,
          });
        }
        await tx.conversationPin.createMany({
          data: [{ company_id: companyId, conversation_id: id, user_id: userId }],
          skipDuplicates: true,
        });
      });
    } else {
      await this.prisma.conversationPin.deleteMany({
        where: { company_id: companyId, user_id: userId, conversation_id: id },
      });
    }
    // Only THIS user's list re-sorts → their room; owners/admins refresh Team pins.
    this.gateway.emitToUsers([userId], 'conversation.updated', { conversationId: id });
    if (replaced) {
      this.gateway.emitToUsers([userId], 'conversation.updated', { conversationId: replaced });
    }
    this.gateway.emitToPrivileged(companyId, 'pins.updated', {});
    return { pinned, replaced };
  }

  /**
   * Save the caller's drag order. `conversationIds` = top → bottom; only the
   * caller's own pins are touched. Order is stored in pinned_at (newest = top),
   * so the list/thread code needs no change.
   */
  async reorderPins(companyId: number, userId: number, conversationIds: number[]) {
    const mine = await this.prisma.conversationPin.findMany({
      where: { company_id: companyId, user_id: userId },
      orderBy: { pinned_at: 'desc' },
      select: { id: true, conversation_id: true },
    });
    const wanted = conversationIds.filter((cid) => mine.some((p) => p.conversation_id === cid));
    const rest = mine.map((p) => p.conversation_id).filter((cid) => !wanted.includes(cid));
    const order = [...wanted, ...rest];
    const base = Date.now();
    await this.prisma.$transaction(
      order.map((cid, i) =>
        this.prisma.conversationPin.updateMany({
          where: { company_id: companyId, user_id: userId, conversation_id: cid },
          data: { pinned_at: new Date(base - i * 1000) },
        }),
      ),
    );
    this.gateway.emitToUsers([userId], 'conversation.updated', { conversationId: order[0] ?? 0 });
    this.gateway.emitToPrivileged(companyId, 'pins.updated', {});
    return { order };
  }

  /**
   * After chats move to `newAssigneeId`, agents who pinned them can no longer
   * see them → drop those pins so they don't hold a slot. Owners/admins keep
   * theirs (they still see every chat). Best-effort: never blocks the reassign.
   */
  private async releasePinsAfterReassign(
    companyId: number,
    conversationIds: number[],
    newAssigneeId: number | null,
  ) {
    if (!conversationIds.length || newAssigneeId === null) return; // pool = still visible
    try {
      const pins = await this.prisma.conversationPin.findMany({
        where: {
          company_id: companyId,
          conversation_id: { in: conversationIds },
          user_id: { not: newAssigneeId },
        },
        select: { id: true, user_id: true, conversation_id: true },
      });
      if (!pins.length) return;
      const users = await this.prisma.user.findMany({
        where: { id: { in: [...new Set(pins.map((p) => p.user_id))] }, company_id: companyId },
        select: { id: true, role: true },
      });
      const agentIds = new Set(users.filter((u) => !isPrivilegedRole(u.role)).map((u) => u.id));
      const drop = pins.filter((p) => agentIds.has(p.user_id));
      if (!drop.length) return;
      await this.prisma.conversationPin.deleteMany({ where: { id: { in: drop.map((p) => p.id) } } });
      for (const p of drop) {
        this.gateway.emitToUsers([p.user_id], 'conversation.updated', {
          conversationId: p.conversation_id,
        });
      }
      this.gateway.emitToPrivileged(companyId, 'pins.updated', {});
    } catch (e) {
      this.logger.warn(`pin release after reassign failed: ${(e as Error).message}`);
    }
  }

  /** A member leaves (suspend/delete): their pins go with them. */
  async deleteUserPins(companyId: number, userId: number) {
    const { count } = await this.prisma.conversationPin.deleteMany({
      where: { company_id: companyId, user_id: userId },
    });
    if (count) this.gateway.emitToPrivileged(companyId, 'pins.updated', {});
    return { count };
  }

  /**
   * Owner/admin "Team pins" panel: every OTHER active inbox member's pins with
   * what a manager needs to act — unread, how long the customer has waited,
   * stale (pinned ≥ 3 days with no reply since, or the chat is resolved).
   * Agents with no pins are included so the panel shows the whole team.
   */
  async pinsByAgent(companyId: number, viewerUserId: number) {
    const users = await this.prisma.user.findMany({
      where: {
        company_id: companyId,
        status: 'active',
        role: { in: ['owner', 'admin', 'agent'] },
        id: { not: viewerUserId },
      },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
    const userIds = users.map((u) => u.id);
    if (!userIds.length) {
      return { max: MAX_PINS_PER_USER, summary: { total: 0, waiting: 0, stale: 0, resolved: 0 }, agents: [] };
    }
    const [pins, open] = await Promise.all([
      this.prisma.conversationPin.findMany({
            where: {
              company_id: companyId,
              user_id: { in: userIds },
              conversation: { deleted_at: null },
            },
            orderBy: { pinned_at: 'desc' },
            include: {
              conversation: {
                select: {
                  id: true,
                  status: true,
                  unread_count: true,
                  last_message: true,
                  last_message_at: true,
                  assigned_user_id: true,
                  contact: { select: { name: true, phone: true } },
                  assigned_user: { select: { name: true } },
                  messages: {
                    select: { direction: true, timestamp: true },
                    orderBy: { timestamp: 'desc' },
                    take: 1,
                  },
                },
              },
            },
          }),
      this.prisma.conversation.groupBy({
            by: ['assigned_user_id'],
            where: {
              company_id: companyId,
              deleted_at: null,
              status: { not: 'resolved' },
              assigned_user_id: { in: userIds },
            },
            _count: { _all: true },
          }),
    ]);

    // Last reply per pinned chat, then the first customer message after it
    // (= how long the customer has been waiting).
    const convIds = [...new Set(pins.map((p) => p.conversation_id))];
    const lastOut = new Map<number, Date>();
    const waitingSince = new Map<number, Date>();
    if (convIds.length) {
      const outs = await this.prisma.message.groupBy({
        by: ['conversation_id'],
        where: { conversation_id: { in: convIds }, direction: 'outbound' },
        _max: { timestamp: true },
      });
      for (const o of outs) if (o._max.timestamp) lastOut.set(o.conversation_id, o._max.timestamp);
      const waitingConvs = pins
        .filter((p) => p.conversation.messages[0]?.direction === 'inbound')
        .map((p) => p.conversation_id);
      const uniqWaiting = [...new Set(waitingConvs)];
      if (uniqWaiting.length) {
        const firsts = await this.prisma.message.groupBy({
          by: ['conversation_id'],
          where: {
            direction: 'inbound',
            OR: uniqWaiting.map((cid) => ({
              conversation_id: cid,
              timestamp: { gt: lastOut.get(cid) ?? new Date(0) },
            })),
          },
          _min: { timestamp: true },
        });
        for (const f of firsts) if (f._min.timestamp) waitingSince.set(f.conversation_id, f._min.timestamp);
      }
    }

    const now = Date.now();
    const STALE_MS = 3 * 86_400_000;
    const WAIT_LONG_MS = 3_600_000;
    const openBy = new Map(open.map((o) => [o.assigned_user_id as number, o._count._all]));
    let waiting = 0;
    let stale = 0;
    let resolved = 0;
    const agents = users.map((u) => {
      const mine = pins
        .filter((p) => p.user_id === u.id)
        .map((p) => {
          const c = p.conversation;
          const out = lastOut.get(c.id);
          const isResolved = c.status === 'resolved';
          const isStale =
            isResolved || (now - p.pinned_at.getTime() >= STALE_MS && (!out || out <= p.pinned_at));
          const ws = waitingSince.get(c.id) ?? null;
          const waitLong = !!ws && now - ws.getTime() >= WAIT_LONG_MS;
          if (waitLong) waiting += 1;
          if (isStale) stale += 1;
          if (isResolved) resolved += 1;
          return {
            conversationId: c.id,
            pinnedAt: p.pinned_at,
            contactName: c.contact?.name || c.contact?.phone || 'Unknown',
            phone: c.contact?.phone ?? null,
            lastMessage: c.last_message ?? null,
            lastMessageAt: c.last_message_at,
            unreadCount: c.unread_count ?? 0,
            status: c.status,
            assignedName: c.assigned_user?.name ?? null,
            waitingSince: ws,
            waitingLong: waitLong,
            stale: isStale,
          };
        });
      return {
        user: { id: u.id, name: u.name, role: u.role },
        openChats: openBy.get(u.id) ?? 0,
        count: mine.length,
        pins: mine,
      };
    });
    return {
      max: MAX_PINS_PER_USER,
      summary: { total: pins.length, waiting, stale, resolved },
      agents,
    };
  }

  /** Owner/admin removes another user's pin (from the Team pins panel). */
  async adminUnpin(companyId: number, targetUserId: number, conversationId: number) {
    await this.prisma.conversationPin.deleteMany({
      where: { company_id: companyId, user_id: targetUserId, conversation_id: conversationId },
    });
    this.gateway.emitToUsers([targetUserId], 'conversation.updated', { conversationId });
    this.gateway.emitToPrivileged(companyId, 'pins.updated', {});
    return { unpinned: true };
  }

  /** Owner/admin: remove every stale team pin; returns the rows for Undo. */
  async clearStalePins(companyId: number, viewerUserId: number) {
    const board = await this.pinsByAgent(companyId, viewerUserId);
    const rows = board.agents.flatMap((a) =>
      a.pins
        .filter((p) => p.stale)
        .map((p) => ({ userId: a.user.id, conversationId: p.conversationId, pinnedAt: p.pinnedAt })),
    );
    if (!rows.length) return { cleared: 0, rows };
    await this.prisma.conversationPin.deleteMany({
      where: {
        company_id: companyId,
        OR: rows.map((r) => ({ user_id: r.userId, conversation_id: r.conversationId })),
      },
    });
    for (const uid of new Set(rows.map((r) => r.userId))) {
      this.gateway.emitToUsers([uid], 'conversation.updated', { conversationId: 0 });
    }
    this.gateway.emitToPrivileged(companyId, 'pins.updated', {});
    return { cleared: rows.length, rows };
  }

  /**
   * Undo for admin unpins / clear-stale: put pins back (only for active members
   * of this company, live chats, and never past a member's cap).
   */
  async restorePins(
    companyId: number,
    rows: { userId: number; conversationId: number; pinnedAt?: string | Date }[],
  ) {
    const userIds = [...new Set(rows.map((r) => r.userId))];
    const convIds = [...new Set(rows.map((r) => r.conversationId))];
    if (!userIds.length) return { restored: 0 };
    const [users, convs, counts] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: userIds }, company_id: companyId, status: 'active' },
        select: { id: true },
      }),
      this.prisma.conversation.findMany({
        where: { id: { in: convIds }, company_id: companyId, deleted_at: null },
        select: { id: true },
      }),
      this.prisma.conversationPin.groupBy({
        by: ['user_id'],
        where: { company_id: companyId, user_id: { in: userIds } },
        _count: { _all: true },
      }),
    ]);
    const okUser = new Set(users.map((u) => u.id));
    const okConv = new Set(convs.map((c) => c.id));
    const used = new Map(counts.map((c) => [c.user_id, c._count._all]));
    const data: Prisma.ConversationPinCreateManyInput[] = [];
    for (const r of rows) {
      if (!okUser.has(r.userId) || !okConv.has(r.conversationId)) continue;
      const n = used.get(r.userId) ?? 0;
      if (n >= MAX_PINS_PER_USER) continue;
      used.set(r.userId, n + 1);
      const at = r.pinnedAt ? new Date(r.pinnedAt) : new Date();
      data.push({
        company_id: companyId,
        user_id: r.userId,
        conversation_id: r.conversationId,
        pinned_at: Number.isFinite(at.getTime()) ? at : new Date(),
      });
    }
    if (data.length) {
      await this.prisma.conversationPin.createMany({ data, skipDuplicates: true });
      for (const uid of new Set(data.map((d) => d.user_id))) {
        this.gateway.emitToUsers([uid], 'conversation.updated', { conversationId: 0 });
      }
      this.gateway.emitToPrivileged(companyId, 'pins.updated', {});
    }
    return { restored: data.length };
  }

  // Per-conversation AI auto-pilot override. mode 'on' = force AI auto-reply
  // on this chat (overrides the assigned-human skip), 'off' = mute it, 'default'
  // = follow the workspace setting. Reuses conversation.updated so the list +
  // open thread refresh (no new socket event).
  async setAiAutoReply(
    companyId: number,
    id: number,
    mode: 'on' | 'off' | 'default',
  ) {
    await this.requireConversation(companyId, id);
    const value = mode === 'on' ? true : mode === 'off' ? false : null;
    const updated = await this.prisma.conversation.update({
      where: { id },
      // Turning the AI back on also lifts a v2 handoff pause.
      data: {
        ai_autoreply: value,
        ...(mode !== 'off' ? { ai_paused_until: null } : {}),
      },
    });
    this.gateway.emitToCompany(companyId, 'conversation.updated', {
      conversationId: id,
    });
    return updated;
  }

  // Shell-Polish-B: "clear chat" soft marker. No row deletes — the thread
  // fetch hides messages at/before this timestamp; new inbound still shows.
  async clearHistory(companyId: number, id: number) {
    await this.requireConversation(companyId, id);
    const updated = await this.prisma.conversation.update({
      where: { id },
      data: { cleared_before: new Date() },
    });
    this.gateway.emitToCompany(companyId, 'conversation.updated', {
      conversationId: id,
    });
    return updated;
  }

  async addLabel(companyId: number, id: number, rawLabel: string) {
    // " vip" and "vip" were two labels; the column collation already makes
    // the unique check case-insensitive.
    const label = (rawLabel ?? '').trim().replace(/\s+/g, ' ');
    if (!label) throw new BadRequestException('Label is empty');
    await this.requireConversation(companyId, id);
    try {
      const row = await this.prisma.conversationLabel.create({
        data: { company_id: companyId, conversation_id: id, label },
      });
      this.gateway.emitToCompany(companyId, 'conversation.updated', {
        conversationId: id,
        addedLabel: label,
      });
      return row;
    } catch (err) {
      // unique violation (already labeled) — return existing row
      const existing = await this.prisma.conversationLabel.findFirst({
        where: { conversation_id: id, label },
      });
      if (existing) return existing;
      throw err;
    }
  }

  async removeLabel(companyId: number, id: number, rawLabel: string) {
    const label = (rawLabel ?? '').trim().replace(/\s+/g, ' ');
    await this.requireConversation(companyId, id);
    await this.prisma.conversationLabel.deleteMany({
      where: { company_id: companyId, conversation_id: id, label },
    });
    this.gateway.emitToCompany(companyId, 'conversation.updated', {
      conversationId: id,
      removedLabel: label,
    });
    return { removed: true };
  }

  async addNote(companyId: number, id: number, userId: number, body: string) {
    await this.requireConversation(companyId, id);
    const note = await this.prisma.conversationNote.create({
      data: { company_id: companyId, conversation_id: id, user_id: userId, body },
    });
    // Live: other agents' contact drawers refresh their notes.
    this.gateway.emitToCompany(companyId, 'note.changed', {
      conversationId: id,
      noteId: note.id,
      action: 'created',
    });
    void this.notifyMentions(companyId, id, userId, body);
    return note;
  }

  /**
   * "@Sara can you check?" in a note pings Sara (first name or full name with
   * no spaces, case-insensitive; only active inbox members of the company).
   */
  private async notifyMentions(companyId: number, conversationId: number, authorId: number, body: string) {
    try {
      const handles = new Set(
        Array.from(body.matchAll(/@([\p{L}\p{N}_.-]{2,40})/gu), (m) => m[1].toLowerCase()),
      );
      if (!handles.size) return;
      const members = await this.prisma.user.findMany({
        where: {
          company_id: companyId,
          status: 'active',
          role: { in: [...INBOX_ROLES] as never },
          id: { not: authorId },
        },
        select: { id: true, name: true },
      });
      const hit = members.filter((u) => {
        const full = (u.name ?? '').trim().toLowerCase();
        const first = full.split(/\s+/)[0];
        return handles.has(first) || handles.has(full.replace(/\s+/g, ''));
      });
      if (!hit.length) return;
      const author = await this.prisma.user.findUnique({ where: { id: authorId }, select: { name: true } });
      this.gateway.emitToUsers(
        hit.map((u) => u.id),
        'note.mention',
        { conversationId, byName: author?.name ?? 'A teammate', excerpt: body.slice(0, 140) },
      );
    } catch (e) {
      this.logger.debug(`note mention failed: ${(e as Error).message}`);
    }
  }

  /** Edit a note — only its author (or an owner/admin) may change it. */
  async updateNote(
    companyId: number,
    noteId: number,
    viewer: { userId: number; role: string },
    body: string,
  ) {
    const note = await this.requireOwnNote(companyId, noteId, viewer);
    const updated = await this.prisma.conversationNote.update({
      where: { id: note.id },
      data: { body },
    });
    this.gateway.emitToCompany(companyId, 'note.changed', {
      conversationId: note.conversation_id,
      noteId: note.id,
      action: 'updated',
    });
    return updated;
  }

  async deleteNote(
    companyId: number,
    noteId: number,
    viewer: { userId: number; role: string },
  ) {
    const note = await this.requireOwnNote(companyId, noteId, viewer);
    await this.prisma.conversationNote.delete({ where: { id: note.id } });
    this.gateway.emitToCompany(companyId, 'note.changed', {
      conversationId: note.conversation_id,
      noteId: note.id,
      action: 'deleted',
    });
    return { deleted: true };
  }

  private async requireOwnNote(
    companyId: number,
    noteId: number,
    viewer: { userId: number; role: string },
  ) {
    const note = await this.prisma.conversationNote.findFirst({
      where: { id: noteId, company_id: companyId },
    });
    if (!note) throw new NotFoundException('Note not found');
    const privileged = isPrivilegedRole(viewer.role);
    if (!privileged && note.user_id !== viewer.userId) {
      throw new ForbiddenException('You can only change your own notes');
    }
    return note;
  }

  /**
   * Mark a conversation unread again (Inbox-v2 row menu). Sets unread_count to
   * at least 1 so it reappears under the Unread filter for everyone.
   */
  async markUnread(companyId: number, id: number) {
    const convo = await this.requireConversation(companyId, id);
    if ((convo.unread_count ?? 0) === 0) {
      await this.prisma.conversation.update({
        where: { id },
        data: { unread_count: 1 },
      });
    }
    this.gateway.emitToCompany(companyId, 'conversation.updated', {
      conversationId: id,
      markedUnread: true,
    });
    return { ok: true };
  }

  /**
   * Discard a FAILED outbound message (Inbox-v2 "Delete" on a failed bubble).
   * Only failed outbound rows qualify — they never reached the customer, so
   * removing them can't desync the customer's view. Client-side Retry uses it
   * too (resend, then discard the dead row).
   */
  async discardFailedMessage(companyId: number, messageId: number) {
    const msg = await this.prisma.message.findFirst({
      where: { id: messageId, company_id: companyId },
      select: { id: true, conversation_id: true, direction: true, status: true },
    });
    if (!msg) throw new NotFoundException('Message not found');
    if (msg.direction !== 'outbound' || msg.status !== 'failed') {
      throw new BadRequestException('Only failed outbound messages can be removed');
    }
    await this.prisma.message.delete({ where: { id: msg.id } });
    this.gateway.emitToCompany(companyId, 'message.removed', {
      conversationId: msg.conversation_id,
      messageId: msg.id,
    });
    return { removed: true };
  }

  /**
   * Agent emoji reaction on a message (Inbox-v2). Sends a WhatsApp `reaction`
   * referencing the target's wamid; an empty emoji removes it. Allowed only
   * inside the 24h window (WhatsApp treats a reaction as a free-form message).
   */
  async reactToMessage(companyId: number, messageId: number, emoji: string) {
    const target = await this.prisma.message.findFirst({
      where: { id: messageId, company_id: companyId },
      select: { id: true, conversation_id: true, meta_message_id: true },
    });
    if (!target) throw new NotFoundException('Message not found');
    if (!target.meta_message_id) {
      throw new BadRequestException('This message can no longer be reacted to');
    }
    const convo = await this.requireConversation(companyId, target.conversation_id);
    if (this.isSocial(convo)) {
      throw new BadRequestException('Reactions are WhatsApp-only for now');
    }
    if (!convo.window_expires_at || convo.window_expires_at.getTime() < Date.now()) {
      throw new ForbiddenException('24-hour window closed — reactions are not allowed');
    }
    const contact = await this.prisma.contact.findUnique({
      where: { id: convo.contact_id },
      select: { phone: true, status: true },
    });
    if (!contact) throw new NotFoundException('Contact not found');
    if (contact.status === 'blocked') {
      throw new ForbiddenException('Contact is blocked');
    }
    const sendNumber = await this.metaClient.resolveSendNumber(companyId, {
      conversationId: convo.id,
    });
    if (!sendNumber) {
      throw new ForbiddenException('WhatsApp phone number not configured');
    }
    const clean = emoji.trim();
    await this.metaClient.sendMessage(
      companyId,
      sendNumber.phoneNumberId,
      {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: contact.phone,
        type: 'reaction',
        reaction: { message_id: target.meta_message_id, emoji: clean },
      },
      sendNumber.whatsappNumberId,
    );
    await this.prisma.message.update({
      where: { id: target.id },
      data: { agent_reaction: clean || null },
    });
    this.gateway.emitToCompany(companyId, 'message.reaction', {
      conversationId: convo.id,
      messageId: target.id,
      agentEmoji: clean || null,
    });
    return { ok: true, emoji: clean || null };
  }

  /**
   * Media / documents / links shared in a conversation (Inbox-v2 contact
   * drawer "Media" tab). Newest first, capped, respects "clear chat".
   */
  async listConversationMedia(companyId: number, id: number) {
    const convo = await this.requireConversation(companyId, id);
    const base: Record<string, unknown> = {
      conversation_id: id,
      company_id: companyId,
    };
    if (convo.cleared_before) base.timestamp = { gt: convo.cleared_before };
    const [media, linkRows] = await Promise.all([
      this.prisma.message.findMany({
        where: {
          ...base,
          message_type: { in: ['image', 'video', 'document', 'audio'] },
          media_url: { not: null },
          media_expired: false,
        },
        orderBy: { id: 'desc' },
        take: 120,
        select: {
          id: true,
          message_type: true,
          media_url: true,
          content: true,
          direction: true,
          timestamp: true,
        },
      }),
      this.prisma.message.findMany({
        where: { ...base, message_type: 'text', content: { contains: 'http' } },
        orderBy: { id: 'desc' },
        take: 80,
        select: { id: true, content: true, direction: true, timestamp: true },
      }),
    ]);
    const urlRe = /https?:\/\/[^\s<>"')]+/gi;
    const links: {
      messageId: number;
      url: string;
      direction: string;
      timestamp: Date;
    }[] = [];
    for (const m of linkRows) {
      for (const u of (m.content ?? '').match(urlRe) ?? []) {
        if (links.length >= 100) break;
        links.push({
          messageId: m.id,
          url: u,
          direction: m.direction,
          timestamp: m.timestamp,
        });
      }
    }
    return { media, links };
  }

  async listNotes(companyId: number, id: number) {
    await this.requireConversation(companyId, id);
    const notes = await this.prisma.conversationNote.findMany({
      where: { company_id: companyId, conversation_id: id },
      orderBy: { created_at: 'desc' },
      take: 100,
    });
    // Author names for everyone (agents can't load the team list, so they
    // saw "Teammate" on every note).
    const ids = [...new Set(notes.map((n) => n.user_id))];
    const users = ids.length
      ? await this.prisma.user.findMany({
          where: { company_id: companyId, id: { in: ids } },
          select: { id: true, name: true },
        })
      : [];
    const names = new Map(users.map((u) => [u.id, u.name]));
    return notes.map((n) => ({ ...n, user_name: names.get(n.user_id) ?? null }));
  }

  async listMessages(
    companyId: number,
    id: number,
    cursor: number | undefined,
    limit: number,
  ) {
    const convo = await this.requireConversation(companyId, id);
    // 1..MAX: a negative or junk limit used to reverse the page (negative take).
    const take = Math.max(1, Math.min(Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : MAX_MESSAGES_PER_PAGE, MAX_MESSAGES_PER_PAGE));

    const where: Record<string, unknown> = {
      conversation_id: id,
      company_id: companyId,
    };
    if (cursor) where.id = { lt: cursor };
    // Shell-Polish-B: respect the "clear chat" soft marker.
    if (convo.cleared_before) {
      where.timestamp = { gt: convo.cleared_before };
    }

    const rows = await this.prisma.message.findMany({
      where,
      orderBy: { id: 'desc' },
      take,
      include: MESSAGE_INCLUDE,
    });

    const nextCursor = rows.length === take ? rows[rows.length - 1].id : null;
    // Sender attribution for broadcast-fired messages (no Prisma relation on
    // broadcast_id) — one batched lookup for the page.
    const bIds = Array.from(
      new Set(rows.map((r) => r.broadcast_id).filter((b): b is number => b != null)),
    );
    if (bIds.length) {
      const bs = await this.prisma.broadcast.findMany({
        where: { id: { in: bIds }, company_id: companyId },
        select: { id: true, name: true },
      });
      const names = new Map(bs.map((b) => [b.id, b.name]));
      return {
        rows: rows.map((r) => ({
          ...r,
          broadcast_name: r.broadcast_id ? names.get(r.broadcast_id) ?? null : null,
        })),
        nextCursor,
      };
    }
    return { rows, nextCursor };
  }

  async markRead(companyId: number, id: number, userId: number) {
    const convo = await this.requireConversation(companyId, id);
    const now = new Date();
    // The newest inbound we are marking (its wamid gets the customer's blue ticks).
    const lastInbound = await this.prisma.message.findFirst({
      where: { conversation_id: id, company_id: companyId, direction: 'inbound', read_at: null },
      orderBy: { id: 'desc' },
      select: { meta_message_id: true, whatsapp_number_id: true },
    });
    // One transaction, and the counter is recomputed from what is still
    // unread: a message landing between the two writes used to be zeroed
    // while its read_at stayed empty.
    await this.prisma.$transaction(async (tx) => {
      await tx.message.updateMany({
        where: {
          conversation_id: id,
          company_id: companyId,
          direction: 'inbound',
          read_at: null,
          created_at: { lte: now },
        },
        data: { read_at: now, read_by_user_id: userId },
      });
      const left = await tx.message.count({
        where: { conversation_id: id, company_id: companyId, direction: 'inbound', read_at: null },
      });
      await tx.conversation.update({ where: { id }, data: { unread_count: left } });
    });
    this.gateway.emitToCompany(companyId, 'message.read.bulk', {
      conversationId: id,
      readBy: userId,
      readAt: now.toISOString(),
    });
    // Blue ticks for the customer (WhatsApp only; best-effort, never blocks).
    if (lastInbound?.meta_message_id && !this.isSocial(convo)) {
      void this.sendReadReceipt(companyId, lastInbound.meta_message_id, lastInbound.whatsapp_number_id);
    }
    return { ok: true };
  }

  /** Tell WhatsApp the customer's message was read (their side shows ✓✓ blue). */
  private async sendReadReceipt(
    companyId: number,
    wamid: string,
    whatsappNumberId: number | null,
  ): Promise<void> {
    try {
      const num = await this.metaClient.resolveSendNumber(companyId, {
        whatsappNumberId: whatsappNumberId ?? undefined,
      });
      if (!num) return;
      await this.metaClient.sendMessage(
        companyId,
        num.phoneNumberId,
        { messaging_product: 'whatsapp', status: 'read', message_id: wamid } as unknown as MetaSendPayload,
        num.whatsappNumberId,
      );
    } catch (e) {
      this.logger.debug(`read receipt failed: ${(e as Error).message}`);
    }
  }

  /**
   * Send an outbound message. Enforces 24hr window for non-template types.
   */
  /**
   * Auto-assign a conversation to the agent who just replied — but ONLY if it
   * is currently unassigned. Once assigned (auto or manual) it stays put; a
   * different agent replying later never steals it. Best-effort: a failure
   * here must not fail the send.
   */
  private async autoAssignOnReply(
    companyId: number,
    conversationId: number,
    currentAssignedUserId: number | null | undefined,
    userId: number | undefined,
  ) {
    if (!userId || currentAssignedUserId != null) return;
    try {
      // Conditional claim: two agents replying to the same unassigned chat at
      // once used to BOTH "win" (unconditional update, last write wins, both got
      // conversation.assigned). Only the first claim now succeeds.
      const claimed = await this.prisma.conversation.updateMany({
        where: { id: conversationId, company_id: companyId, assigned_user_id: null },
        data: { assigned_user_id: userId },
      });
      if (claimed.count === 0) return;
      this.gateway.emitToCompany(companyId, 'conversation.assigned', {
        conversationId,
        userId,
      });
    } catch {
      /* non-fatal — the message already sent */
    }
  }

  /**
   * The one Meta /messages call for agent/AI/bot text + template sends. On a
   * Meta rejection it stores a FAILED outbound row (reason shown in the thread,
   * other agents see it) and answers with a clear 4xx + `code` instead of a
   * bare 500. 131047 also closes the chat's window so the composer switches to
   * templates.
   */
  private async sendToMeta(
    companyId: number,
    conversationId: number,
    sendNumber: { phoneNumberId: string; whatsappNumberId: number | null },
    payload: MetaSendPayload,
    row: {
      messageType: string;
      textContent: string | null;
      contextMessageId: number | null;
      userId?: number;
      clientId?: string;
      sentByAi?: boolean;
      timeoutMs?: number;
    },
  ): Promise<{ messages?: Array<{ id: string }> }> {
    try {
      return await this.metaClient.sendMessage(
        companyId,
        sendNumber.phoneNumberId,
        payload,
        sendNumber.whatsappNumberId,
        row.timeoutMs ? { timeoutMs: row.timeoutMs } : undefined,
      );
    } catch (err) {
      const metaErr = err instanceof MetaApiError ? err : null;
      const mapped = mapMetaSendError(
        metaErr?.code,
        metaErr?.message ?? (err instanceof Error ? err.message : String(err)),
      );
      if (mapped.kind === 'token') this.metaClient.invalidateSendCache(companyId);
      this.logger.warn(
        `send convo=${conversationId} rejected by Meta (${metaErr?.code ?? '-'}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      try {
        const failed = await this.prisma.message.create({
          data: {
            conversation_id: conversationId,
            company_id: companyId,
            message_type: row.messageType as never,
            direction: 'outbound',
            content: row.textContent,
            status: 'failed',
            error_reason: mapped.message.slice(0, 500),
            context_message_id: row.contextMessageId,
            whatsapp_number_id: sendNumber.whatsappNumberId,
            user_id: row.userId ?? null,
            client_id: row.clientId ?? null,
            sent_by_ai: row.sentByAi === true,
            timestamp: new Date(),
          },
          include: MESSAGE_INCLUDE,
        });
        this.gateway.emitToCompany(companyId, 'message.sent', { message: failed });
      } catch {
        /* the failure itself is still reported below */
      }
      if (mapped.kind === 'window_closed') {
        await this.prisma.conversation
          .update({ where: { id: conversationId }, data: { window_expires_at: null } })
          .catch(() => undefined);
        this.gateway.emitToCompany(companyId, 'conversation.updated', { conversationId });
      }
      throw new HttpException({ message: mapped.message, code: mapped.code }, mapped.status);
    }
  }

  async sendMessage(
    companyId: number,
    conversationId: number,
    dto: SendMessageDto,
    userId?: number,
    // sender / timeoutMs: Sending API only (the key's own number, the caller's wait).
    opts?: {
      sentByAi?: boolean;
      sender?: { phoneNumberId: string; whatsappNumberId: number | null };
      timeoutMs?: number;
    },
  ) {
    // Hard backstop: a suspended/inactive tenant sends NOTHING outbound, no
    // matter the caller (AI worker, bot, broadcast, agent). TenantGuard already
    // blocks the agent UI; this covers the queue/automation paths that bypass it.
    if (!(await this.companyStatus.isActive(companyId))) {
      throw new ForbiddenException('Company account is not active');
    }

    const convo = await this.requireConversation(companyId, conversationId);

    if (this.isSocial(convo)) {
      return this.sendSocialMessage(companyId, convo, dto, userId, opts);
    }

    const t0 = Date.now();
    // Idempotency: the same optimistic client id (double click, network retry,
    // notification inline reply resent) returns the row already sent instead of
    // messaging the customer twice. Backed by @@unique([company_id, client_id]).
    if (dto.clientId) {
      const existing = await this.prisma.message.findFirst({
        where: { company_id: companyId, client_id: dto.clientId },
        include: MESSAGE_INCLUDE,
      });
      if (existing && existing.status !== 'failed') return existing;
      // A retry of a failed send: free the id so this attempt can use it.
      if (existing) {
        await this.prisma.message.update({ where: { id: existing.id }, data: { client_id: null } });
      }
    }

    // 24hr customer service window
    if (dto.type !== SendMessageType.template) {
      const now = new Date();
      if (
        !convo.window_expires_at ||
        convo.window_expires_at.getTime() < now.getTime()
      ) {
        throw new ForbiddenException(
          '24-hour window closed — only template messages allowed',
        );
      }
    }

    // Independent lookups run together (they used to run one after another
    // before Meta was called). Onboarding / number / token are cached in
    // MetaClient. Multi-Number: send from the number the customer last used on
    // this chat (falls back to the company's primary / legacy number).
    const [, sendNumber, contact] = await Promise.all([
      this.metaClient.assertOnboarded(companyId),
      opts?.sender ??
        this.metaClient.resolveSendNumber(companyId, {
          whatsappNumberId: convo.last_whatsapp_number_id ?? undefined,
        }),
      this.prisma.contact.findUnique({
        where: { id: convo.contact_id },
        select: { phone: true, status: true },
      }),
    ]);
    if (!sendNumber) {
      throw new ForbiddenException('WhatsApp phone number not configured');
    }
    if (!contact) throw new NotFoundException('Contact not found');
    if (contact.status === 'blocked') {
      throw new ForbiddenException('Contact is blocked — unblock them to send messages');
    }

    // Build Meta payload
    let payload: MetaSendPayload;
    let messageType: 'text' | 'image' | 'audio' | 'video' | 'document' | 'template';
    let textContent: string | null = null;

    if (dto.type === SendMessageType.text) {
      if (!dto.content) {
        throw new BadRequestException('content is required for text messages');
      }
      messageType = 'text';
      textContent = dto.content;
      payload = {
        messaging_product: 'whatsapp',
        to: contact.phone,
        type: 'text',
        text: { body: dto.content, preview_url: true },
      };
    } else if (dto.type === SendMessageType.template) {
      if (!dto.templateId) {
        throw new BadRequestException('templateId is required for template messages');
      }
      const tpl = await this.prisma.template.findFirst({
        where: { id: dto.templateId, company_id: companyId, deleted_at: null },
      });
      if (!tpl || !tpl.meta_template_id) {
        throw new NotFoundException('Template not found or not approved');
      }
      if (tpl.status !== 'approved') {
        throw new BadRequestException(
          `This template is ${tpl.status} on WhatsApp — only approved templates can be sent`,
        );
      }
      // A customer who replied STOP gets no marketing (utility/auth still go).
      if (tpl.category === 'marketing') {
        const c = await this.prisma.contact.findUnique({
          where: { id: convo.contact_id },
          select: { opted_out_at: true },
        });
        if (c?.opted_out_at) {
          throw new HttpException(
            { message: 'This customer opted out of marketing messages (replied STOP).', code: 'OPTED_OUT' },
            403,
          );
        }
      }
      const components = this.buildTemplateComponents(dto.variables ?? {}, {
        templateContent: tpl.content,
        urlButtonUrl: dto.urlButtonUrl,
        urlButtonSuffix: dto.urlButtonSuffix,
        headerVariables: dto.headerVariables,
        headerMediaUrl: dto.headerMediaUrl,
      });
      messageType = 'template';
      textContent = this.renderTemplateText(tpl.content, dto.variables ?? {}, dto.headerVariables);
      const langCode = (tpl.content as { language?: string })?.language ?? 'en_US';
      payload = {
        messaging_product: 'whatsapp',
        to: contact.phone,
        type: 'template',
        template: {
          name: tpl.name,
          language: { code: langCode },
          components,
        },
      };
    } else {
      // media types
      if (!dto.mediaPath) {
        throw new BadRequestException('mediaPath is required for media messages');
      }
      messageType = dto.type as 'image' | 'audio' | 'video' | 'document';
      textContent = dto.content ?? null;
      const mediaSpec: Record<string, unknown> = { link: dto.mediaPath };
      if (dto.content) mediaSpec.caption = dto.content;
      payload = {
        messaging_product: 'whatsapp',
        to: contact.phone,
        type: messageType,
        [messageType]: mediaSpec,
      } as MetaSendPayload;
    }

    // Reply-with-context (best effort): attach the quoted message's wamid.
    const contextMessageId = await this.resolveContext(
      companyId,
      dto.contextMessageId,
      payload,
      conversationId,
    );

    const tMeta = Date.now();
    const response = await this.sendToMeta(
      companyId,
      conversationId,
      sendNumber,
      payload,
      { messageType, textContent, contextMessageId, userId, clientId: dto.clientId, sentByAi: opts?.sentByAi, timeoutMs: opts?.timeoutMs },
    );
    const tAfter = Date.now();
    const metaMessageId = response.messages?.[0]?.id ?? null;

    let message;
    try {
      message = await this.prisma.message.create({
        data: {
          conversation_id: conversationId,
          company_id: companyId,
          message_type: messageType,
          direction: 'outbound',
          content: textContent,
          status: 'sent',
          meta_message_id: metaMessageId,
          context_message_id: contextMessageId,
          whatsapp_number_id: sendNumber.whatsappNumberId,
          user_id: userId ?? null,
          // Echo the optimistic client id back so the inbox reconciles by it.
          client_id: dto.clientId ?? null,
          sent_by_ai: opts?.sentByAi === true,
          media_url: messageType !== 'text' && messageType !== 'template' ? dto.mediaPath ?? null : null,
          timestamp: new Date(),
        },
        include: MESSAGE_INCLUDE,
      });
    } catch (e) {
      // A concurrent request with the same client id won the insert.
      if (dto.clientId && (e as { code?: string })?.code === 'P2002') {
        const won = await this.prisma.message.findFirst({
          where: { company_id: companyId, client_id: dto.clientId },
          include: MESSAGE_INCLUDE,
        });
        if (won) return won;
      }
      throw e;
    }

    // Scoped delivery (pool model): after an auto-assign the chat belongs to
    // this agent, so the effective assignee is convo's assignee or the sender.
    // Emitted as soon as the row exists — other agents and the sender's tick
    // no longer wait for the bookkeeping below.
    this.gateway.emitToConversationScoped(
      companyId,
      convo.assigned_user_id ?? userId ?? null,
      'message.sent',
      { message },
    );

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        last_message: textContent?.slice(0, 500) ?? `[${messageType}]`,
        last_message_at: new Date(),
      },
    });

    // First agent to reply owns the chat (only if it was unassigned).
    await this.autoAssignOnReply(
      companyId,
      conversationId,
      convo.assigned_user_id,
      userId,
    );
    // First human reply on a chat with an open ticket = its first response.
    if (userId && !opts?.sentByAi) void this.ticketHooks.onAgentReply(companyId, conversationId);

    // Bookkeeping off the request path (never fails the send).
    void this.metering
      .incrementMessages(companyId)
      .catch((e) => this.logger.warn(`metering failed: ${(e as Error).message}`));
    void this.webhookDispatcher
      .dispatch(companyId, 'message.sent', {
        messageId: message.id,
        conversationId,
        contactId: convo.contact_id,
        messageType,
      })
      .catch((e) => this.logger.warn(`message.sent webhook failed: ${(e as Error).message}`));

    this.logger.log(
      `send convo=${conversationId} type=${messageType} t_pre=${tMeta - t0}ms t_meta=${tAfter - tMeta}ms t_post=${Date.now() - tAfter}ms`,
    );
    return message;
  }

  /**
   * Send an outbound media message (image/audio/video/document). New path —
   * deliberately NOT folded into sendMessage. Pre-uploads the file to Meta,
   * then sends by media id. Enforces onboarding (412), the 24hr window
   * (403), and per-type mime/size validation (400).
   */
  /**
   * Transcode a device-native voice recording (webm/opus, mp4/aac, m4a, …) to a
   * WhatsApp-grade OGG/Opus voice note using the container's ffmpeg. Mono, 16 kHz,
   * 32 kbps, VoIP application — the clean wideband speech WhatsApp expects. This
   * replaces the in-browser WASM Opus encoder, which glitched on mobile (iOS
   * especially): the phone now records with its reliable native pipeline and the
   * server does the format conversion. Temp files (ffmpeg needs a seekable OGG
   * output); both are always cleaned up.
   */
  private async transcodeToVoiceOgg(input: Buffer): Promise<Buffer> {
    const id = uuidv4();
    const inPath = path.join(os.tmpdir(), `vn-${id}.in`);
    const outPath = path.join(os.tmpdir(), `vn-${id}.ogg`);
    await fs.promises.writeFile(inPath, input);
    try {
      await new Promise<void>((resolve, reject) => {
        const ff = spawn('ffmpeg', [
          '-y',
          '-i', inPath,
          '-ac', '1',
          '-ar', '16000',
          // Clean up the background before encoding — impossible client-side
          // without the mobile noise gate chopping words, but safe here:
          //  highpass=90   → cut low rumble / AC hum / handling thumps
          //  afftdn        → FFT denoiser (removes steady background hiss/fan)
          //  loudnorm      → even out the level so quiet + loud notes match
          '-af', 'highpass=f=90,afftdn=nr=12:nf=-30,loudnorm=I=-16:TP=-1.5:LRA=11',
          '-c:a', 'libopus',
          '-b:a', '32k',
          '-application', 'voip',
          '-f', 'ogg',
          outPath,
        ]);
        let err = '';
        // A stuck ffmpeg must not hold the agent's request forever.
        const killer = setTimeout(() => {
          ff.kill('SIGKILL');
          reject(new Error('ffmpeg timed out after 20s'));
        }, 20_000);
        ff.stderr.on('data', (d) => {
          err += d.toString();
          if (err.length > 4000) err = err.slice(-4000);
        });
        ff.on('error', (e) => {
          clearTimeout(killer);
          reject(e); // ffmpeg not found / spawn failure
        });
        ff.on('close', (code) => {
          clearTimeout(killer);
          if (code === 0) resolve();
          else reject(new Error(`ffmpeg exited ${code}: ${err.slice(-500)}`));
        });
      });
      const out = await fs.promises.readFile(outPath);
      if (!out.length) throw new Error('ffmpeg produced an empty file');
      return out;
    } finally {
      void fs.promises.unlink(inPath).catch(() => {});
      void fs.promises.unlink(outPath).catch(() => {});
    }
  }

  async sendMedia(input: {
    companyId: number;
    conversationId: number;
    // buffer is optional when `staged` is given (bot fan-out): the bytes are
    // already on disk at the staged web path, so we neither require nor re-write
    // them per chat.
    file: {
      buffer?: Buffer;
      mimetype: string;
      originalname?: string;
      size: number;
    };
    caption?: string;
    contextMessageId?: number;
    userId?: number;
    // Optimistic client id echoed back for inbox reconciliation (see sendMessage).
    clientId?: string;
    // BOT `send_media` action: the already-staged file to reuse (no fresh copy),
    // plus a stable key to share one disposable outbound copy + one Meta upload
    // across the whole fan-out. cacheKey is the bot's staged web path.
    staged?: { webPath: string; cacheKey: string };
    // A voice note recorded on the device with the browser's NATIVE recorder
    // (webm/opus on Android, mp4/aac on iPhone). We transcode it to WhatsApp
    // OGG/Opus with ffmpeg on the server, so the fragile in-browser WASM encoder
    // is gone. Non-voice audio attachments (an mp3 file) leave this false.
    voice?: boolean;
  }) {
    const { companyId, conversationId } = input;
    let file = input.file;

    // Voice note → transcode the device's native recording to OGG/Opus here.
    // The rest of the pipeline then treats it as a normal audio/ogg voice note
    // (the send-media worker flags audio.voice=true for a PTT bubble).
    if (input.voice && file.buffer) {
      try {
        const ogg = await this.transcodeToVoiceOgg(file.buffer);
        file = {
          buffer: ogg,
          mimetype: 'audio/ogg',
          originalname: `voice-note-${Date.now()}.ogg`,
          size: ogg.length,
        };
      } catch (e) {
        this.logger.error(
          `voice transcode failed (company ${companyId}): ${
            e instanceof Error ? e.message : String(e)
          }`,
        );
        throw new BadRequestException('Could not process the voice note. Please try again.');
      }
    }
    // Hard backstop: suspended/inactive tenant sends nothing outbound.
    if (!(await this.companyStatus.isActive(companyId))) {
      throw new ForbiddenException('Company account is not active');
    }

    const convo = await this.requireConversation(companyId, conversationId);
    const social = this.isSocial(convo);

    // Same client id = the same send (retry / double drop): return that row.
    if (input.clientId) {
      const existing = await this.prisma.message.findFirst({
        where: { company_id: companyId, client_id: input.clientId },
        include: MESSAGE_INCLUDE,
      });
      if (existing && existing.status !== 'failed') return existing;
      if (existing) {
        await this.prisma.message.update({ where: { id: existing.id }, data: { client_id: null } });
      }
    }

    // A reply may only quote a message of THIS chat (the id comes from the
    // client; stored raw it hydrated any tenant's message into the reply).
    let contextMessageId: number | null = null;
    if (input.contextMessageId) {
      const ref = await this.prisma.message.findFirst({
        where: { id: input.contextMessageId, company_id: companyId, conversation_id: conversationId },
        select: { id: true },
      });
      contextMessageId = ref?.id ?? null;
    }

    if (!social) await this.metaClient.assertOnboarded(companyId);

    const now = new Date();
    if (
      !convo.window_expires_at ||
      convo.window_expires_at.getTime() < now.getTime()
    ) {
      throw new ForbiddenException(
        '24-hour window closed — only template messages allowed',
      );
    }

    const mime = (file.mimetype || '').toLowerCase();
    const rule = MEDIA_RULES.find((r) => r.mimes.includes(mime));
    if (!rule) {
      throw new BadRequestException(`Unsupported media type: ${mime || 'unknown'}`);
    }
    if (file.size > rule.maxBytes) {
      throw new BadRequestException(
        `${rule.kind} exceeds the ${Math.round(
          rule.maxBytes / (1024 * 1024),
        )}MB limit`,
      );
    }

    // Multi-Number: send from the number the customer last used on this chat
    // (falls back to the company's primary / legacy number). FB/IG chats send
    // through their Page instead.
    const sendNumber = social
      ? { phoneNumberId: '', whatsappNumberId: null as number | null }
      : await this.metaClient.resolveSendNumber(companyId, {
          conversationId,
        });
    if (!sendNumber) {
      throw new ForbiddenException('WhatsApp phone number not configured');
    }

    const contact = await this.prisma.contact.findUnique({
      where: { id: convo.contact_id },
      select: { phone: true, status: true },
    });
    if (!contact) throw new NotFoundException('Contact not found');
    if (contact.status === 'blocked') {
      throw new ForbiddenException('Contact is blocked — unblock them to send messages');
    }
    if (social && convo.channel === 'instagram' && rule.kind === 'document') {
      throw new BadRequestException('Instagram does not accept documents, send an image or video');
    }

    const messageType = rule.kind;
    const caption = input.caption?.trim() || undefined;
    const filename = (file.originalname || `file.${MIME_EXT[mime] ?? 'bin'}`)
      .replace(/[\r\n"]/g, '')
      .slice(0, 240);

    // Resolve the on-disk file + web path for this send. For a normal agent
    // send we write the uploaded buffer once. For a BOT fan-out (`staged`) we
    // reuse ONE shared disposable outbound copy across all chats (see
    // botMediaReuse) — never point the bubble at the bot's persistent staged
    // asset, since the cleanup cron would then delete it out from under the bot.
    let absPath: string;
    let mediaWebPath: string;
    let mediaCacheKey: string | undefined;

    if (input.staged) {
      mediaCacheKey = `${companyId}:${input.staged.cacheKey}`;
      const reuse = getBotMediaReuse(mediaCacheKey);
      if (reuse?.outWebPath && reuse.outAbsPath && fs.existsSync(reuse.outAbsPath)) {
        // Second+ chat in the fan-out: reuse the shared copy, no new file.
        absPath = reuse.outAbsPath;
        mediaWebPath = reuse.outWebPath;
      } else {
        // First chat in this window: copy the staged file ONCE to a disposable
        // outbound file the cleanup cron may safely purge after the retention
        // window (MEDIA_RETENTION_MS).
        const src = mediaWebPathToDisk(input.staged.webPath);
        if (!src || !fs.existsSync(src)) {
          throw new BadRequestException('Staged media file is missing');
        }
        const dir = path.join(
          STORAGE_ROOT,
          String(companyId),
          String(now.getFullYear()),
          String(now.getMonth() + 1).padStart(2, '0'),
        );
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        absPath = path.join(dir, `${uuidv4()}.${MIME_EXT[mime] ?? 'bin'}`);
        // Async copy — never block the single Node event loop on a multi-MB
        // media write (that froze every other request, e.g. opening another
        // chat, while a catalog image was being sent).
        await fs.promises.copyFile(src, absPath);
        const rel = path.relative(STORAGE_ROOT, absPath).split(path.sep).join('/');
        mediaWebPath = `/storage/media/${rel}`;
        // Fire-and-forget display thumbnail (image-only, non-throwing).
        void generateImageThumbnail(absPath);
        setBotMediaReuse(mediaCacheKey, {
          outWebPath: mediaWebPath,
          outAbsPath: absPath,
        });
      }
    } else {
      // Normal agent send: persist the uploaded buffer (web path convention).
      if (!file.buffer) {
        throw new BadRequestException('Media file is required');
      }
      const dir = path.join(
        STORAGE_ROOT,
        String(companyId),
        String(now.getFullYear()),
        String(now.getMonth() + 1).padStart(2, '0'),
      );
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      absPath = path.join(dir, `${uuidv4()}.${MIME_EXT[mime] ?? 'bin'}`);
      // Async write — a synchronous writeFileSync here blocked the whole Node
      // event loop for the duration of the disk write, so while a large (e.g.
      // catalog) image was being sent the agent couldn't open other chats. The
      // request still returns fast (row persisted 'sending', Meta send queued).
      await fs.promises.writeFile(absPath, file.buffer);
      const rel = path.relative(STORAGE_ROOT, absPath).split(path.sep).join('/');
      mediaWebPath = `/storage/media/${rel}`;
      // Fire-and-forget display thumbnail (image-only, non-throwing) so the
      // inbox paints a light bitmap instead of decoding the full-res original.
      void generateImageThumbnail(absPath);
    }

    // Persist the message as `sending` and return IMMEDIATELY. The two slow
    // Meta round-trips (uploadMedia → sendMessage) used to run inline here,
    // blocking the HTTP response for seconds — that was the "app halts until
    // sent" jank. They now run on the `send-media` queue; the row flips to
    // `sent` (or `failed`) via a `message.status` socket event when Meta acks.
    const message = await this.prisma.message.create({
      data: {
        conversation_id: conversationId,
        company_id: companyId,
        message_type: messageType,
        direction: 'outbound',
        content: caption ?? null,
        media_url: mediaWebPath,
        media_expires_at: new Date(Date.now() + MEDIA_RETENTION_MS),
        media_expired: false,
        status: 'sending',
        meta_message_id: null,
        context_message_id: contextMessageId,
        whatsapp_number_id: sendNumber.whatsappNumberId,
        user_id: input.userId ?? null,
        // Echo the optimistic client id back so the inbox reconciles by it —
        // fixes the "sent twice" media duplicate (the POST response AND the
        // message.sent socket both carry it now).
        client_id: input.clientId ?? null,
        timestamp: new Date(),
      },
      include: MESSAGE_INCLUDE,
    });

    // Let other agents viewing the chat see the message instantly (the sender
    // already painted an optimistic bubble). It shows `sending` until the
    // worker reports the ack.
    this.gateway.emitToConversationScoped(
      companyId,
      convo.assigned_user_id ?? input.userId ?? null,
      'message.sent',
      { message },
    );

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        last_message: (caption ?? `[${messageType}]`).slice(0, 500),
        last_message_at: new Date(),
      },
    });

    // First agent to reply owns the chat (only if it was unassigned).
    await this.autoAssignOnReply(
      companyId,
      conversationId,
      convo.assigned_user_id,
      input.userId,
    );

    if (social) {
      // One Graph call by public URL: no upload step, no queue needed.
      void this.deliverSocialMedia(
        companyId,
        convo,
        message.id,
        messageType as 'image' | 'video' | 'audio' | 'document',
        mediaWebPath,
        caption,
        convo.assigned_user_id ?? input.userId ?? null,
      );
      return message;
    }

    await this.jobQueue.enqueue(
      'send-media',
      {
        companyId,
        conversationId,
        contactId: convo.contact_id,
        messageId: message.id,
        diskPath: absPath,
        mime,
        filename,
        messageType,
        caption,
        contextMessageId: contextMessageId ?? undefined,
        phoneNumberId: sendNumber.phoneNumberId,
        whatsappNumberId: sendNumber.whatsappNumberId,
        toPhone: contact.phone,
        assignedUserId: convo.assigned_user_id ?? input.userId ?? null,
        mediaCacheKey,
      } as SendMediaJob,
      {
        // FIFO per chat so two quick media sends keep their order; isolated
        // namespace so it never serializes against the inbound `message` queue.
        serialKey: `media:conv:${conversationId}`,
        // A given message row is delivered at most once.
        dedupKey: `send-media:${message.id}`,
        maxAttempts: 1,
      },
    );

    return message;
  }

  /**
   * `send-media` worker: does the Meta upload + send off the request path and
   * flips the persisted `sending` row to `sent` (or `failed`). Idempotent — a
   * row not still `sending` is skipped. Never re-sends automatically (maxAttempts
   * = 1) so a customer can't receive duplicates.
   */
  private async deliverQueuedMedia(job: SendMediaJob): Promise<void> {
    const row = await this.prisma.message.findFirst({
      where: { id: job.messageId, company_id: job.companyId },
      select: { id: true, status: true },
    });
    if (!row || row.status !== 'sending') return; // gone or already handled

    try {
      // Bot fan-out: reuse the Meta media id already uploaded for this staged
      // file (uploaded once, valid ~30 days) instead of re-uploading per chat.
      let mediaId: string | undefined = job.mediaCacheKey
        ? getBotMediaReuse(job.mediaCacheKey)?.mediaId
        : undefined;
      if (!mediaId) {
        let buffer: Buffer;
        try {
          // Async read: a multi-MB readFileSync blocked the worker's event loop
          // (every other job + the socket adapter) for the whole disk read.
          buffer = await fs.promises.readFile(job.diskPath);
        } catch {
          await this.failQueuedMedia(job, 'media file missing on disk');
          return;
        }
        ({ mediaId } = await this.metaClient.uploadMedia(
          job.companyId,
          buffer,
          job.mime,
          job.filename,
          job.whatsappNumberId,
        ));
        if (job.mediaCacheKey) setBotMediaReuse(job.mediaCacheKey, { mediaId });
      }
      const mediaSpec: Record<string, unknown> = { id: mediaId };
      // WhatsApp renders an audio message as a PTT VOICE NOTE (waveform, profile
      // pic, transcription) ONLY when the send payload sets `audio.voice = true`
      // (per the Cloud API "Audio messages" docs). Without it, an otherwise-valid
      // .ogg/opus note is a "basic audio message" → shown as a FILE. Our voice
      // notes are opus/ogg, so flag them; other audio attachments (mp3/aac/…)
      // stay basic audio.
      if (job.messageType === 'audio' && /^audio\/ogg\b/i.test(job.mime)) {
        mediaSpec.voice = true;
      }
      if (
        job.caption &&
        (job.messageType === 'image' ||
          job.messageType === 'video' ||
          job.messageType === 'document')
      ) {
        // WhatsApp Cloud API supports a caption on image/video/document (not
        // audio). Documents carry it alongside the filename.
        mediaSpec.caption = job.caption;
      }
      if (job.messageType === 'document') {
        mediaSpec.filename = job.filename;
      }
      const payload: MetaSendPayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: job.toPhone,
        type: job.messageType,
        [job.messageType]: mediaSpec,
      } as MetaSendPayload;
      await this.resolveContext(job.companyId, job.contextMessageId, payload, job.conversationId);

      const response = await this.metaClient.sendMessage(
        job.companyId,
        job.phoneNumberId,
        payload,
        job.whatsappNumberId,
      );
      const metaMessageId = response.messages?.[0]?.id ?? null;

      await this.prisma.message.update({
        where: { id: job.messageId },
        data: { status: 'sent', meta_message_id: metaMessageId },
      });
      // Tick first, bookkeeping after (never delays the ✓ or fails the send).
      this.gateway.emitToCompany(job.companyId, 'message.status', {
        messageId: job.messageId,
        conversationId: job.conversationId,
        status: 'sent',
      });
      void this.metering
        .incrementMessages(job.companyId)
        .catch((e) => this.logger.warn(`metering failed: ${(e as Error).message}`));
      void this.webhookDispatcher
        .dispatch(job.companyId, 'message.sent', {
          messageId: job.messageId,
          conversationId: job.conversationId,
          contactId: job.contactId,
          messageType: job.messageType,
        })
        .catch((e) => this.logger.warn(`message.sent webhook failed: ${(e as Error).message}`));
      this.logger.log(
        `send-media delivered convo=${job.conversationId} msg=${job.messageId} metaMessageId=${metaMessageId}`,
      );
    } catch (err) {
      const metaErr = err instanceof MetaApiError ? err : null;
      if (metaErr?.code !== undefined) {
        const mapped = mapMetaSendError(metaErr.code, metaErr.message);
        if (mapped.kind === 'window_closed') {
          await this.prisma.conversation
            .update({ where: { id: job.conversationId }, data: { window_expires_at: null } })
            .catch(() => undefined);
          this.gateway.emitToCompany(job.companyId, 'conversation.updated', {
            conversationId: job.conversationId,
          });
        }
        if (mapped.kind === 'token') this.metaClient.invalidateSendCache(job.companyId);
        await this.failQueuedMedia(job, mapped.message, true);
        return;
      }
      await this.failQueuedMedia(
        job,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  /** Mark a queued media message failed + notify clients (never throws). */
  private async failQueuedMedia(job: SendMediaJob, reason: string, plain = false): Promise<void> {
    this.logger.warn(
      `send-media FAILED convo=${job.conversationId} msg=${job.messageId}: ${reason}`,
    );
    // Keep the REAL reason (it used to be replaced by a generic string and
    // never stored). Meta errors read like "(131053) Media upload error".
    const friendly = plain
      ? reason
      : reason && reason.length < 400
        ? `Media could not be sent: ${reason}`
        : 'Media could not be sent. Please try again.';
    await this.prisma.message
      .update({
        where: { id: job.messageId },
        data: { status: 'failed', error_reason: friendly.slice(0, 500) },
      })
      .catch(() => undefined);
    this.gateway.emitToCompany(job.companyId, 'message.status', {
      messageId: job.messageId,
      conversationId: job.conversationId,
      status: 'failed',
      error: friendly,
    });
  }

  /**
   * Best-effort: look up the quoted message (scoped to company), and if it
   * has a Meta wamid, mutate `payload.context`. Returns the internal id to
   * persist as context_message_id (or null). NEVER throws — a missing
   * message or null wamid just sends without context (+ warn log).
   */
  private async resolveContext(
    companyId: number,
    contextMessageId: number | undefined,
    payload: MetaSendPayload,
    conversationId: number,
  ): Promise<number | null> {
    if (!contextMessageId) return null;
    try {
      // Same tenant AND same chat: a reply can only quote a message of the
      // conversation it is sent in (else an agent could pull a hidden chat's
      // message into the reply preview).
      const ref = await this.prisma.message.findFirst({
        where: { id: contextMessageId, company_id: companyId, conversation_id: conversationId },
        select: { id: true, meta_message_id: true },
      });
      if (!ref) {
        this.logger.warn(
          `Reply context ${contextMessageId} not found for company ${companyId} — sending without context`,
        );
        return null;
      }
      if (ref.meta_message_id) {
        (payload as { context?: { message_id: string } }).context = {
          message_id: ref.meta_message_id,
        };
      } else {
        this.logger.warn(
          `Reply context ${contextMessageId} has no meta_message_id — sending without context`,
        );
      }
      return ref.id;
    } catch (err) {
      this.logger.warn(
        `resolveContext failed for ${contextMessageId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return null;
    }
  }

  private buildTemplateComponents(
    variables: Record<string, string>,
    opts?: {
      templateContent?: unknown;
      urlButtonUrl?: string;
      urlButtonSuffix?: string;
      headerVariables?: Record<string, string>;
      headerMediaUrl?: string;
    },
  ): unknown[] {
    // Header (text variables / image-video-document link) + body, exactly as
    // the approved template expects them (template-components.ts).
    const built = buildHeaderBody(opts?.templateContent, {
      variables,
      headerVariables: opts?.headerVariables,
      headerMediaUrl: opts?.headerMediaUrl,
    });
    if (built.missing.length) {
      throw new BadRequestException(
        `This template needs: ${built.missing.join(', ')}`,
      );
    }
    const components: unknown[] = [...built.components];

    // A suffix typed by the agent (the part after the button's fixed URL).
    if (opts?.templateContent && opts.urlButtonSuffix && !opts.urlButtonUrl) {
      const btn = this.findDynamicUrlButton(opts.templateContent);
      if (btn) {
        components.push({
          type: 'button',
          sub_type: 'url',
          index: String(btn.index),
          parameters: [{ type: 'text', text: opts.urlButtonSuffix.trim() }],
        });
        return components;
      }
    }

    // Dynamic URL button. Meta requires a `button` component (sub_type url) with
    // a parameter for any URL button whose approved url contains a {{n}}
    // placeholder — otherwise the ENTIRE send is rejected with
    // "(#131008) Button at index N of type Url requires a parameter". The
    // parameter is the SUFFIX appended after the button's static prefix (the
    // part before {{n}}); we derive it from the full destination URL.
    if (opts?.templateContent && opts.urlButtonUrl) {
      const btn = this.findDynamicUrlButton(opts.templateContent);
      if (btn) {
        const full = opts.urlButtonUrl;
        let suffix: string;
        if (btn.prefix && full.startsWith(btn.prefix)) {
          suffix = full.slice(btn.prefix.length);
        } else {
          // Base mismatch (tenant's approved button prefix differs from the
          // real link origin). Best effort: send the path+query after the
          // origin so at least a relative-correct suffix flows. The tenant
          // should set the button url to "<tracking-origin>/{{1}}".
          try {
            const u = new URL(full);
            suffix = full.slice(u.origin.length + 1);
          } catch {
            suffix = full;
          }
          this.logger.warn(
            `Template URL button prefix "${btn.prefix}" does not match link "${full}" — sending best-effort suffix "${suffix}". Set the button url to "<origin>/{{1}}".`,
          );
        }
        components.push({
          type: 'button',
          sub_type: 'url',
          index: String(btn.index),
          parameters: [{ type: 'text', text: suffix || full }],
        });
      }
    }

    return components;
  }

  /**
   * Locate a dynamic URL button in an approved template's content: a button of
   * type URL whose url carries a {{n}} placeholder. Returns its 0-based index
   * within the BUTTONS array (Meta's required `index`) + the static url prefix
   * before the placeholder. null when the template has no such button.
   */
  private findDynamicUrlButton(
    content: unknown,
  ): { index: number; prefix: string } | null {
    const comps = ((content as { components?: Array<Record<string, unknown>> })
      ?.components ?? []) as Array<Record<string, unknown>>;
    const buttonsComp = comps.find(
      (c) => String(c?.type ?? '').toUpperCase() === 'BUTTONS',
    );
    const list = (buttonsComp?.buttons ?? []) as Array<Record<string, unknown>>;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const url = typeof b?.url === 'string' ? (b.url as string) : '';
      if (
        String(b?.type ?? '').toUpperCase() === 'URL' &&
        url.includes('{{')
      ) {
        return { index: i, prefix: url.split('{{')[0] };
      }
    }
    return null;
  }

  /**
   * Build a readable text rendition of a template (header + body with
   * {{n}} filled + footer + buttons) so the chat shows the real content
   * instead of "[template:name]".
   */
  private renderTemplateText(
    content: unknown,
    variables: Record<string, string>,
    headerVariables?: Record<string, string>,
  ): string {
    const comps =
      ((content as { components?: Array<Record<string, unknown>> })
        ?.components ?? []) as Array<Record<string, unknown>>;
    const find = (t: string) =>
      comps.find(
        (c) => String(c.type ?? '').toUpperCase() === t,
      );
    const fillWith = (vars: Record<string, string>) => (s: string) =>
      s.replace(/\{\{(\d+)\}\}/g, (_, n) => vars[n] ?? `{{${n}}}`);
    const fill = fillWith(variables);

    const out: string[] = [];
    const header = find('HEADER');
    if (header && typeof header.text === 'string') {
      // The header has its OWN {{1}} (it used to be filled with body {{1}}).
      out.push(fillWith(headerVariables ?? {})(header.text));
    }
    const body = find('BODY');
    if (body && typeof body.text === 'string') {
      out.push(fill(body.text));
    }
    const footer = find('FOOTER');
    if (footer && typeof footer.text === 'string') {
      out.push(fill(footer.text));
    }
    const buttons = find('BUTTONS');
    const btns = (buttons?.buttons ?? []) as Array<{ text?: string }>;
    if (btns.length) {
      out.push(btns.map((b) => `[ ${b.text ?? 'Button'} ]`).join('  '));
    }
    const text = out.filter(Boolean).join('\n\n').trim();
    return text || '[template message]';
  }

  /**
   * Distinct conversation labels in use (Inbox-v2 label picker), most used
   * first. Tenant-scoped; capped so a label-heavy tenant stays cheap.
   */
  async listLabels(companyId: number) {
    const rows = await this.prisma.conversationLabel.groupBy({
      by: ['label'],
      where: { company_id: companyId },
      _count: { label: true },
      orderBy: { _count: { label: 'desc' } },
      take: 200,
    });
    return rows.map((r) => ({ label: r.label, count: r._count.label }));
  }

  /** Conversation id of a message in this company (404 when absent). */
  async conversationIdOfMessage(companyId: number, messageId: number) {
    const m = await this.prisma.message.findFirst({
      where: { id: messageId, company_id: companyId },
      select: { conversation_id: true },
    });
    if (!m) throw new NotFoundException('Message not found');
    return m.conversation_id;
  }

    private async requireConversation(companyId: number, id: number) {
    const convo = await this.prisma.conversation.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
    });
    if (!convo) throw new NotFoundException('Conversation not found');
    return convo;
  }
}
