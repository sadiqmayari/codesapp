'use client';

import { useEffect, useMemo, useState } from 'react';
import { SideSheet } from '@/components/ui/side-sheet';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { zonedYMDString } from '@/lib/utils';
import { updateRecurring, type ExpenseCategory, type RecurringExpense } from '@/lib/pnl';

const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-500/40';

/** Months from `start` (YYYY-MM-DD) through `upTo` (YYYY-MM), inclusive, capped at 24. */
function monthsBetween(start: string, end: string | null, upTo: string): string[] {
  const out: string[] = [];
  let [y, m] = start.slice(0, 7).split('-').map(Number);
  const stop = end && end.slice(0, 7) < upTo ? end.slice(0, 7) : upTo;
  while (out.length < 24) {
    const k = `${y}-${String(m).padStart(2, '0')}`;
    if (k > stop) break;
    out.push(k);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

/** Edit a monthly expense — an earlier start date fills the months that are missing. */
export function RecurringSheet({
  open,
  row,
  categories,
  money,
  onClose,
  onSaved,
}: {
  open: boolean;
  row: RecurringExpense | null;
  categories: ExpenseCategory[];
  money: (v: number) => string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const today = zonedYMDString();
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [amount, setAmount] = useState('');
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState('');
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [vendor, setVendor] = useState('');
  const [note, setNote] = useState('');
  const [autoPaid, setAutoPaid] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !row) return;
    setCategoryId(row.categoryId);
    setAmount(String(row.amount));
    setStartsOn(row.startsOn);
    setEndsOn(row.endsOn ?? '');
    setDayOfMonth(String(row.dayOfMonth));
    setVendor(row.vendor ?? '');
    setNote(row.note ?? '');
    setAutoPaid(row.autoPaid);
  }, [open, row]);

  const months = useMemo(() => (startsOn ? monthsBetween(startsOn, endsOn || null, today.slice(0, 7)) : []), [startsOn, endsOn, today]);
  const amt = Number(amount) || 0;

  const save = async () => {
    if (!row) return;
    const dom = Math.round(Number(dayOfMonth));
    if (!categoryId) return toast.error('Pick a category');
    if (!(amt > 0)) return toast.error('Enter an amount above 0');
    if (!startsOn) return toast.error('Enter the start date');
    if (!(dom >= 1 && dom <= 31)) return toast.error('Day of month must be 1–31');
    if (endsOn && endsOn < startsOn) return toast.error('End date must be after the start date');
    setSaving(true);
    try {
      await updateRecurring(row.id, {
        categoryId: Number(categoryId), amount: amt, startsOn, endsOn: endsOn || null, dayOfMonth: dom,
        vendor: vendor || null, note: note || null, autoPaid,
      });
      toast.success('Monthly expense saved');
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      title="Edit monthly expense"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={saving}>Save</Button>
        </div>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Category
            <select className={field} value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value) || '')}>
              {categories.filter((c) => !c.archived_at || c.id === row?.categoryId).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Amount
            <input className={field} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Started
            <input type="date" className={field} value={startsOn} max={today} onChange={(e) => setStartsOn(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Day of month
            <input className={field} inputMode="numeric" value={dayOfMonth} onChange={(e) => setDayOfMonth(e.target.value.replace(/\D/g, '').slice(0, 2))} />
          </label>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Ends (optional)
          <input type="date" className={field} value={endsOn} min={startsOn} onChange={(e) => setEndsOn(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Paid to
          <input className={field} value={vendor} onChange={(e) => setVendor(e.target.value)} maxLength={120} />
        </label>
        <div className="flex items-center justify-between gap-3 rounded-lg bg-sunken px-3 py-2.5">
          <div>
            <div className="text-sm font-semibold">Mark paid automatically</div>
            <div className="text-xs text-muted">Each month’s row shows in the cash view on its date</div>
          </div>
          <Switch checked={autoPaid} onChange={setAutoPaid} label="Mark paid automatically" />
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Note
          <textarea className={field} rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </label>
        {months.length > 0 && (
          <div className="rounded-lg bg-brand-50 px-3 py-2.5 text-xs text-brand-800">
            <div className="mb-1 font-semibold">One row per month: {months.length} {months.length === 1 ? 'month' : 'months'} so far</div>
            <div className="flex flex-wrap gap-1">
              {months.map((m) => <span key={m} className="rounded bg-surface px-1.5 py-0.5 tabular-nums">{m}</span>)}
            </div>
            <div className="mt-1.5">Missing months are added when you save. Months already added keep their amount.{amt > 0 ? ` Total ${money(amt * months.length)}.` : ''}</div>
          </div>
        )}
      </form>
    </SideSheet>
  );
}
