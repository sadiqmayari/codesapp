'use client';

import { useEffect, useState } from 'react';
import { PackageCheck, Trophy } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { fmtMoney, getShoutout, type Shoutout } from '@/lib/performance';

function dayLabel(day: string) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** "Yesterday's stars" — top seller (and top packer) of the last finished day. */
export function ShoutoutBanner() {
  const { user } = useAuth();
  const [s, setS] = useState<Shoutout | null>(null);
  useEffect(() => {
    getShoutout().then(setS).catch(() => setS(null));
  }, []);
  if (!s || (!s.sales && !s.ops)) return null;
  const me = user?.id;
  return (
    <section
      aria-label="Yesterday's stars"
      className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-emerald-50 px-5 py-3.5 dark:border-amber-500/30 dark:from-amber-500/10 dark:to-emerald-500/10"
    >
      <div className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-200">
        Stars of {dayLabel(s.day)}
      </div>
      {s.sales && (
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-400 text-white">
            <Trophy size={18} aria-hidden="true" />
          </span>
          <div className="text-sm text-ink">
            <b>{s.sales.userId === me ? 'You were' : `${s.sales.name} was`} the top seller</b>
            <div className="text-xs text-muted">
              {s.sales.orders} orders{s.sales.net != null ? ` · ${fmtMoney(s.sales.net, s.currency)} net` : ''}
            </div>
          </div>
        </div>
      )}
      {s.ops && (
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-white">
            <PackageCheck size={18} aria-hidden="true" />
          </span>
          <div className="text-sm text-ink">
            <b>{s.ops.userId === me ? 'You were' : `${s.ops.name} was`} the top packer</b>
            <div className="text-xs text-muted">{s.ops.packed} parcels packed</div>
          </div>
        </div>
      )}
    </section>
  );
}
