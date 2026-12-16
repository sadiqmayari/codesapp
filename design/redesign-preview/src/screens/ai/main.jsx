/* The assistant: on or off, who it is, what it may do, when a person takes over. */
import { useState } from 'react';
import { BookOpen, Camera, CalendarClock, CreditCard, FlaskConical, Headphones, MapPin, MessageCircleQuestion, Package, ShoppingBag, Ticket, TrendingUp, UserRound, Wand2 } from 'lucide-react';
import { Btn, Card, Field, Meter, Note, Options, Row, Seg, Sheet, Slider, Stepper, Switch, Toggle, fmt, useApp, useShop } from '../../kit/index.jsx';
import { PLAN } from '../../data/facts.js';
import { Page, Say, Val, cx, useDraft } from '../setup/bits.jsx';
import { SKILLS } from './data.js';
import { Questions, Services, useLists } from './lists.jsx';

/** A day from midnight to midnight: who answers when. */
function Band({ day, night }) {
  const P = (a, b, k) => <i key={a} className={k} style={{ left: `${(a / 24) * 100}%`, width: `${((b - a) / 24) * 100}%` }} />;
  return (
    <span className="ai-band" aria-hidden="true"><span>{P(0, 9, night)}{P(9, 20, day)}{P(20, 24, night)}</span>
      <small><b>0:00</b><b>6</b><b>12</b><b>18</b><b>24</b></small></span>
  );
}
const PAGES = [['set-ai-persona', 'Name and voice', 'Meher, friendly', UserRound], ['set-ai-skills', 'What it may do', '6 of 8', Wand2], ['set-ai-handoff', 'When a person takes over', '5 rules', Headphones], ['set-knowledge', 'What it knows', '6 open questions', BookOpen], ['set-ai-test', 'Try it', '', FlaskConical], ['set-ai-results', 'How it does', '71% alone', TrendingUp]];
export function SetAi() {
  const app = useApp(); const on = useShop((s) => s.aiOn !== false); const [mode, setMode] = useState('all'); const [shut, setShut] = useState('msg'); const [cap, setCap] = useState(PLAN.ai.cap);
  const [voice, setVoice] = useState(true); const [help, setHelp] = useState(true);
  const flip = (v) => { app.store.set({ aiOn: v }); app.toast(v ? 'The assistant answers again' : 'It is silent now. New chats go to your team', { undo: () => app.store.set({ aiOn: !v }) }); };
  const day = mode === 'all' ? 'bot' : 'both'; const night = shut === 'full' ? day : shut === 'less' ? 'half' : 'no'; const key = [...new Set([day, night])];
  const N = { bot: 'Assistant', both: 'Your team, and the assistant where you switched it on', half: 'Assistant, no orders', no: 'Only the closed message' };
  const pick = (set, was) => (v) => { set(v); app.toast('Changed', { undo: () => set(was) }); };
  return (
    <Page title="AI assistant" sub="On WhatsApp, Messenger and Instagram">
      <section className={cx('card ai-main', !on && 'off')}>
        <div className="row g12"><span className="grow"><h2>{on ? 'Meher answers customers' : 'Meher is silent'}</h2><p className="muted">{on ? 'Last answer 40 seconds ago' : 'Every new chat goes to a person'}</p></span><Switch on={on} set={flip} label="The assistant answers" /></div>
        <div className="ai-today"><span><b className="code">131</b>answers today</span><span><b className="code">18</b>chats given to a person</span><span><b className="code">9</b>orders made</span></div>
      </section>
      <Card title="When it answers"><div className="stack">
        <Options value={mode} onChange={pick(setMode, mode)} options={[{ id: 'all', label: 'In every chat', sub: 'A person takes over when it has to' }, { id: 'some', label: 'Only where you switch it on', sub: 'The switch is in each chat' }]} />
        <div><span className="lbl">When you are closed, 20:00 to 9:00</span><Options value={shut} onChange={pick(setShut, shut)} options={[{ id: 'full', label: 'It helps as always' }, { id: 'less', label: 'It helps, but takes no orders' }, { id: 'msg', label: 'It only says that you are closed' }]} /></div>
        <Band day={day} night={night} />
        <div className="ai-leg">{key.map((k) => <span key={k}><i className={k} />{N[k]}</span>)}</div>
        {shut === 'msg' && <Note tone="wait" action={<div className="row g8 wrap"><Btn size="sm" kind="ink" onClick={() => pick(setShut, shut)('full')}>Let it help at night</Btn><Btn size="sm" to="set-ai-handoff">See the message</Btn></div>}>Last night 14 people wrote after 20:00 and waited until the morning.</Note>}
      </div></Card>
      <Card title="What it costs"><div className="row between base"><span><span className="code" style={{ fontSize: 36 }}>Rs {fmt(PLAN.ai.rs)}</span> <span className="muted">in December</span></span><span className="muted nw">{fmt(PLAN.ai.answers)} answers</span></div>
        <div className="mt8"><Meter v={(PLAN.ai.rs / cap) * 100} /></div>
        <div className="mt16"><Slider label="It stops at" v={cap} set={setCap} min={5000} max={25000} step={1000} fmt={(v) => `Rs ${fmt(v)}`} hint="On this pace December ends at about Rs 8,000." /></div></Card>
      {!app.wide && <Card title="Teach it" pad={false}>{PAGES.map(([id, t, v, I]) => <Row key={id} lead={<I size={21} />} title={t} val={v} to={id} />)}</Card>}
      <Card title="It also helps your team" pad={false}>
        <Toggle title="Suggest answers in a chat" sub="Your team reads, changes and sends them" on={help} set={setHelp} /><Toggle title="Write out voice notes" sub="English, Urdu and Roman Urdu" on={voice} set={setVoice} />
      </Card>
    </Page>
  );
}

/* --------------------------------------------------------- name and voice */
const SAY = {
  kind: { en: ['Walaikum salam, Samreen. Yes, the indigo shawl is here, Rs 2,450.', 'It takes 4 days to Quetta and you pay when it arrives. Shall I keep one for you?'], ru: ['Walaikum salam Samreen. Ji, indigo shawl available hai, Rs 2,450.', 'Quetta 4 din mein, payment delivery par. Aap ke liye rakh doon?'], ur: ['وعلیکم السلام ثمرین۔ جی، نیلی شال موجود ہے، 2,450 روپے۔', 'کوئٹہ چار دن میں، رقم ملنے پر۔ آپ کے لیے رکھ دوں؟'] },
  short: { en: ['Yes, in stock. Rs 2,450.', 'Quetta: 4 days, cash on delivery. Order?'], ru: ['Ji, stock mein hai. Rs 2,450.', 'Quetta 4 din, cash on delivery. Order karein?'], ur: ['جی، موجود ہے۔ 2,450 روپے۔', 'کوئٹہ چار دن، رقم ملنے پر۔ آرڈر؟'] },
  form: { en: ['Good afternoon. The shawl in indigo is available at Rs 2,450.', 'Delivery to Quetta takes four working days. Payment is due on delivery. Would you like to order?'], ru: ['Assalam o alaikum. Indigo shawl Rs 2,450 mein dastyab hai.', 'Quetta tak chaar working days lagte hain, adaigi delivery par. Kya order darj kar doon?'], ur: ['السلام علیکم۔ نیلی شال 2,450 روپے میں دستیاب ہے۔', 'کوئٹہ ترسیل چار دن میں، ادائیگی وصولی پر۔ کیا آرڈر درج کر دوں؟'] },
};
const ASK = { en: 'Salam, is the indigo shawl available? I am in Quetta', ru: 'Salam, indigo shawl available hai? Quetta se hoon', ur: 'سلام، نیلی شال ہے؟ میں کوئٹہ سے ہوں' };
const LANG = { en: 'English', ru: 'Roman Urdu', ur: 'Urdu' };
export function Persona() {
  const app = useApp(); const [l, setL] = useState('ru'); const [langs, setLangs] = useState(['en', 'ru', 'ur']); const [tell, setTell] = useState(true);
  const d = useDraft({ name: 'Meher', tone: 'kind', say: 'Assistant of Meher Lane', bank: 'Meezan Bank, ••• 4471, Meher Lane', wallet: 'Easypaisa 0300 ••• 1188', never: 'A delivery day as a promise' });
  const F = (k, label, x) => <Field label={label} value={d.v[k]} onChange={(v) => d.set({ [k]: v })} {...x} />;
  const sample = (
    <section className="card ai-smp"><h2 className="h">It sounds like this</h2>
      <div className="ai-talk" dir={l === 'ur' ? 'rtl' : undefined}><p className="q">{ASK[l]}</p>{SAY[d.v.tone][l].map((t, i) => <p key={t} className="a">{i === 0 && <small dir="ltr">{d.v.name}{tell ? `, ${d.v.say.charAt(0).toLowerCase()}${d.v.say.slice(1)}` : ''}</small>}{t}</p>)}</div>
      <div className="side">{langs.map((k) => <button type="button" key={k} className="chip" aria-pressed={k === l} onClick={() => setL(k)}>{LANG[k]}</button>)}</div></section>
  );
  const flip = (k) => { const n = langs.includes(k) ? langs.filter((x) => x !== k) : [...langs, k]; if (!n.length) { app.toast('One language has to stay'); setLangs([...langs]); return; } setLangs(n); if (!n.includes(l)) setL(n[0]); };
  return (
    <Page title="Name and voice" sub="How it writes to customers" foot={d.bar} aside={sample}>
      {!app.wide && sample}
      <Card><span className="lbl">Voice</span><Seg value={d.v.tone} onChange={(tone) => d.set({ tone })} items={[{ id: 'kind', label: 'Friendly' }, { id: 'short', label: 'Short' }, { id: 'form', label: 'Formal' }]} />
        <div className="su-form mt16"><div className="full">{F('name', 'Its name')}</div><div className="full">{F('say', 'What it says it is')}</div></div></Card>
      <Card title="Languages" sub="It answers in the one the customer uses" pad={false}>{Object.entries(LANG).map(([k, t]) => <Toggle key={k} title={t} on={langs.includes(k)} set={() => flip(k)} />)}<Toggle title="Say that it is an assistant" sub="In the first answer of a chat" on={tell} set={setTell} /></Card>
      <Card title="How customers can pay in advance" sub="It copies these lines letter by letter"><div className="su-form"><div className="full">{F('bank', 'Bank')}</div><div className="full">{F('wallet', 'Wallet')}</div></div></Card>
      <Card title="It never says">{F('never', 'One thing in a line', { area: true, hint: 'It never invents prices, discounts or free delivery. That rule is built in.' })}</Card>
    </Page>
  );
}

/* ----------------------------------------------------------- what it may do */
const ICON = { prod: Package, order: ShoppingBag, where: MapPin, pay: CreditCard, ticket: Ticket, photo: Camera, book: CalendarClock, lead: UserRound };
export function Skills() {
  const app = useApp(); const { serv, ques } = useLists(); const [on, setOn] = useState(() => Object.fromEntries(SKILLS.map((s) => [s.id, s.on]))); const [max, setMax] = useState(15000); const n = Object.values(on).filter(Boolean).length;
  const flip = (s) => { const was = on[s.id]; setOn((o) => ({ ...o, [s.id]: !was })); app.toast(was ? 'It leaves this to your team now' : 'It may do this now', { undo: () => setOn((o) => ({ ...o, [s.id]: was })) }); };
  const job = (s) => { const I = ICON[s.id]; const is = on[s.id]; return (
    <div key={s.id} className={is ? '' : 'off'}><I size={22} /><div className="grow"><b>{s.t}</b><p>{s.s}</p>
      {is && s.id === 'order' && <p className="ai-lim">Alone up to <Val t="Orders it may take alone" v={max} set={setMax} options={[5000, 10000, 15000, 25000].map((v) => ({ id: v, label: `Rs ${fmt(v)}` }))} /></p>}
      <small className={is ? 'did' : ''}>{is ? s.did || 'Starts with the next chat' : s.need || 'Your team does this'}</small></div><Switch on={is} set={() => flip(s)} label={s.t} /></div>); };
  return (
    <Page title="What it may do" sub={`${n} of 8 jobs`}>
      <Say t={`Meher does ${n} jobs for you.`} s="It repeats every order before it writes it down. A parcel is never booked without a person." />
      <section className="card ai-job">{SKILLS.filter((s) => s.on).map(job)}</section>
      <div className="sec"><h2 className="h">It could also</h2></div>
      <section className="card ai-job">{SKILLS.filter((s) => !s.on).map(job)}</section>
      <Card title="What it uses for that" pad={false}>
        <Row lead={<CalendarClock size={21} />} title="Services people can book" sub={serv.map((x) => x.n).join(', ') || 'None yet'} onClick={() => app.open(<Services />)} />
        <Row lead={<MessageCircleQuestion size={21} />} title="Questions to a new customer" sub={`${ques.length} questions, ${ques.filter((x) => x.must).length} it needs`} onClick={() => app.open(<Questions />)} />
      </Card>
    </Page>
  );
}

/* ------------------------------------------------- when a person takes over */
function DaySheet({ d, v, set }) {
  const app = useApp(); const [x, setX] = useState(v || [11, 17]); const [open, setOpen] = useState(!!v);
  return <Sheet title={d} foot={<Btn kind="go" full onClick={() => { set(open ? x : null); app.close(); }}>{open ? `Open from ${x[0]}:00 to ${x[1]}:00` : 'Closed all day'}</Btn>}>
    <Seg value={open ? 'y' : 'n'} onChange={(k) => setOpen(k === 'y')} items={[{ id: 'y', label: 'Somebody is there' }, { id: 'n', label: 'Closed' }]} />
    {open && <div className="ai-hrs"><span><small>From</small><Stepper v={x[0]} set={(a) => setX([a, x[1]])} min={6} max={x[1] - 1} /></span><span><small>Until</small><Stepper v={x[1]} set={(b) => setX([x[0], b])} min={x[0] + 1} max={24} /></span></div>}
  </Sheet>;
}
const DAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export function Handoff() {
  const app = useApp(); const d = useDraft({ word: 'asks', angry: 2, lost: 3, big: 15000, slip: 'photo', who: 'free', back: 3, msg: 'One moment please, I am asking a colleague. You will get an answer here.', late: 'We are closed now. A colleague writes to you tomorrow from 9:00.' });
  const [week, setWeek] = useState([[9, 20], [9, 20], [9, 20], [9, 20], [9, 13], [10, 20], null]);
  const V = (k, t, options, dot) => <Val t={t} v={d.v[k]} dot={dot} isNew={d.v[k] !== d.saved[k]} set={(x) => d.set({ [k]: x })} options={options.map(([id, label]) => ({ id, label }))} />;
  const rules = [
    [<>The customer {V('word', 'When somebody asks', [['asks', 'asks for a person'], ['twice', 'asks twice']], '.')}</>, 7],
    [<>The customer is angry for {V('angry', 'Angry messages', [[1, '1 message'], [2, '2 messages'], [3, '3 messages']], '.')}</>, 4],
    [<>It is stuck after {V('lost', 'Tries', [[2, '2 tries'], [3, '3 tries'], [4, '4 tries']], '.')}</>, 3],
    [<>The order is above {V('big', 'Order value', [10000, 15000, 25000, 50000].map((n) => [n, `Rs ${fmt(n)}`]), '.')}</>, 1],
    [<>Somebody sends {V('slip', 'Photos', [['photo', 'a payment photo'], ['any', 'any photo']], '.')}</>, 3]];
  return (
    <Page title="When a person takes over" sub="18 chats today" foot={d.bar}>
      <section className="card ai-rules"><h2>It calls your team when</h2><ol>{rules.map(([t, n], i) => <li key={i}><span className="grow">{t}</span><small className="nw">{n} today</small></li>)}</ol></section>
      <Card title="Then"><p className="su-sent">The chat goes to {V('who', 'Who gets it', [['free', 'the agent with the fewest chats'], ['pool', 'everybody, first come'], ['sana', 'Sana']], '.')} The assistant stays out for {V('back', 'It comes back after', [[1, '1 hour'], [3, '3 hours'], [24, 'a day'], [0, 'good']], '.')}</p>
        <div className="stack mt16"><Field label="It tells the customer" area value={d.v.msg} onChange={(msg) => d.set({ msg })} /><Field label="When you are closed" area value={d.v.late} onChange={(late) => d.set({ late })} /></div></Card>
      <Card title="When somebody is there" sub="Tap a day to change it"><div className="ai-week">{DAY.map((t, i) => { const w = week[i]; return (
        <button type="button" key={t} className={i === 2 ? 'now' : ''} onClick={() => app.open(<DaySheet d={t} v={w} set={(x) => { const o = week; setWeek(week.map((y, k) => (k === i ? x : y))); app.toast('Hours changed', { undo: () => setWeek(o) }); }} />)}><b>{t.slice(0, 3)}</b><span>{w && <i style={{ left: `${((w[0] - 6) / 18) * 100}%`, width: `${((w[1] - w[0]) / 18) * 100}%` }} />}</span><small>{w ? `${w[0]} to ${w[1]}` : 'Closed'}</small></button>); })}</div></Card>
    </Page>
  );
}
