'use client';

import { useCallback, useEffect, useState } from 'react';
import { BellRing, Play, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { cn, fmtDateTime } from '@/lib/utils';
import { ApiError } from '@/lib/api';
import { useToast } from '@/components/toast';
import { useSocket } from '@/context/socket-context';
import { ConfirmDialog } from '@/components/ui/modal';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Panel } from '@/components/growth/ui';
import { useGrowth } from '@/components/growth/growth-filters';
import { useBaseCurrency } from '@/components/growth/insights';
import { ExploreTable, ProposalCard } from '@/components/growth/ask-results';
import { useDesign } from '@/lib/design';
import { RulesNew } from '@/components/new/ads/rules-new';
import { growthRulesApi, type CompiledRule, type GrowthRule, type RuleEvent } from '@/lib/growth';

const EXAMPLES = [
  'Pause any ad with ROAS below 1.2 once it has spent Rs 5,000 in the last 7 days',
  'Tell me when a city\'s return rate goes above 25% in the last 14 days with at least 20 orders',
  'Raise the budget 20% on campaigns with ROAS above 3 and more than 30 orders in the last 7 days',
  'Warn me when today\'s ad spend passes Rs 50,000',
];
const EVERY: Array<[number, string]> = [[60, 'Every hour'], [240, 'Every 4 hours'], [720, 'Twice a day'], [1440, 'Once a day']];
const REPEAT: Array<[number, string]> = [[6, '6 hours'], [24, '1 day'], [72, '3 days'], [168, '7 days']];

const selectCls = 'rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink';
const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.userMessage : fallback);

/** Growth → Rules: write a rule in plain words; CodesApp checks it on a schedule and alerts or suggests a change. */
export default function GrowthRulesPage() {
  const { mode, filters } = useGrowth();
  const cur = useBaseCurrency();
  const toast = useToast();
  const { on } = useSocket();
  const isNew = useDesign() === 'new';

  const [text, setText] = useState('');
  const [compiling, setCompiling] = useState(false);
  const [draft, setDraft] = useState<CompiledRule | null>(null);
  const [name, setName] = useState('');
  const [every, setEvery] = useState(240);
  const [repeat, setRepeat] = useState(24);
  const [email, setEmail] = useState(false);
  const [saving, setSaving] = useState(false);

  const [rules, setRules] = useState<GrowthRule[] | null>(null);
  const [events, setEvents] = useState<{ open: number; rows: RuleEvent[] } | null>(null);
  const [evTab, setEvTab] = useState<'open' | 'all'>('open');
  const [del, setDel] = useState<GrowthRule | null>(null);
  const [running, setRunning] = useState<number | null>(null);

  const loadRules = useCallback(() => {
    growthRulesApi.list().then(setRules).catch((e) => toast.error(errMsg(e, 'Could not load your rules.')));
  }, [toast]);
  const loadEvents = useCallback(() => {
    growthRulesApi.events(evTab === 'open' ? 'open' : undefined).then(setEvents).catch(() => setEvents({ open: 0, rows: [] }));
  }, [evTab]);
  useEffect(loadRules, [loadRules]);
  useEffect(loadEvents, [loadEvents]);
  useEffect(() => on('growth.rule', () => { loadEvents(); loadRules(); }), [on, loadEvents, loadRules]);

  const compile = async () => {
    setCompiling(true);
    setDraft(null);
    try {
      const d = await growthRulesApi.compile(text, filters.storeId ?? undefined);
      setDraft(d);
      setName(d.name);
    } catch (e) {
      toast.error(errMsg(e, 'Could not read that rule. Try again.'));
    } finally {
      setCompiling(false);
    }
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await growthRulesApi.create({
        name: name.trim() || draft.name, text, summary: draft.summary, spec: draft.spec,
        storeId: filters.storeId ?? null, checkEveryMin: every, cooldownHours: repeat, notifyEmail: email,
      });
      toast.success('Rule saved — CodesApp will check it on schedule');
      setDraft(null);
      setText('');
      loadRules();
    } catch (e) {
      toast.error(errMsg(e, 'Could not save the rule.'));
    } finally {
      setSaving(false);
    }
  };

  const patch = async (r: GrowthRule, body: Parameters<typeof growthRulesApi.update>[1]) => {
    setRules((list) => list?.map((x) => (x.id === r.id ? { ...x, ...body } : x)) ?? null);
    try {
      await growthRulesApi.update(r.id, body);
    } catch (e) {
      toast.error(errMsg(e, 'Could not update the rule.'));
      loadRules();
    }
  };

  const run = async (r: GrowthRule) => {
    setRunning(r.id);
    try {
      const res = await growthRulesApi.run(r.id);
      if (res.error) toast.error(res.error);
      else toast.info(res.matched ? `Matched ${res.matched} ${res.matched === 1 ? 'row' : 'rows'} — see Alerts` : 'Nothing matches right now');
      loadRules();
      loadEvents();
    } catch (e) {
      toast.error(errMsg(e, 'Could not run the rule.'));
    } finally {
      setRunning(null);
    }
  };

  const remove = async () => {
    if (!del) return;
    try {
      await growthRulesApi.remove(del.id);
      toast.success('Rule deleted');
      setDel(null);
      loadRules();
      loadEvents();
    } catch (e) {
      toast.error(errMsg(e, 'Could not delete the rule.'));
    }
  };

  const setEventStatus = async (ev: RuleEvent, status: RuleEvent['status']) => {
    try {
      await growthRulesApi.setEvent(ev.id, status);
      loadEvents();
    } catch (e) {
      toast.error(errMsg(e, 'Could not update the alert.'));
    }
  };

  const confirmEl = (
    <ConfirmDialog
      open={!!del}
      title="Delete this rule?"
      message={`"${del?.name ?? ''}" and its alerts will be removed.`}
      confirmLabel="Delete"
      danger
      onConfirm={remove}
      onCancel={() => setDel(null)}
    />
  );

  if (isNew) {
    return (
      <>
        <RulesNew
          vm={{
            mode, cur, storeScoped: !!filters.storeId, examples: EXAMPLES, everyOptions: EVERY, repeatOptions: REPEAT,
            text, setText, compiling, compile: () => void compile(), draft, cancelDraft: () => setDraft(null),
            name, setName, every, setEvery, repeat, setRepeat, email, setEmail, saving, save: () => void save(),
            rules, events, evTab, setEvTab,
            setEnabled: (r, v) => void patch(r, { enabled: v }),
            setEvery2: (r, min) => void patch(r, { checkEveryMin: min }),
            run: (r) => void run(r), running, askDelete: setDel,
            setEventStatus: (ev, st) => void setEventStatus(ev, st),
          }}
        />
        {confirmEl}
      </>
    );
  }

  return (
    <div data-nka="tap" className="space-y-4">
      <Panel
        title="New rule"
        hint="Write it the way you'd tell a teammate. CodesApp turns it into a fixed check and runs it on a schedule. It only alerts you or suggests a change — nothing on your ads changes until you press Publish."
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          maxLength={1000}
          placeholder="e.g. Pause any ad with ROAS below 1.2 once it has spent Rs 5,000 in the last 7 days"
          className="w-full resize-y rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-violet-400 focus:outline-none"
        />
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {EXAMPLES.map((x) => (
            <button key={x} type="button" onClick={() => setText(x)} className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted hover:border-violet-400 hover:text-ink">
              {x}
            </button>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <button type="button" disabled={compiling || text.trim().length < 8} onClick={compile}
            className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50">
            <Wand2 size={13} /> {compiling ? 'Reading your rule…' : 'Check rule'}
          </button>
          {filters.storeId && <span className="text-[11px] text-muted">Only for the store picked above.</span>}
        </div>

        {draft && (
          <div className="mt-3 rounded-lg border border-violet-300 bg-violet-50/60 p-3 dark:border-violet-800 dark:bg-violet-950/30">
            <div className="flex items-center gap-1.5 text-xs font-bold text-violet-700 dark:text-violet-300"><Sparkles size={13} /> How CodesApp understood it</div>
            {draft.summary && <p className="mt-1 text-sm text-ink">{draft.summary}</p>}
            <p className="mt-1 text-xs text-muted">Exact check: {draft.described}</p>
            <p className="mt-2 text-xs font-semibold text-ink">
              {draft.preview.matched
                ? `Right now this matches ${draft.preview.matched} ${draft.preview.matched === 1 ? 'row' : 'rows'}${draft.preview.changes ? ` — it would suggest ${draft.preview.changes} change${draft.preview.changes === 1 ? '' : 's'}` : ''}.`
                : 'Nothing matches right now — it will alert you when something does.'}
            </p>
            {draft.preview.matched > 0 && <div className="mt-1.5"><ExploreTable data={draft.preview.result} mode={mode} maxRows={8} /></div>}
            <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
              <label className="text-xs text-muted">Name
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className="mt-0.5 w-full rounded-md border border-line bg-surface px-2 py-1 text-sm text-ink" />
              </label>
              <label className="text-xs text-muted">Check
                <select value={every} onChange={(e) => setEvery(Number(e.target.value))} className={cn(selectCls, 'mt-0.5 block')}>
                  {EVERY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <label className="text-xs text-muted">Remind again after
                <select value={repeat} onChange={(e) => setRepeat(Number(e.target.value))} className={cn(selectCls, 'mt-0.5 block')}>
                  {REPEAT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <span className="flex items-center gap-1.5 pb-1 text-xs text-ink"><Switch checked={email} onChange={setEmail} label="Email owners and admins" size="sm" /> Email owners &amp; admins</span>
            </div>
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={saving} onClick={save} className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {saving ? 'Saving…' : 'Save rule'}
              </button>
              <button type="button" onClick={() => setDraft(null)} className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink">Cancel</button>
            </div>
          </div>
        )}
      </Panel>

      <Panel
        title="Alerts"
        hint="What your rules found. Suggested changes wait here until you publish or dismiss them."
        action={
          <div className="flex gap-1 text-xs">
            {(['open', 'all'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setEvTab(t)}
                className={cn('rounded-md px-2 py-1 font-semibold', evTab === t ? 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300' : 'text-muted hover:text-ink')}>
                {t === 'open' ? `Open${events?.open ? ` (${events.open})` : ''}` : 'All'}
              </button>
            ))}
          </div>
        }
      >
        {!events ? <SkeletonRows rows={3} /> : events.rows.length === 0 ? (
          <EmptyState icon={BellRing} title={evTab === 'open' ? 'Nothing waiting' : 'No alerts yet'} description="When a rule matches, it shows up here." />
        ) : (
          <ul className="space-y-3">
            {events.rows.map((ev) => (
              <li key={ev.id} className="rounded-lg border border-line p-2.5">
                <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-ink">{ev.ruleName}</span>
                  <span className="text-muted">{fmtDateTime(ev.firedAt)} · {ev.matched} {ev.matched === 1 ? 'match' : 'matches'}</span>
                  {ev.status !== 'open' && <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] font-semibold text-muted">{ev.status === 'published' ? 'Published' : 'Dismissed'}</span>}
                  {ev.status === 'open' && (
                    <button type="button" onClick={() => setEventStatus(ev, 'dismissed')} className="ml-auto rounded-md border border-line px-2 py-0.5 font-semibold text-muted hover:text-ink">Dismiss</button>
                  )}
                </div>
                <ExploreTable data={ev.result} mode={mode} maxRows={6} />
                {ev.proposal && ev.status === 'open' && (
                  <ProposalCard proposal={ev.proposal} currency={cur} mode={mode} onPublished={() => void setEventStatus(ev, 'published')} />
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Your rules" hint="Checked in the background on your store's numbers (net sales after returns).">
        {!rules ? <SkeletonRows rows={3} /> : rules.length === 0 ? (
          <EmptyState icon={Wand2} title="No rules yet" description="Write your first rule above." />
        ) : (
          <ul className="divide-y divide-line">
            {rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-3 py-2.5">
                <Switch checked={r.enabled} onChange={(v) => void patch(r, { enabled: v })} label={`Rule ${r.name} on`} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-ink">{r.name}</div>
                  <div className="text-xs text-muted">{r.described || r.summary || r.text}</div>
                  <div className="mt-0.5 text-[11px] text-muted">
                    {r.lastCheckedAt ? `Checked ${fmtDateTime(r.lastCheckedAt)}${r.lastMatched != null ? ` · ${r.lastMatched} matching` : ''}` : 'Not checked yet'}
                    {r.lastFiredAt ? ` · last alert ${fmtDateTime(r.lastFiredAt)}` : ''}
                    {r.notifyEmail ? ' · email on' : ''}
                  </div>
                  {r.lastError && <div className="mt-0.5 text-[11px] text-red-700 dark:text-red-300">{r.lastError}</div>}
                </div>
                <select value={r.checkEveryMin} onChange={(e) => void patch(r, { checkEveryMin: Number(e.target.value) })} className={selectCls} aria-label="How often">
                  {EVERY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <button type="button" disabled={running === r.id} onClick={() => void run(r)} title="Check now"
                  className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs font-semibold text-ink hover:border-violet-400 disabled:opacity-50">
                  <Play size={12} /> {running === r.id ? 'Checking…' : 'Run now'}
                </button>
                <button type="button" onClick={() => setDel(r)} aria-label="Delete rule" className="rounded-md p-1 text-muted hover:text-red-600"><Trash2 size={14} /></button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {confirmEl}
    </div>
  );
}
