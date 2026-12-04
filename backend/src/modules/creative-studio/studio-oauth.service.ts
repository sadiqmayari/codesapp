import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { SharedStateService } from '../../common/services/shared-state.service';
import { metaGraph } from './channels/meta.publisher';
import { readJson } from './channels/channel.types';
import type { Channel } from './studio-math';
import { linkedinVersionFor } from './studio-math';

export type OAuthProvider = 'linkedin' | 'x' | 'tiktok';
export const isOAuthProvider = (v: unknown): v is OAuthProvider => v === 'linkedin' || v === 'x' || v === 'tiktok';

/** Frontend page every provider sends the browser back to. */
export const STUDIO_CALLBACK_PATH = '/super-admin/creative/callback';
const STATE_TTL_MS = 15 * 60_000;
const PICK_TTL_S = 30 * 60;

export interface TokenSet {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  refreshExpiresAt: Date | null;
  scopes: string | null;
}

export interface AccountOption {
  channel: Channel;
  externalId: string;
  name: string;
  avatarUrl: string | null;
  /** Per-option token (Meta Page token); falls back to the pick's token. */
  token?: string;
}

interface Pick {
  provider: OAuthProvider | 'meta';
  userId: number;
  tokens: TokenSet;
  options: AccountOption[];
}

/** Community Management API scopes (the app n8n used). Override with LINKEDIN_SCOPES (e.g. an OpenID app: "openid profile w_member_social"). */
const LINKEDIN_SCOPES = 'r_basicprofile w_member_social w_organization_social r_organization_social rw_organization_admin';
const X_SCOPES = 'tweet.read tweet.write users.read media.write offline.access';
const TIKTOK_SCOPES = 'user.info.basic,video.publish,video.upload';

const at = (sec: unknown): Date | null => {
  const n = Number(sec);
  return Number.isFinite(n) && n > 0 ? new Date(Date.now() + n * 1000) : null;
};

/**
 * Sign-in for the Creative studio's own social accounts (CodesApp's, not a
 * tenant's). Tokens are parked server-side between the exchange and the
 * account pick — they never reach the browser.
 */
@Injectable()
export class StudioOAuthService {
  constructor(
    private readonly config: ConfigService,
    private readonly shared: SharedStateService,
  ) {}

  graphVersion(): string {
    return this.config.get<string>('META_GRAPH_VERSION') || 'v21.0';
  }

  linkedinVersion(): string {
    return linkedinVersionFor(new Date(), this.config.get<string>('LINKEDIN_API_VERSION'));
  }

  private redirectUri(): string {
    const origin = (this.config.get<string>('APP_URL') || 'https://apps.codentra.pk').replace(/\/+$/, '');
    return `${origin}${STUDIO_CALLBACK_PATH}`;
  }

  /** Which providers have their app keys set. */
  available(): Record<OAuthProvider | 'meta', boolean> {
    const has = (a: string, b: string) => !!this.config.get<string>(a) && !!this.config.get<string>(b);
    return {
      linkedin: has('LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'),
      x: has('X_CLIENT_ID', 'X_CLIENT_SECRET'),
      tiktok: has('TIKTOK_DEV_CLIENT_KEY', 'TIKTOK_DEV_CLIENT_SECRET'),
      meta: true,
    };
  }

  private creds(p: OAuthProvider): { id: string; secret: string } {
    const keys: Record<OAuthProvider, [string, string, string]> = {
      linkedin: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET', 'LinkedIn'],
      x: ['X_CLIENT_ID', 'X_CLIENT_SECRET', 'X'],
      tiktok: ['TIKTOK_DEV_CLIENT_KEY', 'TIKTOK_DEV_CLIENT_SECRET', 'TikTok'],
    };
    const [a, b, label] = keys[p];
    const id = this.config.get<string>(a);
    const secret = this.config.get<string>(b);
    if (!id || !secret) throw new ServiceUnavailableException(`${label} is not set up yet (${a} / ${b} missing on the server).`);
    return { id, secret };
  }

  private sign(payload: string): string {
    return createHmac('sha256', this.config.get<string>('JWT_SECRET') ?? '').update(`studio-oauth:${payload}`).digest('base64url');
  }

  async authUrl(provider: OAuthProvider, userId: number): Promise<{ url: string; redirectUri: string }> {
    const { id } = this.creds(provider);
    const nonce = randomBytes(9).toString('base64url');
    const payload = `${provider}.${userId}.${Date.now() + STATE_TTL_MS}.${nonce}`;
    const state = `${payload}.${this.sign(payload)}`;
    const redirect = this.redirectUri();
    const q = new URLSearchParams();
    let base: string;
    if (provider === 'linkedin') {
      base = 'https://www.linkedin.com/oauth/v2/authorization';
      q.set('response_type', 'code');
      q.set('client_id', id);
      q.set('redirect_uri', redirect);
      q.set('state', state);
      q.set('scope', this.config.get<string>('LINKEDIN_SCOPES')?.trim() || LINKEDIN_SCOPES);
    } else if (provider === 'x') {
      const verifier = randomBytes(48).toString('base64url');
      await this.shared.set(`studio-pkce:${nonce}`, verifier, STATE_TTL_MS / 1000);
      base = 'https://x.com/i/oauth2/authorize';
      q.set('response_type', 'code');
      q.set('client_id', id);
      q.set('redirect_uri', redirect);
      q.set('scope', X_SCOPES);
      q.set('state', state);
      q.set('code_challenge', createHash('sha256').update(verifier).digest('base64url'));
      q.set('code_challenge_method', 'S256');
    } else {
      base = 'https://www.tiktok.com/v2/auth/authorize/';
      q.set('client_key', id);
      q.set('response_type', 'code');
      q.set('scope', TIKTOK_SCOPES);
      q.set('redirect_uri', redirect);
      q.set('state', state);
    }
    return { url: `${base}?${q.toString()}`, redirectUri: redirect };
  }

  private verifyState(state: string, userId: number): { provider: OAuthProvider; nonce: string } {
    const parts = String(state || '').split('.');
    if (parts.length !== 5) throw new BadRequestException('Invalid sign-in state. Start again.');
    const payload = parts.slice(0, 4).join('.');
    const want = Buffer.from(this.sign(payload));
    const got = Buffer.from(parts[4]);
    if (want.length !== got.length || !timingSafeEqual(want, got)) throw new BadRequestException('Invalid sign-in state. Start again.');
    if (!isOAuthProvider(parts[0])) throw new BadRequestException('Unknown provider.');
    if (Number(parts[1]) !== userId) throw new BadRequestException('This sign-in was started by another user. Start again.');
    if (Date.now() > Number(parts[2])) throw new BadRequestException('Sign-in expired. Start again.');
    return { provider: parts[0], nonce: parts[3] };
  }

  private async form<T>(url: string, body: Record<string, string>, basic?: { id: string; secret: string }): Promise<T> {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...(basic ? { authorization: `Basic ${Buffer.from(`${basic.id}:${basic.secret}`).toString('base64')}` } : {}),
      },
      body: new URLSearchParams(body).toString(),
      signal: AbortSignal.timeout(30_000),
    });
    const j = await readJson<T & { error?: unknown; error_description?: string; message?: string }>(res);
    const err = (j as { error?: unknown }).error;
    if (!res.ok || (err && typeof err === 'string')) {
      const msg = (j as { error_description?: string }).error_description || (j as { message?: string }).message || (typeof err === 'string' ? err : `HTTP ${res.status}`);
      throw new BadRequestException(`Sign-in failed: ${msg}`.slice(0, 300));
    }
    return j;
  }

  private async getJson<T>(url: string, headers: Record<string, string>): Promise<T | null> {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) return null;
      return await readJson<T>(res);
    } catch {
      return null;
    }
  }

  /** Swap the code for tokens, list the accounts this login can post as. */
  async exchange(code: string, state: string, userId: number): Promise<{ pickId: string; provider: OAuthProvider; options: AccountOption[] }> {
    if (!code) throw new BadRequestException('No code from the sign-in.');
    const { provider, nonce } = this.verifyState(state, userId);
    const c = this.creds(provider);
    const redirect = this.redirectUri();
    let tokens: TokenSet;
    let options: AccountOption[] = [];

    if (provider === 'linkedin') {
      const t = await this.form<{ access_token: string; expires_in?: number; refresh_token?: string; refresh_token_expires_in?: number; scope?: string }>(
        'https://www.linkedin.com/oauth/v2/accessToken',
        { grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: c.id, client_secret: c.secret },
      );
      tokens = {
        accessToken: t.access_token,
        refreshToken: t.refresh_token ?? null,
        expiresAt: at(t.expires_in),
        refreshExpiresAt: at(t.refresh_token_expires_in),
        scopes: t.scope ?? null,
      };
      const auth = { authorization: `Bearer ${t.access_token}` };
      // Profile: /v2/me (r_basicprofile — Community Management apps) else /v2/userinfo (OpenID apps).
      const basic = await this.getJson<{ id?: string; localizedFirstName?: string; localizedLastName?: string }>('https://api.linkedin.com/v2/me', auth);
      if (basic?.id) {
        const name = [basic.localizedFirstName, basic.localizedLastName].filter(Boolean).join(' ') || 'My profile';
        options.push({ channel: 'linkedin_profile', externalId: `urn:li:person:${basic.id}`, name, avatarUrl: null });
      } else {
        const me = await this.getJson<{ sub?: string; name?: string; picture?: string }>('https://api.linkedin.com/v2/userinfo', auth);
        if (me?.sub) options.push({ channel: 'linkedin_profile', externalId: `urn:li:person:${me.sub}`, name: me.name ?? 'My profile', avatarUrl: me.picture ?? null });
      }
      const rest = { ...auth, 'LinkedIn-Version': this.linkedinVersion(), 'X-Restli-Protocol-Version': '2.0.0' };
      const acls = await this.getJson<{ elements?: Array<{ organization?: string }> }>(
        'https://api.linkedin.com/rest/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED',
        rest,
      );
      const orgIds = new Set<string>();
      for (const el of acls?.elements ?? []) {
        const id = el.organization?.split(':').pop();
        if (id) orgIds.add(id);
      }
      // Pages listed on the server (LINKEDIN_ORG_IDS) are offered even when the admin lookup is not allowed.
      for (const id of String(this.config.get<string>('LINKEDIN_ORG_IDS') ?? '').split(/[\s,]+/)) if (/^\d+$/.test(id)) orgIds.add(id);
      for (const id of orgIds) {
        const org = await this.getJson<{ localizedName?: string }>(`https://api.linkedin.com/rest/organizations/${id}`, rest);
        options.push({ channel: 'linkedin_page', externalId: `urn:li:organization:${id}`, name: org?.localizedName ?? `Page ${id}`, avatarUrl: null });
      }
    } else if (provider === 'x') {
      const verifier = await this.shared.get<string>(`studio-pkce:${nonce}`);
      if (!verifier) throw new BadRequestException('X sign-in expired. Start again.');
      const t = await this.form<{ access_token: string; refresh_token?: string; expires_in?: number; scope?: string }>(
        'https://api.x.com/2/oauth2/token',
        { grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier, client_id: c.id },
        c,
      );
      tokens = { accessToken: t.access_token, refreshToken: t.refresh_token ?? null, expiresAt: at(t.expires_in), refreshExpiresAt: null, scopes: t.scope ?? null };
      const me = await this.getJson<{ data?: { id?: string; name?: string; username?: string; profile_image_url?: string } }>(
        'https://api.x.com/2/users/me?user.fields=profile_image_url',
        { authorization: `Bearer ${t.access_token}` },
      );
      if (me?.data?.id) {
        options.push({ channel: 'x', externalId: me.data.id, name: me.data.username ? `@${me.data.username}` : me.data.name ?? 'X account', avatarUrl: me.data.profile_image_url ?? null });
      }
    } else {
      const t = await this.form<{ access_token: string; refresh_token?: string; expires_in?: number; refresh_expires_in?: number; open_id?: string; scope?: string }>(
        'https://open.tiktokapis.com/v2/oauth/token/',
        { client_key: c.id, client_secret: c.secret, code, grant_type: 'authorization_code', redirect_uri: redirect },
      );
      tokens = {
        accessToken: t.access_token,
        refreshToken: t.refresh_token ?? null,
        expiresAt: at(t.expires_in),
        refreshExpiresAt: at(t.refresh_expires_in),
        scopes: t.scope ?? null,
      };
      const me = await this.getJson<{ data?: { user?: { open_id?: string; display_name?: string; avatar_url?: string } } }>(
        'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url',
        { authorization: `Bearer ${t.access_token}` },
      );
      const u = me?.data?.user;
      options.push({ channel: 'tiktok', externalId: u?.open_id ?? t.open_id ?? 'me', name: u?.display_name ?? 'TikTok account', avatarUrl: u?.avatar_url ?? null });
    }
    if (!options.length) throw new BadRequestException('This login has no account we can post as.');
    const pickId = randomBytes(12).toString('base64url');
    await this.shared.set(`studio-pick:${pickId}`, { provider, userId, tokens, options } satisfies Pick, PICK_TTL_S);
    return { pickId, provider, options: options.map(({ token: _t, ...o }) => o) };
  }

  /** Meta: a pasted system-user / user token → its Pages (+ linked Instagram). */
  async metaPick(token: string, userId: number): Promise<{ pickId: string; provider: 'meta'; options: AccountOption[] }> {
    const t = String(token || '').trim();
    if (t.length < 20) throw new BadRequestException('Paste a Meta access token.');
    const v = this.graphVersion();
    const pages = await metaGraph<{
      data?: Array<{ id: string; name: string; access_token?: string; picture?: { data?: { url?: string } }; instagram_business_account?: { id: string; username?: string; profile_picture_url?: string } }>;
    }>(v, 'GET', 'me/accounts', t, {
      query: { fields: 'id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}', limit: '100' },
    });
    const options: AccountOption[] = [];
    for (const p of pages.data ?? []) {
      const pageToken = p.access_token ?? t;
      options.push({ channel: 'facebook', externalId: p.id, name: p.name, avatarUrl: p.picture?.data?.url ?? null, token: pageToken });
      const ig = p.instagram_business_account;
      if (ig?.id) options.push({ channel: 'instagram', externalId: ig.id, name: ig.username ? `@${ig.username}` : `${p.name} (Instagram)`, avatarUrl: ig.profile_picture_url ?? null, token: pageToken });
    }
    if (!options.length) throw new BadRequestException('This token has no Facebook Pages. Give it pages_manage_posts on the Codentra page.');
    const pickId = randomBytes(12).toString('base64url');
    const tokens: TokenSet = { accessToken: t, refreshToken: null, expiresAt: null, refreshExpiresAt: null, scopes: null };
    await this.shared.set(`studio-pick:${pickId}`, { provider: 'meta', userId, tokens, options } satisfies Pick, PICK_TTL_S);
    return { pickId, provider: 'meta', options: options.map(({ token: _t, ...o }) => o) };
  }

  /** The parked pick (once). */
  async takePick(pickId: string, userId: number): Promise<Pick> {
    const p = await this.shared.get<Pick>(`studio-pick:${pickId}`);
    if (!p || p.userId !== userId) throw new BadRequestException('This sign-in expired. Start again.');
    await this.shared.set(`studio-pick:${pickId}`, null, 1);
    const fix = (d: unknown) => (d ? new Date(d as string) : null);
    p.tokens.expiresAt = fix(p.tokens.expiresAt);
    p.tokens.refreshExpiresAt = fix(p.tokens.refreshExpiresAt);
    return p;
  }

  /** New tokens from a refresh token. null = this provider has none. */
  async refresh(channel: Channel, refreshToken: string): Promise<TokenSet | null> {
    if (channel === 'linkedin_page' || channel === 'linkedin_profile') {
      const c = this.creds('linkedin');
      const t = await this.form<{ access_token: string; expires_in?: number; refresh_token?: string; refresh_token_expires_in?: number; scope?: string }>(
        'https://www.linkedin.com/oauth/v2/accessToken',
        { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: c.id, client_secret: c.secret },
      );
      return { accessToken: t.access_token, refreshToken: t.refresh_token ?? refreshToken, expiresAt: at(t.expires_in), refreshExpiresAt: at(t.refresh_token_expires_in), scopes: t.scope ?? null };
    }
    if (channel === 'x') {
      const c = this.creds('x');
      const t = await this.form<{ access_token: string; refresh_token?: string; expires_in?: number; scope?: string }>(
        'https://api.x.com/2/oauth2/token',
        { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: c.id },
        c,
      );
      return { accessToken: t.access_token, refreshToken: t.refresh_token ?? refreshToken, expiresAt: at(t.expires_in), refreshExpiresAt: null, scopes: t.scope ?? null };
    }
    if (channel === 'tiktok') {
      const c = this.creds('tiktok');
      const t = await this.form<{ access_token: string; refresh_token?: string; expires_in?: number; refresh_expires_in?: number; scope?: string }>(
        'https://open.tiktokapis.com/v2/oauth/token/',
        { client_key: c.id, client_secret: c.secret, grant_type: 'refresh_token', refresh_token: refreshToken },
      );
      return { accessToken: t.access_token, refreshToken: t.refresh_token ?? refreshToken, expiresAt: at(t.expires_in), refreshExpiresAt: at(t.refresh_expires_in), scopes: t.scope ?? null };
    }
    return null;
  }
}
