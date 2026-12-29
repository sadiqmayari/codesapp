'use client';

// Comments on posts and ads, new design: a reply list, the ones waiting for
// an answer first. The page (app/(app)/comments/page.tsx) keeps the data and
// every request; these two components only draw.

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Loader2, RefreshCw, Search } from 'lucide-react';
import { fmtDateTime } from '@/lib/utils';
import {
  PLATFORM_NAME,
  type CommentList,
  type CommentPlatform,
  type CommentStatus,
  type SocialComment,
} from '@/lib/social-comments';
import { Skel, num } from './parts';

export function CommentRowNew({
  c,
  open,
  onOpen,
  text,
  onText,
  busy,
  onReply,
  onPrivate,
  onHide,
  onUnhide,
  ownReply = false,
  canDelete = false,
  onDeleteReply,
  onDeleteComment,
}: {
  c: SocialComment;
  open: false | 'public' | 'private' | 'edit';
  onOpen: (v: false | 'public' | 'private' | 'edit') => void;
  text: string;
  onText: (v: string) => void;
  busy: string | null;
  onReply: () => void;
  onPrivate: () => void;
  onHide: () => void;
  onUnhide: () => void;
  ownReply?: boolean;
  canDelete?: boolean;
  onDeleteReply?: () => void;
  onDeleteComment?: () => void;
}) {
  const pname = PLATFORM_NAME[c.platform] ?? c.platform;
  const yt = c.platform === 'youtube';
  const meta = c.platform === 'facebook' || c.platform === 'instagram';
  const waiting = !c.replied_at && !c.reply_text;
  return (
    <section className={`nk-card nk-flush nkg-cm enter${open ? ' on' : ''}`}>
      <div className="nkg-row nkg-wrap" style={{ gap: 6 }}>
        <span className="nkg-tag">{pname}</span>
        <span className="nkg-tag">{c.source === 'ad' ? 'On an ad' : 'On a post'}</span>
        {c.status === 'hidden' && <span className="nkg-tag wait">Hidden</span>}
        {waiting ? <span className="nkg-tag wait">Waiting for you</span> : <span className="nkg-tag go">Answered</span>}
      </div>
      <div className="nkg-cm-t">
        <small>
          <b style={{ color: 'var(--nf-ink)' }}>{c.author_name ?? `${pname} user`}</b> · {fmtDateTime(c.commented_at)}
          {c.parent_external_id ? ' · in a thread' : ''}
        </small>
        <span className="nkg-cm-w">{c.text}</span>
        {c.ad_name &&
          (yt && c.post_id ? (
            <a href={`https://youtu.be/${c.post_id}`} target="_blank" rel="noreferrer" className="nk-a nk-sm">
              On: {c.ad_name}
            </a>
          ) : (
            <small>On: {c.ad_name}</small>
          ))}
      </div>
      {c.reply_text && (
        <div className="nkg-re">
          <small>You said{c.replied_at ? ` · ${fmtDateTime(c.replied_at)}` : ''}</small>
          {c.reply_text}
          {ownReply && !open && (
            <div className="nkg-row nkg-wrap" style={{ marginTop: 6 }}>
              <button type="button" className="nkg-btn quiet" onClick={() => onOpen('edit')}>
                Change
              </button>
              <button type="button" className="nkg-btn quiet" onClick={onDeleteReply}>
                Delete my answer
              </button>
            </div>
          )}
        </div>
      )}
      {open ? (
        <div className="nkg-ans">
          <textarea
            className="nkg-inp"
            value={text}
            onChange={(e) => onText(e.target.value)}
            maxLength={500}
            rows={3}
            autoFocus
            placeholder={
              open === 'private'
                ? `Private message to ${c.author_name ?? 'this person'}`
                : open === 'edit'
                  ? 'Your new answer'
                  : 'Your answer, everyone can see it'
            }
            aria-label={open === 'private' ? 'Private message' : 'Public answer'}
          />
          {open === 'edit' && c.platform === 'instagram' && (
            <small>Instagram can&apos;t change a comment, so the new answer is posted and the old one deleted.</small>
          )}
          <div className="nkg-row nkg-wrap">
            <button
              type="button"
              className="nkg-btn ink nkg-grow"
              disabled={!text.trim() || busy === 'reply'}
              onClick={open === 'private' ? onPrivate : onReply}
            >
              {busy === 'reply' && <Loader2 size={16} className="animate-spin" />}
              {open === 'private' ? 'Send in private' : open === 'edit' ? 'Save answer' : `Answer on ${pname}`}
            </button>
            <button type="button" className="nkg-btn quiet" onClick={() => onOpen(false)}>
              Close
            </button>
          </div>
        </div>
      ) : (
        <div className="nkg-row nkg-wrap">
          <button type="button" className="nkg-btn" onClick={() => onOpen('public')}>
            Answer
          </button>
          {meta && (
            <button type="button" className="nkg-btn" onClick={() => onOpen('private')}>
              In private
            </button>
          )}
          <button
            type="button"
            className="nkg-btn quiet"
            disabled={busy === 'hide'}
            onClick={c.status === 'hidden' ? onUnhide : onHide}
          >
            {busy === 'hide' && <Loader2 size={16} className="animate-spin" />}
            {c.status === 'hidden' ? 'Show again' : 'Hide'}
          </button>
          {canDelete && (
            <button type="button" className="nkg-btn quiet" onClick={onDeleteComment} title="Removes this person's comment, and every reply under it, from the post">
              Delete their comment
            </button>
          )}
        </div>
      )}
    </section>
  );
}

const STATUSES: Array<{ value: CommentStatus; label: string }> = [
  { value: 'unreplied', label: 'Waiting' },
  { value: 'all', label: 'All' },
  { value: 'visible', label: 'Showing' },
  { value: 'hidden', label: 'Hidden' },
];

export function CommentsNew({
  data,
  loading,
  canManage,
  refreshing,
  onRefresh,
  status,
  onStatus,
  platform,
  onPlatform,
  platformOptions,
  q,
  onQ,
  page,
  pages,
  onPage,
  renderRow,
}: {
  data: CommentList | null;
  loading: boolean;
  canManage: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  status: CommentStatus;
  onStatus: (s: CommentStatus) => void;
  platform: CommentPlatform;
  onPlatform: (p: CommentPlatform) => void;
  platformOptions: Array<{ value: Exclude<CommentPlatform, 'all'>; label: string; count: number | null }>;
  q: string;
  onQ: (v: string) => void;
  page: number;
  pages: number;
  onPage: (p: number) => void;
  renderRow: (c: SocialComment) => ReactNode;
}) {
  const waiting = data?.unreplied ?? 0;
  return (
    <div className="nk-page nkg-page" style={{ maxWidth: 820 }}>
      <div className="nk-head">
        <div>
          <h1>Comments</h1>
          <p>What people write under your posts and ads.</p>
        </div>
      </div>

      {data && data.hasAccounts && (
        <p className="nkg-say">
          {waiting > 0
            ? `${num(waiting)} ${waiting === 1 ? 'comment waits' : 'comments wait'} for your answer.`
            : 'Every comment has an answer.'}
        </p>
      )}

      <label className="nkg-row" style={{ position: 'relative' }}>
        <Search size={18} style={{ position: 'absolute', left: 12, color: 'var(--nf-muted)' }} />
        <input
          className="nkg-inp"
          style={{ paddingLeft: 38 }}
          value={q}
          onChange={(e) => onQ(e.target.value)}
          placeholder="Find a comment, person or ad"
          aria-label="Find a comment, person or ad"
        />
      </label>

      <div className="nkg-side">
        {STATUSES.map((s) => (
          <button
            key={s.value}
            type="button"
            className="nkg-chip"
            aria-pressed={status === s.value}
            onClick={() => onStatus(s.value)}
          >
            {s.label}
            {s.value === 'unreplied' && data?.unreplied != null && <i>{num(data.unreplied)}</i>}
          </button>
        ))}
        {canManage && (
          <button type="button" className="nkg-chip" onClick={onRefresh} disabled={refreshing}>
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
            {refreshing ? 'Checking' : 'Check now'}
          </button>
        )}
      </div>

      {(platformOptions.length > 1 || platform !== 'all') && (
        <div className="nkg-side">
          <button type="button" className="nkg-chip" aria-pressed={platform === 'all'} onClick={() => onPlatform('all')}>
            Everywhere
          </button>
          {platformOptions.map((o) => (
            <button
              key={o.value}
              type="button"
              className="nkg-chip"
              aria-pressed={platform === o.value}
              onClick={() => onPlatform(o.value)}
            >
              {o.label}
              {o.count != null && o.count > 0 && <i>{num(o.count)}</i>}
            </button>
          ))}
        </div>
      )}

      {loading && !data ? (
        <div className="nk-stack">
          <Skel />
          <Skel />
          <Skel />
        </div>
      ) : data && !data.hasAccounts ? (
        <section className="nk-card">
          <p className="nkg-say">Connect Facebook, Instagram, TikTok or YouTube.</p>
          <p className="nk-muted" style={{ padding: '6px 4px 12px' }}>
            Facebook Pages and Instagram connect in Settings. TikTok ad accounts and YouTube channels connect in
            Growth.
          </p>
          {canManage && (
            <div className="nkg-row nkg-wrap">
              <Link href="/settings/facebook-instagram" className="nkg-btn">
                Facebook and Instagram
              </Link>
              <Link href="/growth/connections" className="nkg-btn">
                TikTok and YouTube
              </Link>
            </div>
          )}
        </section>
      ) : data && data.rows.length === 0 ? (
        <section className="nk-card">
          {q || status !== 'all' ? (
            <>
              <p className="nkg-say">{status === 'unreplied' && !q ? 'Nothing waits for you.' : 'Nothing matches.'}</p>
              <button
                type="button"
                className="nkg-btn"
                style={{ marginTop: 12 }}
                onClick={() => {
                  onQ('');
                  onStatus('all');
                }}
              >
                Show all comments
              </button>
            </>
          ) : (
            <>
              <p className="nkg-say">No comments yet.</p>
              <p className="nk-muted" style={{ padding: '6px 4px 0' }}>
                New comments on your posts and ads show up here.
              </p>
            </>
          )}
        </section>
      ) : (
        <div className="nk-stack">
          {data?.rows.map((c) => renderRow(c))}
          {pages > 1 && (
            <div className="nkg-pager">
              <button type="button" className="nkg-btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>
                Back
              </button>
              <span>
                Page {page} of {pages}
              </span>
              <button type="button" className="nkg-btn" disabled={page >= pages} onClick={() => onPage(page + 1)}>
                Next
              </button>
            </div>
          )}
        </div>
      )}
      <p className="nk-muted nk-sm" style={{ padding: '0 4px' }}>
        Facebook and Instagram arrive live. TikTok and YouTube are checked every 10 minutes.
      </p>
    </div>
  );
}
