'use client';

import { useEffect, useMemo, useState } from 'react';
import { Target } from 'lucide-react';
import { SideSheet } from '@/components/ui/side-sheet';
import { useToast } from '@/components/toast';
import { ApiError, apiFetch } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/crm-types';
import { cn } from '@/lib/utils';
import { METRICS, PERIOD_LABEL, fromInput, inputSuffix, metricMeta, setTarget, type MetricKey, type TargetPeriod } from '@/lib/contests';

const FIELD = 'h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink';
const boardOf = (role: string) => (role === 'fulfillment' || role === 'member' ? 'ops' : 'sales');

/** Set a target for a whole role (everyone in it) or one person. */
export function TargetSheet({
  open,
  onClose,
  onSaved,
  canSales,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  canSales: boolean;
}) {
  const toast = useToast();
  const [team, setTeam] = useState<{ id: number; name: string; role: string }[]>([]);
  const [scope, setScope] = useState<'role' | 'person'>('role');
  const [role, setRole] = useState(canSales ? 'agent' : 'fulfillment');
  const [userId, setUserId] = useState<number | null>(null);
  const [metric, setMetric] = useState<MetricKey>(canSales ? 'confirmed' : 'packed');
  const [period, setPeriod] = useState<TargetPeriod>('monthly');
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<Array<{ id: number; name: string; status: string; role: string }>>('/team')
      .then((m) =>
        setTeam(
          m
            .filter((x) => x.status !== 'suspended' && !['owner', 'admin'].includes(x.role))
            .filter((x) => canSales || boardOf(x.role) === 'ops')
            .map((x) => ({ id: x.id, name: x.name, role: x.role })),
        ),
      )
      .catch(() => setTeam([]));
  }, [canSales]);

  const roles = useMemo(() => Array.from(new Set(team.map((t) => t.role))), [team]);
  const person = team.find((t) => t.id === userId) ?? null;
  const board = scope === 'role' ? boardOf(role) : person ? boardOf(person.role) : canSales ? 'sales' : 'ops';
  const metrics = METRICS.filter((m) => m.board === board);
  useEffect(() => {
    if (!metrics.some((m) => m.key === metric)) setMetric(metrics[0]?.key ?? 'orders');
  }, [board, metric, metrics]);
  const meta = metricMeta(metric);
  const covers = scope === 'role' ? team.filter((t) => t.role === role).length : person ? 1 : 0;
  const v = fromInput(meta.unit, value);
  const ok = v != null && v > 0 && (scope === 'role' ? !!role : !!userId);

  const save = async () => {
    if (!ok) return;
    setSaving(true);
    try {
      await setTarget({
        ...(scope === 'role' ? { role } : { userId: userId! }),
        metric,
        targetValue: v!,
        periodType: period,
      });
      toast.success(scope === 'role' ? `Target set for every ${ROLE_LABELS[role]?.replace(/ \(.*\)$/, '') ?? role}` : `Target set for ${person?.name}`);
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save the target');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      icon={<Target size={18} aria-hidden="true" />}
      title="Set a target"
      subtitle="Tracked live on the same numbers as the Performance page"
      footer={
        <div className="flex w-full justify-end gap-2" data-nkp="sheet-foot">
          <button type="button" onClick={onClose} className="h-10 rounded-xl border border-line px-4 text-sm font-semibold text-ink hover:bg-sunken">
            Cancel
          </button>
          <button type="button" onClick={save} disabled={!ok || saving} className="h-10 rounded-xl bg-navy px-4 text-sm font-semibold text-white disabled:opacity-50">
            {saving ? 'Saving…' : 'Save target'}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4" data-nkp="builder">
        <div className="inline-flex self-start rounded-xl bg-sunken p-1" role="group" aria-label="Who">
          {(
            [
              ['role', 'Everyone in a role'],
              ['person', 'One person'],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              aria-pressed={scope === k}
              onClick={() => setScope(k)}
              className={cn('min-h-[34px] rounded-lg px-3 text-[13px] font-semibold', scope === k ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}
            >
              {l}
            </button>
          ))}
        </div>

        {scope === 'role' ? (
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-muted">Role</span>
            <select value={role} onChange={(e) => setRole(e.target.value)} className={FIELD}>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {(ROLE_LABELS[r] ?? r).replace(/ \(.*\)$/, '')} ({team.filter((t) => t.role === r).length})
                </option>
              ))}
            </select>
            <span className="text-xs text-muted">A personal target for the same thing replaces this one for that person.</span>
          </label>
        ) : (
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-muted">Person</span>
            <select value={userId ?? ''} onChange={(e) => setUserId(Number(e.target.value) || null)} className={FIELD}>
              <option value="">Choose…</option>
              {team.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-muted">What</span>
          <select value={metric} onChange={(e) => setMetric(e.target.value as MetricKey)} className={FIELD}>
            {metrics.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
                {m.lowerIsBetter ? ' (stay under)' : ''}
              </option>
            ))}
          </select>
          <span className="text-xs text-muted">{meta.hint}</span>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-muted">Every</span>
            <select value={period} onChange={(e) => setPeriod(e.target.value as TargetPeriod)} className={FIELD}>
              {(['daily', 'weekly', 'monthly'] as TargetPeriod[]).map((p) => (
                <option key={p} value={p}>
                  {PERIOD_LABEL[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-muted">{meta.lowerIsBetter ? 'Stay under' : 'Target'}</span>
            <div className="relative">
              <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className={FIELD} placeholder={meta.unit === 'pct' ? 'e.g. 15' : 'e.g. 150'} />
              {inputSuffix(meta.unit) && <span className="pointer-events-none absolute right-3 top-2.5 text-sm text-muted">{inputSuffix(meta.unit)}</span>}
            </div>
          </label>
        </div>

        <div className="rounded-2xl bg-sunken/60 p-3 text-[13px] text-ink">
          Applies to <b>{covers}</b> {covers === 1 ? 'person' : 'people'} · pace is measured on work days (days off and holidays don&apos;t count).
        </div>
      </div>
    </SideSheet>
  );
}
