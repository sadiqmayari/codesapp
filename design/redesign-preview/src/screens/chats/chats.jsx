import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Archive, Bot, Camera, Check, CheckCheck, ChevronRight, Clock, CornerUpLeft, FileText, Filter, Image, Info, Languages, ListCollapse, MailOpen, MessageCircle, Mic, MoreVertical, NotebookPen, PackagePlus, Pause, Phone, Pin, Play, Plus, Search, SendHorizontal, ShoppingBag, Sparkles, Tag as TagI, UserRound, Wand2, X, Zap } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Channel, Chip, City, Code, Collect, Empty, HeadTabs, IconBtn, Link, Money, Note, PickSheet, Route, Row, Screen, Sheet, SwipeRow, Tag, Thumb, fmt, useApp, useHold, useShop } from '../../kit/index.jsx';
import { CITY, COURIERS, act, chat, due, itemsText, order, patchOrder, person, prod, waiting } from '../../data/shop.js';
import { standing } from '../orders/board.jsx';
import { CustomerBody } from './customer.jsx';
import { BlockSheet, FailSheet, LabelSheet, MsgSheet, OrderPick, PINS, PhotoSheet, PinsFull, QuickSheet, Recorder, ShortSheet, TeamPins, WhySheet, WordsSheet } from './tools.jsx';
import './tools.css';

const CHN = { wa: 'WhatsApp', ig: 'Instagram', fb: 'Messenger' };
const STATE = { confirm: 'waits for a yes', book: 'ready to book', dispatch: 'booked', way: 'on the way', problem: 'needs help', done: 'delivered' };
export const ago = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim());

/* ------------------------------------------------------------------- list */
/** How long the customer has waited. Nothing when it is not their turn. */
const Wait = ({ m }) => (m ? <span className={`wt ${m >= 60 ? 'stop' : m >= 15 ? 'wait' : ''}`}>{ago(m)}</span> : null);

function ChatRow({ c, on, open, menu }) {
  const s = useShop();
  const o = c.order && s.orders.find((x) => x.id === c.order);
  const hold = useHold(menu);
  return (
    <button type="button" className={`li cr ${c.unread ? 'un' : ''}`} aria-current={on ? 'true' : undefined} onClick={open} {...hold}>
      <Avatar name={c.name} ch={c.ch} />
      <span className="grow">
        <span className="row g8"><b className="cut grow cr-n">{c.name}</b>{c.pin && <Pin size={14} className="muted" />}{c.wait ? <Wait m={c.wait} /> : <span className="t-sm muted">{c.at}</span>}</span>
        <span className="row g8"><span className="grow cut cr-l">{c.by === 'AI' && <Tag ai>AI</Tag>}{c.typed ? <><b className="c-wait">Draft: </b>{c.typed}</> : c.msgs.at(-1)?.fail ? <><b className="c-stop">Not sent: </b>{c.msgs.at(-1).t}</> : c.last}</span>{c.unread ? <span className="n">{c.unread}</span> : null}</span>
        {o && <span className="row g8 cr-o"><span className={`dot ${o.lane === 'done' ? 'go' : standing(o).tone}`} /><span className="cut"><span className="code" style={{ fontSize: 16 }}>#{o.id}</span> {STATE[o.lane]}</span></span>}
      </span>
    </button>
  );
}
export function ChatList({ on, open }) {
  const app = useApp();
  const s = useShop();
  const [f, setF] = useState('wait');
  const [ch, setCh] = useState(null); const [who, setWho] = useState(null); const [lab, setLab] = useState(null);
  const all = s.chats.filter((c) => !c.closed && !c.later);
  const pick = { wait: all.filter((c) => c.unread || c.id === on), mine: all.filter((c) => c.by === app.me.who || c.by === 'Sana'), all, later: s.chats.filter((c) => c.later), closed: s.chats.filter((c) => c.closed || c.win === 0) }[f].filter((c) => (!ch || c.ch === ch) && (!who || (who === 'Nobody yet' ? !c.by : c.by === who)) && (!lab || c.labels?.includes(lab)));
  const pins = s.chats.filter((c) => c.pin); const nf = [ch, who, lab].filter(Boolean).length;
  const list = [...pick].sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || (f === 'wait' ? b.wait - a.wait : 0));
  const patch = (id, x) => app.store.set((v) => ({ chats: v.chats.map((c) => (c.id === id ? { ...c, ...x } : c)) }));
  const done = (c) => { patch(c.id, { closed: true, unread: 0, wait: 0 }); app.toast(`${c.name} closed`, { undo: () => patch(c.id, { closed: false, unread: c.unread, wait: c.wait }) }); };
  const flip = (c) => patch(c.id, c.unread ? { unread: 0 } : { unread: 1 });
  const pin = (c) => { if (c.pin || pins.length < PINS) { patch(c.id, { pin: !c.pin }); app.toast(c.pin ? `${c.name} is no longer pinned` : `${c.name} stays on top, pin ${pins.length + 1} of ${PINS}`, { undo: () => patch(c.id, { pin: c.pin }) }); } else setTimeout(() => app.open(<PinsFull c={c} pinned={pins} swap={(id) => { patch(id, { pin: false }); patch(c.id, { pin: true }); app.toast(`${c.name} stays on top`); }} />), 0); };
  const menu = (c) => app.open(<ActionSheet title={c.name} items={[
    { label: c.unread ? 'Mark as read' : 'Mark as unread', icon: MailOpen, onClick: () => flip(c) }, { label: c.pin ? 'Unpin' : 'Pin to the top', icon: Pin, onClick: () => pin(c) },
    { label: 'Close chat', icon: Check, onClick: () => done(c) }, { label: 'Give to someone', icon: UserRound, onClick: () => setTimeout(() => app.open(<AssignSheet c={c} />), 0) }, { label: c.later ? 'Not for later any more' : 'Keep for later', sub: c.later ? undefined : 'It comes back when they write', icon: Clock, onClick: () => { patch(c.id, { later: !c.later }); app.toast(c.later ? 'Back in the list' : 'Under “Later” until they write', { undo: () => patch(c.id, { later: c.later }) }); } }, { label: 'Labels', icon: TagI, onClick: () => setTimeout(() => app.open(<LabelSheet c={c} />), 0) },
  ]} />);
  return (
    <>
      <div className="side cr-f">
        {[['wait', 'Waiting', waiting(s)], ['mine', 'Mine'], ['all', 'All'], ['later', 'Later'], ['closed', 'Closed']].map(([k, l, n]) => <Chip key={k} on={f === k} n={n} onClick={() => setF(k)}>{l}</Chip>)}
        <Chip icon={nf ? undefined : Filter} on={nf > 0} onClick={() => app.open(<FilterSheet now={{ ch, who, lab }} set={(x) => { setCh(x.ch); setWho(x.who); setLab(x.lab); }} />)}>{nf > 1 ? `${nf} filters` : ch ? <><Channel k={ch} size={18} />{CHN[ch]}</> : who || lab || 'Filter'}</Chip>
        {app.role === 'owner' && <Chip icon={Pin} onClick={() => app.open(<TeamPins />)}>Team pins</Chip>}
      </div>
      {pins.length > 0 && list.some((c) => c.pin) && <div className="ct-pin"><Pin size={14} /> Pinned, {pins.length} of {PINS}</div>}
      <div className="crs">
        {list.map((c) => <SwipeRow key={c.id} actions={[{ label: c.unread ? 'Read' : 'Unread', icon: MailOpen, onClick: () => flip(c) }, { label: c.pin ? 'Unpin' : 'Pin', icon: Pin, tone: 'ink', onClick: () => pin(c) }, { label: 'Close', icon: Check, tone: 'go', onClick: () => done(c) }]}><ChatRow c={c} on={c.id === on} open={() => open(c.id)} menu={() => menu(c)} /></SwipeRow>)}
        {!list.length && (nf ? <Empty icon={Filter} title="No chat fits" action={<Btn onClick={() => { setCh(null); setWho(null); setLab(null); }}>Show all again</Btn>}>Take a filter off to see more.</Empty> : <Empty icon={CheckCheck} title={f === 'later' ? 'Nothing kept for later' : 'Nobody is waiting'}>{f === 'later' ? 'Hold a chat and choose “Keep for later”.' : 'New messages land here first.'}</Empty>)}
        {f === 'wait' && list.length > 0 && <p className="t-sm muted c" style={{ padding: '16px 24px 24px' }}>{Math.max(0, waiting(s) - list.length)} more are with other agents.{!app.wide && <><br />Hold a chat to pin, close or hand it over.</>}</p>}
      </div>
    </>
  );
}
function FilterSheet({ now, set }) {
  const app = useApp();
  const [ch, setCh] = useState(now.ch); const [who, setWho] = useState(now.who); const [lab, setLab] = useState(now.lab);
  return (
    <Sheet title="Filter chats" foot={<>{(now.ch || now.who || now.lab) && <Btn onClick={() => { app.close(); set({}); }}>Clear</Btn>}<Btn kind="ink" grow onClick={() => { app.close(); set({ ch, who, lab }); }}>Show chats</Btn></>}>
      <div><span className="lbl">Channel</span><div className="row wrap g8">{['wa', 'ig', 'fb'].map((k) => <Chip key={k} on={ch === k} onClick={() => setCh(ch === k ? null : k)}><Channel k={k} size={18} />{CHN[k]}</Chip>)}</div></div>
      <div><span className="lbl">With</span><div className="row wrap g8">{['Sana', 'Nida', 'Hamza', 'Rabia', 'Nobody yet'].map((k) => <Chip key={k} on={who === k} onClick={() => setWho(who === k ? null : k)}>{k}</Chip>)}</div></div>
      <div><span className="lbl">Label</span><div className="row wrap g8">{['From an ad', 'Wholesale', 'Wedding'].map((k) => <Chip key={k} on={lab === k} onClick={() => setLab(lab === k ? null : k)}>{k}</Chip>)}</div></div>
    </Sheet>
  );
}
export function AssignSheet({ c }) {
  const app = useApp();
  return (
    <Sheet title="Give this chat to" flush>
      {['sana', 'nida', 'hamza'].map((id) => { const p = person(id); return <button type="button" key={id} className="li li-sep lead" aria-selected={c.by === p.name.split(' ')[0]} onClick={() => { app.store.set((v) => ({ chats: v.chats.map((x) => (x.id === c.id ? { ...x, by: p.name.split(' ')[0] } : x)) })); app.close(); app.toast(`${c.name} is with ${p.name.split(' ')[0]} now`); }}><Avatar name={p.name} /><span className="grow"><span className="li-t">{p.name}</span><span className="li-s" style={{ display: 'block' }}>{{ sana: 12, nida: 9, hamza: 15 }[id]} open chats</span></span></button>; })}
    </Sheet>
  );
}

export function Chats({ id }) {
  const app = useApp();
  const s = useShop();
  const [on, setOn] = useState(id || 'ayesha');
  const [info, setInfo] = useState(true);
  if (!app.wide) {
    return (
      <Screen head="chats" flush paper actions={<><IconBtn icon={Search} label="Search" to="search" /><IconBtn icon={Plus} label="New chat" to="chat-new" /></>}>
        <ChatList open={(x) => app.go('chat', { id: x })} />
      </Screen>
    );
  }
  return (
    <section className="scr"><div className="panes">
      <div className="pane list"><header className="hd"><h1>Chats</h1><IconBtn icon={Search} label="Search" to="search" /><IconBtn icon={Plus} label="New chat" to="chat-new" /></header><div className="pane-b"><ChatList on={on} open={setOn} /></div></div>
      <div className="pane"><Thread key={on} id={on} info={() => setInfo(!info)} /></div>
      {info && app.w > 1340 && <div className="pane ctx" style={{ overflow: 'auto', background: 'var(--paper)' }}><CustomerBody c={chat(s, on)} pane /></div>}
    </div></section>
  );
}

/* ----------------------------------------------------------------- thread */
const Ticks = ({ t }) => (!t ? null : t === 'sent' ? <Check size={15} strokeWidth={2.6} /> : <CheckCheck size={16} strokeWidth={2.6} className={t === 'read' ? 'c-move' : ''} />);
function Voice({ m }) {
  const [on, set] = useState(false);
  const bars = [5, 9, 14, 8, 17, 21, 12, 7, 15, 22, 18, 10, 6, 13, 19, 14, 8, 16, 11, 5, 9, 17, 12, 7, 4];
  return (
    <span className="vo"><button type="button" className="vo-p" aria-label={on ? 'Pause' : 'Play voice note'} onClick={() => set(!on)}>{on ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}</button>
      <span className={`vo-w ${on ? 'go' : ''}`}>{bars.map((b, i) => <i key={i} style={{ height: b }} />)}</span><span className="t-sm muted num">0:{m.s}</span>
      {m.text && <span className="vo-t">“{m.text}”</span>}</span>
  );
}
function Msg({ m, c, again, i, onReply, q }) {
  const app = useApp();
  const s = useShop();
  const hold = useHold(() => app.open(m.fail ? <FailSheet m={m} i={i} c={c} /> : <MsgSheet m={m} i={i} c={c} onReply={onReply} />));
  const hit = q && (m.t || m.text || '').toLowerCase().includes(q);
  if (m.by === 'sys') return <div className="msys"><CheckCheck size={15} /> {m.t} <span className="muted">{m.at}</span></div>;
  if (m.k === 'note') return <div className="mnote"><NotebookPen size={16} /><span><b>{m.who}</b> {m.t}<small>Only your team sees this · {m.at}</small></span></div>;
  const mine = m.by !== 'c';
  const meta = <span className="mm">{m.at}{mine && !m.fail && <Ticks t={m.tick} />}</span>;
  if (m.k === 'order') {
    const o = order(s, m.o);
    return (
      <div className={`mw me ${m.pop ? 'pop' : ''}`}><button type="button" className="mo" onClick={() => app.go('order', { id: o.id })}>
        <span className="mo-b"><span className="row g12"><City c={o.city} size={34} /><span className="grow"><Code size={21}>#{o.id}</Code><span className="t-sm muted cut" style={{ display: 'block' }}>{itemsText(o)}</span></span></span><Route {...standing(o)} style={{ margin: '11px 0 2px' }} /></span>
        <span className="mo-s"><span className="grow t-sm b6">{o.mode === 'paid' ? 'Paid' : 'Pay the rider'}</span><Money v={o.mode === 'paid' ? o.total : due(o)} size={24} /></span>
      </button><span className="mm out">{m.who && `${m.who} · `}{m.at}<Ticks t={m.tick || 'read'} /></span></div>
    );
  }
  return (
    <div className={`mw ${mine ? 'me' : ''} ${again ? 'again' : ''} ${m.pop ? 'pop' : ''} ${q ? (hit ? 'fnd' : 'dim') : ''}`} {...hold}>
      {mine && !again && <span className="mwho">{m.by === 'ai' ? 'AI agent' : m.k === 'tpl' ? 'Sent on its own' : m.who}</span>}
      <div className={`mb ${m.by === 'ai' ? 'ai' : ''} ${m.k || ''}`}>
        {m.q && <span className="mq">{m.q}</span>}
        {m.k === 'img' && <Thumb p={prod(m.p)} size={210} />}
        {m.k === 'voice' ? <Voice m={m} /> : m.t ? <span className={m.ur ? 'ur' : ''}>{m.k === 'file' && <FileText size={18} style={{ display: 'inline', verticalAlign: -3, marginRight: 7 }} />}{m.k === 'btn' && <CornerUpLeft size={16} className="muted" style={{ display: 'inline', verticalAlign: -2, marginRight: 6 }} />}{m.t}</span> : null}
        {m.tr && <span className="ct-tr">{m.tr}</span>}
        {meta}
      </div>
      {m.fail && <button type="button" className="ct-no" onClick={() => app.open(<FailSheet m={m} i={i} c={c} />)}><X size={17} strokeWidth={3} /> Not sent. Try again</button>}
      {m.re && <span className="ct-re">{m.re}</span>}
    </div>
  );
}
/** The order this chat is about, with its next step, always in sight. */
function OrderStrip({ c }) {
  const app = useApp();
  const s = useShop();
  const o = c.order && s.orders.find((x) => x.id === c.order);
  if (!o) return null;
  const book = () => { const t = act.book(app.store, o.id); app.toast(`Booked with ${COURIERS[o.courier].name} · ${t}`, { undo: () => act.move(app.store, o.id, 'book', { track: undefined, say: o.say }) }); };
  const go = { confirm: ['Confirm', () => { act.confirm(app.store, o.id); app.toast(`#${o.id} confirmed`); }, 'go'], book: ['Book', book, 'go'], way: ['Send tracking', () => { act.send(app.store, c.id, { t: `Your parcel #${o.id} is with ${COURIERS[o.courier].name}. ${o.scan}. Track it: track.codentra.pk` }); }, 'line'], problem: o.kind === 'advice' ? ['Try again', () => { act.move(app.store, o.id, 'way', { scan: 'New try asked for', tone: undefined, kind: undefined }); app.toast(`${COURIERS[o.courier].name} will try again`); }, 'go'] : null }[o.lane];
  return (
    <div className="ostrip">
      <button type="button" className="grow row g12" onClick={() => app.go('order', { id: o.id })} aria-label={`Open order ${o.id}`}>
        <City c={o.city} size={30} /><span className="grow"><span className="row g8"><Code size={19}>#{o.id}</Code><span className="t-sm cut">{o.lane === 'problem' ? <b className="c-stop">{o.say}</b> : STATE[o.lane]}</span></span><Route {...standing(o)} style={{ marginTop: 4, maxWidth: 220 }} /></span>
      </button>
      {go ? <Btn size="sm" kind={go[2]} onClick={go[1]}>{go[0]}</Btn> : <ChevronRight size={20} className="muted" />}
    </div>
  );
}
/* What was said before the day ended, for the two chats that are closed. */
const BEFORE = {
  talha: [{ by: 'c', t: 'Kurta mil gaya, fitting bohat achi hai', at: '08:52' }, { by: 't', who: 'Nida', t: 'So good to hear, Talha! This one came in new for winter.', at: '09:06', tick: 'read' }, { by: 't', who: 'Nida', k: 'img', p: 'throw', t: 'Khaddar throw, Rs 3,850', at: '09:06', tick: 'read' }],
  komal: [{ by: 'c', t: 'Pyjama 6 saal ke liye konsa size?', at: '11:02' }, { by: 't', who: 'Rabia', t: 'Size 6 to 7. I send you the chart.', at: '11:19', tick: 'read' }],
};
const END = { talha: ['Nida', 'today 09:14', 'He said “next month”', 'throw', 'Tue 5 January'], komal: ['Rabia', 'today 11:02', 'She asked for a size, then was quiet', 'pyjama', 'Friday'] };
/** The day is over: who answered, what they liked, and a day to write again. */
function EndSlip({ c }) {
  const app = useApp(); const [set, setSet] = useState(false); const [by, when, said, p, day] = END[c.id]; const x = prod(p);
  return (
    <div className="ct-end"><div className="ct-end-b"><span className="ct-shut" aria-hidden="true">Closed</span><span className="t-sm muted">The free day ended {when}</span><b>{said}</b>
      <span className="row g12 mt8"><Thumb p={x} size={44} /><span className="grow t-sm">Liked the {x.title.toLowerCase()}<br /><span className="muted">{by} answered every message</span></span></span></div>
      <div className="ct-end-s"><span className="grow b6">{set ? `You hear from us on ${day}` : `Write again on ${day}?`}</span><Btn size="sm" onClick={() => { setSet(!set); if (!set) app.toast(`We remind you on ${day}`, { undo: () => setSet(false) }); }}>{set ? 'Not any more' : 'Remind me'}</Btn></div></div>
  );
}
export function Thread({ id, info, tray: tray0 }) {
  const app = useApp();
  const s = useShop();
  const c = chat(s, id);
  const [v, setV] = useState(c.typed || ''); const vr = useRef(v); vr.current = v;
  const [ai, setAi] = useState(true);
  const [note, setNote] = useState(false);
  const [typing, setTyping] = useState(false);
  const [rec, setRec] = useState(false); const [quote, setQuote] = useState(null); const [find, setFind] = useState(null);
  const hits = find ? c.msgs.filter((m) => (m.t || m.text || '').toLowerCase().includes(find.toLowerCase())).length : 0;
  const later = (x) => setTimeout(() => app.open(x), 0);
  const box = useRef(null); const ta = useRef(null); const t = useRef([]);
  useLayoutEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [c.msgs.length, typing, id, rec, quote, c.msgs.filter((m) => m.tr || m.re).length]);
  useEffect(() => () => t.current.forEach(clearTimeout), []);
  /* What you typed waits here until you come back. */
  useEffect(() => { if (c.typed && !app.still) app.store.set((x) => ({ chats: x.chats.map((y) => (y.id === id ? { ...y, typed: '' } : y)) })); return () => { const left = vr.current.trim(); if (!app.still) app.store.set((x) => ({ chats: x.chats.map((y) => (y.id === id ? { ...y, typed: left } : y)) })); }; }, []);
  const closed = !c.win;
  const send = (text, shut) => {
    if (!text.trim()) return;
    act.send(app.store, c.id, note ? { k: 'note', who: 'You', t: text } : { t: text, pop: true, q: quote ? quote.t || quote.text || 'Picture' : undefined });
    setV(''); setNote(false); setQuote(null); setAi(false);
    if (shut) { app.store.set((x) => ({ chats: x.chats.map((y) => (y.id === c.id ? { ...y, closed: true } : y)) })); app.back(); app.toast(`Sent, ${c.name} closed`, { undo: () => {} }); return; }
    if (!note && !app.still && c.id === 'ayesha') {
      t.current.push(setTimeout(() => setTyping(true), 900), setTimeout(() => { setTyping(false); app.store.set((x) => ({ chats: x.chats.map((y) => (y.id === c.id ? { ...y, msgs: [...y.msgs, { by: 'c', t: 'Perfect, shukriya! 🌸', at: 'now', pop: true }] } : y)) })); }, 2600));
    }
  };
  const hold = useHold(() => app.open(<ActionSheet title="Send" items={[{ label: 'Send and close the chat', icon: Archive, onClick: () => send(v, true) }, { label: 'Save as a quick reply', icon: Zap, onClick: () => app.toast('Saved as a quick reply') }]} />));
  const add = c.add && c.order && s.orders.find((x) => x.id === c.order && x.lane === 'book' && !x.items.some((y) => y[0] === c.add[0] && y[1] > 1)) ? c.add : null;
  const menu = () => app.open(<ActionSheet title={c.name} items={[
    { label: 'Close chat', icon: Check, onClick: () => { app.store.set((x) => ({ chats: x.chats.map((y) => (y.id === c.id ? { ...y, closed: true, unread: 0, wait: 0 } : y)) })); if (!app.wide) app.back(); app.toast(`${c.name} closed`, { undo: () => {} }); } },
    { label: 'Give to someone', sub: c.by ? `With ${c.by} now` : 'Nobody has it yet', icon: UserRound, onClick: () => setTimeout(() => app.open(<AssignSheet c={c} />), 0) },
    { label: 'AI answers this chat', sub: 'Off. You answer.', icon: Bot, onClick: () => app.toast('The AI agent answers this chat now', { undo: () => {} }) },
    { label: 'Labels', sub: c.labels?.join(', '), icon: TagI, onClick: () => later(<LabelSheet c={c} />) }, { label: 'Pin to the top', icon: Pin, onClick: () => app.toast('Pinned') }, { label: 'Open a ticket', icon: FileText, to: 'ticket-new', p: { o: c.order } }, { label: 'Search in this chat', icon: Search, onClick: () => setFind('') }, { label: 'What did the AI do here?', icon: Bot, onClick: () => later(<WhySheet c={c} />) }, { label: 'Block', icon: X, tone: 'stop', onClick: () => later(<BlockSheet c={c} />) },
  ]} />);
  return (
    <>
      <header className="hd sub thd">
        {!app.wide && <button type="button" className="ib" aria-label="Back" onClick={app.back}><svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg></button>}
        <button type="button" className="row g12 grow" style={{ minHeight: 48, paddingLeft: app.wide ? 12 : 0 }} onClick={info || (() => app.go('customer', { id: c.id }))}>
          <Avatar name={c.name} ch={c.ch} /><span className="hd-t"><b>{c.name}</b><span>{closed ? 'Closed for free messages' : `${CHN[c.ch]} open for ${c.win} h`}{c.by ? ` · ${c.by}` : ''}</span></span>
        </button>
        <IconBtn icon={Phone} label="Call" to="call" p={{ name: c.name }} />{app.wide && <IconBtn icon={Info} label="Customer" onClick={info} />}<IconBtn icon={MoreVertical} label="More" onClick={menu} />
      </header>
      {c.also && <div className="ct-also"><UserRound size={17} />{app.role === 'owner' ? `${c.also} is in this chat too` : 'Another agent is in this chat too'}</div>}
      {find != null && <div className="ct-find"><Search size={20} className="muted" /><input autoFocus={!app.still} value={find} aria-label="Search in this chat" placeholder="Word or price" onInput={(e) => setFind(e.target.value)} /><small>{find ? (hits ? `${hits} found` : 'Nothing') : ''}</small><IconBtn icon={X} label="Close the search" onClick={() => setFind(null)} /></div>}
      <OrderStrip c={c} />
      <div className="msgs" ref={box}>
        <div className="mday">{closed ? 'Yesterday' : 'Today'}</div>
        {closed && !find && (BEFORE[c.id] || []).map((m, i) => <Msg key={`b${i}`} i={-1} m={m} c={c} onReply={() => {}} again={i > 0 && BEFORE[c.id][i - 1].by === m.by} />)}
        {c.labels?.length > 0 && <div className="ct-lb">{c.labels.map((x) => <Tag key={x}>{x}</Tag>)}</div>}
        {c.msgs.map((m, i) => <Msg key={i} i={i} m={m} c={c} q={find ? find.toLowerCase() : ''} onReply={(x) => { setQuote(x); ta.current?.focus(); }} again={i > 0 && c.msgs[i - 1].by === m.by && c.msgs[i - 1].who === m.who && m.by !== 'sys' && c.msgs[i - 1].k !== 'order'} />)}
        {closed && END[c.id] && <EndSlip c={c} />}
        {typing && <div className="mw"><div className="mb"><span className="dots"><i /><i /><i /></span></div></div>}
        {add && <button type="button" className="mdo" onClick={() => { const o = order(s, c.order); const items = o.items.some((x) => x[0] === add[0]) ? o.items.map((x) => (x[0] === add[0] ? [x[0], x[1] + add[1]] : x)) : [...o.items, add]; const sub = items.reduce((a, [p, q]) => a + prod(p).price * q, 0); const ship = sub >= 6000 ? 0 : 250; patchOrder(app.store, o.id, { items, sub, ship, total: sub + ship }); app.toast(`Mug added. Courier collects Rs ${fmt(sub + ship)}`, { undo: () => patchOrder(app.store, o.id, { items: o.items, sub: o.sub, ship: o.ship, total: o.total }) }); }}><Thumb p={prod(add[0])} size={40} /><span className="grow"><b className="b7">Add 1 more mug to #{c.order}</b><span className="t-sm muted" style={{ display: 'block' }}>Asked for at 12:38 · {prod(add[0]).on - prod(add[0]).held} in stock</span></span><Plus size={22} /></button>}
        {c.draft && !c.order && <button type="button" className="mdo" onClick={() => app.go('new-order', { chat: c.id })}><Thumb p={prod(c.draft.items[0][0])} size={40} /><span className="grow"><b className="b7">Create the order from this chat</b><span className="t-sm muted" style={{ display: 'block' }}>1 × {prod(c.draft.items[0][0]).title} to {CITY[c.draft.city]}</span></span><ChevronRight size={22} /></button>}
      </div>
      {closed && !c.blocked && c.ch !== 'wa' ? <div className="ft"><p className="t-sm" style={{ padding: '0 4px 9px', fontSize: 15 }}><b>{CHN[c.ch]} lets you answer for 24 hours.</b> You can write here again when {c.name.split(' ')[0]} writes.</p><Btn kind="ink" full icon={MessageCircle} onClick={() => app.go('chat-new', { n: c.name })}>Write on WhatsApp</Btn></div> : c.blocked ? <div className="ft"><p className="t-sm" style={{ padding: '0 4px 9px', fontSize: 15 }}><b>{c.name} is blocked.</b> Nothing arrives and nothing goes out.</p><Btn full onClick={() => app.store.set((x) => ({ chats: x.chats.map((y) => (y.id === c.id ? { ...y, blocked: false } : y)) }))}>Unblock</Btn></div> : closed ? (
        <div className="ft"><p className="t-sm" style={{ padding: '0 4px 9px', fontSize: 15 }}><b>The free 24 hours are over.</b> A template opens the chat again. WhatsApp charges for it.</p><Btn kind="ink" full icon={FileText} onClick={() => app.open(<TemplateSheet c={c} />)}>Send a template</Btn></div>
      ) : (
        <div className="cmp">
          {ai && c.ai && !note && !rec && !quote && (
            <div className="sug"><div className="row g8"><Tag ai>AI</Tag><span className="t-sm muted grow">Suggested answer</span><button type="button" className="hit" aria-label="Hide" onClick={() => setAi(false)}><X size={18} className="muted" /></button></div>
              <p>{c.ai}</p><div className="row g8"><Btn size="sm" onClick={() => { setV(c.ai); setAi(false); ta.current?.focus(); }}>Change it</Btn><Btn size="sm" kind="ink" grow icon={SendHorizontal} onClick={() => send(c.ai)}>Send this</Btn></div></div>
          )}
          {note && <div className="row g8 t-sm b6" style={{ padding: '8px 14px 0' }}><NotebookPen size={16} /> Note for your team. {c.name} never sees it.<button type="button" className="lk end" onClick={() => setNote(false)}>Cancel</button></div>}
          {quote && <div className="ct-q"><span className="cut"><b>{quote.by === 'c' ? c.name : quote.who || 'AI agent'}</b>{quote.t || quote.text || 'Picture'}</span><IconBtn icon={X} label="Do not reply to this" onClick={() => setQuote(null)} /></div>}
          {rec ? <Recorder stop={() => setRec(false)} send={(n) => { setRec(false); act.send(app.store, c.id, { k: 'voice', s: String(n).padStart(2, '0'), pop: true }); }} /> : <div className={`cmp-r ${note ? 'note' : ''}`}>
            <IconBtn icon={Plus} label="Add" size={26} onClick={() => app.open(<Tray c={c} onNote={(x) => { setNote(true); if (x) setV(x); }} onText={setV} text={v} />)} />
            <textarea ref={ta} rows={1} value={v} placeholder={note ? 'Write a note' : 'Message'} aria-label="Message" onInput={(e) => { setV(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(132, e.target.scrollHeight)}px`; }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && app.wide) { e.preventDefault(); send(v); } }} />
            {v.trim() ? <button type="button" className="snd" aria-label="Send" {...hold} onClick={() => send(v)}><SendHorizontal size={22} /></button> : <IconBtn icon={Mic} label="Record a voice note" onClick={() => setRec(true)} />}
          </div>}
        </div>
      )}
    </>
  );
}
const REPLIES = [['/price', 'Delivery is Rs 250 anywhere in Pakistan, free above Rs 6,000.'], ['/time', 'Lahore 1 to 2 days, other cities 2 to 4 days.'], ['/return', 'You can exchange within 7 days. Please keep the tag on.'], ['/size', 'Small fits chest 36, medium 38 to 40, large 42.']];
function Replies({ use }) { const app = useApp(); const s = useShop(); return <QuickSheet list={s.quick || REPLIES} set={(quick) => app.store.set({ quick })} use={use} />; }
function Tray({ c, onNote, onText, text }) {
  const app = useApp();
  const x = (icon, label, fn) => ({ icon, label, fn });
  const list = [
    x(ShoppingBag, 'New order', () => app.go('new-order', { chat: c.id })), x(PackagePlus, 'Send an order', () => app.open(<OrderPick c={c} />)), x(Image, 'Photo or file', () => app.open(<PhotoSheet c={c} />)), x(Camera, 'Product picture', () => app.open(<PickSheet title="Send a product" options={['Block-print shawl', 'Brass table lamp', 'Stoneware mug']} onPick={(v) => { app.close(); act.send(app.store, c.id, { k: 'img', p: { 'Block-print shawl': 'shawl', 'Brass table lamp': 'lamp', 'Stoneware mug': 'mug' }[v], t: v, pop: true }); }} />)),
    x(ListCollapse, 'In three lines', () => app.open(<ShortSheet c={c} note={onNote} />)), x(Zap, 'Quick reply', () => app.open(<Replies use={onText} />)), x(FileText, 'Template', () => app.open(<TemplateSheet c={c} />)), x(NotebookPen, 'Team note', () => { app.close(); onNote(); }), x(Wand2, 'Fix my text', () => app.open(<WordsSheet text={text} use={onText} />)), x(Languages, 'Translate', () => app.open(<WordsSheet kind="tr" text={text} use={onText} />)),
  ];
  return <Sheet title="Add to the chat"><div className="grid3">{list.map((i) => <button type="button" key={i.label} className="tr" onClick={() => { app.close(); setTimeout(i.fn, 0); }}><i.icon size={25} /><span>{i.label}</span></button>)}</div></Sheet>;
}
function TemplateSheet({ c }) {
  const app = useApp();
  const [k, set] = useState('back');
  const T = { back: ['Back in stock', `Hi ${c.name.split(' ')[0]}, the rust throw you liked is back in stock. Reply YES and we keep one for you.`, 'Marketing · about Rs 14'], order: ['Order question', `Hi ${c.name.split(' ')[0]}, we have a question about your order. Can you reply here?`, 'Service · about Rs 4'], ship: ['Parcel on the way', 'Your parcel is on the way. Track it with the button below.', 'Service · about Rs 4'] };
  return (
    <Sheet title="Send a template" sub={`To ${c.name}`} foot={<Btn kind="go" full icon={SendHorizontal} onClick={() => { app.close(); act.send(app.store, c.id, { k: 'tpl', t: T[k][1], pop: true }); app.toast('Template sent. The chat opens when they reply'); }}>Send “{T[k][0]}”</Btn>}>
      <div className="row wrap g8">{Object.entries(T).map(([i, t]) => <Chip key={i} on={k === i} onClick={() => set(i)}>{t[0]}</Chip>)}</div>
      <div className="wabg"><div className="mw"><div className="mb"><span>{T[k][1]}</span><span className="mm">12:40</span></div></div></div>
      <p className="t-sm muted">{T[k][2]}</p>
    </Sheet>
  );
}
export function ChatPage({ id = 'ayesha' }) {
  const app = useApp();
  if (app.wide) return <Chats id={id} />;
  return <section className={`scr ${app.still ? '' : app.anim}`}><Thread id={id} /></section>;
}
