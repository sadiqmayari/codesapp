/* Commissions: a statement first, the rules as sentences you can change. */
import { Plus } from 'lucide-react';
import { Avatar, Card, DataList, Doc, Link, Money, Note, PickSheet, Row, Screen, fmt, useApp } from '../../kit/index.jsx';
import { person } from '../../data/shop.js';
import { FLOOR, SALES, com, cx, nov, pace } from './data.js';
import { Sentence, useRules } from './plan.jsx';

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
  const app = useApp(); const rules = useRules(); const open = (id) => app.go('commission-plan', { id }, { push: true });
  const line = (id, text, since) => <button key={id} type="button" className="pe-rule" onClick={() => open(id)}>{rules[id] ? <Sentence v={rules[id]} /> : text}<small>{rules[id] ? (rules[id].old ? 'New, December counts too' : `Changed, from 1 ${rules[id].from === 'jan' ? 'January' : 'February'} on`) : since}</small></button>;
  return (
    <Card title="The rules" pad={false} link={<Link icon={Plus} to="commission-plan" p={{ id: 'new' }}>New rule</Link>}>
      {line('sales', <span>Sales agents get <b>2%</b> of the price after discount when an order is <b>delivered</b>.</span>, 'Since 1 September, 4 people')}
      {line('pack', <span>Packers get <b>Rs 2</b> for each parcel they <b>pack</b>.</span>, 'Since 1 October, 3 people')}
      {Object.keys(rules).filter((k) => k[0] === 'n').map((k) => line(k))}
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
