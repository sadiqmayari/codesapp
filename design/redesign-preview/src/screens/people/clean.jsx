import { useState } from 'react';
import { ArrowRight, CheckCheck, ChevronDown, ClipboardPaste, FileSpreadsheet, FileText, MessageCircle, Phone, SendHorizontal, UserPlus, X } from 'lucide-react';
import { Avatar, Btn, Card, Chip, City, Choose, Drop, Empty, Field, IconBtn, Link, Money, Note, Options, PickSheet, Row, Screen, Sheet, Tag, Toggle, WaBubble, fmt, useApp, useShop } from '../../kit/index.jsx';
import { CITY, PRODUCTS, itemsText, prod } from '../../data/shop.js';
import { CONTACTS } from '../../data/facts.js';
import { PAIRS, PEOPLE_LIST, TPL } from './data.js';

/* ------------------------------------------------------------- saved twice */
const ROWS = [['orders', 'Orders'], ['ltv', 'Rupees kept'], ['chats', 'Chats'], ['notes', 'Notes'], ['last', 'Last seen'], ['tags', 'Tags']];
export function Duplicates() {
  const app = useApp();
  const [left, setLeft] = useState(PAIRS); const [keep, setKeep] = useState('a');
  const x = left[0];
  const go = (list, text) => { const was = left; setLeft(list); setKeep('a'); app.toast(text, { undo: () => setLeft(was) }); };
  if (!x) return <Screen title="Saved twice"><Empty icon={CheckCheck} title="Everyone is saved once" action={<Btn to="contacts">Back to contacts</Btn>}>We look again every night. New pairs show up here.</Empty></Screen>;
  const st = x[keep]; const out = x[keep === 'a' ? 'b' : 'a'];
  const sum = (k) => x.a[k] + x.b[k];
  const sure = left.filter((p) => !p.maybe);
  const side = (k) => { const c = x[k]; const on = keep === k; return (
    <button type="button" role="radio" aria-checked={on} className={`pp-dc ${on ? 'on' : ''}`} onClick={() => setKeep(k)}>
      <Avatar name={c.name} size="l" /><b className="t-lg b8">{c.name}</b><span className="t-sm num">{c.phone}</span><span className="t-sm muted">{c.as}</span><span className="pp-dk">{on ? 'This one stays' : 'Goes into it'}</span>
    </button>
  ); };
  return (
    <Screen title="Saved twice" sub={`${left.length} pair${left.length > 1 ? 's' : ''} to look at`}
      foot={<div className="row g8"><Btn grow onClick={() => go(left.slice(1), 'Kept as two people')}>Two different people</Btn><Btn kind="go" grow onClick={() => go(left.slice(1), `${out.name} joined into ${st.name}`)}>Join these two</Btn></div>}>
      <div className="w21 pp-dw">
        <section className="card pp-dup">
          <div className="row between g8"><b className="t-lg b7">{x.why}</b>{x.maybe && <Tag tone="wait">Not sure</Tag>}</div>
          <div className="pp-d2" role="radiogroup" aria-label="Which one stays">{side('a')}{side('b')}</div>
          <div className="pp-dt">{ROWS.map(([k, l]) => <div key={k}><span className={keep === 'a' ? 'b7' : ''}>{k === 'ltv' ? fmt(x.a[k]) : x.a[k]}</span><i>{l}</i><span className={keep === 'b' ? 'b7' : ''}>{k === 'ltv' ? fmt(x.b[k]) : x.b[k]}</span></div>)}</div>
          <div className="pp-said"><span className="t-sm muted b6">After joining</span><b>{st.name}, {st.phone}</b><span>{sum('orders')} orders, {sum('chats')} chat{sum('chats') > 1 ? 's' : ''}, {sum('notes')} note{sum('notes') > 1 ? 's' : ''}, Rs {fmt(sum('ltv'))} kept. Nothing is lost.</span></div>
        </section>
        {left.length > 1 && <Card title="Then" pad={false} link={sure.length > 1 ? <Link onClick={() => go(left.filter((p) => p.maybe), `${sure.length} pairs joined`)}>Join the {sure.length} sure ones</Link> : null}>
          {left.slice(1).map((p) => <Row key={p.id} title={`${p.a.name} and ${p.b.name === p.a.name ? `${p.b.name} again` : p.b.name}`} sub={p.why} trail={p.maybe ? <Tag tone="wait">Not sure</Tag> : undefined} onClick={() => { setLeft([p, ...left.filter((y) => y !== p)]); setKeep('a'); }} />)}
        </Card>}
      </div>
    </Screen>
  );
}

/* --------------------------------------------------------- bring in a list */
const COLS = [['Customer', ['Lubna E.', 'Asif N.', 'Mahira C.'], 'name'], ['Mob No', ['0300 ••• 1187', '+92 333 ••• 4402', '0312 ••• 9075'], 'phone'], ['Town', ['Karachi', 'Lahore', 'Karachi'], 'city'], ['Remarks', ['likes blue', '', 'office delivery'], 'note'], ['Sr', ['1', '2', '3'], 'skip']];
const AS = [{ id: 'name', label: 'Name' }, { id: 'phone', label: 'Phone' }, { id: 'city', label: 'City' }, { id: 'email', label: 'Email' }, { id: 'note', label: 'Note' }, { id: 'tag', label: 'Tag' }, { id: 'skip', label: 'Leave out' }];
export function ImportContacts({ file: f0 }) {
  const app = useApp();
  const [file, setFile] = useState(f0 ? 'old-customers.xlsx' : null);
  const [map, setMap] = useState(COLS.map((c) => c[2])); const [old, setOld] = useState('fill'); const [offers, setOffers] = useState(false); const [tag, setTag] = useState('Old list');
  const ok = map.includes('phone');
  const bad = () => app.open(<Sheet title="4 rows have no usable number" sub="They are left out" flush>{[['Row 88', 'Riffat M.', 'Number is too short'], ['Row 141', 'Cash sale', 'No number'], ['Row 203', 'Javed S.', 'Number is too short'], ['Row 377', 'Unknown', 'No number']].map(([r, n, w]) => <Row key={r} title={`${r}: ${n}`} sub={w} still />)}</Sheet>);
  const add = () => { app.go('contacts', {}, { replace: true }); app.toast(`412 people added${old === 'fill' ? ', 38 completed' : ''}`, { undo: () => {} }); };
  if (!file) {
    return (
      <Screen title="Bring in a list" sub="From Excel, Google Sheets or another app">
        <div className="pp-im"><Drop title="Choose the file" sub="Excel or CSV, up to 50,000 people" icon={FileSpreadsheet} sample="old-customers.xlsx" onPick={setFile} />
          <Card title="What the file needs"><p>One person per row and a column with the phone number. Names, cities, emails, tags and notes come along if they are there.</p><Btn className="mt12" icon={FileText} onClick={() => app.note('An empty example file')}>Get an example file</Btn></Card>
          <p className="t-sm muted" style={{ padding: '0 4px' }}>Your plan has room for {fmt(15000 - CONTACTS.all)} more people.</p></div>
      </Screen>
    );
  }
  return (
    <Screen title="Bring in a list" sub={`${file}, 454 rows`} actions={<Link onClick={() => setFile(null)}>Other file</Link>}
      foot={<Btn kind="go" full disabled={!ok} icon={UserPlus} onClick={add}>{ok ? 'Add 412 people' : 'Say which column is the phone'}</Btn>}>
      <div className="w21">
        <div className="stack">
          <section className="card pp-sumup"><div><b className="code">412</b><span>new</span></div><div><b className="code">38</b><span>you have already</span></div><button type="button" onClick={bad}><b className="code c-wait">4</b><span className="inl">no number</span></button></section>
          <Card title="Is this right?" sub={app.wide ? 'Each column of your file and what it becomes' : undefined} pad={false}>
            {COLS.map(([h, v], i) => { const skip = map[i] === 'skip'; return (
              <div key={h} className={`pp-col ${skip ? 'skip' : ''}`}><span className="grow"><b className="b7">{h}</b><span className="t-sm muted cut" style={{ display: 'block' }}>{v.filter(Boolean).join(', ')}</span></span><ArrowRight size={18} className="muted" />
                <button type="button" className="chip" aria-haspopup="dialog" aria-label={`${h} becomes ${AS.find((a) => a.id === map[i]).label}`} onClick={() => app.open(<PickSheet title={`“${h}” is the`} value={map[i]} options={AS} onPick={(k) => { setMap(map.map((m, j) => (j === i ? k : m === k && k !== 'skip' ? 'skip' : m))); app.close(); }} />)}>{AS.find((a) => a.id === map[i]).label}<ChevronDown size={17} /></button></div>
            ); })}
          </Card>
        </div>
        <div className="stack">
          <Card title="The 38 you have already"><Options value={old} onChange={setOld} options={[{ id: 'fill', label: 'Fill in what is missing', sub: 'City, email and notes. Nothing is replaced' }, { id: 'skip', label: 'Leave them as they are' }]} /></Card>
          <Card pad={false}><div className="p16" style={{ paddingBottom: 4 }}><Choose label="Tag them, so you find them again" value={tag} onChange={setTag} options={['Old list', 'Wholesale', 'Exhibition', 'No tag']} /></div><Toggle title="They said yes to offers" sub={offers ? 'They can be in broadcasts' : 'Off: they only get messages about orders'} on={offers} set={setOffers} /></Card>
        </div>
      </div>
    </Screen>
  );
}

/* -------------------------------------------------------- write to a number */
const bare = (t) => t.replace(/\D/g, '').replace(/^(0092|92|0)/, '');
export function ChatNew({ n = '' }) {
  const app = useApp();
  const s = useShop();
  const all = [...PEOPLE_LIST.map((c) => ({ ...c, o: s.orders.find((o) => o.name === c.name) })), ...s.orders.filter((o) => !PEOPLE_LIST.some((c) => c.name === o.name)).map((o) => ({ id: `o${o.id}`, name: o.name, city: o.city, phone: o.phone, o }))];
  const at = all.find((c) => c.name === n);
  const [v, setV] = useState(at ? at.phone : n); const [who, setWho] = useState(at || null);
  const [k, setK] = useState(at?.o ? 'question' : 'hello'); const [name, setName] = useState(at ? at.name.split(' ')[0] : ''); const [about, setAbout] = useState(at?.o ? `order #${at.o.id}` : ''); const [pr, setPr] = useState('throw');
  const num = !who && (/•/.test(v) ? v.length > 8 : bare(v).length >= 10);
  const hits = who || v.trim().length < 2 ? [] : all.filter((c) => c.phone && /\d/.test(c.phone) && (c.name.toLowerCase().includes(v.toLowerCase()) || (bare(v).length > 1 && bare(c.phone).startsWith(bare(v))))).slice(0, 5);
  const pick = (c) => { setWho(c); setV(c.phone); setName(c.name.split(' ')[0]); setAbout(c.o ? `order #${c.o.id}` : ''); setK(c.o ? 'question' : 'hello'); };
  const paste = () => { const c = all.find((x) => x.id === 'mehreen'); pick(c); };
  const clear = () => { setWho(null); setV(''); setName(''); };
  const ready = who || num; const free = who?.open; const t = TPL.find((x) => x.id === k);
  const has = { name, about, prod: prod(pr).title }; const miss = t.asks.find((a) => !has[a].trim());
  const send = () => { app.back(); app.toast(`Sent to ${name}. The chat opens when they answer`); };
  return (
    <Screen title="Write to a number" sub="Not in a chat with them yet"
      foot={free ? <Btn kind="go" full icon={MessageCircle} to="chat" p={{ id: who.id }}>Open the chat with {name}</Btn> : <Btn kind="go" full icon={SendHorizontal} disabled={!ready || !!miss} onClick={send}>{!ready ? 'Type a number' : miss ? { name: 'Add their name', about: 'Say what it is about' }[miss] : `Send to ${name} · about Rs ${t.rs}`}</Btn>}>
      <div className="pp-cn"><div className="stack">
        {who ? (
          <section className="card pp-know">
            <div className="row g12"><Avatar name={who.name} size="l" ch={who.ch} /><div className="grow"><b className="b8 t-xl cut" style={{ display: 'block' }}>{who.name}</b><span className="muted">{who.phone}, {CITY[who.city]}</span></div><IconBtn icon={X} label="Someone else" paper onClick={clear} /></div>
            <p className="b6">{who.o ? `Has order #${who.o.id}: ${itemsText(who.o)}` : who.buys ? `Kept ${who.buys} orders for Rs ${fmt(who.ltv)}. Wrote last on ${who.wrote}` : who.buys === 0 ? 'Asked before, never bought' : 'You know this number'}</p>
          </section>
        ) : (
          <section className="card pp-num"><label className="fld"><span>Phone number or name</span><span className="inp"><input value={v} inputMode="text" placeholder="0300" onInput={(e) => setV(e.target.value)} aria-label="Phone number or name" />{v ? <button type="button" className="hit" aria-label="Clear" onClick={clear}><X size={19} /></button> : null}</span></label>
            {!v && <Btn icon={ClipboardPaste} full onClick={paste}>Paste a copied number</Btn>}
            {num && !hits.length && <p className="b6">A new number. It is saved as a contact when you send.</p>}
            {hits.length > 0 && <div className="pp-hl">{hits.map((c) => <Row key={c.id} lead={<Avatar name={c.name} />} title={c.name} sub={`${c.phone}, ${CITY[c.city]}`} onClick={() => pick(c)} />)}</div>}
            {!v && <div className="pp-hl"><span className="t-sm muted b6">Orders without a chat</span>{all.filter((c) => c.id.startsWith('o') && c.o.lane === 'confirm' && !c.o.nowa).slice(0, 3).map((c) => <Row key={c.id} lead={<City c={c.city} size={28} />} title={c.name} sub={`#${c.o.id}, ${c.o.say.toLowerCase()}`} onClick={() => pick(c)} />)}</div>}
          </section>
        )}
        {free && <Note tone="go"><b>Your chat with {name} is open for {who.open} more hours.</b> You can write anything, free of charge.</Note>}
        {ready && !free && <Card title="Say it with" pad={false}><div className="side" style={{ margin: 0, padding: '0 16px 12px' }}>{[...TPL].sort((a, b) => (who?.o ? 0 : (b.id === 'hello') - (a.id === 'hello'))).map((x) => <Chip key={x.id} on={x.id === k} onClick={() => setK(x.id)}>{x.label}</Chip>)}</div>
          <div className="col g12" style={{ padding: '4px 16px 16px' }}>
            {t.asks.includes('name') && <Field label="Name" value={name} onChange={setName} placeholder="How you call them" />}{t.asks.includes('about') && <Field label="About" value={about} onChange={setAbout} placeholder="order #61701" />}
            {t.asks.includes('prod') && <Choose label="Product" value={pr} onChange={setPr} options={PRODUCTS.filter((p) => p.on > p.held).map((p) => ({ id: p.id, label: p.title }))} />}
          </div></Card>}
      </div>
      {ready && !free && <div className="pp-wa"><WaBubble pic={t.pic ? prod(pr) : undefined} body={t.t({ name, about, prod: prod(pr).title, me: app.me.who })} foot="Meher Lane" /><p className="t-sm muted">WhatsApp only lets a shop start with an approved message. {t.kind === 'Offer' ? 'This one counts as an offer.' : 'When they answer, you can write freely for 24 hours.'}</p></div>}</div>
    </Screen>
  );
}
