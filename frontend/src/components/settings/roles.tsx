'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Eye, History, Plus, ShieldCheck, Sparkles, Trash2, UserCog, X } from 'lucide-react';
import { useToast } from '@/components/toast';
import { useAuth } from '@/context/auth-context';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { SideSheet } from '@/components/ui/side-sheet';
import { ConfirmDialog } from '@/components/ui/modal';
import { SettingsCard, SettingsPage, SettingsSkeleton, inputCls } from './shared';
import { fmtDateTime } from '@/lib/utils';
import {
  type Access,
  type AccessCatalog,
  type AccessHistoryRow,
  type AccessMember,
  type AccessSuggestion,
  type PermDef,
  type RoleTemplate,
  createCustomRole,
  deleteCustomRole,
  getAccessCatalog,
  getAccessHistory,
  getAccessMembers,
  getAccessSuggestions,
  setMemberAccess,
  updateCustomRole,
} from '@/lib/access';
import { ApiError } from '@/lib/api';

type Tab = 'people' | 'suggestions' | 'roles' | 'seeas';

const errMsg = (e: unknown) => (e instanceof ApiError ? e.userMessage : 'Something went wrong');

function groupPerms(perms: PermDef[]) {
  const m = new Map<string, PermDef[]>();
  for (const p of perms) m.set(p.group, [...(m.get(p.group) ?? []), p]);
  return Array.from(m.entries());
}

/** Settings → Roles & access (owner/admin). */
export function RolesSection() {
  const toast = useToast();
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('people');
  const [catalog, setCatalog] = useState<AccessCatalog | null>(null);
  const [members, setMembers] = useState<AccessMember[] | null>(null);
  const [open, setOpen] = useState<AccessMember | null>(null);

  const load = useCallback(async () => {
    try {
      const [c, m] = await Promise.all([getAccessCatalog(), getAccessMembers()]);
      setCatalog(c);
      setMembers(m);
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, [toast]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!catalog || !members) return <SettingsSkeleton cards={3} />;
  const active = members.filter((m) => m.status !== 'suspended');

  return (
    <SettingsPage
      title="Roles & access"
      description="Give each person exactly what their work needs: a role, plus extra or removed rights for one person. The server enforces every right."
    >
      <div className="flex flex-wrap gap-1.5" role="tablist">
        {(
          [
            ['people', `People (${active.length})`],
            ['suggestions', 'Suggestions'],
            ['roles', `Roles (${catalog.templates.length + catalog.customRoles.length})`],
            ['seeas', 'See the app as…'],
          ] as [Tab, string][]
        ).map(([k, l]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`min-h-[36px] rounded-full border px-3.5 text-sm font-semibold ${
              tab === k ? 'border-ink bg-ink text-surface' : 'border-line bg-surface text-ink hover:bg-sunken'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === 'people' && <PeopleTab members={active} meId={user?.id ?? 0} onOpen={setOpen} />}
      {tab === 'suggestions' && <SuggestionsTab onApplied={load} />}
      {tab === 'roles' && <RolesTab catalog={catalog} onChanged={load} />}
      {tab === 'seeas' && <SeeAsTab members={active} catalog={catalog} />}

      {open && (
        <MemberAccessSheet
          member={open}
          catalog={catalog}
          actorRole={user?.role ?? ''}
          onClose={() => setOpen(null)}
          onSaved={async () => {
            await load();
            setOpen(null);
          }}
        />
      )}
    </SettingsPage>
  );
}

// ─────────────────────────────────────────────────────────────── People
function PeopleTab({ members, meId, onOpen }: { members: AccessMember[]; meId: number; onOpen: (m: AccessMember) => void }) {
  const [q, setQ] = useState('');
  const rows = members.filter((m) => !q || `${m.name} ${m.email} ${m.access.templateName}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <SettingsCard flush>
      <div className="border-b border-line p-3">
        <input className={inputCls} placeholder="Search people or roles" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
      </div>
      <ul className="divide-y divide-line">
        {rows.map((m) => {
          const owner = m.role === 'owner';
          const self = m.id === meId;
          return (
            <li key={m.id}>
              <button
                type="button"
                disabled={owner || self}
                onClick={() => onOpen(m)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-sunken disabled:cursor-default disabled:hover:bg-transparent"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                  {m.name.slice(0, 2).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-ink">
                    {m.name} {self && <span className="font-normal text-muted">(you)</span>}
                  </span>
                  <span className="block truncate text-xs text-muted">{m.email}</span>
                </span>
                <span className="flex flex-wrap justify-end gap-1">
                  <Badge tone={owner ? 'brand' : m.access.settings.viewOnly ? 'violet' : 'neutral'}>{m.access.templateName}</Badge>
                  {m.access.added.length > 0 && <Badge tone="violet">+{m.access.added.length} extra</Badge>}
                  {m.access.removed.length > 0 && <Badge tone="danger">−{m.access.removed.length}</Badge>}
                  {m.attendance_tracked === false && <Badge tone="neutral">Not tracked</Badge>}
                  {m.access.settings.require2fa && !m.twoFactor && <Badge tone="warn">Two-step code off</Badge>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </SettingsCard>
  );
}

// ─────────────────────────────────────────────────────────────── Person sheet
function MemberAccessSheet({
  member,
  catalog,
  actorRole,
  onClose,
  onSaved,
}: {
  member: AccessMember;
  catalog: AccessCatalog;
  actorRole: string;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const toast = useToast();
  const roles = useMemo(
    () => [...catalog.templates.filter((t) => t.key !== 'owner'), ...catalog.customRoles],
    [catalog],
  );
  const assignable = roles.filter((r) => {
    if (actorRole === 'owner') return true;
    if (actorRole === 'admin') return r.baseRole !== 'admin';
    return !['admin', 'hr_manager'].includes(r.baseRole);
  });
  const currentKey = member.custom_role_id ? `custom:${member.custom_role_id}` : member.access.templateKey;
  const [roleKey, setRoleKey] = useState(currentKey);
  const [add, setAdd] = useState<string[]>(member.overrides.add ?? []);
  const [remove, setRemove] = useState<string[]>(member.overrides.remove ?? []);
  const [tracked, setTracked] = useState(member.attendance_tracked !== false);
  const [discount, setDiscount] = useState<string>(
    member.overrides.settings?.discountMax === undefined ? '' : member.overrides.settings.discountMax === null ? 'none' : String(member.overrides.settings.discountMax),
  );
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<AccessHistoryRow[] | null>(null);

  useEffect(() => {
    getAccessHistory(member.id).then(setHistory).catch(() => setHistory([]));
  }, [member.id]);

  const role = roles.find((r) => r.key === roleKey) ?? roles[0];
  const roleChanged = roleKey !== currentKey;
  const baseChanged = role.baseRole !== member.role;
  const effective = new Set(role.permissions);
  add.forEach((p) => effective.add(p));
  remove.forEach((p) => effective.delete(p));
  const label = (k: string) => catalog.permissions.find((p) => p.key === k)?.label ?? k;

  const toggle = (perm: string, inRole: boolean) => {
    if (inRole) setRemove((r) => (r.includes(perm) ? r.filter((x) => x !== perm) : [...r, perm]));
    else setAdd((a) => (a.includes(perm) ? a.filter((x) => x !== perm) : [...a, perm]));
  };

  const save = async () => {
    setSaving(true);
    try {
      const r = await setMemberAccess(member.id, {
        template: roleChanged ? roleKey : undefined,
        add: add.filter((p) => !role.permissions.includes(p) && p !== 'billing.manage'),
        remove: remove.filter((p) => role.permissions.includes(p)),
        settings: {
          tracked,
          discountMax: discount === '' ? undefined : discount === 'none' ? null : Math.max(0, Math.min(100, Number(discount) || 0)),
        },
      });
      toast.success(r.roleChanged ? `${member.name} moved to ${role.name} — they’ll sign in again` : 'Access saved');
      await onSaved();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SideSheet
      open
      onClose={onClose}
      width="lg"
      icon={<UserCog className="h-5 w-5" />}
      title={member.name}
      subtitle={`${member.email}${member.last_seen_at ? ` · last seen ${fmtDateTime(member.last_seen_at)}` : ''}`}
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted">{baseChanged ? 'Changing to this role signs them out once.' : 'Takes effect on their next click.'}</span>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={save} loading={saving}>
              Save access
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <section>
          <label htmlFor="role-pick" className="text-xs font-bold text-muted">
            Role
          </label>
          <select id="role-pick" className={`${inputCls} mt-1`} value={roleKey} onChange={(e) => setRoleKey(e.target.value)}>
            {assignable.map((r) => (
              <option key={r.key} value={r.key}>
                {r.name}
                {r.custom ? ' (custom)' : ''}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-muted">{role.description}</p>
          {role.settings.viewOnly && (
            <p className="mt-2 rounded-lg bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-800">View only: sees what the rights below allow, changes nothing.</p>
          )}
        </section>

        <section>
          <h3 className="text-sm font-extrabold text-ink">Rights</h3>
          <p className="text-xs text-muted">Ticked = they can. Changing a tick here applies to {member.name} only.</p>
          <div className="mt-2 flex flex-col gap-4">
            {groupPerms(catalog.permissions).map(([group, perms]) => (
              <div key={group}>
                <div className="mb-1 text-xs font-bold uppercase tracking-wide text-muted">{group}</div>
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {perms.map((p) => {
                    const inRole = role.permissions.includes(p.key);
                    const on = effective.has(p.key);
                    const locked = p.key === 'billing.manage' && !inRole;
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
                        <Switch checked={on} disabled={locked} onChange={() => toggle(p.key, inRole)} label={p.label} size="sm" />
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-line p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-ink">Attendance</div>
                <div className="text-xs text-muted">Checks in/out, counted in payroll</div>
              </div>
              <Switch checked={tracked} onChange={setTracked} label="Track attendance" size="sm" />
            </div>
          </div>
          <div className="rounded-xl border border-line p-3">
            <label htmlFor="disc" className="text-sm font-semibold text-ink">
              Discount limit
            </label>
            <select id="disc" className={`${inputCls} mt-1`} value={discount} onChange={(e) => setDiscount(e.target.value)}>
              <option value="">Role default ({role.settings.discountMax == null ? 'no limit' : `${role.settings.discountMax}%`})</option>
              {[0, 5, 10, 15, 20, 30, 50].map((n) => (
                <option key={n} value={String(n)}>
                  Up to {n}%
                </option>
              ))}
              <option value="none">No limit</option>
            </select>
          </div>
        </section>

        <section>
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
            <History className="h-4 w-4" /> Access history
          </h3>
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
        </section>
      </div>
    </SideSheet>
  );
}

// ─────────────────────────────────────────────────────────────── Suggestions
const RISK: Record<AccessSuggestion['risk'], [string, BadgeTone]> = {
  high: ['High risk', 'danger'],
  fit: ['Better fit', 'info'],
  add: ['Add rights', 'violet'],
  workflow: ['Workflow', 'warn'],
};

function SuggestionsTab({ onApplied }: { onApplied: () => void | Promise<void> }) {
  const toast = useToast();
  const [data, setData] = useState<{ days: number; items: AccessSuggestion[] } | null>(null);
  const [done, setDone] = useState<Record<number, 'ok' | 'skip'>>({});
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    getAccessSuggestions().then(setData).catch((e) => toast.error(errMsg(e)));
  }, [toast]);

  const actionable = (s: AccessSuggestion) => !!s.template || s.add.length > 0;
  const approve = async (s: AccessSuggestion) => {
    setBusy(s.userId);
    try {
      await setMemberAccess(s.userId, { template: s.template ?? undefined, ...(s.add.length ? { add: s.add } : {}) });
      setDone((d) => ({ ...d, [s.userId]: 'ok' }));
      await onApplied();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  if (!data) return <SettingsSkeleton cards={2} />;
  if (!data.items.length)
    return (
      <SettingsCard>
        <p className="flex items-center gap-2 text-sm text-ink">
          <ShieldCheck className="h-5 w-5 text-brand-600" /> Everyone’s access matches their work in the last {data.days} days.
        </p>
      </SettingsCard>
    );
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        Built from what each person actually did in the last {data.days} days. Nothing changes until you approve it.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        {data.items.map((s) => {
          const st = done[s.userId];
          const [riskLabel, tone] = RISK[s.risk];
          return (
            <div key={s.userId} className={`flex flex-col gap-3 rounded-2xl border bg-surface p-4 ${st === 'ok' ? 'border-brand-300' : 'border-line'}`}>
              <div className="flex items-start gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-extrabold text-ink">{s.name}</span>
                  <span className="block text-xs text-muted">{s.why}</span>
                </span>
                <Badge tone={tone}>{riskLabel}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge tone="neutral">{s.from}</Badge>
                <ArrowRight className="h-4 w-4 text-muted" aria-hidden />
                <Badge tone="info">{s.to}</Badge>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {s.stats.map((x, i) => (
                  <div key={i} className="rounded-lg bg-sunken px-2 py-1.5">
                    <div className="text-sm font-extrabold tabular-nums text-ink">{x.v}</div>
                    <div className="text-xs text-muted">{x.l}</div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-ink">{s.effect}</p>
              {st ? (
                <p className={`text-xs font-bold ${st === 'ok' ? 'text-brand-700' : 'text-muted'}`}>
                  {st === 'ok' ? 'Approved · logged in access history' : 'Kept as is'}
                </p>
              ) : actionable(s) ? (
                <div className="flex gap-2">
                  <Button size="sm" loading={busy === s.userId} onClick={() => approve(s)}>
                    <Check className="h-4 w-4" /> Approve
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setDone((d) => ({ ...d, [s.userId]: 'skip' }))}>
                    Keep as is
                  </Button>
                </div>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => setDone((d) => ({ ...d, [s.userId]: 'skip' }))}>
                  Got it
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────── Roles
function RolesTab({ catalog, onChanged }: { catalog: AccessCatalog; onChanged: () => void | Promise<void> }) {
  const toast = useToast();
  const all = [...catalog.templates, ...catalog.customRoles];
  const [sel, setSel] = useState(all[0]?.key ?? 'owner');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [perms, setPerms] = useState<string[] | null>(null);
  const [del, setDel] = useState(false);
  const role = all.find((r) => r.key === sel) ?? all[0];
  const editable = role.custom;
  const current = perms ?? role.permissions;

  useEffect(() => setPerms(null), [sel]);

  const create = async () => {
    try {
      const r = await createCustomRole({ name, baseTemplate: role.custom ? role.baseTemplate ?? 'sales_agent' : role.key, permissions: role.permissions });
      toast.success('Role created');
      setCreating(false);
      setName('');
      await onChanged();
      setSel(`custom:${r.id}`);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const savePerms = async () => {
    if (!role.id || !perms) return;
    try {
      await updateCustomRole(role.id, { permissions: perms });
      toast.success('Role saved');
      setPerms(null);
      await onChanged();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <SettingsCard flush>
        <ul className="divide-y divide-line">
          {all.map((r) => (
            <li key={r.key}>
              <button
                type="button"
                onClick={() => setSel(r.key)}
                aria-current={r.key === sel ? 'true' : undefined}
                className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-sm ${r.key === sel ? 'bg-brand-50 font-bold text-brand-800' : 'text-ink hover:bg-sunken'}`}
              >
                <span className="truncate">
                  {r.name} {r.custom && <span className="text-xs font-normal text-muted">custom</span>}
                </span>
                <span className="text-xs tabular-nums text-muted">{r.people}</span>
              </button>
            </li>
          ))}
        </ul>
      </SettingsCard>

      <SettingsCard
        title={role.name}
        description={role.description}
        action={
          <div className="flex gap-2">
            {role.key !== 'owner' && (
              <Button size="sm" variant="secondary" onClick={() => setCreating(true)}>
                <Plus className="h-4 w-4" /> Copy as new role
              </Button>
            )}
            {editable && (
              <Button size="sm" variant="danger" onClick={() => setDel(true)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        }
      >
        <div className="mb-3 flex flex-wrap gap-1.5">
          <Badge tone="neutral">Acts as {role.baseRole}</Badge>
          {role.settings.viewOnly && <Badge tone="violet">View only</Badge>}
          <Badge tone="neutral">Board: {role.settings.board === 'none' ? 'not ranked' : role.settings.board}</Badge>
          <Badge tone="neutral">Discount {role.settings.discountMax == null ? 'no limit' : `≤ ${role.settings.discountMax}%`}</Badge>
          {role.settings.require2fa && <Badge tone="info">Two-step code</Badge>}
          <Badge tone="neutral">Opens on {role.settings.home}</Badge>
        </div>
        {creating && (
          <div className="mb-4 flex flex-wrap items-end gap-2 rounded-xl border border-line bg-sunken p-3">
            <label className="flex-1 text-xs font-bold text-muted">
              New role name (starts as a copy of {role.name})
              <input className={`${inputCls} mt-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Night shift agent" />
            </label>
            <Button size="sm" onClick={create} disabled={name.trim().length < 2}>
              Create
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setCreating(false)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}
        <div className="flex flex-col gap-4">
          {groupPerms(catalog.permissions).map(([group, ps]) => (
            <div key={group}>
              <div className="mb-1 text-xs font-bold uppercase tracking-wide text-muted">{group}</div>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {ps.map((p) => {
                  const on = current.includes(p.key);
                  return (
                    <li key={p.key} className="flex items-center gap-3 px-3 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-ink">{p.label}</span>
                        <span className="block text-xs text-muted">{p.hint}</span>
                      </span>
                      {editable ? (
                        <Switch
                          checked={on}
                          disabled={p.key === 'billing.manage'}
                          onChange={() => setPerms(on ? current.filter((x) => x !== p.key) : [...current, p.key])}
                          label={p.label}
                          size="sm"
                        />
                      ) : on ? (
                        <Check className="h-4 w-4 text-brand-600" aria-label="Included" />
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        {editable && perms && (
          <div className="sticky bottom-0 mt-4 flex justify-end gap-2 border-t border-line bg-surface pt-3">
            <Button variant="secondary" onClick={() => setPerms(null)}>
              Discard
            </Button>
            <Button onClick={savePerms}>Save role</Button>
          </div>
        )}
        {!editable && role.key !== 'owner' && (
          <p className="mt-3 text-xs text-muted">Built-in roles can’t be edited. Copy one to make your own, or add/remove rights for one person in People.</p>
        )}
      </SettingsCard>

      <ConfirmDialog
        open={del}
        title={`Delete “${role.name}”?`}
        message="People must be moved to another role first."
        confirmLabel="Delete role"
        danger
        onCancel={() => setDel(false)}
        onConfirm={async () => {
          setDel(false);
          if (!role.id) return;
          try {
            await deleteCustomRole(role.id);
            toast.success('Role deleted');
            setSel('admin');
            await onChanged();
          } catch (e) {
            toast.error(errMsg(e));
          }
        }}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────── See as
const ACTIONS: [string, string][] = [
  ['Create order', 'orders.create'],
  ['Confirm / call / fix address', 'orders.confirm'],
  ['Book courier', 'orders.book'],
  ['Loadsheet', 'orders.dispatch'],
  ['Receive return', 'orders.returns'],
  ['Pack', 'orders.pack'],
  ['Mark paid', 'orders.mark_paid'],
  ['Send broadcast', 'broadcasts.send'],
  ['Export contacts', 'contacts.manage'],
];
const NAV: [string, string[]][] = [
  ['Dashboard', []],
  ['Inbox', ['chats.pool', 'chats.all']],
  ['Orders', ['orders.create', 'orders.confirm', 'orders.book', 'orders.dispatch', 'money.view']],
  ['Pack station', ['orders.pack']],
  ['Inventory', ['stock.manage']],
  ['Growth', ['growth.view']],
  ['Analytics', ['money.view']],
  ['Profit & loss', ['pnl.view']],
  ['Finance', ['finance.statements']],
  ['Performance', ['performance.view']],
  ['Settings', ['settings.manage']],
];

function SeeAsTab({ members, catalog }: { members: AccessMember[]; catalog: AccessCatalog }) {
  const [id, setId] = useState(members.find((m) => m.role !== 'owner')?.id ?? members[0]?.id);
  const m = members.find((x) => x.id === id) ?? members[0];
  if (!m) return null;
  const a: Access = m.access;
  const has = (p: string[]) => !p.length || p.some((x) => a.permissions.includes(x));
  const chats = a.permissions.includes('chats.all') ? 'All chats' : a.permissions.includes('chats.pool') ? 'Shared pool + assigned' : 'Only from an order';
  const money = a.permissions.includes('money.view') ? 'Can see' : 'Own sales only';
  const perf = a.permissions.includes('performance.team') ? 'Whole team' : a.permissions.includes('performance.view') ? `Own + ${a.settings.board === 'ops' ? 'warehouse' : 'sales'} board` : 'None';
  void catalog;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-1.5">
        {members.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setId(x.id)}
            className={`min-h-[36px] rounded-full border px-3 text-sm font-semibold ${x.id === m.id ? 'border-ink bg-ink text-surface' : 'border-line bg-surface text-ink'}`}
          >
            {x.name} · {x.access.templateName}
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
        <div className="rounded-2xl bg-navy p-3">
          <div className="px-3 pb-2 pt-1 text-sm font-extrabold text-white">Menu</div>
          {NAV.filter(([, p]) => has(p)).map(([l]) => (
            <div key={l} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-200">
              <span className="h-2 w-2 rounded-full bg-accent" />
              {l}
            </div>
          ))}
          <div className="mt-2 border-t border-navy-line px-3 pt-2 text-xs text-slate-300">
            <div className="font-bold text-white">{m.name}</div>
            {a.templateName}
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <SettingsCard>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-muted">Opens on login</div>
                <div className="text-lg font-extrabold text-ink">{a.settings.home}</div>
              </div>
              {a.settings.viewOnly && (
                <Badge tone="violet">
                  <Eye className="h-3.5 w-3.5" /> View only — every action button is refused
                </Badge>
              )}
            </div>
          </SettingsCard>
          <SettingsCard title="On an order">
            <div className="flex flex-wrap gap-2">
              {ACTIONS.map(([l, p]) => {
                const ok = !a.settings.viewOnly && a.permissions.includes(p);
                return (
                  <span
                    key={l}
                    className={`rounded-lg border px-3 py-2 text-xs font-bold ${ok ? 'border-ink bg-ink text-surface' : 'border-line bg-sunken text-muted line-through'}`}
                  >
                    {l}
                  </span>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-muted">Crossed-out actions are refused by the server for this person.</p>
          </SettingsCard>
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                ['Chats', chats],
                ['Company money', money],
                ['Performance', perf],
              ] as [string, string][]
            ).map(([l, v]) => (
              <SettingsCard key={l}>
                <div className="text-xs font-bold text-muted">{l}</div>
                <div className="mt-1 text-sm font-extrabold text-ink">{v}</div>
              </SettingsCard>
            ))}
          </div>
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Sparkles className="h-3.5 w-3.5" /> Preview only — nothing is opened as this person.
          </p>
        </div>
      </div>
    </div>
  );
}
