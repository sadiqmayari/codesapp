'use client';

// Broadcast builder, new design: write -> who -> check -> send, one question
// per page, the message always in view and the main button pinned at the
// bottom saying what happens. The page (app/(app)/broadcasts/new/page.tsx)
// owns every piece of state and every request; this file only draws.

import { useState } from 'react';
import { QuietDayNote } from '@/components/marketing-plan/quiet-day';
import { ArrowLeft, Check, Loader2, Search } from 'lucide-react';
import { AudienceBuilder, type AudienceValue } from '@/components/broadcasts/audience-builder';
import { parseToken, tokenFor, type FieldKind } from '@/lib/broadcast-utils';
import type { AudiencePreview, Template } from '@/lib/crm-types';
import { WaBubble, num, people } from './parts';

type StepIdx = 0 | 1 | 2 | 3;

const STEPS = ['Write', 'Who', 'Check', 'Send'] as const;
const QUESTIONS = [
  'What do you want to say?',
  'Who gets it?',
  'Is it right?',
  'When does it go?',
] as const;

const FIELD_OPTIONS: Array<{ value: FieldKind; label: string }> = [
  { value: 'text', label: 'Same words for everyone' },
  { value: 'name', label: "The person's name" },
  { value: 'phone', label: "The person's phone" },
  { value: 'email', label: "The person's email" },
  { value: 'custom', label: 'A saved field' },
];

const STATUS_WORD: Record<string, string> = {
  approved: 'Approved',
  pending: 'Waits at Meta',
  rejected: 'Meta said no',
  paused: 'Paused by Meta',
};

export interface BuilderNewProps {
  editId: number | null;
  step: StepIdx;
  setStep: (s: StepIdx) => void;
  saving: boolean;
  name: string;
  setName: (v: string) => void;
  templates: Template[];
  templateId: number | '';
  setTemplateId: (v: number | '') => void;
  template: Template | null;
  placeholders: number[];
  vars: Record<string, string>;
  setVar: (n: number, value: string) => void;
  setKind: (n: number, kind: FieldKind) => void;
  personalizationComplete: boolean;
  audience: AudienceValue;
  setAudience: (a: AudienceValue) => void;
  audienceOk: boolean;
  preview: AudiencePreview | null;
  previewing: boolean;
  testPhone: string;
  setTestPhone: (v: string) => void;
  testing: boolean;
  onTestSend: () => void;
  scheduleAt: string;
  setScheduleAt: (v: string) => void;
  onSaveDraft: () => void;
  onSendNow: () => void;
  onSchedule: () => void;
  onExit: () => void;
}

export function BroadcastBuilderNew(p: BuilderNewProps) {
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const [later, setLater] = useState(!!p.scheduleAt);

  const count = p.preview?.count ?? 0;
  // The count comes from the server. If it could not be read, say so in words.
  const who = p.preview ? people(count) : 'the people you picked';

  // What is still missing on each page (null = ready).
  const firstEmptyBlank = p.placeholders.find((n) => {
    const raw = p.vars[String(n)] ?? '';
    const { kind, customKey } = parseToken(raw);
    if (kind === 'custom') return customKey.trim().length === 0;
    if (kind === 'text') return raw.trim().length === 0;
    return false;
  });
  const missing = (s: StepIdx): string | null => {
    if (s === 0) {
      if (!p.name.trim()) return 'Give it a name';
      if (!p.templateId) return 'Pick a message';
      if (!p.personalizationComplete)
        return firstEmptyBlank != null ? `Fill blank ${firstEmptyBlank}` : 'Fill every blank';
    }
    if (s === 1) {
      if (!p.audienceOk) return 'Pick who gets it';
      if (p.previewing) return 'Counting people';
      if (p.preview && count === 0) return 'Nobody matches yet';
    }
    return null;
  };
  const firstMissing = (upTo: StepIdx): string | null => {
    for (let i = 0; i <= upTo; i += 1) {
      const m = missing(i as StepIdx);
      if (m) return m;
    }
    return null;
  };

  const here = missing(p.step);
  const goNext = () => {
    if (here) return;
    setPicking(false);
    p.setStep(Math.min(3, p.step + 1) as StepIdx);
  };
  const canOpen = (i: number) => i <= p.step || firstMissing((i - 1) as StepIdx) === null;

  // The pinned button: says what happens, or what is missing.
  let mainLabel: string;
  let mainDisabled = p.saving;
  let mainAction: () => void = goNext;
  let mainTone = 'ink';
  if (p.step === 0) {
    mainLabel = here ?? 'Next: who gets it';
  } else if (p.step === 1) {
    mainLabel = here ?? `Next: check it for ${who}`;
  } else if (p.step === 2) {
    mainLabel = firstMissing(1) ?? 'Next: when it goes';
    if (firstMissing(1)) mainDisabled = true;
  } else {
    const gap = firstMissing(1);
    if (gap) {
      mainLabel = gap;
      mainDisabled = true;
    } else if (later) {
      mainLabel = p.scheduleAt ? `Plan it for ${who}` : 'Pick a day and time';
      mainAction = p.onSchedule;
      if (!p.scheduleAt) mainDisabled = true;
      mainTone = 'go';
    } else {
      mainLabel = `Send to ${who}`;
      mainAction = p.onSendNow;
      mainTone = 'go';
    }
  }
  if (here && p.step < 2) mainDisabled = true;

  const query = q.trim().toLowerCase();
  const match = (t: Template) => !query || t.name.toLowerCase().includes(query);
  const approved = p.templates.filter((t) => t.status === 'approved' && match(t));
  const others = p.templates.filter((t) => t.status !== 'approved' && match(t));
  const showPicker = !p.template || picking;

  const pickList = (list: Template[]) => (
    <div className="nkg-pick">
      {list.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={t.id === p.templateId}
          onClick={() => {
            p.setTemplateId(t.id);
            setPicking(false);
          }}
        >
          <span className="nkg-row">
            <b className="nkg-grow">{t.name}</b>
            {t.status !== 'approved' && (
              <span className="nkg-tag wait">{STATUS_WORD[t.status] ?? t.status}</span>
            )}
            <span className={`nkg-ck${t.id === p.templateId ? ' on' : ''}`}>
              <Check size={15} />
            </span>
          </span>
          <WaBubble template={t} bare clamp />
        </button>
      ))}
    </div>
  );

  return (
    <div className="nk-page nkg-page">
      <div className="nkg-row">
        <button type="button" className="nkg-icon" onClick={p.onExit} aria-label="Back to broadcasts">
          <ArrowLeft size={20} />
        </button>
        <span className="nk-muted nk-sm nkg-grow">
          {p.editId ? 'Change a broadcast' : 'New broadcast'}
        </span>
      </div>

      <div className="nkg-steps">
        {STEPS.map((label, i) => (
          <button
            key={label}
            type="button"
            data-state={i < p.step ? 'done' : i === p.step ? 'now' : undefined}
            aria-current={i === p.step ? 'step' : undefined}
            disabled={!canOpen(i)}
            onClick={() => canOpen(i) && p.setStep(i as StepIdx)}
          >
            {label}
          </button>
        ))}
      </div>

      <h1 className="nkg-q">{QUESTIONS[p.step]}</h1>

      <div className="nkg-build">
        <aside className="nkg-prev" aria-label="What the customer sees">
          <header>
            <span>What they see</span>
            {p.template && <span>{p.template.name}</span>}
          </header>
          {p.template ? (
            <WaBubble template={p.template} variables={p.vars} />
          ) : (
            <p className="nk-muted nk-sm" style={{ padding: '10px 12px 14px' }}>
              Pick a message and it shows here.
            </p>
          )}
        </aside>

        <div className="nk-stack">
          {/* ------------------------------------------------ write */}
          {p.step === 0 && (
            <>
              <label className="nkg-field">
                <span>Name, only you see it</span>
                <input
                  className="nkg-inp"
                  value={p.name}
                  onChange={(e) => p.setName(e.target.value)}
                  placeholder="Like: Friday sale"
                />
              </label>

              {!showPicker && p.template && (
                <section className="nk-card">
                  <div className="nkg-row">
                    <span className="nkg-grow">
                      <b style={{ display: 'block', overflowWrap: 'anywhere' }}>{p.template.name}</b>
                      <small className="nk-muted nk-sm">
                        {STATUS_WORD[p.template.status] ?? p.template.status}
                      </small>
                    </span>
                    <button type="button" className="nkg-btn" onClick={() => setPicking(true)}>
                      Change
                    </button>
                  </div>
                  {p.template.status !== 'approved' && (
                    <p className="nkg-note wait" style={{ marginTop: 12 }}>
                      Meta has not approved this message. It may fail to send until they do.
                    </p>
                  )}
                </section>
              )}

              {!showPicker && p.template && (
                <section className="nk-card">
                  <div className="nk-card-h">
                    <h2>Blanks in this message</h2>
                  </div>
                  {p.placeholders.length === 0 ? (
                    <p className="nk-muted">No blanks. Everyone gets the same words.</p>
                  ) : (
                    <div className="nk-stack">
                      {p.placeholders.map((n) => {
                        const raw = p.vars[String(n)] ?? '';
                        const { kind, customKey } = parseToken(raw);
                        return (
                          <div key={n} className="nk-stack" style={{ gap: 8 }}>
                            <label className="nkg-field">
                              <span>
                                <span className="nkg-bl">blank {n}</span> gets
                              </span>
                              <select
                                className="nkg-inp"
                                value={kind}
                                onChange={(e) => p.setKind(n, e.target.value as FieldKind)}
                              >
                                {FIELD_OPTIONS.map((o) => (
                                  <option key={o.value} value={o.value}>
                                    {o.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            {kind === 'text' && (
                              <input
                                className="nkg-inp"
                                value={raw}
                                onChange={(e) => p.setVar(n, e.target.value)}
                                placeholder="Words everyone gets"
                                aria-label={`Words for blank ${n}`}
                              />
                            )}
                            {kind === 'custom' && (
                              <input
                                className="nkg-inp"
                                value={customKey}
                                onChange={(e) => p.setVar(n, tokenFor('custom', e.target.value))}
                                placeholder="Field key, like order_id"
                                aria-label={`Saved field for blank ${n}`}
                              />
                            )}
                          </div>
                        );
                      })}
                      <p className="nk-muted nk-sm">
                        A name, phone, email or saved field is filled in for each person.
                      </p>
                    </div>
                  )}
                </section>
              )}

              {showPicker && (
                <>
                  <div className="nkg-sec">
                    <h2>Pick a message Meta approved</h2>
                    {p.template && (
                      <button type="button" className="nkg-btn quiet" onClick={() => setPicking(false)}>
                        Keep mine
                      </button>
                    )}
                  </div>
                  {p.templates.length > 8 && (
                    <label className="nkg-row" style={{ position: 'relative' }}>
                      <Search size={18} style={{ position: 'absolute', left: 12, color: 'var(--nf-muted)' }} />
                      <input
                        className="nkg-inp"
                        style={{ paddingLeft: 38 }}
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Find a message"
                        aria-label="Find a message"
                      />
                    </label>
                  )}
                  {p.templates.length === 0 ? (
                    <p className="nkg-note">
                      No messages yet. Write one under Approved messages and wait for Meta to say yes.
                    </p>
                  ) : approved.length === 0 && others.length === 0 ? (
                    <p className="nkg-note">Nothing matches that name.</p>
                  ) : (
                    <>
                      {approved.length > 0 && pickList(approved)}
                      {others.length > 0 && (
                        <>
                          <div className="nkg-sec">
                            <h2>Not approved, may not send</h2>
                          </div>
                          {pickList(others)}
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </>
          )}

          {/* -------------------------------------------------- who */}
          {p.step === 1 && (
            <>
              <section className="nk-card nkg-legacy">
                <AudienceBuilder value={p.audience} onChange={p.setAudience} />
              </section>
              <section className="nk-card">
                {p.previewing ? (
                  <span className="nkg-row nk-muted">
                    <Loader2 size={18} className="animate-spin" /> Counting people
                  </span>
                ) : p.preview ? (
                  <div className="nkg-cnt">
                    <span className="nk-code">{num(count)}</span>
                    <span>
                      <b style={{ display: 'block' }}>{count === 1 ? 'person gets this' : 'people get this'}</b>
                      {p.preview.sample.length > 0 && (
                        <small className="nk-muted nk-sm">
                          Like{' '}
                          {p.preview.sample
                            .slice(0, 3)
                            .map((c) => c.name || c.phone)
                            .join(', ')}
                        </small>
                      )}
                    </span>
                  </div>
                ) : (
                  <p className="nk-muted">Pick who gets it and the count shows here.</p>
                )}
                <p className="nk-muted nk-sm" style={{ marginTop: 10 }}>
                  Blocked people and people who said stop are left out.
                </p>
              </section>
            </>
          )}

          {/* ------------------------------------------------ check */}
          {p.step === 2 && (
            <>
              <section className="nk-card nk-flush nkg-kv">
                <div>
                  <span>Name</span>
                  <span>{p.name}</span>
                </div>
                <div>
                  <span>Message</span>
                  <span>
                    {p.template?.name}
                    {p.template && p.template.status !== 'approved'
                      ? ` (${STATUS_WORD[p.template.status] ?? p.template.status})`
                      : ''}
                  </span>
                </div>
                <div>
                  <span>Who</span>
                  <span>{p.previewing ? 'Counting' : who}</span>
                </div>
                <div>
                  <span>Blanks</span>
                  <span>
                    {p.placeholders.length === 0 ? 'None' : `${p.placeholders.length} filled`}
                  </span>
                </div>
              </section>
              {p.template && p.template.status !== 'approved' && (
                <p className="nkg-note wait">
                  Meta has not approved this message. It may fail to send until they do.
                </p>
              )}
              <section className="nk-card">
                <div className="nk-card-h">
                  <h2>Try it on your own phone</h2>
                </div>
                <p className="nk-muted nk-sm" style={{ marginBottom: 10 }}>
                  Sends one real message to the number you type. It does not count in the results.
                </p>
                <div className="nkg-row nkg-wrap">
                  <input
                    className="nkg-inp nkg-grow"
                    style={{ flexBasis: 180 }}
                    value={p.testPhone}
                    onChange={(e) => p.setTestPhone(e.target.value)}
                    placeholder="Your WhatsApp number"
                    inputMode="tel"
                    aria-label="Your WhatsApp number"
                  />
                  <button type="button" className="nkg-btn" onClick={p.onTestSend} disabled={p.testing}>
                    {p.testing && <Loader2 size={16} className="animate-spin" />}
                    Send a test
                  </button>
                </div>
              </section>
            </>
          )}

          {/* ------------------------------------------------- send */}
          {p.step === 3 && (
            <>
              <div className="nk-stack" role="radiogroup" aria-label="When does it go">
                <button
                  type="button"
                  role="radio"
                  aria-checked={!later}
                  className="nkg-opt"
                  onClick={() => setLater(false)}
                >
                  <span className={`nkg-ck${!later ? ' on' : ''}`}>
                    <Check size={15} />
                  </span>
                  <span>
                    <b>Now</b>
                    <small>Starts going out as soon as you press send.</small>
                  </span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={later}
                  className="nkg-opt"
                  onClick={() => setLater(true)}
                >
                  <span className={`nkg-ck${later ? ' on' : ''}`}>
                    <Check size={15} />
                  </span>
                  <span>
                    <b>Later</b>
                    <small>Pick a day and time. You can stop it before then.</small>
                  </span>
                </button>
              </div>
              {later && (
                <label className="nkg-field">
                  <span>Day and time, on this device&apos;s clock</span>
                  <input
                    type="datetime-local"
                    className="nkg-inp"
                    value={p.scheduleAt}
                    onChange={(e) => p.setScheduleAt(e.target.value)}
                  />
                  <QuietDayNote at={p.scheduleAt} />
                </label>
              )}
              <button type="button" className="nkg-btn" onClick={p.onSaveDraft} disabled={p.saving}>
                Keep as a draft, send later
              </button>
            </>
          )}
        </div>
      </div>

      <div className="nkg-foot keep">
        {p.step > 0 && (
          <button
            type="button"
            className="nkg-btn nkg-fit"
            onClick={() => p.setStep(Math.max(0, p.step - 1) as StepIdx)}
            disabled={p.saving}
          >
            Back
          </button>
        )}
        <button
          type="button"
          className={`nkg-btn big ${mainTone}`}
          onClick={mainAction}
          disabled={mainDisabled}
        >
          {p.saving && <Loader2 size={18} className="animate-spin" />}
          {mainLabel}
        </button>
      </div>
    </div>
  );
}
