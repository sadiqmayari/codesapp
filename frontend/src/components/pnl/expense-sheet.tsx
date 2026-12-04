'use client';

import { useEffect, useRef, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import { SideSheet } from '@/components/ui/side-sheet';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { zonedYMDString } from '@/lib/utils';
import {
  createExpense,
  createRecurring,
  updateExpense,
  perOrderRateFor,
  uploadReceipt,
  type Expense,
  type ExpenseCategory,
  type PerOrderCost,
} from '@/lib/pnl';

const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-500/40';

/** Add / edit one expense. "Repeat every month" turns a new one into a recurring bill. */
export function ExpenseSheet({
  open,
  expense,
  categories,
  perOrder = [],
  money,
  onClose,
  onSaved,
}: {
  open: boolean;
  expense: Expense | null;
  categories: ExpenseCategory[];
  perOrder?: PerOrderCost[];
  money?: (v: number) => string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const today = zonedYMDString();
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [vendor, setVendor] = useState('');
  const [note, setNote] = useState('');
  const [paid, setPaid] = useState(false);
  const [paidOn, setPaidOn] = useState(today);
  const [repeat, setRepeat] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setCategoryId(expense?.categoryId ?? categories.find((c) => !c.archived_at)?.id ?? '');
    setAmount(expense ? String(expense.amount) : '');
    setDate(expense?.incurredOn ?? today);
    setVendor(expense?.vendor ?? '');
    setNote(expense?.note ?? '');
    setPaid(!!expense?.paidOn);
    setPaidOn(expense?.paidOn ?? expense?.incurredOn ?? today);
    setRepeat(false);
    setReceipt(expense?.receiptUrl ?? null);
  }, [open, expense, categories, today]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try {
      const r = await uploadReceipt(f);
      setReceipt(r.url);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Upload failed');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = async () => {
    const amt = Number(amount);
    if (!categoryId) return toast.error('Pick a category');
    if (!Number.isFinite(amt) || amt <= 0) return toast.error('Enter an amount above 0');
    if (!date) return toast.error('Enter the date');
    setSaving(true);
    try {
      const body = {
        categoryId: Number(categoryId), amount: amt, incurredOn: date, paidOn: paid ? paidOn : null,
        vendor: vendor || null, note: note || null, receiptUrl: receipt,
      };
      if (expense) await updateExpense(expense.id, body);
      else if (repeat)
        await createRecurring({ categoryId: Number(categoryId), amount: amt, startsOn: date, vendor: vendor || null, note: note || null, autoPaid: paid });
      else await createExpense(body);
      toast.success(expense ? 'Expense updated' : repeat ? 'Monthly expense added' : 'Expense added');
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
      title={expense ? 'Edit expense' : 'Add expense'}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={saving}>Save expense</Button>
        </div>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Category
          <select className={field} value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value) || '')}>
            {categories.filter((c) => !c.archived_at || c.id === expense?.categoryId).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        {(() => {
          const po = perOrder.find((x) => x.categoryId === categoryId);
          const rate = perOrderRateFor(po, (date || today).slice(0, 7));
          if (rate == null) return null;
          const name = categories.find((c) => c.id === categoryId)?.name ?? 'This category';
          return (
            <p className="rounded-lg bg-violet-50 px-3 py-2 text-xs text-violet-900">
              {name} is counted at {money ? money(rate) : rate} per shipped order in Profit. This bill shows in the Cash view (money out) once paid, not in Profit.
            </p>
          );
        })()}
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Amount
            <input className={field} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} placeholder="0" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Date
            <input type="date" className={field} value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Paid to
          <input className={field} value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="Vendor or landlord" maxLength={120} />
        </label>
        {!expense && (
          <div className="flex items-center justify-between gap-3 rounded-lg bg-sunken px-3 py-2.5">
            <div>
              <div className="text-sm font-semibold">Repeat every month</div>
              <div className="text-xs text-muted">Added on the same day each month</div>
            </div>
            <Switch checked={repeat} onChange={setRepeat} label="Repeat every month" />
          </div>
        )}
        <div className="flex flex-col gap-2 rounded-lg bg-sunken px-3 py-2.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold">Already paid</div>
              <div className="text-xs text-muted">Shows in the cash view on the paid date</div>
            </div>
            <Switch checked={paid} onChange={setPaid} label="Already paid" />
          </div>
          {paid && !repeat && (
            <label className="flex items-center gap-2 text-xs font-semibold text-muted">
              Paid on
              <input type="date" className={`${field} max-w-[170px]`} value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value)} />
            </label>
          )}
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Note
          <textarea className={field} rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </label>
        {!repeat && (
          <div>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
            {receipt ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-sm">
                <a href={receipt} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 hover:underline">View receipt</a>
                <button type="button" aria-label="Remove receipt" onClick={() => setReceipt(null)} className="rounded p-1 text-muted hover:text-ink">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="flex w-full items-center gap-2 rounded-lg border border-dashed border-line px-3 py-3 text-sm font-semibold text-muted hover:text-ink"
              >
                <Paperclip className="h-4 w-4" /> {uploading ? 'Uploading…' : 'Attach receipt (photo or PDF)'}
              </button>
            )}
          </div>
        )}
      </form>
    </SideSheet>
  );
}
