/**
 * Motion system — ONE source of truth for UI animation (Dec-2026).
 *
 * Level resolution (`resolveMotion`):
 *   personal device choice (localStorage `ca_motion`, 'workspace' = follow)
 *   ?? workspace default (companies.motion_default via /auth/me)
 *   ?? 'full'
 *   … then capped at 'reduced' when the OS/browser asks for reduced motion.
 *
 * The level is written to `<html data-motion="full|reduced|off">` so CSS
 * animations obey it (globals.css), and read by `MotionProvider` for
 * framer-motion. Timings / variants live here only — never hand-write a
 * duration in a component.
 */
import { useSyncExternalStore } from 'react';
import type { Transition, Variants } from 'framer-motion';

export type MotionLevel = 'full' | 'reduced' | 'off';
export type MotionPref = MotionLevel | 'workspace';

const KEY = 'ca_motion';
const EVENT = 'ca:motion';

let workspaceDefault: MotionLevel | null = null;

function isLevel(v: unknown): v is MotionLevel {
  return v === 'full' || v === 'reduced' || v === 'off';
}

export function getMotionPref(): MotionPref {
  try {
    const v = localStorage.getItem(KEY);
    if (isLevel(v)) return v;
  } catch {
    /* ignore */
  }
  return 'workspace';
}

function systemReduced(): boolean {
  return (
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

/** Pure rule (exported for reuse): personal ?? workspace ?? full, OS caps at reduced. */
export function pickMotionLevel(
  pref: MotionPref,
  workspace: MotionLevel | null,
  osReduced: boolean,
): MotionLevel {
  const level: MotionLevel = pref !== 'workspace' ? pref : workspace ?? 'full';
  return osReduced && level === 'full' ? 'reduced' : level;
}

export function resolveMotion(): MotionLevel {
  return pickMotionLevel(getMotionPref(), workspaceDefault, systemReduced());
}

function apply() {
  if (typeof document === 'undefined') return;
  const level = resolveMotion();
  if (document.documentElement.dataset.motion !== level) {
    document.documentElement.dataset.motion = level;
  }
  window.dispatchEvent(new Event(EVENT));
}

export function setMotionPref(pref: MotionPref) {
  try {
    if (pref === 'workspace') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    /* ignore */
  }
  apply();
}

/** Called by AuthProvider with companies.motion_default (null = full / signed out). */
export function setWorkspaceMotion(level: string | null | undefined) {
  workspaceDefault = isLevel(level) ? level : null;
  apply();
}

export function getWorkspaceMotion(): MotionLevel | null {
  return workspaceDefault;
}

/** Re-apply when the OS setting flips. */
export function watchSystemMotion(): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', apply);
  return () => mq.removeEventListener('change', apply);
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

/** Current effective level; re-renders when it changes. SSR = 'full'. */
export function useMotionLevel(): MotionLevel {
  return useSyncExternalStore(subscribe, resolveMotion, () => 'full');
}

// ── Tokens ────────────────────────────────────────────────────────────────

export const DUR = { fast: 0.12, base: 0.18, slow: 0.26 } as const;
export const EASE = {
  out: [0.2, 0.8, 0.2, 1] as const,
  in: [0.4, 0, 1, 1] as const,
  /** slight overshoot — scale-ins, toasts */
  springy: [0.2, 0.9, 0.3, 1.15] as const,
};
export const SPRING: Record<'snappy' | 'soft', Transition> = {
  snappy: { type: 'spring', stiffness: 520, damping: 34, mass: 0.8 },
  soft: { type: 'spring', stiffness: 300, damping: 30 },
};

// ── Shared variants (hidden → shown → exit) ───────────────────────────────

export const fade: Variants = {
  hidden: { opacity: 0 },
  shown: { opacity: 1, transition: { duration: DUR.base, ease: EASE.out } },
  exit: { opacity: 0, transition: { duration: DUR.fast, ease: EASE.in } },
};

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 10 },
  shown: { opacity: 1, y: 0, transition: { duration: DUR.slow, ease: EASE.out } },
  exit: { opacity: 0, y: 6, transition: { duration: DUR.fast, ease: EASE.in } },
};

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.95 },
  shown: { opacity: 1, scale: 1, transition: { duration: 0.2, ease: EASE.springy } },
  exit: { opacity: 0, scale: 0.97, transition: { duration: 0.15, ease: EASE.in } },
};

export const slideRight: Variants = {
  hidden: { x: '100%' },
  shown: { x: 0, transition: { duration: 0.28, ease: EASE.out } },
  exit: { x: '100%', transition: { duration: 0.2, ease: EASE.in } },
};

export const slideLeft: Variants = {
  hidden: { x: '-100%' },
  shown: { x: 0, transition: { duration: 0.26, ease: EASE.out } },
  exit: { x: '-100%', transition: { duration: 0.2, ease: EASE.in } },
};

export const slideUp: Variants = {
  hidden: { y: '100%' },
  shown: { y: 0, transition: SPRING.soft },
  exit: { y: '100%', transition: { duration: 0.2, ease: EASE.in } },
};

/** Popover / menu: grows from its anchor (set transformOrigin on the element). */
export const popIn: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: -4 },
  shown: { opacity: 1, scale: 1, y: 0, transition: { duration: 0.16, ease: EASE.out } },
  exit: { opacity: 0, scale: 0.98, transition: { duration: 0.1, ease: EASE.in } },
};

/** Parent that staggers `fadeUp` children on first show. */
export function stagger(step = 0.05, delay = 0): Variants {
  return {
    hidden: {},
    shown: { transition: { staggerChildren: step, delayChildren: delay } },
  };
}
