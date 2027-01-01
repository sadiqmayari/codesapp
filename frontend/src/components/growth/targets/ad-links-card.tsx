'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { money } from '@/lib/format-number';
import { planApi, type PlanAdLinks, type PlanBrand, type PlanBrandSetup } from '@/lib/growth-plan';
import { useGrowth } from '@/components/growth/growth-filters';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

const SHOWN = 6;

/** Ads whose product CodesApp can't tell. It suggests from the orders they brought; a person decides. */
export function AdLinksCard({ brands, canEdit, onSaved }: { brands: PlanBrand[]; canEdit: boolean; onSaved: () => void }) {
  const { mode, version } = useGrowth();
  const toast = useToast();
  const [d, setD] = useState<PlanAdLinks | null>(null);
  const [products, setProducts] = useState<PlanBrandSetup['products']>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [showLinks, setShowLinks] = useState(false);
  const load = useCallback(() => planApi.adLinks().then(setD).catch(() => setD(null)), []);
  useEffect(() => { void load(); }, [load, version]);
  useEffect(() => { planApi.brands().then((r) => setProducts(r.products)).catch(() => setProducts([])); }, []);
  if (!d || (!d.ads.length && !d.links.length)) return null;

  const run = async (id: string, job: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await job();
      await load();
      onSaved();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save.');
    } finally {
      setBusy(null);
    }
  };
  const brandName = (id: number | null) => brands.find((b) => b.id === id)?.name ?? 'Brand';
  const pct = d.total > 0 ? Math.round((d.known / d.total) * 100) : 100;

  return (
    <Card className="p-4">
      <h2 className="text-base font-bold text-ink">What do these ads sell?</h2>
      <p className="text-sm text-muted">CodesApp knows the product or brand for {pct}% of the last 30 days of ad spend. The rest opens no product page, so tell it once per ad.</p>
      <ul className="mt-3 divide-y divide-line">
        {(all ? d.ads : d.ads.slice(0, SHOWN)).map((a) => {
          const h = a.hint;
          const say = h?.productKey ? h.title : h?.brandId ? `${brandName(h.brandId)}, several products` : null;
          return (
            <li key={a.adId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-64">
                <p className="truncate text-sm font-semibold text-ink" title={a.name}>{a.name}</p>
                <p className="truncate text-xs text-muted">{a.campaign ?? a.platform} · {money(a.spend, d.currency, mode)}</p>
                <p className="text-xs text-muted">{say ? `${h?.share}% of its ${h?.orders} orders: ${say}` : h && h.orders > 0 ? `${h.orders} orders, no clear product` : 'No orders traced to it'}</p>
              </div>
              {canEdit && (
                <div className="flex flex-wrap items-center gap-2">
                  {say && h && (
                    <Button size="sm" loading={busy === a.adId} disabled={!!busy} onClick={() => void run(a.adId, () => planApi.linkAd({ level: 'ad', externalId: a.adId, ...(h.productKey ? { productKey: h.productKey } : { brandId: h.brandId as number }) }))}>
                      <Check size={14} /> Yes, {h.productKey ? 'this product' : brandName(h.brandId)}
                    </Button>
                  )}
                  <select aria-label={`What ${a.name} sells`} value="" disabled={!!busy}
                    onChange={(e) => {
                      const [kind, ...rest] = e.target.value.split('|');
                      const v = rest.join('|');
                      if (v) void run(a.adId, () => planApi.linkAd({ level: 'ad', externalId: a.adId, ...(kind === 'b' ? { brandId: Number(v) } : { productKey: v }) }));
                    }}
                    className="h-9 max-w-[200px] rounded-lg border border-line bg-surface px-2 text-sm text-ink">
                    <option value="">{say ? 'Something else' : 'Choose'}</option>
                    <optgroup label="Several products of a brand">{brands.map((b) => <option key={b.id} value={`b|${b.id}`}>{b.name}</option>)}</optgroup>
                    <optgroup label="One product">{products.slice(0, 150).map((p) => <option key={p.key} value={`p|${p.key}`}>{p.title}</option>)}</optgroup>
                  </select>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex flex-wrap gap-4 text-sm font-semibold">
        {d.ads.length > SHOWN && <button type="button" onClick={() => setAll(!all)} className="min-h-[36px] text-muted hover:text-ink">{all ? 'Show fewer' : `Show all ${d.ads.length}`}</button>}
        {d.links.length > 0 && <button type="button" aria-expanded={showLinks} onClick={() => setShowLinks(!showLinks)} className="min-h-[36px] text-muted hover:text-ink">{showLinks ? 'Hide' : 'Show'} {d.links.length} already linked</button>}
      </div>
      {showLinks && (
        <ul className="divide-y divide-line">
          {d.links.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0"><span className="block truncate font-semibold text-ink">{l.name ?? 'Ad'}</span><span className="text-xs text-muted">{l.title ?? brandName(l.brandId)}</span></span>
              {canEdit && <button type="button" aria-label={`Unlink ${l.name}`} disabled={!!busy} onClick={() => void run(`l${l.id}`, () => planApi.unlinkAd(l.id))} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"><X size={15} /></button>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
