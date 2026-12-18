'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { WORK_HOURS_LOCKED, api, takeWorkLockNote } from '@/lib/api';
import { useAuth } from '@/context/auth-context';
import { CodesAppLogo } from '@/components/brand/codesapp-logo';

const schema = z.object({
  email: z.string().email('Invalid email'),
  password: z.string().min(1, 'Password is required'),
});

type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  const { login, user, loading } = useAuth();
  const router = useRouter();
  const [error, setError] = useState('');
  const [showPw, setShowPw] = useState(false);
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

  // Where to go after signing in: only the MCP OAuth consent page may be a
  // `next` target (an allow-list, so ?next= can never become an open redirect).
  const afterLogin = () => {
    const next = new URLSearchParams(window.location.search).get('next') ?? '';
    return next.startsWith('/oauth/authorize?') || next === '/oauth/authorize' ? next : '/dashboard';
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
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-full max-w-md bg-white rounded-2xl shadow p-8">
        <div className="text-center mb-8">
          <h1 className="flex justify-center">
            <CodesAppLogo size={40} />
          </h1>
          <p className="text-gray-500 mt-1">Sign in to your account</p>
        </div>

        {notice && (
          <div role="status" className="mb-4 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-900">
            {notice}
          </div>
        )}

        {lockNote && (
          <div role="status" className="mb-4 flex gap-3 rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900">
            <Lock size={18} className="mt-0.5 shrink-0 text-orange-700" aria-hidden />
            <p>{lockNote}</p>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label htmlFor="l-email" className="block text-sm font-medium text-gray-700 mb-1">
              Email
            </label>
            <input
              id="l-email"
              {...register('email')}
              type="email"
              autoComplete="email"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-green-500"
              placeholder="you@company.com"
            />
            {errors.email && (
              <p className="text-red-500 text-sm mt-1">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="l-pw" className="block text-sm font-medium text-gray-700 mb-1">
              Password
            </label>
            <div className="relative">
              <input
                id="l-pw"
                {...register('password')}
                type={showPw ? 'text' : 'password'}
                autoComplete="current-password"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 pr-10 focus:outline-none focus:ring-2 focus:ring-green-500"
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPw((s) => !s)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {errors.password && (
              <p className="text-red-500 text-sm mt-1">{errors.password.message}</p>
            )}
          </div>

          <div className="flex justify-end">
            <Link
              href="/forgot-password"
              className="text-sm text-green-600 hover:underline"
            >
              Forgot password?
            </Link>
          </div>

          {error && (
            <div role="alert" className="text-red-600 text-sm text-center">
              <p>{error}</p>
              {unverifiedEmail && (
                <button
                  type="button"
                  disabled={resent}
                  onClick={async () => {
                    try {
                      await api.post('/auth/resend-verification', { email: unverifiedEmail });
                    } catch {
                      /* same answer either way */
                    }
                    setResent(true);
                  }}
                  className="mt-2 font-semibold text-green-700 underline disabled:no-underline disabled:text-gray-500"
                >
                  {resent ? 'New link sent — check your inbox' : 'Send a new confirmation link'}
                </button>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-green-500 hover:bg-green-600 text-white font-semibold py-2 rounded-lg disabled:opacity-50 transition"
          >
            {isSubmitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="text-center text-sm text-gray-500 mt-6">
          No account?{' '}
          <Link href="/register" className="text-green-600 hover:underline">
            Create a workspace
          </Link>
          {' · '}
          <Link href="/" className="text-green-600 hover:underline">
            Home
          </Link>
        </p>
        <p className="text-center text-xs text-gray-400 mt-6">
          A{' '}
          <a
            href="https://codentra.pk"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-gray-600"
          >
            Codentra
          </a>{' '}
          product
        </p>
      </div>
    </div>
  );
}
