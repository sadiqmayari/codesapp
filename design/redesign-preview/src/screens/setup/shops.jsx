/* Shops, connecting one, other apps, and what developers get. */
import { useState } from 'react';
import { CreditCard, Ghost, MoreVertical, Plus, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { ActionSheet, Btn, Card, Channel, Checks, Chips, Choose, ConfirmSheet, Field, IconBtn, Link, Mark, Note, Options, Row, Sheet, Tag, Tick, Wizard, useApp } from '../../kit/index.jsx';
import { SALES } from '../../data/facts.js';
import { Can, Copy, Dev, Live, Page, Plate, Say, cx } from './bits.jsx';

/* ------------------------------------------------------------- shops */
const SHOPS = [
  { id: 'lane', n: 'Meher Lane', on: 'Shopify', url: 'meherlane.example', last: '12:34', o: 1562, can: [['Read orders', 1], ['Make and change orders', 1], ['Stock and prices', 1], ['Customers', 1]], key: 'Renews itself every day' },
  { id: 'kids', n: 'Meher Kids', on: 'WooCommerce', url: 'meherkids.example', last: '11:58', o: SALES.orders - 1562, can: [['Read orders', 1], ['Make and change orders', 1], ['Stock and prices', 1], ['Customers', 0]], key: 'Never ends' },
];
function ShopSheet({ x, drop }) {
  const app = useApp(); const [n, setN] = useState(x.n); const no = x.can.find((c) => !c[1]);
  return (
    <Sheet title={x.n} sub={`${x.on}, ${x.url}`} side="right" foot={<Btn kind="ink" full onClick={() => { app.close(); app.toast('Saved'); }}>Save</Btn>}>
      <Field label="Name your team sees" value={n} onChange={setN} />
      <div><span className="lbl">What CodesApp may do there</span><Card pad={false} className="p0"><div className="su-cans" style={{ flexDirection: 'column', gap: 9 }}>{x.can.map(([t, y]) => <Can key={t} ok={!!y}>{t}{y ? '' : ': not allowed'}</Can>)}</div></Card></div>
      {no && <Note action={<Btn size="sm" to="set-store-connect">Allow it</Btn>}>Without customers, the names and cities of Meher Kids come from the order only.</Note>}
      <Choose label="Its stock lies in" value="w" options={[{ id: 'w', label: 'Warehouse' }, { id: 'o', label: 'Main office' }]} />
      <div className="row wrap" style={{ marginLeft: -10 }}><Link icon={RefreshCw} onClick={() => { app.close(); app.toast(`${x.n} answers. 0 orders were missing`); }}>Look for missing orders</Link></div>
      <Dev sub="Keys, version, remove"><Copy label="Key" v={x.id === 'lane' ? 'shpat_••••••••2f9' : 'ck_••••••••81c'} hint={x.key} /><Copy label="Address for orders (webhook)" v="https://your-codesapp/shop/orders/••••" hint={`Last call ${x.last}`} /><div style={{ marginLeft: -10 }}><Link tone="stop" onClick={drop}>Remove this shop</Link></div></Dev>
    </Sheet>
  );
}
export function Stores() {
  const app = useApp(); const [list, set] = useState(SHOPS); const [to, setTo] = useState('num');
  const drop = (x) => app.open(<ConfirmSheet title={`Remove ${x.n}?`} yes="Remove the shop" onYes={() => { set((l) => l.filter((y) => y.id !== x.id)); app.toast(`${x.n} is removed`); }}>New orders of {x.n} no longer arrive here. Its old orders, parcels and money stay.</ConfirmSheet>);
  return (
    <Page title="Shops" sub={`${list.length} connected`} foot={<Btn kind="ink" full icon={Plus} to="set-store-connect">Add a shop</Btn>}>
      <Say t={list.length === 2 ? 'Both shops send their orders.' : 'Your shop sends its orders.'} s="Your plan has room for one more." />
      <div className={list.length > 1 ? 'w2' : 'stack'}>{list.map((x) => (
        <button type="button" key={x.id} className="card su-num" onClick={() => app.open(<ShopSheet x={x} drop={() => drop(x)} />)}>
          <span className="row g12"><Channel k={x.id === 'lane' ? 'shopify' : 'woo'} size={44} /><span className="grow"><b className="t-lg b8" style={{ display: 'block', lineHeight: 1.2 }}>{x.n}</b><span className="t-sm muted">{x.on}</span></span><Live>Works</Live></span>
          <dl><div><dt>Last order</dt><dd>Today {x.last}</dd></div><div><dt>In December</dt><dd>{x.o.toLocaleString('en-US')} orders</dd></div></dl>
          <span className="su-cans" style={{ marginTop: 13 }}>{x.can.map(([t, y]) => <Can key={t} ok={!!y}>{t}</Can>)}</span>
        </button>))}</div>
      {list.length > 1 && <Card title="Orders your team makes in a chat go to"><Options value={to} onChange={(v) => { const o = to; setTo(v); app.toast('Changed', { undo: () => setTo(o) }); }} options={[{ id: 'num', label: 'The shop of that number', sub: '0300 is Meher Lane, 0311 is Meher Kids' }, { id: 'lane', label: 'Always Meher Lane' }, { id: 'ask', label: 'Ask every time' }]} /></Card>}
      <Card pad={false}><Row title="Products and stock" sub="3 products are in both shops" to="stock" /><Row title="Left carts" sub="Both shops tell us about them" to="set-abandoned" /></Card>
    </Page>
  );
}

/* --------------------------------------------------- connect a shop */
/** A browser window, drawn. `press` is the thing to click. */
const Win = ({ url, menu, at, title, press, lines = 2 }) => (
  <div className="su-win" role="img" aria-label={`In ${url}: open ${at}, then press ${press}`}><header><i /><i /><i /><span>{url}</span></header><div><ul>{menu.map((m) => <li key={m} className={m === at ? 'hit1' : ''}>{m}</li>)}</ul><section><b>{title}</b>{Array.from({ length: lines }, (_, i) => <u key={i} />)}<span className="press">{press}</span></section></div></div>
);
const HOW = {
  shopify: { l: 'Shopify', ph: 'yourshop.myshopify.com', a: 'Client ID', b: 'Secret',
    one: <><p>In Shopify, open <b>Settings</b>, then <b>Apps</b>. Press <b>Develop apps</b>.</p><Win url="admin.shopify.com" menu={['Home', 'Orders', 'Products', 'Settings']} at="Settings" title="Apps" press="Develop apps" /><p>Press <b>Create an app</b> and call it CodesApp.</p></>,
    tick: ['Orders: read and write', 'Products and stock: read and write', 'Customers: read and write'], win: <Win url="CodesApp, your new app" menu={['Overview', 'Access', 'Keys']} at="Access" title="What may it do?" press="Save" />,
    key: <Win url="CodesApp, your new app" menu={['Overview', 'Access', 'Keys']} at="Keys" title="Client ID and secret" press="Copy" /> },
  woo: { l: 'WooCommerce', ph: 'yourshop.pk', a: 'Consumer key', b: 'Consumer secret',
    one: <><p>In WordPress, open <b>WooCommerce</b>, then <b>Settings</b>, then <b>Advanced</b>.</p><Win url="yourshop.pk/wp-admin" menu={['Dashboard', 'WooCommerce', 'Products', 'Users']} at="WooCommerce" title="Advanced, REST API" press="Add key" /></>,
    tick: ['Description: CodesApp', 'User: you', 'Permissions: Read/Write'], win: <Win url="yourshop.pk/wp-admin" menu={['Dashboard', 'WooCommerce', 'Products', 'Users']} at="WooCommerce" title="Key details" press="Generate key" />,
    key: <Win url="yourshop.pk/wp-admin" menu={['Dashboard', 'WooCommerce', 'Products', 'Users']} at="WooCommerce" title="Key details" press="Copy" /> },
};
export function StoreConnect() {
  const app = useApp(); const [k, setK] = useState('shopify'); const [f, setF] = useState({ n: '', url: '', a: '', b: '' }); const [t, setT] = useState([]); const [st, setSt] = useState(0); const h = HOW[k];
  const s = (x) => (v) => { setF((o) => ({ ...o, [x]: v })); setSt(0); };
  const test = () => { setSt(1); setTimeout(() => setSt(2), app.still ? 0 : 1200); };
  return (
    <Wizard title="Add a shop" finish="Show my shops" onFinish={() => { app.go('set-stores', {}, { replace: true }); app.toast(`${f.n || 'Your shop'} is connected`); }} steps={[
      { title: 'Which shop?', ok: f.n.length > 1 && f.url.length > 3, why: f.n.length > 1 ? 'Type the address' : 'Type a name and the address', body: <><Options value={k} onChange={(v) => { setK(v); setT([]); }} options={[{ id: 'shopify', label: 'Shopify', sub: 'About 4 minutes', lead: <Channel k="shopify" size={44} /> }, { id: 'woo', label: 'WooCommerce', sub: 'WordPress, about 3 minutes', lead: <Channel k="woo" size={44} /> }]} /><Field label="Name your team sees" value={f.n} onChange={s('n')} placeholder="Meher Home" /><Field label="Address of the shop" value={f.url} onChange={s('url')} placeholder={h.ph} /></> },
      { title: `Open ${h.l}`, next: 'Done, next', body: <Card className="su-how"><div className="stack">{h.one}</div></Card> },
      { title: 'Say what it may do', ok: t.length === 3, why: `Tick all three in ${h.l}`, body: <Card><div className="stack">{h.win}<div>{h.tick.map((x, i) => <button type="button" key={x} className="li" style={{ paddingInline: 0 }} onClick={() => setT((l) => (l.includes(i) ? l.filter((y) => y !== i) : [...l, i]))}><Tick label={x} on={t.includes(i)} set={() => setT((l) => (l.includes(i) ? l.filter((y) => y !== i) : [...l, i]))} /><span className="grow b6">{x}</span></button>)}</div></div></Card> },
      { title: 'Copy two codes', ok: f.a.length > 3 && f.b.length > 3, why: f.a.length > 3 ? `Paste the ${h.b.toLowerCase()}` : `Paste the ${h.a}`, body: <><Card><div className="stack">{h.key}<Field label={h.a} value={f.a} onChange={s('a')} placeholder="Paste it here" /><Field label={h.b} value={f.b} onChange={s('b')} type="password" placeholder="Paste it here" /></div></Card><Note icon={ShieldCheck}>We lock both away. Nobody can read them later.</Note></> },
      { title: 'Try it', ok: st === 2, why: st ? 'One moment' : 'Run the test first', body: <Card><Checks items={[{ t: `${h.l} lets us in`, done: st === 2, now: st < 2, action: st < 2 && <Btn kind="ink" busy={st === 1} onClick={test}>{st ? 'Asking your shop' : 'Run the test'}</Btn> }, { t: 'All three permissions are there', done: st === 2 }, { t: st === 2 ? '212 orders and 38 products found' : 'Orders and products come over', s: st === 2 ? 'The last 60 days load now' : null, done: st === 2 }, { t: 'New orders ring here at once', done: st === 2 }]} /></Card> },
    ]} />
  );
}

/* -------------------------------------------------------- other apps */
const M = ({ k, t }) => (k ? <Channel k={k} size={44} /> : <Plate>{t}</Plate>);
const APPS = [
  { id: 'shopify', n: 'Shopify', k: 'shopify', s: 'Orders, products and stock of Meher Lane', on: 1, last: 'Last order 12:34', to: 'set-stores' },
  { id: 'woo', n: 'WooCommerce', k: 'woo', s: 'Orders, products and stock of Meher Kids', on: 1, last: 'Last order 11:58', to: 'set-stores' },
  { id: 'drive', n: 'Google Drive', k: 'drive', s: 'Keeps every photo and video of Content', on: 1, last: 'Last file Tue 15 Dec, 1.2 GB used', can: ['Make one folder called CodesApp', 'Put your photos and videos in it'], not: 'It cannot see any other file of yours.' },
  { id: 'meta', n: 'Meta ads', k: 'fp', s: 'What ads cost and what they sell', on: 1, last: 'Spend read at 12:20', can: ['Read what ads cost', 'Change budgets when you press Publish'], not: 'Nothing on your ads changes by itself.', to: 'ads-connect' },
  { id: 'tt', n: 'TikTok', k: 'tt', s: 'Ads and comments under them', on: 1, last: 'Comment read at 12:31', can: ['Read what ads cost', 'Answer and hide comments'], not: 'It cannot post in your name.' },
  { id: 'gg', n: 'Google Ads', k: 'gg', s: 'Search and shopping ads beside the others', on: 1, last: 'Spend read at 12:20', can: ['Read what ads cost', 'Change budgets when you press Publish'], not: 'It does not see your Gmail.' },
  { id: 'pf', n: 'PayFast', t: <CreditCard size={23} />, s: 'Matches card payouts with your orders', on: 1, last: 'Last payout Mon 14 Dec', can: ['Read payouts and their fees'], not: 'It cannot move money.' },
  { id: 'yt', n: 'YouTube', k: 'yt', s: 'Views and comments of your videos', on: 1, last: 'Comment read at 12:34', can: ['Read views', 'Answer and hide comments'], not: 'It cannot delete a video.' },
  { id: 'snap', n: 'Snapchat', t: <Ghost size={23} />, s: 'What ads cost there, beside the others', can: ['Read what ads cost'], not: 'It cannot post or write in your name.' },
];
function AppSheet({ x, on, flip }) {
  const app = useApp(); const [busy, setBusy] = useState(false);
  const go = () => { setBusy(true); setTimeout(() => { app.close(); flip(); }, app.still ? 0 : 1000); };
  return (
    <Sheet title={x.n} sub={on ? x.last || 'Connected just now' : x.s} lead={<M {...x} />} foot={on ? <Btn kind="stop" full onClick={() => app.open(<ConfirmSheet title={`Disconnect ${x.n}?`} yes="Disconnect" onYes={flip}>Nothing new comes in. What is already here stays.</ConfirmSheet>)}>Disconnect</Btn> : <Btn kind="go" full busy={busy} onClick={go}>{busy ? 'Waiting for your yes' : `Connect ${x.n}`}</Btn>}>
      <div><span className="lbl">CodesApp may</span><div className="su-cans" style={{ flexDirection: 'column', gap: 9 }}>{(x.can || []).map((t) => <Can key={t}>{t}</Can>)}</div></div>
      <Note icon={ShieldCheck}>{x.not} {on ? '' : 'You sign in on their page, we never see the password.'}</Note>
      {on && x.to && <div style={{ marginLeft: -10 }}><Link to={x.to}>Accounts and details</Link></div>}
    </Sheet>
  );
}
export function Connections() {
  const app = useApp(); const [on, setOn] = useState(APPS.filter((x) => x.on).map((x) => x.id)); const a = APPS.filter((x) => on.includes(x.id)); const b = APPS.filter((x) => !on.includes(x.id));
  const flip = (x) => () => { const y = on.includes(x.id); setOn((l) => (y ? l.filter((i) => i !== x.id) : [...l, x.id])); app.toast(y ? `${x.n} is disconnected` : `${x.n} is connected`); };
  const open = (x) => (x.to === 'set-stores' ? app.go('set-stores', {}, { push: true }) : app.open(<AppSheet x={x} on={on.includes(x.id)} flip={flip(x)} />));
  return (
    <Page title="Connected apps" sub="Other services that work with CodesApp">
      <Say t={`${a.length} apps are connected, all of them work.`} s="WhatsApp, Facebook and couriers have their own pages." />
      <section className="card su-wire" aria-label="Connected apps">
        <div className="su-hub"><Mark size={34} /><b>CodesApp</b></div>
        {[...a, ...b].map((x) => { const yes = on.includes(x.id); return (
          <button type="button" key={x.id} className={cx('su-w', yes && 'on')} onClick={() => open(x)}><i aria-hidden="true" /><M {...x} /><span className="grow"><b>{x.n}</b><span className="t-sm muted">{x.s}</span>{yes ? <span className="t-sm"><Live>{x.last || 'Connected just now'}</Live></span> : <span className="t-sm b7">Connect</span>}</span></button>); })}
      </section>
      <Card pad={false}><Row title="Something of your own" sub="A developer can listen to what happens here" to="set-webhooks" /></Card>
    </Page>
  );
}

/* ---------------------------------------------------------- webhooks */
const EV = [['message.received', 'A customer writes'], ['message.sent', 'You answer'], ['message.failed', 'A message did not arrive'], ['contact.created', 'A new customer'], ['order.confirmed', 'An order is confirmed'], ['template.approved', 'Meta approves a message'], ['lead.qualified', 'The AI found a buyer'], ['inventory.low', 'Something runs low'], ['inventory.out', 'Something is sold out'], ['inventory.back_in_stock', 'Something is back']];
const word = (e) => EV.find((x) => x[0] === e)[1];
const HOOKS = [{ id: 'a', n: 'Stock sheet', url: 'https://sheet.meherlane.example/in/stock', ev: ['inventory.low', 'inventory.out', 'inventory.back_in_stock'], on: true }, { id: 'b', n: 'Accounts program', url: 'https://books.meherlane.example/codesapp', ev: ['order.confirmed', 'contact.created'], on: true }];
const LOG = [{ id: 1, h: 'b', e: 'order.confirmed', w: 'Order #61676', at: '10:42', ok: false, code: 500, tries: 3, ans: 'Internal error: table orders is locked' }, { id: 2, h: 'b', e: 'order.confirmed', w: 'Order #61670', at: '9:15', ok: true, code: 200, tries: 1 }, { id: 3, h: 'a', e: 'inventory.out', w: 'Canvas tote', at: '8:51', ok: true, code: 200, tries: 1 }, { id: 4, h: 'b', e: 'contact.created', w: 'Hania W.', at: 'Yesterday', ok: true, code: 200, tries: 2 }, { id: 5, h: 'a', e: 'inventory.low', w: 'Stoneware mug', at: 'Yesterday', ok: true, code: 200, tries: 1 }];
const LogSheet = ({ x, again }) => { const app = useApp(); return (
  <Sheet title={word(x.e)} sub={`${x.w}, ${x.at}`} side="right" foot={<Btn kind={x.ok ? 'line' : 'go'} full icon={RefreshCw} onClick={() => { app.close(); again(); }}>Send again</Btn>}>
    <Note tone={x.ok ? 'go' : 'stop'}>{x.ok ? `Arrived. The other side said “${x.code}, fine”.` : `Tried ${x.tries} times. The other side answered with an error, so the fault is there and not here.`}</Note>
    <div><span className="lbl">What we sent</span><pre className="su-pre">{`{\n  "event": "${x.e}",\n  "about": "${x.w}",\n  "shop": "Meher Lane",\n  "time": "2026-12-16T${x.at.length < 6 ? x.at.padStart(5, '0') : '16:20'}"\n}`}</pre></div>
    <div><span className="lbl">What came back</span><pre className="su-pre">{`${x.code}\n${x.ans || 'ok'}`}</pre></div>
  </Sheet>); };
function HookSheet({ h, save }) {
  const app = useApp(); const [u, setU] = useState(h?.url || ''); const [n, setN] = useState(h?.n || ''); const [ev, setEv] = useState(h?.ev || []); const ok = /^https:\/\/.+\..+/.test(u); const tg = (e) => setEv((l) => (l.includes(e) ? l.filter((x) => x !== e) : [...l, e]));
  return (
    <Sheet title={h ? h.n : 'New address'} sub="We call it when something happens" side="right" foot={<Btn kind="go" full disabled={!ok || !ev.length} onClick={() => { app.close(); save({ url: u, n: n || 'New address', ev }); }}>{!ok ? 'The address starts with https://' : !ev.length ? 'Pick what to send' : `Send ${ev.length} ${ev.length === 1 ? 'thing' : 'things'} there`}</Btn>}>
      <Field label="Name" value={n} onChange={setN} placeholder="Accounts program" /><Field label="Address" value={u} onChange={setU} placeholder="https://" /><Field label="Secret word (optional)" value={h ? '••••••••' : ''} hint="We sign each call with it, so nobody can fake one" />
      <div><span className="lbl">Tell it when</span><div style={{ margin: '0 -18px' }}>{EV.map(([e, t]) => <button type="button" className="li" key={e} onClick={() => tg(e)}><Tick label={t} on={ev.includes(e)} set={() => tg(e)} /><span className="grow"><span className="li-t" style={{ display: 'block' }}>{t}</span><code className="t-sm muted">{e}</code></span></button>)}</div></div>
    </Sheet>
  );
}
export function Webhooks() {
  const app = useApp(); const [hooks, setHooks] = useState(HOOKS); const [log, setLog] = useState(LOG); const [f, setF] = useState('all');
  const bad = log.filter((x) => !x.ok); const again = (x) => { setLog((l) => l.map((y) => (y.id === x.id ? { ...y, ok: true, code: 200, tries: y.tries + 1, at: '12:40', ans: null } : y))); app.toast('Sent again, it arrived'); };
  const put = (id) => (v) => { setHooks((l) => (id ? l.map((h) => (h.id === id ? { ...h, ...v } : h)) : [...l, { id: `n${l.length}`, on: true, ...v }])); app.toast('Saved'); };
  const menu = (h) => app.open(<ActionSheet title={h.n} items={[{ label: 'Send a test', icon: Send, onClick: () => app.toast('The test arrived') }, { label: 'Change', sub: 'Address and what is sent', onClick: () => setTimeout(() => app.open(<HookSheet h={h} save={put(h.id)} />), 0) }, { label: h.on ? 'Pause' : 'Start again', onClick: () => { setHooks((l) => l.map((x) => (x.id === h.id ? { ...x, on: !x.on } : x))); app.toast(h.on ? `${h.n} is paused` : `${h.n} works again`); } }, { label: 'Delete', tone: 'stop', onClick: () => { const o = hooks; setHooks((l) => l.filter((x) => x.id !== h.id)); app.toast(`${h.n} is deleted`, { undo: () => setHooks(o) }); } }]} />);
  const show = log.filter((x) => f === 'all' || (f === 'bad' ? !x.ok : x.h === f));
  return (
    <Page title="Webhooks" sub="For developers: CodesApp calls your program" foot={<Btn kind="ink" full icon={Plus} onClick={() => app.open(<HookSheet save={put()} />)}>Add an address</Btn>}>
      {bad.length ? <Say tone="stop" t={`${bad.length} call did not arrive.`} s={`${hooks.find((h) => h.id === bad[0].h)?.n || 'One address'} answered with an error at ${bad[0].at}, for order #61676.`} action={<><Btn kind="go" icon={RefreshCw} onClick={() => again(bad[0])}>Send it again</Btn><Btn onClick={() => app.open(<LogSheet x={bad[0]} again={() => again(bad[0])} />)}>What went wrong</Btn></>} />
        : <Say t="Every call arrived." s="148 calls in the last 7 days." />}
      <Card title="Addresses" pad={false}>{hooks.map((h) => <div className="li" key={h.id} style={{ alignItems: 'flex-start', paddingBlock: 14 }}><span className="grow"><span className="row g8 wrap"><b className="li-t">{h.n}</b>{h.on ? bad.some((x) => x.h === h.id) ? <Live tone="stop">1 failed</Live> : <Live>Works</Live> : <Live tone="off">Paused</Live>}</span><code className="su-code muted" style={{ display: 'block', margin: '3px 0 8px' }}>{h.url}</code><span className="row wrap" style={{ gap: 6 }}>{h.ev.map((e) => <Tag key={e}>{word(e)}</Tag>)}</span></span><IconBtn icon={MoreVertical} label={`More for ${h.n}`} onClick={() => menu(h)} /></div>)}</Card>
      <Card title="Last calls" pad={false}>
        <div style={{ padding: '0 12px 8px' }}><Chips value={f} onChange={setF} items={[{ id: 'all', label: 'All' }, { id: 'bad', label: 'Failed', n: bad.length || undefined }, ...hooks.map((h) => ({ id: h.id, label: h.n }))]} /></div>
        {show.map((x) => <Row key={x.id} title={word(x.e)} sub={`${x.w}, ${x.at}`} trail={x.ok ? <Live>Arrived</Live> : <Tag tone="stop">Failed, {x.code}</Tag>} onClick={() => app.open(<LogSheet x={x} again={() => again(x)} />)} />)}
        {!show.length && <p className={cx('muted su-tail')} style={{ paddingTop: 6 }}>Nothing here. That is good.</p>}
      </Card>
    </Page>
  );
}
