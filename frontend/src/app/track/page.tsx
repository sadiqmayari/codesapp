import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TrackLanding } from '@/components/tracking/track-landing';
import { TRACK_FAQ } from '@/components/tracking/track-guide-content';
import { FaqJsonLd, PublicAnalytics } from '@/components/analytics/public-analytics';

// The bare landing (track.codentra.pk/) is a public tool, so — unlike the
// per-order pages under /track/<slug>/<orderId> — it may be indexed.
export const metadata: Metadata = {
  title: 'Track your parcel · CodesApp',
  description:
    'Track a parcel by its tracking number — TCS, Leopards, M&P, PostEx, Trax, Rocket, RapidXpk and DEX parcels booked through CodesApp.',
  robots: { index: true, follow: true },
};

export default function TrackLandingPage() {
  return (
    <>
      <FaqJsonLd items={TRACK_FAQ} />
      <PublicAnalytics />
      <Suspense fallback={null}>
        <TrackLanding />
      </Suspense>
    </>
  );
}
