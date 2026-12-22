'use client';

/**
 * Settings home, new design: everything that can be set, grouped, with the
 * current state of each in one line. Sections and who may see them come from
 * `components/settings/nav.ts` (the same list the `[section]` page checks).
 */
import Link from 'next/link';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { canManageSettings, settingsNavFor, type SettingsNavItem } from '@/components/settings/nav';
import { SettingsSearchBox, filterGroups, itemHref, useSettingsSearch } from './frame';
import { useSettingsStates, type SectionState } from './states';

function Value({ item, state, loading }: { item: SettingsNavItem; state?: SectionState; loading: boolean }) {
  if (state?.fix) return <span className="nks-tag">Needs you</span>;
  if (state) {
    return (
      <span className="nks-val" data-tone={state.tone}>
        {state.tone && state.tone !== 'off' && <i aria-hidden="true" />}
        {state.text}
      </span>
    );
  }
  if (loading && !item.href) return <span className="nks-val nks-wait" aria-hidden="true" />;
  return null;
}

export function SettingsHomeNew() {
  const { user } = useAuth();
  const { q } = useSettingsSearch();
  const { states, loading } = useSettingsStates(user);
  if (!user) return null;

  const groups = settingsNavFor(user);
  const shown = filterGroups(groups, q, (i) => states[i.id]?.text ?? '');
  const all = groups.flatMap((g) => g.items);
  const fixes = all.filter((i) => states[i.id]?.fix);
  const manage = canManageSettings(user.role);

  return (
    <div className="nks-home">
      <header className="nks-home-h">
        <h1>Settings</h1>
        <p>{user.company?.name ?? 'Your workspace'}</p>
      </header>

      <SettingsSearchBox className="nks-home-search" />

      {!q.trim() && fixes.length > 0 && (
        <section className="nks-fix" aria-label="Needs you">
          <h2>{fixes.length === 1 ? '1 thing needs you' : `${fixes.length} things need you`}</h2>
          {fixes.map((i) => {
            const f = states[i.id].fix!;
            return (
              <Link key={i.id} href={itemHref(i)} className="nks-fix-row">
                <span className="nks-fix-t">
                  <b>{f.title}</b>
                  <small>{f.sub}</small>
                </span>
                <span className="nks-fix-go">{f.cta}</span>
              </Link>
            );
          })}
        </section>
      )}

      {shown.length === 0 && <p className="nks-none">Nothing for “{q.trim()}”. Try another word.</p>}

      <div className="nks-groups">
        {shown.map((g) => (
          <section key={g.label} className="nks-group">
            <h2>{g.label}</h2>
            <div className="nks-list">
              {g.items.map((i) => {
                const Icon = i.icon;
                return (
                  <Link key={i.id} href={itemHref(i)} className="nks-item">
                    <span className="nks-ico" aria-hidden="true">
                      <Icon size={20} strokeWidth={1.9} />
                    </span>
                    <span className="nks-lab">{i.label}</span>
                    <Value item={i} state={states[i.id]} loading={loading} />
                    {i.href ? (
                      <ArrowUpRight size={17} className="nks-chev" aria-label="opens another page" />
                    ) : (
                      <ChevronRight size={18} className="nks-chev" aria-hidden="true" />
                    )}
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {!manage && !q.trim() && (
        <p className="nks-foot">The rest of the workspace is set by the owner or an admin.</p>
      )}
    </div>
  );
}
