'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useDesign } from '@/lib/design';

/**
 * Store filter of a board that loads its own data (courier payments, courier
 * performance). Starts on the link's ?store=, so the dashboard's store carries over.
 * With one store there is nothing to pick and nothing is drawn.
 */
export function useStoreFilter() {
  const [stores, setStores] = useState<Array<{ id: number; label: string }>>([]);
  const [storeId, setStoreId] = useState<number | null>(() => {
    if (typeof window === 'undefined') return null;
    const v = Number(new URLSearchParams(window.location.search).get('store'));
    return Number.isInteger(v) && v > 0 ? v : null;
  });
  useEffect(() => {
    let off = false;
    apiFetch<Array<{ id: number; label: string }>>('/shopify/stores')
      .then((r) => {
        if (off) return;
        const rows = Array.isArray(r) ? r : [];
        setStores(rows.length > 1 ? rows : []);
        // A store that is gone, or the only one: no filter.
        setStoreId((id) => (rows.length > 1 && rows.some((s) => s.id === id) ? id : null));
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, []);
  return { stores, storeId, setStoreId };
}

export function StoreFilterSelect({ stores, storeId, setStoreId }: ReturnType<typeof useStoreFilter>) {
  const isNew = useDesign() === 'new';
  if (stores.length < 2) return null;
  return (
    <select
      aria-label="Store"
      value={storeId ?? ''}
      onChange={(e) => setStoreId(Number(e.target.value) || null)}
      className={isNew ? 'nko-sel' : 'h-9 max-w-[220px] rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink'}
    >
      <option value="">All stores</option>
      {stores.map((s) => (
        <option key={s.id} value={s.id}>
          {s.label}
        </option>
      ))}
    </select>
  );
}
