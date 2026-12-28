'use client';

import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/api';
import { AuthPage, TextField } from '@/components/outside/auth';

export const dynamic = 'force-dynamic';

const schema = z.object({
  password: z.string().min(8, 'Password must be at least 8 characters'),
});
type FormValues = z.infer<typeof schema>;

function ResetPasswordInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const router = useRouter();
  const [error, setError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (data: FormValues) => {
    setError('');
    try {
      await api.post('/auth/reset-password', { token, password: data.password });
      router.push('/login?reset=1');
    } catch (err: any) {
      setError(err?.response?.data?.message ?? 'Reset failed. Token may have expired.');
    }
  };

  if (!token) {
    return (
      <AuthPage title="This link is incomplete" sub="Open the full link from your email, or ask for a new one.">
        <Link href="/forgot-password" className="ou-btn go full">Send a new link</Link>
      </AuthPage>
    );
  }

  return (
    <AuthPage title="Choose a new password">
      <form onSubmit={handleSubmit(onSubmit)}>
        <TextField id="rp-pw" label="New password" type="password" autoComplete="new-password" hint="At least 8 characters" error={errors.password?.message} {...register('password')} />
        {error && (
          <p role="alert" className="ou-note stop">
            {error} <Link href="/forgot-password">Get a new link</Link>
          </p>
        )}
        <button type="submit" disabled={isSubmitting} className="ou-btn go full">{isSubmitting ? 'Saving…' : 'Save the new password'}</button>
      </form>
    </AuthPage>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="ou" />}>
      <ResetPasswordInner />
    </Suspense>
  );
}
