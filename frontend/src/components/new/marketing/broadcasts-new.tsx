'use client';

// Broadcasts list + the story of one broadcast, new design. The page
// (app/(app)/broadcasts/page.tsx) keeps the data, the dialogs and every
// handler; this file only draws.

import Link from 'next/link';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { Broadcast, BroadcastAnalytics, BroadcastStatus } from '@/lib/crm-types';
import { fmtDateTime } from '@/lib/utils';
import { Reach, Skel, num, pctOf } from './parts';

type Filter = BroadcastStatus | 'all';

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'draft', label: 'Not sent yet' },
  { key: 'scheduled', label: 'Planned' },
  { key: 'sending', label: 'Going out' },
  { key: 'completed', label: 'Sent' },
  { key: 'failed', label: 'Failed' },
  { key: 'cancelled', label: 'Stopped' },
];

const STATUS: Record<BroadcastStatus, { word: string; tone: string }> = {
  draft: { word: 'Not sent yet', tone: '' },
  scheduled: { word: 'Planned', tone: 'wait' },
  sending: { word: 'Going out', tone: 'move' },
  completed: { word: 'Sent', tone: 'go' },
  failed: { word: 'Failed', tone: 'stop' },
  cancelled: { word: 'Stopped', tone: '' },
};

export function BroadcastTag({ status }: { status: BroadcastStatus }) {
  const s = STATUS[status] ?? { word: status, tone: '' };
  return <span className={`nkg-tag ${s.tone}`}>{s.word}</span>;
}

export function BroadcastsNew({
  rows,
  loading,
  filter,
  onFilter,
  searchInput,
  onSearch,
  searching,
  page,
  limit,
  onPage,
  onSend,
  onSchedule,
  onEdit,
  onCancel,
  onReport,
  onCopy,
}: {
  rows: Broadcast[];
  loading: boolean;
  filter: Filter;
  onFilter: (f: Filter) => void;
  searchInput: string;
  onSearch: (v: string) => void;
  searching: boolean;
  page: number;
  limit: number;
  onPage: (p: number) => void;
  onSend: (b: Broadcast) => void;
  onSchedule: (b: Broadcast) => void;
  onEdit: (b: Broadcast) => void;
  onCancel: (b: Broadcast) => void;
  onReport: (b: Broadcast) => void;
  onCopy: (b: Broadcast) => void;
}) {
  const filtered = searching || filter !== 'all';
  return (
    <div className="nk-page nkg-page">
      <div className="nk-head">
        <div>
          <h1>Broadcasts</h1>
          <p>One approved message to many customers.</p>
        </div>
      </div>

      <label className="nkg-row" style={{ position: 'relative' }}>
        <Search size={18} style={{ position: 'absolute', left: 12, color: 'var(--nf-muted)' }} />
        <input
          className="nkg-inp"
          style={{ paddingLeft: 38 }}
          value={searchInput}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Find a broadcast by name"
          aria-label="Find a broadcast by name"
        />
      </label>

      <div className="nkg-side">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className="nkg-chip"
            aria-pressed={filter === f.key}
            onClick={() => onFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="nk-stack">
          <Skel />
          <Skel />
          <Skel />
        </div>
      ) : rows.length === 0 ? (
        <section className="nk-card">
          {filtered ? (
            <>
              <p className="nkg-say">Nothing matches.</p>
              <p className="nk-muted" style={{ padding: '6px 4px 12px' }}>
                Try another name or another state.
              </p>
              <button
                type="button"
                className="nkg-btn"
                onClick={() => {
                  onSearch('');
                  onFilter('all');
                }}
              >
                Show all
              </button>
            </>
          ) : (
            <>
              <p className="nkg-say">No broadcasts yet.</p>
              <p className="nk-muted" style={{ padding: '6px 4px 0' }}>
                Pick a message Meta approved, choose who gets it, and send.
              </p>
            </>
          )}
        </section>
      ) : (
        <div className="nk-stack">
          {rows.map((b) => (
            <section key={b.id} className="nk-card nk-flush enter">
              <button type="button" className="nkg-bc" onClick={() => onReport(b)}>
                <span className="nkg-grow">
                  <span className="nkg-bc-t">{b.name}</span>
                  <small>
                    {b.status === 'scheduled' && b.scheduled_at
                      ? `Goes out ${fmtDateTime(b.scheduled_at)}`
                      : `Made ${fmtDateTime(b.created_at)}`}
                  </small>
                </span>
                <BroadcastTag status={b.status} />
                {b.status !== 'draft' && (
                  <Reach
                    sent={b.sent_count}
                    delivered={b.delivered_count}
                    read={b.read_count}
                    failed={b.failed_count}
                  />
                )}
              </button>
              <div className="nkg-acts">
                {b.status === 'draft' && (
                  <>
                    <button type="button" className="nkg-btn ink" onClick={() => onSend(b)}>
                      Send now
                    </button>
                    <button type="button" className="nkg-btn" onClick={() => onSchedule(b)}>
                      Plan a time
                    </button>
                    <button type="button" className="nkg-btn" onClick={() => onEdit(b)}>
                      Edit
                    </button>
                  </>
                )}
                <button type="button" className="nkg-btn" onClick={() => onReport(b)}>
                  How it went
                </button>
                <button type="button" className="nkg-btn" onClick={() => onCopy(b)}>
                  Copy
                </button>
                {['draft', 'scheduled', 'sending'].includes(b.status) && (
                  <button type="button" className="nkg-btn stop" onClick={() => onCancel(b)}>
                    Stop
                  </button>
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="nkg-pager">
        <span>Page {page}</span>
        <span className="nkg-row">
          <button
            type="button"
            className="nkg-btn"
            disabled={page <= 1}
            onClick={() => onPage(Math.max(1, page - 1))}
          >
            <ChevronLeft size={16} /> Back
          </button>
          <button
            type="button"
            className="nkg-btn"
            disabled={rows.length < limit}
            onClick={() => onPage(page + 1)}
          >
            Next <ChevronRight size={16} />
          </button>
        </span>
      </div>

      <div className="nkg-foot">
        <Link href="/broadcasts/new" className="nkg-btn go big">
          Write to your customers
        </Link>
      </div>
    </div>
  );
}

/** What happened to one broadcast, as a short story (inside the report dialog). */
export function BroadcastStory({ a }: { a: BroadcastAnalytics }) {
  const whole = Math.max(a.total, a.sent + a.failed, 1);
  const done = a.sent + a.failed;
  const rows: Array<{ n: number; b: string; s: string; bad?: boolean }> = [
    { n: a.total, b: 'People picked', s: 'Everyone this broadcast is for' },
    { n: a.sent, b: 'Sent', s: 'Left CodesApp for WhatsApp' },
    { n: a.delivered, b: 'Got it', s: 'Reached their phone' },
    { n: a.read, b: 'Read it', s: 'Opened the chat' },
  ];
  if (a.failed > 0) rows.push({ n: a.failed, b: 'Failed', s: 'WhatsApp could not deliver these', bad: true });
  return (
    <div className="nk-stack">
      <div className="nkg-row nkg-wrap">
        <BroadcastTag status={a.status} />
        {a.scheduledAt && <span className="nk-muted nk-sm">Planned for {fmtDateTime(a.scheduledAt)}</span>}
      </div>
      <div className="nk-card nk-flush nkg-fun">
        {rows.map((r) => (
          <div key={r.b} className={r.bad ? 'bad' : undefined}>
            <span className="nk-code">{num(r.n)}</span>
            <span>
              <b>{r.b}</b>
              <small>{r.s}</small>
            </span>
            <i style={{ width: `${pctOf(r.n, whole)}%` }} />
          </div>
        ))}
      </div>
      {a.total > 0 && (
        <p className="nk-muted nk-sm">
          {num(done)} of {num(a.total)} done.
        </p>
      )}
    </div>
  );
}
