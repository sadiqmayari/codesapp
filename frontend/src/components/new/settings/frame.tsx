'use client';

/**
 * Settings frame, new design (lib/design.ts → "new").
 * Phone: `/settings` is the list of everything that can be set; a section is
 * its own page with Back. Laptop: `/settings` is the same list, full width; in
 * a section the list stays on the left. Never both lists at once.
 *
 * The list is the SAME source as the legacy sub-nav and the `[section]` gate:
 * `components/settings/nav.ts` (`settingsNavFor`). Styles: design-new-settings.css.
 */
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, ChevronLeft, Search, X } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { settingsNavFor, type SettingsNavGroup, type SettingsNavItem } from '@/components/settings/nav';

interface SearchCtx {
  q: string;
  setQ: (v: string) => void;
}
const Ctx = createContext<SearchCtx>({ q: '', setQ: () => undefined });
/** Settings search text, shared by the list on the left and the home page. */
export const useSettingsSearch = () => useContext(Ctx);

export const itemHref = (i: SettingsNavItem) => i.href ?? `/settings/${i.id}`;

/** Groups filtered by what the person typed (label, group and the nav keywords). */
export function filterGroups(groups: SettingsNavGroup[], q: string, extra?: (i: SettingsNavItem) => string): SettingsNavGroup[] {
  const t = q.trim().toLowerCase();
  if (!t) return groups;
  return groups
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => `${i.label} ${g.label} ${i.keywords} ${extra ? extra(i) : ''}`.toLowerCase().includes(t)),
    }))
    .filter((g) => g.items.length > 0);
}

export function SettingsSearchBox({ className, placeholder = 'Search settings' }: { className?: string; placeholder?: string }) {
  const { q, setQ } = useSettingsSearch();
  return (
    <div className={`nks-search${className ? ` ${className}` : ''}`}>
      <Search size={19} aria-hidden="true" />
      <input
        data-nks-search=""
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setQ('')}
        placeholder={placeholder}
        aria-label="Search settings"
        enterKeyHint="search"
      />
      {q && (
        <button type="button" onClick={() => setQ('')} aria-label="Clear search">
          <X size={18} />
        </button>
      )}
    </div>
  );
}

export function SettingsFrameNew({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname() ?? '';
  const active = pathname.split('/')[2] ?? '';
  const home = !active;
  const groups = useMemo(() => settingsNavFor(user), [user]);
  const [q, setQ] = useState('');
  const ctx = useMemo(() => ({ q, setQ }), [q]);
  const shown = filterGroups(groups, q);

  // "/" jumps to the search box that is on screen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const box = Array.from(document.querySelectorAll<HTMLInputElement>('[data-nks-search]')).find((el) => el.offsetParent !== null);
      if (!box) return;
      e.preventDefault();
      box.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The list on the left opens where you are.
  useEffect(() => {
    const cur = document.querySelector<HTMLElement>('.nks-nav [aria-current="page"]');
    const box = cur?.closest<HTMLElement>('.nks-nav');
    if (cur && box) box.scrollTop = Math.max(0, cur.offsetTop - box.clientHeight / 2);
  }, [active]);

  return (
    <Ctx.Provider value={ctx}>
      <div className="nks-frame" data-nks-home={home ? '' : undefined}>
        {!home && (<aside className="nks-nav" aria-label="Settings">
          <Link href="/settings" className="nks-nav-h">
            <ChevronLeft size={18} aria-hidden="true" />
            All settings
          </Link>
          <SettingsSearchBox placeholder="Search, or press /" />
          <nav>
            {shown.length === 0 && <p className="nks-none">Nothing for “{q.trim()}”.</p>}
            {shown.map((g) => (
              <div key={g.label}>
                <h2>{g.label}</h2>
                {g.items.map((i) => {
                  const Icon = i.icon;
                  return (
                    <Link key={i.id} href={itemHref(i)} className="nks-sn" aria-current={active === i.id ? 'page' : undefined}>
                      <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
                      <span>{i.label}</span>
                      {i.href && <ArrowUpRight size={15} aria-label="opens another page" />}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        </aside>)}

        <div className="nks-main">
          {!home && (
            <Link href="/settings" className="nks-back">
              <ChevronLeft size={22} aria-hidden="true" />
              Settings
            </Link>
          )}
          <div className={home ? 'nks-body nks-body-home' : 'nks-body'} data-nks-section={active || undefined}>
            {children}
          </div>
        </div>
      </div>
    </Ctx.Provider>
  );
}
