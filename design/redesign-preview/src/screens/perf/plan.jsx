/* One commission rule as a sentence. Who gets it, how it is paid (always the
   same, in steps, or one amount at a goal), and what November would have cost. */
import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Btn, Card, Choose, Money, Note, Screen, Seg, Tag, Toggle, fmt, useApp, useShop } from '../../kit/index.jsx';
import { person } from '../../data/shop.js';
import { SALES, STORE, cx, first, nov } from './data.js';
import { Val } from './money.jsx';

const PACK = ['usman', 'shazia', 'tariq']; const SELL = SALES.map((p) => p.id);
const WHO = [{ id: 'sales', label: 'Sales agents', sub: '4 people, each for their own orders' }, { id: 'pack', label: 'Packers', sub: '3 people, each for their own parcels' }, { id: 'team', label: 'The whole store together', sub: 'One sum for all parcels, then shared' }];
const PCT = [1, 1.5, 2, 2.5, 3, 4].map((x) => ({ id: x, label: `${x}%` }));
const RS = [1, 2, 3, 5, 8].map((x) => ({ id: x, label: `Rs ${x}` }));
const SUM = [2000, 3000, 5000, 10000, 20000, 30000, 50000].map((x) => ({ id: x, label: `Rs ${fmt(x)}` }));
const OF = [{ id: 'after', label: 'The price after discount', say: 'the price after discount', sub: 'What the customer really pays', k: 1 }, { id: 'extra', label: 'Only what is above the target', say: 'what is above the target', k: 0.21 }];
const AT = [{ id: 'done', label: 'Delivered', say: 'delivered', sub: 'You pay when the customer has paid', k: 1 }, { id: 'conf', label: 'Confirmed', say: 'confirmed', sub: 'Faster for them, and you pay for parcels that come back', k: 1.22 }, { id: 'made', label: 'Created', say: 'created', sub: 'Also orders that get cancelled', k: 1.36 }];
const BACK = [{ id: 'take', label: 'Take it back', say: 'take it back' }, { id: 'keep', label: 'Let them keep it', say: 'let them keep it' }];
const DO = [{ id: 'pack', label: 'Pack', say: 'pack', k: 1 }, { id: 'done', label: 'Pack and that gets delivered', say: 'pack and that gets delivered', k: 0.84 }];
const ALLDO = [{ id: 'done', label: 'Delivered', say: 'delivered', sub: '2,555 in November', n: 2555 }, { id: 'ship', label: 'Sent out', say: 'sent out', sub: '2,986 in November', n: 2986 }];
const TEAM = [{ id: 'pack', label: 'The packers', say: 'the packers', sub: '3 people', ids: PACK }, { id: 'store', label: 'The warehouse', say: 'the warehouse', sub: '6 people', ids: STORE.map((p) => p.id) }, { id: 'sales', label: 'The sales agents', say: 'the sales agents', sub: '4 people', ids: SELL }, { id: 'all', label: 'Sales and warehouse', say: 'sales and warehouse', sub: '10 people', ids: [...SELL, ...STORE.map((p) => p.id)] }];
const SPLIT = [{ id: 'even', label: 'Equally', say: 'equally' }, { id: 'days', label: 'By the days they worked', say: 'by the days they worked' }];
const DAYS = { tariq: 22, hamza: 24, rabia: 22, mehwish: 13 };
const FROM = [{ id: 'jan', label: '1 January' }, { id: 'feb', label: '1 February' }];
const STEP = { sales: [100, 200], pack: [500, 1000], team: [1000, 2000] };
const GOALS = { sales: [100, 150, 200, 250], pack: [500, 750, 1000, 1250], team: [2000, 2500, 3000, 3500] };
const start = (who) => ({ who, how: 'flat', pct: 2, pct2: 2.5, pct3: 3, rs: 2, rs2: 3, rs3: 5, of: 'after', at: 'done', back: 'take', act: 'pack', what: 'done', team: 'pack', split: 'even', amt: who === 'team' ? 30000 : 3000, goal: GOALS[who][1], from: 'jan', old: false });
const of = (l, id) => l.find((x) => x.id === id);

export const useRules = () => useShop((s) => s.rules || {});
/** The rule in plain words, for the list of rules. */
export function Sentence({ v }) {
  const w = v.who; const u = w === 'sales' ? `order ${of(AT, v.at).say}` : w === 'pack' ? 'parcel they pack' : `parcel ${of(ALLDO, v.what).say}`; const rate = w === 'sales' ? `${v.pct}%` : `Rs ${v.rs}`;
  const head = w === 'team' ? <>The <b>whole store together</b> gets </> : <>{of(WHO, w).label} get </>;
  return <span>{head}{v.how === 'goal' ? <><b>Rs {fmt(v.amt)}</b> when a month has <b>{fmt(v.goal)}</b> {w === 'sales' ? 'orders' : 'parcels'}</> : <><b>{rate}</b> {w === 'sales' ? <>of {of(OF, v.of).say} when an order is <b>{of(AT, v.at).say}</b></> : <>for each {u}</>}{v.how === 'steps' && <>, more from <b>{fmt(STEP[w][0])}</b> and from <b>{fmt(STEP[w][1])}</b></>}</>}{w === 'team' && <>, shared by {of(TEAM, v.team).say}</>}.</span>;
}

/** What November would have paid: [{ id, a (really paid), b }] */
function november(v) {
  const tiers = (n, [a, b], r) => (Math.min(n, a) * r[0] + Math.max(0, Math.min(n, b) - a) * r[1] + Math.max(0, n - b) * r[2]); const ten = (x) => Math.round(x / 10) * 10; const R = [v.rs, v.rs2, v.rs3];
  if (v.who === 'team') {
    const n = of(ALLDO, v.what).n; const sum = v.how === 'goal' ? (n >= v.goal ? v.amt : 0) : v.how === 'steps' ? tiers(n, STEP.team, R) : n * v.rs; const { ids } = of(TEAM, v.team); const w = ids.map((id) => (v.split === 'days' ? DAYS[id] || 25 : 1)); const t = w.reduce((a, x) => a + x, 0);
    return ids.map((id, i) => ({ id, a: 0, b: ten((sum * w[i]) / t) }));
  }
  if (v.who === 'pack') return PACK.map((id) => { const n = (nov(id) / 2) * of(DO, v.act).k; return { id, a: nov(id), b: ten(v.how === 'goal' ? (n >= v.goal ? v.amt : 0) : v.how === 'steps' ? tiers(n, STEP.pack, R) : n * v.rs) }; });
  return SELL.map((id) => {
    const p = person(id); const one = p.net / p.orders; const at = of(AT, v.at).k; const back = v.back === 'keep' ? (v.at === 'done' ? 0.02 : 0) : v.at === 'done' ? 0 : -0.16; const n = (nov(id) * 50) / one;
    const b = v.how === 'goal' ? (n * at >= v.goal ? v.amt : 0) : v.how === 'steps' ? (tiers(n * (at + back), STEP.sales, [v.pct, v.pct2, v.pct3]) * one * of(OF, v.of).k) / 100 : nov(id) * (v.pct / 2) * of(OF, v.of).k * (at + back);
    return { id, a: nov(id), b: ten(b) };
  });
}

/** A full stop or comma stays on the line of its word. */
const End = ({ children, m = '.' }) => <span className="pe-end">{children}{m}</span>;

export function CommissionPlan() {
  const app = useApp(); const rules = useRules(); const key = app.p.id || 'sales'; const fresh = key === 'new'; const base = rules[key] || start(key === 'pack' ? 'pack' : 'sales');
  const [v, setV] = useState(base); const set = (x) => setV((o) => ({ ...o, ...x })); const pack = v.who === 'pack'; const team = v.who === 'team'; const sales = !pack && !team; const steps = v.how === 'steps'; const goal = v.how === 'goal';
  const dirty = fresh || JSON.stringify(v) !== JSON.stringify(base); const is = (k) => v[k] !== base[k];
  const list = november(v); const was = list.reduce((a, x) => a + x.a, 0); const now = list.reduce((a, x) => a + x.b, 0); const top = Math.max(1, ...list.flatMap((x) => [x.a, x.b])); const [s1, s2] = STEP[v.who]; const none = list.filter((x) => !x.b);
  const P = (k, title, options, sub) => <Val title={title} sub={sub} value={v[k]} options={options} changed={is(k)} onPick={(x) => set({ [k]: x })} />;
  const who = <Val title="Who gets it" value={v.who} options={WHO} changed={is('who')} onPick={(w) => setV({ ...start(w), how: v.how, from: v.from, old: v.old })} />;
  const [r1, r2, r3, rates] = sales ? ['pct', 'pct2', 'pct3', PCT] : ['rs', 'rs2', 'rs3', RS]; const day = v.old ? 'today' : `on ${of(FROM, v.from).label}`;
  const what = sales ? <>when an order is <End>{P('at', 'When', AT)}</End></> : pack ? <>for each parcel they <End>{P('act', 'For what', DO)}</End></> : <>for each parcel <End>{P('what', 'For what', ALLDO)}</End></>;
  const shared = team && <> It is shared {P('split', 'How it is shared', SPLIT)} by <End>{P('team', 'Who shares it', TEAM)}</End></>;
  const save = () => { const id = fresh ? `n${Object.keys(rules).length}` : key; app.store.set({ rules: { ...rules, [id]: v } }); app.back(); app.toast(`The rule starts ${day}`, { undo: () => app.store.set({ rules }) }); };
  return (
    <Screen title={fresh ? 'New commission rule' : 'Commission rule'} sub="Tap a word to change it" actions={dirty && !fresh ? <Btn size="sm" kind="quiet" icon={RotateCcw} onClick={() => setV(base)}>Reset</Btn> : null}
      foot={<Btn kind="go" full disabled={!dirty} onClick={save}>{!dirty ? 'Nothing changed yet' : `Start it ${day}`}</Btn>}>
      <div className={app.wide ? 'w21' : 'stack'}>
        <div className="stack"><section className="card pe-sent">
          <Seg value={v.how} onChange={(how) => set({ how })} items={[{ id: 'flat', label: 'For each' }, { id: 'steps', label: 'In steps' }, { id: 'goal', label: 'At a goal' }]} />
          {goal ? <p>{who} {team ? 'gets' : 'get'} {P('amt', 'How much', SUM)} {team ? '' : 'each '}when {team ? 'a month has' : 'they reach'} {P('goal', 'The goal', GOALS[v.who].map((x) => ({ id: x, label: fmt(x) })), 'In one month')} {sales ? <>orders <End>{P('at', 'When', AT)}</End></> : team ? <>parcels <End>{P('what', 'For what', ALLDO)}</End></> : 'packed parcels.'}{shared}</p>
            : <p>{who} {team ? 'gets' : 'get'} {P(r1, sales ? 'How much' : 'How much for one parcel', rates)} {sales && <>of {P('of', 'Of what', OF)} </>}{what}{steps && <> From {fmt(s1)} on it is <End m=",">{P(r2, `From ${fmt(s1)} on`, rates)}</End> from {fmt(s2)} on <End>{P(r3, `From ${fmt(s2)} on`, rates)}</End></>}{sales && <> If it comes back, <End>{P('back', 'If it comes back', BACK)}</End></>}{shared}</p>}
          {steps && <p className="pe-hint">The higher part counts only for what is above the step.</p>}
          {sales && !goal && v.at !== 'done' && v.back === 'keep' && <Note tone="wait">You would pay commission for parcels that came back. In November that was 16 of 100.</Note>}
          {sales && !goal && v.of === 'extra' && <Note>The target is in the person&rsquo;s page. Hamza and Rabia did not reach it in November.</Note>}
        </section>
          <Card pad={false}>{!v.old && <div className="card-b" style={{ paddingTop: 16 }}><Choose label="Starts on" value={v.from} onChange={(x) => set({ from: x })} options={FROM} hint="December stays as it is. Approved months never change." /></div>}
            <Toggle title="Count old orders too" sub={v.old ? 'December counts from its first day. Approved months never change.' : 'Also orders from before the start, in months you have not paid yet'} on={v.old} set={(old) => set({ old })} /></Card></div>
        <section className="card pe-live">
          <small>In November this would have paid</small>
          <div className="row g12 base wrap"><Money v={now} size={50} />{was > 0 && now !== was && <Tag tone={now > was ? 'wait' : 'move'}>{now > was ? '+' : '−'} Rs {fmt(now - was)}</Tag>}</div>
          {team && <p className="muted">{fmt(of(ALLDO, v.what).n)} parcels were {of(ALLDO, v.what).say} in November.{goal && !now && ' The goal was not reached.'}</p>}
          <div className="col g12 mt12">{list.map((x) => <div key={x.id} className="pe-lb"><span className="row between"><b>{first(x.id)}</b><span><Money v={x.b} size={21} />{!team && x.b !== x.a && <small className="muted"> was {fmt(x.a)}</small>}</span></span><span className="pe-two"><i style={{ width: `${(x.b / top) * 100}%` }} />{!team && <em style={{ left: `${(x.a / top) * 100}%` }} />}</span></div>)}</div>
          {!team && now !== was && <p className="t-sm muted mt12">The thin line is what November really paid.{goal && none.length ? ` ${none.map((x) => first(x.id)).join(' and ')} did not reach the goal.` : ''}</p>}
        </section>
      </div>
    </Screen>
  );
}
