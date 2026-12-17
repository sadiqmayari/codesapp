/* Profit and loss. The month is told as a hundred rupees, drawn like the
   barcode on a parcel: one bar is one rupee, the green ones stay with you. */
import { useRef, useState } from 'react';
import { ArrowRight, Banknote, CalendarDays, ChevronDown, ChevronRight, ChevronUp, CreditCard, Download, FileText, Megaphone, MoreVertical, Receipt, Settings2, Store, Warehouse } from 'lucide-react';
import { ActionSheet, Btn, Card, Columns, Courier, Delta, IconBtn, Link, Money, Note, PickSheet, Ranked, Row, Screen, Seg, Sheet, Tag, fmt, short, useApp, useShop } from '../../kit/index.jsx';
import { SHOPS } from '../../data/shop.js';
import { CASH, MONTHS } from '../../data/facts.js';
import { HUNDRED, LINES, UNSENT, line } from './data.js';

const cx = (...a) => a.filter(Boolean).join(' ');
const MON = [{ id: 'nov', label: 'November 2026', sub: 'All parcels have left, pay is a draft' }, { id: 'oct', label: 'October 2026', sub: 'Closed' }];
const val = (l, m) => (m === 'oct' ? l.was : l.total ?? l.v);
const round = (x) => Math.round(x / 1000) * 1000;
/* October's parts follow the same shape as November's and add up to October. */
const parts = (l, m) => {
  if (m !== 'oct') return l.parts;
  const t = Math.abs(l.was); const k = t / Math.abs(l.total ?? l.v); let left = t;
  return l.parts.map(([a, v, s, c], i) => { const x = i === l.parts.length - 1 ? left : round(v * k); left -= x; return [a, x, undefined, c]; });
};

export function Hundred({ list = HUNDRED }) {
  const [on, set] = useState(null);
  const ref = useRef(null);
  const at = (e) => { const g = [...ref.current.children]; const i = g.findIndex((x) => e.clientX < x.getBoundingClientRect().right + 3); set(i < 0 ? g.length - 1 : i); };
  const cur = list[on ?? list.length - 1];
  return (
    <figure className="pf-h">
      <div className="ch-read"><span><b>{cur.n}</b> of 100 rupees {cur.label}</span></div>
      <div className="pf-hb" ref={ref} tabIndex={0} role="img" aria-label={list.map((x) => `${x.n} of 100 rupees ${x.label}`).join(', ')}
        onPointerDown={at} onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.buttons) at(e); }} onPointerLeave={() => set(null)}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') set((x) => Math.min(list.length - 1, (x ?? -1) + 1)); if (e.key === 'ArrowLeft') set((x) => Math.max(0, (x ?? list.length) - 1)); }}>
        {list.map((p, i) => <span key={p.id} className={cx(p.kept && 'k', on != null && i !== on && 'dim')} style={{ flex: p.n }}><span>{Array.from({ length: p.n }, (_, j) => <i key={j} />)}</span><em>{p.n}</em></span>)}
      </div>
      <div className="pf-hl" aria-hidden="true">{list.map((p, i) => <button type="button" tabIndex={-1} key={p.id} className={cx(p.kept && 'k', i === on && 'on')} onClick={() => set(i === on ? null : i)}><b>{p.n}</b>{p.name}</button>)}</div>
    </figure>
  );
}

/* ------------------------------------------------------------- statement */
function bars(list, m) {
  let run = 0; const top = Math.max(...list.map((l) => Math.abs(val(l, m))));
  return list.map((l) => {
    const v = val(l, m); let a; let b;
    if (l.total != null) { a = 0; b = v; run = v; } else { a = v < 0 ? run + v : run; b = v < 0 ? run : run + v; run += v; }
    return { l: (a / top) * 100, w: Math.max(0.8, ((b - a) / top) * 100) };
  });
}
function Statement({ m, unit, onPick, plus, on }) {
  const app = useApp();
  const pos = bars(LINES, m);
  const net = val(line('net'), m);
  const show = (v) => (unit === '100' ? ((Math.abs(v) / net) * 100).toFixed(1) : fmt(v));
  const extra = plus ? UNSENT.net - UNSENT.cost : 0;
  if (app.wide) {
    return (
      <table className="tbl pf-t">
        <thead><tr><th>Line</th><th aria-hidden="true" /><th className="r">{m === 'oct' ? 'October' : 'November'}</th><th className="r">Of 100</th>{m !== 'oct' && <><th className="r">October</th><th className="r">Change</th></>}</tr></thead>
        <tbody>{LINES.map((l, i) => { const v = val(l, m); const tot = l.total != null; const d = Math.round(((Math.abs(v) - Math.abs(l.was)) / Math.abs(l.was)) * 100); return (
          <tr key={l.id} className={cx(l.parts && 'tap', tot && 'tot', l.id === 'profit' && 'end')} aria-current={on === l.id ? 'true' : undefined} onClick={l.parts ? () => onPick(l.id) : undefined}>
            <td>{l.label} {l.draft && m !== 'oct' && <Tag tone="wait">Draft</Tag>}</td>
            <td className="pf-w"><span className="ch-rb"><i style={{ marginLeft: `${pos[i].l}%`, width: `${pos[i].w}%`, background: tone(l) }} /></span></td>
            <td className="r"><span className="code" style={{ fontSize: tot ? 25 : 21 }}>{!tot && '− '}{fmt(v)}</span></td><td className="r num muted">{((Math.abs(v) / net) * 100).toFixed(1)}</td>
            {m !== 'oct' && <><td className="r num muted">{fmt(l.was)}</td><td className="r"><Delta v={d} good={tot ? 'up' : 'down'} /></td></>}
          </tr>); })}
        {!!plus && <tr className="pf-x"><td colSpan={2}>Not sent yet: {UNSENT.orders} orders <span className="muted">(a guess, they can still be cancelled)</span></td><td className="r"><span className="code" style={{ fontSize: 21 }}>+ {fmt(extra)}</span></td><td />{m !== 'oct' && <><td /><td /></>}</tr>}</tbody>
      </table>
    );
  }
  return (
    <div className="ch-walk pf-st">
      {LINES.map((l, i) => { const tot = l.total != null; const T = l.parts ? 'button' : 'div'; return (
        <T type={l.parts ? 'button' : undefined} key={l.id} className={cx(tot && 'tot', l.id === 'profit' && 'end')} onClick={l.parts ? () => onPick(l.id) : undefined}>
          <span className="row between g8"><span className="cut">{l.label}</span>{l.draft && m !== 'oct' && <Tag tone="wait">Draft</Tag>}<span className="code end" style={{ fontSize: tot ? 25 : 21 }}>{!tot && '− '}{show(val(l, m))}</span>{l.parts ? <ChevronRight size={18} className="chev" /> : <span style={{ width: 18 }} />}</span>
          <span className="ch-rb"><i style={{ marginLeft: `${pos[i].l}%`, width: `${pos[i].w}%`, background: tone(l) }} /></span>
        </T>); })}
      {!!plus && <div className="pf-x"><span className="row between g8"><span>Not sent yet, {UNSENT.orders} orders<small>A guess: they can still be cancelled</small></span><span className="code end" style={{ fontSize: 21 }}>+ {unit === '100' ? ((extra / net) * 100).toFixed(1) : fmt(extra)}</span><span style={{ width: 18 }} /></span></div>}
    </div>
  );
}
const tone = (l) => (l.id === 'profit' ? 'var(--go)' : l.total != null ? 'var(--ink)' : 'var(--perf)');

/* -------------------------------------------------------------- one line */
export function LineBody({ id, m = 'nov' }) {
  const app = useApp();
  const l = line(id); const v = val(l, m); const net = val(line('net'), m); const d = Math.round(((Math.abs(v) - Math.abs(l.was)) / Math.abs(l.was)) * 100);
  const list = parts(l, m); const sum = Math.abs(v);
  return (
    <>
      <div className="pf-lt"><Money v={sum} size={58} />
        <div className="row g16 wrap mt8"><span><b>{((sum / net) * 100).toFixed(1)}</b> <span className="muted">of every 100 rupees</span></span>{m !== 'oct' && <Delta v={d} good={l.total != null ? 'up' : 'down'} vs="vs October" />}</div>
        {m !== 'oct' && <p className="t-lg b6 mt12" style={{ maxWidth: 560 }}>{l.say}</p>}</div>
      {l.warn && m !== 'oct' && <Note tone="wait" action={<Btn size="sm" to={l.warn[2]}>{l.warn[1]}</Btn>}>{l.warn[0]}</Note>}
      <Card title="What is inside"><Ranked rows={list.map(([label, x, sub, k]) => ({ label, v: x, sub: sub || `${Math.round((x / sum) * 100)}% of it`, lead: k ? <Courier k={k} /> : null }))} fmt={(x) => fmt(x)} tone="var(--ink)" /></Card>
      <p className="muted" style={{ padding: '0 4px' }}>{l.how}</p>
      {l.go && <Btn full={!app.wide} icon={ArrowRight} to={l.go[1]} p={l.go[2]}>{l.go[0]}</Btn>}
    </>
  );
}
export function PnlLine({ id = 'courier', m = 'nov' }) {
  const app = useApp();
  const list = LINES.filter((x) => x.parts); const i = Math.max(0, list.findIndex((x) => x.id === id)); const l = list[i];
  const step = (n) => app.go('pnl-line', { id: list[(i + n + list.length) % list.length].id, m }, { replace: true });
  return (
    <Screen title={l.label} sub={m === 'oct' ? 'October 2026' : 'November 2026'} actions={<><IconBtn icon={ChevronUp} label="Line before" onClick={() => step(-1)} /><IconBtn icon={ChevronDown} label="Next line" onClick={() => step(1)} /></>}>
      <div className="stack" style={app.wide ? { maxWidth: 720 } : null}><LineBody id={l.id} m={m} /></div>
    </Screen>
  );
}

/* ------------------------------------------------------------------ page */
function Bar({ view, m, setM, shop, setShop, plus, setPlus }) {
  const app = useApp();
  const pick = (title, options, value, set) => app.open(<PickSheet title={title} options={options} value={value} onPick={(v) => { set(v); app.close(); }} />);
  return (
    <div className="side pf-bar">
      <div className="pf-seg"><Seg value={view} onChange={(v) => app.go(v === 'cash' ? 'pnl-cash' : 'pnl', {}, { replace: true })} items={[{ id: 'profit', label: 'Profit' }, { id: 'cash', label: 'Cash' }]} /></div>
      {view === 'cash' ? <span className="chip"><CalendarDays size={18} />1 to 16 December</span> : <>
        <button type="button" className="chip" aria-haspopup="dialog" onClick={() => pick('Which month?', MON, m, setM)}><CalendarDays size={18} />{MON.find((x) => x.id === m).label}<ChevronDown size={17} /></button>
        <button type="button" className="chip" aria-haspopup="dialog" onClick={() => pick('Which orders?', [{ id: 0, label: 'Only what left the house', sub: 'The real result' }, { id: 1, label: 'And what is not sent yet', sub: `${UNSENT.orders} more orders, a guess` }], plus, setPlus)}>{plus ? 'With unsent orders' : 'Only sent orders'}<ChevronDown size={17} /></button></>}
      <button type="button" className="chip" aria-haspopup="dialog" onClick={() => pick('Which shop?', SHOPS, shop, (v) => { setShop(v); if (v !== 'all') app.toast('Pay, rent and bills are shared by net sales'); })}><Store size={18} />{SHOPS.find((x) => x.id === shop).label}<ChevronDown size={17} /></button>
    </div>
  );
}
export function Pnl({ view = 'profit' }) {
  const app = useApp();
  const [m, setM] = useState('nov'); const [shop, setShop] = useState('all'); const [plus, setPlus] = useState(0); const [unit, setUnit] = useState('rs'); const [on, setOn] = useState(null);
  const more = <IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title="Profit and loss" items={[{ label: 'Costs that count by themselves', sub: 'Packing, tax on ads', icon: Settings2, to: 'cost-rules' }, { label: 'Add a bill', icon: Receipt, to: 'expenses', p: { add: true } }, { label: 'Save as Excel', icon: Download, onClick: () => app.note('Excel file') }, { label: 'Send to my accountant', icon: FileText, onClick: () => app.note('Email') }]} />)} />;
  const open = (id) => { if (app.wide) setOn(id === on ? null : id); else app.go('pnl-line', { id, m }, { push: true }); };
  const bar = <Bar {...{ view, m, setM, shop, setShop, plus, setPlus }} />;
  if (view === 'cash') return <Screen head="money" actions={more}>{bar}<Cash /></Screen>;
  const p = val(line('profit'), m); const oct = m === 'oct'; const of100 = Math.round((p / val(line('net'), m)) * 100);
  const aside = app.wide && on ? <div className="pane ctx pf-ctx"><header className="hd"><h1 style={{ fontSize: 20 }}>{line(on).label}</h1><button type="button" className="lk" onClick={() => setOn(null)}>Close</button></header><div className="pane-b stack" style={{ padding: '0 18px 24px' }}><LineBody id={on} m={m} /></div></div> : null;
  return (
    <Screen head="money" actions={more} aside={aside}>
      {bar}
      <div className={on ? 'stack' : 'w21'}>
        <div className="stack">
          <section className="card hero-c">
            <div className="row between"><span className="b6 muted">You kept in {oct ? 'October' : 'November'}</span><Delta v={oct ? 16 : 14} vs={oct ? 'vs September' : 'vs October'} /></div>
            <div className="hero"><small>Rs</small>{fmt(p)}</div>
            <p style={{ margin: '10px 0 14px', fontSize: 17 }}><b>{of100} of every 100 rupees you sell stay with you.</b> {oct ? 'In September it was 18.' : 'In October it was 20.'}</p>
            {!oct && <Hundred />}
          </section>
          <section className="card">
            <div className="card-h"><h2 className="h grow">Where the rest went</h2><div className="pf-seg only-phone" style={{ marginRight: 8 }}><Seg value={unit} onChange={setUnit} items={[{ id: 'rs', label: 'Rupees' }, { id: '100', label: 'Of 100' }]} /></div></div>
            <div className={app.wide ? '' : 'card-b'}><Statement {...{ m, unit, plus, on }} onPick={open} /></div>
          </section>
        </div>
        {!on && <div className="stack">
          {!oct && <Card title="Before you close November" pad={false}>
            <Row title="Approve the pay" sub="Rs 905,000 is still a draft" to="payroll" lead={<span className="todo-n wait">1</span>} />
            <Row title="Give 3 products a cost" sub="They count as free now" to="stock" lead={<span className="todo-n wait">3</span>} />
            <Row title="Ask for Rs 38,150" sub="Couriers paid 7 parcels short" to="short-paid" lead={<span className="todo-n stop">7</span>} />
          </Card>}
          <Card title="Six months" sub="What you kept"><Columns data={MONTHS.map(([l, , v]) => ({ l, v }))} hi={oct ? 4 : 5} h={app.wide ? 150 : 116} ticks={1} />
            <p className="mt12" style={{ fontSize: 15 }}>You keep a little more every month because returns cost less: 14 of 100 parcels came back, it was 19 in June.</p></Card>
        </div>}
      </div>
    </Screen>
  );
}

/* ------------------------------------------------------------------ cash */
const sum = (a) => a.reduce((x, y) => x + y.v, 0);
const IN = ['var(--go)', 'color-mix(in srgb,var(--go) 55%,var(--paper))'];
const OUT = ['var(--ink)', 'color-mix(in srgb,var(--ink) 68%,var(--paper))', 'color-mix(in srgb,var(--ink) 44%,var(--paper))', 'color-mix(in srgb,var(--ink) 26%,var(--paper))'];
function Cash() {
  const s = useShop();
  const a = sum(CASH.in); const b = sum(CASH.out);
  const Flow = ({ list, c, t, total }) => <div className="pf-fl"><div className="row between base"><b>{t}</b><Money v={total} size={27} /></div><div className="pf-fb" style={{ width: `${(total / a) * 100}%` }}>{list.map((x, i) => <i key={x.id} style={{ flex: x.v, background: c[i] }} />)}</div></div>;
  const dot = (c) => <span className="pf-d" style={{ background: c }} />;
  return (
    <div className="w21">
      <div className="stack">
        <section className="card hero-c">
          <span className="b6 muted">More in the bank than on 1 December</span>
          <div className="hero" style={{ marginTop: 6 }}><small>Rs</small>{fmt(a - b)}</div>
          <div className="stack mt16"><Flow list={CASH.in} c={IN} t="Came in" total={a} /><Flow list={CASH.out} c={OUT} t="Went out" total={b} /></div>
        </section>
        <div className="w2">
          <Card title="Came in" pad={false}>{CASH.in.map((x, i) => <Row key={x.id} lead={dot(IN[i])} title={x.label} sub={x.id === 'couriers' ? '9 statements' : '11 payouts'} trail={<Money v={x.v} size={22} />} to={x.id === 'couriers' ? 'statements' : 'card-payouts'} chev />)}</Card>
          <Card title="Went out" pad={false}>{CASH.out.map((x, i) => <Row key={x.id} lead={dot(OUT[i])} title={x.label} trail={<Money v={x.v} size={22} />} to={{ suppliers: 'pos', ads: 'ads', adtax: 'cost-rules', bills: 'expenses' }[x.id]} chev />)}</Card>
        </div>
      </div>
      <div className="stack">
        <Card title="Next days" pad={false}>
          {s.statement !== 'applied' && <Row lead={<Courier k="tcs" />} title="TCS statement" sub="Paid after you check it" trail={<Money v={1004200} size={21} sign tone="go" />} to="statement" p={{ id: 'tcs' }} />}
          {CASH.due.map((x) => <Row key={x.label} lead={<span className="av"><Receipt size={20} /></span>} title={x.label} sub={x.on} trail={<Money v={-x.v} size={21} />} to="expenses" />)}
        </Card>
        <Card title="Why is this not the profit?">
          <p>Profit counts a parcel on the day it leaves. The cash comes when the courier pays, about <b>9 days later</b>.</p>
          <p className="mt8">Right now couriers hold <b>Rs 4.12m</b> of your money. And you paid Rs 1.98m for goods that are still on the shelf.</p>
          <div className="mt12"><Btn size="sm" to="courier-cash">Cash with couriers</Btn></div>
        </Card>
      </div>
    </div>
  );
}
