'use client';

import { postsApi } from '@/lib/growth-posts';
import { Player } from './player';

/** An ad: its own video, or Meta's preview (which only opens for people signed in to Facebook with access to the ad account). */
export function AdPlayer({ adId, name, thumb, auto }: { adId: string; name: string; thumb: string | null; auto?: boolean }) {
  return (
    <div>
      <div className="gp-view ad"><Player load={() => postsApi.playAd(adId)} poster={thumb} label={name} auto={auto} /></div>
      <p className="gp-mut gp-sm mt-2">Plays from Meta. If it stays empty, sign in to Facebook in this browser with a person who can see the ad account.</p>
    </div>
  );
}
