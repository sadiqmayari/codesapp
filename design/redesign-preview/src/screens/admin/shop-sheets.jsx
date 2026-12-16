/* Everything you can do to one shop, each in its own small sheet. */
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Btn, Choose, Field, Money, Note, Options, Sheet, Slider, fmt, useApp } from '../../kit/index.jsx';
import { agenciesNow, planOf, plansNow, useAdm } from './state.js';

/** See the shop with its owner's eyes. */
export function OpenSheet({ s }) {
  const app = useApp(); const [why, setWhy] = useState('help'); const first = s.owner.split(' ')[0];
  return (
    <Sheet title={`Open ${s.name}`} sub={`You see what ${first} sees`} foot={<Btn kind="go" full onClick={() => { app.close(); app.toast(`${s.name} opens in a new window for 1 hour`); }}>Open for 1 hour</Btn>}>
      <Choose label="Why?" value={why} onChange={setWhy} options={[{ id: 'help', label: `${first} asked for help` }, { id: 'check', label: 'Check if something works' }, { id: 'setup', label: 'Set something up for them' }]} />
      <p className="muted">Their history shows your name, the reason and what you changed.</p>
    </Sheet>
  );
}

export function PlanSheet({ s }) {
  const app = useApp(); const { m, put } = useAdm(); const [id, set] = useState(s.planId); const p = planOf(m, id);
  const small = s.use.find((u) => u.v > p[u.k]);
  const save = () => { const was = s.planId; app.close(); put('plan', s.id, id); app.toast(`${s.name} is on ${p.name} now`, { undo: () => put('plan', s.id, was) }); };
  return (
    <Sheet title="Another plan" sub={`${s.name}: ${fmt(s.contacts)} contacts, ${s.people} people`} foot={<Btn kind="ink" full disabled={id === s.planId || !!small} onClick={save}>{id === s.planId ? 'This is their plan' : small ? `Too small: ${fmt(small.v)} ${small.word.toLowerCase()}` : `Move to ${p.name} now`}</Btn>}>
      <Options value={id} onChange={set} options={plansNow(m).filter((x) => !x.gone || x.id === s.planId).map((x) => ({ id: x.id, label: x.name, sub: `${fmt(x.contacts)} contacts, ${x.people} people, ${x.templates} templates`, trail: <Money v={x.price} cur={x.cur} size={23} /> }))} />
      <p className="t-sm muted">The next bill has the new price. {s.owner.split(' ')[0]} gets an email.</p>
    </Sheet>
  );
}

/** One limit for one shop, above or below its plan. */
export function LimitSheet({ s, k }) {
  const app = useApp(); const { m, put } = useAdm(); const u = s.use.find((x) => x.k === k); const base = planOf(m, s.planId)[k]; const [v, set] = useState(u.max);
  const step = k === 'contacts' ? 500 : 1; const was = m.limit[s.id] || {};
  const save = (x) => { app.close(); put('limit', s.id, { ...was, [k]: x === base ? undefined : x }); app.toast(x === base ? `${u.word}: as in the plan` : `${u.word}: ${fmt(x)} for ${s.name}`, { undo: () => put('limit', s.id, was) }); };
  return (
    <Sheet title={`${u.word} at ${s.name}`} sub={`The plan says ${fmt(base)}, they use ${fmt(u.v)}`} foot={<>{u.own && <Btn grow onClick={() => save(base)}>As in the plan</Btn>}<Btn grow kind="ink" disabled={v === u.max} onClick={() => save(v)}>{v === u.max ? 'Move the slider' : `Allow ${fmt(v)}`}</Btn></>}>
      <Slider label="How many may they have?" v={v} set={set} min={Math.ceil((base * 0.5) / step) * step} max={base * 2} step={step} fmt={fmt} />
      {v < u.v && <Note tone="wait">They already have {fmt(u.v)}. Nothing is deleted, they just cannot add more.</Note>}
    </Sheet>
  );
}

export function CapSheet({ s }) {
  const app = useApp(); const { put } = useAdm(); const [v, set] = useState(s.cap);
  return (
    <Sheet title="AI limit a month" sub={`${s.name} used Rs ${fmt(s.ai[1])} since 1 December`} foot={<Btn kind="ink" full disabled={v === s.cap} onClick={() => { const was = s.cap; app.close(); put('cap', s.id, v); app.toast(`AI limit is Rs ${fmt(v)} now`, { undo: () => put('cap', s.id, was) }); }}>{v === s.cap ? 'Move the slider' : `Stop at Rs ${fmt(v)}`}</Btn>}>
      <Slider label="Stop at" v={v} set={set} min={0} max={50000} step={1000} fmt={(x) => `Rs ${fmt(x)}`} hint={`Enough for about ${fmt(v / 2.12)} answers`} />
      <p className="muted">The shop can choose a lower limit for itself, never a higher one.</p>
    </Sheet>
  );
}

export function TimeSheet({ s }) {
  const app = useApp(); const { put } = useAdm(); const [d, set] = useState(3);
  return (
    <Sheet title="More time to pay" sub={`${s.name} owes Rs ${fmt(s.late?.sum || 0)}`} foot={<Btn kind="ink" full onClick={() => { app.close(); put('more', s.id, 16 + d); if (s.st === 'paused') put('st', s.id, 'live'); app.toast(`${s.name} has until ${16 + d} December`, { undo: () => { put('more', s.id, 0); put('st', s.id, undefined); } }); }}>Give time until {16 + d} December</Btn>}>
      <Options value={d} onChange={set} options={[{ id: 3, label: '3 days' }, { id: 7, label: '7 days' }, { id: 14, label: '14 days' }]} />
      <p className="muted">The app works until then. The bill stays open.</p>
    </Sheet>
  );
}

export function AgencySheet({ s }) {
  const app = useApp(); const { m, put } = useAdm(); const [id, set] = useState(s.ag || 'none');
  return (
    <Sheet title="Which agency brought them?" sub={s.name} foot={<Btn kind="ink" full disabled={id === (s.ag || 'none')} onClick={() => { const was = s.ag; app.close(); put('ag', s.id, id === 'none' ? null : id); app.toast('Saved, it counts from the next bill', { undo: () => put('ag', s.id, was) }); }}>{id === (s.ag || 'none') ? 'Pick another one' : 'Save'}</Btn>}>
      <Options value={id} onChange={set} options={[{ id: 'none', label: 'No agency', sub: 'They found us alone' }, ...agenciesNow(m).filter((a) => a.st === 'live').map((a) => ({ id: a.id, label: a.name, sub: `Gets ${a.pct} of every Rs 100 they pay` }))]} />
    </Sheet>
  );
}

/** A bill for something outside the plan. */
export function OneBillSheet({ s }) {
  const app = useApp(); const [what, setWhat] = useState('Moving 4,000 old contacts'); const [v, set] = useState('5000'); const sum = +String(v).replace(/\D/g, '') || 0;
  return (
    <Sheet title="A bill for something extra" sub={s.name} foot={<Btn kind="go" full disabled={!sum || !what} onClick={() => { app.close(); app.toast(`Bill over Rs ${fmt(sum)} sent to ${s.owner.split(' ')[0]}`); }}>{sum ? `Send a bill for Rs ${fmt(sum)}` : 'Type an amount'}</Btn>}>
      <Field label="What for?" value={what} onChange={setWhat} /><Field label="Amount" unit="rupees" mode="numeric" value={v} onChange={set} hint="Due in 7 days. The monthly bill stays as it is." />
    </Sheet>
  );
}

export function DeleteSheet({ s }) {
  const app = useApp(); const { put } = useAdm(); const [t, set] = useState(''); const ok = t.trim().toLowerCase() === s.name.toLowerCase();
  return (
    <Sheet title={`Delete ${s.name}?`} foot={<><Btn grow onClick={app.close}>Keep it</Btn><Btn grow kind="stopf" icon={Trash2} disabled={!ok} onClick={() => { put('gone', s.id, 1); app.go('admin-clients', {}, { replace: true }); app.toast(`${s.name} is deleted`); }}>Delete for ever</Btn></>}>
      <p className="t-md">{fmt(s.contacts)} contacts, all chats, orders and {s.people} people go away. Nobody can bring them back.</p>
      <Field label={`Type ${s.name} to go on`} value={t} onChange={set} placeholder={s.name} />
      <Note>Want to stop it only for a while? Pause it, then nothing is lost.</Note>
    </Sheet>
  );
}
