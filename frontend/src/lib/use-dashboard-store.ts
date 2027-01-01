'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

/**
 * Which store the dashboard shows (both designs). Kept in the URL (?store=) and on this
 * device. A store that is gone falls back to "All". Workspaces with one store get
 * `stores.length === 0`, so nothing about stores is drawn.
 */
export interface DashStore {
  id: number;
  label: string;
}
export interface DashboardStore {
  /** Filled only when the workspace has 2 or more stores. */
  stores: DashStore[];
  /** null = all stores. */
  storeId: number | null;
  /** False while a remembered store is being checked: load nothing until then. */
  ready: boolean;
  setStoreId: (id: number | null) => void;
}

const KEY = 'ca_dash_store';

const saved = (): number | null => {
  const url = Number(new URLSearchParams(window.location.search).get('store'));
  if (Number.isInteger(url) && url > 0) return url;
  try {
    const v = Number(localStorage.getItem(KEY));
    return Number.isInteger(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
};
const remember = (id: number | null) => {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('store', String(id));
  else url.searchParams.delete('store');
  window.history.replaceState(window.history.state, '', url.toString());
  try {
    if (id) localStorage.setItem(KEY, String(id));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
};

export function useDashboardStore(enabled = true): DashboardStore {
  const [stores, setStores] = useState<DashStore[]>([]);
  const [storeId, setId] = useState<number | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let off = false;
    const want = saved();
    if (!want) setReady(true); // the usual case: no waiting
    apiFetch<DashStore[]>('/shopify/stores')
      .then((r) => (Array.isArray(r) ? r : []))
      .then((rows) => {
        if (off) return;
        const many = rows.length > 1 ? rows.map((s) => ({ id: s.id, label: s.label })) : [];
        setStores(many);
        if (!want) return;
        if (many.some((s) => s.id === want)) {
          setId(want);
          remember(want);
        } else remember(null);
      })
      .catch(() => undefined)
      .finally(() => !off && setReady(true));
    return () => {
      off = true;
    };
  }, [enabled]);

  const setStoreId = useCallback((id: number | null) => {
    setId(id);
    remember(id);
  }, []);
  return { stores, storeId, ready, setStoreId };
}

/** Adds the picked store to a link whose page can filter by store. */
export const withStore = (href: string, storeId: number | null | undefined) =>
  storeId ? `${href}${href.includes('?') ? '&' : '?'}store=${storeId}` : href;
