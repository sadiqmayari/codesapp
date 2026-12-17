/* Roles: one sentence per job, and the app seen through somebody else's eyes. */
import { useMemo, useState } from 'react';
import { Check, Copy, Eye, Minus, ScanLine, X } from 'lucide-react';
import { App, Avatar, Btn, Card, Chips, Field, Link, Note, Row, Screen, Sheet, Switch, Tag, Toggle, Slider, createStore, useApp, useShop } from '../../kit/index.jsx';
import { ROLES } from '../../data/menu.js';
import { lane } from '../../data/shop.js';
import { screens } from '../index.js';
import { SetScreen } from '../setup/frame.jsx';
import { ALLR, RIGHTS, ROLE, cx, folk, patchFolk, extraOf, right, roleOf } from './data.js';

const Faces = ({ l }) => <span className="pe-faces">{l.slice(0, 3).map((p) => <Avatar key={p.id} name={p.name} size="xs" />)}{l.length > 3 && <b>+{l.length - 3}</b>}</span>;
export function Roles() {
  const app = useApp(); const list = useShop(folk); const copies = useShop((s) => s.ownRoles || []); const [gone, setGone] = useState([]);
  const adeel = list.find((p) => p.id === 'adeel'); const ask = [
    !extraOf(adeel).includes('book') && { id: 'a', p: adeel, t: 'Adeel asks somebody to book for him 12 times a day', s: 'Dispatch leads cannot book parcels. Give him that right?', yes: 'Let Adeel book', run: () => { patchFolk(app, 'adeel', { extra: ['book'] }); app.toast('Adeel can book parcels now', { undo: () => patchFolk(app, 'adeel', { extra: [] }) }); } },
    { id: 'b', p: list.find((p) => p.id === 'farah'), t: 'Farah has not opened profit and loss since September', s: 'It is a right on top of her role. Take it away?', yes: 'Take it away', run: () => { setGone([...gone, 'b']); patchFolk(app, 'farah', { extra: [] }); app.toast('Farah has the normal Finance rights now', { undo: () => { setGone(gone); patchFolk(app, 'farah', { extra: ['pnl'] }); } }); } },
  ].filter((x) => x && !gone.includes(x.id));
  const R = (r) => { const l = list.filter((p) => roleOf(p).id === r.id); return <Row key={r.id} title={r.name} sub={r.say} wrap trail={l.length ? <Faces l={l} /> : <span className="t-sm muted">Nobody</span>} to="role" p={{ id: r.id }} />; };
  return (
    <SetScreen title="Roles" sub="9 jobs, each with its own app" actions={<Btn size="sm" icon={Eye} to="see-as">See as</Btn>}>
      {ask.map((x) => <Card key={x.id} ai><div className="pe-ask"><Avatar name={x.p.name} /><span className="grow"><b>{x.t}</b><p>{x.s}</p><span className="row g8"><Btn size="sm" kind="ink" onClick={x.run}>{x.yes}</Btn><Btn size="sm" kind="quiet" onClick={() => { setGone([...gone, x.id]); app.toast('Stays as it is', { undo: () => setGone(gone) }); }}>Leave it</Btn></span></span></div></Card>)}
      <Card pad={false}>{ROLE.map(R)}</Card>
      {copies.length > 0 && <Card title="Made by you" pad={false}>{copies.map((r) => <Row key={r.id} title={r.name} sub={`Made from ${r.from}`} trail={<span className="t-sm muted">Nobody</span>} to="role" p={{ id: r.id }} />)}</Card>}
      <p className="t-sm muted" style={{ padding: '0 4px' }}>You are the owner. That is not a role you can give away. For one person, change single rights on their page.</p>
    </SetScreen>
  );
}

export function Role() {
  const app = useApp(); const list = useShop(folk); const copies = useShop((s) => s.ownRoles || []); const r = [...ROLE, ...copies].find((x) => x.id === app.p.id) || ROLE[2];
  return <One key={r.id} r={r} own={copies.includes(r)} ppl={list.filter((p) => roleOf(p).id === r.id)} />;
}
function One({ r, own, ppl }) {
  const app = useApp(); const [has, setHas] = useState(r.has); const [name, setName] = useState(r.name); const [disc, setDisc] = useState(r.disc || 0);
  const copy = () => { const id = `own${Date.now() % 1e5}`; app.store.set((s) => ({ ownRoles: [...(s.ownRoles || []), { ...r, id, name: `${r.name}, own`, from: r.name }] })); app.go('role', { id }, { push: true }); app.toast('Change what you like. The old role stays'); };
  const save = () => { app.store.set((s) => ({ ownRoles: s.ownRoles.map((x) => (x.id === r.id ? { ...x, name, has, disc } : x)) })); app.back(); app.toast('Saved'); };
  const flip = (k) => setHas(has.includes(k) ? has.filter((x) => x !== k) : [...has, k]); const no = ALLR.filter((k) => !has.includes(k));
  return (
    <SetScreen title={own ? name : r.name} sub={own ? `Made from ${r.from}` : 'Built in'} foot={own ? <Btn kind="go" full onClick={save}>Save {name}</Btn> : <Btn full icon={Copy} onClick={copy}>Make your own from it</Btn>}>
      <section className="card pe-role"><h2>{r.say}</h2><p>{has.length} of {ALLR.length} rights{!own && disc ? `, discounts up to ${disc}%` : ''}{r.code ? ', needs a code to sign in' : ''}.</p><Link icon={Eye} to="see-as" p={{ id: r.id }}>See the app like this</Link></section>
      {own ? <>
        <Card><Field label="Name of the role" value={name} onChange={setName} /><div className="mt16"><Slider label="Discount they may give" v={disc} set={setDisc} max={50} step={5} fmt={(x) => (x ? `${x}%` : 'None')} /></div></Card>
        {RIGHTS.map(([g, l]) => <Card key={g} title={g}><div className="pe-rights flat">{l.map(([k, t]) => <div key={k} className="pe-rt"><span className="grow">{t}</span>{k === 'bill' ? <small className="muted">Only you</small> : <Switch on={has.includes(k)} set={() => flip(k)} label={t} />}</div>)}</div></Card>)}
      </> : <>
        <div className={cx(app.wide ? 'w2' : 'stack')}>
          <Card title="May do"><ul className="pe-can">{has.slice(0, r.id === 'admin' ? 99 : 12).map((k) => <li key={k}><Check size={18} strokeWidth={3} />{right(k)}</li>)}</ul></Card>
          <div className="stack">{no.length > 0 && <Card title="May not do"><ul className="pe-can no">{no.slice(0, 7).map((k) => <li key={k}><Minus size={18} strokeWidth={3} />{right(k)}</li>)}</ul>{no.length > 7 && <p className="t-sm muted mt8">and {no.length - 7} more</p>}</Card>}
            <Card title={ppl.length ? `${ppl.length} ${ppl.length === 1 ? 'person has' : 'people have'} it` : 'Nobody has it yet'} pad={false}>{ppl.length ? ppl.map((p) => <Row key={p.id} lead={<Avatar name={p.name} size="s" />} title={p.name} sub={extraOf(p).length ? `Also: ${extraOf(p).map((k) => right(k).toLowerCase()).join(', ')}` : null} to="person" p={{ id: p.id }} />) : <p className="card-b muted">Give it to somebody on their page.</p>}</Card></div>
        </div>
      </>}
    </SetScreen>
  );
}

/* ------------------------------------------------------------- see as */
/** The real app of that job, on a copy of the shop. What you tap in there stays in there. */
function Walk({ r, no }) {
  const app = useApp(); const store = useMemo(() => createStore(() => ({ ...app.store.get(), out: false })), []);
  return (
    <Sheet full title={`You are ${r.name.match(/^[AEO]/) ? 'an' : 'a'} ${r.name.toLowerCase().replace('hr', 'HR')} now`} sub="A copy of your shop. Tap anything" foot={<div className="pe-wfoot"><span><X size={17} strokeWidth={3} />{no.length ? `Not here: ${no.map((k) => right(k).toLowerCase()).join(', ')}` : 'Everything is here'}</span><Btn kind="ink" size="sm" onClick={app.close}>Stop</Btn></div>}>
      <div className="pe-walk"><App registry={app.registry} store={store} role={r.as} theme={app.theme} /></div>
    </Sheet>
  );
}
export function SeeAs() {
  const app = useApp(); const shop = useShop(); const [id, set] = useState(ROLE.some((r) => r.id === app.p.id) ? app.p.id : 'packer'); const r = ROLE.find((x) => x.id === id); const x = ROLES[r.as];
  const home = screens.find((s) => s.id === x.home); const C = home?.C; const no = ['money', 'pnl', 'payroll', 'allchats', 'book', 'create', 'set', 'bill'].filter((k) => !r.has.includes(k)).slice(0, 3);
  const n = (b) => (typeof b.n === 'function' ? b.n(shop) : b.n);
  return (
    <SetScreen title="See the app as" sub="Nothing you tap here changes anything" foot={<Btn kind="ink" full icon={Eye} onClick={() => app.open(<Walk r={r} no={no} />)}>Walk around as {r.name.toLowerCase()}</Btn>}>
      <Chips value={id} onChange={set} items={ROLE.map((y) => ({ id: y.id, label: y.name }))} />
      <div className="pe-as">
        <div className="pe-ph" aria-label={`The phone of a ${r.name.toLowerCase()}`}>
          <header><b>{home?.title || 'Today'}</b><span>{x.who}</span></header>
          <Wire k={r.id} shop={shop} />
          <footer>{x.bar.map((b, i) => <span key={i} className={cx(b.mid && 'mid', i === 0 && 'on')}>{b.mid ? <i>{b.mid === 'scan' ? <ScanLine size={15} /> : '+'}</i> : <b.icon size={17} />}{n(b) > 0 && <em>{n(b)}</em>}<small>{b.label}</small></span>)}</footer>
        </div>
        <div className="stack">
          <Card title={r.name}><p className="pe-say sm">{r.say}</p><p className="muted mt8">{r.view ? 'Every button that changes something is gone.' : `In the menu: ${r.id === 'admin' ? 'everything except your plan' : x.only ? `${x.only.length - 1} pages and the settings` : 'everything'}.`}</p></Card>
          <Card title="Cannot"><ul className="pe-can no">{no.map((k) => <li key={k}><X size={18} strokeWidth={3} />{right(k)}</li>)}</ul><p className="t-sm muted mt12">Not only hidden. The server refuses it too.</p></Card>
        </div>
      </div>
    </SetScreen>
  );
}
/** The first screen of a job in a few lines, with the live numbers of the shop. */
function Wire({ k, shop }) {
  const L = { admin: ['Rs 312,480', 'kept today', ['Parcels need an answer', 'Approve 3 requests', 'TCS statement is here']], sales: ['Samreen I.', 'waits the longest', ['Suggested answer', `Confirm ${lane(shop, 'confirm')} orders`, '214 of 300 orders']], desk: [lane(shop, 'confirm'), 'orders to confirm', [`Book ${lane(shop, 'book')}`, 'Wrong address: 4', 'Call again: 6']], dispatch: [lane(shop, 'dispatch'), 'parcels without a load sheet', ['Leopards, van at 17:00', 'TCS, van at 18:00', 'Returns to scan: 12']], packer: [shop.toPack, 'parcels to pack', ['Scan a parcel', 'Tick what goes in', 'Packed']], finance: ['TCS', 'new statement, 268 parcels', ['2 do not match', 'Cash owed by couriers', 'Bills this week: 2']], hr: ['12 here', '2 late, 1 did not come', [`${shop.requests.length} requests`, 'Payroll for November', 'Add a person']], content: ['4 tasks', 'due this week', ['Shawl video, today', 'Post for Friday', 'Parcels to creators: 3']] }[k === 'manager' ? 'admin' : k];
  return <div className="pe-wire"><b className="code">{L[0]}</b><span>{L[1]}</span>{L[2].map((t) => <i key={t}>{t}</i>)}</div>;
}
