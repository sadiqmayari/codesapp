'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { Radar } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { cn } from '@/lib/utils';
import { runsGrowth } from '@/lib/roles';
import { EmptyState } from '@/components/ui/empty-state';
import { ActiveMarker } from '@/components/motion/active-marker';

const TABS: Array<[string, string]> = [
  ['/competitors', 'Overview'],
  ['/competitors/ads', 'Ads'],
  ['/competitors/compare', 'Head-to-head'],
  ['/competitors/discover', 'Discover'],
  ['/competitors/market', 'Market'],
  ['/competitors/settings', 'Settings'],
];

export default function CompetitorsLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname();
  if (user && !runsGrowth(user.role)) {
    return (
      <div className="p-6">
        <EmptyState icon={Radar} title="Competitor intel is for owners and admins" />
      </div>
    );
  }
  const isProfile = /^\/competitors\/\d+/.test(pathname);
  return (
    <div data-nka="area" className="px-4 sm:px-6">
      <div className="pt-4">
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">Competitor intel</h1>
        <p className="mt-0.5 text-sm text-muted">What your competitors sell, what&apos;s moving, which ads work — next to your own numbers. Estimates from public data.</p>
      </div>
      <nav aria-label="Competitor sections" data-nka="tabs" className="-mx-4 mt-3 flex gap-1 overflow-x-auto border-b border-line px-4 sm:-mx-6 sm:px-6">
        {TABS.map(([href, label]) => {
          const active = href === '/competitors' ? pathname === '/competitors' || isProfile : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={cn('relative -mb-px whitespace-nowrap border-b-2 border-transparent px-3 py-2.5 text-sm font-semibold transition-colors', active ? 'text-ink' : 'text-muted hover:text-ink')}
            >
              {label}
              {active && <ActiveMarker id="competitors-tab" className="-bottom-0.5" />}
            </Link>
          );
        })}
      </nav>
      <div data-nka="tap" data-nkq="body" className="pb-24 pt-4">{children}</div>
    </div>
  );
}
