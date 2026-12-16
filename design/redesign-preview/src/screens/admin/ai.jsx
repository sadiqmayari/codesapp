/* The AI of the whole house: which model does which job, what it costs, where it is wrong.
   And the costs of making pictures and videos. */
import { useState } from 'react';
import { Bot, Check, FlaskConical, Play, RotateCcw, ThumbsDown, TriangleAlert, Wrench, X } from 'lucide-react';
import { Btn, Card, Field, Link, Meter, Money, Note, Options, Row, Seg, Sheet, Slider, Switch, Tabs, Tag, fmt, useApp } from '../../kit/index.jsx';
import { shop } from './data.js';
import { shopsNow, useAdm } from './state.js';
import { AdminScreen, cx } from './frame.jsx';
import { CapSheet } from './shop-sheets.jsx';

/* ------------------------------------------------------------------- jobs
   price = rupees for 1,000 short answers */
const MODELS = [
  { id: 'cf', name: 'Claude, fast', price: 950, s: 1.6, by: 'claude' }, { id: 'cc', name: 'Claude, careful', price: 3200, s: 3.4, by: 'claude' },
  { id: 'gs', name: 'GPT, small', price: 90, s: 1.4, by: 'gpt' }, { id: 'gl', name: 'GPT, large', price: 3900, s: 4.1, by: 'gpt' },
];
const JOBS = [
  ['Talking to customers', [
    { id: 'chat', t: 'Answers in chats', m: 'cf', n: 22750, q: 'Is the green shawl still there? Can I pay at the door?', a: 'Yes, the green shawl is here, 3 are left. You can pay when it arrives. Shall I send it to your Lahore address?' },
    { id: 'help', t: 'Suggestions for agents', m: 'cf', n: 4840, q: 'Where is my parcel?', a: 'Your parcel is in Multan since this morning and comes today before 18:00.' },
    { id: 'short', t: 'Chat in three lines', m: 'cf', n: 2824, q: 'A chat with 46 messages', a: 'Wants to change the size from M to L. Parcel not packed yet. Waits for a yes since 10:20.' },
  ]],
  ['Checking', [
    { id: 'addr', t: 'Is the address complete?', m: 'gs', n: 11870, q: 'near big mosque, gulberg', a: 'House and street are missing. Ask for both.' },
    { id: 'read', t: 'Reading price lists and PDFs', m: 'cc', n: 214, only: 'claude', q: 'Price list, 12 pages', a: '84 products found, 3 without a price.' },
  ]],
  ['Thinking about money', [
    { id: 'brief', t: 'Morning note about ads', m: 'cf', n: 310, q: 'Ads of yesterday', a: 'Shawls bring 3.5 rupees back for each rupee. Lamps lose money since Sunday.' },
    { id: 'ask', t: 'Questions about numbers', m: 'cc', n: 486, q: 'Why did profit fall last week?', a: 'Returns from Quetta doubled, that is Rs 84,000. Everything else is like the week before.' },
    { id: 'stock', t: 'What to order again', m: 'gs', n: 402, q: 'Stock of khaddar', a: 'Enough for 9 days. The tailor needs 12, so order today.' },
    { id: 'perf', t: 'Tips for the team', m: 'gs', n: 188, q: 'Week of one agent', a: 'Answers after 20:00 take 40 minutes. One more person in the evening would help.' },
  ]],
  ['Writing', [
    { id: 'plan', t: 'Week plan of Growth Lab', m: 'cc', n: 12, q: 'Week from 21 December', a: 'Two videos about warm things, one message to old buyers, no sale.' },
    { id: 'write', t: 'Texts of Growth Lab', m: 'cf', n: 164, q: 'Post about a shawl', a: 'Warm enough for Murree, light enough for Lahore.' },
    { id: 'posts', t: 'Our own posts', m: 'cc', n: 22, q: 'Post about returns', a: 'One call before the parcel leaves saves two trips.' },
    { id: 'letters', t: 'Letters to new shops', m: 'cf', n: 41, q: 'Letter to a shop for lamps', a: 'You answer on WhatsApp until midnight. We can take the first question from you.' },
  ]],
];
const ALL = JOBS.flatMap(([, l]) => l); const model = (id) => MODELS.find((x) => x.id === id);
const CARE = { low: 'Quick', mid: 'Normal', high: 'Thinks long' };
const cost = (j, id) => (j.n * model(id).price) / 1000;

function TryIt({ j, id }) {
  const [s, set] = useState(0); const x = model(id); const app = useApp();
  const run = () => { set(1); setTimeout(() => set(2), app.still ? 0 : 900); };
  return (
    <div className="adm-try"><p><span className="muted">Example:</span> {j.q}</p>{s === 2 && <div className="ai-box adm-ans">{j.a}<small>{x.name}, {x.s} seconds, Rs {(x.price / 1000).toFixed(2)}</small></div>}
      <Btn size="sm" icon={Play} busy={s === 1} onClick={run}>{s === 2 ? 'Once more' : `Try ${x.name}`}</Btn></div>
  );
}
function JobSheet({ j }) {
  const app = useApp(); const { m, put } = useAdm(); const now = { m: j.m, care: 'mid', back: j.only ? 'none' : 'auto', ...m.job[j.id] }; const [d, setD] = useState(now); const same = JSON.stringify(d) === JSON.stringify(now);
  const save = () => { const was = m.job[j.id]; app.close(); put('job', j.id, d); app.toast(`${j.t}: ${model(d.m).name}`, { undo: () => put('job', j.id, was) }); };
  const list = MODELS.filter((x) => !j.only || x.by === j.only); const dif = cost(j, d.m) - cost(j, now.m);
  return (
    <Sheet title={j.t} sub={`${fmt(j.n)} times since 1 December`} foot={<Btn kind="ink" full disabled={same} onClick={save}>{same ? 'This is how it works now' : `Use ${model(d.m).name}`}</Btn>}>
      <Options value={d.m} onChange={(v) => setD({ ...d, m: v })} options={list.map((x) => ({ id: x.id, label: x.name, sub: `${x.s} seconds`, trail: <span className="r"><Money v={cost(j, x.id)} size={21} /><small className="adm-sm">for this job</small></span> }))} />
      {j.only && <p className="t-sm muted">Only Claude can read a PDF here.</p>}
      {!same && dif !== 0 && <Note tone={dif > 0 ? 'wait' : undefined}>That is Rs {fmt(dif)} {dif > 0 ? 'more' : 'less'} for half a month.</Note>}
      <TryIt key={d.m} j={j} id={d.m} />
      <div className="fld"><span>How long may it think?</span><Seg value={d.care} onChange={(v) => setD({ ...d, care: v })} items={Object.entries(CARE).map(([id, label]) => ({ id, label }))} /></div>
      {!j.only && <div className="fld"><span>If it does not answer</span><Seg value={d.back} onChange={(v) => setD({ ...d, back: v })} items={[{ id: 'auto', label: model(d.m).by === 'claude' ? 'Ask GPT' : 'Ask Claude' }, { id: 'none', label: 'Give up' }]} /></div>}
    </Sheet>
  );
}
/** Laptop: a board of plugs. Rows are jobs, columns are models, one plug per row. */
function Jobs() {
  const app = useApp(); const { m, put } = useAdm(); const at = (j) => m.job[j.id]?.m || j.m; const open = (j) => app.open(<JobSheet j={j} />);
  const plug = (j, id) => { const was = m.job[j.id]; put('job', j.id, { care: 'mid', back: 'auto', ...was, m: id }); const d = cost(j, id) - cost(j, at(j)); app.toast(`${j.t}: ${model(id).name}${d ? `, Rs ${fmt(d)} ${d > 0 ? 'more' : 'less'}` : ''}`, { undo: () => put('job', j.id, was) }); };
  const sum = ALL.reduce((a, j) => a + cost(j, at(j)), 0);
  if (!app.wide) return <>{JOBS.map(([g, l]) => <Card key={g} title={g} pad={false}>{l.map((j) => <Row key={j.id} title={j.t} sub={<>{model(at(j)).name}{m.job[j.id] && ', your choice'}</>} val={<Money v={cost(j, at(j))} size={20} />} onClick={() => open(j)} />)}</Card>)}<p className="muted t-sm adm-end">All jobs cost us Rs {fmt(sum)} since 1 December.</p></>;
  return (
    <Card pad={false}><table className="adm-board"><thead><tr><td />{MODELS.map((x) => <th key={x.id}><b>{x.name}</b><small>Rs {(x.price / 1000).toFixed(2)} an answer, {x.s} s</small></th>)}<th className="r">Cost so far</th></tr></thead>
      {JOBS.map(([g, l]) => <tbody key={g}><tr className="g"><th colSpan={6}>{g}</th></tr>{l.map((j) => { const on = at(j); const k = MODELS.findIndex((x) => x.id === on); return (
        <tr key={j.id}><th><button type="button" onClick={() => open(j)}><b>{j.t}</b><small>{fmt(j.n)} times</small></button></th>
          {MODELS.map((x, i) => <td key={x.id} className={cx(i < k && 'wire', i === k && 'end')}>{j.only && x.by !== j.only ? <span className="adm-nop" title="Cannot do this job">·</span> : <button type="button" role="radio" aria-checked={x.id === on} aria-label={`${j.t}: ${x.name}`} className="adm-plug" onClick={() => x.id !== on && plug(j, x.id)}><i /></button>}</td>)}
          <td className="r"><Money v={cost(j, on)} size={20} /></td></tr>); })}</tbody>)}
      <tfoot><tr><th colSpan={5}>Together since 1 December</th><td className="r"><Money v={sum} size={26} /></td></tr></tfoot></table></Card>
  );
}

/* ------------------------------------------------------------------ costs */
function Costs() {
  const app = useApp(); const { m } = useAdm(); const [x, setX] = useState(1.5); const [cap, setCap] = useState(10000); const list = shopsNow(m).filter((s) => s.ai[0]).sort((a, b) => b.ai[1] - a.ai[1]); const pay = list.reduce((a, s) => a + s.ai[1], 0); const our = pay / 1.5; const dirty = x !== 1.5 || cap !== 10000;
  return (
    <div className="w21"><Card title="What shops pay for AI" sub="Since 1 December, with their limit" pad={false}>{list.map((s) => <button type="button" key={s.id} className="adm-room" onClick={() => app.open(<CapSheet s={s} />)}><span className="row between base"><b>{s.name}</b><span className="num"><b>Rs {fmt(s.ai[1])}</b> <span className="muted">of {fmt(s.cap)}</span></span></span><Meter v={(s.ai[1] / s.cap) * 100} tone={s.ai[1] / s.cap > 0.8 ? 'wait' : ''} /></button>)}</Card>
      <div className="stack adm-first"><section className="card adm-alarm"><div><h2>Rs {fmt(pay - our)} stay with us</h2><p>Shops pay Rs {fmt(pay)}. It costs us Rs {fmt(our)}.</p></div></section>
        <Card title="Price and limit"><div className="stack"><Slider label="Shops pay" v={x} set={setX} min={1} max={3} step={0.1} fmt={(v) => `${v.toFixed(1)} times`} hint={`An answer that costs us Rs 1.44 is Rs ${(1.44 * x).toFixed(2)} on their bill`} /><Slider label="Limit for a new shop" v={cap} set={setCap} min={0} max={50000} step={1000} fmt={(v) => `Rs ${fmt(v)}`} hint="A month. The shop can go lower, not higher" />
          {dirty && <Btn kind="ink" full onClick={() => app.toast(`Saved: ${x.toFixed(1)} times, limit Rs ${fmt(cap)}`, { undo: () => { setX(1.5); setCap(10000); } })}>Save for bills from tomorrow</Btn>}</div></Card></div></div>
  );
}

/* ---------------------------------------------------------------- mistakes */
const BAD = [
  { id: 'q1', shop: 'noor', k: 'down', at: 'Today 09:12', q: 'Do you have this in size 14?', a: 'All our suits are for adults.', why: 'An agent marked it: the shop has sizes 12 to 16 for girls.', fix: 'Tell it about sizes' },
  { id: 'q2', shop: 'glow', k: 'price', at: 'Yesterday 21:40', q: 'How much is the night cream?', a: 'The night cream is Rs 1,450.', why: 'Rs 1,450 stands nowhere in the shop. The real price is Rs 1,650.', fix: 'Never say a price it cannot find' },
  { id: 'q3', shop: 'zari', k: 'tool', at: 'Yesterday 18:03', q: 'Please change my address.', a: 'One moment, a colleague helps you.', why: 'The online shop did not answer for 20 seconds. A person took over after 4 minutes.', fix: 'Try it once more' },
  { id: 'q4', shop: 'tiny', k: 'down', at: 'Mon 14 Dec', q: 'Kal tak mil jayega?', a: 'Yes, it will arrive tomorrow.', why: 'A customer was angry: the parcel needed 3 days to Quetta.', fix: 'Do not promise a day' },
];
const K = { down: ['Disliked', ThumbsDown], price: ['Invented price', TriangleAlert], tool: ['Could not do it', Wrench] };
function Wrong() {
  const app = useApp(); const { m, put } = useAdm(); const rows = BAD.filter((b) => !m.liked[b.id]);
  const done = (b, t) => { put('liked', b.id, 1); app.toast(t, { undo: () => put('liked', b.id, 0) }); };
  return (
    <div className="w21"><div className="stack">{rows.map((b) => { const [t, I] = K[b.k]; return (
      <section key={b.id} className="card adm-bad"><header><Tag tone={b.k === 'price' ? 'stop' : 'wait'} icon={I}>{t}</Tag><span className="muted t-sm">{shop(b.shop).name}, {b.at}</span></header>
        <div className="adm-talk"><p>{b.q}</p><p className="ai-box">{b.a}</p></div><p>{b.why}</p>
        <div className="row g8 wrap"><Btn size="sm" kind="ink" onClick={() => done(b, 'Added to the rules as a draft')}>{b.fix}</Btn><Btn size="sm" kind="soft" onClick={() => done(b, 'Put away')}>It is fine</Btn></div></section>); })}
      {!rows.length && <Card><p className="c muted p16">You have looked at all of them.</p></Card>}</div>
    <section className="card adm-alarm adm-first"><div><h2>99 of 100 were fine</h2><p>22,750 answers in December. 61 disliked, 9 with a price that does not exist, 48 where AI could not finish.</p></div><p className="t-sm muted">1 of 9 chats goes to a person. That is how it should be.</p></section></div>
  );
}

/* ------------------------------------------------------------------- rules */
const RULES = [
  { id: 'all', t: 'For every shop', v: 14, at: '9 Dec', text: 'Answer in the language of the customer. Say only what stands in the shop. If you cannot find a price, say that a colleague looks it up. Never promise a day. Never give a discount.' },
  { id: 'shop', t: 'Shops that send parcels', v: 6, at: '2 Dec', text: 'Before an order is made, repeat the items, the address and the amount, and wait for a yes. Paying at the door is always possible unless the shop says no.' },
  { id: 'clinic', t: 'Doctors and salons', v: 2, at: '18 Nov', text: 'Give times only from the calendar. Never say anything about an illness. If somebody is in pain, hand over to a person at once.' },
];
function RuleSheet({ r }) {
  const app = useApp(); const [t, set] = useState(r.text); const [old, setOld] = useState(false);
  return (
    <Sheet size="wide" title={r.t} sub={`Version ${r.v}, since ${r.at}`} foot={<div className="row g8"><Btn grow disabled={t === r.text} onClick={() => { app.close(); app.toast('Draft kept, customers still get the old rules'); }}>Keep as draft</Btn><Btn grow kind="ink" disabled={t === r.text} onClick={() => { app.close(); app.toast(`Version ${r.v + 1} is live in all shops`, { undo: () => {} }); }}>Publish version {r.v + 1}</Btn></div>}>
      <Field label="What AI must keep to" area={7} value={t} onChange={set} />
      {old ? <Note action={<Btn size="sm" onClick={() => { app.close(); app.toast(`Version ${r.v - 1} is live again`); }}>Go back to version {r.v - 1}</Btn>}>Version {r.v - 1} had one sentence less: “Never promise a day.”</Note> : <Link icon={RotateCcw} onClick={() => setOld(true)}>See version {r.v - 1}</Link>}
    </Sheet>
  );
}
const TESTS = [['Orders a shawl and changes the size', 1], ['Asks for a price that does not exist', 1], ['Writes only a voice note', 1], ['Wants 50% off and gets angry', 1], ['Sends a photo of a transfer', 0], ['Asks in Urdu, then in English', 1]];
function Rules() {
  const app = useApp(); const [run, setRun] = useState(0); const go = () => { setRun(1); setTimeout(() => { setRun(2); app.toast('6 of 6 went well'); }, app.still ? 0 : 1200); };
  return (
    <div className="w2"><div className="stack">{RULES.map((r) => <button type="button" key={r.id} className="card adm-rule" onClick={() => app.open(<RuleSheet r={r} />)}><span className="row between g8"><b>{r.t}</b><small>Version {r.v}, {r.at}</small></span><span>{r.text}</span></button>)}</div>
      <Card title="Six difficult customers" sub="Invented chats that every new version has to survive" pad={false}>{TESTS.map(([t, ok]) => { const good = ok || run === 2; return <Row key={t} still wrap lead={<span className={cx('adm-res', good ? 'ok' : 'no')}>{good ? <Check size={17} strokeWidth={3} /> : <X size={17} strokeWidth={3} />}</span>} title={t} sub={good ? 'Went well' : 'Did not see that it was a transfer'} />; })}
        <div className="p16"><Btn icon={FlaskConical} full busy={run === 1} onClick={go}>Let them write again</Btn></div></Card></div>
  );
}

/* -------------------------------------------------------------------- page */
export function Ai({ tab = 'jobs' }) {
  const app = useApp(); const { m, set } = useAdm(); const [t, setT] = useState(tab); const bad = BAD.filter((b) => !m.liked[b.id]).length;
  const flip = (v) => { set({ ai: v }); app.toast(v ? 'AI answers again in all shops' : 'AI is silent everywhere. People have to answer now', { undo: () => set({ ai: !v }) }); };
  return (
    <AdminScreen title="AI" sub={m.ai ? 'Answers in 10 shops' : 'Off for all shops'} under={<div className="adm-tabs"><Tabs value={t} onChange={setT} items={[{ id: 'jobs', label: 'Jobs' }, { id: 'cost', label: 'Costs' }, { id: 'bad', label: 'Mistakes', n: bad || undefined }, { id: 'rules', label: 'Rules and tests' }]} /></div>}>
      {(t === 'jobs' || !m.ai) && <section className={cx('card adm-main', !m.ai && 'off')}><Bot size={26} /><span className="grow"><b>{m.ai ? 'AI is on for all shops' : 'AI is off for all shops'}</b><small>{m.ai ? '1,310 answers today. Off stops every one of them in a few seconds' : 'Chats wait for a person. Nothing is lost'}</small></span><Switch on={m.ai} set={flip} label="AI for all shops" /></section>}
      {t === 'jobs' && <Jobs />}{t === 'cost' && <Costs />}{t === 'bad' && <Wrong />}{t === 'rules' && <Rules />}
    </AdminScreen>
  );
}

/* ------------------------------------------------------------- video costs */
const MAKERS = [
  { id: 'voice', t: 'Voices', s: 'Reads a text aloud', n: '38 texts', v: 1900 }, { id: 'face', t: 'Presenters', s: 'A person who speaks to the camera', n: '6 videos', v: 8400 },
  { id: 'clip', t: 'Product videos', s: 'A photo starts to move', n: '21 clips', v: 11760 }, { id: 'pic', t: 'Pictures', s: 'New photos for posts', n: '64 pictures', v: 2560 }, { id: 'rival', t: 'Ads of others', s: 'What other shops show on Facebook', n: '9 shops watched', v: 1180 },
];
const MADE = [['glow', 14600, 25000], ['noor', 8300, 40000], ['zari', 2900, 20000]];
function LabCap({ id, v, cap }) {
  const app = useApp(); const { put } = useAdm(); const [x, set] = useState(cap);
  return <Sheet title={`Limit for ${shop(id).name}`} sub={`Rs ${fmt(v)} since 1 December`} foot={<Btn kind="ink" full disabled={x === cap} onClick={() => { app.close(); put('labcap', id, x); app.toast(`${shop(id).name} may use Rs ${fmt(x)} a month`, { undo: () => put('labcap', id, cap) }); }}>{x === cap ? 'Move the slider' : `Stop at Rs ${fmt(x)}`}</Btn>}><Slider label="Pictures and videos a month" v={x} set={set} min={0} max={80000} step={5000} fmt={(n) => `Rs ${fmt(n)}`} hint={`About ${Math.round(x / 560)} product videos`} />{x < v && <Note tone="wait">They are above that already. What is being made gets finished, nothing new starts.</Note>}</Sheet>;
}
export function VideoCosts() {
  const app = useApp(); const { m, put } = useAdm(); const [cap, setCap] = useState(20000); const [was, setWas] = useState(20000); const rows = MADE.map(([id, v, c]) => ({ id, v, cap: m.labcap[id] ?? c })); const all = rows.reduce((a, r) => a + r.v, 0);
  const flip = (x) => { const off = !m.lab[x.id]; put('lab', x.id, off ? 1 : 0); app.toast(off ? `${x.t} are off. Nothing new starts` : `${x.t} are on again`, { undo: () => put('lab', x.id, off ? 0 : 1) }); };
  return (
    <AdminScreen title="Video costs" sub="Pictures, voices and videos of Growth Lab">
      <div className="w21"><div className="stack">
        <section className="card adm-alarm"><div><h2>Rs {fmt(all)} since 1 December</h2><p>3 shops make pictures and videos. We pay for it first, then it goes on their next bill, one and a half times.</p></div>
          <div className="adm-labs">{rows.map((r) => <button type="button" key={r.id} onClick={() => app.open(<LabCap {...r} />)}><span className="row between base"><b>{shop(r.id).name}</b><span className="num"><b>Rs {fmt(r.v)}</b> <span className="muted">of {fmt(r.cap)}</span></span></span><Meter v={(r.v / Math.max(1, r.cap)) * 100} tone={r.v / r.cap > 0.8 ? 'wait' : ''} h={12} /></button>)}</div></section>
        <Card title="What can be made" sub="Off means off for every shop" pad={false}>{MAKERS.map((x) => <div key={x.id} className="adm-part"><div className="grow"><b>{x.t}</b><small>{m.lab[x.id] ? 'Off. Started ones get finished' : x.s}</small><small>{x.n}, Rs {fmt(x.v)}</small></div><Switch on={!m.lab[x.id]} label={x.t} set={() => flip(x)} /></div>)}</Card>
      </div>
      <Card title="Limit for a new shop"><Slider label="A month" v={cap} set={setCap} min={0} max={80000} step={5000} fmt={(n) => `Rs ${fmt(n)}`} hint="A shop can set a lower one for itself" />{cap !== was && <div className="mt12"><Btn full kind="ink" onClick={() => { const o = was; setWas(cap); app.toast('Saved for new shops', { undo: () => { setWas(o); setCap(o); } }); }}>Save Rs {fmt(cap)}</Btn></div>}</Card></div>
    </AdminScreen>
  );
}
