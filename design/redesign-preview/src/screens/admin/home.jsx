/* The door, and the first page: which shop needs me today? */
import { useState } from 'react';
import { Bot, ChevronRight, Phone, ShieldCheck } from 'lucide-react';
import { Avatar, Btn, Card, Columns, Field, Lines, Link, Mark, Note, Row, Screen, Sheet, fmt, useApp } from '../../kit/index.jsx';
import { BILLS, INCOME, LOG, QUIET, missed, pulse } from './data.js';
import { agenciesNow, asksNow, income, shopsNow, useAdm, yes } from './state.js';
import { AdminScreen, Beat, Sum, Two, cx } from './frame.jsx';

/* ------------------------------------------------------------------ login */
export function AdminLogin() {
  const app = useApp(); const [step, setStep] = useState(0); const [pass, setPass] = useState(''); const [code, setCode] = useState('');
  const inside = () => app.go('admin', {}, { replace: true });
  const ok = step ? code.length === 6 : pass.length > 3;
  const btn = <Btn kind="go" full disabled={!ok} onClick={() => (step ? inside() : setStep(1))}>{step ? (ok ? 'Open the control room' : 'Type the 6 digits') : ok ? 'Next' : 'Type your password'}</Btn>;
  return (
    <Screen root className="adm-login" foot={app.wide ? null : btn}>
      <div className="adm-door">
        <div className="row g12"><Mark size={44} /><span className="col"><h1>Control room</h1><span className="muted">For the people who run CodesApp</span></span></div>
        {step ? (
          <>
            <Field label="Code from your phone" mode="numeric" value={code} onChange={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} placeholder="6 digits" />
            <button type="button" className="lk" onClick={() => setStep(0)}>Use another account</button>
          </>
        ) : (
          <>
            <Field label="Email" type="email" value="daniyal@codesapp.example" />
            <Field label="Password" type="password" value={pass} onChange={setPass} />
          </>
        )}
        {app.wide && btn}
        <p className="adm-strict"><ShieldCheck size={20} /><span>You are on an allowed network: Office Lahore. Every sign in and every change is written down.</span></p>
      </div>
    </Screen>
  );
}

/* ---------------------------------------------------------------- silence */
const CLOCK = ['6:00', '', '', '7:30', '', '', '9:00', '', '', '10:30', '', '', '12:00', ''];
/** Messages per half hour. The striped part is what should have come. */
export function Silence({ h = 112 }) {
  const max = Math.max(...QUIET.norm);
  return (
    <div className="adm-q">
      <div className="adm-q-b" style={{ height: h }} role="img" aria-label="WhatsApp messages every half hour. They stop at 09:38.">
        {QUIET.norm.map((v, i) => <span key={i}><em style={{ height: `${(v / max) * 100}%` }} className={QUIET.got[i] ? 'ok' : ''} />{QUIET.got[i] > 0 && <i style={{ height: `${(QUIET.got[i] / max) * 100}%` }} />}</span>)}
        <b><span>Last one 09:38</span></b>
      </div>
      <div className="adm-q-x">{CLOCK.map((t, i) => <span key={i}>{t}</span>)}</div>
    </div>
  );
}

/* ------------------------------------------------------ AI runs away sheet */
const AI_HOURS = [['6', 10], ['7', 14], ['8', 22], ['9', 410], ['10', 1120], ['11', 1290], ['12', 1034]];
export function RunawaySheet() {
  const app = useApp(); const { put } = useAdm();
  const stop = () => { app.close(); put('link', 'olive', 1); app.toast('AI is silent in that one chat, everything else goes on', { undo: () => put('link', 'olive', 0) }); };
  return (
    <Sheet title="Two robots talk to each other" sub="Olive Street, Lahore" foot={<><Btn grow icon={Phone} onClick={() => app.note('Call')}>Call Ahmed</Btn><Btn grow kind="go" onClick={stop}>Stop AI in that chat</Btn></>}>
      <Columns data={AI_HOURS.map(([l, v]) => ({ l: `${l}:00`, v }))} hi={5} ticks={2} h={104} name="" fmt={(v) => `Rs ${fmt(v)}`} />
      <p className="t-md">Since 09:20 one number has sent 1,180 messages, each 4 seconds after our answer. That is a machine. It cost Olive Street <b>Rs 3,660</b> so far.</p>
      <p className="t-md">If nothing changes, AI reaches the limit of Rs 10,000 at 15:50 and stops for all their customers.</p>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ today */
/** One line of "if you do nothing": when, what, and how to stop it. */
const Then = ({ at, day, tone, title, sub, children }) => (
  <li className={cx('adm-then', tone)}><time><b>{at}</b>{day && <small>{day}</small>}</time><div><b>{title}</b><p>{sub}</p>{children && <Two>{children}</Two>}</div></li>
);

export function AdminHome() {
  const app = useApp(); const { m, put } = useAdm(); const shops = shopsNow(m); const by = (id) => shops.find((s) => s.id === id) || {};
  const live = shops.filter((s) => s.st === 'live'); const waits = shops.filter((s) => s.st === 'wait'); const y = yes(m); const inc = income(shops); const before = INCOME.rs[INCOME.rs.length - 1];
  const noor = by('noor'); const olive = by('olive').worry; const tiny = by('tiny'); const bill = BILLS.find((b) => b.shop === 'tiny');
  const push = (id, p) => app.go(id, p, { push: true });
  const sendLink = () => { put('link', 'noor', 1); app.toast('Link sent to Sana on her own phone', { undo: () => put('link', 'noor', 0) }); };
  const more = () => { put('more', 'tiny', 19); app.toast('Tiny Steps has until 19 December', { undo: () => put('more', 'tiny', 0) }); };
  const paid = () => { put('paid', bill.no, 1); app.toast('Rs 16,740 from Tiny Steps, marked as paid', { undo: () => put('paid', bill.no, 0) }); };
  const letIn = (s) => { put('st', s.id, 'live'); app.toast(`${s.name} is in. ${s.owner.split(' ')[0]} gets an email`, { undo: () => put('st', s.id, 'wait') }); };
  const ready = waits.filter((s) => s.mail);
  const foot = !m.link.noor ? <Btn kind="go" full onClick={sendLink}>Send Noor Attire a new link</Btn>
    : olive ? <Btn kind="go" full onClick={() => app.open(<RunawaySheet />)}>Stop the robot at Olive Street</Btn>
      : tiny.worry?.n === 3 ? <Btn kind="go" full onClick={more}>Give Tiny Steps 3 more days</Btn>
        : ready.length ? <Btn kind="go" full onClick={() => letIn(ready[0])}>Let {ready[0].name} in</Btn>
          : y.asks ? <Btn kind="go" full onClick={() => push('admin-requests')}>Answer {y.asks} plan {y.asks > 1 ? 'changes' : 'change'}</Btn> : null;
  const rest = [
    y.asks && { t: 'Plan changes', s: asksNow(m).map((a) => by(a.id).name).join(', '), n: y.asks, to: 'admin-requests' },
    y.ags && { t: 'Agency wants to join', s: agenciesNow(m).filter((a) => a.st === 'new').map((a) => `${a.name}, ${a.city}`).join(', '), n: y.ags, to: 'admin-agencies' },
    y.letters && { t: 'Letters to new shops', s: 'Nothing goes out before you read it', n: y.letters, to: 'admin-sales' },
    y.posts && { t: 'Posts for our own pages', s: 'The first is planned for 18:30', n: y.posts, to: 'admin-creative' },
  ].filter(Boolean);
  const msgs = live.reduce((a, s) => a + s.msgs, 0); const now = inc.Rs - before;
  const quiet = shops.filter((s) => s.st !== 'wait').sort((a, b) => b.orders - a.orders).slice(0, app.wide ? 12 : 5);
  return (
    <AdminScreen title={app.wide ? 'Today' : 'Control room'} sub="Wed 16 December, 12:40" foot={foot}>
      <div className="adm-cols">
        <div className="stack">
          <section className="card adm-alarm">
            <div className="row g12 top"><div className="grow"><h2>{m.link.noor ? 'Noor Attire has a new link' : 'Noor Attire hears nothing'}</h2>
              <p>{m.link.noor ? 'Sana got it at 12:40. When she opens it and signs in, the bars come back here.' : <>No WhatsApp message came in for 3 hours. Meta does not accept the shop’s key any more. About <b>{fmt(missed)} messages</b> are missing.</>}</p></div></div>
            <Silence />
            <div className="row g8 wrap"><Btn size="sm" icon={Phone} onClick={() => app.note('Call')}>Call Sana</Btn><Btn size="sm" kind="soft" onClick={() => push('admin-client', { id: 'noor' })}>See the shop</Btn></div>
          </section>
          <Card title="If you do nothing" pad={false} className="adm-o1">
            <ol className="adm-thens">
              {olive && <Then at="15:50" day="today" tone="stop" title="AI stops answering at Olive Street" sub="It cost Rs 3,900 today, a normal day costs Rs 240."><Btn size="sm" icon={Bot} onClick={() => app.open(<RunawaySheet />)}>See why</Btn></Then>}
              {tiny.worry?.n === 3 && <Then at="00:10" day="tonight" tone="wait" title="Tiny Steps is paused" sub="Rs 16,740, 3 days late. Maryam says she pays on Friday."><Btn size="sm" onClick={more}>3 more days</Btn><Btn size="sm" kind="soft" onClick={paid}>It is paid</Btn></Then>}
              <Then at="17 Dec" title="Glow Shelf has to pay Rs 43,800" sub="They always paid in time." />
              {tiny.worry?.n === 7 && <Then at={`${m.more.tiny} Dec`} title="Tiny Steps is paused" sub={`Rs 16,740. You gave them ${m.more.tiny - 16} more days.`} />}
              <Then at="28 Dec" title="Glow Shelf is full" sub="57,400 of 60,000 contacts. New buyers still come in, but no broadcast reaches them." />
            </ol>
          </Card>
          <Card title="Every shop, the last 14 days" sub="Orders a day" link={<Link onClick={() => push('admin-clients')}>All {shops.length}</Link>} pad={false} className="adm-o3">
            <div className="adm-pulse">{quiet.map((s) => <button type="button" key={s.id} onClick={() => push('admin-client', { id: s.id })}><span className="grow"><b className="cut">{s.name}</b><small className={s.worry ? `c-${s.worry.tone}` : ''}>{s.worry ? s.worry.t : `${fmt(s.msgs)} messages today`}</small></span><Beat pts={pulse(s)} /></button>)}</div>
          </Card>
        </div>
        <div className="stack">
          {(waits.length > 0 || rest.length > 0) && <Card title="Waits for your yes" pad={false} className="adm-o2">
            {waits.map((s) => (
              <div key={s.id} className="adm-in">
                <button type="button" onClick={() => push('admin-client', { id: s.id })}><Avatar name={s.name} /><span className="grow"><b>{s.name}, {s.city}</b><small>{s.mail ? s.says : 'Has not confirmed the email yet'}</small></span></button>
                {s.mail ? <Btn size="sm" onClick={() => letIn(s)}>Let in</Btn> : <Btn size="sm" kind="soft" onClick={() => app.toast(`Email sent again to ${s.owner.split(' ')[0]}`)}>Email again</Btn>}
              </div>
            ))}
            {rest.map((r) => <Row key={r.to} title={r.t} sub={r.s} trail={<><span className="code" style={{ fontSize: 24 }}>{r.n}</span><ChevronRight size={20} className="chev" /></>} onClick={() => push(r.to)} />)}
          </Card>}
          <Card className="adm-o4"><div className="row between top g8"><div><span className="b6 muted">Shops pay us a month</span><div className="mt4"><Sum o={inc} size={38} /></div></div><Link onClick={() => push('admin-billing')}>Bills</Link></div>
            <p className="mt8">{now < 0 ? <>Rs {fmt(now)} less than in November: Corner Crockery is paused.</> : <>Rs {fmt(now)} more than in November.</>}</p>
            <div className="mt12"><Lines series={[{ name: 'a month', c: 'var(--c1)', pts: [...INCOME.rs, inc.Rs] }]} labels={[...INCOME.labels, 'Dec']} h={104} area /></div>
          </Card>
          <Card title="The machine is calm" className="adm-o5">
            <div className="adm-calm"><span><b>{fmt(msgs)}</b>messages today</span><span><b>2 s</b>longest wait</span><span><b>03:00</b>last backup</span><span><b>44%</b>memory in use</span></div>
            {!m.ai && <div className="mt12"><Note tone="stop" action={<Btn size="sm" onClick={() => push('admin-ai')}>Open AI</Btn>}>AI is off for all shops.</Note></div>}
          </Card>
          <Card title="Just happened" link={<Link onClick={() => push('admin-audit')}>History</Link>} className="adm-o6"><ul className="adm-just">{LOG.slice(0, 4).map((l) => <li key={l.id}><time>{l.at}</time><span><b>{l.who}</b> {l.t.replace('{shop}', by(l.shop).name || '')}</span></li>)}</ul></Card>
        </div>
      </div>
    </AdminScreen>
  );
}
