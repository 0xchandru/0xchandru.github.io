import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CloseIcon } from './Icons.js';

export interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      setTimeout(() => dismiss(id), 4500);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed inset-x-3 top-3 z-[60] flex flex-col gap-2 sm:inset-x-auto sm:top-5 sm:right-5 sm:w-full sm:max-w-sm"
      >
        {toasts.map((toast) => {
          const borderTone =
            toast.tone === 'error'
              ? 'border-rose-500/45'
              : toast.tone === 'success'
                ? 'border-emerald-500/45'
                : 'border-blue-500/45';
          const dotTone =
            toast.tone === 'error'
              ? 'bg-rose-500'
              : toast.tone === 'success'
                ? 'bg-emerald-500'
                : 'bg-blue-500';
          return (
            <div
              key={toast.id}
              role="status"
              className={`admin-overlay pointer-events-auto flex items-start justify-between gap-3 rounded-xl border p-3.5 shadow-xl ${borderTone}`}
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dotTone}`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium text-[var(--text-primary)]">
                    {toast.title}
                  </p>
                  {toast.detail ? (
                    <p className="mt-0.5 break-words text-xs text-[var(--text-secondary)]">
                      {toast.detail}
                    </p>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="rounded-lg p-1 text-[var(--text-muted)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                aria-label="Dismiss notification"
              >
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
