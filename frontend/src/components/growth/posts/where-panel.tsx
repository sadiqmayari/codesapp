'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { fullMoney } from '@/lib/format-number';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/icons/brand-logo';
import { APP_NAME, budgetHint, isVideo, postsApi, tiktokGroupClosed, versionFor, versions, type GrowthPost, type PostCampaign, type RunMode, type TikTokOptions, type YoutubeOptions } from '@/lib/growth-posts';
import { Thumb } from './thumb';

export interface Place {
  mode: RunMode;
  campaignId?: string;
  adsetId?: string;
  budget?: string;
}
/** Where the picked posts go, one form after the other. */
export interface Plan {
  meta?: { place: Place; posts: number[] };
  tiktok?: { adsetId: string | null; budget: string; posts: number[]; options: TikTokOptions };
  youtube?: { adsetId: string | null; budget: string; posts: number[]; options: YoutubeOptions };
}

export const MetaMarks = () => <span className="gp-duo"><BrandMark brand="facebook" size="sm" /><BrandMark brand="instagram" size="sm" /></span>;

type How = { ok: boolean; title: string; note: string };

/** Tick where the picked posts should run. The form with link, button and people opens after it. */
export function WherePanel({ meta, tiktok, youtube, posts, campaigns, bestSetId, open, onClose, onClear, onNext }: {
  /** null = no account connected, or no right to make ads on it (`why`). */
  meta: { id: number; currency: string | null } | null;
  tiktok: { id: number; currency: string | null; campaigns: PostCampaign[] } | null;
  youtube: { id: number; currency: string | null; campaigns: PostCampaign[] } | null;
  posts: GrowthPost[];
  campaigns: PostCampaign[];
  bestSetId: string | null;
  /** Phones: the sheet is up. */
  open: boolean;
  onClose: () => void;
  onClear: () => void;
  onNext: (plan: Plan) => void;
}) {
  const on = (p: GrowthPost, ...apps: Array<GrowthPost['source']>) => versions(p).some((v) => apps.includes(v.source));
  // Until someone ticks: one place per post, Facebook and Instagram first.
  const first = (app: 'tiktok' | 'youtube') => posts.some((p) => on(p, app) && !on(p, 'instagram', 'facebook', 'drive', ...(app === 'youtube' ? (['tiktok'] as const) : [])));
  // The same video can be on several apps: each platform gets its own post of it.
  const metaPosts = useMemo(() => posts.map((p) => versionFor(p, 'meta')), [posts]);
  const ttPosts = useMemo(() => posts.map((p) => versionFor(p, 'tiktok')), [posts]);
  const ytPosts = useMemo(() => posts.map((p) => versionFor(p, 'google')), [posts]);
  const [ticks, setTicks] = useState<{ meta?: boolean; tiktok?: boolean; youtube?: boolean }>({});
  const onMeta = !!meta && (ticks.meta ?? posts.some((p) => on(p, 'instagram', 'facebook', 'drive')));
  const onTikTok = !!tiktok && (ticks.tiktok ?? first('tiktok'));
  const onYoutube = !!youtube && (ticks.youtube ?? first('youtube'));

  // ── Facebook + Instagram ──
  const [at, setAt] = useState('new');
  const [budget, setBudget] = useState('');
  const [apps, setApps] = useState<{ id: string; facebook: boolean; instagram: boolean } | null>(null);
  const usable = campaigns.filter((c) => c.canAddSet);
  const [kind, id] = [at.slice(0, 1), at.slice(2)];
  const camp = kind === 'c' ? usable.find((c) => c.id === id) : kind === 's' ? usable.find((c) => c.sets.some((s) => s.id === id)) : undefined;
  const set = kind === 's' ? camp?.sets.find((s) => s.id === id) : undefined;
  const isNew = !camp;
  const ownBudget = isNew || (!set && !camp.sharedBudget);
  const metaId = meta?.id;
  useEffect(() => {
    if (kind !== 's' || !metaId) return;
    let live = true;
    postsApi.places(metaId, id).then((r) => live && setApps({ id, ...r })).catch(() => undefined);
    return () => { live = false; };
  }, [metaId, kind, id]);
  const shows = set && apps?.id === set.id ? apps : null;
  const isMeta = (p: GrowthPost) => p.source === 'instagram' || p.source === 'facebook';
  const stuck = shows && !shows.facebook ? metaPosts.filter(isMeta).filter((p) => !p.instagram).length : 0;
  const cant = (p: GrowthPost, to: string): How => ({ ok: false, title: 'Not possible yet', note: `${APP_NAME[p.source]} videos can’t go to ${to} from here` });
  const metaHow = (p: GrowthPost): How => (p.source === 'drive' ? { ok: true, title: isVideo(p) ? 'Sent as a new video' : 'Sent as a new photo', note: 'Likes and comments start from zero' } : !isMeta(p)
    ? cant(p, 'Facebook and Instagram')
    : { ok: true, title: 'The original post', note: p.instagram ? 'Its likes and comments stay on it' : 'Meta allows this one on Facebook only' });
  const line = isNew ? 'Shows on Facebook and Instagram.'
    : !set ? (camp.sharedBudget && camp.dailyBudget != null ? `Shares the ${fullMoney(camp.dailyBudget, meta?.currency ?? null)} a day this campaign has. Shows on Facebook and Instagram.` : 'Its own budget. Shows on Facebook and Instagram.')
      : `Joins the ads already there, same people and budget${set.dailyBudget != null ? ` (${fullMoney(set.dailyBudget, meta?.currency ?? null)} a day)` : ''}.`;
  const only = shows && (!shows.facebook || !shows.instagram) ? `This ad set is set to ${shows.instagram ? 'Instagram only, so Facebook is left out' : shows.facebook ? 'Facebook only, so Instagram is left out' : 'neither Facebook nor Instagram'}.` : null;

  // ── TikTok ──
  const [ttAt, setTtAt] = useState('');
  const [ttBudget, setTtBudget] = useState('');
  const [opts, setOpts] = useState<TikTokOptions | null>(null);
  const [optsErr, setOptsErr] = useState<string | null>(null);
  const ttId = tiktok?.id;
  useEffect(() => {
    if (!onTikTok || !ttId || opts) return;
    let live = true;
    setOptsErr(null);
    postsApi.tiktokOptions(ttId).then((o) => live && setOpts(o)).catch(() => live && setOptsErr('TikTok did not answer. Untick and tick it again.'));
    return () => { live = false; };
  }, [onTikTok, ttId, opts]);
  // Only Meta knows whether it gives the video file (licensed music = no file).
  const [files, setFiles] = useState<Record<number, boolean>>({});
  const ask = onTikTok || onYoutube ? [...(onTikTok ? ttPosts : []), ...(onYoutube ? ytPosts : [])].filter((p) => isMeta(p) && isVideo(p) && files[p.id] === undefined).map((p) => p.id).filter((n, i, all) => all.indexOf(n) === i).join() : '';
  useEffect(() => {
    if (!ask) return;
    let live = true;
    for (const n of ask.split(',').map(Number)) {
      postsApi.play(n).then((r) => !!r.url, () => true).then((has) => live && setFiles((f) => ({ ...f, [n]: has })));
    }
    return () => { live = false; };
  }, [ask]);
  const send = (p: GrowthPost, app: string, note: string): How & { wait?: boolean } => (!isMeta(p) && p.source !== 'drive' ? cant(p, app)
    : !isVideo(p) ? { ok: false, title: 'Photo', note: `${app} ads need a video` }
      : p.source === 'drive' ? { ok: true, title: 'Sent as a new video', note }
      : files[p.id] === undefined ? { ok: true, wait: true, title: 'Checking the video', note: `Asking ${APP_NAME[p.source]} for the file` }
        : files[p.id] ? { ok: true, title: 'Sent as a new video', note }
          : { ok: false, title: 'No video file', note: `${APP_NAME[p.source]} gives none, usually because of licensed music` });
  const ttHow = (p: GrowthPost) => (p.source === 'tiktok' ? { ok: true, title: 'The original post', note: 'Its likes and comments stay on it' } : send(p, 'TikTok', 'Likes and comments start from zero'));
  const ytHow = (p: GrowthPost) => (p.source === 'youtube' ? { ok: true, title: 'The original video', note: 'Its views and comments stay on it' } : send(p, 'YouTube', 'Kept off your own channel. Views start from zero'));
  const groups = useMemo(() => (tiktok?.campaigns ?? []).filter((c) => c.canAddSet).map((c) => ({ c, sets: c.sets.filter((s) => !tiktokGroupClosed(c.sales, s.id, opts)) })), [tiktok, opts]);
  const hidden = (tiktok?.campaigns ?? []).filter((c) => c.canAddSet).reduce((n, c) => n + c.sets.length, 0) - groups.reduce((n, g) => n + g.sets.length, 0);
  const group = groups.flatMap((g) => g.sets.map((s) => ({ ...s, campaign: g.c }))).find((s) => s.id === ttAt);
  const min = opts?.minDaily ?? null;
  const low = !group && Number(ttBudget) > 0 && min != null && Number(ttBudget) < min;

  // ── YouTube ──
  const [ytAt, setYtAt] = useState('');
  const [ytBudget, setYtBudget] = useState('');
  const [ytOpts, setYtOpts] = useState<YoutubeOptions | null>(null);
  const [ytErr, setYtErr] = useState<string | null>(null);
  const ytId = youtube?.id;
  useEffect(() => {
    if (!onYoutube || !ytId || ytOpts) return;
    let live = true;
    setYtErr(null);
    postsApi.youtubeOptions(ytId).then((o) => live && setYtOpts(o)).catch((e) => live && setYtErr(e instanceof ApiError ? e.userMessage : 'Google did not answer. Untick and tick it again.'));
    return () => { live = false; };
  }, [onYoutube, ytId, ytOpts]);
  const ytCamps = (youtube?.campaigns ?? []).filter((c) => c.canAddSet && c.sets.length);
  const ytGroup = ytCamps.flatMap((c) => c.sets.map((s) => ({ ...s, campaign: c }))).find((s) => s.id === ytAt);
  const ytMin = ytOpts?.minDaily ?? null;
  const ytLow = !ytGroup && Number(ytBudget) > 0 && ytMin != null && Number(ytBudget) < ytMin;

  const goMeta = onMeta ? metaPosts.filter((p) => metaHow(p).ok) : [];
  const goTt = onTikTok ? ttPosts.filter((p) => ttHow(p).ok) : [];
  const goYt = onYoutube ? ytPosts.filter((p) => ytHow(p).ok) : [];
  const isWaiting = (h: How & { wait?: boolean }) => !!h.wait;
  const waiting = (onTikTok && (!opts || ttPosts.some((p) => isWaiting(ttHow(p))))) || (onYoutube && (!ytOpts || ytPosts.some((p) => isWaiting(ytHow(p)))));
  const ads = goMeta.length + goTt.length + goYt.length;
  // One total per currency: accounts can be in different ones.
  const spend = new Map<string | null, number>();
  const add = (yes: boolean, v: string, cur: string | null | undefined) => { if (yes && Number(v) > 0) spend.set(cur ?? null, (spend.get(cur ?? null) ?? 0) + Number(v)); };
  add(goMeta.length > 0 && ownBudget, budget, meta?.currency);
  add(goTt.length > 0 && !group, ttBudget, tiktok?.currency);
  add(goYt.length > 0 && !ytGroup, ytBudget, youtube?.currency);
  const missing = (goMeta.length > 0 && ownBudget && !(Number(budget) > 0)) || (goTt.length > 0 && !group && !(Number(ttBudget) > 0)) || (goYt.length > 0 && !ytGroup && !(Number(ytBudget) > 0));

  const list = (from: GrowthPost[], how: (p: GrowthPost) => How) => (
    <div className="gp-how">
      {from.map((p) => {
        const h = how(p);
        return <div key={p.id} className={h.ok ? undefined : 'no'}><Thumb src={p.thumb} /><span><b>{h.title}</b><span className="gp-mut gp-sm">{h.note}</span></span></div>;
      })}
    </div>
  );
  const head = (on: boolean, mark: React.ReactNode, name: string, note: string, can: boolean, click: () => void) => (
    <button type="button" role="checkbox" aria-checked={on} disabled={!can} className="gp-tohead" onClick={click}>
      {mark}<span><b>{name}</b><span className="gp-mut gp-sm">{note}</span></span>{can && <i aria-hidden><Check size={18} strokeWidth={3.5} /></i>}
    </button>
  );

  return (
    <aside className={cn('gp-side', open && 'open')} aria-label="Where to run">
      <div className="flex items-start justify-between gap-3">
        <h3>Where should {posts.length > 1 ? 'they' : 'it'} run?</h3>
        <span className="flex gap-1">
          <Button variant="secondary" onClick={onClear}>Clear</Button>
          <button type="button" onClick={onClose} aria-label="Close" className="gp-only-phone h-11 w-11 justify-center rounded-lg text-muted"><X size={20} /></button>
        </span>
      </div>

      <section className={cn('gp-to', onMeta && 'on')}>
        {head(onMeta, <MetaMarks />, 'Facebook and Instagram', meta ? 'One ad on both' : 'Not connected, or you can’t make ads on it', !!meta, () => setTicks((t) => ({ ...t, meta: !onMeta })))}
        {onMeta && list(metaPosts, metaHow)}
        {onMeta && goMeta.length > 0 && (
          <>
            <label htmlFor="gp-at">Campaign</label>
            <select id="gp-at" value={camp ? at : 'new'} onChange={(e) => setAt(e.target.value)}>
              <option value="new">New campaign</option>
              {usable.map((c) => (
                <optgroup key={c.id} label={`${c.name ?? 'Campaign'}${c.on ? '' : ' (switched off)'}`}>
                  <option value={`c:${c.id}`}>New ad set in {c.name ?? 'this campaign'}</option>
                  {c.sets.filter((s) => s.website).map((s) => <option key={s.id} value={`s:${s.id}`}>{s.name ?? 'Ad set'}{s.roas == null ? '' : `, ${s.roas}× back`}{s.id === bestSetId ? ' (best return)' : s.tired ? ' (tired)' : ''}</option>)}
                </optgroup>
              ))}
            </select>
            <p className="gp-mut gp-sm mt-1.5">{line}</p>
            {only && <p className="gp-stop mt-2">{only}{stuck > 0 && ` ${stuck === 1 ? 'One picked post' : `${stuck} picked posts`} can only show on Facebook. Choose another place.`}</p>}
            {ownBudget && (
              <>
                <label htmlFor="gp-day">Budget a day{meta?.currency ? `, in ${meta.currency}` : ''}</label>
                <input id="gp-day" type="number" inputMode="decimal" min={1} placeholder={budgetHint(meta?.currency)} value={budget} onChange={(e) => setBudget(e.target.value)} />
              </>
            )}
          </>
        )}
      </section>

      <section className={cn('gp-to', onTikTok && 'on')}>
        {head(onTikTok, <BrandMark brand="tiktok" size="sm" />, 'TikTok', tiktok ? 'Its own ad and budget' : 'Not connected, or you can’t make ads on it', !!tiktok, () => { setOptsErr(null); setTicks((t) => ({ ...t, tiktok: !onTikTok })); })}
        {onTikTok && list(ttPosts, ttHow)}
        {onTikTok && optsErr && <p className="gp-stop mt-2">{optsErr}</p>}
        {onTikTok && goTt.length > 0 && (
          <>
            <label htmlFor="gp-ttat">Campaign</label>
            <select id="gp-ttat" value={group ? ttAt : ''} onChange={(e) => setTtAt(e.target.value)}>
              <option value="">New TikTok campaign</option>
              {groups.filter((g) => g.sets.length).map(({ c, sets }) => (
                <optgroup key={c.id} label={`${c.name ?? 'Campaign'}${c.on ? '' : ' (switched off)'}`}>
                  {sets.map((s) => <option key={s.id} value={s.id}>{s.name ?? 'Ad group'}{s.roas == null ? '' : `, ${s.roas}× back`}</option>)}
                </optgroup>
              ))}
            </select>
            <p className="gp-mut gp-sm mt-1.5">
              {group ? `Joins the ads already there, same people and budget${group.dailyBudget != null ? ` (${fullMoney(group.dailyBudget, tiktok?.currency ?? null)} a day)` : ''}.` : 'Shows on TikTok, to people in your country.'}
              {hidden > 0 && ` ${hidden} older ad ${hidden > 1 ? 'groups are' : 'group is'} not listed: from 2027 TikTok takes no new ads there.`}
            </p>
            {!group && (
              <>
                <label htmlFor="gp-ttday">Budget a day{tiktok?.currency ? `, in ${tiktok.currency}` : ''}</label>
                <input id="gp-ttday" type="number" inputMode="decimal" min={min ?? 1} placeholder={budgetHint(tiktok?.currency, min)} value={ttBudget} onChange={(e) => setTtBudget(e.target.value)} />
                {low && <p className="gp-stop mt-2">TikTok needs at least {fullMoney(min!, tiktok?.currency ?? null)} a day.</p>}
              </>
            )}
          </>
        )}
      </section>

      <section className={cn('gp-to', onYoutube && 'on')}>
        {head(onYoutube, <BrandMark brand="youtube" size="sm" />, 'YouTube', youtube ? 'Through Google Ads, its own budget' : 'Google Ads is not connected, or you can’t make ads on it', !!youtube, () => { setYtErr(null); setTicks((t) => ({ ...t, youtube: !onYoutube })); })}
        {onYoutube && list(ytPosts, ytHow)}
        {onYoutube && ytErr && <p className="gp-stop mt-2">{ytErr}</p>}
        {onYoutube && goYt.length > 0 && (
          <>
            <label htmlFor="gp-ytat">Campaign</label>
            <select id="gp-ytat" value={ytGroup ? ytAt : ''} onChange={(e) => setYtAt(e.target.value)}>
              <option value="">New YouTube campaign</option>
              {ytCamps.map((c) => (
                <optgroup key={c.id} label={`${c.name ?? 'Campaign'}${c.on ? '' : ' (switched off)'}`}>
                  {c.sets.map((s) => <option key={s.id} value={s.id}>{s.name ?? 'Ad group'}{s.roas == null ? '' : `, ${s.roas}× back`}</option>)}
                </optgroup>
              ))}
            </select>
            <p className="gp-mut gp-sm mt-1.5">{ytGroup ? `Joins the ads already there, same people and budget${ytGroup.campaign.dailyBudget != null ? ` (${fullMoney(ytGroup.campaign.dailyBudget, youtube?.currency ?? null)} a day)` : ''}.` : 'Shows on YouTube and Shorts, and on Google’s Discover and Gmail.'}</p>
            {!ytGroup && (
              <>
                <label htmlFor="gp-ytday">Budget a day{youtube?.currency ? `, in ${youtube.currency}` : ''}</label>
                <input id="gp-ytday" type="number" inputMode="decimal" min={ytMin ? Math.ceil(ytMin) : 1} placeholder={budgetHint(youtube?.currency, ytMin)} value={ytBudget} onChange={(e) => setYtBudget(e.target.value)} />
                {ytLow && <p className="gp-stop mt-2">Google needs at least {fullMoney(Math.ceil(ytMin!), youtube?.currency ?? null)} a day.</p>}
              </>
            )}
          </>
        )}
      </section>

      <div className="gp-sum">
        <div>
          <span>New spend once turned on</span>
          <span>{!ads ? <span className="gp-mut">Tick a place</span> : missing ? <span className="gp-mut">Set a budget</span>
            : <><span className="gp-num">{Array.from(spend, ([cur, v]) => fullMoney(v, cur)).join(' + ') || fullMoney(0, meta?.currency ?? tiktok?.currency ?? youtube?.currency ?? null)}</span> <span className="gp-mut gp-sm">a day</span></>}</span>
        </div>
        <Button className="!h-12 w-full" disabled={!ads || missing || low || ytLow || waiting || (goMeta.length > 0 && stuck > 0)}
          onClick={() => onNext({
            ...(goMeta.length ? { meta: { place: { mode: isNew ? 'campaign' : set ? 'existing' : 'adset', campaignId: camp?.id, adsetId: set?.id, budget }, posts: goMeta.map((p) => p.id) } } : {}),
            ...(goTt.length && opts ? { tiktok: { adsetId: group?.id ?? null, budget: ttBudget, posts: goTt.map((p) => p.id), options: opts } } : {}),
            ...(goYt.length && ytOpts ? { youtube: { adsetId: ytGroup?.id ?? null, budget: ytBudget, posts: goYt.map((p) => p.id), options: ytOpts } } : {}),
          })}>
          {waiting && ads > 0 && !optsErr && !ytErr ? 'Checking…' : 'Next: link, text and button'}
        </Button>
      </div>
    </aside>
  );
}
