'use client';

import { ChevronRight } from 'lucide-react';
import { WEEKDAYS, fmtHours, type AttendanceMember, type OfficeSite } from '@/lib/attendance';
import { Face, Money, Tag } from './team-parts';

/** Attendance settings, new design: the members overview as tappable rows. */
export function MembersNew({
  members,
  currency,
  sites,
  onPick,
}: {
  members: AttendanceMember[];
  currency: string;
  sites: OfficeSite[];
  onPick: (m: AttendanceMember) => void;
}) {
  if (!members.length) return <p className="nk-muted nk-sm">No tracked members.</p>;
  return (
    <ul className="nkp-members">
      {members.map((m) => {
        const hours = m.exemptLate
          ? `Flexible, ${fmtHours(m.requiredMinutes ?? 480)} a day`
          : `${m.effectiveStart} to ${m.effectiveEnd ?? '+8h'}`;
        const off = m.effectiveWeeklyOff.map((d) => WEEKDAYS[d]).join(', ');
        const places = m.requireLocation
          ? (m.siteIds ?? []).length
            ? sites.filter((x) => x.id && m.siteIds!.includes(x.id)).map((x) => x.label).join(', ') || 'any office'
            : 'any office'
          : '';
        const allow = m.allowances.reduce((s, a) => s + a.amount, 0);
        return (
          <li key={m.userId}>
            <button type="button" onClick={() => onPick(m)} aria-label={`Edit ${m.name}`}>
              <Face name={m.name} size={40} />
              <span className="grow">
                <b>{m.name}</b>
                <small>
                  {hours}
                  {off ? ` · off ${off}` : ''}
                </small>
                {(m.workStart || m.workEnd || m.neverLate || m.requireOfficeIp || m.requireLocation || m.effectiveLockAfterShift) && (
                  <span className="tags">
                    {(m.workStart || m.workEnd) && !m.exemptLate ? <Tag>Own shift</Tag> : null}
                    {m.neverLate && !m.exemptLate ? <Tag tone="move">Relaxed</Tag> : null}
                    {m.requireOfficeIp ? <Tag>Office WiFi</Tag> : null}
                    {m.requireLocation ? <Tag>At {places}</Tag> : null}
                    {m.effectiveLockAfterShift ? <Tag>Locks after shift</Tag> : null}
                  </span>
                )}
              </span>
              <span className="pay">
                {m.payHidden ? (
                  <small>Pay hidden</small>
                ) : m.salaryAmount ? (
                  <>
                    <Money v={m.salaryAmount} cur={currency} size={20} />
                    {allow > 0 && <small>+ {Math.round(allow).toLocaleString('en-US')} extra</small>}
                  </>
                ) : (
                  <Tag tone="wait">Pay not set</Tag>
                )}
              </span>
              <ChevronRight size={18} aria-hidden="true" className="go" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
