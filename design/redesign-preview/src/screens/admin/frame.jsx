/* The frame of the control room. Dark on top (phone) or dark on top and left
   (laptop), so nobody can mistake it for the app of one shop. */
import { Bot, ChevronLeft, Clapperboard, FileClock, Gauge, Handshake, House, LayoutGrid, LogOut, Mailbox, Megaphone, Package, ReceiptText, Repeat2, Settings2, Store, Tags, Users } from 'lucide-react';
import { IconBtn, Mark, Money, Screen, Sheet, useApp } from '../../kit/index.jsx';
import { TEAM } from './data.js';
import { billsNow, shopsNow, useAdm, yes } from './state.js';

export const cx = (...a) => a.filter(Boolean).join(' ');

/** Every page of the control room, with what is open there right now. */
const PAGES = [
  ['Watch', [['admin', 'Today', House], ['admin-clients', 'Shops', Store], ['admin-commerce', 'Orders', Package], ['admin-customers', 'Buyers', Users], ['admin-usage', 'Use', Gauge]]],
  ['Money and growth', [['admin-billing', 'Bills', ReceiptText], ['admin-plans', 'Plans', Tags], ['admin-requests', 'Plan changes', Repeat2], ['admin-agencies', 'Agencies', Handshake], ['admin-sales', 'New shops', Mailbox], ['admin-creative', 'Our posts', Megaphone]]],
  ['Machine', [['admin-ai', 'AI', Bot], ['admin-lab', 'Video costs', Clapperboard], ['admin-audit', 'History', FileClock], ['admin-settings', 'Defaults', Settings2]]],
];
const PARENT = { 'admin-client': 'admin-clients', 'admin-agency': 'admin-agencies' };
function useCounts() {
  const { m } = useAdm(); const y = yes(m);
  return {
    admin: shopsNow(m).filter((s) => s.worry && s.worry.n < 4).length, 'admin-clients': y.shops, 'admin-billing': billsNow(m).filter((b) => b.st === 'late').length,
    'admin-requests': y.asks, 'admin-agencies': y.ags, 'admin-sales': y.letters, 'admin-creative': y.posts,
  };
}
const jump = (app, id) => app.go(id, {}, { replace: true });

function AdmRail() {
  const app = useApp(); const n = useCounts(); const on = PARENT[app.id] || app.id;
  return (
    <aside className="rail adm-rail" aria-label="Control room">
      <div className="rail-logo"><Mark size={30} /><span className="col"><b>Control room</b><small>CodesApp, all shops</small></span></div>
      {PAGES.map(([g, list]) => (
        <div key={g}><div className="rail-h">{g}</div>
          {list.map(([id, t, I]) => <button type="button" key={id} className="rl" aria-current={id === on ? 'page' : undefined} onClick={() => jump(app, id)}><I size={18} />{t}{n[id] ? <span className="n">{n[id]}</span> : null}</button>)}
        </div>
      ))}
      <div className="me"><button type="button" className="rl" onClick={() => jump(app, 'admin-login')}><LogOut size={18} />Sign out {TEAM.you.split(' ')[0]}</button></div>
    </aside>
  );
}
function PagesSheet() {
  const app = useApp(); const n = useCounts();
  return (
    <Sheet title="All pages" sub={`Signed in as ${TEAM.you}`}>
      {PAGES.map(([g, list]) => (
        <div key={g}><h3 className="lbl">{g}</h3><div className="adm-pg">
          {list.map(([id, t, I]) => <button type="button" key={id} aria-current={id === app.id ? 'page' : undefined} onClick={() => jump(app, id)}><I size={20} /><span className="grow cut">{t}</span>{n[id] ? <span className="n">{n[id]}</span> : null}</button>)}
        </div></div>
      ))}
      <button type="button" className="lk adm-out" onClick={() => jump(app, 'admin-login')}><LogOut size={18} />Sign out</button>
    </Sheet>
  );
}
const BAR = [['admin', 'Today', House], ['admin-clients', 'Shops', Store], ['admin-billing', 'Bills', ReceiptText]];
function AdmBar() {
  const app = useApp(); const n = useCounts(); const i = BAR.findIndex(([id]) => id === app.id); const at = i < 0 ? 3 : i;
  return (
    <nav className="bar adm-bar" aria-label="Control room">
      <span className="bar-stop" style={{ left: `${at * 25 + 12.5}%` }} />
      {BAR.map(([id, t, I], k) => <button type="button" key={id} aria-current={k === at ? 'page' : undefined} onClick={() => jump(app, id)}><I size={23} strokeWidth={k === at ? 2.5 : 2} /><span>{t}</span>{n[id] ? <em>{n[id]}</em> : null}</button>)}
      <button type="button" aria-current={at === 3 ? 'page' : undefined} onClick={() => app.open(<PagesSheet />)}><LayoutGrid size={23} strokeWidth={at === 3 ? 2.5 : 2} /><span>All pages</span></button>
    </nav>
  );
}

/** One page. `up` = the page it belongs to: shows a back arrow and hides the bar. */
export function AdminScreen({ title, sub, up, actions, children, className, ...rest }) {
  const app = useApp();
  const back = () => (app.deep ? app.back() : jump(app, up));
  return (
    <>
      {app.wide && <AdmRail />}
      <Screen root title={title} sub={sub} className={cx('adm', up && 'adm-sub', className)} actions={actions}
        lead={up ? <IconBtn icon={ChevronLeft} size={27} label="Back" onClick={back} /> : null} {...rest}>{children}</Screen>
      {!app.wide && !up && <AdmBar />}
    </>
  );
}

/* ------------------------------------------------------------ small parts */
/** The pulse of a shop: orders per day over 14 days. Today is lighter, a day
 *  without orders is a red line on the ground. */
export function Beat({ pts, h = 30, w = 98 }) {
  const max = Math.max(...pts, 1);
  return (
    <span className="adm-beat" style={{ height: h, width: w }} role="img" aria-label={`Orders per day: ${pts.join(', ')}`}>
      {pts.map((v, i) => <i key={i} className={v ? (i === pts.length - 1 ? 'now' : '') : 'no'} style={v ? { height: `${Math.max(8, (v / max) * 100)}%` } : null} />)}
    </span>
  );
}
/** A sum per currency: Rs 174,000 + $60. */
export function Sum({ o, size = 22, sh }) {
  const l = Object.entries(o).filter(([, v]) => v);
  if (!l.length) return <Money v={0} size={size} />;
  return <span className="adm-sum">{l.map(([c, v], i) => <span key={c}>{i > 0 && <i style={{ fontSize: size * 0.62 }}>+</i>}<Money v={v} cur={c} sh={sh} size={i ? size * 0.7 : size} /></span>)}</span>;
}
export const addUp = (rows, get = (r) => r.sum) => rows.reduce((a, r) => ({ ...a, [r.cur || 'Rs']: (a[r.cur || 'Rs'] || 0) + get(r) }), { Rs: 0 });
/** One coloured dot and one short sentence. */
export const State = ({ s, well = 'All well' }) => <span className={cx('adm-state', s.worry ? `c-${s.worry.tone}` : 'muted')}><span className={cx('dot', s.worry ? s.worry.tone : 'go')} />{s.worry ? s.worry.t : well}</span>;
/** A row of people or shops that wait, with two answers. */
export const Two = ({ children }) => <div className="adm-two">{children}</div>;
