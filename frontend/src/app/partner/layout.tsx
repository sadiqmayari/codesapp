'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Building2, LogOut, Users, Wallet } from 'lucide-react';
import { OuLogo } from '@/components/outside/frame';
import '@/components/outside/pages.css';
import { PartnerCtx } from '@/components/partner/partner-context';
import { partnerLogout, partnerMe, partnerRestore, type PartnerMe } from '@/lib/agency';

const NAV = [
  { href: '/partner', label: 'Clients', icon: Building2, exact: true },
  { href: '/partner/commissions', label: 'Commission', icon: Wallet },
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
    return <div className="ou ou-desk ou-wait" role="status" aria-label="Loading"><i /></div>;
  }

  const signOut = async () => {
    await partnerLogout();
    router.replace('/partner/login');
  };

  const links = (
    <>
      {NAV.map((n) => {
        const active = n.exact ? pathname === n.href || pathname.startsWith('/partner/clients') : pathname.startsWith(n.href);
        return (
          <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined}>
            <n.icon size={22} aria-hidden="true" />{n.label}
          </Link>
        );
      })}
    </>
  );

  return (
    <PartnerCtx.Provider value={me}>
      <div className="ou ou-desk">
        <header className="ou-top night">
          <OuLogo href="/partner" />
          <nav aria-label="Partner portal">{links}</nav>
          <span className="ou-grow" />
          <span className="ou-me"><b>{me.agency.name}</b><span>{me.user.name}</span></span>
          <button type="button" onClick={signOut} className="ou-ib" aria-label="Sign out" title="Sign out"><LogOut size={22} /></button>
        </header>
        <main className="ou-w ou-page">{children}</main>
        <nav className="ou-tabs" aria-label="Partner portal">{links}</nav>
      </div>
    </PartnerCtx.Provider>
  );
}
