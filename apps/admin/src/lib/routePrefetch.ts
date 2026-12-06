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

export function prefetchRouteChunk(path: string) {
  if (prefetchedPaths.has(path)) return;
  const importer = routeImporters[path];
  if (!importer) return;
  prefetchedPaths.add(path);
  void importer().catch(() => {
    prefetchedPaths.delete(path);
  });
}

export function scheduleIdleRoutePrefetch() {
  if (typeof window === 'undefined') return () => {};
  const corePaths = [
    '/analytics',
    '/projects',
    '/certifications',
    '/media',
    '/social-links',
    '/enquiries',
  ];

  let cancelled = false;
  const run = () => {
    if (cancelled) return;
    corePaths.forEach((p, idx) => {
      window.setTimeout(() => {
        if (!cancelled) prefetchRouteChunk(p);
      }, idx * 140);
    });
  };

  if ('requestIdleCallback' in globalThis) {
    const id = globalThis.requestIdleCallback(run, { timeout: 1500 });
    return () => {
      cancelled = true;
      globalThis.cancelIdleCallback(id);
    };
  }
  const timer = globalThis.setTimeout(run, 600);
  return () => {
    cancelled = true;
    globalThis.clearTimeout(timer);
  };
}
