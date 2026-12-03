import { buildPlan, fillPlaceholders } from '../../social-publish/publish-plan';
import { ChannelAccount, ChannelAuthError, ChannelPublisher, PublishInput, PublishResult, readJson } from './channel.types';

type GraphErr = { error?: { message?: string; code?: number; error_user_msg?: string } };

/** Small Graph client (keeps Creative studio free of InboxModule). */
export async function metaGraph<T>(
  version: string,
  method: 'GET' | 'POST',
  path: string,
  token: string,
  opts: { query?: Record<string, string>; body?: Record<string, unknown> } = {},
): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${version}/${path.replace(/^\//, '')}`);
  for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(opts.body ? { 'content-type': 'application/json' } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const j = await readJson<T & GraphErr>(res);
  if (!res.ok || j.error) {
    const msg = j.error?.error_user_msg || j.error?.message || `Meta returned HTTP ${res.status}`;
    if (j.error?.code === 190) throw new ChannelAuthError(`Meta: ${msg} (reconnect Facebook)`);
    throw new Error(`Meta: ${msg}`.slice(0, 450));
  }
  return j;
}

/**
 * Facebook Page photo posts + Instagram feed posts, via the same pure plan
 * the tenant Posts module uses (social-publish/publish-plan.ts).
 * Account external_id = Page id (facebook) or IG user id (instagram); the
 * access token is the Page token (works for both).
 */
export class MetaPublisher implements ChannelPublisher {
  constructor(
    private readonly version: string,
    private readonly platform: 'facebook' | 'instagram',
  ) {}

  async publish(acc: ChannelAccount, input: PublishInput): Promise<PublishResult> {
    const media = input.imageUrl ? [{ url: input.imageUrl, type: 'image' as const }] : [];
    const vars: Record<string, string> = this.platform === 'facebook' ? { page: acc.externalId } : { ig: acc.externalId };
    for (const step of buildPlan(this.platform, input.text, media)) {
      const res = await metaGraph<{ id?: string; post_id?: string }>(
        this.version,
        step.method,
        fillPlaceholders(step.path, vars),
        acc.accessToken,
        { body: step.body ? fillPlaceholders(step.body, vars) : undefined },
      );
      const id = res.post_id ?? res.id;
      if (step.save && id) vars[step.save] = id;
    }
    const externalId = vars.post;
    if (!externalId) throw new Error('Meta did not return the post id');
    let permalink: string | null = null;
    try {
      const field = this.platform === 'instagram' ? 'permalink' : 'permalink_url';
      const p = await metaGraph<Record<string, string>>(this.version, 'GET', externalId, acc.accessToken, { query: { fields: field } });
      permalink = p[field] ?? null;
    } catch {
      permalink = null;
    }
    return { externalId, permalink };
  }

  async stats(acc: ChannelAccount, externalId: string): Promise<Record<string, number> | null> {
    try {
      if (this.platform === 'instagram') {
        const j = await metaGraph<{ like_count?: number; comments_count?: number }>(this.version, 'GET', externalId, acc.accessToken, {
          query: { fields: 'like_count,comments_count' },
        });
        return { reactions: Number(j.like_count ?? 0), comments: Number(j.comments_count ?? 0) };
      }
      const j = await metaGraph<{ reactions?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } }; shares?: { count?: number } }>(
        this.version,
        'GET',
        externalId,
        acc.accessToken,
        { query: { fields: 'reactions.summary(true).limit(0),comments.summary(true).limit(0),shares' } },
      );
      return {
        reactions: Number(j.reactions?.summary?.total_count ?? 0),
        comments: Number(j.comments?.summary?.total_count ?? 0),
        shares: Number(j.shares?.count ?? 0),
      };
    } catch {
      return null;
    }
  }
}
