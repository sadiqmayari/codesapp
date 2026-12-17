import { useState } from 'react';
import { Banknote, BarChart3, Check, CheckCheck, Download, Flag, ListChecks, MessageCircle, MoreVertical, PackagePlus, Phone, Plus, Repeat, SendHorizontal, Settings2, Tag as TagI, Truck, UserRound, X } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Card, Chip, Chips, City, Collect, Courier, Empty, Field, IconBtn, Link, Money, Note, Options, Pic, PickSheet, Ranked, Route, Row, Screen, Sheet, Slip, Tag, Thumb, Timeline, Toggle, WaBubble, fmt, useApp, useShop } from '../../kit/index.jsx';
import { CITY, COURIERS, due, itemsText, prod, who } from '../../data/shop.js';
import { standing } from '../orders/board.jsx';
import { ENDS, KINDS, TICKETS, WANT, isOpen, kind, leftText, orderOf, patchTix, tix } from './data.js';

const TEAM = ['Sana', 'Nida', 'Hamza', 'Rabia', 'Bilal', 'Hina'];
/** Opens the chat of someone who may not have one yet. */
export const toChat = (app, t) => {
  const c = app.store.get().chats.find((x) => x.name === t.name);
  if (c) return app.go('chat', { id: c.id });
  const id = `h-${t.name.split(' ')[0].toLowerCase()}`;
  app.store.set((s) => ({ chats: [...s.chats, { id, name: t.name, city: t.city, ch: t.ch || 'wa', at: t.at || 'Today', wait: 0, unread: 0, win: t.said ? 20 : 0, by: t.who || 'Sana', order: t.o, buys: who(t).n, back: who(t).back, ltv: who(t).spent, last: t.said || 'Looked at the shop', msgs: t.said ? [{ by: 'c', t: t.said, at: '10:40' }] : t.items ? [{ by: 't', who: 'CodesApp', k: 'tpl', t: `Salam ${t.name.split(' ')[0]}, your ${prod(t.items[0][0]).title} still waits in your bag.`, at: t.ago, tick: 'read' }] : [] }] }));
  return app.go('chat', { id });
};
const tone = (t) => (!isOpen(t) ? 'go' : t.st === 'wait' ? '' : t.left < 0 ? 'stop' : t.left < 6 ? 'wait' : '');

/* ------------------------------------------------------- the next step */
export function nextOf(t) {
  const w = kind(t.kind).want;
  if (t.kind === 'refund' && t.back) return { label: `Send Rs ${fmt(t.back)} back`, icon: Banknote, run: (app) => app.open(<RefundSheet t={t} />) };
  if (t.st === 'wait') return { label: 'Ask again', icon: SendHorizontal, run: (app) => app.open(<AnswerSheet t={t} preset="Can you send us a photo of it? Then we send a new one today." />) };
  if (w === 'send') return { label: `Send the ${t.item ? prod(t.item).title.split(' ').pop() : 'item'}`, icon: PackagePlus, run: (app) => app.go('replacement-new', { t: t.id, o: t.o, kind: 'send' }) };
  if (w === 'swap') return { label: `Swap the ${t.item ? { pyjama: 'pyjama' }[t.item] || prod(t.item).title.split(' ').pop() : 'item'}`, icon: Repeat, run: (app) => app.go('replacement-new', { t: t.id, o: t.o, kind: 'swap' }) };
  return { label: `Answer ${t.name.split(' ')[0]}`, icon: MessageCircle, run: (app) => app.open(<AnswerSheet t={t} />) };
}
const REPLY = { late: 'Sorry for the wait, {n}. PostEx brings it today before 18:00. We watch it for you.', angry: 'Sorry about that, {n}. We told TCS to try again tomorrow and to call you first.' };
function AnswerSheet({ t, preset }) {
  const app = useApp();
  const n = t.name.split(' ')[0];
  const [v, setV] = useState(preset || (REPLY[t.kind] || 'Sorry about that, {n}. We look into it and answer today.').replace('{n}', n));
  return (
    <Sheet title={`Answer ${n}`} sub="On WhatsApp" foot={<Btn kind="go" full icon={SendHorizontal} disabled={!v.trim()} onClick={() => { const was = { st: t.st, log: t.log }; app.close(); patchTix(app.store, t.id, { st: 'wait', log: [[`You wrote “${v.length > 46 ? `${v.slice(0, 44)}…` : v}”`, 'Just now'], ...t.log] }); app.toast(`Sent to ${n}`, { undo: () => patchTix(app.store, t.id, was) }); }}>Send to {n}</Btn>}>
      <div className="said-q hp-sq">“{t.said}”</div>
      <Field label="Your answer" area={4} value={v} onChange={setV} ai hint="Written by AI from the ticket. Read it before you send" />
    </Sheet>
  );
}
function RefundSheet({ t }) {
  const app = useApp();
  const [how, setHow] = useState('bank');
  return (
    <Sheet title={`Rs ${fmt(t.back)} for ${t.name}`} sub="For the throw that came back" foot={<Btn kind="go" full onClick={() => { app.close(); patchTix(app.store, t.id, { st: 'done', end: 'money', took: '2 days', log: [[`Rs ${fmt(t.back)} sent back`, 'Just now'], ...t.log] }); app.toast(`Marked as paid back. ${t.name.split(' ')[0]} got a message`); }}>I sent Rs {fmt(t.back)}</Btn>}>
      <Options value={how} onChange={setHow} options={[{ id: 'bank', label: 'Bank transfer', sub: 'Meezan, ••• 2207, Waleed K.' }, { id: 'wallet', label: 'Easypaisa or JazzCash', sub: who(t).phone }, { id: 'credit', label: 'Towards the next order', sub: 'He agreed to this in the chat' }]} />
      <Note>CodesApp does not move the money. Send it first, then tap the button so the ticket, the order and the money pages agree.</Note>
    </Sheet>
  );
}
export function EndSheet({ t, preset }) {
  const app = useApp();
  const [end, setEnd] = useState(preset || null); const [why, setWhy] = useState(''); const [tell, setTell] = useState(true);
  const no = end === 'no';
  return (
    <Sheet title="How did it end?" sub={`Ticket ${t.id}, ${t.name}`} foot={<Btn kind="go" full disabled={!end || (no && !why.trim())} onClick={() => { const was = { ...t }; app.close(); patchTix(app.store, t.id, { st: no ? 'no' : 'done', end, took: '2 h', log: [[`Ended: ${ENDS.find((e) => e.id === end).label.toLowerCase()}`, 'Just now'], ...t.log] }); app.toast(`Ticket ${t.id} closed`, { undo: () => patchTix(app.store, t.id, was) }); }}>{!end ? 'Pick how it ended' : no && !why.trim() ? 'Write the reason' : 'Close the ticket'}</Btn>}>
      <Options value={end} onChange={setEnd} options={ENDS.map(({ id, label }) => ({ id, label }))} />
      {no && <Field label="The reason" value={why} onChange={setWhy} placeholder="Used for three weeks before writing" />}
      <div style={{ margin: '0 -18px' }}><Toggle title={`Tell ${t.name.split(' ')[0]}`} sub="“Your ticket is closed. Write to us any time.”" on={tell} set={setTell} /></div>
    </Sheet>
  );
}

/** What the customer photographed. Something broken shows its crack. */
function Shot({ p, broken, ratio, children }) {
  return (
    <Pic p={prod(p)} ratio={ratio}>
      {broken && <svg className="hp-crack" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Cracked"><path className="w" d="M58 22 49 35l9 7-13 13 8 7-10 17M49 35l-11-4M58 42l12-3M45 55l-12 4M53 62l10 5" /><path className="d" d="M58 22 49 35l9 7-13 13 8 7-10 17M49 35l-11-4M58 42l12-3M45 55l-12 4M53 62l10 5" /><path className="c" d="m66 78 7-4 3 6-7 3zM29 80l6-3 3 5-6 2z" /></svg>}
      {children}
    </Pic>
  );
}
function OrderBit({ t }) {
  const app = useApp(); const s = useShop(); const o = orderOf(s, t.o); if (!o) return null;
  return (
    <Slip onOpen={() => (s.orders.some((x) => x.id === o.id) ? app.go('order', { id: o.id }) : app.note(`Order #${o.id}`))} solo>
      <span className="row g12"><City c={o.city} /><span className="grow"><span className="code" style={{ fontSize: 20 }}>#{o.id}</span><span className="t-sm muted cut" style={{ display: 'block' }}>{itemsText(o)}</span></span><Collect v={o.lane === 'done' ? o.total : due(o)} mode={o.lane === 'done' && o.mode !== 'paid' ? 'got' : o.mode} /></span>
      <Route {...standing(o)} style={{ marginTop: 12 }} /><span className="row g8 t-sm" style={{ marginTop: 10 }}><Courier k={o.courier} /><span className="muted">{o.scan || o.say}</span></span>
    </Slip>
  );
}
/** The end of the chat, so nobody has to leave the ticket to know the tone. */
function ChatBit({ t }) {
  const app = useApp(); const s = useShop(); const c = s.chats.find((x) => x.name === t.name);
  const told = t.log.map(([a, b]) => [/^(\S+) wrote “(.+)”$/.exec(a), b]).filter(([m]) => m).map(([m, b]) => ({ by: 't', who: m[1], t: m[2], at: b })).reverse();
  const said = { by: 'c', t: t.said, at: t.at };
  const had = (c?.msgs || []).filter((m) => m.t && m.by !== 'sys').slice(-3);
  const l = [...(had.some((m) => m.t === t.said) ? had : [...had.slice(-2), said]), ...told.filter((m) => !had.some((x) => x.t === m.t))].slice(-4);
  return (
    <Card title="Last in the chat" link={<Link onClick={() => toChat(app, t)}>Open the chat</Link>}>
      <div className="hp-msgs">{l.map((m, i) => <p key={i} className={m.by === 'c' ? 'c' : 't'}><span>{m.t}</span><i>{m.by === 'c' ? t.name.split(' ')[0] : m.who || 'AI'}, {m.at}</i></p>)}</div>
    </Card>
  );
}
/* ------------------------------------------------- one ticket, everywhere */
export function TicketBody({ t, apart }) {
  const app = useApp();
  const [note, setNote] = useState('');
  const K = kind(t.kind);
  const add = () => { if (!note.trim()) return; patchTix(app.store, t.id, { log: [[`Note from you: ${note.trim()}`, 'Just now'], ...t.log] }); setNote(''); app.toast('Note added. Only your team sees it'); };
  const give = () => app.open(<PickSheet title="Who takes it?" value={t.who} options={TEAM.map((n) => ({ id: n, label: n === app.me.who ? `${n}, you` : n, lead: <Avatar name={n} size="s" /> }))} onPick={(n) => { app.close(); patchTix(app.store, t.id, { who: n, log: [[`Given to ${n}`, 'Just now'], ...t.log] }); app.toast(`${n} has it now`, { undo: () => patchTix(app.store, t.id, { who: t.who, log: t.log }) }); }} />);
  const what = () => app.open(<PickSheet title="What is wrong?" value={t.kind} options={KINDS.map((k) => ({ id: k.id, label: k.label, lead: <k.icon size={22} className="muted" /> }))} onPick={(k) => { app.close(); patchTix(app.store, t.id, { kind: k }); }} />);
  return (
    <>
      <section className="card hp-said">
        <div className="row g8 wrap"><Tag tone={tone(t) || undefined}>{leftText(t)}</Tag>{t.high && <Tag tone="stop" icon={Flag}>Urgent</Tag>}{t.by === 'AI' && <Tag ai>AI opened it</Tag>}<span className="t-sm muted end nw">{t.at}</span></div>
        <blockquote>“{t.said}”</blockquote>
        {t.photo && <button type="button" className="hp-ph" aria-label="Open the photo" onClick={() => app.open(<Sheet title={`Photo from ${t.name}`} sub={t.at}><Shot p={t.photo[0]} broken={t.kind === 'broken'} ratio="1" /></Sheet>)}><Shot p={t.photo[0]} broken={t.kind === 'broken'} ratio="4/3" /><span>Photo from {t.name.split(' ')[0]}</span></button>}
        <div className="row g8"><Avatar name={t.name} ch={t.ch} /><span className="grow"><b className="b7 cut" style={{ display: 'block' }}>{t.name}</b><span className="t-sm muted">{CITY[t.city]}</span></span><IconBtn paper icon={Phone} label={`Call ${t.name}`} to="call" p={{ name: t.name, o: t.o }} /><Btn icon={MessageCircle} onClick={() => toChat(app, t)}>Chat</Btn></div>
      </section>
      <div className="hp-set"><button type="button" onClick={give}><i>Who</i><b>{t.who || <span className="c-wait">Nobody yet</span>}</b></button><button type="button" onClick={what}><i>What</i><b>{K.label}</b></button><button type="button" onClick={() => { patchTix(app.store, t.id, { high: !t.high }); app.toast(t.high ? 'Answer within 48 hours' : 'Urgent: answer within 24 hours'); }}><i>Answer in</i><b>{t.high ? '24 hours' : '48 hours'}</b></button></div>
      {t.promised && isOpen(t) && <Note tone={t.left < 0 ? 'stop' : undefined}><b>Promised: </b>{t.promised}</Note>}
      {!apart && <OrderBit t={t} />}
      <Card title="What happened" pad={false}>
        <div className="hp-note"><input className="inp" aria-label="A note for the team" placeholder="A note for the team" value={note} onInput={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} /><Btn disabled={!note.trim()} onClick={add}>Add</Btn></div>
        <div style={{ padding: '4px 16px 14px' }}><Timeline items={t.log.map(([a, b], i) => ({ t: a, s: b, tone: i === 0 && !isOpen(t) ? 'go' : undefined }))} /></div>
      </Card>
    </>
  );
}
export function TicketFoot({ t }) {
  const app = useApp();
  if (!isOpen(t)) return <Btn full onClick={() => { patchTix(app.store, t.id, { st: 'open', left: 24 }); app.toast(`Ticket ${t.id} is open again`); }}>Open it again</Btn>;
  const n = nextOf(t);
  return <div className="row g8"><Btn icon={Check} onClick={() => app.open(<EndSheet t={t} />)}>Close</Btn><Btn kind="go" grow icon={n.icon} onClick={() => n.run(app)}>{n.label}</Btn></div>;
}
const others = (app, t) => app.open(<ActionSheet title="Solve it another way" items={[
  { label: WANT.send, icon: PackagePlus, to: 'replacement-new', p: { t: t.id, o: t.o, kind: 'send' } }, { label: WANT.swap, icon: Repeat, to: 'replacement-new', p: { t: t.id, o: t.o, kind: 'swap' } },
  { label: WANT.money, icon: Banknote, onClick: () => setTimeout(() => app.open(<RefundSheet t={{ ...t, back: t.back || (t.item ? prod(t.item).price : 0) || 1000 }} />), 0) }, { label: 'Just answer', icon: MessageCircle, onClick: () => setTimeout(() => app.open(<AnswerSheet t={t} />), 0) },
  { label: 'Say no', sub: 'With a reason they can read', tone: 'stop', icon: X, onClick: () => setTimeout(() => app.open(<EndSheet t={t} preset="no" />), 0) }]} />);

export function Ticket({ id = '318' }) {
  const app = useApp();
  const s = useShop();
  const t = tix(s).find((x) => x.id === id) || tix(s)[0];
  return (
    <Screen title={kind(t.kind).label} sub={`Ticket ${t.id}`} actions={<>{isOpen(t) && <Link onClick={() => others(app, t)}>Other ways</Link>}</>} foot={<TicketFoot t={t} />}>
      {app.wide ? <div className="hp-two"><div className="hp-tk"><TicketBody t={t} apart /></div><div className="hp-tk"><OrderBit t={t} /><ChatBit t={t} /></div></div> : <div className="hp-tk"><TicketBody t={t} /></div>}
    </Screen>
  );
}

/* ------------------------------------------------------------ all tickets */
const F = [{ id: 'open', label: 'Open' }, { id: 'mine', label: 'Mine' }, { id: 'none', label: 'Nobody has it' }, { id: 'wait', label: 'Waits for them' }, { id: 'done', label: 'Closed' }];
const fits = (f, t, me) => ({ open: isOpen(t), mine: isOpen(t) && t.who === me, none: isOpen(t) && !t.who, wait: t.st === 'wait', done: !isOpen(t) }[f]);
export function Tickets({ f: f0 = 'open' }) {
  const app = useApp();
  const s = useShop();
  const [f, setF] = useState(f0); const [on, setOn] = useState(null); const [sel, setSel] = useState(null);
  const all = tix(s); const me = app.me.who;
  const list = all.filter((t) => fits(f, t, me)).sort((a, b) => (a.st === 'wait') - (b.st === 'wait') || a.left - b.left);
  const late = all.filter((t) => isOpen(t) && t.st !== 'wait' && t.left < 0).length; const free = all.filter((t) => isOpen(t) && !t.who).length;
  const cur = app.wide ? list.find((t) => t.id === on) || list[0] : null;
  const owner = app.role === 'owner';
  const flip = (id) => setSel((x) => (x.includes(id) ? x.filter((i) => i !== id) : [...x, id]));
  const bulk = (x, text) => { const was = tix(app.store.get()); app.store.set((st) => ({ tickets: tix(st).map((t) => (sel.includes(t.id) ? { ...t, ...x } : t)) })); setSel(null); app.toast(text, { undo: () => app.store.set({ tickets: was }) }); };
  const row = (t) => {
    const n = nextOf(t); const picked = sel?.includes(t.id);
    return (
      <article key={t.id} className="card hp-t" data-late={isOpen(t) && t.left < 0 && t.st !== 'wait' ? '' : undefined} aria-current={cur?.id === t.id ? 'true' : undefined}>
        <button type="button" className="hp-tb" aria-pressed={sel ? picked : undefined} onClick={() => (sel ? flip(t.id) : app.wide ? setOn(t.id) : app.go('ticket', { id: t.id }))}>
          <span className="row g8"><b className={`hp-left ${tone(t) ? `c-${tone(t)}` : ''}`}>{leftText(t)}</b><span className="t-sm muted cut">{kind(t.kind).label}</span>{t.by === 'AI' && <Tag ai>AI</Tag>}{sel && <span className={`hp-pk end ${picked ? 'on' : ''}`}>{picked && <Check size={17} strokeWidth={3} />}</span>}</span>
          <span className="row g12 top"><span className="grow hp-q">“{t.said}”</span>{t.item && <Thumb p={prod(t.item)} size={46} />}</span>
        </button>
        <div className="row g8 hp-tf"><Avatar name={t.name} size="s" /><span className="grow t-sm cut"><b className="b7">{t.name}</b><span className="muted">{t.who ? `, ${t.who === me ? 'yours' : `${t.who} has it`}` : ', nobody has it'}</span></span>
          {!sel && isOpen(t) && (t.who ? <Btn size="sm" kind={t.left < 0 ? 'ink' : undefined} onClick={() => n.run(app)}>{n.label}</Btn> : <Btn size="sm" kind="ink" onClick={() => { patchTix(app.store, t.id, { who: me, log: [[`${me} took it`, 'Just now'], ...t.log] }); app.toast('It is yours now', { undo: () => patchTix(app.store, t.id, { who: null, log: t.log }) }); }}>I take it</Btn>)}
          {!isOpen(t) && <span className="t-sm c-go b6 nw">{ENDS.find((e) => e.id === t.end)?.label}</span>}</div>
      </article>
    );
  };
  const more = () => app.open(<ActionSheet title="Tickets" items={[{ label: 'Pick several', icon: ListChecks, onClick: () => setSel([]) }, owner && { label: 'What goes wrong most', sub: 'The report of the last 30 days', icon: BarChart3, to: 'ticket-report' }, owner && { label: 'Download as a list', icon: Download, onClick: () => app.note('Download') }, owner && { label: 'Answer times and messages', icon: Settings2, to: 'set-tickets' }]} />);
  return (
    <Screen head="orders" actions={<><IconBtn icon={Plus} label="New ticket" to="ticket-new" /><IconBtn icon={MoreVertical} label="More" onClick={more} /></>}
      foot={sel ? <div className="row g8"><IconBtn paper icon={X} label="Stop picking" onClick={() => setSel(null)} /><b className="grow cut">{sel.length ? `${sel.length} picked` : 'Tap tickets'}</b><Btn disabled={!sel.length} icon={UserRound} onClick={() => app.open(<PickSheet title={`Give ${sel.length} to`} options={TEAM} onPick={(n) => { app.close(); bulk({ who: n }, `${n} has ${sel.length} more`); }} />)}>Give to</Btn><Btn disabled={!sel.length} onClick={() => app.open(<PickSheet title="How did they end?" options={ENDS.map(({ id, label }) => ({ id, label }))} onPick={(e) => { app.close(); bulk({ st: e === 'no' ? 'no' : 'done', end: e, took: '2 h' }, `${sel.length} closed`); }} />)}>Close</Btn></div> : null}
      aside={cur ? <aside className="pane ctx hp-aside"><header className="row g8"><div className="grow"><h2 className="t-xl b8">{kind(cur.kind).label}</h2><span className="t-sm muted">Ticket {cur.id}</span></div>{isOpen(cur) && <Link onClick={() => others(app, cur)}>Other ways</Link>}</header><div className="stack" key={cur.id}><TicketBody t={cur} /></div><footer><TicketFoot t={cur} /></footer></aside> : null}>
      <Chips items={F.map((x) => ({ ...x, n: x.id === 'done' ? undefined : all.filter((t) => fits(x.id, t, me)).length }))} value={f} onChange={setF} />
      {f === 'open' && late + free > 0 && <p className="hp-lead">{late > 0 && <b className="c-stop">{late} is past {late > 1 ? 'their' : 'its'} time. </b>}{free > 0 && <>{free === 1 ? 'One waits' : `${free} wait`} for someone to take it.</>}</p>}
      {list.length ? <div className="stack hp-list">{list.map(row)}</div> : <Empty icon={CheckCheck} title={f === 'mine' ? 'Nothing for you' : f === 'none' ? 'Everyone has their own' : 'No tickets here'} action={f !== 'open' ? <Btn onClick={() => setF('open')}>See all open</Btn> : <Btn to="ticket-new">New ticket</Btn>}>A ticket keeps a problem until it is solved.</Empty>}
    </Screen>
  );
}
/* ------------------------------------------------------------- new ticket */
export function TicketNew({ o: oid }) {
  const app = useApp();
  const s = useShop();
  const [id, setId] = useState(oid || null); const [k, setK] = useState(null); const [it, setIt] = useState([]); const [txt, setTxt] = useState(null); const [pic, setPic] = useState(true); const [high, setHigh] = useState(false); const [tell, setTell] = useState(true); const [q, setQ] = useState('');
  const o = orderOf(s, id); const K = k && kind(k);
  const dup = id && tix(s).find((t) => t.o === id && isOpen(t));
  const c = o && s.chats.find((x) => x.name === o.name);
  const last = (c?.wait || c?.unread || null) && c.msgs.filter((m) => m.by === 'c' && m.t).pop()?.t;
  const num = String(Math.max(...tix(s).map((t) => +t.id)) + 1);
  const things = o && ['missing', 'broken', 'wrong', 'exchange'].includes(k);
  const said = txt ?? last ?? '';
  const why = !o ? 'Pick the order first' : !k ? 'Say what is wrong' : things && !it.length ? 'Tap the item' : null;
  const save = () => { const t = { id: num, kind: k, o: id, name: o.name, city: o.city, said: said || K.say, item: it[0], at: 'Just now', left: high ? 24 : 48, high, who: app.me.who, by: app.me.who, st: 'open', ch: c?.ch || 'wa', photo: pic && things ? [it[0]] : undefined, log: [...(tell ? [[`${o.name.split(' ')[0]} knows: ticket ${num}`, 'Just now']] : []), [`${app.me.who} opened the ticket`, 'Just now']] };
    app.store.set((st) => ({ tickets: [t, ...tix(st)] })); app.go('ticket', { id: num }, { replace: true }); app.toast(`Ticket ${num} is open`); };
  const found = [...s.orders.filter((x) => ['done', 'way', 'problem'].includes(x.lane))].filter((x) => !q || `${x.id} ${x.name}`.toLowerCase().includes(q.toLowerCase().replace('#', ''))).sort((a, b) => (b.lane === 'done') - (a.lane === 'done')).slice(0, 7);
  return (
    <Screen title="New ticket" sub={o ? `${o.name}, order #${o.id}` : 'Which order is it about?'} actions={o && !oid ? <Link onClick={() => { setId(null); setIt([]); }}>Other order</Link> : null}
      foot={<Btn kind="go" full disabled={!!why} onClick={save}>{why || `Open ticket ${num}`}</Btn>}>
      {!o ? (
        <div className="stack hp-nar"><input className="inp hp-find" aria-label="Order number or name" placeholder="Order number or name" value={q} onInput={(e) => setQ(e.target.value)} />
          <Card pad={false} title={q ? `${found.length} found` : 'Delivered lately'}>{found.map((x) => <Row key={x.id} lead={<City c={x.city} size={28} />} title={<><span className="code" style={{ fontSize: 20 }}>#{x.id}</span> {x.name}</>} sub={itemsText(x)} onClick={() => { setId(x.id); setQ(''); }} />)}{!found.length && <Empty title="No order found">Try the number on the parcel.</Empty>}</Card></div>
      ) : (
        <div className="hp-new"><div className="stack">
          {dup && <Note tone="wait" action={<Btn size="sm" to="ticket" p={{ id: dup.id }}>Open {dup.id}</Btn>}><b>This order has a ticket already:</b> {kind(dup.kind).label.toLowerCase()}, {dup.who || 'nobody'} has it.</Note>}
          <button type="button" className="card hp-of" onClick={() => (s.orders.some((x) => x.id === o.id) ? app.go('order', { id: o.id }) : app.note(`Order #${o.id}`))}><City c={o.city} /><span className="grow"><b className="b7 cut" style={{ display: 'block' }}>{itemsText(o)}</b><span className="t-sm muted cut" style={{ display: 'block' }}>{o.scan || o.say}{o.courier ? ` with ${COURIERS[o.courier].name}` : ''}</span></span>{o.items.slice(0, 2).map(([p]) => <Thumb key={p} p={prod(p)} size={40} />)}</button>
          <section className="card hp-k"><h2>What is wrong?</h2><div role="radiogroup" aria-label="What is wrong">{KINDS.map((x) => <button type="button" key={x.id} role="radio" aria-checked={k === x.id} onClick={() => { setK(x.id); setIt(o.items.length === 1 ? [o.items[0][0]] : []); }}><x.icon size={25} strokeWidth={1.9} /><b>{x.label}</b></button>)}</div></section>
          {things && <Card title={k === 'missing' ? 'What was not in the box?' : 'Which one?'} pad={false}>{o.items.map(([p, n]) => <button type="button" key={p} className="li lead" aria-pressed={it.includes(p)} onClick={() => setIt(it.includes(p) ? it.filter((y) => y !== p) : [...it, p])}><Thumb p={prod(p)} size={46} /><span className="grow"><span className="li-t">{prod(p).title}</span><span className="li-s" style={{ display: 'block' }}>{prod(p).variant}{n > 1 ? `, ${n} in the order` : ''}</span></span><span className={`hp-pk ${it.includes(p) ? 'on' : ''}`}>{it.includes(p) && <Check size={17} strokeWidth={3} />}</span></button>)}</Card>}
        </div>
        {k && <div className="stack">
          <Card title="In their words"><Field label={last && txt === null ? 'Their last message' : 'What they said'} area={2} value={said} onChange={setTxt} placeholder={K.say} />
            {things && it[0] && <button type="button" className="hp-att" aria-pressed={pic} onClick={() => setPic(!pic)}><Shot p={it[0]} broken={k === 'broken'} ratio="1" /><span className="grow"><b className="b7" style={{ display: 'block' }}>Photo from the chat</b><span className="t-sm muted">{pic ? 'Goes with the ticket' : 'Left out'}</span></span><span className={`hp-pk ${pic ? 'on' : ''}`}>{pic && <Check size={17} strokeWidth={3} />}</span></button>}</Card>
          <Card pad={false}><Toggle title="Urgent" sub={high ? 'Answer within 24 hours' : 'Off: answer within 48 hours'} on={high} set={setHigh} /><Toggle title={`Tell ${o.name.split(' ')[0]}`} sub="On WhatsApp, now" on={tell} set={setTell} />{tell && <div style={{ padding: '0 12px 12px' }}><WaBubble body={`Sorry about that, ${o.name.split(' ')[0]}. We look into it and answer ${high ? 'today' : 'by Friday'}. Your ticket is ${num}.`} /></div>}</Card>
        </div>}</div>
      )}
    </Screen>
  );
}

/* ----------------------------------------------------------------- report */
const WHY = [['broken', 14, 21400], ['missing', 9, 6300], ['wrong', 7, 9800], ['late', 6, 1500], ['exchange', 5, 4250]];
const WHO = [['Sana', 14, '3 h', 1], ['Nida', 11, '2 h', 0], ['Hamza', 9, '7 h', 4], ['Bilal', 7, '5 h', 2]];
const OUT = [['New item sent', 19], ['Answered', 11], ['Money back', 8], ['Said no', 3]];
export function TicketReport() {
  const app = useApp();
  const [by, setBy] = useState('cost');
  const n = WHY.reduce((a, w) => a + w[1], 0); const cost = WHY.reduce((a, w) => a + w[2], 0); const late = WHO.reduce((a, w) => a + w[3], 0);
  return (
    <Screen title="What goes wrong" sub="Tickets of the last 30 days" actions={<IconBtn icon={Download} label="Download" onClick={() => app.note('Download')} />}>
      <section className="card hp-fix"><div className="grow"><h2>Fix the mugs first</h2><p>12 of the 14 broken items were Stoneware mugs, and 9 of those went with Trax. They cost you <b className="nw">Rs 18,300</b> in 30 days.</p><div className="row g8 wrap"><Btn kind="ink" icon={Truck} onClick={() => app.toast('Mugs no longer go with Trax', { undo: () => {} })}>Stop sending mugs with Trax</Btn></div></div><Thumb p={prod('mug')} size={app.wide ? 132 : 76} /></section>
      <div className="w2">
        <Card title="Why they write" link={<Link onClick={() => setBy(by === 'cost' ? 'n' : 'cost')}>{by === 'cost' ? 'By count' : 'By cost'}</Link>} sub={`${n} tickets cost Rs ${fmt(cost)}`}>
          <Ranked fmt={(v) => (by === 'cost' ? `Rs ${fmt(v)}` : fmt(v))} rows={[...WHY].sort((a, b) => (by === 'cost' ? b[2] - a[2] : b[1] - a[1])).map(([k, c, r]) => ({ label: kind(k).label, v: by === 'cost' ? r : c, sub: by === 'cost' ? `${c} tickets` : `Rs ${fmt(r)}` }))} />
        </Card>
        <div className="stack">
          <Card title="Who solves them" pad={false} sub={`${n - late} of ${n} were answered in time`}>{WHO.map(([w, c, t, l]) => <Row key={w} lead={<Avatar name={w} />} title={w} sub={l ? `${l} too late` : 'All in time'} trail={<span className="r"><b className="code" style={{ fontSize: 24 }}>{c}</b><span className="t-sm muted nw" style={{ display: 'block' }}>in {t}</span></span>} still />)}</Card>
          <Card title="How they ended"><Ranked fmt={(v) => fmt(v)} tone="var(--c2)" rows={OUT.map(([label, v]) => ({ label, v }))} /></Card>
        </div>
      </div>
    </Screen>
  );
}
