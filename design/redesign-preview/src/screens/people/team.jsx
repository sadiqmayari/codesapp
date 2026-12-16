import { useLayoutEffect, useRef, useState } from 'react';
import { Camera, Check, CheckCheck, ChevronLeft, Copy, CornerUpLeft, FileText, Image, MessageCircle, Mic, Package, Pause, Pencil, Play, Plus, Search, SendHorizontal, Users, X } from 'lucide-react';
import { ActionSheet, Avatar, IconBtn, Money, Pic, Row, Screen, Search as Find, Sheet, useApp, useShop } from '../../kit/index.jsx';
import { PEOPLE, person, prod } from '../../data/shop.js';
import { MiniOrder } from './calls.jsx';
import { DMS, ONLINE, TEAM_MSGS } from './data.js';

const first = (id) => person(id)?.name.split(' ')[0] || '';
const here = (id) => ONLINE.includes(id);
const lastLine = (m) => `${first(m.by)}: ${m.t || 'Voice note'}`;
/** Filled = here now, hollow = away. Said in words next to it as well. */
const Face = ({ p, size }) => <span className="pp-face"><Avatar name={p.name} size={size} /><i className={here(p.id) ? 'on' : ''} /></span>;
const TeamFace = ({ size = 44 }) => <span className="pp-team" style={{ width: size, height: size }}><Users size={size * 0.52} strokeWidth={2.2} /></span>;

/* ------------------------------------------------------------------ list */
function ThreadList({ on, open }) {
  const app = useApp();
  const me = app.me.id;
  const rest = PEOPLE.filter((p) => p.id !== me);
  const talks = Object.entries(DMS).filter(([id]) => id !== me);
  const others = rest.filter((p) => !DMS[p.id]);
  const last = TEAM_MSGS[TEAM_MSGS.length - 1];
  return (
    <div className="pp-tl">
      <button type="button" className="li lead pp-all un" aria-current={on === 'all' ? 'true' : undefined} onClick={() => open('all')}>
        <TeamFace size={52} />
        <span className="grow"><span className="row g8"><b className="cr-n grow">Whole team</b><span className="t-sm muted">{last.at}</span></span>
          <span className="row g8"><span className="grow cut cr-l">{lastLine(last)}</span><span className="n">2</span></span>
          <span className="t-sm muted">{PEOPLE.length} people, {ONLINE.length} here now</span></span>
      </button>
      {talks.map(([id, d]) => { const p = person(id); const m = d.m[d.m.length - 1]; const un = d.un; return (
        <button type="button" key={id} className={`li lead cr ${un ? 'un' : ''}`} aria-current={on === id ? 'true' : undefined} onClick={() => open(id)}>
          <Face p={p} />
          <span className="grow"><span className="row g8"><b className="cut grow cr-n">{p.name} <span className="pp-role">{p.role}</span></b><span className="t-sm muted">{d.at}</span></span>
            <span className="row g8"><span className="grow cut cr-l">{m[0] === 'me' && <CheckCheck size={16} className={`pp-tk ${m[3] === 'read' ? 'c-move' : ''}`} />}{m[0] === 'me' ? `You: ${m[1]}` : m[1]}</span>{un ? <span className="n">{un}</span> : null}</span></span>
        </button>
      ); })}
      <div className="sec" style={{ padding: '14px 16px 2px' }}><h2 className="h">Others</h2></div>
      {others.map((p) => <Row key={p.id} lead={<Face p={p} />} title={p.name} sub={`${p.role}, ${here(p.id) ? 'here now' : { out: 'starts at 13:00', leave: 'on leave', absent: 'not in today' }[p.st] || 'away'}`} trail={<MessageCircle size={20} className="muted" />} onClick={() => open(p.id)} />)}
    </div>
  );
}
export function TeamChat({ id }) {
  const app = useApp();
  const [on, setOn] = useState(id || 'all');
  const find = () => app.open(<PersonSheet open={(x) => { app.close(); if (app.wide) setOn(x); else app.go('team-thread', { id: x }); }} />);
  if (!app.wide) {
    return (
      <Screen head="chats" flush paper actions={<IconBtn icon={Pencil} label="Write to someone" onClick={find} />}>
        <ThreadList open={(x) => app.go('team-thread', { id: x })} />
      </Screen>
    );
  }
  return (
    <section className="scr"><div className="panes">
      <div className="pane list"><header className="hd"><h1>Team chat</h1><IconBtn icon={Pencil} label="Write to someone" onClick={find} /></header><div className="pane-b"><ThreadList on={on} open={setOn} /></div></div>
      <div className="pane"><Talk key={on} id={on} /></div>
    </div></section>
  );
}
function PersonSheet({ open }) {
  const app = useApp();
  const [q, setQ] = useState('');
  const list = PEOPLE.filter((p) => p.id !== app.me.id && `${p.name} ${p.role}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet title="Write to" full flush>
      <div style={{ padding: '0 16px 10px' }}><Find placeholder="Name or job" value={q} onChange={setQ} /></div>
      {list.map((p) => <Row key={p.id} lead={<Face p={p} />} title={p.name} sub={`${p.role}${here(p.id) ? ', here now' : ''}`} onClick={() => open(p.id)} />)}
    </Sheet>
  );
}

/* ---------------------------------------------------------------- thread */
function Voice({ m }) {
  const [on, set] = useState(false);
  return (
    <span className="vo"><button type="button" className="vo-p" aria-label={on ? 'Pause' : 'Play voice note'} onClick={() => set(!on)}>{on ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}</button>
      <span className={`vo-w ${on ? 'go' : ''}`}>{[6, 13, 20, 11, 17, 8, 15, 22, 12, 7, 18, 10, 14, 6, 19, 12, 8, 5].map((b, i) => <i key={i} style={{ height: b }} />)}</span><span className="t-sm muted num">0:{m.s}</span>
      <span className="vo-t">“{m.text}”</span></span>
  );
}
/** Made every morning on its own: who sold most, who packed most. */
function Best({ at }) {
  return (
    <div className="pp-best">
      <span className="t-sm muted b6">Yesterday&rsquo;s best · {at}</span>
      <div><Avatar name="Sana R." /><span className="grow"><b>Sana sold most</b><span className="t-sm muted">16 orders that were kept</span></span><Money v={61200} size={25} /></div>
      <div><Avatar name="Shazia B." /><span className="grow"><b>Shazia packed most</b><span className="t-sm muted">Nothing wrong in any box</span></span><span className="code" style={{ fontSize: 25 }}>47</span></div>
    </div>
  );
}
function SeenSheet({ n }) {
  const list = PEOPLE.filter((p) => p.st !== 'none');
  const yes = [...list].sort((a, b) => here(b.id) - here(a.id)).slice(0, n); const no = list.filter((p) => !yes.includes(p));
  return <Sheet title={`Seen by ${n} of ${list.length}`} flush>{no.length > 0 && <><div className="sec" style={{ padding: '0 16px' }}><h3 className="h">Not yet</h3></div>{no.map((p) => <Row key={p.id} lead={<Avatar name={p.name} />} title={p.name} sub={p.role} still />)}</>}<div className="sec" style={{ padding: '8px 16px 0' }}><h3 className="h">Seen</h3></div>{yes.map((p) => <Row key={p.id} lead={<Avatar name={p.name} />} title={p.name} sub={p.role} still />)}</Sheet>;
}
function Msg({ m, mine, team, reply, again }) {
  const app = useApp();
  const s = useShop();
  if (m.k === 'best') return <Best at={m.at} />;
  const who = first(m.by);
  const o = m.k === 'order' && s.orders.find((x) => x.id === m.o); const c = m.k === 'chat' && s.chats.find((x) => x.id === m.c);
  const menu = () => app.open(<ActionSheet title={`${mine ? 'You' : who}, ${m.at}`} items={[{ label: 'Reply', icon: CornerUpLeft, onClick: () => reply(m) }, { label: 'Copy', icon: Copy, onClick: () => app.toast('Copied') }, mine && team && { label: 'Who has seen it?', icon: CheckCheck, onClick: () => setTimeout(() => app.open(<SeenSheet n={m.seen || 1} />), 0) }]} />);
  return (
    <div className={`pp-m ${mine ? 'me' : ''} ${again ? 'again' : ''}`}>
      {!mine && team && <span className="pp-m-f">{!again && <Avatar name={person(m.by).name} size="s" />}</span>}
      <div className={`mw ${mine ? 'me' : ''} ${m.pop ? 'pop' : ''}`}>
        {!mine && team && !again && <span className="mwho">{who}</span>}
        <div className={`mb ${m.k === 'img' ? 'img' : ''}`}>
          {m.q && <span className="pp-q"><b>{m.q[0]}</b>{m.q[1]}</span>}
          {m.k === 'img' && <Pic p={prod(m.p)} ratio="4/3" round={10} style={{ width: 226 }} />}
          {m.k === 'voice' ? <Voice m={m} /> : <span>{m.t}</span>}
          <span className="mm">{m.at}{mine && !team && (m.tick === 'sent' ? <Check size={15} strokeWidth={2.6} /> : <CheckCheck size={16} strokeWidth={2.6} className={m.tick === 'read' ? 'c-move' : ''} />)}</span>
        </div>
        {o && <MiniOrder o={o} style={{ marginTop: 5, width: 286 }} />}
        {c && <button type="button" className="pp-share" onClick={() => app.go('chat', { id: c.id })}><Avatar name={c.name} ch={c.ch} /><span className="grow"><b className="b7">{c.name}</b><span className="t-sm muted cut" style={{ display: 'block' }}>“{c.last}”</span></span><span className="b7 t-sm">Take it</span></button>}
        {mine && team && <button type="button" className="pp-seen" onClick={() => app.open(<SeenSheet n={m.seen || 1} />)}><CheckCheck size={16} strokeWidth={2.6} className="c-move" />{m.seen ? `Seen by ${m.seen}` : 'Sent'}</button>}
      </div>
      <button type="button" className="pp-rp" aria-label={`Reply to ${mine ? 'your message' : who}`} onClick={() => reply(m)} onContextMenu={(e) => { e.preventDefault(); menu(); }}><CornerUpLeft size={18} /></button>
    </div>
  );
}
function Talk({ id = 'all' }) {
  const app = useApp();
  const s = useShop();
  const team = id === 'all'; const p = person(id); const me = app.me.id;
  const [msgs, setMsgs] = useState(() => (team ? TEAM_MSGS : (DMS[id]?.m || []).map(([by, t, at, tick]) => ({ by: by === 'me' ? me : by, t, at, tick }))));
  const [v, setV] = useState(''); const [q, setQ] = useState(null);
  const box = useRef(null); const ta = useRef(null);
  useLayoutEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [msgs.length]);
  const send = (x) => { const t = (x?.t ?? v).trim(); if (!t) return; setMsgs([...msgs, { by: me, t, at: '12:40', tick: 'sent', pop: true, q: q ? [q.by === me ? 'You' : first(q.by), q.t || 'Voice note'] : undefined, ...x }]); setV(''); setQ(null); };
  const reply = (m) => { setQ(m); ta.current?.focus(); };
  const tray = () => app.open(<ActionSheet title="Share with the team" items={[
    { label: 'An order', sub: 'They see where it is and can open it', icon: Package, onClick: () => setTimeout(() => app.open(<ShareSheet title="Share an order" rows={s.orders.filter((o) => o.lane === 'problem' || o.lane === 'confirm').map((o) => ({ id: o.id, t: `#${o.id} · ${o.name}`, s: o.say }))} pick={(x) => send({ k: 'order', o: x, t: 'Please look at this order' })} />), 0) },
    { label: 'A chat', sub: 'Someone else can take it', icon: MessageCircle, onClick: () => setTimeout(() => app.open(<ShareSheet title="Share a chat" rows={s.chats.filter((c) => c.unread).map((c) => ({ id: c.id, t: c.name, s: c.last }))} pick={(x) => send({ k: 'chat', c: x, t: 'Can someone take this chat?' })} />), 0) },
    { label: 'Photo', icon: Image }, { label: 'Camera', icon: Camera }, { label: 'File', icon: FileText },
  ]} />);
  const newAt = team ? TEAM_MSGS.length - 2 : -1;
  return (
    <>
      <header className="hd sub thd">
        {!app.wide && <button type="button" className="ib" aria-label="Back" onClick={app.back}><ChevronLeft size={27} /></button>}
        <button type="button" className="row g12 grow" style={{ minHeight: 48, paddingLeft: app.wide ? 12 : 0 }} onClick={() => (team ? app.open(<MembersSheet />) : app.go(app.role === 'owner' || app.role === 'hr' ? 'person' : 'teamchat', { id }))}>
          {team ? <TeamFace /> : <Face p={p} />}<span className="hd-t"><b>{team ? 'Whole team' : p.name}</b><span>{team ? `${PEOPLE.length} people, ${ONLINE.length} here now` : `${p.role}, ${here(id) ? 'here now' : 'away'}`}</span></span>
        </button>
        <IconBtn icon={Search} label="Search in this chat" />
      </header>
      <div className="msgs pp-msgs" ref={box}>
        <div className="mday">{msgs.length ? (team || !/day|Mon/.test(msgs[0].at) ? 'Today' : msgs[0].at.split(' ')[0]) : `Say hello to ${p?.name.split(' ')[0]}`}</div>
        {msgs.map((m, i) => [i === newAt && me !== m.by && <div key={`n${i}`} className="pp-new"><span>2 new</span></div>, <Msg key={i} m={m} mine={m.by === me} team={team} reply={reply} again={i > 0 && i !== newAt && msgs[i - 1].by === m.by && !m.q} />])}
      </div>
      <div className="cmp">
        {q && <div className="pp-rq"><CornerUpLeft size={18} /><span className="grow"><b>{q.by === me ? 'You' : first(q.by)}</b><span className="cut">{q.t || q.text}</span></span><button type="button" className="hit" aria-label="Cancel reply" onClick={() => setQ(null)}><X size={19} /></button></div>}
        <div className="cmp-r"><IconBtn icon={Plus} label="Share" size={26} onClick={tray} />
          <textarea ref={ta} rows={1} value={v} placeholder={team ? 'Message everyone' : `Message ${p.name.split(' ')[0]}`} aria-label="Message" onInput={(e) => { setV(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(132, e.target.scrollHeight)}px`; }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && app.wide) { e.preventDefault(); send(); } }} />
          {v.trim() ? <button type="button" className="snd" aria-label="Send" onClick={() => send()}><SendHorizontal size={22} /></button> : <IconBtn icon={Mic} label="Record a voice note" onClick={() => app.note('Voice recording')} />}</div>
      </div>
    </>
  );
}
function ShareSheet({ title, rows, pick }) {
  const app = useApp();
  return <Sheet title={title} flush>{rows.map((r) => <Row key={r.id} title={r.t} sub={r.s} onClick={() => { app.close(); pick(r.id); }} />)}</Sheet>;
}
function MembersSheet() {
  const app = useApp();
  const row = (p) => <Row key={p.id} lead={<Face p={p} />} title={p.id === app.me.id ? `${p.name} (you)` : p.name} sub={p.role} still={p.id === app.me.id} onClick={() => app.go('team-thread', { id: p.id })} />;
  const on = PEOPLE.filter((p) => here(p.id) || p.id === app.me.id);
  return <Sheet title="Whole team" sub={`${PEOPLE.length} people`} full flush><div className="sec" style={{ padding: '0 16px' }}><h3 className="h">Here now</h3></div>{on.map(row)}<div className="sec" style={{ padding: '8px 16px 0' }}><h3 className="h">Away</h3></div>{PEOPLE.filter((p) => !on.includes(p)).map(row)}</Sheet>;
}
export function TeamThread({ id = 'all' }) {
  const app = useApp();
  if (app.wide) return <TeamChat id={id} />;
  return <section className={`scr ${app.still ? '' : app.anim}`}><Talk id={id} /></section>;
}
