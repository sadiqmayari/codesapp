/* The whole product in one picture: a chat goes in at the top, a slip is
   printed, and the slip travels until the cash is in the bank. */
import { Check, CheckCheck, CornerUpLeft, Landmark } from 'lucide-react';
import { Barcode, Channel, City, Collect, Courier, Money, Route, Slip, Thumb, useApp } from '../../kit/index.jsx';
import { RATES, order, prod } from '../../data/shop.js';
import { cx } from './frame.jsx';

const FEE = 275;
const TRACK = 'LE7740218773';
export const STEPS = [
  ['It starts with a message', 'Ayesha writes on WhatsApp. Instagram and Messenger land in the same list. Her own words already hold the whole order.'],
  ['Her words become a slip', 'What she wants, where she lives, how she pays: read from the chat, checked by you. She taps Confirm and the order is real.'],
  ['Booked with the right courier', 'Your own past parcels show who delivers best in Lahore. One tap books it, and the tracking number is there.'],
  ['Packed and on its way', 'Print the label, scan the box, hand over the load sheet. Ayesha follows it on a page with your shop’s name on it.'],
  ['Delivered, cash collected', 'Now the slip says who holds your money: the courier, and for how many days.'],
  ['Cash in your bank', 'Add the courier’s statement. Each rupee finds its slip, and a slip that was paid short stands out.'],
];
const AT = [0, 1, 2, 3, 4, 4];

/* What goes into the slot at each step. Same height every time, so nothing jumps. */
function Feed({ step, total }) {
  if (step === 0) return (
    <><p className="ou-cb">Indigo shawl available hai?</p>
      <p className="ou-cb">Perfect. <u>1 shawl</u> and <u>1 mug</u>, <u>cash on delivery</u>. <u>House 41, DHA Phase 5, Lahore</u></p></>
  );
  if (step === 1) return (
    <><p className="ou-cb me">1 shawl, 1 mug. Rs {total.toLocaleString('en-US')} in cash when it arrives. Shall we send it?</p>
      <p className="ou-cb tap"><CornerUpLeft size={16} /> Confirm order</p></>
  );
  if (step === 2) return (
    <div className="ou-rate">{['leopards', 'tcs', 'postex'].map((k, i) => <span key={k} className={cx(i === 0 && 'on')}><Courier k={k} /><i><em style={{ width: `${RATES.LHE[k]}%` }} /></i><b className="code">{RATES.LHE[k]}%</b></span>)}</div>
  );
  if (step === 3) return <div className="ou-scan"><Barcode code={TRACK} h={44} /><i /></div>;
  if (step === 4) return (
    <><p className="ou-cb me">Your parcel was delivered. Thank you for shopping with us.</p>
      <p className="ou-cb">Mil gaya, bohat pyara hai</p></>
  );
  return (
    <div className="ou-stmt"><span><b>Leopards statement</b></span>
      <span>Collected from Ayesha<b className="code">{total.toLocaleString('en-US')}</b></span>
      <span>Delivery charge<b className="code">−{FEE}</b></span>
      <span className="t">Paid to you<b className="code">{(total - FEE).toLocaleString('en-US')}</b></span></div>
  );
}

function Stub({ step, total }) {
  if (step === 0) return <><Channel k="wa" size={30} /><span className="grow"><b>Read from her chat</b><span>You check it before it counts</span></span><span className="dots"><i /><i /><i /></span></>;
  if (step === 1) return <><Channel k="wa" size={30} /><span className="grow"><b>Ayesha said yes</b><span>Confirmed on WhatsApp</span></span><Check size={24} strokeWidth={3} className="c-go" /></>;
  if (step === 2) return <><Courier k="leopards" big /><span className="grow"><b className="code" style={{ fontSize: 22 }}>{TRACK}</b><span>Booked with Leopards</span></span></>;
  if (step === 3) return <><Courier k="leopards" big /><span className="grow"><b>With the rider</b><span>Out for delivery in Lahore</span></span></>;
  if (step === 4) return <><CheckCheck size={27} className="c-go" /><span className="grow"><b>Delivered</b><span>Leopards holds your cash</span></span></>;
  return <><Landmark size={27} /><span className="grow"><b>In your bank</b><span>Statement matched</span></span><Money v={total - FEE} size={34} /></>;
}

/** step 0 to 5. `go(i)` moves the page to that step. */
export function Stage({ step, go }) {
  const app = useApp();
  const o = order(app.store.get(), '61676');
  return (
    <div className="ou-st" data-step={step}>
      <div className="ou-feed"><div key={step}><Feed step={step} total={o.total} /></div></div>
      <div className="ou-slot" />
      <div className="ou-out"><div className="ou-print">
        <Slip stub={<div className="ou-stub" key={step}><Stub step={step} total={o.total} /></div>}>
          <span className="row between"><b className="code" style={{ fontSize: 21 }}>#{o.id}</b><span className="t-sm muted">Sample order</span></span>
          <span className="row g12 ou-who" style={{ marginTop: 8 }}>
            <City c={o.city} size={app.wide ? 60 : 44} />
            <span className="grow"><b className="cut" style={{ display: 'block', fontSize: 18 }}>{o.name}</b><span className="t-sm muted cut" style={{ display: 'block' }}>{o.area}</span></span>
            <Collect v={o.total} mode={step > 3 ? 'got' : 'cod'} />
          </span>
          <span className="row g8" style={{ margin: '11px 0 13px' }}>{o.items.map(([p]) => <Thumb key={p} p={prod(p)} size={36} />)}<span className="t-sm ou-what">1 shawl, 1 mug</span></span>
          <Route at={AT[step]} labels />
        </Slip>
      </div></div>
      <div className="ou-dots" role="group" aria-label="Steps">{STEPS.map(([t], i) => <button type="button" key={t} aria-label={`Step ${i + 1}: ${t}`} aria-current={i === step ? 'step' : undefined} className={cx(i <= step && 'd')} onClick={() => go(i)}><i /></button>)}</div>
    </div>
  );
}
