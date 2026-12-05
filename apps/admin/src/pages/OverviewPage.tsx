import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminApi } from '../lib/apiClient.js';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';

export function OverviewPage() {
  const overviewQuery = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => adminApi.getOverview(),
  });
  const healthQuery = useQuery({
    queryKey: ['api', 'health'],
    queryFn: () => adminApi.getHealth(),
  });
  const auditQuery = useQuery({
    queryKey: ['admin', 'audit-logs', 'recent'],
    queryFn: () => adminApi.listAuditLogs(),
  });

  if (overviewQuery.isLoading) {
    return <StatePanel kind="loading" title="Loading overview metrics..." />;
  }

  if (overviewQuery.isError) {
    return (
      <StatePanel
        kind="error"
        title="Unable to load overview"
        message={overviewQuery.error.message}
        action={
          <Button onClick={() => void overviewQuery.refetch()} variant="secondary" size="sm">
            Retry
          </Button>
        }
      />
    );
  }

  const overview = overviewQuery.data!;
  const stats = [
    { label: 'Published Projects', value: overview.counts.publishedProjects, to: '/projects' },
    { label: 'Draft Projects', value: overview.counts.draftProjects, to: '/projects' },
    {
      label: 'Published Experience',
      value: overview.counts.publishedExperiences,
      to: '/experience',
    },
    {
      label: 'Published Credentials',
      value: overview.counts.publishedCertifications,
      to: '/certifications',
    },
    { label: 'Unread Enquiries', value: overview.counts.unreadEnquiries, to: '/audit-logs' },
    { label: 'Dead-Letter Jobs', value: overview.counts.deadLetterJobs, to: '/audit-logs' },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {stats.map((stat) => (
          <Link
            key={stat.label}
            to={stat.to}
            className="admin-surface rounded-xl p-4 transition hover:border-[var(--border-strong)]"
          >
            <p className="text-xs text-[var(--text-secondary)]">{stat.label}</p>
            <p className="tabular-nums mt-2 text-2xl font-semibold">{stat.value}</p>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card
          title="Public Site & System Status"
          description="Live database settings and API connectivity."
          actions={
            <Link to="/settings">
              <Button size="sm" variant="secondary">
                Site Controls
              </Button>
            </Link>
          }
        >
          <dl className="space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <dt className="text-[var(--text-secondary)]">API Health</dt>
              <dd>
                {healthQuery.data?.status === 'ok' ? (
                  <Badge tone="success">Connected</Badge>
                ) : (
                  <Badge tone="warning">Checking</Badge>
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <dt className="text-[var(--text-secondary)]">Job-Seeking Availability</dt>
              <dd>
                {overview.availability.enabled ? (
                  <Badge tone="success">ON: {overview.availability.label}</Badge>
                ) : (
                  <Badge tone="neutral">OFF (Hidden on public site)</Badge>
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <dt className="text-[var(--text-secondary)]">Email OTP Gate</dt>
              <dd>
                <Badge tone="info">Always ON</Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[var(--text-secondary)]">Public Media Usage</dt>
              <dd className="font-mono text-xs tabular-nums">
                {(overview.counts.publicMediaBytes / 1024).toFixed(1)} KB
              </dd>
            </div>
          </dl>
        </Card>

        <Card
          title="Recent Activity"
          description="Latest append-only admin and security audit events."
          actions={
            <Link to="/audit-logs">
              <Button size="sm" variant="ghost">
                View all
              </Button>
            </Link>
          }
        >
          {auditQuery.isLoading ? (
            <p className="text-xs text-[var(--text-muted)]">Loading recent activity...</p>
          ) : auditQuery.data?.items.length ? (
            <ul className="space-y-2.5">
              {auditQuery.data.items.slice(0, 6).map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2 text-xs last:border-b-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono font-medium">{item.action}</p>
                    <p className="truncate text-[var(--text-muted)]">
                      {item.targetType}
                      {item.targetId ? ` · ${item.targetId.slice(0, 8)}` : ''}
                    </p>
                  </div>
                  <Badge tone={item.result === 'success' ? 'success' : 'danger'}>
                    {item.result}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">No audit events recorded yet.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
