import {
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  Post,
  Query,
  RawBodyRequest,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { Request, Response } from 'express';
import { JobQueueService } from '../../common/services/job-queue.service';
import { EncryptionService } from '../../common/services/encryption.service';
import { PrismaService } from '../../prisma/prisma.service';
import { socialSerialKey } from './meta-social/parse';

@Controller('webhooks/meta')
export class MetaWebhookController {
  private readonly logger = new Logger(MetaWebhookController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly jobQueue: JobQueueService,
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
  ) {}

  /**
   * Resolve the verify token + app secret for this delivery. With a per-tenant
   * key (Option B) we use that company's own stored secrets; otherwise (and as
   * a fallback when a column is null) we use the platform META_* env values
   * (Option A / Tech-Provider / single-tenant).
   */
  private async resolveSecrets(
    key?: string,
  ): Promise<{ verifyToken?: string; appSecret?: string; companyId?: number | null }> {
    const envVerify = this.config.get<string>('META_VERIFY_TOKEN');
    const envSecret = this.config.get<string>('META_APP_SECRET');
    if (!key) return { verifyToken: envVerify, appSecret: envSecret, companyId: null };

    // Multi-Number: a number's own webhook_key routes to that number's verify
    // token + app secret. Fall back to the legacy per-company key during the
    // transition / for companies not yet backfilled.
    const num = await this.prisma.whatsAppNumber.findUnique({
      where: { webhook_key: key },
      select: {
        company_id: true,
        webhook_verify_token: true,
        webhook_app_secret_encrypted: true,
      },
    });
    const source =
      num ??
      (await this.prisma.company.findFirst({
        where: { webhook_key: key },
        select: {
          id: true,
          webhook_verify_token: true,
          webhook_app_secret_encrypted: true,
        },
      }));
    if (!source) return {}; // unknown key → no secrets → reject

    let appSecret = envSecret;
    if (source.webhook_app_secret_encrypted) {
      try {
        appSecret = this.encryption.decrypt(source.webhook_app_secret_encrypted);
      } catch {
        appSecret = undefined;
      }
    }
    return {
      verifyToken: source.webhook_verify_token || envVerify,
      appSecret,
      // The tenant this key belongs to: Page/Instagram events are only
      // accepted for that tenant's own connected Pages.
      companyId: 'company_id' in source ? source.company_id : source.id,
    };
  }

  private handleVerify(
    expected: string | undefined,
    mode: string,
    token: string,
    challenge: string,
    res: Response,
  ): void {
    if (mode === 'subscribe' && token && expected && token === expected) {
      res.status(HttpStatus.OK).type('text/plain').send(challenge ?? '');
      return;
    }
    this.logger.warn(`Meta verify failed (mode=${mode})`);
    res.status(HttpStatus.FORBIDDEN).type('text/plain').send('forbidden');
  }

  private async handleReceive(
    appSecret: string | undefined,
    keyCompanyId: number | null | undefined,
    req: RawBodyRequest<Request>,
    signature: string | undefined,
    res: Response,
  ): Promise<void> {
    const rawBody = req.rawBody;
    if (!appSecret) {
      this.logger.error('No app secret resolved — rejecting webhook');
      res.status(HttpStatus.UNAUTHORIZED).json({ ok: false });
      return;
    }
    if (!rawBody || !signature) {
      res.status(HttpStatus.UNAUTHORIZED).json({ ok: false });
      return;
    }
    if (!this.verifySignature(signature, rawBody, appSecret)) {
      this.logger.warn('Meta webhook HMAC verification failed');
      res.status(HttpStatus.UNAUTHORIZED).json({ ok: false });
      return;
    }
    try {
      // Per-conversation serialization: when this webhook concerns exactly ONE
      // participant (the common single-message case), key the job so the queue
      // single-flights it behind any earlier in-flight job for the same chat.
      const objectName = (req.body as { object?: string } | undefined)?.object;
      const isSocial = objectName === 'page' || objectName === 'instagram';
      // Delivery/read receipts only: their own lane, so ticks never wait behind
      // an inbound media download / bot run for the same chat. Status handling
      // is idempotent and only moves a message forward, so no serial key.
      const statusOnly = !isSocial && this.isStatusOnly(req.body);
      const serialKey = isSocial
        ? socialSerialKey(req.body)
        : statusOnly
          ? undefined
          : this.deriveSerialKey(req.body);
      await this.jobQueue.enqueue(
        statusOnly ? 'message-status' : 'message',
        { rawPayload: req.body, keyCompanyId: keyCompanyId ?? null },
        serialKey ? { serialKey } : undefined,
      );
    } catch (err) {
      // Not saved → answer 500 so Meta retries the delivery (it retries for
      // days). Answering 200 first used to lose the message for good on a DB blip.
      this.logger.error(
        `Failed to enqueue message job: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ ok: false });
      return;
    }
    res.status(HttpStatus.OK).json({ ok: true });
  }

  /** True when the payload carries statuses and no messages (receipts only). */
  private isStatusOnly(body: unknown): boolean {
    try {
      let statuses = 0;
      const entries = (body as { entry?: unknown[] })?.entry ?? [];
      for (const entry of entries) {
        for (const change of (entry as { changes?: unknown[] })?.changes ?? []) {
          const value = (change as { value?: Record<string, unknown> })?.value;
          if (!value) continue;
          if (((value.messages as unknown[]) ?? []).length) return false;
          statuses += ((value.statuses as unknown[]) ?? []).length;
        }
      }
      return statuses > 0;
    } catch {
      return false;
    }
  }

  /**
   * Returns `conv:{wa_id}` when the webhook payload concerns a single WhatsApp
   * participant (keyed on the customer, not the receiving number, so the same
   * customer writing to two of the tenant's numbers is still serialized) (across messages + statuses), else
   * undefined (→ no serialization, legacy parallel processing).
   */
  private deriveSerialKey(body: unknown): string | undefined {
    try {
      const participants = new Set<string>();
      const entries =
        (body as { entry?: unknown[] })?.entry ?? ([] as unknown[]);
      for (const entry of entries) {
        const changes =
          (entry as { changes?: unknown[] })?.changes ?? ([] as unknown[]);
        for (const change of changes) {
          const value = (change as { value?: Record<string, unknown> })?.value;
          if (!value) continue;
          const messages = (value.messages as { from?: string }[]) ?? [];
          for (const m of messages) {
            if (m?.from) participants.add(m.from);
          }
          const statuses =
            (value.statuses as { recipient_id?: string }[]) ?? [];
          for (const s of statuses) {
            if (s?.recipient_id) participants.add(s.recipient_id);
          }
        }
      }
      if (participants.size === 1) {
        return `conv:${participants.values().next().value}`;
      }
    } catch {
      // Defensive: any shape surprise → fall back to no serialization.
    }
    return undefined;
  }

  // ---- Platform / single-tenant routes (env secrets) ----------------------

  @Get()
  async verify(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
    @Res() res: Response,
  ): Promise<void> {
    const { verifyToken } = await this.resolveSecrets();
    this.handleVerify(verifyToken, mode, token, challenge, res);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const { appSecret } = await this.resolveSecrets();
    await this.handleReceive(appSecret, null, req, signature, res);
  }

  // ---- Per-tenant routes (Option B): /webhooks/meta/<webhook_key> ---------

  @Get(':key')
  async verifyByKey(
    @Param('key') key: string,
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
    @Res() res: Response,
  ): Promise<void> {
    const { verifyToken } = await this.resolveSecrets(key);
    this.handleVerify(verifyToken, mode, token, challenge, res);
  }

  @Post(':key')
  @HttpCode(HttpStatus.OK)
  async receiveByKey(
    @Param('key') key: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const { appSecret, companyId } = await this.resolveSecrets(key);
    await this.handleReceive(appSecret, companyId, req, signature, res);
  }

  /**
   * Verify X-Hub-Signature-256 against HMAC-SHA256(rawBody, appSecret).
   */
  verifySignature(
    signatureHeader: string,
    rawBody: Buffer,
    appSecret: string,
  ): boolean {
    const expected = crypto
      .createHmac('sha256', appSecret)
      .update(rawBody)
      .digest('hex');

    const provided = signatureHeader.startsWith('sha256=')
      ? signatureHeader.slice('sha256='.length)
      : signatureHeader;

    if (provided.length !== expected.length) return false;
    try {
      return crypto.timingSafeEqual(
        Buffer.from(provided, 'hex'),
        Buffer.from(expected, 'hex'),
      );
    } catch {
      return false;
    }
  }
}
