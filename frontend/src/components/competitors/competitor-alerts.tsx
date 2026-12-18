'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSocket } from '@/context/socket-context';
import { useToast } from '@/components/toast';

/** Headless (owner/admin): a competitor change worth an alert — toast with a link. */
export default function CompetitorAlerts() {
  const { on } = useSocket();
  const toast = useToast();
  const router = useRouter();
  useEffect(
    () =>
      on<{ competitorId: number; competitor: string; count: number; titles: string[] }>('competitors.event', (e) => {
        const first = e.titles[0] ?? 'Something changed';
        toast.info(`${e.competitor}: ${first}${e.count > 1 ? ` (+${e.count - 1} more)` : ''}`, {
          action: { label: 'Open', onClick: () => router.push(`/competitors/${e.competitorId}`) },
        });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [on],
  );
  return null;
}
