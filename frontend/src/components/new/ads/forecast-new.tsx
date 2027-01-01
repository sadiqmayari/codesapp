'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { fullMoney, money, ratio } from '@/lib/format-number';
import { growthApi, type Forecast } from '@/lib/growth';
import { simulateBudgets, STOP_LABEL } from '@/lib/growth-sim';
import { hidesProfit } from '@/lib/roles';
import { useAuth } from '@/context/auth-context';
import { useGrowth } from '@/components/growth/growth-filters';
import { EChart, useChartTheme } from '@/components/growth/echart';
import { pacingOption } from '@/components/growth/chart-options';
import { ErrorNote, Panel } from '@/components/growth/ui';
import { TargetCoachCard } from '@/components/growth/target-coach';
import { PlatformMark } from './campaign-accounts';
import { Fig, Loading } from './read-pages-new';

/** New design: where the month is likely to end, the target, and "what if I move a budget". */

type Metric = 'net' | 'gross' | 'spend';
const METRIC_LABEL: Record<Metric, string> = { net: 'Net sales', gross: 'Gross sales', spend: 'Ad spend' };
const SHOWN = 8;

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const signed = (v: number) => `${v > 0 ? '+' : ''}${v}%`;

export function ForecastNew() {
  const { filters, version, mode } = useGrowth();
  const noProfit = hidesProfit(useAuth().user);
  const theme = useChartTheme();
  const [data, setData] = useState<Forecast | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [metric, setMetric] = useState<Metric>('net');
  // Only the budgets a person moved: an untouched campaign is exactly "now".
  const [budgets, setBudgets] = useState<Record<string, number>>({});
  const [all, setAll] = useState(false);

  useEffect(() => {
    let live = true;
    growthApi
      .forecast(filters.storeId ?? undefined)
      .then((f) => {
        if (!live) return;
        if (!f?.net || !Array.isArray(f.simulator?.running)) {
          setError('Could not load the forecast.');
          return;
        }
        setError(null);
        setData(f);
        setBudgets({});
      })
      .catch((e) => live && setError(e instanceof ApiError ? e.userMessage : 'Could not load the forecast.'));
    return () => {
      live = false;
    };
  }, [filters.storeId, version]);

  const option = useMemo(() => (data && theme ? pacingOption(data, metric, theme, mode) : null), [data, theme, metric, mode]);
  const sim = useMemo(() => (data ? simulateBudgets(data.simulator.running, budgets, data.breakEvenRoas) : null), [data, budgets]);

  if (error) return <ErrorNote message={error} />;
  if (!data || !sim) return <Loading />;

  const m = data[metric];
  const cur = data.currency;
  const be = data.breakEvenRoas;
  const pace = m.lastMonthToDate > 0 ? (m.mtd / m.lastMonthToDate) * 100 : null;
  const vsLast = m.lastMonthTotal ? ((m.projected.p50 - m.lastMonthTotal) / m.lastMonthTotal) * 100 : null;
  const span = Math.max(m.projected.p90, m.lastMonthTotal, 1);
  const cal = data.calibration;
  const past = m.past;
  const toReturn = data.netBeforeReturns - data.net.mtd;
  const { stopped, shared } = data.simulator;
  const moved = Object.keys(budgets).length > 0;

  return (
    <div className="nka-stack">
      <div className="nka-side">
        <div role="group" aria-label="Metric" className="nk-seg">
          {(Object.keys(METRIC_LABEL) as Metric[]).map((k) => (
            <button key={k} type="button" onClick={() => setMetric(k)} aria-pressed={metric === k}>{METRIC_LABEL[k]}</button>
          ))}
        </div>
      </div>

      <div className="nka-top">
        <section className="nk-card">
          <span className="nka-lbl">{METRIC_LABEL[metric]} · {monthName(data.month)} is likely to end at</span>
          <div className="nk-hero nka-hero" title={fullMoney(m.projected.p50, cur)}>{money(m.projected.p50, cur, mode)}</div>
          <div className="nk-meter" role="img" aria-label="So far this month against the likely month end">
            <b style={{ width: `${Math.min(100, (m.mtd / span) * 100)}%`, background: 'var(--nf-ink)' }} />
            <i style={{ left: `${Math.min(100, (m.projected.p50 / span) * 100)}%` }} />
          </div>
          <div className="nka-even-cap">
            <span>So far <b className="nk-code" style={{ color: 'var(--nf-ink)' }}>{money(m.mtd, cur, mode)}</b></span>
            <span>Likely between {money(m.projected.p10, cur, mode)} and {money(m.projected.p90, cur, mode)}</span>
          </div>
          <p className="nka-say" style={{ marginTop: 10 }}>
            {vsLast != null && <>That is {Math.abs(vsLast).toFixed(1)}% {vsLast >= 0 ? 'above' : 'below'} last month. </>}
            {past.avgErrorPct != null
              ? <>On day {past.dayOfMonth} of past months this forecast was off by {past.avgErrorPct}% on average.</>
              : <>There are not enough past months yet to say how right it is.</>}
          </p>
        </section>
        <section className="nk-card">
          <div className="nk-card-h"><h2>The figures</h2></div>
          <div className="nka-figs" style={{ gridTemplateColumns: '1fr' }}>
            <Fig k="This month so far" v={money(m.mtd, cur, mode)} title={fullMoney(m.mtd, cur)}
              hint={metric === 'net' && toReturn > 0 ? `After ${money(toReturn, cur, mode)} of open orders that usually come back` : `${day(data.monthStart)} to ${day(data.today)}`} />
            <Fig k="Against last month, same day" hint={`Last month to this day ${money(m.lastMonthToDate, cur, mode)}`} v={pace != null ? `${pace.toFixed(0)}%` : '—'} />
            <Fig k="Last month, whole month" v={money(m.lastMonthTotal, cur, mode)} title={fullMoney(m.lastMonthTotal, cur)} />
          </div>
        </section>
      </div>

      <TargetCoachCard month={data.month} />

      <Panel title={`${METRIC_LABEL[metric]} through ${monthName(data.month)}`} hint="Running total so far, the forecast with its likely range, and last month’s pace">
        <EChart option={option} height={320} ariaLabel="Month pacing forecast" />
      </Panel>

      <section className="nk-card">
        <div className="nk-card-h"><h2>Try a budget</h2></div>
        <p className="nka-sm nka-muted">Running campaigns, at what they spent a day over the last 7 days. Move a budget to see the effect over a month. Nothing changes on the ad platform here.{shared ? ' Includes ad accounts that are not linked to a store.' : ''}</p>
        {!sim.rows.length ? (
          <p className="nka-sm nka-muted" style={{ padding: '16px 0' }}>No campaign is spending right now.</p>
        ) : (
          <div className="nka-top" style={{ marginTop: 8 }}>
            <div className="nka-list">
              {(all ? sim.rows : sim.rows.slice(0, SHOWN)).map((r) => (
                <div key={r.campaignId} className="nka-item">
                  <div className="nka-row nka-between">
                    <label htmlFor={`nb-${r.campaignId}`} className="name nka-grow" title={r.name}>{r.name}</label>
                    <span className="roas">{money(r.budget, cur, 'full')}<small className="nka-sm nka-muted"> a day</small></span>
                  </div>
                  {r.account && <span className="nka-accline">{r.platform && <PlatformMark platform={r.platform} />}<span className="nka-cut">{r.account}</span></span>}
                  {r.days === 0 ? (
                    <div className="facts" style={{ marginTop: 4 }}><span className="nka-tag">Started today, no results yet</span></div>
                  ) : (<>
                  <input id={`nb-${r.campaignId}`} className="nka-range" type="range" min={0} max={Math.max(1000, Math.round(r.dailySpend * 2.5))} step={Math.max(100, Math.round(r.dailySpend / 50))}
                    value={r.budget} onChange={(e) => setBudgets((b) => ({ ...b, [r.campaignId]: Number(e.target.value) }))} />
                  <div className="facts" style={{ marginTop: 0 }}>
                    <span>Now <b>{money(r.dailySpend, cur, mode)}</b> a day</span>
                    <span>Brings back per rupee <b>{ratio(r.roasNow)}</b></span>
                    <span>The next rupee about <b className={be == null ? undefined : r.marginal >= be ? 'nka-go' : 'nka-stop'}>{ratio(r.marginal)}</b></span>
                    {r.thin && <span className="nka-tag wait">Only {r.days} {r.days === 1 ? 'day' : 'days'} of data, a guess</span>}
                    {r.beyond && <span className="nka-tag wait">Far above what it ever spent in a day</span>}
                  </div>
                  </>)}
                </div>
              ))}
              {sim.rows.length > SHOWN && (
                <button type="button" className="nka-btn quiet" style={{ alignSelf: 'flex-start', paddingLeft: 4 }} onClick={() => setAll((v) => !v)}>
                  {all ? 'Show fewer' : `Show all ${sim.rows.length} running campaigns`}
                </button>
              )}
            </div>
            <div className="nka-note" style={{ alignSelf: 'start' }}>
              <b>Over a month, your changes mean</b>
              <div className="nka-figs" style={{ gridTemplateColumns: '1fr', marginTop: 4 }}>
                {([
                  ['Ad spend', sim.deltaSpend, false],
                  ['Net sales', sim.deltaNet, false],
                  ...(noProfit || sim.deltaProfit == null ? [] : [['Profit', sim.deltaProfit, true]]),
                ] as Array<[string, number, boolean]>).map(([k, v, tone]) => (
                  <div key={k} className="nka-fig" style={{ cursor: 'default' }}>
                    <span className="k">{k}</span>
                    <span className={tone && v !== 0 ? (v > 0 ? 'v nka-go' : 'v nka-stop') : 'v'} title={fullMoney(v, cur)}>{v > 0 ? '+' : ''}{money(v, cur, mode)}</span>
                  </div>
                ))}
              </div>
              {be != null && (
                <p className="nka-sm nka-muted" style={{ marginTop: 6 }}>
                  {!noProfit && 'Profit is after product cost, delivery and fees. '}A rupee of ads must bring back {ratio(be)} to break even.
                </p>
              )}
              {moved && <button type="button" className="nka-btn quiet" style={{ paddingLeft: 0 }} onClick={() => setBudgets({})}>Back to today’s budgets</button>}
            </div>
          </div>
        )}
        {stopped.length > 0 && (
          <details className="nka-sub" style={{ marginTop: 12 }}>
            <summary><span className="nka-row nka-between" style={{ minHeight: 44 }}><span className="nka-lbl">Stopped campaigns ({stopped.length})</span><ChevronDown size={18} /></span></summary>
            <p className="nka-sm nka-muted">Spent in the last 60 days, not running now. They are not part of the figures above.</p>
            <div className="nka-list">
              {stopped.map((c) => {
                const back = c.dailySpend > 0 ? c.dailyExpected / c.dailySpend : 0;
                return (
                  <div key={c.campaignId} className="nka-item">
                    <span className="name" title={c.name}>{c.name}</span>
                    {c.account && <span className="nka-accline">{c.platform && <PlatformMark platform={c.platform} />}<span className="nka-cut">{c.account}</span></span>}
                    <div className="facts" style={{ marginTop: 4 }}>
                      <span className="nka-tag">{c.stopped && STOP_LABEL[c.stopped]}</span>
                      {c.lastSpend && <span>Last spent <b>{day(c.lastSpend)}</b></span>}
                      <span>Was <b>{money(c.dailySpend, cur, mode)}</b> a day</span>
                      {c.days > 0 && <span>Brought back per rupee <b className={be == null ? undefined : back >= be ? 'nka-go' : 'nka-stop'}>{ratio(back)}</b></span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </details>
        )}
      </section>

      {(past.months.length > 0 || (cal && cal.weeks.length > 0)) && (
        <section className="nk-card">
          <div className="nk-card-h">
            <h2>How right has this forecast been</h2>
            {past.avgErrorPct != null && (
              <span className={past.avgErrorPct <= 10 ? 'nka-tag go' : past.avgErrorPct <= 25 ? 'nka-tag wait' : 'nka-tag stop'}>off by {past.avgErrorPct}% on average</span>
            )}
          </div>
          {past.months.length > 0 && (
            <>
              <p className="nka-sm nka-muted">{METRIC_LABEL[metric]}: what it would have said on day {past.dayOfMonth} of the month, against how the month ended. The error shrinks as a month goes on.</p>
              <div className="nka-list" style={{ marginTop: 4 }}>
                {past.months.map((w) => (
                  <div key={w.month} className="nka-item">
                    <div className="nka-row nka-between">
                      <b>{monthName(w.month)}</b>
                      <span className={Math.abs(w.errorPct) > 25 ? 'nk-code nka-stop' : 'nk-code'} style={{ fontSize: 20 }}>{signed(w.errorPct)}</span>
                    </div>
                    <div className="facts" style={{ marginTop: 2 }}>
                      <span>Said <b title={fullMoney(w.said, cur)}>{money(w.said, cur, mode)}</b></span>
                      <span>Ended at <b title={fullMoney(w.actual, cur)}>{money(w.actual, cur, mode)}</b></span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          {cal && cal.weeks.length > 0 && (
            <details className="nka-sub" style={{ marginTop: 8 }}>
              <summary><span className="nka-row nka-between" style={{ minHeight: 44 }}><span className="nka-lbl">Delivery share check{cal.errorPct != null ? `, ${signed(cal.errorPct)}` : ''}</span><ChevronDown size={18} /></span></summary>
              <p className="nka-sm nka-muted">Only the share of orders that gets delivered, for weeks at least {cal.settleDays} days old. It says nothing about how many orders will come.</p>
              <div className="nka-list">
                {cal.weeks.map((w) => (
                  <div key={w.week} className="nka-item">
                    <div className="nka-row nka-between">
                      <b>Week {w.week}</b>
                      <span className="nk-code" style={{ fontSize: 20 }}>{w.errorPct == null ? '—' : signed(w.errorPct)}</span>
                    </div>
                    <div className="facts" style={{ marginTop: 2 }}>
                      <span>Said <b title={fullMoney(w.predicted, cur)}>{money(w.predicted, cur, mode)}</b></span>
                      <span>Stayed <b title={fullMoney(w.actual, cur)}>{money(w.actual, cur, mode)}</b></span>
                    </div>
                  </div>
                ))}
              </div>
            </details>
          )}
        </section>
      )}
    </div>
  );
}
