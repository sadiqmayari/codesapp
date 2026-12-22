'use client';

/**
 * Scan returns in the NEW design. Same logic as the legacy page
 * (useReceiveScan): the same lookups, the same "not a return" refusal, the same
 * owner/admin "Receive anyway", the same saved batch and leave-page warning.
 * Only the layout differs: camera on top, answers under it, one Confirm button
 * at the thumb.
 */
import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Check, Download, Keyboard, Loader2, PackageCheck, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { COURIER_LABELS } from '@/lib/couriers';
import { zonedYMDString, cn } from '@/lib/utils';
import { ConfirmDialog } from '@/components/ui/modal';
import { forceReceiveMessage, useReceiveScan, type ScanRow } from '@/components/orders/receive/use-receive-scan';

export function ReceiveNew() {
  const {
    canForce, videoRef, rows, camState, submitting, manualInput, setManualInput, manualBusy, lastBatch, setLastBatch,
    sheetBusy, dateVal, setDateVal, returnedOn, setReturnedOn, forcingId, removeRow, addByOrder, openSheet, confirm,
    forceReceive, pendingCount, refusedCount, confirmable, resolved, resolvedIds,
  } = useReceiveScan();
  const [askForce, setAskForce] = useState<ScanRow | null>(null);

  // The frame shows what the newest scan was: fine, seen before, or wrong.
  const last = rows[0];
  const lastState = !last || last.pending
    ? undefined
    : last.notFound || last.refusedReason
      ? 'wrong'
      : last.alreadyReceived
        ? 'again'
        : 'good';
  const lastSay = !last
    ? 'Aim anywhere, barcode or QR'
    : last.pending
      ? 'Looking up…'
      : last.notFound
        ? 'Not found'
        : last.refusedReason
          ? `${last.orderName ?? last.tracking}: not a return`
          : last.alreadyReceived
            ? `${last.orderName ?? last.tracking}: already received`
            : `${last.orderName ?? last.tracking} added`;

  return (
    <div className="nko-scan">
      <div className="nko-scan-h">
        <Link href="/orders/fulfillment" className="nko-ib" title="Back to orders" aria-label="Back to orders">
          <ArrowLeft size={20} />
        </Link>
        <div className="nko-grow">
          <h1>Scan returns</h1>
          <p>
            {rows.length} scanned{resolved !== rows.length ? ` · ${resolved} matched` : ''}
          </p>
        </div>
        <Link href="/orders/returns" className="nko-btn sm" title="Browse the record of returns received">
          <RotateCcw size={16} /> History
        </Link>
      </div>

      <div className="nko-scan-g">
        <div className="nko-vf" data-state={camState === 'live' ? lastState : undefined}>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video ref={videoRef} playsInline muted />
          {camState === 'live' ? (
            <>
              <span className="nko-vf-f" aria-hidden>
                <i />
                <i />
                <i />
                <i />
              </span>
              <span className="nko-vf-l" aria-live="polite">
                {lastSay}
              </span>
            </>
          ) : (
            <div className="nko-vf-x">
              {camState === 'starting' ? (
                <>
                  <Loader2 className="animate-spin" size={26} />
                  <span>Starting camera…</span>
                </>
              ) : (
                <>
                  <AlertTriangle size={26} />
                  <span>
                    Could not open the camera. Grant camera permission and reload. A rear camera on a phone works best.
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="nko-scan-r">
          <form
            className="flex flex-none items-center gap-2 px-3 py-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              void addByOrder();
            }}
          >
            <input
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              enterKeyHint="done"
              aria-label="Order number or tracking number"
              placeholder="Order # or tracking (USB scanner works here)"
              className="nko-inp nko-grow"
            />
            <button type="submit" className="nko-btn sm ink" disabled={!manualInput.trim() || manualBusy}>
              {manualBusy ? <Loader2 size={17} className="animate-spin" /> : <Plus size={17} />}
              Add
            </button>
          </form>

          <div className="nko-scan-list">
            {rows.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 px-6 py-10 text-center">
                <PackageCheck size={30} className="nko-muted" />
                <p className="text-[16px] font-bold">Point the camera at a parcel&apos;s barcode.</p>
                <p className="text-[14px] nko-muted">Each scan is added here. Confirm when you are done.</p>
                <p className="text-[14px] nko-muted">Barcode damaged? Type the order number above.</p>
              </div>
            ) : (
              rows.map((r) => (
                <div key={r.tracking} className={cn('nko-li top', (r.notFound || r.refusedReason) && 'stop', r.alreadyReceived && !r.refusedReason && 'wait')}>
                  <span className={cn('nko-scdot', r.pending ? '' : r.notFound || r.refusedReason ? 'stop' : r.alreadyReceived ? 'wait' : 'go')}>
                    {r.pending ? (
                      <Loader2 size={18} className="animate-spin" />
                    ) : r.notFound || r.refusedReason ? (
                      <AlertTriangle size={18} />
                    ) : (
                      <Check size={20} strokeWidth={3} />
                    )}
                  </span>
                  <span className="nko-grow">
                    <span className="t flex items-center gap-2">
                      <span className="nko-cut">{r.orderName ?? (r.pending ? 'Looking up…' : 'Unknown order')}</span>
                      {r.manual ? (
                        <span className="nko-tag">
                          <Keyboard size={12} /> typed
                        </span>
                      ) : null}
                    </span>
                    <span className="s nko-cut">
                      {[r.tracking, r.courier ? COURIER_LABELS[r.courier] : null, r.customerName].filter(Boolean).join(' · ')}
                    </span>
                    {r.notFound ? (
                      <span className="s nko-c-stop">Not found. Check this label. It will be skipped on confirm.</span>
                    ) : null}
                    {r.refusedReason ? (
                      <>
                        <span className="s nko-c-stop">Not a return: {r.refusedReason} It will be skipped on confirm.</span>
                        {canForce && r.shipmentId != null ? (
                          <button
                            type="button"
                            className="nko-btn sm stop mt-2"
                            disabled={forcingId != null}
                            onClick={() => setAskForce(r)}
                          >
                            {forcingId === r.shipmentId ? <Loader2 size={16} className="animate-spin" /> : null}
                            Receive anyway
                          </button>
                        ) : null}
                      </>
                    ) : null}
                    {r.forced ? <span className="s nko-c-go">Received (forced by you).</span> : null}
                    {r.alreadyReceived && !r.refusedReason ? (
                      <span className="s nko-c-wait">Already marked received. Confirming again is harmless.</span>
                    ) : null}
                  </span>
                  <button type="button" className="nko-ib" title="Remove" aria-label={`Remove ${r.orderName ?? r.tracking}`} onClick={() => removeRow(r.tracking)}>
                    <Trash2 size={18} />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="nko-scan-foot">
            {lastBatch ? (
              <div className="nko-note go flex flex-wrap items-center gap-2">
                <span className="nko-grow font-bold">{lastBatch.count} received. Download the sheet:</span>
                <SheetBtn label="PDF" busy={sheetBusy === 'batch-pdf'} onClick={() => openSheet('pdf', { shipmentIds: lastBatch.ids }, 'batch-pdf')} />
                <SheetBtn label="CSV" busy={sheetBusy === 'batch-csv'} onClick={() => openSheet('csv', { shipmentIds: lastBatch.ids }, 'batch-csv')} />
                <button type="button" className="nko-ib" title="Dismiss" aria-label="Dismiss" onClick={() => setLastBatch(null)}>
                  <X size={18} />
                </button>
              </div>
            ) : null}

            {rows.length > 0 ? (
              <>
                <div className="nko-day">
                  <span>Returned on</span>
                  <input
                    type="date"
                    aria-label="Returned on"
                    value={returnedOn}
                    max={zonedYMDString()}
                    onChange={(e) => setReturnedOn(e.target.value)}
                  />
                  <span>
                    for all {rows.length} parcel{rows.length === 1 ? '' : 's'}
                  </span>
                </div>
                {pendingCount > 0 || refusedCount > 0 ? (
                  <p className="text-[14px] nko-muted">
                    {pendingCount > 0 && `Looking up ${pendingCount}… `}
                    {refusedCount > 0 && `${refusedCount} not a return (skipped).`}
                  </p>
                ) : null}
                <button type="button" className="nko-btn go full" onClick={confirm} disabled={submitting || pendingCount > 0}>
                  {submitting ? <Loader2 size={19} className="animate-spin" /> : <PackageCheck size={19} />}
                  Confirm return ({confirmable})
                </button>
                {resolvedIds.length > 0 ? (
                  <div className="nko-day">
                    <span>Download this scan ({resolvedIds.length}):</span>
                    <SheetBtn label="PDF" busy={sheetBusy === 'scan-pdf'} onClick={() => openSheet('pdf', { shipmentIds: resolvedIds }, 'scan-pdf')} />
                    <SheetBtn label="CSV" busy={sheetBusy === 'scan-csv'} onClick={() => openSheet('csv', { shipmentIds: resolvedIds }, 'scan-csv')} />
                  </div>
                ) : null}
              </>
            ) : null}

            <div className="nko-day">
              <span>Returns received on</span>
              <input
                type="date"
                aria-label="Returns received on"
                value={dateVal}
                max={zonedYMDString()}
                onChange={(e) => setDateVal(e.target.value)}
              />
              <SheetBtn label="PDF" busy={sheetBusy === 'date-pdf'} onClick={() => openSheet('pdf', { date: dateVal }, 'date-pdf')} />
              <SheetBtn label="CSV" busy={sheetBusy === 'date-csv'} onClick={() => openSheet('csv', { date: dateVal }, 'date-csv')} />
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={!!askForce}
        title="Receive anyway?"
        message={askForce ? forceReceiveMessage(askForce) : ''}
        confirmLabel="Receive anyway"
        danger
        onConfirm={() => {
          const r = askForce;
          setAskForce(null);
          if (r) void forceReceive(r, true);
        }}
        onCancel={() => setAskForce(null)}
      />
    </div>
  );
}

function SheetBtn({ label, busy, onClick }: { label: string; busy: boolean; onClick: () => void }) {
  return (
    <button type="button" className="nko-btn sm" onClick={onClick} disabled={busy}>
      {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
      {label}
    </button>
  );
}
