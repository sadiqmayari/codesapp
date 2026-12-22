'use client';

/**
 * Courier cash in the new design: what couriers owe, the statements, and what
 * was paid short. PRESENTATION ONLY. The data, the actions (settle, upload,
 * delete, clear, reopen) and the rights (who may delete or clear) stay in
 * components/orders/courier-payments-board.tsx, which passes them in.
 */
import { useState } from 'react';
import { Check, ChevronRight, Download, FileText, Layers, Loader2, RefreshCw, RotateCcw, Trash2, Upload } from 'lucide-react';
import { fmtDate } from '@/lib/utils';
import {
  COURIER_LABELS,
  type CourierInvoice,
  type CourierShortfall,
  type CourierType,
  type PendingPaymentsSummary,
  type ShortfallsResult,
} from '@/lib/couriers';
import { AGE, AgeBar, BANDS, Courier, Days, Paper, Rs, Tag, num, short, sym } from './parts';

/* ------------------------------------------------------------ couriers owe */
export function OwedNew({
  summary,
  busy,
  onUpload,
  onRefresh,
  onOpen,
  onStamp,
}: {
  summary: PendingPaymentsSummary | null;
  busy: boolean;
  onUpload: () => void;
  onRefresh: () => void;
  onOpen: (c: CourierType) => void;
  onStamp: () => void;
}) {
  const cur = summary?.currency ?? null;
  const t = summary?.totals;
  const rows = (summary?.couriers ?? []).slice().sort((a, b) => b.receivable - a.receivable);
  const max = Math.max(1, ...rows.map((r) => r.receivable));
  const old = t?.aging.d60plus ?? 0;
  const unstamped = summary?.unstampedCount ?? 0;
  return (
    <div className="nk-stack">
      <section className="nk-card enter nkm-top">
        <div>
          <span className="nkm-lbl">Couriers hold</span>
          <div className="nk-hero nkm-hero">
            <small>{sym(cur)}</small>
            {num(t?.receivable ?? 0)}
          </div>
          <p className="nkm-say">
            for {num(t?.receivableCount ?? 0)} delivered parcels.{' '}
            {old > 0 ? (
              <b className="nkm-stop">
                {sym(cur)} {num(old)} of it is over 60 days old.
              </b>
            ) : t?.oldestDays != null ? (
              <>The oldest is {t.oldestDays} {t.oldestDays === 1 ? 'day' : 'days'} old.</>
            ) : null}
          </p>
        </div>
        {t && t.receivable > 0 && (
          <div>
            <AgeBar aging={t.aging} h={24} cur={cur} />
            <div className="nkm-leg">
              {BANDS.map((b, i) => (
                <span key={b.key}>
                  <i className="nkm-sw" style={{ background: AGE[i] }} />
                  <em>{b.s}</em>
                  <b title={`${sym(cur)} ${num(t.aging[b.key])}`}>{short(t.aging[b.key])}</b>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="nkm-row">
        <button type="button" className="nkm-btn go full" onClick={onUpload}>
          <Upload size={20} /> Add a courier statement
        </button>
        <button type="button" className="nkm-ib" aria-label="Load again" title="Load again" onClick={onRefresh}>
          <RefreshCw size={20} />
        </button>
      </div>

      {rows.length === 0 ? (
        <Paper>
          <p className="nkm-b">Couriers owe nothing</p>
          <p className="nk-muted nk-sm">Delivered parcels show up here until the money arrives.</p>
        </Paper>
      ) : (
        <Paper title="By courier" flush>
          {rows.map((r) => {
            const c = r.currency ?? cur;
            const late = r.aging?.d60plus ?? 0;
            return (
              <div key={r.courier} className="nkm-c">
                <button type="button" onClick={() => onOpen(r.courier)} aria-label={`${COURIER_LABELS[r.courier]}: open the parcels`}>
                  <span className="nkm-row">
                    <Courier k={r.courier} />
                    <span className="nkm-grow nkm-sub">
                      {num(r.receivableCount)} parcels
                      {r.oldestDays != null && (
                        <>
                          <br />
                          oldest {r.oldestDays} {r.oldestDays === 1 ? 'day' : 'days'}
                        </>
                      )}
                    </span>
                    <Rs v={r.receivable} cur={c} size={27} />
                    <ChevronRight size={20} style={{ color: 'var(--nk-faint)', flex: 'none' }} />
                  </span>
                  <AgeBar aging={r.aging} max={max} h={18} cur={c} />
                  <span className="nkm-sub">
                    {late > 0 ? (
                      <b className="nkm-stop">
                        {sym(c)} {num(late)} is over 60 days old
                      </b>
                    ) : r.receivable > 0 ? (
                      'Nothing is over 60 days'
                    ) : (
                      'Owes nothing now'
                    )}
                  </span>
                </button>
                <div className="nkm-c-s">
                  <span>
                    {num(r.inTransitCount)} on the way, {sym(c)} {num(r.inTransitExpected)} to come
                  </span>
                  <button type="button" className="nkm-btn sm" onClick={onUpload}>
                    Check a statement
                  </button>
                </div>
              </div>
            );
          })}
        </Paper>
      )}

      {unstamped > 0 && (
        <div className="nkm-note">
          <span className="nkm-grow">
            <b>{num(unstamped)}</b> delivered parcels owe nothing and were never closed. They do not change the numbers above.
          </span>
          <button type="button" className="nkm-btn sm" disabled={busy} onClick={onStamp}>
            {busy ? 'Closing' : 'Close them all'}
          </button>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------- statements */
export interface StatementGroup {
  courier: CourierType;
  rows: CourierInvoice[];
  outstanding: number;
}

function BookTick({ on, busy, set, label }: { on: boolean; busy: boolean; set: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} title={label} className="nkm-bt" disabled={busy} onClick={() => set(!on)}>
      <i>
        <Check size={16} strokeWidth={3.4} />
      </i>
      In the books
    </button>
  );
}

export function StatementsNew({
  groups,
  cur,
  canDelete,
  pdfBusy,
  erpBusy,
  rangeOf,
  monthOf,
  onUpload,
  onView,
  onPdf,
  onDelete,
  onBooks,
  onMonth,
}: {
  groups: StatementGroup[];
  cur: string | null;
  canDelete: boolean;
  pdfBusy: number | null;
  erpBusy: number | null;
  rangeOf: (rows: CourierInvoice[]) => string;
  monthOf: (iv: CourierInvoice) => string;
  onUpload: () => void;
  onView: (id: number) => void;
  onPdf: (iv: CourierInvoice) => void;
  onDelete: (iv: CourierInvoice) => void;
  onBooks: (iv: CourierInvoice, v: boolean) => void;
  onMonth: (c: CourierType) => void;
}) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const flip = (c: string) =>
    setOpen((p) => {
      const n = new Set(p);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });
  const acts = (iv: CourierInvoice) => (
    <>
      {iv.pdfUrl && (
        <button type="button" className="nkm-ib" aria-label="Save as PDF" title="Save as PDF" disabled={pdfBusy === iv.id} onClick={() => onPdf(iv)}>
          {pdfBusy === iv.id ? <Loader2 size={19} className="animate-spin" /> : <Download size={19} />}
        </button>
      )}
      {canDelete && (
        <button type="button" className="nkm-ib stop" aria-label="Delete this statement" title="Delete this statement" onClick={() => onDelete(iv)}>
          <Trash2 size={19} />
        </button>
      )}
    </>
  );
  return (
    <div className="nk-stack">
      <button type="button" className="nkm-btn go full" onClick={onUpload}>
        <Upload size={20} /> Add a statement
      </button>
      {groups.length === 0 && (
        <Paper>
          <p className="nkm-b">No statement yet</p>
          <p className="nk-muted nk-sm">Add one when a courier pays you. CodesApp matches every parcel for you.</p>
        </Paper>
      )}
      {groups.map((g) => {
        const whole = g.rows.filter((r) => r.isRollup);
        const stmts = g.rows.filter((r) => !r.isRollup);
        const net = stmts.reduce((s, iv) => s + (iv.netPayable ?? 0), 0);
        const isOpen = open.has(g.courier);
        const shown = isOpen ? stmts : stmts.slice(0, 6);
        return (
          <section key={g.courier} className="nk-card nk-flush enter">
            <div className="nkm-gh">
              <Courier k={g.courier} big />
              <span className="nkm-grow">
                <span className="nkm-name">{COURIER_LABELS[g.courier]}</span>
                <span className="nk-muted nk-sm" style={{ display: 'block' }}>
                  {stmts.length} {stmts.length === 1 ? 'statement' : 'statements'}
                  {rangeOf(stmts) ? `, ${rangeOf(stmts)}` : ''}
                  {g.outstanding > 0 && (
                    <>
                      . Still owes {sym(cur)} {num(g.outstanding)}
                    </>
                  )}
                </span>
              </span>
              {stmts.length > 0 && <Rs v={net} cur={cur} size={26} tone="go" />}
              {stmts.length > 0 && (
                <button type="button" className="nkm-btn sm" onClick={() => onMonth(g.courier)}>
                  <Layers size={17} /> One for the month
                </button>
              )}
            </div>
            {whole.map((iv) => (
              <div key={iv.id} className="nkm-l whole">
                <button type="button" onClick={() => onView(iv.id)}>
                  <FileText size={20} style={{ color: 'var(--nf-muted)', flex: 'none' }} />
                  <span className="nkm-grow">
                    <b className="nkm-b">Whole month: {monthOf(iv) || iv.invoiceNumber}</b>
                    <small>
                      {iv.sourceInvoiceIds?.length ?? 0} in one, {num(iv.totalRows)} parcels
                    </small>
                  </span>
                  <Rs v={iv.netPayable ?? 0} cur={iv.currency ?? cur} size={22} />
                </button>
                <span className="nkm-l-a">{acts(iv)}</span>
              </div>
            ))}
            {stmts.length === 0 && whole.length === 0 && (
              <p className="nk-empty">Nothing added for this courier yet. What they owe is still open.</p>
            )}
            {shown.map((iv) => {
              const applied = iv.status === 'applied';
              const pct = iv.totalRows ? Math.round((iv.paidRows / iv.totalRows) * 100) : 0;
              return (
                <div key={iv.id} className="nkm-l">
                  <button type="button" onClick={() => onView(iv.id)}>
                    <span className="nkm-grow">
                      <b className="nkm-b">{fmtDate(iv.reportDate || iv.createdAt)}</b>
                      <small>
                        {iv.invoiceNumber ?? 'No number'} · {num(iv.paidRows)} of {num(iv.totalRows)} paid
                      </small>
                      <span className="nkm-prog" aria-hidden="true">
                        <i style={{ width: `${pct}%` }} />
                      </span>
                    </span>
                    {!applied && <Tag tone={iv.status === 'failed' ? 'stop' : 'wait'}>{iv.status === 'failed' ? 'Failed' : iv.status === 'applying' ? 'Applying' : 'Not applied'}</Tag>}
                    <Rs v={iv.netPayable ?? 0} cur={iv.currency ?? cur} size={22} />
                  </button>
                  <span className="nkm-l-a">
                    <BookTick
                      on={!!iv.erpPostedAt}
                      busy={erpBusy === iv.id}
                      set={(v) => onBooks(iv, v)}
                      label={
                        iv.erpPostedAt
                          ? `In the books${iv.erpPostedBy ? ` by ${iv.erpPostedBy}` : ''}, ${fmtDate(iv.erpPostedAt)}. Tap to take it out`
                          : 'Mark as copied into your accounts'
                      }
                    />
                    {acts(iv)}
                  </span>
                </div>
              );
            })}
            {stmts.length > 6 && (
              <button type="button" className="nkm-more" onClick={() => flip(g.courier)}>
                {isOpen ? 'Show less' : `Show ${stmts.length - 6} more`}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------- paid short */
const RES: Record<string, string> = { disputed: 'Asked the courier', recovered: 'They paid', written_off: 'Let go' };

export function ShortPaidNew({
  data,
  canManage,
  showResolved,
  onToggleResolved,
  onExport,
  onClear,
  onReopen,
}: {
  data: ShortfallsResult;
  canManage: boolean;
  showResolved: boolean;
  onToggleResolved: () => void;
  onExport: () => void;
  onClear: (i: CourierShortfall) => void;
  onReopen: (i: CourierShortfall) => void;
}) {
  const cur = data.currency ?? null;
  const by = (data.couriers ?? []).slice().sort((a, b) => b.total - a.total);
  const known = new Set(by.map((c) => c.courier));
  const groups: Array<{ courier: CourierType; count: number | null; total: number | null }> = [
    ...by,
    ...Array.from(new Set(data.items.map((i) => i.courier)))
      .filter((c) => !known.has(c))
      .map((c) => ({ courier: c, count: null, total: null })),
  ];
  return (
    <div className="nk-stack">
      <section className="nk-card enter nkm-top">
        <div>
          <span className="nkm-lbl">Missing</span>
          <div className="nk-hero nkm-hero nkm-stop">
            <small>{sym(cur)}</small>
            {num(data.totals.total)}
          </div>
          <p className="nkm-say">
            on {num(data.totals.count)} {data.totals.count === 1 ? 'parcel' : 'parcels'}. Couriers paid you less than they collected.
          </p>
        </div>
        {by.length > 0 && data.totals.total > 0 && (
          <div className="nkm-share" role="img" aria-label={by.map((x) => `${COURIER_LABELS[x.courier]} ${sym(cur)} ${num(x.total)}`).join(', ')}>
            {by.map((x) => (
              <span key={x.courier} style={{ flexGrow: Math.max(1, x.total) }}>
                <i />
                <b>{COURIER_LABELS[x.courier]}</b>
              </span>
            ))}
          </div>
        )}
      </section>

      <div className="nkm-tools nkm-between">
        {canManage ? (
          <label className="nkm-check">
            <input type="checkbox" checked={showResolved} onChange={onToggleResolved} />
            Show settled ones
          </label>
        ) : (
          <span />
        )}
        <button type="button" className="nkm-btn sm" onClick={onExport}>
          <Download size={17} /> Save the list (CSV)
        </button>
      </div>

      {groups.map((g) => {
        const rows = data.items.filter((i) => i.courier === g.courier);
        if (!rows.length) return null;
        return (
          <section key={g.courier} className="nk-card nk-flush enter">
            <div className="nkm-gh">
              <Courier k={g.courier} big />
              <span className="nkm-grow">
                <span className="nkm-name">{COURIER_LABELS[g.courier]}</span>
                {g.count != null && (
                  <span className="nk-muted nk-sm" style={{ display: 'block' }}>
                    {num(g.count)} {g.count === 1 ? 'parcel' : 'parcels'} open
                  </span>
                )}
              </span>
              {g.total != null && <Rs v={g.total} cur={cur} size={27} tone="stop" />}
            </div>
            {rows.map((i, n) => {
              const c = i.currency ?? cur;
              const got = i.expectedCod > 0 ? Math.min(100, Math.max(0, (i.paidCod / i.expectedCod) * 100)) : 0;
              return (
                <div key={`${i.invoiceId}-${i.trackingNumber ?? n}`} className={`nkm-sp ${i.resolution ? 'done' : ''}`}>
                  <span className="nkm-grow" style={{ flexBasis: 150 }}>
                    <b className="nkm-b">{i.orderName ?? 'No order number'}</b>{' '}
                    {i.resolution && <Tag>{RES[i.resolution] ?? i.resolution}</Tag>}
                    <small>
                      {i.trackingNumber ?? ''}
                      {i.trackingNumber && (i.invoiceNumber || i.statementDate) ? ' · ' : ''}
                      {i.invoiceNumber ? `Statement ${i.invoiceNumber}` : ''}
                      {i.statementDate ? `, ${fmtDate(i.statementDate)}` : ''}
                    </small>
                  </span>
                  <span className="nkm-sp-v">
                    <span className="nk-muted">paid</span> <b>{num(i.paidCod)}</b> <span className="nk-muted">of</span> <b>{num(i.expectedCod)}</b>
                    <span className="nkm-got" aria-hidden="true">
                      <i style={{ width: `${got}%` }} />
                    </span>
                    <span style={{ display: 'block', marginTop: 4 }}>
                      <span className="nk-muted">short by </span>
                      <span style={i.resolution ? { textDecoration: 'line-through' } : undefined}>
                        <Rs v={i.shortfall} cur={c} size={19} tone={i.resolution ? 'muted' : 'stop'} />
                      </span>
                    </span>
                  </span>
                  {canManage &&
                    (i.resolution ? (
                      <button type="button" className="nkm-btn sm" onClick={() => onReopen(i)}>
                        <RotateCcw size={16} /> Open again
                      </button>
                    ) : (
                      <button type="button" className="nkm-btn sm ink" onClick={() => onClear(i)}>
                        Settle
                      </button>
                    ))}
                </div>
              );
            })}
          </section>
        );
      })}
      {data.truncated && <p className="nk-muted nk-sm">These are the 500 largest. Save the list to see all of them.</p>}
    </div>
  );
}
