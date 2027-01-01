import type { Metadata } from 'next';
import { Manrope, Sofia_Sans, Sofia_Sans_Extra_Condensed } from 'next/font/google';
import './globals.css';
import './dark-overrides.css';
import './design-new.css';
import './design-new-legacy.css';
import './design-new-kit.css';
import './design-new-today2.css';
import './design-new-chats.css';
import './design-new-orders.css';
import './design-new-money.css';
import './design-new-team.css';
import './design-new-settings.css';
import './design-new-ads.css';
import './design-new-marketing.css';
import './design-new-stock.css';
import './design-new-competitors.css';
import './design-new-tracking.css';
import './growth-posts.css';
import { AuthProvider } from '@/context/auth-context';
import { ToastProvider } from '@/components/toast';
import { THEME_BOOT_SCRIPT } from '@/lib/theme';
import { MOTION_BOOT_SCRIPT } from '@/lib/motion-boot';
import { DESIGN_BOOT_SCRIPT } from '@/lib/design-boot';
import { BROWSER_BARS_SCRIPT } from '@/lib/browser-bars';
import { BrowserBars } from '@/components/browser-bars';
import { MotionProvider } from '@/components/motion/motion-provider';

const fontSans = Manrope({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

// New design (lib/design.ts): Sofia Sans for text, its extra-condensed cut for
// order numbers, city codes and money. Not preloaded: only "new" workspaces use them.
const fontNew = Sofia_Sans({ subsets: ['latin'], variable: '--font-new', display: 'swap', preload: false });
const fontCode = Sofia_Sans_Extra_Condensed({
  subsets: ['latin'],
  // No `weight`: for a list of weights Google can answer with file addresses that have no
  // extension, which crashes this Next version's build. The variable file has them all.
  variable: '--font-code',
  display: 'swap',
  preload: false,
});

export const metadata: Metadata = {
  // Absolute OG/canonical URLs. APP_URL is read at build time; the fallback is prod.
  metadataBase: new URL(process.env.APP_URL || 'https://apps.codentra.pk'),
  title: { default: 'CodesApp — WhatsApp CRM', template: '%s' },
  description:
    'One inbox for WhatsApp, Messenger and Instagram, joined to your orders, couriers, stock and ads. By Codentra.',
  // Google Search Console ownership (Codentra's Google account) for the
  // apps.codentra.pk + track.codentra.pk URL-prefix properties. Public token.
  verification: { google: '62OwX-q9-GSOCW0tRM1x-ExJZKIDSsW4U0T6DukJIis' },
  manifest: '/manifest.webmanifest',
  applicationName: 'CodesApp',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'CodesApp',
  },
};

// No `viewport.themeColor` here: lib/browser-bars.ts owns that tag.

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${fontSans.variable} ${fontNew.variable} ${fontCode.variable}`} suppressHydrationWarning>
      <head>
        {/* Applies the saved light/dark theme before paint (no flash). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        {/* Applies the saved animation level before paint (Motion system). */}
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT_SCRIPT }} />
        {/* Applies the workspace's assigned design before paint. */}
        <script dangerouslySetInnerHTML={{ __html: DESIGN_BOOT_SCRIPT }} />
        {/* Colours the phone's status bar and bottom strip. After the two above: it reads what they set. */}
        <script dangerouslySetInnerHTML={{ __html: BROWSER_BARS_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        <BrowserBars />
        <MotionProvider>
          <ToastProvider>
            <AuthProvider>{children}</AuthProvider>
          </ToastProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
