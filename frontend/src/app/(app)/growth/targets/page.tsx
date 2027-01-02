'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { TargetsView } from '@/components/growth/targets/view';
import { SkeletonCards } from '@/components/ui/skeleton';

/** Targets live in Marketing plan when that module is on; otherwise they stay here in Growth. */
export default function GrowthTargetsPage() {
  const { user } = useAuth();
  const router = useRouter();
  const moved = user?.company?.modules?.marketing_plan === true;
  useEffect(() => {
    if (moved) router.replace('/marketing-plan?tab=targets');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moved]);
  return moved ? <SkeletonCards count={4} /> : <TargetsView />;
}
