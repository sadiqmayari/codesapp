/* Everybody who ever bought in any shop. First question: whose number is this? */
import { useState } from 'react';
import { ArrowUpDown, Download, MapPin, MoreVertical, RefreshCw, Store, UserX, Users } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Card, Chips, ConfirmSheet, DataList, Empty, IconBtn, Money, Pick, Search, Sheet, Tag, fmt, useApp } from '../../kit/index.jsx';
import { BUYERS, CROWD, shop } from './data.js';
import { useAdm } from './state.js';
import { AdminScreen, Sum, addUp, cx } from './frame.jsx';

const sumOf = (b) => ({ ...b, n: b.at.reduce((a, x) => a + x[1], 0), back: b.at.reduce((a, x) => a + x[3], 0), money: addUp(b.at.map((x) => ({ cur: shop(x[0]).cur, sum: x[2] }))), raw: b.at.reduce((a, x) => a + x[2], 0) });
const list = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function Person({ b }) {
  const app = useApp(); const { put } = useAdm(); const first = b.name.split(' ')[0];
  const gone = () => { put('erased', b.id, 1); app.toast('Erased. The shops keep the orders without a name'); };
  return (
    <Sheet title={b.name} sub={`${b.tel}, ${b.city}`} foot={<Btn kind="stop" full icon={UserX} onClick={() => app.open(<ConfirmSheet title={`Erase ${first} everywhere?`} yes="Erase for ever" onYes={gone}><p>Name, number and address go away in {list(b.at.length, 'shop', 'shops')}. Orders stay in the books without a name. If {first} writes again, it is a new person.</p></ConfirmSheet>)}>Erase this person</Btn>}>
      <div className="adm-sumup"><span><Sum o={b.money} size={34} /><small>kept after returns</small></span><span><b className="code" style={{ fontSize: 34 }}>{b.n}</b><small>orders</small></span><span><b className={cx('code', b.back > 1 && 'c-stop')} style={{ fontSize: 34 }}>{b.back}</b><small>came back</small></span></div>
      <ul className="adm-where">{b.at.map(([id, n, v, back, last]) => (
        <li key={id}><button type="button" onClick={() => app.go('admin-client', { id }, { push: true })}><span className="grow"><b>{shop(id).name}</b><small>{list(n, 'order', 'orders')}{back ? `, ${back} came back` : ''}, last {last}</small>{b.out === id && <Tag>Wants no offers</Tag>}{b.bad === id && <Tag tone="stop">Blocked by this shop</Tag>}</span><Money v={v} cur={shop(id).cur} size={21} /></button></li>
      ))}</ul>
      <p className="t-sm muted">No shop can see what {first} bought somewhere else. Only this page can.</p>
    </Sheet>
  );
}
const SORT = [{ id: 'money', label: 'Spent most', f: (a, b) => b.raw - a.raw }, { id: 'n', label: 'Most orders', f: (a, b) => b.n - a.n }, { id: 'back', label: 'Most came back', f: (a, b) => b.back - a.back }];
export function Customers() {
  const app = useApp(); const { m } = useAdm(); const [q, setQ] = useState(''); const [k, setK] = useState('all'); const [city, setCity] = useState('all'); const [at, setAt] = useState('all'); const [sort, setSort] = useState('money');
  const all = BUYERS.filter((b) => !m.erased[b.id]).map(sumOf); const dig = q.replace(/\D/g, '');
  const rows = all.filter((b) => (!q || b.name.toLowerCase().includes(q.toLowerCase()) || (dig.length > 1 && b.tel.replace(/\D/g, '').includes(dig.replace(/^92/, '0')))) && (k === 'all' || (k === 'many' ? b.at.length > 1 : k === 'back' ? b.back > 0 : b.n > 1)) && (city === 'all' || b.city === city) && (at === 'all' || b.at.some((x) => x[0] === at))).sort(SORT.find((s) => s.id === sort).f);
  const open = (b) => app.open(<Person b={b} />); const clear = () => { setQ(''); setK('all'); setCity('all'); setAt('all'); };
  const menu = () => app.open(<ActionSheet title="Buyers" items={[
    { label: 'Save these as a table', sub: 'It is written down in the history', icon: Download, onClick: () => app.toast(`${rows.length} people saved as a table`) },
    { label: 'Count everybody again', sub: 'Takes about 6 minutes, nothing stops', icon: RefreshCw, onClick: () => app.toast('Counting again, you get a note when it is done') },
  ]} />);
  const bars = [['bought at least once', CROWD.buy], ['bought again', CROWD.again], ['know more than one shop', CROWD.many]];
  return (
    <AdminScreen title="Buyers" sub={`${fmt(CROWD.all)} people wrote to or bought in a shop`} actions={<IconBtn icon={MoreVertical} label="More" onClick={menu} />}>
      <div className="adm-find"><Search placeholder="Phone number or name" value={q} onChange={setQ} /></div>
      <Chips value={k} onChange={setK} items={[{ id: 'all', label: 'Everybody' }, { id: 'again', label: 'Bought again' }, { id: 'many', label: 'In more than one shop' }, { id: 'back', label: 'Sent parcels back' }]} tail={<><Pick label="Order" icon={ArrowUpDown} value={sort} onChange={setSort} options={SORT.map(({ id, label }) => ({ id, label }))} /><Pick label="City" icon={MapPin} value={city} onChange={setCity} options={[{ id: 'all', label: 'Any city' }, ...[...new Set(BUYERS.map((b) => b.city))].map((c) => ({ id: c, label: c }))]} /><Pick label="Shop" icon={Store} value={at} onChange={setAt} options={[{ id: 'all', label: 'Any shop' }, ...[...new Set(BUYERS.flatMap((b) => b.at.map((x) => x[0])))].map((id) => ({ id, label: shop(id).name }))]} /></>} />
      <div className="w21"><div>
        {!rows.length ? <Card><Empty icon={Users} title={dig.length > 8 ? 'This number never bought anything' : 'Nobody fits'} action={<Btn onClick={clear}>Show everybody</Btn>}>Try the last 4 digits, or only the first name.</Empty></Card> : (
          <DataList rows={rows} onOpen={open} cols={[
            { id: 'n', label: 'Person', cell: (b) => <span className="row g12"><Avatar name={b.name} size="s" /><span><b>{b.name}</b><small className="adm-sm">{b.tel}</small></span></span> }, { id: 'c', label: 'City', cell: (b) => b.city }, { id: 's', label: 'Shops', cell: (b) => b.at.map((x) => shop(x[0]).name).slice(0, 2).join(', ') + (b.at.length > 2 ? ` and ${b.at.length - 2}` : '') }, { id: 'o', label: 'Orders', r: true, cell: (b) => b.n }, { id: 'b', label: 'Came back', r: true, cell: (b) => <span className={b.back > 1 ? 'c-stop b6' : ''}>{b.back}</span> }, { id: 'm', label: 'Kept', r: true, cell: (b) => <Sum o={b.money} size={19} /> },
          ]} card={(b) => <div className="adm-sc"><Avatar name={b.name} /><span className="grow"><b>{b.name}</b><small>{b.city}, {b.at.length > 1 ? `${b.at.length} shops` : shop(b.at[0][0]).name}</small><small>{list(b.n, 'order', 'orders')}{b.back > 0 && <span className={b.back > 1 ? 'c-stop' : ''}>, {b.back} came back</span>}</small></span><Sum o={b.money} size={22} /></div>} foot={<p className="adm-hint">The {BUYERS.length} people with news this week. Search finds all {fmt(CROWD.all)}.</p>} />
        )}</div>
      <section className="card adm-crowd"><h3>Out of {fmt(CROWD.all)} people</h3>{bars.map(([t, v]) => <div key={t}><span className="adm-crowd-b"><i style={{ width: `${(v / CROWD.all) * 100}%` }} /></span><p><b className="code" style={{ fontSize: 24 }}>{fmt(v)}</b> {t}</p></div>)}</section></div>
    </AdminScreen>
  );
}
