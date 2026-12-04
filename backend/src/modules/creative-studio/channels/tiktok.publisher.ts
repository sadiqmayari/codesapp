import { ChannelAccount, ChannelAuthError, ChannelPublisher, PublishInput, PublishResult, readJson } from './channel.types';

const API = 'https://open.tiktokapis.com/v2';

type TtRes<T> = { data?: T; error?: { code?: string; message?: string; log_id?: string } };

/** A TikTok API error that keeps TikTok's own code (e.g. unaudited_client_can_only_post_to_private_accounts). */
export class TikTokApiError extends Error {
  constructor(message: string, readonly code: string | undefined) {
    super(message);
  }
}

/** Errors TikTok returns while the app is not audited yet — posting falls back to drafts. */
export function isUnauditedError(code: string | undefined, message: string): boolean {
  return /unaudited|private_account|privacy_level_option_mismatch/i.test(code ?? '') || /integration guidelines/i.test(message);
}

/** Content Posting API body for a one-photo post (pure — unit-tested). */
export function tiktokPhotoBody(mode: 'inbox' | 'direct', title: string, description: string, imageUrl: string, privacy: string | null) {
  const postInfo: Record<string, unknown> = { title: title.slice(0, 90), description: description.slice(0, 4000) };
  if (mode === 'direct') {
    postInfo.privacy_level = privacy ?? 'SELF_ONLY';
    postInfo.disable_comment = false;
    postInfo.auto_add_music = true;
  }
  return {
    post_info: postInfo,
    source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: [imageUrl] },
    post_mode: mode === 'direct' ? 'DIRECT_POST' : 'MEDIA_UPLOAD',
    media_type: 'PHOTO',
  };
}

/**
 * TikTok photo posts (Content Posting API, TikTok for Developers app).
 * mode `inbox` (default until TikTok audits the app) = lands in the creator's
 * TikTok drafts/inbox to publish from the app; `direct` = posted straight away.
 * TikTok pulls the image from our public URL (domain must be verified).
 */
export class TikTokPublisher implements ChannelPublisher {
  private async call<T>(token: string, path: string, body: unknown): Promise<T> {
    const res = await fetch(`${API}/${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });
    const j = await readJson<TtRes<T>>(res);
    const code = j.error?.code;
    if (!res.ok || (code && code !== 'ok')) {
      const msg = `TikTok: ${j.error?.message || code || `HTTP ${res.status}`}${code ? ` [${code}]` : ''}${j.error?.log_id ? ` (log ${j.error.log_id})` : ''}`;
      if (res.status === 401 || code === 'access_token_invalid') throw new ChannelAuthError(`${msg} (reconnect TikTok)`);
      throw new TikTokApiError(msg.slice(0, 450), code);
    }
    return (j.data ?? {}) as T;
  }

  async publish(acc: ChannelAccount, input: PublishInput): Promise<PublishResult> {
    if (!input.imageUrl) throw new Error('TikTok needs an image');
    const imageUrl = input.imageUrl;
    const title = (input.title ?? input.text.split('\n')[0] ?? '').trim();
    const init = (mode: 'inbox' | 'direct', privacy: string | null) =>
      this.call<{ publish_id?: string }>(
        acc.accessToken,
        'post/publish/content/init/',
        tiktokPhotoBody(mode, title, input.text, imageUrl, privacy),
      );
    let res: { publish_id?: string };
    let draftNote: string | undefined;
    if (acc.mode === 'direct') {
      const info = await this.call<{ privacy_level_options?: string[] }>(acc.accessToken, 'post/publish/creator_info/query/', {});
      const opts = info.privacy_level_options ?? [];
      const privacy = opts.includes('PUBLIC_TO_EVERYONE') ? 'PUBLIC_TO_EVERYONE' : opts[0] ?? 'SELF_ONLY';
      try {
        res = await init('direct', privacy);
      } catch (e) {
        if (!(e instanceof TikTokApiError) || !isUnauditedError(e.code, e.message)) throw e;
        // Until TikTok audits the app, a direct post to a public account is refused:
        // try "only me", then fall back to the TikTok drafts inbox.
        try {
          res = await init('direct', 'SELF_ONLY');
        } catch (e2) {
          if (!(e2 instanceof TikTokApiError) || !isUnauditedError(e2.code, e2.message)) throw e2;
          res = await init('inbox', null);
          draftNote = 'TikTok has not approved direct posting yet — sent to your TikTok drafts instead';
        }
      }
    } else {
      res = await init('inbox', null);
    }
    const publishId = res.publish_id;
    if (!publishId) throw new Error('TikTok returned no publish id');
    // Poll until TikTok has fetched the photo (or sent it to the inbox).
    const deadline = Date.now() + 3 * 60_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 5000));
      const st = await this.call<{ status?: string; fail_reason?: string; publicaly_available_post_id?: Array<string | number> }>(
        acc.accessToken,
        'post/publish/status/fetch/',
        { publish_id: publishId },
      );
      if (st.status === 'FAILED') throw new Error(`TikTok could not post: ${st.fail_reason ?? 'unknown reason'}`);
      if (st.status === 'SEND_TO_USER_INBOX') {
        return { externalId: publishId, permalink: null, note: draftNote ?? 'Sent to your TikTok drafts — open TikTok to post it' };
      }
      if (st.status === 'PUBLISH_COMPLETE') {
        const postId = st.publicaly_available_post_id?.[0];
        return {
          externalId: postId ? String(postId) : publishId,
          permalink: postId ? `https://www.tiktok.com/@/photo/${postId}` : null,
          note: postId ? undefined : 'Posted (private until TikTok approves the app)',
        };
      }
    }
    return { externalId: publishId, permalink: null, note: 'TikTok is still processing the post' };
  }

  async stats(): Promise<Record<string, number> | null> {
    // Photo-post stats need the video.list scope + the public post id; not requested.
    return null;
  }
}
