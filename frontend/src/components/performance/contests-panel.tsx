'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Crown, Flag, Pencil, Plus, Target as TargetIcon, Trash2, Trophy, Users } from 'lucide-react';
import { Panel, Avatar, Chip } from '@/components/dashboard/kit';
import { ConfirmDialog } from '@/components/ui/modal';
import { useToast } from '@/components/toast';
import { useAuth } from '@/context/auth-context';
import { useSocket } from '@/context/socket-context';
import { ApiError } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/crm-types';
import { cn, fmtDateTime } from '@/lib/utils';
import {
  AUDIENCE_LABEL,
  PACE,
  PERIOD_LABEL,
  deleteContest,
  deleteTarget,
  fmtMetric,
  getContests,
  getTargets,
  type Contest,
  type RoleTarget,
  type TargetItem,
  type TargetPeriod,
} from '@/lib/contests';
import { ContestBuilder } from './contest-builder';
import { TargetSheet } from './target-sheet';
import { useDesign } from '@/lib/design';
import { ContestCardNew, TargetRowNew } from '@/components/new/team/contest-new';

function countdown(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'now';
  const m = Math.floor(ms / 60_000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m % 60}m`;
  return `${m}m`;
}

const PODIUM = ['bg-amber-400', 'bg-gray-300', 'bg-orange-400'];

/**
 * Contests & targets (Performance hub). Contests: who-does-best or team goal,
 * for the sales team, the warehouse team or picked people; results lock at
 * the end. Targets: per role or per person, with pace and history.
 */
export function ContestsPanel() {
  const toast = useToast();
  const { user } = useAuth();
  const { on } = useSocket();
  const role = user?.role ?? 'agent';
  const privileged = role === 'owner' || role === 'admin';
  const hr = role === 'hr_manager';
  const canManage = privileged || hr;
  const myId = user?.id ?? -1;

  const [contests, setContests] = useState<Contest[] | null>(null);
  const [targets, setTargets] = useState<{ items: TargetItem[]; roleTargets: RoleTarget[] } | null>(null);
  const [builder, setBuilder] = useState<{ open: boolean; existing?: Contest | null }>({ open: false });
  const [targetOpen, setTargetOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: 'contest' | 'target'; id: number; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [period, setPeriod] = useState<TargetPeriod | 'all'>('all');
  const [expanded, setExpanded] = useState<number | null>(null);

  const load = useCallback(async () => {
    const [c, t] = await Promise.allSettled([getContests(), getTargets()]);
    setContests(c.status === 'fulfilled' ? c.value : []);
    setTargets(t.status === 'fulfilled' ? t.value : { items: [], roleTargets: [] });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Live: contest moments + target hits refresh the tab.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const off = on('performance.event', (p: unknown) => {
      const k = (p as { kind?: string })?.kind ?? '';
      if (!/^contest_|^target_|^created$|^confirmed$|^packed$/.test(k)) return;
      if (t) clearTimeout(t);
      t = setTimeout(() => void load(), 2000);
    });
    return () => {
      if (t) clearTimeout(t);
      off();
    };
  }, [on, load]);

  // Countdown refresh.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  const active = (contests ?? []).filter((c) => c.status === 'active');
  const upcoming = (contests ?? []).filter((c) => c.status === 'scheduled');
  const past = (contests ?? []).filter((c) => c.status === 'ended');

  const items = useMemo(
    () => (targets?.items ?? []).filter((t) => period === 'all' || t.periodType === period),
    [targets, period],
  );
  const byPerson = useMemo(() => {
    const m = new Map<number, { name: string; role: string | null; items: TargetItem[] }>();
    for (const t of items) {
      const cur = m.get(t.userId) ?? { name: t.userName, role: t.role, items: [] };
      cur.items.push(t);
      m.set(t.userId, cur);
    }
    return Array.from(m.entries()).sort((a, b) => (a[0] === myId ? -1 : b[0] === myId ? 1 : a[1].name.localeCompare(b[1].name)));
  }, [items, myId]);

  const remove = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      if (confirm.kind === 'contest') await deleteContest(confirm.id);
      else await deleteTarget(confirm.id);
      toast.success(confirm.kind === 'contest' ? 'Contest deleted' : 'Target removed');
      setConfirm(null);
      void load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not delete');
    } finally {
      setBusy(false);
    }
  };

  const summary = targets
    ? {
        done: items.filter((t) => t.status === 'done').length,
        onTrack: items.filter((t) => t.status === 'ahead' || t.status === 'on_track').length,
        behind: items.filter((t) => t.status === 'behind').length,
      }
    : null;

  return (
    <div className="flex flex-col gap-6">
      {/* ── Contests ─────────────────────────────────────────────── */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-ink">Contests</h2>
            <p className="text-sm text-muted">Results lock the moment a contest ends.</p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => setBuilder({ open: true, existing: null })}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-navy px-4 text-sm font-semibold text-white"
            >
              <Plus size={16} aria-hidden="true" /> New contest
            </button>
          )}
        </div>

        {contests == null ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {[0, 1].map((i) => (
              <div key={i} className="h-64 animate-pulse rounded-2xl bg-sunken" />
            ))}
          </div>
        ) : active.length === 0 && upcoming.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center">
            <Trophy className="mx-auto text-amber-500" size={28} aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-ink">No contest running</p>
            <p className="text-sm text-muted">{canManage ? 'Start one from a template in a few clicks.' : 'Your manager hasn’t started one yet.'}</p>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {active.map((c) => (
              <ContestCard
                key={c.id}
                c={c}
                myId={myId}
                canManage={canManage && (privileged || c.audience !== 'sales')}
                expanded={expanded === c.id}
                onToggle={() => setExpanded((x) => (x === c.id ? null : c.id))}
                onEdit={() => setBuilder({ open: true, existing: c })}
                onDelete={() => setConfirm({ kind: 'contest', id: c.id, label: c.name })}
              />
            ))}
            {upcoming.map((c) => (
              <div key={c.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] font-extrabold text-ink">{c.name}</span>
                  <Chip tone="flat">Starts in {countdown(c.startsAt)}</Chip>
                </div>
                <div className="text-[13px] text-muted">
                  {c.mode === 'team_goal' ? 'Team goal' : 'Who does best'} · {c.metricLabel} · {AUDIENCE_LABEL[c.audience]}
                </div>
                {c.prizes[0] && <div className="text-[13px] text-ink">🏆 {c.prizes[0].text}</div>}
                {canManage && (privileged || c.audience !== 'sales') && (
                  <div className="flex gap-2">
                    <IconBtn label="Edit contest" onClick={() => setBuilder({ open: true, existing: c })}>
                      <Pencil size={14} />
                    </IconBtn>
                    <IconBtn label="Delete contest" onClick={() => setConfirm({ kind: 'contest', id: c.id, label: c.name })}>
                      <Trash2 size={14} />
                    </IconBtn>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {past.length > 0 && (
          <Panel title="Past contests" description="Final results">
            <ul className="-mx-5 divide-y divide-line">
              {past.slice(0, 12).map((c) => {
                const winners = c.standings.filter((s) => s.place === 1);
                const mineWon = winners.some((w) => w.userId === myId);
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <Flag size={16} className="text-muted" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-ink">{c.name}</div>
                      <div className="text-xs text-muted">
                        {c.metricLabel} · ended {fmtDateTime(c.endsAt)}
                      </div>
                    </div>
                    {c.mode === 'team_goal' ? (
                      <Chip tone={c.team?.goalMet ? 'good' : 'bad'}>
                        {c.team?.goalMet ? 'Team goal reached' : 'Goal missed'} · {fmtMetric(c.unit, c.team?.value)}
                      </Chip>
                    ) : winners.length ? (
                      <Chip tone={mineWon ? 'good' : 'violet'}>
                        <Crown size={12} aria-hidden="true" /> {winners.map((w) => (w.userId === myId ? 'You' : w.name)).join(', ')}
                        {winners[0].value != null && <> · {fmtMetric(c.unit, winners[0].value)}</>}
                      </Chip>
                    ) : (
                      <Chip tone="flat">No winner</Chip>
                    )}
                    {privileged && (
                      <IconBtn label="Delete contest" onClick={() => setConfirm({ kind: 'contest', id: c.id, label: c.name })}>
                        <Trash2 size={14} />
                      </IconBtn>
                    )}
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
      </section>

      {/* ── Targets ──────────────────────────────────────────────── */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-ink">{canManage ? 'Targets' : 'My targets'}</h2>
            {summary && items.length > 0 && (
              <p className="text-sm text-muted">
                {summary.done} done · {summary.onTrack} on track · <span className={summary.behind ? 'font-semibold text-red-600' : ''}>{summary.behind} behind</span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-sunken p-1" role="group" aria-label="Target period">
              {(['all', 'daily', 'weekly', 'monthly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={period === p}
                  onClick={() => setPeriod(p)}
                  className={cn('min-h-[34px] rounded-lg px-3 text-[13px] font-semibold', period === p ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}
                >
                  {p === 'all' ? 'All' : PERIOD_LABEL[p]}
                </button>
              ))}
            </div>
            {canManage && (
              <button type="button" onClick={() => setTargetOpen(true)} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line px-4 text-sm font-semibold text-ink hover:bg-sunken">
                <TargetIcon size={16} aria-hidden="true" /> Set target
              </button>
            )}
          </div>
        </div>

        {canManage && (targets?.roleTargets.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-2">
            {targets!.roleTargets.map((r) => (
              <span key={r.id} className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-3 pr-1 text-[13px] text-ink">
                <Users size={13} className="text-muted" aria-hidden="true" />
                Every {(ROLE_LABELS[r.role] ?? r.role).replace(/ \(.*\)$/, '').toLowerCase()}: {r.lowerIsBetter ? 'under ' : ''}
                <b>{fmtMetric(r.unit, r.targetValue)}</b> {r.metricLabel.toLowerCase()} · {PERIOD_LABEL[r.periodType].toLowerCase()}
                <span className="text-muted">({r.covers})</span>
                <button
                  type="button"
                  aria-label="Remove role target"
                  onClick={() => setConfirm({ kind: 'target', id: r.id, label: `${r.metricLabel} for every ${r.role}` })}
                  className="rounded-full p-1 text-muted hover:bg-sunken hover:text-red-600"
                >
                  <Trash2 size={13} />
                </button>
              </span>
            ))}
          </div>
        )}

        {targets == null ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-40 animate-pulse rounded-2xl bg-sunken" />
            ))}
          </div>
        ) : byPerson.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
            {canManage ? 'No targets yet. Set one for a whole role in one go.' : 'No targets set for you yet.'}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {byPerson.map(([uid, p], i) => (
              <div key={uid} className={cn('flex flex-col gap-3 rounded-2xl border bg-surface p-4', uid === myId ? 'border-brand-300' : 'border-line')}>
                <div className="flex items-center gap-2.5">
                  <Avatar name={p.name} i={i} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-ink">{uid === myId ? 'You' : p.name}</div>
                    {p.role && <div className="text-xs text-muted">{(ROLE_LABELS[p.role] ?? p.role).replace(/ \(.*\)$/, '')}</div>}
                  </div>
                </div>
                {p.items.map((t) => (
                  <TargetRow
                    key={`${t.id}-${t.userId}`}
                    t={t}
                    canDelete={canManage && !t.fromRole}
                    onDelete={() => setConfirm({ kind: 'target', id: t.id, label: `${t.metricLabel} for ${p.name}` })}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      {builder.open && (
        <ContestBuilder open={builder.open} existing={builder.existing} canSales={privileged} onClose={() => setBuilder({ open: false })} onSaved={() => void load()} />
      )}
      {targetOpen && <TargetSheet open={targetOpen} canSales={privileged} onClose={() => setTargetOpen(false)} onSaved={() => void load()} />}
      <ConfirmDialog
        open={!!confirm}
        title={confirm?.kind === 'contest' ? 'Delete contest' : 'Remove target'}
        message={`${confirm?.kind === 'contest' ? 'Delete' : 'Remove'} "${confirm?.label}"? This can’t be undone.`}
        confirmLabel={confirm?.kind === 'contest' ? 'Delete' : 'Remove'}
        danger
        busy={busy}
        onConfirm={remove}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" data-nkp="icon" aria-label={label} title={label} onClick={onClick} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted hover:bg-sunken hover:text-ink">
      {children}
    </button>
  );
}

function ContestCard({
  c,
  myId,
  canManage,
  expanded,
  onToggle,
  onEdit,
  onDelete,
}: {
  c: Contest;
  myId: number;
  canManage: boolean;
  expanded: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const design = useDesign();
  const fmt = (v: number | null | undefined) => fmtMetric(c.unit, v);
  const me = c.standings.find((s) => s.userId === myId);
  const ahead = me && me.place && me.place > 1 ? c.standings.find((s) => s.place === me.place! - 1) : null;
  const gap = me?.value != null && ahead?.value != null ? Math.abs(ahead.value - me.value) : null;
  const top3 = c.standings.filter((s) => s.place != null).slice(0, 3);
  const prizeFor = (place: number | null) => (place ? c.prizes.find((p) => p.place === place)?.text : undefined);
  const goalPct = c.targetValue && c.team?.value != null ? Math.min(100, Math.round((c.lowerIsBetter ? c.targetValue / Math.max(c.team.value, 1e-9) : c.team.value / c.targetValue) * 100)) : 0;

  if (design === 'new') return <ContestCardNew c={c} myId={myId} canManage={canManage} endsIn={countdown(c.endsAt)} onEdit={onEdit} onDelete={onDelete} />;
  return (
    <article data-nkp="contest" className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-[0_1px_2px_rgba(16,24,40,.04)]">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-extrabold text-ink">{c.name}</h3>
            <Chip tone="good">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              Ends in {countdown(c.endsAt)}
            </Chip>
          </div>
          <p className="mt-0.5 text-[13px] text-muted">
            {c.mode === 'team_goal' ? 'Team goal' : 'Who does best'} · {c.metricLabel}
            {c.lowerIsBetter ? ' (lower wins)' : ''} · {AUDIENCE_LABEL[c.audience]} · {c.participants} taking part
          </p>
          {c.description && <p className="mt-1 text-[13px] text-ink">{c.description}</p>}
        </div>
        {canManage && (
          <div className="flex shrink-0 gap-1.5">
            <IconBtn label="Edit contest" onClick={onEdit}>
              <Pencil size={14} />
            </IconBtn>
            <IconBtn label="Delete contest" onClick={onDelete}>
              <Trash2 size={14} />
            </IconBtn>
          </div>
        )}
      </header>

      {c.mode === 'team_goal' && c.team ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-muted">Team so far</div>
              <div className="text-3xl font-extrabold tabular-nums text-ink">{fmt(c.team.value)}</div>
            </div>
            <div className="text-right text-[13px] text-muted">
              Goal <b className="text-ink">{fmt(c.targetValue)}</b>
              {c.team.projected != null && <div>On pace for {fmt(c.team.projected)}</div>}
            </div>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-sunken">
            <div className={cn('h-full rounded-full transition-all', c.team.goalMet ? 'bg-emerald-500' : 'bg-gradient-to-r from-[#12B76A] to-[#22B8CF]')} style={{ width: `${goalPct}%` }} />
          </div>
          {c.team.goalMet && <Chip tone="good" className="self-start">Goal reached — everyone wins!</Chip>}
          {c.team.top.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
              Top contributors:
              {c.team.top.map((t, i) => (
                <span key={t.userId} className="inline-flex items-center gap-1.5 text-ink">
                  <Avatar name={t.name} i={i} size={22} />
                  {t.userId === myId ? 'You' : t.name.split(' ')[0]}
                  {t.value != null && <b className="tabular-nums">{fmt(t.value)}</b>}
                </span>
              ))}
            </div>
          )}
          {c.prizes[0] && <div className="text-[13px] text-ink">🏆 {c.prizes[0].text}</div>}
        </div>
      ) : (
        <>
          {top3.length === 0 ? (
            <p className="rounded-xl bg-sunken/60 p-4 text-center text-sm text-muted">No results yet — first one on the board takes the lead.</p>
          ) : (
            <div className="grid grid-cols-3 items-end gap-2">
              {[1, 0, 2].map((slot) => {
                const s = top3[slot];
                if (!s) return <div key={slot} />;
                return (
                  <div key={s.userId} className={cn('flex flex-col items-center gap-1 rounded-xl border p-3 text-center', slot === 0 ? 'border-amber-300 bg-amber-50/60 pb-5 dark:bg-amber-500/10' : 'border-line')}>
                    <span className={cn('flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold text-[#1F1300]', PODIUM[slot])}>{s.place}</span>
                    <Avatar name={s.name} i={slot} size={slot === 0 ? 40 : 34} />
                    <span className="w-full truncate text-[13px] font-bold text-ink">{s.userId === myId ? 'You' : s.name}</span>
                    <span className="text-sm font-extrabold tabular-nums text-ink">{fmt(s.value)}</span>
                    {prizeFor(s.place) && <span className="line-clamp-2 text-[11px] text-muted">{prizeFor(s.place)}</span>}
                  </div>
                );
              })}
            </div>
          )}

          {me && (
            <div className="rounded-xl bg-emerald-50/70 px-3 py-2 text-[13px] text-ink dark:bg-emerald-500/10">
              {me.place ? (
                <>
                  You&apos;re <b>#{me.place}</b> with <b>{fmt(me.value)}</b>
                  {gap != null && ahead && <> · {fmt(gap)} behind {ahead.name.split(' ')[0]}</>}
                  {c.myProjected != null && <> · on pace for {fmt(c.myProjected)}</>}
                </>
              ) : (
                <>You&apos;re taking part — {c.lowerIsBetter ? 'not enough data yet to place you' : 'get on the board to place'}.</>
              )}
            </div>
          )}
          {c.targetValue != null && c.leader?.value != null && (
            <div className="text-xs text-muted">
              Goal to reach: <b className="text-ink">{fmt(c.targetValue)}</b>
            </div>
          )}
        </>
      )}

      {c.mode === 'ranked' && c.standings.length > 3 && (
        <div>
          <button type="button" onClick={onToggle} className="text-[13px] font-bold text-brand-700 hover:underline dark:text-brand-300">
            {expanded ? 'Hide full standings' : `Full standings (${c.standings.length})`}
          </button>
          {expanded && (
            <ol className="mt-2 divide-y divide-line rounded-xl border border-line">
              {c.standings.map((s, i) => (
                <li key={s.userId} className={cn('flex items-center gap-2.5 px-3 py-2 text-[13px]', s.userId === myId && 'bg-emerald-50/70 dark:bg-emerald-500/10')}>
                  <span className="w-6 font-extrabold text-muted">{s.place ?? '–'}</span>
                  <Avatar name={s.name} i={i} size={24} />
                  <span className="flex-1 truncate font-semibold text-ink">{s.userId === myId ? 'You' : s.name}</span>
                  <span className="font-extrabold tabular-nums text-ink">{fmt(s.value)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </article>
  );
}

function TargetRow({ t, canDelete, onDelete }: { t: TargetItem; canDelete: boolean; onDelete: () => void }) {
  const design = useDesign();
  const pace = PACE[t.status];
  const barColor =
    t.status === 'done' ? 'bg-emerald-500' : t.status === 'behind' ? 'bg-red-500' : t.status === 'ahead' ? 'bg-emerald-500' : 'bg-brand-500';
  if (design === 'new') return <TargetRowNew t={t} canDelete={canDelete} onDelete={onDelete} />;
  return (
    <div data-nkp="target" className="flex flex-col gap-1.5 rounded-xl bg-sunken/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-ink">
          {t.metricLabel} · {PERIOD_LABEL[t.periodType].toLowerCase()}
          {t.fromRole && <span className="ml-1 text-xs font-normal text-muted">(role)</span>}
        </span>
        <div className="flex items-center gap-1.5">
          <Chip tone={pace.tone}>{pace.label}</Chip>
          {canDelete && (
            <button type="button" aria-label="Remove target" onClick={onDelete} className="rounded p-1 text-muted hover:text-red-600">
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>
      <div className="flex items-baseline justify-between text-[13px]">
        <span className="font-extrabold tabular-nums text-ink">
          {fmtMetric(t.unit, t.current)} <span className="font-semibold text-muted">/ {t.lowerIsBetter ? 'under ' : ''}{fmtMetric(t.unit, t.targetValue)}</span>
        </span>
        {!t.lowerIsBetter && t.status !== 'done' && t.needPerDay != null && t.needPerDay > 0 && (
          <span className="text-xs text-muted">{fmtMetric(t.unit, Math.ceil(t.needPerDay))} a day to go</span>
        )}
      </div>
      <div className="relative h-2 overflow-hidden rounded-full bg-sunken">
        <div className={cn('h-full rounded-full', barColor)} style={{ width: `${t.pct}%` }} />
        {!t.lowerIsBetter && t.status !== 'done' && (
          <span className="absolute top-0 h-full w-0.5 bg-ink/40" style={{ left: `${Math.round(t.elapsed * 100)}%` }} title="Where you should be by now" />
        )}
      </div>
      {t.history.length > 0 && (
        <div className="flex items-center gap-1.5 text-[11px] text-muted">
          Last {t.history.length}:
          {[...t.history].reverse().map((h) => (
            <span
              key={h.key}
              title={`${h.key}: ${h.hit == null ? 'no data' : h.hit ? 'hit' : 'missed'}`}
              className={cn('h-2.5 w-2.5 rounded-full', h.hit == null ? 'bg-gray-300 dark:bg-gray-600' : h.hit ? 'bg-emerald-500' : 'bg-red-400')}
            />
          ))}
          {t.hitStreak > 1 && <span className="ml-1 font-semibold text-emerald-700 dark:text-emerald-300">{t.hitStreak} in a row</span>}
        </div>
      )}
    </div>
  );
}
