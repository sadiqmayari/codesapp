'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, CalendarClock, Check, Heart, Inbox, Loader2, Play, Send } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useToast } from '@/components/toast';
import {
  CHANNELS, CHANNEL_COLOR, CHANNEL_SHORT, approveStudio, getStudioOverview, listStudioPosts, pkt, runStudioNow,
  type StudioOverview, type StudioPost,
} from '@/lib/admin-creative';
import { SaCard, SaPageHeader, SaSpinner, SaTile } from '../_components/sa-ui';
import { PostCard } from './_components/post-card';
import { ComposeTab } from './_components/compose';
import { SayingsTab, TopicsTab } from './_components/library';
import { SettingsTab } from './_components/settings';

export const dynamic = 'force-dynamic';

type Tab = 'queue' | 'write' | 'published' | 'sayings' | 'topics' | 'settings';
const TABS: Tab[] = ['queue', 'write', 'published', 'sayings', 'topics', 'settings'];

export default function CreativeStudioPage() {
  const router = useRouter();
  const search = useSearchParams();
  const toast = useToast();
  const initial = search.get('tab') as Tab | null;
  const [tab, setTabState] = useState<Tab>(initial && TABS.includes(initial) ? initial : 'queue');
  const [ov, setOv] = useState<StudioOverview | null>(null);
  const [running, setRunning] = useState(false);

  const setTab = (t: Tab) => {
    setTabState(t);
    window.history.replaceState(null, '', `/super-admin/creative?tab=${t}`);
  };

  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) router.replace('/super-admin/login');
    else toast.error(e instanceof ApiError ? e.userMessage : e instanceof Error ? e.message : 'Something went wrong');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast]);

  const loadOv = useCallback(() => getStudioOverview().then(setOv).catch(fail), [fail]);
  useEffect(() => { void loadOv(); }, [loadOv]);

  const run = async () => {
    setRunning(true);
    try {
      const r = await runStudioNow();
      toast.success(r.composed ? `${r.composed} new draft${r.composed > 1 ? 's' : ''} for the next slots` : 'All upcoming slots already have a draft');
      await loadOv();
    } catch (e) { fail(e); } finally { setRunning(false); }
  };

  if (!ov) return <SaSpinner />;
  const byChannel = new Map(ov.accounts.map((a) => [a.channel, a]));

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <SaPageHeader
        title="Creative studio"
        subtitle="One idea, written for every channel, with an image in each channel's shape. Drafts never post until you approve them."
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="sa-btn" onClick={run} disabled={running}>
              {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Draft upcoming slots
            </button>
            <button className="sa-btn primary" onClick={() => setTab('write')}><Send size={14} /> Write a post</button>
          </div>
        }
      />

      {/* Channel health */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {CHANNELS.map((c) => {
          const a = byChannel.get(c);
          const state = !a ? 'off' : a.needsReconnect ? 'bad' : a.expiresSoon || !a.enabled ? 'warn' : 'ok';
          const col = state === 'ok' ? '#16a34a' : state === 'bad' ? '#dc2626' : state === 'warn' ? '#d97706' : '#94a3b8';
          return (
            <button key={c} className="sa-btn" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setTab('settings')} title={a?.lastError ?? a?.name ?? 'Not connected'}>
              <span style={{ width: 8, height: 8, borderRadius: 4, background: CHANNEL_COLOR[c], display: 'inline-block' }} />
              {CHANNEL_SHORT[c]}
              <span style={{ color: col, fontWeight: 600 }}>{state === 'ok' ? '●' : state === 'bad' ? 'Reconnect' : state === 'warn' ? (a && !a.enabled ? 'off' : 'soon') : 'connect'}</span>
            </button>
          );
        })}
      </div>

      <div className="sa-kpis">
        <SaTile label="Waiting your OK" value={ov.counts.drafts} icon={Inbox} tone={ov.counts.drafts ? 'amber' : 'slate'} />
        <SaTile label="Approved, will post" value={ov.counts.approved} icon={CalendarClock} tone="info"
          foot={ov.nextSlots[0] ? `Next slot ${pkt(ov.nextSlots[0].at)}` : 'No slots set'} />
        <SaTile label="Posted this month" value={ov.counts.publishedMonth} icon={Check} tone="green" foot={`AI cost $${(ov.costMonthMicros / 1e6).toFixed(2)}`} />
        <SaTile label="Reactions · 30 days" value={ov.engagement30d.reactions} icon={Heart} foot={`${ov.engagement30d.comments} comments`} />
        <SaTile label="Failed · 14 days" value={ov.counts.failed} icon={AlertTriangle} tone={ov.counts.failed ? 'red' : 'slate'} />
      </div>

      {!ov.enabled && (
        <p className="sa-muted" style={{ margin: 0, fontSize: 13 }}>
          Automatic drafting is off — turn it on in Settings to get drafts {ov.nextSlots.length ? 'for your schedule' : 'every day'}. You can always write a post by hand.
          {!ov.aiImages && ' AI images need OPENAI_API_KEY on the server (branded cards work without it).'}
        </p>
      )}

      <div className="sa-seg" style={{ width: 'fit-content', maxWidth: '100%', overflowX: 'auto' }}>
        {([
          ['queue', `Queue (${ov.counts.drafts + ov.counts.approved})`], ['write', 'Write'], ['published', 'Published'],
          ['sayings', 'My sayings'], ['topics', 'Topics'], ['settings', 'Settings'],
        ] as [Tab, string][]).map(([k, n]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{n}</button>
        ))}
      </div>

      {tab === 'queue' && <PostList status="queue" fail={fail} onChanged={loadOv} approveAll />}
      {tab === 'write' && <ComposeTab accounts={ov.accounts} fail={fail} onChanged={loadOv} />}
      {tab === 'published' && <PostList status="published" fail={fail} onChanged={loadOv} />}
      {tab === 'sayings' && <SayingsTab fail={fail} />}
      {tab === 'topics' && <TopicsTab fail={fail} />}
      {tab === 'settings' && <SettingsTab accounts={ov.accounts} available={ov.available} onChanged={loadOv} fail={fail} />}
    </div>
  );
}

function PostList({ status, fail, onChanged, approveAll }: { status: string; fail: (e: unknown) => void; onChanged: () => void; approveAll?: boolean }) {
  const toast = useToast();
  const [rows, setRows] = useState<StudioPost[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => listStudioPosts(status, page).then((r) => { setRows(r.rows); setTotal(r.total); }).catch(fail), [status, page, fail]);
  useEffect(() => { void load(); }, [load]);

  if (!rows) return <SaSpinner />;
  const drafts = rows.filter((p) => p.status === 'draft');
  if (!rows.length) {
    return (
      <SaCard>
        <p className="sa-muted" style={{ margin: 0 }}>
          {status === 'queue' ? 'Nothing waiting. Write a post, or press "Draft upcoming slots".' : 'Nothing posted yet.'}
        </p>
      </SaCard>
    );
  }

  const approveDrafts = async () => {
    setBusy(true);
    try {
      const r = await approveStudio(drafts.map((p) => p.id));
      if (r.problems.length) toast.error(`${r.approved} approved · ${r.problems.length} need a fix: ${r.problems[0].error}`);
      else toast.success(`${r.approved} approved — each posts at its time`);
      await load();
      onChanged();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {approveAll && drafts.length > 1 && (
        <SaCard
          title={`${drafts.length} drafts waiting`}
          right={<button className="sa-btn primary" disabled={busy} onClick={approveDrafts}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Approve all</button>}
        >
          <p className="sa-muted" style={{ margin: 0, fontSize: 13 }}>Untick a channel on a post to leave it out. Each post goes out at its own time.</p>
        </SaCard>
      )}
      {rows.map((p) => (
        <PostCard
          key={`${p.id}-${p.status}`}
          post={p}
          fail={fail}
          onChanged={(np) => {
            if (np) setRows((rs) => rs?.map((x) => (x.id === np.id ? np : x)) ?? rs);
            else void load();
            onChanged();
          }}
        />
      ))}
      {total > 20 ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="sa-btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <button className="sa-btn" disabled={page * 20 >= total} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      ) : null}
    </div>
  );
}
