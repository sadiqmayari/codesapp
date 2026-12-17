/* CodesApp's own pages. Every post is seen the way people will see it, then you say yes. */
import { useState } from 'react';
import { Clock, ImagePlus, MoreVertical, Pencil, Plus, RefreshCw, RotateCcw, Send, Trash2 } from 'lucide-react';
import { ActionSheet, Btn, Card, Channel, Empty, Field, IconBtn, Link, Mark, Note, Options, Row, Seg, Sheet, Switch, Tabs, Toggle, fmt, useApp } from '../../kit/index.jsx';
import { useAdm } from './state.js';
import { AdminScreen, cx } from './frame.jsx';

/* LinkedIn and X have no logo in the kit, so they get a letter here */
const NET = { li: 'LinkedIn', fb: 'Facebook', ig: 'Instagram', x: 'Twitter (X)', tt: 'TikTok' };
const Net = ({ k, size = 22 }) => (k === 'li' || k === 'x' ? <span className={cx('adm-net', `n-${k}`)} style={{ width: size, height: size, fontSize: Math.max(12, size * 0.56) }} aria-label={NET[k]}>{k === 'li' ? 'in' : 'X'}</span> : <Channel k={k === 'fb' ? 'fp' : k} size={size} />);

const POSTS = [
  { id: 'p1', at: 'Today, 18:30', on: ['li', 'fb', 'ig', 'x'], kind: 'num', big: '4 of 10', small: 'customers write between 19:00 and 23:00', head: 'Your busiest hour starts when your team goes home',
    text: 'We looked at all shops on CodesApp. Most customers do not write at noon. They write after dinner.\n\nIf nobody answers until morning, every third one has bought somewhere else.', short: 'Most customers write after dinner. Most shops answer the next morning.' },
  { id: 'p2', at: 'Thu 17 Dec, 18:30', on: ['li', 'fb', 'ig', 'tt'], kind: 'bars', big: 'One call', small: 'before sending', head: 'What one question saves', bars: [['Not asked', 24], ['Asked first', 11]],
    text: 'Of 100 parcels that go out without asking, 24 come back. If the shop asks first, only 11 do.\n\nOne WhatsApp message. That is all.', short: 'Ask before you send: 11 of 100 parcels come back instead of 24.' },
  { id: 'p3', at: 'Fri 18 Dec, 12:00', on: ['li', 'ig'], kind: 'quote', big: '“I used to count parcels at night. Now I count sheep.”', small: 'A shop owner in Lahore', head: 'Somebody said this to us last week',
    text: 'She sends 60 parcels a day with two people. Until October she wrote every one of them in a book.\n\nThe book is still there. It is empty.', short: 'She counted parcels at night. Now the app does.' },
];
const OUT = [
  { id: 'o1', t: 'Cash on delivery, explained in 5 pictures', at: 'Tue 15 Dec', on: ['li', 'ig'], seen: 8420, said: 61 }, { id: 'o2', t: 'A day in a pack room', at: 'Sun 13 Dec', on: ['ig', 'tt', 'fb'], seen: 21300, said: 204, bad: 'tt' }, { id: 'o3', t: 'Why we answer in Roman Urdu', at: 'Fri 11 Dec', on: ['li', 'x'], seen: 3960, said: 38 },
];

/** The picture is drawn by the app, so every number on it is a real one. */
export function Art({ p, tall }) {
  return (
    <div className={cx('adm-art', p.kind, tall && 'tall')}><Mark size={30} />
      {p.kind === 'bars' ? <div className="adm-art-b">{p.bars.map(([l, v], i) => <span key={l} className={i ? 'good' : ''}><b>{v}</b><i style={{ height: `${v * 4}px` }} /><small>{l}</small></span>)}</div> : <b className="big">{p.big}</b>}
      <span className="sm">{p.kind === 'bars' ? 'Of 100 parcels, how many come back' : p.small}</span></div>
  );
}
const textOf = (p, k) => (k === 'x' ? p.short : `${p.head}\n\n${p.text}`);
function Preview({ p, k, text, pic, more }) {
  return (
    <article className={cx('adm-post', `n-${k}`)}><header><span className="adm-post-m"><Mark size={24} /></span><span className="grow"><b>CodesApp</b><small>{k === 'li' ? 'Chats, orders and parcels on one page' : p.at}</small></span><Net k={k} />{more}</header>
      {k === 'ig' || k === 'tt' ? <>{pic && <Art p={p} tall />}<div className="adm-post-t">{text.split('\n\n').map((x, i) => <p key={i}>{x}</p>)}</div></> : <><div className="adm-post-t">{text.split('\n\n').map((x, i) => <p key={i}>{x}</p>)}</div>{pic && <Art p={p} />}</>}</article>
  );
}
function TextSheet({ p, k, text, on }) {
  const app = useApp(); const [t, set] = useState(text); const max = { x: 280, li: 3000, ig: 2200, fb: 5000, tt: 2200 }[k]; const over = t.length > max;
  return <Sheet title={`Text for ${NET[k]}`} sub={p.at} foot={<Btn kind="ink" full disabled={over} onClick={() => { on(t); app.close(); }}>{over ? `${fmt(t.length - max)} letters too long` : 'Keep this text'}</Btn>}><Field label="Text" area={9} value={t} onChange={set} hint={`${fmt(t.length)} of ${fmt(max)} letters`} /></Sheet>;
}
function TimeSheet({ p, on }) {
  const app = useApp(); const [d, setD] = useState('Today'); const [h, setH] = useState('18:30');
  return <Sheet title="When shall it go out?" foot={<Btn kind="ink" full onClick={() => { on(`${d}, ${h}`); app.close(); }}>{d}, {h}</Btn>}><Seg value={d} onChange={setD} items={['Today', 'Thu 17 Dec', 'Fri 18 Dec'].map((x) => ({ id: x, label: x.replace(' Dec', '') }))} /><Options value={h} onChange={setH} options={[{ id: '12:00', label: '12:00', sub: 'Lunch, good for LinkedIn' }, { id: '18:30', label: '18:30', sub: 'Your best hour so far' }, { id: '21:00', label: '21:00', sub: 'Late, good for TikTok' }]} /></Sheet>;
}
function Queue() {
  const app = useApp(); const { m, put } = useAdm(); const [ch, setCh] = useState({}); const left = POSTS.filter((p) => !m.post[p.id]); const [at, setAt] = useState(null); const raw = left.find((p) => p.id === at) || left[0];
  if (!raw) return <Card><Empty icon={Send} title="Every post has an answer" action={<Btn onClick={() => app.open(<WriteSheet />)}>Write one yourself</Btn>}>New ones come tomorrow at 9:00. Nothing goes out without your yes.</Empty></Card>;
  const c = ch[raw.id] || {}; const p = { ...raw, at: c.at || raw.at }; const on = p.on.filter((k) => !c.off?.includes(k)); const k = on.includes(c.k) ? c.k : on[0]; const text = c[`t${k}`] || textOf(p, k);
  const set = (x) => setCh((o) => ({ ...o, [p.id]: { ...o[p.id], ...x } })); const say = (v, t) => { put('post', p.id, v); app.toast(t, { undo: () => put('post', p.id, 0) }); };
  const menu = () => app.open(<ActionSheet title={p.head} items={[
    { label: 'Post it now', sub: on.map((x) => NET[x]).join(', '), icon: Send, onClick: () => say('out', 'It is out. The first numbers come in an hour') },
    { label: 'Write it again', icon: RefreshCw, onClick: () => { const was = c[`t${k}`]; set({ [`t${k}`]: `${p.small[0].toUpperCase()}${p.small.slice(1)}.\n\n${p.short}` }); app.toast('Written again', { undo: () => set({ [`t${k}`]: was }) }); } },
    { label: c.nopic ? 'Put the picture back' : 'Post it without a picture', icon: ImagePlus, onClick: () => (on.includes('ig') && !c.nopic ? app.toast('Instagram needs a picture. Take Instagram away first') : set({ nopic: !c.nopic })) },
    { label: 'Throw it away', icon: Trash2, tone: 'stop', onClick: () => say('no', 'Thrown away. The idea is free again') },
  ]} />);
  return (
    <div className="w21"><div className="stack">
      <div className="adm-nets scroll-x" role="tablist" aria-label="Where">{p.on.map((x) => { const out = c.off?.includes(x); return <button type="button" role="tab" key={x} aria-selected={x === k && !out} className={out ? 'out' : ''} onClick={() => set(out ? { off: c.off.filter((y) => y !== x), k: x } : { k: x })}><Net k={x} />{NET[x]}</button>; })}</div>
      <Preview p={p} k={k} text={text} pic={!c.nopic} more={<IconBtn icon={MoreVertical} label="More" onClick={menu} />} />
      <div className="row g4 wrap adm-acts"><Link icon={Pencil} onClick={() => app.open(<TextSheet p={p} k={k} text={text} on={(t) => set({ [`t${k}`]: t })} />)}>Text</Link><Link icon={Clock} onClick={() => app.open(<TimeSheet p={p} on={(x) => set({ at: x })} />)}>{p.at}</Link>{on.length > 1 && <Link onClick={() => set({ off: [...(c.off || []), k] })}>Not on {NET[k]}</Link>}</div>
      <div className="adm-stick"><Btn kind="go" full icon={Send} onClick={() => say('yes', `Planned for ${p.at.replace('Today', 'today')}`)}>Yes, {p.at.replace(', ', ' at ').replace('Today', 'today')}</Btn></div>
    </div>
    <Card title="Waiting for you" pad={false}>{left.map((x) => <button type="button" key={x.id} className="adm-wq" aria-current={x.id === p.id ? 'true' : undefined} onClick={() => setAt(x.id)}><b>{x.head}</b><span className="row g4">{x.on.map((n) => <Net key={n} k={n} size={20} />)}<small>{ch[x.id]?.at || x.at}</small></span></button>)}</Card></div>
  );
}
function Out() {
  const app = useApp(); const { m } = useAdm(); const [fixed, setFixed] = useState(false); const plan = POSTS.filter((p) => m.post[p.id] === 'yes'); const now = POSTS.filter((p) => m.post[p.id] === 'out');
  return <div className={plan.length ? 'w2' : ''}>{plan.length > 0 && <Card title="Goes out next" pad={false}>{plan.map((p) => <Row key={p.id} still wrap title={p.head} sub={p.at} trail={<span className="row g4">{p.on.map((k) => <Net key={k} k={k} size={20} />)}</span>} />)}</Card>}
    <Card title="Already out" pad={false}>{[...now.map((p) => ({ id: p.id, t: p.head, at: 'Just now', on: p.on, seen: 0, said: 0 })), ...OUT].map((o) => <div key={o.id} className="adm-out1"><b>{o.t}</b><span className="row g4 wrap">{o.on.map((k) => <Net key={k} k={k} size={20} />)}<small>{o.at}</small></span><p>{o.seen ? <><b className="code">{fmt(o.seen)}</b> saw it, <b className="code">{o.said}</b> liked or wrote</> : 'The first numbers come in an hour'}</p>{o.bad && !fixed && <Note tone="wait" action={<Btn size="sm" icon={RotateCcw} onClick={() => { setFixed(true); app.toast('Out on TikTok too'); }}>Try TikTok again</Btn>}>TikTok did not take it: the video was still loading.</Note>}</div>)}</Card></div>;
}
const SAY = ['A parcel that comes back was paid twice.', 'Customers do not wait, they scroll.', 'The best stock list is the one nobody has to write.'];
const TOPICS = ['Eid starts in the warehouse', 'What a courier does not tell you', 'Three shops, one phone'];
function Ideas() {
  const app = useApp(); const [s, setS] = useState(SAY); const [t, setT] = useState(TOPICS); const [x, setX] = useState('');
  const List = ({ title, sub, l, set }) => <Card title={title} sub={sub} pad={false}>{l.map((i) => <Row key={i} still wrap title={i} trail={<IconBtn icon={Trash2} label={`Take away: ${i}`} onClick={() => { set(l.filter((y) => y !== i)); app.toast('Taken away', { undo: () => set(l) }); }} />} />)}</Card>;
  return <div className="w2"><div className="stack"><Card title="Say something"><Field label="A sentence of yours, or a topic" area value={x} onChange={setX} placeholder="Why do people pay at the door?" /><div className="row g8 mt12"><Btn grow disabled={!x} onClick={() => { setS([x, ...s]); setX(''); app.toast('Kept as your sentence'); }}>My sentence</Btn><Btn grow disabled={!x} onClick={() => { setT([x, ...t]); setX(''); app.toast('Kept as a topic'); }}>A topic</Btn></div></Card><List title="Your sentences" sub="AI uses them word for word" l={s} set={setS} /></div><List title="Topics for later" sub="The next posts take these first" l={t} set={setT} /></div>;
}
function Pages() {
  const app = useApp(); const [on, setOn] = useState({ li: 1, fb: 1, ig: 1, x: 1 }); const sub = { li: 'Page of CodesApp, until 9 Feb', fb: 'CodesApp', ig: 'codesapp', x: 'Every post costs about Rs 4', tt: 'Goes to your drafts, you press the last button' };
  return <div className="w2"><Card title="Where we post" pad={false}>{Object.keys(NET).map((k) => <Row key={k} still wrap lead={<Net k={k} size={34} />} title={NET[k]} sub={on[k] ? sub[k] : k === 'tt' ? 'Sign in again, the key is from June' : 'Not connected'} trail={<Btn size="sm" kind={on[k] ? 'soft' : 'ink'} onClick={() => { setOn((o) => ({ ...o, [k]: !o[k] })); app.toast(on[k] ? `${NET[k]} is cut off` : `${NET[k]} is connected`, { undo: () => setOn((o) => ({ ...o, [k]: !o[k] })) }); }}>{on[k] ? 'Cut off' : 'Sign in'}</Btn>} />)}</Card>
    <Card title="By itself" pad={false}><Toggle title="Write three posts a week" sub="You always have the last word" on /><Toggle title="Use numbers from all shops" sub="Only together, never the name of a shop" on /><Toggle title="Show couriers by name" sub="Otherwise they are called A, B and C" /></Card></div>;
}
function WriteSheet() {
  const app = useApp(); const [t, set] = useState(''); const [on, setOn] = useState(['li', 'ig']);
  return <Sheet title="A new post" foot={<Btn kind="ink" full disabled={!t || !on.length} onClick={() => { app.close(); app.toast('It is being written, look again in a minute'); }}>{t ? `Write it for ${on.length} ${on.length === 1 ? 'place' : 'places'}` : 'What is it about?'}</Btn>}><Field label="What is it about?" area value={t} onChange={set} placeholder="A shop in Multan sold 400 shawls in one night" hint="Or the address of a news page, it will be read first" /><div className="adm-inset">{Object.keys(NET).map((k) => <div key={k} className="adm-part"><Net k={k} /><b className="grow">{NET[k]}</b><Switch label={NET[k]} on={on.includes(k)} set={() => setOn((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]))} /></div>)}</div></Sheet>;
}
export function OurPosts({ tab = 'wait' }) {
  const app = useApp(); const { m } = useAdm(); const [t, setT] = useState(tab); const left = POSTS.filter((p) => !m.post[p.id]).length;
  return (
    <AdminScreen title="Our posts" sub="Pages of CodesApp itself" actions={<Btn size="sm" kind="quiet" icon={Plus} onClick={() => app.open(<WriteSheet />)}>Write</Btn>}
      under={<div className="adm-tabs"><Tabs value={t} onChange={setT} items={[{ id: 'wait', label: 'Waiting', n: left || undefined }, { id: 'out', label: 'Out' }, { id: 'ideas', label: 'Ideas' }, { id: 'pages', label: 'Pages' }]} /></div>}>
      {t === 'wait' && <Queue />}{t === 'out' && <Out />}{t === 'ideas' && <Ideas />}{t === 'pages' && <Pages />}
    </AdminScreen>
  );
}
