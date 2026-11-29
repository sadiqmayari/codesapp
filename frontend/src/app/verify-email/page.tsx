'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { CheckCircle2, Loader2, MailWarning } from 'lucide-react';
import { api } from '@/lib/api';
import { CodesAppLogo } from '@/components/brand/codesapp-logo';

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

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow p-8 text-center">
        <Link href="/" className="inline-flex justify-center mb-6" aria-label="CodesApp home">
          <CodesAppLogo size={32} />
        </Link>
        {status === 'loading' && (
          <div role="status">
            <Loader2 size={36} className="mx-auto animate-spin text-green-600" aria-hidden />
            <p className="mt-3 text-gray-600">Confirming your email…</p>
          </div>
        )}
        {status === 'success' && (
          <>
            <CheckCircle2 size={44} className="mx-auto text-green-600" aria-hidden />
            <h1 className="mt-3 text-xl font-bold text-gray-900">Email confirmed</h1>
            <p className="mt-2 text-gray-600">{message}</p>
            <p className="mt-2 text-sm text-gray-600">We usually switch new workspaces on within one working day and email you when it&apos;s ready.</p>
            <Link href="/login?verified=1" className="mt-6 inline-block font-semibold text-green-700 hover:underline">
              Go to sign in
            </Link>
          </>
        )}
        {status === 'error' && (
          <>
            <MailWarning size={44} className="mx-auto text-amber-600" aria-hidden />
            <h1 className="mt-3 text-xl font-bold text-gray-900">Link didn&apos;t work</h1>
            <p className="mt-2 text-gray-600">{message} Links last 24 hours and work once.</p>
            {resent === 'sent' ? (
              <p role="status" className="mt-5 rounded-lg bg-green-50 px-3 py-2.5 text-sm text-green-900">
                If that account still needs confirming, a new link is on its way.
              </p>
            ) : (
              <form onSubmit={resend} className="mt-5 flex flex-col gap-2 text-left">
                <label htmlFor="v-email" className="text-sm font-medium text-gray-700">Send a new link to</label>
                <input id="v-email" type="email" autoComplete="email" required value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-green-500" />
                <button type="submit" disabled={resent === 'busy'}
                  className="min-h-[44px] rounded-lg bg-green-600 font-semibold text-white hover:bg-green-700 disabled:opacity-50">
                  {resent === 'busy' ? 'Sending…' : 'Send a new link'}
                </button>
              </form>
            )}
            <p className="mt-4 text-sm">
              <Link href="/login" className="text-green-700 hover:underline">Back to sign in</Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-gray-50"><p>Loading…</p></div>}>
      <VerifyEmailInner />
    </Suspense>
  );
}
