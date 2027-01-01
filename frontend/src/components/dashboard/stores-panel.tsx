'use client';

/** Store switch + "Your stores" panel of the old dashboard. Only drawn with 2 or more stores. */
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { count, fullMoney, money, useNumberMode } from '@/lib/format-number';
import { deltaPct } from '@/lib/dashboard';
import { storeColor } from '@/lib/store-colors';
import { withStore, type DashboardStore } from '@/lib/use-dashboard-store';
import { currencySymbol } from '@/lib/money';
import { PHONE_TABLE_MAX, StoresTable } from './stores-table';
import type { StoreCompareRow } from './use-store-compare';
import { Chip, Delta, Panel } from './kit';

const BOARD = '/orders/fulfillment';
const Dot = ({ id }: { id: number }) => <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: storeColor(id).solid }} aria-hidden="true" />;

/** Marks a card that has no store of its own while one store is picked. */
export const AllStoresChip = ({ on }: { on: boolean }) => (on ? <Chip className="ml-2 align-middle">All stores</Chip> : null);

export function StoreSwitch({ store }: { store: DashboardStore }) {
  const { stores, storeId, setStoreId } = store;
  if (stores.length < 2) return null;
  if (stores.length > 3) {
    return (
      <select
        aria-label="Store"
        value={storeId ?? ''}
        onChange={(e) => setStoreId(Number(e.target.value) || null)}
        className="h-10 max-w-[220px] rounded-xl border border-line bg-surface px-3 text-[13px] font-bold text-ink"
      >
        <option value="">All stores</option>
        {stores.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
    );
  }
  const opt = (id: number | null, label: string) => (
    <button
      key={id ?? 'all'}
      type="button"
      aria-pressed={storeId === id}
      title={label}
      onClick={() => setStoreId(id)}
      className={cn(
        'inline-flex h-8 min-w-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-bold transition-colors',
        storeId === id ? 'bg-ink text-surface' : 'text-muted hover:bg-sunken hover:text-ink',
      )}
    >
      {id != null && <Dot id={id} />}
      <span className="max-w-[9rem] truncate">{label}</span>
    </button>
  );
  return (
    <div role="group" aria-label="Store" className="inline-flex max-w-full gap-0.5 rounded-xl border border-line bg-surface p-1">
      {opt(null, 'All')}
      {stores.map((s) => opt(s.id, s.label))}
    </div>
  );
}

function Row({ label, v, title, href }: { label: string; v: string | undefined; title?: string; href?: string }) {
  const cls = 'flex min-h-[36px] items-center justify-between gap-3 border-t border-line text-[13px]';
  const body = (
    <>
      <span className="text-muted">{label}</span>
      {v === undefined ? <span className="h-4 w-14 animate-pulse rounded bg-line" /> : <span className="font-extrabold tabular-nums text-ink" title={title}>{v}</span>}
    </>
  );
  return href ? (
    <Link href={href} className={cn(cls, 'hover:underline')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function StoresPanel({
  rows,
  unlinked,
  showAds,
  couriers,
  currency,
  periodLabel,
  compareChip,
  onOpen,
}: {
  rows: StoreCompareRow[];
  unlinked: { net: number; orders: number } | null;
  showAds: boolean;
  couriers: boolean;
  currency: string | null;
  periodLabel: string;
  compareChip: string;
  onOpen: (id: number) => void;
}) {
  const [mode] = useNumberMode();
  const n = (v: number | null | undefined, f: (x: number) => string = (x) => count(x, mode)) => (v === undefined ? undefined : v === null ? '—' : f(v));
  const rs = (x: number) => money(x, currency, mode);
  const top = Math.max(1, ...rows.map((r) => r.net ?? 0));
  return (
    <Panel title="Your stores" description={`Net sales ${periodLabel}, and the work waiting in each store`}>
      {rows.length <= PHONE_TABLE_MAX && (
        <StoresTable rows={rows} showAds={showAds} couriers={couriers} money={currencySymbol(currency ?? 'PKR')} chip={compareChip} onOpen={onOpen} />
      )}
      <div className={cn('gap-3 sm:grid-cols-[repeat(auto-fit,minmax(250px,1fr))]', rows.length <= PHONE_TABLE_MAX ? 'hidden sm:grid' : 'grid')}>
        {rows.map((r) => (
          <div key={r.id} className="flex min-w-0 flex-col rounded-xl bg-sunken p-4">
            <div className="flex items-center gap-2">
              <Dot id={r.id} />
              <span className="min-w-0 truncate text-sm font-extrabold text-ink" title={r.label}>{r.label}</span>
            </div>
            {r.net === undefined ? (
              <span className="mt-2 h-8 w-32 animate-pulse rounded bg-line" />
            ) : (
              <span className="mt-2 text-[26px] font-extrabold leading-tight tracking-tight tabular-nums text-ink" title={fullMoney(r.net, currency)}>
                {r.net === null ? '—' : rs(r.net)}
              </span>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
              {r.net !== undefined && <Delta value={deltaPct(r.net, r.netPrev)} />}
              {deltaPct(r.net, r.netPrev) != null && compareChip}
            </div>
            <div className="my-3 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${(Math.max(0, r.net ?? 0) / top) * 100}%`, background: storeColor(r.id).solid }} />
            </div>
            <Row label="Orders" v={n(r.orders)} />
            <Row label="Awaiting confirmation" v={n(r.toConfirm)} href={withStore(`${BOARD}?lane=unfulfilled&conf=unconfirmed`, r.id)} />
            {couriers && (
              <>
                <Row label="Ready to book" v={n(r.toBook)} href={withStore(`${BOARD}?lane=unfulfilled&conf=confirmed`, r.id)} />
                <Row label="Delivery rate (settled)" v={n(r.deliveryRate, (x) => `${x}%`)} />
                <Row label="COD to collect" v={n(r.cod, rs)} title={r.cod != null ? fullMoney(r.cod, currency) : undefined} />
              </>
            )}
            {showAds && <Row label="Ad spend" v={n(r.adSpend, rs)} title={r.adSpend != null ? fullMoney(r.adSpend, currency) : undefined} />}
            <button
              type="button"
              onClick={() => onOpen(r.id)}
              aria-label={`Open ${r.label}`}
              className="mt-3 h-9 rounded-lg border border-line bg-surface text-[13px] font-bold text-ink hover:border-emerald-500"
            >
              Open
            </button>
          </div>
        ))}
      </div>
      {unlinked && (
        <p className="mt-3 text-[13px] text-muted">
          Not linked to a store: {rs(unlinked.net)} from {count(unlinked.orders, mode)} {unlinked.orders === 1 ? 'order' : 'orders'}.
        </p>
      )}
      {showAds && <p className="mt-3 text-[13px] text-muted">Ad spend counts only ad accounts linked to a store.</p>}
    </Panel>
  );
}
