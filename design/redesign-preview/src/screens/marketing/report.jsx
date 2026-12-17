/* Chats and messages in numbers: when people write, how fast you are, what Meta charges. */
import { useState } from 'react';
import { Download } from 'lucide-react';
import { Avatar, Btn, Card, Columns, Heat, IconBtn, Link, Money, Note, Period, Ranked, Row, Screen, fmt, useApp } from '../../kit/index.jsx';
import { PEOPLE } from '../../data/shop.js';
import { BUSY, TALK } from './data.js';

const SPEED = { sana: 4, nida: 5, hamza: 9, rabia: 7 };
const HOURS = [['9', 5], ['11', 6], ['13', 7], ['15', 6], ['17', 8], ['19', 14], ['21', 38], ['23', 52]];
export function MessageReport() {
  const app = useApp(); const [p, setP] = useState('month');
  const k = { today: 0.047, week: 0.185, month: 1, last: 1.9 }[p]; const n = (v) => Math.round(v * k); const cost = TALK.cost.reduce((a, x) => a + x[1], 0);
  const agents = PEOPLE.filter((x) => SPEED[x.id]).sort((a, b) => SPEED[a.id] - SPEED[b.id]);
  return (
    <Screen title="Chats and messages" sub="Both shops, all channels" actions={<IconBtn icon={Download} label="Save as Excel" onClick={() => app.note('Excel file')} />}>
      <div className="side"><Period value={p} onChange={setP} only={['today', 'week', 'month', 'last']} /></div>
      <div className="w2 mt12">
        <div className="stack">
          <section className="card hero-c"><span className="b6 muted">You answer in</span><div className="hero" style={{ marginTop: 4 }}>{TALK.median}<small style={{ marginLeft: 8 }}>min</small></div>
            <p style={{ margin: '8px 0 14px', fontSize: 16.5 }}><b>After 21:00 it takes {TALK.night} minutes.</b> One in four customers writes then.</p>
            <Columns data={HOURS.map(([l, v]) => ({ l: `${l}:00`, v }))} hi={7} h={120} ticks={1} fmt={(v) => `${v} min`} />
            <div className="mt12"><Btn size="sm" to="set-ai">Let the AI answer at night</Btn></div></section>
          <Card title="When customers write"><p style={{ margin: '0 0 8px', fontSize: 15.5 }}>Friday and Saturday evening, from 18:00 to midnight.</p>
            <Heat rows={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']} cols={['0', '3', '6', '9', '12', '15', '18', '21']} v={BUSY} fmt={(x) => `${n(Math.round(x * 94))} chats`} /></Card>
        </div>
        <div className="stack">
          <Card title="From chat to order"><div className="mk-flow">{[['Chats', TALK.chats, 100], ['Answered within an hour', 2754, 85], ['Became an order', TALK.orders, 26]].map(([t, v, w]) => <div key={t}><span className="code">{fmt(n(v))}</span><span>{t}</span><i style={{ width: `${w}%` }} /></div>)}</div><p className="mt12" style={{ fontSize: 15.5 }}>26 of 100 chats become an order. Your agents took {fmt(n(693))} of them, the AI {fmt(n(138))}.</p></Card>
          <Card title="Who answers fast"><Ranked rows={agents.map((x) => ({ label: x.name, v: SPEED[x.id], lead: <Avatar name={x.name} size="s" />, sub: `${x.conv} of 100 chats become an order` }))} fmt={(v) => `${v} min`} onPick={(r) => app.go('person-profile', { id: PEOPLE.find((x) => x.name === r.label).id }, { push: true })} /></Card>
          <section className="card"><div className="card-h" style={{ paddingRight: 16 }}><h2 className="h grow">What Meta charges</h2><Money v={n(cost)} size={24} /></div>{TALK.cost.map(([t, v, s]) => <Row key={t} title={t} sub={s} trail={v ? <Money v={n(v)} size={21} /> : <b className="c-go">Rs 0</b>} still />)}</section>
          <Note action={<Link to="broadcasts">See what they brought</Link>}>Offers are 77 of every 100 rupees you pay to Meta.</Note>
        </div>
      </div>
    </Screen>
  );
}
