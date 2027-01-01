'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Pencil, Trash2 } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/utils';
import { monthLabel } from '@/lib/growth-plan';
import { marketingPlanApi, type Learnings } from '@/lib/marketing-plan';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/modal';
import { SkeletonRows } from '@/components/ui/skeleton';

const area = 'mt-1 block w-full rounded-lg border border-line bg-sunken px-3 py-2 text-base text-ink outline-none focus:border-brand-500 focus:bg-surface';

/** What each person learned this month and how it was applied. */
export function LearningsView({ month, months, onMonth, onChanged, canSetUp, onSetUp }: { month: string; months: string[]; onMonth: (m: string) => void; onChanged: () => void; canSetUp: boolean; onSetUp: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<Learnings | null>(null);
  const [learned, setLearned] = useState('');
  const [applied, setApplied] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<number | null>(null);
  const load = useCallback(() => marketingPlanApi.learnings(month).then(setD).catch((e) => toast.error(e instanceof ApiError ? e.userMessage : 'Could not load the learnings.')), [month, toast]);
  useEffect(() => { setD(null); void load(); }, [load]);

  const run = async (job: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await job();
      toast.success(done);
      setLearned(''); setApplied(''); setEditing(null); setDel(null);
      await load();
      onChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    if (!learned.trim()) return toast.error('Write what you learned.');
    if (!applied.trim()) return toast.error('Write how it was applied.');
    void run(() => (editing ? marketingPlanApi.editLearning(editing, { learned, applied }) : marketingPlanApi.writeLearning({ month, learned, applied })), 'Learning saved');
  };
  const missing = d?.people.filter((p) => p.done < d.perLearner) ?? [];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-ink">Learnings</h2>
          <select aria-label="Month" value={month} onChange={(e) => onMonth(e.target.value)} className="h-10 rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink">
            {months.map((m) => <option key={m} value={m}>{monthLabel(m, true)}</option>)}
          </select>
        </div>
        {!d ? <div className="mt-4"><SkeletonRows rows={4} /></div> : (
          <>
            {d.people.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {d.people.map((p) => (
                  <li key={p.id} className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-3 py-1 text-sm font-semibold text-ink">
                    {p.done >= d.perLearner ? <Check size={14} className="text-brand-600" aria-label="Done" /> : <span className="h-2 w-2 rounded-full bg-amber-400" aria-label="Missing" />}{p.name}{d.perLearner > 1 && ` ${p.done}/${d.perLearner}`}
                  </li>
                ))}
              </ul>
            )}
            {!d.people.length && <p className="mt-3 text-sm text-muted">Nobody is on the list yet, so this goal is not scored.{canSetUp && <> <button type="button" onClick={onSetUp} className="font-semibold text-ink underline">Choose people</button></>}</p>}
            {missing.length > 0 && !d.closed && <p className="mt-2 text-sm text-muted">Still to write: {missing.map((p) => p.name).join(', ')}</p>}
            <ul className="mt-3 divide-y divide-line">
              {d.rows.map((r) => (
                <li key={r.id} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-bold text-ink">{r.by} <span className="font-normal text-muted">{fmtDate(r.at)}</span></p>
                    {r.mayEdit && (
                      <span className="flex">
                        <button type="button" aria-label="Edit" onClick={() => { setEditing(r.id); setLearned(r.learned); setApplied(r.applied); document.getElementById('learned')?.focus(); }} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"><Pencil size={14} /></button>
                        <button type="button" aria-label="Delete" onClick={() => setDel(r.id)} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"><Trash2 size={14} /></button>
                      </span>
                    )}
                  </div>
                  <p className="whitespace-pre-line text-base text-ink">{r.learned}</p>
                  <p className="mt-1 whitespace-pre-line text-sm text-muted">Applied: {r.applied}</p>
                </li>
              ))}
              {!d.rows.length && <li className="py-6 text-center text-sm text-muted">Nothing written for {monthLabel(month, true)} yet.</li>}
            </ul>
          </>
        )}
      </Card>
      {d?.mayWrite && (
        <Card className="p-4">
          <h2 className="text-base font-bold text-ink">{editing ? 'Change learning' : `Add a learning for ${monthLabel(month, true)}`}</h2>
          <label htmlFor="learned" className="mt-3 block text-sm font-semibold text-muted">What I learned<textarea id="learned" rows={4} maxLength={2000} value={learned} onChange={(e) => setLearned(e.target.value)} className={area} /></label>
          <label htmlFor="applied" className="mt-3 block text-sm font-semibold text-muted">How we applied it<textarea id="applied" rows={4} maxLength={2000} value={applied} onChange={(e) => setApplied(e.target.value)} className={area} /></label>
          <div className="mt-3 flex gap-2">
            <Button loading={busy} onClick={save}>Save learning</Button>
            {editing && <Button variant="secondary" onClick={() => { setEditing(null); setLearned(''); setApplied(''); }}>Cancel</Button>}
          </div>
        </Card>
      )}
      {d?.closed && <Card className="p-4 text-sm text-muted">{monthLabel(month, true)} is closed. Learnings can’t change any more.</Card>}
      <ConfirmDialog open={del != null} danger title="Delete this learning?" message="It no longer counts for the month." confirmLabel="Delete" busy={busy} onCancel={() => setDel(null)} onConfirm={() => del && void run(() => marketingPlanApi.removeLearning(del), 'Learning deleted')} />
    </div>
  );
}
