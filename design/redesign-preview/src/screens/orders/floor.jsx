/* The warehouse: load sheets, packing, receiving returns. Big targets, two
   facts per card, and every scan answers in colour and in words. */
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCheck, ClipboardList, FileText, Keyboard, Package, Printer, RotateCcw, ScanLine, Tags, Truck, Undo2 } from 'lucide-react';
import { Barcode, Btn, Card, Chips, City, Code, Collect, Courier, DataList, Empty, Field, IconBtn, Link, Meter, Money, Note, Pick, Ring, Row, Screen, Sec, Sheet, Slip, Tag, Thumb, Tick, Viewfinder, fmt, useApp, useShop } from '../../kit/index.jsx';
import { CITY, COURIERS, PRODUCTS, due, lane, patchOrder, prod } from '../../data/shop.js';

/* ----------------------------------------------------------- load sheets */
const WAIT = [['leopards', 15], ['tcs', 11], ['postex', 8], ['trax', 3], ['mnp', 1]];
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
  const [made, setMade] = useState({});
  const [busy, setBusy] = useState({});
  const n = lane(s, 'dispatch');
  const make = (list) => list.forEach(([k, q], i) => {
    setBusy((b) => ({ ...b, [k]: true }));
    setTimeout(() => {
      setBusy((b) => ({ ...b, [k]: false })); setMade((m) => ({ ...m, [k]: true }));
      app.store.set((x) => ({
        sheets: [{ id: `S-${2292 + i}`, courier: k, n: q, at: 'Just now', by: app.me.who }, ...x.sheets],
        orders: x.orders.map((o) => (o.lane === 'dispatch' && o.courier === k ? { ...o, lane: 'way', scan: 'Handed to the courier' } : o)),
        more: { ...x.more, dispatch: Math.max(0, x.more.dispatch - (q - x.orders.filter((o) => o.lane === 'dispatch' && o.courier === k).length)), way: x.more.way + q - x.orders.filter((o) => o.lane === 'dispatch' && o.courier === k).length },
      }));
      if (list.length === 1) app.toast(`Load sheet for ${COURIERS[k].name} is ready`);
      else if (i === list.length - 1) app.toast(`${list.length} load sheets are ready`);
    }, app.still ? 0 : 900 + i * 600);
  });
  const left = WAIT.filter(([k]) => !made[k]);
  return (
    <Screen title="Load sheets" sub={`${n} parcels wait for a sheet`} foot={left.length ? <Btn kind="go" full icon={FileText} busy={Object.values(busy).some(Boolean)} onClick={() => make(left)}>{left.length === 1 ? `Make the sheet for ${COURIERS[left[0][0]].name}` : `Make all ${left.length} load sheets`}</Btn> : null}>
      <div className="w2">
        <div className="stack">
          {left.length ? (
            <div className="card">{left.map(([k, q]) => (
              <div className="li" key={k} style={{ minHeight: 76 }}>
                <Courier k={k} big /><span className="grow"><span className="code" style={{ fontSize: 36 }}>{q}</span> <span className="muted">parcels</span></span>
                <Btn size="sm" busy={busy[k]} onClick={() => make([[k, q]])}>{busy[k] ? 'Making' : 'Make sheet'}</Btn>
              </div>
            ))}</div>
          ) : <Empty icon={CheckCheck} title="All parcels are on a sheet">New bookings show up here.</Empty>}
          <Note>Trax and M&P come at 5 pm. Everything booked before 4:30 pm goes today.</Note>
        </div>
        <div className="stack">
          <Card title="Made today and yesterday" pad={false} link={<Link onClick={() => app.note('Load sheet from the courier portal')}>Import</Link>}>
            {s.sheets.map((x) => <Row key={x.id} lead={<Courier k={x.courier} />} title={<><span className="code" style={{ fontSize: 22 }}>{x.n}</span> parcels</>} sub={`${x.at} · ${x.by}`} trail={<Btn size="sm" icon={Printer} onClick={() => app.open(<PapersSheet s={x} />)}>Papers</Btn>} still />)}
          </Card>
        </div>
      </div>
    </Screen>
  );
}

/* ------------------------------------------------------------------ pack */
const QUEUE = [
  { id: '61634', city: 'LHE', name: 'Rida S.', courier: 'leopards', items: [['mug', 4]] },
  { id: '61625', city: 'KHI', name: 'Yasir D.', courier: 'tcs', items: [['shawl', 1], ['candle', 1]] },
  { id: '61620', city: 'MUX', name: 'Bushra E.', courier: 'postex', items: [['candle', 3]] },
  { id: '61629', city: 'ISB', name: 'Amna Z.', courier: 'tcs', items: [['lamp', 1]] },
];
export function Pack({ open: o0 }) {
  const app = useApp();
  const s = useShop();
  const [i, setI] = useState(o0 ? 1 : -1);
  const [got, setGot] = useState(o0 ? { shawl: true } : {});
  const [state, setState] = useState('idle');
  const o = i >= 0 ? QUEUE[i % QUEUE.length] : null;
  const t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  const flash = (x) => { setState(x); clearTimeout(t.current); t.current = setTimeout(() => setState('idle'), 900); };
  const scan = () => {
    if (o) { const next = o.items.find(([p]) => !got[p]); if (next) { setGot({ ...got, [next[0]]: true }); flash('good'); } return; }
    setI((x) => x + 1 + (x < 0 ? 0 : 0)); setGot({}); flash('good');
  };
  const all = o && o.items.every(([p]) => got[p]);
  const done = () => { app.store.set((x) => ({ packed: x.packed + 1, toPack: Math.max(0, x.toPack - 1) })); flash('good'); const id = o.id; setI(i + 1); setGot({}); app.toast(`#${id} packed`, { undo: () => {} }); };
  const total = s.packed + s.toPack;
  return (
    <Screen head="orders" flush actions={<IconBtn icon={Keyboard} label="Type a number" onClick={() => app.open(<TypeSheet onGo={scan} />)} />}
      foot={o ? <div className="row g8"><Btn onClick={() => { setI(-1); setGot({}); }}>Skip</Btn><Btn kind="go" grow disabled={!all} icon={CheckCheck} onClick={done}>{all ? 'Packed, next parcel' : `${o.items.filter(([p]) => got[p]).length} of ${o.items.length} in the box`}</Btn></div> : null}>
      <div className="packg">
        <Viewfinder h={app.wide ? 420 : o ? 190 : 330} state={state} onScan={scan} label={state === 'good' ? (o ? 'Right item' : 'Found') : o ? 'Scan the next item' : 'Tap to scan a label'} />
        <div className="packr">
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
              <Card title="Next on the table" pad={false}>{QUEUE.map((x, k) => <Row key={x.id} lead={<City c={x.city} size={30} />} title={<>#{x.id} · {x.name}</>} sub={x.items.map(([p, q]) => `${q} × ${prod(p).title}`).join(', ')} trail={<Courier k={x.courier} />} onClick={() => { setI(k); setGot({}); }} />)}</Card>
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
  return <Sheet title="Type a number" foot={<Btn kind="ink" full disabled={!v} onClick={() => { app.close(); onGo(); }}>Find it</Btn>}><Field label="Order or tracking number" value={v} onChange={set} placeholder="61634" mode="numeric" hint="A scanner plugged into a laptop types here on its own." /></Sheet>;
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
export function ReturnsScan({ n: n0 = 0 }) {
  const app = useApp();
  const [n, setN] = useState(n0);
  const [state, setState] = useState(n0 ? 'wrong' : 'idle');
  const [day, setDay] = useState('today');
  const t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  const seen = Array.from({ length: n }, (_, i) => ({ ...SCAN[i % SCAN.length], k: i })).reverse();
  const good = seen.filter((x) => x.o);
  const scan = () => { const x = SCAN[n % SCAN.length]; setN(n + 1); setState(x.again ? 'again' : x.bad ? 'wrong' : 'good'); clearTimeout(t.current); t.current = setTimeout(() => setState('idle'), 1300); };
  const last = seen[0];
  const label = state === 'good' ? `#${last?.o} · ${last?.name}` : state === 'again' ? 'Already on the list' : state === 'wrong' ? 'Not a return' : 'Tap to scan a parcel';
  const units = good.reduce((a, x) => a + x.items.reduce((b, [, q]) => b + q, 0), 0);
  return (
    <Screen title="Receive returns" sub="Scan the courier label on each parcel" flush actions={<IconBtn icon={Keyboard} label="Type a number" onClick={() => app.open(<TypeSheet onGo={scan} />)} />}
      foot={<Btn kind="go" full disabled={!good.length} icon={Undo2} onClick={() => app.open(<ReceivedSheet n={good.length} units={units} items={good} />)}>{good.length ? `Receive ${good.length} return${good.length > 1 ? 's' : ''}` : 'Scan the first parcel'}</Btn>}>
      <div className="packg">
        <Viewfinder h={app.wide ? 420 : 262} state={state} label={label} onScan={scan} />
        <div className="packr">
          <div className="row between" style={{ padding: '12px 16px 8px' }}><span><span className="code" style={{ fontSize: 44 }}>{good.length}</span> <b className="b7 t-lg">scanned</b></span>
            <Pick label="Came back" title="When did they come back?" value={day} onChange={setDay} options={[{ id: 'today', label: 'Came back today' }, { id: 'y', label: 'Came back yesterday' }, { id: 'p', label: 'Pick a day' }]} /></div>
          {!seen.length && <div style={{ padding: '0 12px' }}><Note>Only parcels on their way back are accepted. A wrong one turns red and is left out.</Note></div>}
          <div className="col">{seen.map((x) => (
            <div key={x.k} className="li" style={{ minHeight: 72, background: x.bad ? 'var(--stop-tint)' : x.again ? 'var(--wait-tint)' : 'var(--paper)' }}>
              <span className={`scdot ${x.bad ? 'stop' : x.again ? 'wait' : 'go'}`}>{x.bad ? <AlertTriangle size={20} /> : x.again ? <RotateCcw size={19} /> : <Check size={21} strokeWidth={3.2} />}</span>
              <span className="grow"><span className="li-t" style={{ display: 'block' }}>{x.o ? <>#{x.o} · {x.name}</> : x.bad ? 'Not a return' : 'Scanned twice'}</span><span className="li-s" style={{ display: 'block', color: x.o ? undefined : 'var(--ink)' }}>{x.o ? `${x.items.map(([p, q]) => `${q} × ${prod(p).title}`).join(', ')} · ${x.why}` : x.bad || 'Counted once.'}</span></span>
              {x.c && <Courier k={x.c} />}
            </div>
          ))}</div>
        </div>
      </div>
    </Screen>
  );
}
function ReceivedSheet({ n, units, items }) {
  const app = useApp();
  const by = {};
  items.forEach((x) => x.items.forEach(([p, q]) => { by[p] = (by[p] || 0) + q; }));
  return (
    <Sheet title={`${n} returns received`} sub="Orders are cancelled, the items are back in stock" onClose={() => { app.close(); app.go('returns'); }}
      foot={<><Btn grow icon={Printer} onClick={() => app.note('Shelf list')}>Shelf list</Btn><Btn grow kind="ink" onClick={() => { app.close(); app.go('returns'); }}>Done</Btn></>} flush>
      <div style={{ padding: '2px 18px 8px' }}><b className="b7">Put {units} items back on the shelves</b></div>
      {Object.entries(by).sort((a, b) => prod(a[0]).shelf.localeCompare(prod(b[0]).shelf)).map(([p, q]) => { const x = prod(p); return <Row key={p} lead={<Thumb p={x} size={44} />} title={x.title} sub={x.variant} trail={<span className="row g16"><span className="code" style={{ fontSize: 26 }}>{q}</span><Code size={30}>{x.shelf}</Code></span>} still />; })}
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
