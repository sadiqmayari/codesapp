'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, X } from 'lucide-react';
import { partnerTeam } from '@/lib/agency';

const copiedKey = (agencyId: number) => `ca_partner_link_copied:${agencyId}`;
const hiddenKey = (agencyId: number) => `ca_partner_onboarding_hidden:${agencyId}`;

/** Remember that the agency copied its signup link (onboarding step 1). */
export function markLinkCopied(agencyId: number) {
  try {
    localStorage.setItem(copiedKey(agencyId), '1');
    window.dispatchEvent(new Event('ca:partner-onboarding'));
  } catch {
    /* storage blocked */
  }
}

/**
 * First-run checklist for a new partner. Steps are derived from real data
 * (team size, clients, active clients) + the "link copied" flag. Hidden once
 * everything is done or the agency dismisses it.
 */
export function GettingStarted({
  agencyId,
  commissionPct,
  clients,
  activeClients,
}: {
  agencyId: number;
  commissionPct: number;
  clients: number;
  activeClients: number;
}) {
  const [copied, setCopied] = useState(false);
  const [hidden, setHidden] = useState(true);
  const [teamSize, setTeamSize] = useState<number | null>(null);

  useEffect(() => {
    const read = () => {
      try {
        setCopied(localStorage.getItem(copiedKey(agencyId)) === '1');
        setHidden(localStorage.getItem(hiddenKey(agencyId)) === '1');
      } catch {
        setHidden(false);
      }
    };
    read();
    window.addEventListener('ca:partner-onboarding', read);
    return () => window.removeEventListener('ca:partner-onboarding', read);
  }, [agencyId]);

  useEffect(() => {
    partnerTeam().then((t) => setTeamSize(t.length)).catch(() => setTeamSize(null));
  }, []);

  const steps = [
    { done: copied || clients > 0, title: 'Copy your signup link', text: 'Send it to a client. When they sign up with it, they join your list.' },
    { done: (teamSize ?? 0) > 1, title: 'Add your team (optional)', text: 'Give teammates their own sign-in.', href: '/partner/team' },
    { done: clients > 0, title: 'Your first client signs up', text: 'They show here straight away, marked “Waiting for approval”.' },
    { done: activeClients > 0, title: 'Your first client goes live', text: `CodesApp approves the workspace. From then on you earn ${commissionPct}% of every invoice they pay.` },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (hidden || doneCount === steps.length) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(hiddenKey(agencyId), '1');
    } catch {
      /* storage blocked */
    }
    setHidden(true);
  };

  const now = steps.findIndex((s) => !s.done);
  return (
    <section className="ou-card ou-start">
      <div className="ou-row">
        <span className="ou-grow"><h2>Getting started</h2><span className="ou-mut">{doneCount} of {steps.length} done</span></span>
        <button type="button" onClick={dismiss} className="ou-ib" aria-label="Hide getting started"><X size={20} /></button>
      </div>
      <ol>
        {steps.map((s, i) => (
          <li key={s.title} data-done={s.done || undefined} data-now={i === now || undefined}>
            <i aria-hidden="true">{s.done ? <Check size={13} strokeWidth={3.5} /> : null}</i>
            <span>
              <b>{s.href && !s.done ? <Link href={s.href}>{s.title}</Link> : s.title}{s.done ? <span className="ou-hide"> (done)</span> : null}</b>
              <span>{s.text}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
