/* Expenses: what has to be paid, what was paid, what comes every month.
   Cost rules: the sentences by which CodesApp counts costs on its own. */
import { useEffect, useState } from 'react';
import { Camera, ChevronDown, Download, FileSpreadsheet, MoreVertical, Pencil, Plus, Repeat, Settings2, Tags, Trash2 } from 'lucide-react';
import { ActionSheet, Btn, Card, Chips, Drop, Empty, Field, IconBtn, KV, Money, Note, Pick, Ranked, Row, SaveBar, Screen, Seg, Sheet, Switch, Tag, Toggle, fmt, useApp } from '../../kit/index.jsx';
import { CASH } from '../../data/facts.js';
import { BILLS, CATS, line } from './data.js';

const cx = (...a) => a.filter(Boolean).join(' ');
const total = (a) => a.reduce((x, b) => x + b.v, 0);
const DUE = CASH.due.map((x, i) => ({ id: `d${i}`, t: x.label, to: i ? 'Landlord' : 'Internet company', cat: i ? 'Rent' : 'Bills', v: x.v, on: x.on, rep: true }));
const MONTHLY = [
  { id: 'm1', t: 'Rent', sub: 'Two halves, on the 1st and the 20th', v: 224000 }, { id: 'm2', t: 'Store room', sub: 'On the 28th', v: 96000 },
  { id: 'm3', t: 'Electricity', sub: 'On the 9th, you type the amount', v: 43800, ask: true }, { id: 'm4', t: 'Internet and phones', sub: 'On the 18th', v: 34500 }, { id: 'm5', t: 'CodesApp', sub: 'On the 9th', v: 18900 },
];
/* the day as it stands on a calendar */
const Day = ({ on, tone }) => { const [d, n, m] = on.split(' '); return <span className={cx('pf-day', tone)}><b className="code">{n}</b><span>{d}<br />{m}</span></span>; };

/* -------------------------------------------------------------- add, open */
export function AddBill({ bill, onAdd }) {
  const app = useApp();
  const [v, setV] = useState(bill ? String(bill.v) : ''); const [t, setT] = useState(bill?.t || ''); const [cat, setCat] = useState(bill?.cat || ''); const [on, setOn] = useState(bill?.on || 'Wed 16 Dec'); const [rep, setRep] = useState(!!bill?.rep); const [later, setLater] = useState(false);
  const n = +v.replace(/[^\d]/g, '');
  const miss = !n ? 'Type the amount' : !cat ? 'Pick a kind' : '';
  const days = [{ id: 'Wed 16 Dec', label: 'Today' }, { id: 'Tue 15 Dec', label: 'Yesterday' }, { id: bill && !['Wed 16 Dec', 'Tue 15 Dec'].includes(bill.on) ? bill.on : 'Mon 14 Dec', label: bill ? bill.on : 'Mon 14 Dec' }];
  return (
    <Sheet title={bill ? 'Change this bill' : 'Add a bill'} foot={<Btn kind="go" full disabled={!!miss} onClick={() => { app.close(); onAdd({ ...(bill || { id: `n${n}${cat}` }), t: t || cat, to: bill?.to || 'Added by you', cat, v: n, on, rep, paid: !later, fresh: !bill }); }}>{miss || (bill ? 'Save' : `Add Rs ${fmt(n)}`)}</Btn>}>
      <div className="stack">
        <label className="pf-amt"><span>Rs</span><input inputMode="numeric" value={n ? fmt(n) : ''} placeholder="0" aria-label="Amount in rupees" onInput={(e) => setV(e.target.value)} autoFocus={!app.still && !bill} /></label>
        <div><span className="t-sm b6 muted">What kind?</span><div className="pf-kinds">{CATS.map((x) => <button type="button" key={x} className="chip" aria-pressed={x === cat} onClick={() => setCat(x)}>{x}</button>)}</div></div>
        <Field label="What for?" value={t} onChange={setT} placeholder="Boxes, 400 pieces" />
        <div><span className="t-sm b6 muted">{later ? 'Due on' : 'Paid on'}</span><div className="pf-kinds">{days.map((x) => <button type="button" key={x.id} className="chip" aria-pressed={x.id === on} onClick={() => setOn(x.id)}>{x.label}</button>)}<button type="button" className="chip" onClick={() => app.note('A calendar')}>Other day</button></div></div>
        <Drop title="Photo of the bill" sub="You can add it later" icon={Camera} sample="Bill photo" />
        <div className="card pf-plain"><Toggle title="Not paid yet" sub="It waits on top of the list" on={later} set={setLater} /><Toggle title="Comes every month" sub="CodesApp adds it for you next time" on={rep} set={setRep} /></div>
      </div>
    </Sheet>
  );
}
function BillSheet({ b, onEdit, onDrop, onPay }) {
  const app = useApp();
  return (
    <Sheet title={b.t} sub={b.to} foot={b.paid ? <div className="row g8"><Btn grow icon={Pencil} onClick={onEdit}>Change</Btn><Btn grow icon={Trash2} onClick={onDrop}>Remove</Btn></div> : <Btn kind="go" full onClick={onPay}>I paid Rs {fmt(b.v)}</Btn>}>
      <div className="stack">
        <Money v={b.v} size={54} />
        <KV rows={[['Kind', b.cat], [b.paid ? 'Paid on' : 'Due on', b.on], ['Every month', b.rep ? 'Yes' : 'No'], ['Added by', b.rep ? 'CodesApp' : 'Farah']]} />
        {b.photo ? <button type="button" className="pf-rc" aria-label="Open the photo of the bill" onClick={() => app.note('The photo, full screen')}><b>{b.to}</b><i /><i /><i /><span><em>Total</em><strong className="code">Rs {fmt(b.v)}</strong></span><small>{b.on} 2026</small></button>
          : <Drop title="Add a photo of the bill" sub="Camera or file" icon={Camera} sample="Bill photo" onPick={(f) => f && app.toast('Photo added')} />}
      </div>
    </Sheet>
  );
}
function Kinds() {
  const app = useApp();
  const [list, set] = useState(CATS.map((x) => ({ x, on: true }))); const [t, setT] = useState('');
  return (
    <Sheet title="Kinds of bills" sub="Hidden kinds keep their old bills" foot={<Btn kind="ink" full onClick={() => app.close()}>Done</Btn>}>
      <div className="stack"><div className="card pf-plain">{list.map((k) => <Toggle key={k.x} title={k.x} sub={`${BILLS.filter((b) => b.cat === k.x).length || 'No'} bills this month`} on={k.on} set={(on) => set(list.map((y) => (y === k ? { ...y, on } : y)))} />)}</div>
        <div className="row g8"><div className="grow"><Field label="New kind" value={t} onChange={setT} placeholder="Repairs" /></div><Btn disabled={!t} onClick={() => { set([...list, { x: t, on: true }]); setT(''); }} icon={Plus}>Add</Btn></div></div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ page */
export function Expenses({ add }) {
  const app = useApp();
  const [list, setList] = useState(BILLS); const [due, setDue] = useState(DUE); const [rep, setRep] = useState(MONTHLY.map((x) => ({ ...x, on: true })));
  const [view, setView] = useState('month'); const [kind, setKind] = useState('all'); const [m, setM] = useState('dec');
  const put = (b) => { if (b.paid) setList((l) => [b, ...l.filter((x) => x.id !== b.id)]); else setDue((l) => [...l, b]); app.toast(b.fresh ? `Added: ${b.t}, Rs ${fmt(b.v)}` : 'Saved', b.fresh ? { undo: () => { setList((l) => l.filter((x) => x.id !== b.id)); setDue((l) => l.filter((x) => x.id !== b.id)); } } : undefined); };
  const openAdd = (bill) => app.open(<AddBill bill={bill} onAdd={put} />);
  useEffect(() => { if (add) openAdd(); }, [add]);
  const pay = (b) => { const before = [list, due]; setDue(due.filter((x) => x.id !== b.id)); setList([{ ...b, paid: true, on: 'Wed 16 Dec' }, ...list]); app.close(); app.toast(`${b.t} is paid`, { undo: () => { setList(before[0]); setDue(before[1]); } }); };
  const drop = (b) => { const before = list; setList(list.filter((x) => x.id !== b.id)); app.close(); app.toast(`${b.t} removed`, { undo: () => setList(before) }); };
  const open = (b) => app.open(<BillSheet b={b} onPay={() => pay(b)} onDrop={() => drop(b)} onEdit={() => { app.close(); openAdd(b); }} />);
  const n = (b) => +b.on.split(' ')[1];
  const shown = (m === 'dec' ? list : []).filter((b) => kind === 'all' || b.cat === kind).sort((a, b) => n(b) - n(a));
  const used = CATS.map((c) => ({ label: c, v: total(list.filter((b) => b.cat === c)) })).filter((x) => x.v).sort((a, b) => b.v - a.v);
  const more = <IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title="Expenses" items={[{ label: 'Kinds of bills', icon: Tags, onClick: () => app.open(<Kinds />) }, { label: 'Costs that count by themselves', icon: Settings2, to: 'cost-rules' }, { label: 'Bring in a list from Excel', icon: FileSpreadsheet, onClick: () => app.note('Choose a file') }, { label: 'Save as Excel', icon: Download, onClick: () => app.note('Excel file') }]} />)} />;
  const auto = ['cogs', 'ads', 'pay', 'courier', 'adtax', 'pack', 'fees'];
  return (
    <Screen head="money" actions={more} foot={<Btn kind="go" full icon={Plus} onClick={() => openAdd()}>Add a bill</Btn>}>
      <div className="side pf-bar"><div className="pf-seg wide"><Seg value={view} onChange={setView} items={[{ id: 'month', label: 'Bills' }, { id: 'rep', label: 'Every month' }]} /></div>
        {view === 'month' && <><Pick label="Month" value={m} options={[{ id: 'dec', label: 'December', sub: 'Until today' }, { id: 'nov', label: 'November', sub: 'Closed, Rs 412,000' }]} onChange={setM} /><Pick label="Kind" value={kind} options={[{ id: 'all', label: 'All kinds' }, ...CATS.map((x) => ({ id: x, label: x }))]} onChange={setKind} /></>}</div>
      {view === 'rep' ? <EveryMonth rep={rep} set={setRep} /> : (
        <div className="w21">
          <div className="stack">
            {!!due.length && m === 'dec' && kind === 'all' && <section className="card">
              <div className="card-h pf-sum"><h2 className="h grow">To pay</h2><Money v={total(due)} size={24} /></div>
              {due.map((b) => <div key={b.id} className="pf-due"><button type="button" onClick={() => open(b)}><Day on={b.on} tone="wait" /><span className="grow"><b className="cut">{b.t}</b><Money v={b.v} size={21} /></span></button><Btn size="sm" onClick={() => pay(b)}>Paid</Btn></div>)}
            </section>}
            <section className="card">
              <div className="card-h pf-sum"><h2 className="h grow">Paid in {m === 'dec' ? 'December' : 'November'}</h2><Money v={m === 'dec' ? total(shown) : 412000} size={24} /></div>
              {shown.length ? shown.map((b, i) => <button type="button" key={b.id} className="pf-b" onClick={() => open(b)}>{i && shown[i - 1].on === b.on ? <span className="pf-day" /> : <Day on={b.on} />}<span className="grow"><b className="cut">{b.t}</b><small className="cut">{b.to}</small></span>{b.rep && <Repeat size={17} className="muted" aria-label="Every month" />}{b.photo && <Camera size={17} className="muted" aria-label="With a photo" />}<Money v={b.v} size={21} /></button>)
                : <Empty icon={Tags} title={m === 'dec' ? `No ${kind.toLowerCase()} bill in December` : 'November is closed'} action={<Btn onClick={() => (m === 'dec' ? setKind('all') : app.go('pnl-line', { id: 'rent' }, { push: true }))}>{m === 'dec' ? 'Show all kinds' : 'See it in the profit'}</Btn>}>{m === 'dec' ? 'Add one and it shows up here.' : 'Rs 412,000 in 11 bills, all in the November profit.'}</Empty>}
            </section>
          </div>
          <div className="stack">
            <Card title="Where it went"><Ranked rows={used} fmt={(v) => fmt(v)} tone="var(--ink)" onPick={(r) => { setM('dec'); setKind(r.label); }} /></Card>
            <Card title="You never type these" sub="CodesApp counts them for you. November:" pad={false}>
              {auto.map((id) => { const l = line(id); return <Row key={id} title={l.label} trail={<Money v={l.v} size={20} />} to="pnl-line" p={{ id }} chev />; })}</Card>
          </div>
        </div>)}
    </Screen>
  );
}
function EveryMonth({ rep, set }) {
  const app = useApp();
  const on = rep.filter((x) => x.on);
  return (
    <div className="w21"><div className="stack">
      <section className="card hero-c"><span className="b6 muted">Comes back every month</span><div className="hero" style={{ marginTop: 6 }}><small>Rs</small>{fmt(total(on))}</div><p className="mt8" style={{ fontSize: 16 }}>That is Rs {fmt(total(on) / 30)} a day before you sell anything.</p></section>
      <section className="card">{rep.map((x) => <div key={x.id} className={cx('pf-rep', !x.on && 'off')}><button type="button" className="grow" onClick={() => app.open(<AddBill bill={{ ...x, cat: x.t === 'Rent' || x.t === 'Store room' ? 'Rent' : 'Bills', on: 'Wed 16 Dec', rep: true }} onAdd={(b) => { set(rep.map((y) => (y.id === x.id ? { ...y, t: b.t, v: b.v } : y))); app.toast('Saved. Counts from January'); }} />)}><b className="cut">{x.t}</b><small>{x.on ? x.sub : 'Stopped'}</small></button><Money v={x.v} size={21} /><Switch on={x.on} label={`${x.t} every month`} set={(v) => { set(rep.map((y) => (y.id === x.id ? { ...y, on: v } : y))); app.toast(v ? `${x.t} comes every month again` : `${x.t} stops after this month`); }} /></div>)}</section>
    </div>
    <div className="stack"><Note>CodesApp puts each bill on the list on its day. You only tap Paid.</Note></div></div>
  );
}

/* ------------------------------------------------------------ cost rules */
const N = 2986; const SPEND = { fb: 1148000, tt: 322000, gg: 168000 };
const BASE = { per: true, pack: 49.5, tax: true, fb: 16, tt: 16, gg: 16 };
const packOf = (r) => (r.per ? r.pack * N : 163500);
const taxOf = (r) => (r.tax ? Object.keys(SPEND).reduce((a, k) => a + (SPEND[k] * r[k]) / 100, 0) : 0);
function Value({ title, sub, v, set, step, unit, pre, quick, min = 0, max = 999 }) {
  const app = useApp(); const [x, setX] = useState(v);
  const move = (d) => setX((y) => Math.min(max, Math.max(min, Math.round((y + d) * 100) / 100)));
  return (
    <Sheet title={title} sub={sub} foot={<Btn kind="ink" full onClick={() => { set(x); app.close(); }}>Use {pre}{Number.isInteger(x) ? x : x.toFixed(2)}{unit}</Btn>}>
      <div className="pf-vs"><Btn onClick={() => move(-step)}>−</Btn><span className="code">{pre && <small>{pre}</small>}{Number.isInteger(x) ? x : x.toFixed(2)}{unit}</span><Btn onClick={() => move(step)}>+</Btn></div>
      <div className="row g8 wrap mt16" style={{ justifyContent: 'center' }}>{quick.map((q) => <button type="button" key={q.v} className="chip" aria-pressed={q.v === x} onClick={() => setX(q.v)}>{q.label}</button>)}</div>
    </Sheet>
  );
}
export function CostRules() {
  const app = useApp();
  const [r, set] = useState(BASE); const [saved, setSaved] = useState(BASE);
  const dirty = JSON.stringify(r) !== JSON.stringify(saved);
  const diff = packOf(saved) - packOf(r) + taxOf(saved) - taxOf(r);
  const V = ({ k, title, ...x }) => <button type="button" className="pf-val" data-small onClick={() => app.open(<Value title={title} v={r[k]} set={(v) => set({ ...r, [k]: v })} {...x} />)}>{x.pre}{Number.isInteger(r[k]) ? r[k] : r[k].toFixed(2)}{x.unit}<ChevronDown size={16} /></button>;
  const pct = (k, name) => <V k={k} title={`Tax on ${name}`} sub="What your bank adds on top of the ad bill" step={1} unit="%" max={40} quick={[{ v: 0, label: 'No tax' }, { v: 10, label: '10%' }, { v: 16, label: '16%' }]} />;
  return (
    <Screen title="Costs that count by themselves" sub="Read it like a sentence, tap a number to change it"
      foot={dirty ? <div className="stack g8"><div className="row between"><span className="b6">{Math.round(diff) ? <>November would show <b className={diff > 0 ? 'c-go' : 'c-stop'}>Rs {fmt(Math.abs(diff))} {diff > 0 ? 'more' : 'less'}</b> profit</> : 'The profit stays the same'}</span></div><SaveBar dirty onSave={() => { setSaved(r); app.toast('Saved. Counts from December on', { undo: () => { setSaved(saved); set(saved); } }); }} onDrop={() => set(saved)} /></div> : null}>
      <div className="pf-rules">
        <section className={cx('card pf-rule', !r.per && 'off')}>
          <header><h2 className="h grow">Packing</h2><Switch on={r.per} label="Count packing per parcel" set={(v) => set({ ...r, per: v })} /></header>
          {r.per ? <p>Every parcel that leaves costs me <V k="pack" title="Packing for one parcel" sub="Box, tape, label, card" pre="Rs " unit="" step={0.5} max={500} quick={[{ v: 45, label: 'Rs 45' }, { v: 49.5, label: 'Rs 49.50' }, { v: 55, label: 'Rs 55' }]} /> of packing.</p> : <p>Packing counts by the bills you add, in the month of the bill.</p>}
          <small>November: {fmt(N)} parcels, Rs {fmt(Math.round(packOf(r) / 1000) * 1000)}. Until August it was Rs 45.</small>
        </section>
        <section className={cx('card pf-rule', !r.tax && 'off')}>
          <header><h2 className="h grow">Tax on ads</h2><Switch on={r.tax} label="Count tax on ads" set={(v) => set({ ...r, tax: v })} /></header>
          {r.tax ? <p>On top of the ad bill the bank takes {pct('fb', 'Facebook and Instagram')} from Facebook and Instagram, {pct('tt', 'TikTok')} from TikTok and {pct('gg', 'Google')} from Google.</p> : <p>Tax on ads is not counted. Your profit looks higher than it is.</p>}
          <small>November: Rs {fmt(Math.round(taxOf(r) / 1000) * 1000)} on Rs 1,638,000 of ads.</small>
        </section>
        <section className="card pf-rule">
          <header><h2 className="h grow">Products</h2><Tag>Always</Tag></header>
          <p>The oldest pieces leave first, each at <b>the price you paid</b> for that delivery.</p>
          <small>3 products have no cost yet and count as free. <button type="button" className="inl" onClick={() => app.go('stock', {}, { push: true })}>Add their cost</button></small>
        </section>
        <section className="card pf-rule">
          <header><h2 className="h grow">Pay, rent and bills</h2><Tag>Always</Tag></header>
          <p>They count in <b>the month on the bill</b>. Cash shows them on the day you pay.</p>
          <small>When you look at one shop, they are shared by net sales: Meher Lane 81, Meher Kids 19 of 100.</small>
        </section>
      </div>
    </Screen>
  );
}
