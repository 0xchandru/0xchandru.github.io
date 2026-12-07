import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from '../../lib/theme.js';
import {
  AlertTriangleIcon,
  CloseIcon,
  FilterIcon,
  InboxIcon,
  MoonIcon,
  PlusIcon,
  SearchIcon,
  SunIcon,
} from './Icons.js';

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
      className={`inline-flex items-center justify-center gap-2 rounded-full transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${sizeClass} ${variantClass} ${className}`}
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
    <section className={`admin-surface min-w-0 rounded-2xl p-4 sm:p-6 ${className}`}>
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
      className="admin-surface flex flex-col items-center justify-center rounded-2xl px-4 py-10 text-center sm:px-6 sm:py-12"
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
 * Unified SearchBar with centered left Lucide SearchIcon and clear trigger.
 * Prevents placeholder overlap across all viewports (including <= 300px).
 */
export function SearchBar({
  value,
  onChange,
  placeholder = 'Search...',
  ariaLabel,
  className = '',
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  ariaLabel?: string | undefined;
  className?: string;
}) {
  return (
    <div className={`relative flex min-w-0 flex-1 items-center ${className}`}>
      <SearchIcon className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" />
      <input
        type="text"
        inputMode="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        className="admin-input admin-search-input rounded-full"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * Compact minimal page top bar: SearchBar + optional Filter drawer icon + Primary CTA button.
 * Fits smoothly on mobile (down to 300px) without unnecessary outer wrappers or visual clutter.
 */
export function CompactToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder,
  searchAriaLabel,
  hasActiveFilters = false,
  onOpenFilters,
  filterAriaLabel = 'Open filters',
  primaryAction,
  extraActions,
}: {
  searchValue: string;
  onSearchChange: (next: string) => void;
  searchPlaceholder: string;
  searchAriaLabel?: string;
  hasActiveFilters?: boolean;
  onOpenFilters?: (() => void) | undefined;
  filterAriaLabel?: string;
  primaryAction?: ReactNode;
  extraActions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SearchBar
        value={searchValue}
        onChange={onSearchChange}
        placeholder={searchPlaceholder}
        ariaLabel={searchAriaLabel}
        className="min-w-[150px] flex-1"
      />

      {onOpenFilters ? (
        <button
          type="button"
          onClick={onOpenFilters}
          aria-label={filterAriaLabel}
          title={filterAriaLabel}
          className={`admin-surface relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:border-[var(--border-strong)] ${
            hasActiveFilters
              ? 'border-[var(--accent)] text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <FilterIcon className="h-4 w-4" />
          {hasActiveFilters ? (
            <span
              className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--accent)]"
              aria-hidden="true"
            />
          ) : null}
        </button>
      ) : null}

      {extraActions}
      {primaryAction ? (
        <div className="hidden shrink-0 items-center sm:flex">{primaryAction}</div>
      ) : null}
    </div>
  );
}

/**
 * Mobile bottom-right floating action button (+), positioned cleanly above the mobile bottom dock.
 */
export function FloatingAddButton({
  onClick,
  label,
  disabled = false,
  icon,
}: {
  onClick: () => void;
  label: string;
  disabled?: boolean;
  icon?: ReactNode;
}) {
  const button = (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="fixed right-4 bottom-20 z-30 m-0 inline-flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-xl shadow-blue-600/35 transition hover:bg-[var(--accent-hover)] active:scale-95 disabled:opacity-50 sm:hidden"
    >
      {icon ?? <PlusIcon className="h-6 w-6" />}
    </button>
  );

  return typeof document !== 'undefined' ? createPortal(button, document.body) : button;
}

/**
 * Progressive image element with native lazy loading, shimmer placeholder, and clean fallback.
 */
export function LazyImage({
  src,
  alt,
  className = 'h-full w-full object-cover',
  fallback,
  onBroken,
}: {
  src: string;
  alt: string;
  className?: string;
  fallback?: ReactNode;
  onBroken?: () => void;
}) {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);

  const loaded = Boolean(src && loadedSrc === src);
  const broken = !src || brokenSrc === src;

  if (broken) {
    return <>{fallback ?? null}</>;
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      {!loaded ? <div className="admin-skeleton absolute inset-0" aria-hidden="true" /> : null}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        onLoad={() => setLoadedSrc(src)}
        onError={() => {
          setBrokenSrc(src);
          onBroken?.();
        }}
        className={`${className} transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
}

/**
 * Accessible toggle switch pill matching the reference Admin UI.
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
  showStateText?: boolean | 'desktop';
  disabled?: boolean;
  id?: string | undefined;
}) {
  return (
    <label
      htmlFor={id}
      className={`inline-flex cursor-pointer items-center select-none ${
        !label && !description && showStateText === 'desktop' ? 'sm:gap-3' : 'gap-3'
      } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
    >
      <span className="relative inline-flex shrink-0 items-center">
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
      {label || description || showStateText ? (
        <span
          className={
            !label && !description && showStateText === 'desktop'
              ? 'hidden min-w-0 sm:inline'
              : 'min-w-0'
          }
        >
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
      ) : null}
    </label>
  );
}

/**
 * Icon-only Light / Dark theme toggle button for top bar & login screen.
 */
export function ThemeToggleButton({ variant = 'surface' }: { variant?: 'surface' | 'topbar' }) {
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
      className={
        variant === 'topbar'
          ? 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
          : 'admin-surface inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
      }
    >
      {isDark ? (
        <SunIcon className="h-4 w-4 text-amber-400" />
      ) : (
        <MoonIcon className="h-4 w-4 text-blue-600" />
      )}
    </button>
  );
}

/**
 * Captures input/select/textarea values inside a DOM container so FormSheet
 * automatically detects unsaved edits even if a child form omits `isDirty`.
 */
function snapshotFormContainer(container: HTMLElement | null): string {
  if (!container) return '';
  const fields = container.querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  >('input, textarea, select');
  return Array.from(fields)
    .map((el) => {
      if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
        return `${el.name}:${el.type}:${String(el.checked)}`;
      }
      if (el instanceof HTMLInputElement && el.type === 'file') {
        return `${el.name}:file:${el.files?.length ?? 0}`;
      }
      return `${el.name}:${el.tagName}:${el.value}`;
    })
    .join('|');
}

/**
 * Responsive Form / Filter Container with automatic & explicit unsaved-changes guard:
 * - Mobile (< 640px): slides up from bottom edge as a rounded-t-3xl drawer sheet.
 * - Desktop (>= 640px): renders as a centered elevated dialog modal with backdrop blur.
 * - Closing by clicking outside, pressing Escape, or clicking X closes directly if unchanged,
 *   or prompts "Stay / Leave" when form fields were modified.
 */
export function FormSheet({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClass = 'sm:max-w-lg',
  isDirty,
  confirmOnDirtyClose = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string | undefined;
  children: ReactNode;
  maxWidthClass?: string | undefined;
  isDirty?: boolean | undefined;
  confirmOnDirtyClose?: boolean | undefined;
}) {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const initialSnapshotRef = useRef<string>('');
  const [domModified, setDomModified] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useLayoutEffect(() => {
    if (!open) {
      initialSnapshotRef.current = '';
      return;
    }
    initialSnapshotRef.current = snapshotFormContainer(bodyRef.current);
  }, [open, title]);

  const checkDomDirty = useCallback(() => {
    if (!bodyRef.current) return false;
    return snapshotFormContainer(bodyRef.current) !== initialSnapshotRef.current;
  }, []);

  const attemptClose = useCallback(() => {
    const dirtyNow =
      confirmOnDirtyClose && (isDirty !== undefined ? isDirty : domModified || checkDomDirty());
    if (dirtyNow) {
      setConfirmOpen(true);
    } else {
      setConfirmOpen(false);
      setDomModified(false);
      onClose();
    }
  }, [checkDomDirty, confirmOnDirtyClose, domModified, isDirty, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmOpen) {
          setConfirmOpen(false);
        } else {
          attemptClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, confirmOpen, attemptClose]);

  if (!open) return null;

  const dialogContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="admin-backdrop-in fixed inset-0 z-50 m-0 flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) attemptClose();
      }}
    >
      <div
        className={`admin-overlay admin-sheet-in relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl sm:max-h-[88vh] sm:rounded-2xl ${maxWidthClass}`}
      >
        <div className="flex shrink-0 justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
        </div>

        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3.5 sm:px-6 sm:py-4">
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
            onClick={attemptClose}
            aria-label={`Close ${title}`}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </header>

        <div
          ref={bodyRef}
          onInput={() => setDomModified(checkDomDirty())}
          onChange={() => setDomModified(checkDomDirty())}
          className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5"
        >
          {children}
        </div>

        {confirmOpen ? (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="Discard unsaved changes?"
            className="admin-backdrop-in absolute inset-0 z-20 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          >
            <div className="admin-overlay w-full max-w-sm rounded-2xl p-5 shadow-2xl">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
                  <AlertTriangleIcon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Discard unsaved changes?
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    You have modified fields in this form. If you leave now, your unsaved edits will
                    be lost.
                  </p>
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setConfirmOpen(false)}>
                  Stay
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    setConfirmOpen(false);
                    setDomModified(false);
                    onClose();
                  }}
                >
                  Leave
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(dialogContent, document.body)
    : dialogContent;
}

/**
 * Smooth inline accordion drawer anchored directly beneath the page toolbar/filter icon.
 */
export function FilterDrawer({
  open,
  onClose,
  title = 'Filters',
  onReset,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  onReset?: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={title}
      aria-hidden={!open}
      className={`grid transition-all duration-200 ease-out ${
        open
          ? 'grid-rows-[1fr] opacity-100 translate-y-0'
          : 'pointer-events-none -mt-2 grid-rows-[0fr] opacity-0 -translate-y-1'
      }`}
    >
      <div className="overflow-hidden">
        <div className="admin-surface rounded-2xl p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold tracking-tight text-[var(--text-primary)]">
                {title}
              </span>
              <span className="hidden text-[11px] text-[var(--text-muted)] sm:inline">
                Refine visible items below
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-4">
            {children}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
              {onReset ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    onReset();
                    onClose();
                  }}
                >
                  Reset Filters
                </Button>
              ) : (
                <span />
              )}
              <Button type="button" size="sm" variant="primary" onClick={onClose}>
                Apply &amp; Done
              </Button>
            </div>
          </div>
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

/**
 * Lightweight progressive reveal wrapper so page sections & cards appear
 * crisply one-by-one without blocking static chrome or sibling queries.
 */
export function ProgressiveStage({
  index = 0,
  className = '',
  children,
}: {
  index?: number;
  className?: string;
  children: ReactNode;
}) {
  const delayMs = Math.min(Math.max(index, 0), 8) * 28;
  return (
    <div
      className={`admin-stage ${className}`}
      style={delayMs > 0 ? { animationDelay: `${delayMs}ms` } : undefined}
    >
      {children}
    </div>
  );
}
