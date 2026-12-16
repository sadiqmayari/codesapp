/* Writing to many customers: broadcasts and the messages Meta has approved. */
import { useRef, useState } from 'react';
import { CalendarClock, Check, Copy, Image, MoreVertical, Pause, Pencil, Plus, RefreshCw, Send, TestTube2, Trash2, Undo2, Users } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Card, Checks, Chips, Choose, ConfirmSheet, Field, IconBtn, Link, Meter, Money, Note, Options, Row, Screen, Seg, Sheet, Tag, WaBubble, Wizard, fmt, useApp, useStamp } from '../../kit/index.jsx';
import { Thumb } from '../../kit/index.jsx';
import { PRODUCTS, prod } from '../../data/shop.js';
import { CONTACTS, SEGMENTS } from '../../data/facts.js';
import { BLANKS, MAIL, MSGS, fill } from './data.js';

const cx = (...a) => a.filter(Boolean).join(' ');
const TPL = { b1: 'winter', b2: 'arrival', b3: 'stock', b4: 'thanks', b5: 'wedding', b6: 'winter' };
const msg = (id) => MSGS.find((x) => x.id === id);
/* A blank looks like a blank, a filled one is bold. */
export const Text = ({ t, x }) => <>{t.split(/(\{[^}]+\})/).map((s, i) => (s[0] === '{' ? (x ? <b key={i}>{x[s.slice(1, -1)] ?? BLANKS[s.slice(1, -1)] ?? s}</b> : <span key={i} className="mk-bl">{s.slice(1, -1)}</span>) : s))}</>;

/* ------------------------------------------------------------- broadcasts */
export function Broadcasts() {
  const app = useApp();
  const [list, set] = useState(MAIL);
  const out = list.filter((x) => x.st === 'out'); const dec = out.filter((x) => !x.old);
  const net = dec.reduce((a, x) => a + x.net, 0); const cost = dec.reduce((a, x) => a + x.cost, 0);
  const drop = (b, text) => { const before = list; set(list.filter((x) => x.id !== b.id)); app.toast(text, { undo: () => set(before) }); };
  const more = (b) => app.open(<ActionSheet title={b.t} items={[...(b.st === 'plan' ? [{ label: 'Send it now', icon: Send, onClick: () => app.go('broadcast-new', { seg: b.seg }, { push: true }) }, { label: 'Take it off the plan', icon: Pause, onClick: () => drop(b, 'Off the plan. It stays as a draft') }] : []), { label: 'Make a copy', icon: Copy, to: 'broadcast-new', p: { seg: b.seg } }, ...(b.st !== 'out' ? [{ label: 'Remove', icon: Trash2, tone: 'stop', onClick: () => drop(b, 'Removed') }] : [])]} />);
  return (
    <Screen head="marketing" foot={<Btn kind="go" full icon={Pencil} to="broadcast-new">Write to your customers</Btn>}>
      <div className="w21">
        <div className="stack">
          <section className="card hero-c"><span className="b6 muted">Your messages brought in, December</span><div className="hero" style={{ marginTop: 6 }}><small>Rs</small>{fmt(net)}</div>
            <p className="mt8" style={{ fontSize: 16.5 }}>83 orders from two messages. <b>One rupee brought {(net / cost).toFixed(0)} back.</b></p></section>
          <div className="sec"><h2 className="h">Sent</h2></div>
          {out.map((b) => <button type="button" key={b.id} className="card mk-s" onClick={() => app.go('broadcast', { id: b.id })}>
            <Thumb p={prod(b.p)} size={58} /><span className="grow"><b className="mk-t">{b.t}</b><span className="muted t-sm">{b.at} · {b.to}</span></span><span className="r"><span className="code" style={{ fontSize: 30 }}>{b.orders}</span><span className="t-sm muted" style={{ display: 'block' }}>orders</span></span>
            <Reach b={b} /></button>)}
        </div>
        <div className="stack mk-first">
          {list.filter((x) => x.st === 'run').map((b) => <section key={b.id} className="card p16"><div className="row between"><Tag tone="move">Going out now</Tag><button type="button" className="lk" style={{ margin: '-10px -8px' }} onClick={() => app.open(<ConfirmSheet title="Stop this message?" yes={`Stop after ${b.done}`} onYes={() => { app.close(); drop(b, `Stopped. ${b.done} people have it`); }}>{b.done} people have it already. The other {b.n - b.done} will not get it.</ConfirmSheet>)}>Stop</button></div>
            <b className="mk-t mt8">{b.t}</b><p className="muted t-sm" style={{ marginBottom: 10 }}>{b.done} of {b.n} people, done in a minute</p><Meter v={(b.done / b.n) * 100} tone="move" /></section>)}
          <Card title="Next" pad={false}>{list.filter((x) => x.st === 'plan' || x.st === 'draft').map((b) => <div key={b.id} className="mk-n"><button type="button" onClick={() => app.go(b.st === 'draft' ? 'template-edit' : 'broadcast-new', { seg: b.seg, id: TPL[b.id] }, { push: true })}><span className={cx('alr', b.st === 'draft' && 'wait')}>{b.st === 'plan' ? <CalendarClock size={21} /> : <Pencil size={20} />}</span><span className="grow"><b className="cut">{b.t}</b><small>{b.st === 'plan' ? `${b.at}, ${b.n} people` : `Draft: ${b.at.toLowerCase()}`}</small></span></button><IconBtn icon={MoreVertical} label={`More for ${b.t}`} onClick={() => more(b)} /></div>)}</Card>
          <Note>{CONTACTS.stop} people said STOP and {CONTACTS.blocked} are blocked. They never get these messages.</Note>
        </div>
      </div>
    </Screen>
  );
}
/* sent, read, ordered on one scale: light to dark is how far it came */
const Reach = ({ b }) => <span className="mk-r"><span><i style={{ width: `${(b.got / b.n) * 100}%` }} /><i style={{ width: `${(b.read / b.n) * 100}%` }} /><i style={{ width: `${Math.max(1.6, (b.orders / b.n) * 100)}%` }} /></span><span><em>{fmt(b.n)} sent</em><em>{fmt(b.read)} read</em><em>Rs {fmt(b.net)}</em></span></span>;

export function Broadcast({ id }) {
  const app = useApp();
  const b = MAIL.find((x) => x.id === id && x.st === 'out') || MAIL.find((x) => x.id === 'b1'); const m = msg(TPL[b.id]);
  const steps = [['People', b.n, 'It went to them'], ['Got it', b.got, `${b.n - b.got} did not`], ['Read it', b.read, `${Math.round((b.read / b.got) * 100)} of 100 who got it`], ['Answered', b.ans, 'In the chat or with a button'], ['Ordered', b.orders, `Rs ${fmt(b.net)} they kept`]];
  const who = [['Uzma P.', 'Is the green one also in the sale?', '2 h'], ['Rehana S.', 'Mujhe 2 shawls chahiye', '3 h'], ['Waqas H.', 'Until when is it?', '5 h']];
  return (
    <Screen title={b.t} sub={`${b.at} · ${b.to}`} foot={<Btn full icon={Copy} to="broadcast-new" p={{ seg: 'repeat' }}>Use this message again</Btn>}>
      <div className="w21">
        <div className="stack">
          <p className="t-xl b8 mk-say">{b.orders} orders came from it. It cost Rs {fmt(b.cost)} and brought Rs {fmt(b.net)}.</p>
          <section className="card mk-fun">{steps.map(([l, v, s], i) => { const T = i === 1 ? 'button' : 'div'; return (
            <T type={i === 1 ? 'button' : undefined} key={l} onClick={i === 1 ? () => app.open(<Sheet title={`Why ${b.n - b.got} did not get it`}><div className="card">{b.why.map(([t, n]) => <Row key={t} title={t} trail={<span className="code" style={{ fontSize: 26 }}>{n}</span>} wrap still />)}</div><p className="muted">You pay only for the ones that arrived. CodesApp leaves out the wrong numbers next time.</p></Sheet>) : undefined}>
              <span className="code">{fmt(v)}</span><span className="grow"><b>{l}</b><small className={i === 1 ? 'inl' : ''}>{s}</small></span><i style={{ width: `${(v / b.n) * 100}%` }} /></T>); })}</section>
          <Card title="They answered and wait" pad={false} link={<Link to="chats">All {b.ans}</Link>}>{who.map(([n, t, at]) => <Row key={n} lead={<Avatar name={n} ch="wa" />} title={n} sub={t} trail={<span className="wt wait">{at}</span>} to="chat" p={{ id: 'ayesha' }} />)}</Card>
        </div>
        <div className="stack"><WaBubble pic={prod(b.p)} body={<Text t={m.b} x={{}} />} buttons={m.k} at={b.at.split(', ')[1]} />
          <Card><div className="row between"><span>Said STOP after it</span><span className="code" style={{ fontSize: 26 }}>{b.stop}</span></div></Card></div>
      </div>
    </Screen>
  );
}

/* ---------------------------------------------------------- new broadcast */
export function BroadcastNew({ seg }) {
  const app = useApp();
  const [who, setWho] = useState(seg && SEGMENTS.some((x) => x.id === seg) ? seg : ''); const [tpl, setTpl] = useState(''); const [p, setP] = useState('throw'); const [code, setCode] = useState('SHUKRIA10'); const [when, setWhen] = useState('best');
  const [stamp, hit] = useStamp();
  const s = SEGMENTS.find((x) => x.id === who); const off = s ? Math.max(1, Math.round(s.n * 0.013)) : 0; const n = s ? s.n - (s.id === 'vip' ? 0 : off) : 0;
  const m = tpl ? msg(tpl) : null; const vals = { Product: prod(p).title, Code: code };
  const good = MSGS.filter((x) => x.st === 'ok' && (x.job === 'offer' || x.job === 'cart'));
  const at = { now: 'right now', best: 'today at 20:00', later: 'on Fri 18 Dec at 11:00' }[when]; const cost = Math.round((n * 13.2) / 100) * 100;
  const bubble = m && <WaBubble pic={m.pic && prod(m.b.includes('{Product}') ? p : m.pic)} body={<Text t={m.b} x={vals} />} buttons={m.k} />;
  const blanks = m ? [...m.b.matchAll(/\{([^}]+)\}/g)].map((x) => x[1]).filter((x, i, a) => a.indexOf(x) === i) : [];
  return <>{stamp}<Wizard title="New broadcast" finish={when === 'now' ? `Send to ${fmt(n)} people` : `Plan it for ${fmt(n)} people`} onFinish={() => hit(when === 'now' ? 'Sent' : 'Planned', () => { app.go('broadcasts', {}, { replace: true }); app.toast(`${fmt(n)} people get it ${at}`); })} steps={[
    { title: 'Who gets it?', ok: !!s, why: 'Pick a group', next: `Next: ${fmt(n)} people`, body: <><div className="mk-seg">{SEGMENTS.map((x) => <button type="button" key={x.id} role="radio" aria-checked={x.id === who} className="opt" onClick={() => setWho(x.id)}><span className="grow"><b>{x.name}</b><small>{x.why}</small></span><span className="code">{fmt(x.n)}</span></button>)}</div>
      <div className="row g8 wrap"><Btn size="sm" icon={Users} onClick={() => app.note('Your contacts, to tick')}>Pick people one by one</Btn><Btn size="sm" icon={Plus} to="segment-edit">Make a new group</Btn></div></> },
    { title: 'What do you say?', ok: !!m, why: 'Pick a message', body: <><p className="muted">Meta allows only messages it has approved. You have {good.length} for offers.</p><div className="mk-pick">{good.map((x) => <button type="button" key={x.id} aria-pressed={x.id === tpl} onClick={() => setTpl(x.id)}><span className="row between"><b>{x.t}</b><span className={cx('ck round', x.id === tpl && 'on')}><Check size={16} strokeWidth={3.4} /></span></span><WaBubble pic={x.pic && prod(x.pic)} body={<Text t={x.b} />} buttons={x.k} bare /></button>)}</div><Link to="template-edit" icon={Plus}>Write a new one</Link></> },
    { title: 'Fill the blanks', body: <div className="w2 mk-fill"><div className="stack">{blanks.includes('First name') && <Row lead={<span className="alr"><Users size={20} /></span>} title="First name" sub="From each contact. Without a name it says “there”" still wrap />}
      {blanks.includes('Product') && <Choose label="Product" value={p} options={PRODUCTS.map((x) => ({ id: x.id, label: x.title }))} onChange={setP} lead={<Thumb p={prod(p)} size={32} />} />}{blanks.includes('Code') && <Field label="Code" value={code} onChange={setCode} hint="It must exist in your shop" />}{!blanks.length && <p className="muted">This message has no blanks.</p>}</div>{bubble}</div> },
    { title: 'When?', body: <><Options value={when} onChange={setWhen} options={[{ id: 'best', label: 'Today at 20:00', sub: 'Your customers answer most between 18:00 and 21:00', trail: <Tag>Best time</Tag> }, { id: 'now', label: 'Right now', sub: `Done in about ${Math.max(1, Math.round(n / 600))} minutes` }, { id: 'later', label: 'Fri 18 Dec, 11:00', sub: 'Pick your own day and time' }]} /><Note>Nobody gets two offers from you in three days.</Note></> },
    { title: 'Look once more', body: <div className="w2 mk-fill">{bubble}<div className="stack"><p className="t-xl b8 mk-say">{fmt(n)} people get this {at}.</p><div className="card">{[['Group', s?.name], ['Left out', `${off} who said STOP or are blocked`], ['Cost at Meta', `About Rs ${fmt(cost)}`]].map(([a, v]) => <Row key={a} title={a} val={v} still />)}</div>
      <Btn full icon={TestTube2} onClick={() => app.toast('Sent to your own number')}>Send it to me first</Btn><p className="muted">Once it is out, it cannot be taken back.</p></div></div> },
  ]} /></>;
}

/* -------------------------------------------------------------- templates */
const JOBS = [{ id: 'all', label: 'All' }, { id: 'order', label: 'Orders' }, { id: 'parcel', label: 'Parcels' }, { id: 'cart', label: 'Carts' }, { id: 'offer', label: 'Offers' }, { id: 'help', label: 'Help' }];
export function Templates() {
  const app = useApp();
  const [job, setJob] = useState('all'); const [list, set] = useState(MSGS);
  const shown = list.filter((x) => job === 'all' || x.job === job);
  const menu = (m) => app.open(<ActionSheet title={m.t} sub={m.use} items={[{ label: 'Write a new one like this', icon: Copy, to: 'template-edit', p: { id: m.id } }, ...(m.job === 'offer' && m.st === 'ok' ? [{ label: 'Send it to customers', icon: Send, to: 'broadcast-new' }] : []), { label: 'Delete', icon: Trash2, tone: 'stop', onClick: () => app.open(<ConfirmSheet title={`Delete “${m.t}”?`} yes="Delete it at Meta too" onYes={() => { set(list.filter((x) => x.id !== m.id)); app.close(); app.toast('Deleted'); }}>{m.use ? 'CodesApp sends this one by itself. Those messages stop.' : 'Meta keeps the name for 30 days. You cannot use the same name again until then.'}</ConfirmSheet>) }]} />);
  return (
    <Screen head="marketing" actions={<IconBtn icon={RefreshCw} label="Ask Meta again" onClick={() => app.toast('Nothing new from Meta')} />} foot={<Btn kind="go" full icon={Plus} to="template-edit">Write a message</Btn>}>
      <Chips items={JOBS.map((j) => ({ ...j, n: j.id === 'all' ? list.length : list.filter((x) => x.job === j.id).length }))} value={job} onChange={setJob} />
      <div className="mk-tpl">{shown.map((m) => (
        <article key={m.id} className={cx(m.st !== 'ok' && m.st)}>
          <header><span className="grow"><b className="cut">{m.t}</b><small className="cut">{m.st === 'no' ? 'Meta said no' : m.st === 'wait' ? `Waits at Meta. ${m.at}` : m.use || 'You send it'}</small></span><IconBtn icon={MoreVertical} label={`More for ${m.t}`} onClick={() => menu(m)} /></header>
          <WaBubble pic={m.pic && prod(m.pic)} body={<Text t={m.b} />} buttons={m.k} bare />
          {m.st === 'no' && <div className="mk-no"><p>{m.why}</p><Btn kind="ink" size="sm" full to="template-edit" p={{ id: m.id, fix: true }}>Fix it: add “Salam” in front</Btn></div>}
        </article>))}</div>
    </Screen>
  );
}
export function TemplateEdit({ id, fix }) {
  const app = useApp(); const ref = useRef(null);
  const from = msg(id); const [t, setT] = useState(from ? (fix ? `${from.t}, again` : from.t) : ''); const [b, setB] = useState(from ? (fix && from.fix) || from.b : 'Salam {First name}, '); const [k, setK] = useState(from?.k || []); const [pic, setPic] = useState(from?.pic || null); const [job, setJob] = useState(from?.job === 'offer' || !from ? 'offer' : 'order'); const [lang, setLang] = useState('en'); const [foot, setFoot] = useState(false);
  const [stamp, hit] = useStamp();
  const put = (x) => { const el = ref.current?.querySelector('textarea'); const at = el?.selectionStart ?? b.length; setB(`${b.slice(0, at)}{${x}}${b.slice(at)}`); };
  const bad = [/^\s*\{/.test(b) && 'It starts with a blank. Put a word in front.', /\}\s*[.!?]?\s*$/.test(b) && 'It ends with a blank. Put a word after it.', /\}\s*\{/.test(b) && 'Two blanks stand next to each other.', b.length > 1024 && `It is ${b.length - 1024} letters too long.`].filter(Boolean);
  const miss = !t ? 'Give it a name' : b.trim().length < 20 ? 'Write a bit more' : bad.length ? 'Fix what is red' : '';
  const prev = <WaBubble pic={pic && prod(pic)} body={b.trim() ? <Text t={b} x={{}} /> : <span className="muted">Your message</span>} foot={foot ? 'Reply STOP to get no more offers' : undefined} buttons={k} />;
  return (
    <>{stamp}<Screen title={from ? 'Change a message' : 'Write a message'} sub="Meta reads it before you can send it" under={app.wide ? null : <div className="mk-prev">{prev}</div>} foot={<Btn kind="go" full disabled={!!miss} onClick={() => hit('Sent to Meta', () => { app.back(); app.toast('Meta answers within a day, mostly in minutes'); })}>{miss || 'Ask Meta to approve'}</Btn>}>
      <div className="w21"><div className="stack">
        <section className="card p16 stack" ref={ref}>
          <Field label="Message" area={4} value={b} onChange={setB} />
          <div><span className="t-sm b6 muted">Put in a blank</span><div className="row g8 wrap mt4">{['First name', 'Product', 'Order', 'Amount', 'Code'].map((x) => <button type="button" key={x} className="chip sm" onClick={() => put(x)}><Plus size={16} />{x}</button>)}</div></div>
          {bad.length ? <Note tone="stop">{bad.join(' ')}</Note> : <p className="t-sm muted row g6"><Check size={17} className="c-go" />{fmt(b.length)} of 1,024 letters. Nothing Meta usually refuses.</p>}
        </section>
        <section className="card p16 stack">
          <Field label="Name, only you see it" value={t} onChange={setT} placeholder="Eid offer" />
          <div><span className="lbl">What is it for?</span><Seg value={job} onChange={setJob} items={[{ id: 'offer', label: 'An offer' }, { id: 'order', label: 'An order or parcel' }]} /><p className="t-sm muted mt8">{job === 'offer' ? 'Costs about Rs 13 a person. People who said STOP do not get it.' : 'Costs about Rs 2 a person. No selling in it, or Meta counts it as an offer.'}</p></div>
          <Choose label="Language" value={lang} onChange={setLang} options={[{ id: 'en', label: 'English' }, { id: 'ro', label: 'Roman Urdu' }, { id: 'ur', label: 'Urdu' }]} />
        </section>
        <section className="card p16 stack">
          <div className="row g12">{pic ? <Thumb p={prod(pic)} size={48} /> : <span className="alr"><Image size={21} /></span>}<span className="grow"><b className="b7">Picture on top</b><span className="muted t-sm" style={{ display: 'block' }}>{pic ? 'Shawl, indigo' : 'None'}</span></span><Btn size="sm" onClick={() => setPic(pic ? null : 'shawl')}>{pic ? 'Remove' : 'Add'}</Btn></div>
          <div><span className="lbl">Buttons under it</span>{k.map((x, i) => <div key={i} className="row g8" style={{ marginBottom: 8 }}><div className="grow"><input className="inp" value={x} maxLength={25} aria-label={`Button ${i + 1}`} onInput={(e) => setK(k.map((y, j) => (j === i ? e.target.value : y)))} /></div><IconBtn icon={Trash2} label={`Remove button ${x}`} onClick={() => setK(k.filter((_, j) => j !== i))} /></div>)}{k.length < 3 && <Btn size="sm" icon={Plus} onClick={() => setK([...k, k.length ? 'No, thank you' : 'Order now'])}>Add a button</Btn>}</div>
          <div className="row between"><span className="grow"><b className="b7">How to stop offers</b><span className="muted t-sm" style={{ display: 'block' }}>A small line at the end</span></span><button type="button" role="switch" aria-checked={foot} aria-label="Show how to stop offers" className="hit" style={{ width: 66, margin: -6 }} onClick={() => setFoot(!foot)}><span className={cx('sw', foot && 'on')} /></button></div>
        </section>
      </div>
      {app.wide && <div className="stack" style={{ position: 'sticky', top: 0 }}>{prev}<Card title="How it goes on"><Checks items={[{ t: 'You send it to Meta', now: true }, { t: 'Meta reads it', s: 'Mostly minutes, at most a day' }, { t: 'You can use it', s: 'In broadcasts and by itself' }]} /></Card></div>}
      </div>
    </Screen></>
  );
}
