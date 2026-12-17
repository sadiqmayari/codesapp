/* Two forms strangers fill in: a creator who wants to show a shop's products,
   and an agency that wants to bring its clients. */
import { useState } from 'react';
import { Check, ChevronLeft, FileText } from 'lucide-react';
import { Btn, Checks, Chip, Choose, City, Field, Note, Pic, Seg, Screen, Sheet, fmt, useApp } from '../../kit/index.jsx';
import { CITY, PRODUCTS } from '../../data/shop.js';
import { FORMS } from '../marketing/data.js';
import { Auth, MAIL, Password, Pub, States, Top, cx } from './frame.jsx';

/** Like the kit's Wizard, but the first step can go back to the cover page. */
function Steps({ name, steps, finish, onFinish, onLeave }) {
  const [i, set] = useState(0);
  const s = steps[i]; const last = i === steps.length - 1;
  return (
    <div className="ou-wz"><Screen title={s.title} sub={`${name}, step ${i + 1} of ${steps.length}`} back={() => (i ? set(i - 1) : onLeave())}
      under={<div className="wz" aria-hidden="true">{steps.map((x, k) => <i key={x.title} className={k < i ? 'd' : k === i ? 'now' : ''} />)}</div>}
      foot={<Btn kind={last ? 'go' : 'ink'} full disabled={!!s.miss} onClick={() => (last ? onFinish() : set(i + 1))}>{s.miss || (last ? finish : 'Next')}</Btn>}>
      <div className="wz-b">
        <ol className="wz-l only-wide">{steps.map((x, k) => <li key={x.title} className={k === i ? 'now' : k < i ? 'd' : ''}><button type="button" disabled={k > i} onClick={() => set(k)}><span>{k < i ? <Check size={15} strokeWidth={3.4} /> : k + 1}</span>{x.title}</button></li>)}</ol>
        <div className="stack" key={i}>{s.body}</div>
      </div>
    </Screen></div>
  );
}

/* --------------------------------------------------------------- creators */
const KINDS = ['Show the product', 'With my face', 'Hands only', 'Voice-over', 'Review', 'Before and after', 'Tips'];
const ShopTop = ({ back }) => <header className="ou-shop">{back && <button type="button" className="ib" aria-label="Back" style={{ marginLeft: -14 }} onClick={back}><ChevronLeft size={27} /></button>}<span className="ou-shop-m" aria-hidden="true">ML</span><b className="grow">Meher Lane</b></header>;
/** A tick with its whole text as the target. */
const Agree = ({ on, set, children }) => <button type="button" role="checkbox" aria-checked={on} className="ou-agree" onClick={() => set(!on)}><span className={cx('ck', on && 'on')}><Check size={17} strokeWidth={3.4} /></span><span className="grow">{children}</span></button>;

const RULES = [
  ['What you get', 'The products you picked, sent for free. They are yours to keep. No money is paid.'],
  ['What you do', 'You post the videos you promised within 14 days after the parcel came, and you send the links.'],
  ['Say that it was a gift', 'Write “gift” or “ad” under the video. People should know.'],
  ['Be honest', 'Say what you think. Please tell the shop first when something is broken.'],
  ['Your videos', 'Meher Lane may show them in ads and on its pages, also later. Your name stays on them.'],
  ['If it does not work out', 'Write to the shop on WhatsApp. If you cannot make the videos, send the products back.'],
  ['Your details', 'Used only for this. Ask the shop and they are deleted.'],
];
function RulesSheet({ onYes }) {
  const app = useApp();
  return <Sheet title="The terms, in short" sub="Between you and Meher Lane" foot={<Btn kind="ink" full onClick={() => { onYes(); app.close(); }}>I accept them</Btn>}><ol className="ou-terms">{RULES.map(([t, s]) => <li key={t}><b>{t}</b>{s}</li>)}</ol></Sheet>;
}

export function PrApply({ state = 'open' }) {
  const app = useApp(); const form = FORMS[0];
  const [st, go] = useState(state);
  const [f, setF] = useState({ name: '', phone: '', mail: '', ig: '', tt: '', fans: '', about: 'Women', kinds: [], want: [], say: '', n: 2, to: '', street: '', area: '', near: '', city: '', ads: false, terms: false });
  const up = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const flip = (k, v, max = 9) => setF((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v].slice(-max) }));
  const shelf = PRODUCTS.filter((p) => p.shop === 'lane' && p.on > 20).slice(0, 6);
  const states = <States value={st} onChange={go} items={[['open', 'Open'], ['sent', 'After sending'], ['closed', 'Form closed']]} />;

  if (st === 'closed') return (
    <Pub top={<ShopTop />}><div className="ou-done"><h1 className="ou-lead">This form is closed</h1><p className="ou-p">Meher Lane has found its creators for this one. Follow the shop to see the next call.</p></div>{states}</Pub>
  );
  if (st === 'sent') return (
    <Pub top={<ShopTop />}><div className="ou-done"><h1 className="ou-lead">Thank you{f.name && `, ${f.name.split(' ')[0]}`}</h1><p className="ou-p">Meher Lane reads each one. If it is a yes, they write to you on WhatsApp.</p>
      <Checks items={[{ t: 'You sent it', s: 'Just now', done: true }, { t: 'The shop looks at your page', s: 'If it fits, they write to you', now: true }, { t: 'The parcel comes to you', s: 'Nothing to pay at the door' }, { t: `You post ${f.n} videos`, s: 'And send the shop the links' }]} />
      <Note>Your address is used only if the answer is yes.</Note></div>{states}</Pub>
  );
  if (st === 'open') return (
    <Pub className="ou-pr" top={<ShopTop />} foot={!app.wide && <Btn kind="go" full onClick={() => go('form')}>Yes, I want to take part</Btn>}>
      <div className="ou-w ou-pr-in">
        <div><h1 className="ou-lead">Make 2 videos, keep the gifts</h1><p className="ou-p" style={{ marginTop: 12 }}>{form.t}. {form.say} Pick what you would like to show, we send it to you for free.</p>
          <ol className="ou-lines" style={{ marginTop: 22 }}><li><b>1</b><span><strong>You tell us about your page</strong>About 3 minutes, on your phone</span></li><li><b>2</b><span><strong>We choose and send a parcel</strong>You pay nothing at the door</span></li><li><b>3</b><span><strong>You post 2 or 3 videos</strong>In your own way, on your own page</span></li></ol>
          {app.wide && <div className="mt16"><Btn kind="go" onClick={() => go('form')}>Yes, I want to take part</Btn></div>}</div>
        <div className="ou-pr-pics">{shelf.slice(0, 4).map((p, i) => <Pic key={p.id} p={p} ratio={i % 3 ? '1/1' : '4/5'} round={6} />)}</div>
      </div>{states}
    </Pub>
  );
  const list = [
    { title: 'You', miss: !f.name.trim() ? 'Type your name' : f.phone.replace(/\D/g, '').length < 10 ? 'Type your WhatsApp number' : !/^\S+@\S+\.\S+$/.test(f.mail) ? 'Type your email' : !f.ig.trim() ? 'Type your Instagram name' : !f.fans ? 'Say how many follow you' : '',
      body: <><Field label="Your name" value={f.name} onChange={up('name')} /><Field label="WhatsApp number" type="tel" mode="tel" value={f.phone} placeholder="03xx xxx xxxx" onChange={up('phone')} /><Field label="Email" type="email" mode="email" value={f.mail} onChange={up('mail')} />
        <Field label="Instagram name" lead={<span className="muted">@</span>} value={f.ig} onChange={(v) => up('ig')(v.replace(/^@/, ''))} hint="Or paste the link to your page" /><Field label="TikTok or YouTube (optional)" value={f.tt} onChange={up('tt')} /><Field label="How many people follow you?" mode="numeric" value={f.fans} placeholder="12,000" onChange={(v) => { const n = v.replace(/\D/g, ''); up('fans')(n ? fmt(+n) : ''); }} /></> },
    { title: 'Your videos', miss: !f.kinds.length ? 'Pick a kind of video' : f.say.trim().length < 10 ? 'Tell us your idea' : '',
      body: <><div><span className="lbl">Who are your videos for?</span><Seg value={f.about} onChange={up('about')} items={['Women', 'Men', 'Kids']} /></div>
        <div><span className="lbl">What do you make? Pick all that fit</span><div className="ou-tags">{KINDS.map((k) => <Chip key={k} on={f.kinds.includes(k)} onClick={() => flip('kinds', k)}>{k}</Chip>)}</div></div>
        <div><span className="lbl">How many videos will you post?</span><Seg value={f.n} onChange={up('n')} items={[{ id: 2, label: '2 videos' }, { id: 3, label: '3 videos' }]} /></div>
        <Field area={4} label="Your idea, and why us" value={f.say} placeholder="A morning at home before a wedding, the shawl in natural light…" onChange={up('say')} hint="Two or three sentences are enough" /></> },
    { title: 'What would you show?', miss: '',
      body: <><p className="ou-p">Pick up to two, or leave it to the shop.</p><div className="ou-picks">{shelf.map((p) => { const on = f.want.includes(p.id); return <button type="button" key={p.id} aria-pressed={on} onClick={() => flip('want', p.id, 2)}><span className={cx('ck', on && 'on')}><Check size={17} strokeWidth={3.4} /></span><Pic p={p} ratio="1/1" /><b>{p.title}</b><span className="t-sm muted">{p.variant}</span></button>; })}</div></> },
    { title: 'Where do we send it?', miss: !f.to.trim() && !f.name ? 'Who takes the parcel?' : !f.street.trim() ? 'Type your house number' : !f.area.trim() ? 'Type your street and area' : !f.city ? 'Pick your city' : '',
      body: <><Note>Used only if the shop says yes.</Note><Field label="Who takes the parcel?" value={f.to || f.name} onChange={up('to')} /><Field label="House, flat or plot" value={f.street} onChange={up('street')} /><Field label="Street and area" value={f.area} onChange={up('area')} /><Field label="A known place nearby" value={f.near} onChange={up('near')} placeholder="Opposite the park, next to the bakery" />
        <Choose label="City" value={f.city} options={[...(f.city ? [] : [{ id: '', label: 'Pick a city' }]), ...Object.entries(CITY).map(([id, label]) => ({ id, label, lead: <City c={id} size={22} /> }))]} onChange={up('city')} /></> },
    { title: 'Last check', miss: !f.ads || !f.terms ? `Tick ${!f.ads && !f.terms ? 'both boxes' : 'the other box'}` : '',
      body: <><p className="ou-lead" style={{ fontSize: 38 }}>{f.n} videos for Meher Lane, from @{f.ig || 'you'}</p>
        <Agree on={f.ads} set={up('ads')}>I give Meher Lane lifetime access to run ads on the content I create for this collaboration.</Agree>
        <Agree on={f.terms} set={up('terms')}>I have carefully read and accept all the terms and conditions.</Agree>
        <div><Btn icon={FileText} onClick={() => app.open(<RulesSheet onYes={() => up('terms')(true)} />)}>Read the terms</Btn></div></> },
  ];
  return <Steps name="Meher Lane" steps={list} finish="Send to Meher Lane" onFinish={() => go('sent')} onLeave={() => go('open')} />;
}

/* --------------------------------------------------------------- agencies */
const HOW = [
  ['Apply', 'A person reads it, usually within one working day.'],
  ['Agree on your share', 'You and CodesApp decide together what you earn.'],
  ['Share your link', 'Each shop that signs up with it is your client.'],
  ['Earn when they pay', 'Your part of each invoice a client has paid. Clients pay CodesApp directly.'],
];
const HowList = () => <ol className="ou-lines">{HOW.map(([t, s], i) => <li key={t}><b>{i + 1}</b><span><strong>{t}</strong>{s}</span></li>)}</ol>;
const CLIENTS = ['Not sure yet', '1 to 5', '6 to 20', '21 to 50', 'More than 50'];

export function PartnerApply() {
  const app = useApp();
  const [st, go] = useState('read');
  const [f, setF] = useState({ agency: '', name: '', phone: '', mail: '', pw: '', site: '', city: '', n: CLIENTS[0], about: '' });
  const [more, setMore] = useState(false);
  const up = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const states = <States value={st === 'sent' ? 'sent' : 'read'} onChange={go} items={[['read', 'Normal'], ['sent', 'After sending']]} />;
  const side = <div className="ou-sidein ou-nt"><h2>How it works</h2><HowList /><p style={{ minHeight: 0 }}>You see each client’s shop in one list. A client can switch your access off at any time.</p></div>;
  if (st === 'sent') return (
    <Auth title="Application sent" sub={`We answer ${f.mail || 'by email'}, usually within one working day.`} side={side} states={states} foot={<Btn full={!app.wide} to="landing">Back to the website</Btn>}>
      <Checks items={[{ t: 'Application sent', s: f.agency || 'Your agency', done: true }, { t: 'We read it and call you', s: 'You agree on your share together', now: true }, { t: 'You get your link', s: 'Sign in works from that moment' }]} />
      <p className="ou-fine">Something to add? Write to {MAIL}.</p>
    </Auth>
  );
  if (st === 'read' && !app.wide) return (
    <Pub top={<Top><Btn size="sm" kind="quiet" to="partner-login">Sign in</Btn></Top>} foot={<Btn kind="go" full onClick={() => go('form')}>Apply as an agency</Btn>}>
      <div className="ou-done" style={{ paddingTop: 18 }}><h1 className="ou-lead">Your clients’ shops, in one list</h1><p className="ou-p">You bring the shops and look after them. We run the app, the invoices and the support behind it.</p><HowList /><Note>A client can switch off your access to their shop at any time.</Note></div>{states}
    </Pub>
  );
  const miss = !f.agency.trim() ? 'Type your agency’s name' : !f.name.trim() ? 'Type your name' : f.phone.replace(/\D/g, '').length < 10 ? 'Type your phone number' : !/^\S+@\S+\.\S+$/.test(f.mail) ? 'Type your email' : f.pw.length < 8 ? 'Choose a password' : '';
  return (
    <Auth title="Who are you?" side={side} states={app.wide && states} right={!app.wide ? <Btn size="sm" kind="quiet" onClick={() => go('read')}>How it works</Btn> : null}
      foot={<Btn kind="go" full={!app.wide} disabled={!!miss} onClick={() => go('sent')}>{miss || 'Send application'}</Btn>}>
      <Field label="Name of your agency" value={f.agency} onChange={up('agency')} />
      <Field label="Your name" value={f.name} onChange={up('name')} />
      <Field label="Phone or WhatsApp" type="tel" mode="tel" value={f.phone} placeholder="03xx xxx xxxx" onChange={up('phone')} />
      <Field label="Work email" type="email" mode="email" value={f.mail} onChange={up('mail')} />
      <Password value={f.pw} onChange={up('pw')} auto="new-password" hint="At least 8 characters. You sign in with it once we say yes" />
      <div><span className="lbl">How many shops could you bring in 6 months?</span><div className="ou-tags">{CLIENTS.map((c) => <Chip key={c} on={f.n === c} onClick={() => up('n')(c)}>{c}</Chip>)}</div></div>
      {more ? <><Field label="Website (optional)" value={f.site} onChange={up('site')} /><Field label="City (optional)" value={f.city} onChange={up('city')} /><Field area label="What do you do for shops? (optional)" value={f.about} onChange={up('about')} /></>
        : <button type="button" className="lk" style={{ alignSelf: 'flex-start', marginLeft: -10 }} onClick={() => setMore(true)}>Add website, city and a few words</button>}
      <p className="ou-fine">By sending this you accept the <button type="button" onClick={() => app.go('terms')}>terms</button> and the <button type="button" onClick={() => app.go('privacy')}>privacy page</button>.</p>
    </Auth>
  );
}
