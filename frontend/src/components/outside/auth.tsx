'use client';

/** Frame and fields of the sign-in and account pages. Forms stay in each page. */
import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { forwardRef } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { OuLogo } from './frame';
import { StageSide } from './stage';

export function AuthPage({ title, sub, children, side }: { title: string; sub?: ReactNode; children: ReactNode; side?: ReactNode }) {
  return (
    <main className="ou ou-auth">
      <div className="ou-a1">
        <header className="ou-top"><OuLogo /></header>
        <div className="ou-form">
          <h1>{title}</h1>
          {sub ? <p className="ou-sub">{sub}</p> : null}
          {children}
        </div>
        <p className="ou-by">A <a href="https://codentra.pk" target="_blank" rel="noopener noreferrer">Codentra</a> product</p>
      </div>
      <aside className="ou-a2">{side ?? <StageSide />}</aside>
    </main>
  );
}

type Props = InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; error?: string; hint?: string };

/** Label + input + error. Spreads react-hook-form's register() (ref included). */
export const TextField = forwardRef<HTMLInputElement, Props>(function TextField({ id, label, error, hint, type, ...rest }, ref) {
  const [show, setShow] = useState(false);
  const pw = type === 'password';
  return (
    <div className="ou-fld">
      <label htmlFor={id}>{label}</label>
      <div className={`ou-inp ${error ? 'bad' : ''}`}>
        <input id={id} ref={ref} type={pw && show ? 'text' : type} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined} {...rest} />
        {pw ? <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={21} /> : <Eye size={21} />}</button> : null}
      </div>
      {error ? <p id={`${id}-err`} className="ou-err">{error}</p> : hint ? <p id={`${id}-hint`} className="ou-hint">{hint}</p> : null}
    </div>
  );
});

/** What happens after creating a workspace. */
export function NextSteps({ now }: { now: number }) {
  const steps: Array<[string, string]> = [
    ['Confirm your email', 'Open the link we send you. It works for 24 hours.'],
    ['We look at your workspace', 'Usually within one working day. We email you when it is on.'],
    ['Connect WhatsApp and your store', 'The setup guide goes with you, step by step.'],
    ['Book your first order', 'With your own courier accounts and rates.'],
  ];
  return <ol className="ou-next">{steps.map(([t, s], i) => <li key={t} data-now={i === now || undefined}><span><b>{t}</b><span>{s}</span></span></li>)}</ol>;
}
