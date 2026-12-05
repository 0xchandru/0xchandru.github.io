import type { ButtonHTMLAttributes, ReactNode } from 'react';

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
      ? 'bg-[var(--accent)] text-slate-950 font-medium hover:opacity-90 border border-transparent'
      : variant === 'danger'
        ? 'bg-rose-600 text-white font-medium hover:bg-rose-500 border border-transparent'
        : variant === 'ghost'
          ? 'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] border border-transparent'
          : 'admin-surface text-[var(--text-primary)] hover:border-[var(--border-strong)]';

  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-lg transition disabled:cursor-not-allowed disabled:opacity-50 ${sizeClass} ${variantClass} ${className}`}
    >
      {children}
    </button>
  );
}

export function Badge({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  children: ReactNode;
}) {
  const cls =
    tone === 'success'
      ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border-emerald-500/25'
      : tone === 'warning'
        ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25'
        : tone === 'danger'
          ? 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/25'
          : tone === 'info'
            ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25'
            : 'bg-[var(--bg-muted)] text-[var(--text-secondary)] border-[var(--border-subtle)]';

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}
    >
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
    <section className={`admin-surface rounded-xl p-5 ${className}`}>
      {title || actions ? (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title ? <h2 className="text-base font-semibold tracking-tight">{title}</h2> : null}
            {description ? (
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{description}</p>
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
      className="admin-surface flex flex-col items-center justify-center rounded-xl px-6 py-10 text-center"
    >
      <p className="text-sm font-semibold">{title}</p>
      {message ? (
        <p className="mt-1 max-w-md text-xs text-[var(--text-secondary)]">{message}</p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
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
