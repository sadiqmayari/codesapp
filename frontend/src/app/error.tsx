'use client';

import { useEffect } from 'react';
import Link from 'next/link';

/** Route-level crash screen (keeps the user in the app instead of a blank page). */
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 text-center shadow-sm">
        <h1 className="text-xl font-bold text-ink">Something went wrong</h1>
        <p className="mt-2 text-muted">This page hit an error. Try again, or go back to the dashboard.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={reset} className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-600 px-5 font-semibold text-white hover:bg-brand-700">
            Try again
          </button>
          <Link href="/dashboard" className="inline-flex min-h-[44px] items-center rounded-xl border border-line px-5 font-semibold text-ink hover:bg-sunken">
            Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
