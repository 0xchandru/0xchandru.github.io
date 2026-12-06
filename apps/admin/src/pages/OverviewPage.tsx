import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminApi } from '../lib/apiClient.js';
import { prefetchRoute } from '../lib/routePrefetch.js';
import { Badge, Button, Card, ProgressiveStage, StatePanel } from '../components/ui/Primitives.js';
import { SkeletonBlock } from '../components/ui/Skeletons.js';
import {
  ActivityIcon,
  AnalyticsIcon,
  ArrowRightIcon,
  AwardIcon,
  BriefcaseIcon,
  FileTextIcon,
  ImageIcon,
  InboxIcon,
  MailIcon,
  ProjectsIcon,
  RefreshIcon,
  ShareIcon,
  SlidersIcon,
} from '../components/ui/Icons.js';

const SHORTCUTS = [
  { label: 'Projects CMS', to: '/projects', icon: ProjectsIcon },
  { label: 'Experience', to: '/experience', icon: BriefcaseIcon },
  { label: 'Credentials', to: '/certifications', icon: AwardIcon },
  { label: 'Social Links', to: '/social-links', icon: ShareIcon },
  { label: 'Media Library', to: '/media', icon: ImageIcon },
  { label: 'Website Analytics', to: '/analytics', icon: AnalyticsIcon },
  { label: 'Portfolio Mail', to: '/mail', icon: MailIcon },
  { label: 'Contact Enquiries', to: '/enquiries', icon: InboxIcon },
];

export function OverviewPage() {
  const qc = useQueryClient();

  const overviewQuery = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => adminApi.getOverview(),
    placeholderData: (prev) => prev,
  });
  const healthQuery = useQuery({
    queryKey: ['api', 'health'],
    queryFn: () => adminApi.getHealth(),
    placeholderData: (prev) => prev,
  });
  const auditQuery = useQuery({
    queryKey: ['admin', 'audit-logs', 'recent'],
    queryFn: () => adminApi.listAuditLogs(),
    placeholderData: (prev) => prev,
  });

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

  const overview = overviewQuery.data;
  const stats = overview
    ? [
        {
          label: 'Published Projects',
          value: overview.counts.publishedProjects,
          hint: 'Live on public portfolio',
          to: '/projects',
          icon: ProjectsIcon,
          tint: 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/20',
        },
        {
          label: 'Draft Projects',
          value: overview.counts.draftProjects,
          hint: `${overview.counts.featuredProjects} featured in showcase`,
          to: '/projects',
          icon: FileTextIcon,
          tint: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
        },
        {
          label: 'Published Experience',
          value: overview.counts.publishedExperiences,
          hint: 'Verified career entries',
          to: '/experience',
          icon: BriefcaseIcon,
          tint: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
        },
        {
          label: 'Published Credentials',
          value: overview.counts.publishedCertifications,
          hint: 'Certifications & paths',
          to: '/certifications',
          icon: AwardIcon,
          tint: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/20',
        },
        {
          label: 'Unread Enquiries',
          value: overview.counts.unreadEnquiries,
          hint: 'Contact messages awaiting triage',
          to: '/enquiries',
          icon: MailIcon,
          tint: 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/20',
        },
        {
          label: 'Dead-Letter Jobs',
          value: overview.counts.deadLetterJobs,
          hint: 'Failed background outbox jobs',
          to: '/operations',
          icon: ActivityIcon,
          tint: 'bg-slate-500/12 text-slate-600 dark:text-slate-300 border-slate-500/20',
        },
      ]
    : null;

  const handleRefreshAll = () => {
    void Promise.all([overviewQuery.refetch(), healthQuery.refetch(), auditQuery.refetch()]);
  };

  return (
    <div className="space-y-6">
      {/* Stage 0: Instant Status & Refresh Strip */}
      <ProgressiveStage index={0}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {overview ? (
              <Badge tone={overview.availability.enabled ? 'success' : 'warning'} dot>
                {overview.availability.enabled ? 'Availability: ON' : 'Availability: OFF'}
              </Badge>
            ) : (
              <SkeletonBlock className="h-6 w-28 rounded-full" />
            )}
            <Badge tone={healthQuery.data?.status === 'ok' ? 'success' : 'warning'} dot>
              {healthQuery.data?.status === 'ok' ? 'API Connected' : 'Checking API'}
            </Badge>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleRefreshAll}
            disabled={overviewQuery.isFetching || auditQuery.isFetching}
          >
            <RefreshIcon
              className={`h-3.5 w-3.5 ${
                overviewQuery.isFetching || auditQuery.isFetching ? 'animate-spin' : ''
              }`}
            />
            <span>Refresh</span>
          </Button>
        </div>
      </ProgressiveStage>

      {/* Stage 1: Progressive KPI Cards (staggered component stream) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {stats
          ? stats.map((stat, idx) => {
              const Icon = stat.icon;
              return (
                <ProgressiveStage key={stat.label} index={idx + 1}>
                  <Link
                    to={stat.to}
                    onMouseEnter={() => prefetchRoute(qc, stat.to)}
                    onFocus={() => prefetchRoute(qc, stat.to)}
                    onTouchStart={() => prefetchRoute(qc, stat.to)}
                    className="admin-surface group block rounded-2xl p-5 transition-all duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[var(--text-secondary)]">
                          {stat.label}
                        </p>
                        <p className="tabular-nums mt-3 text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                          {stat.value}
                        </p>
                        <p className="mt-1.5 text-xs text-[var(--text-muted)]">{stat.hint}</p>
                      </div>
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${stat.tint}`}
                        aria-hidden="true"
                      >
                        <Icon className="h-4.5 w-4.5" />
                      </span>
                    </div>
                  </Link>
                </ProgressiveStage>
              );
            })
          : Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="admin-surface rounded-2xl p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 space-y-2.5">
                    <SkeletonBlock className="h-3.5 w-28" />
                    <SkeletonBlock className="h-8 w-16" />
                    <SkeletonBlock className="h-3 w-36" />
                  </div>
                  <SkeletonBlock className="h-10 w-10 rounded-xl" />
                </div>
              </div>
            ))}
      </div>

      {/* Stage 2: Immediate Quick Management Shortcuts (zero network block) */}
      <ProgressiveStage index={2}>
        <Card title="Quick Management Shortcuts">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {SHORTCUTS.map((sc) => {
              const Icon = sc.icon;
              return (
                <Link
                  key={sc.label}
                  to={sc.to}
                  onMouseEnter={() => prefetchRoute(qc, sc.to)}
                  onFocus={() => prefetchRoute(qc, sc.to)}
                  onTouchStart={() => prefetchRoute(qc, sc.to)}
                  className="admin-muted flex min-h-[44px] items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]"
                >
                  <Icon className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                  <span className="truncate">{sc.label}</span>
                </Link>
              );
            })}
          </div>
        </Card>
      </ProgressiveStage>

      {/* Stage 3: Independent Bottom Operational Panels */}
      <ProgressiveStage index={3}>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card
            title="Public Site & System Status"
            description="Live database settings and API connectivity."
            actions={
              <Link
                to="/settings"
                onMouseEnter={() => prefetchRoute(qc, '/settings')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                <SlidersIcon className="h-3.5 w-3.5" />
                <span>Site Controls</span>
                <ArrowRightIcon className="h-3 w-3" />
              </Link>
            }
          >
            <dl className="divide-y divide-[var(--border-subtle)] text-sm">
              <div className="flex items-center justify-between py-3 first:pt-0">
                <dt className="text-xs font-medium text-[var(--text-secondary)]">API Health</dt>
                <dd>
                  {healthQuery.data?.status === 'ok' ? (
                    <Badge tone="success" dot>
                      Connected
                    </Badge>
                  ) : (
                    <Badge tone="warning" dot>
                      Checking
                    </Badge>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 py-3">
                <dt className="text-xs font-medium text-[var(--text-secondary)]">
                  Job-Seeking Availability
                </dt>
                <dd>
                  {overview ? (
                    overview.availability.enabled ? (
                      <Badge tone="success" dot>
                        ON: {overview.availability.label}
                      </Badge>
                    ) : (
                      <Badge tone="neutral">OFF (Hidden on public site)</Badge>
                    )
                  ) : (
                    <SkeletonBlock className="h-5 w-36 rounded-full" />
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-xs font-medium text-[var(--text-secondary)]">Email OTP Gate</dt>
                <dd>
                  <Badge tone="info" dot>
                    Always ON
                  </Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between py-3 last:pb-0">
                <dt className="text-xs font-medium text-[var(--text-secondary)]">
                  Public Media Usage
                </dt>
                <dd className="font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                  {overview ? (
                    `${(overview.counts.publicMediaBytes / 1024).toFixed(1)} KB`
                  ) : (
                    <SkeletonBlock className="h-4 w-16" />
                  )}
                </dd>
              </div>
            </dl>
          </Card>

          <Card
            title="Recent Admin Activity"
            description="Latest append-only admin and security audit events."
            actions={
              <Link
                to="/audit-logs"
                onMouseEnter={() => prefetchRoute(qc, '/audit-logs')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                <span>Audit logs</span>
                <ArrowRightIcon className="h-3 w-3" />
              </Link>
            }
          >
            {auditQuery.isLoading ? (
              <div className="space-y-2.5">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <SkeletonBlock key={idx} className="h-12 w-full rounded-xl" />
                ))}
              </div>
            ) : auditQuery.data?.items.length ? (
              <ul className="admin-scroll-area max-h-[290px] space-y-2.5 pr-1">
                {auditQuery.data.items.slice(0, 6).map((item) => (
                  <li
                    key={item.id}
                    className="admin-muted flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono font-semibold text-[var(--text-primary)]">
                        {item.action} · {item.targetType}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-muted)]">
                        {item.targetId ? `id:${item.targetId.slice(0, 8)} · ` : ''}
                        {new Date(item.createdAt).toLocaleString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                        })}{' '}
                        IST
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
      </ProgressiveStage>
    </div>
  );
}
