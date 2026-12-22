'use client';

/**
 * New design: my day. One sentence, the day as a bar, then the one button
 * that fits now. State, rules and the check-in call stay in MyAttendanceTab.
 */
import { CalendarDays, LogIn, LogOut, Wrench } from 'lucide-react';
import { fmtClock } from '@/lib/attendance';
import type { useMyToday } from '@/components/team/attendance/use-my-today';
import { LocationPin, PlaceHint, locationLabel } from '@/components/team/attendance/check-in-location';
import { Axis, DayBar, Lines, Tag, axisFor, dayLong, dur, spanOf } from './team-parts';

type MyDay = ReturnType<typeof useMyToday>;

export function MyDayNew({
  a,
  busy,
  locating,
  onPunch,
  onLeave,
  onFix,
}: {
  a: MyDay;
  busy: boolean;
  locating: boolean;
  onPunch: (kind: 'in' | 'out') => void;
  onLeave: () => void;
  onFix: () => void;
}) {
  const t = a.today;
  if (!a.loaded) return <section className="nk-card nkp-myday"><div className="nk-skel" style={{ height: 180 }} /></section>;
  if (!t)
    return (
      <section className="nk-card nkp-myday">
        <h2 className="nkp-say">Attendance is not tracked for your role.</h2>
      </section>
    );

  const rec = a.rec;
  const closedAuto = rec?.checkoutSource === 'auto' || rec?.checkoutSource === 'auto_activity';
  const blocked = t.dayKind === 'work' && !a.inWindow;
  let say: string;
  if (a.open) say = rec?.isLate ? `You came late, at ${fmtClock(rec.checkInAt)}.` : `You are in since ${fmtClock(rec?.checkInAt ?? null)}.`;
  else if (a.checkedIn) say = `Done for today. You worked ${dur(a.workedMin)}.`;
  else if (t.dayKind === 'holiday') say = `Holiday${t.holidayName ? `: ${t.holidayName}` : ''}.`;
  else if (t.dayKind === 'weekly_off') say = 'Your day off.';
  else say = 'You are not checked in yet.';

  const plan = t.flexible
    ? `Any hours, ${dur(a.requiredMin)} a day`
    : `${t.workStart} to ${t.effectiveEnd}${t.neverLate ? ', late is not counted' : t.graceMinutes ? `, ${t.graceMinutes} min grace` : ''}`;
  const span = spanOf({
    start: t.workStart,
    end: t.effectiveEnd,
    flexible: t.flexible,
    requiredMinutes: a.requiredMin,
    checkInAt: rec?.checkInAt ?? null,
    checkOutAt: rec?.checkOutAt ?? null,
    lateByMin: rec?.isLate ? 1 : 0,
    state: t.dayKind === 'work' || a.checkedIn ? undefined : 'off',
  });
  const ax = axisFor([span], true);

  return (
    <section className="nk-card nkp-myday">
      <p className="nk-muted nk-sm">
        {dayLong(t.date)} · {plan} {t.flexible && <Tag tone="move">Any hours</Tag>}
      </p>
      <h2 className="nkp-say">{say}</h2>

      <div className="nkp-bigday">
        <Axis ax={ax} />
        <div className="track">
          <Lines ax={ax} />
          <DayBar x={span} ax={ax} big label={say} />
        </div>
      </div>

      <dl className="nkp-facts">
        <div>
          <dt>Came</dt>
          <dd className="nk-code">{rec?.checkInAt ? fmtClock(rec.checkInAt) : '—'}</dd>
        </div>
        <div>
          <dt>Left</dt>
          <dd className="nk-code">{rec?.checkOutAt ? fmtClock(rec.checkOutAt) : '—'}</dd>
        </div>
        <div>
          <dt>Worked{a.requiredMin ? ` of ${dur(a.requiredMin)}` : ''}</dt>
          <dd className="nk-code">{a.checkedIn ? dur(a.workedMin) : '—'}</dd>
        </div>
      </dl>
      {closedAuto && (
        <p className="nk-muted nk-sm">
          {rec?.checkoutSource === 'auto_activity' ? 'The day was closed on its own at your last activity.' : 'The day was closed on its own.'}
        </p>
      )}

      <PlaceHint t={t} checkedIn={a.checkedIn} open={a.open} />
      {rec?.checkInLocation && <LocationPin loc={rec.checkInLocation} at={rec.checkInAt} label={`Checked in · ${locationLabel(rec.checkInLocation)}`} />}

      {!a.checkedIn && (
        <button
          type="button"
          className="nk-btn"
          disabled={busy || blocked}
          title={blocked ? `Check-in is open ${t.checkinOpensAt} to ${t.checkinCutoff}` : undefined}
          onClick={() => onPunch('in')}
        >
          <LogIn size={18} aria-hidden="true" /> {locating ? 'Getting your location' : busy ? 'Saving' : t.dayKind === 'work' ? 'Check in' : 'Check in, working today'}
        </button>
      )}
      {a.open && (
        <button type="button" className={`nk-btn ${a.doneForToday || t.flexible ? '' : 'nkp-quiet'}`} disabled={busy} onClick={() => onPunch('out')}>
          <LogOut size={18} aria-hidden="true" /> {busy ? 'Saving' : a.doneForToday || t.flexible ? 'Check out' : 'Leave early'}
        </button>
      )}
      {!a.checkedIn && blocked && !t.flexible && (
        <p className="nk-muted nk-sm">
          Check-in is open {t.checkinOpensAt} to {t.checkinCutoff}. Missed it? Ask for a fix.
        </p>
      )}

      <div className="nkp-two">
        <button type="button" className="nkp-ghost" onClick={onLeave}>
          <CalendarDays size={16} aria-hidden="true" /> Ask for leave
        </button>
        <button type="button" className="nkp-ghost" onClick={onFix}>
          <Wrench size={16} aria-hidden="true" /> Fix a day
        </button>
      </div>
    </section>
  );
}
