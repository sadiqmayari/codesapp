'use client';

/**
 * Settings → Team = THE list of people. Add member and clicking a person both
 * open the ONE person form (`components/team/person-form.tsx`): role, rights,
 * work hours, pay and account actions in one place. No inline role dropdown
 * (the legacy role call wiped a person's template + extra rights).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/components/toast';
import { SearchInput } from '@/components/ui/search-input';
import { FilterSelect } from '@/components/ui/filter-bar';
import { NoResults } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SkeletonRows } from '@/components/ui/skeleton';
import { SettingsPage } from './shared';
import { ApiError } from '@/lib/api';
import { type AccessMember, getAccessMembers } from '@/lib/access';
import { type AttendanceMember, getMembers } from '@/lib/attendance';
import { PersonForm, type PersonSection } from '@/components/team/person-form';

const AVATAR_COLORS = ['#16a34a', '#2563eb', '#9333ea', '#d97706', '#0891b2', '#db2777', '#4f46e5', '#65a30d'];
const avatarColor = (id: number) => AVATAR_COLORS[Math.abs(id) % AVATAR_COLORS.length];
function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

export function TeamSection() {
  const toast = useToast();
  const { user } = useAuth();
  const mods = user?.company?.modules ?? null;
  const attOn = mods ? mods.attendance === true : true;
  const [rows, setRows] = useState<AccessMember[] | null>(null);
  const [shifts, setShifts] = useState<Map<number, AttendanceMember>>(new Map());
  const [q, setQ] = useState('');
  const [roleF, setRoleF] = useState('');
  const [statusF, setStatusF] = useState('');
  const [form, setForm] = useState<null | { mode: 'add' } | { mode: 'edit'; id: number; focus?: PersonSection }>(null);

  const load = useCallback(async () => {
    try {
      const [people, att] = await Promise.all([getAccessMembers(), attOn ? getMembers().catch(() => [] as AttendanceMember[]) : Promise.resolve([] as AttendanceMember[])]);
      setRows(people);
      setShifts(new Map(att.map((a) => [a.userId, a])));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to load team');
      setRows((r) => r ?? []);
    }
  }, [toast, attOn]);

  useEffect(() => {
    void load();
  }, [load]);

  // Deep link: /settings/team?person=12 (Attendance members + suggestions open it).
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const id = Number(p.get('person'));
    if (id > 0) setForm({ mode: 'edit', id, focus: (p.get('section') as PersonSection) || undefined });
  }, []);

  const roleNames = useMemo(() => Array.from(new Set((rows ?? []).map((m) => m.access.templateName))).sort(), [rows]);
  const shown = (rows ?? []).filter((m) => {
    if (roleF && m.access.templateName !== roleF) return false;
    if (statusF && m.status !== statusF) return false;
    const s = q.trim().toLowerCase();
    return !s || `${m.name} ${m.email} ${m.access.templateName}`.toLowerCase().includes(s);
  });
  const active = (rows ?? []).filter((m) => m.status === 'active').length;
  const suspended = (rows ?? []).filter((m) => m.status === 'suspended').length;
  const teammates = (rows ?? []).map((m) => ({ id: m.id, name: m.name, role: m.role, status: m.status }));

  const shiftText = (m: AccessMember) => {
    if (m.role === 'owner' || m.attendance_tracked === false) return null;
    const a = shifts.get(m.id);
    if (!a) return null;
    if (a.exemptLate) return 'Flexible';
    return `${a.effectiveStart}–${a.effectiveEnd ?? '+8h'}${a.neverLate ? ' · Relaxed' : ''}`;
  };

  return (
    <SettingsPage
      title="Team"
      description={
        rows
          ? `${active} active${suspended ? ` · ${suspended} suspended` : ''}. Click a person to change their role, rights, hours or pay.`
          : 'Everyone with access to this workspace.'
      }
      actions={
        <Button onClick={() => setForm({ mode: 'add' })}>
          <Plus size={16} /> Add member
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Search name, email or role" className="w-full sm:w-64" />
        <FilterSelect label="Role" value={roleF} options={[{ value: '', label: 'Any' }, ...roleNames.map((r) => ({ value: r, label: r }))]} onChange={setRoleF} />
        <FilterSelect
          label="Status"
          value={statusF}
          options={[
            { value: '', label: 'Any' },
            { value: 'active', label: 'Active' },
            { value: 'suspended', label: 'Suspended' },
          ]}
          onChange={setStatusF}
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
        {!rows ? (
          <SkeletonRows rows={5} avatar />
        ) : shown.length === 0 ? (
          <NoResults
            compact
            query={q}
            noun="members"
            onClear={() => {
              setQ('');
              setRoleF('');
              setStatusF('');
            }}
          />
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((m) => {
              const self = m.id === user?.id;
              const shift = shiftText(m);
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => setForm({ mode: 'edit', id: m.id })}
                    data-nks-person=""
                    className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-sunken"
                    aria-label={`Open ${m.name}`}
                  >
                    <span
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-extrabold text-white"
                      style={{ background: avatarColor(m.id) }}
                    >
                      {initials(m.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">
                        {m.name}
                        {self && <span className="font-normal text-muted"> (you)</span>}
                      </span>
                      <span className="block truncate text-xs text-muted">
                        {m.email}
                        {shift ? ` · ${shift}` : ''}
                      </span>
                    </span>
                    <span data-nks-person-tags="" className="hidden flex-wrap justify-end gap-1 sm:flex">
                      <Badge tone={m.role === 'owner' ? 'brand' : m.access.settings.viewOnly ? 'violet' : 'neutral'}>{m.access.templateName}</Badge>
                      {m.access.added.length > 0 && <Badge tone="violet">+{m.access.added.length} extra</Badge>}
                      {m.access.removed.length > 0 && <Badge tone="danger">−{m.access.removed.length}</Badge>}
                      {attOn && m.attendance_tracked === false && m.role !== 'owner' && <Badge tone="neutral">Not tracked</Badge>}
                      {m.access.settings.require2fa && !m.twoFactor && <Badge tone="warn">Two-step code off</Badge>}
                    </span>
                    <Badge tone={m.status === 'active' ? 'success' : m.status === 'pending' ? 'warn' : 'neutral'} className="capitalize">
                      {m.status}
                    </Badge>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {form && (
        <PersonForm
          key={form.mode === 'edit' ? form.id : 'add'}
          mode={form.mode}
          userId={form.mode === 'edit' ? form.id : undefined}
          focus={form.mode === 'edit' ? form.focus : undefined}
          teammates={teammates}
          onClose={() => setForm(null)}
          onSaved={async () => {
            setForm(null);
            await load();
          }}
        />
      )}
    </SettingsPage>
  );
}
