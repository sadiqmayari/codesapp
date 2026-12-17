/* What lasts how long, and one product in full. */
import { useEffect, useState } from 'react';
import { ArrowLeftRight, BarChart3, Bell, Check, ClipboardCheck, ClipboardList, History, Megaphone, MoreVertical, Pencil, Plus, Printer, ShoppingCart, Truck, Users } from 'lucide-react';
import { ActionSheet, Btn, Card, Chips, Code, Columns, DataList, Empty, IconBtn, Link, Money, Note, Pic, Pick, Row, Screen, Search, Seg, Sheet, Stepper, Thumb, Tick, Timeline, Tools, fmt, short, useApp, useShop } from '../../kit/index.jsx';
import { CATS, DISAGREE, KIT, SHOPS, dayName, layers, ledger, resend, setOn, toOrder, useItem, useStock, worth } from './data.js';
import { Counts } from './floor.jsx';
import { ManyBar, StockMenu } from './many.jsx';
import { AgreeSheet, KitPage, KitRow, NoStock, ShopsCard } from './shops.jsx';

const cx = (...a) => a.filter(Boolean).join(' ');
const SPAN = 14;
const pct = (d) => `${Math.min(100, (Math.min(d, SPAN) / SPAN) * 100)}%`;

/** The line of this area: ink until the day it runs out, hatched while there is
    nothing to sell, light again once the next delivery is in. */
export function Life({ p, tall }) {
  const n = p.next; const end = n ? Math.max(p.days, n.in) + n.n / p.pace : 0;
  return (
    <span className={cx('st-life', tall && 'tall')} aria-hidden="true">
      <i className="on" style={{ width: pct(p.days) }} />
      {p.gap > 0 && <i className="gap" style={{ left: pct(p.days), width: `calc(${pct(n.in)} - ${pct(p.days)})` }} />}
      {!n && p.days < SPAN && <i className="gap" style={{ left: pct(p.days), right: 0 }} />}
      {n && n.in < SPAN && <i className="more" style={{ left: pct(Math.max(p.days, n.in)), width: `calc(${pct(end)} - ${pct(Math.max(p.days, n.in))})` }} />}
      {n && n.in < SPAN && <b style={{ left: pct(n.in) }}><Truck size={tall ? 15 : 12} strokeWidth={2.6} /></b>}
    </span>
  );
}
export const Scale = () => <span className="st-scale" aria-hidden="true">{[['Today', 0], ['Sat', 3], ['Wed', 7], ['Sun', 11]].map(([t, d]) => <i key={t} style={{ left: pct(d) }}>{t}</i>)}</span>;
const nextSay = (p) => (!p.next ? 'nothing ordered' : p.next.in === 0 ? `${p.next.n} at the door` : `${p.next.n} come ${dayName(p.next.in)}`);

/** Change the number. Says what the new number means in days. */
export function FixSheet({ p }) {
  const app = useApp(); const [v, set] = useState(p.on); const [why, setWhy] = useState('count'); const d = v - p.on;
  const save = () => { const was = p.on; setOn(app, p.id, v); app.close(); app.toast(`${p.title}: ${v} on the shelf`, { undo: () => setOn(app, p.id, was) }); };
  return (
    <Sheet title="Change the number" sub={`${p.title}, ${p.variant}, shelf ${p.shelf}`} lead={<Thumb p={p} size={46} />} foot={<Btn kind="go" full disabled={!d} onClick={save}>{d ? `${d > 0 ? 'Add' : 'Take off'} ${Math.abs(d)}, then ${v} on the shelf` : 'Change the number first'}</Btn>}>
      <div className="stack"><div className="st-fix"><span className="muted b6">On the shelf</span><Stepper v={v} set={set} /><span className="muted t-sm">{p.held} wait in orders, {v - p.held} to sell, {p.isNew ? 'nothing sold yet' : v - p.held > 0 ? `lasts until ${dayName((v - p.held) / p.pace)}` : 'nothing left'}</span></div>
        <div><span className="lbl">Why?</span><Chips value={why} onChange={setWhy} items={[{ id: 'count', label: 'I counted' }, { id: 'in', label: 'New ones came' }, { id: 'broken', label: 'Broken' }, { id: 'lost', label: 'Lost' }, { id: 'gift', label: 'Gift' }]} /></div>
        <Note>Both shops get the new number in a few seconds.</Note></div>
    </Sheet>
  );
}

/* The catalogue is for the owner and managers. Who works on the floor lands on
   Counts, who sells sees the number and can make an order. */
export function StockBoard() {
  const app = useApp(); const floor = ['dispatch', 'packer'].includes(app.role);
  useEffect(() => { if (floor) app.go('counts', {}, { replace: true }); }, [floor]);
  return floor ? <Counts /> : app.role === 'owner' ? <Catalogue /> : <NoStock id="shawl" />;
}
function Catalogue() {
  const app = useApp(); const list = useStock(); const agreed = useShop((s) => !!s.stk?.agreed); const [cat, setCat] = useState('all');
  const [sel, setSel] = useState(null); const picked = list.filter((p) => sel?.includes(p.id));
  const flip = (id) => setSel((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const missed = list.flatMap((p) => p.shops.filter((x) => x.push === 'no' && x.st !== 'off').map((x) => ({ p, shop: x.id })));
  const [f, setF] = useState('all'); const [shop, setShop] = useState('all'); const [q, setQ] = useState(''); const [find, setFind] = useState(false);
  const week = list.filter((p) => p.days < 5); const again = toOrder(list);
  const all = list.filter((p) => (shop === 'all' || p.shops.some((x) => x.id === shop)) && (cat === 'all' || p.cat === cat)).filter((p) => `${p.title} ${p.variant} ${p.sku} ${p.shelf}`.toLowerCase().includes(q.toLowerCase()));
  const rows = all.filter((p) => f === 'all' || (f === 'week' && p.days < 5) || (f === 'slow' && p.days > 14 && !p.isNew)).sort((a, b) => !!b.isNew - !!a.isNew || a.days - b.days || a.ready - b.ready);
  const open = (p) => app.go('stock-item', { id: p.id }, { push: true });
  const tools = [{ to: 'stock-alerts', label: 'Alerts', icon: Bell, n: 5, tone: 'stop' }, { to: 'reorder', label: 'Order again', icon: ShoppingCart, n: again.length }, { to: 'pos', label: 'Purchase orders', icon: ClipboardList }, { to: 'counts', label: 'Counts', icon: ClipboardCheck }, { to: 'transfers', label: 'Transfers', icon: ArrowLeftRight }, { to: 'suppliers', label: 'Suppliers', icon: Users }, { to: 'stock-history', label: 'History', icon: History }, { to: 'stock-report', label: 'What earns', icon: BarChart3 }];
  return (
    <Screen head="orders" actions={<><IconBtn icon={Plus} label="New product" to="product-new" /><IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<StockMenu n={list.length} onSelect={() => setSel([])} />)} /></>} foot={sel ? <ManyBar list={picked} done={() => setSel(null)} /> : (again.length ? <Btn kind="go" full icon={ShoppingCart} to="reorder">Order {again.length} {again.length === 1 ? 'product' : 'products'} again</Btn> : <Btn full icon={ShoppingCart} to="po-new">New order</Btn>)}>
      <Tools items={tools} />
      <section className="st-say"><p className="t-xl b8">{week.length} products run out this week.</p><p className="muted">Rs {short(worth(list))} lies on your shelves, at cost.</p></section>
      {!sel && (!agreed || missed.length > 0) && <Card pad={false}>
        {!agreed && <Row wrap title="Your shops disagree about 1 product" sub={`Amber candle: ${DISAGREE.lane} or ${DISAGREE.kids}?`} trail={<Btn size="sm" onClick={() => app.open(<AgreeSheet />)}>Fix it</Btn>} still />}
        {missed.map((x) => <Row wrap key={x.p.id + x.shop} title={`${SHOPS[x.shop]} did not take a number`} sub={`${x.p.title}: ${x.p.on}`} trail={<Btn size="sm" onClick={() => { resend(app, x.p.id, x.shop); app.toast('Sent again'); }}>Try again</Btn>} still />)}</Card>}
      {find && <Search auto placeholder="Name, code or shelf" value={q} onChange={setQ} />}
      <div className="side">{!find && <Btn size="sm" onClick={() => setFind(true)}>Search</Btn>}<Pick label="Show" value={f} onChange={setF} options={[{ id: 'all', label: 'All products' }, { id: 'week', label: 'Out this week' }, { id: 'slow', label: 'Lasts over 2 weeks' }]} /><Pick label="Shop" value={shop} onChange={setShop} options={[{ id: 'all', label: 'Both shops' }, { id: 'lane', label: 'Meher Lane' }, { id: 'kids', label: 'Meher Kids' }]} /><Pick label="Category" value={cat} onChange={setCat} options={[{ id: 'all', label: 'Every category' }, ...CATS.map((x) => ({ id: x, label: x }))]} /></div>
      {rows.length ? (app.wide ? (
        <DataList rows={rows} onOpen={sel ? (p) => flip(p.id) : open} cols={[
          ...(sel ? [{ id: 't', label: '', cell: (p) => <Tick on={sel.includes(p.id)} set={() => flip(p.id)} label={`Select ${p.title}`} /> }] : []),
          { id: 'p', label: 'Product', cell: (p) => <span className="row g12"><Thumb p={p} size={42} /><span><b>{p.title}</b><br /><span className="muted t-sm">{p.variant}, shelf {p.shelf}</span></span></span> },
          { id: 'l', label: <Scale />, cell: (p) => <span className="st-lw"><Life p={p} /></span> },
          { id: 'u', label: 'Lasts', cell: (p) => <><b className={cx('nw', p.tone && `c-${p.tone}`)}>{p.until}</b><br /><span className="muted t-sm nw">{nextSay(p)}</span></> },
          { id: 'on', label: 'On shelf', r: 1, cell: (p) => <button type="button" className="st-edit" aria-label={`Change ${p.title}, ${p.on} on the shelf`} onClick={(e) => { e.stopPropagation(); app.open(<FixSheet p={p} />); }}><span className="code" style={{ fontSize: 22 }}>{p.on}</span><Pencil size={14} /></button> },
          { id: 'h', label: 'Held', r: 1, cell: (p) => <span className="code muted" style={{ fontSize: 22 }}>{p.held}</span> },
          { id: 'r', label: 'To sell', r: 1, cell: (p) => <span className={cx('code', p.ready <= 0 && 'c-stop')} style={{ fontSize: 24 }}>{p.ready}</span> },
          { id: 'c', label: 'Price, cost', r: 1, cell: (p) => <><Money v={p.price} size={20} /><br /><span className="muted t-sm">{fmt(p.cost)}</span></> },
        ]} />
      ) : (
        <div className="card st-list"><div className="st-top"><Scale /></div>{rows.map((p) => <button type="button" key={p.id} className="st-row" aria-pressed={sel ? sel.includes(p.id) : undefined} onClick={() => (sel ? flip(p.id) : open(p))}>{sel && <span className={cx('st-tick', sel.includes(p.id) && 'on')}>{sel.includes(p.id) && <Check size={17} strokeWidth={3} />}</span>}<Thumb p={p} size={50} /><span className="grow"><span className="row between g8"><b className="cut">{p.title}</b><b className={cx('nw', p.tone && `c-${p.tone}`)}>{p.until}</b></span><Life p={p} /><span className="row between g8 t-sm muted"><span className="cut">{p.ready > 0 ? `${p.ready} to sell` : `${-p.ready} orders wait for it`}</span><span className="nw">{nextSay(p)}</span></span></span></button>)}</div>
      )) : <Empty title="Nothing here" action={<Btn onClick={() => { setF('all'); setShop('all'); setCat('all'); setQ(''); setFind(false); }}>Show all</Btn>}>No product fits what you chose.</Empty>}
      {!sel && f === 'all' && !q && cat === 'all' && shop !== 'kids' && <KitRow />}
      {!sel && f === 'all' && !q && cat === 'all' && <Row lead={<span className="av"><ClipboardCheck size={22} /></span>} title="3 new products have no number yet" sub="Count them once, then they join this list" to="count" p={{ id: 'c2' }} chev />}
    </Screen>
  );
}

/* ------------------------------------------------------------- one product */
export function StockItem({ id }) {
  const app = useApp();
  return app.role !== 'owner' ? <NoStock id={id} /> : id === KIT.id ? <KitPage /> : <ItemPage key={id} id={id} />;
}
function ItemPage({ id }) {
  const app = useApp(); const p = useItem(id); const marks = useShop((s) => s.stk?.marks?.[id]); const [view, setView] = useState('sold');
  const log = ledger(useStock()).filter((x) => x.p === p.id); const lay = layers(p); const fresh = p.isNew; const gone = p.ready <= 0 && !fresh;
  const week = [0.9, 1.1, 0.8, 1, 1.3, 1.4, 0.7].map((x, i) => ({ l: ['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed'][i], v: Math.round(p.pace * x * (gone && i > 4 ? 0 : 1)) }));
  const more = <IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title={p.title} items={[{ label: 'Print shelf labels', icon: Printer, onClick: () => app.note('Print') }, { label: 'Send to the other shop', icon: ArrowLeftRight, to: 'transfers' }, { label: 'Change price or text', icon: Pencil, to: 'product-new' }, { label: 'See its ads', icon: Megaphone, to: 'ads' }]} />)} />;
  return (
    <Screen title={p.title} sub={`${p.variant}, ${p.sku}`} actions={more} foot={<div className="row g8"><Btn grow icon={Pencil} onClick={() => app.open(<FixSheet p={p} />)}>Change number</Btn><Btn grow kind="go" icon={ShoppingCart} to="po-new" p={{ p: p.id }}>Order more</Btn></div>}>
      <div className="w2">
        <div className="stack">
          <section className={cx('card st-hero', p.tone)}><div className="row g16 top"><span className="st-pic"><Pic p={p} ratio="1/1" /></span><div className="grow"><span className="muted b6">{fresh ? 'New' : gone ? 'Sold out' : 'Lasts until'}</span><div className="st-big">{fresh ? 'For sale now' : gone ? `${-p.ready} orders wait` : dayName(p.days)}</div><span className="t-sm">{p.next ? (p.next.in === 0 ? <><b>{p.next.n} stand at the door.</b> Count them in.</> : <><b>{p.next.n} come {dayName(p.next.in)}</b>{p.gap >= 1 ? `, ${Math.round(p.gap)} days without` : ''}</>) : <b>{fresh ? 'After the first sales you see how long it lasts' : 'Nothing is ordered'}</b>}</span></div></div>
            <div className="st-lt"><Scale /><Life p={p} tall /></div>
            {p.next && <Btn size="sm" to="po" p={{ id: p.next.po }}>{p.next.in === 0 ? `Count ${p.next.n} in` : `Order ${p.next.po}`}</Btn>}</section>
          <section className="card st-sum"><div><Code size={44}>{p.on}</Code><span>on the shelf</span></div><i>−</i><div><Code size={44}>{p.held}</Code><span>for orders</span></div><i>=</i><div className={gone ? 'c-stop' : ''}><Code size={44}>{p.ready}</Code><span>to sell</span></div></section>
          <Card title="Where it lies" pad={false}><Row lead={<Code size={34} w={52}>{p.shelf}</Code>} title="Main store" sub={p.on ? (fresh ? 'Counted today' : 'Counted yesterday') : 'The shelf is empty'} trail={<Code size={26}>{Math.max(0, p.on - (p.id === 'kurta' ? 6 : 0))}</Code>} still /><Row lead={<Code size={34} w={52}>G2</Code>} title="Gulshan shop" sub={p.id === 'kurta' ? 'On the road, arrives today' : 'None there'} trail={<Code size={26}>{p.id === 'kurta' ? 6 : 0}</Code>} to="transfers" chev />{marks && <Row title={marks.date ? `Best before ${marks.date}` : `Lot ${marks.lot}`} sub={`${marks.n} of the last delivery${marks.date && marks.lot ? `, lot ${marks.lot}` : ''}`} still />}</Card>
        </div>
        <div className="stack">
          {!fresh && <Card title={`${p.pace.toFixed(0)} a day`} sub={`${p.sold} sold since 1 December`}><Columns data={week} h={104} hi={gone ? 4 : 5} ticks={1} fmt={(v) => `${v} pieces`} /></Card>}
          <Card title="Price and cost"><div className="st-price"><span><small>Sells for</small><Money v={p.price} size={30} /></span><span><small>Costs you</small>{p.cost ? <Money v={p.cost} size={30} /> : <b>Not set</b>}</span><span><small>You keep</small>{p.cost ? <Code size={30}>{Math.round((1 - p.cost / p.price) * 100)}%</Code> : <b>Add the cost</b>}</span></div>
            {!!lay.length && !!p.cost && <ul className="st-lay">{lay.map((x, i) => <li key={i}><i style={{ flex: x.n }} /><span><b>{x.n}</b> from {x.at} at Rs {fmt(x.c)}{i === 0 && lay.length > 1 ? ', sold first' : ''}</span></li>)}</ul>}</Card>
          <ShopsCard p={p} />
          <Card title="What happened" link={<Link to="stock-history" p={{ p: p.id }}>All</Link>}><Seg value={view} onChange={setView} items={[{ id: 'sold', label: 'All' }, { id: 'in', label: 'Only in' }]} /><div className="mt12"><Timeline items={log.filter((x) => view === 'sold' || x.d > 0).map((x) => ({ t: `${x.d > 0 ? '+' : '−'}${Math.abs(x.d)}  ${x.t}`, s: `${x.day}, ${x.at}, ${x.who}` })).concat(fresh ? { t: `First count, ${p.on} pieces`, s: `Today, just now, ${app.me.who}` } : { t: 'First count, 180 pieces', s: 'Sun 1 Nov, Adeel' })} /></div></Card>
        </div>
      </div>
    </Screen>
  );
}

/* ------------------------------------------------------------------ alerts */
export function StockAlerts() {
  const app = useApp(); const list = useStock(); const [off, setOff] = useState({});
  const g = (id) => list.find((p) => p.id === id);
  const A = [
    { id: 'mug', tone: 'stop', t: '120 mugs stand at the door', s: '5 left to sell, they go today. Count the new ones in and it goes on.', b: 'Count them in', to: 'po', p: { id: '1042' } },
    { id: 'tote', tone: 'stop', t: 'Canvas tote is sold out', s: '3 orders wait. 80 come on Friday.', b: 'Tell 3 customers', act: () => app.toast('3 customers know it comes on Friday') },
    { id: 'kurta', tone: 'wait', t: 'Kurta runs out 3 days too early', s: 'It lasts until Saturday. Two River Looms is late, new ones come on Tuesday.', b: 'Ask Two River Looms', act: () => app.toast('Asked on WhatsApp') },
    { id: 'ad', of: 'kurta', tone: 'wait', t: 'An ad shows something that runs out', s: '“Kurta try-on” costs Rs 4,000 a day on TikTok. 15 are left, the next 60 come on Tuesday.', b: 'Pause it until Tuesday', act: () => app.toast('The ad pauses until Tuesday') },
    { id: 'soap', tone: '', t: 'Rose soap gets old', s: '60 of 230 are best before 10 February. You sell 6 a day.', b: 'Put it in an offer', to: 'broadcast-new' },
  ];
  const left = A.filter((x) => !off[x.id]);
  const done = (x, how) => { setOff({ ...off, [x.id]: 1 }); app.toast(how, { undo: () => setOff({ ...off, [x.id]: 0 }) }); };
  return (
    <Screen title="Stock alerts" sub="Worst first">
      {left.length ? <div className="st-al">{left.map((x) => <article key={x.id} className={cx('card', x.tone)}><div className="row g12 top"><Thumb p={g(x.of || x.id)} size={56} /><div className="grow"><h2>{x.t}</h2><p className="muted">{x.s}</p></div></div><Life p={g(x.of || x.id)} /><div className="row g8"><Btn kind={x.tone === 'stop' ? 'ink' : 'line'} grow to={x.to} p={x.p} onClick={x.act ? () => { setOff({ ...off, [x.id]: 1 }); x.act(); } : undefined}>{x.b}</Btn><Btn kind="quiet" onClick={() => done(x, 'You see it again tomorrow')}>Later</Btn></div></article>)}</div> : <Empty icon={Bell} title="Nothing to do" action={<Btn to="stock">See all products</Btn>}>We tell you when something runs out, gets old or is advertised without stock.</Empty>}
    </Screen>
  );
}

/* ----------------------------------------------------------------- history */
const KINDS = [['all', 'Everything'], ['sold', 'Sold'], ['in', 'Arrived'], ['back', 'Came back'], ['lost', 'Broken or given'], ['count', 'Counted'], ['move', 'Moved']];
export function StockHistory({ p: pre }) {
  const app = useApp(); const stock = useStock(); const [k, setK] = useState('all'); const [p, setP] = useState(pre || 'all'); const [who, setWho] = useState('all');
  const rows = ledger(stock).filter((x) => (k === 'all' || x.k === k) && (p === 'all' || x.p === p) && (who === 'all' || x.who === who)); const days = [...new Set(rows.map((x) => x.day))]; const g = (id) => stock.find((x) => x.id === id);
  return (
    <Screen title="Stock history" sub="Like a bank account, in pieces">
      <div className="side"><Pick label="Product" value={p} onChange={setP} options={[{ id: 'all', label: 'All products' }, ...stock.map((x) => ({ id: x.id, label: x.title }))]} /><Pick label="Why" value={k} onChange={setK} options={KINDS.map(([id, label]) => ({ id, label }))} /><Pick label="Who" value={who} onChange={setWho} options={['all', 'Usman', 'Tariq', 'Shazia', 'Adeel', 'Zoya'].map((x) => ({ id: x, label: x === 'all' ? 'Everybody' : x }))} /></div>
      {days.map((d) => <Card key={d} title={d} pad={false}>{rows.filter((x) => x.day === d).map((x) => <button type="button" key={x.id} className="st-lg" onClick={() => app.go('stock-item', { id: x.p }, { push: true })}><Thumb p={g(x.p)} size={40} /><span className="grow"><b>{x.t}</b><small>{g(x.p).title}, {x.who}, {x.at}</small></span><span className="r"><span className={cx('code', x.d > 0 && 'c-go')}>{x.d > 0 ? '+' : '−'}{Math.abs(x.d)}</span><small>{x.left} left</small></span></button>)}</Card>)}
      {!rows.length && <Empty title="Nothing like that" action={<Btn onClick={() => { setK('all'); setP('all'); setWho('all'); }}>Show everything</Btn>}>Try another product or reason.</Empty>}
    </Screen>
  );
}

/* ------------------------------------------------------------- what earns */
export function StockReport() {
  const app = useApp(); const list = useStock().filter((p) => !p.isNew);
  const l = list.map((p) => ({ ...p, earn: p.sold * (p.price - p.cost), lie: p.on * p.cost })).sort((a, b) => b.earn - a.earn);
  const sum = l.reduce((a, p) => a + p.earn, 0); const sleep = l.filter((p) => p.days > 14); const top = l.slice(0, 4); const topE = top.reduce((a, p) => a + p.earn, 0);
  const slow = l.filter((p) => !top.includes(p) && p.days > 14); const weak = l.filter((p) => !top.includes(p) && !slow.includes(p) && p.earn < sum * 0.06); const steady = l.filter((p) => !top.includes(p) && !slow.includes(p) && !weak.includes(p));
  const G = [['Stars', 'Never let these run out', top], ['Steady', 'They pay their place', steady], ['Small', 'They earn little. Raise the price or bundle them', weak], ['Asleep', 'They lie longer than two weeks', slow]].filter((x) => x[2].length);
  return (
    <Screen title="What earns the money" sub="1 to 16 December, both shops">
      <section className="st-say"><p className="t-xl b8">{top.length} of {l.length} products bring {Math.round((topE / sum) * 100)} of every 100 rupees you earn.</p><p className="muted">Rs {short(sleep.reduce((a, p) => a + p.lie, 0))} sleeps in {sleep.map((p) => p.title.toLowerCase()).join(' and ')}.</p></section>
      <div className="st-tree" aria-hidden="true">{l.map((p) => <i key={p.id} style={{ flex: p.earn }} className={top.includes(p) ? 'a' : slow.includes(p) ? 'd' : weak.includes(p) ? 'c' : 'b'} />)}</div>
      <div className="w2">{G.map(([t, s, x]) => <Card key={t} title={t} sub={s} pad={false}>{x.map((p) => <Row key={p.id} lead={<Thumb p={p} size={46} />} title={p.title} sub={t === 'Asleep' ? `Rs ${fmt(p.lie)} lies there, lasts ${Math.round(p.days)} days` : `${p.sold} sold, you keep ${Math.round((1 - p.cost / p.price) * 100)}%`} trail={<span className="r"><Money v={p.earn} size={22} /></span>} to="stock-item" p={{ id: p.id }} />)}{t === 'Asleep' && <div className="p16"><Btn full size="sm" to="broadcast-new">Offer it to people who bought once</Btn></div>}</Card>)}</div>
      <p className="muted t-sm c">Money earned is price minus cost. Delivery, ads and returns are in <Link to="pnl">Profit</Link>.</p>
    </Screen>
  );
}
