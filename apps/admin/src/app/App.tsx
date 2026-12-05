import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from '../components/shell/AdminLayout.js';
import { Button, StatePanel } from '../components/ui/Primitives.js';
import { ToastProvider } from '../components/ui/ToastProvider.js';
import { AuthProvider, useAuth } from '../lib/authContext.js';
import { ThemeProvider } from '../lib/theme.js';
import { LoginPage } from '../pages/LoginPage.js';
import { MediaLibraryPage } from '../pages/MediaLibraryPage.js';
import { OverviewPage } from '../pages/OverviewPage.js';
import { SiteControlsPage } from '../pages/SiteControlsPage.js';

const AnalyticsPage = lazy(() =>
  import('../pages/AnalyticsPage.js').then((m) => ({ default: m.AnalyticsPage })),
);
const AuditLogPage = lazy(() =>
  import('../pages/AuditLogPage.js').then((m) => ({ default: m.AuditLogPage })),
);
const CertificationsPage = lazy(() =>
  import('../pages/CertificationsPage.js').then((m) => ({ default: m.CertificationsPage })),
);
const EnquiriesPage = lazy(() =>
  import('../pages/EnquiriesPage.js').then((m) => ({ default: m.EnquiriesPage })),
);
const ExperiencePage = lazy(() =>
  import('../pages/ExperiencePage.js').then((m) => ({ default: m.ExperiencePage })),
);
const GmailPage = lazy(() =>
  import('../pages/GmailPage.js').then((m) => ({ default: m.GmailPage })),
);
const PortfolioMailPage = lazy(() =>
  import('../pages/PortfolioMailPage.js').then((m) => ({ default: m.PortfolioMailPage })),
);
const ProfileSkillsPage = lazy(() =>
  import('../pages/ProfileSkillsPage.js').then((m) => ({ default: m.ProfileSkillsPage })),
);
const ProjectsPage = lazy(() =>
  import('../pages/ProjectsPage.js').then((m) => ({ default: m.ProjectsPage })),
);
const ResumeManagerPage = lazy(() =>
  import('../pages/ResumeManagerPage.js').then((m) => ({ default: m.ResumeManagerPage })),
);
const SecurityPage = lazy(() =>
  import('../pages/SecurityPage.js').then((m) => ({ default: m.SecurityPage })),
);
const SocialLinksPage = lazy(() =>
  import('../pages/SocialLinksPage.js').then((m) => ({ default: m.SocialLinksPage })),
);
const SystemOpsPage = lazy(() =>
  import('../pages/SystemOpsPage.js').then((m) => ({ default: m.SystemOpsPage })),
);

const defaultQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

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
            title="Admin API Unavailable"
            message={
              errorMessage ||
              'Unable to reach the portfolio API server. Start @portfolio/api or sign in when online.'
            }
            action={
              <Button variant="primary" size="sm" onClick={() => void refreshSession()}>
                Retry Connection
              </Button>
            }
          />
          <LoginPage />
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return <LoginPage />;
  }

  return (
    <AdminLayout>
      <Suspense fallback={<StatePanel kind="loading" title="Loading module..." />}>
        <Routes>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/experience" element={<ExperiencePage />} />
          <Route path="/certifications" element={<CertificationsPage />} />
          <Route path="/profile" element={<ProfileSkillsPage />} />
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
