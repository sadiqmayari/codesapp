'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import { useToast } from '@/components/toast';
import { zonedDayRange, zonedMonthRange } from '@/lib/utils';
import { getReturnsHistory, returnsSheetUrl, type ReturnsHistory } from '@/lib/couriers';

export type ReturnsPreset = 'month' | 'lastmonth' | 'custom';

/** Returns-received history logic, shared by the legacy view and the
 *  new-design view (components/new/orders/returns-new.tsx). */
export function useReturnsHistory() {
  const toast = useToast();
  const [preset, setPreset] = useState<ReturnsPreset>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [data, setData] = useState<ReturnsHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const range = useMemo(() => {
    if (preset === 'month') return zonedMonthRange(0);
    if (preset === 'lastmonth') return zonedMonthRange(-1);
    if (customFrom && customTo) {
      const r = zonedDayRange(customFrom, customTo);
      if (r.from && r.to) return { from: r.from, to: r.to };
    }
    return zonedMonthRange(0);
  }, [preset, customFrom, customTo]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await getReturnsHistory(range));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to load returns history');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.from, range.to]);

  useEffect(() => {
    load();
  }, [load]);

  const download = async (format: 'pdf' | 'csv', scope: { from: string; to: string }, key: string) => {
    setBusy(key);
    try {
      const { url } = await returnsSheetUrl({ format, from: scope.from, to: scope.to });
      window.open(url, '_blank', 'noreferrer');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not build the sheet');
    } finally {
      setBusy(null);
    }
  };

  const dayLabel = (iso: string) =>
    new Date(iso).toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

  return { preset, setPreset, customFrom, setCustomFrom, customTo, setCustomTo, data, loading, busy, range, download, dayLabel };
}
