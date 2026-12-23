'use client';

import { useDesign } from '@/lib/design';
import { Step } from '@/components/new/team/team-parts';
import { useEffect, useMemo, useState } from 'react';
import { Trophy, Users } from 'lucide-react';
import { SideSheet } from '@/components/ui/side-sheet';
import { useToast } from '@/components/toast';
import { Avatar, Chip } from '@/components/dashboard/kit';
import { ApiError, apiFetch } from '@/lib/api';
import { cn, getActiveTimeZone } from '@/lib/utils';
import {
  AUDIENCE_LABEL,
  METRICS,
  createContest,
  fmtMetric,
  fromInput,
  inputSuffix,
  metricMeta,
  previewContest,
  toInput,
  updateContest,
  type Audience,
  type Contest,
  type MetricKey,
  type Standing,
} from '@/lib/contests';

// ── workspace-clock datetime helpers (not the browser's clock) ─────────────
function parts(d: Date) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: getActiveTimeZone(),
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
    .formatToParts(d)
    .reduce<Record<string, string>>((a, x) => {
      if (x.type !== 'literal') a[x.type] = x.value;
      return a;
    }, {});
}
export function toLocalInput(iso: string | Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = parts(d);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export function fromLocalInput(v: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v);
  if (!m) return new Date(NaN);
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let t = wall;
  for (let i = 0; i < 2; i++) {
    const p = parts(new Date(t));
    t = wall - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - t);
  }
  return new Date(t);
}
/** Start of a workspace day + n days, as an input value. */
function dayStart(offsetDays: number, hour = 0): string {
  const p = parts(new Date(Date.now() + offsetDays * 86_400_000));
  return `${p.year}-${p.month}-${p.day}T${String(hour).padStart(2, '0')}:00`;
}
function endOfWeekInput(): string {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: getActiveTimeZone(), weekday: 'short' }).format(new Date());
  const idx = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(wd);
  return `${dayStart(6 - Math.max(0, idx)).slice(0, 10)}T23:59`;
}
function endOfMonthInput(): string {
  const p = parts(new Date());
  const last = new Date(Date.UTC(+p.year, +p.month, 0)).getUTCDate();
  return `${p.year}-${p.month}-${String(last).padStart(2, '0')}T23:59`;
}

type Draft = {
  name: string;
  description: string;
  mode: 'ranked' | 'team_goal';
  audience: Audience;
  userIds: number[];
  metric: MetricKey;
  goal: string;
  minimum: string;
  prizes: [string, string, string];
  startsAt: string;
  endsAt: string;
};

const TEMPLATES: { label: string; make: () => Partial<Draft> }[] = [
  { label: 'Most confirmed this week', make: () => ({ name: 'Confirm sprint', mode: 'ranked', audience: 'sales', metric: 'confirmed', startsAt: dayStart(0), endsAt: endOfWeekInput() }) },
  { label: 'Lowest return rate this month', make: () => ({ name: 'Cleanest month', mode: 'ranked', audience: 'sales', metric: 'return_rate', startsAt: dayStart(0), endsAt: endOfMonthInput() }) },
  { label: 'Team goal: 500 orders', make: () => ({ name: 'Team 500', mode: 'team_goal', audience: 'sales', metric: 'orders', goal: '500', startsAt: dayStart(0), endsAt: endOfMonthInput() }) },
  { label: 'Fastest replies today', make: () => ({ name: 'Speed day', mode: 'ranked', audience: 'sales', metric: 'first_reply', startsAt: dayStart(0, 9), endsAt: `${dayStart(0).slice(0, 10)}T21:00` }) },
  { label: 'Packing sprint today', make: () => ({ name: 'Packing sprint', mode: 'ranked', audience: 'ops', metric: 'packed', startsAt: dayStart(0, 9), endsAt: `${dayStart(0).slice(0, 10)}T19:00` }) },
];

const FIELD = 'h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink';

export function ContestBuilder({
  open,
  existing,
  onClose,
  onSaved,
  canSales,
}: {
  open: boolean;
  existing?: Contest | null;
  onClose: () => void;
  onSaved: () => void;
  /** HR can only run warehouse contests. */
  canSales: boolean;
}) {
  const toast = useToast();
  const design = useDesign();
  const [team, setTeam] = useState<{ id: number; name: string; role: string }[]>([]);
  const [d, setD] = useState<Draft>(() => {
    const unit = metricMeta(existing?.metric ?? 'orders').unit;
    return {
      name: existing?.name ?? '',
      description: existing?.description ?? '',
      mode: existing?.mode ?? 'ranked',
      audience: existing?.audience ?? (canSales ? 'sales' : 'ops'),
      userIds: existing?.userIds ?? [],
      metric: existing?.metric ?? (canSales ? 'orders' : 'packed'),
      goal: toInput(unit, existing?.targetValue),
      minimum: toInput(unit, existing?.minValue),
      prizes: [0, 1, 2].map((i) => existing?.prizes.find((p) => p.place === i + 1)?.text ?? '') as [string, string, string],
      startsAt: existing ? toLocalInput(existing.startsAt) : dayStart(0),
      endsAt: existing ? toLocalInput(existing.endsAt) : endOfWeekInput(),
    };
  });
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<{ standings: Standing[]; team: Contest['team']; participants: number } | null>(null);
  const set = (p: Partial<Draft>) => setD((cur) => ({ ...cur, ...p }));
  const meta = metricMeta(d.metric);

  useEffect(() => {
    apiFetch<Array<{ id: number; name: string; status: string; role: string }>>('/team')
      .then((m) => setTeam(m.filter((x) => x.status !== 'suspended' && !['owner', 'admin'].includes(x.role)).map((x) => ({ id: x.id, name: x.name, role: x.role }))))
      .catch(() => setTeam([]));
  }, []);

  const metricsFor = useMemo(() => {
    const board = d.audience === 'users' ? null : d.audience;
    return METRICS.filter((m) => (board ? m.board === board : true) && (canSales || m.board === 'ops'));
  }, [d.audience, canSales]);

  // Keep the metric valid for the chosen team.
  useEffect(() => {
    if (!metricsFor.some((m) => m.key === d.metric)) set({ metric: metricsFor[0]?.key ?? 'orders' });
  }, [metricsFor, d.metric]);

  // Live "who would lead" preview over the last 7 days (debounced).
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      previewContest({
        metric: d.metric,
        audience: d.audience,
        userIds: d.userIds,
        mode: d.mode,
        targetValue: fromInput(meta.unit, d.goal),
      })
        .then(setPreview)
        .catch(() => setPreview(null));
    }, 400);
    return () => clearTimeout(t);
  }, [open, d.metric, d.audience, d.userIds, d.mode, d.goal, meta.unit]);

  const goal = fromInput(meta.unit, d.goal);
  const start = fromLocalInput(d.startsAt);
  const end = fromLocalInput(d.endsAt);
  const problems: string[] = [];
  if (!d.name.trim()) problems.push('Give it a name');
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) problems.push('Pick start and end');
  else if (end <= start) problems.push('End must be after the start');
  if (d.mode === 'team_goal' && !(goal && goal > 0)) problems.push('Set the team goal');
  if (d.audience === 'users' && d.userIds.length < 2) problems.push('Pick at least 2 people');

  const save = async () => {
    if (problems.length) return;
    setSaving(true);
    const body = {
      name: d.name.trim(),
      description: d.description.trim() || undefined,
      metric: d.metric,
      audience: d.audience,
      userIds: d.audience === 'users' ? d.userIds : [],
      mode: d.mode,
      targetValue: goal,
      minValue: d.mode === 'ranked' && !meta.lowerIsBetter ? fromInput(meta.unit, d.minimum) : null,
      prizes: d.prizes.map((text, i) => ({ place: i + 1, text: text.trim() })).filter((p) => p.text),
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
    };
    try {
      if (existing) await updateContest(existing.id, body);
      else await createContest(body);
      toast.success(existing ? 'Contest updated' : 'Contest created');
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save the contest');
    } finally {
      setSaving(false);
    }
  };

  const seg = (opts: [string, string][], value: string, onPick: (v: string) => void, label: string) => (
    <div className="inline-flex flex-wrap rounded-xl bg-sunken p-1" role="group" aria-label={label}>
      {opts.map(([k, l]) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onPick(k)}
          className={cn('min-h-[34px] rounded-lg px-3 text-[13px] font-semibold', value === k ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}
        >
          {l}
        </button>
      ))}
    </div>
  );

  const isNew = design === 'new';
  return (
    <SideSheet
      open={open}
      onClose={onClose}
      width="lg"
      icon={<Trophy size={18} aria-hidden="true" />}
      title={existing ? 'Edit contest' : 'New contest'}
      subtitle="Same numbers as the Performance page"
      footer={
        <div className="flex w-full items-center justify-between gap-3" data-nkp="sheet-foot">
          <span className="text-xs text-muted">{problems[0] ?? 'Ready to go'}</span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="h-10 rounded-xl border border-line px-4 text-sm font-semibold text-ink hover:bg-sunken">
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || problems.length > 0}
              className="h-10 rounded-xl bg-navy px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              {saving ? 'Saving…' : existing ? 'Save contest' : 'Start contest'}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-5" data-nkp="builder">
        {!existing && (
          <div>
            <div className="mb-2 text-xs font-bold text-muted">Start from</div>
            <div className="flex flex-wrap gap-2">
              {TEMPLATES.filter((t) => canSales || t.make().audience === 'ops').map((t) => (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => set({ ...t.make(), goal: t.make().goal ?? '', minimum: '' })}
                  className="rounded-full border border-line px-3 py-1.5 text-[13px] font-semibold text-ink hover:bg-sunken"
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {isNew && <Step n={1}>Name it and pick the kind</Step>}
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <span className="text-xs font-bold text-muted">Name</span>
            <input value={d.name} onChange={(e) => set({ name: e.target.value })} maxLength={160} className={FIELD} placeholder="e.g. December confirm sprint" />
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-muted">Type</span>
            {seg([['ranked', 'Who does best'], ['team_goal', 'Team goal']], d.mode, (v) => set({ mode: v as Draft['mode'] }), 'Contest type')}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-muted">Who takes part</span>
            {seg(
              (canSales ? [['sales', 'Sales team'], ['ops', 'Warehouse'], ['users', 'Pick people']] : [['ops', 'Warehouse'], ['users', 'Pick people']]) as [string, string][],
              d.audience,
              (v) => set({ audience: v as Audience }),
              'Who takes part',
            )}
          </div>

          {d.audience === 'users' && (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <span className="text-xs font-bold text-muted">People ({d.userIds.length})</span>
              <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto rounded-xl border border-line p-2">
                {team.map((m) => {
                  const on = d.userIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => set({ userIds: on ? d.userIds.filter((x) => x !== m.id) : [...d.userIds, m.id] })}
                      className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[13px] font-semibold', on ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-500/15 dark:text-brand-200' : 'border-line text-ink')}
                    >
                      {m.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {isNew && <Step n={2}>What counts</Step>}
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <span className="text-xs font-bold text-muted">Measured on</span>
            <select value={d.metric} onChange={(e) => set({ metric: e.target.value as MetricKey })} className={FIELD}>
              {(['sales', 'ops'] as const).map((b) => {
                const ms = metricsFor.filter((m) => m.board === b);
                if (!ms.length) return null;
                return (
                  <optgroup key={b} label={b === 'sales' ? 'Sales' : 'Warehouse'}>
                    {ms.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.label}
                        {m.lowerIsBetter ? ' (lower wins)' : ''}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
            <span className="text-xs text-muted">{meta.hint}</span>
          </label>

          {isNew && <Step n={3}>When it runs</Step>}
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-muted">Starts</span>
            <input type="datetime-local" value={d.startsAt} onChange={(e) => set({ startsAt: e.target.value })} className={FIELD} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-muted">Ends</span>
            <input type="datetime-local" value={d.endsAt} onChange={(e) => set({ endsAt: e.target.value })} className={FIELD} />
          </label>

          {isNew && <Step n={4}>Goal and prizes</Step>}
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-muted">
              {d.mode === 'team_goal' ? 'Team goal' : meta.lowerIsBetter ? 'Aim for (optional)' : 'Goal to reach (optional)'}
            </span>
            <div className="relative">
              <input inputMode="decimal" value={d.goal} onChange={(e) => set({ goal: e.target.value })} className={FIELD} placeholder={meta.lowerIsBetter ? 'e.g. 10' : 'e.g. 500'} />
              {inputSuffix(meta.unit) && <span className="pointer-events-none absolute right-3 top-2.5 text-sm text-muted">{inputSuffix(meta.unit)}</span>}
            </div>
          </label>
          {d.mode === 'ranked' && !meta.lowerIsBetter && (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-bold text-muted">Minimum to place (optional)</span>
              <input inputMode="decimal" value={d.minimum} onChange={(e) => set({ minimum: e.target.value })} className={FIELD} placeholder="e.g. 20" />
            </label>
          )}

          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <span className="text-xs font-bold text-muted">{d.mode === 'team_goal' ? 'Reward if the team makes it' : 'Prizes'}</span>
            <div className="grid gap-2 sm:grid-cols-3">
              {(d.mode === 'team_goal' ? [0] : [0, 1, 2]).map((i) => (
                <input
                  key={i}
                  value={d.prizes[i]}
                  maxLength={200}
                  onChange={(e) => {
                    const p = [...d.prizes] as Draft['prizes'];
                    p[i] = e.target.value;
                    set({ prizes: p });
                  }}
                  className={FIELD}
                  placeholder={d.mode === 'team_goal' ? 'e.g. Team lunch' : ['1st · e.g. Rs 10,000 voucher', '2nd (optional)', '3rd (optional)'][i]}
                  aria-label={d.mode === 'team_goal' ? 'Team reward' : `Prize for place ${i + 1}`}
                />
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <span className="text-xs font-bold text-muted">Note for the team (optional)</span>
            <textarea value={d.description} onChange={(e) => set({ description: e.target.value })} maxLength={500} rows={2} className="w-full rounded-xl border border-line bg-surface p-3 text-sm text-ink" />
          </label>
        </div>

        {isNew && <Step n={5}>Check before you start</Step>}
        <div className="rounded-2xl border border-line bg-sunken/50 p-4" data-nkp="preview">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-ink">If it ran over the last 7 days</span>
            <Chip tone="flat">
              <Users size={12} aria-hidden="true" />
              {preview?.participants ?? 0} taking part
            </Chip>
          </div>
          {!preview ? (
            <div className="h-16 animate-pulse rounded-xl bg-sunken" />
          ) : d.mode === 'team_goal' ? (
            <div className="text-sm text-ink">
              Team total: <b>{fmtMetric(meta.unit, preview.team?.value ?? null)}</b>
              {goal ? <> of {fmtMetric(meta.unit, goal)}</> : null}
            </div>
          ) : preview.standings.length === 0 ? (
            <p className="text-sm text-muted">Nobody in this group yet.</p>
          ) : (
            <ol className="space-y-1.5">
              {preview.standings.slice(0, 3).map((s, i) => (
                <li key={s.userId} className="flex items-center gap-2 text-sm">
                  <span className="w-5 font-extrabold text-muted">{s.place ?? '–'}</span>
                  <Avatar name={s.name} i={i} size={24} />
                  <span className="flex-1 font-semibold text-ink">{s.name}</span>
                  <span className="font-extrabold tabular-nums text-ink">{fmtMetric(meta.unit, s.value)}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-2 text-xs text-muted">Times are on your workspace clock. Results lock when the contest ends.</p>
        </div>
      </div>
    </SideSheet>
  );
}
