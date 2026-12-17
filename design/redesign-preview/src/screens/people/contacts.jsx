import { useState } from 'react';
import { Ban, Check, Copy, Download, FileUp, ListChecks, MessageCircle, MoreVertical, RotateCcw, SendHorizontal, Settings2, Tag as TagI, Trash2, UserPlus, Users, X } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Card, Chip, Choose, Empty, Field, IconBtn, Link, Money, Note, Pick, PickSheet, Row, Screen, Search as Find, Sheet, Tag, Tick, Toggle, Tools, fmt, useApp, useShop } from '../../kit/index.jsx';
import { CITY } from '../../data/shop.js';
import { CONTACTS, SEGMENTS } from '../../data/facts.js';
import { LAST_SENT, MORE_PEOPLE, PEOPLE_LIST, inGroup } from './data.js';

/** Opens the one customer page. People who never had a chat get an empty one first. */
export const openPerson = (app, c) => {
  if (!app.store.get().chats.some((x) => x.id === c.id)) app.store.set((s) => ({ chats: [...s.chats, { id: c.id, name: c.name, city: c.city, ch: c.ch, at: c.wrote, wait: 0, unread: 0, win: 0, closed: true, buys: c.buys, back: c.back, ltv: c.ltv, last: 'No open chat', msgs: [] }] }));
  app.go('customer', { id: c.id });
};
export const since = (d) => (d == null ? '' : d === 0 ? 'today' : d === 1 ? 'yesterday' : d < 60 ? `${d} days ago` : `${Math.round(d / 30)} months ago`);
const what = (c) => (c.buys ? `${c.buys} order${c.buys > 1 ? 's' : ''} kept, last ${since(c.days)}` : 'Asked, never bought');

/* ------------------------------------------------------- one group, inside */
/** Everything about one group: why these people, what they last got, who they are. */
export function GroupBody({ g, on, setOn, see }) {
  const app = useApp();
  const last = LAST_SENT[g.id];
  const who = PEOPLE_LIST.filter(inGroup[g.id] || (() => false)).slice(0, 5);
  return (
    <div className="pp-gb">
      <div className="pp-said"><span className="t-sm muted b6">Last message to them</span>{last ? <><b className="b7">{last[0]}</b><span className="t-sm">{last[1]}, {last[2]} people ordered after it</span></> : <b className="b7">None yet</b>}</div>
      <div className="pp-names">{who.map((c) => <button type="button" key={c.id} onClick={() => { app.close(); openPerson(app, c); }}><Avatar name={c.name} size="s" /><span className="cut">{c.name}</span></button>)}<button type="button" onClick={see}><b>All {fmt(g.n)}</b></button></div>
      {g.auto && <Toggle title="Keep this group" sub="CodesApp moves people in and out by itself" on={on} set={setOn} />}
      <div className="row g8"><Btn icon={Copy} grow to="segment-edit" p={{ from: g.id }}>{g.auto ? 'Copy and change' : 'Change the rule'}</Btn></div>
    </div>
  );
}

/* --------------------------------------------------------------- contacts */
function NewSheet() {
  const app = useApp();
  const [n, setN] = useState(''); const [t, setT] = useState(''); const [c, setC] = useState('LHE');
  const known = PEOPLE_LIST.find((x) => t.length > 8 && x.phone.replace(/\D/g, '') === t.replace(/\D/g, ''));
  const digits = t.replace(/\D/g, '').length;
  return (
    <Sheet title="New contact" foot={<Btn kind="ink" full disabled={!n.trim() || digits < 10} onClick={() => { app.close(); app.toast(`${n.trim()} added`, { to: 'chat-new', p: { n: n.trim() }, toLabel: 'Write' }); }}>{digits < 10 ? 'Type the number' : n.trim() ? `Add ${n.trim()}` : 'Type the name'}</Btn>}>
      <Field label="Phone" value={t} onChange={setT} mode="tel" placeholder="03" hint="Any way of writing it works: 0300, +92 300 or 92300" />
      {known && <Note tone="wait"><b>{known.name} has this number.</b></Note>}
      <Field label="Name" value={n} onChange={setN} placeholder="Name and first letter" />
      <Choose label="City" value={c} onChange={setC} options={Object.entries(CITY).map(([id, label]) => ({ id, label }))} />
    </Sheet>
  );
}
/** People who wrote STOP. They can still write to us and buy. */
function StopSheet() {
  const app = useApp();
  const [back, setBack] = useState([]);
  const list = [['Furqan L.', 'Wrote STOP on 27 October'], ['Rehma D.', 'Wrote STOP on 12 October'], ['Naveed C.', 'Sana turned it off on 3 October'], ['Iram G.', 'Wrote STOP on 28 September']];
  return (
    <Sheet title={`${CONTACTS.stop} people said STOP`} sub={`and ${CONTACTS.blocked} are blocked`} flush full>
      <div style={{ padding: '0 16px 10px' }}><Note>They never get offers. Messages about their own order still go out, and you can answer when they write.</Note></div>
      {list.map(([n, w]) => <Row key={n} lead={<Avatar name={n} />} title={n} sub={back.includes(n) ? 'Gets offers again' : w} trail={back.includes(n) ? <Check size={22} className="c-go" /> : <Btn size="sm" onClick={() => setBack([...back, n])}>They asked again</Btn>} still />)}
      <p className="t-sm muted" style={{ padding: '10px 16px' }}>{CONTACTS.stop - list.length} more. Only turn it on again when the customer asks for it.</p>
    </Sheet>
  );
}
function GoneSheet() {
  const app = useApp();
  return (
    <Sheet title="Removed contacts" sub="Kept for 90 days with their chats" flush>
      {[['Saqib W.', 'Removed by Saad on 9 December'], ['Test number', 'Removed by you on 2 December']].map(([n, w]) => <Row key={n} lead={<Avatar name={n} />} title={n} sub={w} trail={<Btn size="sm" icon={RotateCcw} onClick={() => { app.close(); app.toast(`${n} is back`); }}>Bring back</Btn>} still />)}
    </Sheet>
  );
}
const CITIES = [{ id: 'any', label: 'Any city' }, ...['LHE', 'KHI', 'ISB', 'RWP', 'GRW', 'FSD', 'MUX'].map((k) => ({ id: k, label: CITY[k] }))];
const BUYS = [{ id: 'any', label: 'Bought or not' }, { id: 'yes', label: 'Bought' }, { id: 'no', label: 'Never bought' }, { id: 'back', label: 'Sent something back' }];
const SORT = [{ id: 'wrote', label: 'Wrote last' }, { id: 'ltv', label: 'Kept most' }, { id: 'days', label: 'Longest since an order' }, { id: 'name', label: 'Name' }];

export function Contacts({ seg, pick }) {
  const app = useApp();
  const [g, setG] = useState(seg || null);
  const [q, setQ] = useState(''); const [city, setCity] = useState('any'); const [buys, setBuys] = useState('any'); const [sort, setSort] = useState('wrote');
  const [sel, setSel] = useState(pick ? ['mehreen', 'noreen'] : null); const [whole, setWhole] = useState(false); const [gone, setGone] = useState([]); const [more20, setMore20] = useState(false); const [tags, setTags] = useState({});
  const group = SEGMENTS.find((x) => x.id === g);
  const manage = app.role === 'owner';
  const d = q.replace(/\D/g, '').replace(/^(92|0)/, '');
  const list = (more20 || q ? [...PEOPLE_LIST, ...MORE_PEOPLE] : PEOPLE_LIST).filter((c) => !gone.includes(c.id) && (!g || inGroup[g]?.(c)) && (city === 'any' || c.city === city) && ({ any: true, yes: c.buys, no: !c.buys, back: c.back }[buys])
    && (!q || c.name.toLowerCase().includes(q.toLowerCase()) || (d && c.phone.replace(/\D/g, '').includes(d)) || CITY[c.city].toLowerCase().startsWith(q.toLowerCase())))
    .sort((a, b) => ({ wrote: 0, ltv: b.ltv - a.ltv, days: (b.days ?? -1) - (a.days ?? -1), name: a.name.localeCompare(b.name) }[sort]));
  const clean = !q && city === 'any' && buys === 'any';
  const total = !clean ? list.length : group ? group.n : CONTACTS.all;
  const n = whole ? total : sel?.length || 0;
  const flip = (id) => { setWhole(false); setSel((x) => ((x || []).includes(id) ? x.filter((i) => i !== id) : [...(x || []), id])); };
  const addTag = () => app.open(<PickSheet title={`Tag ${fmt(n)} ${n === 1 ? 'person' : 'people'}`} options={['Wedding', 'VIP', 'Wholesale', 'Gift buyer']} onPick={(v) => { app.close(); const old = tags; setTags({ ...tags, ...Object.fromEntries(sel.map((i) => [i, [...(tags[i] || []), v]])) }); setSel(null); app.toast(`${fmt(n)} tagged “${v}”`, { undo: () => setTags(old) }); }} />);
  const more = () => app.open(<ActionSheet title={`${fmt(n)} picked`} items={[
    { label: 'Stop offers', sub: 'They still get messages about their orders', icon: Ban, onClick: () => { setSel(null); app.toast(`No more offers to ${fmt(n)}`, { undo: () => {} }); } },
    { label: 'Download as a list', icon: Download, onClick: () => app.note('Download') },
    { label: 'Remove', sub: 'You can bring them back for 90 days', tone: 'stop', icon: Trash2, onClick: () => { const s = sel; setGone([...gone, ...s]); setSel(null); app.toast(`${fmt(n)} removed`, { undo: () => setGone(gone) }); } },
  ]} />);
  const picking = sel !== null;
  const foot = picking && (
    <div className="row g8 pp-bulk"><IconBtn icon={X} label="Stop picking" paper onClick={() => { setSel(null); setWhole(false); }} />
      <span className="grow" style={{ lineHeight: 1.2 }}><b className="cut" style={{ display: 'block' }}>{n ? `${fmt(n)} picked` : 'Tap people'}</b>{!whole && total > list.length ? <button type="button" className="inl t-sm" onClick={() => { setSel(list.map((c) => c.id)); setWhole(true); }}>Pick all {fmt(total)}</button> : whole ? <span className="t-sm muted">All of them</span> : null}</span>
      <IconBtn icon={TagI} label="Add a tag" paper disabled={!n} onClick={addTag} />{manage && <IconBtn icon={MoreVertical} label="More" paper disabled={!n} onClick={more} />}
      <Btn kind="ink" icon={SendHorizontal} disabled={!n} to="broadcast-new" p={{ n, seg: whole ? g : undefined }}>Message</Btn></div>
  );
  const lines = (
    <div className="side">
      {!app.wide && <Chip icon={ListChecks} on={picking} onClick={() => { setSel(picking ? null : []); setWhole(false); }}>Pick</Chip>}
      <Pick label="City" value={city} options={CITIES} onChange={setCity} /><Pick label="Bought" value={buys} options={BUYS} onChange={setBuys} /><Pick label="Show first" value={sort} options={SORT} onChange={setSort} />
    </div>
  );
  const none = !list.length && <Empty icon={Users} title={q ? `Nobody called “${q}”` : 'Nobody fits'} action={/\d{4}/.test(q) ? <Btn kind="ink" to="chat-new" p={{ n: q }}>Write to this number</Btn> : <Btn onClick={() => { setQ(''); setCity('any'); setBuys('any'); setG(null); }}>Show everyone</Btn>}>Try a phone number, a name or a city.</Empty>;
  const tagsOf = (c) => [...c.tags, ...(tags[c.id] || [])];
  const people = app.wide ? (
    <div className="card"><div className="pp-ctop"><Find placeholder="Name, phone or city" value={q} onChange={setQ} />{lines}</div>
      {none || <div className="scroll-x"><table className="tbl"><thead><tr><th style={{ width: 44 }}><Tick on={sel?.length === list.length && list.length > 0} label="Pick everyone shown" set={(v) => setSel(v ? list.map((c) => c.id) : null)} /></th><th>Person</th><th>Wrote</th><th className="r">Orders kept</th><th className="r">Rupees kept</th></tr></thead>
        <tbody>{list.map((c) => <tr key={c.id} className="tap" aria-current={sel?.includes(c.id) ? 'true' : undefined} onClick={() => openPerson(app, c)}>
          <td><Tick on={!!sel?.includes(c.id)} label={`Pick ${c.name}`} set={() => flip(c.id)} /></td>
          <td><span className="row g12"><Avatar name={c.name} ch={c.ch} /><span><span className="row g8"><b className="b7 nw">{c.name}</b>{c.stop ? <Tag tone="stop">No offers</Tag> : tagsOf(c).map((t) => <Tag key={t}>{t}</Tag>)}</span><div className="t-sm muted num nw">{CITY[c.city]} · {c.phone}</div></span></span></td>
          <td className="t-sm muted nw">{c.wrote}</td><td className="r"><span className="code" style={{ fontSize: 22 }}>{c.buys || ''}</span>{c.back > 0 && <div className="t-sm c-wait b6 nw">{c.back} came back</div>}</td><td className="r">{c.ltv ? <Money v={c.ltv} size={21} /> : <span className="muted t-sm">Nothing yet</span>}</td></tr>)}</tbody></table></div>}
      {list.length > 0 && clean && total > list.length && <div className="c p8">{more20 ? <span className="t-sm muted">{list.length} of {fmt(total)}. Search finds the rest.</span> : <Link onClick={() => setMore20(true)}>Show more of {fmt(total)}</Link>}</div>}
    </div>
  ) : (
    <>
      {lines}
      {none || <Card pad={false}>{list.map((c) => (
        <button type="button" key={c.id} className="li lead" aria-selected={picking ? sel.includes(c.id) : undefined} onClick={() => (picking ? flip(c.id) : openPerson(app, c))}>
          {picking ? <span className={`pp-pk ${sel.includes(c.id) ? 'on' : ''}`}>{sel.includes(c.id) ? <Check size={22} strokeWidth={3} /> : null}</span> : <Avatar name={c.name} ch={c.ch} />}
          <span className="grow"><span className="row g8"><b className="li-t cut">{c.name}</b>{c.stop && <Tag tone="stop">No offers</Tag>}{tagsOf(c).slice(0, 1).map((t) => <Tag key={t}>{t}</Tag>)}</span><span className="li-s cut" style={{ display: 'block' }}>{CITY[c.city]}, {what(c).replace(/^A/, 'a')}</span></span>
          {c.ltv ? <span className="r"><Money v={c.ltv} size={20} />{c.back > 0 && <span className="t-sm c-wait b6 nw" style={{ display: 'block' }}>{c.back} back</span>}</span> : null}
        </button>
      ))}</Card>}
      {list.length > 0 && clean && total > list.length && (more20 ? <p className="t-sm muted c p8">{list.length} of {fmt(total)}. Search finds the rest.</p> : <Btn full onClick={() => setMore20(true)}>Show more of {fmt(total)}</Btn>)}
    </>
  );
  const groups = (
    <Card title="Write to a group" pad={false} link={<Link to="segments">All {SEGMENTS.length}</Link>}>
      {['risk', 'once', 'vip', 'new', ...(app.wide ? ['repeat', 'mugnocush', 'wedding', 'returns'] : [])].map((id) => { const x = SEGMENTS.find((y) => y.id === id); return (
        <button type="button" key={id} className="li pp-g" aria-current={g === id ? 'true' : undefined} onClick={() => setG(g === id ? null : id)}><span className="code">{fmt(x.n)}</span><span className="grow"><b className="li-t">{x.name}</b><span className="li-s" style={{ display: 'block' }}>{x.why}</span></span></button>
      ); })}
    </Card>
  );
  const head = group ? (
    <div className="pp-gh"><div className="grow"><h2><span className="code">{fmt(group.n)}</span> {group.name}</h2><p className="muted">{group.why}</p></div>{!app.wide && <IconBtn icon={X} label="Show everyone" paper onClick={() => setG(null)} />}
      {!picking && <Btn kind="ink" className="pp-gm" icon={SendHorizontal} to="broadcast-new" p={{ seg: group.id }}>Message these {fmt(group.n)}</Btn>}</div>
  ) : null;
  return (
    <Screen head="chats" foot={foot || null} actions={<><IconBtn icon={UserPlus} label="New contact" onClick={() => app.open(<NewSheet />)} />{manage && <IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title="Contacts" items={[{ label: 'Download everyone', sub: 'With the filters you set', icon: Download, onClick: () => app.note('Download') }, { label: 'Removed contacts', icon: RotateCcw, onClick: () => setTimeout(() => app.open(<GoneSheet />), 0) }, { label: 'How groups work', icon: Settings2, to: 'segments' }]} />)} />}</>}>
      {!app.wide && <Find placeholder="Name, phone or city" value={q} onChange={setQ} />}
      {!picking && !group && !q && <Faces />}
      {manage && app.wide && !picking && !group && <Tools items={[{ to: 'duplicates', label: 'Saved twice', icon: Copy, n: 3 }, { to: 'import-contacts', label: 'Import', icon: FileUp }]} />}
      {app.wide ? (
        <div className="pp-cw"><div className="stack">{groups}<StopCard /></div><div className="stack">{head || <div className="pp-gh"><div className="grow"><h2><span className="code">{fmt(CONTACTS.all)}</span> people</h2><p className="muted">{fmt(CONTACTS.bought)} bought from you, {fmt(CONTACTS.newMonth)} are new this month</p></div></div>}{people}</div></div>
      ) : (
        <>
          {head}
          {!group && !picking && !q && <>{groups}</>}
          {!group && <div className="pp-gh sm"><div className="grow"><h2><span className="code">{fmt(clean ? CONTACTS.all : list.length)}</span> {clean ? 'people' : list.length === 1 ? 'person' : 'people'}</h2></div></div>}
          {people}
          {!picking && !group && clean && <StopCard />}
          {!picking && !group && clean && manage && <Card pad={false}><Row icon={Copy} title="3 people are saved twice" sub="Put their chats and orders together" to="duplicates" /><Row icon={FileUp} title="Bring a list" sub="From Excel or another app" to="import-contacts" /></Card>}
        </>
      )}
    </Screen>
  );
}
/** Three people worth a tap today, so the page is about somebody. */
function Faces() {
  const app = useApp(); const get = (id) => PEOPLE_LIST.find((c) => c.id === id);
  return (
    <div className="pp-faces">{[['ayesha', 'Wrote last', () => '2 min ago'], ['usama', 'Slips away', (c) => `Quiet for ${c.days} days`], ['noreen', 'Spent the most', (c) => `Rs ${fmt(c.ltv)}`]].map(([id, t, s]) => { const c = get(id); return (
      <button type="button" key={id} className="card" onClick={() => openPerson(app, c)}><span className="t-sm muted b6">{t}</span><Avatar name={c.name} size="l" ch={c.ch} /><b className="cut">{c.name}</b><span className="t-sm">{s(c)}</span></button>); })}</div>
  );
}
function StopCard() {
  const app = useApp();
  return <Card pad={false}><Row lead={<span className="alr"><Ban size={20} /></span>} title={`${CONTACTS.stop} said STOP`} sub="They never get offers" onClick={() => app.open(<StopSheet />)} /></Card>;
}
