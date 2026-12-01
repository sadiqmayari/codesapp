'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { RefreshCw, Sparkles } from 'lucide-react';
import { Panel, Chip, type Tone } from '@/components/dashboard/kit';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { getCoach, refreshCoach, type CoachTip, type CoachView } from '@/lib/performance';
import { fmtDateTime } from '@/lib/utils';

const TAG: Record<CoachTip['tag'], { label: string; tone: Tone }> = {
  returns: { label: 'Returns', tone: 'bad' },
  speed: { label: 'Speed', tone: 'warn' },
  win: { label: 'Win', tone: 'good' },
  target: { label: 'Target', tone: 'violet' },
  confirm: { label: 'Confirm', tone: 'warn' },
  streak: { label: 'Streak', tone: 'good' },
  quality: { label: 'Quality', tone: 'bad' },
};

/**
 * Weekly coaching. Signals come from the numbers on this page; AI only
 * rewrites the wording (rules text when AI is off). `userId` = one person.
 */
export function CoachCard({
  title = "This week's coaching",
  userId,
  canRefresh,
  compact,
}: {
  title?: string;
  userId?: number;
  canRefresh?: boolean;
  compact?: boolean;
}) {
  const toast = useToast();
  const [data, setData] = useState<CoachView | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    getCoach(userId)
      .then((d) => alive && setData(d))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [userId]);

  const refresh = async () => {
    setBusy(true);
    try {
      setData(await refreshCoach(userId));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not refresh coaching');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title={
        <span className="inline-flex items-center gap-2">
          <Chip tone="violet">
            <Sparkles size={12} aria-hidden="true" />
            Coach
          </Chip>
          {title}
        </span>
      }
      description={
        data ? `${data.source === 'ai' ? 'Written by AI from your own numbers' : 'From your own numbers'} · ${fmtDateTime(data.generatedAt)}` : undefined
      }
      className="border-violet-200 dark:border-violet-500/30"
      action={
        canRefresh ? (
          <button
            type="button"
            onClick={refresh}
            disabled={busy}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] font-semibold text-ink hover:bg-sunken disabled:opacity-50"
          >
            <RefreshCw size={14} className={busy ? 'animate-spin' : ''} aria-hidden="true" />
            Refresh
          </button>
        ) : null
      }
    >
      {failed ? (
        <p className="py-4 text-sm text-muted">Coaching isn&apos;t available right now.</p>
      ) : !data ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl bg-sunken" />
          ))}
        </div>
      ) : data.tips.length === 0 ? (
        <p className="py-4 text-sm text-muted">Nothing stands out this week — keep going.</p>
      ) : (
        <ul className="space-y-2.5">
          {data.tips.map((t, i) => (
            <li key={i} className="flex items-start gap-3 rounded-xl border border-line p-3">
              <Chip tone={TAG[t.tag]?.tone ?? 'flat'} className="mt-0.5">
                {TAG[t.tag]?.label ?? t.tag}
              </Chip>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-ink">{t.title}</div>
                {!compact && <p className="mt-0.5 text-[13px] text-muted">{t.body}</p>}
                {compact && <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">{t.body}</p>}
              </div>
              {t.href && t.action && (
                <Link
                  href={t.href}
                  className="shrink-0 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-sunken"
                >
                  {t.action}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
