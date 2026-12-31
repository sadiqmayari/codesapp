'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { formatMoney } from '@/lib/money';
import { fmtDateTime } from '@/lib/utils';
import { isPrivileged } from '@/lib/roles';
import { useAuth } from '@/context/auth-context';
import { KIND_LABEL, ROLE_HINT, ROLE_LABEL, usd, type GlOverview } from '@/lib/growth-lab';
import { EvenBar } from './even-bar';

const PHASES = ['test', 'scale', 'expand'] as const;
const PHASE_LABEL: Record<string, string> = { test: 'Test', scale: 'Grow what works', expand: 'Go wider', done: 'Finished' };
const AUTONOMY: Record<string, string> = { suggest: 'Only suggests', approve: 'Asks first', auto: 'Works alone' };
const STATUS: Record<string, { label: string; tone: '' | 'go' | 'wait' | 'stop' | 'move' }> = {
  proposed: { label: 'Waits for you', tone: 'wait' },
  drafted: { label: 'Waits for you', tone: 'wait' },
  approved: { label: 'Approved', tone: 'move' },
  running: { label: 'Working', tone: 'move' },
  queued: { label: 'In line', tone: '' },
  todo: { label: 'To do', tone: '' },
  done: { label: 'Done', tone: 'go' },
  failed: { label: 'Failed', tone: 'stop' },
  rejected: { label: 'You said no', tone: '' },
  undone: { label: 'Undone', tone: '' },
  skipped: { label: 'Skipped', tone: '' },
};

function Tag({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, tone: '' as const };
  return <span className={s.tone ? `nka-tag ${s.tone}` : 'nka-tag'}>{s.label}</span>;
}

/** New design: Growth Lab's first screen. What waits for a yes comes first, then the week, the 90 days and the team. */
export function LabOverviewNew({ data }: { data: GlOverview }) {
  const { user } = useAuth();
  const k = data.facts?.kpis ?? {};
  const cur = data.currency;
  const wallet = data.profile.wallet;
  const capUsd = data.usage.capCents / 100;
  const spentPct = data.usage.capCents ? Math.min(100, (data.usage.spentMicros / (data.usage.capCents * 10_000)) * 100) : 0;
  const netDelta = k.net?.prev && k.net.value != null ? ((k.net.value - k.net.prev) / k.net.prev) * 100 : null;
  const sprint = data.sprint;
  const phaseIdx = sprint ? PHASES.indexOf(sprint.phase as (typeof PHASES)[number]) : -1;

  return (
    <div className="nka-stack">
      {data.waiting > 0 ? (
        <Link href="/growth-lab?tab=approvals" className="nka-ask-you">
          <span className="n">{data.waiting}</span>
          <span className="nka-grow">
            <b>{data.waiting === 1 ? 'thing waits' : 'things wait'} for your yes</b>
            <small>Nothing risky goes out before you approve it.</small>
          </span>
          <ChevronRight size={22} />
        </Link>
      ) : (
        <div className="nka-ai nka-sm nka-muted">Nothing waits for you. The team asks here before anything risky goes out.</div>
      )}

      {!data.facts && (
        <div className="nka-note">
          The team has not looked at your numbers yet. Switch Growth Lab on in Settings, then press <b>Plan this week now</b>.
        </div>
      )}

      <div className="nka-two">
        <section className="nk-card">
          <div className="nk-card-h">
            <h2>This week</h2>
            {data.plan && <Tag status={data.plan.status} />}
          </div>
          {data.plan ? (
            <>
              <p className="nka-sm nka-muted">Week of {data.plan.week}</p>
              {data.plan.summary && <p className="nka-say" style={{ marginTop: 6 }}>{data.plan.summary}</p>}
              {!!data.plan.goals?.length && (
                <div className="nka-row nka-wrap" style={{ marginTop: 10, gap: 6 }}>
                  {data.plan.goals.map((g, i) => (
                    <span key={i} className="nka-tag" title={g.why}>{g.metric} · {g.value}</span>
                  ))}
                </div>
              )}
              <ul className="nka-diary" style={{ marginTop: 8 }}>
                {data.plan.tasks.map((t) => (
                  <li key={t.id}>
                    <span className="who">{ROLE_LABEL[t.role] ?? t.role}</span>
                    <span className="what" title={t.error ?? undefined}>
                      {t.title}
                      <small>{KIND_LABEL[t.kind] ?? t.kind}{t.error ? ` · ${t.error}` : ''}</small>
                    </span>
                    <Tag status={t.status} />
                  </li>
                ))}
                {!data.plan.tasks.length && <li className="nka-muted">No tasks this week.</li>}
              </ul>
            </>
          ) : (
            <p className="nka-sm nka-muted">No plan yet. The Strategist writes one every week on your plan day, or press Plan this week now.</p>
          )}
        </section>

        <div className="nka-stack">
          <section className="nk-card">
            <div className="nk-card-h"><h2>The 90 days</h2></div>
            {sprint ? (
              <>
                <div className="nka-row nka-base">
                  <span className="nk-code" style={{ fontSize: 44 }}>Day {sprint.day}</span>
                  <span className="nka-muted">of 90</span>
                </div>
                <div className="nka-phase" aria-hidden>
                  {PHASES.map((p, i) => (
                    <span key={p}>
                      <b style={{ width: `${Math.max(0, Math.min(100, ((sprint.day - i * 30) / 30) * 100))}%` }} />
                    </span>
                  ))}
                </div>
                <div className="nka-phase-cap">
                  {PHASES.map((p, i) => <span key={p} className={i === phaseIdx ? 'now' : undefined}>{PHASE_LABEL[p]}</span>)}
                </div>
                <p className="nka-say" style={{ marginTop: 10 }}>{sprint.focus}</p>
                {sprint.pace && sprint.target > 0 && (
                  <div className="nka-note" style={{ marginTop: 10 }}>
                    <div className="nka-row nka-between nka-wrap">
                      <span>This month against your target of <b className="nk-code">{formatMoney(sprint.target, cur)}</b></span>
                      <span className={sprint.pace.status === 'behind' ? 'nka-tag stop' : sprint.pace.status === 'ahead' ? 'nka-tag go' : 'nka-tag move'}>
                        {sprint.pace.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    {sprint.pace.neededPerDay != null && (
                      <p className="nka-sm nka-muted" style={{ marginTop: 4 }}>Needs {formatMoney(Math.round(sprint.pace.neededPerDay), cur)} net a day from here.</p>
                    )}
                  </div>
                )}
                <p className="nka-sm nka-muted" style={{ marginTop: 10 }}>
                  Nobody can promise first place in 90 days. The promise is: many ads tested each week, winners grown only on proof, every week checked against the target.
                </p>
              </>
            ) : (
              <p className="nka-sm nka-muted">Not started. Set a start date and a monthly target in Settings.</p>
            )}
          </section>

          <section className="nk-card">
            <div className="nk-card-h"><h2>Last 28 days</h2></div>
            <div className="nka-figs" style={{ gridTemplateColumns: '1fr' }}>
              <div className="nka-fig" style={{ cursor: 'default' }}>
                <span className="k">Net sales</span>
                <span className="v">{k.net?.value != null ? formatMoney(k.net.value, cur) : '—'}</span>
                <span className={netDelta == null ? 'd' : netDelta >= 0 ? 'd up' : 'd dn'}>{netDelta != null ? `${netDelta >= 0 ? '+' : '−'}${Math.abs(netDelta).toFixed(0)}%` : ''}</span>
              </div>
              <div className="nka-fig" style={{ cursor: 'default' }}>
                <span className="k">Spent on ads</span>
                <span className="v">{k.spend?.value != null ? formatMoney(k.spend.value, cur) : '—'}</span>
                <span className="d" />
              </div>
              <div className="nka-fig" style={{ cursor: 'default' }}>
                <span className="k">Back per rupee, after returns (ROAS)</span>
                <span className="v">{k.roas?.value != null ? k.roas.value.toFixed(2) : '—'}</span>
                <span className="d" />
              </div>
            </div>
            {k.roas?.value != null && k.breakEvenRoas?.value ? (
              <>
                <div style={{ marginTop: 10 }}><EvenBar value={k.roas.value} even={k.breakEvenRoas.value} small /></div>
                <div className="nka-even-cap"><span>0</span><span>You break even at {k.breakEvenRoas.value.toFixed(2)}</span></div>
              </>
            ) : null}
          </section>
        </div>
      </div>

      <section className="nk-card">
        <div className="nk-card-h">
          <h2>The team, last 7 days</h2>
          {isPrivileged(user?.role) && <Link href="/growth-lab?tab=settings" className="nka-btn quiet">Change who may act alone</Link>}
        </div>
        <ul className="nka-crew">
          {data.team.map((r) => (
            <li key={r.role}>
              <span className="nka-grow">
                <b>{r.label}</b>
                <small>{ROLE_HINT[r.role]}</small>
                <span className="nka-row nka-wrap" style={{ gap: 6, marginTop: 4 }}>
                  <span className="nka-tag">{AUTONOMY[r.autonomy] ?? r.autonomy}</span>
                  {r.running > 0 && <span className="nka-tag move">{r.running} working</span>}
                  {r.failed > 0 && <span className="nka-tag stop">{r.failed} failed</span>}
                </span>
              </span>
              <span className="cnt"><i>{r.waiting}</i> wait</span>
              <span className="cnt"><i>{r.done}</i> done</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="nka-two">
        <section className="nk-card">
          <div className="nk-card-h"><h2>Money the team may spend</h2></div>
          {wallet.enabled ? (
            <p className="nka-sm nka-muted">
              Budget <b className="nk-code" style={{ color: 'var(--nf-ink)', fontSize: 18 }}>{formatMoney(wallet.budget, wallet.currency)}</b> ·{' '}
              {wallet.mode === 'auto' ? 'grows on its own inside your limits' : 'asks before it grows'}
            </p>
          ) : (
            <p className="nka-sm nka-muted">Off. Give the team a budget in Settings.</p>
          )}
          {data.walletPlan ? (
            <div className="nka-figs" style={{ gridTemplateColumns: '1fr', marginTop: 6 }}>
              <div className="nka-fig" style={{ cursor: 'default' }}>
                <span className="k">On making ads · {data.walletPlan.creativeCount} pieces{data.walletPlan.cheapPath ? ', cheap way' : ''}</span>
                <span className="v">{formatMoney(data.walletPlan.creatives, wallet.currency)}</span>
              </div>
              <div className="nka-fig" style={{ cursor: 'default' }}>
                <span className="k">On running ads · {formatMoney(data.walletPlan.dailyAdBudget, wallet.currency)} a day for {data.walletPlan.testDays} days</span>
                <span className="v">{formatMoney(data.walletPlan.ads, wallet.currency)}</span>
              </div>
            </div>
          ) : (
            <p className="nka-sm nka-muted" style={{ marginTop: 6 }}>Tell the team how much it may spend and which campaign to manage.</p>
          )}
          <p className="nka-sm nka-muted" style={{ marginTop: 10 }}>
            Each ad must spend about twice your break-even cost per order before it is judged. Losers are paused, winners grow in steps of 20%, and the budget only grows from profit after returns.
          </p>
          <div style={{ marginTop: 12 }}>
            <div className="nka-row nka-between nka-sm">
              <span className="nka-muted">Spent on making content this month</span>
              <b className="nk-code" style={{ fontSize: 18 }}>{usd(data.usage.spentMicros)} of ${capUsd.toFixed(0)}</b>
            </div>
            <div className="nk-meter" role="img" aria-label={`${spentPct.toFixed(0)}% of the monthly limit used`}>
              <b style={{ width: `${spentPct}%`, background: spentPct > 85 ? 'var(--nka-stop)' : 'var(--nf-ink)' }} />
            </div>
          </div>
        </section>

        {data.launch ? (
          <section className="nk-card">
            <div className="nk-card-h">
              <h2>Starting from zero</h2>
              <span className="nk-code" style={{ fontSize: 22 }}>{data.launch.pct}%</span>
            </div>
            <div className="nka-stack">
              {data.launch.stages.map((s) => (
                <div key={s.key}>
                  <div className="nka-row nka-between">
                    <b>{s.title}{data.launch!.current === s.key ? ' · now' : ''}</b>
                    <span className="nka-sm nka-muted">{s.complete} of {s.total}</span>
                  </div>
                  <ul className="nka-sm" style={{ marginTop: 4 }}>
                    {s.steps.map((st) => (
                      <li key={st.key} className={st.done ? 'nka-muted' : undefined} style={{ padding: '3px 0', textDecoration: st.done ? 'line-through' : undefined }}>
                        {st.done ? '✓ ' : '○ '}{st.label}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section className="nk-card">
            <div className="nk-card-h"><h2>What just happened</h2></div>
            <ul className="nka-diary">
              {data.recent.map((a) => (
                <li key={a.id}>
                  <span className="what">
                    {a.title}
                    <small>{fmtDateTime(a.updated_at)}</small>
                  </span>
                  <Tag status={a.status} />
                </li>
              ))}
              {!data.recent.length && <li className="nka-muted">Nothing yet.</li>}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
