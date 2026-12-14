import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { SharedStateService } from '../../../../common/services/shared-state.service';
import { httpJson } from '../http';
import { metaAdAccountRows, metaAdsScopes, type MetaAdAccountChoice } from './meta-oauth.util';

const PICK_TTL_S = 30 * 60;
const MAX_ACCOUNTS = 500;

interface PendingPick {
  companyId: number;
  token: string;
  accounts: MetaAdAccountChoice[];
}

type GraphErr = { error?: { message?: string; code?: number; error_user_msg?: string } };

/**
 * "Connect with Facebook" for ad accounts — CodesApp's own Meta app.
 *
 * The browser runs Facebook Login for Business with the ADS configuration
 * (`META_ADS_CONFIG_ID`: ads_read, ads_management, business_management). The
 * 5-minute code comes here, is swapped for a token (the app secret never leaves
 * the server), and the ad accounts the person granted are listed. The token is
 * parked in SharedStateService for 30 minutes and only a `pickId` + the list go
 * back to the browser; `takePick` hands the token to the normal connect path.
 *
 * Coexists with the pasted System User token (manual form) — nothing about an
 * account connected the old way changes.
 */
@Injectable()
export class MetaAdsOAuthService {
  private readonly logger = new Logger(MetaAdsOAuthService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly shared: SharedStateService,
  ) {}

  private env(k: string): string {
    return (this.config.get<string>(k) ?? '').trim();
  }
  private get graph(): string {
    return `https://graph.facebook.com/${this.env('META_GRAPH_VERSION') || 'v19.0'}`;
  }

  /** Public values the browser needs (no secret). */
  publicConfig() {
    const appId = this.env('META_APP_ID');
    const configId = this.env('META_ADS_CONFIG_ID');
    return {
      available: !!appId && !!this.env('META_APP_SECRET') && !!configId,
      appId: appId || null,
      configId: configId || null,
      sdkVersion: this.env('META_SDK_VERSION') || 'v24.0',
    };
  }

  private async get<T>(path: string, query: Record<string, string>, token?: string): Promise<T> {
    const url = new URL(`${this.graph}/${path.replace(/^\//, '')}`);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    const res = await httpJson<T & GraphErr>('GET', url.toString(), token ? { Authorization: `Bearer ${token}` } : {}, undefined, 20_000);
    if (res.status >= 400 || res.body.error) {
      const e = res.body.error ?? {};
      throw new Error(`${e.error_user_msg || e.message || `HTTP ${res.status}`}${e.code ? ` (Meta code ${e.code})` : ''}`);
    }
    return res.body;
  }

  async exchange(companyId: number, code: string) {
    const cfg = this.publicConfig();
    const secret = this.env('META_APP_SECRET');
    if (!cfg.available || !cfg.appId) {
      throw new ServiceUnavailableException('Connect with Facebook for ad accounts is not switched on yet.');
    }
    let token: string;
    try {
      const r = await this.get<{ access_token?: string }>('oauth/access_token', {
        client_id: cfg.appId,
        client_secret: secret,
        code,
      });
      if (!r.access_token) throw new Error('no access token in the reply');
      token = r.access_token;
    } catch (e) {
      throw new BadRequestException(
        `Facebook refused the login (${(e as Error).message}). The code works once and for 5 minutes — connect again.`,
      );
    }

    // What the person actually granted (scopes + the ad accounts they ticked).
    let granular: Array<{ scope: string; target_ids?: string[] }> = [];
    let scopes: string[] = [];
    try {
      const d = await this.get<{ data?: { scopes?: string[]; granular_scopes?: Array<{ scope: string; target_ids?: string[] }> } }>(
        'debug_token',
        { input_token: token, access_token: `${cfg.appId}|${secret}` },
      );
      scopes = d.data?.scopes ?? [];
      granular = d.data?.granular_scopes ?? [];
    } catch (e) {
      this.logger.warn(`meta ads debug_token failed: ${(e as Error).message}`);
    }
    const access = metaAdsScopes(scopes);
    if (scopes.length && !access.canRead) {
      throw new BadRequestException('Facebook did not grant access to ad accounts (ads_read). Connect again and leave the ad account box ticked.');
    }

    const raw: Array<Record<string, unknown>> = [];
    try {
      let after: string | null = null;
      do {
        const page: { data?: Array<Record<string, unknown>>; paging?: { cursors?: { after?: string }; next?: string } } =
          await this.get('me/adaccounts', {
            fields: 'account_id,name,currency,timezone_name,account_status,business{id,name}',
            limit: '100',
            ...(after ? { after } : {}),
          }, token);
        raw.push(...(page.data ?? []));
        after = page.paging?.next ? page.paging.cursors?.after ?? null : null;
      } while (after && raw.length < MAX_ACCOUNTS);
    } catch (e) {
      this.logger.warn(`meta ads me/adaccounts failed: ${(e as Error).message}`);
    }
    // Accounts granted to the token but not on /me/adaccounts (system-user style tokens).
    const granted = new Set<string>();
    for (const g of granular) {
      if (g.scope === 'ads_read' || g.scope === 'ads_management') for (const id of g.target_ids ?? []) granted.add(String(id).replace(/^act_/, ''));
    }
    const listed = new Set(raw.map((r) => String(r.account_id ?? r.id ?? '').replace(/^act_/, '')));
    for (const id of [...granted].filter((x) => !listed.has(x)).slice(0, 50)) {
      try {
        raw.push(await this.get(`act_${id}`, { fields: 'account_id,name,currency,timezone_name,account_status,business{id,name}' }, token));
      } catch {
        raw.push({ account_id: id });
      }
    }
    const accounts = metaAdAccountRows(raw, granted);

    const pickId = randomBytes(12).toString('base64url');
    await this.shared.set(`meta-ads-pick:${pickId}`, { companyId, token, accounts } satisfies PendingPick, PICK_TTL_S);
    return { pickId, accounts, canManage: access.canManage, missing: access.missing };
  }

  async takePick(companyId: number, pickId: string): Promise<PendingPick> {
    const pick = await this.shared.get<PendingPick>(`meta-ads-pick:${pickId}`);
    if (!pick || pick.companyId !== companyId) {
      throw new BadRequestException('Facebook sign-in expired. Connect again.');
    }
    return pick;
  }
}
