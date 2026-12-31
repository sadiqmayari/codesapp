'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, RotateCcw, Undo2, X } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { cn, fmtDateTime } from '@/lib/utils';
import { isPrivileged } from '@/lib/roles';
import { useAuth } from '@/context/auth-context';
import { formatMoney } from '@/lib/money';
import { approveAction, KIND_LABEL, listActions, rejectAction, retryAction, ROLE_LABEL, undoAction, usd, type GlAction } from '@/lib/growth-lab';
import { STATUS_TONE } from './overview';
import { describePatch, type EntityPatch } from '@/lib/growth-manage';
import { useDesign } from '@/lib/design';

const FILTERS = [
  { key: 'waiting', label: 'Waiting for you' },
  { key: '', label: 'All' },
  { key: 'done', label: 'Done' },
  { key: 'failed', label: 'Failed' },
  { key: 'rejected', label: 'Rejected' },
];
const UNDOABLE = new Set(['post', 'broadcast', 'ad_scale', 'ad_cut', 'ad_patch', 'seo_product', 'seo_article']);
/** Only an owner or admin decides on these (backend twin: growth-lab/autonomy.ts OWNER_DECIDES). */
const OWNER_DECIDES = new Set(['broadcast', 'seo_product', 'seo_article', 'launch_step']);
const EDITABLE: Record<string, string> = { post: 'caption', seo_article: 'bodyHtml' };

export function ApprovalsTab({ onChanged, currency }: { onChanged: () => void; currency: string }) {
  const toast = useToast();
  const [status, setStatus] = useState('waiting');
  const [rows, setRows] = useState<GlAction[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await listActions({ status });
      setRows(r.rows);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not load');
      setRows([]);
    }
  }, [status, toast]);
  useEffect(() => {
    setRows(null);
    void load();
  }, [load]);

  const act = async (id: number, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id);
    try {
      await fn();
      toast.success(ok);
      await load();
      onChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <div data-nka="chips" className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            aria-pressed={status === f.key}
            onClick={() => setStatus(f.key)}
            className={cn('rounded-full border px-3 py-1 text-xs font-semibold', status === f.key ? 'border-violet-600 bg-violet-50 text-violet-700' : 'border-line text-muted hover:text-ink')}
          >
            {f.label}
          </button>
        ))}
      </div>
      {!rows ? (
        <SkeletonRows rows={4} />
      ) : !rows.length ? (
        <EmptyState icon={Check} title={status === 'waiting' ? 'Nothing waiting' : 'Nothing here'} description={status === 'waiting' ? 'The team will put new work here for you to check.' : undefined} />
      ) : (
        rows.map((a) => (
          <ActionCard
            key={a.id}
            a={a}
            currency={currency}
            busy={busy === a.id}
            onApprove={(edits) => act(a.id, () => approveAction(a.id, edits), 'Approved — the team is on it')}
            onReject={(reason) => act(a.id, () => rejectAction(a.id, reason), reason ? 'Rejected — saved as a lesson' : 'Rejected')}
            onUndo={() => act(a.id, () => undoAction(a.id), 'Undone')}
            onRetry={() => act(a.id, () => retryAction(a.id), 'Trying again')}
          />
        ))
      )}
    </div>
  );
}

const LETTER_STATUS: Record<string, string> = { proposed: 'Waits for you', approved: 'Approved', running: 'Working', done: 'Done', failed: 'Failed', rejected: 'You said no', undone: 'Undone' };
const LETTER_TONE: Record<string, string> = { proposed: 'wait', approved: 'move', running: 'move', done: 'go', failed: 'stop' };

function ActionCard({
  a,
  currency,
  busy,
  onApprove,
  onReject,
  onUndo,
  onRetry,
}: {
  a: GlAction;
  currency: string;
  busy: boolean;
  onApprove: (edits?: Record<string, unknown>) => void;
  onReject: (reason?: string) => void;
  onUndo: () => void;
  onRetry: () => void;
}) {
  const p = (a.payload ?? {}) as Record<string, unknown>;
  const editKey = EDITABLE[a.kind];
  const [text, setText] = useState(editKey ? String(p[editKey] ?? '') : '');
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const changed = editKey && text !== String(p[editKey] ?? '');
  const problems = a.checks?.problems ?? [];
  const isNew = useDesign() === 'new';
  const asks = a.status === 'proposed';
  const { user } = useAuth();
  const mayDecide = isPrivileged(user?.role) || !OWNER_DECIDES.has(a.kind);

  return (
    <Card className="p-4" data-nka="letter" data-asks={asks ? 'true' : undefined}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          {isNew && (
            <div className="nka-row nka-between nka-wrap">
              <span className="nka-lbl">{ROLE_LABEL[a.role] ?? a.role} {asks ? 'asks' : ''} · {KIND_LABEL[a.kind] ?? a.kind}</span>
              <span className={LETTER_TONE[a.status] ? `nka-tag ${LETTER_TONE[a.status]}` : 'nka-tag'}>{LETTER_STATUS[a.status] ?? a.status}</span>
            </div>
          )}
          <div className={cn('flex flex-wrap items-center gap-1.5', isNew && 'hidden')}>
            <Badge tone="neutral">{ROLE_LABEL[a.role] ?? a.role}</Badge>
            <Badge tone="violet">{KIND_LABEL[a.kind] ?? a.kind}</Badge>
            <Badge tone={STATUS_TONE[a.status] ?? 'neutral'}>{a.status}</Badge>
            {a.autonomy === 'suggest' && <Badge tone="neutral">suggestion</Badge>}
          </div>
          <h3 data-nka="letter-title" className="mt-1.5 text-sm font-bold text-ink">{a.title}</h3>
          <p className="text-xs text-muted">{fmtDateTime(a.created_at)}{a.ask_reason && a.status === 'proposed' ? (isNew ? ` · It asks because: ${a.ask_reason}` : ` · ${a.ask_reason}`) : ''}</p>
        </div>
      </div>

      {problems.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
          <p className="flex items-center gap-1 font-semibold"><AlertTriangle className="h-3.5 w-3.5" /> Checks found problems — fix or reject</p>
          <ul className="mt-1 list-disc pl-5">{problems.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
      )}
      {a.error && <p className="mt-2 text-xs text-red-700">{a.error}</p>}

      <div className="mt-3">
        <Preview a={a} text={text} setText={editKey && mayDecide && a.status === 'proposed' ? setText : null} currency={currency} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {a.status === 'proposed' && !mayDecide && <p className="text-xs font-semibold text-muted">Waits for an owner or admin.</p>}
        {a.status === 'proposed' && mayDecide && !rejecting && (
          <>
            <Button size="sm" onClick={() => onApprove(changed && editKey ? { [editKey]: text } : undefined)} loading={busy}>
              <Check className="h-4 w-4" /> {changed ? (isNew ? 'Yes, with my edit' : 'Approve my edit') : a.autonomy === 'suggest' ? 'Do it' : isNew ? 'Yes, do it' : 'Approve'}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setRejecting(true)} disabled={busy}>
              <X className="h-4 w-4" /> {isNew ? 'No' : 'Reject'}
            </Button>
          </>
        )}
        {rejecting && (
          <div className="flex w-full flex-wrap items-center gap-2">
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why? (the team learns from this — optional)"
              className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm"
            />
            <Button size="sm" variant="danger" onClick={() => onReject(reason.trim() || undefined)} loading={busy}>Reject</Button>
            <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>Cancel</Button>
          </div>
        )}
        {a.status === 'done' && mayDecide && UNDOABLE.has(a.kind) && (
          <Button size="sm" variant="secondary" onClick={onUndo} loading={busy}><Undo2 className="h-4 w-4" /> Undo</Button>
        )}
        {a.status === 'failed' && mayDecide && (
          <Button size="sm" variant="secondary" onClick={onRetry} loading={busy}><RotateCcw className="h-4 w-4" /> Try again</Button>
        )}
      </div>
    </Card>
  );
}

function Preview({ a, text, setText, currency }: { a: GlAction; text: string; setText: ((v: string) => void) | null; currency: string }) {
  const isNew = useDesign() === 'new';
  // New design: say an ad change in words (same describePatch as the publish review), never raw JSON.
  const words = (v: Record<string, unknown>) => describePatch(v as EntityPatch, (n) => formatMoney(Math.round(n), currency)).join(' · ') || JSON.stringify(v);
  const p = (a.payload ?? {}) as Record<string, unknown>;
  switch (a.kind) {
    case 'post': {
      const media = (p.media ?? []) as Array<{ webPath: string; type: string }>;
      return (
        <div className="flex flex-col gap-3 sm:flex-row">
          {media[0] && (media[0].type === 'video' ? (
            <video src={media[0].webPath} controls className="h-56 w-44 shrink-0 rounded-lg bg-black object-cover" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={media[0].webPath} alt="" className="h-56 w-44 shrink-0 rounded-lg object-cover" />
          ))}
          <div className="min-w-0 flex-1 space-y-1">
            {setText ? (
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} className="w-full rounded-lg border border-line bg-surface p-2 text-sm" />
            ) : (
              <p className="whitespace-pre-wrap text-sm text-ink">{String(p.caption ?? '')}</p>
            )}
            <p className="text-xs text-muted">{p.scheduledAt ? `Goes out ${fmtDateTime(String(p.scheduledAt))}` : 'Posts as soon as approved'} · {((p.targets ?? []) as unknown[]).length} account(s)</p>
          </div>
        </div>
      );
    }
    case 'video': {
      const spec = (p.spec ?? {}) as Record<string, unknown>;
      return (
        <div className="space-y-1 text-sm">
          <p><b>Style:</b> {String(spec.style)} · <b>est. cost</b> {usd(Number(p.estimateMicros ?? 0))}</p>
          <p className="whitespace-pre-wrap rounded-lg bg-sunken p-2.5 text-ink">{String(spec.script ?? '')}</p>
          {Array.isArray(p.hooks) && <p className="text-xs text-muted">Other hooks: {(p.hooks as string[]).slice(1).join(' · ')}</p>}
        </div>
      );
    }
    case 'image':
      return <p className="text-sm text-ink">{String(p.brief ?? '')}</p>;
    case 'broadcast':
      return (
        <div className="space-y-1 text-sm">
          <p><b>To:</b> {String(p.segmentName)} ({String(p.audience)} people) · <b>Template:</b> {String(p.templateName)}</p>
          <p className="whitespace-pre-wrap rounded-lg bg-[#e7fbe6] p-2.5 text-ink dark:bg-emerald-950">{String(p.preview ?? '')}</p>
          {p.runAt ? <p className="text-xs text-muted">Sends {fmtDateTime(String(p.runAt))}</p> : null}
        </div>
      );
    case 'seo_product':
      return (
        <div className="grid gap-3 text-sm md:grid-cols-2">
          <div>
            <p className="mb-1 text-xs font-semibold text-muted">Now</p>
            <div className="prose-sm max-h-64 overflow-auto rounded-lg bg-sunken p-2.5" dangerouslySetInnerHTML={{ __html: String(p.before ?? '') || '<i>empty</i>' }} />
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold text-violet-700">New</p>
            <div className="prose-sm max-h-64 overflow-auto rounded-lg border border-violet-200 p-2.5" dangerouslySetInnerHTML={{ __html: String(p.after ?? '') }} />
          </div>
        </div>
      );
    case 'seo_article':
      return (
        <div className="space-y-1 text-sm">
          <p className="font-semibold">{String(p.title ?? '')}</p>
          {setText ? (
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} className="w-full rounded-lg border border-line bg-surface p-2 font-mono text-xs" />
          ) : (
            <div className="prose-sm max-h-72 overflow-auto rounded-lg bg-sunken p-2.5" dangerouslySetInnerHTML={{ __html: String(p.bodyHtml ?? '') }} />
          )}
          <p className="text-xs text-muted">Created hidden in your Shopify blog — you publish it.</p>
        </div>
      );
    case 'ad_scale':
    case 'ad_cut':
    case 'ad_patch': {
      const prev = (p.preview ?? []) as Array<{ entityName: string | null; before: Record<string, unknown>; after: Record<string, unknown>; spendDeltaMonthly: number | null; warnings: string[] }>;
      return (
        <div className="space-y-1 text-sm">
          {p.reason ? <p className="text-ink">{String(p.reason)}</p> : null}
          {prev.map((x, i) => (
            <div key={i} className="rounded-lg bg-sunken p-2.5 text-xs">
              <b>{x.entityName}</b>: {isNew ? <>{words(x.before)} → <b>{words(x.after)}</b></> : <>{JSON.stringify(x.before)} → {JSON.stringify(x.after)}</>}
              {x.spendDeltaMonthly != null && <span> · spend {x.spendDeltaMonthly >= 0 ? '+' : ''}{formatMoney(Math.round(x.spendDeltaMonthly), currency)}/month</span>}
              {x.warnings?.map((w, j) => <p key={j} className="mt-0.5 text-amber-800">{w}</p>)}
            </div>
          ))}
        </div>
      );
    }
    case 'plan':
      return (
        <div className="space-y-2 text-sm">
          <p className="text-ink">{String(p.summary ?? '')}</p>
          <ul className="list-disc pl-5 text-xs text-muted">
            {((p.tasks ?? []) as Array<{ role: string; title: string }>).map((t, i) => (
              <li key={i}><b>{ROLE_LABEL[t.role as keyof typeof ROLE_LABEL] ?? t.role}</b>: {t.title}</li>
            ))}
          </ul>
        </div>
      );
    case 'brief':
      return (
        <div className="space-y-2 text-sm">
          <p className="text-ink">{String(p.summary ?? '')}</p>
          <ul className="list-disc pl-5 text-xs">
            {((p.moves ?? []) as Array<{ title: string; why: string }>).map((m, i) => <li key={i}><b>{m.title}</b> — {m.why}</li>)}
          </ul>
        </div>
      );
    case 'launch_step':
      if (!p.summary) return null; // kept from people who don't see product cost
      return (
        <div className="space-y-2 text-sm">
          <p className="whitespace-pre-wrap text-ink">{String(p.summary ?? '')}</p>
          <pre className="overflow-auto rounded-lg bg-sunken p-2 text-xs">{JSON.stringify(p.brandPatch, null, 2)}</pre>
          <p className="text-xs text-muted">Approving saves these into your brand profile.</p>
        </div>
      );
    default:
      return null;
  }
}
