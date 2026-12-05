import Link from 'next/link';
import { CodesAppLogo } from '@/components/brand/codesapp-logo';
import { PublicAnalytics } from '@/components/analytics/public-analytics';

/** Shared shell for the public legal pages (/privacy, /terms, /data-deletion). */
export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <main className="min-h-screen bg-sunken px-4 py-10 sm:py-16">
      <PublicAnalytics />
      <article className="mx-auto max-w-3xl rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-10">
        <Link href="/" aria-label="CodesApp home" className="inline-flex">
          <CodesAppLogo size={30} />
        </Link>
        <h1 className="mt-6 text-2xl font-bold text-ink sm:text-3xl">{title}</h1>
        <p className="mt-2 text-sm text-muted">Last updated: {updated}</p>
        <div className="mt-6 text-[15px] leading-relaxed text-muted">{children}</div>
        <nav aria-label="Legal" className="mt-10 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-5 text-sm">
          <Link href="/privacy" className="text-brand-600 hover:underline">Privacy policy</Link>
          <Link href="/terms" className="text-brand-600 hover:underline">Terms of service</Link>
          <Link href="/data-deletion" className="text-brand-600 hover:underline">Data deletion</Link>
          <Link href="/" className="text-brand-600 hover:underline">CodesApp home</Link>
        </nav>
      </article>
    </main>
  );
}

export function LegalSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      <div className="mt-2 space-y-3">{children}</div>
    </section>
  );
}

export const LEGAL_CONTACT = 'admin@codentra.pk';
export const LEGAL_ENTITY = 'Code Enterprise';
