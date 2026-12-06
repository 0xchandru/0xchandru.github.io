import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
import { TablePageSkeleton } from '../components/ui/Skeletons.js';
import { ArrowRightIcon, DownloadIcon, RefreshIcon } from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';
import { adminApi } from '../lib/apiClient.js';

function statusBadgeTone(status: string): 'success' | 'danger' | 'info' | 'warning' | 'neutral' {
  switch (status) {
    case 'connected':
      return 'success';
    case 'configured':
      return 'info';
    case 'disabled':
    case 'error':
    case 'revoked':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function SystemOpsPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [retentionDays, setRetentionDays] = useState(180);

  const opsQuery = useQuery({
    queryKey: ['admin', 'operations', 'status'],
    queryFn: () => adminApi.getOperationsStatus(),
    refetchOnMount: 'always',
  });

  const testMutation = useMutation({
    mutationFn: (provider: 'supabase' | 'r2' | 'resend' | 'turnstile') =>
      adminApi.testIntegrationConnection(provider),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'operations'] });
      pushToast({
        tone:
          res.integration.status === 'error' || res.integration.status === 'disabled'
            ? 'error'
            : 'success',
        title: `${res.integration.provider}: ${res.integration.status}`,
      });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const runAllChecksMutation = useMutation({
    mutationFn: async () => {
      for (const provider of ['supabase', 'r2', 'resend', 'turnstile'] as const) {
        await adminApi.testIntegrationConnection(provider);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'operations'] });
      pushToast({ tone: 'success', title: 'All live integration checks completed' });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const maintenanceMutation = useMutation({
    mutationFn: () => adminApi.runOperationsMaintenance(retentionDays),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'operations'] });
      const m = res.maintenance;
      pushToast({
        tone: 'success',
        title: `Cleanup done: ${m.deletedChallenges} OTP, ${m.deletedSessions} sessions, ${m.prunedAnalyticsEvents} old events`,
      });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const exportMutation = useMutation({
    mutationFn: () => adminApi.exportCmsContentBackup(),
    onSuccess: (bundle) => {
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `portfolio-cms-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast({ tone: 'success', title: 'Audited CMS JSON export downloaded' });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  if (opsQuery.isLoading) {
    return <TablePageSkeleton />;
  }

  if (opsQuery.isError) {
    return (
      <StatePanel
        kind="error"
        title="Unable to inspect system operations"
        message={opsQuery.error.message}
        action={
          <Button size="sm" variant="secondary" onClick={() => void opsQuery.refetch()}>
            Retry
          </Button>
        }
      />
    );
  }

  const ops = opsQuery.data!;
  const savedByProvider = new Map(ops.savedConnections.map((c) => [c.provider, c]));

  const providerCards: Array<{
    key: 'supabase' | 'r2' | 'resend' | 'turnstile';
    label: string;
    configured: boolean;
    liveStatus: string;
    details: string;
  }> = [
    {
      key: 'supabase',
      label: 'Supabase Postgres & Auth',
      configured: ops.providers.supabase.configured && ops.database.connected,
      liveStatus:
        ops.providers.supabase.liveStatus ||
        (ops.providers.supabase.configured && ops.database.connected
          ? 'connected'
          : ops.providers.supabase.configured
            ? 'configured'
            : 'disabled'),
      details: `DB Latency: ${ops.database.latencyMs}ms · Allowlist: ${ops.providers.supabase.adminAllowlistConfigured ? 'Set' : 'Missing'}`,
    },
    {
      key: 'r2',
      label: 'Cloudflare R2 Storage',
      configured: ops.providers.r2.configured,
      liveStatus:
        ops.providers.r2.liveStatus || (ops.providers.r2.configured ? 'configured' : 'disabled'),
      details: ops.providers.r2.configured
        ? `Public: ${ops.providers.r2.publicBucket} · Private: ${ops.providers.r2.privateBucket}`
        : 'R2 credentials disabled in environment',
    },
    {
      key: 'resend',
      label: 'Resend Portfolio Mail',
      configured: ops.providers.resend.configured,
      liveStatus:
        ops.providers.resend.liveStatus ||
        (ops.providers.resend.configured ? 'configured' : 'disabled'),
      details: `Webhook secret: ${ops.providers.resend.webhookConfigured ? 'Set' : 'Missing'} · Inbound: ${ops.providers.resend.inboundEnabled ? 'Enabled' : 'Off'}`,
    },
    {
      key: 'turnstile',
      label: 'Cloudflare Turnstile',
      configured: ops.providers.turnstile.configured,
      liveStatus:
        ops.providers.turnstile.liveStatus ||
        (ops.providers.turnstile.configured ? 'configured' : 'disabled'),
      details: ops.providers.turnstile.configured
        ? 'Secret key configured'
        : 'Disabled in environment',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Compact System Runtime Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Badge tone="neutral">Env: {ops.nodeEnv}</Badge>
          <Badge dot tone="info">
            Outbox Poller: {ops.inlineOutboxPoller ? 'Inline' : 'External Worker'}
          </Badge>
          <Badge dot tone={ops.crossSiteCookieMode ? 'warning' : 'success'}>
            Cookie Mode: {ops.crossSiteCookieMode ? 'Cross-Site Staging' : 'Same-Site Strict'}
          </Badge>
        </div>
        <Button
          size="sm"
          variant="primary"
          disabled={runAllChecksMutation.isPending}
          onClick={() => runAllChecksMutation.mutate()}
        >
          <RefreshIcon
            className={`h-3.5 w-3.5 ${runAllChecksMutation.isPending ? 'animate-spin' : ''}`}
          />
          <span>{runAllChecksMutation.isPending ? 'Probing...' : 'Run All Health Checks'}</span>
        </Button>
      </div>

      {/* Integration Status Cards (Auto-shows real live state + RED for disabled) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {providerCards.map((p) => {
          const saved = savedByProvider.get(p.key);
          // Disabled in live env overrides stale historical status so disabled always shows red immediately
          const effectiveStatus = !p.configured
            ? 'disabled'
            : saved?.status === 'connected' || saved?.status === 'error'
              ? saved.status
              : p.liveStatus;

          return (
            <div
              key={p.key}
              className="admin-surface flex flex-col justify-between gap-3 rounded-2xl p-4 sm:p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{p.label}</p>
                  <Badge dot tone={statusBadgeTone(effectiveStatus)}>
                    {effectiveStatus}
                  </Badge>
                </div>
                <p className="mt-1.5 text-xs text-[var(--text-secondary)]">{p.details}</p>
                {saved?.lastCheckedAt ? (
                  <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                    Last probed:{' '}
                    {new Date(saved.lastCheckedAt).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                    })}{' '}
                    IST
                  </p>
                ) : null}
                {saved?.lastErrorSummary && effectiveStatus === 'error' ? (
                  <p className="mt-1 text-xs text-rose-500">{saved.lastErrorSummary}</p>
                ) : null}
              </div>
              <div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={testMutation.isPending || runAllChecksMutation.isPending}
                  onClick={() => testMutation.mutate(p.key)}
                >
                  <RefreshIcon className="h-3.5 w-3.5" />
                  <span>Run Health Check</span>
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Gmail Connector Row */}
      <div className="admin-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-xs sm:px-5">
        <div>
          <p className="font-semibold text-[var(--text-primary)]">Gmail OAuth Connector</p>
          <p className="text-[var(--text-muted)]">
            Strictly isolated from Resend Portfolio Mail with AES-256-GCM encrypted refresh tokens.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge dot tone={statusBadgeTone(ops.providers.gmail.status)}>
            {ops.providers.gmail.status}
          </Badge>
          <Link to="/gmail">
            <Button size="sm" variant="secondary">
              <span>Open Gmail Module</span>
              <ArrowRightIcon className="h-3 w-3" />
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card
          title="Outbox Queue & Retention Maintenance"
          description="Monitor background delivery backlog and prune expired sessions, OTP challenges, and aged raw telemetry."
        >
          <dl className="mb-4 grid grid-cols-2 gap-3 text-xs">
            <div className="admin-muted rounded-xl p-3.5">
              <dt className="text-[var(--text-muted)]">Outbox Pending / Processing</dt>
              <dd className="mt-1.5 font-mono text-lg font-bold tabular-nums">
                {ops.outbox.pending} / {ops.outbox.processing}
              </dd>
            </div>
            <div className="admin-muted rounded-xl p-3.5">
              <dt className="text-[var(--text-muted)]">Outbox Dead-Letter</dt>
              <dd className="mt-1.5 font-mono text-lg font-bold tabular-nums">
                {ops.outbox.deadLetter}
              </dd>
            </div>
            <div className="admin-muted rounded-xl p-3.5">
              <dt className="text-[var(--text-muted)]">Analytics Raw / Rollups</dt>
              <dd className="mt-1.5 font-mono text-lg font-bold tabular-nums">
                {ops.retention.analyticsEventsCount} / {ops.retention.analyticsRollupsCount}
              </dd>
            </div>
            <div className="admin-muted rounded-xl p-3.5">
              <dt className="text-[var(--text-muted)]">Expired OTPs / Old Sessions</dt>
              <dd className="mt-1.5 font-mono text-lg font-bold tabular-nums">
                {ops.retention.expiredChallengesCount} /{' '}
                {ops.retention.revokedOrExpiredSessionsCount}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>Prune raw analytics older than (days):</span>
              <input
                type="number"
                min={30}
                max={730}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value) || 180)}
                className="admin-input w-24"
              />
            </label>
            <Button
              size="sm"
              variant="primary"
              disabled={maintenanceMutation.isPending}
              onClick={() => maintenanceMutation.mutate()}
            >
              {maintenanceMutation.isPending ? 'Running...' : 'Run Rollup & Retention Cleanup'}
            </Button>
          </div>
        </Card>

        <Card
          title="CMS Content Export & Backup Notice"
          description="Requires a fresh authentication window (<= 15 min) and logs an audit entry."
        >
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Downloads a structured JSON snapshot of Profile, Education, Skills, Projects,
            Experiences, Certifications, Social Links, and Site Settings.{' '}
            <strong className="text-[var(--text-primary)]">Important:</strong> This JSON export does
            not replace full Supabase PostgreSQL snapshots or Cloudflare R2 binary bucket backups.
            See the restore runbook before launch.
          </p>
          <div className="mt-4">
            <Button
              size="sm"
              variant="secondary"
              disabled={exportMutation.isPending}
              onClick={() => exportMutation.mutate()}
            >
              <DownloadIcon className="h-3.5 w-3.5" />
              <span>
                {exportMutation.isPending ? 'Preparing Export...' : 'Export CMS Snapshot (JSON)'}
              </span>
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
