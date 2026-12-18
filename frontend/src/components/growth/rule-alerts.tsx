'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSocket } from '@/context/socket-context';
import { useToast } from '@/components/toast';

/** Headless (owner/admin): a Growth rule matched — toast with a link to Growth → Rules. */
export default function GrowthRuleAlerts() {
  const { on } = useSocket();
  const toast = useToast();
  const router = useRouter();
  useEffect(
    () =>
      on<{ name: string; matched: number; hasProposal: boolean }>('growth.rule', (e) => {
        toast.info(`Rule "${e.name}" matched ${e.matched} ${e.matched === 1 ? 'row' : 'rows'}${e.hasProposal ? ' — a change is waiting for you' : ''}`, {
          action: { label: 'Open', onClick: () => router.push('/growth/rules') },
        });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [on],
  );
  return null;
}
