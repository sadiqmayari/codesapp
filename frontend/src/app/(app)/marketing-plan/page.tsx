'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { ApiError } from '@/lib/api';
import { runsGrowth } from '@/lib/roles';
import { cn, zonedMonthString } from '@/lib/utils';
import { marketingPlanApi, type Scorecard } from '@/lib/marketing-plan';
import { ActiveMarker } from '@/components/motion/active-marker';
import { Seg } from '@/components/growth/targets/parts';
import { TargetsView } from '@/components/growth/targets/view';
import { ErrorNote } from '@/components/growth/ui';
import { CalendarView } from '@/components/marketing-plan/calendar';
import { LearningsView } from '@/components/marketing-plan/learnings';
import { ReviewView } from '@/components/marketing-plan/review';
import { ScorecardView } from '@/components/marketing-plan/scorecard';
import { SettingsSheet } from '@/components/marketing-plan/settings-sheet';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SkeletonCards } from '@/components/ui/skeleton';

type Tab = 'scorecard' | 'targets' | 'review' | 'calendar' | 'learnings';
const TABS: Array<[Tab, string]> = [['scorecard', 'Scorecard'], ['targets', 'Targets'], ['review', 'Review'], ['calendar', 'Calendar'], ['learnings', 'Learnings']];

/** Marketing plan: how the year's goals stand, what runs when, and what the team learned. */
export default function MarketingPlanPage() {
  const q = useSearchParams();
  const { user } = useAuth();
  // Targets show rupees, so only the people who run Growth get that tab.
  const seesTargets = runsGrowth(user?.role);
  const [picked, setTab] = useState<Tab>(() => TABS.find(([k]) => k === q.get('tab'))?.[0] ?? (q.get('event') ? 'calendar' : 'scorecard'));
  const tab: Tab = picked === 'targets' && !seesTargets ? 'scorecard' : picked;
  const [eventId, setEventId] = useState<number | null>(() => Number(q.get('event')) || null);
  const [month, setMonth] = useState(() => zonedMonthString());
  const year = Number(month.slice(0, 4));
  const [brandId, setBrandId] = useState(0);
  const [d, setD] = useState<Scorecard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [nonce, setNonce] = useState(0);
  const again = useCallback(() => setNonce((x) => x + 1), []);
  useEffect(() => {
    let live = true;
    marketingPlanApi.scorecard(year, brandId || undefined).then((r) => { if (live) { setD(r); setError(null); } })
      .catch((e) => live && setError(e instanceof ApiError ? e.userMessage : 'Could not load the scorecard.'));
    return () => { live = false; };
  }, [year, brandId, nonce]);
  const pick = (t: Tab) => {
    setTab(t);
    window.history.replaceState(null, '', t === 'scorecard' ? '/marketing-plan' : `/marketing-plan?tab=${t}`);
  };
  const openEvent = (id: number | null) => {
    setEventId(id);
    window.history.replaceState(null, '', `/marketing-plan?tab=calendar${id ? `&event=${id}` : ''}`);
  };
  // Links on this page (a campaign, the review) only change the address.
  const linkTab = q.get('tab');
  const linkEvent = Number(q.get('event')) || null;
  useEffect(() => {
    if (linkEvent) { setTab('calendar'); setEventId(linkEvent); } else if (TABS.some(([k]) => k === linkTab)) setTab(linkTab as Tab);
  }, [linkTab, linkEvent]);
  const cur = zonedMonthString();
  const fresh = d && d.year === year && d.brandId === brandId ? d : null;
  const empty = fresh && !fresh.brands.length;

  return (
    <div className="px-4 pb-24 pt-4 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Marketing plan</h1>
          <p className="mt-0.5 text-sm text-muted">Six goals a month, scored the same way every time.</p>
        </div>
        {d?.can.settings && <Button size="sm" variant="secondary" onClick={() => setSheet(true)}>Settings</Button>}
      </div>
      <nav aria-label="Marketing plan sections" className="mt-3 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.filter(([k]) => k !== 'targets' || seesTargets).map(([k, label]) => (
          <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => pick(k)} className={cn('relative -mb-px whitespace-nowrap border-b-2 border-transparent px-3 py-2.5 text-sm font-semibold', tab === k ? 'text-ink' : 'text-muted hover:text-ink')}>{label}{tab === k && <ActiveMarker id="mplan-tab" className="-bottom-0.5" />}</button>
        ))}
      </nav>

      <div className="space-y-4 pt-4">
        {tab === 'scorecard' ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-lg bg-sunken p-1">
                <button type="button" aria-label="Earlier year" onClick={() => setMonth(`${year - 1}-${month.slice(5)}`)} className="h-9 w-9 rounded-md font-bold text-muted hover:text-ink">‹</button>
                <span className="px-1 text-sm font-bold tabular-nums text-ink">{year}</span>
                <button type="button" aria-label="Later year" onClick={() => setMonth(`${year + 1}-${month.slice(5)}`)} className="h-9 w-9 rounded-md font-bold text-muted hover:text-ink">›</button>
              </div>
              {d && d.brands.length > 1 && <Seg label="Brand" value={brandId} options={[[0, 'All brands'], ...d.brands.map((b): [number, string] => [b.id, b.name])]} onChange={setBrandId} />}
            </div>
            {error && <ErrorNote message={error} />}
            {!fresh && !error && <SkeletonCards count={3} />}
            {empty && (
              <Card className="p-8 text-center">
                <p className="text-base font-bold text-ink">No sales target for {year} yet</p>
                <p className="mt-1 text-sm text-muted">{fresh.can.targets ? 'Set the targets first. The scorecard fills itself from there.' : 'An owner, admin or marketer sets the targets first.'}</p>
                {fresh.can.targets && <Button className="mt-4" onClick={() => pick('targets')}>Set targets</Button>}
              </Card>
            )}
            {fresh && !empty && <ScorecardView d={fresh} month={month} onMonth={setMonth} onChanged={again} onLearnings={() => pick('learnings')} />}
          </>
        ) : tab === 'targets' ? (
          <TargetsView onChanged={again} />
        ) : tab === 'review' ? (
          <ReviewView />
        ) : tab === 'calendar' ? (
          <CalendarView month={month} onMonth={setMonth} openId={eventId} onOpen={openEvent} />
        ) : (
          <LearningsView month={month > cur ? cur : month} months={Array.from({ length: 12 }, (_, i) => `${year}-${String(12 - i).padStart(2, '0')}`).filter((m) => m <= cur)} onMonth={setMonth} onChanged={again} canSetUp={!!d?.can.settings} onSetUp={() => setSheet(true)} />
        )}
      </div>
      <SettingsSheet open={sheet} onClose={() => setSheet(false)} onSaved={again} />
    </div>
  );
}
