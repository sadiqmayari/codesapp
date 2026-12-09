import type { MetadataRoute } from 'next';

const BASE = (process.env.APP_URL || 'https://apps.codentra.pk').replace(/\/$/, '');

/** Only the marketing + legal pages are for search engines; the app and auth screens are not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/$', '/privacy', '/terms', '/data-deletion', '/partner/apply'],
        disallow: ['/api/', '/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/super-admin', '/partner', '/track', '/pr-apply', '/storage/'],
      },
      // AdSense crawler must read tracking pages to serve relevant (paid) ads.
      // Pages stay out of search: they are noindex + disallowed for every other bot.
      { userAgent: 'Mediapartners-Google', allow: ['/track'] },
    ],
    sitemap: `${BASE}/sitemap.xml`,
  };
}
