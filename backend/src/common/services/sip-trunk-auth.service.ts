import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from './encryption.service';
import {
  companyOfAgentEndpoint,
  digitsOnly as digits,
  inboundAuthList,
  outboundAnswer,
  sameNumber,
  trunkIds,
} from '../utils/sip-trunk';

/** One WhatsApp number of a company, with what's needed to talk to Meta. */
export interface CompanyNumber {
  phoneNumberId: string;
  display: string | null;
  token: string | null;
  isPrimary: boolean;
}

export interface NumberSyncResult {
  phoneNumberId: string;
  display: string | null;
  synced: boolean;
  reason?: string;
}

/**
 * Wires a tenant's WhatsApp numbers into the self-hosted Asterisk calling
 * server — MULTI-NUMBER (any tenant, any number of numbers), automatically, no
 * SSH/config edits.
 *
 * WHAT THE TRUNK PASSWORD IS: NOT the Meta access token. It is the per-number
 * SIP credential `calling.sip.servers[].sip_user_password` returned by
 * `GET /<phone_number_id>/settings?include_sip_credentials=true`. The access
 * token is only the Bearer used to FETCH it.
 *
 * Per number (keyed by Meta phone_number_id — see utils/sip-trunk.ts) we upsert
 * PJSIP Realtime rows: inbound auth `wa-in-<id>` (realm asterisk), outbound auth
 * `wa-out-<id>` (realm wa.meta.vc) and outbound endpoint `wa-<id>`
 * (from_user = the number, company_id + callerid = the routing record). Then
 * the shared inbound endpoint `meta` (a realtime row that shadows the static
 * pjsip.conf block) is rewritten so its `auth` list holds every number.
 *
 * The first number (env CALLS_BUSINESS_NUMBER, Sois) also keeps the legacy
 * `meta-auth` / `meta-auth-out` rows in step — the static fallback path.
 *
 * Runs whenever a token is saved (onboarding step 3, add/update number) + the
 * manual `POST /api/calls/sync-trunk-auth`. A number Meta returns no SIP
 * password for (SIP off, bad token) is left untouched. NEVER throws.
 */
@Injectable()
export class SipTrunkAuthService {
  private readonly logger = new Logger(SipTrunkAuthService.name);
  private readonly graphVersion: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly config: ConfigService,
  ) {
    this.graphVersion =
      this.config.get<string>('META_GRAPH_VERSION') ?? 'v19.0';
  }

  private get sipDomain() {
    return this.config.get<string>('SIP_REALM') || 'sip.codentra.pk';
  }

  private get legacyNumber() {
    return digits(this.config.get<string>('CALLS_BUSINESS_NUMBER'));
  }

  /**
   * Sync every WhatsApp number of the company into the calling server.
   * `synced` = at least one number is wired.
   */
  async syncTrunkAuth(companyId: number): Promise<{
    synced: boolean;
    reason?: string;
    numbers: NumberSyncResult[];
  }> {
    const results: NumberSyncResult[] = [];
    try {
      const numbers = await this.listCompanyNumbers(companyId);
      if (!numbers.length) {
        return { synced: false, reason: 'no_number', numbers: results };
      }
      for (const n of numbers) {
        results.push(await this.syncNumber(companyId, n));
      }
      if (results.some((r) => r.synced)) await this.rebuildInbound();
      const synced = results.some((r) => r.synced);
      return {
        synced,
        reason: synced ? undefined : results[0]?.reason,
        numbers: results,
      };
    } catch (e) {
      this.logger.error(`syncTrunkAuth failed: ${(e as Error).message}`);
      return { synced: false, reason: 'error', numbers: results };
    }
  }

  private async syncNumber(
    companyId: number,
    n: CompanyNumber,
  ): Promise<NumberSyncResult> {
    const base = { phoneNumberId: n.phoneNumberId, display: n.display };
    try {
      if (!n.token) return { ...base, synced: false, reason: 'no_token' };

      const settings = await this.fetchSipSettings(n.phoneNumberId, n.token);
      if (!settings?.password) {
        return { ...base, synced: false, reason: 'no_sip_password' };
      }

      let display = n.display;
      if (!digits(display)) {
        display = await this.fetchDisplay(n.phoneNumberId, n.token);
      }
      const numberDigits = digits(display);
      if (!numberDigits) return { ...base, synced: false, reason: 'no_display_number' };

      // Asterisk passes Opus through with SDES-SRTP only — make sure Meta uses
      // SDES for this number (WhatsApp Manager's SIP dialog can't set it; a
      // number set up there has NO protocol field = Meta's DTLS default).
      if (settings.srtp !== 'SDES') {
        await this.setSdes(n.phoneNumberId, n.token);
      }

      const ids = trunkIds(n.phoneNumberId);
      await this.upsertAuth(ids.authIn, 'asterisk', numberDigits, settings.password);
      await this.upsertAuth(ids.authOut, 'wa.meta.vc', numberDigits, settings.password);
      await this.upsertTrunkEndpoint(ids.endpoint, {
        outboundAuth: ids.authOut,
        fromUser: `+${numberDigits}`,
        companyId,
        callerid: `+${numberDigits}`,
      });

      // Legacy first-number rows (static-config fallback path).
      if (this.legacyNumber && sameNumber(numberDigits, this.legacyNumber)) {
        await this.upsertAuth('meta-auth', 'asterisk', this.legacyNumber, settings.password);
        await this.upsertAuth('meta-auth-out', 'wa.meta.vc', this.legacyNumber, settings.password);
      }

      this.logger.log(
        `SIP trunk synced: company ${companyId} number +${numberDigits} (${n.phoneNumberId})`,
      );
      return { ...base, display: `+${numberDigits}`, synced: true };
    } catch (e) {
      this.logger.error(
        `SIP trunk sync failed for ${n.phoneNumberId}: ${(e as Error).message}`,
      );
      return { ...base, synced: false, reason: 'error' };
    }
  }

  /**
   * Rewrite the shared inbound endpoint `meta` (realtime row; shadows the
   * static pjsip.conf block) so its auth list holds every wired number.
   * Settings mirror the static block exactly.
   */
  private async rebuildInbound() {
    const rows = await this.prisma.$queryRawUnsafe<{ id: string }[]>(
      `SELECT id FROM asterisk.ps_auths WHERE id LIKE 'wa-in-%'`,
    );
    const auth = inboundAuthList(rows.map((r) => r.id));
    const legacy = this.legacyNumber;
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO asterisk.ps_endpoints
         (id,transport,aors,auth,outbound_auth,context,disallow,allow,webrtc,
          dtls_auto_generate_cert,media_encryption,media_encryption_optimistic,
          direct_media,ice_support,rtp_symmetric,force_rport,rewrite_contact,
          dtmf_mode,identify_by,from_user,from_domain)
       VALUES ('meta','transport-tls','meta-aor',?,'meta-auth-out','from-whatsapp',
               'all','opus,ulaw','no','no','sdes','yes','no','no','yes','yes','yes',
               'rfc4733','ip,auth_username,username',?,?)
       ON DUPLICATE KEY UPDATE auth=VALUES(auth), from_user=VALUES(from_user),
         from_domain=VALUES(from_domain)`,
      auth,
      legacy ? `+${legacy}` : null,
      this.sipDomain,
    );
  }

  /** Upsert one outbound trunk endpoint (one per WhatsApp number). */
  private async upsertTrunkEndpoint(
    id: string,
    o: { outboundAuth: string; fromUser: string; companyId: number; callerid: string },
  ) {
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO asterisk.ps_endpoints
         (id,transport,aors,auth,outbound_auth,context,disallow,allow,webrtc,
          dtls_auto_generate_cert,media_encryption,media_encryption_optimistic,
          direct_media,ice_support,rtp_symmetric,force_rport,rewrite_contact,
          dtmf_mode,identify_by,from_user,from_domain,callerid,company_id,user_id)
       VALUES (?,'transport-tls','meta-aor',NULL,?,'from-whatsapp','all','opus,ulaw',
               'no','no','sdes','yes','no','no','yes','yes','yes','rfc4733',
               'username',?,?,?,?,NULL)
       ON DUPLICATE KEY UPDATE outbound_auth=VALUES(outbound_auth),
         from_user=VALUES(from_user), from_domain=VALUES(from_domain),
         callerid=VALUES(callerid), company_id=VALUES(company_id)`,
      id,
      o.outboundAuth,
      o.fromUser,
      this.sipDomain,
      o.callerid,
      o.companyId,
    );
  }

  /** Upsert one ps_auths row (realm is REQUIRED — one auth object per realm). */
  private async upsertAuth(id: string, realm: string, username: string, password: string) {
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO asterisk.ps_auths (id,auth_type,realm,username,password)
       VALUES (?, 'userpass', ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         realm=VALUES(realm), username=VALUES(username), password=VALUES(password)`,
      id,
      realm,
      username,
      password,
    );
  }

  // ── Lookups used by routing / readiness ──────────────────────────────────

  /** Wired trunk numbers (`wa-<pnid>` rows), optionally for one company. */
  async wiredNumbers(
    companyId?: number,
  ): Promise<{ endpoint: string; callerid: string; companyId: number }[]> {
    try {
      const rows = await this.prisma.$queryRawUnsafe<
        { id: string; callerid: string | null; company_id: number | null }[]
      >(
        companyId == null
          ? `SELECT id, callerid, company_id FROM asterisk.ps_endpoints WHERE id LIKE 'wa-%' AND id NOT LIKE 'wa-in-%' AND id NOT LIKE 'wa-out-%'`
          : `SELECT id, callerid, company_id FROM asterisk.ps_endpoints WHERE id LIKE 'wa-%' AND id NOT LIKE 'wa-in-%' AND id NOT LIKE 'wa-out-%' AND company_id = ?`,
        ...(companyId == null ? [] : [companyId]),
      );
      return rows
        .filter((r) => r.callerid && r.company_id != null)
        .map((r) => ({
          endpoint: r.id,
          callerid: r.callerid as string,
          companyId: Number(r.company_id),
        }));
    } catch (e) {
      this.logger.warn(`wiredNumbers failed: ${(e as Error).message}`);
      return [];
    }
  }

  /** Company owning a business number on the calling server (null = none). */
  async companyForCallingNumber(businessDigits: string): Promise<number | null> {
    const wired = await this.wiredNumbers();
    return wired.find((w) => sameNumber(w.callerid, businessDigits))?.companyId ?? null;
  }

  /**
   * Dialplan answer for an agent's outbound call: "<endpoint>|+<number>".
   * Static test agents (agent1 / agent-web) and a company with no per-number
   * row yet fall back to the legacy `meta` trunk when the company owns the
   * legacy number. '' = no trunk (dialplan refuses the call).
   */
  async outboundRoute(agentEndpoint: string): Promise<string> {
    try {
      const legacy = this.legacyNumber;
      const legacyAnswer = legacy ? `meta|+${legacy}` : '';
      const companyId = companyOfAgentEndpoint(agentEndpoint);
      if (companyId == null) return legacyAnswer;

      const wired = await this.wiredNumbers(companyId);
      if (wired.length) {
        const numbers = await this.listCompanyNumbers(companyId, false);
        const answer = outboundAnswer(
          wired.map((w) => ({
            endpoint: w.endpoint,
            callerid: w.callerid,
            isPrimary: numbers.some(
              (n) => n.isPrimary && trunkIds(n.phoneNumberId).endpoint === w.endpoint,
            ),
          })),
        );
        if (answer) return answer;
      }
      // Legacy: the company owns the env calling number but isn't re-synced yet.
      if (legacy) {
        const numbers = await this.listCompanyNumbers(companyId, false);
        if (numbers.some((n) => sameNumber(n.display, legacy))) return legacyAnswer;
      }
      return '';
    } catch (e) {
      this.logger.error(`outboundRoute failed: ${(e as Error).message}`);
      return '';
    }
  }

  /** Is any of this company's numbers wired to the calling server? */
  async isCallingCompany(companyId: number, display?: string | null): Promise<boolean> {
    const wired = await this.wiredNumbers(companyId);
    if (wired.length) return true;
    const legacy = this.legacyNumber;
    return !!legacy && sameNumber(display, legacy);
  }

  /**
   * Every active WhatsApp number of the company (primary first) + the legacy
   * company-level number when it isn't one of them. Tokens decrypted only when
   * asked (routing doesn't need them).
   */
  async listCompanyNumbers(companyId: number, withToken = true): Promise<CompanyNumber[]> {
    const rows = await this.prisma.whatsAppNumber.findMany({
      where: { company_id: companyId, status: 'active' },
      orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
      select: {
        display_phone_number: true,
        phone_number_id: true,
        access_token_encrypted: true,
        is_primary: true,
      },
    });
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { onboarding_status: true, phone_number_id: true },
    });
    let legacyToken: string | null = null;
    if (withToken) {
      const onb = company?.onboarding_status as {
        metaAccessTokenEncrypted?: string;
        metaAccessToken?: string;
      } | null;
      const enc = onb?.metaAccessTokenEncrypted ?? onb?.metaAccessToken;
      if (enc) legacyToken = this.tryDecrypt(enc);
    }

    const out: CompanyNumber[] = rows.map((r) => ({
      phoneNumberId: r.phone_number_id,
      display: r.display_phone_number,
      token: withToken
        ? (r.access_token_encrypted ? this.tryDecrypt(r.access_token_encrypted) : null) ??
          legacyToken
        : null,
      isPrimary: r.is_primary,
    }));
    const legacyId = company?.phone_number_id?.trim();
    if (legacyId && !out.some((n) => n.phoneNumberId === legacyId)) {
      out.push({
        phoneNumberId: legacyId,
        display: null,
        token: legacyToken,
        isPrimary: out.length === 0,
      });
    }
    return out;
  }

  /**
   * The company's primary number: display number, Meta phone_number_id and the
   * decrypted access token (used by the calling-readiness checklist).
   */
  async resolveNumber(companyId: number): Promise<{
    display: string | null;
    phoneNumberId: string | null;
    token: string | null;
  }> {
    const first = (await this.listCompanyNumbers(companyId))[0];
    return {
      display: first?.display ?? null,
      phoneNumberId: first?.phoneNumberId ?? null,
      token: first?.token ?? null,
    };
  }

  private tryDecrypt(enc: string): string | null {
    try {
      return this.encryption.decrypt(enc);
    } catch {
      return null;
    }
  }

  // ── Meta Graph ───────────────────────────────────────────────────────────

  private async graph<T>(
    path: string,
    token: string,
    init?: { method?: string; body?: unknown },
  ): Promise<T | null> {
    try {
      const r = await fetch(`https://graph.facebook.com/${this.graphVersion}/${path}`, {
        method: init?.method ?? 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: init?.body ? JSON.stringify(init.body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) {
        this.logger.warn(`Meta ${init?.method ?? 'GET'} ${path.split('?')[0]} → HTTP ${r.status}`);
        return null;
      }
      return (await r.json()) as T;
    } catch (e) {
      this.logger.warn(`Meta ${path.split('?')[0]} failed: ${(e as Error).message}`);
      return null;
    }
  }

  /** Live SIP password + SRTP mode for a number (null when SIP isn't set up). */
  private async fetchSipSettings(
    phoneNumberId: string,
    token: string,
  ): Promise<{ password: string | null; srtp: string | null } | null> {
    const json = await this.graph<{
      calling?: {
        srtp_key_exchange_protocol?: string;
        sip?: { servers?: { sip_user_password?: string }[] };
      };
    }>(`${phoneNumberId}/settings?include_sip_credentials=true`, token);
    if (!json) return null;
    return {
      password:
        json.calling?.sip?.servers?.find((s) => s?.sip_user_password)?.sip_user_password ??
        null,
      srtp: json.calling?.srtp_key_exchange_protocol ?? null,
    };
  }

  private async fetchDisplay(phoneNumberId: string, token: string): Promise<string | null> {
    const json = await this.graph<{ display_phone_number?: string }>(
      `${phoneNumberId}?fields=display_phone_number`,
      token,
    );
    return json?.display_phone_number ?? null;
  }

  private async setSdes(phoneNumberId: string, token: string) {
    const ok = await this.graph<{ success?: boolean }>(`${phoneNumberId}/settings`, token, {
      method: 'POST',
      body: { calling: { srtp_key_exchange_protocol: 'SDES' } },
    });
    this.logger.log(`SDES set on ${phoneNumberId}: ${ok?.success ? 'ok' : 'failed'}`);
  }
}
