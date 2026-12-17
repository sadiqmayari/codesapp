/* Couriers, which one goes to which city, and the rules of the shelf. */
import { useEffect, useState } from 'react';
import { Download, MapPin, MoreVertical, Plus, RefreshCw, Upload, Warehouse } from 'lucide-react';
import { ActionSheet, Btn, Card, Checks, Chip, Choose, City, ConfirmSheet, Courier, Field, IconBtn, Link, Note, Options, Row, Sheet, Switch, Tag, Toggle, fmt, useApp } from '../../kit/index.jsx';
import { CITY, COURIERS, RATES, bestFor, prod } from '../../data/shop.js';
import { SALES } from '../../data/facts.js';
import { Copy, Dev, Live, Page, Say, Val, cx, useDraft } from './bits.jsx';

/* ---------------------------------------------------------- couriers */
const MINE = ['leopards', 'tcs', 'postex', 'trax', 'mnp']; const MONTH = { leopards: 640, tcs: 476, postex: 329, trax: 115, mnp: 82 };
const NEWS = { leopards: '12:31', tcs: '12:28', postex: '12:34', trax: '12:20', mnp: 'Monday' };
/* what each courier asks for, in words, and where to find it */
const NEED = {
  mnp: [['User name', 'meherlane'], ['Password', '', 'The same as on the M&P website', 1], ['Account number', 'M-20••14']],
  leopards: [['Key', '', 'Portal: API, then Show key', 1], ['Password', '', 'Stands beside the key', 1]],
  tcs: [['Long key from TCS', '', 'TCS sends it by email when you ask for “API access”', 1], ['User name', ''], ['Password', '', '', 1], ['Account number', '', 'On top of every TCS bill']],
  postex: [['Key', '', 'Portal: Settings, then API token', 1]], trax: [['Key', '', 'Portal: Settings, then API', 1]],
  rocket: [['Key', '', 'Portal: Profile, then API', 1]], rapidxpk: [['Key', '', 'Starts with rxp_live', 1]], dex: [['Seller code', '', 'DEX gives it to you, for example ABCD01'], ['Warehouse code', ''], ['Pickup phone', '']],
};
function CourierForm({ k, fix, done }) {
  const app = useApp(); const c = COURIERS[k]; const f = NEED[k]; const [v, setV] = useState(f.map((x) => x[1])); const [st, setSt] = useState(0);
  const ok = v.every((x) => x.length > 1); const test = () => { setSt(1); setTimeout(() => setSt(2), app.still ? 0 : 1100); };
  return (
    <Sheet title={fix ? `${c.name} needs the new password` : `Connect ${c.name}`} sub={fix ? 'They change it every 90 days' : 'About 2 minutes'} side="right" lead={<Courier k={k} />}
      foot={st === 2 ? <Btn kind="go" full onClick={() => { app.close(); done(); }}>Done</Btn> : <Btn kind="go" full disabled={!ok} busy={st === 1} onClick={test}>{!ok ? (fix ? 'Type the new password' : 'Fill in every field') : st === 1 ? `Asking ${c.name}` : 'Check and save'}</Btn>}>
      {st === 2 ? <Checks items={[{ t: `${c.name} lets us in`, done: true }, { t: fix ? 'News for 57 parcels is loading' : 'Prices and cities are loaded', done: true }, { t: 'You can book with them', s: 'No test parcel was made', done: true }]} />
        : <>{f.map(([l, , h, secret], i) => <Field key={l} label={l} hint={h} type={secret ? 'password' : 'text'} value={v[i]} onChange={(t) => setV((o) => o.map((x, n) => (n === i ? t : x)))} />)}<p className="t-sm muted">We lock it away. Nobody can read it later, not even you.</p></>}
    </Sheet>
  );
}
function CourierSheet({ k, bad, fix, drop }) {
  const app = useApp(); const c = COURIERS[k];
  return (
    <Sheet title={c.name} lead={<Courier k={k} />} side="right" foot={bad ? <Btn kind="go" full onClick={fix}>Type the new password</Btn> : <Btn full icon={RefreshCw} onClick={() => { app.close(); app.toast(`${c.name} lets us in`); }}>Check the connection</Btn>}>
      <div className="su-facts" style={{ margin: 0 }}><div><dt>Parcels in December</dt><dd>{MONTH[k]}</dd></div><div><dt>Arrived</dt><dd>{c.rate} of 100</dd></div><div><dt>Days on the road</dt><dd>{c.days}</dd></div><div><dt>Last news</dt><dd className={bad ? 'c-stop' : ''}>{NEWS[k]}</dd></div></div>
      <Choose label="Label size" value="a4" options={[{ id: 'a4', label: '3 on one A4 sheet' }, { id: 'roll', label: 'Label printer, 10 × 15 cm' }]} />
      <Field label="Sender on the label" value="Meher Lane" />
      <Dev sub="Address for news, change the key"><Copy label="Address for news (webhook)" v={`https://your-codesapp/webhooks/couriers/${k}/••••`} hint={bad ? 'Last call on Monday, 18:40' : `Last call ${NEWS[k]}`} /><div className="row wrap mt8" style={{ marginLeft: -10 }}><Link onClick={fix}>Change the key</Link><Link tone="stop" onClick={drop}>Disconnect</Link></div></Dev>
    </Sheet>
  );
}
export function Couriers({ open }) {
  const app = useApp(); const boss = app.role === 'owner'; const [bad, setBad] = useState(true); const [mine, setMine] = useState(MINE); const [off, setOff] = useState([]); const [ev, setEv] = useState('4');
  const fixed = () => { setBad(false); app.toast('M&P is back. 57 parcels have news'); };
  const form = (k, fix) => app.open(<CourierForm k={k} fix={fix} done={k === 'mnp' && fix ? fixed : () => { setMine((l) => (l.includes(k) ? l : [...l, k])); app.toast(`${COURIERS[k].name} is connected`); }} />);
  const drop = (k) => app.open(<ConfirmSheet title={`Disconnect ${COURIERS[k].name}?`} yes="Disconnect" onYes={() => { setMine((l) => l.filter((x) => x !== k)); app.toast(`${COURIERS[k].name} is disconnected`); }}>Parcels on the road get no news any more. Your old parcels and statements stay.</ConfirmSheet>);
  useEffect(() => { if (open === 'mnp' && !app.still) form('mnp', true); }, []);
  const rest = Object.keys(COURIERS).filter((k) => !mine.includes(k)); const on = mine.filter((k) => !off.includes(k) && !(bad && k === 'mnp')).length;
  return (
    <Page title="Couriers" sub={`${on} for new orders`}>
      {bad && boss ? <Say tone="stop" t="M&P does not let us in." s="The password expired on Monday. 57 parcels get no news, and new ones cannot be booked." action={<Btn kind="go" onClick={() => form('mnp', true)}>Type the new password</Btn>} />
        : <Say t={bad ? 'Four couriers work, M&P does not.' : `All ${mine.length} couriers work.`} s={bad ? 'Its password expired on Monday. Hina has to type the new one.' : `The last news came at ${NEWS.postex}.`} />}
      <Card title="Your couriers" sub="The switch is for new orders. Parcels on the road are not touched" pad={false}>{mine.map((k) => { const c = COURIERS[k]; const b = bad && k === 'mnp'; const T = boss ? 'button' : 'div'; return (
        <div className="su-co" key={k}><T type={boss ? 'button' : undefined} className="o" onClick={boss ? () => app.open(<CourierSheet k={k} bad={b} fix={() => form(k, true)} drop={() => drop(k)} />) : undefined}><Courier k={k} big /><span className="grow"><b>{c.name}</b>{b ? <span className="t-sm c-stop b6">Password expired</span> : <span className="t-sm muted">{MONTH[k] ? `${fmt(MONTH[k])} parcels this month` : 'No parcels yet'}</span>}</span></T>
          <Switch label={`${c.name} for new orders`} on={!off.includes(k) && !b} set={(v) => { if (b) { boss ? form(k, true) : app.toast('Hina has to type the new password first'); return; } setOff((l) => (v ? l.filter((x) => x !== k) : [...l, k])); app.toast(v ? `${c.name} takes new orders` : `${c.name} gets no new orders`, { undo: () => setOff((l) => (v ? [...l, k] : l.filter((x) => x !== k))) }); }} /></div>); })}
      </Card>
      <Card pad={false}><Row title="Courier per city" sub="3 cities would do better with another one" to="set-cities" /></Card>
      {boss && rest.length > 0 && <Card title="You can add" pad={false}>{rest.map((k) => <div className="su-co" key={k}><Courier k={k} big /><b className="grow">{COURIERS[k].name}</b><Btn size="sm" onClick={() => form(k)}>Connect</Btn></div>)}</Card>}
      {boss && <Card title="How often we ask for news"><p className="su-sent">We ask every courier again every <Val t="Ask again every" v={ev} set={(v) => { const o = ev; setEv(v); app.toast('Changed', { undo: () => setEv(o) }); }} options={[['0.5', '30 min'], ['1', 'hour'], ['2', '2 hours'], ['4', '4 hours'], ['12', '12 hours']].map(([id, label]) => ({ id, label }))} dot="." /></p><p className="t-sm muted mt8">Most of them also call us when something happens. A parcel that was tried and then stands still for a day shows up under “Stuck”.</p></Card>}
    </Page>
  );
}

/* ------------------------------------------------------ city by city */
const START = { KHI: 'postex', LHE: 'leopards', ISB: 'tcs', RWP: 'leopards', FSD: 'trax', MUX: 'leopards', PEW: 'postex', HDD: 'tcs', SKT: 'leopards', GRW: 'trax', UET: 'tcs' };
const BIG = SALES.cities.map((c) => c[0]).filter((c) => START[c]); const SMALL = ['SGI', 'BHV', 'SKZ', 'ABT'];
const N_OF = Object.fromEntries(SALES.cities.map((c) => [c[0], c[2]]));
const FULL = { ...START, ...Object.fromEntries(SMALL.map((c) => [c, bestFor(c)])) };
const gain = (c, k) => RATES[c][bestFor(c)] - RATES[c][k];
const x0 = (r) => `${((r - 55) / 40) * 100}%`;
const Strip = ({ c, k }) => <span className="su-strip" aria-hidden="true">{Object.entries(RATES[c]).map(([id, r]) => <i key={id} className={id === k ? 'on' : id === bestFor(c) ? 'best' : ''} style={{ left: x0(r), zIndex: id === k ? 2 : 1 }} />)}</span>;
function RankSheet({ c, k, pick }) {
  const app = useApp(); const [v, set] = useState(k); const list = Object.entries(RATES[c]).sort((a, b) => b[1] - a[1]); const name = COURIERS[v].name;
  return (
    <Sheet title={CITY[c]} sub={N_OF[c] ? `${N_OF[c]} orders in December` : 'A few orders a month'} flush foot={<Btn kind="go" full disabled={v === k} onClick={() => { pick(v); app.close(); }}>{v === k ? `${name} goes there today` : `Send ${CITY[c]} with ${name}`}</Btn>}>
      <p className="t-sm muted" style={{ padding: '0 18px 8px' }}>How many of 100 parcels arrive</p>
      <div role="radiogroup">{list.map(([id, r], i) => <button type="button" key={id} role="radio" aria-checked={v === id} disabled={id === 'mnp'} className={cx('su-rank', id === 'mnp' && 'offc')} onClick={() => set(id)}><Courier k={id} /><span><b className="row g8">{COURIERS[id].name}{id === k ? <Tag>Today</Tag> : i === 0 ? <Tag tone="move">Best</Tag> : id === 'mnp' ? <Tag tone="stop">Password expired</Tag> : null}</b><span className="meter" style={{ marginTop: 6 }}><i style={{ width: `${r}%` }} /></span></span><span className="code">{r}</span></button>)}</div>
      <p className="t-sm muted" style={{ padding: '12px 18px 4px' }}>From your own parcels, 3 weeks to 6 months old. Younger ones are still on the road.</p>
    </Sheet>
  );
}
function ManySheet({ pick }) {
  const app = useApp(); const [cs, setCs] = useState([]); const [k, setK] = useState('tcs'); const tg = (c) => setCs((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l, c]));
  return <Sheet title="Several cities at once" size="wide" foot={<Btn kind="go" full disabled={!cs.length} onClick={() => { pick(cs, k); app.close(); }}>{cs.length ? `Give ${cs.length} ${cs.length === 1 ? 'city' : 'cities'} to ${COURIERS[k].name}` : 'Pick the cities'}</Btn>}><div className="row wrap g8">{[...BIG, ...SMALL].map((c) => <Chip key={c} on={cs.includes(c)} onClick={() => tg(c)}>{CITY[c]}</Chip>)}</div><Options cols value={k} onChange={setK} options={MINE.filter((id) => id !== 'mnp').map((id) => ({ id, label: COURIERS[id].name }))} /></Sheet>;
}
export function Cities() {
  const app = useApp(); const [map, setMap] = useState(FULL); const [auto, setAuto] = useState(false); const [all, setAll] = useState(false);
  const real = auto ? Object.fromEntries(Object.keys(FULL).map((c) => [c, bestFor(c)])) : map;
  const worth = BIG.filter((c) => gain(c, real[c]) >= 5); const more = Math.round(worth.reduce((a, c) => a + (N_OF[c] * 31 * gain(c, real[c])) / 1600, 0));
  const put = (x, t) => { const o = map; const wasAuto = auto; if (auto) setMap({ ...real, ...x }); else setMap((m) => ({ ...m, ...x })); setAuto(false); app.toast(t, { undo: () => { setMap(o); setAuto(wasAuto); } }); };
  const one = (c) => app.open(<RankSheet c={c} k={real[c]} pick={(k) => put({ [c]: k }, `${CITY[c]} goes with ${COURIERS[k].name}`)} />);
  const list = all ? [...BIG, ...SMALL] : BIG; const ordered = app.wide ? [...BIG, ...SMALL] : [...list].sort((a, b) => worth.includes(b) - worth.includes(a));
  const lock = () => app.toast('M&P cannot be booked, its password expired', { to: 'set-couriers', toLabel: 'Fix it' });
  const menu = () => app.open(<ActionSheet title="Courier per city" items={[{ label: 'Change several at once', icon: MapPin, onClick: () => setTimeout(() => app.open(<ManySheet pick={(cs, k) => put(Object.fromEntries(cs.map((c) => [c, k])), `${cs.length} cities go with ${COURIERS[k].name}`)} />), 0) }, { label: 'Read from Excel', icon: Upload, onClick: () => app.note('File') }, { label: 'Save as Excel', icon: Download, onClick: () => app.note('Download') }]} />);
  return (
    <Page title="Courier per city" sub="Who brings what where" className="su-broad" actions={<IconBtn icon={MoreVertical} label="More" onClick={menu} />}
      foot={worth.length ? <Btn kind="go" full onClick={() => put(Object.fromEntries(worth.map((c) => [c, bestFor(c)])), `${worth.length} cities changed`)}>Change {worth.length === 1 ? CITY[worth[0]] : `${worth.length} cities`} to the best courier</Btn> : null}>
      <Say t={worth.length ? `${worth.length} ${worth.length === 1 ? 'city' : 'cities'} would do better with another courier.` : auto ? 'Every city goes with its best courier.' : 'No city needs a change.'} s={worth.length ? `About ${more} more parcels a month would arrive instead of coming back.` : auto ? 'We look again every Monday and tell you when one changes.' : 'What is left differs by 3 of 100 parcels or less.'} />
      <Card pad={false}><Toggle title="Always the best one" sub="Changes by itself when a courier gets better. Off: you choose" on={auto} set={(v) => { setAuto(v); app.toast(v ? 'The best courier, always' : 'You choose again', { undo: () => setAuto(!v) }); }} /></Card>
      {app.wide ? (
        <Card title="Parcels that arrive, of 100" sub="Framed: who goes there today. Underlined: the best" pad={false} link={<Link onClick={() => menu()}>Several at once</Link>}>
          <table className="su-grid"><thead><tr><th>City</th><th style={{ textAlign: 'right' }}>Orders</th>{MINE.map((k) => <th key={k} className={k === 'mnp' ? 'offc' : ''}><Courier k={k} /></th>)}</tr></thead><tbody>{ordered.map((c) => <tr key={c}><td className="c"><span className="code">{c}</span><span className={worth.includes(c) ? 'b7' : ''}>{CITY[c]}</span></td><td className="c num" style={{ textAlign: 'right' }}>{N_OF[c] || 'few'}</td>{MINE.map((k) => { const r = RATES[c][k]; if (k === 'mnp') return <td key={k}><button type="button" className="offc" aria-label={`M&P, password expired, ${r} of 100`} onClick={lock}>{r}</button></td>; return <td key={k}><button type="button" aria-pressed={real[c] === k} aria-label={`${CITY[c]} with ${COURIERS[k].name}, ${r} of 100`} className={bestFor(c) === k ? 'best' : ''} style={{ '--s': Math.max(0, (r - 56) * 1.25) }} onClick={() => (real[c] === k ? app.toast(`${COURIERS[k].name} goes there today`) : put({ [c]: k }, `${CITY[c]} goes with ${COURIERS[k].name}`))}>{r}</button></td>; })}</tr>)}</tbody></table>
          <p className="t-sm muted su-tail">Tap a number to send that city with that courier. From your own parcels, 3 weeks to 6 months old.</p>
        </Card>
      ) : (
        <Card pad={false}>
          <div className="su-key" style={{ padding: '13px 16px 7px' }}><span><i className="a" />Today</span><span><i style={{ boxShadow: 'inset 0 0 0 3px var(--move)' }} />Better</span><span><i className="z" />Others</span><span className="muted">further right, more arrive</span></div>
          {ordered.map((c) => { const k = real[c]; const w = worth.includes(c); return <button type="button" className="su-city" key={c} onClick={() => one(c)}><span className="code">{c}</span><span className="cut"><b>{COURIERS[k].name}</b> <span className="muted">{CITY[c]}</span></span><span className="row g8">{w && <Tag tone="move">{COURIERS[bestFor(c)].name} +{gain(c, k)}</Tag>}<span className="code">{RATES[c][k]}</span></span><Strip c={c} k={k} /></button>; })}
          <div className="li" style={{ paddingLeft: 6 }}><Link onClick={() => setAll(!all)}>{all ? 'Hide smaller cities' : '4 smaller cities, all with their best one'}</Link></div>
        </Card>
      )}
      <Note tone="stop" action={<Btn size="sm" to="set-couriers">Fix it</Btn>}><b>M&P is grey.</b> Its password expired on Monday, so no city can go with it.</Note>
    </Page>
  );
}

/* ------------------------------------------------------------- stock */
const PLACES = [{ id: 'w', t: 'Warehouse', s: 'Shelves A to E, 11 products', shops: 'Meher Lane, Meher Kids' }, { id: 'o', t: 'Main office', s: 'A shelf for gifts and lamps, 1 product', shops: 'Meher Lane' }];
export function Stock() {
  const app = useApp(); const p = prod('shawl'); const [list, setList] = useState(PLACES); const [zero, setZero] = useState('stop');
  const [on, setOn] = useState({ back: true, ads: true, wait: true, draft: false, daily: true });
  const d = useDraft({ hold: 'all', low: 7, cover: 30, check: 60, ship: 'w' });
  const V = (k, t, options, dot) => <Val t={t} v={d.v[k]} isNew={d.v[k] !== d.saved[k]} set={(x) => d.set({ [k]: x })} options={options} dot={dot} />;
  const held = d.v.hold === 'all' ? p.held : 5; const free = p.on - held;
  const tg = (k, a, b) => (v) => { setOn((o) => ({ ...o, [k]: v })); app.toast(v ? a : b, { undo: () => setOn((o) => ({ ...o, [k]: !v })) }); };
  return (
    <Page title="Stock rules" sub={`${list.length} places, 12 products`} foot={d.bar}>
      <Say t={`Your shops show ${free} shawls, not ${p.on}.`} s={`${held} are kept for orders that still have to leave. So nobody buys what is already sold.`}><div className="su-shelf" aria-hidden="true"><i className="free" style={{ flex: free }}>{free}</i><i className="held" style={{ flex: held + 4 }}>{held}</i></div><div className="row between t-sm muted"><span>Both shops can sell</span><span>Kept</span></div></Say>
      <Card title="On the shelf">
        <p className="su-sent">We keep stock for {V('hold', 'Keep stock for', [{ id: 'all', label: 'every order', sub: 'Safest' }, { id: 'yes', label: 'confirmed orders', sub: 'More to sell, but two people may want the last one' }], '.')}</p><p className="t-sm muted">A booked parcel takes it off the shelf, the oldest delivery first.</p>
        <p className="su-sent">New parcels leave from the {V('ship', 'Parcels leave from', list.map((x) => ({ id: x.id, label: x.t.toLowerCase() })), '.')} We compare with your shops every {V('check', 'Compare every', [{ id: 30, label: '30 min' }, { id: 60, label: 'hour' }, { id: 360, label: '6 hours' }], '.')}</p>
      </Card>
      <Card title="When the last one is gone"><Options value={zero} onChange={(v) => { const o = zero; setZero(v); app.toast('Changed for all products', { undo: () => setZero(o) }); }} options={[{ id: 'stop', label: 'Stop selling', sub: 'Your shops show “sold out”' }, { id: 'go', label: 'Keep selling', sub: 'You get a list of what you owe' }]} /></Card>
      <Card title="Before it is gone" pad={false}>
        <p className="su-sent in">Something is low when it lasts less than {V('low', 'Low when it lasts less than', [3, 5, 7, 10, 14].map((n) => ({ id: n, label: `${n} days` })))} longer than the supplier needs. An order brings enough for {V('cover', 'Order enough for', [15, 30, 45, 60].map((n) => ({ id: n, label: `${n} days` })), '.')}</p>
        <Toggle title="Warn me about ads for sold out things" sub="Canvas tote is sold out, no ad shows it" on={on.ads} set={tg('ads', 'You get a warning', 'No warning')} />
        <Toggle title="Write orders to suppliers by itself" sub="As a draft on Monday. Nothing is sent without you" on={on.draft} set={tg('draft', 'Drafts every Monday', 'No drafts')} />
        <Toggle title="A list every morning" sub="9:00, what is low and what is gone" on={on.daily} set={tg('daily', 'Every morning at 9:00', 'No list')} />
      </Card>
      <Card title="When it comes back" pad={false}>
        <Toggle title="Returns go back on the shelf" sub="The moment somebody scans them" on={on.back} set={tg('back', 'Returns go back on the shelf', 'You add returns by hand')} />
        <Toggle title="Tell people who waited" sub="“Back in stock” on WhatsApp" on={on.wait} set={tg('wait', 'They get a message', 'Nobody is told')} />
      </Card>
      <Card title="Places" pad={false}>{list.map((x) => <Row key={x.id} lead={<span className="alr"><Warehouse size={21} /></span>} wrap title={x.t} sub={`${x.s}. For ${x.shops}`} to="transfers" />)}<div className="li"><Btn size="sm" icon={Plus} onClick={() => app.open(<PlaceSheet add={(t) => { setList((l) => [...l, { id: `p${l.length}`, t, s: 'Empty', shops: 'both shops' }]); app.toast(`${t} is added`); }} />)}>Add a place</Btn></div></Card>
    </Page>
  );
}
function PlaceSheet({ add }) {
  const app = useApp(); const [t, setT] = useState(''); const [s, setS] = useState('both');
  return <Sheet title="Add a place" foot={<Btn kind="go" full disabled={t.length < 2} onClick={() => { app.close(); add(t); }}>{t.length < 2 ? 'Type a name' : `Add ${t}`}</Btn>}><Field label="Name" value={t} onChange={setT} placeholder="Shop in Liberty" /><Choose label="Sells for" value={s} onChange={setS} options={[{ id: 'both', label: 'Both shops' }, { id: 'lane', label: 'Meher Lane' }, { id: 'kids', label: 'Meher Kids' }]} hint="Their stock counts together with the other places" /></Sheet>;
}
