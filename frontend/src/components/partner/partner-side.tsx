/** Beside the partner sign-in and application: how the program works. */
const STEPS: Array<[string, string]> = [
  ['Apply', 'It takes two minutes.'],
  ['We review it', 'Usually within one working day. We set your commission then.'],
  ['Share your signup link', 'Clients who sign up with it are added to your portal.'],
  ['Manage every client in one place', 'Status, usage and invoices. Open a client’s workspace to help them.'],
  ['Earn on every paid invoice', 'For as long as the client stays on CodesApp.'],
];
export function PartnerSide({ now }: { now?: number }) {
  return (
    <div>
      <h2>How the partner program works</h2>
      <ol className="ou-next">{STEPS.map(([t, s], i) => <li key={t} data-now={i === now || undefined}><span><b>{t}</b><span>{s}</span></span></li>)}</ol>
    </div>
  );
}
