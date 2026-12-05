'use client';

import { m } from 'framer-motion';
import { cn } from '@/lib/utils';
import { SPRING } from '@/lib/motion';

/**
 * Shared-layout marker that glides between tabs / menu items. Render it inside
 * the ACTIVE item only (the item must be `relative`); every marker with the
 * same `id` animates from the previous item's position.
 *  - `underline`: 2px bar at the bottom (tab bars).
 *  - `pill`: fills the item behind its content (side menus) — put the item's
 *    content in `relative` so it sits above the pill.
 */
export function ActiveMarker({
  id,
  variant = 'underline',
  className,
}: {
  id: string;
  variant?: 'underline' | 'pill';
  className?: string;
}) {
  return (
    <m.span
      layoutId={id}
      aria-hidden
      transition={SPRING.snappy}
      className={cn(
        'pointer-events-none absolute',
        variant === 'underline'
          ? 'inset-x-0 -bottom-px h-0.5 rounded-full bg-brand-600'
          : 'inset-0 rounded-lg bg-brand-50 dark:bg-brand-900/40',
        className,
      )}
    />
  );
}
