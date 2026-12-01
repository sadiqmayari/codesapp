'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** The leaderboard moved into the Performance hub. */
export default function LeaderboardRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/performance');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
