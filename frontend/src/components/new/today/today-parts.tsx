'use client';

/**
 * Shared parts of the new design's Today screens (owner, agent and every
 * other person). Styles: app/design-new-kit.css (`nk-`) and
 * app/design-new-today2.css (`nkt-`).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useSocket } from '@/context/socket-context';
import { getActiveTimeZone } from '@/lib/utils';
import type { LaneCounts } from '@/lib/couriers';

export const BOARD = '/orders/fulfillment';
export const num = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '—' : Math.round(n).toLocaleString('en-US'));
export const sym = (cur: string | null | undefined) => (!cur || cur === 'PKR' ? 'Rs' : cur);
export const short = (v: number) =>
  Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e4 ? `${Math.round(v / 1e3)}K` : num(v);

export function dayLine(): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: getActiveTimeZone() }).format(new Date());
}
/** "14:05" on the tenant clock. */
export function clockOf(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: getActiveTimeZone() }).format(d);
}
/** "12 Dec" on the tenant clock. */
export function dayOf(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: getActiveTimeZone() }).format(d);
}
/** Whole days since an instant (0 = today). */
export function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((Date.now() - t) / 86_400_000));
}

export function Money({ v, cur, size = 32 }: { v: number | null | undefined; cur?: string | null; size?: number }) {
  return (
    <span className="nk-code" style={{ fontSize: size }}>
      <span style={{ fontSize: '0.55em', color: 'var(--nf-muted)', marginRight: 4 }}>{sym(cur)}</span>
      {num(v)}
    </span>
  );
}
export function Card({ title, link, flush, children }: { title?: React.ReactNode; link?: React.ReactNode; flush?: boolean; children: React.ReactNode }) {
  return (
    <section className={`nk-card enter ${flush ? 'nk-flush' : ''}`}>
      {(title || link) && (
        <div className="nk-card-h">
          <h2>{title}</h2>
          {link}
        </div>
      )}
      {children}
    </section>
  );
}
export const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link href={href} className="nk-a">
    {children}
  </Link>
);

export function Head({ name, sub, children }: { name?: string | null; sub?: string; children?: React.ReactNode }) {
  const first = name?.split(' ')[0];
  return (
    <header className="nk-head">
      <div>
        <h1>{first ? `Hi ${first}` : 'Today'}</h1>
        <p>{sub ?? dayLine()}</p>
      </div>
      {children}
    </header>
  );
}

export interface TodoItem {
  n: number | null | undefined;
  tone?: 'stop' | 'wait';
  t: string;
  s?: string;
  href: string;
  /** One store is picked, but this count is the whole workspace's. */
  allStores?: boolean;
}
/** Small mark on a figure that has no store of its own while one store is picked. */
export const AllStores = ({ on }: { on?: boolean }) => (on ? <span className="nkt-tag" style={{ display: 'inline-block', marginLeft: 8 }}>All stores</span> : null);

/** Things that wait, most urgent first. A zero line is not shown. */
export function Todo({
  title,
  items,
  loading,
  empty = 'Nothing waits for you right now.',
}: {
  title: string;
  items: (TodoItem | false | null | undefined)[];
  loading?: boolean;
  empty?: string;
}) {
  const list = items.filter((x): x is TodoItem => !!x && !!x.n && x.n > 0);
  return (
    <Card title={title} flush>
      {loading && list.length === 0 ? (
        <div className="nk-empty">
          <div className="nk-skel" style={{ height: 46 }} />
        </div>
      ) : list.length === 0 ? (
        <p className="nk-empty">{empty}</p>
      ) : (
        list.map((x) => (
          <Link key={x.t} href={x.href} className="nk-li">
            <span className={`nk-count ${x.tone ?? ''}`}>{x.n! > 999 ? '999+' : x.n}</span>
            <span className="grow">
              <b>
                {x.t}
                <AllStores on={x.allStores} />
              </b>
              {x.s && <small>{x.s}</small>}
            </span>
            <ChevronRight size={20} />
          </Link>
        ))
      )}
    </Card>
  );
}

/** The parcel route with live counts: the same stops as on Orders. */
export function Flow({ lanes, link = (h) => h }: { lanes: LaneCounts | null; link?: (href: string) => string }) {
  const stops: [string, number | undefined, string][] = [
    ['Confirm', lanes?.toBook.awaiting, `${BOARD}?lane=unfulfilled&conf=unconfirmed`],
    ['Book', lanes?.toBook.confirmed, `${BOARD}?lane=unfulfilled&conf=confirmed`],
    ['On the way', lanes?.inFlight.total, `${BOARD}?lane=in_flight`],
    ['Delivered', lanes?.delivered.total, `${BOARD}?lane=delivered`],
  ];
  const help = lanes?.needsAttention.total ?? 0;
  const advice = lanes?.needsAttention.shipperAdvice ?? 0;
  return (
    <Card title="Parcels" link={<A href={link(BOARD)}>Orders</A>} flush>
      <div className="nk-flow">
        {stops.map(([label, n, href]) => (
          <Link key={label} href={link(href)}>
            <b>{n == null ? '—' : n > 9999 ? short(n) : num(n)}</b>
            <i />
            <span>{label}</span>
          </Link>
        ))}
      </div>
      {help > 0 && (
        <Link href={link(`${BOARD}?lane=needs_attention`)} className="nk-branch">
          <span style={{ flex: 1 }}>
            {num(help)} need help
            {advice > 0 && <span style={{ fontWeight: 500 }}> · couriers ask about {num(advice)}</span>}
          </span>
          <ChevronRight size={20} />
        </Link>
      )}
    </Card>
  );
}

/** Rows of "name · bar · count" (parcels per courier and the like). */
export function Bars({ rows }: { rows: { key: string; label: string; n: number; note?: string | null }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <div className="nkt-bars">
      {rows.map((r) => (
        <div key={r.key} className="nkt-bar-row">
          <span className="nkt-bar-l nk-cut">
            {r.label}
            {r.note && <small>{r.note}</small>}
          </span>
          <span className="nkt-bar">
            <b style={{ width: `${Math.max(3, (r.n / max) * 100)}%` }} />
          </span>
          <span className="nk-code nkt-bar-n">{num(r.n)}</span>
        </div>
      ))}
    </div>
  );
}

// ── data: every section loads on its own and fails on its own ──────────────

export interface Loaded<T> {
  data: T | null;
  /** The first answer (or failure) has arrived: stop the skeleton. */
  done: boolean;
  failed: boolean;
  reload: () => void;
}
/**
 * One section's data. `fn` must be stable (module-level or useCallback).
 * A failure leaves the last good data in place and never throws, so one broken
 * call cannot blank the page. `enabled=false` = the person or the workspace
 * does not have this part: nothing is fetched.
 */
export function useLoaded<T>(fn: () => Promise<T>, enabled = true): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [done, setDone] = useState(!enabled);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);
  const reload = useCallback(() => {
    if (!enabled) return;
    const id = ++seq.current;
    fn()
      .then((d) => {
        if (id !== seq.current) return;
        setData(d);
        setFailed(false);
      })
      .catch(() => {
        if (id === seq.current) setFailed(true);
      })
      .finally(() => {
        if (id === seq.current) setDone(true);
      });
  }, [fn, enabled]);
  useEffect(() => {
    reload();
    const counter = seq;
    return () => {
      counter.current++;
    };
  }, [reload]);
  return { data, done, failed, reload };
}

/** Quiet refresh: every `everyMs`, on the given socket events (coalesced) and after a reconnect. */
export function useLive(reload: () => void, events: readonly string[], everyMs = 90_000) {
  const { on, reconnectSeq } = useSocket();
  const ref = useRef(reload);
  ref.current = reload;
  useEffect(() => {
    const t = setInterval(() => ref.current(), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const bump = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => ref.current(), 2000);
    };
    const offs = events.map((e) => on(e, bump));
    return () => {
      offs.forEach((o) => o?.());
      if (timer) clearTimeout(timer);
    };
  }, [on, events]);
  const seen = useRef(reconnectSeq);
  useEffect(() => {
    if (reconnectSeq === seen.current) return;
    seen.current = reconnectSeq;
    ref.current();
  }, [reconnectSeq]);
}

/** A soft line when a section could not be read. */
export const Failed = ({ what }: { what: string }) => <p className="nk-empty">Could not load {what}. It will try again by itself.</p>;
