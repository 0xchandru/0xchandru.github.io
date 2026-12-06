import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Component, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AdminLayout } from '../components/shell/AdminLayout.js';
import { Button, StatePanel } from '../components/ui/Primitives.js';
import { ToastProvider } from '../components/ui/ToastProvider.js';
import { AuthProvider, useAuth } from '../lib/authContext.js';
import { ThemeProvider } from '../lib/theme.js';
import { AnalyticsPage } from '../pages/AnalyticsPage.js';
import { AuditLogPage } from '../pages/AuditLogPage.js';
import { CertificationsPage } from '../pages/CertificationsPage.js';
import { EnquiriesPage } from '../pages/EnquiriesPage.js';
import { ExperiencePage } from '../pages/ExperiencePage.js';
import { GmailPage } from '../pages/GmailPage.js';
import { LoginPage } from '../pages/LoginPage.js';
import { MediaLibraryPage } from '../pages/MediaLibraryPage.js';
import { OverviewPage } from '../pages/OverviewPage.js';
import { PortfolioMailPage } from '../pages/PortfolioMailPage.js';
import { ProjectsPage } from '../pages/ProjectsPage.js';
import { ResumeManagerPage } from '../pages/ResumeManagerPage.js';
import { SecurityPage } from '../pages/SecurityPage.js';
import { SiteControlsPage } from '../pages/SiteControlsPage.js';
import { SocialLinksPage } from '../pages/SocialLinksPage.js';
import { SystemOpsPage } from '../pages/SystemOpsPage.js';

const defaultQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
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
    </RouteErrorBoundary>
  );
}

function AdminGate() {
  const { status, errorMessage, refreshSession } = useAuth();

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6">
        <StatePanel
          kind="loading"
          title="Checking administrator session..."
          message="Validating secure cookie session with the portfolio API."
        />
      </div>
    );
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
