'use client';

/**
 * New design: one contest as a card (where I stand, the ladder, the prize)
 * and one target as a row with a pace mark. Data, visibility of money and
 * the edit / delete actions come from ContestsPanel unchanged.
 */
import { Pencil, Trash2 } from 'lucide-react';
import { AUDIENCE_LABEL, PERIOD_LABEL, fmtMetric, type Contest, type TargetItem } from '@/lib/contests';
import { Face, Tag, first } from './team-parts';

const PACE_WORD: Record<string, { word: string; tone?: 'go' | 'wait' | 'stop' | 'move' }> = {
  done: { word: 'Reached', tone: 'go' },
  ahead: { word: 'Ahead', tone: 'go' },
  on_track: { word: 'On track', tone: 'move' },
  behind: { word: 'Behind', tone: 'stop' },
  no_data: { word: 'No data yet' },
};

export function ContestCardNew({
  c,
  myId,
  canManage,
  endsIn,
  onEdit,
  onDelete,
}: {
  c: Contest;
  myId: number;
  canManage: boolean;
  endsIn: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const fmt = (v: number | null | undefined) => fmtMetric(c.unit, v);
  const me = c.standings.find((s) => s.userId === myId);
  const ahead = me && me.place && me.place > 1 ? c.standings.find((s) => s.place === me.place! - 1) : null;
  const gap = me?.value != null && ahead?.value != null ? Math.abs(ahead.value - me.value) : null;
  const prizeFor = (place: number | null) => (place ? c.prizes.find((p) => p.place === place)?.text : undefined);
  const goalPct =
    c.targetValue && c.team?.value != null
      ? Math.min(100, Math.round((c.lowerIsBetter ? c.targetValue / Math.max(c.team.value, 1e-9) : c.team.value / c.targetValue) * 100))
      : 0;
  const placed = c.standings.filter((s) => s.value != null);
  const best = Math.max(1, ...placed.map((s) => Math.abs(s.value ?? 0)));
  const team = c.mode === 'team_goal' ? c.team : null;

  let say: string;
  if (team) say = team.goalMet ? 'Goal reached. Everyone wins.' : `The team is at ${fmt(team.value)} of ${fmt(c.targetValue)}.`;
  else if (!c.standings.length || !c.leader) say = 'Nobody is on the board yet.';
  else if (me?.place === 1) say = `You lead with ${fmt(me.value)}.`;
  else if (me?.place) say = `You are ${me.place} with ${fmt(me.value)}.${gap != null && ahead ? ` ${first(ahead.name)} is ${fmt(gap)} ahead.` : ''}`;
  else say = `${c.leader.userId === myId ? 'You lead' : `${first(c.leader.name)} leads`} with ${fmt(c.leader.value)}.`;

  const rows = c.standings;
  const shown = rows.slice(0, 5);
  const rest = rows.slice(5);
  const Row = (s: Contest['standings'][number]) => (
    <li key={s.userId} className={s.userId === myId ? 'me' : ''}>
      <span className="rank nk-code">{s.place ?? '–'}</span>
      <Face name={s.name} size={32} />
      <span className="grow">
        <b>{s.userId === myId ? 'You' : s.name}</b>
        {prizeFor(s.place) && <small>{prizeFor(s.place)}</small>}
        <span className="nk-meter" aria-hidden="true">
          <b style={{ width: `${s.value == null ? 0 : Math.max(2, (Math.abs(s.value) / best) * 100)}%` }} />
        </span>
      </span>
      <span className="pts nk-code">{fmt(s.value)}</span>
    </li>
  );

  return (
    <article className="nk-card nkp-contest">
      <header>
        <div className="grow">
          <p className="nk-muted nk-sm">
            {c.name} <Tag tone={c.status === 'active' ? 'go' : undefined}>{c.status === 'active' ? `Ends in ${endsIn}` : c.status === 'scheduled' ? 'Not started' : 'Ended'}</Tag>
          </p>
          <h3>{say}</h3>
          <p className="nk-muted nk-sm">
            {team ? 'Team goal' : 'Who does best'} · {c.metricLabel}
            {c.lowerIsBetter ? ', lower wins' : ''} · {AUDIENCE_LABEL[c.audience]} · {c.participants} taking part
          </p>
          {c.description && <p className="desc">{c.description}</p>}
        </div>
        {canManage && (
          <div className="tools">
            <button type="button" className="nkp-ghost" aria-label="Change contest" title="Change contest" onClick={onEdit}>
              <Pencil size={16} aria-hidden="true" />
            </button>
            <button type="button" className="nkp-ghost" aria-label="Delete contest" title="Delete contest" onClick={onDelete}>
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      {team ? (
        <>
          <span className="nk-meter" role="img" aria-label={`${fmt(team.value)} of ${fmt(c.targetValue)}`}>
            <b style={{ width: `${goalPct}%` }} />
          </span>
          {team.projected != null && !team.goalMet && <p className="nk-muted nk-sm">At this pace the team ends on {fmt(team.projected)}.</p>}
          {team.top.length > 0 && (
            <ol className="nkp-board">
              {team.top.map((t, i) => (
                <li key={t.userId} className={t.userId === myId ? 'me' : ''}>
                  <span className="rank nk-code">{i + 1}</span>
                  <Face name={t.name} size={32} />
                  <span className="grow">
                    <b>{t.userId === myId ? 'You' : t.name}</b>
                  </span>
                  {t.value != null && <span className="pts nk-code">{fmt(t.value)}</span>}
                </li>
              ))}
            </ol>
          )}
          {c.prizes[0] && <p className="prize">Prize: {c.prizes[0].text}</p>}
        </>
      ) : rows.length === 0 ? (
        <p className="nk-muted nk-sm">The first one on the board takes the lead.</p>
      ) : (
        <>
          {me && !me.place && <p className="nk-muted nk-sm">You are taking part. {c.lowerIsBetter ? 'Not enough data yet to place you.' : 'Get on the board to place.'}</p>}
          {me?.place && c.myProjected != null && <p className="nk-muted nk-sm">At this pace you end on {fmt(c.myProjected)}.</p>}
          <ol className="nkp-board">{shown.map(Row)}</ol>
          {rest.length > 0 && (
            <details className="nkp-more">
              <summary>Show {rest.length} more</summary>
              <ol className="nkp-board">{rest.map(Row)}</ol>
            </details>
          )}
          {c.targetValue != null && c.leader?.value != null && <p className="nk-muted nk-sm">Goal to reach: {fmt(c.targetValue)}</p>}
        </>
      )}
    </article>
  );
}

export function TargetRowNew({ t, canDelete, onDelete }: { t: TargetItem; canDelete: boolean; onDelete: () => void }) {
  const pace = PACE_WORD[t.status] ?? { word: t.status };
  return (
    <div className="nkp-target boxed">
      <p>
        <b>
          {t.metricLabel}, {PERIOD_LABEL[t.periodType].toLowerCase()}
          {t.fromRole ? ' (for the role)' : ''}
        </b>
        <span className="end">
          <Tag tone={pace.tone}>{pace.word}</Tag>
          {canDelete && (
            <button type="button" className="nkp-ghost small" aria-label="Remove target" onClick={onDelete}>
              <Trash2 size={16} aria-hidden="true" />
            </button>
          )}
        </span>
      </p>
      <span className="nk-meter" role="img" aria-label={`${fmtMetric(t.unit, t.current)} of ${fmtMetric(t.unit, t.targetValue)}`}>
        <b style={{ width: `${Math.max(0, Math.min(100, t.pct))}%` }} />
        {!t.lowerIsBetter && t.status !== 'done' && <i style={{ left: `${Math.round(t.elapsed * 100)}%` }} title="Where you should be by now" />}
      </span>
      <small>
        <span className="nk-code">{fmtMetric(t.unit, t.current)}</span> of {t.lowerIsBetter ? 'under ' : ''}
        {fmtMetric(t.unit, t.targetValue)}
        {!t.lowerIsBetter && t.status !== 'done' && t.needPerDay != null && t.needPerDay > 0 ? ` · ${fmtMetric(t.unit, Math.ceil(t.needPerDay))} a day to get there` : ''}
      </small>
      {t.history.length > 0 && (
        <small className="dots">
          Last {t.history.length}:
          {[...t.history].reverse().map((h) => (
            <i key={h.key} className={h.hit == null ? '' : h.hit ? 'hit' : 'miss'} title={`${h.key}: ${h.hit == null ? 'no data' : h.hit ? 'reached' : 'missed'}`} />
          ))}
          {t.hitStreak > 1 ? ` ${t.hitStreak} in a row` : ''}
        </small>
      )}
    </div>
  );
}
