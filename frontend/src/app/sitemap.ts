import type { MetadataRoute } from 'next';

const BASE = (process.env.APP_URL || 'https://apps.codentra.pk').replace(/\/$/, '');

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${BASE}/`, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    { url: `${BASE}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${BASE}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${BASE}/data-deletion`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
  ];
}
