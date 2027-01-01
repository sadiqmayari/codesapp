'use client';

import { useEffect, useRef, useState } from 'react';
import { fulfillmentLaneCounts } from '@/lib/couriers';
import { getDashboardStores, type DashboardStoreRow } from '@/lib/dashboard';
import type { DashStore } from '@/lib/use-dashboard-store';

/** One row of /analytics/orders `storeSplit` (only what the card needs). */
export interface StoreSales {
  storeId: number;
  net?: number;
  netPrev?: number | null;
  orders: number;
}

/** undefined = still loading, null = no figure. */
export interface StoreCompareRow extends DashStore {
  net: number | null | undefined;
  netPrev: number | null | undefined;
  orders: number | null | undefined;
  toConfirm: number | null | undefined;
  toBook: number | null | undefined;
  deliveryRate: number | null | undefined;
  cod: number | null | undefined;
  adSpend: number | null | undefined;
}

/** Order counts and courier cash are re-read at most this often. */
const MIN_GAP_MS = 20_000;

/**
 * The "Your stores" card. Sales come with the page's own sales request (`split`); the
 * work counts are the Orders board's own counts per store, asked one store after the
 * other so a workspace with many stores does not hit the database all at once.
 */
export function useStoreCompare({
  enabled,
  stores,
  split,
  total,
  range,
  periodKey,
}: {
  enabled: boolean;
  stores: DashStore[];
  /** null while the sales of this period load. */
  split: StoreSales[] | null;
  total: { net: number; orders: number } | null;
  range: () => { from: string; to: string };
  periodKey: string;
}) {
  const [extra, setExtra] = useState<{ period: string; rows: DashboardStoreRow[] | null } | null>(null);
  const [lanes, setLanes] = useState<Record<number, { toConfirm: number; toBook: number } | null>>({});
  const last = useRef({ at: 0, period: '' });
  const alive = useRef(0);
  const rangeRef = useRef(range);
  rangeRef.current = range;

  // `split` is a new object on every refresh of the page, so this follows its rhythm.
  useEffect(() => {
    if (!enabled || !split || stores.length < 2) return;
    if (last.current.period === periodKey && Date.now() - last.current.at < MIN_GAP_MS) return;
    last.current = { at: Date.now(), period: periodKey };
    const run = ++alive.current;
    getDashboardStores(rangeRef.current())
      .then((rows) => run === alive.current && setExtra({ period: periodKey, rows }))
      .catch(() => run === alive.current && setExtra((p) => (p?.period === periodKey ? p : { period: periodKey, rows: null })));
    void (async () => {
      for (const s of stores) {
        const c = await fulfillmentLaneCounts({ store: s.id })
          .then((l) => ({ toConfirm: l.toBook.awaiting, toBook: l.toBook.confirmed }))
          .catch(() => null);
        if (run !== alive.current) return;
        setLanes((p) => ({ ...p, [s.id]: c ?? p[s.id] ?? null }));
      }
    })();
  }, [enabled, split, stores, periodKey]);
  useEffect(
    () => () => {
      alive.current++;
      last.current.at = 0;
    },
    [],
  );

  const side = extra?.period === periodKey ? extra : null;
  const rows: StoreCompareRow[] = stores.map((s) => {
    const sale = split?.find((x) => x.storeId === s.id);
    const x = side?.rows?.find((r) => r.storeId === s.id);
    const w = lanes[s.id];
    return {
      ...s,
      net: split ? sale?.net ?? null : undefined,
      netPrev: split ? sale?.netPrev ?? null : undefined,
      orders: split ? sale?.orders ?? null : undefined,
      toConfirm: w === undefined ? undefined : w?.toConfirm ?? null,
      toBook: w === undefined ? undefined : w?.toBook ?? null,
      deliveryRate: side ? x?.deliveryRate ?? null : undefined,
      cod: side ? x?.cod?.amount ?? null : undefined,
      adSpend: side ? x?.adSpend ?? null : undefined,
    };
  });
  // Orders with no store on them (older orders, a removed store): shown, so the card adds up.
  const rest =
    split && total
      ? {
          net: Math.round(total.net - split.reduce((a, s) => a + (s.net ?? 0), 0)),
          orders: total.orders - split.reduce((a, s) => a + s.orders, 0),
        }
      : null;
  return { rows, unlinked: rest && rest.orders > 0 ? rest : null, showAds: rows.some((r) => r.adSpend != null) };
}
