/* The papers that left with the riders, for the person who keeps the accounts. */
import { useState } from 'react';
import { FileText } from 'lucide-react';
import { Btn, Card, Courier, Doc, Empty, Money, Period, Pick, Row, Screen, Seg, Sheet, fmt, useApp, useShop } from '../../kit/index.jsx';
import { COURIERS } from '../../data/shop.js';
import { OLDSHEETS, PAYS, SHOPNAME, paidHow, parcelsOf } from './data.js';
import { PaperFoot } from './parts.jsx';

const KIND = { sheet: 'Load sheet', pay: 'Payment list' };
/** One sheet, two papers: what the rider took, and what he has to collect. */
function Paper({ x, day }) {
  const [kind, setKind] = useState('sheet');
  const pay = kind === 'pay'; const h = paidHow(x); const c = COURIERS[x.courier].name;
  const rows = parcelsOf('leopards').slice(40, 46).map((p, i) => ({ ...p, id: String(61631 - i * 3 - x.n), how: pay && i === 2 ? 'Card' : pay && i === 4 ? 'Part paid' : 'Cash', due: pay && i === 2 ? 0 : p.v }));
  return (
    <Sheet title={`${c}, ${x.n} parcels`} sub={`${day} at ${x.t}`} size="wide" foot={<PaperFoot name={`${KIND[kind]} ${x.id}`} />}>
      <Seg value={kind} onChange={setKind} items={Object.keys(KIND).map((id) => ({ id, label: KIND[id] }))} />
      <Doc title={KIND[kind]} no={x.id} lead={<Courier k={x.courier} big />}>
        <p style={{ margin: '4px 0 12px' }}>{SHOPNAME} · {day} · <b>{x.n} parcels</b></p>
        {pay && <div className="mny-how"><span><b className="code">{h.cod[0]}</b>cash, Rs {fmt(h.cod[1])}</span><span><b className="code">{h.part[0]}</b>part paid, Rs {fmt(h.part[1])} left</span><span><b className="code">{h.card[0]}</b>card, nothing to collect</span></div>}
        <table className="mny-dt"><thead><tr><th>Order</th><th>To</th>{pay && <th>Paid how</th>}<th className="r">Collect</th></tr></thead>
          <tbody>{rows.map((p) => <tr key={p.id}><td className="code">#{p.id}</td><td>{p.who}<span className="muted"> {p.city}</span></td>{pay && <td>{p.how}</td>}<td className="r"><Money v={p.due} size={18} /></td></tr>)}</tbody></table>
        <p className="t-sm muted mt12">and {x.n - 6} more on the next {x.n > 40 ? 'pages' : 'page'}.</p>
        {pay && <p className="t-sm muted mt8">Shows how each parcel was paid on the day it left. It does not change later.</p>}
      </Doc>
    </Sheet>
  );
}

export function DispatchLists() {
  const app = useApp(); const s = useShop();
  const [per, setPer] = useState('week'); const [k, setK] = useState('all');
  const own = (d) => s.sheets.filter((x) => x.at.startsWith(d)).map((x) => ({ ...x, t: x.at.split(' ').pop() }));
  let days = [['Today', own('Today')], ['Yesterday', own('Yesterday')], ...OLDSHEETS.map(([d, l]) => [d, l.map(([id, courier, n, t]) => ({ id, courier, n, t }))])];
  if (per === 'today') days = days.slice(0, 1); if (per === 'yesterday') days = days.slice(1, 2); if (per === 'week') days = days.slice(0, 3);
  days = days.map(([d, l]) => [d, l.filter((x) => k === 'all' || x.courier === k)]).filter((x) => x[1].length);
  const flat = days.flatMap((x) => x[1]); const n = flat.reduce((a, x) => a + x.n, 0);
  return (
    <Screen title="Load sheets" sub={`${flat.length} sheets, ${n} parcels left your shop`}>
      <div className="side"><Period value={per} onChange={setPer} only={['today', 'yesterday', 'week', 'month']} /><Pick label="Courier" value={k} onChange={setK} options={[{ id: 'all', label: 'All couriers' }, ...Object.keys(PAYS).map((x) => ({ id: x, label: COURIERS[x].name, lead: <Courier k={x} /> }))]} /></div>
      {days.map(([d, l]) => (
        <Card key={d} title={d} pad={false} link={<span className="t-sm muted b6" style={{ paddingRight: 10 }}>Rs {fmt(l.reduce((a, x) => { const h = paidHow(x); return a + h.cod[1] + h.part[1]; }, 0))} to collect</span>}>
          {l.map((x) => { const h = paidHow(x); return (
            <Row key={x.id} lead={<Courier k={x.courier} />} title={`${x.n} parcels`} sub={`${x.t} · ${h.card[0]} by card`} trail={<Money v={h.cod[1] + h.part[1]} size={23} />} onClick={() => app.open(<Paper x={x} day={d} />)} chev />
          ); })}
        </Card>
      ))}
      {!flat.length && <Card><Empty icon={FileText} title="No load sheet" action={<Btn size="sm" onClick={() => { setPer('month'); setK('all'); }}>Show this month</Btn>}>Nothing left with this courier on these days.</Empty></Card>}
      <p className="t-sm muted" style={{ padding: '0 4px' }}>Tap a sheet to see the load sheet and the payment list. The warehouse makes them.</p>
    </Screen>
  );
}
