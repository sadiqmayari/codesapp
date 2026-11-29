import type { MetadataRoute } from 'next';

const BASE = (process.env.APP_URL || 'https://apps.codentra.pk').replace(/\/$/, '');

/** Only the marketing + legal pages are for search engines; the app and auth screens are not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/$', '/privacy', '/terms', '/data-deletion'],
        disallow: ['/api/', '/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/super-admin', '/track', '/pr-apply', '/storage/'],
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
  };
}
