/* Agencies that bring us shops, and the defaults every shop starts with. */
import { useState } from 'react';
import { Copy, KeyRound, Mail, Plus, UserPlus } from 'lucide-react';
import { Avatar, Btn, Card, Empty, Field, KV, Link, Money, Note, Options, Row, SaveBar, Seg, Sheet, Slider, Tag, Tick, Toggle, fmt, useApp, useStamp } from '../../kit/index.jsx';
import { agenciesNow, earnedNow, shopsNow, useAdm } from './state.js';
import { AdminScreen, State, Two, addUp, Sum } from './frame.jsx';

const owed = (e, id) => e.filter((x) => x.ag === id && !x.out).reduce((a, x) => a + x.v, 0);

/* ---------------------------------------------------------------- all of them */
function YesSheet({ a }) {
  const app = useApp(); const { put } = useAdm(); const [p, set] = useState(a.pct);
  const go = () => { app.close(); put('ag', `%${a.id}`, p); put('ag', `#${a.id}`, 'live'); app.toast(`${a.name} is in, ${a.who.split(' ')[0]} gets an email`, { undo: () => put('ag', `#${a.id}`, undefined) }); };
  return (
    <Sheet title={`Welcome ${a.name}`} foot={<Btn kind="go" full onClick={go}>Take them with {p} percent</Btn>}>
      <Slider label="Their part of every bill" v={p} set={set} min={5} max={40} step={5} fmt={(v) => `${v}%`} hint={`A shop on Growth pays Rs 15,000, they get Rs ${fmt(150 * p)} a month`} />
      <p className="muted">They get their own page with a link for new shops. Only you can switch a shop on.</p>
    </Sheet>
  );
}
function NoSheet({ a }) {
  const app = useApp(); const { put } = useAdm(); const [t, set] = useState('Thank you for writing. Right now we only take agencies that already run an online shop.');
  return <Sheet title={`Say no to ${a.name}`} foot={<Btn kind="ink" full onClick={() => { app.close(); put('ag', `#${a.id}`, 'no'); app.toast('Your answer is on its way', { undo: () => put('ag', `#${a.id}`, undefined) }); }}>Send to {a.who.split(' ')[0]}</Btn>}><Field label="What she will read" area value={t} onChange={set} /></Sheet>;
}
function NewAgency() {
  const app = useApp(); const [n, setN] = useState(''); const [e, setE] = useState(''); const [p, setP] = useState(15);
  return <Sheet title="Invite an agency" foot={<Btn kind="ink" full disabled={!n || !e.includes('@')} onClick={() => { app.close(); app.toast(`Invitation sent to ${e}`); }}>{!n ? 'Type the name' : !e.includes('@') ? 'Type the email' : 'Send the invitation'}</Btn>}><Field label="Name of the agency" value={n} onChange={setN} /><Field label="Email" type="email" value={e} onChange={setE} /><Slider label="Their part of every bill" v={p} set={setP} min={5} max={40} step={5} fmt={(v) => `${v}%`} /></Sheet>;
}
export function Agencies() {
  const app = useApp(); const { m } = useAdm(); const list = agenciesNow(m); const e = earnedNow(m); const shops = shopsNow(m); const fresh = list.filter((a) => a.st === 'new'); const live = list.filter((a) => a.st === 'live' || a.st === 'off');
  const sum = live.reduce((a, x) => a + owed(e, x.id), 0); const open = (a) => app.go('admin-agency', { id: a.id }, { push: true });
  return (
    <AdminScreen title="Agencies" sub={sum ? `We owe them Rs ${fmt(sum)}` : 'Everybody is paid'} foot={<Btn kind="ink" full icon={Plus} onClick={() => app.open(<NewAgency />)}>Invite an agency</Btn>}>
      <div className="w12">
        {fresh.map((a) => <section key={a.id} className="card adm-letter"><Tag tone="move">Wants to join</Tag><h2>{a.name}</h2><blockquote>{a.says}</blockquote><p className="muted">{a.who}, {a.city}. {a.at}.<br />{a.site}</p><Two><Btn grow onClick={() => app.open(<NoSheet a={a} />)}>Say no</Btn><Btn grow kind="go" onClick={() => app.open(<YesSheet a={a} />)}>Take them</Btn></Two></section>)}
        <div className="stack">{live.map((a) => { const mine = shops.filter((s) => s.ag === a.id); const o = owed(e, a.id); return (
          <button type="button" key={a.id} className="card adm-ag" onClick={() => open(a)}><span className="row g12"><Avatar name={a.name} /><span className="grow"><b>{a.name}</b><small>{a.st === 'off' ? 'Switched off' : `${a.city}, gets ${a.pct}%`}</small></span><span className="r"><Money v={o} size={28} /><small>{o ? 'to pay' : 'all paid'}</small></span></span>
            <ul>{mine.map((s) => <li key={s.id}><span>{s.name}</span><State s={s} /></li>)}{!mine.length && <li className="muted">No shops yet</li>}</ul></button>
        ); })}</div>
      </div>
    </AdminScreen>
  );
}

/* --------------------------------------------------------------------- one */
function PaySheet({ rows, a, done }) {
  const app = useApp(); const { put } = useAdm(); const [ref, set] = useState(''); const v = rows.reduce((x, r) => x + r.v, 0);
  return <Sheet title={`Pay ${a.name}`} sub={`${rows.length} bills of their shops`} foot={<Btn kind="go" full disabled={!ref} onClick={() => { app.close(); rows.forEach((r) => put('out', r.id, '16 Dec')); done(); app.toast(`Rs ${fmt(v)} noted as paid`, { undo: () => rows.forEach((r) => put('out', r.id, undefined)) }); }}>{ref ? `Rs ${fmt(v)} is sent` : 'Type the number of the transfer'}</Btn>}>
    <p>Send <b>Rs {fmt(v)}</b> from your bank first, then note it here. {a.who.split(' ')[0]} sees it on his page at once.</p><Field label="Number of the transfer" value={ref} onChange={set} placeholder="As your bank shows it" /></Sheet>;
}
export function Agency({ id = 'north' }) {
  const app = useApp(); const { m, put } = useAdm(); const list = agenciesNow(m); const a = list.find((x) => x.id === id) || list[1]; const e = earnedNow(m).filter((x) => x.ag === a.id); const shops = shopsNow(m); const mine = shops.filter((s) => s.ag === a.id);
  const open = e.filter((x) => !x.out); const old = e.filter((x) => x.out); const [off, setOff] = useState({}); const rows = open.filter((x) => !off[x.id]); const v = rows.reduce((s, r) => s + r.v, 0); const [stamp, hit] = useStamp();
  const [pct, setPct] = useState(a.pct); const name = (x) => shops.find((s) => s.id === x)?.name || 'A deleted shop'; const first = a.who.split(' ')[0];
  const flip = () => { const was = a.st; put('ag', `#${a.id}`, was === 'off' ? 'live' : 'off'); app.toast(was === 'off' ? `${a.name} can sign in again` : `${a.name} cannot sign in. Its shops go on`, { undo: () => put('ag', `#${a.id}`, was) }); };
  return (
    <AdminScreen up="admin-agencies" title={a.name} sub={`${a.city}, with us since ${a.since || 'today'}`} foot={open.length ? <Btn kind="go" full disabled={!rows.length} onClick={() => app.open(<PaySheet rows={rows} a={a} done={() => hit('Paid')} />)}>{rows.length ? `Pay Rs ${fmt(v)}` : 'Pick a bill'}</Btn> : null}>
      {stamp}<div className="w21"><div className="stack">
        {a.st === 'off' && <Note tone="stop">Switched off. Nobody at {a.name} can sign in.</Note>}
        <Card title="What we owe them" sub={`${a.pct}% of every bill their shops paid`} pad={false}>
          {open.map((x) => <div key={x.id} className="adm-earn"><Tick on={!off[x.id]} set={(on) => setOff((o) => ({ ...o, [x.id]: !on }))} label={`Pay for ${name(x.shop)}`} /><span className="grow"><b>{name(x.shop)}</b><small>paid Rs {fmt(x.bill)} on {x.at}</small></span><Money v={x.v} size={23} /></div>)}
          {!open.length && <Empty icon={Mail} title="Everything is paid">The next one comes when a shop pays its bill.</Empty>}
          {open.length > 0 && <div className="adm-foot"><span>{rows.length} of {open.length} picked</span><Money v={v} size={30} /></div>}
        </Card>
        <Card title="Shops they brought" pad={false}>{mine.map((s) => <Row key={s.id} title={s.name} sub={<State s={s} />} val={s.plan} onClick={() => app.go('admin-client', { id: s.id }, { push: true })} />)}{!mine.length && <p className="adm-hint">None yet.</p>}</Card>
        {old.length > 0 && <Card title="Paid before" pad={false}>{old.map((x) => <Row key={x.id} still title={name(x.shop)} sub={`Sent on ${x.out}`} val={<Money v={x.v} size={20} />} />)}</Card>}
      </div>
      <div className="stack">
        <Card title="People who sign in" link={<Link icon={UserPlus} onClick={() => app.toast('Invitation is ready, type an email on their page')}>Add</Link>} pad={false}>
          <Row lead={<Avatar name={a.who} />} title={a.who} sub={a.mail} wrap still />
          <div className="p16"><Btn size="sm" icon={KeyRound} onClick={() => app.toast(`${first} gets an email with a new password`)}>New password for {first}</Btn></div></Card>
        <Card title="Their part"><Slider label="Percent of every bill" v={pct} set={setPct} min={5} max={40} step={5} fmt={(x) => `${x}%`} hint="Counts for bills that are paid from now on" />
          {pct !== a.pct && <div className="mt12"><Btn kind="ink" full onClick={() => { const was = a.pct; put('ag', `%${a.id}`, pct); app.toast(`${a.name} gets ${pct}% now`, { undo: () => { put('ag', `%${a.id}`, was); setPct(was); } }); }}>Change to {pct}%</Btn></div>}</Card>
        <Card><KV rows={[['Link for new shops', <button type="button" key="l" className="inl row g4" onClick={() => app.toast('Link copied')}>{a.code || a.id}<Copy size={15} /></button>], ['Bills so far', <Sum key="s" o={addUp(e, (x) => x.bill)} size={19} />], ['Earned so far', <Sum key="e" o={addUp(e, (x) => x.v)} size={19} />]]} />
          <div className="mt8"><Btn kind={a.st === 'off' ? 'line' : 'stop'} full onClick={flip}>{a.st === 'off' ? 'Switch on again' : 'Switch this agency off'}</Btn></div></Card>
      </div></div>
    </AdminScreen>
  );
}

/* ---------------------------------------------------------------- defaults */
export function Defaults() {
  const app = useApp(); const { m, set } = useAdm(); const [d, setD] = useState({ ads: true, back: 10, ...m.set }); const base = { ads: true, back: 10, ...m.set }; const ch = (k, v) => setD((x) => ({ ...x, [k]: v })); const dirty = JSON.stringify(d) !== JSON.stringify(base); const own = Object.values(m.limit).filter(Boolean).length;
  return (
    <AdminScreen title="Defaults" sub="Every shop follows these, until you say otherwise" foot={dirty ? <SaveBar dirty onDrop={() => setD(base)} onSave={() => { const was = m.set; set({ set: d }); app.toast('Saved for all shops', { undo: () => { set({ set: was }); setD({ ads: true, back: 10, ...was }); } }); }} /> : null}>
      <div className="w2 adm-def">
        <Card title="A shop has used up its plan"><Options value={d.full} onChange={(v) => ch('full', v)} options={[{ id: 'warn', label: 'Warn, but go on', sub: 'The owner sees a note at 90, 99 and 100 percent' }, { id: 'stop', label: 'Stop new ones', sub: 'No new contact or template until there is room. Chats go on' }]} />{own > 0 && <p className="t-sm muted mt8">{own} {own === 1 ? 'shop has its' : 'shops have their'} own limits.</p>}</Card>
        <Card title="A bill is not paid"><Slider label="Pause the shop after" v={d.back} set={(v) => ch('back', v)} min={3} max={21} fmt={(v) => `${v} days`} hint="Counted from the day it was made. Nothing is ever deleted" /></Card>
        <Card title="Who writes for the AI"><Options value={d.ai} onChange={(v) => ch('ai', v)} options={[{ id: 'claude', label: 'Claude', sub: 'From Anthropic' }, { id: 'gpt', label: 'GPT', sub: 'From OpenAI' }]} /><p className="t-sm muted mt8">A job with its own model on the <button type="button" className="inl" onClick={() => app.go('admin-ai', {}, { replace: true })}>AI page</button> stays as it is.</p></Card>
        <Card title="New shops start with"><Options value={d.tier} onChange={(v) => ch('tier', v)} options={[{ id: 'fast', label: 'Fast answers', sub: 'About Rs 2 each, good for most chats' }, { id: 'smart', label: 'Careful answers', sub: 'About Rs 7 each, better with long questions' }]} /></Card>
        <Card title="Tracking pages" pad={false}><Toggle title="Show our ads" sub="On the page where a buyer follows a parcel" on={d.ads} set={(v) => ch('ads', v)} /></Card>
        <Card title="Colours of the control room"><Seg value={d.colour} onChange={(v) => ch('colour', v)} items={[{ id: 'device', label: 'Like my phone' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }]} /></Card>
      </div>
    </AdminScreen>
  );
}
