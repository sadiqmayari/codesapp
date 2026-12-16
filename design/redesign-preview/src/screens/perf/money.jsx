/* Commissions: a statement first, the rules as sentences you can change. */
import { useState } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import { Avatar, Btn, Card, Choose, DataList, Doc, Link, Money, Note, PickSheet, Row, Screen, Tag, fmt, useApp } from '../../kit/index.jsx';
import { person } from '../../data/shop.js';
import { FLOOR, SALES, com, cx, first, nov, pace } from './data.js';

/** One word of a rule. Tapping it opens the choices. */
export function Val({ title, value, options, onPick, changed, sub }) {
  const app = useApp(); const o = options.find((x) => x.id === value);
  return <button type="button" className={cx('pe-val', changed && 'new')} onClick={() => app.open(<PickSheet title={title} sub={sub} value={value} options={options} onPick={(v) => { onPick(v); app.close(); }} />)}>{o?.say || o?.label}</button>;
}

const PACK = ['usman', 'shazia', 'tariq'];
export function Commissions() {
  const app = useApp();
  if (app.role === 'agent') return <Mine />;
  const ids = [...SALES.map((p) => p.id), ...PACK]; const sum = ids.reduce((a, id) => a + com(id), 0);
  const rows = ids.map((id) => ({ id, name: person(id).name, plan: PACK.includes(id) ? `${fmt(FLOOR[id].n)} parcels, Rs 2 each` : `2% of Rs ${fmt(com(id) * 50)} delivered`, now: com(id), end: pace(com(id)), nov: nov(id) }));
  const list = !app.wide ? <Card title="Who earns what" pad={false}>{rows.map((r) => <Row key={r.id} lead={<Avatar name={r.name} />} title={r.name} sub={r.plan} trail={<span className="pe-v"><Money v={r.now} size={24} /><small className="muted nw">pace {fmt(r.end)}</small></span>} to="person-profile" p={{ id: r.id }} />)}</Card> : (
    <DataList title="Who earns what" rows={rows} onOpen={(r) => app.go('person-profile', { id: r.id })}
      cols={[{ id: 'name', label: 'Name', cell: (r) => <span className="row g12"><Avatar name={r.name} size="s" /><b>{r.name}</b></span> }, { id: 'plan', label: 'From', cell: (r) => <span className="muted">{r.plan}</span> }, { id: 'nov', label: 'November', r: 1, cell: (r) => <Money v={r.nov} size={20} /> }, { id: 'now', label: 'So far', r: 1, cell: (r) => <Money v={r.now} size={24} /> }, { id: 'end', label: 'On this pace', r: 1, cell: (r) => <Money v={r.end} size={20} /> }]}
      />
  );
  return (
    <Screen head="team">
      <section className="card pe-earn"><small>Commission in December so far</small><Money v={sum} size={app.wide ? 72 : 62} /><p>About <b className="nw">Rs {fmt(pace(sum))}</b> by 31 December. It goes into the payroll on its own.</p><div style={{ height: 14 }} /></section>
      {app.wide ? <>{list}<Plans /></> : <><Plans /><div>{list}</div></>}
    </Screen>
  );
}
function Plans() {
  const app = useApp(); const hr = app.role === 'hr';
  return (
    <Card title="The rules" pad={false} link={<Link icon={Plus} to="commission-plan" p={{ id: 'new' }}>New rule</Link>}>
      <button type="button" className="pe-rule" onClick={() => app.go('commission-plan', { id: 'sales' })}><span>Sales agents get <b>2%</b> of the price after discount when an order is <b>delivered</b>.</span><small>Since 1 September, 4 people</small></button>
      <button type="button" className="pe-rule" onClick={() => app.go('commission-plan', { id: 'pack' })}><span>Packers get <b>Rs 2</b> for each parcel they <b>pack</b>. A mistake takes back Rs 50.</span><small>Since 1 October, 3 people</small></button>
      {hr && <p className="t-sm muted" style={{ padding: '4px 16px 14px' }}>You can prepare a change. Hina says yes to it.</p>}
    </Card>
  );
}
/** What a sales agent sees: the own statement, line by line. */
function Mine() {
  const app = useApp();
  const L = ({ a, b, s, t }) => <div className={cx('pe-dl', t && 't')}><span>{a}{s && <small>{s}</small>}</span><b className="code">{b}</b></div>;
  return (
    <Screen title="Your commission" sub="December, until now">
      <div className={app.wide ? 'w2' : 'stack'}>
        <Doc title="Sana R." no="Dec 2026">
          <L a="Parcels delivered in December" s="Also those ordered at the end of November" b="Rs 941,500" />
          <L a="2% of that" b="Rs 18,830" />
          <L a="Came back after delivery" s="5 parcels, Rs 18,500" b="− Rs 370" />
          <L a="You get" s="With the pay on 5 January" b="Rs 18,460" t />
        </Doc>
        <div className="stack">
          <Card title="Still on the way"><p className="pe-say sm">29 parcels for Rs 116,900 are with the couriers. If all arrive you get <b className="nw">Rs 2,340</b> more.</p></Card>
          <Card title="Months before" pad={false}>{[['November', 16240], ['October', 13900], ['September', 12150]].map(([m, v]) => <Row key={m} still title={m} sub="Paid" trail={<Money v={v} size={22} />} />)}</Card>
          <Note>Is a parcel missing here? <Link onClick={() => app.go('team-thread', { id: 'farah' }, { push: true })}>Ask Farah</Link></Note>
        </div>
      </div>
    </Screen>
  );
}

/* ---------------------------------------------------------------- one rule */
const WHO = [{ id: 'sales', label: 'Sales agents', sub: '4 people' }, { id: 'pack', label: 'Packers', sub: '3 people' }];
const PCT = [1, 1.5, 2, 2.5, 3, 4].map((x) => ({ id: x, label: `${x}%` }));
const RS = [1, 2, 3, 5, 8].map((x) => ({ id: x, label: `Rs ${x}` }));
const OF = [{ id: 'after', label: 'The price after discount', say: 'the price after discount', k: 1 }, { id: 'before', label: 'The price before discount', say: 'the price before discount', sub: 'About 10% more', k: 1.1 }, { id: 'extra', label: 'Only what is above the target', say: 'what is above the target', k: 0.21 }];
const AT = [{ id: 'done', label: 'Delivered', say: 'delivered', sub: 'You pay when the customer has paid', k: 1 }, { id: 'conf', label: 'Confirmed', say: 'confirmed', sub: 'Faster for them, and you pay for parcels that come back', k: 1.22 }, { id: 'made', label: 'Created', say: 'created', sub: 'Also orders that get cancelled', k: 1.36 }];
const BACK = [{ id: 'take', label: 'Take it back', say: 'take it back', k: 0 }, { id: 'keep', label: 'Let them keep it', say: 'let them keep it', k: 1 }];
const DO = [{ id: 'pack', label: 'Pack', say: 'pack', k: 1 }, { id: 'done', label: 'Pack and that gets delivered', say: 'pack and that gets delivered', k: 0.84 }];
const FROM = [{ id: 'jan', label: '1 January' }, { id: 'feb', label: '1 February' }];
export function CommissionPlan() {
  const app = useApp(); const fresh = app.p.id === 'new'; const base = { who: app.p.id === 'pack' ? 'pack' : 'sales', pct: 2, rs: 2, of: 'after', at: 'done', back: 'take', act: 'pack', from: 'jan' };
  const [v, setV] = useState(base); const set = (x) => setV((o) => ({ ...o, ...x })); const pack = v.who === 'pack';
  const dirty = fresh || JSON.stringify(v) !== JSON.stringify(base); const is = (k) => v[k] !== base[k];
  const ids = pack ? PACK : SALES.map((p) => p.id); const f = (l, k) => l.find((x) => x.id === v[k]).k;
  const pay = (id) => Math.round((pack ? (nov(id) / 2) * v.rs * f(DO, 'act') : nov(id) * (v.pct / 2) * f(OF, 'of') * (f(AT, 'at') + (v.back === 'keep' ? (v.at === 'done' ? 0.02 : 0) : v.at === 'done' ? 0 : -0.16))) / 10) * 10;
  const list = ids.map((id) => ({ id, a: nov(id), b: pay(id) })); const was = list.reduce((a, x) => a + x.a, 0); const now = list.reduce((a, x) => a + x.b, 0); const top = Math.max(...list.flatMap((x) => [x.a, x.b]));
  const P = (k, title, options, sub) => <Val title={title} sub={sub} value={v[k]} options={options} changed={is(k)} onPick={(x) => set({ [k]: x })} />;
  const save = () => { app.toast(app.role === 'hr' ? 'Sent to Hina to say yes' : `The rule starts on ${FROM.find((x) => x.id === v.from).label}`, { undo: () => {} }); app.back(); };
  return (
    <Screen title={fresh ? 'New commission rule' : 'Commission rule'} sub="Tap a word to change it" actions={dirty && !fresh ? <Btn size="sm" kind="quiet" icon={RotateCcw} onClick={() => setV(base)}>Reset</Btn> : null}
      foot={<Btn kind="go" full disabled={!dirty} onClick={save}>{!dirty ? 'Nothing changed yet' : app.role === 'hr' ? 'Send it to Hina' : `Start it on ${FROM.find((x) => x.id === v.from).label}`}</Btn>}>
      <div className={app.wide ? 'w21' : 'stack'}>
        <section className="card pe-sent">
          {pack ? <p>{P('who', 'Who gets it', WHO)} get {P('rs', 'How much for one parcel', RS)} for each parcel they {P('act', 'For what', DO)}.</p>
            : <p>{P('who', 'Who gets it', WHO)} get {P('pct', 'How much', PCT)} of {P('of', 'Of what', OF)} when an order is {P('at', 'When', AT)}. If it comes back, {P('back', 'If it comes back', BACK)}.</p>}
          {!pack && v.at !== 'done' && v.back === 'keep' && <Note tone="wait">You would pay commission for parcels that came back. In November that was 16 of 100.</Note>}
          {!pack && v.of === 'extra' && <Note>The target is in the person&rsquo;s page. Hamza and Rabia did not reach it in November.</Note>}
          <Choose label="Starts on" value={v.from} onChange={(x) => set({ from: x })} options={FROM} hint="December stays as it is. Approved months never change." />
        </section>
        <section className="card pe-live">
          <small>In November this would have paid</small>
          <div className="row g12 base wrap"><Money v={now} size={50} />{now !== was && <Tag tone={now > was ? 'wait' : 'move'}>{now > was ? '+' : '−'} Rs {fmt(now - was)}</Tag>}</div>
          <div className="col g12 mt12">{list.map((x) => <div key={x.id} className="pe-lb"><span className="row between"><b>{first(x.id)}</b><span><Money v={x.b} size={21} />{x.b !== x.a && <small className="muted"> was {fmt(x.a)}</small>}</span></span><span className="pe-two"><i style={{ width: `${(x.b / top) * 100}%` }} /><em style={{ left: `${(x.a / top) * 100}%` }} /></span></div>)}</div>
          {now !== was && <p className="t-sm muted mt12">The thin line is what November really paid.</p>}
        </section>
      </div>
    </Screen>
  );
}
