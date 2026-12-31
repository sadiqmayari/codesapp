'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Plug, TrendingUp } from 'lucide-react';
import { growthApi, type Overview } from '@/lib/growth';
import { fullMoney, money } from '@/lib/format-number';
import { zonedMonthString } from '@/lib/utils';
import { hidesProfit } from '@/lib/roles';
import { useAuth } from '@/context/auth-context';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { SalesBreakdownRows } from '@/components/ui/sales-breakdown';
import { useGrowth } from '@/components/growth/growth-filters';
import { EChart, useChartTheme } from '@/components/growth/echart';
import { channelDonut, lifecycleSankey, trendOption, waterfallOption } from '@/components/growth/chart-options';
import { BriefCard, OpportunityList, useCatalog } from '@/components/growth/insights';
import { COMPARE_LABEL, ErrorNote, MetricInfo, Panel, fmtMetric, useGrowthData } from '@/components/growth/ui';
import { TargetCoachCard } from '@/components/growth/target-coach';
import { EvenBar, evenWord } from './even-bar';

type Focus = 'net' | 'realized' | 'gross' | 'spend';

/** Every figure of the legacy overview stays, in one sheet. Tap a row to draw it in the chart. */
const FIGS: Array<{ id: string; focus: Focus }> = [
  { id: 'net', focus: 'net' },
  { id: 'spend', focus: 'spend' },
  { id: 'gross', focus: 'gross' },
  { id: 'realized', focus: 'realized' },
  { id: 'netProfit', focus: 'net' },
  { id: 'platformRoas', focus: 'net' },
  { id: 'mer', focus: 'spend' },
  { id: 'ncac', focus: 'spend' },
  { id: 'aov', focus: 'gross' },
  { id: 'rtoRate', focus: 'net' },
];

const FOCUS_LABEL: Record<Focus, string> = { gross: 'Gross', net: 'Net', realized: 'Delivered', spend: 'Spend' };

function deltaOf(value: number | null | undefined, prev: number | null | undefined) {
  return value != null && prev != null && prev !== 0 ? ((value - prev) / Math.abs(prev)) * 100 : null;
}

/** New design: the Ads read view. One answer first, then why. Same data as the legacy overview. */
export function OverviewNew() {
  const { user } = useAuth();
  const noProfit = hidesProfit(user);
  const figs = noProfit ? FIGS.filter((f) => f.id !== 'netProfit') : FIGS;
  const { filters, mode } = useGrowth();
  const theme = useChartTheme();
  const { def } = useCatalog();
  const [focus, setFocus] = useState<Focus>('net');
  const [focusFig, setFocusFig] = useState('net');
  const { data: raw, loading, error } = useGrowthData<Overview>((q, signal) => growthApi.overview(q, { signal }));
  // A malformed answer (not an overview object) must not blank the page.
  const data = raw && raw.kpis && Array.isArray(raw.series) && raw.lifecycle && Array.isArray(raw.waterfall) && Array.isArray(raw.channels) && Array.isArray(raw.anomalies) && raw.coverage && raw.range ? raw : null;

  const options = useMemo(() => {
    if (!data || !theme) return null;
    return {
      trend: trendOption(data, theme, mode, focus, filters.compare !== 'none'),
      waterfall: waterfallOption(data, theme, mode),
      sankey: lifecycleSankey(data, theme),
      donut: channelDonut(data, theme, mode, 'net sales'),
    };
  }, [data, theme, mode, focus, filters.compare]);

  if (error) return <ErrorNote message={error} />;
  if (loading && !data) {
    return (
      <div className="nka-stack">
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }
  if (!data) return raw ? <ErrorNote message="Could not load this view." /> : null;

  const k = data.kpis;
  const empty = (k.gross?.value ?? 0) === 0 && (k.spend?.value ?? 0) === 0;
  if (empty) {
    return (
      <EmptyState
        icon={TrendingUp}
        title="No orders or ad spend in this period"
        description="Pick a longer period, or connect an ad account so spend shows next to your orders."
        action={<Link href="/growth/connections" className="nka-btn go"><Plug size={16} /> Connect ad account</Link>}
      />
    );
  }

  const cur = data.currency;
  const cmp = COMPARE_LABEL[filters.compare];
  const roas = k.roas?.value ?? null;
  const be = k.breakEvenRoas?.value ?? null;
  const spend = k.spend?.value ?? null;
  const net = k.net?.value ?? null;
  const word = evenWord(roas, be);
  const roasDelta = deltaOf(roas, k.roas?.prev);
  const cov = data.coverage;
  const covWarn = !noProfit && ((cov.unitsWithCostPct != null && cov.unitsWithCostPct < 90) || (cov.breakdownPct != null && cov.breakdownPct < 80));
  const lc = data.lifecycle;
  const inflight = lc.unconfirmed.orders + lc.confirmed.orders + lc.in_transit.orders;
  const inflightShare = lc.placed.orders ? inflight / lc.placed.orders : 0;

  const pick = (id: string, f: Focus) => {
    setFocusFig(id);
    setFocus(f);
  };

  return (
    <div className="nka-stack">
      <div className="nka-top">
        <section className="nk-card">
          <div className="nka-row nka-between nka-wrap">
            <span className="nka-lbl nka-row" style={{ gap: 6 }}>
              For every rupee on ads you get back <MetricInfo def={def('roas')} />
            </span>
            {word && <span className={word === 'earns' ? 'nka-tag go' : 'nka-tag stop'}>{word === 'earns' ? 'Earns' : 'Loses'}</span>}
          </div>
          <div className="nk-hero nka-hero">
            {roas != null ? roas.toFixed(2) : '—'}
            <small>rupees</small>
          </div>
          <EvenBar value={roas} even={be} />
          {be != null && roas != null && (
            <div className="nka-even-cap">
              <span>0</span>
              <span>You break even at <b className="nk-code" style={{ color: 'var(--nf-ink)' }}>{be.toFixed(2)}</b></span>
            </div>
          )}
          <p className="nka-say" style={{ marginTop: 12 }}>
            {spend != null && spend > 0 ? (
              <>
                You spent <b className="nk-code" title={fullMoney(spend, cur)}>{money(spend, cur, mode)}</b> on ads and kept{' '}
                <b className="nk-code" title={fullMoney(net, cur)}>{money(net, cur, mode)}</b> in net sales, after discounts, cancelled orders and returns.
              </>
            ) : (
              <>No ad spend in this period. Net sales were <b className="nk-code" title={fullMoney(net, cur)}>{money(net, cur, mode)}</b>.</>
            )}
            {roasDelta != null && cmp && (
              <span className={roasDelta >= 0 ? 'nka-go' : 'nka-stop'}>
                {' '}{roasDelta >= 0 ? 'Up' : 'Down'} {Math.abs(roasDelta).toFixed(1)}% vs {cmp}.
              </span>
            )}
          </p>
        </section>

        <section className="nk-card">
          <div className="nk-card-h">
            <h2>Worth doing</h2>
            <Link href="/growth/campaigns" className="nka-btn quiet">Open campaigns</Link>
          </div>
          <OpportunityList limit={6} />
        </section>
      </div>

      <BriefCard />

      {covWarn && (
        <div className="nka-note wait">
          Profit figures are partial:{' '}
          {cov.unitsWithCostPct != null && cov.unitsWithCostPct < 90 && <b>{(100 - cov.unitsWithCostPct).toFixed(0)}% of units have no cost price. </b>}
          {cov.breakdownPct != null && cov.breakdownPct < 80 && <b>{(100 - cov.breakdownPct).toFixed(0)}% of orders have no discount breakdown. </b>}
          <Link href="/growth/connections#data">Fix data</Link>
        </div>
      )}
      {inflightShare >= 0.1 && (
        <div className="nka-note">
          <b>This period is still settling:</b> {inflight.toLocaleString()} orders ({Math.round(inflightShare * 100)}%) are on the way, and returns arrive about 2 weeks after shipping.
          Net sales will drop as they come back, so the change against an older, settled period is not like for like yet.
        </div>
      )}

      <section className="nk-card">
        <div className="nk-card-h">
          <h2>The figures</h2>
          <span className="nka-sm nka-muted">Tap one to draw it below</span>
        </div>
        <div className="nka-figs">
          {figs.map((f) => {
            const d = def(f.id);
            const v = k[f.id]?.value ?? null;
            const delta = deltaOf(v, k[f.id]?.prev);
            const good = delta == null ? null : d?.higherIsBetter === false ? delta < 0 : delta > 0;
            const on = focusFig === f.id;
            return (
              <div
                key={f.id}
                role="button"
                tabIndex={0}
                aria-pressed={on}
                className="nka-fig"
                onClick={() => pick(f.id, f.focus)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    pick(f.id, f.focus);
                  }
                }}
              >
                <span className="k"><span className="nka-cut">{d?.label ?? f.id}</span> <MetricInfo def={d} /></span>
                <span className="v" title={d?.unit === 'money' ? fullMoney(v, cur) : undefined}>{fmtMetric(v, d?.unit ?? 'count', cur, mode)}</span>
                <span className={delta == null || !cmp ? 'd' : good ? 'd up' : 'd dn'} title={cmp ? `vs ${cmp}` : undefined}>
                  {delta != null && cmp ? `${delta >= 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)}%` : ''}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <TargetCoachCard month={zonedMonthString()} compact />

      <details className="nk-card">
        <summary className="nka-h" style={{ cursor: 'pointer', minHeight: 28 }}>How Gross becomes Net</summary>
        <SalesBreakdownRows
          className="mt-3 max-w-xl"
          fmt={(v) => money(v, cur, mode)}
          b={{
            orders: lc.placed.orders,
            keptOrders: lc.placed.orders - lc.cancelled.orders - lc.rto.orders,
            cancelledOrders: lc.cancelled.orders,
            returnedOrders: lc.rto.orders,
            gross: k.gross?.value ?? 0,
            discounts: k.discounts?.value ?? 0,
            cancelled: k.cancelledValue?.value ?? 0,
            returned: k.returnedValue?.value ?? 0,
            net: k.net?.value ?? 0,
            shipping: 0,
            tax: 0,
          }}
        />
      </details>

      <Panel
        title="Sales, spend and back per rupee"
        hint={`${data.range.granularity === 'week' ? 'By week' : 'By day'} · drag the slider to zoom · pins mark unusual days`}
        action={
          <div role="group" aria-label="Bar metric" className="nk-seg">
            {(['gross', 'net', 'realized', 'spend'] as Focus[]).map((f) => (
              <button key={f} type="button" onClick={() => setFocus(f)} aria-pressed={focus === f}>{FOCUS_LABEL[f]}</button>
            ))}
          </div>
        }
      >
        <EChart option={options?.trend ?? null} height={320} ariaLabel="Sales, spend and return on ad spend over time" />
      </Panel>

      <div className="nka-two">
        <Panel title={noProfit ? 'From gross sales to ad spend' : 'From gross sales to profit'} hint="What comes off on the way, for this period">
          <EChart option={options?.waterfall ?? null} height={320} ariaLabel="Sales waterfall" />
        </Panel>
        <Panel title="Where orders ended up" hint="Every placed rupee, by where it is now">
          <EChart option={options?.sankey ?? null} height={320} ariaLabel="Order lifecycle" />
        </Panel>
      </div>

      <Panel title="Where sales came from" hint={`Net sales by channel · ${filters.model === 'first' ? 'first' : filters.model === 'last' ? 'last' : 'weighted'} touch`}>
        <EChart option={options?.donut ?? null} height={300} ariaLabel="Net sales by channel" />
      </Panel>
    </div>
  );
}
