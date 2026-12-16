/* The whole product in one picture: a chat goes in at the top, a slip is
   printed, and the slip travels until the cash is in the bank. */
import { Check, CheckCheck, Landmark } from 'lucide-react';
import { Barcode, Channel, City, Collect, Courier, Money, Route, Slip, Thumb, useApp } from '../../kit/index.jsx';
import { order, prod } from '../../data/shop.js';
import { cx } from './frame.jsx';

const FEE = 275;
export const STEPS = [
  ['It starts with a message', 'Ayesha writes on WhatsApp. Instagram and Messenger land in the same list. Her words already hold the whole order.'],
  ['Her words become a slip', 'What she wants, where she lives, how she pays: read from the chat, checked by you. She taps Confirm and the order is real.'],
  ['Booked with the right courier', 'Your own past parcels show who delivers best in Lahore. One tap books it and the tracking number is there.'],
  ['Packed, scanned, on its way', 'Print the label, scan the box, hand over the load sheet. Ayesha follows it on a page with your shop’s name.'],
  ['Delivered, cash collected', 'The slip now says who holds your money: the courier, since 11:20 on Wednesday.'],
  ['Cash in your bank', 'Add the courier’s statement. Each rupee finds its slip, and the slip that was paid short stands out.'],
];
const AT = [0, 1, 2, 3, 4, 4];
const TIMES = ['Mon 10:36', 'Mon 10:42', 'Mon 15:58', 'Wed 9:40', 'Wed 11:20'];

function Stub({ step, total }) {
  if (step === 0) return <span className="grow muted b6">Reading the chat<span className="dots" style={{ marginLeft: 8 }}><i /><i /><i /></span></span>;
  if (step === 1) return <><Channel k="wa" size={30} /><span className="grow"><b>Ayesha tapped Confirm order</b><span className="t-sm muted">On WhatsApp, 10:42</span></span><Check size={24} strokeWidth={3} /></>;
  if (step === 2) return <><Courier k="leopards" big /><span className="grow"><b className="code" style={{ fontSize: 21 }}>LE7740218773</b><span className="t-sm muted">Delivers 88 of 100 in Lahore</span></span></>;
  if (step === 3) return <><span className="ou-bar"><Barcode code="LE7740218773" h={30} text={false} /></span><span className="grow"><b>With the rider</b><span className="t-sm muted">Out for delivery, 9:40</span></span></>;
  if (step === 4) return <><CheckCheck size={26} className="c-go" /><span className="grow"><b>Delivered at 11:20</b><span className="t-sm muted">Leopards holds your cash</span></span></>;
  return <><Landmark size={28} /><span className="grow"><b>In your bank</b><span className="t-sm">Rs {FEE} went to the courier</span></span><Money v={total - FEE} size={34} /></>;
}

/** step 0 to 5. `go(i)` moves the page to that step. */
export function Stage({ step, go }) {
  const app = useApp();
  const o = order(app.store.get(), '61676');
  return (
    <div className="ou-st" data-step={step}>
      <div className="ou-chat" aria-hidden={step > 0}><div>
        <p className="ou-cb">Assalam o alaikum, indigo shawl available hai? <em>10:21</em></p>
        <p className="ou-cb">Perfect. <u>1 shawl</u> and <u>1 mug</u>. <u>Cash on delivery</u>. <u>House 41, DHA Phase 5, Lahore</u> <em>10:31</em></p>
      </div></div>
      <div className="ou-slot" />
      <div className="ou-out"><div className="ou-print">
        <Slip stub={<div className="ou-stub" key={step}><Stub step={step} total={o.total} /></div>}>
          <span className="row between"><b className="code" style={{ fontSize: 21 }}>#{o.id}</b><span className="t-sm muted">Meher Lane</span></span>
          <span className="row g12" style={{ marginTop: 9 }}>
            <City c={o.city} size={app.wide ? 58 : 46} />
            <span className="grow"><b className="cut" style={{ display: 'block', fontSize: 18 }}>{o.name}</b><span className="t-sm muted cut" style={{ display: 'block' }}>{o.area}</span></span>
            <Collect v={o.total} mode={step > 3 ? 'got' : 'cod'} />
          </span>
          <span className="row g8" style={{ margin: '12px 0 13px' }}>{o.items.map(([p]) => <Thumb key={p} p={prod(p)} size={40} />)}<span className="t-sm" style={{ lineHeight: 1.3 }}>Block-print shawl<br />Stoneware mug</span></span>
          <Route at={AT[step]} labels={app.wide} times={TIMES.map((t, i) => (i <= AT[step] ? t : ''))} tone="move" />
        </Slip>
      </div></div>
      <div className="ou-dots">{STEPS.map(([t], i) => <button type="button" key={t} aria-label={`Step ${i + 1}: ${t}`} aria-current={i === step ? 'step' : undefined} className={cx(i <= step && 'd')} onClick={() => go(i)}><i /></button>)}</div>
    </div>
  );
}
