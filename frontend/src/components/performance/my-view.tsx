'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Award, Zap, Crown, Flame, PackageCheck, ShieldCheck, ShoppingCart, Star, Target, type LucideIcon } from 'lucide-react';
import { Panel, Avatar, Chip } from '@/components/dashboard/kit';
import { ApiError } from '@/lib/api';
import { getMe, fmtDuration, fmtMoneyShort, pct, type MyView } from '@/lib/performance';
import { cn } from '@/lib/utils';
import { KpiTile, StreakChip } from './kit';
import { TrendChart } from './trend-chart';
import { CoachCard } from './coach-card';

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
  const rankPct = me && data.rankOf ? Math.max(8, Math.round(((data.rankOf - me.rank + 1) / data.rankOf) * 100)) : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Hero */}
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
        </div>
        <div className="grid flex-[1_1_420px] grid-cols-3 gap-2.5">
          {ops ? (
            <>
              <HeroStat label="Packed" value={(me?.ops.packed ?? 0).toLocaleString()} />
              <HeroStat label="Accuracy" value={pct(me?.packAccuracy ?? null, 1)} />
              <HeroStat label="Commission" value={commissionTotal == null ? '—' : fmtMoneyShort(commissionTotal, cur)} accent />
            </>
          ) : (
            <>
              <HeroStat
                label="Net sales"
                value={fmtMoneyShort(me?.sales.net ?? null, cur)}
                sub={me ? `${fmtMoneyShort(me.sales.deliveredValue ?? 0, cur)} delivered · ${fmtMoneyShort(me.sales.pendingValue ?? 0, cur)} pending` : undefined}
              />
              <HeroStat label="Commission" value={commissionTotal == null ? '—' : fmtMoneyShort(commissionTotal, cur)} sub="this month so far" accent />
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
          <KpiTile label="Orders I created" value={me?.sales.kept ?? 0} sub={`${me?.sales.placed ?? 0} placed`} spark={me?.spark} />
          <KpiTile label="Orders I confirmed" value={me?.confirmed ?? 0} />
          <KpiTile label="Delivered" value={me?.sales.delivered ?? 0} sub={`${me?.sales.pending ?? 0} still on the way`} />
          <KpiTile
            label="My return rate"
            value={pct(me?.returnRate ?? null, 1)}
            sub={`team ${pct(data.teamAvg.returnRate, 1)}`}
            subTone={me?.returnRate != null && data.teamAvg.returnRate != null ? (me.returnRate <= data.teamAvg.returnRate ? 'good' : 'bad') : 'flat'}
          />
        </div>
      )}

      <div className="flex flex-wrap gap-5">
        <div className="min-w-0 flex-[999_1_560px]">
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
          <div className="min-w-0 flex-[1_1_340px]">
            <Funnel me={me} />
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-5">
        <div className="min-w-0 flex-[1_1_360px]">
          <CoachCard title="Tips for you" compact />
        </div>
        <div className="min-w-0 flex-[1_1_360px]">
          <Panel title={ops ? 'My commission' : 'Commission & targets'} description={data.commission?.month ? `Month ${data.commission.month}` : undefined}>
            {data.commission?.plans?.length ? (
              <ul className="space-y-2.5">
                {data.commission.plans.map((p) => (
                  <li key={p.planId} className="rounded-xl border border-line p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-ink">{p.planName}</span>
                      <span className="text-sm font-extrabold tabular-nums text-ink">{fmtMoneyShort(p.amount, cur)}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-muted">{p.detail || `${p.units} units`}</div>
                    {p.next && <div className="mt-1 text-xs font-semibold text-violet-700 dark:text-violet-300">Next: {p.next.label} at {p.next.at}</div>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">You&apos;re not on a commission plan this month.</p>
            )}
            {data.targets.length > 0 && (
              <div className="mt-4 space-y-3 border-t border-line pt-4">
                {data.targets.map((t) => (
                  <div key={t.id}>
                    <div className="flex justify-between text-[13px]">
                      <span className="font-semibold capitalize text-ink">
                        {t.metric} · {t.periodType}
                      </span>
                      <span className="font-extrabold tabular-nums text-ink">
                        {t.current.toLocaleString()} / {t.targetValue.toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-sunken">
                      <div className={cn('h-full rounded-full', t.pct >= 100 ? 'bg-emerald-500' : 'bg-brand-500')} style={{ width: `${Math.min(100, t.pct)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
        <div className="min-w-0 flex-[1_1_320px]">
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
        </div>
      </div>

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
      {sub && <div className="truncate text-xs text-[#9FB0C4]">{sub}</div>}
    </div>
  );
}

function Funnel({ me }: { me: NonNullable<MyView['me']> }) {
  const placed = me.sales.placed || 0;
  const steps = [
    { label: 'Created', n: placed, color: 'bg-navy' },
    { label: 'Kept', n: me.sales.kept, color: 'bg-blue-600' },
    { label: 'Shipped', n: me.sales.shipped ?? 0, color: 'bg-cyan-600' },
    { label: 'Delivered', n: me.sales.delivered, color: 'bg-emerald-500' },
    { label: 'Returned', n: me.sales.returned, color: 'bg-red-500' },
  ];
  return (
    <Panel title="My order funnel" description={`${placed} orders I created in this period`}>
      <div className="space-y-3">
        {steps.map((s, i) => {
          const p = placed ? Math.round((s.n / placed) * 100) : 0;
          return (
            <div key={s.label}>
              <div className="flex justify-between text-[13px]">
                <span className="font-semibold text-ink">{s.label}</span>
                <span className="font-extrabold tabular-nums text-ink">
                  {s.n} {i > 0 && <span className="font-semibold text-muted">{p}%</span>}
                </span>
              </div>
              <div className="mt-1 h-3 overflow-hidden rounded-full bg-sunken">
                <div className={cn('h-full rounded-full', s.color)} style={{ width: `${i === 0 ? (placed ? 100 : 0) : p}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
