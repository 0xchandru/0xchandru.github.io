import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Component, lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AdminLayout } from '../components/shell/AdminLayout.js';
import { Button, StatePanel } from '../components/ui/Primitives.js';
import { AdminShellSkeleton, RouteSuspenseFallback } from '../components/ui/Skeletons.js';
import { ToastProvider } from '../components/ui/ToastProvider.js';
import { AuthProvider, useAuth } from '../lib/authContext.js';
import { ThemeProvider } from '../lib/theme.js';
import { LoginPage } from '../pages/LoginPage.js';

const OverviewPage = lazy(() =>
  import('../pages/OverviewPage.js').then((m) => ({ default: m.OverviewPage })),
);
const AnalyticsPage = lazy(() =>
  import('../pages/AnalyticsPage.js').then((m) => ({ default: m.AnalyticsPage })),
);
const ProjectsPage = lazy(() =>
  import('../pages/ProjectsPage.js').then((m) => ({ default: m.ProjectsPage })),
);
const ExperiencePage = lazy(() =>
  import('../pages/ExperiencePage.js').then((m) => ({ default: m.ExperiencePage })),
);
const CertificationsPage = lazy(() =>
  import('../pages/CertificationsPage.js').then((m) => ({ default: m.CertificationsPage })),
);
const SocialLinksPage = lazy(() =>
  import('../pages/SocialLinksPage.js').then((m) => ({ default: m.SocialLinksPage })),
);
const MediaLibraryPage = lazy(() =>
  import('../pages/MediaLibraryPage.js').then((m) => ({ default: m.MediaLibraryPage })),
);
const ResumeManagerPage = lazy(() =>
  import('../pages/ResumeManagerPage.js').then((m) => ({ default: m.ResumeManagerPage })),
);
const EnquiriesPage = lazy(() =>
  import('../pages/EnquiriesPage.js').then((m) => ({ default: m.EnquiriesPage })),
);
const PortfolioMailPage = lazy(() =>
  import('../pages/PortfolioMailPage.js').then((m) => ({ default: m.PortfolioMailPage })),
);
const GmailPage = lazy(() =>
  import('../pages/GmailPage.js').then((m) => ({ default: m.GmailPage })),
);
const SiteControlsPage = lazy(() =>
  import('../pages/SiteControlsPage.js').then((m) => ({ default: m.SiteControlsPage })),
);
const SecurityPage = lazy(() =>
  import('../pages/SecurityPage.js').then((m) => ({ default: m.SecurityPage })),
);
const SystemOpsPage = lazy(() =>
  import('../pages/SystemOpsPage.js').then((m) => ({ default: m.SystemOpsPage })),
);
const AuditLogPage = lazy(() =>
  import('../pages/AuditLogPage.js').then((m) => ({ default: m.AuditLogPage })),
);

const defaultQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
    },
  },
});

interface BoundaryState {
  hasError: boolean;
  message: string;
}

class RouteErrorBoundary extends Component<
  { routeKey: string; children: ReactNode },
  BoundaryState
> {
  override state: BoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected view error occurred.',
    };
  }

  override componentDidUpdate(prevProps: { routeKey: string }) {
    if (prevProps.routeKey !== this.props.routeKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  override render() {
    if (this.state.hasError) {
      return (
        <StatePanel
          kind="error"
          title="Unable to render this view"
          message={this.state.message}
          action={
            <Button
              size="sm"
              variant="primary"
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              Retry View
            </Button>
          }
        />
      );
    }
    return this.props.children;
  }
}

function RoutedContent() {
  const location = useLocation();
  return (
    <RouteErrorBoundary routeKey={location.pathname}>
      <Suspense fallback={<RouteSuspenseFallback pathname={location.pathname} />}>
        <Routes>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/experience" element={<ExperiencePage />} />
          <Route path="/certifications" element={<CertificationsPage />} />
          <Route path="/social-links" element={<SocialLinksPage />} />
          <Route path="/media" element={<MediaLibraryPage />} />
          <Route path="/resume" element={<ResumeManagerPage />} />
          <Route path="/enquiries" element={<EnquiriesPage />} />
          <Route path="/mail" element={<PortfolioMailPage />} />
          <Route path="/gmail" element={<GmailPage />} />
          <Route path="/settings" element={<SiteControlsPage />} />
          <Route path="/security" element={<SecurityPage />} />
          <Route path="/operations" element={<SystemOpsPage />} />
          <Route path="/audit-logs" element={<AuditLogPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </RouteErrorBoundary>
  );
}

function AdminGate() {
  const { status, hasSessionHint, errorMessage, refreshSession } = useAuth();

  // Instant Left Sidebar + Selected Route streaming when returning admin session hint is present;
  // falls back immediately to LoginPage if background /v1/auth/session returns 401.
  if (status === 'loading' && hasSessionHint) {
    return (
      <AdminLayout>
        <RoutedContent />
      </AdminLayout>
    );
  }

  if (status === 'loading') {
    const initialPath = typeof window !== 'undefined' ? window.location.pathname : '/';
    return <AdminShellSkeleton pathname={initialPath} />;
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6">
        <div className="w-full max-w-md space-y-4">
          <StatePanel
            kind="error"
            title="Reconnecting to Admin API"
            message={
              errorMessage ||
              'The portfolio API is temporarily unreachable (for example during a code push or redeploy). Your signed-in session cookie remains intact.'
            }
            action={
              <Button variant="primary" size="sm" onClick={() => void refreshSession()}>
                Retry Session Check
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return <LoginPage />;
  }

  return (
    <AdminLayout>
      <RoutedContent />
    </AdminLayout>
  );
}

export function App({ queryClient = defaultQueryClient }: { queryClient?: QueryClient }) {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <AdminGate />
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
