import '@fortawesome/fontawesome-free/css/all.min.css';
import 'devicon/devicon.min.css';
import '@/styles/legacy.css';

import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import Script from 'next/script';
import { CANONICAL_IDENTITY } from '@portfolio/shared';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
});

const bingVerification = (process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION || '').trim();
const ga4MeasurementId = (process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID || 'G-5G9Q5PLYVN').trim();

export const viewport: Viewport = {
  themeColor: '#0b0b0b',
};

export const metadata: Metadata = {
  metadataBase: new URL(CANONICAL_IDENTITY.websiteUrl),
  title: `${CANONICAL_IDENTITY.name} (${CANONICAL_IDENTITY.handle}) — ${CANONICAL_IDENTITY.primaryRole}`,
  description:
    'Full-Stack Developer building scalable web applications with React, Next.js, TypeScript, Node.js, Python FastAPI, PostgreSQL, and Redis.',
  alternates: {
    canonical: '/',
  },
  ...(bingVerification
    ? {
        verification: {
          other: {
            'msvalidate.01': bingVerification,
          },
        },
      }
    : {}),
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon.png', type: 'image/png' },
    ],
    apple: [{ url: '/android-chrome-192x192.png' }],
  },
  openGraph: {
    type: 'profile',
    url: CANONICAL_IDENTITY.websiteUrl,
    title: `${CANONICAL_IDENTITY.name} (${CANONICAL_IDENTITY.handle}) — ${CANONICAL_IDENTITY.primaryRole}`,
    description: CANONICAL_IDENTITY.tagline,
    siteName: `${CANONICAL_IDENTITY.name} (${CANONICAL_IDENTITY.handle})`,
    images: [
      {
        url: '/images/profile.webp',
        width: 1024,
        height: 1024,
        alt: `${CANONICAL_IDENTITY.name} profile portrait`,
      },
    ],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="https://fonts.cdnfonts.com/css/valorant" />
        <link rel="alternate" type="text/plain" href="/llms.txt" />
      </head>
      <body className={inter.className}>
        {children}
        <Script
          src="https://www.googletagmanager.com/gtm.js?id=GTM-WHQ9L89G"
          strategy="afterInteractive"
        />
        {ga4MeasurementId ? (
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${ga4MeasurementId}`}
            strategy="afterInteractive"
          />
        ) : null}
        <Script id="google-tag-manager-init" strategy="afterInteractive">
          {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());${ga4MeasurementId ? `\ngtag('config', '${ga4MeasurementId}', { send_page_view: false });` : ''}`}
        </Script>
      </body>
    </html>
  );
}
