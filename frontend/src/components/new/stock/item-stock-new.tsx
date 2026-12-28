'use client';

/**
 * New-design views of the item sheet tabs Stock and Batches & suppliers.
 * Presentational only: state, requests and saves live in
 * components/inventory/item-sheet.tsx, so both designs run one logic.
 */
import type { ReactNode } from 'react';
import { Link2, Minus, Plus, RefreshCw, Unlink } from 'lucide-react';

const cx = (...a: Array<string | false | null | undefined>) => a.filter(Boolean).join(' ');

/* ------------------------------------------------------------- stock */

export interface PlaceRow {
  id: number;
  name: string;
  active: boolean;
  /** stock here can be changed from the sheet */
  editable: boolean;
  onShelf: number;
  held: number;
  ready: number;
  incoming: number;
}

export interface ChangeForm {
  /** which place has its form open, and in which way */
  open: { id: number; mode: 'adjust' | 'set' } | null;
  onOpen: (id: number, mode: 'adjust' | 'set') => void;
  onClose: () => void;
  delta: string;
  onDelta: (v: string) => void;
  setTo: string;
  onSetTo: (v: string) => void;
  reason: string;
  onReason: (v: string) => void;
  reasons: Array<{ value: string; label: string }>;
  note: string;
  onNote: (v: string) => void;
  /** "9 becomes 7, sent to Meher Lane", or null while nothing valid is typed */
  result: string | null;
  canSave: boolean;
  saving: boolean;
  onSave: () => void;
}

export interface ShopCard {
  id: number;
  store: string;
  /** the status select (or a badge when the product can't be changed) */
  status: ReactNode;
  storeQty: number;
  price: string | null;
  linkedBy: string | null;
  push: { tone?: 'go' | 'move' | 'stop'; text: string };
  canUnlink: boolean;
  onUnlink: () => void;
}

export function StockNew({
  parts,
  places,
  form,
  conflict,
  shops,
  poolLine,
  linkOpen,
  onToggleLink,
  linkPicker,
  onPushNow,
  onPushSku,
  waitlist,
  extra,
}: {
  /** a bundle's parts; null for a normal item */
  parts: Array<{ id: number; text: string; available: number; limiting: boolean }> | null;
  places: PlaceRow[];
  form: ChangeForm;
  conflict: boolean;
  shops: ShopCard[];
  poolLine: string;
  linkOpen: boolean;
  onToggleLink: () => void;
  linkPicker: ReactNode;
  onPushNow: () => void;
  onPushSku: (() => void) | null;
  waitlist: ReactNode;
  extra?: ReactNode;
}) {
  return (
    <div className="nkx-st">
      {conflict && (
        <p className="nkx-note wait" role="status">
          Your stores show different numbers for this item. Count it, then use Set to below. CodesApp then corrects each store.
        </p>
      )}

      {parts ? (
        <section className="nkx-pc" aria-label="Built from">
          <h4>Built from</h4>
          <ul className="nkx-parts">
            {parts.map((c) => (
              <li key={c.id} className={c.limiting ? 'lim' : undefined}>
                <span>{c.text}</span>
                <span>
                  <b className="nk-code">{c.available}</b> on the shelf{c.limiting ? ', holds the set back' : ''}
                </span>
              </li>
            ))}
          </ul>
          <p className="nkx-push">A set has no stock of its own. Selling one takes its parts out.</p>
        </section>
      ) : (
        <section className="nkx-pc" aria-label="Where it is">
          <h4>Where it is</h4>
          {places.map((p) => {
            const open = form.open && form.open.id === p.id ? form.open.mode : null;
            return (
              <div key={p.id} className={cx('nkx-place', !p.active && 'off')}>
                <div className="nkx-place-h">
                  <b>
                    {p.name}
                    {!p.active ? ' (not in use)' : ''}
                  </b>
                  {p.incoming > 0 && (
                    <small>
                      <span className="nk-code">{p.incoming}</span> on the way
                    </small>
                  )}
                </div>
                <dl className="nkx-three">
                  <div>
                    <dd className="nk-code">{p.onShelf}</dd>
                    <dt>on the shelf</dt>
                  </div>
                  <div>
                    <dd className="nk-code">{p.held}</dd>
                    <dt>held</dt>
                  </div>
                  <div className={p.ready <= 0 ? 'stop' : undefined}>
                    <dd className="nk-code">{p.ready}</dd>
                    <dt>ready</dt>
                  </div>
                </dl>
                {p.editable && (
                  <div className="nkx-place-a">
                    <button type="button" className="nkx-btn" aria-pressed={open === 'adjust'} onClick={() => (open === 'adjust' ? form.onClose() : form.onOpen(p.id, 'adjust'))}>
                      Add or remove
                    </button>
                    <button type="button" className="nkx-btn" aria-pressed={open === 'set'} onClick={() => (open === 'set' ? form.onClose() : form.onOpen(p.id, 'set'))}>
                      Set to
                    </button>
                  </div>
                )}
                {open && (
                  <div className="nkx-chg">
                    {open === 'adjust' ? (
                      <>
                        <label htmlFor={`nq-${p.id}`}>How many to add or take out</label>
                        <div className="nkx-chg-q">
                          <button type="button" className="nkx-btn" aria-label="One less" onClick={() => form.onDelta(String((Number(form.delta) || 0) - 1))}>
                            <Minus size={20} aria-hidden="true" />
                          </button>
                          <input id={`nq-${p.id}`} inputMode="numeric" className="nk-code" value={form.delta} placeholder="-2 or 5" onChange={(e) => form.onDelta(e.target.value.replace(/[^0-9-]/g, ''))} />
                          <button type="button" className="nkx-btn" aria-label="One more" onClick={() => form.onDelta(String((Number(form.delta) || 0) + 1))}>
                            <Plus size={20} aria-hidden="true" />
                          </button>
                        </div>
                        <label htmlFor={`nr-${p.id}`}>Why</label>
                        <select id={`nr-${p.id}`} value={form.reason} onChange={(e) => form.onReason(e.target.value)}>
                          {form.reasons.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                        <label htmlFor={`nn-${p.id}`}>Note, if you want</label>
                        <input id={`nn-${p.id}`} value={form.note} maxLength={500} onChange={(e) => form.onNote(e.target.value)} />
                      </>
                    ) : (
                      <>
                        <label htmlFor={`ns-${p.id}`}>How many are on the shelf now</label>
                        <input id={`ns-${p.id}`} inputMode="numeric" className="nk-code big" value={form.setTo} placeholder={String(p.onShelf)} onChange={(e) => form.onSetTo(e.target.value.replace(/[^0-9]/g, ''))} />
                      </>
                    )}
                    <p className="nkx-chg-r">{form.result ?? (open === 'adjust' ? 'Type how many to add (5) or take out (-2).' : 'Type the number you counted.')}</p>
                    <div className="nkx-chg-f">
                      <button type="button" className="nkx-btn" disabled={form.saving} onClick={form.onClose}>
                        Cancel
                      </button>
                      <button type="button" className="nk-btn" disabled={!form.canSave || form.saving} onClick={form.onSave}>
                        {form.saving ? 'Saving' : 'Save'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {waitlist}

      <section className="nkx-shops" aria-label="Stores that sell it">
        <h4>Stores that sell it</h4>
        {shops.map((s) => (
          <div key={s.id} className={cx('nkx-pc nkx-shop', s.push.tone === 'stop' && 'bad')}>
            <div className="nkx-shop-h">
              <b>{s.store}</b>
              {s.status}
            </div>
            <p className="nkx-shop-q">
              The store shows <b className="nk-code">{s.storeQty}</b>
              {s.price ? (
                <>
                  {' '}
                  at <span className="nk-code">{s.price}</span>
                </>
              ) : null}
              .{s.linkedBy ? ` Matched by ${s.linkedBy}.` : ''}
            </p>
            <p className={cx('nkx-push', s.push.tone)}>{s.push.text}</p>
            {s.canUnlink && (
              <button type="button" className="nkx-btn" onClick={s.onUnlink} aria-label={`Unlink ${s.store}`}>
                <Unlink size={18} aria-hidden="true" /> Unlink this store
              </button>
            )}
          </div>
        ))}
        <p className="nkx-pool">{poolLine}</p>
        <div className="nkx-row-acts">
          <button type="button" className="nkx-btn" aria-expanded={linkOpen} onClick={onToggleLink}>
            <Link2 size={18} aria-hidden="true" /> Link another store
          </button>
          <button type="button" className="nkx-btn" onClick={onPushNow}>
            <RefreshCw size={18} aria-hidden="true" /> Send stock to stores now
          </button>
          {onPushSku && (
            <button type="button" className="nkx-btn" onClick={onPushSku}>
              Send item code as store code
            </button>
          )}
        </div>
        {linkOpen ? linkPicker : null}
      </section>
      {extra}
    </div>
  );
}

/* ------------------------------------------------- batches, suppliers */

export interface BatchRow {
  id: number;
  date: string;
  from: string;
  cost: string;
  qtyIn: number;
  qtyLeft: number;
  useBy: string | null;
  soon: boolean;
  next: boolean;
}

export interface SupplierCard {
  id: number;
  name: string;
  price: string | null;
  moq: number | null;
  pack: number | null;
  days: number | null;
  isDefault: boolean;
}

export interface SupplierAdd {
  supplierId: string;
  price: string;
  moq: string;
  pack: string;
  lead: string;
}

export function BatchesNew({
  notCounted,
  batches,
  sumLine,
  suppliers,
  busy,
  onDefault,
  onRemove,
  onEdit,
  options,
  add,
  onAdd,
  onSaveAdd,
}: {
  notCounted: boolean;
  /** null while loading; oldest first */
  batches: BatchRow[] | null;
  sumLine: string;
  /** null while loading */
  suppliers: SupplierCard[] | null;
  busy: boolean;
  onDefault: (id: number) => void;
  onRemove: (id: number) => void;
  onEdit: (id: number) => void;
  options: Array<{ id: number; name: string }>;
  add: SupplierAdd;
  onAdd: (patch: Partial<SupplierAdd>) => void;
  onSaveAdd: () => void;
}) {
  const digits = (v: string) => v.replace(/\D/g, '');
  const editing = add.supplierId !== '' && (suppliers ?? []).some((s) => String(s.id) === add.supplierId);
  return (
    <div className="nkx-st">
      {notCounted && (
        <p className="nkx-note wait" role="status">
          Not counted yet. The stock number is not trusted and bookings do not take it out. Count it once (Counts, then Opening count) to start batches.
        </p>
      )}
      <section className="nkx-pc" aria-label="Batches">
        <h4>Batches, oldest sells first</h4>
        {batches == null ? (
          <div className="nkx-led-wait" aria-busy="true">
            <span className="nk-skel" />
            <span className="nk-skel" />
          </div>
        ) : !batches.length ? (
          <p className="nkx-push">No batches yet. They start with the opening count, purchase orders, file imports and found stock.</p>
        ) : (
          <>
            <ul className="nkx-bat">
              {batches.map((b) => (
                <li key={b.id} className={cx(b.qtyLeft <= 0 && 'used', b.next && 'next')}>
                  <b className="nk-code">{b.qtyLeft}</b>
                  <span className="nkx-bat-t">
                    <span>
                      <b>{b.date}</b>
                      {b.next ? <em>sells next</em> : null}
                      {b.qtyLeft <= 0 ? <em className="q">used up</em> : null}
                    </span>
                    <small>
                      {b.from}. <span className="nk-code">{b.qtyLeft}</span> left of <span className="nk-code">{b.qtyIn}</span>, <span className="nk-code">{b.cost}</span> each.
                    </small>
                    {b.useBy ? <small className={b.soon && b.qtyLeft > 0 ? 'stop' : undefined}>Use by {b.useBy}</small> : null}
                  </span>
                </li>
              ))}
            </ul>
            <p className="nkx-push">{sumLine}</p>
          </>
        )}
      </section>

      <section className="nkx-shops" aria-label="Suppliers">
        <h4>Suppliers</h4>
        <p className="nkx-pool">The reorder plan uses the main supplier&rsquo;s price, smallest order, pack size and days to arrive.</p>
        {suppliers == null ? (
          <div className="nkx-led-wait" aria-busy="true">
            <span className="nk-skel" />
          </div>
        ) : (
          suppliers.map((s) => (
            <div key={s.id} className="nkx-pc nkx-shop">
              <div className="nkx-shop-h">
                <b>{s.name}</b>
                {s.isDefault ? <em className="nkx-main">Main supplier</em> : null}
              </div>
              <dl className="nkx-four">
                <div>
                  <dd className="nk-code">{s.price ?? 'None'}</dd>
                  <dt>price of one</dt>
                </div>
                <div>
                  <dd className="nk-code">{s.moq ?? 'None'}</dd>
                  <dt>smallest order</dt>
                </div>
                <div>
                  <dd className="nk-code">{s.pack ?? 'None'}</dd>
                  <dt>pack of</dt>
                </div>
                <div>
                  <dd className="nk-code">{s.days ?? 'None'}</dd>
                  <dt>days to arrive</dt>
                </div>
              </dl>
              <div className="nkx-row-acts">
                <button type="button" className="nkx-btn" disabled={busy} onClick={() => onEdit(s.id)}>
                  Change
                </button>
                {!s.isDefault && (
                  <button type="button" className="nkx-btn" disabled={busy} onClick={() => onDefault(s.id)}>
                    Make main
                  </button>
                )}
                <button type="button" className="nkx-btn" disabled={busy} onClick={() => onRemove(s.id)}>
                  Remove
                </button>
              </div>
            </div>
          ))
        )}
        <div className="nkx-pc nkx-sup-add" id="nkx-sup-add">
          <h4>{editing ? 'Change this supplier' : 'Add a supplier'}</h4>
          <select aria-label="Supplier" value={add.supplierId} onChange={(e) => onAdd({ supplierId: e.target.value })}>
            <option value="">Pick a supplier</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <div className="nkx-sup-g">
            <label>
              <span>Price of one</span>
              <input inputMode="decimal" className="nk-code" value={add.price} onChange={(e) => onAdd({ price: e.target.value })} />
            </label>
            <label>
              <span>Smallest order</span>
              <input inputMode="numeric" className="nk-code" value={add.moq} onChange={(e) => onAdd({ moq: digits(e.target.value) })} />
            </label>
            <label>
              <span>Pack of</span>
              <input inputMode="numeric" className="nk-code" value={add.pack} onChange={(e) => onAdd({ pack: digits(e.target.value) })} />
            </label>
            <label>
              <span>Days to arrive</span>
              <input inputMode="numeric" className="nk-code" value={add.lead} onChange={(e) => onAdd({ lead: digits(e.target.value) })} />
            </label>
          </div>
          <button type="button" className="nk-btn" disabled={!add.supplierId || busy} onClick={onSaveAdd}>
            {busy ? 'Saving' : 'Save supplier'}
          </button>
        </div>
      </section>
    </div>
  );
}
