import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/services/encryption.service';
import { SipTrunkAuthService } from '../../common/services/sip-trunk-auth.service';
import { WabaSubscriptionService } from '../../common/services/waba-subscription.service';
import { CacheService } from '../../common/services/cache.service';
import { MetaClientService } from '../inbox/meta-client.service';
import { MetaSocialService } from '../inbox/meta-social/meta-social.service';

/** Embedded Signup version the browser asks for (v2/v3 retired 2026-10-15). */
export const ES_VERSION = 'v5';
const GRAPH = 'https://graph.facebook.com';

export interface ConnectWhatsappInput {
  code: string;
  wabaId?: string | null;
  phoneNumberId?: string | null;
  businessId?: string | null;
  /** The browser saw FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING / is_on_biz_app. */
  coexistence?: boolean;
}

type Json = Record<string, unknown>;

/**
 * "Connect with Facebook": onboarding through CodesApp's OWN Meta app
 * (Tech Provider). The browser runs Facebook Login with one of two
 * configurations; we swap the returned code for a business token here (the
 * app secret never leaves the server) and wire the account up.
 *
 * Coexists with the old "own Meta app" setup (Option B): those tenants keep
 * their per-company webhook secret; a platform-connected number leaves it
 * empty and its webhooks arrive on the platform route /webhooks/meta, signed
 * with META_APP_SECRET.
 */
@Injectable()
export class MetaConnectService {
  private readonly logger = new Logger(MetaConnectService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly metaClient: MetaClientService,
    private readonly metaSocial: MetaSocialService,
    private readonly sipTrunkAuth: SipTrunkAuthService,
    private readonly wabaSubscription: WabaSubscriptionService,
    private readonly cache: CacheService,
  ) {}

  private env(k: string): string {
    return (this.config.get<string>(k) ?? '').trim();
  }
  private get graphVersion(): string {
    return this.env('META_GRAPH_VERSION') || 'v19.0';
  }

  /** Public values the browser needs (all safe to expose; no secret). */
  async publicConfig(companyId: number) {
    const appId = this.env('META_APP_ID');
    const ready = !!appId && !!this.env('META_APP_SECRET');
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { meta_connect: true } });
    const mc = (c?.meta_connect ?? {}) as Json;
    const wa = (mc.whatsapp ?? null) as Json | null;
    return {
      appId: appId || null,
      sdkVersion: this.env('META_SDK_VERSION') || 'v24.0',
      esVersion: ES_VERSION,
      whatsapp: {
        available: ready && !!this.env('META_WA_CONFIG_ID'),
        configId: this.env('META_WA_CONFIG_ID') || null,
      },
      social: {
        available: ready && !!this.env('META_SOCIAL_CONFIG_ID'),
        configId: this.env('META_SOCIAL_CONFIG_ID') || null,
      },
      connected: {
        whatsapp: wa
          ? {
              at: wa.at ?? null,
              displayPhoneNumber: wa.displayPhoneNumber ?? null,
              verifiedName: wa.verifiedName ?? null,
              coexistence: wa.coexistence === true,
              historyProgress: wa.historyProgress ?? null,
              historyDeclined: wa.historyDeclined === true,
              registerError: wa.registerError ?? null,
            }
          : null,
        social: mc.social ? { at: (mc.social as Json).at ?? null, account: (mc.social as Json).account ?? null } : null,
      },
    };
  }

  // ------------------------------------------------------------------ Graph

  private async graph<T = Json>(
    method: 'GET' | 'POST',
    path: string,
    token: string | null,
    opts: { query?: Record<string, string>; body?: unknown } = {},
  ): Promise<T> {
    const url = new URL(`${GRAPH}/${this.graphVersion}/${path.replace(/^\//, '')}`);
    for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20_000);
    try {
      const res = await fetch(url, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: ctl.signal,
      });
      const text = await res.text();
      let json: Json = {};
      try {
        json = text ? (JSON.parse(text) as Json) : {};
      } catch {
        /* non-JSON */
      }
      if (!res.ok || json.error) {
        const e = (json.error ?? {}) as { message?: string; code?: number; error_user_msg?: string };
        const msg = e.error_user_msg || e.message || `HTTP ${res.status}`;
        throw new Error(`${msg}${e.code ? ` (Meta code ${e.code})` : ''}`);
      }
      return json as T;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Swap the 5-minute code from Facebook Login for a business token. */
  private async exchangeCode(code: string): Promise<string> {
    const appId = this.env('META_APP_ID');
    const secret = this.env('META_APP_SECRET');
    if (!appId || !secret) {
      throw new ServiceUnavailableException('Connect with Facebook is not switched on yet');
    }
    if (!code || code.length < 10) throw new BadRequestException('Facebook did not return a login code — try again');
    try {
      const r = await this.graph<{ access_token?: string }>('GET', 'oauth/access_token', null, {
        query: { client_id: appId, client_secret: secret, code },
      });
      if (!r.access_token) throw new Error('no access token in the reply');
      return r.access_token;
    } catch (err) {
      throw new BadRequestException(
        `Facebook refused the login (${(err as Error).message}). The code is valid for 5 minutes and only once — please connect again.`,
      );
    }
  }

  /** WABA ids the token was granted (fallback when the browser didn't report one). */
  private async grantedWabas(token: string): Promise<string[]> {
    try {
      const appToken = `${this.env('META_APP_ID')}|${this.env('META_APP_SECRET')}`;
      const r = await this.graph<{ data?: { granular_scopes?: Array<{ scope: string; target_ids?: string[] }> } }>(
        'GET',
        'debug_token',
        null,
        { query: { input_token: token, access_token: appToken } },
      );
      const s = (r.data?.granular_scopes ?? []).find((g) => g.scope === 'whatsapp_business_management');
      return s?.target_ids ?? [];
    } catch {
      return [];
    }
  }

  private async audit(companyId: number, userId: number | null, action: string, metadata: Json) {
    await this.prisma.auditLog
      .create({
        data: {
          company_id: companyId,
          user_id: userId,
          action,
          entity: 'meta_connect',
          entity_id: companyId,
          metadata: metadata as Prisma.InputJsonValue,
        },
      })
      .catch(() => undefined);
  }

  private async patchMetaConnect(companyId: number, key: 'whatsapp' | 'social', value: Json) {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { meta_connect: true } });
    const mc = (c?.meta_connect ?? {}) as Json;
    await this.prisma.company.update({
      where: { id: companyId },
      data: { meta_connect: { ...mc, [key]: value } as Prisma.InputJsonValue },
    });
  }

  // --------------------------------------------------------------- WhatsApp

  async connectWhatsapp(companyId: number, userId: number | null, input: ConnectWhatsappInput) {
    if (this.encryption.isUsingPlaceholderKey()) {
      throw new ServiceUnavailableException('Server encryption key is not configured');
    }
    const token = await this.exchangeCode(input.code);

    // 1. Which account + number. The browser normally tells us both.
    let wabaId = (input.wabaId ?? '').trim();
    if (!wabaId) wabaId = (await this.grantedWabas(token))[0] ?? '';
    if (!wabaId) throw new BadRequestException('No WhatsApp Business account was shared — run Connect again and pick one');
    let phoneNumberId = (input.phoneNumberId ?? '').trim();
    if (!phoneNumberId) {
      const list = await this.graph<{ data?: Array<{ id: string }> }>('GET', `${wabaId}/phone_numbers`, token).catch(
        () => ({ data: [] }),
      );
      phoneNumberId = list.data?.[0]?.id ?? '';
    }
    if (!phoneNumberId) {
      throw new BadRequestException('This WhatsApp Business account has no phone number yet — add one and connect again');
    }

    // 2. Not someone else's number.
    const numOwner = await this.prisma.whatsAppNumber.findUnique({
      where: { phone_number_id: phoneNumberId },
      select: { company_id: true },
    });
    const legacyOwner = await this.prisma.company.findFirst({
      where: { phone_number_id: phoneNumberId },
      select: { id: true },
    });
    const owner = numOwner?.company_id ?? legacyOwner?.id ?? null;
    if (owner != null && owner !== companyId) {
      throw new ConflictException('This WhatsApp number is already connected to another CodesApp workspace');
    }

    // 3. Number details (coexistence = also used in the WhatsApp Business app).
    let info: Json = {};
    try {
      info = await this.graph('GET', phoneNumberId, token, {
        query: { fields: 'display_phone_number,verified_name,is_on_biz_app,platform_type,code_verification_status' },
      });
    } catch (err) {
      this.logger.warn(`meta-connect: number info ${phoneNumberId} failed: ${(err as Error).message}`);
    }
    const coexistence = input.coexistence === true || info.is_on_biz_app === true;

    // 4. Our app must be subscribed to the account, else Meta sends nothing.
    try {
      await this.graph('POST', `${wabaId}/subscribed_apps`, token);
    } catch (err) {
      throw new BadRequestException(`Could not link the WhatsApp account to CodesApp: ${(err as Error).message}`);
    }

    // 5. Register the number for the Cloud API — never for a coexistence
    //    number (it is already registered through the Business app).
    let registerError: string | null = null;
    let pinEncrypted: string | null = null;
    if (!coexistence) {
      const pin = String(crypto.randomInt(100000, 1000000));
      try {
        await this.graph('POST', `${phoneNumberId}/register`, token, {
          body: { messaging_product: 'whatsapp', pin },
        });
        pinEncrypted = this.encryption.encrypt(pin);
      } catch (err) {
        const msg = (err as Error).message;
        if (!/already registered/i.test(msg)) {
          registerError = msg.slice(0, 300);
          this.logger.warn(`meta-connect: register ${phoneNumberId} (company ${companyId}) failed: ${msg}`);
        }
      }
    }

    // 6. Store it.
    await this.storeNumber(companyId, { token, wabaId, phoneNumberId, label: (info.verified_name as string) ?? null });

    // 7. Coexistence: ask WhatsApp to send the phone's contacts + chat history.
    //    One-time, and only within 24 h of onboarding.
    const syncRequestIds: Record<string, string | null> = {};
    if (coexistence) {
      for (const syncType of ['smb_app_state_sync', 'history']) {
        try {
          const r = await this.graph<{ request_id?: string }>('POST', `${phoneNumberId}/smb_app_data`, token, {
            body: { messaging_product: 'whatsapp', sync_type: syncType },
          });
          syncRequestIds[syncType] = r.request_id ?? null;
        } catch (err) {
          syncRequestIds[syncType] = null;
          this.logger.warn(`meta-connect: ${syncType} request for ${phoneNumberId} failed: ${(err as Error).message}`);
        }
      }
    }

    const record = {
      at: new Date().toISOString(),
      wabaId,
      phoneNumberId,
      businessId: input.businessId ?? null,
      displayPhoneNumber: (info.display_phone_number as string) ?? null,
      verifiedName: (info.verified_name as string) ?? null,
      coexistence,
      registerError,
      pinEncrypted,
      syncRequestIds: coexistence ? syncRequestIds : null,
      historyProgress: null,
    };
    await this.patchMetaConnect(companyId, 'whatsapp', record);
    await this.audit(companyId, userId, 'meta_connect.whatsapp', {
      wabaId,
      phoneNumberId,
      coexistence,
      registerError,
    });

    this.metaClient.invalidateSendCache(companyId);
    // Navbar number chip caches a miss for 5 min — drop it so the number shows now.
    this.cache.del(`whatsapp-number:${companyId}`);
    void this.sipTrunkAuth.syncTrunkAuth(companyId);
    this.wabaSubscription.kick(companyId);

    return {
      ok: true,
      wabaId,
      phoneNumberId,
      displayPhoneNumber: record.displayPhoneNumber,
      verifiedName: record.verifiedName,
      coexistence,
      registerError,
      historyRequested: coexistence && !!syncRequestIds.history,
    };
  }

  /**
   * First number of the workspace → the classic company columns (what every
   * part of the app already reads). A workspace that already has a different
   * number → an extra WhatsApp number (plan limit applies). The same number
   * again → its token is refreshed (reconnect).
   */
  private async storeNumber(
    companyId: number,
    n: { token: string; wabaId: string; phoneNumberId: string; label: string | null },
  ) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { phone_number_id: true, onboarding_status: true },
    });
    const enc = this.encryption.encrypt(n.token);
    const existingRow = await this.prisma.whatsAppNumber.findUnique({
      where: { phone_number_id: n.phoneNumberId },
      select: { id: true },
    });
    if (existingRow) {
      await this.prisma.whatsAppNumber.update({
        where: { id: existingRow.id },
        data: { access_token_encrypted: enc, waba_id: n.wabaId, status: 'active' },
      });
      return;
    }
    const otherNumbers = await this.prisma.whatsAppNumber.count({ where: { company_id: companyId } });
    const legacyNumber = company?.phone_number_id ?? null;
    if (otherNumbers > 0 || (legacyNumber && legacyNumber !== n.phoneNumberId)) {
      await this.metaClient.addNumber(companyId, {
        label: n.label ?? 'Connected with Facebook',
        wabaId: n.wabaId,
        phoneNumberId: n.phoneNumberId,
        accessToken: n.token,
      });
      return;
    }
    const prev = (company?.onboarding_status ?? {}) as Json;
    await this.prisma.company.update({
      where: { id: companyId },
      data: {
        waba_id: n.wabaId,
        phone_number_id: n.phoneNumberId,
        onboarding_status: {
          ...prev,
          step: 5,
          completed: true,
          metaAppId: this.env('META_APP_ID'),
          metaAccessTokenEncrypted: enc,
          webhookVerifiedAt: new Date().toISOString(),
          testMessageSentAt: (prev.testMessageSentAt as string) ?? null,
          connectedVia: 'facebook',
        } as Prisma.InputJsonValue,
      },
    });
  }

  // ---------------------------------------------------- Facebook + Instagram

  async connectSocial(companyId: number, userId: number | null, code: string) {
    if (this.encryption.isUsingPlaceholderKey()) {
      throw new ServiceUnavailableException('Server encryption key is not configured');
    }
    const token = await this.exchangeCode(code);
    const res = await this.metaSocial.connectViaPlatform(companyId, token);
    await this.audit(companyId, userId, 'meta_connect.social', {
      account: res.account,
      pages: res.available.length,
      missingScopes: res.missingScopes,
    });
    return res;
  }
}
