/* Getting in: sign in, create a shop, forgotten password, new password,
   confirm the email, and the sign in page for agencies. */
import { useState } from 'react';
import { ArrowRight, Undo2 } from 'lucide-react';
import { Btn, Checks, Field, Mark, Money, Note, PickSheet, Slip, fmt, useApp, useTear } from '../../kit/index.jsx';
import { PLANS } from '../profit/data.js';
import { Auth, MAIL, Password, States, cx } from './frame.jsx';
import { STEPS, Stage } from './journey.jsx';
import { SHOPS } from './partner-data.js';
import { Strip } from './partner.jsx';

const ME = 'hina@example.com';
const okMail = (v) => /^\S+@\S+\.\S+$/.test(v);

/** A quiet line with one thing to tap in it. */
const Aside = ({ children, label, ...go }) => { const app = useApp(); return <p className="ou-aside">{children} <button type="button" onClick={go.onClick || (() => app.go(go.to, go.p))}>{label}</button></p>; };

/** Our paper on a table: the same slip is written, arrives by email and is filled in. */
const Paper = ({ t, side, children, stub, torn }) => (
  <div className="ou-desk"><Slip stub={stub} torn={torn}><div className="ou-ph"><Mark size={26} /><b>{t}</b><span>{side}</span></div>{children}</Slip></div>
);

/** The email we send, as a slip. Its stub is the button and tears off. */
function Letter({ subject, children, button, to, p, mail, at = 'now' }) {
  const app = useApp(); const [st, tear] = useTear();
  return (
    <div className="ou-mail"><Paper t="CodesApp" side={`Email, ${at}`} torn={st('m').torn} stub={button && <button type="button" className="ou-tear" onClick={() => tear('m', () => app.go(to, p))}><b>{button}</b><ArrowRight size={24} /></button>}>
      <small className="cut">To {mail || app.p.mail || ME}</small><strong>{subject}</strong><p>{children}</p></Paper></div>
  );
}

/* --------------------------------------------------------------- sign in */
function SlipSide() {
  const [i, set] = useState(0);
  return <div className="ou-sidein"><Stage step={i} go={set} /><h2>{STEPS[i][0]}</h2><p>{STEPS[i][1]}</p></div>;
}

/** The working day as a line: when the app is open for this person. */
function DayLine() {
  const pc = (h) => `${(h / 24) * 100}%`;
  return (
    <div className="ou-day"><div className="ou-day-l"><i style={{ left: pc(9), width: pc(10) }} /><em style={{ left: pc(21.67) }} /></div>
      <div className="ou-day-t"><span style={{ left: pc(9) }}>9:00</span><span style={{ left: pc(19) }}>19:00</span><b style={{ left: pc(21.67) }}>Now</b></div></div>
  );
}

export function Login({ state = 'in', notice, partner }) {
  const app = useApp();
  const [st, set] = useState(state);
  const [mail, setMail] = useState(ME); const [pw, setPw] = useState('sample-password');
  const [busy, setBusy] = useState(false);
  const states = <States value={st} onChange={set} items={[['in', 'Normal'], ['wrong', 'Wrong password'], ['hours', 'After working hours'], ['wait', 'Not open yet'], ['mail', 'Email not confirmed'], ['many', 'Too many tries']]} />;
  const side = <SlipSide />;
  if (st === 'hours') return (
    <Auth title="Opens for you at 9:00 tomorrow" sub="Your shop keeps the app closed outside your working hours." side={side} states={states}
      foot={<Btn kind="ink" full={!app.wide} onClick={() => app.toast('Still closed. It is 21:40')}>Try again</Btn>}>
      <DayLine /><p className="ou-txt">You can sign in from 30 minutes before your shift until 30 minutes after it. On your days off it stays open. Need it now? Ask the owner of your shop.</p>
      <Aside label="Use another account" onClick={() => set('in')}>Not you?</Aside>
    </Auth>
  );
  if (st === 'wait') return (
    <Auth title="We are looking at your shop" sub="Usually done within one working day. Nothing to do for you now." side={side} states={states}
      foot={<Btn kind="ink" full={!app.wide} onClick={() => app.toast('Not open yet. We will email you')}>Check again</Btn>}>
      <Checks items={[{ t: 'Shop created', s: 'Meher Lane', done: true }, { t: 'Email confirmed', s: mail, done: true }, { t: 'A person looks at it', s: 'Then we write to you and sign in works', now: true }]} />
      <Aside label="Use another account" onClick={() => set('in')}>Not you?</Aside>
    </Auth>
  );
  if (st === 'mail') return (
    <Auth title="Confirm your email first" sub={`We sent a link to ${mail}. Open it once and you are ready.`} side={side} states={states}
      foot={<Btn kind="ink" full={!app.wide} onClick={() => app.toast(`A new link is on its way to ${mail}`)}>Send a new link</Btn>}>
      <Letter subject="Confirm your email" button="Confirm my email" to="verify">Tap the button so we know this address is yours. The link works for 24 hours.</Letter>
      <Aside label="Use another account" onClick={() => set('in')}>Wrong address?</Aside>
    </Auth>
  );
  const miss = !okMail(mail) ? 'Type your email' : !pw ? 'Type your password' : '';
  const enter = () => { if (app.still) return; setBusy(true); setTimeout(() => app.go('home'), 600); };
  return (
    <Auth title="Good to see you" sub={st === 'in' && !notice ? 'Sign in to your shop.' : null} side={side} states={states}
      foot={<Btn kind="go" full={!app.wide} busy={busy} disabled={!!miss || st === 'many'} onClick={enter}>{st === 'many' ? 'Try again in 10 minutes' : miss || 'Sign in'}</Btn>}>
      {notice === 'reset' && st === 'in' && <Note tone="go">Your new password is saved. Sign in with it.</Note>}
      {notice === 'verified' && st === 'in' && <Note tone="go">Email confirmed. You can sign in as soon as we have opened your shop.</Note>}
      {st === 'wrong' && <Note tone="stop"><b>Email and password do not match.</b> Check both, or set a new password.</Note>}
      {st === 'many' && <Note tone="wait"><b>Too many tries.</b> Wait 10 minutes, or set a new password now.</Note>}
      <Field label="Email" type="email" mode="email" value={mail} onChange={(v) => { setMail(v); if (st === 'wrong') set('in'); }} />
      <Password value={pw} bad={st === 'wrong'} onChange={(v) => { setPw(v); if (st === 'wrong') set('in'); }} />
      <div className="ou-two"><button type="button" onClick={() => app.go('forgot', { mail })}>Forgot your password?</button></div>
      <hr className="hl" />
      <Aside label="Create your shop" to="register">New here?</Aside>
    </Auth>
  );
}

/* ----------------------------------------------------------- create shop */
const NEXT = (mail) => [
  { t: 'Confirm your email', s: mail ? `We sent a link to ${mail}` : 'One tap on the link we send', now: true },
  { t: 'We look at your shop', s: 'Usually within one working day' },
  { t: 'Connect WhatsApp and your shop', s: 'The setup guide goes with you, step by step' },
  { t: 'Book your first order', s: 'Your couriers, your rates' },
];
export function Register({ plan: first = 'growth', agency }) {
  const app = useApp();
  const [st, set] = useState('in');
  const [plan, setPlan] = useState(first);
  const [f, setF] = useState({ shop: '', name: '', mail: '', pw: '' });
  const up = (k) => (v) => { setF((x) => ({ ...x, [k]: v })); if (st === 'used') set('in'); };
  const p = PLANS.find((x) => x.id === plan);
  const from = agency || (st === 'agency' ? 'Northlight Studio' : null);
  const pick = () => app.open(<PickSheet title="Which plan?" sub="Sample prices. You can change it later" value={plan} options={PLANS.map((x) => ({ id: x.id, label: x.name, sub: `Rs ${fmt(x.price)} a month, ${x.has[1]}, ${x.has[0]}` }))} onPick={(v) => { setPlan(v); app.close(); }} />);
  const side = <div className="ou-sidein ou-nt"><h2>What happens next</h2><Checks items={NEXT()} /></div>;
  const states = <States value={st} onChange={(x) => { if (x === 'used') setF({ shop: 'Meher Lane', name: 'Hina M.', mail: ME, pw: 'sample-password' }); set(x); }} items={[['in', 'Normal'], ['used', 'Email already used'], ['agency', 'Invited by an agency'], ['done', 'After sending']]} />;
  if (st === 'done') return (
    <Auth title="Look in your email" sub="One tap there and your part is done." side={side} states={states}
      foot={<Btn full={!app.wide} onClick={() => app.toast('A new link is on its way')}>Send the link again</Btn>}>
      <Letter subject="Confirm your email" button="Confirm my email" to="verify" mail={f.mail}>Welcome to CodesApp{f.name && `, ${f.name.split(' ')[0]}`}. Tap the button so we know this address is yours.</Letter>
      {!app.wide && <Checks items={NEXT(f.mail || ME)} />}
      <Aside label="Change it" onClick={() => set('in')}>Wrong address?</Aside>
    </Auth>
  );
  const miss = !f.shop.trim() ? 'Type the name of your shop' : !f.name.trim() ? 'Type your name' : !okMail(f.mail) ? 'Type your email' : f.pw.length < 8 ? 'Choose a password' : '';
  return (
    <Auth title="Create your shop" side={side} states={states}
      foot={<Btn kind="go" full={!app.wide} disabled={!!miss || st === 'used'} onClick={() => set('done')}>{st === 'used' ? 'Use another email' : miss || `Create ${f.shop.trim()}`}</Btn>}>
      {from && <Note tone="move"><b>{from} invited you.</b> They will see how your shop is doing and can help you set it up. You can switch that off at any time.</Note>}
      <button type="button" className="ou-plan" onClick={pick}><span className="grow"><b>{p.name} plan</b><span>{p.has[1]}, {p.has[0]}. Sample price</span></span><Money v={p.price} size={26} /><u>Change</u></button>
      <Field label="Name of your shop" value={f.shop} placeholder="As your customers know it" onChange={up('shop')} />
      <Field label="Your name" value={f.name} onChange={up('name')} />
      <Field label="Work email" type="email" mode="email" value={f.mail} onChange={up('mail')} />
      {st === 'used' && <Note tone="stop" action={<Btn size="sm" to="login">Sign in instead</Btn>}><b>This email already has a shop.</b></Note>}
      <Password value={f.pw} onChange={up('pw')} auto="new-password" hint={f.pw.length >= 8 ? 'Long enough' : `At least 8 characters${f.pw ? `, ${8 - f.pw.length} more` : ''}`} />
      <p className="ou-fine">By creating your shop you accept the <button type="button" onClick={() => app.go('terms')}>terms</button> and the <button type="button" onClick={() => app.go('privacy')}>privacy page</button>. Nothing is charged until we open your shop.</p>
      <Aside label="Sign in" to="login">Already have a shop?</Aside>
    </Auth>
  );
}

/* -------------------------------------------------------- small pages */
export function Forgot({ mail: first = ME }) {
  const app = useApp();
  const [mail, set] = useState(first); const [sent, send] = useState(false);
  return sent ? (
    <Auth title="Look in your email" sub={`If ${mail} has an account, a link is on its way. It works once.`} side={<SlipSide />}
      states={<States value="b" onChange={() => send(false)} items={[['a', 'Before sending'], ['b', 'After sending']]} />}
      foot={<Btn full={!app.wide} onClick={() => app.toast('Sent again. It can take a minute')}>Send it again</Btn>}>
      <Letter subject="Set a new password" button="Set a new password" to="reset" mail={mail}>Somebody asked for a new password for this address. If it was not you, do nothing: the old one keeps working.</Letter>
      <Aside label="Change it" onClick={() => send(false)}>Wrong address?</Aside>
    </Auth>
  ) : (
    <Auth title="Forgot your password?" sub="It happens. We send you a link to choose a new one." side={<SlipSide />}
      states={<States value="a" onChange={(x) => send(x === 'b')} items={[['a', 'Before sending'], ['b', 'After sending']]} />}
      foot={<Btn kind="go" full={!app.wide} disabled={!okMail(mail)} onClick={() => send(true)}>{okMail(mail) ? 'Send me the link' : 'Type your email'}</Btn>}>
      <Paper t="New password" side="1 of 2" stub={<span className="ou-note">The link comes to this address within a minute. It works once.</span>}><Field label="The email you sign in with" type="email" mode="email" value={mail} onChange={set} /></Paper>
      <Aside label="Back to sign in" to="login">Remembered it?</Aside>
    </Auth>
  );
}

export function Reset({ state = 'in' }) {
  const app = useApp();
  const [st, set] = useState(state); const [pw, setPw] = useState('');
  const left = 8 - pw.length;
  const states = <States value={st} onChange={set} items={[['in', 'Normal'], ['old', 'Old link']]} />;
  if (st === 'old') return (
    <Auth title="This link is used up" sub="A link works once, and only for a short time. Get a fresh one, it takes a minute." side={<SlipSide />} states={states}
      foot={<Btn kind="go" full={!app.wide} to="forgot">Get a new link</Btn>}><Aside label="Back to sign in" to="login">Remembered it?</Aside></Auth>
  );
  return (
    <Auth title="Choose a new password" sub="This is the other half of the slip. Other phones and laptops are signed out." side={<SlipSide />} states={states}
      foot={<Btn kind="go" full={!app.wide} disabled={left > 0} onClick={() => app.go('login', { notice: 'reset' })}>{left > 0 ? (pw ? `${left} more ${left === 1 ? 'character' : 'characters'}` : 'Type a new password') : 'Save and sign in'}</Btn>}>
      <div className="ou-half"><Paper t="New password" side="2 of 2" stub={<div className="ou-fill"><Password label="New password" value={pw} onChange={setPw} auto="new-password" />
        <div className="ou-len" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} className={cx(i < pw.length && 'on')} />)}</div></div>}><small className="cut">For {ME}</small></Paper></div>
      <p className="ou-fine">At least 8 characters. Three words you can remember are better than one short word with signs in it.</p>
    </Auth>
  );
}

export function Verify({ state = 'ok' }) {
  const app = useApp();
  const [st, set] = useState(state);
  const states = <States value={st} onChange={set} items={[['ok', 'Confirmed'], ['busy', 'Checking'], ['old', 'Old link']]} />;
  if (st === 'busy') return <Auth title="One moment" sub="We are confirming your email." states={states} side={<SlipSide />}><div className="ou-wait"><span className="dots"><i /><i /><i /></span></div></Auth>;
  if (st === 'old') return (
    <Auth title="This link did not work" sub="Links last 24 hours and work once. If you already confirmed, just sign in." side={<SlipSide />} states={states}
      foot={<div className="row g12"><Btn grow={!app.wide} to="login">Sign in</Btn><Btn kind="go" grow={!app.wide} onClick={() => app.toast(`A new link is on its way to ${ME}`)}>Send a new link</Btn></div>}>
      <Field label="Send the new link to" type="email" mode="email" value={ME} />
    </Auth>
  );
  return (
    <Auth title="Email confirmed" sub="Your part is done." side={<SlipSide />} states={states}
      foot={<Btn kind="go" full={!app.wide} to="login" p={{ notice: 'verified' }}>Go to sign in</Btn>}>
      <Checks items={[{ t: 'Email confirmed', s: ME, done: true }, { t: 'We look at your shop', s: 'Usually within one working day. We email you when it is open', now: true }, { t: 'Connect WhatsApp and your shop', s: 'The setup guide goes with you' }]} />
      <Note>Have this ready for the setup: your WhatsApp business number, and the sign in of your Shopify or WooCommerce shop.</Note>
    </Auth>
  );
}

/* --------------------------------------------------------- agency sign in */
export function PartnerLogin() {
  const app = useApp();
  const [st, set] = useState('in');
  const [mail, setMail] = useState('rida@example.com'); const [pw, setPw] = useState('sample-password');
  const states = <States value={st} onChange={set} items={[['in', 'Normal'], ['wrong', 'Wrong password'], ['wait', 'Application not answered yet'], ['many', 'Too many tries']]} />;
  const side = <div className="ou-sidein ou-nt"><h2>Your shops, in one list</h2><p>See which client lost WhatsApp, who has not paid, and whose orders stopped, before they call you.</p><ul className="ou-peek">{SHOPS.slice(0, 3).map((s) => <li key={s.id}><div><b>{s.name}</b><span>{s.why}</span></div><Strip v={s.orders} /></li>)}</ul></div>;
  if (st === 'wait') return (
    <Auth title="We are reading your application" sub="Usually answered within one working day." side={side} states={states} foot={<Btn kind="ink" full={!app.wide} onClick={() => app.toast('Not answered yet. We will email you')}>Check again</Btn>}>
      <Checks items={[{ t: 'Application sent', s: 'Northlight Studio', done: true }, { t: 'We talk about what you earn', s: 'You agree on your share with a person at CodesApp', now: true }, { t: 'You get your link', s: 'Each shop that signs up with it is yours' }]} />
      <Aside label={MAIL} onClick={() => app.note('Email')}>Forgot to tell us something?</Aside>
    </Auth>
  );
  return (
    <Auth title="Agency sign in" sub="For people who look after shops. Shop owners sign in somewhere else." side={side} states={states}
      foot={<Btn kind="go" full={!app.wide} disabled={!okMail(mail) || !pw || st === 'many'} to="partner">{st === 'many' ? 'Try again in 10 minutes' : !okMail(mail) ? 'Type your email' : !pw ? 'Type your password' : 'Sign in'}</Btn>}>
      {st === 'wrong' && <Note tone="stop"><b>Email and password do not match.</b> The owner of your agency can give you a new password.</Note>}
      {st === 'many' && <Note tone="wait"><b>Too many tries.</b> Wait 10 minutes and try again.</Note>}
      <Field label="Email" type="email" mode="email" value={mail} onChange={(v) => { setMail(v); if (st === 'wrong') set('in'); }} />
      <Password value={pw} bad={st === 'wrong'} onChange={(v) => { setPw(v); if (st === 'wrong') set('in'); }} />
      <p className="ou-fine">Forgot it? The owner of your agency can reset it for you. Owners write to {MAIL}.</p>
      <hr className="hl" />
      <Aside label="Apply as an agency" to="partner-apply">Not with us yet?</Aside>
      <Aside label="Shop sign in" to="login"><Undo2 size={17} style={{ display: 'inline', verticalAlign: -3 }} /> You have a shop?</Aside>
    </Auth>
  );
}
