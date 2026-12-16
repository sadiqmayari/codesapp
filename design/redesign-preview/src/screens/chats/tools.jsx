/* What opens from a chat: every tool does its job here, none only announces it. */
import { useEffect, useRef, useState } from 'react';
import { Ban, CornerUpLeft, Copy, FileText, Forward, Languages, SendHorizontal, Trash2 } from 'lucide-react';
import { ActionSheet, Btn, Chip, City, Field, IconBtn, Money, PickSheet, Seg, Sheet, Thumb, Toggle, Row, Tag, useApp, useShop } from '../../kit/index.jsx';
import { act, due, itemsText, prod } from '../../data/shop.js';

const patch = (app, id, f) => app.store.set((x) => ({ chats: x.chats.map((y) => (y.id === id ? { ...y, ...f(y) } : y)) }));

/* ---------------------------------------------------------------- message */
const FACES = ['👍', '❤️', '😂', '🙏', '🌸', '😮'];
export function MsgSheet({ m, i, c, onReply }) {
  const app = useApp();
  const react = (e) => { app.close(); patch(app, c.id, (y) => ({ msgs: y.msgs.map((x, n) => (n === i ? { ...x, re: x.re === e ? null : e } : x)) })); };
  const next = (x) => { app.close(); setTimeout(() => app.open(x), 0); };
  const R = (I, t, f) => <Row lead={<I size={22} />} title={t} onClick={f} />;
  return (
    <Sheet title={m.by === 'c' ? c.name : m.by === 'ai' ? 'AI agent' : m.who} sub={m.t || m.text || 'Picture'} flush>
      <div className="ct-faces">{FACES.map((e) => <button type="button" key={e} aria-label={`React ${e}`} aria-pressed={m.re === e} onClick={() => react(e)}>{e}</button>)}</div>
      {R(CornerUpLeft, 'Reply to this', () => { app.close(); onReply(m); })}
      {(m.t || m.text) && R(Languages, 'Show it in English', () => { app.close(); patch(app, c.id, (y) => ({ msgs: y.msgs.map((x, n) => (n === i ? { ...x, tr: EN[x.t] || 'It is already in English.' } : x)) })); })}
      {(m.t || m.text) && R(Copy, 'Copy', () => { app.close(); app.toast('Copied'); })}
      {R(Forward, 'Send it on', () => next(<ForwardSheet m={m} from={c.id} />))}
      {m.by === 'ai' && <div className="ct-ok"><span className="grow">Was this a good answer?</span><Btn size="sm" onClick={() => { app.close(); app.toast('Thank you, it learns from this'); }}>Good</Btn><Btn size="sm" onClick={() => { app.close(); app.go('set-knowledge'); }}>Wrong</Btn></div>}
    </Sheet>
  );
}
const EN = { 'Aur ek mug bhi add kar dein, same address': 'Please add one more mug too, same address.', 'Assalam o alaikum, indigo shawl available hai?': 'Hello, is the indigo shawl available?', 'Parcel kab aaye ga?': 'When will the parcel come?', 'Mera phone band tha, please dobara bhej dein': 'My phone was off, please send it again.', 'کارڈ سے ادائیگی کر دی ہے': 'I have paid by card.' };
function ForwardSheet({ m, from }) {
  const app = useApp(); const s = useShop();
  return <PickSheet title="Send it to" options={s.chats.filter((x) => x.id !== from && x.win).slice(0, 7).map((x) => ({ id: x.id, label: x.name, sub: x.last }))} onPick={(id) => { app.close(); const { by, who, at, re, tr, ...rest } = m; act.send(app.store, id, rest); app.toast(`Sent to ${s.chats.find((x) => x.id === id).name}`, { to: 'chat', p: { id } }); }} />;
}

/* ------------------------------------------------------------- photo, file */
export function PhotoSheet({ c }) {
  const app = useApp();
  const [on, setOn] = useState([]); const [t, setT] = useState(''); const [up, setUp] = useState(null);
  const L = ['shawl', 'mug', 'lamp', 'cushion', 'throw', 'kurta'];
  const go = () => {
    const end = () => { app.close(); on.forEach((p, i) => act.send(app.store, c.id, { k: 'img', p, t: i === on.length - 1 ? t : '', pop: true })); };
    if (app.still) { end(); return; }
    setUp(8); let n = 8; const k = setInterval(() => { n += 23; if (n >= 100) { clearInterval(k); end(); } else setUp(n); }, 190);
  };
  return (
    <Sheet title="Photo or file" sub="JPG, PNG, video, PDF, up to 16 MB" foot={<Btn kind="go" full icon={up ? undefined : SendHorizontal} disabled={!on.length || !!up} onClick={go}>{up ? `Sending ${up}%` : on.length ? `Send ${on.length === 1 ? 'the picture' : `${on.length} pictures`}` : 'Pick one or more'}</Btn>}>
      <div className="stack">
        <div className="grid3">{L.map((p) => { const n = on.indexOf(p); return <button type="button" key={p} className="ct-ph" aria-pressed={n > -1} aria-label={prod(p).title} onClick={() => setOn(n > -1 ? on.filter((x) => x !== p) : [...on, p])}><Thumb p={prod(p)} size={104} />{n > -1 && <i>{n + 1}</i>}</button>; })}</div>
        {on.length > 0 ? <Field label="Words under the picture" value={t} onChange={setT} placeholder="You can leave this empty" />
          : <Btn full kind="soft" icon={FileText} onClick={() => { app.close(); act.send(app.store, c.id, { t: 'Care card, block print.pdf', k: 'file', pop: true }); }}>Send “Care card, block print.pdf”</Btn>}
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------ order in chat */
export function OrderPick({ c }) {
  const app = useApp(); const s = useShop(); const [q, setQ] = useState('');
  const own = s.orders.filter((o) => (q ? `${o.id} ${o.name}`.toLowerCase().includes(q.toLowerCase()) : o.name === c.name)).slice(0, 5);
  return (
    <Sheet title="Send an order" sub="They see the items, the price and where it is">
      <div className="stack">
        <Field label="Number or name" value={q} onChange={setQ} placeholder={c.order || '61676'} />
        <div className="ct-ol">{own.map((o) => <Row key={o.id} lead={<City c={o.city} size={28} />} title={`#${o.id} · ${o.name}`} sub={itemsText(o)} trail={<Money v={o.mode === 'paid' ? o.total : due(o)} size={20} />} onClick={() => { app.close(); act.send(app.store, c.id, { k: 'order', o: o.id, pop: true }); }} />)}
          {!own.length && <p className="muted">{q ? 'No order with this number or name.' : `${c.name} has no order yet. Type a number to find another one.`}</p>}</div>
      </div>
    </Sheet>
  );
}

/* ---------------------------------------------------------------- AI tools */
const START = 'haan ji kal tk dispatch hojaye ga delivery 250 hai';
const FIX = { fix: 'Haan ji, kal tak dispatch ho jaye ga. Delivery Rs 250 hai.', kind: 'Ji zaroor! Kal tak dispatch ho jaye ga, delivery sirf Rs 250 hai. Koi aur sawal ho to batayein.', short: 'Ji, kal dispatch. Delivery Rs 250.' };
const OUT = { en: 'Yes, it will be sent by tomorrow. Delivery is Rs 250.', ur: 'جی، کل تک روانہ ہو جائے گا۔ ڈیلیوری 250 روپے ہے۔', ru: FIX.fix };
export function WordsSheet({ kind, text, use }) {
  const app = useApp();
  const tr = kind === 'tr';
  const [v, setV] = useState(text || START); const [k, setK] = useState(tr ? 'en' : 'fix'); const own = v !== START;
  const tidy = (x) => { const y = x.trim().replace(/\s+/g, ' '); return y ? y[0].toUpperCase() + y.slice(1) + (/[.!?۔]$/.test(y) ? '' : '.') : ''; };
  const out = tr ? (own ? tidy(v) : OUT[k]) : own ? (k === 'kind' ? `Ji zaroor! ${tidy(v)}` : tidy(v)) : FIX[k];
  return (
    <Sheet title={tr ? 'Translate' : 'Fix my text'} foot={<Btn kind="ink" full disabled={!out} onClick={() => { app.close(); use(out); }}>Put it in the message</Btn>}>
      <div className="stack">
        <Field area label="You wrote" value={v} onChange={setV} />
        <Seg value={k} onChange={setK} items={tr ? [{ id: 'en', label: 'English' }, { id: 'ur', label: 'Urdu' }, { id: 'ru', label: 'Roman Urdu' }] : [{ id: 'fix', label: 'Correct' }, { id: 'kind', label: 'Kinder' }, { id: 'short', label: 'Shorter' }]} />
        <div className="ct-out"><Tag ai>AI</Tag><p className={k === 'ur' ? 'ur' : ''}>{out}</p></div>
        <p className="t-sm muted">Nothing is sent until you press send.</p>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------ chat settings */
const LABELS = ['Wedding', 'Wholesale', 'Wants a call', 'Complaint', 'From an ad', 'Gift'];
export function LabelSheet({ c }) {
  const app = useApp(); const [on, setOn] = useState(c.labels || []); const [t, setT] = useState('');
  const all = [...new Set([...LABELS, ...on])];
  return (
    <Sheet title="Labels" sub="To find this chat again" foot={<Btn kind="go" full onClick={() => { app.close(); patch(app, c.id, () => ({ labels: on })); app.toast(on.length ? `Labels: ${on.join(', ')}` : 'No labels'); }}>Keep it</Btn>}>
      <div className="stack"><div className="row wrap g8">{all.map((x) => <Chip key={x} on={on.includes(x)} onClick={() => setOn(on.includes(x) ? on.filter((y) => y !== x) : [...on, x])}>{x}</Chip>)}</div>
        <form className="row g8" style={{ alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); if (t.trim()) { setOn([...on, t.trim()]); setT(''); } }}><div className="grow"><Field label="New label" value={t} onChange={setT} /></div><Btn type="submit" disabled={!t.trim()} onClick={() => { if (t.trim()) { setOn([...on, t.trim()]); setT(''); } }}>Add</Btn></form></div>
    </Sheet>
  );
}
export function WhySheet({ c }) {
  const app = useApp();
  const L = c.by === 'AI' ? [['11:31', 'Read the new order', 'From your online shop'], ['11:32', 'Asked for a yes', 'Template “Order confirmation”'], ['11:32', 'Waits', 'It asks again after 6 hours']] : [['12:36', 'Wrote down the voice note', '14 seconds, Roman Urdu'], ['12:38', 'Looked up the mug', 'Rs 1,150, 5 ready, from your stock'], ['12:38', 'Looked up the delivery time', 'From “Lahore 1 to 2 days” in what it knows'], ['12:38', 'Suggested an answer', `It did not send it. ${c.by || 'A person'} has this chat.`]];
  return <Sheet title="What the AI did here" sub="Today" foot={<Btn full onClick={() => { app.close(); app.go('set-knowledge'); }}>Change what it knows</Btn>}><ol className="ct-why">{L.map(([a, b, d]) => <li key={b}><small>{a}</small><span><b>{b}</b><em>{d}</em></span></li>)}</ol></Sheet>;
}
export function BlockSheet({ c }) {
  const app = useApp(); const [rep, setRep] = useState(false);
  return (
    <Sheet title={`Block ${c.name}?`} sub="You see no new messages and no offers go there" foot={<><Btn grow onClick={app.close}>Keep</Btn><Btn kind="stop" grow icon={Ban} onClick={() => { app.close(); patch(app, c.id, () => ({ blocked: true })); app.toast(`${c.name} is blocked`, { undo: () => patch(app, c.id, () => ({ blocked: false })) }); }}>Block</Btn></>}>
      <Toggle title="Also refuse new orders" sub="The order page warns your team" on={rep} set={setRep} />
    </Sheet>
  );
}

/* ---------------------------------------------------------------- recorder */
export function Recorder({ send, stop }) {
  const app = useApp(); const [n, setN] = useState(app.still ? 4 : 0); const t = useRef(0);
  useEffect(() => { if (app.still) return undefined; t.current = setInterval(() => setN((x) => x + 1), 1000); return () => clearInterval(t.current); }, []);
  return (
    <div className="cmp-r ct-rec"><IconBtn icon={Trash2} label="Throw it away" onClick={stop} /><i /><b className="num">0:{String(n % 60).padStart(2, '0')}</b><span className={`ct-wave ${app.still ? '' : 'go'}`} aria-hidden="true">{[9, 16, 7, 20, 13, 24, 11, 17, 8, 21, 14, 10, 19, 12, 22, 9, 15, 18].map((h, i) => <u key={i} style={{ height: h, animationDelay: `${i * 70}ms` }} />)}</span><button type="button" className="snd" aria-label="Send the voice note" onClick={() => send(Math.max(1, n))}><SendHorizontal size={22} /></button></div>
  );
}
