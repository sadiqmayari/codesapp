'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Building2, LogOut, Users, Wallet } from 'lucide-react';
import { CodesAppLogo } from '@/components/brand/codesapp-logo';
import { PartnerCtx } from '@/components/partner/partner-context';
import { cn } from '@/lib/utils';
import { partnerLogout, partnerMe, partnerRestore, type PartnerMe } from '@/lib/agency';

const NAV = [
  { href: '/partner', label: 'Clients', icon: Building2, exact: true },
  { href: '/partner/commissions', label: 'Commissions', icon: Wallet },
  { href: '/partner/team', label: 'Team', icon: Users },
];

export default function PartnerLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  // Public pages: sign-in + the partner application.
  const isLogin = pathname === '/partner/login' || pathname === '/partner/apply';
  const [me, setMe] = useState<PartnerMe | null>(null);

  useEffect(() => {
    if (isLogin) return;
    let cancelled = false;
    (async () => {
      const ok = await partnerRestore();
      if (!ok) {
        if (!cancelled) router.replace('/partner/login');
        return;
      }
      try {
        const m = await partnerMe();
        if (!cancelled) setMe(m);
      } catch {
        if (!cancelled) router.replace('/partner/login');
      }
    })();
    return () => {
      cancelled = true;
    };
    // useRouter() identity is unstable in Next 14 — never a dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLogin]);

  if (isLogin) return <>{children}</>;

  if (!me) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-sunken">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
      </div>
    );
  }

  const signOut = async () => {
    await partnerLogout();
    router.replace('/partner/login');
  };

  return (
    <PartnerCtx.Provider value={me}>
        <div className="min-h-[100dvh] bg-sunken">
          <header className="sticky top-0 z-20 border-b border-line bg-surface">
            <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
              <Link href="/partner" className="flex items-center gap-2">
                <CodesAppLogo size={26} />
                <span className="hidden rounded-md bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700 sm:inline">Partner</span>
              </Link>
              <nav className="flex items-center gap-1 overflow-x-auto">
                {NAV.map((n) => {
                  const active = n.exact ? pathname === n.href || pathname.startsWith('/partner/clients') : pathname.startsWith(n.href);
                  const Icon = n.icon;
                  return (
                    <Link
                      key={n.href}
                      href={n.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium',
                        active ? 'bg-brand-50 text-brand-700' : 'text-muted hover:bg-sunken hover:text-ink',
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      {n.label}
                    </Link>
                  );
                })}
              </nav>
              <div className="ml-auto flex items-center gap-3">
                <div className="hidden text-right sm:block">
                  <div className="text-sm font-semibold text-ink">{me.agency.name}</div>
                  <div className="text-xs text-muted">{me.user.name}</div>
                </div>
                <button onClick={signOut} className="rounded-lg p-2 text-muted hover:bg-sunken hover:text-ink" aria-label="Sign out" title="Sign out">
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          </header>
          <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
        </div>
    </PartnerCtx.Provider>
  );
}
