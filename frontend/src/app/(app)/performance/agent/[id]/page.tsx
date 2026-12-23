'use client';

import { useDesign } from '@/lib/design';
import { ProfileTopNew } from '@/components/new/team/profile-new';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ChevronLeft, Trash2 } from 'lucide-react';
import { Bar, ComposedChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { cn, fmtDateTime } from '@/lib/utils';
import { Panel, Avatar, Chip } from '@/components/dashboard/kit';
import { KpiTile, LevelChip, PeriodPicker, StreakChip, usePeriod } from '@/components/performance/kit';
import { CoachCard } from '@/components/performance/coach-card';
import { OrderFunnel, funnelFromSales } from '@/components/performance/funnel';
import { fmtMoney, fmtMoneyShort, addNote, deleteNote, fmtDuration, getAgentProfile, monthLabel, pct, type AgentProfile } from '@/lib/performance';
import { ROLE_LABELS } from '@/lib/crm-types';

const STATUS: Record<string, { label: string; tone: 'good' | 'bad' | 'warn' | 'flat' | 'violet' }> = {
  delivered: { label: 'Delivered', tone: 'good' },
  returned: { label: 'Returned', tone: 'bad' },
  cancelled: { label: 'Cancelled', tone: 'flat' },
  in_transit: { label: 'On the way', tone: 'violet' },
  not_shipped: { label: 'Not shipped', tone: 'warn' },
};

const ACTIVITY: Record<string, string> = {
  created: 'Created order',
  confirmed: 'Confirmed',
  packed: 'Packed',
  booked: 'Booked with courier',
  dispatched: 'Dispatched',
  returned_received: 'Received a return',
};

/** One person's full profile: KPIs, trend, funnel, cities, reasons, orders, activity, notes. */
export default function AgentProfilePage() {
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);
  const { user } = useAuth();
  const toast = useToast();
  const privileged = user?.role === 'owner' || user?.role === 'admin';
  const period = usePeriod('month');
  const [data, setData] = useState<AgentProfile | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [allCities, setAllCities] = useState(false);
  const design = useDesign();

  const load = useCallback(() => {
    setErr(null);
    getAgentProfile(id, period.range)
      .then(setData)
      .catch((e) => setErr(e instanceof ApiError ? e.userMessage : 'Couldn’t load this profile.'));
  }, [id, period.range]);

  useEffect(() => {
    if (Number.isFinite(id)) load();
  }, [id, load]);

  const save = async () => {
    if (!note.trim()) return;
    setSaving(true);
    try {
      const n = await addNote(id, note.trim());
      setData((d) => (d ? { ...d, notes: [n, ...d.notes] } : d));
      setNote('');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save the note');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (noteId: number) => {
    try {
      await deleteNote(noteId);
      setData((d) => (d ? { ...d, notes: d.notes.filter((n) => n.id !== noteId) } : d));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not delete the note');
    }
  };

  if (err) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6">
        <Link href="/performance" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
          <ChevronLeft size={16} aria-hidden="true" /> Performance
        </Link>
        <p className="mt-6 rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">{err}</p>
      </div>
    );
  }

  const r = data?.row ?? null;
  const ops = data?.board === 'ops';
  const cur = data?.currency ?? null;
  const t = data?.teamTotals;
  const teamRR = t && t.shipped ? t.returned / t.shipped : null;
  const chartRows = (data?.daily ?? []).map((d) => ({
    day: d.day.slice(5).replace('-', '/'),
    value: ops ? d.packed : data?.moneyHidden ? d.kept : d.net ?? 0,
    // Same base as every other card: returned ÷ shipped (orders placed that day).
    rr: d.shipped ? Math.round((d.returned / d.shipped) * 100) : null,
  }));

  return (
    <div data-nkp="profile" className="mx-auto flex max-w-[1280px] flex-col gap-5 px-4 py-5 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/performance" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
          <ChevronLeft size={16} aria-hidden="true" /> Performance
        </Link>
        <PeriodPicker p={period} />
      </div>

      {/* Header */}
      {design === 'new' && data ? (
        <ProfileTopNew data={data} />
      ) : (
      <>
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-5">
        {!data ? (
          <div className="h-16 w-full animate-pulse rounded-xl bg-sunken" />
        ) : (
          <>
            <div className="flex items-center gap-4">
              <Avatar name={data.user.name} i={data.user.id} size={60} />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-extrabold tracking-tight text-ink">{data.user.name}</h1>
                  {r && <LevelChip level={r.level} title={r.levelTitle} />}
                  <Chip tone="flat">{(ROLE_LABELS[data.user.role] ?? data.user.role).replace(/ \(.*\)$/, '')}</Chip>
                  {data.user.status === 'suspended' && <Chip tone="bad">Suspended</Chip>}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-[13px] text-muted">
                  {r ? <span>Rank #{r.rank} of {data.rankOf}</span> : <span>No activity in this period</span>}
                  {r && <StreakChip days={r.streak} />}
                  <span>Joined {fmtDateTime(data.user.joinedAt).split(',')[0]}</span>
                </div>
              </div>
            </div>
            {r && (
              <div className="text-right">
                <div className="text-3xl font-extrabold tabular-nums text-ink">{r.points.toLocaleString()}</div>
                <div className="text-xs font-bold text-muted">points</div>
              </div>
            )}
          </>
        )}
      </section>

      {/* KPIs */}
      {data && r && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {ops ? (
            <>
              <KpiTile label="Packed" value={r.ops.packed} />
              <KpiTile label="Booked" value={r.ops.booked} />
              <KpiTile label="Dispatched" value={r.ops.dispatched} />
              <KpiTile label="Returns received" value={r.ops.returnsReceived} />
              <KpiTile label="Accuracy" value={pct(r.packAccuracy, 1)} sub={`${r.ops.packErrors} wrong-item tickets`} subTone={r.ops.packErrors ? 'bad' : 'good'} />
              <KpiTile label="Commission" value={r.commission == null ? '—' : fmtMoney(r.commission, cur)} sub={monthLabel(data.month) || 'this month'} />
            </>
          ) : (
            <>
              {!data.moneyHidden && (
                <KpiTile
                  label="Net sales"
                  value={fmtMoney(r.sales.net ?? null, cur)}
                  sub={`${fmtMoney(r.sales.deliveredValue ?? 0, cur)} delivered`}
                />
              )}
              <KpiTile label="Orders created" value={r.sales.kept} sub={`${r.sales.placed} placed`} />
              <KpiTile label="Confirmed" value={r.confirmed} />
              <KpiTile
                label="Return rate"
                value={pct(r.returnRate, 1)}
                sub={`${r.sales.returned} of ${r.sales.shipped ?? 0} shipped · team ${pct(teamRR, 1)}`}
                subTone={r.returnRate != null && teamRR != null ? (r.returnRate <= teamRR ? 'good' : 'bad') : 'flat'}
              />
              <KpiTile label="First reply" value={fmtDuration(r.medianRespSec)} sub={`team ${fmtDuration(t?.medianRespSec ?? null)}`} />
              {r.commission != null && <KpiTile label="Commission" value={fmtMoney(r.commission, cur)} sub={monthLabel(data.month) || 'this month'} />}
            </>
          )}
        </div>
      )}
      </>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3 [&>*]:h-full [&>*>section]:h-full">
        <div className="xl:col-span-2">
          <Panel
            title={ops ? 'Parcels packed · daily' : data?.moneyHidden ? 'Orders · daily' : 'Net sales and returns · daily'}
            description={ops ? undefined : 'Bars = per day (by order date) · line = share of that day’s shipped orders that came back'}
          >
            {!data ? (
              <div className="h-[220px] animate-pulse rounded-xl bg-sunken" />
            ) : (
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartRows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="rgb(var(--line))" vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} minTickGap={24} />
                    <YAxis yAxisId="v" tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} width={52} tickFormatter={(v: number) => (ops || data.moneyHidden ? String(v) : fmtMoneyShort(v, cur))} />
                    {!ops && <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} width={36} tickFormatter={(v: number) => `${v}%`} />}
                    <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid rgb(var(--line))', fontSize: 12 }} />
                    <Bar yAxisId="v" dataKey="value" name={ops ? 'Packed' : data.moneyHidden ? 'Orders' : 'Net sales'} fill="#9FE3C2" radius={[4, 4, 0, 0]} />
                    {!ops && <Line yAxisId="r" type="monotone" dataKey="rr" name="Returned %" stroke="#E5484D" strokeWidth={2} dot={false} connectNulls />}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>
        </div>
        {!ops && r && <OrderFunnel f={funnelFromSales(r.sales)} currency={cur} />}
      </div>

      {!ops && data && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 [&>*]:h-full">
          <Panel title="Returns by city" description="Rate = returned ÷ shipped">
            {data.cities.length === 0 ? (
              <p className="text-sm text-muted">No orders yet.</p>
            ) : (
              <>
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-line text-left text-xs font-bold text-muted">
                      <th className="py-2">City</th>
                      <th className="py-2 text-right">Orders</th>
                      <th className="py-2 text-right">Shipped</th>
                      <th className="py-2 text-right">Returned</th>
                      <th className="py-2 text-right">Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(allCities ? data.cities : data.cities.slice(0, 8)).map((c) => (
                      <tr key={c.city} className="border-b border-line/60 last:border-0">
                        <td className="py-2 font-semibold text-ink">{c.city}</td>
                        <td className="py-2 text-right tabular-nums">{c.orders}</td>
                        <td className="py-2 text-right tabular-nums">{c.shipped}</td>
                        <td className="py-2 text-right tabular-nums">{c.returned}</td>
                        <td className="py-2 text-right">
                          {c.rate == null ? <span className="text-muted">—</span> : <Chip tone={c.rate >= 0.25 ? 'bad' : c.rate >= 0.15 ? 'warn' : 'good'}>{pct(c.rate)}</Chip>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-line text-[13px] font-extrabold text-ink">
                      <td className="py-2">All cities</td>
                      <td className="py-2 text-right tabular-nums">{data.cities.reduce((t, c) => t + c.orders, 0)}</td>
                      <td className="py-2 text-right tabular-nums">{data.cities.reduce((t, c) => t + c.shipped, 0)}</td>
                      <td className="py-2 text-right tabular-nums">{data.cities.reduce((t, c) => t + c.returned, 0)}</td>
                      <td className="py-2 text-right">{pct(r?.returnRate ?? null)}</td>
                    </tr>
                  </tfoot>
                </table>
                {data.cities.length > 8 && (
                  <button type="button" onClick={() => setAllCities((v) => !v)} className="mt-2 text-[13px] font-bold text-brand-700 hover:underline dark:text-brand-300">
                    {allCities ? 'Show top 8' : `Show all ${data.cities.length} cities`}
                  </button>
                )}
              </>
            )}
          </Panel>
          <Panel title="Why orders came back" description={`${data.reasons.reduce((t, x) => t + x.n, 0)} returned parcels`}>
            {data.reasons.length === 0 ? (
              <p className="text-sm text-muted">No returns in this period.</p>
            ) : (
              <div className="space-y-2.5">
                {data.reasons.map((x) => (
                  <div key={x.label}>
                    <div className="flex justify-between text-[13px]">
                      <span className="text-ink">{x.label}</span>
                      <span className="font-extrabold tabular-nums text-ink">{x.n}</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-sunken">
                      <div className="h-full rounded-full bg-red-500" style={{ width: `${Math.round((x.n / data.reasons[0].n) * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
          <CoachCard title={`Coaching for ${data.user.name.split(' ')[0]}`} userId={id} canRefresh={privileged} compact />
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3 [&>*]:h-full [&>*>section]:h-full">
          {!ops && (
            <div className="xl:col-span-2">
              <Panel title="Orders" description="Orders created in this period (newest first)">
                {data.orders.length === 0 ? (
                  <p className="text-sm text-muted">No orders.</p>
                ) : (
                  <div className="-mx-5 overflow-x-auto">
                    <table className="w-full min-w-[620px] text-[13px]">
                      <thead>
                        <tr className="border-b border-line text-left text-xs font-bold text-muted">
                          <th className="px-5 py-2">Order</th>
                          <th className="px-3 py-2">Customer</th>
                          <th className="px-3 py-2">City</th>
                          {!data.moneyHidden && <th className="px-3 py-2 text-right">Net</th>}
                          <th className="px-3 py-2">Status</th>
                          <th className="px-5 py-2">Placed</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.orders.map((o, i) => (
                          <tr key={`${o.orderName}-${i}`} className="border-b border-line/60 last:border-0">
                            <td className="px-5 py-2 font-bold">
                              {o.orderName ? (
                                <Link href={`/orders/${o.orderName.replace(/^#/, '')}`} className="text-brand-700 hover:underline dark:text-brand-300">
                                  {o.orderName}
                                </Link>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="px-3 py-2 text-ink">{o.customer ?? '—'}</td>
                            <td className="px-3 py-2 text-ink">{o.city ?? '—'}</td>
                            {!data.moneyHidden && <td className="px-3 py-2 text-right tabular-nums">{fmtMoney(o.net, cur)}</td>}
                            <td className="px-3 py-2">
                              <Chip tone={STATUS[o.status]?.tone ?? 'flat'}>{STATUS[o.status]?.label ?? o.status}</Chip>
                            </td>
                            <td className="px-5 py-2 text-muted">{fmtDateTime(o.placedAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            </div>
          )}
          <div className={cn('flex flex-col gap-5', ops && 'xl:col-span-3')}>
            <Panel title="Activity">
              {data.activity.length === 0 ? (
                <p className="text-sm text-muted">Nothing in this period.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.activity.map((a, i) => (
                    <li key={i} className="flex items-start gap-2.5 py-2 text-[13px]">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" aria-hidden="true" />
                      <div>
                        <span className="text-ink">
                          {ACTIVITY[a.kind] ?? a.kind} {a.orderName ?? ''}
                        </span>
                        <div className="text-xs text-muted">{fmtDateTime(a.at)}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Coaching notes" description={privileged ? 'Visible to this team member' : 'From your manager'}>
              {privileged && (
                <div className="mb-3 flex flex-col gap-2">
                  <label htmlFor="perf-note" className="sr-only">
                    New coaching note
                  </label>
                  <textarea
                    id="perf-note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={3}
                    placeholder="What you talked about and what to check next…"
                    className="w-full rounded-xl border border-line bg-surface p-2.5 text-sm text-ink"
                  />
                  <button
                    type="button"
                    onClick={save}
                    disabled={saving || !note.trim()}
                    data-nkp="note-go"
                    className="self-end rounded-lg bg-navy px-3.5 py-2 text-[13px] font-semibold text-white disabled:opacity-50"
                  >
                    Add note
                  </button>
                </div>
              )}
              {data.notes.length === 0 ? (
                <p className="text-sm text-muted">No notes yet.</p>
              ) : (
                <ul className="space-y-2">
                  {data.notes.map((n) => (
                    <li key={n.id} className="rounded-xl bg-violet-50 p-3 text-[13px] text-ink dark:bg-violet-500/10">
                      <div className="flex items-start justify-between gap-2">
                        <p className="whitespace-pre-wrap">{n.body}</p>
                        {privileged && (
                          <button type="button" data-nkp="icon" aria-label="Delete note" onClick={() => remove(n.id)} className="shrink-0 text-muted hover:text-red-600">
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-muted">{fmtDateTime(n.at)}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
