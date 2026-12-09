'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Circle, X } from 'lucide-react';
import { Card } from '@/components/ui/card';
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

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold text-ink">Getting started</div>
          <div className="text-xs text-muted">{doneCount} of {steps.length} done</div>
        </div>
        <button onClick={dismiss} className="rounded-lg p-1.5 text-muted hover:bg-sunken hover:text-ink" aria-label="Hide getting started">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken">
        <div className="h-full bg-brand-500 transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2">
        {steps.map((s) => (
          <li key={s.title} className="flex gap-2.5">
            {s.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted" />}
            <span className="min-w-0">
              <span className={s.done ? 'block text-sm font-semibold text-muted line-through' : 'block text-sm font-semibold text-ink'}>
                {s.href && !s.done ? <Link href={s.href} className="hover:text-brand-700">{s.title}</Link> : s.title}
              </span>
              <span className="text-xs text-muted">{s.text}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
