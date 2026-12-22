'use client';

/**
 * New design: the performance board as a ladder. Who leads, how far behind
 * the next person is, and every number of a person one tap away (so a phone
 * needs no wide table). Rows and money rules come from the API as they are:
 * money shows only where the legacy table shows it.
 */
import Link from 'next/link';
import { fmtDuration, fmtMoney, pct, type TeamRow, type TeamView } from '@/lib/performance';
import { Face, first, num } from './team-parts';

function Facts({ r, view, privileged }: { r: TeamRow; view: TeamView; privileged: boolean }) {
  const cur = view.currency;
  const rows: [string, string][] =
    view.board === 'sales'
      ? [
          ['Orders created', `${num(r.sales.placed)}${r.sales.cancelled ? ` (${r.sales.cancelled} cancelled)` : ''}`],
          ['Shipped', num(r.sales.shipped ?? 0)],
          ['Delivered', num(r.sales.delivered)],
          ['On the way', num(r.sales.inTransit ?? 0)],
          ['Came back', `${num(r.sales.returned)}${r.returnRate == null ? '' : ` (${pct(r.returnRate, 1)} of shipped)`}`],
          ...(privileged ? ([['Net sales', fmtMoney(r.sales.net ?? null, cur)]] as [string, string][]) : []),
          ['Confirmed', num(r.confirmed)],
          ['First reply', fmtDuration(r.medianRespSec)],
        ]
      : [
          ['Packed', num(r.ops.packed)],
          ['Booked', num(r.ops.booked)],
          ['Returns taken in', num(r.ops.returnsReceived)],
          ['Packed right', r.packAccuracy == null ? '—' : pct(r.packAccuracy, 1)],
        ];
  if (view.totals.commission != null)
    rows.push(['Commission', `${r.commission == null ? '—' : fmtMoney(r.commission, cur)}${r.commissionProjected != null ? `, on pace for ${fmtMoney(r.commissionProjected, cur)}` : ''}`]);
  return (
    <dl className="nkp-kv">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd className="nk-code">{v}</dd>
        </div>
      ))}
      <div className="wide">
        <dt>
          Level {r.level}, {r.levelTitle}
          {r.streak > 1 ? ` · ${r.streak} days in a row` : ''}
          {r.badges.length ? ` · ${r.badges.map((b) => b.label).join(', ')}` : ''}
        </dt>
        <dd>
          <Link href={`/performance/agent/${r.userId}`} className="nk-a">
            Open {first(r.name)}
          </Link>
        </dd>
      </div>
    </dl>
  );
}

export function LadderNew({ view, privileged }: { view: TeamView; privileged: boolean }) {
  const rows = view.rows;
  if (!rows.length) return null;
  const top = rows[0];
  const max = Math.max(1, top.points);
  const lead = rows.length > 1 ? top.points - rows[1].points : 0;
  const say =
    top.points <= 0
      ? 'No points yet in this period.'
      : rows.length === 1
        ? `${first(top.name)} has ${num(top.points)} points.`
        : lead === 0
          ? `${first(top.name)} and ${first(rows[1].name)} are level at the top.`
          : `${first(top.name)} leads by ${num(lead)} points.`;

  return (
    <section className="nk-card nkp-ladder" aria-label="Ranking">
      <p className="nk-muted nk-sm">{view.board === 'ops' ? 'Warehouse board' : 'Sales board'} · by points</p>
      <h2 className="nkp-say">{say}</h2>
      <ol>
        {rows.map((r, i) => {
          const gap = i > 0 ? rows[i - 1].points - r.points : 0;
          const sub =
            view.board === 'sales'
              ? `${num(r.sales.placed)} orders, ${num(r.sales.delivered)} delivered${r.returnRate == null ? '' : `, ${pct(r.returnRate, 0)} came back`}`
              : `${num(r.ops.packed)} packed, ${num(r.ops.booked)} booked`;
          return (
            <li key={r.userId} style={{ marginTop: i > 0 ? Math.min(28, Math.round((gap / max) * 80)) : 0 }}>
              {i > 0 && gap > 0 && <span className="gap">{num(gap)} behind</span>}
              <details>
                <summary>
                  <span className="rank nk-code">{r.rank}</span>
                  <Face name={r.name} size={36} />
                  <span className="grow">
                    <b>{r.name}</b>
                    <small>{sub}</small>
                    <span className="nk-meter" aria-hidden="true">
                      <b style={{ width: `${Math.max(2, (Math.max(0, r.points) / max) * 100)}%` }} />
                    </span>
                  </span>
                  <span className="pts nk-code">
                    {num(r.points)}
                    {r.move ? <em className={r.move > 0 ? 'nk-up' : 'nk-down'}>{r.move > 0 ? `up ${r.move}` : `down ${-r.move}`}</em> : null}
                  </span>
                </summary>
                <Facts r={r} view={view} privileged={privileged} />
              </details>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
