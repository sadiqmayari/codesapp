'use client';

import { useEffect, useState } from 'react';
import { Panel, Avatar } from '@/components/dashboard/kit';
import { useSocket } from '@/context/socket-context';
import { getFeed, type FeedItem } from '@/lib/performance';

function timeAgo(iso: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

function text(f: FeedItem) {
  const x = f as FeedItem & { contest?: string; text?: string };
  if (f.kind === ('contest_started' as FeedItem['kind'])) return <>contest <b>{x.contest}</b> started</>;
  if (f.kind === ('contest_lead' as FeedItem['kind'])) return <>took the lead in <b>{x.contest}</b></>;
  if (f.kind === ('contest_goal' as FeedItem['kind'])) return <><b>{x.contest}</b>: team goal reached!</>;
  if (f.kind === ('contest_ended' as FeedItem['kind'])) return <><b>{x.contest}</b> ended · {x.text}</>;
  if (f.kind === ('target_hit' as FeedItem['kind'])) return <>hit their target · {x.text}</>;
  if (f.kind === ('top_seller' as FeedItem['kind'])) return <>was yesterday&apos;s star 🏆 · {x.text}</>;
  if (f.kind === 'achievement') return <>unlocked <b>{f.achievement}</b></>;
  if (f.kind === 'cart') return <>recovered a cart{f.orderName ? <> · {f.orderName}</> : null}</>;
  if (f.kind === 'confirmed') return <>confirmed {f.orderName ?? 'an order'}</>;
  if (f.kind === 'packed') return <>packed {f.orderName ?? 'a parcel'}</>;
  return <>created {f.orderName ?? 'an order'}</>;
}

/** Live team activity. No money — safe for every role on the hub. */
export function LiveFeed({ names }: { names: Map<number, string> }) {
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const { on, reconnectSeq } = useSocket();

  useEffect(() => {
    getFeed().then(setItems).catch(() => setItems([]));
  }, [reconnectSeq]);

  useEffect(() => {
    return on('performance.event', (p: unknown) => {
      const e = p as FeedItem;
      if ((e.kind as string) === 'target_behind') return;
      setItems((cur) => [{ ...e, orderName: e.orderName ?? null, achievement: e.achievement ?? null }, ...(cur ?? [])].slice(0, 20));
    });
  }, [on]);

  // Re-render every minute so "x min ago" stays honest.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  return (
    <Panel
      title="Live"
      className="flex-1"
      action={
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
          now
        </span>
      }
    >
      {items == null ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-9 animate-pulse rounded-lg bg-sunken" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">Team activity will show here as it happens.</p>
      ) : (
        <ul className="divide-y divide-line" aria-live="polite">
          {items.slice(0, 7).map((f, i) => {
            const teamWide = /^contest_(started|goal|ended)$/.test(f.kind);
            const name = teamWide ? 'Team' : f.name ?? names.get(f.userId) ?? 'Teammate';
            return (
              <li key={`${f.at}-${i}`} className="flex items-start gap-2.5 py-2.5 text-[13px]">
                <Avatar name={name} i={f.userId} size={28} />
                <div className="min-w-0 flex-1 text-ink">
                  {!teamWide && <b>{name.split(' ')[0]} </b>}
                  {text(f)}
                  <div className="text-xs text-muted">{timeAgo(f.at)}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
