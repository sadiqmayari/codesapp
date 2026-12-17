import { useState } from 'react';
import { ChevronDown, Pencil, Plus, SendHorizontal, SlidersHorizontal, X } from 'lucide-react';
import { Avatar, Btn, Card, Choose, Field, IconBtn, Note, PickSheet, Screen, Sheet, Tag, Thumb, Toggle, fmt, useApp } from '../../kit/index.jsx';
import { CITY, PRODUCTS, prod } from '../../data/shop.js';
import { CONTACTS, SALES, SEGMENTS } from '../../data/facts.js';
import { LAST_SENT, PEOPLE_LIST, MORE_PEOPLE, mk } from './data.js';
import { GroupBody, openPerson } from './contacts.jsx';

/* ------------------------------------------------------------- all groups */
function RulesSheet() {
  const app = useApp();
  const [best, setBest] = useState('auto'); const [risk, setRisk] = useState('auto'); const [tag, setTag] = useState(true);
  const own = (v) => [{ id: 'auto', label: `CodesApp decides, now ${v[0]}` }, ...v.slice(1).map((x) => ({ id: x, label: x }))];
  return (
    <Sheet title="How groups are made" sub="From your own orders, again every 6 hours" foot={<Btn kind="ink" full onClick={() => { app.close(); app.toast('Saved. Groups are counted again'); }}>Save</Btn>}>
      <Choose label="A best customer kept more than" value={best} onChange={setBest} options={own(['Rs 24,000', 'Rs 15,000', 'Rs 20,000', 'Rs 40,000'])} hint="The top tenth of everyone who bought" />
      <Choose label="Someone slips away after" value={risk} onChange={setRisk} options={own(['62 days', '30 days', '45 days', '90 days'])} hint="Twice as long as your customers usually wait" />
      <div style={{ margin: '0 -18px' }}><Toggle title="Show the group as a tag in chats" sub="So an agent sees “Best customer” while answering" on={tag} set={setTag} /></div>
    </Sheet>
  );
}
export function Segments({ id }) {
  const app = useApp();
  const [on, setOn] = useState(id || (app.wide ? 'vip' : null));
  const [off, setOff] = useState(['mugnocush']);
  const see = (g) => app.go('contacts', { seg: g.id }, { push: true });
  const flip = (g) => { const was = off; setOff(off.includes(g.id) ? off.filter((x) => x !== g.id) : [...off, g.id]); app.toast(off.includes(g.id) ? `“${g.name}” is back` : `“${g.name}” is off`, { undo: () => setOff(was) }); };
  const lost = SEGMENTS.find((x) => x.id === 'risk'); const cur = SEGMENTS.find((x) => x.id === on);
  const line = (g) => {
    const is = on === g.id; const last = LAST_SENT[g.id]; const out = off.includes(g.id);
    return (
      <div key={g.id} className={`pp-gr ${is && !app.wide ? 'open' : ''} ${out ? 'out' : ''}`}>
        <button type="button" className="li pp-g" aria-current={is && app.wide ? 'true' : undefined} aria-expanded={app.wide ? undefined : is} onClick={() => setOn(is && !app.wide ? null : g.id)}>
          <span className="code">{out ? '0' : fmt(g.n)}</span><span className="grow"><b className="li-t">{g.name}</b><span className="li-s" style={{ display: 'block' }}>{g.why}</span>{!is && <span className="t-sm" style={{ display: 'block', marginTop: 3 }}>{out ? 'Off' : last ? `Last message ${last[1]}` : <b className="c-wait">Never messaged</b>}</span>}</span>
          {!app.wide && <ChevronDown size={20} className="muted pp-cv" />}
        </button>
        {is && !app.wide && <div className="pp-gin"><GroupBody g={g} on={!out} setOn={() => flip(g)} see={() => see(g)} /><Btn kind="ink" full icon={SendHorizontal} disabled={out} to="broadcast-new" p={{ seg: g.id }}>Message these {fmt(g.n)}</Btn></div>}
      </div>
    );
  };
  return (
    <Screen title="Groups" sub="Who belongs together, counted from their orders" actions={<IconBtn icon={SlidersHorizontal} label="How groups are made" onClick={() => app.open(<RulesSheet />)} />}
      foot={app.wide ? null : <Btn full icon={Plus} to="segment-edit">Make your own group</Btn>}
      aside={app.wide && cur ? <aside className="pane ctx pp-aside"><h2 className="pp-gt"><span className="code">{fmt(cur.n)}</span>{cur.name}</h2><p className="muted" style={{ marginBottom: 16 }}>{cur.why}</p><GroupBody g={cur} on={!off.includes(cur.id)} setOn={() => flip(cur)} see={() => see(cur)} key={cur.id} /><Btn kind="ink" full className="mt12" icon={SendHorizontal} to="broadcast-new" p={{ seg: cur.id }}>Message these {fmt(cur.n)}</Btn></aside> : null}>
      <section className="card pp-lost"><h2><span className="code">{fmt(lost.n)}</span> good customers are slipping away</h2><p>They used to buy every 31 days and have been quiet for 62. Nobody has written to them.</p><Btn kind="go" icon={SendHorizontal} to="broadcast-new" p={{ seg: 'risk' }}>Message these {fmt(lost.n)}</Btn></section>
      <Card title="Your own" pad={false} link={app.wide ? <Btn size="sm" icon={Plus} to="segment-edit">New group</Btn> : null}>{SEGMENTS.filter((x) => !x.auto).map(line)}</Card>
      <Card title="Made by CodesApp" pad={false}>{SEGMENTS.filter((x) => x.auto && !off.includes(x.id)).map(line)}</Card>
      {off.length > 0 && <Card title="Off" pad={false}>{SEGMENTS.filter((x) => off.includes(x.id)).map((g) => <Toggle key={g.id} title={g.name} sub={g.why} on={false} set={() => flip(g)} />)}</Card>}
    </Screen>
  );
}

/* ------------------------------------------------- a group as a sentence */
const share = Object.fromEntries(SALES.cities.map(([c, , n]) => [c, n / SALES.orders]));
const WHERE = [['any', 'any city', 1], ['khilhe', 'Karachi or Lahore', share.KHI + share.LHE], ...['KHI', 'LHE', 'ISB', 'RWP', 'FSD', 'PEW'].map((c) => [c, CITY[c], share[c]])];
const TIMES = [['1', 'once or more', 1], ['2', '2 times or more', 0.35], ['3', '3 times or more', 0.13]];
const QUIET = [['0', 'any number of days', 1], ['30', '30 days', 0.84], ['60', '60 days', 0.62], ['90', '90 days', 0.41]];
const XTRA = { ad: ['came from an ad', 0.46], good: ['sent nothing back', 0.83], wed: ['have the tag Wedding', 0.06], open: ['wrote to you this month', 0.24] };
const sold = PRODUCTS.reduce((a, p) => a + p.sold, 0);
const WHAT = [['any', 'anything', 1], ...PRODUCTS.filter((p) => p.id !== 'tote').map((p) => [p.id, `a ${p.title.toLowerCase()}`.replace('a ajrak', 'an ajrak').replace('a amber', 'an amber').replace('a embroidered', 'an embroidered').replace('a kids pyjama set', 'a kids pyjama set').replace('a wooden blocks', 'wooden blocks').replace('a rose soap', 'rose soap'), p.id === 'shawl' ? 1180 / CONTACTS.bought : Math.min(0.32, (p.sold / sold) * 1.6)])];
const get = (list, id) => list.find((x) => x[0] === id);

export function SegmentEdit({ from }) {
  const app = useApp();
  const src = SEGMENTS.find((x) => x.id === from);
  const [w, setW] = useState(from && from !== 'shawl' ? 'any' : 'khilhe'); const [p, setP] = useState(!from || from === 'shawl' ? 'shawl' : from === 'mugnocush' ? 'mug' : 'any');
  const [t, setT] = useState(from === 'once' ? '1' : '2'); const [q, setQ] = useState(from && from !== 'risk' ? '0' : '60'); const [x, setX] = useState(from === 'wedding' ? ['wed'] : []);
  const [name, setName] = useState(null); const [tag, setTag] = useState(false);
  const n = Math.max(0, Math.round(CONTACTS.bought * get(WHERE, w)[2] * get(WHAT, p)[2] * get(TIMES, t)[2] * get(QUIET, q)[2] * x.reduce((a, k) => a * XTRA[k][1], 1)));
  const stop = Math.round(n * 0.026);
  const fit = PEOPLE_LIST.filter((c) => c.buys >= +t && (p === 'any' || c.p.includes(p)) && (w === 'any' || (w === 'khilhe' ? ['KHI', 'LHE'].includes(c.city) : c.city === w)) && (c.days ?? 0) >= +q && (!x.includes('good') || !c.back) && (!x.includes('wed') || c.tags.includes('Wedding')));
  /* the sample holds twenty people, so the rest of the five are typical ones */
  const five = [...fit.map((c) => ({ id: c.id, name: c.name, c })), ...MORE_PEOPLE.filter((c) => w === 'any' || (w === 'khilhe' ? ['KHI', 'LHE'].includes(c.city) : c.city === w)).concat(MORE_PEOPLE.map((c, i) => mk(c.name, w === 'any' || w === 'khilhe' ? 'LHE' : w, i))).map((c) => ({ id: c.id, name: c.name, c }))].filter((c, i, a) => a.findIndex((y) => y.name === c.name) === i).slice(0, Math.min(5, n));
  const auto = `${p === 'any' ? 'Buyers' : `${prod(p).title}`}${w === 'any' ? '' : `, ${w === 'khilhe' ? 'KHI and LHE' : CITY[w]}`}`;
  const title = name ?? (src && !src.auto ? src.name : auto);
  const blank = (list, v, set, ttl) => <button type="button" className="pp-bl" onClick={() => app.open(<PickSheet title={ttl} value={v} options={list.map(([id, label]) => ({ id, label: label[0].toUpperCase() + label.slice(1), lead: ttl === 'Who bought' && id !== 'any' ? <Thumb p={prod(id)} size={40} /> : undefined }))} onPick={(k) => { set(k); app.close(); }} />)}>{get(list, v)[1]}</button>;
  const more = Object.keys(XTRA).filter((k) => !x.includes(k));
  return (
    <Screen title={src && !src.auto ? 'Change a group' : 'New group'} sub={src ? (src.auto ? `A copy of “${src.name}”` : src.name) : 'Tap the underlined words'}
      foot={<Btn kind="go" full disabled={!n || !title.trim()} onClick={() => { app.back(); app.toast(`“${title}” saved with ${fmt(n)} people`, { to: 'broadcast-new', p: { group: { id: from && src && !src.auto ? from : 'own', name: title, n: n - stop } }, toLabel: 'Message them' }); }}>{!n ? 'Nobody fits yet' : !title.trim() ? 'Give it a name' : `Save group of ${fmt(n)} people`}</Btn>}>
      <div className="pp-se">
        <section className="card pp-sent">
          <p>People in {blank(WHERE, w, setW, 'People in')} who bought {blank(WHAT, p, setP, 'Who bought')} {blank(TIMES, t, setT, 'How often')}{q === '0' ? <> in {blank(QUIET, q, setQ, 'Quiet for at least')}</> : <> and nothing in the last {blank(QUIET, q, setQ, 'Quiet for at least')}</>}{x.map((k) => <span key={k}>, and <button type="button" className="pp-bl rm" aria-label={`Take out: ${XTRA[k][0]}`} onClick={() => setX(x.filter((y) => y !== k))}>{XTRA[k][0]} <X size={17} strokeWidth={2.6} /></button></span>)}.</p>
          {more.length > 0 && <button type="button" className="lk pp-add" onClick={() => app.open(<PickSheet title="And they also" options={more.map((k) => ({ id: k, label: XTRA[k][0][0].toUpperCase() + XTRA[k][0].slice(1) }))} onPick={(k) => { setX([...x, k]); app.close(); }} />)}><Plus size={18} strokeWidth={2.6} /> Add one more rule</button>}
        </section>
        <section className="card pp-hits" aria-live="polite">
          <div className="row base g12"><span className="hero">{fmt(n)}</span><span className="t-lg b7">{n === 1 ? 'person' : 'people'} now</span></div>
          {stop > 0 && <p className="t-sm muted">{stop} of them said STOP and get no offers</p>}
          <div className="pp-names">{five.map((c) => <button type="button" key={c.id} onClick={() => openPerson(app, c.c)}><Avatar name={c.name} size="s" /><span className="cut">{c.name}</span></button>)}</div>
        </section>
        <section className="card">
          <div className="p16" style={{ paddingBottom: 4 }}><Field label="Name of the group" value={title} onChange={setName} trail={<Pencil size={18} className="muted" />} /></div>
          <Toggle title="Show it as a tag in chats" on={tag} set={setTag} />
        </section>
        {src?.auto && <Note>“{src.name}” stays as it is. This one is yours, and it is counted again every 6 hours too.</Note>}
      </div>
    </Screen>
  );
}
