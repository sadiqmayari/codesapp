/* Your own account: how you look, how you sign in, what may interrupt you. */
import { useState } from 'react';
import { Bell, BellOff, BellRing, Camera, Check, Laptop, Moon, Play, Smartphone, Tablet, Volume2 } from 'lucide-react';
import { Avatar, Btn, Card, Choose, ConfirmSheet, Field, Link, Note, Row, Seg, Sheet, Tag, Toggle, WaBubble, useApp } from '../../kit/index.jsx';
import { PEOPLE } from '../../data/shop.js';
import { Live, Page, Say, Val, cx, useDraft } from './bits.jsx';

/* ------------------------------------------------------------- profile */
const Look = ({ t }) => <span className={cx('su-look', t === 'auto' ? 'two' : `t-${t}`)} aria-hidden="true">{(t === 'auto' ? ['light', 'dark'] : [t]).map((k) => <span key={k} className={`t-${k}`}><i /><b /><b /><em /></span>)}</span>;
const PHONE = { hina: '0300 ••• 2207', sana: '0333 ••• 5140' };
export function Profile() {
  const app = useApp(); const me = PEOPLE.find((p) => p.id === app.me.id) || PEOPLE[0]; const first = me.name.split(' ')[0];
  const d = useDraft({ name: me.name, phone: PHONE[me.id] || '0312 ••• 7735', lang: 'en', sign: `${first} from Meher Lane` });
  const [look, setLook] = useState(app.theme === 'dark' ? 'dark' : 'light'); const [move, setMove] = useState('team'); const [on, setOn] = useState(true);
  const show = (
    <Card title="Under your messages" pad={false}>
      <div style={{ padding: '0 12px 4px' }}><WaBubble body={'Yes, the indigo shawl is in stock. Shall I send it?'} foot={on ? d.v.sign || ' ' : null} at="12:40" /></div>
      <Toggle title="Sign my messages" sub="Customers see who wrote to them" on={on} set={(v) => { setOn(v); app.toast(v ? 'Your messages are signed' : 'No name under your messages', { undo: () => setOn(!v) }); }} />
      {on && <div className="p16" style={{ paddingTop: 2 }}><Field label="Signature" value={d.v.sign} onChange={(sign) => d.set({ sign })} /></div>}
    </Card>
  );
  return (
    <Page title="Profile" sub={me.role} foot={d.bar}>
      <section className="card su-me"><button type="button" onClick={() => app.note('Camera')} aria-label="Change your photo"><Avatar name={d.v.name || first} size="l" /><i><Camera size={17} /></i></button><div className="grow"><b className="t-xl b8">{d.v.name}</b><span className="muted">{me.role}, Meher Lane</span></div></section>
      <Card><div className="su-form"><Field label="Name" value={d.v.name} onChange={(name) => d.set({ name })} /><Field label="Phone" value={d.v.phone} onChange={(phone) => d.set({ phone })} mode="tel" hint="Only your team sees it" /><Field label="Email to sign in" value={`${first.toLowerCase()}@meherlane.example`} hint={app.role === 'owner' ? 'Changing it needs your password' : 'Hina can change it for you'} trail={app.role === 'owner' ? <Link onClick={() => app.note('Change the email')}>Change</Link> : null} /><Choose label="Language of CodesApp" value={d.v.lang} onChange={(lang) => d.set({ lang })} options={[{ id: 'en', label: 'English' }, { id: 'ur', label: 'اردو', sub: 'Urdu' }, { id: 'ro', label: 'Roman Urdu' }]} /></div></Card>
      <Card title="Light or dark">
        <div className="su-looks" role="radiogroup" aria-label="Light or dark">{[['light', 'Light'], ['dark', 'Dark'], ['auto', 'Like the phone']].map(([k, l]) => <button type="button" key={k} role="radio" aria-checked={look === k} onClick={() => { setLook(k); app.setTheme(k === 'auto' ? '' : k); }}><Look t={k} /><span>{look === k && <Check size={16} strokeWidth={3.4} />}{l}</span></button>)}</div>
      </Card>
      {show}
      <Card title="Movement on the screen" sub="Pages slide, numbers count up"><Seg value={move} onChange={(v) => { setMove(v); app.toast('Changed for this phone'); }} items={[{ id: 'team', label: 'Like the team' }, { id: 'less', label: 'Less' }, { id: 'off', label: 'None' }]} /></Card>
    </Page>
  );
}

/* ------------------------------------------------------------ security */
function PassSheet({ done }) {
  const app = useApp(); const [a, setA] = useState(''); const [b, setB] = useState('');
  const rules = [['8 letters or more', b.length >= 8], ['A number in it', /\d/.test(b)], ['Not the old one', b.length > 0 && b !== a]]; const ok = a && rules.every((r) => r[1]);
  return (
    <Sheet title="New password" sub="Your other devices have to sign in again" foot={<Btn kind="go" full disabled={!ok} onClick={() => { app.close(); done(); app.toast('Password changed'); }}>{ok ? 'Change password' : !a ? 'Type the old password' : 'Not strong enough yet'}</Btn>}>
      <Field label="Old password" type="password" value={a} onChange={setA} /><Field label="New password" type="password" value={b} onChange={setB} />
      <ul className="su-rules">{rules.map(([t, y]) => <li key={t} className={y ? 'y' : ''}><Check size={17} strokeWidth={3.2} />{t}</li>)}</ul>
      <Link onClick={() => app.toast('We sent you an email')}>I forgot the old one</Link>
    </Sheet>
  );
}
const CODES = ['4417 0926', '8802 5513', '1290 6674', '7351 2048', '5566 9130', '3084 7721', '9943 1658', '2217 4096'];
const CodesSheet = () => { const app = useApp(); return <Sheet title="8 codes for a lost phone" sub="Each one works once. Keep them on paper." foot={<Btn kind="ink" full onClick={() => app.note('Print')}>Print them</Btn>}><div className="su-codes">{CODES.map((c) => <span key={c} className="code">{c}</span>)}</div><Link onClick={() => app.toast('8 new codes. The old ones are dead')}>Make new codes</Link></Sheet>; };
const CodeOn = ({ done }) => { const app = useApp(); const [c, setC] = useState(''); return (
  <Sheet title="Code at sign in" sub="Any authenticator app works" foot={<Btn kind="go" full disabled={c.length < 6} onClick={() => { app.close(); done(); app.toast('Code is on'); }}>{c.length < 6 ? 'Type the 6 digits' : 'Turn it on'}</Btn>}>
    <p>Open the authenticator app, add an account and scan this picture. Then type the code it shows.</p>
    <div className="su-qr" role="img" aria-label="QR code">{Array.from({ length: 169 }, (_, i) => <i key={i} className={(i * 7 + (i % 13) * 5 + Math.floor(i / 13) * 3) % 5 < 2 || (i % 13 < 4 && i < 52) ? 'b' : ''} />)}</div>
    <Field label="6 digits" mode="numeric" value={c} onChange={setC} placeholder="000000" />
  </Sheet>); };
export function Security() {
  const app = useApp(); const owner = app.role === 'owner';
  const [code, setCode] = useState(true); const [mail, setMail] = useState(true); const [pass, setPass] = useState('Changed 3 months ago');
  const [list, setList] = useState([
    { id: 'a', icon: Smartphone, t: 'This phone', s: 'Lahore, right now', here: true }, { id: 'b', icon: Laptop, t: 'Laptop, Chrome', s: 'Office, 2 hours ago' }, { id: 'c', icon: Tablet, t: 'Tablet, Safari', s: 'Karachi, 9 days ago', odd: true },
  ]);
  const out = (x) => { setList((l) => l.filter((y) => y.id !== x.id)); app.toast(`${x.t.split(',')[0]} is signed out`); };
  const odd = list.find((x) => x.odd); const devices = app.wide ? list.map((x) => (x.here ? { ...x, icon: Laptop, t: 'This laptop' } : x.id === 'b' ? { ...x, icon: Smartphone, t: 'Phone, CodesApp', s: 'Lahore, 2 hours ago' } : x)) : list;
  return (
    <Page title="Password and sign in" sub={owner ? 'Hina M.' : app.me.who}>
      <Say tone={code ? '' : 'wait'} t={code ? 'Nobody gets in with your password alone.' : 'Your password is the only lock.'} s={code ? 'A code from your own phone is needed too.' : 'Turn on the code. It takes one minute.'} action={!code && <Btn kind="go" onClick={() => app.open(<CodeOn done={() => setCode(true)} />)}>Turn on the code</Btn>} />
      <Card pad={false}>
        <Row title="Password" sub={pass} trail={<Btn size="sm" onClick={() => app.open(<PassSheet done={() => { setPass('Changed just now'); setList((l) => l.filter((x) => x.here)); }} />)}>Change</Btn>} />
        <Toggle title="Code at sign in" sub={code ? 'From your authenticator app' : 'Off'} on={code} set={(v) => (v ? app.open(<CodeOn done={() => setCode(true)} />) : app.open(<ConfirmSheet title="Turn off the code?" yes="Turn it off" onYes={() => setCode(false)}>Anybody who knows your password can then open your shop, your chats and your money.</ConfirmSheet>))} key={`${code}${app.sheet}`} />
        {code && <Row title="Codes for a lost phone" sub="8 of 8 left" onClick={() => app.open(<CodesSheet />)} />}
        <Toggle title="Tell me about new devices" sub="By email, the moment somebody signs in" on={mail} set={(v) => { setMail(v); app.toast(v ? 'You get an email' : 'No email any more', { undo: () => setMail(!v) }); }} />
      </Card>
      <Card title={`Signed in on ${list.length} ${list.length === 1 ? 'device' : 'devices'}`} pad={false} link={list.length > 1 && <Link onClick={() => { setList((l) => l.filter((x) => x.here)); app.toast('Only this one is left'); }}>Sign out others</Link>}>
        {devices.map((x) => <div className="li lead" key={x.id}><span className="alr"><x.icon size={21} /></span><span className="grow"><span className="li-t" style={{ display: 'block' }}>{x.t}</span><span className={cx('li-s', x.odd && 'c-wait')} style={{ display: 'block' }}>{x.s}</span></span>{x.here ? <Tag tone="go">You</Tag> : <Btn size="sm" kind={x.odd ? 'stop' : 'line'} onClick={() => out(x)}>Sign out</Btn>}</div>)}
      </Card>
      {odd && <Note>Is the tablet in Karachi not yours? Sign it out, then change your password.</Note>}
    </Page>
  );
}

/* -------------------------------------------------------------- alerts */
const ALL = [
  { id: 'msg', t: 'A customer writes', s: 'In your chats', v: 'sound', for: ['owner', 'agent', 'desk'] },
  { id: 'wait', t: 'A customer waits 30 min', v: 'sound', hot: true, for: ['owner', 'agent'] },
  { id: 'tag', t: 'Somebody mentions you', v: 'sound' },
  { id: 'prob', t: 'A parcel is stuck', v: 'banner', hot: true, for: ['owner', 'desk', 'dispatch'] },
  { id: 'stock', t: 'Something runs out', v: 'banner', for: ['owner', 'dispatch', 'packer', 'desk'] },
  { id: 'cash', t: 'A courier paid', v: 'banner', for: ['owner', 'finance'] },
  { id: 'team', t: 'Team: late or day off', v: 'silent', for: ['owner', 'hr'] },
  { id: 'goal', t: 'Target reached', v: 'banner' },
];
const WAYS = [['sound', 'Sound', Volume2], ['banner', 'Banner', Bell], ['silent', 'Silent', BellOff]];
const TONES = [['drop', 'Drop', [3, 7, 4, 2]], ['tabla', 'Tabla', [7, 2, 6, 2, 7]], ['glass', 'Glass', [5, 5, 3, 1]], ['soft', 'Soft', [2, 3, 2]]];
const hours = (a, b, s) => Array.from({ length: b - a + 1 }, (_, i) => ({ id: a + i, label: `${a + i}:00`, sub: s }));
export function Notify() {
  const app = useApp(); const rows = ALL.filter((x) => !x.for || x.for.includes(app.role));
  const [w, setW] = useState(Object.fromEntries(ALL.map((x) => [x.id, x.v]))); const [tone, setTone] = useState('drop'); const [quiet, setQuiet] = useState(true); const [a, setA] = useState(20); const [b, setB] = useState(9); const [hot, setHot] = useState(true);
  const name = TONES.find((x) => x[0] === tone)[1]; const first = rows[0];
  const set = (id, v) => { const o = w[id]; setW((x) => ({ ...x, [id]: v })); app.toast('Saved', { undo: () => setW((x) => ({ ...x, [id]: o })) }); };
  const pct = (h) => `${(h / 24) * 100}%`;
  return (
    <Page title="Alerts and sounds" sub="For this phone">
      <Say t={`It is 12:40. ${first.id === 'msg' ? 'If a customer writes now,' : 'If somebody mentions you now,'} ${w[first.id] === 'sound' ? `you hear “${name}”.` : w[first.id] === 'banner' ? 'you see a banner, without a sound.' : 'you only see a number.'}`}
        s={quiet ? `From ${a}:00 it is quiet${hot ? ', only urgent things ring' : ''}.` : 'It rings day and night.'} action={<Btn icon={BellRing} size="sm" onClick={() => app.toast('Hania W.: Can I pay when it comes?', { to: 'chat', p: { id: 'hania' } })}>Send me a test</Btn>} />
      <section className="card su-ways">
        <div className="su-wh"><h2 className="h grow">What and how</h2>{WAYS.map(([k, l, I]) => <span key={k}><I size={19} />{l}</span>)}</div>
        {rows.map((x) => <div key={x.id} className="su-wr" role="radiogroup" aria-label={x.t}><span className="grow"><b>{x.t}</b>{x.hot && <span className="t-sm c-stop b6">Urgent</span>}</span>{WAYS.map(([k, l]) => <button type="button" key={k} role="radio" aria-checked={w[x.id] === k} aria-label={`${x.t}: ${l}`} onClick={() => set(x.id, k)}><i /></button>)}</div>)}
      </section>
      <Card title="Quiet hours" pad={false}>
        <div className="su-day" data-on={quiet} role="img" aria-label={quiet ? `Quiet from ${a}:00 to ${b}:00` : 'No quiet hours'}><div>{quiet && <><i style={{ left: 0, width: pct(b) }} /><i style={{ left: pct(a), right: 0 }} /></>}<em style={{ left: pct(12.67) }} /></div><p>{[0, 6, 12, 18, 24].map((h) => <span key={h}>{h}</span>)}</p></div>
        <Toggle lead={<Moon size={22} />} title="Be quiet in the evening" on={quiet} set={setQuiet} />
        {quiet && <p className="su-sent in">From <Val t="Quiet from" v={a} set={setA} options={hours(17, 23)} /> to <Val t="Quiet until" v={b} set={setB} options={hours(5, 11)} dot="." /></p>}
        {quiet && <Toggle title="Urgent things still ring" sub={rows.filter((x) => x.hot).map((x) => x.t).join(', ') || 'Nothing is urgent in your job'} on={hot} set={setHot} />}
      </Card>
      <Card title="Sound"><div className="su-tones" role="radiogroup" aria-label="Sound">{TONES.map(([k, l, h]) => <button type="button" key={k} role="radio" aria-checked={tone === k} onClick={() => { setTone(k); app.note(`“${l}”`); }}><span aria-hidden="true">{h.map((v, i) => <i key={i} style={{ height: 4 + v * 3 }} />)}</span><b>{l}</b><Play size={17} /></button>)}</div></Card>
      <Card pad={false}><Row title="This phone lets CodesApp ring" sub="Nothing is blocked in your phone settings" trail={<Live>Allowed</Live>} /></Card>
    </Page>
  );
}
