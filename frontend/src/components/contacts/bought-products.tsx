'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

interface Bought {
  key: string;
  title: string;
  units: number;
  orders: number;
  returnedUnits: number;
}

/** "What this person bought" chips (smart segments `customer_products`). */
export function BoughtProducts({ contactId }: { contactId: number }) {
  const [rows, setRows] = useState<Bought[] | null>(null);
  useEffect(() => {
    let live = true;
    apiFetch<Bought[]>(`/contacts/segments/bought/${contactId}`)
      .then((r) => live && setRows(r))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [contactId]);
  if (!rows?.length) return null;
  return (
    <div className="mb-3">
      <p className="mb-1.5 text-xs font-semibold text-muted">Bought</p>
      <div className="flex flex-wrap gap-1.5">
        {rows.map((r) => (
          <span
            key={r.key}
            title={`${r.units} unit${r.units === 1 ? '' : 's'} in ${r.orders} order${r.orders === 1 ? '' : 's'}${r.returnedUnits ? ` · ${r.returnedUnits} returned` : ''}`}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-sunken px-2 py-0.5 text-xs text-ink"
          >
            {r.title}
            {r.units > 1 && <span className="text-muted">×{r.units}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}
