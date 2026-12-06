import { CANONICAL_IDENTITY } from '@portfolio/shared';
import {
  ActivityIcon,
  AnalyticsIcon,
  AwardIcon,
  BriefcaseIcon,
  ClipboardIcon,
  DashboardIcon,
  FileTextIcon,
  ImageIcon,
  InboxIcon,
  MailIcon,
  ProjectsIcon,
  ShareIcon,
  ShieldIcon,
  SlidersIcon,
} from './Icons.js';

/**
 * Component-matched skeleton loaders mirroring exact layout geometry
 * across every page and lazy-loaded route in the Admin Control Plane.
 */

const SHELL_NAV_GROUPS = [
  {
    label: 'Workspace',
    items: [
      { to: '/', label: 'Overview', icon: DashboardIcon },
      { to: '/analytics', label: 'Analytics', icon: AnalyticsIcon },
    ],
  },
  {
    label: 'CMS & Media',
    items: [
      { to: '/projects', label: 'Projects', icon: ProjectsIcon },
      { to: '/experience', label: 'Experience', icon: BriefcaseIcon },
      { to: '/certifications', label: 'Certifications', icon: AwardIcon },
      { to: '/social-links', label: 'Social Links', icon: ShareIcon },
      { to: '/media', label: 'Media Library', icon: ImageIcon },
      { to: '/resume', label: 'Resume Manager', icon: FileTextIcon },
    ],
  },
  {
    label: 'Communications',
    items: [
      { to: '/enquiries', label: 'Contact Enquiries', icon: InboxIcon },
      { to: '/mail', label: 'Portfolio Mail', tag: 'Resend', icon: MailIcon },
      { to: '/gmail', label: 'Gmail Mailbox', tag: 'OAuth', icon: MailIcon },
    ],
  },
  {
    label: 'Control Plane',
    items: [
      { to: '/settings', label: 'Site Controls', icon: SlidersIcon },
      { to: '/security', label: 'Security & Sessions', icon: ShieldIcon },
      { to: '/operations', label: 'Operations & Health', icon: ActivityIcon },
      { to: '/audit-logs', label: 'Audit Log', icon: ClipboardIcon },
    ],
  },
];

const SHELL_MOBILE_DOCK = [
  { to: '/', label: 'Overview', icon: DashboardIcon },
  { to: '/projects', label: 'Projects', icon: ProjectsIcon },
  { to: '/certifications', label: 'Certs', icon: AwardIcon },
  { to: '/enquiries', label: 'Inbox', icon: InboxIcon },
  { to: '/settings', label: 'Controls', icon: SlidersIcon },
];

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
  let activeGroupLabel = 'Workspace';
  let activeNavLabel = 'Admin Console';
  for (const group of SHELL_NAV_GROUPS) {
    const match = group.items.find((item) => item.to === pathname);
    if (match) {
      activeGroupLabel = group.label;
      activeNavLabel = match.label;
      break;
    }
  }

  return (
    <div
      role="status"
      aria-label="Loading administrator workspace"
      className="flex min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:h-dvh lg:overflow-hidden"
    >
      {/* Instant Left Sidebar Chrome (renders immediately at Frame 1) */}
      <aside className="admin-sidebar hidden h-full w-60 shrink-0 border-r lg:block">
        <div className="flex h-full flex-col">
          <div className="shrink-0 border-b border-[var(--border-subtle)] px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] font-mono text-[11px] font-bold text-white shadow-sm shadow-blue-600/30">
                0x
              </span>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold tracking-tight text-[var(--text-primary)]">
                  {CANONICAL_IDENTITY.handle}
                </p>
                <p className="truncate text-[10px] font-medium text-[var(--text-muted)]">
                  Control Plane
                </p>
              </div>
            </div>
          </div>

          <nav
            aria-label="Admin sections preview"
            className="flex-1 space-y-4 overflow-y-auto px-3 py-3.5"
          >
            {SHELL_NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <p className="mb-1 px-2.5 text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">
                  {group.label}
                </p>
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = item.to === pathname;
                    return (
                      <li key={item.to}>
                        <div
                          className={`flex min-h-[34px] items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] ${
                            active
                              ? 'bg-[var(--accent)] font-semibold text-white shadow-sm shadow-blue-600/25'
                              : 'font-medium text-[var(--text-secondary)]'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon
                              className={`h-4 w-4 shrink-0 ${
                                active ? 'text-white' : 'text-[var(--text-muted)]'
                              }`}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {'tag' in item && item.tag ? (
                            <span
                              className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                                active
                                  ? 'bg-white/20 text-white'
                                  : 'bg-[var(--bg-muted)] text-[var(--text-muted)]'
                              }`}
                            >
                              {item.tag}
                            </span>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <div className="shrink-0 border-t border-[var(--border-subtle)] p-3">
            <div className="admin-surface flex items-center gap-2.5 rounded-xl p-2.5">
              <SkeletonBlock className="h-8 w-8 rounded-lg" />
              <div className="flex-1 space-y-1.5">
                <SkeletonBlock className="h-3 w-24" />
                <SkeletonBlock className="h-2.5 w-16" />
              </div>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:h-full lg:overflow-hidden">
        <header className="admin-sidebar sticky top-0 z-30 flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2.5 backdrop-blur-md sm:gap-3 sm:px-7 lg:px-10">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-medium text-[var(--text-muted)] sm:text-[11px]">
              <span className="truncate font-semibold uppercase tracking-wider text-[var(--accent)]">
                {activeGroupLabel}
              </span>
              <span aria-hidden="true" className="hidden sm:inline">
                /
              </span>
              <span className="hidden truncate sm:inline">{CANONICAL_IDENTITY.handle}</span>
            </div>
            <p className="truncate text-sm font-bold tracking-tight sm:text-lg">{activeNavLabel}</p>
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
        className="admin-sidebar fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t px-1 py-1.5 backdrop-blur-md lg:hidden"
      >
        {SHELL_MOBILE_DOCK.map((item) => {
          const Icon = item.icon;
          const active = item.to === pathname;
          return (
            <div
              key={item.to}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-medium ${
                active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.label}</span>
            </div>
          );
        })}
      </nav>
    </div>
  );
}
