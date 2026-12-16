/* History: who did what, told in sentences. */
import { useState } from 'react';
import { Download, FileClock } from 'lucide-react';
import { Btn, Card, Chips, Empty, IconBtn, KV, Pick, Search, Sheet, useApp } from '../../kit/index.jsx';
import { LOG, TEAM, shop } from './data.js';
import { AdminScreen, cx } from './frame.jsx';

const said = (l) => l.t.replace('{shop}', l.shop ? shop(l.shop).name : '');
function LogSheet({ l }) {
  const app = useApp();
  return (
    <Sheet title={`${l.who} ${said(l)}`} sub={`${l.day}, ${l.at}`} foot={l.shop ? <Btn full onClick={() => app.go('admin-client', { id: l.shop }, { push: true })}>Open {shop(l.shop).name}</Btn> : <Btn full onClick={app.close}>Close</Btn>}>
      <KV rows={[...l.more, ['From', l.who === 'System' ? 'The server' : l.who.includes('Papertrail') ? 'Lahore, 39.50.•••.12' : 'Office Lahore, 182.180.•••.9'], ['Entry', `no. 48,${210 - l.id}`]]} />
      <p className="t-sm muted">Nobody can change or delete this line, not even you.</p>
    </Sheet>
  );
}
/** One sentence with its hour. `plain` = the page is already about that shop. */
export function LogLine({ l, day, plain }) {
  const app = useApp(); const [a, b] = l.t.split('{shop}');
  return (
    <button type="button" className="adm-lg" onClick={() => app.open(<LogSheet l={l} />)}>
      <time><b>{l.at}</b>{day && <small>{l.day.replace('December', 'Dec')}</small>}</time>
      <span><b className={cx('adm-who', l.who === 'System' && 'sys')}>{l.who}</b> {a}{l.shop && b != null && (plain ? 'this shop' : <b>{shop(l.shop).name}</b>)}{b}</span>
    </button>
  );
}
const KIND = [{ id: 'all', label: 'Everything' }, { id: 'shop', label: 'Shops' }, { id: 'bill', label: 'Bills' }, { id: 'open', label: 'Apps opened' }, { id: 'ai', label: 'AI costs' }, { id: 'buyer', label: 'Buyers' }];
export function Audit() {
  const app = useApp(); const [q, setQ] = useState(''); const [k, setK] = useState('all'); const [who, setWho] = useState('all'); const [d, setD] = useState('all');
  const rows = LOG.filter((l) => (k === 'all' || l.kind === k) && (who === 'all' || l.who === who) && (d === 'all' || l.day === d) && (!q || `${l.who} ${said(l)} ${l.more.flat().join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  const days = [...new Set(rows.map((l) => l.day))]; const n = LOG.filter((l) => l.who !== 'System' && l.day === 'Today').length;
  return (
    <AdminScreen title="History" sub={`Today people changed something ${n} times`} actions={<IconBtn icon={Download} label="Save as a table" onClick={() => app.toast(`${rows.length} lines saved as a table`)} />}>
      <div className="adm-find"><Search placeholder="Person, shop, bill number" value={q} onChange={setQ} /></div>
      <Chips value={k} onChange={setK} items={KIND} lead={<><Pick label="Who" value={who} onChange={setWho} options={[{ id: 'all', label: 'Everybody' }, ...TEAM.all.map((x) => ({ id: x, label: x })), { id: 'Papertrail Digital', label: 'Papertrail Digital', sub: 'Agency' }, { id: 'System', label: 'System', sub: 'Happens by itself' }]} /><Pick label="When" value={d} onChange={setD} options={[{ id: 'all', label: 'Any day' }, ...[...new Set(LOG.map((l) => l.day))].map((x) => ({ id: x, label: x }))]} /></>} />
      {!rows.length ? <Card><Empty icon={FileClock} title="Nothing like that happened" action={<Btn onClick={() => { setQ(''); setK('all'); setWho('all'); setD('all'); }}>Show everything</Btn>}>Try a shorter word or another day.</Empty></Card>
        : <div className="adm-read">{days.map((x) => <section key={x}><h2 className="h">{x}</h2><Card pad={false}>{rows.filter((l) => l.day === x).map((l) => <LogLine key={l.id} l={l} />)}</Card></section>)}</div>}
    </AdminScreen>
  );
}
