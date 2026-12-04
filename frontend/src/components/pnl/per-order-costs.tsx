'use client';

import { useEffect, useMemo, useState } from 'react';
import { Package, Pencil, Plus, Trash2 } from 'lucide-react';
import { SideSheet } from '@/components/ui/side-sheet';
import { Card, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import {
  monthLabel,
  perOrderRateFor,
  savePnlSettings,
  type ExpenseCategory,
  type PerOrderCost,
  type PerOrderDetail,
  type PnlSettings,
} from '@/lib/pnl';

const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-500/40';

/**
 * Expense categories counted per shipped parcel (e.g. Packaging Rs 35 / parcel)
 * instead of by the bills entered. Profit = rate × parcels shipped that month;
 * the bills still show in the Cash view when paid.
 */
export function PerOrderCostsCard({
  settings,
  categories,
  month,
  detail,
  shippedOrders,
  money,
  onSaved,
}: {
  settings: PnlSettings;
  categories: ExpenseCategory[];
  month: string;
  detail: PerOrderDetail[];
  shippedOrders: number;
  money: (v: number) => string;
  onSaved: (s: PnlSettings) => void;
}) {
  const toast = useToast();
  const [edit, setEdit] = useState<{ categoryId: number | null } | null>(null);
  const [confirmOff, setConfirmOff] = useState<number | null>(null);
  const catName = (id: number) => categories.find((c) => c.id === id)?.name ?? `Category ${id}`;
  const list = settings.perOrderCosts;

  const save = async (next: PerOrderCost[], msg: string) => {
    try {
      const s = await savePnlSettings({ perOrderCosts: next });
      onSaved(s);
      toast.success(msg);
      return true;
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
      return false;
    }
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Costs counted per shipped order"
        description="For costs like packaging: Profit charges a rate for every parcel handed to a courier. Bills you enter for these categories show only in the Cash view, so nothing is counted twice."
        action={<Button variant="secondary" onClick={() => setEdit({ categoryId: null })}><Plus className="h-4 w-4" /> Add</Button>}
      />
      {list.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 text-sm text-muted">
          <span className="flex items-center gap-2"><Package className="h-4 w-4" /> Every category is counted by the bills you enter.</span>
          {categories.some((c) => c.name.toLowerCase() === 'packaging') && (
            <Button
              variant="ghost"
              onClick={() => setEdit({ categoryId: categories.find((c) => c.name.toLowerCase() === 'packaging')!.id })}
            >
              Count Packaging per order
            </Button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="bg-sunken text-xs text-muted">
                <th scope="col" className="px-5 py-2.5 text-left">Category</th>
                <th scope="col" className="px-3 py-2.5 text-right">Rate in {monthLabel(month).split(' ')[0]}</th>
                <th scope="col" className="px-3 py-2.5 text-right">Shipped parcels</th>
                <th scope="col" className="px-3 py-2.5 text-right">In Profit</th>
                <th scope="col" className="px-3 py-2.5 text-right">Bills (Cash view)</th>
                <th scope="col" className="px-5 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => {
                const d = detail.find((x) => x.categoryId === c.categoryId);
                const rate = perOrderRateFor(c, month);
                return (
                  <tr key={c.categoryId} className="border-t border-line">
                    <th scope="row" className="px-5 py-2.5 text-left font-bold">{catName(c.categoryId)}</th>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {rate == null ? <span className="text-muted">Starts {monthLabel(c.rates[0].from)}</span> : money(rate)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{rate == null ? '—' : (d?.parcels ?? shippedOrders).toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums text-orange-800">{rate == null ? '—' : money(d?.amount ?? rate * shippedOrders)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-muted">{d ? money(d.bills) : '—'}</td>
                    <td className="px-5 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <button type="button" onClick={() => setEdit({ categoryId: c.categoryId })} className="rounded-md p-1.5 text-muted hover:bg-sunken hover:text-ink" aria-label={`Edit ${catName(c.categoryId)} rate`}>
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => setConfirmOff(c.categoryId)} className="rounded-md p-1.5 text-muted hover:bg-sunken hover:text-red-700" aria-label={`Count ${catName(c.categoryId)} by bills again`}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {confirmOff != null && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-amber-50 px-5 py-3 text-sm">
              <span>Count <b>{catName(confirmOff)}</b> by its bills again? Every month (past ones too) goes back to the bills entered.</span>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setConfirmOff(null)}>Keep</Button>
                <Button
                  variant="danger"
                  onClick={async () => {
                    const id = confirmOff;
                    setConfirmOff(null);
                    await save(list.filter((x) => x.categoryId !== id), 'Counted by bills again');
                  }}
                >
                  Count by bills
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <PerOrderSheet
        open={!!edit}
        initialCategoryId={edit?.categoryId ?? null}
        list={list}
        categories={categories}
        month={month}
        money={money}
        onClose={() => setEdit(null)}
        onSave={async (next) => {
          if (await save(next, 'Per-order cost saved')) setEdit(null);
        }}
      />
    </Card>
  );
}

function PerOrderSheet({
  open,
  initialCategoryId,
  list,
  categories,
  month,
  money,
  onClose,
  onSave,
}: {
  open: boolean;
  initialCategoryId: number | null;
  list: PerOrderCost[];
  categories: ExpenseCategory[];
  month: string;
  money: (v: number) => string;
  onClose: () => void;
  onSave: (next: PerOrderCost[]) => Promise<void>;
}) {
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [rate, setRate] = useState('');
  const [from, setFrom] = useState(month);
  const [busy, setBusy] = useState(false);

  const existing = useMemo(() => list.find((x) => x.categoryId === categoryId) ?? null, [list, categoryId]);

  useEffect(() => {
    if (!open) return;
    setCategoryId(initialCategoryId ?? '');
    const ex = list.find((x) => x.categoryId === initialCategoryId);
    const cur = ex ? perOrderRateFor(ex, month) : null;
    setRate(cur != null ? String(cur) : '');
    setFrom(month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCategoryId]);

  const choices = categories.filter((c) => !c.archived_at && (c.id === initialCategoryId || !list.some((x) => x.categoryId === c.id)));
  const rateNum = Number(rate);
  const valid = categoryId !== '' && rate.trim() !== '' && Number.isFinite(rateNum) && rateNum >= 0 && /^\d{4}-\d{2}$/.test(from);

  const submit = async () => {
    if (!valid) return;
    setBusy(true);
    const steps = (existing?.rates ?? []).filter((r) => r.from !== from);
    steps.push({ from, rate: Math.round(rateNum * 100) / 100 });
    steps.sort((a, b) => a.from.localeCompare(b.from));
    const next = [...list.filter((x) => x.categoryId !== categoryId), { categoryId, rates: steps }];
    await onSave(next);
    setBusy(false);
  };

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      title={initialCategoryId ? 'Change per-order rate' : 'Count a cost per shipped order'}
      subtitle="Profit charges this rate for every parcel handed to a courier in the month — returned parcels too, their packaging is used up."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={!valid} loading={busy}>Save</Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Category
          <select
            className={field}
            value={categoryId}
            disabled={!!initialCategoryId}
            onChange={(e) => setCategoryId(Number(e.target.value) || '')}
          >
            <option value="">Pick a category</option>
            {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Cost per shipped order
            <input className={field} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.]/g, ''))} placeholder="e.g. 35" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            From month
            <input type="month" className={field} value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
        </div>
        <p className="text-xs text-muted">
          A new rate applies from that month onward — earlier months keep their old rate. Months before the first rate are counted by the bills entered.
        </p>
        {existing && existing.rates.length > 0 && (
          <div className="rounded-lg border border-line">
            <div className="bg-sunken px-3 py-2 text-xs font-semibold text-muted">Rate history</div>
            <ul className="divide-y divide-line text-sm">
              {[...existing.rates].reverse().map((r) => (
                <li key={r.from} className="flex justify-between px-3 py-2">
                  <span>From {monthLabel(r.from)}</span>
                  <span className="font-semibold tabular-nums">{money(r.rate)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </SideSheet>
  );
}
