'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Eye, EyeOff, MessageCircle, MessageSquareText, RefreshCw, Reply } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { ApiError, isAbortError } from '@/lib/api';
import { fmtDateTime } from '@/lib/utils';
import { useToast } from '@/components/toast';
import { useAuth } from '@/context/auth-context';
import { useSocket } from '@/context/socket-context';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { SkeletonRows } from '@/components/ui/skeleton';
import { EmptyState, NoResults } from '@/components/ui/empty-state';
import { SearchInput } from '@/components/ui/search-input';
import { StatusChips } from '@/components/ui/filter-bar';
import { commentsApi, PLATFORM_CHIP, PLATFORM_NAME, type CommentList, type CommentPlatform, type CommentStatus, type SocialComment } from '@/lib/social-comments';
import { useDesign } from '@/lib/design';
import { CommentRowNew, CommentsNew } from '@/components/new/marketing/comments-new';

const err = (e: unknown, fb: string) => (e instanceof ApiError ? e.userMessage : fb);

function CommentCard({ c, onChanged }: { c: SocialComment; onChanged: (row: SocialComment) => void }) {
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState<false | 'public' | 'private'>(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const isNew = useDesign() === 'new';

  const act = async (key: string, fn: () => Promise<SocialComment>, ok: string) => {
    setBusy(key);
    try {
      const row = await fn();
      onChanged({ ...c, ...row });
      toast.success(ok);
      if (key === 'reply') {
        setText('');
        setOpen(false);
      }
    } catch (e) {
      toast.error(err(e, 'That did not work'));
    } finally {
      setBusy(null);
    }
  };

  const pname = PLATFORM_NAME[c.platform] ?? c.platform;
  const yt = c.platform === 'youtube';
  const meta = c.platform === 'facebook' || c.platform === 'instagram';

  const sendPrivate = async () => {
    setBusy('reply');
    try {
      const r = await commentsApi.privateReply(c.id, text);
      onChanged({ ...c, replied_at: c.replied_at ?? new Date().toISOString(), reply_text: c.reply_text ?? `(private) ${text}` });
      toast.success(`Sent as a ${c.platform === 'instagram' ? 'Instagram' : 'Messenger'} message`);
      setText('');
      setOpen(false);
      router.push(`/inbox/${r.conversationId}`);
    } catch (e) {
      toast.error(err(e, 'Could not send the private reply'));
    } finally {
      setBusy(null);
    }
  };
  if (isNew)
    return (
      <CommentRowNew
        c={c}
        open={open}
        onOpen={setOpen}
        text={text}
        onText={setText}
        busy={busy}
        onReply={() => void act('reply', () => commentsApi.reply(c.id, text), `Reply posted on ${pname}`)}
        onPrivate={() => void sendPrivate()}
        onHide={() => void act('hide', () => commentsApi.hide(c.id), yt ? 'Comment held for review on YouTube' : `Comment hidden on ${pname}`)}
        onUnhide={() => void act('hide', () => commentsApi.unhide(c.id), 'Comment visible again')}
      />
    );
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${PLATFORM_CHIP[c.platform] ?? 'bg-gray-900 text-white'}`}>{pname}</span>
        <Badge tone={c.source === 'ad' ? 'warn' : 'neutral'}>{c.source === 'ad' ? 'Ad' : 'Organic'}</Badge>
        {c.ad_name && (yt && c.post_id
          ? <a href={`https://youtu.be/${c.post_id}`} target="_blank" rel="noreferrer" className="truncate font-semibold text-ink hover:underline">on {c.ad_name}</a>
          : <span className="truncate font-semibold text-ink" title={c.ad_id ?? undefined}>{yt ? 'on' : 'Ad:'} {c.ad_name}</span>)}
        {c.parent_external_id && <span>Reply in a thread</span>}
        {c.status === 'hidden' && <Badge tone="warn">Hidden</Badge>}
        <span className="ml-auto">{fmtDateTime(c.commented_at)}</span>
      </div>
      <p className="mt-2 text-sm text-ink">
        <span className="font-semibold">{c.author_name ?? `${pname} user`}</span> <span className="whitespace-pre-wrap break-words">{c.text}</span>
      </p>
      {c.reply_text && (
        <p className="mt-2 rounded-lg bg-sunken px-3 py-2 text-sm text-ink">
          <span className="font-semibold">You replied:</span> {c.reply_text}
          {c.replied_at && <span className="ml-2 text-xs text-muted">{fmtDateTime(c.replied_at)}</span>}
        </p>
      )}
      {open && (
        <div className="mt-3 space-y-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={500} rows={2} autoFocus
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
            placeholder={open === 'private' ? `Private message to ${c.author_name ?? 'this person'}…` : 'Write a public reply…'} />
          <div className="flex gap-2">
            {open === 'private' ? (
              <Button size="sm" loading={busy === 'reply'} disabled={!text.trim()} onClick={() => void sendPrivate()}>Send privately</Button>
            ) : (
              <Button size="sm" loading={busy === 'reply'} disabled={!text.trim()} onClick={() => void act('reply', () => commentsApi.reply(c.id, text), `Reply posted on ${pname}`)}>Post reply</Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </div>
      )}
      {!open && (
        <div className="mt-3 flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setOpen('public')}><Reply size={14} /> Reply</Button>
          {meta && (
            <Button size="sm" variant="ghost" onClick={() => setOpen('private')} title="Send a private message (opens a chat in the inbox)">
              <MessageCircle size={14} /> Reply privately
            </Button>
          )}
          {c.status === 'hidden' ? (
            <Button size="sm" variant="ghost" loading={busy === 'hide'} onClick={() => void act('hide', () => commentsApi.unhide(c.id), 'Comment visible again')}><Eye size={14} /> Unhide</Button>
          ) : (
            <Button size="sm" variant="ghost" loading={busy === 'hide'} onClick={() => void act('hide', () => commentsApi.hide(c.id), yt ? 'Comment held for review on YouTube' : `Comment hidden on ${pname}`)}><EyeOff size={14} /> Hide</Button>
          )}
        </div>
      )}
    </Card>
  );
}

export default function CommentsPage() {
  const toast = useToast();
  const { user } = useAuth();
  const { on, reconnectSeq } = useSocket();
  const canManage = user?.role === 'owner' || user?.role === 'admin';
  const [status, setStatus] = useState<CommentStatus>('unreplied');
  const [platform, setPlatform] = useState<CommentPlatform>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CommentList | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const isNew = useDesign() === 'new';
  const ctrl = useRef<AbortController | null>(null);

  const load = useCallback(async (silent = false) => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    if (!silent) setLoading(true);
    try {
      const r = await commentsApi.list({ status, q: q.trim() || undefined, page, platform }, c.signal);
      if (ctrl.current === c) setData(r);
    } catch (e) {
      if (!isAbortError(e)) toast.error(err(e, 'Could not load comments'));
    } finally {
      if (ctrl.current === c) setLoading(false);
    }
  }, [status, q, page, platform, toast]);

  useEffect(() => {
    const t = setTimeout(() => void load(), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  useEffect(() => on('comments.new', () => void load(true)), [on, load]);
  useEffect(() => {
    if (reconnectSeq) void load(true);
  }, [reconnectSeq, load]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const r = await commentsApi.refresh();
      if (r.errors.length) toast.error(r.errors[0]);
      else toast.success(r.created ? `${r.created} new comment${r.created === 1 ? '' : 's'}` : 'No new comments');
      await load(true);
    } catch (e) {
      toast.error(err(e, 'Could not check for new comments'));
    } finally {
      setRefreshing(false);
    }
  };

  const patch = (row: SocialComment) =>
    setData((d) => (d ? { ...d, rows: d.rows.map((x) => (x.id === row.id ? row : x)) } : d));

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const platformOptions = (
    [
      ['facebook', data?.hasFacebook],
      ['instagram', data?.hasInstagram],
      ['tiktok', data?.hasTikTok],
      ['youtube', data?.hasYoutube],
    ] as Array<[Exclude<CommentPlatform, 'all'>, boolean | undefined]>
  )
    .filter(([, has]) => has)
    .map(([value]) => ({ value, label: PLATFORM_NAME[value], count: data?.unrepliedByPlatform?.[value] ?? null }));

  if (isNew)
    return (
      <CommentsNew
        data={data}
        loading={loading}
        canManage={canManage}
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        status={status}
        onStatus={(v) => { setStatus(v); setPage(1); }}
        platform={platform}
        onPlatform={(v) => { setPlatform(v); setPage(1); }}
        platformOptions={platformOptions}
        q={q}
        onQ={(v) => { setQ(v); setPage(1); }}
        page={page}
        pages={pages}
        onPage={setPage}
        renderRow={(c) => <CommentCard key={c.id} c={c} onChanged={patch} />}
      />
    );

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold text-ink">Comments</h1>
        <span className="text-sm text-muted">Comments on your posts and ads. Facebook and Instagram arrive live; TikTok and YouTube every 10 minutes.</span>
        {canManage && (
          <Button size="sm" variant="secondary" className="ml-auto" loading={refreshing} onClick={() => void refresh()}><RefreshCw size={14} /> Check now</Button>
        )}
      </div>
      {platformOptions.length > 1 || platform !== 'all' ? (
        <StatusChips<CommentPlatform>
          value={platform}
          onChange={(v) => { setPlatform(v); setPage(1); }}
          options={[{ value: 'all' as CommentPlatform, label: 'All' }, ...platformOptions]}
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <StatusChips<CommentStatus>
          value={status}
          onChange={(v) => { setStatus(v); setPage(1); }}
          options={[
            { value: 'unreplied', label: 'Needs reply', count: data?.unreplied ?? null },
            { value: 'all', label: 'All' },
            { value: 'visible', label: 'Visible' },
            { value: 'hidden', label: 'Hidden' },
          ]}
        />
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search comments, people, ads" className="w-full sm:w-64" />
      </div>

      {loading && !data ? (
        <SkeletonRows rows={5} />
      ) : data && !data.hasAccounts ? (
        <EmptyState icon={MessageSquareText} title="Connect Facebook, Instagram, TikTok or YouTube"
          description="Facebook Pages and Instagram connect in Settings → Facebook & Instagram; TikTok ad accounts and YouTube channels in Growth → Connections."
          action={canManage ? (
            <span className="flex flex-wrap justify-center gap-4">
              <Link href="/settings/facebook-instagram" className="text-sm font-semibold text-brand-600">Facebook & Instagram</Link>
              <Link href="/growth/connections" className="text-sm font-semibold text-brand-600">Growth connections</Link>
            </span>
          ) : undefined} />
      ) : data && data.rows.length === 0 ? (
        q || status !== 'all' ? (
          <NoResults query={q} noun="comments" onClear={() => { setQ(''); setStatus('all'); setPage(1); }} />
        ) : (
          <EmptyState icon={MessageSquareText} title="No comments yet" description="New comments on your posts and ads show up here." />
        )
      ) : (
        <div className="space-y-3">
          {data?.rows.map((c) => <CommentCard key={c.id} c={c} onChanged={patch} />)}
          {pages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2 text-sm">
              <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <span className="text-muted">Page {page} of {pages}</span>
              <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
