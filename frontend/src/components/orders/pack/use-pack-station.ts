'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { markPacked, packLookup, packStats, type PackParcel } from '@/lib/commissions';

/**
 * Pack station logic, shared by the legacy page and the new-design view
 * (components/new/orders/pack-new.tsx): scan or type a parcel, tick the items,
 * mark it packed. One place for the rules so both designs refuse the same
 * parcels with the same words.
 */
export function usePackStation() {
  const toast = useToast();
  const [code, setCode] = useState('');
  const [parcel, setParcel] = useState<PackParcel | null>(null);
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState<{ packedToday: number; packedThisMonth: number } | null>(null);
  const [recent, setRecent] = useState<{ order: string; at: string }[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    packStats().then(setStats).catch(() => undefined);
    inputRef.current?.focus();
  }, []);

  const lookup = useCallback(
    async (raw: string) => {
      const c = raw.trim();
      // clear the box BEFORE the request so a fast second scan can't merge into this one
      setCode('');
      if (!c) return;
      setBusy(true);
      try {
        const p = await packLookup(c);
        setParcel(p);
        setChecked({});
      } catch (e) {
        setParcel(null);
        toast.error(e instanceof ApiError ? e.userMessage : 'Parcel not found');
      } finally {
        setBusy(false);
        inputRef.current?.focus();
      }
    },
    [toast],
  );

  const allChecked = !!parcel && parcel.items.every((_, i) => checked[i]);
  // Parcels that must not be packed: never booked, already done, or with no
  // tracking number (the server refuses them too).
  const blockReason = !parcel
    ? null
    : ['cancelled', 'returned', 'failed', 'delivered'].includes(parcel.status)
      ? `This parcel is ${parcel.status}.`
      : parcel.status === 'address_issue'
        ? 'Address problem — this order was never booked.'
        : !parcel.tracking
          ? 'No tracking number yet — book it first.'
          : null;

  const pack = async () => {
    if (!parcel) return;
    setBusy(true);
    try {
      const r = await markPacked(parcel.shipmentId);
      setStats({ packedToday: r.packedToday, packedThisMonth: r.packedThisMonth });
      setRecent((x) => [{ order: parcel.orderName ?? parcel.tracking ?? '', at: new Date().toISOString() }, ...x].slice(0, 8));
      toast.success(`${parcel.orderName ?? 'Parcel'} packed`);
      setParcel(null);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const tickAll = () => {
    if (!parcel) return;
    setChecked(Object.fromEntries(parcel.items.map((_, i) => [i, true])));
  };

  return { code, setCode, parcel, setParcel, checked, setChecked, busy, stats, recent, inputRef, lookup, allChecked, blockReason, pack, tickAll };
}
