'use client';

import Link from 'next/link';
import { Plus, Search } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import type { Suggestion } from '@/lib/competitors';
import { ago } from '@/components/competitors/shared';
import { Logo } from './parts';

/** New design: Discover. The page owns the suggestions and the requests. */
export function DiscoverNew({
  rows,
  keywords,
  running,
  busy,
  onRun,
  onAct,
}: {
  rows: Suggestion[] | null;
  keywords: string[];
  running: boolean;
  busy: number | null;
  onRun: () => void;
  onAct: (s: Suggestion, kind: 'add' | 'ignore') => void;
}) {
  return (
    <div className="nkq-stack">
      <div className="nkq-row between top">
        <p className="nkq-say nkq-muted">
          Brands running ads for the same products as you, found in the Facebook ad library once a week.{' '}
          {keywords.length ? `Searching: ${keywords.join(', ')}.` : 'Keywords are taken from your best sellers — set your own in '}
          {!keywords.length && <Link href="/competitors/settings" style={{ fontWeight: 700, color: 'var(--nk-move-text)' }}>Settings</Link>}
        </p>
        <button type="button" className="nkq-btn go nkq-only-wide" onClick={onRun} disabled={running}>
          <Search size={17} /> {running ? 'Searching…' : 'Search now'}
        </button>
      </div>

      {rows == null ? (
        <div className="nkq-grid">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <section className="nk-card">
          <p className="nkq-name">No suggestions waiting</p>
          <p className="nkq-say nkq-muted" style={{ marginTop: 4 }}>Run a search, or wait for the weekly one. Brands you already track or ignored are never suggested again.</p>
        </section>
      ) : (
        <div className="nkq-grid">
          {rows.map((s) => (
            <section key={s.id} className="nk-card">
              <div className="nkq-row">
                <Logo name={s.name} />
                <div className="nkq-grow">
                  <span className="nkq-name nkq-cut">{s.name}</span>
                  <span className="nkq-sm nkq-muted nkq-cut" style={{ display: 'block' }}>
                    {s.website ?? 'no website found'} · found {ago(s.at)}
                  </span>
                </div>
              </div>
              <p style={{ marginTop: 10, fontSize: 15.5 }}>{s.reason}</p>
              {s.sample?.copy && (
                <p className="nkq-note nkq-cut3" style={{ marginTop: 8 }}>
                  “{s.sample.copy}”
                </p>
              )}
              <div className="nkq-row wrap" style={{ marginTop: 12 }}>
                <button type="button" className="nkq-btn go" onClick={() => onAct(s, 'add')} disabled={busy === s.id}>
                  <Plus size={17} /> Track
                </button>
                <button type="button" className="nkq-btn quiet" onClick={() => onAct(s, 'ignore')} disabled={busy === s.id}>
                  Not a competitor
                </button>
                {s.fbPage && (
                  <a className="nkq-a" style={{ marginLeft: 'auto' }} href={`https://www.facebook.com/ads/library/?view_all_page_id=${s.fbPage}`} target="_blank" rel="noreferrer">
                    See their ads
                  </a>
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="nkq-foot">
        <button type="button" className="nkq-btn go full" onClick={onRun} disabled={running}>
          <Search size={19} /> {running ? 'Searching…' : 'Search now'}
        </button>
      </div>
    </div>
  );
}
