'use client';

import { useEffect, useMemo, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { BarChart3 } from 'lucide-react';
import { useDesign } from '@/lib/design';
import { ReportTop } from '@/components/new/help/report-new';
import { zonedDayRange, zonedYMDString } from "@/lib/utils";
import {
  codeLabel,
  getTicketReport,
  REASON_CODES,
  RESOLUTION_CODES,
  ticketTypeLabel,
  type TicketReport,
} from '@/lib/tickets';

const RANGES = [
  { key: '7', label: 'Last 7 days', days: 7 },
  { key: '30', label: 'Last 30 days', days: 30 },
  { key: '90', label: 'Last 90 days', days: 90 },
];

const mins = (m: number | null) => {
  if (m == null) return '—';
  if (m < 60) return `${Math.round(m)}m`;
  if (m < 1440) return `${(m / 60).toFixed(1)}h`;
  return `${(m / 1440).toFixed(1)}d`;
};

function Bars({ data, label }: { data: Record<string, number>; label: (k: string) => string }) {
  const rows = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  if (!rows.length) return <p className="text-sm text-muted">Nothing recorded yet.</p>;
  return (
    <div className="space-y-2" data-nkx-bars="">
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_2.5rem] items-center gap-2 text-sm">
          <span className="truncate text-ink">{label(k) || k}</span>
          <span className="h-2.5 rounded-full bg-sunken">
            <span className="block h-full rounded-full bg-brand-500" style={{ width: `${(v / max) * 100}%` }} />
          </span>
          <span className="text-right tabular-nums text-muted">{v}</span>
        </div>
      ))}
    </div>
  );
}

/** Owner/admin ticket analytics (Tickets → Report). */
export function TicketReportView({ sla }: { sla: { normal: number; high: number } }) {
  const isNew = useDesign() === 'new';
  const [range, setRange] = useState('30');
  const [data, setData] = useState<TicketReport | null>(null);
  const [err, setErr] = useState(false);

  const span = useMemo(() => {
    const days = RANGES.find((r) => r.key === range)?.days ?? 30;
    const to = new Date();
    const from = new Date(to.getTime() - (days - 1) * 86_400_000);
    const ymd = (d: Date) => zonedYMDString(d);
    return zonedDayRange(ymd(from), ymd(to));
  }, [range]);

  useEffect(() => {
    let alive = true;
    setData(null);
    setErr(false);
    getTicketReport(span.from, span.to)
      .then((r) => alive && setData(r))
      .catch(() => alive && setErr(true));
    return () => {
      alive = false;
    };
  }, [span]);

  return (
    <div className="space-y-4" data-nkx={isNew ? 'report' : undefined}>
      <div className="flex flex-wrap gap-1.5">
        {RANGES.map((r) => (
          <button
            key={r.key}
            onClick={() => setRange(r.key)}
            aria-pressed={range === r.key}
            className={
              'rounded-full border px-3 py-1 text-xs font-semibold ' +
              (range === r.key ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-line text-muted hover:bg-sunken')
            }
          >
            {r.label}
          </button>
        ))}
      </div>

      {err ? (
        <EmptyState icon={BarChart3} title="Report unavailable" description="Try again in a moment." />
      ) : !data ? (
        <Skeleton className="h-64 w-full" />
      ) : data.total === 0 ? (
        <EmptyState icon={BarChart3} title="No tickets in this period" />
      ) : (
        <>
          {isNew && (
            <ReportTop
              total={data.total}
              open={data.open}
              byAi={data.byAi}
              breached={data.breached}
              firstReply={mins(data.medianFirstResponseMin)}
              close={mins(data.medianCloseMin)}
              slaLine={`Time allowed: ${sla.normal} hours, ${sla.high} hours when marked high.`}
            />
          )}
          {!isNew && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ['Tickets', String(data.total)],
              ['Still open', String(data.open)],
              ['Opened by AI', String(data.byAi)],
              ['Past SLA', `${data.breached}`],
              ['Median first reply', mins(data.medianFirstResponseMin)],
              ['Median time to close', mins(data.medianCloseMin)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-line bg-surface p-3">
                <div className="text-xs font-semibold text-muted">{k}</div>
                <div className="mt-1 text-xl font-bold tabular-nums text-ink">{v}</div>
              </div>
            ))}
          </div>}
          {!isNew && <p className="text-xs text-muted">
            SLA: {sla.normal}h normal · {sla.high}h high priority (Settings → Tickets).
          </p>}
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-line bg-surface p-4">
              <h3 className="mb-3 text-sm font-semibold text-ink">By type</h3>
              <Bars data={data.byType} label={ticketTypeLabel} />
            </div>
            <div className="rounded-xl border border-line bg-surface p-4">
              <h3 className="mb-3 text-sm font-semibold text-ink">Why it happened</h3>
              <Bars data={data.byReason} label={(k) => codeLabel(REASON_CODES, k)} />
            </div>
            <div className="rounded-xl border border-line bg-surface p-4">
              <h3 className="mb-3 text-sm font-semibold text-ink">What was done</h3>
              <Bars data={data.byOutcome} label={(k) => codeLabel(RESOLUTION_CODES, k)} />
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="overflow-x-auto rounded-xl border border-line bg-surface p-4">
              <h3 className="mb-3 text-sm font-semibold text-ink">Reason → outcome</h3>
              {data.reasonOutcome.length === 0 ? (
                <p className="text-sm text-muted">Set reason + outcome on tickets to see this.</p>
              ) : (
                <table className="w-full text-sm" data-keep-table="">
                  <tbody>
                    {data.reasonOutcome.map((r) => (
                      <tr key={r.reason + r.outcome} className="border-t border-line first:border-0">
                        <td className="py-1.5 pr-2 text-ink">{codeLabel(REASON_CODES, r.reason) || r.reason}</td>
                        <td className="py-1.5 pr-2 text-muted">{codeLabel(RESOLUTION_CODES, r.outcome) || r.outcome}</td>
                        <td className="py-1.5 text-right tabular-nums">{r.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="overflow-x-auto rounded-xl border border-line bg-surface p-4">
              <h3 className="mb-3 text-sm font-semibold text-ink">By assignee</h3>
              <table className="w-full text-sm" data-keep-table="">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="pb-1 font-semibold">Agent</th>
                    <th className="pb-1 text-right font-semibold">Opened</th>
                    <th className="pb-1 text-right font-semibold">Closed</th>
                    <th className="pb-1 text-right font-semibold">Median close</th>
                  </tr>
                </thead>
                <tbody>
                  {data.agents.map((a) => (
                    <tr key={a.name} className="border-t border-line">
                      <td className="py-1.5 text-ink">{a.name}</td>
                      <td className="py-1.5 text-right tabular-nums">{a.opened}</td>
                      <td className="py-1.5 text-right tabular-nums">{a.closed}</td>
                      <td className="py-1.5 text-right tabular-nums">{mins(a.medianCloseMin)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
