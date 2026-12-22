'use client';

/**
 * New design: who is in today. One line per person on a shared hour axis:
 * the plan as an outline, the real time as a bar. Same data as the legacy
 * lanes (TodayBoardTab owns loading, live updates and the export).
 */
import { Download } from 'lucide-react';
import { fmtClock, type BoardLane, type RefusedCheckin, type TodayBoard, type TodayPerson } from '@/lib/attendance';
import { fmtDateTime } from '@/lib/utils';
import { LocationPin, RefusedChip, locationLabel } from '@/components/team/attendance/check-in-location';
import { Axis, DayBar, Face, Lines, Tag, andList, axisFor, count, dayLong, dur, first, spanOf, type DayAxis, type DaySpan } from './team-parts';

const GROUPS: { key: BoardLane[]; title: string; tone?: 'stop' | 'wait' }[] = [
  { key: ['absent', 'not_in'], title: 'Not in', tone: 'stop' },
  { key: ['late'], title: 'Came late', tone: 'wait' },
  { key: ['in'], title: 'In' },
  { key: ['out'], title: 'Gone home' },
  { key: ['leave', 'off'], title: 'Away today' },
];

const sinceMin = (iso: string | null, end?: string | null) =>
  iso ? Math.max(0, Math.round(((end ? new Date(end).getTime() : Date.now()) - new Date(iso).getTime()) / 60000)) : 0;

function spanFor(p: TodayPerson): DaySpan {
  return spanOf({
    start: p.start,
    end: p.end,
    flexible: p.flexible,
    requiredMinutes: p.requiredMinutes,
    checkInAt: p.checkInAt,
    checkOutAt: p.checkOutAt,
    lateByMin: p.lateByMin,
    state: p.lane === 'absent' ? 'miss' : p.lane === 'leave' ? 'away' : p.lane === 'off' ? 'off' : undefined,
  });
}

function words(p: TodayPerson): string {
  if (p.lane === 'late') return `Came ${fmtClock(p.checkInAt)}, ${p.lateByMin} min late${p.halfDay ? ', half day' : ''}`;
  if (p.lane === 'in') return `Came ${fmtClock(p.checkInAt)}, ${dur(sinceMin(p.checkInAt))} so far${p.requiredMinutes ? ` of ${dur(p.requiredMinutes)}` : ''}`;
  if (p.lane === 'out') return `${fmtClock(p.checkInAt)} to ${fmtClock(p.checkOutAt)}, ${dur(sinceMin(p.checkInAt, p.checkOutAt))}`;
  if (p.lane === 'leave') return 'On leave';
  if (p.lane === 'off') return 'Day off';
  if (p.lane === 'absent') return 'Check-in closed, did not come';
  return p.flexible ? 'Any hours, not started' : `Starts ${p.start}`;
}

function Row({ p, ax }: { p: TodayPerson; ax: DayAxis }) {
  const here = p.lane === 'in' || p.lane === 'late' || p.lane === 'out';
  return (
    <li className="nkp-row">
      <div className="who">
        <Face name={p.name} size={36} />
        <div className="grow">
          <b>
            {p.name}
            {p.flexible && <Tag tone="move">Any hours</Tag>}
            {p.autoClosedYesterday && <Tag tone="wait">Yesterday closed on its own</Tag>}
          </b>
          <small>{words(p)}</small>
        </div>
        {p.checkInLocation && here && <LocationPin loc={p.checkInLocation} at={p.checkInAt} title={p.name} label={locationLabel(p.checkInLocation)} />}
      </div>
      <div className="track">
        <Lines ax={ax} />
        <DayBar x={spanFor(p)} ax={ax} label={`${p.name}: ${words(p)}`} />
      </div>
      {p.refused && (
        <div className="extra">
          <RefusedChip at={p.refused.at} message={p.refused.message} location={p.refused.location} name={p.name} count={p.refused.count} />
        </div>
      )}
    </li>
  );
}

export function TodayBoardNew({ board, refused, onExport }: { board: TodayBoard; refused: RefusedCheckin[] | null; onExport: () => void }) {
  const ax = axisFor(board.people.map(spanFor), true);
  const due = board.people.filter((p) => p.lane !== 'leave' && p.lane !== 'off');
  const came = due.filter((p) => p.lane === 'in' || p.lane === 'late' || p.lane === 'out');
  const missing = board.people.filter((p) => p.lane === 'absent');
  const late = board.people.filter((p) => p.lane === 'late');

  let headline = due.length ? `${came.length} of ${due.length} came in today.` : 'Nobody is due in today.';
  if (missing.length) headline += ` ${andList(missing.slice(0, 3).map((p) => first(p.name)))}${missing.length > 3 ? ` and ${missing.length - 3} more` : ''} did not come.`;
  else if (late.length) headline += ` ${count(late.length, 'person', 'people')} came late.`;

  return (
    <div className="nk-stack nkp-today">
      <div className="nkp-top">
        <div>
          <p className="nk-muted nk-sm">
            {dayLong(board.date)}
            {board.holidayName ? ` · Holiday: ${board.holidayName}` : ''}
          </p>
          <h2 className="nkp-say">{headline}</h2>
        </div>
        <button type="button" className="nkp-ghost" onClick={onExport}>
          <Download size={16} aria-hidden="true" /> Export
        </button>
      </div>

      <section className="nk-card nkp-daycard">
        <div className="nkp-row axis" aria-hidden="true">
          <span />
          <Axis ax={ax} />
        </div>
        {GROUPS.map((g) => {
          const people = board.people.filter((p) => g.key.includes(p.lane));
          if (!people.length) return null;
          return (
            <div key={g.title} className="nkp-group">
              <h3>
                {g.title} <span className={`nk-count ${g.tone ?? ''}`}>{people.length}</span>
              </h3>
              <ul>
                {people.map((p) => (
                  <Row key={p.userId} p={p} ax={ax} />
                ))}
              </ul>
            </div>
          );
        })}
        <div className="nkp-leg">
          <span>
            <i className="k plan" /> Planned hours
          </span>
          <span>
            <i className="k work" /> Worked
          </span>
          <span>
            <i className="k late" /> Late
          </span>
          <span>
            <i className="k more" /> Extra
          </span>
        </div>
      </section>

      {refused && refused.length > 0 && (
        <section className="nk-card">
          <div className="nk-card-h">
            <h2>Check-ins refused, last 7 days</h2>
          </div>
          <p className="nk-muted nk-sm">Tried from outside the office, with location off, weak GPS or off the office WiFi.</p>
          <ul className="nkp-plain">
            {refused.map((r) => (
              <li key={r.id}>
                <div className="grow">
                  <b>{r.name}</b>
                  <small>
                    {fmtDateTime(r.at)} · {r.message}
                  </small>
                </div>
                <RefusedChip at={r.at} message={r.message} location={r.location} name={r.name} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
