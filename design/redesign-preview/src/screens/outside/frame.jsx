/* The frames for pages outside the app: the website, small sign-in pages, and
   small parts they share. No app menu here. */
import { forwardRef } from 'preact/compat';
import { useState } from 'react';
import { ChevronDown, Eye, EyeOff } from 'lucide-react';
import { Logo, useApp } from '../../kit/index.jsx';

export const cx = (...a) => a.filter(Boolean).join(' ');
export const MAIL = 'admin@codentra.pk';

/** A public page: a top line, one scrolling page, and on a phone one pinned button. */
export const Pub = forwardRef(function Pub({ top, foot, children, className, onScroll }, ref) {
  const app = useApp();
  return (
    <section className={cx('scr ou', app.still ? '' : app.anim, className)}>
      {top}
      <div className="ou-b" data-scroll ref={ref} onScroll={onScroll}>{children}</div>
      {foot && <div className="ft">{foot}</div>}
    </section>
  );
});

/** Logo on the left, one or two quiet things on the right. */
export function Top({ children, night, to = 'landing', mark }) {
  const app = useApp();
  return (
    <header className={cx('ou-top', night && 'night')}>
      {mark || <button type="button" className="ou-home" aria-label="CodesApp home" onClick={() => app.go(to)}><Logo size={21} /></button>}
      <span className="grow" />{children}
    </header>
  );
}

/** Small pages: the form on paper, on a laptop a dark half with something worth reading. */
export function Auth({ title, sub, children, foot, side, right, states }) {
  const app = useApp();
  return (
    <section className={cx('scr ou ou-auth', app.still ? '' : app.anim)}>
      <div className="ou-a1">
        <Top>{right}</Top>
        <div className="ou-b" data-scroll>
          <div className="ou-form">
            <h1>{title}</h1>{sub && <p className="ou-sub">{sub}</p>}
            {children}
            {app.wide && foot && <div className="ou-go">{foot}</div>}
          </div>
          {states}
        </div>
        {!app.wide && foot && <div className="ft">{foot}</div>}
      </div>
      {app.wide && side && <aside className="ou-a2">{side}</aside>}
    </section>
  );
}

/** Only in this preview: shows what the page looks like in another situation. */
export function States({ items, value, onChange }) {
  return (
    <div className="ou-states"><span>In this preview, also see</span>
      <div>{items.map(([id, label]) => <button type="button" key={id} aria-pressed={value === id} onClick={() => onChange(id)}>{label}</button>)}</div>
    </div>
  );
}

export function Password({ label = 'Password', value, onChange, hint, bad, auto = 'current-password' }) {
  const [show, setShow] = useState(false);
  const I = show ? EyeOff : Eye;
  return (
    <label className="fld"><span>{label}</span>
      <span className={cx('inp', bad && 'ou-bad')}><input type={show ? 'text' : 'password'} value={value} autoComplete={auto} onInput={(e) => onChange(e.target.value)} />
        <button type="button" className="hit" style={{ marginRight: -8 }} aria-label={show ? 'Hide password' : 'Show password'} onClick={(e) => { e.preventDefault(); setShow(!show); }}><I size={21} /></button></span>
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** Questions that open one at a time. items: [[question, answer]] */
export function Faq({ items, start = 0 }) {
  const [on, set] = useState(start);
  return (
    <div className="ou-faq">{items.map(([q, a], i) => (
      <div key={q} className={on === i ? 'on' : ''}>
        <button type="button" aria-expanded={on === i} onClick={() => set(on === i ? -1 : i)}><span className="grow">{q}</span><ChevronDown size={21} /></button>
        {on === i && <p>{a}</p>}
      </div>
    ))}</div>
  );
}

/** Last lines of every public page. */
export function Legal({ here }) {
  const app = useApp();
  const list = [['landing', 'Home'], ['track', 'Track a parcel'], ['partner-apply', 'For agencies'], ['privacy', 'Privacy'], ['terms', 'Terms'], ['data-deletion', 'Delete my data']].filter(([id]) => id !== here);
  return (
    <footer className="ou-foot"><div className="ou-w">
      <nav aria-label="More pages">{list.map(([id, t]) => <button type="button" key={id} onClick={() => app.go(id)}>{t}</button>)}</nav>
      <p>CodesApp is made by Codentra in Pakistan. © 2026 Code Enterprise, {MAIL}</p>
    </div></footer>
  );
}
