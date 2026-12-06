/**
 * Component-matched skeleton loaders mirroring exact layout geometry
 * across every page and lazy-loaded route in the Admin Control Plane.
 */

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`admin-skeleton rounded-lg ${className}`} />;
}

export function CompactToolbarSkeleton({ withFilter = true }: { withFilter?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <SkeletonBlock className="h-10 flex-1 rounded-xl" />
      {withFilter ? <SkeletonBlock className="h-10 w-10 shrink-0 rounded-xl" /> : null}
      <SkeletonBlock className="h-10 w-28 shrink-0 rounded-xl sm:w-36" />
    </div>
  );
}

export function OverviewSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading dashboard overview">
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-2">
          <SkeletonBlock className="h-6 w-28 rounded-full" />
          <SkeletonBlock className="h-6 w-28 rounded-full" />
        </div>
        <SkeletonBlock className="h-9 w-24 rounded-lg" />
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="admin-surface rounded-2xl p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1 space-y-2.5">
                <SkeletonBlock className="h-3.5 w-28" />
                <SkeletonBlock className="h-8 w-16" />
                <SkeletonBlock className="h-3 w-36" />
              </div>
              <SkeletonBlock className="h-10 w-10 rounded-xl" />
            </div>
          </div>
        ))}
      </div>

      <div className="admin-surface rounded-2xl p-5">
        <SkeletonBlock className="mb-4 h-4 w-44" />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <SkeletonBlock key={idx} className="h-11 rounded-xl" />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, idx) => (
          <div key={idx} className="admin-surface space-y-3 rounded-2xl p-5">
            <SkeletonBlock className="h-4 w-44" />
            <SkeletonBlock className="h-3 w-64 max-w-full" />
            <div className="space-y-2.5 pt-2">
              {Array.from({ length: 4 }).map((__, rIdx) => (
                <SkeletonBlock key={rIdx} className="h-11 w-full rounded-xl" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CardsGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="space-y-4" role="status" aria-label="Loading cards">
      <CompactToolbarSkeleton />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: count }).map((_, idx) => (
          <div key={idx} className="admin-surface overflow-hidden rounded-2xl">
            <SkeletonBlock className="aspect-[16/9] w-full rounded-none" />
            <div className="space-y-3 p-4">
              <div className="space-y-1.5">
                <SkeletonBlock className="h-4 w-3/4" />
                <SkeletonBlock className="h-3 w-1/2" />
              </div>
              <SkeletonBlock className="h-8 w-full" />
              <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                <div className="flex gap-1.5">
                  <SkeletonBlock className="h-8 w-16 rounded-lg" />
                  <SkeletonBlock className="h-8 w-14 rounded-lg" />
                </div>
                <SkeletonBlock className="h-8 w-16 rounded-lg" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MediaLibrarySkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading Cloudflare R2 media library">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="admin-surface space-y-2 rounded-2xl p-4">
            <SkeletonBlock className="h-3 w-24" />
            <SkeletonBlock className="h-6 w-20" />
          </div>
        ))}
      </div>
      <CompactToolbarSkeleton />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="admin-surface overflow-hidden rounded-2xl">
            <SkeletonBlock className="aspect-[16/10] w-full rounded-none" />
            <div className="space-y-2.5 p-4">
              <SkeletonBlock className="h-4 w-2/3" />
              <SkeletonBlock className="h-3 w-1/3" />
              <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                <SkeletonBlock className="h-8 w-20 rounded-lg" />
                <SkeletonBlock className="h-8 w-16 rounded-lg" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ExperienceListSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading experience records">
      <CompactToolbarSkeleton />
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div key={idx} className="admin-surface space-y-3 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1.5">
                <SkeletonBlock className="h-4 w-56 max-w-full" />
                <SkeletonBlock className="h-3 w-36" />
              </div>
              <div className="flex gap-2">
                <SkeletonBlock className="h-8 w-20 rounded-full" />
                <SkeletonBlock className="h-8 w-16 rounded-lg" />
              </div>
            </div>
            <SkeletonBlock className="h-10 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function SocialLinksSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading social links">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <SkeletonBlock className="h-5 w-52" />
          <SkeletonBlock className="h-3 w-72 max-w-full" />
        </div>
        <div className="flex gap-2">
          <SkeletonBlock className="h-9 w-28 rounded-lg" />
          <SkeletonBlock className="h-9 w-36 rounded-lg" />
        </div>
      </div>
      <div className="space-y-2.5">
        {Array.from({ length: 7 }).map((_, idx) => (
          <div
            key={idx}
            className="admin-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3.5"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <SkeletonBlock className="h-10 w-10 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <SkeletonBlock className="h-4 w-32" />
                <SkeletonBlock className="h-3 w-56 max-w-full" />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <SkeletonBlock className="h-8 w-16 rounded-lg" />
              <SkeletonBlock className="h-6 w-12 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalyticsBodySkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading analytics reports">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 12 }).map((_, idx) => (
          <div key={idx} className="admin-surface space-y-2 rounded-2xl p-4">
            <SkeletonBlock className="h-3 w-20" />
            <SkeletonBlock className="h-7 w-16" />
            <SkeletonBlock className="h-4 w-12 rounded-full" />
          </div>
        ))}
      </div>

      <div className="admin-surface space-y-3 rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <div className="space-y-1.5">
            <SkeletonBlock className="h-4 w-32" />
            <SkeletonBlock className="h-3 w-48" />
          </div>
          <SkeletonBlock className="h-8 w-52 rounded-xl" />
        </div>
        <SkeletonBlock className="h-56 w-full rounded-xl" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div key={idx} className="admin-surface space-y-3 rounded-2xl p-5">
            <SkeletonBlock className="h-4 w-32" />
            <SkeletonBlock className="h-44 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalyticsSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading analytics telemetry">
      <div className="admin-surface space-y-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: 7 }).map((_, idx) => (
              <SkeletonBlock key={idx} className="h-9 w-16 rounded-full" />
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <SkeletonBlock className="h-9 w-28 rounded-full" />
            <SkeletonBlock className="h-9 w-20 rounded-full" />
            <SkeletonBlock className="h-9 w-16 rounded-full" />
            <SkeletonBlock className="h-9 w-24 rounded-full" />
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2.5">
          <SkeletonBlock className="h-3 w-56 max-w-full" />
          <SkeletonBlock className="h-3 w-36" />
        </div>
      </div>

      <div className="flex gap-2 overflow-hidden pb-1">
        {Array.from({ length: 9 }).map((_, idx) => (
          <SkeletonBlock key={idx} className="h-9 w-24 shrink-0 rounded-full" />
        ))}
      </div>

      <AnalyticsBodySkeleton />
    </div>
  );
}

export function InboxSplitSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading inbox">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {Array.from({ length: 4 }).map((_, idx) => (
            <SkeletonBlock key={idx} className="h-9 w-20 rounded-lg" />
          ))}
        </div>
        <SkeletonBlock className="h-9 w-24 rounded-lg" />
      </div>
      <CompactToolbarSkeleton withFilter={false} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="admin-surface space-y-2.5 rounded-2xl p-4 lg:col-span-5">
          {Array.from({ length: 5 }).map((_, idx) => (
            <SkeletonBlock key={idx} className="h-16 w-full rounded-xl" />
          ))}
        </div>
        <div className="admin-surface hidden space-y-3 rounded-2xl p-6 lg:col-span-7 lg:block">
          <SkeletonBlock className="h-5 w-48" />
          <SkeletonBlock className="h-4 w-64" />
          <SkeletonBlock className="h-40 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function TablePageSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading data">
      <CompactToolbarSkeleton withFilter />
      <div className="admin-surface space-y-2.5 rounded-2xl p-4">
        {Array.from({ length: 6 }).map((_, idx) => (
          <SkeletonBlock key={idx} className="h-12 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export function RouteSuspenseFallback({ pathname }: { pathname: string }) {
  if (pathname === '/') return <OverviewSkeleton />;
  if (pathname.startsWith('/analytics')) return <AnalyticsSkeleton />;
  if (pathname.startsWith('/projects') || pathname.startsWith('/certifications')) {
    return <CardsGridSkeleton />;
  }
  if (pathname.startsWith('/experience')) return <ExperienceListSkeleton />;
  if (pathname.startsWith('/media')) return <MediaLibrarySkeleton />;
  if (pathname.startsWith('/social-links')) return <SocialLinksSkeleton />;
  if (
    pathname.startsWith('/enquiries') ||
    pathname.startsWith('/mail') ||
    pathname.startsWith('/gmail')
  ) {
    return <InboxSplitSkeleton />;
  }
  return <TablePageSkeleton />;
}

/**
 * Full-page layout-matched skeleton shown immediately on initial admin load
 * instead of a centered preloader spinner.
 */
export function AdminShellSkeleton({ pathname }: { pathname: string }) {
  return (
    <div
      role="status"
      aria-label="Loading administrator workspace"
      className="flex min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:h-dvh lg:overflow-hidden"
    >
      <aside className="admin-sidebar hidden h-full w-60 shrink-0 border-r lg:block">
        <div className="flex h-full flex-col justify-between p-4">
          <div className="space-y-6">
            <div className="flex items-center gap-3 px-2 py-1">
              <SkeletonBlock className="h-9 w-9 rounded-xl" />
              <div className="space-y-1.5">
                <SkeletonBlock className="h-4 w-24" />
                <SkeletonBlock className="h-2.5 w-20" />
              </div>
            </div>
            <div className="space-y-4">
              {[2, 6, 3, 4].map((count, gIdx) => (
                <div key={gIdx} className="space-y-1.5">
                  <SkeletonBlock className="mx-2 h-2.5 w-20" />
                  {Array.from({ length: count }).map((_, iIdx) => (
                    <SkeletonBlock key={iIdx} className="h-8 w-full rounded-xl" />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="admin-surface flex items-center gap-2.5 rounded-2xl p-2.5">
            <SkeletonBlock className="h-8 w-8 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <SkeletonBlock className="h-3 w-24" />
              <SkeletonBlock className="h-2.5 w-16" />
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:h-full lg:overflow-hidden">
        <header className="admin-sidebar sticky top-0 z-30 flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2.5 sm:gap-3 sm:px-7 lg:px-10">
          <div className="flex items-center gap-3">
            <SkeletonBlock className="h-9 w-9 rounded-full lg:hidden" />
            <div className="space-y-1.5">
              <SkeletonBlock className="h-2.5 w-24" />
              <SkeletonBlock className="h-5 w-36" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <SkeletonBlock className="h-9 w-9 rounded-full sm:w-40" />
            <SkeletonBlock className="h-9 w-9 rounded-full" />
            <SkeletonBlock className="h-9 w-9 rounded-full sm:w-28" />
          </div>
        </header>

        <div className="flex-1 lg:overflow-y-auto">
          <main className="w-full min-w-0 px-5 py-5 pb-28 sm:px-7 sm:py-7 sm:pb-28 lg:px-10 lg:py-8 lg:pb-12">
            <RouteSuspenseFallback pathname={pathname} />
          </main>
        </div>
      </div>

      <nav
        aria-hidden="true"
        className="admin-sidebar fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 gap-2 border-t px-3 py-2 lg:hidden"
      >
        {Array.from({ length: 5 }).map((_, idx) => (
          <SkeletonBlock key={idx} className="h-10 rounded-xl" />
        ))}
      </nav>
    </div>
  );
}
