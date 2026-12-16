/* What shops pay us: bills on a line of days, the plans we sell, and who wants another one. */
import { useState } from 'react';
import { Archive, ArrowRight, Ban, Check, FileDown, Hash, MoreVertical, Plus, Star, Wrench } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Card, Doc, Empty, Field, IconBtn, Money, Note, Options, Row, Search, Sheet, Slider, Stepper, Tag, Toggle, fmt, useApp, useStamp } from '../../kit/index.jsx';
import { ASKED, DOLLAR, shop } from './data.js';
import { asksNow, billsNow, income, planOf, plansNow, shopsNow, together, useAdm } from './state.js';
import { AdminScreen, Sum, Two, addUp, cx } from './frame.jsx';
import { OneBillSheet, TimeSheet } from './shop-sheets.jsx';

/* ------------------------------------------------------------------- bills */
function useBills() {
  const app = useApp(); const { m, put } = useAdm(); const shops = shopsNow(m); const by = (id) => shops.find((s) => s.id === id) || shop(id);
  const pay = (b) => {
    const s = by(b.shop); const asleep = s.st === 'paused';
    put('paid', b.no, 1); if (asleep) put('st', s.id, 'live');
    app.toast(asleep ? `Paid, and ${s.name} works again` : `${s.name} has paid`, { undo: () => { put('paid', b.no, 0); if (asleep) put('st', s.id, undefined); } });
  };
  const remind = (b) => app.toast(`${by(b.shop).owner.split(' ')[0]} got a WhatsApp and an email`);
  return { m, rows: billsNow(m), by, pay, remind };
}
/** Which shop gets the extra bill? */
function ForWhom() {
  const app = useApp(); const { m } = useAdm(); const [q, setQ] = useState('');
  return <Sheet title="Extra bill for which shop?" flush><div className="p16"><Search placeholder="Name of the shop" value={q} onChange={setQ} /></div>{shopsNow(m).filter((s) => s.st !== 'wait' && s.name.toLowerCase().includes(q.toLowerCase())).map((s) => <Row key={s.id} lead={<Avatar name={s.name} />} title={s.name} sub={s.owner} onClick={() => app.open(<OneBillSheet s={s} />)} />)}</Sheet>;
}
function BillRow({ b, u }) {
  const app = useApp(); const s = u.by(b.shop); const late = b.st === 'late';
  return (
    <li className={cx('adm-due', b.st)}>
      <time><b>{b.st === 'paid' ? b.paid : b.due}</b><small>Dec</small></time>
      <div className="adm-due-c">
        <button type="button" onClick={() => app.go('admin-billing', { id: b.no }, { push: true })}><span className="grow"><b>{s.name}</b><small>{late ? (u.m.more[s.id] ? `Has time until ${u.m.more[s.id]} December` : s.st === 'paused' ? `${b.days} days late, paused` : `${b.days} days late, paused tonight`) : b.st === 'open' ? (b.due === 17 ? 'Due tomorrow' : `Due in ${b.due - 16} days`) : 'Paid'}</small></span><Money v={b.sum} cur={b.cur} size={app.wide ? 25 : 24} /></button>
        {late && <Two><Btn size="sm" onClick={() => u.pay(b)}>It is paid</Btn><Btn size="sm" onClick={() => u.remind(b)}>Remind</Btn><Btn size="sm" kind="soft" onClick={() => app.open(<TimeSheet s={s} />)}>More time</Btn></Two>}
      </div>
    </li>
  );
}
export function Billing({ id }) {
  const app = useApp(); const u = useBills();
  const one = id && u.rows.find((b) => b.no === id); if (one) return <Bill b={one} u={u} />;
  const late = u.rows.filter((b) => b.st === 'late').sort((a, b) => b.days - a.days); const open = u.rows.filter((b) => b.st === 'open').sort((a, b) => a.due - b.due); const paid = u.rows.filter((b) => b.st === 'paid').sort((a, b) => b.paid - a.paid);
  const menu = () => app.open(<ActionSheet title="Bills" items={[
    { label: 'Make all bills that are due', sub: 'Happens by itself every night at 02:00', icon: Plus, onClick: () => app.toast('Every bill up to today is made, none was missing') },
    { label: 'Give old bills the new numbers', sub: '4 bills from before July', icon: Hash, onClick: () => app.toast('4 old bills have the new kind of number', { undo: () => {} }) },
    { label: 'Save all as a table', icon: FileDown, onClick: () => app.toast(`${u.rows.length} bills saved as a table`) },
  ]} />);
  return (
    <AdminScreen title="Bills" sub="What shops pay for CodesApp" actions={<IconBtn icon={MoreVertical} label="More" onClick={menu} />} foot={<Btn kind="ink" full icon={Plus} onClick={() => app.open(<ForWhom />)}>Extra bill</Btn>}>
      <div className="w21"><div className="stack">
        <section className="card adm-days"><ol>
          {late.map((b) => <BillRow key={b.no} b={b} u={u} />)}
          <li className="adm-today"><b>Today, 16 December</b></li>
          {open.map((b) => <BillRow key={b.no} b={b} u={u} />)}
        </ol>{!late.length && <p className="adm-hint">Nobody is late.</p>}</section>
        <Card title={`Paid in December, ${paid.length}`} pad={false}>{paid.map((b) => <Row key={b.no} title={u.by(b.shop).name} sub={`${b.paid} December`} val={<Money v={b.sum} cur={b.cur} size={21} />} onClick={() => app.go('admin-billing', { id: b.no }, { push: true })} />)}</Card>
      </div>
      <aside className="adm-first"><section className="card adm-owed">
        <div><span>Late</span><Sum o={addUp(late)} size={34} /></div><div><span>Still to come</span><Sum o={addUp(open)} size={34} /></div><div><span>Paid</span><Sum o={addUp(paid)} size={34} /></div>
        <p className="t-sm muted">With dollars at Rs {DOLLAR}, December brings Rs {fmt(together(addUp(u.rows)))}.</p>
      </section></aside></div>
    </AdminScreen>
  );
}

/** The bill itself, as paper. Also the page that prints. */
function Bill({ b, u }) {
  const app = useApp(); const s = u.by(b.shop); const [stamp, hit] = useStamp(); const R = (v) => <Money v={v} cur={b.cur} size={20} />;
  const menu = () => app.open(<ActionSheet title={b.no} items={[
    { label: 'Open the shop', icon: ArrowRight, onClick: () => app.go('admin-client', { id: s.id }, { push: true }) },
    b.st !== 'paid' && { label: 'Remind them', icon: Check, onClick: () => u.remind(b) },
    b.st !== 'paid' && { label: 'Cancel this bill', sub: 'The number stays, the amount is 0', icon: Ban, tone: 'stop', onClick: () => app.toast('Only an extra bill can be cancelled, this one belongs to the plan') },
  ]} />);
  return (
    <AdminScreen up="admin-billing" title={s.name} sub={b.no} actions={<IconBtn icon={MoreVertical} label="More" onClick={menu} />}
      foot={<div className="row g8"><Btn grow icon={FileDown} onClick={() => app.toast('Bill saved as PDF')}>Save as PDF</Btn>{b.st !== 'paid' && <Btn grow kind="go" onClick={() => { hit('Paid'); u.pay(b); }}>It is paid</Btn>}</div>}>
      <div className="adm-paper">{stamp}<Doc title="Bill" lead={<b className="b6 muted">CodesApp</b>} no={b.no.replace('INV-', '')}>
        <div className="adm-bill-who"><div><span>For</span><b>{s.name}</b><small>{s.owner}, {s.city}</small></div><div><span>{b.st === 'paid' ? 'Paid' : 'Pay before'}</span><b className={b.st === 'late' ? 'c-stop' : ''}>{b.st === 'paid' ? b.paid : b.due} December</b><small>{b.st === 'late' ? `${b.days} days late` : `Made on ${b.made}`}</small></div></div>
        <dl className="adm-lines"><div><dt><b>{s.plan} plan</b><small>30 days from {b.made}</small></dt><dd>{R(b.plan)}</dd></div>
          {b.ai > 0 && <div><dt><b>AI answers</b><small>Used in the 30 days before</small></dt><dd>{R(b.ai)}</dd></div>}
          <div className="sum"><dt><b>{b.st === 'paid' ? 'Paid' : 'To pay'}</b></dt><dd><Money v={b.sum} cur={b.cur} size={36} /></dd></div></dl>
      </Doc></div>
    </AdminScreen>
  );
}

/* ------------------------------------------------------------------- plans */
const PARTS = ['WhatsApp and orders', 'Couriers', 'AI answers', 'Ads', 'Payroll', 'Growth Lab'];
const SIZE = [['contacts', 'Contacts'], ['people', 'People'], ['templates', 'Templates'], ['stores', 'Online shops'], ['numbers', 'WhatsApp numbers']];
function EditPlan({ p, shops, fresh }) {
  const app = useApp(); const { m, put, set: all } = useAdm(); const [d, setD] = useState(p); const set = (k, v) => setD((x) => ({ ...x, [k]: v })); const have = shops.length;
  const same = !fresh && JSON.stringify(d) === JSON.stringify(p);
  const save = () => {
    app.close();
    if (fresh) { const id = `x${m.extra.length}`; all((x) => ({ extra: [...x.extra, { ...d, id }] })); app.toast(`${d.name} is on the price page now`, { undo: () => all((x) => ({ extra: x.extra.filter((e) => e.id !== id) })) }); return; }
    const was = m.plans[p.id]; put('plans', p.id, { ...was, ...d }); app.toast(`${d.name} is changed`, { undo: () => put('plans', p.id, was) });
  };
  const flip = (t) => set('has', d.has.includes(t) ? d.has.filter((x) => x !== t) : [...d.has, t]);
  return (
    <Sheet title={fresh ? 'A new plan' : `Change ${p.name}`} sub={fresh ? 'It shows on the price page' : have ? `${have} ${have === 1 ? 'shop has' : 'shops have'} it` : 'No shop has it'} foot={<Btn kind="ink" full disabled={same || !d.name || !d.price} onClick={save}>{same ? 'Nothing changed yet' : !d.name ? 'Give it a name' : fresh ? `Sell ${d.name}` : have ? `Save for ${have} ${have === 1 ? 'shop' : 'shops'}` : 'Save'}</Btn>}>
      <div className="adm-f2"><Field label="Name" value={d.name} onChange={(v) => set('name', v)} /><Field label="Price a month" unit={d.cur === '$' ? 'dollars' : 'rupees'} mode="numeric" value={String(d.price || '')} onChange={(v) => set('price', +v.replace(/\D/g, '') || 0)} /></div>
      {!fresh && d.price !== p.price && have > 0 && <Note tone="wait">{have === 1 ? 'That shop pays' : `All ${have} shops pay`} the new price from their next bill. Tell them before.</Note>}
      <Slider label="Contacts" v={d.contacts} set={(v) => set('contacts', v)} min={1000} max={100000} step={1000} fmt={fmt} />
      <div className="adm-steps">{SIZE.slice(1).map(([k, t]) => <div key={k}><span>{t}</span><Stepper v={d[k]} set={(v) => set(k, v)} min={1} max={200} /></div>)}</div>
      <div className="adm-inset">{PARTS.map((t) => <Toggle key={t} title={t} on={d.has.includes(t)} set={() => flip(t)} />)}</div>
    </Sheet>
  );
}
export function Plans() {
  const app = useApp(); const { m, put } = useAdm(); const shops = shopsNow(m).filter((s) => s.st !== 'wait'); const plans = plansNow(m); const list = plans.filter((p) => !p.gone); const gone = plans.filter((p) => p.gone);
  const of = (p) => shops.filter((s) => s.planId === p.id); const first = plans.find((p) => p.first);
  const open = (p) => app.open(<EditPlan p={p} shops={of(p)} />);
  const menu = (p) => app.open(<ActionSheet title={p.name} items={[
    { label: 'Change price and size', icon: Wrench, onClick: () => setTimeout(() => open(p)) },
    !p.first && { label: 'New shops start here', sub: `Now they start with ${first.name}`, icon: Star, onClick: () => { put('plans', first.id, { ...m.plans[first.id], first: false }); put('plans', p.id, { ...m.plans[p.id], first: true }); app.toast(`New shops start with ${p.name}`); } },
    !p.first && { label: 'Stop selling it', sub: of(p).length ? `${of(p).length} shops keep it` : 'No shop has it', icon: Archive, tone: 'stop', onClick: () => { put('plans', p.id, { ...m.plans[p.id], gone: true }); app.toast(`${p.name} is not sold any more`, { undo: () => put('plans', p.id, { ...m.plans[p.id], gone: false }) }); } },
  ]} />);
  const add = () => app.open(<EditPlan fresh shops={[]} p={{ name: '', price: 0, cur: 'Rs', contacts: 5000, people: 10, templates: 20, stores: 1, numbers: 1, has: PARTS.slice(0, 3), not: [] }} />);
  const Who = ({ p }) => <span className="adm-who3">{of(p).slice(0, 5).map((s) => <Avatar key={s.id} name={s.name} size="s" />)}<b>{of(p).length} {of(p).length === 1 ? 'shop' : 'shops'}</b></span>;
  return (
    <AdminScreen title="Plans" sub="As they stand on the price page" foot={<Btn kind="ink" full icon={Plus} onClick={add}>New plan</Btn>}>
      {app.wide ? (
        <Card pad={false}><div className="scroll-x"><table className="adm-price"><thead><tr><td />{list.map((p) => <th key={p.id}><b>{p.name}</b><Money v={p.price} cur={p.cur} size={34} /><small>{p.first ? 'New shops start here' : p.cur === '$' ? 'Outside Pakistan' : 'A month'}</small></th>)}</tr></thead>
          <tbody>{SIZE.map(([k, t]) => <tr key={k}><th>{t}</th>{list.map((p) => <td key={p.id}><span className="code" style={{ fontSize: 24 }}>{fmt(p[k])}</span></td>)}</tr>)}
            {PARTS.map((t) => <tr key={t}><th>{t}</th>{list.map((p) => <td key={p.id}>{p.has.includes(t) ? <Check size={21} strokeWidth={2.8} aria-label="Yes" /> : <span className="muted">No</span>}</td>)}</tr>)}
            <tr><th>Who has it</th>{list.map((p) => <td key={p.id}><Who p={p} /></td>)}</tr></tbody>
          <tfoot><tr><td />{list.map((p) => <td key={p.id}><div className="row g4 cc"><Btn size="sm" onClick={() => open(p)}>Change</Btn><IconBtn sm icon={MoreVertical} label={`More for ${p.name}`} onClick={() => menu(p)} /></div></td>)}</tr></tfoot></table></div></Card>
      ) : list.map((p) => (
        <section key={p.id} className="card adm-pl"><header><div className="grow"><h2>{p.name}{p.first && <Tag>New shops start here</Tag>}</h2><Money v={p.price} cur={p.cur} size={38} /></div><IconBtn icon={MoreVertical} label={`More for ${p.name}`} onClick={() => menu(p)} /></header>
          <p><b>{fmt(p.contacts)}</b> contacts, <b>{p.people}</b> people, <b>{p.templates}</b> templates, <b>{p.stores}</b> online {p.stores === 1 ? 'shop' : 'shops'}</p>
          <p className="muted t-sm">{p.has.length === PARTS.length ? 'Every part is in' : `Not in: ${PARTS.filter((t) => !p.has.includes(t)).join(', ')}`}</p>
          <footer><Who p={p} /><Btn size="sm" onClick={() => open(p)}>Change</Btn></footer></section>
      ))}
      {gone.length > 0 && <Card title="Not sold any more" pad={false}>{gone.map((p) => <Row key={p.id} still title={p.name} sub={`${of(p).length} shops still have it`} trail={<Btn size="sm" onClick={() => { put('plans', p.id, { ...m.plans[p.id], gone: false }); app.toast(`${p.name} is sold again`); }}>Sell again</Btn>} />)}</Card>}
      <p className="muted t-sm adm-end">Together the plans bring <Sum o={income(shops)} size={19} /> a month.</p>
    </AdminScreen>
  );
}

/* ------------------------------------------------------------ plan changes */
const READY = ['It starts again on 1 January, you can wait until then', 'Let us talk first, I call you today', 'Your shop fits the plan you have'];
function NoSheet({ a, s }) {
  const app = useApp(); const { put } = useAdm(); const [why, setWhy] = useState(1); const [t, setT] = useState('');
  return (
    <Sheet title="Not now" sub={`What shall ${s.owner.split(' ')[0]} read?`} foot={<Btn kind="ink" full onClick={() => { app.close(); put('ask', a.id, 'no'); app.toast(`${s.owner.split(' ')[0]} got your answer`, { undo: () => put('ask', a.id, 0) }); }}>Send and keep {s.plan}</Btn>}>
      <Options value={why} onChange={setWhy} options={READY.map((label, id) => ({ id, label }))} /><Field label="Or in your own words" area value={t} onChange={(v) => { setT(v); setWhy(null); }} placeholder="Short and friendly" />
    </Sheet>
  );
}
/** Two bars, one scale: how full it is now, how full it would be. */
const Room = ({ t, v, a, b }) => (
  <div className="adm-grow"><span className="row between base"><b>{t}</b><span className="num"><span className={v / a >= 0.95 ? 'c-wait b6' : ''}>{fmt(v)} of {fmt(a)}</span><ArrowRight size={15} aria-label="becomes" /><b>{fmt(b)}</b></span></span>
    <span className="adm-grow-b"><u style={{ width: `${(a / b) * 100}%` }} /><i style={{ width: `${(v / b) * 100}%` }} /><em style={{ left: `${(a / b) * 100}%` }} /></span></div>
);
export function Requests() {
  const app = useApp(); const { m, put } = useAdm(); const asks = asksNow(m); const shops = shopsNow(m);
  const ok = (a, s, p) => { const was = s.planId; put('ask', a.id, 'yes'); put('plan', s.id, p.id); app.toast(`${s.name} is on ${p.name} now`, { undo: () => { put('ask', a.id, 0); put('plan', s.id, was); } }); };
  const done = ['saddle', 'blue'].filter((id) => m.ask[id]).map((id) => ({ id, at: 'Now', ok: m.ask[id] === 'yes', to: shops.find((s) => s.id === id)?.plan, note: m.ask[id] === 'yes' ? 'Moved right away' : 'You wrote back' }));
  return (
    <AdminScreen title="Plan changes" sub={asks.length ? `${asks.length} ${asks.length === 1 ? 'shop wants' : 'shops want'} another plan` : 'Nobody is waiting'}>
      <div className="w21"><div className="stack">
        {asks.map((a, i) => {
          const s = shops.find((x) => x.id === a.id); const p = planOf(m, a.to); const more = p.price - s.pay;
          return (
            <section key={a.id} className="card adm-ask">
              <button type="button" className="adm-ask-h" onClick={() => app.go('admin-client', { id: s.id }, { push: true })}><Avatar name={s.name} /><span className="grow"><b>{s.name}</b><small>{s.owner}, {a.at}</small></span></button>
              <blockquote>{a.note}</blockquote>
              <div className="adm-fromto"><span><small>Now</small><b className="code">{s.plan}</b></span><ArrowRight size={24} /><span><small>Wants</small><b className="code">{p.name}</b></span><span className="r"><small>More a month</small><Money v={more} size={28} /></span></div>
              <div className="adm-grows">{s.use.slice(0, 3).map((u) => <Room key={u.k} t={u.word} v={u.v} a={u.max} b={Math.max(p[u.k], u.max)} />)}</div>
              {p.has.some((t) => !planOf(m, s.planId).has.includes(t)) && <p className="t-sm muted">Also new for them: {p.has.filter((t) => !planOf(m, s.planId).has.includes(t)).join(', ')}.</p>}
              <div className="row g8"><Btn grow onClick={() => app.open(<NoSheet a={a} s={s} />)}>Not now</Btn><Btn grow kind={i ? 'ink' : 'go'} onClick={() => ok(a, s, p)}>Yes, {p.name}</Btn></div>
            </section>
          );
        })}
        {!asks.length && <Card><Empty icon={Check} title="Everybody has an answer" action={<Btn onClick={() => app.go('admin-usage', {}, { replace: true })}>Who will need one next?</Btn>}>When a shop asks for another plan, it shows here.</Empty></Card>}
      </div>
      <Card title="Answered before" pad={false}>{[...done, ...ASKED].map((a) => <Row key={a.id} wrap still title={shop(a.id).name} sub={`${a.ok ? `Yes, ${a.to}` : 'Not now'}. ${a.note}`} val={a.at} />)}</Card></div>
    </AdminScreen>
  );
}
