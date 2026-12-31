'use client';

/**
 * ONE form for a person — Settings → Team (add + edit) and Attendance → Members
 * both open it. Sections, no tabs: Basics → Rights → Work hours → Pay →
 * Account. Add saves everything in one request (POST /team with `access` +
 * `attendance`); edit sends only the parts that changed to the existing
 * endpoints (PATCH /team/:id/access, PATCH /attendance/members/:id).
 * Role templates come from /team/access/catalog; company defaults from
 * /attendance/settings. Violet "default" chips = nothing set for this person.
 */
import { useEffect, useMemo, useState } from 'react';
import { History, Plus, Trash2, UserCog, UserPlus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/components/toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { SideSheet } from '@/components/ui/side-sheet';
import { ConfirmDialog } from '@/components/ui/modal';
import { SkeletonRows } from '@/components/ui/skeleton';
import { cn, fmtDateTime } from '@/lib/utils';
import {
  type AccessCatalog,
  type AccessHistoryRow,
  type AccessMember,
  type PermDef,
  type RoleTemplate,
  getAccessCatalog,
  getAccessHistory,
  getAccessMembers,
  setMemberAccess,
} from '@/lib/access';
import {
  TIMING_LABEL,
  type Allowance,
  type AttendanceMember,
  type AttendanceSettings,
  type MemberPatch,
  type TimingMode,
  getAttendanceSettings,
  getMembers,
  timingModeOf,
  updateMember,
} from '@/lib/attendance';
import { Field, WeekdayPicker, errMsg, inputCls } from '@/components/team/attendance/shared';
import { INBOX_ROLES } from '@/lib/roles';

export type PersonSection = 'basics' | 'rights' | 'hours' | 'pay' | 'account';

export interface Teammate {
  id: number;
  name: string;
  role: string;
  status: string;
}

/** Attendance fields edited on the form (a subset of AttendanceMember). */
interface Hours {
  workStart: string | null;
  workEnd: string | null;
  graceMinutes: number | null;
  requireOfficeIp: boolean;
  requireLocation: boolean;
  siteIds: string[];
  exemptLate: boolean;
  neverLate: boolean;
  cutAbsence: boolean;
  lockAfterShift: boolean | null;
  autoCheckout: boolean | null;
  requiredMinutes: number | null;
  weeklyOff: number[] | null;
  joinedOn: string | null;
  leftOn: string | null;
  annualPaidLeave: number | null;
  salaryAmount: number | null;
  overtimeRate: number | null;
  allowances: Allowance[];
}

const BLANK_HOURS: Hours = {
  workStart: null,
  workEnd: null,
  graceMinutes: null,
  requireOfficeIp: false,
  requireLocation: false,
  siteIds: [],
  exemptLate: false,
  neverLate: false,
  cutAbsence: false,
  lockAfterShift: null,
  autoCheckout: null,
  requiredMinutes: null,
  weeklyOff: null,
  joinedOn: null,
  leftOn: null,
  annualPaidLeave: null,
  salaryAmount: null,
  overtimeRate: null,
  allowances: [],
};

function hoursOf(m: AttendanceMember | undefined): Hours {
  if (!m) return BLANK_HOURS;
  return {
    workStart: m.workStart,
    workEnd: m.workEnd,
    graceMinutes: m.graceMinutes,
    requireOfficeIp: m.requireOfficeIp,
    requireLocation: !!m.requireLocation,
    siteIds: m.siteIds ?? [],
    exemptLate: m.exemptLate,
    neverLate: !!m.neverLate,
    cutAbsence: !!m.cutAbsence,
    lockAfterShift: m.lockAfterShift ?? null,
    autoCheckout: m.autoCheckout ?? null,
    requiredMinutes: m.requiredMinutes,
    weeklyOff: m.weeklyOff,
    joinedOn: m.joinedOn,
    leftOn: m.leftOn,
    annualPaidLeave: m.annualPaidLeave,
    salaryAmount: m.salaryAmount,
    overtimeRate: m.overtimeRate,
    allowances: m.allowances ?? [],
  };
}

/** Only the fields that differ from `base` (so add sends nothing for defaults). */
function hoursPatch(h: Hours, base: Hours, withPay: boolean): MemberPatch {
  const p: MemberPatch = {};
  if (h.workStart !== base.workStart) p.workStartTime = h.workStart ?? '';
  if (h.workEnd !== base.workEnd) p.workEndTime = h.workEnd ?? '';
  if (h.graceMinutes !== base.graceMinutes) p.graceMinutes = h.graceMinutes;
  if (h.requireOfficeIp !== base.requireOfficeIp) p.requireOfficeIp = h.requireOfficeIp;
  if (h.requireLocation !== base.requireLocation) p.requireLocation = h.requireLocation;
  if (JSON.stringify([...h.siteIds].sort()) !== JSON.stringify([...base.siteIds].sort())) p.siteIds = h.siteIds.length ? h.siteIds : null;
  if (h.exemptLate !== base.exemptLate || h.neverLate !== base.neverLate) {
    p.exemptLate = h.exemptLate;
    p.neverLate = !h.exemptLate && h.neverLate;
  }
  if (h.lockAfterShift !== base.lockAfterShift) p.lockAfterShift = h.lockAfterShift;
  if (h.autoCheckout !== base.autoCheckout) p.autoCheckout = h.autoCheckout;
  if (h.requiredMinutes !== base.requiredMinutes) p.requiredMinutes = h.requiredMinutes;
  if (JSON.stringify(h.weeklyOff) !== JSON.stringify(base.weeklyOff)) p.weeklyOff = h.weeklyOff;
  if (h.joinedOn !== base.joinedOn) p.joinedOn = h.joinedOn ?? '';
  if (h.leftOn !== base.leftOn) p.leftOn = h.leftOn ?? '';
  if (h.annualPaidLeave !== base.annualPaidLeave) p.annualPaidLeave = h.annualPaidLeave;
  if (withPay) {
    if (h.cutAbsence !== base.cutAbsence) p.cutAbsence = h.cutAbsence;
    if (h.salaryAmount !== base.salaryAmount) p.salaryAmount = h.salaryAmount;
    if (h.overtimeRate !== base.overtimeRate) p.overtimeRate = h.overtimeRate;
    const clean = h.allowances.filter((a) => a.label.trim());
    if (JSON.stringify(clean) !== JSON.stringify(base.allowances)) p.allowances = clean;
  }
  return p;
}

function groupPerms(perms: PermDef[]) {
  const m = new Map<string, PermDef[]>();
  for (const p of perms) m.set(p.group, [...(m.get(p.group) ?? []), p]);
  return Array.from(m.entries());
}

function DefaultChip({ children }: { children: React.ReactNode }) {
  return <span className="whitespace-nowrap rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">{children}</span>;
}

function Section({ id, title, hint, children }: { id: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section id={id} data-nkp="person-sec" className="scroll-mt-14 space-y-3 border-t border-line pt-5 first:border-t-0 first:pt-0">
      <div>
        <h3 className="text-base font-extrabold text-ink">{title}</h3>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export function PersonForm({
  mode,
  userId,
  teammates,
  focus,
  onClose,
  onSaved,
}: {
  mode: 'add' | 'edit';
  userId?: number;
  /** For "move their chats to" (Account). */
  teammates: Teammate[];
  /** Open scrolled to this section. */
  focus?: PersonSection;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const toast = useToast();
  const { user } = useAuth();
  const actorRole = user?.role ?? '';
  const mods = user?.company?.modules ?? null;
  const has = (k: string) => (mods ? mods[k] === true : true);
  const attOn = has('attendance');
  const payOn = attOn && has('payroll');

  const [catalog, setCatalog] = useState<AccessCatalog | null>(null);
  const [member, setMember] = useState<AccessMember | null>(null);
  const [attSettings, setAttSettings] = useState<AttendanceSettings | null>(null);
  const [attMember, setAttMember] = useState<AttendanceMember | undefined>(undefined);
  const [loaded, setLoaded] = useState(false);

  // Basics
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // Rights
  const [roleKey, setRoleKey] = useState('');
  const [add, setAdd] = useState<string[]>([]);
  const [remove, setRemove] = useState<string[]>([]);
  const [discount, setDiscount] = useState('');
  const [tracked, setTracked] = useState(true);
  const [trackedTouched, setTrackedTouched] = useState(false);
  const [showRights, setShowRights] = useState(false);
  // Hours + pay
  const [hours, setHours] = useState<Hours>(BLANK_HOURS);
  const [baseHours, setBaseHours] = useState<Hours>(BLANK_HOURS);
  // Account
  const [moveTo, setMoveTo] = useState('');
  const [confirm, setConfirm] = useState<null | 'suspend' | 'delete' | 'reassign'>(null);
  const [history, setHistory] = useState<AccessHistoryRow[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [cat, people, att, attPeople] = await Promise.all([
          getAccessCatalog(),
          mode === 'edit' ? getAccessMembers() : Promise.resolve([] as AccessMember[]),
          attOn ? getAttendanceSettings().catch(() => null) : Promise.resolve(null),
          attOn && mode === 'edit' ? getMembers().catch(() => [] as AttendanceMember[]) : Promise.resolve([] as AttendanceMember[]),
        ]);
        if (!alive) return;
        setCatalog(cat);
        setAttSettings(att);
        if (mode === 'edit') {
          const m = people.find((p) => p.id === userId) ?? null;
          setMember(m);
          if (m) {
            setName(m.name);
            setEmail(m.email);
            setRoleKey(m.custom_role_id ? `custom:${m.custom_role_id}` : m.access.templateKey);
            setAdd(m.overrides.add ?? []);
            setRemove(m.overrides.remove ?? []);
            const d = m.overrides.settings?.discountMax;
            setDiscount(d === undefined ? '' : d === null ? 'none' : String(d));
            setTracked(m.attendance_tracked !== false);
          }
          const am = attPeople.find((p) => p.userId === userId);
          setAttMember(am);
          setHours(hoursOf(am));
          setBaseHours(hoursOf(am));
          if (userId) getAccessHistory(userId).then((h) => alive && setHistory(h)).catch(() => alive && setHistory([]));
        } else {
          const first = cat.templates.find((t) => t.key === 'sales_agent') ?? cat.templates.find((t) => t.key !== 'owner');
          if (first) {
            setRoleKey(first.key);
            setTracked(first.settings.tracked);
          }
        }
      } catch (e) {
        toast.error(errMsg(e));
      } finally {
        if (alive) setLoaded(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [mode, userId, attOn, toast]);

  useEffect(() => {
    if (!loaded || !focus) return;
    const t = setTimeout(() => document.getElementById(`pf-${focus}`)?.scrollIntoView({ block: 'start' }), 60);
    return () => clearTimeout(t);
  }, [loaded, focus]);

  const roles = useMemo<RoleTemplate[]>(
    () => (catalog ? [...catalog.templates.filter((t) => t.key !== 'owner'), ...catalog.customRoles] : []),
    [catalog],
  );
  const assignable = roles.filter((r) => {
    if (actorRole === 'owner') return true;
    if (actorRole === 'admin') return r.baseRole !== 'admin';
    return !['admin', 'hr_manager'].includes(r.baseRole);
  });
  const role = roles.find((r) => r.key === roleKey) ?? null;

  const isOwnerRow = member?.role === 'owner';
  const isSelf = mode === 'edit' && userId === user?.id;
  // Can this viewer change role/rights? (server enforces the same rules)
  const targetPrivileged = member ? ['admin', 'hr_manager'].includes(member.role) : false;
  const canManage =
    mode === 'add' ||
    (!isOwnerRow && !isSelf && (actorRole === 'owner' || (actorRole === 'admin' && member?.role !== 'admin') || (actorRole === 'hr_manager' && !targetPrivileged)));
  const payHidden = !!attMember?.payHidden || (actorRole === 'hr_manager' && !!role && ['admin', 'hr_manager'].includes(role.baseRole));
  const payReadOnly = payHidden || (isSelf && actorRole !== 'owner');

  const pickRole = (k: string) => {
    setRoleKey(k);
    const r = roles.find((x) => x.key === k);
    // The role fills the defaults the person hasn't changed by hand.
    if (r && !trackedTouched) setTracked(r.settings.tracked);
    setAdd([]);
    setRemove([]);
  };

  const effective = new Set(role?.permissions ?? []);
  add.forEach((p) => effective.add(p));
  remove.forEach((p) => effective.delete(p));
  const label = (k: string) => catalog?.permissions.find((p) => p.key === k)?.label ?? k;
  const toggle = (perm: string, inRole: boolean) => {
    if (inRole) setRemove((r) => (r.includes(perm) ? r.filter((x) => x !== perm) : [...r, perm]));
    else setAdd((a) => (a.includes(perm) ? a.filter((x) => x !== perm) : [...a, perm]));
  };
  const set = (p: Partial<Hours>) => setHours((h) => ({ ...h, ...p }));
  const setAllow = (i: number, p: Partial<Allowance>) => set({ allowances: hours.allowances.map((a, j) => (j === i ? { ...a, ...p } : a)) });

  const discountValue = discount === '' ? undefined : discount === 'none' ? null : Math.max(0, Math.min(100, Number(discount) || 0));
  const accessBody = () => ({
    template: role?.key,
    add: add.filter((p) => !role?.permissions.includes(p) && p !== 'billing.manage'),
    remove: remove.filter((p) => role?.permissions.includes(p)),
    settings: { tracked, ...(discountValue !== undefined ? { discountMax: discountValue } : {}) },
  });

  const currentKey = member ? (member.custom_role_id ? `custom:${member.custom_role_id}` : member.access.templateKey) : '';
  const accessDirty =
    mode === 'edit' &&
    !!member &&
    (roleKey !== currentKey ||
      JSON.stringify([...add].sort()) !== JSON.stringify([...(member.overrides.add ?? [])].sort()) ||
      JSON.stringify([...remove].sort()) !== JSON.stringify([...(member.overrides.remove ?? [])].sort()) ||
      tracked !== (member.attendance_tracked !== false) ||
      discountValue !== member.overrides.settings?.discountMax);
  const hp = hoursPatch(hours, baseHours, !payReadOnly && payOn);
  const hoursDirty = attOn && tracked && Object.keys(hp).length > 0;

  const save = async () => {
    if (!role) return;
    if (mode === 'add') {
      if (name.trim().length < 2 || !email.trim()) return toast.error('Name and email are required');
      if (password.length < 8) return toast.error('Password must be at least 8 characters');
    }
    setBusy(true);
    try {
      if (mode === 'add') {
        await apiFetch('/team', {
          method: 'POST',
          body: {
            name: name.trim(),
            email: email.trim(),
            password,
            role: role.baseRole,
            access: accessBody(),
            ...(attOn && tracked && Object.keys(hp).length ? { attendance: hp } : {}),
          },
        });
        toast.success(`${name.trim()} added`);
      } else if (userId) {
        let roleChanged = false;
        if (accessDirty && canManage) {
          const r = await setMemberAccess(userId, { ...accessBody(), template: roleKey !== currentKey ? roleKey : undefined });
          roleChanged = r.roleChanged;
        }
        if (hoursDirty) await updateMember(userId, hp);
        if (!accessDirty && !hoursDirty) {
          onClose();
          return;
        }
        toast.success(roleChanged ? `${name} moved to ${role.name}, they’ll sign in again` : 'Saved');
      }
      await onSaved();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  // ── Account actions (edit) ──
  const candidates = teammates.filter((t) => t.status === 'active' && t.id !== userId && (INBOX_ROLES as readonly string[]).includes(t.role));
  const target = moveTo ? Number(moveTo) : null;
  const runAccount = async () => {
    if (!userId || !confirm) return;
    setBusy(true);
    try {
      if (confirm === 'reassign') {
        const r = await apiFetch<{ count: number }>(`/team/${userId}/reassign-chats`, { method: 'POST', body: { toUserId: target } });
        toast.success(r?.count ? `${r.count} chat${r.count === 1 ? '' : 's'} moved` : 'No chats to move');
        setConfirm(null);
        setBusy(false);
        return;
      }
      if (confirm === 'suspend') {
        const r = await apiFetch<{ reassignedChats?: number }>(`/team/${userId}`, { method: 'DELETE', body: { reassignToUserId: target } });
        toast.success(r?.reassignedChats ? `Suspended · ${r.reassignedChats} chats moved` : 'Suspended');
      } else {
        const r = await apiFetch<{ reassignedChats?: number }>(`/team/${userId}/permanent`, { method: 'DELETE', body: { reassignToUserId: target } });
        toast.success(r?.reassignedChats ? `Deleted · ${r.reassignedChats} chats moved` : 'Deleted');
      }
      setConfirm(null);
      await onSaved();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const reactivate = async () => {
    if (!userId) return;
    setBusy(true);
    try {
      await apiFetch(`/team/${userId}`, { method: 'PATCH', body: { status: 'active' } });
      toast.success('Reactivated');
      await onSaved();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const showHours = attOn && tracked && !isOwnerRow;
  const showPay = payOn && tracked && !isOwnerRow;
  const showAccount = mode === 'edit' && canManage && !!member;
  const sections: [PersonSection, string][] = [
    ['basics', 'Basics'],
    ['rights', 'Rights'],
    ...(showHours ? ([['hours', 'Work hours']] as [PersonSection, string][]) : []),
    ...(showPay ? ([['pay', 'Pay']] as [PersonSection, string][]) : []),
    ...(showAccount ? ([['account', 'Account']] as [PersonSection, string][]) : []),
  ];
  const cur = attSettings?.payrollPolicy.currency ?? 'Rs';
  const timing: TimingMode = timingModeOf(hours);
  const roleLock = role ? (role.settings.lockAfterShift ? `company (${attSettings?.lockAfterShift ? 'lock' : "don't lock"})` : "don't lock") : '';
  const dirty = mode === 'add' || accessDirty || hoursDirty;

  return (
    <>
      <SideSheet
        open
        onClose={onClose}
        width="lg"
        icon={mode === 'add' ? <UserPlus className="h-5 w-5 text-brand-600" /> : <UserCog className="h-5 w-5 text-brand-600" />}
        title={mode === 'add' ? 'Add member' : member?.name ?? 'Member'}
        subtitle={
          <span className="text-xs text-muted">
            {mode === 'add'
              ? 'One form. Only name, email, password and role are required.'
              : `${member?.email ?? ''}${member?.last_seen_at ? ` · last seen ${fmtDateTime(member.last_seen_at)}` : ''}`}
          </span>
        }
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2" data-nkp="sheet-foot">
            <span className="text-xs text-muted">
              {mode === 'add' ? 'Violet = default, change only what’s different' : role && member && role.baseRole !== member.role ? 'This role change signs them out once.' : 'One Save for everything'}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={save} loading={busy} disabled={!loaded || !role || !dirty}>
                {mode === 'add' ? 'Add member' : 'Save changes'}
              </Button>
            </div>
          </div>
        }
      >
        {!loaded ? (
          <SkeletonRows rows={6} />
        ) : mode === 'edit' && !member ? (
          <p className="text-sm text-muted">This member could not be loaded.</p>
        ) : (
          <>
            <nav aria-label="Sections" data-nkp="jump" className="sticky -top-5 z-10 -mx-5 -mt-5 flex gap-1.5 overflow-x-auto border-b border-line bg-surface px-5 py-2.5">
              {sections.map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => document.getElementById(`pf-${k}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })}
                  className="min-h-[32px] whitespace-nowrap rounded-full border border-line px-3 text-xs font-semibold text-muted hover:border-brand-500 hover:text-brand-700"
                >
                  {l}
                </button>
              ))}
            </nav>

            {/* ── Basics ── */}
            <Section id="pf-basics" title="Basics">
              {mode === 'add' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Full name" htmlFor="pf-name">
                    <input id="pf-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
                  </Field>
                  <Field label="Email" htmlFor="pf-email">
                    <input id="pf-email" type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
                  </Field>
                  <Field label="Temporary password" htmlFor="pf-pass" hint="Min 8 characters. They can change it in Settings → Profile.">
                    <input id="pf-pass" type="password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
                  </Field>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge tone={member?.status === 'active' ? 'success' : 'neutral'} className="capitalize">
                    {member?.status}
                  </Badge>
                  {member?.access.settings.require2fa && !member.twoFactor && <Badge tone="warn">Two-step code off</Badge>}
                  {isSelf && <span className="text-xs text-muted">This is you: your own role and pay are changed by the owner.</span>}
                </div>
              )}
              <Field label="Role" htmlFor="pf-role">
                {isOwnerRow ? (
                  <p className="text-sm font-semibold text-ink">Owner (always full access)</p>
                ) : (
                  <select id="pf-role" className={inputCls} value={roleKey} disabled={!canManage} onChange={(e) => pickRole(e.target.value)}>
                    {!assignable.some((r) => r.key === roleKey) && role && <option value={role.key}>{role.name}</option>}
                    {assignable.map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.name}
                        {r.custom ? ' (custom)' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              {role && !isOwnerRow && (
                <p className="-mt-1 text-xs text-muted">
                  {role.description}
                  {role.settings.viewOnly && <span className="ml-1 font-semibold text-violet-700">View only.</span>}
                </p>
              )}
            </Section>

            {/* ── Rights ── */}
            {!isOwnerRow && role && catalog && (
              <Section id="pf-rights" title="Rights" hint="Come from the role. Change only for this person if needed.">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="neutral">{role.permissions.length} rights from {role.name}</Badge>
                  {add.filter((p) => !role.permissions.includes(p)).map((p) => (
                    <Badge key={p} tone="violet">+ {label(p)}</Badge>
                  ))}
                  {remove.filter((p) => role.permissions.includes(p)).map((p) => (
                    <Badge key={p} tone="danger">− {label(p)}</Badge>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Discount limit" htmlFor="pf-disc">
                    <select id="pf-disc" className={inputCls} value={discount} disabled={!canManage} onChange={(e) => setDiscount(e.target.value)}>
                      <option value="">Role default ({role.settings.discountMax == null ? 'no limit' : `${role.settings.discountMax}%`})</option>
                      {[0, 5, 10, 15, 20, 30, 50].map((n) => (
                        <option key={n} value={String(n)}>
                          Up to {n}%
                        </option>
                      ))}
                      <option value="none">No limit</option>
                    </select>
                  </Field>
                  {attOn && (
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
                      <div>
                        <p className="text-sm font-semibold text-ink">Track attendance</p>
                        <p className="text-xs text-muted">Checks in/out, counted in payroll</p>
                      </div>
                      <Switch
                        checked={tracked}
                        disabled={!canManage}
                        onChange={(v) => {
                          setTracked(v);
                          setTrackedTouched(true);
                        }}
                        label="Track attendance"
                        size="sm"
                      />
                    </div>
                  )}
                </div>
                {canManage && (
                  <button type="button" onClick={() => setShowRights((v) => !v)} className="text-sm font-semibold text-brand-700 hover:underline">
                    {showRights ? 'Hide rights' : 'Change rights for this person'}
                  </button>
                )}
                {showRights && (
                  <div className="flex flex-col gap-4">
                    {groupPerms(catalog.permissions).map(([group, perms]) => (
                      <div key={group}>
                        <div className="mb-1 text-xs font-bold text-muted">{group}</div>
                        <ul className="divide-y divide-line rounded-xl border border-line">
                          {perms.map((p) => {
                            const inRole = role.permissions.includes(p.key);
                            const changed = inRole ? remove.includes(p.key) : add.includes(p.key);
                            return (
                              <li key={p.key} className="flex items-center gap-3 px-3 py-2">
                                <span className="min-w-0 flex-1">
                                  <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                                    {p.label}
                                    {changed && <Badge tone={inRole ? 'danger' : 'violet'}>{inRole ? 'Removed' : 'Extra'}</Badge>}
                                  </span>
                                  <span className="block text-xs text-muted">{p.hint}</span>
                                </span>
                                <Switch
                                  checked={effective.has(p.key)}
                                  disabled={p.key === 'billing.manage' && !inRole}
                                  onChange={() => toggle(p.key, inRole)}
                                  label={p.label}
                                  size="sm"
                                />
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </Section>
            )}

            {/* ── Work hours ── */}
            {showHours && attSettings && (
              <Section id="pf-hours" title="Work hours" hint="Company rules apply unless changed here.">
                <div className="space-y-1.5">
                  <p id="pf-timing" className="text-xs font-semibold text-muted">
                    Timing
                  </p>
                  <div role="radiogroup" aria-labelledby="pf-timing" className="grid grid-cols-3 gap-1 rounded-xl bg-sunken p-1">
                    {(['fixed', 'relaxed', 'flexible'] as TimingMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={timing === m}
                        onClick={() => set({ exemptLate: m === 'flexible', neverLate: m === 'relaxed' })}
                        className={cn('h-10 rounded-lg px-2 text-sm font-semibold', timing === m ? 'bg-surface text-brand-700 shadow-sm' : 'text-muted hover:text-ink')}
                      >
                        {TIMING_LABEL[m]}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-muted">
                    {timing === 'fixed'
                      ? 'Fixed shift with a grace period. Late arrivals are marked.'
                      : timing === 'relaxed'
                        ? 'Fixed shift and overtime, but never marked late.'
                        : 'No fixed shift and never late. Works to a daily hours target.'}
                  </p>
                </div>
                {timing !== 'fixed' && showPay && !payHidden && (
                  <label className="flex items-center gap-3 text-sm text-ink">
                    <Switch
                      checked={hours.cutAbsence}
                      disabled={payReadOnly}
                      onChange={(v) => set({ cutAbsence: v })}
                      label="Cut pay for absent and half days"
                      size="sm"
                    />
                    <span>
                      Cut pay for absent and half days
                      <span className="text-muted">{hours.cutAbsence ? ' (cut at the day rate)' : ' (off: paid in full)'}</span>
                    </span>
                  </label>
                )}
                {hours.exemptLate ? (
                  <Field label="Required hours a day" htmlFor="pf-req" hint="Default 8 hours">
                    <input
                      id="pf-req"
                      type="number"
                      min="0.5"
                      max="24"
                      step="0.5"
                      className={`${inputCls} w-32`}
                      value={hours.requiredMinutes == null ? '' : hours.requiredMinutes / 60}
                      placeholder="8"
                      onChange={(e) => set({ requiredMinutes: e.target.value === '' ? null : Math.round(Number(e.target.value) * 60) || null })}
                    />
                  </Field>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Field label="Shift start" htmlFor="pf-start" hint={`Company ${attSettings.workStartTime}`}>
                      <input id="pf-start" type="time" className={inputCls} value={hours.workStart ?? ''} onChange={(e) => set({ workStart: e.target.value || null })} />
                    </Field>
                    <Field label="Shift end" htmlFor="pf-end" hint={`Company ${attSettings.workEndTime ?? 'start + 8h'}`}>
                      <input id="pf-end" type="time" className={inputCls} value={hours.workEnd ?? ''} onChange={(e) => set({ workEnd: e.target.value || null })} />
                    </Field>
                    <Field label="Grace (min)" htmlFor="pf-grace" hint={`Company ${attSettings.graceMinutes}`}>
                      <input
                        id="pf-grace"
                        type="number"
                        min="0"
                        max="240"
                        className={inputCls}
                        value={hours.graceMinutes ?? ''}
                        onChange={(e) => set({ graceMinutes: e.target.value === '' ? null : Number(e.target.value) })}
                      />
                    </Field>
                  </div>
                )}
                <div className="space-y-1">
                  <p id="pf-off" className="flex items-center gap-2 text-xs font-semibold text-muted">
                    Weekly off {hours.weeklyOff == null && <DefaultChip>Company default</DefaultChip>}
                  </p>
                  <WeekdayPicker id="pf-off" value={hours.weeklyOff ?? attSettings.weeklyOff} onChange={(v) => set({ weeklyOff: v })} />
                  {hours.weeklyOff != null && (
                    <button type="button" className="text-xs text-brand-700 hover:underline" onClick={() => set({ weeklyOff: null })}>
                      Use company default
                    </button>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {!hours.exemptLate && (
                    <Field label="Lock app after shift end" htmlFor="pf-lock" hint="Days off are never locked.">
                      <select
                        id="pf-lock"
                        className={inputCls}
                        value={hours.lockAfterShift == null ? 'default' : hours.lockAfterShift ? 'on' : 'off'}
                        onChange={(e) => set({ lockAfterShift: e.target.value === 'default' ? null : e.target.value === 'on' })}
                      >
                        <option value="default">Default: {roleLock}</option>
                        <option value="on">Lock after shift end</option>
                        <option value="off">Don&apos;t lock</option>
                      </select>
                    </Field>
                  )}
                  <Field label="Auto-checkout" htmlFor="pf-auto" hint="Closes a day they forgot to check out of.">
                    <select
                      id="pf-auto"
                      className={inputCls}
                      value={hours.autoCheckout == null ? 'default' : hours.autoCheckout ? 'on' : 'off'}
                      onChange={(e) => set({ autoCheckout: e.target.value === 'default' ? null : e.target.value === 'on' })}
                    >
                      <option value="default">Company default ({attSettings.autoCheckout.mode === 'off' ? 'off' : 'on'})</option>
                      <option value="on">On for this person</option>
                      <option value="off">Off for this person</option>
                    </select>
                  </Field>
                </div>
                <label className="flex items-center gap-3">
                  <Switch checked={hours.requireOfficeIp} onChange={(v) => set({ requireOfficeIp: v })} label="Office network only" size="sm" />
                  <span className="text-sm text-ink">
                    Check in only from office WiFi
                    <span className="text-muted">
                      {attSettings.officeNetworks.length ? ` (${attSettings.officeNetworks.map((n) => n.label).join(', ')})` : ' (add networks in Attendance settings first)'}
                    </span>
                  </span>
                </label>
                <label className="flex items-center gap-3">
                  <Switch checked={hours.requireLocation} onChange={(v) => set({ requireLocation: v })} label="Must be at office location" size="sm" />
                  <span className="text-sm text-ink">
                    Check in only at the office (GPS)
                    <span className="text-muted">
                      {(attSettings.officeSites ?? []).length
                        ? ` (${(attSettings.officeSites ?? []).map((x) => `${x.label} ${x.radiusM} m`).join(', ')}${hours.requireOfficeIp ? '; office WiFi also counts' : ''})`
                        : ' (add office locations in Attendance settings first)'}
                    </span>
                  </span>
                </label>
                {hours.requireLocation && (attSettings.officeSites ?? []).length > 1 && (
                  <fieldset className="ml-12 space-y-1.5">
                    <legend className="text-xs font-semibold text-muted">Allowed locations</legend>
                    <label className="flex items-center gap-2 text-sm text-ink">
                      <input type="radio" name="pf-sites" checked={hours.siteIds.length === 0} onChange={() => set({ siteIds: [] })} />
                      All locations
                    </label>
                    <label className="flex items-center gap-2 text-sm text-ink">
                      <input
                        type="radio"
                        name="pf-sites"
                        checked={hours.siteIds.length > 0}
                        onChange={() => {
                          const first = (attSettings.officeSites ?? []).find((x) => x.id)?.id;
                          if (first) set({ siteIds: [first] });
                        }}
                      />
                      Only these
                    </label>
                    {hours.siteIds.length > 0 && (
                      <div className="ml-6 flex flex-wrap gap-x-4 gap-y-1">
                        {(attSettings.officeSites ?? [])
                          .filter((x) => x.id)
                          .map((x) => (
                            <label key={x.id} className="flex items-center gap-1.5 text-sm text-ink">
                              <input
                                type="checkbox"
                                checked={hours.siteIds.includes(x.id!)}
                                onChange={(e) => {
                                  const next = e.target.checked ? [...hours.siteIds, x.id!] : hours.siteIds.filter((id) => id !== x.id);
                                  set({ siteIds: next });
                                }}
                              />
                              {x.label} <span className="text-xs text-muted">({x.radiusM} m)</span>
                            </label>
                          ))}
                      </div>
                    )}
                  </fieldset>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Field label="Joined on" htmlFor="pf-join" hint="First month is prorated">
                    <input id="pf-join" type="date" className={inputCls} value={hours.joinedOn ?? ''} onChange={(e) => set({ joinedOn: e.target.value || null })} />
                  </Field>
                  <Field label="Left on" htmlFor="pf-left" hint="Last month is prorated">
                    <input id="pf-left" type="date" className={inputCls} value={hours.leftOn ?? ''} onChange={(e) => set({ leftOn: e.target.value || null })} />
                  </Field>
                  <Field label="Paid leave / year" htmlFor="pf-leave" hint={`Company ${attSettings.annualPaidLeave || 'not tracked'}`}>
                    <input
                      id="pf-leave"
                      type="number"
                      min="0"
                      className={inputCls}
                      value={hours.annualPaidLeave ?? ''}
                      onChange={(e) => set({ annualPaidLeave: e.target.value === '' ? null : Number(e.target.value) })}
                    />
                  </Field>
                </div>
              </Section>
            )}

            {/* ── Pay ── */}
            {showPay && (
              <Section id="pf-pay" title="Pay" hint="Optional. Leave blank if payroll isn’t used for them.">
                {payReadOnly && (
                  <p className="text-xs text-amber-700">
                    {isSelf ? 'Only the owner can change your own pay.' : "Only the owner manages an admin's pay."}
                  </p>
                )}
                {!payHidden && (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field label={`Monthly salary (${cur})`} htmlFor="pf-salary">
                        <input
                          id="pf-salary"
                          type="number"
                          min="0"
                          disabled={payReadOnly}
                          className={inputCls}
                          value={hours.salaryAmount ?? ''}
                          onChange={(e) => set({ salaryAmount: e.target.value === '' ? null : Number(e.target.value) })}
                        />
                      </Field>
                      <Field label={`Overtime rate (${cur}/hour)`} htmlFor="pf-ot" hint="Blank = company overtime policy">
                        <input
                          id="pf-ot"
                          type="number"
                          min="0"
                          disabled={payReadOnly}
                          className={inputCls}
                          value={hours.overtimeRate ?? ''}
                          onChange={(e) => set({ overtimeRate: e.target.value === '' ? null : Number(e.target.value) })}
                        />
                      </Field>
                    </div>
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-muted">Monthly allowances</p>
                      {hours.allowances.map((a, i) => (
                        <div key={i} className="flex gap-2">
                          <input aria-label="Allowance name" className={inputCls} value={a.label} disabled={payReadOnly} placeholder="Fuel" onChange={(e) => setAllow(i, { label: e.target.value })} />
                          <input
                            aria-label="Allowance amount"
                            type="number"
                            min="0"
                            className={`${inputCls} w-32`}
                            value={a.amount}
                            disabled={payReadOnly}
                            onChange={(e) => setAllow(i, { amount: Math.max(0, Number(e.target.value)) })}
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Remove ${a.label || 'allowance'}`}
                            disabled={payReadOnly}
                            onClick={() => set({ allowances: hours.allowances.filter((_, j) => j !== i) })}
                          >
                            <Trash2 size={14} />
                          </Button>
                        </div>
                      ))}
                      {!payReadOnly && hours.allowances.length < 20 && (
                        <Button variant="secondary" size="sm" onClick={() => set({ allowances: [...hours.allowances, { label: '', amount: 0 }] })}>
                          <Plus size={14} /> Add allowance
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </Section>
            )}

            {/* ── Account (edit only) ── */}
            {showAccount && member && (
              <Section id="pf-account" title="Account">
                <Field label="Move their open chats to" htmlFor="pf-move" hint="Used by Reassign, Suspend and Delete below.">
                  <select id="pf-move" className={inputCls} value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                    <option value="">Return to the pool (unassigned)</option>
                    {candidates.map((t) => (
                      <option key={t.id} value={String(t.id)}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setConfirm('reassign')}>
                    Reassign chats
                  </Button>
                  {member.status === 'suspended' ? (
                    <Button variant="secondary" size="sm" loading={busy} onClick={reactivate}>
                      Reactivate
                    </Button>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={() => setConfirm('suspend')}>
                      Suspend
                    </Button>
                  )}
                  <Button variant="danger" size="sm" onClick={() => setConfirm('delete')}>
                    Delete permanently
                  </Button>
                </div>
                <div>
                  <h4 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                    <History className="h-4 w-4" /> Access history
                  </h4>
                  {!history ? (
                    <p className="text-xs text-muted">Loading…</p>
                  ) : history.length === 0 ? (
                    <p className="text-xs text-muted">No changes yet.</p>
                  ) : (
                    <ul className="mt-1 divide-y divide-line text-sm">
                      {history.map((h) => (
                        <li key={h.id} className="flex justify-between gap-3 py-2">
                          <span>
                            {h.by ?? 'Someone'}: {h.from !== h.to ? <>role {h.from} → <b>{h.to}</b></> : 'rights changed'}
                            {h.added?.length ? <span className="text-brand-700"> · +{h.added.map(label).join(', ')}</span> : null}
                            {h.removed?.length ? <span className="text-red-700"> · −{h.removed.map(label).join(', ')}</span> : null}
                          </span>
                          <span className="shrink-0 text-xs text-muted">{fmtDateTime(h.at)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Section>
            )}
          </>
        )}
      </SideSheet>
      <ConfirmDialog
        open={!!confirm}
        title={confirm === 'delete' ? 'Delete permanently?' : confirm === 'suspend' ? 'Suspend member?' : 'Reassign chats?'}
        message={
          confirm === 'delete'
            ? `${member?.name} is removed for good. Their messages and history stay, no longer attributed to them. Their open chats go to ${target ? candidates.find((c) => c.id === target)?.name : 'the pool'}.`
            : confirm === 'suspend'
              ? `${member?.name} loses access now until reactivated. Their open chats go to ${target ? candidates.find((c) => c.id === target)?.name : 'the pool'}.`
              : `Move every chat assigned to ${member?.name} to ${target ? candidates.find((c) => c.id === target)?.name : 'the pool'}.`
        }
        confirmLabel={confirm === 'delete' ? 'Delete permanently' : confirm === 'suspend' ? 'Suspend' : 'Reassign'}
        danger={confirm !== 'reassign'}
        busy={busy}
        onConfirm={runAccount}
        onCancel={() => setConfirm(null)}
      />
    </>
  );
}
