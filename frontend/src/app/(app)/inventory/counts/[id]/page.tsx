'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ScanLine } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { useDesign } from '@/lib/design';
import { CountNew } from '@/components/new/stock/count-new';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui/modal';
import { SkeletonRows } from '@/components/ui/skeleton';
import ScanToFind from '@/components/orders/scan-to-find';
import { applyCount, cancelCount, getCount, scanCount, setCountLine, type CountDetail } from '@/lib/inventory-ops';
import { ItemPicker } from '@/components/inventory/item-picker';
import { inputCls, money } from '@/components/inventory/shared';

type Line = CountDetail['lines'][number];

/** Short beep: high = found, low = not found (scanner feedback without looking). */
function beep(ok: boolean) {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = ok ? 880 : 220;
    g.gain.value = 0.08;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + (ok ? 0.08 : 0.25));
    o.onended = () => void ctx.close();
  } catch {
    /* no audio — the flash still shows */
  }
}

const isWhole = (t: string) => /^\d+$/.test(t);

/**
 * One count: scan (USB scanner = types + Enter, or camera) → review → apply.
 * Scans are queued so fast scanning never merges two codes. The OPENING count
 * also takes a unit cost and an optional expiry per product.
 */
export default function CountPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);
  const router = useRouter();
  const isNew = useDesign() === 'new';
  const toast = useToast();
  const { user } = useAuth();
  const canManage = user?.role === 'owner' || user?.role === 'admin';
  const [c, setC] = useState<CountDetail | null>(null);
  const [code, setCode] = useState('');
  const [flash, setFlash] = useState<{ ok: boolean; text: string; itemId?: number } | null>(null);
  const [confirm, setConfirm] = useState<null | 'apply' | 'cancel'>(null);
  const [busy, setBusy] = useState(false);
  const scanRef = useRef<HTMLInputElement>(null);
  const queue = useRef<Array<{ code?: string; itemId?: number }>>([]);
  const running = useRef(false);

  const load = useCallback(() => getCount(id).then(setC).catch(() => router.replace('/inventory/counts')), [id, router]);
  useEffect(() => {
    if (Number.isInteger(id)) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const drain = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    while (queue.current.length) {
      const job = queue.current.shift()!;
      try {
        const next = await scanCount(id, job.itemId ? { itemId: job.itemId } : { code: job.code });
        setC(next);
        const hit = next.lines[0];
        setFlash({ ok: true, text: `${hit?.title ?? 'Item'} → ${hit?.counted ?? 1}`, itemId: hit?.itemId });
        beep(true);
      } catch (e) {
        setFlash({ ok: false, text: e instanceof ApiError ? e.userMessage : 'Not found' });
        beep(false);
      }
    }
    running.current = false;
  }, [id]);

  const scan = (value: string, itemId?: number) => {
    const v = value.trim();
    if (!v && !itemId) return;
    // take the code and clear the box BEFORE the request, so the next scan can't land on top of it
    setCode('');
    queue.current.push(itemId ? { itemId } : { code: v });
    scanRef.current?.focus();
    void drain();
  };

  const saveLine = async (l: Line, patch: { counted?: number | null; unitCost?: number | null; expiryOn?: string | null }) => {
    try {
      setC(await setCountLine(id, l.itemId, { counted: patch.counted !== undefined ? patch.counted : l.counted, ...patch }));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.userMessage : 'Could not save');
    }
  };

  if (!c) return <div className="mx-auto max-w-5xl p-6"><SkeletonRows rows={6} /></div>;
  const open = c.status === 'draft';
  const opening = c.mode === 'opening';
  const counted = c.lines.filter((l) => l.counted != null);
  const varianceUnits = counted.reduce((a, l) => a + (l.variance ?? 0), 0);
  const varianceValue = counted.reduce((a, l) => a + (l.variance ?? 0) * (l.unitCost ?? 0), 0);
  const changes = opening ? counted.length : counted.filter((l) => l.variance).length;
  const openingValue = counted.reduce((a, l) => a + (l.counted ?? 0) * (l.unitCost ?? 0), 0);

  const countedInput = (l: Line) => (
    <input
      aria-label={`Counted for ${l.title}`}
      className={cn(inputCls, 'h-10 w-24 text-right font-bold')}
      inputMode="numeric"
      defaultValue={l.counted ?? ''}
      key={`c:${l.itemId}:${l.counted}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
      onBlur={(e) => {
        const t = e.target.value.trim();
        if (t === '' ? l.counted == null : Number(t) === l.counted) return;
        if (t !== '' && !isWhole(t)) {
          toast.error('Enter a whole number (0 or more)');
          e.target.value = l.counted == null ? '' : String(l.counted);
          return;
        }
        void saveLine(l, { counted: t === '' ? null : Number(t) });
      }}
    />
  );
  const costInput = (l: Line) => (
    <input
      aria-label={`Unit cost for ${l.title}`}
      className={cn(inputCls, 'h-10 w-24 text-right')}
      inputMode="decimal"
      defaultValue={l.unitCost ?? ''}
      key={`u:${l.itemId}:${l.unitCost}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
      onBlur={(e) => {
        const t = e.target.value.replace(/,/g, '').trim();
        const v = t === '' ? null : Number(t);
        if (v === l.unitCost || (v != null && !(v >= 0))) return;
        void saveLine(l, { unitCost: v });
      }}
    />
  );
  const expiryInput = (l: Line) => (
    <input
      aria-label={`Expiry for ${l.title}`}
      type="date"
      className={cn(inputCls, 'h-10 w-40')}
      defaultValue={l.expiryOn ?? ''}
      key={`e:${l.itemId}:${l.expiryOn}`}
      onBlur={(e) => {
        const v = e.target.value || null;
        if (v === (l.expiryOn ?? null)) return;
        void saveLine(l, { expiryOn: v });
      }}
    />
  );

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-4 py-5 sm:px-6" data-nkx={isNew ? 'count' : undefined}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/inventory/counts" className="text-sm font-bold text-brand-700">← Counts</Link>
          <h1 className="mt-1 text-2xl font-extrabold text-ink">
            {c.number} · {c.location}
          </h1>
          <p className="text-sm text-muted">
            {opening
              ? 'Opening count: what you count becomes the stock, at the cost you enter. Shopify starts tracking these products.'
              : `${c.scope ?? 'Anything you scan'} · ${c.blind ? 'Blind count (expected hidden from counters)' : 'Open count'}`}
          </p>
        </div>
        <div className="flex gap-2">
          {open && canManage && <Button variant="ghost" onClick={() => setConfirm('cancel')}>Cancel count</Button>}
          {open && canManage && !isNew && (
            <Button onClick={() => setConfirm('apply')} disabled={!counted.length}>
              {opening ? `Start stock for ${changes} product${changes === 1 ? '' : 's'}` : `Apply ${changes} change${changes === 1 ? '' : 's'}`}
            </Button>
          )}
          {!open && <Badge tone={c.status === 'applied' ? 'success' : c.status === 'applying' ? 'warn' : 'danger'}>{c.status === 'applied' ? 'Applied' : c.status === 'applying' ? 'Applying…' : 'Cancelled'}</Badge>}
        </div>
      </header>

      {!isNew && <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Lines counted" value={`${counted.length} / ${c.lines.length}`} />
        {opening ? (
          <>
            <Stat label="Units counted" value={counted.reduce((a, l) => a + (l.counted ?? 0), 0)} />
            <Stat label="Without a cost" value={counted.filter((l) => l.unitCost == null).length} tone={counted.some((l) => l.unitCost == null) ? 'danger' : undefined} />
            <Stat label="Stock value" value={canManage ? money(openingValue) : '—'} />
          </>
        ) : (
          <>
            <Stat label="Matches" value={counted.filter((l) => l.variance === 0).length} />
            <Stat label="Variance units" value={c.lines.some((l) => l.variance != null) ? varianceUnits : '—'} tone={varianceUnits < 0 ? 'danger' : undefined} />
            <Stat label="Variance value" value={c.lines.some((l) => l.variance != null) ? money(varianceValue) : '—'} tone={varianceValue < 0 ? 'danger' : undefined} />
          </>
        )}
      </div>}

      {open && (
        <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3">
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              scan(code);
            }}
          >
            <div className="flex h-11 min-w-[240px] flex-1 items-center gap-2 rounded-xl border-2 border-brand-500 px-3">
              <ScanLine className="h-4 w-4 text-brand-600" aria-hidden="true" />
              <label htmlFor="scan" className="sr-only">Scan or type a barcode, SKU or item code</label>
              <input
                id="scan"
                ref={scanRef}
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Scan with a USB scanner, or type a code and press Enter"
                className="flex-1 bg-transparent text-base text-ink outline-none sm:text-sm"
              />
            </div>
            <ScanToFind product label="Camera" onScan={(v) => scan(v)} className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink" />
          </form>
          {flash && (
            <p role="status" className={cn('rounded-lg px-2 py-1 text-sm font-semibold', flash.ok ? 'bg-brand-50 text-brand-700' : 'bg-red-50 text-red-700')}>{flash.text}</p>
          )}
          <ItemPicker placeholder="No barcode? Search and add an item by hand" onPick={(it) => scan('', it.id)} />
        </div>
      )}

      {isNew && (
        <CountNew
          c={c}
          open={open}
          opening={opening}
          canManage={canManage}
          flashItemId={flash?.itemId}
          changes={changes}
          varianceUnits={varianceUnits}
          varianceValue={varianceValue}
          openingValue={openingValue}
          onSet={(l, n) => void saveLine(l, { counted: n })}
          countedInput={countedInput}
          costInput={costInput}
          expiryInput={expiryInput}
          onApply={() => setConfirm('apply')}
        />
      )}

      {/* phones: one card per product */}
      {!isNew && <div className="flex flex-col gap-2 sm:hidden">
        {c.lines.map((l) => (
          <div key={l.itemId} className={cn('rounded-2xl border border-line bg-surface p-3', flash?.itemId === l.itemId && 'ring-2 ring-brand-500')}>
            <div className="font-semibold text-ink">{l.title}</div>
            <div className="text-xs text-muted">{[l.sku, l.shelf].filter(Boolean).join(' · ')}</div>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">Counted{open ? countedInput(l) : <span className="text-base font-bold text-ink">{l.counted ?? '—'}</span>}</label>
              {opening && canManage && open && <label className="flex flex-col gap-1 text-xs font-semibold text-muted">Cost{costInput(l)}</label>}
              {opening && open && <label className="flex flex-col gap-1 text-xs font-semibold text-muted">Expiry{expiryInput(l)}</label>}
              {!opening && l.variance != null && (
                <span className={cn('ml-auto text-lg font-extrabold', l.variance < 0 ? 'text-red-700' : l.variance > 0 ? 'text-brand-700' : 'text-muted')}>
                  {l.variance > 0 ? `+${l.variance}` : l.variance}
                </span>
              )}
            </div>
          </div>
        ))}
        {!c.lines.length && <p className="rounded-2xl border border-line bg-surface p-6 text-center text-muted">Scan the first item to start.</p>}
      </div>}

      {!isNew && <div className="hidden overflow-x-auto rounded-2xl border border-line bg-surface sm:block">
        <table className="w-full text-sm">
          <thead className="bg-sunken text-left text-xs text-muted">
            <tr>
              <th className="px-3 py-2">Item</th>
              <th className="px-3 py-2">Shelf</th>
              {!opening && <th className="px-3 py-2 text-right">Expected</th>}
              <th className="px-3 py-2 text-right">Counted</th>
              {opening && canManage && <th className="px-3 py-2 text-right">Unit cost</th>}
              {opening && <th className="px-3 py-2">Expiry (optional)</th>}
              {!opening && <th className="px-3 py-2 text-right">Variance</th>}
            </tr>
          </thead>
          <tbody>
            {c.lines.map((l) => (
              <tr
                key={l.itemId}
                className={cn(
                  'border-t border-line',
                  !opening && l.variance != null && l.variance < 0 && 'bg-red-50',
                  !opening && l.variance != null && l.variance > 0 && 'bg-brand-50',
                  flash?.itemId === l.itemId && 'outline outline-2 outline-brand-500',
                )}
              >
                <td className="px-3 py-2">
                  <div className="font-semibold text-ink">{l.title}</div>
                  <div className="font-mono text-xs text-muted">{l.sku ?? ''}</div>
                </td>
                <td className="px-3 py-2 text-muted">{l.shelf ?? ''}</td>
                {!opening && <td className="px-3 py-2 text-right tabular-nums text-muted">{l.expected ?? 'hidden'}</td>}
                <td className="px-3 py-2 text-right">
                  {open ? <div className="flex justify-end">{countedInput(l)}</div> : <span className="font-bold tabular-nums">{l.counted ?? '—'}</span>}
                </td>
                {opening && canManage && (
                  <td className="px-3 py-2 text-right">{open ? <div className="flex justify-end">{costInput(l)}</div> : money(l.unitCost ?? 0)}</td>
                )}
                {opening && <td className="px-3 py-2">{open ? expiryInput(l) : l.expiryOn ?? '—'}</td>}
                {!opening && (
                  <td className={cn('px-3 py-2 text-right font-extrabold tabular-nums', (l.variance ?? 0) < 0 ? 'text-red-700' : (l.variance ?? 0) > 0 ? 'text-brand-700' : 'text-muted')}>
                    {l.variance == null ? (l.counted == null ? 'not counted' : '—') : l.variance > 0 ? `+${l.variance}` : l.variance}
                  </td>
                )}
              </tr>
            ))}
            {!c.lines.length && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-muted">Scan the first item to start.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>}

      <ConfirmDialog
        open={confirm === 'apply'}
        title={opening ? `Start CodesApp stock for ${changes} products?` : `Apply ${changes} stock changes?`}
        message={
          opening
            ? 'Each counted number becomes the stock (one batch at the cost entered). From now on bookings take stock out and returns put it back. Shopify starts tracking these products and keeps selling at 0. Products not counted are left as they are.'
            : `Stock at ${c.location} changes by ${varianceUnits > 0 ? '+' : ''}${varianceUnits} units and every linked store is updated. Items not counted are left as they are.`
        }
        confirmLabel={opening ? 'Start stock' : 'Apply count'}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          setBusy(true);
          try {
            const r = await applyCount(id);
            toast.success(opening ? `Stock started for ${r.opened ?? r.applied} products` : `Applied ${r.applied} changes`);
            setConfirm(null);
            void load();
          } catch (e) {
            toast.error(e instanceof ApiError ? e.userMessage : 'Could not apply');
          } finally {
            setBusy(false);
          }
        }}
      />
      <ConfirmDialog
        open={confirm === 'cancel'}
        title="Cancel this count?"
        message="Nothing is changed. The scanned numbers are kept for reference."
        confirmLabel="Cancel count"
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          try {
            await cancelCount(id);
            toast.success('Count cancelled');
          } catch (e) {
            toast.error(e instanceof ApiError ? e.userMessage : 'Could not cancel the count');
          }
          setConfirm(null);
          void load();
        }}
      />
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'danger' }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <div className="text-xs font-semibold text-muted">{label}</div>
      <div className={cn('text-xl font-extrabold tabular-nums', tone === 'danger' ? 'text-red-700' : 'text-ink')}>{value}</div>
    </div>
  );
}
