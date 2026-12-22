'use client';

/**
 * New design: the month grid without sideways scrolling. One card per
 * person: a strip with one mark per day that always fits the width; tap the
 * person to open the days as a week calendar with full-size buttons. A day
 * opens the same edit dialog as the legacy grid (GridTab owns it).
 */
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { dayShort, fmtClock, fmtHours, type AttendanceCell, type AttendanceReport, type DailyGridMember } from '@/lib/attendance';
import { Face, KIND_WORD, Legend, Mark, count, dayNum, kindOf, weekdayOf, type DayKind } from './team-parts';

const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function dayLabel(name: string, d: string, k: DayKind, c: AttendanceCell | undefined) {
  return `${name}, ${dayShort(d)}: ${KIND_WORD[k]}${c?.checkInAt ? `, ${fmtClock(c.checkInAt)} to ${fmtClock(c.checkOutAt)}` : ''}${c?.workedMinutes ? `, ${fmtHours(c.workedMinutes)}` : ''}${c?.overridden ? ', edited by an admin' : ''}`;
}

function Person({
  m,
  report,
  locked,
  onEdit,
}: {
  m: DailyGridMember;
  report: AttendanceReport;
  locked: boolean;
  onEdit: (date: string, cell: AttendanceCell | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const off = new Set(m.offDays);
  const kinds = report.dates.map((d) => kindOf(m.cells[d], off.has(d) || report.holidays.includes(d), d > report.today));
  const n = (k: DayKind) => kinds.filter((x) => x === k).length;
  const bits = [
    n('L') ? `${n('L')} late` : '',
    n('A') ? `${n('A')} missed` : '',
    n('V') ? `${n('V')} leave` : '',
    n('H') ? count(n('H'), 'half day') : '',
    n('C') ? `${n('C')} closed on its own` : '',
    n('M') ? `${n('M')} not marked` : '',
  ].filter(Boolean);
  const lead = report.dates.length ? (weekdayOf(report.dates[0]) + 6) % 7 : 0;

  return (
    <li className={`nkp-rug ${open ? 'open' : ''}`}>
      <button type="button" className="head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Face name={m.name} size={36} />
        <span className="grow">
          <b>{m.name}</b>
          <small>{bits.length ? bits.join(', ') : 'Nothing to note'}</small>
        </span>
        <ChevronDown size={18} aria-hidden="true" className="chev" />
        <span className="strip" aria-hidden="true">
          {report.dates.map((d, i) => (
            <i key={d} className={d === report.today ? 'today' : ''}>
              <Mark k={kinds[i]} size="100%" />
            </i>
          ))}
        </span>
      </button>
      {open && (
        <div className="cal">
          {WEEK.map((w) => (
            <span key={w} className="wd">
              {w}
            </span>
          ))}
          {Array.from({ length: lead }).map((_, i) => (
            <span key={`l${i}`} />
          ))}
          {report.dates.map((d, i) => {
            const c = m.cells[d];
            const label = dayLabel(m.name, d, kinds[i], c);
            return (
              <button
                key={d}
                type="button"
                disabled={d > report.today || locked}
                title={label}
                aria-label={label}
                className={d === report.today ? 'today' : ''}
                onClick={() => onEdit(d, c ?? null)}
              >
                <span>{dayNum(d)}</span>
                <Mark k={kinds[i]} />
                {c?.overridden && <em aria-hidden="true" />}
              </button>
            );
          })}
          <p className="note">
            {locked ? 'You cannot change your own days. The owner can.' : 'Tap a day to change it. A small dot means an admin changed it.'}
          </p>
        </div>
      )}
    </li>
  );
}

export function MonthNew({
  report,
  members,
  selfId,
  onEdit,
}: {
  report: AttendanceReport;
  members: DailyGridMember[];
  /** The viewer's own id when they may not edit their own days. */
  selfId: number | null;
  onEdit: (m: DailyGridMember, date: string, cell: AttendanceCell | null) => void;
}) {
  let late = 0;
  let missed = 0;
  for (const m of members)
    for (const d of report.dates) {
      const c = m.cells[d];
      if (c?.status === 'present' && c.isLate) late += 1;
      if (c?.status === 'absent') missed += 1;
    }
  return (
    <div className="nk-stack">
      <h2 className="nkp-say">{late || missed ? `${count(late, 'late day')}, ${missed} missed.` : 'No late or missed days.'}</h2>
      <ul className="nkp-rugs">
        {members.map((m) => (
          <Person key={m.userId} m={m} report={report} locked={m.userId === selfId} onEdit={(d, c) => onEdit(m, d, c)} />
        ))}
      </ul>
      <Legend keys={['P', 'L', 'A', 'V', 'H', 'C', 'M']} />
    </div>
  );
}
