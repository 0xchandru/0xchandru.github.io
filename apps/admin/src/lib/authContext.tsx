import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { adminApi, ApiClientError, setCsrfToken, type AdminSessionSummary } from './apiClient.js';

const SESSION_HINT_KEY = '0xchandru_admin_ui_hint_v1';
const SESSION_HINT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface SessionUiHint {
  displayName: string;
  updatedAt: number;
}

function readSessionHint(): SessionUiHint | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(SESSION_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionUiHint>;
    if (!parsed.displayName || typeof parsed.updatedAt !== 'number') return null;
    if (Date.now() - parsed.updatedAt > SESSION_HINT_TTL_MS) {
      window.localStorage.removeItem(SESSION_HINT_KEY);
      return null;
    }
    return { displayName: parsed.displayName, updatedAt: parsed.updatedAt };
  } catch {
    return null;
  }
}

function writeSessionHint(displayName: string) {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(
      SESSION_HINT_KEY,
      JSON.stringify({ displayName, updatedAt: Date.now() }),
    );
  } catch {
    // ignore storage quota errors
  }
}

function clearSessionHint() {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // ignore
  }
}

interface AuthContextValue {
  status: 'loading' | 'authenticated' | 'unauthenticated' | 'error';
  hasSessionHint: boolean;
  optimisticDisplayName: string | null;
  session: AdminSessionSummary | null;
  errorMessage: string | null;
  refreshSession: () => Promise<void>;
  setAuthenticatedSession: (session: AdminSessionSummary, csrfToken: string) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const initialHint = readSessionHint();

  const sessionQuery = useQuery({
    queryKey: ['auth', 'session'],
    queryFn: async () => {
      try {
        const res = await adminApi.getSession();
        if (res.session?.displayName) {
          writeSessionHint(res.session.displayName);
        }
        return res;
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          clearSessionHint();
          return null;
        }
        throw err;
      }
    },
    retry: (failureCount, err) => {
      // Never retry client auth rejections (401/403/4xx); only retry transient 5xx / network deploys
      if (err instanceof ApiClientError && err.status < 500) {
        return false;
      }
      return failureCount < 3;
    },
    retryDelay: (attemptIndex) =>
      import.meta.env.MODE === 'test' ? 0 : Math.min(1000 * 2 ** attemptIndex, 4000),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: (query) => (query.state.data ? 4 * 60_000 : false),
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (sessionQuery.data === null) {
      clearSessionHint();
    } else if (sessionQuery.data?.session?.displayName) {
      writeSessionHint(sessionQuery.data.session.displayName);
    }
  }, [sessionQuery.data]);

  const status: AuthContextValue['status'] = sessionQuery.isLoading
    ? 'loading'
    : sessionQuery.isError
      ? 'error'
      : sessionQuery.data
        ? 'authenticated'
        : 'unauthenticated';

  const setAuthenticatedSession = (session: AdminSessionSummary, csrfToken: string) => {
    setCsrfToken(csrfToken);
    writeSessionHint(session.displayName);
    queryClient.setQueryData(['auth', 'session'], {
      authenticated: true,
      csrfToken,
      session,
    });
  };

  const refreshSession = async () => {
    await queryClient.invalidateQueries({ queryKey: ['auth', 'session'] });
  };

  const logout = async () => {
    clearSessionHint();
    await adminApi.logout();
    queryClient.setQueryData(['auth', 'session'], null);
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
  };

  const hasSessionHint = Boolean(initialHint);

  return (
    <AuthContext.Provider
      value={{
        status,
        hasSessionHint,
        optimisticDisplayName: initialHint?.displayName ?? null,
        session: sessionQuery.data?.session ?? null,
        errorMessage: sessionQuery.error instanceof Error ? sessionQuery.error.message : null,
        refreshSession,
        setAuthenticatedSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
