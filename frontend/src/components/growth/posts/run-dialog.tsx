'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { fullMoney } from '@/lib/format-number';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { brandPick, budgetHint, CTA_LABEL, isWebLink, postsApi, tiktokText, titleOf, type GrowthPost, type PostCampaign, type PostOptions, type RunMode, type RunPostsInput, type RunPostsResult, type Typed } from '@/lib/growth-posts';
import type { Place } from './where-panel';
import { Overlay } from './overlay';
import { Thumb } from './thumb';

const MODES: Array<[RunMode, string, string]> = [
  ['campaign', 'New campaign', 'Its own goal and budget'],
  ['adset', 'New ad set', 'Another audience in a running campaign'],
  ['existing', 'Existing ad set', 'Joins ads already running'],
];

/** Run the picked posts: new campaign, new ad set, or into an ad set that already runs. */
export function RunDialog({ accountId, username, currency, posts, campaigns, place, given, onClose, onDone }: {
  accountId: number;
  username: string | null;
  currency: string | null;
  posts: GrowthPost[];
  campaigns: PostCampaign[];
  place: Place;
  onClose: () => void;
  given: Typed | null;
  onDone: (r: RunPostsResult, typed: Typed) => void;
}) {
  const withSets = campaigns.filter((c) => c.canAddSet);
  const [mode, setMode] = useState<RunMode>(place.mode);
  const [campaignId, setCampaignId] = useState(place.campaignId ?? withSets[0]?.id ?? '');
  const [adsetId, setAdsetId] = useState(place.adsetId ?? '');
  const [name, setName] = useState(given?.name ?? (posts.length === 1 ? tiktokText(titleOf(posts[0]), 60) || 'New campaign' : `${posts.length} posts`));
  const [goal, setGoal] = useState<'sales' | 'traffic'>('sales');
  const [pixelId, setPixelId] = useState('');
  const [audienceId, setAudienceId] = useState('');
  const [excludeId, setExcludeId] = useState('');
  const [budget, setBudget] = useState(place.budget ?? '');
  const [cta, setCta] = useState('SHOP_NOW');
  const [links, setLinks] = useState<Record<number, string>>(given?.links ?? {});
  // A Drive file has no post behind it, so its ad needs words and a Page.
  const files = posts.filter((p) => p.source === 'drive');
  const [words, setWords] = useState<Record<number, { text: string; headline: string }>>(() => Object.fromEntries(files.map((p) => [p.id, { text: (p.caption ?? '').split('\n').slice(1).join('\n').trim(), headline: tiktokText(titleOf(p), 60) }])));
  const say = (id: number, d: Partial<{ text: string; headline: string }>) => setWords((w) => ({ ...w, [id]: { ...w[id], ...d } }));
  const [pageId, setPageId] = useState('');
  const [skipCities, setSkipCities] = useState(true);
  const [watch, setWatch] = useState(true);
  const [show, setShow] = useState(0);
  const [opts, setOpts] = useState<PostOptions | null>(null);
  const [optsErr, setOptsErr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const [ask, setAsk] = useState(0);
  useEffect(() => {
    let live = true;
    setOptsErr(null);
    postsApi.options(accountId)
      .then((o) => {
        if (!live) return;
        setOpts(o);
        setPixelId((v) => v || o.pixelId || brandPick(o.pixels, [...posts.map((p) => p.username), o.defaultUrl]));
        setPageId((v) => v || brandPick(o.pages, [o.defaultUrl]));
      })
      .catch((e) => live && setOptsErr(e instanceof ApiError ? e.userMessage : 'Meta did not answer.'));
    return () => { live = false; };
    // The picked posts stay the same while this is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, ask]);

  const camp = campaigns.find((c) => c.id === campaignId) ?? withSets[0];
  const sets = (camp?.sets ?? []).filter((s) => s.website);
  const set = sets.find((s) => s.id === adsetId) ?? sets[0];
  const shared = mode === 'adset' && !!camp?.sharedBudget;
  const link = (p: GrowthPost) => links[p.id] ?? opts?.defaultUrl ?? '';
  const audience = opts?.audiences.find((a) => a.id === audienceId);
  const cities = opts?.riskyCities ?? [];
  const post = posts[show % posts.length];
  const many = posts.length > 1;

  const problem =
    mode === 'campaign' && !name.trim() ? 'Name the campaign.'
      : mode === 'campaign' && goal === 'sales' && !pixelId ? 'Pick the pixel that counts orders.'
        : mode !== 'campaign' && !camp ? 'There is no running website campaign. Make a new one.'
          : mode === 'existing' && !set ? 'This campaign has no website ad set.'
            : mode !== 'existing' && !shared && !(Number(budget) > 0) ? 'Enter a daily budget.'
              : files.some((p) => !words[p.id].text.trim()) ? 'Write the text of the ad.'
              : files.some((p) => !words[p.id].headline.trim()) ? 'Write a headline.'
              : files.length > 0 && !pageId ? 'Pick the Facebook Page the ad comes from.'
              : posts.some((p) => !isWebLink(link(p))) ? 'Add a website link starting with https://.'
                : null;

  const go = async () => {
    setTried(true);
    if (problem || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    const body: RunPostsInput = {
      accountId, mode, cta, watch,
      items: posts.map((p) => ({ postId: p.id, url: link(p).trim(), ...(words[p.id] ? { text: words[p.id].text.trim(), headline: words[p.id].headline.trim() } : {}) })),
      ...(files.length ? { pageId } : {}),
      ...(mode === 'campaign' ? { name: name.trim(), goal, pixelId: goal === 'sales' ? pixelId : null } : {}),
      ...(mode === 'adset' ? { campaignId: camp!.id } : {}),
      ...(mode === 'existing' ? { adsetId: set!.id } : {}),
      ...(mode !== 'existing' ? {
        ...(shared ? {} : { budget: Number(budget) }),
        audienceId: audienceId || null, audienceName: audience?.name ?? null, excludeAudienceId: excludeId || null,
        excludeCities: skipCities ? cities.map(({ key, name: n }) => ({ key, name: n })) : [],
      } : {}),
    };
    try {
      onDone(await postsApi.run(body), { ...(mode === 'campaign' ? { name: name.trim() } : {}), links: Object.fromEntries(posts.map((p) => [p.id, link(p).trim()])) });
    } catch (e) {
      setError(e instanceof ApiError ? e.userMessage : 'The ad could not be made.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const chip = (on: boolean, label: string, click: () => void) => <button key={label} type="button" aria-pressed={on} onClick={click}>{label}</button>;

  return (
    <Overlay label="Run as ad" className="gp-build" onClose={() => !busy && onClose()}>
      <div className="gp-form">
        <h2>{many ? `Run ${posts.length} posts as ads` : 'Run this as an ad'}</h2>
        <div className="gp-modes">
          {MODES.map(([k, t, d]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}><b>{t}</b><span className="gp-mut gp-sm">{d}</span></button>)}
        </div>

        {mode === 'campaign' && (
          <>
            <div className="gp-f"><label htmlFor="gp-name">Campaign name</label><input id="gp-name" type="text" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="gp-f"><b>What do you want from it?</b><div className="gp-opts">{chip(goal === 'sales', 'Website orders', () => setGoal('sales'))}{chip(goal === 'traffic', 'Website visits', () => setGoal('traffic'))}</div></div>
            {goal === 'sales' && opts && (
              <div className="gp-f"><label htmlFor="gp-pixel">Pixel that counts orders</label>
                <select id="gp-pixel" value={pixelId} onChange={(e) => setPixelId(e.target.value)}><option value="">Pick one</option>{opts.pixels.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
            )}
          </>
        )}
        {mode !== 'campaign' && (
          <div className={mode === 'existing' ? 'gp-f gp-two' : 'gp-f'}>
            <div><label htmlFor="gp-camp" className="mb-1.5 block font-extrabold">Campaign</label>
              <select id="gp-camp" value={camp?.id ?? ''} onChange={(e) => { setCampaignId(e.target.value); setAdsetId(''); }}>{withSets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            {mode === 'existing' && <div><label htmlFor="gp-set" className="mb-1.5 block font-extrabold">Ad set</label>
              <select id="gp-set" value={set?.id ?? ''} onChange={(e) => setAdsetId(e.target.value)}>{sets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>}
          </div>
        )}

        {mode === 'existing' ? (
          <div className="gp-f"><b>What it joins</b><p className="gp-mut">Same audience, places and budget as the ads already in this ad set{set?.dailyBudget != null ? `: ${fullMoney(set.dailyBudget, currency)} a day` : camp?.dailyBudget != null ? `: ${fullMoney(camp.dailyBudget, currency)} a day for the whole campaign` : ''}. The budget does not go up.</p></div>
        ) : (
          <>
            <div className="gp-f"><b>Who should see it?</b>
              {!opts && !optsErr ? <Skeleton className="h-12 w-full" /> : (
                <div className="gp-two">
                  <select aria-label="Show it to" value={audienceId} onChange={(e) => setAudienceId(e.target.value)}><option value="">New people, Meta finds them</option>{opts?.audiences.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                  <select aria-label="Leave out" value={excludeId} onChange={(e) => setExcludeId(e.target.value)}><option value="">Leave nobody out</option>{opts?.audiences.map((a) => <option key={a.id} value={a.id}>Leave out: {a.name}</option>)}</select>
                </div>
              )}
              <p className="gp-mut gp-sm mt-1.5">{mode === 'adset' ? 'Goal, pixel and country are copied from an ad set already in this campaign.' : 'Ages 18 and up, in your own country.'}</p>
            </div>
            <div className="gp-f"><label htmlFor="gp-budget">Budget a day{currency ? `, in ${currency}` : ''}</label>
              {shared ? <p className="gp-mut">Uses the {camp?.dailyBudget != null ? `${fullMoney(camp.dailyBudget, currency)} a day` : 'budget'} this campaign already has. Meta splits it between the ad sets.</p>
                : <input id="gp-budget" type="number" inputMode="decimal" min={1} placeholder={budgetHint(currency)} value={budget} onChange={(e) => setBudget(e.target.value)} />}</div>
          </>
        )}

        {files.length > 0 && opts && opts.pages.length > 1 && (
          <div className="gp-f"><label htmlFor="gp-page">Page the ad comes from</label><select id="gp-page" value={pageId} onChange={(e) => setPageId(e.target.value)}><option value="">Pick one</option>{opts.pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        )}
        {files.map((p) => (
          <div key={p.id} className="gp-f gp-each">
            <Thumb src={p.thumb} />
            <div>
              <b className="gp-cut">{titleOf(p)}</b>
              <label htmlFor={`gp-t${p.id}`}>Text of the ad</label>
              <textarea id={`gp-t${p.id}`} rows={3} maxLength={2000} value={words[p.id].text} onChange={(e) => say(p.id, { text: e.target.value })} />
              <label htmlFor={`gp-h${p.id}`}>Headline</label>
              <input id={`gp-h${p.id}`} type="text" maxLength={60} value={words[p.id].headline} onChange={(e) => say(p.id, { headline: e.target.value })} />
            </div>
          </div>
        ))}
        <div className="gp-f"><b>{many ? 'Where does each one send people?' : 'Where does it send people?'}</b>
          {posts.map((p) => (
            <div key={p.id} className={many ? 'gp-linkrow' : undefined}>
              {many && <Thumb src={p.thumb} />}
              <input type="url" aria-label={`Website link for ${titleOf(p)}`} placeholder="https://your-shop.com/products/…" value={link(p)} onChange={(e) => setLinks((l) => ({ ...l, [p.id]: e.target.value }))} />
            </div>
          ))}
          <p className="gp-mut gp-sm mt-1.5">The product’s own page sells better than the home page.</p>
        </div>
        <div className="gp-f"><b>Button on the ad</b><div className="gp-opts">{Object.entries(CTA_LABEL).map(([k, l]) => chip(cta === k, l, () => setCta(k)))}</div></div>
        <div className="gp-f"><b>Safety</b>
          <label className="gp-check"><input type="checkbox" checked={watch} onChange={(e) => setWatch(e.target.checked)} /><span><b>Tell me if it loses money</b><span className="gp-mut gp-sm">Adds a rule: under 1.5× back over 3 days, CodesApp suggests pausing it. It never pauses by itself.</span></span></label>
          {mode !== 'existing' && cities.length > 0 && <label className="gp-check"><input type="checkbox" checked={skipCities} onChange={(e) => setSkipCities(e.target.checked)} /><span><b>Leave out cities with many returns</b><span className="gp-mut gp-sm">{cities.map((c) => `${c.name} ${Math.round(c.rate * 100)}%`).join(', ')}</span></span></label>}
        </div>
      </div>

      <div className="gp-see">
        <div className="gp-ig">
          <div className="who"><i aria-hidden /><span>{username ?? 'your account'}<small>Sponsored</small></span></div>
          <Thumb src={post.thumb} />
          <div className="cta"><span>{CTA_LABEL[cta]}</span><ChevronRight size={18} aria-hidden /></div>
          {(words[post.id]?.text ?? post.caption) && <p>{words[post.id]?.text ?? post.caption}</p>}
        </div>
        {many && <Button variant="secondary" onClick={() => setShow((n) => n + 1)}>Show next post ({(show % posts.length) + 1} of {posts.length})</Button>}
        <div className="gp-tree" aria-label="What will be made">
          <div><span className="gp-cut">{mode === 'campaign' ? name || 'New campaign' : camp?.name}</span><span className={mode === 'campaign' ? 'gp-tag go' : 'gp-tag'}>{mode === 'campaign' ? 'New' : camp?.on ? 'Running' : 'Off'}</span></div>
          <div><span className="gp-cut">{mode === 'existing' ? set?.name : audience?.name ?? 'New people'}</span><span className={mode === 'existing' ? 'gp-tag' : 'gp-tag go'}>{mode === 'existing' ? (set?.on ? 'Running' : 'Off') : 'New'}</span></div>
          {posts.map((p) => <div key={p.id}><Thumb src={p.thumb} /><span className="gp-cut">{titleOf(p)}</span><span className="gp-tag go">New</span></div>)}
        </div>
        <div className="gp-foot">
          {optsErr && <p className="gp-stop">{optsErr} <button type="button" className="!min-h-0 !w-auto font-bold underline" onClick={() => setAsk((n) => n + 1)}>Try again</button></p>}
          {error && <p className="gp-stop" role="alert">{error}</p>}
          {tried && problem && <p className="gp-stop" role="alert">{problem}</p>}
          <span className="gp-mut gp-sm">{mode === 'existing' ? 'Shows where this ad set shows.' : posts.every((p) => !p.instagram) ? 'Shows on Facebook only.' : 'Shows on Instagram and Facebook.'} Made switched off, so nothing is spent yet.{files.length ? ' Sending a file takes a few minutes; you can leave this page.' : ''}</span>
          <Button loading={busy} onClick={go}>{busy ? 'Making it at Meta…' : many ? `Make ${posts.length} ads` : 'Make the ad'}</Button>
          <Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </Overlay>
  );
}
