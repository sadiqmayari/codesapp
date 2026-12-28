'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { SkuPushModal } from './sku-push-modal';
import { Download, Link2, Minus, Plus, RefreshCw, Unlink } from 'lucide-react';
import { useDesign } from '@/lib/design';
import { Sum } from '@/components/new/stock/stock-parts';
import { CostCardNew, DetailsNew, LedgerNew, PriceCardNew } from '@/components/new/stock/item-tabs-new';
import { BatchesNew, StockNew } from '@/components/new/stock/item-stock-new';
import { SideSheet } from '@/components/ui/side-sheet';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { SkeletonRows } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { StorePill } from '@/components/store-pill';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { cn, fmtDate, fmtDateTime, fmtTime } from '@/lib/utils';
import { BATCH_SOURCE_LABEL, getItemBatches, getItemSuppliers, recostPreview, saveItemSupplier, type ItemBatches, type ItemSupplierTerm } from '@/lib/inventory-v3';
import { listSuppliers } from '@/lib/inventory-ops';
import {
  ADJUST_REASONS,
  adjustItem,
  downloadLedgerCsv,
  getItem,
  linkCandidates,
  linkListing,
  listMovements,
  setItemAvailable,
  MOVEMENT_REASON_LABEL,
  pushItem,
  unlinkListing,
  updateItem,
  updateListing,
  PRODUCT_STATUS_META,
  type ItemDetail,
  type Movement,
  type ProductStatus,
} from '@/lib/inventory';
import { setProductStatus } from '@/lib/inventory-products';
import { getWaitlist, markWaitlistNotified } from '@/lib/inventory';
import { BundleBadge, inputCls, itemName, money, parseMoney, ProductStatusBadge, PushChip, pushStateOf, StockBadge, Thumb } from './shared';
import { ActiveMarker } from '@/components/motion/active-marker';
import { CountUp } from '@/components/motion/count-up';

type Tab = 'stock' | 'batches' | 'pricing' | 'ledger' | 'details';

/**
 * Inventory item sheet: stock by location, linked stores, adjust, pricing per
 * store, ledger, details. Opens over the catalogue (URL ?item=<id>) so the
 * person never loses their place in the list.
 */
export function ItemSheet({
  itemId,
  onClose,
  onChanged,
  version,
}: {
  itemId: number | null;
  onClose: () => void;
  onChanged: () => void;
  /** bump to refetch (live socket change) */
  version: number;
}) {
  const isNew = useDesign() === 'new';
  const toast = useToast();
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [tab, setTab] = useState<Tab>('stock');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!itemId) return;
    try {
      const d = await getItem(itemId);
      setItem(d);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not load the item');
      onClose();
    } finally {
      setLoading(false);
    }
  }, [itemId, toast, onClose]);

  useEffect(() => {
    if (!itemId) {
      setItem(null);
      return;
    }
    setLoading(true);
    setTab('stock');
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

  useEffect(() => {
    if (itemId && version) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  const changed = (next?: ItemDetail) => {
    if (next) setItem(next);
    else void load();
    onChanged();
  };

  return (
    <SideSheet
      open={itemId != null}
      onClose={onClose}
      width="lg"
      title={item ? itemName(item) : 'Item'}
      subtitle={
        item ? (
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            {item.sku && <span>SKU {item.sku}</span>}
            {item.itemCode && <span>Code {item.itemCode}</span>}
            {item.barcode && <span>Barcode {item.barcode}</span>}
            {item.shelfLocation && <span>Shelf {item.shelfLocation}</span>}
          </span>
        ) : undefined
      }
      icon={item ? <Thumb src={item.image} alt="" /> : undefined}
    >
      {loading || !item ? (
        <SkeletonRows rows={6} />
      ) : (
        <div className="flex flex-col gap-4" data-nkx={isNew ? 'item' : undefined}>
          {isNew && !item.isBundle && item.counted !== false && (
            <Sum
              parts={[
                { v: item.available, label: 'on the shelf' },
                { v: item.held ?? 0, label: 'held for orders', sign: '−' },
                {
                  v: item.readyToSell ?? item.available - (item.held ?? 0),
                  label: 'ready to sell',
                  sign: '=',
                  tone: (item.readyToSell ?? item.available - (item.held ?? 0)) <= 0 ? 'stop' : undefined,
                },
              ]}
            />
          )}
          {isNew && !item.isBundle && item.incoming > 0 && (
            <p className="nkx-incoming">
              <b className="nk-code">{item.incoming}</b> more on the way on open purchase orders.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {item.counted === false && !item.isBundle ? (
              <Badge tone="warn">Not counted yet</Badge>
            ) : (item.oversold ?? 0) > 0 ? (
              <Badge tone="danger">Oversold {item.oversold}</Badge>
            ) : (
              <StockBadge status={item.status} />
            )}
            {item.isBundle && <BundleBadge />}
            {(item.held ?? 0) > 0 && <Badge tone="info">{item.held} held by orders</Badge>}
            {item.listings.length > 1 && <Badge tone="brand">Shared stock · {item.listings.length} stores</Badge>}
            {item.conflict && <Badge tone="warn">Stores disagree</Badge>}
          </div>
          <div role="tablist" aria-label="Item sections" className="flex gap-1 border-b border-line" data-nkx-tabs={isNew ? '' : undefined}>
            {(
              [
                ['stock', 'Stock'],
                ['batches', 'Batches & suppliers'],
                ['pricing', 'Pricing & cost'],
                ['ledger', 'Ledger'],
                ['details', 'Details'],
              ] as Array<[Tab, string]>
            ).map(([k, l]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={cn(
                  'relative -mb-px border-b-2 border-transparent px-3 py-2 text-sm font-semibold',
                  tab === k ? 'text-ink' : 'text-muted hover:text-ink',
                )}
              >
                {l}
                {tab === k && <ActiveMarker id="item-sheet-tab" className="-bottom-0.5" />}
              </button>
            ))}
          </div>
          {tab === 'stock' && <StockTab item={item} onChanged={changed} />}
          {tab === 'batches' && <BatchesTab item={item} version={version} />}
          {tab === 'pricing' && <PricingTab item={item} onChanged={changed} />}
          {tab === 'ledger' && <LedgerTab itemId={item.id} version={version} />}
          {tab === 'details' && <DetailsTab item={item} onChanged={changed} />}
        </div>
      )}
    </SideSheet>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'brand' | 'info' }) {
  return (
    <div
      className={cn(
        'enter rounded-xl border p-3',
        tone === 'brand' ? 'border-brand-500 bg-brand-50' : 'border-line bg-surface',
      )}
    >
      <div className={cn('text-xs font-semibold', tone === 'brand' ? 'text-brand-700' : 'text-muted')}>{label}</div>
      <div className={cn('text-xl font-extrabold tabular-nums', tone === 'info' ? 'text-sky-700' : 'text-ink')}><CountUp value={value} /></div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </div>
  );
}

function StockTab({ item, onChanged }: { item: ItemDetail; onChanged: (d?: ItemDetail) => void }) {
  const toast = useToast();
  const locs = item.locations.filter((l) => l.isActive || l.onHand);
  const [locationId, setLocationId] = useState<number>(locs.find((l) => l.isDefault)?.id ?? locs[0]?.id ?? 0);
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('adjust_damaged');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [skuOpen, setSkuOpen] = useState(false);
  const isNew = useDesign() === 'new';
  const [chg, setChg] = useState<{ id: number; mode: 'adjust' | 'set' } | null>(null);
  const [setTo, setSetTo] = useState('');
  const loc = item.locations.find((l) => l.id === locationId);
  const d = Number(delta);
  const validDelta = /^-?\d+$/.test(delta.trim()) && d !== 0;
  const stores = item.listings.map((l) => l.storeLabel).join(' and ');

  const save = async () => {
    if (!validDelta) return;
    setSaving(true);
    try {
      const next = await adjustItem(item.id, { locationId, delta: d, reason, note: note.trim() || undefined });
      toast.success('Stock adjusted — pushing to stores');
      setDelta('');
      setNote('');
      setChg(null);
      onChanged(next);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not adjust stock');
    } finally {
      setSaving(false);
    }
  };
  const unlink = async (listingId: number) => {
    try {
      await unlinkListing(listingId);
      toast.success('Unlinked — that store now has its own stock');
      onChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not unlink');
    }
  };
  const pushNow = async () => {
    await pushItem(item.id).catch(() => undefined);
    toast.info('Pushing current stock to every store');
  };
  // New design only: "Set to" a counted number (same endpoint as the board's inline edit).
  const setN = Number(setTo);
  const validSet = /^\d+$/.test(setTo.trim()) && !!loc && setN !== loc.available;
  const saveSet = async () => {
    if (!validSet || !loc) return;
    setSaving(true);
    try {
      const next = await setItemAvailable(item.id, { locationId, available: setN, seen: loc.available });
      toast.success('Stock set — pushing to stores');
      setSetTo('');
      setChg(null);
      onChanged(next);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not set stock');
      if (e instanceof ApiError && e.status === 409) onChanged();
    } finally {
      setSaving(false);
    }
  };

  if (isNew) {
    const sendsTo = item.listings.length ? `, sent to ${stores}` : '';
    return (
      <StockNew
        parts={item.isBundle && item.components ? item.components.map((c) => ({ id: c.itemId, text: `${c.quantity} × ${c.title}`, available: c.available, limiting: c.limiting })) : item.isBundle ? [] : null}
        places={item.locations.map((l) => ({
          id: l.id,
          name: l.name,
          active: l.isActive,
          editable: locs.some((x) => x.id === l.id),
          onShelf: l.available,
          held: l.committed,
          ready: l.available - l.committed,
          incoming: l.incoming,
        }))}
        form={{
          open: chg,
          onOpen: (id, mode) => {
            setLocationId(id);
            setDelta('');
            setSetTo('');
            setChg({ id, mode });
          },
          onClose: () => setChg(null),
          delta,
          onDelta: setDelta,
          setTo,
          onSetTo: setSetTo,
          reason,
          onReason: setReason,
          reasons: ADJUST_REASONS,
          note,
          onNote: setNote,
          result:
            chg?.mode === 'set'
              ? validSet && loc
                ? `${loc.name}: ${loc.available} becomes ${setN}${sendsTo}.`
                : null
              : loc && validDelta
                ? `${loc.name}: ${loc.available} becomes ${loc.available + d}${sendsTo}.`
                : null,
          canSave: chg?.mode === 'set' ? validSet : validDelta,
          saving,
          onSave: () => void (chg?.mode === 'set' ? saveSet() : save()),
        }}
        conflict={item.conflict}
        shops={item.listings.map((l) => {
          const ps = pushStateOf([l]);
          return {
            id: l.id,
            store: l.storeLabel,
            status: l.productId ? (
              <StatusSelect productId={l.productId} value={l.productStatus} pending={l.productStatusPush === 'pending'} error={l.productStatusError} onChanged={() => onChanged()} />
            ) : (
              <ProductStatusBadge status={l.productStatus} />
            ),
            storeQty: l.storeQty,
            price: l.price != null ? money(l.price) : null,
            linkedBy: l.linkSource && l.linkSource !== 'created' ? l.linkSource : null,
            push:
              ps.state === 'error'
                ? { tone: 'stop' as const, text: `Could not update the store. ${ps.message ?? ''}`.trim() }
                : ps.state === 'pending'
                  ? { tone: 'move' as const, text: 'Sending the change to the store now.' }
                  : ps.state === 'ok'
                    ? { tone: 'go' as const, text: 'The store is up to date.' }
                    : { text: 'Nothing has been sent to this store yet.' },
            canUnlink: item.listings.length > 1,
            onUnlink: () => void unlink(l.id),
          };
        })}
        poolLine={
          item.listings.length > 1
            ? `One stock for ${stores}. A sale in one store lowers the other. Prices stay per store.`
            : 'Sold in one store only. Link the same product from another store to share its stock.'
        }
        linkOpen={linkOpen}
        onToggleLink={() => setLinkOpen((v) => !v)}
        linkPicker={<LinkPicker itemId={item.id} onLinked={(x) => { setLinkOpen(false); onChanged(x); }} />}
        onPushNow={() => void pushNow()}
        onPushSku={item.itemCode && !item.isBundle ? () => setSkuOpen(true) : null}
        waitlist={<Waitlist itemId={item.id} available={item.available} />}
        extra={<SkuPushModal open={skuOpen} itemIds={[item.id]} onClose={() => setSkuOpen(false)} onDone={() => onChanged()} />}
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-nkx-tiles="">
        <Tile label="On hand" value={item.onHand} />
        <Tile label="Committed" value={item.committed} sub="ordered, not shipped" />
        <Tile
          label="Available"
          tone="brand"
          value={item.available}
          sub={item.daysCover != null ? `≈ ${Math.round(item.daysCover)} days cover` : item.sold30 ? undefined : 'no sales in 30 days'}
        />
        <Tile label="Incoming" tone="info" value={item.incoming} sub="open purchase orders" />
      </div>

      {item.isBundle && item.components && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-extrabold text-ink">Built from</h3>
          <div className="overflow-hidden rounded-xl border border-line">
            {item.components.map((c) => (
              <div key={c.itemId} className="flex items-center justify-between gap-3 border-b border-line px-3 py-2 text-sm last:border-0">
                <span className="min-w-0 truncate">
                  {c.quantity} × {c.title}
                </span>
                <span className={cn('tabular-nums', c.limiting && 'font-bold text-amber-800')}>
                  {c.available} available{c.limiting ? ' · limits the bundle' : ''}
                </span>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted">A bundle has no stock of its own. Selling one takes its parts out.</p>
        </section>
      )}

      {!item.isBundle && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-extrabold text-ink">By location</h3>
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-sm" data-nkx-cards="">
              <thead className="bg-sunken text-left text-xs text-muted">
                <tr>
                  <th className="px-3 py-2 font-semibold">Location</th>
                  <th className="px-3 py-2 text-right font-semibold">On hand</th>
                  <th className="px-3 py-2 text-right font-semibold">Committed</th>
                  <th className="px-3 py-2 text-right font-semibold">Available</th>
                  <th className="px-3 py-2 text-right font-semibold">Incoming</th>
                </tr>
              </thead>
              <tbody>
                {item.locations.map((l) => (
                  <tr key={l.id} className={cn('border-t border-line', !l.isActive && 'text-muted')}>
                    <td className="px-3 py-2 font-semibold">
                      {l.name}
                      {!l.isActive && ' (inactive)'}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums" data-label="On hand">{l.onHand}</td>
                    <td className="px-3 py-2 text-right tabular-nums" data-label="Held">{l.committed}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums" data-label="Available">{l.available}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-sky-700" data-label="On the way">{l.incoming || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-ink">Linked stores</h3>
          <Button size="sm" variant="ghost" onClick={() => setLinkOpen((v) => !v)}>
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" /> Link another store’s product
          </Button>
        </div>
        {item.listings.map((l) => (
          <div
            key={l.id}
            className={cn(
              'flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm',
              l.qtyPushStatus === 'error' ? 'border-red-300 bg-red-50' : 'border-line',
            )}
          >
            <span className="flex flex-wrap items-center gap-2">
              <StorePill storeId={l.storeId} label={l.storeLabel} />
              {l.productId ? (
                <StatusSelect productId={l.productId} value={l.productStatus} pending={l.productStatusPush === 'pending'} error={l.productStatusError} onChanged={() => onChanged()} />
              ) : (
                <ProductStatusBadge status={l.productStatus} />
              )}
              <span className="text-muted">
                store shows <b className="text-ink">{l.storeQty}</b>
                {l.price != null && <> · {money(l.price)}</>}
                {l.linkSource && l.linkSource !== 'created' && <> · linked by {l.linkSource}</>}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <PushChip listings={[l]} />
              {item.listings.length > 1 && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Unlink ${l.storeLabel}`}
                  onClick={() => void unlink(l.id)}
                >
                  <Unlink className="h-3.5 w-3.5" aria-hidden="true" /> Unlink
                </Button>
              )}
            </span>
          </div>
        ))}
        {linkOpen && <LinkPicker itemId={item.id} onLinked={(d) => { setLinkOpen(false); onChanged(d); }} />}
        <p className="text-xs text-muted">
          {item.listings.length > 1
            ? `One stock pool for ${stores}. A sale in one store lowers the other. Prices stay per store.`
            : 'Only sold in one store. Link the same product from another store to share its stock.'}
        </p>
        <div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void pushNow()}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Push now
          </Button>
          {item.itemCode && !item.isBundle && (
            <Button size="sm" variant="ghost" className="ml-2" onClick={() => setSkuOpen(true)}>
              Push item code as SKU
            </Button>
          )}
          <SkuPushModal open={skuOpen} itemIds={[item.id]} onClose={() => setSkuOpen(false)} onDone={() => onChanged()} />
        </div>
      </section>

      <Waitlist itemId={item.id} available={item.available} />

      {!item.isBundle && locs.length > 0 && (
        <section className="flex flex-col gap-3 rounded-xl border border-line p-3">
          <h3 className="text-sm font-extrabold text-ink">Adjust stock</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="adj-loc" className="text-xs font-bold text-ink">Location</label>
              <select id="adj-loc" className={inputCls} value={locationId} onChange={(e) => setLocationId(Number(e.target.value))}>
                {locs.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="adj-qty" className="text-xs font-bold text-ink">Change by</label>
              <div className="flex gap-1">
                <Button variant="secondary" aria-label="Decrease" onClick={() => setDelta(String((Number(delta) || 0) - 1))}>
                  <Minus className="h-4 w-4" />
                </Button>
                <input id="adj-qty" inputMode="numeric" className={cn(inputCls, 'text-center font-bold')} value={delta}
                  onChange={(e) => setDelta(e.target.value.replace(/[^0-9-]/g, ''))} placeholder="-2 or 5" />
                <Button variant="secondary" aria-label="Increase" onClick={() => setDelta(String((Number(delta) || 0) + 1))}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="adj-reason" className="text-xs font-bold text-ink">Reason</label>
              <select id="adj-reason" className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)}>
                {ADJUST_REASONS.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="adj-note" className="text-xs font-bold text-ink">Note (optional)</label>
            <input id="adj-note" className={inputCls} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
            <span>
              {loc && validDelta ? (
                <>
                  {loc.name} {loc.available} → <b className="text-ink">{loc.available + d}</b>
                  {item.listings.length ? ` · pushes to ${stores}` : ''}
                </>
              ) : (
                'Type how many to add (5) or remove (-2).'
              )}
            </span>
            <Button onClick={save} loading={saving} disabled={!validDelta}>Save adjustment</Button>
          </div>
        </section>
      )}
    </div>
  );
}

function StatusSelect({
  productId,
  value,
  pending,
  error,
  onChanged,
}: {
  productId: number;
  value: string | null;
  pending: boolean;
  error: string | null;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [v, setV] = useState(value ?? 'active');
  useEffect(() => setV(value ?? 'active'), [value]);
  return (
    <span className="inline-flex items-center gap-1">
      <label htmlFor={`ps-${productId}`} className="sr-only">Product status in this store</label>
      <select
        id={`ps-${productId}`}
        value={v}
        className="h-7 rounded-lg border border-line bg-surface px-2 text-xs font-semibold text-ink"
        onChange={async (e) => {
          const next = e.target.value as ProductStatus;
          const prev = v;
          setV(next);
          try {
            await setProductStatus({ productIds: [productId], status: next });
            toast.success(`Status changed to ${PRODUCT_STATUS_META[next].label}. Updating the store.`);
            onChanged();
          } catch (err) {
            setV(prev);
            toast.error(err instanceof ApiError ? err.userMessage : 'Could not change the status');
          }
        }}
      >
        {(Object.keys(PRODUCT_STATUS_META) as ProductStatus[]).map((k) => (
          <option key={k} value={k}>{PRODUCT_STATUS_META[k].label}</option>
        ))}
      </select>
      {pending && <span className="text-xs text-sky-700">updating…</span>}
      {error && <span className="text-xs text-red-700" title={error}>failed</span>}
    </span>
  );
}

function Waitlist({ itemId, available }: { itemId: number; available: number }) {
  const toast = useToast();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof getWaitlist>> | null>(null);
  useEffect(() => {
    getWaitlist(itemId).then(setRows).catch(() => setRows([]));
  }, [itemId]);
  if (!rows?.length) return null;
  return (
    <section className={cn('flex flex-col gap-2 rounded-xl border p-3', available > 0 ? 'border-sky-300 bg-sky-50' : 'border-line')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold text-ink">
          {rows.length} customer{rows.length === 1 ? '' : 's'} waiting for this
        </h3>
        <span className="flex gap-2">
          <Link href={`/broadcasts/new?contacts=${rows.map((r) => r.contactId).join(',')}`}>
            <Button size="sm" disabled={available <= 0}>Message them</Button>
          </Link>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              await markWaitlistNotified(itemId).catch(() => undefined);
              setRows([]);
              toast.success('Waitlist cleared');
            }}
          >
            Clear
          </Button>
        </span>
      </div>
      <p className="text-xs text-muted">
        {available > 0
          ? 'It is back in stock — send them a template to let them know.'
          : 'Asked for it while it was out of stock. Message them once it is back.'}{' '}
        {rows.slice(0, 5).map((r) => r.name || r.phone).join(', ')}
        {rows.length > 5 ? ` and ${rows.length - 5} more` : ''}
      </p>
    </section>
  );
}

function LinkPicker({ itemId, onLinked }: { itemId: number; onLinked: (d: ItemDetail) => void }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Awaited<ReturnType<typeof linkCandidates>>>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      setLoading(true);
      linkCandidates(itemId, q)
        .then((r) => live && setRows(r))
        .catch(() => live && setRows([]))
        .finally(() => live && setLoading(false));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [itemId, q]);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-sunken p-3">
      <label htmlFor="link-q" className="text-xs font-bold text-ink">Find the same product in another store</label>
      <input id="link-q" className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title or SKU" />
      {loading ? (
        <SkeletonRows rows={2} />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted">No matching products in your other stores.</p>
      ) : (
        rows.map((r) => (
          <div key={r.listingId} className="flex items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 text-sm">
            <span className="min-w-0 truncate">
              {r.title}
              {r.variantTitle && r.variantTitle !== 'Default Title' ? ` · ${r.variantTitle}` : ''}
              {r.sku ? <span className="text-muted"> · {r.sku}</span> : null}
            </span>
            <Button
              size="sm"
              onClick={async () => {
                try {
                  const d = await linkListing(itemId, r.listingId);
                  toast.success('Linked — both stores now share this stock');
                  onLinked(d);
                } catch (e) {
                  toast.error(e instanceof ApiError ? e.userMessage : 'Could not link');
                }
              }}
            >
              Link
            </Button>
          </div>
        ))
      )}
    </div>
  );
}

function PricingTab({ item, onChanged }: { item: ItemDetail; onChanged: (d?: ItemDetail) => void }) {
  const toast = useToast();
  const [cost, setCost] = useState(item.avgCost != null ? String(item.avgCost) : '');
  const [from, setFrom] = useState('');
  const [preview, setPreview] = useState<{ parcels: number; units: number; fromBatches: number } | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setPreview(null);
    if (!from) return;
    let live = true;
    recostPreview(item.id, from).then((r) => live && setPreview(r)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [from, item.id]);
  const margin = (price: number | null) =>
    price && item.avgCost != null ? `${Math.round(((price - item.avgCost) / price) * 100)}% margin` : null;
  const isNew = useDesign() === 'new';
  const saveCost = async () => {
    const v = parseMoney(cost);
    if (v === 'invalid') return toast.error('Enter a cost like 1250 or 1250.50');
    setSaving(true);
    try {
      const d = await updateItem(item.id, { avg_cost: v, ...(from ? { cost_effective_from: from } : {}) });
      toast.success(from && preview?.parcels ? `Cost saved — ${preview.parcels} parcels re-costed` : 'Cost saved');
      setFrom('');
      onChanged(d);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save cost');
    } finally {
      setSaving(false);
    }
  };
  const previewText =
    from && preview
      ? (preview.parcels
          ? `${preview.parcels} parcels (${preview.units} units) since ${from} were costed by date and will take the new cost.`
          : `No parcels since ${from} are costed by date.`) +
        (preview.fromBatches ? ` ${preview.fromBatches} parcels came from batches and keep their batch cost.` : '')
      : null;

  if (isNew) {
    return (
      <div className="nkx-price">
        {item.listings.map((l) => (
          <ListingPrice key={l.id} listing={l} margin={margin} onSaved={() => onChanged()} />
        ))}
        <CostCardNew
          cost={cost}
          onCost={setCost}
          from={from}
          onFrom={setFrom}
          maxDay={new Date().toISOString().slice(0, 10)}
          previewText={previewText}
          pushLines={item.listings.map((l) => ({ key: l.id, store: l.storeLabel, status: l.costPushStatus, error: l.costPushError }))}
          dirty={cost !== (item.avgCost != null ? String(item.avgCost) : '') || !!from}
          saving={saving}
          onSave={() => void saveCost()}
          history={item.costHistory.map((c, i) => ({
            key: `${c.at}-${i}`,
            from: c.oldCost == null ? 'no cost' : money(c.oldCost),
            to: money(c.newCost),
            how: c.source === 'po' ? `received ${c.ref ?? ''}`.trim() : c.source === 'count' ? `counted ${c.ref ?? ''}`.trim() : c.source === 'import' ? 'file import' : 'set by hand',
            when: fmtDate(c.at),
          }))}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-extrabold text-ink">Price in each store</h3>
        {item.listings.map((l) => (
          <ListingPrice key={l.id} listing={l} margin={margin} onSaved={() => onChanged()} />
        ))}
      </section>
      <section className="flex flex-col gap-2 rounded-xl border border-line p-3">
        <label htmlFor="avg-cost" className="text-sm font-extrabold text-ink">Unit cost</label>
        <p className="text-xs text-muted">
          CodesApp owns the cost: saving here also sets Shopify’s cost per item. Parcels already booked keep the cost they left with (their
          batch cost). Pick an earlier date only to correct a wrong cost.
        </p>
        <div className="flex flex-wrap gap-2">
          <input id="avg-cost" inputMode="decimal" className={cn(inputCls, 'w-36')} value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0" />
          <label className="flex items-center gap-1.5 text-xs font-semibold text-muted">
            From
            <input type="date" className={cn(inputCls, 'w-40')} value={from} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setFrom(e.target.value)} aria-label="Cost applies from" />
          </label>
          <Button loading={saving} onClick={() => void saveCost()}>
            Save cost
          </Button>
        </div>
        {from && preview && (
          <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {preview.parcels
              ? `${preview.parcels} parcels (${preview.units} units) since ${from} were costed by date and will take the new cost.`
              : `No parcels since ${from} are costed by date.`}
            {preview.fromBatches ? ` ${preview.fromBatches} parcels came from batches and keep their batch cost.` : ''}
          </div>
        )}
        {item.costHistory.length > 0 && (
          <div className="mt-1 flex flex-col gap-1 text-xs text-muted">
            {item.costHistory.map((c, i) => (
              <div key={i} className="flex justify-between gap-2">
                <span>{money(c.oldCost)} → <b className="text-ink">{money(c.newCost)}</b> · {c.source === 'po' ? `received ${c.ref ?? ''}` : c.source === 'count' ? `counted ${c.ref ?? ''}` : c.source === 'import' ? 'CSV import' : 'set by hand'}</span>
                <span>{fmtDateTime(c.at)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ListingPrice({
  listing,
  margin,
  onSaved,
}: {
  listing: ItemDetail['listings'][number];
  margin: (p: number | null) => string | null;
  onSaved: () => void;
}) {
  const toast = useToast();
  const isNew = useDesign() === 'new';
  const [price, setPrice] = useState(listing.price != null ? String(listing.price) : '');
  const [cmp, setCmp] = useState(listing.compareAtPrice != null ? String(listing.compareAtPrice) : '');
  const [saving, setSaving] = useState(false);
  const dirty = price !== (listing.price != null ? String(listing.price) : '') || cmp !== (listing.compareAtPrice != null ? String(listing.compareAtPrice) : '');
  const save = async () => {
    const p = parseMoney(price);
    const c = parseMoney(cmp);
    if (p === 'invalid' || p == null || !(p > 0)) return toast.error('Sale price must be more than 0');
    if (c === 'invalid') return toast.error('Enter a compare-at price like 3990');
    if (c != null && c > 0 && c <= p) return toast.error('Compare-at must be higher than the sale price');
    setSaving(true);
    try {
      await updateListing(listing.id, { price: p, compare_at_price: c });
      toast.success(`Price saved — updating ${listing.storeLabel}`);
      onSaved();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save price');
    } finally {
      setSaving(false);
    }
  };
  if (isNew) {
    return (
      <PriceCardNew
        id={listing.id}
        store={listing.storeLabel}
        price={price}
        onPrice={setPrice}
        compareAt={cmp}
        onCompareAt={setCmp}
        margin={margin(Number(price) || null)}
        pushStatus={listing.pricePushStatus}
        pushError={listing.pricePushError}
        dirty={dirty}
        saving={saving}
        onSave={() => void save()}
      />
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <StorePill storeId={listing.storeId} label={listing.storeLabel} />
        <span className="text-xs text-muted">{margin(Number(price) || null)}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`p-${listing.id}`} className="text-xs font-bold text-ink">Sale price</label>
          <input id={`p-${listing.id}`} inputMode="decimal" className={inputCls} value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`c-${listing.id}`} className="text-xs font-bold text-ink">Compare-at (“was”)</label>
          <input id={`c-${listing.id}`} inputMode="decimal" className={inputCls} value={cmp} onChange={(e) => setCmp(e.target.value)} placeholder="none" />
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <PushChip listings={[{ ...listing, qtyPushStatus: null, costPushStatus: null, productStatusPush: null }]} />
        <Button size="sm" onClick={save} loading={saving} disabled={!dirty}>Save price</Button>
      </div>
    </div>
  );
}

/** v3: FIFO batches (oldest used first), what orders hold, and supplier terms. */
function BatchesTab({ item, version }: { item: ItemDetail; version: number }) {
  const toast = useToast();
  const [data, setData] = useState<ItemBatches | null>(null);
  const [terms, setTerms] = useState<ItemSupplierTerm[] | null>(null);
  const [suppliers, setSuppliers] = useState<Array<{ id: number; name: string }>>([]);
  const [add, setAdd] = useState<{ supplierId: string; price: string; moq: string; pack: string; lead: string }>({ supplierId: '', price: '', moq: '', pack: '', lead: '' });
  const [busy, setBusy] = useState(false);
  const isNew = useDesign() === 'new';

  const load = useCallback(() => {
    getItemBatches(item.id).then(setData).catch(() => setData({ countedAt: null, held: 0, batches: [], costHistory: [] }));
    getItemSuppliers(item.id).then(setTerms).catch(() => setTerms([]));
  }, [item.id]);
  useEffect(() => {
    load();
  }, [load, version]);
  useEffect(() => {
    listSuppliers().then((s) => setSuppliers(s.map((x) => ({ id: x.id, name: x.name })))).catch(() => undefined);
  }, []);

  const open = (data?.batches ?? []).filter((b) => b.qtyLeft > 0);
  const oldestOpen = open.length ? open[open.length - 1].id : null;
  const value = open.reduce((a, b) => a + b.qtyLeft * b.unitCost, 0);

  const saveTerm = async (body: Parameters<typeof saveItemSupplier>[1]) => {
    setBusy(true);
    try {
      setTerms(await saveItemSupplier(item.id, body));
      toast.success('Saved');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    } finally {
      setBusy(false);
    }
  };
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const saveAdd = async () => {
    const price = add.price.trim() === '' ? null : parseMoney(add.price);
    if (price === 'invalid') return toast.error('Enter a price like 540');
    await saveTerm({ supplierId: Number(add.supplierId), price, moq: num(add.moq), packSize: num(add.pack), leadDays: num(add.lead) });
    setAdd({ supplierId: '', price: '', moq: '', pack: '', lead: '' });
  };

  if (isNew) {
    // The API lists the newest batch first; the shelf sells the oldest first.
    const oldestFirst = data ? [...data.batches].reverse() : null;
    const ordered = oldestFirst ? [...oldestFirst.filter((b) => b.qtyLeft > 0), ...oldestFirst.filter((b) => b.qtyLeft <= 0)] : null;
    const str = (v: number | null) => (v == null ? '' : String(v));
    return (
      <BatchesNew
        notCounted={item.counted === false && !item.isBundle}
        batches={
          ordered &&
          ordered.map((b) => ({
            id: b.id,
            date: fmtDate(b.receivedAt),
            from: `${BATCH_SOURCE_LABEL[b.source] ?? b.source}${b.lotCode ? `, lot ${b.lotCode}` : ''}`,
            cost: money(b.unitCost),
            qtyIn: b.qtyIn,
            qtyLeft: b.qtyLeft,
            useBy: b.expiryOn ? fmtDate(`${b.expiryOn}T12:00:00Z`) : null,
            soon: !!b.expiryOn && new Date(`${b.expiryOn}T00:00:00Z`).getTime() < Date.now() + 60 * 86_400_000,
            next: b.id === oldestOpen,
          }))
        }
        sumLine={`${open.reduce((a, b) => a + b.qtyLeft, 0)} on the shelf worth ${money(value)}. ${data?.held ?? 0} held for orders.`}
        suppliers={terms && terms.map((t) => ({ id: t.supplierId, name: t.supplier, price: t.price != null ? money(t.price) : null, moq: t.moq, pack: t.packSize, days: t.leadDays, isDefault: t.isDefault }))}
        busy={busy}
        onDefault={(id) => void saveTerm({ supplierId: id, isDefault: true })}
        onRemove={(id) => void saveTerm({ supplierId: id, remove: true })}
        onEdit={(id) => {
          const t = (terms ?? []).find((x) => x.supplierId === id);
          if (!t) return;
          setAdd({ supplierId: String(id), price: str(t.price), moq: str(t.moq), pack: str(t.packSize), lead: str(t.leadDays) });
          document.getElementById('nkx-sup-add')?.scrollIntoView({ block: 'center' });
        }}
        options={suppliers}
        add={add}
        onAdd={(patch) => setAdd((a) => ({ ...a, ...patch }))}
        onSaveAdd={() => void saveAdd()}
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {item.counted === false && !item.isBundle && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Not counted yet — this product’s stock isn’t trusted and bookings don’t take it out. Count it once (Counts → Opening count) to start
          FIFO batches.
        </div>
      )}
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-extrabold text-ink">Batches (oldest is used first)</h3>
          <span className="text-xs text-muted">
            {open.reduce((a, b) => a + b.qtyLeft, 0)} on the shelf · {money(value)} · {data?.held ?? 0} held by orders
          </span>
        </div>
        {!data ? (
          <SkeletonRows rows={3} />
        ) : !data.batches.length ? (
          <p className="text-sm text-muted">No batches yet. They are made by the opening count, purchase orders, CSV imports and found stock.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[520px] text-sm" data-nkx-cards="">
              <thead className="bg-sunken text-left text-xs text-muted">
                <tr>
                  <th className="px-3 py-2">Received</th>
                  <th className="px-3 py-2">From</th>
                  <th className="px-3 py-2 text-right">Cost</th>
                  <th className="px-3 py-2 text-right">In</th>
                  <th className="px-3 py-2 text-right">Left</th>
                  <th className="px-3 py-2">Expiry</th>
                </tr>
              </thead>
              <tbody>
                {data.batches.map((b) => {
                  const soon = b.expiryOn && new Date(`${b.expiryOn}T00:00:00Z`).getTime() < Date.now() + 60 * 86_400_000;
                  return (
                    <tr key={b.id} className={cn('border-t border-line', b.qtyLeft <= 0 && 'text-muted')}>
                      <td className="px-3 py-2">
                        {fmtDate(b.receivedAt)}
                        {b.id === oldestOpen && <Badge tone="brand" className="ml-1.5">used next</Badge>}
                      </td>
                      <td className="px-3 py-2" data-label="From">{BATCH_SOURCE_LABEL[b.source] ?? b.source}{b.lotCode ? ` · lot ${b.lotCode}` : ''}</td>
                      <td className="px-3 py-2 text-right tabular-nums" data-label="Cost of one">{money(b.unitCost)}</td>
                      <td className="px-3 py-2 text-right tabular-nums" data-label="Came in">{b.qtyIn}</td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums" data-label="Left">{b.qtyLeft}</td>
                      <td className={cn('px-3 py-2', soon && b.qtyLeft > 0 && 'font-semibold text-red-700')} data-label="Use by">{b.expiryOn ? fmtDate(`${b.expiryOn}T12:00:00Z`) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-extrabold text-ink">Suppliers</h3>
        <p className="text-xs text-muted">The reorder planner uses the default supplier’s price, minimum order, pack size and lead time.</p>
        {(terms ?? []).map((t) => (
          <div key={t.supplierId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
            <div>
              <b>{t.supplier}</b> {t.isDefault && <Badge tone="brand">Default</Badge>}
              <div className="text-xs text-muted">
                {t.price != null ? `${money(t.price)} each` : 'No price'} · min {t.moq ?? '—'} · pack {t.packSize ?? '—'} · {t.leadDays ?? '—'} days lead
              </div>
            </div>
            <div className="flex gap-1.5">
              {!t.isDefault && <Button size="sm" variant="ghost" disabled={busy} onClick={() => saveTerm({ supplierId: t.supplierId, isDefault: true })}>Make default</Button>}
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => saveTerm({ supplierId: t.supplierId, remove: true })}>Remove</Button>
            </div>
          </div>
        ))}
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-dashed border-line p-3 sm:grid-cols-6">
          <select aria-label="Supplier" className={cn(inputCls, 'col-span-2')} value={add.supplierId} onChange={(e) => setAdd((a) => ({ ...a, supplierId: e.target.value }))}>
            <option value="">Add a supplier…</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <input aria-label="Price" inputMode="decimal" className={inputCls} placeholder="Price" value={add.price} onChange={(e) => setAdd((a) => ({ ...a, price: e.target.value }))} />
          <input aria-label="Minimum order" inputMode="numeric" className={inputCls} placeholder="Min order" value={add.moq} onChange={(e) => setAdd((a) => ({ ...a, moq: e.target.value.replace(/\D/g, '') }))} />
          <input aria-label="Pack size" inputMode="numeric" className={inputCls} placeholder="Pack" value={add.pack} onChange={(e) => setAdd((a) => ({ ...a, pack: e.target.value.replace(/\D/g, '') }))} />
          <input aria-label="Lead days" inputMode="numeric" className={inputCls} placeholder="Lead days" value={add.lead} onChange={(e) => setAdd((a) => ({ ...a, lead: e.target.value.replace(/\D/g, '') }))} />
          <Button
            size="sm"
            className="col-span-2 sm:col-span-6 sm:justify-self-end"
            disabled={!add.supplierId || busy}
            onClick={() => void saveAdd()}
          >
            Save supplier
          </Button>
        </div>
      </section>
    </div>
  );
}


function LedgerTab({ itemId, version }: { itemId: number; version: number }) {
  const [rows, setRows] = useState<Movement[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  // New design only: one kind of change at a time, and pages add up ("Load more").
  const isNew = useDesign() === 'new';
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    let live = true;
    setBusy(true);
    listMovements({ itemId, page, limit: 25, ...(isNew && reason ? { reason } : {}) })
      .then((r) => {
        if (!live) return;
        if (isNew && page > 1) {
          setRows((prev) => {
            const have = new Set((prev ?? []).map((m) => m.id));
            return [...(prev ?? []), ...r.rows.filter((m) => !have.has(m.id))];
          });
          if (!r.rows.length) setEnded(true);
        } else {
          setRows(r.rows);
        }
        setTotal(r.total);
      })
      .catch(() => live && setRows((prev) => (isNew && page > 1 ? prev ?? [] : [])))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [itemId, page, version, isNew, reason]);
  if (isNew) {
    return (
      <LedgerNew
        lines={
          rows &&
          rows.map((m) => ({
            id: m.id,
            day: fmtDate(m.at),
            time: fmtTime(m.at),
            delta: m.delta,
            after: m.after,
            what: MOVEMENT_REASON_LABEL[m.reason] ?? m.reason,
            ref: m.ref ? <RefLink ref_={m.ref} /> : null,
            where: m.location,
            by: m.by,
            note: m.note,
          }))
        }
        total={total}
        reason={reason}
        onReason={(r) => {
          if (r === reason) return;
          setRows(null);
          setEnded(false);
          setPage(1);
          setReason(r);
        }}
        canMore={!ended && !!rows && rows.length < total}
        loadingMore={busy}
        onMore={() => setPage((p) => p + 1)}
        onExport={() => void downloadLedgerCsv({ itemId })}
      />
    );
  }
  if (!rows) return <SkeletonRows rows={5} />;
  if (!rows.length) return <EmptyState compact title="No stock movements yet" description="Sales, returns, receiving and adjustments will show here." />;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-end">
        <Button size="sm" variant="ghost" onClick={() => void downloadLedgerCsv({ itemId })}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export
        </Button>
      </div>
      {rows.map((m) => (
        <div key={m.id} className="grid grid-cols-[56px_1fr_auto] items-start gap-3 border-t border-line py-2 text-sm">
          <span className={cn('text-right font-extrabold tabular-nums', m.delta < 0 ? 'text-red-700' : m.delta > 0 ? 'text-brand-700' : 'text-muted')}>
            {m.delta > 0 ? `+${m.delta}` : m.delta < 0 ? `−${Math.abs(m.delta)}` : '0'}
          </span>
          <span className="min-w-0">
            <b>{MOVEMENT_REASON_LABEL[m.reason] ?? m.reason}</b>{' '}
            <span className="text-muted">
              {m.ref && <RefLink ref_={m.ref} />}
              {m.location && ` · ${m.location}`} · now {m.after}
              {m.by && ` · ${m.by}`}
              {m.note && ` · ${m.note}`}
            </span>
          </span>
          <span className="whitespace-nowrap text-xs text-muted">{fmtDateTime(m.at)}</span>
        </div>
      ))}
      {total > 25 && (
        <div className="flex items-center justify-between pt-2 text-xs text-muted">
          <span>{total} movements</span>
          <span className="flex gap-2">
            <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Newer</Button>
            <Button size="sm" variant="secondary" disabled={page * 25 >= total} onClick={() => setPage((p) => p + 1)}>Older</Button>
          </span>
        </div>
      )}
    </div>
  );
}

/** "return:123" → shipment, "po:PO-0012" → PO, order numbers → order page. */
export function RefLink({ ref_ }: { ref_: string }) {
  const m = /^#?(\d{3,9})$/.exec(ref_);
  if (m) return <Link href={`/orders/${m[1]}`} className="font-semibold">#{m[1]}</Link>;
  const po = /^po:(.+)$/.exec(ref_);
  if (po) return <Link href={`/inventory/purchase-orders?status=&q=${encodeURIComponent(po[1])}`} className="font-semibold">{po[1]}</Link>;
  const ret = /^return:(\d+)$/.exec(ref_);
  if (ret) return <span>Return parcel {ret[1]}</span>;
  return <span>{ref_}</span>;
}

function DetailsTab({ item, onChanged }: { item: ItemDetail; onChanged: (d?: ItemDetail) => void }) {
  const toast = useToast();
  const seed = useMemo(
    () => ({
      item_code: item.itemCode ?? '',
      alias: item.alias ?? '',
      category: item.category ?? '',
      shelf_location: item.shelfLocation ?? '',
      reorder_level: String(item.reorderLevel),
      reorder_qty: item.reorderQty != null ? String(item.reorderQty) : '',
      lead_time_days: item.leadTimeDays != null ? String(item.leadTimeDays) : '',
      notes: item.notes ?? '',
      track: item.track,
      allow_backorder: item.allowBackorder,
    }),
    [item],
  );
  const isNew = useDesign() === 'new';
  const [f, setF] = useState(seed);
  useEffect(() => setF(seed), [seed]);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(f) !== JSON.stringify(seed);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const int = (s: string) => (s.trim() === '' ? null : Math.max(0, Math.trunc(Number(s) || 0)));

  const save = async () => {
    const patch: Record<string, unknown> = {};
    (Object.keys(f) as Array<keyof typeof f>).forEach((k) => {
      if (f[k] === seed[k]) return;
      if (k === 'reorder_level') patch[k] = int(f[k] as string) ?? 0;
      else if (k === 'reorder_qty' || k === 'lead_time_days') patch[k] = int(f[k] as string);
      else if (k === 'track' || k === 'allow_backorder') patch[k] = f[k];
      else patch[k] = (f[k] as string).trim() || null;
    });
    setSaving(true);
    try {
      const d = await updateItem(item.id, patch);
      toast.success('Saved');
      onChanged(d);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const field = (k: 'item_code' | 'alias' | 'category' | 'shelf_location', label: string, hint?: string) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={`d-${k}`} className="text-xs font-bold text-ink">{label}</label>
      <input id={`d-${k}`} className={inputCls} value={f[k]} onChange={(e) => set(k, e.target.value)} />
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
  const num = (k: 'reorder_level' | 'reorder_qty' | 'lead_time_days', label: string, hint?: string) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={`d-${k}`} className="text-xs font-bold text-ink">{label}</label>
      <input id={`d-${k}`} inputMode="numeric" className={inputCls} value={f[k]} onChange={(e) => set(k, e.target.value.replace(/[^0-9]/g, ''))} />
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );

  if (isNew) {
    return <DetailsNew f={f} set={set} sku={item.sku} barcode={item.barcode} dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={() => setF(seed)} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {field('item_code', 'Item code', 'Your own code — agents can add it to an order by typing it.')}
        {field('alias', 'Alias')}
        {field('category', 'Category')}
        {field('shelf_location', 'Shelf', 'Printed on picklists and the pack station.')}
        {num('reorder_level', 'Reorder at', 'Shows as Low at or below this.')}
        {num('reorder_qty', 'Reorder in packs of')}
        {num('lead_time_days', 'Supplier lead time (days)')}
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="d-notes" className="text-xs font-bold text-ink">Notes</label>
        <textarea id="d-notes" className={cn(inputCls, 'h-24 py-2')} value={f.notes} onChange={(e) => set('notes', e.target.value)} />
      </div>
      <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm">
            <b>Track stock</b>
            <span className="block text-xs text-muted">Off for services or made-to-order items — never shows out of stock.</span>
          </span>
          <Switch checked={f.track} onChange={(v) => set('track', v)} label="Track stock" />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm">
            <b>Allow selling when out of stock</b>
            <span className="block text-xs text-muted">Agents and the AI can still order it at 0.</span>
          </span>
          <Switch checked={f.allow_backorder} onChange={(v) => set('allow_backorder', v)} label="Allow backorder" />
        </div>
      </div>
      <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t border-line bg-surface py-3">
        <Button variant="ghost" disabled={!dirty || saving} onClick={() => setF(seed)}>Discard</Button>
        <Button onClick={save} loading={saving} disabled={!dirty}>Save details</Button>
      </div>
    </div>
  );
}
