'use client';

/**
 * New design: the top of "My performance" for an agent (sales) or a packer
 * (warehouse). What I earned, where I stand, how far the next person is, my
 * target, then my own numbers. All values are the ones MyViewPanel loads.
 */
import { fmtMetric, PERIOD_LABEL } from '@/lib/contests';
import { fmtDuration, fmtMoney, monthLabel, pct, type MyView } from '@/lib/performance';
import { Tag, count, first, num } from './team-parts';

const PACE_WORD: Record<string, { word: string; tone?: 'go' | 'wait' | 'stop' | 'move' }> = {
  done: { word: 'Reached', tone: 'go' },
  ahead: { word: 'Ahead', tone: 'go' },
  on_track: { word: 'On track', tone: 'move' },
  behind: { word: 'Behind', tone: 'stop' },
  no_data: { word: 'No data yet' },
};

export function MyPerfNew({ data, firstName }: { data: MyView; firstName: string }) {
  const me = data.me;
  const ops = data.board === 'ops';
  const cur = data.currency;
  const total = data.commission?.plans?.reduce((t, p) => t + p.amount, 0) ?? null;
  const month = monthLabel(data.commission?.month ?? data.month) || 'this month';
  const lvl = data.level;

  const place = !me
    ? 'You are not on the board yet. Every order, confirmation and reply earns points.'
    : me.rank === 1
      ? `You are first of ${data.rankOf}.`
      : `You are ${me.rank} of ${data.rankOf}.${data.gapToNext ? ` ${first(data.gapToNext.name)} is ${num(data.gapToNext.points)} points ahead.` : ''}`;

  const facts: [string, string, string?][] = ops
    ? [
        ['Parcels packed', num(me?.ops.packed ?? 0)],
        ['Parcels booked', num(me?.ops.booked ?? 0)],
        ['Returns taken in', num(me?.ops.returnsReceived ?? 0)],
        ['Packed right', pct(me?.packAccuracy ?? null, 1), me?.ops.packErrors ? `${count(me.ops.packErrors, 'wrong item')}` : undefined],
      ]
    : [
        ['Net sales', fmtMoney(me?.sales.net ?? null, cur), me ? `${fmtMoney(me.sales.deliveredValue ?? 0, cur)} delivered, ${fmtMoney(me.sales.pendingValue ?? 0, cur)} still open` : undefined],
        ['Orders I made', num(me?.sales.placed ?? 0), `${num(me?.sales.delivered ?? 0)} delivered, ${num(me?.sales.inTransit ?? 0)} on the way`],
        ['Orders I confirmed', num(me?.confirmed ?? 0)],
        ['Came back', pct(me?.returnRate ?? null, 1), `${num(me?.sales.returned ?? 0)} of ${num(me?.sales.shipped ?? 0)} shipped · team ${pct(data.teamAvg.returnRate, 1)}`],
        ['First reply', fmtDuration(me?.medianRespSec ?? null), `team ${fmtDuration(data.teamAvg.medianRespSec)}`],
      ];

  return (
    <section className="nk-card nkp-myperf">
      <p className="nk-muted nk-sm">
        {firstName}, commission in {month}
      </p>
      <p className="nk-hero">{total == null ? '—' : fmtMoney(total, cur)}</p>
      <p className="nkp-line">
        {total == null
          ? 'You are not on a commission plan.'
          : data.commissionProjected != null
            ? `At this pace you finish ${month} on ${fmtMoney(data.commissionProjected, cur)}. It is a draft until pay is approved.`
            : 'It is a draft until pay is approved.'}
      </p>

      <div className="nkp-stand">
        <span className="rank nk-code">{me ? me.rank : '—'}</span>
        <div className="grow">
          <b>{place}</b>
          <small>
            Level {lvl.level}, {lvl.title} · {num(lvl.xp)} XP
            {lvl.nextXp ? `, ${num(lvl.nextXp - lvl.xp)} to level ${lvl.level + 1}` : ''}
            {me && me.streak > 1 ? ` · ${me.streak} days in a row` : ''}
          </small>
          <span className="nk-meter" aria-hidden="true">
            <b style={{ width: `${Math.round(lvl.progress * 100)}%` }} />
          </span>
        </div>
      </div>
      {!ops && data.salesGap && (
        <p className="nkp-line">
          <Tag tone="wait">Close</Tag> {first(data.salesGap.name)} is {fmtMoney(data.salesGap.amount, cur)} ahead of you in sales.
        </p>
      )}
      {!ops && data.shared?.sales && !data.salesGap && me && (me.sales.net ?? 0) > 0 && (
        <p className="nkp-line">
          <Tag tone="go">Top</Tag> You are the top seller in this period.
        </p>
      )}

      {data.targets.map((t) => (
        <div key={`${t.id}-${t.periodType}`} className="nkp-target">
          <p>
            <b>
              {PERIOD_LABEL[t.periodType]} target: {t.metricLabel.toLowerCase()}
            </b>
            <Tag tone={PACE_WORD[t.status]?.tone}>{PACE_WORD[t.status]?.word ?? t.status}</Tag>
          </p>
          <span className="nk-meter" role="img" aria-label={`${fmtMetric(t.unit, t.current, cur)} of ${fmtMetric(t.unit, t.targetValue, cur)}`}>
            <b style={{ width: `${Math.max(0, Math.min(100, t.pct))}%` }} />
            {!t.lowerIsBetter && t.status !== 'done' && <i style={{ left: `${Math.round(t.elapsed * 100)}%` }} />}
          </span>
          <small>
            <span className="nk-code">{fmtMetric(t.unit, t.current, cur)}</span> of {t.lowerIsBetter ? 'under ' : ''}
            {fmtMetric(t.unit, t.targetValue, cur)}
            {!t.lowerIsBetter && t.status !== 'done' && t.needPerDay != null && t.needPerDay > 0 ? ` · ${fmtMetric(t.unit, Math.ceil(t.needPerDay), cur)} a day gets you there` : ''}
          </small>
        </div>
      ))}

      <dl className="nkp-kv flat">
        {facts.map(([k, v, sub]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="nk-code">{v}</dd>
            {sub && <dd className="sub">{sub}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}
