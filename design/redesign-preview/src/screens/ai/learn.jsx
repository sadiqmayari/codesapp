/* What it knows, a place to try it, how it does, and the keyword replies. */
import { useState } from 'react';
import { ArrowUp, Check, ChevronDown, FileText, Globe, PenLine, Plus, RotateCcw, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { ActionSheet, Btn, Card, DataList, Drop, Empty, Field, IconBtn, Link, Money, Note, Options, PickSheet, Row, Screen, Search, Seg, Sheet, Split, Switch, Tag, fmt, useApp, useShop } from '../../kit/index.jsx';
import { PRODUCTS } from '../../data/shop.js';
import { PLAN } from '../../data/facts.js';
import { Page, Say, Val, cx } from '../setup/bits.jsx';
import { BOTS, KNOWS, OPEN, THEN, TRY } from './data.js';

/* ------------------------------------------------------------ what it knows */
function Question({ x, done, skip }) {
  const [open, setOpen] = useState(false); const [t, setT] = useState(x.hint || '');
  return (
    <div className={cx('ai-q', open && 'open')}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><span className="grow"><b>{x.q}</b><small>{x.n} people asked</small></span><span className="ai-do">{open ? 'Close' : 'Answer'}</span></button>
      {open && <div className="ai-qa">{x.hint && <small className="muted">Suggested from your older chats. Check it.</small>}<Field area ai={!!x.hint} label="Your answer" value={t} onChange={setT} placeholder="Write it the way you would say it" /><div className="row g8"><Btn kind="go" disabled={!t.trim()} onClick={() => done(t)}>Teach it</Btn><Btn kind="quiet" onClick={skip}>A person answers this</Btn></div></div>}
    </div>
  );
}
function AddSheet({ kind, add }) {
  const app = useApp(); const [t, setT] = useState(''); const [f, setF] = useState(null); const K = { own: ['Write an answer', 'Teach it'], web: ['Read my website', 'Read the pages'], file: ['Read a file', 'Read the file'] }[kind]; const ok = kind === 'file' ? f : t.trim();
  return (
    <Sheet title={K[0]} foot={<Btn kind="go" full disabled={!ok} onClick={() => { app.close(); add(kind, t); }}>{ok ? K[1] : kind === 'file' ? 'Choose a file' : 'Write something first'}</Btn>}>
      {kind === 'own' && <Field area label="One fact, or a question and its answer" value={t} onChange={setT} placeholder="Gift wrapping costs Rs 150" />}
      {kind === 'web' && <Field label="Address of your website" value={t} onChange={setT} placeholder="meherlane.example" hint="Up to 25 pages. You see what it found before it uses it." />}
      {kind === 'file' && <Drop title="Choose a file" sub="PDF, text or Excel" sample="size-guide.pdf" onPick={setF} />}
    </Sheet>
  );
}
export function Knowledge() {
  const app = useApp(); const agent = app.role === 'agent'; const [left, setLeft] = useState(OPEN.map((x) => x.id)); const [own, setOwn] = useState([]); const [q, setQ] = useState(''); const [open, setOpen] = useState(null); const [all, setAll] = useState(false);
  const list = OPEN.filter((x) => left.includes(x.id)); const total = 214 + own.length; const gone = (id) => setLeft((l) => l.filter((y) => y !== id)); const back = (id) => setLeft((l) => [...l, id]);
  const teach = (x, t) => { gone(x.id); setOwn((o) => [t, ...o]); app.toast('It knows this now', { undo: () => { back(x.id); setOwn((o) => o.filter((y) => y !== t)); } }); };
  const add = (k, t) => { if (k === 'own') { setOwn((o) => [t, ...o]); app.toast('It knows this now', { undo: () => setOwn((o) => o.filter((y) => y !== t)) }); } else app.toast(k === 'web' ? 'Reading the website. You get a note when it is done' : 'Reading the file. You get a note when it is done'); };
  const groups = KNOWS.map((g) => (g.id === 'own' ? { ...g, n: g.n + own.length, a: [...own, ...g.a], s: own.length ? 'Last one by you, just now' : g.s } : g));
  const hits = q.trim().length > 1 ? groups.flatMap((g) => g.a.filter((a) => a.toLowerCase().includes(q.toLowerCase())).map((a) => [a, g.t])) : null;
  const plus = () => app.open(<ActionSheet title="Teach it something" items={[{ label: 'Write an answer', icon: PenLine, onClick: () => app.open(<AddSheet kind="own" add={add} />) }, { label: 'Read my website', icon: Globe, onClick: () => app.open(<AddSheet kind="web" add={add} />) }, { label: 'Read a file', icon: FileText, sub: 'PDF, text or Excel', onClick: () => app.open(<AddSheet kind="file" add={add} />) }]} />);
  return (
    <Page title="What it knows" sub={`${total} facts`} foot={<Btn kind="ink" full icon={Plus} onClick={plus}>Teach it something</Btn>}>
      {list.length ? <section className="card ai-open"><div className="ai-oh"><h2>{list.length} {list.length === 1 ? 'question' : 'questions'} it could not answer</h2><p className="muted">This week, {list.reduce((a, x) => a + x.n, 0)} customers had to wait for a person.</p></div>
        {(all ? list : list.slice(0, 3)).map((x) => <Question key={x.id} x={x} done={(t) => teach(x, t)} skip={() => { gone(x.id); app.toast('These chats always go to a person', { undo: () => back(x.id) }); }} />)}
        {list.length > 3 && !all && <div className="c"><Link onClick={() => setAll(true)}>Show {list.length - 3} more</Link></div>}</section>
        : <Note tone="go">It had an answer for everything this week.</Note>}
      <Search value={q} onChange={setQ} placeholder={`Look in ${total} facts`} />
      {hits ? <Card pad={false}>{hits.length ? hits.map(([a, g]) => <Row key={a} still wrap title={a} sub={g} />) : <Empty title="It does not know this" action={<Btn onClick={() => app.open(<AddSheet kind="own" add={add} />)}>Write an answer</Btn>}>Nothing fits “{q}”.</Empty>}</Card>
        : <Card pad={false}>{groups.map((g) => <div key={g.id} className="ai-src"><button type="button" aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)}><span className="code">{g.n}</span><span className="grow"><b>{g.t}</b><small>{g.s}</small></span><ChevronDown size={20} style={{ transform: open === g.id ? 'rotate(180deg)' : 'none' }} /></button>
          {open === g.id && <ul>{g.a.slice(0, 4).map((a) => <li key={a}>{a}</li>)}{g.id === 'shop' || g.id === 'web' ? <li><Link icon={RotateCcw} onClick={() => app.toast('Reading again, about a minute')}>Read again now</Link></li> : null}</ul>}</div>)}</Card>}
      {!agent && <Card pad={false}><Row title="Try it with a question" sub="See the answer and where it came from" to="set-ai-test" /></Card>}
    </Page>
  );
}

/* ------------------------------------------------------------------- try it */
export function TryIt() {
  const app = useApp(); const [log, setLog] = useState([]); const [t, setT] = useState(''); const [open, setOpen] = useState(null); const [bad, setBad] = useState([]);
  const send = (q) => { const x = TRY.find((k) => k.has.some((w) => q.toLowerCase().includes(w))); setLog((l) => [...l, { q, x }]); setOpen(log.length); setT(''); };
  const Why = ({ x }) => <div className="ai-why"><b>Why this answer</b>{x.why.map(([a, b]) => <div key={b}><small>{a}</small><span>{b}</span></div>)}<div className="f"><span>{x.sec} seconds</span><span>Rs {x.cost.toFixed(2)}</span></div></div>;
  const last = log[log.length - 1];
  const foot = <form className="ai-cmp" onSubmit={(e) => { e.preventDefault(); if (t.trim()) send(t.trim()); }}><input value={t} onInput={(e) => setT(e.target.value)} placeholder="Write as a customer" aria-label="Write as a customer" /><button type="submit" aria-label="Send" disabled={!t.trim()}><ArrowUp size={22} strokeWidth={2.6} /></button></form>;
  return (
    <Page title="Try it" sub="Nobody gets these messages" foot={foot} actions={log.length ? <Btn size="sm" kind="quiet" icon={RotateCcw} onClick={() => { setLog([]); setOpen(null); }}>Start again</Btn> : null} aside={app.wide ? last ? <section className="card"><Why x={last.x} /></section> : <Card title="Why this answer"><p className="muted">Write something. Here you see what it looked up and which rule it followed.</p></Card> : null}>
      {!log.length && <Say t="Be a difficult customer." s="The answer comes with its reason: what it looked up and which rule it followed." />}
      {log.map(({ q, x }, i) => <div key={i} className="ai-talk big"><p className="q">{q}</p>{x.a.map((a, k) => <p key={k} className="a">{a}</p>)}
        <div className="row g4 ai-fb">{!app.wide && <Link onClick={() => setOpen(open === i ? null : i)}>{open === i ? 'Hide why' : 'Why this'}</Link>}<button type="button" aria-label="Good answer" onClick={() => app.toast('Thank you, it keeps doing this')}><ThumbsUp size={18} /></button><button type="button" aria-label="Bad answer" aria-pressed={bad.includes(i)} onClick={() => { setBad([...bad, i]); app.toast('Teach it the right answer', { to: 'set-knowledge', toLabel: 'Open' }); }}><ThumbsDown size={18} /></button></div>
        {!app.wide && open === i && <section className="card"><Why x={x} /></section>}</div>)}
      <div className="ai-tr">{TRY.filter((x) => x.t).map((x) => <button type="button" key={x.id} onClick={() => send(x.q)}><small>{x.t}</small><span>{x.q}</span></button>)}</div>
    </Page>
  );
}

/* -------------------------------------------------------------- how it does */
const WRONG = [
  { id: 1, who: 'Nimra S.', q: 'Is the lamp with a bulb?', a: 'Yes, a bulb is included.', by: 'Sana', fix: 'The lamp comes without a bulb. It takes a normal E27.' },
  { id: 2, who: 'Waqar B.', q: 'Kal tak aa jayega?', a: 'Ji, kal tak pohanch jayega.', by: 'Nida', fix: 'Never promise a day. Say how long it usually takes.' },
  { id: 3, who: 'Iman T.', q: 'Can I change the size?', a: 'Please write to our email.', by: 'Hamza', fix: 'Changes are free within 7 days, right here in the chat.' },
];
export function Results() {
  const app = useApp(); const [ok, setOk] = useState([]); const list = WRONG.filter((w) => !ok.includes(w.id));
  return (
    <Page title="How it does" sub="1 to 16 December">
      <section className="card ai-res"><h2>It solved <b className="code">71</b> of 100 chats alone.</h2><p className="muted">In November it was 64. Each chat cost Rs {(PLAN.ai.rs / 640).toFixed(2)}.</p>
        <div className="mt12"><Split fmt={(v) => v} parts={[{ label: 'Solved alone', v: 71, c: 'var(--c1)' }, { label: 'Given to a person', v: 26, c: 'var(--c3)' }, { label: 'Customer left', v: 3, c: 'var(--c2)' }]} /></div></section>
      <Card title="Orders it made"><div className="row between base"><span><span className="code" style={{ fontSize: 36 }}>118</span> <span className="muted">orders</span></span><Money v={512000} size={26} /></div><p className="muted mt8">13 of 100 came back. Your sales agents have 16.</p></Card>
      {list.length ? <section className="card ai-wr"><div className="ai-oh"><h2>{list.length} wrong {list.length === 1 ? 'answer' : 'answers'}</h2><p className="muted">Marked by your team. Correct them once and they do not come back.</p></div>
        {list.map((w) => <div key={w.id}><small className="muted">{w.who}, marked by {w.by}</small><p className="q">{w.q}</p><p className="x"><X size={16} strokeWidth={3} />{w.a}</p><p className="k"><Check size={16} strokeWidth={3} />{w.fix}</p><div className="row g8"><Btn size="sm" kind="ink" onClick={() => { setOk([...ok, w.id]); app.toast('It knows this now', { undo: () => setOk(ok) }); }}>Teach it this</Btn><Btn size="sm" kind="quiet" to="chat" p={{ id: 'ayesha' }}>Open the chat</Btn></div></div>)}</section>
        : <Note tone="go">Every wrong answer is corrected.</Note>}
      <Card title="Why it called a person">{[['Asked for a person', 38], ['Was angry', 24], ['It did not know', 20], ['Payment photo', 13], ['Big order', 5]].map(([t, n]) => <div key={t} className="ai-bar"><span className="row between"><span>{t}</span><b className="code">{n}%</b></span><i style={{ width: `${(n / 38) * 100}%` }} /></div>)}<Link to="set-ai-handoff">Change these rules</Link></Card>
    </Page>
  );
}

/* ---------------------------------------------------------- keyword replies */
const Words = ({ w }) => <span className="ai-ws">{w.map((x) => <b key={x}>{x}</b>)}</span>;
const what = (b) => (b.then === 'msg' ? `“${b.say}”` : b.then === 'ai' ? '' : b.then === 'hook' ? b.say.replace(/^https?:\/\//, '').split('/')[0] : b.say);
/** One rule can do several things, one after the other. */
const stepsOf = (b) => [{ then: b.then, say: b.say }, ...(b.more || [])];
const Doing = ({ b }) => stepsOf(b).map((x, i) => <span key={i}>{i > 0 && ', and then '}{THEN[x.then]} <b>{what(x)}</b></span>);
export function Bots() {
  const app = useApp(); const list = useShop((s) => s.bots) || BOTS; const n = list.filter((b) => b.on).length;
  const flip = (b) => app.store.set({ bots: list.map((x) => (x.id === b.id ? { ...x, on: !x.on } : x)) });
  const open = (b) => app.go('bot', { id: b.id }, { push: true });
  return (
    <Page title="Keyword replies" sub={`${n} on, they go before the assistant`} foot={<Btn kind="ink" full icon={Plus} to="bot" p={{ id: 'new' }}>New reply</Btn>}>
      {app.wide ? <DataList rows={list} onOpen={open} cols={[{ id: 'w', label: 'Somebody writes', cell: (b) => <Words w={b.words} /> }, { id: 't', label: 'Then', cell: (b) => <span><Doing b={b} /></span> }, { id: 'n', label: 'Used in December', r: 1, cell: (b) => <span className="code" style={{ fontSize: 21 }}>{b.n}</span> }, { id: 'on', label: '', r: 1, cell: (b) => <Switch on={b.on} set={() => flip(b)} label={`Reply to ${b.words[0]}`} /> }]} />
        : list.map((b) => <section key={b.id} className={cx('card ai-bot', !b.on && 'off')}><button type="button" onClick={() => open(b)}><p>When somebody writes <Words w={b.words} /></p><p><Doing b={b} /></p></button><div className="row between"><small className="muted">{b.n ? `${b.n} times in December, last ${b.last.charAt(0).toLowerCase()}${b.last.slice(1)}` : `Off. ${b.last}`}</small><Switch on={b.on} set={() => flip(b)} label={`Reply to ${b.words[0]}`} /></div></section>)}
      <p className="t-sm muted" style={{ padding: '0 4px' }}>They keep quiet for 30 minutes after a person has answered.</p>
    </Page>
  );
}
export function Bot() {
  const app = useApp(); const list = useShop((s) => s.bots) || BOTS; const b = list.find((x) => x.id === app.p.id); return <One key={app.p.id || 'new'} b={b} list={list} />;
}
const SAYS = { tpl: ['Size guide', 'Price list', 'Where is my parcel'], who: ['Sana R.', 'Nida F.', 'Hamza Y.', 'Rabia L.'], tag: ['Wants to cancel', 'Wholesale', 'Gift'], pic: PRODUCTS.filter((p) => p.on > 0).map((p) => p.title) };
const MAXSTEPS = 4;
function One({ b, list }) {
  const app = useApp(); const base = b || { words: [], mode: 'has', then: 'msg', say: '', on: true, n: 0, last: '' }; const [v, setV] = useState(base); const set = (x) => setV((o) => ({ ...o, ...x })); const steps = stepsOf(v); const bad = steps.find((x) => x.then !== 'ai' && !x.say.trim()); const put = (l) => set({ ...l[0], more: l.slice(1) }); const step = (i, x) => put(steps.map((y, k) => (k === i ? { ...y, ...x } : y))); const [w, setW] = useState(''); const [t, setT] = useState(b ? `Salam, ${b.words[0]}?` : '');
  const low = t.toLowerCase().trim(); const hit = v.words.length > 0 && low && v.words.some((x) => (v.mode === 'is' ? low.replace(/[?!.]/g, '') === x : low.includes(x)));
  const addW = () => { const x = w.trim().toLowerCase(); if (x && !v.words.includes(x)) set({ words: [...v.words, x] }); setW(''); }; const need = !v.words.length ? 'Add a word first' : bad ? (bad.then === 'hook' ? 'Write the address' : 'Write the answer') : null; const dirty = JSON.stringify(v) !== JSON.stringify(base);
  const save = () => { const old = list; const next = b ? list.map((x) => (x.id === b.id ? { ...v } : x)) : [{ ...v, id: `b${Date.now() % 1e5}`, last: 'not used yet' }, ...list]; app.store.set({ bots: next }); app.go('bots'); app.toast(b ? 'Saved' : 'The reply is on', { undo: () => app.store.set({ bots: old }) }); };
  const test = <Card title="Try it"><input className="ai-in" value={t} onInput={(e) => setT(e.target.value)} placeholder="Write like a customer" aria-label="Write like a customer" />
    <div className="ai-talk mt12">{low ? <p className="q">{t}</p> : null}{hit ? steps.map((x, i) => (x.then === 'msg' ? <p key={i} className="a">{x.say || '…'}</p> : <p key={i} className="a sys">{THEN[x.then]} {what(x)}</p>)) : low ? <p className="a sys">No match, the assistant answers</p> : null}</div></Card>;
  return (
    <Page title={b ? 'Keyword reply' : 'New keyword reply'} sub={b ? `${b.n} times in December` : 'One rule, one sentence'} aside={test} foot={<Btn kind="go" full disabled={!!need || !dirty} onClick={save}>{need || (dirty ? b ? 'Save' : 'Switch it on' : 'Nothing changed yet')}</Btn>}
      actions={b ? <Btn size="sm" kind="quiet" onClick={() => { const old = list; app.store.set({ bots: list.filter((x) => x.id !== b.id) }); app.go('bots'); app.toast('The reply is gone', { undo: () => app.store.set({ bots: old }) }); }}>Remove</Btn> : null}>
      <section className="card ai-rule"><div><h2>When the message <Val t="How to compare" v={v.mode} set={(mode) => set({ mode })} options={[{ id: 'has', label: 'has', sub: 'The word is somewhere in it' }, { id: 'is', label: 'is only', sub: 'Nothing else is written' }]} /></h2>
        <div className="ai-words">{v.words.map((x) => <button type="button" key={x} onClick={() => set({ words: v.words.filter((y) => y !== x) })} aria-label={`Remove ${x}`}>{x}<X size={16} /></button>)}<form onSubmit={(e) => { e.preventDefault(); addW(); }}><input value={w} onInput={(e) => setW(e.target.value)} onBlur={addW} placeholder={v.words.length ? 'Another word' : 'price'} aria-label="Word" /></form></div></div>
        {steps.map((x, i) => <div key={i} className="ai-step"><h2><span className="grow">{i ? 'and then' : 'then'} <Val t="What happens" v={x.then} set={(then) => step(i, { then, say: SAYS[then]?.[0] || '' })} options={Object.entries(THEN).map(([id, label]) => ({ id, label }))} /></span>{i > 0 && <IconBtn icon={X} size={20} label="Remove this step" onClick={() => put(steps.filter((_, k) => k !== i))} />}</h2>
          {x.then === 'msg' && <Field area label="The answer" value={x.say} onChange={(say) => step(i, { say })} placeholder="Write it like in a chat" />}
          {x.then === 'hook' && <Field label="Its address" value={x.say} onChange={(say) => step(i, { say })} placeholder="https://" hint="It gets the name, the number and the message. Your developer knows this as a webhook." />}
          {SAYS[x.then] && <button type="button" className="ai-pick" onClick={() => app.open(<PickSheet title="Which one" value={x.say} options={SAYS[x.then]} onPick={(say) => { step(i, { say }); app.close(); }} />)}><span className="grow">{x.say}</span><ChevronDown size={20} /></button>}</div>)}
        {steps.length < MAXSTEPS && <Btn icon={Plus} onClick={() => put([...steps, { then: 'tag', say: SAYS.tag[0] }])}>And then</Btn>}</section>
      {!app.wide && test}
    </Page>
  );
}
