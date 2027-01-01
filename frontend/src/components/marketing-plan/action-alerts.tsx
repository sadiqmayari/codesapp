'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSocket } from '@/context/socket-context';
import { useToast } from '@/components/toast';

/** Headless: somebody gave you an action in the marketing plan. */
export default function PlanActionAlerts() {
  const { on } = useSocket();
  const toast = useToast();
  const router = useRouter();
  useEffect(
    () => on<{ text: string }>('plan.action', (e) => toast.info(`New action for you: ${e.text}`, { action: { label: 'Open', onClick: () => router.push('/marketing-plan?tab=review') } })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [on],
  );
  return null;
}
