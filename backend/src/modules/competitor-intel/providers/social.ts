/**
 * Competitor social profiles. Instagram first goes through the TENANT's own
 * Meta token (Business Discovery — free, needs a connected IG business
 * account); TikTok, Facebook and Instagram fallback go through ScrapeCreators
 * (CodesApp's AD_LIBRARY_API_KEY, metered like Growth Lab generation).
 * Parsers are tolerant of field-name drift.
 */

export type SocialPlatform = 'instagram' | 'tiktok' | 'facebook';

export interface SocialPost {
  at: string | null;
  likes: number | null;
  comments: number | null;
  views: number | null;
  url: string | null;
  caption: string | null;
}

export interface SocialProfile {
  platform: SocialPlatform;
  handle: string;
  name: string | null;
  followers: number | null;
  posts: number | null;
  likesTotal: number | null;
  recent: SocialPost[];
  source: 'meta' | 'scrapecreators';
}

const n = (v: unknown): number | null => {
  const x = typeof v === 'string' ? Number(v) : v;
  return typeof x === 'number' && Number.isFinite(x) ? x : null;
};
const s = (v: unknown, max = 300): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const iso = (v: unknown): string | null => {
  const x = n(v);
  if (x != null) return new Date(x < 1e12 ? x * 1000 : x).toISOString();
  return s(v, 40);
};

/** Average engagement (likes + comments) per recent post, and posts in the last 7 days. */
export function socialStats(p: SocialProfile, now = new Date()) {
  const eng = p.recent.map((r) => (r.likes ?? 0) + (r.comments ?? 0));
  const avgEngagement = eng.length ? Math.round(eng.reduce((a, b) => a + b, 0) / eng.length) : null;
  const posts7d = p.recent.filter((r) => r.at && now.getTime() - Date.parse(r.at) <= 7 * 86_400_000).length;
  const engagementRate = avgEngagement != null && p.followers ? Math.round((avgEngagement / p.followers) * 10000) / 100 : null;
  return { followers: p.followers, posts: p.posts, avgEngagement, engagementRate, posts7d };
}

export class ScrapeCreatorsSocial {
  readonly microsPerCall = 1_880;
  constructor(private readonly key: string | undefined) {}

  available() {
    return !!this.key;
  }

  private async get(path: string): Promise<Record<string, unknown>> {
    const r = await fetch(`https://api.scrapecreators.com${path}`, { headers: { 'x-api-key': this.key ?? '' }, signal: AbortSignal.timeout(45_000) });
    if (!r.ok) throw new Error(`Social data ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return (await r.json()) as Record<string, unknown>;
  }

  async instagram(handle: string): Promise<SocialProfile> {
    const j = await this.get(`/v1/instagram/profile?handle=${encodeURIComponent(handle)}`);
    const u = ((j.data as Record<string, unknown>)?.user ?? j.user ?? {}) as Record<string, unknown>;
    const media = (u.edge_owner_to_timeline_media ?? {}) as Record<string, unknown>;
    const edges = (Array.isArray(media.edges) ? media.edges : []) as Array<{ node?: Record<string, unknown> }>;
    return {
      platform: 'instagram',
      handle,
      name: s(u.full_name),
      followers: n((u.edge_followed_by as Record<string, unknown>)?.count ?? u.follower_count),
      posts: n(media.count ?? u.media_count),
      likesTotal: null,
      recent: edges.slice(0, 12).map(({ node = {} }) => ({
        at: iso(node.taken_at_timestamp),
        likes: n((node.edge_liked_by as Record<string, unknown>)?.count ?? (node.edge_media_preview_like as Record<string, unknown>)?.count),
        comments: n((node.edge_media_to_comment as Record<string, unknown>)?.count),
        views: n(node.video_view_count),
        url: s(node.shortcode) ? `https://www.instagram.com/p/${String(node.shortcode)}/` : null,
        caption: s((node.edge_media_to_caption as { edges?: Array<{ node?: { text?: string } }> })?.edges?.[0]?.node?.text ?? null, 200),
      })),
      source: 'scrapecreators',
    };
  }

  async tiktok(handle: string): Promise<SocialProfile> {
    const j = await this.get(`/v1/tiktok/profile?handle=${encodeURIComponent(handle)}`);
    const user = (j.user ?? (j.userInfo as Record<string, unknown>)?.user ?? {}) as Record<string, unknown>;
    const stats = (j.stats ?? j.statsV2 ?? (j.userInfo as Record<string, unknown>)?.stats ?? {}) as Record<string, unknown>;
    let recent: SocialPost[] = [];
    try {
      const v = await this.get(`/v3/tiktok/profile/videos?handle=${encodeURIComponent(handle)}`);
      const list = (v.aweme_list ?? v.videos ?? v.data ?? []) as Array<Record<string, unknown>>;
      recent = list.slice(0, 12).map((x) => {
        const st = (x.statistics ?? x.stats ?? {}) as Record<string, unknown>;
        return {
          at: iso(x.create_time ?? x.createTime),
          likes: n(st.digg_count ?? st.diggCount),
          comments: n(st.comment_count ?? st.commentCount),
          views: n(st.play_count ?? st.playCount),
          url: s(x.share_url) ?? null,
          caption: s(x.desc, 200),
        };
      });
    } catch {
      /* profile numbers are enough */
    }
    return {
      platform: 'tiktok',
      handle,
      name: s(user.nickname),
      followers: n(stats.followerCount ?? stats.follower_count),
      posts: n(stats.videoCount ?? stats.video_count),
      likesTotal: n(stats.heartCount ?? stats.heart ?? stats.heart_count),
      recent,
      source: 'scrapecreators',
    };
  }

  async facebook(pageUrl: string): Promise<SocialProfile> {
    const url = /^https?:\/\//.test(pageUrl) ? pageUrl : `https://www.facebook.com/${pageUrl}`;
    const j = await this.get(`/v1/facebook/profile?url=${encodeURIComponent(url)}`);
    return {
      platform: 'facebook',
      handle: pageUrl,
      name: s(j.name),
      followers: n(j.followerCount ?? j.followers ?? j.follower_count),
      posts: null,
      likesTotal: n(j.likeCount ?? j.likes ?? j.like_count),
      recent: [],
      source: 'scrapecreators',
    };
  }
}

/** Parse a Graph Business Discovery answer. */
export function parseBusinessDiscovery(handle: string, j: unknown): SocialProfile | null {
  const bd = (j as { business_discovery?: Record<string, unknown> })?.business_discovery;
  if (!bd) return null;
  const media = ((bd.media as { data?: unknown[] })?.data ?? []) as Array<Record<string, unknown>>;
  return {
    platform: 'instagram',
    handle,
    name: s(bd.name),
    followers: n(bd.followers_count),
    posts: n(bd.media_count),
    likesTotal: null,
    recent: media.slice(0, 12).map((m) => ({
      at: s(m.timestamp, 40),
      likes: n(m.like_count),
      comments: n(m.comments_count),
      views: null,
      url: s(m.permalink, 300),
      caption: s(m.caption, 200),
    })),
    source: 'meta',
  };
}
