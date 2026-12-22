'use client';

import { useDesign } from '@/lib/design';
import { LadderNew } from '@/components/new/team/board-new';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { Panel, Avatar, Chip } from '@/components/dashboard/kit';
import { useLatestRequest } from '@/lib/use-list-query';
import { isAbortError } from '@/lib/api';
import { fmtMoney, getTeam, fmtDuration, monthLabel, pct, type Board, type TeamView } from '@/lib/performance';
import { cn } from '@/lib/utils';
import { KpiTile, LevelChip, MoveArrow, Spark, StreakChip } from './kit';
import { TrendChart } from './trend-chart';
import { LiveFeed } from './live-feed';
import { CoachCard } from './coach-card';
import { ReplyHeatmap } from './heatmap';
import { HeadToHead } from './head-to-head';
import { OrderFunnel } from './funnel';

function sumSpark(view: TeamView, pick: (i: number) => number) {
  return view.days.map((_, i) => pick(i));
}

/** Owner/admin (and HR on the ops board) view of the whole team. */
export function TeamViewPanel({
  range,
  board,
  setBoard,
  privileged,
  allowSales,
}: {
  range: { from: string; to: string };
  board: Board;
  setBoard: (b: Board) => void;
  privileged: boolean;
  allowSales: boolean;
}) {
  const [view, setView] = useState<TeamView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = useLatestRequest();

  useEffect(() => {
    setErr(null);
    setView(null);
    run((signal) => getTeam(range, board, signal))
      .then((v) => {
        if (v) setView(v);
      })
      .catch((e) => {
        if (!isAbortError(e)) setErr('Couldn’t load the team.');
      });
  }, [run, range, board]);

  const names = useMemo(() => new Map((view?.rows ?? []).map((r) => [r.userId, r.name])), [view]);
  const design = useDesign();
  const cur = view?.currency ?? null;
  const teamSpark = view ? sumSpark(view, (i) => view.rows.reduce((t, r) => t + (r.spark[i] ?? 0), 0)) : [];

  const exportCsv = () => {
    if (!view) return;
    const head = board === 'ops'
      ? ['Rank', 'Name', 'Points', 'Packed', 'Booked', 'Returns received', 'Pack errors', 'Accuracy', 'Commission']
      : ['Rank', 'Name', 'Points', 'Created', 'Cancelled before shipping', 'Not shipped yet', 'Shipped', 'Delivered', 'Delivered (Rs)', 'In transit', 'Failed, not back yet', 'Physically returned', 'Return % (of shipped)', 'Net sales (Rs, after discount)', 'Confirmed', 'Chats', 'First reply (s)', 'Commission'];
    const lines = view.rows.map((r) =>
      board === 'ops'
        ? [r.rank, r.name, r.points, r.ops.packed, r.ops.booked, r.ops.returnsReceived, r.ops.packErrors, r.packAccuracy == null ? '' : (r.packAccuracy * 100).toFixed(1), r.commission ?? '']
        : [r.rank, r.name, r.points, r.sales.placed, r.sales.cancelled ?? '', r.sales.notShipped ?? '', r.sales.shipped ?? '', r.sales.delivered, r.sales.deliveredValue ?? '', r.sales.inTransit ?? '', r.sales.failedOut ?? '', r.sales.returnedBack ?? '', r.returnRate == null ? '' : (r.returnRate * 100).toFixed(1), r.sales.net ?? '', r.confirmed, r.chats, r.medianRespSec ?? '', r.commission ?? ''],
    );
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const csv = '﻿' + [head, ...lines].map((l) => l.map(esc).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `performance-${board}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (err) return <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">{err}</p>;

  return (
    <div className="flex flex-col gap-5">
      {design === 'new' && view && <LadderNew view={view} privileged={privileged} />}
      {/* KPI tiles */}
      {!view ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-[92px] animate-pulse rounded-2xl bg-sunken" />
          ))}
        </div>
      ) : board === 'sales' ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <KpiTile
            label="Orders created"
            value={view.funnel.created.n.toLocaleString()}
            sub={privileged ? fmtMoney(view.funnel.created.value, cur) : 'every order the team created'}
            spark={teamSpark}
          />
          <KpiTile
            label="Shipped"
            value={view.funnel.shipped.n.toLocaleString()}
            sub={`${view.funnel.created.n ? ((view.funnel.shipped.n / view.funnel.created.n) * 100).toFixed(1) : '0'}% of created`}
          />
          <KpiTile
            label="Delivered"
            value={view.funnel.delivered.n.toLocaleString()}
            sub={privileged ? fmtMoney(view.funnel.delivered.value, cur) : `${pct(view.funnel.shipped.n ? view.funnel.delivered.n / view.funnel.shipped.n : null, 1)} of shipped`}
          />
          <KpiTile
            label="Return rate"
            value={pct(view.funnel.shipped.n ? (view.funnel.failedOut.n + view.funnel.returnedBack.n) / view.funnel.shipped.n : null, 1)}
            sub={`${view.funnel.failedOut.n + view.funnel.returnedBack.n} of ${view.funnel.shipped.n} shipped came back`}
            subTone={view.funnel.failedOut.n + view.funnel.returnedBack.n ? 'bad' : 'flat'}
          />
          {privileged && (
            <KpiTile label="Net sales" value={fmtMoney(view.funnel.net.value, cur)} sub={`${view.funnel.net.n.toLocaleString()} orders kept`} />
          )}
          {view.totals.commission != null ? (
            <KpiTile label="Commission due" value={fmtMoney(view.totals.commission, cur)} sub={`${monthLabel(view.month) || 'this month'}${view.totals.commissionProjected != null ? ` · on pace for ${fmtMoney(view.totals.commissionProjected, cur)}` : ''} · draft until payroll`} />
          ) : (
            <KpiTile label="First reply" value={fmtDuration(view.totals.medianRespSec)} sub="team median" />
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <KpiTile label="Parcels packed" value={view.totals.packed.toLocaleString()} spark={teamSpark} />
          <KpiTile label="Parcels booked" value={view.totals.booked.toLocaleString()} />
          <KpiTile label="Returns received" value={view.totals.returnsReceived.toLocaleString()} />
          <KpiTile label="Team members" value={view.rows.length} />
          {view.totals.commission != null && (
            <KpiTile label="Commission due" value={fmtMoney(view.totals.commission, cur)} sub={`${monthLabel(view.month) || 'this month'}${view.totals.commissionProjected != null ? ` · on pace for ${fmtMoney(view.totals.commissionProjected, cur)}` : ''} · draft until payroll`} />
          )}
        </div>
      )}

      {/* Trend + live */}
      <div className="flex flex-wrap gap-5">
        <div className="min-w-0 flex-[999_1_620px] [&>*]:h-full">
          <TrendChart
            range={range}
            board={board}
            currency={cur}
            title={board === 'ops' ? 'Packing trend' : 'Team trend'}
            description={board === 'ops' ? 'Top packers vs team average · daily' : 'Top agents vs team average · daily'}
            metrics={
              board === 'ops'
                ? [
                    { key: 'packed', label: 'Packed' },
                    { key: 'booked', label: 'Booked' },
                    { key: 'returns', label: 'Returns' },
                  ]
                : [
                    ...(privileged ? [{ key: 'net', label: 'Net sales' }] : []),
                    { key: 'orders', label: 'Orders' },
                    { key: 'confirmed', label: 'Confirmed' },
                  ]
            }
          />
        </div>
        <div className="flex min-w-0 flex-[1_1_360px] flex-col [&>*]:h-full">
          {board === 'sales' && view ? <OrderFunnel f={view.funnel} currency={cur} /> : <LiveFeed names={names} />}
        </div>
      </div>

      {/* Team table */}
      <Panel
        title={board === 'ops' ? 'Warehouse team' : 'Sales team'}
        description="Same numbers as payroll · click a name to open the profile"
        action={
          <div className="flex flex-wrap items-center gap-2">
            {allowSales && (
              <div className="inline-flex rounded-xl bg-sunken p-1" role="group" aria-label="Board">
                {(['sales', 'ops'] as Board[]).map((b) => (
                  <button
                    key={b}
                    type="button"
                    aria-pressed={board === b}
                    onClick={() => setBoard(b)}
                    className={cn('min-h-[32px] rounded-lg px-3 text-[13px] font-semibold', board === b ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}
                  >
                    {b === 'sales' ? 'Sales' : 'Ops'}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={exportCsv}
              disabled={!view}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] font-semibold text-ink hover:bg-sunken disabled:opacity-50"
            >
              <Download size={14} aria-hidden="true" />
              CSV
            </button>
          </div>
        }
      >
        {!view ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-sunken" />
            ))}
          </div>
        ) : view.rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">Nobody on this board yet.</p>
        ) : (
          <div className="-mx-5 overflow-x-auto" data-nkp="wide">
            <table className="w-full min-w-[1100px] text-sm" data-keep-table>
              <thead>
                <tr className="border-b border-line text-left text-xs font-bold text-muted">
                  <th className="px-5 py-2.5">#</th>
                  <th className="px-3 py-2.5">{board === 'ops' ? 'Member' : 'Agent'}</th>
                  <th className="px-3 py-2.5">Level</th>
                  <th className="px-3 py-2.5 text-right">Points</th>
                  <th className="px-3 py-2.5">Trend</th>
                  {board === 'sales' ? (
                    <>
                      <th className="px-3 py-2.5 text-right">Created</th>
                      <th className="px-3 py-2.5 text-right">Shipped</th>
                      <th className="px-3 py-2.5 text-right">Delivered</th>
                      <th className="px-3 py-2.5 text-right">In transit</th>
                      <th className="px-3 py-2.5 text-right" title="Failed (on the way back) + physically returned">Came back</th>
                      <th className="px-3 py-2.5 text-right" title="Came back ÷ shipped">Return %</th>
                      {privileged && <th className="px-3 py-2.5 text-right" title="After discount · placed − cancelled − returned">Net sales</th>}
                      <th className="px-3 py-2.5 text-right">Confirmed</th>
                      <th className="px-3 py-2.5 text-right">First reply</th>
                    </>
                  ) : (
                    <>
                      <th className="px-3 py-2.5 text-right">Packed</th>
                      <th className="px-3 py-2.5 text-right">Booked</th>
                      <th className="px-3 py-2.5 text-right">Returns in</th>
                      <th className="px-3 py-2.5 text-right">Accuracy</th>
                    </>
                  )}
                  {view.totals.commission != null && <th className="px-3 py-2.5 text-right">Commission</th>}
                  {board === 'sales' && <th className="px-5 py-2.5">Badges</th>}
                </tr>
              </thead>
              <tbody>
                {view.rows.map((r, i) => (
                  <tr key={r.userId} className="border-b border-line/70 last:border-0 hover:bg-sunken/60">
                    <td className="px-5 py-2.5">
                      <div className="flex flex-col items-center leading-tight">
                        <span className="font-extrabold text-ink">{r.rank}</span>
                        <MoveArrow move={r.move} />
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={r.name} i={i} size={32} />
                        <div className="min-w-0">
                          <Link href={`/performance/agent/${r.userId}`} className="font-bold text-ink hover:underline">
                            {r.name}
                          </Link>
                          <div>
                            <StreakChip days={r.streak} />
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <LevelChip level={r.level} title={r.levelTitle} />
                    </td>
                    <td className="px-3 py-2.5 text-right font-extrabold tabular-nums text-ink">{r.points.toLocaleString()}</td>
                    <td className="px-3 py-2.5">
                      <Spark values={r.spark} />
                    </td>
                    {board === 'sales' ? (
                      <>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          <b>{r.sales.placed}</b>
                          {r.sales.cancelled ? <span className="block text-xs text-muted">{r.sales.cancelled} cancelled</span> : null}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.sales.shipped ?? 0}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.sales.delivered}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.sales.inTransit ?? 0}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {r.sales.returned}
                          {r.sales.returned ? (
                            <span className="block text-xs text-muted">
                              {r.sales.returnedBack ?? 0} back · {r.sales.failedOut ?? 0} on the way
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {r.returnRate == null ? (
                            <span className="text-muted">—</span>
                          ) : (
                            <Chip tone={r.returnRate >= 0.25 ? 'bad' : r.returnRate >= 0.15 ? 'warn' : 'good'}>{pct(r.returnRate, 1)}</Chip>
                          )}
                        </td>
                        {privileged && <td className="px-3 py-2.5 text-right tabular-nums">{fmtMoney(r.sales.net ?? null, cur)}</td>}
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.confirmed}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{fmtDuration(r.medianRespSec)}</td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.ops.packed}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.ops.booked}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.ops.returnsReceived}</td>
                        <td className="px-3 py-2.5 text-right">
                          {r.packAccuracy == null ? <span className="text-muted">—</span> : <Chip tone={r.packAccuracy >= 0.995 ? 'good' : 'warn'}>{pct(r.packAccuracy, 1)}</Chip>}
                        </td>
                      </>
                    )}
                    {view.totals.commission != null && (
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <div className="font-bold">{r.commission == null ? '—' : fmtMoney(r.commission, cur)}</div>
                        {r.commissionProjected != null && <div className="text-xs text-muted">on pace {fmtMoney(r.commissionProjected, cur)}</div>}
                      </td>
                    )}
                    {board === 'sales' && (
                      <td className="px-5 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {r.badges.map((b) => (
                            <Chip key={b.id} tone="good">
                              {b.label}
                            </Chip>
                          ))}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Coach + heatmap */}
      <div className="flex flex-wrap gap-5">
        <div className="min-w-0 flex-[999_1_560px] [&>*]:h-full">
          <CoachCard canRefresh={privileged} />
        </div>
        {board === 'sales' && (
          <div className="flex min-w-0 flex-[1_1_320px] flex-col [&>*]:h-full">
            <LiveFeed names={names} />
          </div>
        )}
      </div>
      {privileged && board === 'sales' && (
        <div className="flex flex-wrap gap-5">
          <div className="min-w-0 flex-[1_1_380px]">
            <ReplyHeatmap range={range} />
          </div>
        </div>
      )}
      {privileged && board === 'sales' && view && view.rows.length >= 2 && <HeadToHead rows={view.rows} currency={cur} />}
    </div>
  );
}
