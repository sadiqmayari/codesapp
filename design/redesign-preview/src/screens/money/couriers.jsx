/* Who holds your cash, how old it is, and the parcels behind each number. */
import { useState } from 'react';
import { ArrowDownUp, CheckCheck, ChevronDown, ChevronRight, Download, History, MoreVertical, PackageCheck, Search as SearchIcon, Upload, X } from 'lucide-react';
import { ActionSheet, Btn, Card, Chips, City, ConfirmSheet, Courier, Empty, IconBtn, Money, Note, Screen, Search, Tag, Tick, fmt, short, useApp } from '../../kit/index.jsx';
import { COURIERS } from '../../data/shop.js';
import { BANDS, bandOf, dayAgo, owedNow } from './data.js';
import { statementsNow, useMoney } from './state.js';
import { AGE, AgeBar, Days, MessageSheet, ParcelSheet, askText, swatch } from './parts.jsx';

/** The one thing worth knowing about a courier today. [tone, text] */
function matter(r, st) {
  if (st) return ['', st.wrong ? `${st.wrong} of ${st.n} on the statement do not match` : `All ${st.n} on the statement match`];
  if (r.ages[3]) return ['stop', `Rs ${fmt(r.ages[3])} is over 60 days old`];
  if (r.missed) return ['stop', `Payday was ${r.missed}. Nothing came`];
  return ['', 'Nothing is late'];
}

/* ------------------------------------------------------------ all couriers */
export function CourierCash() {
  const app = useApp();
  const { s, m } = useMoney();
  const now = owedNow(s, m); const st = statementsNow(s, m).filter((x) => x.st === 'new');
  const rows = now.rows.filter((r) => r.owed > 0); const none = now.rows.filter((r) => !r.owed);
  const [k, setK] = useState('leopards'); const [all, setAll] = useState(false);
  const max = Math.max(...rows.map((r) => r.owed)); const cur = rows.find((r) => r.k === k) || rows[0];
  const stOf = (id) => st.find((x) => x.courier === id && x.id !== 'leo4');
  const off = Object.keys(COURIERS).filter((x) => COURIERS[x].off);
  const paying = none.filter((r) => r.checked);
  const top = (
    <section className="card mny-top">
      <div className="grow"><span className="b6 muted">Couriers hold</span><div className="hero"><small>Rs</small>{fmt(now.total)}</div>
        <p className="t-md">for {fmt(now.parcels)} delivered parcels. Rs {fmt(now.ages[3])} of it is over 60 days old.</p></div>
      <div className="mny-top-b"><AgeBar ages={now.ages} h={24} /><div className="mny-leg">{BANDS.map((b, i) => <span key={b.label}><i className="mny-sw" style={{ background: AGE[i] }} /><em>{i ? b.s : 'Days: 0 to 15'}</em><b className="code">{short(now.ages[i])}</b></span>)}</div></div>
    </section>
  );
  const fold = (
    <Card pad={false}>
      <button type="button" className="li" aria-expanded={all} onClick={() => setAll(!all)}><PackageCheck size={22} className="muted" /><span className="grow b6">{none.length + off.length} couriers owe nothing</span><ChevronDown size={20} className="muted" style={{ transform: all ? 'rotate(180deg)' : '' }} /></button>
      {all && [...none.map((r) => [r.k, r.checked ? `Checked, pays ${r.next}` : 'All paid']), ...off.map((x) => [x, 'Not connected'])].map(([x, t]) => <div key={x} className="li li-sep"><Courier k={x} /><span className="grow b6">{COURIERS[x].name}</span><span className="muted t-sm">{t}</span></div>)}
    </Card>
  );
  const acts = <IconBtn icon={SearchIcon} label="Find an order" to="search" />;
  const foot = <Btn kind="go" full icon={Upload} to="statement-upload">Add a courier statement</Btn>;
  const tomorrow = paying.length > 0 && <Note tone="go"><b>Checked.</b> {paying.map((r) => COURIERS[r.k].name).join(' and ')} {paying.length > 1 ? 'pay' : 'pays'} on {paying[0].next}.</Note>;

  if (app.wide) return (
    <Screen head="money" actions={acts} foot={foot} aside={cur && <aside className="opane mny-pane"><ParcelHead k={cur.k} r={cur} /><div className="opane-b"><Parcels k={cur.k} key={cur.k} pane /></div></aside>}>
      {top}{tomorrow}
      <Card pad={false}>
        <table className="tbl mny-ct">
          <thead><tr><th>Courier</th><th className="r">Owes</th><th>How old</th><th>Next payday</th></tr></thead>
          <tbody>{rows.map((r) => { const [tone, text] = matter(r, stOf(r.k)); return (
            <tr key={r.k} className="tap" aria-current={cur.k === r.k ? 'true' : undefined} onClick={() => setK(r.k)}>
              <td><Courier k={r.k} /></td>
              <td className="r"><Money v={r.owed} size={24} /><div className="t-sm muted nw">{r.parcels} parcels</div></td>
              <td className="mny-ct-b"><span className="row between"><AgeBar ages={r.ages} max={max} h={18} /><b className="t-sm nw b6">{r.oldest} days</b></span><div className={`t-sm ${tone ? `c-${tone} b6` : 'muted'}`}>{text}{stOf(r.k) && <button type="button" className="inl mny-in" onClick={(e) => { e.stopPropagation(); app.go('statement', { id: stOf(r.k).id }, { push: true }); }}>Open</button>}</div></td>
              <td className="nw"><b className="b6">{r.next}</b><div className="t-sm muted">{short(r.way[1])} on the way</div></td>
            </tr>
          ); })}</tbody>
        </table>
      </Card>
      {fold}
    </Screen>
  );
  return (
    <Screen head="money" actions={acts} foot={foot}>
      {top}{tomorrow}
      <Card pad={false} className="mny-cs">
        {rows.map((r) => { const x = stOf(r.k); const [tone, text] = matter(r, x); return (
          <div key={r.k} className="mny-c">
            <button type="button" onClick={() => app.go('courier-parcels', { k: r.k })}>
              <span className="row g8"><Courier k={r.k} /><span className="grow t-sm muted nw">{r.parcels} parcels<br />oldest {r.oldest} days</span><Money v={r.owed} size={27} /><ChevronRight size={20} className="chev" /></span>
              <AgeBar ages={r.ages} max={max} h={18} />
              {!x && <span className={`t-sm ${tone ? `c-${tone} b7` : 'muted'}`}>{text}{tone !== 'stop' || r.ages[3] ? <span className="muted b5">. Pays {r.next}</span> : null}</span>}
            </button>
            {x && <div className="row between mny-c-s"><span className="t-sm b6">{text}</span><Btn size="sm" to="statement" p={{ id: x.id }}>Check it</Btn></div>}
          </div>
        ); })}
      </Card>
      {fold}
    </Screen>
  );
}

/* ------------------------------------------------- parcels of one courier */
function ParcelHead({ k, r }) {
  return <div className="row g12 p16" style={{ paddingBottom: 6 }}><Courier k={k} big /><span className="grow"><b className="b8 t-lg" style={{ display: 'block' }}>{COURIERS[k].name}</b><span className="muted t-sm">{r.parcels} parcels, {short(r.way[1])} on the way</span></span><ParcelMenu k={k} r={r} /></div>;
}
function ParcelMenu({ k, r }) {
  const app = useApp(); const { put } = useMoney(); const c = COURIERS[k].name;
  const old = r.list.filter((x) => x.d > 15);
  return <IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title={c} items={[
    { label: 'Save the list for Excel', icon: Download, sub: `${r.parcels} parcels with tracking numbers`, onClick: () => app.toast(`${c}-parcels.csv saved`) },
    { label: 'All statements', icon: CheckCheck, sub: `From ${c} and the others`, to: 'statements' },
    old.length ? { label: 'Paid before you used CodesApp?', icon: History, sub: `Close all ${old.length} parcels older than 15 days`, onClick: () => app.open(<ConfirmSheet title={`Close ${old.length} old parcels?`} kind="ink" yes={`Close ${old.length} parcels`} onYes={() => { old.forEach((x) => put('paid', `${k}${x.id}`, 1)); app.toast(`${old.length} old parcels closed`, { undo: () => old.forEach((x) => put('paid', `${k}${x.id}`, 0)) }); }}>Use this once, when {c} paid you for them before CodesApp was counting. Rs {fmt(old.reduce((a, x) => a + x.v, 0))} leaves this list.</ConfirmSheet>) } : null,
  ]} />)} />;
}

/** The list itself: on a phone it fills the page, on a laptop the side pane. */
function Parcels({ k, pane, onFoot }) {
  const app = useApp();
  const { s, m, put } = useMoney();
  const r = owedNow(s, m).rows.find((x) => x.k === k); const c = COURIERS[k].name;
  const [band, setBand] = useState('all'); const [sel, setSel] = useState([]); const [sort, setSort] = useState('old'); const [q, setQ] = useState(null); const [n, setN] = useState(12);
  let list = r.list.filter((x) => (band === 'all' || bandOf(x.d) === band) && (!q || `${x.id} ${x.who} ${x.track}`.toLowerCase().includes(q.toLowerCase())));
  if (sort === 'high') list = [...list].sort((a, b) => b.v - a.v);
  const picked = r.list.filter((x) => sel.includes(x.id)); const sum = (a) => a.reduce((t, x) => t + x.v, 0);
  const flip = (id) => setSel((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const pay = (xs) => { xs.forEach((x) => put('paid', `${k}${x.id}`, 1)); setSel([]); app.toast(`${xs.length} marked as paid, Rs ${fmt(sum(xs))}`, { undo: () => xs.forEach((x) => put('paid', `${k}${x.id}`, 0)) }); };
  const ask = (xs) => app.open(<MessageSheet title={`Ask ${c}`} sub={`${xs.length} ${xs.length === 1 ? 'parcel' : 'parcels'}, Rs ${fmt(sum(xs))}`} text={askText(k, xs)} onCopy={() => { setSel([]); xs.forEach((x) => put('cases', `ask${x.id}`, 1)); app.toast(`Message to ${c} copied, with ${xs.length} tracking numbers`); }} />);
  const oldest = [3, 2, 1, 0].find((b) => r.ages[b] > 0); const late = r.list.filter((x) => bandOf(x.d) === oldest && !m.cases[`ask${x.id}`]);
  const foot = sel.length ? (
    <div className="row g8"><IconBtn icon={X} label="Clear selection" paper onClick={() => setSel([])} /><Btn grow onClick={() => ask(picked)}>Ask about {sel.length}</Btn><Btn grow kind="go" onClick={() => pay(picked)}>Mark {sel.length} as paid</Btn></div>
  ) : late.length ? <Btn full kind={pane ? 'ink' : 'go'} onClick={() => ask(late)}>Ask {c} about {late.length} {oldest > 1 ? 'old ' : ''}parcels</Btn> : null;
  const empty = <Empty icon={PackageCheck} title={`${c} owes nothing`} action={<Btn to="courier-cash">All couriers</Btn>}>{r.checked ? `The statement is checked. The money comes on ${r.next}.` : 'Delivered parcels show up here until the money arrives.'}</Empty>;
  if (!r.list.length) return onFoot ? onFoot(empty, null) : empty;
  const body = (
    <>
      <div className="mny-pf">
        {q != null ? <Search auto placeholder="Order, name or tracking" value={q} onChange={setQ} trail={<button type="button" className="hit" aria-label="Close search" onClick={() => setQ(null)}><X size={19} /></button>} /> : (
          <Chips value={band} onChange={(b) => { setBand(b); setN(12); }} items={[{ id: 'all', label: 'All', n: r.parcels }, ...[3, 2, 1, 0].filter((b) => r.ages[b]).map((b) => ({ id: b, label: b === 3 ? 'Over 60 days' : `${BANDS[b].s}${b === oldest && b !== 3 ? ' days' : ''}`, icon: swatch(b), n: r.list.filter((x) => bandOf(x.d) === b).length }))]} />
        )}
      </div>
      <Card pad={false} className="mny-pl">
        <div className="row mny-pl-h"><Tick on={list.length > 0 && list.every((x) => sel.includes(x.id))} label="Select all" set={(v) => setSel(v ? list.map((x) => x.id) : [])} />
          <button type="button" className="lk" onClick={() => setSort(sort === 'old' ? 'high' : 'old')}><ArrowDownUp size={17} />{sort === 'old' ? 'Oldest first' : 'Highest first'}</button>
          <span className="end"><Money v={sum(sel.length ? picked : list)} size={22} /></span>
          <IconBtn sm icon={SearchIcon} label="Search these parcels" onClick={() => setQ('')} /></div>
        {list.slice(0, n).map((x) => (
          <div key={x.id} className={`mny-p ${sel.includes(x.id) ? 'on' : ''}`}><Tick on={sel.includes(x.id)} set={() => flip(x.id)} label={`Select ${x.id}`} />
            <button type="button" onClick={() => app.open(<ParcelSheet k={k} x={x} onAsk={(y) => ask([y])} onPaid={(y) => pay([y])} />)}>
              <City c={x.city} size={26} /><span className="grow"><b className="b6 cut" style={{ display: 'block' }}>{x.who}</b><span className="t-sm muted">#{x.id} · {m.cases[`ask${x.id}`] ? <b className="c-move b6">asked today</b> : dayAgo(x.d)}</span></span>
              <span className="col g4" style={{ alignItems: 'flex-end' }}><Money v={x.v} size={21} /><Days d={x.d} /></span>
            </button></div>
        ))}
        {!list.length && <Empty icon={SearchIcon} title="Nothing found" action={<Btn size="sm" onClick={() => setQ(null)}>Clear search</Btn>}>No open parcel of {c} matches “{q}”.</Empty>}
        {list.length > n && <button type="button" className="li li-sep mny-more" onClick={() => setN(n + 24)}>Show {Math.min(24, list.length - n)} more of {list.length - n}</button>}
      </Card>
    </>
  );
  return onFoot ? onFoot(body, foot) : <>{body}<div className="mny-pane-f">{foot}</div></>;
}

export function CourierParcels({ k = 'leopards' }) {
  const { s, m } = useMoney();
  const now = owedNow(s, m); const r = now.rows.find((x) => x.k === k) || now.rows[0]; const app = useApp();
  return (
    <Parcels k={r.k} key={r.k} onFoot={(body, foot) => (
      <Screen title={r.name} sub={`Rs ${fmt(r.owed)} for ${r.parcels} parcels`} lead={<span className="mny-lead"><Courier k={r.k} /></span>} actions={<ParcelMenu k={r.k} r={r} />} foot={app.wide ? null : foot}>
        <div className="w21">
          <div className="stack">{body}{app.wide && <div className="row">{foot}</div>}</div>
          <div className="stack">
            {app.wide && <Card title="How old the money is"><AgeBar ages={r.ages} h={26} /><div className="mny-leg one mt8">{BANDS.map((b, i) => <span key={b.label}><i className="mny-sw" style={{ background: AGE[i] }} /><em>{b.label}</em><b className="code">{fmt(r.ages[i])}</b></span>)}</div></Card>}
            <Card title="Still to come" sub={`${r.way[0]} parcels are on the way`}><Money v={r.way[1]} size={32} /><p className="mt8 t-sm muted">{r.missed ? `They pay weekly. ${r.missed} was missed, the next day is ${r.next}.` : `They pay weekly, next on ${r.next}.`}</p>{r.missed && <div className="mt8"><Tag tone="stop">Payday missed</Tag></div>}</Card>
          </div>
        </div>
      </Screen>
    )} />
  );
}
