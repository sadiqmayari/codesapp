'use client';

import Link from 'next/link';
import { CheckCircle2, Circle, Flag, Rocket, Target, Wallet } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { CountUp } from '@/components/motion/count-up';
import { formatMoney } from '@/lib/money';
import { cn, fmtDateTime } from '@/lib/utils';
import { KIND_LABEL, ROLE_HINT, ROLE_LABEL, usd, type GlOverview } from '@/lib/growth-lab';

const AUTONOMY_TONE: Record<string, BadgeTone> = { suggest: 'neutral', approve: 'info', auto: 'success' };
export const STATUS_TONE: Record<string, BadgeTone> = {
  proposed: 'violet',
  approved: 'info',
  running: 'info',
  done: 'success',
  failed: 'danger',
  rejected: 'neutral',
  undone: 'neutral',
  queued: 'neutral',
  drafted: 'violet',
  skipped: 'neutral',
  todo: 'neutral',
};
const PHASE_LABEL: Record<string, string> = { test: 'Test', scale: 'Scale winners', expand: 'Expand', done: 'Finished' };

export function OverviewTab({ data }: { data: GlOverview; reload: () => void }) {
  const k = data.facts?.kpis ?? {};
  const cur = data.currency;
  const spentPct = data.usage.capCents ? Math.min(100, (data.usage.spentMicros / (data.usage.capCents * 10_000)) * 100) : 0;
  return (
    <div className="space-y-4">
      {/* Headline strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label="Net sales · 28 days" value={k.net?.value != null ? formatMoney(k.net.value, cur) : '—'} prev={k.net?.prev} now={k.net?.value} />
        <Tile label="Ad spend · 28 days" value={k.spend?.value != null ? formatMoney(k.spend.value, cur) : '—'} />
        <Tile label="ROAS (after returns)" value={k.roas?.value != null ? `${k.roas.value.toFixed(2)}×` : '—'} sub={k.breakEvenRoas?.value ? `break-even ${k.breakEvenRoas.value.toFixed(2)}×` : undefined} />
        <Tile label="Waiting for you" value={String(data.waiting)} href="/growth-lab?tab=approvals" />
        <Tile label="Creative budget · month" value={usd(data.usage.spentMicros)} sub={`of $${(data.usage.capCents / 100).toFixed(0)}`} bar={spentPct} />
      </div>

      {!data.facts && (
        <Card>
          <CardBody className="pt-5 text-sm text-muted">
            The team has not looked at your numbers yet. Switch Growth Lab on in Settings, then press <b>Plan this week now</b>.
          </CardBody>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Sprint */}
        <Card className="lg:col-span-1">
          <CardHeader title={<span className="inline-flex items-center gap-1.5"><Target className="h-4 w-4 text-violet-600" /> 90-day sprint</span>} description={data.sprint ? `Day ${data.sprint.day} of 90 · ${PHASE_LABEL[data.sprint.phase] ?? data.sprint.phase}` : 'Not started — set a start date and a monthly target in Settings'} />
          <CardBody>
            {data.sprint ? (
              <div className="space-y-3">
                <div className="h-2 w-full overflow-hidden rounded-full bg-sunken">
                  <div className="h-full rounded-full bg-violet-600 transition-all" style={{ width: `${Math.min(100, (data.sprint.day / 90) * 100)}%` }} />
                </div>
                <div className="grid grid-cols-3 text-center text-xs font-semibold text-muted">
                  {(['test', 'scale', 'expand'] as const).map((p) => (
                    <span key={p} className={cn(data.sprint!.phase === p && 'text-violet-700')}>{PHASE_LABEL[p]}</span>
                  ))}
                </div>
                <p className="text-sm text-ink">{data.sprint.focus}</p>
                {data.sprint.pace && data.sprint.target > 0 && (
                  <div className="rounded-lg bg-sunken p-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-muted">This month vs target {formatMoney(data.sprint.target, cur)}</span>
                      <Badge tone={data.sprint.pace.status === 'behind' ? 'danger' : data.sprint.pace.status === 'ahead' ? 'success' : 'info'}>{data.sprint.pace.status.replace('_', ' ')}</Badge>
                    </div>
                    {data.sprint.pace.neededPerDay != null && <p className="mt-1 text-xs text-muted">Needs {formatMoney(Math.round(data.sprint.pace.neededPerDay), cur)} net a day from here.</p>}
                  </div>
                )}
                <p className="text-xs text-muted">No AI can promise #1 in 90 days. What the team promises: many creatives tested every week, winners scaled only on proof, every week measured against the target.</p>
              </div>
            ) : (
              <EmptyState compact icon={Target} title="No sprint running" description="Settings → Sprint" />
            )}
          </CardBody>
        </Card>

        {/* This week's plan */}
        <Card className="lg:col-span-2">
          <CardHeader
            title={<span className="inline-flex items-center gap-1.5"><Flag className="h-4 w-4 text-violet-600" /> This week’s plan</span>}
            description={data.plan ? `Week of ${data.plan.week} · ${data.plan.status}` : 'No plan yet'}
            action={data.plan && <Badge tone={STATUS_TONE[data.plan.status] ?? 'neutral'}>{data.plan.status}</Badge>}
          />
          <CardBody>
            {data.plan ? (
              <div className="space-y-3">
                {data.plan.summary && <p className="text-sm text-ink">{data.plan.summary}</p>}
                {!!data.plan.goals?.length && (
                  <div className="flex flex-wrap gap-2">
                    {data.plan.goals.map((g, i) => (
                      <span key={i} title={g.why} className="rounded-lg border border-line px-2.5 py-1 text-xs"><b>{g.metric}</b> · {g.value}</span>
                    ))}
                  </div>
                )}
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {data.plan.tasks.map((t) => (
                    <li key={t.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <Badge tone="neutral" className="w-24 justify-center">{ROLE_LABEL[t.role] ?? t.role}</Badge>
                      <span className="min-w-0 flex-1 truncate" title={t.error ?? undefined}>{t.title}</span>
                      <span className="hidden text-xs text-muted sm:inline">{KIND_LABEL[t.kind] ?? t.kind}</span>
                      <Badge tone={STATUS_TONE[t.status] ?? 'neutral'}>{t.status}</Badge>
                    </li>
                  ))}
                  {!data.plan.tasks.length && <li className="px-3 py-3 text-sm text-muted">No tasks this week.</li>}
                </ul>
              </div>
            ) : (
              <EmptyState compact icon={Flag} title="No plan yet" description="The Strategist writes one every week on your plan day, or press Plan this week now." />
            )}
          </CardBody>
        </Card>
      </div>

      {/* Team */}
      <Card>
        <CardHeader title="The team" description="What each role did in the last 7 days. Autonomy is set per role in Settings." />
        <CardBody>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.team.map((r) => (
              <div key={r.role} className="hover-lift rounded-xl border border-line p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-ink">{r.label}</span>
                  <Badge tone={AUTONOMY_TONE[r.autonomy]}>{r.autonomy}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted">{ROLE_HINT[r.role]}</p>
                <div className="mt-2 flex gap-3 text-xs">
                  <span><b className="text-violet-700">{r.waiting}</b> waiting</span>
                  <span><b className="text-emerald-700">{r.done}</b> done</span>
                  {r.running > 0 && <span><b>{r.running}</b> running</span>}
                  {r.failed > 0 && <span className="text-red-700"><b>{r.failed}</b> failed</span>}
                </div>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Wallet */}
        <Card>
          <CardHeader title={<span className="inline-flex items-center gap-1.5"><Wallet className="h-4 w-4 text-violet-600" /> Growth wallet</span>} description={data.profile.wallet.enabled ? `Budget ${formatMoney(data.profile.wallet.budget, data.profile.wallet.currency)} · ${data.profile.wallet.mode === 'auto' ? 'scales on its own within limits' : 'asks before scaling'}` : 'Off — give the team a budget in Settings'} />
          <CardBody>
            {data.walletPlan ? (
              <div className="grid grid-cols-2 gap-3 text-sm">
                <Mini label="On creatives" value={formatMoney(data.walletPlan.creatives, data.profile.wallet.currency)} sub={`${data.walletPlan.creativeCount} creatives${data.walletPlan.cheapPath ? ' · cheap path' : ''}`} />
                <Mini label="On ads" value={formatMoney(data.walletPlan.ads, data.profile.wallet.currency)} sub={`${formatMoney(data.walletPlan.dailyAdBudget, data.profile.wallet.currency)}/day for ${data.walletPlan.testDays} days`} />
                <p className="col-span-2 text-xs text-muted">Each creative must spend about 2× your break-even cost per order before it is judged. Losers are paused, winners get +20% steps, and the budget only grows from profit after returns.</p>
              </div>
            ) : (
              <p className="text-sm text-muted">Tell the team how much it may spend (e.g. Rs 10,000) and which campaign to manage.</p>
            )}
          </CardBody>
        </Card>

        {/* Launch / recent */}
        {data.launch ? (
          <Card>
            <CardHeader title={<span className="inline-flex items-center gap-1.5"><Rocket className="h-4 w-4 text-violet-600" /> Launch mode · {data.launch.pct}%</span>} description="A brand from zero: each stage unlocks the next." />
            <CardBody className="space-y-3">
              {data.launch.stages.map((s) => (
                <div key={s.key}>
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span className={cn(data.launch!.current === s.key && 'text-violet-700')}>{s.title}</span>
                    <span className="text-xs text-muted">{s.complete}/{s.total}</span>
                  </div>
                  <ul className="mt-1 space-y-0.5">
                    {s.steps.map((st) => (
                      <li key={st.key} className="flex items-start gap-1.5 text-xs">
                        {st.done ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" /> : <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />}
                        <span className={cn(st.done ? 'text-muted line-through' : 'text-ink')}>{st.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </CardBody>
          </Card>
        ) : (
          <Card>
            <CardHeader title="Latest activity" />
            <CardBody>
              <ul className="space-y-1.5">
                {data.recent.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 text-sm">
                    <Badge tone={STATUS_TONE[a.status] ?? 'neutral'}>{a.status}</Badge>
                    <span className="min-w-0 flex-1 truncate">{a.title}</span>
                    <span className="text-xs text-muted">{fmtDateTime(a.updated_at)}</span>
                  </li>
                ))}
                {!data.recent.length && <li className="text-sm text-muted">Nothing yet.</li>}
              </ul>
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}

function Tile({ label, value, sub, href, bar, prev, now }: { label: string; value: string; sub?: string; href?: string; bar?: number; prev?: number | null; now?: number | null }) {
  const delta = prev && now != null ? ((now - prev) / prev) * 100 : null;
  const body = (
    <div className="enter hover-lift h-full rounded-xl border border-line bg-surface p-3">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="mt-1 text-xl font-extrabold text-ink"><CountUp value={value} /></p>
      <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
        {sub && <span>{sub}</span>}
        {delta != null && <span className={delta >= 0 ? 'text-emerald-700' : 'text-red-700'}>{delta >= 0 ? '▲' : '▼'} {Math.abs(delta).toFixed(0)}%</span>}
      </div>
      {bar != null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken">
          <div className={cn('h-full rounded-full', bar > 85 ? 'bg-red-500' : 'bg-violet-600')} style={{ width: `${bar}%` }} />
        </div>
      )}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function Mini({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg bg-sunken p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="text-base font-bold text-ink">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </div>
  );
}
