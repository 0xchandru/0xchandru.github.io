import '@fortawesome/fontawesome-free/css/all.min.css';
import 'devicon/devicon.min.css';
import '@/styles/legacy.css';

import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { ConsentAwareAnalyticsScripts } from '@/components/analytics/ConsentAwareAnalyticsScripts';
import { SEO_KEYWORDS, SEO_PRIMARY_DESCRIPTION, SEO_PRIMARY_TITLE } from '@/lib/seo';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
});

const bingVerification = (process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION || '').trim();
const googleVerification = (process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || '').trim();
const ga4MeasurementId = (process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID || 'G-5G9Q5PLYVN').trim();

export const viewport: Viewport = {
  themeColor: '#0b0b0b',
};

export const metadata: Metadata = {
  metadataBase: new URL(CANONICAL_IDENTITY.websiteUrl),
  title: SEO_PRIMARY_TITLE,
  description: SEO_PRIMARY_DESCRIPTION,
  keywords: SEO_KEYWORDS,
  applicationName: 'Portfolio',
  authors: [{ name: CANONICAL_IDENTITY.primaryName, url: CANONICAL_IDENTITY.websiteUrl }],
  creator: CANONICAL_IDENTITY.primaryName,
  publisher: CANONICAL_IDENTITY.primaryName,
  category: 'technology',
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  ...(bingVerification || googleVerification
    ? {
        verification: {
          ...(googleVerification ? { google: googleVerification } : {}),
          ...(bingVerification ? { other: { 'msvalidate.01': bingVerification } } : {}),
        },
      }
    : {}),
  appleWebApp: {
    capable: true,
    title: 'Portfolio',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icons/web-favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/web-favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    apple: [{ url: '/icons/web-apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    type: 'profile',
    firstName: CANONICAL_IDENTITY.primaryName,
    lastName: 'C',
    username: CANONICAL_IDENTITY.handle,
    url: CANONICAL_IDENTITY.websiteUrl,
    title: SEO_PRIMARY_TITLE,
    description: SEO_PRIMARY_DESCRIPTION,
    siteName: CANONICAL_IDENTITY.primaryName,
    locale: 'en_US',
    images: [
      {
        url: '/og-image.jpg',
        width: 1200,
        height: 629,
        type: 'image/jpeg',
        alt: 'Chandraprakash (Chandraprakash C / 0xchandru) — Full-Stack Developer Portfolio',
      },
      {
        url: '/og-image.webp',
        width: 1200,
        height: 629,
        type: 'image/webp',
        alt: 'Chandraprakash (Chandraprakash C / 0xchandru) — Full-Stack Developer Portfolio',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SEO_PRIMARY_TITLE,
    description: SEO_PRIMARY_DESCRIPTION,
    creator: `@${CANONICAL_IDENTITY.handle}`,
    images: ['/og-image.jpg'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="https://fonts.cdnfonts.com/css/valorant" />
        <link rel="alternate" type="text/plain" href="/llms.txt" />
        <link
          rel="alternate"
          type="application/rss+xml"
          title="Chandraprakash (0xchandru) — Projects RSS"
          href="/feed.xml"
        />
      </head>
      <body className={inter.className}>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        {children}
        <ConsentAwareAnalyticsScripts ga4MeasurementId={ga4MeasurementId} />
      </body>
    </html>
  );
}
