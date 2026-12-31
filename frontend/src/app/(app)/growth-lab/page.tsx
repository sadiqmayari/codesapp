'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FlaskConical, Play } from 'lucide-react';
import { ActiveMarker } from '@/components/motion/active-marker';
import { Button } from '@/components/ui/button';
import { Skeleton, SkeletonCards } from '@/components/ui/skeleton';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { isPrivileged } from '@/lib/roles';
import { useAuth } from '@/context/auth-context';
import { getOverview, runNow, type GlOverview } from '@/lib/growth-lab';
import { OverviewTab } from '@/components/growth-lab/overview';
import { ApprovalsTab } from '@/components/growth-lab/approvals';
import { StudioTab } from '@/components/growth-lab/studio';
import { LabTab } from '@/components/growth-lab/lab';
import { CompetitorsTab } from '@/components/growth-lab/competitors';
import { MemoryTab } from '@/components/growth-lab/memory';
import { BrandTab } from '@/components/growth-lab/brand';
import { SettingsTab } from '@/components/growth-lab/settings';
import { LabOverviewNew } from '@/components/new/ads/lab-overview-new';
import { CreativeLabNew, StudioNew } from '@/components/new/ads/lab-tabs-new';
import { useDesign } from '@/lib/design';

const TABS = [
  { key: 'overview', label: 'Sprint & team' },
  { key: 'approvals', label: 'Approvals' },
  { key: 'studio', label: 'Studio' },
  { key: 'lab', label: 'Creative lab' },
  { key: 'competitors', label: 'Competitors' },
  { key: 'memory', label: 'Memory' },
  { key: 'brand', label: 'Brand' },
  { key: 'settings', label: 'Settings' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

function GrowthLabPage() {
  const sp = useSearchParams();
  const toast = useToast();
  const { user } = useAuth();
  // Limits, what the team may do alone, the sprint and the wallet: owner/admin.
  const tabs = TABS.filter((t) => t.key !== 'settings' || isPrivileged(user?.role));
  const tab = (tabs.find((t) => t.key === sp.get('tab'))?.key ?? 'overview') as TabKey;
  const [data, setData] = useState<GlOverview | null>(null);
  const [running, setRunning] = useState(false);
  const isNew = useDesign() === 'new';

  const load = useCallback(async () => {
    try {
      const d = await getOverview();
      setData(d && d.profile && Array.isArray(d.team) ? d : null);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not load Growth Lab');
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async () => {
    setRunning(true);
    try {
      await runNow();
      toast.success('The Strategist is writing this week’s plan — it lands in Approvals in a minute or two');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not start');
    } finally {
      setRunning(false);
    }
  };

  const tabCls = (active: boolean) =>
    cn(
      'relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-2.5 py-2.5 text-sm font-semibold transition-colors xl:px-3',
      active ? 'text-ink' : 'text-muted hover:border-line hover:text-ink',
    );

  return (
    <div data-nka="area" className="mx-auto max-w-[1400px] space-y-4 p-4 sm:p-6">
      <header data-nka="lab-head" className="-mx-4 -mt-4 border-b border-line bg-surface px-4 pt-4 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-violet-50 text-violet-700">
            <FlaskConical className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">Growth Lab</h1>
            <p className="text-xs text-muted">{isNew ? 'Your marketing helpers. They plan, make and check, and ask you before anything risky.' : 'Your AI marketing team — it plans, makes, checks, learns, and asks before anything risky.'}</p>
          </div>
          <span className="flex-1" />
          {data && !data.profile.settings.enabled && <span className="text-xs font-semibold text-amber-700">{isPrivileged(user?.role) ? 'Off — switch it on in Settings' : 'Off — an owner or admin switches it on'}</span>}
          <Button onClick={run} loading={running} disabled={!data?.profile.settings.enabled}>
            <Play className="h-4 w-4" /> Plan this week now
          </Button>
        </div>
        <nav aria-label="Growth Lab sections" data-nka="tabs" className="-mb-px mt-3 flex items-end gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map((t) => {
            const a = t.key === tab;
            return (
              <Link key={t.key} href={`/growth-lab?tab=${t.key}`} aria-current={a ? 'page' : undefined} className={tabCls(a)} scroll={false}>
                {t.label}
                {t.key === 'approvals' && (data?.waiting ?? 0) > 0 && (
                  <span className="rounded-full bg-violet-600 px-1.5 text-[10px] font-bold text-white">{data!.waiting}</span>
                )}
                {a && <ActiveMarker id="growth-lab-tab" className="-bottom-0.5" />}
              </Link>
            );
          })}
        </nav>
      </header>

      {!data ? (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <SkeletonCards />
        </div>
      ) : tab === 'overview' ? (
        isNew ? <LabOverviewNew data={data} /> : <OverviewTab data={data} reload={load} />
      ) : tab === 'approvals' ? (
        <ApprovalsTab onChanged={load} currency={data.currency} />
      ) : tab === 'studio' ? (
        isNew ? <StudioNew data={data} /> : <StudioTab data={data} />
      ) : tab === 'lab' ? (
        isNew ? <CreativeLabNew currency={data.currency} /> : <LabTab currency={data.currency} />
      ) : tab === 'competitors' ? (
        <CompetitorsTab adLibrary={data.providers.adLibrary} />
      ) : tab === 'memory' ? (
        <MemoryTab />
      ) : tab === 'brand' ? (
        <BrandTab data={data} onSaved={setData} />
      ) : (
        <SettingsTab data={data} onSaved={setData} />
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <GrowthLabPage />
    </Suspense>
  );
}
