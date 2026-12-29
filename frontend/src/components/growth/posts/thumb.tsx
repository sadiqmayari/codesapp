'use client';

import { useEffect, useState } from 'react';

/** Instagram's picture links expire: a dead one becomes a plain tile, never a broken image. */
export function Thumb({ src, className, title, draggable }: { src: string | null; className?: string; title?: string; draggable?: boolean }) {
  const [dead, setDead] = useState(false);
  useEffect(() => setDead(false), [src]);
  if (!src || dead) return <i className={className} title={title} aria-hidden />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" title={title} className={className} loading="lazy" draggable={draggable ?? false} referrerPolicy="no-referrer" onError={() => setDead(true)} />;
}
