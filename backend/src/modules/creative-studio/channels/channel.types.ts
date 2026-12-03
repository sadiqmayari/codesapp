import type { Channel } from '../studio-math';

/** Decrypted account handed to a publisher. Never leaves the server. */
export interface ChannelAccount {
  channel: Channel;
  externalId: string;
  accessToken: string;
  mode: string | null;
}

export interface PublishInput {
  text: string;
  title: string | null;
  /** Public absolute URL of the image (Meta / TikTok pull by URL). */
  imageUrl: string | null;
  /** Raw bytes of the image (LinkedIn / X upload them). */
  imageBytes: (() => Buffer) | null;
  imageAlt: string;
}

export interface PublishResult {
  externalId: string;
  permalink: string | null;
  /** Shown as a note on the variant (e.g. "Sent to your TikTok drafts"). */
  note?: string;
}

export interface ChannelPublisher {
  publish(acc: ChannelAccount, input: PublishInput): Promise<PublishResult>;
  /** Engagement numbers for a published post; null when the platform won't say. */
  stats(acc: ChannelAccount, externalId: string): Promise<Record<string, number> | null>;
}

/** Error that should show the account as "Reconnect" (expired / revoked token). */
export class ChannelAuthError extends Error {}

export async function readJson<T>(res: Response): Promise<T> {
  const raw = await res.text();
  try {
    return (raw ? JSON.parse(raw) : {}) as T;
  } catch {
    return { raw: raw.slice(0, 300) } as unknown as T;
  }
}
