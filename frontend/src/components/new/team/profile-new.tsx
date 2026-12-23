'use client';

/**
 * New design: the top of a person's performance page. Who it is, where they
 * stand, then their headline numbers. Same values the legacy header and KPI
 * tiles show; money stays hidden when the API hides it.
 */
import { ROLE_LABELS } from '@/lib/crm-types';
import { fmtDuration, fmtMoney, monthLabel, pct, type AgentProfile } from '@/lib/performance';
import { fmtDateTime } from '@/lib/utils';
import { Face, Tag, count, first, num } from './team-parts';

export function ProfileTopNew({ data }: { data: AgentProfile }) {
  const r = data.row;
  const ops = data.board === 'ops';
  const cur = data.currency;
  const t = data.teamTotals;
  const teamRR = t && t.shipped ? t.returned / t.shipped : null;
  const month = monthLabel(data.month ?? '') || 'this month';
  const role = (ROLE_LABELS[data.user.role as keyof typeof ROLE_LABELS] ?? data.user.role).replace(/ \(.*\)$/, '');

  const say = !r
    ? `${first(data.user.name)} has no activity in this period.`
    : r.rank === 1
      ? `${first(data.user.name)} is first of ${data.rankOf} with ${num(r.points)} points.`
      : `${first(data.user.name)} is ${r.rank} of ${data.rankOf} with ${num(r.points)} points.`;

  const facts: [string, string, string?, ('good' | 'bad')?][] = !r
    ? []
    : ops
      ? [
          ['Packed', num(r.ops.packed)],
          ['Booked', num(r.ops.booked)],
          ['Dispatched', num(r.ops.dispatched)],
          ['Returns taken in', num(r.ops.returnsReceived)],
          ['Packed right', pct(r.packAccuracy, 1), count(r.ops.packErrors, 'wrong item ticket'), r.ops.packErrors ? 'bad' : 'good'],
          ['Commission', r.commission == null ? '—' : fmtMoney(r.commission, cur), month],
        ]
      : [
          ...(!data.moneyHidden ? ([['Net sales', fmtMoney(r.sales.net ?? null, cur), `${fmtMoney(r.sales.deliveredValue ?? 0, cur)} delivered`]] as [string, string, string][]) : []),
          ['Orders kept', num(r.sales.kept), `${num(r.sales.placed)} placed`],
          ['Confirmed', num(r.confirmed)],
          [
            'Came back',
            pct(r.returnRate, 1),
            `${num(r.sales.returned)} of ${num(r.sales.shipped ?? 0)} shipped · team ${pct(teamRR, 1)}`,
            r.returnRate != null && teamRR != null ? (r.returnRate <= teamRR ? 'good' : 'bad') : undefined,
          ],
          ['First reply', fmtDuration(r.medianRespSec), `team ${fmtDuration(t?.medianRespSec ?? null)}`],
          ...(r.commission != null ? ([['Commission', fmtMoney(r.commission, cur), month]] as [string, string, string][]) : []),
        ];

  return (
    <section className="nk-card nkp-person">
      <div className="who">
        <Face name={data.user.name} size={56} />
        <div className="grow">
          <h1>{data.user.name}</h1>
          <p className="nk-muted nk-sm">
            {role}
            {r ? ` · Level ${r.level}, ${r.levelTitle}` : ''}
            {r && r.streak > 1 ? ` · ${r.streak} days in a row` : ''} · Joined {fmtDateTime(data.user.joinedAt).split(',')[0]}
            {data.user.status === 'suspended' && <Tag tone="stop">Suspended</Tag>}
          </p>
        </div>
      </div>
      <h2 className="nkp-say">{say}</h2>
      {facts.length > 0 && (
        <dl className="nkp-kv flat big">
          {facts.map(([k, v, sub, tone]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd className="nk-code">{v}</dd>
              {sub && <dd className={`sub ${tone ?? ''}`}>{sub}</dd>}
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
