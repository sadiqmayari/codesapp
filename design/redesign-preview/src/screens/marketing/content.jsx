/* Pictures, videos and posts: the board, one item, the month, what goes out. */
import { useState } from 'react';
import { AlertTriangle, CalendarDays, Camera, Check, Clock, FolderOpen, Heart, Image, MessageCircle, MoreVertical, Play, Plus, Send, Trash2, Upload, UserRound } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Card, Channel, Choose, ConfirmSheet, Drop, Empty, Field, IconBtn, Meter, MonthGrid, Note, Options, Pic, Pick, Row, Screen, Seg, Sheet, Slider, Stages, Tag, Thumb, Timeline, Toggle, fmt, useApp, useShop, useStamp } from '../../kit/index.jsx';
import { PEOPLE, prod } from '../../data/shop.js';
import { CONTENT } from '../../data/facts.js';
import { CAMPS, POSTS } from './data.js';

/* posts and who makes what live in the shop, so every page shows the same */
const usePosts = () => { const app = useApp(); return [useShop((s) => s.posts || POSTS), (f) => app.store.set((s) => ({ posts: typeof f === 'function' ? f(s.posts || POSTS) : f }))]; };
const NOBODY = {};
const useMade = () => { const m = useShop((s) => s.makers || NOBODY); return (x) => (m[x.id] ? { ...x, by: m[x.id], was: x.by } : x); };
const cx = (...a) => a.filter(Boolean).join(' ');
const STAGE = [{ id: 'idea', label: 'Idea' }, { id: 'shoot', label: 'Shoot' }, { id: 'check', label: 'Check' }, { id: 'ready', label: 'Ready' }, { id: 'out', label: 'Out' }];
const inStage = (k) => (x) => (x.st === 'change' ? 'shoot' : x.st) === k;
const line = (x) => ({ check: `${x.by}, ${x.at}`, shoot: x.at, change: `“${x.note}”`, idea: x.at, ready: x.at, out: `${fmt(x.views)} views, ${x.orders} orders` }[x.st]);
const pic = (x) => prod(x.p);
const Empt = { idea: 'No idea waits. Write one down before it is gone.', shoot: 'Nothing to shoot.', check: 'You looked at everything. New uploads show up here.', ready: 'Nothing is ready to go out.', out: 'Nothing went out yet.' };

function Tile({ x, open }) {
  const no = x.st === 'idea' || x.st === 'shoot';
  return (
    <button type="button" className="mk-c" onClick={open}>
      <Pic p={pic(x)} ratio="4/5" play={x.kind === 'video' && !no} dur={x.dur} style={no ? { opacity: 0.5, filter: 'grayscale(.7)' } : null}>{x.kind === 'photo' && x.n && <span className="pic-d">{x.n} photos</span>}</Pic>
      <b className="cut">{x.t}</b><small className={cx('cut', x.st === 'change' && 'c-wait b6')}>{line(x)}</small>{x.changed && <span className="mk-new">Changed</span>}{x.st === 'change' && <span className="mk-new w">Again</span>}
    </button>
  );
}
export function Content() {
  const app = useApp();
  const [st, setSt] = useState('check'); const [g, setG] = useState('all');
  const made = useMade(); const list = CONTENT.map(made).filter((x) => g === 'all' || CAMPS.find((c) => c.id === g)?.items.includes(x.id)); const camp = CAMPS.find((c) => c.id === g);
  const open = (x) => app.go('content-item', { id: x.id }, { push: true });
  const here = list.filter(inStage(st));
  /* on a phone the pictures that wait are the job, so they get the big button */
  const wait = app.wide ? [] : CONTENT.filter(inStage('check')); const look = wait.length > 1;
  const more = <>{look ? <IconBtn icon={Upload} label="Upload a photo or video" to="content-item" p={{}} /> : <IconBtn icon={CalendarDays} label="Calendar" to="content-calendar" />}<IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title="Content" items={[...(look ? [{ label: 'Calendar', sub: 'What goes out when', icon: CalendarDays, to: 'content-calendar' }] : []), { label: 'Plan new pictures', sub: 'One or many at once', icon: Plus, onClick: () => app.open(<PlanSheet />) }, { label: 'New campaign', sub: 'Groups pictures and gets its own folder', icon: FolderOpen, onClick: () => app.open(<CampSheet />) }, { label: 'Open the Google Drive folder', sub: 'Every file is kept there', icon: Image, onClick: () => app.note('Google Drive') }]} />)} /></>;
  const bar = <div className="side"><Pick label="Group" value={g} options={[{ id: 'all', label: 'Everything' }, ...CAMPS.map((c) => ({ id: c.id, label: c.t, sub: `${c.done} of ${c.of} ready` }))]} onChange={setG} />{camp ? <span className="mk-cp"><span className="grow"><b>{camp.done} of {camp.of} ready</b><small>{camp.on}</small></span><span style={{ width: 92 }}><Meter v={(camp.done / camp.of) * 100} /></span></span> : <button type="button" className="chip" onClick={() => setG('wed')}>Wedding season <span className="k">4/8</span></button>}</div>;
  return (
    <Screen head="marketing" actions={more} foot={look ? <Btn kind="go" full icon={Play} onClick={() => open(wait[0])}>Look at all {wait.length}</Btn> : <Btn kind="go" full icon={Upload} to="content-item" p={{}}>Upload a photo or video</Btn>}>
      {bar}
      {app.wide ? <div className="mk-cols">{STAGE.map((s) => { const l = list.filter(inStage(s.id)); return <section key={s.id}><header><b>{s.label}</b><span className="code">{l.length}</span></header>{l.map((x) => <Tile key={x.id} x={x} open={() => open(x)} />)}{!l.length && <p className="muted t-sm">{Empt[s.id]}</p>}</section>; })}</div> : <>
        <Stages items={STAGE.map((s) => ({ ...s, n: list.filter(inStage(s.id)).length }))} value={st} onChange={setSt} />
        {here.length ? <div className="mk-g">{here.map((x) => <Tile key={x.id} x={x} open={() => open(x)} />)}</div> : <Empty icon={Image} title="Nothing here">{Empt[st]}</Empty>}</>}
    </Screen>
  );
}
function PlanSheet() {
  const app = useApp(); const [rows, set] = useState([{ t: '', k: 'video' }]);
  const ok = rows.filter((r) => r.t).length;
  return <Sheet title="Plan new pictures" foot={<Btn kind="go" full disabled={!ok} onClick={() => { app.close(); app.toast(`${ok} ${ok === 1 ? 'idea' : 'ideas'} on the board`); }}>{ok ? `Put ${ok} on the board` : 'Write what you want'}</Btn>}><div className="stack">{rows.map((r, i) => <div key={i} className="stack g8"><Field label={`Idea ${i + 1}`} value={r.t} onChange={(v) => set(rows.map((y, j) => (j === i ? { ...y, t: v } : y)))} placeholder="Shawl on a rooftop at sunset" /><Seg value={r.k} onChange={(k) => set(rows.map((y, j) => (j === i ? { ...y, k } : y)))} items={[{ id: 'video', label: 'Video' }, { id: 'photo', label: 'Photos' }, { id: 'any', label: 'Either' }]} /></div>)}<div className="row g8 wrap"><Btn size="sm" icon={Plus} onClick={() => set([...rows, { t: '', k: 'video' }])}>One more</Btn><Btn size="sm" icon={Camera} onClick={() => app.note('A picture that shows the wish')}>Add an example</Btn></div></div></Sheet>;
}
function CampSheet() {
  const app = useApp(); const [t, setT] = useState('');
  return <Sheet title="New campaign" foot={<Btn kind="go" full disabled={!t} onClick={() => { app.close(); app.toast(`${t} has its own folder now`); }}>{t ? 'Create it' : 'Give it a name'}</Btn>}><div className="stack"><Field label="Name" value={t} onChange={setT} placeholder="Spring lawn" /><Choose label="Starts" value="none" options={[{ id: 'none', label: 'No date yet' }, { id: 'jan', label: '1 January' }]} /><p className="muted">You get a folder in Google Drive and a line on the board that shows how far it is.</p></div></Sheet>;
}

/* --------------------------------------------------------------- one item */
export function ContentItem({ id }) {
  const made = useMade(); const x0 = CONTENT.find((y) => y.id === id); const x = x0 && made(x0);
  return x ? <Item key={x.id} x={x} /> : <NewItem />;
}
function Item({ x }) {
  const app = useApp();
  const [st, setSt] = useState(x.st); const [cap, setCap] = useState(x.id === 'k1' ? 'One shawl, four evenings. Which one is yours?' : ''); const [play, setPlay] = useState(false); const [wish, setWish] = useState(false);
  const [stamp, hit] = useStamp();
  const rest = CONTENT.filter((y) => y.st === 'check' && y.id !== x.id); const next = rest[0];
  const yes = () => { setSt('ready'); hit('Approved', () => { if (next && x.st === 'check') app.go('content-item', { id: next.id }, { replace: true }); app.toast(`${x.t} is ready to go out`, { undo: () => app.go('content-item', { id: x.id }, { replace: true }) }); }); };
  const no = () => app.open(<ChangeSheet x={x} onSend={(t) => { setSt('change'); app.close(); app.toast(`${x.by} gets it: “${t}”`, { undo: () => setSt('check') }); }} />);
  const foot = st === 'check' ? <div className="row g8"><Btn grow onClick={no}>Ask for a change</Btn><Btn grow kind="go" icon={Check} onClick={yes}>Approve</Btn></div>
    : st === 'ready' ? <Btn full kind="go" icon={Send} to="post-new" p={{ id: x.id }}>Post it</Btn> : st === 'out' ? <Btn full to="posts">See how it does</Btn> : <Btn full kind="go" icon={Upload} onClick={() => { setSt('check'); app.toast('Uploaded. Zoya looks at it'); }}>{st === 'change' ? 'Upload the new version' : 'Upload it'}</Btn>;
  const say = { check: 'Waits for your yes', change: `Asked for a change: ${x.note || 'a small one'}`, shoot: `To shoot: ${x.at}${x.place ? `, ${x.place}` : ''}`, idea: `Idea ${x.at.toLowerCase()}`, ready: `Ready. ${x.at}`, out: `Out since ${x.at}` }[st];
  const no0 = st === 'idea' || st === 'shoot';
  const more = <IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title={x.t} items={[{ label: 'Give it to somebody else', icon: UserRound, sub: `${x.by} has it now`, onClick: () => app.open(<GiveSheet x={x} />) }, { label: 'Say no for good', icon: AlertTriangle, onClick: () => { setSt('change'); app.toast('Not used. It stays in Google Drive'); } }, { label: 'Delete', icon: Trash2, tone: 'stop', onClick: () => app.open(<ConfirmSheet title={`Delete “${x.t}”?`} yes="Delete" onYes={() => { app.close(); app.back(); app.toast('Deleted. The file stays in Google Drive'); }}>It leaves the board and the calendar.</ConfirmSheet>) }]} />)} />;
  const media = <div className="mk-m"><Pic p={pic(x)} ratio={app.wide ? '4/5' : '1/1'} round={app.wide ? 10 : 0} play={x.kind === 'video' && !no0 && !play} dur={play ? `0:07 of ${x.dur}` : x.dur} style={no0 ? { opacity: 0.45 } : null} />{!no0 && <button type="button" className="mk-mt" aria-label={x.kind === 'video' ? (play ? 'Pause' : 'Play') : 'See it large'} onClick={() => (x.kind === 'video' ? setPlay(!play) : app.note('Full screen'))} />}{play && <span className="mk-pb"><i /></span>}
    <button type="button" className="mk-w" onClick={() => setWish(!wish)} aria-label="The example"><Pic p={{ ...pic(x), c: [...pic(x).c].reverse() }} ratio="1/1" round={6} /><span>Example</span></button>{no0 && <p className="mk-none">No {x.kind} yet</p>}</div>;
  return (
    <>{stamp}<Screen title={x.t} sub={x.st === 'check' && rest.length ? `${rest.length} more wait after this` : `${x.kind === 'video' ? 'Video' : 'Photos'} by ${x.by}`} actions={more} foot={foot} flush>
      <div className="mk-it">{media}
        <div className="stack mk-ib">
          <div className="row g12"><Avatar name={x.by} /><span className="grow"><b className="b7">{x.by}</b><span className={cx('t-sm', { check: 'c-move', change: 'c-wait', ready: 'c-go' }[st] || 'muted')} style={{ display: 'block', fontWeight: 600 }}>{say}</span></span></div>
          {wish && <Note>The example shows what Zoya asked for: soft light, hands in the picture, no text.</Note>}
          <Field label="Words under the post" area={3} value={cap} onChange={setCap} placeholder="Not written yet" hint={`${cap.length} of 2,200 letters`} />
          {!cap && <button type="button" className="sug mk-sg" onClick={() => setCap(`${prod(x.p).title}, made by hand. Which colour is yours?`)}><Tag ai>AI idea</Tag><p>{prod(x.p).title}, made by hand. Which colour is yours?</p><b>Use it</b></button>}
          <div className="card"><Row title="Goes to" val={<span className="row g4"><Channel k="ig" /><Channel k="fp" /></span>} onClick={() => app.note('Where it goes')} chev /><Row title="Goes out" val={x.id === 'k8' ? 'Thu 17 Dec, 18:00' : x.id === 'k9' ? 'Fri 18 Dec, 18:00' : st === 'out' ? x.at : 'No day yet'} to="content-calendar" chev /><Row title="Campaign" val={CAMPS.find((c) => c.items.includes(x.id))?.t || 'None'} onClick={() => app.open(<CampSheet />)} chev /></div>
          <Card title="What happened"><Timeline items={[...(x.was ? [{ t: `Given to ${x.by}`, s: 'Just now', tone: 'go' }] : []), ...(st === 'ready' ? [{ t: 'Approved', s: 'Just now', tone: 'go' }] : []), ...(x.changed ? [{ t: 'New version', s: `${x.was || x.by}, 1 day ago` }, { t: 'Hina asked for a change', s: '“Less talking at the start.” 2 days ago' }] : []), ...(!no0 ? [{ t: 'Uploaded', s: `${x.was || x.by}, ${x.changed ? '3 days' : x.at} ago` }] : []), { t: 'Planned', s: 'Zoya, 7 Dec' }]} /></Card>
        </div></div>
    </Screen></>
  );
}
const DOES = { zoya: 'Plans and writes', iqra: 'Pictures and videos, absent today', saad: 'Helps out', sana: 'Good with the camera' };
function GiveSheet({ x }) {
  const app = useApp(); const [w, setW] = useState('');
  const first = (p) => p.name.split(' ')[0]; const list = ['zoya', 'iqra', 'saad', 'sana'].map((id) => PEOPLE.find((p) => p.id === id));
  const give = () => { const before = app.store.get().makers; app.store.set((s) => ({ makers: { ...s.makers, [x.id]: w } })); app.close(); app.toast(`${w} has “${x.t}” now`, { undo: () => app.store.set(() => ({ makers: before })) }); };
  return (
    <Sheet title="Who takes it over?" sub={`“${x.t}”, ${x.by} has it now`} foot={<Btn kind="go" full disabled={!w} onClick={give}>{w ? `Give it to ${w}` : 'Pick a person'}</Btn>}>
      <div className="stack g8" role="radiogroup" aria-label="Who takes it over">{list.map((p) => { const n = first(p); const has = n === x.by; return <button type="button" key={p.id} className="opt" role="radio" aria-checked={w === n} disabled={has} onClick={() => setW(n)}><Avatar name={p.name} /><span className="grow"><b className="b7">{p.name}</b><span className="t-sm muted" style={{ display: 'block' }}>{has ? 'Has it now' : DOES[p.id]}</span></span></button>; })}</div>
      <p className="muted mt12">They see it on their first page and get a message.</p>
    </Sheet>
  );
}
function ChangeSheet({ x, onSend }) {
  const [t, setT] = useState(''); const [s, setS] = useState(12); const max = x.dur ? +x.dur.split(':')[1] : 0;
  const quick = ['Less yellow, please', 'Too dark', 'Show the price', 'Shorter start', 'Other music'];
  return (
    <Sheet title="What should change?" sub={`${x.by} gets it right away`} foot={<Btn kind="ink" full disabled={!t} onClick={() => onSend(t)}>{t ? `Send it to ${x.by.split(' ')[0]}` : 'Write or pick one'}</Btn>}>
      <div className="stack"><div className="row g8 wrap">{quick.map((q) => <button type="button" key={q} className="chip" aria-pressed={t === q} onClick={() => setT(q)}>{q}</button>)}</div><Field label="In your words" value={t} onChange={setT} area={2} placeholder="Less yellow, please" />{!!max && <Slider label="At this moment" v={s} set={setS} min={0} max={max} fmt={(v) => `0:${String(v).padStart(2, '0')}`} />}</div>
    </Sheet>
  );
}
function NewItem() {
  const app = useApp();
  const [f, setF] = useState(null); const [t, setT] = useState(''); const [p, setP] = useState(''); const [c, setC] = useState('none');
  const open = CONTENT.filter((x) => x.st === 'shoot' || x.st === 'change');
  const miss = !f ? 'Choose a photo or video' : !t ? 'Give it a title' : '';
  return (
    <Screen title="Upload" sub="It goes to Zoya for a check" foot={<Btn kind="go" full disabled={!!miss} onClick={() => { app.go('content', {}, { replace: true }); app.toast('Uploaded. Zoya looks at it'); }}>{miss || 'Send it for a check'}</Btn>}>
      <div className="w2"><div className="stack">
        {f ? <div className="mk-up"><Pic p={prod(p || 'pyjama')} ratio="4/5" play dur="0:22" /><button type="button" className="lk" onClick={() => setF(null)}>Take another one</button></div> : <div className="grid2"><button type="button" className="drop" onClick={() => setF('cam')}><Camera size={28} /><b>Camera</b></button><button type="button" className="drop" onClick={() => setF('file')}><Image size={28} /><b>From your phone</b></button></div>}
      </div><div className="stack">
        <div><span className="lbl">Was it asked for?</span><div className="stack g8">{open.map((x) => <button type="button" key={x.id} className="opt" role="radio" aria-checked={t === x.t} onClick={() => { setT(x.t); setP(x.p); setF(f || 'file'); }}><Thumb p={pic(x)} size={42} /><span className="grow"><b className="b7">{x.t}</b><span className="t-sm muted" style={{ display: 'block' }}>{x.st === 'change' ? `Change: ${x.note}` : x.at}</span></span></button>)}</div></div>
        <Field label="Title" value={t} onChange={setT} placeholder="Kids pyjama, 5 looks" />
        <Choose label="Campaign" value={c} onChange={setC} options={[{ id: 'none', label: 'None' }, ...CAMPS.map((x) => ({ id: x.id, label: x.t }))]} hint="The file goes into that folder in Google Drive" /></div></div>
    </Screen>
  );
}

/* -------------------------------------------------------------- the month */
export function ContentCalendar() {
  const app = useApp();
  const [d, setD] = useState(16);
  const [posts] = usePosts(); const by = (n) => posts.filter((x) => x.d === n); const ideas = { 22: CONTENT.find((x) => x.id === 'k6'), 26: { t: 'Wedding season starts', p: 'wallet', st: 'camp' } };
  const dow = (n) => ['Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon'][(n - 1) % 7];
  const here = by(d); const plan = (n) => app.open(<ActionSheet title={`${dow(n)} ${n} December`} sub="Nothing goes out on this day" items={[{ label: 'Use something that is ready', sub: 'Kurta in the sun, Three soaps', icon: Check, to: 'post-new' }, { label: 'Plan something new', icon: Plus, onClick: () => app.open(<PlanSheet />) }]} />);
  const cell = (n) => { const l = by(n); const i = ideas[n]; return app.wide ? <>{l.map((x) => <span key={x.id} className={cx('mk-day', x.st)}><Thumb p={prod(x.p)} size={30} /><em>{x.t}</em></span>)}{i && <span className="mk-day idea"><Thumb p={prod(i.p)} size={30} /><em>{i.t}</em></span>}</> : <span className="mk-dots">{l.map((x) => <i key={x.id} className={x.st} />)}{i && <i className="idea" />}</span>; };
  const list = d === 16 ? [16, 17, 18, 22, 26] : [d];
  return (
    <Screen title="December" sub="What goes out when" foot={<Btn full kind="go" icon={Plus} onClick={() => (here.length || ideas[d] ? app.go('post-new', {}, { push: true }) : plan(d))}>Plan a post for {d === 16 ? 'today' : `${dow(d)} ${d}`}</Btn>}>
      <div className="stack">
        <div className="card mk-cal"><MonthGrid tall value={app.wide ? undefined : d} onPick={(n) => { setD(n); if (app.wide && !by(n).length && !ideas[n] && n >= 16) plan(n); else if (app.wide && by(n)[0]) app.go('posts', {}, { push: true }); }} cell={cell} /></div>
        {!by(19).length && <Note tone="wait" action={<Btn size="sm" onClick={() => { setD(19); plan(19); }}>Fill it</Btn>}>Nothing goes out from 19 to 21 December, a weekend when people shop.</Note>}
        {!app.wide && list.map((n) => <section key={n}><div className="sec"><h2 className="h">{n === 16 ? 'Today' : `${dow(n)} ${n}`}</h2></div><div className="card">{by(n).map((x) => <PostRow key={x.id} x={x} />)}{ideas[n] && <Row lead={<Thumb p={prod(ideas[n].p)} size={48} />} title={ideas[n].t} sub={ideas[n].st === 'camp' ? 'Campaign' : 'Only an idea'} to={ideas[n].st === 'camp' ? 'content' : 'content-item'} p={{ id: ideas[n].id }} chev />}{!by(n).length && !ideas[n] && <Row title="Nothing yet" sub="Tap to plan something" onClick={() => plan(n)} chev />}</div></section>)}
      </div>
    </Screen>
  );
}
const PostRow = ({ x }) => <Row lead={<Thumb p={prod(x.p)} size={48} />} title={x.t} sub={`${x.at.split(', ')[1] || x.at}, ${x.kind}`} trail={<span className="row g4">{x.on.map((k) => <Channel key={k} k={k} size={22} />)}</span>} to="posts" />;

/* ------------------------------------------------------------------ posts */
export function Posts() {
  const app = useApp();
  const [list, set] = usePosts();
  const next = list.filter((x) => x.st === 'next'); const bad = list.filter((x) => x.st === 'bad'); const plan = list.filter((x) => x.st === 'plan'); const out = list.filter((x) => x.st === 'out');
  const off = (x) => { const before = list; set(list.filter((y) => y.id !== x.id)); app.toast('It does not go out', { undo: () => set(before) }); };
  const fix = (x) => app.open(<CropSheet x={x} onDone={() => { set(list.map((y) => (y.id === x.id ? { ...y, st: 'out', on: ['ig', 'fp'], views: 310, orders: 0, at: 'Just now' } : y))); app.close(); app.toast('It is on Instagram now'); }} />);
  const soon = (x) => <section key={x.id} className="card mk-next"><Pic p={prod(x.p)} ratio="4/5" play={x.kind === 'Reel'} dur={x.dur} /><div className="grow"><Tag tone="move" icon={Clock}>In 7 h 20 min</Tag><b className="mk-t mt8">{x.t}</b><p className="mk-cap">{x.cap}</p><div className="row g6 mt12">{x.on.map((k) => <Channel key={k} k={k} size={24} />)}<span className="muted t-sm">today at 20:00</span></div><div className="row g8 mt12"><Btn size="sm" to="post-new" p={{ id: x.id }}>Change</Btn><Btn size="sm" kind="quiet" onClick={() => off(x)}>Stop</Btn></div></div></section>;
  return (
    <Screen head="marketing" actions={<IconBtn icon={CalendarDays} label="Calendar" to="content-calendar" />} foot={<Btn kind="go" full icon={Plus} to="post-new">New post</Btn>}>
      <div className="w2">
        <div className="stack">
          {next.filter((x) => x.fresh).map(soon)}
          {bad.map((x) => <section key={x.id} className="card mk-bad"><Pic p={prod(x.p)} ratio="3/1" round={6} /><div><Tag tone="stop">Not on Instagram</Tag><b className="mk-t mt8">{x.t}</b><p>{x.say}</p><div className="row g8 mt12"><Btn size="sm" grow onClick={() => fix(x)}>Cut it and send again</Btn><Btn size="sm" kind="quiet" onClick={() => { set(list.map((y) => (y.id === x.id ? { ...y, st: 'out', views: 2100, orders: 0 } : y))); app.toast('Only Facebook has it'); }}>Leave it</Btn></div></div></section>)}
          {next.filter((x) => !x.fresh).map(soon)}
          <Card title="Planned" pad={false}>{plan.map((x) => <Row key={x.id} lead={<Thumb p={prod(x.p)} size={48} />} title={x.t} sub={`${x.at}. ${x.cap ? '' : 'Words are missing'}`} trail={<span className="row g4">{x.on.map((k) => <Channel key={k} k={k} size={22} />)}</span>} to="post-new" p={{ id: x.id }} />)}</Card>
        </div>
        <div className="stack"><div className="sec"><h2 className="h">Out</h2></div><div className="mk-g wide">{out.map((x) => <button type="button" key={x.id} className="mk-c" onClick={() => app.open(<OutSheet x={x} />)}><Pic p={prod(x.p)} ratio="1/1" play={x.kind === 'Reel'} dur={x.dur} /><b className="cut">{x.t}</b><small>{x.views ? `${fmt(x.views)} views` : x.at}{x.orders ? <>, <b className="b7">{x.orders} orders</b></> : ''}</small></button>)}</div></div>
      </div>
    </Screen>
  );
}
function OutSheet({ x }) {
  const app = useApp();
  return <Sheet title={x.t} sub={`${x.kind}, ${x.at}`} foot={<div className="row g8">{x.on.map((k) => <Btn key={k} grow onClick={() => app.note(k === 'ig' ? 'Instagram' : 'Facebook')}>Open on {k === 'ig' ? 'Instagram' : 'Facebook'}</Btn>)}</div>}><div className="stack"><Pic p={prod(x.p)} ratio="16/9" play={x.kind === 'Reel'} dur={x.dur} /><p className="t-xl b8">{x.views ? `${fmt(x.views)} people saw it, ${x.orders} ordered.` : 'It is out. The first numbers come in an hour.'}</p><p className="muted">Orders count when somebody comes from the post to your shop or your chat.</p></div></Sheet>;
}
function CropSheet({ x, onDone }) {
  const [s, set] = useState(50);
  return <Sheet title="Cut it for Instagram" sub="The bright part stays" foot={<Btn kind="go" full onClick={onDone}>Send to Instagram</Btn>}><div className="stack"><div className="mk-crop" style={{ '--x': `${(s / 100) * 36}%` }}><Pic p={prod(x.p)} ratio="3/1" round={6} /><i /></div><Slider label="Move the cut" v={s} set={set} fmt={(v) => (v < 35 ? 'Left' : v > 65 ? 'Right' : 'Middle')} /></div></Sheet>;
}

/* --------------------------------------------------------------- new post */
export function PostNew({ id }) {
  const app = useApp();
  const [posts, setPosts] = usePosts(); const from = posts.find((x) => x.id === id) || CONTENT.find((x) => x.id === id);
  const [pics, setPics] = useState(from ? [from.p] : []); const [cap, setCap] = useState(from?.cap || ''); const [on, setOn] = useState({ ig: true, fp: true }); const [when, setWhen] = useState('eve'); const [view, setView] = useState('ig');
  const [stamp, hit] = useStamp();
  const tags = (cap.match(/#\w+/g) || []).length; const n = +on.ig + +on.fp;
  const miss = !n ? 'Pick where it goes' : !pics.length && on.ig ? 'Instagram needs a picture' : !pics.length && !cap ? 'Add a picture or words' : cap.length > 2200 ? 'Too long for Instagram' : tags > 30 ? 'Instagram takes 30 hashtags' : '';
  const at = { now: 'now', eve: 'today at 20:00', day: 'on Sat 19 Dec at 18:00' }[when];
  const add = () => app.open(<Sheet title="Add a picture" sub="Approved ones, or from your phone"><div className="mk-g">{['kurta', 'soap', 'shawl', 'candle', 'throw', 'mug'].map((p) => <button type="button" key={p} className="mk-c" onClick={() => { setPics([...pics, p]); app.close(); }}><Pic p={prod(p)} ratio="1/1" /><b className="cut">{prod(p).title}</b></button>)}</div><Btn full icon={Camera} onClick={() => app.note('Camera')}>Camera or phone</Btn></Sheet>);
  const go = () => {
    const word = cap.trim().split(/[.?!\n]/)[0].trim(); const t = from?.t || (word && word.length < 34 ? word : pics[0] ? prod(pics[0]).title : 'New post');
    const kind = from && (from.kind === 'Reel' || from.kind === 'video') ? 'Reel' : pics.length > 1 ? `${pics.length} photos` : 'Photo';
    const day = { now: { st: 'out', at: 'Just now', d: 16, views: 0, orders: 0 }, eve: { st: 'next', at: 'Today 20:00', d: 16 }, day: { st: 'plan', at: 'Sat 19 Dec, 18:00', d: 19 } }[when];
    const x = { id: from?.id || `n${posts.length}`, t, p: pics[0] || 'box', kind, dur: from?.dur, on: ['ig', 'fp'].filter((k) => on[k]), cap, fresh: true, ...day };
    setPosts((l) => [x, ...l.filter((y) => y.id !== x.id && y.t !== x.t)]);
    hit(when === 'now' ? 'Posted' : 'Planned', () => { app.go('posts', {}, { replace: true }); app.toast(when === 'now' ? `“${t}” is out` : `“${t}” goes out ${at}`, { undo: () => setPosts(posts) }); });
  };
  const prev = <article className="mk-ph"><header><span className="av s" style={{ background: 'var(--ink)', color: 'var(--paper)' }}>ML</span><span className="grow"><b>{view === 'ig' ? 'meher.lane' : 'Meher Lane'}</b><small>{view === 'ig' ? 'Lahore' : 'Just now'}</small></span><MoreVertical size={18} /></header>{view === 'fp' && cap && <p>{cap}</p>}{pics.length ? <div className="mk-pv"><Pic p={prod(pics[0])} ratio="1/1" round={0} />{pics.length > 1 && <span className="pic-d">1 of {pics.length}</span>}</div> : <button type="button" className="mk-add" onClick={add}><Image size={30} /><b>Add a picture or video</b></button>}<footer><Heart size={22} /><MessageCircle size={22} /><Send size={21} /></footer>{view === 'ig' && <p><b>meher.lane</b> {cap || <span className="muted">Your words</span>}</p>}</article>;
  return (
    <>{stamp}<Screen title={from ? 'Post it' : 'New post'} sub="Facebook and Instagram" foot={<Btn kind="go" full disabled={!!miss} onClick={go}>{miss || (when === 'now' ? 'Post it now' : `Post it ${at}`)}</Btn>}>
      <div className="w2"><div className="stack">{on.ig && on.fp && <Seg value={view} onChange={setView} items={[{ id: 'ig', label: 'On Instagram' }, { id: 'fp', label: 'On Facebook' }]} />}{prev}
        {!!pics.length && <div className="side mk-thumbs">{pics.map((p, i) => <button type="button" key={p + i} aria-label={`Remove picture ${i + 1}`} onClick={() => setPics(pics.filter((_, j) => j !== i))}><Thumb p={prod(p)} size={60} /><Trash2 size={15} /></button>)}{pics.length < 10 && <button type="button" className="mk-plus" aria-label="Add a picture" onClick={add}><Plus size={22} /></button>}</div>}</div>
      <div className="stack"><section className="card p16 stack"><Field label="Words" area={4} value={cap} onChange={setCap} placeholder="What should people know?" hint={`${fmt(cap.length)} of 2,200 letters, ${tags} of 30 hashtags`} />
        {!cap && !!pics.length && <button type="button" className="sug mk-sg" style={{ margin: 0 }} onClick={() => setCap(`${prod(pics[0]).title}, made by hand in small batches. Write us and it is with you in three days. #meherlane`)}><Tag ai>AI idea</Tag><p>{prod(pics[0]).title}, made by hand in small batches. Write us and it is with you in three days. #meherlane</p><b>Use it</b></button>}</section>
        <section className="card"><Toggle lead={<Channel k="ig" size={34} />} title="Instagram" sub="@meherlane" on={on.ig} set={(v) => setOn({ ...on, ig: v })} /><Toggle lead={<Channel k="fp" size={34} />} title="Facebook" sub="Meher Lane" on={on.fp} set={(v) => setOn({ ...on, fp: v })} /></section>
        <Options value={when} onChange={setWhen} options={[{ id: 'eve', label: 'Today at 20:00', sub: 'Most of your followers are online then' }, { id: 'now', label: 'Now' }, { id: 'day', label: 'Sat 19 Dec, 18:00', sub: 'Nothing goes out that weekend yet' }]} /></div></div>
    </Screen></>
  );
}
