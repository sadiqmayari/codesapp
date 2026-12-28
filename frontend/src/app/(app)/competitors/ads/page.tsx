'use client';

import { useEffect, useState } from 'react';
import { Megaphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonCards } from '@/components/ui/skeleton';
import { SearchInput } from '@/components/ui/search-input';
import { useDebouncedValue, useLatestRequest } from '@/lib/use-list-query';
import { cn } from '@/lib/utils';
import { ANGLE_LABEL, getOverview, listAds, type CiAd, type SwipeQuery } from '@/lib/competitors';
import { AdCard } from '@/components/competitors/shared';
import { useDesign } from '@/lib/design';
import { SwipeNew } from '@/components/new/competitors/swipe-new';

const LABELS: Array<[string, string]> = [
  ['', 'All live'],
  ['proven', 'Proven'],
  ['scaling', 'Scaling'],
  ['testing', 'Testing'],
];

export default function CompetitorAdsPage() {
  const design = useDesign();
  const [q, setQ] = useState<SwipeQuery>({ sort: 'strength', active: true });
  const [text, setText] = useState('');
  const dq = useDebouncedValue(text, 300);
  const [rows, setRows] = useState<CiAd[] | null>(null);
  const [total, setTotal] = useState(0);
  const [angles, setAngles] = useState<string[]>([]);
  const [comps, setComps] = useState<Array<{ id: number; name: string }>>([]);
  const run = useLatestRequest();

  useEffect(() => {
    getOverview()
      .then((o) => setComps(o.competitors.map((c) => ({ id: c.id, name: c.name }))))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    run((signal) => listAds({ ...q, q: dq.trim() || undefined }, signal))
      .then((r) => {
        if (!r) return;
        setRows((prev) => (q.page && q.page > 1 && prev ? [...prev, ...r.rows] : r.rows));
        setTotal(r.total);
        setAngles(r.angles);
      })
      .catch(() => setRows((p) => p ?? []));
  }, [q, dq, run]);

  const set = (patch: Partial<SwipeQuery>) => setQ((p) => ({ ...p, ...patch, page: 1 }));
  const chip = (active: boolean) => cn('rounded-full border px-2.5 py-1 text-xs font-semibold', active ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line text-muted hover:text-ink');

  if (design === 'new')
    return (
      <SwipeNew
        q={q}
        text={text}
        onText={setText}
        onSet={set}
        rows={rows}
        total={total}
        angles={angles}
        comps={comps}
        onMore={() => setQ((p) => ({ ...p, page: (p.page ?? 1) + 1 }))}
        onAdChange={(n) => setRows((p) => (p ?? []).map((x) => (x.id === n.id ? n : x)))}
      />
    );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Every competitor ad, strongest first. Strength = days running + copies + new versions of the same idea (no brand can see another brand&apos;s spend). Save the ones worth learning from.</p>
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={text} onChange={setText} placeholder="Search ad copy" className="w-full sm:w-64" />
        <select className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm" value={q.competitorId ?? ''} onChange={(e) => set({ competitorId: e.target.value ? Number(e.target.value) : undefined })} aria-label="Competitor">
          <option value="">All competitors</option>
          {comps.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm" value={q.sort} onChange={(e) => set({ sort: e.target.value as SwipeQuery['sort'] })} aria-label="Sort">
          <option value="strength">Strongest</option>
          <option value="days">Running longest</option>
          <option value="newest">Newest</option>
        </select>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {LABELS.map(([k, label]) => (
          <button key={k} className={chip(!q.saved && (q.label ?? '') === k)} onClick={() => set({ label: k || undefined, saved: false, active: true })}>
            {label}
          </button>
        ))}
        <button className={chip(!!q.saved)} onClick={() => set({ saved: true, label: undefined, active: undefined })}>
          Saved
        </button>
        <span className="mx-1 w-px bg-line" />
        {angles.map((a) => (
          <button key={a} className={chip(q.angle === a)} onClick={() => set({ angle: q.angle === a ? undefined : a })}>
            {ANGLE_LABEL[a] ?? a}
          </button>
        ))}
      </div>
      {rows == null ? (
        <SkeletonCards count={8} />
      ) : rows.length === 0 ? (
        <EmptyState icon={Megaphone} title={q.saved ? 'Nothing saved yet' : 'No ads found'} description="Ads are read once a day for competitors that have a Facebook page. Angles appear once ads are explained (the strongest are explained automatically each day)." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {rows.map((a) => (
              <AdCard key={a.id} ad={a} showCompetitor onChange={(n) => setRows((p) => (p ?? []).map((x) => (x.id === n.id ? n : x)))} />
            ))}
          </div>
          {rows.length < total && (
            <div className="flex justify-center">
              <Button variant="secondary" onClick={() => setQ((p) => ({ ...p, page: (p.page ?? 1) + 1 }))}>
                Show more ({total - rows.length})
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
