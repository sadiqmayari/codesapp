'use client';

/**
 * Abandoned carts in the NEW design. The page owns the list, the search, the
 * outcomes and the create-order dialog; this file only draws them.
 */
import { useState } from 'react';
import { WOO_CARTS_HINT, usePlatformName } from '@/lib/platform';
import { ExternalLink, Loader2, MessageCircle, MoreVertical, Phone, RefreshCw, RotateCcw, Search, ShoppingCart, ThumbsDown, UserCheck, X } from 'lucide-react';
import { cartLines, type AbandonedCheckout, type AbandonedOutcome, type AbandonedStats } from '@/lib/orders';
import { fmtDateTime } from '@/lib/utils';
import { Dropdown, type DropdownItem } from '@/components/ui/dropdown';
import { StorePill } from '@/components/store-pill';
import { Rs, num, sym } from '@/components/new/money/parts';

export type CartLane = 'new' | 'contacted' | 'not_interested';
export type CartSort = 'best' | 'value' | 'new';

const LANES: Array<[CartLane, string]> = [['new', 'To call'], ['contacted', 'Contacted'], ['not_interested', 'Not interested']];
const DAY = 24;
const hours = (iso: string) => Math.max(0, (Date.now() - new Date(iso).getTime()) / 3_600_000) || 0;
const ago = (iso: string) => {
  const h = hours(iso);
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min ago`;
  if (h < DAY) return `${Math.floor(h)} h ago`;
  const d = Math.floor(h / DAY);
  return `${d} day${d === 1 ? '' : 's'} ago`;
};

export interface CartsVm {
  rows: AbandonedCheckout[]; // already in the chosen lane and order
  counts: Record<CartLane, number>;
  stats: AbandonedStats | null;
  valueAtRisk: number;
  cur: string | null;
  loading: boolean;
  error: string | null;
  lane: CartLane;
  setLane: (l: CartLane) => void;
  sort: CartSort;
  setSort: (s: CartSort) => void;
  searchInput: string;
  setSearchInput: (v: string) => void;
  search: string;
  reload: () => void;
  selected: Set<number>;
  setSelected: (s: Set<number>) => void;
  toggleOne: (id: number) => void;
  sending: Record<number, boolean>;
  sendMessage: (id: number) => void;
  markOutcome: (ids: number[], outcome: AbandonedOutcome | null) => void;
  busyOutcome: boolean;
  isAdmin: boolean;
  agents: Array<{ id: number; name: string }>;
  assign: (id: number, userId: number | null) => void;
  openOrder: (r: AbandonedCheckout) => void;
}

export function CartsNew(vm: CartsVm) {
  const { rows, stats, cur, lane, selected } = vm;
  const fresh = rows.filter((r) => hours(r.createdAt) < DAY);
  const week = rows.filter((r) => hours(r.createdAt) >= DAY && hours(r.createdAt) < DAY * 7);
  const old = rows.filter((r) => hours(r.createdAt) >= DAY * 7);
  const grouped = lane === 'new' && vm.sort === 'best' && !vm.search;
  const pick = (list: AbandonedCheckout[]) => vm.setSelected(new Set(list.map((r) => r.id)));
  const ids = Array.from(selected);

  const group = (title: string, list: AbandonedCheckout[], pickAll?: boolean) =>
    list.length ? (
      <section key={title}>
        <div className="nko-ch">
          <h2>{title}</h2>
          <span className="nko-muted">{list.length}</span>
          {pickAll ? <button type="button" className="nk-a ml-auto" onClick={() => pick(list)}>Pick all {list.length}</button> : null}
        </div>
        <div className="nko-carts">{list.map((r) => <Cart key={r.id} r={r} vm={vm} />)}</div>
      </section>
    ) : null;

  return (
    <div className="nko-page embedded">
      <div className="nko-head">
        <div className="nko-grow">
          <h1>Left their cart</h1>
          <p>People who stopped before paying. The sooner you call, the more come back.</p>
        </div>
        <button type="button" className="nko-ib paper" aria-label="Refresh" onClick={vm.reload} disabled={vm.loading}>
          <RefreshCw size={19} className={vm.loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {stats ? (
        <section className="nko-card pad enter">
          <p className="nkm-lbl">Waiting in carts</p>
          <p className="nk-hero nkm-hero"><small>{sym(cur)}</small>{num(Math.round(vm.valueAtRisk))}</p>
          <p className="nkm-say">
            {vm.counts.new === 0 ? 'No cart is waiting for a call.' : `${vm.counts.new} cart${vm.counts.new === 1 ? '' : 's'} to call.`}{' '}
            {stats.recordedRecent === 0 ? null : stats.recovered > 0 ? (
              <><b>{stats.recovered} of {stats.recordedRecent}</b> came back in the last 30 days and brought <b>{sym(cur)} {num(stats.recoveredRevenue)}</b>.</>
            ) : (
              <>None of the {stats.recordedRecent} carts of the last 30 days came back yet.</>
            )}
          </p>
        </section>
      ) : null}

      <div className="nko-tools">
        <div className="nko-scrollx">
          <div className="nko-seg" role="group" aria-label="Carts">
            {LANES.map(([k, l]) => (
              <button key={k} type="button" aria-pressed={lane === k} onClick={() => { vm.setLane(k); vm.setSelected(new Set()); }}>
                {l} {vm.counts[k]}
              </button>
            ))}
          </div>
        </div>
        <label className="nko-find">
          <Search size={18} aria-hidden="true" />
          <input value={vm.searchInput} onChange={(e) => vm.setSearchInput(e.target.value)} placeholder="Name, phone, email or product" aria-label="Find a cart" />
          {vm.searchInput ? <button type="button" aria-label="Clear" onClick={() => vm.setSearchInput('')}><X size={18} /></button> : null}
        </label>
        <select className="nko-sel" aria-label="Order the list by" value={vm.sort} onChange={(e) => vm.setSort(e.target.value as CartSort)}>
          <option value="best">Best chance first</option>
          <option value="value">Highest value</option>
          <option value="new">Newest</option>
        </select>
      </div>

      {vm.loading ? (
        <div className="nko-card pad flex justify-center py-14"><Loader2 size={28} className="animate-spin nko-muted" /></div>
      ) : vm.error ? (
        <div className="nko-note stop">
          <span className="nko-grow">{vm.error}</span>
          <button type="button" className="font-bold underline" onClick={vm.reload}>Try again</button>
        </div>
      ) : rows.length === 0 ? (
        <Nothing vm={vm} />
      ) : grouped ? (
        <>
          {group('Call now, they just left', fresh)}
          {group('This week', week)}
          {group('Older than 7 days', old, true)}
        </>
      ) : (
        group(vm.search ? `Found for "${vm.search}"` : LANES.find(([k]) => k === lane)![1], rows, true)
      )}

      {ids.length > 0 ? (
        <><div className="h-16" aria-hidden="true" /><div className="nko-bulk animate-rise" role="region" aria-label="Picked carts">
          <b>{ids.length} picked</b>
          {lane !== 'contacted' ? <button type="button" disabled={vm.busyOutcome} onClick={() => vm.markOutcome(ids, 'contacted')}>Contacted</button> : null}
          {lane !== 'not_interested' ? (
            <button type="button" disabled={vm.busyOutcome} onClick={() => vm.markOutcome(ids, 'not_interested')}>Not interested</button>
          ) : null}
          {lane !== 'new' ? <button type="button" disabled={vm.busyOutcome} onClick={() => vm.markOutcome(ids, null)}>Back to call</button> : null}
          <button type="button" className="x" aria-label="Clear the picks" onClick={() => vm.setSelected(new Set())}><X size={18} /></button>
        </div></>
      ) : null}
    </div>
  );
}

function Cart({ r, vm }: { r: AbandonedCheckout; vm: CartsVm }) {
  const [all, setAll] = useState(false);
  const lines = cartLines(r);
  const shown = all ? lines : lines.slice(0, 2);
  const name = r.contactName || r.phone || r.email || 'No name';
  const h = hours(r.createdAt);
  const cur = r.currency ?? vm.cur;
  const sending = !!vm.sending[r.id];
  const menu: DropdownItem[] = [
    ...(vm.lane !== 'contacted' ? [{ key: 'c', label: 'Mark contacted', icon: UserCheck, onSelect: () => vm.markOutcome([r.id], 'contacted') }] : []),
    ...(vm.lane !== 'not_interested' ? [{ key: 'n', label: 'Not interested', icon: ThumbsDown, onSelect: () => vm.markOutcome([r.id], 'not_interested') }] : []),
    ...(vm.lane !== 'new' ? [{ key: 'b', label: 'Back to call', icon: RotateCcw, onSelect: () => vm.markOutcome([r.id], null) }] : []),
    ...(r.recoveryUrl ? [{ key: 'u', label: 'Open their cart link', icon: ExternalLink, onSelect: () => window.open(r.recoveryUrl!, '_blank', 'noopener,noreferrer') }] : []),
  ];
  return (
    <article className="nko-cart" data-on={vm.selected.has(r.id) || undefined}>
      <div className="flex items-start gap-3">
        <label className="nko-ctick">
          <input type="checkbox" checked={vm.selected.has(r.id)} onChange={() => vm.toggleOne(r.id)} aria-label={`Pick the cart of ${name}`} />
        </label>
        <span className="nko-grow">
          <b className="nko-cname">{name}</b>
          <span className="nko-cmeta">
            <span className={`nko-tag ${h < DAY ? 'go' : h < DAY * 7 ? 'wait' : ''}`} title={fmtDateTime(r.createdAt)}>{ago(r.createdAt)}</span>
            {r.city ? <span>{r.city}</span> : null}
            {r.storeLabel ? <StorePill storeId={r.storeId} label={r.storeLabel} size="xs" /> : null}
          </span>
        </span>
        {r.totalPrice && r.totalPrice > 0 ? <Rs v={r.totalPrice} cur={cur} size={28} /> : <span className="nko-muted text-[14px]">No price</span>}
      </div>

      <ul className="nko-clines">
        {shown.map((l, i) => (
          <li key={i}>
            <span className="nk-code">{l.qty} ×</span>
            <span className="nko-grow">{l.title}</span>
            {l.price ? <span className="nko-muted nk-code">{num(Number(l.price))}</span> : null}
          </li>
        ))}
        {!lines.length ? <li className="nko-muted">The store did not send the items.</li> : null}
        {lines.length > 2 ? (
          <li><button type="button" className="nk-a" onClick={() => setAll((v) => !v)}>{all ? 'Show less' : `${lines.length - 2} more`}</button></li>
        ) : null}
      </ul>

      <p className="nko-ccontact">
        {!r.phone ? <span>No phone</span> : name === r.phone ? null : <a href={`tel:${r.phone}`}>{r.phone}</a>}
        {r.email ? <a href={`mailto:${r.email}`} className="nko-cut">{r.email}</a> : null}
      </p>
      {vm.isAdmin ? (
        <label className="nko-cwho">
          <span>For</span>
          <select value={r.assignedUserId ?? ''} onChange={(e) => vm.assign(r.id, e.target.value ? Number(e.target.value) : null)} aria-label={`Who follows up ${name}`}>
            <option value="">Nobody yet</option>
            {r.assignedUserId && !vm.agents.some((a) => a.id === r.assignedUserId) ? <option value={r.assignedUserId}>{r.assignedName ?? 'Someone'}</option> : null}
            {vm.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
      ) : r.assignedName ? <p className="nko-ccontact"><span>For {r.assignedName}</span></p> : null}

      <div className="nko-cacts">
        <button type="button" className="nko-btn sm go grow" onClick={() => vm.openOrder(r)}>Make order</button>
        <button type="button" className="nko-btn sm grow" onClick={() => vm.sendMessage(r.id)} disabled={sending} title="Sends your cart message on WhatsApp and marks the cart contacted">
          {sending ? <Loader2 size={17} className="animate-spin" /> : <MessageCircle size={17} />} {sending ? 'Sending' : 'Message'}
        </button>
        {r.phone ? <a className="nko-ib paper" href={`tel:${r.phone}`} aria-label={`Call ${name}`}><Phone size={18} /></a> : null}
        {menu.length ? <Dropdown label={`More for ${name}`} items={menu} trigger={<span className="nko-ib paper"><MoreVertical size={18} /></span>} /> : null}
      </div>
    </article>
  );
}

function Nothing({ vm }: { vm: CartsVm }) {
  const { stats, lane, search } = vm;
  const platform = usePlatformName();
  if (search) {
    return (
      <div className="nko-card pad flex flex-col items-center gap-3 py-12 text-center">
        <p className="text-[17px] font-bold">No cart matches &ldquo;{search}&rdquo;.</p>
        <button type="button" className="nko-btn sm" onClick={() => vm.setSearchInput('')}>Clear the search</button>
      </div>
    );
  }
  // Never captured a single cart: almost always a missing webhook.
  if (lane === 'new' && stats && stats.everRecorded === 0 && stats.webhookPath) {
    return (
      <div className="nko-note wait flex-col">
        <b>No cart has reached CodesApp yet.</b>
        {platform === 'WooCommerce' ? <p>{WOO_CARTS_HINT}</p> : <>
        <p>In Shopify open Settings, Notifications, Webhooks. Add <b>Checkout creation</b> and <b>Checkout update</b> (JSON), both to this address:</p>
        <code className="w-full break-all rounded bg-surface px-3 py-2 text-[14px]">{typeof window === 'undefined' ? '' : window.location.origin}{stats.webhookPath}</code>
        </>}
      </div>
    );
  }
  return (
    <div className="nko-card pad flex flex-col items-center gap-2 py-12 text-center">
      <ShoppingCart size={30} className="nko-muted" />
      <p className="text-[17px] font-bold">
        {lane === 'new' ? 'No cart is waiting for a call.' : lane === 'contacted' ? 'No cart is marked contacted.' : 'No cart is marked not interested.'}
      </p>
    </div>
  );
}
