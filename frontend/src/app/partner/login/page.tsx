'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { CodesAppLogo } from '@/components/brand/codesapp-logo';
import { Button } from '@/components/ui/button';
import { partnerLogin, partnerRestore } from '@/lib/agency';

export default function PartnerLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(true);

  // Already signed in (cookie) → straight to the client list.
  useEffect(() => {
    let cancelled = false;
    partnerRestore().then((ok) => {
      if (cancelled) return;
      if (ok) router.replace('/partner');
      else setChecking(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await partnerLogin(email.trim(), password);
      router.replace('/partner');
    } catch (err) {
      const r = (err as { response?: { status?: number; data?: { code?: string; message?: string } } })?.response;
      if (r?.status === 429) setError('Too many tries. Wait a few minutes and try again.');
      else if (r?.data?.code === 'AWAITING_APPROVAL' || r?.data?.code === 'APPLICATION_REJECTED') setError(r.data.message ?? 'Your application is being reviewed.');
      else setError('Wrong email or password.');
    } finally {
      setBusy(false);
    }
  };

  if (checking) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-sunken">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
      </div>
    );
  }

  const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-ink focus:border-brand-500 focus:outline-none';

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-sunken px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2">
          <CodesAppLogo size={34} />
          <span className="rounded-md bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">Partner portal</span>
        </div>
        <form onSubmit={submit} className="enter space-y-4 rounded-xl border border-line bg-surface p-6 shadow-sm">
          <div>
            <h1 className="text-lg font-bold text-ink">Sign in</h1>
            <p className="mt-1 text-sm text-muted">For agencies that bring clients to CodesApp.</p>
          </div>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-ink">Email</span>
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-ink">Password</span>
            <div className="relative">
              <input
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${field} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-muted"
                aria-label={show ? 'Hide password' : 'Show password'}
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Button type="submit" loading={busy} className="w-full">
            Sign in
          </Button>
          <p className="text-center text-sm text-muted">
            New agency?{' '}
            <a href="/partner/apply" className="font-semibold text-brand-700 hover:underline">Apply to become a partner</a>
          </p>
          <p className="text-center text-xs text-muted">Forgot your password? Your agency owner or CodesApp can reset it.</p>
        </form>
      </div>
    </div>
  );
}
