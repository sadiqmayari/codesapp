/* Pieces every settings page shares: the first sentence, a value inside a
   sentence, the developer drawer and a small phone to show the result in. */
import { useLayoutEffect, useState } from 'react';
import { Check, ChevronDown, Copy as CopyI } from 'lucide-react';
import { Btn, IconBtn, Link, Options, PickSheet, SaveBar, Screen, Sheet, WaBubble, useApp } from '../../kit/index.jsx';
import { prod } from '../../data/shop.js';
import { MSGS, fill } from '../marketing/data.js';
import { SetScreen } from './frame.jsx';

export const cx = (...a) => a.filter(Boolean).join(' ');
const boss = (role) => role === 'owner';

/** Settings page. The owner gets the list on the left, everybody else a plain page. */
export function Page({ children, aside, ...x }) {
  const app = useApp();
  /* the list on the left opens where you are */
  useLayoutEffect(() => { const n = document.querySelectorAll('.setn'); n.forEach((el) => { const c = el.querySelector('[aria-current=page]'); if (c) el.scrollTop = Math.max(0, c.offsetTop - el.clientHeight / 2); }); }, [app.id, app.wide]);
  const body = aside && app.wide ? <div className="su-two"><div className="stack">{children}</div><div className="stack su-side">{aside}</div></div> : children;
  if (boss(app.role)) return <SetScreen {...x} className={cx(x.className, 'su-page', aside && 'su-broad')}>{body}</SetScreen>;
  return <Screen {...x} className={cx(x.className, 'su-page', aside && 'su-broad')}>{app.wide ? <div className="setb">{body}</div> : body}</Screen>;
}

/** The first block: how it is now, in one sentence. */
export function Say({ t, s, tone, children, action }) {
  return (
    <section className={cx('card su-say', tone)}>
      <h2>{t}</h2>{s && <p className="muted">{s}</p>}
      {children}{action && <div className="su-say-a">{action}</div>}
    </section>
  );
}
/** Working, since when. A word always comes with the dot. */
export const Live = ({ tone = 'go', children }) => <span className={cx('su-live', tone)}><i className={`dot ${tone}`} />{children}</span>;

/** Text and numbers are kept in a draft until somebody saves. Switches are not. */
export function useDraft(init) {
  const [saved, setSaved] = useState(init); const [v, setV] = useState(init);
  const dirty = JSON.stringify(v) !== JSON.stringify(saved);
  return { v, saved, dirty, set: (x) => setV((o) => ({ ...o, ...x })), bar: dirty ? <SaveBar dirty onDrop={() => setV(saved)} onSave={() => setSaved(v)} /> : null };
}

/** A value you can tap inside a sentence. options: ['a'] or [{id,label,sub}] */
export function Val({ t, sub, v, options, set, isNew, dot = '' }) {
  const app = useApp();
  const list = options.map((o) => (typeof o === 'object' ? o : { id: o, label: String(o) }));
  return <span className="su-vw"><button type="button" className={cx('inl su-val', isNew && 'new')} onClick={() => app.open(<PickSheet title={t} sub={sub} value={v} options={list} onPick={(x) => { set(x); app.close(); }} />)}>{list.find((o) => o.id === v)?.label ?? v}</button>{dot}</span>;
}

/** Tokens, ids and addresses. Closed until somebody asks. */
export function Dev({ children, title = 'For your developer', sub, open }) {
  const [on, set] = useState(!!open);
  return (
    <section className="card su-dev">
      <button type="button" className="li" aria-expanded={on} onClick={() => set(!on)}><span className="grow"><span className="li-t">{title}</span>{sub && <span className="li-s" style={{ display: 'block' }}>{sub}</span>}</span><ChevronDown size={21} className="muted" style={{ transform: on ? 'rotate(180deg)' : 'none' }} /></button>
      {on && <div className="su-dev-b">{children}</div>}
    </section>
  );
}
export function Copy({ label, v, hint }) {
  const app = useApp();
  return <div className="su-copy"><span className="grow"><span className="t-sm muted b6">{label}</span><code>{v}</code>{hint && <span className="t-sm muted">{hint}</span>}</span><IconBtn icon={CopyI} size={20} label={`Copy ${label}`} onClick={() => app.toast(`${label} copied`)} /></div>;
}

/* ------------------------------------------------------- messages */
export const msg = (id) => MSGS.find((m) => m.id === id);
/** The message as the customer gets it. `b` overrules the text, `x` the blanks. */
export function Bub({ m, b, x, pic, buttons, bare, at }) {
  return <WaBubble bare={bare} at={at} pic={pic === undefined ? (m?.pic ? prod(m.pic) : null) : pic} body={fill(b ?? m.b, x)} buttons={buttons ?? m.k.map((k) => (/^(Track|Finish|See|Look|Open)/.test(k) ? { label: k, url: true } : k))} />;
}
/** Choose one of the messages Meta has approved. */
export function MsgSheet({ title, sub, ids, value, onPick, x }) {
  const app = useApp(); const [v, set] = useState(value);
  return (
    <Sheet title={title} sub={sub || 'Meta approved all of these'} foot={<Btn kind="ink" full disabled={v === value} onClick={() => { onPick(v); app.close(); app.toast('Message changed', { undo: () => onPick(value) }); }}>{v === value ? 'This one is in use' : `Use “${msg(v).t}”`}</Btn>}>
      <Bub m={msg(v)} x={x} />
      <Options value={v} onChange={set} options={ids.map((id) => ({ id, label: msg(id).t }))} />
      <Link to="template-edit">Write a new message</Link>
    </Sheet>
  );
}

/** A small drawn phone around a live preview. */
export const Mini = ({ children, label }) => <div className="su-mini" role="img" aria-label={label}><div className="su-mini-s" aria-hidden="true">{children}</div></div>;

/** A neutral plate with a letter, for services without a mark in the kit. */
export const Plate = ({ children }) => <span className="su-plate">{children}</span>;

/** Word and tick, for "what works". */
export const Can = ({ ok = true, children }) => <span className={cx('su-can', !ok && 'no')}>{ok ? <Check size={16} strokeWidth={3} /> : <i />}{children}</span>;
