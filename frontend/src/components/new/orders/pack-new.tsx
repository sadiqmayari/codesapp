'use client';

/**
 * Pack station in the NEW design. Same logic as the legacy page
 * (usePackStation): same lookups, same parcels refused with the same words,
 * same credit rules. Only the layout differs: the parcel, then every item big
 * with its shelf, and one "Packed" button at the thumb.
 */
import { useState } from 'react';
import { Check, Loader2, PackageCheck, ScanLine } from 'lucide-react';
import ScanToFind from '@/components/orders/scan-to-find';
import { CityCode, CollectBox } from '@/components/orders/board/slip-parts';
import { usePackStation } from '@/components/orders/pack/use-pack-station';
import { ConfirmDialog } from '@/components/ui/modal';
import { fmtDateTime, cn } from '@/lib/utils';

export function PackNew() {
  const { code, setCode, parcel, setParcel, checked, setChecked, busy, stats, recent, inputRef, lookup, allChecked, blockReason, pack, tickAll } =
    usePackStation();
  const [askTickAll, setAskTickAll] = useState(false);
  const done = Object.values(checked).filter(Boolean).length;
  const total = parcel?.items.length ?? 0;

  return (
    <div className="nko-page">
      <div className="nko-head">
        <div className="nko-grow">
          <h1>Pack station</h1>
          <p>Scan the courier label or type the order number.</p>
        </div>
        <div className="text-right">
          <span className="nko-hero block">{stats ? stats.packedToday.toLocaleString() : '—'}</span>
          <span className="text-[13px] nko-muted">
            packed today{stats ? ` · ${stats.packedThisMonth.toLocaleString()} this month` : ''}
          </span>
        </div>
      </div>

      <div className="nko-pack">
        <div className="flex min-w-0 flex-col gap-3">
          <form
            className="nko-card pad flex flex-col gap-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              void lookup(code);
            }}
          >
            <label htmlFor="pack-code-new" className="text-[14px] font-semibold nko-muted">
              Tracking or order number
            </label>
            <input
              id="pack-code-new"
              ref={inputRef}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
              inputMode="text"
              placeholder="Scan or type"
              className="nko-inp nko-pack-in"
            />
            <div className="flex gap-2">
              <button type="submit" className="nko-btn ink grow" disabled={busy || !code.trim()}>
                {busy ? <Loader2 size={18} className="animate-spin" /> : null}
                Find parcel
              </button>
              <ScanToFind onScan={(c) => void lookup(c)} className="nko-btn" />
            </div>
          </form>

          {parcel ? (
            <div className="nko-parcel">
              <CityCode city={parcel.city} />
              <span className="nko-grow min-w-0">
                <span className="nko-code block text-[22px] leading-tight nko-cut">{parcel.tracking ?? 'No tracking yet'}</span>
                <span className="block text-[15px] font-bold nko-cut">
                  Order {parcel.orderName} · {parcel.courier}
                </span>
                <span className="block text-[14px] nko-muted nko-cut">
                  {[parcel.customerName, parcel.city].filter(Boolean).join(' · ') || '—'}
                </span>
              </span>
              <CollectBox
                amount={parcel.cod ? `Rs ${Math.round(parcel.cod).toLocaleString()}` : 'Paid'}
                mode={parcel.cod ? 'cod' : 'paid'}
              />
            </div>
          ) : null}

          {recent.length > 0 ? (
            <div className="nko-card">
              <div className="nko-card-h">
                <h2>Just packed</h2>
              </div>
              {recent.map((r) => (
                <div key={r.at} className="nko-li">
                  <span className="nko-scdot go">
                    <Check size={18} />
                  </span>
                  <span className="t nko-grow nko-cut">{r.order}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="nko-card">
          <div className="nko-card-h">
            <h2>Items to pack</h2>
            {parcel ? (
              <span className={cn('nko-tag', allChecked ? 'go' : 'wait')}>
                {done} of {total}
              </span>
            ) : null}
          </div>

          {!parcel ? (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <ScanLine size={30} className="nko-muted" />
              <p className="text-[17px] font-bold">Scan a parcel to start</p>
              <p className="text-[14px] nko-muted">Its items show here as a checklist.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-2 px-3 pt-1">
                {parcel.packedAt ? (
                  <p className="nko-note wait">
                    Already packed by {parcel.packedBy ?? 'someone'} on {fmtDateTime(parcel.packedAt)}. Packing again moves the
                    credit to you.
                  </p>
                ) : null}
                {['cancelled', 'returned', 'failed', 'delivered'].includes(parcel.status) ? (
                  <p className="nko-note stop">This parcel is {parcel.status}. Do not pack it.</p>
                ) : null}
              </div>

              <div>
                {parcel.items.map((it, i) => (
                  <label key={i} className="nko-item relative" data-on={checked[i] ? '' : undefined}>
                    <input
                      type="checkbox"
                      checked={!!checked[i]}
                      onChange={(e) => setChecked((c) => ({ ...c, [i]: e.target.checked }))}
                    />
                    <span className="nko-ck" aria-hidden>
                      <Check size={22} strokeWidth={3} />
                    </span>
                    <span className={cn('nko-shelf', !it.shelf && 'none')} title="Shelf">
                      {it.shelf || '—'}
                    </span>
                    <span className="nko-grow min-w-0">
                      <span className={cn('t', checked[i] && 'line-through')}>{it.title}</span>
                      <span className="s">
                        {[it.variant, it.sku, it.itemCode ? `#${it.itemCode}` : null].filter(Boolean).join(' · ') || ' '}
                      </span>
                    </span>
                    <span className="q">× {it.quantity}</span>
                  </label>
                ))}
              </div>

              <div className="flex flex-col gap-2 px-3 pb-3 pt-2">
                {blockReason ? <p className="nko-note stop">Can&apos;t pack: {blockReason}</p> : null}
                {parcel.packedBy && !blockReason ? (
                  <p className="nko-note wait">Already packed by {parcel.packedBy}. Packing again keeps their credit.</p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="nko-btn" onClick={() => setParcel(null)}>
                    Skip
                  </button>
                  {!allChecked && total > 0 && !blockReason ? (
                    <button type="button" className="nko-btn" onClick={() => setAskTickAll(true)}>
                      Tick all
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="nko-btn go grow"
                    disabled={busy || !!blockReason || (!allChecked && total > 0)}
                    title={blockReason ?? undefined}
                    onClick={pack}
                  >
                    {busy ? <Loader2 size={18} className="animate-spin" /> : <PackageCheck size={18} />}
                    Packed, next
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={askTickAll}
        title="Tick all items?"
        message="Tick every item without checking each one?"
        confirmLabel="Tick all"
        onConfirm={() => {
          tickAll();
          setAskTickAll(false);
        }}
        onCancel={() => setAskTickAll(false)}
      />
    </div>
  );
}
