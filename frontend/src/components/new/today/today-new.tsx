'use client';

/**
 * Today, new design (lib/design.ts → "new"). Same data and endpoints as the
 * legacy dashboard (modules/dashboard, /analytics/orders, lane counts) — only
 * the screen is new. Every line opens the place where you fix it.
 * Styles: app/design-new-kit.css (`nk-` classes).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, MessageCircle, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { useSocket } from '@/context/socket-context';
import { apiFetch } from '@/lib/api';
import { fulfillmentLaneCounts, type LaneCounts } from '@/lib/couriers';
import { getTodaySummary, type TodaySummary } from '@/lib/attendance';
import { deltaPct, fmtDuration, fmtWait, getLayout, getManager, getMe, getPlanAccess, saveLayout, type ManagerData, type WidgetId, type MeData, type PlanAccess } from '@/lib/dashboard';
import { Switch } from '@/components/ui/switch';
import { SetupChecklist, setupSteps } from '@/components/dashboard/setup-checklist';
import { PlanAccessPanel } from '@/components/dashboard/plan-access';
import { useSalesBasis } from '@/lib/sales-basis';
import { COMPARE_LABEL, PERIODS, compareRangeFor, rangeFor, type PeriodKey } from '@/components/dashboard/manager-home';
import { useDashboardStore, withStore } from '@/lib/use-dashboard-store';
import { useStoreCompare, type StoreSales } from '@/components/dashboard/use-store-compare';
import { StoresCard, StoreSwitch } from './stores-card';
import { A, AllStores, BOARD, Card, Flow, Money, Todo, dayLine, num, short, sym } from './today-parts';
import { DeskToday, DispatchToday, PackerToday } from './today-ops';
import { ContentToday, FinanceToday, HrToday } from './today-office';

// ─────────────────────────────────────────────────────────────── owner ──

interface Kpi {
  value: number;
  prev: number | null;
}
interface OrdersAnalytics {
  currency: string | null;
  kpis: { gross: Kpi; net: Kpi; orders: Kpi; ordersNet: Kpi };
  trend: { bucket: string; net: number; gross: number; orders: number }[];
  /** One row per store (only with 2 or more stores). */
  storeSplit?: StoreSales[];
}

function Columns({ trend: raw, hourly }: { trend: OrdersAnalytics['trend']; hourly: boolean }) {
  // The API sends only hours that had orders. A day is always drawn as 24 slots,
  // so two early orders are two thin bars at the left, not two bars filling the card.
  let trend = raw;
  if (hourly && raw.length > 0) {
    const day = raw[0].bucket.slice(0, 11);
    const tail = raw[0].bucket.slice(13);
    const byHour = new Map(raw.map((t) => [Number(t.bucket.slice(11, 13)), t]));
    if (day.length === 11 && Array.from(byHour.keys()).every((h) => Number.isInteger(h) && h >= 0 && h < 24)) {
      trend = Array.from({ length: 24 }, (_, h) =>
        byHour.get(h) ?? { bucket: `${day}${String(h).padStart(2, '0')}${tail}`, net: 0, gross: 0, orders: 0 });
    }
  }
  const max = Math.max(1, ...trend.map((t) => t.net));
  if (trend.length < 2) return null;
  const hi = trend.reduce((b, t, i) => (t.net > trend[b].net ? i : b), 0);
  const label = (b: string) => {
    if (hourly) {
      const h = Number(b.slice(11, 13));
      return Number.isFinite(h) ? `${h}:00` : b;
    }
    return b.slice(5, 10).split('-').reverse().join('/');
  };
  return (
    <>
      <div className="nk-cols" role="img" aria-label={`Net sales by ${hourly ? 'hour' : 'day'}`}>
        {trend.map((t, i) => (
          <i key={t.bucket} className={i === hi ? 'on' : ''} style={{ height: `${Math.max(2, (t.net / max) * 100)}%` }} title={`${label(t.bucket)} · ${num(t.net)}`} />
        ))}
      </div>
      <div className="nk-cols-x">
        <span>{label(trend[0].bucket)}</span>
        <span>best: {label(trend[hi].bucket)}</span>
        <span>{label(trend[trend.length - 1].bucket)}</span>
      </div>
    </>
  );
}

/** The new Today's cards mapped onto the dashboard's widget ids (GET|PUT /dashboard/layout). Sales always stand on top. */
const LOOK: { id: WidgetId; label: string }[] = [
  { id: 'stores', label: 'Your stores side by side' },
  { id: 'needs', label: 'Waiting for you' },
  { id: 'hero', label: 'Target and worth knowing' },
  { id: 'flow', label: 'Parcels' },
  { id: 'couriers', label: 'Cash with couriers and delivery' },
  { id: 'kpis', label: 'Ads' },
  { id: 'team', label: 'Team' },
  { id: 'plan', label: 'Plan and access' },
];

function OwnerToday() {
  const { user } = useAuth();
  const { on, reconnectSeq } = useSocket();
  const [basis] = useSalesBasis();
  const [period, setPeriod] = useState<PeriodKey>('today');
  const [orders, setOrders] = useState<OrdersAnalytics | null>(null);
  const [ordersFor, setOrdersFor] = useState<string | null>(null);
  const store = useDashboardStore();
  const { storeId, ready: storeReady } = store;
  const viewKey = `${period}|${storeId ?? 'all'}`;
  const [mgr, setMgr] = useState<ManagerData | null>(null);
  const [lanes, setLanes] = useState<LaneCounts | null>(null);
  const [att, setAtt] = useState<TodaySummary | null>(null);
  const [plan, setPlan] = useState<PlanAccess | null>(null);
  const seq = useRef(0);
  // Another store: drop the figures at once, so one store's numbers never show under another's name.
  const storeNow = useRef(storeId);
  storeNow.current = storeId;
  const [shownStore, setShownStore] = useState(storeId);
  if (shownStore !== storeId) {
    setShownStore(storeId);
    setOrders(null);
    setOrdersFor(null);
    setMgr(null);
    setLanes(null);
  }
  // Which cards stand on the page: mine, else the team default (same store as the old dashboard).
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [look, setLook] = useState(false);
  const [lookBusy, setLookBusy] = useState(false);
  const [lookNote, setLookNote] = useState<string | null>(null);
  useEffect(() => {
    getLayout()
      .then((r) => setHidden(new Set(r.layout.hidden)))
      .catch(() => undefined);
  }, []);
  const see = (id: WidgetId) => !hidden.has(id);
  const saveLook = (next: Set<string>, team = false) => {
    setLookBusy(true);
    setLookNote(null);
    saveLayout({ hidden: Array.from(next) }, team)
      .then(() => setLookNote(team ? 'Every manager starts with these cards now.' : null))
      .catch(() => {
        setLookNote('Could not save. Your choice is kept on this page only.');
      })
      .finally(() => setLookBusy(false));
  };
  const toggleLook = (id: WidgetId, on: boolean) => {
    const next = new Set(hidden);
    if (on) next.delete(id);
    else next.add(id);
    setHidden(next);
    saveLook(next);
  };
  const resetLook = () => {
    setLookBusy(true);
    setLookNote(null);
    saveLayout(null)
      .then((r) => setHidden(new Set(r.layout.hidden)))
      .catch(() => setLookNote('Could not reset.'))
      .finally(() => setLookBusy(false));
  };
  useEffect(() => {
    getPlanAccess()
      .then(setPlan)
      .catch(() => undefined);
  }, []);
  const mods = user?.company?.modules;
  const has = useCallback((k: string) => (mods ? mods[k] === true : true), [mods]);

  const load = useCallback(async () => {
    if (!storeReady) return;
    const id = ++seq.current;
    const fresh = () => id === seq.current && storeNow.current === storeId;
    const range = rangeFor(period);
    const cmp = compareRangeFor(period, range);
    const hourly = period === 'today' || period === 'yesterday';
    await Promise.allSettled([
      apiFetch<OrdersAnalytics>('/analytics/orders', {
        params: { ...range, ...cmp, compare: 'true', basis, ...(storeId ? { storeId } : {}), ...(hourly ? { granularity: 'hour' } : {}) },
      })
        .then((o) => fresh() && setOrders(o))
        .catch(() => undefined)
        .finally(() => fresh() && setOrdersFor(viewKey)),
      getManager(range, storeId)
        .then((m) => fresh() && setMgr(m))
        .catch(() => undefined),
      fulfillmentLaneCounts(storeId ? { store: storeId } : {})
        .then((l) => fresh() && setLanes(l))
        .catch(() => undefined),
      has('attendance')
        ? getTodaySummary()
            .then((t) => fresh() && setAtt(t))
            .catch(() => undefined)
        : Promise.resolve(),
    ]);
  }, [period, basis, has, storeId, storeReady, viewKey]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 90_000);
    return () => clearInterval(t);
  }, [load]);
  // Live: coalesce bursts into one quiet refresh.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const bump = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void load(), 2000);
    };
    const offs = [on('orders.changed', bump), on('message.received', bump), on('message.read.bulk', bump)];
    return () => {
      offs.forEach((o) => o?.());
      if (timer) clearTimeout(timer);
    };
  }, [on, load]);
  const seen = useRef(reconnectSeq);
  useEffect(() => {
    if (reconnectSeq === seen.current) return;
    seen.current = reconnectSeq;
    void load();
  }, [reconnectSeq, load]);

  const ready = ordersFor === viewKey && !!orders;
  const cur = orders?.currency ?? null;
  const net = ready ? orders!.kpis.net.value : null;
  const d = ready ? deltaPct(orders!.kpis.net.value, orders!.kpis.net.prev) : null;
  const long = PERIODS.find((p) => p.key === period)!.long;
  const many = store.stores.length > 1;
  const one = storeId != null;
  const at = (href: string) => withStore(href, storeId);
  const compare = useStoreCompare({
    enabled: many && !one && see('stores'),
    stores: store.stores,
    split: ready ? orders!.storeSplit ?? [] : null,
    total: ready ? { net: orders!.kpis.net.value, orders: orders!.kpis.orders.value } : null,
    range: () => rangeFor(period),
    periodKey: period,
  });
  const openStore = (id: number) => {
    store.setStoreId(id);
    document.querySelector('.nk-head')?.scrollIntoView({ block: 'start' });
  };
  const n = mgr?.needs;
  const st = has('inventory') ? mgr?.stock : null;
  const stockN = st ? st.oversold + st.out + st.low : 0;
  const tg = mgr?.target;
  const rightSide = (['flow', 'couriers', 'hero', 'kpis', 'team'] as WidgetId[]).some((id) => !hidden.has(id));

  // A workspace that is not set up yet sees the steps first (same rule as before).
  const steps = setupSteps(plan);
  const coreOpen = steps.slice(0, 4).filter((s) => !s.done).length;
  if (plan && mgr && coreOpen >= 3 && (mgr.flow?.placed ?? 0) === 0) {
    return (
      <div className="nk-page">
        <SetupChecklist plan={plan} full />
      </div>
    );
  }

  return (
    <div className="nk-page">
      <header className="nk-head">
        <div>
          <h1>Today</h1>
          <p>
            {dayLine()}
            {user?.company?.name ? ` · ${user.company.name}` : ''}
          </p>
        </div>
        <div className="nkt-ctl">
          <StoreSwitch store={store} />
          <div className="nk-seg" role="group" aria-label="Period">
            {PERIODS.map((p) => (
              <button key={p.key} type="button" aria-pressed={period === p.key} onClick={() => setPeriod(p.key)}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {plan && coreOpen > 0 && <SetupChecklist plan={plan} full={false} />}

      <div className={rightSide ? 'nk-grid' : 'nk-stack'}>
        <div className="nk-stack">
          <section className="nk-card enter">
            <div className="nk-card-h">
              <h2>
                Net sales {long}
                {one && ` · ${store.stores.find((s) => s.id === storeId)?.label ?? ''}`}
              </h2>
              <A href={at('/orders/analytics')}>Report</A>
            </div>
            {ready ? (
              <>
                <div className="nk-hero" title={`${sym(cur)} ${num(net)}`}>
                  <small>{sym(cur)}</small>
                  {num(net)}
                </div>
                <p style={{ margin: '10px 0 0', fontSize: 16.5 }}>
                  {d != null && (
                    <>
                      <span className={d < 0 ? 'nk-down' : 'nk-up'}>
                        {d < 0 ? '▼' : '▲'} {Math.abs(d)}%
                      </span>{' '}
                      <b>{COMPARE_LABEL[period].chip}</b>,{' '}
                    </>
                  )}
                  from {num(orders!.kpis.orders.value)} orders. <span className="nk-muted">Before discounts and returns: {sym(cur)} {num(orders!.kpis.gross.value)}.</span>
                </p>
                <Columns trend={orders!.trend} hourly={period === 'today' || period === 'yesterday'} />
              </>
            ) : (
              <div className="nk-skel" style={{ height: 210 }} />
            )}
          </section>

          {many && !one && see('stores') && (
            <StoresCard
              rows={compare.rows}
              unlinked={compare.unlinked}
              showAds={compare.showAds}
              couriers={has('couriers')}
              cur={cur}
              chip={COMPARE_LABEL[period].chip}
              long={long}
              onOpen={openStore}
            />
          )}

          {see('needs') && <Todo
            title="Waiting for you"
            loading={!mgr && !lanes}
            items={[
              has('couriers') && {
                n: lanes?.needsAttention.shipperAdvice,
                tone: 'stop',
                t: 'Couriers want an answer',
                s: 'Re-attempt or return: they wait for your word',
                href: at(`${BOARD}?lane=shipper_advice`),
              },
              {
                n: n?.unread,
                tone: n?.unreadOldestMin != null && n.unreadOldestMin >= 60 ? 'stop' : 'wait',
                t: 'Customers wait for a reply',
                s: n?.unreadOldestMin != null ? `Longest: ${fmtWait(n.unreadOldestMin)}` : undefined,
                href: '/inbox?status=unread',
                allStores: one,
              },
              {
                n: lanes?.toBook.awaiting,
                tone: n?.unconfirmedOld ? 'wait' : undefined,
                t: 'Orders to confirm',
                s: n?.unconfirmedOld ? `${num(n.unconfirmedOld)} are over 24 hours old` : 'Check with the customer first',
                href: at(`${BOARD}?lane=unfulfilled&conf=unconfirmed`),
              },
              has('couriers') && {
                n: lanes?.toBook.confirmed,
                t: 'Orders are ready to book',
                s: 'Confirmed, no courier yet',
                href: at(`${BOARD}?lane=unfulfilled&conf=confirmed`),
              },
              has('tickets') && { n: n?.overdueTickets, tone: 'wait', t: 'Tickets past their time', href: '/tickets', allStores: one },
              !!st && {
                n: stockN,
                tone: st.oversold > 0 ? 'stop' : 'wait',
                t: 'Products to restock',
                s: st.runOutBeforeDelivery[0]
                  ? `${st.runOutBeforeDelivery[0].title} runs out before new stock can arrive`
                  : `${st.out} sold out · ${st.low} low${st.oversold ? ` · ${st.oversold} oversold` : ''}`,
                href: '/inventory/reorder',
                allStores: one,
              },
            ]}
          />}

          {see('hero') && mgr && mgr.brief.length > 0 && (
            <Card title="Worth knowing" flush>
              {mgr.brief.map((b) => (
                <Link key={b.text} href={b.href} className="nk-li">
                  <span className={`nk-dot ${b.tone}`} />
                  <span className="grow">
                    <b>
                      {b.text}
                      <AllStores on={b.allStores} />
                    </b>
                    <small>{b.why}</small>
                  </span>
                  <ChevronRight size={20} />
                </Link>
              ))}
            </Card>
          )}
        </div>

        {rightSide && <div className="nk-stack">
          {see('flow') && <Flow lanes={lanes} link={at} />}

          {see('couriers') && has('couriers') && mgr?.cod && (
            <Card title="Cash with couriers" link={<A href={at(`${BOARD}?view=payments`)}>See all</A>}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                <Money v={mgr.cod.amount} cur={cur} size={42} />
                <span className="nk-muted nk-sm">{num(mgr.cod.parcels)} parcels</span>
              </div>
              {mgr.cod.oldestDays != null && mgr.cod.oldestDays > 0 && (
                <p style={{ marginTop: 10, fontSize: 15 }}>
                  The oldest delivered parcel waits <b>{mgr.cod.oldestDays} days</b> for its money.
                </p>
              )}
            </Card>
          )}

          {see('hero') && tg && tg.target != null && tg.net != null && (
            <Card title="This month's target" link={has('growth') ? <A href={at('/growth/forecast')}>Forecast</A> : undefined}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                <span>
                  <Money v={tg.net} cur={cur} size={34} /> <span className="nk-muted">of {sym(cur)} {short(tg.target)}</span>
                </span>
                <b className="nk-code" style={{ fontSize: 28, color: tg.onTrack ? 'var(--nk-go-text)' : 'var(--nk-wait-text)' }}>
                  {Math.round(tg.pct ?? 0)}%
                </b>
              </div>
              <div className="nk-meter">
                <b style={{ width: `${Math.min(100, Math.max(0, tg.pct ?? 0))}%` }} />
              </div>
              <p style={{ marginTop: 12, fontSize: 15 }}>
                {tg.projected != null && (
                  <>
                    On pace for <b>{sym(cur)} {short(tg.projected)}</b>.{' '}
                  </>
                )}
                {tg.neededPerDay != null && tg.neededPerDay > 0 && <>You need {sym(cur)} {short(tg.neededPerDay)} a day.</>}
              </p>
            </Card>
          )}

          {see('kpis') && has('growth') && mgr?.ads && (
            <Card title={`Ads ${long}`} link={<A href={at('/growth')}>Ads</A>}>
              <div className="nk-pair">
                <span>
                  <small>Spent</small>
                  <Money v={mgr.ads.spend} cur={cur} size={30} />
                </span>
                <span>
                  <small>Back per {sym(cur) === 'Rs' ? 'rupee' : 'unit'} spent</small>
                  <span className="nk-big">{mgr.ads.roas != null ? mgr.ads.roas.toFixed(1) : '—'}</span>
                </span>
              </div>
              {mgr.ads.sharedSpend && (
                <p className="nk-muted nk-sm" style={{ marginTop: 8 }}>
                  Includes ad accounts that are not linked to a store.
                </p>
              )}
            </Card>
          )}

          {see('team') && att && (
            <Card title={<>Team<AllStores on={one} /></>} link={<A href="/team-chat?view=attendance">Today</A>}>
              <p style={{ fontSize: 16 }}>
                <b>{att.present} working</b>
                {att.late > 0 && <>, {att.late} came late</>}
                {att.absent > 0 && <>, {att.absent} absent</>}
                {att.notCheckedIn > 0 && <>, {att.notCheckedIn} not in yet</>}
                <span className="nk-muted"> · of {att.total}</span>
              </p>
            </Card>
          )}

          {see('couriers') && mgr?.quality?.deliveryRate != null && (
            <Card title="Delivery" link={<A href={at(`${BOARD}?view=performance`)}>Couriers</A>}>
              <div className="nk-pair">
                <span>
                  <small>Delivered</small>
                  <span className="nk-big">{Math.round(mgr.quality.deliveryRate)}%</span>
                </span>
                {mgr.quality.rtoRate != null && (
                  <span>
                    <small>Came back</small>
                    <span className="nk-big" style={{ color: 'var(--nk-stop-text)' }}>
                      {Math.round(mgr.quality.rtoRate)}%
                    </span>
                  </span>
                )}
              </div>
              <p className="nk-muted nk-sm" style={{ marginTop: 8 }}>
                Of {num(mgr.quality.parcels)} parcels old enough to be settled.
              </p>
            </Card>
          )}
        </div>}
      </div>

      {see('plan') && <PlanAccessPanel plan={plan} allStores={one} />}

      <div className="nkt-center">
        <button type="button" className="nkt-linkbtn" aria-expanded={look} onClick={() => setLook((v) => !v)}>
          <SlidersHorizontal size={18} /> Choose what you see
        </button>
      </div>
      {look && (
        <Card title="Choose what you see" link={<span className="nk-muted nk-sm">Sales always stand on top</span>} flush>
          {LOOK.filter((w) => w.id !== 'stores' || many).map((w) => (
            <div key={w.id} className="nkt-opt">
              <span>{w.label}</span>
              <Switch checked={see(w.id)} onChange={(on) => toggleLook(w.id, on)} label={`Show ${w.label}`} disabled={lookBusy} />
            </div>
          ))}
          <div className="nkt-opt-foot">
            <button type="button" className="nkt-btn2" disabled={lookBusy} onClick={() => saveLook(hidden, true)}>
              Use for the whole team
            </button>
            <button type="button" className="nkt-btn2" disabled={lookBusy} onClick={resetLook}>
              Back to the team&apos;s cards
            </button>
          </div>
          {lookNote && <p className="nkt-opt-note">{lookNote}</p>}
        </Card>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────── agent ──

function AgentToday() {
  const { user } = useAuth();
  const { on, reconnectSeq } = useSocket();
  const [me, setMe] = useState<MeData | null>(null);
  const [lanes, setLanes] = useState<LaneCounts | null>(null);

  const load = useCallback(() => {
    getMe()
      .then(setMe)
      .catch(() => undefined);
    fulfillmentLaneCounts()
      .then(setLanes)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const bump = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(load, 1500);
    };
    const offs = [on('message.received', bump), on('message.read.bulk', bump), on('conversation.updated', bump), on('orders.changed', bump)];
    return () => {
      offs.forEach((o) => o?.());
      if (timer) clearTimeout(timer);
    };
  }, [on, load, reconnectSeq]);

  const c = me?.nextUp;
  const q = me?.queue;
  const first = user?.name?.split(' ')[0];
  const cur = me?.currency;
  const others = (me?.chats ?? []).filter((x) => x.conversationId !== c?.conversationId).slice(0, 4);
  const vs = (now: number | undefined, avg: number | null | undefined) =>
    now == null || avg == null ? null : now >= avg ? 'above your usual day' : `usual day: ${Math.round(avg)}`;

  return (
    <div className="nk-page">
      <header className="nk-head">
        <div>
          <h1>{first ? `Hi ${first}` : 'Today'}</h1>
          <p>{dayLine()}</p>
        </div>
      </header>

      <div className="nk-grid">
        <div className="nk-stack">
          <section className="nk-card enter">
            {!me ? (
              <div className="nk-skel" style={{ height: 170 }} />
            ) : c ? (
              <>
                <div className="nk-card-h">
                  <h2>Answer next</h2>
                  {c.waitingMin != null && <span className={`nk-wt ${c.waitingMin >= 60 ? 'stop' : ''}`}>waits {fmtWait(c.waitingMin)}</span>}
                </div>
                <Link href={`/inbox/${c.conversationId}`} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '6px 0 14px' }}>
                  <span className="nk-av">{c.name?.[0]?.toUpperCase() ?? '?'}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ display: 'block', fontSize: 18, fontWeight: 800 }} className="nk-cut">
                      {c.name}
                    </b>
                    <span className="nk-cut2">{c.lastMessage ?? 'New message'}</span>
                    <small className="nk-muted nk-sm" style={{ display: 'block', marginTop: 3 }}>
                      {c.orders > 0 ? `${c.orders} orders · ${sym(cur)} ${num(c.lifetimeNet)} kept` : 'No order yet'}
                      {c.city ? ` · ${c.city}` : ''}
                      {c.fromPool ? ' · from the open pool' : ''}
                    </small>
                  </span>
                </Link>
                <Link href={`/inbox/${c.conversationId}`} className="nk-btn">
                  <MessageCircle size={21} /> Open the chat
                </Link>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, gap: 10 }}>
                  <span className="nk-muted" style={{ fontSize: 15 }}>
                    {q ? `${Math.max(0, q.myUnread - 1)} more wait for you, ${q.pool} in the open pool` : ''}
                  </span>
                  <A href="/inbox">All chats</A>
                </div>
              </>
            ) : (
              <>
                <div className="nk-card-h">
                  <h2>Answer next</h2>
                  <A href="/inbox">All chats</A>
                </div>
                <p style={{ fontSize: 17, padding: '6px 0 4px' }}>
                  <b>All answered.</b> <span className="nk-muted">No customer waits for you.</span>
                </p>
              </>
            )}
          </section>

          {others.length > 0 && (
            <Card title="Then these" flush>
              {others.map((x) => (
                <Link key={x.conversationId} href={`/inbox/${x.conversationId}`} className="nk-li">
                  <span className="nk-av" style={{ width: 40, height: 40, fontSize: 16 }}>
                    {x.name?.[0]?.toUpperCase() ?? '?'}
                  </span>
                  <span className="grow">
                    <b className="nk-cut">{x.name}</b>
                    <small className="nk-cut">{x.lastMessage ?? 'New message'}</small>
                  </span>
                  {x.waitingMin != null && <span className={`nk-wt ${x.waitingMin >= 60 ? 'stop' : ''}`}>{fmtWait(x.waitingMin)}</span>}
                </Link>
              ))}
            </Card>
          )}

          <Todo
            title="Orders"
            loading={!lanes}
            items={[
              { n: lanes?.toBook.awaiting, tone: 'wait', t: 'Orders to confirm', s: 'Check with the customer first', href: `${BOARD}?lane=unfulfilled&conf=unconfirmed` },
              { n: lanes?.needsAttention.total, tone: 'stop', t: 'Parcels need help', s: 'Address, failed delivery or a courier question', href: `${BOARD}?lane=needs_attention` },
            ]}
          />
        </div>

        <div className="nk-stack">
          <Card title="Your day so far" link={<A href="/performance">Results</A>}>
            <div className="nk-pair">
              <span>
                <small>Replies</small>
                <span className="nk-big">{num(me?.today?.replies)}</span>
                <small>{vs(me?.today?.replies, me?.avg30?.replies)}</small>
              </span>
              <span>
                <small>Orders made</small>
                <span className="nk-big">{num(me?.today?.created)}</span>
                <small>{vs(me?.today?.created, me?.avg30?.created)}</small>
              </span>
              <span>
                <small>Confirmed</small>
                <span className="nk-big">{num(me?.today?.confirmed)}</span>
                <small>{vs(me?.today?.confirmed, me?.avg30?.confirmed)}</small>
              </span>
            </div>
          </Card>
          <Card title="Your first reply">
            <div className="nk-pair">
              <span>
                <small>You</small>
                <span className="nk-big">{fmtDuration(me?.firstReplySec)}</span>
              </span>
              <span>
                <small>Team</small>
                <span className="nk-big" style={{ color: 'var(--nf-muted)' }}>
                  {fmtDuration(me?.teamFirstReplySec)}
                </span>
              </span>
            </div>
          </Card>
          {q && (
            <Card title="Your chats">
              <p style={{ fontSize: 16 }}>
                <b>{q.assignedOpen} open</b> with you
                {q.waitingOver1h > 0 && (
                  <>
                    , <span style={{ color: 'var(--nk-stop-text)', fontWeight: 700 }}>{q.waitingOver1h} wait over an hour</span>
                  </>
                )}
                .
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

const CONTENT_ROLES = ['content_manager', 'videographer', 'graphic_designer', 'pr_manager', 'creative_executive', 'social_media_executive'];

/**
 * Today for the new design, one screen per person:
 * owner/admin (and manager) the business · order desk orders to confirm and book ·
 * dispatch load sheets and returns · packer scan and own count · finance payouts ·
 * HR who is in and requests · content/PR their board · sales agent the next customer.
 */
export function TodayNew() {
  const { user } = useAuth();
  const role = user?.role;
  if (role === 'owner' || role === 'admin') return <OwnerToday />;
  if (role === 'finance') return <FinanceToday />;
  if (role === 'fulfillment') return <DispatchToday />;
  if (role === 'member') return <PackerToday />;
  if (role === 'hr_manager') return <HrToday />;
  if (role && CONTENT_ROLES.includes(role)) return <ContentToday />;
  if (user?.access?.templateKey === 'order_desk') return <DeskToday />;
  return <AgentToday />;
}
