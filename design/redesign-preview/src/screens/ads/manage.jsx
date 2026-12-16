/* What should I change, and what happens then? Ads, pictures, new ads, accounts. */
import { useState } from 'react';
import { AlertTriangle, Copy, MoreVertical, Pencil, Plus, RefreshCw, Trash2, Undo2 } from 'lucide-react';
import { ActionSheet, Btn, Card, Channel, Checks, Chips, Choose, City, Columns, DataList, Empty, Field, IconBtn, Money, Note, Options, Pic, Pick, Row, Screen, Sheet, Slider, Switch, Tag, Thumb, Tick, Wizard, fmt, short, useApp, useStamp } from '../../kit/index.jsx';
import { CITY, PRODUCTS, prod } from '../../data/shop.js';
import { ADS } from '../../data/facts.js';
import { AdName, EVEN, Even, PLAT, StageBar, Word, cx, earned, effect, stage, useAds } from './parts.jsx';

/* --------------------------------------------------------------- all ads */
const val = (c, k) => c.next?.[k] ?? c[k];
export function DaySheet({ c }) {
  const app = useApp(); const [v, set] = useState(val(c, 'day')); const e = effect({ ...c, on: true }, { day: v, on: true });
  return <Sheet title="Money a day" sub={c.name} lead={<Thumb p={prod(c.p)} size={46} />} foot={<Btn kind="ink" full disabled={v === val(c, 'day')} onClick={() => { stage(app, c, { day: v }); app.close(); }}>{v === val(c, 'day') ? 'Move the slider' : `Put it on the list, Rs ${fmt(v)} a day`}</Btn>}><div className="stack"><Slider label="Spend a day" v={v} set={set} min={1000} max={Math.max(30000, c.day * 2)} step={200} fmt={(x) => `Rs ${fmt(x)}`} /><Guess e={e} c={c} v={v} /></div></Sheet>;
}
const Guess = ({ e, c, v }) => e.d === 0 ? <p className="t-sm muted">Move it to see what more or less money would do.</p> : <><div className="ad-sum"><span><small>You spend</small><b>{e.d < 0 ? '−' : '+'}Rs {fmt(e.d)}</b> a day</span><span><small>Sales you can expect</small><b>{e.sales < 0 ? '−' : '+'}Rs {fmt(e.sales)}</b> a day</span></div>{c.per < EVEN && e.d > 0 ? <Note tone="stop">This ad is under the line. More money means more loss.</Note> : v > c.day * 1.2 ? <Note tone="wait">More than 20% at once. It learns again for about 3 days.</Note> : null}</>;
export function Campaigns({ ch: pre }) {
  const app = useApp(); const { list, n } = useAds(); const [ch, setCh] = useState(pre || 'all'); const [f, setF] = useState('on');
  const rows = list.filter((c) => (ch === 'all' || c.ch === ch) && (f === 'all' || (f === 'on' ? c.on || c.next?.on : f === 'under' ? c.per < EVEN : !c.on))).sort((a, b) => b.spend - a.spend); const sum = rows.reduce((a, c) => a + (val(c, 'on') ? val(c, 'day') : 0), 0); const net = rows.reduce((a, c) => a + c.net, 0); const sp = rows.reduce((a, c) => a + c.spend, 0);
  const sw = (c) => <Switch label={`${c.name} on or off`} on={val(c, 'on')} set={(v) => stage(app, c, { on: v })} />; const day = (c) => <button type="button" className={cx('ad-bud', c.next?.day && 'ch')} onClick={(e) => { e.stopPropagation(); app.open(<DaySheet c={c} />); }} aria-label={`Change money a day, Rs ${val(c, 'day')}`}>Rs {fmt(val(c, 'day'))}<Pencil size={13} /></button>;
  return (
    <Screen title="All ads" sub={`Rs ${fmt(sum)} a day run now`} actions={<IconBtn icon={Plus} label="New ad" to="campaign-new" />} foot={n ? <StageBar /> : <Btn kind="go" full icon={Plus} to="campaign-new">New ad</Btn>}>
      <Chips value={f} onChange={setF} items={[{ id: 'on', label: 'Running', n: list.filter((c) => c.on).length }, { id: 'under', label: 'Under the line', n: list.filter((c) => c.per < EVEN).length }, { id: 'off', label: 'Stopped', n: list.filter((c) => !c.on).length }, { id: 'all', label: 'All' }]} lead={<Pick label="Where" value={ch} onChange={setCh} options={[{ id: 'all', label: 'Everywhere' }, ...Object.entries(PLAT).map(([id, label]) => ({ id, label }))]} />} />
      {!rows.length ? <Empty title="No ad here" action={<Btn onClick={() => { setF('all'); setCh('all'); }}>Show all</Btn>}>Nothing fits what you chose.</Empty> : app.wide ? <DataList rows={rows} onOpen={(c) => app.go('campaign', { id: c.id }, { push: true })} cols={[
        { id: 's', label: '', cell: (c) => sw(c) }, { id: 'n', label: 'Ad', cell: (c) => <span className="row g12 ad-nm"><AdName c={c} size={42} sub={PLAT[c.ch]} /></span> }, { id: 'd', label: 'A day', r: 1, cell: day }, { id: 'sp', label: 'Spent', r: 1, cell: (c) => <Money v={c.spend} size={20} /> }, { id: 'net', label: 'Brought', r: 1, cell: (c) => <Money v={c.net} size={20} /> }, { id: 'o', label: 'Orders', r: 1, cell: (c) => <span className="code" style={{ fontSize: 20 }}>{c.orders}</span> },
        { id: 'e', label: <span className="ad-hl">Against {EVEN}</span>, cell: (c) => <span className="ad-evw"><Even v={c.per} /></span> }, { id: 'p', label: 'Back', r: 1, cell: (c) => <><span className="code" style={{ fontSize: 24, display: 'block', lineHeight: 1 }}>{c.per.toFixed(1)}</span><span className="t-sm nw"><Word v={c.per} /></span></> }]}
        foot={<div className="ad-tot"><b>Together</b><span>Rs {fmt(sp)} spent</span><span>Rs {fmt(net)} brought</span><b>{(net / sp).toFixed(1)} back per rupee</b></div>} /> : <div className="stack">{rows.map((c) => <article key={c.id} className={cx('card ad-c', c.next && 'ch')}><div className="row g12"><button type="button" className="row g12 grow ad-nm" onClick={() => app.go('campaign', { id: c.id }, { push: true })}><AdName c={c} sub={`${c.orders} orders, Rs ${short(c.spend)} spent`} /></button>{sw(c)}</div><Even v={c.per} /><div className="row between">{day(c)}<span className="t-sm"><span className="code" style={{ fontSize: 26, marginRight: 6 }}>{c.per.toFixed(1)}</span>back, <Word v={c.per} /></span></div></article>)}</div>}
    </Screen>
  );
}

/* ---------------------------------------------------------------- one ad */
const SETS = { c3: [['Everybody, 18 to 65', 62, 1.3], ['Saved the lamp page', 26, 2.6], ['Like home decor', 12, 1.1]], def: [['Women, 22 to 45, big cities', 58, 1.04], ['People like your best customers', 30, 1.1], ['Were on the website', 12, 0.8]] };
export function Campaign({ id = 'c3' }) {
  const app = useApp(); const { list, n } = useAds(); const c = list.find((x) => x.id === id) || list[2]; const [v, set] = useState(val(c, 'day')); const on = val(c, 'on'); const loses = c.per < EVEN; const locked = c.ch === 'gg';
  const days = [1.1, 1, 0.94, 1.06, 0.98, 0.9, 1].map((k, i) => ({ l: ['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed'][i], v: +(c.per * k * (loses ? 1.12 - i * 0.04 : 1)).toFixed(1) })); const sets = SETS[c.id] || SETS.def; const e = effect({ ...c, on: true }, { day: v, on: true });
  const more = <IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title={c.name} items={[{ label: 'Make a copy', sub: 'The copy starts switched off', icon: Copy, onClick: () => app.toast('A copy is in your list, switched off') }, { label: 'Change name, goal or end', icon: Pencil, to: 'campaign-new' }, { label: 'See its orders', icon: RefreshCw, to: 'ad-orders', p: { id: c.id } }]} />)} />;
  return (
    <Screen title={c.name} sub={PLAT[c.ch]} actions={more} foot={n ? <StageBar /> : locked ? null : <div className="row g8"><Btn grow kind={loses && on ? 'ink' : 'line'} onClick={() => stage(app, c, { on: !on })}>{on ? 'Stop it' : 'Switch on'}</Btn>{!loses && <Btn grow kind="go" disabled={v === val(c, 'day')} onClick={() => stage(app, c, { day: v })}>{v === val(c, 'day') ? 'Move the slider' : `Rs ${fmt(v)} a day`}</Btn>}</div>}>
      {locked && <Note tone="wait" action={<Btn size="sm" to="ads-connect">Give permission</Btn>}>You can look but not change. Google has not given CodesApp the right to change ads.</Note>}
      <div className="w2"><div className="stack">
        <section className="card hero-c"><div className="row g16 top"><span className="ad-pic"><Pic p={prod(c.p)} ratio="1/1" play={c.ch !== 'gg'} /></span><div className="grow"><span className="b6 muted">Back per rupee</span><div className="hero" style={{ marginTop: 2 }}>{c.per.toFixed(1)}</div></div></div><Even v={c.per} tall label /><p style={{ fontSize: 16.5 }}>{loses ? <><b className="c-stop">It cost you Rs {fmt(-earned(c))}</b> since 1 December. {c.seen >= 3 ? `The same people saw it ${c.seen} times, only ${c.ctr} of 100 click.` : 'It shows everything to everybody.'}</> : <><b>It left you Rs {fmt(Math.max(0, earned(c)))}</b> since 1 December, after goods and delivery. {c.orders} orders.</>}</p></section>
        <Card title="The last 7 days" sub="Back per rupee"><Columns data={days} hi={6} h={104} ticks={1} fmt={(x) => `${x}`} /></Card></div>
        <div className="stack">{!locked && <Card title="Money a day"><Slider label={on ? `Now Rs ${fmt(c.day)}` : 'Switched off now'} v={v} set={set} min={1000} max={Math.max(30000, c.day * 2)} step={200} fmt={(x) => `Rs ${fmt(x)}`} /><div className="mt12 stack"><Guess e={e} c={c} v={v} /></div></Card>}
          <Card title="Who sees it" pad={false}>{sets.map(([t, s, k]) => { const p = loses && SETS[c.id] ? k : c.per * k; return <Row key={t} title={t} sub={`${s} of 100 rupees`} wrap trail={<span className="r"><span className="code" style={{ fontSize: 24 }}>{p.toFixed(1)}</span><small className="t-sm" style={{ display: 'block' }}><Word v={+p.toFixed(1)} /></small></span>} still />; })}{c.id === 'c3' && <div className="p16"><Note action={<Btn size="sm" onClick={() => app.toast('On the list: only people who saved the lamp')}>Keep only these</Btn>}>People who saved the lamp page do buy. The rest burns money.</Note></div>}</Card>
          <Card title="Seen and clicked"><p style={{ fontSize: 16 }}>{c.seen} times per person. {c.ctr} of 100 click. {c.chats ? `${c.chats} chats started, ${Math.round((c.orders / c.chats) * 100)} of 100 became an order.` : `An order costs Rs ${fmt(c.spend / c.orders)}.`}</p></Card></div></div>
    </Screen>
  );
}

/* -------------------------------------------------------------- pictures */
const PICS = [['Four ways to wear', 'shawl', 4.1, 1.7, '0:34', 'Hands in the first second, price after three'], ['Slow zoom on the weave', 'throw', 3.6, 1.6, '0:12', 'You can almost feel the cloth'], ['Shawl on a chair', 'shawl', 3.1, 2.4, null, 'Plain and bright, works in every city'], ['Pyjama jump', 'pyjama', 2.7, 2.2, '0:09', 'Children move, parents stop scrolling'], ['Unboxing with tape sound', 'mug', 2.4, 1.8, '0:21', ''], ['Five cushions', 'cushion', 2.2, 3.3, null, 'People saw it too often'], ['Kurta in the mirror', 'kurta', 1.8, 2.0, '0:15', 'The product comes after 6 seconds. Too late'], ['Lamp, studio', 'lamp', 1.3, 3.4, null, 'Looks like a catalogue'], ['All products grid', 'box', 1.1, 1.4, null, 'Nobody knows what to look at']];
export function Creatives() {
  const app = useApp(); const [k, setK] = useState('all'); const l = PICS.filter((x) => k === 'all' || (k === 'v') === !!x[4]); const up = l.filter((x) => x[2] >= EVEN); const down = l.filter((x) => x[2] < EVEN);
  const tile = ([t, p, v, seen, dur, why]) => <button type="button" key={t} className="ad-tile" onClick={() => app.open(<Sheet title={t} sub={prod(p).title} foot={<Btn kind="go" full to={v >= EVEN ? 'campaign-new' : 'lab-studio'}>{v >= EVEN ? 'Use it in a new ad' : 'Make a better one'}</Btn>}><div className="stack"><span className="ad-big"><Pic p={prod(p)} ratio="4/5" play={!!dur} dur={dur} /></span><Even v={v} tall label /><p style={{ fontSize: 16 }}><b>{v} back per rupee.</b> {why || 'Solid, nothing special.'}{seen > 3 && ' Show a new one before people scroll past.'}</p></div></Sheet>)}><Pic p={prod(p)} ratio="4/5" play={!!dur} dur={dur}>{seen > 3 && <span className="ad-tired">Getting tired</span>}</Pic><span className="row between"><b className="cut">{t}</b><span className="code">{v.toFixed(1)}</span></span></button>;
  return (
    <Screen title="Pictures and videos" sub="Best first" foot={<Btn kind="go" full icon={Plus} to="lab-studio">Make a new one</Btn>}>
      <Chips value={k} onChange={setK} items={[{ id: 'all', label: 'All', n: PICS.length }, { id: 'v', label: 'Videos', n: PICS.filter((x) => x[4]).length }, { id: 'p', label: 'Pictures', n: PICS.filter((x) => !x[4]).length }]} />
      <p className="t-xl b8 ad-say">Videos that show hands first bring twice as much.</p>
      <div className="ad-wall">{up.map(tile)}</div><div className="ad-cut"><span>{EVEN}</span>Above this line you earn. Below it you lose.</div><div className="ad-wall low">{down.map(tile)}</div>
    </Screen>
  );
}

/* ---------------------------------------------------------------- new ad */
const CT = [['KHI', 10], ['LHE', 11], ['ISB', 11], ['RWP', 14], ['FSD', 16], ['SKT', 13], ['MUX', 19], ['HDD', 18], ['GRW', 18], ['PEW', 24], ['UET', 29]];
export function CampaignNew({ p: pre }) {
  const app = useApp(); const [stamp, hit] = useStamp(); const [ch, setCh] = useState('fp'); const [goal, setGoal] = useState('shop'); const [p, setP] = useState(pre || 'throw'); const [txt, setTxt] = useState('Woven by hand, washed soft. One throw, every winter evening.'); const [city, setCity] = useState(() => CT.filter(([, r]) => r < 20).map(([c]) => c)); const [day, setDay] = useState(4000); const [end, setEnd] = useState('never'); const pr = prod(p);
  const per = ch === 'tt' ? 2.1 : ch === 'gg' ? 2.6 : 2.9; const flip = (c) => setCity(city.includes(c) ? city.filter((x) => x !== c) : [...city, c]);
  const steps = [
    { title: 'Where, and what for?', body: <><Options value={ch} onChange={setCh} options={[{ id: 'fp', label: 'Facebook and Instagram', sub: 'Your best place: 2.9 back per rupee', lead: <Channel k="fp" size={30} /> }, { id: 'tt', label: 'TikTok', sub: 'Good for videos under 20 seconds', lead: <Channel k="tt" size={30} /> }, { id: 'gg', label: 'Google', sub: 'People who search already want it', lead: <Channel k="gg" size={30} /> }]} /><div><span className="lbl">What should people do?</span><Options cols value={goal} onChange={setGoal} options={[{ id: 'shop', label: 'Buy in the shop' }, { id: 'wa', label: 'Write on WhatsApp' }]} /></div></> },
    { title: 'What do you show?', body: <div className="w2"><div className="stack"><Choose label="Product" value={p} onChange={setP} options={PRODUCTS.filter((x) => x.on > 20).map((x) => ({ id: x.id, label: x.title, sub: `${x.on - x.held} to sell`, lead: <Thumb p={x} size={36} /> }))} hint="Only products with enough stock" /><Field label="Words" area={3} value={txt} onChange={setTxt} /><Btn full to="lab-studio">Let the team make a video</Btn></div><Feed p={pr} txt={txt} goal={goal} /></div> },
    { title: 'Who sees it?', body: <><Choose label="People" value="like" onChange={() => {}} options={[{ id: 'like', label: 'People like your best customers' }, { id: 'all', label: 'Women and men, 20 to 50' }, { id: 'was', label: 'Were on the website' }]} /><div><span className="lbl">Cities</span><div className="ad-cities">{CT.map(([c, r]) => <button type="button" key={c} aria-pressed={city.includes(c)} className={city.includes(c) ? 'on' : ''} onClick={() => flip(c)}><City c={c} size={26} /><span><b>{CITY[c]}</b><small className={r >= 20 ? 'c-stop' : ''}>{r} of 100 come back</small></span></button>)}</div></div>{!city.includes('UET') && !city.includes('PEW') && <Note>Peshawar and Quetta are left out: too many parcels come back there.</Note>}</>, ok: !!city.length, why: 'Pick a city' },
    { title: 'How much money?', body: <div className="w2"><div className="stack"><Slider label="Money a day" v={day} set={setDay} min={1000} max={20000} step={500} fmt={(v) => `Rs ${fmt(v)}`} /><Choose label="Until when?" value={end} onChange={setEnd} options={[{ id: 'never', label: 'Until I stop it' }, { id: 'week', label: 'One week, until 23 December' }, { id: 'mon', label: 'End of December' }]} /><div className="ad-sum"><span><small>Orders you can expect</small><b>{Math.round((day * per) / pr.price)}</b> a day</span><span><small>Back per rupee</small><b>{per.toFixed(1)}</b></span></div><Even v={per} tall label /><Note>It is made switched off. Nothing is spent until you switch it on in All ads.</Note></div><Feed p={pr} txt={txt} goal={goal} /></div> },
  ];
  return <>{stamp}<Wizard title="New ad" steps={steps} finish="Make it, switched off" onFinish={() => hit('Made', () => { app.go('campaigns', {}, { replace: true }); app.toast('It is in your list, switched off'); })} /></>;
}
const Feed = ({ p, txt, goal }) => <article className="card ad-feed"><header><span className="av s" style={{ background: 'var(--ink)', color: 'var(--paper)' }}>ML</span><span><b>Meher Lane</b><small>Advertisement</small></span></header><p>{txt}</p><Pic p={p} ratio="1/1" round={0} /><footer><span><b>{p.title}</b><small>Rs {fmt(p.price)}, pay at the door</small></span><em>{goal === 'wa' ? 'Send message' : 'Shop now'}</em></footer></article>;

/* --------------------------------------------------------------- changes */
const HIST = [['Today, 09:12', 'Hina', 'Gave “WhatsApp chats, cushions” Rs 1,000 more a day', 'Too early to say', true], ['Mon 14 Dec, 18:40', 'Growth Lab', 'New picture in “Kids pyjama, parents”', '2.2 before, 2.6 now', true], ['Thu 10 Dec, 11:05', 'Hina', 'Stopped “Shopping, all products”', 'Saved Rs 15,000 so far', true], ['Mon 7 Dec, 09:30', 'Saad', 'Switched “Winter shawls, wide” on again', 'Sales went up Rs 102,300 the next day', false], ['Sat 5 Dec, 10:00', 'Saad', 'Paused “Winter shawls, wide” by mistake', 'Two weak days', false]];
export function AdsHistory() {
  const app = useApp(); const [off, setOff] = useState({});
  return (
    <Screen title="What changed" sub="Who, when, and what came of it">
      <Card pad={false}>{HIST.map(([at, who, t, r, un], i) => <div key={at} className="ad-hi"><div className="grow"><small>{at}, {who}</small><b className={off[i] ? 'muted' : ''}>{off[i] ? `Taken back: ${t}` : t}</b><span className="t-sm">{off[i] ? 'As before again' : r}</span></div>{un && !off[i] && <Btn size="sm" icon={Undo2} onClick={() => { setOff({ ...off, [i]: 1 }); app.toast('As before again'); }}>Undo</Btn>}</div>)}</Card>
    </Screen>
  );
}

/* -------------------------------------------------------------- accounts */
export function AdsConnect() {
  const app = useApp(); const [goog, setGoog] = useState(false); const [snap, setSnap] = useState(false);
  const A = [['fp', 'Meher Lane Ads', 'Facebook and Instagram, last numbers 12 min ago'], ['tt', 'Meher Lane', 'TikTok, last numbers 31 min ago']];
  return (
    <Screen title="Ad accounts" sub="Where your numbers come from">
      {!goog && <Note tone="stop" icon={AlertTriangle} action={<Btn size="sm" kind="ink" onClick={() => { setGoog(true); app.toast('CodesApp may change Google ads now'); }}>Give permission</Btn>}><b>Google lets us read, not change.</b> You see every number, but switches and money stay grey until you allow it.</Note>}
      <div className="w2"><Card title="Connected" pad={false}>{A.map(([k, t, s]) => <Row key={k} lead={<Channel k={k} size={36} />} title={t} sub={s} trail={<Tag tone="go">Works</Tag>} still />)}<Row lead={<Channel k="gg" size={36} />} title="Meher Lane Search" sub="Google, last numbers 20 min ago" trail={<Tag tone={goog ? 'go' : 'wait'}>{goog ? 'Works' : 'Read only'}</Tag>} still /><Row lead={<Channel k="yt" size={36} />} title="Meher Lane" sub="YouTube channel" trail={<Tag tone="go">Works</Tag>} to="youtube" /></Card>
        <Card title="Add an account"><Checks items={[{ t: 'Sign in', s: 'A window of Facebook, Google or TikTok opens', now: !snap, done: snap, action: !snap && <div className="row g8 wrap">{[['fp', 'Facebook'], ['gg', 'Google'], ['tt', 'TikTok']].map(([k, t]) => <Btn key={k} size="sm" onClick={() => setSnap(true)}><Channel k={k} size={18} /> {t}</Btn>)}</div> }, { t: 'Tick your accounts', s: snap ? null : 'You choose which ones CodesApp may see', now: snap, action: snap && <PickAcc onDone={() => { setSnap(false); app.toast('Connected. The last 90 days load now'); }} /> }, { t: 'The last 90 days load', s: 'About 10 minutes. You can leave the page' }]} /></Card></div>
      <p className="muted t-sm">All money is shown in rupees. Accounts in dollars are changed with the rate of each day.</p>
    </Screen>
  );
}
function PickAcc({ onDone }) {
  const [a, setA] = useState(true); const [b, setB] = useState(false);
  return <div className="stack g8"><label className="row g8"><Tick on={a} set={setA} label="Meher Kids Ads" /><span><b>Meher Kids Ads</b><br /><span className="t-sm muted">Rs, 2 ads run</span></span></label><label className="row g8"><Tick on={b} set={setB} label="Old test account" /><span><b>Old test account</b><br /><span className="t-sm muted">Nothing runs</span></span></label><Btn kind="go" size="sm" disabled={!a && !b} onClick={onDone}>Connect {+a + +b || ''}</Btn></div>;
}
