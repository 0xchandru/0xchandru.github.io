import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../../lib/theme.js';
import { CloseIcon, SearchIcon } from '../ui/Icons.js';

export interface PaletteItem {
  id: string;
  label: string;
  hint: string;
  action: () => void;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { setPreference } = useTheme();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const closeAndReset = () => {
    setQuery('');
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(id);
  }, [open]);

  const items: PaletteItem[] = useMemo(
    () => [
      { id: 'overview', label: 'Go to Overview Dashboard', hint: '/', action: () => navigate('/') },
      {
        id: 'analytics',
        label: 'View Portfolio Analytics (7/30/90d)',
        hint: '/analytics',
        action: () => navigate('/analytics'),
      },
      {
        id: 'projects',
        label: 'Manage Projects & Case Studies',
        hint: '/projects',
        action: () => navigate('/projects'),
      },
      {
        id: 'experience',
        label: 'Manage Experience Records',
        hint: '/experience',
        action: () => navigate('/experience'),
      },
      {
        id: 'certs',
        label: 'Manage Certifications & Learning Paths',
        hint: '/certifications',
        action: () => navigate('/certifications'),
      },
      {
        id: 'profile',
        label: 'Edit Profile, Education & Skills',
        hint: '/profile',
        action: () => navigate('/profile'),
      },
      {
        id: 'socials',
        label: 'Configure Social Links & Order',
        hint: '/social-links',
        action: () => navigate('/social-links'),
      },
      {
        id: 'media',
        label: 'Open R2 Media Library & Uploader',
        hint: '/media',
        action: () => navigate('/media'),
      },
      {
        id: 'resume',
        label: 'Manage Resume PDF Versions',
        hint: '/resume',
        action: () => navigate('/resume'),
      },
      {
        id: 'enquiries',
        label: 'Review Contact Enquiries Inbox',
        hint: '/enquiries',
        action: () => navigate('/enquiries'),
      },
      {
        id: 'mail',
        label: 'Open Portfolio Mail (Resend)',
        hint: '/mail',
        action: () => navigate('/mail'),
      },
      {
        id: 'gmail',
        label: 'Open Gmail OAuth Connector',
        hint: '/gmail',
        action: () => navigate('/gmail'),
      },
      {
        id: 'settings',
        label: 'Site Controls & Job Availability Toggle',
        hint: '/settings',
        action: () => navigate('/settings'),
      },
      {
        id: 'security',
        label: 'Security, OTP & Active Sessions',
        hint: '/security',
        action: () => navigate('/security'),
      },
      {
        id: 'operations',
        label: 'System Health, Integrations & Exports',
        hint: '/operations',
        action: () => navigate('/operations'),
      },
      {
        id: 'audit',
        label: 'View Append-Only Audit Log',
        hint: '/audit-logs',
        action: () => navigate('/audit-logs'),
      },
      {
        id: 'theme-dark',
        label: 'Switch Theme to Dark (Obsidian)',
        hint: 'Theme',
        action: () => setPreference('dark'),
      },
      {
        id: 'theme-light',
        label: 'Switch Theme to Light (Alabaster)',
        hint: 'Theme',
        action: () => setPreference('light'),
      },
      {
        id: 'theme-system',
        label: 'Sync Theme with System Preference',
        hint: 'Theme',
        action: () => setPreference('system'),
      },
    ],
    [navigate, setPreference],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q),
    );
  }, [items, query]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin command palette"
      className="admin-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-start sm:p-4 sm:pt-20"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAndReset();
      }}
    >
      <div className="admin-overlay admin-sheet-in flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-3xl sm:max-w-lg sm:rounded-2xl">
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
        </div>
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          <SearchIcon className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                closeAndReset();
              } else if (e.key === 'Enter' && filtered[0]) {
                filtered[0].action();
                closeAndReset();
              }
            }}
            placeholder="Jump to module, setting, or theme..."
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            aria-label="Filter commands"
          />
          <button
            type="button"
            onClick={closeAndReset}
            aria-label="Close command palette"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
        <ul className="max-h-80 overflow-y-auto p-2" role="listbox">
          {filtered.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
              No matching commands
            </li>
          ) : (
            filtered.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    item.action();
                    closeAndReset();
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition hover:bg-[var(--bg-muted)]"
                >
                  <span className="font-medium text-[var(--text-primary)]">{item.label}</span>
                  <span className="rounded-md bg-[var(--bg-muted)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                    {item.hint}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
