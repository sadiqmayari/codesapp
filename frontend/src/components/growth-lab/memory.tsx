'use client';

import { useCallback, useEffect, useState } from 'react';
import { Ban, Brain, Pin, PinOff, Trash2 } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/utils';
import { useDesign } from '@/lib/design';
import { MemoryNew } from '@/components/new/ads/lab-more-new';
import { addLearning, deleteLearning, editLearning, listLearnings, type Learning } from '@/lib/growth-lab';

const SOURCE: Record<string, string> = { owner: 'You', ai: 'Weekly review', lab: 'Creative lab' };

export function MemoryTab() {
  const toast = useToast();
  const isNew = useDesign() === 'new';
  const [rows, setRows] = useState<Learning[] | null>(null);
  const [text, setText] = useState('');
  const [kind, setKind] = useState<'never_do' | 'lesson'>('never_do');

  const load = useCallback(async () => {
    try {
      setRows(await listLearnings());
    } catch {
      setRows([]);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    try {
      await addLearning(kind, text);
      setText('');
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    }
  };

  const groups: Array<{ kind: Learning['kind']; title: string; hint: string }> = [
    { kind: 'never_do', title: 'Never do', hint: 'Hard rules every role follows, always.' },
    { kind: 'recipe', title: 'Winning recipe', hint: 'From the creative lab — rebuilt every day from your ads.' },
    { kind: 'lesson', title: 'Lessons', hint: 'From measured results and your rejections. They expire so old truths don’t stick.' },
  ];

  if (isNew) {
    return (
      <MemoryNew
        rows={rows} kind={kind} setKind={setKind} text={text} setText={setText} add={() => void add()}
        togglePin={async (r) => { await editLearning(r.id, { pinned: !r.pinned }); void load(); }}
        remove={async (r) => { await deleteLearning(r.id); void load(); }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title={<span className="inline-flex items-center gap-1.5"><Brain className="h-4 w-4 text-violet-600" /> Teach the team</span>} description="Everything here goes into every draft. The team also remembers what it already did, so it never repeats a post, broadcast or ad change too soon." />
        <CardBody className="flex flex-col gap-2 sm:flex-row">
          <select value={kind} onChange={(e) => setKind(e.target.value as 'never_do' | 'lesson')} className="rounded-lg border border-line bg-surface px-3 py-2 text-sm">
            <option value="never_do">Never do</option>
            <option value="lesson">Lesson</option>
          </select>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && text.trim() && void add()}
            placeholder={kind === 'never_do' ? 'e.g. Never offer more than 15% off on new arrivals' : 'e.g. Our buyers respond to Roman Urdu hooks'}
            className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm"
          />
          <Button onClick={add} disabled={!text.trim()}>Add</Button>
        </CardBody>
      </Card>

      {!rows ? (
        <SkeletonRows rows={5} />
      ) : (
        groups.map((g) => {
          const list = rows.filter((r) => r.kind === g.kind);
          return (
            <Card key={g.kind}>
              <CardHeader title={<span className="inline-flex items-center gap-1.5">{g.kind === 'never_do' && <Ban className="h-4 w-4 text-red-600" />}{g.title} ({list.length})</span>} description={g.hint} />
              <CardBody>
                {!list.length ? (
                  <p className="text-sm text-muted">Nothing yet.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {list.map((r) => (
                      <li key={r.id} className="flex items-center gap-2 py-2 text-sm">
                        <span className="min-w-0 flex-1">{r.text}</span>
                        <Badge tone="neutral">{SOURCE[r.source] ?? r.source}</Badge>
                        {r.kind !== 'never_do' && <span className="text-xs text-muted">{r.confidence}%</span>}
                        {r.expires_at && <span className="hidden text-xs text-muted sm:inline">until {fmtDate(r.expires_at)}</span>}
                        <button aria-label={r.pinned ? 'Unpin' : 'Pin'} className="rounded p-1 text-muted hover:text-ink" onClick={async () => { await editLearning(r.id, { pinned: !r.pinned }); void load(); }}>
                          {r.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                        </button>
                        <button aria-label="Delete" className="rounded p-1 text-muted hover:text-red-700" onClick={async () => { await deleteLearning(r.id); void load(); }}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          );
        })
      )}
    </div>
  );
}
