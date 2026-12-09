'use client';

import Script from 'next/script';
import { useEffect, useSyncExternalStore } from 'react';
import { isAnalyticsOptedOut, subscribeToAnalyticsPref } from '@/lib/analytics';

const getAllowedSnapshot = () => !isAnalyticsOptedOut();
const getServerSnapshot = () => false;

export function ConsentAwareAnalyticsScripts({ ga4MeasurementId }: { ga4MeasurementId: string }) {
  const analyticsAllowed = useSyncExternalStore(
    subscribeToAnalyticsPref,
    getAllowedSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      window.location.hostname !== 'localhost'
    ) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  if (!analyticsAllowed) {
    return null;
  }

  return (
    <>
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
    </>
  );
}
