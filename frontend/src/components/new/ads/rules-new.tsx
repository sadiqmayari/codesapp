'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown, Play, Trash2, Undo2 } from 'lucide-react';
import { fmtDateTime } from '@/lib/utils';
import type { NumberMode } from '@/lib/format-number';
import { Switch } from '@/components/ui/switch';
import { ExploreTable, ProposalCard } from '@/components/growth/ask-results';
import type { CompiledRule, GrowthRule, Playbook, PlaybookRun, PlaybookSchedule, PlaybookStep, PlaybookTemplate, RuleEvent } from '@/lib/growth';
import { ACTION_LABEL, describePatch, type ChangeLogRow, type EntityPatch } from '@/lib/growth-manage';

/**
 * New design: Rules, Playbooks and Activity. The pages keep every request and
 * every piece of state; these only draw what they are handed.
 */

function Loading() {
  return <div className="nk-skel" style={{ height: 120 }} />;
}
function Nothing({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="nka-nothing">
      <b>{title}</b>
      <span>{hint}</span>
    </div>
  );
}
function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: Array<[T, string]>; label: string }) {
  return (
    <div className="nk-seg" role="group" aria-label={label}>
      {options.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ rules */

export interface RulesVm {
  mode: NumberMode;
  cur: string | null;
  storeScoped: boolean;
  examples: string[];
  everyOptions: Array<[number, string]>;
  repeatOptions: Array<[number, string]>;
  text: string;
  setText: (v: string) => void;
  compiling: boolean;
  compile: () => void;
  draft: CompiledRule | null;
  cancelDraft: () => void;
  name: string;
  setName: (v: string) => void;
  every: number;
  setEvery: (v: number) => void;
  repeat: number;
  setRepeat: (v: number) => void;
  email: boolean;
  setEmail: (v: boolean) => void;
  saving: boolean;
  save: () => void;
  rules: GrowthRule[] | null;
  events: { open: number; rows: RuleEvent[] } | null;
  evTab: 'open' | 'all';
  setEvTab: (v: 'open' | 'all') => void;
  setEnabled: (r: GrowthRule, on: boolean) => void;
  setEvery2: (r: GrowthRule, min: number) => void;
  run: (r: GrowthRule) => void;
  running: number | null;
  askDelete: (r: GrowthRule) => void;
  setEventStatus: (ev: RuleEvent, status: RuleEvent['status']) => void;
}

export function RulesNew({ vm }: { vm: RulesVm }) {
  const open = vm.events?.open ?? 0;
  const on = (vm.rules ?? []).filter((r) => r.enabled).length;
  return (
    <div className="nka-stack" data-nka="rules">
      <p className="nka-say">
        {vm.rules == null
          ? 'Rules watch your numbers for you.'
          : vm.rules.length === 0
            ? 'No rules yet. Write one below, the way you would tell a teammate.'
            : `${on} of ${vm.rules.length} rule${vm.rules.length === 1 ? ' is' : 's are'} watching. ${open ? `${open} alert${open === 1 ? ' waits' : 's wait'} for you.` : 'Nothing waits for you.'}`}
      </p>

      <div className="nka-two">
        <section className="nk-card">
          <div className="nk-card-h">
            <h2>What your rules found</h2>
            <Seg value={vm.evTab} onChange={vm.setEvTab} label="Which alerts" options={[['open', open ? `Waiting (${open})` : 'Waiting'], ['all', 'All']]} />
          </div>
          {!vm.events ? <Loading /> : vm.events.rows.length === 0 ? (
            <Nothing title={vm.evTab === 'open' ? 'Nothing waiting' : 'No alerts yet'} hint="When a rule matches, it shows up here." />
          ) : (
            <ul className="nka-stack">
              {vm.events.rows.map((ev) => (
                <li key={ev.id} className="nka-alert">
                  <div className="nka-row nka-between nka-wrap">
                    <div className="nka-grow">
                      <b className="nka-xname">{ev.ruleName}</b>
                      <div className="nka-sm nka-muted">{fmtDateTime(ev.firedAt)} · {ev.matched} {ev.matched === 1 ? 'match' : 'matches'}</div>
                    </div>
                    {ev.status === 'open'
                      ? <button type="button" className="nka-btn quiet" onClick={() => vm.setEventStatus(ev, 'dismissed')}>Dismiss</button>
                      : <span className="nka-tag">{ev.status === 'published' ? 'Published' : 'Dismissed'}</span>}
                  </div>
                  <ExploreTable data={ev.result} mode={vm.mode} maxRows={6} />
                  {ev.proposal && ev.status === 'open' && (
                    <ProposalCard proposal={ev.proposal} currency={vm.cur} mode={vm.mode} onPublished={() => vm.setEventStatus(ev, 'published')} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="nk-card">
          <div className="nk-card-h"><h2>Write a rule</h2></div>
          <p className="nka-sm nka-muted">It only tells you, or suggests a change. Nothing on your ads changes until you press Publish.</p>
          <textarea
            className="nka-area"
            value={vm.text}
            onChange={(e) => vm.setText(e.target.value)}
            rows={3}
            maxLength={1000}
            aria-label="Your rule"
            placeholder="Pause any ad with ROAS below 1.2 once it has spent Rs 5,000 in the last 7 days"
          />
          <details className="nka-sub nka-eg">
            <summary><span className="nka-row nka-between"><span className="nka-lbl">Start from an example</span><ChevronDown size={18} /></span></summary>
            <ul className="nka-list">
              {vm.examples.map((x) => (
                <li key={x}><button type="button" className="nka-pick" onClick={() => vm.setText(x)}>{x}</button></li>
              ))}
            </ul>
          </details>
          {vm.storeScoped && <p className="nka-sm nka-muted">Only for the store picked above.</p>}

          {vm.draft && (
            <div className="nka-ai" style={{ marginTop: 12 }}>
              <div className="nka-lbl">How it was understood</div>
              {vm.draft.summary && <p className="nka-say" style={{ marginTop: 4 }}>{vm.draft.summary}</p>}
              <p className="nka-sm nka-muted" style={{ marginTop: 4 }}>Exact check: {vm.draft.described}</p>
              <p className="nka-sm" style={{ marginTop: 8, fontWeight: 700 }}>
                {vm.draft.preview.matched
                  ? `Right now this matches ${vm.draft.preview.matched} ${vm.draft.preview.matched === 1 ? 'row' : 'rows'}${vm.draft.preview.changes ? `. It would suggest ${vm.draft.preview.changes} change${vm.draft.preview.changes === 1 ? '' : 's'}` : ''}.`
                  : 'Nothing matches right now. It will tell you when something does.'}
              </p>
              {vm.draft.preview.matched > 0 && <ExploreTable data={vm.draft.preview.result} mode={vm.mode} maxRows={8} />}
              <div className="nka-form nka-form2" style={{ marginTop: 12 }}>
                <label><span>Name</span><input value={vm.name} onChange={(e) => vm.setName(e.target.value)} maxLength={120} /></label>
                <label><span>Check</span>
                  <select value={vm.every} onChange={(e) => vm.setEvery(Number(e.target.value))}>
                    {vm.everyOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <label><span>Remind again after</span>
                  <select value={vm.repeat} onChange={(e) => vm.setRepeat(Number(e.target.value))}>
                    {vm.repeatOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
              </div>
              <div className="nka-line"><span className="nka-grow">Also email owners and admins</span><Switch checked={vm.email} onChange={vm.setEmail} label="Email owners and admins" /></div>
            </div>
          )}

          <div className="nka-foot">
            {vm.draft ? (
              <>
                <button type="button" className="nka-btn" onClick={vm.cancelDraft}>Cancel</button>
                <button type="button" className="nka-btn go nka-grow" disabled={vm.saving} onClick={vm.save}>{vm.saving ? 'Saving…' : 'Save rule'}</button>
              </>
            ) : (
              <button type="button" className="nka-btn ink nka-grow" disabled={vm.compiling || vm.text.trim().length < 8} onClick={vm.compile}>
                {vm.compiling ? 'Reading your rule…' : 'Check this rule'}
              </button>
            )}
          </div>
        </section>
      </div>

      <section className="nk-card">
        <div className="nk-card-h"><h2>Your rules</h2></div>
        {!vm.rules ? <Loading /> : vm.rules.length === 0 ? (
          <Nothing title="No rules yet" hint="Write your first rule above." />
        ) : (
          <ul className="nka-list">
            {vm.rules.map((r) => (
              <li key={r.id} className="nka-item">
                <div className="nka-row">
                  <div className="nka-grow">
                    <b className="nka-xname">{r.name}</b>
                    <div className="nka-sm nka-muted">{r.described || r.summary || r.text}</div>
                  </div>
                  <span className="nka-sw"><Switch checked={r.enabled} onChange={(v) => vm.setEnabled(r, v)} label={`Rule ${r.name} on`} /></span>
                </div>
                <div className="nka-sm nka-muted" style={{ marginTop: 4 }}>
                  {r.lastCheckedAt ? `Checked ${fmtDateTime(r.lastCheckedAt)}${r.lastMatched != null ? ` · ${r.lastMatched} matching` : ''}` : 'Not checked yet'}
                  {r.lastFiredAt ? ` · last alert ${fmtDateTime(r.lastFiredAt)}` : ''}
                  {r.notifyEmail ? ' · email on' : ''}
                </div>
                {r.lastError && <div className="nka-sm nka-stop">{r.lastError}</div>}
                <div className="nka-row nka-wrap nka-acts">
                  <select className="nka-chip" value={r.checkEveryMin} onChange={(e) => vm.setEvery2(r, Number(e.target.value))} aria-label="How often">
                    {vm.everyOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  <button type="button" className="nka-btn" disabled={vm.running === r.id} onClick={() => vm.run(r)}><Play size={16} /> {vm.running === r.id ? 'Checking…' : 'Check now'}</button>
                  <button type="button" className="nka-ib" aria-label="Delete rule" onClick={() => vm.askDelete(r)}><Trash2 size={18} /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* -------------------------------------------------------------- playbooks */

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const STEP_WORD: Record<string, string> = { pause: 'suggests pausing', scale: 'suggests a budget change', alert: 'report' };

function ScheduleNew({ value, onChange }: { value: PlaybookSchedule; onChange: (s: PlaybookSchedule) => void }) {
  const hour = value.every === 'manual' ? 9 : value.hour;
  return (
    <div className="nka-row nka-wrap">
      <select className="nka-chip" value={value.every} aria-label="How often"
        onChange={(e) => {
          const every = e.target.value as PlaybookSchedule['every'];
          onChange(every === 'manual' ? { every } : every === 'daily' ? { every, hour } : { every, hour, dow: value.every === 'weekly' ? value.dow : 1 });
        }}>
        <option value="weekly">Every week</option>
        <option value="daily">Every day</option>
        <option value="manual">Only when I run it</option>
      </select>
      {value.every === 'weekly' && (
        <select className="nka-chip" value={value.dow} aria-label="Day" onChange={(e) => onChange({ ...value, dow: Number(e.target.value) })}>
          {DAYS.map((d, i) => <option key={d} value={i}>on {d}</option>)}
        </select>
      )}
      {value.every !== 'manual' && (
        <select className="nka-chip" value={value.hour} aria-label="Hour" onChange={(e) => onChange({ ...value, hour: Number(e.target.value) } as PlaybookSchedule)}>
          {HOURS.map((h) => <option key={h} value={h}>at {String(h).padStart(2, '0')}:00</option>)}
        </select>
      )}
    </div>
  );
}

function RunNew({ run, mode, cur, onStatus }: { run: PlaybookRun; mode: NumberMode; cur: string | null; onStatus: (s: PlaybookRun['status']) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="nka-alert">
      <div className="nka-row nka-between nka-wrap">
        <div className="nka-grow">
          <b className="nka-xname">{run.playbookName}</b>
          <div className="nka-sm nka-muted">{fmtDateTime(run.startedAt)} · {run.trigger === 'manual' ? 'run by hand' : 'on schedule'}</div>
        </div>
        {run.proposal && run.status !== 'open' && <span className="nka-tag">{run.status === 'published' ? 'Published' : 'Dismissed'}</span>}
        {run.proposal && run.status === 'open' && <button type="button" className="nka-btn quiet" onClick={() => onStatus('dismissed')}>Dismiss changes</button>}
      </div>
      {run.summary && <p className="nka-ai nka-say" style={{ marginTop: 8 }}>{run.summary}</p>}
      {run.proposal && run.status === 'open' && <ProposalCard proposal={run.proposal} currency={cur} mode={mode} onPublished={() => onStatus('published')} />}
      <button type="button" className="nka-btn quiet" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ marginTop: 6 }}>
        <ChevronDown size={18} style={{ transform: open ? 'rotate(180deg)' : undefined }} /> {open ? 'Hide' : 'Show'} the {run.steps.length} step{run.steps.length === 1 ? '' : 's'}
      </button>
      {open && (
        <ol className="nka-stack" style={{ marginTop: 6 }}>
          {run.steps.map((s, i) => (
            <li key={i}>
              <b className="nka-xname">{i + 1}. {s.title}</b>
              <div className="nka-sm nka-muted">{s.described}</div>
              {s.error ? (
                <div className="nka-sm nka-stop">Could not run: {s.error}</div>
              ) : !s.result || s.result.rows.length === 0 ? (
                <div className="nka-sm nka-muted">{s.isRule ? 'Nothing found.' : 'No data for this period.'}</div>
              ) : (
                <ExploreTable data={s.result} mode={mode} maxRows={10} />
              )}
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

export interface PlaybooksVm {
  mode: NumberMode;
  cur: string | null;
  storeScoped: boolean;
  templates: PlaybookTemplate[];
  templateKey: string | undefined;
  pickTemplate: (t: PlaybookTemplate) => void;
  text: string;
  setText: (v: string) => void;
  schedule: PlaybookSchedule;
  setSchedule: (s: PlaybookSchedule) => void;
  email: boolean;
  setEmail: (v: boolean) => void;
  compiling: boolean;
  compile: () => void;
  draft: { name: string; steps: PlaybookStep[]; skipped: string[] } | null;
  cancelDraft: () => void;
  name: string;
  setName: (v: string) => void;
  saving: boolean;
  save: () => void;
  list: Playbook[] | null;
  runs: PlaybookRun[] | null;
  running: number | null;
  setEnabled: (p: Playbook, on: boolean) => void;
  setScheduleOf: (p: Playbook, s: PlaybookSchedule) => void;
  run: (p: Playbook) => void;
  askDelete: (p: Playbook) => void;
  setRunStatus: (r: PlaybookRun, s: PlaybookRun['status']) => void;
}

export function PlaybooksNew({ vm }: { vm: PlaybooksVm }) {
  const waiting = (vm.runs ?? []).filter((r) => r.proposal && r.status === 'open').length;
  return (
    <div className="nka-stack" data-nka="playbooks">
      <p className="nka-say">
        {vm.list == null
          ? 'A playbook is a routine CodesApp runs for you.'
          : vm.list.length === 0
            ? 'No playbooks yet. Pick a ready-made one below, or write your own checks, one per line.'
            : `${vm.list.filter((p) => p.enabled).length} of ${vm.list.length} playbook${vm.list.length === 1 ? ' is' : 's are'} on. ${waiting ? `${waiting} report${waiting === 1 ? ' has' : 's have'} changes waiting for you.` : 'No changes wait for you.'}`}
      </p>

      <div className="nka-two">
        <section className="nk-card">
          <div className="nk-card-h"><h2>Reports</h2></div>
          {!vm.runs ? <Loading /> : vm.runs.length === 0 ? (
            <Nothing title="No reports yet" hint="Run a playbook, or wait for its time." />
          ) : (
            <ul className="nka-stack">{vm.runs.map((r) => <RunNew key={r.id} run={r} mode={vm.mode} cur={vm.cur} onStatus={(s) => vm.setRunStatus(r, s)} />)}</ul>
          )}
        </section>

        <section className="nk-card">
          <div className="nk-card-h"><h2>New playbook</h2></div>
          <p className="nka-sm nka-muted">Each run gives one report and one card of suggested changes. Nothing on your ads changes until you press Publish.</p>
          {vm.templates.length > 0 && (
            <div className="nka-side" role="group" aria-label="Ready-made playbooks" style={{ marginTop: 10 }}>
              {vm.templates.map((t) => (
                <button key={t.key} type="button" className="nka-chip" aria-pressed={vm.templateKey === t.key} onClick={() => vm.pickTemplate(t)}>{t.name}</button>
              ))}
            </div>
          )}
          <textarea
            className="nka-area"
            value={vm.text}
            onChange={(e) => vm.setText(e.target.value)}
            rows={6}
            maxLength={3000}
            aria-label="Steps, one per line"
            placeholder={'1. Ads with ROAS below 1 that spent at least 3,000 in the last 7 days. Suggest pausing them.\n2. Top 10 campaigns by net sales this week.'}
          />
          <div className="nka-lbl" style={{ marginTop: 10, marginBottom: 6 }}>When it runs</div>
          <ScheduleNew value={vm.schedule} onChange={vm.setSchedule} />
          <div className="nka-line"><span className="nka-grow">Email the report to owners and admins</span><Switch checked={vm.email} onChange={vm.setEmail} label="Email the report" /></div>
          {vm.storeScoped && <p className="nka-sm nka-muted">Only for the store picked above.</p>}

          {vm.draft && (
            <div className="nka-ai" style={{ marginTop: 12 }}>
              <div className="nka-lbl">The steps that will run</div>
              <ol className="nka-list">
                {vm.draft.steps.map((s, i) => (
                  <li key={i} className="nka-item">
                    <div className="nka-row nka-between nka-wrap">
                      <b className="nka-xname nka-grow">{i + 1}. {s.title}</b>
                      <span className="nka-tag">{s.spec.having.length ? STEP_WORD[s.spec.action.type] : 'report'}</span>
                    </div>
                    <div className="nka-sm nka-muted">{s.described}</div>
                  </li>
                ))}
              </ol>
              {vm.draft.skipped.length > 0 && <div className="nka-note wait" style={{ marginTop: 8 }}>Left out: {vm.draft.skipped.join(' · ')}</div>}
              <div className="nka-form nka-form1" style={{ marginTop: 12 }}>
                <label><span>Name</span><input value={vm.name} onChange={(e) => vm.setName(e.target.value)} maxLength={120} /></label>
              </div>
            </div>
          )}

          <div className="nka-foot">
            {vm.draft ? (
              <>
                <button type="button" className="nka-btn" onClick={vm.cancelDraft}>Cancel</button>
                <button type="button" className="nka-btn go nka-grow" disabled={vm.saving} onClick={vm.save}>{vm.saving ? 'Saving…' : 'Save playbook'}</button>
              </>
            ) : (
              <button type="button" className="nka-btn ink nka-grow" disabled={vm.compiling || vm.text.trim().length < 8} onClick={vm.compile}>
                {vm.compiling ? 'Reading your steps…' : 'Check these steps'}
              </button>
            )}
          </div>
        </section>
      </div>

      <section className="nk-card">
        <div className="nk-card-h"><h2>Your playbooks</h2></div>
        {!vm.list ? <Loading /> : vm.list.length === 0 ? (
          <Nothing title="No playbooks yet" hint="Start from a ready-made one above." />
        ) : (
          <ul className="nka-list">
            {vm.list.map((p) => (
              <li key={p.id} className="nka-item">
                <div className="nka-row">
                  <div className="nka-grow">
                    <b className="nka-xname">{p.name}</b>
                    <div className="nka-sm nka-muted">{p.steps.map((s) => s.title).join(' · ')}</div>
                  </div>
                  <span className="nka-sw"><Switch checked={p.enabled} onChange={(v) => vm.setEnabled(p, v)} label={`Playbook ${p.name} on`} /></span>
                </div>
                <div className="nka-sm nka-muted" style={{ marginTop: 4 }}>{p.lastRunAt ? `Last run ${fmtDateTime(p.lastRunAt)}` : 'Not run yet'}{p.notifyEmail ? ' · email on' : ''}</div>
                {p.lastError && <div className="nka-sm nka-stop">{p.lastError}</div>}
                <div className="nka-row nka-wrap nka-acts">
                  <ScheduleNew value={p.schedule} onChange={(s) => vm.setScheduleOf(p, s)} />
                  <button type="button" className="nka-btn" disabled={vm.running === p.id} onClick={() => vm.run(p)}><Play size={16} /> {vm.running === p.id ? 'Running…' : 'Run now'}</button>
                  <button type="button" className="nka-ib" aria-label="Delete playbook" onClick={() => vm.askDelete(p)}><Trash2 size={18} /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* --------------------------------------------------------------- activity */

export interface ActivityVm {
  rows: ChangeLogRow[] | null;
  err: string | null;
  batches: Array<[string, ChangeLogRow[]]>;
  /** In the currency of the ad account the change was made on. */
  fmtIn: (currency: string | null) => (v: number) => string;
  askUndo: (c: { batchId?: string; logId?: number; label: string }) => void;
}

const RESULT: Record<string, { label: string; tone: string }> = {
  ok: { label: 'Done', tone: 'go' },
  failed: { label: 'Failed', tone: 'stop' },
  pending: { label: 'Sending', tone: 'wait' },
};

export function ActivityNew({ vm }: { vm: ActivityVm }): ReactNode {
  const total = vm.rows?.length ?? 0;
  const failed = (vm.rows ?? []).filter((r) => r.result === 'failed').length;
  return (
    <div className="nka-stack" data-nka="activity">
      <p className="nka-say">
        {vm.rows == null && !vm.err
          ? 'Every change made to your ads from CodesApp is kept here.'
          : total === 0
            ? 'No changes yet. What you publish from Campaigns shows up here.'
            : `${total} change${total === 1 ? '' : 's'} so far${failed ? `, ${failed} did not go through` : ''}. Undo puts the old values back. Things that were created are paused, never deleted.`}
      </p>
      {vm.err && <div className="nka-note nka-stop">{vm.err}</div>}
      {!vm.rows && !vm.err && <Loading />}
      {vm.rows && vm.rows.length > 0 && (
        <ol className="nka-stack">
          {vm.batches.map(([k, list]) => {
            const head = list[list.length - 1];
            const undoable = list.filter((r) => r.canUndo);
            const isBatch = !!head.batchId && list.length > 1;
            return (
              <li key={k} className="nk-card">
                <div className="nka-row nka-between nka-wrap">
                  <div className="nka-grow">
                    <b className="nka-xname">{head.userName ?? 'Someone'}</b>
                    <div className="nka-sm nka-muted">{fmtDateTime(head.createdAt)}{isBatch ? ` · ${list.length} changes` : ''}</div>
                  </div>
                  {undoable.length > 0 && (
                    <button type="button" className="nka-btn"
                      onClick={() => vm.askUndo(isBatch ? { batchId: head.batchId!, label: `${undoable.length} changes` } : { logId: undoable[0].id, label: undoable[0].entityName ?? 'this change' })}>
                      <Undo2 size={16} /> {isBatch ? 'Undo all' : 'Undo'}
                    </button>
                  )}
                </div>
                <ul className="nka-list" style={{ marginTop: 6 }}>
                  {list.map((r) => {
                    const made = r.action === 'create' || r.action === 'duplicate';
                    const after = r.after ?? {};
                    const detail = made
                      ? `Paused · ${Object.entries(after).filter(([key]) => /Id$/.test(key) || key === 'newIds').map(([, v]) => String(v)).join(', ')}`
                      : describePatch(after as EntityPatch, vm.fmtIn(r.currency)).join(' · ');
                    const before = made ? '' : describePatch((r.before ?? {}) as EntityPatch, vm.fmtIn(r.currency)).join(' · ');
                    const res = RESULT[r.result] ?? RESULT.pending;
                    return (
                      <li key={r.id} className="nka-item">
                        <div className="nka-row nka-between">
                          <div className="nka-grow">
                            <b className="nka-xname">{ACTION_LABEL[r.action] ?? r.action}: {r.entityName ?? r.entityId}</b>
                            <div className="nka-sm nka-muted">{r.level === 'adset' ? 'Ad set' : r.level === 'ad' ? 'Ad' : 'Campaign'}</div>
                          </div>
                          {r.undoneAt ? <span className="nka-tag">Undone</span> : <span className={`nka-tag ${res.tone}`}>{res.label}</span>}
                        </div>
                        <div className="nka-change">
                          {before && <><s>{before}</s><span aria-hidden> → </span></>}
                          <b>{detail}</b>
                        </div>
                        {r.error && <div className="nka-sm nka-stop">{r.error}</div>}
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
