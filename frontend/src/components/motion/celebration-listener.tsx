'use client';

import { useEffect } from 'react';
import { useSocket } from '@/context/socket-context';
import { useAuth } from '@/context/auth-context';
import { celebrate } from './celebrate';

/**
 * Headless (mounted once in the app shell): fires the confetti for MY real
 * wins pushed by the performance worker — target hit, achievement unlocked —
 * and a small burst when the team reaches a contest goal.
 */
export function CelebrationListener() {
  const { on } = useSocket();
  const { user } = useAuth();
  const me = user?.id;

  useEffect(() => {
    if (!me) return;
    return on('performance.event', (p: unknown) => {
      const e = (p ?? {}) as { kind?: string; userId?: number };
      if ((e.kind === 'target_hit' || e.kind === 'achievement') && e.userId === me) void celebrate();
      else if (e.kind === 'contest_goal') void celebrate('small');
    });
  }, [on, me]);

  return null;
}
