/* Buying: what to order, the orders, counting deliveries in, the people who make it. */
import { useState } from 'react';
import { Check, Copy, FileText, MessageCircle, MoreVertical, Phone, Plus, ScanLine, Trash2, X } from 'lucide-react';
import { ActionSheet, Btn, Card, Chips, Choose, City, Code, Empty, Field, IconBtn, KV, Link, Meter, Money, Note, Row, Screen, Sheet, Stepper, Tag, Thumb, Viewfinder, WaBubble, fmt, short, useApp, useShop, useStamp } from '../../kit/index.jsx';
import { CITY, PRODUCTS, prod } from '../../data/shop.js';
import { SUPS, addPos, allPos, dayName, dropPo, gotPo, maker, poPieces, poSum, supplier, toOrder, useStock } from './data.js';

const cx = (...a) => a.filter(Boolean).join(' ');
const orderText = (s, l) => `Salam, please send us:\n${l.map(([p, n]) => `${n} × ${prod(p).title}, ${prod(p).variant}`).join('\n')}\nWhen can it be here? Meher Lane`;

/* ------------------------------------------------------------- order again */
export function Reorder() {
  const app = useApp(); const want = toOrder(useStock()); const [n, setN] = useState({}); const [skip, setSkip] = useState({}); const [stamp, hit] = useStamp();
  const q = (p) => n[p.id] ?? p.want; const on = want.filter((p) => !skip[p.id]);
  const sups = SUPS.filter((s) => want.some((p) => p.sup.id === s.id)); const live = sups.filter((s) => on.some((p) => p.sup.id === s.id)); const sum = on.reduce((a, p) => a + q(p) * p.cost, 0);
  return (
    <>{stamp}<Screen title="Order again" sub="Enough for three weeks after it arrives" foot={<Btn kind="go" full disabled={!on.length} onClick={() => hit('Ordered', () => { addPos(app, live.map((s) => ({ sup: s.id, items: on.filter((p) => p.sup.id === s.id).map((p) => [p.id, q(p), p.cost]) }))); app.go('pos', {}, { replace: true }); app.toast(`${live.length} ${live.length === 1 ? 'order is' : 'orders are'} sent on WhatsApp`); })}>{on.length ? `Make ${live.length} ${live.length === 1 ? 'order' : 'orders'}, Rs ${fmt(sum)}` : 'Pick a product'}</Btn>}>
      <section className="st-say"><p className="t-xl b8">If you wait a week, all {want.length} run dry before new ones come.</p><p className="muted">That is about Rs {short(want.reduce((a, p) => a + p.pace * 7 * p.price, 0))} of sales you cannot make.</p></section>
      <div className="st-re">{sups.map((s) => { const l = want.filter((p) => p.sup.id === s.id); const t = l.filter((p) => !skip[p.id]).reduce((a, p) => a + q(p) * p.cost, 0); return (
        <section key={s.id} className="card"><header><span className="grow"><b>{s.name}</b><small>{CITY[s.city]}, takes {s.takes} days: here {dayName(s.takes)}</small></span><Money v={t} size={24} /></header>
          {l.map((p) => <div key={p.id} className={cx('st-ri', skip[p.id] && 'off')}><Thumb p={p} size={52} /><div className="grow"><b>{p.title}</b><small>{p.until}{p.next ? `, ${p.next.sum} more come` : ''}. Sells {Math.round(p.pace)} a day</small><div className="row g8 between"><Stepper v={skip[p.id] ? 0 : q(p)} set={(v) => { setN({ ...n, [p.id]: v }); setSkip({ ...skip, [p.id]: v === 0 }); }} />{!skip[p.id] && <span className="t-sm r">lasts until<br /><b>{dayName(Math.max(s.takes, p.days) + q(p) / p.pace)}</b></span>}</div></div></div>)}
        </section>); })}</div>
    </Screen></>
  );
}

/* --------------------------------------------------------- purchase orders */
const PATH = ['Asked', 'On the way', 'Arrived', 'Paid'];
const at = (o) => ({ asked: 0, way: 1, here: 2, done: 3 })[o.st];
const Path = ({ o }) => <ol className={cx('st-path', o.late && 'late')}>{PATH.map((t, i) => <li key={t} className={i < at(o) ? 'd' : i === at(o) ? 'now' : ''}><i />{t}</li>)}</ol>;
const names = (o) => o.items.map(([p, n]) => `${n} ${prod(p).title.toLowerCase()}`).join(', ');
export function Pos() {
  const app = useApp(); const stk = useShop((s) => s.stk || {}); const got = stk.got || {}; const [f, setF] = useState('open'); const boss = app.role === 'owner';
  const all = allPos(stk).map((o) => (got[o.id] ? { ...o, st: 'done', say: 'Arrived today, 2 broken' } : o)); const open = all.filter((o) => o.st !== 'done'); const owe = all.reduce((a, o) => a + poSum(o) - o.paid, 0);
  const list = f === 'open' ? [...open].sort((a, b) => !!b.fresh - !!a.fresh || (b.st === 'here') - (a.st === 'here') || (b.late || 0) - (a.late || 0) || a.in - b.in) : all.filter((o) => o.st === 'done');
  return (
    <Screen title="Purchase orders" sub="What you asked suppliers for" foot={boss ? <Btn kind="go" full icon={Plus} to="po-new">New order</Btn> : null}>
      <section className="st-say"><p className="t-xl b8">{got['1042'] ? `${fmt(open.reduce((a, o) => a + poPieces(o), 0))} pieces are on the way.` : 'Hala Clay Works is at the door.'}</p>{boss && <p className="muted">You still owe suppliers Rs {fmt(owe)}.</p>}</section>
      <Chips value={f} onChange={setF} items={[{ id: 'open', label: 'Open', n: open.length }, { id: 'done', label: 'Arrived', n: all.length - open.length }]} />
      <div className="st-pos">{list.map((o) => <button type="button" key={o.id} className="card" onClick={() => app.go('po', { id: o.id }, { push: true })}>
        <span className="row between top g12"><span className="grow"><b className="t-lg">{supplier(o.sup).name}</b>{o.fresh && <small className="c-go b6">Order {o.id}, sent just now</small>}<small>{names(o)}</small></span>{boss && <span className="r"><Money v={poSum(o)} size={23} /></span>}</span><Path o={o} />
        <span className="row between t-sm"><b className={o.late ? 'c-stop' : o.st === 'here' ? 'c-move' : ''}>{o.late ? `${o.late} days late, now ${dayName(o.in)}` : o.st === 'here' ? 'Count it in' : o.st === 'done' ? o.say : `Comes ${dayName(o.in)}`}</b>{boss && <span className="muted">{o.paid >= poSum(o) ? 'Paid' : o.paid ? `Rs ${short(o.paid)} paid` : 'Not paid'}</span>}</span></button>)}</div>
    </Screen>
  );
}
export function PoNew({ p }) {
  const app = useApp(); const stock = useStock(); const [stamp, hit] = useStamp();
  const [sup, setSup] = useState(p ? maker(p).id : 'small'); const s = supplier(sup); const start = (id) => stock.filter((x) => (supplier(id).makes.includes(x.id) || (p && x.id === p && x.sup.id === id))).filter((x) => (p ? x.id === p : x.days < 8)).map((x) => [x.id, Math.max(20, Math.round((x.pace * 21) / 10) * 10), x.cost]);
  const [l, set] = useState(() => start(sup)); const [pay, setPay] = useState('after');
  const sum = l.reduce((a, [, n, c]) => a + n * c, 0); const free = stock.filter((x) => s.makes.includes(x.id) && !l.some(([y]) => y === x.id));
  const ch = (i, k, v) => set(l.map((x, j) => (j === i ? x.map((y, m) => (m === k ? v : y)) : x)));
  return (
    <>{stamp}<Screen title="New order" sub={`${s.name}, ${CITY[s.city]}`} foot={<Btn kind="go" full icon={MessageCircle} disabled={!sum} onClick={() => hit('Sent', () => { addPos(app, [{ sup, items: l, paid: pay === 'now' ? sum : pay === 'half' ? Math.round(sum / 2) : 0 }]); app.go('pos', {}, { replace: true }); app.toast(`${s.name} has it on WhatsApp`); })}>{sum ? `Send it, Rs ${fmt(sum)}` : 'Pick a product'}</Btn>}>
      <div className="w2"><div className="stack">
        <Choose label="Who makes it?" value={sup} onChange={(v) => { setSup(v); set(start(v)); }} options={SUPS.map((x) => ({ id: x.id, label: x.name, sub: x.makes.map((y) => prod(y).title.toLowerCase()).join(', ') }))} hint={`Takes ${s.takes} days. Comes about ${dayName(s.takes)}`} />
        <section className="card st-po">{l.map(([id, n, c], i) => <div key={id}><Thumb p={prod(id)} size={50} /><div className="grow"><span className="row between"><b className="cut">{prod(id).title}</b><IconBtn sm icon={X} label={`Take ${prod(id).title} out`} onClick={() => set(l.filter((_, j) => j !== i))} /></span><span className="row between"><Stepper v={n} set={(v) => ch(i, 1, v)} /><span className="r t-sm"><span className="muted">Rs {fmt(c)} each</span><br /><Money v={n * c} size={20} /></span></span></div></div>)}
          {!!free.length && <div className="st-add"><span className="lbl">{l.length ? 'They also make' : 'They make'}</span><div className="row wrap g8">{free.map((x) => <Btn size="sm" key={x.id} icon={Plus} onClick={() => set([...l, [x.id, 40, x.cost]])}>{x.title}</Btn>)}</div></div>}</section></div>
        <div className="stack"><Choose label="When do you pay?" value={pay} onChange={setPay} options={[{ id: 'after', label: 'When it arrives' }, { id: 'half', label: 'Half now, half later' }, { id: 'now', label: 'All now' }]} /><div><span className="lbl">This is what they get</span><WaBubble body={l.length ? orderText(s, l) : 'Pick a product first'} /></div></div></div>
    </Screen></>
  );
}

/** One order. While it stands at the door the page is for counting it in. */
export function Po({ id = '1042' }) {
  const app = useApp(); const stk = useShop((s) => s.stk || {}); const got = stk.got || {}; const [stamp, hit] = useStamp(); const boss = app.role === 'owner';
  const pos = allPos(stk); const o = pos.find((x) => x.id === id) || pos.find((x) => x.id === '1042'); const s = supplier(o.sup); const here = !got[o.id] && o.st !== 'done'; const sum = poSum(o); const recv = here && o.st !== 'asked';
  const [c, setC] = useState(() => Object.fromEntries(o.items.map(([p, n]) => [p, o.id === '1042' ? n - 2 : 0]))); const [bad, setBad] = useState(() => Object.fromEntries(o.items.map(([p]) => [p, o.id === '1042' ? 2 : 0]))); const [paid, setPaid] = useState(o.paid); const [mark, setMark] = useState({});
  const came = o.items.reduce((a, [p]) => a + c[p], 0); const broken = o.items.reduce((a, [p]) => a + bad[p], 0); const all = poPieces(o); const miss = all - came - broken;
  const finish = () => hit('Counted in', () => { gotPo(app, o.id, o.items.map(([p]) => [p, c[p]]), Object.fromEntries(o.items.filter(([p]) => mark[p]?.date || mark[p]?.lot).map(([p]) => [p, { ...mark[p], n: c[p] }]))); app.toast(`${came} pieces are for sale in both shops`, boss ? { to: 'stock', toLabel: 'See stock' } : undefined); });
  const note = (p, k) => (v) => setMark({ ...mark, [p]: { ...mark[p], [k]: v } });
  const pay = () => app.open(<Sheet title={`Pay ${s.name}`} sub={`Rs ${fmt(sum - paid)} is open`} foot={<Btn kind="go" full onClick={() => { setPaid(sum); app.close(); app.toast(`Rs ${fmt(sum - paid)} written down as paid`); }}>Write down Rs {fmt(sum - paid)}</Btn>}><div className="stack"><Field label="Amount" unit="Rs" value={fmt(sum - paid)} /><Choose label="How?" value="bank" onChange={() => {}} options={[{ id: 'bank', label: 'Bank transfer' }, { id: 'cash', label: 'Cash' }]} /><Note>CodesApp does not send money. It only keeps the list.</Note></div></Sheet>);
  const more = <IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title={`Order ${o.id}`} items={[{ label: 'As a paper', icon: FileText, onClick: () => app.note('PDF') }, { label: 'Copy the text', icon: Copy, onClick: () => app.toast('Copied') }, here && boss && { label: 'Call it off', icon: Trash2, tone: 'stop', onClick: () => { if (o.fresh) dropPo(app, o.id); app.back(); app.toast('Called off. Tell them on WhatsApp'); } }].filter(Boolean)} />)} />;
  return (
    <>{stamp}<Screen title={s.name} sub={`Order ${o.id}, asked ${o.ask}`} actions={more} foot={recv ? <Btn kind="go" full icon={Check} disabled={!came} onClick={finish}>{came ? `Take in ${came} of ${all}` : 'Scan or count first'}</Btn> : here ? <Btn kind="ink" full icon={MessageCircle} onClick={() => app.toast(`Asked ${s.name} on WhatsApp`)}>Ask when it comes</Btn> : boss && paid < sum ? <Btn kind="go" full onClick={pay}>Pay Rs {fmt(sum - paid)}</Btn> : null}>
      <div className="card p16"><Path o={here ? o : { ...o, st: 'done' }} /><p className="mt12" style={{ fontSize: 16 }}>{here ? (o.late ? <><b className="c-stop">{o.late} days late.</b> They now say {dayName(o.in)}.</> : <b>{o.say}.</b>) : <b>{came || all} pieces came in{got[o.id] ? ' today' : ''}.</b>}</p></div>
      <div className="w2"><div className="stack">
        {recv && <Viewfinder h={app.wide ? 260 : 150} state={came ? 'good' : 'idle'} label={came ? `${prod(o.items[0][0]).title}, ${came}` : 'Scan a piece, or type the number'} onScan={() => { const [p, n] = o.items.find(([x, m]) => c[x] + bad[x] < m) || o.items[0]; if (c[p] + bad[p] < n) setC({ ...c, [p]: c[p] + 1 }); else app.toast('All of them are counted'); }} />}
        <section className="card st-in">{o.items.map(([p, n, price]) => <div key={p}><div className="row g12"><Thumb p={prod(p)} size={54} /><span className="grow"><b>{prod(p).title}</b><small>{n} ordered, shelf {prod(p).shelf}{boss ? `, Rs ${fmt(price)} each` : ''}</small></span>{recv ? null : <Code size={30}>{n}</Code>}</div>
          {recv && <><div className="st-cnt"><span>Good<Stepper v={c[p]} set={(v) => setC({ ...c, [p]: Math.min(n, v) })} /></span><span>Broken<Stepper v={bad[p]} set={(v) => setBad({ ...bad, [p]: v })} /></span></div><div className="row wrap" style={{ marginLeft: -10 }}>{!c[p] && <Link onClick={() => setC({ ...c, [p]: n })}>All {n} are here</Link>}{!mark[p] && <Link onClick={() => note(p, 'date')('')}>Add best before or lot</Link>}</div>{mark[p] && <div className="st-mark"><Field label="Best before" value={mark[p].date || ''} onChange={note(p, 'date')} placeholder="March 2028" /><Field label="Lot number" value={mark[p].lot || ''} onChange={note(p, 'lot')} placeholder="H-12" /></div>}</>}{!recv && (mark[p]?.date || mark[p]?.lot) && <small className="st-marked">{[mark[p].date && `Best before ${mark[p].date}`, mark[p].lot && `lot ${mark[p].lot}`].filter(Boolean).join(', ')}</small>}</div>)}</section>
        {recv && came > 0 && (miss > 0 || broken > 0) && <Note tone="wait" action={<Btn size="sm" onClick={() => app.toast('Message with photo sent')}>Tell {s.name}</Btn>}>{[miss > 0 && `${miss} are missing`, broken > 0 && `${broken} are broken`].filter(Boolean).join(', ')}.{boss && ` That is Rs ${fmt((miss + broken) * o.items[0][2])} less to pay.`}</Note>}</div>
        {boss && <div className="stack"><Card title="Money" link={paid < sum ? <Link onClick={pay}>Pay</Link> : null}><KV rows={[['Goods', `Rs ${fmt(sum - o.freight)}`], ['Bringing it here', o.freight ? `Rs ${fmt(o.freight)}` : 'They tell you'], ['Paid', `Rs ${fmt(paid)}`], [<b key="o">Still open</b>, <b key="p">Rs {fmt(sum - paid)}</b>]]} /><div className="mt12"><Meter v={(paid / sum) * 100} /></div><p className="muted t-sm mt8">Delivery is shared over the pieces: {prod(o.items[0][0]).title.toLowerCase()} cost you Rs {fmt(o.items[0][2] + o.freight / all)} each.</p></Card></div>}</div>
    </Screen></>
  );
}

/* --------------------------------------------------------------- suppliers */
const open = (l, id) => l.filter((o) => o.sup === id).reduce((a, o) => a + poSum(o) - o.paid, 0);
export function Suppliers() {
  const app = useApp(); const stk = useShop((s) => s.stk || {}); const OPEN = (id) => open(allPos(stk), id);
  const see = (s) => app.open(<Sheet title={s.name} sub={CITY[s.city]} lead={<City c={s.city} size={34} />} foot={<Btn kind="go" full icon={Plus} to="po-new" p={{ p: s.makes[0] }}>New order</Btn>}><div className="stack"><div className="row g8"><Btn grow icon={MessageCircle} onClick={() => app.note('WhatsApp')}>WhatsApp</Btn><Btn grow icon={Phone} to="call" p={{ name: s.name }}>Call</Btn></div><KV rows={[['They promise', `${s.days} days`], ['They take', `${s.takes} days`], ['Smallest order', '20 pieces'], ['You pay', 'When it arrives'], ['Open', `Rs ${fmt(OPEN(s.id))}`]]} /><div className="card mk-plain">{s.makes.map((p) => <Row key={p} lead={<Thumb p={prod(p)} size={44} />} title={prod(p).title} trail={<Money v={prod(p).cost} size={20} />} to="stock-item" p={{ id: p }} />)}</div></div></Sheet>);
  return (
    <Screen title="Suppliers" sub="Who makes what, and how fast in truth" actions={<IconBtn icon={Plus} label="Add a supplier" onClick={() => app.open(<AddSup />)} />}>
      <section className="st-say"><p className="t-xl b8">Two River Looms takes 6 days longer than they say.</p><p className="muted">The plan already counts with the real days.</p></section>
      <div className="st-sups">{SUPS.map((s) => { const d = s.takes - s.days; return <button type="button" key={s.id} className="card" onClick={() => see(s)}><span className="row between top g12"><span className="grow"><b className="t-lg">{s.name}</b><small>{s.makes.map((p) => prod(p).title).join(', ')}</small></span><span className="st-ths">{s.makes.slice(0, 3).map((p) => <Thumb key={p} p={prod(p)} size={34} />)}</span></span>
        <span className="st-days"><i style={{ width: `${(Math.min(s.days, s.takes) / 22) * 100}%` }} />{d > 0 && <i className="x" style={{ width: `${(d / 22) * 100}%` }} />}</span><span className="row between t-sm"><span><b>{s.takes} days</b>{d > 1 ? <span className="c-stop">, {d} more than promised</span> : <span className="muted">, as promised</span>}</span>{OPEN(s.id) > 0 && <span className="muted">Rs {short(OPEN(s.id))} open</span>}</span></button>; })}</div>
    </Screen>
  );
}
function AddSup() {
  const app = useApp(); const [n, setN] = useState('');
  return <Sheet title="Add a supplier" foot={<Btn kind="go" full disabled={!n} onClick={() => { app.close(); app.toast(`${n} is on the list`); }}>{n ? 'Add' : 'Type the name'}</Btn>}><div className="stack"><Field label="Name" value={n} onChange={setN} placeholder="Mill or workshop" /><Field label="WhatsApp" mode="tel" placeholder="03xx xxxxxxx" /><Field label="City" placeholder="Faisalabad" /><Field label="How long do they take?" unit="days" mode="numeric" placeholder="14" /></div></Sheet>;
}
