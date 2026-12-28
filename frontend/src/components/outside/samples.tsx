'use client';

/** Two small working samples on the landing page. Invented data, nothing is sent. */
import { useState } from 'react';
import { Check, Send } from 'lucide-react';
import { OuCollect, OuRoute, OuSlip } from './frame';

export function ChatSample() {
  const [sent, send] = useState(false);
  const answer = 'Your parcel is out for delivery in Karachi today.';
  return (
    <div className="ou-card ou-talk">
      <div className="ou-row"><span className="ou-av" aria-hidden="true">I</span><span className="ou-grow"><b>Imran S.</b><span className="ou-sm ou-mut ou-block">#1031, out for delivery</span></span><span className="ou-tag">Sample chat</span></div>
      <p className="ou-cb">Parcel kab aaye ga?</p>
      {sent ? (
        <><p className="ou-cb me">{answer}</p><button type="button" className="ou-lk" style={{ alignSelf: 'flex-end' }} onClick={() => send(false)}>Show it again</button></>
      ) : (
        <div className="ou-sug"><span className="ou-sm ou-mut">Suggested answer, from the order</span><p>{answer}</p><button type="button" className="ou-btn ink sm" onClick={() => send(true)}><Send size={17} aria-hidden="true" /> Send this answer</button></div>
      )}
    </div>
  );
}

const SLIPS = [
  { id: '1040', city: 'KHI', name: 'Bilal Y.', area: 'Gulshan, Block 7', cod: '2,750', items: '1 khaddar throw' },
  { id: '1039', city: 'ISB', name: 'Zoha A.', area: 'F-10/2', cod: '8,900', items: '2 shawls, 1 gift box' },
];
export function SlipsSample() {
  const [gone, setGone] = useState<string[]>([]);
  const [off, setOff] = useState<string[]>([]);
  const book = (id: string) => { setGone((g) => [...g, id]); window.setTimeout(() => setOff((o) => [...o, id]), 430); };
  const left = SLIPS.filter((s) => !off.includes(s.id));
  if (!left.length) return <div className="ou-empty"><Check size={26} strokeWidth={3} className="ou-c-go" aria-hidden="true" />All booked<button type="button" className="ou-lk" onClick={() => { setGone([]); setOff([]); }}>Bring the slips back</button></div>;
  return (
    <>
      {left.map((s) => (
        <div key={s.id} className="ou-sl" data-gone={gone.includes(s.id) || undefined}>
          <OuSlip stub={<><span className="ou-grow ou-sm ou-mut">Confirmed on WhatsApp</span><button type="button" className="ou-btn go sm" disabled={gone.includes(s.id)} onClick={() => book(s.id)} aria-label={`Book sample order ${s.id}`}>Book</button></>}>
            <div className="ou-row" style={{ justifyContent: 'space-between' }}><b className="ou-code" style={{ fontSize: 20 }}>#{s.id}</b><span className="ou-sm ou-mut">Sample order</span></div>
            <div className="ou-who"><span className="ou-code" aria-hidden="true">{s.city}</span><span className="ou-grow"><b className="ou-block ou-cut" style={{ fontSize: 18 }}>{s.name}</b><span className="ou-sm ou-mut ou-block ou-cut">{s.area}</span></span><OuCollect amount={s.cod} /></div>
            <p className="ou-items">{s.items}</p>
            <OuRoute labels={['Placed', 'Confirmed', 'Booked', 'Moving', 'Delivered']} at={1} />
          </OuSlip>
        </div>
      ))}
    </>
  );
}
