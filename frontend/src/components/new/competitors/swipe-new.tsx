'use client';

import { Search } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { ANGLE_LABEL, type CiAd, type SwipeQuery } from '@/lib/competitors';
import { AdCard } from '@/components/competitors/shared';

/** New design: the ad swipe file. The page owns the query, the rows and the requests. */

const LABELS: Array<[string, string]> = [
  ['', 'All live'],
  ['proven', 'Proven'],
  ['scaling', 'Scaling'],
  ['testing', 'Testing'],
];

export function SwipeNew({
  q,
  text,
  onText,
  onSet,
  rows,
  total,
  angles,
  comps,
  onMore,
  onAdChange,
}: {
  q: SwipeQuery;
  text: string;
  onText: (v: string) => void;
  onSet: (patch: Partial<SwipeQuery>) => void;
  rows: CiAd[] | null;
  total: number;
  angles: string[];
  comps: Array<{ id: number; name: string }>;
  onMore: () => void;
  onAdChange: (a: CiAd) => void;
}) {
  return (
    <div className="nkq-stack">
      <p className="nkq-say nkq-muted">
        Every competitor ad, strongest first. Strength = days running + copies + new versions of the same idea (no brand can see another brand&apos;s spend). Save the ones worth learning from.
      </p>

      <label className="nkq-row" style={{ position: 'relative' }}>
        <Search size={18} className="nkq-muted" style={{ position: 'absolute', left: 14, pointerEvents: 'none' }} />
        <input className="nkq-field" style={{ paddingLeft: 42 }} value={text} onChange={(e) => onText(e.target.value)} placeholder="Search ad copy" aria-label="Search ad copy" />
      </label>

      <div className="nkq-chips">
        <select className="nkq-chip" value={q.competitorId ?? ''} onChange={(e) => onSet({ competitorId: e.target.value ? Number(e.target.value) : undefined })} aria-label="Competitor">
          <option value="">All competitors</option>
          {comps.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className="nkq-chip" value={q.sort} onChange={(e) => onSet({ sort: e.target.value as SwipeQuery['sort'] })} aria-label="Sort">
          <option value="strength">Strongest</option>
          <option value="days">Running longest</option>
          <option value="newest">Newest</option>
        </select>
        <i aria-hidden />
        {LABELS.map(([k, label]) => (
          <button key={k} type="button" className="nkq-chip" aria-pressed={!q.saved && (q.label ?? '') === k} onClick={() => onSet({ label: k || undefined, saved: false, active: true })}>
            {label}
          </button>
        ))}
        <button type="button" className="nkq-chip" aria-pressed={!!q.saved} onClick={() => onSet({ saved: true, label: undefined, active: undefined })}>
          Saved
        </button>
      </div>

      {angles.length > 0 && (
        <div className="nkq-chips" role="group" aria-label="Angle">
          {angles.map((a) => (
            <button key={a} type="button" className="nkq-chip" aria-pressed={q.angle === a} onClick={() => onSet({ angle: q.angle === a ? undefined : a })}>
              {ANGLE_LABEL[a] ?? a}
            </button>
          ))}
        </div>
      )}

      {rows == null ? (
        <div className="nkq-ads">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-80 w-full" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <section className="nk-card">
          <p className="nkq-name">{q.saved ? 'Nothing saved yet' : 'No ads found'}</p>
          <p className="nkq-say nkq-muted" style={{ marginTop: 4 }}>
            Ads are read once a day for competitors that have a Facebook page. Angles appear once ads are explained (the strongest are explained automatically each day).
          </p>
        </section>
      ) : (
        <>
          <p className="nkq-sm nkq-muted">
            Showing <b className="nk-code" style={{ fontSize: 17, color: 'var(--nf-ink)' }}>{rows.length}</b> of {total}
          </p>
          <div className="nkq-ads">
            {rows.map((a) => (
              <AdCard key={a.id} ad={a} showCompetitor onChange={onAdChange} />
            ))}
          </div>
          {rows.length < total && (
            <button type="button" className="nkq-btn" style={{ alignSelf: 'center' }} onClick={onMore}>
              Show more ({total - rows.length})
            </button>
          )}
        </>
      )}
    </div>
  );
}
