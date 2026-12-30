'use client';

import { useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { fullMoney } from '@/lib/format-number';
import { Button } from '@/components/ui/button';
import { brandPick, hasEmoji, isWebLink, postsApi, tiktokText, titleOf, type GrowthPost, type PostCampaign, type Typed } from '@/lib/growth-posts';
import { Overlay } from './overlay';
import { Thumb } from './thumb';
import type { Plan } from './where-panel';

const MAX = 100;

/** The TikTok half: name, goal, link, and the text for videos sent from Facebook or Instagram. */
export function TikTokDialog({ accountId, currency, posts, campaigns, plan, defaultUrl, given, onClose, onDone }: {
  accountId: number;
  currency: string | null;
  posts: GrowthPost[];
  campaigns: PostCampaign[];
  plan: NonNullable<Plan['tiktok']>;
  defaultUrl: string;
  onClose: () => void;
  given: Typed | null;
  onDone: (logId: number, typed: Typed) => void;
}) {
  const { options: o } = plan;
  const camp = campaigns.find((c) => c.sets.some((s) => s.id === plan.adsetId));
  const group = camp?.sets.find((s) => s.id === plan.adsetId);
  const sent = posts.filter((p) => p.source !== 'tiktok');
  const [name, setName] = useState(given?.name ?? (posts.length === 1 ? tiktokText(titleOf(posts[0]), 60) : `${posts.length} posts`));
  const [goal, setGoal] = useState<'sales' | 'traffic'>(o.pixels.length ? 'sales' : 'traffic');
  const [pixelId, setPixelId] = useState(() => brandPick(o.pixels, [...posts.map((p) => p.username), defaultUrl]));
  const [identityId, setIdentityId] = useState(() => brandPick(o.identities, [...posts.map((p) => p.username), defaultUrl]));
  const [links, setLinks] = useState<Record<number, string>>(given?.links ?? {});
  const [texts, setTexts] = useState<Record<number, string>>(() => Object.fromEntries(sent.map((p) => [p.id, tiktokText(p.caption)])));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const link = (p: GrowthPost) => links[p.id] ?? defaultUrl;
  const long = (t: string) => Array.from(t.trim()).length > MAX;

  const problem =
    !group && !name.trim() ? 'Name the campaign.'
      : !group && goal === 'sales' && !pixelId ? 'Pick the TikTok pixel that counts orders.'
        : !group && !o.location ? 'TikTok did not give your country. Close this and try again in a minute.'
          : sent.length > 0 && !identityId ? (o.identities.length ? 'Pick the TikTok account the ad runs from.' : 'No TikTok account can make this ad. Link one in TikTok Ads Manager, under Identity.')
            : sent.some((p) => !texts[p.id]?.trim()) ? 'Write the ad text.'
              : sent.some((p) => long(texts[p.id] ?? '')) ? `TikTok ad text can be at most ${MAX} characters.`
                : sent.some((p) => hasEmoji(texts[p.id] ?? '')) ? 'TikTok does not allow emoji in the ad text.'
                  : posts.some((p) => !isWebLink(link(p))) ? 'Add a website link starting with https://.'
                    : null;

  const go = async () => {
    setTried(true);
    if (problem || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const r = await postsApi.runTikTok({
        accountId,
        items: posts.map((p) => ({ postId: p.id, url: link(p).trim(), ...(p.source !== 'tiktok' ? { text: texts[p.id].trim() } : {}) })),
        ...(group ? { mode: 'existing', adsetId: group.id } : { mode: 'campaign', name: name.trim(), goal, pixelId: goal === 'sales' ? pixelId : null, budget: Number(plan.budget), locationId: o.location?.id ?? null }),
        identityId: sent.length ? identityId : null,
      });
      onDone(r.logId, { ...(group ? {} : { name: name.trim() }), links: Object.fromEntries(posts.map((p) => [p.id, link(p).trim()])) });
    } catch (e) {
      setError(e instanceof ApiError ? e.userMessage : 'The TikTok ad could not be started.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const chip = (on: boolean, label: string, click: () => void, disabled = false) => <button type="button" aria-pressed={on} disabled={disabled} onClick={click}>{label}</button>;

  return (
    <Overlay label="Run on TikTok" className="gp-build" onClose={() => !busy && onClose()}>
      <div className="gp-form">
        <h2>{posts.length > 1 ? `Run ${posts.length} posts on TikTok` : 'Run this post on TikTok'}</h2>
        {o.warnings.length > 0 && <p className="gp-stop mt-4">{o.warnings.join(' ')}</p>}
        {group ? (
          <div className="gp-f"><b>What it joins</b><p className="gp-mut">{group.name} in {camp?.name}. Same people and budget as the ads already there. The budget does not go up.</p></div>
        ) : (
          <>
            <div className="gp-f"><label htmlFor="gt-name">Campaign name</label><input id="gt-name" type="text" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="gp-f"><b>What do you want from it?</b><div className="gp-opts">{chip(goal === 'sales', 'Website orders', () => setGoal('sales'), !o.pixels.length)}{chip(goal === 'traffic', 'Website visits', () => setGoal('traffic'))}</div>
              {!o.pixels.length && <p className="gp-mut gp-sm mt-1.5">Orders need a TikTok pixel on this ad account.</p>}</div>
            {goal === 'sales' && o.pixels.length > 0 && (
              <div className="gp-f"><label htmlFor="gt-pixel">Pixel that counts orders</label><select id="gt-pixel" value={pixelId} onChange={(e) => setPixelId(e.target.value)}>{!pixelId && <option value="">Pick one</option>}{o.pixels.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
            )}
          </>
        )}
        {sent.length > 0 && o.identities.length > 0 && (
          <div className="gp-f"><label htmlFor="gt-who">TikTok account the ad runs from</label><select id="gt-who" value={identityId} onChange={(e) => setIdentityId(e.target.value)}>{!identityId && <option value="">Pick one</option>}{o.identities.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></div>
        )}
        {posts.map((p) => (
          <div key={p.id} className="gp-f gp-each">
            <Thumb src={p.thumb} />
            <div>
              <b className="gp-cut">{titleOf(p)}</b>
              {p.source !== 'tiktok' && (
                <>
                  <label htmlFor={`gt-t${p.id}`}>Text on the ad <span className="gp-mut">{Array.from(texts[p.id] ?? '').length} of {MAX}</span></label>
                  <textarea id={`gt-t${p.id}`} rows={2} value={texts[p.id] ?? ''} aria-invalid={long(texts[p.id] ?? '')} onChange={(e) => setTexts((t) => ({ ...t, [p.id]: e.target.value }))} />
                </>
              )}
              <label htmlFor={`gt-l${p.id}`}>Website link</label>
              <input id={`gt-l${p.id}`} type="url" placeholder="https://your-shop.com/products/…" value={link(p)} onChange={(e) => setLinks((l) => ({ ...l, [p.id]: e.target.value }))} />
            </div>
          </div>
        ))}
      </div>
      <div className="gp-see">
        <h3 className="text-xl font-extrabold">What will be made</h3>
        <div className="gp-tree">
          <div><span className="gp-cut">{group ? camp?.name : name || 'New campaign'}</span><span className={group ? 'gp-tag' : 'gp-tag go'}>{group ? (camp?.on ? 'Running' : 'Off') : 'New'}</span></div>
          <div><span className="gp-cut">{group ? group.name : o.location ? `People in ${o.location.name}` : 'People in your country'}</span><span className={group ? 'gp-tag' : 'gp-tag go'}>{group ? (group.on ? 'Running' : 'Off') : 'New'}</span></div>
          {posts.map((p) => <div key={p.id}><Thumb src={p.thumb} /><span className="gp-cut">{titleOf(p)}</span><span className="gp-tag go">New</span></div>)}
        </div>
        {!group && <p><b>{fullMoney(Number(plan.budget), currency)} a day</b> once you turn it on.</p>}
        {sent.length > 0 && <p className="gp-mut gp-sm">The {sent.length > 1 ? 'videos are' : 'video is'} sent to your TikTok ad account. {sent.length > 1 ? 'They show' : 'It shows'} only as an ad, never on your TikTok profile.</p>}
        <p className="gp-mut gp-sm">TikTok picks the button text itself.</p>
        <div className="gp-foot">
          {error && <p className="gp-stop" role="alert">{error}</p>}
          {tried && problem && <p className="gp-stop" role="alert">{problem}</p>}
          <span className="gp-mut gp-sm">Made switched off, so nothing is spent yet.{sent.length ? ' Sending a video takes a few minutes; you can leave this page.' : ''}</span>
          <Button loading={busy} onClick={go}>{posts.length > 1 ? `Make ${posts.length} TikTok ads` : 'Make the TikTok ad'}</Button>
          <Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </Overlay>
  );
}
