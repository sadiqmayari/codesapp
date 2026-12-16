/* Reports: sales, couriers by city, orders that came from ads. */
import { useState } from 'react';
import { ArrowRight, Check, ChevronDown, Download, Megaphone, MessageSquareText, MoreVertical, Truck } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Card, Channel, City, Courier, Delta, IconBtn, Lines, Money, Note, Period, Pick, Ranked, Row, Screen, Seg, Sheet, Thumb, Walk, fmt, short, useApp, useShop } from '../../kit/index.jsx';
import { CITY, COURIERS, F, PEOPLE, PRODUCTS, RATES, SHOPS, bestFor, itemsText, prod } from '../../data/shop.js';
import { ADS, SALES } from '../../data/facts.js';
import { COST, USED, WAS } from './data.js';

const cx = (...a) => a.filter(Boolean).join(' ');

/* ----------------------------------------------------------------- sales */
const CUTS = {
  month: { label: '1 to 16 December', net: SALES.net, was: 'the same days of November', d: 12, gross: SALES.gross, parts: [SALES.disc, SALES.cancel, SALES.back], orders: SALES.orders, st: [SALES.orders, SALES.shipped, SALES.delivered, SALES.returned], k: 1 },
  last: { label: 'November', net: 10362000, was: 'October', d: 8, gross: 14126000, parts: [-1206000, -644000, -1914000], orders: 3191, st: [3191, 2986, 2555, 431], k: 10362000 / SALES.net },
  today: { label: 'today', net: F.today.net, was: 'last Wednesday', d: F.today.delta, gross: F.today.gross, parts: [-41300, -32420, 0], orders: F.today.orders, st: [F.today.orders, 0, 0, 0], k: F.today.net / SALES.net },
};
const TABS = [{ id: 'city', label: 'Cities' }, { id: 'prod', label: 'Products' }, { id: 'who', label: 'Sold by' }];
export function SalesReport() {
  const app = useApp();
  const [p, setP] = useState('month'); const [tab, setTab] = useState('city'); const [shop, setShop] = useState('all'); const [by, setBy] = useState('order'); const [all, setAll] = useState(false);
  const c = CUTS[p]; const k = c.k * (shop === 'lane' ? 5102 / 6214 : shop === 'kids' ? 1112 / 6214 : 1); const part = shop === 'all' ? 1 : k / c.k;
  const r = (v) => (part === 1 && p === 'month' ? v : Math.round((v * k) / 100) * 100);
  const net = part === 1 ? c.net : Math.round((c.net * part) / 100) * 100;
  const rows = {
    city: SALES.cities.map(([id, v, n, back]) => ({ label: CITY[id], v: r(v), sub: `${fmt(n * k)} orders, ${back} of 100 came back`, lead: <City c={id} size={24} /> })),
    prod: PRODUCTS.filter((x) => shop === 'all' || x.shop === shop).map((x) => ({ id: x.id, label: x.title, v: r(x.price * x.sold) / (shop === 'all' ? 1 : part), sub: `${fmt(x.sold * c.k)} pieces`, lead: <Thumb p={x} size={34} /> })).sort((a, b) => b.v - a.v),
    who: [{ label: 'Website', v: r(SALES.from[0].v), sub: 'Customers ordered alone' }, ...PEOPLE.filter((x) => x.net).map((x) => ({ id: x.id, label: x.name, v: r(x.net), sub: `${fmt(x.orders * k)} orders, ${x.ret} of 100 came back`, lead: <Avatar name={x.name} size="s" /> })), { label: 'AI assistant', v: r(SALES.from[2].v), sub: 'Took the order in the chat' }].sort((a, b) => b.v - a.v),
  }[tab];
  const list = all ? rows : rows.slice(0, 5);
  const note = { city: <>Peshawar and Quetta send back every fourth parcel. <button type="button" className="inl" onClick={() => app.go('courier-report', {}, { push: true })}>See which courier does better there</button></>, prod: <>Shawls lead. The tote is sold out and loses about Rs 7,400 a day. <button type="button" className="inl" onClick={() => app.go('reorder', {}, { push: true })}>Order it again</button></>, who: <>Four agents bring in 44 of every 100 rupees.</> }[tab];
  const more = <IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title="Sales report" items={[{ label: 'Save as Excel', icon: Download, onClick: () => app.note('Excel file') }]} />)} />;
  const stops = [['Placed', c.st[0]], ['Left the house', c.st[1]], ['Delivered', c.st[2]]];
  return (
    <Screen head="money" actions={more}>
      <div className="side pf-bar"><Period value={p} onChange={setP} only={['today', 'month', 'last']} /><Pick label="Shop" value={shop} options={SHOPS} onChange={setShop} />
        <Pick label="Count by" value={by} options={[{ id: 'order', label: 'By order day', sub: 'The day the customer ordered' }, { id: 'ship', label: 'By the day it left', sub: 'Same as profit and loss' }]} onChange={(v) => { setBy(v); if (v === 'ship') app.toast('Now it matches your profit and loss'); }} /></div>
      <div className="w21">
        <div className="stack">
          <section className="card hero-c">
            <div className="row between"><span className="b6 muted">Net sales, {c.label}</span><Delta v={by === 'ship' ? c.d - 2 : c.d} /></div>
            <div className="hero"><small>Rs</small>{fmt(by === 'ship' ? net - 96000 * part : net)}</div>
            <p style={{ margin: '8px 0 12px', fontSize: 16.5 }}>{p === 'today' ? 'Until 12:40. Wednesdays bring most orders after 6 pm.' : p === 'last' ? 'Your best month so far. The winter week from the 9th to the 15th did it.' : <>{c.d}% more than {c.was}. If it goes on like this, December ends at <b>Rs 12.0m</b>. Your goal is 11.5m.</>}</p>
            {p !== 'today' && <Lines h={app.wide ? 190 : 138} area fmt={(v) => `Rs ${short(v)}`} labels={SALES.days.map((_, i) => `${i + 1} ${p === 'last' ? 'Nov' : 'Dec'}`)} series={p === 'last' ? [{ name: 'November', c: 'var(--c1)', pts: WAS.map((v) => v * part) }] : [{ name: 'December', c: 'var(--c1)', pts: SALES.days.map((v) => v * part) }, { name: 'November', c: 'var(--c-quiet)', pts: WAS.map((v) => v * part) }]} />}
          </section>
          <section className="card">
            <div className="card-h pf-tabh"><Seg items={TABS} value={tab} onChange={(v) => { setTab(v); setAll(false); }} /></div>
            <div className="card-b"><p style={{ margin: '0 0 12px', fontSize: 15.5 }}>{note}</p><div className={cx(app.wide && 'pf-2c')}><Ranked rows={list} fmt={(v) => fmt(v)} onPick={tab === 'city' ? undefined : (x) => (x.id ? app.go(tab === 'prod' ? 'stock-item' : 'person-profile', { id: x.id }, { push: true }) : app.toast(x.label === 'Website' ? 'These customers ordered in your shop' : 'See Settings, AI results'))} /></div>
              {rows.length > 5 && <div className="mt12"><Btn size="sm" full icon={ChevronDown} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</Btn></div>}</div>
          </section>
        </div>
        <div className="stack">
          <Card title={`${fmt(c.orders * part)} orders`} sub={p === 'today' ? 'All placed today' : 'How far they came'}>
            <div className="pf-road" role="img" aria-label={stops.map(([a, b]) => `${a} ${b}`).join(', ')}>{stops.map(([a, n]) => <div key={a} style={{ '--w': `${Math.max(2, (n / c.st[0]) * 100)}%` }}><span><b className="code">{fmt(n * part)}</b>{a}</span><i /></div>)}</div>
            {c.st[3] > 0 && <button type="button" className="pf-back" onClick={() => app.go('returns', {}, { push: true })}><span><b className="code">{fmt(c.st[3] * part)}</b> came back</span><span className="muted">{Math.round((c.st[3] / c.st[1]) * 100)} of 100 that left</span></button>}
          </Card>
          <Card title="From sold to net"><Walk rows={[{ label: 'Sold, before discounts', total: c.gross * part }, { label: 'Discounts', v: c.parts[0] * part }, { label: 'Cancelled', v: c.parts[1] * part }, ...(c.parts[2] ? [{ label: 'Came back', v: c.parts[2] * part }] : []), { label: 'Net sales', total: net }]} fmt={fmt} />
            <p className="muted mt12" style={{ fontSize: 14.5 }}>Delivery money from customers is not inside.</p></Card>
          <Card title="More reports" pad={false}>
            <Row lead={<span className="av"><Truck size={21} /></span>} title="Couriers by city" sub="3 cities are worth changing" to="courier-report" chev />
            <Row lead={<span className="av"><Megaphone size={21} /></span>} title="Orders from ads" sub={`${fmt(ADS.orders)} of ${fmt(SALES.orders)} orders`} to="ad-orders" chev />
            <Row lead={<span className="av"><MessageSquareText size={21} /></span>} title="Chats and messages" sub="What they cost, how fast you answer" to="message-report" chev />
          </Card>
        </div>
      </div>
    </Screen>
  );
}

/* -------------------------------------------------------------- couriers */
const CS = ['leopards', 'tcs', 'postex', 'mnp', 'trax'];
const ship = Object.fromEntries(SALES.cities.map(([c, , n]) => [c, n]));
export function CourierReport() {
  const app = useApp();
  const [used, setUsed] = useState(USED);
  const better = Object.keys(USED).filter((c) => RATES[c][bestFor(c)] - RATES[c][used[c]] >= 5).map((c) => ({ c, from: used[c], to: bestFor(c), d: RATES[c][bestFor(c)] - RATES[c][used[c]] }));
  const gain = Math.round(better.reduce((a, x) => a + (ship[x.c] * x.d) / 100, 0));
  const change = (list) => { const before = used; setUsed({ ...used, ...Object.fromEntries(list.map((x) => [x.c, x.to])) }); app.toast(list.length > 1 ? `${list.length} cities changed` : `${CITY[list[0].c]} goes with ${COURIERS[list[0].to].name} now`, { undo: () => setUsed(before) }); };
  const cell = (c, k) => app.open(<CellSheet c={c} k={k} used={used[c]} onUse={() => { app.close(); change([{ c, to: k }]); }} />);
  return (
    <Screen title="Couriers by city" sub="Parcels that left from 17 Sep to 25 Nov" foot={better.length ? <Btn kind="go" full onClick={() => change(better)}>Change {better.length} {better.length === 1 ? 'city' : 'cities'}</Btn> : null}>
      <div className="w12">
        <div className="stack">
          <section className="card p16"><h2 className="t-xl b8" style={{ lineHeight: 1.2 }}>TCS brings 87 of 100 parcels to the door, Trax 78.</h2>
            <div className="pf-dots">{[...CS].sort((a, b) => COURIERS[b].rate - COURIERS[a].rate).map((k) => <button type="button" key={k} onClick={() => app.open(<CourierSheet k={k} />)}><Courier k={k} /><span className="pf-dl"><i style={{ left: `${((COURIERS[k].rate - 60) / 40) * 100}%` }}><b className="code">{COURIERS[k].rate}</b></i></span><span className="pf-dm">{COURIERS[k].days} days<br />Rs {COST[k]}</span></button>)}
              <div className="pf-dx"><span /><span><em>60</em><em>80</em><em>100</em></span><span /></div></div>
          </section>
          {better.length ? <Card title={`Change ${better.length === 1 ? 'one city' : `${better.length} cities`}`} sub={`About ${gain} more parcels would have arrived this month`} pad={false}>
            {better.map((x) => <div key={x.c} className="pf-ch"><City c={x.c} size={30} /><span className="grow"><span className="row g8"><Courier k={x.from} /><ArrowRight size={17} className="muted" /><Courier k={x.to} /></span><small>{RATES[x.c][x.from]} to {RATES[x.c][x.to]} of 100 arrive</small></span><Btn size="sm" onClick={() => change([x])}>Change</Btn></div>)}
          </Card> : <Note tone="go" icon={Check}>Every city goes with the courier that delivers best there.</Note>}
        </div>
        <section className="card pf-map">
          <div className="card-h"><h2 className="h grow">How many of 100 arrive</h2></div>
          <div className="pf-g" role="table" aria-label="Delivered of 100, by city and courier">
            <div className="pf-gh"><span />{CS.map((k) => <Courier key={k} k={k} />)}</div>
            {Object.keys(USED).map((c) => <div key={c}><span><City c={c} size={24} /></span>{CS.map((k) => { const v = RATES[c][k]; const best = bestFor(c) === k; return <button type="button" key={k} data-small aria-label={`${CITY[c]} with ${COURIERS[k].name}: ${v} of 100${best ? ', best' : ''}${used[c] === k ? ', used now' : ''}`} className={cx(best && 'best', used[c] === k && 'used')} style={{ '--m': `${Math.max(0, Math.round((v - 56) * 1.5))}%` }} onClick={() => cell(c, k)}>{v}</button>; })}</div>)}
          </div>
          <div className="pf-gl"><span><i className="best">88</i>Best in this city</span><span><i className="used">86</i>Used now</span></div>
        </section>
      </div>
    </Screen>
  );
}
function CellSheet({ c, k, used, onUse }) {
  const app = useApp(); const v = RATES[c][k]; const n = Math.round(ship[c] * ({ leopards: 1.5, tcs: 1.2, postex: 0.8, mnp: 0.4, trax: 0.5 }[k])); const best = bestFor(c);
  return (
    <Sheet title={`${COURIERS[k].name} in ${CITY[c]}`} foot={used === k ? <Btn full onClick={() => app.close()}>{COURIERS[k].name} is used here now</Btn> : <Btn kind="go" full onClick={onUse}>Use {COURIERS[k].name} for {CITY[c]}</Btn>}>
      <div className="stack"><div className="row g16"><Courier k={k} big /><span className="code" style={{ fontSize: 54 }}>{v}</span><span>of 100 arrive<br /><span className="muted">{n} parcels counted</span></span></div>
        <Ranked rows={Object.entries(RATES[c]).sort((a, b) => b[1] - a[1]).map(([x, y]) => ({ label: COURIERS[x].name, v: y, sub: x === best ? 'Best here' : x === used ? 'Used now' : '', c: x === k ? 'var(--c1)' : 'var(--c-quiet)' }))} max={100} fmt={(x) => x} />
        {n < 50 && <Note tone="wait">Only {n} parcels. Give it a few more weeks before you trust this number.</Note>}</div>
    </Sheet>
  );
}
function CourierSheet({ k }) {
  const app = useApp(); const s = useShop(); const c = COURIERS[k];
  const back = s.orders.filter((o) => o.lane === 'problem' && o.courier === k);
  return (
    <Sheet title={c.name} sub="Parcels that left from 17 Sep to 25 Nov" foot={<Btn full to="courier-parcels" p={{ k }}>Cash and parcels with {c.name}</Btn>}>
      <div className="stack"><Walk rows={[{ label: 'Left your house', total: 100 }, { label: 'Refused or not home', v: -(96 - c.rate) }, { label: 'Wrong address', v: -4 }, { label: 'Delivered', total: c.rate }]} fmt={(v) => `${v}`} />
        <p className="muted">A parcel takes {c.days} days and costs Rs {COST[k]}, with the way back, fuel and tax.</p>
        {!!back.length && <Card title="Stuck right now" pad={false}>{back.map((o) => <Row key={o.id} lead={<City c={o.city} size={28} />} title={`#${o.id}  ${o.name}`} sub={o.say} to="order" p={{ id: o.id }} chev />)}</Card>}</div>
    </Sheet>
  );
}

/* -------------------------------------------------------- orders from ads */
export function AdOrders({ id }) {
  const app = useApp(); const s = useShop();
  const [ch, setCh] = useState('all'); const [p, setP] = useState('month'); const [open, setOpen] = useState(id || null);
  const list = ADS.campaigns.filter((c) => ch === 'all' || c.ch === ch);
  const n = list.reduce((a, c) => a + c.orders, 0); const net = list.reduce((a, c) => a + c.net, 0);
  const k = { month: 1, last: 1.72, week: 0.19 }[p];
  const from = (c) => s.orders.filter((o) => o.items.some(([x]) => x === c.p));
  return (
    <Screen title="Orders from ads" sub="Which ad brought which order">
      <div className="side pf-bar"><Period value={p} onChange={setP} only={['week', 'month', 'last']} /><Pick label="Where" value={ch} options={[{ id: 'all', label: 'All ads' }, { id: 'fb', label: 'Facebook and Instagram' }, { id: 'tt', label: 'TikTok' }, { id: 'gg', label: 'Google' }]} onChange={(v) => { setCh(v); setOpen(null); }} /></div>
      <section className="pf-adh"><p className="t-xl b8">{ch === 'all' ? <>{fmt(n * k)} of {fmt(SALES.orders * k)} orders came from an ad.</> : <>{fmt(n * k)} orders came from {{ fb: 'Facebook and Instagram', tt: 'TikTok', gg: 'Google' }[ch]}.</>}</p><p className="muted">They are worth Rs {short(net * k)} net. Tap an ad to see its orders.</p></section>
      <div className="pf-ads">
        {list.map((c) => { const on = open === c.id; const its = from(c); return (
          <article key={c.id} className={cx('card', on && 'on')}>
            <button type="button" className="pf-ad" aria-expanded={on} onClick={() => setOpen(on ? null : c.id)}>
              <Thumb p={prod(c.p)} size={58} /><span className="grow"><b className="cut">{c.name}</b><small className="row g8"><Channel k={c.ch} size={17} />{c.chats ? `${c.chats} chats` : `Rs ${short(c.spend * k)} spent`}</small></span><span className="r"><span className="code" style={{ fontSize: 30 }}>{fmt(c.orders * k)}</span><small>orders</small></span>
            </button>
            <div className="pf-adb"><i style={{ flex: 59 }} /><i style={{ flex: 22 }} /><i style={{ flex: c.id === 'c3' ? 22 : 9 }} /><i style={{ flex: 10 }} /></div>
            {on && <div className="pf-ado"><div className="ch-leg"><span><i style={{ background: 'var(--ink)' }} />Delivered</span><span><i style={{ background: 'var(--c1)' }} />On the way</span><span><i style={{ background: 'var(--stop)' }} />Came back</span><span><i style={{ background: 'var(--perf)' }} />Not sent</span></div>
              {its.length ? its.slice(0, 5).map((o) => <Row key={o.id} lead={<City c={o.city} size={26} />} title={`#${o.id}  ${o.name}`} sub={itemsText(o)} trail={<Money v={o.total} size={20} />} to="order" p={{ id: o.id }} />) : null}
              <div className="p16"><Btn full size="sm" to="campaign" p={{ id: c.id }}>Open this ad</Btn></div></div>}
          </article>); })}
      </div>
    </Screen>
  );
}
