/* Several products at once, and lists that come in or go out as a file. */
import { useState } from 'react';
import { Eye, FileDown, FileSpreadsheet, FileUp, ListChecks, MoreVertical, Pencil, Tag as TagI, X } from 'lucide-react';
import { ActionSheet, Btn, Chips, Drop, IconBtn, Note, Options, Row, Sheet, Stepper, Thumb, useApp } from '../../kit/index.jsx';
import { CATS, STATUS, putBack, setMany, setManyIn, useStock } from './data.js';

const things = (n) => `${n} product${n === 1 ? '' : 's'}`;
const Change = ({ p, to, sub }) => <Row lead={<Thumb p={p} size={40} />} title={p.title} sub={sub} trail={<span className="nw">{p.on} <span className="muted">to</span> <b>{to}</b></span>} still />;

function ManyNumbers({ list, done }) {
  const app = useApp(); const [how, setHow] = useState('add'); const [n, setN] = useState(10);
  const to = (p) => (how === 'set' ? n : Math.max(0, p.on + (how === 'add' ? n : -n)));
  const save = () => { const was = app.store.get().stk; app.close(); setMany(app, Object.fromEntries(list.map((p) => [p.id, to(p)]))); done(); app.toast(`${things(list.length)} changed`, { undo: () => putBack(app, was) }); };
  return (
    <Sheet title="Change the numbers" sub={things(list.length)} foot={<Btn kind="go" full disabled={how !== 'set' && !n} onClick={save}>{how === 'add' ? `Add ${n} to each` : how === 'off' ? `Take ${n} off each` : `Set each to ${n}`}</Btn>}>
      <div className="stack">
        <Chips value={how} onChange={setHow} items={[{ id: 'add', label: 'Add' }, { id: 'off', label: 'Take off' }, { id: 'set', label: 'Set to' }]} />
        <div className="st-fix"><Stepper v={n} set={setN} /></div>
        <div className="card mk-plain">{list.map((p) => <Change key={p.id} p={p} to={to(p)} />)}</div>
      </div>
    </Sheet>
  );
}

function ManyPick({ title, list, options, field, done, say }) {
  const app = useApp();
  const pick = (v) => {
    const was = app.store.get().stk; const keys = field === 'cat' ? list.map((p) => p.id) : list.flatMap((p) => p.shops.map((x) => `${p.id}:${x.id}`));
    app.close(); setManyIn(app, field, keys, v); done();
    app.toast(`${things(list.length)} ${say(options.find((o) => o.id === v).label)}`, { undo: () => putBack(app, was) });
  };
  return <Sheet title={title} sub={things(list.length)}><Options options={options} onChange={pick} /></Sheet>;
}

/** Sits at the bottom while products are ticked. */
export function ManyBar({ list, done }) {
  const app = useApp(); const n = list.length;
  const num = () => app.open(<ManyNumbers list={list} done={done} />);
  const more = () => app.open(<ActionSheet title={things(n)} items={[
    { label: 'Change the numbers', icon: Pencil, onClick: num },
    { label: 'Put in a category', icon: TagI, onClick: () => app.open(<ManyPick title="Which category?" list={list} field="cat" done={done} say={(x) => `now in ${x}`} options={CATS.map((x) => ({ id: x, label: x }))} />) },
    { label: 'On sale, draft or archived', sub: 'In every shop that has them', icon: Eye, onClick: () => app.open(<ManyPick title="What should people see?" list={list} field="status" done={done} say={(x) => `set to “${x}”`} options={STATUS.map(([id, label, sub]) => ({ id, label, sub }))} />) },
  ]} />);
  return <div className="row g8"><IconBtn paper icon={X} label="Stop selecting" onClick={done} /><b className="grow">{n ? `${n} selected` : 'Tap products'}</b><IconBtn paper icon={MoreVertical} label="More for these" disabled={!n} onClick={more} /><Btn kind="go" disabled={!n} onClick={num}>Change number</Btn></div>;
}

/* ------------------------------------------------------------------ files */
const FILE = { mug: 14, soap: 228, throw: 34, wallet: 47, lamp: 12 };
function ListSheet() {
  const app = useApp(); const list = useStock(); const [f, setF] = useState(null);
  const rows = Object.entries(FILE).map(([id, n]) => ({ ...list.find((p) => p.id === id), n })); const ch = rows.filter((p) => p.n !== p.on); const same = rows.length - ch.length;
  const save = () => { const was = app.store.get().stk; app.close(); setMany(app, Object.fromEntries(ch.map((p) => [p.id, p.n]))); app.toast(`${things(ch.length)} changed from the list`, { undo: () => putBack(app, was) }); };
  return (
    <Sheet title="Bring in a list" sub="Excel or CSV, with a code and a number" foot={<Btn kind="go" full disabled={!f || !ch.length} onClick={save}>{!f ? 'Choose a file first' : ch.length ? `Change ${things(ch.length)}` : 'Nothing is different'}</Btn>}>
      <div className="stack">
        <Drop icon={FileSpreadsheet} title="Choose a file" sub="You see what changes before anything does" sample="stock-december.xlsx" onPick={setF} />
        {f && <><p><b>{rows.length} codes found.</b>{same ? ` ${same} already ${same === 1 ? 'has' : 'have'} the right number.` : ''}</p>
          <div className="card mk-plain">{ch.map((p) => <Change key={p.id} p={p} to={p.n} sub={p.sku} />)}</div>
          <Note tone="wait">Line 7 has the code ML-XXX-9. No product has it, so it is left out.</Note></>}
      </div>
    </Sheet>
  );
}
function SaveFile({ n }) {
  const app = useApp(); const [v, set] = useState('num');
  return <Sheet title="Save as a file" sub={things(n)} foot={<Btn kind="go" full icon={FileDown} onClick={() => { app.close(); app.toast(`${v === 'num' ? 'stock' : 'products'}-16-december.xlsx is saved`); }}>Save the file</Btn>}><Options value={v} onChange={set} options={[{ id: 'num', label: 'Only the numbers', sub: 'Code, name, shelf, number. You can bring it in again' }, { id: 'all', label: 'Everything', sub: 'Also price, cost, category and both shops' }]} /></Sheet>;
}
export function StockMenu({ n, onSelect }) {
  const app = useApp();
  return <ActionSheet title="Stock" items={[
    { label: 'Select several', sub: 'Number, category or status at once', icon: ListChecks, onClick: onSelect },
    { label: 'Bring in a list', sub: 'New numbers from Excel', icon: FileUp, onClick: () => app.open(<ListSheet />) },
    { label: 'Save as a file', sub: 'For Excel', icon: FileDown, onClick: () => app.open(<SaveFile n={n} />) },
  ]} />;
}
