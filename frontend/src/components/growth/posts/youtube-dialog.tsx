'use client';

import { useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { fullMoney } from '@/lib/format-number';
import { Button } from '@/components/ui/button';
import { hasEmoji, isWebLink, postsApi, tiktokText, titleOf, youtubeHeadline, type GrowthPost, type PostCampaign, type Typed } from '@/lib/growth-posts';
import { Overlay } from './overlay';
import { Thumb } from './thumb';
import type { Plan } from './where-panel';

const HEAD = 40;
const TEXT = 90;
const BUSINESS = 25;
const len = (t: string) => Array.from(t.trim()).length;

/** The YouTube half (Google Ads): business name, logo, and a headline and description for each video. */
export function YoutubeDialog({ accountId, currency, posts, campaigns, plan, defaultUrl, given, onClose, onDone }: {
  accountId: number;
  currency: string | null;
  posts: GrowthPost[];
  campaigns: PostCampaign[];
  plan: NonNullable<Plan['youtube']>;
  defaultUrl: string;
  onClose: () => void;
  given: Typed | null;
  onDone: (logId: number) => void;
}) {
  const { options: o } = plan;
  const camp = campaigns.find((c) => c.sets.some((s) => s.id === plan.adsetId));
  const group = camp?.sets.find((s) => s.id === plan.adsetId);
  const sent = posts.filter((p) => p.source !== 'youtube').length;
  const [name, setName] = useState(given?.name ?? (posts.length === 1 ? tiktokText(titleOf(posts[0]), 60) : `${posts.length} videos`));
  const [goal, setGoal] = useState<'sales' | 'traffic'>(o.countsOrders ? 'sales' : 'traffic');
  const [business, setBusiness] = useState(o.businessName);
  const [logo, setLogo] = useState(o.logo ?? '');
  const [form, setForm] = useState<Record<number, { url: string; headline: string; description: string }>>(() =>
    Object.fromEntries(posts.map((p) => [p.id, { url: given?.links[p.id] ?? defaultUrl, headline: youtubeHeadline(p.caption), description: tiktokText(p.caption, TEXT) }])));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const logos = [...(o.shopLogo ? [{ id: 'shop', url: o.shopLogo }] : []), ...o.logos];
  const all = posts.map((p) => form[p.id]);
  const set = (id: number, d: Partial<{ url: string; headline: string; description: string }>) => setForm((f) => ({ ...f, [id]: { ...f[id], ...d } }));

  const problem =
    !group && !name.trim() ? 'Name the campaign.'
      : !group && !o.country ? 'Making YouTube ads for your country is not possible from here yet.'
        : !business.trim() ? 'Add the business name.'
          : len(business) > BUSINESS ? `The business name can be at most ${BUSINESS} characters.`
            : !logo ? logos.length ? 'Pick the logo of this shop.' : 'Google needs a square logo. Add your shop logo in Settings, General, then open this again.'
              : all.some((f) => !f.headline.trim()) ? 'Write a headline.'
                : all.some((f) => len(f.headline) > HEAD) ? `A headline can be at most ${HEAD} characters.`
                  : all.some((f) => f.headline.includes('!')) ? 'Google does not allow ! in a headline.'
                    : all.some((f) => !f.description.trim()) ? 'Write a description.'
                      : all.some((f) => len(f.description) > TEXT) ? `A description can be at most ${TEXT} characters.`
                        : all.some((f) => hasEmoji(f.headline) || hasEmoji(f.description)) ? 'Google does not allow emoji in ad texts.'
                          : all.some((f) => !isWebLink(f.url)) ? 'Add a website link starting with https://.'
                            : null;

  const go = async () => {
    setTried(true);
    if (problem || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const r = await postsApi.runYoutube({
        accountId,
        items: posts.map((p) => ({ postId: p.id, url: form[p.id].url.trim(), headline: form[p.id].headline.trim(), description: form[p.id].description.trim() })),
        ...(group ? { mode: 'existing', adsetId: group.id } : { mode: 'campaign', name: name.trim(), goal, budget: Number(plan.budget) }),
        businessName: business.trim(),
        logo,
      });
      onDone(r.logId);
    } catch (e) {
      setError(e instanceof ApiError ? e.userMessage : 'The YouTube ad could not be started.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const chip = (on: boolean, label: string, click: () => void, disabled = false) => <button type="button" aria-pressed={on} disabled={disabled} onClick={click}>{label}</button>;

  return (
    <Overlay label="Run on YouTube" className="gp-build" onClose={() => !busy && onClose()}>
      <div className="gp-form">
        <h2>{posts.length > 1 ? `Run ${posts.length} videos on YouTube` : 'Run this video on YouTube'}</h2>
        {o.warnings.length > 0 && <p className="gp-stop mt-4">{o.warnings.join(' ')}</p>}
        {group ? (
          <div className="gp-f"><b>What it joins</b><p className="gp-mut">{group.name} in {camp?.name}. Same people and budget as the ads already there. The budget does not go up.</p></div>
        ) : (
          <>
            <div className="gp-f"><label htmlFor="gy-name">Campaign name</label><input id="gy-name" type="text" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="gp-f"><b>What do you want from it?</b><div className="gp-opts">{chip(goal === 'sales', 'Website orders', () => setGoal('sales'), !o.countsOrders)}{chip(goal === 'traffic', 'Website visits', () => setGoal('traffic'))}</div>
              {!o.countsOrders && <p className="gp-mut gp-sm mt-1.5">Google does not count orders on this account yet. Set up conversions in Google Ads to aim for orders.</p>}</div>
          </>
        )}
        <div className="gp-f"><label htmlFor="gy-biz">Business name <span className="gp-mut">{len(business)} of {BUSINESS}</span></label><input id="gy-biz" type="text" value={business} onChange={(e) => setBusiness(e.target.value)} /></div>
        <div className="gp-f"><b>Logo</b>
          {logos.length ? (
            <div className="gp-logos">
              {logos.map((l) => <button key={l.id} type="button" aria-pressed={logo === l.id} aria-label={l.id === 'shop' ? 'Your shop logo' : 'Logo from Google Ads'} onClick={() => setLogo(l.id)}><Thumb src={l.url} /></button>)}
            </div>
          ) : <p className="gp-mut">Google needs a square logo. Add your shop logo in Settings, General, then open this again.</p>}
        </div>
        {posts.map((p) => (
          <div key={p.id} className="gp-f gp-each">
            <Thumb src={p.thumb} />
            <div>
              <b className="gp-cut">{titleOf(p)}</b>
              <label htmlFor={`gy-h${p.id}`}>Headline <span className="gp-mut">{len(form[p.id].headline)} of {HEAD}</span></label>
              <input id={`gy-h${p.id}`} type="text" value={form[p.id].headline} onChange={(e) => set(p.id, { headline: e.target.value })} />
              <label htmlFor={`gy-d${p.id}`}>Description <span className="gp-mut">{len(form[p.id].description)} of {TEXT}</span></label>
              <textarea id={`gy-d${p.id}`} rows={2} value={form[p.id].description} aria-invalid={len(form[p.id].description) > TEXT} onChange={(e) => set(p.id, { description: e.target.value })} />
              <label htmlFor={`gy-l${p.id}`}>Website link</label>
              <input id={`gy-l${p.id}`} type="url" placeholder="https://your-shop.com/products/…" value={form[p.id].url} onChange={(e) => set(p.id, { url: e.target.value })} />
            </div>
          </div>
        ))}
      </div>
      <div className="gp-see">
        <h3 className="text-xl font-extrabold">What will be made</h3>
        <div className="gp-tree">
          <div><span className="gp-cut">{group ? camp?.name : name || 'New campaign'}</span><span className={group ? 'gp-tag' : 'gp-tag go'}>{group ? (camp?.on ? 'Running' : 'Off') : 'New'}</span></div>
          <div><span className="gp-cut">{group ? group.name : `People in ${o.country ?? 'your country'}`}</span><span className={group ? 'gp-tag' : 'gp-tag go'}>{group ? (group.on ? 'Running' : 'Off') : 'New'}</span></div>
          {posts.map((p) => <div key={p.id}><Thumb src={p.thumb} /><span className="gp-cut">{titleOf(p)}</span><span className="gp-tag go">New</span></div>)}
        </div>
        {!group && <p><b>{fullMoney(Number(plan.budget), currency)} a day</b> once you turn it on.</p>}
        {sent > 0 && <p className="gp-mut gp-sm">{sent > 1 ? 'The videos are' : 'The video is'} put on YouTube unlisted, on a channel Google keeps for your ad account. Nothing appears on your own channel.</p>}
        <p className="gp-mut gp-sm">Shows on YouTube and Shorts, and on Google’s Discover and Gmail.</p>
        <div className="gp-foot">
          {error && <p className="gp-stop" role="alert">{error}</p>}
          {tried && problem && <p className="gp-stop" role="alert">{problem}</p>}
          <span className="gp-mut gp-sm">Made switched off, so nothing is spent yet.{sent ? ' YouTube needs a few minutes with a new video; you can leave this page.' : ''}</span>
          <Button loading={busy} onClick={go}>{posts.length > 1 ? `Make ${posts.length} YouTube ads` : 'Make the YouTube ad'}</Button>
          <Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </Overlay>
  );
}
