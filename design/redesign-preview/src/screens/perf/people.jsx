/* Everybody, and one form for one person: new and existing people use the same. */
import { useRef, useState } from 'react';
import { ChevronDown, LogOut, Plus, UserMinus } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Card, Choose, ConfirmSheet, DataList, Field, Link, Money, Note, Options, Pick, Row, Screen, Search, Sheet, Switch, Tag, Toggle, fmt, useApp, useShop } from '../../kit/index.jsx';
import { PEOPLE } from '../../data/shop.js';
import { ROLES } from '../../data/menu.js';
import { SetScreen } from '../setup/frame.jsx';
import { RIGHTS, ROLE, addFolk, cx, dropFolk, extraOf, folk, patchFolk, right, roleOf } from './data.js';

const ST = { in: ['In since', 'go'], late: ['Late, since', 'wait'], out: ['Comes at 13:00', ''], leave: ['On leave', ''], absent: ['Did not come', 'stop'], none: ['', ''], new: ['Not signed in yet', 'wait'], off: ['Paused', 'stop'] };
const now = (p) => (p.off ? ST.off : ST[p.st] || ST.none); const nowText = (p) => `${now(p)[0]}${['in', 'late'].includes(p.st) && !p.off ? ` ${p.t}` : ''}`;
const diff = (p) => { const e = extraOf(p).length; const m = (p.less || []).length; return [e && `${e} right more`, m && `${m} less`].filter(Boolean).join(', '); };

export function People() {
  const app = useApp(); const list = useShop(folk); const [q, setQ] = useState(''); const [r, setR] = useState('all');
  const hits = list.filter((p) => (r === 'all' || roleOf(p).id === r) && `${p.name} ${p.role}`.toLowerCase().includes(q.toLowerCase()));
  const here = list.filter((p) => ['in', 'late'].includes(p.st) && !p.off).length;
  const opts = [{ id: 'all', label: 'Every role' }, ...ROLE.filter((x) => list.some((p) => roleOf(p).id === x.id)).map((x) => ({ id: x.id, label: x.name, sub: `${list.filter((p) => roleOf(p).id === x.id).length}` }))];
  return (
    <Screen head="team" foot={<Btn kind="go" full icon={Plus} to="person" p={{ id: 'new' }}>Add a person</Btn>}>
      <div className="row g8 pe-ctl"><div className="grow"><Search value={q} onChange={setQ} placeholder={`Find one of ${list.length}`} /></div><Pick label="Role" value={r} onChange={setR} options={opts} /></div>
      {!q && r === 'all' && <p className="pe-say sm" style={{ padding: '2px 4px' }}>{here} are here now. <span className="muted">Your plan has room for {20 - list.length} more.</span></p>}
      {hits.length && !app.wide ? <Card pad={false}>{hits.map((p) => <Row key={p.id} lead={<Avatar name={p.name} />} title={p.name} sub={<>{roleOf(p).id === 'content' ? p.role : roleOf(p).name}{diff(p) && `, ${diff(p)}`}</>} trail={<span className={cx('t-sm b6 nw', now(p)[1] ? `c-${now(p)[1]}` : 'muted')}>{nowText(p)}</span>} to="person" p={{ id: p.id }} />)}</Card> : hits.length ? (
        <DataList rows={hits} onOpen={(p) => app.go('person', { id: p.id }, { push: true })}
          cols={[{ id: 'n', label: 'Name', cell: (p) => <span className="row g12"><Avatar name={p.name} size="s" /><b>{p.name}</b></span> }, { id: 'r', label: 'Role', cell: (p) => <>{roleOf(p).id === 'content' ? p.role : roleOf(p).name}{diff(p) && <> <Tag>{diff(p)}</Tag></>}</> }, { id: 's', label: 'Hours', cell: (p) => <span className="muted">{p.shift || 'Not counted'}</span> }, { id: 'now', label: 'Now', cell: (p) => <span className={now(p)[1] ? `c-${now(p)[1]}` : 'muted'}>{nowText(p) || 'Owner'}</span> }]}
          />
      ) : <Card><p className="c muted" style={{ padding: 20 }}>Nobody with this name. <Link onClick={() => { setQ(''); setR('all'); }}>Show everybody</Link></p></Card>}
      {!app.wide && <Card pad={false}><Row title="Roles" sub="What each job may do" to="roles" /></Card>}
    </Screen>
  );
}

/* ---------------------------------------------------------------- the form */
const SECT = [['base', 'Basics'], ['role', 'Role'], ['hours', 'Hours'], ['pay', 'Pay'], ['acc', 'Account']];
const SHIFT = ['9:30 to 18:30', '9:00 to 18:00', '10:00 to 19:00', '13:00 to 21:00', 'Flexible, 8 h'].map((x) => ({ id: x, label: x }));
const LATE = [{ id: 'co', label: 'After 15 minutes', sub: 'Like everybody' }, { id: 'never', label: 'Never counts as late', sub: 'The hours still count' }];
/** What this job looks like from the inside, in words. */
function Sees({ r }) {
  const x = ROLES[r.as]; const bar = x.bar.filter((b) => b.label !== 'Menu').map((b) => b.label); const home = bar[0];
  return <div className="pe-sees"><b>{r.say}</b><span>Opens on <b>{home}</b>. At the bottom: {bar.slice(1).join(', ')}.</span>{r.disc && <span>Discount up to {r.disc}%.</span>}{r.code && <span>Needs a code from the phone to sign in.</span>}{r.view && <span>Cannot change anything.</span>}</div>;
}
function Rights({ r, extra, less, set, lock }) {
  const [open, setOpen] = useState(null); const on = (k) => (r.has.includes(k) && !less.includes(k)) || extra.includes(k);
  const flip = (k) => { const has = r.has.includes(k); if (has) set({ less: less.includes(k) ? less.filter((x) => x !== k) : [...less, k] }); else set({ extra: extra.includes(k) ? extra.filter((x) => x !== k) : [...extra, k] }); };
  return (
    <div className="pe-rights">
      {RIGHTS.map(([g, l]) => { const n = l.filter(([k]) => on(k)).length; const is = open === g; return (
        <div key={g}><button type="button" className="pe-rg" aria-expanded={is} onClick={() => setOpen(is ? null : g)}><b className="grow">{g}</b><span className={n ? '' : 'muted'}>{n === l.length ? 'All' : n ? `${n} of ${l.length}` : 'Nothing'}</span><ChevronDown size={19} style={{ transform: is ? 'rotate(180deg)' : 'none' }} /></button>
          {is && l.map(([k, t]) => { const plus = extra.includes(k); const minus = less.includes(k); return <div key={k} className="pe-rt"><span className="grow">{t}{plus && <Tag tone="move">More than the role</Tag>}{minus && <Tag tone="wait">Taken away</Tag>}</span>{k === 'bill' && r.id !== 'owner' ? <small className="muted">Only Hina</small> : lock ? <span className="t-sm b6">{on(k) ? 'Yes' : 'No'}</span> : <Switch on={on(k)} set={() => flip(k)} label={t} />}</div>; })}
        </div>); })}
    </div>
  );
}
function Leave({ p, kind }) {
  const app = useApp(); const [to, set] = useState('pool'); const n = { sana: 14, nida: 11, hamza: 9, rabia: 3 }[p.id] || 0; const del = kind === 'del';
  const run = () => { app.close(); patchFolk(app, p.id, { off: true }); app.toast(`${p.name} is ${del ? 'removed' : 'paused'}${n ? `, ${n} chats moved` : ''}`, { undo: () => patchFolk(app, p.id, { off: false }) }); if (del) app.back(); };
  return (
    <Sheet title={del ? `Remove ${p.name}` : `Pause ${p.name}`} sub={del ? 'Orders, notes and pay stay in the books' : 'They are signed out at once and can come back'} foot={<Btn kind="stopf" full onClick={run}>{del ? 'Remove' : 'Pause'} {p.name.split(' ')[0]}{n ? ` and move ${n} chats` : ''}</Btn>}>
      {n ? <div className="stack"><b>Who gets the {n} open chats?</b><Options value={to} onChange={set} options={[{ id: 'pool', label: 'Whoever is free', sub: 'They go back to all sales agents' }, ...PEOPLE.filter((x) => x.role === 'Sales agent' && x.id !== p.id && x.st !== 'leave').map((x) => ({ id: x.id, label: x.name, lead: <Avatar name={x.name} size="s" /> }))]} /></div> : <p>{p.name.split(' ')[0]} has no open chats. Nothing has to be moved.</p>}
    </Sheet>
  );
}
export function Person() {
  const app = useApp(); const list = useShop(folk); const fresh = !app.p.id || app.p.id === 'new';
  const p = fresh ? null : list.find((x) => x.id === app.p.id) || list.find((x) => x.id === 'nida');
  return <Form key={fresh ? 'new' : p.id} p={p} />;
}
function Form({ p }) {
  const app = useApp(); const fresh = !p; const role0 = p ? roleOf(p) : null; const owner = role0?.id === 'owner'; const lock = owner || (app.role === 'hr' && role0?.id === 'admin');
  const base = fresh ? { name: '', phone: '', mail: '', rid: null, shift: '', pay: '', extra: [], less: [], track: true, late: 'co', office: true } : { name: p.name, phone: `03${(p.id.charCodeAt(0) * 7) % 49} ••• ${1000 + p.id.charCodeAt(1) * 71}`, mail: `${p.id}@meherlane.example`, rid: role0.id, shift: p.shift || '9:30 to 18:30', pay: p.pay || 0, extra: extraOf(p), less: p.less || [], track: p.st !== 'none', late: p.id === 'saad' ? 'never' : 'co', office: true };
  const [v, setV] = useState(base); const set = (x) => setV((o) => ({ ...o, ...x })); const [more, setMore] = useState(!fresh);
  const r = ROLE.find((x) => x.id === v.rid) || (owner ? role0 : null); const refs = useRef({}); const jump = (k) => refs.current[k]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const dirty = JSON.stringify(v) !== JSON.stringify(base); const first = v.name.trim().split(' ')[0];
  const pick = (rid) => { const x = ROLE.find((k) => k.id === rid); set({ rid, extra: [], less: [], ...(fresh ? { shift: x.shift, pay: x.pay } : {}) }); };
  const why = !first ? 'Write a name first' : !v.phone && fresh ? 'Phone number is missing' : !r ? 'Pick a role' : null;
  const save = () => {
    if (fresh) { const id = `n${Date.now() % 1e6}`; addFolk(app, { id, name: v.name.trim(), role: r.name, rid: r.id, st: 'new', shift: v.shift, pay: +v.pay, extra: v.extra, less: v.less }); app.go('people', {}, {}); app.toast(`${first} gets a message with the sign in link`, { undo: () => dropFolk(app, id) }); return; }
    const old = { name: p.name, rid: p.rid, shift: p.shift, pay: p.pay, extra: p.extra, less: p.less }; patchFolk(app, p.id, { name: v.name, rid: v.rid, shift: v.shift, pay: +v.pay, extra: v.extra, less: v.less });
    app.back(); app.toast(v.rid !== base.rid ? `Saved. ${first} has to sign in again` : 'Saved', { undo: () => patchFolk(app, p.id, old) });
  };
  const S = (k, body) => <div key={k} ref={(e) => { refs.current[k] = e; }} className="pe-sec">{body}</div>;
  const roles = ROLE.filter((x) => app.role !== 'hr' || !['admin', 'hr', 'manager'].includes(x.id) || x.id === v.rid);
  return (
    <Screen title={fresh ? 'Add a person' : p.name} sub={fresh ? 'They get a link on WhatsApp' : `${role0.id === 'content' ? p.role : role0.name}${p.off ? ', paused' : ''}`}
      under={!app.wide && !fresh && !owner ? <div className="side pe-jump">{SECT.map(([k, l]) => <button type="button" key={k} className="chip" onClick={() => jump(k)}>{l}</button>)}</div> : null}
      foot={lock ? null : <Btn kind="go" full disabled={fresh ? !!why : !dirty} onClick={save}>{fresh ? why || `Add ${first} as ${r.name.toLowerCase()}` : dirty ? `Save ${first}` : 'Nothing changed yet'}</Btn>}>
      {lock && <Note>{owner ? 'The owner always has every right. Change your name and phone in your profile.' : 'Only Hina can change an admin.'}</Note>}
      <div className={app.wide ? 'pe-form' : 'stack'}>
        {app.wide && <nav className="pe-nav">{SECT.filter(([k]) => fresh ? k !== 'acc' : true).map(([k, l]) => <button type="button" key={k} onClick={() => jump(k)}>{l}</button>)}</nav>}
        <div className="stack">
          {S('base', <Card><div className={app.wide ? 'grid2' : 'stack'}><Field label="Name" value={v.name} onChange={(name) => set({ name })} placeholder="First name and last letter" /><Field label="WhatsApp number" value={v.phone} onChange={(phone) => set({ phone })} placeholder="03" mode="tel" />{!fresh && <Field label="Email" value={v.mail} onChange={(mail) => set({ mail })} />}</div></Card>)}
          {S('role', <Card title={fresh ? 'What will they do?' : 'Role and rights'}>
            {fresh ? <div className="pe-roles">{roles.map((x) => <button type="button" key={x.id} role="radio" aria-checked={v.rid === x.id} className={v.rid === x.id ? 'on' : ''} onClick={() => pick(x.id)}><b>{x.name}</b><small>{x.say}</small></button>)}</div> : !owner && (lock ? null : <Choose label="Role" value={v.rid} onChange={pick} options={roles.map((x) => ({ id: x.id, label: x.name, sub: x.say }))} />)}
            {r && <><Sees r={r} />{!fresh && v.rid !== base.rid && <Note tone="wait">{first} is signed out once and comes back with the new role.</Note>}
              {more ? <Rights r={r} extra={v.extra} less={v.less} set={set} lock={lock} /> : <Link onClick={() => setMore(true)}>Change single rights</Link>}</>}
          </Card>)}
          {(r && !owner) && <>
            {S('hours', <Card title="Hours"><div className="stack"><div className={app.wide ? 'grid2' : 'stack'}><Choose label="Works" value={v.shift} onChange={(shift) => set({ shift })} options={SHIFT} /><Choose label="Late" value={v.late} onChange={(late) => set({ late })} options={LATE} /></div></div>
              <div className="pe-tg0"><Toggle title="Checks in and out" sub="Needed for attendance and extra time" on={v.track} set={(track) => set({ track })} /><Toggle title="Only at the office" sub="On the office WiFi or within 100 m" on={v.office} set={(office) => set({ office })} /></div></Card>)}
            {S('pay', app.role === 'hr' && role0?.id === 'hr' ? <Card title="Pay"><p className="muted">You cannot see or change your own pay here. It is on your payslip.</p></Card> : <Card title="Pay"><Field label="Basic pay a month" lead="Rs" value={v.pay ? fmt(+String(v.pay).replace(/\D/g, '')) : ''} onChange={(x) => set({ pay: +String(x).replace(/\D/g, '') || 0 })} mode="numeric" hint={['sales', 'packer'].includes(r.id) ? (r.id === 'sales' ? 'Plus 2% commission on delivered orders' : 'Plus Rs 2 for each parcel packed') : 'No commission for this role'} /></Card>)}
          </>}
          {!fresh && !owner && S('acc', <Card title="Account" pad={false}>
            <Row title="Phone and browser" sub="Signed in on 2 devices, last today at 12:36" icon still trail={<Btn size="sm" icon={LogOut} onClick={() => app.toast(`${first} is signed out everywhere`)}>Sign out</Btn>} />
            <Row title="What changed" sub="Last: 2 Dec, Hina added a right" onClick={() => app.open(<Sheet title="What changed" sub={p.name} flush>{[['2 Dec', 'Hina', role0.id === 'sales' ? 'gave the right to book parcels' : 'changed the hours to 9:30'], ['14 Oct', 'Kamran', 'changed the basic pay'], ['1 Sep', 'Hina', `added ${first} as ${role0.name.toLowerCase()}`]].map(([d, w, t]) => <Row key={d} still title={`${w} ${t}`} sub={d} wrap />)}</Sheet>)} />
            {!lock && (p.off ? <Row title="Let them back in" sub="With the same rights as before" onClick={() => { patchFolk(app, p.id, { off: false }); app.toast(`${first} can sign in again`); }} /> : <><Row title="Pause" sub="For a break, or while you decide" onClick={() => app.open(<Leave p={p} />)} /><Row title="Remove from the shop" sub="Their work stays in the books" tone="stop" onClick={() => app.open(<Leave p={p} kind="del" />)} /></>)}
          </Card>)}
        </div>
      </div>
    </Screen>
  );
}
