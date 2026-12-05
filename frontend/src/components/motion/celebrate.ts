'use client';

import { resolveMotion } from '@/lib/motion';

/**
 * Celebration burst for REAL wins only (order placed from chat, target hit,
 * contest won, onboarding finished, payroll approved). Never for routine
 * clicks. Skipped unless animations are Full. canvas-confetti is loaded on
 * first use only.
 */
const COLORS = ['#12B76A', '#22B8CF', '#f59e0b', '#ec4899', '#6366f1'];

export async function celebrate(kind: 'big' | 'small' = 'big') {
  if (typeof window === 'undefined' || resolveMotion() !== 'full') return;
  try {
    const confetti = (await import('canvas-confetti')).default;
    const base = { colors: COLORS, zIndex: 120, disableForReducedMotion: true };
    if (kind === 'small') {
      confetti({ ...base, particleCount: 60, spread: 70, startVelocity: 35, origin: { y: 0.7 } });
      return;
    }
    confetti({ ...base, particleCount: 90, angle: 60, spread: 65, origin: { x: 0, y: 0.75 } });
    confetti({ ...base, particleCount: 90, angle: 120, spread: 65, origin: { x: 1, y: 0.75 } });
  } catch {
    /* decorative only */
  }
}
