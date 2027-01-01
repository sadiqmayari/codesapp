'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSocket } from '@/context/socket-context';
import { useToast } from '@/components/toast';

/** Headless (owner/admin): a Growth rule matched / a playbook finished — toast with a link. */
export default function GrowthRuleAlerts() {
  const { on } = useSocket();
  const toast = useToast();
  const router = useRouter();
  useEffect(() => {
    const offRule = on<{ name: string; matched: number; hasProposal: boolean }>('growth.rule', (e) => {
      toast.info(`Rule "${e.name}" matched ${e.matched} ${e.matched === 1 ? 'row' : 'rows'}${e.hasProposal ? ' — a change is waiting for you' : ''}`, {
        action: { label: 'Open', onClick: () => router.push('/growth/rules') },
      });
    });
    const offPlaybook = on<{ name: string; changes: number }>('growth.playbook', (e) => {
      toast.info(`Playbook "${e.name}" is ready${e.changes ? ` — ${e.changes} suggested change${e.changes === 1 ? '' : 's'}` : ''}`, {
        action: { label: 'Open', onClick: () => router.push('/growth/playbooks') },
      });
    });
    const offReview = on<{ summary: string }>('plan.review', (e) => {
      toast.info(`Marketing review: ${e.summary}`, { action: { label: 'Open', onClick: () => router.push('/marketing-plan?tab=review') } });
    });
    return () => {
      offReview?.();
      offRule?.();
      offPlaybook?.();
    };
  },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [on],
  );
  return null;
}
