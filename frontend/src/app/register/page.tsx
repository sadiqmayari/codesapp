'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { api } from '@/lib/api';
import { AuthPage, NextSteps, TextField } from '@/components/outside/auth';
import { OuSlip } from '@/components/outside/frame';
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

export default function RegisterPage() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState('');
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

  const side = (now: number) => <div><h2>What happens next</h2><NextSteps now={now} /></div>;

  if (sentTo) {
    return (
      <AuthPage title="Check your email" sub="One tap there and your part is done." side={side(0)}>
        <div className="ou-mail"><OuSlip stub={<span className="ou-grow ou-sm ou-mut">The link works for 24 hours</span>}>
          <span className="ou-sm ou-mut">Email from CodesApp</span>
          <b>Confirm your email</b>
          <p>We sent a link to <strong>{sentTo}</strong>. Open it to confirm your address.</p>
        </OuSlip></div>
        <p className="ou-mut">Then our team reviews your workspace, usually within one working day, and emails you when it&apos;s on.</p>
        <button type="button" onClick={resendLink} disabled={resend !== 'idle'} className="ou-btn full">
          {resend === 'sent' ? 'Sent again. Check spam too' : resend === 'busy' ? 'Sending…' : 'Send a new link'}
        </button>
        <p className="ou-aside"><Link href="/login">Back to sign in</Link></p>
      </AuthPage>
    );
  }

  return (
    <AuthPage title="Create your workspace" sub="Our team reviews every new workspace, usually within one working day. We email you when it's switched on." side={side(0)}>
      {plan && (
        <div className="ou-pick">
          <span className="ou-grow"><b style={{ textTransform: 'capitalize' }}>{plan.plan_name}</b><span className="ou-sm ou-mut ou-block">{formatMoney(plan.monthly_price, plan.currency)} {perPeriod(plan.billing_period)}</span></span>
          <Link href="/#pricing">Change</Link>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <TextField id="r-company" label="Business name" autoComplete="organization" error={errors.companyName?.message} {...register('companyName')} />
        <TextField id="r-name" label="Your name" autoComplete="name" error={errors.name?.message} {...register('name')} />
        <TextField id="r-email" label="Work email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <TextField id="r-phone" label="WhatsApp number (optional)" type="tel" autoComplete="tel" placeholder="0300 1234567" error={errors.phone?.message} {...register('phone')} />
        <TextField id="r-pw" label="Password" type="password" autoComplete="new-password" hint="At least 8 characters" error={errors.password?.message} {...register('password')} />
        <div>
          <label htmlFor="r-terms" className="ou-terms">
            <input id="r-terms" type="checkbox" {...register('terms')} aria-describedby={errors.terms ? 'r-terms-err' : undefined} />
            <span>I agree to the <Link href="/terms" target="_blank">Terms</Link> and <Link href="/privacy" target="_blank">Privacy policy</Link></span>
          </label>
          {errors.terms && <p id="r-terms-err" className="ou-err">{errors.terms.message}</p>}
        </div>
        {error && <p role="alert" className="ou-note stop">{error}</p>}
        <button type="submit" disabled={isSubmitting} className="ou-btn go full">{isSubmitting ? 'Creating workspace…' : 'Create workspace'}</button>
      </form>

      <hr className="ou-hr" />
      <p className="ou-aside">Already have an account? <Link href="/login">Sign in</Link></p>
    </AuthPage>
  );
}
