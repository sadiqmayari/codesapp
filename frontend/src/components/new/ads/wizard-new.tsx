'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check } from 'lucide-react';

/**
 * New design: the frame of the "new ad" steps. Each builder hands over its own
 * form blocks, preview and checks; this only decides what is on screen.
 */
export function WizardShell({
  platform, saved, error, accounts, accountId, setAccountId, steps, step, setStep, forms, side, checks, showChecks, canCreate, createLabel, onCreate, children,
}: {
  platform: string;
  saved: 'idle' | 'saving' | 'saved';
  error: string | null;
  accounts: Array<{ id: number; name: string | null }>;
  accountId: number | null;
  setAccountId: (id: number) => void;
  steps: Array<{ label: string; done?: boolean }>;
  step: number;
  setStep: (i: number) => void;
  forms: ReactNode[];
  side: ReactNode;
  checks: Array<{ label: string; ok: boolean; go?: () => void }>;
  showChecks?: boolean;
  canCreate: boolean;
  createLabel: string;
  onCreate: () => void;
  children?: ReactNode;
}) {
  const last = steps.length - 1;
  const onCheck = step >= last;
  const left = checks.filter((c) => !c.ok).length;
  const top = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  // A new step starts at its top, not where the last one was left.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    top.current?.scrollIntoView({ block: 'start' });
  }, [step]);
  return (
    <div ref={top} className="nka-wiz" data-nka="builder wizard" data-check={onCheck ? 'true' : 'false'}>
      {children}
      <div className="nka-row nka-wiz-head">
        <Link href="/growth/campaigns" aria-label="Back to campaigns" className="nka-ib"><ArrowLeft size={20} /></Link>
        <div className="nka-grow">
          <h2 className="nka-sheet-t">New {platform} ad</h2>
          <div className="nka-sm nka-muted">
            It is created switched off. Nothing is spent until you turn it on.
            {saved === 'saving' ? ' Saving your draft…' : saved === 'saved' ? ' Draft saved.' : ''}
          </div>
        </div>
      </div>
      {accounts.length > 1 && (
        <select className="nka-chip" aria-label="Ad account" value={accountId ?? ''} onChange={(e) => setAccountId(Number(e.target.value))}>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      )}
      {error && <div className="nka-note nka-stop">{error}</div>}

      <ol className="nka-wiz-steps" aria-label="Steps">
        {steps.map((s, i) => (
          <li key={s.label} data-state={i < step ? 'done' : i === step ? 'now' : 'todo'}>
            <button type="button" aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}>
              <i>{s.done ? <Check size={14} /> : i + 1}</i>
              <span>{s.label}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="nka-sm nka-muted nka-wiz-count">Step {step + 1} of {steps.length}: {steps[Math.min(step, last)].label}</div>

      <div className="nka-wiz-body">
        <div className="nka-wiz-main">
          {onCheck ? (
            <section className="nk-card">
              <div className="nk-card-h"><h2>Before you create it</h2></div>
              <p className="nka-say">{left === 0 ? 'Everything needed is filled in.' : `${left} thing${left === 1 ? ' is' : 's are'} still missing.`}</p>
              {showChecks && (
                <ul className="nka-list" style={{ marginTop: 6 }}>
                  {checks.map((c) => (
                    <li key={c.label} className="nka-item">
                      <button type="button" className="nka-row nka-between nka-toggle" onClick={c.go} disabled={!c.go}>
                        <span className="nka-xname nka-grow" style={{ fontWeight: 600 }}>{c.label}</span>
                        <span className={`nka-tag ${c.ok ? 'go' : 'wait'}`}>{c.ok ? 'Done' : 'Missing'}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : forms[step]}
        </div>
        <div className="nka-wiz-side">{side}</div>
      </div>

      <div className="nka-wiz-bar">
        <button type="button" className="nka-btn" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
        {onCheck ? (
          <button type="button" className="nka-btn go nka-grow" disabled={!canCreate} onClick={onCreate}>{createLabel}</button>
        ) : (
          <button type="button" className="nka-btn ink nka-grow" onClick={() => setStep(step + 1)}>Next: {steps[step + 1].label}</button>
        )}
      </div>
    </div>
  );
}
