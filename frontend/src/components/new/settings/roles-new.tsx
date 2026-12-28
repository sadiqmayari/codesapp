'use client';

/**
 * Roles & access in the new design: views only. State, requests and the
 * delete dialog stay in components/settings/roles.tsx, which passes them in.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Copy, Minus, Search, Trash2, X } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import type { AccessMember, AccessSuggestion, PermDef, RoleTemplate } from '@/lib/access';

function groupPerms(perms: PermDef[]): Array<[string, PermDef[]]> {
  const m = new Map<string, PermDef[]>();
  for (const p of perms) m.set(p.group, [...(m.get(p.group) ?? []), p]);
  return Array.from(m.entries());
}

/* ------------------------------------------------------------------ roles */

export interface RolesTabView {
  roles: RoleTemplate[];
  permissions: PermDef[];
  role: RoleTemplate;
  sel: string;
  setSel: (key: string) => void;
  /** Rights shown now (edited copy for a custom role). */
  current: string[];
  editable: boolean;
  dirty: boolean;
  onTogglePerm: (key: string, on: boolean) => void;
  onDiscard: () => void;
  onSave: () => void;
  creating: boolean;
  setCreating: (v: boolean) => void;
  name: string;
  setName: (v: string) => void;
  onCreate: () => void;
  onDelete: () => void;
}

export function RolesTabNew(v: RolesTabView) {
  // Phones: the list first; a tap opens the role full-screen with Back.
  const [open, setOpen] = useState(false);
  // A link with ?role= lands on that role, not on the list.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('role')) setOpen(true);
  }, []);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open && window.innerWidth < 1024) top.current?.scrollIntoView({ block: 'start' });
  }, [open, v.sel]);
  const { role } = v;
  const s = role.settings;
  const facts: Array<[string, string]> = [
    ['Acts as', role.baseRole],
    ['Leaderboard', s.board === 'none' ? 'Not ranked' : s.board === 'ops' ? 'Warehouse board' : 'Sales board'],
    ['Discount limit', s.discountMax == null ? 'No limit' : `Up to ${s.discountMax}%`],
    ['Two-step code', s.require2fa ? 'Asked for' : 'Not asked for'],
    ['Opens on', s.home],
  ];
  if (s.viewOnly) facts.unshift(['Can change things', 'No, view only']);
  const onCount = v.current.length;

  return (
    <div className="nks-roles" data-open={open ? '1' : '0'} ref={top}>
      <ul className="nks-role-list" aria-label="Roles">
        {v.roles.map((r) => (
          <li key={r.key}>
            <button
              type="button"
              className="nks-role-item"
              aria-current={r.key === v.sel ? 'true' : undefined}
              onClick={() => {
                v.setSel(r.key);
                setOpen(true);
              }}
            >
              <span className="nks-role-item-t">
                <strong>{r.name}</strong>
                <small>
                  {r.custom ? 'Your own role · ' : ''}
                  {r.people === 0 ? 'Nobody' : r.people === 1 ? '1 person' : `${r.people} people`}
                </small>
              </span>
              <ChevronRight size={18} aria-hidden />
            </button>
          </li>
        ))}
      </ul>

      <section className="nks-role" aria-label={role.name}>
        <button type="button" className="nks-role-back" onClick={() => setOpen(false)}>
          <ChevronLeft size={20} aria-hidden /> Roles
        </button>
        <header className="nks-role-h">
          <h2>{role.name}</h2>
          {role.description && <p>{role.description}</p>}
        </header>

        <dl className="nks-facts">
          {facts.map(([k, val]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{val}</dd>
            </div>
          ))}
        </dl>

        {(role.key !== 'owner' || v.editable) && (
          <div className="nks-role-acts">
            {role.key !== 'owner' && !v.creating && (
              <button type="button" className="nks-btn2" onClick={() => v.setCreating(true)}>
                <Copy size={16} aria-hidden /> Copy to make my own
              </button>
            )}
            {v.editable && (
              <button type="button" className="nks-btn2" data-danger="" onClick={v.onDelete}>
                <Trash2 size={16} aria-hidden /> Delete role
              </button>
            )}
          </div>
        )}

        {v.creating && (
          <div className="nks-newrole">
            <label>
              <span>Name of the new role (starts as a copy of {role.name})</span>
              <input
                className="nks-inp"
                value={v.name}
                onChange={(e) => v.setName(e.target.value)}
                placeholder="Night shift agent"
              />
            </label>
            <div>
              <button type="button" className="nks-btn2" onClick={() => v.setCreating(false)}>
                <X size={16} aria-hidden /> Cancel
              </button>
              <button type="button" className="nks-btn-go" disabled={v.name.trim().length < 2} onClick={v.onCreate}>
                Create role
              </button>
            </div>
          </div>
        )}

        <p className="nks-role-count">
          {onCount} of {v.permissions.length} rights
          {v.editable ? '. Switch each one on or off.' : ''}
        </p>
        {groupPerms(v.permissions).map(([group, ps]) => (
          <div key={group} className="nks-rights">
            <h3>{group}</h3>
            <ul>
              {ps.map((p) => {
                const on = v.current.includes(p.key);
                return (
                  <li key={p.key} data-on={on ? '1' : '0'}>
                    <span className="nks-right-t">
                      <strong>{p.label}</strong>
                      {p.hint && <small>{p.hint}</small>}
                    </span>
                    {v.editable ? (
                      <Switch
                        checked={on}
                        disabled={p.key === 'billing.manage'}
                        onChange={() => v.onTogglePerm(p.key, on)}
                        label={p.label}
                      />
                    ) : (
                      <span className="nks-yn" data-on={on ? '1' : '0'}>
                        {on ? <Check size={16} aria-hidden /> : <Minus size={16} aria-hidden />}
                        {on ? 'Yes' : 'No'}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        {!v.editable && role.key !== 'owner' && (
          <p className="nks-hint">
            Built-in roles stay as they are. Copy one to make your own, or change one person&apos;s rights on Team.
          </p>
        )}

        {v.editable && v.dirty && (
          <div className="nks-role-save">
            <span>Unsaved changes</span>
            <button type="button" className="nks-btn2" onClick={v.onDiscard}>
              Discard
            </button>
            <button type="button" className="nks-btn-go" onClick={v.onSave}>
              Save role
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------ suggestions */

const RISK_WORDS: Record<AccessSuggestion['risk'], string> = {
  high: 'High risk',
  fit: 'Better fit',
  add: 'Add rights',
  workflow: 'Workflow',
};

export function SuggestionsTabNew({
  days,
  items,
  done,
  busy,
  onApprove,
  onSkip,
}: {
  days: number;
  items: AccessSuggestion[];
  done: Record<number, 'ok' | 'skip'>;
  busy: number | null;
  onApprove: (s: AccessSuggestion) => void;
  onSkip: (s: AccessSuggestion) => void;
}) {
  if (!items.length)
    return (
      <div className="nks-sug-none">
        <Check size={22} aria-hidden />
        <p>Everyone&apos;s access matches their work in the last {days} days.</p>
      </div>
    );
  return (
    <div className="nks-sugs">
      <p className="nks-hint">
        From what each person did in the last {days} days. Nothing changes until you approve it.
      </p>
      <ul>
        {items.map((s) => {
          const st = done[s.userId];
          const actionable = !!s.template || s.add.length > 0;
          return (
            <li key={s.userId} className="nks-sug" data-risk={s.risk} data-done={st}>
              <div className="nks-sug-h">
                <strong>{s.name}</strong>
                <span>{RISK_WORDS[s.risk]}</span>
              </div>
              <p className="nks-sug-why">{s.why}</p>
              <div className="nks-sug-move">
                <span>{s.from}</span>
                <ArrowRight size={16} aria-hidden />
                <b>{s.to}</b>
              </div>
              {s.stats.length > 0 && (
                <dl className="nks-sug-stats">
                  {s.stats.map((x, i) => (
                    <div key={i}>
                      <dd>{x.v}</dd>
                      <dt>{x.l}</dt>
                    </div>
                  ))}
                </dl>
              )}
              <p className="nks-sug-effect">
                <b>What changes:</b> {s.effect}
              </p>
              {st ? (
                <p className="nks-sug-done">
                  {st === 'ok' ? 'Approved. It is in the access history.' : 'Kept as it is.'}
                </p>
              ) : (
                <div className="nks-sug-acts">
                  <button type="button" className="nks-btn2" onClick={() => onSkip(s)}>
                    {actionable ? 'Keep as it is' : 'Got it'}
                  </button>
                  {actionable && (
                    <button type="button" className="nks-btn-go" disabled={busy === s.userId} onClick={() => onApprove(s)}>
                      {busy === s.userId ? 'Saving…' : 'Approve'}
                    </button>
                  )}
                </div>
              )}
              <a className="nks-sug-link" href={`/settings/team?person=${s.userId}`}>
                Open {s.name} on Team
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ----------------------------------------------------------------- see as */

export function SeeAsTabNew({
  members,
  member,
  onPick,
  menu,
  home,
  viewOnly,
  actions,
  scopes,
}: {
  members: AccessMember[];
  member: AccessMember;
  onPick: (id: number) => void;
  menu: string[];
  home: string;
  viewOnly: boolean;
  actions: Array<{ label: string; ok: boolean }>;
  scopes: Array<[string, string]>;
}) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return members;
    return members.filter((m) => `${m.name} ${m.access.templateName}`.toLowerCase().includes(t));
  }, [members, q]);

  return (
    <div className="nks-seeas">
      <div className="nks-pick">
        <label className="nks-pick-s">
          <Search size={18} aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a person" aria-label="Find a person" />
        </label>
        <ul aria-label="People">
          {shown.length === 0 ? (
            <li className="nks-pick-none">Nobody matches.</li>
          ) : (
            shown.map((m) => (
              <li key={m.id}>
                <button type="button" aria-pressed={m.id === member.id} onClick={() => onPick(m.id)}>
                  <strong>{m.name}</strong>
                  <small>{m.access.templateName}</small>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>

      <div className="nks-prev">
        <p className="nks-prev-who">
          The app as <b>{member.name}</b>, {member.access.templateName}. A preview only: nothing is opened as this person.
        </p>
        <div className="nks-prev-grid">
          <section className="nks-pcard">
            <h3>Menu</h3>
            <ul className="nks-pmenu">
              {menu.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </section>
          <section className="nks-pcard">
            <h3>First screen</h3>
            <p className="nks-pbig">{home}</p>
            {viewOnly && <p className="nks-pnote">View only: every action button is refused.</p>}
          </section>
          <section className="nks-pcard">
            <h3>On an order</h3>
            <ul className="nks-pacts">
              {actions.map((a) => (
                <li key={a.label} data-on={a.ok ? '1' : '0'}>
                  {a.ok ? <Check size={16} aria-hidden /> : <Minus size={16} aria-hidden />}
                  <span>{a.label}</span>
                  <em>{a.ok ? 'Yes' : 'No'}</em>
                </li>
              ))}
            </ul>
          </section>
          <section className="nks-pcard">
            <h3>What they see</h3>
            <dl className="nks-facts">
              {scopes.map(([k, val]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{val}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
