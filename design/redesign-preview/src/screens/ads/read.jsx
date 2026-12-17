/* Does it pay? The pages that answer, from the first one to a question in your own words. */
import { useState } from 'react';
import { BarChart3, Image, ListChecks, Link2, MessageCircleQuestion, Send, Share2, TrendingUp, Undo2, Users, Youtube } from 'lucide-react';
import { Btn, Card, Channel, Chip, Columns, Delta, Field, IconBtn, Link, Money, Note, Period, Pic, Pick, Ranked, Screen, Sheet, Slider, Split, Tag, Thumb, Tools, fmt, short, useApp } from '../../kit/index.jsx';
import { F, prod } from '../../data/shop.js';
import { ADS, SALES } from '../../data/facts.js';
import { AdName, Done, EVEN, Even, NumMenu, StageBar, Word, earned, stage, useAds, useNum, useTarget } from './parts.jsx';
import { Scope, scope0, scoped } from './scope.jsx';


/* ------------------------------------------------------------- first page */
export function Ads() {
  const app = useApp(); const target = useTarget(); const { list, n } = useAds(); const live = list.filter((c) => c.on).sort((a, b) => b.per - a.per); const g = (id) => list.find((c) => c.id === id);
  const num = useNum(); const [sc, setSc] = useState(scope0); const x = scoped(sc); const run = live.filter((c) => sc.shop === 'all' || (c.id === 'c4') === (sc.shop === 'kids')).map((c) => ({ ...c, per: +(c.per * x.lift).toFixed(1) })); const c3 = g('c3'); const c1 = g('c1'); const c9 = g('c9');
  const T = [
    { k: 'c3', done: !c3.on || c3.next?.on === false, t: 'Stop “Lamps, broad”', s: `It lost Rs ${fmt(-earned(c3))} since 1 December. People saw it 3 times and do not click.`, b: `Stop, saves Rs ${fmt(c3.day)} a day`, act: () => stage(app, c3, { on: false }), p: 'lamp' },
    { k: 'c1', done: c1.day > 14000 || c1.next?.day > 14000, t: 'Give “Winter shawls” more', s: 'Best ad, and people still see it for the first time. 55 shawls are on the shelf, 150 more come.', b: 'Rs 2,800 more a day', act: () => stage(app, c1, { day: 16800 }), p: 'shawl' },
  ];
  const worth = <Card title="Worth doing today" pad={false}>{T.map((x) => <div key={x.k} className="ad-do"><Thumb p={prod(x.p)} size={46} /><div className="grow"><b>{x.t}</b><p>{x.s}</p>{x.done ? <Done>{n ? 'Ready to publish' : 'Done'}</Done> : <Btn size="sm" onClick={x.act}>{x.b}</Btn>}</div></div>)}{!c9.on && <div className="ad-do"><Thumb p={prod('kurta')} size={46} /><div className="grow"><b>Wait with “Kurta try-on”</b><p>15 kurtas are left and the next come on Tuesday.</p><Btn size="sm" to="stock-item" p={{ id: 'kurta' }}>See the stock</Btn></div></div>}</Card>;
  return (
    <Screen head="marketing" actions={<><IconBtn icon={MessageCircleQuestion} label="Ask a question" to="ask-ads" /><NumMenu file={`Ads, ${x.w.sub},`} /></>} foot={n ? <StageBar /> : null}>
      <Tools items={[{ to: 'campaigns', label: 'All ads', icon: ListChecks }, { to: 'creatives', label: 'Pictures', icon: Image }, { to: 'ads-channels', label: 'Channels', icon: BarChart3 }, { to: 'attribution', label: 'Where orders come from', icon: Share2 }, { to: 'ad-customers', label: 'Who buys', icon: Users }, { to: 'forecast', label: 'Forecast', icon: TrendingUp }, { to: 'youtube', label: 'YouTube', icon: Youtube }, { to: 'ads-history', label: 'Changes', icon: Undo2 }, { to: 'ads-connect', label: 'Accounts', icon: Link2, n: 1, tone: 'stop' }]} />
      <div className="w21">
        <div className="stack">
          <section className="card hero-c"><Scope v={sc} set={setSc} /><span className="b6 muted" style={{ display: 'block' }}>For every rupee you get back</span><div className="row g12" style={{ alignItems: 'baseline' }}><div className="hero" style={{ marginTop: 4 }}>{x.per.toFixed(1)}</div>{x.diff != null && <Delta v={x.diff} unit="" vs={`against ${x.vs}`} />}</div><Even v={x.per} tall label /><p style={{ fontSize: 16.5 }}><b>You earn from {EVEN} on.</b> Ads cost Rs {num(x.spend)} and left you Rs {num(x.left)} after goods and delivery.</p></section>
          {!app.wide && worth}
          <Card title="Running now" sub={sc.days === 'month' ? null : `Back per rupee, ${x.w.label.toLowerCase().replace('december', 'December')}`} pad={false} link={<Link to="campaigns">All</Link>}><div className="ad-live">{run.map((c) => <button type="button" key={c.id} onClick={() => app.go('campaign', { id: c.id }, { push: true })}><AdName c={c} size={42} sub={`Rs ${fmt(c.day)} a day`} /><span className="ad-ev"><Even v={c.per} /></span><span className="ad-v"><span className="code">{c.per.toFixed(1)}</span><small><Word v={c.per} /></small></span></button>)}</div></Card>
        </div>
        <div className="stack">
          {app.wide && worth}
          <button type="button" className="card ad-mon" onClick={() => app.go('forecast', {}, { push: true })}><span className="muted b6">December ends at about</span><Money v={F.month.pace} size={40} /><span>Rs {fmt(F.month.pace - target)} {F.month.pace >= target ? 'above' : 'under'} your target, if nothing changes.</span></button>
          <section className="card ad-day"><div><small>Spent today</small><Money v={ADS.today} size={28} /></div><div><small>Back per rupee today</small><span className="code" style={{ fontSize: 28 }}>{ADS.perToday}</span></div><p className="muted t-sm">People who know ads call this ROAS. Here it counts only sales customers kept.</p></section>
        </div>
      </div>
    </Screen>
  );
}

/* --------------------------------------------------------------- channels */
const FREE = [['Customers who came back', 1742000, 'They know you already'], ['Website without an ad', 1026300, 'Typed the name or searched it'], ['WhatsApp without an ad', 871000, 'Wrote to you by themselves'], ['Creators and posts', 250000, 'Instagram, TikTok']];
export function AdsChannels() {
  const app = useApp(); const [p, setP] = useState('month'); const k = { week: 0.19, month: 1, last: 1638000 / ADS.spend }[p]; const num = useNum(); const L = ADS.platforms; const col = ['var(--c1)', 'var(--c2)', 'var(--c3)'];
  return (
    <Screen title="Channels" sub="What you put in, what comes out" actions={<NumMenu file="Channels" />}>
      <div className="side"><Period value={p} onChange={setP} only={['week', 'month', 'last']} /></div>
      <p className="t-xl b8 ad-say">Facebook and Instagram take 70 of every 100 rupees and bring 75.</p>
      <div className="w2"><Card title="Money in, money out"><div className="ad-two"><span>You pay<Split parts={L.map((x, i) => ({ label: x.label, v: x.spend * k, c: col[i] }))} legend={false} h={34} fmt={num} /></span><span>You get<Split parts={L.map((x, i) => ({ label: x.label, v: x.net * k, c: col[i] }))} h={34} legend={false} fmt={num} /></span></div>
        {L.map((x, i) => <button type="button" key={x.id} className="ad-pl" onClick={() => app.go('campaigns', { ch: x.id }, { push: true })}><i style={{ background: col[i] }} /><Channel k={x.id} size={30} /><span className="grow"><b>{x.label}</b><small>Rs {num(x.spend * k)} in, Rs {num(x.net * k)} out</small><Even v={x.net / x.spend} /></span><span className="code" style={{ fontSize: 30 }}>{(x.net / x.spend).toFixed(1)}</span></button>)}</Card>
        <Card title="Without an ad" sub={`Rs ${num(3889300 * k)}, 63 of every 100 rupees you sell`}><Ranked rows={FREE.map(([label, v, sub]) => ({ label, v: v * k, sub }))} fmt={(v) => `Rs ${num(v)}`} /><div className="mt12"><Note>Part of this is the echo of old ads. Nobody can measure that exactly.</Note></div></Card></div>
    </Screen>
  );
}

/* ------------------------------------------------- where orders come from */
/* Orders in 7 days: Facebook, TikTok, Google, no ad. s = what each of the three touches of the story gets. */
const MODEL = [
  { id: 'known', t: 'The last ad', s: 'The last ad they clicked gets it, also when they come back by themselves', v: [623, 179, 67, 0], sh: [0, 100, 0], own: true },
  { id: 'first', t: 'The first one', s: 'Shows who brings new people to you', v: [641, 188, 19, 21], sh: [100, 0, 0] },
  { id: 'last', t: 'The last step', s: 'Whatever came right before the order, also a chat', v: [512, 141, 58, 158], sh: [0, 0, 100] },
  { id: 'equal', t: 'All the same', s: 'Every step gets an equal part', v: [548, 152, 92, 77], sh: [33, 33, 33] },
  { id: 'ends', t: 'First and last more', s: '40 for the first, 40 for the last, the rest for the middle', v: [567, 156, 61, 85], sh: [40, 20, 40] },
  { id: 'newer', t: 'Newer counts more', s: 'The closer to the order, the bigger the part', v: [541, 149, 84, 95], sh: [31, 34, 35] },
];
const DAYS = [{ id: 1, label: 'Within 1 day', n: 702 }, { id: 7, label: 'Within 7 days', n: 869 }, { id: 28, label: 'Within 28 days', n: 968 }];
const STORY = [['Mon 7 Dec, 21:14', 'Saw the reel “Khaddar throw, slow zoom”', 'fp', 'throw'], ['Tue 8 Dec, 13:02', 'Searched “meher lane throw” and clicked', 'gg', 'throw'], ['Tue 8 Dec, 20:41', 'Asked on WhatsApp if it comes in rust', 'wa', null], ['Tue 8 Dec, 20:58', 'Ordered for Rs 3,850, Sana made the order', null, null]];
export function Attribution() {
  const [m, setM] = useState('known'); const [d, setD] = useState(7); const x = MODEL.find((y) => y.id === m); const { n } = DAYS.find((y) => y.id === d); const own = m === 'known' && d === 7;
  const v = x.v.map((y) => Math.round((y * n) / 869)); v[0] += n - v.reduce((a, y) => a + y, 0); const rows = [...ADS.platforms.map((p, i) => ({ label: p.label, v: v[i], lead: <Channel k={p.id} size={22} /> })), ...(v[3] ? [{ label: 'No ad', v: v[3], lead: <Channel k="wa" size={22} /> }] : [])];
  return (
    <Screen title="Where orders come from" sub="Customers see more than one ad. Who gets the credit?">
      <div className="side"><Pick label="Who gets the credit?" value={m} onChange={setM} options={MODEL.map((y) => ({ id: y.id, label: y.t, sub: y.s }))} /><Pick label="How long after the click?" value={d} onChange={setD} options={DAYS.map((y) => ({ ...y, sub: y.id === 7 ? 'Used on all other pages' : null }))} /></div>
      <div className="w2"><Card title="One order, told from the start"><ol className="ad-st">{STORY.map(([at, t, ch], i) => { const s = x.sh[i]; return <li key={at} className={i === 3 ? 'end' : ''}><span>{ch ? <Channel k={ch} size={28} /> : <b />}</span><div><small>{at}</small><p>{t}</p></div>{i < 3 && <em className={s ? '' : 'no'}>{s}%</em>}</li>; })}</ol><p className="muted t-sm">The share on the right is what each step gets for this order.</p></Card>
        <Card title={x.t} sub={x.s}><Ranked rows={rows.map((r) => ({ ...r, sub: `${Math.round((r.v / n) * 100)} of 100 orders` }))} max={Math.max(650, v[0])} fmt={(y) => `${y} orders`} /><p className="mt12" style={{ fontSize: 15.5 }}><b>{n} orders</b> since 1 December had a click on an ad within {d} {d === 1 ? 'day' : 'days'}. Who gets the credit never changes that number.</p>{!own && <p className="muted t-sm mt8">Only this page looks at it this way. All others give the order to the last ad within 7 days.</p>}<div className="mt12"><Btn size="sm" to="ad-orders">See the orders</Btn></div></Card></div>
    </Screen>
  );
}

/* ---------------------------------------------------------------- who buys */
const COH = [['September', 498, 22, 13, 9], ['October', 531, 24, 14], ['November', 604, 21], ['December', 512]];
export function AdCustomers() {
  return (
    <Screen title="Who buys through ads" sub="New people against people who know you">
      <p className="t-xl b8 ad-say">A new customer costs you Rs 1,682 and brings Rs 4,910 in 90 days.</p>
      <div className="w2"><Card title="869 orders since 1 December"><Split parts={[{ label: 'New', v: 512, c: 'var(--c1)' }, { label: 'Bought before', v: 357, c: 'var(--ink)' }]} fmt={fmt} /><p className="mt12" style={{ fontSize: 15.5 }}>Every order from an ad costs <b>Rs 991</b>. If you count only the new people, Rs 1,682.</p><div className="mt12"><Btn size="sm" to="segments">Leave old customers out of the ads</Btn></div></Card>
        <Card title="Who comes back?" sub="Of 100 new customers, how many buy again"><div className="ad-co"><div className="h"><span /><span>after 1 month</span><span>2</span><span>3</span></div>{COH.map(([m, n, ...r]) => <div key={m}><span><b>{m}</b><small>{n} new</small></span>{[0, 1, 2].map((i) => <span key={i} className={r[i] ? 'v' : 'v no'} style={r[i] ? { '--a': `${r[i] * 3}%` } : null}>{r[i] || ''}</span>)}</div>)}</div><p className="muted t-sm mt12">Every fifth buys again within a month. After three months it is one in eleven.</p></Card></div>
    </Screen>
  );
}

/* ---------------------------------------------------------------- forecast */
function TargetSheet({ now, week }) {
  const app = useApp(); const [v, set] = useState(now); const f = F.month; const need = Math.max(0, (v - f.net) / 15); const d = f.pace - v;
  const save = () => { app.store.set({ target: v }); app.close(); app.toast(`The target is Rs ${fmt(v)}`, { undo: () => app.store.set({ target: now }) }); };
  return (
    <Sheet title="Target for December" sub="Kept sales, both shops" foot={<Btn kind="ink" full disabled={v === now || !(v > 0)} onClick={save}>{!(v > 0) ? 'Write the amount' : v === now ? 'Nothing changed yet' : `Make it Rs ${fmt(v)}`}</Btn>}>
      <div className="stack"><Field label="Target" mode="numeric" lead={<span className="muted">Rs</span>} value={v ? fmt(v) : ''} onChange={(t) => set(+t.replace(/\D/g, ''))} />
        <div className="row g8 wrap">{[[10362000, 'Like November'], [11500000, '11.5m'], [12000000, '12m'], [13000000, '13m']].map(([x, t]) => <Chip key={x} on={v === x} onClick={() => set(x)}>{t}</Chip>)}</div>
        {v > 0 && <><div className="ad-sum"><span><small>You need from now on</small><b>Rs {short(need)}</b> a day</span><span><small>The last 7 days brought</small><b>Rs {short(week)}</b> a day</span></div>
          <Note tone={d >= 0 ? 'go' : 'wait'}>{d >= 0 ? `December ends at about Rs ${short(f.pace)}. That is enough.` : `December ends at about Rs ${short(f.pace)}, Rs ${short(-d)} too little. Give good ads more money or write to old customers.`}</Note></>}</div>
    </Sheet>
  );
}
/* So far, the way on, and where it ends. The 31st stands at the right edge, the end above the target. */
function Road({ so, end, target }) {
  const [at, setAt] = useState(null); const W = 400; const H = 200; const top = Math.max(end + 660000, target) * 1.08; const x = (d) => ((d - 1) / 30) * W; const y = (v) => H - (v / top) * H; const pc = (v) => `${(y(v) / H) * 100}%`;
  const val = (d) => (d <= 16 ? so[d - 1] : so[15] + ((end - so[15]) * (d - 16)) / 15); const read = at || 31;
  const move = (e) => { const b = e.currentTarget.getBoundingClientRect(); setAt(Math.min(31, Math.max(1, Math.round(((e.clientX - b.left) / b.width) * 30) + 1))); };
  const path = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => `${x(a + i)},${y(val(a + i))}`).join(' ');
  return (
    <figure className="ad-road">
      <p><b className="code">Rs {short(val(read))}</b> {read > 16 ? 'expected by' : 'sold by'} {read} December</p>
      <div className="ad-rp" onPointerDown={move} onPointerMove={move} onPointerLeave={() => setAt(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height="100%" role="img" aria-label={`Rs ${short(so[15])} so far, about Rs ${short(end)} on 31 December, the target is Rs ${short(target)}`}>
          <polygon points={`${x(16)},${y(so[15])} ${W},${y(end + 660000)} ${W},${y(end - 740000)}`} fill="var(--c1)" opacity=".13" />
          <line x1="0" x2={W} y1={y(target)} y2={y(target)} stroke="var(--ink)" strokeWidth="1.5" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          <line x1={x(16)} x2={x(16)} y1="0" y2={H} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <polyline points={path(1, 16)} fill="none" stroke="var(--c1)" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          <polyline points={path(16, 31)} fill="none" stroke="var(--c1)" strokeWidth="2.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="ad-rt" style={{ top: pc(target) }}>Target {short(target)}</span>
        <i style={{ left: `${(x(read) / W) * 100}%`, top: pc(val(read)) }} />
        <b className={`ad-re${end < target ? ' low' : ''}`} style={{ top: pc(end) }}>{short(end)}</b>
        <small style={{ left: `${(x(16) / W) * 100}%` }}>Today</small>
      </div>
      <div className="ad-rx">{[1, 8, 16, 24, 31].map((d) => <span key={d} style={{ left: `${(x(d) / W) * 100}%` }}>{d} Dec</span>)}</div>
    </figure>
  );
}
export function Forecast() {
  const [day, set] = useState(54600); const f = F.month; const d = day - 54600; const end = f.pace + 15 * d * (d > 0 ? 2.1 : 2.6); const so = []; SALES.days.reduce((a, v) => { so.push(a + v); return a + v; }, 0);
  const target = useTarget(); const app = useApp(); const week = (so[15] - so[8]) / 7; const ok = end >= target;
  return (
    <Screen title="Forecast" sub="Kept sales in December, both shops">
      <div className="w21"><section className="card hero-c"><span className="b6 muted">December ends at about</span><div className="hero" style={{ marginTop: 4 }}><small>Rs</small>{short(end)}</div><p style={{ margin: '8px 0 14px', fontSize: 16.5 }}><b className={ok ? 'c-go' : 'c-stop'}>Rs {fmt(end - target)} {ok ? 'above' : 'under'} your target.</b> 8 times out of 10 it ends between {short(end - 740000)} and {short(end + 660000)}.</p>
        <Road so={so} end={end} target={target} /></section>
        <div className="stack"><Card title="What if you change the money for ads?"><Slider label="Ads a day, from tomorrow" v={day} set={set} min={0} max={120000} step={1200} fmt={(v) => `Rs ${fmt(v)}`} /><div className="ad-sum mt12"><span><small>Until 31 December you spend</small><b>{d < 0 ? '−' : '+'}Rs {short(15 * d)}</b></span><span><small>and sell</small><b>{d < 0 ? '−' : '+'}Rs {short(end - f.pace)}</b></span></div><p className="t-sm muted mt12">{d > 24000 ? 'So much more at once has never been tried here. Take it as a guess.' : d < 0 ? 'Less ads show in sales after two or three days.' : 'New money brings a little less than the money you spend now.'}</p>{d !== 0 && <div className="mt12"><Btn size="sm" to="campaigns">Change the ads</Btn></div>}</Card>
          <Card title="Can you trust it?"><p style={{ fontSize: 16 }}>In November it was <b>4% off</b>, in October 6%. It looks at your last 90 days, the weekday and parcels that may still come back.</p></Card><Card title="The target" link={<Link onClick={() => app.open(<TargetSheet now={target} week={week} />)}>Change</Link>}><p style={{ fontSize: 16 }}>Rs {fmt(target)} of kept sales. {target > f.net ? <>You need <b>Rs {short((target - f.net) / 15)} a day</b> from now on, the last 7 days brought {short(week)}.</> : <b>You are there already.</b>}</p></Card></div></div>
    </Screen>
  );
}

/* ----------------------------------------------------------------- youtube */
const VID = [['How ajrak is printed', 'cushion', '3:42', 48200, 21, false], ['Khaddar throw, slow zoom', 'throw', '0:12', 41200, 18, true], ['Shawl, 4 ways to wear', 'shawl', '0:34', 22600, 14, true], ['Inside our store room', 'box', '6:05', 9100, 2, false]];
export function YouTube() {
  const app = useApp();
  return (
    <Screen title="YouTube" sub="Meher Lane, 6,480 people follow">
      <p className="t-xl b8 ad-say">“How ajrak is printed” sells without costing a rupee.</p>
      <div className="w12"><Card title="Views"><Columns data={[['Jul', 31], ['Aug', 38], ['Sep', 35], ['Oct', 52], ['Nov', 74], ['Dec', 61]].map(([l, v]) => ({ l, v: v * 1000 }))} hi={5} h={120} ticks={1} fmt={short} /><p className="muted t-sm mt8">December has 15 days left.</p></Card>
        <Card title="Videos, by orders" pad={false}>{VID.map(([t, p, dur, v, o, ad]) => <div key={t} className="ad-vid"><span className="ad-vp"><Pic p={prod(p)} ratio="16/9" play dur={dur} /></span><span className="grow"><b>{t}</b><small>{short(v)} views, {o} orders</small>{ad ? <Tag>Used in an ad</Tag> : o > 10 ? <button type="button" className="lk" onClick={() => app.go('campaign-new', { p }, { push: true })}>Make an ad from it</button> : null}</span></div>)}</Card></div>
    </Screen>
  );
}

/* --------------------------------------------------------- ask a question */
const QA = [
  { q: 'Why did sales drop on 5 and 6 December?', a: 'Two things came together. It was a weekend, when you always sell about 14% less, and “Winter shawls, wide” was paused from Saturday 10:00 to Monday 09:30. That ad brings 1 of 7 orders. On Tuesday all was as before.', bars: [['Fri 4', 402900], ['Sat 5', 371500], ['Sun 6', 318200], ['Mon 7', 296400], ['Tue 8', 398700]], hi: 3, days: [1, 2], say: 'Rs 689,700 on both days together', src: [['Changes', 'ads-history'], ['Sales', 'sales-report']] },
  { q: 'Which city costs me money?', a: 'Quetta. 29 of 100 parcels come back, so an order from an ad there brings 1.6 per rupee, under your line of 1.9. Peshawar is close with 1.9.', bars: [['Karachi', 3.1], ['Lahore', 3.0], ['Multan', 2.3], ['Peshawar', 1.9], ['Quetta', 1.6]], hi: 4, f: 1, src: [['Couriers', 'courier-report'], ['All ads', 'campaigns']] },
  { q: 'What should I advertise for Eid?', a: 'Last year kurtas and shawls sold 2.4 times more in the three weeks before Eid, lamps did not. You would need about 190 kurtas. Two River Looms takes 21 days in truth, so order them early.', bars: [['Kurta', 2.6], ['Shawl', 2.3], ['Wallet', 1.5], ['Candle', 1.3], ['Lamp', 0.9]], hi: 0, f: 1, src: [['Order again', 'reorder'], ['What earns', 'stock-report']] },
];
/* The days the question is about stand out, each bar says its number. */
const Bars = ({ x }) => { const max = Math.max(...x.bars.map(([, v]) => v)); return <figure className="ad-bars"><p>{x.say}</p><div>{x.bars.map(([l, v], i) => <span key={l} className={x.days.includes(i) ? 'on' : ''}><small>{short(v)}</small><i style={{ height: `${(v / max) * 76}px` }} /><b>{l}</b></span>)}</div></figure>; };
export function AskAds() {
  const app = useApp(); const [l, set] = useState([0]); const [t, setT] = useState('');
  const ask = (i) => { set([...l.filter((x) => x !== i), i]); setT(''); };
  return (
    <Screen title="Ask about your shop" sub="It reads your numbers, it changes nothing" foot={<div className="row g8"><label className="inp grow"><input value={t} onInput={(e) => setT(e.target.value)} placeholder="Ask in your own words" aria-label="Your question" /></label><Btn kind="ink" icon={Send} disabled={!t} onClick={() => { app.toast('Here it answers the three sample questions'); setT(''); }}>Ask</Btn></div>}>
      <div className="ad-ask">{l.map((i) => { const x = QA[i]; return <div key={i}><p className="ad-q">{x.q}</p><section className="ai-box"><p>{x.a}</p><div className="mt12">{x.days ? <Bars x={x} /> : <Columns data={x.bars.map(([n, v]) => ({ l: n, v }))} hi={x.hi} h={96} ticks={1} fmt={x.f ? (v) => `${v}` : short} />}</div><div className="row g8 wrap mt12"><span className="t-sm muted">It looked at</span>{x.src.map(([n, to]) => <Btn key={to} size="sm" to={to}>{n}</Btn>)}</div></section></div>; })}
        {l.length < QA.length && <div><span className="lbl">You could also ask</span><div className="col g8">{QA.map((x, i) => (l.includes(i) ? null : <button type="button" key={x.q} className="opt" onClick={() => ask(i)}>{x.q}</button>))}</div></div>}</div>
    </Screen>
  );
}
