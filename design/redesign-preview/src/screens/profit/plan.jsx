/* Your CodesApp plan: what you pay, how much of it is used, and the bills. */
import { useState } from 'react';
import { Check, Download, Lock, Printer } from 'lucide-react';
import { Btn, Card, DataList, Doc, KV, Link, Logo, Meter, Money, Note, Options, Screen, Sheet, Tag, fmt, useApp } from '../../kit/index.jsx';
import { CONTACTS, PLAN } from '../../data/facts.js';
import { INVOICES, PLANS } from './data.js';

const HAS = [
  ['Chats and orders', ['WhatsApp', 'Facebook and Instagram', 'Comments', 'Calls in CodesApp', 'Tickets']],
  ['Parcels and stock', ['Couriers', 'Pack station', 'Stock', 'Abandoned carts']],
  ['Money and marketing', ['Profit and loss', 'Ads', 'Broadcasts', 'Content and PR', 'Publish posts']],
  ['Team', ['Attendance', 'Payroll', 'Commissions', 'Performance']],
];
export function Plan() {
  const app = useApp();
  const [want, setWant] = useState(null);
  const left = (PLAN.contacts[1] - PLAN.contacts[0]) / CONTACTS.newMonth;
  const use = [
    { t: 'Contacts', v: PLAN.contacts, say: `640 new ones a month. Full in about ${Math.round(left)} months.`, tone: 'wait' },
    { t: 'People', v: PLAN.people, say: 'Room for 4 more.' },
    { t: 'Message templates', v: PLAN.templates, say: 'Room for 10 more.' },
    { t: 'AI answers', v: [PLAN.ai.rs, PLAN.ai.cap], rs: true, say: `${fmt(PLAN.ai.answers)} answers in December. It stops at your limit of Rs ${fmt(PLAN.ai.cap)}.` },
  ];
  const ask = () => app.open(<ChangePlan onAsk={(p) => { setWant(p); app.close(); app.toast(`Asked for ${p.name}. You get an answer by email`, { undo: () => setWant(null) }); }} />);
  return (
    <Screen head="money">
      <div className="w21">
        <div className="stack">
          <section className="card ink pf-plan">
            <div className="row between"><span className="b6">Your plan</span><Tag>Next bill {PLAN.next}</Tag></div>
            <h2 className="code">{PLAN.name}</h2>
            <div className="row between base wrap g8"><span><Money v={PLAN.price} size={30} /> a month, and the AI you use</span></div>
            {want ? <div className="pf-want"><span className="grow">You asked for <b>{want.name}</b>, Rs {fmt(want.price)} a month. Nothing changes until we answer.</span><button type="button" className="lk" onClick={() => { setWant(null); app.toast('Taken back'); }}>Take back</button></div> : <div className="mt12"><Btn onClick={ask}>See other plans</Btn></div>}
          </section>
          <Card title="How full it is"><div className="pf-use">{use.map((x) => <div key={x.t}><div className="row between base"><b>{x.t}</b><span className="num">{x.rs && 'Rs '}<b>{fmt(x.v[0])}</b> <span className="muted">of {fmt(x.v[1])}</span></span></div><Meter v={(x.v[0] / x.v[1]) * 100} tone={x.tone} /><small>{x.say}</small></div>)}</div>
            <div className="mt12"><Btn size="sm" to="set-ai">Change the AI limit</Btn></div></Card>
          <section className="card">
            <div className="card-h"><h2 className="h grow">Bills from CodesApp</h2></div>
            <DataList raw={false} onOpen={(b) => app.go('invoice', { id: b.id }, { push: true })} rows={INVOICES}
              cols={[{ id: 'm', label: 'Month', cell: (b) => <b>{b.month} 2026</b> }, { id: 'd', label: 'For', cell: (b) => `${b.from} to ${b.to}` }, { id: 'ai', label: 'AI', r: true, cell: (b) => (b.ai ? fmt(b.ai) : '·') }, { id: 'v', label: 'Total', r: true, cell: (b) => <Money v={b.plan + b.ai} size={21} /> }, { id: 's', label: '', r: true, cell: (b) => <Tag tone="go">Paid {b.paid}</Tag> }]}
              card={(b) => <div className="row g12"><span className="grow"><b>{b.month} 2026</b><br /><span className="muted t-sm">Paid on {b.paid}</span></span><Money v={b.plan + b.ai} size={23} /></div>} />
          </section>
        </div>
        <div className="stack">
          <Card title="What is inside">{HAS.map(([g, list]) => <div key={g} className="pf-has"><h3>{g}</h3><div>{list.map((x) => <span key={x}><Check size={15} strokeWidth={3} />{x}</span>)}</div></div>)}
            <div className="pf-has no"><h3>Not in Growth</h3><div><span><Lock size={14} strokeWidth={2.6} />Growth Lab, the AI marketing team</span></div></div></Card>
          <Note>You pay by bank transfer. The account is on every bill. If a bill stays open for 10 days, CodesApp pauses until it is paid.</Note>
        </div>
      </div>
    </Screen>
  );
}
function ChangePlan({ onAsk }) {
  const [id, set] = useState('scale');
  const p = PLANS.find((x) => x.id === id);
  return (
    <Sheet title="Which plan fits?" sub="You have 12,480 contacts and 16 people" foot={<Btn kind="ink" full disabled={id === 'growth' || id === 'start'} onClick={() => onAsk(p)}>{id === 'growth' ? 'You have this one' : id === 'start' ? 'Too small for 12,480 contacts' : `Ask for ${p.name}`}</Btn>}>
      <Options value={id} onChange={set} options={PLANS.map((x) => ({ id: x.id, label: x.name, sub: `${x.has.join(', ')}. ${x.no}`, trail: <Money v={x.price} size={24} /> }))} />
      <p className="muted mt12">The price changes on the day we switch you over. You only pay the rest of the month.</p>
    </Sheet>
  );
}

export function Invoice({ id }) {
  const app = useApp();
  const b = INVOICES.find((x) => x.id === id) || INVOICES[0];
  return (
    <Screen title={`Bill for ${b.month}`} sub={`Paid on ${b.paid}`} foot={<div className="row g8"><Btn grow icon={Printer} onClick={() => app.note('Print')}>Print</Btn><Btn grow kind="ink" icon={Download} onClick={() => app.note('PDF')}>Save as PDF</Btn></div>}>
      <div className="pf-inv">
        <Doc title="Invoice" no={`INV-204-${b.id}`} lead={<Logo />}>
          <div className="pf-paid">Paid</div>
          <KV rows={[['For', 'Meher Lane, Lahore'], ['Date', `${b.from} 2026`], ['Covers', `${b.from} to ${b.to}`], ['Paid on', `${b.paid} 2026, bank transfer`]]} />
          <table className="pf-it"><thead><tr><th>What</th><th>Rupees</th></tr></thead><tbody>
            <tr><td><b>Growth plan</b><small>15,000 contacts, 20 people, 30 templates</small></td><td className="code">{fmt(b.plan)}</td></tr>
            {!!b.ai && <tr><td><b>AI answers</b><small>{fmt(b.answers)} answers, {b.aiFor}</small></td><td className="code">{fmt(b.ai)}</td></tr>}
          </tbody><tfoot><tr><td>Total</td><td className="code">Rs {fmt(b.plan + b.ai)}</td></tr></tfoot></table>
        </Doc>
        <p className="muted c mt12">Something wrong with this bill? <Link to="plan">Back to your plan</Link></p>
      </div>
    </Screen>
  );
}
