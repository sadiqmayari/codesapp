'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * Sales basis for the Dashboard + Orders analytics (device-local):
 *  - `order` = orders placed in the period, minus their own cancellations and
 *    returns (best for judging ads and campaigns).
 *  - `ship`  = orders handed to a courier in the period − returns physically
 *    received in the period (matches the Profit & loss and the Returns sheet).
 */
export type SalesBasis = 'order' | 'ship';

const KEY = 'ca_sales_basis';
const EVENT = 'ca:sales-basis';

export function useSalesBasis(): [SalesBasis, (b: SalesBasis) => void] {
  const [basis, setBasis] = useState<SalesBasis>('order');
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === 'ship') setBasis('ship');
    } catch {
      /* private mode */
    }
    const on = (e: Event) => setBasis((e as CustomEvent<SalesBasis>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  const set = useCallback((b: SalesBasis) => {
    setBasis(b);
    try {
      localStorage.setItem(KEY, b);
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: b }));
  }, []);
  return [basis, set];
}

export const SALES_BASIS_HINT: Record<SalesBasis, string> = {
  order: 'Orders placed in the period, minus their own cancellations and returns.',
  ship: 'Orders handed to a courier in the period, minus returns received back in the period — same as Profit & loss.',
};

/** Small segmented switch: "By order month · By ship/return month". */
export function SalesBasisToggle({ className = '' }: { className?: string }) {
  const [basis, setBasis] = useSalesBasis();
  const opt = (b: SalesBasis, label: string) => (
    <button
      type="button"
      aria-pressed={basis === b}
      title={SALES_BASIS_HINT[b]}
      onClick={() => setBasis(b)}
      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
        basis === b ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
      }`}
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="Sales basis" className={`inline-flex items-center gap-0.5 rounded-lg bg-sunken p-0.5 ${className}`}>
      {opt('order', 'By order date')}
      {opt('ship', 'By ship / return date')}
    </div>
  );
}
