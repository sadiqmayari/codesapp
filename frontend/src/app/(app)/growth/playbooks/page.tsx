'use client';

import { useCallback, useEffect, useState } from 'react';
import { BookOpen, ChevronDown, ListChecks, Play, Sparkles, Trash2, Wand2 } from 'lucide-react';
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
import { PlaybooksNew } from '@/components/new/ads/rules-new';
import { growthPlaybooksApi, type Playbook, type PlaybookRun, type PlaybookSchedule, type PlaybookStep, type PlaybookTemplate } from '@/lib/growth';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const selectCls = 'rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink';
const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.userMessage : fallback);
const ACTION: Record<string, string> = { pause: 'suggests pausing', scale: 'suggests a budget change', alert: 'report' };

function SchedulePicker({ value, onChange }: { value: PlaybookSchedule; onChange: (s: PlaybookSchedule) => void }) {
  const hour = value.every === 'manual' ? 9 : value.hour;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <select value={value.every} aria-label="How often"
        onChange={(e) => {
          const every = e.target.value as PlaybookSchedule['every'];
          onChange(every === 'manual' ? { every } : every === 'daily' ? { every, hour } : { every, hour, dow: value.every === 'weekly' ? value.dow : 1 });
        }} className={selectCls}>
        <option value="weekly">Every week</option>
        <option value="daily">Every day</option>
        <option value="manual">Only when I run it</option>
      </select>
      {value.every === 'weekly' && (
        <select value={value.dow} aria-label="Day" onChange={(e) => onChange({ ...value, dow: Number(e.target.value) })} className={selectCls}>
          {DAYS.map((d, i) => <option key={d} value={i}>on {d}</option>)}
        </select>
      )}
      {value.every !== 'manual' && (
        <select value={value.hour} aria-label="Hour" onChange={(e) => onChange({ ...value, hour: Number(e.target.value) } as PlaybookSchedule)} className={selectCls}>
          {HOURS.map((h) => <option key={h} value={h}>at {String(h).padStart(2, '0')}:00</option>)}
        </select>
      )}
    </div>
  );
}

/** One playbook run: summary, every step's table, one combined change card. */
function RunCard({ run, onStatus }: { run: PlaybookRun; onStatus: (s: PlaybookRun['status']) => void }) {
  const { mode } = useGrowth();
  const cur = useBaseCurrency();
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-bold text-ink">{run.playbookName}</span>
        <span className="text-muted">{fmtDateTime(run.startedAt)} · {run.trigger === 'manual' ? 'run by hand' : 'scheduled'}</span>
        {run.proposal && run.status !== 'open' && (
          <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] font-semibold text-muted">{run.status === 'published' ? 'Published' : 'Dismissed'}</span>
        )}
        {run.proposal && run.status === 'open' && (
          <button type="button" onClick={() => onStatus('dismissed')} className="ml-auto rounded-md border border-line px-2 py-0.5 font-semibold text-muted hover:text-ink">Dismiss changes</button>
        )}
      </div>
      {run.summary && (
        <p className="mt-1.5 flex gap-1.5 text-sm text-ink"><Sparkles size={14} className="mt-0.5 shrink-0 text-violet-500" />{run.summary}</p>
      )}
      {run.proposal && run.status === 'open' && <ProposalCard proposal={run.proposal} currency={cur} mode={mode} onPublished={() => onStatus('published')} />}
      <button type="button" onClick={() => setOpen((v) => !v)} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-violet-600 hover:underline">
        <ChevronDown size={13} className={cn('transition-transform', open && 'rotate-180')} /> {open ? 'Hide' : 'Show'} the {run.steps.length} step{run.steps.length === 1 ? '' : 's'}
      </button>
      {open && (
        <ol className="mt-2 space-y-3">
          {run.steps.map((s, i) => (
            <li key={i}>
              <div className="text-xs font-bold text-ink">{i + 1}. {s.title}</div>
              <div className="mb-1 text-[11px] text-muted">{s.described}</div>
              {s.error ? (
                <div className="text-xs text-red-700 dark:text-red-300">Could not run: {s.error}</div>
              ) : !s.result || s.result.rows.length === 0 ? (
                <div className="text-xs text-muted">{s.isRule ? 'Nothing found.' : 'No data for this period.'}</div>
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

/** Growth → Playbooks: saved routines (reports + rules) run on a schedule, one report + one change card per run. */
export default function GrowthPlaybooksPage() {
  const { filters, mode } = useGrowth();
  const cur = useBaseCurrency();
  const toast = useToast();
  const { on } = useSocket();
  const isNew = useDesign() === 'new';

  const [templates, setTemplates] = useState<PlaybookTemplate[]>([]);
  const [text, setText] = useState('');
  const [templateKey, setTemplateKey] = useState<string | undefined>();
  const [schedule, setSchedule] = useState<PlaybookSchedule>({ every: 'weekly', dow: 1, hour: 9 });
  const [email, setEmail] = useState(false);
  const [compiling, setCompiling] = useState(false);
  const [draft, setDraft] = useState<{ name: string; steps: PlaybookStep[]; skipped: string[] } | null>(null);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  const [list, setList] = useState<Playbook[] | null>(null);
  const [runs, setRuns] = useState<PlaybookRun[] | null>(null);
  const [running, setRunning] = useState<number | null>(null);
  const [del, setDel] = useState<Playbook | null>(null);

  const loadList = useCallback(() => {
    growthPlaybooksApi.list().then(setList).catch((e) => toast.error(errMsg(e, 'Could not load your playbooks.')));
  }, [toast]);
  const loadRuns = useCallback(() => {
    growthPlaybooksApi.runs().then(setRuns).catch(() => setRuns([]));
  }, []);
  useEffect(() => {
    growthPlaybooksApi.templates().then(setTemplates).catch(() => setTemplates([]));
  }, []);
  useEffect(loadList, [loadList]);
  useEffect(loadRuns, [loadRuns]);
  useEffect(() => on('growth.playbook', () => { loadRuns(); loadList(); }), [on, loadRuns, loadList]);

  const pickTemplate = (t: PlaybookTemplate) => {
    setText(t.text);
    setSchedule(t.schedule);
    setTemplateKey(t.key);
    setDraft(null);
  };

  const compile = async () => {
    setCompiling(true);
    setDraft(null);
    try {
      const d = await growthPlaybooksApi.compile(text);
      setDraft(d);
      setName(templates.find((t) => t.key === templateKey)?.name ?? d.name);
    } catch (e) {
      toast.error(errMsg(e, 'Could not read those steps. Try again.'));
    } finally {
      setCompiling(false);
    }
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await growthPlaybooksApi.create({
        name: name.trim() || draft.name, text, steps: draft.steps.map(({ title, spec }) => ({ title, spec })), schedule,
        storeId: filters.storeId ?? null, notifyEmail: email, templateKey,
      });
      toast.success('Playbook saved');
      setDraft(null);
      setText('');
      setTemplateKey(undefined);
      loadList();
    } catch (e) {
      toast.error(errMsg(e, 'Could not save the playbook.'));
    } finally {
      setSaving(false);
    }
  };

  const patch = async (p: Playbook, body: Parameters<typeof growthPlaybooksApi.update>[1]) => {
    try {
      const next = await growthPlaybooksApi.update(p.id, body);
      setList((l) => l?.map((x) => (x.id === p.id ? next : x)) ?? null);
    } catch (e) {
      toast.error(errMsg(e, 'Could not update the playbook.'));
    }
  };

  const run = async (p: Playbook) => {
    setRunning(p.id);
    try {
      const r = await growthPlaybooksApi.run(p.id);
      toast.success(r?.changes ? `Done — ${r.changes} suggested change${r.changes === 1 ? '' : 's'} below` : 'Done — the report is below');
      loadRuns();
      loadList();
    } catch (e) {
      toast.error(errMsg(e, 'Could not run the playbook.'));
    } finally {
      setRunning(null);
    }
  };

  const remove = async () => {
    if (!del) return;
    try {
      await growthPlaybooksApi.remove(del.id);
      toast.success('Playbook deleted');
      setDel(null);
      loadList();
      loadRuns();
    } catch (e) {
      toast.error(errMsg(e, 'Could not delete the playbook.'));
    }
  };

  const setRunStatus = async (r: PlaybookRun, status: PlaybookRun['status']) => {
    try {
      await growthPlaybooksApi.setRun(r.id, status);
      loadRuns();
    } catch (e) {
      toast.error(errMsg(e, 'Could not update the run.'));
    }
  };

  const confirmEl = (
    <ConfirmDialog
      open={!!del}
      title="Delete this playbook?"
      message={`"${del?.name ?? ''}" and its reports will be removed.`}
      confirmLabel="Delete"
      danger
      onConfirm={remove}
      onCancel={() => setDel(null)}
    />
  );

  if (isNew) {
    return (
      <>
        <PlaybooksNew
          vm={{
            mode, cur, storeScoped: !!filters.storeId, templates, templateKey, pickTemplate,
            text, setText: (v) => { setText(v); setDraft(null); }, schedule, setSchedule, email, setEmail,
            compiling, compile: () => void compile(), draft, cancelDraft: () => setDraft(null), name, setName, saving, save: () => void save(),
            list, runs, running,
            setEnabled: (p, v) => void patch(p, { enabled: v }),
            setScheduleOf: (p, sc) => void patch(p, { schedule: sc }),
            run: (p) => void run(p), askDelete: setDel,
            setRunStatus: (r, st) => void setRunStatus(r, st),
          }}
        />
        {confirmEl}
      </>
    );
  }

  return (
    <div data-nka="tap" className="space-y-4">
      <Panel
        title="New playbook"
        hint="A routine CodesApp runs for you — write one check per line. Each run gives you one report and one card of suggested changes. Nothing on your ads changes until you press Publish."
      >
        {templates.length > 0 && (
          <div className="mb-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {templates.map((t) => (
              <button key={t.key} type="button" onClick={() => pickTemplate(t)}
                className={cn('rounded-lg border p-2 text-left hover:border-violet-400', templateKey === t.key ? 'border-violet-400 bg-violet-50/60 dark:bg-violet-950/30' : 'border-line')}>
                <div className="flex items-center gap-1.5 text-xs font-bold text-ink"><BookOpen size={13} className="text-violet-500" />{t.name}</div>
                <div className="mt-0.5 text-[11px] text-muted">{t.scheduleText} · {t.text.split('\n').length} steps</div>
              </button>
            ))}
          </div>
        )}
        <textarea
          value={text}
          onChange={(e) => { setText(e.target.value); setDraft(null); }}
          rows={5}
          maxLength={3000}
          placeholder={'1. Ads with ROAS below 1 that spent at least 3,000 in the last 7 days — suggest pausing them.\n2. Top 10 campaigns by net sales this week.'}
          className="w-full resize-y rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-violet-400 focus:outline-none"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <SchedulePicker value={schedule} onChange={setSchedule} />
          <span className="flex items-center gap-1.5 text-xs text-ink"><Switch checked={email} onChange={setEmail} label="Email the report" size="sm" /> Email owners &amp; admins</span>
          <button type="button" disabled={compiling || text.trim().length < 8} onClick={compile}
            className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50">
            <Wand2 size={13} /> {compiling ? 'Reading your steps…' : 'Check steps'}
          </button>
        </div>
        {filters.storeId && <p className="mt-1 text-[11px] text-muted">Only for the store picked above.</p>}

        {draft && (
          <div className="mt-3 rounded-lg border border-violet-300 bg-violet-50/60 p-3 dark:border-violet-800 dark:bg-violet-950/30">
            <div className="flex items-center gap-1.5 text-xs font-bold text-violet-700 dark:text-violet-300"><ListChecks size={13} /> The steps CodesApp will run</div>
            <ol className="mt-1.5 space-y-1">
              {draft.steps.map((s, i) => (
                <li key={i} className="text-xs">
                  <span className="font-semibold text-ink">{i + 1}. {s.title}</span>
                  <span className="ml-1 rounded-full bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-muted">{s.spec.having.length ? ACTION[s.spec.action.type] : 'report'}</span>
                  <div className="text-muted">{s.described}</div>
                </li>
              ))}
            </ol>
            {draft.skipped.length > 0 && <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">Left out: {draft.skipped.join(' · ')}</p>}
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="min-w-[14rem] flex-1 text-xs text-muted">Name
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className="mt-0.5 w-full rounded-md border border-line bg-surface px-2 py-1 text-sm text-ink" />
              </label>
              <button type="button" disabled={saving} onClick={save} className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {saving ? 'Saving…' : 'Save playbook'}
              </button>
              <button type="button" onClick={() => setDraft(null)} className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink">Cancel</button>
            </div>
          </div>
        )}
      </Panel>

      <Panel title="Reports" hint="Every run of your playbooks, newest first.">
        {!runs ? <SkeletonRows rows={3} /> : runs.length === 0 ? (
          <EmptyState icon={BookOpen} title="No reports yet" description="Run a playbook, or wait for its schedule." />
        ) : (
          <ul className="space-y-3">{runs.map((r) => <RunCard key={r.id} run={r} onStatus={(s) => void setRunStatus(r, s)} />)}</ul>
        )}
      </Panel>

      <Panel title="Your playbooks" hint="Times follow your workspace clock.">
        {!list ? <SkeletonRows rows={3} /> : list.length === 0 ? (
          <EmptyState icon={ListChecks} title="No playbooks yet" description="Start from a ready-made one above." />
        ) : (
          <ul className="divide-y divide-line">
            {list.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start gap-3 py-2.5">
                <Switch checked={p.enabled} onChange={(v) => void patch(p, { enabled: v })} label={`Playbook ${p.name} on`} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-ink">{p.name}</div>
                  <div className="text-xs text-muted">{p.steps.map((s) => s.title).join(' · ')}</div>
                  <div className="mt-0.5 text-[11px] text-muted">
                    {p.lastRunAt ? `Last run ${fmtDateTime(p.lastRunAt)}` : 'Not run yet'}{p.notifyEmail ? ' · email on' : ''}
                  </div>
                  {p.lastError && <div className="mt-0.5 text-[11px] text-red-700 dark:text-red-300">{p.lastError}</div>}
                </div>
                <SchedulePicker value={p.schedule} onChange={(s) => void patch(p, { schedule: s })} />
                <button type="button" disabled={running === p.id} onClick={() => void run(p)}
                  className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs font-semibold text-ink hover:border-violet-400 disabled:opacity-50">
                  <Play size={12} /> {running === p.id ? 'Running…' : 'Run now'}
                </button>
                <button type="button" onClick={() => setDel(p)} aria-label="Delete playbook" className="rounded-md p-1 text-muted hover:text-red-600"><Trash2 size={14} /></button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {confirmEl}
    </div>
  );
}
