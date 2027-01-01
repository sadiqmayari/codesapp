'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/context/auth-context';
import { ApiError } from '@/lib/api';
import { setContentBrand, type ContentItem } from '@/lib/content';
import { marketingPlanApi } from '@/lib/marketing-plan';
import { useToast } from '@/components/toast';

const KEY = 'ca_content_brand';

/** Which brand a piece is for. Shows only with the marketing plan on and more than one brand. Starts on the last one used. */
export function BrandPick({ value, onChange, remember = true }: { value: number | null; onChange: (id: number | null) => void; remember?: boolean }) {
  const on = useAuth().user?.company?.modules?.marketing_plan === true;
  const [brands, setBrands] = useState<Array<{ id: number; name: string }>>([]);
  useEffect(() => {
    if (!on) return;
    let live = true;
    marketingPlanApi.brands().then((b) => {
      if (!live) return;
      setBrands(b);
      if (!remember || b.length < 2) return;
      try {
        const last = Number(localStorage.getItem(KEY));
        if (b.some((x) => x.id === last)) onChange(last);
      } catch { /* storage unavailable */ }
    }).catch(() => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  if (brands.length < 2) return null;
  return (
    <label className="block text-sm font-semibold text-ink">Brand
      <select value={value ?? ''} onChange={(e) => {
        const v = e.target.value ? Number(e.target.value) : null;
        if (remember && v) { try { localStorage.setItem(KEY, String(v)); } catch { /* storage unavailable */ } }
        onChange(v);
      }} className="mt-1 block h-11 w-full rounded-lg border border-line bg-surface px-3 text-base font-normal text-ink">
        <option value="">Not said</option>
        {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
    </label>
  );
}

/** The brand on a piece's own page: saves as soon as it is picked. */
export function ItemBrand({ item, onSaved }: { item: ContentItem; onSaved: (i: ContentItem) => void }) {
  const toast = useToast();
  return (
    <BrandPick remember={false} value={item.brand_id ?? null} onChange={(id) => {
      setContentBrand(item.id, id).then((i) => { onSaved(i); toast.success('Brand saved'); }).catch((e) => toast.error(e instanceof ApiError ? e.userMessage : 'Could not save the brand.'));
    }} />
  );
}
