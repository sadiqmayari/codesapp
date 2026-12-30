'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { Playable } from '@/lib/growth-posts';
import { Thumb } from './thumb';

/**
 * Plays a post or an ad straight from Meta or TikTok to this browser (nothing is stored or
 * passed through CodesApp). The link is asked for on every press: it expires.
 * No file (licensed music) = the app's own player, or Meta's preview of the ad.
 */
export function Player({ load, poster, permalink, label, auto, small, onNoFile, onStop }: {
  load: () => Promise<Playable>;
  poster: string | null;
  permalink?: string | null;
  label: string;
  /** Start at once. */
  auto?: boolean;
  /** On a card: an app's own player does not fit, so `onNoFile` opens the big view. */
  small?: boolean;
  onNoFile?: () => void;
  onStop?: () => void;
}) {
  const [got, setGot] = useState<Playable | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noFile, setNoFile] = useState(false);
  const alive = useRef(true);
  const fns = useRef({ load, onNoFile });
  fns.current = { load, onNoFile };
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const start = useCallback(async () => {
    setBusy(true);
    setError(null);
    setNoFile(false);
    try {
      const r = await fns.current.load();
      if (!alive.current) return;
      if (!r.url && small) fns.current.onNoFile?.();
      else if (!r.url && !r.embed && !r.preview) setError('There is no video to play for this one.');
      else setGot(r);
    } catch (e) {
      if (alive.current) setError(e instanceof ApiError ? e.userMessage : 'The video did not load.');
    } finally {
      if (alive.current) setBusy(false);
    }
  }, [small]);
  useEffect(() => { if (auto) void start(); }, [auto, start]);

  const failed = () => {
    if (small) onNoFile?.();
    else if (got?.embed || got?.preview) setNoFile(true);
    else { setGot(null); setError('This browser could not play the video.'); }
  };

  if (got?.url && !noFile) {
    return (
      // Customers' own videos: Meta gives no caption file.
      // eslint-disable-next-line jsx-a11y/media-has-caption
      <video className="gp-video" src={got.url} poster={poster ?? undefined} controls autoPlay playsInline aria-label={label} onError={failed} onEnded={onStop} />
    );
  }
  const frame = got?.embed ?? got?.preview;
  if (got && frame) return <iframe className="gp-video" src={frame} title={label} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen />;
  return (
    <>
      {!small && <Thumb src={poster} />}
      <button type="button" className={cn('gp-play', !small && 'lg')} onClick={() => void start()} disabled={busy} aria-label={`Play ${label}`}>
        {busy ? <Loader2 size={26} className="animate-spin" aria-hidden /> : <Play size={26} fill="currentColor" aria-hidden />}
      </button>
      {error && (
        <p className="gp-noplay" role="alert">{error}{permalink && <> <a href={permalink} target="_blank" rel="noreferrer">Watch it there</a></>}</p>
      )}
    </>
  );
}
