/* Who gets a broadcast (a group, everybody, a filter, or people you tick), and
   what stands in each blank. */
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Avatar, Btn, Choose, Field, Search, Seg, Thumb, Tick, fmt, useShop } from '../../kit/index.jsx';
import { CITY, PRODUCTS, prod } from '../../data/shop.js';
import { CONTACTS, SEGMENTS } from '../../data/facts.js';

/* A group can come from another page: {group: {id, name, n}}, or people ticked there: {n}. */
const mineOf = ({ seg, group: g, ...rest }) => { const { id: gid, name, n } = g && typeof g === 'object' ? g : { ...rest, id: g }; const id = gid || (n && !SEGMENTS.some((x) => x.id === seg) ? 'picked' : ''); if (!id) return null; const k = SEGMENTS.find((x) => x.id === id); return { ...k, id, name: name || k?.name || (id === 'picked' ? 'Ticked in your customers' : 'Your group'), n: n ?? k?.n ?? 0, why: k?.why || (id === 'picked' ? 'The people you ticked a moment ago' : 'Your own group') }; };
const groups = (w) => { const i = SEGMENTS.findIndex((x) => x.id === w.top); return w.mine ? [w.mine, ...SEGMENTS.filter((x) => x.id !== w.mine.id)] : i > 0 ? [SEGMENTS[i], ...SEGMENTS.filter((_, j) => j !== i)] : SEGMENTS; };
export const who0 = (p = {}) => { const mine = mineOf(p); const seg = mine ? mine.id : SEGMENTS.some((x) => x.id === p.seg) ? p.seg : ''; return { ...none, how: 'seg', mine, top: seg, seg }; };
const none = { city: 'any', bought: 'any', last: 'any', tag: 'any', ids: [] };
const any = (label) => ({ id: 'any', label, k: 1 });
const CITIES = [any('All cities'), ...[['KHI', 0.22], ['LHE', 0.2], ['ISB', 0.1], ['RWP', 0.07], ['FSD', 0.07], ['MUX', 0.06], ['PEW', 0.05], ['UET', 0.03]].map(([id, k]) => ({ id, label: CITY[id], k }))];
const BOUGHT = [any('Anything or nothing'), ...[['shawl', 0.095], ['kurta', 0.082], ['mug', 0.067], ['throw', 0.034], ['pyjama', 0.058]].map(([id, k]) => ({ id, label: prod(id).title, k })), { id: 'none', label: 'Nothing yet', k: 0.575 }];
const LAST = [any('Any time'), { id: 'm1', label: 'In the last 30 days', k: 0.11 }, { id: 'm3', label: 'In the last 90 days', k: 0.23 }, { id: 'old', label: 'More than 90 days ago', k: 0.19 }];
const TAGS = [any('With or without'), { id: 'w', label: 'Wedding', k: 0.06 }, { id: 'g', label: 'Gift', k: 0.04 }, { id: 'ad', label: 'From an ad', k: 0.31 }];
const F = [['city', 'City', CITIES], ['bought', 'Bought', BOUGHT], ['last', 'Last order', LAST], ['tag', 'Tag', TAGS]];
const OUT = CONTACTS.stop + CONTACTS.blocked;

/** name for the last page, n = people who get it, off = left out, all = how many fit. */
export function reach(w) {
  if (w.how === 'pick') return { name: 'Picked one by one', all: w.ids.length, off: 0, n: w.ids.length, why: 'Tick somebody' };
  if (w.how === 'seg') { const s = groups(w).find((x) => x.id === w.seg); const off = s && s.id !== 'vip' && s.n > 20 ? Math.max(1, Math.round(s.n * 0.013)) : 0; return { name: s?.name, all: s?.n || 0, off, n: s ? s.n - off : 0, why: 'Pick a group' }; }
  const on = F.map(([k, , l]) => l.find((x) => x.id === w[k])).filter((x) => x.id !== 'any'); const all = w.how === 'all' ? CONTACTS.all : Math.round(on.reduce((a, x) => a * x.k, CONTACTS.all));
  const off = Math.round((all * OUT) / CONTACTS.all); return { name: w.how === 'all' ? 'Everybody' : on.map((x) => x.label).join(', ') || 'Everybody', all, off, n: all - off, why: 'Nobody fits' };
}

export function Who({ w, set, to }) {
  const r = reach(w); const up = (x) => set({ ...w, ...x });
  return (
    <div className="stack">
      <Seg value={w.how} onChange={(how) => up({ how })} items={[{ id: 'seg', label: 'Group' }, { id: 'all', label: 'Everybody' }, { id: 'filter', label: 'Filter' }, { id: 'pick', label: 'Pick' }]} />
      {w.how === 'seg' && <><div className="mk-seg">{groups(w).map((x) => <button type="button" key={x.id} role="radio" aria-checked={x.id === w.seg} className="opt" onClick={() => up({ seg: x.id })}><span className="grow"><b>{x.name}</b><small>{x.why}</small></span><span className="code">{fmt(x.n)}</span></button>)}</div><div className="row"><Btn size="sm" icon={Plus} to="segment-edit">Make a new group</Btn></div></>}
      {w.how === 'all' && <><section className="card mk-cnt"><span className="code">{fmt(r.n)}</span><p><b>people get it.</b> {OUT} more said STOP or are blocked.</p></section><p className="muted" style={{ padding: '0 4px' }}>7 of 12 never bought anything. A group often brings more for less money.</p></>}
      {w.how === 'filter' && <><section className="card p16 mk-flt">{F.map(([k, t, l]) => <Choose key={k} label={t} value={w[k]} onChange={(v) => up({ [k]: v })} options={l.map(({ id, label }) => ({ id, label }))} />)}</section>
        <section className="card mk-cnt"><span className="code">{fmt(r.n)}</span><p><b>{r.n === 1 ? 'person fits.' : 'people fit.'}</b> {r.off ? `${r.off} who said STOP or are blocked are already out.` : 'Nobody of them said STOP.'}</p></section><div className="row"><Btn size="sm" icon={Plus} to="segment-edit">Keep it as a group</Btn></div></>}
      {w.how === 'pick' && <PickPeople ids={w.ids} set={(ids) => up({ ids })} />}
    </div>
  );
}
function PickPeople({ ids, set }) {
  const list = useShop((s) => s.chats); const [q, setQ] = useState(''); const hit = list.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()) || (CITY[c.city] || '').toLowerCase().startsWith(q.trim().toLowerCase())); const flip = (id) => set(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  return <><Search value={q} onChange={setQ} placeholder="Name or city" /><section className="card">{hit.map((c) => <div key={c.id} className="li lead mk-pp" onClick={() => flip(c.id)}><Avatar name={c.name} ch={c.ch} /><span className="grow"><span className="li-t">{c.name}</span><span className="li-s" style={{ display: 'block' }}>{CITY[c.city]}, {c.buys ? `${c.buys} ${c.buys === 1 ? 'order' : 'orders'}` : 'never bought'}</span></span><Tick on={ids.includes(c.id)} set={() => flip(c.id)} label={c.name} /></div>)}{!hit.length && <p className="muted p16">Nobody is called that.</p>}</section></>;
}

/* --------------------------------------------------------------- blanks */
const FIELDS = [{ id: 'first', label: 'First name', v: 'Ayesha', no: 0.04 }, { id: 'full', label: 'Full name', v: 'Ayesha Khan', no: 0.04 }, { id: 'city', label: 'City', v: 'Lahore', no: 0.17 }, { id: 'last', label: 'Last thing they bought', v: 'Linen kurta', no: 0.3 }, { id: 'size', label: 'Kurta size', v: 'M', no: 0.62, own: true }];
const start = { 'First name': { from: 'contact', f: 'first' }, Product: { from: 'shop', p: 'throw' }, Code: { from: 'typed', t: 'SHUKRIA10' } };
export const blank = (x, k) => x[k] || start[k] || { from: 'typed', t: '' };
export const blankValue = (b) => (b.from === 'contact' ? FIELDS.find((f) => f.id === (b.f || 'first')).v : b.from === 'shop' ? prod(b.p || 'throw').title : b.t);
/** One blank of the text and where its word comes from. */
export function Blank({ k, b, set, n }) {
  const f = FIELDS.find((x) => x.id === (b.f || 'first')); const none = Math.round(n * f.no); const up = (x) => set({ ...b, ...x });
  return (
    <section className="card p16 stack g12"><h3 className="b8 t-lg">{k}</h3>
      <Seg value={b.from} onChange={(from) => up({ from })} items={[...(k === 'Product' ? [{ id: 'shop', label: 'From the shop' }] : []), { id: 'contact', label: k === 'Product' ? 'The contact' : 'From the contact' }, { id: 'typed', label: 'Typed' }]} />
      {b.from === 'shop' && <Choose label="Product" value={b.p || 'throw'} options={PRODUCTS.map((x) => ({ id: x.id, label: x.title }))} onChange={(p) => up({ p })} lead={<Thumb p={prod(b.p || 'throw')} size={32} />} />}
      {b.from === 'contact' && <Choose label="Field" value={f.id} options={FIELDS.map((x) => ({ id: x.id, label: x.label, sub: x.own ? 'Your own field' : null }))} onChange={(v) => up({ f: v })} hint={none ? `${fmt(none)} people have nothing there. They may not get the message.` : null} />}
      {b.from === 'typed' && <Field label="The same for everybody" value={b.t || ''} onChange={(t) => up({ t })} hint={k === 'Code' ? 'It must exist in your shop' : null} />}
    </section>
  );
}
