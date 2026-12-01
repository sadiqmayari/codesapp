'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Moved into the Performance hub (one page for every per-person number). */
export default function MovedToPerformance() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/performance');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
