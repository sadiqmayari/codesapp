/* New shops: the letters AI has written, read one after another before they go out. */
import { useState } from 'react';
import { Check, MessageCircle, Pencil, Plus, RefreshCw, Send } from 'lucide-react';
import { Btn, Card, Chips, Empty, Field, Link, Options, Row, Search, Sheet, Slider, Tabs, Tag, Toggle, useApp } from '../../kit/index.jsx';
import { useAdm } from './state.js';
import { AdminScreen, cx } from './frame.jsx';

const L = (id, name, city, sells, n, why, head, text) => ({ id, name, city, sells, n, why, head, text });
const LETTERS = [
  L('l1', 'Lampistan', 'Lahore', 'Lamps and lights', 91, ['Writes “order on WhatsApp” on every product', 'Sends with two couriers', '214 products'], 'The question you answer 30 times a day', 'Your lamps come with the same question again and again: does the bulb fit? It stands under every product on your page, with a WhatsApp number next to it.\n\nCodesApp puts that chat, the order and the parcel on one page. Your team sees who waits longest, and simple questions can be answered at night too.\n\nMay I show you with three of your own lamps? It takes 15 minutes.'),
  L('l2', 'Chiniot Corner', 'Chiniot', 'Wooden furniture', 84, ['Asks for an advance on big pieces', 'Phone number on every page', '96 products'], 'Advance paid, rest at the door', 'On your page you ask for an advance and collect the rest at the door. Most systems cannot keep those two apart, and the courier takes the wrong amount.\n\nIn CodesApp the advance stands on the order, and the courier gets only what is still open.\n\nShall I show you how one of your tables would look in it?'),
  L('l3', 'Mitthu Kids', 'Karachi', 'Clothes for children', 79, ['Answers comments with a phone number', 'Three sizes charts', '380 products'], 'Comments that become orders', 'Under your last video 41 people asked for the price. 18 of them got an answer.\n\nCodesApp brings comments, Instagram and WhatsApp into one list, so nobody is forgotten.\n\nMay I send you a short video that shows it?'),
  L('l4', 'Hunza Pantry', 'Gilgit', 'Dry fruit and honey', 72, ['Sells most in winter', 'One person on the phone'], 'Winter is coming, and you are one person', 'Your honey page says: please be patient, we answer one by one. In December that must be a long line.\n\nCodesApp answers the simple questions at once and keeps the difficult ones for you.\n\nWould Thursday at 11 suit you for a short call?'),
  L('l5', 'Needle and Nine', 'Sialkot', 'Sport clothes', 68, ['Many returns, says its own page', '140 products'], 'Parcels that come back', 'Your page has a whole chapter about returned parcels. One call before sending saves most of them.\n\nCodesApp asks every buyer on WhatsApp if the order is right, before you pack it.\n\nMay I show you what that changed for other shops?'),
];
const FOUND = [
  ['Bahar Textiles', 'Faisalabad', 88, 'Written to on 12 Dec', 'wrote'], ['Desi Desk', 'Lahore', 83, 'Wants to see it on Friday', 'talk'], ['Khussa House', 'Multan', 81, 'Said: call me after Eid', 'talk'], ['Pearl and Pin', 'Karachi', 77, 'Written to on 10 Dec', 'wrote'],
  ['Rangeen Rugs', 'Multan', 76, 'Signed up this morning', 'won'], ['Clay and Co', 'Hala', 64, 'No letter yet', 'new'], ['Toy Tonga', 'Rawalpindi', 61, 'No letter yet', 'new'], ['Fan Bazaar', 'Gujrat', 34, 'Too small, left out', 'out'],
];
const BYHAND = [['w1', 'Lampistan', '0300 ••• 4415', 'Salam, I wrote you an email about the question with the bulbs. May I show you something short here?'], ['w2', 'Chai Trail', '0341 ••• 7120', 'Salam, your tins look lovely. Who answers all the messages at your shop?'], ['w3', 'Sehra Home', '0322 ••• 6698', 'Salam, do you still take the advance by hand? I have something that helps.']];

function EditSheet({ l, on }) {
  const app = useApp(); const [h, setH] = useState(l.head); const [t, setT] = useState(l.text);
  return <Sheet size="wide" title={`Letter to ${l.name}`} foot={<Btn kind="ink" full onClick={() => { on({ head: h, text: t }); app.close(); }}>Keep my words</Btn>}><Field label="Subject" value={h} onChange={setH} /><Field label="Letter" area={10} value={t} onChange={setT} /></Sheet>;
}
const other = { head: 'A short question', text: 'I looked at your page for ten minutes, and I would have liked to order. The only way was a phone number.\n\nWith CodesApp the same chat becomes an order with one tap, and your team can see it.\n\nWould you like to see it with your own products? 15 minutes are enough.' };
/** One letter on the table, the others under it. */
function Letters() {
  const app = useApp(); const { m, put } = useAdm(); const [own, setOwn] = useState({}); const left = LETTERS.filter((l) => !m.letter[l.id]); const l = left[0] && { ...left[0], ...own[left[0].id] };
  if (!l) return <Card><Empty icon={Check} title="All letters are read" action={<Btn onClick={() => app.toast('Five new letters will be here tomorrow at 9:00')}>Write five more</Btn>}>They go out between 10:00 and 17:00. Two reminders follow by themselves, unless somebody answers.</Empty></Card>;
  const put1 = (x) => setOwn((o) => ({ ...o, [l.id]: { ...o[l.id], ...x } }));
  const say = (v, t) => { put('letter', l.id, v); app.toast(t, { undo: () => put('letter', l.id, 0) }); };
  return (
    <div className="w21"><div className="adm-pile" style={{ '--n': Math.min(2, left.length - 1) }}>
      <article className="adm-sheet" key={l.id}><header><span>To {l.name}, {l.city}</span><b>{6 - left.length} of 5</b></header><h2>{l.head}</h2>{l.text.split('\n\n').map((p, i) => <p key={i}>{p}</p>)}<footer>Daniyal R., CodesApp<small>No more letters? One tap is enough.</small></footer></article>
      <div className="row g8 wrap adm-pile-t"><Link icon={Pencil} onClick={() => app.open(<EditSheet l={l} on={put1} />)}>Change</Link><Link icon={RefreshCw} onClick={() => { const was = own[l.id]; put1(other); app.toast('Written again', { undo: () => setOwn((o) => ({ ...o, [l.id]: was })) }); }}>Write it again</Link></div>
      <div className="row g8 adm-stick"><Btn grow onClick={() => say('no', `Nothing goes to ${l.name}`)}>Leave out</Btn><Btn grow kind="go" icon={Send} onClick={() => say('yes', `${l.name} gets it tomorrow at 10:00`)}>Send it</Btn></div>
    </div>
    <div className="stack"><Card title={`Why ${l.name}?`}><ul className="adm-why">{l.why.map((w) => <li key={w}>{w}</li>)}</ul><p className="mt8 muted t-sm">{l.sells}. Fits {l.n} of 100.</p></Card>
      {left.length > 1 && <Card title="Next" pad={false}>{left.slice(1).map((x) => <Row key={x.id} still title={x.name} sub={x.sells} val={x.city} />)}</Card>}</div></div>
  );
}
function ByHand() {
  const app = useApp(); const { m, put } = useAdm(); const [op, setOp] = useState({}); const rows = BYHAND.filter((w) => !m.wa[w[0]]);
  if (!rows.length) return <Card><Empty icon={MessageCircle} title="Nobody left to write to">New ones come when a shop has no email.</Empty></Card>;
  return <div className="w2">{rows.map(([id, n, tel, t]) => <section key={id} className="card adm-hand"><header><b>{n}</b><span className="muted">{tel}</span></header><p className="adm-wa">{t}</p><div className="row g8"><Btn grow={!op[id]} size="sm" icon={MessageCircle} onClick={() => { setOp((o) => ({ ...o, [id]: 1 })); app.toast(`WhatsApp opens with the text for ${n}`); }}>Open WhatsApp</Btn>{op[id] && <Btn grow size="sm" kind="ink" onClick={() => { put('wa', id, 1); app.toast(`Noted: you wrote to ${n}`, { undo: () => put('wa', id, 0) }); }}>I sent it</Btn>}</div></section>)}<p className="muted t-sm adm-end">You send these yourself, from your own phone. WhatsApp blocks numbers that let a machine write to strangers.</p></div>;
}
const ST = { wrote: 'Got a letter', talk: 'Answered', won: 'Joined', new: 'Found', out: 'Left out' };
function StageSheet({ s, on }) {
  const app = useApp();
  return <Sheet title={s[0]} sub={`${s[1]}, fits ${s[2]} of 100`}><Options value={s[4]} onChange={(v) => { on(v); app.close(); app.toast(`${s[0]}: ${ST[v]}`); }} options={Object.entries(ST).map(([id, label]) => ({ id, label, sub: id === 'talk' ? 'No more reminders' : undefined }))} /></Sheet>;
}
function AddSheet() {
  const app = useApp(); const [u, set] = useState('');
  return <Sheet title="Add a shop yourself" foot={<Btn kind="ink" full disabled={!u.includes('.')} onClick={() => { app.close(); app.toast('We read the page now, the letter is ready in 10 minutes'); }}>{u.includes('.') ? `Look at ${u}` : 'Type an address'}</Btn>}><Field label="Address of the shop" value={u} onChange={set} placeholder="lampistan.example" hint="We read what it sells, and how it takes orders" /></Sheet>;
}
function Found() {
  const app = useApp(); const [q, setQ] = useState(''); const [k, setK] = useState('all'); const [st, setSt] = useState({}); const all = FOUND.map((f) => { const n = st[f[0]]; return n ? [f[0], f[1], f[2], 'You changed it just now', n] : f; }); const rows = all.filter((f) => (k === 'all' || f[4] === k) && f[0].toLowerCase().includes(q.toLowerCase()));
  return (
    <><div className="adm-find"><Search placeholder="Name of a shop" value={q} onChange={setQ} /></div><Chips value={k} onChange={setK} items={[{ id: 'all', label: 'All' }, ...Object.entries(ST).map(([id, label]) => ({ id, label, n: all.filter((f) => f[4] === id).length }))]} />
      <Card pad={false}>{rows.map((f) => <Row key={f[0]} lead={<span className={cx('adm-score', f[2] > 75 && 'hi')}>{f[2]}</span>} title={f[0]} sub={`${f[3]}, ${f[1]}`} val={<Tag tone={f[4] === 'won' ? 'go' : f[4] === 'talk' ? 'move' : undefined}>{ST[f[4]]}</Tag>} onClick={() => app.open(<StageSheet s={f} on={(v) => setSt((o) => ({ ...o, [f[0]]: v }))} />)} />)}{!rows.length && <Empty title="No shop fits" action={<Btn onClick={() => { setQ(''); setK('all'); }}>Show all</Btn>} />}</Card></>
  );
}
function RulesTab() {
  const app = useApp(); const [n, setN] = useState(12); const [d, setD] = useState(4); const [s, setS] = useState(60);
  return <div className="w2"><Card title="How much"><div className="stack"><Slider label="Letters a day" v={n} set={setN} min={0} max={40} fmt={(v) => v} hint="More than 30 and mail services get suspicious" /><Slider label="Remind after" v={d} set={setD} min={2} max={10} fmt={(v) => `${v} days`} hint="Twice, then never again" /><Slider label="Only shops that fit at least" v={s} set={setS} min={30} max={90} step={5} fmt={(v) => `${v} of 100`} /></div></Card>
    <Card title="Always" pad={false}><Toggle title="Look for new shops every night" sub="Only pages that everybody can see" on /><Toggle title="Write between 10:00 and 17:00" sub="Monday to Saturday" on /><Row still wrap title="From daniyal@codesapp.example" sub="Every letter has a line to stop all further ones" /><div className="p16"><Btn full onClick={() => app.toast('A test letter is in your own mailbox')}>Send me a test letter</Btn></div></Card></div>;
}
export function Sales({ tab = 'read' }) {
  const app = useApp(); const { m } = useAdm(); const [t, setT] = useState(tab); const left = LETTERS.filter((l) => !m.letter[l.id]).length; const wa = BYHAND.filter((w) => !m.wa[w[0]]).length;
  return (
    <AdminScreen title="New shops" sub="In December: 96 letters, 11 answers, 1 joined" actions={<Btn size="sm" kind="quiet" icon={Plus} onClick={() => app.open(<AddSheet />)}>Add</Btn>}
      under={<div className="adm-tabs"><Tabs value={t} onChange={setT} items={[{ id: 'read', label: 'Letters', n: left || undefined }, { id: 'wa', label: 'By hand', n: wa || undefined }, { id: 'found', label: 'Shops' }, { id: 'rules', label: 'Rules' }]} /></div>}>
      {t === 'read' && <Letters />}{t === 'wa' && <ByHand />}{t === 'found' && <Found />}{t === 'rules' && <RulesTab />}
    </AdminScreen>
  );
}
