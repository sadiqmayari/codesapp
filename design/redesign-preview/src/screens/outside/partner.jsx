/* The agency portal: whose shop needs help, what the agency has earned, and
   who works there. Three tabs, its own frame. */
import { useState } from 'react';
import { Banknote, ChevronLeft, Copy, Download, ExternalLink, Lock, MessageCircle, Store, UserPlus, Users } from 'lucide-react';
import { Avatar, Btn, Card, Checks, Chips, ConfirmSheet, Empty, Field, IconBtn, KV, Link, Logo, Meter, Money, Note, Row, Search, Sheet, Tag, WaBubble, fmt, useApp } from '../../kit/index.jsx';
import { Password, States, cx } from './frame.jsx';
import { AGENCY, EARN, SHOPS, TEAM, shop, sum } from './partner-data.js';

const TABS = [['partner', 'Shops', Store], ['partner-money', 'Earnings', Banknote], ['partner-team', 'People', Users]];

function Portal({ tab, title, back, actions, foot, children }) {
  const app = useApp();
  const at = TABS.findIndex(([id]) => id === tab);
  return (
    <section className={cx('scr ou ou-pt', app.still ? '' : app.anim)}>
      {app.wide ? (
        <header className="ou-pt-top"><button type="button" className="ou-home" aria-label="All shops" onClick={() => app.go('partner')}><Logo size={20} /></button>
          <nav className="ou-pt-nav" aria-label="Main">{TABS.map(([id, t], i) => <button type="button" key={id} aria-current={i === at ? 'page' : undefined} onClick={() => app.go(id)}>{t}</button>)}</nav>
          <span className="grow" /><b>{AGENCY.name}</b></header>
      ) : <header className="ou-pt-top">{back && <button type="button" className="ib" aria-label="Back" style={{ marginLeft: -12 }} onClick={() => app.go('partner')}><ChevronLeft size={27} /></button>}<h1 className="cut">{title}</h1>{actions}</header>}
      <div className="bd" data-scroll>
        {app.wide && back && <button type="button" className="lk" style={{ alignSelf: 'flex-start', marginLeft: -10, fontSize: 19 }} onClick={() => app.go('partner')}><ChevronLeft size={21} /> <span className="muted">All shops /</span> {title}</button>}
        {children}
      </div>
      {!app.wide && foot && <div className="ft">{foot}</div>}
      {!app.wide && <nav className="bar" aria-label="Main"><span className="bar-stop" style={{ left: `${((at + 0.5) * 100) / 3}%` }} />{TABS.map(([id, t, I], i) => <button type="button" key={id} aria-current={i === at ? 'page' : undefined} onClick={() => app.go(id)}><I size={23} strokeWidth={i === at ? 2.5 : 2} /><span>{t}</span></button>)}</nav>}
    </section>
  );
}

const copy = (app) => app.toast('Link copied');
const LinkBox = () => { const app = useApp(); return <div className="ou-link"><span>{AGENCY.link.replace('/', '/​')}</span><Btn size="sm" kind="ink" icon={Copy} onClick={() => copy(app)}>Copy</Btn></div>; };
function InviteSheet() {
  const app = useApp();
  return (
    <Sheet title="Invite a shop" sub="Whoever signs up with your link is your client" foot={<Btn kind="go" grow icon={MessageCircle} onClick={() => { app.close(); app.toast('WhatsApp opens with the message ready'); }}>Send on WhatsApp</Btn>}>
      <LinkBox />
      <WaBubble body={`Salam! This is ${AGENCY.me.split(' ')[0]} from ${AGENCY.name}. Create your shop on CodesApp with this link and I will set it up with you:\n${AGENCY.link.replace('/', '/​')}`} />
    </Sheet>
  );
}

/** Orders of the last 14 days. A day without any is red. */
export const Strip = ({ v }) => { const m = Math.max(...v, 1); return <span className="ou-spark" role="img" aria-label={`Orders a day, last 14 days: ${v.join(', ')}`}>{v.map((x, i) => <i key={i} className={x ? '' : 'z'} style={{ height: `${Math.max(7, (x / m) * 100)}%` }} />)}</span>; };

/* ----------------------------------------------------------------- shops */
export function Partner({ empty }) {
  const app = useApp();
  const [st, set] = useState(empty ? 'new' : 'all');
  const [f, setF] = useState('all'); const [q, setQ] = useState('');
  const [asked, ask] = useState([]);
  const invite = () => app.open(<InviteSheet />);
  const needs = (s) => s.tone && !asked.includes(s.id);
  const n = SHOPS.filter(needs).length;
  const states = <States value={st} onChange={set} items={[['all', 'Six shops'], ['new', 'First day']]} />;
  const btn = <Btn kind="go" full={!app.wide} icon={UserPlus} onClick={invite}>Invite a shop</Btn>;
  if (st === 'new') return (
    <Portal tab="partner" title={AGENCY.name} foot={btn}>
      <div className="ou-sum">Bring your first shop<small>Send your link to a client. When they sign up with it, their shop appears here.</small></div>
      <div className="w2"><Card title="Your link"><LinkBox />{app.wide && <div className="mt12">{btn}</div>}</Card>
        <Card title="Your first steps"><Checks items={[{ t: 'Your agency is open', s: 'Today', done: true }, { t: 'Send your link to a client', s: 'On WhatsApp or by email', now: true }, { t: 'Add the people you work with', s: 'They see the same shops', action: <Btn size="sm" to="partner-team">Add people</Btn> }, { t: 'Your first client is open', s: 'CodesApp looks at each new shop within one working day' }]} /></Card></div>{states}
    </Portal>
  );
  const list = SHOPS.filter((s) => (f === 'all' || (f === 'need' ? needs(s) : f === 'fresh' ? s.fresh : !needs(s) && !s.fresh)) && s.name.toLowerCase().includes(q.toLowerCase()));
  const act = (s) => { if (s.id === 'kettle') { app.go('partner-client', { id: s.id }); return; } ask((x) => [...x, s.id]); app.toast(`Message to ${s.owner.split(' ')[0]} is ready in WhatsApp`, { undo: () => ask((x) => x.filter((y) => y !== s.id)) }); };
  return (
    <Portal tab="partner" title={AGENCY.name} foot={btn}>
      <div className="row between top"><div className="ou-sum">{n ? `${n} of ${SHOPS.length} shops need you` : 'All your shops are fine'}<small>{n ? 'The most urgent one is first.' : 'You have written to everybody who needed you today.'}</small></div>{app.wide && <div style={{ paddingTop: 12 }}>{btn}</div>}</div>
      <div className="ou-flt"><Chips value={f} onChange={setF} items={[{ id: 'all', label: 'All', n: SHOPS.length }, { id: 'need', label: 'Need you', n }, { id: 'fine', label: 'Fine', n: SHOPS.filter((s) => !needs(s) && !s.fresh).length }, { id: 'fresh', label: 'New', n: 1 }]} />
        {app.wide && <div style={{ width: 320 }}><Search placeholder="Find a shop" value={q} onChange={setQ} /></div>}</div>
      <Card pad={false}>{list.map((s) => {
        const on = needs(s);
        return (
          <div key={s.id} className={cx('ou-cl', on && (s.tone === 'stop' ? 'bad' : 'care'))}>
            <button type="button" style={{ minHeight: 48, textAlign: 'left' }} onClick={() => app.go('partner-client', { id: s.id })}><b className="nm">{s.name}</b><span className="why" style={{ display: 'block' }}>{asked.includes(s.id) ? `You wrote to ${s.owner.split(' ')[0]} just now` : s.why}</span></button>
            {s.orders.length ? <Strip v={s.orders} /> : <Tag tone="wait">Waiting</Tag>}
            {app.wide && <span className="t-sm muted">{s.p.name} plan</span>}
            {on ? <div className="ou-act"><Btn size="sm" kind={s.id === SHOPS[0].id ? 'ink' : 'line'} onClick={() => act(s)}>{s.act}</Btn></div> : app.wide ? <Link to="partner-client" p={{ id: s.id }}>Open</Link> : null}
          </div>
        );
      })}{!list.length && <Empty title="No shop here">Nothing matches what you picked.</Empty>}</Card>
      <p className="t-sm muted" style={{ padding: '0 4px' }}>The small bars are orders a day, over the last 14 days.</p>
      {states}
    </Portal>
  );
}

/* -------------------------------------------------------------- one shop */
export function PartnerClient({ id = 'kettle' }) {
  const app = useApp(); const s = shop(id);
  const [fixed, fix] = useState(false);
  const first = s.owner.split(' ')[0];
  const ready = s.open && !s.fresh;
  const help = !!s.act && !fixed; const open = <Btn kind={ready && !help ? 'go' : 'line'} full={!app.wide} disabled={!ready} icon={ready ? ExternalLink : Lock} onClick={() => app.toast(`${s.name} opens in a new tab. What you do there is written in its history`)}>{s.fresh ? 'Not open yet' : ready ? `Open ${s.name}` : `${first} switched your access off`}</Btn>;
  /* what is broken comes first, going into the shop second */
  const act = help && <Btn kind="go" full={!app.wide} onClick={() => { if (s.id === 'kettle') { fix(true); app.toast('The link to connect again is ready in WhatsApp', { undo: () => fix(false) }); } else app.toast(`Message to ${first} is ready in WhatsApp`); }}>{s.act}</Btn>;
  const links = [['WhatsApp', 'Messages and confirmations'], ['Online shop', 'Orders and products'], ['Couriers', 'Booking and tracking']];
  const bills = EARN.flatMap((m) => m.rows.filter((r) => r.id === s.id).map((r) => ({ ...r, month: m.month, ref: m.ref })));
  const total = s.orders.reduce((a, x) => a + x, 0);
  return (
    <Portal tab="partner" title={s.name} back actions={<IconBtn icon={MessageCircle} label={`Write to ${first}`} onClick={() => app.toast(`WhatsApp opens: ${s.owner}`)} />} foot={act || open}>
      <div className="row between top"><div className={cx('ou-sum', s.tone === 'stop' && !fixed && 'c-stop', s.tone === 'wait' && 'c-wait')}>
        {s.fresh ? 'Waiting to be opened' : fixed ? 'Asked. Waiting for Sarah' : s.off.length ? 'WhatsApp is cut off' : s.late ? 'A bill is late' : s.tone ? 'No orders for 3 days' : 'All is well'}<small>{fixed ? 'Sarah has to sign in to Facebook herself. You can do it together on the phone.' : s.say}</small></div>
        {app.wide && <div className="row g12" style={{ paddingTop: 14, flex: 'none' }}><Btn icon={MessageCircle} onClick={() => app.toast(`WhatsApp opens: ${s.owner}`)}>Write to {first}</Btn>{open}{act}</div>}</div>
      {help && !app.wide && <div>{open}</div>}
      <div className="w2">
        <div className="stack">
          {!s.fresh && <Card title={`${total} orders in 14 days`}><div className="ou-days">{s.orders.map((x, i) => <span key={i}><i className={x ? '' : 'z'} style={{ height: `${Math.max(3, (x / Math.max(...s.orders)) * 84)}px` }} /><b>{i + 3}</b></span>)}</div><p className="t-sm muted mt8">3 to 16 December. Today is not over yet.</p></Card>}
          <Card title="Connected" pad={false}>{links.map(([t, x]) => { const bad = s.off.includes(t); return <Row key={t} still title={t} sub={bad ? (s.fresh ? 'Not connected yet' : 'Lost yesterday at 18:20') : x} trail={<Tag tone={bad ? (s.fresh ? 'wait' : 'stop') : 'go'}>{bad ? (s.fresh ? 'Later' : 'Lost') : 'Working'}</Tag>} />; })}</Card>
        </div>
        <div className="stack">
          <Card title={`${s.p.name} plan`} sub={`Rs ${fmt(s.p.price)} a month, sample price`}>
            <div className="stack" style={{ gap: 14 }}>{[['Contacts', s.contacts, s.p.contacts], ['People', s.people, s.p.people], ['Templates', s.templates, s.p.templates]].map(([t, v, m]) => <div key={t}><div className="row between" style={{ marginBottom: 5 }}><span>{t}</span><span className="muted"><b className="code" style={{ fontSize: 20, color: 'var(--ink)' }}>{fmt(v)}</b> of {fmt(m)}</span></div><Meter v={(v / m) * 100} tone={v / m > 0.8 ? 'wait' : undefined} /></div>)}</div>
            <div className="mt16"><KV rows={[['Messages this month', fmt(s.sent)], ['Answers by AI', fmt(s.ai)], ['Last seen', s.seen]]} /></div></Card>
          <Card title="Bills, and your part" pad={false}>{bills.length ? bills.map((b) => <Row key={b.month} still title={`${b.month}, Rs ${fmt(b.bill)}`} sub={b.st === 'open' ? 'Due 14 Dec, not paid' : b.st === 'void' ? 'Bill was cancelled' : `Paid ${b.at}`} trail={<Earned r={b} />} />) : <p className="muted" style={{ padding: '4px 16px 18px' }}>The first bill comes when the shop is opened.</p>}</Card>
        </div>
      </div>
      {!s.open && !s.fresh && <Note icon={Lock}>You still see this page and your earnings. To work in the shop, ask {first} to switch on “Let your agency open this workspace” in the settings.</Note>}
    </Portal>
  );
}
const WORD = { owed: ['Owed to you', 'move'], paid: ['Paid to you', 'go'], open: ['After they pay', 'wait'], void: ['Cancelled', undefined] };
const Earned = ({ r }) => <span className="r" style={{ display: 'grid', justifyItems: 'end', gap: 4 }}><span style={r.st === 'void' ? { textDecoration: 'line-through', color: 'var(--muted)' } : null}><Money v={r.v} size={22} /></span><Tag tone={WORD[r.st][1]}>{WORD[r.st][0]}</Tag></span>;

/* -------------------------------------------------------------- earnings */
export function PartnerMoney() {
  const app = useApp(); const [f, set] = useState('all');
  const csv = () => app.note('Download as a table');
  const months = EARN.map((m) => ({ ...m, rows: m.rows.filter((r) => f === 'all' || r.st === f) })).filter((m) => m.rows.length);
  return (
    <Portal tab="partner-money" title="Earnings" actions={<IconBtn icon={Download} label="Download as a table" onClick={csv} />}>
      <div className="row between top"><div><p className="muted b6" style={{ padding: '2px 4px 4px' }}>CodesApp owes you</p><Money v={sum('owed')} size={app.wide ? 92 : 70} /><p className="muted" style={{ padding: '8px 4px 0', maxWidth: '36em', lineHeight: 1.45 }}>From {EARN[0].rows.filter((r) => r.st === 'owed').length} bills your clients paid in December. Rs{'\u00a0'}{fmt(sum('paid'))} was paid to you before.</p></div>{app.wide && <Btn icon={Download} onClick={csv}>Download as a table</Btn>}</div>
      <Chips value={f} onChange={set} items={[{ id: 'all', label: 'All' }, { id: 'owed', label: 'Owed to you' }, { id: 'paid', label: 'Paid to you' }, { id: 'open', label: 'After they pay' }]} />
      <div className="stack">{months.map((m) => {
        const t = m.rows.filter((r) => r.st === 'owed' || r.st === 'paid').reduce((a, r) => a + r.v, 0);
        return <Card key={m.month} title={m.month} sub={m.paid ? `Sent to your bank on ${m.paid}, reference ${m.ref}` : 'Not sent yet'} link={<span style={{ paddingRight: 10 }}><Money v={t} size={30} /></span>} pad={false}>
          {m.rows.map((r) => <Row key={r.id} lead={app.wide ? <Avatar name={r.s.name} /> : undefined} title={r.s.name} sub={r.st === 'open' ? `Bill of Rs ${fmt(r.bill)} not paid yet` : r.st === 'void' ? 'The bill was cancelled' : `Paid Rs ${fmt(r.bill)} on ${r.at}`} trail={<Earned r={r} />} to="partner-client" p={{ id: r.id }} />)}</Card>;
      })}</div>
      <Note>You earn on a bill once the client has paid it. Your share is what you agreed with CodesApp. All amounts here are samples.</Note>
    </Portal>
  );
}

/* ---------------------------------------------------------------- people */
function AddPerson({ onAdd }) {
  const app = useApp();
  const [f, set] = useState({ name: '', mail: '' }); const [done, finish] = useState(false);
  const miss = !f.name.trim() ? 'Type a name' : !/^\S+@\S+\.\S+$/.test(f.mail) ? 'Type an email' : '';
  if (done) return (
    <Sheet title={`${f.name.split(' ')[0]} can sign in`} foot={<Btn kind="go" grow icon={Copy} onClick={() => { app.close(); app.toast('Sign in details copied'); }}>Copy and close</Btn>}>
      <p>Send this to {f.name.split(' ')[0]}. The password is shown only now.</p>
      <div className="ou-mail"><KV rows={[['Page', 'apps.codentra.pk/partner'], ['Email', f.mail], ['Password', 'kite-lamp-4471']]} /></div>
    </Sheet>
  );
  return (
    <Sheet title="Add a person" foot={<Btn kind="go" grow disabled={!!miss} onClick={() => { onAdd({ id: f.mail, ...f, role: 'Member', seen: 'Not yet' }); finish(true); }}>{miss || `Add ${f.name.split(' ')[0]}`}</Btn>}>
      <Field label="Name" value={f.name} onChange={(v) => set((x) => ({ ...x, name: v }))} /><Field label="Email" type="email" mode="email" value={f.mail} onChange={(v) => set((x) => ({ ...x, mail: v }))} />
      <Note>They see all your shops and what you earn, and can open a shop where the owner allows it.</Note>
    </Sheet>
  );
}
function MyPassword() {
  const app = useApp(); const [a, setA] = useState(''); const [b, setB] = useState('');
  const miss = !a ? 'Type the old password' : b.length < 8 ? 'At least 8 characters' : '';
  return <Sheet title="Change your password" foot={<Btn kind="go" grow disabled={!!miss} onClick={() => { app.close(); app.toast('Saved. Your other phones and laptops are signed out'); }}>{miss || 'Save new password'}</Btn>}><Password label="Old password" value={a} onChange={setA} /><Password label="New password" value={b} onChange={setB} auto="new-password" /></Sheet>;
}
export function PartnerTeam() {
  const app = useApp(); const [list, set] = useState(TEAM);
  const add = () => app.open(<AddPerson onAdd={(p) => set((x) => [...x, p])} />);
  const drop = (p) => app.open(<ConfirmSheet title={`Remove ${p.name}?`} yes={`Remove ${p.name.split(' ')[0]}`} no="Keep" onYes={() => { set((x) => x.filter((y) => y.id !== p.id)); app.toast(`${p.name} cannot sign in any more`); }}>{p.name} is signed out at once. To come back, you add them again and they get a new password.</ConfirmSheet>);
  const reset = (p) => app.toast(`New password for ${p.name}: plum-road-2086`);
  return (
    <Portal tab="partner-team" title="People" foot={<Btn kind="go" full icon={UserPlus} onClick={add}>Add a person</Btn>}>
      <div className="row between top"><div className="ou-sum">{list.length} people at {AGENCY.name}<small>All of them see your shops and earnings. Only the owner adds and removes people.</small></div>{app.wide && <div style={{ paddingTop: 12, flex: 'none' }}><Btn kind="go" icon={UserPlus} onClick={add}>Add a person</Btn></div>}</div>
      <div className="w21">
        <Card pad={false}>{list.map((p) => (
          <div key={p.id} className="ou-per"><Avatar name={p.name} /><span className="grow"><b>{p.name}{p.id === 'rida' && ', you'}</b><span className="t-sm muted cut" style={{ display: 'block' }}>{p.mail}</span><span className="t-sm muted">{p.role}, {p.seen === 'Now' ? 'here now' : p.seen === 'Not yet' ? 'has not signed in yet' : `last here ${p.seen}`}</span></span>
            {p.role !== 'Owner' && <span className="ou-per-a"><button type="button" className="lk" onClick={() => reset(p)}>New password</button><button type="button" className="lk c-stop" onClick={() => drop(p)}>Remove</button></span>}</div>
        ))}</Card>
        <Card title="Your sign in" pad={false}><Row title="Change your password" onClick={() => app.open(<MyPassword />)} /><Row title="Sign out" sub={AGENCY.mail} to="partner-login" /></Card>
      </div>
    </Portal>
  );
}
