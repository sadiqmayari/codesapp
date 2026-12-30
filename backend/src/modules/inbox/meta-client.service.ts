import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  PreconditionFailedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import * as https from 'https';
import { v4 as uuidv4 } from 'uuid';
import { EncryptionService } from '../../common/services/encryption.service';
import { SipTrunkAuthService } from '../../common/services/sip-trunk-auth.service';
import { WabaSubscriptionService } from '../../common/services/waba-subscription.service';
import { PrismaService } from '../../prisma/prisma.service';

// 20s (was 10s). 10s was too aggressive for media upload/send from the VPS to
// Meta and caused spurious "timed out" failures on otherwise-fine sends. Most
// Meta calls finish in <2s; this is just headroom for a slow one.
const REQUEST_TIMEOUT_MS = 20_000;
/**
 * A Graph API failure with Meta's own error fields kept, so callers can turn
 * a code into the right reply (131047 window closed, 131026 undeliverable,
 * 130429 rate limit, 132xxx template mismatch, 190 token expired) instead of a
 * bare 500. `message` keeps the old "Meta API error (code): text" shape.
 */
export class MetaApiError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number | undefined,
    readonly code: number | undefined,
    readonly subcode: number | undefined,
    readonly details: string | undefined,
  ) {
    super(message);
    this.name = 'MetaApiError';
  }
}

function parseMetaError(raw: string, status: number | undefined, fallback: string): MetaApiError {
  try {
    const parsed = JSON.parse(raw) as {
      error?: {
        message?: string;
        code?: number;
        error_subcode?: number;
        error_user_msg?: string;
        error_data?: { details?: string };
      };
    };
    const e = parsed?.error;
    if (e?.message) {
      const details = e.error_data?.details ?? e.error_user_msg;
      return new MetaApiError(
        `Meta API error${e.code ? ` (${e.code})` : ''}: ${e.message}${details ? ` — ${details}` : ''}`.slice(0, 900),
        status,
        e.code,
        e.error_subcode,
        details,
      );
    }
  } catch {
    /* not JSON */
  }
  return new MetaApiError(`${fallback} (${status}): ${raw.slice(0, 500)}`, status, undefined, undefined, undefined);
}

// One pooled agent for every Graph / Meta CDN call. Node's global agent drops an
// idle socket after 5 s, so agent sends a few seconds apart each paid a fresh
// DNS + TCP + TLS handshake (200-600 ms) before Meta even saw the message.
// 30 s idle stays under Meta's own keep-alive window.
const META_AGENT = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 15_000,
  maxSockets: 32,
  maxFreeSockets: 8,
  timeout: 30_000,
});

export interface MetaContext {
  message_id: string;
}

export interface MetaTextPayload {
  messaging_product: 'whatsapp';
  recipient_type?: 'individual';
  to: string;
  type: 'text';
  text: { body: string; preview_url?: boolean };
  context?: MetaContext;
}

export interface MetaMediaPayload {
  messaging_product: 'whatsapp';
  recipient_type?: 'individual';
  to: string;
  type: 'image' | 'audio' | 'video' | 'document';
  image?: { link?: string; id?: string; caption?: string };
  audio?: { link?: string; id?: string };
  video?: { link?: string; id?: string; caption?: string };
  document?: { link?: string; id?: string; caption?: string; filename?: string };
  context?: MetaContext;
}

export interface MetaTemplatePayload {
  messaging_product: 'whatsapp';
  recipient_type?: 'individual';
  to: string;
  type: 'template';
  template: {
    name: string;
    language: { code: string };
    components?: unknown[];
  };
  context?: MetaContext;
}

/** Agent emoji reaction on a message (Inbox-v2). Empty emoji = remove. */
export interface MetaReactionPayload {
  messaging_product: 'whatsapp';
  recipient_type?: 'individual';
  to: string;
  type: 'reaction';
  reaction: { message_id: string; emoji: string };
}

export type MetaSendPayload =
  | MetaTextPayload
  | MetaMediaPayload
  | MetaTemplatePayload
  | MetaReactionPayload;

export interface MetaSendOptions {
  /** Hard limit for the whole call (default: 20 s without any data). */
  timeoutMs?: number;
  /** A one-time code: cut out of Meta's error text before it is logged. */
  redact?: string;
}

export interface MetaSendResponse {
  messaging_product: string;
  contacts?: { input: string; wa_id: string }[];
  messages?: { id: string }[];
}

/**
 * Thin wrapper around Meta WhatsApp Cloud API.
 * Reads per-company encrypted access tokens via the companies table.
 */
@Injectable()
export class MetaClientService {
  private readonly logger = new Logger(MetaClientService.name);
  private readonly graphVersion: string;
  private readonly graphHost = 'graph.facebook.com';

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly sipTrunkAuth: SipTrunkAuthService,
    private readonly wabaSubscription: WabaSubscriptionService,
  ) {
    this.graphVersion = this.config.get<string>('META_GRAPH_VERSION') ?? 'v19.0';
  }

  // ---- Send-path cache ----------------------------------------------------
  // Every agent send used to re-read onboarding, the number rows and the
  // encrypted token (+ decrypt) from MariaDB: 4-6 sequential queries before
  // Meta was even called. These rarely change, so keep them 60 s in-process.
  // Writes in this service / onboarding call invalidateSendCache(); another
  // process (web vs worker) catches up within the TTL.
  private static readonly SEND_CACHE_MS = 60_000;
  private readonly sendCache = new Map<string, { v: unknown; exp: number }>();

  private async cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.sendCache.get(key);
    if (hit && hit.exp > Date.now()) return hit.v as T;
    const v = await load();
    // Never cache a miss: a just-finished onboarding must work at once.
    if (v !== null && v !== undefined && v !== false) {
      this.sendCache.set(key, { v, exp: Date.now() + MetaClientService.SEND_CACHE_MS });
      if (this.sendCache.size > 2000) {
        const now = Date.now();
        for (const [k, e] of this.sendCache) if (e.exp <= now) this.sendCache.delete(k);
      }
    }
    return v;
  }

  /** Drop the cached onboarding / number / token values for a company. */
  invalidateSendCache(companyId: number): void {
    const pre = `${companyId}:`;
    for (const k of this.sendCache.keys()) if (k.startsWith(pre)) this.sendCache.delete(k);
  }

  /**
   * Resolve a company's access token. Stored encrypted in `onboarding_status.metaAccessToken`
   * (so we don't add a new column for v1). Returns null if not configured.
   */
  async getAccessToken(
    companyId: number,
    whatsappNumberId?: number | null,
  ): Promise<string | null> {
    return this.cached(`${companyId}:token:${whatsappNumberId ?? 'primary'}`, () =>
      this.loadAccessToken(companyId, whatsappNumberId),
    );
  }

  private async loadAccessToken(
    companyId: number,
    whatsappNumberId?: number | null,
  ): Promise<string | null> {
    // Multi-Number: prefer the specific/primary whatsapp_numbers token. Falls
    // back to the legacy company onboarding_status JSON during the transition.
    const number = whatsappNumberId
      ? await this.prisma.whatsAppNumber.findFirst({
          where: { id: whatsappNumberId, company_id: companyId },
          select: { access_token_encrypted: true },
        })
      : (
          await this.prisma.whatsAppNumber.findMany({
            where: { company_id: companyId, status: 'active' },
            orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
            select: { access_token_encrypted: true },
            take: 1,
          })
        )[0] ?? null;
    if (number?.access_token_encrypted) {
      try {
        return this.encryption.decrypt(number.access_token_encrypted);
      } catch {
        this.logger.error(
          `Failed to decrypt META token for number ${whatsappNumberId ?? '(primary)'} (company ${companyId})`,
        );
        // fall through to the legacy company token
      }
    }

    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { onboarding_status: true },
    });
    if (!company) return null;

    const onboarding = company.onboarding_status as
      | { metaAccessTokenEncrypted?: string; metaAccessToken?: string }
      | null;
    // Phase 3 canonical key is `metaAccessTokenEncrypted`. Fall back to the
    // Phase 2 `metaAccessToken` key for any pre-migration company rows.
    const enc =
      onboarding?.metaAccessTokenEncrypted ?? onboarding?.metaAccessToken;
    if (!enc) return null;

    try {
      return this.encryption.decrypt(enc);
    } catch {
      this.logger.error(`Failed to decrypt META token for company ${companyId}`);
      return null;
    }
  }

  /**
   * Multi-Number: resolve which number to SEND from. Explicit override →
   * conversation's last-used number → the company's primary number → the
   * legacy companies.phone_number_id (numberId null). Returns null when the
   * company has no number configured at all.
   */
  async resolveSendNumber(
    companyId: number,
    opts: { whatsappNumberId?: number | null; conversationId?: number | null } = {},
  ): Promise<{ phoneNumberId: string; whatsappNumberId: number | null } | null> {
    const pick = (row: { id: number; phone_number_id: string }) => ({
      phoneNumberId: row.phone_number_id,
      whatsappNumberId: row.id,
    });

    const byId = (id: number) =>
      this.cached(`${companyId}:num:${id}`, () =>
        this.prisma.whatsAppNumber.findFirst({
          where: { id, company_id: companyId },
          select: { id: true, phone_number_id: true },
        }),
      );
    if (opts.whatsappNumberId) {
      const row = await byId(opts.whatsappNumberId);
      if (row) return pick(row);
    }
    if (opts.conversationId) {
      const convo = await this.prisma.conversation.findFirst({
        where: { id: opts.conversationId, company_id: companyId },
        select: { last_whatsapp_number_id: true },
      });
      if (convo?.last_whatsapp_number_id) {
        const row = await byId(convo.last_whatsapp_number_id);
        if (row) return pick(row);
      }
    }
    const primary = await this.cached(`${companyId}:primary`, async () =>
      (
        await this.prisma.whatsAppNumber.findMany({
          where: { company_id: companyId, status: 'active' },
          orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
          select: { id: true, phone_number_id: true },
          take: 1,
        })
      )[0] ?? null,
    );
    if (primary) return pick(primary);

    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { phone_number_id: true },
    });
    return company?.phone_number_id
      ? { phoneNumberId: company.phone_number_id, whatsappNumberId: null }
      : null;
  }

  // ── Multi-Number management (Settings → WhatsApp numbers) ────────────────

  private numberPublic(n: {
    id: number;
    label: string | null;
    waba_id: string | null;
    phone_number_id: string;
    display_phone_number: string | null;
    webhook_key: string;
    access_token_encrypted: string | null;
    webhook_app_secret_encrypted: string | null;
    webhook_verify_token: string | null;
    status: string;
    is_primary: boolean;
  }) {
    const origin = (
      this.config.get<string>('APP_URL') ?? 'https://apps.codentra.pk'
    ).replace(/\/+$/, '');
    return {
      id: n.id,
      label: n.label,
      wabaId: n.waba_id,
      phoneNumberId: n.phone_number_id,
      displayPhoneNumber: n.display_phone_number,
      webhookKey: n.webhook_key,
      webhookUrl: `${origin}/webhooks/meta/${n.webhook_key}`,
      verifyToken: n.webhook_verify_token,
      tokenSet: !!n.access_token_encrypted,
      appSecretSet: !!n.webhook_app_secret_encrypted,
      status: n.status,
      isPrimary: n.is_primary,
    };
  }

  async listNumbers(companyId: number) {
    const rows = await this.prisma.whatsAppNumber.findMany({
      where: { company_id: companyId },
      orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
    });
    return rows.map((n) => this.numberPublic(n));
  }

  /** Agent-safe brief list for the inbox "Reply from" selector (no secrets). */
  async listNumbersBrief(companyId: number) {
    const rows = await this.prisma.whatsAppNumber.findMany({
      where: { company_id: companyId, status: 'active' },
      orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        label: true,
        display_phone_number: true,
        phone_number_id: true,
        is_primary: true,
      },
    });
    return rows.map((n) => ({
      id: n.id,
      label: n.label || n.display_phone_number || n.phone_number_id,
      isPrimary: n.is_primary,
    }));
  }

  private async mintNumberWebhookKey(): Promise<string> {
    for (let i = 0; i < 8; i++) {
      const candidate = `wa-${uuidv4().replace(/-/g, '')}`;
      const clash = await this.prisma.whatsAppNumber.findUnique({
        where: { webhook_key: candidate },
        select: { id: true },
      });
      if (!clash) return candidate;
    }
    return `wa-${uuidv4().replace(/-/g, '')}${Date.now()}`;
  }

  async addNumber(
    companyId: number,
    dto: {
      label?: string;
      wabaId?: string;
      phoneNumberId: string;
      accessToken: string;
      appSecret?: string;
    },
  ) {
    this.invalidateSendCache(companyId);
    const phoneNumberId = (dto.phoneNumberId || '').trim();
    if (!phoneNumberId) throw new BadRequestException('A phone number id is required.');
    if (!dto.accessToken || dto.accessToken.trim().length < 8) {
      throw new BadRequestException('A valid access token is required.');
    }
    const clash = await this.prisma.whatsAppNumber.findUnique({
      where: { phone_number_id: phoneNumberId },
      select: { id: true },
    });
    if (clash)
      throw new BadRequestException('That phone number is already connected.');

    const existingCount = await this.prisma.whatsAppNumber.count({
      where: { company_id: companyId },
    });
    // Allowance gate (super-admin controlled): default plan limit is 1, so
    // multi-number is OFF until the super-admin raises the allowance.
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: {
        whatsapp_number_limit_override: true,
        subscription: { select: { whatsapp_number_limit: true } },
      },
    });
    const numberLimit =
      company?.whatsapp_number_limit_override ??
      company?.subscription?.whatsapp_number_limit ??
      1;
    if (existingCount >= numberLimit) {
      throw new ForbiddenException(
        `Your plan allows ${numberLimit} WhatsApp number${numberLimit === 1 ? '' : 's'}. Contact support to add more.`,
      );
    }
    const row = await this.prisma.whatsAppNumber.create({
      data: {
        company_id: companyId,
        label: dto.label?.trim() || null,
        waba_id: dto.wabaId?.trim() || null,
        phone_number_id: phoneNumberId,
        access_token_encrypted: this.encryption.encrypt(dto.accessToken.trim()),
        webhook_key: await this.mintNumberWebhookKey(),
        webhook_app_secret_encrypted: dto.appSecret?.trim()
          ? this.encryption.encrypt(dto.appSecret.trim())
          : null,
        webhook_verify_token: `vt-${uuidv4().replace(/-/g, '')}`,
        onboarding_status: { completed: true },
        is_primary: existingCount === 0,
        status: 'active',
      },
    });
    // Keep the WhatsApp-Calling SIP trunk password in step with the token.
    void this.sipTrunkAuth.syncTrunkAuth(companyId);
    // Meta only delivers webhooks to apps subscribed to the WABA.
    this.wabaSubscription.kick(companyId);
    return this.numberPublic(row);
  }

  async updateNumber(
    companyId: number,
    numberId: number,
    dto: {
      label?: string;
      wabaId?: string;
      accessToken?: string;
      appSecret?: string;
      status?: string;
    },
  ) {
    this.invalidateSendCache(companyId);
    const row = await this.prisma.whatsAppNumber.findFirst({
      where: { id: numberId, company_id: companyId },
    });
    if (!row) throw new Error('Number not found');
    const data: Record<string, unknown> = {};
    if (dto.label !== undefined) data.label = dto.label.trim() || null;
    if (dto.wabaId !== undefined) data.waba_id = dto.wabaId.trim() || null;
    if (dto.accessToken && dto.accessToken.trim().length >= 8)
      data.access_token_encrypted = this.encryption.encrypt(dto.accessToken.trim());
    if (dto.appSecret !== undefined)
      data.webhook_app_secret_encrypted = dto.appSecret.trim()
        ? this.encryption.encrypt(dto.appSecret.trim())
        : null;
    if (dto.status && ['active', 'disabled'].includes(dto.status))
      data.status = dto.status;
    const updated = await this.prisma.whatsAppNumber.update({
      where: { id: row.id },
      data,
    });
    // If the Meta access token changed, re-sync the WhatsApp-Calling SIP trunk
    // password so a rotated token takes effect without any Asterisk edit.
    if (data.access_token_encrypted) {
      void this.sipTrunkAuth.syncTrunkAuth(companyId);
    }
    if (data.access_token_encrypted || data.waba_id) {
      this.wabaSubscription.kick(companyId);
    }
    return this.numberPublic(updated);
  }

  async setDefaultNumber(companyId: number, numberId: number) {
    this.invalidateSendCache(companyId);
    const row = await this.prisma.whatsAppNumber.findFirst({
      where: { id: numberId, company_id: companyId },
      select: { id: true },
    });
    if (!row) throw new Error('Number not found');
    await this.prisma.$transaction([
      this.prisma.whatsAppNumber.updateMany({
        where: { company_id: companyId, is_primary: true },
        data: { is_primary: false },
      }),
      this.prisma.whatsAppNumber.update({
        where: { id: row.id },
        data: { is_primary: true },
      }),
    ]);
    return { message: 'Default number updated' };
  }

  async removeNumber(companyId: number, numberId: number) {
    this.invalidateSendCache(companyId);
    const row = await this.prisma.whatsAppNumber.findFirst({
      where: { id: numberId, company_id: companyId },
      select: { id: true, is_primary: true },
    });
    if (!row) throw new Error('Number not found');
    await this.prisma.whatsAppNumber.delete({ where: { id: row.id } });
    if (row.is_primary) {
      const next = await this.prisma.whatsAppNumber.findFirst({
        where: { company_id: companyId },
        orderBy: { id: 'asc' },
        select: { id: true },
      });
      if (next)
        await this.prisma.whatsAppNumber.update({
          where: { id: next.id },
          data: { is_primary: true },
        });
    }
    return { message: 'Number removed' };
  }

  /**
   * Throws 412 if the company has not completed the Cloud API onboarding
   * wizard. Call this at the start of inbox/broadcast/template-sync Meta
   * operations — NOT from the onboarding step-5 test message (that runs
   * before `completed` is stamped true).
   */
  async assertOnboarded(companyId: number): Promise<void> {
    const done = await this.cached(`${companyId}:onboarded`, async () => {
      const company = await this.prisma.company.findUnique({
        where: { id: companyId },
        select: { onboarding_status: true },
      });
      return ((company?.onboarding_status ?? {}) as { completed?: boolean }).completed === true;
    });
    if (!done) {
      throw new PreconditionFailedException(
        'WhatsApp Cloud API onboarding is not complete for this company. ' +
          'Finish the onboarding wizard before sending messages.',
      );
    }
  }

  /**
   * The tenant's WhatsApp DISPLAY phone number (human "+92 …" form) for the
   * connected `phone_number_id`, fetched from Meta Graph. Returns null when the
   * company isn't onboarded / has no token, or on any error — this is cosmetic
   * (shown in the navbar), so it must never throw.
   */
  async getDisplayPhoneNumber(companyId: number): Promise<string | null> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { phone_number_id: true },
    });
    if (!company?.phone_number_id) return null;
    const token = await this.getAccessToken(companyId);
    if (!token) return null;
    try {
      const res = await this.getJson<{ display_phone_number?: string }>(
        `/${this.graphVersion}/${company.phone_number_id}?fields=display_phone_number`,
        token,
      );
      const num = res?.display_phone_number?.trim();
      return num || null;
    } catch {
      return null;
    }
  }

  async sendMessage(
    companyId: number,
    phoneNumberId: string,
    payload: MetaSendPayload,
    whatsappNumberId?: number | null,
    opts?: MetaSendOptions,
  ): Promise<MetaSendResponse> {
    const token = await this.getAccessToken(companyId, whatsappNumberId);
    if (!token) {
      throw new Error(`Meta access token not configured for company ${companyId}`);
    }
    return this.postJson(
      `/${this.graphVersion}/${phoneNumberId}/messages`,
      payload,
      token,
      opts,
    );
  }

  async sendTemplate(
    companyId: number,
    phoneNumberId: string,
    to: string,
    templateName: string,
    languageCode: string,
    components?: unknown[],
  ): Promise<MetaSendResponse> {
    return this.sendMessage(companyId, phoneNumberId, {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: templateName,
        language: { code: languageCode },
        components,
      },
    });
  }

  /**
   * Pre-upload a media file to Meta and get back a reusable media id.
   * POST /{phone_number_id}/media (multipart/form-data). The returned id is
   * then referenced in a subsequent /messages send. Per-tenant access token
   * + phone number id. On Meta failure, throws with Meta's error.message /
   * error.code extracted (same pattern as the onboarding step-5 fix).
   */
  async uploadMedia(
    companyId: number,
    fileBuffer: Buffer,
    mimeType: string,
    filename: string,
    whatsappNumberId?: number | null,
  ): Promise<{ mediaId: string }> {
    const token = await this.getAccessToken(companyId, whatsappNumberId);
    if (!token) {
      throw new Error(`Meta access token not configured for company ${companyId}`);
    }
    // Multi-Number: upload to the SAME number the message will be sent from
    // (media ids are per phone number). Falls back to the company's legacy
    // phone_number_id when no number row resolves.
    const send = await this.resolveSendNumber(companyId, { whatsappNumberId });
    if (!send) {
      throw new Error(
        `WhatsApp phone number not configured for company ${companyId}`,
      );
    }
    const company = { phone_number_id: send.phoneNumberId };

    const boundary = `----codesapp${uuidv4()}`;
    const head = Buffer.from(
      `--${boundary}\r\n` +
        'Content-Disposition: form-data; name="messaging_product"\r\n\r\n' +
        'whatsapp\r\n' +
        `--${boundary}\r\n` +
        'Content-Disposition: form-data; name="type"\r\n\r\n' +
        `${mimeType}\r\n` +
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="file"; filename="${filename.replace(
          /"/g,
          '',
        )}"\r\n` +
        `Content-Type: ${mimeType}\r\n\r\n`,
      'utf8',
    );
    const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
    const body = Buffer.concat([head, fileBuffer, tail]);

    // Retry the upload on a transient failure (Meta throttle / timeout). This is
    // SAFE to retry — a media upload has no customer-visible side effect (a
    // duplicate just yields an unused media id), unlike the /messages send. This
    // is the same pattern downloadMedia uses and fixes the "/media timed out"
    // send failures.
    const MAX_ATTEMPTS = 3;
    let lastErr: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const res = await this.requestBuffer<{ id?: string }>(
          `/${this.graphVersion}/${company.phone_number_id}/media`,
          token,
          body,
          `multipart/form-data; boundary=${boundary}`,
        );
        if (!res?.id) {
          throw new Error('Meta media upload did not return a media id');
        }
        return { mediaId: res.id };
      } catch (err) {
        lastErr = err;
        if (attempt < MAX_ATTEMPTS) {
          await new Promise((r) => setTimeout(r, 400 * attempt * attempt));
          this.logger.warn(
            `Media upload attempt ${attempt}/${MAX_ATTEMPTS} failed, retrying: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
        }
      }
    }
    throw lastErr instanceof Error
      ? lastErr
      : new Error('Meta media upload failed');
  }

  async getMedia(
    companyId: number,
    mediaId: string,
    whatsappNumberId?: number | null,
  ): Promise<{ url: string; mime_type: string; sha256?: string; file_size?: number }> {
    // Use the RECEIVING number's token: a second number on another WABA/token
    // gets 401 with the primary number's token.
    const token = await this.getAccessToken(companyId, whatsappNumberId);
    if (!token) throw new Error(`Meta access token missing for company ${companyId}`);

    return this.getJson(`/${this.graphVersion}/${mediaId}`, token);
  }

  /**
   * Stream media from Meta's CDN to local disk. Aborts if size exceeds maxBytes.
   * Returns the absolute path written.
   */
  async downloadMedia(
    companyId: number,
    mediaId: string,
    storageRoot: string,
    maxBytes: number,
    whatsappNumberId?: number | null,
  ): Promise<{ path: string; filename: string; mime: string; bytes: number }> {
    // Meta rate-limits/times-out media fetches when a customer sends a burst of
    // messages at once (concurrent worker downloads). A single failure here used
    // to surface as an "(unsupported message)"/"(image)" placeholder in the
    // thread. Retry the WHOLE sequence — the media URL from getMedia is
    // short-lived, so re-fetch it each attempt — before giving up.
    const MAX_ATTEMPTS = 3;
    let lastErr: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        return await this.downloadMediaOnce(
          companyId,
          mediaId,
          storageRoot,
          maxBytes,
          whatsappNumberId,
        );
      } catch (err) {
        lastErr = err;
        if (attempt < MAX_ATTEMPTS) {
          // 300ms, 900ms backoff — short enough to stay within the job lease,
          // long enough to clear a transient Meta throttle.
          await new Promise((r) => setTimeout(r, 300 * attempt * attempt));
          this.logger.warn(
            `Media ${mediaId} download attempt ${attempt}/${MAX_ATTEMPTS} failed, retrying: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
        }
      }
    }
    throw lastErr instanceof Error
      ? lastErr
      : new Error(`Media ${mediaId} download failed`);
  }

  private async downloadMediaOnce(
    companyId: number,
    mediaId: string,
    storageRoot: string,
    maxBytes: number,
    whatsappNumberId?: number | null,
  ): Promise<{ path: string; filename: string; mime: string; bytes: number }> {
    const meta = await this.getMedia(companyId, mediaId, whatsappNumberId);
    const token = await this.getAccessToken(companyId, whatsappNumberId);
    if (!token) throw new Error(`Meta access token missing for company ${companyId}`);

    const now = new Date();
    const dir = path.join(
      storageRoot,
      String(companyId),
      String(now.getFullYear()),
      String(now.getMonth() + 1).padStart(2, '0'),
    );
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const ext = this.extFromMime(meta.mime_type);
    const filename = `${uuidv4()}.${ext}`;
    const fullPath = path.join(dir, filename);

    const bytes = await this.streamUrlToFile(meta.url, fullPath, token, maxBytes);
    return { path: fullPath, filename, mime: meta.mime_type, bytes };
  }

  private extFromMime(mime: string): string {
    const map: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/gif': 'gif',
      'image/webp': 'webp',
      'audio/ogg': 'ogg',
      'audio/mpeg': 'mp3',
      'audio/opus': 'opus',
      'audio/amr': 'amr',
      'video/mp4': 'mp4',
      'video/3gpp': '3gp',
      'application/pdf': 'pdf',
      'text/plain': 'txt',
      'text/csv': 'csv',
      'audio/mp4': 'm4a',
      'audio/aac': 'aac',
      'audio/x-m4a': 'm4a',
      'video/quicktime': 'mov',
      'application/zip': 'zip',
      'application/msword': 'doc',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
      'application/vnd.ms-excel': 'xls',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
      'application/vnd.ms-powerpoint': 'ppt',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
    };
    // Meta may send "audio/ogg; codecs=opus" — match on the bare type.
    return map[mime] ?? map[(mime || '').split(';')[0].trim().toLowerCase()] ?? 'bin';
  }

  private postJson<T>(p: string, body: unknown, token: string, opts?: MetaSendOptions): Promise<T> {
    return this.request<T>('POST', p, token, JSON.stringify(body), {
      'content-type': 'application/json',
    }, opts);
  }

  private getJson<T>(p: string, token: string): Promise<T> {
    return this.request<T>('GET', p, token);
  }

  private request<T>(
    method: 'GET' | 'POST',
    p: string,
    token: string,
    body?: string,
    extraHeaders: Record<string, string> = {},
    opts?: MetaSendOptions,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const req = https.request(
        {
          agent: META_AGENT,
          host: this.graphHost,
          method,
          ...(opts?.timeoutMs ? { signal: AbortSignal.timeout(opts.timeoutMs) } : {}),
          path: p,
          headers: {
            authorization: `Bearer ${token}`,
            ...extraHeaders,
          },
          timeout: REQUEST_TIMEOUT_MS,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            const full = Buffer.concat(chunks).toString('utf8');
            const ok = !!res.statusCode && res.statusCode >= 200 && res.statusCode < 300;
            const raw = !ok && opts?.redact ? full.split(opts.redact).join('******') : full;
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
              try {
                resolve(JSON.parse(raw) as T);
              } catch (err) {
                reject(
                  new Error(
                    `Meta API parse error: ${err instanceof Error ? err.message : String(err)}`,
                  ),
                );
              }
            } else {
              this.logger.warn(
                `Meta API ${method} ${p} → ${res.statusCode} ${raw.slice(0, 500)}`,
              );
              reject(parseMetaError(raw, res.statusCode, `Meta API ${method} ${p} failed`));
            }
          });
        },
      );

      req.on('timeout', () => {
        req.destroy(new Error(`Meta API ${method} ${p} timed out`));
      });

      req.on('error', (err) => reject(err));

      if (body) req.write(body);
      req.end();
    });
  }

  /**
   * POST a raw Buffer body (used for multipart media upload). On a non-2xx
   * response, parses Meta's `{ error: { message, code } }` and throws with
   * that message so callers can surface the real reason (e.g. unsupported
   * media type, token scope) instead of a blank 500.
   */
  private requestBuffer<T>(
    p: string,
    token: string,
    body: Buffer,
    contentType: string,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const req = https.request(
        {
          agent: META_AGENT,
          host: this.graphHost,
          method: 'POST',
          path: p,
          headers: {
            authorization: `Bearer ${token}`,
            'content-type': contentType,
            'content-length': body.length,
          },
          timeout: REQUEST_TIMEOUT_MS,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
              try {
                resolve(JSON.parse(raw) as T);
              } catch (err) {
                reject(
                  new Error(
                    `Meta API parse error: ${
                      err instanceof Error ? err.message : String(err)
                    }`,
                  ),
                );
              }
            } else {
              this.logger.warn(
                `Meta API POST ${p} → ${res.statusCode} ${raw.slice(0, 500)}`,
              );
              reject(this.extractMetaError(raw, res.statusCode, p));
            }
          });
        },
      );

      req.on('timeout', () => {
        req.destroy(new Error(`Meta API POST ${p} timed out`));
      });
      req.on('error', (err) => reject(err));
      req.write(body);
      req.end();
    });
  }

  private extractMetaError(
    raw: string,
    status: number | undefined,
    p: string,
  ): Error {
    return parseMetaError(raw, status, `Meta API POST ${p} failed`);
  }

  private streamUrlToFile(
    url: string,
    destPath: string,
    token: string,
    maxBytes: number,
  ): Promise<number> {
    return new Promise((resolve, reject) => {
      const u = new URL(url);
      const req = https.get(
        {
          agent: META_AGENT,
          host: u.host,
          path: `${u.pathname}${u.search}`,
          headers: { authorization: `Bearer ${token}` },
          timeout: REQUEST_TIMEOUT_MS,
        },
        (res) => {
          if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
            res.resume();
            reject(new Error(`Media download failed: HTTP ${res.statusCode}`));
            return;
          }

          let written = 0;
          let aborted = false;
          const out = fs.createWriteStream(destPath);
          // A full disk / permission error on the file must reject, not crash
          // the process with an unhandled 'error' event.
          out.on('error', (err) => {
            if (aborted) return;
            aborted = true;
            res.destroy();
            fs.unlink(destPath, () => undefined);
            reject(err);
          });

          res.on('data', (chunk: Buffer) => {
            if (aborted) return;
            written += chunk.length;
            if (written > maxBytes) {
              aborted = true;
              res.destroy();
              out.destroy();
              fs.unlink(destPath, () => {
                // ignore unlink errors
              });
              reject(
                new Error(
                  `Media exceeded max size ${maxBytes} bytes (got ${written})`,
                ),
              );
              return;
            }
            // Backpressure: pause the download while the disk catches up.
            if (!out.write(chunk)) {
              res.pause();
              out.once('drain', () => res.resume());
            }
          });

          res.on('end', () => {
            if (aborted) return;
            out.end(() => resolve(written));
          });
          res.on('error', (err) => {
            if (!aborted) {
              aborted = true;
              out.destroy();
              fs.unlink(destPath, () => {
                // ignore unlink errors
              });
              reject(err);
            }
          });
        },
      );

      req.on('timeout', () => req.destroy(new Error('Media download timed out')));
      req.on('error', reject);
    });
  }
}
