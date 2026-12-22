'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lightbulb, Truck } from 'lucide-react';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusChips } from '@/components/ui/filter-bar';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import { money, inputCls } from '@/components/inventory/shared';
import { useDesign } from '@/lib/design';
import { Say } from '@/components/new/stock/stock-parts';
import { ReorderNew } from '@/components/new/stock/reorder-new';
import { draftPoFromPlan, getReorderPlan, type PlanRow } from '@/lib/inventory-v3';

type Show = 'due' | 'all' | 'not_counted';

/**
 * The reorder planner: what to buy, from whom, and why — from what really
 * sells (90 days, recent weeks weighted, stockout days left out), each
 * supplier's lead time, safety stock and stock on the way. Quantities are
 * editable; "Create draft PO" makes one per supplier. Nothing is sent.
 */
export default function ReorderPage() {
  const isNew = useDesign() === 'new';
  const toast = useToast();
  const router = useRouter();
  const [data, setData] = useState<Awaited<ReturnType<typeof getReorderPlan>> | null>(null);
  const [show, setShow] = useState<Show>('due');
  const [qty, setQty] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    setData(null);
    getReorderPlan()
      .then((d) => {
        setData(d);
        setQty(Object.fromEntries(d.rows.map((r) => [r.itemId, String(r.suggested || '')])));
      })
      .catch(() => setData({ settings: { safetyDays: 7, serviceLevel: 95, targetCoverDays: 30, reorderBudget: 0, autoDraftPOs: true }, rows: [] }));
  }, []);
  useEffect(() => load(), [load]);

  const rows = useMemo(() => {
    const all = data?.rows ?? [];
    if (show === 'not_counted') return all.filter((r) => !r.counted && r.soldPerDay > 0);
    if (show === 'all') return all.filter((r) => r.counted);
    return all.filter((r) => r.counted && (r.suggested > 0 || r.low || r.out));
  }, [data, show]);

  const groups = useMemo(() => {
    const m = new Map<string, { supplierId: number | null; supplier: string; rows: PlanRow[] }>();
    for (const r of rows) {
      const k = r.supplierId ? String(r.supplierId) : 'none';
      const g = m.get(k) ?? { supplierId: r.supplierId, supplier: r.supplier ?? 'No supplier set', rows: [] };
      g.rows.push(r);
      m.set(k, g);
    }
    return Array.from(m.values()).sort((a, b) => (a.supplierId ? 0 : 1) - (b.supplierId ? 0 : 1));
  }, [rows]);

  const draft = async (supplierId: number, list: PlanRow[]) => {
    const lines = list.map((r) => ({ itemId: r.itemId, qty: Math.trunc(Number(qty[r.itemId]) || 0) })).filter((l) => l.qty > 0);
    if (!lines.length) return toast.error('Enter a quantity for at least one product');
    setBusy(String(supplierId));
    try {
      const po = await draftPoFromPlan({ supplierId, lines });
      toast.success(`Draft ${po.number} created`);
      router.push(`/inventory/purchase-orders/${po.id}`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not create the purchase order');
    } finally {
      setBusy(null);
    }
  };

  // new design: every supplier's draft in one go (same call as one draft, once per supplier)
  const draftAll = async () => {
    const jobs = groups
      .filter((g) => g.supplierId)
      .map((g) => ({
        supplierId: g.supplierId as number,
        lines: g.rows.map((r) => ({ itemId: r.itemId, qty: Math.trunc(Number(qty[r.itemId]) || 0) })).filter((l) => l.qty > 0),
      }))
      .filter((j) => j.lines.length > 0);
    if (!jobs.length) return toast.error('Enter a quantity for at least one product');
    setBusy('all');
    let made = 0;
    try {
      for (const j of jobs) {
        await draftPoFromPlan(j);
        made += 1;
      }
      toast.success(`${made} draft ${made === 1 ? 'order' : 'orders'} made`);
      router.push('/inventory/purchase-orders?status=draft');
    } catch (e) {
      toast.error(`${made} made. ${e instanceof ApiError ? e.userMessage : 'Could not make the next order'}`);
      if (made > 0) router.push('/inventory/purchase-orders?status=draft');
    } finally {
      setBusy(null);
    }
  };

  const s = data?.settings;
  const dueRows = data ? data.rows.filter((r) => r.counted && (r.suggested > 0 || r.low || r.out)) : [];
  const dueCost = dueRows.reduce((a, r) => a + (Number(qty[r.itemId]) || 0) * (r.unitCost ?? 0), 0);
  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4 px-4 py-5 sm:px-6" data-nkx={isNew ? 'reorder' : undefined}>
      {isNew && (
        <>
          <div className="nk-head">
            <div>
              <h1>Order again</h1>
              <p>
                Enough to last the delivery time plus {s?.targetCoverDays ?? 30} days.
                {s?.autoDraftPOs ? ' CodesApp drafts these every Monday. Nothing is sent without you.' : ''}
              </p>
            </div>
            <div className="nkx-acts">
              <Link href="/settings/inventory" className="nkx-btn">Planner settings</Link>
            </div>
          </div>
          <Say sub={data && dueRows.length ? <>About <b className="nk-code">{money(dueCost)}</b> at the numbers below. Change any number before you make the order.</> : undefined}>
            {!data ? 'Working it out' : dueRows.length ? `${dueRows.length} ${dueRows.length === 1 ? 'product is' : 'products are'} due to order.` : 'Nothing is due to order.'}
          </Say>
        </>
      )}
      {!isNew && <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ink">Reorder planner</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted">
            Order = sales per day × (lead time + {s?.targetCoverDays ?? 30} days cover) + safety stock − ready to sell − on the way, at least the
            supplier’s minimum, rounded to its pack size. {s?.autoDraftPOs ? 'CodesApp drafts these purchase orders every Monday (or sooner if something is urgent); nothing is sent without you.' : ''}
          </p>
        </div>
        <Link href="/settings/inventory">
          <Button variant="secondary" size="sm">Planner settings</Button>
        </Link>
      </header>}

      <StatusChips
        value={show}
        onChange={(v) => setShow(v as Show)}
        options={[
          { value: 'due', label: 'To order', count: data ? data.rows.filter((r) => r.counted && (r.suggested > 0 || r.low || r.out)).length : null },
          { value: 'all', label: 'All counted' },
          { value: 'not_counted', label: 'Not counted yet' },
        ]}
      />

      {show === 'not_counted' && (
        <Card className="border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          These products sell but nobody counted them yet, so their stock is a guess. Count them to get real reorder numbers.
        </Card>
      )}

      {!data ? (
        <Card className="p-4"><SkeletonRows rows={6} /></Card>
      ) : !groups.length ? (
        <EmptyState icon={Lightbulb} title="Nothing to reorder" description="Every counted product has enough stock to last until a new delivery." />
      ) : isNew ? (
        <ReorderNew
          groups={groups}
          qty={qty}
          onQty={(itemId, v) => setQty((q) => ({ ...q, [itemId]: v > 0 ? String(v) : '' }))}
          busy={busy}
          onDraft={(g) => void draft(g.supplierId as number, g.rows)}
          onDraftAll={() => void draftAll()}
        />
      ) : (
        groups.map((g) => (
          <Card key={g.supplierId ?? 'none'} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-sunken px-4 py-2.5">
              <div className="flex items-center gap-2 font-bold text-ink">
                <Truck className="h-4 w-4 text-muted" /> {g.supplier}
                <span className="text-sm font-normal text-muted">
                  · {g.rows.length} products · {money(g.rows.reduce((a, r) => a + (Number(qty[r.itemId]) || 0) * (r.unitCost ?? 0), 0))}
                </span>
              </div>
              {g.supplierId ? (
                <Button size="sm" loading={busy === String(g.supplierId)} onClick={() => draft(g.supplierId!, g.rows)}>
                  Create draft PO
                </Button>
              ) : (
                <span className="text-xs text-muted">Set a supplier on each product (item sheet → Suppliers) to order these.</span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead>
                  <tr className="text-xs text-muted">
                    <th className="px-4 py-2 text-left">Product</th>
                    <th className="px-3 py-2 text-right">Sells / day</th>
                    <th className="px-3 py-2 text-right">Ready</th>
                    <th className="px-3 py-2 text-right">On the way</th>
                    <th className="px-3 py-2 text-left">Runs out</th>
                    <th className="px-3 py-2 text-right">Order</th>
                    <th className="px-4 py-2 text-left">Why</th>
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((r) => (
                    <tr key={r.itemId} className="border-t border-line align-top">
                      <td className="px-4 py-2.5">
                        <Link href={`/inventory?item=${r.itemId}`} className="font-semibold text-ink hover:underline">{r.title}</Link>
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {r.out && <Badge tone="danger">Out</Badge>}
                          {r.low && !r.out && <Badge tone="warn">Low</Badge>}
                          {r.sku && <span className="text-xs text-muted">{r.sku}</span>}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.soldPerDay}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.readyToSell}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.incoming || '—'}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{r.stockoutOn ? fmtDate(`${r.stockoutOn}T12:00:00Z`) : '—'}</td>
                      <td className="px-3 py-2.5 text-right">
                        <input
                          aria-label={`Order quantity for ${r.title}`}
                          inputMode="numeric"
                          className={`${inputCls} w-24 text-right`}
                          value={qty[r.itemId] ?? ''}
                          onChange={(e) => setQty((q) => ({ ...q, [r.itemId]: e.target.value.replace(/\D/g, '') }))}
                        />
                        {r.unitCost != null && <div className="mt-0.5 text-xs text-muted">{money(r.unitCost)} each</div>}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted">{r.why}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))
      )}
    </div>
  );
}
