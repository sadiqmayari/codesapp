'use client';

/**
 * New-design views of the item sheet tabs Pricing, Ledger and Details.
 * Presentational only: every value, request and save lives in
 * components/inventory/item-sheet.tsx, so both designs run one logic.
 */
import type { ReactNode } from 'react';
import { Download } from 'lucide-react';
import { Switch } from '@/components/ui/switch';

const cx = (...a: Array<string | false | null | undefined>) => a.filter(Boolean).join(' ');

/* ------------------------------------------------------------ shared */

/** Push state of one value in plain words. */
function pushWords(status: string | null | undefined, error: string | null | undefined, what: string) {
  if (status === 'error') return { tone: 'stop' as const, text: `The store refused the ${what}${error ? `: ${error}` : '.'}` };
  if (status === 'pending') return { tone: 'move' as const, text: `Sending the ${what} to the store now.` };
  if (status === 'ok') return { tone: 'go' as const, text: `The store shows this ${what}.` };
  if (status === 'skipped') return { tone: undefined, text: `The ${what} is not sent to this store.` };
  return { tone: undefined, text: `The ${what} has not been sent to the store yet.` };
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id?: string;
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="nkx-fr">
      <label htmlFor={id}>
        <b>{label}</b>
        {hint ? <small>{hint}</small> : null}
      </label>
      <div className="nkx-fr-v">{children}</div>
    </div>
  );
}

/* ----------------------------------------------------------- pricing */

export function PriceCardNew({
  id,
  store,
  price,
  onPrice,
  compareAt,
  onCompareAt,
  margin,
  pushStatus,
  pushError,
  dirty,
  saving,
  onSave,
}: {
  id: number;
  store: string;
  price: string;
  onPrice: (v: string) => void;
  compareAt: string;
  onCompareAt: (v: string) => void;
  margin: string | null;
  pushStatus: string | null;
  pushError: string | null;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
}) {
  const push = pushWords(pushStatus, pushError, 'price');
  return (
    <section className="nkx-pc" aria-label={`Price in ${store}`}>
      <h4>{store}</h4>
      <Field id={`np-${id}`} label="Selling price" hint={margin ? `You keep ${margin.replace(' margin', '')} after cost` : undefined}>
        <input id={`np-${id}`} inputMode="decimal" className="nkx-big-in nk-code" value={price} onChange={(e) => onPrice(e.target.value)} />
      </Field>
      <Field id={`nc-${id}`} label="Was price" hint="Shown crossed out. Leave empty for none.">
        <input id={`nc-${id}`} inputMode="decimal" className="nkx-big-in nk-code" value={compareAt} placeholder="none" onChange={(e) => onCompareAt(e.target.value)} />
      </Field>
      {dirty ? (
        <button type="button" className="nk-btn" disabled={saving} onClick={onSave}>
          {saving ? 'Saving' : `Save price for ${store}`}
        </button>
      ) : (
        <p className={cx('nkx-push', push.tone)}>{push.text}</p>
      )}
    </section>
  );
}

export interface CostHistoryLine {
  key: string;
  from: string;
  to: string;
  how: string;
  when: string;
}

export function CostCardNew({
  cost,
  onCost,
  from,
  onFrom,
  maxDay,
  previewText,
  pushLines,
  dirty,
  saving,
  onSave,
  history,
}: {
  cost: string;
  onCost: (v: string) => void;
  from: string;
  onFrom: (v: string) => void;
  maxDay: string;
  previewText: string | null;
  pushLines: Array<{ key: number; store: string; status: string | null; error: string | null }>;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  history: CostHistoryLine[];
}) {
  return (
    <section className="nkx-pc" aria-label="Cost">
      <h4>What one costs you</h4>
      <Field id="n-cost" label="Cost of one" hint="Saving also sets the cost in the store.">
        <input id="n-cost" inputMode="decimal" className="nkx-big-in nk-code" value={cost} placeholder="0" onChange={(e) => onCost(e.target.value)} />
      </Field>
      <Field id="n-cost-from" label="Counts from" hint="Empty means today. An earlier day fixes a wrong cost.">
        <input id="n-cost-from" type="date" className="nkx-big-in" value={from} max={maxDay} onChange={(e) => onFrom(e.target.value)} />
      </Field>
      {previewText ? <p className="nkx-push wait">{previewText}</p> : null}
      {dirty ? (
        <button type="button" className="nk-btn" disabled={saving} onClick={onSave}>
          {saving ? 'Saving' : 'Save cost'}
        </button>
      ) : (
        pushLines.map((l) => {
          const w = pushWords(l.status, l.error, 'cost');
          return (
            <p key={l.key} className={cx('nkx-push', w.tone)}>
              {pushLines.length > 1 ? `${l.store}: ` : ''}
              {w.text}
            </p>
          );
        })
      )}
      {history.length > 0 && (
        <ul className="nkx-ch" aria-label="Earlier costs">
          {history.map((h) => (
            <li key={h.key}>
              <span>
                <span className="nk-code">{h.from}</span> to <b className="nk-code">{h.to}</b>, {h.how}
              </span>
              <time>{h.when}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ------------------------------------------------------------ ledger */

export interface LedgerLine {
  id: number;
  day: string;
  time: string;
  delta: number;
  after: number;
  what: string;
  ref: ReactNode;
  where: string | null;
  by: string | null;
  note: string | null;
}

export const LEDGER_CHIPS: Array<{ key: string; label: string }> = [
  { key: '', label: 'All' },
  { key: 'sale', label: 'Sold' },
  { key: 'return', label: 'Came back' },
  { key: 'po_receive', label: 'Received' },
  { key: 'count', label: 'Counted' },
  { key: 'set', label: 'Set by hand' },
];

export function LedgerNew({
  lines,
  total,
  reason,
  onReason,
  canMore,
  loadingMore,
  onMore,
  onExport,
}: {
  /** null while the first page loads */
  lines: LedgerLine[] | null;
  total: number;
  reason: string;
  onReason: (r: string) => void;
  canMore: boolean;
  loadingMore: boolean;
  onMore: () => void;
  onExport: () => void;
}) {
  const days: Array<{ day: string; rows: LedgerLine[] }> = [];
  for (const l of lines ?? []) {
    const last = days[days.length - 1];
    if (last && last.day === l.day) last.rows.push(l);
    else days.push({ day: l.day, rows: [l] });
  }
  return (
    <div className="nkx-led">
      <div className="nkx-chips" role="group" aria-label="Show">
        {LEDGER_CHIPS.map((c) => (
          <button key={c.key || 'all'} type="button" aria-pressed={reason === c.key} onClick={() => onReason(c.key)}>
            {c.label}
          </button>
        ))}
      </div>
      {lines == null ? (
        <div className="nkx-led-wait" aria-busy="true">
          <span className="nk-skel" />
          <span className="nk-skel" />
          <span className="nk-skel" />
        </div>
      ) : !lines.length ? (
        <p className="nkx-led-none">
          {reason ? 'Nothing of this kind yet. Pick All to see every change.' : 'No stock changes yet. Sales, returns, receiving and counts will show here.'}
        </p>
      ) : (
        <>
          {days.map((d) => (
            <section key={d.day} className="nkx-led-day">
              <h4>{d.day}</h4>
              <ul>
                {d.rows.map((m) => (
                  <li key={m.id}>
                    <b className={cx('nk-code', m.delta < 0 ? 'out' : m.delta > 0 ? 'in' : undefined)}>
                      {m.delta > 0 ? `+${m.delta}` : m.delta < 0 ? `−${Math.abs(m.delta)}` : '0'}
                    </b>
                    <span className="nkx-led-t">
                      <span>
                        <b>{m.what}</b>
                        {m.ref ? <> {m.ref}</> : null}
                      </span>
                      <small>
                        {[m.where, m.by ? `by ${m.by}` : null, m.note].filter(Boolean).join(', ')}
                        {m.where || m.by || m.note ? '. ' : ''}
                        <span className="nk-code">{m.after}</span> left after.
                      </small>
                    </span>
                    <time>{m.time}</time>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <div className="nkx-led-foot">
            <span>
              Showing {lines.length}
              {total > lines.length ? ` of ${total}` : ''}
            </span>
            {canMore && (
              <button type="button" className="nkx-btn" disabled={loadingMore} onClick={onMore}>
                {loadingMore ? 'Loading' : 'Load more'}
              </button>
            )}
            <button type="button" className="nkx-btn" onClick={onExport}>
              <Download size={18} aria-hidden="true" /> Export
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/* ----------------------------------------------------------- details */

export interface DetailsForm {
  item_code: string;
  alias: string;
  category: string;
  shelf_location: string;
  reorder_level: string;
  reorder_qty: string;
  lead_time_days: string;
  notes: string;
  track: boolean;
  allow_backorder: boolean;
}

export function DetailsNew({
  f,
  set,
  sku,
  barcode,
  dirty,
  saving,
  onSave,
  onDiscard,
}: {
  f: DetailsForm;
  set: <K extends keyof DetailsForm>(k: K, v: DetailsForm[K]) => void;
  sku: string | null;
  barcode: string | null;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const text = (k: 'item_code' | 'alias' | 'category' | 'shelf_location', label: string, hint?: string) => (
    <Field id={`nd-${k}`} label={label} hint={hint}>
      <input id={`nd-${k}`} value={f[k]} onChange={(e) => set(k, e.target.value)} />
    </Field>
  );
  const num = (k: 'reorder_level' | 'reorder_qty' | 'lead_time_days', label: string, hint?: string) => (
    <Field id={`nd-${k}`} label={label} hint={hint}>
      <input id={`nd-${k}`} inputMode="numeric" className="nk-code nkx-num-in" value={f[k]} onChange={(e) => set(k, e.target.value.replace(/[^0-9]/g, ''))} />
    </Field>
  );
  return (
    <div className="nkx-det">
      <section className="nkx-pc" aria-label="How you find it">
        <h4>How you find it</h4>
        {text('item_code', 'Item code', 'Your own code. Typing it adds the item to an order.')}
        <Field label="Barcode" hint="Comes from the store.">
          <span className={cx('nkx-ro nk-code', !barcode && 'none')}>{barcode || 'None'}</span>
        </Field>
        <Field label="Store code (SKU)" hint="Comes from the store.">
          <span className={cx('nkx-ro nk-code', !sku && 'none')}>{sku || 'None'}</span>
        </Field>
        {text('shelf_location', 'Shelf', 'Printed on picklists and shown when packing.')}
        {text('category', 'Category')}
        {text('alias', 'Other name')}
      </section>
      <section className="nkx-pc" aria-label="Ordering again">
        <h4>Ordering again</h4>
        {num('reorder_level', 'Order again at', 'Shows as Low at or below this.')}
        {num('reorder_qty', 'Order in packs of')}
        {num('lead_time_days', 'Days to arrive', 'How long the supplier takes.')}
      </section>
      <section className="nkx-pc" aria-label="Selling">
        <h4>Selling</h4>
        <div className="nkx-fr sw">
          <span>
            <b>Keep count of stock</b>
            <small>Off for services or made to order. Never shows out of stock.</small>
          </span>
          <Switch checked={f.track} onChange={(v) => set('track', v)} label="Track stock" />
        </div>
        <div className="nkx-fr sw">
          <span>
            <b>Sell when none are left</b>
            <small>Agents and the AI can still order it at 0.</small>
          </span>
          <Switch checked={f.allow_backorder} onChange={(v) => set('allow_backorder', v)} label="Allow backorder" />
        </div>
      </section>
      <section className="nkx-pc" aria-label="Notes">
        <h4>
          <label htmlFor="nd-notes">Notes</label>
        </h4>
        <textarea id="nd-notes" className="nkx-notes" value={f.notes} onChange={(e) => set('notes', e.target.value)} />
      </section>
      <div className="nkx-sheet-foot">
        {dirty && (
          <button type="button" className="nkx-btn" disabled={saving} onClick={onDiscard}>
            Undo
          </button>
        )}
        <button type="button" className="nk-btn" disabled={!dirty || saving} onClick={onSave}>
          {saving ? 'Saving' : dirty ? 'Save details' : 'Nothing to save'}
        </button>
      </div>
    </div>
  );
}
