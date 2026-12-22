'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronLeft, ChevronRight, Pencil, Plus, Receipt, Repeat, Tags, Trash2, Upload } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useToast } from '@/components/toast';
import { Card, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import { ConfirmDialog, Modal } from '@/components/ui/modal';
import { ExpenseSheet } from '@/components/pnl/expense-sheet';
import { RecurringSheet } from '@/components/pnl/recurring-sheet';
import { PerOrderCostsCard } from '@/components/pnl/per-order-costs';
import { useDesign } from '@/lib/design';
import { BillsNew } from '@/components/new/money/bills-new';
import { formatMoney } from '@/lib/money';
import { cn, fmtDate, zonedMonthString } from '@/lib/utils';
import {
  createCategory,
  deleteExpenses,
  getCategories,
  getPnlReport,
  importExpenses,
  listExpenses,
  listRecurring,
  monthLabel,
  PLATFORM_LABEL,
  savePnlSettings,
  shiftMonth,
  updateCategory,
  updateRecurring,
  type Expense,
  type ExpenseCategory,
  type PnlReport,
  type PnlSettings,
  type RecurringExpense,
} from '@/lib/pnl';

type Tab = 'all' | 'recurring';

function monthBounds(m: string) {
  const [y, mo] = m.split('-').map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { from: `${m}-01`, to: `${m}-${String(last).padStart(2, '0')}` };
}

export default function ExpensesPage() {
  const toast = useToast();
  const isNew = useDesign() === 'new';
  const thisMonth = zonedMonthString();
  const [month, setMonth] = useState(thisMonth);
  const [tab, setTab] = useState<Tab>('all');
  const [report, setReport] = useState<PnlReport | null>(null);
  const [settings, setSettings] = useState<PnlSettings | null>(null);
  const [rates, setRates] = useState<Record<string, string>>({});
  const [savingTax, setSavingTax] = useState(false);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [rows, setRows] = useState<Expense[] | null>(null);
  const [sum, setSum] = useState(0);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<number | ''>('');
  const [recurring, setRecurring] = useState<RecurringExpense[] | null>(null);
  const [sheet, setSheet] = useState<{ open: boolean; expense: Expense | null }>({ open: false, expense: null });
  const [confirmDelete, setConfirmDelete] = useState<Expense | null>(null);
  const [editRec, setEditRec] = useState<RecurringExpense | null>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const [newCat, setNewCat] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  const currency = report?.currency ?? 'PKR';
  const m = (v: number) => formatMoney(v, currency);

  const loadCategories = useCallback(() => getCategories(true).then(setCategories).catch(() => undefined), []);

  const loadList = useCallback(async () => {
    const id = ++seq.current;
    const b = monthBounds(month);
    try {
      const r = await listExpenses({ ...b, search: search || undefined, categoryId: catFilter || undefined, limit: 200 });
      if (id === seq.current) {
        setRows(r.rows);
        setSum(r.sum);
      }
    } catch (e) {
      if (id === seq.current) toast.error(e instanceof ApiError ? e.userMessage : 'Could not load expenses');
    }
  }, [month, search, catFilter, toast]);

  const loadReport = useCallback(() => {
    getPnlReport({ month })
      .then((r) => {
        setReport(r);
        setSettings(r.settings);
        setRates(Object.fromEntries(Object.entries(r.settings.adTax.rates).map(([k, v]) => [k, String(v)])));
      })
      .catch(() => undefined);
  }, [month]);

  const loadRecurring = useCallback(() => listRecurring().then(setRecurring).catch(() => setRecurring([])), []);

  useEffect(() => { void loadCategories(); }, [loadCategories]);
  useEffect(() => { setRows(null); const t = setTimeout(() => void loadList(), search ? 300 : 0); return () => clearTimeout(t); }, [loadList, search]);
  useEffect(() => { loadReport(); }, [loadReport]);
  useEffect(() => { if (tab === 'recurring') void loadRecurring(); }, [tab, loadRecurring]);

  const refreshAll = () => {
    void loadList();
    loadReport();
    if (tab === 'recurring') void loadRecurring();
  };

  const line = (k: string) => report?.statement.lines.find((l) => l.key === k);
  const auto = useMemo(() => {
    if (!report) return [];
    const L = (k: string) => line(k)?.amount ?? 0;
    return [
      { label: 'Ad spend', source: 'Meta · TikTok · Google ad accounts', amount: L('ad_spend') },
      { label: 'Tax on ad spend', source: 'Ad spend × the tax % below', amount: L('ad_tax') },
      { label: 'Delivery charges', source: `${report.counts.deliveryStatements} courier statements`, amount: L('delivery') },
      { label: 'Product cost', source: 'Inventory item costs', amount: L('cogs') },
      { label: 'Payroll', source: report.coverage.payrollApproved ? 'Team → Payroll (approved)' : 'Team → Payroll (draft)', amount: L('payroll') },
      { label: 'Payment fees', source: 'PayFast settlements', amount: L('payment_fees') },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report]);

  const adParts = line('ad_spend')?.parts ?? {};
  const platforms = Array.from(new Set(['meta', 'google', 'tiktok', ...Object.keys(adParts)]));
  const taxPreview = (p: string) => ((adParts[p] ?? 0) * (Number(rates[p]) || 0)) / 100;
  const taxDirty = settings ? platforms.some((p) => String(settings.adTax.rates[p as keyof PnlSettings['adTax']['rates']] ?? '') !== (rates[p] ?? '')) : false;

  const saveTax = async (patch?: { enabled?: boolean }) => {
    setSavingTax(true);
    try {
      const next = await savePnlSettings({
        adTax: {
          ...(patch ?? {}),
          rates: Object.fromEntries(platforms.map((p) => [p, Math.min(100, Math.max(0, Number(rates[p]) || 0))])),
        },
      });
      setSettings(next);
      toast.success('Tax on ad spend saved');
      loadReport();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    } finally {
      setSavingTax(false);
    }
  };

  const onImport = async (f: File | undefined) => {
    if (!f) return;
    try {
      const r = await importExpenses(f);
      toast.success(`${r.imported} expense${r.imported === 1 ? '' : 's'} imported${r.errors.length ? ` · ${r.errors.length} rows skipped` : ''}`);
      refreshAll();
      void loadCategories();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Import failed');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const taxCard = (
      <Card className="overflow-hidden">
        <CardHeader
          title="Tax on ad spend"
          description="Platforms bill tax on top of the spend they report. Set the % once per platform; every month is worked out from it."
          action={settings ? <Switch checked={settings.adTax.enabled} onChange={(v) => void saveTax({ enabled: v })} label="Count tax on ad spend" disabled={savingTax} /> : null}
        />
        {settings && (
          <div className="overflow-x-auto">
            <table className={cn('w-full min-w-[520px] text-sm', !settings.adTax.enabled && 'opacity-50')}>
              <thead>
                <tr className="bg-sunken text-right text-xs text-muted">
                  <th scope="col" className="px-5 py-2.5 text-left">Platform</th>
                  <th scope="col" className="px-3 py-2.5">Spend this month</th>
                  <th scope="col" className="px-3 py-2.5">Tax %</th>
                  <th scope="col" className="px-5 py-2.5">Tax</th>
                </tr>
              </thead>
              <tbody>
                {platforms.map((p) => (
                  <tr key={p} className="border-t border-line text-right">
                    <th scope="row" className="px-5 py-2 text-left font-bold">{PLATFORM_LABEL[p] ?? p}</th>
                    <td className="px-3 py-2 tabular-nums">{m(adParts[p] ?? 0)}</td>
                    <td className="px-3 py-1.5">
                      <label className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1">
                        <span className="sr-only">Tax % for {PLATFORM_LABEL[p] ?? p}</span>
                        <input
                          inputMode="decimal"
                          value={rates[p] ?? ''}
                          disabled={!settings.adTax.enabled}
                          onChange={(e) => setRates((r) => ({ ...r, [p]: e.target.value.replace(/[^\d.]/g, '') }))}
                          className="w-12 bg-transparent text-right font-bold outline-none"
                        />
                        <span className="text-muted">%</span>
                      </label>
                    </td>
                    <td className="px-5 py-2 font-bold tabular-nums text-orange-800">{m(settings.adTax.enabled ? taxPreview(p) : 0)}</td>
                  </tr>
                ))}
                <tr className="border-t border-line bg-sunken text-right font-extrabold">
                  <th scope="row" className="px-5 py-2 text-left">Total</th>
                  <td className="px-3 py-2 tabular-nums">{m(Object.values(adParts).reduce((a, b) => a + b, 0))}</td>
                  <td />
                  <td className="px-5 py-2 tabular-nums text-orange-800">{m(settings.adTax.enabled ? platforms.reduce((a, p) => a + taxPreview(p), 0) : 0)}</td>
                </tr>
              </tbody>
            </table>
            {taxDirty && settings.adTax.enabled && (
              <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
                <Button variant="secondary" onClick={() => setRates(Object.fromEntries(Object.entries(settings.adTax.rates).map(([k, v]) => [k, String(v)])))}>Discard</Button>
                <Button loading={savingTax} onClick={() => void saveTax()}>Save tax %</Button>
              </div>
            )}
          </div>
        )}
      </Card>
  );

  const perOrderCard = settings && report ? (
        <PerOrderCostsCard
          settings={settings}
          categories={categories}
          month={month}
          detail={report.perOrder ?? []}
          shippedOrders={report.counts.shippedOrders}
          money={m}
          onSaved={(next) => { setSettings(next); loadReport(); }}
        />
  ) : null;

  const modals = (
    <>
      <RecurringSheet
        open={!!editRec}
        row={editRec}
        categories={categories}
        money={m}
        onClose={() => setEditRec(null)}
        onSaved={() => { void loadRecurring(); refreshAll(); }}
      />

      <ExpenseSheet
        open={sheet.open}
        expense={sheet.expense}
        categories={categories}
        perOrder={settings?.perOrderCosts ?? []}
        money={m}
        onClose={() => setSheet({ open: false, expense: null })}
        onSaved={refreshAll}
      />

      <ConfirmDialog
        open={!!confirmDelete}
        title="Delete this expense?"
        message={confirmDelete ? `${confirmDelete.category} · ${m(confirmDelete.amount)} on ${fmtDate(`${confirmDelete.incurredOn}T12:00:00Z`)}` : ''}
        confirmLabel="Delete"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          const e = confirmDelete;
          setConfirmDelete(null);
          if (!e) return;
          deleteExpenses([e.id])
            .then(() => { toast.success('Expense deleted'); refreshAll(); })
            .catch((err) => toast.error(err instanceof ApiError ? err.userMessage : 'Could not delete'));
        }}
      />

      <Modal open={catsOpen} onClose={() => setCatsOpen(false)} title="Expense categories">
        <form
          className="mb-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newCat.trim()) return;
            createCategory(newCat.trim())
              .then(() => { setNewCat(''); void loadCategories(); })
              .catch((err) => toast.error(err instanceof ApiError ? err.userMessage : 'Could not add'));
          }}
        >
          <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New category" maxLength={80} aria-label="New category name" className="flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
          <Button type="submit">Add</Button>
        </form>
        <ul className="divide-y divide-line">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className={cn('font-semibold', c.archived_at && 'text-muted line-through')}>{c.name}</span>
              <button
                type="button"
                className="text-xs font-semibold text-brand-700 hover:underline"
                onClick={() =>
                  updateCategory(c.id, { archived: !c.archived_at })
                    .then(() => loadCategories())
                    .catch((err) => toast.error(err instanceof ApiError ? err.userMessage : 'Could not save'))
                }
              >
                {c.archived_at ? 'Restore' : 'Archive'}
              </button>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );

  if (isNew)
    return (
      <div className="nk-page nkm-pnl">
        <div className="nk-head">
          <div>
            <Link href={`/pnl${month !== thisMonth ? `?month=${month}` : ''}`} className="nk-a inline-flex min-h-[44px] items-center gap-1">
              <ArrowLeft className="h-4 w-4" /> Profit and loss
            </Link>
            <h1>Bills</h1>
          </div>
        </div>
        <div className="nkm-bar">
          <div className="nkm-step">
            <button type="button" aria-label="Previous month" className="nkm-ib" onClick={() => setMonth((x) => shiftMonth(x, -1))}>
              <ChevronLeft className="h-5 w-5" />
            </button>
            <span>{monthLabel(month)}</span>
            <button type="button" aria-label="Next month" className="nkm-ib" disabled={month >= thisMonth} onClick={() => setMonth((x) => shiftMonth(x, 1))}>
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
          <button type="button" className="nkm-btn" onClick={() => setCatsOpen(true)}>
            <Tags className="h-4 w-4" /> Categories
          </button>
        </div>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => void onImport(e.target.files?.[0])} />
        <BillsNew
          month={month}
          cur={currency}
          rows={rows}
          sum={sum}
          filtered={!!search || !!catFilter}
          search={search}
          onSearch={setSearch}
          catFilter={catFilter}
          onCat={setCatFilter}
          categories={categories}
          tab={tab}
          onTab={setTab}
          recurring={recurring}
          auto={report ? auto : null}
          onAdd={() => setSheet({ open: true, expense: null })}
          onOpen={(e) => setSheet({ open: true, expense: e })}
          onDelete={setConfirmDelete}
          onImport={() => fileRef.current?.click()}
          onToggleRec={(r, v) =>
            updateRecurring(r.id, { active: v })
              .then(() => loadRecurring())
              .catch((e) => toast.error(e instanceof ApiError ? e.userMessage : 'Could not save'))
          }
          onEditRec={setEditRec}
        />
        {taxCard}
        {perOrderCard}
        {modals}
      </div>
    );

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={`/pnl${month !== thisMonth ? `?month=${month}` : ''}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
            <ArrowLeft className="h-4 w-4" /> Profit &amp; loss
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-ink">Expenses</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-line bg-surface">
            <button type="button" aria-label="Previous month" onClick={() => setMonth((x) => shiftMonth(x, -1))} className="p-2 text-muted hover:text-ink">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[130px] text-center text-sm font-semibold">{monthLabel(month)}</span>
            <button type="button" aria-label="Next month" disabled={month >= thisMonth} onClick={() => setMonth((x) => shiftMonth(x, 1))} className="p-2 text-muted hover:text-ink disabled:opacity-30">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <Button variant="secondary" onClick={() => setCatsOpen(true)}><Tags className="h-4 w-4" /> Categories</Button>
          <Button onClick={() => setSheet({ open: true, expense: null })}><Plus className="h-4 w-4" /> Add expense</Button>
        </div>
      </div>

      <Card className="overflow-hidden">
        <CardHeader title="Filled in by CodesApp" description="Pulled from your ad accounts, courier statements, PayFast and payroll. Fix them at the source, not here." />
        {!report ? (
          <div className="px-5 pb-5"><SkeletonRows rows={5} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="bg-sunken text-xs text-muted">
                  <th scope="col" className="px-5 py-2.5 text-left">Cost</th>
                  <th scope="col" className="px-3 py-2.5 text-left">Comes from</th>
                  <th scope="col" className="px-5 py-2.5 text-right">{monthLabel(month).split(' ')[0]}</th>
                </tr>
              </thead>
              <tbody>
                {auto.map((a) => (
                  <tr key={a.label} className="border-t border-line">
                    <th scope="row" className="px-5 py-2.5 text-left font-bold">{a.label}</th>
                    <td className="px-3 py-2.5"><Badge tone="info">{a.source}</Badge></td>
                    <td className="px-5 py-2.5 text-right font-bold tabular-nums text-orange-800">{m(a.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {taxCard}

      {perOrderCard}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-4">
          <div role="tablist" aria-label="Expense views" className="inline-flex rounded-lg bg-sunken p-0.5">
            {([['all', 'Expenses you add'], ['recurring', 'Monthly (recurring)']] as [Tab, string][]).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={cn('rounded-md px-3 py-1.5 text-sm font-semibold', tab === k ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'all' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                aria-label="Search expenses"
                placeholder="Search paid to or note"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-56 rounded-lg border border-line bg-surface px-3 py-2 text-sm"
              />
              <select aria-label="Category" value={catFilter} onChange={(e) => setCatFilter(Number(e.target.value) || '')} className="rounded-lg border border-line bg-surface px-3 py-2 text-sm">
                <option value="">All categories</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => void onImport(e.target.files?.[0])} />
              <Button variant="secondary" onClick={() => fileRef.current?.click()} title="CSV columns: date, category, amount, paid to, note, paid on">
                <Upload className="h-4 w-4" /> Import CSV
              </Button>
            </div>
          )}
        </div>

        {tab === 'all' ? (
          rows === null ? (
            <div className="px-5 pb-5"><SkeletonRows rows={5} /></div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title={search || catFilter ? 'No expenses match' : `No expenses for ${monthLabel(month).split(' ')[0]} yet`}
              description={
                search || catFilter
                  ? 'Try another search or category.'
                  : `Rent, packaging, software and other running costs aren't in your profit until you add them. A monthly bill can be set to repeat.`
              }
              action={!search && !catFilter ? <Button onClick={() => setSheet({ open: true, expense: null })}><Plus className="h-4 w-4" /> Add expense</Button> : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="bg-sunken text-xs text-muted">
                    <th scope="col" className="px-5 py-2.5 text-left">Date</th>
                    <th scope="col" className="px-3 py-2.5 text-left">Category</th>
                    <th scope="col" className="px-3 py-2.5 text-left">Paid to</th>
                    <th scope="col" className="px-3 py-2.5 text-left">Status</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Amount</th>
                    <th scope="col" className="px-5 py-2.5"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => (
                    <tr key={e.id} className="cursor-pointer border-t border-line hover:bg-sunken/60" onClick={() => setSheet({ open: true, expense: e })}>
                      <td className="px-5 py-2.5">{fmtDate(`${e.incurredOn}T12:00:00Z`)}</td>
                      <td className="px-3 py-2.5 font-semibold">
                        {e.category}
                        {e.recurringId && <Repeat className="ml-1.5 inline h-3.5 w-3.5 text-muted" aria-label="Monthly" />}
                      </td>
                      <td className="px-3 py-2.5">
                        {e.vendor ?? '—'}
                        {e.note && <div className="max-w-[260px] truncate text-xs text-muted">{e.note}</div>}
                      </td>
                      <td className="px-3 py-2.5">{e.paidOn ? <Badge tone="success">Paid</Badge> : <Badge tone="warn">Unpaid</Badge>}</td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums">{m(e.amount)}</td>
                      <td className="px-5 py-2.5 text-right">
                        <button
                          type="button"
                          aria-label="Delete expense"
                          onClick={(ev) => { ev.stopPropagation(); setConfirmDelete(e); }}
                          className="rounded p-1.5 text-muted hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t border-line bg-sunken font-extrabold">
                    <td className="px-5 py-2.5" colSpan={4}>Total</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{m(sum)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          )
        ) : recurring === null ? (
          <div className="px-5 pb-5"><SkeletonRows rows={4} /></div>
        ) : recurring.length === 0 ? (
          <EmptyState
            icon={Repeat}
            title="No monthly expenses yet"
            description="Add an expense and switch on “Repeat every month” — rent, internet, software. It's added on the same day every month."
            action={<Button onClick={() => setSheet({ open: true, expense: null })}><Plus className="h-4 w-4" /> Add expense</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="bg-sunken text-xs text-muted">
                  <th scope="col" className="px-5 py-2.5 text-left">Category</th>
                  <th scope="col" className="px-3 py-2.5 text-left">Paid to</th>
                  <th scope="col" className="px-3 py-2.5 text-left">Every month on</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Amount</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Active</th>
                  <th scope="col" className="px-5 py-2.5"><span className="sr-only">Edit</span></th>
                </tr>
              </thead>
              <tbody>
                {recurring.map((r) => (
                  <tr key={r.id} className={cn('border-t border-line', !r.active && 'opacity-60')}>
                    <th scope="row" className="px-5 py-2.5 text-left font-semibold">{r.category}</th>
                    <td className="px-3 py-2.5">{r.vendor ?? '—'}</td>
                    <td className="px-3 py-2.5">
                      Day {r.dayOfMonth}
                      <div className="text-xs text-muted">from {fmtDate(`${r.startsOn}T12:00:00Z`)}{r.endsOn ? ` until ${fmtDate(`${r.endsOn}T12:00:00Z`)}` : ''}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums">{m(r.amount)}</td>
                    <td className="px-3 py-2.5 text-right">
                      <Switch
                        checked={r.active}
                        label={`${r.category} active`}
                        onChange={(v) =>
                          updateRecurring(r.id, { active: v })
                            .then(() => loadRecurring())
                            .catch((e) => toast.error(e instanceof ApiError ? e.userMessage : 'Could not save'))
                        }
                      />
                    </td>
                    <td className="px-5 py-2.5 text-right">
                      <button type="button" onClick={() => setEditRec(r)} className="rounded-md p-1.5 text-muted hover:bg-sunken hover:text-ink" aria-label={`Edit ${r.category}`}>
                        <Pencil className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {modals}
    </div>
  );
}
