/* Growth Lab: what the team did, what it wants, and how to stop it. */
import { useState } from 'react';
import { BookOpen, Check, Palette, ShieldCheck, SlidersHorizontal, Trophy, Wand2, Eye } from 'lucide-react';
import { Btn, Card, Choose, Empty, Field, Link, Meter, Money, Note, Options, Pic, Row, Screen, Seg, Sheet, Slider, Switch, Tag, Thumb, Toggle, Tools, WaBubble, fmt, useApp, useShop, useStamp } from '../../kit/index.jsx';
import { prod } from '../../data/shop.js';
import { EVEN, earned, useAds } from '../ads/parts.jsx';

export const cx = (...a) => a.filter(Boolean).join(' ');
const FREE = [{ id: 'say', label: 'Suggests' }, { id: 'ask', label: 'Asks me' }, { id: 'do', label: 'Works alone' }];
export const CREW = [
  { id: 'plan', t: 'Plan', now: 'Wrote this week on Monday', f: 'ask', s: 'One plan a week, on Monday at 9:00' },
  { id: 'ads', t: 'Ads', now: 'Wants Rs 2,800 more for Winter shawls', f: 'ask', s: 'Budgets up and down, stops what loses' },
  { id: 'pic', t: 'Pictures and video', now: 'Making a mug video, ready at 13:30', f: 'do', s: 'From your own product photos' },
  { id: 'post', t: 'Posts', now: 'Friday post waits for you', f: 'ask', s: 'Facebook and Instagram' },
  { id: 'msg', t: 'Messages', now: 'A message to 690 people waits', f: 'ask', s: 'WhatsApp, only with approved texts' },
  { id: 'web', t: 'Search', now: 'Rewrote 3 product texts yesterday', f: 'do', s: 'Product texts that people find' },
  { id: 'spy', t: 'Rivals', now: 'Looks every morning, 2 new ads today', f: 'do', s: 'Only reads what everybody can see' },
];
export const useLab = () => useShop((s) => ({ on: s.lab?.on !== false, free: s.lab?.free || {}, done: s.lab?.done || {}, more: s.lab?.more || [], grow: s.lab?.grow || { ad: 'none', share: 30, line: 1.5 } }));
/** Everything that waits or waited for a yes, also what you had made yourself. */
const wants = (lab) => [...WANT, ...lab.more];
export const setLab = (app, x) => app.store.set((s) => ({ lab: { ...s.lab, ...x } }));
const freeOf = (lab, c) => lab.free[c.id] || c.f;
const LEFT = (lab) => wants(lab).filter((w) => !lab.done[w.id]).length;

/* ------------------------------------------------------------- first page */
const DAYS = [
  ['Mon', 14, [['Plan', 'Week planned: shawls first, mugs second', 1], ['Posts', 'Shawl on blue wall, 1,240 saw it', 1]]],
  ['Tue', 15, [['Search', '3 product texts rewritten', 1, 'You can undo this'], ['Ads', 'Stopped “Soap gift set”, it lost Rs 640 a day', 1]]],
  ['Wed', 16, [['Rivals', 'Two new shawl ads at Bano Weaves', 1], ['Pictures and video', 'Mug video, 18 seconds', 2, 'Ready at 13:30'], ['Ads', 'Rs 2,800 more a day for Winter shawls', 3]]],
  ['Thu', 17, [['Messages', '690 people who slip away', 3, 'At 18:00, if you say yes']]],
  ['Fri', 18, [['Posts', 'Khaddar throw, before the cold days', 3, 'At 19:30, if you say yes']]],
  ['Sat', 19, [['Search', 'Article: how to wash block print', 0]]],
  ['Sun', 20, [['Plan', 'Looks back: what worked, what did not', 0]]],
];
export function Lab() {
  const app = useApp(); const lab = useLab(); const n = LEFT(lab); const [crew, setCrew] = useState(false);
  const diary = (
    <section className="card lb-week"><div className="card-h"><h2 className="h grow">This week</h2><Link onClick={() => app.toast('It plans again, about 2 minutes')}>Plan again</Link></div>
      <ol>{DAYS.map(([d, no, l]) => <li key={d} className={cx(no === 16 && 'now', no < 16 && 'past')}><span className="lb-d"><b>{no}</b><small>{d}</small></span><div>{l.map(([w, t, k, s]) => <button type="button" key={t} onClick={() => (k === 3 ? app.go('lab-approvals', {}, { push: true }) : app.open(<DoneSheet w={w} t={t} k={k} s={s} />))}><i className={`k${k}`}>{k === 1 && <Check size={13} strokeWidth={4} />}</i><span><b>{t}</b><small>{w}{s ? `. ${s}` : ''}</small></span></button>)}</div></li>)}</ol></section>
  );
  const run = (
    <section className="card lb-90"><h2>Day 24 of 90</h2><p>Kept sales were Rs 2.42m a week when it started. Now they are <b>Rs 2.72m</b>.</p>
      <div className="lb-ph">{[['Test', 30], ['Grow what works', 30], ['Widen', 30]].map(([t], i) => <span key={t} className={i === 0 ? 'now' : ''}><i style={{ width: i === 0 ? '80%' : 0 }} /><small>{t}</small></span>)}</div></section>
  );
  const team = (
    <Card title="Who works for you" pad={false} link={<Link to="lab-settings">Limits</Link>}>{(crew || app.wide ? CREW : CREW.slice(0, 4)).map((c) => <button type="button" key={c.id} className="lb-crew" onClick={() => app.open(<FreeSheet c={c} />)}><span className="grow"><b>{c.t}</b><small>{c.now}</small></span><span className={cx('lb-f', freeOf(lab, c))}>{FREE.find((x) => x.id === freeOf(lab, c)).label}</span></button>)}{!crew && !app.wide && <div className="c"><Link onClick={() => setCrew(true)}>Show all 7</Link></div>}</Card>
  );
  return (
    <Screen head="marketing">
      <Tools items={[{ to: 'lab-studio', label: 'Make something', icon: Wand2 }, { to: 'lab-creative', label: 'What works', icon: Trophy }, { to: 'lab-rivals', label: 'Rivals', icon: Eye, n: 2 }, { to: 'lab-memory', label: 'Memory', icon: BookOpen }, { to: 'lab-brand', label: 'Your style', icon: Palette }, { to: 'lab-settings', label: 'Limits', icon: SlidersHorizontal }]} />
      {!lab.on && <Note tone="stop" action={<Btn size="sm" kind="ink" onClick={() => setLab(app, { on: true })}>Start again</Btn>}>Everything is stopped. Nothing new is made, sent or spent.</Note>}
      <div className={app.wide ? 'w21' : 'stack'}>
        <div className="stack">
          {n > 0 ? <section className="card lb-ask"><span className="grow"><h2>{n} {n === 1 ? 'thing waits' : 'things wait'} for your yes</h2><p>{wants(lab).filter((w) => !lab.done[w.id]).map((w) => w.short).join(' · ')}</p></span><Btn kind="go" full={!app.wide} to="lab-approvals">Look at {n === 1 ? 'it' : 'them'}</Btn></section> : <Note tone="go">Nothing waits for you.</Note>}
          {diary}
        </div>
        <div className="stack">{run}{team}</div>
      </div>
    </Screen>
  );
}
function DoneSheet({ w, t, k, s }) {
  const app = useApp(); const can = /text|Stopped/.test(t);
  return <Sheet title={t} sub={w} foot={k === 1 && can ? <Btn full onClick={() => { app.close(); app.toast('It is as it was before'); }}>Undo this</Btn> : <Btn full onClick={() => app.close()}>Close</Btn>}>
    <p style={{ lineHeight: 1.45 }}>{k === 1 ? (can ? 'It did this alone, because you allowed it. You can take it back for 30 days.' : 'Done. The result goes into the review on Sunday.') : k === 2 ? `${s}. It shows you the video before anybody else sees it.` : 'Planned. Nothing has started, and you can still say no when it is ready.'}</p></Sheet>;
}
function FreeSheet({ c }) {
  const app = useApp(); const lab = useLab(); const cur = freeOf(lab, c); const [v, set] = useState(cur);
  return <Sheet title={c.t} sub={c.s} foot={<Btn kind="go" full disabled={v === cur} onClick={() => { setLab(app, { free: { ...lab.free, [c.id]: v } }); app.close(); app.toast(`${c.t}: ${FREE.find((x) => x.id === v).label.toLowerCase()}`, { undo: () => setLab(app, { free: lab.free }) }); }}>{v === cur ? 'Stays like this' : 'Change it'}</Btn>}>
    <Options value={v} onChange={set} options={[{ id: 'say', label: 'Suggests', sub: 'It writes an idea, you do the work' }, { id: 'ask', label: 'Asks me', sub: 'It prepares everything and waits for your yes' }, { id: 'do', label: 'Works alone', sub: 'Inside your limits. You see it afterwards' }]} />
    {['ads', 'msg'].includes(c.id) && <p className="t-sm muted mt12">{c.id === 'ads' ? 'Starting a new ad always needs your yes.' : 'The first message to a group always needs your yes.'}</p>}</Sheet>;
}

/* ------------------------------------------------------------ the letters */
export const WANT = [
  { id: 'ads', who: 'Ads', short: 'More money for shawls', t: 'Spend Rs 2,800 more a day on Winter shawls', why: ['Each rupee brings 3.5 back, you earn from 1.9.', 'It has done so for 14 days, and 64 shawls are on the shelf.'], cost: 'Rs 16,800 a day instead of 14,000', risk: 'New money often brings less. If it falls under 1.9 for 3 days, it goes back by itself.', ok: ['Not more than 20% in one step', 'Under your limit of Rs 25,000 a week', 'No change on this ad since 9 December'], yes: 'Yes, add Rs 2,800 a day', did: 'Winter shawls now has Rs 16,800 a day' },
  { id: 'post', who: 'Posts', short: 'A post for Friday', t: 'Post the khaddar throw on Friday at 19:30', why: ['Nights get cold from Saturday.', 'Posts with a hand in the picture got twice the saves this month.'], cost: 'Nothing', risk: '31 throws are left. At the usual pace they last 9 days.', ok: ['The price is the one in your shop', 'No word from your “never” list', 'Not the same as any post in 14 days'], yes: 'Yes, post it on Friday', did: 'The post goes out on Friday at 19:30', cap: 'Raat thandi hai? Khaddar throw, handwoven, Rs 3,850. Delivery all over Pakistan, pay at the door.' },
  { id: 'msg', who: 'Messages', short: 'A message to 690 people', t: 'Write to 690 customers who slip away', why: ['They used to buy every 31 days and have been quiet for 62.', 'The same message in October brought 38 orders from 702 people.'], cost: 'About Rs 4,900 to Meta', risk: 'Some will say STOP. In October it was 6.', ok: ['Nobody who said STOP is in the list', '16 days since the last message to them', 'Meta approved this text'], yes: 'Yes, send it on Thursday', did: 'The message goes out on Thursday at 18:00' },
];
export function Approvals() {
  const app = useApp(); const lab = useLab(); const list = wants(lab).filter((w) => !lab.done[w.id]); const [i, setI] = useState(0); const w = list[Math.min(i, list.length - 1)]; const [stamp, hit] = useStamp(); const [old, setOld] = useState(false);
  const mark = (id, v) => setLab(app, { done: { ...lab.done, [id]: v } }); const back = (id) => { const d = { ...app.store.get().lab.done }; delete d[id]; setLab(app, { done: d }); };
  const yes = () => hit('Yes', () => { mark(w.id, 'yes'); app.toast(w.did, { undo: () => back(w.id) }); });
  if (!w || old) return (
    <Screen title="For your yes" sub={old ? 'Answered before' : 'Nothing waits'} back={old && w ? () => setOld(false) : undefined}>
      {!w && <Card><Empty icon={Check} title="All answered">New ideas come on Monday, or when something changes.</Empty></Card>}
      <Card title="Answered" pad={false}>{[...wants(lab).filter((x) => lab.done[x.id]).map((x) => [x.t, lab.done[x.id], 'Just now', x.id]), ['Rs 1,500 more a day for Khaddar throw', 'yes', '9 December, brings 3.4 back per rupee'], ['Post: soap set with 20% off', 'no', '8 December, you said: no discounts in December'], ['Message to people who left a cart', 'yes', '4 December, 21 orders']].map(([t, v, s, id]) => <Row key={t} still wrap title={t} sub={s} trail={<span className="row g8"><Tag tone={v === 'yes' ? 'go' : undefined}>{v === 'yes' ? 'Yes' : 'No'}</Tag>{id && <Link onClick={() => back(id)}>Undo</Link>}</span>} />)}</Card>
    </Screen>
  );
  return (
    <Screen className="lb-dec" title="For your yes" sub={`${list.indexOf(w) + 1} of ${list.length}`} actions={<Link onClick={() => setOld(true)}>Answered</Link>}
      foot={<><Btn onClick={() => app.open(<NoSheet w={w} done={(r) => { mark(w.id, 'no'); app.toast(r ? 'It remembers this' : 'Not this time', { undo: () => back(w.id) }); }} />)}>No</Btn><Btn kind="go" grow onClick={yes}>{w.yes}</Btn></>}>
      {stamp}
      <div className={app.wide ? 'lb-desk' : ''}>
        {app.wide && <nav className="lb-pile">{list.map((x, k) => <button type="button" key={x.id} aria-current={x.id === w.id} onClick={() => setI(k)}><small>{x.who}</small><b>{x.short}</b></button>)}</nav>}
        <div className={cx('lb-stack', list.length > 1 && 'more')}><article key={w.id} className="lb-let">
          <small>{w.who}</small><h2>{w.t}</h2>
          <div className={w.id === 'ads' ? '' : 'lb-two'}>
            <div>{w.why.map((x) => <p key={x}>{x}</p>)}
              <dl><div><dt>Costs</dt><dd>{w.cost}</dd></div><div><dt>Can go wrong</dt><dd>{w.risk}</dd></div></dl>
              <ul>{w.ok.map((x) => <li key={x}><ShieldCheck size={17} />{x}</li>)}</ul></div>
            <What w={w} /></div>
        </article></div>
      </div>
      {!app.wide && list.length > 1 && <div className="c"><Link onClick={() => setI((i + 1) % list.length)}>Later, show the next one</Link></div>}
    </Screen>
  );
}
/** The thing itself, the way it will look. */
function What({ w }) {
  const app = useApp(); const [cap, setCap] = useState(w.cap); const [day, setDay] = useState(16800);
  if (w.id === 'ads') return <div className="lb-mny"><span><small>Now</small><Money v={14000} size={27} /></span><i /><span><small>From today</small><Money v={day} size={36} /></span><div className="side">{[15400, 16800].map((v) => <button type="button" key={v} className="chip" aria-pressed={v === day} onClick={() => setDay(v)}>+ Rs {fmt(v - 14000)}</button>)}</div></div>;
  if (w.kind === 'vid') return <div className="lb-post"><Pic p={prod(w.p)} ratio="4/5" play dur="0:18" text={w.line} /></div>;
  if (w.id === 'post') return <div className="lb-post"><Pic p={prod('throw')} ratio="4/3" /><p>{cap}</p><div className="row between"><small className="muted">Facebook and Instagram</small><Link onClick={() => app.open(<EditSheet v={cap} set={setCap} />)}>Change the text</Link></div></div>;
  return <div className="lb-wa"><WaBubble pic={prod('shawl')} body="Salam Ayesha, it has been a while. Our indigo shawls are back, printed last week. Shall we keep one for you?" buttons={['Show me', 'Stop messages']} /></div>;
}
function EditSheet({ v, set }) { const app = useApp(); const [t, setT] = useState(v); return <Sheet title="Text of the post" foot={<Btn kind="go" full disabled={!t.trim()} onClick={() => { set(t); app.close(); }}>Use this text</Btn>}><Field area label="Text" value={t} onChange={setT} /><p className="t-sm muted mt8">It is checked again for prices and words you never use.</p></Sheet>; }
function NoSheet({ w, done }) {
  const app = useApp(); const [r, setR] = useState(null); const [t, setT] = useState(''); const L = { ads: ['Not more money now', 'I do not trust the numbers', 'Wait until January'], post: ['I do not like the picture', 'The text does not sound like us', 'Not this product'], msg: ['Too many messages', 'Wrong people', 'Wrong time'] }[w.id] || ['I do not like the presenter', 'The voice does not fit us', 'Not this product'];
  return <Sheet title="Why not?" sub="It learns from this and does not ask the same again" foot={<><Btn onClick={() => { app.close(); done(); }}>Just no</Btn><Btn kind="ink" grow disabled={!r && !t.trim()} onClick={() => { app.close(); done(r || t); }}>No, and remember it</Btn></>}><div className="stack"><Options value={r} onChange={setR} options={L.map((x) => ({ id: x, label: x }))} /><Field label="Or in your words" value={t} onChange={setT} /></div></Sheet>;
}

/* ---------------------------------------------------------------- limits */
/* Part of what a good ad leaves goes back into the same ad. The team never begins this by itself. */
function Grow({ lab }) {
  const app = useApp(); const { list } = useAds(); const g = lab.grow; const set = (x) => setLab(app, { grow: { ...g, ...x } }); const c = list.find((x) => x.id === g.ad); const left = c ? Math.max(0, earned(c)) : 0; const day = (left * g.share) / 100 / 16;
  return (
    <Card title="Money to grow with" sub="Part of the profit of one ad goes back into it"><div className="col g20">
      <Choose label="It may grow" value={g.ad} onChange={(ad) => set({ ad })} options={[{ id: 'none', label: 'No ad' }, ...list.filter((x) => x.on && x.per > EVEN).map((x) => ({ id: x.id, label: x.name, sub: `${x.per} back per rupee`, lead: <Thumb p={prod(x.p)} size={36} /> }))]} />
      {c && <><Slider label="Of the profit goes back in" v={g.share} set={(share) => set({ share })} min={10} max={60} step={5} fmt={(x) => `${x}%`} hint={`It left you Rs ${fmt(left)} this month. That makes about Rs ${fmt(Math.round(day / 100) * 100)} a day more.`} />
        <Slider label="It stops when 3 days bring less than" v={g.line} set={(line) => set({ line })} min={1} max={3} step={0.1} fmt={(x) => x.toFixed(1)} hint={g.line < EVEN ? `Back for one rupee. You earn from ${EVEN} on.` : 'Back for one rupee. It stops before you lose money.'} /></>}
      <p className="t-sm muted">The team never starts spending on its own. The first rupee waits for your yes.</p></div></Card>
  );
}
export function LabSettings() {
  const app = useApp(); const lab = useLab(); const [v, setV] = useState({ spend: 25000, step: 20, disc: 10, gap: 14, posts: 1, make: 12000 }); const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
  const stop = () => { setLab(app, { on: !lab.on }); app.toast(lab.on ? 'Everything is stopped' : 'The team works again', { undo: () => setLab(app, { on: lab.on }) }); };
  return (
    <Screen title="Limits" sub="What the team may do without you">
      <div className={app.wide ? 'w2' : 'stack'}>
        <div className="stack">
          <section className={cx('card lb-stop', !lab.on && 'off')}><span className="grow"><h2>{lab.on ? 'The team is working' : 'Everything is stopped'}</h2><p className="muted">{lab.on ? 'Running ads and planned posts stay when you stop it.' : 'Nothing new is made, sent or spent.'}</p></span><Btn kind={lab.on ? 'stop' : 'go'} onClick={stop}>{lab.on ? 'Stop all' : 'Start'}</Btn></section>
          <Card title="How free each one is"><div className="stack">{CREW.map((c) => <div key={c.id}><b className="lbl">{c.t}</b><Seg value={freeOf(lab, c)} onChange={(x) => setLab(app, { free: { ...lab.free, [c.id]: x } })} items={FREE} /></div>)}</div></Card>
        </div>
        <div className="stack">
          <Card title="Money"><div className="col g20">
            <Slider label="New ad money in a week" v={v.spend} set={set('spend')} min={0} max={100000} step={5000} fmt={(x) => (x ? `Rs ${fmt(x)}` : 'None')} />
            <Slider label="One step up or down" v={v.step} set={set('step')} min={5} max={50} step={5} fmt={(x) => `${x}%`} hint={v.step > 20 ? 'Above 20% an ad starts learning again' : null} />
            <Slider label="Highest discount it may offer" v={v.disc} set={set('disc')} min={0} max={30} step={5} fmt={(x) => (x ? `${x}%` : 'None')} /></div></Card>
          <Grow lab={lab} />
          <Card title="Customers"><div className="col g20">
            <Slider label="Days between two messages to one person" v={v.gap} set={set('gap')} min={7} max={60} step={1} fmt={(x) => `${x} days`} />
            <Slider label="Posts in a day" v={v.posts} set={set('posts')} min={1} max={4} fmt={(x) => x} /></div></Card>
          <Card title="Making pictures and videos"><div className="row between base"><span><span className="code" style={{ fontSize: 34 }}>Rs 5,340</span> <span className="muted">in December</span></span><span className="muted t-sm">4 videos, 11 pictures</span></div><div className="mt8"><Meter v={(5340 / v.make) * 100} /></div>
            <div className="mt16"><Slider label="It stops at" v={v.make} set={set('make')} min={2000} max={40000} step={1000} fmt={(x) => `Rs ${fmt(x)}`} hint="It comes on the CodesApp bill." /></div></Card>
          <Card title="It always asks you" pad={false}>{['To start a new ad', 'To write to a group for the first time', 'To change a price', 'To use a speaking person in a video'].map((t) => <div key={t} className="lb-al"><ShieldCheck size={18} />{t}</div>)}</Card>
        </div>
      </div>
    </Screen>
  );
}
