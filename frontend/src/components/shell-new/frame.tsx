'use client';

/**
 * The new design's frame (lib/design.ts → "new"): bottom bar on a phone, rail
 * on a laptop, and the two sheets they open (Menu, New). Rendered by
 * `(app)/layout.tsx` in place of the legacy Sidebar + MobileTabBar.
 * Styles: `app/design-new.css` (`nf-` classes).
 */
import { Suspense, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ChevronDown, Home, LayoutGrid, Plus, ScanLine, Search, Undo2, X } from 'lucide-react';
import { mediaUrl } from '@/lib/utils';
import { useAuth } from '@/context/auth-context';
import { useCommandPalette } from '@/components/app-shell/command-palette';
import { setUseOldDesign } from '@/lib/design';
import { CodesAppMark } from '@/components/brand/codesapp-logo';
import { barFor, createFor, placeOfPath, placesFor, reachFor, type BarTab } from './places';

interface Counts {
  unread: number;
  teamUnread: number;
}
const n99 = (n: number) => (n > 99 ? '99+' : String(n));
const under = (p: string, b: string) => p === b || p.startsWith(`${b}/`);

/** One sheet at a time: from the bottom on a phone, a dialog on a laptop. */
function Sheet({
  title,
  onClose,
  full,
  children,
}: {
  title: string;
  onClose: () => void;
  full?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <>
      <div className="nf-scrim" onClick={onClose} />
      <div className={`nf-sheet ${full ? 'nf-full' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="nf-sheet-h">
          <b>{title}</b>
          <button type="button" className="nf-ib" aria-label="Close" onClick={onClose}>
            <X size={24} />
          </button>
        </div>
        <div className="nf-sheet-b">{children}</div>
      </div>
    </>,
    document.body,
  );
}

function CreateSheet({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const router = useRouter();
  const palette = useCommandPalette();
  const items = createFor(user);
  return (
    <Sheet title="New" onClose={onClose}>
      <div className="nf-opts">
        {items.map((c) => (
          <button
            key={c.label}
            type="button"
            className="nf-opt"
            onClick={() => {
              onClose();
              if (c.to === 'search') palette.open();
              else router.push(c.to);
            }}
          >
            <c.icon size={25} />
            <span>
              <b>{c.label}</b>
              <small>{c.hint}</small>
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function MenuSheet({ onClose, counts }: { onClose: () => void; counts: Counts }) {
  const { user } = useAuth();
  const pathname = usePathname();
  const palette = useCommandPalette();
  const places = useMemo(() => placesFor(user), [user]);
  const here = placeOfPath(places, pathname);
  return (
    <Sheet title="Menu" onClose={onClose} full>
      <button
        type="button"
        className="nf-row"
        style={{ width: '100%', justifyContent: 'flex-start', gap: 10 }}
        onClick={() => {
          onClose();
          palette.open();
        }}
      >
        <Search size={20} /> Search orders, customers, pages
      </button>
      {places.map((pl) => (
        <section key={pl.key} className="nf-place">
          <div className="nf-place-h">
            <pl.icon size={21} /> {pl.label}
          </div>
          <div className="nf-place-rows">
            {pl.items.map((it) => {
              const n = it.badge ? counts[it.badge] : 0;
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  onClick={onClose}
                  aria-current={here?.item === it ? 'page' : undefined}
                  className="nf-row"
                >
                  {it.label}
                  {n > 0 && <span className="nf-n">{n99(n)}</span>}
                </Link>
              );
            })}
          </div>
        </section>
      ))}
      <div className="nf-foot">
        <button type="button" className="nf-link" onClick={() => setUseOldDesign(true)}>
          <Undo2 size={19} /> Back to the old design (this device)
        </button>
      </div>
    </Sheet>
  );
}

/** Phone: five slots. Hidden inside a chat, where the composer owns the bottom. */
export function NewBottomBar({ unread, teamUnread }: Counts) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const [sheet, setSheet] = useState<'menu' | 'new' | null>(null);
  const spec = useMemo(() => barFor(user), [user]);
  const places = useMemo(() => placesFor(user), [user]);
  const counts = { unread, teamUnread };

  // A navigation closes whatever is open.
  useEffect(() => setSheet(null), [pathname]);

  const hidden = /^\/inbox\/[^/]+/.test(pathname) || pathname.startsWith('/team-chat');
  const slots: (BarTab | 'mid' | 'menu')[] = [...spec.left, 'mid', ...spec.right, 'menu'];
  const here = placeOfPath(places, pathname);
  const tabs = [...spec.left, ...spec.right];
  // Exact route first, then the tab standing for this page's place.
  const activeTab =
    tabs
      .filter((t) => under(pathname, t.href))
      .sort((a, b) => b.href.length - a.href.length)[0] ?? tabs.find((t) => t.place && t.place === here?.place.key);
  const at = sheet === 'menu' || !activeTab ? slots.length - 1 : slots.indexOf(activeTab);

  return (
    <>
      {!hidden && (
        <nav
          aria-label="Main"
          className="nf-bar grid md:hidden"
          style={{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }}
        >
          <span className="nf-bar-stop" style={{ left: `${((at + 0.5) / slots.length) * 100}%` }} />
          {slots.map((s, i) => {
            if (s === 'mid') {
              const scan = spec.mid.kind === 'scan' ? spec.mid.href : null;
              return (
                <button
                  key="mid"
                  type="button"
                  className="nf-mid"
                  aria-label={scan ? 'Scan' : 'New'}
                  onClick={() => (scan ? router.push(scan) : setSheet('new'))}
                >
                  <i>{scan ? <ScanLine size={27} strokeWidth={2.4} /> : <Plus size={27} strokeWidth={2.4} />}</i>
                </button>
              );
            }
            if (s === 'menu')
              return (
                <button key="menu" type="button" aria-current={i === at ? 'page' : undefined} onClick={() => setSheet('menu')}>
                  <LayoutGrid size={23} strokeWidth={i === at ? 2.5 : 2} />
                  <span>Menu</span>
                </button>
              );
            const n = s.badge ? counts[s.badge] : 0;
            return (
              <Link key={s.href} href={s.href} aria-current={i === at ? 'page' : undefined}>
                <s.icon size={23} strokeWidth={i === at ? 2.5 : 2} />
                <span>{s.label}</span>
                {n > 0 && <em className="nf-n">{n99(n)}</em>}
              </Link>
            );
          })}
        </nav>
      )}
      {sheet === 'menu' && <MenuSheet onClose={() => setSheet(null)} counts={counts} />}
      {sheet === 'new' && <CreateSheet onClose={() => setSheet(null)} />}
    </>
  );
}

/**
 * Laptop: the six places down the side. The place you are in is open; a click
 * on any place opens or closes its sections without leaving the page.
 */
export function NewRail(props: Counts) {
  // useSearchParams needs a Suspense boundary on prerendered pages.
  return (
    <Suspense fallback={<aside className="nf-rail hidden md:flex" aria-label="Main" />}>
      <Rail {...props} />
    </Suspense>
  );
}

function Rail({ unread, teamUnread }: Counts) {
  const pathname = usePathname();
  const search = useSearchParams();
  const { user } = useAuth();
  const [creating, setCreating] = useState(false);
  const places = useMemo(() => placesFor(user), [user]);
  const can = useMemo(() => reachFor(user), [user]);
  const counts = { unread, teamUnread };
  const here = placeOfPath(places, pathname, search);
  const hereKey = here?.place.key ?? null;
  const [open, setOpen] = useState<string | null>(hereKey);
  const today = can('/dashboard') && user?.access?.templateKey !== 'order_desk';
  const co = user?.company;

  useEffect(() => setCreating(false), [pathname]);
  // Going to another place opens it (and closes the one you left).
  useEffect(() => setOpen(hereKey), [hereKey]);

  return (
    <aside className="nf-rail hidden md:flex" aria-label="Main">
      <div className="nf-rail-logo">
        {co?.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={mediaUrl(co.logo_url) ?? ''} alt="" className="h-8 w-8 shrink-0 rounded bg-white object-contain" />
        ) : (
          <CodesAppMark size={30} />
        )}
        <b>{co?.name ?? 'CodesApp'}</b>
      </div>
      <button type="button" className="nf-rail-new" onClick={() => setCreating(true)}>
        <Plus size={19} /> New
      </button>
      {today && (
        <Link href="/dashboard" className="nf-rl" aria-current={pathname === '/dashboard' ? 'page' : undefined}>
          <Home size={20} /> Today
        </Link>
      )}
      {places.map((pl) => {
        const on = here?.place === pl;
        const total = pl.items.reduce((a, it) => a + (it.badge ? counts[it.badge] : 0), 0);
        if (pl.items.length === 1)
          return (
            <Link key={pl.key} href={pl.items[0].href} className="nf-rl" aria-current={on ? 'page' : undefined}>
              <pl.icon size={20} /> {pl.label}
              {total > 0 && <span className="nf-n">{n99(total)}</span>}
            </Link>
          );
        const isOpen = open === pl.key;
        return (
          <div key={pl.key}>
            <button
              type="button"
              data-no-press=""
              className="nf-rl"
              data-here={on ? '' : undefined}
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : pl.key)}
            >
              <pl.icon size={20} /> {pl.label}
              {!isOpen && total > 0 && <span className="nf-n">{n99(total)}</span>}
              <ChevronDown size={16} className="nf-chev" />
            </button>
            {isOpen &&
              pl.items.map((it) => {
                const n = it.badge ? counts[it.badge] : 0;
                return (
                  <Link key={it.href} href={it.href} className="nf-rl nf-sub" aria-current={here?.item === it ? 'page' : undefined}>
                    {it.label}
                    {n > 0 && <span className="nf-n">{n99(n)}</span>}
                  </Link>
                );
              })}
          </div>
        );
      })}
      <div className="nf-rail-me">
        <Link href="/settings" className="nf-rl" style={{ minHeight: 52 }}>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--nf-night-line)] text-sm font-bold text-[var(--nf-on-night)]">
            {user?.name?.[0]?.toUpperCase() ?? '?'}
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[var(--nf-on-night)]">{user?.name}</span>
            <small className="capitalize">{user?.role?.replace(/_/g, ' ')}</small>
          </span>
        </Link>
        <button type="button" className="nf-rl nf-sub" style={{ paddingLeft: 10 }} onClick={() => setUseOldDesign(true)}>
          <Undo2 size={17} /> Back to the old design
        </button>
      </div>
      {creating && <CreateSheet onClose={() => setCreating(false)} />}
    </aside>
  );
}
