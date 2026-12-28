import { Children, isValidElement, type ReactNode } from 'react';
import { PublicAnalytics } from '@/components/analytics/public-analytics';
import { OuFoot, OuLogo } from '@/components/outside/frame';
import '@/components/outside/pages.css';

/** Shared page of the public legal texts (/privacy, /terms, /data-deletion).
 *  Server component: the whole text is in the HTML. */
const idOf = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function LegalPage({ title, updated, here, children }: { title: string; updated: string; here: string; children: ReactNode }) {
  const parts = Children.toArray(children)
    .filter((c) => isValidElement(c) && c.type === LegalSection)
    .map((c) => (c as React.ReactElement<{ title: string }>).props.title);
  return (
    <div className="ou ou-legal">
      <PublicAnalytics />
      <header className="ou-top"><OuLogo /></header>
      <main className="ou-w">
        <h1>{title}</h1>
        <p className="ou-mut">Last updated: {updated}</p>
        <nav aria-label="On this page" className="ou-toc">
          <b>On this page</b>
          <ol>{parts.map((t) => <li key={t}><a href={`#${idOf(t)}`}>{t}</a></li>)}</ol>
        </nav>
        <article className="ou-doc">{children}</article>
      </main>
      <OuFoot here={here} />
    </div>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section id={idOf(title)}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export const LEGAL_CONTACT = 'admin@codentra.pk';
export const LEGAL_ENTITY = 'Code Enterprise';
