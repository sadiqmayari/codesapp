import { apiFetch } from '@/lib/api';

export interface SocialComment {
  id: number;
  platform: string;
  source: string;
  ad_id: string | null;
  ad_name: string | null;
  post_id?: string | null;
  author_name: string | null;
  text: string;
  status: 'visible' | 'hidden';
  parent_external_id: string | null;
  commented_at: string;
  reply_text: string | null;
  replied_at: string | null;
  /** Set when CodesApp posted the reply (Facebook / Instagram): it can be edited or deleted. */
  reply_external_id?: string | null;
}

export interface CommentList {
  rows: SocialComment[];
  total: number;
  page: number;
  limit: number;
  unreplied: number;
  unrepliedByPlatform?: Record<string, number>;
  hasAccounts: boolean;
  hasTikTok?: boolean;
  hasYoutube?: boolean;
  hasFacebook?: boolean;
  hasInstagram?: boolean;
}

export type CommentPlatform = 'all' | 'tiktok' | 'youtube' | 'facebook' | 'instagram';

export const PLATFORM_NAME: Record<string, string> = { tiktok: 'TikTok', youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram' };

/** Platform chip colour on a comment card. */
export const PLATFORM_CHIP: Record<string, string> = {
  tiktok: 'bg-gray-900 text-white',
  youtube: 'bg-[#CC0000] text-white',
  facebook: 'bg-[#0866FF] text-white',
  instagram: 'bg-[#D62976] text-white',
};

export type CommentStatus = 'unreplied' | 'all' | 'visible' | 'hidden';

export const commentsApi = {
  list: (q: { status?: CommentStatus; q?: string; page?: number; platform?: CommentPlatform }, signal?: AbortSignal) => {
    const p = new URLSearchParams();
    if (q.platform && q.platform !== 'all') p.set('platform', q.platform);
    if (q.status && q.status !== 'all') p.set('status', q.status);
    if (q.q) p.set('q', q.q);
    if (q.page) p.set('page', String(q.page));
    return apiFetch<CommentList>(`/social-comments?${p.toString()}`, { signal });
  },
  reply: (id: number, text: string) => apiFetch<SocialComment>(`/social-comments/${id}/reply`, { method: 'POST', body: { text } }),
  privateReply: (id: number, text: string) =>
    apiFetch<{ conversationId: number }>(`/social-comments/${id}/private-reply`, { method: 'POST', body: { text } }),
  editReply: (id: number, text: string) => apiFetch<SocialComment>(`/social-comments/${id}/reply`, { method: 'PATCH', body: { text } }),
  deleteReply: (id: number) => apiFetch<SocialComment>(`/social-comments/${id}/reply`, { method: 'DELETE' }),
  remove: (id: number) => apiFetch<{ ok: boolean; id: number }>(`/social-comments/${id}`, { method: 'DELETE' }),
  hide: (id: number) => apiFetch<SocialComment>(`/social-comments/${id}/hide`, { method: 'POST' }),
  unhide: (id: number) => apiFetch<SocialComment>(`/social-comments/${id}/unhide`, { method: 'POST' }),
  refresh: () => apiFetch<{ accounts: number; created: number; errors: string[] }>('/social-comments/refresh', { method: 'POST' }),
};
