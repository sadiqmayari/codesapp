/* On the floor: counting, moving between places, and making a new product. */
import { useState } from 'react';
import { ArrowLeftRight, Camera, Check, ClipboardCheck, ClipboardList, Keyboard, Plus, Star, Warehouse, X } from 'lucide-react';
import { Btn, Card, Chips, Choose, Code, Field, IconBtn, Note, Options, Pic, Row, Screen, Search, Sheet, Stepper, Tag, Thumb, Tick, Toggle, Tools, Viewfinder, fmt, useApp, useStamp } from '../../kit/index.jsx';
import { PRODUCTS, prod } from '../../data/shop.js';
import { COUNTS, addNew, setOn, useStock } from './data.js';

const cx = (...a) => a.filter(Boolean).join(' ');

/* ------------------------------------------------------------------ counts */
export function Counts() {
  const app = useApp(); const boss = ['owner', 'dispatch'].includes(app.role);
  const start = () => app.open(<StartSheet />); const run = COUNTS.filter((c) => c.st !== 'done'); const done = COUNTS.filter((c) => c.st === 'done');
  const floor = app.role !== 'owner';
  return (
    <Screen head={floor ? 'orders' : undefined} title="Counts" sub="Is it really on the shelf?" foot={<Btn kind="go" full icon={ClipboardCheck} onClick={start}>Start a count</Btn>}>
      {floor && <Tools items={[{ to: 'transfers', label: 'Between places', icon: ArrowLeftRight }, { to: 'pos', label: 'Purchase orders', icon: ClipboardList }]} />}
      <div className="w2"><div className="stack">{run.map((c) => <section key={c.id} className="card st-run"><div className="row g16">{c.shelf ? <Code size={64}>{c.shelf}</Code> : <span className="av l"><Star size={26} /></span>}<div className="grow"><h2>{c.t}</h2><p className="muted">{c.by}, {c.at.toLowerCase()}</p></div></div>{c.st === 'run' && <div className="st-dots" aria-label={`${c.done} of ${c.of} counted`}>{Array.from({ length: c.of }, (_, i) => <i key={i} className={i < c.done ? 'on' : ''} />)}<span>{c.done} of {c.of} products</span></div>}<Btn full kind={c.st === 'run' ? 'ink' : 'line'} to="count" p={{ id: c.id }}>{c.st === 'run' ? 'Go on' : 'Count them now'}</Btn></section>)}</div>
        <Card title="Finished" pad={false}>{done.map((c) => <Row key={c.id} title={c.t} sub={`${c.at}, ${c.by}`} trail={<span className="r"><b className={c.miss < 0 ? 'c-stop' : 'c-go'}>{c.miss < 0 ? `${-c.miss} missing` : `${c.miss} too many`}</b>{boss && <span className="muted t-sm" style={{ display: 'block' }}>Rs {fmt(c.rs)}</span>}</span>} onClick={() => app.open(<DoneSheet c={c} />)} />)}</Card></div>
      {boss && <Note>Since 1 November 14 pieces went missing, Rs 9,800. Most of them were mugs and cushions.</Note>}
    </Screen>
  );
}
const DoneSheet = ({ c }) => <Sheet title={c.t} sub={`${c.at}, ${c.by}`} flush>{[['cushion', 42, 40], ['mug', 17, 14], ['shawl', 70, 70]].map(([p, a, b]) => <Row key={p} lead={<Thumb p={prod(p)} size={46} />} title={prod(p).title} sub={`Written ${a}, counted ${b}`} trail={a === b ? <span className="c-go b7">Right</span> : <b className="c-stop">−{a - b}</b>} still />)}</Sheet>;
function StartSheet() {
  const app = useApp(); const [v, set] = useState('top'); const [sh, setSh] = useState('A'); const [blind, setBlind] = useState(true);
  return (
    <Sheet title="What do you count?" foot={<Btn kind="go" full onClick={() => { app.close(); app.go('count', { id: 'c1', fresh: true }, { push: true }); }}>{v === 'top' ? 'Count 5 products' : v === 'all' ? `Count all ${PRODUCTS.length} products` : `Count shelf ${sh}`}</Btn>}>
      <div className="stack"><Options value={v} onChange={set} options={[{ id: 'top', label: 'The 5 that matter most', sub: 'They bring more than half of your money. 10 minutes' }, { id: 'shelf', label: 'One shelf', sub: 'Good while you pack' }, { id: 'all', label: 'The whole shop', sub: 'Once a month is enough. About 40 minutes' }]} />{v === 'shelf' && <Chips value={sh} onChange={setSh} items={['A', 'B', 'C', 'D', 'E'].map((x) => ({ id: x, label: x }))} />}
        <div className="card mk-plain"><Toggle title="Do not show the written number" sub="People count better when they do not know it" on={blind} set={setBlind} /></div></div>
    </Sheet>
  );
}

/** Counting with one hand: camera on top, the last thing scanned big under it. */
export function Count({ id = 'c1', fresh }) {
  const app = useApp(); const stock = useStock(); const [stamp, hit] = useStamp(); const first = id === 'c2';
  const ids = first ? ['tray', 'apron', 'bell'] : ['cushion', 'mug', 'soap', 'candle'];
  const N = { tray: { id: 'tray', title: 'Walnut tray', variant: 'New', art: 'box', c: ['#8A5A38', '#D9BF9C'], shelf: 'D2', cost: 900 }, apron: { id: 'apron', title: 'Linen apron', variant: 'New', art: 'kurta', c: ['#5F7A61', '#3F5642'], shelf: 'B3', cost: 640 }, bell: { id: 'bell', title: 'Brass bell', variant: 'New', art: 'lamp', c: ['#B8872F', '#EBD9B0'], shelf: 'D3', cost: 380 } };
  const g = (x) => N[x] || stock.find((p) => p.id === x);
  const [c, setC] = useState(() => (first || fresh ? {} : { cushion: 140, mug: 9, soap: 228 })); const [now, setNow] = useState(first ? 'tray' : fresh ? 'cushion' : 'soap'); const [flash, setFlash] = useState('idle'); const [end, setEnd] = useState(false);
  const p = g(now); const n = ids.filter((x) => c[x] != null).length; const put = (v) => setC({ ...c, [now]: v });
  const scan = () => { put((c[now] || 0) + 1); setFlash('good'); };
  const diff = ids.filter((x) => !N[x] && c[x] != null && c[x] !== g(x).on);
  if (end) {
    const rs = diff.reduce((a, x) => a + (c[x] - g(x).on) * g(x).cost, 0); const mayApply = ['owner', 'dispatch'].includes(app.role);
    return (
      <>{stamp}<Screen title={first ? 'First count' : 'Shelf C'} sub={`${n} products counted`} back={() => setEnd(false)} foot={<Btn kind="go" full onClick={() => hit(mayApply ? 'Counted' : 'Sent', () => { if (mayApply) diff.forEach((x) => setOn(app, x, c[x])); app.back(); app.toast(mayApply ? 'The new numbers are in both shops' : 'Adeel looks at it'); })}>{mayApply ? (diff.length ? `Use these ${diff.length} numbers` : 'Finish') : 'Send to Adeel'}</Btn>}>
        <section className="st-say"><p className="t-xl b8">{diff.length ? `${diff.length} ${diff.length === 1 ? 'product is' : 'products are'} not what is written.` : 'Everything is as written.'}</p>{!!diff.length && mayApply && <p className="muted">{rs < 0 ? 'Missing' : 'Too much'}: Rs {fmt(rs)}</p>}</section>
        <Card pad={false}>{diff.map((x) => { const d = c[x] - g(x).on; return <Row key={x} lead={<Thumb p={g(x)} size={50} />} title={g(x).title} sub={`Written ${g(x).on}, you counted ${c[x]}`} trail={<span className="row g8"><b className={d < 0 ? 'c-stop' : 'c-go'}>{d > 0 ? '+' : '−'}{Math.abs(d)}</b><Btn size="sm" onClick={() => { setNow(x); setC({ ...c, [x]: 0 }); setEnd(false); }}>Again</Btn></span>} still />; })}{ids.filter((x) => c[x] != null && !diff.includes(x)).map((x) => <Row key={x} lead={<Thumb p={g(x)} size={50} />} title={g(x).title} sub={`${c[x]} pieces`} trail={<Check size={22} className="c-go" />} still />)}</Card>
      </Screen></>
    );
  }
  return (
    <Screen title={first ? 'First count' : fresh ? 'Count' : 'Shelf C'} sub={`${n} of ${ids.length} products`} actions={<IconBtn icon={Keyboard} label="Type a code" onClick={() => app.open(<TypeSheet ids={ids} g={g} onPick={(x) => { setNow(x); app.close(); }} />)} />} foot={<Btn kind={n === ids.length ? 'go' : 'line'} full onClick={() => setEnd(true)} disabled={!n}>{n === ids.length ? 'See what is different' : n ? `Stop here, ${ids.length - n} not counted` : 'Scan the first piece'}</Btn>}>
      <div className="w2"><div className="stack"><Viewfinder h={app.wide ? 300 : 168} state={flash} onScan={scan} label={flash === 'good' ? `${p.title}, ${c[now]}` : 'Every scan adds one'} />
        <section className="card st-now"><div className="row g12"><Thumb p={p} size={64} /><div className="grow"><h2>{p.title}</h2><span className="muted">{p.variant}, {p.shelf}</span></div><Code size={40}>{p.shelf}</Code></div><Stepper v={c[now] || 0} set={put} /><div className="row g8">{[5, 10, 20].map((x) => <Btn key={x} grow size="sm" onClick={() => put((c[now] || 0) + x)}>+{x}</Btn>)}</div>{first && <Field label="What did one cost you?" unit="Rs" value={String(p.cost)} mode="numeric" />}</section></div>
        <Card title="On this shelf" pad={false}>{ids.map((x) => <Row key={x} on={x === now} lead={<Thumb p={g(x)} size={46} />} title={g(x).title} sub={g(x).shelf} trail={c[x] != null ? <Code size={26}>{c[x]}</Code> : <span className="muted t-sm">not yet</span>} onClick={() => { setNow(x); setFlash('idle'); }} />)}</Card></div>
    </Screen>
  );
}
function TypeSheet({ ids, g, onPick }) {
  const [q, setQ] = useState('');
  return <Sheet title="Which one?" sub="When a label does not scan"><div className="stack"><Search auto placeholder="Name or code" value={q} onChange={setQ} /><div className="card mk-plain">{ids.map(g).filter((p) => p.title.toLowerCase().includes(q.toLowerCase())).map((p) => <Row key={p.id} lead={<Thumb p={p} size={46} />} title={p.title} sub={p.shelf} onClick={() => onPick(p.id)} />)}</div></div></Sheet>;
}

/* --------------------------------------------------------------- transfers */
const MOVES = [{ id: '88', st: 1, items: [['kurta', 6]], at: 'Left yesterday 16:05', by: 'Adeel' }, { id: '87', st: 2, items: [['cushion', 12], ['soap', 10]], at: 'Arrived Sat 12 Dec', by: 'Shazia' }, { id: '85', st: 2, items: [['mug', 10]], at: 'Arrived Fri 4 Dec', by: 'Tariq' }];
export function Transfers() {
  const app = useApp(); const [l, set] = useState(MOVES); const bump = (x) => { set(l.map((y) => (y.id === x.id ? { ...y, st: x.st + 1, at: x.st ? 'Arrived just now' : 'Left just now' } : y))); app.toast(x.st ? 'It counts in the Gulshan shop now' : 'On the road'); };
  return (
    <Screen title="Between your places" sub="Main store and Gulshan shop" foot={<Btn kind="go" full icon={ArrowLeftRight} onClick={() => app.open(<MoveSheet onAdd={(items) => { set([{ id: '89', st: 0, items, at: 'Packed just now', by: app.me.who }, ...l]); app.close(); }} />)}>Send something over</Btn>}>
      <div className="st-mv">{l.map((x) => <section key={x.id} className="card"><div className="st-two"><span className={x.st === 0 ? 'now' : ''}><Warehouse size={22} />Main store</span><i className={cx(x.st === 1 && 'move', x.st === 2 && 'done')}>{x.st === 1 && <b />}</i><span className={x.st === 2 ? 'now' : ''}><Warehouse size={22} />Gulshan shop</span></div>
        {x.items.map(([p, n]) => <div key={p} className="row g12"><Thumb p={prod(p)} size={44} /><b className="grow">{prod(p).title}</b><Code size={28}>{n}</Code></div>)}
        <div className="row between"><span className="muted t-sm">{x.at}, {x.by}</span>{x.st < 2 ? <Btn size="sm" kind={x.st ? 'ink' : 'line'} onClick={() => bump(x)}>{x.st ? 'It is here' : 'It left'}</Btn> : <Tag tone="go">Arrived</Tag>}</div></section>)}</div>
    </Screen>
  );
}
function MoveSheet({ onAdd }) {
  const stock = useStock().filter((p) => p.ready > 5); const [c, setC] = useState({}); const l = Object.entries(c).filter(([, n]) => n); const sum = l.reduce((a, [, n]) => a + n, 0);
  return <Sheet title="Send to the Gulshan shop" sub="From the main store" flush foot={<Btn kind="go" full disabled={!sum} onClick={() => onAdd(l)}>{sum ? `Pack ${sum} ${sum === 1 ? 'piece' : 'pieces'}` : 'Pick what goes over'}</Btn>}>{stock.map((p) => <Row key={p.id} lead={<Thumb p={p} size={46} />} title={p.title} sub={`${p.ready} to sell, ${p.shelf}`} trail={<Stepper v={c[p.id] || 0} max={p.ready} set={(n) => setC({ ...c, [p.id]: n })} />} still />)}</Sheet>;
}

/* ------------------------------------------------------------- new product */
const SIZES = ['S', 'M', 'L', 'XL']; const COLS = ['Rust', 'Sand', 'Indigo'];
const AI_TEXT = 'Thick khaddar, woven by hand and washed once so it stays soft. One size that fits over a kurta. It keeps its colour in the wash.';
export function ProductNew() {
  const app = useApp(); const [stamp, hit] = useStamp(); const [pic, setPic] = useState(null); const [f, setF] = useState({ t: '', price: '', cost: '', text: '' }); const [sz, setSz] = useState([]); const [co, setCo] = useState([]); const [q, setQ] = useState({}); const [shops, setShops] = useState({ lane: true, kids: false });
  const p = { art: 'kurta', c: ['#B5573A', '#8A3F28'], title: f.t }; const set = (k) => (v) => setF({ ...f, [k]: v }); const flip = (l, s, x) => s(l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);
  const vars = (sz.length ? sz : ['']).flatMap((a) => (co.length ? co : ['']).map((b) => [b, a].filter(Boolean).join(', ') || 'One size')); const pcs = vars.reduce((a, v) => a + (q[v] || 0), 0); const price = +f.price || 0; const cost = +f.cost || 0; const n = +shops.lane + +shops.kids;
  const miss = !pic ? 'Add a photo' : !f.t ? 'Give it a name' : !price ? 'Say what it costs' : !n ? 'Pick a shop' : '';
  const photo = pic ? <button type="button" className="st-ph" onClick={() => setPic(null)} aria-label="Take the photo out"><Pic p={p} ratio="4/3" /><X size={18} /></button> : <button type="button" className="drop st-cam" onClick={() => { setPic(1); setF({ ...f, t: f.t || 'Khaddar kurta' }); }}><Camera size={34} strokeWidth={1.7} /><b>Take a photo</b><span className="t-sm muted">The AI proposes a name and a text from it</span></button>;
  return (
    <>{stamp}<Screen title="New product" sub={f.t || 'Start with a photo'} foot={<Btn kind="go" full disabled={!!miss} onClick={() => hit('For sale', () => { const id = addNew(app, { title: f.t, variant: vars.length > 1 ? `${vars.length} kinds` : vars[0], price, cost, art: 'kurta', c: p.c, sku: `${shops.lane ? 'ML' : 'MK'}-NEW-${vars.length}`, on: pcs, shop: shops.lane ? 'lane' : 'kids', both: n === 2 }); app.go('stock-item', { id }, { replace: true }); app.toast(`${f.t} is in ${n === 2 ? 'both shops' : shops.lane ? 'Meher Lane' : 'Meher Kids'}`); })}>{miss || (n === 2 ? 'Put it in both shops' : `Put it in ${shops.lane ? 'Meher Lane' : 'Meher Kids'}`)}</Btn>}>
      <div className="w2"><div className="stack">{photo}
        <section className="card p16 stack"><Field label="Name" value={f.t} onChange={set('t')} placeholder="Khaddar kurta" /><div className="grid2"><Field label="Price" unit="Rs" mode="numeric" value={f.price} onChange={set('price')} placeholder="3,400" /><Field label="Costs you" unit="Rs" mode="numeric" value={f.cost} onChange={set('cost')} placeholder="1,300" /></div>{price > 0 && cost > 0 && <p className="t-sm"><b>You keep Rs {fmt(price - cost)}</b> of each, {Math.round((1 - cost / price) * 100)} of 100.</p>}
          <Field label="Text" area={3} value={f.text} onChange={set('text')} placeholder="What is it made of? How does it feel?" />{!f.text && pic && <button type="button" className="sug" style={{ margin: 0 }} onClick={() => set('text')(AI_TEXT)}><Tag ai>AI text</Tag><p>{AI_TEXT}</p><b>Use it</b></button>}</section></div>
        <div className="stack"><section className="card p16 stack"><div><span className="lbl">Sizes</span><div className="row wrap g8">{SIZES.map((x) => <button type="button" key={x} className={cx('st-chip', sz.includes(x) && 'on')} aria-pressed={sz.includes(x)} onClick={() => flip(sz, setSz, x)}>{x}</button>)}</div></div><div><span className="lbl">Colours</span><div className="row wrap g8">{COLS.map((x) => <button type="button" key={x} className={cx('st-chip', co.includes(x) && 'on')} aria-pressed={co.includes(x)} onClick={() => flip(co, setCo, x)}>{x}</button>)}</div></div>
          <div><span className="lbl">How many are there?{pcs ? ` ${pcs} together` : ''}</span><div className="st-vars">{vars.map((v) => <div key={v} className="row between"><b>{v}</b><Stepper v={q[v] || 0} set={(x) => setQ({ ...q, [v]: x })} /></div>)}</div></div></section>
          <section className="card"><Toggle title="Meher Lane" sub="Shopify" on={shops.lane} set={(v) => setShops({ ...shops, lane: v })} /><Toggle title="Meher Kids" sub="WooCommerce" on={shops.kids} set={(v) => setShops({ ...shops, kids: v })} /></section>
          {pic && <div><span className="lbl">This is what customers see</span><article className="card st-shop"><Pic p={p} ratio="1/1" round={0} /><div><b>{f.t || 'Name'}</b><span>{price ? `Rs ${fmt(price)}` : 'Price'}</span>{!!sz.length && <span className="row g4">{sz.map((x) => <i key={x}>{x}</i>)}</span>}</div></article></div>}</div></div>
    </Screen></>
  );
}
