import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ComponentType, type ReactNode, type SVGProps } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { adminApi } from '../../lib/apiClient.js';
import { useAuth } from '../../lib/authContext.js';
import {
  prefetchRoute,
  prefetchRouteChunk,
  prefetchRouteData,
  scheduleIdleRoutePrefetch,
} from '../../lib/routePrefetch.js';
import { CommandPalette } from './CommandPalette.js';
import { ThemeToggleButton } from '../ui/Primitives.js';
import {
  ActivityIcon,
  AnalyticsIcon,
  AwardIcon,
  BriefcaseIcon,
  ClipboardIcon,
  CloseIcon,
  DashboardIcon,
  ExternalLinkIcon,
  FileTextIcon,
  ImageIcon,
  InboxIcon,
  LogOutIcon,
  MailIcon,
  MenuIcon,
  ProjectsIcon,
  SearchIcon,
  ShareIcon,
  ShieldIcon,
  SlidersIcon,
} from '../ui/Icons.js';

interface NavItem {
  to: string;
  label: string;
  tag?: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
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

export const MOBILE_DOCK_ITEMS: Array<{
  to: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}> = [
  { to: '/', label: 'Overview', icon: DashboardIcon },
  { to: '/projects', label: 'Projects', icon: ProjectsIcon },
  { to: '/certifications', label: 'Certs', icon: AwardIcon },
  { to: '/enquiries', label: 'Inbox', icon: InboxIcon },
  { to: '/settings', label: 'Controls', icon: SlidersIcon },
];

const PUBLIC_WEB_URL =
  (import.meta.env.VITE_PUBLIC_WEB_URL as string | undefined) || CANONICAL_IDENTITY.websiteUrl;

function getInitials(name?: string | null) {
  if (!name) return 'CH';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function AdminLayout({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { status, session, optimisticDisplayName, logout } = useAuth();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  } | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => adminApi.getSiteSettings(),
    enabled: status === 'authenticated',
    staleTime: 60_000,
  });

  useEffect(() => {
    const prefs = settingsQuery.data?.adminPreferences;
    if (!prefs) return;
    document.documentElement.dataset.reducedMotion = prefs.reducedMotionOverride || 'system';
    document.documentElement.dataset.density = prefs.compactDensity ? 'compact' : 'default';
  }, [settingsQuery.data?.adminPreferences]);

  useEffect(() => {
    prefetchRouteChunk(location.pathname);
    prefetchRouteData(queryClient, location.pathname);
  }, [location.pathname, queryClient]);

  useEffect(() => {
    const cancelIdle = scheduleIdleRoutePrefetch();
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(
        e as unknown as {
          prompt: () => Promise<void>;
          userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
        },
      );
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    return () => {
      cancelIdle();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    };
  }, []);

  let activeGroupLabel = 'Workspace';
  let activeNavLabel = 'Admin Console';
  for (const group of NAV_GROUPS) {
    const match = group.items.find((item) => item.to === location.pathname);
    if (match) {
      activeGroupLabel = group.label;
      activeNavLabel = match.label;
      break;
    }
  }

  const resolvedDisplayName = session?.displayName || optimisticDisplayName || 'Chandraprakash C';
  const initials = getInitials(resolvedDisplayName || CANONICAL_IDENTITY.name);

  const renderSidebarInner = (isMobile = false) => (
    <div className="flex h-full flex-col">
      {/* Pinned Brand Header */}
      <div className="shrink-0 border-b border-[var(--border-subtle)] px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/"
            onClick={() => setDrawerOpen(false)}
            className="flex min-w-0 items-center gap-2.5"
          >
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
          </Link>
          {isMobile ? (
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Independent Scrollable Nav Region (no clipped footer) */}
      <nav aria-label="Admin sections" className="flex-1 space-y-4 overflow-y-auto px-3 py-3.5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="mb-1 px-2.5 text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === '/'}
                      onMouseEnter={() => prefetchRoute(queryClient, item.to)}
                      onFocus={() => prefetchRoute(queryClient, item.to)}
                      onTouchStart={() => prefetchRoute(queryClient, item.to)}
                      onClick={() => setDrawerOpen(false)}
                      className={({ isActive }) =>
                        `flex min-h-[34px] items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] transition-all duration-150 ${
                          isActive
                            ? 'bg-[var(--accent)] font-semibold text-white shadow-sm shadow-blue-600/25'
                            : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon
                              className={`h-4 w-4 shrink-0 ${
                                isActive ? 'text-white' : 'text-[var(--text-muted)]'
                              }`}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.tag ? (
                            <span
                              className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-[var(--bg-muted)] text-[var(--text-muted)]'
                              }`}
                            >
                              {item.tag}
                            </span>
                          ) : null}
                        </>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Pinned Bottom User Profile Card */}
      <div className="shrink-0 border-t border-[var(--border-subtle)] p-3">
        <div className="admin-surface flex items-center gap-2.5 rounded-xl p-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[11px] font-bold text-white">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {resolvedDisplayName}
            </p>
            <p className="truncate font-mono text-[10px] font-medium text-[var(--accent)]">
              {status === 'loading' ? 'verifying session...' : 'super_admin'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            title="Sign out"
            aria-label="Sign out"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--bg-muted)] hover:text-rose-500"
          >
            <LogOutIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:h-dvh lg:overflow-hidden">
      {/* Desktop Sticky / Pinned Left Rail */}
      <aside className="admin-sidebar hidden h-full w-60 shrink-0 border-r lg:block">
        <div className="sticky top-0 h-full">{renderSidebarInner(false)}</div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {drawerOpen ? (
        <div
          className="admin-backdrop-in fixed inset-0 z-40 flex bg-black/65 backdrop-blur-xs lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <aside className="admin-sidebar h-full w-72 max-w-[85vw] border-r shadow-2xl">
            {renderSidebarInner(true)}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col lg:h-full lg:overflow-hidden">
        <header className="admin-sidebar sticky top-0 z-30 flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2.5 backdrop-blur-md sm:gap-3 sm:px-7 lg:px-10">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] lg:hidden"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
            >
              <MenuIcon className="h-5 w-5" />
            </button>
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
              <h1 className="truncate text-sm font-bold tracking-tight sm:text-lg">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] sm:w-auto sm:gap-2 sm:border sm:border-[var(--border-subtle)] sm:bg-[var(--bg-surface)] sm:px-3.5 sm:text-xs sm:text-[var(--text-muted)] sm:hover:border-[var(--border-strong)]"
            >
              <SearchIcon className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" />
              <span className="hidden md:inline">Quick jump...</span>
              <kbd className="hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)] sm:inline">
                Ctrl K
              </kbd>
            </button>

            <ThemeToggleButton variant="topbar" />

            {installPrompt ? (
              <button
                type="button"
                onClick={() => {
                  void installPrompt.prompt().then(() => setInstallPrompt(null));
                }}
                title="Install Admin App"
                className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]"
              >
                <span>Install App</span>
              </button>
            ) : null}

            <a
              href={PUBLIC_WEB_URL}
              target="_blank"
              rel="noopener noreferrer"
              title="View Live Site"
              aria-label="View Live Site"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] sm:w-auto sm:gap-1.5 sm:border sm:border-[var(--border-subtle)] sm:bg-[var(--bg-surface)] sm:px-3.5 sm:text-xs sm:font-medium sm:text-[var(--text-primary)] sm:hover:border-[var(--border-strong)] sm:hover:bg-[var(--bg-surface-hover)]"
            >
              <span className="hidden sm:inline">View Live Site</span>
              <ExternalLinkIcon className="h-4 w-4 text-current sm:h-3.5 sm:w-3.5 sm:text-[var(--text-muted)]" />
            </a>
          </div>
        </header>

        <div className="flex-1 lg:overflow-y-auto">
          <main className="w-full min-w-0 px-5 py-5 pb-28 sm:px-7 sm:py-7 sm:pb-28 lg:px-10 lg:py-8 lg:pb-12">
            {children}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Dock Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="admin-sidebar fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t px-1 py-1.5 backdrop-blur-md lg:hidden"
      >
        {MOBILE_DOCK_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onMouseEnter={() => prefetchRoute(queryClient, item.to)}
              onTouchStart={() => prefetchRoute(queryClient, item.to)}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-medium transition ${
                  isActive
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
