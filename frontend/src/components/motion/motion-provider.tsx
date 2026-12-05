'use client';

import { useEffect } from 'react';
import { LazyMotion, MotionConfig, MotionGlobalConfig } from 'framer-motion';
import { useMotionLevel, watchSystemMotion, setMotionPref, getMotionPref } from '@/lib/motion';

// domMax (layout + shared-layout animations) loads after first paint, off the
// critical path. `m.*` components render statically until it arrives.
const loadFeatures = () => import('./motion-features').then((r) => r.default);

/**
 * Motion system provider (root layout). Reads the effective level
 * (`lib/motion.ts`) and configures framer-motion: reduced = fades only
 * (transforms dropped), off = every animation skipped.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  const level = useMotionLevel();

  useEffect(() => {
    // Sync <html data-motion> with the stored personal choice on mount.
    setMotionPref(getMotionPref());
    return watchSystemMotion();
  }, []);

  useEffect(() => {
    MotionGlobalConfig.skipAnimations = level === 'off';
  }, [level]);

  return (
    <LazyMotion features={loadFeatures}>
      <MotionConfig reducedMotion={level === 'full' ? 'never' : 'always'}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
