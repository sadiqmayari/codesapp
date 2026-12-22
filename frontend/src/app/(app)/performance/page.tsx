'use client';

import { Suspense, useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { cn } from '@/lib/utils';
import { ROLE_BOARD, type Board } from '@/lib/performance';
import { PeriodPicker, usePeriod } from '@/components/performance/kit';
import { TeamViewPanel } from '@/components/performance/team-view';
import { MyViewPanel } from '@/components/performance/my-view';
import { ContestsPanel } from '@/components/performance/contests-panel';
import { ShoutoutBanner } from '@/components/performance/shoutout-banner';
import CommissionsTab from '@/components/team/attendance/commissions';
import { ActiveMarker } from '@/components/motion/active-marker';

type Tab = 'team' | 'mine' | 'contests' | 'commissions';

const SUBTITLE: Record<string, string> = {
  owner: 'How every agent and packer did — the same numbers payroll uses.',
  admin: 'How every agent and packer did — the same numbers payroll uses.',
  hr_manager: 'Commission and warehouse performance for the team you manage.',
  agent: 'Your sales, your commission, your level and where you stand.',
  fulfillment: 'Your packing, booking and returns — and the warehouse board.',
  member: 'Your packing, booking and returns — and the warehouse board.',
};

/**
 * Performance hub — ONE page for every per-person number (replaces the
 * Leaderboard, Agent performance and Agent orders pages). Tabs depend on role;
 * every number comes from the same engine as commissions.
 */
export default function PerformancePage() {
  return (
    <Suspense fallback={null}>
      <PerformanceHub />
    </Suspense>
  );
}

function PerformanceHub() {
  const { user } = useAuth();
  const role = user?.role ?? 'agent';
  const privileged = role === 'owner' || role === 'admin';
  const hr = role === 'hr_manager';
  const commissionsOn = user?.company?.modules ? user.company.modules.commissions === true : true;

  const tabs = useMemo(() => {
    const t: { key: Tab; label: string }[] = [];
    if (privileged) t.push({ key: 'team', label: 'Team' });
    if (hr) t.push({ key: 'team', label: 'Warehouse' });
    if (!privileged && !hr) t.push({ key: 'mine', label: ROLE_BOARD(role) === 'ops' ? 'My work' : 'My performance' });
    // Contests & targets: sales agents, the warehouse team and HR too.
    t.push({ key: 'contests', label: 'Contests & targets' });
    if ((privileged || hr) && commissionsOn) t.push({ key: 'commissions', label: 'Commissions' });
    return t;
  }, [privileged, hr, role, commissionsOn]);

  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const asked = params?.get('tab') as Tab | null;
  const tab: Tab = tabs.some((t) => t.key === asked) ? (asked as Tab) : tabs[0]?.key ?? 'mine';
  const setTab = useCallback(
    (t: Tab) => {
      const q = new URLSearchParams(params?.toString() ?? '');
      q.set('tab', t);
      router.replace(`${pathname}?${q.toString()}`);
    },
    [params, pathname, router],
  );

  const period = usePeriod('month');
  const [board, setBoard] = useState<Board>(hr ? 'ops' : 'sales');
  const firstName = (user?.name ?? '').split(' ')[0] || 'there';

  return (
    <div className="mx-auto flex max-w-[1360px] flex-col gap-5 px-4 py-5 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-bold tracking-wide text-muted">Insights</div>
          <h1 className="text-[28px] font-extrabold tracking-tight text-ink">Performance</h1>
          <p className="text-sm text-muted">{SUBTITLE[role] ?? SUBTITLE.agent}</p>
        </div>
        {tab !== 'commissions' && tab !== 'contests' && <PeriodPicker p={period} />}
      </div>

      {tabs.length > 1 && (
        <nav aria-label="Performance sections" data-nkp="tabs" className="flex gap-1 overflow-x-auto border-b border-line">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              aria-current={tab === t.key ? 'page' : undefined}
              className={cn(
                'relative whitespace-nowrap border-b-2 border-transparent px-3.5 py-2.5 text-sm font-semibold transition-colors',
                tab === t.key ? 'text-ink' : 'text-muted hover:text-ink',
              )}
            >
              {t.label}
              {tab === t.key && <ActiveMarker id="performance-tab" className="-bottom-0.5" />}
            </button>
          ))}
        </nav>
      )}

      {tab !== 'commissions' && <ShoutoutBanner />}

      {tab === 'team' && (
        <TeamViewPanel range={period.range} board={hr ? 'ops' : board} setBoard={setBoard} privileged={privileged} allowSales={privileged} />
      )}
      {tab === 'mine' && user && <MyViewPanel range={period.range} firstName={firstName} userId={user.id} />}
      {tab === 'contests' && <ContestsPanel />}
      {tab === 'commissions' && <CommissionsTab />}

      {tab === 'team' && privileged && (
        <p className="text-xs text-muted">
          Looking for one person? Click their name.{' '}
          <Link href="/orders/fulfillment" className="font-semibold text-brand-700 hover:underline dark:text-brand-300">
            Orders board
          </Link>{' '}
          shows each order.
        </p>
      )}
    </div>
  );
}
