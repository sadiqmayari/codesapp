'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { AuthPage, NextSteps, TextField } from '@/components/outside/auth';

export const dynamic = 'force-dynamic';

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [resent, setResent] = useState<'idle' | 'busy' | 'sent'>('idle');
  // A token works once: never POST it twice (StrictMode / re-render).
  const sentRef = useRef(false);

  useEffect(() => {
    if (sentRef.current) return;
    sentRef.current = true;
    if (!token) {
      setStatus('error');
      setMessage('This link is missing its code.');
      return;
    }
    api
      .post('/auth/verify-email', { token })
      .then((res: { data?: { data?: { message?: string } } }) => {
        setStatus('success');
        setMessage(res.data?.data?.message ?? 'Email confirmed.');
      })
      .catch((err: { response?: { data?: { message?: string } } }) => {
        setStatus('error');
        setMessage(err?.response?.data?.message ?? 'This link is invalid or has expired.');
      });
  }, [token]);

  const resend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setResent('busy');
    try {
      await api.post('/auth/resend-verification', { email: email.trim() });
    } catch {
      /* same answer either way */
    }
    setResent('sent');
  };

  if (status === 'loading') {
    return (
      <AuthPage title="Confirming your email">
        <p role="status" className="ou-row ou-mut"><Loader2 size={24} className="animate-spin" aria-hidden="true" /> One moment…</p>
      </AuthPage>
    );
  }
  if (status === 'success') {
    return (
      <AuthPage title="Email confirmed" sub={message} side={<div><h2>What happens next</h2><NextSteps now={1} /></div>}>
        <p className="ou-mut">We usually switch new workspaces on within one working day and email you when it&apos;s ready.</p>
        <Link href="/login?verified=1" className="ou-btn go full">Go to sign in</Link>
      </AuthPage>
    );
  }
  return (
    <AuthPage title="That link didn't work" sub={`${message} Links last 24 hours and work once.`}>
      {resent === 'sent' ? (
        <p role="status" className="ou-note go">If that account still needs confirming, a new link is on its way.</p>
      ) : (
        <form onSubmit={resend}>
          <TextField id="v-email" label="Send a new link to" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="submit" disabled={resent === 'busy'} className="ou-btn go full">{resent === 'busy' ? 'Sending…' : 'Send a new link'}</button>
        </form>
      )}
      <p className="ou-aside"><Link href="/login">Back to sign in</Link></p>
    </AuthPage>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="ou" />}>
      <VerifyEmailInner />
    </Suspense>
  );
}
