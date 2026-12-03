import { linkedinLittleText } from '../studio-math';
import { ChannelAccount, ChannelAuthError, ChannelPublisher, PublishInput, PublishResult, readJson } from './channel.types';

const API = 'https://api.linkedin.com/rest';

/** urn:li:organization:123 / urn:li:person:abc for a stored account. */
export function linkedinAuthor(acc: Pick<ChannelAccount, 'channel' | 'externalId'>): string {
  if (acc.externalId.startsWith('urn:li:')) return acc.externalId;
  return acc.channel === 'linkedin_page' ? `urn:li:organization:${acc.externalId}` : `urn:li:person:${acc.externalId}`;
}

/** The Posts API body (pure — unit-tested). */
export function linkedinPostBody(author: string, text: string, imageUrn: string | null, alt: string) {
  return {
    author,
    commentary: linkedinLittleText(text),
    visibility: 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    ...(imageUrn ? { content: { media: { id: imageUrn, altText: alt.slice(0, 300) } } } : {}),
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };
}

/** LinkedIn page + profile posts (Community Management API, versioned REST). */
export class LinkedInPublisher implements ChannelPublisher {
  constructor(private readonly version: string) {}

  private headers(token: string, json = true): Record<string, string> {
    return {
      authorization: `Bearer ${token}`,
      'LinkedIn-Version': this.version,
      'X-Restli-Protocol-Version': '2.0.0',
      ...(json ? { 'content-type': 'application/json' } : {}),
    };
  }

  private async fail(res: Response, what: string): Promise<never> {
    const j = await readJson<{ message?: string; serviceErrorCode?: number }>(res);
    const msg = `LinkedIn ${what}: ${j.message ?? `HTTP ${res.status}`}`;
    if (res.status === 401) throw new ChannelAuthError(`${msg} (reconnect LinkedIn)`);
    throw new Error(msg.slice(0, 450));
  }

  private async uploadImage(token: string, owner: string, bytes: Buffer): Promise<string> {
    const init = await fetch(`${API}/images?action=initializeUpload`, {
      method: 'POST',
      headers: this.headers(token),
      body: JSON.stringify({ initializeUploadRequest: { owner } }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!init.ok) await this.fail(init, 'image upload');
    const j = await readJson<{ value?: { uploadUrl?: string; image?: string } }>(init);
    const url = j.value?.uploadUrl;
    const urn = j.value?.image;
    if (!url || !urn) throw new Error('LinkedIn gave no upload URL');
    const put = await fetch(url, {
      method: 'PUT',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream' },
      body: new Uint8Array(bytes),
      signal: AbortSignal.timeout(120_000),
    });
    if (!put.ok) await this.fail(put, 'image bytes');
    return urn;
  }

  async publish(acc: ChannelAccount, input: PublishInput): Promise<PublishResult> {
    const author = linkedinAuthor(acc);
    const imageUrn = input.imageBytes ? await this.uploadImage(acc.accessToken, author, input.imageBytes()) : null;
    const res = await fetch(`${API}/posts`, {
      method: 'POST',
      headers: this.headers(acc.accessToken),
      body: JSON.stringify(linkedinPostBody(author, input.text, imageUrn, input.imageAlt)),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) await this.fail(res, 'post');
    const urn = res.headers.get('x-restli-id') ?? res.headers.get('x-linkedin-id') ?? '';
    if (!urn) throw new Error('LinkedIn did not return the post id');
    return { externalId: urn, permalink: `https://www.linkedin.com/feed/update/${urn}/` };
  }

  async stats(acc: ChannelAccount, externalId: string): Promise<Record<string, number> | null> {
    const res = await fetch(`${API}/socialActions/${encodeURIComponent(externalId)}`, {
      headers: this.headers(acc.accessToken, false),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    const j = await readJson<{ likesSummary?: { totalLikes?: number }; commentsSummary?: { aggregatedTotalComments?: number } }>(res);
    return {
      reactions: Number(j.likesSummary?.totalLikes ?? 0),
      comments: Number(j.commentsSummary?.aggregatedTotalComments ?? 0),
    };
  }
}
