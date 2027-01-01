'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/auth-context';
import { ApiError } from '@/lib/api';
import { can, isViewOnly } from '@/lib/access';
import { isPrivileged } from '@/lib/roles';
import { zonedMonthString } from '@/lib/utils';
import { monthLabel, planApi, type PlanHistory, type PlanMonth, type PlanYear } from '@/lib/growth-plan';
import { useGrowth } from '@/components/growth/growth-filters';
import { ErrorNote } from '@/components/growth/ui';
import { Button } from '@/components/ui/button';
import { SkeletonCards } from '@/components/ui/skeleton';
import { AdLinksCard } from '@/components/growth/targets/ad-links-card';
import { BrandsDialog } from '@/components/growth/targets/brands-dialog';
import { ChangesCard } from '@/components/growth/targets/changes-card';
import { TargetGrid } from '@/components/growth/targets/grid';
import { MonthCard, NeedsCard } from '@/components/growth/targets/month-card';
import { Seg } from '@/components/growth/targets/parts';
import { ProductsCard } from '@/components/growth/targets/products-card';

/** Growth → Targets: the one place where sales targets, product targets and ad budgets are set. */
export default function GrowthTargetsPage() {
  const { user } = useAuth();
  const { version } = useGrowth();
  const canEdit = can(user, 'growth.manage') && !isViewOnly(user);
  const [month, setMonth] = useState(() => zonedMonthString());
  const year = Number(month.slice(0, 4));
  const [brandId, setBrandId] = useState(0);
  const [data, setData] = useState<PlanYear | null>(null);
  const [history, setHistory] = useState<PlanHistory | null>(null);
  const [m, setM] = useState<PlanMonth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [monthError, setMonthError] = useState<string | null>(null);
  const [setup, setSetup] = useState(false);
  const [nonce, setNonce] = useState(0);
  const again = useCallback(() => setNonce((x) => x + 1), []);

  useEffect(() => {
    let live = true;
    planApi.year(year).then((d) => {
      if (!live) return;
      setData(d);
      setError(null);
      // One brand = nothing to choose. A brand that is gone falls back to all.
      setBrandId((b) => (d.brands.length === 1 ? d.brands[0].id : d.brands.some((x) => x.id === b) ? b : 0));
    }).catch((e) => live && setError(e instanceof ApiError ? e.userMessage : 'Could not load the targets.'));
    return () => { live = false; };
  }, [year, nonce, version]);
  useEffect(() => {
    let live = true;
    planApi.history(year).then((d) => live && setHistory(d)).catch(() => live && setHistory(null));
    return () => { live = false; };
  }, [year, nonce]);
  const ready = !!data;
  useEffect(() => {
    if (!ready) return;
    let live = true;
    planApi.month(month, brandId || null).then((d) => { if (live) { setM(d); setMonthError(null); } })
      .catch((e) => live && setMonthError(e instanceof ApiError ? e.userMessage : 'Could not load this month.'));
    return () => { live = false; };
  }, [ready, month, brandId, nonce, version]);

  if (error) return <ErrorNote message={error} />;
  if (!data) return <SkeletonCards count={4} />;
  const name = data.brands.find((b) => b.id === brandId)?.name ?? 'All brands';
  const fresh = m && m.month === month && (m.brandId ?? 0) === brandId ? m : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg bg-sunken p-1">
            <button type="button" aria-label="Earlier year" onClick={() => setMonth(`${year - 1}-${month.slice(5)}`)} className="h-9 w-9 rounded-md font-bold text-muted hover:text-ink">‹</button>
            <span className="px-1 text-sm font-bold tabular-nums text-ink">{year}</span>
            <button type="button" aria-label="Later year" onClick={() => setMonth(`${year + 1}-${month.slice(5)}`)} className="h-9 w-9 rounded-md font-bold text-muted hover:text-ink">›</button>
          </div>
          {data.brands.length > 1 && <Seg label="Brand" value={brandId} options={[[0, 'All brands'], ...data.brands.map((b): [number, string] => [b.id, b.name])]} onChange={setBrandId} />}
        </div>
        {isPrivileged(user?.role) && canEdit && <Button size="sm" variant="secondary" onClick={() => setSetup(true)}>Set up brands</Button>}
      </div>

      <TargetGrid key={`${year}-${brandId}`} data={data} history={history} brandId={brandId || null} canEdit={canEdit} month={month} onMonth={setMonth} onSaved={again} />

      {monthError && <ErrorNote message={monthError} />}
      {!fresh && !monthError && <SkeletonCards count={2} />}
      {fresh && (
        <>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <MonthCard m={fresh} name={name} />
            <NeedsCard m={fresh} />
          </div>
          <ProductsCard key={`${month}-${brandId}`} m={fresh} canEdit={canEdit} onSaved={again} />
        </>
      )}
      <AdLinksCard brands={data.brands} canEdit={canEdit} onSaved={again} />
      <ChangesCard currency={data.currency} canEdit={canEdit} nonce={nonce} onSaved={again} />
      <BrandsDialog open={setup} onClose={() => setSetup(false)} onSaved={() => { setBrandId(0); again(); }} />
      <p className="sr-only" aria-live="polite">{fresh ? `${name}, ${monthLabel(month, true)}` : 'Loading'}</p>
    </div>
  );
}
