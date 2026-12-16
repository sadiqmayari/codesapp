/* Two small lists the assistant works with: what people can book, and what it
   asks somebody who is new. Both are edited in one sheet. */
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Btn, Field, IconBtn, Sheet, Stepper, Toggle, fmt, useApp, useShop } from '../../kit/index.jsx';

const SERV = [{ id: 1, n: 'Shawl fitting', min: 30, seats: 1, price: 0 }, { id: 2, n: 'Wholesale visit', min: 45, seats: 3, price: 0 }, { id: 3, n: 'Block-print class', min: 90, seats: 8, price: 1500 }];
const QUES = [{ id: 1, t: 'What is your name?', must: true }, { id: 2, t: 'Which city are you in?', must: true }, { id: 3, t: 'Is it for you or for a shop?', must: false }];
export const useLists = () => useShop((s) => ({ serv: s.aiServ || SERV, ques: s.aiQues || QUES }));
const put = (app, k, next, was, text) => { app.store.set({ [k]: next }); app.close(); app.toast(text, { undo: () => app.store.set({ [k]: was }) }); };

export function Services() {
  const app = useApp(); const { serv } = useLists(); const [l, setL] = useState(serv); const [at, setAt] = useState(null); const x = l.find((y) => y.id === at); const up = (p) => setL(l.map((y) => (y.id === at ? { ...y, ...p } : y))); const same = JSON.stringify(l) === JSON.stringify(serv);
  const add = () => { const id = Math.max(0, ...l.map((y) => y.id)) + 1; setL([...l, { id, n: '', min: 30, seats: 1, price: 0 }]); setAt(id); };
  if (x) return (
    <Sheet title={x.n || 'New service'} sub="What people can book" foot={<><Btn icon={Trash2} onClick={() => { setL(l.filter((y) => y.id !== at)); setAt(null); }}>Remove</Btn><Btn kind="ink" grow disabled={!x.n.trim()} onClick={() => setAt(null)}>{x.n.trim() ? 'Back to the list' : 'Give it a name'}</Btn></>}>
      <div className="stack"><Field label="Name" value={x.n} onChange={(n) => up({ n })} placeholder="Shawl fitting" />
        <div className="ai-hrs"><span><small>Minutes</small><Stepper v={x.min} set={(v) => up({ min: x.min + (v > x.min ? 15 : -15) })} min={15} max={240} /></span><span><small>Places at one time</small><Stepper v={x.seats} set={(seats) => up({ seats })} min={1} max={50} /></span></div>
        <Field label="Price" lead={<span className="muted">Rs</span>} mode="numeric" value={x.price || ''} onChange={(v) => up({ price: +v.replace(/\D/g, '') })} placeholder="0" hint={x.price ? null : 'Empty means it costs nothing'} /></div>
    </Sheet>
  );
  return (
    <Sheet title="Services people can book" sub="It offers free times from your opening hours" flush foot={<Btn kind="ink" full disabled={same} onClick={() => put(app, 'aiServ', l.filter((y) => y.n.trim()), serv, 'Saved')}>{same ? 'Nothing changed yet' : 'Save'}</Btn>}>
      {l.map((y) => <button type="button" key={y.id} className="li li-sep" onClick={() => setAt(y.id)}><span className="grow"><span className="li-t">{y.n}</span><span className="li-s" style={{ display: 'block' }}>{y.min} minutes, {y.seats} {y.seats === 1 ? 'place' : 'places'}</span></span><b className="nw">{y.price ? `Rs ${fmt(y.price)}` : 'Free'}</b></button>)}
      <button type="button" className="li li-sep" onClick={add}><Plus size={20} /><span className="grow li-t">Add a service</span></button>
    </Sheet>
  );
}
export function Questions() {
  const app = useApp(); const { ques } = useLists(); const [l, setL] = useState(ques); const up = (id, p) => setL(l.map((y) => (y.id === id ? { ...y, ...p } : y))); const same = JSON.stringify(l) === JSON.stringify(ques);
  return (
    <Sheet title="Questions to a new customer" sub="One at a time, and never twice" foot={<Btn kind="ink" full disabled={same} onClick={() => put(app, 'aiQues', l.filter((y) => y.t.trim()), ques, 'Saved')}>{same ? 'Nothing changed yet' : 'Save'}</Btn>}>
      <div className="stack">{l.map((y, i) => <div key={y.id} className="ai-ques"><div className="row g8" style={{ alignItems: 'flex-end' }}><div className="grow"><Field label={`Question ${i + 1}`} value={y.t} onChange={(t) => up(y.id, { t })} placeholder="What do you need it for?" /></div><IconBtn icon={Trash2} size={20} label={`Remove question ${i + 1}`} onClick={() => setL(l.filter((z) => z.id !== y.id))} /></div><Toggle title="It needs the answer" on={y.must} set={(must) => up(y.id, { must })} /></div>)}
        <Btn full icon={Plus} onClick={() => setL([...l, { id: Math.max(0, ...l.map((y) => y.id)) + 1, t: '', must: false }])}>Add a question</Btn></div>
    </Sheet>
  );
}
