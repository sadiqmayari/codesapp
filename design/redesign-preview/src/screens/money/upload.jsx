/* Add a courier statement: pick the courier, give the file, watch it being read. */
import { useEffect, useState } from 'react';
import { FileSpreadsheet, FileWarning, Hash } from 'lucide-react';
import { Btn, Card, Checks, Courier, Drop, Field, Link, Note, Screen, Seg, fmt, useApp } from '../../kit/index.jsx';
import { COURIERS } from '../../data/shop.js';
import { NEWFILE, ODD, PAYS, STATEMENTS, moneyOf } from './data.js';
import { statementsNow, useMoney } from './state.js';
import { MatchGrid } from './parts.jsx';

/* What each courier's file leads to in the preview. */
const FILES = { tcs: 'TCS_08Dec_14Dec.xlsx', mnp: 'MP-20714.xlsx', leopards: 'cod_payment_88390.xlsx', postex: 'postex_PX-30551.csv', trax: 'trax_all_parcels.xlsx' };
const WHERE = { tcs: 'The Excel file TCS emails every week', mnp: 'Portal: Payments, then Download', leopards: 'Portal: COD payments, then Excel', postex: 'Portal: Payment receipts, then CSV', trax: 'Portal: Payments, then COD detail' };

export function StatementUpload({ k: given }) {
  const app = useApp();
  const { s, m, set } = useMoney();
  const [k, setK] = useState(PAYS[given] ? given : null);
  const [how, setHow] = useState('no'); const [no, setNo] = useState(''); const [file, setFile] = useState(null);
  const [at, setAt] = useState(-1); /* -1 not started · 0 to 2 working on that step · 3 done */
  const all = statementsNow(s, m);
  const target = k === 'leopards' ? NEWFILE : STATEMENTS.find((x) => x.id === k);
  const bad = !file ? null : k === 'trax' ? 'cannot' : k === 'postex' ? 'twice' : all.some((x) => x.id === target?.id && x.st !== 'new') ? 'twice' : null;
  const same = bad === 'twice' ? (k === 'postex' ? all.find((x) => x.id === 'px2') : target) : null;
  const wrong = k === 'tcs' ? ODD.length : 0;

  useEffect(() => { if (at < 0 || at > 2) return undefined; const t = setTimeout(() => setAt(at + 1), at === 1 ? 1300 : 750); return () => clearTimeout(t); }, [at]);
  const start = (f) => { setFile(f); if (!f) { setAt(-1); return; } setAt(k === 'trax' || k === 'postex' || all.some((x) => x.id === target?.id && x.st !== 'new') ? -1 : 0); };
  const choose = (x) => { setK(x); setFile(null); setAt(-1); setNo(''); };
  const open = () => { if (k === 'leopards' && !m.added.length) set({ added: ['leo4'] }); app.go('statement', { id: target.id }, { replace: true }); };

  const working = file && !bad; const done = at === 3;
  const [read, setRead] = useState(0);
  useEffect(() => { if (at !== 1) { setRead(at > 1 ? 1 : 0); return undefined; } const t = setInterval(() => setRead((r) => Math.min(1, r + 0.07)), 80); return () => clearInterval(t); }, [at]);
  const t = target ? moneyOf(target) : null;

  let foot;
  if (done) foot = <Btn kind="go" full onClick={open}>{wrong ? `Look at the ${wrong} that do not match` : 'See the statement and apply it'}</Btn>;
  else if (same) foot = <Btn kind="ink" full to="statement" p={{ id: same.id }}>Open the one you have</Btn>;
  else if (!k) foot = null;
  else if (k === 'tcs' && how === 'no' && !file) foot = <Btn full kind="go" disabled={no.trim().length < 5} onClick={() => start(no)}>{no.trim().length < 5 ? 'Type the invoice number' : 'Get it from TCS'}</Btn>;
  else if (bad) foot = <Btn kind="ink" full onClick={() => start(null)}>Choose another file</Btn>;
  else foot = working ? <Btn full kind="go" disabled>Reading, a few seconds</Btn> : null;

  return (
    <Screen title="Add a statement" sub="From a courier that paid you" foot={foot}>
      <div className="w2">
        <div className="stack">
          {!k ? (
            <Card title="Which courier?" pad={false}>
              {Object.keys(PAYS).map((x) => { const last = STATEMENTS.find((y) => y.courier === x && y.st !== 'new'); return (
                <button type="button" key={x} className="li lead" onClick={() => choose(x)}><Courier k={x} /><span className="grow"><span className="li-t">{COURIERS[x].name}</span><span className="li-s" style={{ display: 'block' }}>Last one: {last.span}</span></span>{PAYS[x].missed ? <span className="t-sm b6 c-stop">Missed a payday</span> : null}</button>
              ); })}
            </Card>
          ) : (
            <Card pad={false}><div className="li lead"><Courier k={k} /><span className="grow"><span className="li-t">{COURIERS[k].name}</span></span><Link onClick={() => choose(null)}>Change</Link></div></Card>
          )}
          {k && !file && (
            <Card title={k === 'tcs' ? 'The statement' : 'The file'}>
              {k === 'tcs' && <Seg value={how} onChange={setHow} items={[{ id: 'no', label: 'Invoice number' }, { id: 'file', label: 'File' }]} />}
              {k === 'tcs' && how === 'no' ? <div className="mt16"><Field label="TCS invoice number" mode="numeric" value={no} onChange={setNo} placeholder="4471902" lead={<Hash size={19} className="muted" />} hint="It is in the email from TCS. CodesApp gets the rest by itself." /></div>
                : <div className={k === 'tcs' ? 'mt16' : ''}><Drop key={k} title="Choose the file" sub={WHERE[k]} icon={FileSpreadsheet} sample={FILES[k]} onPick={start} /></div>}
            </Card>
          )}
          {file && (
            <Card pad={false}><div className="li lead"><span className={`alr ${bad === 'cannot' ? 'stop' : ''}`}>{bad === 'cannot' ? <FileWarning size={21} /> : <FileSpreadsheet size={21} />}</span><span className="grow"><span className="li-t cut" style={{ display: 'block' }}>{/^\d+$/.test(file) ? `Invoice ${file}` : file}</span><span className="li-s">{bad === 'cannot' ? 'Could not be read' : 'Just now'}</span></span><Link onClick={() => start(null)}>Change</Link></div></Card>
          )}
          {bad === 'cannot' && <Note tone="stop"><b>This file has no amounts in it.</b> It is the list of all parcels. In the Trax portal open Payments, then choose COD detail, and save that one.</Note>}
          {same && <Note tone="wait"><b>You already have this one.</b> {COURIERS[k].name}, {same.span}, Rs {fmt(same.net)}. Nothing was added twice.</Note>}
        </div>
        <div className="stack">
          {(!file || working) && (
            <Card title={done ? `${target.n - wrong} of ${target.n} match${wrong ? `, ${wrong} to look at` : ''}` : working ? 'Reading it now' : 'What happens then'}>
              {working && <div style={{ marginBottom: 16 }}><MatchGrid n={target.n} read={read} bad={at > 1 && wrong ? [{ at: 103 }, { at: 187 }] : []} /></div>}
              <Checks items={[
                { t: 'Read every line', s: at > 0 ? `${target.n} parcels, Rs ${fmt(t.collected)} collected` : 'Any format, you do not need to clean it up', done: at > 0, now: at === 0 },
                { t: 'Match it with your orders', s: at > 1 ? (wrong ? `${target.n - wrong} match, ${wrong} do not` : `All ${target.n} match`) : 'Amount, delivered or came back', done: at > 1, now: at === 1 },
                { t: 'Check the sum', s: at > 2 ? `Rs ${fmt(target.net)} reaches your bank, it adds up` : 'Charges and taxes against what they pay', done: at > 2, now: at === 2 },
              ]} />
              {!working && <p className="t-sm muted mt16">Nothing changes until you have seen it and tap Apply.</p>}
            </Card>
          )}
        </div>
      </div>
    </Screen>
  );
}
