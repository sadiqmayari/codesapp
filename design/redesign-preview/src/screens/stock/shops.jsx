/* One number, two shops: what each shop shows, where they disagree, and a
   product that is put together from other products. */
import { useState } from 'react';
import { Boxes, ClipboardCheck, MoreVertical, Pencil, RotateCcw, ShoppingBag, ShoppingCart } from 'lucide-react';
import { ActionSheet, Btn, Card, Code, Empty, IconBtn, Money, Note, Options, Row, Screen, Sheet, Stepper, Thumb, fmt, useApp } from '../../kit/index.jsx';
import { DISAGREE, KIT, SHOPS, STATUS, agree, other, resend, setIn, useItem, useKit, useStock } from './data.js';

const ST = Object.fromEntries(STATUS.map(([id, t]) => [id, t]));
const PUSH = { ok: 'Has the same number, sent 1 min ago', wait: 'Getting the new number', no: 'Did not take the number. The shop gave no answer' };

/** On sale, only with the link, draft, archived: one tap, for one shop. */
function StatusSheet({ p, shop }) {
  const app = useApp(); const now = p.shops.find((x) => x.id === shop)?.st;
  const pick = (v) => {
    app.close(); if (v === now) return;
    setIn(app, 'status', `${p.id}:${shop}`, v);
    app.toast(`${p.title}: ${ST[v].toLowerCase()} in ${SHOPS[shop]}`, { undo: () => setIn(app, 'status', `${p.id}:${shop}`, now) });
  };
  return <Sheet title={`In ${SHOPS[shop]}`} sub={`${p.title}, ${p.variant}`} lead={<Thumb p={p} size={46} />}><Options value={now} onChange={pick} options={STATUS.map(([id, label, sub]) => ({ id, label, sub }))} /></Sheet>;
}

/** The same thing has another page in the other shop: make them one number. */
function ConnectSheet({ p, shop }) {
  const app = useApp(); const [v, set] = useState('same');
  const link = () => {
    const fresh = v === 'new'; app.close();
    setIn(app, 'link', p.id, true); setIn(app, 'status', `${p.id}:${shop}`, fresh ? 'draft' : 'on');
    app.toast(fresh ? `Added to ${SHOPS[shop]} as a draft` : `Connected. ${SHOPS[shop]} gets the number ${p.on}`, { undo: () => setIn(app, 'link', p.id, false) });
  };
  return (
    <Sheet title={`Connect to ${SHOPS[shop]}`} sub={`${p.title}, ${p.variant}`} lead={<Thumb p={p} size={46} />} foot={<Btn kind="go" full onClick={link}>{v === 'new' ? 'Add it as a draft' : 'Connect them'}</Btn>}>
      <div className="stack">
        <Options value={v} onChange={set} options={[
          { id: 'same', label: `${p.title}, ${p.variant.toLowerCase()}`, sub: `Same code, ${p.sku}` },
          { id: 'near', label: `${p.title}, gift box`, sub: 'Another code. Is it the same thing?' },
          { id: 'new', label: 'It is not there yet', sub: 'We add it with photo, text and price' },
        ]} />
        <Note>{v === 'new' ? 'Nobody sees a draft until you put it on sale.' : `Both shops then sell from the same ${p.on} pieces.`}</Note>
      </div>
    </Sheet>
  );
}

export function ShopsCard({ p }) {
  const app = useApp(); const o = other(p.shop); const there = p.shops.some((x) => x.id === o);
  return (
    <Card title="In your shops" pad={false}>
      {p.shops.map((x) => {
        const bad = x.push === 'no' && x.st !== 'off'; const name = x.st === 'on' && p.ready <= 0 ? 'Sold out' : ST[x.st];
        return (
          <div key={x.id} className="st-in1">
            <Row wrap title={SHOPS[x.id]} sub={x.st === 'off' ? 'Gets no number while it is archived' : bad ? <span className="c-stop">{PUSH.no}</span> : PUSH[x.push]} trail={<button type="button" className="chip sm" aria-label={`${SHOPS[x.id]}: ${name}. Change`} onClick={() => app.open(<StatusSheet p={p} shop={x.id} />)}>{name}<Pencil size={14} /></button>} still />
            {bad && <div className="st-again"><Btn size="sm" icon={RotateCcw} onClick={() => resend(app, p.id, x.id)}>Try again</Btn></div>}
          </div>
        );
      })}
      {!there && p.id !== KIT.id && <Row title={SHOPS[o]} sub="Not connected" trail={<Btn size="sm" onClick={() => app.open(<ConnectSheet p={p} shop={o} />)}>Connect</Btn>} still />}
    </Card>
  );
}

/** Two shops, two numbers. Somebody has to say which one is true. */
export function AgreeSheet() {
  const app = useApp(); const p = useItem(DISAGREE.p); const [v, set] = useState('lane'); const [n, setN] = useState(DISAGREE.lane);
  const num = v === 'own' ? n : DISAGREE[v];
  const save = () => { const was = p.on; app.close(); agree(app, p.id, num, true); app.toast(`Both shops get the number ${num}`, { undo: () => agree(app, p.id, was, false) }); };
  return (
    <Sheet title="How many are there really?" sub={`${p.title}, shelf ${p.shelf}`} lead={<Thumb p={p} size={46} />} foot={<Btn kind="go" full onClick={save}>{num} is right</Btn>}>
      <div className="stack">
        <Options value={v} onChange={set} options={[
          { id: 'lane', label: `${DISAGREE.lane}, as in Meher Lane`, sub: 'Also the number in CodesApp' },
          { id: 'kids', label: `${DISAGREE.kids}, as in Meher Kids`, sub: 'Somebody changed it there on Monday' },
          { id: 'own', label: 'I counted', sub: 'The safest answer' },
        ]} />
        {v === 'own' && <div className="st-fix"><Stepper v={n} set={setN} /></div>}
      </div>
    </Sheet>
  );
}

/* ---------------------------------------------------------- made of parts */
function PartsSheet() {
  const app = useApp(); const list = useStock(); const kit = useKit(); const [q, setQ] = useState(kit.parts);
  const fit = list.filter((p) => ['candle', 'soap', 'mug', 'cushion', 'wallet'].includes(p.id)); const any = Object.values(q).some(Boolean);
  const put = (parts) => app.store.set((s) => ({ stk: { ...s.stk, kit: parts } }));
  return (
    <Sheet title="What is in one set?" sub={KIT.title} flush foot={<Btn kind="go" full disabled={!any} onClick={() => { const was = kit.parts; app.close(); put(q); app.toast('The set is changed', { undo: () => put(was) }); }}>{any ? 'Save the set' : 'Pick at least one'}</Btn>}>
      {fit.map((p) => <Row key={p.id} lead={<Thumb p={p} size={46} />} title={p.title} sub={`${Math.max(0, p.ready)} to sell`} trail={<Stepper v={q[p.id] || 0} max={6} set={(n) => setQ({ ...q, [p.id]: n })} />} still />)}
    </Sheet>
  );
}

export function KitPage() {
  const app = useApp(); const k = useKit(); const l = k.limit; const here = l.next?.in === 0;
  const more = <IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title={KIT.title} items={[{ label: 'Change what is in it', icon: Boxes, onClick: () => app.open(<PartsSheet />) }, { label: 'Put it in an order', icon: ShoppingBag, to: 'new-order' }]} />)} />;
  return (
    <Screen title={KIT.title} sub="A set, made of other products" actions={more} foot={here ? <Btn kind="go" full icon={ClipboardCheck} to="po" p={{ id: l.next.po }}>Count the new {l.next.n} in</Btn> : <Btn kind="go" full icon={ShoppingCart} to="po-new" p={{ p: l.id }}>Order more {l.title.toLowerCase()}</Btn>}>
      <div className="w2">
        <div className="stack">
          <section className="card st-hero"><div className="row g16"><Thumb p={KIT} size={88} /><div className="grow"><span className="muted b6">You can make</span><div className="st-big">{k.can} sets</div><span className="t-sm"><b>{l.title}</b> runs out first.{here ? ` ${l.next.n} new ones stand at the door.` : ''}</span></div></div></section>
          <Card title="Made of" link={<Btn size="sm" onClick={() => app.open(<PartsSheet />)}>Change</Btn>} pad={false}>
            {k.rows.map((p) => <Row key={p.id} lead={<Thumb p={p} size={50} />} title={`${p.q} × ${p.title}`} sub={`${Math.max(0, p.ready)} to sell, shelf ${p.shelf}`} trail={<span className={`r t-sm nw ${p.id === l.id ? 'c-stop b7' : 'muted'}`}>enough for<br /><span className="code" style={{ fontSize: 24 }}>{p.can}</span></span>} to="stock-item" p={{ id: p.id }} />)}
          </Card>
        </div>
        <div className="stack">
          <Card title="Price and cost">
            <div className="st-price"><span><small>Sells for</small><Money v={KIT.price} size={30} /></span><span><small>One by one</small><Money v={k.single} size={30} /></span><span><small>Costs you</small><Money v={k.cost} size={30} /></span></div>
            <p className="muted t-sm mt12">{k.single > KIT.price ? `The customer saves Rs ${fmt(k.single - KIT.price)}. ` : 'The set costs more than its parts. '}When a set sells, each part goes off its own shelf.</p>
          </Card>
          <ShopsCard p={k} />
        </div>
      </div>
    </Screen>
  );
}
export const KitRow = () => { const k = useKit(); return <Card pad={false}><Row lead={<Thumb p={KIT} size={50} />} title={KIT.title} sub={`A set. ${k.limit.title} runs out first`} trail={<span className="r t-sm muted nw"><span className="code" style={{ fontSize: 24 }}>{k.can}</span><br />to make</span>} to="stock-item" p={{ id: KIT.id }} /></Card>; };

/** Who sells sees the number and can make an order. The stock pages stay shut. */
export function NoStock({ id }) {
  const app = useApp(); const p = useItem(id); const k = useKit(); const set = id === KIT.id; const x = set ? KIT : p;
  const n = set ? k.can : Math.max(0, p.ready); const floor = ['dispatch', 'packer'].includes(app.role);
  return (
    <Screen title={x.title} sub={x.variant} foot={floor ? <Btn kind="ink" full icon={ClipboardCheck} to="counts">Go to counts</Btn> : <Btn kind="ink" full icon={ShoppingBag} to="new-order">Make an order</Btn>}>
      <Card pad={false}><Row lead={<Thumb p={x} size={60} />} title={n ? `${n} to sell` : 'Sold out'} sub={!set && p.next ? `${p.next.n} more are on the way` : 'Counted yesterday'} trail={floor && !set ? <Code size={30}>{p.shelf}</Code> : <Money v={x.price} size={24} />} still /></Card>
      <Empty title="The rest is for the owner">Costs, purchases and changes to a product are with the owner and managers.</Empty>
    </Screen>
  );
}
