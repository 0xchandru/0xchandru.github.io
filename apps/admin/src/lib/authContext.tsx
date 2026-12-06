import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, type ReactNode } from 'react';
import { adminApi, ApiClientError, setCsrfToken, type AdminSessionSummary } from './apiClient.js';

interface AuthContextValue {
  status: 'loading' | 'authenticated' | 'unauthenticated' | 'error';
  session: AdminSessionSummary | null;
  errorMessage: string | null;
  refreshSession: () => Promise<void>;
  setAuthenticatedSession: (session: AdminSessionSummary, csrfToken: string) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const sessionQuery = useQuery({
    queryKey: ['auth', 'session'],
    queryFn: async () => {
      try {
        return await adminApi.getSession();
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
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

  const status: AuthContextValue['status'] = sessionQuery.isLoading
    ? 'loading'
    : sessionQuery.isError
      ? 'error'
      : sessionQuery.data
        ? 'authenticated'
        : 'unauthenticated';

  const setAuthenticatedSession = (session: AdminSessionSummary, csrfToken: string) => {
    setCsrfToken(csrfToken);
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
    await adminApi.logout();
    queryClient.setQueryData(['auth', 'session'], null);
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
  };

  return (
    <AuthContext.Provider
      value={{
        status,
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
