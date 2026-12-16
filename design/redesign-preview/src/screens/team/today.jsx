/* Who is here right now, as one picture of the day. */
import { BarChart3, CalendarDays, CalendarOff, Clock3, Download, Phone, Settings2 } from 'lucide-react';
import { Avatar, Btn, Card, IconBtn, Row, Screen, Tools, useApp } from '../../kit/index.jsx';
import { person, staff } from '../../data/shop.js';
import { Todo } from '../today/today.jsx';
import { Axis, DayBar, Lines } from './bits.jsx';
import { HOLIDAYS, REFUSED, RELAXED, WORD, andList, answer, askOf, dayName, dayOf, first, hm, useTeam } from './data.js';

const kindOf = (x) => (x.sh.flex ? 'any time, 8 hours' : RELAXED.includes(x.id) ? 'may come late' : person(x.id).role);
/** The right end of a row: the time, and the word that goes with it. */
function stand(x) {
  if (x.k === 'A') return ['No check-in', 'stop'];
  if (x.k === 'V') return [x.fix?.why || 'On leave', ''];
  if (x.k === 'N') return [`Starts ${hm(x.sh.start)}`, ''];
  if (x.k === 'O') return ['Day off', ''];
  return x.late ? [`${hm(x.in)}, ${x.late} min late`, 'wait'] : [hm(x.in), ''];
}

function Person({ x, children }) {
  const app = useApp();
  const p = person(x.id); const [t, tone] = stand(x);
  return (
    <>
      <button type="button" className="tm-r" onClick={() => app.go('person-day', { id: x.id, d: 16 })}>
        <span className="tm-n"><span className="tm-p"><b>{p.name}</b> <span className="muted">{kindOf(x)}</span></span></span>
        <span className={`tm-t tm-p ${tone ? `c-${tone}` : ''}`}>{t}</span>
        <DayBar x={x} label={`${WORD[x.k]}, planned ${x.sh.text}`} />
      </button>
      {children}
    </>
  );
}

export function TeamToday() {
  const app = useApp();
  const api = useTeam();
  const { s, t } = api;
  const all = staff.map((p) => dayOf(t, p.id, 16));
  const inn = all.filter((x) => x.in != null);
  const gone = all.filter((x) => x.k === 'A');
  const later = all.filter((x) => x.k === 'N');
  const away = all.filter((x) => x.k === 'V' || x.k === 'O');
  const groups = [
    ['Needs you', [...gone, ...inn.filter((x) => x.refused)]],
    ['Late', inn.filter((x) => x.late && !x.refused)],
    ['On time', inn.filter((x) => !x.late && !x.refused).sort((a, b) => a.in - b.in)],
    ['Later today', later],
    ['Away', away],
  ].filter((g) => g[1].length);
  const sick = s.requests.find((r) => askOf(r)?.kind === 'Sick' && gone.some((x) => x.id === r.who));
  return (
    <Screen head="team" actions={<IconBtn icon={Download} label="Save today as a file" onClick={() => app.toast('Today saved as a CSV file')} />}>
      <Tools items={[{ to: 'attendance-grid', label: 'Month', icon: CalendarDays }, { to: 'attendance-summary', label: 'Month in numbers', icon: BarChart3 }, { to: 'team-rules', label: 'Rules', icon: Settings2 }]} />
      <div className="w21 tm-w">
        <section className="card tm-day">
          <div className="tm-say">
            <h2>{inn.length} of {all.length} are in. <span className={gone.length ? 'c-stop' : 'c-go'}>{gone.length ? `${andList(gone.map((x) => first(x.id)))} is missing.` : 'Nobody is missing.'}</span></h2>
            <p className="muted">{later.length > 0 && `${andList(later.map((x) => first(x.id)))} starts at ${hm(later[0].sh.start)}. `}{away.length > 0 && `${andList(away.map((x) => first(x.id)))} ${away.length > 1 ? 'are' : 'is'} on leave.`}</p>
          </div>
          <Axis now />
          <div className="tm-rows">
            <Lines now />
            {groups.map(([g, list]) => (
              <section key={g}>
                <h3 className={g === 'Needs you' ? 'c-stop' : ''}><span className="tm-p">{g} <span className="code">{list.length}</span></span></h3>
                {list.map((x) => (
                  <Person key={x.id} x={x}>
                    {x.k === 'A' && (
                      <div className="tm-do">
                        <p>{sick ? `${first(x.id)} wrote at 8:40 that she is unwell. Nobody has answered yet.` : `${first(x.id)} has not written.`}</p>
                        <div className="row g8">
                          {sick && <Btn kind="go" size="sm" onClick={() => answer(api, app, sick, true)}>Approve sick leave</Btn>}
                          <Btn size="sm" icon={Phone} onClick={() => app.note(`Call ${first(x.id)}`)}>Call</Btn>
                        </div>
                      </div>
                    )}
                    {x.refused && <div className="tm-do"><p><b>Check-in refused at {x.refused.at}.</b> The phone was {x.refused.far} from the {x.place.toLowerCase()}.</p></div>}
                  </Person>
                ))}
              </section>
            ))}
          </div>
          <div className="tm-leg"><span><i className="k plan" />Planned</span><span><i className="k work" />At work</span><span><i className="k late" />Late</span><span><i className="k no" />Refused</span></div>
        </section>
        <div className="stack">
          <Todo title="Also waiting" items={[
            { n: s.requests.length, t: 'Requests to answer', s: andList([...new Set(s.requests.map((r) => first(r.who)))]), to: 'requests' },
            ...(s.payroll === 'draft' ? [{ icon: Clock3, t: 'November pay needs a yes', s: 'Everybody waits for the payslip', to: 'payroll', tone: 'wait' }] : []),
            { icon: CalendarOff, t: 'Friday 25 December is free', s: `${HOLIDAYS['dec-25']}, nobody is marked as missing`, to: 'team-rules' },
          ]} />
          <Card className="tm-ch" title="Check-ins refused" sub="Last 7 days" pad={false}>
            {REFUSED.map((r) => <Row key={r.id} lead={<Avatar name={person(r.id).name} />} title={person(r.id).name} sub={r.t} val={r.d === 16 ? `Today ${r.at}` : `${dayName(r.d).slice(0, 6)}, ${r.at}`} to="person-day" p={{ id: r.id, d: r.d }} chev={false} />)}
          </Card>
        </div>
      </div>
    </Screen>
  );
}
