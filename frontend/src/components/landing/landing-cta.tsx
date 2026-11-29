'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { captureSignupSource } from '@/lib/signup-source';

/**
 * The only session-aware bits of the (otherwise server-rendered) landing page.
 * Signed in → "Go to dashboard"; signed out → Sign in / Request access.
 * Also records first-touch UTM/referrer for the signup.
 */
export function NavCta() {
  const { user } = useAuth();
  useEffect(() => captureSignupSource(), []);
  if (user) {
    return (
      <Link href="/dashboard" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800">
        Go to dashboard <ArrowRight size={16} aria-hidden />
      </Link>
    );
  }
  return (
    <>
      <Link href="/login" className="inline-flex min-h-[44px] items-center rounded-xl px-3 text-sm font-semibold text-gray-700 hover:text-gray-900">
        Sign in
      </Link>
      <Link href="/register" className="inline-flex min-h-[44px] items-center rounded-xl bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800">
        Request access
      </Link>
    </>
  );
}

export function HeroCta({ contactHref }: { contactHref: string }) {
  const { user } = useAuth();
  return (
    <div className="flex flex-wrap gap-3">
      {user ? (
        <Link href="/dashboard" className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-green-500 px-6 font-bold text-[#06281A] hover:bg-green-400">
          Go to dashboard <ArrowRight size={18} aria-hidden />
        </Link>
      ) : (
        <Link href="#pricing" className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-green-500 px-6 font-bold text-[#06281A] hover:bg-green-400">
          See plans <ArrowRight size={18} aria-hidden />
        </Link>
      )}
      <a href={contactHref} className="inline-flex min-h-[48px] items-center rounded-xl border border-white/25 px-6 font-semibold text-white hover:bg-white/10">
        Talk to our team
      </a>
    </div>
  );
}
