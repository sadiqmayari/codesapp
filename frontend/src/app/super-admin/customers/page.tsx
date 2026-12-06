'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft, ChevronRight, Download, Loader2, RefreshCw, Search, Users, ShoppingBag,
  Repeat, Undo2, Wallet, Building2, X, ArrowUp, ArrowDown, Trash2,
} from 'lucide-react';
import { ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/utils';
import { formatMoney } from '@/lib/money';
import { useLatestRequest, useSearchBox, useUrlFilters } from '@/lib/use-list-query';
import { ConfirmDialog } from '@/components/ui/modal';
import { useToast } from '@/components/toast';
import {
  listAdminCustomers, getCustomerStats, listCustomerTenants, getCustomerPerson, eraseCustomer,
  getRebuildStatus, startRebuild, downloadAdminCustomersCsv,
  type AdminCustomer, type CustomerStats, type CustomerTenant, type CustomerPerson, type RebuildState,
} from '@/lib/admin-customers';
import { SaCard, SaAvatar, SaPageHeader, SaTile } from '../_components/sa-ui';

export const dynamic = 'force-dynamic';

const DEFAULTS = {
  q: '', companyId: '', deleted: '', hasOrders: '', returns: '', city: '',
  lastOrderFrom: '', lastOrderTo: '', sort: 'ltv', dir: '', page: '1', limit: '25',
};

const money = (v: number | null | undefined, cur?: string | null) =>
  v == null || !cur && !v ? '—' : formatMoney(v, cur);
const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v * 100)}%`);
const plus = (ph: string) => (ph.startsWith('+') ? ph : `+${ph}`);
const rate = (ret: number, kept: number) => (kept + ret > 0 ? ret / (kept + ret) : null);

function moneyList(list: Array<{ currency: string | null; net: number }>) {
  if (!list.length) return '—';
  return list.slice(0, 2).map((b) => formatMoney(b.net, b.currency)).join(' · ') + (list.length > 2 ? ` +${list.length - 2}` : '');
}

export default function SuperAdminCustomersPage() {
  const router = useRouter();
  const toast = useToast();
  const { values: f, set, clearAll, activeCount, ready } = useUrlFilters(DEFAULTS);
  const [input, setInput] = useSearchBox(f.q, ready, (q) => set({ q }));
  const [cityInput, setCityInput] = useSearchBox(f.city, ready, (city) => set({ city }));
  const [rows, setRows] = useState<AdminCustomer[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<CustomerStats | null>(null);
  const [tenants, setTenants] = useState<CustomerTenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [person, setPerson] = useState<string | null>(null);
  const runList = useLatestRequest();
  const runStats = useLatestRequest();

  const page = Math.max(1, Number(f.page) || 1);
  const limit = Number(f.limit) || 25;
  const filters = { q: f.q, companyId: f.companyId, deleted: f.deleted, hasOrders: f.hasOrders, returns: f.returns, city: f.city, lastOrderFrom: f.lastOrderFrom, lastOrderTo: f.lastOrderTo };
  const filterKey = JSON.stringify(filters);

  const onAuth = useCallback((e: unknown) => {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
      router.replace('/super-admin/login');
      return true;
    }
    return false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await runList((signal) => listAdminCustomers({ ...filters, sort: f.sort, dir: f.dir, page, limit }, signal));
      if (data === undefined) return;
      setRows(data.items);
      setTotal(data.meta.total);
      setLoading(false);
    } catch (e) {
      if (onAuth(e)) return;
      setError(e instanceof ApiError ? e.userMessage : 'Failed to load customers');
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, f.sort, f.dir, page, limit]);

  const loadStats = useCallback(async () => {
    try {
      const s = await runStats((signal) => getCustomerStats(filters, signal));
      if (s !== undefined) setStats(s);
    } catch (e) {
      onAuth(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);
  useEffect(() => {
    if (ready) void loadStats();
  }, [ready, loadStats]);
  useEffect(() => {
    listCustomerTenants().then(setTenants).catch(() => undefined);
  }, []);

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const from = total ? (page - 1) * limit + 1 : 0;
  const to = Math.min(total, page * limit);

  const sortBy = (key: string) => {
    if (f.sort === key) set({ dir: f.dir === 'asc' ? 'desc' : 'asc' });
    else set({ sort: key, dir: '' });
  };
  const SortTh = ({ k, label, n }: { k: string; label: string; n?: boolean }) => {
    const on = f.sort === k;
    const asc = on && (f.dir === 'asc' || (!f.dir && k === 'name'));
    return (
      <th className={n ? 'n' : undefined}>
        <button type="button" onClick={() => sortBy(k)} style={{ all: 'unset', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 3, color: on ? 'var(--sa-fg)' : undefined }}>
          {label}
          {on && (asc ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
        </button>
      </th>
    );
  };

  const doExport = async () => {
    setExporting(true);
    try {
      const r = await downloadAdminCustomersCsv({ ...filters, sort: f.sort, dir: f.dir });
      if (r.truncated) toast.info(`Exported the first ${r.rows.toLocaleString()} rows. Narrow the filters to get the rest.`);
      else toast.success(`Exported ${r.rows.toLocaleString()} customers.`);
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      toast.error(status === 429 ? 'Too many exports. Try again in a few minutes.' : 'Could not export the CSV.');
    } finally {
      setExporting(false);
    }
  };

  const chip = (on: boolean, label: string, patch: Partial<typeof DEFAULTS>) => (
    <button type="button" className={`sa-btn${on ? ' primary' : ''}`} style={{ padding: '6px 11px', fontSize: 12.5 }} onClick={() => set(patch)}>
      {label}
    </button>
  );
  const filtered = activeCount(['sort', 'dir', 'limit']) > 0;

  return (
    <div className="sa-content">
      <SaPageHeader
        title="Customer registry"
        subtitle="Every customer known to a CodesApp workspace, one row per workspace. Rows stay after a workspace is deleted."
        actions={
          <>
            <RebuildButton onDone={() => { void load(); void loadStats(); }} />
            <button className="sa-btn" onClick={doExport} disabled={exporting}>
              {exporting ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
              Export CSV
            </button>
          </>
        }
      />

      <div className="sa-kpis">
        <SaTile label="People" icon={Users} value={stats ? stats.people.toLocaleString() : '—'} foot={stats ? `${stats.rows.toLocaleString()} workspace rows` : undefined} />
        <SaTile label="With orders" icon={ShoppingBag} tone="green" value={stats ? stats.withOrders.toLocaleString() : '—'} foot={stats && stats.rows ? `${pct(stats.withOrders / stats.rows)} of rows` : undefined} />
        <SaTile label="Repeat buyers" icon={Repeat} tone="info" value={stats ? stats.repeat.toLocaleString() : '—'} foot={stats && stats.withOrders ? `${pct(stats.repeat / stats.withOrders)} of buyers` : undefined} />
        <SaTile label="Net sales (LTV)" icon={Wallet} tone="green" value={stats ? moneyList(stats.byCurrency) : '—'} foot="After discounts, cancels and returns" />
        <SaTile label="Return rate" icon={Undo2} tone={stats?.returnRate && stats.returnRate > 0.25 ? 'red' : 'amber'} value={stats ? pct(stats.returnRate) : '—'} foot={stats ? `${stats.returnedOrders.toLocaleString()} returned orders` : undefined} />
        <SaTile label="Deleted workspaces" icon={Building2} tone="slate" value={stats ? stats.deletedTenantRows.toLocaleString() : '—'} foot="Rows kept after delete" />
      </div>

      <SaCard bodyClassName="">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: 14, borderBottom: '1px solid var(--sa-border)' }}>
          <div style={{ position: 'relative', flex: '1 1 240px' }}>
            <Search size={16} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--sa-fg-faint)' }} />
            <input
              className="sa-input"
              style={{ paddingLeft: 34, paddingRight: input ? 32 : 12 }}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') setInput(''); }}
              placeholder="Name, phone (0300… works), email, workspace or order #"
              aria-label="Search customers"
            />
            {input && (
              <button type="button" aria-label="Clear search" onClick={() => setInput('')} style={{ all: 'unset', cursor: 'pointer', position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--sa-fg-faint)' }}>
                <X size={15} />
              </button>
            )}
          </div>
          <select className="sa-select" style={{ width: 'auto', flex: '0 1 220px' }} value={f.companyId} onChange={(e) => set({ companyId: e.target.value })} aria-label="Workspace">
            <option value="">All workspaces</option>
            {tenants.map((t) => (
              <option key={t.id} value={String(t.id)}>{t.name}{t.deleted ? ' (deleted)' : ''} · {t.count.toLocaleString()}</option>
            ))}
          </select>
          <input className="sa-input" style={{ width: 150 }} value={cityInput} onChange={(e) => setCityInput(e.target.value)} placeholder="City" aria-label="City" />
          <label className="sa-muted" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            Last order
            <input type="date" className="sa-input" style={{ width: 145 }} value={f.lastOrderFrom} max={f.lastOrderTo || undefined} onChange={(e) => set({ lastOrderFrom: e.target.value })} aria-label="Last order from" />
            –
            <input type="date" className="sa-input" style={{ width: 145 }} value={f.lastOrderTo} min={f.lastOrderFrom || undefined} onChange={(e) => set({ lastOrderTo: e.target.value })} aria-label="Last order to" />
          </label>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid var(--sa-border)' }}>
          {chip(!f.hasOrders, 'Everyone', { hasOrders: '' })}
          {chip(f.hasOrders === 'yes', 'Has orders', { hasOrders: 'yes' })}
          {chip(f.hasOrders === 'repeat', 'Repeat buyers', { hasOrders: 'repeat' })}
          {chip(f.hasOrders === 'no', 'No orders', { hasOrders: 'no' })}
          <span style={{ width: 1, height: 20, background: 'var(--sa-border)', margin: '0 4px' }} />
          {chip(f.returns === 'yes', 'Has returns', { returns: f.returns === 'yes' ? '' : 'yes' })}
          {chip(f.deleted === 'only', 'Deleted workspaces', { deleted: f.deleted === 'only' ? '' : 'only' })}
          {chip(f.deleted === 'exclude', 'Live workspaces', { deleted: f.deleted === 'exclude' ? '' : 'exclude' })}
          {filtered && (
            <button type="button" className="sa-btn" style={{ marginLeft: 'auto', padding: '6px 11px', fontSize: 12.5 }} onClick={() => { setInput(''); setCityInput(''); clearAll(['sort', 'dir', 'limit']); }}>
              <X size={13} /> Clear filters
            </button>
          )}
        </div>

        {error && <div className="sa-alert-error" style={{ margin: 14 }}>{error}</div>}

        <div className="sa-table-wrap">
          <table className="sa-table" style={{ minWidth: 980 }}>
            <thead>
              <tr>
                <SortTh k="name" label="Customer" />
                <th>Workspace</th>
                <th>City</th>
                <SortTh k="orders" label="Orders" n />
                <SortTh k="returns" label="Returns" n />
                <SortTh k="ltv" label="Net LTV" n />
                <th className="n">AOV</th>
                <SortTh k="recent" label="Last order" />
                <SortTh k="seen" label="Last chat" />
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 9 }).map((__, j) => (
                      <td key={j}><span style={{ display: 'block', height: 12, borderRadius: 6, background: 'var(--sa-surface-2)', width: j === 0 ? 160 : 60 }} /></td>
                    ))}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: 44 }}>
                    <div style={{ fontWeight: 600 }}>{filtered ? 'No customers match these filters' : 'No customers yet'}</div>
                    <div className="sa-faint" style={{ fontSize: 12.5, marginTop: 4 }}>
                      {filtered ? 'Try a shorter search or clear the filters.' : 'Customers appear as workspaces chat with people and sync orders.'}
                    </div>
                    {filtered && (
                      <button type="button" className="sa-btn" style={{ marginTop: 12 }} onClick={() => { setInput(''); setCityInput(''); clearAll(['sort', 'dir', 'limit']); }}>Clear filters</button>
                    )}
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const rr = rate(r.returned_count, r.orders_count);
                  return (
                    <tr key={r.id} onClick={() => setPerson(r.phone)} style={{ cursor: 'pointer', opacity: loading ? 0.6 : 1 }}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <SaAvatar label={r.name || r.phone} />
                          <span style={{ minWidth: 0 }}>
                            <span style={{ fontWeight: 600, display: 'block' }}>{r.name || 'No name'}</span>
                            <span className="sub sa-mono">{plus(r.phone)}</span>
                            {r.email && <span className="sub" style={{ display: 'block' }}>{r.email}</span>}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span>{r.origin_company_name}</span>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 3 }}>
                          {r.origin_company_deleted_at && <span className="sa-pill crit">Deleted</span>}
                          {(r.tenants_count ?? 1) > 1 && <span className="sa-pill info">In {r.tenants_count} workspaces</span>}
                          {r.contact_status === 'blocked' && <span className="sa-pill warn">Blocked</span>}
                          {r.opted_out_at && <span className="sa-pill slate">Opted out</span>}
                        </div>
                      </td>
                      <td className="sa-muted">{r.city || '—'}</td>
                      <td className="n">{r.orders_count.toLocaleString()}</td>
                      <td className="n">
                        {r.returned_count ? (
                          <span style={{ color: rr != null && rr >= 0.3 ? 'var(--sa-crit)' : undefined }}>
                            {r.returned_count} <span className="sub">({pct(rr)})</span>
                          </span>
                        ) : <span className="sa-faint">0</span>}
                      </td>
                      <td className="n" style={{ fontWeight: 600 }}>{money(r.total_order_value, r.currency)}</td>
                      <td className="n sa-muted">{r.orders_count ? money(r.avg_order_value, r.currency) : '—'}</td>
                      <td>
                        {r.last_order_at ? (
                          <>
                            <span style={{ display: 'block' }}>{r.last_order_name || '—'}</span>
                            <span className="sub">{fmtDate(r.last_order_at)}</span>
                          </>
                        ) : '—'}
                      </td>
                      <td className="sa-muted">{r.last_seen_at ? fmtDate(r.last_seen_at) : '—'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, borderTop: '1px solid var(--sa-border)', padding: '12px 16px', fontSize: 13 }} className="sa-muted">
          <span>{total ? `Showing ${from.toLocaleString()}–${to.toLocaleString()} of ${total.toLocaleString()}` : '0 customers'}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <select className="sa-select" style={{ width: 'auto' }} value={f.limit} onChange={(e) => set({ limit: e.target.value })} aria-label="Rows per page">
              {['25', '50', '100'].map((n) => <option key={n} value={n}>{n} / page</option>)}
            </select>
            <button className="sa-btn" onClick={() => set({ page: String(page - 1) })} disabled={page <= 1}>
              <ChevronLeft size={14} /> Prev
            </button>
            <span className="sa-mono">{page} / {totalPages}</span>
            <button className="sa-btn" onClick={() => set({ page: String(page + 1) })} disabled={page >= totalPages}>
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </SaCard>

      {person && (
        <PersonSheet
          phone={person}
          onClose={() => setPerson(null)}
          onErased={() => { setPerson(null); void load(); void loadStats(); }}
        />
      )}
    </div>
  );
}

/** Rebuild button: dry run first, then apply; shows live progress. */
function RebuildButton({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [st, setSt] = useState<RebuildState | null>(null);
  const [open, setOpen] = useState(false);
  const busy = st?.status === 'queued' || st?.status === 'running';

  useEffect(() => {
    getRebuildStatus().then(setSt).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => {
      getRebuildStatus()
        .then((s) => {
          setSt(s);
          if (s && s.status === 'done' && !s.dryRun) onDone();
        })
        .catch(() => undefined);
    }, 3000);
    return () => clearInterval(t);
  }, [busy, onDone]);

  const start = async (dryRun: boolean) => {
    try {
      setSt(await startRebuild(dryRun));
      toast.info(dryRun ? 'Checking the registry…' : 'Rebuilding the registry…');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not start the rebuild');
    }
  };

  return (
    <div style={{ position: 'relative' }}>
      <button className="sa-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <RefreshCw size={15} className={busy ? 'animate-spin' : undefined} />
        {busy ? `Rebuilding ${st?.companiesDone ?? 0}/${st?.companiesTotal || '…'}` : 'Rebuild'}
      </button>
      {open && (
        <div className="sa-card" style={{ position: 'absolute', right: 0, top: 'calc(100% + 6px)', width: 'min(340px, 86vw)', zIndex: 30, padding: 14, fontSize: 13 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Recompute every customer</div>
          <p className="sa-muted" style={{ margin: '0 0 10px' }}>
            Re-reads every workspace&apos;s contacts and orders, merges duplicate rows of one person and removes rows no
            contact or order has any more. Deleted workspaces are only merged. Run a check first.
          </p>
          {st && (
            <div className="sa-muted" style={{ background: 'var(--sa-surface-2)', borderRadius: 8, padding: 10, marginBottom: 10 }}>
              <div style={{ fontWeight: 600, color: 'var(--sa-fg)' }}>
                Last {st.dryRun ? 'check' : 'rebuild'}: {st.status === 'done' ? 'finished' : st.status}
              </div>
              <div>{st.companiesDone}/{st.companiesTotal} workspaces · {st.people.toLocaleString()} people · {st.withOrders.toLocaleString()} with orders</div>
              <div>{st.merged.toLocaleString()} duplicates {st.dryRun ? 'to merge' : 'merged'} · {st.pruned.toLocaleString()} orphans {st.dryRun ? 'to remove' : 'removed'}</div>
              {st.error && <div style={{ color: 'var(--sa-crit)' }}>{st.error}</div>}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button className="sa-btn" disabled={busy} onClick={() => start(true)}>Check (no changes)</button>
            <button className="sa-btn primary" disabled={busy} onClick={() => start(false)}>Rebuild</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** One person across every workspace + erase. */
function PersonSheet({ phone, onClose, onErased }: { phone: string; onClose: () => void; onErased: () => void }) {
  const toast = useToast();
  const [p, setP] = useState<CustomerPerson | null>(null);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setP(null);
    setErr('');
    getCustomerPerson(phone).then(setP).catch((e) => setErr(e instanceof ApiError ? e.userMessage : 'Could not load this customer'));
  }, [phone]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !confirm) onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose, confirm]);

  const erase = async () => {
    setBusy(true);
    try {
      const r = await eraseCustomer(phone);
      toast.success(`Erased from ${r.erased} workspace row${r.erased === 1 ? '' : 's'}.`);
      onErased();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not erase');
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };

  return (
    <>
      <div onClick={onClose} className="animate-fade-in" style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.35)', zIndex: 84 }} />
      <aside role="dialog" aria-modal="true" aria-label="Customer" className="animate-slide-in-right" style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: 'min(560px, 100vw)', background: 'var(--sa-surface)', borderLeft: '1px solid var(--sa-border)', zIndex: 85, overflowY: 'auto', boxShadow: '0 10px 40px rgba(0,0,0,.18)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 18px', borderBottom: '1px solid var(--sa-border)', position: 'sticky', top: 0, background: 'var(--sa-surface)' }}>
          <SaAvatar label={p?.name || phone} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 16 }}>{p?.name || 'No name'}</div>
            <div className="sa-mono sa-muted" style={{ fontSize: 12.5 }}>{plus(phone)}{p?.email ? ` · ${p.email}` : ''}{p?.city ? ` · ${p.city}` : ''}</div>
          </div>
          <button className="sa-btn" onClick={onClose} aria-label="Close"><X size={15} /></button>
        </div>

        {err && <div className="sa-alert-error" style={{ margin: 16 }}>{err}</div>}
        {!p && !err && <div className="sa-muted" style={{ padding: 24 }}><Loader2 size={16} className="animate-spin" /></div>}

        {p && (
          <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
              <Stat label="Workspaces" value={String(p.totals.tenants)} />
              <Stat label="Orders kept" value={p.totals.keptOrders.toLocaleString()} />
              <Stat label="Returned" value={`${p.totals.returnedOrders} (${pct(p.totals.returnRate)})`} warn={(p.totals.returnRate ?? 0) >= 0.3} />
              <Stat label="Net LTV" value={moneyList(p.totals.byCurrency)} />
            </div>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 8 }}>By workspace</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {p.tenants.map((t) => (
                  <div key={t.id} style={{ border: '1px solid var(--sa-border)', borderRadius: 10, padding: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 600 }}>{t.origin_company_name}</span>
                      <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {!t.tenant_live && <span className="sa-pill crit">Deleted</span>}
                        {t.contact_status === 'blocked' && <span className="sa-pill warn">Blocked</span>}
                        {t.opted_out_at && <span className="sa-pill slate">Opted out</span>}
                      </span>
                    </div>
                    <div className="sa-muted" style={{ fontSize: 12.5, marginTop: 6, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 4 }}>
                      <span>Kept orders: <b style={{ color: 'var(--sa-fg)' }}>{t.orders_count}</b></span>
                      <span>Returned: <b style={{ color: 'var(--sa-fg)' }}>{t.returned_count}</b></span>
                      <span>Cancelled: <b style={{ color: 'var(--sa-fg)' }}>{t.cancelled_count}</b></span>
                      <span>Net: <b style={{ color: 'var(--sa-fg)' }}>{money(t.total_order_value, t.currency)}</b></span>
                      <span>Gross: {money(t.gross_value, t.currency)}</span>
                      <span>AOV: {t.orders_count ? money(t.avg_order_value, t.currency) : '—'}</span>
                      <span>First order: {t.first_order_at ? fmtDate(t.first_order_at) : '—'}</span>
                      <span>Last order: {t.last_order_at ? `${t.last_order_name ?? ''} ${fmtDate(t.last_order_at)}` : '—'}</span>
                      <span>Known since: {fmtDate(t.first_seen_at)}</span>
                      <span>Last chat: {t.last_seen_at ? fmtDate(t.last_seen_at) : '—'}</span>
                    </div>
                    {t.address && <div className="sa-faint" style={{ fontSize: 12, marginTop: 6 }}>{t.address}{t.city ? `, ${t.city}` : ''}</div>}
                  </div>
                ))}
              </div>
            </div>
            <div style={{ borderTop: '1px solid var(--sa-border)', paddingTop: 14 }}>
              <div style={{ fontWeight: 600 }}>Erase this person</div>
              <p className="sa-muted" style={{ fontSize: 12.5, margin: '4px 0 10px' }}>
                For a data-deletion request. Removes the name, email, address and number from every registry row. The
                workspaces&apos; own contacts and orders are not touched.
              </p>
              <button className="sa-btn danger" onClick={() => setConfirm(true)}><Trash2 size={14} /> Erase from registry</button>
            </div>
          </div>
        )}
      </aside>
      <ConfirmDialog
        open={confirm}
        title="Erase this person?"
        message={`Every registry row for ${plus(phone)} loses its name, email, address and number. This can't be undone.`}
        confirmLabel="Erase"
        danger
        busy={busy}
        onConfirm={erase}
        onCancel={() => setConfirm(false)}
      />
    </>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div style={{ background: 'var(--sa-surface-2)', borderRadius: 10, padding: '10px 12px' }}>
      <div className="sa-faint" style={{ fontSize: 11.5 }}>{label}</div>
      <div style={{ fontWeight: 700, fontSize: 15, color: warn ? 'var(--sa-crit)' : undefined }}>{value}</div>
    </div>
  );
}
