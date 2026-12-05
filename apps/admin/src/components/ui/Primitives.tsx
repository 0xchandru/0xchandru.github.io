import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useTheme } from '../../lib/theme.js';
import { AlertTriangleIcon, CloseIcon, InboxIcon, MoonIcon, SunIcon } from './Icons.js';

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
}) {
  const sizeClass =
    size === 'sm' ? 'min-h-[36px] px-3 py-1.5 text-xs' : 'min-h-[40px] px-4 py-2 text-sm';

  const variantClass =
    variant === 'primary'
      ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium hover:bg-[var(--accent-hover)] border border-transparent shadow-sm shadow-blue-600/20'
      : variant === 'danger'
        ? 'bg-rose-600 text-white font-medium hover:bg-rose-500 border border-transparent shadow-sm shadow-rose-600/20'
        : variant === 'ghost'
          ? 'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] border border-transparent'
          : 'admin-surface text-[var(--text-primary)] font-medium hover:bg-[var(--bg-surface-hover)] hover:border-[var(--border-strong)]';

  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-lg transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${sizeClass} ${variantClass} ${className}`}
    >
      {children}
    </button>
  );
}

export function Badge({
  tone = 'neutral',
  dot = false,
  children,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  dot?: boolean;
  children: ReactNode;
}) {
  const cls =
    tone === 'success'
      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
      : tone === 'warning'
        ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25'
        : tone === 'danger'
          ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25'
          : tone === 'info'
            ? 'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/25'
            : 'bg-[var(--bg-muted)] text-[var(--text-secondary)] border-[var(--border-subtle)]';

  const dotCls =
    tone === 'success'
      ? 'bg-emerald-500'
      : tone === 'warning'
        ? 'bg-amber-500'
        : tone === 'danger'
          ? 'bg-rose-500'
          : tone === 'info'
            ? 'bg-blue-500'
            : 'bg-[var(--text-muted)]';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${cls}`}
    >
      {dot ? <span className={`h-1.5 w-1.5 rounded-full ${dotCls}`} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

export function Card({
  title,
  description,
  actions,
  children,
  className = '',
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`admin-surface rounded-2xl p-5 sm:p-6 ${className}`}>
      {title || actions ? (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title ? (
              <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
                {title}
              </h2>
            ) : null}
            {description ? (
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {description}
              </p>
            ) : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function StatePanel({
  kind,
  title,
  message,
  action,
}: {
  kind: 'loading' | 'empty' | 'error';
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className="admin-surface flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center"
    >
      <div
        className={`mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border ${
          kind === 'error'
            ? 'border-rose-500/25 bg-rose-500/10 text-rose-500'
            : kind === 'loading'
              ? 'border-blue-500/25 bg-blue-500/10 text-blue-500'
              : 'border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-muted)]'
        }`}
      >
        {kind === 'loading' ? (
          <span
            className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent"
            aria-hidden="true"
          />
        ) : kind === 'error' ? (
          <AlertTriangleIcon className="h-5 w-5" />
        ) : (
          <InboxIcon className="h-5 w-5" />
        )}
      </div>
      <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
      {message ? (
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
          {message}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/**
 * Accessible toggle switch pill matching the reference Admin UI.
 * Supports label association so tests and screen readers interact via standard checkbox semantics.
 */
export function ToggleSwitch({
  checked,
  onChange,
  label,
  ariaLabel,
  description,
  showStateText = false,
  disabled = false,
  id,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  ariaLabel?: string | undefined;
  description?: string | undefined;
  showStateText?: boolean;
  disabled?: boolean;
  id?: string | undefined;
}) {
  return (
    <label
      htmlFor={id}
      className={`inline-flex cursor-pointer items-center gap-3 select-none ${
        disabled ? 'cursor-not-allowed opacity-60' : ''
      }`}
    >
      <span className="relative inline-flex items-center">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          className={`flex h-6 w-11 items-center rounded-full border p-0.5 transition-colors duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--accent)] peer-focus-visible:ring-offset-2 ${
            checked
              ? 'justify-end border-emerald-500/40 bg-emerald-500'
              : 'justify-start border-[var(--border-strong)] bg-[var(--bg-muted)]'
          }`}
        >
          <span className="h-4.5 w-4.5 rounded-full bg-white shadow-sm transition-transform" />
        </span>
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-[var(--text-primary)]">
          {label}
          {showStateText ? (
            <span
              className={
                label
                  ? 'ml-2 text-xs font-semibold text-[var(--text-muted)]'
                  : 'text-xs font-semibold text-[var(--text-muted)]'
              }
            >
              {checked ? 'On' : 'Off'}
            </span>
          ) : null}
        </span>
        {description ? (
          <span className="block text-xs text-[var(--text-secondary)]">{description}</span>
        ) : null}
      </span>
    </label>
  );
}

/**
 * Instant Light / Dark theme toggle button placed in the top bar and Login header.
 */
export function ThemeToggleButton({ compact = false }: { compact?: boolean }) {
  const { resolved, setPreference } = useTheme();
  const isDark = resolved === 'dark';

  const handleToggle = () => {
    setPreference(isDark ? 'light' : 'dark');
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      className="admin-surface inline-flex min-h-[36px] items-center justify-center gap-2 rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
    >
      {isDark ? (
        <SunIcon className="h-4 w-4 text-amber-400" />
      ) : (
        <MoonIcon className="h-4 w-4 text-blue-600" />
      )}
      {!compact ? <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span> : null}
    </button>
  );
}

/**
 * Responsive Form Container:
 * - Mobile (< 640px): slides up from bottom edge as a rounded-t-3xl drawer sheet with top drag handle.
 * - Desktop (>= 640px): renders as a centered elevated dialog modal with backdrop blur.
 */
export function FormSheet({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClass = 'sm:max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string | undefined;
  children: ReactNode;
  maxWidthClass?: string | undefined;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="admin-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`admin-overlay admin-sheet-in flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl sm:max-h-[88vh] sm:rounded-2xl ${maxWidthClass}`}
      >
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
        </div>

        <header className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              {title}
            </h2>
            {description ? (
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </header>

        <div className="overflow-y-auto px-5 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5">
          {children}
        </div>
      </div>
    </div>
  );
}

// Safe JSX-only markdown renderer (no raw HTML injection).
export function SafeMarkdownPreview({ markdown }: { markdown: string }) {
  if (!markdown.trim()) {
    return (
      <p className="text-xs italic text-[var(--text-muted)]">No markdown content provided yet.</p>
    );
  }

  const lines = markdown.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listBuffer: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (!listBuffer.length) return;
    blocks.push(
      <ul key={`${keyPrefix}-ul`} className="my-2 list-disc space-y-1 pl-5 text-sm">
        {listBuffer.map((item, idx) => (
          <li key={idx}>{item}</li>
        ))}
      </ul>,
    );
    listBuffer = [];
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`b-${index}`);
      return;
    }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      listBuffer.push(line.slice(2));
      return;
    }
    flushList(`b-${index}`);
    if (line.startsWith('### ')) {
      blocks.push(
        <h4 key={index} className="mt-3 text-sm font-semibold">
          {line.slice(4)}
        </h4>,
      );
    } else if (line.startsWith('## ')) {
      blocks.push(
        <h3 key={index} className="mt-4 text-base font-semibold">
          {line.slice(3)}
        </h3>,
      );
    } else if (line.startsWith('# ')) {
      blocks.push(
        <h2 key={index} className="mt-4 text-lg font-bold">
          {line.slice(2)}
        </h2>,
      );
    } else {
      blocks.push(
        <p key={index} className="my-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          {line}
        </p>,
      );
    }
  });

  flushList('end');
  return <div className="space-y-1">{blocks}</div>;
}
