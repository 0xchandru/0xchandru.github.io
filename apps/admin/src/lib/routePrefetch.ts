import type { QueryClient } from '@tanstack/react-query';
import { adminApi } from './apiClient.js';

export const routeImporters: Record<string, () => Promise<unknown>> = {
  '/': () => import('../pages/OverviewPage.js').then((m) => ({ default: m.OverviewPage })),
  '/analytics': () =>
    import('../pages/AnalyticsPage.js').then((m) => ({ default: m.AnalyticsPage })),
  '/projects': () => import('../pages/ProjectsPage.js').then((m) => ({ default: m.ProjectsPage })),
  '/experience': () =>
    import('../pages/ExperiencePage.js').then((m) => ({ default: m.ExperiencePage })),
  '/certifications': () =>
    import('../pages/CertificationsPage.js').then((m) => ({ default: m.CertificationsPage })),
  '/social-links': () =>
    import('../pages/SocialLinksPage.js').then((m) => ({ default: m.SocialLinksPage })),
  '/media': () =>
    import('../pages/MediaLibraryPage.js').then((m) => ({ default: m.MediaLibraryPage })),
  '/resume': () =>
    import('../pages/ResumeManagerPage.js').then((m) => ({ default: m.ResumeManagerPage })),
  '/enquiries': () =>
    import('../pages/EnquiriesPage.js').then((m) => ({ default: m.EnquiriesPage })),
  '/mail': () =>
    import('../pages/PortfolioMailPage.js').then((m) => ({ default: m.PortfolioMailPage })),
  '/gmail': () => import('../pages/GmailPage.js').then((m) => ({ default: m.GmailPage })),
  '/settings': () =>
    import('../pages/SiteControlsPage.js').then((m) => ({ default: m.SiteControlsPage })),
  '/security': () => import('../pages/SecurityPage.js').then((m) => ({ default: m.SecurityPage })),
  '/operations': () =>
    import('../pages/SystemOpsPage.js').then((m) => ({ default: m.SystemOpsPage })),
  '/audit-logs': () =>
    import('../pages/AuditLogPage.js').then((m) => ({ default: m.AuditLogPage })),
};

const prefetchedPaths = new Set<string>();
const DATA_PREFETCH_STALE_MS = 45_000;

function normalizeAdminPath(rawPath: string): string {
  if (!rawPath || rawPath === '/') return '/';
  return routeImporters[rawPath] ? rawPath : '/';
}

export function prefetchRouteChunk(path: string) {
  const normalized = normalizeAdminPath(path);
  if (prefetchedPaths.has(normalized)) return;
  const importer = routeImporters[normalized];
  if (!importer) return;
  prefetchedPaths.add(normalized);
  void importer().catch(() => {
    prefetchedPaths.delete(normalized);
  });
}

/**
 * Warms the primary React Query cache keys for the target route in parallel with chunk loading
 * so hovering a sidebar link or landing directly avoids client/network waterfalls.
 */
export function prefetchRouteData(queryClient: QueryClient, path: string) {
  const normalized = normalizeAdminPath(path);
  const opts = { staleTime: DATA_PREFETCH_STALE_MS };

  switch (normalized) {
    case '/':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'overview'],
        queryFn: () => adminApi.getOverview(),
        ...opts,
      });
      void queryClient.prefetchQuery({
        queryKey: ['api', 'health'],
        queryFn: () => adminApi.getHealth(),
        ...opts,
      });
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'audit-logs', 'recent'],
        queryFn: () => adminApi.listAuditLogs(),
        ...opts,
      });
      break;
    case '/analytics':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'ga4', 'status'],
        queryFn: () => adminApi.getGa4Status(),
        ...opts,
      });
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'analytics', 30],
        queryFn: () => adminApi.getAnalytics(30),
        ...opts,
      });
      break;
    case '/projects':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'projects'],
        queryFn: () => adminApi.listProjects(),
        ...opts,
      });
      break;
    case '/experience':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'experiences'],
        queryFn: () => adminApi.listExperiences(),
        ...opts,
      });
      break;
    case '/certifications':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'certifications'],
        queryFn: () => adminApi.listCertifications(),
        ...opts,
      });
      break;
    case '/social-links':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'social-links'],
        queryFn: () => adminApi.listSocialLinks(),
        ...opts,
      });
      break;
    case '/media':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'media', 'all', '', 'ready', '', 24],
        queryFn: () => adminApi.listMedia({ status: 'ready', limit: 24 }),
        ...opts,
      });
      break;
    case '/resume':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'resumes'],
        queryFn: () => adminApi.listResumes(),
        ...opts,
      });
      break;
    case '/enquiries':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'enquiries', 'all', ''],
        queryFn: () => adminApi.listEnquiries({ status: 'all' }),
        ...opts,
      });
      break;
    case '/mail':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'mail', 'messages', 'all', ''],
        queryFn: () => adminApi.listMailMessages({ direction: 'all' }),
        ...opts,
      });
      break;
    case '/gmail':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'gmail', 'status'],
        queryFn: () => adminApi.getGmailStatus(),
        ...opts,
      });
      break;
    case '/settings':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'settings'],
        queryFn: () => adminApi.getSiteSettings(),
        ...opts,
      });
      break;
    case '/security':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'sessions'],
        queryFn: () => adminApi.listSessions(),
        ...opts,
      });
      break;
    case '/operations':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'operations', 'status'],
        queryFn: () => adminApi.getOperationsStatus(),
        ...opts,
      });
      break;
    case '/audit-logs':
      void queryClient.prefetchQuery({
        queryKey: ['admin', 'audit-logs', 'all', '', ''],
        queryFn: () => adminApi.listAuditLogs({ result: 'all', limit: 100 }),
        ...opts,
      });
      break;
    default:
      break;
  }
}

export function prefetchRoute(queryClient: QueryClient, path: string) {
  prefetchRouteChunk(path);
  prefetchRouteData(queryClient, path);
}

export function scheduleIdleRoutePrefetch() {
  if (typeof window === 'undefined') return () => {};
  const corePaths = [
    '/',
    '/analytics',
    '/projects',
    '/social-links',
    '/certifications',
    '/media',
    '/enquiries',
    '/settings',
  ];

  let cancelled = false;
  const run = () => {
    if (cancelled) return;
    corePaths.forEach((p, idx) => {
      window.setTimeout(() => {
        if (!cancelled) prefetchRouteChunk(p);
      }, idx * 90);
    });
  };

  if ('requestIdleCallback' in globalThis) {
    const id = globalThis.requestIdleCallback(run, { timeout: 900 });
    return () => {
      cancelled = true;
      globalThis.cancelIdleCallback(id);
    };
  }
  const timer = globalThis.setTimeout(run, 350);
  return () => {
    cancelled = true;
    globalThis.clearTimeout(timer);
  };
}
