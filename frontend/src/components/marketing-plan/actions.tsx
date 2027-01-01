'use client';

import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { dayText } from '@/lib/marketing-calendar';
import { reviewApi, type PlanAction, type PlanActions } from '@/lib/marketing-review';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import { SkeletonRows } from '@/components/ui/skeleton';

export interface ActionDraft { id: number | null; text: string; userId: number | null; dueOn: string | null; reason: string | null; sourceKey: string | null }
const field = 'mt-1 block w-full rounded-lg border border-line bg-surface px-3 text-base text-ink outline-none focus:border-brand-500';

/** Who does what by when. Everyone can tick off their own. */
export function ActionsCard({ d, draft, onDraft, onChanged }: { d: PlanActions | null; draft: ActionDraft | null; onDraft: (v: ActionDraft | null) => void; onChanged: () => Promise<unknown> | void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const run = async (job: () => Promise<unknown>, close = false) => {
    setBusy(true);
    try { await job(); if (close) onDraft(null); await onChanged(); } catch (e) { toast.error(e instanceof ApiError ? e.userMessage : 'Could not save.'); } finally { setBusy(false); }
  };
  const save = () => {
    if (!draft) return;
    if (!draft.text.trim()) return toast.error('Write what has to be done.');
    const { text, userId, dueOn } = draft;
    void run(() => (draft.id ? reviewApi.edit(draft.id, { text, userId, dueOn }) : reviewApi.add({ text, userId, dueOn, reason: draft.reason ?? undefined, sourceKey: draft.sourceKey ?? undefined })), true);
  };
  const open = d?.rows.filter((a) => !a.doneAt) ?? [];
  const done = d?.rows.filter((a) => a.doneAt) ?? [];
  const row = (a: PlanAction) => {
    const late = !a.doneAt && !!a.dueOn && a.dueOn < (d?.today ?? '');
    return (
      <li key={a.id} className="flex items-start gap-3 py-2.5">
        <input type="checkbox" aria-label={`Done: ${a.text}`} checked={!!a.doneAt} disabled={!a.mayTick || busy} onChange={(e) => void run(() => reviewApi.edit(a.id, { done: e.target.checked }))} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600" />
        <span className="min-w-0 flex-1">
          <span className={cn('block text-sm text-ink', a.doneAt && 'text-muted line-through')}>{a.text}</span>
          <span className="block text-xs text-muted">{a.by ?? 'Nobody yet'}{a.dueOn && <span className={cn(late && 'font-semibold text-red-600 dark:text-red-400')}>, {late ? 'was due' : 'by'} {dayText(a.dueOn)}</span>}</span>
          {a.reason && !a.doneAt && <span className="block text-xs text-muted">Because: {a.reason}</span>}
        </span>
        {d?.canEdit && !a.doneAt && <button type="button" aria-label={`Change ${a.text}`} onClick={() => onDraft({ id: a.id, text: a.text, userId: a.userId, dueOn: a.dueOn, reason: a.reason, sourceKey: a.sourceKey })} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"><Pencil size={14} /></button>}
      </li>
    );
  };
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold text-ink">Actions</h2>
        {d?.canEdit && <Button size="sm" variant="secondary" onClick={() => onDraft({ id: null, text: '', userId: null, dueOn: null, reason: null, sourceKey: null })}><Plus size={14} /> Add</Button>}
      </div>
      {!d ? <div className="mt-3"><SkeletonRows rows={3} /></div> : (
        <>
          <ul className="mt-1 divide-y divide-line">{open.map(row)}{!open.length && <li className="py-2.5 text-sm text-muted">No open actions.</li>}</ul>
          {done.length > 0 && <button type="button" aria-expanded={showDone} onClick={() => setShowDone(!showDone)} className="min-h-[36px] text-sm font-semibold text-muted underline">{showDone ? 'Hide done' : `${done.length} done in the last 30 days`}</button>}
          {showDone && <ul className="divide-y divide-line">{done.map(row)}</ul>}
        </>
      )}
      <Modal open={!!draft} onClose={() => onDraft(null)} title={draft?.id ? 'Change action' : 'Add action'}
        footer={<>{draft?.id && <Button variant="ghost" disabled={busy} onClick={() => void run(() => reviewApi.remove(draft.id as number), true)}>Delete</Button>}<Button loading={busy} onClick={save}>Save action</Button></>}>
        {draft && (
          <div className="space-y-4">
            {draft.reason && <p className="text-sm text-muted">Because: {draft.reason}</p>}
            <label className="block text-sm font-semibold text-muted">What has to be done<textarea rows={3} autoFocus maxLength={500} value={draft.text} onChange={(e) => onDraft({ ...draft, text: e.target.value })} className={cn(field, 'py-2')} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-semibold text-muted">Who<select value={draft.userId ?? ''} onChange={(e) => onDraft({ ...draft, userId: Number(e.target.value) || null })} className={cn(field, 'h-11')}><option value="">Nobody yet</option>{d?.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              <label className="block text-sm font-semibold text-muted">By<input type="date" value={draft.dueOn ?? ''} onChange={(e) => onDraft({ ...draft, dueOn: e.target.value || null })} className={cn(field, 'h-11')} /></label>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}
