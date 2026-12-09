import type { MetadataRoute } from 'next';
import { CANONICAL_IDENTITY } from '@portfolio/shared';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/projects/',
          '/privacy',
          '/accessibility',
          '/llms.txt',
          '/llms-full.txt',
          '/feed.xml',
          '/indexnow-key.txt',
          '/.well-known/security.txt',
        ],
        disallow: ['/api/', '/admin/'],
      },
    ],
    sitemap: `${CANONICAL_IDENTITY.websiteUrl}/sitemap.xml`,
  };
}
