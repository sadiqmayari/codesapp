'use client';

/**
 * New design: the month in numbers, sorted by who needs a word. Every figure
 * of the legacy table stays one tap away. Data and CSV stay in SummaryTab.
 */
import type { MonthlySummaryRow } from '@/lib/attendance';
import { Face, Tag, count, dur } from './team-parts';

const needsTalk = (r: MonthlySummaryRow) => r.absent > 0 || r.late >= 3 || r.autoClosed >= 3 || r.earlyLeaves >= 3 || (r.scheduledDays > 0 && r.attendancePct < 85);

function line(r: MonthlySummaryRow): string {
  const bits = [
    r.absent ? `missed ${count(r.absent, 'day')}` : '',
    r.late ? `late ${r.late} ${r.late === 1 ? 'time' : 'times'}` : '',
    r.earlyLeaves ? `left early ${r.earlyLeaves} ${r.earlyLeaves === 1 ? 'time' : 'times'}` : '',
    r.autoClosed ? `${count(r.autoClosed, 'day')} closed on ${r.autoClosed === 1 ? 'its' : 'their'} own` : '',
    r.leave ? `${count(r.leave, 'day')} leave` : '',
  ].filter(Boolean);
  if (!bits.length) return `Came all ${count(r.present + r.halfDay, 'day')}.`;
  const s = bits.join(', ');
  return `${s[0].toUpperCase()}${s.slice(1)}.`;
}

function Row({ r }: { r: MonthlySummaryRow }) {
  const max = Math.max(r.expectedMinutes, r.totalMinutes, 1);
  const facts: [string, string][] = [
    ['Work days', String(r.scheduledDays)],
    ['Came', `${r.present}${r.halfDay ? ` and ${count(r.halfDay, 'half day')}` : ''}`],
    ['Late', String(r.late)],
    ['Left early', String(r.earlyLeaves)],
    ['Closed on its own', String(r.autoClosed)],
    ['Missed', String(r.absent)],
    ['Leave', String(r.leave)],
    ['Hours', dur(r.totalMinutes)],
    ['Planned hours', dur(r.expectedMinutes)],
    ['Extra hours', dur(r.overtimeMinutes)],
    ['Attendance', `${r.attendancePct}%`],
  ];
  return (
    <li>
      <details>
        <summary>
          <Face name={r.name} size={36} />
          <span className="grow">
            <b>
              {r.name}
              {r.flexible && <Tag tone="move">Any hours</Tag>}
            </b>
            <small>{line(r)}</small>
            <span className="nk-meter" role="img" aria-label={`${dur(r.totalMinutes)} worked of ${dur(r.expectedMinutes)} planned`}>
              <b style={{ width: `${Math.min(100, (r.totalMinutes / max) * 100)}%` }} />
              {r.expectedMinutes > 0 && <i style={{ left: `${Math.min(100, (r.expectedMinutes / max) * 100)}%` }} />}
            </span>
          </span>
          <span className="pts nk-code">
            {r.attendancePct}%<em>{dur(r.totalMinutes)}</em>
          </span>
        </summary>
        <dl className="nkp-kv">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd className="nk-code">{v}</dd>
            </div>
          ))}
        </dl>
      </details>
    </li>
  );
}

export function SummaryNew({ rows }: { rows: MonthlySummaryRow[] }) {
  const talk = rows.filter(needsTalk).sort((a, b) => a.attendancePct - b.attendancePct);
  const good = rows.filter((r) => !needsTalk(r)).sort((a, b) => a.name.localeCompare(b.name));
  const late = rows.reduce((s, r) => s + r.late, 0);
  const missed = rows.reduce((s, r) => s + r.absent, 0);
  return (
    <div className="nk-stack">
      <h2 className="nkp-say">
        {talk.length ? `${count(talk.length, 'person', 'people')} worth a talk.` : 'Nobody needs a talk this month.'} {count(late, 'late day')}, {missed} missed.
      </h2>
      {talk.length > 0 && (
        <section className="nk-card nkp-ladder" aria-label="Worth a talk">
          <div className="nk-card-h">
            <h2>Worth a talk</h2>
            <span className="nk-count wait">{talk.length}</span>
          </div>
          <ol>
            {talk.map((r) => (
              <Row key={r.userId} r={r} />
            ))}
          </ol>
        </section>
      )}
      {good.length > 0 && (
        <section className="nk-card nkp-ladder" aria-label="All good">
          <div className="nk-card-h">
            <h2>All good</h2>
            <span className="nk-count">{good.length}</span>
          </div>
          <ol>
            {good.map((r) => (
              <Row key={r.userId} r={r} />
            ))}
          </ol>
        </section>
      )}
      <p className="nk-muted nk-sm">The line on each bar is the planned hours. Tap a person for every number.</p>
    </div>
  );
}
