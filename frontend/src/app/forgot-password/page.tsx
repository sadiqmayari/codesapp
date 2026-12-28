'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { api } from '@/lib/api';
import { AuthPage, TextField } from '@/components/outside/auth';

const schema = z.object({ email: z.string().email('Invalid email') });
type FormValues = z.infer<typeof schema>;

export default function ForgotPasswordPage() {
  const [submitted, setSubmitted] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (data: FormValues) => {
    await api.post('/auth/forgot-password', data).catch(() => {});
    setSubmitted(true);
  };

  if (submitted) {
    return (
      <AuthPage title="Check your email" sub="If that email has an account, a link to set a new password is on its way.">
        <p className="ou-mut">Nothing there after a few minutes? Look in spam, or check the address and try again.</p>
        <button type="button" className="ou-btn full" onClick={() => setSubmitted(false)}>Try another address</button>
        <p className="ou-aside"><Link href="/login">Back to sign in</Link></p>
      </AuthPage>
    );
  }

  return (
    <AuthPage title="Forgot your password?" sub="It happens. We send you a link to choose a new one.">
      <form onSubmit={handleSubmit(onSubmit)}>
        <TextField id="f-email" label="Email" type="email" autoComplete="email" placeholder="you@company.com" error={errors.email?.message} {...register('email')} />
        <button type="submit" disabled={isSubmitting} className="ou-btn go full">{isSubmitting ? 'Sending…' : 'Send me the link'}</button>
      </form>
      <p className="ou-aside"><Link href="/login">Back to sign in</Link></p>
    </AuthPage>
  );
}
