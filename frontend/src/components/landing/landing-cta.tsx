'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/auth-context';
import { captureSignupSource } from '@/lib/signup-source';

/**
 * The only session-aware bits of the (otherwise server-rendered) landing page.
 * Signed in → "Open CodesApp"; signed out → Sign in / Create your workspace.
 * Also records first-touch UTM/referrer for the signup.
 */
export function NavCta() {
  const { user } = useAuth();
  useEffect(() => captureSignupSource(), []);
  return user
    ? <Link href="/dashboard" className="ou-btn go sm">Open CodesApp</Link>
    : <Link href="/login" className="ou-btn night sm">Sign in</Link>;
}

export function HeroCta({ contactHref }: { contactHref: string }) {
  const { user } = useAuth();
  return (
    <div className="ou-ctas">
      <Link href={user ? '/dashboard' : '/register'} className="ou-btn go">{user ? 'Open CodesApp' : 'Create your workspace'}</Link>
      <a href={contactHref} className="ou-btn night">Talk to our team</a>
    </div>
  );
}

/** Phones: the one main button stays at the bottom of the screen. */
export function PinnedCta() {
  const { user } = useAuth();
  return <div className="ou-pin"><Link href={user ? '/dashboard' : '/register'} className="ou-btn go full">{user ? 'Open CodesApp' : 'Create your workspace'}</Link></div>;
}
