import type { MetadataRoute } from 'next';
import { CANONICAL_IDENTITY } from '@portfolio/shared';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${CANONICAL_IDENTITY.name} (${CANONICAL_IDENTITY.handle})`,
    short_name: CANONICAL_IDENTITY.handle,
    description: CANONICAL_IDENTITY.tagline,
    start_url: '/',
    display: 'standalone',
    background_color: '#0b0b0b',
    theme_color: '#0b0b0b',
    icons: [
      {
        src: '/android-chrome-192x192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
