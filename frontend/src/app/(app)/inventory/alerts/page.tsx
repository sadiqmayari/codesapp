'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BellOff, Boxes, CheckCircle2, PackageX } from 'lucide-react';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/utils';
import { useSocket } from '@/context/socket-context';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusChips } from '@/components/ui/filter-bar';
import { DataTable, type Column } from '@/components/ui/data-table';
import { money } from '@/components/inventory/shared';
import {
  ALERT_META,
  getNoStock,
  getOpeningProgress,
  getStaleHolds,
  getStockAlerts,
  getValuation,
  setStockAlert,
  type StockAlert,
} from '@/lib/inventory-v3';
import { useDesign } from '@/lib/design';
import { AlertCards, AlertsHead } from '@/components/new/stock/alerts-new';

type View = 'open' | 'snoozed' | 'done' | 'nostock' | 'holds';

/**
 * Stock alerts (inventory v3): running low by days of cover, out, oversold
 * and expiring batches — each fires once, can be snoozed or marked ordered —
 * plus "sold without stock", stale holds and the stock value.
 */
export default function StockAlertsPage() {
  const isNew = useDesign() === 'new';
  const toast = useToast();
  const { on } = useSocket();
  const [view, setView] = useState<View>('open');
  const [alerts, setAlerts] = useState<StockAlert[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [noStock, setNoStock] = useState<Awaited<ReturnType<typeof getNoStock>> | null>(null);
  const [holds, setHolds] = useState<Awaited<ReturnType<typeof getStaleHolds>> | null>(null);
  const [value, setValue] = useState<Awaited<ReturnType<typeof getValuation>> | null>(null);
  const [opening, setOpening] = useState<{ counted: number; notCounted: number } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(() => {
    if (view === 'nostock') {
      setNoStock(null);
      getNoStock().then(setNoStock).catch(() => setNoStock([]));
      return;
    }
    if (view === 'holds') {
      setHolds(null);
      getStaleHolds().then(setHolds).catch(() => setHolds([]));
      return;
    }
    setAlerts(null);
    getStockAlerts(view)
      .then((r) => {
        setAlerts(r.rows);
        setCounts(r.counts);
      })
      .catch(() => setAlerts([]));
  }, [view]);

  useEffect(() => load(), [load]);
  useEffect(() => {
    getValuation().then(setValue).catch(() => undefined);
    getOpeningProgress().then(setOpening).catch(() => undefined);
  }, []);
  useEffect(() => on('inventory.alert', () => load()), [on, load]);

  const act = async (a: StockAlert, action: 'snooze' | 'done' | 'open') => {
    setBusy(a.id);
    try {
      await setStockAlert(a.id, action, 7);
      toast.success(action === 'snooze' ? 'Snoozed for 7 days' : action === 'done' ? 'Marked as handled' : 'Reopened');
      load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not update the alert');
    } finally {
      setBusy(null);
    }
  };

  const why = (a: StockAlert) => {
    const d = a.detail ?? {};
    if (a.kind === 'oversold') return `${d.oversold ?? 0} more sold than counted on the shelf`;
    if (a.kind === 'expiring') return `${d.qty ?? 0} units expire ${d.expiryOn ? fmtDate(`${d.expiryOn}T12:00:00Z`) : 'soon'} · ${money(d.value ?? 0)} at risk`;
    if (a.kind === 'out') return d.suggested ? `Out of stock · reorder ${d.suggested}` : 'Out of stock';
    const parts = [`${d.daysCover ?? 0} days left`];
    if (d.stockoutOn) parts.push(`runs out ${fmtDate(`${d.stockoutOn}T12:00:00Z`)}`);
    if (d.supplier) parts.push(d.supplier);
    return parts.join(' · ');
  };

  const columns: Column<StockAlert>[] = [
    {
      key: 'item',
      header: 'Product',
      render: (a) => (
        <Link href={`/inventory?item=${a.itemId}`} className="font-semibold text-ink hover:underline">
          {a.detail?.title ?? `Item ${a.itemId}`}
        </Link>
      ),
    },
    {
      key: 'kind',
      header: 'Alert',
      render: (a) => <Badge tone={ALERT_META[a.kind]?.tone ?? 'neutral'}>{ALERT_META[a.kind]?.label ?? a.kind}</Badge>,
      sortValue: (a) => a.kind,
    },
    { key: 'why', header: 'Why', render: (a) => <span className="text-sm text-muted">{why(a)}</span> },
    { key: 'since', header: 'Since', render: (a) => fmtDate(a.firstAt), sortValue: (a) => a.firstAt },
    {
      key: 'act',
      header: '',
      align: 'right',
      render: (a) => (
        <div className="flex justify-end gap-1.5" data-no-row-open>
          {a.kind === 'low' || a.kind === 'out' ? (
            <Link href="/inventory/reorder">
              <Button size="sm" variant="secondary">Reorder</Button>
            </Link>
          ) : null}
          {a.state !== 'done' && (
            <Button size="sm" variant="ghost" loading={busy === a.id} onClick={() => act(a, 'snooze')}>
              Snooze 7 days
            </Button>
          )}
          {a.state !== 'done' ? (
            <Button size="sm" variant="ghost" loading={busy === a.id} onClick={() => act(a, 'done')}>
              Mark ordered
            </Button>
          ) : (
            <Button size="sm" variant="ghost" loading={busy === a.id} onClick={() => act(a, 'open')}>
              Reopen
            </Button>
          )}
        </div>
      ),
    },
  ];

  const tiles = [
    { label: 'Oversold', n: counts.oversold ?? 0, tone: 'text-red-700' },
    { label: 'Out of stock', n: counts.out ?? 0, tone: 'text-red-700' },
    { label: 'Running low', n: counts.low ?? 0, tone: 'text-amber-800' },
    { label: 'Expiring in 60 days', n: counts.expiring ?? 0, tone: 'text-ink' },
  ];

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4 px-4 py-5 sm:px-6" data-nkx={isNew ? 'alerts' : undefined}>
      {isNew && (
        <AlertsHead
          counts={counts}
          valueText={value ? money(value.value) : null}
          agedPct={value?.aging && value.value > 0 ? Math.round((value.aging.d90p / Math.max(1, value.value)) * 100) : null}
        />
      )}
      {!isNew && <header>
        <h1 className="text-2xl font-extrabold text-ink">Stock alerts</h1>
        <p className="mt-1 text-sm text-muted">
          Low means it runs out before a new delivery can arrive (sales speed × supplier lead time + safety days). Each alert fires once a day at most.
        </p>
      </header>}

      {opening && opening.notCounted > 0 && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50 px-4 py-3">
          <div className="text-sm text-amber-900">
            <b>{opening.notCounted}</b> products are not counted yet, so CodesApp can’t trust their stock and won’t alert on them.
            {opening.counted > 0 ? ` ${opening.counted} are counted.` : ''}
          </div>
          <Link href="/inventory/counts?opening=1">
            <Button size="sm">Start the opening count</Button>
          </Link>
        </Card>
      )}

      {!isNew && <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {tiles.map((t) => (
          <Card key={t.label} className="px-4 py-3">
            <div className="text-xs font-semibold text-muted">{t.label}</div>
            <div className={`mt-1 text-2xl font-extrabold tabular-nums ${t.tone}`}>{t.n}</div>
          </Card>
        ))}
        <Card className="px-4 py-3">
          <div className="text-xs font-semibold text-muted">Stock value (FIFO)</div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-ink">{value ? money(value.value) : '—'}</div>
          {value?.aging && value.value > 0 && (
            <div className="mt-1 text-xs text-muted">
              {Math.round((value.aging.d90p / Math.max(1, value.value)) * 100)}% older than 90 days
            </div>
          )}
        </Card>
      </div>}

      <StatusChips
        value={view}
        onChange={(v) => setView(v as View)}
        options={[
          { value: 'open', label: 'Open' },
          { value: 'snoozed', label: 'Snoozed' },
          { value: 'done', label: 'History' },
          { value: 'nostock', label: 'Sold without stock' },
          { value: 'holds', label: 'Holds over 7 days' },
        ]}
      />

      {view === 'nostock' ? (
        <DataTable
          rows={noStock ?? []}
          loading={noStock === null}
          rowKey={(r) => `${r.shipmentId}:${r.itemId}:${r.title}`}
          empty={{ icon: CheckCircle2, title: 'Nothing sold without stock', description: 'Every booked parcel found a batch to come from.' }}
          columns={[
            { key: 'o', header: 'Order', render: (r) => (r.orderName ? <Link className="font-semibold hover:underline" href={`/orders/${encodeURIComponent(r.orderName.replace('#', ''))}`}>{r.orderName}</Link> : '—') },
            { key: 'i', header: 'Product', render: (r) => r.title ?? '—' },
            { key: 's', header: 'Short', align: 'right', render: (r) => `${r.short} of ${r.qty}` },
            { key: 'c', header: 'Costed at', align: 'right', render: (r) => money(r.cost) },
            { key: 'd', header: 'Booked', render: (r) => fmtDate(r.shippedAt) },
            {
              key: 'a',
              header: '',
              align: 'right',
              render: () => (
                <Link href="/inventory/purchase-orders/new">
                  <Button size="sm" variant="secondary">Add purchase</Button>
                </Link>
              ),
            },
          ]}
        />
      ) : view === 'holds' ? (
        <DataTable
          rows={holds ?? []}
          loading={holds === null}
          rowKey={(r) => r.orderGid}
          empty={{ icon: Boxes, title: 'No old holds', description: 'Every order holding stock is less than 7 days old.' }}
          columns={[
            { key: 'o', header: 'Order', render: (r) => (r.orderName ? <Link className="font-semibold hover:underline" href={`/orders/${encodeURIComponent(r.orderName.replace('#', ''))}`}>{r.orderName}</Link> : r.orderGid) },
            { key: 'u', header: 'Units held', align: 'right', render: (r) => r.units },
            { key: 'i', header: 'Products', align: 'right', render: (r) => r.items },
            { key: 's', header: 'Holding since', render: (r) => fmtDate(r.since) },
          ]}
        />
      ) : isNew ? (
        <AlertCards
          alerts={alerts}
          busy={busy}
          why={why}
          onAct={(a, action) => void act(a, action)}
          emptyText={view === 'open' ? 'Nothing is running low, out, oversold or going out of date.' : view === 'snoozed' ? 'Nothing is put off.' : 'No history yet.'}
        />
      ) : (
        <DataTable
          rows={alerts ?? []}
          loading={alerts === null}
          rowKey={(a) => a.id}
          columns={columns}
          empty={
            view === 'open'
              ? { icon: PackageX, title: 'No stock alerts', description: 'Nothing is running low, out, oversold or expiring.' }
              : { icon: BellOff, title: view === 'snoozed' ? 'Nothing snoozed' : 'No history yet' }
          }
        />
      )}
    </div>
  );
}
