'use client';

import { useEffect, useMemo, useState } from 'react';
import type { apiFetch } from '@/lib/api';
import { SaCard, SaSpinner } from '@/app/super-admin/_components/sa-ui';

/**
 * Super-admin → AI Control Center → Models: pick the model, effort and backup
 * model per AI task. Every choice is a dropdown filled from the server's model
 * list; "Try it" runs the task's sample on the picked model before saving.
 */

type Call = <T>(url: string, opts?: Parameters<typeof apiFetch>[1]) => Promise<T | null>;
type Prov = 'anthropic' | 'openai';
type Effort = 'low' | 'medium' | 'high';

interface CatalogModel {
  id: string;
  provider: Prov;
  label: string;
  inUsdPerMTok: number;
  outUsdPerMTok: number;
  effort: boolean;
}
interface Usage {
  calls: number;
  costUsd: number;
  models: Array<{ model: string; calls: number; costUsd: number }>;
}
interface TaskRow {
  key: string;
  label: string;
  group: string;
  note: string | null;
  providers: Prov[] | null;
  defaultTier: 'fast' | 'smart' | 'tenant';
  defaultModel: string | null;
  setting: { model: string | null; effort: Effort | null; backup: string | null };
  usage30d: Usage;
}
interface ModelsData {
  provider: Prov;
  tierModels: { fast: string; smart: string };
  configured: Record<Prov, boolean>;
  catalog: CatalogModel[];
  tasks: TaskRow[];
  fixed: Array<{ key: string; label: string; model: string; note: string; usage30d: Usage }>;
}
interface TryResult {
  ok: boolean;
  text: string;
  model: string;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  sample: string;
}

const money = (n: number) => (n > 0 && n < 0.01 ? '<$0.01' : `$${n.toFixed(2)}`);
const PROV_LABEL: Record<Prov, string> = { anthropic: 'Anthropic', openai: 'OpenAI' };

export function AiModelsTab({ call }: { call: Call }) {
  const [data, setData] = useState<ModelsData | null>(null);
  useEffect(() => {
    call<ModelsData>('/super-admin/ai/models').then(setData);
  }, [call]);
  if (!data) return <SaSpinner />;

  const groups = data.tasks.map((t) => t.group).filter((g, i, a) => a.indexOf(g) === i);
  return (
    <>
      <SaCard title="Models per task">
        <p className="sa-faint" style={{ fontSize: 12, marginTop: -4, marginBottom: 12 }}>
          “Default” follows the platform provider ({PROV_LABEL[data.provider]}) and its fast/smart model. Pick a model to give a task its own.
          The backup model is tried once if the main one fails. Changes reach every server process within 5 minutes.
        </p>
        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Model</th>
                <th>Effort</th>
                <th>Backup</th>
                <th style={{ textAlign: 'right' }}>Last 30 days</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {groups.flatMap((g) => [
                <tr key={`g-${g}`}>
                  <td colSpan={6} className="sa-faint" style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, paddingTop: 14 }}>{g}</td>
                </tr>,
                ...data.tasks
                  .filter((t) => t.group === g)
                  .map((t) => <TaskRowView key={t.key} task={t} data={data} call={call} onSaved={setData} />),
              ])}
            </tbody>
          </table>
        </div>
      </SaCard>
      <SaCard title="Other AI models (fixed)">
        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr><th>Job</th><th>Model</th><th style={{ textAlign: 'right' }}>Last 30 days</th><th>Why fixed</th></tr>
            </thead>
            <tbody>
              {data.fixed.map((f) => (
                <tr key={f.key}>
                  <td>{f.label}</td>
                  <td>
                    <select className="sa-select" value={f.model} disabled>
                      <option value={f.model}>{f.model}</option>
                    </select>
                  </td>
                  <td className="sa-mono" style={{ textAlign: 'right' }}>
                    {f.usage30d.calls ? `${f.usage30d.calls.toLocaleString()} · ${money(f.usage30d.costUsd)}` : '—'}
                  </td>
                  <td className="sa-faint" style={{ fontSize: 12 }}>{f.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SaCard>
    </>
  );
}

function TaskRowView({
  task,
  data,
  call,
  onSaved,
}: {
  task: TaskRow;
  data: ModelsData;
  call: Call;
  onSaved: (d: ModelsData) => void;
}) {
  const [model, setModel] = useState(task.setting.model ?? '');
  const [effort, setEffort] = useState<string>(task.setting.effort ?? '');
  const [backup, setBackup] = useState(task.setting.backup ?? '');
  const [saving, setSaving] = useState(false);
  const [trying, setTrying] = useState(false);
  const [tried, setTried] = useState<TryResult | null>(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    setModel(task.setting.model ?? '');
    setEffort(task.setting.effort ?? '');
    setBackup(task.setting.backup ?? '');
  }, [task.setting.model, task.setting.effort, task.setting.backup]);

  const allowed = useMemo(
    () => data.catalog.filter((m) => !task.providers || task.providers.includes(m.provider)),
    [data.catalog, task.providers],
  );
  const spec = data.catalog.find((m) => m.id === model);
  const testModel = model || task.defaultModel || data.tierModels.smart;
  const testSpec = data.catalog.find((m) => m.id === testModel);
  const dirty =
    model !== (task.setting.model ?? '') ||
    effort !== (task.setting.effort ?? '') ||
    backup !== (task.setting.backup ?? '');

  const defaultLabel =
    task.defaultTier === 'tenant'
      ? 'Default (each tenant’s fast/smart)'
      : `Default (${task.defaultTier}) · ${data.catalog.find((m) => m.id === task.defaultModel)?.label ?? task.defaultModel}`;

  const option = (m: CatalogModel) => (
    <option key={m.id} value={m.id} disabled={!data.configured[m.provider]}>
      {m.label} · ${m.inUsdPerMTok} / ${m.outUsdPerMTok} per 1M{data.configured[m.provider] ? '' : ' · no key'}
    </option>
  );
  const grouped = (list: CatalogModel[]) =>
    (['anthropic', 'openai'] as Prov[])
      .filter((p) => list.some((m) => m.provider === p))
      .map((p) => (
        <optgroup key={p} label={PROV_LABEL[p]}>
          {list.filter((m) => m.provider === p).map(option)}
        </optgroup>
      ));

  const save = async () => {
    setSaving(true);
    setMsg('');
    const r = await call<ModelsData>(`/super-admin/ai/models/${task.key}`, {
      method: 'PATCH',
      body: { model: model || null, effort: model && effort ? effort : null, backup: model && backup ? backup : null },
    });
    setSaving(false);
    if (r) {
      onSaved(r);
      setMsg('Saved');
    }
  };
  const tryIt = async () => {
    setTrying(true);
    setTried(null);
    const r = await call<TryResult>(`/super-admin/ai/models/${task.key}/try`, {
      method: 'POST',
      body: { model: testModel, effort: testSpec?.effort && effort ? effort : null },
    });
    setTrying(false);
    if (r) setTried(r);
  };

  return (
    <>
      <tr>
        <td style={{ minWidth: 200 }}>
          <div style={{ fontWeight: 600 }}>{task.label}</div>
          {task.note && <div className="sa-faint" style={{ fontSize: 11, marginTop: 2 }}>{task.note}</div>}
        </td>
        <td style={{ minWidth: 240 }}>
          <select
            className="sa-select"
            value={model}
            onChange={(e) => {
              setModel(e.target.value);
              setMsg('');
              if (!e.target.value) {
                setEffort('');
                setBackup('');
              }
              if (e.target.value === backup) setBackup('');
            }}
          >
            <option value="">{defaultLabel}</option>
            {grouped(allowed)}
          </select>
        </td>
        <td>
          {spec?.effort ? (
            <select className="sa-select" value={effort} onChange={(e) => { setEffort(e.target.value); setMsg(''); }}>
              <option value="">Normal</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          ) : (
            <span className="sa-faint" style={{ fontSize: 12 }}>{model ? 'n/a' : '—'}</span>
          )}
        </td>
        <td style={{ minWidth: 190 }}>
          <select
            className="sa-select"
            value={backup}
            disabled={!model}
            onChange={(e) => { setBackup(e.target.value); setMsg(''); }}
          >
            <option value="">None</option>
            {grouped(allowed.filter((m) => m.id !== model && m.provider !== spec?.provider))}
          </select>
        </td>
        <td className="sa-mono" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
          {task.usage30d.calls ? (
            <span title={task.usage30d.models.map((m) => `${m.model}: ${m.calls} calls · ${money(m.costUsd)}`).join('\n')}>
              {task.usage30d.calls.toLocaleString()} · {money(task.usage30d.costUsd)}
            </span>
          ) : (
            '—'
          )}
        </td>
        <td style={{ whiteSpace: 'nowrap' }}>
          <button type="button" className="sa-btn" disabled={trying} onClick={tryIt} title={`Run a sample on ${testSpec?.label ?? testModel}`}>
            {trying ? 'Trying…' : 'Try it'}
          </button>{' '}
          <button type="button" className="sa-btn primary" disabled={!dirty || saving} onClick={save}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          {msg && <span className="sa-pill good" style={{ marginLeft: 6 }}>{msg}</span>}
        </td>
      </tr>
      {tried && (
        <tr>
          <td colSpan={6} style={{ background: 'var(--sa-bg-sunken, rgba(0,0,0,0.03))' }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap', fontSize: 12, marginBottom: 6 }}>
              <span className={`sa-pill ${tried.ok ? 'good' : 'crit'}`}>{tried.ok ? 'answered' : 'failed'}</span>
              <span className="sa-mono">{tried.model}</span>
              {tried.ok && (
                <span className="sa-faint">
                  {(tried.latencyMs / 1000).toFixed(1)}s · {tried.inputTokens} in / {tried.outputTokens} out · ${tried.costUsd.toFixed(5)}
                </span>
              )}
              <button type="button" className="sa-btn" style={{ marginLeft: 'auto' }} onClick={() => setTried(null)}>Close</button>
            </div>
            <div className="sa-faint" style={{ fontSize: 12, marginBottom: 4 }}>Sample: {tried.sample}</div>
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{tried.text}</div>
          </td>
        </tr>
      )}
    </>
  );
}
