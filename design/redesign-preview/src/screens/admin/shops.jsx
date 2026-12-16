/* All shops with their pulse. */
import { useState } from 'react';
import { ArrowUpDown, Handshake, Store } from 'lucide-react';
import { Avatar, Btn, Card, Chips, Empty, Money, Pick, Search, fmt, useApp } from '../../kit/index.jsx';
import { pulse } from './data.js';
import { agenciesNow, income, shopsNow, useAdm } from './state.js';
import { AdminScreen, Beat, State, Sum } from './frame.jsx';
import { OpenSheet } from './shop-sheets.jsx';

const SORT = [
  { id: 'need', label: 'Needs me first', f: (a, b) => (a.worry?.n || 9) - (b.worry?.n || 9) || b.orders - a.orders },
  { id: 'orders', label: 'Most orders', f: (a, b) => b.orders - a.orders },
  { id: 'new', label: 'Newest', f: (a, b) => b.no - a.no },
  { id: 'full', label: 'Closest to a limit', f: (a, b) => b.use[0].p - a.use[0].p },
];
export function Clients({ ag = 'all' }) {
  const app = useApp(); const { m, put } = useAdm(); const all = shopsNow(m);
  const [q, setQ] = useState(''); const [f, setF] = useState('all'); const [sort, setSort] = useState('need'); const [who, setWho] = useState(ag);
  const has = (s) => !q || `${s.name} ${s.owner} ${s.city} ${s.no}`.toLowerCase().includes(q.toLowerCase().replace('#', ''));
  const fits = (s, k) => k === 'all' || (k === 'look' ? !!s.worry && s.st === 'live' : s.st === k);
  const base = all.filter((s) => who === 'all' || (who === 'none' ? !s.ag : s.ag === who));
  const rows = base.filter((s) => has(s) && fits(s, f)).sort(SORT.find((x) => x.id === sort).f);
  const open = (s) => app.go('admin-client', { id: s.id }, { push: true });
  const letIn = (s) => { put('st', s.id, 'live'); app.toast(`${s.name} is in. ${s.owner.split(' ')[0]} gets an email`, { undo: () => put('st', s.id, 'wait') }); };
  const n = (k) => base.filter((s) => fits(s, k)).length;
  const inc = income(all); const agencies = agenciesNow(m).filter((a) => a.st === 'live');
  const act = (s) => (s.st === 'wait' ? (s.mail ? <Btn size="sm" onClick={() => letIn(s)}>Let in</Btn> : null) : <Btn size="sm" kind="soft" onClick={() => app.open(<OpenSheet s={s} />)}>Open app</Btn>);
  return (
    <AdminScreen title="Shops" sub={`${n('live')} live, ${all.reduce((a, s) => a + s.people, 0)} people use CodesApp`}>
      <div className="adm-find"><Search placeholder="Shop, owner, city or number" value={q} onChange={setQ} /></div>
      <Chips value={f} onChange={setF} items={[{ id: 'all', label: 'All', n: n('all') }, { id: 'look', label: 'Look at these', n: n('look') }, { id: 'wait', label: 'Waiting', n: n('wait') }, { id: 'live', label: 'Live', n: n('live') }, { id: 'paused', label: 'Paused', n: n('paused') }]}
        tail={<><Pick label="Order" icon={ArrowUpDown} value={sort} onChange={setSort} options={SORT.map(({ id, label }) => ({ id, label }))} /><Pick label="Came through" icon={Handshake} value={who} onChange={setWho} options={[{ id: 'all', label: 'With or without agency' }, { id: 'none', label: 'No agency' }, ...agencies.map((a) => ({ id: a.id, label: a.name, sub: `${all.filter((s) => s.ag === a.id).length} shops` }))]} /></>} />
      {!rows.length ? <Card><Empty icon={Store} title="No shop fits" action={<Btn onClick={() => { setQ(''); setF('all'); setWho('all'); }}>Show all shops</Btn>}>Try the owner’s name or another filter.</Empty></Card> : app.wide ? (
        <Card pad={false}><div className="scroll-x"><table className="tbl adm-tb">
          <thead><tr><th>Shop</th><th>How it is</th><th>Orders, 14 days</th><th className="r">December</th><th>Plan</th><th className="r">People</th><th>Last seen</th><th /></tr></thead>
          <tbody>{rows.map((s) => (
            <tr key={s.id} className="tap" onClick={() => open(s)}>
              <td><span className="row g12"><Avatar name={s.name} size="s" /><span><b>{s.name}</b><small>{s.city}, no. {s.no}</small></span></span></td>
              <td><State s={s} /></td><td>{s.st === 'wait' ? <span className="muted">Not started</span> : <Beat pts={pulse(s)} w={112} h={30} />}</td>
              <td className="r"><span className="code" style={{ fontSize: 21 }}>{s.orders ? fmt(s.orders) : '·'}</span></td>
              <td><b>{s.plan}</b><small><Money v={s.pay} cur={s.payCur} size={16} /></small></td>
              <td className="r num">{s.people}</td><td className="muted nw">{s.last === 'now' ? 'Now' : s.last}</td><td className="r" onClick={(e) => e.stopPropagation()}>{act(s)}</td>
            </tr>
          ))}</tbody>
        </table></div><div className="adm-foot"><span>{n('live')} live shops pay us a month</span><Sum o={inc} size={24} /></div></Card>
      ) : (
        <Card pad={false} className="adm-shops">{rows.map((s) => (
          <div key={s.id}><button type="button" onClick={() => open(s)}>
            <span className="grow"><b>{s.name}</b><small>{s.plan}, {s.people} {s.people === 1 ? 'person' : 'people'}, {s.city}</small><State s={s} /></span>
            {s.st !== 'wait' && <span className="adm-bt"><Beat pts={pulse(s)} /><small>{fmt(s.orders)} in December</small></span>}
          </button>{s.st === 'wait' && s.mail && act(s)}</div>
        ))}</Card>
      )}
    </AdminScreen>
  );
}
