import type { NextConfig } from 'next';

const isProduction = process.env.NODE_ENV === 'production';

const webCsp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProduction ? '' : " 'unsafe-eval'"} https://www.googletagmanager.com https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.cdnfonts.com",
  "font-src 'self' data: https://fonts.cdnfonts.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https://media.chandraprakash.me https://*.r2.cloudflarestorage.com",
  "connect-src 'self' https://api.chandraprakash.me https://media.chandraprakash.me https://www.google-analytics.com https://region1.google-analytics.com https://analytics.google.com https://www.googletagmanager.com https://challenges.cloudflare.com http://localhost:* http://127.0.0.1:*",
  'frame-src https://challenges.cloudflare.com https://media.chandraprakash.me https://drive.google.com',
  "worker-src 'self' blob:",
  "object-src 'self' https://media.chandraprakash.me",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'media.chandraprakash.me',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: webCsp },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
