'use client';

/**
 * Bills (expenses) in the new design: what is still to pay, what is paid,
 * bills that repeat every month and the costs CodesApp fills in by itself.
 * Presentation only. The page owns the data, the sheets and every action.
 */
import { Pencil, Plus, Repeat, Trash2, Upload } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { monthLabel, type Expense, type ExpenseCategory, type RecurringExpense } from '@/lib/pnl';
import { Paper, Rs, Tag, num, sym } from './parts';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayOf = (ymd: string) => ({ d: Number(ymd.slice(8, 10)), m: MON[Number(ymd.slice(5, 7)) - 1] ?? '' });

function BillRow({ e, cur, onOpen, onDelete }: { e: Expense; cur: string; onOpen: () => void; onDelete: () => void }) {
  const day = dayOf(e.incurredOn);
  return (
    <div className="nkm-bill">
      <button type="button" onClick={onOpen}>
        <span className={`nkm-day ${e.paidOn ? '' : 'wait'}`}>
          <b>{day.d}</b>
          {day.m}
        </span>
        <span className="nkm-grow">
          <b className="t">
            {e.category}
            {e.recurringId ? <Repeat className="ml-1.5 inline h-3.5 w-3.5" aria-label="Every month" /> : null}
          </b>
          <small>{[e.vendor, e.note].filter(Boolean).join(' · ') || (e.paidOn ? 'Paid' : 'Not paid yet')}</small>
        </span>
        <Rs v={e.amount} cur={cur} size={22} />
      </button>
      <button type="button" className="nkm-ib stop" aria-label={`Delete ${e.category} bill`} onClick={onDelete}>
        <Trash2 className="h-5 w-5" />
      </button>
    </div>
  );
}

export function BillsNew({
  month,
  cur,
  rows,
  sum,
  filtered,
  search,
  onSearch,
  catFilter,
  onCat,
  categories,
  tab,
  onTab,
  recurring,
  auto,
  onAdd,
  onOpen,
  onDelete,
  onImport,
  onToggleRec,
  onEditRec,
}: {
  month: string;
  cur: string;
  rows: Expense[] | null;
  sum: number;
  filtered: boolean;
  search: string;
  onSearch: (v: string) => void;
  catFilter: number | '';
  onCat: (v: number | '') => void;
  categories: ExpenseCategory[];
  tab: 'all' | 'recurring';
  onTab: (t: 'all' | 'recurring') => void;
  recurring: RecurringExpense[] | null;
  auto: Array<{ label: string; source: string; amount: number }> | null;
  onAdd: () => void;
  onOpen: (e: Expense) => void;
  onDelete: (e: Expense) => void;
  onImport: () => void;
  onToggleRec: (r: RecurringExpense, active: boolean) => void;
  onEditRec: (r: RecurringExpense) => void;
}) {
  const toPay = (rows ?? []).filter((e) => !e.paidOn);
  const paid = (rows ?? []).filter((e) => e.paidOn);
  const toPaySum = toPay.reduce((a, e) => a + e.amount, 0);
  const name = monthLabel(month).split(' ')[0];

  return (
    <>
      <Paper>
        <p className="nkm-lbl">Bills you added for {monthLabel(month)}</p>
        <p className="nk-hero nkm-hero">
          <small>{sym(cur)}</small>
          {num(sum)}
        </p>
        <p className="nkm-say">
          {rows === null
            ? 'Loading your bills.'
            : rows.length === 0
              ? filtered
                ? 'No bill matches this search.'
                : 'Rent, packaging, software and other running costs are not in your profit until you add them here.'
              : toPay.length
                ? `${toPay.length} still to pay, ${sym(cur)} ${num(toPaySum)}.`
                : 'Every bill is paid.'}
        </p>
        <button type="button" className="nkm-btn go full" style={{ marginTop: 12 }} onClick={onAdd}>
          <Plus className="h-5 w-5" /> Add a bill
        </button>
      </Paper>

      <div className="nk-seg" role="group" aria-label="Which bills" style={{ alignSelf: 'flex-start' }}>
        <button type="button" aria-pressed={tab === 'all'} onClick={() => onTab('all')} style={{ minHeight: 44 }}>
          Bills in {name}
        </button>
        <button type="button" aria-pressed={tab === 'recurring'} onClick={() => onTab('recurring')} style={{ minHeight: 44 }}>
          Every month
        </button>
      </div>

      {tab === 'all' ? (
        <>
          <div className="nkm-filters" style={{ padding: 0 }}>
            <input
              type="search"
              aria-label="Search bills"
              placeholder="Search paid to or note"
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              className="nkm-field"
            />
            <select aria-label="Category" value={catFilter} onChange={(e) => onCat(Number(e.target.value) || '')} className="nkm-field">
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button type="button" className="nkm-btn" onClick={onImport} title="CSV columns: date, category, amount, paid to, note, paid on">
              <Upload className="h-4 w-4" /> Add from a CSV file
            </button>
          </div>

          {rows === null ? (
            <div className="nk-card"><div className="nk-skel" style={{ height: 180 }} /></div>
          ) : (
            <>
              {toPay.length > 0 && (
                <Paper flush>
                  <div className="nkm-sum">
                    <h2>To pay</h2>
                    <Rs v={toPaySum} cur={cur} size={24} />
                  </div>
                  {toPay.map((e) => (
                    <BillRow key={e.id} e={e} cur={cur} onOpen={() => onOpen(e)} onDelete={() => onDelete(e)} />
                  ))}
                </Paper>
              )}
              {paid.length > 0 && (
                <Paper flush>
                  <div className="nkm-sum">
                    <h2>Paid</h2>
                    <Rs v={paid.reduce((a, e) => a + e.amount, 0)} cur={cur} size={24} />
                  </div>
                  {paid.map((e) => (
                    <BillRow key={e.id} e={e} cur={cur} onOpen={() => onOpen(e)} onDelete={() => onDelete(e)} />
                  ))}
                </Paper>
              )}
            </>
          )}
        </>
      ) : recurring === null ? (
        <div className="nk-card"><div className="nk-skel" style={{ height: 160 }} /></div>
      ) : recurring.length === 0 ? (
        <Paper>
          <p className="nkm-say">
            No bill repeats yet. Add a bill and switch on repeat every month for rent, internet or software. It is then added on the same day each month.
          </p>
        </Paper>
      ) : (
        <Paper flush>
          <div className="nkm-sum">
            <h2>Added by themselves every month</h2>
            <Rs v={recurring.filter((r) => r.active).reduce((a, r) => a + r.amount, 0)} cur={cur} size={24} />
          </div>
          {recurring.map((r) => (
            <div key={r.id} className={`nkm-bill ${r.active ? '' : 'off'}`}>
              <button type="button" onClick={() => onEditRec(r)}>
                <span className="nkm-day">
                  <b>{r.dayOfMonth}</b>
                  each month
                </span>
                <span className="nkm-grow">
                  <b className="t">{r.category}</b>
                  <small>
                    {r.vendor ?? 'No name'}
                    {r.endsOn ? ` · until ${r.endsOn}` : ''}
                  </small>
                </span>
                <Rs v={r.amount} cur={cur} size={22} />
              </button>
              <span style={{ padding: '0 8px' }}>
                <Switch checked={r.active} label={`${r.category} repeats`} onChange={(v) => onToggleRec(r, v)} />
              </span>
              <button type="button" className="nkm-ib" aria-label={`Edit ${r.category}`} onClick={() => onEditRec(r)}>
                <Pencil className="h-5 w-5" />
              </button>
            </div>
          ))}
        </Paper>
      )}

      <Paper title="You never type these" link={<Tag>Filled in by CodesApp</Tag>}>
        {!auto ? (
          <div className="nk-skel" style={{ height: 140 }} />
        ) : (
          <dl className="nkm-kv">
            {auto.map((a) => (
              <div key={a.label}>
                <dt>
                  <span style={{ color: 'var(--nf-ink)', fontWeight: 700 }}>{a.label}</span>
                  <br />
                  {a.source}
                </dt>
                <dd>{num(a.amount)}</dd>
              </div>
            ))}
          </dl>
        )}
      </Paper>
    </>
  );
}
