import { ChannelAccount, ChannelAuthError, ChannelPublisher, PublishInput, PublishResult, readJson } from './channel.types';

const API = 'https://api.x.com/2';

type XErr = { title?: string; detail?: string; errors?: Array<{ message?: string }> };

/** X (Twitter) posts with one image: v2 media upload → POST /2/tweets. */
export class XPublisher implements ChannelPublisher {
  private async fail(res: Response, what: string): Promise<never> {
    const j = await readJson<XErr>(res);
    const msg = `X ${what}: ${j.detail ?? j.errors?.[0]?.message ?? j.title ?? `HTTP ${res.status}`}`;
    if (res.status === 401) throw new ChannelAuthError(`${msg} (reconnect X)`);
    if (res.status === 429) throw new Error(`${msg} — X's posting limit was reached, try again later`);
    throw new Error(msg.slice(0, 450));
  }

  private async upload(token: string, bytes: Buffer): Promise<string> {
    const form = new FormData();
    form.append('media', new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }), 'image.jpg');
    form.append('media_category', 'tweet_image');
    form.append('media_type', 'image/jpeg');
    const res = await fetch(`${API}/media/upload`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: form,
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) await this.fail(res, 'image upload');
    const j = await readJson<{ data?: { id?: string }; id?: string; media_id_string?: string }>(res);
    const id = j.data?.id ?? j.id ?? j.media_id_string;
    if (!id) throw new Error('X returned no media id');
    return id;
  }

  async publish(acc: ChannelAccount, input: PublishInput): Promise<PublishResult> {
    const mediaId = input.imageBytes ? await this.upload(acc.accessToken, input.imageBytes()) : null;
    const res = await fetch(`${API}/tweets`, {
      method: 'POST',
      headers: { authorization: `Bearer ${acc.accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ text: input.text, ...(mediaId ? { media: { media_ids: [mediaId] } } : {}) }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) await this.fail(res, 'post');
    const j = await readJson<{ data?: { id?: string } }>(res);
    const id = j.data?.id;
    if (!id) throw new Error('X did not return the post id');
    return { externalId: id, permalink: `https://x.com/i/web/status/${id}` };
  }

  async stats(acc: ChannelAccount, externalId: string): Promise<Record<string, number> | null> {
    const res = await fetch(`${API}/tweets/${encodeURIComponent(externalId)}?tweet.fields=public_metrics`, {
      headers: { authorization: `Bearer ${acc.accessToken}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    const j = await readJson<{ data?: { public_metrics?: Record<string, number> } }>(res);
    const m = j.data?.public_metrics;
    if (!m) return null;
    return {
      reactions: Number(m.like_count ?? 0),
      comments: Number(m.reply_count ?? 0),
      shares: Number((m.retweet_count ?? 0) + (m.quote_count ?? 0)),
      impressions: Number(m.impression_count ?? 0),
    };
  }
}
