'use client';

// Content board, new design: what is waiting, the path every piece walks
// (planned -> posted) with a count at each stop, campaigns with their
// progress, and the pieces as tiles. The page (app/(app)/content/page.tsx)
// keeps the data, the dialogs and every request; this file only draws.

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Play, Search } from 'lucide-react';
import { ContentMediaViewer } from '@/components/content/media-viewer';
import { fmtDate } from '@/lib/utils';
import {
  driveThumbUrl,
  type Assignee,
  type ContentCollection,
  type ContentItem,
  type ContentStats,
  type DriveStatus,
} from '@/lib/content';
import { num, pctOf } from './parts';

const STAGES: Array<{ key: string; label: string }> = [
  { key: 'planned', label: 'Planned' },
  { key: 'uploaded', label: 'Uploaded' },
  { key: 'in_review', label: 'In review' },
  { key: 'needs_changes', label: 'Changes' },
  { key: 'approved', label: 'Approved' },
  { key: 'published', label: 'Posted' },
];

const STATUS: Record<string, { word: string; cls: string }> = {
  planned: { word: 'Planned', cls: '' },
  uploaded: { word: 'Uploaded', cls: '' },
  in_review: { word: 'Waits for a yes', cls: 'w' },
  needs_changes: { word: 'Needs changes', cls: 'w' },
  approved: { word: 'Approved', cls: '' },
  published: { word: 'Posted', cls: '' },
  rejected: { word: 'Said no', cls: 's' },
};

function isLate(it: ContentItem): boolean {
  return !!it.deadline && it.status !== 'published' && new Date(it.deadline) < new Date();
}

function Tile({ item, sub }: { item: ContentItem; sub: string | null }) {
  const [viewRef, setViewRef] = useState(false);
  const st = STATUS[item.status] ?? { word: item.status, cls: '' };
  const late = isLate(item);
  const expected = !item.drive_file_id ? item.planned_media_type : null;
  return (
    <Link href={`/content/${item.id}`} className="nkg-tile">
      {item.drive_file_id ? (
        <span className="nkg-pic">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={driveThumbUrl(item.drive_file_id)} alt={item.title} loading="lazy" />
          {item.media_type === 'video' && (
            <span className="nkg-play">
              <Play size={18} />
            </span>
          )}
          <span className={`nkg-badge ${st.cls}`}>{st.word}</span>
          {item.reference_drive_file_id && <RefCorner item={item} onOpen={() => setViewRef(true)} />}
        </span>
      ) : (
        <span className="nkg-pic none">
          <span>
            No file yet
            {expected ? <><br />{expected === 'video' ? 'A video is planned' : 'A picture is planned'}</> : null}
          </span>
          <span className={`nkg-badge ${st.cls}`}>{st.word}</span>
          {item.reference_drive_file_id && <RefCorner item={item} onOpen={() => setViewRef(true)} />}
        </span>
      )}
      {viewRef && item.reference_drive_file_id && (
        <span
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <ContentMediaViewer
            fileId={item.reference_drive_file_id}
            mediaType={item.reference_media_type}
            onClose={() => setViewRef(false)}
          />
        </span>
      )}
      <b className="nk-cut2">{item.title}</b>
      {sub && <small className="nk-cut">{sub}</small>}
      {item.deadline && item.status !== 'published' && (
        <small className={late ? 'late' : undefined}>
          {late ? `Late, was due ${fmtDate(item.deadline)}` : `Due ${fmtDate(item.deadline)}`}
        </small>
      )}
      {item.scheduled_publish_at && item.status !== 'published' && (
        <small>Goes out {fmtDate(item.scheduled_publish_at)}</small>
      )}
    </Link>
  );
}

/** The brief picture in the corner of a tile. Opens the viewer, not the piece. */
function RefCorner({ item, onOpen }: { item: ContentItem; onOpen: () => void }) {
  return (
    <span
      role="button"
      tabIndex={0}
      className="nkg-ref"
      title="See the reference"
      aria-label="See the reference"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onOpen();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          onOpen();
        }
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={driveThumbUrl(item.reference_drive_file_id as string, 240)}
        alt="Reference"
        loading="lazy"
        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
      />
    </span>
  );
}

export function ContentBoardNew({
  items,
  collections,
  assignees,
  stats,
  drive,
  loading,
  canManage,
  canManageDrive,
  driveReady,
  filter,
  onFilter,
  query,
  onQuery,
  onPlan,
  onUpload,
  onNewCampaign,
  onEditCampaign,
  onConnectDrive,
}: {
  items: ContentItem[];
  collections: ContentCollection[];
  assignees: Assignee[];
  stats: ContentStats | null;
  drive: DriveStatus | null;
  loading: boolean;
  canManage: boolean;
  canManageDrive: boolean;
  driveReady: boolean;
  filter: string;
  onFilter: (f: string) => void;
  query: string;
  onQuery: (q: string) => void;
  onPlan: (collectionId?: number) => void;
  onUpload: () => void;
  onNewCampaign: () => void;
  onEditCampaign?: (c: ContentCollection) => void;
  onConnectDrive: () => void;
}) {
  // '' = everything, 'none' = pieces in no campaign, else a campaign id.
  const [group, setGroup] = useState('');

  const campaigns = useMemo(
    () => collections.filter((c) => c.kind === 'campaign' && c.status === 'active'),
    [collections],
  );
  const folderName = useMemo(() => {
    const m = new Map<number, string>();
    collections.forEach((c) => {
      if (c.kind === 'folder') m.set(c.id, c.name);
    });
    return m;
  }, [collections]);
  const byCampaign = useMemo(() => {
    const ids = new Set(campaigns.map((c) => c.id));
    const m = new Map<number, ContentItem[]>();
    items.forEach((it) => {
      if (it.collection_id && ids.has(it.collection_id)) {
        const arr = m.get(it.collection_id) ?? [];
        arr.push(it);
        m.set(it.collection_id, arr);
      }
    });
    return m;
  }, [items, campaigns]);
  const loose = useMemo(
    () => items.filter((it) => !it.collection_id || folderName.has(it.collection_id)),
    [items, folderName],
  );

  const nameOf = (uid: number | null) => (uid ? assignees.find((a) => a.id === uid)?.name ?? null : null);
  const subOf = (it: ContentItem) => {
    const parts = [
      it.platform,
      nameOf(it.assignee_user_id),
      it.collection_id ? folderName.get(it.collection_id) ?? null : null,
    ].filter(Boolean);
    return parts.length ? parts.join(' · ') : null;
  };

  const shownCampaigns = campaigns.filter(
    (c) =>
      (group === '' || group === String(c.id)) &&
      (canManage || (byCampaign.get(c.id)?.length ?? 0) > 0),
  );
  const showLoose = group === '' || group === 'none';
  const filtered = !!query.trim() || filter !== 'all';
  const waiting = stats?.byStatus['in_review'] ?? 0;
  const changes = stats?.byStatus['needs_changes'] ?? 0;
  const rejected = stats?.byStatus['rejected'] ?? 0;
  const nothing = items.length === 0 && shownCampaigns.length === 0;

  return (
    <div className="nk-page nkg-page">
      <div className="nk-head">
        <div>
          <h1>Content</h1>
          <p>Pictures and videos, from the plan to the post.</p>
        </div>
        <div className="nkg-row nkg-wrap">
          <Link href="/content/calendar" className="nkg-btn">
            Calendar
          </Link>
          {canManage && (
            <button type="button" className="nkg-btn" onClick={() => onPlan()}>
              Plan content
            </button>
          )}
        </div>
      </div>

      {canManageDrive && drive && !drive.connected && (
        <div className="nkg-note wait">
          <b>Connect Google Drive.</b> Files are kept in your own Drive, not on our servers.
          <div style={{ marginTop: 10 }}>
            <button type="button" className="nkg-btn" onClick={onConnectDrive}>
              Connect Google Drive
            </button>
          </div>
        </div>
      )}

      {stats && (
        <p className="nkg-say">
          {waiting > 0
            ? `${num(waiting)} ${waiting === 1 ? 'piece waits' : 'pieces wait'} for a yes.`
            : changes > 0
              ? `${num(changes)} ${changes === 1 ? 'piece needs' : 'pieces need'} changes.`
              : stats.total === 0
                ? 'Nothing planned yet.'
                : 'Nothing waits for a yes.'}
        </p>
      )}
      {stats && stats.overdue > 0 && (
        <p className="nkg-note stop">
          {num(stats.overdue)} {stats.overdue === 1 ? 'piece is' : 'pieces are'} late.
        </p>
      )}

      {stats && (
        <div className="nkg-stages" aria-label="Show one step">
          {STAGES.map((s) => {
            const n = stats.byStatus[s.key] ?? 0;
            return (
              <button
                key={s.key}
                type="button"
                className={n > 0 ? 'has' : undefined}
                aria-pressed={filter === s.key}
                onClick={() => onFilter(filter === s.key ? 'all' : s.key)}
              >
                <b>{num(n)}</b>
                <i />
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>
      )}

      <label className="nkg-row" style={{ position: 'relative' }}>
        <Search size={18} style={{ position: 'absolute', left: 12, color: 'var(--nf-muted)' }} />
        <input
          className="nkg-inp"
          style={{ paddingLeft: 38 }}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Find by title, words or place"
          aria-label="Find content"
        />
      </label>

      <div className="nkg-side">
        <button type="button" className="nkg-chip" aria-pressed={filter === 'all'} onClick={() => onFilter('all')}>
          All steps{stats ? <i>{num(stats.total)}</i> : null}
        </button>
        <button
          type="button"
          className="nkg-chip"
          aria-pressed={filter === 'rejected'}
          onClick={() => onFilter(filter === 'rejected' ? 'all' : 'rejected')}
        >
          Said no<i>{num(rejected)}</i>
        </button>
        <select
          className="nkg-chip"
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          aria-label="Show one campaign"
        >
          <option value="">All campaigns</option>
          {campaigns.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.name}
            </option>
          ))}
          <option value="none">In no campaign</option>
        </select>
        {canManage && (
          <button type="button" className="nkg-chip" onClick={onNewCampaign}>
            New campaign
          </button>
        )}
      </div>

      {loading ? (
        <div className="nkg-tiles">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="nk-skel" style={{ aspectRatio: '4 / 5' }} />
          ))}
        </div>
      ) : filtered && items.length === 0 ? (
        <section className="nk-card">
          <p className="nkg-say">Nothing matches.</p>
          <button
            type="button"
            className="nkg-btn"
            style={{ marginTop: 12 }}
            onClick={() => {
              onQuery('');
              onFilter('all');
            }}
          >
            Show everything
          </button>
        </section>
      ) : nothing ? (
        <section className="nk-card">
          <p className="nkg-say">No content yet.</p>
          {canManage && (
            <p className="nk-muted" style={{ padding: '6px 4px 0' }}>
              Plan a piece, or upload one that is ready.
            </p>
          )}
        </section>
      ) : (
        <>
          {shownCampaigns.map((c) => {
            const its = byCampaign.get(c.id) ?? [];
            const made = its.filter((i) => i.drive_file_id).length;
            return (
              <section key={c.id} className="nk-stack">
                <div className="nkg-camp">
                  <span className="nkg-grow">
                    <b style={{ overflowWrap: 'anywhere' }}>{c.name}</b>
                    <small>
                      {num(made)} of {num(its.length)} made
                      {c.launch_date ? ` · starts ${fmtDate(c.launch_date)}` : ''}
                    </small>
                    <span className="nkg-meter" style={{ display: 'block', marginTop: 6 }}>
                      <i style={{ width: `${pctOf(made, its.length)}%` }} />
                    </span>
                  </span>
                  {canManage && (
                    <span className="nkg-row nkg-camp-acts">
                      {onEditCampaign && (
                        <button type="button" className="nkg-btn quiet" onClick={() => onEditCampaign(c)}>
                          Change
                        </button>
                      )}
                      <button type="button" className="nkg-btn" onClick={() => onPlan(c.id)}>
                        Plan here
                      </button>
                    </span>
                  )}
                </div>
                {its.length === 0 ? (
                  <p className="nk-muted nk-sm" style={{ padding: '0 4px' }}>
                    Nothing in this campaign yet.
                  </p>
                ) : (
                  <div className="nkg-tiles">
                    {its.map((it) => (
                      <Tile key={it.id} item={it} sub={subOf(it)} />
                    ))}
                  </div>
                )}
              </section>
            );
          })}

          {showLoose && (
            <section className="nk-stack">
              {(shownCampaigns.length > 0 || group === 'none') && (
                <div className="nkg-sec">
                  <h2>In no campaign</h2>
                </div>
              )}
              {loose.length === 0 ? (
                <p className="nk-muted nk-sm" style={{ padding: '0 4px' }}>
                  Nothing outside a campaign.
                </p>
              ) : (
                <div className="nkg-tiles">
                  {loose.map((it) => (
                    <Tile key={it.id} item={it} sub={subOf(it)} />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {canManage && (
        <div className="nkg-foot">
          <button type="button" className="nkg-btn go big" onClick={onUpload} disabled={!driveReady}>
            {driveReady ? 'Upload a picture or video' : 'Connect Google Drive first'}
          </button>
        </div>
      )}
    </div>
  );
}
