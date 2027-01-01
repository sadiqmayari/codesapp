'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/context/auth-context';
import { calendarApi } from '@/lib/marketing-calendar';

/** Under a schedule field: warns on quiet days, names the campaign that runs. `at` = a datetime-local value. */
export function QuietDayNote({ at }: { at: string }) {
  const on = useAuth().user?.company?.modules?.marketing_plan === true;
  const day = at.slice(0, 10);
  const [d, setD] = useState<{ day: string; quiet: string[]; campaigns: Array<{ id: number; title: string }> } | null>(null);
  useEffect(() => {
    if (!on || !/^20\d{2}-\d{2}-\d{2}$/.test(day)) return;
    let live = true;
    calendarApi.day(day).then((r) => live && setD({ day, ...r })).catch(() => undefined);
    return () => { live = false; };
  }, [on, day]);
  if (!on || !d || d.day !== day) return null;
  if (d.quiet.length) return <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">{d.quiet.join(', ')}: a quiet day, no sale posts.</p>;
  if (d.campaigns.length) return <p className="mt-2 text-sm text-muted">Runs on this day: {d.campaigns.map((c) => c.title).join(', ')}</p>;
  return null;
}
