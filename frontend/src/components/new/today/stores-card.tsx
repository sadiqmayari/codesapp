'use client';

/** Store switch + "Your stores" card of the new Today. Only drawn with 2 or more stores. */
import Link from 'next/link';
import { deltaPct } from '@/lib/dashboard';
import { storeColor } from '@/lib/store-colors';
import { withStore, type DashboardStore } from '@/lib/use-dashboard-store';
import { PHONE_TABLE_MAX, StoresTable } from '@/components/dashboard/stores-table';
import type { StoreCompareRow } from '@/components/dashboard/use-store-compare';
import { BOARD, Card, Money, num, sym } from './today-parts';

const Dot = ({ id }: { id: number }) => <i className="nkt-sdot" style={{ background: storeColor(id).solid }} aria-hidden="true" />;

export function StoreSwitch({ store }: { store: DashboardStore }) {
  const { stores, storeId, setStoreId } = store;
  if (stores.length < 2) return null;
  if (stores.length > 3) {
    return (
      <select className="nkt-ssel" aria-label="Store" value={storeId ?? ''} onChange={(e) => setStoreId(Number(e.target.value) || null)}>
        <option value="">All stores</option>
        {stores.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
    );
  }
  return (
    <div className="nk-seg nkt-sseg" role="group" aria-label="Store">
      <button type="button" aria-pressed={storeId == null} onClick={() => setStoreId(null)}>
        All
      </button>
      {stores.map((s) => (
        <button key={s.id} type="button" aria-pressed={storeId === s.id} onClick={() => setStoreId(s.id)} title={s.label}>
          <Dot id={s.id} />
          <span className="nk-cut">{s.label}</span>
        </button>
      ))}
    </div>
  );
}

function Row({ label, v, href, tone }: { label: string; v: string | undefined; href?: string; tone?: string }) {
  const body = (
    <>
      <span>{label}</span>
      {v === undefined ? <span className="nk-skel nkt-sskel" /> : <b className={`nk-code ${tone ?? ''}`}>{v}</b>}
    </>
  );
  return href ? (
    <Link href={href} className="nkt-srow">
      {body}
    </Link>
  ) : (
    <div className="nkt-srow">{body}</div>
  );
}
const show = (v: number | null | undefined, f: (n: number) => string = num) => (v === undefined ? undefined : v === null ? '—' : f(v));

export function StoresCard({
  rows,
  unlinked,
  showAds,
  couriers,
  cur,
  chip,
  long,
  onOpen,
}: {
  rows: StoreCompareRow[];
  unlinked: { net: number; orders: number } | null;
  showAds: boolean;
  couriers: boolean;
  cur: string | null;
  chip: string;
  long: string;
  onOpen: (id: number) => void;
}) {
  const rs = (n: number) => `${sym(cur)} ${num(n)}`;
  const top = Math.max(1, ...rows.map((r) => r.net ?? 0));
  const table = rows.length <= PHONE_TABLE_MAX;
  return (
    <Card title={`Your stores ${long}`}>
      {table && <StoresTable rows={rows} showAds={showAds} couriers={couriers} money={sym(cur)} chip={chip} onOpen={onOpen} />}
      <div className={`nkt-stores ${table ? 'nkt-wide' : ''}`}>
        {rows.map((r) => {
          const d = deltaPct(r.net, r.netPrev);
          return (
            <div key={r.id} className="nkt-store">
              <h3>
                <Dot id={r.id} />
                <span className="nk-cut" title={r.label}>{r.label}</span>
              </h3>
              {r.net === undefined ? <div className="nk-skel" style={{ height: 38 }} /> : <Money v={r.net} cur={cur} size={38} />}
              <p className="nk-sm">
                {d != null && (
                  <span className={d < 0 ? 'nk-down' : 'nk-up'}>
                    {d < 0 ? '▼' : '▲'} {Math.abs(d)}%{' '}
                  </span>
                )}
                <span className="nk-muted">{d != null ? chip : 'net sales'}</span>
              </p>
              <div className="nkt-sbar" aria-hidden="true">
                <b style={{ width: `${(Math.max(0, r.net ?? 0) / top) * 100}%`, background: storeColor(r.id).solid }} />
              </div>
              <Row label="Orders" v={show(r.orders)} />
              <Row label="To confirm" v={show(r.toConfirm)} href={withStore(`${BOARD}?lane=unfulfilled&conf=unconfirmed`, r.id)} />
              {couriers && (
                <>
                  <Row label="Ready to book" v={show(r.toBook)} href={withStore(`${BOARD}?lane=unfulfilled&conf=confirmed`, r.id)} />
                  <Row label="Delivered" v={show(r.deliveryRate, (n) => `${Math.round(n)}%`)} />
                  <Row label="Cash with couriers" v={show(r.cod, rs)} />
                </>
              )}
              {showAds && <Row label="Ad spend" v={show(r.adSpend, rs)} />}
              <button type="button" className="nkt-btn2 nkt-sopen" onClick={() => onOpen(r.id)} aria-label={`Open ${r.label}`}>
                Open
              </button>
            </div>
          );
        })}
      </div>
      {unlinked && (
        <p className="nk-muted nk-sm" style={{ marginTop: 12 }}>
          Not linked to a store: {rs(unlinked.net)} from {num(unlinked.orders)} {unlinked.orders === 1 ? 'order' : 'orders'}.
        </p>
      )}
      {couriers && <p className="nk-muted nk-sm" style={{ marginTop: unlinked ? 2 : 12 }}>Delivered counts parcels old enough to be settled.</p>}
      {showAds && <p className="nk-muted nk-sm">Ad spend counts only ad accounts linked to a store.</p>}
    </Card>
  );
}
