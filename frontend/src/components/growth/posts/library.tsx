'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ImageIcon, Play, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { fullMoney } from '@/lib/format-number';
import { growthManageApi, type AccessRow, type Change } from '@/lib/growth-manage';
import { APP_NAME, appsOf, canGo, daysSince, isVideo, metricName, PLATFORM_NAME, postsApi, titleOf, TRACK_LABEL, versionFor, versions, type GrowthPost, type PostCampaign, type PostsPage, type RunPostsResult, type Track, type Typed } from '@/lib/growth-posts';
import { useLatestRequest } from '@/lib/use-list-query';
import { useGrowth } from '@/components/growth/growth-filters';
import { useToast } from '@/components/toast';
import { BrandMark } from '@/components/icons/brand-logo';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Modal } from '@/components/ui/modal';
import { SearchInput } from '@/components/ui/search-input';
import { Skeleton } from '@/components/ui/skeleton';
import { Coverage, NO_CATEGORY } from './coverage';
import { CreativesSwitch } from './creatives-switch';
import { ListsDialog } from './lists-dialog';
import { Player } from './player';
import { PostDialog } from './post-dialog';
import { RunDialog } from './run-dialog';
import { TikTokDialog } from './tiktok-dialog';
import { YoutubeDialog } from './youtube-dialog';
import { Thumb } from './thumb';
import { WherePanel, type Plan } from './where-panel';

type Tab = Track | 'all';
type Sort = 'wait' | 'best' | 'new';
const TABS: Array<[Tab, string]> = [['none', TRACK_LABEL.none], ['live', TRACK_LABEL.live], ['pending', TRACK_LABEL.pending], ['error', TRACK_LABEL.error], ['ended', TRACK_LABEL.ended], ['all', 'All']];
/** "No ad needed" posts are only under All. */
const inTab = (p: GrowthPost, t: Tab) => t === 'all' || (p.track === t && !(t === 'none' && p.skipped));
const EMPTY: Record<Tab, string> = { none: 'Every post here has an ad', live: 'No ad is live on these posts', pending: 'Nothing is pending', error: 'Nothing is rejected', ended: 'No ad has ended', all: 'No posts here' };
const MAX_PICK = 10;
const PAGE = 40;
const LATE_DAYS = 3;
const ACCOUNT_KEY = 'ca_growth_posts_account';
const TIKTOK_KEY = 'ca_growth_tiktok_account';
const GOOGLE_KEY = 'ca_growth_google_account';
const PERIOD_KEY = 'ca_growth_library_days';
const PERIODS: Array<[number, string]> = [[30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last 12 months'], [0, 'All posts']];
const saved = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const keep = (key: string, v: string) => { try { localStorage.setItem(key, v); } catch { /* private window */ } };

/** Growth > Creatives > Library: every post, which ones have no ad yet, and making the ad. */
export function CreativesLibrary() {
  const { version } = useGrowth();
  const toast = useToast();
  const latest = useLatestRequest();
  const [data, setData] = useState<PostsPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [access, setAccess] = useState<AccessRow[] | null>(null);
  const [accountId, setAccountId] = useState<number | null>(() => Number(saved(ACCOUNT_KEY)) || null);
  const [tiktokId, setTiktokId] = useState<number | null>(() => Number(saved(TIKTOK_KEY)) || null);
  const [googleId, setGoogleId] = useState<number | null>(() => Number(saved(GOOGLE_KEY)) || null);
  const [run, setRun] = useState<Plan | null>(null);
  /** Name and links from the form before, links per card. */
  const [typed, setTyped] = useState<Typed | null>(null);
  const [jobs, setJobs] = useState<number[]>([]);
  const [period, setPeriod] = useState(() => { const v = saved(PERIOD_KEY); return v != null && PERIODS.some(([d]) => String(d) === v) ? Number(v) : 90; });
  const [source, setSource] = useState<'all' | GrowthPost['source']>('all');
  const [category, setCategory] = useState<string | null>(null);
  const [type, setType] = useState('');
  const [tab, setTab] = useState<Tab>('none');
  const [sort, setSort] = useState<Sort>('wait');
  const [q, setQ] = useState('');
  const [many, setMany] = useState(PAGE);
  const [playing, setPlaying] = useState<number | null>(null);
  const [editLists, setEditLists] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [sheet, setSheet] = useState(false);
  const [view, setView] = useState<{ id: number; play: boolean } | null>(null);
  const [turnOn, setTurnOn] = useState<PostCampaign | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const askedAt = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await latest((signal) => postsApi.list(accountId, tiktokId, googleId, signal));
      if (!d) return;
      setData(d);
      setError(null);
      setPicked((v) => v.filter((id) => d.posts.some((p) => p.id === id)));
      if (stampOf(d) !== askedAt.current) setChecking(false);
      if (d.making.length) setJobs((v) => Array.from(new Set([...v, ...d.making])));
    } catch (e) {
      setError(e instanceof ApiError ? e.userMessage : 'Could not load your posts.');
    }
  }, [accountId, tiktokId, googleId, latest]);
  useEffect(() => { void load(); }, [load, version]);
  useEffect(() => { growthManageApi.access().then(setAccess).catch(() => setAccess([])); }, []);

  // The socket tells us when the read is done; this is only the safety net.
  const first = !!data && [data.account, data.tiktok?.account, data.youtube?.account].some((a) => a && !a.syncedAt);
  useEffect(() => {
    if (!first && !checking) return;
    let n = 0;
    const t = setInterval(() => {
      if (++n > 24) { clearInterval(t); setChecking(false); return; }
      void load();
    }, 7000);
    return () => clearInterval(t);
  }, [first, checking, load]);

  const posts = useMemo(() => data?.posts ?? [], [data]);
  const byId = useMemo(() => new Map([...posts.flatMap((p) => p.copies), ...posts].map((p) => [p.id, p])), [posts]);
  const lists = data?.lists ?? NO_LISTS;
  // A category deleted meanwhile must not leave an empty page behind.
  const cat = category === NO_CATEGORY ? (lists.categories.length ? category : null) : lists.categories.some((c) => c.id === category) ? category : null;
  const kind = lists.types.some((t) => t.id === type) ? type : '';
  // Drive files were never posted: always shown, never counted.
  const inPeriod = useMemo(() => posts.filter((p) => p.file || !period || daysSince(p.postedAt) < period), [posts, period]);
  const counted = useMemo(() => inPeriod.filter((p) => !p.skipped && !p.file && (source === 'all' || source === 'drive' || appsOf(p).includes(source))), [inPeriod, source]);
  const base = useMemo(() => {
    const word = q.trim().toLowerCase();
    return inPeriod.filter((p) => (source === 'all' || appsOf(p).includes(source))
      && (cat == null || (cat === NO_CATEGORY ? !p.category.id : p.category.id === cat))
      && (!kind || p.type.id === kind)
      && (!word || versions(p).some((v) => (v.caption ?? '').toLowerCase().includes(word))));
  }, [inPeriod, source, cat, kind, q]);
  const shown = useMemo(() => {
    const at = (p: GrowthPost) => Date.parse(p.postedAt);
    return base.filter((p) => inTab(p, tab)).sort((a, b) =>
      sort === 'wait' ? Number(!!a.file) - Number(!!b.file) || at(a) - at(b) : sort === 'new' ? at(b) - at(a) : (b.best?.times ?? 0) - (a.best?.times ?? 0) || at(b) - at(a));
  }, [base, tab, sort]);
  useEffect(() => { setMany(PAGE); setPlaying(null); }, [tab, sort, source, cat, kind, q, period, accountId]);
  const acc = data?.account ?? null;
  const tt = data?.tiktok ?? null;
  const yt = data?.youtube ?? null;
  const gg = yt?.account ?? null;
  const cur = acc?.currency ?? tt?.account.currency ?? gg?.currency ?? null;
  const right = access?.find((a) => a.accountId === acc?.id);
  const canMeta = !!right?.canManage;
  const canTikTok = !!tt && !!access?.find((a) => a.accountId === tt.account.id)?.canManage;
  const canGoogle = !!gg && !!access?.find((a) => a.accountId === gg.id)?.canManage;
  const canRun = canMeta || canTikTok || canGoogle;
  const usable = (p: GrowthPost, platform: 'meta' | 'tiktok' | 'google') => canGo(p, platform) && versionFor(p, platform).boostable !== false && (platform === 'meta' || isVideo(p));
  const canPick = (p: GrowthPost) => (canMeta && usable(p, 'meta')) || (canTikTok && usable(p, 'tiktok')) || (canGoogle && usable(p, 'google'));

  // TikTok and YouTube ads are made in the background: ask until each one is done.
  useEffect(() => {
    if (!jobs.length) return;
    let live = true;
    const t = setInterval(() => {
      for (const id of jobs) {
        postsApi.progress(id).then((r) => {
          if (!live || r.result === 'pending') return;
          setJobs((v) => v.filter((x) => x !== id));
          if (r.result === 'failed') toast.error(`The ad was not made. ${r.error ?? ''}`);
          else toast.success(`${r.ads.length > 1 ? `${r.ads.length} ads` : 'Ad'} made, switched off. A new ad can take a few minutes to show here.`);
          for (const f of r.failed) toast.error(f.error);
          void load();
        }).catch(() => undefined);
      }
    }, 5000);
    return () => { live = false; clearInterval(t); };
  }, [jobs, load, toast]);
  const pick = (id: number) => setPicked((v) => {
    if (v.includes(id)) return v.filter((x) => x !== id);
    if (v.length >= MAX_PICK) { toast.info(`At most ${MAX_PICK} posts at once.`); return v; }
    return [...v, id];
  });
  const check = async () => {
    if (!data) return;
    askedAt.current = stampOf(data);
    setChecking(true);
    try {
      const r = await Promise.all([acc?.id, tt?.account.id, gg?.id].filter((id): id is number => !!id).map((id) => postsApi.sync(id)));
      if (!r.some((x) => x.started)) { setChecking(false); toast.info('Checked a moment ago.'); }
    } catch (e) {
      setChecking(false);
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not check for new posts.');
    }
  };
  const undo = (t: { logId?: number; batchId?: string }, done: string) => async () => {
    try {
      const r = await growthManageApi.undo(t);
      if (r.ok) toast.success(done); else toast.error(r.results.find((x) => !x.ok)?.error ?? 'Could not undo.');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not undo.');
    }
    void load();
  };
  // Each platform that was ticked has its own form, one after the other.
  const cardOf = (id: number) => posts.find((p) => versions(p).some((v) => v.id === id))?.id ?? id;
  const byCard = (t: Typed): Typed => ({ name: t.name, links: Object.fromEntries(Object.entries(t.links).map(([id, url]) => [cardOf(Number(id)), url])) });
  /** The same video has another post on each app: hand each form the link under its own post. */
  const givenFor = (ids: number[]): Typed | null => typed && { name: typed.name, links: Object.fromEntries(ids.filter((id) => typed.links[cardOf(id)]).map((id) => [id, typed.links[cardOf(id)]])) };
  const next = (done: keyof Plan, t?: Typed) => {
    if (t) setTyped((had) => ({ ...had, ...(t.name ? { name: t.name } : {}), links: { ...had?.links, ...byCard(t).links } }));
    const left: Plan = { ...run };
    delete left[done];
    const more = Object.keys(left).length > 0;
    setRun(more ? left : null);
    if (!more) setPicked([]);
  };
  // Back from Google's file chooser (or from connecting Drive).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const drive = q.get('drive');
    if (!drive) return;
    const n = Number(q.get('n')) || 0;
    if (drive === 'added') { setSource('drive'); setTab('all'); setSort('new'); toast.success(`${n} ${n === 1 ? 'file' : 'files'} added from Google Drive.`); }
    else if (drive === 'connected') toast.success('Google Drive is connected. Press Add from Google Drive again to pick files.');
    else if (drive === 'other_account') toast.error('Those files are in another Google account. Pick them with the account CodesApp is connected to.');
    else if (drive === 'denied') toast.info('No file was added.');
    else toast.error('Google Drive did not answer. Try again.');
    q.delete('drive');
    q.delete('n');
    window.history.replaceState(null, '', `${window.location.pathname}${q.toString() ? `?${q}` : ''}`);
  }, [toast]);
  const addFiles = async () => {
    setBusy(true);
    try {
      window.location.assign((await postsApi.drivePick()).url);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Google Drive did not open.');
      setBusy(false);
    }
  };
  const removeFile = async (p: GrowthPost) => {
    setBusy(true);
    try {
      await postsApi.removeFile(p.id);
      setView(null);
      toast.success('Taken out of the library. The file is still in your Drive.');
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not take it out.');
    } finally {
      setBusy(false);
    }
  };
  const made = (r: RunPostsResult, t: Typed) => {
    next('meta', t);
    if (r.pending) { setJobs((v) => [...v, r.logId]); return; }
    toast.success(`${r.ads.length > 1 ? `${r.ads.length} ads` : 'Ad'} made, switched off. Turn ${r.ads.length > 1 ? 'them' : 'it'} on at the top of this page.`);
    for (const f of r.failed) toast.error(`“${titleOf(byId.get(f.postId) ?? { caption: null, kind: 'photo' }).slice(0, 40)}”: ${f.error}`);
    void load();
  };
  const skip = async (p: GrowthPost) => {
    setBusy(true);
    try {
      await Promise.all(versions(p).map((v) => postsApi.update(v.id, { skip: !p.skipped })));
      setView(null);
      toast.success(p.skipped ? 'Back in the list' : 'Left out of the count', p.skipped ? undefined : { action: { label: 'Undo', onClick: () => void Promise.all(versions(p).map((v) => postsApi.update(v.id, { skip: false }))).then(load) } });
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  /** One app's post was grouped with a different video: give it its own card. */
  const split = async (v: GrowthPost) => {
    setBusy(true);
    try {
      await postsApi.update(v.id, { alone: true });
      setView(null);
      toast.success(`The ${APP_NAME[v.source]} post has its own card now.`, { action: { label: 'Undo', onClick: () => void postsApi.update(v.id, { alone: false }).then(load) } });
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  const relabel = async (p: GrowthPost, d: { category?: string; type?: string }) => {
    try {
      await postsApi.update(p.id, d);
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save the label.');
    }
  };

  if (error && !data) return <><CreativesSwitch on="library" /><EmptyState icon={ImageIcon} title="Your posts did not load" description={error} action={<Button onClick={() => void load()}>Try again</Button>} /></>;
  if (!data) return <div className="gp"><div><CreativesSwitch on="library" /><Skeleton className="my-5 h-72 w-full rounded-2xl" /><div className="gp-wall">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="gp-card !bg-line" />)}</div></div></div>;
  if (!acc && !tt && !yt) return <><CreativesSwitch on="library" /><EmptyState icon={ImageIcon} title="Connect an ad account first" description="Your posts, and the ads on them, come from it." action={<Link href="/growth/connections" className="font-bold underline">Open Connections</Link>} /></>;

  const viewed = view ? byId.get(view.id) : undefined;
  const chosen = picked.map((id) => byId.get(id)).filter((p): p is GrowthPost => !!p);
  const name = (list: Array<{ id: string; name: string }>, id: string | null) => list.find((x) => x.id === id)?.name;
  const ready = [...data.campaigns, ...(tt?.campaigns ?? []), ...(yt?.campaigns ?? [])].map((c) => ({ c, n: waitingAds(c).length })).filter((r) => r.n > 0);
  const apps: Array<'all' | GrowthPost['source']> = ['all', ...(acc ? (['instagram', 'facebook'] as const) : []), ...(tt ? (['tiktok'] as const) : []), ...(yt ? (['youtube'] as const) : []), ...(posts.some((p) => p.file) ? (['drive'] as const) : [])];
  const pickedPosts = (ids: number[]) => ids.map((id) => byId.get(id)).filter((p): p is GrowthPost => !!p);
  const errors = [acc?.error, tt?.account.error, gg?.error].filter(Boolean).join(' ');
  return (
    <div className={cn('gp', chosen.length > 0 && 'picking')}>
      <div className="min-w-0">
        <div className="gp-top">
          <CreativesSwitch on="library" />
          <span className="flex flex-wrap gap-2">
            {acc && data.accounts.length > 1 && (
              <select aria-label="Facebook and Instagram ad account" className="gp-select" value={acc.id}
                onChange={(e) => { const id = Number(e.target.value); keep(ACCOUNT_KEY, String(id)); setPicked([]); setData(null); setAccountId(id); }}>
                {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            )}
            {tt && tt.accounts.length > 1 && (
              <select aria-label="TikTok ad account" className="gp-select" value={tt.account.id}
                onChange={(e) => { const id = Number(e.target.value); keep(TIKTOK_KEY, String(id)); setPicked([]); setData(null); setTiktokId(id); }}>
                {tt.accounts.map((a) => <option key={a.id} value={a.id}>TikTok: {a.name}</option>)}
              </select>
            )}
            {gg && yt && yt.accounts.length > 1 && (
              <select aria-label="Google Ads account" className="gp-select" value={gg.id}
                onChange={(e) => { const id = Number(e.target.value); keep(GOOGLE_KEY, String(id)); setPicked([]); setData(null); setGoogleId(id); }}>
                {yt.accounts.map((a) => <option key={a.id} value={a.id}>Google: {a.name}</option>)}
              </select>
            )}
            <select aria-label="Period" className="gp-select" value={period} onChange={(e) => { keep(PERIOD_KEY, e.target.value); setPeriod(Number(e.target.value)); }}>
              {PERIODS.map(([d, l]) => <option key={d} value={d}>{l}</option>)}
            </select>
            {data.drive.ready && <Button variant="secondary" className="!h-[46px]" loading={busy && !view} onClick={addFiles}>Add from Google Drive</Button>}
            <Button variant="secondary" className="!h-[46px]" onClick={check} disabled={checking || first}><RefreshCw size={16} className={cn((checking || first) && 'animate-spin')} aria-hidden />{checking || first ? 'Reading' : 'Check for new posts'}</Button>
          </span>
        </div>
        {errors && <p className="gp-stop mb-4"><b>Some posts could not be read.</b> {errors} <Link href="/growth/connections" className="font-bold underline">Connections</Link></p>}
        {access && !canRun && <p className="gp-note mb-4">You can look, but not make ads on this account yet. {right?.reason ?? ''} <Link href="/growth/connections" className="font-bold underline">Connections</Link></p>}
        {jobs.length > 0 && <p className="gp-ready" role="status"><span className="flex items-center gap-2.5"><RefreshCw size={17} className="animate-spin" aria-hidden /><b>Making your {jobs.length > 1 ? 'ads' : 'ad'}.</b> A sent video takes a few minutes. You can leave this page.</span></p>}
        {canRun && ready.map(({ c, n }) => (
          <div key={c.id} className="gp-ready"><span><b>{n} new {n > 1 ? 'ads are' : 'ad is'} switched off</b> in {c.name ?? 'a campaign'}{c.platform === 'meta' ? '' : c.platform === 'google' ? ' on YouTube' : ' on TikTok'}</span><Button onClick={() => setTurnOn(c)}>Turn on</Button></div>
        ))}

        {first && !posts.length ? (
          <EmptyState icon={RefreshCw} title="Reading your posts" description="The first time takes a minute or two. They appear here by themselves." />
        ) : !posts.length ? (
          !errors && <EmptyState icon={ImageIcon} title="No posts on these accounts yet" description="Post something, then press Check for new posts." />
        ) : (
          <>
            <Coverage posts={counted} categories={lists.categories} picked={cat} onPick={setCategory} onEdit={() => setEditLists(true)} fromStore={data.fromStore} />
            {data.otherAds.count > 0 && <p className="gp-mut gp-sm mt-3">{data.otherAds.count} running {data.otherAds.count === 1 ? 'ad shows' : 'ads show'} none of these posts ({fullMoney(data.otherAds.spend, data.currency ?? null)} in 30 days), for example creators’ posts and videos made only for ads.</p>}
            <div className="gp-src" role="group" aria-label="App">
              {apps.map((a) => (
                <button key={a} type="button" aria-pressed={source === a} onClick={() => setSource(a)}>
                  {a !== 'all' && <BrandMark brand={a === 'drive' ? 'gdrive' : a} size="xs" />}{a === 'all' ? 'Everything' : APP_NAME[a]}<small>{inPeriod.filter((p) => a === 'all' || appsOf(p).includes(a)).length}</small>
                </button>
              ))}
            </div>
            <div className="gp-bar">
              <div className="gp-tabs" role="group" aria-label="Ad status">
                {TABS.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => { setTab(k); setSort(k === 'none' ? 'wait' : k === 'all' ? 'new' : 'best'); }}>{l} <small>{base.filter((p) => inTab(p, k)).length}</small></button>)}
              </div>
              <div className="gp-filters">
                {lists.types.length > 0 && <select aria-label="Product type" className="gp-select" value={kind} onChange={(e) => setType(e.target.value)}><option value="">All product types</option>{lists.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}
                <select aria-label="Order" className="gp-select" value={sort} onChange={(e) => setSort(e.target.value as Sort)}><option value="wait">Oldest first</option><option value="best">Strongest first</option><option value="new">Newest first</option></select>
                <SearchInput value={q} onChange={setQ} placeholder="Search captions" className="gp-find" />
              </div>
            </div>

            {shown.length ? (
              <div className="gp-wall">
                {shown.slice(0, many).map((p) => {
                  const sel = picked.includes(p.id);
                  const ok = canPick(p);
                  const days = daysSince(p.postedAt);
                  const waits = p.track === 'none' && !p.skipped;
                  const labels = [name(lists.categories, p.category.id), name(lists.types, p.type.id)].filter(Boolean).join(', ');
                  const on = playing === p.id;
                  return (
                    <div key={p.id} className={cn('gp-card', sel && 'sel', waits && !p.file && days >= LATE_DAYS && 'late', on && 'on')}>
                      <Thumb src={p.thumb} />
                      {!on && (
                        <button type="button" data-no-press className="gp-pick" onClick={() => setView({ id: p.id, play: false })}>
                          {p.skipped ? <span className="gp-badge ended">No ad needed</span>
                            : waits && p.file ? <span className="gp-badge file">{p.file.approved ? 'Ready, not posted' : 'Not approved yet'}</span>
                            : waits ? <span className="gp-num gp-lift">{days}<small>{days === 1 ? 'day' : 'days'} waiting</small></span>
                              : <span className={cn('gp-badge', p.track)}>{p.track === 'pending' && p.state === 'off' ? 'Ad made, off' : TRACK_LABEL[p.track]}{p.roas != null ? `, ${p.roas}× back` : ''}</span>}
                          <b>{titleOf(p)}</b>
                          <span className="gp-line">{versions(p).every((v) => v.boostable === false) ? 'Can’t run as an ad' : waits && (p.best?.times ?? 0) >= 1.5 ? `${p.best!.times}× your usual ${metricName({ source: p.best!.on }, p.best!.metric)}` : labels || <span className="capitalize">{p.kind}</span>}</span>
                        </button>
                      )}
                      {ok && !on && <button type="button" className="gp-tick" aria-pressed={sel} aria-label={`Pick ${titleOf(p)}`} onClick={() => pick(p.id)}><i><Check size={19} strokeWidth={3.5} aria-hidden /></i></button>}
                      {!on && <span className="gp-app">{appsOf(p).map((a, _, all) => <BrandMark key={a} brand={a === 'drive' ? 'gdrive' : a} size={all.length > 2 ? 'xs' : 'sm'} />)}</span>}
                      {isVideo(p) && (on
                        ? <Player small auto load={() => postsApi.play(p.id)} poster={p.thumb} permalink={p.permalink} label={titleOf(p)} onStop={() => setPlaying(null)} onNoFile={() => { setPlaying(null); setView({ id: p.id, play: true }); }} />
                        : <button type="button" className="gp-play" aria-label={`Play ${titleOf(p)}`} onClick={() => setPlaying(p.id)}><Play size={26} fill="currentColor" aria-hidden /></button>)}
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState icon={Check} title={base.length ? EMPTY[tab] : 'No posts match'} description={base.length ? undefined : 'Change the category, app, period or search.'}
                action={<Button variant="secondary" onClick={() => { setTab('all'); setSort('new'); if (!base.length) { setCategory(null); setType(''); setSource('all'); setQ(''); } }}>See all posts</Button>} />
            )}
            {shown.length > many && <div className="mt-5 text-center"><Button variant="secondary" onClick={() => setMany((n) => n + PAGE)}>Show more ({shown.length - many} left)</Button></div>}
            <p className="gp-mut gp-sm mt-5">The same video on several apps is one card and counts once. “Usual” is the middle one of your last 30 posts on that app. Posts marked “No ad needed” and files from Google Drive are left out of the count.</p>
          </>
        )}
      </div>

      {chosen.length > 0 && (
        <WherePanel meta={acc && canMeta ? { id: acc.id, currency: acc.currency } : null} tiktok={tt && canTikTok ? { id: tt.account.id, currency: tt.account.currency, campaigns: tt.campaigns } : null}
          youtube={gg && yt && canGoogle ? { id: gg.id, currency: gg.currency, campaigns: yt.campaigns } : null}
          posts={chosen} campaigns={data.campaigns} bestSetId={data.bestSetId ?? null} open={sheet}
          onClose={() => setSheet(false)} onClear={() => { setPicked([]); setSheet(false); }} onNext={(p) => { setSheet(false); setTyped(null); setRun(p); }} />
      )}
      {chosen.length > 0 && !run && !sheet && (
        <div className="gp-tray animate-rise" role="status">
          <span className="flex pl-0">{chosen.slice(0, 4).map((p) => <Thumb key={p.id} src={p.thumb} />)}</span>
          <b className="whitespace-nowrap">{chosen.length} picked</b>
          <button type="button" onClick={() => setPicked([])}>Clear</button>
          <button type="button" className="where" onClick={() => setSheet(true)}>Choose where</button>
        </div>
      )}
      {viewed && !editLists && <PostDialog key={viewed.id} post={viewed} lists={lists} currency={data.currency ?? cur} canRun={canPick(viewed)} busy={busy} autoPlay={!!view?.play} onClose={() => setView(null)} onSkip={() => void skip(viewed)}
        onRemove={() => void removeFile(viewed)} onLabel={(d) => relabel(viewed, d)} onEditLists={() => setEditLists(true)} onSplit={(v) => void split(v)} onRun={() => { setView(null); setPicked([viewed.id]); setSheet(true); }} />}
      {editLists && <ListsDialog lists={lists} fromStore={data.fromStore} onClose={() => setEditLists(false)} onSaved={() => { setEditLists(false); void load(); }} />}
      {acc && run?.meta && <RunDialog accountId={acc.id} username={acc.username} currency={acc.currency} posts={pickedPosts(run.meta.posts)} campaigns={data.campaigns} place={run.meta.place} given={null} onClose={() => setRun(null)} onDone={made} />}
      {tt && run?.tiktok && !run.meta && (
        <TikTokDialog accountId={tt.account.id} currency={tt.account.currency} posts={pickedPosts(run.tiktok.posts)} campaigns={tt.campaigns} plan={run.tiktok} defaultUrl={data.defaultUrl ?? ''}
          onClose={() => setRun(null)} given={givenFor(run.tiktok.posts)} onDone={(logId, t) => { next('tiktok', t); setJobs((v) => [...v, logId]); }} />
      )}
      {gg && yt && run?.youtube && !run.meta && !run.tiktok && (
        <YoutubeDialog accountId={gg.id} currency={gg.currency} posts={pickedPosts(run.youtube.posts)} campaigns={yt.campaigns} plan={run.youtube} defaultUrl={data.defaultUrl ?? ''}
          onClose={() => setRun(null)} given={givenFor(run.youtube.posts)} onDone={(logId) => { next('youtube'); setJobs((v) => [...v, logId]); }} />
      )}
      {turnOn && <TurnOnDialog campaign={turnOn} currency={turnOn.platform === 'tiktok' ? tt?.account.currency ?? null : turnOn.platform === 'google' ? gg?.currency ?? null : acc?.currency ?? null} onClose={() => setTurnOn(null)}
        onDone={(batchId) => { setTurnOn(null); toast.success(`Sent to ${PLATFORM_NAME[turnOn.platform]}. It checks new ads before they start.`, { action: { label: 'Undo', onClick: () => void undo({ batchId }, 'Switched off again')() } }); void load(); }} />}
    </div>
  );
}

/** Ads that were made but can't run yet. TikTok's own switch can read "on" inside a campaign that is off. */
const waitingAds = (c: PostCampaign) => c.sets.flatMap((s) => s.ads.filter((a) => !a.on || (c.isNew && !c.on)));

/** Changes when either account has been read again. */
const stampOf = (d: PostsPage) => `${d.account?.syncedAt ?? ''}|${d.tiktok?.account.syncedAt ?? ''}|${d.youtube?.account?.syncedAt ?? ''}`;
const NO_LISTS = { categories: [], types: [] };

/** Turns on what was made (ads, then ad sets, then the campaign) and can swap out a weak ad. */
function TurnOnDialog({ campaign, currency, onClose, onDone }: { campaign: PostCampaign; currency: string | null; onClose: () => void; onDone: (batchId: string) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [swap, setSwap] = useState(false);
  const news = waitingAds(campaign);
  const sets = campaign.sets.filter((s) => s.ads.some((a) => news.includes(a)));
  const weak = sets.flatMap((s) => (s.on ? s.ads.filter((a) => a.on && a.roas != null && a.state === 'live') : [])).sort((a, b) => a.roas! - b.roas!)[0];
  const budget = campaign.sharedBudget ? campaign.dailyBudget : sets.reduce((t, s) => t + (s.dailyBudget ?? 0), 0);
  const adds = !campaign.on || sets.some((s) => !s.on && !campaign.sharedBudget);
  const go = async () => {
    setBusy(true);
    const on = (level: 'campaign' | 'adset' | 'ad', entityId: string): Change => ({ kind: 'patch', level, entityId, patch: { status: 'ACTIVE' } });
    const changes: Change[] = [
      ...news.filter((a) => !a.on).map((a) => on('ad', a.id)),
      ...sets.filter((s) => !s.on).map((s) => on('adset', s.id)),
      ...(campaign.on ? [] : [on('campaign', campaign.id)]),
      ...(swap && weak ? [{ kind: 'patch', level: 'ad', entityId: weak.id, patch: { status: 'PAUSED' } } as Change] : []),
    ];
    try {
      const r = await growthManageApi.publish(changes);
      const bad = r.results.find((x) => !x.ok);
      if (bad) toast.error(`${bad.entityName ?? 'One change'}: ${bad.error ?? 'It was refused.'}`);
      if (r.results.some((x) => x.ok)) onDone(r.batchId);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not turn it on.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={() => !busy && onClose()} title={`Turn on ${news.length} new ${news.length > 1 ? 'ads' : 'ad'}?`}
      footer={<><Button variant="secondary" disabled={busy} onClick={onClose}>Not yet</Button><Button loading={busy} onClick={go}>Turn on, start spending</Button></>}>
      <div className="space-y-3 text-[15px] text-ink">
        <p>In <b>{campaign.name}</b>. {PLATFORM_NAME[campaign.platform]} checks new ads first. Once approved, they start spending{adds && budget ? <>, up to <b>{fullMoney(budget, currency)} a day</b></> : ' from the budget already set there'}.</p>
        <ul className="space-y-1.5">{news.map((a) => <li key={a.id} className="flex items-center gap-2.5"><Thumb src={a.thumb} className="h-10 w-10 shrink-0 rounded-lg object-cover" /><span className="gp-cut font-semibold">{a.name}</span></li>)}</ul>
        {weak && (
          <label className="gp-check"><input type="checkbox" checked={swap} onChange={(e) => setSwap(e.target.checked)} /><span><b>Turn off the weakest ad there</b><span className="gp-mut gp-sm">“{(weak.name ?? 'Ad').slice(0, 60)}”, {weak.roas}× back</span></span></label>
        )}
      </div>
    </Modal>
  );
}
