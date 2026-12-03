import { apiFetch, postMultipart } from '@/lib/api';

/** Super-admin Creative studio — typed API. */
export type Channel = 'linkedin_page' | 'linkedin_profile' | 'facebook' | 'instagram' | 'x' | 'tiktok';
export type Kind = 'market' | 'data' | 'product' | 'story';
export type ImageMode = 'auto' | 'card' | 'ai' | 'none';

export const CHANNELS: Channel[] = ['linkedin_page', 'linkedin_profile', 'facebook', 'instagram', 'x', 'tiktok'];
export const CHANNEL_LABEL: Record<Channel, string> = {
  linkedin_page: 'LinkedIn page',
  linkedin_profile: 'LinkedIn profile',
  facebook: 'Facebook',
  instagram: 'Instagram',
  x: 'X',
  tiktok: 'TikTok',
};
export const CHANNEL_SHORT: Record<Channel, string> = {
  linkedin_page: 'LI page',
  linkedin_profile: 'LI me',
  facebook: 'FB',
  instagram: 'IG',
  x: 'X',
  tiktok: 'TikTok',
};
export const CHANNEL_COLOR: Record<Channel, string> = {
  linkedin_page: '#0A66C2',
  linkedin_profile: '#0A66C2',
  facebook: '#1877F2',
  instagram: '#E4405F',
  x: '#111111',
  tiktok: '#000000',
};
/** Which sign-in connects a channel. */
export const CHANNEL_PROVIDER: Record<Channel, 'linkedin' | 'meta' | 'x' | 'tiktok'> = {
  linkedin_page: 'linkedin',
  linkedin_profile: 'linkedin',
  facebook: 'meta',
  instagram: 'meta',
  x: 'x',
  tiktok: 'tiktok',
};
export const KIND_LABEL: Record<Kind, string> = {
  market: 'Market insight',
  data: 'Real data',
  product: 'CodesApp',
  story: 'Founder story',
};
export const ASPECT_OF: Record<Channel, string> = {
  linkedin_page: '1 / 1',
  linkedin_profile: '1 / 1',
  facebook: '1 / 1',
  instagram: '4 / 5',
  x: '1 / 1',
  tiktok: '9 / 16',
};

export interface StudioImage {
  webPath: string;
  source: 'card' | 'ai' | 'upload';
  aspect: string;
  template?: string;
}

export interface StudioFact {
  key: string;
  label: string;
  value: number;
  unit: '%' | 'count' | 'hour';
  text: string;
  group: string;
  tenants: number;
  sample: number;
}

export interface StudioVariant {
  id: number;
  channel: Channel;
  label: string;
  text: string;
  title: string | null;
  image: StudioImage | null;
  enabled: boolean;
  status: 'pending' | 'publishing' | 'published' | 'failed' | 'skipped';
  externalId: string | null;
  permalink: string | null;
  error: string | null;
  publishedAt: string | null;
  stats: Record<string, number> | null;
  problems: string[];
  maxChars: number;
}

export interface StudioPost {
  id: number;
  kind: Kind;
  topic: string | null;
  hook: string | null;
  sayingId: number | null;
  facts: StudioFact[];
  card: { template: string } | null;
  imageBrief: string | null;
  notes: string | null;
  links: string[];
  imageMode: ImageMode;
  status: string;
  scheduledFor: string | null;
  approvedAt: string | null;
  publishedAt: string | null;
  costMicros: number;
  createdBy: 'auto' | 'manual';
  error: string | null;
  createdAt: string;
  variants: StudioVariant[];
}

export interface StudioAccount {
  channel: Channel;
  label: string;
  name: string | null;
  avatarUrl: string | null;
  externalId: string;
  enabled: boolean;
  mode: string | null;
  expiresAt: string | null;
  refreshExpiresAt: string | null;
  needsReconnect: boolean;
  expiresSoon: boolean;
  lastError: string | null;
  connectedAt: string;
}

export type Providers = Record<'linkedin' | 'x' | 'tiktok' | 'meta', boolean>;

export interface Slot {
  id: string;
  days: number[];
  time: string;
  channels: Channel[];
}

export interface StudioConfig {
  enabled: boolean;
  slots: Slot[];
  horizonDays: number;
  mix: Record<Kind, number>;
  voices: Partial<Record<Channel, string>>;
  imageMode: ImageMode;
  imageModel: string;
  nameCouriers: boolean;
  digestEmail: string;
  ownerName: string;
  ownerRole: string;
  sayingShare: number;
}

export interface StudioOverview {
  enabled: boolean;
  accounts: StudioAccount[];
  available: Providers;
  counts: { drafts: number; approved: number; publishedMonth: number; failed: number };
  engagement30d: { posts: number; reactions: number; comments: number };
  costMonthMicros: number;
  nextSlots: Array<{ slotId: string; at: string; channels: Channel[] }>;
  aiImages: boolean;
}

export interface Saying {
  id: number;
  text: string;
  used_count: number;
  last_used_at: string | null;
}

export interface Topic {
  id: number;
  topic: string;
  notes: string | null;
  kind: Kind | null;
  used_at: string | null;
}

export interface AccountOption {
  channel: Channel;
  externalId: string;
  name: string;
  avatarUrl: string | null;
}

export interface PickResult {
  pickId: string;
  provider: 'linkedin' | 'x' | 'tiktok' | 'meta';
  options: AccountOption[];
}

export interface ComposeInput {
  kind?: Kind;
  topic?: string;
  notes?: string;
  sayingId?: number | null;
  useSaying?: boolean;
  links?: string[];
  imageMode?: ImageMode;
  channels?: Channel[];
  scheduledFor?: string | null;
  instruction?: string;
}

const B = '/super-admin/creative';
const post = <T,>(url: string, body?: unknown) => apiFetch<T>(url, { method: 'POST', body: body ?? {} });

export const getStudioOverview = () => apiFetch<StudioOverview>(`${B}/overview`);
export const getStudioFacts = () => apiFetch<{ window: string; facts: StudioFact[] }>(`${B}/facts`);
export const listStudioPosts = (status: string, page = 1) =>
  apiFetch<{ rows: StudioPost[]; total: number; page: number; limit: number }>(`${B}/posts`, { params: { status, page } });
export const composeStudio = (input: ComposeInput) => post<StudioPost>(`${B}/compose`, input);
export const approveStudio = (ids: number[]) => post<{ approved: number; problems: Array<{ id: number; error: string }> }>(`${B}/approve`, { ids });
export const postNowStudio = (id: number) => post<{ approved: number; problems: Array<{ id: number; error: string }> }>(`${B}/posts/${id}/post-now`);
export const unapproveStudio = (id: number) => post<StudioPost>(`${B}/posts/${id}/unapprove`);
export const rejectStudio = (id: number) => post<{ ok: true }>(`${B}/posts/${id}/reject`);
export const retryStudio = (id: number) => post<StudioPost>(`${B}/posts/${id}/retry`);
export const rewriteStudio = (id: number, instruction: string, images = false) =>
  post<StudioPost>(`${B}/posts/${id}/rewrite`, { instruction, images });
export const regenerateStudioImage = (id: number, input: { source: 'card' | 'ai'; template?: string; brief?: string }) =>
  post<StudioPost>(`${B}/posts/${id}/image/regenerate`, input);
export const uploadStudioImage = (id: number, file: File, variantId?: number) => {
  const fd = new FormData();
  fd.append('file', file);
  if (variantId) fd.append('variantId', String(variantId));
  return postMultipart<StudioPost>(`${B}/posts/${id}/image`, fd);
};
export const scheduleStudio = (id: number, scheduledFor: string | null) =>
  apiFetch<StudioPost>(`${B}/posts/${id}`, { method: 'PATCH', body: { scheduledFor } });
export const updateStudioVariant = (id: number, input: { text?: string; title?: string | null; enabled?: boolean }) =>
  apiFetch<StudioPost>(`${B}/variants/${id}`, { method: 'PATCH', body: input });
export const rewriteStudioVariant = (id: number, instruction: string) => post<StudioPost>(`${B}/variants/${id}/rewrite`, { instruction });
export const removeStudioImage = (id: number) => apiFetch<StudioPost>(`${B}/variants/${id}/image`, { method: 'DELETE' });

export const listSayings = () => apiFetch<Saying[]>(`${B}/sayings`);
export const addSayings = (text: string) => post<{ added: number }>(`${B}/sayings`, { text });
export const updateSaying = (id: number, text: string) => apiFetch<Saying>(`${B}/sayings/${id}`, { method: 'PATCH', body: { text } });
export const deleteSaying = (id: number) => apiFetch<{ ok: true }>(`${B}/sayings/${id}`, { method: 'DELETE' });
export const listTopics = () => apiFetch<Topic[]>(`${B}/topics`);
export const addTopic = (input: { topic?: string; notes?: string; kind?: string; csv?: string }) => post<{ added: number }>(`${B}/topics`, input);
export const deleteTopic = (id: number) => apiFetch<{ ok: true }>(`${B}/topics/${id}`, { method: 'DELETE' });

export const getStudioConfig = () => apiFetch<StudioConfig>(`${B}/config`);
export const saveStudioConfig = (input: Partial<StudioConfig>) => apiFetch<StudioConfig>(`${B}/config`, { method: 'PUT', body: input });
export const runStudioNow = () => post<{ composed: number; expired: number; refreshed: number; stats: number }>(`${B}/run`);

export const studioOAuthUrl = (provider: 'linkedin' | 'x' | 'tiktok') => post<{ url: string; redirectUri: string }>(`${B}/accounts/oauth-url`, { provider });
export const studioOAuthExchange = (code: string, state: string) => post<PickResult>(`${B}/accounts/oauth/exchange`, { code, state });
export const studioMetaPick = (token: string) => post<PickResult>(`${B}/accounts/meta`, { token });
export const studioConnect = (pickId: string, accounts: Array<{ channel: Channel; externalId: string }>) =>
  post<{ connected: Channel[] }>(`${B}/accounts/connect`, { pickId, accounts });
export const updateStudioAccount = (channel: Channel, input: { enabled?: boolean; mode?: string }) =>
  apiFetch<StudioAccount>(`${B}/accounts/${channel}`, { method: 'PATCH', body: input });
export const disconnectStudioAccount = (channel: Channel) => apiFetch<{ ok: true }>(`${B}/accounts/${channel}`, { method: 'DELETE' });

/** Pakistan time "Wed 3 Dec, 11:00" for a UTC ISO string. */
export function pkt(iso: string | null | undefined): string {
  if (!iso) return 'Not scheduled';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(iso));
}

/** <input type="datetime-local"> value (Pakistan time) ⇄ UTC ISO. */
export function toPktInput(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 3_600_000);
  return new Date(d.getTime() + 5 * 3_600_000).toISOString().slice(0, 16);
}
export function fromPktInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(`${v}:00Z`);
  return Number.isNaN(d.getTime()) ? null : new Date(d.getTime() - 5 * 3_600_000).toISOString();
}

/** X counts URLs as 23 and wide characters as 2. */
export function channelLength(channel: Channel, text: string): number {
  if (channel !== 'x') return Array.from(text).length;
  let n = 0;
  const parts = text.split(/(https?:\/\/\S+)/g);
  for (const p of parts) {
    if (/^https?:\/\//.test(p)) n += 23;
    else for (const ch of Array.from(p)) n += (ch.codePointAt(0) ?? 0) > 0x10ff ? 2 : 1;
  }
  return n;
}
