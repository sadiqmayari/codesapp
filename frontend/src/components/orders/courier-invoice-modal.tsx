'use client';

import { useDesign } from '@/lib/design';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  SlidersHorizontal,
  Upload,
  XCircle,
} from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { cn, fmtDate } from '@/lib/utils';
import {
  applyCourierInvoice,
  getCourierInvoiceProgress,
  setCourierInvoiceAdjustment,
  supportedInvoiceCouriers,
  uploadCourierInvoice,
  fetchTcsInvoice,
  COURIER_LABELS,
  type CourierInvoiceAdjustment,
  type CourierInvoiceDetail,
  type CourierInvoicePreview,
  type CourierInvoiceSummary,
  type CourierType,
} from '@/lib/couriers';

type Step = 'pick' | 'preview' | 'applying' | 'done';

/**
 * Upload a courier's own settlement statement, see exactly what reconciling it
 * would change, then apply it. Deliberately three steps — applying marks parcels
 * delivered and settles COD, so nothing happens until the numbers are on screen.
 */
export function CourierInvoiceModal({
  onClose,
  onApplied,
}: {
  onClose: () => void;
  onApplied?: () => void;
}) {
  const toast = useToast();
  const isNew = useDesign() === 'new';
  const [step, setStep] = useState<Step>('pick');
  const [couriers, setCouriers] = useState<CourierType[]>([]);
  const [courier, setCourier] = useState<CourierType | ''>('');
  const [file, setFile] = useState<File | null>(null);
  const [invoiceNo, setInvoiceNo] = useState('');
  // TCS: pull by invoice number (API) or upload its weekly .xlsx statement.
  const [tcsSource, setTcsSource] = useState<'api' | 'file'>('api');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<CourierInvoicePreview | null>(null);
  const [summary, setSummary] = useState<CourierInvoiceSummary | null>(null);
  const [adjustment, setAdjustment] = useState<CourierInvoiceAdjustment | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    supportedInvoiceCouriers()
      .then((r) => {
        setCouriers(r.couriers);
        if (r.couriers.length === 1) setCourier(r.couriers[0]);
      })
      .catch(() => setCouriers([]));
  }, []);

  const money = (v: number | null | undefined) =>
    v == null ? '—' : `${preview?.currency ?? 'PKR'} ${Math.round(v).toLocaleString()}`;

  // TCS statements come from TCS's API by invoice number — no file.
  const fromApi = courier === 'tcs' && tcsSource === 'api';

  const doUpload = async () => {
    if (!courier || (fromApi ? !invoiceNo.trim() : !file)) return;
    setBusy(true);
    try {
      const res = fromApi
        ? await fetchTcsInvoice(invoiceNo.trim())
        : await uploadCourierInvoice(courier, file as File, invoiceNo);
      setPreview(res);
      setSummary(res.summary);
      setStep('preview');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not read that statement');
    } finally {
      setBusy(false);
    }
  };

  // Poll the invoice row while the apply job drains.
  const poll = useCallback(
    async (id: number) => {
      try {
        const prog = await getCourierInvoiceProgress(id);
        setSummary((prev) =>
          prev ? { ...prev, progress: prog.progress ?? undefined } : prev,
        );
        if (prog.status === 'applied') {
          setPdfUrl(prog.pdfUrl);
          setStep('done');
          onApplied?.();
          return true;
        }
      } catch {
        /* transient — keep polling */
      }
      return false;
    },
    [onApplied],
  );

  useEffect(() => {
    if (step !== 'applying' || !preview) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      const done = await poll(preview.id);
      if (!alive || done) return;
      timer = setTimeout(tick, 3000);
    };
    tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [step, preview, poll]);

  const doApply = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      await applyCourierInvoice(preview.id);
      setStep('applying');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not apply the statement');
    } finally {
      setBusy(false);
    }
  };

  const tile = (label: string, value: string, tone?: 'green' | 'amber' | 'red') => (
    <div
      className={cn(
        'rounded-lg border px-3 py-2',
        tone === 'green'
          ? 'border-green-200 bg-green-50'
          : tone === 'amber'
            ? 'border-amber-200 bg-amber-50'
            : tone === 'red'
              ? 'border-red-200 bg-red-50'
              : 'border-gray-200 bg-gray-50',
      )}
    >
      <p className="text-xs text-gray-500">{label}</p>
      <p
        className={cn(
          'text-sm font-semibold',
          tone === 'green'
            ? 'text-green-700'
            : tone === 'amber'
              ? 'text-amber-700'
              : tone === 'red'
                ? 'text-red-700'
                : 'text-gray-800',
        )}
      >
        {value}
      </p>
    </div>
  );

  return (
    <Modal open title={isNew ? 'Add a courier statement' : 'Courier settlement statement'} onClose={onClose}>
      <div data-nkm={isNew ? 'upload' : undefined} className="contents">
      {/* ── Step 1: pick courier + file ─────────────────────────────── */}
      {step === 'pick' && (
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-gray-500">
            Upload the settlement statement your courier sent. CodesApp reads it,
            matches every parcel to your orders, and shows you exactly what will
            change before anything is applied.
          </p>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">Courier</label>
            <select
              value={courier}
              onChange={(e) => setCourier(e.target.value as CourierType)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            >
              <option value="">Select a courier…</option>
              {couriers.map((c) => (
                <option key={c} value={c}>
                  {COURIER_LABELS[c]}
                </option>
              ))}
            </select>
            {couriers.length > 0 && couriers.length < 4 && (
              <p className="mt-1 text-xs text-gray-400">
                Only couriers with a statement reader are listed — each formats its
                invoice differently. Send a sample to add another.
              </p>
            )}
          </div>

          {courier === 'tcs' && (
            <div>
              <span className="mb-1 block text-xs font-medium text-gray-700">
                How do you have this statement?
              </span>
              <div role="group" aria-label="TCS statement source" className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1">
                {([
                  ['api', 'Invoice number (TCS API)'],
                  ['file', 'Upload file (.xlsx)'],
                ] as const).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={tcsSource === k}
                    onClick={() => setTcsSource(k)}
                    className={cn(
                      'rounded-md px-2 py-1.5 text-xs font-semibold transition-colors',
                      tcsSource === k ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {tcsSource === 'file' && (
                <p className="mt-1 text-xs text-gray-400">
                  The weekly Excel statement TCS sends you. Its week is used as the statement number.
                </p>
              )}
            </div>
          )}

          {!fromApi && (
          <>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={cn(
              'flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 transition-colors',
              file
                ? 'border-green-300 bg-green-50'
                : 'border-gray-300 bg-gray-50 hover:border-gray-400 hover:bg-gray-100',
            )}
          >
            <FileSpreadsheet className={cn('h-7 w-7', file ? 'text-green-600' : 'text-gray-400')} />
            <span className="text-sm font-medium text-gray-700">
              {file ? file.name : 'Choose the statement (.xlsx or .csv)'}
            </span>
            {file && (
              <span className="text-xs text-gray-500">
                {(file.size / 1024).toFixed(0)} KB — click to change
              </span>
            )}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          </>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              {fromApi ? 'TCS invoice number' : 'Invoice / CPR number'}{' '}
              {!fromApi && <span className="font-normal text-gray-400">(optional)</span>}
            </label>
            <input
              type="text"
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              placeholder={fromApi ? 'e.g. 543777' : 'e.g. CPR-GQ01G905532'}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500"
            />
            <p className="mt-1 text-xs text-gray-400">
              {fromApi
                ? 'CodesApp pulls this payment invoice straight from TCS — no file needed.'
                : 'Only needed if the file has no number in it (e.g. a PostEx CSV export). Leave blank and the statement is de-duplicated by its contents.'}
            </p>
          </div>

          <div className="flex justify-end gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              onClick={doUpload}
              disabled={!courier || (fromApi ? !invoiceNo.trim() : !file) || busy}
              className="flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {fromApi ? 'Fetch from TCS' : 'Read statement'}
            </button>
          </div>
        </div>
      )}

      {/* ── Step 2: preview ─────────────────────────────────────────── */}
      {step === 'preview' && preview && summary && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-gray-800">
              {preview.courierName} · invoice {preview.invoiceNumber ?? '—'}
            </p>
            <p className="text-xs text-gray-500">
              {preview.reportDate ? fmtDate(preview.reportDate) : 'no statement date'}
            </p>
          </div>

          {summary.excludedOtherAccount && summary.excludedOtherAccount.lines > 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {summary.excludedOtherAccount.lines} parcel{summary.excludedOtherAccount.lines === 1 ? '' : 's'} on
              this courier invoice belong to other businesses on the same courier account (
              {preview.currency ?? 'PKR'} {Math.round(summary.excludedOtherAccount.cod).toLocaleString()} COD) and
              were left out. The totals below are yours only.
            </p>
          )}

          <div className="grid grid-cols-3 gap-2">
            {tile('COD collected', money(preview.totals.codCollected))}
            {tile('Deductions', `- ${money(preview.totals.deductions)}`, 'amber')}
            {tile('Net payable', money(preview.totals.netPayable), 'green')}
          </div>

          <AdjustmentEditor
            invoiceId={preview.id}
            baseNet={preview.totals.codCollected - preview.totals.deductions}
            currentNet={preview.totals.netPayable}
            currency={preview.currency ?? 'PKR'}
            adjustment={adjustment}
            onSaved={(res) => {
              setPreview((p) => (p ? { ...p, netPayable: res.netPayable, totals: res.totals } : p));
              setSummary(res.summary);
              setAdjustment(res.adjustment);
            }}
          />

          <div className="rounded-lg border border-gray-200">
            <p className="border-b border-gray-100 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-700">
              What applying this will do
            </p>
            <dl className="divide-y divide-gray-50 text-xs">
              {[
                ['Parcels on the statement', String(summary.totalRows), ''],
                ['Matched to your orders', `${summary.matched} of ${summary.totalRows}`, summary.unmatched ? 'amber' : 'green'],
                ['Will be marked delivered', String(summary.toPromote), summary.toPromote ? 'green' : ''],
                ['Will be settled (COD reconciled)', String(summary.toSettle), 'green'],
                ['Will be marked paid + archived in Shopify', String(summary.toSettle), 'green'],
                ...(summary.prepaidSettled
                  ? [['  of which prepaid (no COD to collect)', String(summary.prepaidSettled), '']]
                  : []),
                ...(summary.deliveredUnpaid
                  ? [['Delivered, COD not in this transfer (stays pending)', String(summary.deliveredUnpaid), 'amber']]
                  : []),
                ['Already settled', String(summary.alreadySettled), ''],
                ['COD amount discrepancies', String(summary.codMismatches), summary.codMismatches ? 'red' : ''],
                ['Not found in CodesApp', String(summary.unmatched), summary.unmatched ? 'amber' : ''],
              ].map(([k, v, tone]) => (
                <div key={k} className="flex items-center justify-between px-3 py-1.5">
                  <dt className="text-gray-600">{k}</dt>
                  <dd
                    className={cn(
                      'font-semibold',
                      tone === 'green'
                        ? 'text-green-700'
                        : tone === 'amber'
                          ? 'text-amber-700'
                          : tone === 'red'
                            ? 'text-red-700'
                            : 'text-gray-800',
                    )}
                  >
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {summary.promoteSamples.length > 0 && (
            <details className="rounded-lg border border-green-200 bg-green-50/40 px-3 py-2 text-xs">
              <summary className="cursor-pointer font-medium text-green-800">
                {summary.toPromote} order{summary.toPromote === 1 ? '' : 's'} will be marked delivered
              </summary>
              <ul className="mt-2 space-y-0.5 text-green-900">
                {summary.promoteSamples.map((p) => (
                  <li key={p.trackingNumber}>
                    {p.orderName ?? p.trackingNumber} — currently {p.ourStatus ?? 'unknown'}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {(summary.heldConflicts?.length ?? 0) > 0 && (
            <details open className="rounded-lg border border-red-200 bg-red-50/40 px-3 py-2 text-xs">
              <summary className="cursor-pointer font-medium text-red-800">
                {summary.heldConflicts!.length} held — statement says delivered, but the parcel came back to you.
                Nothing is changed for these; check with the courier.
              </summary>
              <ul className="mt-2 space-y-0.5 text-red-900">
                {summary.heldConflicts!.map((p) => (
                  <li key={p.trackingNumber}>
                    {p.orderName ?? p.trackingNumber} — {p.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {(summary.shortPaidKeptOpen ?? 0) > 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2 text-xs text-amber-900">
              {summary.shortPaidKeptOpen} short-paid order{summary.shortPaidKeptOpen === 1 ? '' : 's'} left unpaid — the
              difference stays in Courier payments → Shortfalls.
            </p>
          )}

          {(summary.deliveredUnpaidSamples?.length ?? 0) > 0 && (
            <details className="rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2 text-xs">
              <summary className="cursor-pointer font-medium text-amber-800">
                {summary.deliveredUnpaid} delivered but COD not in this transfer — marked delivered, NOT settled or
                marked paid
              </summary>
              <ul className="mt-2 space-y-0.5 text-amber-900">
                {summary.deliveredUnpaidSamples!.map((p) => (
                  <li key={p.trackingNumber}>
                    {p.orderName ?? p.trackingNumber}
                    {p.expectedCod != null ? ` — ${money(p.expectedCod)} still owed` : ' — order not found in CodesApp'}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {summary.codMismatchSamples.length > 0 && (
            <details className="rounded-lg border border-red-200 bg-red-50/40 px-3 py-2 text-xs">
              <summary className="cursor-pointer font-medium text-red-800">
                {summary.codMismatches} COD discrepanc{summary.codMismatches === 1 ? 'y' : 'ies'} — reported, not changed
              </summary>
              <ul className="mt-2 space-y-0.5 text-red-900">
                {summary.codMismatchSamples.map((m) => (
                  <li key={m.trackingNumber}>
                    {m.orderName ?? m.trackingNumber}: statement {money(m.invoiceCod)} vs expected{' '}
                    {money(m.expectedCod)}
                    {(m.advanceOvercharge ?? 0) > 0 && (
                      <span className="ml-1 font-semibold text-violet-800">
                        · advance order: courier collected the advance too (over by {money(m.advanceOvercharge ?? 0)})
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {summary.unmatched > 0 && (
            <details className="rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2 text-xs">
              <summary className="cursor-pointer font-medium text-amber-800">
                {summary.unmatched} not found in CodesApp — will be skipped
              </summary>
              <p className="mt-2 break-words text-amber-900">
                {summary.unmatchedTracking.slice(0, 40).join(', ')}
                {summary.unmatchedTracking.length > 40
                  ? ` … +${summary.unmatchedTracking.length - 40} more`
                  : ''}
              </p>
            </details>
          )}

          <div className="flex justify-end gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              onClick={doApply}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Apply &amp; settle {summary.toSettle}
            </button>
          </div>
        </div>
      )}

      {/* ── Step 3: applying ────────────────────────────────────────── */}
      {step === 'applying' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm text-gray-700">
            <Loader2 className="h-4 w-4 animate-spin text-green-600" />
            Applying the statement…
          </div>
          {(() => {
            const p = summary?.progress;
            const total = p?.total ?? summary?.paidRows ?? 0;
            const done = p?.processed ?? 0;
            const pct = total ? Math.round((done / total) * 100) : 0;
            return (
              <>
                <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                  <div
                    className="h-full rounded-full bg-green-500 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600">
                  <span className="font-mono tabular-nums">
                    {done}/{total}
                  </span>
                  <span className="text-green-700">{p?.settled ?? 0} settled</span>
                  <span>{p?.promoted ?? 0} marked delivered</span>
                  <span className="text-green-700">{p?.markedPaid ?? 0} paid in Shopify</span>
                  <span>{p?.archived ?? 0} archived</span>
                  {!!p?.failed && <span className="text-red-600">{p.failed} failed</span>}
                </div>
              </>
            );
          })()}
          <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-700">
            You can close this window — it keeps running in the background. The
            statement and its PDF will be waiting in the invoice history.
          </p>
          <div className="flex justify-end">
            <button
              onClick={onClose}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* ── Step 4: done ────────────────────────────────────────────── */}
      {step === 'done' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" />
            <div className="text-sm text-green-800">
              <p className="font-semibold">Statement applied</p>
              <p className="text-xs">
                {summary?.progress?.settled ?? 0} parcels settled
                {summary?.progress?.promoted
                  ? `, ${summary.progress.promoted} marked delivered`
                  : ''}
                {summary?.progress?.markedPaid
                  ? `, ${summary.progress.markedPaid} marked paid in Shopify`
                  : ''}
                {summary?.progress?.archived
                  ? `, ${summary.progress.archived} archived`
                  : ''}
                .
              </p>
            </div>
          </div>

          {!!summary?.progress?.failed && (
            <div className="rounded-lg border border-red-200 bg-red-50/50 px-3 py-2 text-xs text-red-700">
              <p className="flex items-center gap-1 font-medium">
                <XCircle className="h-3.5 w-3.5" /> {summary.progress.failed} line
                {summary.progress.failed === 1 ? '' : 's'} failed
              </p>
              {summary.progress.errors?.slice(0, 5).map((e, i) => (
                <p key={i} className="mt-0.5 break-words">
                  {e}
                </p>
              ))}
            </div>
          )}

          {summary && summary.unmatched > 0 && (
            <p className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {summary.unmatched} parcel{summary.unmatched === 1 ? '' : 's'} on the
              statement had no match in CodesApp and were skipped — they&apos;re listed
              in the PDF.
            </p>
          )}

          <div className="flex justify-end gap-2">
            {pdfUrl && (
              <a
                href={pdfUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 rounded-lg bg-gray-800 px-4 py-2 text-sm font-medium text-white hover:bg-gray-900"
              >
                <Download className="h-4 w-4" /> Download invoice
              </a>
            )}
            <button
              onClick={onClose}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              Done
            </button>
          </div>
        </div>
      )}
      </div>
    </Modal>
  );
}

/**
 * Force an invoice's net payable to match the courier's own portal total. The
 * courier's printed total sometimes disagrees with the sum of its statement rows
 * (a waived charge, a rounding fix, a credit the rows don't reflect). The tenant
 * types the courier's stated total; we store the signed difference as an
 * adjustment — display/print only, it never changes what applying settles.
 */
function AdjustmentEditor({
  invoiceId,
  baseNet,
  currentNet,
  currency,
  adjustment,
  onSaved,
}: {
  invoiceId: number;
  /** COD − deductions (the courier-raw net, before any adjustment). */
  baseNet: number;
  /** The current (possibly adjusted) net payable. */
  currentNet: number;
  currency: string;
  adjustment: CourierInvoiceAdjustment | null;
  onSaved: (res: CourierInvoiceDetail) => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(String(Math.round(currentNet)));
  const [label, setLabel] = useState(adjustment?.label ?? '');
  const [busy, setBusy] = useState(false);

  const money = (v: number) => `${currency} ${Math.round(v).toLocaleString()}`;
  const targetNum = Number(target.replace(/,/g, ''));
  const delta =
    Number.isFinite(targetNum) && target.trim() !== ''
      ? Math.round((targetNum - baseNet) * 100) / 100
      : 0;

  const save = async (clear = false) => {
    setBusy(true);
    try {
      const res = await setCourierInvoiceAdjustment(
        invoiceId,
        clear ? 0 : delta,
        clear ? undefined : label.trim() || 'Portal adjustment',
      );
      onSaved(res);
      toast.success(clear ? 'Adjustment cleared' : 'Net payable matched to the courier total');
      setOpen(false);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save the adjustment');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-2">
        <div className="text-xs text-gray-600">
          {adjustment ? (
            <span>
              Adjusted by{' '}
              <span className={cn('font-semibold', adjustment.amount < 0 ? 'text-amber-700' : 'text-green-700')}>
                {adjustment.amount < 0 ? '- ' : '+ '}
                {money(Math.abs(adjustment.amount))}
              </span>{' '}
              <span className="text-gray-400">({adjustment.label})</span>
            </span>
          ) : (
            <span>Statement total doesn&apos;t match the courier&apos;s portal?</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setTarget(String(Math.round(currentNet)));
            setLabel(adjustment?.label ?? '');
            setOpen(true);
          }}
          className="flex shrink-0 items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" /> {adjustment ? 'Edit adjustment' : 'Adjust total'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2.5 rounded-lg border border-indigo-200 bg-indigo-50/40 px-3 py-3">
      <p className="text-xs leading-relaxed text-gray-600">
        Enter the total your courier&apos;s portal shows. CodesApp stores the
        difference as an adjustment so the net payable matches — the parcel rows and
        what applying settles are unchanged.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex-1">
          <span className="mb-1 block text-xs font-medium text-gray-600">Courier&apos;s total ({currency})</span>
          <input
            type="text"
            inputMode="decimal"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </label>
        <label className="flex-1">
          <span className="mb-1 block text-xs font-medium text-gray-600">Note (optional)</span>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Portal adjustment"
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </label>
      </div>
      <p className="text-xs text-gray-500">
        Adjustment:{' '}
        <span className={cn('font-semibold', delta < 0 ? 'text-amber-700' : delta > 0 ? 'text-green-700' : 'text-gray-500')}>
          {delta === 0 ? 'none' : `${delta < 0 ? '- ' : '+ '}${money(Math.abs(delta))}`}
        </span>{' '}
        · base net {money(baseNet)}
      </p>
      <div className="flex items-center justify-end gap-2">
        {adjustment && (
          <button
            type="button"
            onClick={() => save(true)}
            disabled={busy}
            className="mr-auto text-xs font-medium text-gray-500 hover:text-red-600 disabled:opacity-50"
          >
            Clear adjustment
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => save(false)}
          disabled={busy}
          className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          Save
        </button>
      </div>
    </div>
  );
}
