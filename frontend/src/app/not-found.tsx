import Link from 'next/link';
import { CodesAppLogo } from '@/components/brand/codesapp-logo';

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-sunken px-4">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 text-center shadow-sm">
        <Link href="/" aria-label="CodesApp home" className="inline-flex">
          <CodesAppLogo size={30} />
        </Link>
        <h1 className="mt-6 text-2xl font-bold text-ink">Page not found</h1>
        <p className="mt-2 text-muted">The link may be old, or the page has moved.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/dashboard" className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-600 px-5 font-semibold text-white hover:bg-brand-700">
            Go to dashboard
          </Link>
          <Link href="/" className="inline-flex min-h-[44px] items-center rounded-xl border border-line px-5 font-semibold text-ink hover:bg-sunken">
            CodesApp home
          </Link>
        </div>
      </div>
    </main>
  );
}
