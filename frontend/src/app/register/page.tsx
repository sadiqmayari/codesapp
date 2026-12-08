'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { Eye, EyeOff, MailCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { CodesAppLogo } from '@/components/brand/codesapp-logo';
import { captureSignupSource, readAgencyRef, readSignupSource } from '@/lib/signup-source';
import { formatMoney, perPeriod } from '@/lib/money';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter your name'),
  email: z.string().trim().email('Enter a valid email'),
  companyName: z.string().trim().min(2, 'Enter your business name'),
  phone: z.string().trim().max(32).optional(),
  password: z.string().min(8, 'Use at least 8 characters'),
  terms: z.literal(true, { errorMap: () => ({ message: 'Please accept the Terms and Privacy policy' }) }),
});

type FormValues = z.infer<typeof schema>;

interface PublicPlan {
  id: number;
  plan_name: string;
  monthly_price: number;
  currency: string;
  billing_period: string;
}

const inputCls =
  'w-full border border-gray-300 rounded-lg px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-green-500';

export default function RegisterPage() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [planId, setPlanId] = useState<string | null>(null);
  const [plan, setPlan] = useState<PublicPlan | null>(null);
  const [resend, setResend] = useState<'idle' | 'busy' | 'sent'>('idle');

  // The plan the visitor picked on a pricing card (?plan=<id>) + first-touch UTM.
  useEffect(() => {
    captureSignupSource();
    const q = new URLSearchParams(window.location.search).get('plan');
    if (q && /^\d+$/.test(q)) {
      setPlanId(q);
      api
        .get('/public/pricing')
        .then((r) => {
          const list = (r.data?.data ?? []) as PublicPlan[];
          setPlan(list.find((p) => String(p.id) === q) ?? null);
        })
        .catch(() => undefined);
    }
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async ({ terms: _terms, ...data }: FormValues) => {
    setError('');
    const src = readSignupSource();
    try {
      await api.post('/auth/register', {
        ...data,
        phone: data.phone || undefined,
        plan: planId ?? undefined,
        utmSource: src?.utmSource,
        utmMedium: src?.utmMedium,
        utmCampaign: src?.utmCampaign,
        utmContent: src?.utmContent,
        utmTerm: src?.utmTerm,
        referrer: src?.referrer,
        landingPage: src?.landingPage,
        agencyRef: readAgencyRef(),
      });
      setSentTo(data.email.trim().toLowerCase());
    } catch (err: unknown) {
      const res = (err as { response?: { status?: number; data?: { message?: string } } })?.response;
      if (res?.status === 409) setError('That email already has an account. Sign in instead, or reset your password.');
      else if (res?.status === 429) setError(res.data?.message ?? 'Too many attempts. Please wait a few minutes.');
      else setError(res?.data?.message ?? 'Sign-up failed. Please try again.');
    }
  };

  const resendLink = async () => {
    if (!sentTo) return;
    setResend('busy');
    try {
      await api.post('/auth/resend-verification', { email: sentTo });
    } catch {
      /* same answer either way */
    }
    setResend('sent');
  };

  if (sentTo) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow p-8 text-center">
          <MailCheck size={44} className="mx-auto text-green-600" aria-hidden />
          <h1 className="mt-4 text-xl font-bold text-gray-900">Check your email</h1>
          <p className="text-gray-600 mt-2">
            We sent a link to <b className="text-gray-900">{sentTo}</b>. Open it to confirm your address.
          </p>
          <p className="text-gray-600 mt-2 text-sm">
            Then our team reviews your workspace, usually within one working day, and emails you when it&apos;s on.
          </p>
          <button
            type="button"
            onClick={resendLink}
            disabled={resend !== 'idle'}
            className="mt-6 min-h-[44px] rounded-lg border border-gray-300 px-4 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-60"
          >
            {resend === 'sent' ? 'Sent again — check spam too' : resend === 'busy' ? 'Sending…' : 'Send a new link'}
          </button>
          <p className="mt-4 text-sm">
            <Link href="/login" className="text-green-700 hover:underline">Back to sign in</Link>
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow p-8">
        <div className="text-center mb-6">
          <Link href="/" className="inline-flex justify-center mb-4" aria-label="CodesApp home">
            <CodesAppLogo size={36} />
          </Link>
          <h1 className="text-2xl font-bold text-gray-900">Create your workspace</h1>
        </div>

        {plan && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3">
            <p className="text-sm text-gray-800">
              <b>{plan.plan_name}</b> · {formatMoney(plan.monthly_price, plan.currency)} {perPeriod(plan.billing_period)}
            </p>
            <Link href="/#pricing" className="text-sm font-semibold text-green-700 hover:underline">Change</Link>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Field id="r-name" label="Your name" error={errors.name?.message}>
            <input id="r-name" {...register('name')} autoComplete="name" className={inputCls}
              aria-invalid={!!errors.name} aria-describedby={errors.name ? 'r-name-err' : undefined} />
          </Field>
          <Field id="r-company" label="Business name" error={errors.companyName?.message}>
            <input id="r-company" {...register('companyName')} autoComplete="organization" className={inputCls}
              aria-invalid={!!errors.companyName} aria-describedby={errors.companyName ? 'r-company-err' : undefined} />
          </Field>
          <Field id="r-email" label="Work email" error={errors.email?.message}>
            <input id="r-email" {...register('email')} type="email" autoComplete="email" className={inputCls}
              aria-invalid={!!errors.email} aria-describedby={errors.email ? 'r-email-err' : undefined} />
          </Field>
          <Field id="r-phone" label="WhatsApp number (optional)" error={errors.phone?.message}>
            <input id="r-phone" {...register('phone')} type="tel" autoComplete="tel" placeholder="0300 1234567" className={inputCls} />
          </Field>
          <Field id="r-pw" label="Password" error={errors.password?.message} hint="At least 8 characters">
            <div className="relative">
              <input id="r-pw" {...register('password')} type={showPw ? 'text' : 'password'} autoComplete="new-password"
                className={`${inputCls} pr-11`} aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'r-pw-err' : 'r-pw-hint'} />
              <button type="button" onClick={() => setShowPw((s) => !s)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
                className="absolute right-1 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center text-gray-500 hover:text-gray-700">
                {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Field>

          <div>
            <label htmlFor="r-terms" className="flex items-start gap-2.5 text-sm text-gray-700">
              <input id="r-terms" type="checkbox" {...register('terms')} className="mt-0.5 h-5 w-5 shrink-0 accent-green-600"
                aria-describedby={errors.terms ? 'r-terms-err' : undefined} />
              <span>
                I agree to the{' '}
                <Link href="/terms" target="_blank" className="text-green-700 underline">Terms</Link> and{' '}
                <Link href="/privacy" target="_blank" className="text-green-700 underline">Privacy policy</Link>
              </span>
            </label>
            {errors.terms && <p id="r-terms-err" className="text-red-600 text-sm mt-1">{errors.terms.message}</p>}
          </div>

          <p className="rounded-lg bg-gray-50 px-3 py-2.5 text-sm text-gray-600">
            Our team reviews every new workspace, usually within one working day. We email you when it&apos;s switched on.
          </p>

          {error && <p role="alert" className="text-red-600 text-sm text-center">{error}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[48px] bg-green-600 hover:bg-green-700 text-white font-semibold rounded-lg disabled:opacity-50 transition"
          >
            {isSubmitting ? 'Creating workspace…' : 'Create workspace'}
          </button>
        </form>

        <p className="text-center text-sm text-gray-600 mt-6">
          Already have an account?{' '}
          <Link href="/login" className="text-green-700 hover:underline">Sign in</Link>
        </p>
      </div>
    </main>
  );
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      {children}
      {error ? (
        <p id={`${id}-err`} className="text-red-600 text-sm mt-1">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-gray-500 text-sm mt-1">{hint}</p>
      ) : null}
    </div>
  );
}
