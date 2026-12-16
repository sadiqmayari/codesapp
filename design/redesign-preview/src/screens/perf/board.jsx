/* The table of the month. The distance between two names is the distance in
   money, so the page shows a race and not a list. */
import { useState } from 'react';
import { ChevronDown, ChevronUp, Download, Trophy, WalletCards } from 'lucide-react';
import { Avatar, Btn, Card, Heat, IconBtn, Money, Row, Screen, Seg, Split, Tools, fmt, useApp } from '../../kit/index.jsx';
import { person } from '../../data/shop.js';
import { ALL, FLOOR, FLOW, REPLY, SALES, STORE, cx, first, floorIn, onDay, salesIn } from './data.js';
import { When, when } from '../ads/when.jsx';

export const Move = ({ v }) => (v ? <span className={cx('pe-mv', v > 0 ? 'up' : 'dn')}>{v > 0 ? <ChevronUp size={15} strokeWidth={3} /> : <ChevronDown size={15} strokeWidth={3} />}{Math.abs(v)} {v > 0 ? 'up' : 'down'}</span> : null);

/** rows: {id, v}. The space between two rows follows the gap and carries its number. */
export function Ladder({ rows, show, sub, unit = '', word = 'behind', me, onPick, small, move }) {
  const gaps = rows.map((r, i) => (i ? Math.abs(rows[i - 1].v - r.v) : 0)); const top = Math.max(...gaps, 1);
  return (
    <ol className={cx('pe-lad', small && 'small')}>
      {rows.map((r, i) => {
        const p = person(r.id);
        return (
          <li key={r.id}>
            {i > 0 && <div className="pe-gap" style={{ height: (small ? 20 : 22) + Math.round((gaps[i] / top) ** 1.6 * (small ? 22 : 62)) }}><i /><span>{gaps[i] === 0 ? 'level' : <>{unit}<b>{fmt(gaps[i])}</b> {word}</>}</span></div>}
            <button type="button" className={cx('pe-row', i === 0 && 'one', r.id === me && 'me')} onClick={() => onPick(r.id)}>
              <span className="pe-no">{i + 1}</span><Avatar name={p.name} size={i === 0 && !small ? '' : 's'} />
              <span className="grow pe-nm"><b>{r.id === me ? 'You' : p.name}</b>{sub && <small>{sub(r)}</small>}</span>
              <span className="pe-v">{show(r)}{move && <Move v={FLOW[r.id]?.up} />}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Together({ wide }) {
  return (
    <Card title="Together in December">
      <p className="pe-say sm">Of {ALL.ship} parcels sent, {ALL.back} came back. That is 16 of 100.</p>
      <div className="mt12"><Split fmt={(v) => fmt(v)} parts={[{ label: 'Delivered', v: ALL.done, c: 'var(--c1)' }, { label: 'On the way', v: ALL.way, c: 'var(--c3)' }, { label: 'Came back', v: ALL.back, c: 'var(--c2)' }]} /></div>
      {wide && <p className="t-sm muted mt12">{ALL.made} orders created, {ALL.made - ALL.ship} of them not sent yet or cancelled.</p>}
    </Card>
  );
}
function Coach({ role }) {
  const app = useApp(); const [kept, keep] = useState(false);
  return (
    <Card ai title="Two things worth a talk">
      <div className="pe-co"><b>21 of 100 parcels from Hamza come back</b><p>The four of them have 16. Most come from Multan and Peshawar, and half of those customers changed their mind. Ask Hamza to call before confirming there.</p><div className="row g8 wrap"><Btn size="sm" to="person-profile" p={{ id: 'hamza' }}>Open Hamza</Btn><Btn size="sm" kind="quiet" disabled={kept} onClick={() => { keep(true); app.toast('It is on the list for your next talk', { undo: () => keep(false) }); }}>{kept ? 'On your list' : 'Keep for our talk'}</Btn></div></div>
      <div className="pe-co"><b>After 20:00 customers wait an hour</b><p>During the day it is 10 minutes. The assistant could answer alone at night.</p>{role === 'owner' && <Btn size="sm" to="set-ai">Open the assistant</Btn>}</div>
    </Card>
  );
}
const Best = ({ store }) => (
  <Card title="Best yesterday"><p className="pe-say sm">{store ? <><b>Usman</b> packed 51 parcels without a mistake.</> : <><b>Nida</b> sold for <span className="nw">Rs {fmt(Math.round(onDay('nida', 15) / 100) * 100)}</span> and passed Hamza.</>}</p></Card>
);

/* what people do right now: who, what, order, minutes ago, kind of work */
const NOW = [['usman', 'packed', '61634', 'now', 'store'], ['shazia', 'packed', '61631', '2 min', 'store'], ['bilal', 'booked', '61625', '9 min', 'store'], ['nida', 'confirmed', '61701', '14 min', 'sales'], ['hamza', 'made', '61709', '48 min', 'sales']];
function JustNow({ hr }) {
  const app = useApp();
  return <Card title="Just now" sub="Who does what, newest first" pad={false}>{NOW.filter((x) => !hr || x[4] === 'store').map(([id, t, o, at]) => <Row key={o} lead={<Avatar name={person(id).name} size="s" />} title={<><b>{first(id)}</b> {t} #{o}</>} trail={<span className={cx('t-sm nw', at === 'now' ? 'c-go b7' : 'muted')}>{at}</span>} still={hr} onClick={hr ? undefined : () => app.go('order', { id: o }, { push: true })} />)}</Card>;
}
/** The first sentence: who is in front, and whether it is over. */
function headOf(rows, w, store) {
  const a = first(rows[0].id); const over = ['yesterday', 'lastweek', 'last'].includes(w.id); const t = { today: 'today', yesterday: 'yesterday', week: 'this week', lastweek: 'last week', last: 'November', d90: 'over 90 days', own: '' }[w.id];
  if (w.id === 'month') return store ? ['Adeel leads the warehouse', 'Points for parcels packed, booked, sent out and taken back. A mistake costs 10.'] : ['Sana leads, Nida is coming', 'Kept sales: what customers kept and paid for.'];
  return [w.id === 'yesterday' ? `${a} was first yesterday` : w.id === 'own' ? `${a} was first` : `${a} ${over ? 'won' : 'leads'} ${t}`, `${w.id === 'own' ? w.label : w.sub}. ${store ? 'Points for work in the warehouse.' : w.id === 'last' ? 'Final. Parcels that came back are taken off.' : 'Parcels on the way count until they come back.'}`];
}
export function Performance() {
  const app = useApp(); const hr = app.role === 'hr'; const agent = app.role === 'agent';
  const [k, set] = useState(hr ? 'store' : 'sales'); const [per, setPer] = useState('month'); const w = when(per); const month = per === 'month';
  const store = k === 'store';
  const go = (id) => app.go(agent && id === 'sana' ? 'my-performance' : 'person-profile', { id }, { push: true });
  const rows = (store ? STORE.map((p) => ({ id: p.id, ...(month ? { v: p.pts, n: FLOOR[p.id].n } : floorIn(p.id, w)) })) : SALES.map((p) => ({ id: p.id, v: month ? p.net : salesIn(p.id, w) }))).sort((a, b) => b.v - a.v);
  const head = headOf(rows, w, store);
  const bad = (n) => (n ? `${n} ${n === 1 ? 'mistake' : 'mistakes'}` : 'no mistake');
  return (
    <Screen head="team" actions={agent ? null : <IconBtn icon={Download} label="Save as a file" onClick={() => app.toast(`${store ? 'Warehouse' : 'Sales'}, ${w.sub}, saved as a CSV file`)} />}>
      <Tools items={[...(agent ? [{ to: 'my-performance', label: 'My page' }] : []), { to: 'contests', label: 'Contests', icon: Trophy, n: 2 }, ...(agent ? [] : [{ to: 'commissions', label: 'Commissions', icon: WalletCards }])]} />
      {<div className="row g8 pe-ctl">{!hr && <div className="grow"><Seg value={k} onChange={set} items={[{ id: 'sales', label: 'Sales' }, { id: 'store', label: 'Warehouse' }]} /></div>}<When value={per} onChange={setPer} tiny={!hr && !app.wide} /></div>}
      <div className={app.wide ? 'w21' : 'stack'}>
        <div className="stack">
          <section className="card">
            <div className="pe-top"><h2>{head[0]}</h2><p>{head[1]}</p></div>
            <Ladder key={k + per} rows={rows} me={agent ? 'sana' : null} onPick={go} move={!store && month} unit={store ? '' : 'Rs '} word={store ? 'points behind' : 'behind'}
              show={(r) => (store ? <span className="code">{fmt(r.v)}</span> : <Money v={r.v} size={app.wide ? 28 : 25} />)}
              sub={(r) => (store ? `${fmt(r.n)} ${FLOOR[r.id].what}${month ? `, ${bad(FLOOR[r.id].bad)}` : ''}` : month ? `${person(r.id).orders} orders, ${person(r.id).ret}% back` : r.v ? `about ${fmt(Math.max(1, (r.v * person(r.id).orders) / person(r.id).net))} orders` : person(r.id).st === 'leave' ? 'On leave' : 'Nothing yet')} />
          </section>
          {!store && month && <Together wide={app.wide} />}
        </div>
        <div className="stack">
          {!agent && !store && <Coach role={app.role} />}
          {!agent && <JustNow hr={hr} />}
          <Best store={store} />
          {!store && !agent && <Card title="How long a new customer waits"><p className="pe-say sm">Friday prayer and the evening are the slow hours.</p><div className="mt8"><Heat rows={REPLY.rows} cols={REPLY.cols} name="for the first answer," v={REPLY.min.map((r) => r.map((x) => x / 120))} fmt={(x) => `${Math.round(x * 120)} min`} /></div></Card>}
          {store && <Card title="How points are made"><div className="pe-pts">{[['Parcel packed', '+2'], ['Parcel booked', '+1'], ['Return taken back', '+1'], ['Parcel on a load sheet', '+0.5'], ['Wrong item in a parcel', '−10']].map(([a, b]) => <div key={a}><span>{a}</span><b className="code">{b}</b></div>)}</div></Card>}
        </div>
      </div>
      {agent && <p className="t-sm muted c" style={{ padding: '4px 16px' }}>Your shop lets the team see each other&rsquo;s sales.</p>}
    </Screen>
  );
}
export { first };
