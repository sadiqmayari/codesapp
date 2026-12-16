/* One shop, examined: what beats, what does not, what it pays, what it may use. */
import { useState } from 'react';
import { CirclePause, Clock, Copy, ExternalLink, Handshake, MoreVertical, Phone, Plus, Trash2 } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Card, Columns, IconBtn, KV, Link, Meter, Money, Note, Row, Seg, Stepper, Switch, Tabs, Tag, Toggle, fmt, useApp } from '../../kit/index.jsx';
import { BILLS, DAYS, LOG, pulse } from './data.js';
import { agenciesNow, billsNow, planOf, shopsNow, useAdm } from './state.js';
import { AdminScreen, Two, cx } from './frame.jsx';
import { RunawaySheet, Silence } from './home.jsx';
import { AgencySheet, CapSheet, DeleteSheet, LimitSheet, OneBillSheet, OpenSheet, PlanSheet, TimeSheet } from './shop-sheets.jsx';
import { LogLine } from './audit.jsx';

/* -------------------------------------------------------- parts of the app */
const PARTS = [
  ['Sell', [['couriers', 'Couriers', 'Book, track, load sheets, returns'], ['pack', 'Pack station', 'Scan and pack'], ['stock', 'Stock', 'Counts, purchases, costs'], ['tickets', 'Tickets', 'Complaints and replacements']]],
  ['Chat', [['meta', 'Facebook and Instagram chats', ''], ['comments', 'Comments', 'TikTok, YouTube, Facebook, Instagram'], ['calls', 'WhatsApp calls', '']]],
  ['Marketing', [['ads', 'Ads', 'What each ad brings back', 'Ads'], ['adspub', 'Change ads from CodesApp', 'Budgets and new ads', 'Ads', 'ads'], ['content', 'Content', ''], ['posts', 'Publish posts', ''], ['pr', 'Creators', 'Parcels to influencers'], ['lab', 'Growth Lab', 'The AI marketing team', 'Growth Lab']]],
  ['Team and money', [['time', 'Attendance', ''], ['pay', 'Payroll', 'Salaries and payslips', 'Payroll', 'time'], ['comm', 'Commissions', ''], ['board', 'Performance', 'Points, contests, targets'], ['pnl', 'Profit and loss', '']]],
];
const fromPlan = (plan, key, need) => (need ? plan.has.includes(need) : plan.id !== 'start' || ['couriers', 'tickets', 'meta', 'time'].includes(key));

/** The switches follow the plan until you touch them. */
function Parts({ s }) {
  const { m, put } = useAdm(); const app = useApp(); const mods = m.mods[s.id] || {}; const plan = planOf(m, s.planId); const [seats, setSeats] = useState(3); const [ads, setAds] = useState(true);
  const val = (k, need) => mods[k] ?? fromPlan(plan, k, need);
  const set = (k, v) => put('mods', s.id, { ...mods, [k]: v });
  return (
    <div className="w2">{PARTS.map(([g, list]) => (
      <Card key={g} title={g} pad={false}>{list.map(([k, t, sub, need, parent]) => {
        const off = parent && !val(parent, need); const on = !off && val(k, need); const own = mods[k] != null && mods[k] !== fromPlan(plan, k, need);
        return (
          <div key={k} className="adm-part"><div className="grow"><b>{t}</b><small>{off ? `Needs ${list.find((x) => x[0] === parent)[1]}` : own ? 'Only for this shop' : sub || (on ? `In ${s.plan}` : `Not in ${s.plan}`)}</small>
            {own && <Link onClick={() => set(k, undefined)}>Follow the plan again</Link>}
            {k === 'calls' && on && <div className="row g12 mt8"><Stepper v={seats} set={setSeats} min={1} max={20} /><span className="t-sm muted">people can call</span></div>}</div>
          <Switch on={on} label={t} set={(v) => (off ? app.toast(`Switch on ${list.find((x) => x[0] === parent)[1]} first`) : set(k, v))} /></div>
        );
      })}</Card>
    ))}
      <Card title="Small things" pad={false}><Toggle title="Our ads on their tracking page" sub="The page a customer opens to follow a parcel" on={ads} set={setAds} /><Toggle title="Upload courier statements" sub="Ties every paid parcel to its order" on={s.planId !== 'start'} /></Card></div>
  );
}

/* ------------------------------------------------------------- vital signs */
function vitals(s, m) {
  const full = s.use[0]; const cour = s.couriers;
  return [
    s.stop ? { t: 'WhatsApp', s: m.link[s.id] ? 'New link sent at 12:40, waiting for Sana' : 'Silent since 09:38, Meta refuses the key', tone: m.link[s.id] ? 'wait' : 'stop' } : s.st === 'paused' ? { t: 'WhatsApp', s: 'Off while paused', tone: 'stop' } : { t: 'WhatsApp', s: `${fmt(s.msgs)} messages today`, tone: 'go' },
    { t: 'Orders', s: pulse(s)[13] ? `${pulse(s)[13]} came from ${s.store} today` : 'None since 8 December', tone: pulse(s)[13] ? 'go' : 'wait' },
    { t: 'Couriers', s: cour ? `${cour} connected, all answer` : 'None connected, sends by hand', tone: cour ? 'go' : '' },
    s.id === 'olive' && m.ai && !m.link.olive ? { t: 'AI', s: 'Rs 3,900 today, normal is Rs 240', tone: 'stop', act: 'run' } : { t: 'AI', s: s.ai[0] ? `${fmt(s.ai[0])} answers, Rs ${fmt(s.ai[1])} of ${fmt(s.cap)}` : 'They do not use it', tone: s.ai[0] ? 'go' : '' },
    { t: 'Room', s: `${full.word}: ${fmt(full.v)} of ${fmt(full.max)}`, tone: full.p >= 95 ? 'wait' : 'go' },
    s.late ? { t: 'Bill', s: `Rs ${fmt(s.late.sum)}, ${s.late.days} days late`, tone: s.st === 'paused' ? 'stop' : 'wait' } : { t: 'Bill', s: 'Nothing is late', tone: 'go' },
  ];
}
const Vitals = ({ s, m }) => { const app = useApp(); return (
  <ul className="adm-vit">{vitals(s, m).map((v) => <li key={v.t}><span className={cx('dot', v.tone)} /><b>{v.t}</b><span>{v.s}</span>{v.act && <Link onClick={() => app.open(<RunawaySheet />)}>See why</Link>}</li>)}</ul>
); };
const verdict = (s, m) => {
  if (s.st === 'paused') return ['This shop is paused', s.late ? `Its bill of Rs ${fmt(s.late.sum)} is open since ${s.late.made}. Their data is safe.` : 'You paused it. Their data is safe.'];
  const sick = vitals(s, m).filter((v) => v.tone === 'stop' || v.tone === 'wait');
  if (s.stop && !m.link[s.id]) return ['WhatsApp has stopped', 'The shop works, but no customer can reach it. Sana has to sign in to Facebook again.'];
  if (!sick.length) return ['This shop is well', `${fmt(s.orders)} orders in December, nothing needs you.`];
  return [sick.length > 1 ? `Well, but ${sick.length} things need a look` : 'Well, but one thing needs a look', sick  .map((v) => `${v.t}: ${v.s}.`).join(' ')];
};

function Today({ s, m }) {
  const app = useApp(); const [h, t] = verdict(s, m); const p = pulse(s);
  return (
    <>
      <section className="card adm-alarm"><div><h2>{h}</h2><p>{t}</p></div>
        {s.stop && !m.link[s.id] ? <Silence /> : <Columns data={p.map((v, i) => ({ l: DAYS[i], v }))} fmt={(v) => fmt(v)} name="orders" hi={s.st === 'paused' ? 5 : 13} ticks={4} h={104} />}
      </section>
      <Card title="Vital signs" pad={false}><Vitals s={s} m={m} /></Card>
      {s.late && <Note tone="wait" action={<Two><Btn size="sm" onClick={() => app.open(<TimeSheet s={s} />)}>More time</Btn></Two>}>{s.st === 'paused' ? 'The app opens again when the bill is paid, or when you give them time.' : m.more[s.id] ? `They have time until ${m.more[s.id]} December, then the app is paused.` : 'The app is paused tonight at 00:10.'}</Note>}
    </>
  );
}

/* -------------------------------------------------------- plan and limits */
function PlanTab({ s, m }) {
  const app = useApp(); const [full, setFull] = useState('all');
  return (
    <>
      <section className="card adm-plan"><div className="grow"><span className="muted b6">Plan</span><h2 className="code">{s.plan}</h2><span><Money v={s.pay} cur={s.payCur} size={21} /> a month</span></div><Btn onClick={() => app.open(<PlanSheet s={s} />)}>Change</Btn></section>
      <Card title="How full it is" pad={false}>{s.use.map((u) => (
        <button type="button" key={u.k} className="adm-room" onClick={() => app.open(<LimitSheet s={s} k={u.k} />)}><span className="row between base"><b>{u.word}{u.own && <Tag>Only this shop</Tag>}</b><span className="num"><b>{fmt(u.v)}</b> <span className="muted">of {fmt(u.max)}</span></span></span><Meter v={u.p} tone={u.p >= 95 ? 'wait' : ''} /></button>
      ))}<p className="adm-hint">Tap a line to give this shop more or less than its plan.</p></Card>
      <Card title="When something is full"><Seg value={full} onChange={setFull} items={[{ id: 'all', label: 'Like all' }, { id: 'warn', label: 'Only warn' }, { id: 'stop', label: 'Stop' }]} /></Card>
      <Card title="AI" pad={false}><button type="button" className="adm-room" onClick={() => app.open(<CapSheet s={s} />)}><span className="row between base"><b>Cost in December</b><span className="num"><b>Rs {fmt(s.ai[1])}</b> <span className="muted">of {fmt(s.cap)}</span></span></span><Meter v={(s.ai[1] / Math.max(1, s.cap)) * 100} tone={s.ai[1] / s.cap > 0.8 ? 'wait' : ''} /></button>
        <Toggle title="AI may answer here" sub="Off wins over what the shop has chosen" on /></Card>
    </>
  );
}

/* ------------------------------------------------------------------ people */
const JOBS = ['Manager', 'Sales agent', 'Order desk', 'Packer', 'Finance', 'Sales agent', 'Dispatch'];
const MORE = ['Bushra L.', 'Danish K.', 'Iqra M.', 'Nabeel S.', 'Rida H.', 'Taha V.', 'Zubair A.'];
function People({ s }) {
  const app = useApp(); const rest = Math.min(6, s.people - 1);
  const list = [{ n: s.owner, j: 'Owner', l: s.last === 'now' ? 'Here now' : s.last }, ...Array.from({ length: rest }, (_, i) => ({ n: MORE[(i * 3 + s.no) % 7], j: JOBS[(i + s.no) % 7], l: i < 3 ? 'Here now' : ['9:14', 'Yesterday', 'Mon 14 Dec'][i % 3] }))];
  return <Card title={`${s.people} ${s.people === 1 ? 'person' : 'people'}`} pad={false}>{list.map((p, i) => <Row key={i} lead={<Avatar name={p.n} />} title={p.n} sub={p.j} val={p.l} still />)}{s.people > list.length && <p className="adm-hint">And {s.people - list.length} more. Open the app to see or change them.</p>}{s.people === 1 && <p className="adm-hint">Nobody else was invited yet.</p>}<div className="p16"><Btn size="sm" onClick={() => app.toast(`${s.owner.split(' ')[0]} gets an email to choose a new password`)}>Send {s.owner.split(' ')[0]} a new password</Btn></div></Card>;
}

/* ------------------------------------------------------------------- bills */
function Bills({ s, m }) {
  const app = useApp(); const { put } = useAdm(); const now = billsNow(m).filter((b) => b.shop === s.id); const base = BILLS.find((b) => b.shop === s.id);
  const old = base && !['kettle', 'oak'].includes(s.id) ? [{ no: base.no.replace('-202612', '-202611'), made: s.id === 'corner' ? '29 Oct' : `${base.d} Nov`, sum: base.plan, cur: base.cur, st: 'paid', old: 1 }] : [];
  const pay = (b) => { put('paid', b.no, 1); if (s.st === 'paused') put('st', s.id, 'live'); app.toast(s.st === 'paused' ? `Paid, and ${s.name} works again` : 'Marked as paid', { undo: () => { put('paid', b.no, 0); put('st', s.id, undefined); } }); };
  return (
    <Card title="Bills" link={<Link icon={Plus} onClick={() => app.open(<OneBillSheet s={s} />)}>Extra bill</Link>} pad={false}>
      {[...now, ...old].map((b) => <div key={b.no} className="adm-bl"><button type="button" onClick={() => app.go('admin-billing', { id: b.old ? now[0].no : b.no }, { push: true })}><span className="grow"><b>{b.made}</b><small className={b.st === 'late' ? 'c-stop' : ''}>{b.st === 'late' ? `${b.days} days late` : b.st === 'open' ? `Due ${b.due} Dec` : `Paid${b.paid ? ` ${b.paid} Dec` : ''}`}</small></span><Money v={b.sum} cur={b.cur} size={23} /></button>{b.st !== 'paid' && <Btn size="sm" onClick={() => pay(b)}>It is paid</Btn>}</div>)}
      {!now.length && <p className="adm-hint">The first bill comes on the day you let them in.</p>}
    </Card>
  );
}

/* -------------------------------------------------------- who they are card */
function Who({ s, m }) {
  const app = useApp(); const ag = agenciesNow(m).find((a) => a.id === s.ag);
  return (
    <Card title={s.owner} sub="Owner" link={<IconBtn icon={Phone} label={`Call ${s.owner}`} paper onClick={() => app.note('Call')} />}>
      <KV rows={[['Phone', s.tel], ['City', s.city], [s.st === 'wait' ? 'Signed up' : 'With us since', s.came || s.since], ['Pays', <Money key="p" v={s.pay} cur={s.payCur} size={19} />], ['Came through', ag ? <button type="button" key="a" className="inl" onClick={() => app.go('admin-agency', { id: ag.id }, { push: true })}>{ag.name}</button> : s.from || 'Found us alone'], ['Last seen', s.last === 'now' ? 'Now' : s.last]]} />
      <div className="row g8 wrap mt8"><Btn size="sm" icon={Handshake} onClick={() => app.open(<AgencySheet s={s} />)}>Agency</Btn><Btn size="sm" kind="soft" icon={Copy} onClick={() => app.toast('Addresses for Meta and Shopify copied')}>Webhook addresses</Btn></div>
    </Card>
  );
}

/* ------------------------------------------------------- a shop that waits */
function Waiting({ s, m }) {
  const app = useApp(); const { put } = useAdm(); const push = () => app.open(<PlanSheet s={s} />);
  const letIn = () => { put('st', s.id, 'live'); app.toast(`${s.name} is in. ${s.owner.split(' ')[0]} gets an email`, { undo: () => put('st', s.id, 'wait') }); };
  return (
    <AdminScreen up="admin-clients" title={s.name} sub={`Wants to start, ${s.came.toLowerCase()}`} foot={s.mail ? <Btn kind="go" full onClick={letIn}>Let {s.name} in</Btn> : <div className="row g8"><Btn grow onClick={letIn}>Let in anyway</Btn><Btn grow kind="go" onClick={() => app.toast(`Email sent again to ${s.owner.split(' ')[0]}`)}>Send the email again</Btn></div>}>
      <div className="w21"><div className="stack">
        <section className="card adm-alarm"><div><h2>{s.says}</h2><p className="muted">That is what {s.owner.split(' ')[0]} wrote when she signed up.</p></div></section>
        {!s.mail && <Note tone="wait">She has not opened the email yet, so the address may be wrong. Call her before you let her in.</Note>}
        <section className="card adm-plan"><div className="grow"><span className="muted b6">She chose</span><h2 className="code">{s.plan}</h2><span><Money v={s.pay} size={21} /> a month, first bill today</span></div><Btn onClick={push}>Change</Btn></section>
        <Btn kind="stop" icon={Trash2} onClick={() => app.open(<DeleteSheet s={s} />)}>Say no and delete</Btn>
      </div><Who s={s} m={m} /></div>
    </AdminScreen>
  );
}

/* -------------------------------------------------------------------- page */
const TABS = [{ id: 'today', label: 'Health' }, { id: 'plan', label: 'Plan and limits' }, { id: 'parts', label: 'Parts' }, { id: 'people', label: 'People' }, { id: 'bills', label: 'Bills' }, { id: 'log', label: 'History' }];
export function Client({ id = 'noor', tab = 'today' }) {
  const app = useApp(); const { m, put } = useAdm(); const [t, setT] = useState(tab); const list = shopsNow(m); const s = list.find((x) => x.id === id) || list[0];
  if (s.st === 'wait') return <Waiting s={s} m={m} />;
  const was = s.st;
  const pause = () => { put('st', s.id, 'paused'); app.toast(`${s.name} is paused. Their team sees why`, { undo: () => put('st', s.id, was) }); };
  const wake = () => { put('st', s.id, 'live'); app.toast(`${s.name} works again`, { undo: () => put('st', s.id, was) }); };
  const link = () => { put('link', s.id, 1); app.toast('Link sent to Sana on her own phone', { undo: () => put('link', s.id, 0) }); };
  const menu = () => app.open(<ActionSheet title={s.name} sub={`No. ${s.no}`} items={[
    { label: 'Open the app as the owner', icon: ExternalLink, onClick: () => setTimeout(() => app.open(<OpenSheet s={s} />)) },
    { label: `Call ${s.owner.split(' ')[0]}`, sub: s.tel, icon: Phone, onClick: () => app.note('Call') },
    s.late && { label: 'More time to pay', icon: Clock, onClick: () => setTimeout(() => app.open(<TimeSheet s={s} />)) },
    s.st === 'live' && { label: 'Pause this shop', sub: 'Nobody can work in it, nothing is lost', icon: CirclePause, onClick: pause },
    { label: 'Delete this shop', icon: Trash2, tone: 'stop', onClick: () => setTimeout(() => app.open(<DeleteSheet s={s} />)) },
  ]} />);
  const openApp = () => app.open(<OpenSheet s={s} />);
  const logs = LOG.filter((l) => l.shop === s.id);
  return (
    <AdminScreen up="admin-clients" title={s.name} sub={`No. ${s.no}, ${s.plan}, ${s.city}`} actions={<IconBtn icon={MoreVertical} label="More" onClick={menu} />}
      under={<div className="adm-tabs"><Tabs items={TABS} value={t} onChange={setT} /></div>}
      foot={s.st === 'paused' ? <Btn kind="go" full onClick={s.late ? () => app.open(<TimeSheet s={s} />) : wake}>{s.late ? 'Give them more time' : `Switch ${s.name} on again`}</Btn> : s.stop && !m.link[s.id] ? <div className="row g8"><Btn grow onClick={openApp}>Open its app</Btn><Btn grow kind="go" onClick={link}>Send a new link</Btn></div> : <Btn kind="ink" full icon={ExternalLink} onClick={openApp}>Open its app</Btn>}>
      <div className="w21">
        <div className="stack">
          {t === 'today' && <Today s={s} m={m} />}
          {t === 'plan' && <PlanTab s={s} m={m} />}
          {t === 'parts' && <Parts s={s} />}
          {t === 'people' && <People s={s} />}
          {t === 'bills' && <Bills s={s} m={m} />}
          {t === 'log' && <Card title="What happened here" pad={false}>{logs.map((l) => <LogLine key={l.id} l={l} day plain />)}<div className="adm-lg"><time><b>{s.since.split(' ').slice(0, 2).join(' ')}</b></time><span><b>Daniyal R.</b> let {s.name} in</span></div></Card>}
        </div>
        {(app.wide || t === 'today') && <Who s={s} m={m} />}
      </div>
    </AdminScreen>
  );
}
