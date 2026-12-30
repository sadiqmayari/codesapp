import Link from 'next/link';

/** Creatives: everything posted (Library) or the ads that ran (Ad results). */
export function CreativesSwitch({ on }: { on: 'library' | 'results' }) {
  return (
    <nav className="gp-switch" aria-label="Creatives views">
      <Link href="/growth/creatives" aria-current={on === 'library' ? 'page' : undefined}>Library</Link>
      <Link href="/growth/creatives/results" aria-current={on === 'results' ? 'page' : undefined}>Ad results</Link>
    </nav>
  );
}
