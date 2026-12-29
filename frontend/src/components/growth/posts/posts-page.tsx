'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ImageIcon, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { fullMoney } from '@/lib/format-number';
import { growthManageApi, type AccessRow, type Change } from '@/lib/growth-manage';
import { postsApi, STATE_LABEL, titleOf, worthRunning, type GrowthPost, type PostCampaign, type PostsPage, type RunPostsResult } from '@/lib/growth-posts';
import { useLatestRequest } from '@/lib/use-list-query';
import { useGrowth } from '@/components/growth/growth-filters';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { CampaignsSide, type Place } from './campaigns-side';
import { PostDialog } from './post-dialog';
import { RunDialog } from './run-dialog';
import { Thumb } from './thumb';

type Tab = 'worth' | 'ads' | 'rejected' | 'all';
const TABS: Array<[Tab, string]> = [['worth', 'Worth running'], ['ads', 'Have an ad'], ['rejected', 'Rejected'], ['all', 'All posts']];
const IN: Record<Tab, (p: GrowthPost) => boolean> = {
  worth: worthRunning,
  ads: (p) => p.state === 'live' || p.state === 'review' || p.state === 'off',
  rejected: (p) => p.ads.some((a) => a.state === 'rejected'),
  all: () => true,
};
const MAX_PICK = 10;
const ACCOUNT_KEY = 'ca_growth_posts_account';
const DAY = 86_400_000;

function when(iso: string) {
  const d = Math.floor((Date.now() - Date.parse(iso)) / DAY);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
}

/** Growth > Posts: strongest posts first, beside the campaigns they can run in. */
export function PostsWorkspace() {
  const { version } = useGrowth();
  const toast = useToast();
  const run = useLatestRequest();
  const [data, setData] = useState<PostsPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [access, setAccess] = useState<AccessRow[] | null>(null);
  const [accountId, setAccountId] = useState<number | null>(() => {
    try { return Number(localStorage.getItem(ACCOUNT_KEY)) || null; } catch { return null; }
  });
  const [tab, setTab] = useState<Tab>('worth');
  const [picked, setPicked] = useState<number[]>([]);
  const [drag, setDrag] = useState<number | null>(null);
  const [sheet, setSheet] = useState(false);
  const [view, setView] = useState<number | null>(null);
  const [place, setPlace] = useState<{ at: Place; posts: number[] } | null>(null);
  const [turnOn, setTurnOn] = useState<PostCampaign | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const askedAt = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await run((signal) => postsApi.list(accountId, signal));
      if (!d) return;
      setData(d);
      setError(null);
      setPicked((v) => v.filter((id) => d.posts.some((p) => p.id === id)));
      if ((d.account?.syncedAt ?? null) !== askedAt.current) setChecking(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.userMessage : 'Could not load your posts.');
    }
  }, [accountId, run]);
  useEffect(() => { void load(); }, [load, version]);
  useEffect(() => { growthManageApi.access().then(setAccess).catch(() => setAccess([])); }, []);

  // The socket tells us when the read is done; this is only the safety net.
  const first = !!data?.account && !data.account.syncedAt;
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
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const shown = useMemo(() => {
    const rows = posts.filter(IN[tab]);
    return tab === 'all' ? rows : [...rows].sort((a, b) => (tab === 'ads' ? b.spend - a.spend : (b.best?.times ?? 0) - (a.best?.times ?? 0)) || Date.parse(b.postedAt) - Date.parse(a.postedAt));
  }, [posts, tab]);
  const acc = data?.account ?? null;
  const cur = acc?.currency ?? null;
  const right = access?.find((a) => a.accountId === acc?.id);
  const canRun = !!right?.canManage;
  const live = posts.filter((p) => p.state === 'live').length;
  const strong = posts.filter((p) => worthRunning(p) && (p.best?.times ?? 0) >= 2).length;

  const pick = (id: number) => setPicked((v) => {
    if (v.includes(id)) return v.filter((x) => x !== id);
    if (v.length >= MAX_PICK) { toast.info(`At most ${MAX_PICK} posts at once.`); return v; }
    return [...v, id];
  });
  const goTo = (at: Place, dropped: boolean) => {
    const ids = dropped && drag != null && !picked.includes(drag) ? [...picked, drag].slice(-MAX_PICK) : picked;
    setDrag(null);
    if (!ids.length) { toast.info('Pick a post first, or drag one onto the place.'); return; }
    setPicked(ids);
    setSheet(false);
    setPlace({ at, posts: ids });
  };
  const check = async () => {
    if (!acc) return;
    askedAt.current = acc.syncedAt;
    setChecking(true);
    try {
      const r = await postsApi.sync(acc.id);
      if (!r.started) { setChecking(false); toast.info('Checked a moment ago.'); }
    } catch (e) {
      setChecking(false);
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not check Instagram.');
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
  const made = (r: RunPostsResult) => {
    setPlace(null);
    setPicked([]);
    toast.success(`${r.ads.length > 1 ? `${r.ads.length} ads` : 'Ad'} made, switched off. Turn ${r.ads.length > 1 ? 'them' : 'it'} on in the campaign list.`);
    for (const f of r.failed) toast.error(`“${titleOf(byId.get(f.postId) ?? { caption: null, kind: 'photo' }).slice(0, 40)}”: ${f.error}`);
    void load();
  };
  const skip = async (p: GrowthPost) => {
    setBusy(true);
    try {
      await postsApi.skip(p.id, !p.skipped);
      setView(null);
      toast.success(p.skipped ? 'Back in the list' : 'Set aside', p.skipped ? undefined : { action: { label: 'Undo', onClick: () => void postsApi.skip(p.id, false).then(load) } });
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  if (error && !data) return <EmptyState icon={ImageIcon} title="Your posts did not load" description={error} action={<Button onClick={() => void load()}>Try again</Button>} />;
  if (!data) return <div className="gp"><div className="gp-wall">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className={cn('gp-card !bg-line', i < 2 && 'big')} />)}</div><Skeleton className="hidden h-96 min-[1100px]:block" /></div>;
  if (!acc) return <EmptyState icon={ImageIcon} title="Connect a Meta ad account first" description="Your Instagram posts and the ads on them come from it." action={<Link href="/growth/connections" className="font-bold underline">Open Connections</Link>} />;

  const viewed = view != null ? byId.get(view) : undefined;
  const chosen = place ? place.posts.map((id) => byId.get(id)).filter((p): p is GrowthPost => !!p) : [];
  return (
    <div className="gp">
      <div className="min-w-0">
        <div className="gp-top">
          <h2>Turn your best posts into ads</h2>
          <div className="gp-facts">
            <div><b className="gp-num">{live}</b>running</div>
            <div><b className="gp-num">{strong}</b>strong, no ad yet</div>
          </div>
        </div>
        <div className="gp-bar">
          <div className="gp-chips">
            {TABS.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}<small>{posts.filter(IN[k]).length}</small></button>)}
          </div>
          {data.accounts.length > 1 && (
            <select aria-label="Ad account" value={acc.id} className="min-h-[44px] max-w-full rounded-lg border border-line bg-surface px-3 text-[15px] font-semibold"
              onChange={(e) => { const id = Number(e.target.value); try { localStorage.setItem(ACCOUNT_KEY, String(id)); } catch { /* private window */ } setPicked([]); setData(null); setAccountId(id); }}>
              {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
          <Button variant="secondary" className="!h-11" onClick={check} disabled={checking || first}><RefreshCw size={16} className={cn((checking || first) && 'animate-spin')} aria-hidden />{checking || first ? 'Reading' : 'Check'}<span className="-ml-1 max-[620px]:hidden">Instagram</span></Button>
          <Button variant="secondary" className="gp-only-phone !h-11" onClick={() => setSheet(true)}>Campaigns</Button>
        </div>
        {acc.error && <p className="gp-stop mb-4"><b>Instagram could not be read.</b> {acc.error} <Link href="/growth/connections" className="font-bold underline">Connections</Link></p>}

        {shown.length ? (
          <div className="gp-wall">
            {shown.map((p, i) => {
              const sel = picked.includes(p.id);
              const big = tab !== 'ads' && tab !== 'rejected' && (shown.length < 3 || (tab === 'worth' && (i < 2 || shown.length === 4)));
              const ok = canRun && p.boostable !== false;
              return (
                <div key={p.id} className={cn('gp-card', big && 'big', sel && 'sel')} draggable={ok}
                  onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(p.id)); e.dataTransfer.effectAllowed = 'copy'; setDrag(p.id); }} onDragEnd={() => setDrag(null)}>
                  <Thumb src={p.thumb} />
                  {ok && <span className="gp-tick"><Check size={19} strokeWidth={3.5} aria-hidden /></span>}
                  <button type="button" data-no-press className="gp-pick" aria-pressed={ok ? sel : undefined} onClick={() => (ok ? pick(p.id) : setView(p.id))}>
                    {p.roas != null ? <span className="gp-num gp-lift">{p.roas}×<small>back on {fullMoney(p.spend, data.currency)}</small></span>
                      : p.best && <span className="gp-num gp-lift">{p.best.times}×<small>your usual {p.best.metric}</small></span>}
                    <b>{titleOf(p)}</b>
                    <span className="gp-line">{p.boostable === false ? 'Can’t run as an ad' : p.state !== 'none' ? STATE_LABEL[p.state] : p.skipped ? 'No ad needed' : <><span className="capitalize">{p.kind}</span>, {when(p.postedAt)}</>}</span>
                  </button>
                  <button type="button" className="gp-more" onClick={() => setView(p.id)}>Details</button>
                </div>
              );
            })}
          </div>
        ) : first ? (
          <EmptyState icon={RefreshCw} title="Reading your Instagram posts" description="The first time takes a minute or two. They appear here by themselves." />
        ) : !posts.length ? (
          !acc.error && <EmptyState icon={ImageIcon} title="No posts on this Instagram account yet" description="Post something, then press Check Instagram." />
        ) : (
          <EmptyState icon={Check} title={tab === 'worth' ? 'Every strong post already has an ad' : tab === 'rejected' ? 'Meta has rejected nothing' : 'No post runs as an ad yet'}
            action={<Button variant="secondary" onClick={() => setTab('all')}>See all posts</Button>} />
        )}
        {posts.length > 0 && <p className="gp-mut gp-sm mt-5">“Usual” is the middle one of your last 30 posts. A post on both Instagram and Facebook runs from the Instagram one.</p>}
      </div>

      <CampaignsSide campaigns={data.campaigns} currency={cur} bestSetId={data.bestSetId ?? null} picked={picked.length} dragging={drag != null}
        canRun={canRun} reason={access ? right?.reason ?? null : 'Checking what this account allows…'} open={sheet} onClose={() => setSheet(false)} onPlace={goTo} onTurnOn={setTurnOn} />

      {picked.length > 0 && !place && !sheet && (
        <div className="gp-tray animate-fade-in" role="status">
          <span className="flex pl-0">{picked.slice(0, 4).map((id) => <Thumb key={id} src={byId.get(id)?.thumb ?? null} />)}</span>
          <b className="whitespace-nowrap">{picked.length} picked</b>
          <span className="hint">Now choose where, on the right</span>
          <button type="button" className="where" onClick={() => setSheet(true)}>Choose where</button>
          <button type="button" onClick={() => setPicked([])}>Clear</button>
        </div>
      )}
      {viewed && <PostDialog post={viewed} currency={data.currency ?? cur} canRun={canRun} busy={busy} onClose={() => setView(null)} onSkip={() => void skip(viewed)}
        onRun={() => { setView(null); setPicked([viewed.id]); const s = data.campaigns.flatMap((c) => c.sets.map((x) => ({ c, x }))).find((r) => r.x.id === data.bestSetId); setPlace({ at: s ? { mode: 'existing', campaignId: s.c.id, adsetId: s.x.id } : { mode: 'campaign' }, posts: [viewed.id] }); }} />}
      {place && chosen.length > 0 && <RunDialog accountId={acc.id} username={acc.username} currency={cur} posts={chosen} campaigns={data.campaigns} place={place.at} onClose={() => setPlace(null)} onDone={made} />}
      {turnOn && <TurnOnDialog campaign={turnOn} currency={cur} onClose={() => setTurnOn(null)}
        onDone={(batchId) => { setTurnOn(null); toast.success('Sent to Meta. It checks new ads before they start.', { action: { label: 'Undo', onClick: () => void undo({ batchId }, 'Switched off again')() } }); void load(); }} />}
    </div>
  );
}

/** Turns on what was made (ads, then ad sets, then the campaign) and can swap out a weak ad. */
function TurnOnDialog({ campaign, currency, onClose, onDone }: { campaign: PostCampaign; currency: string | null; onClose: () => void; onDone: (batchId: string) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [swap, setSwap] = useState(false);
  const sets = campaign.sets.filter((s) => s.ads.some((a) => !a.on));
  const news = sets.flatMap((s) => s.ads.filter((a) => !a.on));
  const weak = sets.flatMap((s) => (s.on ? s.ads.filter((a) => a.on && a.roas != null && a.state === 'live') : [])).sort((a, b) => a.roas! - b.roas!)[0];
  const budget = campaign.sharedBudget ? campaign.dailyBudget : sets.reduce((t, s) => t + (s.dailyBudget ?? 0), 0);
  const adds = !campaign.on || sets.some((s) => !s.on && !campaign.sharedBudget);
  const go = async () => {
    setBusy(true);
    const on = (level: 'campaign' | 'adset' | 'ad', entityId: string): Change => ({ kind: 'patch', level, entityId, patch: { status: 'ACTIVE' } });
    const changes: Change[] = [
      ...news.map((a) => on('ad', a.id)),
      ...sets.filter((s) => !s.on).map((s) => on('adset', s.id)),
      ...(campaign.on ? [] : [on('campaign', campaign.id)]),
      ...(swap && weak ? [{ kind: 'patch', level: 'ad', entityId: weak.id, patch: { status: 'PAUSED' } } as Change] : []),
    ];
    try {
      const r = await growthManageApi.publish(changes);
      const bad = r.results.find((x) => !x.ok);
      if (bad) toast.error(`${bad.entityName ?? 'One change'}: ${bad.error ?? 'Meta refused it.'}`);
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
        <p>In <b>{campaign.name}</b>. Meta checks new ads first. Once approved, they start spending{adds && budget ? <>, up to <b>{fullMoney(budget, currency)} a day</b></> : ' from the budget already set there'}.</p>
        <ul className="space-y-1.5">{news.map((a) => <li key={a.id} className="flex items-center gap-2.5"><Thumb src={a.thumb} className="h-10 w-10 shrink-0 rounded-lg object-cover" /><span className="gp-cut font-semibold">{a.name}</span></li>)}</ul>
        {weak && (
          <label className="gp-check"><input type="checkbox" checked={swap} onChange={(e) => setSwap(e.target.checked)} /><span><b>Turn off the weakest ad there</b><span className="gp-mut gp-sm">“{(weak.name ?? 'Ad').slice(0, 60)}”, {weak.roas}× back</span></span></label>
        )}
      </div>
    </Modal>
  );
}
