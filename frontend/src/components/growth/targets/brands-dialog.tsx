'use client';

import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { planApi, type PlanBrandSetup } from '@/lib/growth-plan';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { SearchInput } from '@/components/ui/search-input';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Seg } from './parts';

interface Row { uid: string; id?: number; name: string }

/** Is each store a brand, or do brands share stores? In the second case: which products belong to which brand. */
export function BrandsDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<PlanBrandSetup | null>(null);
  const [by, setBy] = useState<'store' | 'products'>('store');
  const [rows, setRows] = useState<Row[]>([]);
  /** The last row takes everything no other brand has. */
  const [owner, setOwner] = useState<Record<string, string>>({});
  const [q, setQ] = useState('');
  const [active, setActive] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setD(null);
    planApi.brands().then((r) => {
      setD(r);
      const mixed = r.brands.some((b) => b.kind !== 'store');
      setBy(mixed ? 'products' : 'store');
      const sorted = [...r.brands].sort((a, b) => Number(a.kind === 'rest') - Number(b.kind === 'rest'));
      const list = sorted.map((b) => ({ uid: String(b.id), id: b.id, name: b.name }));
      setRows(list);
      setActive(list[0]?.uid ?? '');
      setOwner(Object.fromEntries(r.products.flatMap((p) => (p.brandId != null && r.brands.some((b) => b.id === p.brandId && b.kind === 'products') ? [[p.key, String(p.brandId)]] : []))));
    }).catch(() => { toast.error('Could not load the brands.'); onClose(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const rest = rows[rows.length - 1];
  const list = useMemo(() => (d?.products ?? []).filter((p) => p.title.toLowerCase().includes(q.trim().toLowerCase())), [d, q]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of d?.products ?? []) {
      const o = owner[p.key] ?? rest?.uid;
      if (o) c[o] = (c[o] ?? 0) + 1;
    }
    return c;
  }, [d, owner, rest]);

  const save = async () => {
    if (!d) return;
    setSaving(true);
    try {
      await planApi.saveBrands(by === 'store'
        ? d.stores.map((s) => {
            const was = d.brands.find((b) => b.kind === 'store' && b.storeId === s.id);
            return { id: was?.id, name: was?.name ?? s.name, kind: 'store' as const, storeId: s.id };
          })
        : rows.map((r) => ({ id: r.id, name: r.name, kind: r.uid === rest?.uid ? 'rest' as const : 'products' as const, productKeys: Object.entries(owner).filter(([, o]) => o === r.uid).map(([k]) => k) })));
      toast.success('Brands saved');
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save the brands.');
    } finally {
      setSaving(false);
    }
  };
  const add = () => {
    const uid = `new-${Date.now()}`;
    setRows((r) => [{ uid, name: '' }, ...r]);
    setActive(uid);
  };
  const all = list.length > 0 && list.every((p) => owner[p.key] === active);

  return (
    <Modal open={open} onClose={onClose} size="lg" title="Brands" footer={<Button loading={saving} disabled={!d} onClick={() => void save()}>Save brands</Button>}>
      {!d ? <SkeletonRows rows={6} /> : (
        <div className="space-y-4">
          <Seg label="Targets per" value={by} options={[['store', 'Each store is a brand'], ['products', 'Brands share stores']]} onChange={(v) => {
            setBy(v);
            if (v === 'products' && rows.length < 2) add();
          }} />
          {by === 'store' ? (
            <p className="text-sm text-muted">{d.stores.map((s) => s.name).join(', ')}. Everything sold in a store counts for that store.</p>
          ) : (
            <>
              <ul className="space-y-2">
                {rows.map((r) => (
                  <li key={r.uid} className={cn('flex items-center gap-2 rounded-lg border p-2', active === r.uid ? 'border-ink' : 'border-line')}>
                    <input aria-label="Brand name" value={r.name} placeholder="Brand name" onFocus={() => setActive(r.uid)} onChange={(e) => setRows((x) => x.map((y) => (y.uid === r.uid ? { ...y, name: e.target.value } : y)))}
                      className="min-w-0 flex-1 rounded-md bg-transparent px-2 py-1.5 text-base font-semibold text-ink outline-none" />
                    <span className="shrink-0 text-xs text-muted">{counts[r.uid] ?? 0} products{r.uid === rest?.uid && ', takes the rest'}</span>
                    {rows.length > 2 && r.uid !== rest?.uid && (
                      <button type="button" aria-label={`Remove ${r.name}`} onClick={() => { setRows((x) => x.filter((y) => y.uid !== r.uid)); setOwner((o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== r.uid))); }} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-sunken"><Trash2 size={15} /></button>
                    )}
                  </li>
                ))}
              </ul>
              <Button size="sm" variant="secondary" onClick={add}><Plus size={14} /> Add brand</Button>
              {active === rest?.uid ? (
                <p className="text-sm text-muted">{rest?.name || 'This brand'} takes every product that no other brand has, new products included.</p>
              ) : (
                <div>
                  <p className="text-sm font-semibold text-ink">Tick the products of {rows.find((r) => r.uid === active)?.name || 'this brand'}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <SearchInput value={q} onChange={setQ} placeholder="Search products" className="flex-1" />
                    <Button size="sm" variant="secondary" disabled={!list.length} onClick={() => setOwner((o) => { const n = { ...o }; for (const p of list) { if (all) delete n[p.key]; else n[p.key] = active; } return n; })}>{all ? 'Untick' : 'Tick'} {list.length}</Button>
                  </div>
                  <ul className="mt-2 max-h-[38vh] divide-y divide-line overflow-y-auto rounded-lg border border-line">
                    {list.map((p) => {
                      const o = owner[p.key];
                      const other = o && o !== active ? rows.find((r) => r.uid === o)?.name : null;
                      return (
                        <li key={p.key}>
                          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 px-3 py-1.5 hover:bg-sunken">
                            <input type="checkbox" checked={o === active} onChange={(e) => setOwner((x) => { const n = { ...x }; if (e.target.checked) n[p.key] = active; else delete n[p.key]; return n; })} className="h-5 w-5 accent-brand-600" />
                            <span className="min-w-0 flex-1 text-sm text-ink">{p.title}<span className="block text-xs text-muted">{p.storeIds.map((id) => d.stores.find((s) => s.id === id)?.name).filter(Boolean).join(', ')}{other && ` · now in ${other}`}</span></span>
                            {p.sold90 === 0 && <span className="text-xs text-muted">Not sold lately</span>}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
