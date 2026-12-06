'use client';

import Script from 'next/script';
import { useEffect } from 'react';

/**
 * Google Analytics 4 for CodesApp's PUBLIC pages only (landing, legal pages,
 * the bare track.codentra.pk search page). Never mount it inside (app), on
 * per-order tracking links (/track/<slug>/<orderId>?k=… carries a secret
 * token + customer details) or on auth screens.
 *
 * Shares Codentra's GA4 property (codentra.pk, account a395733258 /
 * property 538895512). A measurement id is public by design — it ships in
 * every page that uses GA — so it lives here rather than in server env
 * (these pages are prerendered off-host).
 *
 * The query string is dropped from page_location so a searched tracking
 * number (?tn=) never reaches Google.
 */
export const GA_MEASUREMENT_ID = 'G-D4GPBSDLPQ';

const PROD_HOSTS = ['apps.codentra.pk', 'track.codentra.pk'];

export function PublicAnalytics() {
  // gtag stays loaded after a client-side navigation into the app (landing →
  // Log in → /dashboard), and GA4's history-change page views would then
  // record private app routes. GA's opt-out flag blocks every hit while no
  // public page is mounted; re-enabled (with a manual page view) on return.
  useEffect(() => {
    const w = window as unknown as Record<string, unknown> & { gtag?: (...a: unknown[]) => void };
    const flag = `ga-disable-${GA_MEASUREMENT_ID}`;
    const wasDisabled = w[flag] === true;
    w[flag] = false;
    if (wasDisabled && typeof w.gtag === 'function' && PROD_HOSTS.includes(location.hostname)) {
      w.gtag('event', 'page_view', {
        page_location: location.origin + location.pathname,
        page_title: document.title,
      });
    }
    return () => {
      w[flag] = true;
    };
  }, []);

  return (
    <>
      <Script
        id="ga4-src"
        strategy="afterInteractive"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
      />
      <Script id="ga4-init" strategy="afterInteractive">
        {`(function(){
  if (${JSON.stringify(PROD_HOSTS)}.indexOf(location.hostname) === -1) return;
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', '${GA_MEASUREMENT_ID}', {
    page_location: location.origin + location.pathname,
    page_referrer: document.referrer ? document.referrer.split('?')[0] : undefined
  });
})();`}
      </Script>
    </>
  );
}

/** FAQPage structured data (schema.org) — helps search rich results + AI answers. */
export function FaqJsonLd({ items }: { items: { q: string; a: string }[] }) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
  return (
    <script
      type="application/ld+json"
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\u003c') }}
    />
  );
}
