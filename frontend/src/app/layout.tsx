import type { Metadata, Viewport } from 'next';
import { Manrope } from 'next/font/google';
import './globals.css';
import './dark-overrides.css';
import { AuthProvider } from '@/context/auth-context';
import { ToastProvider } from '@/components/toast';
import { THEME_BOOT_SCRIPT } from '@/lib/theme';
import { MOTION_BOOT_SCRIPT } from '@/lib/motion-boot';
import { MotionProvider } from '@/components/motion/motion-provider';

const fontSans = Manrope({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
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

export const viewport: Viewport = {
  themeColor: '#16a34a',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={fontSans.variable} suppressHydrationWarning>
      <head>
        {/* Applies the saved light/dark theme before paint (no flash). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        {/* Applies the saved animation level before paint (Motion system). */}
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        <MotionProvider>
          <ToastProvider>
            <AuthProvider>{children}</AuthProvider>
          </ToastProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
