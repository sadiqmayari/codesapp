/* The warehouse: load sheets, packing, receiving returns. Big targets, two
   facts per card, and every scan answers in colour and in words. */
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCheck, ClipboardList, FileText, Keyboard, MoreVertical, Package, Printer, RotateCcw, ScanLine, Tags, Trash2, Undo2 } from 'lucide-react';
import { ActionSheet, Btn, Card, Chip, City, Code, ConfirmSheet, Courier, Empty, Field, IconBtn, Link, Meter, Money, Note, Pick, Ring, Row, Screen, Sheet, Slip, Thumb, Viewfinder, fmt, useApp, useShop } from '../../kit/index.jsx';
import { COURIERS, due, lane, order, prod } from '../../data/shop.js';
import { holder, unlisted, waitBy } from './state.js';
import { AlsoSee, finishHold } from './tools.jsx';

/* ----------------------------------------------------------- load sheets */
export function PapersSheet({ s }) {
  const app = useApp();
  const c = COURIERS[s.courier];
  const x = (icon, title, sub) => ({ icon, title, sub });
  return (
    <Sheet title={`${c.name} sheet ${s.id}`} sub={`${s.n} parcels · ${s.at} · ${s.by}`} lead={<Courier k={s.courier} big />} flush
      foot={<Btn kind="ink" full icon={Printer} onClick={() => { app.close(); app.note('Printing all papers'); }}>Print all four</Btn>}>
      {[x(FileText, 'Load sheet', 'The rider signs this one'), x(ClipboardList, 'Picklist', `What to take from the shelves, sorted A to E`), x(Tags, `${s.n} labels`, '2 on a page'), x(Package, 'Dispatch list', 'For your own records')].map((p) => (
        <Row key={p.title} lead={<span className="av"><p.icon size={22} /></span>} title={p.title} sub={p.sub} trail={<Btn size="sm" icon={Printer} onClick={() => app.note(p.title)}>Print</Btn>} still />
      ))}
    </Sheet>
  );
}
export function Dispatch() {
  const app = useApp();
  const s = useShop();
  const [again, setAgain] = useState(null);
  const [busy, setBusy] = useState({});
  const n = lane(s, 'dispatch');
  const make = (list) => list.forEach(([k, q], i) => {
    setBusy((b) => ({ ...b, [k]: true }));
    setTimeout(() => {
      setBusy((b) => ({ ...b, [k]: false }));
      app.store.set((x) => { const w = unlisted(x); const gone = w[k] || 0; return {
        wait: { ...w, [k]: 0 }, badSheet: x.badSheet?.courier === k ? null : x.badSheet,
        sheets: [{ id: `S-${2288 + x.sheets.length}`, courier: k, n: q, at: 'Just now', by: app.me.who }, ...x.sheets],
        orders: x.orders.map((o) => (o.lane === 'dispatch' && o.courier === k ? { ...o, lane: 'way', scan: 'Handed to the courier' } : o)),
        more: { ...x.more, dispatch: x.more.dispatch - gone, way: x.more.way + gone },
      }; });
      if (list.length === 1) app.toast(`Load sheet for ${COURIERS[k].name} is ready`);
      else if (i === list.length - 1) app.toast(`${list.length} load sheets are ready`);
    }, app.still ? 0 : 900 + i * 600);
  });
  const left = waitBy(s); const bad = s.badSheet; const badN = bad && left.find(([k]) => k === bad.courier)?.[1];
  const rebuild = (x) => { setAgain(x.id); setTimeout(() => { setAgain(null); app.store.set((y) => ({ sheets: y.sheets.map((z) => (z.id === x.id ? { ...z, again: true } : z)) })); app.toast(`Sheet ${x.id} is built again`); }, app.still ? 0 : 1100); };
  const drop = (x) => app.open(<ConfirmSheet title={`Delete sheet ${x.id}?`} yes="Delete the sheet" onYes={() => { app.store.set((y) => ({ sheets: y.sheets.filter((z) => z.id !== x.id), wait: { ...unlisted(y), [x.courier]: (unlisted(y)[x.courier] || 0) + x.n }, more: { ...y.more, dispatch: y.more.dispatch + x.n, way: y.more.way - x.n } })); app.toast(`Sheet deleted. ${x.n} parcels wait again`); }}>The {x.n} parcels stay booked and go back to the waiting list. Delete it only if the rider did not take them.</ConfirmSheet>);
  const sheetMenu = (x) => app.open(<ActionSheet title={`Sheet ${x.id}`} sub={`${COURIERS[x.courier].name}, ${x.n} parcels`} items={[
    { label: 'Get the PDF again', sub: `A fresh copy from ${COURIERS[x.courier].name}`, icon: FileText, onClick: () => app.toast(`The PDF of ${x.id} is ready`) },
    { label: 'Build it again', sub: 'When an address or a parcel changed', icon: RotateCcw, onClick: () => rebuild(x) },
    { label: 'Delete the sheet', sub: 'The parcels wait for a new one', icon: Trash2, tone: 'stop', onClick: () => drop(x) },
  ]} />);
  return (
    <Screen title="Load sheets" sub={`${n} parcels wait for a sheet`} foot={left.length ? <Btn kind="go" full icon={FileText} busy={Object.values(busy).some(Boolean)} onClick={() => make(left)}>{left.length === 1 ? `Make the sheet for ${COURIERS[left[0][0]].name}` : `Make all ${left.length} load sheets`}</Btn> : null}>
      <div className="w2">
        <div className="stack">
          {left.length || s.hold ? (
            <div className="card">{s.hold > 0 && <div className="od-busy"><span className="spin" /><span className="grow"><b>{s.hold} parcels are still being booked</b> by {holder(app)}. They join this list.</span><Link onClick={() => { const h = s.hold; finishHold(app.store); app.toast(`All ${h} are booked and wait for a sheet`); }}>Look again</Link></div>}{left.map(([k, q]) => (
              <div className="li" key={k} style={{ minHeight: 76 }}>
                <Courier k={k} big /><span className="grow"><span className="code" style={{ fontSize: 36 }}>{q}</span> <span className="muted">{q === 1 ? 'parcel' : 'parcels'}</span></span>
                <Btn size="sm" busy={busy[k]} onClick={() => make([[k, q]])}>{busy[k] ? 'Making' : 'Make sheet'}</Btn>
              </div>
            ))}</div>
          ) : <Empty icon={CheckCheck} title="All parcels are on a sheet">New bookings show up here.</Empty>}
          <Note>Trax and M&P come at 5 pm. Everything booked before 4:30 pm goes today.</Note>
        </div>
        <div className="stack">
          <Card title="Made today and yesterday" pad={false} link={<Link onClick={() => app.open(<BringSheet />)}>Bring in</Link>}>
            {badN > 0 && <Row wrap lead={<Courier k={bad.courier} />} title={<span className="c-stop">The sheet for {badN} was not made</span>} sub={`${bad.why}, ${bad.at.toLowerCase()}. The parcels still wait.`} trail={<Btn size="sm" busy={busy[bad.courier]} onClick={() => make([[bad.courier, badN]])}>Try again</Btn>} still />}
            {s.sheets.map((x) => <Row key={x.id} lead={<Courier k={x.courier} />} title={<><span className="code" style={{ fontSize: 22 }}>{x.n}</span> {x.n === 1 ? 'parcel' : 'parcels'}</>} sub={again === x.id ? 'Building it again' : `${x.at} · ${x.by}${x.again ? ', built again' : ''}`} trail={<span className="row" style={{ marginRight: -8 }}><Btn size="sm" busy={again === x.id} onClick={() => app.open(<PapersSheet s={x} />)}>Papers</Btn><IconBtn sm icon={MoreVertical} label={`More for sheet ${x.id}`} onClick={() => sheetMenu(x)} /></span>} still />)}
          </Card>
        </div>
      </div>
    </Screen>
  );
}

/** A sheet somebody made on the courier's own website. */
function BringSheet() {
  const app = useApp();
  const s = useShop();
  const [k, setK] = useState('leopards'); const [v, set] = useState('');
  const no = v.trim().toUpperCase(); const twice = s.sheets.some((x) => x.id === no);
  return (
    <Sheet title="Bring in a sheet" sub="One you made on the courier’s own website" foot={<Btn kind="go" full disabled={no.length < 4 || twice} onClick={() => { app.store.set((x) => ({ sheets: [{ id: no, courier: k, n: 18, at: 'Just now', by: app.me.who }, ...x.sheets] })); app.close(); app.toast(`Sheet ${no} is here, with 18 parcels`); }}>{twice ? 'This one is already here' : no.length < 4 ? 'Type the sheet number' : `Bring in ${no}`}</Btn>}>
      <div><span className="lbl">Courier</span><div className="row wrap g8">{['leopards', 'tcs', 'postex', 'trax', 'mnp'].map((x) => <Chip key={x} on={k === x} onClick={() => setK(x)}>{COURIERS[x].name}</Chip>)}</div></div>
      <Field label="Sheet number" value={v} onChange={set} placeholder="8208822" hint="It stands at the top of the courier’s paper." />
    </Sheet>
  );
}

/* ------------------------------------------------------------------ pack */
const QUEUE = [
  { id: '61634', city: 'LHE', name: 'Rida S.', courier: 'leopards', items: [['mug', 4]] },
  { id: '61625', city: 'KHI', name: 'Yasir D.', courier: 'tcs', items: [['shawl', 1], ['candle', 1]] },
  { id: '61620', city: 'MUX', name: 'Bushra E.', courier: 'postex', items: [['candle', 3]] },
  { id: '61629', city: 'ISB', name: 'Amna Z.', courier: 'tcs', items: [['lamp', 1]] },
];
const PACKED = { 61612: { name: 'Faiza H.', city: 'LHE', courier: 'leopards', by: 'Tariq', at: '11:20' }, 61607: { name: 'Jawad E.', city: 'ISB', courier: 'tcs', by: 'Shazia', at: '10:52' } };
export function Pack({ open: o0 }) {
  const app = useApp();
  const s = useShop();
  const [i, setI] = useState(o0 ? 1 : -1);
  const [got, setGot] = useState(o0 ? { shawl: true } : {});
  const [state, setState] = useState('idle');
  const [ans, setAns] = useState(null);
  const nth = useRef(0); const box = useRef(null);
  useEffect(() => { const el = box.current?.closest('[data-scroll]'); if (el) el.scrollTop = 0; }, [ans]);
  const o = i >= 0 ? QUEUE[i % QUEUE.length] : null;
  const t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  const flash = (x) => { setState(x); clearTimeout(t.current); t.current = setTimeout(() => setState('idle'), 900); };
  const scan = () => {
    if (o) { const next = o.items.find(([p]) => !got[p]); if (next) { setGot({ ...got, [next[0]]: true }); flash('good'); } return; }
    nth.current += 1;
    if (nth.current % 3 === 2) look('61612'); else if (nth.current % 3 === 0) look(notYet()); else { setAns(null); setI(0); setGot({}); flash('good'); }
  };
  const notYet = () => s.orders.find((x) => x.lane === 'book' && !x.lock)?.id || '61712';
  /* Every number gets one of four answers: pack it, packed already, not booked yet, unknown. */
  const look = (v) => {
    const id = v.replace(/\D/g, ''); const q = QUEUE.findIndex((x) => x.id === id); const x = s.orders.find((y) => y.id === id || (y.track && y.track === v.trim().toUpperCase()));
    setGot({});
    if (q >= 0 && !ours[id]) { setAns(null); setI(q); flash('good'); return; }
    setI(-1);
    if (PACKED[id] || ours[id]) { setAns({ k: 'wait', id, ...(PACKED[id] || ours[id]) }); setState('again'); } else if (x && !x.track && ['confirm', 'book', 'problem'].includes(x.lane)) { setAns({ k: 'stop', id, name: x.name, city: x.city, confirm: x.lane === 'confirm' }); setState('wrong'); } else { setAns({ k: 'stop', id: v, none: true, track: x?.track }); setState('wrong'); }
    clearTimeout(t.current);
  };
  const [ours, setOurs] = useState({});
  const next = () => { setAns(null); setState('idle'); };
  const all = o && o.items.every(([p]) => got[p]);
  const done = () => { app.store.set((x) => ({ packed: x.packed + 1, toPack: Math.max(0, x.toPack - 1) })); flash('good'); const was = o; setOurs({ ...ours, [o.id]: { name: o.name, city: o.city, courier: o.courier, by: app.me.who, at: '12:40' } }); setI(i + 1); setGot({}); app.toast(`#${was.id} packed`, { undo: () => { app.store.set((x) => ({ packed: x.packed - 1, toPack: x.toPack + 1 })); setOurs((y) => ({ ...y, [was.id]: undefined })); setI(i); } }); };
  const total = s.packed + s.toPack;
  return (
    <Screen head="orders" flush actions={<IconBtn icon={Keyboard} label="Type a number" onClick={() => app.open(<TypeSheet onGo={look} />)} />}
      foot={ans ? <Btn kind="ink" full icon={ScanLine} onClick={next}>Scan the next parcel</Btn> : o ? <div className="row g8"><Btn onClick={() => { setI(-1); setGot({}); }}>Skip</Btn><Btn kind="go" grow disabled={!all} icon={CheckCheck} onClick={done}>{all ? 'Packed, next parcel' : `${o.items.filter(([p]) => got[p]).length} of ${o.items.length} in the box`}</Btn></div> : null}>
      <div className="packg">
        <Viewfinder h={app.wide ? 420 : o || ans ? 190 : 330} state={state} onScan={scan} label={ans ? (ans.k === 'wait' ? 'Packed already' : 'Do not pack this') : state === 'good' ? (o ? 'Right item' : 'Found') : o ? 'Scan the next item' : 'Tap to scan a label'} />
        <div className="packr">
          {ans && <div ref={box} className={`od-ans ${ans.k}`} role="status">
            <div className="row g12 top">{ans.city && <Code size={44}>{ans.city}</Code>}<div className="grow"><h2>{ans.k === 'wait' ? `Already packed by ${ans.by} at ${ans.at}` : ans.none ? (ans.track ? 'This parcel has left already' : 'No parcel has this number') : 'Not booked yet'}</h2>
              <p>{ans.none ? (ans.track ? 'It is with the courier. Ask the dispatch lead.' : 'Look at the label again, or type the order number.') : <><b>#{ans.id} · {ans.name}</b><br />{ans.k === 'wait' ? `Put it on the ${COURIERS[ans.courier].name} pile.` : ans.confirm ? 'The customer has not said yes. Put the box aside.' : 'It has no courier label. Put the box aside and ask for the booking.'}</>}</p></div></div>
            {ans.k === 'stop' && !ans.none && <Btn size="sm" onClick={() => { app.toast(`Bilal knows that #${ans.id} waits on your table`); next(); }}>{ans.confirm ? 'Tell the order desk' : 'Ask Bilal to book it'}</Btn>}
          </div>}
          <div className="row g16" style={{ padding: '14px 16px 4px' }}><Ring v={Math.round((s.packed / total) * 100)} size={62}>{s.packed}</Ring><span className="grow"><b className="b8 t-lg">{s.packed} packed today</b><br /><span className="muted">{s.toPack} left for the 5 pm pickup</span></span></div>
          {o ? (
            <div style={{ padding: '8px 12px 14px' }}>
              <Slip solo>
                <span className="row g12"><Code size={46}>{o.city}</Code><span className="grow"><Code size={26}>#{o.id}</Code><span className="muted" style={{ display: 'block' }}>{o.name}</span></span><Courier k={o.courier} big /></span>
              </Slip>
              <div className="card mt12">{o.items.map(([p, q]) => { const x = prod(p); return (
                <button type="button" key={p} className="li" style={{ minHeight: 88, opacity: got[p] ? 0.62 : 1 }} onClick={() => setGot({ ...got, [p]: !got[p] })}>
                  <Thumb p={x} size={64} /><span className="grow"><span className="li-t" style={{ fontSize: 18 }}>{x.title}</span><span className="li-s" style={{ display: 'block' }}>{x.variant} · shelf <b style={{ color: 'var(--ink)' }}>{x.shelf}</b></span></span>
                  <span className="code" style={{ fontSize: 40 }}>{q}</span><span className={`ck ${got[p] ? 'on' : ''}`} style={{ width: 34, height: 34 }}><Check size={22} strokeWidth={3.4} /></span>
                </button>
              ); })}</div>
            </div>
          ) : (
            <div style={{ padding: '8px 12px 16px' }}>
              <Card title="Next on the table" pad={false}>{QUEUE.map((x, k) => !ours[x.id] && <Row key={x.id} lead={<City c={x.city} size={30} />} title={<>#{x.id} · {x.name}</>} sub={x.items.map(([p, q]) => `${q} × ${prod(p).title}`).join(', ')} trail={<Courier k={x.courier} />} onClick={() => { next(); setI(k); setGot({}); }} />)}</Card>
              <AlsoSee items={[['Scan one that is packed already', () => look('61612')], ['Scan one that is not booked', () => look(notYet())]]} />
            </div>
          )}
        </div>
      </div>
    </Screen>
  );
}
function TypeSheet({ onGo }) {
  const app = useApp();
  const [v, set] = useState('');
  return <Sheet title="Type a number" foot={<Btn kind="ink" full disabled={!v} onClick={() => { app.close(); onGo(v); }}>Find it</Btn>}><Field label="Order or tracking number" value={v} onChange={set} placeholder="61634" mode="numeric" hint="A scanner plugged into a laptop types here on its own." /></Sheet>;
}

/* --------------------------------------------------------------- returns */
const SCAN = [
  { t: 'LE7740216120', o: '61402', name: 'Asma L.', c: 'leopards', items: [['shawl', 1]], why: 'Refused at the door' },
  { t: 'PX2290455120', o: '61502', name: 'Sobia N.', c: 'postex', items: [['kurta', 1]], why: 'Refused at the door' },
  { t: 'LE7740216488', o: '61433', name: 'Moiz A.', c: 'leopards', items: [['mug', 2], ['soap', 1]], why: 'Nobody home, 3 tries' },
  { t: 'TX501881977', o: '61398', name: 'Laiba K.', c: 'trax', items: [['cushion', 2]], why: 'Wrong address' },
  { t: 'LE7740216120', again: true },
  { t: '779014460702', bad: 'Delivered to Adnan Q. today. This is not a return.' },
  { t: '779014460655', o: '61390', name: 'Ehsan J.', c: 'tcs', items: [['throw', 1]], why: 'Refused at the door' },
  { t: 'TX501881950', o: '61377', name: 'Uzma H.', c: 'trax', items: [['pyjama', 2]], why: 'Nobody home, 3 tries' },
];
const FORCED = { bad: undefined, o: '61488', name: 'Adnan Q.', c: 'tcs', items: [['lamp', 1]], why: 'Received by the owner' };
export function ReturnsScan({ n: n0 = 0 }) {
  const app = useApp();
  const [n, setN] = useState(n0);
  const [state, setState] = useState(n0 ? 'wrong' : 'idle');
  const [day, setDay] = useState('today');
  const t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  const [anyway, setAnyway] = useState({}); const [free, setFree] = useState({});
  const seen = Array.from({ length: n }, (_, i) => { const x = SCAN[i % SCAN.length]; return { ...x, ...(x.bad && anyway[i] ? FORCED : null), k: i }; }).reverse();
  const good = seen.filter((x) => x.o);
  const scan = () => { const x = SCAN[n % SCAN.length]; setN(n + 1); setState(x.again ? 'again' : x.bad ? 'wrong' : 'good'); clearTimeout(t.current); t.current = setTimeout(() => setState('idle'), 1300); };
  const last = seen[0];
  const label = state === 'good' ? `#${last?.o} · ${last?.name}` : state === 'again' ? 'Already on the list' : state === 'wrong' ? 'Not a return' : 'Tap to scan a parcel';
  const units = good.reduce((a, x) => a + x.items.reduce((b, [, q]) => b + q, 0), 0);
  return (
    <Screen title="Receive returns" sub="Scan the courier label on each parcel" flush actions={<IconBtn icon={Keyboard} label="Type a number" onClick={() => app.open(<TypeSheet onGo={scan} />)} />}
      foot={<Btn kind="go" full disabled={!good.length} icon={Undo2} onClick={() => app.open(<ReceivedSheet n={good.length} units={units} items={good} free={free} setFree={setFree} />)}>{good.length ? `Receive ${good.length} return${good.length > 1 ? 's' : ''}` : 'Scan the first parcel'}</Btn>}>
      <div className="packg">
        <Viewfinder h={app.wide ? 420 : 262} state={state} label={label} onScan={scan} />
        <div className="packr">
          <div className="row between" style={{ padding: '12px 16px 8px' }}><span><span className="code" style={{ fontSize: 44 }}>{good.length}</span> <b className="b7 t-lg">scanned</b></span>
            <Pick label="Came back" title="When did they come back?" value={day} onChange={setDay} options={[{ id: 'today', label: 'Came back today' }, { id: 'y', label: 'Came back yesterday' }, { id: 'p', label: 'Pick a day' }]} /></div>
          {!seen.length && <div style={{ padding: '0 12px' }}><Note>Only parcels on their way back are accepted. A wrong one turns red and is left out.</Note></div>}
          <div className="col">{seen.map((x) => (
            <div key={x.k} className="li" style={{ minHeight: 72, background: x.bad ? 'var(--stop-tint)' : x.again ? 'var(--wait-tint)' : 'var(--paper)' }}>
              <span className={`scdot ${x.bad ? 'stop' : x.again ? 'wait' : 'go'}`}>{x.bad ? <AlertTriangle size={20} /> : x.again ? <RotateCcw size={19} /> : <Check size={21} strokeWidth={3.2} />}</span>
              <span className="grow"><span className="li-t" style={{ display: 'block' }}>{x.o ? <>#{x.o} · {x.name}</> : x.bad ? 'Not a return' : 'Scanned twice'}</span><span className="li-s" style={{ display: 'block', color: x.o ? undefined : 'var(--ink)' }}>{x.o ? `${x.items.map(([p, q]) => `${q} × ${prod(p).title}`).join(', ')} · ${x.why}` : x.bad || 'Counted once.'}</span>
                {x.bad && app.role === 'owner' && <Btn size="sm" className="mt8" onClick={() => app.open(<ConfirmSheet title="Receive it anyway?" yes="Receive it anyway" no="Leave it out" onYes={() => { setAnyway({ ...anyway, [x.k]: true }); app.toast('#61488 is on the list of returns'); }}>#61488 was delivered to Adnan Q. today at 11:20 and he paid Rs 6,150. If you receive it, the order counts as a return and is cancelled. You have to give the money back yourself.</ConfirmSheet>)}>Receive anyway</Btn>}</span>
              {x.c && <Courier k={x.c} />}
            </div>
          ))}</div>
        </div>
      </div>
    </Screen>
  );
}
function ReceivedSheet({ n, units, items, free: f0, setFree }) {
  const app = useApp();
  const by = {}; const [free, set] = useState(f0);
  const flip = (x) => { const v = { ...free, [x.o]: !free[x.o] }; set(v); setFree(v); };
  const blocked = items.filter((x) => !free[x.o]).length;
  items.forEach((x) => x.items.forEach(([p, q]) => { by[p] = (by[p] || 0) + q; }));
  return (
    <Sheet title={`${n} return${n === 1 ? '' : 's'} received`} sub="Orders are cancelled, the items are back in stock" onClose={() => { app.close(); app.go('returns'); }}
      foot={<><Btn grow icon={Printer} onClick={() => app.note('Shelf list')}>Shelf list</Btn><Btn grow kind="ink" onClick={() => { app.close(); app.go('returns'); }}>Done</Btn></>} flush>
      <div style={{ padding: '2px 18px 8px' }}><b className="b7">Put {units} item{units === 1 ? '' : 's'} back on the shelves</b></div>
      {Object.entries(by).sort((a, b) => prod(a[0]).shelf.localeCompare(prod(b[0]).shelf)).map(([p, q]) => { const x = prod(p); return <Row key={p} lead={<Thumb p={x} size={44} />} title={x.title} sub={x.variant} trail={<span className="row g16"><span className="code" style={{ fontSize: 26 }}>{q}</span><Code size={30}>{x.shelf}</Code></span>} still />; })}
      <div className="od-mh"><b>{blocked ? `${blocked} customer${blocked === 1 ? ' is' : 's are'} blocked now` : 'Nobody is blocked'}</b><p className="t-sm muted" style={{ fontWeight: 400 }}>They are on the black list. Their next order warns you before you book it.</p></div>
      {items.map((x) => <Row key={x.k} title={x.name} sub={free[x.o] ? 'Not blocked' : x.why} trail={<Btn size="sm" aria-label={`${free[x.o] ? 'Block' : 'Do not block'} ${x.name}`} onClick={() => flip(x)}>{free[x.o] ? 'Block' : 'Do not block'}</Btn>} still />)}
    </Sheet>
  );
}
const DAYS = [['Today', 11, 9, 41200], ['Tue 15 Dec', 23, 19, 88450], ['Mon 14 Dec', 31, 27, 121900], ['Sat 12 Dec', 18, 16, 69300], ['Fri 11 Dec', 26, 22, 97150]];
export function Returns() {
  const app = useApp();
  return (
    <Screen head="orders" actions={<IconBtn icon={ScanLine} label="Scan" to="returns-scan" />} foot={<Btn kind="go" full icon={ScanLine} to="returns-scan">Scan returns</Btn>}>
      <div className="w21">
        <div className="stack">
          <Card><div className="row g20 top"><span className="grow"><span className="muted t-sm b6">On their way back to you</span><br /><span className="code" style={{ fontSize: 48 }}>64</span></span><span className="grow"><span className="muted t-sm b6">Longer than 10 days</span><br /><span className="code c-stop" style={{ fontSize: 48 }}>9</span></span></div>
            <p className="mt8">Leopards holds 6 of the 9. Ask them before you pay the next bill.</p><div className="row g8 mt12"><Btn size="sm" grow onClick={() => app.note('List of late returns')}>See the 9</Btn><Btn size="sm" grow onClick={() => app.toast('Message to Leopards copied')}>Copy message</Btn></div></Card>
          <Card title="Received" pad={false} link={<Link icon={FileText} onClick={() => app.note('Returns sheet')}>Sheet</Link>}>
            {DAYS.map(([d, n, u, v]) => <Row key={d} title={d} sub={`${u} items back on the shelf`} trail={<span className="r"><span className="code" style={{ fontSize: 26 }}>{n}</span><span className="t-sm muted" style={{ display: 'block' }}>Rs {fmt(v)}</span></span>} onClick={() => app.open(<DaySheet d={d} n={n} />)} />)}
          </Card>
        </div>
        <Card title="Why they came back" sub="Last 30 days">
          {[['Refused at the door', 41], ['Nobody home', 27], ['Phone off', 18], ['Wrong address', 9], ['Changed mind', 5]].map(([l, v]) => <div key={l} style={{ padding: '7px 0' }}><div className="row between" style={{ marginBottom: 5 }}><span>{l}</span><span className="code" style={{ fontSize: 20 }}>{v}%</span></div><Meter v={v * 2} /></div>)}
        </Card>
      </div>
    </Screen>
  );
}
function DaySheet({ d, n }) {
  const app = useApp();
  return <Sheet title={d} sub={`${n} parcels received`} flush foot={<><Btn grow icon={FileText} onClick={() => app.note('PDF')}>PDF</Btn><Btn grow onClick={() => app.note('CSV')}>CSV</Btn></>}>{SCAN.filter((x) => x.o).map((x) => <Row key={x.t + x.o} lead={<Courier k={x.c} />} title={<>#{x.o} · {x.name}</>} sub={`${x.items.map(([p, q]) => `${q} × ${prod(p).title}`).join(', ')} · ${x.why}`} still />)}</Sheet>;
}
