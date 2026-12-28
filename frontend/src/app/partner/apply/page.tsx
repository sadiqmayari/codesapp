'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AuthPage, TextField } from '@/components/outside/auth';
import { PartnerSide } from '@/components/partner/partner-side';
import '@/components/outside/pages.css';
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

export default function PartnerApplyPage() {
  const [f, setF] = useState(EMPTY);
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

  if (done) {
    return (
      <AuthPage title="Application sent" sub={done} side={<PartnerSide now={1} />}>
        <Link href="/partner/login" className="ou-btn ink full">Go to partner sign in</Link>
      </AuthPage>
    );
  }

  return (
    <AuthPage
      title="Become a CodesApp partner"
      sub="For agencies that set up WhatsApp, Shopify and orders for their clients. Manage them all from one place and earn on every invoice they pay."
      side={<PartnerSide now={0} />}
    >
      <form onSubmit={submit}>
        <TextField id="agency" label="Agency name" required value={f.agencyName} onChange={set('agencyName')} />
        <TextField id="name" label="Your name" required autoComplete="name" value={f.name} onChange={set('name')} />
        <TextField id="phone" label="Phone or WhatsApp" required type="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} />
        <TextField id="email" label="Work email" required type="email" autoComplete="email" value={f.email} onChange={set('email')} />
        <TextField id="password" label="Password for your partner portal" required minLength={8} type="password" autoComplete="new-password" hint="At least 8 characters. You sign in with it once we approve you." value={f.password} onChange={set('password')} />
        <div className="ou-fld">
          <label htmlFor="expected">Clients you could bring in the next 6 months</label>
          <div className="ou-inp">
            <select id="expected" value={f.expectedClients} onChange={set('expectedClients')}>
              <option value="">Not sure yet</option>
              <option value="1-5">1 to 5</option>
              <option value="6-20">6 to 20</option>
              <option value="21-50">21 to 50</option>
              <option value="50+">More than 50</option>
            </select>
          </div>
        </div>
        <TextField id="site" label="Website (optional)" placeholder="youragency.com" value={f.website} onChange={set('website')} />
        <TextField id="city" label="City (optional)" value={f.city} onChange={set('city')} />
        <div className="ou-fld">
          <label htmlFor="about">About your agency (optional)</label>
          <div className="ou-inp"><textarea id="about" rows={3} maxLength={2000} value={f.message} onChange={set('message')} placeholder="What you do, the kind of clients you work with" /></div>
        </div>
        {error && <p role="alert" className="ou-note stop">{error}</p>}
        <button type="submit" className="ou-btn go full" disabled={busy}>{busy ? 'Sending…' : 'Send application'}</button>
      </form>
      <p className="ou-mut ou-sm ou-inl">By applying you agree to our <Link href="/terms">terms</Link> and <Link href="/privacy">privacy policy</Link>.</p>
      <hr className="ou-hr" />
      <p className="ou-aside">Already a partner? <Link href="/partner/login">Sign in</Link></p>
      <div className="ou-phone"><PartnerSide now={0} /></div>
    </AuthPage>
  );
}
