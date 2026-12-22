'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ScanLine,
  PackageCheck,
  Plus,
  Keyboard,
  Download,
  FileText,
  RotateCcw,
  X,
} from 'lucide-react';
import { COURIER_LABELS } from '@/lib/couriers';
import { zonedYMDString } from '@/lib/utils';
import { useDesign } from '@/lib/design';
import { useReceiveScan } from '@/components/orders/receive/use-receive-scan';
import { ReceiveNew } from '@/components/new/orders/receive-new';

export default function ReceiveScanPage() {
  return useDesign() === 'new' ? <ReceiveNew /> : <LegacyReceiveScan />;
}

function LegacyReceiveScan() {
  const {
    canForce, videoRef, rows, camState, submitting, manualInput, setManualInput, manualBusy, lastBatch, setLastBatch,
    sheetBusy, dateVal, setDateVal, returnedOn, setReturnedOn, forcingId, removeRow, addByOrder, openSheet, confirm,
    forceReceive, pendingCount, refusedCount, confirmable, resolved, resolvedIds,
  } = useReceiveScan();

  return (
    // h-full (NOT 100dvh): this renders inside the app shell's <main>, which is
    // already sized to the viewport minus the navbar. 100dvh here overflowed by
    // the navbar height and pushed the Confirm button out of alignment.
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-gray-200 px-4 py-3">
        <Link
          href="/orders/fulfillment"
          className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
          title="Back to fulfillment"
        >
          <ArrowLeft size={18} />
        </Link>
        <ScanLine size={18} className="text-green-600" />
        <h1 className="text-sm font-semibold text-gray-800">Scan returns</h1>
        <Link
          href="/orders/returns"
          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50"
          title="Browse the record of returns received"
        >
          <RotateCcw size={13} /> History
        </Link>
        <span className="text-xs text-gray-500">
          {rows.length} scanned{resolved !== rows.length ? ` · ${resolved} matched` : ''}
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Scanner — the WHOLE frame is the scan area (barcode or QR, anywhere).
            shrink-0 so the camera keeps its height and the list below it takes
            the remaining space + scrolls (keeps the Confirm button pinned). */}
        <div className="relative flex h-[42vh] shrink-0 items-center justify-center overflow-hidden bg-black md:h-auto md:w-1/2 md:shrink">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-full w-full object-cover"
          />
          {camState === 'live' && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-white">
              Aim anywhere — barcode or QR
            </div>
          )}
          {camState !== 'live' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 px-6 text-center text-white">
              {camState === 'starting' ? (
                <>
                  <Loader2 className="animate-spin" size={24} />
                  <span className="text-sm">Starting camera…</span>
                </>
              ) : (
                <>
                  <AlertTriangle size={24} className="text-amber-400" />
                  <span className="text-sm">
                    Could not open the camera. Grant camera permission and reload —
                    a rear camera on a phone works best.
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Pileup list */}
        <div className="flex min-h-0 flex-1 flex-col border-t border-gray-200 md:border-l md:border-t-0">
          {/* Manual add — for parcels whose barcode/QR is damaged and won't scan */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addByOrder();
            }}
            className="flex shrink-0 items-center gap-2 border-b border-gray-200 bg-gray-50 px-3 py-2.5"
          >
            <Keyboard size={16} className="shrink-0 text-gray-400" />
            <input
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              enterKeyHint="done"
              placeholder="Order # or tracking number (USB scanner works here)"
              className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500"
            />
            <button
              type="submit"
              disabled={!manualInput.trim() || manualBusy}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-gray-800 px-3 py-2 text-sm font-medium text-white hover:bg-gray-900 disabled:opacity-50"
            >
              {manualBusy ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Plus size={15} />
              )}
              Add
            </button>
          </form>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {rows.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 px-6 py-10 text-center text-gray-400">
                <PackageCheck size={28} />
                <p className="text-sm">
                  Point the camera at a parcel&apos;s AWB barcode. Each scan is
                  added here; confirm when you&apos;re done.
                </p>
                <p className="text-xs text-gray-400">
                  Barcode damaged? Type the order number above to add it.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-gray-100">
                {rows.map((r) => (
                  <li key={r.tracking} className="flex items-start gap-2 px-3 py-2.5 text-sm">
                    <span className="mt-0.5 shrink-0">
                      {r.pending ? (
                        <Loader2 size={16} className="animate-spin text-gray-400" />
                      ) : r.notFound || r.refusedReason ? (
                        <AlertTriangle size={16} className="text-red-500" />
                      ) : (
                        <CheckCircle2 size={16} className="text-green-600" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate font-medium text-gray-800">
                            {r.orderName ?? (r.pending ? 'Looking up…' : 'Unknown order')}
                          </span>
                          {r.manual && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-gray-200 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">
                              <Keyboard size={9} /> typed
                            </span>
                          )}
                        </span>
                        {r.courier && (
                          <span className="shrink-0 text-xs text-gray-500">
                            {COURIER_LABELS[r.courier]}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-xs text-gray-500">
                        {r.tracking}
                        {r.customerName ? ` · ${r.customerName}` : ''}
                      </div>
                      {r.notFound && (
                        <p className="mt-0.5 text-xs text-red-500">
                          Not found — verify this label. It&apos;ll be skipped on confirm.
                        </p>
                      )}
                      {r.refusedReason && (
                        <div className="mt-0.5 space-y-1">
                          <p className="text-xs text-red-600">
                            Not a return: {r.refusedReason} It&apos;ll be skipped on confirm.
                          </p>
                          {canForce && r.shipmentId != null && (
                            <button
                              onClick={() => void forceReceive(r)}
                              disabled={forcingId != null}
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-0.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              {forcingId === r.shipmentId && <Loader2 size={12} className="animate-spin" />}
                              Receive anyway
                            </button>
                          )}
                        </div>
                      )}
                      {r.forced && (
                        <p className="mt-0.5 text-xs text-green-700">Received (forced by you).</p>
                      )}
                      {r.alreadyReceived && !r.refusedReason && (
                        <p className="mt-0.5 text-xs text-amber-600">
                          Already marked received — confirming again is harmless.
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => removeRow(r.tracking)}
                      title="Remove"
                      className="mt-0.5 shrink-0 text-gray-300 hover:text-red-500"
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="shrink-0 space-y-2.5 border-t border-gray-200 p-3">
            {/* Just-confirmed batch — download its returns sheet */}
            {lastBatch && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg border border-green-200 bg-green-50 px-3 py-2">
                <CheckCircle2 size={15} className="shrink-0 text-green-600" />
                <span className="text-xs font-medium text-green-800">
                  {lastBatch.count} received — download sheet:
                </span>
                <div className="ml-auto flex gap-1.5">
                  <SheetBtn
                    label="PDF"
                    busy={sheetBusy === 'batch-pdf'}
                    onClick={() => openSheet('pdf', { shipmentIds: lastBatch.ids }, 'batch-pdf')}
                  />
                  <SheetBtn
                    label="CSV"
                    busy={sheetBusy === 'batch-csv'}
                    onClick={() => openSheet('csv', { shipmentIds: lastBatch.ids }, 'batch-csv')}
                  />
                </div>
                <button
                  onClick={() => setLastBatch(null)}
                  title="Dismiss"
                  className="shrink-0 text-green-700/60 hover:text-green-800"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Confirm + download-this-scan */}
            {rows.length > 0 && (
              <>
                {/* Batch "returned on" date — files the whole scan under this day
                    in Returns received (defaults to today; backdate if the parcels
                    came back earlier). */}
                <div className="flex flex-wrap items-center gap-2">
                  <RotateCcw size={14} className="shrink-0 text-gray-400" />
                  <span className="text-xs text-gray-500">Returned on</span>
                  <input
                    type="date"
                    value={returnedOn}
                    max={zonedYMDString()}
                    onChange={(e) => setReturnedOn(e.target.value)}
                    className="rounded-lg border border-gray-300 bg-white px-2 py-1 text-xs focus:border-green-500 focus:outline-none"
                  />
                  <span className="text-xs text-gray-400">
                    applies to all {rows.length} parcel{rows.length === 1 ? '' : 's'}
                  </span>
                </div>
                {(pendingCount > 0 || refusedCount > 0) && (
                  <p className="text-xs text-gray-500">
                    {pendingCount > 0 && `Looking up ${pendingCount}… `}
                    {refusedCount > 0 && `${refusedCount} not a return (skipped).`}
                  </p>
                )}
                <button
                  onClick={confirm}
                  disabled={submitting || pendingCount > 0}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <PackageCheck size={16} />
                  )}
                  Confirm return ({confirmable})
                </button>
                {resolvedIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-gray-500">
                      Download this scan ({resolvedIds.length}):
                    </span>
                    <SheetBtn
                      label="PDF"
                      busy={sheetBusy === 'scan-pdf'}
                      onClick={() => openSheet('pdf', { shipmentIds: resolvedIds }, 'scan-pdf')}
                    />
                    <SheetBtn
                      label="CSV"
                      busy={sheetBusy === 'scan-csv'}
                      onClick={() => openSheet('csv', { shipmentIds: resolvedIds }, 'scan-csv')}
                    />
                  </div>
                )}
              </>
            )}

            {/* Download returns received on a past day */}
            <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-2.5">
              <FileText size={14} className="shrink-0 text-gray-400" />
              <span className="text-xs text-gray-500">Returns received on</span>
              <input
                type="date"
                value={dateVal}
                max={zonedYMDString()}
                onChange={(e) => setDateVal(e.target.value)}
                className="rounded-lg border border-gray-300 bg-white px-2 py-1 text-xs focus:border-green-500 focus:outline-none"
              />
              <SheetBtn
                label="PDF"
                busy={sheetBusy === 'date-pdf'}
                onClick={() => openSheet('pdf', { date: dateVal }, 'date-pdf')}
              />
              <SheetBtn
                label="CSV"
                busy={sheetBusy === 'date-csv'}
                onClick={() => openSheet('csv', { date: dateVal }, 'date-csv')}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Small PDF/CSV download button used across the returns-sheet controls. */
function SheetBtn({
  label,
  busy,
  onClick,
}: {
  label: string;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
    >
      {busy ? (
        <Loader2 size={13} className="animate-spin" />
      ) : (
        <Download size={13} />
      )}
      {label}
    </button>
  );
}
