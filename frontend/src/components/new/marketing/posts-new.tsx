'use client';

// Posts to Facebook and Instagram, new design. The page
// (app/(app)/content/posts/page.tsx) keeps the data, the composer, the
// confirm dialog and every request; this file only draws.

import { ExternalLink, Play } from 'lucide-react';
import { fmtDateTime } from '@/lib/utils';
import type { PostList, SocialPost } from '@/lib/social-posts';
import { Skel, num } from './parts';

export type PostsTab = 'scheduled' | 'published' | 'failed' | 'all';

const STATUS: Record<SocialPost['status'], { word: string; tone: string }> = {
  draft: { word: 'Draft', tone: '' },
  scheduled: { word: 'Planned', tone: 'wait' },
  publishing: { word: 'Going out', tone: 'move' },
  published: { word: 'Posted', tone: 'go' },
  partial: { word: 'Posted in part', tone: 'wait' },
  failed: { word: 'Failed', tone: 'stop' },
  cancelled: { word: 'Stopped', tone: '' },
};

const PLACE: Record<string, string> = { instagram: 'Instagram', facebook: 'Facebook' };

export function PostsNew({
  data,
  loading,
  tab,
  onTab,
  onNew,
  onEdit,
  onCancel,
  onRetry,
}: {
  data: PostList | null;
  loading: boolean;
  tab: PostsTab;
  onTab: (t: PostsTab) => void;
  onNew: () => void;
  onEdit: (p: SocialPost) => void;
  onCancel: (p: SocialPost) => void;
  onRetry: (p: SocialPost) => void;
}) {
  const tabs: Array<{ value: PostsTab; label: string; count?: number }> = [
    { value: 'scheduled', label: 'Planned', count: data?.counts.scheduled },
    { value: 'published', label: 'Posted', count: data?.counts.published },
    { value: 'failed', label: 'Failed', count: data?.counts.failed },
    { value: 'all', label: 'All' },
  ];
  const failed = data?.counts.failed ?? 0;
  // Posts that need you come first.
  const rows = data
    ? [...data.rows].sort(
        (a, b) =>
          Number(b.status === 'failed' || b.status === 'partial') -
          Number(a.status === 'failed' || a.status === 'partial'),
      )
    : [];
  return (
    <div className="nk-page nkg-page" style={{ maxWidth: 900 }}>
      <div className="nk-head">
        <div>
          <h1>Posts</h1>
          <p>Post now or plan a time, on your Facebook Pages and Instagram.</p>
        </div>
      </div>

      {failed > 0 && tab !== 'failed' && (
        <button type="button" className="nkg-note stop" style={{ textAlign: 'left' }} onClick={() => onTab('failed')}>
          {num(failed)} {failed === 1 ? 'post' : 'posts'} did not go out. Open to try again.
        </button>
      )}

      <div className="nkg-side">
        {tabs.map((t) => (
          <button
            key={t.value}
            type="button"
            className="nkg-chip"
            aria-pressed={tab === t.value}
            onClick={() => onTab(t.value)}
          >
            {t.label}
            {t.count != null && <i>{num(t.count)}</i>}
          </button>
        ))}
      </div>

      {loading && !data ? (
        <div className="nk-stack">
          <Skel />
          <Skel />
        </div>
      ) : rows.length === 0 ? (
        <section className="nk-card">
          <p className="nkg-say">
            {tab === 'scheduled' ? 'Nothing planned.' : tab === 'failed' ? 'No failed posts.' : 'No posts yet.'}
          </p>
          <p className="nk-muted" style={{ padding: '6px 4px 0' }}>
            Make a post here, or post an approved piece from Content.
          </p>
        </section>
      ) : (
        <div className="nk-stack">
          {rows.map((p) => {
            const st = STATUS[p.status] ?? { word: p.status, tone: '' };
            const first = p.media[0];
            const places = Array.from(new Set(p.targets.map((t) => t.platform)));
            const links = p.results.filter((r) => r.permalink);
            const errors = p.results.filter((r) => r.error);
            const bad = p.status === 'failed' || p.status === 'partial';
            return (
              <section key={p.id} className={`nk-card nk-flush nkg-post enter${bad ? ' bad' : ''}`}>
                {first ? (
                  <span className="nkg-pic sq">
                    {first.type === 'image' ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={first.webPath.replace(/(\.\w+)$/, '.thumb.jpg')}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = first.webPath;
                        }}
                        alt=""
                      />
                    ) : (
                      <>
                        <video src={first.webPath} muted />
                        <span className="nkg-play">
                          <Play size={18} />
                        </span>
                      </>
                    )}
                  </span>
                ) : (
                  <span className="nkg-pic sq none">Words only</span>
                )}
                <div className="nkg-grow nk-stack" style={{ gap: 8 }}>
                  <div className="nkg-row nkg-wrap" style={{ gap: 6 }}>
                    <span className={`nkg-tag ${st.tone}`}>{st.word}</span>
                    <span className="nkg-where">{places.map((pl) => PLACE[pl] ?? pl).join(' and ')}</span>
                  </div>
                  <div>
                    <small className="nk-muted nk-sm">
                      {p.status === 'scheduled' && p.scheduledAt
                        ? `Goes out ${fmtDateTime(p.scheduledAt)}`
                        : p.publishedAt
                          ? `Posted ${fmtDateTime(p.publishedAt)}`
                          : `Made ${fmtDateTime(p.createdAt)}`}
                      {p.contentItemId ? ' · from Content' : ''}
                    </small>
                    <p className="nk-cut2">{p.caption || 'No words'}</p>
                    {errors.length > 0 && <p className="err">{errors.map((e) => e.error).join(' · ')}</p>}
                  </div>
                  {(links.length > 0 ||
                    p.status === 'scheduled' ||
                    bad ||
                    p.status === 'cancelled') && (
                    <div className="nkg-row nkg-wrap">
                      {bad && (
                        <button type="button" className="nkg-btn ink" onClick={() => onRetry(p)}>
                          Try again
                        </button>
                      )}
                      {(p.status === 'scheduled' || p.status === 'failed' || p.status === 'cancelled') && (
                        <button type="button" className="nkg-btn" onClick={() => onEdit(p)}>
                          Edit
                        </button>
                      )}
                      {p.status === 'scheduled' && (
                        <button type="button" className="nkg-btn stop" onClick={() => onCancel(p)}>
                          Stop
                        </button>
                      )}
                      {links.map((l) => (
                        <a
                          key={`${l.metaPageId}:${l.platform}`}
                          href={l.permalink ?? '#'}
                          target="_blank"
                          rel="noreferrer"
                          className="nkg-btn"
                        >
                          See on {PLACE[l.platform] ?? l.platform} <ExternalLink size={14} />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <div className="nkg-foot">
        <button type="button" className="nkg-btn go big" onClick={onNew}>
          New post
        </button>
      </div>
    </div>
  );
}
