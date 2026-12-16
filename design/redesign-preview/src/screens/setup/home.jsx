/* Settings home, the first days of a new shop, and connecting WhatsApp for the first time. */
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Check, ChevronLeft, MapPinned, MessageCircle, Package, ScanLine, ShieldCheck, ShoppingBag, Smartphone, Truck, Upload, UserPlus, Users, X } from 'lucide-react';
import { Btn, Card, Channel, Checks, Courier, Empty, Field, IconBtn, Link, Logo, Note, Options, Row, Screen, Search, Wizard, useApp } from '../../kit/index.jsx';
import { COURIERS } from '../../data/shop.js';
import { SETTINGS, SetNav, settingItem } from './frame.jsx';
import { Copy, Live } from './bits.jsx';

/* ------------------------------------------------------------ settings */
/* Who sees what. The owner sees everything. */
const YOU = ['set-profile', 'set-security', 'set-notify'];
const MAY = { agent: [...YOU, 'set-knowledge'], desk: YOU, dispatch: [...YOU, 'set-couriers', 'set-cities'], packer: YOU, finance: YOU, hr: [...YOU, 'people', 'roles', 'team-rules'], content: YOU };
/* Words people type that are not on the row. */
const WORDS = {
  'set-profile': 'name photo language urdu dark mode signature', 'set-security': 'password 2fa two step code devices logout', 'set-notify': 'notification sound quiet hours ring',
  'set-business': 'logo time zone timezone currency agency animation', people: 'staff team member suspend', roles: 'rights permission access', 'team-rules': 'salary late overtime gps wifi holiday check in', 'set-competition': 'leaderboard badges score',
  plan: 'billing invoice subscription', 'set-whatsapp': 'number meta webhook token quality', 'set-calling': 'phone ring sip voice', 'set-meta': 'messenger comments page ig', 'set-tickets': 'complaint sla auto close',
  'set-stores': 'shopify woocommerce store', 'set-confirm': 'cod confirm cancel tag', 'set-delivery': 'shipped out for delivery message', 'set-abandoned': 'cart checkout recovery', 'set-tracking': 'link handle parcel page',
  'set-couriers': 'm&p tcs leopards postex trax rocket dex api', 'set-cities': 'routing city best courier', 'set-stock': 'inventory location low reorder', 'set-connections': 'google drive tiktok payfast integration', 'set-webhooks': 'api developer endpoint',
  'set-ai': 'bot auto reply', 'set-knowledge': 'faq policy', bots: 'keyword auto',
};
const FIX = [
  { id: 'mnp', t: 'M&P does not let us in', s: 'The password expired on Monday. 57 parcels get no news.', b: 'Type the new password', to: 'set-couriers', p: { open: 'mnp' } },
  { id: 'ig', t: 'Instagram comments stopped', s: 'Meher Lane took back one permission yesterday.', b: 'Give it back', to: 'set-meta' },
];
const CHANGED = [['Saad turned on “Comes today” messages', 'Yesterday, 17:20', 'set-delivery'], ['You changed the late limit to 15 min', 'Mon 14 Dec', 'team-rules'], ['Adeel gave Hyderabad to TCS', 'Sat 12 Dec', 'set-cities']];
const NOW = [
  ['set-confirm', 'New orders get a WhatsApp message at once', '81 of 100 confirm by themselves'],
  ['set-delivery', 'Customers hear from you 5 times on the way', 'Two more moments are off'],
  ['set-cities', 'Every city has its own courier', '3 cities would do better with another one'],
  ['set-abandoned', 'Left carts get 3 messages in a day', '64 carts came back in December'],
  ['set-ai', 'The AI answers first', '71 of 100 chats need nobody'],
];
const Fix = () => {
  const app = useApp();
  return <section className="card su-fix"><h2 className="h c-stop">2 things need you</h2>{FIX.map((x) => <div key={x.id}><span className="grow"><b>{x.t}</b><span className="muted t-sm">{x.s}</span></span><Btn size="sm" kind="ink" onClick={() => app.go(x.to, x.p, { push: true })}>{x.b}</Btn></div>)}</section>;
};

export function Setup() {
  const app = useApp(); const [q, setQ] = useState(''); const box = useRef(null);
  const owner = app.role === 'owner'; const may = owner ? null : MAY[app.role] || YOU;
  const t = q.trim().toLowerCase();
  const groups = SETTINGS.map((g) => ({ ...g, items: g.items.filter((x) => (!may || may.includes(x.id)) && (!t || `${x.label} ${x.v} ${g.label} ${WORDS[x.id] || ''}`.toLowerCase().includes(t))) })).filter((g) => g.items.length);
  const mine = app.wide && owner && !t;
  useEffect(() => {
    const k = (e) => { if (e.key === '/' && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); box.current?.querySelector('input')?.focus(); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  const bad = { 'set-couriers': 1, 'set-meta': 1 };
  const value = (x) => (x.id === 'set-profile' && !owner ? app.me.who : x.id === 'set-couriers' && !owner ? '5 to book with' : x.v);
  const list = groups.map((g) => (
    <section key={g.label}><h2 className="su-gh">{g.label}</h2>
      <div className="card su-list">{g.items.map((x) => <button type="button" key={x.id} className="li" onClick={() => app.go(x.id, {}, { push: true })}><x.icon size={21} strokeWidth={1.9} /><span className="li-t grow">{x.label}</span>{owner && bad[x.id] ? <span className="tag stop">Needs you</span> : <span className="val cut">{value(x)}</span>}</button>)}</div>
    </section>
  ));
  const find = <div ref={box}><Search placeholder={app.wide ? 'Search settings, or press /' : 'Search settings'} value={q} onChange={setQ} /></div>;
  const body = (
    <>
      {find}
      {owner && !t && <Fix />}
      {mine ? (
        <div className="w2">
          <Card title="How your shop runs today" pad={false}>{NOW.map(([to, a, b]) => <button type="button" className="li" key={to} onClick={() => app.go(to, {}, { push: true })}><span className="grow"><span className="li-t" style={{ display: 'block' }}>{a}</span><span className="li-s" style={{ display: 'block' }}>{b}</span></span></button>)}</Card>
          <Card title="Changed lately" pad={false}>{CHANGED.map(([a, b, to]) => <Row key={a} wrap title={a} sub={b} onClick={() => app.go(to, {}, { push: true })} />)}</Card>
        </div>
      ) : <div className={app.wide ? 'su-groups' : 'stack'}>{list}</div>}
      {t && !groups.length && <Empty title={`Nothing for “${q}”`}>Try the name of the thing, for example courier, late, logo or password.</Empty>}
      {owner && !app.wide && !t && <Card title="Changed lately" pad={false}>{CHANGED.map(([a, b, to]) => <Row key={a} wrap title={a} sub={b} onClick={() => app.go(to, {}, { push: true })} />)}</Card>}
      {!owner && !t && <p className="t-sm muted c">Everything else is set by Hina, the owner.</p>}
    </>
  );
  if (app.wide && owner) return <div className="setw"><SetNav /><Screen title="Overview" root><div className="setb" style={{ maxWidth: 980 }}>{body}</div></Screen></div>;
  return <Screen head="setup">{body}</Screen>;
}

/* ---------------------------------------------------------- first days */
const Pack = () => <div className="su-cour">{['leopards', 'tcs', 'postex'].map((k) => <Courier key={k} k={k} big />)}</div>;
const STEPS = [
  { id: 'wa', t: 'WhatsApp', done: 'Connected', s: '0300 ••• 1188, 18 chats came in', to: 'set-whatsapp' },
  { id: 'shop', t: 'Shop', done: 'Connected', s: 'Shopify, 42 orders came in', to: 'set-stores' },
  { id: 'cour', t: 'Courier', h: 'Connect your courier', s: 'You type the key from the courier’s website once. From then on you book a parcel with one tap, and the label prints itself.', b: 'Connect a courier', min: '4 minutes', need: 'Your login for the courier’s website', art: Pack, to: 'set-couriers', opens: [[Package, 'Book and print labels', 'For 42 orders that are waiting'], [MapPinned, 'Tracking page', 'Customers see where the parcel is'], [Truck, 'Cash with couriers', 'What they still owe you']] },
  { id: 'msg', t: 'Yes from customers', h: 'Let customers say yes', s: 'Every new order gets a WhatsApp message with two buttons: confirm or cancel. Nobody has to call.', b: 'Turn it on', min: '1 minute', need: 'Nothing, the message is written', to: 'set-confirm', opens: [[Check, 'The Confirm list', 'You see who said yes, and who to call']] },
  { id: 'parcel', t: 'First parcel', h: 'Send your first parcel', s: 'Pick one order, book it, print the label. We show you each step.', b: 'Open the first order', min: '3 minutes', need: 'One packed order', to: 'orders', opens: [[ScanLine, 'Returns and packing by scan', 'The phone camera reads every label']] },
];
export function SetupGuide() {
  const app = useApp(); const [n, setN] = useState(2);
  const now = STEPS[n]; const left = STEPS.length - n;
  return (
    <Screen title="Welcome, Hina" root actions={<IconBtn icon={X} label="Hide this page" onClick={() => app.toast('Hidden. You find it in Settings', { undo: () => {} })} />}
      foot={now ? <div className="stack" style={{ gap: 4 }}><Btn kind="go" full icon={ArrowRight} to={now.to}>{now.b}</Btn></div> : <Btn kind="go" full to="today-owner">Open Today</Btn>}>
      <div className="su-first">
        <div className="stack">
          <div className="su-path" role="img" aria-label={`${n} of 5 steps done`}>{STEPS.map((x, i) => <div key={x.id} className={i < n ? 'd' : i === n ? 'now' : ''}><i>{i < n ? <Check size={15} strokeWidth={3.6} /> : i + 1}</i><span>{x.t}</span></div>)}</div>
          {now ? (
            <section className="card su-next">
              <p className="t-sm b7 muted">{left === 1 ? 'The last step' : `Next, then ${left - 1} more until your first parcel`}</p>
              <h2>{now.h}</h2>
              {now.art && <now.art />}
              <p>{now.s}</p>
              <dl><div><dt>Takes</dt><dd>{now.min}</dd></div><div><dt>You need</dt><dd>{now.need}</dd></div></dl>
              <div className="row between"><Link onClick={() => { const o = n; setN(n + 1); app.toast(`${now.t}: done`, { undo: () => setN(o) }); }}>I did this already</Link><Link to="chats">Ask us on WhatsApp</Link></div>
            </section>
          ) : <section className="card su-next"><h2>Your shop runs</h2><p>Chats, orders, parcels and cash are in one place now. From tomorrow, Today is your first page.</p></section>}
          {now && <Card title="Opens after this" pad={false}>{now.opens.map(([I, t, s]) => <div className="li" key={t}><I size={22} strokeWidth={1.9} className="muted" /><span className="grow"><span className="li-t" style={{ display: 'block' }}>{t}</span><span className="li-s" style={{ display: 'block' }}>{s}</span></span></div>)}</Card>}
        </div>
        <div className="stack">
          <Card title="Already works" pad={false}>{STEPS.slice(0, n).map((x) => <Row key={x.id} title={x.t} sub={x.s || x.h} trail={<Live>{x.done ? 'Connected' : 'Done'}</Live>} to={x.to} />)}</Card>
          <Card title="Whenever you like" pad={false}>
            <Row lead={<UserPlus size={22} />} title="Bring your team" sub="Everybody gets an own sign in" to="person" p={{ id: 'new' }} />
            <Row lead={<Upload size={22} />} title="Bring your customers" sub="From Excel or your phone" to="import-contacts" />
            <Row lead={<BookOpen size={22} />} title="Teach the AI assistant" sub="It answers when you sleep" to="set-knowledge" />
          </Card>
        </div>
      </div>
    </Screen>
  );
}

/* ---------------------------------------------------------- onboarding */
const KIND = {
  app: { label: 'It is in the WhatsApp Business app', sub: 'Green icon with a B', lead: ['Your number stays in the app', 'You can keep writing from your phone. Both places show the same chats.'],
    rows: [['Old chats', 'The last 6 months can come along'], ['Groups', 'Stay on the phone only'], ['What customers see', 'Nothing changes for them']],
    need: ['The phone with the WhatsApp Business app in your hand', 'Your Facebook sign in'] },
  fresh: { label: 'It is a new number', sub: 'A SIM that has no WhatsApp yet', lead: ['Your number works in CodesApp only', 'It is not in an app on one phone. The whole team answers from here.'],
    rows: [['Old chats', 'There are none'], ['Groups', 'Not possible on such a number'], ['What customers see', 'Your shop name and logo']],
    need: ['The SIM, to get one code by SMS or call', 'Your Facebook sign in'] },
  own: { label: 'It is in normal WhatsApp', sub: 'The one you use with family', lead: ['Better take another number', 'A private number has to leave its app first, and its chats stay behind.'], tone: 'wait',
    rows: [['Best way', 'Move it to the WhatsApp Business app, then come back'], ['Or', 'Use a new SIM for the shop']],
    need: ['10 minutes to move the number in the app'] },
};
function Manual({ back }) {
  const app = useApp(); const [f, setF] = useState({ id: '', token: '', waba: '', phone: '', hook: false, to: '' }); const set = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  return (
    <Wizard title="Own Meta app" finish="Send the test message" onFinish={() => { app.toast('The test message arrived'); app.go('setup-guide'); }} steps={[
      { title: 'Your Meta app', ok: f.id.length > 3, why: 'Type the app number', body: <Card><p>Open developers.facebook.com, pick your app. The number stands at the top left, beside the name.</p><div className="mt12"><Field label="App number (App ID)" value={f.id} onChange={set('id')} mode="numeric" placeholder="16 digits" hint="In the preview, 4 digits are enough" /></div></Card> },
      { title: 'Let Meta send us messages', ok: f.hook, why: 'Tick it when Meta says “verified”', body: <Card><p>In your app: WhatsApp, then Configuration, then Edit. Paste these two.</p><Copy label="Address" v="https://your-codesapp/webhooks/meta/••••" /><Copy label="Check word" v="meher-••••-41" /><div className="mt12"><Options value={f.hook ? 'y' : ''} onChange={() => setF((o) => ({ ...o, hook: !o.hook }))} options={[{ id: 'y', label: 'Meta says “verified”' }]} /></div></Card> },
      { title: 'The key', ok: f.token.length > 3, why: 'Paste the key', body: <Card><p>Business settings, then System users, then Generate token. Choose “never ends”. We lock it away, nobody can read it later.</p><div className="mt12"><Field label="Key (access token)" value={f.token} onChange={set('token')} placeholder="Paste it here" /></div></Card> },
      { title: 'Which number', ok: f.waba.length > 2 && f.phone.length > 2, why: 'Type both numbers', body: <Card><p>In your app: WhatsApp, then API setup. Both stand in the middle of the page.</p><div className="stack mt12"><Field label="WhatsApp account number" value={f.waba} onChange={set('waba')} mode="numeric" /><Field label="Phone number ID" value={f.phone} onChange={set('phone')} mode="numeric" hint="Not the phone number itself" /></div></Card> },
      { title: 'Try it', ok: f.to.length > 3, why: 'Type a phone to test with', body: <Card><p>We send “Hello World” to this phone. When it arrives you are done.</p><div className="mt12"><Field label="Your own phone" value={f.to} onChange={set('to')} mode="tel" placeholder="0300 0000000" /></div><div className="mt8"><Link onClick={() => { app.toast('Connected without a test'); app.go('setup-guide'); }}>Skip the test</Link><Link onClick={back}>Back to the easy way</Link></div></Card> },
    ]} />
  );
}
export function Onboarding() {
  const app = useApp(); const [k, setK] = useState('app'); const [manual, setManual] = useState(false); const [st, setSt] = useState('');
  if (manual) return <Manual back={() => setManual(false)} />;
  const x = KIND[k]; const blocked = k === 'own';
  const connect = () => { if (st === 'done') return app.go('setup-guide'); setSt('wait'); setTimeout(() => setSt('done'), app.still ? 0 : 1300); };
  return (
    <Screen title="Connect WhatsApp" sub="One time, about 5 minutes" back={app.deep ? undefined : () => app.go('setup-guide')}
      foot={<div className="su-mid"><Btn kind={blocked ? 'ink' : 'go'} full busy={st === 'wait'} onClick={blocked ? () => setK('fresh') : connect}>{blocked ? 'I take a new number' : st === 'done' ? 'Go on to your shop' : st === 'wait' ? 'Waiting for Facebook' : <><Channel k="fp" size={24} /> Connect with Facebook</>}</Btn></div>}>
      <div className="su-onb">
        {st === 'done' ? (
          <section className="card su-next"><Logo size={22} /><h2>0300 ••• 1188 is connected</h2><p>{k === 'app' ? 'Old chats arrive over the next hour. New messages are here at once.' : 'Write to this number from any phone. The message shows up in Chats.'}</p><Checks items={[{ t: 'Facebook said yes', done: true }, { t: 'Your number is linked', done: true }, { t: 'Messages come in', s: 'Tested just now', done: true }]} /></section>
        ) : (
          <>
            <div className="stack">
              <h2 className="su-q">Where is your shop number today?</h2>
              <Options value={k} onChange={(v) => { setK(v); setSt(''); }} options={Object.entries(KIND).map(([id, o]) => ({ id, label: o.label, sub: o.sub, lead: id === 'fresh' ? <Smartphone size={24} strokeWidth={1.9} /> : id === 'app' ? <ShoppingBag size={24} strokeWidth={1.9} /> : <MessageCircle size={24} strokeWidth={1.9} /> }))} />
            </div>
            <div className="stack">
              <section className={`card su-what ${x.tone || ''}`} key={k}><h2>{x.lead[0]}</h2><p>{x.lead[1]}</p><dl>{x.rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></section>
              <Card title="Have this ready"><ul className="su-ul">{x.need.map((n) => <li key={n}>{n}</li>)}</ul></Card>
              <Note icon={ShieldCheck}>Facebook opens in its own window. We never see your Facebook password.</Note>
              <div className="c"><Link onClick={() => setManual(true)}>I have my own Meta app</Link></div>
            </div>
          </>
        )}
      </div>
    </Screen>
  );
}
