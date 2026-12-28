'use client';

/**
 * The whole product in one picture: a chat goes in at the top, a slip is
 * printed, and the slip travels until the cash is in the bank. Sample data;
 * couriers are not named next to rates or amounts on purpose.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, CheckCheck, CornerUpLeft, Landmark, Truck } from 'lucide-react';
import { BrandMark } from '@/components/icons/brand-logo';
import { OuCollect, OuRoute, OuSlip } from './frame';

export const STEPS: Array<[string, string]> = [
  ['It starts with a message', 'Ayesha writes on WhatsApp. Messenger and Instagram land in the same list. Her own words already hold the whole order.'],
  ['Her words become a slip', 'What she wants, where she lives, how she pays: read from the chat, checked by you. She taps Confirm and the order is real.'],
  ['Booked with the right courier', 'Your own past parcels show who delivers best in Lahore. Book it from the same page and the tracking number is there.'],
  ['Packed and on its way', 'Print the label, scan the box, hand over the load sheet. Ayesha follows it on a page with your shop’s name on it.'],
  ['Delivered, cash collected', 'Now the slip says who holds your money: the courier, and for how many days.'],
  ['Cash in your bank', 'Add the courier’s statement. Each rupee finds its slip, and a slip that was paid short stands out.'],
];
const AT = [0, 1, 2, 3, 4, 4];
const STOPS = ['Placed', 'Confirmed', 'Booked', 'Moving', 'Delivered'];
const BARS = '3121132112312113211231211321123112132113121';

function Feed({ step }: { step: number }) {
  if (step === 0) return <><p className="ou-cb">Indigo shawl available hai?</p><p className="ou-cb">Perfect. <u>1 shawl</u> and <u>1 mug</u>, <u>cash on delivery</u>. <u>House 41, DHA Phase 5, Lahore</u></p></>;
  if (step === 1) return <><p className="ou-cb me">1 shawl, 1 mug. Rs 4,250 in cash when it arrives. Shall we send it?</p><p className="ou-cb tap"><CornerUpLeft size={16} aria-hidden="true" /> Confirm order</p></>;
  if (step === 2) return <div className="ou-rate">{([['Courier A', 91], ['Courier B', 84], ['Courier C', 78]] as Array<[string, number]>).map(([n, v], i) => <span key={n} className={i ? '' : 'on'}>{n}<i><em style={{ width: `${v}%` }} /></i><b className="ou-code">{v}%</b></span>)}</div>;
  if (step === 3) {
    let x = 0;
    return <div className="ou-bar"><svg viewBox="0 0 156 52" preserveAspectRatio="none" aria-hidden="true">{BARS.split('').map((w, i) => { const r = i % 2 ? null : <rect key={i} x={x} y={0} width={Number(w) * 2} height={52} fill="#0e1a2b" />; x += Number(w) * 2; return r; })}</svg><i /></div>;
  }
  if (step === 4) return <><p className="ou-cb me">Your parcel was delivered. Thank you for shopping with us.</p><p className="ou-cb">Mil gaya, bohat pyara hai</p></>;
  return (
    <div className="ou-stmt"><span><b>Courier statement</b></span>
      <span>Collected from Ayesha<b className="ou-code">4,250</b></span>
      <span>Delivery charge<b className="ou-code">−275</b></span>
      <span className="t">Paid to you<b className="ou-code">3,975</b></span></div>
  );
}

const line = (icon: ReactNode, a: ReactNode, b: string, end?: ReactNode) => <>{icon}<span className="ou-grow"><b>{a}</b><span>{b}</span></span>{end}</>;
function Stub({ step }: { step: number }) {
  const wa = <BrandMark brand="whatsapp" size="sm" />;
  if (step === 0) return line(wa, 'Read from her chat', 'You check it before it counts');
  if (step === 1) return line(wa, 'Ayesha said yes', 'Confirmed on WhatsApp', <Check size={24} strokeWidth={3} className="ou-c-go" aria-hidden="true" />);
  if (step === 2) return line(<Truck size={26} aria-hidden="true" />, <span className="ou-code" style={{ fontSize: 22 }}>7740218773</span>, 'Booked, label ready');
  if (step === 3) return line(<Truck size={26} aria-hidden="true" />, 'With the rider', 'Out for delivery in Lahore');
  if (step === 4) return line(<CheckCheck size={27} className="ou-c-go" aria-hidden="true" />, 'Delivered', 'The courier holds your cash');
  return line(<Landmark size={27} aria-hidden="true" />, 'In your bank', 'Statement matched', <b className="ou-code" style={{ fontSize: 32 }}>Rs 3,975</b>);
}

export function Stage({ step, go }: { step: number; go: (i: number) => void }) {
  return (
    <div className="ou-st" data-step={step}>
      <div className="ou-feed"><div key={step}><Feed step={step} /></div></div>
      <div className="ou-slot" />
      <div className="ou-out"><div className="ou-print">
        <OuSlip stub={<div className="ou-stub" key={step}><Stub step={step} /></div>}>
          <div className="ou-row" style={{ justifyContent: 'space-between' }}><b className="ou-code" style={{ fontSize: 21 }}>#1042</b><span className="ou-sm ou-mut">Sample order</span></div>
          <div className="ou-who">
            <span className="ou-code" aria-hidden="true">LHE</span>
            <span className="ou-grow"><b className="ou-block ou-cut" style={{ fontSize: 18 }}>Ayesha K.</b><span className="ou-sm ou-mut ou-block ou-cut">DHA Phase 5</span></span>
            <OuCollect amount="4,250" got={step > 3} />
          </div>
          <p className="ou-items">1 shawl, 1 mug</p>
          <OuRoute labels={STOPS} at={AT[step]} tone={step > 3 ? 'go' : undefined} />
        </OuSlip>
      </div></div>
      <div className="ou-dots" role="group" aria-label="Steps">{STEPS.map(([t], i) => <button type="button" key={t} aria-label={`Step ${i + 1}: ${t}`} aria-current={i === step ? 'step' : undefined} className={i <= step ? 'd' : ''} onClick={() => go(i)}><i /></button>)}</div>
    </div>
  );
}

/** The dark half beside the sign-in forms on a laptop. */
export function StageSide() {
  const [i, set] = useState(0);
  return <div><Stage step={i} go={set} /><h2>{STEPS[i][0]}</h2><p>{STEPS[i][1]}</p></div>;
}

/** Landing: the pinned slip follows the step whose text reached the reading line. */
export function Journey({ intro }: { intro: ReactNode }) {
  const items = useRef<Array<HTMLLIElement | null>>([]);
  const [step, setStep] = useState(0);
  const pinned = () => !window.matchMedia('(max-width: 899px) and (max-height: 719px)').matches;
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      if (!pinned()) return; // short phones: the slip is not pinned, its dots move it
      const at = window.innerHeight * (window.innerWidth < 900 ? 0.8 : 0.66);
      let on = 0;
      items.current.forEach((el, i) => { if (el && el.getBoundingClientRect().top < at) on = i; });
      setStep(on);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(raf); };
  }, []);
  const go = useCallback((i: number) => {
    const el = items.current[i];
    if (!el || !pinned()) { setStep(i); return; }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: i === 0 ? 0 : top - window.innerHeight * (window.innerWidth < 900 ? 0.66 : 0.4), behavior: still ? 'auto' : 'smooth' });
  }, []);
  return (
    <div className="ou-hero"><div className="ou-w">
      <div className="ou-intro">{intro}</div>
      <div className="ou-stick"><Stage step={step} go={go} /></div>
      <ol className="ou-steps">{STEPS.map(([t, s], i) => <li key={t} ref={(el) => { items.current[i] = el; }} className={i === step ? 'on' : ''}><span className="ou-code" aria-hidden="true">{i + 1}</span><div><h2>{t}</h2><p>{s}</p></div></li>)}</ol>
    </div></div>
  );
}
