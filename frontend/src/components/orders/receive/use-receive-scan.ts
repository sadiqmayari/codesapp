'use client';

/**
 * Scan-returns logic, shared by the legacy page and the new-design view
 * (components/new/orders/receive-new.tsx). Everything that decides what may be
 * received lives here, once: the server's "not a return" refusal, owner/admin
 * "Receive anyway", the unconfirmed batch kept in localStorage, the
 * leave-page warning, dedupe and the confirm rules.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import {
  lookupByTracking,
  lookupByOrder,
  confirmScannedReturns,
  markShipmentReceived,
  returnsSheetUrl,
  type CourierType,
} from '@/lib/couriers';
import { useAuth } from '@/context/auth-context';
import { zonedDayRange, zonedYMDString } from '@/lib/utils';

export type ScanRow = {
  tracking: string; // the AWB (scanned) or a synthetic key for a manual add
  shipmentId: number | null;
  orderName: string | null;
  courier: CourierType | null;
  customerName: string | null;
  pending: boolean;
  notFound: boolean;
  alreadyReceived: boolean;
  manual: boolean; // added by order number (damaged barcode)
  /** Server says this parcel is not a return (e.g. delivered + paid). */
  refusedReason: string | null;
  /** Owner/admin forced it through with "Receive anyway". */
  forced?: boolean;
};

const BATCH_KEY = 'ca_rto_scan_batch';


/** Short WebAudio beep — no asset needed. High = new scan, low = dup/not-found. */
function beep(freq: number, ms = 90) {
  try {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    gain.gain.value = 0.07;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => {
      osc.stop();
      void ctx.close();
    }, ms);
  } catch {
    /* audio is best-effort */
  }
}

/** What the "Receive anyway" question says (same words in both designs). */
export function forceReceiveMessage(r: ScanRow): string {
  return `Receive ${r.orderName ?? r.tracking} as a return anyway?\n\n${r.refusedReason ?? ''}\n\nThis cancels the order and blacklists the customer.`;
}

export function useReceiveScan() {
  const toast = useToast();
  const { user } = useAuth();
  const canForce = user?.role === 'owner' || user?.role === 'admin';
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const seenRef = useRef<Set<string>>(new Set());
  const [rows, setRows] = useState<ScanRow[]>([]);
  const [camState, setCamState] = useState<'starting' | 'live' | 'error'>('starting');
  const [submitting, setSubmitting] = useState(false);
  // Manual add (damaged barcode → type the order number).
  const [manualInput, setManualInput] = useState('');
  const [manualBusy, setManualBusy] = useState(false);
  // Download state: the just-confirmed batch, and the by-date picker.
  const [lastBatch, setLastBatch] = useState<{ ids: number[]; count: number } | null>(null);
  const [sheetBusy, setSheetBusy] = useState<string | null>(null);
  // Tenant-clock "today" (a UTC slice showed yesterday after midnight PKT).
  const [dateVal, setDateVal] = useState(() => zonedYMDString());
  // The day the parcels in THIS batch physically came back. Defaults to today;
  // backdate it to file the whole scan under an earlier day in Returns received.
  const [returnedOn, setReturnedOn] = useState(() => zonedYMDString());
  const [forcingId, setForcingId] = useState<number | null>(null);

  // Keep the unconfirmed batch across a reload / closed tab, and warn before
  // leaving with parcels scanned but not confirmed.
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    try {
      const raw = localStorage.getItem(BATCH_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as ScanRow[];
      if (!Array.isArray(saved) || !saved.length) return;
      const clean = saved
        .filter((r) => r && typeof r.tracking === 'string')
        .map((r) => ({ ...r, pending: false, refusedReason: r.refusedReason ?? null }));
      clean.forEach((r) => seenRef.current.add(r.tracking));
      setRows(clean);
      toast.info(`Restored ${clean.length} unconfirmed scan${clean.length === 1 ? '' : 's'}.`);
    } catch {
      /* ignore a bad saved batch */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!restoredRef.current) return;
    try {
      if (rows.length) localStorage.setItem(BATCH_KEY, JSON.stringify(rows));
      else localStorage.removeItem(BATCH_KEY);
    } catch {
      /* storage full / private mode */
    }
  }, [rows]);
  useEffect(() => {
    if (!rows.length) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [rows.length]);

  // Handle a decoded barcode: dedupe, beep, resolve the order (best-effort).
  const onDecode = useCallback((raw: string) => {
    const tracking = (raw || '').trim();
    if (!tracking) return;
    if (seenRef.current.has(tracking)) {
      beep(320, 70); // duplicate — already in the list
      return;
    }
    seenRef.current.add(tracking);
    beep(880, 90);
    setRows((prev) => [
      {
        tracking,
        shipmentId: null,
        orderName: null,
        courier: null,
        customerName: null,
        pending: true,
        notFound: false,
        alreadyReceived: false,
        manual: false,
        refusedReason: null,
      },
      ...prev,
    ]);
    // Resolve the tracking number → order (flags "not found" if it misses).
    lookupByTracking(tracking)
      .then((hit) => {
        setRows((prev) =>
          prev.map((r) =>
            r.tracking === tracking
              ? {
                  ...r,
                  pending: false,
                  notFound: !hit,
                  shipmentId: hit?.shipmentId ?? null,
                  orderName: hit?.orderName ?? null,
                  courier: hit?.courier ?? null,
                  customerName: hit?.customerName ?? null,
                  alreadyReceived: !!hit?.receivedAt,
                  refusedReason:
                    hit && hit.receivable === false && !hit.receivedAt
                      ? hit.notReturnReason ?? 'This parcel is not a return.'
                      : null,
                }
              : r,
          ),
        );
        if (!hit || (hit.receivable === false && !hit.receivedAt)) beep(320, 70);
      })
      .catch(() => {
        setRows((prev) =>
          prev.map((r) =>
            r.tracking === tracking ? { ...r, pending: false, notFound: true } : r,
          ),
        );
      });
  }, []);

  useEffect(() => {
    // Speed tuning: restrict to the symbologies that actually appear on courier
    // AWB labels (QR + the common 1D barcodes) so each frame decodes fast instead
    // of the reader trying every format; and poll aggressively (short delay
    // between attempts) for rapid, whole-frame scanning.
    const hints = new Map<DecodeHintType, unknown>();
    // Trimmed to the symbologies that actually appear on Pakistani courier AWB
    // labels (CODE_128 dominates; QR + DataMatrix on some). Fewer formats = the
    // decoder does far less work per frame, so a scan resolves faster. The
    // retail-only formats (EAN-13 / ITF / Codabar) were dropped — they never
    // appear on a courier label and were slowing every frame.
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.CODE_128,
      BarcodeFormat.QR_CODE,
      BarcodeFormat.CODE_39,
      BarcodeFormat.DATA_MATRIX,
    ]);
    // Don't spend extra CPU on the exhaustive TRY_HARDER pass — a courier label
    // held at reading distance decodes on the fast path.
    hints.set(DecodeHintType.TRY_HARDER, false);
    const reader = new BrowserMultiFormatReader(hints, {
      delayBetweenScanAttempts: 25, // rapid polling for a quick resolve
      delayBetweenScanSuccess: 250, // brief settle after a hit, then keep going
    });
    let cancelled = false;
    reader
      .decodeFromConstraints(
        {
          video: {
            facingMode: 'environment',
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        videoRef.current ?? undefined,
        (result) => {
          if (result) onDecode(result.getText());
        },
      )
      .then((controls) => {
        if (cancelled) {
          controls.stop();
          return;
        }
        controlsRef.current = controls;
        setCamState('live');
      })
      .catch(() => {
        if (!cancelled) setCamState('error');
      });
    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [onDecode]);

  const removeRow = (tracking: string) => {
    seenRef.current.delete(tracking);
    setRows((prev) => prev.filter((r) => r.tracking !== tracking));
  };

  // Manual add by order number — for parcels whose barcode/QR is too damaged to
  // scan. Resolves the order → shipment and drops it into the same list.
  const addByOrder = async () => {
    const raw = manualInput.trim();
    if (!raw || manualBusy) return;
    // A USB scanner types the AWB + Enter into this box: anything that isn't a
    // plain order number (#1234 / 1234) is treated as a tracking number.
    if (!/^#?\d{1,7}$/.test(raw)) {
      setManualInput('');
      onDecode(raw);
      return;
    }
    const digits = raw.replace(/[^0-9]/g, '');
    const key = `#${digits}`;
    if (seenRef.current.has(key)) {
      toast.info(`Order ${key} is already in the list.`);
      setManualInput('');
      return;
    }
    setManualBusy(true);
    try {
      const hit = await lookupByOrder(digits);
      if (!hit) {
        beep(320, 70);
        toast.error(`No parcel found for order ${key}.`);
        return;
      }
      // Prefer keying by the real AWB so a later scan of the same parcel dedupes.
      const rowKey = hit.tracking || key;
      if (seenRef.current.has(rowKey)) {
        toast.info(`${hit.orderName ?? key} is already in the list.`);
        return;
      }
      seenRef.current.add(rowKey);
      seenRef.current.add(key);
      beep(880, 90);
      setRows((prev) => [
        {
          tracking: rowKey,
          shipmentId: hit.shipmentId,
          orderName: hit.orderName,
          courier: hit.courier,
          customerName: hit.customerName,
          pending: false,
          notFound: false,
          alreadyReceived: !!hit.receivedAt,
          manual: true,
          refusedReason:
            hit.receivable === false && !hit.receivedAt
              ? hit.notReturnReason ?? 'This parcel is not a return.'
              : null,
        },
        ...prev,
      ]);
      setManualInput('');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not look up that order');
    } finally {
      setManualBusy(false);
    }
  };

  const openSheet = async (
    format: 'pdf' | 'csv',
    scope: { shipmentIds?: number[]; date?: string },
    busyKey: string,
  ) => {
    setSheetBusy(busyKey);
    try {
      const opts: Parameters<typeof returnsSheetUrl>[0] = { format };
      if (scope.shipmentIds) opts.shipmentIds = scope.shipmentIds;
      if (scope.date) {
        const range = zonedDayRange(scope.date, scope.date);
        opts.from = range.from;
        opts.to = range.to;
      }
      const { url } = await returnsSheetUrl(opts);
      window.open(url, '_blank', 'noreferrer');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not build the sheet');
    } finally {
      setSheetBusy(null);
    }
  };

  const confirm = async () => {
    if (!rows.length || submitting || pendingCount > 0) return;
    // Refused rows (not a return) and forced rows (already received) are left
    // out; scanned parcels confirm by their AWB, manual adds by shipment id.
    const live = rows.filter((r) => !r.refusedReason && !r.forced && !r.notFound);
    const trackingNumbers = live.filter((r) => !r.manual).map((r) => r.tracking);
    const shipmentIds = live
      .filter((r) => r.manual && r.shipmentId != null)
      .map((r) => r.shipmentId as number);
    const batchIds = rows
      .filter((r) => r.shipmentId != null && !r.refusedReason)
      .map((r) => r.shipmentId as number);
    if (!trackingNumbers.length && !shipmentIds.length) {
      if (batchIds.length) {
        setLastBatch({ ids: batchIds, count: batchIds.length });
        seenRef.current.clear();
        setRows([]);
      } else {
        toast.error('Nothing to confirm: every parcel in the list was refused or not found.');
      }
      return;
    }
    setSubmitting(true);
    try {
      const res = await confirmScannedReturns({
        trackingNumbers,
        shipmentIds,
        receivedAt: returnedOn || undefined,
      });
      const refused = res.refused ?? [];
      const notFound = res.notFound?.length ?? 0;
      toast.success(
        `${res.queued} parcel${res.queued === 1 ? '' : 's'} marked received — processing in the background.`,
      );
      if (refused.length) {
        toast.error(
          `${refused.length} not received (not a return): ${refused
            .slice(0, 5)
            .map((x) => x.orderName ?? x.tracking ?? `#${x.shipmentId}`)
            .join(', ')}${refused.length > 5 ? '…' : ''}`,
        );
      }
      if (notFound) toast.info(`${notFound} label${notFound === 1 ? '' : 's'} not found and skipped.`);
      const refusedIds = new Set(refused.map((x) => x.shipmentId));
      const keptIds = batchIds.filter((id) => !refusedIds.has(id));
      setLastBatch(keptIds.length ? { ids: keptIds, count: keptIds.length } : null);
      // Keep refused rows on screen so someone can look at them.
      const keep = rows.filter((r) => r.shipmentId != null && refusedIds.has(r.shipmentId));
      seenRef.current = new Set(keep.map((r) => r.tracking));
      setRows(keep.map((r) => ({ ...r, refusedReason: refused.find((x) => x.shipmentId === r.shipmentId)?.reason ?? r.refusedReason })));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not confirm returns');
    } finally {
      setSubmitting(false);
    }
  };

  /** `confirmed` = the caller already asked (the new design uses its own dialog). */
  const forceReceive = async (r: ScanRow, confirmed = false) => {
    if (r.shipmentId == null || forcingId != null) return;
    if (!confirmed && !window.confirm(`Receive ${r.orderName ?? r.tracking} as a return anyway?\n\n${r.refusedReason ?? ''}\n\nThis cancels the order and blacklists the customer.`)) return;
    setForcingId(r.shipmentId);
    try {
      await markShipmentReceived(r.shipmentId, returnedOn || undefined, true);
      toast.success(`${r.orderName ?? r.tracking} received.`);
      setRows((prev) =>
        prev.map((x) => (x.tracking === r.tracking ? { ...x, refusedReason: null, forced: true } : x)),
      );
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not receive this parcel');
    } finally {
      setForcingId(null);
    }
  };

  const pendingCount = rows.filter((r) => r.pending).length;
  const refusedCount = rows.filter((r) => r.refusedReason).length;
  const confirmable = rows.filter((r) => !r.refusedReason && !r.forced && !r.notFound && !r.pending).length;
  const resolved = rows.filter((r) => !r.notFound && !r.pending).length;
  const resolvedIds = rows
    .filter((r) => r.shipmentId != null)
    .map((r) => r.shipmentId as number);

  return {
    canForce, videoRef, rows, camState, submitting, manualInput, setManualInput, manualBusy, lastBatch, setLastBatch,
    sheetBusy, dateVal, setDateVal, returnedOn, setReturnedOn, forcingId, removeRow, addByOrder, openSheet, confirm,
    forceReceive, pendingCount, refusedCount, confirmable, resolved, resolvedIds,
  };
}
