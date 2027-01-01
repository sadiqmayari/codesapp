'use client';

import Link from 'next/link';
import { cn } from '@/lib/utils';
import { deltaPct } from '@/lib/dashboard';
import { storeColor } from '@/lib/store-colors';
import { withStore } from '@/lib/use-dashboard-store';
import type { StoreCompareRow } from './use-store-compare';

/** More stores than this don't fit side by side on a phone: they stay cards. */
export const PHONE_TABLE_MAX = 3;

const BOARD = '/orders/fulfillment';
const full = (v: number) => Math.round(v).toLocaleString('en-US');
const brief = (v: number) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e4 ? `${Math.round(v / 1e3)}K` : full(v));

/** "Your stores" on a phone: one line per figure, one column per store (both designs). */
export function StoresTable({
  rows,
  showAds,
  couriers,
  money,
  chip,
  onOpen,
}: {
  rows: StoreCompareRow[];
  showAds: boolean;
  couriers: boolean;
  /** Currency sign, said once in the line's name. */
  money: string;
  chip: string;
  onOpen: (id: number) => void;
}) {
  const amount = rows.length > 2 ? brief : full;
  const cell = (v: number | null | undefined, f: (n: number) => string = full) =>
    v === undefined ? <span className="inline-block h-4 w-10 animate-pulse rounded bg-line" /> : v === null ? '—' : f(v);
  const line = (label: string, get: (r: StoreCompareRow) => React.ReactNode, href?: string) => (
    <tr key={label} className="border-t border-line">
      <th scope="row" className="py-2.5 pr-2 text-left text-sm font-medium text-muted">{label}</th>
      {rows.map((r) => (
        <td key={r.id} className="py-2.5 pl-2 text-right text-ink">
          {href ? (
            <Link href={withStore(href, r.id)} className="nk-code text-lg font-extrabold tabular-nums underline decoration-line underline-offset-4" aria-label={`${label}, ${r.label}`}>
              {get(r)}
            </Link>
          ) : (
            <span className="nk-code text-lg font-extrabold tabular-nums">{get(r)}</span>
          )}
        </td>
      ))}
    </tr>
  );
  return (
    <table className="w-full table-fixed sm:hidden" data-keep-table>
      <thead>
        <tr>
          <td className={rows.length > 2 ? 'w-[28%]' : 'w-[36%]'} />
          {rows.map((r) => (
            <th key={r.id} scope="col" className="pb-2.5 pl-2 text-right align-bottom text-sm font-extrabold text-ink">
              <span className="mb-1 ml-auto block h-2.5 w-2.5 rounded-full" style={{ background: storeColor(r.id).solid }} aria-hidden="true" />
              <span className="block break-words leading-tight">{r.label}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {line(`Net sales, ${money}`, (r) => cell(r.net, amount))}
        <tr className="border-t border-line">
          <th scope="row" className="py-2.5 pr-2 text-left text-sm font-medium leading-tight text-muted">{chip}</th>
          {rows.map((r) => {
            const d = deltaPct(r.net, r.netPrev);
            return (
              <td key={r.id} className={cn('py-2.5 pl-2 text-right text-sm font-extrabold tabular-nums', d == null ? 'text-muted' : d < 0 ? 'text-red-700 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300')}>
                {r.net === undefined ? cell(undefined) : d == null ? '—' : `${d < 0 ? '▼' : '▲'} ${Math.abs(d)}%`}
              </td>
            );
          })}
        </tr>
        {line('Orders', (r) => cell(r.orders))}
        {line('To confirm', (r) => cell(r.toConfirm), `${BOARD}?lane=unfulfilled&conf=unconfirmed`)}
        {couriers && line('Ready to book', (r) => cell(r.toBook), `${BOARD}?lane=unfulfilled&conf=confirmed`)}
        {couriers && line('Delivered', (r) => cell(r.deliveryRate, (n) => `${Math.round(n)}%`))}
        {couriers && line(`Courier cash, ${money}`, (r) => cell(r.cod, amount))}
        {showAds && line(`Ad spend, ${money}`, (r) => cell(r.adSpend, amount))}
        <tr className="border-t border-line">
          <td />
          {rows.map((r) => (
            <td key={r.id} className="pl-2 pt-3">
              <button type="button" onClick={() => onOpen(r.id)} aria-label={`Open ${r.label}`} className="h-11 w-full rounded-lg bg-sunken text-sm font-bold text-ink">
                Open
              </button>
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}
