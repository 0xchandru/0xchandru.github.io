import { useEffect, useState, type ComponentType, type ReactNode, type SVGProps } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { useAuth } from '../../lib/authContext.js';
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
  UserIcon,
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

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { to: '/', label: 'Overview', icon: DashboardIcon },
      { to: '/analytics', label: 'Analytics', icon: AnalyticsIcon },
    ],
  },
  {
    label: 'Portfolio CMS',
    items: [
      { to: '/projects', label: 'Projects', icon: ProjectsIcon },
      { to: '/experience', label: 'Experience', icon: BriefcaseIcon },
      { to: '/certifications', label: 'Certifications', icon: AwardIcon },
      { to: '/profile', label: 'Profile & Skills', icon: UserIcon },
      { to: '/social-links', label: 'Social Links', icon: ShareIcon },
    ],
  },
  {
    label: 'Media & Resume',
    items: [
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
    label: 'Control & Security',
    items: [
      { to: '/settings', label: 'Site Controls', icon: SlidersIcon },
      { to: '/security', label: 'Security & Sessions', icon: ShieldIcon },
      { to: '/operations', label: 'Operations & Health', icon: ActivityIcon },
      { to: '/audit-logs', label: 'Audit Log', icon: ClipboardIcon },
    ],
  },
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
  const { session, logout } = useAuth();
  const location = useLocation();
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const drawerOpen = drawerPath === location.pathname;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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

  const initials = getInitials(session?.displayName || CANONICAL_IDENTITY.name);

  const sidebarContent = (isMobile = false) => (
    <div className="flex h-full flex-col justify-between px-3.5 py-4">
      <div>
        <div className="mb-5 flex items-center justify-between px-2">
          <Link to="/" className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] font-mono text-xs font-bold text-white shadow-sm shadow-blue-600/30">
              0x
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-[var(--text-primary)]">
                {CANONICAL_IDENTITY.handle}
              </p>
              <p className="truncate text-[11px] font-medium text-[var(--text-muted)]">
                Admin Control Plane
              </p>
            </div>
          </Link>
          {isMobile ? (
            <button
              type="button"
              onClick={() => setDrawerPath(null)}
              aria-label="Close navigation menu"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <nav aria-label="Admin sections" className="space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">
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
                        className={({ isActive }) =>
                          `flex min-h-[38px] items-center justify-between rounded-xl px-3 py-2 text-[13px] transition-all duration-150 ${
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
      </div>

      <div className="mt-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-xs font-bold text-white shadow-sm shadow-blue-600/20">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {session?.displayName || 'Chandraprakash C'}
            </p>
            <p className="truncate font-mono text-[10px] font-medium text-[var(--accent)]">
              super_admin
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            title="Sign out"
            aria-label="Sign out"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--bg-muted)] hover:text-rose-500"
          >
            <LogOutIcon className="h-4 w-4" />
          </button>
        </div>
        {session?.email ? (
          <p className="mt-2 truncate border-t border-[var(--border-subtle)] pt-2 font-mono text-[10px] text-[var(--text-muted)]">
            {session.email}
          </p>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop sidebar */}
      <aside className="admin-sidebar hidden w-64 shrink-0 border-r lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent(false)}</div>
      </aside>

      {/* Mobile navigation drawer */}
      {drawerOpen ? (
        <div
          className="admin-backdrop-in fixed inset-0 z-40 flex bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerPath(null);
          }}
        >
          <aside className="admin-sidebar h-full w-72 max-w-[85vw] overflow-y-auto border-r shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="admin-sidebar sticky top-0 z-30 flex items-center justify-between gap-3 border-b px-4 py-3 backdrop-blur-md lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="admin-surface inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] lg:hidden"
              onClick={() => setDrawerPath(location.pathname)}
              aria-label="Open navigation menu"
            >
              <MenuIcon className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-[10px] font-semibold uppercase tracking-widest text-[var(--accent)]">
                {activeGroupLabel}
              </p>
              <h1 className="truncate text-base font-bold tracking-tight sm:text-lg">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              className="admin-surface inline-flex min-h-[36px] items-center gap-2.5 rounded-lg px-2.5 text-xs text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] sm:px-3"
            >
              <SearchIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden md:inline">Quick jump...</span>
              <kbd className="hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)] sm:inline">
                Ctrl K
              </kbd>
            </button>

            <ThemeToggleButton />

            <a
              href={PUBLIC_WEB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="admin-surface inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]"
            >
              <span className="hidden sm:inline">View Live Site</span>
              <span className="sm:hidden">Live</span>
              <ExternalLinkIcon className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            </a>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
