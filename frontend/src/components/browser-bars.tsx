'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** Keeps the phone's status bar and bottom strip in the colour of the page
 *  (lib/browser-bars.ts). Renders nothing. */
export function BrowserBars() {
  const path = usePathname();
  useEffect(() => {
    const paint = () => (window as unknown as { __caBars?: () => void }).__caBars?.();
    paint();
    const late = window.setTimeout(paint, 400);
    const seen = new MutationObserver(paint);
    seen.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-design', 'data-sa-theme'] });
    return () => {
      window.clearTimeout(late);
      seen.disconnect();
    };
  }, [path]);
  return null;
}
