'use client';

/**
 * /analytics in the NEW design: "Chats and messages" (how fast you answer,
 * when people write, what Meta charges). The page owns the period and the
 * request; this file only draws the same fields as the legacy page.
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Loader2 } from 'lucide-react';
import type { ChatDashboard, ChatPreset, ChatTrendPoint, HeatPoint, Kpi } from '@/components/analytics/chat-dashboard-types';
import { useAdChats } from '@/components/analytics/ad-attribution';
import { Paper, Rs, num } from '@/components/new/money/parts';
import type { MessageCost } from '@/lib/crm-types';
import { fmtDate } from '@/lib/utils';

const n0 = (v: number) => (Number.isFinite(v) ? Math.round(v).toLocaleString('en-US') : '—');
const pct = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)}%`;
const usd = (v: number) => `$${v < 1 ? v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '') : v.toFixed(2)}`;

/** 412 → [["7","min"]], 5040 → [["1","h"],["24","min"]]. Null when unknown. */
function durParts(sec: number | null | undefined): Array<[string, string]> | null {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return null;
  if (sec < 60) return [[String(Math.round(sec)), 'sec']];
  const min = Math.round(sec / 60);
  if (min < 60) return [[String(min), 'min']];
  const m = min % 60;
  return [[String(Math.floor(min / 60)), 'h'], ...(m ? [[String(m), 'min'] as [string, string]] : [])];
}
const dur = (sec: number | null | undefined) => durParts(sec)?.map((p) => p.join(' ')).join(' ') ?? '—';

const DAYS: Array<[number, string, string]> = [
  [1, 'Mon', 'Monday'], [2, 'Tue', 'Tuesday'], [3, 'Wed', 'Wednesday'], [4, 'Thu', 'Thursday'], [5, 'Fri', 'Friday'], [6, 'Sat', 'Saturday'], [0, 'Sun', 'Sunday'],
];
const clock = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;

function Change({ k, fmt, downIsGood }: { k: Kpi; fmt: (v: number) => string; downIsGood?: boolean }) {
  if (k.prev == null) return null;
  if (k.deltaPct == null) return <>{fmt(k.prev)} the period before</>;
  if (k.deltaPct === 0) return <>Same as the period before</>;
  const up = k.deltaPct > 0;
  return (
    <>
      <b className={up !== !!downIsGood ? 'nk-up' : 'nk-down'}>{up ? 'Up' : 'Down'} {Math.abs(k.deltaPct).toFixed(1)}%</b> from {fmt(k.prev)}
    </>
  );
}

type Show = 'received' | 'sent';
function Trend({ data }: { data: ChatDashboard }) {
  const [show, setShow] = useState<Show>('received');
  const hour = data.range.granularity === 'hour';
  const label = (b: string) => (hour ? b.slice(11, 16) : `${Number(b.slice(8, 10))}/${Number(b.slice(5, 7))}`);
  const vals = data.trend.map((r: ChatTrendPoint) => r[show]);
  const max = Math.max(1, ...vals);
  const best = vals.indexOf(Math.max(...vals));
  return (
    <Paper
      title={hour ? 'Messages, hour by hour' : 'Messages, day by day'}
      link={
        <div className="nko-seg" role="group" aria-label="What the columns show">
          <button type="button" aria-pressed={show === 'received'} onClick={() => setShow('received')}>They wrote</button>
          <button type="button" aria-pressed={show === 'sent'} onClick={() => setShow('sent')}>You sent</button>
        </div>
      }
    >
      {!data.trend.length ? <p className="nko-muted">No messages in this period.</p> : (
        <>
          <div className="nk-cols" role="img" aria-label={`Most on ${label(data.trend[best].bucket)}: ${n0(vals[best])} messages`}>
            {data.trend.map((r, i) => (
              <i key={r.bucket} className={i === best ? 'on' : ''} style={{ height: `${Math.max(1, (vals[i] / max) * 100)}%` }}
                title={`${label(r.bucket)}: ${n0(r.received)} received, ${n0(r.sent)} sent, ${n0(r.delivered)} delivered, ${n0(r.read)} read`} />
            ))}
          </div>
          <div className="nk-cols-x">
            <span>{label(data.trend[0].bucket)}</span>
            <span>most {label(data.trend[best].bucket)}: {n0(vals[best])}</span>
            <span>{label(data.trend[data.trend.length - 1].bucket)}</span>
          </div>
        </>
      )}
    </Paper>
  );
}

/** Day by three-hour block with the counts printed, so it reads without a mouse. */
function When({ heat }: { heat: HeatPoint[] }) {
  const { grid, max, top, hours } = useMemo(() => {
    const g: number[][] = Array.from({ length: 7 }, () => new Array<number>(8).fill(0));
    const h = new Array<number>(24).fill(0);
    for (const p of heat) {
      if (p.dow < 0 || p.dow > 6 || p.hour < 0 || p.hour > 23) continue;
      g[p.dow][Math.floor(p.hour / 3)] += p.count;
      h[p.hour] += p.count;
    }
    let t = { v: 0, d: 0, b: 0 };
    g.forEach((row, d) => row.forEach((v, b) => { if (v > t.v) t = { v, d, b }; }));
    return { grid: g, max: t.v, top: t, hours: h };
  }, [heat]);
  if (!max) return <Paper title="When customers write"><p className="nko-muted">Nobody wrote in this period.</p></Paper>;
  const hMax = Math.max(1, ...hours);
  const hTop = hours.indexOf(Math.max(...hours));
  return (
    <Paper title="When customers write">
      <p className="nkm-say mb-3">
        Most on <b>{DAYS.find(([d]) => d === top.d)![2]}, {clock(top.b * 3)} to {clock(top.b * 3 + 3)}</b>. The busiest hour of the day starts at {clock(hTop)}.
      </p>
      <div className="nkr-heat" role="table" aria-label="Messages by day and time">
        <div role="row"><span role="columnheader" /><>{grid[0].map((_, b) => <span key={b} role="columnheader">{b * 3}</span>)}</></div>
        {DAYS.map(([d, short, full]) => (
          <div key={d} role="row">
            <span role="rowheader">{short}</span>
            {grid[d].map((v, b) => (
              <i key={b} role="cell" data-hot={v / max > 0.75 || undefined} title={`${full} ${clock(b * 3)} to ${clock(b * 3 + 3)}: ${n0(v)} messages`}
                style={{ background: v ? `color-mix(in srgb, var(--nf-move) ${Math.round(8 + (v / max) * 72)}%, var(--nf-paper))` : 'var(--nf-inset)' }}>
                {v >= 10000 ? `${Math.round(v / 1000)}k` : v}
              </i>
            ))}
          </div>
        ))}
      </div>
      <div className="nk-cols" style={{ height: 64 }} aria-hidden="true">
        {hours.map((v, h) => <i key={h} className={h === hTop ? 'on' : ''} style={{ height: `${Math.max(1, (v / hMax) * 100)}%` }} title={`${clock(h)}: ${n0(v)} messages`} />)}
      </div>
      <div className="nk-cols-x"><span>0:00</span><span>all days together, by hour</span><span>23:00</span></div>
    </Paper>
  );
}

const COST_NAME: Record<MessageCost['byCategory'][number]['category'], string> = {
  marketing: 'Offers (marketing)', utility: 'Order news (utility)', service: 'Replies in a chat', authentication: 'Login codes', other: 'Other',
};
function Cost({ cost }: { cost: MessageCost }) {
  const tracked = cost.charged + cost.free;
  const since = fmtDate(cost.trackedSince);
  const rate = cost.local?.rate ?? 1;
  const cur = cost.local?.currency ?? 'USD';
  return (
    <Paper title="What Meta charges (estimate)">
      {tracked === 0 ? (
        <p className="nkm-say">No priced messages in this period. Meta tells us the price after a message is delivered, and we count since {since}.</p>
      ) : (
        <>
          <p className="nk-big" style={{ fontSize: 46 }}>{cost.local ? <Rs v={cost.local.cost} cur={cur} size={46} /> : usd(cost.costUsd)}</p>
          <p className="nkm-say mt-1">{n0(cost.charged)} messages charged, {n0(cost.free)} free.{cost.local ? ` That is ${usd(cost.costUsd)}.` : ''}</p>
          <div className="mt-1">
            {cost.byCategory.filter((c) => c.charged || c.free).map((c) => (
              <div key={c.category} className="nko-rowline">
                <div className="flex items-center gap-3">
                  <span className="nko-grow">
                    <b className="block">{COST_NAME[c.category]}</b>
                    <small className="nko-muted text-[14px]">{n0(c.charged)} charged{c.rate > 0 ? ` at ${usd(c.rate)}` : ''}, {n0(c.free)} free</small>
                  </span>
                  {cost.local ? <Rs v={c.costUsd * rate} cur={cur} size={20} /> : <span className="nk-code text-[20px]">{usd(c.costUsd)}</span>}
                </div>
              </div>
            ))}
          </div>
          {cost.freeAllowance > 0 || cost.freeAdWindow > 0 ? (
            <p className="nko-muted mt-2 text-[14px]">
              Why free: {[cost.freeAllowance > 0 && `${n0(cost.freeAllowance)} inside Meta's 1,000 free replies a month`, cost.freeAdWindow > 0 && `${n0(cost.freeAdWindow)} in the free days after an ad chat`].filter(Boolean).join(', ')}.
            </p>
          ) : null}
        </>
      )}
      {cost.untracked > 0 ? <p className="nko-note wait mt-3">{n0(cost.untracked)} messages are not in this number. They are older than {since}, or Meta has not reported them yet.</p> : null}
      <p className="nko-muted mt-3 text-[14px]">Meta&apos;s invoice is the final amount.{cost.local ? ` Counted at ${cost.local.rate.toFixed(2)} ${cur} for a dollar.` : ''}</p>
    </Paper>
  );
}

function AdChats() {
  const rows = useAdChats();
  const [all, setAll] = useState(false);
  const shown = all ? rows ?? [] : (rows ?? []).slice(0, 5);
  const top = Math.max(1, ...(rows ?? []).map((r) => r.chats));
  return (
    <Paper title="Chats that an ad opened" link={<Link className="nk-a" href="/orders/attribution">Their orders</Link>}>
      {rows === null ? <div className="flex justify-center py-6"><Loader2 size={22} className="animate-spin nko-muted" /></div> : !rows.length ? (
        <p className="nko-muted">No chat has come from an ad or a post yet.</p>
      ) : (
        <>
          <p className="nko-muted text-[14px]">All time, not only this period.</p>
          {shown.map((r) => (
            <div key={r.sourceId} className="nko-rowline">
              <div className="flex items-baseline gap-3">
                <b className="nko-grow nk-cut2">
                  {r.sourceUrl ? (
                    <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">{r.headline || r.sourceId} <ExternalLink size={13} className="inline" /></a>
                  ) : r.headline || r.sourceId}
                </b>
                <span className="nk-code text-[20px]">{n0(r.chats)}</span>
              </div>
              <div className="nko-meter"><i style={{ width: `${(r.chats / top) * 100}%` }} /></div>
              <p className="nko-muted text-[14px]">
                {n0(r.contacts)} {r.contacts === 1 ? 'person' : 'people'}, {n0(r.orders)} order{r.orders === 1 ? '' : 's'}{r.chats ? ` (${Math.round((r.orders / r.chats) * 100)} per 100 chats)` : ''}{r.lastAt ? `, last on ${fmtDate(r.lastAt)}` : ''}
              </p>
            </div>
          ))}
          {rows.length > 5 ? <button type="button" className="nk-a mt-2" onClick={() => setAll((v) => !v)}>{all ? 'Show less' : `Show all ${rows.length}`}</button> : null}
        </>
      )}
    </Paper>
  );
}

function PlanLine({ name, v, limit }: { name: string; v: number; limit: number }) {
  const share = limit > 0 ? Math.min(100, (v / limit) * 100) : 0;
  return (
    <div className="nko-rowline">
      <div className="flex items-baseline gap-3">
        <b className="nko-grow">{name}</b>
        <span className="nko-muted text-[14px]"><span className="nk-code text-[19px]" style={{ color: 'var(--nf-ink)' }}>{n0(v)}</span> {limit > 0 ? `of ${n0(limit)}` : 'no limit'}</span>
      </div>
      {limit > 0 ? <div className="nko-meter"><i style={{ width: `${share}%`, background: share > 80 ? 'var(--nk-stop-text)' : undefined }} /></div> : null}
    </div>
  );
}

export function ChatReportNew({
  data, loading, preset, setPreset, presets, customFrom, setCustomFrom, customTo, setCustomTo, compare, setCompare, reload,
}: {
  data: ChatDashboard | null;
  loading: boolean;
  preset: ChatPreset;
  setPreset: (p: ChatPreset) => void;
  presets: Array<{ key: ChatPreset; label: string }>;
  customFrom: string;
  setCustomFrom: (v: string) => void;
  customTo: string;
  setCustomTo: (v: string) => void;
  compare: boolean;
  setCompare: (v: boolean) => void;
  reload: () => void;
}) {
  return (
    <div className="nko-page nkr-report">
      <div className="nko-head">
        <div className="nko-grow">
          <h1>Chats and messages</h1>
          <p>How fast you answer, when people write, and what Meta charges.</p>
        </div>
      </div>
      <div className="nko-tools">
        <div className="nko-scrollx">
          <div className="nko-seg" role="group" aria-label="Period">
            {presets.map((p) => <button key={p.key} type="button" aria-pressed={preset === p.key} onClick={() => setPreset(p.key)}>{p.label}</button>)}
          </div>
        </div>
        <label className="nkr-check"><input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} /> Compare with the period before</label>
      </div>
      {preset === 'custom' ? (
        <div className="nko-day">
          <input type="date" aria-label="From" value={customFrom} max={customTo} onChange={(e) => setCustomFrom(e.target.value)} />
          <span>to</span>
          <input type="date" aria-label="To" value={customTo} min={customFrom} onChange={(e) => setCustomTo(e.target.value)} />
        </div>
      ) : null}

      {data ? <Body data={data} loading={loading} /> : loading ? (
        <div className="nko-card pad flex justify-center py-14"><Loader2 size={28} className="animate-spin nko-muted" /></div>
      ) : (
        <div className="nko-note stop"><span className="nko-grow">The report did not load.</span><button type="button" className="font-bold underline" onClick={reload}>Try again</button></div>
      )}
    </div>
  );
}

function Body({ data, loading }: { data: ChatDashboard; loading: boolean }) {
  const k = data.kpis;
  const first = durParts(k.avgFirstResponseSec.value);
  const f = data.funnel;
  const st = data.statusBreakdown;
  const stAll = Math.max(1, st.open + st.pending + st.resolved);
  const agents = [...data.agents].sort((a, b) => (a.avgResponseSec ?? Infinity) - (b.avgResponseSec ?? Infinity));
  const u = data.usage;
  const figures: Array<[string, Kpi, (v: number) => string]> = [
    ['Active chats', k.activeConversations, n0],
    ['People you talked with', k.uniqueContactsEngaged, n0],
    ['New contacts', k.newContacts, n0],
    ['Messages you got', k.messagesReceived, n0],
    ['Messages you sent', k.messagesSent, n0],
    ['Your messages delivered', k.deliveryRate, pct],
    ['Your messages read', k.readRate, pct],
    ['Chats where they replied', k.replyRate, pct],
    ['Handled by a bot', k.botHandledPct, pct],
  ];
  const flow: Array<[string, number]> = [['Sent', f.sent], ['Delivered', f.delivered], ['Read', f.read]];

  return (
    <div className="nk-grid" style={loading ? { opacity: 0.6, pointerEvents: 'none' } : undefined}>
      <div className="nk-stack">
        <Paper>
          <p className="nkm-lbl">A new message usually gets an answer in</p>
          <p className="nk-hero nkm-hero">{first ? first.map(([v, unit]) => <span key={unit}>{v}<small style={{ marginLeft: 6 }}>{unit}</small></span>) : '—'}</p>
          <p className="nkm-say">
            {!first ? 'No answered message in this period.' : k.avgFirstResponseSec.prev ? (
              k.avgFirstResponseSec.deltaPct === 0 || k.avgFirstResponseSec.deltaPct == null ? <>Same as the period before.</> : (
                <><b className={k.avgFirstResponseSec.deltaPct < 0 ? 'nk-up' : 'nk-down'}>{k.avgFirstResponseSec.deltaPct < 0 ? 'Faster' : 'Slower'}</b> than the period before ({dur(k.avgFirstResponseSec.prev)}).</>
              )
            ) : 'Half of the answers were faster than this.'}
          </p>
          {first ? <p className="nko-muted mt-1 text-[14px]">Bots and automatic messages count too. Your team&apos;s own times are under &ldquo;Who answers&rdquo;.</p> : null}
        </Paper>
        <Trend data={data} />
        <When heat={data.hourlyHeatmap} />
        <Paper title="The figures" flush>
          {figures.map(([name, v, fmt]) => (
            <div key={name} className="nko-li">
              <span className="nko-grow"><span className="t">{name}</span><span className="s"><Change k={v} fmt={fmt} /></span></span>
              <span className="nk-code" style={{ fontSize: 24 }}>{fmt(v.value)}</span>
            </div>
          ))}
        </Paper>
        <Paper title="Who writes the most" flush>
          {!data.topContacts.length ? <p className="nk-empty">Nobody wrote in this period.</p> : data.topContacts.map((c) => (
            <Link key={c.contactId} href={`/contacts/${c.contactId}`} className="nko-li">
              <span className="nko-grow"><span className="t nko-cut">{c.name || c.phone || 'No name'}</span>{c.name ? <span className="s">{c.phone}</span> : null}</span>
              <span className="nk-code text-[20px]">{num(c.messages)}</span>
            </Link>
          ))}
        </Paper>
      </div>

      <div className="nk-stack">
        <Paper title="Who answers">
          {!agents.length ? <p className="nko-muted">Nobody on the team wrote in this period.</p> : agents.map((a) => (
            <div key={a.userId} className="nko-rowline">
              <div className="flex items-center gap-3">
                <span className="nko-grow"><b className="block nko-cut">{a.name}</b><small className="nko-muted text-[14px]">{n0(a.sent)} messages in {n0(a.conversations)} chats</small></span>
                <span className="text-right"><span className="nk-code text-[22px]">{dur(a.avgResponseSec)}</span><small className="nko-muted block text-[13px]">to answer</small></span>
              </div>
              {a.orders > 0 ? <p className="nko-muted text-[14px]">{n0(a.orders)} order{a.orders === 1 ? '' : 's'} made{a.orderValue > 0 ? <>, net sales <Rs v={a.orderValue} cur={a.currency} size={17} /></> : null}</p> : null}
            </div>
          ))}
        </Paper>

        <Paper title="What happens to your messages">
          {flow.map(([name, v], i) => (
            <div key={name} className="nko-step">
              <span className="nko-grow"><b>{name}</b></span>
              <span className="nk-code text-[22px]">{n0(v)}</span>
              {i > 0 && f.sent > 0 ? <span className="nko-muted w-10 text-right text-[14px]">{Math.round((v / f.sent) * 100)}%</span> : <span className="w-10" />}
              <i><span style={{ width: `${f.sent ? Math.min(100, (v / f.sent) * 100) : 0}%` }} /></i>
            </div>
          ))}
          <p className="nko-muted mt-2 text-[14px]">Customers replied in {n0(f.replied)} chats.</p>
        </Paper>

        <Paper title="Chats in this period">
          {st.open + st.pending + st.resolved === 0 ? <p className="nko-muted">No chats in this period.</p> : (
            <>
              <div className="nko-split tall" style={{ marginTop: 4 }} aria-hidden="true">
                <i className="move" style={{ width: `${(st.open / stAll) * 100}%` }} />
                <i className="wait" style={{ width: `${(st.pending / stAll) * 100}%` }} />
                <i className="go" style={{ width: `${(st.resolved / stAll) * 100}%` }} />
              </div>
              <div className="nko-key">
                <span><i className="move" />Open <b>{n0(st.open)}</b></span>
                <span><i className="wait" />Pending <b>{n0(st.pending)}</b></span>
                <span><i className="go" />Closed <b>{n0(st.resolved)}</b></span>
              </div>
            </>
          )}
        </Paper>

        <Cost cost={data.cost} />
        <AdChats />

        <Paper title={`Your plan, ${u.period}`} link={<Link className="nk-a" href="/billing">Your plan</Link>}>
          {u.limits ? (
            <>
              <PlanLine name="Contacts" v={u.usage.contactsStored} limit={u.limits.contactLimit} />
              <PlanLine name="Templates" v={u.usage.templatesUsed} limit={u.limits.templateLimit} />
              <p className="nko-muted mt-2 text-[14px]">{n0(u.usage.messagesSent)} messages sent and {n0(u.usage.webhookCalls)} webhook calls this month.</p>
            </>
          ) : <p className="nko-muted">This workspace has no plan.</p>}
        </Paper>
      </div>
    </div>
  );
}
