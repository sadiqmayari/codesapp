'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { GitBranch, Users } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { count, fullMoney, money, pct, ratio } from '@/lib/format-number';
import { growthApi, MODEL_LABEL, type Accounts, type Attribution, type Customers, type Model, type Overview, type ReconcileLine, type Reconciliation } from '@/lib/growth';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { useGrowth } from '@/components/growth/growth-filters';
import { EChart, useChartTheme } from '@/components/growth/echart';
import { barOption, channelDonut, cohortHeatmap, funnelOption, journeySankey, newVsReturning } from '@/components/growth/chart-options';
import { useBaseCurrency } from '@/components/growth/insights';
import { ErrorNote, Panel, useGrowthData } from '@/components/growth/ui';
import { EvenBar, evenWord } from './even-bar';

/** New design: the other Growth read pages. Same endpoints and figures as the legacy pages, one answer first. */

const MODELS: Model[] = ['first', 'last', 'lnd', 'linear', 'position', 'decay'];

export function Loading() {
  return (
    <div className="nka-stack">
      <Skeleton className="h-44 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}

export function Fig({ k, v, title, hint }: { k: string; v: string; title?: string; hint?: string }) {
  return (
    <div className="nka-fig" style={{ cursor: 'default' }}>
      <span className="k" style={{ display: 'block' }}>
        {k}
        {hint && <small className="nka-muted" style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>{hint}</small>}
      </span>
      <span className="v" title={title}>{v}</span>
    </div>
  );
}

/* ------------------------------------------------------------- channels */
export function ChannelsNew() {
  const { mode } = useGrowth();
  const theme = useChartTheme();
  const { data: raw, loading, error } = useGrowthData<Overview>((q, signal) => growthApi.overview({ ...q, compare: 'none' }, { signal }));
  const { data: accts } = useGrowthData<Accounts>(() => growthApi.accounts(), 'accounts');
  const data = raw && Array.isArray(raw.channels) && raw.kpis ? raw : null;
  const donut = useMemo(() => (data && theme ? channelDonut(data, theme, mode, 'net sales') : null), [data, theme, mode]);

  if (error) return <ErrorNote message={error} />;
  if (loading && !data) return <Loading />;
  const cur = data?.currency ?? null;
  const be = data?.kpis.breakEvenRoas?.value ?? null;
  const connected = new Set((accts?.accounts ?? []).map((a) => a.platform));
  const rows = [...(data?.channels ?? [])].sort((a, b) => b.net - a.net);
  const totalNet = rows.reduce((a, c) => a + c.net, 0) || 1;

  return (
    <div className="nka-stack">
      <div className="nka-side">
        {(accts?.platforms ?? []).map((p) => {
          const on = connected.has(p.platform);
          return on || !p.available ? (
            <span key={p.platform} className="nka-chip" style={{ opacity: on ? 1 : 0.6 }}>
              {p.label} <span className={on ? 'nka-tag move' : 'nka-tag'}>{on ? 'Connected' : 'Coming soon'}</span>
            </span>
          ) : (
            <Link key={p.platform} href="/growth/connections" className="nka-chip">{p.label} <span className="nka-tag">Connect</span></Link>
          );
        })}
      </div>

      <div className="nka-top">
        <section className="nk-card">
          <div className="nk-card-h">
            <h2>Where sales came from</h2>
            {be != null && <span className="nka-sm nka-muted">You break even at <b className="nk-code">{be.toFixed(2)}</b></span>}
          </div>
          <div className="nka-list">
            {rows.map((c) => {
              const word = c.paid && c.spend > 0 ? evenWord(c.roas, be) : null;
              return (
                <div key={c.channel} className="nka-item">
                  <div className="nka-row">
                    <div className="nka-grow">
                      <span className="name">{c.label}</span>
                      <span className="nka-sm nka-muted">{((c.net / totalNet) * 100).toFixed(0)}% of net sales{c.paid ? '' : ' · no ad spend'}</span>
                    </div>
                    <div style={{ textAlign: 'right', flex: 'none' }}>
                      <div className="roas" title={fullMoney(c.net, cur)}>{money(c.net, cur, mode)}</div>
                      {word && <div className={word === 'earns' ? 'word nka-go' : 'word nka-stop'}>{ratio(c.roas)} · {word}</div>}
                    </div>
                  </div>
                  {c.paid && c.spend > 0 ? (
                    <div style={{ marginTop: 8 }}><EvenBar value={c.roas} even={be} small /></div>
                  ) : (
                    <div className="nka-bar" style={{ marginTop: 8 }}><b style={{ width: `${(c.net / totalNet) * 100}%` }} /></div>
                  )}
                  <div className="facts">
                    <span>Spent <b title={fullMoney(c.spend, cur)}>{c.paid ? money(c.spend, cur, mode) : '—'}</b></span>
                    <span>Orders <b>{Math.round(c.orders).toLocaleString()}</b></span>
                    <span>Expected net <b title={fullMoney(c.expected, cur)}>{money(c.expected, cur, mode)}</b></span>
                    <span>New customers <b>{Math.round(c.newCustomers).toLocaleString()}</b></span>
                    <span>Expected back per rupee <b>{c.paid ? ratio(c.expRoas) : '—'}</b></span>
                  </div>
                </div>
              );
            })}
            {!rows.length && <p className="nka-sm nka-muted" style={{ padding: '12px 4px' }}>No sales in this period.</p>}
          </div>
        </section>
        <Panel title="Share of net sales" hint="By channel, under the model in the toolbar">
          <EChart option={donut} height={320} ariaLabel="Channel mix" />
        </Panel>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- attribution */
function ModelRows({ rows, model, cur }: { rows: Array<{ key: string; name: string; byModel: Partial<Record<Model, number>> }>; model: Model; cur: string | null }) {
  const { mode } = useGrowth();
  const max = Math.max(1, ...rows.map((r) => r.byModel[model] ?? 0));
  return (
    <div className="nka-list">
      {rows.map((r) => {
        const v = r.byModel[model] ?? 0;
        const swing = (r.byModel.last ?? 0) - (r.byModel.first ?? 0);
        return (
          <details key={r.key} className="nka-item nka-sub">
            <summary>
              <span className="nka-row">
                <span className="name nka-grow" title={r.name}>{r.name}</span>
                <span className="roas" title={fullMoney(v, cur)}>{money(v, cur, mode)}</span>
              </span>
              <span className="nka-bar" style={{ marginTop: 8 }}><b style={{ width: `${(v / max) * 100}%` }} /></span>
            </summary>
            <div className="nka-figs" style={{ gridTemplateColumns: '1fr', marginTop: 6 }}>
              {MODELS.map((m) => (
                <div key={m} className="nka-fig" style={{ cursor: 'default', minHeight: 40 }} aria-current={m === model ? 'true' : undefined}>
                  <span className="k" style={m === model ? { color: 'var(--nf-ink)', fontWeight: 800 } : undefined}>{MODEL_LABEL[m]}</span>
                  <span className="v" style={{ fontSize: 20 }} title={fullMoney(r.byModel[m] ?? 0, cur)}>{money(r.byModel[m] ?? 0, cur, mode)}</span>
                </div>
              ))}
              <div className="nka-fig" style={{ cursor: 'default', minHeight: 40 }}>
                <span className="k">Last click minus first click</span>
                <span className={swing >= 0 ? 'v nka-go' : 'v nka-stop'} style={{ fontSize: 20 }}>{swing >= 0 ? '+' : ''}{money(swing, cur, mode)}</span>
              </div>
            </div>
          </details>
        );
      })}
    </div>
  );
}

const PLATFORM_NAME: Record<string, string> = { meta: 'Meta', google: 'Google', tiktok: 'TikTok', snap: 'Snapchat' };

function ClaimFigs({ r, cur }: { r: ReconcileLine; cur: string | null }) {
  const { mode } = useGrowth();
  const whole = (v: number) => Math.round(v).toLocaleString();
  return (
    <div className="nka-figs">
      <Fig k="Orders it claims" v={whole(r.claimedOrders)} />
      <Fig k="Orders we can trace" v={whole(r.orders)} hint={r.chatOrders >= 1 ? `${whole(r.chatOrders)} from WhatsApp ad chats` : undefined} />
      <Fig k="Kept orders" v={whole(r.keptOrders)} hint="Not cancelled or returned" />
      <Fig k="Sales it claims" v={money(r.claimedValue, cur, mode)} title={fullMoney(r.claimedValue, cur)} />
      <Fig k="Net sales, kept orders" v={money(r.keptNet, cur, mode)} title={fullMoney(r.keptNet, cur)} />
      <Fig k="Spent" v={money(r.spend, cur, mode)} title={fullMoney(r.spend, cur)} />
    </div>
  );
}

/** What each ad platform claims next to what our own orders show. */
function ClaimedVsReal() {
  const { data, error } = useGrowthData<Reconciliation>((q, signal) => growthApi.reconciliation(q, { signal }));
  if (error) return <ErrorNote message={error} />;
  if (!data) return <Skeleton className="h-44 w-full" />;
  if (!Array.isArray(data.platforms) || !data.platforms.length) return null;
  const { health: h, currency: cur } = data;
  return (
    <section className="nk-card">
      <div className="nk-card-h"><h2>Claimed vs real</h2></div>
      <p className="nka-sm nka-muted">
        What each ad platform says it sold, next to the orders we can trace to it. Some gap is normal: platforms also count people who only saw an ad, and they date a sale by the day of the click.
      </p>
      <div className="nka-list">
        {data.platforms.map((p) => {
          const gap = Math.round(p.gapOrders);
          return (
            <details key={p.platform} className="nka-item nka-sub">
              <summary>
                <span className="nka-row">
                  <span className="nka-grow">
                    <span className="name">{PLATFORM_NAME[p.platform] ?? p.platform}</span>
                    <span className="nka-sm nka-muted" style={{ display: 'block' }}>
                      {gap > 0 ? `Claims ${gap.toLocaleString()} more website orders than we can trace` : gap < 0 ? `We trace ${Math.abs(gap).toLocaleString()} more website orders than it claims` : 'Claims match our orders'}
                    </span>
                  </span>
                  <span style={{ textAlign: 'right', flex: 'none' }}>
                    <span className="roas" style={{ display: 'block' }}>{ratio(p.roas)}</span>
                    <span className="nka-sm nka-muted">ROAS · it claims {ratio(p.claimedRoas)}</span>
                  </span>
                </span>
              </summary>
              <ClaimFigs r={p} cur={cur} />
              <div className="nka-list" style={{ marginTop: 8 }}>
                {p.campaigns.slice(0, 15).map((c) => (
                  <details key={c.id ?? 'none'} className="nka-item nka-sub">
                    <summary>
                      <span className="nka-row">
                        <span className="nka-grow" title={c.name}>
                          {c.name}{' '}
                          {!c.matched && <span className="nka-tag wait">{c.id ? 'Not in a connected account' : 'Untagged'}</span>}
                        </span>
                        <span className="nk-code" style={{ flex: 'none', fontSize: 18 }}>
                          {Math.round(c.claimedOrders).toLocaleString()} claimed · {Math.round(c.orders).toLocaleString()} traced
                        </span>
                      </span>
                    </summary>
                    <ClaimFigs r={c} cur={cur} />
                  </details>
                ))}
                {p.campaigns.length > 15 && <p className="nka-sm nka-muted" style={{ padding: '8px 4px' }}>Showing the 15 with the most spend, of {p.campaigns.length}.</p>}
              </div>
            </details>
          );
        })}
      </div>
      <p className="nka-sm nka-muted" style={{ marginTop: 10 }}>
        {h.noVisitPct != null && <>{pct(h.noVisitPct)} of {h.orders.toLocaleString()} orders have no tracked visit. </>}
        {h.unmatchedPct != null && <>{pct(h.unmatchedPct)} of ad orders have no matching campaign. </>}
        {!h.balanced && (
          <b className="nka-stop">Credits add up to {Math.round(h.creditedOrders).toLocaleString()} orders, not {h.orders.toLocaleString()}. Rebuild Growth data in Connections.</b>
        )}
      </p>
    </section>
  );
}

export function AttributionNew() {
  const { filters } = useGrowth();
  const theme = useChartTheme();
  const { data: raw, loading, error } = useGrowthData<Attribution>((q, signal) => growthApi.attribution(q, { signal }));
  const cur = useBaseCurrency();
  const data = raw && Array.isArray(raw.channels) && Array.isArray(raw.campaigns) && raw.ctwa && Array.isArray(raw.lag) && Array.isArray(raw.touches) ? raw : null;

  const charts = useMemo(() => {
    if (!data || !theme) return null;
    const c = data.ctwa;
    return {
      journey: journeySankey(data, theme),
      ctwa: funnelOption(
        ([
          ['Ad link clicks', c.adClicks, theme.blue],
          ['Chats started (Meta)', c.chatsStarted, theme.cyan],
          ['Chats in your inbox', c.chatsInInbox, theme.violet],
          ['Orders (last click)', Math.round(c.orders), theme.brand],
          ['Delivered', Math.round(c.delivered), theme.good],
        ] as Array<[string, number, string]>).filter(([, v]) => v > 0),
        theme,
      ),
      lag: barOption(data.lag.map((l) => l.label), data.lag.map((l) => Number(l.pct.toFixed(1))), theme, (v) => `${v}%`),
    };
  }, [data, theme]);

  if (error) return <ErrorNote message={error} />;
  if (loading && !data) return <Loading />;
  if (!data) return raw ? <ErrorNote message="Could not load this view." /> : null;

  const hasData = data.channels.some((c) => Object.values(c.byModel).some((v) => (v ?? 0) > 0));
  if (!hasData) {
    return (
      <EmptyState icon={GitBranch} title="No orders matched to a source yet"
        description="This fills in as store visits and WhatsApp ad chats are captured. Run “Backfill attribution” in Connections to process past orders." />
    );
  }

  const model = filters.model;
  const top = [...data.channels].sort((a, b) => (b.byModel[model] ?? 0) - (a.byModel[model] ?? 0))[0];
  const total = data.channels.reduce((a, c) => a + (c.byModel[model] ?? 0), 0) || 1;
  const touchTotal = data.touches.reduce((a, x) => a + x.orders, 0) || 1;

  return (
    <div className="nka-stack">
      <section className="nk-card">
        <span className="nka-lbl">Who gets the credit · {MODEL_LABEL[model]} · {data.win}-day window</span>
        {top && (
          <p className="nka-say" style={{ fontSize: 20, fontWeight: 800, margin: '6px 0 4px' }}>
            {top.label} brought {(((top.byModel[model] ?? 0) / total) * 100).toFixed(0)}% of net sales.
          </p>
        )}
        <p className="nka-sm nka-muted">The same orders can be credited six ways. Open a row to see all six. Ads that find new people look best on first click; retargeting and WhatsApp on last click.</p>
        <ModelRows model={model} cur={cur} rows={data.channels.map((c) => ({ key: c.channel, name: c.label, byModel: c.byModel }))} />
      </section>

      <ClaimedVsReal />

      <section className="nk-card">
        <div className="nk-card-h"><h2>Top campaigns</h2></div>
        <p className="nka-sm nka-muted">Campaigns marked (UTM) are named in order links but not found in a connected ad account.</p>
        <ModelRows model={model} cur={cur} rows={data.campaigns.map((c) => ({ key: c.id, name: c.name, byModel: c.byModel }))} />
      </section>

      <div className="nka-two">
        <Panel title="How people found you, then ordered" hint="First touch on the left, last touch before the order on the right">
          <EChart option={charts?.journey ?? null} height={360} ariaLabel="First touch to last touch journeys" />
        </Panel>
        <Panel title="WhatsApp ads, end to end" hint="From ad click to a delivered parcel, tracked through your inbox">
          <EChart option={charts?.ctwa ?? null} height={360} ariaLabel="Click-to-WhatsApp funnel" />
          {data.ctwa.deliveredValue > 0 && (
            <p className="nka-sm nka-muted" style={{ marginTop: 4 }}>Delivered value from WhatsApp ad chats: <b className="nk-code" style={{ color: 'var(--nf-ink)' }}>{fullMoney(data.ctwa.deliveredValue, cur)}</b></p>
          )}
        </Panel>
      </div>

      <div className="nka-two">
        <Panel title="Days from first click to order" hint="Pick a window in the toolbar that covers most of your orders">
          <EChart option={charts?.lag ?? null} height={260} ariaLabel="Days to convert" />
        </Panel>
        <section className="nk-card">
          <div className="nk-card-h"><h2>Visits before ordering</h2></div>
          <p className="nka-sm nka-muted">Marketing visits in the 28 days before each order</p>
          <ul style={{ marginTop: 8 }}>
            {data.touches.slice(0, 8).map((t) => {
              const share = (t.orders / touchTotal) * 100;
              return (
                <li key={t.touches} className="nka-row" style={{ minHeight: 36 }}>
                  <span className="nka-sm nka-muted" style={{ width: 116, flex: 'none' }}>{t.touches === 0 ? 'No tracked visit' : `${t.touches} visit${t.touches > 1 ? 's' : ''}`}</span>
                  <span className="nka-bar nka-grow"><b style={{ width: `${share}%` }} /></span>
                  <b className="nk-code" style={{ width: 44, textAlign: 'right', fontSize: 18 }}>{share.toFixed(0)}%</b>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ customers */
export function CustomersNew() {
  const { mode } = useGrowth();
  const theme = useChartTheme();
  const cur = useBaseCurrency();
  const { data: raw, loading, error } = useGrowthData<Customers>((q, signal) => growthApi.customers(q, { signal }));
  const data = raw && Array.isArray(raw.cohorts) && Array.isArray(raw.series) ? raw : null;

  const charts = useMemo(() => {
    if (!data || !theme) return null;
    return { cohort: cohortHeatmap(data, theme, mode, cur), nvr: newVsReturning(data, theme, mode, cur) };
  }, [data, theme, mode, cur]);

  if (error) return <ErrorNote message={error} />;
  if (loading && !data) return <Loading />;
  if (!data) return raw ? <ErrorNote message="Could not load this view." /> : null;
  if (!data.cohorts.length && !data.newCustomers) {
    return <EmptyState icon={Users} title="No customers in this period" description="This builds up as orders are placed and delivered." />;
  }

  const good = data.ltvToCac != null && data.ltvToCac >= 3;
  return (
    <div className="nka-stack">
      <div className="nka-top">
        <section className="nk-card">
          <div className="nka-row nka-between nka-wrap">
            <span className="nka-lbl">A new customer costs you in ads (nCAC)</span>
            {data.ltvToCac != null && <span className={good ? 'nka-tag go' : 'nka-tag wait'}>{good ? 'Pays back well' : 'Pays back slowly'}</span>}
          </div>
          <div className="nk-hero nka-hero" title={fullMoney(data.ncac, cur)}>{money(data.ncac, cur, mode)}</div>
          <p className="nka-say">
            {data.ltv90 != null ? (
              <>Each one brings <b className="nk-code" title={fullMoney(data.ltv90, cur)}>{money(data.ltv90, cur, mode)}</b> in their first 90 days{data.ltvToCac != null ? <>, that is <b className="nk-code">{data.ltvToCac.toFixed(1)}</b> back for every rupee spent to win them</> : null}.</>
            ) : (
              <>The 90-day value per customer needs 3 months of orders.</>
            )}
          </p>
        </section>
        <section className="nk-card">
          <div className="nk-card-h"><h2>The figures</h2></div>
          <div className="nka-figs" style={{ gridTemplateColumns: '1fr' }}>
            <Fig k="New customers" hint="First order in the period that was not cancelled" v={count(data.newCustomers, mode)} />
            <Fig k="90-day value against cost (LTV : CAC)" v={data.ltvToCac != null ? `${data.ltvToCac.toFixed(1)} : 1` : '—'} />
            <Fig k="Days to earn the ad cost back" v={data.paybackDays != null ? `${data.paybackDays} days` : '—'} />
            <Fig k="Sales from returning customers" v={pct(data.returningShare, 0)} />
          </div>
        </section>
      </div>
      <Panel title="Sales per customer, by the month of their first order" hint="Running net sales per customer · month 0 is the month of the first order · group size in brackets">
        <EChart option={charts?.cohort ?? null} height={Math.max(260, data.cohorts.length * 44 + 90)} ariaLabel="Customer cohorts" />
      </Panel>
      <Panel title="New and returning customers" hint="Net sales per day">
        <EChart option={charts?.nvr ?? null} height={280} ariaLabel="New versus returning revenue" />
      </Panel>
    </div>
  );
}
