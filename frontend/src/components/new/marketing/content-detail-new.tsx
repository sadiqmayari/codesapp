'use client';

// One piece of content, new design: the file (beside its reference), what
// state it is in, and the one next step pinned at the bottom. The page
// (app/(app)/content/[id]/page.tsx) keeps the data, the dialogs and every
// request; this file only draws.

import { useRef } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2, Maximize2, Play } from 'lucide-react';
import { fmtDateTime } from '@/lib/utils';
import {
  drivePreviewUrl,
  driveThumbUrl,
  type Assignee,
  type ContentEvent,
  type ContentItem,
} from '@/lib/content';

const STATUS: Record<string, { word: string; tone: string }> = {
  planned: { word: 'Planned', tone: '' },
  uploaded: { word: 'Uploaded', tone: 'move' },
  in_review: { word: 'Waits for a yes', tone: 'wait' },
  needs_changes: { word: 'Needs changes', tone: 'wait' },
  approved: { word: 'Approved', tone: 'go' },
  published: { word: 'Posted', tone: 'go' },
  rejected: { word: 'Said no', tone: 'stop' },
};

const EVENT_WORD: Record<string, string> = {
  created: 'made this',
  planned: 'planned this',
  assigned: 'gave it to someone',
  reassigned: 'gave it to someone else',
  uploaded: 'uploaded the file',
  resubmitted: 'uploaded a new version',
  approved: 'approved it',
  needs_changes: 'asked for changes',
  rejected: 'said no',
  scheduled: 'changed the dates',
  published: 'marked it as posted',
  reference: 'added a reference',
};

export function ContentDetailNew({
  item,
  events,
  assignees,
  brand,
  canReview,
  canManage,
  canPost,
  busy,
  uploading,
  playing,
  onPlay,
  onView,
  feedback,
  onFeedback,
  scheduledLocal,
  deadlineLocal,
  onAssign,
  onReview,
  onSchedule,
  onPublish,
  onOpenComposer,
  onPickMedia,
  onPickReference,
  onDropReference,
  onDelete,
}: {
  item: ContentItem;
  events: ContentEvent[];
  assignees: Assignee[];
  /** Brand picker (marketing plan on, several brands). */
  brand?: React.ReactNode;
  canReview: boolean;
  canManage: boolean;
  canPost: boolean;
  busy: boolean;
  uploading: boolean;
  playing: boolean;
  onPlay: () => void;
  onView: (fileId: string, type: 'image' | 'video' | null) => void;
  feedback: string;
  onFeedback: (v: string) => void;
  scheduledLocal: string;
  deadlineLocal: string;
  onAssign: (value: string) => void;
  onReview: (d: 'approved' | 'needs_changes' | 'rejected') => void;
  onSchedule: (patch: { scheduledPublishAt?: string | null; deadline?: string | null }) => void;
  onPublish: () => void;
  onOpenComposer: () => void;
  onPickMedia: (f: File | null) => void;
  onPickReference: (f: File | null) => void;
  onDropReference: () => void;
  onDelete: () => void;
}) {
  const mediaInput = useRef<HTMLInputElement>(null);
  const refInput = useRef<HTMLInputElement>(null);
  const st = STATUS[item.status] ?? { word: item.status, tone: '' };
  const fileId = item.drive_file_id;
  const refId = item.reference_drive_file_id;
  const late = !!item.deadline && item.status !== 'published' && new Date(item.deadline) < new Date();
  const assigneeName =
    assignees.find((a) => a.id === item.assignee_user_id)?.name ??
    (item.assignee_user_id ? `User #${item.assignee_user_id}` : 'Nobody yet');
  const waitsForYes = item.status === 'uploaded' || item.status === 'in_review';

  // The one next step for this person, pinned at the bottom.
  let main: { label: string; tone: string; run: () => void; disabled?: boolean } | null = null;
  if (!fileId) {
    main = { label: uploading ? 'Uploading' : 'Upload the file', tone: 'ink', run: () => mediaInput.current?.click(), disabled: uploading };
  } else if (item.status === 'needs_changes') {
    main = { label: uploading ? 'Uploading' : 'Upload the new version', tone: 'ink', run: () => mediaInput.current?.click(), disabled: uploading };
  } else if (waitsForYes && canReview) {
    main = { label: 'Approve', tone: 'go', run: () => onReview('approved'), disabled: busy };
  } else if (item.status === 'approved' && canManage) {
    main = canPost
      ? { label: 'Post to Facebook and Instagram', tone: 'go', run: onOpenComposer, disabled: busy }
      : { label: 'Mark as posted', tone: 'ink', run: onPublish, disabled: busy };
  }

  const mainIsApprove = !!fileId && item.status !== 'needs_changes' && waitsForYes && canReview;

  return (
    <div className="nk-page nkg-page" style={{ maxWidth: 1040 }}>
      <input
        ref={mediaInput}
        type="file"
        accept="image/*,video/*"
        hidden
        onChange={(e) => {
          onPickMedia(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />
      <input
        ref={refInput}
        type="file"
        accept="image/*,video/*"
        hidden
        onChange={(e) => {
          onPickReference(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />

      <div className="nkg-row">
        <Link href="/content" className="nkg-icon" aria-label="Back to content">
          <ArrowLeft size={20} />
        </Link>
        <span className="nk-muted nk-sm nkg-grow">Content</span>
        <span className={`nkg-tag ${st.tone}`}>{st.word}</span>
      </div>
      <h1 className="nkg-q" style={{ fontSize: 24, overflowWrap: 'anywhere' }}>{item.title}</h1>

      <div className="nkg-detail">
        <div className="nk-stack">
          <div className={`nkg-stages2${refId ? ' two' : ''}`}>
            <figure>
              <figcaption>The file</figcaption>
              <div className="nkg-stage">
                {!fileId ? (
                  <span className="nkg-stage-none">
                    No file yet
                    {item.planned_media_type ? (
                      <small>{item.planned_media_type === 'video' ? 'A video is planned' : 'A picture is planned'}</small>
                    ) : null}
                  </span>
                ) : item.media_type === 'image' ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={driveThumbUrl(fileId, 1200)} alt={item.title} />
                ) : playing ? (
                  <iframe src={drivePreviewUrl(fileId)} allow="autoplay" allowFullScreen title={item.title} />
                ) : (
                  <button type="button" onClick={onPlay} aria-label="Play the video">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={driveThumbUrl(fileId, 1200)} alt={item.title} />
                    <span className="nkg-play">
                      <Play size={20} />
                    </span>
                  </button>
                )}
                {fileId && (
                  <button
                    type="button"
                    className="nkg-stage-big"
                    onClick={() => onView(fileId, item.media_type)}
                    aria-label="See the file full size"
                  >
                    <Maximize2 size={18} />
                  </button>
                )}
              </div>
            </figure>
            {refId && (
              <figure>
                <figcaption>The reference</figcaption>
                <div className="nkg-stage">
                  {item.reference_media_type === 'video' ? (
                    <iframe src={drivePreviewUrl(refId)} allow="autoplay" allowFullScreen title="Reference" />
                  ) : (
                    <button type="button" onClick={() => onView(refId, 'image')} aria-label="See the reference full size">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={driveThumbUrl(refId, 1200)} alt="Reference" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="nkg-stage-big"
                    onClick={() => onView(refId, item.reference_media_type)}
                    aria-label="See the reference full size"
                  >
                    <Maximize2 size={18} />
                  </button>
                </div>
              </figure>
            )}
          </div>
          {item.caption && (
            <section className="nk-card">
              <div className="nk-card-h">
                <h2>Words and brief</h2>
              </div>
              <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.caption}</p>
            </section>
          )}
        </div>

        <div className="nk-stack">
          {item.review_feedback && (
            <div className={`nkg-note ${item.status === 'rejected' ? 'stop' : 'wait'}`}>
              <b>What the reviewer said</b>
              <p style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{item.review_feedback}</p>
            </div>
          )}
          {item.status === 'needs_changes' && fileId && (
            <p className="nkg-note">
              Made the changes? Upload the new version. It replaces the old file in Drive and goes back for a yes.
            </p>
          )}

          {canReview && (
            <section className="nk-card">
              <div className="nk-card-h">
                <h2>Your answer</h2>
              </div>
              <textarea
                className="nkg-inp"
                rows={3}
                value={feedback}
                onChange={(e) => onFeedback(e.target.value)}
                placeholder="What should change? Needed when you ask for changes."
                aria-label="What should change"
              />
              <div className="nkg-row nkg-wrap" style={{ marginTop: 10 }}>
                {!mainIsApprove && (
                  <button type="button" className="nkg-btn" disabled={busy} onClick={() => onReview('approved')}>
                    Approve
                  </button>
                )}
                <button type="button" className="nkg-btn" disabled={busy} onClick={() => onReview('needs_changes')}>
                  Ask for changes
                </button>
                <button type="button" className="nkg-btn stop" disabled={busy} onClick={() => onReview('rejected')}>
                  Say no
                </button>
              </div>
            </section>
          )}

          <section className="nk-card nk-flush nkg-kv">
            <div>
              <span>Kind</span>
              <span>{item.media_type === 'video' ? 'Video' : item.media_type === 'image' ? 'Picture' : 'No file yet'}</span>
            </div>
            {item.platform && (
              <div>
                <span>For</span>
                <span style={{ textTransform: 'capitalize' }}>{item.platform}</span>
              </div>
            )}
            <div>
              <span>Made</span>
              <span>{fmtDateTime(item.created_at)}</span>
            </div>
            {item.reviewed_at && (
              <div>
                <span>Answered</span>
                <span>{fmtDateTime(item.reviewed_at)}</span>
              </div>
            )}
            {!canManage && (
              <div>
                <span>Who makes it</span>
                <span>{assigneeName}</span>
              </div>
            )}
          </section>

          {canManage && (
            <label className="nkg-field">
              <span>Who makes it</span>
              <select
                className="nkg-inp"
                value={item.assignee_user_id ?? ''}
                disabled={busy}
                onChange={(e) => onAssign(e.target.value)}
              >
                <option value="">Nobody yet</option>
                {assignees.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.role.replace(/_/g, ' ')})
                  </option>
                ))}
              </select>
            </label>
          )}
          {brand}

          <div className="nkg-two">
            <label className="nkg-field">
              <span>Goes out on</span>
              <input
                key={`s${scheduledLocal}`}
                type="datetime-local"
                className="nkg-inp"
                defaultValue={scheduledLocal}
                onBlur={(e) => {
                  if (e.target.value !== scheduledLocal)
                    onSchedule({ scheduledPublishAt: e.target.value ? new Date(e.target.value).toISOString() : null });
                }}
              />
            </label>
            <label className="nkg-field">
              <span>{late ? 'Due, now late' : 'Due'}</span>
              <input
                key={`d${deadlineLocal}`}
                type="datetime-local"
                className="nkg-inp"
                defaultValue={deadlineLocal}
                onBlur={(e) => {
                  if (e.target.value !== deadlineLocal)
                    onSchedule({ deadline: e.target.value ? new Date(e.target.value).toISOString() : null });
                }}
              />
            </label>
          </div>
          {late && <p className="nkg-note stop">This piece is late.</p>}

          {canManage && (
            <section className="nk-card">
              <div className="nk-card-h">
                <h2>Reference</h2>
              </div>
              <p className="nk-muted nk-sm" style={{ marginBottom: 10 }}>
                {refId ? 'Shown beside the file so you can compare.' : 'A picture or video that shows what you want. Not needed.'}
              </p>
              <div className="nkg-row nkg-wrap">
                <button type="button" className="nkg-btn" disabled={uploading} onClick={() => refInput.current?.click()}>
                  {uploading && <Loader2 size={16} className="animate-spin" />}
                  {refId ? 'Change the reference' : 'Add a reference'}
                </button>
                {refId && (
                  <button type="button" className="nkg-btn stop" disabled={busy} onClick={onDropReference}>
                    Remove
                  </button>
                )}
              </div>
            </section>
          )}

          {canManage && (
            <div className="nkg-row nkg-wrap">
              {item.status === 'approved' && canPost && fileId && (
                <button type="button" className="nkg-btn" disabled={busy} onClick={onPublish}>
                  Mark as posted
                </button>
              )}
              <button type="button" className="nkg-btn stop" disabled={busy} onClick={onDelete}>
                Delete this piece
              </button>
            </div>
          )}

          <section className="nk-card">
            <div className="nk-card-h">
              <h2>What happened</h2>
            </div>
            {events.length === 0 ? (
              <p className="nk-muted">Nothing yet.</p>
            ) : (
              <ol className="nkg-log">
                {events.map((ev) => (
                  <li key={ev.id}>
                    <span>
                      <b>{ev.actor_name ?? 'Someone'}</b> {EVENT_WORD[ev.type] ?? ev.type}
                      {ev.detail && ev.type === 'needs_changes' ? `: ${ev.detail}` : ''}
                    </span>
                    <small>{fmtDateTime(ev.created_at)}</small>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

      {main && (
        <div className="nkg-foot keep">
          <button type="button" className={`nkg-btn big ${main.tone}`} disabled={main.disabled} onClick={main.run}>
            {(uploading || busy) && <Loader2 size={18} className="animate-spin" />}
            {main.label}
          </button>
        </div>
      )}
    </div>
  );
}
