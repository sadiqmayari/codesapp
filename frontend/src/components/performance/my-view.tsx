'use client';

import { useDesign } from '@/lib/design';
import { MyPerfNew } from '@/components/new/team/my-perf-new';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Award, Zap, Crown, Flame, PackageCheck, ShieldCheck, ShoppingCart, Star, Target, type LucideIcon } from 'lucide-react';
import { Panel, Avatar, Chip } from '@/components/dashboard/kit';
import { ApiError } from '@/lib/api';
import { fmtMoney, getMe, fmtDuration, monthLabel, pct, type MyView } from '@/lib/performance';
import { cn } from '@/lib/utils';
import { KpiTile, StreakChip } from './kit';
import { TrendChart } from './trend-chart';
import { CoachCard } from './coach-card';
import { PACE, PERIOD_LABEL, fmtMetric } from '@/lib/contests';
import { OrderFunnel, funnelFromSales } from './funnel';

const ACH_ICON: Record<string, LucideIcon> = {
  first_100: Star,
  orders_500: Star,
  speed_demon: Zap,
  clean_month: ShieldCheck,
  cart_saver: ShoppingCart,
  sharpshooter: Target,
  streak_7: Flame,
  streak_30: Flame,
  champion: Crown,
  packer_1000: PackageCheck,
  zero_errors: ShieldCheck,
};
const ACH_BG = ['bg-emerald-600', 'bg-cyan-600', 'bg-amber-500', 'bg-violet-600', 'bg-blue-600', 'bg-teal-700', 'bg-orange-600'];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** A person's own performance: level, rank, sales/ops, commission, coaching. */
export function MyViewPanel({ range, firstName, userId }: { range: { from: string; to: string }; firstName: string; userId: number }) {
  const [data, setData] = useState<MyView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const design = useDesign();

  useEffect(() => {
    let alive = true;
    setErr(null);
    getMe(range)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setErr(e instanceof ApiError ? e.userMessage : 'Couldn’t load your performance.'));
    return () => {
      alive = false;
    };
  }, [range]);

  if (err) return <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">{err}</p>;
  if (!data) {
    return (
      <div className="flex flex-col gap-5">
        <div className="h-[170px] animate-pulse rounded-2xl bg-sunken" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[92px] animate-pulse rounded-2xl bg-sunken" />
          ))}
        </div>
      </div>
    );
  }

  const me = data.me;
  const ops = data.board === 'ops';
  const cur = data.currency;
  const lvl = data.level;
  const commissionTotal = data.commission?.plans?.reduce((t, p) => t + p.amount, 0) ?? null;
  const commMonth = monthLabel(data.commission?.month ?? data.month);
  const shared = data.shared ?? { sales: false, commission: false };
  const commSub = data.commissionProjected != null ? `${commMonth} · on pace for ${fmtMoney(data.commissionProjected, cur)}` : commMonth;
  const showTeamTable = !ops && (shared.sales || shared.commission);
  const rankPct = me && data.rankOf ? Math.max(8, Math.round(((data.rankOf - me.rank + 1) / data.rankOf) * 100)) : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Hero */}
      {design === 'new' ? (
        <MyPerfNew data={data} firstName={firstName} />
      ) : (
      <>
      <section className="flex flex-wrap items-center gap-7 rounded-[18px] bg-navy p-6 text-white">
        <svg width="120" height="120" viewBox="0 0 120 120" role="img" aria-label={me ? `Rank ${me.rank} of ${data.rankOf}` : 'Not ranked yet'} className="shrink-0">
          <circle cx="60" cy="60" r="50" fill="none" stroke="rgb(var(--navy-line))" strokeWidth="10" />
          <circle
            cx="60" cy="60" r="50" fill="none" stroke="#22B8CF" strokeWidth="10" strokeLinecap="round"
            strokeDasharray={`${(rankPct / 100) * 314} 314`} transform="rotate(-90 60 60)"
          />
          <text x="60" y="58" textAnchor="middle" fill="#fff" fontSize="30" fontWeight="800">{me ? `#${me.rank}` : '—'}</text>
          <text x="60" y="80" textAnchor="middle" fill="#9FB0C4" fontSize="11.5" fontWeight="700">
            {me ? `of ${data.rankOf}${me.move ? ` · ${me.move > 0 ? 'up' : 'down'} ${Math.abs(me.move)}` : ''}` : 'no activity yet'}
          </text>
        </svg>
        <div className="flex min-w-[260px] flex-[1_1_320px] flex-col gap-2.5">
          <div className="text-[13px] font-semibold text-[#9FB0C4]">
            {greeting()}, {firstName}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-2xl font-extrabold">
              Level {lvl.level} · {lvl.title}
            </span>
            {me && <StreakChip days={me.streak} dark />}
          </div>
          <div className="max-w-[460px]">
            <div className="h-2.5 overflow-hidden rounded-full bg-[rgb(var(--navy-line))]">
              <div className="h-full rounded-full bg-gradient-to-r from-[#12B76A] to-[#22B8CF]" style={{ width: `${Math.round(lvl.progress * 100)}%` }} />
            </div>
            <div className="mt-1 flex justify-between text-xs text-[#9FB0C4]">
              <span>{lvl.xp.toLocaleString()} XP</span>
              <span>{lvl.nextXp ? `${(lvl.nextXp - lvl.xp).toLocaleString()} XP to Level ${lvl.level + 1}` : 'Top level'}</span>
            </div>
          </div>
          <div className="text-sm text-[#C9D4E0]">
            {data.gapToNext
              ? `${data.gapToNext.points.toLocaleString()} points behind ${data.gapToNext.name.split(' ')[0]}.`
              : me && me.rank === 1
                ? 'You are at the top. Keep it up!'
                : 'Every order, confirmation and reply earns points.'}
          </div>
          {!ops && data.salesGap && (
            <div className="text-sm font-semibold text-[#FBC66B]">
              {fmtMoney(data.salesGap.amount, cur)} in sales behind {data.salesGap.name.split(' ')[0]} — one or two more orders closes it.
            </div>
          )}
          {!ops && data.shared?.sales && !data.salesGap && me && (me.sales.net ?? 0) > 0 && (
            <div className="text-sm font-semibold text-[#5FE3A1]">Top seller on the team in this period.</div>
          )}
        </div>
        <div className="grid flex-[1_1_420px] grid-cols-3 gap-2.5">
          {ops ? (
            <>
              <HeroStat label="Packed" value={(me?.ops.packed ?? 0).toLocaleString()} />
              <HeroStat label="Accuracy" value={pct(me?.packAccuracy ?? null, 1)} />
              <HeroStat label="Commission" value={commissionTotal == null ? '—' : fmtMoney(commissionTotal, cur)} sub={commSub} accent />
            </>
          ) : (
            <>
              <HeroStat
                label="Net sales"
                value={fmtMoney(me?.sales.net ?? null, cur)}
                sub={me ? `${fmtMoney(me.sales.deliveredValue ?? 0, cur)} delivered · ${fmtMoney(me.sales.pendingValue ?? 0, cur)} pending` : undefined}
              />
              <HeroStat label="Commission" value={commissionTotal == null ? '—' : fmtMoney(commissionTotal, cur)} sub={commSub} accent />
              <HeroStat label="First reply" value={fmtDuration(me?.medianRespSec ?? null)} sub={`team ${fmtDuration(data.teamAvg.medianRespSec)}`} />
            </>
          )}
        </div>
      </section>

      {/* KPI row */}
      {ops ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiTile label="Parcels packed" value={me?.ops.packed ?? 0} spark={me?.spark} />
          <KpiTile label="Parcels booked" value={me?.ops.booked ?? 0} />
          <KpiTile label="Returns received" value={me?.ops.returnsReceived ?? 0} />
          <KpiTile label="Pack errors" value={me?.ops.packErrors ?? 0} sub="“wrong item” tickets" subTone={me?.ops.packErrors ? 'bad' : 'good'} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiTile label="Orders I created" value={me?.sales.placed ?? 0} sub={fmtMoney(me ? (me.sales.net ?? 0) + (me.sales.returnedValue ?? 0) + (me.sales.cancelledValue ?? 0) : null, cur)} spark={me?.spark} />
          <KpiTile label="Delivered" value={me?.sales.delivered ?? 0} sub={`${fmtMoney(me?.sales.deliveredValue ?? null, cur)} · ${me?.sales.inTransit ?? 0} in transit`} />
          <KpiTile label="Orders I confirmed" value={me?.confirmed ?? 0} />
          <KpiTile
            label="My return rate"
            value={pct(me?.returnRate ?? null, 1)}
            sub={`${me?.sales.returned ?? 0} of ${me?.sales.shipped ?? 0} shipped · team ${pct(data.teamAvg.returnRate, 1)}`}
            subTone={me?.returnRate != null && data.teamAvg.returnRate != null ? (me.returnRate <= data.teamAvg.returnRate ? 'good' : 'bad') : 'flat'}
          />
        </div>
      )}
      </>
      )}

      <div className="flex flex-wrap gap-5">
        <div className="min-w-0 flex-[999_1_560px] [&>*]:h-full">
          <TrendChart
            range={range}
            board={data.board}
            currency={cur}
            onlyUserId={userId}
            title={ops ? 'My packing vs team average' : 'My month vs team average'}
            description="Daily"
            metrics={ops ? [{ key: 'packed', label: 'Packed' }] : [{ key: 'net', label: 'Net sales' }, { key: 'orders', label: 'Orders' }]}
          />
        </div>
        {!ops && me && (
          <div className="min-w-0 flex-[1_1_340px] [&>*]:h-full">
            <OrderFunnel f={funnelFromSales(me.sales)} currency={cur} title="My orders — where they are now" description={`${me.sales.placed} orders I created in this period · amounts after discount`} />
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-5">
        <div className="min-w-0 flex-[1_1_360px] [&>*]:h-full">
          <CoachCard title="Tips for you" compact />
        </div>
        <div className="min-w-0 flex-[1_1_360px] [&>*]:h-full">
          <Panel title={ops ? 'My commission' : 'Commission & targets'} description={commMonth || undefined}>
            {data.commissionProjected != null && commissionTotal != null && (
              <div className="mb-3 rounded-xl bg-emerald-50 px-3 py-2.5 text-[13px] text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
                Earned so far <b>{fmtMoney(commissionTotal, cur)}</b> · at this pace you finish {commMonth} on{' '}
                <b>{fmtMoney(data.commissionProjected, cur)}</b>.
              </div>
            )}
            {data.commission?.plans?.length ? (
              <ul className="space-y-2.5">
                {data.commission.plans.map((p) => (
                  <li key={p.planId} className="rounded-xl border border-line p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-ink">{p.planName}</span>
                      <span className="text-sm font-extrabold tabular-nums text-ink">{fmtMoney(p.amount, cur)}</span>
                    </div>
                    {p.earnOn === 'delivered' ? (
                      <div className="mt-0.5 text-xs text-muted">
                        Paid on parcels delivered in {commMonth || 'this month'}: <b className="text-ink">{p.orders.toLocaleString()}</b>
                        {p.basis === 'value' && <> · {fmtMoney(p.value, cur)} after discount</>}
                        {p.detail && <> · {p.detail}</>}
                      </div>
                    ) : p.earnOn ? (
                      <div className="mt-0.5 text-xs text-muted">
                        Paid on orders {p.earnOn === 'placed' ? 'placed' : 'confirmed'} in {commMonth || 'this month'}: <b className="text-ink">{p.orders.toLocaleString()}</b>
                        {p.basis === 'value' && <> · {fmtMoney(p.value, cur)} after discount</>}
                        {p.detail && <> · {p.detail}</>}
                      </div>
                    ) : (
                      <div className="mt-0.5 text-xs text-muted">{p.detail || `${p.units} units`}</div>
                    )}
                    {p.next && <div className="mt-1 text-xs font-semibold text-violet-700 dark:text-violet-300">Next: {p.next.label} at {p.next.at}</div>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">You&apos;re not on a commission plan{commMonth ? ` in ${commMonth}` : ''}.</p>
            )}
            {data.targets.length > 0 && (
              <div className="mt-4 space-y-3 border-t border-line pt-4">
                {data.targets.map((t) => (
                  <div key={`${t.id}-${t.periodType}`}>
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="font-semibold text-ink">
                        {t.metricLabel} · {PERIOD_LABEL[t.periodType].toLowerCase()}
                      </span>
                      <Chip tone={PACE[t.status].tone}>{PACE[t.status].label}</Chip>
                    </div>
                    <div className="mt-1 flex justify-between text-[13px]">
                      <span className="font-extrabold tabular-nums text-ink">
                        {fmtMetric(t.unit, t.current, cur)} <span className="font-semibold text-muted">/ {t.lowerIsBetter ? 'under ' : ''}{fmtMetric(t.unit, t.targetValue, cur)}</span>
                      </span>
                      {!t.lowerIsBetter && t.status !== 'done' && t.needPerDay != null && t.needPerDay > 0 && (
                        <span className="text-xs text-muted">{fmtMetric(t.unit, Math.ceil(t.needPerDay), cur)} a day</span>
                      )}
                    </div>
                    <div className="relative mt-1 h-2 overflow-hidden rounded-full bg-sunken">
                      <div className={cn('h-full rounded-full', t.status === 'done' || t.status === 'ahead' ? 'bg-emerald-500' : t.status === 'behind' ? 'bg-red-500' : 'bg-brand-500')} style={{ width: `${t.pct}%` }} />
                      {!t.lowerIsBetter && t.status !== 'done' && <span className="absolute top-0 h-full w-0.5 bg-ink/40" style={{ left: `${Math.round(t.elapsed * 100)}%` }} />}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
        {!showTeamTable && <div className="min-w-0 flex-[1_1_320px] [&>*]:h-full">
          <Panel title="Leaderboard" description={ops ? 'Warehouse team' : 'Points and orders · sales amounts stay private'}>
            <ul className="-mx-5 divide-y divide-line">
              {data.leaderboard.map((r, i) => (
                <li key={r.userId} className={cn('flex items-center gap-2.5 px-5 py-2.5', r.me && 'bg-emerald-50/70 dark:bg-emerald-500/10')}>
                  <span className="w-5 text-sm font-extrabold text-muted">{r.rank}</span>
                  <Avatar name={r.name} i={i} size={30} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-ink">{r.me ? 'You' : r.name}</div>
                    <div className="text-xs text-muted">
                      Lv {r.level} · {ops ? `${r.packed} packed` : `${r.kept} orders`}
                    </div>
                  </div>
                  <span className="text-sm font-extrabold tabular-nums text-ink">{r.points.toLocaleString()}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>}
      </div>

      {showTeamTable && <TeamBoard rows={data.leaderboard} currency={cur} shared={shared} month={commMonth} />}

      <Panel
        title="Achievements"
        action={<Chip tone="flat">{data.achievements.filter((a) => a.unlockedAt).length} of {data.achievements.length} unlocked</Chip>}
      >
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {data.achievements.map((a, i) => {
            const Icon = ACH_ICON[a.key] ?? Award;
            return (
              <div key={a.key} className={cn('flex flex-col items-start gap-1.5 rounded-xl border border-line p-3', !a.unlockedAt && 'opacity-45')}>
                <span className={cn('flex h-9 w-9 items-center justify-center rounded-[10px] text-white', a.unlockedAt ? ACH_BG[i % ACH_BG.length] : 'bg-gray-400')}>
                  <Icon size={18} aria-hidden="true" />
                </span>
                <span className="text-[13px] font-extrabold text-ink">{a.name}</span>
                <span className="text-xs text-muted">{a.hint}</span>
              </div>
            );
          })}
        </div>
      </Panel>

      <div className="text-right">
        <Link href={`/performance/agent/${userId}`} className="text-[13px] font-bold text-brand-700 hover:underline dark:text-brand-300">
          See all my orders and activity →
        </Link>
      </div>
    </div>
  );
}

function HeroStat({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="min-w-0 rounded-xl bg-navy-2 p-3.5">
      <div className="text-xs font-bold text-[#9FB0C4]">{label}</div>
      <div className={cn('truncate text-xl font-extrabold', accent && 'text-[#5FE3A1]')}>{value}</div>
      {sub && <div className="text-xs leading-snug text-[#9FB0C4]">{sub}</div>}
    </div>
  );
}

/**
 * The whole sales team side by side — shown to agents when the tenant shares
 * sales and/or commission (Settings → Competition). Open numbers = competition.
 */
function TeamBoard({
  rows,
  currency,
  shared,
  month,
}: {
  rows: MyView['leaderboard'];
  currency: string | null;
  shared: { sales: boolean; commission: boolean };
  month: string;
}) {
  const leaderNet = Math.max(0, ...rows.map((r) => r.net ?? 0));
  const myNet = rows.find((r) => r.me)?.net ?? null;
  return (
    <Panel
      title="Team leaderboard"
      description={`Who is selling the most${shared.commission && month ? ` · commission for ${month}` : ''} · net sales after discount and returns`}
    >
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs font-bold text-muted">
              <th className="px-5 py-2.5">#</th>
              <th className="px-3 py-2.5">Agent</th>
              <th className="px-3 py-2.5 text-right">Orders</th>
              <th className="px-3 py-2.5 text-right">Delivered</th>
              <th className="px-3 py-2.5 text-right" title="Came back ÷ shipped">Return %</th>
              {shared.sales && <th className="px-3 py-2.5 text-right">Net sales</th>}
              {shared.commission && <th className="px-3 py-2.5 text-right">Commission</th>}
              <th className="px-5 py-2.5 text-right">Points</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r, i) => (
              <tr key={r.userId} className={cn(r.me && 'bg-emerald-50/70 dark:bg-emerald-500/10')}>
                <td className="px-5 py-2.5 font-extrabold text-muted">{r.rank}</td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={r.name} i={i} size={28} />
                    <div className="min-w-0">
                      <div className="truncate font-bold text-ink">{r.me ? 'You' : r.name}</div>
                      <div className="text-xs text-muted">Lv {r.level}</div>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-ink">{r.kept.toLocaleString()}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-ink">{r.delivered.toLocaleString()}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-ink">{pct(r.returnRate, 1)}</td>
                {shared.sales && (
                  <td className="px-3 py-2.5 text-right">
                    <div className="font-bold tabular-nums text-ink">{fmtMoney(r.net, currency)}</div>
                    {!r.me && myNet != null && r.net != null && r.net > myNet && (
                      <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">+{fmtMoney(r.net - myNet, currency)} ahead of you</div>
                    )}
                    {leaderNet > 0 && (
                      <div className="ml-auto mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-sunken">
                        <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.round(((r.net ?? 0) / leaderNet) * 100)}%` }} />
                      </div>
                    )}
                  </td>
                )}
                {shared.commission && (
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    <div className="font-bold text-emerald-700 dark:text-emerald-300">{r.commission == null ? '—' : fmtMoney(r.commission, currency)}</div>
                    {r.commissionProjected != null && <div className="text-xs text-muted">on pace {fmtMoney(r.commissionProjected, currency)}</div>}
                  </td>
                )}
                <td className="px-5 py-2.5 text-right font-extrabold tabular-nums text-ink">{r.points.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
