import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Archive, Bot, Camera, Check, CheckCheck, ChevronRight, Clock, CornerUpLeft, FileText, Filter, Image, Info, Languages, MailOpen, MessageCircle, Mic, MoreVertical, NotebookPen, PackagePlus, Pause, Phone, Pin, Play, Plus, Search, SendHorizontal, ShoppingBag, Sparkles, Tag as TagI, UserRound, Wand2, X, Zap } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Channel, Chip, City, Code, Collect, Empty, HeadTabs, IconBtn, Link, Money, Note, PickSheet, Route, Row, Screen, Sheet, SwipeRow, Tag, Thumb, fmt, useApp, useHold, useShop } from '../../kit/index.jsx';
import { CITY, COURIERS, act, chat, due, itemsText, order, patchOrder, person, prod, waiting } from '../../data/shop.js';
import { standing } from '../orders/board.jsx';
import { CustomerBody } from './customer.jsx';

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
        <span className="row g8"><span className="grow cut cr-l">{c.by === 'AI' && <Tag ai>AI</Tag>}{c.last}</span>{c.unread ? <span className="n">{c.unread}</span> : null}</span>
        {o && <span className="row g8 cr-o"><span className={`dot ${o.lane === 'done' ? 'go' : standing(o).tone}`} /><span className="cut"><span className="code" style={{ fontSize: 16 }}>#{o.id}</span> {STATE[o.lane]}</span></span>}
      </span>
    </button>
  );
}
export function ChatList({ on, open }) {
  const app = useApp();
  const s = useShop();
  const [f, setF] = useState('wait');
  const [ch, setCh] = useState(null);
  const all = s.chats.filter((c) => !c.closed);
  const pick = { wait: all.filter((c) => c.unread || c.id === on), mine: all.filter((c) => c.by === app.me.who || c.by === 'Sana'), all, closed: s.chats.filter((c) => c.closed || c.win === 0) }[f].filter((c) => !ch || c.ch === ch);
  const list = [...pick].sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || (f === 'wait' ? b.wait - a.wait : 0));
  const patch = (id, x) => app.store.set((v) => ({ chats: v.chats.map((c) => (c.id === id ? { ...c, ...x } : c)) }));
  const done = (c) => { patch(c.id, { closed: true, unread: 0, wait: 0 }); app.toast(`${c.name} closed`, { undo: () => patch(c.id, { closed: false, unread: c.unread, wait: c.wait }) }); };
  const flip = (c) => patch(c.id, c.unread ? { unread: 0 } : { unread: 1 });
  const menu = (c) => app.open(<ActionSheet title={c.name} items={[
    { label: c.unread ? 'Mark as read' : 'Mark as unread', icon: MailOpen, onClick: () => flip(c) }, { label: c.pin ? 'Unpin' : 'Pin to the top', icon: Pin, onClick: () => patch(c.id, { pin: !c.pin }) },
    { label: 'Close chat', icon: Check, onClick: () => done(c) }, { label: 'Give to someone', icon: UserRound, onClick: () => setTimeout(() => app.open(<AssignSheet c={c} />), 0) }, { label: 'Add a label', icon: TagI },
  ]} />);
  return (
    <>
      <div className="side cr-f">
        {[['wait', 'Waiting', waiting(s)], ['mine', 'Mine'], ['all', 'All'], ['closed', 'Closed']].map(([k, l, n]) => <Chip key={k} on={f === k} n={n} onClick={() => setF(k)}>{l}</Chip>)}
        <Chip icon={ch ? undefined : Filter} on={!!ch} onClick={() => app.open(<FilterSheet ch={ch} setCh={setCh} />)}>{ch ? <><Channel k={ch} size={18} />{CHN[ch]}</> : 'Filter'}</Chip>
      </div>
      <div className="crs">
        {list.map((c) => <SwipeRow key={c.id} actions={[{ label: c.unread ? 'Read' : 'Unread', icon: MailOpen, onClick: () => flip(c) }, { label: c.pin ? 'Unpin' : 'Pin', icon: Pin, tone: 'ink', onClick: () => patch(c.id, { pin: !c.pin }) }, { label: 'Close', icon: Check, tone: 'go', onClick: () => done(c) }]}><ChatRow c={c} on={c.id === on} open={() => open(c.id)} menu={() => menu(c)} /></SwipeRow>)}
        {!list.length && <Empty icon={CheckCheck} title="Nobody is waiting">New messages land here first.</Empty>}
        {f === 'wait' && list.length > 0 && <p className="t-sm muted c" style={{ padding: '16px 24px 24px' }}>{Math.max(0, waiting(s) - list.length)} more are with other agents.<br />Hold a chat to pin, close or hand it over.</p>}
      </div>
    </>
  );
}
function FilterSheet({ ch, setCh }) {
  const app = useApp();
  const [who, setWho] = useState(null);
  return (
    <Sheet title="Filter chats" foot={<Btn kind="ink" full onClick={app.close}>Show chats</Btn>}>
      <div><span className="lbl">Channel</span><div className="row wrap g8">{['wa', 'ig', 'fb'].map((k) => <Chip key={k} on={ch === k} onClick={() => setCh(ch === k ? null : k)}><Channel k={k} size={18} />{CHN[k]}</Chip>)}</div></div>
      <div><span className="lbl">With</span><div className="row wrap g8">{['Sana', 'Nida', 'Hamza', 'Rabia', 'Nobody yet'].map((k) => <Chip key={k} on={who === k} onClick={() => setWho(who === k ? null : k)}>{k}</Chip>)}</div></div>
      <div><span className="lbl">Label</span><div className="row wrap g8">{['From an ad', 'Wholesale', 'Wedding'].map((k) => <Chip key={k} onClick={app.close}>{k}</Chip>)}</div></div>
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
      {info && app.w > 1180 && <div className="pane ctx" style={{ overflow: 'auto', background: 'var(--paper)' }}><CustomerBody c={chat(s, on)} pane /></div>}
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
function Msg({ m, c, again }) {
  const app = useApp();
  const s = useShop();
  const hold = useHold(() => app.open(<ActionSheet title="Message" items={[{ label: 'Reply to this', icon: CornerUpLeft }, { label: 'React' }, { label: 'Copy', onClick: () => app.toast('Copied') }, { label: 'Translate to English', icon: Languages }, { label: 'Forward' }]} />));
  if (m.by === 'sys') return <div className="msys"><CheckCheck size={15} /> {m.t} <span className="muted">{m.at}</span></div>;
  if (m.k === 'note') return <div className="mnote"><NotebookPen size={16} /><span><b>{m.who}</b> {m.t}<small>Only your team sees this · {m.at}</small></span></div>;
  const mine = m.by !== 'c';
  const meta = <span className="mm">{m.at}{mine && <Ticks t={m.tick} />}</span>;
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
    <div className={`mw ${mine ? 'me' : ''} ${again ? 'again' : ''} ${m.pop ? 'pop' : ''}`} {...hold}>
      {mine && !again && <span className="mwho">{m.by === 'ai' ? 'AI agent' : m.k === 'tpl' ? 'Sent on its own' : m.who}</span>}
      <div className={`mb ${m.by === 'ai' ? 'ai' : ''} ${m.k || ''}`}>
        {m.q && <span className="mq">{m.q}</span>}
        {m.k === 'img' && <Thumb p={prod(m.p)} size={210} />}
        {m.k === 'voice' ? <Voice m={m} /> : m.t ? <span className={m.ur ? 'ur' : ''}>{m.k === 'btn' && <CornerUpLeft size={16} className="muted" style={{ display: 'inline', verticalAlign: -2, marginRight: 6 }} />}{m.t}</span> : null}
        {meta}
      </div>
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
export function Thread({ id, info, tray: tray0 }) {
  const app = useApp();
  const s = useShop();
  const c = chat(s, id);
  const [v, setV] = useState('');
  const [ai, setAi] = useState(true);
  const [note, setNote] = useState(false);
  const [typing, setTyping] = useState(false);
  const box = useRef(null); const ta = useRef(null); const t = useRef([]);
  useLayoutEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [c.msgs.length, typing, id]);
  useEffect(() => () => t.current.forEach(clearTimeout), []);
  const closed = !c.win;
  const send = (text, shut) => {
    if (!text.trim()) return;
    act.send(app.store, c.id, note ? { k: 'note', who: 'You', t: text } : { t: text, pop: true });
    setV(''); setNote(false); setAi(false);
    if (shut) { app.store.set((x) => ({ chats: x.chats.map((y) => (y.id === c.id ? { ...y, closed: true } : y)) })); app.back(); app.toast(`Sent, ${c.name} closed`, { undo: () => {} }); return; }
    if (!note && !app.still && c.id === 'ayesha') {
      t.current.push(setTimeout(() => setTyping(true), 900), setTimeout(() => { setTyping(false); app.store.set((x) => ({ chats: x.chats.map((y) => (y.id === c.id ? { ...y, msgs: [...y.msgs, { by: 'c', t: 'Perfect, shukriya! 🌸', at: 'now', pop: true }] } : y)) })); }, 2600));
    }
  };
  const hold = useHold(() => app.open(<ActionSheet title="Send" items={[{ label: 'Send and close the chat', icon: Archive, onClick: () => send(v, true) }, { label: 'Send later', icon: Clock }, { label: 'Save as a quick reply', icon: Zap, onClick: () => app.toast('Saved as a quick reply') }]} />));
  const add = c.add && c.order && s.orders.find((x) => x.id === c.order && x.lane === 'book' && !x.items.some((y) => y[0] === c.add[0] && y[1] > 1)) ? c.add : null;
  const menu = () => app.open(<ActionSheet title={c.name} items={[
    { label: 'Close chat', icon: Check, onClick: () => { app.store.set((x) => ({ chats: x.chats.map((y) => (y.id === c.id ? { ...y, closed: true, unread: 0, wait: 0 } : y)) })); if (!app.wide) app.back(); app.toast(`${c.name} closed`, { undo: () => {} }); } },
    { label: 'Give to someone', sub: c.by ? `With ${c.by} now` : 'Nobody has it yet', icon: UserRound, onClick: () => setTimeout(() => app.open(<AssignSheet c={c} />), 0) },
    { label: 'AI answers this chat', sub: 'Off. You answer.', icon: Bot, onClick: () => app.toast('The AI agent answers this chat now', { undo: () => {} }) },
    { label: 'Labels', icon: TagI }, { label: 'Pin to the top', icon: Pin, onClick: () => app.toast('Pinned') }, { label: 'Open a ticket', icon: FileText, to: 'ticket-new', p: { o: c.order } }, { label: 'Search in this chat', icon: Search }, { label: 'What did the AI do here?', icon: Sparkles }, { label: 'Block', icon: X, tone: 'stop' },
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
      <OrderStrip c={c} />
      <div className="msgs" ref={box}>
        <div className="mday">Today</div>
        {c.msgs.map((m, i) => <Msg key={i} m={m} c={c} again={i > 0 && c.msgs[i - 1].by === m.by && c.msgs[i - 1].who === m.who && m.by !== 'sys' && c.msgs[i - 1].k !== 'order'} />)}
        {typing && <div className="mw"><div className="mb"><span className="dots"><i /><i /><i /></span></div></div>}
        {add && <button type="button" className="mdo" onClick={() => { const o = order(s, c.order); const items = o.items.some((x) => x[0] === add[0]) ? o.items.map((x) => (x[0] === add[0] ? [x[0], x[1] + add[1]] : x)) : [...o.items, add]; const sub = items.reduce((a, [p, q]) => a + prod(p).price * q, 0); const ship = sub >= 6000 ? 0 : 250; patchOrder(app.store, o.id, { items, sub, ship, total: sub + ship }); app.toast(`Mug added. Courier collects Rs ${fmt(sub + ship)}`, { undo: () => patchOrder(app.store, o.id, { items: o.items, sub: o.sub, ship: o.ship, total: o.total }) }); }}><Thumb p={prod(add[0])} size={40} /><span className="grow"><b className="b7">Add 1 more mug to #{c.order}</b><span className="t-sm muted" style={{ display: 'block' }}>Asked for at 12:38 · {prod(add[0]).on - prod(add[0]).held} in stock</span></span><Plus size={22} /></button>}
        {c.draft && !c.order && <button type="button" className="mdo" onClick={() => app.go('new-order', { chat: c.id })}><Thumb p={prod(c.draft.items[0][0])} size={40} /><span className="grow"><b className="b7">Create the order from this chat</b><span className="t-sm muted" style={{ display: 'block' }}>1 × {prod(c.draft.items[0][0]).title} to {CITY[c.draft.city]}</span></span><ChevronRight size={22} /></button>}
      </div>
      {closed ? (
        <div className="ft"><p className="t-sm" style={{ padding: '0 4px 9px', fontSize: 15 }}><b>The free 24 hours are over.</b> A template opens the chat again. WhatsApp charges for it.</p><Btn kind="ink" full icon={FileText} onClick={() => app.open(<TemplateSheet c={c} />)}>Send a template</Btn></div>
      ) : (
        <div className="cmp">
          {ai && c.ai && !note && (
            <div className="sug"><div className="row g8"><Tag ai>AI</Tag><span className="t-sm muted grow">Suggested answer</span><button type="button" className="hit" aria-label="Hide" onClick={() => setAi(false)}><X size={18} className="muted" /></button></div>
              <p>{c.ai}</p><div className="row g8"><Btn size="sm" onClick={() => { setV(c.ai); setAi(false); ta.current?.focus(); }}>Change it</Btn><Btn size="sm" kind="ink" grow icon={SendHorizontal} onClick={() => send(c.ai)}>Send this</Btn></div></div>
          )}
          {note && <div className="row g8 t-sm b6" style={{ padding: '8px 14px 0' }}><NotebookPen size={16} /> Note for your team. {c.name} never sees it.<button type="button" className="lk end" onClick={() => setNote(false)}>Cancel</button></div>}
          <div className={`cmp-r ${note ? 'note' : ''}`}>
            <IconBtn icon={Plus} label="Add" size={26} onClick={() => app.open(<Tray c={c} onNote={() => setNote(true)} onText={setV} />)} />
            <textarea ref={ta} rows={1} value={v} placeholder={note ? 'Write a note' : 'Message'} aria-label="Message" onInput={(e) => { setV(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(132, e.target.scrollHeight)}px`; }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && app.wide) { e.preventDefault(); send(v); } }} />
            {v.trim() ? <button type="button" className="snd" aria-label="Send" {...hold} onClick={() => send(v)}><SendHorizontal size={22} /></button> : <IconBtn icon={Mic} label="Record a voice note" onClick={() => app.note('Voice recording')} />}
          </div>
        </div>
      )}
    </>
  );
}
const REPLIES = [['/price', 'Delivery is Rs 250 anywhere in Pakistan, free above Rs 6,000.'], ['/time', 'Lahore 1 to 2 days, other cities 2 to 4 days.'], ['/return', 'You can exchange within 7 days. Please keep the tag on.'], ['/size', 'Small fits chest 36, medium 38 to 40, large 42.']];
function Tray({ c, onNote, onText }) {
  const app = useApp();
  const x = (icon, label, fn) => ({ icon, label, fn });
  const list = [
    x(ShoppingBag, 'New order', () => app.go('new-order', { chat: c.id })), x(PackagePlus, 'Send an order', () => app.note('Pick an order to send')), x(Image, 'Photo or file', () => app.note('Photos and files')), x(Camera, 'Product picture', () => app.open(<PickSheet title="Send a product" options={['Block-print shawl', 'Brass table lamp', 'Stoneware mug']} onPick={(v) => { app.close(); act.send(app.store, c.id, { k: 'img', p: { 'Block-print shawl': 'shawl', 'Brass table lamp': 'lamp', 'Stoneware mug': 'mug' }[v], t: v, pop: true }); }} />)),
    x(Zap, 'Quick reply', () => app.open(<PickSheet title="Quick reply" options={REPLIES.map(([k, v]) => ({ id: v, label: k, sub: v }))} onPick={(v) => { app.close(); onText(v); }} />)), x(FileText, 'Template', () => app.open(<TemplateSheet c={c} />)), x(NotebookPen, 'Team note', () => { app.close(); onNote(); }), x(Wand2, 'Fix my text', () => app.note('AI rewrite')), x(Languages, 'Translate', () => app.note('AI translation')),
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
