'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { WORK_HOURS_LOCKED, api, takeWorkLockNote } from '@/lib/api';
import { useAuth } from '@/context/auth-context';
import { AuthPage, TextField } from '@/components/outside/auth';

const schema = z.object({
  email: z.string().email('Invalid email'),
  password: z.string().min(1, 'Password is required'),
});

type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  const { login, user, loading } = useAuth();
  const router = useRouter();
  const [error, setError] = useState('');
  // "Lock app after shift end": why the session ended (set by lib/api).
  const [lockNote, setLockNote] = useState<string | null>(null);
  useEffect(() => setLockNote(takeWorkLockNote()), []);
  // ?reset=1 (after a password reset) / ?verified=1 (after confirming email).
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('reset') === '1') setNotice('Password updated. Sign in with your new password.');
    else if (q.get('verified') === '1') setNotice("Email confirmed. You can sign in once our team switches your workspace on — we'll email you.");
  }, []);
  // Unconfirmed email → offer a new link right here.
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  // Where to go after signing in: only the MCP OAuth consent page and the
  // WooCommerce plugin approval page may be a `next` target (an allow-list, so ?next= can never become an open redirect).
  const afterLogin = () => {
    const next = new URLSearchParams(window.location.search).get('next') ?? '';
    return next.startsWith('/oauth/authorize?') || next === '/oauth/authorize' || next.startsWith('/connect/woocommerce?') ? next : '/dashboard';
  };

  // Already signed in (silent refresh restored the session) → go straight in.
  useEffect(() => {
    if (!loading && user) router.replace(afterLogin());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user, router]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (form: FormValues) => {
    setError('');
    setUnverifiedEmail(null);
    try {
      await login(form.email, form.password);
      router.push(afterLogin());
    } catch (err) {
      // Backend returns 401 "Account not active. Contact support." only when
      // the credentials were VALID but the tenant is not yet activated.
      // A wrong password returns "Invalid credentials" → generic message,
      // so surfacing this does not leak account existence.
      const data = (
        err as { response?: { data?: { message?: string; code?: string } } }
      )?.response?.data;
      const msg = data?.message;
      if (data?.code === WORK_HOURS_LOCKED) {
        takeWorkLockNote();
        setLockNote(msg ?? 'Outside your working hours.');
      } else if (data?.code === 'EMAIL_NOT_VERIFIED') {
        setUnverifiedEmail(form.email.trim().toLowerCase());
        setError(msg ?? 'Confirm your email first.');
      } else if (data?.code === 'AWAITING_APPROVAL') {
        setError(msg ?? "Your workspace is waiting for approval. We'll email you when it's on.");
      } else if (data?.code === 'RATE_LIMITED') {
        setError(msg ?? 'Too many attempts. Please wait a few minutes.');
      } else if (msg && /not active/i.test(msg)) {
        setError(
          'Your account is pending admin approval. You will be able to sign in once an administrator activates it.',
        );
      } else {
        setError('Invalid email or password');
      }
    }
  };

  return (
    <AuthPage title="Good to see you" sub="Sign in to your workspace.">
      {notice && <p role="status" className="ou-note go">{notice}</p>}
      {lockNote && <p role="status" className="ou-note wait">{lockNote}</p>}

      <form onSubmit={handleSubmit(onSubmit)}>
        {error && (
          <div role="alert" className="ou-note stop">
            <p>{error}</p>
            {unverifiedEmail && (
              <button
                type="button"
                disabled={resent}
                style={{ minHeight: 44 }}
                onClick={async () => {
                  try {
                    await api.post('/auth/resend-verification', { email: unverifiedEmail });
                  } catch {
                    /* same answer either way */
                  }
                  setResent(true);
                }}
              >
                {resent ? 'New link sent. Check your inbox' : 'Send a new confirmation link'}
              </button>
            )}
          </div>
        )}
        <TextField id="l-email" label="Email" type="email" autoComplete="email" placeholder="you@company.com" error={errors.email?.message} {...register('email')} />
        <TextField id="l-pw" label="Password" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
        <p className="ou-aside" style={{ margin: '-10px 0 -6px' }}><Link href="/forgot-password">Forgot your password?</Link></p>
        <button type="submit" disabled={isSubmitting} className="ou-btn go full">{isSubmitting ? 'Signing in…' : 'Sign in'}</button>
      </form>

      <hr className="ou-hr" />
      <p className="ou-aside">New here? <Link href="/register">Create a workspace</Link></p>
    </AuthPage>
  );
}
