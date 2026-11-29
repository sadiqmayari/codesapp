import type { Metadata } from 'next';

// Auth screens: own tab title, kept out of search results.
export const metadata: Metadata = {
  title: 'Create your workspace — CodesApp',
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
