'use client';

// Content calendar, new design: a list of days on a phone, the month grid on
// a wide screen. The page (app/(app)/content/calendar/page.tsx) keeps the
// data and the month; this file only draws.

import Link from 'next/link';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import type { ContentItem } from '@/lib/content';
import { num } from './parts';

const STATUS: Record<string, { word: string; tone: string }> = {
  planned: { word: 'Planned', tone: '' },
  uploaded: { word: 'Uploaded', tone: 'move' },
  in_review: { word: 'Waits for a yes', tone: 'wait' },
  needs_changes: { word: 'Needs changes', tone: 'wait' },
  approved: { word: 'Approved', tone: 'go' },
  published: { word: 'Posted', tone: 'go' },
  rejected: { word: 'Said no', tone: 'stop' },
};

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function ContentCalendarNew({
  label,
  cursor,
  cells,
  loading,
  onShift,
}: {
  label: string;
  cursor: Date;
  cells: { day: number | null; items: ContentItem[] }[];
  loading: boolean;
  onShift: (delta: number) => void;
}) {
  const busyDays = cells.filter((c) => c.day && c.items.length > 0);
  const total = busyDays.reduce((n, c) => n + c.items.length, 0);
  const today = new Date();
  const isToday = (d: number | null) =>
    d != null &&
    today.getFullYear() === cursor.getFullYear() &&
    today.getMonth() === cursor.getMonth() &&
    today.getDate() === d;
  const dayName = (d: number) =>
    new Date(cursor.getFullYear(), cursor.getMonth(), d).toLocaleDateString(undefined, {
      weekday: 'long',
      day: 'numeric',
    });

  return (
    <div className="nk-page nkg-page">
      <div className="nkg-row">
        <Link href="/content" className="nkg-icon" aria-label="Back to content">
          <ArrowLeft size={20} />
        </Link>
        <span className="nk-muted nk-sm nkg-grow">Content</span>
      </div>
      <div className="nk-head">
        <div>
          <h1>Calendar</h1>
          <p>What goes out on which day.</p>
        </div>
        <div className="nkg-row">
          <button type="button" className="nkg-icon" onClick={() => onShift(-1)} aria-label="Month before">
            <ChevronLeft size={20} />
          </button>
          <b style={{ minWidth: 130, textAlign: 'center' }}>{label}</b>
          <button type="button" className="nkg-icon" onClick={() => onShift(1)} aria-label="Month after">
            <ChevronRight size={20} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="nk-card">
          <div className="nk-skel" style={{ height: 220 }} />
        </div>
      ) : (
        <>
          <p className="nkg-say">
            {total === 0
              ? 'Nothing is planned for this month.'
              : `${num(total)} ${total === 1 ? 'piece goes' : 'pieces go'} out this month.`}
          </p>

          {/* phone: the days that have something */}
          <div className="nkg-cal-list nk-stack">
            {busyDays.map((c) => (
              <section key={c.day} className="nk-card nk-flush">
                <div className="nk-card-h">
                  <h2>
                    {dayName(c.day as number)}
                    {isToday(c.day) ? ' · today' : ''}
                  </h2>
                </div>
                {c.items.map((it) => {
                  const st = STATUS[it.status] ?? { word: it.status, tone: '' };
                  return (
                    <Link key={it.id} href={`/content/${it.id}`} className="nkg-cal-row">
                      <span className="nkg-grow nk-cut2">{it.title}</span>
                      <span className={`nkg-tag ${st.tone}`}>{st.word}</span>
                    </Link>
                  );
                })}
              </section>
            ))}
          </div>

          {/* wide screen: the month */}
          <div className="nkg-cal-grid">
            {DAYS.map((d) => (
              <div key={d} className="nkg-cal-h">
                {d}
              </div>
            ))}
            {cells.map((c, i) => (
              <div key={i} className={`nkg-cal-c${c.day ? '' : ' out'}${isToday(c.day) ? ' now' : ''}`}>
                {c.day && <span className="nk-code">{c.day}</span>}
                {c.items.map((it) => {
                  const st = STATUS[it.status] ?? { word: it.status, tone: '' };
                  return (
                    <Link key={it.id} href={`/content/${it.id}`} className={`nkg-tag ${st.tone}`} title={`${it.title} · ${st.word}`}>
                      <span className="nk-cut">{it.title}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
