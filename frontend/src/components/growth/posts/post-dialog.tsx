'use client';

import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { fmtDate } from '@/lib/utils';
import { fullMoney } from '@/lib/format-number';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/icons/brand-logo';
import { APP_NAME, canGo, isVideo, metricName, NO_LABEL, PLATFORM_NAME, postsApi, STATE_LABEL, titleOf, versions, type CreativeLists, type GrowthPost, type LabelItem, type PostAd, type PostLabel, type PostMetric } from '@/lib/growth-posts';
import { Overlay } from './overlay';
import { Player } from './player';
import { Thumb } from './thumb';
import { MetaMarks } from './where-panel';

const M: Array<[PostMetric, string]> = [['saves', 'Saves'], ['shares', 'Shares'], ['reach', 'Reach'], ['comments', 'Comments'], ['likes', 'Likes']];

/** One post: play it, its labels, how it did against usual, the ads on it, and why Meta refused one. */
export function PostDialog({ post, lists, currency, canRun, busy, autoPlay, onClose, onRun, onSkip, onLabel, onEditLists, onRemove, onSplit }: {
  post: GrowthPost;
  lists: CreativeLists;
  currency: string | null;
  canRun: boolean;
  busy: boolean;
  autoPlay: boolean;
  onClose: () => void;
  onRun: () => void;
  onSkip: () => void;
  onLabel: (d: { category?: string; type?: string }) => Promise<void>;
  onEditLists: () => void;
  /** Drive file picked by a person: out of the library. */
  onRemove: () => void;
  /** This app's post is a different video. */
  onSplit: (v: GrowthPost) => void;
}) {
  const all = versions(post);
  const many = all.length > 1;
  const counted = all.map((v) => ({ v, rows: M.filter(([k]) => v.numbers[k] != null) })).filter((x) => x.rows.length);
  const known = counted.some(({ v, rows }) => rows.some(([k]) => v.lift[k] != null));
  const note = post.ads.find((a) => a.state === 'rejected');
  const [saving, setSaving] = useState(false);
  const label = (id: string, title: string, l: PostLabel, items: LabelItem[], set: (v: string) => { category?: string; type?: string }) => (
    <div>
      <label htmlFor={id}>{title}</label>
      <select id={id} disabled={saving} value={l.id ?? NO_LABEL} onChange={async (e) => { setSaving(true); try { await onLabel(set(e.target.value)); } finally { setSaving(false); } }}>
        <option value={NO_LABEL}>None</option>
        {items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    </div>
  );
  const guess = post.category.by === 'caption' || post.type.by === 'caption';
  const on = (platform: PostAd['platform']) => {
    const ads = post.ads.filter((a) => a.platform === platform);
    if (!ads.length) return canGo(post, platform) ? 'No ad yet' : 'Not possible yet';
    const best = (['live', 'review', 'rejected', 'off', 'ended'] as const).find((s) => ads.some((a) => a.state === s))!;
    const spend = ads.reduce((t, a) => t + a.spend, 0);
    return `${STATE_LABEL[best]}${spend > 0 ? `, ${(ads.reduce((t, a) => t + a.net, 0) / spend).toFixed(1)}× back` : ''}`;
  };
  return (
    <Overlay label="Post" className="gp-post" onClose={onClose}>
      <div className="gp-view">
        {isVideo(post) ? <Player load={() => postsApi.play(post.id)} poster={post.thumb} permalink={post.permalink} label={titleOf(post)} auto={autoPlay} /> : <Thumb src={post.thumb} />}
      </div>
      <div className="gp-info">
        {many ? (
          <ul className="gp-vers">
            {all.map((v) => (
              <li key={v.id}><BrandMark brand={v.source === 'drive' ? 'gdrive' : v.source} size="xs" /><span>{APP_NAME[v.source]}{v.alsoOnFacebook ? ' and Facebook' : ''}, {fmtDate(v.postedAt)}</span>
                {v.permalink && <a href={v.permalink} target="_blank" rel="noreferrer">See it there</a>}
                {v.id !== post.id && <button type="button" disabled={busy} onClick={() => onSplit(v)}>Different video?</button>}</li>
            ))}
          </ul>
        ) : <span className="gp-mut flex flex-wrap items-center gap-x-3">
          <span>{post.file ? `${isVideo(post) ? 'Video' : 'Photo'} in Google Drive, ${fmtDate(post.postedAt)}` : `${APP_NAME[post.source]}${post.alsoOnFacebook ? ' and Facebook' : ''} ${post.kind}, ${fmtDate(post.postedAt)}`}</span>
          {post.permalink && <a href={post.permalink} target="_blank" rel="noreferrer" className="inline-flex min-h-[32px] items-center gap-1 font-semibold underline">See it there <ExternalLink size={14} aria-hidden /></a>}
        </span>}
        <h2>{titleOf(post)}</h2>
        {note && <p className="gp-stop"><b>{PLATFORM_NAME[note.platform]} rejected the ad on this post.</b> {note.note ?? `The reason is in ${note.platform === 'google' ? 'Google Ads' : note.platform === 'tiktok' ? 'TikTok Ads Manager' : 'Ads Manager'}, on the ad itself.`}</p>}
        {all.every((v) => v.boostable === false) && <p className="gp-stop">{post.source === 'tiktok' ? 'This TikTok post is not public, so it can’t run as an ad.' : 'Meta does not allow this post as an ad. Licensed music is the usual reason.'}</p>}

        <div className="gp-labels">
          {lists.categories.length > 0 && label('gp-cat', 'Category', post.category, lists.categories, (category) => ({ category }))}
          {lists.types.length > 0 && label('gp-type', 'Product type', post.type, lists.types, (type) => ({ type }))}
          <p className="gp-mut gp-sm">{guess ? 'Suggested from the caption. Change it if it is wrong. ' : ''}<button type="button" className="font-bold underline" onClick={onEditLists}>{lists.categories.length || lists.types.length ? 'Edit your lists' : 'Add categories and product types'}</button></p>
        </div>

        {post.file && (
          <p className="gp-mut">
            {post.file.picked ? 'From your own Drive. It stays private: it plays here only for people who are signed in to Google and can open it.' : post.file.approved ? 'From your Content board, approved.' : 'From your Content board. Nobody has approved it yet.'} It was never posted, so it has no likes yet.
            {post.file.contentId && <> <Link href={`/content/${post.file.contentId}`} className="font-bold underline">{post.file.approved ? 'Post it or see it on the board' : 'See it on the board'}</Link></>}
          </p>
        )}
        {counted.length > 0 && (
          <div>
            <b>{known ? 'Against your usual post' : 'Not enough posts yet to say what is usual'}</b>
            {counted.map(({ v, rows }) => (
              <div key={v.id}>
                {many && <p className="gp-mut gp-sm mt-2">On {APP_NAME[v.source]}</p>}
                {rows.map(([k]) => (
                  <div key={k} className="gp-meter">
                    <span className="capitalize">{metricName(v, k)}</span>
                    <i>{v.lift[k] != null && <b style={{ width: `${Math.min(100, v.lift[k]! * 25)}%` }} />}</i>
                    <span><span className="gp-num text-lg">{v.numbers[k]!.toLocaleString('en-US')}</span>{v.lift[k] != null && <span className="gp-mut gp-sm"> {v.lift[k]}×</span>}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        <div>
          <b>Where it runs</b>
          <div className="gp-runs">
            <div><MetaMarks /><span>Facebook and Instagram<small>{on('meta')}</small></span></div>
            <div><BrandMark brand="tiktok" size="sm" /><span>TikTok<small>{on('tiktok')}</small></span></div>
            <div><BrandMark brand="youtube" size="sm" /><span>YouTube<small>{on('google')}</small></span></div>
          </div>
        </div>
        {post.ads.length > 0 && (
          <div>
            <b>Ads on this post</b>
            <ul className="mt-1 divide-y divide-line">
              {post.ads.slice(0, 8).map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 py-2 text-[15px]">
                  <span className="min-w-0"><span className="block font-semibold [overflow-wrap:anywhere]">{a.adset ?? 'Ad set'}</span><span className="gp-mut gp-sm">{a.campaign}{a.byPicture && <><br />Matched by its picture</>}</span></span>
                  <span className="shrink-0 text-right gp-sm">{STATE_LABEL[a.state]}{a.spend > 0 && <span className="gp-mut block">{fullMoney(a.spend, currency)}, <span className="gp-num">{(a.net / a.spend).toFixed(1)}×</span></span>}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="gp-foot pt-2">
          {canRun && <Button onClick={onRun}>{post.ads.length ? 'Make another ad' : 'Make an ad'}</Button>}
          {post.file?.picked && <Button variant="secondary" loading={busy} onClick={onRemove}>Take out of the library</Button>}
          {!post.ads.length && !post.file && <Button variant="secondary" loading={busy} onClick={onSkip}>{post.skipped ? 'Put it back' : 'No ad needed'}</Button>}
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </div>
      </div>
    </Overlay>
  );
}
