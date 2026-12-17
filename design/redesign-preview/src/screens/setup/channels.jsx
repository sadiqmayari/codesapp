/* WhatsApp numbers, WhatsApp calls, Facebook and Instagram. */
import { useState } from 'react';
import { PhoneCall, Plus, RefreshCw, Smartphone } from 'lucide-react';
import { Btn, Card, Channel, Checks, Choose, ConfirmSheet, Field, Link, Meter, Money, Note, Options, Row, Sheet, Switch, Tag, Toggle, fmt, useApp } from '../../kit/index.jsx';
import { TALK } from '../marketing/data.js';
import { Can, Copy, Dev, Live, Page, Say, Val, useDraft } from './bits.jsx';

const COST = TALK.cost.reduce((a, x) => a + x[1], 0);
const NUMS = [
  { id: 'lane', no: '0300 ••• 1188', shop: 'Meher Lane', used: 1240, max: 10000, last: '1 min ago', cost: Math.round(COST * 0.82), main: true, how: 'Also in the WhatsApp Business app on Hina’s phone' },
  { id: 'kids', no: '0311 ••• 4402', shop: 'Meher Kids', used: 148, max: 2000, last: '4 min ago', cost: COST - Math.round(COST * 0.82), how: 'Only in CodesApp' },
];

/* ------------------------------------------------------------ whatsapp */
function NumSheet({ x, remove, first }) {
  const app = useApp(); const [name, setName] = useState(x.shop); const [main, setMain] = useState(!!x.main);
  return (
    <Sheet title={x.no} sub={x.how} side="right" foot={<Btn kind="ink" full onClick={() => { app.close(); app.toast('Saved'); }}>Save</Btn>}>
      <Field label="Name your team sees" value={name} onChange={setName} hint="Stands on every chat of this number" />
      <Choose label="Orders from these chats go to" value={x.id} options={[{ id: 'lane', label: 'Meher Lane', sub: 'Shopify' }, { id: 'kids', label: 'Meher Kids', sub: 'WooCommerce' }]} />
      <div style={{ margin: '0 -16px' }}><Toggle title="Use this one to start chats" sub="When you write to somebody first" on={main} set={setMain} /></div>
      <Card className="p0" pad={false}><div className="su-facts" style={{ margin: 0 }}><div><dt>Quality at Meta</dt><dd className="c-go">Good</dd></div><div><dt>Name at WhatsApp</dt><dd>Approved</dd></div><div><dt>Verified since</dt><dd>March 2026</dd></div><div><dt>Last check</dt><dd>12:31</dd></div></div></Card>
      <div className="row wrap" style={{ marginLeft: -10 }}><Link icon={RefreshCw} onClick={() => app.toast('Checked. Messages arrive')}>Check again</Link>{!first && <Link tone="stop" onClick={remove}>Remove number</Link>}</div>
    </Sheet>
  );
}
function AddSheet({ done }) {
  const app = useApp(); const [k, setK] = useState(null); const [st, setSt] = useState(0);
  const go = () => { setSt(1); setTimeout(() => setSt(2), app.still ? 0 : 1200); };
  return (
    <Sheet title="Add a number" sub={st === 2 ? null : 'Your plan has room for one more'} foot={st === 2 ? <Btn kind="go" full onClick={() => { app.close(); done(k); }}>Show the number</Btn> : <Btn kind="go" full disabled={!k} busy={st === 1} onClick={go}>{!k ? 'Where is the number now?' : st === 1 ? 'Waiting for Facebook' : <><Channel k="fp" size={24} /> Connect with Facebook</>}</Btn>}>
      {st < 2 && <Options value={k} onChange={setK} options={[{ id: 'app', label: 'In the WhatsApp Business app', sub: 'It stays there. Both show the same chats', lead: <Smartphone size={23} /> }, { id: 'new', label: 'A new number', sub: 'A SIM without WhatsApp', lead: <Plus size={23} /> }]} />}
      <Checks items={[
        { t: 'Sign in at Facebook', s: 'It opens in its own window', done: st === 2, now: st === 1 },
        { t: k === 'app' ? 'Type the number, then tap Connect on your phone' : 'Type the number and the code from the SMS', s: k === 'app' ? 'WhatsApp Business shows a question' : 'The SIM has to be in a phone', done: st === 2 },
        { t: st === 2 ? '0345 ••• 8170 works' : 'We send a test message', s: st === 2 ? 'The test came back in 2 seconds' : null, done: st === 2 },
      ]} />
    </Sheet>
  );
}
export function WhatsApp() {
  const app = useApp(); const [list, set] = useState(NUMS);
  const add = (k) => { set((l) => [...l, { id: 'third', no: '0345 ••• 8170', shop: 'New number', used: 0, max: 250, last: 'just now', cost: 0, how: k === 'app' ? 'Also in the WhatsApp Business app' : 'Only in CodesApp' }]); app.toast('The number is connected'); };
  const remove = (x) => app.open(<ConfirmSheet title={`Remove ${x.no}?`} yes="Remove it" onYes={() => { set((l) => l.filter((y) => y.id !== x.id)); app.toast(`${x.no} is removed`); }}>New messages to this number no longer arrive here. Its old chats stay.</ConfirmSheet>);
  const total = list.reduce((a, x) => a + x.cost, 0);
  return (
    <Page title="WhatsApp" sub={`${list.length} numbers`} foot={<Btn kind="ink" full icon={Plus} onClick={() => app.open(<AddSheet done={add} />)}>Add a number</Btn>}>
      <Say t={list.length === 2 ? 'Both numbers work.' : `All ${list.length} numbers work.`} s={`The last message came ${list[0].last}. One inbox for all, and answers go out from the number the customer wrote to.`} />
      <div className={list.length > 1 ? 'w2' : 'stack'}>{list.map((x) => (
        <button type="button" className="card su-num" key={x.id} onClick={() => app.open(<NumSheet x={x} first={x.main} remove={() => remove(x)} />)}>
          <span className="row between"><span className="b7">{x.shop}</span><Live>Good</Live></span>
          <span className="code" style={{ display: 'block', margin: '7px 0 11px' }}>{x.no}</span>
          <Meter v={(x.used / x.max) * 100} /><span className="t-sm muted" style={{ display: 'block', marginTop: 6 }}>You can still start {fmt(x.max - x.used)} chats today. Answers are not counted.</span>
          <dl><div><dt>Last message</dt><dd>{x.last}</dd></div><div><dt>Meta, December</dt><dd><Money v={x.cost} size={20} /></dd></div></dl>
        </button>
      ))}</div>
      <Card title="What Meta charges" link={<Link to="message-report">Report</Link>} pad={false}>
        {TALK.cost.map(([t, v, s]) => <Row key={t} still title={t} sub={s} trail={v ? <Money v={v} size={21} /> : <b className="c-go">Free</b>} />)}
        <div className="li"><b className="grow">1 to 16 December</b><Money v={total} size={25} /></div>
      </Card>
      <Card pad={false}><Row title="WhatsApp calls" sub="On for 0300 ••• 1188" to="set-calling" /><Row title="Messages Meta approved" sub="18 are ready to use" to="templates" /></Card>
      <Dev sub="Address for Meta, account numbers, start again">
        <Copy label="Address for messages (webhook)" v="https://your-codesapp/webhooks/meta/••••" hint="Meta sends to it. Verified, last call 12:39" />
        <Copy label="Check word" v="meher-••••-41" />
        <Copy label="WhatsApp account (WABA)" v="1029••••••7714" />
        <div className="row between wrap mt12"><span className="t-sm muted grow" style={{ flexBasis: 220 }}>Clears the key and the numbers. Chats and customers stay.</span><Btn kind="stop" size="sm" onClick={() => app.open(<ConfirmSheet title="Start WhatsApp from zero?" yes="Disconnect both numbers" onYes={() => app.go('onboarding', {}, { push: true })}>No message comes in or goes out until you connect again. That takes about 5 minutes.</ConfirmSheet>)}>Start from zero</Btn></div>
      </Dev>
    </Page>
  );
}

/* --------------------------------------------------------------- calls */
const ORDER = [{ id: 'own', label: 'the person of that chat', sub: 'After 20 seconds everybody' }, { id: 'all', label: 'everybody at once', sub: 'Who is in and free' }, { id: 'desk', label: 'the order desk', sub: 'Bilal and Mehwish' }];
export function Calling() {
  const app = useApp(); const [on, setOn] = useState(true); const [step, setStep] = useState(2); const [miss, setMiss] = useState(true); const [busy, setBusy] = useState(false);
  const d = useDraft({ who: 'own', a: 9, b: 20 }); const ready = step > 4;
  const next = () => { setBusy(true); setTimeout(() => { setBusy(false); setStep((s) => s + 1); }, app.still ? 0 : 800); };
  const B = (t) => <Btn size="sm" kind="ink" busy={busy} onClick={next}>{t}</Btn>;
  return (
    <Page title="WhatsApp calls" sub="Customers tap the phone in the chat" foot={d.bar || (on ? <Btn full icon={PhoneCall} onClick={() => app.note('Test call')}>Call 0300 ••• 1188 to test</Btn> : null)}>
      <Say tone={on ? '' : 'wait'} t={on ? `A call rings ${ORDER.find((x) => x.id === d.v.who).label.replace('the person of that chat', 'the person who has the chat')}.` : 'Customers cannot call you.'} s={on ? `From ${d.v.a}:00 to ${d.v.b}:00. This month you picked up 96 of 104 calls.` : 'They see no phone in the chat.'} />
      <Card pad={false} title="0300 ••• 1188" sub="Meher Lane" link={<span className="p8"><Switch label="Calls for Meher Lane" on={on} set={(v) => { setOn(v); app.toast(v ? 'Calls are on' : 'Calls are off', { undo: () => setOn(!v) }); }} /></span>}>
        {on && <>
          <p className="su-sent in">It rings <Val t="Who hears it first?" v={d.v.who} isNew={d.v.who !== d.saved.who} set={(who) => d.set({ who })} options={ORDER} /> from <Val t="Calls from" v={d.v.a} isNew={d.v.a !== d.saved.a} set={(a) => d.set({ a })} options={[8, 9, 10, 11].map((h) => ({ id: h, label: `${h}:00` }))} /> to <Val t="Calls until" v={d.v.b} isNew={d.v.b !== d.saved.b} set={(b) => d.set({ b })} options={[18, 20, 22, 24].map((h) => ({ id: h, label: `${h}:00` }))} dot="." /></p>
          <Toggle title="Say sorry for a missed call" sub="“We missed your call. Write here or pick a time.”" on={miss} set={setMiss} />
          <Row title="People who can pick up" sub="Sana, Nida, Hamza, Rabia, Bilal, Mehwish, Saad" to="people" wrap />
        </>}
      </Card>
      <Card title="0311 ••• 4402" sub={ready ? 'Meher Kids' : 'Meher Kids, not ready for calls yet'} link={ready && <span className="p16"><Live>Works</Live></span>}>
        <div style={{ paddingTop: 8 }}><Checks items={[
          { t: 'The number is connected', done: true },
          { t: 'Meta lets it start 2,000 chats a day', s: 'Needed for calls. Reached on 4 December', done: true },
          { t: 'Switch calls on at Meta', s: step > 2 ? null : 'We ask Meta for you', done: step > 2, now: step === 2, action: step === 2 && B('Switch on') },
          { t: 'Tell Meta where to ring', s: step > 3 ? null : 'WhatsApp Manager, Calls, then paste three values. They stand below, for your developer', done: step > 3, now: step === 3, action: step === 3 && B('I pasted them, check') },
          { t: 'One test call', s: step > 4 ? 'You heard each other' : null, done: ready, now: step === 4, action: step === 4 && B('Call my phone') },
        ]} /></div>
      </Card>
      <Card title="What it costs" pad={false}>
        <Row still title="Customers call you" sub="71 calls in December" trail={<b className="c-go">Free</b>} />
        <Row still title="You call a customer" sub="Meta charges each minute, the price depends on the country" trail={<span className="nw muted">per minute</span>} />
        <Row still title="You ask if you may call" sub="Counts as one message you start" trail={<span className="nw muted">per message</span>} />
      </Card>
      <Dev sub="Phone server for WhatsApp Manager"><Copy label="Server (SIP)" v="sip.your-codesapp" /><Copy label="Port" v="5061" /><Copy label="App number" v="4471••••••20" hint="Meta asks for it once, it cannot be changed later" /></Dev>
    </Page>
  );
}

/* --------------------------------------------- facebook and instagram */
const ACC = [{ id: 'f1', k: 'fp', n: 'Meher Lane', s: 'Facebook page', last: '11:15' }, { id: 'i1', k: 'ig', n: '@meherlane', s: 'Instagram', last: '12:12' }, { id: 'f2', k: 'fp', n: 'Meher Kids', s: 'Facebook page', last: 'Yesterday' }, { id: 'i2', k: 'ig', n: '@meherkids', s: 'Instagram', last: 'Yesterday', bad: true }];
export function Meta() {
  const app = useApp(); const [bad, setBad] = useState(true); const [busy, setBusy] = useState(false); const [on, setOn] = useState({ f1: true, i1: true, f2: true, i2: true }); const [gone, setGone] = useState(false);
  const fix = () => { setBusy(true); setTimeout(() => { setBusy(false); setBad(false); app.toast('Comments are back. 2 new ones came in', { to: 'comments' }); }, app.still ? 0 : 1100); };
  if (gone) return <Page title="Facebook and Instagram" foot={<Btn kind="go" full onClick={() => { setGone(false); app.toast('Connected again'); }}><Channel k="fp" size={24} /> Connect with Facebook</Btn>}><Say t="Nothing is connected." s="Messages and comments from Facebook and Instagram do not come in. Connect them and they land beside your WhatsApp chats." /></Page>;
  return (
    <Page title="Facebook and Instagram" sub="2 pages, 2 Instagram accounts">
      {bad ? <Say tone="stop" t="Comments of @meherkids do not come in." s="Since yesterday, 18:05. Somebody took back one permission at Facebook. Messages and posts still work." action={<Btn kind="go" busy={busy} onClick={fix}>{busy ? 'Waiting for Facebook' : 'Give the permission back'}</Btn>} />
        : <Say t="Everything comes in." s="Messages, comments and posts of both shops. Last one at 12:12." />}
      <Card title="Pages and accounts" pad={false}>{ACC.map((x) => { const b = bad && x.bad; return (
        <div className="su-acc" key={x.id}><div className="row g12"><Channel k={x.k} size={44} /><span className="grow"><b style={{ display: 'block', lineHeight: 1.25 }}>{x.n}</b><span className="t-sm muted">{on[x.id] ? `${x.s}, last ${x.last.toLowerCase()}` : `${x.s}, off`}</span></span><Switch label={x.n} on={on[x.id]} set={(v) => { setOn((o) => ({ ...o, [x.id]: v })); app.toast(v ? `${x.n} is on` : `${x.n} is off`, { undo: () => setOn((o) => ({ ...o, [x.id]: !v })) }); }} /></div>
          {on[x.id] && <div className="su-cans"><Can>Messages</Can>{b ? <Tag tone="stop">No comments</Tag> : <Can>Comments</Can>}<Can>Posts</Can></div>}</div>); })}
      </Card>
      <Card pad={false}><Row title="Add a page" sub="Choose it in the Facebook window" onClick={() => app.note('Facebook window')} /><Row title="Comments" sub="Answer and hide them" to="comments" /><Row title="Posts" sub="Plan for both at once" to="posts" /></Card>
      <Note>Facebook and Instagram let you answer for 24 hours after the last message of a customer. After that you wait until they write again.</Note>
      <Dev sub="Permissions, address for Meta">
        {['Read and answer messages', 'Read and answer comments', 'Publish posts', 'See the list of pages'].map((t, i) => <div className="su-copy" key={t}><span className="grow b6">{t}</span>{bad && i === 1 ? <Tag tone="stop">Missing on @meherkids</Tag> : <Live>Allowed</Live>}</div>)}
        <Copy label="Address for Meta (webhook)" v="https://your-codesapp/webhooks/meta/••••" hint="The same as for WhatsApp" />
        <div className="mt12"><Btn kind="stop" size="sm" onClick={() => app.open(<ConfirmSheet title="Disconnect Facebook and Instagram?" yes="Disconnect all four" onYes={() => setGone(true)}>Messages and comments stop coming in, planned posts do not go out. Old chats stay.</ConfirmSheet>)}>Disconnect</Btn></div>
      </Dev>
    </Page>
  );
}
