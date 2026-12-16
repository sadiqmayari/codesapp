/* Privacy, terms and data deletion: one page, three texts. Each part starts
   with one plain sentence, so nobody has to read all of it. */
import { useRef, useState } from 'react';
import { Mail } from 'lucide-react';
import { Btn, Field, Sheet, useApp } from '../../kit/index.jsx';
import { Legal, MAIL, Pub, Top, cx } from './frame.jsx';
import { DELETION, PRIVACY, TERMS } from './legal-text.js';

const PAGES = { privacy: PRIVACY, terms: TERMS, 'data-deletion': DELETION };

/** Writes the email for you. who: 'shop' | 'person' */
function AskSheet({ who }) {
  const app = useApp();
  const [a, setA] = useState(''); const [b, setB] = useState('');
  const person = who === 'person';
  const text = person ? `Please delete my data. I wrote from ${a || '…'} to the shop ${b || '…'}.` : `Please delete ${b || 'everything'} for my shop ${a || '…'}.`;
  return (
    <Sheet title="Data deletion request" sub={`Goes to ${MAIL}`} foot={<Btn kind="go" grow icon={Mail} disabled={!a || (person && !b)} onClick={() => { app.close(); app.toast('Your email app opens with the text ready'); }}>{!a ? (person ? 'Type your number' : 'Type your shop’s name') : person && !b ? 'Type the shop’s name' : 'Open in my email app'}</Btn>}>
      <Field label={person ? 'Your phone number or account name' : 'Name of your shop'} value={a} onChange={setA} />
      <Field label={person ? 'Name of the shop' : 'What should go? (empty means everything)'} value={b} onChange={setB} />
      <blockquote className="ou-mail"><b>Data deletion request</b><p>{text}</p></blockquote>
      {!person && <p className="t-sm muted">Send it from the email of your account, so we know it is you.</p>}
    </Sheet>
  );
}

export function LegalPage({ page }) {
  const app = useApp(); const d = PAGES[page];
  const box = useRef(null); const nav = useRef(null);
  const [on, set] = useState(d.parts[0].id);
  const at = (id) => box.current.querySelector(`#ou-${page}-${id}`);
  const read = () => {
    const b = box.current; const top = b.getBoundingClientRect().top; let now = d.parts[0].id;
    d.parts.forEach((p) => { if (at(p.id).getBoundingClientRect().top - top < 130) now = p.id; });
    if (b.scrollTop + b.clientHeight > b.scrollHeight - 200 && b.scrollTop > 0 && app.wide) now = d.parts[d.parts.length - 1].id;
    if (now === on) return;
    set(now);
    const chip = nav.current?.querySelector(`[data-id="${now}"]`);
    if (chip && !app.wide) nav.current.scrollTo({ left: chip.offsetLeft - 20, behavior: 'smooth' });
  };
  const go = (id) => { const b = box.current; b.scrollTo({ top: at(id).offsetTop - (app.wide ? 10 : 46), behavior: 'smooth' }); };
  return (
    <Pub ref={box} onScroll={read} top={<Top>{app.wide && <Btn size="sm" kind="quiet" to="login">Sign in</Btn>}</Top>}>
      <div className="ou-w">
        <header className="ou-law-h"><h1>{d.title}</h1><p>{d.lead}</p><small>Last changed on {d.date}</small></header>
        <div className="ou-law">
          <nav className="ou-law-n" ref={nav} aria-label="Parts of this page" data-x>{d.parts.map((p) => <button type="button" className="chip" key={p.id} data-id={p.id} aria-pressed={on === p.id} onClick={() => go(p.id)}>{p.t}</button>)}</nav>
          <div>{d.parts.map((p) => (
            <section key={p.id} id={`ou-${page}-${p.id}`}>
              <h2>{p.t}</h2>
              <div className="ou-short"><span>IN SHORT</span><p>{p.short}</p></div>
              {p.steps && <ol className="ou-when">{p.steps.map(([t, s]) => <li key={t}><div><b>{t}</b><p>{s}</p></div></li>)}</ol>}
              {p.body.map((x, i) => (Array.isArray(x) ? <ul key={i}>{x.map((y) => <li key={y}>{y}</li>)}</ul> : <p key={i}>{x}</p>))}
              {p.ask && <Btn icon={Mail} kind={p.ask === 'person' ? 'line' : 'ink'} onClick={() => app.open(<AskSheet who={p.ask} />)}>Write the email for me</Btn>}
              {p.link && <Btn size="sm" to={p.link[0]}>{p.link[1]}</Btn>}
            </section>
          ))}</div>
        </div>
      </div>
      <div className={cx('mt16')} />
      <Legal here={page} />
    </Pub>
  );
}
