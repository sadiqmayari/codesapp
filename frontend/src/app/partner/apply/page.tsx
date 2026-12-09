'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Eye, EyeOff, LayoutDashboard, Link2, Wallet } from 'lucide-react';
import { CodesAppLogo } from '@/components/brand/codesapp-logo';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { partnerApply, type PartnerApplicationInput } from '@/lib/agency';

const EMPTY: Required<PartnerApplicationInput> = {
  agencyName: '',
  name: '',
  email: '',
  phone: '',
  password: '',
  website: '',
  city: '',
  expectedClients: '',
  message: '',
};

const PERKS = [
  { icon: Link2, title: 'Your own signup link', text: 'Clients who sign up through it are added to your portal.' },
  { icon: LayoutDashboard, title: 'One portal for every client', text: 'Status, usage and invoices — and open any client’s workspace to help them.' },
  { icon: Wallet, title: 'Commission on every paid invoice', text: 'For as long as the client stays on CodesApp.' },
];

const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-ink focus:border-brand-500 focus:outline-none';

export default function PartnerApplyPage() {
  const [f, setF] = useState(EMPTY);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await partnerApply({
        ...f,
        website: f.website || undefined,
        city: f.city || undefined,
        expectedClients: f.expectedClients || undefined,
        message: f.message || undefined,
      });
      setDone(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.userMessage : 'Could not send your application. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-sunken">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link href="/" className="flex items-center gap-2">
            <CodesAppLogo size={26} />
            <span className="rounded-md bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">Partners</span>
          </Link>
          <Link href="/partner/login" className="text-sm font-semibold text-brand-700 hover:underline">Partner sign in</Link>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-[1fr_1.15fr]">
        <section className="space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">Become a CodesApp partner</h1>
            <p className="mt-2 text-muted">
              For agencies that set up WhatsApp, Shopify and order management for their clients. Bring them to CodesApp and manage them all from one place.
            </p>
          </div>
          <ul className="space-y-4">
            {PERKS.map((p) => (
              <li key={p.title} className="flex gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <p.icon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block font-semibold text-ink">{p.title}</span>
                  <span className="text-sm text-muted">{p.text}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">
            <div className="mb-1 font-semibold text-ink">How it works</div>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Apply here. It takes two minutes.</li>
              <li>We review it, usually within one working day, and set your commission.</li>
              <li>Sign in to your partner portal and share your signup link with clients.</li>
            </ol>
          </div>
        </section>

        <section>
          {done ? (
            <div className="enter rounded-xl border border-line bg-surface p-6 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-brand-600" />
              <h2 className="mt-3 text-lg font-bold text-ink">Application sent</h2>
              <p className="mt-1 text-sm text-muted">{done}</p>
              <Link href="/partner/login" className="mt-4 inline-block text-sm font-semibold text-brand-700 hover:underline">Go to partner sign in</Link>
            </div>
          ) : (
            <form onSubmit={submit} className="enter space-y-4 rounded-xl border border-line bg-surface p-6 shadow-sm">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm sm:col-span-2">
                  <span className="mb-1 block font-medium text-ink">Agency name</span>
                  <input required value={f.agencyName} onChange={set('agencyName')} className={field} />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-ink">Your name</span>
                  <input required autoComplete="name" value={f.name} onChange={set('name')} className={field} />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-ink">Phone / WhatsApp</span>
                  <input required type="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} className={field} />
                </label>
                <label className="block text-sm sm:col-span-2">
                  <span className="mb-1 block font-medium text-ink">Work email</span>
                  <input required type="email" autoComplete="email" value={f.email} onChange={set('email')} className={field} />
                </label>
                <label className="block text-sm sm:col-span-2">
                  <span className="mb-1 block font-medium text-ink">Password for your partner portal</span>
                  <div className="relative">
                    <input
                      required
                      minLength={8}
                      type={show ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={f.password}
                      onChange={set('password')}
                      className={`${field} pr-10`}
                    />
                    <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 right-0 flex items-center px-3 text-muted" aria-label={show ? 'Hide password' : 'Show password'}>
                      {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <span className="mt-1 block text-xs text-muted">At least 8 characters. You sign in with it once we approve you.</span>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-ink">Website <span className="font-normal text-muted">(optional)</span></span>
                  <input value={f.website} onChange={set('website')} placeholder="youragency.com" className={field} />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-ink">City <span className="font-normal text-muted">(optional)</span></span>
                  <input value={f.city} onChange={set('city')} className={field} />
                </label>
                <label className="block text-sm sm:col-span-2">
                  <span className="mb-1 block font-medium text-ink">Clients you could bring in the next 6 months</span>
                  <select value={f.expectedClients} onChange={set('expectedClients')} className={field}>
                    <option value="">Not sure yet</option>
                    <option value="1-5">1–5</option>
                    <option value="6-20">6–20</option>
                    <option value="21-50">21–50</option>
                    <option value="50+">More than 50</option>
                  </select>
                </label>
                <label className="block text-sm sm:col-span-2">
                  <span className="mb-1 block font-medium text-ink">Tell us about your agency <span className="font-normal text-muted">(optional)</span></span>
                  <textarea rows={3} maxLength={2000} value={f.message} onChange={set('message')} className={field} placeholder="What you do, the kind of clients you work with…" />
                </label>
              </div>
              {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
              <Button type="submit" loading={busy} className="w-full">Send application</Button>
              <p className="text-center text-xs text-muted">
                By applying you agree to our <Link href="/terms" className="underline">terms</Link> and <Link href="/privacy" className="underline">privacy policy</Link>.
              </p>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
