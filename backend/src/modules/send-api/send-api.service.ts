import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiKey, Prisma, Template } from '@prisma/client';
import { randomInt } from 'crypto';
import { CompanyStatusService } from '../../common/services/company-status.service';
import { EncryptionService } from '../../common/services/encryption.service';
import { FeatureService } from '../../common/services/feature.service';
import { SharedStateService } from '../../common/services/shared-state.service';
import { phoneVariants } from '../../common/utils/contact-phone';
import { runsBackground } from '../../common/utils/process-role';
import { countryIsoOf } from '../../common/utils/registry-phone';
import { PrismaService } from '../../prisma/prisma.service';
import { InboxService } from '../inbox/inbox.service';
import { SendMessageType } from '../inbox/dto/send-message.dto';
import { MetaApiError, MetaClientService } from '../inbox/meta-client.service';
import { mapMetaSendError } from '../inbox/meta-send-error';
import { buildHeaderBody, templateNeeds } from '../inbox/template-components';
import { parseCountries } from '../pr/pr-rules';
import { UsageMeteringService } from '../usage-metering/usage-metering.service';
import {
  checkNumber,
  codeComponents,
  CODES_PER_NUMBER,
  CODES_WINDOW_SEC,
  freshTimestamp,
  isCode,
  isSixDigits,
  KEY_PER_MINUTE,
  keyCountries,
  LOG_DAYS,
  maskPhone,
  matchKey,
  MAX_SKEW_SEC,
  META_TIMEOUT_MS,
  MIN_SECRET,
  readVariables,
  redact,
} from './send-api-rules';

export interface SignedRequest {
  rawBody: Buffer | undefined;
  timestamp: string | undefined;
  signature: string | undefined;
}

export interface KeyInput {
  name?: string;
  secret?: string;
  whatsappNumberId?: number | null;
  templateIds?: number[];
  countries?: string[];
  enabled?: boolean;
}

type Body = Record<string, unknown>;
type Sender = { phoneNumberId: string; whatsappNumberId: number | null };
type LiveKey = ApiKey & { secret: string };

const KEYS_TTL_MS = 60_000;
const MAX_KEYS = 20;
const DAY_MS = 86_400_000;

/**
 * Sending API: a tenant's own system (website, app, quiz) sends WhatsApp
 * templates from the number in THAT tenant's workspace. The signature decides
 * whose key it is; the key decides workspace, number and templates. Codes
 * (authentication templates) are never logged or stored and create no chat;
 * every other template goes through InboxService so the team sees it.
 */
@Injectable()
export class SendApiService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SendApiService.name);
  private keys: { rows: LiveKey[]; exp: number } | null = null;
  private readonly lanes = new Map<string, Promise<unknown>>();
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly shared: SharedStateService,
    private readonly feature: FeatureService,
    private readonly companyStatus: CompanyStatusService,
    private readonly meta: MetaClientService,
    private readonly inbox: InboxService,
    private readonly metering: UsageMeteringService,
  ) {}

  onModuleInit() {
    if (!runsBackground()) return;
    this.timers = [setTimeout(() => void this.purge(), 5 * 60_000), setInterval(() => void this.purge(), DAY_MS)];
    this.timers.forEach((t) => t.unref());
  }

  onModuleDestroy() {
    this.timers.forEach((t) => clearTimeout(t));
  }

  private async purge() {
    await this.prisma.apiSend
      .deleteMany({ where: { created_at: { lt: new Date(Date.now() - LOG_DAYS * DAY_MS) } } })
      .catch((e: Error) => this.logger.warn(`send log clean-up failed: ${e.message}`));
  }

  // ── Public endpoints ───────────────────────────────────────────────────────

  /** POST /api/public/otp: the caller gives only a number and 6 digits. */
  async sendOtp(req: SignedRequest, body: Body): Promise<{ sent: true }> {
    const key = await this.authenticate(req);
    const templates = await this.keyTemplates(key);
    if (templates.length !== 1 || templates[0].category !== 'authentication') {
      throw new ServiceUnavailableException('This key must allow exactly one authentication template');
    }
    this.assertApproved(templates[0]);
    if (!isSixDigits(body?.code)) throw new BadRequestException('"code" must be 6 digits');
    const phone = await this.phoneFor(key, body?.to);
    await this.deliverCode(key, templates[0], phone, body.code, false);
    return { sent: true };
  }

  /** POST /api/public/messages: any approved template the key allows. */
  async sendTemplate(req: SignedRequest, body: Body): Promise<{ sent: true; messageId: string | null }> {
    const key = await this.authenticate(req);
    const id = body?.id;
    if (typeof id !== 'string' || !/^[\w-]{1,40}$/.test(id)) {
      throw new BadRequestException('"id" is required: your own unique id for this message (letters, numbers, - or _, up to 40)');
    }
    if (typeof body.template !== 'string' || !body.template) throw new BadRequestException('"template" is required');
    const named = (await this.keyTemplates(key)).filter((t) => t.name === body.template);
    if (!named.length) throw new ForbiddenException('This key may not send that template');
    const lang = body.language;
    const tpl = lang === undefined ? named[0] : named.find((t) => languageOf(t) === lang);
    if (!tpl) throw new ForbiddenException('This key may not send that template in that language');
    if (lang === undefined && named.length > 1) throw new BadRequestException('"language" is required: this template exists in several languages');
    this.assertApproved(tpl);
    const variables = readVariables(body.variables);
    if (!variables) throw new BadRequestException('"variables" must be a list of texts');
    const phone = await this.phoneFor(key, body.to);

    if (tpl.category === 'authentication') {
      if (!isCode(variables['1'])) throw new BadRequestException('"variables" must hold the code (4 to 15 letters or numbers)');
      return { sent: true, messageId: await this.deliverCode(key, tpl, phone, variables['1'], false) };
    }
    const header = readVariables(body.header);
    if (!header) throw new BadRequestException('"header" must be a list of texts');
    const text = (v: unknown) => (typeof v === 'string' && v.length <= 1000 ? v : undefined);
    return {
      sent: true,
      messageId: await this.deliverChat(key, tpl, phone, {
        clientId: `api${key.id}:${id}`,
        variables,
        headerVariables: header,
        headerMediaUrl: text(body.headerMediaUrl),
        urlButtonSuffix: text(body.buttonSuffix),
      }, false),
    };
  }

  /** Signature → key. Order: any key at all, fresh, signed, not repeated, usable. */
  private async authenticate({ rawBody, timestamp, signature }: SignedRequest): Promise<LiveKey> {
    const keys = await this.liveKeys();
    if (!keys.length) throw new ServiceUnavailableException('The Sending API is not set up');
    if (!timestamp || !freshTimestamp(timestamp)) throw new UnauthorizedException('Stale or missing timestamp');
    const key = rawBody ? matchKey(keys, timestamp, rawBody, signature) : null;
    if (!key) throw new UnauthorizedException('Bad signature');
    const hex = String(signature).replace(/^sha256=/, '').toLowerCase();
    // Longer than a signature can stay fresh, so a captured request never works twice.
    if (!(await this.shared.setIfAbsent(`sendapi:sig:${hex}`, MAX_SKEW_SEC * 2 + 60))) {
      throw new UnauthorizedException('This request was already used');
    }
    await this.assertUsable(key);
    return key;
  }

  private async assertUsable(key: ApiKey) {
    if (!key.enabled) throw new ServiceUnavailableException('This key is switched off');
    if (!(await this.companyStatus.isActive(key.company_id)) || !(await this.feature.enabled(key.company_id, 'send_api'))) {
      throw new ServiceUnavailableException('The Sending API is not enabled for this workspace');
    }
    const minute = Math.floor(Date.now() / 60_000);
    if ((await this.shared.increment(`sendapi:min:${key.id}:${minute}`, 90)) > KEY_PER_MINUTE) {
      throw tooMany('Too many messages in one minute for this key');
    }
  }

  private assertApproved(t: Template) {
    if (t.status !== 'approved') throw new ServiceUnavailableException(`Template ${t.name} is ${t.status} on WhatsApp`);
  }

  private async phoneFor(key: ApiKey, to: unknown): Promise<string> {
    const c = await this.prisma.company.findUnique({ where: { id: key.company_id }, select: { default_country_code: true } });
    const check = checkNumber(to, keyCountries(key.countries, countryIsoOf(c?.default_country_code)));
    if (!check.ok) throw new BadRequestException(check.message);
    return check.phone;
  }

  private async keyTemplates(key: ApiKey): Promise<Template[]> {
    const ids = idList(key.template_ids);
    if (!ids.length) return [];
    return this.prisma.template.findMany({
      where: { company_id: key.company_id, id: { in: ids }, deleted_at: null },
      orderBy: { id: 'asc' },
    });
  }

  /** The key's own number. A removed number never falls back to another one. */
  private async senderFor(key: ApiKey): Promise<Sender> {
    if (key.whatsapp_number_id) {
      const n = await this.prisma.whatsAppNumber.findFirst({
        where: { id: key.whatsapp_number_id, company_id: key.company_id, status: 'active' },
        select: { id: true, phone_number_id: true },
      });
      if (!n) throw new ServiceUnavailableException('The number of this key is no longer connected');
      return { phoneNumberId: n.phone_number_id, whatsappNumberId: n.id };
    }
    const from = await this.meta.resolveSendNumber(key.company_id);
    if (!from) throw new ServiceUnavailableException('No WhatsApp number is connected');
    return from;
  }

  // ── Delivery ───────────────────────────────────────────────────────────────

  private async deliverCode(key: ApiKey, tpl: Template, phone: string, code: string, test: boolean): Promise<string> {
    const from = await this.senderFor(key);
    await this.takeCodeSlot(key.company_id, phone);
    try {
      const res = await this.meta.sendMessage(
        key.company_id,
        from.phoneNumberId,
        {
          messaging_product: 'whatsapp',
          to: phone,
          type: 'template',
          template: { name: tpl.name, language: { code: languageOf(tpl) }, components: codeComponents(code) },
        },
        from.whatsappNumberId,
        { timeoutMs: META_TIMEOUT_MS, redact: code },
      );
      const wamid = res.messages?.[0]?.id;
      if (!wamid) throw new Error('Meta returned no message id');
      await this.log(key, tpl, phone, { wamid, test });
      void this.metering.incrementMessages(key.company_id).catch(() => undefined);
      return wamid;
    } catch (err) {
      const e = err as Error;
      const mapped = mapMetaSendError(err instanceof MetaApiError ? err.code : undefined, redact(e?.message ?? String(err), code));
      if (mapped.kind === 'token') this.meta.invalidateSendCache(key.company_id);
      this.logger.warn(`code not sent (key ${key.id}): ${mapped.message}`);
      await this.log(key, tpl, phone, { error: mapped.message, test });
      throw new BadGatewayException({ message: 'WhatsApp did not accept the message', code: mapped.code });
    }
  }

  /** At most 5 codes per number in ANY 15 minutes: five slots, each 15 min long. */
  private async takeCodeSlot(companyId: number, phone: string) {
    for (let i = 0; i < CODES_PER_NUMBER; i++) {
      if (await this.shared.setIfAbsent(`sendapi:code:${companyId}:${phone}:${i}`, CODES_WINDOW_SEC)) return;
    }
    throw tooMany('Too many codes for this number. Try again in 15 minutes');
  }

  private deliverChat(
    key: ApiKey,
    tpl: Template,
    phone: string,
    dto: { clientId?: string; variables: Record<string, string>; headerVariables?: Record<string, string>; headerMediaUrl?: string; urlButtonSuffix?: string },
    test: boolean,
  ): Promise<string | null> {
    // One at a time per customer: no twin contacts, and a repeated id finds the first send.
    return this.inLane(`${key.company_id}:${phone}`, async () => {
      const from = await this.senderFor(key);
      if (dto.clientId) {
        const done = await this.prisma.message.findFirst({
          where: { company_id: key.company_id, client_id: dto.clientId, status: { not: 'failed' } },
          select: { meta_message_id: true },
        });
        if (done) return done.meta_message_id;
      }
      const missing = needsText(tpl, dto);
      if (missing) throw new BadRequestException(missing);
      const conversationId = await this.chatFor(key.company_id, phone, from.whatsappNumberId);
      try {
        const m = await this.inbox.sendMessage(
          key.company_id,
          conversationId,
          { type: SendMessageType.template, templateId: tpl.id, ...dto },
          undefined,
          { sender: from, timeoutMs: META_TIMEOUT_MS },
        );
        await this.log(key, tpl, phone, { wamid: m.meta_message_id, test });
        return m.meta_message_id;
      } catch (err) {
        const res = err instanceof HttpException ? err.getResponse() : null;
        const code = res && typeof res === 'object' ? (res as { code?: string }).code : undefined;
        // Blocked, opted out, missing values: our own answer (4xx) stands.
        if (err instanceof HttpException && (!code || code === 'OPTED_OUT')) throw err;
        const message = err instanceof HttpException ? err.message : 'WhatsApp did not accept the message';
        if (!(err instanceof HttpException)) this.logger.error(`send failed (key ${key.id}): ${(err as Error)?.message}`);
        await this.log(key, tpl, phone, { error: message, test });
        throw new BadGatewayException({ message, code: code ?? 'META_ERROR' });
      }
    });
  }

  private async chatFor(companyId: number, phone: string, numberId: number | null): Promise<number> {
    const where = { company_id: companyId, phone: { in: phoneVariants('+' + phone) } };
    let contact = await this.prisma.contact.findFirst({
      where: { ...where, deleted_at: null },
      orderBy: [{ last_message_at: 'desc' }, { id: 'asc' }],
      select: { id: true },
    });
    if (!contact) {
      const deleted = await this.prisma.contact.findFirst({ where, orderBy: { id: 'desc' }, select: { id: true } });
      if (deleted) {
        contact = await this.prisma.contact.update({ where: { id: deleted.id }, data: { deleted_at: null }, select: { id: true } });
      } else {
        contact = await this.prisma.contact.create({ data: { company_id: companyId, name: phone, phone }, select: { id: true } });
        await this.metering.incrementContacts(companyId).catch(() => undefined);
      }
    }
    const chat =
      (await this.prisma.conversation.findFirst({
        where: { company_id: companyId, contact_id: contact.id, channel: 'whatsapp', deleted_at: null },
        orderBy: [{ last_message_at: 'desc' }, { id: 'desc' }],
        select: { id: true },
      })) ??
      (await this.prisma.conversation.create({
        data: { company_id: companyId, contact_id: contact.id, status: 'open', last_whatsapp_number_id: numberId },
        select: { id: true },
      }));
    return chat.id;
  }

  private async inLane<T>(lane: string, run: () => Promise<T>): Promise<T> {
    const prev = this.lanes.get(lane) ?? Promise.resolve();
    const mine = prev.then(run, run);
    const settled = mine.catch(() => undefined);
    this.lanes.set(lane, settled);
    try {
      return await mine;
    } finally {
      if (this.lanes.get(lane) === settled) this.lanes.delete(lane);
    }
  }

  /** Never fails a send that WhatsApp already accepted. */
  private async log(key: ApiKey, tpl: Template, phone: string, r: { wamid?: string | null; error?: string; test: boolean }) {
    try {
      await this.prisma.apiSend.create({
        data: {
          company_id: key.company_id,
          api_key_id: key.id,
          phone_masked: maskPhone(phone),
          template_name: tpl.name.slice(0, 190),
          is_code: tpl.category === 'authentication',
          is_test: r.test,
          meta_message_id: r.wamid ?? null,
          status: r.error ? 'failed' : 'accepted',
          error: r.error?.slice(0, 300) ?? null,
        },
      });
      await this.prisma.apiKey.updateMany({ where: { id: key.id }, data: { last_used_at: new Date() } });
    } catch (e) {
      this.logger.warn(`send log not written: ${(e as Error).message}`);
    }
  }

  // ── Keys ───────────────────────────────────────────────────────────────────

  /** Every key with its secret, kept 60 s in memory (public calls hit the one web process). */
  private async liveKeys(): Promise<LiveKey[]> {
    if (this.keys && this.keys.exp > Date.now()) return this.keys.rows;
    const rows: LiveKey[] = [];
    for (const k of await this.prisma.apiKey.findMany()) {
      try {
        rows.push({ ...k, secret: this.encryption.decrypt(k.secret_encrypted) });
      } catch {
        this.logger.error(`API key ${k.id}: secret can't be read`);
      }
    }
    this.keys = { rows, exp: Date.now() + KEYS_TTL_MS };
    return rows;
  }

  async overview(companyId: number) {
    const [keys, sends, numbers, company, templates] = await Promise.all([
      this.prisma.apiKey.findMany({ where: { company_id: companyId }, orderBy: { id: 'desc' } }),
      this.prisma.apiSend.findMany({ where: { company_id: companyId }, orderBy: { id: 'desc' }, take: 50 }),
      this.prisma.whatsAppNumber.findMany({
        where: { company_id: companyId, status: 'active' },
        orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
        select: { id: true, label: true, display_phone_number: true, is_primary: true },
      }),
      this.prisma.company.findUnique({ where: { id: companyId }, select: { default_country_code: true, phone_number_id: true } }),
      this.prisma.template.findMany({
        where: { company_id: companyId, deleted_at: null, status: 'approved' },
        orderBy: { name: 'asc' },
      }),
    ]);
    // Normal templates also have a chat message, which holds the delivery status.
    const ids = sends.filter((s) => !s.is_code && s.meta_message_id).map((s) => s.meta_message_id as string);
    const live = new Map(
      ids.length
        ? (
            await this.prisma.message.findMany({
              where: { company_id: companyId, meta_message_id: { in: ids } },
              select: { meta_message_id: true, status: true, error_reason: true },
            })
          ).map((m) => [m.meta_message_id, m] as const)
        : [],
    );
    return {
      country: countryIsoOf(company?.default_country_code),
      connected: numbers.length > 0 || !!company?.phone_number_id,
      keys: keys.map((k) => this.keyView(k)),
      numbers: numbers.map((n) => ({ id: n.id, label: n.label, phone: n.display_phone_number, primary: n.is_primary })),
      templates: templates.map((t) => ({
        id: t.id,
        name: t.name,
        language: languageOf(t),
        isCode: t.category === 'authentication',
        variables: t.category === 'authentication' ? 1 : templateNeeds(t.content).bodyCount,
      })),
      sends: sends.map((s) => {
        const m = s.meta_message_id ? live.get(s.meta_message_id) : undefined;
        return {
          id: s.id,
          keyId: s.api_key_id,
          phone: s.phone_masked,
          template: s.template_name,
          test: s.is_test,
          status: m?.status ?? s.status,
          error: m?.error_reason ?? s.error,
          at: s.created_at,
        };
      }),
    };
  }

  private keyView(k: ApiKey) {
    return {
      id: k.id,
      name: k.name,
      whatsappNumberId: k.whatsapp_number_id,
      templateIds: idList(k.template_ids),
      countries: parseCountries(k.countries),
      enabled: k.enabled,
      lastUsedAt: k.last_used_at,
      createdAt: k.created_at,
    };
  }

  async createKey(companyId: number, userId: number, input: KeyInput) {
    if (!input.name || !input.secret || !input.templateIds) throw new BadRequestException('Name, secret and templates are required');
    if ((await this.prisma.apiKey.count({ where: { company_id: companyId } })) >= MAX_KEYS) {
      throw new BadRequestException(`A workspace can have up to ${MAX_KEYS} keys`);
    }
    const data = await this.keyData(companyId, input);
    const row = await this.prisma.apiKey.create({
      data: { ...data, company_id: companyId, created_by_user_id: userId } as Prisma.ApiKeyUncheckedCreateInput,
    });
    return this.saved(companyId, userId, 'api_key.created', row);
  }

  async updateKey(companyId: number, userId: number, id: number, input: KeyInput) {
    await this.requireKey(companyId, id);
    const data = await this.keyData(companyId, input, id);
    const row = await this.prisma.apiKey.update({ where: { id }, data });
    return this.saved(companyId, userId, 'api_key.updated', row, { fields: Object.keys(input) });
  }

  async deleteKey(companyId: number, userId: number, id: number) {
    const row = await this.requireKey(companyId, id);
    await this.prisma.apiKey.deleteMany({ where: { id, company_id: companyId } });
    return this.saved(companyId, userId, 'api_key.deleted', row);
  }

  private async saved(companyId: number, userId: number, action: string, row: ApiKey, extra: Prisma.InputJsonObject = {}) {
    this.keys = null;
    await this.prisma.auditLog
      .create({ data: { company_id: companyId, user_id: userId, action, entity: 'api_key', entity_id: row.id, metadata: { name: row.name, ...extra } } })
      .catch(() => undefined);
    return this.keyView(row);
  }

  private async requireKey(companyId: number, id: number): Promise<ApiKey> {
    const row = await this.prisma.apiKey.findFirst({ where: { id, company_id: companyId } });
    if (!row) throw new NotFoundException('Key not found');
    return row;
  }

  private async keyData(companyId: number, input: KeyInput, keyId?: number) {
    const data: Prisma.ApiKeyUncheckedUpdateInput = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new BadRequestException('Give the key a name');
      data.name = name;
    }
    if (input.secret) {
      if (this.encryption.isUsingPlaceholderKey()) throw new ServiceUnavailableException('Secrets cannot be stored on this server yet');
      if (input.secret.length < MIN_SECRET || /\s/.test(input.secret)) {
        throw new BadRequestException(`The secret needs at least ${MIN_SECRET} characters and no spaces`);
      }
      this.keys = null;
      // The secret is how a request finds its workspace, so no two keys may share one.
      if ((await this.liveKeys()).some((k) => k.secret === input.secret && k.id !== keyId)) {
        throw new BadRequestException('Choose a different secret');
      }
      data.secret_encrypted = this.encryption.encrypt(input.secret);
    }
    if (input.whatsappNumberId !== undefined) {
      if (input.whatsappNumberId !== null) {
        const n = await this.prisma.whatsAppNumber.findFirst({
          where: { id: input.whatsappNumberId, company_id: companyId, status: 'active' },
          select: { id: true },
        });
        if (!n) throw new BadRequestException('That number is not in this workspace');
      }
      data.whatsapp_number_id = input.whatsappNumberId;
    }
    if (input.templateIds !== undefined) {
      const ids = [...new Set(input.templateIds)];
      const found = await this.prisma.template.count({ where: { company_id: companyId, id: { in: ids }, deleted_at: null } });
      if (!ids.length || found !== ids.length) throw new BadRequestException('Pick at least one template of this workspace');
      data.template_ids = ids;
    }
    if (input.countries !== undefined) {
      const list = parseCountries(input.countries);
      data.countries = list.length ? list : Prisma.DbNull;
    }
    if (input.enabled !== undefined) data.enabled = input.enabled;
    return data;
  }

  /** Settings → Send a test: same path as a real send, a random code for code templates. */
  async sendTest(companyId: number, id: number, input: { to: string; templateId: number; variables?: string[] }) {
    const key = await this.requireKey(companyId, id);
    await this.assertUsable(key);
    const tpl = (await this.keyTemplates(key)).find((t) => t.id === input.templateId);
    if (!tpl) throw new ForbiddenException('This key may not send that template');
    this.assertApproved(tpl);
    const phone = await this.phoneFor(key, input.to);
    if (tpl.category === 'authentication') {
      await this.deliverCode(key, tpl, phone, String(randomInt(1_000_000)).padStart(6, '0'), true);
    } else {
      await this.deliverChat(key, tpl, phone, { variables: readVariables(input.variables) ?? {} }, true);
    }
    return { sent: true };
  }
}

function idList(raw: unknown): number[] {
  return Array.isArray(raw) ? raw.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
}

function languageOf(t: Pick<Template, 'content'>): string {
  return (t.content as { language?: string } | null)?.language ?? 'en_US';
}

function tooMany(message: string) {
  return new HttpException({ message, code: 'RATE_LIMITED' }, HttpStatus.TOO_MANY_REQUESTS);
}

/** Checked before a contact or chat is made for a request that can't be sent. */
function needsText(
  tpl: Template,
  dto: { variables: Record<string, string>; headerVariables?: Record<string, string>; headerMediaUrl?: string },
): string | null {
  const { missing } = buildHeaderBody(tpl.content, dto);
  return missing.length ? `This template needs: ${missing.join(', ')}` : null;
}
