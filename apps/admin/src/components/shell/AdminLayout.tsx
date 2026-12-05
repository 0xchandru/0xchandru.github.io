import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { useAuth } from '../../lib/authContext.js';
import { useTheme, type ThemePreference } from '../../lib/theme.js';
import { CommandPalette } from './CommandPalette.js';
import { Button } from '../ui/Primitives.js';

interface NavGroup {
  label: string;
  items: Array<{ to: string; label: string; tag?: string }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { to: '/', label: 'Overview' },
      { to: '/analytics', label: 'Analytics' },
    ],
  },
  {
    label: 'Portfolio CMS',
    items: [
      { to: '/projects', label: 'Projects' },
      { to: '/experience', label: 'Experience' },
      { to: '/certifications', label: 'Certifications' },
      { to: '/profile', label: 'Profile & Skills' },
      { to: '/social-links', label: 'Social Links' },
    ],
  },
  {
    label: 'Media & Resume',
    items: [
      { to: '/media', label: 'Media Library' },
      { to: '/resume', label: 'Resume Manager' },
    ],
  },
  {
    label: 'Communications',
    items: [
      { to: '/enquiries', label: 'Contact Enquiries' },
      { to: '/mail', label: 'Portfolio Mail', tag: 'Resend' },
      { to: '/gmail', label: 'Gmail Mailbox', tag: 'OAuth' },
    ],
  },
  {
    label: 'Control & Security',
    items: [
      { to: '/settings', label: 'Site Controls' },
      { to: '/security', label: 'Security & Sessions' },
      { to: '/operations', label: 'Operations & Health' },
      { to: '/audit-logs', label: 'Audit Log' },
    ],
  },
];

const PUBLIC_WEB_URL =
  (import.meta.env.VITE_PUBLIC_WEB_URL as string | undefined) || CANONICAL_IDENTITY.websiteUrl;

export function AdminLayout({ children }: { children: ReactNode }) {
  const { session, logout } = useAuth();
  const { preference, setPreference } = useTheme();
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

  const currentNav = NAV_GROUPS.flatMap((g) => g.items).find(
    (item) => item.to === location.pathname,
  );
  const pageTitle = currentNav?.label ?? 'Admin Console';

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <Link to="/" className="mb-6 flex items-center justify-between px-2">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent)]">
              {CANONICAL_IDENTITY.handle}
            </p>
            <p className="text-sm font-semibold">Admin Control Plane</p>
          </div>
        </Link>

        <nav aria-label="Admin sections" className="space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {group.label}
              </p>
              <ul className="space-y-1">
                {group.items.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === '/'}
                      className={({ isActive }) =>
                        `flex min-h-[40px] items-center justify-between rounded-lg px-3 py-2 text-sm transition ${
                          isActive
                            ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
                        }`
                      }
                    >
                      <span>{item.label}</span>
                      {item.tag ? (
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          {item.tag}
                        </span>
                      ) : null}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="mt-6 border-t border-[var(--border-subtle)] pt-4">
        <p className="truncate text-xs font-medium">{session?.displayName || 'Chandraprakash C'}</p>
        <p className="truncate text-[11px] text-[var(--text-muted)]">{session?.email}</p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="mt-3 w-full"
          onClick={() => void logout()}
        >
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop sidebar */}
      <aside className="admin-surface hidden w-64 shrink-0 border-r border-t-0 border-b-0 border-l-0 lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent}</div>
      </aside>

      {/* Mobile drawer */}
      {drawerOpen ? (
        <div
          className="fixed inset-0 z-40 flex bg-black/50 lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerPath(null);
          }}
        >
          <aside className="admin-surface h-full w-64 overflow-y-auto">{sidebarContent}</aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="admin-surface sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-t-0 border-r-0 border-l-0 px-4 py-3 lg:px-8">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="lg:hidden"
              onClick={() => setDrawerPath(location.pathname)}
              aria-label="Open navigation menu"
            >
              Menu
            </Button>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                {CANONICAL_IDENTITY.handle} / admin
              </p>
              <h1 className="text-base font-semibold tracking-tight">{pageTitle}</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setPaletteOpen(true)}
            >
              <span>Command</span>
              <kbd className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[10px]">
                Ctrl+K
              </kbd>
            </Button>

            <label className="sr-only" htmlFor="admin-theme-select">
              Theme preference
            </label>
            <select
              id="admin-theme-select"
              value={preference}
              onChange={(e) => setPreference(e.target.value as ThemePreference)}
              className="admin-input w-auto py-1.5 text-xs"
              aria-label="Theme mode"
            >
              <option value="system">Theme: System</option>
              <option value="dark">Theme: Dark</option>
              <option value="light">Theme: Light</option>
            </select>

            <a
              href={PUBLIC_WEB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="admin-surface inline-flex min-h-[36px] items-center rounded-lg px-3 py-1.5 text-xs font-medium hover:border-[var(--border-strong)]"
            >
              View Live Site
            </a>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 lg:p-8">{children}</main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
