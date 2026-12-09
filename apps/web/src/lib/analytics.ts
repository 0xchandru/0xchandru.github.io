'use client';

const OPT_OUT_KEY = 'portfolio_analytics_opt_out';
const GA4_ID = (process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID || 'G-5G9Q5PLYVN').trim();

let lastTrackedUrl: string | null = null;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export type PortfolioAnalyticsEventType =
  | 'page_view'
  | 'project_open'
  | 'project_view'
  | 'github_click'
  | 'live_click'
  | 'resume_download'
  | 'contact_submit'
  | 'social_click';

export function isAnalyticsOptedOut(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    if (window.navigator.doNotTrack === '1') return true;
    return window.localStorage.getItem(OPT_OUT_KEY) === 'true';
  } catch {
    return false;
  }
}

const OPT_OUT_EVENT = 'portfolio-analytics-pref-change';

export function subscribeToAnalyticsPref(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(OPT_OUT_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(OPT_OUT_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

export function setAnalyticsOptOut(optedOut: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (optedOut) {
      window.localStorage.setItem(OPT_OUT_KEY, 'true');
    } else {
      window.localStorage.removeItem(OPT_OUT_KEY);
    }
    window.dispatchEvent(new Event(OPT_OUT_EVENT));
  } catch {
    // Ignore storage quota/private browsing restrictions
  }
}

export function ensureDataLayer(): void {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };
  }
}

export function trackPageView(url: string): void {
  if (typeof window === 'undefined' || isAnalyticsOptedOut()) return;
  const cleanUrl = url || '/';
  if (lastTrackedUrl === cleanUrl) return;
  lastTrackedUrl = cleanUrl;

  ensureDataLayer();
  window.gtag?.('event', 'page_view', {
    page_path: cleanUrl,
    page_location: window.location.href,
    page_title: document.title,
    ...(GA4_ID ? { send_to: GA4_ID } : {}),
  });
}

export function trackEvent(eventName: string, params?: Record<string, unknown>): void {
  if (typeof window === 'undefined' || isAnalyticsOptedOut()) return;
  ensureDataLayer();
  window.gtag?.('event', eventName, {
    ...(params ?? {}),
    ...(GA4_ID ? { send_to: GA4_ID } : {}),
  });
}

function getDeviceCategory(): 'desktop' | 'tablet' | 'mobile' | 'other' {
  if (typeof window === 'undefined') return 'other';
  const width = window.innerWidth;
  if (width < 768) return 'mobile';
  if (width < 1024) return 'tablet';
  return 'desktop';
}

function getSafeReferrerHost(): string | undefined {
  if (typeof document === 'undefined' || !document.referrer) return undefined;
  try {
    const refUrl = new URL(document.referrer);
    if (refUrl.hostname && refUrl.hostname !== window.location.hostname) {
      return refUrl.hostname.slice(0, 255);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function trackPortfolioEvent(input: {
  eventType: PortfolioAnalyticsEventType;
  path?: string;
  projectSlug?: string;
}): void {
  if (typeof window === 'undefined' || isAnalyticsOptedOut()) return;

  if (input.eventType !== 'page_view') {
    trackEvent(input.eventType, {
      page_path: input.path || window.location.pathname || '/',
      ...(input.projectSlug ? { project_slug: input.projectSlug } : {}),
    });
  }

  const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL || '').replace(/\/+$/, '');
  if (!apiBase) return;

  const referrerHost = getSafeReferrerHost();
  const payload = JSON.stringify({
    eventType: input.eventType,
    path: input.path || window.location.pathname || '/',
    ...(input.projectSlug ? { projectSlug: input.projectSlug } : {}),
    ...(referrerHost ? { referrerHost } : {}),
    deviceCategory: getDeviceCategory(),
    consentState: 'essential_only',
  });

  const url = `${apiBase}/v1/public/analytics/events`;
  try {
    if (navigator.sendBeacon) {
      const sent = navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }));
      if (sent) return;
    }
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    });
  } catch {
    // Non-blocking telemetry
  }
}
