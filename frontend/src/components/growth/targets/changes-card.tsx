'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/utils';
import { fullMoney } from '@/lib/format-number';
import { BASIS_LABEL, monthLabel, planApi, type Basis, type PlanChange } from '@/lib/growth-plan';
import { useGrowth } from '@/components/growth/growth-filters';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/modal';

const SHOWN = 6;

function lines(c: PlanChange, cur: string | null): string[] {
  const show: Record<string, [string, (v: unknown) => string]> = {
    basis: ['Figure', (v) => BASIS_LABEL[v as Basis] ?? 'none'],
    amount: ['Sales target', (v) => fullMoney(v as number, cur)],
    adRatio: ['Ads', (v) => `${Math.round(Number(v) * 1000) / 10}%`],
    reach: ['Reach', (v) => Number(v).toLocaleString('en-US')],
    content: ['Content', (v) => Number(v).toLocaleString('en-US')],
    units: ['Units', (v) => Number(v).toLocaleString('en-US')],
    adBudget: ['Ad budget', (v) => fullMoney(v as number, cur)],
  };
  return Object.entries(show).flatMap(([k, [label, f]]) => {
    const a = c.old?.[k] ?? null;
    const b = c.new?.[k] ?? null;
    if (a === b || (k === 'basis' && (c.old?.amount == null || c.new?.amount == null))) return [];
    return [`${label}: ${a == null ? 'none' : f(a)} to ${b == null ? 'none' : f(b)}`];
  });
}

/** Who changed which target, with undo. */
export function ChangesCard({ currency, canEdit, nonce, onSaved }: { currency: string | null; canEdit: boolean; nonce: number; onSaved: () => void }) {
  const { version } = useGrowth();
  const toast = useToast();
  const [rows, setRows] = useState<PlanChange[]>([]);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [ask, setAsk] = useState<PlanChange | null>(null);
  const load = useCallback(() => planApi.changes().then(setRows).catch(() => setRows([])), []);
  useEffect(() => { void load(); }, [load, nonce, version]);
  if (!rows.length) return null;

  const undo = async (c: PlanChange) => {
    setBusy(c.id);
    try {
      await planApi.undo(c.id);
      toast.success('Change undone');
      await load();
      onSaved();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not undo it.');
    } finally {
      setBusy(null);
      setAsk(null);
    }
  };

  return (
    <Card className="p-4">
      <h2 className="text-base font-bold text-ink">Changes</h2>
      <ul className="mt-2 divide-y divide-line">
        {(all ? rows : rows.slice(0, SHOWN)).map((c) => (
          <li key={c.id} className="flex items-start justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">{c.label}, {monthLabel(c.month, true)}</p>
              <p className="text-sm text-ink">{c.old == null ? 'Added. ' : c.new == null ? 'Removed. ' : ''}{lines(c, currency).join(' · ')}</p>
              <p className="text-xs text-muted">{c.by ?? 'A former member'}, {fmtDateTime(c.at)}</p>
            </div>
            {c.undone ? <span className="shrink-0 text-xs font-semibold text-muted">Undone</span> : canEdit && <Button size="sm" variant="secondary" loading={busy === c.id} disabled={busy != null} onClick={() => setAsk(c)}>Undo</Button>}
          </li>
        ))}
      </ul>
      {rows.length > SHOWN && <button type="button" onClick={() => setAll(!all)} className="mt-1 min-h-[36px] text-sm font-semibold text-muted hover:text-ink">{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
      <ConfirmDialog open={!!ask} title="Undo this change?" confirmLabel="Undo" busy={busy != null} onCancel={() => setAsk(null)} onConfirm={() => ask && void undo(ask)}
        message={ask ? `${ask.label}, ${monthLabel(ask.month, true)} goes back to what it was before.` : ''} />
    </Card>
  );
}
