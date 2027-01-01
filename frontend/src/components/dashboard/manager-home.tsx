'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/context/auth-context';
import { useSocket } from '@/context/socket-context';
import { apiFetch } from '@/lib/api';
import { SalesBasisToggle, useSalesBasis } from '@/lib/sales-basis';
import { zonedDayRange, zonedMonthRange, zonedPresetRange, zonedTodayRange, zonedYesterdayRange, zonedYMDString } from '@/lib/utils';
import { fulfillmentLaneCounts, getCourierPerformance, type CourierPerfRow, type LaneCounts } from '@/lib/couriers';
import { getAgentsReport, type AgentReportRow } from '@/lib/agents-report';
import { getTodaySummary, type TodaySummary } from '@/lib/attendance';
import {
  getActivity,
  getLayout,
  getManager,
  getPlanAccess,
  saveLayout,
  type ActivityEvent,
  type ManagerData,
  type PlanAccess,
  type WidgetId,
} from '@/lib/dashboard';
import { Hero, type HeroSales, type TrendPoint } from './hero';
import { buildNeedTiles, HealthKpis, TaskTiles, type PeriodSales } from './needs-kpis';
import { ChatHeatmap, CourierScorecard, LiveActivity, OrderFlow, ReturnHotspots, TeamToday } from './operations';
import { CodesAppNotice, CustomisePanel, PlanAccessPanel } from './plan-access';
import { SetupChecklist, setupSteps } from './setup-checklist';
import { SectionTitle } from './kit';
import { StoresPanel } from './stores-panel';
import { useStoreCompare, type StoreSales } from './use-store-compare';
import { withStore, type DashboardStore } from '@/lib/use-dashboard-store';

export type PeriodKey = 'today' | 'yesterday' | '7d' | '30d' | 'mtd';
export const PERIODS: { key: PeriodKey; label: string; long: string }[] = [
  { key: 'today', label: 'Today', long: 'today' },
  { key: 'yesterday', label: 'Yesterday', long: 'yesterday' },
  { key: '7d', label: '7D', long: 'last 7 days' },
  { key: '30d', label: '30D', long: 'last 30 days' },
  { key: 'mtd', label: 'Month', long: 'this month' },
];

export function rangeFor(p: PeriodKey) {
  if (p === 'today') return zonedTodayRange();
  if (p === 'yesterday') return zonedYesterdayRange();
  if (p === '7d') return zonedPresetRange(7);
  if (p === '30d') return zonedPresetRange(30);
  return zonedMonthRange(0);
}

/**
 * Like-for-like comparison window. Today → yesterday up to the same time;
 * Month → the same days of last month; 7D/30D → the equal window just before.
 */
export function compareRangeFor(p: PeriodKey, r: { from: string; to: string }) {
  const from = new Date(r.from).getTime();
  const to = new Date(r.to).getTime();
  const elapsed = to - from;
  if (p === 'today') {
    const y = new Date(zonedYesterdayRange().from).getTime();
    return { prevFrom: new Date(y).toISOString(), prevTo: new Date(y + elapsed).toISOString() };
  }
  if (p === 'yesterday') {
    // The whole day before yesterday, on the tenant clock.
    const ymd = zonedYMDString(new Date(from - 1));
    const d = zonedDayRange(ymd, ymd);
    return { prevFrom: d.from!, prevTo: d.to! };
  }
  if (p === 'mtd') {
    const last = zonedMonthRange(-1);
    const lf = new Date(last.from).getTime();
    const lt = new Date(last.to).getTime();
    return { prevFrom: new Date(lf).toISOString(), prevTo: new Date(Math.min(lf + elapsed, lt)).toISOString() };
  }
  const pt = from - 1;
  return { prevFrom: new Date(pt - elapsed).toISOString(), prevTo: new Date(pt).toISOString() };
}

/** Short words for the compare chip + chart legend. */
export const COMPARE_LABEL: Record<PeriodKey, { chip: string; legend: string }> = {
  today: { chip: 'vs yesterday by this time', legend: 'Yesterday' },
  yesterday: { chip: 'vs the day before', legend: 'Day before' },
  '7d': { chip: 'vs previous 7 days', legend: 'Previous 7 days' },
  '30d': { chip: 'vs previous 30 days', legend: 'Previous 30 days' },
  mtd: { chip: 'vs same days last month', legend: 'Last month' },
};

interface Kpi {
  value: number;
  prev: number | null;
}
interface OrdersAnalytics {
  currency: string | null;
  kpis: { gross: Kpi; net: Kpi; orders: Kpi; ordersNet: Kpi };
  trend: TrendPoint[];
  storeSplit?: StoreSales[];
}

export function ManagerHome({
  period,
  customizeOpen,
  onCloseCustomize,
  store,
}: {
  period: PeriodKey;
  customizeOpen: boolean;
  onCloseCustomize: () => void;
  store: DashboardStore;
}) {
  const { user } = useAuth();
  const mods = useMemo(() => user?.company?.modules ?? {}, [user?.company?.modules]);
  // null modules (old /auth/me) = treat as granted, like the nav does.
  const has = useCallback((k: string) => (user?.company?.modules ? mods[k] === true : true), [user?.company?.modules, mods]);
  const { on, reconnectSeq } = useSocket();

  const [basis] = useSalesBasis();
  const [orders, setOrders] = useState<OrdersAnalytics | null>(null);
  const [yesterday, setYesterday] = useState<TrendPoint[] | null>(null);
  const [mgr, setMgr] = useState<ManagerData | null>(null);
  const [plan, setPlan] = useState<PlanAccess | null>(null);
  const [events, setEvents] = useState<ActivityEvent[] | null>(null);
  const [lanes, setLanes] = useState<LaneCounts | null>(null);
  const [att, setAtt] = useState<TodaySummary | null>(null);
  const [agents, setAgents] = useState<AgentReportRow[] | null>(null);
  const [couriers, setCouriers] = useState<CourierPerfRow[] | null>(null);
  // Which period each period-dependent payload belongs to. A section whose
  // data is for another period shows a skeleton, never the old figures.
  const [ordersFor, setOrdersFor] = useState<string | null>(null);
  const [mgrFor, setMgrFor] = useState<string | null>(null);
  const [agentsFor, setAgentsFor] = useState<PeriodKey | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [savingLayout, setSavingLayout] = useState(false);
  const seq = useRef(0);
  const { storeId, ready: storeReady } = store;
  const viewKey = `${period}|${storeId ?? 'all'}`;
  // Another store: drop the figures at once, so one store's numbers never show under another's name.
  const storeNow = useRef(storeId);
  storeNow.current = storeId;
  const [shownStore, setShownStore] = useState(storeId);
  if (shownStore !== storeId) {
    setShownStore(storeId);
    setOrders(null);
    setOrdersFor(null);
    setYesterday(null);
    setMgr(null);
    setMgrFor(null);
    setLanes(null);
  }

  const range = useMemo(() => rangeFor(period), [period]);
  const cmpRange = useMemo(() => compareRangeFor(period, range), [period, range]);

  const loadPeriod = useCallback(
    async (silent = false) => {
      if (!storeReady) return;
      const id = ++seq.current;
      void silent;
      // Each section fills in as soon as ITS data lands (the 30-day agent report
      // can take ~6 s; the hero shouldn't wait for it). A newer period wins.
      const fresh = () => id === seq.current && storeNow.current === storeId;
      const byStore = storeId ? { storeId } : {};
      const mark = (setFor: (k: string) => void) => () => {
        if (fresh()) setFor(viewKey);
      };
      const tasks: Promise<unknown>[] = [
        apiFetch<OrdersAnalytics>('/analytics/orders', {
          params: { ...range, ...cmpRange, ...byStore, compare: 'true', basis, ...(period === 'today' || period === 'yesterday' ? { granularity: 'hour' } : {}) },
        })
          .then((o) => fresh() && setOrders(o))
          .catch(() => undefined)
          .finally(mark(setOrdersFor)),
        getManager(range, storeId)
          .then((m) => fresh() && setMgr(m))
          .catch(() => undefined)
          .finally(mark(setMgrFor)),
        getAgentsReport(range)
          .then((a) => fresh() && setAgents(a.rows))
          .catch(() => undefined)
          .finally(() => fresh() && setAgentsFor(period)),
      ];
      // The chart's dashed line: all of yesterday (hourly) for Today, else the
      // comparison window by day.
      setYesterday(null);
      tasks.push(
        apiFetch<OrdersAnalytics>('/analytics/orders', {
          params:
            period === 'today'
              ? { ...zonedYesterdayRange(), ...byStore, compare: 'false', granularity: 'hour', basis }
              : period === 'yesterday'
              ? { from: cmpRange.prevFrom, to: cmpRange.prevTo, compare: 'false', granularity: 'hour', basis, ...byStore }
              : { from: cmpRange.prevFrom, to: cmpRange.prevTo, compare: 'false', granularity: 'day', basis, ...byStore },
        })
          .then((y) => fresh() && setYesterday(y.trend))
          .catch(() => undefined),
      );
      await Promise.allSettled(tasks);
    },
    [range, cmpRange, period, basis, storeId, storeReady, viewKey],
  );

  const loadLive = useCallback(async () => {
    if (!storeReady) return;
    const [p, e, l, t, c] = await Promise.allSettled([
      getPlanAccess(),
      getActivity(),
      fulfillmentLaneCounts(storeId ? { store: storeId } : {}),
      has('attendance') ? getTodaySummary() : Promise.resolve(null),
      has('couriers') ? getCourierPerformance() : Promise.resolve(null),
    ]);
    if (p.status === 'fulfilled') setPlan(p.value);
    if (e.status === 'fulfilled') setEvents(e.value.events);
    if (l.status === 'fulfilled' && storeNow.current === storeId) setLanes(l.value);
    if (t.status === 'fulfilled') setAtt(t.value);
    if (c.status === 'fulfilled') setCouriers(c.value?.couriers ?? null);
  }, [has, storeId, storeReady]);

  useEffect(() => {
    loadPeriod();
  }, [loadPeriod]);

  useEffect(() => {
    loadLive();
    const t = setInterval(() => {
      loadLive();
      loadPeriod(true);
    }, 90_000);
    return () => clearInterval(t);
  }, [loadLive, loadPeriod]);

  // Layout (hidden widgets): mine ?? team default.
  useEffect(() => {
    getLayout()
      .then((r) => setHidden(new Set(r.layout.hidden)))
      .catch(() => undefined);
  }, []);

  // Realtime: coalesce bursts into one silent refresh.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const bump = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadLive();
        loadPeriod(true);
      }, 2000);
    };
    const offs = [on('orders.changed', bump), on('message.received', bump), on('message.read.bulk', bump), on('conversation.updated', bump)];
    return () => {
      offs.forEach((o) => o?.());
      if (timer) clearTimeout(timer);
    };
  }, [on, loadLive, loadPeriod]);

  const seenSeq = useRef(reconnectSeq);
  useEffect(() => {
    if (reconnectSeq === seenSeq.current) return;
    seenSeq.current = reconnectSeq;
    loadLive();
    loadPeriod(true);
  }, [reconnectSeq, loadLive, loadPeriod]);

  const persist = useCallback((next: Set<string>, team = false) => {
    setSavingLayout(true);
    saveLayout({ hidden: Array.from(next) }, team)
      .catch(() => undefined)
      .finally(() => setSavingLayout(false));
  }, []);

  const toggle = (id: WidgetId, show: boolean) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (show) next.delete(id);
      else next.add(id);
      persist(next);
      return next;
    });
  };

  const show = (id: WidgetId) => !hidden.has(id);
  const ordersStale = ordersFor !== viewKey;
  const mgrStale = mgrFor !== viewKey;
  const agentsStale = agentsFor !== period;
  const loading = ordersStale || mgrStale;
  const periodLong = PERIODS.find((p) => p.key === period)?.long ?? '';
  const k = ordersStale ? undefined : orders?.kpis;
  const heroSales: HeroSales | null = k
    ? { currency: orders!.currency, gross: k.gross.value, net: k.net.value, orders: k.orders.value, kept: k.ordersNet.value, netPrev: k.net.prev }
    : null;
  const periodSales: PeriodSales | null = k
    ? {
        currency: orders!.currency,
        gross: k.gross.value,
        grossPrev: k.gross.prev,
        net: k.net.value,
        netPrev: k.net.prev,
        orders: k.orders.value,
        ordersPrev: k.orders.prev,
        kept: k.ordersNet.value,
        keptPrev: k.ordersNet.prev,
      }
    : null;
  const currency = orders?.currency ?? null;
  const many = store.stores.length > 1;
  const one = storeId != null;
  const compare = useStoreCompare({
    enabled: many && !one && show('stores'),
    stores: store.stores,
    split: ordersStale || !orders ? null : orders.storeSplit ?? [],
    total: k ? { net: k.net.value, orders: k.orders.value } : null,
    range: () => range,
    periodKey: period,
  });

  const steps = setupSteps(plan);
  const coreOpen = steps.slice(0, 4).filter((s) => !s.done).length;
  const fresh = !!plan && coreOpen >= 3 && (mgr?.flow?.placed ?? 0) === 0;

  if (fresh) return <SetupChecklist plan={plan} full />;

  return (
    <div className="flex flex-col gap-5">
      {customizeOpen && (
        <CustomisePanel
          hidden={hidden}
          manyStores={many}
          onToggle={toggle}
          onClose={onCloseCustomize}
          canTeam={user?.role === 'owner' || user?.role === 'admin'}
          saving={savingLayout}
          onSaveTeam={() => persist(hidden, true)}
          onReset={() => {
            setSavingLayout(true);
            saveLayout(null)
              .then((r) => setHidden(new Set(r.layout.hidden)))
              .catch(() => undefined)
              .finally(() => setSavingLayout(false));
          }}
        />
      )}

      {show('notice') && <CodesAppNotice plan={plan} />}

      {plan && coreOpen > 0 && <SetupChecklist plan={plan} full={false} />}

      {show('hero') && (
        <div className="-mb-3 flex justify-end">
          <SalesBasisToggle />
        </div>
      )}
      {show('hero') && (
        <Hero
          periodKey={period}
          periodLabel={one ? `${periodLong} · ${store.stores.find((x) => x.id === storeId)?.label ?? ''}` : periodLong}
          sales={heroSales}
          trend={ordersStale ? [] : orders?.trend ?? []}
          yesterday={yesterday}
          compareChip={COMPARE_LABEL[period].chip}
          compareLegend={COMPARE_LABEL[period].legend}
          target={mgr?.target ?? null}
          brief={mgrStale ? [] : mgr?.brief ?? []}
          loading={loading}
          targetHref={withStore('/growth/forecast', storeId)}
        />
      )}

      {many && !one && show('stores') && (
        <StoresPanel
          rows={compare.rows}
          unlinked={compare.unlinked}
          showAds={compare.showAds}
          couriers={has('couriers')}
          currency={currency}
          periodLabel={periodLong}
          compareChip={COMPARE_LABEL[period].chip}
          onOpen={(id) => {
            store.setStoreId(id);
            document.getElementById('dash-top')?.scrollIntoView({ block: 'start' });
          }}
        />
      )}

      {show('needs') && (
        <section aria-labelledby="dash-needs">
          <SectionTitle id="dash-needs" title="Needs you now" aside={<span className="text-[13px] text-muted">Live · clears as your team works</span>} />
          <TaskTiles tiles={buildNeedTiles(mgr, lanes, { couriers: has('couriers'), tickets: has('tickets'), inventory: has('inventory') }, storeId)} loading={!mgr || !lanes} />
        </section>
      )}

      {show('kpis') && <HealthKpis m={mgr} s={periodSales} periodLabel={periodLong} loading={ordersStale || mgrStale} />}

      {(show('flow') || show('feed')) && (
        <div className="grid gap-4 xl:grid-cols-2">
          {show('flow') && (one && !mgr && mgrStale ? <div className="h-[320px] animate-pulse rounded-2xl border border-line bg-sunken" aria-busy="true" /> : <OrderFlow flow={mgr?.flow ?? null} currency={currency} storeId={storeId} />)}
          {show('feed') && <LiveActivity events={events} loading={!events} allStores={one} />}
        </div>
      )}

      {(show('heat') || show('team')) && (
        <div className="grid gap-4 xl:grid-cols-2">
          {show('heat') && <ChatHeatmap heat={mgr?.heat ?? null} convo={mgr?.conversations ?? null} allStores={one} />}
          {show('team') && <TeamToday attendance={att} agents={agentsStale ? null : agents} loading={agentsStale} currency={currency} showAttendance={has('attendance')} allStores={one} />}
        </div>
      )}

      {show('couriers') && has('couriers') && (
        <div className="grid gap-4 xl:grid-cols-2">
          <CourierScorecard rows={couriers} allStores={one} />
          <ReturnHotspots hot={mgr?.hotspots ?? null} />
        </div>
      )}

      {show('plan') && <PlanAccessPanel plan={plan} allStores={one} />}
    </div>
  );
}
