'use client';

import { useEffect, useRef } from 'react';
import Script from 'next/script';

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/**
 * Loads the AdSense library once per page. Render it ONCE (not per unit) —
 * the client id comes from the server (`ads.client` on the tracking DTO), so
 * nothing is baked into the off-host build.
 */
export function AdSenseScript({ client }: { client: string }) {
  return (
    <Script
      id="adsbygoogle-js"
      strategy="afterInteractive"
      crossOrigin="anonymous"
      src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`}
    />
  );
}

/** One responsive display unit. Pushes exactly once per mounted <ins>. */
export function AdSenseUnit({ client, slot, className }: { client: string; slot: string; className?: string }) {
  const ref = useRef<HTMLModElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    // StrictMode mounts twice; AdSense throws on a second push for the same <ins>.
    if (!el || el.getAttribute('data-adsbygoogle-status')) return;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      /* ad blocked or not approved yet — leave the slot empty */
    }
  }, [slot]);

  return (
    <div className={className}>
      <div className="mb-1 text-center text-[10px] uppercase tracking-wide text-gray-400">Advertisement</div>
      <ins
        ref={ref}
        className="adsbygoogle block min-h-[100px] w-full"
        style={{ display: 'block' }}
        data-ad-client={client}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}
