import { useEffect, useRef, useState } from 'react';
import { CheckCheck, Clock, MessageCircle, Mic, MicOff, Pencil, Phone, PhoneCall, PhoneIncoming, PhoneMissed, PhoneOff, PhoneOutgoing, Search, Volume2 } from 'lucide-react';
import { Avatar, Btn, Card, Chips, City, Code, Collect, Empty, IconBtn, Money, Note, Route, Row, Screen, Search as Find, Sheet, Slip, Thumb, useApp, useShop } from '../../kit/index.jsx';
import { CITY, act, chat, due, itemsText, patchOrder, prod, who } from '../../data/shop.js';
import { standing } from '../orders/board.jsx';
import { CALLS, CALLS_Y, PEOPLE_LIST } from './data.js';

const STATE = { confirm: 'waits for a yes', book: 'ready to book', dispatch: 'booked', way: 'on the way', problem: 'needs help', done: 'delivered' };

/* ------------------------------------------------------------------- log */
const icon = (c) => (c.res === 'missed' ? PhoneMissed : c.dir === 'in' ? PhoneIncoming : PhoneOutgoing);
/** One call in words. No arrows to decode. */
const words = (c) => {
  if (c.res === 'missed') return c.fixed ? `Missed. ${c.fixed.by} called back at ${c.fixed.at}` : `Missed, called ${c.n || 1} times`;
  if (c.res === 'none') return `${c.by} called, nobody picked up`;
  return c.dir === 'in' ? `Called us, ${c.by} answered` : `${c.by} called`;
};
const open = (c) => c.res === 'missed' && !c.fixed;

function CallRow({ c, o, onOpen, on }) {
  const I = icon(c);
  return (
    <button type="button" className="li lead pp-call" aria-current={on ? 'true' : undefined} onClick={onOpen}>
      <Avatar name={/\d/.test(c.name[0]) ? 'No Name' : c.name} />
      <span className="grow">
        <span className="row g8"><b className="li-t grow cut">{c.name}</b><span className="t-sm muted num">{c.at}</span></span>
        <span className={`row g6 t-sm ${c.res === 'none' ? 'c-wait' : 'muted'}`}><I size={15} strokeWidth={2.4} /><span className="cut grow">{words(c)}</span><span className="num nw">{c.len || c.fixed?.len || ''}</span></span>
        {(o || c.out) && <span className="row g8 t-sm" style={{ marginTop: 3 }}>{o && <span className="code" style={{ fontSize: 16 }}>#{o.id}</span>}<span className="cut b6">{(c.res !== 'none' && c.out) || (o && STATE[o.lane])}</span></span>}
      </span>
    </button>
  );
}
/** Everything about one call: what was said, the order, and the two ways back to the person. */
function CallBody({ c }) {
  const s = useShop();
  const o = c.o && s.orders.find((x) => x.id === c.o);
  return (
    <div className="stack">
      <div className="row g12"><Avatar name={c.name} size="l" /><div className="grow"><b className="b8 t-xl" style={{ display: 'block' }}>{c.name}</b><span className="muted">{c.city ? `${CITY[c.city]} · ` : ''}{c.at}{c.len ? ` · ${c.len}` : ''}</span></div></div>
      <div className="pp-said"><span className="t-sm muted b6">{words(c)}</span><b className="t-lg b8">{c.out || 'Nobody has called back yet'}</b>{c.note && <span>{c.note}</span>}</div>
      {o && <MiniOrder o={o} />}
    </div>
  );
}
const CallActions = ({ c }) => <><Btn grow icon={MessageCircle} to={c.chat ? 'chat' : 'chat-new'} p={c.chat ? { id: c.chat } : { n: c.name }}>Write</Btn><Btn grow kind="go" icon={Phone} to="call" p={{ name: c.name, o: c.o }}>Call</Btn></>;

/** The order as a small slip, the way it looks inside a chat. */
export function MiniOrder({ o, style }) {
  const app = useApp();
  return (
    <button type="button" className="mo pp-mo" style={style} onClick={() => app.go('order', { id: o.id })}>
      <span className="mo-b"><span className="row g12"><City c={o.city} size={34} /><span className="grow"><Code size={21}>#{o.id}</Code><span className="t-sm muted cut" style={{ display: 'block' }}>{itemsText(o)}</span></span></span><Route {...standing(o)} style={{ margin: '11px 0 2px' }} /></span>
      <span className="mo-s"><span className="grow t-sm b6">{o.mode === 'paid' ? 'Paid' : 'Rider collects'}</span><Money v={o.mode === 'paid' ? o.total : due(o)} size={24} /></span>
    </button>
  );
}
function SomeoneSheet() {
  const app = useApp();
  const [q, setQ] = useState('');
  const list = PEOPLE_LIST.filter((c) => /^0/.test(c.phone) && `${c.name} ${c.phone}`.toLowerCase().includes(q.toLowerCase())).slice(0, 9);
  return (
    <Sheet title="Call someone" full flush>
      <div style={{ padding: '0 16px 10px' }}><Find placeholder="Name or number" value={q} onChange={setQ} /></div>
      {list.map((c) => <Row key={c.id} lead={<Avatar name={c.name} />} title={c.name} sub={c.phone} trail={<Phone size={20} />} onClick={() => app.go('call', { name: c.name })} />)}
      {!list.length && <p className="muted c p16">Nobody with that name or number.</p>}
    </Sheet>
  );
}
export function Calls() {
  const app = useApp();
  const s = useShop();
  const [f, setF] = useState('all');
  const [on, setOn] = useState('k4');
  const of = (c) => c.o && s.orders.find((x) => x.id === c.o);
  const keep = (c) => ({ all: true, missed: c.res === 'missed', none: c.res === 'none', mine: c.by === app.me.who || c.fixed?.by === app.me.who })[f];
  const back = CALLS.filter(open);
  const today = CALLS.filter((c) => !open(c) && keep(c)); const yest = CALLS_Y.filter(keep);
  const show = (c) => (app.wide ? setOn(c.id) : app.open(<Sheet title="Call" foot={<CallActions c={c} />}><CallBody c={c} /></Sheet>));
  const cur = [...CALLS, ...CALLS_Y].find((c) => c.id === on);
  const list = (rows, title) => rows.length > 0 && <Card title={title} pad={false}>{rows.map((c) => <CallRow key={c.id} c={c} o={of(c)} on={app.wide && on === c.id} onOpen={() => show(c)} />)}</Card>;
  return (
    <Screen head="chats" actions={<><IconBtn icon={Search} label="Search" to="search" /><IconBtn icon={PhoneCall} label="Call someone" onClick={() => app.open(<SomeoneSheet />)} /></>}
      aside={app.wide ? <aside className="pane ctx pp-aside"><CallBody c={cur} key={on} /><div className="row g8 mt16"><CallActions c={cur} /></div></aside> : null}>
      {back.map((c) => { const o = of(c); return (
        <section className="card pp-missed" key={c.id}>
          <div className="row g12"><Avatar name={c.name} size="l" /><div className="grow"><b className="b8 t-xl cut" style={{ display: 'block' }}>{c.name}</b><span className="c-stop b7">Missed {c.ago} ago, {c.n} times</span></div></div>
          {o && <button type="button" className="pp-miss-o" onClick={() => app.go('order', { id: o.id })}><City c={o.city} size={30} /><span className="grow"><span className="row g8"><Code size={19}>#{o.id}</Code><span className="t-sm cut">{o.scan || STATE[o.lane]}</span></span><Route {...standing(o)} style={{ marginTop: 5 }} /></span></button>}
          <div className="row g8"><Btn icon={MessageCircle} to="chat-new" p={{ n: c.name }}>Write</Btn><Btn kind="go" grow icon={Phone} to="call" p={{ name: c.name, o: c.o }}>Call {c.name.split(' ')[0]} back</Btn></div>
        </section>
      ); })}
      <Chips value={f} onChange={setF} items={[{ id: 'all', label: 'All calls' }, { id: 'missed', label: 'Missed' }, { id: 'none', label: 'No answer' }, { id: 'mine', label: 'Mine' }]} />
      {list(today, 'Today')}{list(yest, 'Yesterday')}
      {!today.length && !yest.length && <Empty icon={Phone} title="No calls here">Calls you make or miss land here with their order.</Empty>}
    </Screen>
  );
}

/* ----------------------------------------------------------------- a call */
const clock = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
export function Call({ name = 'Shahid N.', o: oid = name === 'Shahid N.' ? '61701' : undefined, at: at0 = 'ring' }) {
  const app = useApp();
  const s = useShop();
  const person = s.chats.find((c) => c.name === name);
  const o = s.orders.find((x) => x.id === (oid || person?.order) || (!oid && x.name === name));
  const [at, setAt] = useState(at0);
  const [sec, setSec] = useState(at0 === 'talk' ? 48 : 0);
  const [mute, setMute] = useState(false); const [loud, setLoud] = useState(false); const [note, setNote] = useState('');
  const coming = at === 'in';
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => {
    if (app.still) return undefined;
    if (at === 'ring') { const t = setTimeout(() => alive.current && setAt('talk'), 3000); return () => clearTimeout(t); }
    if (at === 'talk') { const t = setInterval(() => setSec((x) => Math.min(x + 1, 3599)), 1000); return () => clearInterval(t); }
    return undefined;
  }, [at]);
  const first = name.split(' ')[0];
  const asks = o?.lane === 'confirm';
  const end = (kind) => {
    const back = { lane: o?.lane, say: o?.say, tone: o?.tone, tries: o?.tries, call: o?.call };
    const undo = o && kind !== 'fine' ? { undo: () => patchOrder(app.store, o.id, back) } : {};
    if (kind === 'yes') { act.confirm(app.store, o.id); app.back(); app.toast(`#${o.id} confirmed. Ready to book`, undo); }
    if (kind === 'fine') { app.back(); app.toast('Saved with the call'); }
    if (kind === 'edit') { if (o) app.go('order-edit', { id: o.id }, { replace: true }); else app.go('new-order', person ? { chat: person.id } : {}, { replace: true }); }
    if (kind === 'none') { if (o && asks) patchOrder(app.store, o.id, { say: o.tries ? 'Called 3 times, no answer' : 'Called, no answer', tone: 'wait' }); app.back(); app.toast(`Marked: ${first} did not answer`, undo); }
    if (kind === 'later') { if (o && asks) patchOrder(app.store, o.id, { say: 'Call again at 17:00', tone: 'wait' }); app.back(); app.toast('You get a reminder at 17:00', undo); }
  };
  const hang = () => setAt('done');

  if (at === 'done') {
    return (
      <Screen title={sec ? `You spoke ${clock(sec)}` : 'Call ended'} sub={`${name}${o ? ` · #${o.id}` : ''}`}>
        <div className="pp-after">
          <h2>What came out of it?</h2>
          <div className="pp-ans">
            {[asks ? ['yes', 'Confirmed', 'The order is ready to book', CheckCheck] : ['fine', 'All clear', 'Nothing else to do', CheckCheck], ['edit', 'Wants to change', o ? 'Opens the order' : 'Opens a new order', Pencil], ['none', 'No answer', 'Keeps it on your list', PhoneMissed], ['later', 'Call later', 'Reminds you at 17:00', Clock]].map(([k, t, sub, I], i) => (
              <button type="button" key={k} className={`pp-an ${i === 0 ? 'go' : ''}`} onClick={() => end(k)}><I size={26} strokeWidth={2.2} /><b>{t}</b><span>{sub}</span></button>
            ))}
          </div>
          <label className="fld"><span>Note for the team</span><textarea className="inp" rows={3} value={note} placeholder="For example: wants it after 17:00" onInput={(e) => setNote(e.target.value)} /></label>
          {o && <MiniOrder o={o} />}
        </div>
      </Screen>
    );
  }
  const talk = at === 'talk';
  return (
    <section className={`scr pp-ring ${talk ? 'talk' : ''}`}>
      <header>
        <button type="button" className="pp-who" onClick={() => !talk && !coming && setAt('talk')}>
          <Avatar name={name} size="l" />
          <span className="grow"><b>{name}</b><span className="pp-st">{talk ? <><i className="code">{clock(sec)}</i> WhatsApp call</> : coming ? <><span className="dots"><i /><i /><i /></span> Calls you on WhatsApp</> : <><span className="dots"><i /><i /><i /></span> Calling on WhatsApp</>}</span></span>
        </button>
      </header>
      <div className="pp-mid" data-scroll>
        {o ? (
          <Slip stub={<><span className="grow b6">{o.mode === 'paid' ? 'Already paid' : 'To pay at the door'}</span><Collect v={o.mode === 'paid' ? o.total : due(o)} mode={o.mode} /></>}>
            <span className="row between"><Code size={22}>#{o.id}</Code><span className={`t-sm b7 ${o.tone ? `c-${o.tone}` : 'muted'}`}>{o.say || o.scan}</span></span>
            <span className="pp-items">{o.items.map(([p, q]) => <span key={p} className="row g12"><Thumb p={prod(p)} size={42} /><span className="grow"><b className="b7">{q} × {prod(p).title}</b><span className="t-sm muted" style={{ display: 'block' }}>{prod(p).variant}</span></span><Money v={prod(p).price * q} size={21} /></span>)}</span>
            <span className="row top g12 pp-adr"><City c={o.city} size={34} /><span className="grow">{who(o).street}<br />{o.area}, {CITY[o.city]}</span></span>
          </Slip>
        ) : <Note>{first} has no order yet. {person ? `Last message: “${chat(s, person.id).last}”` : 'You can make one while you talk.'}</Note>}
        {talk && <textarea className="inp pp-note" rows={2} value={note} placeholder="Write while you talk" aria-label="Note" onInput={(e) => setNote(e.target.value)} />}
      </div>
      {coming ? (
        <div className="pp-ctl">
          <button type="button" className="pp-end" onClick={() => { app.back(); app.toast(`Declined. ${first} is under “Missed”`); }}><i><PhoneOff size={29} /></i>Decline</button>
          <button type="button" onClick={() => { if (person) app.go('chat', { id: person.id }, { replace: true }); else app.go('chat-new', { n: name }, { replace: true }); }}><i><MessageCircle size={25} /></i>Write</button>
          <button type="button" className="pp-end pp-yes" onClick={() => setAt('talk')}><i><Phone size={29} /></i>Answer</button>
        </div>
      ) : <div className="pp-ctl">
        <button type="button" aria-pressed={mute} onClick={() => setMute(!mute)}><i>{mute ? <MicOff size={25} /> : <Mic size={25} />}</i>{mute ? 'Muted' : 'Mute'}</button>
        <button type="button" className="pp-end" onClick={hang}><i><PhoneOff size={29} /></i>Hang up</button>
        <button type="button" aria-pressed={loud} onClick={() => setLoud(!loud)}><i><Volume2 size={25} /></i>Speaker</button>
      </div>}
    </section>
  );
}
