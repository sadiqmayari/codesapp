'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Check, Download, Rocket, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ApiError } from '@/lib/api';
import { money, type NumberMode } from '@/lib/format-number';
import type { AskProposal, ExploreColumn, ExploreResult } from '@/lib/growth';
import { describePatch, growthManageApi, type PublishResult } from '@/lib/growth-manage';
import { useDesign } from '@/lib/design';

/** Format one explore value by its column format. */
export function fmtValue(v: number | null | undefined, col: ExploreColumn, cur: string | null, mode: NumberMode): string {
  if (v == null || !Number.isFinite(v)) return '—';
  switch (col.format) {
    case 'money':
      return money(v, cur, mode);
    case 'pct':
      return `${v.toFixed(1)}%`;
    case 'ratio':
      return `${v.toFixed(2)}×`;
    default:
      return Math.round(v).toLocaleString('en-US');
  }
}

function Delta({ cur, prev, lowerBetter }: { cur: number | null; prev: number | null | undefined; lowerBetter?: boolean }) {
  if (cur == null || prev == null || prev === 0) return null;
  const pct = ((cur - prev) / Math.abs(prev)) * 100;
  if (!Number.isFinite(pct) || Math.abs(pct) < 0.5) return null;
  const good = lowerBetter ? pct < 0 : pct > 0;
  return <span className={cn('ml-1 text-[10px] font-semibold', good ? 'text-emerald-600' : 'text-red-600')}>{pct > 0 ? '▲' : '▼'}{Math.abs(pct).toFixed(0)}%</span>;
}

const csvCell = (v: string) => {
  const s = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The table behind an Ask Growth answer (explore result). */
export function ExploreTable({ data, mode, maxRows = 12 }: { data: ExploreResult; mode: NumberMode; maxRows?: number }) {
  const [all, setAll] = useState(false);
  const isNew = useDesign() === 'new';
  const dims = data.columns.filter((c) => c.kind === 'dim');
  const metrics = data.columns.filter((c) => c.kind === 'metric');
  const rows = all ? data.rows : data.rows.slice(0, maxRows);
  const exportCsv = () => {
    const head = data.columns.map((c) => csvCell(c.label)).join(',');
    const body = data.rows.map((r) => [...r.labels, ...metrics.map((m) => (r.values[m.id] == null ? '' : String(r.values[m.id])))].map((v) => csvCell(String(v))).join(','));
    const blob = new Blob(['﻿' + [head, ...body].join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `growth-${data.range.from}-${data.range.to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  if (isNew) {
    const lead = metrics[0];
    const rest = metrics.slice(1);
    return (
      <div className="nka-x" data-nka="explore">
        <ul className="nka-list">
          {rows.map((r, i) => (
            <li key={i} className="nka-item">
              <div className="nka-row nka-between nka-base">
                <b className="nka-grow nka-xname" title={r.labels.join(' · ')}>{r.labels.join(' · ') || 'All'}</b>
                {lead && (
                  <span className="nka-xlead">
                    <small>{lead.label}</small>
                    <i>{fmtValue(r.values[lead.id], lead, data.currency, mode)}</i>
                    {r.prev && <Delta cur={r.values[lead.id]} prev={r.prev[lead.id]} lowerBetter={lead.lowerBetter} />}
                  </span>
                )}
              </div>
              {rest.length > 0 && (
                <div className="facts">
                  {rest.map((m) => (
                    <span key={m.id}>
                      {m.label} <b>{fmtValue(r.values[m.id], m, data.currency, mode)}</b>
                      {r.prev && <Delta cur={r.values[m.id]} prev={r.prev[m.id]} lowerBetter={m.lowerBetter} />}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
          {dims.length > 0 && (
            <li className="nka-item nka-xtotal">
              <div className="nka-row nka-between nka-base">
                <b className="nka-grow">Total</b>
                {lead && <span className="nka-xlead"><i>{fmtValue(data.total.values[lead.id], lead, data.currency, mode)}</i></span>}
              </div>
              {rest.length > 0 && (
                <div className="facts">
                  {rest.map((m) => <span key={m.id}>{m.label} <b>{fmtValue(data.total.values[m.id], m, data.currency, mode)}</b></span>)}
                </div>
              )}
            </li>
          )}
        </ul>
        <div className="nka-row nka-wrap nka-xfoot">
          <span className="nka-grow nka-muted">{data.matched} row{data.matched === 1 ? '' : 's'}{data.compareRange ? ` · against ${data.compareRange.from} to ${data.compareRange.to}` : ''}</span>
          {data.rows.length > maxRows && <button type="button" className="nka-btn quiet" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${data.rows.length}`}</button>}
          <button type="button" className="nka-btn quiet" onClick={exportCsv}><Download size={16} /> Save as a file</button>
        </div>
        {data.notes.length > 0 && <p className="nka-sm nka-muted">{data.notes.join(' ')}</p>}
      </div>
    );
  }
  return (
    <div className="mt-2 rounded-lg border border-line bg-surface">
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-surface">
            <tr className="border-b border-line text-muted">
              {dims.map((c) => <th key={c.id} className="px-2 py-1.5 text-left font-semibold">{c.label}</th>)}
              {metrics.map((c) => <th key={c.id} className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-line/60 last:border-0">
                {r.labels.map((l, j) => <td key={j} className="max-w-[10rem] truncate px-2 py-1.5 text-ink" title={l}>{l}</td>)}
                {metrics.map((m) => (
                  <td key={m.id} className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-ink">
                    {fmtValue(r.values[m.id], m, data.currency, mode)}
                    {r.prev && <Delta cur={r.values[m.id]} prev={r.prev[m.id]} lowerBetter={m.lowerBetter} />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {dims.length > 0 && (
            <tfoot className="sticky bottom-0 bg-sunken font-semibold">
              <tr>
                <td colSpan={dims.length} className="px-2 py-1.5 text-ink">Total</td>
                {metrics.map((m) => (
                  <td key={m.id} className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-ink">
                    {fmtValue(data.total.values[m.id], m, data.currency, mode)}
                    {data.total.prev && <Delta cur={data.total.values[m.id]} prev={data.total.prev[m.id]} lowerBetter={m.lowerBetter} />}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-2 py-1.5 text-[11px] text-muted">
        <span>{data.matched} row{data.matched === 1 ? '' : 's'}{data.compareRange ? ` · vs ${data.compareRange.from} → ${data.compareRange.to}` : ''}</span>
        {data.rows.length > maxRows && (
          <button type="button" onClick={() => setAll((v) => !v)} className="font-semibold text-violet-600 hover:underline">{all ? 'Show less' : `Show all ${data.rows.length}`}</button>
        )}
        <button type="button" onClick={exportCsv} className="ml-auto inline-flex items-center gap-1 font-semibold text-ink hover:text-violet-600"><Download size={12} /> CSV</button>
      </div>
      {data.notes.length > 0 && <div className="border-t border-line px-2 py-1.5 text-[11px] text-muted">{data.notes.join(' ')}</div>}
    </div>
  );
}

/**
 * A change Ask Growth proposes. Nothing was changed yet — the person reviews,
 * ticks "starts spending" when needed, and publishes through the normal
 * Growth publish path (logged, undoable).
 */
export function ProposalCard({ proposal, currency, mode, onPublished }: { proposal: AskProposal; currency: string | null; mode: NumberMode; onPublished?: () => void }) {
  const [confirmSpend, setConfirmSpend] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PublishResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [undone, setUndone] = useState(false);
  const fmt = (v: number) => money(v, currency, mode);
  const fmtIn = (c: string | null | undefined) => (v: number) => money(v, c ?? currency, mode);
  const isNew = useDesign() === 'new';

  const publish = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await growthManageApi.publish(proposal.changes);
      setResult(r);
      if (r.results.some((x) => x.ok)) onPublished?.();
    } catch (e) {
      setError(e instanceof ApiError ? (e.status === 403 ? 'Ad publishing is not enabled for this workspace, or your role cannot publish.' : e.userMessage) : 'Could not publish. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const undo = async () => {
    if (!result) return;
    setBusy(true);
    try {
      await growthManageApi.undo({ batchId: result.batchId });
      setUndone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.userMessage : 'Could not undo.');
    } finally {
      setBusy(false);
    }
  };

  const spendDelta = proposal.preview.reduce((a, i) => a + (i.spendDeltaMonthly ?? 0), 0);
  const netDelta = proposal.preview.reduce((a, i) => a + (i.expectedNetDeltaMonthly ?? 0), 0);

  if (isNew) {
    const n = proposal.changes.length;
    return (
      <div className="nka-ai nka-prop" data-nka="proposal">
        <div className="nka-lbl">Suggested change. Not live yet.</div>
        {proposal.reason && <p className="nka-say" style={{ marginTop: 4 }}>{proposal.reason}</p>}
        <ul className="nka-list" style={{ marginTop: 6 }}>
          {proposal.preview.map((i, k) => (
            <li key={k} className="nka-item">
              <b className="nka-xname">{i.entityName ?? i.entityId}</b>
              <div className="nka-sm nka-muted">{i.level === 'adset' ? 'Ad set' : i.level === 'ad' ? 'Ad' : 'Campaign'}</div>
              <div className="nka-change">
                <s>{describePatch(i.before, fmtIn(i.currency)).join(', ') || 'Nothing set'}</s>
                <span aria-hidden> → </span>
                <b>{describePatch(i.after, fmtIn(i.currency)).join(', ')}</b>
              </div>
              {i.warnings.map((w, j) => <div key={j} className="nka-note wait" style={{ marginTop: 6 }}>{w}</div>)}
            </li>
          ))}
        </ul>
        {(spendDelta !== 0 || netDelta !== 0) && (
          <p className="nka-sm" style={{ marginTop: 8 }}>
            In a month: you spend <b className="nk-code">{spendDelta >= 0 ? '+' : ''}{fmt(spendDelta)}</b> and should get <b className="nk-code">{netDelta >= 0 ? '+' : ''}{fmt(netDelta)}</b> in net sales.
          </p>
        )}
        {proposal.refused.length > 0 && <div className="nka-note" style={{ marginTop: 8 }}>Left out, the ad platform would say no: {proposal.refused.map((r) => r.error).join(' · ')}</div>}
        {error && <div className="nka-note nka-stop" style={{ marginTop: 8 }}>{error}</div>}
        {result ? (
          <div className="nka-row nka-wrap" style={{ marginTop: 10 }}>
            {undone ? (
              <span className="nka-tag">Undone</span>
            ) : (
              <>
                <span className={cn('nka-tag', result.ok ? 'go' : 'wait')}>{result.ok ? 'Live now' : `${result.results.filter((r) => r.ok).length} of ${result.results.length} went live`}</span>
                {result.results.filter((r) => !r.ok).map((r) => <span key={r.logId} className="nka-sm nka-stop">{r.entityName}: {r.error}</span>)}
                <button type="button" disabled={busy} onClick={undo} className="nka-btn"><Undo2 size={16} /> Undo</button>
              </>
            )}
            <Link href="/growth/activity" className="nka-btn quiet">See all changes</Link>
          </div>
        ) : (
          <div style={{ marginTop: 10 }}>
            {proposal.startsSpend && (
              <label className="nka-check">
                <input type="checkbox" checked={confirmSpend} onChange={(e) => setConfirmSpend(e.target.checked)} />
                <span>I understand this turns ads on and starts spending.</span>
              </label>
            )}
            <div className="nka-row nka-wrap nka-acts">
              <button type="button" disabled={busy || (proposal.startsSpend && !confirmSpend)} onClick={publish} className="nka-btn go">
                {busy ? 'Publishing…' : `Publish ${n} change${n === 1 ? '' : 's'}`}
              </button>
              <Link href="/growth/campaigns" className="nka-btn quiet">Look in Campaigns first</Link>
            </div>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="mt-2 rounded-lg border border-violet-300 bg-violet-50/60 p-2.5 dark:border-violet-800 dark:bg-violet-950/30">
      <div className="mb-1 flex items-center gap-1.5 text-xs font-bold text-violet-700 dark:text-violet-300"><Rocket size={13} /> Proposed change · not published yet</div>
      {proposal.reason && <p className="mb-2 text-xs text-ink">{proposal.reason}</p>}
      <ul className="space-y-1.5">
        {proposal.preview.map((i, k) => (
          <li key={k} className="rounded-md bg-surface px-2 py-1.5 text-xs">
            <div className="font-semibold text-ink">{i.entityName ?? i.entityId} <span className="font-normal text-muted">· {i.level === 'adset' ? 'ad set' : i.level}</span></div>
            <div className="text-muted">
              {describePatch(i.before, fmtIn(i.currency)).join(', ') || '—'} → <span className="font-semibold text-ink">{describePatch(i.after, fmtIn(i.currency)).join(', ')}</span>
            </div>
            {i.warnings.map((w, j) => <div key={j} className="mt-0.5 flex items-start gap-1 text-amber-700 dark:text-amber-300"><AlertTriangle size={11} className="mt-0.5 shrink-0" />{w}</div>)}
          </li>
        ))}
      </ul>
      {(spendDelta !== 0 || netDelta !== 0) && (
        <div className="mt-1.5 text-[11px] text-muted">
          Per month: spend {spendDelta >= 0 ? '+' : ''}{fmt(spendDelta)} · expected net {netDelta >= 0 ? '+' : ''}{fmt(netDelta)}
        </div>
      )}
      {proposal.refused.length > 0 && (
        <div className="mt-1.5 text-[11px] text-red-700 dark:text-red-300">
          Left out (the ad platform would refuse): {proposal.refused.map((r) => r.error).join(' · ')}
        </div>
      )}
      {error && <div className="mt-1.5 text-xs text-red-700 dark:text-red-300">{error}</div>}
      {result ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          {undone ? (
            <span className="font-semibold text-muted">Undone.</span>
          ) : (
            <>
              <span className={cn('inline-flex items-center gap-1 font-semibold', result.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700')}>
                <Check size={13} /> {result.ok ? 'Published' : `${result.results.filter((r) => r.ok).length} of ${result.results.length} published`}
              </span>
              {result.results.filter((r) => !r.ok).map((r) => <span key={r.logId} className="text-red-700">{r.entityName}: {r.error}</span>)}
              <button type="button" disabled={busy} onClick={undo} className="ml-auto inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-1 font-semibold text-ink hover:border-violet-400 disabled:opacity-50">
                <Undo2 size={12} /> Undo
              </button>
            </>
          )}
          <Link href="/growth/activity" className="font-semibold text-violet-600 hover:underline">Activity</Link>
        </div>
      ) : (
        <div className="mt-2 space-y-1.5">
          {proposal.startsSpend && (
            <label className="flex items-start gap-1.5 text-xs text-ink">
              <input type="checkbox" checked={confirmSpend} onChange={(e) => setConfirmSpend(e.target.checked)} className="mt-0.5" />
              I understand this turns ads on and starts spending.
            </label>
          )}
          <div className="flex items-center gap-2">
            <button type="button" disabled={busy || (proposal.startsSpend && !confirmSpend)} onClick={publish}
              className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
              {busy ? 'Publishing…' : `Publish ${proposal.changes.length} change${proposal.changes.length === 1 ? '' : 's'}`}
            </button>
            <Link href="/growth/campaigns" className="text-xs font-semibold text-violet-600 hover:underline">Review in Campaigns</Link>
          </div>
        </div>
      )}
    </div>
  );
}
