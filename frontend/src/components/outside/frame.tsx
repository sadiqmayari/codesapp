/** Shared parts of the public pages (landing, sign-in, track). Works in server
 *  and client components: no hooks here. Styles: outside.css (`ou-`). */
import './outside.css';
import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { CodesAppMark } from '@/components/brand/codesapp-logo';

const APP = 'https://apps.codentra.pk';

export function OuLogo({ href = '/' }: { href?: string }) {
  return (
    <a href={href} className="ou-home" aria-label="CodesApp home">
      <CodesAppMark size={29} />
      <span aria-hidden="true">codes<i>app</i></span>
    </a>
  );
}

/** A paper slip: what is above the tear, the one next thing below it. */
export function OuSlip({ children, stub }: { children: ReactNode; stub: ReactNode }) {
  return <div className="ou-slip"><div className="ou-slip-b">{children}</div><div className="ou-slip-s">{stub}</div></div>;
}

/** Route line. `at` = index of the current stop, -1 = not started. */
export function OuRoute({ labels, at, tone }: { labels: string[]; at: number; tone?: 'go' | 'wait' | 'stop' }) {
  return (
    <>
      <div className={`ou-route ${tone ?? ''}`} role="img" aria-label={at < 0 ? 'Not started' : `Now at: ${labels[at]}`}>
        {labels.flatMap((l, i) => [
          ...(i ? [<span key={`s${l}`} className={i <= at ? 'd' : ''} />] : []),
          <i key={l} className={i < at ? 'd' : i === at ? 'now' : ''} />,
        ])}
      </div>
      <div className="ou-route-l" aria-hidden="true">{labels.map((l, i) => <span key={l} className={i <= at ? 'on' : ''}>{l}</span>)}</div>
    </>
  );
}

export function OuCollect({ amount, got }: { amount: string; got?: boolean }) {
  return <span className={`ou-collect ${got ? 'got' : ''}`}><i>{got ? 'COLLECTED' : 'COLLECT'}</i><b className="ou-code">Rs {amount}</b></span>;
}

export function OuFaq({ items, openFirst }: { items: Array<{ q: string; a: string }>; openFirst?: boolean }) {
  return (
    <div className="ou-faq">
      {items.map((f, i) => (
        <details key={f.q} open={openFirst && i === 0}>
          <summary>{f.q}<ChevronDown size={21} aria-hidden="true" /></summary>
          <p>{f.a}</p>
        </details>
      ))}
    </div>
  );
}

const LINKS: Array<[string, string, string]> = [
  ['home', 'Home', `${APP}/`],
  ['track', 'Track a parcel', 'https://track.codentra.pk/'],
  ['partner', 'Partner program', `${APP}/partner/apply`],
  ['privacy', 'Privacy', `${APP}/privacy`],
  ['terms', 'Terms', `${APP}/terms`],
  ['deletion', 'Data deletion', `${APP}/data-deletion`],
  ['codentra', 'codentra.pk', 'https://codentra.pk'],
];
/** Last lines of every public page. Absolute links: the same footer runs on two hosts. */
export function OuFoot({ here }: { here?: string }) {
  return (
    <footer className="ou-foot"><div className="ou-w">
      <nav aria-label="More pages">{LINKS.filter(([k]) => k !== here).map(([k, t, href]) => <a key={k} href={href}>{t}</a>)}</nav>
      <p>© {new Date().getFullYear()} Code Enterprise · CodesApp is a Codentra product · <a href="mailto:admin@codentra.pk">admin@codentra.pk</a></p>
    </div></footer>
  );
}
