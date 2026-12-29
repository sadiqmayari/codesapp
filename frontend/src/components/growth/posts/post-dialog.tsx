'use client';

import { ExternalLink } from 'lucide-react';
import { fmtDate } from '@/lib/utils';
import { fullMoney } from '@/lib/format-number';
import { Button } from '@/components/ui/button';
import { STATE_LABEL, titleOf, type GrowthPost, type PostMetric } from '@/lib/growth-posts';
import { Overlay } from './overlay';
import { Thumb } from './thumb';

const M: Array<[PostMetric, string]> = [['saves', 'Saves'], ['shares', 'Shares'], ['reach', 'Reach'], ['comments', 'Comments'], ['likes', 'Likes']];

/** One post: how it did against usual, the ads on it, and why Meta refused one. */
export function PostDialog({ post, currency, canRun, busy, onClose, onRun, onSkip }: {
  post: GrowthPost;
  currency: string | null;
  canRun: boolean;
  busy: boolean;
  onClose: () => void;
  onRun: () => void;
  onSkip: () => void;
}) {
  const rows = M.filter(([k]) => post.numbers[k] != null);
  const known = rows.some(([k]) => post.lift[k] != null);
  const note = post.ads.find((a) => a.state === 'rejected');
  return (
    <Overlay label="Post" className="gp-post" onClose={onClose}>
      <Thumb src={post.thumb} />
      <div className="gp-info">
        <span className="gp-mut flex flex-wrap items-center gap-x-3">
          <span className="capitalize">{post.kind}, {fmtDate(post.postedAt)}</span>
          {post.permalink && <a href={post.permalink} target="_blank" rel="noreferrer" className="inline-flex min-h-[32px] items-center gap-1 font-semibold underline">See it on Instagram <ExternalLink size={14} aria-hidden /></a>}
        </span>
        <h2>{titleOf(post)}</h2>
        {note && <p className="gp-stop"><b>Meta rejected the ad on this post.</b> {note.note ?? 'The reason is in Ads Manager, on the ad itself.'}</p>}
        {post.boostable === false && <p className="gp-stop">Instagram does not allow this post as an ad. Licensed music is the usual reason.</p>}
        {rows.length > 0 && (
          <div>
            <p className="gp-mut gp-sm">{known ? 'Against your usual post (the line)' : 'Not enough posts yet to say what is usual'}</p>
            {rows.map(([k, label]) => (
              <div key={k} className="gp-meter">
                <span>{label}</span>
                <i>{post.lift[k] != null && <b style={{ width: `${Math.min(100, post.lift[k]! * 25)}%` }} />}</i>
                <span><span className="gp-num text-lg">{post.numbers[k]!.toLocaleString('en-US')}</span>{post.lift[k] != null && <span className="gp-mut gp-sm"> {post.lift[k]}×</span>}</span>
              </div>
            ))}
          </div>
        )}
        {post.ads.length > 0 && (
          <div>
            <b>Ads on this post</b>
            <ul className="mt-1 divide-y divide-line">
              {post.ads.slice(0, 8).map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 py-2 text-[15px]">
                  <span className="min-w-0"><span className="block font-semibold [overflow-wrap:anywhere]">{a.adset ?? 'Ad set'}</span><span className="gp-mut gp-sm">{a.campaign}</span></span>
                  <span className="shrink-0 text-right gp-sm">{STATE_LABEL[a.state]}{a.spend > 0 && <span className="gp-mut block">{fullMoney(a.spend, currency)}, <span className="gp-num">{(a.net / a.spend).toFixed(1)}×</span></span>}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="gp-foot pt-2">
          {canRun && post.boostable !== false && <Button onClick={onRun}>{post.ads.length ? 'Run it somewhere else too' : 'Run as ad'}</Button>}
          {!post.ads.length && <Button variant="secondary" loading={busy} onClick={onSkip}>{post.skipped ? 'Bring it back' : 'No ad needed'}</Button>}
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </div>
      </div>
    </Overlay>
  );
}
