'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AuthPage, TextField } from '@/components/outside/auth';
import { PartnerSide } from '@/components/partner/partner-side';
import '@/components/outside/pages.css';
import { partnerLogin, partnerRestore } from '@/lib/agency';

export default function PartnerLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  if (checking) return <div className="ou ou-desk ou-wait" role="status" aria-label="Loading"><i /></div>;

  return (
    <AuthPage title="Partner sign in" sub="For agencies that bring clients to CodesApp." side={<PartnerSide />}>
      <form onSubmit={submit}>
        <TextField id="email" label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextField id="password" label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p role="alert" className="ou-note stop">{error}</p>}
        <button type="submit" className="ou-btn go full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className="ou-mut ou-sm">Forgot your password? Your agency owner or CodesApp can reset it.</p>
      <hr className="ou-hr" />
      <p className="ou-aside">New agency? <Link href="/partner/apply">Apply to become a partner</Link></p>
      <p className="ou-aside">Running a store? <Link href="/login">Sign in to your workspace</Link></p>
    </AuthPage>
  );
}
